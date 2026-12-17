"""Tests for pure P4 normalise & rank determinism, clustering, & performance."""

import time
import uuid
from datetime import UTC, datetime, timedelta

from briefai.pipeline.normalise import (
    NormalizedStory,
    cluster_articles,
    extract_domain,
    load_topic_config,
    normalise_url,
    score_topics,
)
from briefai.pipeline.rank import RankPreferences, compute_recency_score, rank
from briefai.providers.feed_provider import RawArticle


def _make_article(
    *,
    title: str,
    url: str,
    published_at: datetime,
    summary: str = "Technical summary details.",
    source_id: uuid.UUID | None = None,
    region: str = "global",
    category: str = "tech",
) -> RawArticle:
    return RawArticle(
        source_id=source_id or uuid.uuid4(),
        title=title,
        url=url,
        published_at=published_at,
        raw_content=summary,
        summary=summary[:400],
        region=region,
        category=category,
    )


def test_cluster_merges_near_duplicate_titles_and_canonical_urls() -> None:
    """Near-duplicate titles (>=90 within 48h) & canonical URLs merge cleanly."""
    now = datetime(2026, 11, 13, 8, 0, tzinfo=UTC)
    src_a = uuid.uuid4()
    src_b = uuid.uuid4()
    src_c = uuid.uuid4()

    a1 = _make_article(
        source_id=src_a,
        title="OpenAI Releases New Reasoning LLM Architecture for Developers",
        url="https://techcrunch.com/ai-model?utm_source=rss",
        published_at=now,
        summary="Developers can run faster inference with Python and FastAPI.",
    )
    # Near-duplicate title from second source domain within 12 hours
    a2 = _make_article(
        source_id=src_b,
        title="OpenAI Releases New Reasoning LLM Architecture for Developers Today",
        url="https://arstechnica.com/ai-model-update",
        published_at=now - timedelta(hours=10),
        summary="OpenAI inference model benchmark breakdown.",
    )
    # Exact canonical URL duplicate with utm tracking stripped
    a3 = _make_article(
        source_id=src_c,
        title="Completely Rewritten Headline For Same Article",
        url="https://www.TechCrunch.com/ai-model/?utm_medium=social#top",
        published_at=now - timedelta(hours=1),
    )
    # Same title but outside 48h window -> stays separate
    a_old = _make_article(
        source_id=src_b,
        title="OpenAI Releases New Reasoning LLM Architecture for Developers",
        url="https://archive.example.com/old-release",
        published_at=now - timedelta(hours=60),
    )
    # Unrelated story
    a_unrelated = _make_article(
        source_id=src_b,
        title="Heavy Monsoon Rainfall Alert Issued for Coastal Highways",
        url="https://weather.example.com/monsoon",
        published_at=now - timedelta(hours=2),
        category="weather",
    )

    stories = cluster_articles(
        [a_unrelated, a2, a_old, a1, a3],
        source_trust_weights={src_a: 0.9, src_b: 0.85, src_c: 0.8},
    )
    assert len(stories) == 3

    ai_cluster = next(
        s for s in stories if "Developers" in s.title and s.published_at == now
    )
    assert len(ai_cluster.articles) == 3
    assert set(ai_cluster.source_domains) == {"techcrunch.com", "arstechnica.com"}
    assert ai_cluster.topic_score > 0.5


def test_noise_words_excluded_from_topic_score() -> None:
    """Articles containing noise terms must receive 0.0 topic score."""
    config = load_topic_config()
    score, matched = score_topics(
        "Sponsored affiliate deal: win a Python FastAPI LLM giveaway click here!",
        topic_config=config,
    )
    assert score == 0.0
    assert matched == ()

    # Pure non-noise Python + AI article scores positively
    good_score, good_topics = score_topics(
        "FastAPI and Python power open-source LLM inference pipelines.",
        topic_config=config,
        preferred_topics=["ai", "python"],
    )
    assert good_score > 0.9
    assert set(good_topics) == {"ai", "python"}


def test_rank_formula_stability_and_tie_breakers() -> None:
    """Rank score obeys 0.5*topic + 0.3*recency + 0.2*credibility & stable ties."""
    now = datetime(2026, 11, 13, 12, 0, tzinfo=UTC)
    assert abs(compute_recency_score(now - timedelta(hours=12), now) - 0.5) < 1e-6

    id_low = uuid.UUID("00000000-0000-4000-8000-000000000001")
    id_high = uuid.UUID("00000000-0000-4000-8000-000000000002")

    s_a = NormalizedStory(
        id=id_high,
        canonical_url="https://example.com/a",
        title="Story A",
        summary="Summary",
        category="tech",
        region="global",
        published_at=now,
        articles=(),
        source_domains=("example.com",),
        topic_score=0.8,
        credibility_score=0.8,
    )
    s_b = NormalizedStory(
        id=id_low,
        canonical_url="https://example.com/b",
        title="Story B",
        summary="Summary",
        category="tech",
        region="global",
        published_at=now,
        articles=(),
        source_domains=("example.com",),
        topic_score=0.8,
        credibility_score=0.8,
    )
    s_older = NormalizedStory(
        id=uuid.UUID("00000000-0000-4000-8000-000000000000"),
        canonical_url="https://example.com/c",
        title="Story C",
        summary="Summary",
        category="tech",
        region="global",
        published_at=now - timedelta(hours=6),
        articles=(),
        source_domains=("example.com",),
        topic_score=0.8,
        credibility_score=0.8,
    )

    prefs = RankPreferences(country_code="global")
    ranked_1 = rank([s_older, s_a, s_b], prefs, limit=3, now=now)
    ranked_2 = rank([s_b, s_older, s_a], prefs, limit=3, now=now)

    assert [s.id for s in ranked_1] == [s.id for s in ranked_2]
    assert [s.id for s in ranked_1] == [id_low, id_high, s_older.id]


def test_rank_filters_and_prioritizes_by_country_code() -> None:
    """Specific country_code drops foreign stories & prioritizes exact matches."""
    now = datetime(2026, 11, 13, 12, 0, tzinfo=UTC)
    s_pk = NormalizedStory(
        id=uuid.uuid4(),
        canonical_url="https://dawn.com/pk-story",
        title="Karachi Fintech Startup Series A",
        summary="Venture capital backs Pakistani mobile payments startup.",
        category="startups",
        region="pk",
        published_at=now - timedelta(hours=1),
        articles=(),
        source_domains=("dawn.com",),
        topic_score=0.6,
        credibility_score=0.85,
    )
    s_us = NormalizedStory(
        id=uuid.uuid4(),
        canonical_url="https://bloomberg.com/us-story",
        title="Wall Street AI Equity Rally",
        summary="US AI stocks surge after federal treasury briefing.",
        category="markets",
        region="us",
        published_at=now,
        articles=(),
        source_domains=("bloomberg.com",),
        topic_score=1.0,
        credibility_score=0.95,
    )
    s_global = NormalizedStory(
        id=uuid.uuid4(),
        canonical_url="https://nature.com/global-story",
        title="Global Python Open Source Security Milestone",
        summary="Worldwide maintainers ship pydantic improvements.",
        category="python",
        region="global",
        published_at=now,
        articles=(),
        source_domains=("nature.com",),
        topic_score=0.95,
        credibility_score=0.95,
    )

    pk_ranked = rank(
        [s_us, s_global, s_pk],
        RankPreferences(topics=("startups", "python", "ai"), country_code="pk"),
        limit=10,
        now=now,
    )
    assert [s.region for s in pk_ranked] == ["pk", "global"]

    us_ranked = rank(
        [s_pk, s_global, s_us],
        RankPreferences(topics=("markets", "python", "ai"), country_code="us"),
        limit=10,
        now=now,
    )
    assert [s.region for s in us_ranked] == ["us", "global"]

    assert rank([s_pk], RankPreferences(), limit=0) == []


def test_normalise_and_rank_500_articles_under_200ms() -> None:
    """500 articles cluster and rank deterministically in well under 200 ms."""
    now = datetime(2026, 11, 13, 12, 0, tzinfo=UTC)
    src = uuid.uuid4()
    subjects = (
        "Compiler",
        "Database",
        "Robotics",
        "Networking",
        "Security",
        "Mobile",
        "Frontend",
        "Graphics",
        "Cloud",
        "Firmware",
    )
    actions = ("Launch", "Benchmark", "Patch", "Architecture", "Standard")
    articles = [
        _make_article(
            source_id=src,
            title=(
                f"{subjects[idx % len(subjects)]} {actions[(idx // 10) % 5]} "
                f"Milestone Alpha-{idx:04d} Release"
            ),
            url=f"https://feeds.example.com/articles/{idx}?utm_source=bench",
            published_at=now - timedelta(minutes=idx),
            summary="Asyncio performance benchmark for Python and FastAPI web APIs.",
            region="global" if idx % 3 else "pk",
        )
        for idx in range(500)
    ]

    started = time.perf_counter()
    clustered = cluster_articles(articles, preferred_topics=["python", "ai"])
    ranked = rank(
        clustered,
        RankPreferences(topics=("python", "ai"), country_code="pk"),
        limit=20,
        now=now,
    )
    elapsed_ms = (time.perf_counter() - started) * 1000.0

    assert len(ranked) == 20
    assert elapsed_ms < 200.0, f"P4 took {elapsed_ms:.1f}ms (budget: 200ms)"


def test_normalise_url_and_domain_helpers() -> None:
    """Helper edge cases for URL canonicalization and domain extraction."""
    assert (
        normalise_url("HTTPS://WWW.Example.COM/path/?utm_campaign=x&a=1#frag")
        == "https://example.com/path?a=1"
    )
    assert extract_domain("https://www.bbc.co.uk/news") == "bbc.co.uk"
    assert extract_domain("not-a-url") == "unknown"
