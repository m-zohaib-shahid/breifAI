"""Pure deterministic P4 normalisation, clustering, topic matching, and ranking."""

from briefai.pipeline.normalise import (
    NormalizedStory,
    TopicMapConfig,
    cluster_articles,
    extract_domain,
    load_topic_config,
    normalise_url,
    score_topics,
)
from briefai.pipeline.rank import RankPreferences, compute_recency_score, rank

__all__ = [
    "NormalizedStory",
    "RankPreferences",
    "TopicMapConfig",
    "cluster_articles",
    "compute_recency_score",
    "extract_domain",
    "load_topic_config",
    "normalise_url",
    "rank",
    "score_topics",
]
