import { FIELD_LIMITS } from '../types/aether';

export interface ChatArtifact {
  title: string;
  language: string;
  content: string;
}

export interface ParsedMessageContent {
  body: string;
  artifact: ChatArtifact | null;
}

const ARTIFACT_START_PREFIX = '<!--AETHER_ARTIFACT:';
const ARTIFACT_START_SUFFIX = '-->';
const ARTIFACT_END_MARKER = '<!--/AETHER_ARTIFACT-->';
const LOCAL_ARTIFACT_STORAGE_KEY = 'aether_chat_artifacts_v1';

const EXTENSION_MAP: Record<string, string> = {
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  python: 'py',
  py: 'py',
  swift: 'swift',
  kotlin: 'kt',
  rust: 'rs',
  go: 'go',
  json: 'json',
  html: 'html',
  svg: 'svg',
  css: 'css',
  markdown: 'md',
  md: 'md',
  sql: 'sql',
  yaml: 'yaml',
  yml: 'yml',
  bash: 'sh',
  sh: 'sh',
  shell: 'sh',
};

export function getArtifactFileExtension(language: string): string {
  const key = language.trim().toLowerCase();
  return EXTENSION_MAP[key] ?? 'txt';
}

export function getArtifactFilename(artifact: ChatArtifact): string {
  const slug =
    artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 64) || 'aether-artifact';
  return `${slug}.${getArtifactFileExtension(artifact.language)}`;
}

/**
 * Serializes a chat reply and optional artifact into a single Firestore-safe string
 * strictly bounded by FIELD_LIMITS.MESSAGE_CONTENT_MAX (16,000 chars).
 */
export function serializeMessageWithArtifact(
  reply: string,
  artifact?: ChatArtifact | null,
  maxLength: number = FIELD_LIMITS.MESSAGE_CONTENT_MAX,
): string {
  const cleanReply = reply.replace(/\0/g, '').trim();
  if (!artifact || !artifact.content.trim()) {
    return cleanReply.slice(0, maxLength);
  }

  const safeTitle = artifact.title.replace(/\0/g, '').trim().slice(0, 140) || 'AETHER Artifact';
  const safeLanguage = artifact.language.replace(/\0/g, '').trim().slice(0, 32) || 'markdown';
  const metaJson = JSON.stringify({ title: safeTitle, language: safeLanguage }).replace(/-->/g, '--\\u003e');
  const header = `\n\n${ARTIFACT_START_PREFIX}${metaJson}${ARTIFACT_START_SUFFIX}\n`;
  const footer = `\n${ARTIFACT_END_MARKER}`;
  const cleanArtifactContent = artifact.content
    .replace(/\0/g, '')
    .replaceAll(ARTIFACT_END_MARKER, '')
    .trim();

  // Reserve enough budget for the reply (up to 4,500 chars if artifact is large) so both survive intact.
  const overhead = header.length + footer.length;
  const maxReplyBudget = Math.min(cleanReply.length, Math.max(1200, maxLength - overhead - Math.min(cleanArtifactContent.length, 10000)));
  const boundedReply = cleanReply.slice(0, maxReplyBudget);
  const remainingForArtifact = maxLength - boundedReply.length - overhead;

  if (remainingForArtifact < 64) {
    return cleanReply.slice(0, maxLength);
  }

  let boundedArtifact = cleanArtifactContent;
  if (boundedArtifact.length > remainingForArtifact) {
    const notice = '\n\n... [Truncated to fit cloud message storage limit — open locally or export from Studio]';
    const cutLen = Math.max(32, remainingForArtifact - notice.length);
    boundedArtifact = `${boundedArtifact.slice(0, cutLen)}${notice}`;
  }

  return `${boundedReply}${header}${boundedArtifact}${footer}`.slice(0, maxLength);
}

/**
 * Extracts an embedded artifact from a persisted message string, returning the clean prose body
 * and the structured artifact (if present). Malformed markers degrade safely to plain body text.
 */
export function parseMessageContent(rawContent: string, cachedArtifact?: ChatArtifact | null): ParsedMessageContent {
  const startIdx = rawContent.indexOf(ARTIFACT_START_PREFIX);
  if (startIdx === -1) {
    return {
      body: rawContent,
      artifact: cachedArtifact ?? null,
    };
  }

  const metaStart = startIdx + ARTIFACT_START_PREFIX.length;
  const metaEnd = rawContent.indexOf(ARTIFACT_START_SUFFIX, metaStart);
  if (metaEnd === -1) {
    return {
      body: rawContent,
      artifact: cachedArtifact ?? null,
    };
  }

  const endMarkerIdx = rawContent.indexOf(ARTIFACT_END_MARKER, metaEnd + ARTIFACT_START_SUFFIX.length);
  const rawMeta = rawContent.slice(metaStart, metaEnd);
  const bodyBefore = rawContent.slice(0, startIdx).trimEnd();
  const bodyAfter =
    endMarkerIdx !== -1
      ? rawContent.slice(endMarkerIdx + ARTIFACT_END_MARKER.length).trimStart()
      : '';
  const body = [bodyBefore, bodyAfter].filter(Boolean).join('\n\n');

  try {
    const parsedMeta = JSON.parse(rawMeta) as { title?: unknown; language?: unknown };
    const artifactBody = (
      endMarkerIdx !== -1
        ? rawContent.slice(metaEnd + ARTIFACT_START_SUFFIX.length, endMarkerIdx)
        : rawContent.slice(metaEnd + ARTIFACT_START_SUFFIX.length)
    ).trim();

    if (!artifactBody && !cachedArtifact) {
      return { body: body || rawContent, artifact: null };
    }

    const embedded: ChatArtifact = {
      title: typeof parsedMeta.title === 'string' && parsedMeta.title.trim() ? parsedMeta.title.trim() : 'AETHER Artifact',
      language: typeof parsedMeta.language === 'string' && parsedMeta.language.trim() ? parsedMeta.language.trim() : 'markdown',
      content: artifactBody,
    };

    // Prefer full cached local artifact when it is longer than the Firestore-truncated copy.
    const bestArtifact =
      cachedArtifact && cachedArtifact.content.length > embedded.content.length
        ? cachedArtifact
        : embedded;

    return { body, artifact: bestArtifact };
  } catch {
    return {
      body: rawContent,
      artifact: cachedArtifact ?? null,
    };
  }
}

/**
 * Strips embedded artifact payloads before forwarding conversation history back to Gemini
 * so follow-up turns stay fast and token-efficient.
 */
export function stripEmbeddedArtifactForHistory(rawContent: string): string {
  const { body, artifact } = parseMessageContent(rawContent);
  if (!artifact) return rawContent;
  const summaryNote = `\n[Attached artifact: "${artifact.title}" (${artifact.language}, ${artifact.content.length} chars)]`;
  return `${body}${summaryNote}`.trim();
}

export function loadLocalArtifactCache(): Record<string, ChatArtifact> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_ARTIFACT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ChatArtifact>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalArtifactCacheEntry(messageId: string, artifact: ChatArtifact): void {
  if (typeof window === 'undefined' || !messageId) return;
  try {
    const existing = loadLocalArtifactCache();
    const entries = Object.entries(existing);
    const trimmed = entries.slice(-24);
    const next: Record<string, ChatArtifact> = Object.fromEntries(trimmed);
    next[messageId] = artifact;
    window.localStorage.setItem(LOCAL_ARTIFACT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota restrictions
  }
}
