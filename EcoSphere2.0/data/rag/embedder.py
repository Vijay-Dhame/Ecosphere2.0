"""
EcoSphere AI — Embedder + ChromaDB Store (Phase 3, Layer 6B)

Uses sentence-transformers/all-MiniLM-L6-v2 (local, no API key).
Stores embeddings + metadata in ChromaDB (persistent local mode).
"""

import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import uuid
from threading import Lock
import structlog
from typing import List
from sentence_transformers import SentenceTransformer
import chromadb
from data.rag.chunker import TextChunk

log = structlog.get_logger(__name__)

# Singleton model (loaded once, cached)
_model: SentenceTransformer | None = None
_model_lock = Lock()


def get_model() -> SentenceTransformer:
    global _model
    with _model_lock:
        if _model is None:
            log.info("Loading embedding model", model="sentence-transformers/all-MiniLM-L6-v2")
            _model = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
        return _model


def get_chroma_collection(persist_dir: str, collection_name: str):
    client = chromadb.PersistentClient(path=persist_dir)
    collection = client.get_or_create_collection(
        name=collection_name,
        metadata={"hnsw:space": "cosine"},
    )
    return collection


def embed_and_store(
    chunks: List[TextChunk],
    persist_dir: str = "./data/chroma_db",
    collection_name: str = "ecosphere_docs",
    source_name: str | None = None,
    batch_size: int = 64,
) -> int:
    """
    Embed chunks and store in ChromaDB.
    Returns number of chunks stored.
    """
    if not chunks:
        return 0

    model = get_model()
    collection = get_chroma_collection(persist_dir, collection_name)

    # Filter out already-stored chunks from this source (avoid duplicates)
    if source_name:
        existing = collection.get(
            where={"source": source_name},
            include=["metadatas"],
        )
        existing_indices = set(
            m.get("chunk_index", -1)
            for m in (existing.get("metadatas") or [])
        )
        chunks = [c for c in chunks if c.chunk_index not in existing_indices]
        if not chunks:
            log.info("All chunks already stored", source=source_name)
            return 0

    texts = [c.text for c in chunks]
    log.info("Embedding chunks", count=len(chunks))

    stored = 0
    for i in range(0, len(chunks), batch_size):
        batch_chunks = chunks[i:i + batch_size]
        batch_texts = texts[i:i + batch_size]

        # Embed
        embeddings = model.encode(
            batch_texts,
            show_progress_bar=len(batch_chunks) > 32,
            batch_size=32,
            normalize_embeddings=True,
        )

        # Prepare for ChromaDB
        ids = [str(uuid.uuid4()) for _ in batch_chunks]
        metadatas = [
            {
                "source": c.source,
                "page": c.page,
                "section": c.section or "",
                "chunk_index": c.chunk_index,
            }
            for c in batch_chunks
        ]

        collection.add(
            ids=ids,
            embeddings=embeddings.tolist(),
            documents=batch_texts,
            metadatas=metadatas,
        )
        stored += len(batch_chunks)
        log.info("Batch stored", batch=i // batch_size + 1, stored=stored)

    log.info("Embedding complete", total_stored=stored)
    return stored
