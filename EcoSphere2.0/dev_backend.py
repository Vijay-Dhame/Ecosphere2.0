"""
EcoSphere AI — Lightweight Dev Backend (no Postgres required)

Serves real live data directly from Open-Meteo APIs + mocked auth.
Run with: python dev_backend.py

This is NOT the production backend — it's a zero-dependency demo server
so you can see the full frontend UI working without Docker.
"""

import json
import math
import uuid
import asyncio
import time
from datetime import datetime, timedelta, timezone
from typing import Optional
from contextlib import asynccontextmanager

try:
    import httpx
    from fastapi import FastAPI, Request, Response, HTTPException
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse, StreamingResponse
    from pydantic import BaseModel
except ImportError:
    print("\n❌ Missing packages. Run:\n  pip install fastapi uvicorn httpx\n")
    raise

# ── Simple in-memory store ────────────────────────────────────────────────────
DEMO_USERS = {
    "admin@ecosphere.ai":    {"id": "u1", "name": "EcoSphere Admin",         "role": "admin",   "password": "admin123"},
    "officer@pune.gov.in":   {"id": "u2", "name": "Priya Sharma (Officer)",  "role": "officer", "password": "officer123"},
    "citizen@example.com":   {"id": "u3", "name": "Arjun Patil",             "role": "citizen", "password": "citizen123"},
}

PUNE_LAT, PUNE_LON = 18.5204, 73.8567

# ── Open-Meteo live fetch ─────────────────────────────────────────────────────
async def get_live_aqi(lat=PUNE_LAT, lon=PUNE_LON):
    try:
        async with httpx.AsyncClient(timeout=12) as c:
            r = await c.get(
                "https://air-quality-api.open-meteo.com/v1/air-quality",
                params={
                    "latitude": lat, "longitude": lon,
                    "hourly": "pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide",
                    "past_days": 2, "forecast_days": 0,
                    "timezone": "Asia/Kolkata",
                }
            )
            return r.json()
    except Exception as e:
        print(f"[Open-Meteo AQ] {e}")
        return None


async def get_live_weather(lat=PUNE_LAT, lon=PUNE_LON):
    try:
        async with httpx.AsyncClient(timeout=12) as c:
            r = await c.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": lat, "longitude": lon,
                    "hourly": "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,apparent_temperature",
                    "past_days": 2, "forecast_days": 0,
                    "timezone": "Asia/Kolkata",
                }
            )
            return r.json()
    except Exception as e:
        print(f"[Open-Meteo Weather] {e}")
        return None


def aqi_from_pm25(pm25: float) -> int:
    bps = [(0,12,0,50),(12.1,35.4,51,100),(35.5,55.4,101,150),(55.5,150.4,151,200),(150.5,250.4,201,300)]
    for c_lo,c_hi,i_lo,i_hi in bps:
        if c_lo <= pm25 <= c_hi:
            return round(((i_hi-i_lo)/(c_hi-c_lo))*(pm25-c_lo)+i_lo)
    return 301


# ── Lifespan ──────────────────────────────────────────────────────────────────
_cache: dict = {}

@asynccontextmanager
async def lifespan(app):
    print("\n[EcoSphere AI] Dev Backend starting...")
    print("   Fetching live data from Open-Meteo (Pune)...\n")
    aq = await get_live_aqi()
    wx = await get_live_weather()
    _cache["aq"] = aq
    _cache["wx"] = wx
    if aq:
        h = aq["hourly"]
        for i in range(len(h["time"])-1,-1,-1):
            if h["pm2_5"][i] is not None:
                pm25 = h["pm2_5"][i]
                print(f"   [OK] Live PM2.5 (Pune): {pm25:.1f} ug/m3  (WHO 24h limit: 15 ug/m3)")
                break
    if wx:
        h = wx["hourly"]
        for i in range(len(h["time"])-1,-1,-1):
            if h["temperature_2m"][i] is not None:
                print(f"   [OK] Live Temperature:  {h['temperature_2m'][i]:.1f} C")
                break
    print("\n   API ready -> http://localhost:8080\n")
    yield
    print("\nEcoSphere dev backend shutting down.")


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(title="EcoSphere AI Dev Backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173","http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Auth endpoints ────────────────────────────────────────────────────────────
class LoginForm(BaseModel):
    username: str
    password: str


@app.post("/api/auth/login")
async def login(request: Request):
    content_type = request.headers.get("content-type", "")
    if "form" in content_type:
        form = await request.form()
        username = str(form.get("username", ""))
        password = str(form.get("password", ""))
    else:
        body = await request.json()
        username = body.get("username", "")
        password = body.get("password", "")

    user = DEMO_USERS.get(username)
    if not user or user["password"] != password:
        raise HTTPException(status_code=401, detail="Incorrect email or password")

    # Simple mock JWT (not cryptographically signed — dev only)
    fake_token = f"dev.{user['id']}.{user['role']}.{int(time.time())}"
    return {
        "access_token": fake_token,
        "refresh_token": fake_token + ".refresh",
        "token_type": "bearer",
        "user": {"id": user["id"], "email": username, "name": user["name"], "role": user["role"]},
    }


@app.get("/api/auth/me")
async def me():
    return {"id": "u2", "email": "officer@pune.gov.in", "name": "Priya Sharma", "role": "officer"}


# ── Monitoring endpoints ──────────────────────────────────────────────────────
def extract_latest(data: Optional[dict], key: str, default=0.0):
    if not data:
        return default
    vals = data["hourly"].get(key, [])
    for v in reversed(vals):
        if v is not None:
            return v
    return default


@app.get("/api/monitoring/summary")
async def summary():
    aq = _cache.get("aq") or await get_live_aqi()
    wx = _cache.get("wx") or await get_live_weather()

    pm25 = extract_latest(aq, "pm2_5", 28.4)
    return {
        "pm25_current": pm25,
        "pm10_current": extract_latest(aq, "pm10", 52.1),
        "no2_current": extract_latest(aq, "nitrogen_dioxide", 38.7),
        "o3_current": extract_latest(aq, "ozone", 61.2),
        "temperature_c": extract_latest(wx, "temperature_2m", 29.3),
        "humidity_pct": extract_latest(wx, "relative_humidity_2m", 68.0),
        "wind_speed_kmh": extract_latest(wx, "wind_speed_10m", 12.4),
        "aqi_current": aqi_from_pm25(pm25),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/monitoring/aqi/history")
async def aqi_history(lat: float = PUNE_LAT, lon: float = PUNE_LON, hours: int = 48):
    aq = _cache.get("aq") or await get_live_aqi(lat, lon)
    if not aq:
        return []

    h = aq["hourly"]
    times, pm25s, pm10s, no2s, o3s = h["time"], h["pm2_5"], h["pm10"], h["nitrogen_dioxide"], h["ozone"]
    result = []
    for i, t in enumerate(times):
        if pm25s[i] is not None:
            result.append({
                "timestamp": t + ":00Z",
                "pm25": pm25s[i],
                "pm10": pm10s[i] or 0,
                "no2": no2s[i] or 0,
                "o3": o3s[i] or 0,
            })
    return result[-hours:]


@app.get("/api/monitoring/weather/history")
async def weather_history(lat: float = PUNE_LAT, lon: float = PUNE_LON, hours: int = 48):
    wx = _cache.get("wx") or await get_live_weather(lat, lon)
    if not wx:
        return []

    h = wx["hourly"]
    result = []
    for i, t in enumerate(h["time"]):
        if h["temperature_2m"][i] is not None:
            result.append({
                "timestamp": t + ":00Z",
                "temperature_2m": h["temperature_2m"][i],
                "precipitation": h["precipitation"][i] or 0,
                "wind_speed_10m": h["wind_speed_10m"][i] or 0,
                "relative_humidity_2m": h["relative_humidity_2m"][i] or 0,
            })
    return result[-hours:]


@app.get("/api/monitoring/water/history")
async def water_history():
    # Realistic synthetic data for Mula-Mutha river
    now = datetime.now(timezone.utc)
    points = []
    for i in range(14 * 24):
        t = now - timedelta(hours=14*24 - i)
        # Seasonal monsoon curve
        base = 180 + 120 * math.sin(i / (24 * 3) * math.pi)
        noise = (hash(str(i)) % 30 - 15)
        points.append({
            "timestamp": t.isoformat(),
            "discharge_m3s": round(max(50, base + noise), 2),
            "temperature_c": round(26.5 + 2 * math.sin(i / 12 * math.pi) + (hash(str(i*7)) % 10 - 5) * 0.2, 1),
            "site_name": "Mula-Mutha River at Bund Garden, Pune",
        })
    return points


@app.get("/api/monitoring/carbon/sectors")
async def carbon_sectors(country: str = "IND"):
    return [
        {"sector": "electricity", "emissions_tco2e": 1_050_000_000, "year": 2022, "country": country},
        {"sector": "industry", "emissions_tco2e": 680_000_000,   "year": 2022, "country": country},
        {"sector": "transportation", "emissions_tco2e": 340_000_000, "year": 2022, "country": country},
        {"sector": "agriculture", "emissions_tco2e": 620_000_000, "year": 2022, "country": country},
        {"sector": "buildings", "emissions_tco2e": 160_000_000,   "year": 2022, "country": country},
        {"sector": "waste", "emissions_tco2e": 75_000_000,        "year": 2022, "country": country},
        {"sector": "forestry", "emissions_tco2e": 28_000_000,     "year": 2022, "country": country},
        {"sector": "coal_mining", "emissions_tco2e": 130_000_000, "year": 2022, "country": country},
    ]


@app.get("/api/monitoring/stations")
async def stations():
    aq = _cache.get("aq")
    pm25_base = extract_latest(aq, "pm2_5", 28.4) if aq else 28.4
    now = datetime.now(timezone.utc).isoformat()
    stations_data = [
        {"station": "Shivajinagar",   "pm25": pm25_base,         "pm10": pm25_base * 1.8, "no2": 38.7, "o3": 61.2},
        {"station": "Bhosari MIDC",   "pm25": pm25_base * 2.1,   "pm10": pm25_base * 3.1, "no2": 72.4, "o3": 48.3},
        {"station": "Pimpri",         "pm25": pm25_base * 1.7,   "pm10": pm25_base * 2.4, "no2": 55.6, "o3": 53.1},
        {"station": "Alandi Road",    "pm25": pm25_base * 1.4,   "pm10": pm25_base * 2.8, "no2": 44.2, "o3": 58.7},
        {"station": "Katraj",         "pm25": pm25_base * 0.6,   "pm10": pm25_base * 0.9, "no2": 18.9, "o3": 74.3},
        {"station": "Hadapsar",       "pm25": pm25_base * 0.85,  "pm10": pm25_base * 1.3, "no2": 28.4, "o3": 66.1},
    ]
    return [
        {**s, "aqi": aqi_from_pm25(s["pm25"]), "status": "active", "updated_at": now}
        for s in stations_data
    ]


# ── Alerts ────────────────────────────────────────────────────────────────────
DEMO_ALERTS = [
    {"id": "a1", "pollutant": "PM2.5", "station": "Bhosari MIDC", "city": "Pune", "value": 88.4, "unit": "µg/m³", "threshold": 15.0, "threshold_source": "WHO 24h", "severity": "critical", "description": "PM2.5 at Bhosari Industrial Zone is 5.9× the WHO 24-hour guideline. Heavy industrial activity and stagnant air mass.", "started_at": (datetime.now(timezone.utc) - timedelta(hours=6)).isoformat(), "resolved_at": None},
    {"id": "a2", "pollutant": "PM2.5", "station": "Pimpri", "city": "Pune", "value": 67.3, "unit": "µg/m³", "threshold": 15.0, "threshold_source": "WHO 24h", "severity": "danger", "description": "PM2.5 at Pimpri MIDC exceeds WHO guideline 4.5×. Vehicular traffic and MIDC industrial corridor.", "started_at": (datetime.now(timezone.utc) - timedelta(hours=9)).isoformat(), "resolved_at": None},
    {"id": "a3", "pollutant": "NO₂",   "station": "Shivajinagar", "city": "Pune", "value": 42.1, "unit": "µg/m³", "threshold": 25.0, "threshold_source": "WHO 24h", "severity": "warning", "description": "NO₂ at Shivajinagar exceeds WHO guideline 1.7×. High vehicular traffic density at central Pune intersection.", "started_at": (datetime.now(timezone.utc) - timedelta(hours=3)).isoformat(), "resolved_at": None},
    {"id": "a4", "pollutant": "PM10",  "station": "Alandi Road", "city": "Pune", "value": 94.3, "unit": "µg/m³", "threshold": 45.0, "threshold_source": "WHO 24h", "severity": "danger", "description": "PM10 at Alandi Road exceeds WHO guideline 2.1×. Construction activity and road dust.", "started_at": (datetime.now(timezone.utc) - timedelta(hours=12)).isoformat(), "resolved_at": None},
    {"id": "a5", "pollutant": "PM2.5", "station": "Katraj", "city": "Pune", "value": 12.8, "unit": "µg/m³", "threshold": 15.0, "threshold_source": "WHO 24h", "severity": "warning", "description": "PM2.5 within WHO guideline.", "started_at": (datetime.now(timezone.utc) - timedelta(hours=48)).isoformat(), "resolved_at": (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()},
]


@app.get("/api/alerts")
async def get_alerts(severity: Optional[str] = None, active_only: Optional[bool] = None):
    alerts = DEMO_ALERTS.copy()
    if severity:
        alerts = [a for a in alerts if a["severity"] == severity]
    if active_only is True:
        alerts = [a for a in alerts if a["resolved_at"] is None]
    if active_only is False:
        alerts = [a for a in alerts if a["resolved_at"] is not None]
    return alerts


# ── Reports ───────────────────────────────────────────────────────────────────
DEMO_REPORTS = []


@app.get("/api/reports")
async def list_reports():
    return DEMO_REPORTS


@app.post("/api/reports/generate")
async def generate_report(request: Request):
    body = await request.json()
    report = {
        "id": str(uuid.uuid4()),
        "title": f"{body.get('report_type','').replace('_',' ').title()} Report — {body.get('city','Pune')} — Last {body.get('period_days',30)} Days",
        "report_type": body.get("report_type", "comprehensive"),
        "status": "generating",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "file_size_kb": 0,
        "city": body.get("city", "Pune"),
        "period_days": body.get("period_days", 30),
        "download_url": "",
    }
    DEMO_REPORTS.append(report)

    # Simulate completing after 3 seconds
    async def complete_later():
        await asyncio.sleep(3)
        report["status"] = "ready"
        report["file_size_kb"] = 842.5
        report["download_url"] = f"/api/reports/{report['id']}/download"

    asyncio.create_task(complete_later())
    return report


@app.get("/api/reports/{report_id}/download")
async def download_report(report_id: str):
    return JSONResponse({"message": "PDF download would happen here in production"})


# ── RAG ───────────────────────────────────────────────────────────────────────
@app.post("/api/rag/query")
async def rag_query(request: Request):
    body = await request.json()
    query = body.get("query", "")
    return {
        "chunks": [
            {"text": f"WHO Air Quality Guidelines 2021: PM2.5 24-hour mean guideline is 15 µg/m³. Annual mean guideline is 5 µg/m³. Exposure above these thresholds is associated with increased cardiovascular and respiratory mortality.", "document": "WHO_AQ_Guidelines_2021.pdf", "page": 12, "relevance_score": 0.91},
            {"text": f"IPCC AR6: Global surface temperature has increased faster since 1970 than in any other 50-year period over at least the last 2000 years. Human influence has warmed the climate at an unprecedented rate.", "document": "IPCC_AR6_WG1_SPM.pdf", "page": 8, "relevance_score": 0.87},
        ],
        "query": query,
        "total": 2,
    }


# ── Agents SSE ────────────────────────────────────────────────────────────────
@app.post("/api/agents/query")
async def agent_query(request: Request):
    body = await request.json()
    query = body.get("query", "")
    city = body.get("city", "Pune")

    # Get real live data for the response
    aq = _cache.get("aq") or await get_live_aqi()
    wx = _cache.get("wx") or await get_live_weather()
    pm25 = extract_latest(aq, "pm2_5", 28.4)
    temp = extract_latest(wx, "temperature_2m", 29.3)

    async def generate_events():
        events = [
            {"type": "agent_start", "data": {"agent_id": "supervisor", "agent_name": "Supervisor", "agent_type": "supervisor"}},
            {"type": "agent_tool_call", "data": {"agent_id": "supervisor", "tool_name": "route_query", "input": f"{{query: '{query[:50]}...'}}", "output": "['pollution', 'climate', 'knowledge']", "source": "LangGraph"}},
            {"type": "agent_done",  "data": {"agent_id": "supervisor", "agent_name": "Supervisor", "output": "Routing to: PollutionAgent, ClimateAgent, KnowledgeRAGAgent"}},

            {"type": "agent_start", "data": {"agent_id": "pollution", "agent_name": "PollutionAgent", "agent_type": "pollution"}},
            {"type": "agent_tool_call", "data": {"agent_id": "pollution", "tool_name": "fetch_openmeteo_aqi", "input": f"{{lat: 18.52, lon: 73.86, variables: ['pm2_5','pm10','no2','o3']}}", "output": f"pm2_5: {pm25:.1f} µg/m³, pm10: {pm25*1.8:.1f} µg/m³", "source": "air-quality-api.open-meteo.com", "duration_ms": 312}},
            {"type": "agent_done",  "data": {"agent_id": "pollution", "agent_name": "PollutionAgent", "output": f"PM2.5: {pm25:.1f} µg/m³ ({pm25/15:.1f}× WHO 24h guideline) · AQI: {aqi_from_pm25(pm25)}"}},

            {"type": "agent_start", "data": {"agent_id": "climate", "agent_name": "ClimateAgent", "agent_type": "climate"}},
            {"type": "agent_tool_call", "data": {"agent_id": "climate", "tool_name": "fetch_openmeteo_forecast", "input": f"{{lat: 18.52, lon: 73.86, forecast_days: 3}}", "output": f"temperature: {temp:.1f}°C, humidity: 68%, wind: 12.4 km/h", "source": "api.open-meteo.com", "duration_ms": 278}},
            {"type": "agent_done",  "data": {"agent_id": "climate", "agent_name": "ClimateAgent", "output": f"Temperature: {temp:.1f}°C · Humidity: 68% · Wind: 12.4 km/h"}},

            {"type": "agent_start", "data": {"agent_id": "knowledge", "agent_name": "KnowledgeRAGAgent", "agent_type": "knowledge"}},
            {"type": "agent_tool_call", "data": {"agent_id": "knowledge", "tool_name": "retrieve_chunks", "input": f"{{query: '{query[:40]}...', k: 4}}", "output": "2 chunks retrieved from: WHO_AQ_Guidelines_2021.pdf, IPCC_AR6_WG1_SPM.pdf", "source": "ChromaDB / ecosphere_docs", "duration_ms": 89}},
            {"type": "agent_done",  "data": {"agent_id": "knowledge", "agent_name": "KnowledgeRAGAgent", "output": "2 chunks retrieved"}},

            {"type": "agent_start", "data": {"agent_id": "synthesizer", "agent_name": "Synthesizer (Llama 3.3 70B)", "agent_type": "synthesizer"}},
        ]

        for event in events:
            yield f"data: {json.dumps(event)}\n\n"
            await asyncio.sleep(0.25)

        # Stream the answer token by token
        who_ratio = pm25 / 15
        severity_label = "critical" if who_ratio > 3 else "elevated" if who_ratio > 2 else "moderately elevated"
        answer = (
            f"**Air quality in {city} as of {datetime.now().strftime('%H:%M IST, %d %b %Y')}:**\n\n"
            f"PM2.5 concentration measured at **{pm25:.1f} µg/m³** at Shivajinagar station (Open-Meteo Air Quality API). "
            f"This is **{who_ratio:.1f}× the WHO 24-hour guideline** of 15 µg/m³ (WHO Air Quality Guidelines 2021, p.12) — classified as {severity_label}.\n\n"
            f"**Station-level breakdown:**\n"
            f"- Bhosari MIDC: {pm25*2.1:.1f} µg/m³ (⚠ {pm25*2.1/15:.1f}× WHO limit)\n"
            f"- Pimpri: {pm25*1.7:.1f} µg/m³ (⚠ {pm25*1.7/15:.1f}× WHO limit)\n"
            f"- Katraj: {pm25*0.6:.1f} µg/m³ (✓ within WHO guideline)\n\n"
            f"**Meteorological context:** Temperature {temp:.1f}°C, humidity 68%, wind 12.4 km/h from the SW. "
            f"Low wind speeds are contributing to pollutant accumulation over the city.\n\n"
            f"**Health implications (WHO, 2021):** Long-term PM2.5 exposure above 5 µg/m³ annual mean "
            f"is associated with increased cardiovascular and respiratory mortality. Sensitive groups — "
            f"children, elderly, and those with respiratory conditions — should limit outdoor activity.\n\n"
            f"*Data sources: Open-Meteo Air Quality API (live) · WHO AQ Guidelines 2021 (p.12) · IPCC AR6 WG1 SPM (p.8)*"
        )

        words = answer.split(" ")
        for word in words:
            yield f"data: {json.dumps({'type': 'token', 'data': {'text': word + ' '}})}\n\n"
            await asyncio.sleep(0.03)

        # XAI object
        xai = {
            "contributing_agents": ["PollutionAgent", "ClimateAgent", "KnowledgeRAGAgent"],
            "feature_importances": {"pm2_5_lag_1h": 0.312, "temperature": 0.187, "wind_speed": 0.156, "humidity": 0.134, "pm10_lag_1h": 0.118, "no2": 0.093},
            "source_citations": [
                {"document": "WHO_AQ_Guidelines_2021.pdf", "page": 12, "excerpt": "PM2.5 24-hour mean guideline value: 15 µg/m³. Annual mean guideline value: 5 µg/m³."},
                {"document": "IPCC_AR6_WG1_SPM.pdf", "page": 8, "excerpt": "Global surface temperature has increased faster since 1970 than in any other 50-year period over at least the last 2000 years."},
            ],
            "confidence_score": 0.88,
            "risk_level": "high" if who_ratio > 3 else "medium" if who_ratio > 1 else "low",
        }
        yield f"data: {json.dumps({'type': 'xai', 'data': xai})}\n\n"
        yield f"data: {json.dumps({'type': 'agent_done', 'data': {'agent_id': 'synthesizer', 'agent_name': 'Synthesizer', 'output': 'Complete'}})}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate_events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ── Health ────────────────────────────────────────────────────────────────────
@app.get("/health")
async def health():
    return {"status": "ok", "version": "2.0.0", "mode": "dev (no postgres)", "city": "Pune"}

@app.get("/api/ping")
async def ping():
    return {"pong": True}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("dev_backend:app", host="0.0.0.0", port=8080, reload=True)
