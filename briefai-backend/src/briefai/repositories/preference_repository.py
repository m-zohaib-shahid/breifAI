"""Preference repository syncing language, voice, and region choices."""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from briefai.models.entities import Preference, Profile
from briefai.schemas.preferences import PreferenceUpdate


class PreferenceRepository:
    """Async repository managing language, voice, region, and schedule."""

    async def get_by_profile_id(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
    ) -> Preference | None:
        """Fetch user preferences for a given profile ID."""
        stmt = select(Preference).where(Preference.profile_id == profile_id)
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_or_create_default(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
    ) -> Preference:
        """Return existing Preference or create defaults synced with Profile."""
        existing = await self.get_by_profile_id(session, profile_id)
        if existing is not None:
            return existing

        profile = await self._ensure_profile(session, profile_id)
        pref = Preference(
            profile_id=profile.id,
            language=profile.language,
            voice=profile.voice,
            voice_id=profile.voice,
            country_code=profile.country_code,
        )
        session.add(pref)
        await session.flush()
        await session.refresh(pref)
        return pref

    async def upsert(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
        data: PreferenceUpdate,
    ) -> Preference:
        """Save updated language, voice, and country_code on Preference and Profile."""
        profile = await self._ensure_profile(session, profile_id)
        profile.language = data.language
        profile.voice = data.voice
        profile.country_code = data.country_code

        pref = await self.get_by_profile_id(session, profile_id)
        if pref is None:
            pref = Preference(
                profile_id=profile.id,
                language=data.language,
                voice=data.voice,
                voice_id=data.voice,
                country_code=data.country_code,
                wake_time=data.wake_time,
                target_duration_seconds=data.target_duration_seconds,
                playback_speed=data.playback_speed,
                topics_csv=data.topics_csv,
            )
            session.add(pref)
        else:
            pref.language = data.language
            pref.voice = data.voice
            pref.voice_id = data.voice
            pref.country_code = data.country_code
            pref.wake_time = data.wake_time
            pref.target_duration_seconds = data.target_duration_seconds
            pref.playback_speed = data.playback_speed
            pref.topics_csv = data.topics_csv

        await session.flush()
        await session.refresh(pref)
        return pref

    async def _ensure_profile(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
    ) -> Profile:
        """Fetch existing Profile or create a provisioned default record."""
        stmt = select(Profile).where(Profile.id == profile_id)
        result = await session.execute(stmt)
        profile = result.scalar_one_or_none()
        if profile is not None:
            return profile

        profile = Profile(
            id=profile_id,
            email=f"user-{profile_id.hex[:12]}@briefai.local",
            full_name="BriefAI Listener",
            timezone="UTC",
            language="en",
            voice="en-US-AndrewMultilingualNeural",
            country_code="global",
        )
        session.add(profile)
        await session.flush()
        await session.refresh(profile)
        return profile
