"""Tests for BriefingService preferences, dynamic TTS, and idempotency."""

import uuid
from datetime import UTC, datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.models.entities import Story
from briefai.providers.script_generator import (
    GeneratedChapterScript,
    ScriptGenerationRequest,
    ScriptGenerationResult,
    StoryInput,
)
from briefai.providers.tts_provider import TTSAudioResult, TTSRequest
from briefai.repositories.briefing_repository import BriefingRepository
from briefai.repositories.preference_repository import PreferenceRepository
from briefai.schemas.preferences import PreferenceUpdate
from briefai.services.briefing_service import (
    BriefingService,
    InMemoryAudioStorageProvider,
    compute_idempotency_key,
)


class _SpyScriptGenerator:
    def __init__(self) -> None:
        self.requests: list[ScriptGenerationRequest] = []

    async def generate_script(
        self,
        request: ScriptGenerationRequest,
    ) -> ScriptGenerationResult:
        self.requests.append(request)
        text = (
            "صبح بخیر! آج FastAPI کی تازہ خبر شامل ہے\u06d4"
            if request.target_language == "ur"
            else "Good morning! FastAPI updates are ready."
        )
        return ScriptGenerationResult(
            title=f"Briefing ({request.target_language})",
            summary="Daily audio summary",
            language=request.target_language,
            used_fallback=False,
            fallback_reason=None,
            chapters=[
                GeneratedChapterScript(
                    order_index=0,
                    story_id=request.stories[0].story_id if request.stories else None,
                    section="tech",
                    title="FastAPI Update",
                    script_text=text,
                    duration_seconds=60,
                    start_seconds=0,
                    end_seconds=60,
                )
            ],
            full_script=text,
        )


class _SpyTTSProvider:
    def __init__(self) -> None:
        self.requests: list[TTSRequest] = []

    async def synthesize(self, request: TTSRequest) -> TTSAudioResult:
        self.requests.append(request)
        return TTSAudioResult(
            audio_bytes=f"AUDIO:{request.voice}".encode(),
            content_type="audio/mpeg",
            voice=request.voice,
            duration_seconds=60,
        )


@pytest.mark.asyncio
async def test_briefing_service_uses_prefs_and_caches_per_language(
    async_session: AsyncSession,
) -> None:
    """Service fetches language/voice from DB and caches separate audio assets."""
    pref_repo = PreferenceRepository()
    briefing_repo = BriefingRepository()
    script_gen = _SpyScriptGenerator()
    tts = _SpyTTSProvider()
    storage = InMemoryAudioStorageProvider()

    service = BriefingService(
        preference_repo=pref_repo,
        briefing_repo=briefing_repo,
        script_generator=script_gen,
        tts_provider=tts,
        storage_provider=storage,
    )

    story = Story(
        headline="FastAPI 0.115 Update",
        summary="Async improvements across the stack.",
        category="tech",
    )
    async_session.add(story)
    await async_session.flush()

    profile_id = uuid.uuid4()
    scheduled = datetime(2026, 11, 13, 6, 30, tzinfo=UTC)
    stories = [
        StoryInput(
            story_id=story.id,
            section="tech",
            title=story.headline,
            summary=story.summary,
        )
    ]

    # 1. Save Urdu + Asad neural voice in DB
    await pref_repo.upsert(
        async_session,
        profile_id,
        PreferenceUpdate(language="ur", voice="ur-PK-AsadNeural"),
    )

    ur_result = await service.generate_daily_briefing(
        session=async_session,
        profile_id=profile_id,
        stories=stories,
        scheduled_for=scheduled,
    )
    assert ur_result.cache_hit is False
    assert ur_result.effective_language == "ur"
    assert ur_result.voice_used == "ur-PK-AsadNeural"
    assert script_gen.requests[0].target_language == "ur"
    assert tts.requests[0].voice == "ur-PK-AsadNeural"

    # 2. Second call with same Urdu config hits idempotency cache (no extra TTS)
    ur_cached = await service.generate_daily_briefing(
        session=async_session,
        profile_id=profile_id,
        stories=stories,
        scheduled_for=scheduled,
    )
    assert ur_cached.cache_hit is True
    assert ur_cached.idempotency_key == ur_result.idempotency_key
    assert len(tts.requests) == 1

    # 3. Switch user preferences to English + Ava Multilingual -> new key & asset
    await pref_repo.upsert(
        async_session,
        profile_id,
        PreferenceUpdate(language="en", voice="en-US-AvaMultilingualNeural"),
    )
    en_result = await service.generate_daily_briefing(
        session=async_session,
        profile_id=profile_id,
        stories=stories,
        scheduled_for=scheduled,
    )
    assert en_result.cache_hit is False
    assert en_result.effective_language == "en"
    assert en_result.voice_used == "en-US-AvaMultilingualNeural"
    assert en_result.idempotency_key != ur_result.idempotency_key
    assert len(tts.requests) == 2
    assert tts.requests[1].voice == "en-US-AvaMultilingualNeural"
    assert len(storage.objects) == 2


def test_idempotency_key_changes_with_language_and_voice() -> None:
    """Idempotency key must differ when language or voice changes."""
    profile_id = uuid.uuid4()
    dt = datetime(2026, 11, 13, 6, 30, tzinfo=UTC)
    stories = [StoryInput(section="tech", title="Story A", summary="Summary A")]

    key_en = compute_idempotency_key(
        profile_id=profile_id,
        scheduled_date=dt,
        stories=stories,
        language="en",
        voice="en-US-AndrewMultilingualNeural",
        target_duration_seconds=300,
        playback_speed=1.0,
        topics_csv="tech,world",
    )
    key_ur = compute_idempotency_key(
        profile_id=profile_id,
        scheduled_date=dt,
        stories=stories,
        language="ur",
        voice="ur-PK-AsadNeural",
        target_duration_seconds=300,
        playback_speed=1.0,
        topics_csv="tech,world",
    )
    key_us = compute_idempotency_key(
        profile_id=profile_id,
        scheduled_date=dt,
        stories=stories,
        language="en",
        voice="en-US-AndrewMultilingualNeural",
        target_duration_seconds=300,
        playback_speed=1.0,
        topics_csv="tech,world",
        country_code="us",
    )
    key_pk = compute_idempotency_key(
        profile_id=profile_id,
        scheduled_date=dt,
        stories=stories,
        language="en",
        voice="en-US-AndrewMultilingualNeural",
        target_duration_seconds=300,
        playback_speed=1.0,
        topics_csv="tech,world",
        country_code="pk",
    )
    assert key_en != key_ur
    assert key_us != key_pk


@pytest.mark.asyncio
async def test_enqueue_and_execute_queued_briefing_with_db_articles(
    async_engine: object,
) -> None:
    """Direct async worker execution covers DB ingestion, fallback, and errors."""
    from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

    from briefai.models.entities import Article, Source
    from briefai.schemas.briefing import StoryCandidateInput

    assert isinstance(async_engine, AsyncEngine)
    session_factory = async_sessionmaker(async_engine, expire_on_commit=False)

    pref_repo = PreferenceRepository()
    briefing_repo = BriefingRepository()
    script_gen = _SpyScriptGenerator()
    tts = _SpyTTSProvider()
    storage = InMemoryAudioStorageProvider()
    service = BriefingService(
        preference_repo=pref_repo,
        briefing_repo=briefing_repo,
        script_generator=script_gen,
        tts_provider=tts,
        storage_provider=storage,
    )

    profile_id = uuid.uuid4()
    now = datetime(2026, 11, 13, 6, 30, tzinfo=UTC)

    async with session_factory() as session, session.begin():
        pref = await pref_repo.upsert(
            session,
            profile_id,
            PreferenceUpdate(
                language="en",
                voice="en-US-AndrewMultilingualNeural",
                country_code="pk",
                topics_csv="ai,python",
            ),
        )
        assert service.filter_and_rank_story_inputs([], pref=pref) == []
        src_pk = Source(
            name="Dawn Direct",
            feed_url="https://dawn-direct.example.com/rss",
            category="ai",
            region="pk",
            trust_weight=0.95,
            rationale="Direct unit test source.",
        )
        src_us = Source(
            name="US Direct",
            feed_url="https://us-direct.example.com/rss",
            category="markets",
            region="us",
            trust_weight=0.9,
            rationale="US unit test source.",
        )
        session.add_all([src_pk, src_us])
        await session.flush()
        session.add_all(
            [
                Article(
                    source_id=src_pk.id,
                    title="FastAPI AI Agent Launch in Lahore",
                    url="https://dawn-direct.example.com/fastapi-lahore",
                    published_at=now,
                    raw_content="Python and FastAPI adoption grows locally.",
                    summary="Python and FastAPI adoption grows locally.",
                    region="pk",
                ),
                Article(
                    source_id=src_us.id,
                    title="US Fed Rate Update",
                    url="https://us-direct.example.com/fed-rate",
                    published_at=now,
                    raw_content="US domestic bond session.",
                    summary="US domestic bond session.",
                    region="us",
                ),
            ]
        )

    # Empty request candidates triggers DB load + PK regional filter
    async with session_factory() as session, session.begin():
        queued = await service.enqueue_briefing(
            session=session,
            profile_id=profile_id,
            candidates=(),
            scheduled_for=now,
            user_name="Zain",
            limit=5,
        )
        assert queued.should_run_background is True
        assert [s.title for s in queued.selected_stories] == [
            "FastAPI AI Agent Launch in Lahore"
        ]

    # Run background worker directly
    await service.execute_queued_briefing(
        session_factory,
        briefing_id=queued.briefing_id,
        profile_id=profile_id,
        stories=queued.selected_stories,
        scheduled_for=now,
        user_name="Zain",
    )

    async with session_factory() as session:
        done = await briefing_repo.get_by_id(session, queued.briefing_id)
        assert done is not None
        assert done.status == "ready"
        assert len(done.items) == 1
        assert len(done.audio_assets) == 1

    # Missing briefing ID returns cleanly
    await service.execute_queued_briefing(
        session_factory,
        briefing_id=uuid.uuid4(),
        profile_id=profile_id,
        stories=queued.selected_stories,
        scheduled_for=now,
        user_name="Zain",
    )

    # Inline candidates with fallback language reset & failed-retry re-queue
    inline = [
        StoryCandidateInput(
            section="ai",
            title="GPT-5 Model Benchmarks",
            summary="LLM reasoning benchmark results.",
            region="global",
        )
    ]
    async with session_factory() as session, session.begin():
        queued2 = await service.enqueue_briefing(
            session=session,
            profile_id=profile_id,
            candidates=inline,
            scheduled_for=now,
            user_name="Zain",
        )
        b_row = await briefing_repo.get_by_id(session, queued2.briefing_id)
        assert b_row is not None
        await briefing_repo.update_status(session, b_row, "failed")

    async with session_factory() as session, session.begin():
        requeued = await service.enqueue_briefing(
            session=session,
            profile_id=profile_id,
            candidates=inline,
            scheduled_for=now,
            user_name="Zain",
        )
        assert requeued.briefing_id == queued2.briefing_id
        assert requeued.status == "pending"
        assert requeued.should_run_background is True

