"""Integration tests for async /v1/briefings 202 polling and region filtering."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from briefai.api.main import create_app
from briefai.core.config import Settings
from briefai.core.database import get_db_session
from briefai.providers.script_generator import (
    LLMScriptGenerator,
    TemplateScriptGenerator,
)
from briefai.providers.tts_provider import TTSAudioResult, TTSRequest
from briefai.repositories.briefing_repository import BriefingRepository
from briefai.repositories.preference_repository import PreferenceRepository
from briefai.services.briefing_service import (
    BriefingService,
    InMemoryAudioStorageProvider,
)


class _FastTTSProvider:
    """In-memory mock EdgeTTSProvider for deterministic API integration tests."""

    def __init__(self) -> None:
        self.voices_used: list[str] = []

    async def synthesize(self, request: TTSRequest) -> TTSAudioResult:
        self.voices_used.append(request.voice)
        return TTSAudioResult(
            audio_bytes=b"ID3\x04\x00\x00\x00\x00\x00\x00" + request.voice.encode(),
            content_type="audio/mpeg",
            voice=request.voice,
            duration_seconds=90,
        )


class _FailingTTSProvider:
    """Mock TTS provider forcing background worker error recovery."""

    async def synthesize(self, request: TTSRequest) -> TTSAudioResult:
        del request
        raise RuntimeError("Simulated TTS synthesis outage")


@pytest.fixture
async def briefings_client(
    test_settings: Settings,
    async_engine: AsyncEngine,
) -> AsyncIterator[
    tuple[AsyncClient, async_sessionmaker[AsyncSession], _FastTTSProvider]
]:
    """Build test FastAPI client sharing SQLite engine with BackgroundTasks."""
    app = create_app(settings=test_settings)
    session_factory = async_sessionmaker(async_engine, expire_on_commit=False)
    tts_provider = _FastTTSProvider()

    app.state.session_factory = session_factory
    app.state.briefing_service = BriefingService(
        preference_repo=PreferenceRepository(),
        briefing_repo=BriefingRepository(),
        script_generator=LLMScriptGenerator(
            llm_client=None,
            template_generator=TemplateScriptGenerator(),
        ),
        tts_provider=tts_provider,
        storage_provider=InMemoryAudioStorageProvider(),
    )

    async def override_get_db_session() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db_session] = override_get_db_session

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client, session_factory, tts_provider

    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_post_briefings_returns_202_immediately_and_polls_ready(
    briefings_client: tuple[
        AsyncClient,
        async_sessionmaker[AsyncSession],
        _FastTTSProvider,
    ],
) -> None:
    """POST /v1/briefings returns 202 immediately with Location and transitions."""
    client, _, tts_spy = briefings_client
    profile_id = str(uuid.uuid4())
    headers = {"X-Profile-Id": profile_id}

    payload = {
        "user_name": "Zain",
        "scheduled_for": datetime(2026, 11, 13, 6, 30, tzinfo=UTC).isoformat(),
        "stories": [
            {
                "section": "tech",
                "title": "FastAPI 0.115 Async Streaming Launched",
                "summary": "FastAPI improves typed async response generation.",
                "url": "https://news.example.com/fastapi?utm_source=feed",
                "region": "global",
            }
        ],
    }

    post_resp = await client.post("/v1/briefings", json=payload, headers=headers)
    assert post_resp.status_code == 202
    assert "x-request-id" in post_resp.headers
    assert "location" in post_resp.headers
    assert "idempotency-key" in post_resp.headers

    accepted = post_resp.json()
    assert accepted["status"] == "pending"
    assert accepted["location"] == f"/v1/briefings/{accepted['briefing_id']}"
    assert accepted["idempotency_key"] == post_resp.headers["idempotency-key"]

    # Poll GET /v1/briefings/{id} until ready
    poll_resp = await client.get(accepted["location"], headers=headers)
    assert poll_resp.status_code == 200
    body = poll_resp.json()
    assert body["id"] == accepted["briefing_id"]
    assert body["status"] == "ready"
    assert len(body["items"]) == 1
    assert "FastAPI" in body["items"][0]["title"]
    assert len(body["audio_assets"]) == 1
    assert tts_spy.voices_used == ["en-US-AndrewMultilingualNeural"]

    # Repeated POST hits ready cache seamlessly
    cached_post = await client.post("/v1/briefings", json=payload, headers=headers)
    assert cached_post.status_code == 202
    assert cached_post.json()["status"] == "ready"
    assert cached_post.json()["briefing_id"] == accepted["briefing_id"]


@pytest.mark.asyncio
async def test_updating_country_code_filters_generated_briefing_articles(
    briefings_client: tuple[
        AsyncClient,
        async_sessionmaker[AsyncSession],
        _FastTTSProvider,
    ],
) -> None:
    """Updating country_code in /v1/preferences filters stories in briefings."""
    client, _, _ = briefings_client
    profile_id = str(uuid.uuid4())
    headers = {"X-Profile-Id": profile_id}

    candidate_stories = [
        {
            "section": "tech",
            "title": "Lahore Tech Corridor Expands AI Cloud",
            "summary": "Local startup accelerator launches sovereign inference lab.",
            "url": "https://dawn.example.com/lahore-ai",
            "source_name": "Dawn News",
            "region": "pk",
        },
        {
            "section": "markets",
            "title": "New York Treasury Desk Updates Liquidity Targets",
            "summary": "Domestic US bond markets react to federal guidance.",
            "url": "https://usnews.example.com/us-treasury",
            "source_name": "Bloomberg",
            "region": "us",
        },
        {
            "section": "tech",
            "title": "Python 3.12 Asyncio Performance Report",
            "summary": "Core maintainers publish global runtime improvements.",
            "url": "https://global.example.com/python-312",
            "source_name": "MIT Technology Review",
            "region": "global",
        },
    ]

    # 1. Select Pakistan region ('pk')
    pk_pref = await client.put(
        "/v1/preferences",
        json={
            "language": "en",
            "voice": "en-US-AndrewMultilingualNeural",
            "country_code": "pk",
            "topics_csv": "tech,markets",
        },
        headers=headers,
    )
    assert pk_pref.status_code == 200
    assert pk_pref.json()["country_code"] == "pk"

    pk_post = await client.post(
        "/v1/briefings",
        json={
            "scheduled_for": datetime(2026, 11, 13, 6, 30, tzinfo=UTC).isoformat(),
            "stories": candidate_stories,
        },
        headers=headers,
    )
    assert pk_post.status_code == 202
    assert pk_post.json()["country_code"] == "pk"

    pk_briefing = (await client.get(pk_post.json()["location"])).json()
    assert pk_briefing["status"] == "ready"
    pk_titles = [item["title"] for item in pk_briefing["items"]]
    assert pk_titles[0] == "Lahore Tech Corridor Expands AI Cloud"
    assert "Python 3.12 Asyncio Performance Report" in pk_titles
    assert "New York Treasury Desk Updates Liquidity Targets" not in pk_titles

    # 2. Switch user region to US ('us') and generate new briefing
    us_pref = await client.put(
        "/v1/preferences",
        json={
            "language": "en",
            "voice": "en-US-AvaMultilingualNeural",
            "country_code": "us",
            "topics_csv": "tech,markets",
        },
        headers=headers,
    )
    assert us_pref.status_code == 200

    us_post = await client.post(
        "/v1/briefings",
        json={
            "scheduled_for": datetime(2026, 11, 13, 6, 30, tzinfo=UTC).isoformat(),
            "stories": candidate_stories,
        },
        headers=headers,
    )
    assert us_post.status_code == 202
    assert us_post.json()["idempotency_key"] != pk_post.json()["idempotency_key"]

    us_briefing = (await client.get(us_post.json()["location"])).json()
    assert us_briefing["status"] == "ready"
    us_titles = [item["title"] for item in us_briefing["items"]]
    assert us_titles[0] == "New York Treasury Desk Updates Liquidity Targets"
    assert "Lahore Tech Corridor Expands AI Cloud" not in us_titles


@pytest.mark.asyncio
async def test_get_unknown_briefing_returns_404(
    briefings_client: tuple[
        AsyncClient,
        async_sessionmaker[AsyncSession],
        _FastTTSProvider,
    ],
) -> None:
    """Polling unknown briefing ID returns HTTP 404."""
    client, _, _ = briefings_client
    resp = await client.get(f"/v1/briefings/{uuid.uuid4()}")
    assert resp.status_code == 404


@pytest.mark.asyncio
async def test_background_worker_marks_briefing_failed_on_error(
    test_settings: Settings,
    async_engine: AsyncEngine,
) -> None:
    """If TTS fails inside background worker, status transitions cleanly to failed."""
    app = create_app(settings=test_settings)
    session_factory = async_sessionmaker(async_engine, expire_on_commit=False)
    app.state.session_factory = session_factory
    app.state.briefing_service = BriefingService(
        preference_repo=PreferenceRepository(),
        briefing_repo=BriefingRepository(),
        script_generator=LLMScriptGenerator(llm_client=None),
        tts_provider=_FailingTTSProvider(),
        storage_provider=InMemoryAudioStorageProvider(),
    )

    async def override_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db_session] = override_db

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
    ) as client:
        post_resp = await client.post("/v1/briefings", json={})
        assert post_resp.status_code == 202
        location = post_resp.json()["location"]

        poll_resp = await client.get(location)
        assert poll_resp.status_code == 200
        assert poll_resp.json()["status"] == "failed"

    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_post_briefings_loads_and_filters_db_articles_when_stories_omitted(
    briefings_client: tuple[
        AsyncClient,
        async_sessionmaker[AsyncSession],
        _FastTTSProvider,
    ],
) -> None:
    """Calling POST /v1/briefings without inline stories reads & filters DB."""
    from starlette.requests import Request as StarletteRequest

    from briefai.api.routes.briefings import get_briefing_service
    from briefai.models.entities import Article, Source

    client, session_factory, _ = briefings_client
    profile_id = str(uuid.uuid4())
    headers = {"X-Profile-Id": profile_id}

    now = datetime(2026, 11, 13, 6, 0, tzinfo=UTC)
    async with session_factory() as session, session.begin():
        src_pk = Source(
            name="Dawn News Test",
            feed_url="https://dawn-test.example.com/rss",
            category="tech",
            region="pk",
            trust_weight=0.9,
            rationale="Pakistan regional verified source.",
        )
        src_us = Source(
            name="Bloomberg Test",
            feed_url="https://bloomberg-test.example.com/rss",
            category="markets",
            region="us",
            trust_weight=0.9,
            rationale="US regional financial wire.",
        )
        session.add_all([src_pk, src_us])
        await session.flush()

        session.add_all(
            [
                Article(
                    source_id=src_pk.id,
                    title="Karachi Cloud Startup Raises Seed Round",
                    url="https://dawn-test.example.com/karachi-cloud",
                    published_at=now,
                    raw_content="Local cloud infrastructure growth in Pakistan.",
                    summary="Local cloud infrastructure growth in Pakistan.",
                    region="pk",
                ),
                Article(
                    source_id=src_us.id,
                    title="US Treasury Yields Edge Higher",
                    url="https://bloomberg-test.example.com/us-yields",
                    published_at=now,
                    raw_content="US bond market session overview.",
                    summary="US bond market session overview.",
                    region="us",
                ),
            ]
        )

    await client.put(
        "/v1/preferences",
        json={
            "language": "en",
            "voice": "en-US-AndrewMultilingualNeural",
            "country_code": "pk",
        },
        headers=headers,
    )

    resp = await client.post("/v1/briefings", json={}, headers=headers)
    assert resp.status_code == 202
    briefing = (await client.get(resp.json()["location"])).json()
    assert briefing["status"] == "ready"
    titles = [item["title"] for item in briefing["items"]]
    assert "Karachi Cloud Startup Raises Seed Round" in titles
    assert "US Treasury Yields Edge Higher" not in titles

    # Verify default get_briefing_service lazy construction
    fresh_app = create_app(
        settings=Settings(
            database_url="postgresql+asyncpg://u:p@localhost:5432/db",
            app_name="BriefAI",
            app_env="testing",
        )
    )
    scope = {
        "type": "http",
        "app": fresh_app,
        "method": "GET",
        "path": "/v1/briefings",
        "headers": [],
    }
    svc = get_briefing_service(StarletteRequest(scope))
    assert isinstance(svc, BriefingService)


@pytest.mark.asyncio
async def test_briefings_route_handlers_direct(
    briefings_client: tuple[
        AsyncClient,
        async_sessionmaker[AsyncSession],
        _FastTTSProvider,
    ],
) -> None:
    """Direct handler calls validate 202 response headers, body, and 404 lookup."""
    from fastapi import BackgroundTasks, HTTPException, Response
    from starlette.requests import Request as StarletteRequest

    from briefai.api.main import create_app
    from briefai.api.routes.briefings import (
        enqueue_briefing_generation,
        get_briefing_status,
    )
    from briefai.providers.script_generator import LLMScriptGenerator
    from briefai.repositories.briefing_repository import BriefingRepository
    from briefai.repositories.preference_repository import PreferenceRepository
    from briefai.services.briefing_service import (
        BriefingService,
        InMemoryAudioStorageProvider,
    )

    _, session_factory, _ = briefings_client
    app = create_app(
        settings=Settings(
            database_url="postgresql+asyncpg://u:p@localhost:5432/db",
            app_name="BriefAI",
            app_env="testing",
        )
    )
    app.state.session_factory = session_factory
    svc = BriefingService(
        preference_repo=PreferenceRepository(),
        briefing_repo=BriefingRepository(),
        script_generator=LLMScriptGenerator(llm_client=None),
        tts_provider=_FastTTSProvider(),
        storage_provider=InMemoryAudioStorageProvider(),
    )
    starlette_req = StarletteRequest(
        {
            "type": "http",
            "app": app,
            "method": "POST",
            "path": "/v1/briefings",
            "headers": [],
        }
    )
    bg = BackgroundTasks()
    resp = Response()
    profile_id = uuid.uuid4()

    async with session_factory() as session:
        accepted = await enqueue_briefing_generation(
            request=starlette_req,
            response=resp,
            background_tasks=bg,
            profile_id=profile_id,
            session=session,
            service=svc,
            payload=None,
        )
    assert accepted.status == "pending"
    assert resp.headers["Location"] == accepted.location
    assert len(bg.tasks) == 1

    await bg()

    async with session_factory() as session:
        fetched = await get_briefing_status(accepted.briefing_id, session=session)
        assert fetched.status == "ready"

        with pytest.raises(HTTPException) as exc_info:
            await get_briefing_status(uuid.uuid4(), session=session)
        assert exc_info.value.status_code == 404

