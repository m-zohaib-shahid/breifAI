"""Pure deterministic P4 ranking with regional filtering and tie breaking."""

from collections.abc import Sequence
from datetime import UTC, datetime

from pydantic import BaseModel, ConfigDict, Field

from briefai.pipeline.normalise import (
    NormalizedStory,
    TopicMapConfig,
    load_topic_config,
    score_topics,
)
from briefai.schemas.preferences import SupportedRegion

_HALF_LIFE_HOURS = 12.0


class RankPreferences(BaseModel):
    """User preferences driving P4 topic weighting and regional filtering."""

    model_config = ConfigDict(frozen=True)

    topics: tuple[str, ...] = ()
    country_code: SupportedRegion = Field(default="global")


def compute_recency_score(published_at: datetime, now: datetime) -> float:
    """Compute exponential recency decay with a 12-hour half-life in [0, 1]."""
    pub_utc = (
        published_at.replace(tzinfo=UTC)
        if published_at.tzinfo is None
        else published_at.astimezone(UTC)
    )
    now_utc = now.replace(tzinfo=UTC) if now.tzinfo is None else now.astimezone(UTC)
    age_hours = max(0.0, (now_utc - pub_utc).total_seconds() / 3600.0)
    return float(0.5 ** (age_hours / _HALF_LIFE_HOURS))


def _story_is_eligible_for_region(
    story_region: str,
    target_region: SupportedRegion,
) -> bool:
    """Filter out stories belonging exclusively to a different country."""
    if target_region == "global":
        return True
    normalized_story_region = story_region.strip().lower() or "global"
    return normalized_story_region in {target_region, "global"}


def _resolved_topic_score(
    story: NormalizedStory,
    prefs: RankPreferences,
    config: TopicMapConfig,
) -> float:
    """Return dynamic topic score for user topics, preserving precomputed values."""
    if not prefs.topics:
        return story.topic_score

    recomputed, _ = score_topics(
        text=f"{story.title} {story.summary}",
        topic_config=config,
        preferred_topics=prefs.topics,
        category_hint=story.category,
    )
    return max(recomputed, 0.0)


def rank(
    stories: Sequence[NormalizedStory],
    prefs: RankPreferences,
    limit: int = 10,
    now: datetime | None = None,
    topic_config: TopicMapConfig | None = None,
) -> list[NormalizedStory]:
    """Filter by country_code and rank deterministically with stable tie breaks.

    Score formula:
        0.5 * topic_score + 0.3 * recency (12 h half-life) + 0.2 * credibility

    When ``prefs.country_code`` is a specific country (e.g. ``"us"`` or ``"pk"``),
    stories from other countries are excluded and exact country matches are
    prioritized ahead of generic global stories. Ties break deterministically by
    ``published_at`` descending, then ``id`` ascending.
    """
    if limit <= 0 or not stories:
        return []

    reference_time = now if now is not None else datetime.now(UTC)
    config = topic_config if topic_config is not None else load_topic_config()
    target_region = prefs.country_code

    scored: list[tuple[int, float, float, str, NormalizedStory]] = []
    for story in stories:
        if not _story_is_eligible_for_region(story.region, target_region):
            continue

        topic_score = _resolved_topic_score(story, prefs, config)
        recency_score = compute_recency_score(story.published_at, reference_time)
        blended_score = round(
            (0.5 * topic_score)
            + (0.3 * recency_score)
            + (0.2 * story.credibility_score),
            9,
        )
        exact_region_priority = (
            1 if (target_region != "global" and story.region == target_region) else 0
        )
        pub_utc = (
            story.published_at.replace(tzinfo=UTC)
            if story.published_at.tzinfo is None
            else story.published_at.astimezone(UTC)
        )
        scored.append(
            (
                -exact_region_priority,
                -blended_score,
                -pub_utc.timestamp(),
                str(story.id),
                story,
            )
        )

    scored.sort(key=lambda item: (item[0], item[1], item[2], item[3]))
    return [item[4] for item in scored[:limit]]
