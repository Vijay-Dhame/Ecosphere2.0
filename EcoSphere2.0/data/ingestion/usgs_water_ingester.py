"""
EcoSphere AI — USGS Water Services Ingester (Phase 2, Layer 8→6A)

Pulls real-time gauge data from USGS Water Services API (no key required).
Converts from imperial (cfs, ft) to metric (m³/s, m).
Lands in Postgres water_quality_observations.

USGS parameter codes:
  00060 — Discharge (ft³/s)
  00065 — Gage height (ft)
  00010 — Water temperature (°C)
  00300 — Dissolved oxygen (mg/L)
  00095 — Specific conductance (µS/cm)
"""

import asyncio
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import httpx
import structlog
from datetime import datetime
from sqlalchemy.ext.asyncio import AsyncSession

from backend.config import settings
from backend.db.database import AsyncSessionLocal, WaterQualityObservation

log = structlog.get_logger(__name__)

CFS_TO_M3S = 0.028316846592
FT_TO_M = 0.3048

# Well-known USGS gauge sites for demonstration
USGS_SITES = [
    {"site_id": "03218500", "name": "Big Sandy Creek at Rockville, WV", "state": "WV"},
    {"site_id": "01646500", "name": "Potomac River near Washington DC", "state": "DC"},
    {"site_id": "11447650", "name": "Sacramento River at Freeport, CA", "state": "CA"},
    {"site_id": "02087500", "name": "Neuse River near Clayton, NC", "state": "NC"},
]

PARAM_CODES = "00060,00065,00010,00300,00095"


async def fetch_usgs_site(site_id: str, period: str = "P14D") -> dict:
    url = f"{settings.USGS_BASE_URL}/iv/"
    params = {"sites": site_id, "parameterCd": PARAM_CODES, "period": period, "format": "json"}
    async with httpx.AsyncClient(timeout=30.0) as client:
        res = await client.get(url, params=params)
        res.raise_for_status()
        return res.json()


async def ingest_usgs_site(site: dict, db: AsyncSession, period: str = "P14D"):
    try:
        raw = await fetch_usgs_site(site["site_id"], period)
    except Exception as e:
        log.error("USGS fetch failed", site_id=site["site_id"], error=str(e))
        return 0

    time_series = raw.get("value", {}).get("timeSeries", [])
    if not time_series:
        return 0

    # Build per-timestamp records
    data_by_time: dict[str, dict] = {}
    for ts in time_series:
        param_code = ts.get("variable", {}).get("variableCode", [{}])[0].get("value", "")
        for val in ts.get("values", [{}])[0].get("value", []):
            t = val.get("dateTime", "")
            v = val.get("value")
            if not v or v == "-999999":
                continue
            try:
                fv = float(v)
            except ValueError:
                continue
            if t not in data_by_time:
                data_by_time[t] = {"timestamp": t}
            data_by_time[t][param_code] = fv

    # Build ORM objects
    inserted = 0
    for t, d in sorted(data_by_time.items()):
        try:
            ts_dt = datetime.fromisoformat(t.replace("Z", "+00:00").replace("+00:00", ""))
        except ValueError:
            continue

        obs = WaterQualityObservation(
            timestamp=ts_dt,
            site_id=site["site_id"],
            site_name=site["name"],
            state=site["state"],
            discharge_m3s=d.get("00060", 0) * CFS_TO_M3S if d.get("00060") else None,
            gage_height_m=d.get("00065", 0) * FT_TO_M if d.get("00065") else None,
            temperature_c=d.get("00010"),
            dissolved_oxygen=d.get("00300"),
            specific_conductance=d.get("00095"),
            source="usgs",
        )
        db.add(obs)
        inserted += 1

    await db.commit()
    log.info("USGS ingested", site_id=site["site_id"], records=inserted)
    return inserted


async def run_ingestion(period: str = "P14D"):
    total = 0
    async with AsyncSessionLocal() as db:
        for site in USGS_SITES:
            n = await ingest_usgs_site(site, db, period)
            total += n
            await asyncio.sleep(1.0)  # USGS rate limit courtesy
    log.info("USGS ingestion complete", total_records=total)
    return total


if __name__ == "__main__":
    asyncio.run(run_ingestion("P14D"))
