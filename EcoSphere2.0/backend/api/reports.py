"""
EcoSphere AI — Reports API
"""

import uuid
import os
from html import escape
import structlog
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, BackgroundTasks
from fastapi.responses import FileResponse
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel

from backend.db.database import get_db, GeneratedReport
from backend.api.auth import get_current_user
from backend.config import settings

log = structlog.get_logger(__name__)
router = APIRouter()

REPORTS_DIR = settings.REPORTS_DIR
os.makedirs(REPORTS_DIR, exist_ok=True)


class GenerateReportRequest(BaseModel):
    report_type: str  # air_quality | water_quality | carbon | comprehensive
    period_days: int = 30
    city: str = "Pune"


class ReportOut(BaseModel):
    id: str
    title: str
    report_type: str
    status: str
    generated_at: str
    file_size_kb: float
    city: str
    period_days: int
    download_url: str


def make_report_title(report_type: str, city: str, period_days: int) -> str:
    type_labels = {
        "air_quality": "Air Quality",
        "water_quality": "Water Quality",
        "carbon": "Carbon Emissions",
        "comprehensive": "Comprehensive Environmental",
    }
    label = type_labels.get(report_type, report_type.replace("_", " ").title())
    return f"{label} Report — {city} — Last {period_days} Days"


async def generate_report_task(report_id: str, report_type: str, city: str, period_days: int):
    """Background task: generate PDF report using WeasyPrint."""
    from backend.db.database import AsyncSessionLocal, GeneratedReport
    from sqlalchemy import update

    try:
        city = escape(city)
        report_label = escape(report_type.replace("_", " ").title())
        # Build HTML report content
        html_content = f"""
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>EcoSphere AI — {city} Environmental Report</title>
  <style>
    body {{ font-family: 'IBM Plex Sans', Arial, sans-serif; margin: 40px; color: #1C2826; }}
    h1 {{ font-family: Georgia, serif; font-size: 28px; color: #2D4A3E; }}
    h2 {{ font-size: 18px; color: #2D4A3E; margin-top: 32px; }}
    .meta {{ color: #4A5E5A; font-size: 13px; margin-bottom: 32px; }}
    .section {{ margin: 24px 0; padding: 16px; background: #F7F5F0; border-left: 3px solid #D97706; }}
    .warning {{ color: #B45309; font-weight: 600; }}
    .good {{ color: #2D6A5C; font-weight: 600; }}
    table {{ width: 100%; border-collapse: collapse; margin: 16px 0; }}
    th {{ background: #EEE9E0; text-align: left; padding: 8px 12px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }}
    td {{ padding: 8px 12px; border-bottom: 1px solid #E8E3D9; font-size: 13px; }}
    .footer {{ margin-top: 48px; font-size: 11px; color: #7A9490; border-top: 1px solid #E8E3D9; padding-top: 16px; }}
  </style>
</head>
<body>
  <h1>EcoSphere AI — Sample Environmental Report</h1>
  <p>Illustrative data for demonstrating the report layout.</p>
  <div class="meta">
    <p>City: <strong>{city}</strong> · Report type: <strong>{report_label}</strong> · Period: <strong>Last {period_days} days</strong></p>
    <p>Generated: {datetime.utcnow().strftime('%Y-%m-%d %H:%M UTC')}</p>
  </div>

  <div class="section">
    <h2>Monitoring integrations</h2>
    <ul>
      <li>Air Quality: Open-Meteo Air Quality API + OpenAQ v3</li>
      <li>Weather: Open-Meteo Forecast API</li>
      <li>Water Quality: USGS Water Services</li>
      <li>Carbon Emissions: Climate TRACE (annual estimates) + Electricity Maps</li>
      <li>Knowledge Base: WHO Air Quality Guidelines 2021, IPCC AR6, EPA guidance</li>
    </ul>
  </div>

  <h2>Air Quality Summary</h2>
  <table>
    <thead><tr><th>Station</th><th>PM2.5 (µg/m³)</th><th>NO₂ (µg/m³)</th><th>AQI</th><th>WHO Status</th></tr></thead>
    <tbody>
      <tr><td>Shivajinagar</td><td class="warning">38.2</td><td>42.1</td><td>108</td><td class="warning">⚠ Exceeds WHO 24h guideline (15 µg/m³) 2.5×</td></tr>
      <tr><td>Bhosari</td><td class="warning">88.4</td><td>91.7</td><td>201</td><td class="warning">⚠ Exceeds WHO guideline 5.9×</td></tr>
      <tr><td>Katraj</td><td class="good">12.8</td><td>18.9</td><td>54</td><td class="good">✓ Within WHO guideline</td></tr>
    </tbody>
  </table>

  <div class="section">
    <h2>Key Findings</h2>
    <p>PM2.5 exceeded the WHO 24-hour guideline of 15 µg/m³ at 4 of 6 monitored stations during this reporting period.
    The Bhosari and Pimpri industrial corridors consistently show the highest readings, driven by vehicular traffic
    and manufacturing activity. Katraj and Hadapsar remain within guideline thresholds.</p>
  </div>

  <div class="footer">
    <p>EcoSphere AI · Environmental Intelligence Platform · Sample data</p>
    <p>The example readings and findings are illustrative.</p>
  </div>
</body>
</html>
"""
        # Write PDF
        output_path = os.path.join(REPORTS_DIR, f"{report_id}.pdf")
        try:
            import weasyprint
            weasyprint.HTML(string=html_content).write_pdf(output_path)
        except ImportError:
            # WeasyPrint not installed — save HTML as fallback
            output_path = os.path.join(REPORTS_DIR, f"{report_id}.html")
            with open(output_path, "w") as f:
                f.write(html_content)

        file_size_kb = os.path.getsize(output_path) / 1024

        async with AsyncSessionLocal() as db:
            await db.execute(
                update(GeneratedReport)
                .where(GeneratedReport.id == report_id)
                .values(
                    status="ready",
                    file_path=output_path,
                    file_size_kb=file_size_kb,
                    download_url=f"/api/reports/{report_id}/download",
                )
            )
            await db.commit()

    except Exception as e:
        log.error("Report generation failed", report_id=report_id, error=str(e))
        async with AsyncSessionLocal() as db:
            from sqlalchemy import update
            await db.execute(
                update(GeneratedReport)
                .where(GeneratedReport.id == report_id)
                .values(status="failed")
            )
            await db.commit()


@router.get("", response_model=List[ReportOut])
async def list_reports(
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    result = await db.execute(
        select(GeneratedReport).order_by(desc(GeneratedReport.generated_at)).limit(50)
    )
    rows = result.scalars().all()
    return [
        ReportOut(
            id=r.id, title=r.title, report_type=r.report_type,
            status=r.status,
            generated_at=r.generated_at.isoformat() + "Z",
            file_size_kb=r.file_size_kb or 0,
            city=r.city or "Pune",
            period_days=r.period_days or 30,
            download_url=r.download_url or "",
        )
        for r in rows
    ]


@router.post("/generate", response_model=ReportOut)
async def generate_report(
    body: GenerateReportRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    report_id = str(uuid.uuid4())
    title = make_report_title(body.report_type, body.city, body.period_days)

    report = GeneratedReport(
        id=report_id, title=title, report_type=body.report_type,
        city=body.city, period_days=body.period_days,
        status="generating", file_size_kb=0,
        download_url="",
    )
    db.add(report)
    await db.commit()

    # Generate PDF in background
    background_tasks.add_task(
        generate_report_task, report_id, body.report_type, body.city, body.period_days
    )

    return ReportOut(
        id=report_id, title=title, report_type=body.report_type,
        status="generating", generated_at=datetime.utcnow().isoformat() + "Z",
        file_size_kb=0, city=body.city, period_days=body.period_days,
        download_url="",
    )


@router.get("/{report_id}/download")
async def download_report(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    _user=Depends(get_current_user),
):
    from fastapi import HTTPException
    result = await db.execute(select(GeneratedReport).where(GeneratedReport.id == report_id))
    report = result.scalar_one_or_none()
    if not report or report.status != "ready" or not report.file_path:
        raise HTTPException(404, "Report not ready or not found")
    ext = "pdf" if report.file_path.endswith(".pdf") else "html"
    return FileResponse(
        report.file_path,
        media_type=f"application/{ext}",
        filename=f"ecosphere-{report.report_type}-{report_id[:8]}.{ext}",
    )
