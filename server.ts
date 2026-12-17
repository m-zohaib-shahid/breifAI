import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const RATE_WINDOW_MS = 60_000;
const VERIFY_RATE_LIMIT = 20;
const COVERAGE_RATE_LIMIT = 45;
const VERIFY_TIMEOUT_MS = 14_000;
const RSS_TIMEOUT_MS = 8_000;

type SupportedRegion = 'global' | 'us' | 'pk';
type SupportedLanguage = 'en' | 'ur';
type VerificationVerdict = 'supported' | 'mixed' | 'outdated' | 'unconfirmed';

interface CitedSource {
  title: string;
  url: string;
  domain: string;
}

interface LiveCoverageArticle {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string | null;
}

const VALID_REGIONS = new Set<SupportedRegion>(['global', 'us', 'pk']);
const VALID_LANGUAGES = new Set<SupportedLanguage>(['en', 'ur']);
const VALID_VERDICTS = new Set<VerificationVerdict>([
  'supported',
  'mixed',
  'outdated',
  'unconfirmed',
]);

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'igsh',
]);

const ipRequestLog = new Map<string, number[]>();

function isRateLimited(bucketKey: string, limit: number): boolean {
  const now = Date.now();
  const timestamps = (ipRequestLog.get(bucketKey) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= limit) {
    ipRequestLog.set(bucketKey, timestamps);
    return true;
  }
  timestamps.push(now);
  ipRequestLog.set(bucketKey, timestamps);

  if (ipRequestLog.size > 500) {
    for (const [key, list] of ipRequestLog.entries()) {
      const fresh = list.filter((t) => now - t < RATE_WINDOW_MS);
      if (fresh.length === 0) {
        ipRequestLog.delete(key);
      } else {
        ipRequestLog.set(key, fresh);
      }
    }
  }
  return false;
}

function sanitizeHttpUrl(raw: string): { url: string; domain: string } | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (key.toLowerCase().startsWith('utm_') || TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    const domain = parsed.hostname.replace(/^www\./i, '');
    return { url: parsed.toString(), domain };
  } catch {
    return null;
  }
}

function parseVerificationOutput(rawText: string): {
  verdict: VerificationVerdict;
  summary: string;
  keyFacts: string[];
} {
  const text = rawText.trim();
  const verdictMatch = text.match(/^VERDICT:\s*([a-z_]+)/im);
  const rawVerdict = (verdictMatch?.[1] ?? '').toLowerCase() as VerificationVerdict;
  const verdict: VerificationVerdict = VALID_VERDICTS.has(rawVerdict)
    ? rawVerdict
    : 'unconfirmed';

  const summaryMatch = text.match(/SUMMARY:\s*([\s\S]*?)(?=\nKEY_FACTS:|$)/i);
  const summary = (summaryMatch?.[1] ?? text)
    .replace(/^VERDICT:.*$/im, '')
    .replace(/\s+/g, ' ')
    .trim();

  const factsSection = text.match(/KEY_FACTS:\s*([\s\S]*)$/i)?.[1] ?? '';
  const keyFacts = factsSection
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•\d.)]+\s*/, '').trim())
    .filter((line) => line.length >= 6)
    .slice(0, 3);

  return {
    verdict,
    summary:
      summary ||
      'Review the cited reports below to compare this claim with the latest published coverage.',
    keyFacts,
  };
}

function decodeXmlText(raw: string): string {
  const unwrapped = raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, '$1');
  const stripped = unwrapped.replace(/<[^>]*>/g, ' ');
  return stripped
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => {
      const num = Number.parseInt(code, 10);
      return Number.isFinite(num) && num >= 32 && num <= 0x10ffff ? String.fromCodePoint(num) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const num = Number.parseInt(hex, 16);
      return Number.isFinite(num) && num >= 32 && num <= 0x10ffff ? String.fromCodePoint(num) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseGoogleNewsRss(xml: string, maxItems = 5): LiveCoverageArticle[] {
  const articles: LiveCoverageArticle[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  const candidateLimit = Math.max(maxItems * 3, 15);

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null && articles.length < candidateLimit) {
    const block = match[1] ?? '';
    const rawTitle = block.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '';
    const rawLink = block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? '';
    const rawSource = block.match(/<source\b[^>]*>([\s\S]*?)<\/source>/i)?.[1] ?? '';
    const rawPubDate = block.match(/<pubDate\b[^>]*>([\s\S]*?)<\/pubDate>/i)?.[1] ?? '';

    const safe = sanitizeHttpUrl(decodeXmlText(rawLink));
    if (!safe || seenUrls.has(safe.url)) continue;

    let title = decodeXmlText(rawTitle);
    const publisher = decodeXmlText(rawSource) || safe.domain;
    if (publisher && title.endsWith(` - ${publisher}`)) {
      title = title.slice(0, -(publisher.length + 3)).trim();
    }
    if (!title) continue;

    const titleKey = title.toLowerCase();
    if (seenTitles.has(titleKey)) continue;

    let publishedAt: string | null = null;
    if (rawPubDate) {
      const parsedDate = new Date(decodeXmlText(rawPubDate));
      if (!Number.isNaN(parsedDate.getTime())) {
        publishedAt = parsedDate.toISOString();
      }
    }

    seenUrls.add(safe.url);
    seenTitles.add(titleKey);
    articles.push({ title, url: safe.url, publisher, publishedAt });
  }

  articles.sort((a, b) => {
    const timeA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const timeB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return timeB - timeA;
  });

  return articles.slice(0, maxItems);
}

async function handleNewsCoverage(req: Request, res: Response): Promise<void> {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(`cov:${clientIp}`, COVERAGE_RATE_LIMIT)) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    return;
  }

  const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 160);
  if (query.length < 2) {
    res.status(400).json({ error: 'Please provide a search topic.' });
    return;
  }

  const region: SupportedRegion = VALID_REGIONS.has(req.query.region as SupportedRegion)
    ? (req.query.region as SupportedRegion)
    : 'global';
  const language: SupportedLanguage = VALID_LANGUAGES.has(req.query.language as SupportedLanguage)
    ? (req.query.language as SupportedLanguage)
    : 'en';

  const localeParams =
    language === 'ur'
      ? 'hl=ur&gl=PK&ceid=PK:ur'
      : region === 'pk'
        ? 'hl=en-PK&gl=PK&ceid=PK:en'
        : 'hl=en-US&gl=US&ceid=US:en';

  const feedUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${localeParams}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RSS_TIMEOUT_MS);

  try {
    const response = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'BriefAI-NewsReader/1.0' },
    });
    clearTimeout(timer);

    if (!response.ok) {
      res.status(502).json({ error: 'Could not load recent headlines right now.' });
      return;
    }

    const xml = await response.text();
    const articles = parseGoogleNewsRss(xml, 5);
    res.setHeader('Cache-Control', 'private, max-age=180');
    res.json({ articles, fetchedAt: new Date().toISOString() });
  } catch {
    clearTimeout(timer);
    res.status(504).json({ error: 'Loading recent headlines timed out. Use the newsroom links below.' });
  }
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: VERIFY_TIMEOUT_MS - 1_000,
    },
  });
}

function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as { status?: unknown; code?: unknown };
  if (typeof record.status === 'number') return record.status;
  if (typeof record.code === 'number') return record.code;
  return undefined;
}

async function handleVerifyStory(req: Request, res: Response): Promise<void> {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(`ver:${clientIp}`, VERIFY_RATE_LIMIT)) {
    res.status(429).json({
      error: 'Too many checks in a short time. Please wait a minute and try again.',
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const claim = typeof body.claim === 'string' ? body.claim.trim().replace(/\s+/g, ' ') : '';
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
  const region: SupportedRegion = VALID_REGIONS.has(body.region as SupportedRegion)
    ? (body.region as SupportedRegion)
    : 'global';
  const language: SupportedLanguage = VALID_LANGUAGES.has(body.language as SupportedLanguage)
    ? (body.language as SupportedLanguage)
    : 'en';

  if (claim.length < 5 || claim.length > 800) {
    res.status(400).json({
      error: 'Please enter a claim between 5 and 800 characters to verify.',
    });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Live source verification is currently unavailable. Use the newsroom links below to check directly.',
    });
    return;
  }

  const regionName =
    region === 'pk' ? 'Pakistan' : region === 'us' ? 'United States' : 'Global';
  const todayIso = new Date().toISOString().slice(0, 10);

  const systemInstruction = [
    'You are an impartial, careful news fact-checker.',
    `Today is ${todayIso}. Use live web search to check the claim against credible, recent reporting (such as Reuters, AP, BBC, official agencies, and reputable regional outlets like Dawn for Pakistan).`,
    'Never invent facts, statistics, or URLs. If numbers like market prices, temperatures, or percentages differ from current reporting, say so clearly and pick "outdated" or "mixed".',
    'Never mention AI models, prompts, or search tools in your response.',
    language === 'ur'
      ? 'Write SUMMARY and KEY_FACTS in clear, natural Urdu. Keep the field labels VERDICT:, SUMMARY:, KEY_FACTS: and the verdict keyword strictly in English.'
      : 'Write SUMMARY and KEY_FACTS in crisp, plain English.',
    'Reply strictly using this exact format:',
    'VERDICT: supported | mixed | outdated | unconfirmed',
    'SUMMARY: <2 short sentences explaining what current independent reporting says>',
    'KEY_FACTS:',
    '- <short verified detail 1>',
    '- <short verified detail 2>',
    '- <short verified detail 3>',
  ].join('\n');

  const userPrompt = [
    title ? `Story topic: ${title}` : null,
    `Region focus: ${regionName}`,
    `Claim to check: "${claim}"`,
  ]
    .filter(Boolean)
    .join('\n');

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const interactionPromise = ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: userPrompt,
      system_instruction: systemInstruction,
      tools: [{ type: 'google_search' }],
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error('VERIFY_TIMEOUT'));
      }, VERIFY_TIMEOUT_MS);
    });

    const interaction = await Promise.race([interactionPromise, timeoutPromise]);
    if (timeoutId) clearTimeout(timeoutId);

    const outputText = interaction.output_text ?? '';
    const parsed = parseVerificationOutput(outputText);

    const sourcesByUrl = new Map<string, CitedSource>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                const safe = sanitizeHttpUrl(ann.url);
                if (safe && !sourcesByUrl.has(safe.url)) {
                  const cleanTitle = (ann.title ?? '').trim() || safe.domain;
                  sourcesByUrl.set(safe.url, {
                    title: cleanTitle,
                    url: safe.url,
                    domain: safe.domain,
                  });
                }
              }
            }
          }
        }
      }
    }

    res.json({
      verdict: parsed.verdict,
      summary: parsed.summary,
      keyFacts: parsed.keyFacts,
      sources: Array.from(sourcesByUrl.values()).slice(0, 5),
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    if (timeoutId) clearTimeout(timeoutId);
    const message = error instanceof Error ? error.message : '';
    const status = getErrorStatus(error);

    if (message === 'VERIFY_TIMEOUT') {
      res.status(504).json({
        error: 'The check took too long to respond. Try again or use the newsroom links below.',
      });
      return;
    }
    if (status === 429 || status === 503 || /RESOURCE_EXHAUSTED|high demand|429/i.test(message)) {
      res.status(status === 503 ? 503 : 429).json({
        error: 'Summary check is taking a short break. You can compare the live headlines below right away.',
      });
      return;
    }
    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
      res.status(503).json({
        error: 'Live source verification is unavailable right now. Use the newsroom links below.',
      });
      return;
    }
    res.status(502).json({
      error: 'Could not reach live sources right now. Please try again in a moment.',
    });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/news-coverage', (req, res) => {
    void handleNewsCoverage(req, res);
  });

  app.post('/api/verify-story', (req, res) => {
    void handleVerifyStory(req, res);
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(rootDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    process.stdout.write(`BriefAI server listening on http://0.0.0.0:${PORT}\n`);
  });
}

void startServer();
