"""Unit tests for SourceRepository and BriefingRepository CRUD operations."""

from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.models.entities import Profile
from briefai.repositories.briefing_repository import BriefingRepository
from briefai.repositories.source_repository import SourceRepository
from briefai.schemas.briefing import BriefingCreate, BriefingItemCreate
from briefai.schemas.source import SourceCreate, SourceUpdate


@pytest.mark.asyncio
async def test_source_repository_crud_lifecycle(
    async_session: AsyncSession,
) -> None:
    """Test full CRUD lifecycle for SourceRepository."""
    repo = SourceRepository()

    # 1. Create
    data = SourceCreate(
        name="TechCrunch",
        feed_url="https://techcrunch.com/feed/",
        category="tech",
        trust_weight=0.86,
        rationale="Leading technology news reporting with venture and startup focus.",
        is_active=True,
    )
    created = await repo.create(async_session, data)
    assert created.id is not None
    assert created.name == "TechCrunch"
    assert created.trust_weight == 0.86

    # 2. Get by ID
    fetched_by_id = await repo.get_by_id(async_session, created.id)
    assert fetched_by_id is not None
    assert fetched_by_id.name == "TechCrunch"

    # 3. Get by Name
    fetched_by_name = await repo.get_by_name(async_session, "TechCrunch")
    assert fetched_by_name is not None
    assert fetched_by_name.id == created.id

    # 4. List Active & Regional Filtering
    active_sources = await repo.list_active(async_session)
    assert len(active_sources) >= 1
    assert any(s.name == "TechCrunch" for s in active_sources)

    pk_source = await repo.create(
        async_session,
        SourceCreate(
            name="Dawn Regional",
            feed_url="https://dawn.example.com/rss",
            category="general",
            region="pk",
            trust_weight=0.87,
            rationale="Pakistan national daily verified reporting source.",
            is_active=True,
        ),
    )
    pk_list = await repo.list_active_for_region(async_session, "pk")
    assert {s.name for s in pk_list} == {"TechCrunch", "Dawn Regional"}
    global_list = await repo.list_active_for_region(async_session, "global")
    assert len(global_list) >= 2
    await repo.delete(async_session, pk_source)

    # 5. Update
    update_data = SourceUpdate(
        name="TechCrunch Pro",
        feed_url="https://techcrunch.com/pro-feed/",
        category="startups",
        region="us",
        trust_weight=0.89,
        rationale="Updated rationale with improved coverage standards.",
        is_active=True,
    )
    updated = await repo.update(async_session, created, update_data)
    assert updated.trust_weight == 0.89
    assert updated.region == "us"
    assert updated.rationale == "Updated rationale with improved coverage standards."

    # 6. Delete
    await repo.delete(async_session, updated)
    assert await repo.get_by_id(async_session, created.id) is None


@pytest.mark.asyncio
async def test_briefing_repository_crud_lifecycle(
    async_session: AsyncSession,
) -> None:
    """Test full CRUD lifecycle for BriefingRepository."""
    # Create profile first
    profile = Profile(
        email="listener@example.com",
        full_name="Morning Listener",
    )
    async_session.add(profile)
    await async_session.flush()

    repo = BriefingRepository()

    # 1. Create Briefing with items
    now = datetime.now(UTC)
    create_dto = BriefingCreate(
        profile_id=profile.id,
        title="Tuesday Audio Brief",
        summary="Weather, AI updates, and today meetings.",
        duration_seconds=240,
        scheduled_for=now,
        status="pending",
        items=[
            BriefingItemCreate(
                order_index=0,
                section="weather",
                title="Weather Update",
                script_text="Sunny and 65 degrees in the Bay Area today.",
                duration_seconds=60,
                start_seconds=0,
                end_seconds=60,
            ),
            BriefingItemCreate(
                order_index=1,
                section="tech",
                title="AI Breakthroughs",
                script_text="New open weight models release with high efficiency.",
                duration_seconds=180,
                start_seconds=60,
                end_seconds=240,
            ),
        ],
    )
    briefing = await repo.create(async_session, create_dto)
    assert briefing.id is not None
    assert briefing.title == "Tuesday Audio Brief"
    assert len(briefing.items) == 2
    assert briefing.items[0].section == "weather"

    # 2. Get by ID
    fetched = await repo.get_by_id(async_session, briefing.id)
    assert fetched is not None
    assert len(fetched.items) == 2

    # 3. List for profile
    profile_briefings = await repo.list_for_profile(async_session, profile.id)
    assert len(profile_briefings) == 1
    assert profile_briefings[0].id == briefing.id

    # 4. Update status
    updated_briefing = await repo.update_status(async_session, briefing, "ready")
    assert updated_briefing.status == "ready"

    # 5. Delete
    await repo.delete(async_session, updated_briefing)
    assert await repo.get_by_id(async_session, briefing.id) is None
