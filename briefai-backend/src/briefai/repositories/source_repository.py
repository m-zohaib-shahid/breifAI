"""Source repository managing database operations for content sources."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.models.entities import Source
from briefai.schemas.source import SourceCreate, SourceUpdate


class SourceRepository:
    """Async repository providing CRUD operations for Source entities."""

    async def create(self, session: AsyncSession, data: SourceCreate) -> Source:
        """Create and persist a new Source record."""
        source = Source(
            name=data.name,
            feed_url=data.feed_url,
            category=data.category,
            region=data.region,
            trust_weight=data.trust_weight,
            rationale=data.rationale,
            is_active=data.is_active,
        )
        session.add(source)
        await session.flush()
        await session.refresh(source)
        return source

    async def get_by_id(
        self,
        session: AsyncSession,
        source_id: uuid.UUID,
    ) -> Source | None:
        """Fetch a single source by UUID."""
        stmt = select(Source).where(Source.id == source_id)
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_name(
        self,
        session: AsyncSession,
        name: str,
    ) -> Source | None:
        """Fetch a single source by exact name."""
        stmt = select(Source).where(Source.name == name)
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def list_active(
        self,
        session: AsyncSession,
        limit: int = 50,
    ) -> list[Source]:
        """List active verified news sources ordered by trust weight."""
        stmt = (
            select(Source)
            .where(Source.is_active.is_(True))
            .order_by(Source.trust_weight.desc())
            .limit(limit)
        )
        result = await session.execute(stmt)
        return list(result.scalars().all())

    async def list_active_for_region(
        self,
        session: AsyncSession,
        region: str,
        limit: int = 50,
    ) -> list[Source]:
        """List active sources matching the requested region plus global feeds."""
        normalized = region.strip().lower()
        if not normalized or normalized == "global":
            return await self.list_active(session, limit=limit)

        stmt = (
            select(Source)
            .where(
                Source.is_active.is_(True),
                Source.region.in_([normalized, "global"]),
            )
            .order_by(Source.trust_weight.desc())
            .limit(limit)
        )
        result = await session.execute(stmt)
        return list(result.scalars().all())

    async def update(
        self,
        session: AsyncSession,
        source: Source,
        data: SourceUpdate,
    ) -> Source:
        """Update existing source fields."""
        if data.name is not None:
            source.name = data.name
        if data.feed_url is not None:
            source.feed_url = data.feed_url
        if data.category is not None:
            source.category = data.category
        if data.region is not None:
            source.region = data.region
        if data.trust_weight is not None:
            source.trust_weight = data.trust_weight
        if data.rationale is not None:
            source.rationale = data.rationale
        if data.is_active is not None:
            source.is_active = data.is_active

        await session.flush()
        await session.refresh(source)
        return source

    async def delete(self, session: AsyncSession, source: Source) -> None:
        """Remove a source record."""
        await session.delete(source)
        await session.flush()
