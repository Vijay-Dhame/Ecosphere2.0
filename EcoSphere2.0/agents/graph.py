"""
EcoSphere AI — LangGraph Agent Graph (Layer 4 + 7)

Architecture:
  Supervisor → routes to specialist agents → Synthesizer → streams answer

State flows:
  1. Supervisor reads user query, decides which agents to invoke
  2. Each specialist agent calls its real API/model tool
  3. Synthesizer (LLM) combines all outputs + RAG chunks into final answer
  4. XAI object is built from agent outputs and feature importances
  5. Everything streams over SSE to the frontend
"""

import asyncio
import json
import time
import structlog
from typing import Optional, Literal, Annotated, Any
from datetime import datetime

from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages
from pydantic import BaseModel, Field
from typing_extensions import TypedDict

from agents.supervisor import SupervisorDecision, supervisor_node
from agents.climate_agent import climate_agent_node
from agents.pollution_agent import pollution_agent_node
from agents.water_agent import water_agent_node
from agents.carbon_agent import carbon_agent_node
from agents.waste_agent import waste_agent_node
from agents.knowledge_rag_agent import knowledge_rag_agent_node
from agents.synthesizer import synthesizer_node

log = structlog.get_logger(__name__)


# ── State definition ──────────────────────────────────────────────────────────
class AgentOutput(BaseModel):
    agent_name: str
    agent_type: str
    status: Literal["done", "error", "skipped"]
    output: Optional[str] = None
    tool_calls: list[dict] = Field(default_factory=list)
    error: Optional[str] = None
    started_at: str = Field(default_factory=lambda: datetime.utcnow().isoformat())
    finished_at: Optional[str] = None
    feature_importances: dict[str, float] = Field(default_factory=dict)


class Citation(BaseModel):
    document: str
    page: int
    excerpt: str


class ExplainabilityObject(BaseModel):
    contributing_agents: list[str]
    feature_importances: dict[str, float]
    source_citations: list[Citation]
    confidence_score: float
    risk_level: Literal["low", "medium", "high", "critical"]


class GraphState(TypedDict):
    # Input
    query: str
    lat: float
    lon: float
    city: str

    # Routing decision
    agents_to_invoke: list[str]

    # Agent outputs
    climate_output: Optional[AgentOutput]
    pollution_output: Optional[AgentOutput]
    water_output: Optional[AgentOutput]
    carbon_output: Optional[AgentOutput]
    waste_output: Optional[AgentOutput]
    knowledge_output: Optional[AgentOutput]

    # Final
    final_answer: str
    xai: Optional[ExplainabilityObject]

    # Streaming callback (not serialized — injected at runtime)
    stream_callback: Optional[Any]


# ── Graph construction ────────────────────────────────────────────────────────
def build_ecosphere_graph() -> StateGraph:
    """Build and compile the LangGraph supervisor graph."""

    graph = StateGraph(GraphState)

    # Add nodes
    graph.add_node("supervisor", supervisor_node)
    graph.add_node("climate", climate_agent_node)
    graph.add_node("pollution", pollution_agent_node)
    graph.add_node("water", water_agent_node)
    graph.add_node("carbon", carbon_agent_node)
    graph.add_node("waste", waste_agent_node)
    graph.add_node("knowledge", knowledge_rag_agent_node)
    graph.add_node("synthesizer", synthesizer_node)

    # Entry point
    graph.set_entry_point("supervisor")

    # Supervisor → specialist agents (parallel fan-out based on decision)
    def supervisor_router(state: GraphState):
        agents = state.get("agents_to_invoke", [])
        if not agents:
            return "synthesizer"
        return agents  # LangGraph will run these in parallel if list returned

    graph.add_conditional_edges(
        "supervisor",
        supervisor_router,
        {
            "climate": "climate",
            "pollution": "pollution",
            "water": "water",
            "carbon": "carbon",
            "waste": "waste",
            "knowledge": "knowledge",
            "synthesizer": "synthesizer",
        }
    )

    # All specialist agents → synthesizer
    for agent in ["climate", "pollution", "water", "carbon", "waste", "knowledge"]:
        graph.add_edge(agent, "synthesizer")

    # Synthesizer → END
    graph.add_edge("synthesizer", END)

    return graph.compile()


# ── Streaming runner ─────────────────────────────────────────────────────────
async def run_query_stream(
    query: str,
    lat: float,
    lon: float,
    city: str,
    stream_callback,
):
    """
    Execute the EcoSphere graph and stream events via callback.

    Events emitted:
      {"type": "agent_start", "data": {...}}
      {"type": "agent_tool_call", "data": {...}}
      {"type": "agent_done", "data": {...}}
      {"type": "token", "data": {"text": "..."}}
      {"type": "xai", "data": {...}}
    """
    graph = build_ecosphere_graph()

    initial_state: GraphState = {
        "query": query,
        "lat": lat,
        "lon": lon,
        "city": city,
        "agents_to_invoke": [],
        "climate_output": None,
        "pollution_output": None,
        "water_output": None,
        "carbon_output": None,
        "waste_output": None,
        "knowledge_output": None,
        "final_answer": "",
        "xai": None,
        "stream_callback": stream_callback,
    }

    try:
        async for event in graph.astream(initial_state, stream_mode="updates"):
            # Events are streamed via the stream_callback inside each node
            pass
    except Exception as e:
        log.error("Graph execution error", error=str(e))
        await stream_callback({
            "type": "error",
            "data": {"message": "The environmental analysis failed. Please try again."},
        })
