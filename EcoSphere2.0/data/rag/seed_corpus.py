"""
EcoSphere AI — RAG Corpus Seeder (Phase 3, Layer 6B)

Downloads 4 real public PDFs and ingests them into ChromaDB:

1. WHO Air Quality Guidelines 2021
2. IPCC AR6 Summary for Policymakers (WG1)
3. EPA PM2.5 NAAQS Guidance
4. UNEP Global Waste Management Outlook

All PDFs are freely available in the public domain.
"""

import os
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

import httpx
import structlog
from pathlib import Path

from data.rag.document_loader import load_pdf
from data.rag.chunker import chunk_documents
from data.rag.embedder import embed_and_store
from backend.config import settings

log = structlog.get_logger(__name__)

CORPUS_DIR = Path(settings.RAG_CORPUS_DIR)
CORPUS_DIR.mkdir(parents=True, exist_ok=True)

# Real public PDFs — all freely downloadable
SEED_DOCUMENTS = [
    {
        "name": "WHO_AQ_Guidelines_2021.pdf",
        "url": "https://iris.who.int/bitstream/handle/10665/345329/9789240034228-eng.pdf",
        "description": "WHO Air Quality Guidelines 2021 — PM2.5, PM10, NO2, O3, SO2, CO thresholds",
    },
    {
        "name": "IPCC_AR6_WG1_SPM.pdf",
        "url": "https://www.ipcc.ch/report/ar6/wg1/downloads/report/IPCC_AR6_WGI_SPM.pdf",
        "description": "IPCC AR6 Working Group I Summary for Policymakers",
    },
    {
        "name": "EPA_PM25_NAAQS_Guide.pdf",
        "url": "https://www.epa.gov/sites/default/files/2016-04/documents/2012_pm_naaqs_final_ria.pdf",
        "description": "EPA PM2.5 NAAQS Regulatory Impact Analysis",
    },
    {
        "name": "UNEP_Global_Waste_Outlook.pdf",
        "url": "https://wedocs.unep.org/bitstream/handle/20.500.11822/44939/Global_Waste_Management_Outlook_2024.pdf",
        "description": "UNEP Global Waste Management Outlook 2024",
    },
]


async def download_pdf(url: str, dest: Path) -> bool:
    """Download a PDF to disk if not already present."""
    if dest.exists() and dest.open("rb").read(5) == b"%PDF-":
        log.info("PDF already downloaded", file=dest.name)
        return True
    try:
        log.info("Downloading PDF", url=url[:60], dest=dest.name)
        async with httpx.AsyncClient(timeout=120.0, follow_redirects=True) as client:
            res = await client.get(url, headers={"User-Agent": "EcoSphere-AI/1.0"})
            res.raise_for_status()
            if not res.content.startswith(b"%PDF-"):
                raise ValueError("Source returned a non-PDF response")
            temp = dest.with_suffix(".part")
            temp.write_bytes(res.content)
            temp.replace(dest)
        log.info("Downloaded", file=dest.name, size_mb=round(dest.stat().st_size / 1e6, 1))
        return True
    except Exception as e:
        log.error("Download failed", url=url[:60], error=str(e))
        return False


async def seed_corpus():
    """Download and ingest all seed documents."""
    import asyncio

    total_chunks = 0

    for doc_info in SEED_DOCUMENTS:
        dest_path = CORPUS_DIR / doc_info["name"]

        # Download
        ok = await download_pdf(doc_info["url"], dest_path)
        if not ok:
            log.warning("Skipping document due to download failure", name=doc_info["name"])
            continue

        # Load pages
        try:
            pages = load_pdf(str(dest_path))
            log.info("PDF loaded", file=doc_info["name"], pages=len(pages))
        except Exception as e:
            log.error("PDF load failed", file=doc_info["name"], error=str(e))
            continue

        # Chunk
        chunks = chunk_documents(pages)
        log.info("Chunked", file=doc_info["name"], chunks=len(chunks))

        # Embed + store
        n = embed_and_store(
            chunks,
            persist_dir=settings.CHROMA_PERSIST_DIR,
            collection_name=settings.CHROMA_COLLECTION,
            source_name=doc_info["name"],
        )
        total_chunks += n
        log.info("Ingested", file=doc_info["name"], chunks_stored=n)

    log.info("Corpus seeding complete", total_chunks=total_chunks)
    return total_chunks


if __name__ == "__main__":
    import asyncio
    asyncio.run(seed_corpus())
