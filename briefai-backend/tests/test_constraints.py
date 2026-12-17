"""Unit tests asserting database constraint violations raise IntegrityError."""

from datetime import UTC, datetime

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.models.entities import (
    Article,
    Briefing,
    Preference,
    Profile,
    Source,
)


@pytest.mark.asyncio
async def test_duplicate_profile_email_raises_integrity_error(
    async_session: AsyncSession,
) -> None:
    """Duplicate email in Profile violates unique constraint and raises error."""
    p1 = Profile(
        email="alex@example.com",
        full_name="Alex Morning",
        timezone="America/Los_Angeles",
    )
    async_session.add(p1)
    await async_session.flush()

    p2 = Profile(
        email="alex@example.com",
        full_name="Alex Imposter",
        timezone="UTC",
    )
    async_session.add(p2)
    with pytest.raises(IntegrityError):
        await async_session.flush()
    await async_session.rollback()


@pytest.mark.asyncio
async def test_duplicate_source_name_raises_integrity_error(
    async_session: AsyncSession,
) -> None:
    """Duplicate source name must violate unique constraint and raise IntegrityError."""
    s1 = Source(
        name="TechDaily",
        feed_url="https://techdaily.com/rss",
        category="tech",
        trust_weight=0.9,
        rationale="Detailed reporting on engineering topics.",
    )
    async_session.add(s1)
    await async_session.flush()

    s2 = Source(
        name="TechDaily",
        feed_url="https://different-url.com/feed",
        category="tech",
        trust_weight=0.8,
        rationale="Alternative feed for the same named source.",
    )
    async_session.add(s2)
    with pytest.raises(IntegrityError):
        await async_session.flush()
    await async_session.rollback()


@pytest.mark.asyncio
async def test_duplicate_article_url_raises_integrity_error(
    async_session: AsyncSession,
) -> None:
    """Duplicate article URL must violate unique constraint and raise IntegrityError."""
    source = Source(
        name="GlobalWire",
        feed_url="https://wire.example.com/rss",
        category="general",
        trust_weight=0.95,
        rationale="Global wire service with primary sources.",
    )
    async_session.add(source)
    await async_session.flush()

    now = datetime.now(UTC)
    a1 = Article(
        source_id=source.id,
        title="First Article",
        url="https://wire.example.com/2026/11/news-story-1",
        published_at=now,
        raw_content="Content of first article.",
    )
    async_session.add(a1)
    await async_session.flush()

    a2 = Article(
        source_id=source.id,
        title="Duplicate URL Article",
        url="https://wire.example.com/2026/11/news-story-1",
        published_at=now,
        raw_content="Different content but identical URL.",
    )
    async_session.add(a2)
    with pytest.raises(IntegrityError):
        await async_session.flush()
    await async_session.rollback()


@pytest.mark.asyncio
async def test_profile_delete_cascades_to_preference_and_briefing(
    async_session: AsyncSession,
) -> None:
    """Deleting a Profile must cascade delete its Preference and Briefing records."""
    profile = Profile(
        email="cascade_user@example.com",
        full_name="Cascade User",
    )
    async_session.add(profile)
    await async_session.flush()

    pref = Preference(
        profile_id=profile.id,
        wake_time="07:00",
        target_duration_seconds=300,
    )
    briefing = Briefing(
        profile_id=profile.id,
        title="Morning Briefing",
        summary="Summary of briefing",
        duration_seconds=180,
        scheduled_for=datetime.now(UTC),
        status="ready",
    )
    async_session.add_all([pref, briefing])
    await async_session.flush()

    # Delete profile
    await async_session.delete(profile)
    await async_session.flush()

    # Verify preference and briefing were deleted
    pref_check = await async_session.get(Preference, pref.id)
    briefing_check = await async_session.get(Briefing, briefing.id)
    assert pref_check is None
    assert briefing_check is None
