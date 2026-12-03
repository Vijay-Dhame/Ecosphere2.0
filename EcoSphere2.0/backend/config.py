"""
EcoSphere AI — Application Configuration

All settings read from environment variables (/ .env file).
"""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── App ───────────────────────────────────────────────────────────────────
    APP_NAME: str = "EcoSphere AI"
    APP_VERSION: str = "2.0.0"
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"
    ALLOW_REGISTRATION: bool = True

    # ── CORS ──────────────────────────────────────────────────────────────────
    ALLOWED_ORIGINS: list[str] = ["http://localhost:5173", "http://localhost:3000"]

    # ── Database ──────────────────────────────────────────────────────────────
    DATABASE_URL: str = "postgresql+asyncpg://ecosphere:ecosphere@localhost:5432/ecosphere_db"
    MONGO_URL: str = "mongodb://localhost:27017"
    MONGO_DB: str = "ecosphere_logs"

    # ── Auth / JWT ────────────────────────────────────────────────────────────
    JWT_SECRET_KEY: str = "CHANGE-ME-TO-A-RANDOM-64-CHAR-SECRET-IN-PRODUCTION"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # ── LLM ───────────────────────────────────────────────────────────────────
    LLM_PROVIDER: str = "groq"          # "groq" | "ollama"
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "llama3.3:70b"

    # ── External APIs ─────────────────────────────────────────────────────────
    OPEN_METEO_BASE_URL: str = "https://api.open-meteo.com/v1"
    OPEN_METEO_AQ_BASE_URL: str = "https://air-quality-api.open-meteo.com/v1"
    OPENAQ_BASE_URL: str = "https://api.openaq.org/v3"
    OPENAQ_API_KEY: str = ""
    USGS_BASE_URL: str = "https://waterservices.usgs.gov/nwis"
    CLIMATE_TRACE_BASE_URL: str = "https://api.climatetrace.org/v6"
    ELECTRICITY_MAPS_API_KEY: str = ""

    # ── Vector Store ──────────────────────────────────────────────────────────
    REPORTS_DIR: str = "reports/output"
    RAG_CORPUS_DIR: str = "data/rag/corpus"
    CHROMA_PERSIST_DIR: str = "./data/chroma_db"
    CHROMA_COLLECTION: str = "ecosphere_docs"

    # ── Default location (Pune, India) ────────────────────────────────────────
    DEFAULT_LAT: float = 18.5204
    DEFAULT_LON: float = 73.8567
    DEFAULT_CITY: str = "Pune"


@lru_cache
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
