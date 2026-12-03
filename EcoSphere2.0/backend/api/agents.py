"""
EcoSphere AI — Agent Orchestration API (Layer 3)

POST /api/agents/query  →  SSE stream of agent trace + final answer + XAI
"""

import json
import asyncio
import structlog
from datetime import datetime
from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend.api.auth import get_current_user
from backend.config import settings
from backend.rate_limit import limiter

log = structlog.get_logger(__name__)
router = APIRouter()


class QueryRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000, pattern=r"\S")
    lat: float = Field(default=settings.DEFAULT_LAT, ge=-90, le=90)
    lon: float = Field(default=settings.DEFAULT_LON, ge=-180, le=180)
    city: str = Field(default=settings.DEFAULT_CITY, max_length=100)


async def event_generator(query: str, lat: float, lon: float, city: str, request: Request):
    """Generate SSE events from agent graph execution."""
    queue: asyncio.Queue = asyncio.Queue()

    async def stream_callback(event: dict):
        """Called by each agent node to enqueue SSE events."""
        await queue.put(event)

    async def run_graph():
        try:
            from agents.graph import run_query_stream
            await asyncio.wait_for(
                run_query_stream(query, lat, lon, city, stream_callback), timeout=110,
            )
        except Exception as e:
            log.error("Graph run failed", error=str(e))
            await queue.put({"type": "error", "data": {"message": "The analysis could not finish. Please try again."}})
        finally:
            await queue.put(None)  # Sentinel

    # Run graph in background
    graph_task = asyncio.create_task(run_graph())

    try:
        while True:
            # Check if client disconnected
            if await request.is_disconnected():
                graph_task.cancel()
                break

            try:
                event = await asyncio.wait_for(queue.get(), timeout=15.0)
            except asyncio.TimeoutError:
                # Send keepalive
                yield "data: {\"type\": \"keepalive\"}\n\n"
                continue

            if event is None:
                # Graph finished
                yield "data: [DONE]\n\n"
                break

            yield f"data: {json.dumps(event)}\n\n"

    except asyncio.CancelledError:
        graph_task.cancel()
    except Exception as e:
        log.error("SSE generator error", error=str(e))
        yield f"data: {json.dumps({'type': 'error', 'data': {'message': 'The response was interrupted.'}})}\n\n"
        yield "data: [DONE]\n\n"

    finally:
        graph_task.cancel()


@router.post("/query")
@limiter.limit("10/minute")
async def agent_query(
    request: Request,
    body: QueryRequest,
    _user=Depends(get_current_user),
):
    """
    POST /api/agents/query

    Streams agent execution as Server-Sent Events (SSE).
    Event types:
      - agent_start: {agent_id, agent_name, agent_type}
      - agent_tool_call: {agent_id, tool_name, input, output, source, duration_ms}
      - agent_done: {agent_id, agent_name, output?, error?}
      - token: {text}  — LLM token for streaming answer
      - xai: {contributing_agents, feature_importances, source_citations, confidence_score, risk_level}
      - error: {message}
    """
    log.info(
        "Agent query received",
        city=body.city,
        lat=body.lat,
        lon=body.lon,
    )

    return StreamingResponse(
        event_generator(
            query=body.query,
            lat=body.lat,
            lon=body.lon,
            city=body.city,
            request=request,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
