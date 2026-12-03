"""
EcoSphere AI — Knowledge RAG Agent (Layer 4 + 6B)

Retrieves relevant chunks from ChromaDB vector store.
Returns: chunk text + source document + page number for citations.
"""

import asyncio
import time
import structlog
from datetime import datetime

log = structlog.get_logger(__name__)


async def tool_retrieve_rag_chunks(query: str, k: int = 4) -> dict:
    """Retrieve passages without blocking the event loop."""
    return await asyncio.to_thread(retrieve_chunks, query, k)


def retrieve_chunks(query: str, k: int) -> dict:
    from backend.config import settings

    try:
        import chromadb
        from chromadb.errors import NotFoundError
        from data.rag.embedder import get_model

        started = time.monotonic()
        client = chromadb.PersistentClient(path=settings.CHROMA_PERSIST_DIR)
        try:
            collection = client.get_collection(settings.CHROMA_COLLECTION)
        except NotFoundError:
            return {"chunks": [], "note": "The document index has not been initialized."}

        count = collection.count()
        if not count:
            return {"chunks": []}

        query_embedding = get_model().encode(
            [query], show_progress_bar=False, normalize_embeddings=True,
        )[0].tolist()
        results = collection.query(
            query_embeddings=[query_embedding],
            n_results=min(count, k),
            include=["documents", "metadatas", "distances"],
        )
        chunks = []
        for text, meta, distance in zip(
            results["documents"][0], results["metadatas"][0], results["distances"][0],
        ):
            if distance > 0.75:
                continue
            meta = meta or {}
            chunks.append({
                "text": text,
                "document": meta.get("source", "Unknown document"),
                "page": meta.get("page", 0),
                "section": meta.get("section", ""),
                "relevance_score": round(1 - distance, 3),
            })

        return {
            "chunks": chunks,
            "source": "ChromaDB",
            "duration_ms": int((time.monotonic() - started) * 1000),
        }
    except Exception as exc:
        log.error("RAG retrieval error", error_type=type(exc).__name__)
        return {"chunks": [], "error": "Document retrieval is temporarily unavailable."}


async def knowledge_rag_agent_node(state: dict) -> dict:
    if "knowledge" not in state.get("agents_to_invoke", []):
        return {"knowledge_output": None}

    query = state["query"]
    stream_callback = state.get("stream_callback")
    agent_id = "knowledge"

    if stream_callback:
        await stream_callback({
            "type": "agent_start",
            "data": {"agent_id": agent_id, "agent_name": "KnowledgeRAGAgent", "agent_type": "knowledge"},
        })

    tool_calls = []
    try:
        rag_result = await tool_retrieve_rag_chunks(query, k=4)
        if rag_result.get("error"):
            raise RuntimeError(rag_result["error"])
        chunks = rag_result["chunks"]

        tool_calls.append({
            "tool_name": "retrieve_chunks",
            "input": f"{{ query: '{query[:60]}...', k: 4 }}",
            "output": f"{len(chunks)} chunks retrieved" + (
                f" from: {', '.join(set(c['document'] for c in chunks))}" if chunks else ""
            ),
            "source": "ChromaDB / ecosphere_docs",
            "duration_ms": rag_result.get("duration_ms"),
        })
        if stream_callback:
            await stream_callback({
                "type": "agent_tool_call",
                "data": {"agent_id": agent_id, **tool_calls[-1]},
            })

        if chunks:
            output_parts = []
            for chunk in chunks[:3]:
                doc = chunk["document"]
                page = chunk["page"]
                score = chunk["relevance_score"]
                excerpt = " ".join(chunk["text"].split())[:1000]
                output_parts.append(f"[{doc} p.{page} ({score:.2f})] {excerpt}…")
            output = "\n".join(output_parts)
        elif rag_result.get("note"):
            output = rag_result["note"]
        else:
            output = "No relevant documents found in the knowledge corpus for this query."

        from agents.graph import AgentOutput
        result = AgentOutput(
            agent_name="KnowledgeRAGAgent", agent_type="knowledge", status="done",
            output=output, tool_calls=tool_calls, finished_at=datetime.utcnow().isoformat(),
        )
        if stream_callback:
            await stream_callback({
                "type": "agent_done",
                "data": {
                    "agent_id": agent_id,
                    "agent_name": "KnowledgeRAGAgent",
                    "output": f"{len(chunks)} chunks retrieved",
                },
            })
        return {"knowledge_output": result}

    except Exception as e:
        log.error("KnowledgeRAGAgent error", error=str(e))
        from agents.graph import AgentOutput
        result = AgentOutput(
            agent_name="KnowledgeRAGAgent", agent_type="knowledge", status="error",
            tool_calls=tool_calls, error=str(e), finished_at=datetime.utcnow().isoformat(),
        )
        if stream_callback:
            await stream_callback({"type": "agent_done", "data": {"agent_id": agent_id, "error": str(e)}})
        return {"knowledge_output": result}
