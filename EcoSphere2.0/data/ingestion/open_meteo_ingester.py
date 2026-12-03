"""
EcoSphere AI — Open-Meteo Data Ingester (Phase 2, Layer 8→6A)

Pulls real weather + air quality data from Open-Meteo APIs (no key required).
Lands cleaned/validated records in Postgres.

Schedule: hourly via APScheduler (data/scheduler.py)
"""

import asyncio
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import httpx
import structlog
from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import settings
from backend.db.database import AsyncSessionLocal, WeatherObservation, AirQualityObservation

log = structlog.get_logger(__name__)

# WHO 2021 thresholds for flagging
WHO_PM25_24H = 15.0
WHO_PM25_ANNUAL = 5.0
WHO_NO2_24H = 25.0

LOCATIONS = [
    {"lat": 18.5204, "lon": 73.8567, "city": "Pune", "country": "IN"},
    {"lat": 28.6139, "lon": 77.2090, "city": "Delhi", "country": "IN"},
    {"lat": 19.0760, "lon": 72.8777, "city": "Mumbai", "country": "IN"},
    {"lat": 12.9716, "lon": 77.5946, "city": "Bengaluru", "country": "IN"},
]


async def fetch_weather(lat: float, lon: float, past_days: int = 2) -> Optional[dict]:
    """Fetch hourly weather from Open-Meteo Forecast API."""
    url = f"{settings.OPEN_METEO_BASE_URL}/forecast"
    params = {
        "latitude": lat, "longitude": lon,
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,surface_pressure,cloud_cover,apparent_temperature,weather_code",
        "past_days": past_days,
        "forecast_days": 0,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.get(url, params=params)
            res.raise_for_status()
            return res.json()
    except Exception as e:
        log.error("Weather fetch failed", lat=lat, lon=lon, error=str(e))
        return None


async def fetch_air_quality(lat: float, lon: float, past_days: int = 2) -> Optional[dict]:
    """Fetch hourly AQI from Open-Meteo Air Quality API."""
    url = f"{settings.OPEN_METEO_AQ_BASE_URL}/air-quality"
    params = {
        "latitude": lat, "longitude": lon,
        "hourly": "pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide,sulphur_dioxide,nitrogen_monoxide",
        "past_days": past_days,
        "forecast_days": 0,
        "timezone": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.get(url, params=params)
            res.raise_for_status()
            return res.json()
    except Exception as e:
        log.error("AQ fetch failed", lat=lat, lon=lon, error=str(e))
        return None


def compute_aqi_pm25(pm25: float) -> int:
    """US EPA PM2.5 AQI calculation."""
    bps = [(0,12,0,50),(12.1,35.4,51,100),(35.5,55.4,101,150),(55.5,150.4,151,200),(150.5,250.4,201,300),(250.5,350.4,301,400),(350.5,500.4,401,500)]
    for c_lo,c_hi,i_lo,i_hi in bps:
        if c_lo<=pm25<=c_hi:
            return round(((i_hi-i_lo)/(c_hi-c_lo))*(pm25-c_lo)+i_lo)
    return 500


def aqi_category(aqi: int) -> str:
    if aqi<=50: return "good"
    if aqi<=100: return "moderate"
    if aqi<=150: return "unhealthy_sensitive"
    if aqi<=200: return "unhealthy"
    if aqi<=300: return "very_unhealthy"
    return "hazardous"


async def ingest_weather_for_location(loc: dict, db: AsyncSession):
    """Ingest weather data for one location."""
    raw = await fetch_weather(loc["lat"], loc["lon"])
    if not raw:
        return 0

    hourly = raw.get("hourly", {})
    times = hourly.get("time", [])
    inserted = 0

    for i, t in enumerate(times):
        temp = hourly.get("temperature_2m", [None])[i]
        if temp is None:
            continue

        obs = WeatherObservation(
            timestamp=datetime.fromisoformat(t),
            lat=loc["lat"],
            lon=loc["lon"],
            city=loc["city"],
            temperature_2m=temp,
            apparent_temperature=hourly.get("apparent_temperature", [None])[i],
            relative_humidity_2m=hourly.get("relative_humidity_2m", [None])[i],
            precipitation=hourly.get("precipitation", [None])[i],
            wind_speed_10m=hourly.get("wind_speed_10m", [None])[i],
            wind_direction_10m=hourly.get("wind_direction_10m", [None])[i],
            surface_pressure=hourly.get("surface_pressure", [None])[i],
            cloud_cover=hourly.get("cloud_cover", [None])[i],
            weather_code=hourly.get("weather_code", [None])[i],
            source="open-meteo",
        )
        db.add(obs)
        inserted += 1

    await db.commit()
    log.info("Weather ingested", city=loc["city"], records=inserted)
    return inserted


async def ingest_aqi_for_location(loc: dict, db: AsyncSession):
    """Ingest AQI data for one location."""
    raw = await fetch_air_quality(loc["lat"], loc["lon"])
    if not raw:
        return 0

    hourly = raw.get("hourly", {})
    times = hourly.get("time", [])
    inserted = 0

    for i, t in enumerate(times):
        pm25 = hourly.get("pm2_5", [None])[i]
        if pm25 is None:
            continue

        aqi_val = compute_aqi_pm25(pm25)

        obs = AirQualityObservation(
            timestamp=datetime.fromisoformat(t),
            lat=loc["lat"],
            lon=loc["lon"],
            city=loc["city"],
            country=loc["country"],
            pm2_5=pm25,
            pm10=hourly.get("pm10", [None])[i],
            no2=hourly.get("nitrogen_dioxide", [None])[i],
            o3=hourly.get("ozone", [None])[i],
            co=hourly.get("carbon_monoxide", [None])[i],
            so2=hourly.get("sulphur_dioxide", [None])[i],
            no=hourly.get("nitrogen_monoxide", [None])[i],
            aqi=aqi_val,
            aqi_category=aqi_category(aqi_val),
            pm25_exceeds_who_24h=pm25 > WHO_PM25_24H if pm25 else None,
            pm25_exceeds_who_annual=pm25 > WHO_PM25_ANNUAL if pm25 else None,
            no2_exceeds_who_24h=(hourly.get("nitrogen_dioxide", [None])[i] or 0) > WHO_NO2_24H,
            source="open-meteo-aq",
            is_validated=True,
        )
        db.add(obs)
        inserted += 1

    await db.commit()
    log.info("AQI ingested", city=loc["city"], records=inserted)
    return inserted


async def run_ingestion(past_days: int = 2):
    """Run full ingestion for all configured locations."""
    total_wx, total_aq = 0, 0
    async with AsyncSessionLocal() as db:
        for loc in LOCATIONS:
            wx = await ingest_weather_for_location(loc, db)
            aq = await ingest_aqi_for_location(loc, db)
            total_wx += wx
            total_aq += aq
            await asyncio.sleep(0.5)  # Be respectful to the API

    log.info("Open-Meteo ingestion complete", weather_records=total_wx, aq_records=total_aq)
    return {"weather": total_wx, "aq": total_aq}


if __name__ == "__main__":
    asyncio.run(run_ingestion(past_days=7))
