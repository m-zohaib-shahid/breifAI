"""Feed provider protocol and HTTP RSS/Atom implementation."""

import asyncio
import calendar
import html
import re
import urllib.parse
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from html.parser import HTMLParser
from typing import Protocol, runtime_checkable

import feedparser
import httpx
from pydantic import BaseModel, ConfigDict, Field
from tenacity import (
    AsyncRetrying,
    retry_if_exception_type,
    stop_after_attempt,
    wait_exponential,
)

from briefai.core.logging import get_logger

logger = get_logger("briefai.providers.feed_provider")


class HTMLStripper(HTMLParser):
    """Clean and strip all HTML tags (including script/style blocks) from text."""

    def __init__(self) -> None:
        super().__init__()
        self.reset()
        self.strict = False
        self.convert_charrefs = True
        self.text_parts: list[str] = []
        self._skip_depth: int = 0

    def handle_starttag(
        self,
        tag: str,
        attrs: list[tuple[str, str | None]],
    ) -> None:
        del attrs
        if tag.lower() in {"script", "style"}:
            self._skip_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style"} and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            self.text_parts.append(data)

    def get_data(self) -> str:
        raw_text = "".join(self.text_parts)
        # Collapse multiple spaces and newlines
        cleaned = re.sub(r"\s+", " ", raw_text)
        return html.unescape(cleaned).strip()


def strip_html(html_text: str | None) -> str:
    """Strip HTML tags and unescape entities."""
    if not html_text:
        return ""
    stripper = HTMLStripper()
    stripper.feed(html_text)
    return stripper.get_data()


def clean_url(raw_url: str) -> str:
    """Remove tracking parameters (e.g. utm_*) and fragments from URL."""
    parsed = urllib.parse.urlparse(raw_url)
    query_params = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
    filtered_params = [
        (k, v) for k, v in query_params if not k.lower().startswith("utm_")
    ]
    new_query = urllib.parse.urlencode(filtered_params)
    clean_parsed = parsed._replace(query=new_query, fragment="")
    return urllib.parse.urlunparse(clean_parsed)


class RawArticle(BaseModel):
    """Raw ingested article representation before clustering."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    source_id: uuid.UUID
    title: str = Field(..., min_length=1)
    url: str = Field(..., min_length=1)
    published_at: datetime
    raw_content: str
    summary: str = Field(..., max_length=400)
    region: str = Field(default="global", min_length=2, max_length=16)
    category: str = Field(default="general", min_length=2, max_length=64)


class SourceFetchStatus(BaseModel):
    """Status metadata for a single feed fetch attempt."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    source_id: uuid.UUID
    feed_url: str
    success: bool
    status_code: int | None = None
    articles_count: int = 0
    etag: str | None = None
    last_modified: str | None = None
    not_modified: bool = False
    error_message: str | None = None


class FetchResult(BaseModel):
    """Aggregated output of a concurrent feed fetch operation."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    articles: list[RawArticle] = Field(default_factory=list)
    statuses: list[SourceFetchStatus] = Field(default_factory=list)


class SourceInput(BaseModel):
    """Input parameters for a feed source to fetch."""

    model_config = ConfigDict(from_attributes=True, frozen=True)

    id: uuid.UUID
    feed_url: str
    region: str = Field(default="global", min_length=2, max_length=16)
    category: str = Field(default="general", min_length=2, max_length=64)
    etag: str | None = None
    last_modified: str | None = None


@runtime_checkable
class FeedProvider(Protocol):
    """Protocol defining feed fetching interface."""

    async def fetch(self, sources: Sequence[SourceInput]) -> FetchResult:
        """Fetch RSS and Atom feeds concurrently and return RawArticle objects."""
        ...


class HttpFeedProvider:
    """Concurrent HTTP RSS and Atom feed provider with retries and conditional GET."""

    def __init__(
        self,
        client: httpx.AsyncClient | None = None,
        timeout: float = 10.0,
        concurrency_limit: int = 5,
        max_retries: int = 2,
    ) -> None:
        self._client = client
        self.timeout = timeout
        self.semaphore = asyncio.Semaphore(concurrency_limit)
        self.max_retries = max_retries

    async def fetch(self, sources: Sequence[SourceInput]) -> FetchResult:
        """Fetch multiple sources concurrently. One failing feed never fails batch."""
        if not sources:
            return FetchResult(articles=[], statuses=[])

        # If external client not injected, create scoped client
        owns_client = self._client is None
        client = (
            self._client
            if self._client is not None
            else httpx.AsyncClient(
                timeout=httpx.Timeout(self.timeout),
                follow_redirects=True,
                headers={"User-Agent": "BriefAI-FeedIngester/1.0"},
            )
        )

        try:
            tasks = [self._fetch_single_source(client, src) for src in sources]
            results: Sequence[tuple[list[RawArticle], SourceFetchStatus]] = (
                await asyncio.gather(*tasks, return_exceptions=False)
            )

            all_articles: list[RawArticle] = []
            seen_urls: set[str] = set()
            all_statuses: list[SourceFetchStatus] = []

            for articles, status in results:
                all_statuses.append(status)
                for article in articles:
                    if article.url not in seen_urls:
                        seen_urls.add(article.url)
                        all_articles.append(article)

            return FetchResult(articles=all_articles, statuses=all_statuses)
        finally:
            if owns_client:
                await client.aclose()

    async def _fetch_single_source(
        self,
        client: httpx.AsyncClient,
        source: SourceInput,
    ) -> tuple[list[RawArticle], SourceFetchStatus]:
        """Fetch and parse a single feed with concurrency gating and retries."""
        async with self.semaphore:
            accept_header = (
                "application/rss+xml, application/atom+xml, "
                "application/xml, text/xml"
            )
            headers: dict[str, str] = {"Accept": accept_header}
            if source.etag:
                headers["If-None-Match"] = source.etag
            if source.last_modified:
                headers["If-Modified-Since"] = source.last_modified

            try:
                # 2 retries with exponential backoff on network/transient failures
                retryer = AsyncRetrying(
                    stop=stop_after_attempt(self.max_retries + 1),
                    wait=wait_exponential(multiplier=0.1, min=0.1, max=1.0),
                    retry=retry_if_exception_type(
                        (httpx.TransportError, httpx.TimeoutException)
                    ),
                    reraise=True,
                )

                response: httpx.Response | None = None
                async for attempt in retryer:
                    with attempt:
                        response = await client.get(
                            source.feed_url,
                            headers=headers,
                            timeout=self.timeout,
                        )

                if response is None:
                    raise RuntimeError("No HTTP response received")

                if response.status_code == 304:
                    # Not Modified
                    status = SourceFetchStatus(
                        source_id=source.id,
                        feed_url=source.feed_url,
                        success=True,
                        status_code=304,
                        articles_count=0,
                        etag=source.etag,
                        last_modified=source.last_modified,
                        not_modified=True,
                    )
                    return [], status

                if response.status_code != 200:
                    status = SourceFetchStatus(
                        source_id=source.id,
                        feed_url=source.feed_url,
                        success=False,
                        status_code=response.status_code,
                        articles_count=0,
                        error_message=f"HTTP {response.status_code} received",
                    )
                    return [], status

                # Parse feed in worker thread with feedparser
                feed_bytes = response.content
                parsed_feed = await asyncio.to_thread(feedparser.parse, feed_bytes)

                new_etag = response.headers.get("etag") or source.etag
                new_last_modified = (
                    response.headers.get("last-modified") or source.last_modified
                )

                articles = self._extract_articles(
                    source_id=source.id,
                    feed=parsed_feed,
                    region=source.region,
                    category=source.category,
                )

                status = SourceFetchStatus(
                    source_id=source.id,
                    feed_url=source.feed_url,
                    success=True,
                    status_code=200,
                    articles_count=len(articles),
                    etag=new_etag,
                    last_modified=new_last_modified,
                    not_modified=False,
                )
                return articles, status

            except Exception as exc:
                logger.warning(
                    "feed_fetch_failed",
                    source_id=str(source.id),
                    feed_url=source.feed_url,
                    error=str(exc),
                )
                status = SourceFetchStatus(
                    source_id=source.id,
                    feed_url=source.feed_url,
                    success=False,
                    status_code=None,
                    articles_count=0,
                    error_message=str(exc),
                )
                return [], status

    def _extract_articles(
        self,
        source_id: uuid.UUID,
        feed: feedparser.FeedParserDict,
        region: str = "global",
        category: str = "general",
    ) -> list[RawArticle]:
        """Convert parsed feedparser entries into validated RawArticle instances."""
        articles: list[RawArticle] = []
        entries = getattr(feed, "entries", [])

        for entry in entries:
            # 1. Title
            title = strip_html(getattr(entry, "title", "")).strip()
            if not title:
                continue

            # 2. URL and UTM removal
            raw_url = getattr(entry, "link", "").strip()
            if not raw_url:
                continue
            cleaned_link = clean_url(raw_url)

            # 3. Content and Summary
            content_val = ""
            if hasattr(entry, "content") and entry.content:
                # Atom content list
                content_val = entry.content[0].get("value", "")
            elif hasattr(entry, "summary"):
                content_val = entry.summary
            elif hasattr(entry, "description"):
                content_val = entry.description

            stripped_content = strip_html(content_val)

            # Cut summary to 400 characters max
            summary_raw = (
                getattr(entry, "summary", None)
                or getattr(entry, "description", None)
                or stripped_content
            )
            stripped_summary = strip_html(summary_raw)
            if len(stripped_summary) > 400:
                truncated_summary = stripped_summary[:397].rsplit(" ", 1)[0] + "..."
                if len(truncated_summary) > 400:
                    truncated_summary = stripped_summary[:400]
            else:
                truncated_summary = stripped_summary

            if not truncated_summary:
                truncated_summary = title[:400]

            # 4. UTC Published Date
            published_at = self._parse_published_date(entry)

            articles.append(
                RawArticle(
                    source_id=source_id,
                    title=title,
                    url=cleaned_link,
                    published_at=published_at,
                    raw_content=stripped_content or title,
                    summary=truncated_summary,
                    region=region.strip().lower() or "global",
                    category=category.strip().lower() or "general",
                )
            )

        return articles

    def _parse_published_date(self, entry: feedparser.FeedParserDict) -> datetime:
        """Extract and convert entry date to timezone-aware UTC datetime."""
        for field in ("published_parsed", "updated_parsed", "created_parsed"):
            parsed_tuple = getattr(entry, field, None)
            if parsed_tuple:
                try:
                    timestamp = calendar.timegm(parsed_tuple)
                    return datetime.fromtimestamp(timestamp, tz=UTC)
                except Exception:
                    pass

        # If date tuple missing or unparseable, default to current UTC
        return datetime.now(UTC)
