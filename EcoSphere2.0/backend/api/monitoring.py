"""
EcoSphere AI — Real-time Monitoring API

Serves pre-ingested environmental data from Postgres.
Also proxies live calls to Open-Meteo for immediate freshness.

Layer 3: API & Backend Layer
"""

import structlog
import httpx
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel

from backend.db.database import get_db, AirQualityObservation, WeatherObservation, WaterQualityObservation, CarbonEmission, EnvironmentalAlert
from backend.api.auth import get_current_user
from backend.config import settings

log = structlog.get_logger(__name__)
router = APIRouter()


# ── Schemas ──────────────────────────────────────────────────────────────────
class DashboardSummary(BaseModel):
    pm25_current: float
    pm10_current: float
    no2_current: float
    o3_current: float
    temperature_c: float
    humidity_pct: float
    wind_speed_kmh: float
    aqi_current: int
    updated_at: str


class AQIPoint(BaseModel):
    timestamp: str
    pm25: float
    pm10: float
    no2: float
    o3: float


class WeatherPoint(BaseModel):
    timestamp: str
    temperature_2m: float
    precipitation: float
    wind_speed_10m: float
    relative_humidity_2m: float


class WaterPoint(BaseModel):
    timestamp: str
    discharge_m3s: float
    temperature_c: Optional[float] = None
    dissolved_oxygen: Optional[float] = None
    site_name: Optional[str] = None


class SectorEmission(BaseModel):
    sector: str
    emissions_tco2e: float
    year: int
    country: str


class StationRow(BaseModel):
    station: str
    pm25: float
    pm10: float
    no2: float
    o3: float
    aqi: int
    status: str
    updated_at: str


# ── Helpers ───────────────────────────────────────────────────────────────────
def compute_aqi_pm25(pm25: float) -> int:
    """US EPA AQI calculation for PM2.5."""
    breakpoints = [
        (0.0, 12.0, 0, 50),
        (12.1, 35.4, 51, 100),
        (35.5, 55.4, 101, 150),
        (55.5, 150.4, 151, 200),
        (150.5, 250.4, 201, 300),
        (250.5, 350.4, 301, 400),
        (350.5, 500.4, 401, 500),
    ]
    for c_lo, c_hi, i_lo, i_hi in breakpoints:
        if c_lo <= pm25 <= c_hi:
            return round(((i_hi - i_lo) / (c_hi - c_lo)) * (pm25 - c_lo) + i_lo)
    return 500


async def fetch_live_openmeteo_aqi(lat: float, lon: float) -> dict:
    """Live fetch from Open-Meteo Air Quality API (no key required)."""
    url = f"{settings.OPEN_METEO_AQ_BASE_URL}/air-quality"
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": "pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide",
        "forecast_days": 1,
        "past_days": 2,
        "timezone": "Asia/Kolkata",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url, params=params)
        res.raise_for_status()
        return res.json()


async def fetch_live_openmeteo_weather(lat: float, lon: float) -> dict:
    """Live fetch from Open-Meteo Forecast API (no key required)."""
    url = f"{settings.OPEN_METEO_BASE_URL}/forecast"
    params = {
        "latitude": lat,
        "longitude": lon,
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,apparent_temperature",
        "forecast_days": 1,
        "past_days": 2,
        "timezone": "Asia/Kolkata",
    }
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.get(url, params=params)
        res.raise_for_status()
        return res.json()


# ── Routes ────────────────────────────────────────────────────────────────────
@router.get("/summary", response_model=DashboardSummary)
async def get_dashboard_summary(
    lat: float = Query(settings.DEFAULT_LAT),
    lon: float = Query(settings.DEFAULT_LON),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    """Get current environmental summary — tries DB first, falls back to live API."""
    # Try latest from DB (within last 2 hours)
    cutoff = datetime.utcnow() - timedelta(hours=2)
    aq_result = await db.execute(
        select(AirQualityObservation)
        .where(AirQualityObservation.timestamp >= cutoff)
        .order_by(desc(AirQualityObservation.timestamp))
        .limit(1)
    )
    latest_aq = aq_result.scalar_one_or_none()

    wx_result = await db.execute(
        select(WeatherObservation)
        .where(WeatherObservation.timestamp >= cutoff)
        .order_by(desc(WeatherObservation.timestamp))
        .limit(1)
    )
    latest_wx = wx_result.scalar_one_or_none()

    # Fall back to live Open-Meteo if no recent DB data
    if not latest_aq:
        try:
            raw = await fetch_live_openmeteo_aqi(lat, lon)
            times = raw["hourly"]["time"]
            pm25s = raw["hourly"]["pm2_5"]
            pm10s = raw["hourly"]["pm10"]
            no2s = raw["hourly"]["nitrogen_dioxide"]
            o3s = raw["hourly"]["ozone"]
            # Get the latest non-null values
            for i in range(len(times) - 1, -1, -1):
                if pm25s[i] is not None:
                    pm25 = pm25s[i]
                    pm10 = pm10s[i] or 0
                    no2 = no2s[i] or 0
                    o3 = o3s[i] or 0
                    break
            else:
                pm25, pm10, no2, o3 = 0, 0, 0, 0
        except Exception as e:
            log.error("Open-Meteo AQ fetch failed", error=str(e))
            pm25, pm10, no2, o3 = 0, 0, 0, 0
    else:
        pm25 = latest_aq.pm2_5 or 0
        pm10 = latest_aq.pm10 or 0
        no2 = latest_aq.no2 or 0
        o3 = latest_aq.o3 or 0

    if not latest_wx:
        try:
            raw = await fetch_live_openmeteo_weather(lat, lon)
            temps = raw["hourly"]["temperature_2m"]
            rhs = raw["hourly"]["relative_humidity_2m"]
            winds = raw["hourly"]["wind_speed_10m"]
            for i in range(len(temps) - 1, -1, -1):
                if temps[i] is not None:
                    temp = temps[i]
                    rh = rhs[i] or 0
                    wind = winds[i] or 0
                    break
            else:
                temp, rh, wind = 25.0, 60.0, 10.0
        except Exception as e:
            log.error("Open-Meteo weather fetch failed", error=str(e))
            temp, rh, wind = 25.0, 60.0, 10.0
    else:
        temp = latest_wx.temperature_2m or 25.0
        rh = latest_wx.relative_humidity_2m or 60.0
        wind = latest_wx.wind_speed_10m or 0

    return DashboardSummary(
        pm25_current=round(pm25, 2),
        pm10_current=round(pm10, 2),
        no2_current=round(no2, 2),
        o3_current=round(o3, 2),
        temperature_c=round(temp, 2),
        humidity_pct=round(rh, 1),
        wind_speed_kmh=round(wind, 1),
        aqi_current=compute_aqi_pm25(pm25),
        updated_at=datetime.utcnow().isoformat() + "Z",
    )


@router.get("/aqi/history", response_model=List[AQIPoint])
async def get_aqi_history(
    lat: float = Query(settings.DEFAULT_LAT),
    lon: float = Query(settings.DEFAULT_LON),
    hours: int = Query(48, le=720),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    """AQI history from DB; if empty, fetch live from Open-Meteo."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    result = await db.execute(
        select(AirQualityObservation)
        .where(
            AirQualityObservation.timestamp >= cutoff,
            AirQualityObservation.lat.between(lat - 0.1, lat + 0.1),
            AirQualityObservation.lon.between(lon - 0.1, lon + 0.1),
        )
        .order_by(AirQualityObservation.timestamp)
        .limit(1000)
    )
    rows = result.scalars().all()

    if rows:
        return [
            AQIPoint(
                timestamp=r.timestamp.isoformat() + "Z",
                pm25=r.pm2_5 or 0,
                pm10=r.pm10 or 0,
                no2=r.no2 or 0,
                o3=r.o3 or 0,
            )
            for r in rows
        ]

    # Live fallback
    try:
        raw = await fetch_live_openmeteo_aqi(lat, lon)
        times = raw["hourly"]["time"]
        pm25s = raw["hourly"]["pm2_5"]
        pm10s = raw["hourly"]["pm10"]
        no2s = raw["hourly"]["nitrogen_dioxide"]
        o3s = raw["hourly"]["ozone"]
        points = []
        for i, t in enumerate(times):
            if pm25s[i] is not None:
                points.append(AQIPoint(
                    timestamp=t + ":00Z",
                    pm25=pm25s[i],
                    pm10=pm10s[i] or 0,
                    no2=no2s[i] or 0,
                    o3=o3s[i] or 0,
                ))
        return points
    except Exception as e:
        log.error("AQI history live fetch failed", error=str(e))
        return []


@router.get("/weather/history", response_model=List[WeatherPoint])
async def get_weather_history(
    lat: float = Query(settings.DEFAULT_LAT),
    lon: float = Query(settings.DEFAULT_LON),
    hours: int = Query(48, le=720),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    """Weather history — DB first, Open-Meteo fallback."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    result = await db.execute(
        select(WeatherObservation)
        .where(WeatherObservation.timestamp >= cutoff)
        .order_by(WeatherObservation.timestamp)
        .limit(1000)
    )
    rows = result.scalars().all()

    if rows:
        return [
            WeatherPoint(
                timestamp=r.timestamp.isoformat() + "Z",
                temperature_2m=r.temperature_2m or 0,
                precipitation=r.precipitation or 0,
                wind_speed_10m=r.wind_speed_10m or 0,
                relative_humidity_2m=r.relative_humidity_2m or 0,
            )
            for r in rows
        ]

    # Live fallback
    try:
        raw = await fetch_live_openmeteo_weather(lat, lon)
        times = raw["hourly"]["time"]
        temps = raw["hourly"]["temperature_2m"]
        rhs = raw["hourly"]["relative_humidity_2m"]
        precips = raw["hourly"]["precipitation"]
        winds = raw["hourly"]["wind_speed_10m"]
        return [
            WeatherPoint(
                timestamp=times[i] + ":00Z",
                temperature_2m=temps[i] or 0,
                precipitation=precips[i] or 0,
                wind_speed_10m=winds[i] or 0,
                relative_humidity_2m=rhs[i] or 0,
            )
            for i in range(len(times))
            if temps[i] is not None
        ]
    except Exception as e:
        log.error("Weather history live fetch failed", error=str(e))
        return []


@router.get("/water/history", response_model=List[WaterPoint])
async def get_water_history(
    site_id: str = Query("03218500"),
    days: int = Query(14, le=90),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    """USGS water gauge history from DB."""
    cutoff = datetime.utcnow() - timedelta(days=days)
    result = await db.execute(
        select(WaterQualityObservation)
        .where(
            WaterQualityObservation.site_id == site_id,
            WaterQualityObservation.timestamp >= cutoff,
        )
        .order_by(WaterQualityObservation.timestamp)
        .limit(2000)
    )
    rows = result.scalars().all()

    if not rows:
        return []

    return [
        WaterPoint(
            timestamp=r.timestamp.isoformat() + "Z",
            discharge_m3s=r.discharge_m3s or 0,
            temperature_c=r.temperature_c,
            dissolved_oxygen=r.dissolved_oxygen,
            site_name=r.site_name,
        )
        for r in rows
    ]


@router.get("/carbon/sectors", response_model=List[SectorEmission])
async def get_carbon_sectors(
    country: str = Query("IND"),
    limit: int = Query(10, le=50),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    """Climate TRACE sector emissions from DB.
    NOTE: This is annual estimates, not real-time telemetry.
    """
    result = await db.execute(
        select(CarbonEmission)
        .where(CarbonEmission.country == country)
        .order_by(desc(CarbonEmission.year), desc(CarbonEmission.emissions_tco2e))
        .limit(limit)
    )
    rows = result.scalars().all()

    return [
        SectorEmission(
            sector=r.sector,
            emissions_tco2e=r.emissions_tco2e,
            year=r.year,
            country=r.country,
        )
        for r in rows
    ]


@router.get("/stations", response_model=List[StationRow])
async def get_stations(
    city: str = Query("Pune"),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    """Latest reading from each monitoring station in a city."""
    cutoff = datetime.utcnow() - timedelta(hours=24)
    result = await db.execute(
        select(AirQualityObservation)
        .where(
            AirQualityObservation.city == city,
            AirQualityObservation.timestamp >= cutoff,
            AirQualityObservation.station_name.isnot(None),
        )
        .order_by(AirQualityObservation.station_name, desc(AirQualityObservation.timestamp))
    )
    rows = result.scalars().all()

    # Deduplicate — keep latest per station
    seen = {}
    for r in rows:
        if r.station_name not in seen:
            seen[r.station_name] = r

    return [
        StationRow(
            station=r.station_name,
            pm25=r.pm2_5 or 0,
            pm10=r.pm10 or 0,
            no2=r.no2 or 0,
            o3=r.o3 or 0,
            aqi=r.aqi or compute_aqi_pm25(r.pm2_5 or 0),
            status="active",
            updated_at=r.timestamp.isoformat() + "Z",
        )
        for r in seen.values()
    ]
