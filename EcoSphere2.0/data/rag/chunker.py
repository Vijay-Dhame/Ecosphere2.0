"""
EcoSphere AI — Semantic Chunker (Phase 3, Layer 6B)

Chunks document pages into ~500-token segments with 50-token overlap.
Uses LangChain RecursiveCharacterTextSplitter for natural boundaries.
"""

from typing import List
from dataclasses import dataclass
from langchain_text_splitters import RecursiveCharacterTextSplitter
from data.rag.document_loader import DocumentChunk

CHUNK_SIZE = 500          # ~500 tokens
CHUNK_OVERLAP = 50        # ~50-token overlap

# Approximate token count (1 token ≈ 4 chars in English)
CHARS_PER_TOKEN = 4


@dataclass
class TextChunk:
    """A chunked text segment ready for embedding."""
    text: str
    source: str          # source filename
    page: int            # page number (for citations)
    section: str
    chunk_index: int     # position within the document


def chunk_documents(pages: List[DocumentChunk]) -> List[TextChunk]:
    """
    Split document pages into overlapping text chunks.

    Each chunk carries source + page metadata for citation tracking.
    """
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE * CHARS_PER_TOKEN,        # characters (not tokens)
        chunk_overlap=CHUNK_OVERLAP * CHARS_PER_TOKEN,
        separators=["\n\n", "\n", ". ", "? ", "! ", " ", ""],
        length_function=len,
        add_start_index=True,
    )

    all_chunks: List[TextChunk] = []
    global_index = 0

    for page in pages:
        texts = splitter.split_text(page.content)
        for text in texts:
            if len(text.strip()) < 50:  # Skip tiny fragments
                continue
            all_chunks.append(TextChunk(
                text=text.strip(),
                source=page.source,
                page=page.page,
                section=page.section,
                chunk_index=global_index,
            ))
            global_index += 1

    return all_chunks
