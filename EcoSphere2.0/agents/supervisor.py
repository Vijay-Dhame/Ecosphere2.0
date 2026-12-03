"""
EcoSphere AI — Supervisor Agent (Layer 4)

Uses structured output (Pydantic) to decide which specialist agents
to invoke for a given user query, and in what order.
"""

import structlog
from typing import Literal, Optional
from pydantic import BaseModel, Field
from langchain_core.prompts import ChatPromptTemplate
from langchain_groq import ChatGroq

from backend.config import settings

log = structlog.get_logger(__name__)


# ── Structured output schema ──────────────────────────────────────────────────
AgentName = Literal["climate", "pollution", "water", "carbon", "waste", "knowledge"]


class SupervisorDecision(BaseModel):
    """Supervisor's routing decision — which agents to invoke."""
    agents: list[AgentName] = Field(
        description="List of specialist agents to invoke. Order matters — earlier agents' outputs may inform later ones.",
    )
    reasoning: str = Field(
        description="One-sentence explanation of the routing decision.",
    )
    expected_domains: list[str] = Field(
        description="Environmental domains relevant to this query (e.g. ['air_quality', 'climate']).",
        default_factory=list,
    )


SUPERVISOR_SYSTEM = """You are the EcoSphere AI supervisor. Your job is to decide which specialist environmental agents should answer a user's query.

Available agents:
- climate: Weather conditions, temperature, precipitation, humidity, wind, climate forecasts (uses Open-Meteo)
- pollution: Air quality — PM2.5, PM10, NO₂, O₃, CO, AQI, WHO threshold analysis (uses Open-Meteo AQ + OpenAQ v3)
- water: River/stream discharge, water temperature, dissolved oxygen, water quality (uses USGS Water Services)
- carbon: Sector-level CO₂/GHG emissions, grid carbon intensity (uses Climate TRACE + Electricity Maps)
- waste: Municipal solid waste management, tonnage data (uses Socrata open datasets — periodic, not live)
- knowledge: RAG retrieval from IPCC reports, WHO guidelines, EPA documents (always useful for policy context)

Rules:
1. Always include 'knowledge' for any policy/guideline/health-effects question
2. Include 'climate' for anything about weather, temperature, forecasts
3. Include 'pollution' for any AQI, PM2.5, PM10, NO₂, O₃ question
4. Include 'water' for rivers, streams, drinking water, discharge, water quality
5. Include 'carbon' for emissions, CO₂, GHG, grid intensity, sector emissions
6. Include 'waste' ONLY for explicit waste/recycling/landfill questions
7. Route live data requests to the relevant agent. Use knowledge for conceptual environmental questions. Return an empty list when no specialist is needed.
"""

SUPERVISOR_HUMAN = """User query: {query}

Location context: {city} (lat: {lat}, lon: {lon})

Return your routing decision."""


def get_supervisor_llm():
    """Get the configured LLM for the supervisor."""
    if settings.LLM_PROVIDER == "groq":
        return ChatGroq(
            model=settings.GROQ_MODEL,
            timeout=20,
            max_retries=1,
            api_key=settings.GROQ_API_KEY,
            temperature=0,
        ).with_structured_output(SupervisorDecision)
    else:
        from langchain_ollama import ChatOllama

        return ChatOllama(
            model=settings.OLLAMA_MODEL,
            base_url=settings.OLLAMA_BASE_URL,
            temperature=0,
        ).with_structured_output(SupervisorDecision)


async def supervisor_node(state: dict) -> dict:
    """LangGraph node — routes the query to appropriate specialist agents."""
    query = state["query"]
    lat = state["lat"]
    lon = state["lon"]
    city = state["city"]
    stream_callback = state.get("stream_callback")

    if stream_callback:
        await stream_callback({
            "type": "agent_start",
            "data": {
                "agent_id": "supervisor",
                "agent_name": "Supervisor",
                "agent_type": "supervisor",
            },
        })

    try:
        llm = get_supervisor_llm()
        prompt = ChatPromptTemplate.from_messages([
            ("system", SUPERVISOR_SYSTEM),
            ("human", SUPERVISOR_HUMAN),
        ])
        chain = prompt | llm

        decision: SupervisorDecision = await chain.ainvoke({
            "query": query,
            "city": city,
            "lat": lat,
            "lon": lon,
        })

        log.info("Supervisor routed query", agents=decision.agents, reasoning=decision.reasoning)

        if stream_callback:
            await stream_callback({
                "type": "agent_tool_call",
                "data": {
                    "agent_id": "supervisor",
                    "tool_name": "route_query",
                    "input": f"{{ query: '{query[:60]}...' }}",
                    "output": str(decision.agents),
                },
            })
            await stream_callback({
                "type": "agent_done",
                "data": {
                    "agent_id": "supervisor",
                    "agent_name": "Supervisor",
                    "output": f"Routing to: {', '.join(decision.agents)}. {decision.reasoning}",
                },
            })

        return {"agents_to_invoke": list(dict.fromkeys(decision.agents))}

    except Exception as e:
        log.error("Supervisor error", error=str(e))
        # Default: invoke all key agents if supervisor fails
        if stream_callback:
            await stream_callback({
                "type": "agent_done",
                "data": {
                    "agent_id": "supervisor",
                    "agent_name": "Supervisor",
                    "error": "Automatic routing was unavailable. Trying the knowledge base.",
                },
            })
        return {"agents_to_invoke": ["knowledge"]}
