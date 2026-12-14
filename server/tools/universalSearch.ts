import { clampText, validateExternalUrl } from '../safety/policy.ts';
import type { Citation, ProviderHealthItem } from '../../src/types/aether.ts';
import { fetchWebPageSummary } from './webReader.ts';

export interface PublicSearchItem {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  publishedAt?: string;
  provider: 'google_news_rss' | 'wikipedia_api' | 'open_meteo_weather' | 'web_reader';
}

export interface UniversalFallbackBundle {
  items: PublicSearchItem[];
  providersUsed: string[];
  weatherSummary: string | null;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
}

interface ProviderMetricState {
  id: string;
  name: string;
  category: ProviderHealthItem['category'];
  configured: boolean;
  successCount: number;
  errorCount: number;
  totalLatencyMs: number;
  lastCheckedAt: string | null;
  lastError: string | null;
}

const providerMetrics = new Map<string, ProviderMetricState>([
  [
    'gemini_google_search',
    {
      id: 'gemini_google_search',
      name: 'Gemini Google Search Grounding',
      category: 'search',
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      successCount: 0,
      errorCount: 0,
      totalLatencyMs: 0,
      lastCheckedAt: null,
      lastError: null,
    },
  ],
  [
    'google_news_rss',
    {
      id: 'google_news_rss',
      name: 'Google News Live RSS',
      category: 'news',
      configured: true,
      successCount: 0,
      errorCount: 0,
      totalLatencyMs: 0,
      lastCheckedAt: null,
      lastError: null,
    },
  ],
  [
    'wikipedia_api',
    {
      id: 'wikipedia_api',
      name: 'Wikipedia REST Knowledge API',
      category: 'knowledge',
      configured: true,
      successCount: 0,
      errorCount: 0,
      totalLatencyMs: 0,
      lastCheckedAt: null,
      lastError: null,
    },
  ],
  [
    'open_meteo_weather',
    {
      id: 'open_meteo_weather',
      name: 'Open-Meteo Real-Time Weather',
      category: 'weather',
      configured: true,
      successCount: 0,
      errorCount: 0,
      totalLatencyMs: 0,
      lastCheckedAt: null,
      lastError: null,
    },
  ],
  [
    'web_reader',
    {
      id: 'web_reader',
      name: 'SSRF-Safe Live Webpage Reader',
      category: 'reader',
      configured: true,
      successCount: 0,
      errorCount: 0,
      totalLatencyMs: 0,
      lastCheckedAt: null,
      lastError: null,
    },
  ],
]);

export function recordProviderOutcome(
  id: string,
  ok: boolean,
  latencyMs: number,
  errorMsg?: string,
): void {
  const state = providerMetrics.get(id);
  if (!state) return;
  if (id === 'gemini_google_search') {
    state.configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  }
  state.lastCheckedAt = new Date().toISOString();
  state.totalLatencyMs += Math.max(0, latencyMs);
  if (ok) {
    state.successCount += 1;
    state.lastError = null;
  } else {
    state.errorCount += 1;
    state.lastError = errorMsg ? clampText(errorMsg, 180) : 'Request failed';
  }
}

export function getProviderHealthSnapshot(): ProviderHealthItem[] {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const list: ProviderHealthItem[] = [];
  for (const state of providerMetrics.values()) {
    const configured = state.id === 'gemini_google_search' ? geminiConfigured : state.configured;
    const total = state.successCount + state.errorCount;
    const avgLatencyMs = total > 0 ? Math.round(state.totalLatencyMs / total) : 0;
    const status: ProviderHealthItem['status'] = !configured
      ? 'not_configured'
      : state.lastError && state.errorCount > state.successCount
        ? 'degraded'
        : 'healthy';
    list.push({
      id: state.id,
      name: state.name,
      category: state.category,
      status,
      successCount: state.successCount,
      errorCount: state.errorCount,
      avgLatencyMs,
      lastCheckedAt: state.lastCheckedAt,
      lastError: state.lastError,
    });
  }
  return list;
}

// TTL Research Cache
const researchCache = new Map<string, CacheEntry<unknown>>();
let cacheHits = 0;
let cacheMisses = 0;

export function getResearchCacheStats() {
  const now = Date.now();
  for (const [key, entry] of researchCache.entries()) {
    if (entry.expiresAt <= now) {
      researchCache.delete(key);
    }
  }
  return {
    entries: researchCache.size,
    hits: cacheHits,
    misses: cacheMisses,
  };
}

export function getCachedResearch<T>(key: string): T | null {
  const entry = researchCache.get(key);
  if (!entry) {
    cacheMisses += 1;
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    researchCache.delete(key);
    cacheMisses += 1;
    return null;
  }
  cacheHits += 1;
  return entry.value as T;
}

export function setCachedResearch<T>(key: string, value: T, ttlMs: number): void {
  if (researchCache.size > 80) {
    const oldestKey = researchCache.keys().next().value;
    if (oldestKey) researchCache.delete(oldestKey);
  }
  researchCache.set(key, {
    value,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  });
}

export function isEntertainmentOrPollQuery(query: string): boolean {
  return /\b(bigg\s*boss|voting|vote\s*trend|eviction|elimination|winner|poll|contestant|bb\d+|khatron|splitsvilla|roadies|masterchef|indian\s*idol|reality\s*show|trp|box\s*office|election\s*exit\s*poll)\b/i.test(
    query,
  );
}

export function isLiveTimeSensitiveQuery(text: string): boolean {
  return /\b(today|aaj|latest|news|khabar|weather|mausam|temperature|score|match|ipl|cricket|bigg\s*boss|voting|eviction|winner|trending|current|abhi|price|stock|bitcoin|crypto|release\s*date|who\s*won|live|update|2025|2026|headlines)\b/i.test(
    text,
  );
}

export function extractWeatherCity(query: string): string | null {
  if (!/\b(weather|mausam|temperature|forecast|rain|barish|temp)\b/i.test(query)) {
    return null;
  }
  const inMatch = query.match(/\b(?:in|at|of|for|me|mein)\s+([a-zA-Z][a-zA-Z\s]{1,32}?)(?:\s+(?:today|now|tomorrow|weather|mausam|temperature|\?|$))/i);
  if (inMatch?.[1]) {
    return inMatch[1].trim();
  }
  const prefixMatch = query.match(/^([a-zA-Z][a-zA-Z\s]{1,28}?)\s+(?:weather|mausam|temperature|ka\s+mausam)/i);
  if (prefixMatch?.[1] && !/^(what|how|tell|check|current|today|live)$/i.test(prefixMatch[1].trim())) {
    return prefixMatch[1].trim();
  }
  return null;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchGoogleNewsRss(
  query: string,
  signal?: AbortSignal,
  limit = 6,
): Promise<PublicSearchItem[]> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'AETHER-OS-Research/2.0',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9',
      },
    });
    if (!res.ok) {
      throw new Error(`Google News RSS HTTP ${res.status}`);
    }
    const xml = await res.text();
    const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) ?? [];
    const results: PublicSearchItem[] = [];

    for (const block of itemMatches) {
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
      const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
      const rawUrl = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
      const checked = validateExternalUrl(rawUrl);
      if (!checked.valid) continue;

      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : checked.domain;
      const sourceName = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : checked.domain;
      const pubDate = pubMatch ? decodeXmlEntities(pubMatch[1]) : undefined;

      results.push({
        title: clampText(title, 150),
        url: checked.normalizedUrl,
        domain: clampText(sourceName || checked.domain, 80),
        snippet: `${title}${sourceName ? ` (${sourceName})` : ''}${pubDate ? ` — Published: ${pubDate}` : ''}`,
        publishedAt: pubDate,
        provider: 'google_news_rss',
      });
      if (results.length >= limit) break;
    }

    recordProviderOutcome('google_news_rss', true, Date.now() - startedAt);
    return results;
  } catch (err) {
    recordProviderOutcome(
      'google_news_rss',
      false,
      Date.now() - startedAt,
      err instanceof Error ? err.message : 'Google News RSS failed',
    );
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function fetchWikipediaContext(
  query: string,
  signal?: AbortSignal,
  limit = 3,
): Promise<PublicSearchItem[]> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query,
    )}&srlimit=${limit}&format=json&utf8=1`;
    const res = await fetch(searchUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'AETHER-OS-Research/2.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Wikipedia API HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string; timestamp?: string }> };
    };
    const hits = data.query?.search ?? [];
    const results: PublicSearchItem[] = [];

    for (const hit of hits) {
      if (!hit.title) continue;
      const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/\s+/g, '_'))}`;
      const checked = validateExternalUrl(pageUrl);
      if (!checked.valid) continue;
      const cleanSnippet = decodeXmlEntities(hit.snippet ?? '');
      results.push({
        title: clampText(`${hit.title} — Wikipedia`, 140),
        url: checked.normalizedUrl,
        domain: 'en.wikipedia.org',
        snippet: clampText(cleanSnippet, 450),
        publishedAt: hit.timestamp,
        provider: 'wikipedia_api',
      });
    }

    recordProviderOutcome('wikipedia_api', true, Date.now() - startedAt);
    return results;
  } catch (err) {
    recordProviderOutcome(
      'wikipedia_api',
      false,
      Date.now() - startedAt,
      err instanceof Error ? err.message : 'Wikipedia API failed',
    );
    return [];
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snowfall',
  80: 'Rain showers',
  95: 'Thunderstorm',
};

export async function fetchOpenMeteoWeather(
  city: string,
  signal?: AbortSignal,
): Promise<{ item: PublicSearchItem; summary: string } | null> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      { signal: controller.signal },
    );
    if (!geoRes.ok) throw new Error(`Open-Meteo Geo HTTP ${geoRes.status}`);
    const geoData = (await geoRes.json()) as {
      results?: Array<{ name: string; country?: string; admin1?: string; latitude: number; longitude: number }>;
    };
    const loc = geoData.results?.[0];
    if (!loc) {
      recordProviderOutcome('open_meteo_weather', true, Date.now() - startedAt);
      return null;
    }

    const weatherRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=2`,
      { signal: controller.signal },
    );
    if (!weatherRes.ok) throw new Error(`Open-Meteo Forecast HTTP ${weatherRes.status}`);
    const weatherData = (await weatherRes.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
      };
    };

    const cur = weatherData.current;
    if (!cur) return null;
    const label = WEATHER_CODE_LABELS[cur.weather_code ?? -1] ?? 'Live weather conditions';
    const placeLabel = [loc.name, loc.admin1, loc.country].filter(Boolean).join(', ');
    const high = weatherData.daily?.temperature_2m_max?.[0];
    const low = weatherData.daily?.temperature_2m_min?.[0];
    const summary = `Live Weather for ${placeLabel} (${cur.time ?? 'now'}): ${cur.temperature_2m}°C (feels like ${cur.apparent_temperature}°C), ${label}, Humidity ${cur.relative_humidity_2m}%, Wind ${cur.wind_speed_10m} km/h.${high !== undefined && low !== undefined ? ` Today range: ${low}°C – ${high}°C.` : ''}`;

    recordProviderOutcome('open_meteo_weather', true, Date.now() - startedAt);
    return {
      summary,
      item: {
        title: `Open-Meteo Live Weather: ${placeLabel}`,
        url: 'https://open-meteo.com/',
        domain: 'open-meteo.com',
        snippet: summary,
        publishedAt: cur.time,
        provider: 'open_meteo_weather',
      },
    };
  } catch (err) {
    recordProviderOutcome(
      'open_meteo_weather',
      false,
      Date.now() - startedAt,
      err instanceof Error ? err.message : 'Open-Meteo failed',
    );
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function gatherMultiProviderLiveContext(
  query: string,
  signal?: AbortSignal,
): Promise<UniversalFallbackBundle> {
  const weatherCity = extractWeatherCity(query);
  const [newsItems, wikiItems, weatherResult] = await Promise.all([
    fetchGoogleNewsRss(query, signal, 6),
    fetchWikipediaContext(query, signal, 2),
    weatherCity ? fetchOpenMeteoWeather(weatherCity, signal) : Promise.resolve(null),
  ]);

  const items: PublicSearchItem[] = [];
  const providersUsed: string[] = [];

  if (weatherResult) {
    items.push(weatherResult.item);
    providersUsed.push('Open-Meteo Weather');
  }
  if (newsItems.length > 0) {
    items.push(...newsItems);
    providersUsed.push('Google News RSS');
  }
  if (wikiItems.length > 0) {
    items.push(...wikiItems);
    providersUsed.push('Wikipedia REST API');
  }

  return {
    items,
    providersUsed,
    weatherSummary: weatherResult?.summary ?? null,
  };
}

export async function verifyTopCitationsWithReader(
  citations: Citation[],
  signal?: AbortSignal,
  maxPages = 2,
): Promise<Array<{ url: string; title: string; domain: string; excerpt: string }>> {
  const candidates = citations
    .filter((c) => !c.domain.includes('news.google.com') && !c.domain.includes('vertexaisearch'))
    .slice(0, maxPages);

  if (candidates.length === 0) return [];
  const startedAt = Date.now();

  const settled = await Promise.all(
    candidates.map(async (c) => {
      try {
        return await fetchWebPageSummary(c.url, signal);
      } catch {
        return null;
      }
    }),
  );

  const pages = settled.filter((p): p is NonNullable<typeof p> => p !== null);
  recordProviderOutcome('web_reader', pages.length > 0, Date.now() - startedAt);
  return pages;
}
