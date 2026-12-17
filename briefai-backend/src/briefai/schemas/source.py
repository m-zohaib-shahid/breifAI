"""Pydantic v2 validation schemas for Source entities."""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SourceBase(BaseModel):
    """Shared properties for news/content sources."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    name: str = Field(..., min_length=2, max_length=128)
    feed_url: str = Field(..., max_length=512)
    category: str = Field(..., min_length=2, max_length=64)
    region: str = Field(default="global", min_length=2, max_length=16)
    trust_weight: float = Field(..., ge=0.0, le=1.0)
    rationale: str = Field(..., min_length=10)
    is_active: bool = Field(default=True)


class SourceCreate(SourceBase):
    """Payload schema for creating a new source."""

    pass


class SourceUpdate(BaseModel):
    """Payload schema for updating a source."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    name: str | None = Field(default=None, min_length=2, max_length=128)
    feed_url: str | None = Field(default=None, max_length=512)
    category: str | None = Field(default=None, min_length=2, max_length=64)
    region: str | None = Field(default=None, min_length=2, max_length=16)
    trust_weight: float | None = Field(default=None, ge=0.0, le=1.0)
    rationale: str | None = Field(default=None, min_length=10)
    is_active: bool | None = Field(default=None)


class SourceRead(SourceBase):
    """Response schema for a persisted source."""

    id: uuid.UUID
    created_at: datetime
    updated_at: datetime
