"""Shared pytest fixtures for BriefAI test suite."""

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import StaticPool

import briefai.models.entities  # noqa: F401
from briefai.api.main import create_app
from briefai.core.config import Settings
from briefai.models.base import Base


@pytest.fixture
def test_settings() -> Settings:
    """Provide isolated test settings with mock database credentials."""
    return Settings(
        database_url="postgresql+asyncpg://test_user:test_pass@localhost:5432/briefai_test",
        app_name="BriefAI",
        app_env="testing",
        log_level="DEBUG",
    )


@pytest.fixture
async def async_client(test_settings: Settings) -> AsyncIterator[AsyncClient]:
    """Provide an asynchronous test client bound to the FastAPI test app."""
    app = create_app(settings=test_settings)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest.fixture
async def async_engine() -> AsyncIterator[AsyncEngine]:
    """Provide an isolated in-memory SQLite async engine for throwaway testing."""
    unique_db_id = uuid.uuid4().hex[:8]
    # Shared in-memory sqlite connection for duration of test
    db_uri = f"sqlite+aiosqlite:///file:testdb_{unique_db_id}?mode=memory&cache=shared&uri=true"
    engine = create_async_engine(db_uri, poolclass=StaticPool)

    async with engine.begin() as conn:
        # Enable foreign key constraints in SQLite
        await conn.exec_driver_sql("PRAGMA foreign_keys = ON;")
        await conn.run_sync(Base.metadata.create_all)

    yield engine

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)

    await engine.dispose()


@pytest.fixture
async def async_session(async_engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """Provide an active AsyncSession scoped to a test execution."""
    session_factory = async_sessionmaker(
        async_engine,
        expire_on_commit=False,
    )
    async with session_factory() as session:
        yield session
