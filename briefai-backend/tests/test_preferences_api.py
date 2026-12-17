"""Unit tests verifying /v1/preferences GET/PUT endpoints and database persistence."""

import uuid
from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from briefai.api.main import create_app
from briefai.core.config import Settings
from briefai.core.database import get_db_session
from briefai.models.entities import Profile


@pytest.fixture
async def prefs_client(
    test_settings: Settings,
    async_engine: AsyncEngine,
) -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    """Create FastAPI test client with get_db_session bound to in-memory SQLite."""
    app = create_app(settings=test_settings)
    session_factory = async_sessionmaker(async_engine, expire_on_commit=False)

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
        yield client, session_factory

    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_get_preferences_provisions_defaults_with_request_id(
    prefs_client: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    """GET /v1/preferences provisions defaults and returns x-request-id."""
    client, _ = prefs_client
    profile_id = str(uuid.uuid4())

    response = await client.get(
        "/v1/preferences",
        headers={"X-Profile-Id": profile_id},
    )
    assert response.status_code == 200
    assert "x-request-id" in response.headers

    data = response.json()
    assert data["profile_id"] == profile_id
    assert data["language"] == "en"
    assert data["voice"] == "en-US-AndrewMultilingualNeural"
    assert data["wake_time"] == "06:30"


@pytest.mark.asyncio
async def test_put_and_get_preferences_saves_urdu_language_and_voice(
    prefs_client: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    """PUT /v1/preferences saves language and voice on both Preference and Profile."""
    client, session_factory = prefs_client
    profile_uuid = uuid.uuid4()
    headers = {"X-Profile-Id": str(profile_uuid)}

    payload = {
        "language": "ur",
        "voice": "ur-PK-AsadNeural",
        "country_code": "pk",
        "wake_time": "07:15",
        "target_duration_seconds": 420,
        "playback_speed": 1.15,
        "topics_csv": "weather,tech,world",
    }
    put_resp = await client.put("/v1/preferences", json=payload, headers=headers)
    assert put_resp.status_code == 200
    assert "x-request-id" in put_resp.headers

    saved = put_resp.json()
    assert saved["language"] == "ur"
    assert saved["voice"] == "ur-PK-AsadNeural"
    assert saved["country_code"] == "pk"
    assert saved["wake_time"] == "07:15"
    assert saved["target_duration_seconds"] == 420
    assert saved["playback_speed"] == 1.15

    # Retrieve via GET /v1/preferences
    get_resp = await client.get("/v1/preferences", headers=headers)
    assert get_resp.status_code == 200
    fetched = get_resp.json()
    assert fetched["language"] == "ur"
    assert fetched["voice"] == "ur-PK-AsadNeural"
    assert fetched["country_code"] == "pk"

    # Verify Profile table was also updated in sync
    async with session_factory() as session:
        stmt = select(Profile).where(Profile.id == profile_uuid)
        profile = (await session.execute(stmt)).scalar_one()
        assert profile.language == "ur"
        assert profile.voice == "ur-PK-AsadNeural"
        assert profile.country_code == "pk"


@pytest.mark.asyncio
async def test_put_preferences_rejects_mismatched_voice_and_language(
    prefs_client: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    """PUT /v1/preferences must return 422 when voice does not match language."""
    client, _ = prefs_client

    bad_payload = {
        "language": "ur",
        "voice": "en-US-AndrewNeural",
    }
    resp = await client.put("/v1/preferences", json=bad_payload)
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_put_preferences_rejects_unsupported_language(
    prefs_client: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    """PUT /v1/preferences must reject unsupported language codes with 422."""
    client, _ = prefs_client

    bad_payload = {
        "language": "fr",
        "voice": "en-US-AndrewNeural",
    }
    resp = await client.put("/v1/preferences", json=bad_payload)
    assert resp.status_code == 422


@pytest.mark.asyncio
async def test_list_supported_voices_catalog_and_preview_audio(
    prefs_client: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    """GET /v1/preferences/voices + /preview serve cached static voice MP3 demos."""
    client, _ = prefs_client

    resp = await client.get("/v1/preferences/voices")
    assert resp.status_code == 200
    body = resp.json()
    assert body["languages"] == {"en": "English", "ur": "Urdu"}
    assert body["regions"] == {
        "global": "Global",
        "us": "United States",
        "pk": "Pakistan",
    }
    voice_ids = {item["voice_id"] for item in body["voices"]}
    assert "en-US-AndrewMultilingualNeural" in voice_ids
    assert "en-US-AvaMultilingualNeural" in voice_ids
    assert "en-US-BrianMultilingualNeural" in voice_ids
    assert "en-US-EmmaMultilingualNeural" in voice_ids
    assert "ur-PK-AsadNeural" in voice_ids
    assert "ur-PK-UzmaNeural" in voice_ids

    # Stream preview clip for Multilingual EN & Urdu voices + verify caching headers
    en_preview = await client.get(
        "/v1/preferences/voices/en-US-AndrewMultilingualNeural/preview"
    )
    assert en_preview.status_code == 200
    assert en_preview.headers["content-type"] == "audio/mpeg"
    assert len(en_preview.content) > 1000

    # Legacy alias seamlessly resolves to upgraded Multilingual asset
    legacy_put = await client.put(
        "/v1/preferences",
        json={"language": "en", "voice": "en-US-AndrewNeural"},
    )
    assert legacy_put.status_code == 200
    assert legacy_put.json()["voice"] == "en-US-AndrewMultilingualNeural"

    preview_url = "/v1/preferences/voices/ur-PK-AsadNeural/preview"
    audio_resp = await client.get(preview_url)
    assert audio_resp.status_code == 200
    assert audio_resp.headers["content-type"] == "audio/mpeg"
    assert "max-age=86400" in audio_resp.headers["cache-control"]
    etag = audio_resp.headers["etag"]
    assert len(audio_resp.content) > 1000

    cached_resp = await client.get(preview_url, headers={"If-None-Match": etag})
    assert cached_resp.status_code == 304

    unknown_resp = await client.get("/v1/preferences/voices/unknown-Voice/preview")
    assert unknown_resp.status_code == 404
