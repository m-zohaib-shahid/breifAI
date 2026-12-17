"""Pydantic v2 validation schemas for Briefing entities and async API payloads."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from briefai.schemas.preferences import SupportedLanguage, SupportedRegion


class BriefingItemBase(BaseModel):
    """Shared properties for briefing items/chapters."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    order_index: int = Field(..., ge=0)
    section: str = Field(..., min_length=2, max_length=64)
    title: str = Field(..., min_length=2, max_length=255)
    script_text: str = Field(..., min_length=1)
    duration_seconds: int = Field(default=0, ge=0)
    start_seconds: int = Field(default=0, ge=0)
    end_seconds: int = Field(default=0, ge=0)
    story_id: uuid.UUID | None = None


class BriefingItemCreate(BriefingItemBase):
    """Payload schema for creating a briefing item."""


class BriefingItemRead(BriefingItemBase):
    """Response schema for a persisted briefing item."""

    id: uuid.UUID
    briefing_id: uuid.UUID


class BriefingBase(BaseModel):
    """Shared properties for daily audio briefings."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    profile_id: uuid.UUID
    title: str = Field(..., min_length=3, max_length=255)
    summary: str = Field(..., min_length=5)
    duration_seconds: int = Field(default=0, ge=0)
    scheduled_for: datetime
    status: str = Field(default="pending", max_length=32)
    language: str = Field(default="en", min_length=2, max_length=16)
    voice: str = Field(
        default="en-US-AndrewMultilingualNeural",
        min_length=5,
        max_length=64,
    )
    idempotency_key: str | None = Field(default=None, max_length=128)


class AudioAssetCreate(BaseModel):
    """Payload schema for creating an audio asset record."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    storage_path: str = Field(..., min_length=1, max_length=1024)
    content_type: str = Field(default="audio/mpeg", max_length=64)
    file_size_bytes: int = Field(default=0, ge=0)
    duration_seconds: int = Field(default=0, ge=0)
    language: str = Field(default="en", min_length=2, max_length=16)
    voice: str = Field(
        default="en-US-AndrewMultilingualNeural",
        min_length=5,
        max_length=64,
    )
    idempotency_key: str | None = Field(default=None, max_length=128)


class AudioAssetRead(AudioAssetCreate):
    """Response schema for a persisted audio asset."""

    id: uuid.UUID
    briefing_id: uuid.UUID
    created_at: datetime


class BriefingCreate(BriefingBase):
    """Payload schema for creating a new daily briefing."""

    items: list[BriefingItemCreate] = Field(default_factory=list)
    audio_assets: list[AudioAssetCreate] = Field(default_factory=list)


class BriefingRead(BriefingBase):
    """Response schema for a persisted briefing with items and audio assets."""

    id: uuid.UUID
    created_at: datetime
    items: list[BriefingItemRead] = Field(default_factory=list)
    audio_assets: list[AudioAssetRead] = Field(default_factory=list)


class StoryCandidateInput(BaseModel):
    """Candidate article/story supplied to POST /v1/briefings for P4 filtering."""

    model_config = ConfigDict(frozen=True)

    story_id: uuid.UUID | None = None
    source_id: uuid.UUID | None = None
    section: str = Field(default="general", min_length=2, max_length=64)
    title: str = Field(..., min_length=1, max_length=512)
    summary: str = Field(..., min_length=1)
    url: str = Field(default="https://briefai.local/story", min_length=1)
    source_name: str | None = Field(default=None, max_length=128)
    region: str = Field(default="global", min_length=2, max_length=16)
    published_at: datetime | None = None
    trust_weight: float = Field(default=0.85, ge=0.0, le=1.0)


class BriefingGenerateRequest(BaseModel):
    """Validated request body for queuing asynchronous briefing generation."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    scheduled_for: datetime | None = None
    user_name: str = Field(default="Listener", min_length=1, max_length=128)
    stories: list[StoryCandidateInput] = Field(default_factory=list)
    limit: int = Field(default=5, ge=1, le=20)


class BriefingAcceptedResponse(BaseModel):
    """HTTP 202 Accepted payload returned immediately by POST /v1/briefings."""

    model_config = ConfigDict(frozen=True)

    briefing_id: uuid.UUID
    status: str
    idempotency_key: str
    location: str
    language: SupportedLanguage
    voice: str
    country_code: SupportedRegion
