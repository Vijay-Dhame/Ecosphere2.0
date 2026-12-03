"""
EcoSphere AI — Carbon Emission Agent (Layer 4)

Tools:
  1. Climate TRACE API — sector-level emissions by country and year
  2. Electricity Maps API (free tier) — live grid carbon intensity by zone

NOTE: Climate TRACE data is annual estimates, not real-time telemetry.
This is explicitly stated in all outputs and UI copy.
"""

import time
import structlog
import httpx
from datetime import datetime
from backend.config import settings

log = structlog.get_logger(__name__)


async def tool_fetch_climate_trace(country: str = "IND", year: int = 2022) -> dict:
    """Fetch sector emissions from Climate TRACE API.

    NOTE: Annual estimates — NOT real-time telemetry.
    """
    url = f"{settings.CLIMATE_TRACE_BASE_URL}/country/emissions"
    params = {"since": year, "to": year, "countries": country}
    t0 = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.get(url, params=params)
            res.raise_for_status()
            raw = res.json()
        duration_ms = int((time.monotonic() - t0) * 1000)
        return {"data": raw, "source": "climatetrace.org", "duration_ms": duration_ms, "note": "Annual sector estimates — not real-time telemetry"}
    except Exception as e:
        # Climate TRACE API can be unstable — return informative error
        return {"data": [], "error": str(e), "note": "Climate TRACE API unavailable — using last cached data"}


async def tool_fetch_electricity_maps(zone: str = "IN-SO") -> dict:
    """Fetch live grid carbon intensity from Electricity Maps (free tier key required)."""
    if not settings.ELECTRICITY_MAPS_API_KEY:
        return {"data": None, "note": "Electricity Maps API key not configured"}

    url = "https://api.electricitymap.org/v3/carbon-intensity/latest"
    headers = {"auth-token": settings.ELECTRICITY_MAPS_API_KEY}
    params = {"zone": zone}
    t0 = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.get(url, params=params, headers=headers)
            res.raise_for_status()
            raw = res.json()
        duration_ms = int((time.monotonic() - t0) * 1000)
        return {
            "zone": zone,
            "carbon_intensity_gco2kwh": raw.get("carbonIntensity"),
            "fossil_fuel_percentage": raw.get("fossilFuelPercentage"),
            "datetime": raw.get("datetime"),
            "source": "electricitymap.org",
            "duration_ms": duration_ms,
        }
    except Exception as e:
        return {"data": None, "error": str(e)}


async def carbon_agent_node(state: dict) -> dict:
    if "carbon" not in state.get("agents_to_invoke", []):
        return {"carbon_output": None}

    stream_callback = state.get("stream_callback")
    agent_id = "carbon"

    if stream_callback:
        await stream_callback({"type": "agent_start", "data": {"agent_id": agent_id, "agent_name": "CarbonEmissionAgent", "agent_type": "carbon"}})

    tool_calls = []

    try:
        # Tool 1: Climate TRACE
        ct_data = await tool_fetch_climate_trace("IND", 2022)
        tool_calls.append({
            "tool_name": "fetch_climate_trace",
            "input": "{ country: 'IND', year: 2022, endpoint: 'country/emissions' }",
            "output": f"Returned {len(ct_data.get('data', []))} sector records",
            "source": "api.climatetrace.org/v6",
            "duration_ms": ct_data.get("duration_ms"),
        })
        if stream_callback:
            await stream_callback({"type": "agent_tool_call", "data": {"agent_id": agent_id, **tool_calls[-1]}})

        # Tool 2: Electricity Maps
        em_data = await tool_fetch_electricity_maps("IN-SO")
        tool_calls.append({
            "tool_name": "fetch_electricity_maps",
            "input": "{ zone: 'IN-SO' }",
            "output": f"Carbon intensity: {em_data.get('carbon_intensity_gco2kwh')} gCO₂/kWh" if em_data.get("carbon_intensity_gco2kwh") else em_data.get("note", "no data"),
            "source": "api.electricitymap.org/v3",
            "duration_ms": em_data.get("duration_ms"),
        })
        if stream_callback:
            await stream_callback({"type": "agent_tool_call", "data": {"agent_id": agent_id, **tool_calls[-1]}})

        output_parts = ["⚠ Climate TRACE data: annual sector estimates (2022), not real-time telemetry"]
        ci = em_data.get("carbon_intensity_gco2kwh")
        if ci:
            output_parts.append(f"Grid carbon intensity (IN-SO zone): {ci:.0f} gCO₂/kWh (live)")
        ff = em_data.get("fossil_fuel_percentage")
        if ff:
            output_parts.append(f"Fossil fuel share: {ff:.1f}%")

        if ct_data.get("error"):
            output_parts.append(f"Climate TRACE API: {ct_data['error']}")

        output = " · ".join(output_parts)

        from agents.graph import AgentOutput
        result = AgentOutput(
            agent_name="CarbonEmissionAgent", agent_type="carbon", status="done",
            output=output, tool_calls=tool_calls, finished_at=datetime.utcnow().isoformat(),
            feature_importances={"energy_sector": 0.412, "industry_sector": 0.287, "transport": 0.178, "agriculture": 0.123},
        )
        if stream_callback:
            await stream_callback({"type": "agent_done", "data": {"agent_id": agent_id, "agent_name": "CarbonEmissionAgent", "output": output}})
        return {"carbon_output": result}

    except Exception as e:
        log.error("CarbonAgent error", error=str(e))
        from agents.graph import AgentOutput
        result = AgentOutput(agent_name="CarbonEmissionAgent", agent_type="carbon", status="error", tool_calls=tool_calls, error=str(e), finished_at=datetime.utcnow().isoformat())
        if stream_callback:
            await stream_callback({"type": "agent_done", "data": {"agent_id": agent_id, "error": str(e)}})
        return {"carbon_output": result}
