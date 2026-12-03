"""
EcoSphere AI — Document Loader (Phase 3, Layer 6B)

Loads PDFs using PyMuPDF (fitz), preserving:
  - Page numbers (for citations)
  - Section headings
  - Source filename
"""

import os
import fitz  # PyMuPDF
import structlog
from typing import List
from dataclasses import dataclass

log = structlog.get_logger(__name__)


@dataclass
class DocumentChunk:
    """Raw page content from a PDF."""
    content: str
    source: str      # filename
    page: int        # 1-indexed
    section: str     # detected section heading


def detect_section(text: str) -> str:
    """Detect section heading from the start of a page's text."""
    lines = text.strip().split('\n')
    for line in lines[:5]:
        line = line.strip()
        # Heading heuristics: short lines, likely uppercase or numbered
        if line and len(line) < 120 and (
            line.isupper() or
            (len(line.split()) <= 12 and not line.endswith('.'))
        ):
            return line[:100]
    return ""


def load_pdf(file_path: str) -> List[DocumentChunk]:
    """Load a PDF and return one DocumentChunk per page."""
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"PDF not found: {file_path}")

    source_name = os.path.basename(file_path)
    chunks = []

    try:
        doc = fitz.open(file_path)
        log.info("Loading PDF", file=source_name, pages=len(doc))

        for page_num in range(len(doc)):
            page = doc.load_page(page_num)
            text = page.get_text("text")  # type: ignore

            if not text or not text.strip():
                continue

            # Clean text
            text = text.replace('\x00', '').strip()
            if len(text) < 50:  # Skip very short pages (e.g. blank, cover)
                continue

            section = detect_section(text)
            chunks.append(DocumentChunk(
                content=text,
                source=source_name,
                page=page_num + 1,  # 1-indexed
                section=section,
            ))

        doc.close()
        log.info("PDF loaded", file=source_name, pages_loaded=len(chunks))

    except Exception as e:
        log.error("PDF load failed", file=file_path, error=str(e))
        raise

    return chunks


def load_directory(dir_path: str) -> List[DocumentChunk]:
    """Load all PDFs from a directory."""
    all_chunks = []
    if not os.path.isdir(dir_path):
        return all_chunks

    for fname in os.listdir(dir_path):
        if fname.lower().endswith('.pdf'):
            fpath = os.path.join(dir_path, fname)
            try:
                chunks = load_pdf(fpath)
                all_chunks.extend(chunks)
            except Exception as e:
                log.error("Skipping PDF", file=fname, error=str(e))

    return all_chunks
