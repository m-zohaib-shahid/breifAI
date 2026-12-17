"""Unit tests for the news source seeding script."""

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.repositories.source_repository import SourceRepository
from briefai.scripts.seed_sources import SEED_SOURCES, seed_sources


@pytest.mark.asyncio
async def test_seed_sources_creates_eight_sources(
    async_session: AsyncSession,
) -> None:
    """Seeding must populate exactly the 8 verified editorial sources."""
    assert len(SEED_SOURCES) == 8

    seeded = await seed_sources(async_session)
    assert len(seeded) == 8

    repo = SourceRepository()
    active_sources = await repo.list_active(async_session, limit=100)
    assert len(active_sources) == 8

    # Verify attributes on all sources
    for s in active_sources:
        assert 0.0 <= s.trust_weight <= 1.0
        assert len(s.rationale.strip()) > 15
        assert s.feed_url.startswith("http")
        assert s.region in {"global", "us", "pk"}


@pytest.mark.asyncio
async def test_seed_sources_is_idempotent(
    async_session: AsyncSession,
) -> None:
    """Subsequent seed_sources calls must update without duplicating records."""
    # First seed
    await seed_sources(async_session)
    # Second seed
    second_run = await seed_sources(async_session)
    assert len(second_run) == 8

    repo = SourceRepository()
    all_sources = await repo.list_active(async_session, limit=100)
    assert len(all_sources) == 8
