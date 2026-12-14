import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Brain,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  Film,
  Image as ImageIcon,
  Layout,
  Loader2,
  Lock,
  Monitor,
  Palette,
  Presentation,
  RefreshCw,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  StudioCreationRecord,
  StudioCreationType,
  StudioSlide,
} from '../../types/aether';

interface StudioSectionProps {
  halted: boolean;
  creating: boolean;
  error: string | null;
  creations: StudioCreationRecord[];
  activeCreationId: string | null;
  onSelectCreation: (id: string) => void;
  onDeleteCreation: (id: string) => void;
  onCreateVisual: (input: {
    type: StudioCreationType;
    prompt: string;
    style?: string;
    existingContent?: string;
    editInstruction?: string;
  }) => Promise<void>;
  onUpdateLocalCreation: (id: string, patch: Partial<StudioCreationRecord>) => void;
  onSaveToVault: (title: string, content: string) => Promise<void>;
}

const CREATION_MODES: Array<{
  type: StudioCreationType;
  label: string;
  shortDesc: string;
  placeholder: string;
  icon: typeof Layout;
  paidGate?: boolean;
}> = [
  {
    type: 'website',
    label: 'Website / UI',
    shortDesc: 'Live interactive HTML5 app & preview',
    placeholder: 'e.g., Design an interactive Apple-glass SaaS dashboard for an AI fitness tracker with live goal toggles',
    icon: Layout,
  },
  {
    type: 'svg_visual',
    label: 'Poster / Chart / Diagram',
    shortDesc: 'Crisp vector visual with SVG & HD PNG export',
    placeholder: 'e.g., Create a futuristic tech launch poster for AETHER OS 2.0 OR draw a 2026 revenue growth bar chart',
    icon: Palette,
  },
  {
    type: 'presentation',
    label: 'Presentation Deck',
    shortDesc: 'Interactive multi-slide deck with speaker notes',
    placeholder: 'e.g., Build a 6-slide startup investor pitch deck for an autonomous solar microgrid platform in India',
    icon: Presentation,
  },
  {
    type: 'document',
    label: 'Document / Report',
    shortDesc: 'Structured executive report, PRD, or plan',
    placeholder: 'e.g., Write a complete go-to-market strategy and 90-day launch plan for a D2C coffee brand',
    icon: FileText,
  },
  {
    type: 'image_request',
    label: 'AI Photo (Paid Key)',
    shortDesc: 'Photorealistic Gemini Image (requires paid key)',
    placeholder: 'Photorealistic AI image prompt (requires paid Gemini API key)',
    icon: ImageIcon,
    paidGate: true,
  },
  {
    type: 'video_request',
    label: 'AI Video (Paid Key)',
    shortDesc: 'Gemini Omni Flash video (requires paid key)',
    placeholder: 'AI video generation prompt (requires paid Gemini API key)',
    icon: Film,
    paidGate: true,
  },
];

const QUICK_PROMPTS: Array<{ type: StudioCreationType; label: string; prompt: string }> = [
  {
    type: 'website',
    label: 'Startup Landing Page',
    prompt: 'Build a sleek interactive product launch website for an AI personal assistant smartwatch with feature tabs and pricing calculator',
  },
  {
    type: 'svg_visual',
    label: 'Futuristic Event Poster',
    prompt: 'Design a minimal Swiss-modernist keynote event poster titled AETHER QUANTUM SUMMIT 2026 with geometric orbital rings and crisp typography',
  },
  {
    type: 'svg_visual',
    label: 'Revenue Bar Chart',
    prompt: 'Create an executive quarterly revenue comparison chart Q1–Q4 2026 showing 42%, 58%, 74%, 96% growth with clean gridlines and annotations',
  },
  {
    type: 'presentation',
    label: 'Investor Pitch Deck',
    prompt: 'Create a 6-slide investor pitch deck for a next-generation voice-first personal AI operating system',
  },
];

const SLIDE_ACCENTS: Record<StudioSlide['accentColor'], string> = {
  sky: 'from-sky-500/20 via-white/80 to-cyan-400/15 border-sky-400/40',
  violet: 'from-violet-500/20 via-white/80 to-indigo-400/15 border-violet-400/40',
  emerald: 'from-emerald-500/20 via-white/80 to-teal-400/15 border-emerald-400/40',
  amber: 'from-amber-500/20 via-white/80 to-orange-400/15 border-amber-400/40',
  slate: 'from-slate-400/20 via-white/85 to-slate-200/20 border-slate-400/35',
};

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildPrintableDeckHtml(creation: StudioCreationRecord): string {
  const slides = creation.slides ?? [];
  const sections = slides
    .map(
      (s) => `
      <section class="slide">
        <div class="meta">Slide ${s.slideNumber} / ${slides.length}</div>
        <h1>${s.title.replace(/</g, '&lt;')}</h1>
        ${s.subtitle ? `<p class="sub">${s.subtitle.replace(/</g, '&lt;')}</p>` : ''}
        ${
          s.metricValue
            ? `<div class="metric"><span class="val">${s.metricValue.replace(/</g, '&lt;')}</span><span class="lbl">${(s.metricLabel ?? '').replace(/</g, '&lt;')}</span></div>`
            : ''
        }
        <ul>${s.bullets.map((b) => `<li>${b.replace(/</g, '&lt;')}</li>`).join('')}</ul>
        ${s.speakerNotes ? `<div class="notes"><strong>Speaker Notes:</strong> ${s.speakerNotes.replace(/</g, '&lt;')}</div>` : ''}
      </section>`,
    )
    .join('\n');

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${creation.title.replace(/</g, '&lt;')}</title><style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#eef3f9;color:#0f172a;margin:0;padding:32px;}
    .slide{max-width:960px;margin:0 auto 28px;background:#fff;border-radius:24px;padding:48px;box-shadow:0 16px 40px rgba(15,23,42,.08);page-break-after:always;}
    .meta{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#0284c7;font-weight:600;margin-bottom:12px;}
    h1{font-size:34px;margin:0 0 12px;letter-spacing:-.02em;}
    .sub{font-size:18px;color:#475569;margin:0 0 24px;}
    .metric{display:inline-flex;flex-direction:column;background:#f0f9ff;border:1px solid #bae6fd;border-radius:16px;padding:16px 24px;margin-bottom:24px;}
    .val{font-size:36px;font-weight:700;color:#0369a1;}
    .lbl{font-size:13px;color:#334155;}
    ul{font-size:18px;line-height:1.65;padding-left:22px;}
    li{margin-bottom:10px;}
    .notes{margin-top:28px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:13px;color:#475569;}
  </style></head><body>${sections}</body></html>`;
}

export function StudioSection({
  halted,
  creating,
  error,
  creations,
  activeCreationId,
  onSelectCreation,
  onDeleteCreation,
  onCreateVisual,
  onUpdateLocalCreation,
  onSaveToVault,
}: StudioSectionProps) {
  const [selectedType, setSelectedType] = useState<StudioCreationType>('website');
  const [prompt, setPrompt] = useState('');
  const [styleNotes, setStyleNotes] = useState('');
  const [refineText, setRefineText] = useState('');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [showCodeEditor, setShowCodeEditor] = useState(false);
  const [svgDarkBg, setSvgDarkBg] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(true);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const activeCreation =
    creations.find((c) => c.id === activeCreationId) ?? creations[0] ?? null;

  useEffect(() => {
    setSlideIndex(0);
    setShowCodeEditor(false);
    setSavedNotice(false);
    setCopiedNotice(false);
  }, [activeCreation?.id]);

  // Keyboard navigation for Presentation Deck slides
  useEffect(() => {
    if (!activeCreation || activeCreation.type !== 'presentation' || !activeCreation.slides?.length) {
      return;
    }
    const maxIdx = activeCreation.slides.length - 1;
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }
      if (e.key === 'ArrowRight') setSlideIndex((prev) => Math.min(maxIdx, prev + 1));
      if (e.key === 'ArrowLeft') setSlideIndex((prev) => Math.max(0, prev - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeCreation]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || creating || halted) return;
    await onCreateVisual({
      type: selectedType,
      prompt: prompt.trim(),
      style: styleNotes.trim() || undefined,
    });
  };

  const handleRefine = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeCreation || !refineText.trim() || creating || halted) return;
    const existingContent =
      activeCreation.htmlContent ??
      activeCreation.svgContent ??
      activeCreation.markdownContent ??
      (activeCreation.slides ? JSON.stringify(activeCreation.slides) : undefined);

    await onCreateVisual({
      type: activeCreation.type,
      prompt: activeCreation.prompt,
      style: styleNotes.trim() || undefined,
      existingContent,
      editInstruction: refineText.trim(),
    });
    setRefineText('');
  };

  const handleExportSvgToPng = () => {
    if (!activeCreation?.svgContent) return;
    const svgBlob = new Blob([activeCreation.svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 2400;
      canvas.height = 1600;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = svgDarkBg ? '#0f172a' : '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${activeCreation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handleCopySource = async () => {
    if (!activeCreation) return;
    const raw =
      activeCreation.htmlContent ??
      activeCreation.svgContent ??
      activeCreation.markdownContent ??
      (activeCreation.slides ? JSON.stringify(activeCreation.slides, null, 2) : activeCreation.summary);
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveVault = async () => {
    if (!activeCreation) return;
    const content =
      activeCreation.markdownContent ??
      `${activeCreation.summary}\n\nPrompt: ${activeCreation.prompt}\nType: ${activeCreation.type}`;
    await onSaveToVault(`Studio: ${activeCreation.title}`, content);
    setSavedNotice(true);
  };

  const activeMode = CREATION_MODES.find((m) => m.type === selectedType) ?? CREATION_MODES[0];
  const currentSlide = activeCreation?.slides?.[slideIndex] ?? null;

  return (
    <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Visual Creation Studio</h1>
          <p className="text-sm text-slate-600 mt-1">
            Build and render real interactive websites, vector posters/charts/diagrams, slide decks,
            and structured documents directly on screen — with live editing and export.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-600">
          {creations.length} creation{creations.length === 1 ? '' : 's'} in Studio library
        </div>
      </div>

      {/* Creation Command Bar */}
      <form onSubmit={handleCreate} className="glass-surface rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {CREATION_MODES.map((mode) => {
            const Icon = mode.icon;
            const active = selectedType === mode.type;
            return (
              <button
                key={mode.type}
                type="button"
                onClick={() => setSelectedType(mode.type)}
                className={`text-left rounded-xl p-3 border transition-all ${
                  active
                    ? 'bg-white/80 border-sky-500/60 shadow-[0_6px_18px_rgba(2,132,199,0.14)]'
                    : 'bg-white/30 border-white/55 hover:bg-white/55'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-sky-700' : 'text-slate-700'}`} />
                  {mode.paidGate && <Lock className="w-3 h-3 text-amber-600" />}
                </div>
                <div className="text-xs font-semibold text-slate-900 mt-2 truncate">{mode.label}</div>
                <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">{mode.shortDesc}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col lg:flex-row gap-2.5">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={creating || halted}
            placeholder={activeMode.placeholder}
            className="flex-1 glass-input rounded-full px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
          />
          <input
            type="text"
            value={styleNotes}
            onChange={(e) => setStyleNotes(e.target.value)}
            disabled={creating || halted}
            placeholder="Optional style (e.g., Apple Glass, Dark Neon, Swiss Editorial)"
            className="lg:w-72 glass-input rounded-full px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!prompt.trim() || creating || halted}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{creating ? 'Building Visual...' : 'Create Now'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] font-semibold text-slate-600">Quick launch:</span>
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              type="button"
              disabled={creating || halted}
              onClick={() => {
                setSelectedType(qp.type);
                setPrompt(qp.prompt);
              }}
              className="glass-control px-3 py-1 rounded-full text-[11px] font-medium text-slate-800 hover:text-sky-800 transition-colors"
            >
              {qp.label}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div
          className="border border-rose-500/35 bg-rose-500/12 rounded-xl p-4 flex items-start gap-3 text-xs text-rose-900"
          role="alert"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {creating && (
        <div className="glass-surface rounded-2xl p-8 flex items-center gap-4">
          <Loader2 className="w-5 h-5 animate-spin text-sky-600 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              AETHER Studio is engineering your live visual output...
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Generating complete renderable output on the server and sanitizing it for direct screen display.
            </p>
          </div>
        </div>
      )}

      {/* Main Direct Screen Display Stage + Creation Library */}
      {!activeCreation && !creating ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
          <div className="text-base font-semibold text-slate-900">Your Visual Canvas is Ready</div>
          <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
            Pick a format above — interactive Website/UI, Vector Poster/Chart/Diagram, Presentation Deck,
            or Structured Document — and AETHER will build and display the real interactive deliverable right here.
          </p>
        </div>
      ) : activeCreation ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Direct Output Stage */}
          <div className="xl:col-span-9 space-y-4">
            <div className="glass-surface rounded-2xl overflow-hidden">
              {/* Stage Header Controls */}
              <div className="px-5 py-3.5 border-b border-slate-900/[0.08] flex flex-wrap items-center justify-between gap-3 bg-white/35">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 truncate">
                      {activeCreation.title}
                    </h2>
                    <span className="text-[11px] font-mono text-sky-700 shrink-0">
                      {activeCreation.type.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                    {activeCreation.modelUsed} · {activeCreation.durationMs} ms
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {activeCreation.type === 'website' && (
                    <>
                      <div className="inline-flex items-center rounded-full glass-control p-0.5 mr-1">
                        {(
                          [
                            ['desktop', Monitor],
                            ['tablet', Tablet],
                            ['mobile', Smartphone],
                          ] as const
                        ).map(([vp, Icon]) => (
                          <button
                            key={vp}
                            type="button"
                            onClick={() => setViewport(vp)}
                            title={`${vp} viewport`}
                            className={`p-1.5 rounded-full transition-colors ${
                              viewport === vp ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-950'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCodeEditor((prev) => !prev)}
                        className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                      >
                        {showCodeEditor ? <Eye className="w-3.5 h-3.5" /> : <Code2 className="w-3.5 h-3.5" />}
                        <span>{showCodeEditor ? 'Live Preview' : 'Edit HTML'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            `${activeCreation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.html`,
                            activeCreation.htmlContent ?? '',
                            'text/html;charset=utf-8',
                          )
                        }
                        className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.HTML</span>
                      </button>
                    </>
                  )}

                  {activeCreation.type === 'svg_visual' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setSvgDarkBg((prev) => !prev)}
                        className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                      >
                        {svgDarkBg ? 'Light Canvas' : 'Dark Canvas'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownload(
                            `${activeCreation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.svg`,
                            activeCreation.svgContent ?? '',
                            'image/svg+xml;charset=utf-8',
                          )
                        }
                        className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.SVG</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportSvgToPng}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>HD .PNG</span>
                      </button>
                    </>
                  )}

                  {activeCreation.type === 'presentation' && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          `${activeCreation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-deck.html`,
                          buildPrintableDeckHtml(activeCreation),
                          'text/html;charset=utf-8',
                        )
                      }
                      className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Printable Deck</span>
                    </button>
                  )}

                  {activeCreation.type === 'document' && (
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          `${activeCreation.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}.md`,
                          activeCreation.markdownContent ?? '',
                          'text/markdown;charset=utf-8',
                        )
                      }
                      className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.MD</span>
                    </button>
                  )}

                  {!activeCreation.requiresPaidKey && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleCopySource()}
                        className="glass-control inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedNotice ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savedNotice}
                        onClick={() => void handleSaveVault()}
                        className="glass-control inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800 disabled:opacity-60"
                      >
                        <Brain className="w-3.5 h-3.5 text-sky-600" />
                        <span>{savedNotice ? 'Saved' : 'Vault'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Direct Rendered Output Canvas */}
              <div className="p-4 lg:p-5 bg-white/20">
                {activeCreation.requiresPaidKey ? (
                  <div className="rounded-2xl border border-amber-500/35 bg-amber-500/12 p-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-800 flex items-center justify-center mx-auto">
                      <Lock className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">{activeCreation.title}</h3>
                    <p className="text-xs text-slate-700 max-w-xl mx-auto leading-relaxed">
                      {activeCreation.paidKeyNotice}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedType('svg_visual');
                          setPrompt(activeCreation.prompt);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Create as Live Vector Poster/Visual Now</span>
                      </button>
                    </div>
                  </div>
                ) : activeCreation.type === 'website' ? (
                  showCodeEditor ? (
                    <div className="space-y-2">
                      <div className="text-xs text-slate-600">
                        Live HTML5 source editor — edits apply immediately when you switch back to Live Preview.
                      </div>
                      <textarea
                        value={activeCreation.htmlContent ?? ''}
                        onChange={(e) =>
                          onUpdateLocalCreation(activeCreation.id, { htmlContent: e.target.value })
                        }
                        rows={20}
                        className="w-full rounded-xl bg-slate-950 text-sky-100 font-mono text-xs p-4 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="flex justify-center">
                      <div
                        className={`transition-all duration-300 rounded-xl overflow-hidden border border-slate-900/15 bg-white shadow-[0_14px_38px_rgba(15,23,42,0.12)] ${
                          viewport === 'mobile'
                            ? 'w-[390px] max-w-full'
                            : viewport === 'tablet'
                              ? 'w-[768px] max-w-full'
                              : 'w-full'
                        }`}
                      >
                        <iframe
                          title={activeCreation.title}
                          sandbox="allow-scripts"
                          srcDoc={activeCreation.htmlContent ?? ''}
                          className="w-full h-[560px] bg-white"
                        />
                      </div>
                    </div>
                  )
                ) : activeCreation.type === 'svg_visual' ? (
                  <div
                    className={`rounded-2xl border border-slate-900/10 p-4 flex items-center justify-center overflow-hidden ${
                      svgDarkBg ? 'bg-slate-950' : 'bg-white'
                    }`}
                  >
                    <div
                      className="w-full max-w-[960px] aspect-[3/2] [&>svg]:w-full [&>svg]:h-full"
                      dangerouslySetInnerHTML={{ __html: activeCreation.svgContent ?? '' }}
                    />
                  </div>
                ) : activeCreation.type === 'presentation' && currentSlide ? (
                  <div className="space-y-4">
                    <div
                      className={`rounded-2xl border bg-gradient-to-br ${SLIDE_ACCENTS[currentSlide.accentColor]} p-8 lg:p-12 min-h-[380px] flex flex-col justify-between shadow-[0_14px_36px_rgba(15,23,42,0.08)]`}
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between text-xs font-mono text-slate-600">
                          <span>{activeCreation.title}</span>
                          <span>
                            Slide {slideIndex + 1} / {activeCreation.slides?.length ?? 1}
                          </span>
                        </div>

                        <div className="space-y-2 pt-2">
                          <h3 className="text-2xl lg:text-3xl font-semibold tracking-tight text-slate-950">
                            {currentSlide.title}
                          </h3>
                          {currentSlide.subtitle && (
                            <p className="text-sm lg:text-base text-slate-700">{currentSlide.subtitle}</p>
                          )}
                        </div>

                        {currentSlide.metricValue && (
                          <div className="inline-flex flex-col rounded-2xl bg-white/75 border border-white px-5 py-3 shadow-sm">
                            <span className="text-3xl font-bold text-sky-700 font-mono">
                              {currentSlide.metricValue}
                            </span>
                            {currentSlide.metricLabel && (
                              <span className="text-xs text-slate-700 mt-0.5">
                                {currentSlide.metricLabel}
                              </span>
                            )}
                          </div>
                        )}

                        {currentSlide.bullets.length > 0 && (
                          <ul className="space-y-2.5 pt-2">
                            {currentSlide.bullets.map((bullet, idx) => (
                              <li key={idx} className="flex items-start gap-2.5 text-sm lg:text-base text-slate-900">
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-600 mt-2 shrink-0" />
                                <span>{bullet}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-6 border-t border-slate-900/[0.08] mt-6">
                        <button
                          type="button"
                          onClick={() => setShowNotes((p) => !p)}
                          className="text-xs font-medium text-slate-700 hover:text-slate-950"
                        >
                          {showNotes ? 'Hide Speaker Notes' : 'Show Speaker Notes'}
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={slideIndex === 0}
                            onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                            className="glass-control p-2 rounded-full disabled:opacity-35"
                            aria-label="Previous slide"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={slideIndex >= (activeCreation.slides?.length ?? 1) - 1}
                            onClick={() =>
                              setSlideIndex((i) =>
                                Math.min((activeCreation.slides?.length ?? 1) - 1, i + 1),
                              )
                            }
                            className="glass-control p-2 rounded-full disabled:opacity-35"
                            aria-label="Next slide"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {showNotes && currentSlide.speakerNotes && (
                      <div className="rounded-xl bg-white/55 border border-white/75 p-4 text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">Speaker Notes: </span>
                        {currentSlide.speakerNotes}
                      </div>
                    )}

                    {/* Slide Filmstrip */}
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {activeCreation.slides?.map((s, idx) => (
                        <button
                          key={s.slideNumber}
                          type="button"
                          onClick={() => setSlideIndex(idx)}
                          className={`shrink-0 w-36 text-left rounded-xl p-2.5 border transition-all ${
                            idx === slideIndex
                              ? 'bg-white/85 border-sky-500/60 shadow-sm'
                              : 'bg-white/35 border-white/60 hover:bg-white/60'
                          }`}
                        >
                          <div className="text-[10px] font-mono text-sky-700">Slide {idx + 1}</div>
                          <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                            {s.title}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <article className="rounded-2xl bg-white/80 border border-white p-6 lg:p-8 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap max-h-[580px] overflow-y-auto">
                    {activeCreation.markdownContent || activeCreation.summary}
                  </article>
                )}
              </div>

              {/* Iterative Refine / Edit Bar */}
              {!activeCreation.requiresPaidKey && (
                <form
                  onSubmit={handleRefine}
                  className="px-5 py-3.5 border-t border-slate-900/[0.08] bg-white/30 flex flex-col sm:flex-row gap-2"
                >
                  <div className="relative flex-1">
                    <Wand2 className="w-3.5 h-3.5 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={refineText}
                      onChange={(e) => setRefineText(e.target.value)}
                      disabled={creating || halted}
                      placeholder="Refine this creation (e.g., Make the hero darker, add a pricing toggle, or add a roadmap slide)..."
                      className="w-full glass-input rounded-full pl-9 pr-4 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!refineText.trim() || creating || halted}
                    className="glass-control inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-slate-900 hover:text-sky-800 disabled:opacity-40 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Regenerate / Edit</span>
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Right Rail: Studio Library */}
          <aside className="xl:col-span-3 space-y-3">
            <div className="glass-surface rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900">Recent Creations</div>
              <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
                {creations.map((item) => {
                  const selected = item.id === activeCreation.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl p-3 border transition-all flex items-start justify-between gap-2 ${
                        selected
                          ? 'bg-white/80 border-sky-500/50 shadow-sm'
                          : 'bg-white/35 border-white/60 hover:bg-white/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectCreation(item.id)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div className="text-xs font-semibold text-slate-900 truncate">{item.title}</div>
                        <div className="text-[11px] font-mono text-sky-700 mt-0.5">
                          {item.type.replace('_', ' ')}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-2 mt-1">
                          {item.summary}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCreation(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
