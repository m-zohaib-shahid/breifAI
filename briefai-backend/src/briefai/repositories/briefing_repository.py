"""Briefing repository managing database operations for daily audio briefings."""

import uuid
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from briefai.models.entities import AudioAsset, Briefing, BriefingItem
from briefai.schemas.briefing import (
    AudioAssetCreate,
    BriefingCreate,
    BriefingItemCreate,
)


class BriefingRepository:
    """Async repository providing CRUD operations for Briefing and items."""

    async def create(self, session: AsyncSession, data: BriefingCreate) -> Briefing:
        """Create a briefing, its chapter items, and any associated audio assets."""
        briefing = Briefing(
            profile_id=data.profile_id,
            title=data.title,
            summary=data.summary,
            duration_seconds=data.duration_seconds,
            scheduled_for=data.scheduled_for,
            status=data.status,
            language=data.language,
            voice=data.voice,
            idempotency_key=data.idempotency_key,
        )
        session.add(briefing)
        await session.flush()

        for item_in in data.items:
            session.add(
                BriefingItem(
                    briefing_id=briefing.id,
                    story_id=item_in.story_id,
                    order_index=item_in.order_index,
                    section=item_in.section,
                    title=item_in.title,
                    script_text=item_in.script_text,
                    duration_seconds=item_in.duration_seconds,
                    start_seconds=item_in.start_seconds,
                    end_seconds=item_in.end_seconds,
                )
            )

        for asset_in in data.audio_assets:
            session.add(
                AudioAsset(
                    briefing_id=briefing.id,
                    storage_path=asset_in.storage_path,
                    content_type=asset_in.content_type,
                    file_size_bytes=asset_in.file_size_bytes,
                    duration_seconds=asset_in.duration_seconds,
                    language=asset_in.language,
                    voice=asset_in.voice,
                    idempotency_key=asset_in.idempotency_key,
                )
            )

        await session.flush()
        loaded = await self.get_by_id(session, briefing.id)
        if loaded is None:
            raise RuntimeError("Failed to reload created briefing")
        return loaded

    async def create_pending(
        self,
        session: AsyncSession,
        *,
        profile_id: uuid.UUID,
        scheduled_for: datetime,
        language: str,
        voice: str,
        idempotency_key: str,
    ) -> Briefing:
        """Create a pending briefing placeholder returned immediately with HTTP 202."""
        return await self.create(
            session,
            BriefingCreate(
                profile_id=profile_id,
                title="Generating Morning Briefing",
                summary="Your personalized briefing is being prepared.",
                duration_seconds=0,
                scheduled_for=scheduled_for,
                status="pending",
                language=language,
                voice=voice,
                idempotency_key=idempotency_key,
            ),
        )

    async def complete_generation(
        self,
        session: AsyncSession,
        briefing: Briefing,
        *,
        title: str,
        summary: str,
        duration_seconds: int,
        language: str,
        voice: str,
        items: list[BriefingItemCreate],
        audio_assets: list[AudioAssetCreate],
    ) -> Briefing:
        """Transition a pending briefing to ready and persist chapters and audio."""
        briefing.title = title
        briefing.summary = summary
        briefing.duration_seconds = duration_seconds
        briefing.language = language
        briefing.voice = voice
        briefing.status = "ready"

        await session.execute(
            delete(BriefingItem).where(BriefingItem.briefing_id == briefing.id)
        )
        await session.execute(
            delete(AudioAsset).where(AudioAsset.briefing_id == briefing.id)
        )
        await session.flush()

        for item_in in items:
            session.add(
                BriefingItem(
                    briefing_id=briefing.id,
                    story_id=item_in.story_id,
                    order_index=item_in.order_index,
                    section=item_in.section,
                    title=item_in.title,
                    script_text=item_in.script_text,
                    duration_seconds=item_in.duration_seconds,
                    start_seconds=item_in.start_seconds,
                    end_seconds=item_in.end_seconds,
                )
            )

        for asset_in in audio_assets:
            session.add(
                AudioAsset(
                    briefing_id=briefing.id,
                    storage_path=asset_in.storage_path,
                    content_type=asset_in.content_type,
                    file_size_bytes=asset_in.file_size_bytes,
                    duration_seconds=asset_in.duration_seconds,
                    language=asset_in.language,
                    voice=asset_in.voice,
                    idempotency_key=asset_in.idempotency_key,
                )
            )

        await session.flush()
        loaded = await self.get_by_id(session, briefing.id)
        if loaded is None:
            raise RuntimeError("Failed to reload completed briefing")
        return loaded

    async def get_by_id(
        self,
        session: AsyncSession,
        briefing_id: uuid.UUID,
    ) -> Briefing | None:
        """Fetch a single briefing with its chapter items and audio assets."""
        stmt = (
            select(Briefing)
            .where(Briefing.id == briefing_id)
            .options(
                selectinload(Briefing.items),
                selectinload(Briefing.audio_assets),
            )
        )
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_idempotency_key(
        self,
        session: AsyncSession,
        idempotency_key: str,
    ) -> Briefing | None:
        """Fetch an existing briefing matching an idempotency cache key."""
        stmt = (
            select(Briefing)
            .where(Briefing.idempotency_key == idempotency_key)
            .options(
                selectinload(Briefing.items),
                selectinload(Briefing.audio_assets),
            )
        )
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_for_profile(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
        limit: int = 20,
    ) -> list[Briefing]:
        """List briefings for a given user profile ordered newest first."""
        stmt = (
            select(Briefing)
            .where(Briefing.profile_id == profile_id)
            .options(selectinload(Briefing.items))
            .order_by(Briefing.scheduled_for.desc())
            .limit(limit)
        )
        result = await session.execute(stmt)
        return list(result.scalars().all())

    async def update_status(
        self,
        session: AsyncSession,
        briefing: Briefing,
        status: str,
    ) -> Briefing:
        """Update status of a briefing (e.g. pending -> ready -> failed)."""
        briefing.status = status
        await session.flush()
        await session.refresh(briefing)
        return briefing

    async def delete(self, session: AsyncSession, briefing: Briefing) -> None:
        """Delete a briefing and cascade delete its items and audio assets."""
        await session.delete(briefing)
        await session.flush()
