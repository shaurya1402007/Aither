import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  Send,
  Sliders,
  Sparkles,
  Type as TypeIcon,
  X,
} from 'lucide-react';
import type { ImageEditCrop, ImageEditRecipe } from '../../types/aether';
import { applyImageEditRecipeToCanvas, downloadDataUrl } from '../../lib/fileAttachments';

interface ImageEditorModalProps {
  open: boolean;
  sourceName: string;
  sourceDataUrl: string;
  initialRecipe?: Partial<ImageEditRecipe>;
  onClose: () => void;
  onSave: (editedDataUrl: string, recipe: ImageEditRecipe, sendImmediately?: boolean) => void;
}

interface PresetSpec {
  id: string;
  label: string;
  patch: Partial<ImageEditRecipe>;
}

const PRESETS: PresetSpec[] = [
  {
    id: 'original',
    label: 'Original',
    patch: {
      brightness: 1,
      contrast: 1,
      saturate: 1,
      hueRotate: 0,
      grayscale: 0,
      sepia: 0,
      blur: 0,
      vignette: 0,
      tintColor: undefined,
      tintOpacity: 0,
    },
  },
  {
    id: 'cinematic',
    label: 'Cinematic',
    patch: {
      brightness: 0.96,
      contrast: 1.18,
      saturate: 1.12,
      hueRotate: -6,
      grayscale: 0,
      sepia: 0.08,
      vignette: 0.45,
      tintColor: '#0ea5e9',
      tintOpacity: 0.08,
    },
  },
  {
    id: 'vivid',
    label: 'Vivid',
    patch: {
      brightness: 1.06,
      contrast: 1.14,
      saturate: 1.45,
      hueRotate: 0,
      grayscale: 0,
      sepia: 0,
      vignette: 0.12,
      tintColor: undefined,
      tintOpacity: 0,
    },
  },
  {
    id: 'noir',
    label: 'Noir B&W',
    patch: {
      brightness: 1.02,
      contrast: 1.32,
      saturate: 0,
      grayscale: 1,
      sepia: 0,
      vignette: 0.55,
      tintColor: undefined,
      tintOpacity: 0,
    },
  },
  {
    id: 'cyber',
    label: 'AETHER Cyan',
    patch: {
      brightness: 1.0,
      contrast: 1.2,
      saturate: 1.25,
      hueRotate: 12,
      grayscale: 0,
      sepia: 0,
      vignette: 0.4,
      tintColor: '#22d3ee',
      tintOpacity: 0.14,
    },
  },
  {
    id: 'warm',
    label: 'Warm Film',
    patch: {
      brightness: 1.04,
      contrast: 1.08,
      saturate: 1.15,
      grayscale: 0,
      sepia: 0.28,
      vignette: 0.28,
      tintColor: '#f59e0b',
      tintOpacity: 0.08,
    },
  },
];

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  open,
  sourceName,
  sourceDataUrl,
  initialRecipe,
  onClose,
  onSave,
}) => {
  const [rotate, setRotate] = useState<0 | 90 | 180 | 270>(initialRecipe?.rotate ?? 0);
  const [flipH, setFlipH] = useState(Boolean(initialRecipe?.flipH));
  const [flipV, setFlipV] = useState(Boolean(initialRecipe?.flipV));
  const [brightness, setBrightness] = useState(initialRecipe?.brightness ?? 1);
  const [contrast, setContrast] = useState(initialRecipe?.contrast ?? 1);
  const [saturate, setSaturate] = useState(initialRecipe?.saturate ?? 1);
  const [hueRotate, setHueRotate] = useState(initialRecipe?.hueRotate ?? 0);
  const [grayscale, setGrayscale] = useState(initialRecipe?.grayscale ?? 0);
  const [sepia, setSepia] = useState(initialRecipe?.sepia ?? 0);
  const [blur, setBlur] = useState(initialRecipe?.blur ?? 0);
  const [vignette, setVignette] = useState(initialRecipe?.vignette ?? 0);
  const [tintColor, setTintColor] = useState<string | undefined>(initialRecipe?.tintColor);
  const [tintOpacity, setTintOpacity] = useState(initialRecipe?.tintOpacity ?? 0);
  const [overlayText, setOverlayText] = useState(initialRecipe?.overlayText ?? '');
  const [overlayPosition, setOverlayPosition] = useState<'top' | 'center' | 'bottom'>(
    initialRecipe?.overlayPosition ?? 'bottom',
  );

  // Interactive crop selection on the preview stage
  const [cropMode, setCropMode] = useState(false);
  const [crop, setCrop] = useState<ImageEditCrop | undefined>(initialRecipe?.crop);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [previewUrl, setPreviewUrl] = useState(sourceDataUrl);
  const [rendering, setRendering] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setRotate(initialRecipe?.rotate ?? 0);
    setFlipH(Boolean(initialRecipe?.flipH));
    setFlipV(Boolean(initialRecipe?.flipV));
    setBrightness(initialRecipe?.brightness ?? 1);
    setContrast(initialRecipe?.contrast ?? 1);
    setSaturate(initialRecipe?.saturate ?? 1);
    setHueRotate(initialRecipe?.hueRotate ?? 0);
    setGrayscale(initialRecipe?.grayscale ?? 0);
    setSepia(initialRecipe?.sepia ?? 0);
    setBlur(initialRecipe?.blur ?? 0);
    setVignette(initialRecipe?.vignette ?? 0);
    setTintColor(initialRecipe?.tintColor);
    setTintOpacity(initialRecipe?.tintOpacity ?? 0);
    setOverlayText(initialRecipe?.overlayText ?? '');
    setOverlayPosition(initialRecipe?.overlayPosition ?? 'bottom');
    setCrop(initialRecipe?.crop);
    setCropMode(false);
  }, [open, sourceDataUrl, initialRecipe]);

  const buildRecipe = (includeCrop: boolean): ImageEditRecipe => ({
    targetAttachmentIndex: initialRecipe?.targetAttachmentIndex ?? 0,
    summary: 'Edited in AETHER Visual Image Studio',
    crop: includeCrop ? crop : undefined,
    rotate,
    flipH,
    flipV,
    brightness,
    contrast,
    saturate,
    hueRotate,
    grayscale,
    sepia,
    blur,
    vignette,
    tintColor: tintOpacity > 0 ? tintColor : undefined,
    tintOpacity: tintOpacity > 0 ? tintOpacity : undefined,
    overlayText: overlayText.trim() || undefined,
    overlayPosition: overlayText.trim() ? overlayPosition : undefined,
  });

  useEffect(() => {
    if (!open || !sourceDataUrl) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setRendering(true);
      applyImageEditRecipeToCanvas(sourceDataUrl, buildRecipe(!cropMode))
        .then((url) => {
          if (!cancelled) setPreviewUrl(url);
        })
        .catch(() => {
          if (!cancelled) setPreviewUrl(sourceDataUrl);
        })
        .finally(() => {
          if (!cancelled) setRendering(false);
        });
    }, 65);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    sourceDataUrl,
    cropMode,
    crop,
    rotate,
    flipH,
    flipV,
    brightness,
    contrast,
    saturate,
    hueRotate,
    grayscale,
    sepia,
    blur,
    vignette,
    tintColor,
    tintOpacity,
    overlayText,
    overlayPosition,
  ]);

  if (!open) return null;

  const applyPreset = (p: PresetSpec) => {
    setBrightness(p.patch.brightness ?? 1);
    setContrast(p.patch.contrast ?? 1);
    setSaturate(p.patch.saturate ?? 1);
    setHueRotate(p.patch.hueRotate ?? 0);
    setGrayscale(p.patch.grayscale ?? 0);
    setSepia(p.patch.sepia ?? 0);
    setBlur(p.patch.blur ?? 0);
    setVignette(p.patch.vignette ?? 0);
    setTintColor(p.patch.tintColor);
    setTintOpacity(p.patch.tintOpacity ?? 0);
  };

  const resetAll = () => {
    applyPreset(PRESETS[0]);
    setRotate(0);
    setFlipH(false);
    setFlipV(false);
    setOverlayText('');
    setOverlayPosition('bottom');
    setCrop(undefined);
    setCropMode(false);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    setDragStart({ x, y });
    setCrop({ x, y, width: 0.05, height: 0.05 });
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !dragStart || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const cx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const cy = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const x = Math.min(dragStart.x, cx);
    const y = Math.min(dragStart.y, cy);
    const width = Math.max(0.06, Math.abs(cx - dragStart.x));
    const height = Math.max(0.06, Math.abs(cy - dragStart.y));
    setCrop({
      x,
      y,
      width: Math.min(width, 1 - x),
      height: Math.min(height, 1 - y),
    });
  };

  const handleStagePointerUp = () => {
    setDragStart(null);
  };

  const handleCommit = async (sendImmediately: boolean) => {
    const finalRecipe = buildRecipe(true);
    const rendered = await applyImageEditRecipeToCanvas(sourceDataUrl, finalRecipe);
    onSave(rendered, finalRecipe, sendImmediately);
    onClose();
  };

  const handleDownload = async () => {
    const finalRecipe = buildRecipe(true);
    const rendered = await applyImageEditRecipeToCanvas(sourceDataUrl, finalRecipe);
    const baseName = sourceName.replace(/\.[^.]+$/, '') || 'aether-image';
    downloadDataUrl(rendered, `${baseName}-edited.png`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="AETHER Image Selection & Editor"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#07090f] shadow-[0_28px_100px_rgba(0,0,0,0.85)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-display text-sm font-semibold text-white">
                Image Selection & Studio Editor
              </h3>
              <p className="truncate text-[11px] text-zinc-400">{sourceName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAll}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[0.08] hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08]"
            >
              <Download className="h-3.5 w-3.5" />
              Export PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-white/[0.1] hover:text-white"
              aria-label="Close image editor"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Workspace */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_320px]">
          {/* Live Canvas Preview */}
          <div className="relative flex flex-col items-center justify-center bg-[#030508] p-5">
            <div
              ref={stageRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerLeave={handleStagePointerUp}
              className={`relative max-h-[56vh] max-w-full overflow-hidden rounded-2xl border border-white/10 bg-black select-none ${
                cropMode ? 'cursor-crosshair' : ''
              }`}
            >
              <img
                src={previewUrl}
                alt={sourceName}
                draggable={false}
                className="block max-h-[56vh] max-w-full object-contain"
              />
              {cropMode && crop && (
                <div
                  className="pointer-events-none absolute border-2 border-cyan-400 bg-cyan-400/12 shadow-[0_0_0_9999px_rgba(0,0,0,0.52)]"
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.width * 100}%`,
                    height: `${crop.height * 100}%`,
                  }}
                >
                  <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
                  <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
                  <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
                  <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
                </div>
              )}
            </div>

            {/* Transform Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setCropMode((v) => !v)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  cropMode
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <Crop className="h-3.5 w-3.5" />
                {cropMode ? 'Done Selecting Region' : 'Select / Crop Area'}
              </button>
              {crop && (
                <button
                  type="button"
                  onClick={() => {
                    setCrop(undefined);
                    setCropMode(false);
                  }}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white"
                >
                  Clear Crop
                </button>
              )}
              <button
                type="button"
                onClick={() => setRotate((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.08]"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => setFlipH((v) => !v)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs ${
                  flipH
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Flip H
              </button>
              <button
                type="button"
                onClick={() => setFlipV((v) => !v)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs ${
                  flipV
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                Flip V
              </button>
            </div>
            {cropMode && (
              <p className="mt-2 text-[11px] text-cyan-300/90">
                Drag directly over the image to select the exact region to crop.
              </p>
            )}
            {rendering && (
              <span className="absolute right-4 top-4 rounded-lg border border-white/10 bg-black/70 px-2 py-0.5 text-[10px] font-mono text-cyan-300">
                Rendering...
              </span>
            )}
          </div>

          {/* Inspector Controls */}
          <div className="flex flex-col gap-5 overflow-y-auto border-t border-white/10 bg-[#080b12] p-4 lg:border-l lg:border-t-0">
            {/* Presets */}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                Quick Looks
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-cyan-400/40 hover:bg-cyan-500/10"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <Sliders className="h-3.5 w-3.5 text-cyan-400" />
                Color & Optics
              </div>

              {[
                { label: 'Brightness', value: brightness, min: 0.3, max: 2, step: 0.02, set: setBrightness, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { label: 'Contrast', value: contrast, min: 0.3, max: 2.2, step: 0.02, set: setContrast, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { label: 'Saturation', value: saturate, min: 0, max: 2.5, step: 0.05, set: setSaturate, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { label: 'Hue Shift', value: hueRotate, min: -180, max: 180, step: 2, set: setHueRotate, fmt: (v: number) => `${Math.round(v)}°` },
                { label: 'Vignette', value: vignette, min: 0, max: 1, step: 0.05, set: setVignette, fmt: (v: number) => `${Math.round(v * 100)}%` },
                { label: 'Soft Blur', value: blur, min: 0, max: 10, step: 0.5, set: setBlur, fmt: (v: number) => `${v}px` },
              ].map((ctrl) => (
                <div key={ctrl.label}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300">{ctrl.label}</span>
                    <span className="font-mono text-zinc-400">{ctrl.fmt(ctrl.value)}</span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={ctrl.value}
                    onChange={(e) => ctrl.set(Number(e.target.value))}
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/12 accent-cyan-400"
                  />
                </div>
              ))}
            </div>

            {/* Text Overlay */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <TypeIcon className="h-3.5 w-3.5 text-cyan-400" />
                Caption Overlay
              </div>
              <input
                type="text"
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Optional label or title..."
                maxLength={100}
                className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
              />
              {overlayText.trim() && (
                <div className="flex gap-1.5">
                  {(['top', 'center', 'bottom'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setOverlayPosition(pos)}
                      className={`flex-1 rounded-lg border py-1 text-[11px] capitalize ${
                        overlayPosition === pos
                          ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                          : 'border-white/10 bg-white/[0.03] text-zinc-400'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#06080d] px-5 py-3">
          <p className="text-[11px] text-zinc-400">
            Save to update the attached image, or send directly to AETHER for further analysis or edits.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCommit(false)}
              className="flex items-center gap-1.5 rounded-xl border border-white/14 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.12]"
            >
              <Check className="h-3.5 w-3.5 text-cyan-300" />
              Apply Edit
            </button>
            <button
              type="button"
              onClick={() => void handleCommit(true)}
              className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_24px_rgba(34,211,238,0.3)] hover:brightness-110"
            >
              <Send className="h-3.5 w-3.5" />
              Save & Send to AETHER
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
