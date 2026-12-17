"""SQLAlchemy 2.0 typed models for BriefAI Section 5 ERD."""

import uuid
from datetime import datetime
from typing import cast

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine.interfaces import Dialect
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator, TypeEngine

from briefai.models.base import Base


class GUID(TypeDecorator[uuid.UUID]):
    """Platform-independent GUID/UUID type.

    Uses PostgreSQL's native UUID type when on Postgres,
    otherwise uses String(36) on SQLite.
    """

    impl = String(36)
    cache_ok = True

    def load_dialect_impl(self, dialect: Dialect) -> TypeEngine[object]:
        if dialect.name == "postgresql":
            pg_uuid = dialect.type_descriptor(PG_UUID(as_uuid=True))
            return cast(TypeEngine[object], pg_uuid)
        str_type = dialect.type_descriptor(String(36))
        return cast(TypeEngine[object], str_type)

    def process_bind_param(self, value: object, dialect: Dialect) -> object:
        if value is None:
            return None
        if isinstance(value, uuid.UUID):
            return str(value) if dialect.name != "postgresql" else value
        return str(uuid.UUID(str(value)))

    def process_result_value(self, value: object, dialect: Dialect) -> uuid.UUID | None:
        del dialect
        if value is None:
            return None
        if isinstance(value, uuid.UUID):
            return value
        return uuid.UUID(str(value))


class Profile(Base):
    """User profile record mapped to Supabase auth user."""

    __tablename__ = "profile"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False, default="UTC")
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    voice: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="en-US-AndrewMultilingualNeural",
    )
    country_code: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="global",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    preference: Mapped["Preference | None"] = relationship(
        "Preference",
        back_populates="profile",
        cascade="all, delete-orphan",
        uselist=False,
    )
    briefings: Mapped[list["Briefing"]] = relationship(
        "Briefing",
        back_populates="profile",
        cascade="all, delete-orphan",
    )
    listen_events: Mapped[list["ListenEvent"]] = relationship(
        "ListenEvent",
        back_populates="profile",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        UniqueConstraint("email", name="uq_profile_email"),
        Index("idx_profile_email", "email"),
    )


class Preference(Base):
    """User preferences for daily audio briefing generation and playback."""

    __tablename__ = "preference"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("profile.id", ondelete="CASCADE"),
        nullable=False,
    )
    wake_time: Mapped[str] = mapped_column(String(8), nullable=False, default="06:30")
    target_duration_seconds: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=300,
    )
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    voice: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="en-US-AndrewMultilingualNeural",
    )
    voice_id: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="en-US-AndrewMultilingualNeural",
    )
    country_code: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="global",
    )
    playback_speed: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    topics_csv: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="weather,tech,world,calendar,markets",
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationship
    profile: Mapped[Profile] = relationship("Profile", back_populates="preference")

    __table_args__ = (
        UniqueConstraint("profile_id", name="uq_preference_profile_id"),
        Index("idx_preference_profile_id", "profile_id"),
    )


class Source(Base):
    """News / content source with editorial trust weight and rationale."""

    __tablename__ = "source"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    feed_url: Mapped[str] = mapped_column(String(512), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    region: Mapped[str] = mapped_column(String(16), nullable=False, default="global")
    trust_weight: Mapped[float] = mapped_column(Float, nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    articles: Mapped[list["Article"]] = relationship(
        "Article",
        back_populates="source",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        UniqueConstraint("name", name="uq_source_name"),
        UniqueConstraint("feed_url", name="uq_source_feed_url"),
        Index("idx_source_name", "name"),
        Index("idx_source_feed_url", "feed_url"),
        Index("idx_source_category", "category"),
        Index("idx_source_region", "region"),
    )


class Story(Base):
    """Aggregated news story clustering multiple corroborating articles."""

    __tablename__ = "story"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    headline: Mapped[str] = mapped_column(String(512), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    region: Mapped[str] = mapped_column(String(16), nullable=False, default="global")
    first_seen_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    last_updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    # Relationships
    articles: Mapped[list["Article"]] = relationship(
        "Article",
        back_populates="story",
    )
    credibility_scores: Mapped[list["CredibilityScore"]] = relationship(
        "CredibilityScore",
        back_populates="story",
        cascade="all, delete-orphan",
    )
    briefing_items: Mapped[list["BriefingItem"]] = relationship(
        "BriefingItem",
        back_populates="story",
    )

    __table_args__ = (
        Index("idx_story_category", "category"),
        Index("idx_story_first_seen_at", "first_seen_at"),
    )


class Article(Base):
    """Individual article ingested from a verified source feed."""

    __tablename__ = "article"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    source_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("source.id", ondelete="CASCADE"),
        nullable=False,
    )
    story_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(),
        ForeignKey("story.id", ondelete="SET NULL"),
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    url: Mapped[str] = mapped_column(String(1024), nullable=False)
    published_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    raw_content: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    region: Mapped[str] = mapped_column(String(16), nullable=False, default="global")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    # Relationships
    source: Mapped[Source] = relationship("Source", back_populates="articles")
    story: Mapped[Story | None] = relationship("Story", back_populates="articles")

    __table_args__ = (
        UniqueConstraint("url", name="uq_article_url"),
        Index("idx_article_url", "url"),
        Index("idx_article_source_id", "source_id"),
        Index("idx_article_story_id", "story_id"),
        Index("idx_article_published_at", "published_at"),
    )


class CredibilityScore(Base):
    """Calculated corroboration and editorial credibility score for a story."""

    __tablename__ = "credibility_score"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    story_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("story.id", ondelete="CASCADE"),
        nullable=False,
    )
    score: Mapped[float] = mapped_column(Float, nullable=False)
    corroboration_count: Mapped[int] = mapped_column(Integer, nullable=False)
    diversity_score: Mapped[float] = mapped_column(Float, nullable=False)
    methodology: Mapped[str] = mapped_column(String(128), nullable=False)
    calculated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    # Relationship
    story: Mapped[Story] = relationship("Story", back_populates="credibility_scores")

    __table_args__ = (
        Index("idx_credibility_story_id", "story_id"),
        Index("idx_credibility_calculated_at", "calculated_at"),
    )


class Briefing(Base):
    """Generated daily morning audio briefing for a user."""

    __tablename__ = "briefing"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("profile.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    scheduled_for: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="pending",
    )
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    voice: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="en-US-AndrewMultilingualNeural",
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    # Relationships
    profile: Mapped[Profile] = relationship("Profile", back_populates="briefings")
    items: Mapped[list["BriefingItem"]] = relationship(
        "BriefingItem",
        back_populates="briefing",
        cascade="all, delete-orphan",
        order_by="BriefingItem.order_index",
    )
    audio_assets: Mapped[list["AudioAsset"]] = relationship(
        "AudioAsset",
        back_populates="briefing",
        cascade="all, delete-orphan",
    )
    listen_events: Mapped[list["ListenEvent"]] = relationship(
        "ListenEvent",
        back_populates="briefing",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        UniqueConstraint("idempotency_key", name="uq_briefing_idempotency_key"),
        Index("idx_briefing_profile_id", "profile_id"),
        Index("idx_briefing_scheduled_for", "scheduled_for"),
        Index("idx_briefing_status", "status"),
        Index("idx_briefing_idempotency_key", "idempotency_key"),
    )


class BriefingItem(Base):
    """Section / chapter of an audio briefing with duration and script text."""

    __tablename__ = "briefing_item"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    briefing_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("briefing.id", ondelete="CASCADE"),
        nullable=False,
    )
    story_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(),
        ForeignKey("story.id", ondelete="SET NULL"),
        nullable=True,
    )
    order_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    script_text: Mapped[str] = mapped_column(Text, nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    start_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    end_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    # Relationships
    briefing: Mapped[Briefing] = relationship("Briefing", back_populates="items")
    story: Mapped[Story | None] = relationship("Story", back_populates="briefing_items")

    __table_args__ = (
        Index("idx_briefing_item_briefing_id", "briefing_id"),
        Index("idx_briefing_item_story_id", "story_id"),
    )


class AudioAsset(Base):
    """Audio file asset stored in Supabase Storage with metadata."""

    __tablename__ = "audio_asset"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    briefing_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("briefing.id", ondelete="CASCADE"),
        nullable=False,
    )
    storage_path: Mapped[str] = mapped_column(String(1024), nullable=False)
    content_type: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="audio/mpeg",
    )
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    language: Mapped[str] = mapped_column(String(16), nullable=False, default="en")
    voice: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        default="en-US-AndrewMultilingualNeural",
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    # Relationship
    briefing: Mapped[Briefing] = relationship("Briefing", back_populates="audio_assets")

    __table_args__ = (
        UniqueConstraint("storage_path", name="uq_audio_asset_storage_path"),
        Index("idx_audio_asset_briefing_id", "briefing_id"),
        Index("idx_audio_asset_storage_path", "storage_path"),
        Index("idx_audio_asset_idempotency_key", "idempotency_key"),
    )


class ListenEvent(Base):
    """Telemetry playback and chapter interaction event for a briefing."""

    __tablename__ = "listen_event"

    id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        primary_key=True,
        default=uuid.uuid4,
    )
    briefing_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("briefing.id", ondelete="CASCADE"),
        nullable=False,
    )
    profile_id: Mapped[uuid.UUID] = mapped_column(
        GUID(),
        ForeignKey("profile.id", ondelete="CASCADE"),
        nullable=False,
    )
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    playback_position_seconds: Mapped[float] = mapped_column(
        Float,
        nullable=False,
        default=0.0,
    )
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    # Relationships
    briefing: Mapped[Briefing] = relationship(
        "Briefing",
        back_populates="listen_events",
    )
    profile: Mapped[Profile] = relationship(
        "Profile",
        back_populates="listen_events",
    )

    __table_args__ = (
        Index("idx_listen_event_briefing_id", "briefing_id"),
        Index("idx_listen_event_profile_id", "profile_id"),
        Index("idx_listen_event_occurred_at", "occurred_at"),
    )
