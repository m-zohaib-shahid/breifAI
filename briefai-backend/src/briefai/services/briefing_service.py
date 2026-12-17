"""Briefing Service orchestrating preferences, P4 ranking, P6, P7, & async jobs."""

import hashlib
import json
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Protocol, runtime_checkable

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import selectinload

from briefai.core.logging import get_logger
from briefai.models.entities import Article, Briefing, Preference
from briefai.pipeline.normalise import (
    NormalizedStory,
    cluster_articles,
    normalise_url,
    score_topics,
)
from briefai.pipeline.rank import RankPreferences, rank
from briefai.providers.feed_provider import RawArticle
from briefai.providers.script_generator import (
    ScriptGenerationRequest,
    ScriptGeneratorProvider,
    StoryInput,
)
from briefai.providers.tts_provider import TTSProvider, TTSRequest
from briefai.repositories.briefing_repository import BriefingRepository
from briefai.repositories.preference_repository import PreferenceRepository
from briefai.schemas.briefing import (
    AudioAssetCreate,
    BriefingCreate,
    BriefingItemCreate,
    StoryCandidateInput,
)
from briefai.schemas.preferences import (
    SupportedLanguage,
    SupportedRegion,
    get_default_voice_for_language,
)

logger = get_logger("briefai.services.briefing_service")


@runtime_checkable
class AudioStorageProvider(Protocol):
    """Protocol for storing synthesized MP3 audio assets (e.g., Supabase Storage)."""

    async def upload_audio(
        self,
        storage_path: str,
        audio_bytes: bytes,
        content_type: str,
    ) -> str:
        """Persist synthesized audio bytes and return canonical storage path."""
        ...


class InMemoryAudioStorageProvider:
    """Lightweight free local/in-memory storage adapter for tests and local runs."""

    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    async def upload_audio(
        self,
        storage_path: str,
        audio_bytes: bytes,
        content_type: str,
    ) -> str:
        del content_type  # tracked in AudioAsset DB metadata
        self.objects[storage_path] = audio_bytes
        return storage_path


class BriefingGenerationResult(BaseModel):
    """Result detailing cache status, effective language/voice, and briefing ID."""

    model_config = ConfigDict(frozen=True)

    briefing_id: uuid.UUID
    idempotency_key: str
    cache_hit: bool
    requested_language: SupportedLanguage
    effective_language: SupportedLanguage
    voice_used: str
    country_code: SupportedRegion = "global"
    used_fallback: bool
    storage_path: str
    duration_seconds: int = Field(..., ge=0)


class EnqueueBriefingResult(BaseModel):
    """Immediate return payload from queuing async background briefing creation."""

    model_config = ConfigDict(frozen=True)

    briefing_id: uuid.UUID
    status: str
    idempotency_key: str
    should_run_background: bool
    language: SupportedLanguage
    voice: str
    country_code: SupportedRegion
    scheduled_for: datetime
    selected_stories: list[StoryInput]


def _normalize_region(value: str) -> SupportedRegion:
    cleaned = value.strip().lower()
    if cleaned == "us":
        return "us"
    if cleaned == "pk":
        return "pk"
    return "global"


def _parse_topics(topics_csv: str) -> tuple[str, ...]:
    return tuple(t.strip().lower() for t in topics_csv.split(",") if t.strip())


def compute_idempotency_key(
    profile_id: uuid.UUID,
    scheduled_date: datetime,
    stories: Sequence[StoryInput],
    language: str,
    voice: str,
    target_duration_seconds: int,
    playback_speed: float,
    topics_csv: str,
    country_code: str = "global",
) -> str:
    """Compute a deterministic SHA-256 key with language, region & config hash."""
    config_payload = {
        "language": language,
        "voice": voice,
        "country_code": country_code.strip().lower() or "global",
        "target_duration_seconds": target_duration_seconds,
        "playback_speed": round(playback_speed, 2),
        "topics": sorted(_parse_topics(topics_csv)),
    }
    config_hash = hashlib.sha256(
        json.dumps(config_payload, sort_keys=True, separators=(",", ":")).encode(
            "utf-8"
        )
    ).hexdigest()[:24]

    story_keys = sorted(
        str(s.story_id) if s.story_id is not None else s.title for s in stories
    )
    key_material = {
        "profile_id": str(profile_id),
        "date": scheduled_date.astimezone(UTC).date().isoformat(),
        "stories": story_keys,
        "language": language,
        "country_code": config_payload["country_code"],
        "config_hash": config_hash,
    }
    digest = hashlib.sha256(
        json.dumps(key_material, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    return f"brf_{language}_{config_hash[:12]}_{digest[:32]}"


class BriefingService:
    """Service orchestrating preferences, P4 filter/rank, P6, P7, & caching."""

    def __init__(
        self,
        preference_repo: PreferenceRepository,
        briefing_repo: BriefingRepository,
        script_generator: ScriptGeneratorProvider,
        tts_provider: TTSProvider,
        storage_provider: AudioStorageProvider | None = None,
    ) -> None:
        self._preference_repo = preference_repo
        self._briefing_repo = briefing_repo
        self._script_generator = script_generator
        self._tts_provider = tts_provider
        self._storage_provider: AudioStorageProvider = (
            storage_provider
            if storage_provider is not None
            else InMemoryAudioStorageProvider()
        )

    def filter_and_rank_story_inputs(
        self,
        stories: Sequence[StoryInput],
        pref: Preference,
        limit: int = 10,
        now: datetime | None = None,
    ) -> list[StoryInput]:
        """Filter and prioritize StoryInput items using P4 topic & region rules."""
        if not stories:
            return []

        topics = _parse_topics(pref.topics_csv)
        region = _normalize_region(pref.country_code)
        reference_now = now if now is not None else datetime.now(UTC)

        orig_by_id: dict[uuid.UUID, StoryInput] = {}
        norm_stories: list[NormalizedStory] = []

        for idx, item in enumerate(stories):
            synthetic_id = item.story_id or uuid.uuid5(
                uuid.NAMESPACE_DNS, f"{idx}:{item.title}:{item.region}"
            )
            orig_by_id[synthetic_id] = item
            t_score, matched = score_topics(
                text=f"{item.title} {item.summary}",
                preferred_topics=topics,
                category_hint=item.section,
            )
            dummy_url = normalise_url(f"https://briefai.local/story/{synthetic_id}")
            norm_stories.append(
                NormalizedStory(
                    id=synthetic_id,
                    canonical_url=dummy_url,
                    title=item.title,
                    summary=item.summary,
                    category=item.section,
                    region=item.region.strip().lower() or "global",
                    published_at=reference_now,
                    articles=(
                        RawArticle(
                            source_id=synthetic_id,
                            title=item.title,
                            url=dummy_url,
                            published_at=reference_now,
                            raw_content=item.summary,
                            summary=item.summary[:400],
                            region=item.region.strip().lower() or "global",
                            category=item.section,
                        ),
                    ),
                    source_domains=("briefai.local",),
                    matched_topics=matched,
                    topic_score=t_score,
                    credibility_score=0.85,
                )
            )

        ranked = rank(
            norm_stories,
            RankPreferences(topics=topics, country_code=region),
            limit=limit,
            now=reference_now,
        )
        return [orig_by_id[r.id] for r in ranked]

    async def _load_candidates_from_db(
        self,
        session: AsyncSession,
        pref: Preference,
        limit: int,
        now: datetime,
    ) -> list[StoryInput]:
        """Ingest recent persisted articles and filter/rank by region & topics."""
        stmt = (
            select(Article)
            .options(selectinload(Article.source))
            .order_by(Article.published_at.desc())
            .limit(100)
        )
        rows = list((await session.execute(stmt)).scalars().all())
        if not rows:
            return []

        raw_articles: list[RawArticle] = []
        trust_weights: dict[uuid.UUID, float] = {}
        source_names: dict[uuid.UUID, str] = {}

        for row in rows:
            source = row.source
            src_region = (
                source.region if source is not None and source.region else row.region
            )
            src_category = source.category if source is not None else "general"
            if source is not None:
                trust_weights[row.source_id] = source.trust_weight
                source_names[row.source_id] = source.name
            summary_text = (row.summary or row.raw_content or row.title)[:400]
            raw_articles.append(
                RawArticle(
                    source_id=row.source_id,
                    title=row.title,
                    url=row.url,
                    published_at=row.published_at,
                    raw_content=row.raw_content,
                    summary=summary_text,
                    region=src_region.strip().lower() or "global",
                    category=src_category.strip().lower() or "general",
                )
            )

        topics = _parse_topics(pref.topics_csv)
        clustered = cluster_articles(
            raw_articles,
            source_trust_weights=trust_weights,
            preferred_topics=topics,
        )
        ranked = rank(
            clustered,
            RankPreferences(
                topics=topics,
                country_code=_normalize_region(pref.country_code),
            ),
            limit=limit,
            now=now,
        )
        return [
            StoryInput(
                story_id=None,
                section=st.category,
                title=st.title,
                summary=st.summary,
                source_name=source_names.get(st.articles[0].source_id),
                region=st.region,
            )
            for st in ranked
        ]

    def _select_from_request_candidates(
        self,
        candidates: Sequence[StoryCandidateInput],
        pref: Preference,
        limit: int,
        now: datetime,
    ) -> list[StoryInput]:
        """Cluster, regionally filter, and rank API candidate stories via P4."""
        if not candidates:
            return []

        topics = _parse_topics(pref.topics_csv)
        raw_articles: list[RawArticle] = []
        trust_weights: dict[uuid.UUID, float] = {}
        source_names: dict[uuid.UUID, str] = {}
        story_ids_by_url: dict[str, uuid.UUID] = {}

        for idx, cand in enumerate(candidates):
            src_id = cand.source_id or uuid.uuid5(
                uuid.NAMESPACE_DNS, f"cand-{idx}-{cand.source_name or cand.region}"
            )
            trust_weights[src_id] = cand.trust_weight
            if cand.source_name:
                source_names[src_id] = cand.source_name
            raw_url = (
                f"{cand.url.rstrip('/')}/{idx}"
                if cand.url == "https://briefai.local/story"
                else cand.url
            )
            canon = normalise_url(raw_url)
            if cand.story_id is not None:
                story_ids_by_url[canon] = cand.story_id
            raw_articles.append(
                RawArticle(
                    source_id=src_id,
                    title=cand.title,
                    url=canon,
                    published_at=cand.published_at or now,
                    raw_content=cand.summary,
                    summary=cand.summary[:400],
                    region=cand.region.strip().lower() or "global",
                    category=cand.section.strip().lower() or "general",
                )
            )

        clustered = cluster_articles(
            raw_articles,
            source_trust_weights=trust_weights,
            preferred_topics=topics,
        )
        ranked = rank(
            clustered,
            RankPreferences(
                topics=topics,
                country_code=_normalize_region(pref.country_code),
            ),
            limit=limit,
            now=now,
        )
        return [
            StoryInput(
                story_id=story_ids_by_url.get(st.canonical_url),
                section=st.category,
                title=st.title,
                summary=st.summary,
                source_name=source_names.get(st.articles[0].source_id),
                region=st.region,
            )
            for st in ranked
        ]

    async def enqueue_briefing(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
        candidates: Sequence[StoryCandidateInput] = (),
        scheduled_for: datetime | None = None,
        user_name: str = "Listener",
        limit: int = 5,
    ) -> EnqueueBriefingResult:
        """Persist a pending briefing immediately for HTTP 202 async execution."""
        del user_name  # passed when executing background task
        target_dt = scheduled_for if scheduled_for is not None else datetime.now(UTC)

        pref = await self._preference_repo.get_or_create_default(session, profile_id)
        requested_lang: SupportedLanguage = (
            "ur" if pref.language == "ur" else "en"
        )
        selected_voice = pref.voice.strip() or get_default_voice_for_language(
            requested_lang
        )
        country_code = _normalize_region(pref.country_code)

        if candidates:
            selected_stories = self._select_from_request_candidates(
                candidates=candidates,
                pref=pref,
                limit=limit,
                now=target_dt,
            )
        else:
            selected_stories = await self._load_candidates_from_db(
                session=session,
                pref=pref,
                limit=limit,
                now=target_dt,
            )

        idempotency_key = compute_idempotency_key(
            profile_id=profile_id,
            scheduled_date=target_dt,
            stories=selected_stories,
            language=requested_lang,
            voice=selected_voice,
            target_duration_seconds=pref.target_duration_seconds,
            playback_speed=pref.playback_speed,
            topics_csv=pref.topics_csv,
            country_code=country_code,
        )

        existing = await self._briefing_repo.get_by_idempotency_key(
            session,
            idempotency_key,
        )
        if existing is not None and existing.status in {"ready", "pending"}:
            return EnqueueBriefingResult(
                briefing_id=existing.id,
                status=existing.status,
                idempotency_key=idempotency_key,
                should_run_background=False,
                language=requested_lang,
                voice=existing.voice,
                country_code=country_code,
                scheduled_for=target_dt,
                selected_stories=selected_stories,
            )

        if existing is not None:
            pending = await self._briefing_repo.update_status(
                session, existing, "pending"
            )
        else:
            pending = await self._briefing_repo.create_pending(
                session,
                profile_id=profile_id,
                scheduled_for=target_dt,
                language=requested_lang,
                voice=selected_voice,
                idempotency_key=idempotency_key,
            )

        return EnqueueBriefingResult(
            briefing_id=pending.id,
            status=pending.status,
            idempotency_key=idempotency_key,
            should_run_background=True,
            language=requested_lang,
            voice=selected_voice,
            country_code=country_code,
            scheduled_for=target_dt,
            selected_stories=selected_stories,
        )

    async def execute_queued_briefing(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        *,
        briefing_id: uuid.UUID,
        profile_id: uuid.UUID,
        stories: Sequence[StoryInput],
        scheduled_for: datetime,
        user_name: str,
    ) -> None:
        """Background worker completing P6 script, P7 TTS, and storage upload."""
        async with session_factory() as session:
            briefing = await self._briefing_repo.get_by_id(session, briefing_id)
            if briefing is None:
                logger.warning(
                    "queued_briefing_missing",
                    briefing_id=str(briefing_id),
                )
                return

            try:
                pref = await self._preference_repo.get_or_create_default(
                    session, profile_id
                )
                requested_lang: SupportedLanguage = (
                    "ur" if pref.language == "ur" else "en"
                )
                selected_voice = pref.voice.strip() or get_default_voice_for_language(
                    requested_lang
                )

                script_result = await self._script_generator.generate_script(
                    ScriptGenerationRequest(
                        stories=list(stories),
                        target_language=requested_lang,
                        target_duration_seconds=pref.target_duration_seconds,
                        user_name=user_name,
                    )
                )

                effective_voice = selected_voice
                if script_result.used_fallback and not selected_voice.startswith("en-"):
                    effective_voice = get_default_voice_for_language("en")

                tts_result = await self._tts_provider.synthesize(
                    TTSRequest(
                        text=script_result.full_script,
                        voice=effective_voice,
                    )
                )

                key_str = briefing.idempotency_key or str(briefing.id)
                date_str = scheduled_for.astimezone(UTC).date().isoformat()
                storage_path = f"briefings/{profile_id}/{date_str}/{key_str}.mp3"
                uploaded_path = await self._storage_provider.upload_audio(
                    storage_path=storage_path,
                    audio_bytes=tts_result.audio_bytes,
                    content_type=tts_result.content_type,
                )

                items = [
                    BriefingItemCreate(
                        order_index=ch.order_index,
                        section=ch.section,
                        title=ch.title,
                        script_text=ch.script_text,
                        duration_seconds=ch.duration_seconds,
                        start_seconds=ch.start_seconds,
                        end_seconds=ch.end_seconds,
                        story_id=ch.story_id,
                    )
                    for ch in script_result.chapters
                ]
                assets = [
                    AudioAssetCreate(
                        storage_path=uploaded_path,
                        content_type=tts_result.content_type,
                        file_size_bytes=len(tts_result.audio_bytes),
                        duration_seconds=tts_result.duration_seconds,
                        language=script_result.language,
                        voice=effective_voice,
                        idempotency_key=key_str,
                    )
                ]
                await self._briefing_repo.complete_generation(
                    session,
                    briefing,
                    title=script_result.title,
                    summary=script_result.summary,
                    duration_seconds=tts_result.duration_seconds,
                    language=script_result.language,
                    voice=effective_voice,
                    items=items,
                    audio_assets=assets,
                )
                await session.commit()
                logger.info(
                    "queued_briefing_ready",
                    briefing_id=str(briefing_id),
                    language=script_result.language,
                    voice=effective_voice,
                    stories_count=len(stories),
                )
            except Exception as exc:
                logger.exception(
                    "queued_briefing_failed",
                    briefing_id=str(briefing_id),
                    error=str(exc),
                )
                await self._briefing_repo.update_status(session, briefing, "failed")
                await session.commit()

    async def generate_daily_briefing(
        self,
        session: AsyncSession,
        profile_id: uuid.UUID,
        stories: Sequence[StoryInput],
        scheduled_for: datetime | None = None,
        user_name: str = "Listener",
    ) -> BriefingGenerationResult:
        """Fetch saved preferences, filter by region, check cache, and run P6 + P7."""
        target_dt = scheduled_for if scheduled_for is not None else datetime.now(UTC)

        # 1. Load user's saved language, voice & region from DB prior to pipeline
        pref = await self._preference_repo.get_or_create_default(session, profile_id)
        requested_lang: SupportedLanguage = (
            "ur" if pref.language == "ur" else "en"
        )
        selected_voice = pref.voice.strip() or get_default_voice_for_language(
            requested_lang
        )
        country_code = _normalize_region(pref.country_code)

        filtered_stories = self.filter_and_rank_story_inputs(
            stories=stories,
            pref=pref,
            limit=max(len(stories), 10),
            now=target_dt,
        )

        # 2. Compute idempotency key incorporating language, region & config hash
        idempotency_key = compute_idempotency_key(
            profile_id=profile_id,
            scheduled_date=target_dt,
            stories=filtered_stories,
            language=requested_lang,
            voice=selected_voice,
            target_duration_seconds=pref.target_duration_seconds,
            playback_speed=pref.playback_speed,
            topics_csv=pref.topics_csv,
            country_code=country_code,
        )

        # 3. Return cached briefing + audio asset if config/language already generated
        cached: Briefing | None = await self._briefing_repo.get_by_idempotency_key(
            session,
            idempotency_key,
        )
        if cached is not None and cached.status == "ready":
            cached_path = (
                cached.audio_assets[0].storage_path
                if cached.audio_assets
                else f"briefings/{profile_id}/{idempotency_key}.mp3"
            )
            cached_lang: SupportedLanguage = (
                "ur" if cached.language == "ur" else "en"
            )
            logger.info(
                "briefing_cache_hit",
                profile_id=str(profile_id),
                idempotency_key=idempotency_key,
                language=cached_lang,
                voice=cached.voice,
                country_code=country_code,
            )
            return BriefingGenerationResult(
                briefing_id=cached.id,
                idempotency_key=idempotency_key,
                cache_hit=True,
                requested_language=requested_lang,
                effective_language=cached_lang,
                voice_used=cached.voice,
                country_code=country_code,
                used_fallback=cached_lang != requested_lang,
                storage_path=cached_path,
                duration_seconds=cached.duration_seconds,
            )

        # 4. Stage P6: Generate script in requested language (+ template fallback)
        script_result = await self._script_generator.generate_script(
            ScriptGenerationRequest(
                stories=list(filtered_stories),
                target_language=requested_lang,
                target_duration_seconds=pref.target_duration_seconds,
                user_name=user_name,
            )
        )

        effective_voice = selected_voice
        if script_result.used_fallback and not selected_voice.startswith("en-"):
            effective_voice = get_default_voice_for_language("en")
            logger.info(
                "tts_voice_adapted_for_english_fallback",
                requested_voice=selected_voice,
                effective_voice=effective_voice,
            )

        # 5. Stage P7: Pass dynamic neural voice parameter to EdgeTTSProvider
        tts_result = await self._tts_provider.synthesize(
            TTSRequest(
                text=script_result.full_script,
                voice=effective_voice,
            )
        )

        # 6. Persist audio asset and briefing record keyed by idempotency_key
        storage_path = (
            f"briefings/{profile_id}/{target_dt.astimezone(UTC).date().isoformat()}/"
            f"{idempotency_key}.mp3"
        )
        uploaded_path = await self._storage_provider.upload_audio(
            storage_path=storage_path,
            audio_bytes=tts_result.audio_bytes,
            content_type=tts_result.content_type,
        )

        items = [
            BriefingItemCreate(
                order_index=ch.order_index,
                section=ch.section,
                title=ch.title,
                script_text=ch.script_text,
                duration_seconds=ch.duration_seconds,
                start_seconds=ch.start_seconds,
                end_seconds=ch.end_seconds,
                story_id=ch.story_id,
            )
            for ch in script_result.chapters
        ]

        created_briefing = await self._briefing_repo.create(
            session,
            BriefingCreate(
                profile_id=profile_id,
                title=script_result.title,
                summary=script_result.summary,
                duration_seconds=tts_result.duration_seconds,
                scheduled_for=target_dt,
                status="ready",
                language=script_result.language,
                voice=effective_voice,
                idempotency_key=idempotency_key,
                items=items,
                audio_assets=[
                    AudioAssetCreate(
                        storage_path=uploaded_path,
                        content_type=tts_result.content_type,
                        file_size_bytes=len(tts_result.audio_bytes),
                        duration_seconds=tts_result.duration_seconds,
                        language=script_result.language,
                        voice=effective_voice,
                        idempotency_key=idempotency_key,
                    )
                ],
            ),
        )

        logger.info(
            "briefing_generated",
            briefing_id=str(created_briefing.id),
            idempotency_key=idempotency_key,
            requested_language=requested_lang,
            effective_language=script_result.language,
            voice=effective_voice,
            country_code=country_code,
            used_fallback=script_result.used_fallback,
        )

        return BriefingGenerationResult(
            briefing_id=created_briefing.id,
            idempotency_key=idempotency_key,
            cache_hit=False,
            requested_language=requested_lang,
            effective_language=script_result.language,
            voice_used=effective_voice,
            country_code=country_code,
            used_fallback=script_result.used_fallback,
            storage_path=uploaded_path,
            duration_seconds=created_briefing.duration_seconds,
        )
