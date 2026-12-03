"""
EcoSphere AI — Database Models (SQLAlchemy async)

Postgres tables for structured environmental data (Layer 6A, 8).
"""

import enum
from datetime import datetime
from sqlalchemy import (
    Column, String, Float, Integer, DateTime, Enum, Text,
    Boolean, ForeignKey, Index, JSON
)
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, relationship
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from backend.config import settings


class Base(DeclarativeBase):
    pass


# ── Async Engine ──────────────────────────────────────────────────────────────
database_url = make_url(settings.DATABASE_URL)
if database_url.drivername in {"postgres", "postgresql"}:
    database_url = database_url.set(drivername="postgresql+asyncpg")

engine = create_async_engine(
    database_url,
    echo=settings.ENVIRONMENT == "development",
    pool_size=10,
    max_overflow=20,
    pool_pre_ping=True,
)

AsyncSessionLocal = async_sessionmaker(
    engine,
    expire_on_commit=False,
    class_=AsyncSession,
)


async def get_db():
    """FastAPI dependency — yields an async DB session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()


# ── User roles ────────────────────────────────────────────────────────────────
class UserRole(enum.Enum):
    admin = "admin"
    officer = "officer"
    policy_maker = "policy_maker"
    citizen = "citizen"


# ── Users ─────────────────────────────────────────────────────────────────────
class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.citizen)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_login = Column(DateTime, nullable=True)


# ── Weather observations ──────────────────────────────────────────────────────
class WeatherObservation(Base):
    """Hourly weather data from Open-Meteo Forecast API."""
    __tablename__ = "weather_observations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, nullable=False, index=True)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    city = Column(String(100), nullable=True)
    temperature_2m = Column(Float, nullable=True)           # °C
    apparent_temperature = Column(Float, nullable=True)     # °C
    relative_humidity_2m = Column(Float, nullable=True)     # %
    precipitation = Column(Float, nullable=True)            # mm
    wind_speed_10m = Column(Float, nullable=True)           # km/h
    wind_direction_10m = Column(Float, nullable=True)       # degrees
    surface_pressure = Column(Float, nullable=True)         # hPa
    cloud_cover = Column(Float, nullable=True)              # %
    weather_code = Column(Integer, nullable=True)           # WMO code
    source = Column(String(50), default="open-meteo")

    __table_args__ = (
        Index("ix_weather_ts_loc", "timestamp", "lat", "lon"),
    )


# ── Air quality observations ──────────────────────────────────────────────────
class AirQualityObservation(Base):
    """Hourly AQI data from Open-Meteo AQ API + OpenAQ v3."""
    __tablename__ = "air_quality_observations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, nullable=False, index=True)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    station_id = Column(String(100), nullable=True)
    station_name = Column(String(255), nullable=True)
    city = Column(String(100), nullable=True)
    country = Column(String(10), nullable=True)

    # Pollutants — all in µg/m³
    pm2_5 = Column(Float, nullable=True)
    pm10 = Column(Float, nullable=True)
    no2 = Column(Float, nullable=True)
    o3 = Column(Float, nullable=True)
    co = Column(Float, nullable=True)
    so2 = Column(Float, nullable=True)
    no = Column(Float, nullable=True)
    nox = Column(Float, nullable=True)

    # Computed AQI (US EPA scale)
    aqi = Column(Integer, nullable=True)
    aqi_category = Column(String(30), nullable=True)

    # WHO exceedance flags
    pm25_exceeds_who_24h = Column(Boolean, nullable=True)   # WHO: 15 µg/m³
    pm25_exceeds_who_annual = Column(Boolean, nullable=True) # WHO: 5 µg/m³
    no2_exceeds_who_24h = Column(Boolean, nullable=True)    # WHO: 25 µg/m³

    source = Column(String(50), nullable=False, default="open-meteo-aq")
    is_validated = Column(Boolean, default=False)

    __table_args__ = (
        Index("ix_aq_ts_station", "timestamp", "station_id"),
        Index("ix_aq_ts_loc", "timestamp", "lat", "lon"),
    )


# ── Water quality observations ────────────────────────────────────────────────
class WaterQualityObservation(Base):
    """Real-time USGS Water Services gauge data."""
    __tablename__ = "water_quality_observations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime, nullable=False, index=True)
    site_id = Column(String(20), nullable=False, index=True)
    site_name = Column(String(255), nullable=True)
    lat = Column(Float, nullable=True)
    lon = Column(Float, nullable=True)
    state = Column(String(10), nullable=True)

    # Measurements
    discharge_m3s = Column(Float, nullable=True)            # m³/s (converted from cfs)
    gage_height_m = Column(Float, nullable=True)            # m (converted from ft)
    temperature_c = Column(Float, nullable=True)            # °C
    dissolved_oxygen = Column(Float, nullable=True)         # mg/L
    specific_conductance = Column(Float, nullable=True)     # µS/cm
    turbidity = Column(Float, nullable=True)                # FNU
    ph = Column(Float, nullable=True)

    source = Column(String(50), default="usgs")

    __table_args__ = (
        Index("ix_water_ts_site", "timestamp", "site_id"),
    )


# ── Carbon emissions ──────────────────────────────────────────────────────────
class CarbonEmission(Base):
    """Annual sector emissions from Climate TRACE."""
    __tablename__ = "carbon_emissions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    country = Column(String(10), nullable=False, index=True)  # ISO 3166-1 alpha-3
    sector = Column(String(100), nullable=False)
    subsector = Column(String(100), nullable=True)
    year = Column(Integer, nullable=False)
    emissions_tco2e = Column(Float, nullable=False)           # tCO₂e
    emissions_n2o_co2e = Column(Float, nullable=True)
    emissions_ch4_co2e = Column(Float, nullable=True)
    source = Column(String(50), default="climate-trace")
    ingested_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        Index("ix_carbon_country_year", "country", "year"),
    )


# ── Alerts ────────────────────────────────────────────────────────────────────
class EnvironmentalAlert(Base):
    """Threshold exceedance alerts generated by the monitoring pipeline."""
    __tablename__ = "environmental_alerts"

    id = Column(String(36), primary_key=True)
    pollutant = Column(String(20), nullable=False)
    station_id = Column(String(100), nullable=True)
    station_name = Column(String(255), nullable=True)
    city = Column(String(100), nullable=True)
    country = Column(String(10), nullable=True)
    value = Column(Float, nullable=False)
    unit = Column(String(20), nullable=False)
    threshold = Column(Float, nullable=False)
    threshold_source = Column(String(50), nullable=False)  # e.g. "WHO 24h", "CPCB"
    severity = Column(String(20), nullable=False)           # warning / danger / critical
    description = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)
    resolved_at = Column(DateTime, nullable=True)

    __table_args__ = (
        Index("ix_alert_started_severity", "started_at", "severity"),
    )


# ── Generated reports ─────────────────────────────────────────────────────────
class GeneratedReport(Base):
    __tablename__ = "generated_reports"

    id = Column(String(36), primary_key=True)
    title = Column(String(255), nullable=False)
    report_type = Column(String(50), nullable=False)
    city = Column(String(100), nullable=True)
    period_days = Column(Integer, nullable=True)
    status = Column(String(20), default="generating")  # generating / ready / failed
    file_path = Column(String(500), nullable=True)
    file_size_kb = Column(Float, nullable=True)
    generated_at = Column(DateTime, default=datetime.utcnow, index=True)
    requested_by = Column(String(36), ForeignKey("users.id"), nullable=True)
    download_url = Column(String(500), nullable=True)
    metadata_json = Column(JSON, nullable=True)
