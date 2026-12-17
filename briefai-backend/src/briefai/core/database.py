"""Async SQLAlchemy database engine and FastAPI session/profile dependencies."""

import uuid
from collections.abc import AsyncIterator
from typing import Final

from fastapi import Header, HTTPException, Request, status
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

from briefai.core.config import Settings

DEFAULT_PROFILE_ID: Final[uuid.UUID] = uuid.UUID(
    "00000000-0000-4000-8000-000000000001"
)


def create_engine_from_url(database_url: str) -> AsyncEngine:
    """Create an AsyncEngine suitable for PostgreSQL/Supabase or SQLite."""
    if database_url.startswith("sqlite"):
        return create_async_engine(database_url, poolclass=StaticPool)
    return create_async_engine(database_url, pool_pre_ping=True)


def create_session_factory(settings: Settings) -> async_sessionmaker[AsyncSession]:
    """Build an async session maker bound to the configured database engine."""
    engine = create_engine_from_url(settings.database_url)
    return async_sessionmaker(engine, expire_on_commit=False)


async def get_db_session(request: Request) -> AsyncIterator[AsyncSession]:
    """Yield an async database session scoped to a single HTTP request."""
    session_factory: async_sessionmaker[AsyncSession] = (
        request.app.state.session_factory
    )
    async with session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def get_current_profile_id(
    x_profile_id: str | None = Header(default=None, alias="X-Profile-Id"),
) -> uuid.UUID:
    """Resolve authenticated profile UUID from header or fallback default profile."""
    if x_profile_id is None or not x_profile_id.strip():
        return DEFAULT_PROFILE_ID
    try:
        return uuid.UUID(x_profile_id.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid X-Profile-Id header: expected UUID format.",
        ) from exc
