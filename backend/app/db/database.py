import logging
from typing import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base SQLAlchemy 2.0 declarative class for EARTHWORM 2.0 tables."""


def _build_engine() -> tuple[Engine, str]:
    """
    Create SQLAlchemy engine for Supabase PostgreSQL.

    When DATABASE_URL is not configured yet in backend/.env, falls back to an
    ephemeral in-memory session (never creating a local SQLite file) and logs
    a clear warning so /health and logs reflect that Supabase persistence is
    awaiting credentials.
    """
    settings = get_settings()
    db_url = settings.normalized_database_url()

    if db_url:
        # Disable psycopg3 server-side prepared statements so Supabase PgBouncer
        # Transaction Pooler (port 6543) works reliably without DuplicatePreparedStatement errors.
        connect_args = {}
        if db_url.startswith("postgresql+psycopg"):
            connect_args["prepare_threshold"] = None
        engine = create_engine(
            db_url,
            pool_pre_ping=True,
            pool_recycle=300,
            connect_args=connect_args,
        )
        return engine, "SUPABASE_POSTGRESQL"

    logger.warning(
        "DATABASE_URL is not configured in backend/.env. Running with ephemeral "
        "in-memory storage until Supabase PostgreSQL DATABASE_URL is provided."
    )
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    return engine, "EPHEMERAL_MEMORY_FALLBACK"


engine, DATABASE_MODE = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_database_health(db: Session) -> bool:
    try:
        db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
