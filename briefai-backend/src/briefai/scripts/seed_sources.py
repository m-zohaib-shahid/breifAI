"""Seed script for verified news sources with region tags and trust weights."""

import asyncio
from typing import TypedDict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from briefai.core.config import get_settings
from briefai.core.logging import configure_logging, get_logger
from briefai.models.entities import Source

logger = get_logger("briefai.scripts.seed_sources")


class SeedSourceDict(TypedDict):
    name: str
    feed_url: str
    category: str
    region: str
    trust_weight: float
    rationale: str


SEED_SOURCES: list[SeedSourceDict] = [
    {
        "name": "Reuters",
        "feed_url": "https://www.reutersagency.com/feed/?taxonomy=best-topics&post_type=best",
        "category": "general",
        "region": "global",
        "trust_weight": 0.95,
        "rationale": (
            "Global wire service renowned for strict primary-source attribution, "
            "minimal speculation, and stringent neutrality standards."
        ),
    },
    {
        "name": "Associated Press",
        "feed_url": "https://apnews.com/rss/apf-topnews",
        "category": "general",
        "region": "us",
        "trust_weight": 0.95,
        "rationale": (
            "Foundational non-profit US and world news cooperative operating under "
            "rigorous factual verification protocols and rapid correction transparency."
        ),
    },
    {
        "name": "BBC News",
        "feed_url": "https://feeds.bbci.co.uk/news/world/rss.xml",
        "category": "world",
        "region": "global",
        "trust_weight": 0.90,
        "rationale": (
            "Public service broadcaster with comprehensive worldwide bureau "
            "presence and formal multi-editor verification standards."
        ),
    },
    {
        "name": "Nature",
        "feed_url": "https://www.nature.com/nature.rss",
        "category": "science",
        "region": "global",
        "trust_weight": 0.98,
        "rationale": (
            "Gold-standard peer-reviewed scientific journal with exhaustive "
            "double-blind review and empirical data disclosure requirements."
        ),
    },
    {
        "name": "Ars Technica",
        "feed_url": "https://feeds.arstechnica.com/arstechnica/index",
        "category": "tech",
        "region": "us",
        "trust_weight": 0.88,
        "rationale": (
            "Authoritative deep-dive engineering and technical journalism with "
            "verified codebase investigations and hardware domain expertise."
        ),
    },
    {
        "name": "MIT Technology Review",
        "feed_url": "https://www.technologyreview.com/feed/",
        "category": "tech",
        "region": "global",
        "trust_weight": 0.92,
        "rationale": (
            "Institutional academic journalism critically evaluating emerging "
            "commercial viability, AI capabilities, and societal impacts."
        ),
    },
    {
        "name": "Bloomberg",
        "feed_url": "https://feeds.bloomberg.com/markets/news.rss",
        "category": "markets",
        "region": "us",
        "trust_weight": 0.90,
        "rationale": (
            "Benchmark financial news organization utilizing direct exchange "
            "feeds, verified regulatory disclosures, and real-time auditing."
        ),
    },
    {
        "name": "Dawn News",
        "feed_url": "https://www.dawn.com/feeds/home",
        "category": "general",
        "region": "pk",
        "trust_weight": 0.87,
        "rationale": (
            "Pakistan's flagship English-language newspaper of record providing "
            "verified domestic policy, business, and technology reporting."
        ),
    },
]


async def seed_sources(session: AsyncSession) -> list[Source]:
    """Idempotently seed the 8 verified editorial sources with region metadata."""
    seeded_sources: list[Source] = []

    for item in SEED_SOURCES:
        stmt = select(Source).where(Source.name == item["name"])
        result = await session.execute(stmt)
        existing = result.scalar_one_or_none()

        if existing is not None:
            existing.feed_url = item["feed_url"]
            existing.category = item["category"]
            existing.region = item["region"]
            existing.trust_weight = item["trust_weight"]
            existing.rationale = item["rationale"]
            seeded_sources.append(existing)
            logger.info("source_updated", name=item["name"], region=item["region"])
        else:
            source = Source(
                name=item["name"],
                feed_url=item["feed_url"],
                category=item["category"],
                region=item["region"],
                trust_weight=item["trust_weight"],
                rationale=item["rationale"],
                is_active=True,
            )
            session.add(source)
            seeded_sources.append(source)
            logger.info("source_created", name=item["name"], region=item["region"])

    await session.flush()
    return seeded_sources


async def run_seed() -> None:
    """CLI runner executing source seeding against active database."""
    configure_logging()
    settings = get_settings()
    engine = create_async_engine(settings.database_url)
    session_factory = async_sessionmaker(engine, expire_on_commit=False)

    async with session_factory() as session, session.begin():
        sources = await seed_sources(session)
        logger.info("seeding_completed", count=len(sources))

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run_seed())
