import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeCdata(raw: string): string {
  const unwrapped = raw.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '');
  return decodeHtmlEntities(unwrapped);
}

function normalizeSafeUrl(rawHref: string): string | null {
  let candidate = decodeHtmlEntities(rawHref);
  if (candidate.startsWith('//')) candidate = `https:${candidate}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.hostname.includes('duckduckgo.com') && parsed.searchParams.get('uddg')) {
      const target = parsed.searchParams.get('uddg')!;
      const inner = new URL(target);
      if (inner.protocol === 'https:' || inner.protocol === 'http:') {
        return inner.toString();
      }
      return null;
    }
    if (parsed.hostname.includes('bing.com') && parsed.searchParams.get('url')) {
      const target = parsed.searchParams.get('url')!;
      const inner = new URL(target);
      if (inner.protocol === 'https:' || inner.protocol === 'http:') {
        return inner.toString();
      }
      return null;
    }
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function extractXmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? match[1] : '';
}

async function searchBingNewsRss(query: string): Promise<WebSearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=en-US&setlang=en`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 4);
    const results: WebSearchResult[] = [];
    for (const m of items) {
      const block = m[1];
      const rawTitle = decodeCdata(extractXmlTag(block, 'title'));
      const source = decodeCdata(extractXmlTag(block, 'News:Source'));
      const safeUrl = normalizeSafeUrl(decodeCdata(extractXmlTag(block, 'link')));
      const desc = decodeCdata(extractXmlTag(block, 'description'));
      const pubDate = decodeCdata(extractXmlTag(block, 'pubDate'));
      if (safeUrl && rawTitle) {
        const title = source && !rawTitle.includes(source) ? `${rawTitle} — ${source}` : rawTitle;
        const snippet = [desc, pubDate ? `(${pubDate.replace(/\s+\d\d:\d\d:\d\d\s+GMT$/i, '')})` : '']
          .filter(Boolean)
          .join(' ');
        results.push({ title, url: safeUrl, snippet });
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchGoogleNewsRss(query: string): Promise<WebSearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 4);
    const results: WebSearchResult[] = [];
    for (const m of items) {
      const block = m[1];
      const title = decodeCdata(extractXmlTag(block, 'title'));
      const safeUrl = normalizeSafeUrl(decodeCdata(extractXmlTag(block, 'link')));
      const pubDate = decodeCdata(extractXmlTag(block, 'pubDate'));
      const desc = decodeCdata(extractXmlTag(block, 'description'));
      if (safeUrl && title) {
        const cleanDesc = desc && desc !== title ? desc : '';
        const snippet = [cleanDesc, pubDate ? `Published: ${pubDate.replace(/\s+\d\d:\d\d:\d\d\s+GMT$/i, '')}` : '']
          .filter(Boolean)
          .join(' ');
        results.push({ title, url: safeUrl, snippet });
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchDuckDuckGoInstantAnswer(query: string): Promise<WebSearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      AbstractSource?: string;
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
    };
    const results: WebSearchResult[] = [];
    if (data.AbstractText && data.AbstractURL) {
      const safeUrl = normalizeSafeUrl(data.AbstractURL);
      if (safeUrl) {
        results.push({
          title: `${data.Heading || query}${data.AbstractSource ? ` — ${data.AbstractSource}` : ''}`,
          url: safeUrl,
          snippet: data.AbstractText.slice(0, 320),
        });
      }
    }
    for (const topic of data.RelatedTopics || []) {
      if (results.length >= 2) break;
      if (topic.Text && topic.FirstURL) {
        const safeUrl = normalizeSafeUrl(topic.FirstURL);
        if (safeUrl) {
          results.push({
            title: topic.Text.split(' - ')[0].slice(0, 90),
            url: safeUrl,
            snippet: topic.Text.slice(0, 240),
          });
        }
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikipedia(query: string): Promise<WebSearchResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=3&format=json`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    return (data.query?.search || [])
      .filter((item) => item.title)
      .map((item) => ({
        title: `${item.title} — Wikipedia`,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent((item.title || '').replace(/ /g, '_'))}`,
        snippet: decodeHtmlEntities(item.snippet || ''),
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function freeWebSearch(query: string): Promise<WebSearchResult[]> {
  const [bingNews, googleNews, ddgInstant, wiki] = await Promise.all([
    searchBingNewsRss(query),
    searchGoogleNewsRss(query),
    searchDuckDuckGoInstantAnswer(query),
    searchWikipedia(query),
  ]);
  const merged: WebSearchResult[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const pushUnique = (item: WebSearchResult) => {
    const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!seenUrls.has(item.url) && !seenTitles.has(normTitle)) {
      seenUrls.add(item.url);
      seenTitles.add(normTitle);
      merged.push(item);
    }
  };
  for (const item of [
    ...ddgInstant.slice(0, 1),
    ...bingNews.slice(0, 3),
    ...googleNews.slice(0, 3),
    ...wiki.slice(0, 2),
    ...ddgInstant.slice(1),
    ...bingNews.slice(3),
    ...googleNews.slice(3),
  ]) {
    pushUnique(item);
    if (merged.length >= 8) break;
  }
  return merged;
}

function sanitizeSvg(raw: string): string {
  let svg = raw.trim();
  const fenced = svg.match(/```(?:svg|xml|html)?\s*([\s\S]*?)```/i);
  if (fenced) svg = fenced[1].trim();
  const start = svg.search(/<svg[\s>]/i);
  const end = svg.lastIndexOf('</svg>');
  if (start === -1 || end === -1) {
    throw new Error('Could not generate a valid SVG illustration. Try describing it more clearly.');
  }
  svg = svg.slice(start, end + 6);

  // Remove any potentially unsafe tags or handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/(href|xlink:href)\s*=\s*["']https?:\/\/[^"']*["']/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.toLowerCase().includes('quota');
}

async function runInteractionWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<typeof ai.interactions.create>[0], 'model' | 'stream'>,
  preferredModel = 'gemini-3.5-flash-lite',
) {
  const attempts: Array<{ model: string; stripTools?: boolean; lowThinking?: boolean }> = [
    { model: preferredModel, stripTools: false },
  ];
  if ('tools' in params && params.tools && Array.isArray(params.tools) && params.tools.length > 0) {
    attempts.push({ model: preferredModel, stripTools: true });
  }
  const fallbackModel = preferredModel === 'gemini-3.5-flash-lite' ? 'gemini-helium' : 'gemini-3.5-flash-lite';
  attempts.push({ model: fallbackModel, stripTools: true, lowThinking: fallbackModel === 'gemini-helium' });

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const reqPayload = {
        ...params,
        model: attempt.model,
        stream: false as const,
        ...(attempt.lowThinking ? { generation_config: { thinking_level: 'low' as const } } : {}),
      } as Parameters<typeof ai.interactions.create>[0];
      if (attempt.stripTools && 'tools' in reqPayload) {
        delete reqPayload.tools;
      }
      const interaction = await ai.interactions.create(
        {
          ...reqPayload,
          stream: false,
        } as Extract<Parameters<typeof ai.interactions.create>[0], { stream?: false }>,
        { timeout: 25_000 },
      );
      return {
        interaction,
        usedModel: attempt.model,
        searchFallback: Boolean(attempt.stripTools && 'tools' in params && params.tools),
      };
    } catch (err) {
      lastError = err;
      if (!isRateLimitError(err) && i === attempts.length - 1) {
        throw err;
      }
      if (i < attempts.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }
  }
  throw lastError;
}

function extractApiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  console.error('[chathub.ai] Gemini API error:', msg);
  if (msg.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      message: 'chathub.ai needs a Gemini API key configured in Settings > Secrets.',
    };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API key error. Please check your key in Settings > Secrets.',
    };
  }
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message:
        'Free-tier quota reached for now. Wait a minute and try again, turn off Web search, or select a higher-quota key in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: msg.length > 220 ? `${msg.slice(0, 220)}...` : msg,
  };
}

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === 'https://localhost' ||
        origin === 'http://localhost' ||
        origin === 'capacitor://localhost')
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'chathub.ai' });
  });

  // Free Direct Web Search endpoint (zero billing, zero API key quota)
  app.post('/api/ai/search', async (req: Request, res: Response) => {
    try {
      const q = String((req.body as { query?: string })?.query || '').trim();
      if (!q) {
        res.status(400).json({ error: 'Please enter a search query.' });
        return;
      }
      const results = await freeWebSearch(q);
      res.json({ query: q, results });
    } catch {
      res.status(500).json({ error: 'Web search is temporarily unavailable.' });
    }
  });

  // 1. Multi-turn Q&A, Free Live Web Search, URL Summary, Photo Analysis & Writing Tools
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: string;
        history?: ChatHistoryTurn[];
        imageBase64?: string;
        imageMimeType?: string;
        useSearch?: boolean;
        mode?: 'chat' | 'translate' | 'rewrite' | 'summarize' | 'caption';
        targetLanguage?: string;
        tone?: string;
      };

      const prompt = (body.prompt || '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Please enter a message or question.' });
        return;
      }
      if (prompt.length > 8000) {
        res.status(400).json({ error: 'Message is too long (max 8,000 characters).' });
        return;
      }

      const mode = body.mode || 'chat';
      const systemMap: Record<string, string> = {
        chat: 'You are chathub.ai, the friendly, intelligent AI assistant built right inside Chathub (developed by Emmanuel tech). Answer any question clearly, helpfully, and accurately using concise, readable formatting with bullet points when useful. Serve users from every country worldwide.',
        translate: `You are chathub.ai translator. Translate the user text accurately and naturally into ${body.targetLanguage || 'English'}. Preserve tone, meaning, and emojis. Provide the translation first, followed by a brief pronunciation or usage note if helpful.`,
        rewrite: `You are chathub.ai writing coach. Rewrite the user message in a ${body.tone || 'professional'} tone. Keep the core meaning intact and return a polished version ready to send in a chat message.`,
        summarize:
          'You are chathub.ai summarizer. Summarize the provided text or linked page into a crisp headline and 3–5 clear bullet points highlighting the key takeaways.',
        caption:
          'You are chathub.ai creative studio. Write 3 catchy, share-ready story captions (short, engaging, with matching emojis and relevant hashtags) inspired by the user idea or photo.',
      };

      const hasImage = Boolean(body.imageBase64 && body.imageMimeType);
      const shouldFreeSearch = Boolean(body.useSearch && mode === 'chat' && !hasImage);
      const webResults = shouldFreeSearch ? await freeWebSearch(prompt) : [];
      const webSources = webResults.map((r) => ({ url: r.url, title: r.title }));

      const todayStr = new Date().toISOString().slice(0, 10);
      const searchContextBlock =
        webResults.length > 0
          ? `\n\n[Live Web Search Results as of ${todayStr} for "${prompt}"]\n${webResults
              .map(
                (r, idx) =>
                  `${idx + 1}. ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet || 'No snippet available.'}`,
              )
              .join('\n\n')}\n\nUse these live web results when relevant to give an up-to-date, accurate answer.`
          : '';

      const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
      const validMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(
        body.imageMimeType || '',
      )
        ? body.imageMimeType!
        : 'image/jpeg';

      let input: unknown;
      if (history.length > 0 && mode === 'chat' && !hasImage) {
        const turns = history
          .filter((h) => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim())
          .map((h) => ({
            type: h.role === 'user' ? 'user_input' : 'model_output',
            content: [{ type: 'text', text: h.text.slice(0, 4000) }],
          }));
        turns.push({
          type: 'user_input',
          content: [{ type: 'text', text: `${prompt}${searchContextBlock}` }],
        });
        input = turns;
      } else if (hasImage) {
        const cleanBase64 = body.imageBase64!.replace(/^data:[^;]+;base64,/, '');
        input = [
          {
            type: 'image',
            mime_type: validMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: prompt,
          },
        ];
      } else {
        input = `${prompt}${searchContextBlock}`;
      }

      try {
        const ai = getAiClient();
        const hasUrl = /https?:\/\/[^\s]+/i.test(prompt);
        const tools: Array<{ type: 'url_context' }> = [];
        if (hasUrl && (mode === 'summarize' || mode === 'chat')) {
          tools.push({ type: 'url_context' });
        }

        const { interaction } = await runInteractionWithFallback(
          ai,
          {
            input: input as Parameters<typeof ai.interactions.create>[0]['input'],
            system_instruction: systemMap[mode] || systemMap.chat,
            ...(tools.length > 0 ? { tools } : {}),
            store: false,
          },
          'gemini-3.5-flash-lite',
        );

        const sources: Array<{ url: string; title?: string }> = [...webSources];
        const seenUrls = new Set<string>(webSources.map((s) => s.url));
        for (const step of interaction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text' && 'annotations' in block && Array.isArray(block.annotations)) {
                for (const ann of block.annotations) {
                  if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                    seenUrls.add(ann.url);
                    sources.push({ url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }

        const text =
          interaction.output_text?.trim() ||
          'I could not generate a response for that prompt. Please try rephrasing it.';
        res.json({ text, sources });
      } catch (aiErr) {
        // If AI is temporarily busy but free web search found real live results, show them honestly!
        if (webResults.length > 0) {
          const summaryLines = webResults
            .slice(0, 5)
            .map((r, i) => `${i + 1}. **${r.title}**\n${r.snippet || 'Open the source link below to read more.'}`)
            .join('\n\n');
          res.json({
            text: `Live web search results for "${prompt}" (AI summary is temporarily busy, so here are the top results directly):\n\n${summaryLines}`,
            sources: webSources,
          });
          return;
        }
        throw aiErr;
      }
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Free SVG Artwork / Logo / Poster Generator (powered by gemini-helium)
  app.post('/api/ai/svg', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: string;
        style?: string;
        aspectRatio?: '1:1' | '16:9' | '9:16';
      };

      const prompt = (body.prompt || '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Describe the artwork or logo you want to create.' });
        return;
      }

      const viewBoxMap: Record<string, string> = {
        '1:1': '0 0 800 800',
        '16:9': '0 0 1280 720',
        '9:16': '0 0 720 1280',
      };
      const viewBox = viewBoxMap[body.aspectRatio || '1:1'] || viewBoxMap['1:1'];
      const style = body.style || 'gradient';

      const ai = getAiClient();
      const { interaction } = await runInteractionWithFallback(ai, {
        system_instruction: `You are an expert vector illustrator creating rich, modern, gallery-quality SVG artwork.
Return ONLY a JSON object matching the requested schema.
The "svg" field must be a complete standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="100%" height="100%"> element.
Guidelines:
- Use layered shapes, smooth bezier paths, <defs> linearGradient/radialGradient, soft shadows/glows, and thoughtful composition.
- Style direction: ${style}.
- Never include <script>, <foreignObject>, external image links, or inline event handlers.
- Keep typography crisp (use system sans-serif font stack) if text belongs in the design.`,
        input: `Create a striking SVG illustration for: ${prompt}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short creative title (3-6 words)' },
              description: { type: 'string', description: 'One-sentence description of the artwork' },
              svg: { type: 'string', description: 'Complete valid SVG markup' },
            },
            required: ['title', 'description', 'svg'],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawText) as { title?: string; description?: string; svg?: string };
      const safeSvg = sanitizeSvg(parsed.svg || '');

      res.json({
        title: (parsed.title || prompt).slice(0, 80),
        description: (parsed.description || 'Custom vector illustration generated by chathub.ai.').slice(0, 220),
        svg: safeSvg,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Free Animated Motion Video Storyboard Generator (rendered & exported to .webm in browser)
  app.post('/api/ai/motion', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        prompt?: string;
        aspectRatio?: '16:9' | '9:16' | '1:1';
      };
      const prompt = (body.prompt || '').trim();
      if (!prompt) {
        res.status(400).json({ error: 'Describe the animated clip you want to create.' });
        return;
      }

      const ai = getAiClient();
      const { interaction } = await runInteractionWithFallback(ai, {
        system_instruction:
          'You are a motion graphics director for chathub.ai. Design a vibrant, cohesive 4-scene animated kinetic video clip tailored to the user prompt. Pick harmonious hex colors and snappy captions (max 9 words per scene). Return only JSON matching the schema.',
        input: `Design a 4-scene animated motion clip for: ${prompt}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              motionStyle: {
                type: 'string',
                enum: ['orbs', 'waves', 'particles', 'rings', 'grid'],
              },
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    headline: { type: 'string' },
                    subtitle: { type: 'string' },
                    bgStart: { type: 'string', description: 'Hex color like #1D4ED8' },
                    bgEnd: { type: 'string', description: 'Hex color like #0F172A' },
                    accent: { type: 'string', description: 'Hex color like #60A5FA' },
                    durationSec: { type: 'number', description: 'Seconds between 2 and 4' },
                  },
                  required: ['headline', 'subtitle', 'bgStart', 'bgEnd', 'accent', 'durationSec'],
                },
              },
            },
            required: ['title', 'motionStyle', 'scenes'],
          },
        },
        store: false,
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
        title?: string;
        motionStyle?: string;
        scenes?: Array<{
          headline: string;
          subtitle: string;
          bgStart: string;
          bgEnd: string;
          accent: string;
          durationSec: number;
        }>;
      };

      const scenes = (parsed.scenes || []).slice(0, 6).map((s) => ({
        headline: String(s.headline || 'chathub.ai').slice(0, 60),
        subtitle: String(s.subtitle || '').slice(0, 90),
        bgStart: /^#[0-9a-fA-F]{6}$/.test(s.bgStart || '') ? s.bgStart : '#1D4ED8',
        bgEnd: /^#[0-9a-fA-F]{6}$/.test(s.bgEnd || '') ? s.bgEnd : '#0F172A',
        accent: /^#[0-9a-fA-F]{6}$/.test(s.accent || '') ? s.accent : '#60A5FA',
        durationSec: Math.min(5, Math.max(2, Number(s.durationSec) || 3)),
      }));

      if (scenes.length === 0) {
        throw new Error('Could not generate animation scenes. Please try again.');
      }

      res.json({
        title: String(parsed.title || prompt).slice(0, 80),
        motionStyle: ['orbs', 'waves', 'particles', 'rings', 'grid'].includes(parsed.motionStyle || '')
          ? parsed.motionStyle
          : 'orbs',
        aspectRatio: body.aspectRatio || '16:9',
        scenes,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (!isProd) {
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // HMR is disabled in this environment; serve Vite's 5 client exports without opening a WebSocket.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res
        .type('application/javascript')
        .set('Cache-Control', 'no-store')
        .send(
          [
            'export function createHotContext() {',
            '  return { data: {}, accept() {}, acceptExports() {}, dispose() {}, prune() {}, invalidate() {}, on() {}, off() {}, send() {} };',
            '}',
            'export function updateStyle(id, content) {',
            '  let el = document.querySelector(`style[data-vite-dev-id="${id}"]`);',
            '  if (!el) {',
            '    el = document.createElement("style");',
            '    el.setAttribute("data-vite-dev-id", id);',
            '    el.setAttribute("type", "text/css");',
            '    document.head.appendChild(el);',
            '  }',
            '  el.textContent = content;',
            '}',
            'export function removeStyle(id) {',
            '  const el = document.querySelector(`style[data-vite-dev-id="${id}"]`);',
            '  if (el) el.remove();',
            '}',
            'export function injectQuery(url, queryToInject) {',
            '  if (!url || !queryToInject) return url;',
            '  return url.includes("?") ? `${url}&${queryToInject}` : `${url}?${queryToInject}`;',
            '}',
            'export class ErrorOverlay {}',
          ].join('\n'),
        );
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Chathub + chathub.ai server running on http://localhost:${PORT}`);
  });
}

void startServer();
