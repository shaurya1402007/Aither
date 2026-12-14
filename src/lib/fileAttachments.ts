import type {
  ChatAttachment,
  ChatAttachmentKind,
  EditedImageResult,
  ImageEditRecipe,
} from '../types/aether';

const MAX_ATTACHMENTS = 6;
const MAX_IMAGE_DIM = 1920;
const MAX_BINARY_BYTES = 8 * 1024 * 1024; // 8 MB raw
const MAX_TEXT_CHARS = 180_000;

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'csv', 'tsv', 'xml', 'yaml', 'yml', 'toml',
  'ini', 'cfg', 'conf', 'log', 'html', 'htm', 'css', 'scss', 'less', 'svg',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'rb', 'php', 'java', 'kt',
  'swift', 'go', 'rs', 'c', 'h', 'cpp', 'hpp', 'cs', 'sh', 'zsh', 'bash',
  'sql', 'graphql', 'gql', 'dockerfile', 'env', 'gitignore', 'rtf',
]);

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx < 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}

function detectAttachmentKind(file: File): ChatAttachmentKind {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(file.name);
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') return 'image';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (mime.startsWith('audio/')) return 'audio';
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript' ||
    mime === 'image/svg+xml' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }
  return 'binary';
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read file data.'));
    reader.readAsDataURL(blob);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read text file.'));
    reader.readAsText(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image file.'));
    img.src = src;
  });
}

function splitDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { mimeType: 'application/octet-stream', base64: '' };
  }
  return { mimeType: match[1], base64: match[2] };
}

async function normalizeImageFile(file: File): Promise<{
  previewUrl: string;
  dataBase64: string;
  mimeType: string;
  width: number;
  height: number;
}> {
  const rawUrl = await readAsDataUrl(file);
  const img = await loadImageElement(rawUrl);
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;

  // Keep PNG/JPEG/WebP under MAX_IMAGE_DIM so uploads stay responsive and well under server limit
  const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(natW, natH));
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));

  const shouldReencode = scale < 1 || file.size > 2.5 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type);
  if (!shouldReencode) {
    const { mimeType, base64 } = splitDataUrl(rawUrl);
    return { previewUrl: rawUrl, dataBase64: base64, mimeType, width: natW, height: natH };
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const { mimeType, base64 } = splitDataUrl(rawUrl);
    return { previewUrl: rawUrl, dataBase64: base64, mimeType, width: natW, height: natH };
  }
  ctx.drawImage(img, 0, 0, outW, outH);
  const targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const encodedUrl = canvas.toDataURL(targetMime, targetMime === 'image/jpeg' ? 0.88 : undefined);
  const { mimeType, base64 } = splitDataUrl(encodedUrl);
  return { previewUrl: encodedUrl, dataBase64: base64, mimeType, width: outW, height: outH };
}

export async function ingestFilesAsAttachments(
  files: FileList | File[],
  existingAttachments: ChatAttachment[] = [],
): Promise<{ attachments: ChatAttachment[]; errors: string[] }> {
  const list = Array.from(files);
  const slotsLeft = Math.max(0, MAX_ATTACHMENTS - existingAttachments.length);
  const errors: string[] = [];
  const created: ChatAttachment[] = [];
  let alreadyHasSelectedImage = existingAttachments.some((a) => a.kind === 'image' && a.selected);

  if (list.length > slotsLeft) {
    errors.push(`Up to ${MAX_ATTACHMENTS} files can be attached per message.`);
  }

  for (const file of list.slice(0, slotsLeft)) {
    const kind = detectAttachmentKind(file);
    const id = `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      if (kind === 'image') {
        if (file.size > 18 * 1024 * 1024) {
          errors.push(`“${file.name}” exceeds the 18 MB image limit.`);
          continue;
        }
        const imgInfo = await normalizeImageFile(file);
        const selectNow = !alreadyHasSelectedImage;
        if (selectNow) alreadyHasSelectedImage = true;
        created.push({
          id,
          name: file.name || 'image.png',
          mimeType: imgInfo.mimeType,
          size: file.size,
          kind: 'image',
          dataBase64: imgInfo.dataBase64,
          previewUrl: imgInfo.previewUrl,
          selected: selectNow,
          width: imgInfo.width,
          height: imgInfo.height,
        });
      } else if (kind === 'text') {
        const text = await readAsText(file);
        created.push({
          id,
          name: file.name,
          mimeType: file.type || 'text/plain',
          size: file.size,
          kind: 'text',
          textContent: text.slice(0, MAX_TEXT_CHARS),
          selected: false,
        });
      } else if (kind === 'pdf' || kind === 'audio') {
        if (file.size > MAX_BINARY_BYTES) {
          errors.push(`“${file.name}” exceeds the 8 MB limit for ${kind.toUpperCase()} files.`);
          continue;
        }
        const dataUrl = await readAsDataUrl(file);
        const { mimeType, base64 } = splitDataUrl(dataUrl);
        created.push({
          id,
          name: file.name,
          mimeType: file.type || mimeType,
          size: file.size,
          kind,
          dataBase64: base64,
          selected: false,
        });
      } else {
        // Generic binary file (docx, xlsx, zip, etc.) — try text fallback if small, otherwise send metadata
        if (file.size <= 512 * 1024) {
          const maybeText = await readAsText(file).catch(() => '');
          const printableRatio =
            maybeText.length > 0
              ? (maybeText.match(/[\x20-\x7E\r\n\t]/g)?.length ?? 0) / maybeText.length
              : 0;
          if (printableRatio > 0.85 && maybeText.trim().length > 0) {
            created.push({
              id,
              name: file.name,
              mimeType: file.type || 'text/plain',
              size: file.size,
              kind: 'text',
              textContent: maybeText.slice(0, MAX_TEXT_CHARS),
              selected: false,
            });
            continue;
          }
        }
        created.push({
          id,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          kind: 'binary',
          selected: false,
        });
      }
    } catch (err) {
      errors.push(
        `Could not read “${file.name}”: ${err instanceof Error ? err.message : 'Unsupported format'}`,
      );
    }
  }

  return { attachments: created, errors };
}

export async function dataUrlToChatAttachment(
  dataUrl: string,
  name: string,
  selected = true,
): Promise<ChatAttachment> {
  const img = await loadImageElement(dataUrl);
  const { mimeType, base64 } = splitDataUrl(dataUrl);
  const approxBytes = Math.round((base64.length * 3) / 4);
  return {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    mimeType: mimeType || 'image/png',
    size: approxBytes,
    kind: 'image',
    dataBase64: base64,
    previewUrl: dataUrl,
    selected,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
  };
}

export async function applyImageEditRecipeToCanvas(
  sourceDataUrl: string,
  recipe: ImageEditRecipe,
): Promise<string> {
  const img = await loadImageElement(sourceDataUrl);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const crop = recipe.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x * natW)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y * natH)));
  const sw = Math.max(1, Math.min(natW - sx, Math.round(crop.width * natW)));
  const sh = Math.max(1, Math.min(natH - sy, Math.round(crop.height * natH)));

  const rotate = recipe.rotate ?? 0;
  const swapDims = rotate === 90 || rotate === 270;
  const outW = swapDims ? sh : sw;
  const outH = swapDims ? sw : sh;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for image editing.');

  // Build CSS filter chain
  const filters: string[] = [];
  if (recipe.brightness !== undefined && recipe.brightness !== 1) {
    filters.push(`brightness(${recipe.brightness})`);
  }
  if (recipe.contrast !== undefined && recipe.contrast !== 1) {
    filters.push(`contrast(${recipe.contrast})`);
  }
  if (recipe.saturate !== undefined && recipe.saturate !== 1) {
    filters.push(`saturate(${recipe.saturate})`);
  }
  if (recipe.hueRotate !== undefined && recipe.hueRotate !== 0) {
    filters.push(`hue-rotate(${recipe.hueRotate}deg)`);
  }
  if (recipe.grayscale !== undefined && recipe.grayscale > 0) {
    filters.push(`grayscale(${recipe.grayscale})`);
  }
  if (recipe.sepia !== undefined && recipe.sepia > 0) {
    filters.push(`sepia(${recipe.sepia})`);
  }
  if (recipe.blur !== undefined && recipe.blur > 0) {
    filters.push(`blur(${recipe.blur}px)`);
  }

  ctx.save();
  if (filters.length > 0) {
    ctx.filter = filters.join(' ');
  }
  ctx.translate(outW / 2, outH / 2);
  if (rotate) {
    ctx.rotate((rotate * Math.PI) / 180);
  }
  ctx.scale(recipe.flipH ? -1 : 1, recipe.flipV ? -1 : 1);
  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();

  // Optional color tint wash
  if (recipe.tintColor && (recipe.tintOpacity ?? 0) > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.6, Math.max(0, recipe.tintOpacity ?? 0.18));
    ctx.fillStyle = recipe.tintColor;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Optional cinematic vignette
  if (recipe.vignette && recipe.vignette > 0) {
    ctx.save();
    const radius = Math.hypot(outW, outH) * 0.55;
    const grad = ctx.createRadialGradient(
      outW / 2,
      outH / 2,
      radius * 0.35,
      outW / 2,
      outH / 2,
      radius,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, recipe.vignette * 0.85).toFixed(2)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Optional caption / watermark overlay
  if (recipe.overlayText && recipe.overlayText.trim()) {
    const text = recipe.overlayText.trim();
    const fontSize = Math.max(18, Math.round(Math.min(outW, outH) * 0.055));
    ctx.save();
    ctx.font = `600 ${fontSize}px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const padX = Math.round(fontSize * 0.7);
    const padY = Math.round(fontSize * 0.42);
    const metrics = ctx.measureText(text);
    const boxW = Math.min(outW - 32, metrics.width + padX * 2);
    const boxH = fontSize + padY * 2;
    const pos = recipe.overlayPosition ?? 'bottom';
    const yCenter =
      pos === 'top'
        ? Math.max(boxH / 2 + 20, outH * 0.1)
        : pos === 'center'
          ? outH / 2
          : Math.min(outH - boxH / 2 - 20, outH * 0.9);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.roundRect(outW / 2 - boxW / 2, yCenter - boxH / 2, boxW, boxH, Math.round(fontSize * 0.35));
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = Math.max(1, Math.round(fontSize * 0.04));
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, outW / 2, yCenter, outW - 48);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ── In-memory + session media cache keyed by ChatMessageRecord.id ──
// Keeps Firestore chat messages lightweight while displaying full images & AI edits inline.

export interface MessageMediaEntry {
  attachments?: Array<{
    id: string;
    name: string;
    mimeType: string;
    size: number;
    kind: ChatAttachmentKind;
    previewUrl?: string;
    selected?: boolean;
  }>;
  editedImage?: EditedImageResult | null;
}

const memoryMediaStore = new Map<string, MessageMediaEntry>();
const SESSION_MEDIA_KEY = 'aether_chat_media_v1';

export function saveMessageMedia(messageId: string, entry: MessageMediaEntry): void {
  memoryMediaStore.set(messageId, entry);
  try {
    const existingRaw = sessionStorage.getItem(SESSION_MEDIA_KEY);
    const existing = existingRaw ? (JSON.parse(existingRaw) as Record<string, MessageMediaEntry>) : {};
    existing[messageId] = entry;
    // Keep only the 12 most recent media entries in sessionStorage to avoid quota overflow
    const keys = Object.keys(existing);
    if (keys.length > 12) {
      for (const oldKey of keys.slice(0, keys.length - 12)) {
        delete existing[oldKey];
      }
    }
    sessionStorage.setItem(SESSION_MEDIA_KEY, JSON.stringify(existing));
  } catch {
    // Ignore storage quota errors — in-memory Map still holds full session images
  }
}

export function getMessageMedia(messageId: string): MessageMediaEntry | undefined {
  const hit = memoryMediaStore.get(messageId);
  if (hit) return hit;
  try {
    const raw = sessionStorage.getItem(SESSION_MEDIA_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, MessageMediaEntry>;
    if (parsed[messageId]) {
      memoryMediaStore.set(messageId, parsed[messageId]);
      return parsed[messageId];
    }
  } catch {
    // ignore
  }
  return undefined;
}
