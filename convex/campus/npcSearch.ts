import { v } from 'convex/values';
import { parseLlmJsonObject } from '../util/llmJson';

export const searchSourceValidator = v.object({
  title: v.string(),
  url: v.string(),
  publishedAt: v.optional(v.string()),
});
export const searchResultValidator = v.object({
  summary: v.string(),
  sources: v.array(searchSourceValidator),
  checkedAt: v.number(),
  evidence: v.optional(v.array(v.object({ url: v.string(), text: v.string() }))),
  grounding: v.optional(v.literal('page_text')),
});
export type NpcSearchResult = {
  summary: string;
  sources: { title: string; url: string; publishedAt?: string }[];
  checkedAt: number;
  evidence?: { url: string; text: string }[];
  grounding?: 'page_text';
};

export function validatePublicNpcQuery(query: string, privateNotes?: unknown) {
  const normalized = query.trim();
  if (
    !normalized ||
    normalized.length > 240 ||
    /[\r\n\x00-\x1f]|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(?:sk-|Bearer\s)[A-Z0-9_-]{8,}|\b\d{7,}\b/i.test(
      normalized,
    )
  ) {
    throw new Error('The search query is not a bounded public topic.');
  }
  // A fixed public topic cannot leak private values merely by recurring in chat history.
  if (publicNewsCacheKey(normalized, 'zh')) return normalized;
  if (privateNotes && typeof privateNotes === 'object') {
    const pending: unknown[] = [privateNotes];
    const seen = new Set<unknown>();
    for (let checked = 0; pending.length && checked < 100; checked++) {
      const value = pending.shift();
      if (value && typeof value === 'object' && !seen.has(value)) {
        seen.add(value);
        pending.push(...Object.values(value));
      }
      if (
        typeof value === 'string' &&
        value.trim().length >= 2 &&
        normalized.toLowerCase().includes(value.trim().toLowerCase())
      ) {
        throw new Error('Private notebook values cannot be used in a search query.');
      }
    }
  }
  return normalized;
}
export function isOfficialTsinghuaUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      (url.hostname === 'tsinghua.edu.cn' || url.hostname.endsWith('.tsinghua.edu.cn'))
    );
  } catch {
    return false;
  }
}
const PUBLIC_NEWS_CACHE_PREFIX = 'tsinghua-news-v5';

export function isPublicNewsCacheKey(key: string) {
  return key === `${PUBLIC_NEWS_CACHE_PREFIX}:en` || key === `${PUBLIC_NEWS_CACHE_PREFIX}:zh`;
}

export function publicNewsCacheKey(query: string, language: string) {
  // Only cache a fixed, public request. Never place arbitrary private queries in a shared cache.
  return (language === 'zh' || language === 'en') &&
    /^(清华最新新闻|清华大学最新新闻|latest tsinghua news)[。.!?？]?$/i.test(query.trim())
    ? `${PUBLIC_NEWS_CACHE_PREFIX}:${language}`
    : undefined;
}

export const TSINGHUA_NEWS_INDEX = 'https://www.tsinghua.edu.cn/news/zxdt.htm';

// Prefer the central news site's article routes over its navigation index.
export function isTsinghuaNewsArticleUrl(value: string) {
  if (!isOfficialTsinghuaUrl(value)) return false;
  const url = new URL(value);
  return (
    url.hostname === 'www.tsinghua.edu.cn' &&
    !url.port &&
    !url.search &&
    !url.hash &&
    /^\/(?:news\/)?info\/\d+\/\d+\.htm$/.test(url.pathname)
  );
}

export function completedNpcSearchUrls(value: unknown): string[] {
  const root = value as { status?: unknown; error?: unknown; output?: unknown[] };
  if (!root || !Array.isArray(root.output)) throw new Error('Invalid response from web search.');
  if (root.error || (root.status !== undefined && root.status !== 'completed')) {
    throw new Error('Web search did not complete.');
  }
  let completed = false;
  const urls = new Set<string>();
  for (const item of root.output) {
    const call = item as { type?: unknown; status?: unknown; action?: { sources?: unknown[] } };
    if (call?.type !== 'web_search_call' || call.status !== 'completed') continue;
    completed = true;
    const sources = call.action?.sources;
    if (!Array.isArray(sources)) continue;
    for (const source of sources) {
      const url = (source as { url?: unknown })?.url;
      if (typeof url === 'string') urls.add(url);
    }
  }
  if (!completed) throw new Error('Web search unavailable.');
  return [...urls];
}

function newsSearchResult(
  urls: string[],
  root: { status?: unknown; output: Array<Record<string, unknown>> },
  checkedAt: number,
  query: string,
): NpcSearchResult {
  if (root.status !== 'completed') throw new Error('Web search did not complete.');
  const text = root.output
    .filter((item) => item?.type === 'message' && item.status === 'completed')
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
    .filter((part) => part?.type === 'output_text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n');
  const parsed = parseLlmJsonObject(text) as {
    sources?: Array<{ title?: unknown; url?: unknown }>;
  };
  const allowed = new Set(urls.filter(isTsinghuaNewsArticleUrl));
  const sources: NpcSearchResult['sources'] = [];
  if (Array.isArray(parsed?.sources)) {
    for (const source of parsed.sources) {
      if (
        !source ||
        typeof source.url !== 'string' ||
        !allowed.has(source.url) ||
        typeof source.title !== 'string' ||
        !source.title.trim() ||
        source.title.length > 160 ||
        /[\x00-\x1f<>]/.test(source.title) ||
        !source.title.replace(/[\s*_`#]/g, '') ||
        sources.some((existing) => existing.url === source.url)
      )
        continue;
      // Search-associated titles are source labels, not independently verified page content.
      sources.push({ title: source.title.trim(), url: source.url });
      if (sources.length === 3) break;
    }
  }
  const chinese = /清华/.test(query);
  if (!sources.length && urls.includes(TSINGHUA_NEWS_INDEX)) {
    sources.push({
      title: chinese
        ? '清华新闻网栏目导航（非新闻文章）'
        : 'Tsinghua News navigation (not an article)',
      url: TSINGHUA_NEWS_INDEX,
    });
  }
  if (!sources.length) throw new Error('Web search found no verifiable sources.');
  const disclaimer = chinese
    ? '发布时间尚未核实，不能保证是最新新闻'
    : 'Publication dates have not been verified; these are not guaranteed to be the latest news.';
  return {
    summary: sources.map((source) => source.title).join('\n') + '\n' + disclaimer,
    sources,
    checkedAt,
    grounding: 'page_text',
  };
}

export function parseNpcSearchResponse(
  value: unknown,
  query: string,
  checkedAt: number,
): NpcSearchResult {
  const allowedUrls = new Set(completedNpcSearchUrls(value));
  const root = value as { status?: unknown; output: Array<Record<string, unknown>> };
  if (publicNewsCacheKey(query, 'zh')) {
    return newsSearchResult([...allowedUrls], root, checkedAt, query);
  }
  const texts: string[] = [];
  for (const item of root.output) {
    if (item?.type === 'message' && item.status === 'completed' && Array.isArray(item.content)) {
      for (const part of item.content) {
        if (part?.type === 'output_text' && typeof part.text === 'string') {
          texts.push(part.text);
        }
      }
    }
  }
  const text = texts.join('\n').trim();
  // The search provider sometimes emits a bare label array even though the
  // requested envelope is {sources:[...]}. Normalize only this bounded search
  // representation; the completed tool's URL whitelist remains authoritative.
  let labels: unknown;
  if (text.startsWith('[')) {
    if (text.length > 32_768) throw new Error('Invalid response from web search.');
    const array: unknown = JSON.parse(text);
    if (
      !Array.isArray(array) ||
      !array.length ||
      array.length > 16 ||
      array.some(
        (row) =>
          !row ||
          typeof row !== 'object' ||
          Array.isArray(row) ||
          Object.keys(row).some((key) => !['url', 'title', 'publishedAt'].includes(key)) ||
          typeof row.url !== 'string' ||
          typeof row.title !== 'string',
      )
    )
      throw new Error('Invalid response from web search.');
    labels = { sources: array };
  } else labels = parseLlmJsonObject(text);
  const parsed = labels as {
    summary?: unknown;
    sources?: Array<{ url?: unknown; title?: unknown; publishedAt?: unknown }>;
  };
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid response from web search.');
  const campusQuery = /清华|tsinghua|campus|大学|校园/i.test(query);
  const sources: NpcSearchResult['sources'] = [];
  if (Array.isArray(parsed.sources))
    for (const source of parsed.sources) {
      if (!source || typeof source.url !== 'string' || !allowedUrls.has(source.url)) continue;
      let url: URL;
      try {
        url = new URL(source.url);
      } catch {
        continue;
      }
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !url.hostname.includes('.') ||
        /^(localhost|127\.|0\.|10\.|192\.168\.)/.test(url.hostname)
      )
        continue;
      if (campusQuery && !isOfficialTsinghuaUrl(source.url)) continue;
      if (sources.some((existing) => existing.url === source.url)) continue;
      sources.push({
        title: typeof source.title === 'string' ? source.title.slice(0, 160) : url.hostname,
        url: source.url,
        // A date in model text is not source provenance. Show checkedAt instead.
      });
      if (sources.length === 3) break;
    }
  if (!sources.length) {
    throw new Error('Web search found no verifiable sources.');
  }
  return {
    summary: 'Source links found; page facts require independent retrieval.',
    sources,
    checkedAt,
    grounding: 'page_text',
  };
}
