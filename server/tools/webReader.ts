import { clampText, validateExternalUrl } from '../safety/policy.ts';

export interface FetchedWebPage {
  url: string;
  domain: string;
  title: string;
  excerpt: string;
}

const URL_REGEX = /\bhttps?:\/\/[^\s<>"'`)\]]+/gi;

export function extractUrlsFromText(text: string, maxUrls = 2): string[] {
  const matches = text.match(URL_REGEX) ?? [];
  const valid: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    const check = validateExternalUrl(cleaned);
    if (!check.valid || seen.has(check.normalizedUrl)) continue;
    seen.add(check.normalizedUrl);
    valid.push(check.normalizedUrl);
    if (valid.length >= maxUrls) break;
  }
  return valid;
}

function stripHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').trim()
    : '';

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  return { title, text: cleaned };
}

export async function fetchWebPageSummary(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<FetchedWebPage | null> {
  const check = validateExternalUrl(rawUrl);
  if (!check.valid) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);
  const onOuterAbort = () => controller.abort();
  signal?.addEventListener('abort', onOuterAbort, { once: true });

  try {
    const res = await fetch(check.normalizedUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'AETHER-OS-Reader/1.0 (+untrusted-content-sandbox)',
        Accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5',
      },
    });

    if (!res.ok) return null;

    // Verify final redirected URL is still safe
    const finalCheck = validateExternalUrl(res.url || check.normalizedUrl);
    if (!finalCheck.valid) return null;

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (
      !contentType.includes('text/') &&
      !contentType.includes('application/json') &&
      !contentType.includes('application/xml')
    ) {
      return null;
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const fallbackText = await res.text();
      const parsed = contentType.includes('html')
        ? stripHtmlToText(fallbackText.slice(0, 200_000))
        : { title: finalCheck.domain, text: fallbackText.slice(0, 12_000) };
      return {
        url: finalCheck.normalizedUrl,
        domain: finalCheck.domain,
        title: clampText(parsed.title || finalCheck.domain, 140),
        excerpt: clampText(parsed.text, 4500),
      };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    const maxBytes = 240_000;
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalBytes += value.byteLength;
    }
    void reader.cancel();

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      combined.set(c, offset);
      offset += c.byteLength;
    }

    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(combined);
    const parsed = contentType.includes('html')
      ? stripHtmlToText(decoded)
      : { title: finalCheck.domain, text: decoded };

    if (!parsed.text.trim()) return null;

    return {
      url: finalCheck.normalizedUrl,
      domain: finalCheck.domain,
      title: clampText(parsed.title || finalCheck.domain, 140),
      excerpt: clampText(parsed.text, 4500),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}
