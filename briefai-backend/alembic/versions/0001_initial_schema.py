"""Initial schema with 10 ERD tables, UUID primary keys, and explicit indexes.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-11-03 07:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op
from briefai.models.entities import GUID

# revision identifiers, used by Alembic.
revision: str = "0001_initial_schema"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. profile table
    op.create_table(
        "profile",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("full_name", sa.String(255), nullable=True),
        sa.Column("timezone", sa.String(64), nullable=False, server_default="UTC"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("email", name="uq_profile_email"),
    )
    op.create_index("idx_profile_email", "profile", ["email"])

    # 2. preference table
    op.create_table(
        "preference",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("profile_id", GUID(), sa.ForeignKey("profile.id", ondelete="CASCADE"), nullable=False),
        sa.Column("wake_time", sa.String(8), nullable=False, server_default="06:30"),
        sa.Column("target_duration_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("voice_id", sa.String(64), nullable=False, server_default="en-US-ChristopherNeural"),
        sa.Column("playback_speed", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("topics_csv", sa.String(255), nullable=False, server_default="weather,tech,world,calendar,markets"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("profile_id", name="uq_preference_profile_id"),
    )
    op.create_index("idx_preference_profile_id", "preference", ["profile_id"])

    # 3. source table
    op.create_table(
        "source",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("name", sa.String(128), nullable=False),
        sa.Column("feed_url", sa.String(512), nullable=False),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("trust_weight", sa.Float(), nullable=False),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("name", name="uq_source_name"),
        sa.UniqueConstraint("feed_url", name="uq_source_feed_url"),
    )
    op.create_index("idx_source_name", "source", ["name"])
    op.create_index("idx_source_feed_url", "source", ["feed_url"])
    op.create_index("idx_source_category", "source", ["category"])

    # 4. story table
    op.create_table(
        "story",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("headline", sa.String(512), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("category", sa.String(64), nullable=False),
        sa.Column("first_seen_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("idx_story_category", "story", ["category"])
    op.create_index("idx_story_first_seen_at", "story", ["first_seen_at"])

    # 5. article table
    op.create_table(
        "article",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("source_id", GUID(), sa.ForeignKey("source.id", ondelete="CASCADE"), nullable=False),
        sa.Column("story_id", GUID(), sa.ForeignKey("story.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(512), nullable=False),
        sa.Column("url", sa.String(1024), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("raw_content", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("url", name="uq_article_url"),
    )
    op.create_index("idx_article_url", "article", ["url"])
    op.create_index("idx_article_source_id", "article", ["source_id"])
    op.create_index("idx_article_story_id", "article", ["story_id"])
    op.create_index("idx_article_published_at", "article", ["published_at"])

    # 6. credibility_score table
    op.create_table(
        "credibility_score",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("story_id", GUID(), sa.ForeignKey("story.id", ondelete="CASCADE"), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("corroboration_count", sa.Integer(), nullable=False),
        sa.Column("diversity_score", sa.Float(), nullable=False),
        sa.Column("methodology", sa.String(128), nullable=False),
        sa.Column("calculated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("idx_credibility_story_id", "credibility_score", ["story_id"])
    op.create_index("idx_credibility_calculated_at", "credibility_score", ["calculated_at"])

    # 7. briefing table
    op.create_table(
        "briefing",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("profile_id", GUID(), sa.ForeignKey("profile.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("idx_briefing_profile_id", "briefing", ["profile_id"])
    op.create_index("idx_briefing_scheduled_for", "briefing", ["scheduled_for"])
    op.create_index("idx_briefing_status", "briefing", ["status"])

    # 8. briefing_item table
    op.create_table(
        "briefing_item",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("briefing_id", GUID(), sa.ForeignKey("briefing.id", ondelete="CASCADE"), nullable=False),
        sa.Column("story_id", GUID(), sa.ForeignKey("story.id", ondelete="SET NULL"), nullable=True),
        sa.Column("order_index", sa.Integer(), nullable=False),
        sa.Column("section", sa.String(64), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("script_text", sa.Text(), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("start_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("end_seconds", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("idx_briefing_item_briefing_id", "briefing_item", ["briefing_id"])
    op.create_index("idx_briefing_item_story_id", "briefing_item", ["story_id"])

    # 9. audio_asset table
    op.create_table(
        "audio_asset",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("briefing_id", GUID(), sa.ForeignKey("briefing.id", ondelete="CASCADE"), nullable=False),
        sa.Column("storage_path", sa.String(1024), nullable=False),
        sa.Column("content_type", sa.String(64), nullable=False, server_default="audio/mpeg"),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("storage_path", name="uq_audio_asset_storage_path"),
    )
    op.create_index("idx_audio_asset_briefing_id", "audio_asset", ["briefing_id"])
    op.create_index("idx_audio_asset_storage_path", "audio_asset", ["storage_path"])

    # 10. listen_event table
    op.create_table(
        "listen_event",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("briefing_id", GUID(), sa.ForeignKey("briefing.id", ondelete="CASCADE"), nullable=False),
        sa.Column("profile_id", GUID(), sa.ForeignKey("profile.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(32), nullable=False),
        sa.Column("playback_position_seconds", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("idx_listen_event_briefing_id", "listen_event", ["briefing_id"])
    op.create_index("idx_listen_event_profile_id", "listen_event", ["profile_id"])
    op.create_index("idx_listen_event_occurred_at", "listen_event", ["occurred_at"])


def downgrade() -> None:
    # Drop in reverse dependency order
    op.drop_table("listen_event")
    op.drop_table("audio_asset")
    op.drop_table("briefing_item")
    op.drop_table("briefing")
    op.drop_table("credibility_score")
    op.drop_table("article")
    op.drop_table("story")
    op.drop_table("source")
    op.drop_table("preference")
    op.drop_table("profile")
