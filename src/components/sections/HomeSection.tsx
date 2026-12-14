import {
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type MouseEvent,
} from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  FolderKanban,
  ImagePlus,
  Laptop,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Search,
  ShieldAlert,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import type { LiveVoiceStatus } from '../../lib/liveVoiceClient';
import {
  dataUrlToChatAttachment,
  ingestFilesAsAttachments,
} from '../../lib/fileAttachments';
import type {
  ActivityLogRecord,
  ChatAttachment,
  IntegrationSpec,
  LiveTaskActivity,
  MemoryRecord,
  OrbState,
  ProjectRecord,
  SectionId,
  SystemStatusResponse,
  TaskRecord,
} from '../../types/aether';
import { AttachmentTray } from '../chat/AttachmentTray';
import { ImageEditorModal } from '../chat/ImageEditorModal';
import { AetherOrb } from '../orb/AetherOrb';

interface HomeSectionProps {
  orbState: OrbState;
  liveVoiceStatus: LiveVoiceStatus;
  autoListenEnabled: boolean;
  micLevel: number;
  voiceCaption?: string;
  reducedMotion: boolean;
  systemStatus: SystemStatusResponse | null;
  liveActivities?: LiveTaskActivity[];
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  memories: MemoryRecord[];
  activityLogs: ActivityLogRecord[];
  integrations: IntegrationSpec[];
  macOnline?: boolean;
  onNavigate: (section: SectionId) => void;
  onQuickPrompt: (prompt: string, attachments?: ChatAttachment[]) => void;
  onToggleLiveVoice: () => void;
  onToggleAutoListen: () => void;
}

const ORB_STATE_META: Record<
  OrbState,
  { label: string; detail: string; dot: string; text: string }
> = {
  idle: {
    label: 'STANDBY',
    detail: 'Neural core online · Ready for voice, files, or commands',
    dot: 'bg-cyan-400',
    text: 'text-cyan-300',
  },
  listening: {
    label: 'LISTENING',
    detail: 'Live acoustic stream active · Speak naturally',
    dot: 'bg-cyan-300',
    text: 'text-cyan-200',
  },
  reasoning: {
    label: 'THINKING',
    detail: 'AETHER Core synthesizing context and plan',
    dot: 'bg-violet-400',
    text: 'text-violet-300',
  },
  speaking: {
    label: 'SPEAKING',
    detail: 'Live audio output streaming',
    dot: 'bg-sky-400',
    text: 'text-sky-300',
  },
  searching: {
    label: 'SEARCHING',
    detail: 'Scanning live web and verified sources',
    dot: 'bg-sky-300',
    text: 'text-sky-200',
  },
  executing: {
    label: 'EXECUTING',
    detail: 'Running active operation with real-time verification',
    dot: 'bg-indigo-400',
    text: 'text-indigo-300',
  },
  awaiting_approval: {
    label: 'AWAITING APPROVAL',
    detail: 'Paused pending your explicit confirmation',
    dot: 'bg-amber-400',
    text: 'text-amber-300',
  },
  halted: {
    label: 'HALTED',
    detail: 'Emergency Stop active · All execution routes locked',
    dot: 'bg-rose-500',
    text: 'text-rose-300',
  },
  error: {
    label: 'ATTENTION',
    detail: 'Last operation reported an error · Review details',
    dot: 'bg-rose-400',
    text: 'text-rose-300',
  },
};

export function HomeSection({
  orbState,
  liveVoiceStatus,
  autoListenEnabled,
  micLevel,
  voiceCaption = '',
  reducedMotion,
  systemStatus,
  liveActivities = [],
  projects,
  tasks,
  memories,
  activityLogs,
  integrations,
  macOnline = false,
  onNavigate,
  onQuickPrompt,
  onToggleLiveVoice,
  onToggleAutoListen,
}: HomeSectionProps) {
  const [quickInput, setQuickInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentNotice, setAttachmentNotice] = useState<string | null>(null);
  const [editingAttachment, setEditingAttachment] = useState<ChatAttachment | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rotateX = useSpring(rawY, { stiffness: 140, damping: 22 });
  const rotateY = useSpring(rawX, { stiffness: 140, damping: 22 });

  const handleStageMove = (e: MouseEvent<HTMLDivElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawX.set(nx * 7);
    rawY.set(-ny * 7);
  };

  const handleStageLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const activeTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'halted');
  const awaitingApprovalCount = tasks.filter((t) => t.status === 'awaiting_approval').length;
  const activeProjects = projects.filter((p) => p.status === 'active');
  const stateInfo = ORB_STATE_META[orbState] ?? ORB_STATE_META.idle;
  const voiceActive =
    liveVoiceStatus === 'listening' ||
    liveVoiceStatus === 'speaking' ||
    liveVoiceStatus === 'connecting';

  const handleAddFiles = async (files: FileList | File[]) => {
    setAttachmentNotice(null);
    const { attachments: added, errors } = await ingestFilesAsAttachments(files, attachments);
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, 6));
    }
    if (errors.length > 0) {
      setAttachmentNotice(errors[0]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (systemStatus?.halted) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleAddFiles(e.dataTransfer.files);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const items = Array.from(e.clipboardData.items ?? []);
    const pastedFiles = items
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleAddFiles(pastedFiles);
    }
  };

  const handleToggleSelectAttachment = (id: string) => {
    setAttachments((prev) =>
      prev.map((a) => (a.id === id ? { ...a, selected: !a.selected } : a)),
    );
  };

  const handleRemoveAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = quickInput.trim();
    if ((!trimmed && attachments.length === 0) || systemStatus?.halted) return;
    const outgoing = attachments;
    setQuickInput('');
    setAttachments([]);
    setAttachmentNotice(null);
    onQuickPrompt(trimmed, outgoing.length > 0 ? outgoing : undefined);
  };

  const handleSaveEditedImage = async (editedDataUrl: string, sendImmediately?: boolean) => {
    if (!editingAttachment) return;
    const updated = await dataUrlToChatAttachment(editedDataUrl, editingAttachment.name, true);
    const nextList = attachments.map((a) =>
      a.id === editingAttachment.id ? { ...updated, id: editingAttachment.id } : a,
    );
    if (sendImmediately) {
      const prompt = quickInput.trim() || `Analyze this edited image (${updated.name}).`;
      setQuickInput('');
      setAttachments([]);
      onQuickPrompt(prompt, nextList);
    } else {
      setAttachments(nextList);
    }
  };

  return (
    <div
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-4 lg:py-6 space-y-10"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden native file inputs for Images and All Files */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="*/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {systemStatus?.halted && (
        <div
          className="border border-rose-500/40 bg-rose-500/10 rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4"
          role="alert"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-white">Emergency Stop Active</div>
              <p className="text-xs text-rose-200/80 mt-0.5">
                {systemStatus.haltReason ?? 'All model orchestration routes are locked until resumed.'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-rose-300">Server routes locked (HTTP 423)</span>
        </div>
      )}

      {/* Full-Viewport Futuristic JARVIS Centerpiece Stage */}
      <section
        className={`relative min-h-[calc(100vh-11.5rem)] flex flex-col items-center justify-between py-4 sm:py-6 text-center rounded-[32px] transition-colors ${
          dragActive ? 'ring-1 ring-cyan-400/60 bg-cyan-500/[0.04]' : ''
        }`}
        style={{ perspective: 1100 }}
        onMouseMove={handleStageMove}
        onMouseLeave={handleStageLeave}
      >
        {dragActive && (
          <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-[28px] border border-dashed border-cyan-400/60 bg-black/75">
            <div className="space-y-1 text-center">
              <ImagePlus className="mx-auto h-7 w-7 text-cyan-300" />
              <p className="text-sm font-semibold text-white">Drop images or files to send to AETHER</p>
              <p className="text-xs text-zinc-400">Images can be selected, cropped, and edited before or after sending</p>
            </div>
          </div>
        )}

        {/* Top subtle spatial telemetry row (zero clutter) */}
        <div className="w-full flex items-center justify-center gap-3 text-[11px] font-mono tracking-[0.2em] uppercase text-zinc-500">
          <span className="inline-flex items-center gap-2">
            <span className={`w-1.5 h-1.5 rounded-full ${stateInfo.dot}`} />
            <span className={stateInfo.text}>{stateInfo.label}</span>
          </span>
          <span className="text-zinc-700" aria-hidden="true">/</span>
          <button
            type="button"
            onClick={() => onNavigate('mac')}
            className={`inline-flex items-center gap-1.5 transition-colors ${
              macOnline ? 'text-emerald-300 hover:text-emerald-200' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Laptop className="w-3 h-3" />
            <span>{macOnline ? 'MAC LINKED' : 'MAC OFFLINE'}</span>
          </button>
        </div>

        {/* Center Signature 3D Holographic AETHER Orb */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          style={reducedMotion ? undefined : { rotateX, rotateY }}
          className="my-auto flex flex-col items-center justify-center py-3"
        >
          <button
            type="button"
            onClick={onToggleLiveVoice}
            disabled={Boolean(systemStatus?.halted)}
            className="group relative rounded-full p-1 transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/50 disabled:opacity-50"
            aria-label={
              liveVoiceStatus === 'disconnected' || liveVoiceStatus === 'error'
                ? 'Activate AETHER Live Voice'
                : 'Stop AETHER Live Voice'
            }
          >
            <AetherOrb
              state={orbState}
              size={360}
              audioLevel={micLevel}
              reducedMotion={reducedMotion}
              trackGlobalPointer
            />
          </button>

          {/* Clean Metallic Chrome Wordmark & Truthful State Line */}
          <div className="mt-2 space-y-1.5 max-w-lg px-4">
            <h1
              className="text-xl sm:text-2xl font-semibold tracking-[0.38em] aether-chrome-text select-none pl-[0.38em]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              AETHER
            </h1>
            <p className="text-xs text-zinc-400 leading-relaxed min-h-[1.25rem]">
              {voiceCaption ? (
                <span className="text-cyan-200/95">“{voiceCaption}”</span>
              ) : (
                stateInfo.detail
              )}
            </p>
          </div>

          {/* Honest Real-Time Task Monitor (Strictly reflects active real operations) */}
          {liveActivities.length > 0 && (
            <div
              className="mt-5 w-full max-w-xl space-y-2 px-2"
              aria-live="polite"
              aria-label="Active AETHER Operations"
            >
              {liveActivities.map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => act.targetSection && onNavigate(act.targetSection)}
                  className="w-full flex items-center justify-between gap-3 rounded-2xl border border-cyan-400/25 bg-[#060912] px-4 py-2.5 text-left transition-colors hover:border-cyan-300/45"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {act.status === 'active' ? (
                      act.category === 'search' || act.category === 'video' ? (
                        <Search className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                      ) : (
                        <Loader2 className="h-3.5 w-3.5 text-cyan-300 animate-spin shrink-0" />
                      )
                    ) : act.status === 'awaiting_approval' ? (
                      <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    ) : act.status === 'error' ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <Activity className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{act.label}</div>
                      {act.detail && (
                        <div className="text-[11px] text-zinc-400 truncate">{act.detail}</div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[10px] uppercase tracking-wider shrink-0 ${
                      act.status === 'awaiting_approval'
                        ? 'text-amber-300'
                        : act.status === 'error'
                          ? 'text-rose-300'
                          : 'text-cyan-300'
                    }`}
                  >
                    {act.status === 'awaiting_approval' ? 'Confirm' : act.status}
                  </span>
                </button>
              ))}
            </div>
          )}
        </motion.div>

        {/* Bottom Floating Voice + Multimodal Command Dock */}
        <div className="w-full max-w-2xl space-y-3 pt-2">
          {/* Quick Mode / Voice Row */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onToggleLiveVoice}
              disabled={Boolean(systemStatus?.halted)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-all disabled:opacity-45 ${
                voiceActive
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border border-cyan-300/40 shadow-[0_0_26px_rgba(34,211,238,0.34)]'
                  : 'border border-white/14 bg-white/[0.06] text-white hover:bg-white/[0.12]'
              }`}
            >
              {liveVoiceStatus === 'speaking' ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : liveVoiceStatus === 'listening' ? (
                <Mic className="w-3.5 h-3.5" />
              ) : (
                <MicOff className="w-3.5 h-3.5 opacity-80" />
              )}
              <span>
                {liveVoiceStatus === 'connecting'
                  ? 'Connecting...'
                  : liveVoiceStatus === 'listening'
                    ? 'Listening'
                    : liveVoiceStatus === 'speaking'
                      ? 'Speaking · Stop'
                      : 'Live Voice'}
              </span>
              {voiceActive && !reducedMotion && (
                <span className="flex items-end gap-0.5 h-3 ml-0.5" aria-hidden="true">
                  {[0.4, 0.9, 0.65].map((mult, idx) => (
                    <span
                      key={idx}
                      className="w-0.5 rounded-full bg-white transition-all duration-75"
                      style={{
                        height: `${Math.max(25, Math.min(100, Math.round((0.28 + micLevel * 1.4) * mult * 100)))}%`,
                      }}
                    />
                  ))}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleAutoListen}
              disabled={Boolean(systemStatus?.halted)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium border transition-colors disabled:opacity-45 ${
                autoListenEnabled
                  ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  autoListenEnabled ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
              <span>Hands-Free {autoListenEnabled ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-cyan-300/80" />
              <span>Web & Video</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-300/80" />
              <span>Studio</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition-colors"
            >
              <span>Chat</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Floating Command + Image & File Attachment Capsule */}
          <form
            onSubmit={handleSubmit}
            className="w-full rounded-[26px] border border-white/14 bg-[#070a12] p-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.12)] text-left"
          >
            {attachmentNotice && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                <span>{attachmentNotice}</span>
                <button
                  type="button"
                  onClick={() => setAttachmentNotice(null)}
                  className="text-amber-300 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}

            <AttachmentTray
              attachments={attachments}
              onToggleSelect={handleToggleSelectAttachment}
              onRemove={handleRemoveAttachment}
              onEditImage={(att) => setEditingAttachment(att)}
              compact
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={Boolean(systemStatus?.halted)}
                title="Send images to select, crop, or edit with AETHER"
                aria-label="Attach images"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] hover:border-cyan-400/45 hover:bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-200 transition-colors shrink-0 disabled:opacity-40"
              >
                <ImagePlus className="w-4 h-4" />
                <span className="hidden sm:inline">Image</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={Boolean(systemStatus?.halted)}
                title="Attach any file (PDF, docs, code, JSON, CSV, audio)"
                aria-label="Attach files"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] hover:border-violet-400/45 hover:bg-violet-500/15 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors shrink-0 disabled:opacity-40"
              >
                <Paperclip className="w-4 h-4" />
                <span className="hidden sm:inline">File</span>
              </button>

              <input
                type="text"
                value={quickInput}
                onChange={(e) => setQuickInput(e.target.value)}
                onPaste={handlePaste}
                disabled={Boolean(systemStatus?.halted)}
                placeholder={
                  attachments.length > 0
                    ? 'Tell AETHER what to select, edit, or analyze...'
                    : 'Command AETHER, attach images to edit, or send any file...'
                }
                className="flex-1 bg-transparent px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none disabled:opacity-50 min-w-0"
              />

              <button
                type="submit"
                disabled={(!quickInput.trim() && attachments.length === 0) || Boolean(systemStatus?.halted)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-30 text-black font-semibold text-xs transition-all whitespace-nowrap shrink-0"
              >
                <span>Send</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Clean Minimal Operational Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Workspace overview">
        {[
          {
            label: 'Active Tasks',
            value: activeTasks.length,
            sub:
              awaitingApprovalCount > 0
                ? `${awaitingApprovalCount} awaiting approval`
                : `${tasks.length} tracked`,
            section: 'tasks' as SectionId,
          },
          {
            label: 'Approved Memory',
            value: memories.length,
            sub: 'Explicitly user-consented',
            section: 'memory' as SectionId,
          },
          {
            label: 'Active Projects',
            value: activeProjects.length,
            sub: `${projects.length} workspace(s)`,
            section: 'projects' as SectionId,
          },
          {
            label: 'Audit Events',
            value: activityLogs.length,
            sub: 'Verified action ledger',
            section: 'activity' as SectionId,
          },
        ].map((metric) => (
          <button
            key={metric.label}
            type="button"
            onClick={() => onNavigate(metric.section)}
            className="text-left p-5 rounded-[22px] border border-white/10 bg-[#070a12]/90 hover:border-cyan-400/30 transition-all space-y-1.5"
          >
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-400">
              {metric.label}
            </div>
            <div className="text-2xl font-mono font-semibold tabular-nums text-white">
              {metric.value}
            </div>
            <div className="text-xs text-zinc-500">{metric.sub}</div>
          </button>
        ))}
      </section>

      {/* Minimal Obsidian Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-[24px] border border-white/10 bg-[#070a12]/90 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-200">
                Task Queue
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 font-medium"
              >
                <span>Open Tasks</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {tasks.length === 0 ? (
              <div className="py-8 text-center space-y-2 border-t border-white/10">
                <p className="text-sm font-medium text-zinc-200">No tasks queued yet</p>
                <p className="text-xs text-zinc-500">
                  Speak a reminder or ask AETHER Planner to break down a multi-step goal.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('tasks')}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-white/14 bg-white/[0.05] text-xs font-medium text-zinc-200 hover:text-white"
                >
                  Create Task
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08] border-t border-white/10">
                {tasks.slice(0, 5).map((task) => {
                  const verifiedSteps = task.steps.filter((s) => s.status === 'verified').length;
                  const totalSteps = task.steps.length;
                  const pct =
                    totalSteps > 0
                      ? Math.round((verifiedSteps / totalSteps) * 100)
                      : task.status === 'completed'
                        ? 100
                        : 0;

                  return (
                    <div key={task.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{task.title}</div>
                          <div className="text-xs text-zinc-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="capitalize">{task.status.replace('_', ' ')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{task.priority}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-zinc-400">{task.assignedAgent}</span>
                          </div>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-zinc-300 shrink-0">
                          {totalSteps > 0 ? `${verifiedSteps}/${totalSteps}` : `${pct}%`}
                        </span>
                      </div>
                      <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            task.status === 'completed'
                              ? 'bg-emerald-400'
                              : task.status === 'awaiting_approval'
                                ? 'bg-amber-400'
                                : 'bg-cyan-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-[24px] border border-white/10 bg-[#070a12]/90 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-200">
                Projects
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 font-medium"
              >
                <span>Manage</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {projects.length === 0 ? (
              <div className="py-6 text-center space-y-2 border-t border-white/10">
                <p className="text-sm font-medium text-zinc-200">No projects configured</p>
                <p className="text-xs text-zinc-500">
                  Group related tasks, memories, and conversations into a scoped project.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('projects')}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-white/14 bg-white/[0.05] text-xs font-medium text-zinc-200 hover:text-white"
                >
                  <FolderKanban className="w-3.5 h-3.5" />
                  New Project
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08] border-t border-white/10">
                {projects.slice(0, 4).map((project) => {
                  const linkedTasks = tasks.filter((t) => t.projectId === project.id).length;
                  const linkedMems = memories.filter((m) => m.projectId === project.id).length;
                  return (
                    <div key={project.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-white truncate">{project.name}</div>
                        <p className="text-xs text-zinc-500 truncate mt-0.5">
                          {project.summary || 'No summary provided'}
                        </p>
                      </div>
                      <div className="text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap shrink-0">
                        {linkedTasks} tasks · {linkedMems} mem
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-[24px] border border-white/10 bg-[#070a12]/90 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-200">
                Verified Activity
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 font-medium"
              >
                <span>Audit Log</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activityLogs.length === 0 ? (
              <div className="py-6 text-xs text-zinc-500 border-t border-white/10">
                No verified activity logged yet. Speak a command, attach a file, or run an action to record an auditable event.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.08] border-t border-white/10">
                {activityLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-zinc-400">{log.actor}</span>
                      <span className="font-mono tabular-nums text-zinc-500">
                        {new Date(log.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-white">{log.action}</div>
                    <div className="text-xs text-zinc-500 flex items-center gap-1.5">
                      {log.outcome === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      <span>{log.outcome.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{log.details}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[24px] border border-white/10 bg-[#070a12]/90 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-[0.14em] text-zinc-200">
                System Integrations
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('integrations')}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 font-medium"
              >
                <span>Configure</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-white/[0.08] border-t border-white/10">
              {integrations.slice(0, 5).map((tool) => (
                <div key={tool.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="text-zinc-100 font-medium truncate">{tool.name}</div>
                    <div className="text-zinc-500 truncate">{tool.category}</div>
                  </div>
                  <span
                    className={`font-mono whitespace-nowrap shrink-0 ${
                      tool.status === 'connected'
                        ? 'text-emerald-400'
                        : tool.status === 'not_configured'
                          ? 'text-amber-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {tool.status === 'connected'
                      ? 'Connected'
                      : tool.status === 'not_configured'
                        ? 'Setup required'
                        : tool.phase}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Interactive Image Selection & Editor Modal */}
      <ImageEditorModal
        open={Boolean(editingAttachment?.previewUrl)}
        sourceName={editingAttachment?.name ?? 'image.png'}
        sourceDataUrl={editingAttachment?.previewUrl ?? ''}
        onClose={() => setEditingAttachment(null)}
        onSave={(editedDataUrl, _recipe, sendImmediately) => {
          void handleSaveEditedImage(editedDataUrl, sendImmediately);
        }}
      />
    </div>
  );
}
