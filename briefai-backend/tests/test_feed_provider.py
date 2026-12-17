"""Unit tests for FeedProvider using respx fixtures without real network access."""

import uuid
from datetime import UTC

import httpx
import pytest
import respx

from briefai.providers.feed_provider import (
    HttpFeedProvider,
    SourceInput,
    clean_url,
    strip_html,
)

LONG_DESC = "Electric grid modernization has surpassed initial targets. " * 8

SAMPLE_RSS_XML = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Global Tech Wire</title>
    <link>https://techwire.example.com</link>
    <description>Latest technology updates</description>
    <item>
      <title><![CDATA[New Quantum Processor <b class="hl">Announced</b>]]></title>
      <link>https://techwire.example.com/quantum?utm_source=rss&amp;id=q1</link>
      <description><![CDATA[<p>Chip breakdown.</p>]]></description>
      <pubDate>Mon, 03 Nov 2026 14:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Clean Energy Transition Accelerates</title>
      <link>https://techwire.example.com/energy?topic=renewables</link>
      <description>{LONG_DESC}</description>
      <pubDate>Mon, 03 Nov 2026 15:30:00 GMT</pubDate>
    </item>
  </channel>
</rss>"""

SAMPLE_ATOM_XML = """<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Scientific Dispatches</title>
  <link href="https://science.example.com/atom"/>
  <updated>2026-11-03T16:00:00Z</updated>
  <entry>
    <title>Deep Sea Exploration Reveals New Organisms</title>
    <link href="https://science.example.com/deep-sea?utm_content=hero&amp;session=xyz"/>
    <id>urn:uuid:12345</id>
    <updated>2026-11-03T15:45:00Z</updated>
    <summary type="html">&lt;div&gt;Submersible drones.&lt;/div&gt;</summary>
    <content type="html"><![CDATA[<p>Full biological classification.</p>]]></content>
  </entry>
</feed>"""

SAMPLE_DUPLICATES_RSS_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Duplicate Feed</title>
    <item>
      <title>Article Variant Alpha</title>
      <link>https://example.com/story-100?utm_source=twitter</link>
      <description>First duplicate variant.</description>
      <pubDate>Mon, 03 Nov 2026 10:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Article Variant Beta</title>
      <link>https://example.com/story-100?utm_source=newsletter&amp;utm_medium=email</link>
      <description>Second duplicate variant with same base URL.</description>
      <pubDate>Mon, 03 Nov 2026 10:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>"""

MALFORMED_XML = """<rss version="2.0"><channel><title>Incomplete"""


def test_html_stripper_utility() -> None:
    """HTML tags and script/style blocks must be stripped and entities unescaped."""
    raw = (
        "<style>.ad{display:none}</style><script>alert(1)</script>"
        "<p>Hello <b>World</b>! &amp; welcome &lt;here&gt;</p>"
    )
    cleaned = strip_html(raw)
    assert cleaned == "Hello World! & welcome <here>"
    assert "alert(1)" not in cleaned
    assert strip_html(None) == ""


def test_clean_url_strips_utm_parameters() -> None:
    """Tracking parameters starting with utm_ must be stripped from URLs."""
    dirty = "https://example.com/news?utm_source=x&id=42&utm_medium=feed&topic=ai#section"
    cleaned = clean_url(dirty)
    assert "utm_source" not in cleaned
    assert "utm_medium" not in cleaned
    assert cleaned == "https://example.com/news?id=42&topic=ai"


@pytest.mark.asyncio
@respx.mock
async def test_fetch_valid_rss_feed() -> None:
    """Valid RSS feed parses items, cleans URLs, strips HTML, and sets UTC date."""
    feed_url = "https://techwire.example.com/rss"
    headers = {
        "ETag": '"etag-rss-1"',
        "Last-Modified": "Mon, 03 Nov 2026 14:00:00 GMT",
    }
    respx.get(feed_url).mock(
        return_value=httpx.Response(200, text=SAMPLE_RSS_XML, headers=headers)
    )

    source_id = uuid.uuid4()
    source = SourceInput(
        id=source_id,
        feed_url=feed_url,
        region="pk",
        category="tech",
    )

    provider = HttpFeedProvider()
    result = await provider.fetch([source])

    assert len(result.statuses) == 1
    status = result.statuses[0]
    assert status.success is True
    assert status.status_code == 200
    assert status.articles_count == 2
    assert status.etag == '"etag-rss-1"'

    assert len(result.articles) == 2
    a1, a2 = result.articles

    # First article assertions
    assert a1.source_id == source_id
    assert a1.title == "New Quantum Processor Announced"
    assert a1.url == "https://techwire.example.com/quantum?id=q1"
    assert a1.region == "pk"
    assert a1.category == "tech"
    assert "utm_source" not in a1.url
    assert "<b" not in a1.summary
    assert "Chip breakdown." in a1.summary
    assert a1.published_at.tzinfo == UTC
    assert a1.published_at.year == 2026

    # Second article summary truncation assertions
    assert len(a2.summary) <= 400
    assert a2.url == "https://techwire.example.com/energy?topic=renewables"


@pytest.mark.asyncio
@respx.mock
async def test_fetch_valid_atom_feed() -> None:
    """Valid Atom feed must parse entries and UTC timestamps correctly."""
    feed_url = "https://science.example.com/atom"
    respx.get(feed_url).mock(return_value=httpx.Response(200, text=SAMPLE_ATOM_XML))

    source_id = uuid.uuid4()
    source = SourceInput(id=source_id, feed_url=feed_url)

    provider = HttpFeedProvider()
    result = await provider.fetch([source])

    assert len(result.statuses) == 1
    assert result.statuses[0].success is True
    assert len(result.articles) == 1

    art = result.articles[0]
    assert art.title == "Deep Sea Exploration Reveals New Organisms"
    assert art.url == "https://science.example.com/deep-sea?session=xyz"
    assert "utm_content" not in art.url
    assert "Submersible drones" in art.summary
    assert art.published_at.tzinfo == UTC


@pytest.mark.asyncio
@respx.mock
async def test_fetch_handles_404_without_failing_batch() -> None:
    """A 404 response records failure on that source without failing other feeds."""
    good_url = "https://good.example.com/feed"
    bad_url = "https://missing.example.com/feed"

    respx.get(good_url).mock(return_value=httpx.Response(200, text=SAMPLE_ATOM_XML))
    respx.get(bad_url).mock(return_value=httpx.Response(404, text="Not Found"))

    src1 = SourceInput(id=uuid.uuid4(), feed_url=good_url)
    src2 = SourceInput(id=uuid.uuid4(), feed_url=bad_url)

    provider = HttpFeedProvider()
    result = await provider.fetch([src1, src2])

    assert len(result.statuses) == 2
    status_good = next(s for s in result.statuses if s.source_id == src1.id)
    status_bad = next(s for s in result.statuses if s.source_id == src2.id)

    assert status_good.success is True
    assert status_good.status_code == 200
    assert status_bad.success is False
    assert status_bad.status_code == 404

    # Articles from good source are still preserved
    assert len(result.articles) == 1


@pytest.mark.asyncio
@respx.mock
async def test_fetch_handles_timeout_and_retries() -> None:
    """Timeout exceptions must trigger retries and record failure without halting."""
    timeout_url = "https://timeout.example.com/rss"
    respx.get(timeout_url).mock(side_effect=httpx.ReadTimeout("Connection timed out"))

    src = SourceInput(id=uuid.uuid4(), feed_url=timeout_url)

    # Fast retries for unit testing
    provider = HttpFeedProvider(timeout=0.5, max_retries=2)
    result = await provider.fetch([src])

    assert len(result.statuses) == 1
    status = result.statuses[0]
    assert status.success is False
    assert status.status_code is None
    assert "timed out" in (status.error_message or "").lower()
    assert len(result.articles) == 0


@pytest.mark.asyncio
@respx.mock
async def test_fetch_handles_malformed_xml() -> None:
    """Malformed XML must be handled gracefully by worker thread parsing."""
    malformed_url = "https://broken.example.com/rss"
    respx.get(malformed_url).mock(return_value=httpx.Response(200, text=MALFORMED_XML))

    src = SourceInput(id=uuid.uuid4(), feed_url=malformed_url)
    provider = HttpFeedProvider()
    result = await provider.fetch([src])

    assert len(result.statuses) == 1
    assert result.statuses[0].success is True
    assert result.statuses[0].articles_count == 0
    assert len(result.articles) == 0


@pytest.mark.asyncio
@respx.mock
async def test_fetch_deduplicates_duplicate_items() -> None:
    """Items resolving to the same cleaned URL must be deduplicated in articles."""
    dup_url = "https://dup.example.com/rss"
    respx.get(dup_url).mock(
        return_value=httpx.Response(200, text=SAMPLE_DUPLICATES_RSS_XML)
    )

    src = SourceInput(id=uuid.uuid4(), feed_url=dup_url)
    provider = HttpFeedProvider()
    result = await provider.fetch([src])

    assert len(result.statuses) == 1
    assert result.statuses[0].articles_count == 2
    assert len(result.articles) == 1
    assert result.articles[0].url == "https://example.com/story-100"


@pytest.mark.asyncio
@respx.mock
async def test_fetch_conditional_get_304_not_modified() -> None:
    """ETag and Last-Modified headers must trigger conditional GET and handle 304."""
    feed_url = "https://cached.example.com/rss"
    respx.get(feed_url).mock(return_value=httpx.Response(304))

    src = SourceInput(
        id=uuid.uuid4(),
        feed_url=feed_url,
        etag='"abc-123"',
        last_modified="Sun, 02 Nov 2026 12:00:00 GMT",
    )

    provider = HttpFeedProvider()
    result = await provider.fetch([src])

    assert len(result.statuses) == 1
    status = result.statuses[0]
    assert status.success is True
    assert status.status_code == 304
    assert status.not_modified is True
    assert status.articles_count == 0
    assert len(result.articles) == 0


@pytest.mark.asyncio
async def test_fetch_empty_sources_list() -> None:
    """Fetching empty sources list returns empty result immediately."""
    provider = HttpFeedProvider()
    result = await provider.fetch([])
    assert len(result.articles) == 0
    assert len(result.statuses) == 0
