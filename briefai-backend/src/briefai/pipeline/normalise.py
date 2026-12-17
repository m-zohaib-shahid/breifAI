"""Pure deterministic P4 story normalisation, clustering, and topic scoring."""

import re
import urllib.parse
import uuid
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, Field
from rapidfuzz import fuzz

from briefai.providers.feed_provider import RawArticle

_TOPICS_YAML_PATH = Path(__file__).with_name("topics.yaml")
_CLUSTER_WINDOW_SECONDS = 48 * 3600.0
_FUZZ_THRESHOLD = 90.0
_STOPWORDS: frozenset[str] = frozenset(
    {
        "the",
        "and",
        "for",
        "with",
        "from",
        "that",
        "this",
        "into",
        "over",
        "after",
        "new",
        "are",
        "was",
        "has",
        "have",
        "its",
    }
)
_WORD_RE = re.compile(r"[a-z0-9]+")


class TopicMapConfig(BaseModel):
    """Validated topic keyword weights and noise exclusion terms loaded from YAML."""

    model_config = ConfigDict(frozen=True)

    topics: dict[str, dict[str, float]]
    noise: tuple[str, ...]


class NormalizedStory(BaseModel):
    """Normalized Story cluster aggregating corroborating articles and domains."""

    model_config = ConfigDict(frozen=True)

    id: uuid.UUID
    canonical_url: str
    title: str
    summary: str
    category: str = "general"
    region: str = "global"
    published_at: datetime
    articles: tuple[RawArticle, ...]
    source_domains: tuple[str, ...]
    matched_topics: tuple[str, ...] = ()
    topic_score: float = Field(default=0.0, ge=0.0, le=1.0)
    credibility_score: float = Field(default=0.5, ge=0.0, le=1.0)


@lru_cache(maxsize=4)
def load_topic_config(config_path: Path | None = None) -> TopicMapConfig:
    """Load and validate the YAML keyword weight map and noise exclusion list."""
    target = config_path if config_path is not None else _TOPICS_YAML_PATH
    raw_yaml = target.read_text(encoding="utf-8")
    loaded: object = yaml.safe_load(raw_yaml)
    if not isinstance(loaded, dict):
        raise ValueError("Invalid topics.yaml structure: expected mapping at root")

    raw_topics = loaded.get("topics")
    raw_noise = loaded.get("noise", [])
    if not isinstance(raw_topics, dict) or not isinstance(raw_noise, list):
        raise ValueError("Invalid topics.yaml keys: expected 'topics' and 'noise'")

    normalized_topics: dict[str, dict[str, float]] = {}
    for topic_name, kw_map in raw_topics.items():
        if not isinstance(kw_map, dict):
            continue
        cleaned_kws = {
            str(kw).strip().lower(): float(weight)
            for kw, weight in kw_map.items()
            if str(kw).strip()
        }
        normalized_topics[str(topic_name).strip().lower()] = cleaned_kws

    cleaned_noise = tuple(
        str(term).strip().lower() for term in raw_noise if str(term).strip()
    )
    return TopicMapConfig(topics=normalized_topics, noise=cleaned_noise)


def normalise_url(raw_url: str) -> str:
    """Canonicalize URL by lowercasing host, stripping www/utm/fragments."""
    parsed = urllib.parse.urlparse(raw_url.strip())
    query_params = urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
    filtered_params = [
        (k, v) for k, v in query_params if not k.lower().startswith("utm_")
    ]
    host = parsed.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    cleaned_path = parsed.path.rstrip("/") or "/"
    normalized = parsed._replace(
        scheme=parsed.scheme.lower(),
        netloc=host,
        path=cleaned_path,
        query=urllib.parse.urlencode(filtered_params),
        fragment="",
    )
    return urllib.parse.urlunparse(normalized)


def extract_domain(url: str) -> str:
    """Extract normalized lowercase domain name without leading www."""
    host = urllib.parse.urlparse(url).netloc.lower()
    if host.startswith("www."):
        return host[4:]
    return host or "unknown"


@lru_cache(maxsize=512)
def _compiled_keyword_pattern(keyword: str) -> re.Pattern[str]:
    return re.compile(rf"\b{re.escape(keyword)}\b")


def _contains_noise(lowered_text: str, noise_terms: Sequence[str]) -> bool:
    return any(term in lowered_text for term in noise_terms)


def _keyword_matches(lowered_text: str, keyword: str) -> bool:
    if keyword not in lowered_text:
        return False
    if " " in keyword:
        return True
    return _compiled_keyword_pattern(keyword).search(lowered_text) is not None


def score_topics(
    text: str,
    topic_config: TopicMapConfig | None = None,
    preferred_topics: Sequence[str] | None = None,
    category_hint: str | None = None,
) -> tuple[float, tuple[str, ...]]:
    """Compute bounded topic_score [0, 1] and matched topics excluding noise."""
    config = topic_config if topic_config is not None else load_topic_config()
    lowered = text.lower()
    if _contains_noise(lowered, config.noise):
        return 0.0, ()

    candidate_topics = [t for t in (preferred_topics or []) if t in config.topics]
    active_topic_names = (
        candidate_topics if candidate_topics else list(config.topics.keys())
    )

    matched: list[str] = []
    topic_scores: list[float] = []

    for topic_name in active_topic_names:
        kw_weights = config.topics[topic_name]
        best_kw_score = 0.0
        for keyword, weight in kw_weights.items():
            if weight > best_kw_score and _keyword_matches(lowered, keyword):
                best_kw_score = weight
        if best_kw_score > 0.0:
            matched.append(topic_name)
            topic_scores.append(best_kw_score)

    # Small category alignment credit when explicit topic preferences match category
    if (
        category_hint
        and category_hint.lower() in active_topic_names
        and category_hint.lower() not in matched
    ):
        matched.append(category_hint.lower())
        topic_scores.append(0.35)

    if not topic_scores:
        return 0.0, ()

    top_score = max(topic_scores)
    multi_match_bonus = min(0.15, 0.05 * max(0, len(topic_scores) - 1))
    bounded = min(1.0, round(top_score + multi_match_bonus, 6))
    return bounded, tuple(sorted(matched))


def _token_keys(title: str) -> tuple[str, ...]:
    """Return meaningful lowercase tokens >= 3 chars for fast candidate lookup."""
    seen: list[str] = []
    used: set[str] = set()
    for tok in _WORD_RE.findall(title.lower()):
        if len(tok) >= 3 and tok not in _STOPWORDS and tok not in used:
            used.add(tok)
            seen.append(tok)
    return tuple(seen)


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _merge_region(regions: Sequence[str]) -> str:
    specific = sorted({r for r in regions if r and r != "global"})
    if len(specific) == 1:
        return specific[0]
    return "global"


def cluster_articles(
    articles: Sequence[RawArticle],
    source_trust_weights: Mapping[uuid.UUID, float] | None = None,
    preferred_topics: Sequence[str] | None = None,
    topic_config: TopicMapConfig | None = None,
) -> list[NormalizedStory]:
    """Cluster articles by canonical URL then fuzzy title match (>= 90 in 48h)."""
    if not articles:
        return []

    config = topic_config if topic_config is not None else load_topic_config()
    trust_map = source_trust_weights or {}

    prepared = sorted(
        (
            (
                -_to_utc(a.published_at).timestamp(),
                normalise_url(a.url),
                a,
            )
            for a in articles
        ),
        key=lambda item: (item[0], item[1]),
    )

    clusters: list[list[RawArticle]] = []
    cluster_canonical_urls: list[str] = []
    cluster_rep_ts: list[float] = []
    cluster_rep_titles: list[str] = []
    url_to_cluster: dict[str, int] = {}
    token_index: dict[str, list[int]] = {}

    for neg_ts, canon_url, article in prepared:
        art_ts = -neg_ts
        matched_idx = url_to_cluster.get(canon_url)
        art_tokens = _token_keys(article.title)

        if matched_idx is None:
            candidate_order: dict[int, None] = {}
            for tok in art_tokens:
                for idx in token_index.get(tok, ()):
                    candidate_order.setdefault(idx, None)

            for idx in candidate_order:
                if abs(art_ts - cluster_rep_ts[idx]) > _CLUSTER_WINDOW_SECONDS:
                    continue
                ratio = float(
                    fuzz.token_set_ratio(article.title, cluster_rep_titles[idx])
                )
                if ratio >= _FUZZ_THRESHOLD:
                    matched_idx = idx
                    break

        if matched_idx is not None:
            clusters[matched_idx].append(article)
            url_to_cluster.setdefault(canon_url, matched_idx)
        else:
            new_idx = len(clusters)
            clusters.append([article])
            cluster_canonical_urls.append(canon_url)
            cluster_rep_ts.append(art_ts)
            cluster_rep_titles.append(article.title)
            url_to_cluster[canon_url] = new_idx
            for tok in art_tokens:
                token_index.setdefault(tok, []).append(new_idx)

    normalized_stories: list[NormalizedStory] = []
    for idx, members in enumerate(clusters):
        lead = members[0]
        canon_url = cluster_canonical_urls[idx]
        domains = tuple(sorted({extract_domain(m.url) for m in members}))

        combined_text = " ".join(f"{m.title} {m.summary}" for m in members)
        t_score, matched_topics = score_topics(
            text=combined_text,
            topic_config=config,
            preferred_topics=preferred_topics,
            category_hint=lead.category,
        )

        weights = [trust_map.get(m.source_id, 0.75) for m in members]
        avg_trust = sum(weights) / len(weights)
        corroboration_bonus = min(0.15, 0.05 * max(0, len(domains) - 1))
        credibility = min(1.0, round(avg_trust + corroboration_bonus, 6))

        story_region = _merge_region([m.region for m in members])
        story_id = uuid.uuid5(uuid.NAMESPACE_URL, canon_url)

        normalized_stories.append(
            NormalizedStory(
                id=story_id,
                canonical_url=canon_url,
                title=lead.title,
                summary=lead.summary,
                category=lead.category,
                region=story_region,
                published_at=_to_utc(lead.published_at),
                articles=tuple(members),
                source_domains=domains,
                matched_topics=matched_topics,
                topic_score=t_score,
                credibility_score=credibility,
            )
        )

    return normalized_stories
