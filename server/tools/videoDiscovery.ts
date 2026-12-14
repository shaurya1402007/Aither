import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { VideoResult, VideoSearchResponse } from '../../src/types/aether.ts';
import { clampText, validateExternalUrl } from '../safety/policy.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      if (parsed.pathname === '/watch') {
        const v = parsed.searchParams.get('v') ?? '';
        return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
      }
      const shorts = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/);
      if (shorts?.[1]) return shorts[1];
    }
    return null;
  } catch {
    return null;
  }
}

async function verifyYouTubeOEmbed(
  videoId: string,
  signal?: AbortSignal,
): Promise<{ title: string; channel: string; thumbnailUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'AETHER-OS-Video/2.0', Accept: 'application/json' },
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    if (!data.title) return null;
    return {
      title: clampText(data.title, 160),
      channel: clampText(data.author_name || 'YouTube', 90),
      thumbnailUrl:
        typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://')
          ? data.thumbnail_url
          : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function searchYouTubeHtmlFallback(
  query: string,
  signal?: AbortSignal,
  limit = 6,
): Promise<VideoResult[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      },
    );
    if (!res.ok) return [];
    const html = await res.text();
    const idMatches = [...html.matchAll(/"videoId":"([A-Za-z0-9_-]{11})"/g)];
    const uniqueIds: string[] = [];
    const seen = new Set<string>();
    for (const m of idMatches) {
      const id = m[1];
      if (!seen.has(id)) {
        seen.add(id);
        uniqueIds.push(id);
      }
      if (uniqueIds.length >= limit) break;
    }

    const verified = await Promise.all(
      uniqueIds.map(async (id): Promise<VideoResult | null> => {
        const meta = await verifyYouTubeOEmbed(id, signal);
        if (!meta) return null;
        return {
          id,
          title: meta.title,
          channel: meta.channel,
          url: `https://www.youtube.com/watch?v=${id}`,
          thumbnailUrl: meta.thumbnailUrl,
          source: 'youtube_search',
          verified: true,
        };
      }),
    );

    return verified.filter((v): v is VideoResult => v !== null);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function searchLiveVideos(
  query: string,
  signal?: AbortSignal,
): Promise<VideoSearchResponse> {
  const startedAt = Date.now();
  const cleanQuery = clampText(query, 240);
  const providersUsed: string[] = [];
  const candidateIds = new Set<string>();
  const extraVerifiedLinks: VideoResult[] = [];
  let summary = '';

  // Run YouTube live search + Gemini Google Search Grounding in parallel
  const ai = getGeminiClient();

  const [ytFallback, geminiGrounded] = await Promise.all([
    searchYouTubeHtmlFallback(cleanQuery, signal, 6),
    ai
      ? ai.models
          .generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Find the best real, currently available YouTube videos for: "${cleanQuery}". Give a concise 2-sentence recommendation summarizing what to watch first. Do not invent URLs.`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              tools: [{ googleSearch: {} }],
            },
          })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  if (ytFallback.length > 0) {
    providersUsed.push('YouTube Live Search + oEmbed Verification');
    for (const v of ytFallback) {
      candidateIds.add(v.id);
    }
  }

  if (geminiGrounded) {
    providersUsed.push('Gemini Google Search Grounding');
    summary = clampText((geminiGrounded.text ?? '').trim(), 600);
    const chunks =
      (
        geminiGrounded.candidates?.[0]?.groundingMetadata as
          | { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> }
          | undefined
      )?.groundingChunks ?? [];

    for (const chunk of chunks) {
      const uri = chunk.web?.uri;
      if (!uri) continue;
      const checked = validateExternalUrl(uri);
      if (!checked.valid) continue;
      const ytId = extractYouTubeVideoId(checked.normalizedUrl);
      if (ytId) {
        candidateIds.add(ytId);
      } else if (/youtube\.com|vimeo\.com|ted\.com|coursera\.org|khanacademy\.org/i.test(checked.domain)) {
        extraVerifiedLinks.push({
          id: `web_${extraVerifiedLinks.length + 1}`,
          title: clampText(chunk.web?.title || checked.domain, 150),
          channel: checked.domain,
          url: checked.normalizedUrl,
          source: 'google_search',
          verified: true,
        });
      }
    }
  }

  // Merge verified YouTube videos (preferring already-verified ytFallback metadata + verifying any extra grounding IDs)
  const verifiedMap = new Map<string, VideoResult>();
  for (const v of ytFallback) {
    verifiedMap.set(v.id, v);
  }

  const unverifiedIds = [...candidateIds].filter((id) => !verifiedMap.has(id)).slice(0, 4);
  if (unverifiedIds.length > 0) {
    const extraMeta = await Promise.all(
      unverifiedIds.map(async (id): Promise<VideoResult | null> => {
        const meta = await verifyYouTubeOEmbed(id, signal);
        if (!meta) return null;
        return {
          id,
          title: meta.title,
          channel: meta.channel,
          url: `https://www.youtube.com/watch?v=${id}`,
          thumbnailUrl: meta.thumbnailUrl,
          source: 'google_search',
          verified: true,
        };
      }),
    );
    for (const v of extraMeta) {
      if (v) verifiedMap.set(v.id, v);
    }
  }

  const videos: VideoResult[] = [...verifiedMap.values(), ...extraVerifiedLinks].slice(0, 8);

  const limitations =
    videos.length === 0
      ? 'No live verifiable videos could be retrieved right now. YouTube or search providers may be temporarily rate-limiting requests.'
      : 'Every YouTube link above was live-verified via YouTube oEmbed before display. Click "Open in Chrome" (with Mac Bridge connected) to launch and control playback directly on your Mac.';

  return {
    query: cleanQuery,
    summary:
      summary ||
      (videos.length > 0
        ? `Found ${videos.length} verified live video result(s) for "${cleanQuery}".`
        : `No live videos found for "${cleanQuery}".`),
    videos,
    limitations,
    providersUsed,
    durationMs: Date.now() - startedAt,
  };
}
