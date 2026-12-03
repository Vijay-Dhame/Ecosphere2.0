"""
EcoSphere AI — APScheduler Ingestion Scheduler (Layer 8)

Runs ingestion jobs on a schedule without needing a separate worker.
FastAPI startup hook triggers this.

Schedules:
  - Every 1 hour: Open-Meteo weather + AQI (4 cities)
  - Every 15 min: USGS water gauge (live gauges)
  - Daily at 02:00 UTC: Climate TRACE + alert detection
  - Weekly: Retrain AQI model if enough new data
"""

import asyncio
import structlog
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

log = structlog.get_logger(__name__)

scheduler: AsyncIOScheduler | None = None


async def job_ingest_openmeteo():
    """Hourly Open-Meteo ingestion."""
    try:
        from data.ingestion.open_meteo_ingester import run_ingestion
        result = await run_ingestion(past_days=1)
        log.info("Scheduled Open-Meteo ingestion", **result)
    except Exception as e:
        log.error("Open-Meteo ingestion job failed", error=str(e))


async def job_ingest_usgs():
    """Every 15-minute USGS water gauge pull."""
    try:
        from data.ingestion.usgs_water_ingester import run_ingestion
        n = await run_ingestion(period="PT3H")  # Last 3 hours
        log.info("Scheduled USGS ingestion", records=n)
    except Exception as e:
        log.error("USGS ingestion job failed", error=str(e))


async def job_ingest_climate_trace():
    """Daily Climate TRACE ingestion (annual data — refresh monthly in practice)."""
    try:
        from data.ingestion.climate_trace_ingester import run_ingestion
        n = await run_ingestion()
        log.info("Scheduled Climate TRACE ingestion", records=n)
    except Exception as e:
        log.error("Climate TRACE ingestion job failed", error=str(e))


async def job_detect_alerts():
    """Daily alert detection — scan latest AQI data for WHO exceedances."""
    try:
        await detect_and_upsert_alerts()
    except Exception as e:
        log.error("Alert detection job failed", error=str(e))


async def detect_and_upsert_alerts():
    """Scan latest AQI observations and write alerts to Postgres."""
    import uuid
    from datetime import datetime, timedelta
    from sqlalchemy import select
    from backend.db.database import AsyncSessionLocal, AirQualityObservation, EnvironmentalAlert

    WHO_THRESHOLDS = {"pm2_5": (15.0, "WHO 24h", "µg/m³"), "pm10": (45.0, "WHO 24h", "µg/m³"), "no2": (25.0, "WHO 24h", "µg/m³")}

    async with AsyncSessionLocal() as db:
        cutoff = datetime.utcnow() - timedelta(hours=24)
        result = await db.execute(
            select(AirQualityObservation)
            .where(AirQualityObservation.timestamp >= cutoff)
        )
        obs = result.scalars().all()

        for row in obs:
            for field, (threshold, source, unit) in WHO_THRESHOLDS.items():
                value = getattr(row, field, None) or getattr(row, f"pm2_5" if field == "pm2_5" else field, None)
                if value is None or value <= threshold:
                    continue

                severity = "critical" if value > threshold * 3 else "danger" if value > threshold * 2 else "warning"
                alert = EnvironmentalAlert(
                    id=str(uuid.uuid4()),
                    pollutant=field.upper().replace("_", ".").replace("PM2.5", "PM2.5"),
                    station_id=row.station_id,
                    station_name=row.station_name,
                    city=row.city,
                    country=row.country,
                    value=value,
                    unit=unit,
                    threshold=threshold,
                    threshold_source=source,
                    severity=severity,
                    description=f"{field.upper()} at {row.station_name or row.city or 'Unknown'} is {value/threshold:.1f}× the {source} guideline ({threshold} {unit}).",
                    started_at=row.timestamp,
                )
                db.add(alert)

        await db.commit()
        log.info("Alert detection complete", observations=len(obs))


def start_scheduler():
    """Initialize and start the APScheduler."""
    global scheduler
    if scheduler:
        return

    scheduler = AsyncIOScheduler()

    # Hourly — Open-Meteo
    scheduler.add_job(
        job_ingest_openmeteo,
        trigger=IntervalTrigger(hours=1, jitter=120),
        id="open_meteo_hourly",
        replace_existing=True,
        max_instances=1,
    )

    # Every 15 min — USGS water
    scheduler.add_job(
        job_ingest_usgs,
        trigger=IntervalTrigger(minutes=15, jitter=60),
        id="usgs_15min",
        replace_existing=True,
        max_instances=1,
    )

    # Daily at 02:00 UTC — Climate TRACE + alerts
    scheduler.add_job(
        job_ingest_climate_trace,
        trigger=CronTrigger(hour=2, minute=0),
        id="climate_trace_daily",
        replace_existing=True,
    )
    scheduler.add_job(
        job_detect_alerts,
        trigger=CronTrigger(hour=3, minute=0),
        id="alert_detection_daily",
        replace_existing=True,
    )

    scheduler.start()
    log.info("Scheduler started", jobs=len(scheduler.get_jobs()))


def stop_scheduler():
    global scheduler
    if scheduler:
        scheduler.shutdown(wait=False)
        scheduler = None
        log.info("Scheduler stopped")
