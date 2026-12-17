"""API router for language, neural voice demos, and region (/v1/preferences)."""

import hashlib
import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.core.database import get_current_profile_id, get_db_session
from briefai.core.logging import get_logger
from briefai.repositories.preference_repository import PreferenceRepository
from briefai.schemas.preferences import (
    LANGUAGE_LABELS,
    REGION_LABELS,
    VOICE_CATALOG,
    VOICES_BY_ID,
    PreferenceCatalogResponse,
    PreferenceRead,
    PreferenceUpdate,
    normalize_voice_id,
)

logger = get_logger("briefai.api.preferences")

router = APIRouter(prefix="/v1/preferences", tags=["preferences"])

_preference_repo = PreferenceRepository()
_VOICE_DEMOS_DIR = (
    Path(__file__).resolve().parent.parent.parent / "assets" / "voice_demos"
)


@router.get(
    "",
    response_model=PreferenceRead,
    summary="Get user language, voice, and region preferences",
    description="Retrieve saved language, neural voice, country filter, and schedule.",
)
async def get_preferences(
    profile_id: Annotated[uuid.UUID, Depends(get_current_profile_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> PreferenceRead:
    """Return user's saved preferences, provisioning defaults if first visit."""
    pref = await _preference_repo.get_or_create_default(session, profile_id)
    logger.info(
        "preferences_retrieved",
        profile_id=str(profile_id),
        language=pref.language,
        voice=pref.voice,
        country_code=pref.country_code,
    )
    return PreferenceRead.model_validate(pref)


@router.put(
    "",
    response_model=PreferenceRead,
    summary="Update user language, voice, and region preferences",
    description="Persist user choices for language, neural voice, and region.",
)
async def update_preferences(
    payload: PreferenceUpdate,
    profile_id: Annotated[uuid.UUID, Depends(get_current_profile_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> PreferenceRead:
    """Validate and update language, neural voice, region, and briefing settings."""
    pref = await _preference_repo.upsert(session, profile_id, payload)
    logger.info(
        "preferences_updated",
        profile_id=str(profile_id),
        language=pref.language,
        voice=pref.voice,
        country_code=pref.country_code,
    )
    return PreferenceRead.model_validate(pref)


@router.get(
    "/voices",
    response_model=PreferenceCatalogResponse,
    summary="List supported briefing languages, regions, and neural voices",
    description="Return free Edge-TTS voices, supported languages, and regions.",
)
async def list_supported_voices() -> PreferenceCatalogResponse:
    """Return all supported languages, country filters, and Edge-TTS voice personas."""
    return PreferenceCatalogResponse(
        languages=dict(LANGUAGE_LABELS),
        regions=dict(REGION_LABELS),
        voices=list(VOICE_CATALOG),
    )


@router.get(
    "/voices/{voice_id}/preview",
    summary="Stream pre-rendered static MP3 demo for a neural voice",
    description="Returns cacheable audio/mpeg sample for the requested voice ID.",
)
async def preview_voice_demo(voice_id: str, request: Request) -> Response:
    """Serve pre-rendered static MP3 preview audio with ETag and Cache-Control."""
    canonical_id = normalize_voice_id(voice_id)
    if canonical_id not in VOICES_BY_ID:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Voice demo not found for unknown voice_id '{voice_id}'.",
        )

    asset_path = _VOICE_DEMOS_DIR / f"{canonical_id}.mp3"
    if not asset_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Static voice demo asset missing for '{canonical_id}'.",
        )

    audio_bytes = asset_path.read_bytes()
    etag = f'"{hashlib.sha256(audio_bytes).hexdigest()[:16]}"'
    cache_headers = {
        "ETag": etag,
        "Cache-Control": "public, max-age=86400",
        "Content-Disposition": f'inline; filename="{voice_id}.mp3"',
    }

    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=cache_headers)

    return Response(
        content=audio_bytes,
        media_type="audio/mpeg",
        headers=cache_headers,
    )
