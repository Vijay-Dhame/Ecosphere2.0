"""
EcoSphere AI — Alerts API
"""

import uuid
import structlog
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel

from backend.db.database import get_db, EnvironmentalAlert
from backend.api.auth import get_current_user

log = structlog.get_logger(__name__)
router = APIRouter()


class AlertOut(BaseModel):
    id: str
    pollutant: str
    station: Optional[str] = None
    city: Optional[str] = None
    value: float
    unit: str
    threshold: float
    threshold_source: str
    severity: str
    description: Optional[str] = None
    started_at: str
    resolved_at: Optional[str] = None


@router.get("", response_model=List[AlertOut])
async def list_alerts(
    severity: Optional[str] = Query(None),
    active_only: Optional[bool] = Query(None),
    city: Optional[str] = Query(None),
    limit: int = Query(200, le=500),
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    stmt = select(EnvironmentalAlert).order_by(desc(EnvironmentalAlert.started_at))

    if severity:
        stmt = stmt.where(EnvironmentalAlert.severity == severity)
    if active_only is True:
        stmt = stmt.where(EnvironmentalAlert.resolved_at.is_(None))
    if active_only is False:
        stmt = stmt.where(EnvironmentalAlert.resolved_at.isnot(None))
    if city:
        stmt = stmt.where(EnvironmentalAlert.city == city)

    stmt = stmt.limit(limit)
    result = await db.execute(stmt)
    rows = result.scalars().all()

    return [
        AlertOut(
            id=r.id,
            pollutant=r.pollutant,
            station=r.station_name,
            city=r.city,
            value=r.value,
            unit=r.unit,
            threshold=r.threshold,
            threshold_source=r.threshold_source,
            severity=r.severity,
            description=r.description,
            started_at=r.started_at.isoformat() + "Z",
            resolved_at=r.resolved_at.isoformat() + "Z" if r.resolved_at else None,
        )
        for r in rows
    ]


@router.post("/seed-demo")
async def seed_demo_alerts(db: AsyncSession = Depends(get_db)):
    """Seed realistic demo alerts for Pune. Dev only."""
    from backend.config import settings
    if settings.ENVIRONMENT != "development":
        from fastapi import HTTPException
        raise HTTPException(403, "Dev only")

    demo_alerts = [
        {"pollutant": "PM2.5", "station_name": "Bhosari", "city": "Pune", "value": 88.4, "unit": "µg/m³", "threshold": 15.0, "threshold_source": "WHO 24h", "severity": "critical", "description": "PM2.5 at Bhosari Industrial Zone is 5.9× the WHO 24-hour guideline. Heavy industrial activity and stagnant air mass contributing.", "started_at": datetime.utcnow() - timedelta(hours=6)},
        {"pollutant": "PM2.5", "station_name": "Pimpri", "city": "Pune", "value": 67.3, "unit": "µg/m³", "threshold": 15.0, "threshold_source": "WHO 24h", "severity": "danger", "description": "PM2.5 at Pimpri MIDC exceeds WHO guideline 4.5×. Vehicular traffic and MIDC industrial corridor.", "started_at": datetime.utcnow() - timedelta(hours=9)},
        {"pollutant": "PM10", "station_name": "Alandi Road", "city": "Pune", "value": 94.3, "unit": "µg/m³", "threshold": 45.0, "threshold_source": "WHO 24h", "severity": "danger", "description": "PM10 at Alandi Road exceeds WHO guideline 2.1×. Construction activity and road dust.", "started_at": datetime.utcnow() - timedelta(hours=12)},
        {"pollutant": "NO2", "station_name": "Shivajinagar", "city": "Pune", "value": 42.1, "unit": "µg/m³", "threshold": 25.0, "threshold_source": "WHO 24h", "severity": "warning", "description": "NO₂ at Shivajinagar exceeds WHO guideline 1.7×. High vehicular traffic density.", "started_at": datetime.utcnow() - timedelta(hours=3)},
        {"pollutant": "PM2.5", "station_name": "Katraj", "city": "Pune", "value": 12.8, "unit": "µg/m³", "threshold": 15.0, "threshold_source": "WHO 24h", "severity": "warning", "description": "PM2.5 within WHO guideline but approaching threshold.", "started_at": datetime.utcnow() - timedelta(hours=48), "resolved_at": datetime.utcnow() - timedelta(hours=24)},
    ]

    for d in demo_alerts:
        alert = EnvironmentalAlert(id=str(uuid.uuid4()), **{k: v for k, v in d.items()})
        db.add(alert)
    await db.commit()
    return {"seeded": len(demo_alerts)}
