import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  CheckSquare,
  ExternalLink,
  ImagePlus,
  Laptop,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AgentId,
  ChatAttachment,
  ChatMessageRecord,
  ChatThreadRecord,
  ExecutionTrace,
  MacActionPayload,
  MemoryRecord,
  OrbState,
  ProjectRecord,
  ProposedMemory,
  ProposedTask,
  UserSettingsRecord,
} from '../../types/aether';
import type { ChatArtifact } from '../../lib/chatArtifacts';
import {
  dataUrlToChatAttachment,
  getMessageMedia,
  ingestFilesAsAttachments,
} from '../../lib/fileAttachments';
import { AttachmentTray } from '../chat/AttachmentTray';
import { ImageEditorModal } from '../chat/ImageEditorModal';
import { MessageContent } from '../chat/MessageContent';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AetherOrb } from '../orb/AetherOrb';

interface ChatSectionProps {
  threads: ChatThreadRecord[];
  activeThreadId: string | null;
  messages: ChatMessageRecord[];
  projects: ProjectRecord[];
  memories: MemoryRecord[];
  settings: UserSettingsRecord;
  orbState: OrbState;
  halted: boolean;
  sending: boolean;
  mediaVersion?: number;
  lastTrace: ExecutionTrace | null;
  pendingMemoryProposal: ProposedMemory | null;
  pendingTaskProposal: ProposedTask | null;
  pendingMacAction?: MacActionPayload | null;
  macOnline?: boolean;
  localArtifactCache: Record<string, ChatArtifact>;
  chatError: string | null;
  onSelectThread: (threadId: string) => void;
  onCreateThread: (projectId: string, preferredAgent: AgentId) => Promise<void>;
  onDeleteThread: (threadId: string) => Promise<void>;
  onSendMessage: (
    text: string,
    options: {
      preferredAgent: AgentId;
      selectedMemoryIds: string[];
      attachments?: ChatAttachment[];
    },
  ) => Promise<void>;
  onApproveMemory: (proposal: ProposedMemory) => Promise<void>;
  onDismissMemory: () => void;
  onApproveTask: (proposal: ProposedTask) => Promise<void>;
  onDismissTask: () => void;
  onExecuteMacAction?: (payload: MacActionPayload) => Promise<void>;
  onDismissMacAction?: () => void;
  onOpenMacControl?: () => void;
  onSaveArtifactToVault: (artifact: ChatArtifact) => Promise<void>;
  onOpenArtifactInStudio: (artifact: ChatArtifact) => void;
  onListeningChange: (listening: boolean) => void;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const AGENT_OPTIONS: Array<{ id: AgentId; label: string }> = [
  { id: 'aether_core', label: 'AETHER Core (Auto-Route)' },
  { id: 'planner', label: 'Planner Agent' },
  { id: 'researcher', label: 'Research Specialist' },
  { id: 'builder', label: 'Software Builder' },
  { id: 'memory_agent', label: 'Knowledge & Memory' },
];

export function ChatSection({
  threads,
  activeThreadId,
  messages,
  projects,
  memories,
  settings,
  orbState,
  halted,
  sending,
  mediaVersion = 0,
  lastTrace,
  pendingMemoryProposal,
  pendingTaskProposal,
  pendingMacAction,
  macOnline = false,
  localArtifactCache,
  chatError,
  onSelectThread,
  onCreateThread,
  onDeleteThread,
  onSendMessage,
  onApproveMemory,
  onDismissMemory,
  onApproveTask,
  onDismissTask,
  onExecuteMacAction,
  onDismissMacAction,
  onOpenMacControl,
  onSaveArtifactToVault,
  onOpenArtifactInStudio,
  onListeningChange,
}: ChatSectionProps) {
  const [input, setInput] = useState('');
  const [preferredAgent, setPreferredAgent] = useState<AgentId>('aether_core');
  const [newThreadProjectId, setNewThreadProjectId] = useState('');
  const [selectedMemoryIds, setSelectedMemoryIds] = useState<string[]>([]);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [dictating, setDictating] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  // Multimodal attachments + interactive image editor
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [editingTarget, setEditingTarget] = useState<{
    id: string | null;
    name: string;
    dataUrl: string;
  } | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  // Sync default selected memories (up to 6 most recent approved non-sensitive memories)
  useEffect(() => {
    setSelectedMemoryIds((prev) => {
      if (prev.length > 0) {
        return prev.filter((id) => memories.some((m) => m.id === id));
      }
      return memories
        .filter((m) => m.approvedByUser && m.sensitivity !== 'sensitive')
        .slice(0, 6)
        .map((m) => m.id);
    });
  }, [memories]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: settings.reducedMotion ? 'auto' : 'smooth' });
  }, [messages.length, sending, mediaVersion, settings.reducedMotion]);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const activeProject = projects.find((p) => p.id === activeThread?.projectId) ?? null;

  const handleAddFiles = async (files: FileList | File[]) => {
    setAttachmentError(null);
    const { attachments: added, errors } = await ingestFilesAsAttachments(files, attachments);
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, 6));
    }
    if (errors.length > 0) {
      setAttachmentError(errors[0]);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (halted || sending) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleAddFiles(e.dataTransfer.files);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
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

  const handleUseImageAsInput = (sourceName: string, dataUrl: string) => {
    void dataUrlToChatAttachment(dataUrl, sourceName, true).then((staged) => {
      setAttachments((prev) => [...prev, staged].slice(0, 6));
    });
  };

  const handleSaveEditedImage = async (editedDataUrl: string, sendImmediately?: boolean) => {
    if (!editingTarget) return;
    const updated = await dataUrlToChatAttachment(editedDataUrl, editingTarget.name, true);
    const nextList = editingTarget.id
      ? attachments.map((a) => (a.id === editingTarget.id ? { ...updated, id: editingTarget.id } : a))
      : [...attachments, updated].slice(0, 6);

    if (sendImmediately) {
      const prompt = input.trim() || `Here is the edited image (${updated.name}).`;
      setInput('');
      setAttachments([]);
      await onSendMessage(prompt, {
        preferredAgent,
        selectedMemoryIds,
        attachments: nextList,
      });
    } else {
      setAttachments(nextList);
    }
  };

  const toggleDictation = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Rec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    if (!Rec) {
      setVoiceNote(
        'Browser speech-to-text dictation is unavailable here. Use the Voice button in the top bar for live conversation.',
      );
      return;
    }

    if (dictating && recognitionRef.current) {
      recognitionRef.current.stop();
      setDictating(false);
      onListeningChange(false);
      return;
    }

    setVoiceNote(null);
    const recognition = new Rec();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? '';
      if (transcript.trim()) {
        setInput((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
      }
    };
    recognition.onerror = (event) => {
      setVoiceNote(`Dictation error: ${event.error}. You can continue typing normally.`);
      setDictating(false);
      onListeningChange(false);
    };
    recognition.onend = () => {
      setDictating(false);
      onListeningChange(false);
    };
    recognitionRef.current = recognition;
    setDictating(true);
    onListeningChange(true);
    recognition.start();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && attachments.length === 0) || sending || halted) return;
    const outgoing = attachments;
    setInput('');
    setAttachments([]);
    setAttachmentError(null);
    await onSendMessage(trimmed, {
      preferredAgent,
      selectedMemoryIds,
      attachments: outgoing.length > 0 ? outgoing : undefined,
    });
  };

  const toggleMemoryContext = (id: string) => {
    setSelectedMemoryIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(0, 15),
    );
  };

  return (
    <div
      className="h-full flex flex-col lg:flex-row min-h-0 relative"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden native inputs for Images & Any Files */}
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

      {dragActive && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border border-dashed border-cyan-400/70 bg-black/80">
          <div className="text-center space-y-1.5">
            <ImagePlus className="mx-auto h-8 w-8 text-cyan-300" />
            <div className="text-sm font-semibold text-white">
              Drop images or files into AETHER Chat
            </div>
            <div className="text-xs text-zinc-400">
              Select images to crop/edit, or attach PDFs, documents, code, CSV, and audio
            </div>
          </div>
        </div>
      )}

      {/* Left Thread Sidebar */}
      <aside className="lg:w-64 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#05070d]/85 flex flex-col shrink-0">
        <div className="p-4 border-b border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              Conversations
            </h2>
            <span className="text-xs font-mono tabular-nums text-zinc-500">{threads.length}</span>
          </div>
          <select
            value={newThreadProjectId}
            onChange={(e) => setNewThreadProjectId(e.target.value)}
            aria-label="Project context for new conversation"
            className="w-full glass-input rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
          >
            <option value="">Workspace-level session</option>
            {projects
              .filter((p) => p.status !== 'archived')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={() => void onCreateThread(newThreadProjectId, preferredAgent)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-full bg-white text-black hover:bg-zinc-200 text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Session</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto max-h-40 lg:max-h-none divide-y divide-white/[0.06]">
          {threads.length === 0 ? (
            <div className="p-4 text-xs text-zinc-500">
              Start a session, send a prompt, or attach images and files to begin.
            </div>
          ) : (
            threads.map((thread) => {
              const isSelected = thread.id === activeThreadId;
              return (
                <div
                  key={thread.id}
                  className={`group flex items-center justify-between gap-2 px-3.5 py-2.5 transition-colors ${
                    isSelected
                      ? 'bg-cyan-500/12 border-l-2 border-cyan-400'
                      : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectThread(thread.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div
                      className={`text-xs truncate ${
                        isSelected ? 'text-white font-semibold' : 'text-zinc-300 font-medium'
                      }`}
                    >
                      {thread.title}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-zinc-500 mt-0.5">
                      {thread.messageCount} msg · {thread.activeAgent}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTargetId(thread.id)}
                    className="p-1 text-zinc-500 hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    aria-label={`Delete conversation ${thread.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Central Conversation Stage */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="px-5 py-3 border-b border-white/10 bg-[#05070d]/85 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">
              {activeThread?.title ?? 'AETHER Conversational Workspace'}
            </div>
            <div className="text-xs text-zinc-500 flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-zinc-400">{settings.activeModel}</span>
              <span aria-hidden="true">·</span>
              <span>Reasoning: {settings.thinkingLevel}</span>
              {activeProject && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-cyan-300 font-medium">Project: {activeProject.name}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs text-zinc-500 sr-only" htmlFor="agent-router-select">
              Target specialist agent
            </label>
            <select
              id="agent-router-select"
              value={preferredAgent}
              onChange={(e) => setPreferredAgent(e.target.value as AgentId)}
              className="glass-input rounded-full px-3 py-1.5 text-xs focus:outline-none"
            >
              {AGENT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto px-4 lg:px-8 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="max-w-xl mx-auto py-8 text-center space-y-5">
              <div className="flex justify-center">
                <AetherOrb state={orbState} size={146} reducedMotion={settings.reducedMotion} />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-white">AETHER Core Ready</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">
                  Send messages, attach images to select & edit visually, or drop PDFs, code, CSVs,
                  and documents for instant analysis.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left pt-2">
                {[
                  'Make this attached photo cinematic with higher contrast and a subtle vignette.',
                  'Summarize the attached document and extract the key action items.',
                  'Help me design a 4-week milestone plan for launching an internal developer portal.',
                  'Draft a TypeScript interface and validation schema for an auditable webhook queue.',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={halted || sending}
                    onClick={() => setInput(prompt)}
                    className="p-3.5 rounded-2xl border border-white/10 bg-[#080c15] hover:border-cyan-400/35 text-xs text-zinc-300 hover:text-white leading-relaxed transition-colors disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              // Reference mediaVersion so component updates immediately after Canvas render completes
              const mediaEntry = mediaVersion >= 0 ? getMessageMedia(msg.id) : null;
              return (
                <article
                  key={msg.id}
                  className={`max-w-3xl ${msg.role === 'user' ? 'ml-auto' : 'mr-auto'} space-y-1.5`}
                >
                  <div
                    className={`flex items-center gap-2 text-xs text-zinc-500 ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span className="font-medium text-zinc-300">
                      {msg.role === 'user' ? settings.displayName : msg.agentId}
                    </span>
                    {msg.modelUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-zinc-400">{msg.modelUsed}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div
                    className={`rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-gradient-to-br from-cyan-500/14 via-blue-500/10 to-violet-500/10 border border-cyan-400/25 text-white'
                        : 'border border-white/10 bg-[#080c15] text-zinc-200'
                    }`}
                  >
                    <MessageContent
                      rawContent={msg.content}
                      cachedArtifact={msg.role === 'assistant' ? localArtifactCache[msg.id] ?? null : null}
                      mediaEntry={mediaEntry}
                      onSaveArtifactToVault={msg.role === 'assistant' ? onSaveArtifactToVault : undefined}
                      onOpenArtifactInStudio={msg.role === 'assistant' ? onOpenArtifactInStudio : undefined}
                      onEditImageFromMessage={(sourceName, dataUrl) =>
                        setEditingTarget({ id: null, name: sourceName, dataUrl })
                      }
                      onUseImageAsInput={handleUseImageAsInput}
                    />
                  </div>

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 px-1">
                      <span className="text-[11px] font-semibold text-zinc-500 mr-0.5">Sources:</span>
                      {msg.citations.slice(0, 6).map((citation, cIdx) => (
                        <a
                          key={`${msg.id}-cit-${cIdx}`}
                          href={citation.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] text-cyan-300 font-medium transition-colors max-w-[240px]"
                        >
                          <span className="truncate">{citation.title || citation.url}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                        </a>
                      ))}
                    </div>
                  )}

                  {msg.planSummary && (
                    <div className="text-xs font-mono text-zinc-500 px-1">{msg.planSummary}</div>
                  )}
                </article>
              );
            })
          )}

          {sending && (
            <div className="max-w-3xl mr-auto border border-cyan-400/25 bg-[#080c15] rounded-2xl px-4 py-3.5 flex items-center gap-3">
              <AetherOrb state="reasoning" size={36} reducedMotion={settings.reducedMotion} />
              <div className="text-xs text-zinc-300">
                AETHER Core is processing on the server via{' '}
                <span className="font-mono font-medium text-cyan-300">{settings.activeModel}</span>...
              </div>
            </div>
          )}

          {/* Safety notices from last trace */}
          {lastTrace && lastTrace.safetyNotices.length > 0 && (
            <div className="max-w-3xl mr-auto space-y-2">
              {lastTrace.safetyNotices.map((notice, idx) => (
                <div
                  key={`${notice.title}-${idx}`}
                  className="border border-amber-400/35 bg-amber-500/10 rounded-xl p-4 flex items-start gap-3"
                >
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold text-amber-200">{notice.title}</div>
                    <p className="text-amber-100/80 leading-relaxed">{notice.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Explicit Memory Approval Proposal */}
          {pendingMemoryProposal && (
            <div className="max-w-3xl mr-auto border border-violet-400/35 bg-violet-500/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-violet-200">
                  <Brain className="w-4 h-4 text-violet-400" />
                  <span>Memory Proposal — Explicit Approval Required</span>
                </div>
                <span className="text-xs text-zinc-400">{pendingMemoryProposal.category}</span>
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">{pendingMemoryProposal.title}</div>
                <p className="text-xs text-zinc-300 leading-relaxed">{pendingMemoryProposal.content}</p>
                <p className="text-[11px] text-zinc-400">Reason: {pendingMemoryProposal.reason}</p>
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void onApproveMemory(pendingMemoryProposal)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Approve & Save to Memory</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissMemory}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/14 bg-white/[0.05] text-xs text-zinc-300 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Dismiss</span>
                </button>
              </div>
            </div>
          )}

          {/* Explicit Task Queue Proposal */}
          {pendingTaskProposal && (
            <div className="max-w-3xl mr-auto border border-cyan-400/30 bg-cyan-500/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
                  <CheckSquare className="w-4 h-4 text-cyan-400" />
                  <span>Proposed Multi-Step Task</span>
                </div>
                <span className="text-xs font-mono text-zinc-400">
                  {pendingTaskProposal.steps.length} step(s) · {pendingTaskProposal.priority}
                </span>
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">{pendingTaskProposal.title}</div>
                {pendingTaskProposal.description && (
                  <p className="text-xs text-zinc-300">{pendingTaskProposal.description}</p>
                )}
                <ol className="pt-1.5 space-y-1 text-xs text-zinc-300 list-decimal list-inside">
                  {pendingTaskProposal.steps.map((s) => (
                    <li key={s.id}>
                      {s.title}
                      {s.requiresApproval && (
                        <span className="text-amber-300 font-medium ml-1.5">(Approval required)</span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void onApproveTask(pendingTaskProposal)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-xs font-semibold text-black transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Add to Tasks Queue</span>
                </button>
                <button
                  type="button"
                  onClick={onDismissTask}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/14 bg-white/[0.05] text-xs text-zinc-300 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Proposed Mac Action Card */}
          {pendingMacAction && (
            <div className="max-w-3xl mr-auto border border-emerald-400/35 bg-emerald-500/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <Laptop className="w-4 h-4 shrink-0" />
                  <span>Mac Action Ready</span>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  {macOnline ? 'Mac Connected' : 'Bridge Setup Needed'}
                </span>
              </div>
              <div className="space-y-1 text-xs text-zinc-200">
                <div className="font-semibold text-white">
                  {pendingMacAction.action === 'open_app'
                    ? `Open ${pendingMacAction.appName}`
                    : pendingMacAction.action === 'reply_whatsapp'
                      ? `WhatsApp reply to ${pendingMacAction.recipient}`
                      : pendingMacAction.action === 'reply_messages'
                        ? `iMessage to ${pendingMacAction.recipient}`
                        : pendingMacAction.action === 'reply_mail'
                          ? `Apple Mail to ${pendingMacAction.recipient}`
                          : pendingMacAction.action === 'reply_app'
                            ? `Reply in ${pendingMacAction.appName || 'App'}${pendingMacAction.recipient ? ` (${pendingMacAction.recipient})` : ''}`
                            : pendingMacAction.action}
                </div>
                {pendingMacAction.message && (
                  <p className="rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-zinc-200 whitespace-pre-wrap">
                    {pendingMacAction.message}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {onExecuteMacAction && (
                  <button
                    type="button"
                    onClick={() => void onExecuteMacAction(pendingMacAction)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-xs font-semibold text-black transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{macOnline ? 'Execute on Mac' : 'Queue & Open Mac Control'}</span>
                  </button>
                )}
                {onOpenMacControl && (
                  <button
                    type="button"
                    onClick={onOpenMacControl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/14 bg-white/[0.05] text-xs text-zinc-200 hover:text-white"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Mac Control</span>
                  </button>
                )}
                {onDismissMacAction && (
                  <button
                    type="button"
                    onClick={onDismissMacAction}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/14 bg-white/[0.05] text-xs text-zinc-300 hover:text-white"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          )}

          {chatError && (
            <div
              className="max-w-3xl mr-auto border border-rose-500/35 bg-rose-500/10 rounded-2xl p-4 flex items-start gap-3 text-xs text-rose-200"
              role="alert"
            >
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{chatError}</span>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Multimodal Composer with Image & File Buttons */}
        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-white/10 bg-[#05070d]/95 space-y-2 shrink-0"
        >
          {voiceNote && (
            <div className="text-xs text-amber-300 px-1 flex items-center justify-between gap-2">
              <span>{voiceNote}</span>
              <button
                type="button"
                onClick={() => setVoiceNote(null)}
                className="text-zinc-400 hover:text-white"
                aria-label="Dismiss voice note"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {attachmentError && (
            <div className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-xl px-3 py-1.5 flex items-center justify-between gap-2">
              <span>{attachmentError}</span>
              <button
                type="button"
                onClick={() => setAttachmentError(null)}
                className="text-amber-300 hover:text-white"
                aria-label="Dismiss attachment notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <AttachmentTray
            attachments={attachments}
            onToggleSelect={handleToggleSelectAttachment}
            onRemove={handleRemoveAttachment}
            onEditImage={(att) =>
              att.previewUrl &&
              setEditingTarget({ id: att.id, name: att.name, dataUrl: att.previewUrl })
            }
          />

          <div className="flex items-end gap-2">
            {/* Image Picker Button */}
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              disabled={halted || sending}
              title="Attach images to select, crop, or edit"
              aria-label="Attach images"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-xs font-medium transition-colors shrink-0 disabled:opacity-40"
            >
              <ImagePlus className="w-4 h-4" />
              <span className="hidden sm:inline">Images</span>
            </button>

            {/* Any File Picker Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={halted || sending}
              title="Attach any file (PDF, docs, code, JSON, CSV, audio)"
              aria-label="Attach files"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-full border border-white/14 bg-white/[0.05] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium transition-colors shrink-0 disabled:opacity-40"
            >
              <Paperclip className="w-4 h-4" />
              <span className="hidden sm:inline">Files</span>
            </button>

            {/* Quick Voice Dictation */}
            <button
              type="button"
              onClick={toggleDictation}
              disabled={halted || sending}
              title="Quick text dictation into the composer"
              aria-label={dictating ? 'Stop voice dictation' : 'Start voice dictation'}
              className={`p-2.5 rounded-full border transition-colors shrink-0 ${
                dictating
                  ? 'border-cyan-400 bg-cyan-500 text-black'
                  : 'border-white/14 bg-white/[0.05] text-zinc-300 hover:text-white hover:bg-white/[0.1]'
              }`}
            >
              {dictating ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit(e);
                }
              }}
              disabled={halted || sending}
              placeholder={
                halted
                  ? 'Emergency Stop is active. Resume system in top bar to continue.'
                  : attachments.length > 0
                    ? 'Tell AETHER how to edit the selected image or analyze these files...'
                    : 'Message AETHER, paste an image, or drop any file... (Shift+Enter for new line)'
              }
              className="flex-1 resize-none glass-input rounded-2xl px-4 py-2.5 text-sm focus:outline-none disabled:opacity-50"
            />

            <button
              type="submit"
              disabled={(!input.trim() && attachments.length === 0) || sending || halted}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-35 text-black font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </div>
        </form>
      </div>

      {/* Right Context & Verification Inspector */}
      <aside className="hidden xl:flex w-72 border-l border-white/10 bg-[#05070d]/85 flex-col shrink-0 overflow-y-auto p-4 space-y-6">
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
            Active Context Scope
          </div>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Toggle which user-approved memories are sent to AETHER for this session.
          </p>
          {memories.length === 0 ? (
            <div className="text-xs text-zinc-500 pt-1">No approved memories available.</div>
          ) : (
            <div className="space-y-1.5 pt-1 max-h-60 overflow-y-auto">
              {memories.slice(0, 15).map((mem) => {
                const checked = selectedMemoryIds.includes(mem.id);
                return (
                  <label
                    key={mem.id}
                    className="flex items-start gap-2 p-2 rounded-xl hover:bg-white/[0.05] cursor-pointer text-xs transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMemoryContext(mem.id)}
                      className="mt-0.5 accent-cyan-400"
                    />
                    <span className="min-w-0">
                      <span className="block text-zinc-200 font-medium truncate">{mem.title}</span>
                      <span className="block text-[11px] text-zinc-500">
                        {mem.category}
                        {mem.sensitivity === 'sensitive' ? ' · sensitive' : ''}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-white/10 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
            Execution Verification
          </div>
          {!lastTrace ? (
            <p className="text-xs text-zinc-500">No completed turn yet in this session.</p>
          ) : (
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-zinc-500">Routed Agent</dt>
                <dd className="font-mono text-cyan-300 font-medium">{lastTrace.routedAgent}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-zinc-500">Model</dt>
                <dd className="font-mono text-zinc-200">{lastTrace.modelUsed}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-zinc-500">Duration</dt>
                <dd className="font-mono tabular-nums text-zinc-200">{lastTrace.durationMs} ms</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-zinc-500">Attempts</dt>
                <dd className="font-mono tabular-nums text-zinc-200">
                  {lastTrace.attempts}/{lastTrace.maxRetries}
                </dd>
              </div>
              <div className="pt-1 text-zinc-400 leading-relaxed">{lastTrace.verificationSummary}</div>
            </dl>
          )}
        </div>

        <div className="pt-4 border-t border-white/10 space-y-1.5 text-xs">
          <div className="font-semibold uppercase tracking-[0.14em] text-zinc-300">
            Multimodal & Editing
          </div>
          <p className="text-zinc-500 leading-relaxed">
            Attach images to click-select, crop, adjust optics, or ask AETHER directly (e.g.,
            “crop center and make it dramatic noir”). You can also attach PDFs, code, CSV, JSON,
            and audio files.
          </p>
        </div>
      </aside>

      <ImageEditorModal
        open={Boolean(editingTarget?.dataUrl)}
        sourceName={editingTarget?.name ?? 'image.png'}
        sourceDataUrl={editingTarget?.dataUrl ?? ''}
        onClose={() => setEditingTarget(null)}
        onSave={(editedDataUrl, _recipe, sendImmediately) => {
          void handleSaveEditedImage(editedDataUrl, sendImmediately);
        }}
      />

      <ConfirmDialog
        open={deleteTargetId !== null}
        title="Delete Conversation Thread"
        description="This permanently removes the selected conversation thread and its messages from your workspace."
        confirmLabel="Delete Thread"
        tone="danger"
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            void onDeleteThread(deleteTargetId);
          }
          setDeleteTargetId(null);
        }}
      />
    </div>
  );
}
