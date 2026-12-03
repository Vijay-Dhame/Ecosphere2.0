"""
EcoSphere AI — FastAPI Application Entry Point (Layer 3)

Registers all routers, startup lifecycle, CORS, structured logging,
rate limiting, and global exception handling.
"""

import structlog
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from backend.rate_limit import limiter
from slowapi.errors import RateLimitExceeded

from backend.config import settings
from backend.api.auth import router as auth_router
from backend.api.monitoring import router as monitoring_router
from backend.api.agents import router as agents_router
from backend.api.alerts import router as alerts_router
from backend.api.reports import router as reports_router
from backend.api.rag import router as rag_router

log = structlog.get_logger(__name__)


# ── Lifespan ──────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown logic."""
    log.info("EcoSphere AI starting up", version=settings.APP_VERSION, environment=settings.ENVIRONMENT)

    if settings.ENVIRONMENT == "production":
        if len(settings.JWT_SECRET_KEY) < 32 or settings.JWT_SECRET_KEY.startswith("CHANGE-ME"):
            raise RuntimeError("Set a strong JWT_SECRET_KEY")
        if settings.LLM_PROVIDER == "groq" and settings.GROQ_API_KEY in {"", "gsk_..."}:
            raise RuntimeError("Set GROQ_API_KEY")

    # Create all DB tables
    try:
        from backend.db.database import engine, Base
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        log.info("Database tables verified/created")
    except Exception as e:
        log.error("Database init failed", error_type=type(e).__name__)
        if settings.ENVIRONMENT == "production":
            raise

    # Seed demo data in development
    if settings.ENVIRONMENT == "development":
        try:
            from backend.db.database import AsyncSessionLocal, User
            from sqlalchemy import select
            async with AsyncSessionLocal() as db:
                r = await db.execute(select(User).limit(1))
                if not r.scalar_one_or_none():
                    log.info("Seeding demo users")
        except Exception as e:
            log.warning("Demo seed skipped", error=str(e))

    # Start background scheduler
    try:
        from data.scheduler import start_scheduler
        start_scheduler()
        log.info("Background scheduler started")
    except Exception as e:
        log.warning("Scheduler start failed — ingestion will run manually", error=str(e))

    yield  # Application runs

    # Shutdown
    log.info("EcoSphere AI shutting down")
    try:
        from data.scheduler import stop_scheduler
        stop_scheduler()
    except Exception:
        pass
    try:
        from backend.db.database import engine
        await engine.dispose()
    except Exception:
        pass


# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="EcoSphere AI",
    description="Agentic Environmental Intelligence Platform — 8-layer architecture (LangGraph + Groq + RAG)",
    version=settings.APP_VERSION,
    docs_url=None if settings.ENVIRONMENT == "production" else "/docs",
    redoc_url=None if settings.ENVIRONMENT == "production" else "/redoc",
    lifespan=lifespan,
)

# Rate limiting
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# GZip compression for responses > 1KB
app.add_middleware(GZipMiddleware, minimum_size=1024)


# ── Global exception handler ──────────────────────────────────────────────────
@app.exception_handler(Exception)
async def global_exc_handler(request: Request, exc: Exception):
    log.error("Unhandled exception", path=request.url.path, error_type=type(exc).__name__)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Internal server error"},
    )


# ── Routers ───────────────────────────────────────────────────────────────────
app.include_router(auth_router, prefix="/api/auth", tags=["Auth"])
app.include_router(monitoring_router, prefix="/api/monitoring", tags=["Monitoring"])
app.include_router(agents_router, prefix="/api/agents", tags=["Agents"])
app.include_router(alerts_router, prefix="/api/alerts", tags=["Alerts"])
app.include_router(reports_router, prefix="/api/reports", tags=["Reports"])
app.include_router(rag_router, prefix="/api/rag", tags=["RAG"])


# ── Health check ──────────────────────────────────────────────────────────────
@app.get("/health", tags=["System"])
@limiter.limit("60/minute")
async def health_check(request: Request):
    return {
        "status": "ok",
        "version": settings.APP_VERSION,
        "environment": settings.ENVIRONMENT,
        "llm_provider": settings.LLM_PROVIDER,
        "default_city": settings.DEFAULT_CITY,
    }


@app.get("/api/ping", tags=["System"])
async def ping():
    return {"pong": True}
