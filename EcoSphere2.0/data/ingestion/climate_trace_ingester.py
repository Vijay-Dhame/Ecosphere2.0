"""
EcoSphere AI — Climate TRACE Ingester (Phase 2, Layer 8→6A)

Pulls sector-level GHG emissions from Climate TRACE API.
Lands in Postgres carbon_emissions table.

NOTE: Climate TRACE data is annual sector estimates — NOT real-time telemetry.
This is clearly stated in code comments and UI copy.
"""

import asyncio
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import httpx
import structlog
from datetime import datetime

from backend.config import settings
from backend.db.database import AsyncSessionLocal, CarbonEmission

log = structlog.get_logger(__name__)

# Countries to ingest — ISO 3166-1 alpha-3
COUNTRIES = ["IND", "CHN", "USA", "GBR", "DEU", "BRA", "JPN", "ZAF"]
YEARS = [2021, 2022]


async def fetch_country_emissions(country: str, year: int) -> list:
    """Fetch sector emissions from Climate TRACE API."""
    url = f"{settings.CLIMATE_TRACE_BASE_URL}/country/emissions"
    params = {"since": year, "to": year, "countries": country}
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.get(url, params=params)
            res.raise_for_status()
            return res.json() if isinstance(res.json(), list) else []
    except Exception as e:
        log.warning("Climate TRACE fetch failed", country=country, year=year, error=str(e))
        return []


async def ingest_country(country: str, year: int, db):
    data = await fetch_country_emissions(country, year)
    if not data:
        # API may be down or return no data — log and continue
        log.warning("No Climate TRACE data returned", country=country, year=year)
        return 0

    inserted = 0
    for record in data:
        # Parse Climate TRACE response format
        sector = record.get("sector", record.get("name", "unknown"))
        emissions = record.get("co2", record.get("emissions", {}).get("co2e_100yr", 0)) or 0

        emission = CarbonEmission(
            country=country,
            sector=sector,
            subsector=record.get("subsector"),
            year=year,
            emissions_tco2e=float(emissions),
            emissions_n2o_co2e=record.get("n2o", record.get("emissions", {}).get("n2o_co2e", None)),
            emissions_ch4_co2e=record.get("ch4", record.get("emissions", {}).get("ch4_co2e", None)),
            source="climate-trace",
            ingested_at=datetime.utcnow(),
        )
        db.add(emission)
        inserted += 1

    await db.commit()
    log.info("Climate TRACE ingested", country=country, year=year, records=inserted)
    return inserted


async def run_ingestion():
    """
    Ingest all countries and years.
    NOTE: This is annual data — run once and update periodically,
    not on an hourly schedule.
    """
    total = 0
    async with AsyncSessionLocal() as db:
        for country in COUNTRIES:
            for year in YEARS:
                n = await ingest_country(country, year, db)
                total += n
                await asyncio.sleep(0.5)
    log.info("Climate TRACE ingestion complete", total_records=total)
    return total


if __name__ == "__main__":
    asyncio.run(run_ingestion())
