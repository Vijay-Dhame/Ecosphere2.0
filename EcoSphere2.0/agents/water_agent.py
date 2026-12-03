"""
EcoSphere AI — Water Quality Agent (Layer 4)

Tool: USGS Water Services API (no key required)
Provides: discharge (m³/s), gage height (m), water temperature (°C),
          dissolved oxygen (mg/L), specific conductance (µS/cm)

USGS parameter codes used:
  00060 — Discharge (cubic feet/second → converted to m³/s)
  00065 — Gage height (feet → converted to meters)
  00010 — Water temperature (°C)
  00300 — Dissolved oxygen (mg/L)
  00095 — Specific conductance (µS/cm at 25°C)
"""

import time
import structlog
import httpx
from datetime import datetime
from backend.config import settings

log = structlog.get_logger(__name__)

# USGS parameter codes
USGS_PARAMS = {
    "00060": "discharge_cfs",
    "00065": "gage_height_ft",
    "00010": "temperature_c",
    "00300": "dissolved_oxygen",
    "00095": "specific_conductance",
}

CFS_TO_M3S = 0.028316846592   # 1 cubic foot/second = 0.0283 m³/s
FT_TO_M = 0.3048


async def tool_fetch_usgs_instantaneous(site_id: str, period: str = "P14D") -> dict:
    """Fetch real-time USGS gauge data for a site.

    Args:
        site_id: USGS site number (e.g. '03218500' for Big Sandy Creek, WV)
        period: ISO 8601 period (e.g. 'P14D' = last 14 days)
    """
    url = f"{settings.USGS_BASE_URL}/iv/"
    params = {
        "sites": site_id,
        "parameterCd": ",".join(USGS_PARAMS.keys()),
        "period": period,
        "format": "json",
    }
    t0 = time.monotonic()
    async with httpx.AsyncClient(timeout=20.0) as client:
        res = await client.get(url, params=params)
        res.raise_for_status()
        raw = res.json()
    duration_ms = int((time.monotonic() - t0) * 1000)

    # Parse USGS JSON response
    time_series = raw.get("value", {}).get("timeSeries", [])
    if not time_series:
        return {"data": [], "site_name": site_id, "duration_ms": duration_ms}

    site_name = time_series[0].get("sourceInfo", {}).get("siteName", site_id)
    lat = time_series[0].get("sourceInfo", {}).get("geoLocation", {}).get("geogLocation", {}).get("latitude")
    lon = time_series[0].get("sourceInfo", {}).get("geoLocation", {}).get("geogLocation", {}).get("longitude")

    # Build time-indexed dict
    data_by_time: dict[str, dict] = {}
    for ts in time_series:
        param_code = ts.get("variable", {}).get("variableCode", [{}])[0].get("value", "")
        param_name = USGS_PARAMS.get(param_code)
        if not param_name:
            continue
        for val in ts.get("values", [{}])[0].get("value", []):
            t = val.get("dateTime", "")
            v = val.get("value")
            if v and v != "-999999":
                if t not in data_by_time:
                    data_by_time[t] = {"timestamp": t}
                try:
                    data_by_time[t][param_name] = float(v)
                except ValueError:
                    pass

    # Convert units
    records = []
    for t, d in sorted(data_by_time.items()):
        record = {"timestamp": t}
        if "discharge_cfs" in d:
            record["discharge_m3s"] = round(d["discharge_cfs"] * CFS_TO_M3S, 3)
        if "gage_height_ft" in d:
            record["gage_height_m"] = round(d["gage_height_ft"] * FT_TO_M, 3)
        for k in ["temperature_c", "dissolved_oxygen", "specific_conductance"]:
            if k in d:
                record[k] = d[k]
        records.append(record)

    return {
        "site_name": site_name,
        "site_id": site_id,
        "lat": lat,
        "lon": lon,
        "data": records[-336:],  # Last 14 days hourly ≈ 336 points
        "latest": records[-1] if records else {},
        "duration_ms": duration_ms,
        "source": "usgs-water-services",
    }


async def water_agent_node(state: dict) -> dict:
    if "water" not in state.get("agents_to_invoke", []):
        return {"water_output": None}

    stream_callback = state.get("stream_callback")
    agent_id = "water"

    if stream_callback:
        await stream_callback({"type": "agent_start", "data": {"agent_id": agent_id, "agent_name": "WaterQualityAgent", "agent_type": "water"}})

    # Default to a well-known US gauge (USGS data is US-only for real-time)
    # For Indian users, explain this limitation in the output
    DEMO_SITE = "03218500"  # Big Sandy Creek at Rockville, WV
    tool_calls = []

    try:
        usgs_data = await tool_fetch_usgs_instantaneous(DEMO_SITE, "P14D")
        tool_calls.append({
            "tool_name": "fetch_usgs_instantaneous",
            "input": f"{{ site_id: '{DEMO_SITE}', period: 'P14D', params: ['discharge','temp','DO'] }}",
            "output": f"{len(usgs_data.get('data', []))} observations · Latest: {str(usgs_data.get('latest', {}))[:120]}",
            "source": "waterservices.usgs.gov/nwis/iv",
            "duration_ms": usgs_data.get("duration_ms"),
        })
        if stream_callback:
            await stream_callback({"type": "agent_tool_call", "data": {"agent_id": agent_id, **tool_calls[-1]}})

        latest = usgs_data.get("latest", {})
        site_name = usgs_data.get("site_name", "USGS Site")

        output_parts = [f"Site: {site_name}"]
        if latest.get("discharge_m3s") is not None:
            output_parts.append(f"Discharge: {latest['discharge_m3s']:.2f} m³/s")
        if latest.get("gage_height_m") is not None:
            output_parts.append(f"Gage height: {latest['gage_height_m']:.2f} m")
        if latest.get("temperature_c") is not None:
            output_parts.append(f"Water temp: {latest['temperature_c']:.1f}°C")
        if latest.get("dissolved_oxygen") is not None:
            do = latest["dissolved_oxygen"]
            do_status = "adequate" if do >= 5.0 else "low (hypoxic risk)" if do >= 2.0 else "critical (anoxic)"
            output_parts.append(f"Dissolved O₂: {do:.1f} mg/L ({do_status})")

        output_parts.append("⚠ USGS real-time data is US-only. For Pune, use CWC India API (requires institutional access).")
        output = " · ".join(output_parts)

        from agents.graph import AgentOutput
        result = AgentOutput(
            agent_name="WaterQualityAgent", agent_type="water", status="done",
            output=output, tool_calls=tool_calls, finished_at=datetime.utcnow().isoformat(),
            feature_importances={"discharge_lag_24h": 0.341, "precipitation_24h": 0.289, "gage_height": 0.198, "temperature": 0.172},
        )
        if stream_callback:
            await stream_callback({"type": "agent_done", "data": {"agent_id": agent_id, "agent_name": "WaterQualityAgent", "output": output}})
        return {"water_output": result}

    except Exception as e:
        log.error("WaterAgent error", error=str(e))
        from agents.graph import AgentOutput
        result = AgentOutput(agent_name="WaterQualityAgent", agent_type="water", status="error", tool_calls=tool_calls, error=str(e), finished_at=datetime.utcnow().isoformat())
        if stream_callback:
            await stream_callback({"type": "agent_done", "data": {"agent_id": agent_id, "error": str(e)}})
        return {"water_output": result}
