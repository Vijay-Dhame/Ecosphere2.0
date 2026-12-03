"""
EcoSphere AI — RAG API (Layer 6B)
Exposes document query and upload endpoints.
"""

import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from starlette.concurrency import run_in_threadpool
import structlog
from typing import List, Optional
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from pydantic import BaseModel, Field
from backend.api.auth import get_current_user, require_role
from backend.config import settings

log = structlog.get_logger(__name__)
router = APIRouter()

UPLOAD_DIR = "uploads/pdfs"
os.makedirs(UPLOAD_DIR, exist_ok=True)


class RAGChunk(BaseModel):
    text: str
    document: str
    page: int
    relevance_score: float
    section: Optional[str] = None


class RAGQueryRequest(BaseModel):
    query: str = Field(min_length=1, max_length=4000, pattern=r"\S")
    k: int = Field(default=4, ge=1, le=20)


class RAGQueryResponse(BaseModel):
    chunks: List[RAGChunk]
    query: str
    total: int


@router.post("/query", response_model=RAGQueryResponse)
async def query_rag(
    body: RAGQueryRequest,
    _user=Depends(get_current_user),
):
    """Query the knowledge base and return chunks with citations."""
    from agents.knowledge_rag_agent import tool_retrieve_rag_chunks
    result = await tool_retrieve_rag_chunks(body.query, k=body.k)
    if result.get("error"):
        raise HTTPException(503, result["error"])
    chunks = [
        RAGChunk(
            text=c["text"],
            document=c["document"],
            page=c["page"],
            relevance_score=c.get("relevance_score", 0.0),
            section=c.get("section"),
        )
        for c in result.get("chunks", [])
    ]
    return RAGQueryResponse(chunks=chunks, query=body.query, total=len(chunks))


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    _user=Depends(require_role("admin")),
):
    """Ingest an administrator-provided PDF into the shared corpus."""
    name = Path((file.filename or "").replace(chr(92), "/")).name
    if not name.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported")
    content = await file.read(20 * 1024 * 1024 + 1)
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(413, "PDFs must be at most 20 MB")
    if not content.startswith(b"%PDF-"):
        raise HTTPException(400, "This file does not appear to be a PDF")

    def ingest(path: str) -> int:
        from data.rag.document_loader import load_pdf
        from data.rag.chunker import chunk_documents
        from data.rag.embedder import embed_and_store

        documents = load_pdf(path)
        for document in documents:
            document.source = name
        return embed_and_store(
            chunk_documents(documents),
            persist_dir=settings.CHROMA_PERSIST_DIR,
            collection_name=settings.CHROMA_COLLECTION,
            source_name=name,
        )

    try:
        with NamedTemporaryFile(dir=UPLOAD_DIR, suffix=".pdf") as temporary:
            temporary.write(content)
            temporary.flush()
            count = await run_in_threadpool(ingest, temporary.name)
    except Exception as exc:
        log.error("PDF ingestion failed", error_type=type(exc).__name__)
        raise HTTPException(422, "The PDF could not be indexed") from exc
    return {"status": "ingested", "filename": name, "chunks": count}


@router.get("/corpus")
async def list_corpus(_user=Depends(get_current_user)):
    """List documents in the RAG corpus."""
    try:
        import chromadb
        from backend.config import settings
        client = chromadb.PersistentClient(path=settings.CHROMA_PERSIST_DIR)
        col = client.get_collection(settings.CHROMA_COLLECTION)
        meta = col.get(include=["metadatas"])
        docs = {}
        for m in (meta.get("metadatas") or []):
            src = m.get("source", "Unknown")
            if src not in docs:
                docs[src] = {"document": src, "chunks": 0, "pages": set()}
            docs[src]["chunks"] += 1
            if m.get("page"):
                docs[src]["pages"].add(m["page"])
        return [{"document": v["document"], "chunks": v["chunks"], "pages": len(v["pages"])} for v in docs.values()]
    except Exception as e:
        return {"error": str(e), "note": "Run seed_corpus.py to initialize the knowledge base"}
