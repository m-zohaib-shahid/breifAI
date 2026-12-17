import { Briefing, Chapter, SupportedLanguage, SupportedRegion } from '../types/briefing';

export type VerificationVerdict = 'supported' | 'mixed' | 'outdated' | 'unconfirmed';

export interface CitedSource {
  title: string;
  url: string;
  domain: string;
}

export interface LiveCoverageArticle {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string | null;
}

export interface VerificationResult {
  verdict: VerificationVerdict;
  summary: string;
  keyFacts: string[];
  sources: CitedSource[];
  checkedAt: string;
}

export interface IndependentOutletLink {
  id: string;
  name: string;
  role: string;
  url: string;
}

const VERIFIABLE_CATEGORIES = new Set<Chapter['category']>([
  'news',
  'custom',
  'markets',
  'weather',
]);

export function isVerifiableCategory(category: Chapter['category']): boolean {
  return VERIFIABLE_CATEGORIES.has(category);
}

const VERIFIABLE_PRIORITY: ReadonlyArray<Chapter['category']> = [
  'news',
  'custom',
  'markets',
  'weather',
];

const QUERY_STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'around', 'as', 'at', 'by', 'conditions', 'down',
  'fast', 'for', 'from', 'in', 'into', 'is', 'key', 'latest', 'local', 'major',
  'mild', 'morning', 'near', 'new', 'of', 'on', 'or', 'our', 'over', 'quick',
  'recent', 'smooth', 'steady', 'that', 'the', 'their', 'this', 'to', 'today',
  'todays', 'top', 'up', 'update', 'updates', 'with', 'your',
]);

export function getVerifiableChapters(briefing: Briefing | null): Chapter[] {
  if (!briefing) return [];
  return briefing.chapters.filter((ch) => isVerifiableCategory(ch.category));
}

export function getDefaultVerifiableChapter(briefing: Briefing | null): Chapter | null {
  const chapters = getVerifiableChapters(briefing);
  if (chapters.length === 0) return null;
  for (const category of VERIFIABLE_PRIORITY) {
    const match = chapters.find((ch) => ch.category === category);
    if (match) return match;
  }
  return chapters[0];
}

export function getChapterSpokenText(briefing: Briefing, chapterId: string): string {
  return briefing.transcript
    .filter((seg) => seg.chapterId === chapterId)
    .map((seg) => seg.text)
    .join(' ')
    .trim();
}

export function buildSearchQueryFromClaim(rawClaim: string, fallbackTitle = ''): string {
  const cleaned = (rawClaim || fallbackTitle)
    .replace(/[“”"'—–•·()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned.split(' ').slice(0, 12).join(' ');
  return words.slice(0, 110).trim();
}

function extractSharpKeywords(text: string, maxWords = 5): string {
  const primaryClause = text.split(/[;|—–•]/)[0] ?? text;
  const cleaned = primaryClause
    .replace(/\d+(?:\.\d+)?\s*(?:%|°\s*[cf]|percent)/gi, ' ')
    .replace(/\$\s*\d[\d,]*(?:\.\d+)?[kmb]?/gi, ' ')
    .replace(/[“”"'()[\]{},.:!?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const tokens = cleaned.split(' ');
  const filtered = tokens.filter((token) => {
    const normalized = token.toLowerCase().replace(/’|'/g, '');
    if (normalized.length <= 1) return false;
    return !QUERY_STOP_WORDS.has(normalized);
  });

  const chosen = filtered.length >= 2 ? filtered : tokens;
  return chosen.slice(0, maxWords).join(' ').trim();
}

export function buildChapterSearchQuery(briefing: Briefing, chapter: Chapter): string {
  const regionLabel =
    briefing.countryCode === 'pk'
      ? 'Pakistan'
      : briefing.countryCode === 'us'
        ? 'US'
        : '';

  if (chapter.category === 'weather') {
    const rawCity = briefing.weatherSnapshot?.location?.trim() || '';
    const city = rawCity.split(',')[0]?.trim() || rawCity;
    if (city) {
      return briefing.language === 'ur' ? `${city} موسم forecast` : `${city} weather forecast today`;
    }
    return 'weather forecast today';
  }

  if (chapter.category === 'markets') {
    const combined = `${chapter.title} ${chapter.summary}`;
    if (briefing.countryCode === 'pk' || /\b(psx|kse|pkr|sbp)\b/i.test(combined)) {
      return 'PSX KSE-100 Pakistan stock market today';
    }
    if (/s&p|nasdaq|bitcoin/i.test(combined)) {
      return 'S&P 500 Nasdaq Bitcoin market today';
    }
    const keywords = extractSharpKeywords(chapter.summary, 4);
    return `${keywords || 'stock'} market today`.trim();
  }

  if (chapter.category === 'custom') {
    const titleClean = chapter.title.replace(/&/g, ' ').replace(/\s+/g, ' ').trim();
    const isGenericTitle = /^(your topics|custom|focus|deep dive|special)/i.test(titleClean);
    if (!isGenericTitle && titleClean.length >= 2) {
      return [titleClean, regionLabel, 'news'].filter(Boolean).join(' ').slice(0, 100);
    }
    const firstTopic = briefing.customTopics?.[0]?.trim();
    if (firstTopic) {
      return [firstTopic, regionLabel, 'news'].filter(Boolean).join(' ').slice(0, 100);
    }
  }

  const firstClause = chapter.summary.split(/\s+and\s+|,/i)[0] ?? chapter.summary;
  const firstClauseKeywords = extractSharpKeywords(firstClause, 4);
  const fullKeywords = extractSharpKeywords(chapter.summary, 5);
  const base = firstClauseKeywords.split(' ').length >= 2 ? firstClauseKeywords : fullKeywords;

  if (!base) {
    return buildSearchQueryFromClaim(chapter.summary, chapter.title);
  }

  if (
    regionLabel &&
    !base.toLowerCase().includes(regionLabel.toLowerCase()) &&
    briefing.language !== 'ur'
  ) {
    return `${base} ${regionLabel}`.slice(0, 100);
  }

  return base.slice(0, 100);
}

export function buildIndependentOutletLinks(
  query: string,
  region: SupportedRegion,
  language: SupportedLanguage
): IndependentOutletLink[] {
  const trimmed = query.trim();
  const encoded = encodeURIComponent(trimmed || 'latest world news');
  const isPakistan = region === 'pk' || language === 'ur';

  const links: IndependentOutletLink[] = [
    {
      id: 'google-news',
      name: 'Google News',
      role: 'Multiple outlets',
      url: `https://news.google.com/search?q=${encoded}`,
    },
    {
      id: 'reuters',
      name: 'Reuters',
      role: 'Wire service',
      url: `https://www.reuters.com/site-search/?query=${encoded}`,
    },
    {
      id: 'ap-news',
      name: 'AP News',
      role: 'Wire service',
      url: `https://apnews.com/search?q=${encoded}`,
    },
    {
      id: 'bbc',
      name: 'BBC',
      role: 'Global news',
      url: `https://www.bbc.co.uk/search?q=${encoded}`,
    },
    {
      id: 'fact-check-explorer',
      name: 'Fact Check',
      role: 'Verified claims',
      url: `https://toolbox.google.com/factcheck/explorer/search/${encoded}`,
    },
  ];

  if (isPakistan) {
    links.push(
      {
        id: 'dawn',
        name: 'Dawn',
        role: 'Pakistan news',
        url: `https://news.google.com/search?q=${encodeURIComponent(`site:dawn.com ${trimmed}`)}`,
      },
      {
        id: 'soch-fact-check',
        name: 'Soch',
        role: 'Pakistan fact-check',
        url: `https://news.google.com/search?q=${encodeURIComponent(`site:sochfactcheck.com ${trimmed}`)}`,
      }
    );
  }

  return links;
}

export function getSafeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function fetchLiveNewsCoverage(
  params: {
    query: string;
    region: SupportedRegion;
    language: SupportedLanguage;
  },
  signal?: AbortSignal
): Promise<LiveCoverageArticle[]> {
  const qs = new URLSearchParams({
    q: params.query.trim(),
    region: params.region,
    language: params.language,
  });
  const response = await fetch(`/api/news-coverage?${qs.toString()}`, { signal });
  const data = (await response.json().catch(() => ({}))) as {
    articles?: LiveCoverageArticle[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Could not load recent headlines right now.');
  }
  return Array.isArray(data.articles)
    ? data.articles
        .map((item) => {
          const safeUrl = item && typeof item.url === 'string' ? getSafeExternalUrl(item.url) : null;
          if (!safeUrl || typeof item.title !== 'string' || !item.title.trim()) return null;
          return {
            title: item.title.trim(),
            url: safeUrl,
            publisher: typeof item.publisher === 'string' && item.publisher.trim() ? item.publisher.trim() : 'News',
            publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : null,
          };
        })
        .filter((item): item is LiveCoverageArticle => item !== null)
    : [];
}

export async function verifyStoryOnline(
  payload: {
    claim: string;
    title?: string;
    region: SupportedRegion;
    language: SupportedLanguage;
  },
  signal?: AbortSignal
): Promise<VerificationResult> {
  const response = await fetch('/api/verify-story', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as Partial<VerificationResult> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : 'Could not verify this story right now. Please try again.'
    );
  }

  const safeSources: CitedSource[] = Array.isArray(data.sources)
    ? data.sources
        .map((src) => {
          const safeUrl = src && typeof src.url === 'string' ? getSafeExternalUrl(src.url) : null;
          if (!safeUrl) return null;
          return {
            title: typeof src.title === 'string' && src.title.trim() ? src.title.trim() : safeUrl,
            url: safeUrl,
            domain:
              typeof src.domain === 'string' && src.domain.trim()
                ? src.domain.trim()
                : new URL(safeUrl).hostname.replace(/^www\./i, ''),
          };
        })
        .filter((item): item is CitedSource => item !== null)
    : [];

  return {
    verdict:
      data.verdict === 'supported' ||
      data.verdict === 'mixed' ||
      data.verdict === 'outdated' ||
      data.verdict === 'unconfirmed'
        ? data.verdict
        : 'unconfirmed',
    summary:
      typeof data.summary === 'string' && data.summary.trim()
        ? data.summary.trim()
        : 'Compare this story against the sources below.',
    keyFacts: Array.isArray(data.keyFacts)
      ? data.keyFacts.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [],
    sources: safeSources,
    checkedAt: typeof data.checkedAt === 'string' ? data.checkedAt : new Date().toISOString(),
  };
}
