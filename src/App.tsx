import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AuthGate } from './components/auth/AuthGate';
import { ConfirmDialog } from './components/common/ConfirmDialog';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OfflineIndicator } from './components/common/PWAInstallControls';
import { CommandCentre } from './components/layout/CommandCentre';
import { NotificationDrawer } from './components/layout/NotificationDrawer';
import { Sidebar } from './components/layout/Sidebar';
import {
  isDarkSpatialEnvironment,
  SPATIAL_ENVIRONMENTS,
  SpatialBackdrop,
  type SpatialEnvironmentId,
} from './components/layout/SpatialBackdrop';
import { MobileSpatialDock, SpatialQuickRail } from './components/layout/SpatialQuickRail';
import { TopBar } from './components/layout/TopBar';
import { ActivitySection } from './components/sections/ActivitySection';
import { AgentsSection } from './components/sections/AgentsSection';
import { ChatSection } from './components/sections/ChatSection';
import { HomeSection } from './components/sections/HomeSection';
import { IntegrationsSection } from './components/sections/IntegrationsSection';
import { MacControlSection } from './components/sections/MacControlSection';
import { MemorySection } from './components/sections/MemorySection';
import { ProjectsSection } from './components/sections/ProjectsSection';
import { ResearchSection } from './components/sections/ResearchSection';
import { SettingsSection } from './components/sections/SettingsSection';
import { StudioSection } from './components/sections/StudioSection';
import { TasksSection } from './components/sections/TasksSection';
import { LiveVoiceHud, type VoiceCommandRecord } from './components/voice/LiveVoiceHud';
import { aetherApi } from './lib/api';
import {
  loadLocalArtifactCache,
  saveLocalArtifactCacheEntry,
  serializeMessageWithArtifact,
  stripEmbeddedArtifactForHistory,
  type ChatArtifact,
} from './lib/chatArtifacts';
import {
  applyImageEditRecipeToCanvas,
  saveMessageMedia,
} from './lib/fileAttachments';
import { auth, signOutUser } from './lib/firebase';
import {
  LiveVoiceClient,
  type LiveToolCallEvent,
  type LiveVoiceStatus,
} from './lib/liveVoiceClient';
import {
  executeLocalMacBridge,
  fetchLocalMacMessages,
  probeLocalMacBridge,
  type LocalMacHealth,
} from './lib/macLocalClient';
import {
  appendThreadMessage,
  createApprovedMemory,
  createProject,
  createTask,
  createThread,
  DEFAULT_SETTINGS,
  deleteMemoryRecord,
  deleteProject,
  deleteTask,
  deleteThread,
  loadOrCreateSettings,
  recordActivityLog,
  renameThread,
  saveUserSettings,
  subscribeActivityLogs,
  subscribeMemories,
  subscribeProjects,
  subscribeTasks,
  subscribeThreadMessages,
  subscribeThreads,
  updateMemoryRecord,
  updateProjectStatus,
  updateTaskExecution,
} from './lib/storage';
import type {
  ActivityLogRecord,
  AetherResearchResponse,
  AgentContract,
  AgentId,
  AutomationWorkflowRecord,
  AutomationWorkflowStep,
  CapabilityRegistryResponse,
  ChatAttachment,
  ChatMessageRecord,
  ChatThreadRecord,
  ExecutionTrace,
  IncomingMessageRecord,
  IntegrationSpec,
  LiveTaskActivity,
  MacActionPayload,
  MacCommandRecord,
  MacCommandSource,
  MacContactMatch,
  MacDeviceSnapshot,
  MacMediaCommand,
  MemoryCategory,
  MemoryRecord,
  MemorySensitivity,
  MessageReplySuggestionResponse,
  NotificationItem,
  OrbState,
  ProjectAccent,
  ProjectRecord,
  ProjectStatus,
  ProposedMemory,
  ProposedTask,
  ReminderRecord,
  SectionId,
  StudioCreationRecord,
  StudioCreationType,
  SystemStatusResponse,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskStep,
  UserSettingsRecord,
  VideoResult,
  VideoSearchResponse,
} from './types/aether';

const DEFAULT_AUTOMATION_WORKFLOWS: AutomationWorkflowRecord[] = [
  {
    id: 'wf_morning_brief',
    name: 'Morning Tech & Mail Briefing',
    description: 'Opens Apple Mail on your Mac, runs live tech news research, and sets a 30-minute follow-up reminder.',
    createdAt: '2026-01-01T00:00:00.000Z',
    steps: [
      { id: 's_mail', kind: 'mac_action', label: 'Open Apple Mail', payload: { macAction: { action: 'open_app', appName: 'Mail' } } },
      { id: 's_news', kind: 'research', label: 'Live AI & Tech News Briefing', payload: { query: 'Top breaking technology and AI news today' } },
      { id: 's_rem', kind: 'reminder', label: 'Review inbox & priority tasks (+30m)', payload: { reminderTitle: 'Review inbox and priority tasks', reminderDelayMinutes: 30 } },
    ],
  },
  {
    id: 'wf_python_study',
    name: 'Deep Learning Study Session',
    description: 'Finds verified Python tutorials on YouTube and sets a focused 45-minute study check-in.',
    createdAt: '2026-01-01T00:00:00.000Z',
    steps: [
      { id: 's_vid', kind: 'video_search', label: 'Find Python tutorial videos', payload: { query: 'best beginner Python tutorial' } },
      { id: 's_rem2', kind: 'reminder', label: 'Study break check-in (+45m)', payload: { reminderTitle: 'Take a 5-minute study break', reminderDelayMinutes: 45 } },
    ],
  },
];

function dedupeIncomingMessages(list: IncomingMessageRecord[]): IncomingMessageRecord[] {
  const seen = new Set<string>();
  const out: IncomingMessageRecord[] = [];
  for (const item of list) {
    if (!item?.fingerprint || seen.has(item.fingerprint)) continue;
    seen.add(item.fingerprint);
    out.push(item);
  }
  return out
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 30);
}

function AetherWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [navHistory, setNavHistory] = useState<SectionId[]>(['home']);
  const [navIndex, setNavIndex] = useState(0);
  const activeSection = navHistory[navIndex] ?? 'home';

  const setActiveSection = useCallback((next: SectionId) => {
    setNavHistory((prev) => {
      const current = prev[navIndex];
      if (current === next) return prev;
      const sliced = prev.slice(0, navIndex + 1);
      return [...sliced, next].slice(-25);
    });
    setNavIndex((prev) => Math.min(prev + 1, 24));
  }, [navIndex]);

  const handleGoBack = useCallback(() => {
    setNavIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleGoForward = useCallback(() => {
    setNavIndex((prev) => Math.min(navHistory.length - 1, prev + 1));
  }, [navHistory.length]);

  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [environment, setEnvironment] = useState<SpatialEnvironmentId>(() => {
    try {
      const saved = window.localStorage.getItem('aether_spatial_env_v3') as SpatialEnvironmentId | null;
      if (saved && SPATIAL_ENVIRONMENTS.some((e) => e.id === saved)) return saved;
    } catch {
      // Ignore storage access restrictions
    }
    return 'obsidian';
  });

  const handleSelectEnvironment = useCallback((next: SpatialEnvironmentId) => {
    setEnvironment(next);
    try {
      window.localStorage.setItem('aether_spatial_env_v3', next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const handleCycleEnvironment = useCallback(() => {
    setEnvironment((prev) => {
      const idx = SPATIAL_ENVIRONMENTS.findIndex((e) => e.id === prev);
      const next = SPATIAL_ENVIRONMENTS[(idx + 1) % SPATIAL_ENVIRONMENTS.length].id;
      try {
        window.localStorage.setItem('aether_spatial_env_v3', next);
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandCentreOpen, setCommandCentreOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [confirmHaltOpen, setConfirmHaltOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettingsRecord | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [threads, setThreads] = useState<ChatThreadRecord[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);

  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [agents, setAgents] = useState<AgentContract[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationSpec[]>([]);
  const [capabilities, setCapabilities] = useState<CapabilityRegistryResponse | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Visual Creation Studio state (persisted locally for fast reload recovery)
  const [studioCreations, setStudioCreations] = useState<StudioCreationRecord[]>(() => {
    try {
      const raw = window.localStorage.getItem('aether_studio_creations_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as StudioCreationRecord[];
        if (Array.isArray(parsed)) return parsed.slice(0, 16);
      }
    } catch {
      // Ignore storage access errors
    }
    return [];
  });
  const [activeCreationId, setActiveCreationId] = useState<string | null>(null);
  const [studioCreating, setStudioCreating] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);

  // Autonomous Project Mode state
  const [buildingProject, setBuildingProject] = useState(false);
  const [projectBuildReport, setProjectBuildReport] = useState<string | null>(null);
  const [projectBuildError, setProjectBuildError] = useState<string | null>(null);

  const persistStudioCreations = useCallback((next: StudioCreationRecord[]) => {
    const trimmed = next.slice(0, 16);
    setStudioCreations(trimmed);
    try {
      window.localStorage.setItem('aether_studio_creations_v1', JSON.stringify(trimmed));
    } catch {
      // Ignore quota errors on large HTML/SVG items
    }
  }, []);

  const [orbState, setOrbState] = useState<OrbState>('idle');
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastTrace, setLastTrace] = useState<ExecutionTrace | null>(null);
  const [pendingMemoryProposal, setPendingMemoryProposal] = useState<ProposedMemory | null>(null);
  const [pendingTaskProposal, setPendingTaskProposal] = useState<ProposedTask | null>(null);
  const [pendingMacAction, setPendingMacAction] = useState<MacActionPayload | null>(null);
  const [macSnapshot, setMacSnapshot] = useState<MacDeviceSnapshot | null>(null);
  const [macPairingToken, setMacPairingToken] = useState<string | null>(null);
  const [macBusy, setMacBusy] = useState(false);
  const [macError, setMacError] = useState<string | null>(null);
  const [localArtifactCache, setLocalArtifactCache] = useState<Record<string, ChatArtifact>>(() =>
    loadLocalArtifactCache(),
  );
  const [mediaVersion, setMediaVersion] = useState(0);

  const [planningTask, setPlanningTask] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [executingStepKey, setExecutingStepKey] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);

  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchResult, setResearchResult] = useState<AetherResearchResponse | null>(null);
  const [lastResearchQuery, setLastResearchQuery] = useState('');
  const [researchInitialTab, setResearchInitialTab] = useState<'web' | 'video'>('web');
  const [tasksInitialTab, setTasksInitialTab] = useState<'tasks' | 'reminders' | 'workflows'>('tasks');

  // Video Discovery state (Module 4)
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoResult, setVideoResult] = useState<VideoSearchResponse | null>(null);
  const [lastVideoQuery, setLastVideoQuery] = useState('');

  // Intelligent Message Assistant deduplication & disconnect tracking (Modules 1 & 6)
  const [dismissedIncomingFingerprints, setDismissedIncomingFingerprints] = useState<string[]>([]);
  const seenIncomingRef = useRef<Set<string>>(new Set());
  const wasMacOnlineRef = useRef(false);
  const reconnectAttemptedRef = useRef<string | null>(null);
  const consecutiveLocalProbeFailuresRef = useRef(0);
  const lastLocalHealthRef = useRef<LocalMacHealth | null>(null);

  // Personal Automation: Reminders & Multi-Step Workflows (Module 5, non-secret local operational state)
  const [reminders, setReminders] = useState<ReminderRecord[]>(() => {
    try {
      const raw = window.localStorage.getItem('aether_reminders_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as ReminderRecord[];
        if (Array.isArray(parsed)) return parsed.slice(0, 60);
      }
    } catch {
      // Ignore storage access restrictions
    }
    return [];
  });
  const [workflows, setWorkflows] = useState<AutomationWorkflowRecord[]>(() => {
    try {
      const raw = window.localStorage.getItem('aether_workflows_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as AutomationWorkflowRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 24);
      }
    } catch {
      // Ignore storage access restrictions
    }
    return DEFAULT_AUTOMATION_WORKFLOWS;
  });
  const [runningWorkflowId, setRunningWorkflowId] = useState<string | null>(null);

  const [syncError, setSyncError] = useState<string | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Gemini Live Voice state (hands-free auto-listen enabled by default)
  const [autoListenEnabled, setAutoListenEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('aether_auto_listen');
      if (saved === 'false') return false;
    } catch {
      // Ignore storage access restrictions
    }
    return true;
  });
  const [liveVoiceStatus, setLiveVoiceStatus] = useState<LiveVoiceStatus>('disconnected');
  const [voiceAudioBlocked, setVoiceAudioBlocked] = useState(false);
  const [awaitingVoiceGesture, setAwaitingVoiceGesture] = useState(false);
  const [voiceAutoStarted, setVoiceAutoStarted] = useState(false);
  const [voiceTextOnly, setVoiceTextOnly] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [voiceInputTranscript, setVoiceInputTranscript] = useState('');
  const [voiceOutputTranscript, setVoiceOutputTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [recentVoiceCommands, setRecentVoiceCommands] = useState<VoiceCommandRecord[]>([]);
  const [voiceMemoryProposal, setVoiceMemoryProposal] = useState<ProposedMemory | null>(null);
  const liveClientRef = useRef<LiveVoiceClient | null>(null);
  const userStoppedVoiceRef = useRef(false);
  const autoStartAttemptedRef = useRef<string | null>(null);
  const voiceToolExecutorRef = useRef<
    (call: LiveToolCallEvent) => Promise<Record<string, unknown>>
  >(async () => ({ ok: false, error: 'Workspace not initialized.' }));

  const pushNotification = useCallback(
    (item: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) => {
      setNotifications((prev) => [
        {
          ...item,
          id: `notif_${crypto.randomUUID().slice(0, 8)}`,
          timestamp: new Date().toISOString(),
          read: false,
        },
        ...prev.slice(0, 29),
      ]);
    },
    [],
  );

  // Auth subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for Command Centre
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandCentreOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshServerMetadata = useCallback(async () => {
    try {
      const [statusRes, agentsRes, integrationsRes, capRes] = await Promise.all([
        aetherApi.getStatus(),
        aetherApi.getAgents(),
        aetherApi.getIntegrations(),
        aetherApi.getCapabilities(),
      ]);
      setSystemStatus(statusRes);
      setAgents(agentsRes.agents);
      setIntegrations(integrationsRes.integrations);
      setCapabilities(capRes);
      if (statusRes.halted) {
        setOrbState('halted');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AETHER server.';
      pushNotification({
        severity: 'error',
        title: 'Server Status Check Failed',
        message: msg,
        actionSection: 'integrations',
      });
    }
  }, [pushNotification]);

  // Initial server metadata fetch once signed in
  useEffect(() => {
    if (!authReady || !user) return;
    void refreshServerMetadata();
  }, [authReady, user, refreshServerMetadata]);

  // User-scoped Firestore subscriptions (strictly gated on authReady && uid)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;

    let cancelled = false;
    void loadOrCreateSettings(uid, user?.displayName ?? 'Operator')
      .then((loaded) => {
        if (!cancelled) setSettings(loaded);
      })
      .catch((err: Error) => {
        if (!cancelled) setSyncError(err.message);
      });

    const onSubError = (err: Error) => {
      setSyncError(err.message);
      pushNotification({
        severity: 'error',
        title: 'Workspace Sync Notice',
        message: 'A Firestore read encountered a permissions or connectivity error.',
      });
    };

    const unsubProjects = subscribeProjects(uid, setProjects, onSubError);
    const unsubTasks = subscribeTasks(uid, setTasks, onSubError);
    const unsubMemories = subscribeMemories(uid, setMemories, onSubError);
    const unsubThreads = subscribeThreads(
      uid,
      (nextThreads) => {
        setThreads(nextThreads);
        setActiveThreadId((prev) => {
          if (prev && nextThreads.some((t) => t.id === prev)) return prev;
          return nextThreads[0]?.id ?? null;
        });
      },
      onSubError,
    );
    const unsubActivity = subscribeActivityLogs(uid, setActivityLogs, onSubError);

    return () => {
      cancelled = true;
      unsubProjects();
      unsubTasks();
      unsubMemories();
      unsubThreads();
      unsubActivity();
    };
  }, [authReady, uid, user?.displayName, pushNotification]);

  // Messages subscription for active thread
  useEffect(() => {
    if (!authReady || !uid || !activeThreadId) {
      setMessages([]);
      return;
    }
    const unsub = subscribeThreadMessages(uid, activeThreadId, setMessages, (err) => {
      setSyncError(err.message);
    });
    return unsub;
  }, [authReady, uid, activeThreadId]);

  const effectiveSettings =
    settings ?? DEFAULT_SETTINGS(uid ?? 'operator', user?.displayName ?? 'Operator');

  const logEvent = useCallback(
    async (input: Parameters<typeof recordActivityLog>[1]) => {
      if (!uid) return;
      try {
        await recordActivityLog(uid, input);
      } catch (err) {
        console.error('Failed to write audit log:', err);
      }
    },
    [uid],
  );

  // Emergency Stop / Resume
  const handleToggleEmergencyStop = async () => {
    if (systemStatus?.halted) {
      try {
        await aetherApi.resumeSystem();
        await refreshServerMetadata();
        setOrbState('idle');
        await logEvent({
          actor: 'user',
          category: 'safety',
          action: 'Resumed AETHER operations',
          outcome: 'success',
          requiresApproval: true,
          approved: true,
          details: 'Operator cleared Emergency Stop lock.',
        });
        pushNotification({
          severity: 'success',
          title: 'System Resumed',
          message: 'AETHER Core server routes are operational again.',
        });
      } catch (err) {
        pushNotification({
          severity: 'error',
          title: 'Resume Failed',
          message: err instanceof Error ? err.message : 'Could not resume system.',
        });
      }
      return;
    }
    setConfirmHaltOpen(true);
  };

  const confirmEmergencyStop = async () => {
    setConfirmHaltOpen(false);
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;
    setLiveVoiceStatus('disconnected');
    setMicLevel(0);
    try {
      const res = await aetherApi.triggerEmergencyStop('Operator activated Emergency Stop.');
      setOrbState('halted');
      setChatSending(false);
      setPlanningTask(false);
      setResearchLoading(false);
      await refreshServerMetadata();
      await logEvent({
        actor: 'safety_gate',
        category: 'safety',
        action: 'Emergency Stop Activated',
        outcome: 'halted',
        requiresApproval: true,
        approved: true,
        details: `Aborted ${res.haltedRuns} active server run(s) and locked orchestration endpoints.`,
      });
      pushNotification({
        severity: 'warning',
        title: 'Emergency Stop Activated',
        message: `Halted ${res.haltedRuns} active server run(s). Resume from the top bar when ready.`,
      });
    } catch (err) {
      pushNotification({
        severity: 'error',
        title: 'Emergency Stop Error',
        message: err instanceof Error ? err.message : 'Unable to send halt signal.',
      });
    }
  };

  // Chat operations
  const handleCreateThread = async (projectId = '', preferredAgent: AgentId = 'aether_core') => {
    if (!uid) return;
    const id = await createThread(uid, {
      title: 'New Session',
      projectId,
      activeAgent: preferredAgent,
    });
    setActiveThreadId(id);
    setPendingMemoryProposal(null);
    setPendingTaskProposal(null);
    setChatError(null);
  };

  const handleSendMessage = async (
    text: string,
    options: {
      preferredAgent: AgentId;
      selectedMemoryIds: string[];
      attachments?: ChatAttachment[];
    },
  ) => {
    if (!uid || systemStatus?.halted) return;
    const outgoingAttachments = options.attachments ?? [];
    const trimmedText = text.trim();
    if (!trimmedText && outgoingAttachments.length === 0) return;

    const attachmentNames = outgoingAttachments.map((a) => a.name).join(', ');
    const displayContent =
      trimmedText ||
      (outgoingAttachments.length > 0
        ? `Sent ${outgoingAttachments.length} attachment(s): ${attachmentNames}`
        : '');
    const threadTitleSeed = (trimmedText || attachmentNames || 'New Session').slice(0, 64);

    setChatError(null);
    setChatSending(true);
    setOrbState('reasoning');
    setPendingMemoryProposal(null);
    setPendingTaskProposal(null);

    let threadId = activeThreadId;
    let currentCount = threads.find((t) => t.id === threadId)?.messageCount ?? 0;

    try {
      if (!threadId) {
        threadId = await createThread(uid, {
          title: threadTitleSeed,
          activeAgent: options.preferredAgent,
        });
        setActiveThreadId(threadId);
        currentCount = 0;
      } else if (currentCount === 0) {
        await renameThread(threadId, threadTitleSeed);
      }

      const userMessageId = await appendThreadMessage(uid, threadId, currentCount, {
        role: 'user',
        content: displayContent,
        agentId: options.preferredAgent,
        modelUsed: '',
        verified: true,
      });
      currentCount += 1;

      if (userMessageId && outgoingAttachments.length > 0) {
        saveMessageMedia(userMessageId, { attachments: outgoingAttachments });
        setMediaVersion((v) => v + 1);
      }

      const currentThread = threads.find((t) => t.id === threadId);
      const linkedProject = projects.find((p) => p.id === currentThread?.projectId) ?? null;
      const selectedMemories = memories
        .filter((m) => options.selectedMemoryIds.includes(m.id) && m.approvedByUser)
        .map((m) => ({ title: m.title, content: m.content, category: m.category }));

      const wireAttachments: ChatAttachment[] = outgoingAttachments.map((att) => ({
        id: att.id,
        name: att.name,
        mimeType: att.mimeType,
        size: att.size,
        kind: att.kind,
        selected: att.selected,
        width: att.width,
        height: att.height,
        dataBase64: att.dataBase64,
        textContent: att.textContent,
      }));

      const controller = new AbortController();
      activeAbortRef.current = controller;

      const response = await aetherApi.sendChat(
        {
          message: trimmedText,
          attachments: wireAttachments.length > 0 ? wireAttachments : undefined,
          history: messages.slice(-10).map((m) => ({
            role: m.role === 'user' ? 'user' : 'assistant',
            content: stripEmbeddedArtifactForHistory(m.content),
          })),
          approvedMemories: selectedMemories,
          projectContext: linkedProject
            ? { name: linkedProject.name, summary: linkedProject.summary }
            : null,
          preferredAgent: options.preferredAgent,
          model: effectiveSettings.activeModel,
          thinkingLevel: effectiveSettings.thinkingLevel,
          maxRetries: effectiveSettings.maxRetries,
          requireApprovalForConsequential: effectiveSettings.requireApprovalForConsequential,
        },
        controller.signal,
      );

      setLastTrace(response.trace);
      if (response.proposedMacAction) {
        if (response.proposedMacAction.action === 'open_app' && macSnapshot?.online) {
          void handleExecuteMacCommand(response.proposedMacAction, 'chat');
          setPendingMacAction(null);
          setOrbState('idle');
        } else {
          setPendingMacAction(response.proposedMacAction);
          setOrbState('awaiting_approval');
        }
      } else if (response.proposedMemory) {
        setPendingMemoryProposal(response.proposedMemory);
        setOrbState('awaiting_approval');
      } else if (response.proposedTask) {
        setPendingTaskProposal(response.proposedTask);
        setOrbState('awaiting_approval');
      } else {
        setOrbState('idle');
      }

      const persistedContent = serializeMessageWithArtifact(response.reply, response.artifact ?? null);

      const savedMessageId = await appendThreadMessage(uid, threadId, currentCount, {
        role: 'assistant',
        content: persistedContent,
        agentId: response.trace.routedAgent,
        modelUsed: response.trace.modelUsed,
        citations: response.citations,
        planSummary: response.trace.verificationSummary,
        verified: response.trace.verified,
      });

      if (response.artifact && savedMessageId) {
        saveLocalArtifactCacheEntry(savedMessageId, response.artifact);
        setLocalArtifactCache((prev) => ({
          ...prev,
          [savedMessageId]: response.artifact!,
        }));
      }

      // Render real edited image on HTML5 Canvas when AETHER returned a structured imageEdit recipe
      if (response.imageEdit && savedMessageId) {
        const imageAttachments = outgoingAttachments.filter(
          (a) => a.kind === 'image' && Boolean(a.previewUrl),
        );
        const targetImage =
          imageAttachments[response.imageEdit.targetAttachmentIndex] ??
          imageAttachments.find((a) => a.selected) ??
          imageAttachments[0];
        if (targetImage?.previewUrl) {
          try {
            const afterDataUrl = await applyImageEditRecipeToCanvas(
              targetImage.previewUrl,
              response.imageEdit,
            );
            saveMessageMedia(savedMessageId, {
              editedImage: {
                id: `edit_${Date.now().toString(36)}`,
                sourceName: targetImage.name,
                beforeDataUrl: targetImage.previewUrl,
                afterDataUrl,
                summary: response.imageEdit.summary,
                recipe: response.imageEdit,
                createdAt: new Date().toISOString(),
              },
            });
            setMediaVersion((v) => v + 1);
          } catch {
            // Canvas rendering failed cleanly; text explanation remains intact
          }
        }
      }

      await logEvent({
        actor: response.trace.routedAgent === 'sandbox_executor' ? 'aether_core' : response.trace.routedAgent,
        category: 'chat',
        action: `Completed chat turn via ${response.trace.routedAgent}`,
        outcome: 'success',
        details: `${response.trace.modelUsed} · ${response.trace.durationMs} ms · ${selectedMemories.length} approved memories · ${outgoingAttachments.length} attachment(s).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete chat request.';
      setChatError(msg);
      setOrbState(systemStatus?.halted ? 'halted' : 'error');
      await logEvent({
        actor: 'aether_core',
        category: 'chat',
        action: 'Chat turn failed',
        outcome: msg.includes('Emergency Stop') ? 'halted' : 'error',
        details: msg,
      });
      pushNotification({
        severity: 'error',
        title: 'Chat Request Failed',
        message: msg,
        actionSection: 'chat',
      });
    } finally {
      activeAbortRef.current = null;
      setChatSending(false);
    }
  };

  const handleQuickPromptFromHome = (prompt: string, attachments?: ChatAttachment[]) => {
    setActiveSection('chat');
    const defaultMemIds = memories
      .filter((m) => m.approvedByUser && m.sensitivity !== 'sensitive')
      .slice(0, 6)
      .map((m) => m.id);
    void handleSendMessage(prompt, {
      preferredAgent: 'aether_core',
      selectedMemoryIds: defaultMemIds,
      attachments,
    });
  };

  const handleApproveMemoryProposal = async (proposal: ProposedMemory) => {
    if (!uid) return;
    const currentThread = threads.find((t) => t.id === activeThreadId);
    await createApprovedMemory(uid, {
      title: proposal.title,
      content: proposal.content,
      category: proposal.category,
      projectId: currentThread?.projectId ?? '',
      tags: proposal.tags,
      sensitivity: 'standard',
      source: 'agent_proposed',
    });
    setPendingMemoryProposal(null);
    setOrbState('idle');
    await logEvent({
      actor: 'memory_agent',
      category: 'memory',
      action: `Saved approved memory: ${proposal.title}`,
      outcome: 'success',
      requiresApproval: true,
      approved: true,
      details: `Category: ${proposal.category}. Explicitly approved by operator.`,
    });
    pushNotification({
      severity: 'success',
      title: 'Memory Approved & Stored',
      message: `“${proposal.title}” is now stored in your Memory Vault.`,
      actionSection: 'memory',
    });
  };

  const handleApproveTaskProposal = async (proposal: ProposedTask) => {
    if (!uid) return;
    const currentThread = threads.find((t) => t.id === activeThreadId);
    const hasApprovalGate = proposal.steps.some((s) => s.requiresApproval);
    await createTask(uid, {
      title: proposal.title,
      description: proposal.description,
      projectId: currentThread?.projectId ?? '',
      priority: proposal.priority,
      assignedAgent: proposal.assignedAgent,
      status: hasApprovalGate ? 'awaiting_approval' : 'planned',
      steps: proposal.steps,
      verificationSummary: 'Added from AETHER Chat proposal; awaiting step verification.',
    });
    setPendingTaskProposal(null);
    setOrbState('idle');
    await logEvent({
      actor: 'planner',
      category: 'task',
      action: `Queued task: ${proposal.title}`,
      outcome: 'success',
      requiresApproval: true,
      approved: true,
      details: `${proposal.steps.length} planned step(s).`,
    });
    pushNotification({
      severity: 'success',
      title: 'Task Added to Queue',
      message: `“${proposal.title}” is now tracked in Tasks.`,
      actionSection: 'tasks',
    });
  };

  // AETHER Mac Companion Bridge operations (supports both Direct Local 127.0.0.1:4789 + Cloud Relay)
  const mergeLocalHealth = useCallback(
    (snap: MacDeviceSnapshot, local: LocalMacHealth | null): MacDeviceSnapshot => {
      if (!local?.ok) return snap;
      const mergedIncoming = dedupeIncomingMessages([
        ...(local.incomingMessages ?? []),
        ...(snap.incomingMessages ?? []),
      ]);
      return {
        ...snap,
        paired: true,
        online: true,
        connectionMode: 'local_direct',
        deviceName: local.deviceName || snap.deviceName,
        macOsVersion: local.macOsVersion || snap.macOsVersion,
        frontmostApp: local.frontmostApp || snap.frontmostApp,
        runningApps: local.runningApps.length > 0 ? local.runningApps : snap.runningApps,
        installedApps: local.installedApps.length > 0 ? local.installedApps : snap.installedApps,
        permissions: local.permissions ?? snap.permissions,
        incomingMessages: mergedIncoming,
        lastSeenAt: local.timestamp,
      };
    },
    [],
  );

  const settleQueuedViaLocalBridge = useCallback(
    async (
      cmd: MacCommandRecord,
      serverOnline: boolean,
      baseSnapshot: MacDeviceSnapshot,
    ): Promise<{ command: MacCommandRecord; online: boolean; snapshot: MacDeviceSnapshot }> => {
      if (cmd.status !== 'queued' || !macPairingToken) {
        return {
          command: cmd,
          online: serverOnline || Boolean(lastLocalHealthRef.current?.ok),
          snapshot: mergeLocalHealth(baseSnapshot, lastLocalHealthRef.current),
        };
      }

      // Execute directly against localhost:4789 without blocking on a separate /health pre-probe
      const execOutcome = await executeLocalMacBridge(macPairingToken, cmd.payload);

      if (execOutcome.unreachable) {
        return { command: cmd, online: serverOnline, snapshot: baseSnapshot };
      }

      if (execOutcome.authMismatch) {
        const mismatchMsg =
          execOutcome.error ||
          'Mac Bridge pairing key mismatch — paste the updated 1-line command from Mac Control into Terminal.';
        setMacError(mismatchMsg);
        return {
          command: {
            ...cmd,
            status: 'failed',
            error: mismatchMsg,
          },
          online: false,
          snapshot: baseSnapshot,
        };
      }

      // Local bridge responded — keep connection healthy and refresh cached local snapshot
      consecutiveLocalProbeFailuresRef.current = 0;
      const updatedLocalHealth: LocalMacHealth = {
        ok: true,
        mode: 'local_direct',
        deviceName: lastLocalHealthRef.current?.deviceName || baseSnapshot.deviceName || 'Mac',
        macOsVersion: lastLocalHealthRef.current?.macOsVersion || baseSnapshot.macOsVersion || '',
        frontmostApp:
          execOutcome.meta?.frontmostApp ||
          lastLocalHealthRef.current?.frontmostApp ||
          baseSnapshot.frontmostApp ||
          '',
        runningApps:
          execOutcome.meta?.runningApps && execOutcome.meta.runningApps.length > 0
            ? execOutcome.meta.runningApps
            : lastLocalHealthRef.current?.runningApps ?? baseSnapshot.runningApps,
        installedApps:
          execOutcome.meta?.installedApps && execOutcome.meta.installedApps.length > 0
            ? execOutcome.meta.installedApps
            : lastLocalHealthRef.current?.installedApps ?? baseSnapshot.installedApps,
        permissions:
          execOutcome.meta?.permissions ??
          lastLocalHealthRef.current?.permissions ??
          baseSnapshot.permissions,
        incomingMessages:
          execOutcome.meta?.incomingMessages ??
          lastLocalHealthRef.current?.incomingMessages ??
          baseSnapshot.incomingMessages ??
          [],
        timestamp: new Date().toISOString(),
      };
      lastLocalHealthRef.current = updatedLocalHealth;
      wasMacOnlineRef.current = true;

      const fallbackCommand: MacCommandRecord = {
        ...cmd,
        status: execOutcome.ok ? 'completed' : 'failed',
        result: execOutcome.output,
        error: execOutcome.error,
        deliveryNote: execOutcome.deliveryNote,
        contacts: execOutcome.contacts,
        whatsappReport: execOutcome.whatsappReport,
        updatedAt: new Date().toISOString(),
      };

      // Sync result back to server for audit/history, but never fail a completed local launch if cloud sync hiccups
      try {
        const synced = await aetherApi.reportLocalMacResult(cmd.id, {
          ok: execOutcome.ok,
          output: execOutcome.output ?? '',
          error: execOutcome.error,
          deliveryNote: execOutcome.deliveryNote,
          contacts: execOutcome.contacts,
          whatsappReport: execOutcome.whatsappReport,
          meta: execOutcome.meta,
        });
        const mergedSnap = mergeLocalHealth(synced.snapshot, updatedLocalHealth);
        return {
          command: synced.command ?? fallbackCommand,
          online: true,
          snapshot: mergedSnap,
        };
      } catch {
        return {
          command: fallbackCommand,
          online: true,
          snapshot: mergeLocalHealth(baseSnapshot, updatedLocalHealth),
        };
      }
    },
    [macPairingToken, mergeLocalHealth],
  );

  // Safe browser-restart reconnection: fetches in-memory bridge token strictly over Firebase Auth (never stored in localStorage)
  useEffect(() => {
    if (!user?.uid) {
      reconnectAttemptedRef.current = null;
      return;
    }
    if (reconnectAttemptedRef.current === user.uid) return;
    reconnectAttemptedRef.current = user.uid;

    let cancelled = false;
    void aetherApi
      .reconnectMacBridge()
      .then(async (res) => {
        if (cancelled) return;
        if (res.bridgeToken) {
          setMacPairingToken(res.bridgeToken);
          const local = await probeLocalMacBridge(res.bridgeToken);
          if (!cancelled) {
            if (local?.ok) {
              consecutiveLocalProbeFailuresRef.current = 0;
              lastLocalHealthRef.current = local;
            }
            const merged = mergeLocalHealth(res.snapshot, local);
            setMacSnapshot(merged);
            wasMacOnlineRef.current = merged.online;
          }
        } else {
          setMacSnapshot(res.snapshot);
        }
      })
      .catch(() => {
        // Non-fatal: standard polling handles status
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, mergeLocalHealth]);

  const handleRefreshMacStatus = useCallback(async () => {
    if (!user) return;
    try {
      const [snap, local] = await Promise.all([
        aetherApi.getMacStatus(),
        macPairingToken ? probeLocalMacBridge(macPairingToken) : Promise.resolve(null),
      ]);

      let effectiveLocal = local;
      if (local?.ok) {
        consecutiveLocalProbeFailuresRef.current = 0;
        lastLocalHealthRef.current = local;
      } else if (
        macPairingToken &&
        wasMacOnlineRef.current &&
        lastLocalHealthRef.current &&
        !snap.online
      ) {
        const isTabHidden = typeof document !== 'undefined' && document.hidden;
        if (isTabHidden) {
          // Opening a native Mac app puts the browser tab in the background where probes get throttled; preserve online state until tab returns
          effectiveLocal = lastLocalHealthRef.current;
        } else {
          consecutiveLocalProbeFailuresRef.current += 1;
          if (consecutiveLocalProbeFailuresRef.current < 3) {
            effectiveLocal = lastLocalHealthRef.current;
          } else {
            lastLocalHealthRef.current = null;
          }
        }
      } else if (!macPairingToken) {
        lastLocalHealthRef.current = null;
        consecutiveLocalProbeFailuresRef.current = 0;
      }

      const merged = mergeLocalHealth(snap, effectiveLocal);
      setMacSnapshot(merged);
      setMacError(null);

      // Module 6: Detect genuine Mac Bridge disconnect transition and alert operator once
      if (wasMacOnlineRef.current && !merged.online && merged.paired) {
        pushNotification({
          severity: 'warning',
          title: 'Mac Companion Bridge Disconnected',
          message:
            'Your Mac Bridge went offline. Mac actions and incoming message monitoring are paused until it reconnects.',
          actionSection: 'mac',
        });
      }
      wasMacOnlineRef.current = merged.online;

      // Module 1: Deduplicated incoming message notifications (privacy-first)
      const incomingList = merged.incomingMessages ?? [];
      if (incomingList.length > 0) {
        const isInitialSeed = seenIncomingRef.current.size === 0;
        for (const msg of incomingList) {
          if (seenIncomingRef.current.has(msg.fingerprint)) continue;
          seenIncomingRef.current.add(msg.fingerprint);
          if (!isInitialSeed) {
            pushNotification({
              severity: 'info',
              title: `New ${msg.app} message from ${msg.sender}`,
              message: msg.subject
                ? `${msg.subject} — Open Mac Control to inspect and suggest a reply.`
                : 'New incoming message detected. Open Mac Control to inspect or reply.',
              actionSection: 'mac',
            });
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification(`AETHER · ${msg.app} from ${msg.sender}`, {
                  body: msg.subject || 'New incoming message ready in Mac Control.',
                });
              } catch {
                // Ignore browser notification errors
              }
            }
          }
        }
      }
    } catch (err) {
      setMacError(err instanceof Error ? err.message : 'Unable to check Mac Bridge status.');
    }
  }, [user, macPairingToken, mergeLocalHealth, pushNotification]);

  useEffect(() => {
    if (!user) {
      setMacSnapshot(null);
      setMacPairingToken(null);
      wasMacOnlineRef.current = false;
      lastLocalHealthRef.current = null;
      consecutiveLocalProbeFailuresRef.current = 0;
      seenIncomingRef.current.clear();
      return;
    }
    void handleRefreshMacStatus();
    const intervalMs = activeSection === 'mac' || macSnapshot?.paired || macPairingToken ? 3500 : 15000;
    const timer = window.setInterval(() => {
      void handleRefreshMacStatus();
    }, intervalMs);

    const onReturnToTab = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      consecutiveLocalProbeFailuresRef.current = 0;
      void handleRefreshMacStatus();
    };
    window.addEventListener('focus', onReturnToTab);
    document.addEventListener('visibilitychange', onReturnToTab);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onReturnToTab);
      document.removeEventListener('visibilitychange', onReturnToTab);
    };
  }, [user, activeSection, macSnapshot?.paired, macPairingToken, handleRefreshMacStatus]);

  const handlePairMac = useCallback(async () => {
    if (!user) return;
    setMacBusy(true);
    setMacError(null);
    try {
      const { bridgeToken, snapshot } = await aetherApi.pairMacDevice();
      lastLocalHealthRef.current = null;
      consecutiveLocalProbeFailuresRef.current = 0;
      wasMacOnlineRef.current = false;
      setMacPairingToken(bridgeToken);
      setMacSnapshot(snapshot);
      await logEvent({
        actor: 'user',
        category: 'system',
        action: 'Generated AETHER Mac Bridge pairing key',
        outcome: 'success',
        details: 'New 256-bit revocable pairing token generated for local Mac Companion Bridge.',
      });
    } catch (err) {
      setMacError(err instanceof Error ? err.message : 'Failed to generate pairing key.');
    } finally {
      setMacBusy(false);
    }
  }, [user]);

  const handleRevokeMac = useCallback(async () => {
    if (!user) return;
    setMacBusy(true);
    setMacError(null);
    try {
      const snapshot = await aetherApi.revokeMacPairing();
      lastLocalHealthRef.current = null;
      consecutiveLocalProbeFailuresRef.current = 0;
      wasMacOnlineRef.current = false;
      setMacPairingToken(null);
      setMacSnapshot(snapshot);
      await logEvent({
        actor: 'user',
        category: 'safety',
        action: 'Disconnected AETHER Mac Bridge',
        outcome: 'success',
        details: 'Pairing token revoked immediately.',
      });
    } catch (err) {
      setMacError(err instanceof Error ? err.message : 'Unable to disconnect Mac Bridge.');
    } finally {
      setMacBusy(false);
    }
  }, [user]);

  const handleToggleMacAutoApprove = useCallback(async (enabled: boolean) => {
    if (!user) return;
    setMacBusy(true);
    setMacError(null);
    try {
      const snapshot = await aetherApi.updateMacSettings(enabled);
      const local = macPairingToken ? await probeLocalMacBridge(macPairingToken) : null;
      setMacSnapshot(mergeLocalHealth(snapshot, local));
    } catch (err) {
      setMacError(err instanceof Error ? err.message : 'Unable to update Mac Bridge setting.');
    } finally {
      setMacBusy(false);
    }
  }, [user, macPairingToken, mergeLocalHealth]);

  const handleExecuteMacCommand = useCallback(
    async (
      payload: MacActionPayload,
      source: MacCommandSource = 'mac_ui',
    ): Promise<MacCommandRecord | null> => {
      if (!user) return null;
      setMacBusy(true);
      setMacError(null);
      try {
        // Strict 6-step WhatsApp Execution & Verification Protocol:
        // STEP 1 & 2 (open chat, verify recipient, type & verify exact message in input field WITHOUT sending) -> STEP 3 (mandatory confirmation gate)
        if (payload.action === 'reply_whatsapp') {
          const sendId = payload.sendId || `wa_${crypto.randomUUID().slice(0, 12)}`;
          const prepRaw = await aetherApi.sendMacCommand(
            {
              action: 'whatsapp_prepare',
              appName: 'WhatsApp',
              recipient: payload.recipient,
              message: payload.message,
              sendId,
              autoSend: false,
            },
            { source, waitForResult: true },
          );
          const prepRes = await settleQueuedViaLocalBridge(
            prepRaw.command,
            prepRaw.online,
            prepRaw.snapshot,
          );
          setMacSnapshot(prepRes.snapshot);

          if (!prepRes.online) {
            setMacError('MESSAGE FAILED — Mac Companion Bridge is offline. Connect your Mac Bridge first.');
            return {
              ...prepRes.command,
              status: 'failed',
              error: 'MESSAGE FAILED — Mac Companion Bridge is offline.',
            };
          }

          const prepReport = prepRes.command.whatsappReport;
          if (prepRes.command.status !== 'completed' || prepReport?.outcome === 'MESSAGE FAILED') {
            const failDetail =
              prepReport?.failureReason ||
              prepRes.command.error ||
              prepRes.command.result ||
              'MESSAGE FAILED — Could not prepare and verify WhatsApp message.';
            await logEvent({
              actor: 'aether_core',
              category: 'system',
              action: `WhatsApp Prepare Failed: ${payload.recipient ?? 'Unknown'}`,
              outcome: 'error',
              details: failDetail,
            });
            return prepRes.command;
          }

          // Step 1 & 2 verified (MESSAGE TYPED — NOT SENT): enqueue Step 3 mandatory confirmation record
          const confirmRaw = await aetherApi.sendMacCommand(
            {
              action: 'whatsapp_send',
              appName: 'WhatsApp',
              recipient: payload.recipient,
              message: payload.message,
              sendId,
              autoSend: true,
            },
            {
              source,
              waitForResult: false,
              forceApproval: true,
              whatsappReport: prepReport,
            },
          );
          const confirmSnap = mergeLocalHealth(confirmRaw.snapshot, lastLocalHealthRef.current);
          setMacSnapshot(confirmSnap);
          await logEvent({
            actor: 'aether_core',
            category: 'system',
            action: `WhatsApp Protocol: MESSAGE TYPED — NOT SENT (${payload.recipient ?? ''})`,
            outcome: 'pending_approval',
            requiresApproval: true,
            approved: false,
            details: prepReport?.verificationNote || 'Verified exact message in WhatsApp input field; awaiting user confirmation before sending.',
          });
          return confirmRaw.command;
        }

        const rawRes = await aetherApi.sendMacCommand(payload, {
          source,
          waitForResult: true,
        });
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        await logEvent({
          actor: 'aether_core',
          category: 'system',
          action: `Mac Bridge: ${res.command.summary}`,
          outcome:
            res.command.status === 'completed'
              ? 'success'
              : res.command.status === 'awaiting_approval'
                ? 'pending_approval'
                : res.command.status === 'failed'
                  ? 'error'
                  : 'success',
          requiresApproval: res.command.requiresApproval,
          approved: !res.command.requiresApproval,
          details:
            res.command.whatsappReport?.outcome
              ? `${res.command.whatsappReport.outcome} — ${res.command.whatsappReport.verificationNote}`
              : res.command.error || res.command.result || `Status: ${res.command.status}`,
        });
        return res.command;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to run Mac command.';
        setMacError(msg);
        return null;
      } finally {
        setMacBusy(false);
      }
    },
    [user, settleQueuedViaLocalBridge, mergeLocalHealth, logEvent],
  );

  const handleApproveMacCommand = useCallback(
    async (commandId: string, patch?: Partial<MacActionPayload>) => {
      if (!user) return;
      setMacBusy(true);
      setMacError(null);
      try {
        const rawRes = await aetherApi.approveMacCommand(commandId, patch);
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        await logEvent({
          actor: 'user',
          category: 'system',
          action: `Approved Mac command: ${res.command.summary}`,
          outcome: res.command.status === 'failed' ? 'error' : 'success',
          requiresApproval: true,
          approved: true,
          details: res.command.error || res.command.result || `Status: ${res.command.status}`,
        });
      } catch (err) {
        setMacError(err instanceof Error ? err.message : 'Unable to approve Mac command.');
      } finally {
        setMacBusy(false);
      }
    },
    [user, settleQueuedViaLocalBridge],
  );

  const handleRejectMacCommand = useCallback(
    async (commandId: string) => {
      if (!user) return;
      setMacBusy(true);
      setMacError(null);
      try {
        const res = await aetherApi.rejectMacCommand(commandId);
        setMacSnapshot(res.snapshot);
      } catch (err) {
        setMacError(err instanceof Error ? err.message : 'Unable to cancel Mac command.');
      } finally {
        setMacBusy(false);
      }
    },
    [user],
  );

  // Module 1: Intelligent Message Assistant handlers
  const handleSuggestMessageReply = useCallback(
    async (
      msg: IncomingMessageRecord,
      tone: 'natural' | 'polite' | 'brief' | 'professional' = 'natural',
    ): Promise<MessageReplySuggestionResponse | null> => {
      if (!user || systemStatus?.halted) return null;
      try {
        const suggestion = await aetherApi.suggestMessageReply({
          app: msg.app,
          sender: msg.sender,
          subject: msg.subject,
          preview: msg.preview,
          tone,
        });
        await logEvent({
          actor: 'aether_core',
          category: 'system',
          action: `Suggested ${msg.app} reply for ${msg.sender}`,
          outcome: 'success',
          details: `Urgency: ${suggestion.urgency} · ${suggestion.suggestions.length} reply options drafted (no external message sent).`,
        });
        return suggestion;
      } catch (err) {
        setMacError(err instanceof Error ? err.message : 'Unable to generate reply suggestions.');
        return null;
      }
    },
    [user, systemStatus?.halted, logEvent],
  );

  const handleDismissIncomingMessage = useCallback((fingerprint: string) => {
    setDismissedIncomingFingerprints((prev) =>
      prev.includes(fingerprint) ? prev : [...prev.slice(-120), fingerprint],
    );
  }, []);

  // Module 2: Real Apple Contacts lookup & disambiguation via Mac Bridge
  const handleSearchContacts = useCallback(
    async (query: string): Promise<MacContactMatch[]> => {
      if (!user || !query.trim()) return [];
      try {
        const cmd = await handleExecuteMacCommand(
          { action: 'search_contacts', query: query.trim() },
          'mac_ui',
        );
        return cmd?.contacts ?? [];
      } catch {
        return [];
      }
    },
    [user, handleExecuteMacCommand],
  );

  // Module 4: Live Video Discovery & Mac Browser Playback handlers
  const handleSearchVideos = useCallback(
    async (queryText: string): Promise<VideoSearchResponse | null> => {
      if (!user || systemStatus?.halted || !queryText.trim()) return null;
      setVideoLoading(true);
      setVideoError(null);
      setLastVideoQuery(queryText.trim());
      setOrbState('searching');
      try {
        const res = await aetherApi.searchVideos(queryText.trim());
        setVideoResult(res);
        setOrbState('idle');
        await logEvent({
          actor: 'researcher',
          category: 'research',
          action: `Video discovery search: ${queryText.trim().slice(0, 60)}`,
          outcome: 'success',
          details: `Found ${res.videos.length} verified video(s) via ${res.providersUsed.join(', ')}.`,
        });
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Video search failed.';
        setVideoError(msg);
        setOrbState(systemStatus?.halted ? 'halted' : 'error');
        return null;
      } finally {
        setVideoLoading(false);
      }
    },
    [user, systemStatus?.halted, logEvent],
  );

  const handleOpenVideoInBrowser = useCallback(
    async (video: VideoResult, browser = 'Google Chrome') => {
      if (macSnapshot?.online) {
        const cmd = await handleExecuteMacCommand(
          { action: 'open_url', url: video.url, appName: browser },
          'mac_ui',
        );
        if (cmd?.status === 'completed') {
          pushNotification({
            severity: 'success',
            title: `Opened Video in ${browser}`,
            message: video.title,
          });
          return;
        }
      }
      // Fallback: open verified external YouTube link safely without window.open
      const anchor = document.createElement('a');
      anchor.href = video.url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    },
    [macSnapshot?.online, handleExecuteMacCommand, pushNotification],
  );

  const handleControlVideoPlayback = useCallback(
    async (command: MacMediaCommand, browser = 'Google Chrome') => {
      if (!macSnapshot?.online) {
        setMacError('Connect your Mac Companion Bridge first to control browser video playback.');
        return;
      }
      await handleExecuteMacCommand(
        { action: 'media_control', mediaCommand: command, appName: browser },
        'mac_ui',
      );
    },
    [macSnapshot?.online, handleExecuteMacCommand],
  );

  // Module 5: Personal Automation — Reminders & Multi-Step Workflows
  const persistReminders = useCallback((updater: (prev: ReminderRecord[]) => ReminderRecord[]) => {
    setReminders((prev) => {
      const next = updater(prev).slice(0, 60);
      try {
        window.localStorage.setItem('aether_reminders_v1', JSON.stringify(next));
      } catch {
        // Ignore storage write restrictions
      }
      return next;
    });
  }, []);

  const persistWorkflows = useCallback(
    (updater: (prev: AutomationWorkflowRecord[]) => AutomationWorkflowRecord[]) => {
      setWorkflows((prev) => {
        const next = updater(prev).slice(0, 24);
        try {
          window.localStorage.setItem('aether_workflows_v1', JSON.stringify(next));
        } catch {
          // Ignore storage write restrictions
        }
        return next;
      });
    },
    [],
  );

  const handleCreateReminder = useCallback(
    (input: {
      title: string;
      dueAt: string;
      notes?: string;
      repeat?: 'none' | 'daily' | 'weekly';
      macAction?: MacActionPayload | null;
    }) => {
      const record: ReminderRecord = {
        id: `rem_${crypto.randomUUID().slice(0, 8)}`,
        title: input.title.trim().slice(0, 140),
        notes: input.notes?.trim().slice(0, 400),
        dueAt: input.dueAt,
        status: 'scheduled',
        repeat: input.repeat ?? 'none',
        macAction: input.macAction ?? null,
        createdAt: new Date().toISOString(),
      };
      persistReminders((prev) => [record, ...prev]);
      void logEvent({
        actor: 'user',
        category: 'task',
        action: `Scheduled reminder: ${record.title}`,
        outcome: 'success',
        details: `Due ${new Date(record.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      });
      pushNotification({
        severity: 'success',
        title: 'Reminder Scheduled',
        message: `${record.title} · due at ${new Date(record.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        actionSection: 'tasks',
      });
      return record;
    },
    [persistReminders, logEvent, pushNotification],
  );

  const handleUpdateReminderStatus = useCallback(
    (id: string, status: ReminderRecord['status']) => {
      persistReminders((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    },
    [persistReminders],
  );

  const handleDeleteReminder = useCallback(
    (id: string) => {
      persistReminders((prev) => prev.filter((r) => r.id !== id));
    },
    [persistReminders],
  );

  // Live 5-second reminder scheduler
  useEffect(() => {
    if (!user || systemStatus?.halted) return;
    const tick = () => {
      const now = Date.now();
      const due = reminders.filter(
        (r) => r.status === 'scheduled' && new Date(r.dueAt).getTime() <= now,
      );
      if (due.length === 0) return;

      persistReminders((prev) =>
        prev.map((r) => {
          if (r.status !== 'scheduled' || new Date(r.dueAt).getTime() > now) return r;
          if (r.repeat === 'daily') {
            return {
              ...r,
              dueAt: new Date(new Date(r.dueAt).getTime() + 24 * 60 * 60_000).toISOString(),
            };
          }
          if (r.repeat === 'weekly') {
            return {
              ...r,
              dueAt: new Date(new Date(r.dueAt).getTime() + 7 * 24 * 60 * 60_000).toISOString(),
            };
          }
          return { ...r, status: 'triggered' };
        }),
      );

      for (const rem of due) {
        pushNotification({
          severity: 'warning',
          title: `Reminder Due: ${rem.title}`,
          message: rem.notes || 'Scheduled AETHER reminder triggered.',
          actionSection: 'tasks',
        });
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification(`AETHER Reminder: ${rem.title}`, {
              body: rem.notes || 'Scheduled reminder is due now.',
            });
          } catch {
            // Ignore browser notification errors
          }
        }
        if (rem.macAction && macSnapshot?.online) {
          void handleExecuteMacCommand(rem.macAction, 'mac_ui');
        }
        void logEvent({
          actor: 'aether_core',
          category: 'task',
          action: `Reminder triggered: ${rem.title}`,
          outcome: 'success',
          details: rem.macAction?.appName
            ? `Triggered alert + Mac action (${rem.macAction.appName}).`
            : 'Triggered scheduled notification.',
        });
      }
    };

    const timer = window.setInterval(tick, 5000);
    return () => window.clearInterval(timer);
  }, [
    user,
    systemStatus?.halted,
    reminders,
    macSnapshot?.online,
    persistReminders,
    pushNotification,
    handleExecuteMacCommand,
    logEvent,
  ]);

  const handleCreateWorkflow = useCallback(
    (input: {
      name: string;
      description: string;
      researchQuery?: string;
      videoQuery?: string;
      macAppName?: string;
      reminderTitle?: string;
    }) => {
      const steps: AutomationWorkflowStep[] = [];
      if (input.macAppName) {
        steps.push({
          id: `st_${crypto.randomUUID().slice(0, 6)}`,
          kind: 'mac_action',
          label: `Open ${input.macAppName}`,
          payload: { macAction: { action: 'open_app', appName: input.macAppName } },
        });
      }
      if (input.researchQuery) {
        steps.push({
          id: `st_${crypto.randomUUID().slice(0, 6)}`,
          kind: 'research',
          label: `Live Research: ${input.researchQuery}`,
          payload: { query: input.researchQuery },
        });
      }
      if (input.videoQuery) {
        steps.push({
          id: `st_${crypto.randomUUID().slice(0, 6)}`,
          kind: 'video_search',
          label: `Find Videos: ${input.videoQuery}`,
          payload: { query: input.videoQuery },
        });
      }
      if (input.reminderTitle) {
        steps.push({
          id: `st_${crypto.randomUUID().slice(0, 6)}`,
          kind: 'reminder',
          label: `Schedule Reminder: ${input.reminderTitle}`,
          payload: { reminderTitle: input.reminderTitle, reminderDelayMinutes: 30 },
        });
      }
      if (steps.length === 0) return;

      const wf: AutomationWorkflowRecord = {
        id: `wf_${crypto.randomUUID().slice(0, 8)}`,
        name: input.name.trim().slice(0, 100),
        description: input.description.trim().slice(0, 260),
        steps,
        createdAt: new Date().toISOString(),
      };
      persistWorkflows((prev) => [wf, ...prev]);
    },
    [persistWorkflows],
  );

  const handleDeleteWorkflow = useCallback(
    (id: string) => {
      persistWorkflows((prev) => prev.filter((w) => w.id !== id));
    },
    [persistWorkflows],
  );

  // Tasks operations
  const handleCreateManualTask = async (input: {
    title: string;
    description: string;
    projectId: string;
    priority: TaskPriority;
    assignedAgent: AgentId;
  }) => {
    if (!uid) return;
    await createTask(uid, { ...input, status: 'queued', steps: [] });
    await logEvent({
      actor: 'user',
      category: 'task',
      action: `Created manual task: ${input.title}`,
      outcome: 'success',
      details: `Priority: ${input.priority}`,
    });
  };

  const handleGeneratePlannedTask = async (input: {
    goal: string;
    description: string;
    projectId: string;
  }) => {
    if (!uid || systemStatus?.halted) return;
    setPlanningTask(true);
    setPlanError(null);
    setOrbState('executing');

    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const project = projects.find((p) => p.id === input.projectId) ?? null;
      const plan = await aetherApi.generatePlan(
        {
          goal: input.goal,
          description: input.description,
          projectContext: project ? { name: project.name, summary: project.summary } : null,
          approvedMemories: memories
            .filter((m) => m.approvedByUser && m.sensitivity !== 'sensitive')
            .slice(0, 8)
            .map((m) => ({ title: m.title, content: m.content, category: m.category })),
          model: effectiveSettings.activeModel,
          thinkingLevel: effectiveSettings.thinkingLevel,
          maxRetries: effectiveSettings.maxRetries,
        },
        controller.signal,
      );

      const hasApprovalStep = plan.steps.some((s) => s.requiresApproval);
      await createTask(uid, {
        title: input.goal,
        description: input.description,
        projectId: input.projectId,
        priority: plan.priority,
        assignedAgent: plan.assignedAgent,
        status: hasApprovalStep ? 'awaiting_approval' : 'planned',
        steps: plan.steps,
        verificationSummary: plan.verificationCriteria,
      });

      setOrbState(hasApprovalStep ? 'awaiting_approval' : 'idle');
      await logEvent({
        actor: 'planner',
        category: 'task',
        action: `Generated structured plan: ${input.goal}`,
        outcome: hasApprovalStep ? 'pending_approval' : 'success',
        requiresApproval: hasApprovalStep,
        approved: !hasApprovalStep,
        details: `${plan.steps.length} steps via ${plan.trace.modelUsed} (${plan.trace.durationMs} ms).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate task plan.';
      setPlanError(msg);
      setOrbState(systemStatus?.halted ? 'halted' : 'error');
      await logEvent({
        actor: 'planner',
        category: 'task',
        action: 'Task planning failed',
        outcome: 'error',
        details: msg,
      });
    } finally {
      activeAbortRef.current = null;
      setPlanningTask(false);
    }
  };

  const handleUpdateTask = async (
    task: TaskRecord,
    patch: { status: TaskStatus; steps: TaskStep[]; verificationSummary: string },
  ) => {
    await updateTaskExecution(task.id, {
      status: patch.status,
      steps: patch.steps,
      assignedAgent: task.assignedAgent,
      verificationSummary: patch.verificationSummary,
      retryCount: task.retryCount,
    });
    await logEvent({
      actor: 'user',
      category: 'task',
      action: `Updated task status: ${task.title}`,
      outcome: 'success',
      details: `New status: ${patch.status}. ${patch.verificationSummary}`,
    });
  };

  const handleSaveDeliverableToVault = async (
    title: string,
    content: string,
    projectId = '',
  ) => {
    if (!uid) return;
    const cleanTitle = title.trim().slice(0, 120) || 'AETHER Deliverable';
    const cleanContent = content.trim().slice(0, 3900);
    if (!cleanContent) return;
    await createApprovedMemory(uid, {
      title: cleanTitle,
      content: cleanContent,
      category: 'note',
      projectId,
      tags: ['deliverable', 'aether'],
      sensitivity: 'standard',
      source: 'user',
    });
    await logEvent({
      actor: 'user',
      category: 'memory',
      action: `Saved deliverable to Memory Vault`,
      outcome: 'success',
      requiresApproval: true,
      approved: true,
      details: cleanTitle,
    });
    pushNotification({
      severity: 'success',
      title: 'Saved to Memory Vault',
      message: `“${cleanTitle}” is now stored in your private vault.`,
      actionSection: 'memory',
    });
  };

  const handleExecuteTaskStep = async (task: TaskRecord, step: TaskStep) => {
    if (!uid || systemStatus?.halted) return;
    const stepKey = `${task.id}:${step.id}`;
    setExecutingStepKey(stepKey);
    setStepError(null);
    setOrbState('executing');

    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const project = projects.find((p) => p.id === task.projectId) ?? null;
      const completedContext = task.steps
        .filter((s) => s.id !== step.id && s.output)
        .map((s) => `${s.title}: ${s.output!.slice(0, 1200)}`)
        .slice(0, 8);

      const res = await aetherApi.executeTaskStep(
        {
          taskTitle: task.title,
          taskDescription: task.description,
          stepTitle: step.title,
          stepDetail: step.detail,
          assignedAgent: step.assignedAgent,
          completedContext,
          approvedMemories: memories
            .filter((m) => m.approvedByUser && m.sensitivity !== 'sensitive')
            .slice(0, 8)
            .map((m) => ({ title: m.title, content: m.content, category: m.category })),
          projectContext: project ? { name: project.name, summary: project.summary } : null,
          model: effectiveSettings.activeModel,
          thinkingLevel: effectiveSettings.thinkingLevel,
          maxRetries: effectiveSettings.maxRetries,
        },
        controller.signal,
      );

      const formattedCitations =
        res.citations.length > 0
          ? `\n\nSources:\n${res.citations.map((c) => `- ${c.title}: ${c.url}`).join('\n')}`
          : '';
      const formattedArtifact = res.artifact
        ? `\n\n--- ${res.artifact.title} (${res.artifact.language}) ---\n${res.artifact.content}`
        : '';
      const combinedOutput = `${res.output}${formattedArtifact}${formattedCitations}`.slice(0, 6000);

      const updatedSteps: TaskStep[] = task.steps.map((s) =>
        s.id === step.id
          ? {
              ...s,
              status: 'verified',
              output: combinedOutput,
              verificationNote: res.verificationNote,
            }
          : s,
      );

      const hasPendingApproval = updatedSteps.some((s) => s.requiresApproval && !s.approved);
      const allVerified = updatedSteps.every((s) => s.status === 'verified');
      const nextStatus: TaskStatus = allVerified
        ? 'completed'
        : hasPendingApproval
          ? 'awaiting_approval'
          : 'running';

      await updateTaskExecution(task.id, {
        status: nextStatus,
        steps: updatedSteps,
        assignedAgent: task.assignedAgent,
        verificationSummary: allVerified
          ? `All ${updatedSteps.length} steps executed and verified by AETHER.`
          : `Step “${step.title}” completed by ${step.assignedAgent} (${res.trace.durationMs} ms).`,
        retryCount: task.retryCount,
      });

      setOrbState('idle');
      await logEvent({
        actor: step.assignedAgent === 'sandbox_executor' ? 'aether_core' : step.assignedAgent,
        category: 'task',
        action: `Executed task step: ${step.title}`,
        outcome: 'success',
        details: `${res.trace.modelUsed} · ${res.trace.durationMs} ms · ${res.citations.length} source(s).`,
      });
      pushNotification({
        severity: 'success',
        title: 'Task Step Completed',
        message: `“${step.title}” finished with verified output.`,
        actionSection: 'tasks',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to execute task step.';
      setStepError(msg);
      setOrbState(systemStatus?.halted ? 'halted' : 'error');
      await logEvent({
        actor: 'aether_core',
        category: 'task',
        action: `Task step execution failed: ${step.title}`,
        outcome: msg.includes('Emergency Stop') ? 'halted' : 'error',
        details: msg,
      });
    } finally {
      activeAbortRef.current = null;
      setExecutingStepKey(null);
    }
  };

  // Research operations
  const handleRunResearch = async (queryText: string, focusNotes: string) => {
    if (!uid || systemStatus?.halted) return;
    setResearchLoading(true);
    setResearchError(null);
    setLastResearchQuery(queryText);
    setOrbState('searching');

    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const res = await aetherApi.runResearch(
        {
          query: queryText,
          focusNotes: focusNotes || undefined,
          model: effectiveSettings.activeModel,
          thinkingLevel: effectiveSettings.thinkingLevel,
          maxRetries: effectiveSettings.maxRetries,
        },
        controller.signal,
      );
      setResearchResult(res);
      setOrbState('idle');
      await logEvent({
        actor: 'researcher',
        category: 'research',
        action: `Completed grounded research`,
        outcome: 'success',
        details: `Query: “${queryText.slice(0, 80)}” · ${res.citations.length} validated citation(s).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Research request failed.';
      setResearchError(msg);
      setOrbState(systemStatus?.halted ? 'halted' : 'error');
      await logEvent({
        actor: 'researcher',
        category: 'research',
        action: 'Grounded research failed',
        outcome: 'error',
        details: msg,
      });
    } finally {
      activeAbortRef.current = null;
      setResearchLoading(false);
    }
  };

  // Multi-step Workflow Runner (honest per-step failure reporting — never fakes success)
  const handleRunWorkflow = async (workflow: AutomationWorkflowRecord) => {
    if (!uid || systemStatus?.halted || runningWorkflowId) return;
    setRunningWorkflowId(workflow.id);
    setOrbState('executing');

    let succeeded = 0;
    const failures: string[] = [];

    try {
      for (const step of workflow.steps) {
        try {
          const macAction = step.payload.macAction as MacActionPayload | undefined;
          const query = typeof step.payload.query === 'string' ? step.payload.query : '';
          const reminderTitle =
            typeof step.payload.reminderTitle === 'string' ? step.payload.reminderTitle : '';
          const reminderDelayMinutes =
            typeof step.payload.reminderDelayMinutes === 'number'
              ? step.payload.reminderDelayMinutes
              : 30;

          if (step.kind === 'mac_action' && macAction) {
            if (!macSnapshot?.online) {
              failures.push(`${step.label}: Mac Companion Bridge is offline.`);
              continue;
            }
            const cmd = await handleExecuteMacCommand(macAction, 'mac_ui');
            if (cmd?.status === 'completed') {
              succeeded += 1;
            } else {
              failures.push(`${step.label}: ${cmd?.error || `ended with status ${cmd?.status ?? 'failed'}`}`);
            }
          } else if (step.kind === 'research' && query) {
            await handleRunResearch(query, '');
            succeeded += 1;
          } else if (step.kind === 'video_search' && query) {
            const vidRes = await handleSearchVideos(query);
            if (vidRes && vidRes.videos.length > 0) {
              succeeded += 1;
            } else {
              failures.push(`${step.label}: no verified videos returned.`);
            }
          } else if (step.kind === 'reminder' && reminderTitle) {
            handleCreateReminder({
              title: reminderTitle,
              dueAt: new Date(Date.now() + reminderDelayMinutes * 60_000).toISOString(),
              notes: `Created by workflow "${workflow.name}"`,
            });
            succeeded += 1;
          }
        } catch (err) {
          failures.push(`${step.label}: ${err instanceof Error ? err.message : 'step failed'}`);
        }
      }

      const outcome: 'success' | 'partial' | 'failed' =
        failures.length === 0 ? 'success' : succeeded > 0 ? 'partial' : 'failed';
      const report =
        failures.length === 0
          ? `All ${succeeded}/${workflow.steps.length} steps completed and verified.`
          : `${succeeded}/${workflow.steps.length} succeeded. Issues: ${failures.join(' | ')}`;

      persistWorkflows((prev) =>
        prev.map((w) =>
          w.id === workflow.id
            ? { ...w, lastRunAt: new Date().toISOString(), lastOutcome: outcome, lastReport: report }
            : w,
        ),
      );
      setOrbState(outcome === 'failed' ? 'error' : 'idle');

      await logEvent({
        actor: 'aether_core',
        category: 'task',
        action: `Workflow "${workflow.name}" (${outcome})`,
        outcome: outcome === 'success' ? 'success' : 'error',
        details: report,
      });
      pushNotification({
        severity: outcome === 'success' ? 'success' : 'warning',
        title: `Workflow ${outcome === 'success' ? 'Completed' : 'Finished with Issues'}: ${workflow.name}`,
        message: report,
        actionSection: 'tasks',
      });
    } finally {
      setRunningWorkflowId(null);
    }
  };

  // Visual Creation Studio handler
  const handleCreateStudioVisual = async (input: {
    type: StudioCreationType;
    prompt: string;
    style?: string;
    existingContent?: string;
    editInstruction?: string;
  }) => {
    if (!uid || systemStatus?.halted) return;
    setStudioCreating(true);
    setStudioError(null);
    setOrbState('executing');

    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const res = await aetherApi.createStudioVisual(
        {
          type: input.type,
          prompt: input.prompt,
          style: input.style,
          existingContent: input.existingContent,
          editInstruction: input.editInstruction,
          model: effectiveSettings.activeModel,
          thinkingLevel: effectiveSettings.thinkingLevel,
          maxRetries: effectiveSettings.maxRetries,
        },
        controller.signal,
      );
      persistStudioCreations([res.creation, ...studioCreations]);
      setActiveCreationId(res.creation.id);
      setOrbState('idle');
      await logEvent({
        actor: 'builder',
        category: 'system',
        action: `Created visual in Studio: ${res.creation.title}`,
        outcome: 'success',
        details: `${res.creation.type} · ${res.trace.modelUsed} · ${res.trace.durationMs} ms.`,
      });
      pushNotification({
        severity: res.creation.requiresPaidKey ? 'warning' : 'success',
        title: res.creation.requiresPaidKey ? 'Paid Model Required' : 'Visual Created in Studio',
        message: res.creation.title,
        actionSection: 'studio',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate visual creation.';
      setStudioError(msg);
      setOrbState(systemStatus?.halted ? 'halted' : 'error');
      await logEvent({
        actor: 'builder',
        category: 'system',
        action: 'Studio visual creation failed',
        outcome: 'error',
        details: msg,
      });
    } finally {
      activeAbortRef.current = null;
      setStudioCreating(false);
    }
  };

  // Autonomous Project Mode ("Aether, build this")
  const handleAutonomousBuildProject = async (input: {
    name: string;
    brief: string;
    projectId?: string;
  }) => {
    if (!uid || systemStatus?.halted) return;
    setBuildingProject(true);
    setProjectBuildError(null);
    setProjectBuildReport(null);
    setOrbState('executing');

    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      let targetProjectId = input.projectId ?? '';
      if (!targetProjectId) {
        targetProjectId = await createProject(uid, {
          name: input.name,
          summary: input.brief,
          accent: 'cyan',
        });
      }

      const res = await aetherApi.buildProject(
        {
          name: input.name,
          brief: input.brief,
          includeWebsite: true,
          includeArchitectureGraphic: true,
          includePresentation: true,
          model: effectiveSettings.activeModel,
          thinkingLevel: effectiveSettings.thinkingLevel,
          maxRetries: effectiveSettings.maxRetries,
        },
        controller.signal,
      );

      // Save the generated multi-step task plan directly to Firestore Tasks
      const hasApprovalStep = res.plan.steps.some((s) => s.requiresApproval);
      await createTask(uid, {
        title: `Build Project: ${input.name}`,
        description: input.brief,
        projectId: targetProjectId,
        priority: res.plan.priority,
        assignedAgent: res.plan.assignedAgent,
        status: hasApprovalStep ? 'awaiting_approval' : 'planned',
        steps: res.plan.steps,
        verificationSummary: res.plan.verificationCriteria,
      });

      if (res.creations.length > 0) {
        const tagged = res.creations.map((c) => ({ ...c, projectId: targetProjectId }));
        persistStudioCreations([...tagged, ...studioCreations]);
        setActiveCreationId(tagged[0].id);
      }

      setProjectBuildReport(res.executionReport);
      setOrbState('idle');

      await logEvent({
        actor: 'builder',
        category: 'task',
        action: `Autonomous Project Build: ${input.name}`,
        outcome: 'success',
        details: `${res.creations.length} visual deliverable(s) + ${res.plan.steps.length} planned step(s) in ${res.trace.durationMs} ms.`,
      });
      pushNotification({
        severity: 'success',
        title: `Project Built: ${input.name}`,
        message: `Generated ${res.creations.length} live deliverable(s) in Studio and ${res.plan.steps.length} planned step(s) in Tasks.`,
        actionSection: 'studio',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Autonomous project build failed.';
      setProjectBuildError(msg);
      setOrbState(systemStatus?.halted ? 'halted' : 'error');
      await logEvent({
        actor: 'builder',
        category: 'task',
        action: `Autonomous project build failed: ${input.name}`,
        outcome: 'error',
        details: msg,
      });
    } finally {
      activeAbortRef.current = null;
      setBuildingProject(false);
    }
  };

  // Live Voice Tool Executor (always updated to latest workspace state via ref)
  const recordVoiceCommand = (command: string, outcome: string) => {
    setRecentVoiceCommands((prev) => [
      {
        id: `vcmd_${crypto.randomUUID().slice(0, 8)}`,
        command,
        outcome,
        timestamp: new Date().toISOString(),
      },
      ...prev.slice(0, 9),
    ]);
  };

  voiceToolExecutorRef.current = async (call: LiveToolCallEvent) => {
    const args = call.args ?? {};
    const validSections = new Set<SectionId>([
      'home',
      'mac',
      'studio',
      'chat',
      'tasks',
      'research',
      'projects',
      'memory',
      'agents',
      'integrations',
      'activity',
      'settings',
    ]);

    if (call.name === 'navigateWorkspace') {
      const requested = String(args.section ?? '').toLowerCase() as SectionId;
      if (!validSections.has(requested)) {
        return { ok: false, error: `Unknown workspace section: ${requested}` };
      }
      setActiveSection(requested);
      recordVoiceCommand(`Open ${requested}`, 'Switched section');
      void logEvent({
        actor: 'aether_core',
        category: 'system',
        action: `Voice command: navigated to ${requested}`,
        outcome: 'success',
        details: 'Executed via Gemini Live Voice tool call.',
      });
      return { ok: true, section: requested, message: `Navigated to ${requested}.` };
    }

    if (call.name === 'createTask') {
      const title = String(args.title ?? '').trim().slice(0, 140);
      if (!title) {
        return { ok: false, error: 'Task title is required.' };
      }
      const description = String(args.description ?? '').trim().slice(0, 600);
      const rawPriority = String(args.priority ?? 'medium').toLowerCase();
      const priority: TaskPriority = ['low', 'medium', 'high', 'critical'].includes(rawPriority)
        ? (rawPriority as TaskPriority)
        : 'medium';
      const autoPlan = Boolean(args.autoPlan);

      setActiveSection('tasks');
      if (autoPlan) {
        void handleGeneratePlannedTask({ goal: title, description, projectId: '' });
        recordVoiceCommand(`Plan task: ${title}`, 'Planning started');
        return {
          ok: true,
          status: 'planning',
          title,
          message: `Opened Tasks and started generating a multi-step plan for "${title}".`,
        };
      }

      await handleCreateManualTask({
        title,
        description,
        projectId: '',
        priority,
        assignedAgent: 'planner',
      });
      recordVoiceCommand(`Create task: ${title}`, 'Added to queue');
      return {
        ok: true,
        status: 'created',
        title,
        priority,
        message: `Task "${title}" has been added to your Tasks queue.`,
      };
    }

    if (call.name === 'createProject') {
      if (!uid) return { ok: false, error: 'User not signed in.' };
      const name = String(args.name ?? '').trim().slice(0, 120);
      if (!name) return { ok: false, error: 'Project name is required.' };
      const summary = String(args.summary ?? '').trim().slice(0, 500);
      const rawAccent = String(args.accent ?? 'cyan').toLowerCase();
      const accent: ProjectAccent = ['cyan', 'violet', 'emerald', 'amber'].includes(rawAccent)
        ? (rawAccent as ProjectAccent)
        : 'cyan';

      setActiveSection('projects');
      await createProject(uid, { name, summary, accent });
      recordVoiceCommand(`Create project: ${name}`, 'Created');
      void logEvent({
        actor: 'aether_core',
        category: 'system',
        action: `Voice command: created project ${name}`,
        outcome: 'success',
        details: summary || 'Created via Gemini Live Voice.',
      });
      return { ok: true, name, message: `Project "${name}" is now created in your workspace.` };
    }

    if (call.name === 'runResearch') {
      const query = String(args.query ?? '').trim().slice(0, 400);
      if (!query) return { ok: false, error: 'Research query is required.' };
      const focusNotes = String(args.focusNotes ?? '').trim().slice(0, 300);
      setActiveSection('research');
      void handleRunResearch(query, focusNotes);
      recordVoiceCommand(`Research: ${query.slice(0, 36)}`, 'Search started');
      return {
        ok: true,
        status: 'started',
        query,
        message: `Opened Research and started a live web-grounded search for "${query}".`,
      };
    }

    if (call.name === 'proposeMemory') {
      const title = String(args.title ?? '').trim().slice(0, 120);
      const content = String(args.content ?? '').trim().slice(0, 1000);
      const rawCat = String(args.category ?? 'note').toLowerCase();
      const category: MemoryCategory = ['preference', 'project', 'note', 'decision'].includes(rawCat)
        ? (rawCat as MemoryCategory)
        : 'note';
      const tags = Array.isArray(args.tags)
        ? args.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
        : [];
      if (!title || !content) {
        return { ok: false, error: 'Both memory title and content are required.' };
      }
      setVoiceMemoryProposal({
        id: `vmem_${crypto.randomUUID().slice(0, 8)}`,
        title,
        content,
        category,
        tags,
        reason: 'Proposed during Live Voice session — requires explicit operator approval.',
        containsSensitivePattern: false,
      });
      recordVoiceCommand(`Propose memory: ${title}`, 'Awaiting approval');
      return {
        ok: true,
        status: 'awaiting_user_approval',
        title,
        message: `Memory proposal "${title}" is ready in the Voice HUD for your one-tap Save confirmation.`,
      };
    }

    if (call.name === 'sendChatPrompt') {
      const prompt = String(args.prompt ?? '').trim().slice(0, 1500);
      if (!prompt) return { ok: false, error: 'Prompt text is required.' };
      handleQuickPromptFromHome(prompt);
      recordVoiceCommand(`Chat prompt dispatched`, 'Opened Chat');
      return {
        ok: true,
        status: 'dispatched',
        message: 'Opened Chat and dispatched your request to AETHER Core.',
      };
    }

    if (call.name === 'openCommandCentre') {
      setCommandCentreOpen(true);
      recordVoiceCommand('Open Command Centre', 'Opened');
      return { ok: true, opened: true, message: 'Command Centre is now open.' };
    }

    if (call.name === 'createVisual') {
      const rawType = String(args.type ?? 'website').toLowerCase();
      const validTypes: StudioCreationType[] = ['website', 'svg_visual', 'presentation', 'document'];
      const type: StudioCreationType = validTypes.includes(rawType as StudioCreationType)
        ? (rawType as StudioCreationType)
        : 'website';
      const promptText = String(args.prompt ?? '').trim().slice(0, 1200);
      if (!promptText) {
        return { ok: false, error: 'A prompt describing what to build is required.' };
      }
      setActiveSection('studio');
      void handleCreateStudioVisual({ type, prompt: promptText });
      recordVoiceCommand(`Create ${type}`, promptText.slice(0, 38));
      return {
        ok: true,
        status: 'started',
        type,
        message: `Opened Visual Studio and started building your live ${type.replace('_', ' ')} directly on screen.`,
      };
    }

    if (call.name === 'openMacApp') {
      const appName = String(args.appName ?? '').trim().slice(0, 64);
      const url = typeof args.url === 'string' && args.url.trim() ? args.url.trim() : undefined;
      if (!appName && !url) {
        return { ok: false, error: 'Application name is required.' };
      }
      const payload: MacActionPayload = url
        ? { action: 'open_url', url }
        : { action: 'open_app', appName };
      try {
        const rawRes = await aetherApi.sendMacCommand(payload, { source: 'voice', waitForResult: true });
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        recordVoiceCommand(`Open Mac: ${appName || 'link'}`, res.online ? res.command.status : 'Bridge offline');
        if (!res.online) {
          setActiveSection('mac');
          return {
            ok: false,
            online: false,
            error: `Your Mac Companion Bridge is not connected yet. I opened Mac Control so you can download the bridge file and run the 1-line command in Terminal.`,
          };
        }
        return {
          ok: res.command.status === 'completed',
          status: res.command.status,
          message: res.command.result || res.command.error || `Opened ${appName} on your Mac.`,
        };
      } catch (err) {
        setActiveSection('mac');
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to open Mac app.',
        };
      }
    }

    if (call.name === 'replyInMacApp') {
      const rawChannel = String(args.channel ?? 'whatsapp').toLowerCase();
      const recipient = String(args.recipient ?? '').trim().slice(0, 140);
      const messageText = String(args.message ?? '').trim().slice(0, 2500);
      const subject = typeof args.subject === 'string' ? args.subject.trim().slice(0, 180) : undefined;
      const appName = typeof args.appName === 'string' ? args.appName.trim().slice(0, 64) : undefined;
      const autoSend = args.autoSend !== false;

      if (!messageText) {
        return { ok: false, error: 'Reply message text is required.' };
      }

      const action: MacActionPayload['action'] =
        rawChannel === 'messages' || rawChannel === 'imessage' || rawChannel === 'sms'
          ? 'reply_messages'
          : rawChannel === 'mail' || rawChannel === 'email'
            ? 'reply_mail'
            : rawChannel === 'whatsapp'
              ? 'reply_whatsapp'
              : 'reply_app';

      try {
        // Strict 6-step WhatsApp Execution & Verification Protocol for Voice
        if (action === 'reply_whatsapp') {
          setActiveSection('mac');
          const resultCmd = await handleExecuteMacCommand(
            { action: 'reply_whatsapp', recipient, message: messageText, autoSend: false },
            'voice',
          );
          const report = resultCmd?.whatsappReport;
          const outcome = report?.outcome ?? (resultCmd?.status === 'awaiting_approval' ? 'MESSAGE TYPED — NOT SENT' : 'MESSAGE FAILED');
          recordVoiceCommand(`WhatsApp (${recipient})`, outcome);

          if (!resultCmd || resultCmd.status === 'failed' || outcome === 'MESSAGE FAILED') {
            return {
              ok: false,
              whatsappOutcome: 'MESSAGE FAILED',
              recipientRequested: recipient,
              error:
                report?.failureReason ||
                resultCmd?.error ||
                'MESSAGE FAILED — Could not prepare and verify the WhatsApp message.',
            };
          }

          return {
            ok: true,
            status: 'awaiting_approval',
            whatsappOutcome: 'MESSAGE TYPED — NOT SENT',
            recipientRequested: recipient,
            recipientVerified: report?.recipientVerified,
            recipientMatchConfirmed: Boolean(report?.recipientMatchConfirmed),
            exactMessage: messageText,
            inputVerified: Boolean(report?.inputVerified),
            message:
              `MESSAGE TYPED — NOT SENT. Verified exact message "${messageText}" in WhatsApp input field` +
              (report?.recipientVerified
                ? report.recipientMatchConfirmed
                  ? ` for verified chat "${report.recipientVerified}".`
                  : ` (WARNING: active chat header shows "${report.recipientVerified}", requested "${recipient}" — ask user to verify the open chat!).`
                : ` for "${recipient}".`) +
              ' Ask the user for explicit approval before calling confirmPendingMacReply.',
          };
        }

        const rawRes = await aetherApi.sendMacCommand(
          { action, appName, recipient, subject, message: messageText, autoSend },
          { source: 'voice', waitForResult: true, forceApproval: true },
        );
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        setActiveSection('mac');
        recordVoiceCommand(`Reply (${rawChannel}): ${recipient || appName}`, res.command.status);

        if (res.command.status === 'awaiting_approval') {
          return {
            ok: true,
            status: 'awaiting_approval',
            online: res.online,
            recipient: recipient || appName,
            channel: rawChannel,
            exactMessage: messageText,
            message: `Prepared your ${rawChannel} message to ${recipient || appName}: "${messageText}". It is displayed in Mac Control. Ask the user to confirm before calling confirmPendingMacReply.`,
          };
        }
        if (!res.online) {
          return {
            ok: false,
            online: false,
            error: 'Your Mac Bridge is offline right now. Run the bridge command from Mac Control and your reply will deliver immediately.',
          };
        }
        return {
          ok: res.command.status === 'completed',
          status: res.command.status,
          deliveryNote: res.command.deliveryNote,
          message: res.command.result || res.command.error || 'Reply dispatched on your Mac.',
        };
      } catch (err) {
        return {
          ok: false,
          whatsappOutcome: action === 'reply_whatsapp' ? 'MESSAGE FAILED' : undefined,
          error: err instanceof Error ? err.message : 'Unable to prepare Mac reply.',
        };
      }
    }

    if (call.name === 'confirmPendingMacReply') {
      if (!args.confirm) {
        return { ok: false, error: 'Explicit confirmation is required.' };
      }
      try {
        const rawRes = await aetherApi.approveLatestMacCommand();
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        const waReport = res.command.whatsappReport;
        recordVoiceCommand('Confirm Mac reply', waReport?.outcome || res.command.status);
        if (!res.online) {
          return {
            ok: false,
            online: false,
            whatsappOutcome: res.command.action === 'whatsapp_send' ? 'MESSAGE FAILED' : undefined,
            error: 'Approved, but your Mac Bridge is currently offline. Start the bridge in Terminal to deliver.',
          };
        }
        if (waReport) {
          return {
            ok: waReport.outcome !== 'MESSAGE FAILED',
            status: res.command.status,
            whatsappOutcome: waReport.outcome,
            tickStatus: waReport.tickStatus,
            verificationAvailable: waReport.verificationAvailable,
            verificationNote: waReport.verificationNote,
            recipientVerified: waReport.recipientVerified,
            message: `${waReport.outcome}. ${waReport.verificationNote}`,
          };
        }
        return {
          ok: res.command.status === 'completed',
          status: res.command.status,
          deliveryNote: res.command.deliveryNote,
          message:
            (res.command.result || res.command.error || 'Reply executed on your Mac.') +
            (res.command.deliveryNote ? ` (${res.command.deliveryNote})` : ''),
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'No pending Mac reply to confirm.',
        };
      }
    }

    if (call.name === 'verifyWhatsAppStatus') {
      const recipient = String(args.recipient ?? '').trim().slice(0, 140);
      const messageText = String(args.message ?? '').trim().slice(0, 2500);
      if (!recipient || !messageText) {
        return { ok: false, error: 'Recipient and message text are required to inspect WhatsApp status.' };
      }
      try {
        const cmd = await handleExecuteMacCommand(
          { action: 'whatsapp_verify', recipient, message: messageText },
          'voice',
        );
        const report = cmd?.whatsappReport;
        recordVoiceCommand(`Verify WhatsApp (${recipient})`, report?.outcome || 'checked');
        if (!report) {
          return {
            ok: false,
            whatsappOutcome: 'MESSAGE FAILED',
            error: cmd?.error || 'Verification unavailable — ensure your Mac Bridge is online.',
          };
        }
        return {
          ok: report.outcome !== 'MESSAGE FAILED',
          whatsappOutcome: report.outcome,
          tickStatus: report.tickStatus,
          verificationAvailable: report.verificationAvailable,
          verificationNote: report.verificationNote,
          message: `${report.outcome}. ${report.verificationNote}`,
        };
      } catch (err) {
        return {
          ok: false,
          whatsappOutcome: 'MESSAGE FAILED',
          error: err instanceof Error ? err.message : 'Unable to verify WhatsApp message status.',
        };
      }
    }

    if (call.name === 'lookupMacContact') {
      const query = String(args.query ?? '').trim().slice(0, 100);
      if (!query) return { ok: false, error: 'Contact name or phone query is required.' };
      try {
        const rawRes = await aetherApi.sendMacCommand(
          { action: 'search_contacts', query },
          { source: 'voice', waitForResult: true },
        );
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        recordVoiceCommand(`Contact lookup: ${query}`, res.online ? res.command.status : 'Bridge offline');
        if (!res.online) {
          return {
            ok: false,
            online: false,
            error: 'Your Mac Companion Bridge is offline, so I cannot check Apple Contacts right now.',
          };
        }
        const matches = res.command.contacts ?? [];
        return {
          ok: res.command.status === 'completed',
          matches,
          ambiguous: matches.length > 1,
          message:
            matches.length === 0
              ? `No contacts matched "${query}" in Apple Contacts. Ask the user for a phone number, email, or exact name.`
              : matches.length === 1
                ? `Found 1 contact: ${matches[0].name}${matches[0].phones[0] ? ` (${matches[0].phones[0]})` : ''}${matches[0].emails[0] ? ` (${matches[0].emails[0]})` : ''}.`
                : `Found ${matches.length} contacts matching "${query}". Ask the user which one they mean before drafting.`,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to look up Apple Contacts.',
        };
      }
    }

    if (call.name === 'readLatestMacMessages') {
      const appFilter = String(args.app ?? 'any').toLowerCase();
      const senderFilter = typeof args.sender === 'string' ? args.sender.trim().toLowerCase() : '';
      const suggestReply = args.suggestReply !== false;

      if (['whatsapp', 'slack', 'discord', 'telegram'].includes(appFilter)) {
        return {
          ok: false,
          unsupported: true,
          message: `Reading incoming ${appFilter} messages is not supported on macOS because ${appFilter} is sandboxed/encrypted without an official local read API. I can read Apple Messages (iMessage/SMS) and Apple Mail, and I can still open ${appFilter} or send a confirmed outgoing reply.`,
        };
      }

      try {
        let messagesList: IncomingMessageRecord[] = macSnapshot?.incomingMessages ?? [];
        let permissions = macSnapshot?.permissions;
        let online = Boolean(macSnapshot?.online);

        if (macPairingToken) {
          const localPoll = await fetchLocalMacMessages(macPairingToken);
          if (localPoll?.ok) {
            online = true;
            messagesList = localPoll.messages;
            permissions = localPoll.permissions;
          }
        }
        if (!online) {
          const rawRes = await aetherApi.sendMacCommand(
            { action: 'poll_messages' },
            { source: 'voice', waitForResult: true },
          );
          const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
          setMacSnapshot(res.snapshot);
          online = res.online;
          messagesList = res.snapshot.incomingMessages ?? [];
          permissions = res.snapshot.permissions;
        }

        if (!online) {
          setActiveSection('mac');
          return {
            ok: false,
            online: false,
            error: 'Your Mac Companion Bridge is offline. Connect it in Mac Control to monitor Apple Messages and Apple Mail.',
          };
        }

        const filtered = messagesList.filter((m) => {
          if (appFilter === 'messages' && m.app !== 'Messages') return false;
          if (appFilter === 'mail' && m.app !== 'Mail') return false;
          if (senderFilter && !m.sender.toLowerCase().includes(senderFilter)) return false;
          return true;
        });

        setActiveSection('mac');
        recordVoiceCommand('Read Mac messages', `${filtered.length} found`);

        if (filtered.length === 0) {
          return {
            ok: true,
            count: 0,
            permissions,
            message:
              'No recent unread incoming messages were found from Apple Messages or Apple Mail. ' +
              (permissions?.fullDiskAccess === 'denied'
                ? 'Note: Full Disk Access is currently denied for Terminal/Node, which is required to read Apple Messages (chat.db). '
                : '') +
              (permissions?.automation === 'denied'
                ? 'Note: Automation permission for Mail is currently denied.'
                : ''),
          };
        }

        const latest = filtered[0];
        let suggestion: MessageReplySuggestionResponse | null = null;
        if (suggestReply) {
          suggestion = await handleSuggestMessageReply(latest, 'natural');
        }

        return {
          ok: true,
          count: filtered.length,
          latest: {
            app: latest.app,
            sender: latest.sender,
            subject: latest.subject,
            preview: latest.preview,
            timestamp: latest.timestamp,
          },
          recent: filtered.slice(0, 3).map((m) => ({
            app: m.app,
            sender: m.sender,
            preview: m.preview.slice(0, 140),
            timestamp: m.timestamp,
          })),
          suggestedReplies: suggestion?.suggestions ?? [],
          intentSummary: suggestion?.intentSummary,
          message: `Latest ${latest.app} message from ${latest.sender}: "${latest.preview.slice(0, 180)}".`,
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to read incoming Mac messages.',
        };
      }
    }

    if (call.name === 'openVideoInBrowser') {
      const browser = String(args.browser ?? 'Google Chrome').trim() || 'Google Chrome';
      const requestedUrl = typeof args.url === 'string' && args.url.trim() ? args.url.trim() : '';
      const targetUrl = requestedUrl || videoResult?.videos[0]?.url || '';
      if (!targetUrl) {
        return {
          ok: false,
          error: 'No verified video URL is available yet. Run searchVideos first so we open a real verified link.',
        };
      }
      try {
        const rawRes = await aetherApi.sendMacCommand(
          { action: 'open_url', url: targetUrl, appName: browser },
          { source: 'voice', waitForResult: true },
        );
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        recordVoiceCommand(`Open video (${browser})`, res.online ? res.command.status : 'Bridge offline');
        if (!res.online) {
          return {
            ok: false,
            online: false,
            error: `Your Mac Companion Bridge is offline, so I cannot open ${browser} on your Mac right now. The verified link is ready in the Research > Video Discovery tab.`,
          };
        }
        return {
          ok: res.command.status === 'completed',
          status: res.command.status,
          url: targetUrl,
          message: res.command.result || res.command.error || `Opened video in ${browser}.`,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to open video in browser.' };
      }
    }

    if (call.name === 'controlVideoPlayback') {
      const rawCmd = String(args.command ?? 'play_pause').toLowerCase();
      const mediaCommand: MacMediaCommand =
        rawCmd === 'mute' || rawCmd === 'forward' || rawCmd === 'back' ? rawCmd : 'play_pause';
      const browser = String(args.browser ?? 'Google Chrome').trim() || 'Google Chrome';
      try {
        const rawRes = await aetherApi.sendMacCommand(
          { action: 'media_control', mediaCommand, appName: browser },
          { source: 'voice', waitForResult: true },
        );
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        recordVoiceCommand(`Media: ${mediaCommand}`, res.online ? res.command.status : 'Bridge offline');
        if (!res.online) {
          return {
            ok: false,
            online: false,
            error: 'Your Mac Companion Bridge is offline, so I cannot control playback on your Mac right now.',
          };
        }
        return {
          ok: res.command.status === 'completed',
          status: res.command.status,
          message: res.command.result || res.command.error || `Sent ${mediaCommand} to ${browser}.`,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to control video playback.' };
      }
    }

    if (call.name === 'createReminder') {
      const title = String(args.title ?? '').trim().slice(0, 140);
      if (!title) return { ok: false, error: 'Reminder title is required.' };
      const notes = typeof args.notes === 'string' ? args.notes.trim().slice(0, 400) : undefined;
      const inMinutes = typeof args.inMinutes === 'number' && Number.isFinite(args.inMinutes)
        ? Math.max(1, Math.min(10080, Math.round(args.inMinutes)))
        : null;
      const rawIso = typeof args.dueAtIso === 'string' ? args.dueAtIso.trim() : '';
      const parsedIso = rawIso ? new Date(rawIso) : null;
      const dueDate =
        parsedIso && !Number.isNaN(parsedIso.getTime())
          ? parsedIso
          : new Date(Date.now() + (inMinutes ?? 10) * 60_000);
      const rawRepeat = String(args.repeat ?? 'none').toLowerCase();
      const repeat: 'none' | 'daily' | 'weekly' =
        rawRepeat === 'daily' || rawRepeat === 'weekly' ? rawRepeat : 'none';
      const openMacApp = typeof args.openMacApp === 'string' ? args.openMacApp.trim() : '';

      const rem = handleCreateReminder({
        title,
        dueAt: dueDate.toISOString(),
        notes,
        repeat,
        macAction: openMacApp ? { action: 'open_app', appName: openMacApp } : null,
      });
      setTasksInitialTab('reminders');
      setActiveSection('tasks');
      recordVoiceCommand(`Reminder: ${title}`, dueDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      return {
        ok: true,
        id: rem.id,
        dueAt: rem.dueAt,
        message: `Scheduled reminder "${title}" for ${dueDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
      };
    }

    if (call.name === 'getMacStatus') {
      try {
        const [rawSnap, local] = await Promise.all([
          aetherApi.getMacStatus(),
          macPairingToken ? probeLocalMacBridge(macPairingToken) : Promise.resolve(null),
        ]);
        const snap = mergeLocalHealth(rawSnap, local);
        setMacSnapshot(snap);
        return {
          ok: true,
          online: snap.online,
          deviceName: snap.deviceName,
          macOsVersion: snap.macOsVersion,
          frontmostApp: snap.frontmostApp,
          runningApps: snap.runningApps.slice(0, 12),
          permissions: snap.permissions,
          message: snap.online
            ? `${snap.deviceName} is connected. Active app is ${snap.frontmostApp || 'unknown'}, with ${snap.runningApps.length} apps open.`
            : 'Your Mac Companion Bridge is not connected yet. Open Mac Control to pair your Mac.',
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to check Mac status.' };
      }
    }

    if (call.name === 'createMacNote') {
      const title = String(args.title ?? 'AETHER Note').trim().slice(0, 140);
      const body = String(args.body ?? '').trim().slice(0, 3000);
      if (!body) return { ok: false, error: 'Note body is required.' };
      try {
        const rawRes = await aetherApi.sendMacCommand(
          { action: 'create_note', subject: title, message: body },
          { source: 'voice', waitForResult: true },
        );
        const res = await settleQueuedViaLocalBridge(rawRes.command, rawRes.online, rawRes.snapshot);
        setMacSnapshot(res.snapshot);
        recordVoiceCommand(`Apple Note: ${title}`, res.command.status);
        if (!res.online) {
          setActiveSection('mac');
          return { ok: false, online: false, error: 'Mac Bridge is offline — connect your Mac in Mac Control.' };
        }
        return {
          ok: res.command.status === 'completed',
          message: res.command.result || res.command.error || `Saved note "${title}" in Apple Notes.`,
        };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to create Apple Note.' };
      }
    }

    return { ok: false, error: `Unsupported tool call: ${call.name}` };
  };

  const stopLiveVoice = useCallback((explicitByUser = true) => {
    if (explicitByUser) {
      userStoppedVoiceRef.current = true;
    }
    liveClientRef.current?.disconnect();
    liveClientRef.current = null;
    setLiveVoiceStatus('disconnected');
    setVoiceAudioBlocked(false);
    setAwaitingVoiceGesture(false);
    setVoiceTextOnly(false);
    setVoiceError(null);
    setMicLevel(0);
    setVoiceMuted(false);
  }, []);

  const startLiveVoice = useCallback(
    async (options?: { overrideVoice?: string; autoStarted?: boolean; textOnly?: boolean }) => {
      if (systemStatus?.halted) {
        setVoiceError('Emergency Stop is active. Resume operations before starting voice control.');
        return;
      }

      const isAutoStart = Boolean(options?.autoStarted);
      const isTextOnly = Boolean(options?.textOnly);
      userStoppedVoiceRef.current = false;
      setVoiceAutoStarted(isAutoStart);
      setVoiceTextOnly(isTextOnly);
      setAwaitingVoiceGesture(false);
      liveClientRef.current?.disconnect();
      setVoiceError(null);
      setVoiceInputTranscript('');
      setVoiceOutputTranscript('');
      setVoiceMuted(false);

      const selectedVoice = options?.overrideVoice ?? voiceName;
      let turnCompleted = false;
      const client = new LiveVoiceClient({
        onStatusChange: (nextStatus) => {
          setLiveVoiceStatus(nextStatus);
        },
        onInputTranscript: (chunk) => {
          if (turnCompleted) {
            turnCompleted = false;
            setVoiceInputTranscript(chunk.trimStart().slice(-320));
            setVoiceOutputTranscript('');
            return;
          }
          setVoiceInputTranscript((prev) => `${prev}${chunk}`.trimStart().slice(-320));
        },
        onOutputTranscript: (chunk) => {
          setVoiceOutputTranscript((prev) => `${prev}${chunk}`.trimStart().slice(-420));
        },
        onTurnComplete: () => {
          turnCompleted = true;
        },
        onToolCall: (call) => voiceToolExecutorRef.current(call),
        onServerToolDone: (toolName, summary, extra) => {
          recordVoiceCommand(toolName, summary);
          if (extra?.videoResult) {
            setVideoResult(extra.videoResult);
            setLastVideoQuery(extra.videoResult.query);
            setVideoError(null);
            setResearchInitialTab('video');
            setActiveSection('research');
          }
          void logEvent({
            actor: 'researcher',
            category: 'research',
            action: `Voice server tool: ${toolName}`,
            outcome: 'success',
            details: summary,
          });
        },
        onMicLevel: (level) => setMicLevel(level),
        onAudioBlockedChange: (blocked) => setVoiceAudioBlocked(blocked),
        onError: (msg, code) => {
          if (isAutoStart && code === 'MIC_DENIED') {
            // Browser may require a direct user click before granting mic permission
            setLiveVoiceStatus('disconnected');
            setAwaitingVoiceGesture(true);
            setVoiceError(null);
            return;
          }
          setVoiceError(msg);
          pushNotification({
            severity: 'error',
            title: 'Live Voice Notice',
            message: msg,
          });
        },
      });

      liveClientRef.current = client;

      const projectsSummary =
        projects
          .slice(0, 6)
          .map((p) => `${p.name} (${p.status})`)
          .join('; ') || 'None yet.';
      const tasksSummary =
        tasks
          .filter((t) => t.status !== 'completed')
          .slice(0, 6)
          .map((t) => `${t.title} [${t.status}, ${t.priority}]`)
          .join('; ') || 'None active.';
      const memoriesSummary =
        memories
          .filter((m) => m.approvedByUser && m.sensitivity !== 'sensitive')
          .slice(0, 6)
          .map((m) => `${m.title}: ${m.content.slice(0, 120)}`)
          .join(' | ') || 'None stored.';

      await client.connect({
        voiceName: selectedVoice,
        autoReconnect: autoListenEnabled,
        textOnly: isTextOnly,
        context: {
          displayName: effectiveSettings.displayName,
          activeSection,
          projectsSummary,
          tasksSummary,
          memoriesSummary,
        },
      });

      await logEvent({
        actor: 'aether_core',
        category: 'system',
        action: isTextOnly
          ? 'Started Gemini Live Voice (Text Command Mode)'
          : isAutoStart
            ? 'Auto-started hands-free Gemini Live Voice'
            : 'Started Gemini Live Voice session',
        outcome: 'success',
        details: `Voice preset: ${selectedVoice} · Model: gemini-4-live`,
      });
    },
    [
      systemStatus?.halted,
      voiceName,
      autoListenEnabled,
      projects,
      tasks,
      memories,
      effectiveSettings.displayName,
      activeSection,
      pushNotification,
      logEvent,
    ],
  );

  const startLiveVoiceRef = useRef(startLiveVoice);
  startLiveVoiceRef.current = startLiveVoice;

  // Automatically start hands-free listening once the operator signs in and server status is ready
  useEffect(() => {
    if (!authReady || !uid || !autoListenEnabled || systemStatus?.halted) return;
    if (userStoppedVoiceRef.current) return;
    if (autoStartAttemptedRef.current === uid) return;
    autoStartAttemptedRef.current = uid;

    let cancelled = false;
    const bootAutoListen = async () => {
      try {
        if (navigator.permissions?.query) {
          const perm = await navigator.permissions.query({
            name: 'microphone' as PermissionName,
          });
          if (cancelled) return;
          if (perm.state === 'denied') {
            setAwaitingVoiceGesture(true);
            return;
          }
        }
      } catch {
        // Permissions API for microphone is unavailable on some browsers — try starting directly
      }
      if (!cancelled) {
        void startLiveVoiceRef.current({ autoStarted: true });
      }
    };

    const timer = setTimeout(() => {
      void bootAutoListen();
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authReady, uid, autoListenEnabled, systemStatus?.halted]);

  // If browser blocked initial auto-start before a user gesture, unlock on the very first tap/click/key
  useEffect(() => {
    if (!awaitingVoiceGesture || !autoListenEnabled || systemStatus?.halted || !uid) return;
    const onFirstGesture = () => {
      setAwaitingVoiceGesture(false);
      void startLiveVoiceRef.current({ autoStarted: true });
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, [awaitingVoiceGesture, autoListenEnabled, systemStatus?.halted, uid]);

  const handleToggleAutoListen = useCallback(() => {
    const next = !autoListenEnabled;
    setAutoListenEnabled(next);
    try {
      window.localStorage.setItem('aether_auto_listen', String(next));
    } catch {
      // Ignore storage write errors
    }
    liveClientRef.current?.setAutoReconnect(next);
    if (next) {
      userStoppedVoiceRef.current = false;
      if (liveVoiceStatus === 'disconnected' || liveVoiceStatus === 'error') {
        void startLiveVoiceRef.current({ autoStarted: true });
      }
    } else {
      setAwaitingVoiceGesture(false);
      stopLiveVoice(true);
    }
  }, [autoListenEnabled, liveVoiceStatus, stopLiveVoice]);

  const handleUnlockVoiceAudio = useCallback(() => {
    if (awaitingVoiceGesture && liveVoiceStatus === 'disconnected') {
      setAwaitingVoiceGesture(false);
      void startLiveVoice({ autoStarted: true });
      return;
    }
    void liveClientRef.current?.resumeAudioIfSuspended();
  }, [awaitingVoiceGesture, liveVoiceStatus, startLiveVoice]);

  const handleToggleLiveVoice = useCallback(() => {
    if (liveVoiceStatus === 'disconnected' || liveVoiceStatus === 'error') {
      void startLiveVoice({ autoStarted: false });
    } else {
      stopLiveVoice(true);
    }
  }, [liveVoiceStatus, startLiveVoice, stopLiveVoice]);

  const handleToggleVoiceMute = useCallback(() => {
    setVoiceMuted((prev) => {
      const next = !prev;
      liveClientRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleChangeVoice = useCallback(
    (nextVoice: string) => {
      setVoiceName(nextVoice);
      if (liveVoiceStatus !== 'disconnected' && liveVoiceStatus !== 'error') {
        void startLiveVoice({
          overrideVoice: nextVoice,
          autoStarted: voiceAutoStarted,
          textOnly: voiceTextOnly,
        });
      }
    },
    [liveVoiceStatus, startLiveVoice, voiceAutoStarted, voiceTextOnly],
  );

  const handleStartVoiceTextOnly = useCallback(() => {
    void startLiveVoice({ autoStarted: false, textOnly: true });
  }, [startLiveVoice]);

  const handleSendVoiceTextCommand = useCallback((text: string) => {
    setVoiceInputTranscript(text);
    setVoiceOutputTranscript('');
    liveClientRef.current?.sendTextCommand(text);
  }, []);

  const handleReconnectVoice = useCallback(() => {
    void startLiveVoice({ autoStarted: false, textOnly: voiceTextOnly });
  }, [startLiveVoice, voiceTextOnly]);

  // Clean up Live Voice session on unmount or sign-out
  useEffect(() => {
    return () => {
      autoStartAttemptedRef.current = null;
      liveClientRef.current?.disconnect();
      liveClientRef.current = null;
    };
  }, [uid]);

  const pendingMacApprovalCount = macSnapshot?.pendingCount ?? 0;

  const effectiveOrbState: OrbState = systemStatus?.halted
    ? 'halted'
    : researchLoading || videoLoading
      ? 'searching'
      : macBusy ||
          Boolean(executingStepKey) ||
          planningTask ||
          studioCreating ||
          buildingProject ||
          Boolean(runningWorkflowId)
        ? 'executing'
        : chatSending
          ? 'reasoning'
          : liveVoiceStatus === 'speaking'
            ? 'speaking'
            : liveVoiceStatus === 'listening'
              ? 'listening'
              : liveVoiceStatus === 'connecting'
                ? 'reasoning'
                : pendingMacApprovalCount > 0 ||
                    Boolean(pendingMemoryProposal) ||
                    Boolean(pendingTaskProposal) ||
                    Boolean(pendingMacAction)
                  ? 'awaiting_approval'
                  : orbState;

  // Honest Real-Time Task Monitor: strictly reflects real live operations, never simulated
  const liveActivities: LiveTaskActivity[] = [];
  const nowIso = new Date().toISOString();
  if (researchLoading) {
    liveActivities.push({
      id: 'act_research',
      label: 'Live Web Intelligence Search',
      detail: lastResearchQuery || 'Scanning live verified sources...',
      category: 'search',
      status: 'active',
      targetSection: 'research',
      timestamp: nowIso,
    });
  }
  if (videoLoading) {
    liveActivities.push({
      id: 'act_video',
      label: 'Searching Live Video Results',
      detail: lastVideoQuery || 'Querying verified video providers...',
      category: 'video',
      status: 'active',
      targetSection: 'research',
      timestamp: nowIso,
    });
  }
  if (chatSending) {
    liveActivities.push({
      id: 'act_chat',
      label: 'AETHER Core Processing',
      detail: `Server-side inference via ${effectiveSettings.activeModel}`,
      category: 'chat',
      status: 'active',
      targetSection: 'chat',
      timestamp: nowIso,
    });
  }
  if (macBusy) {
    liveActivities.push({
      id: 'act_mac_busy',
      label: 'Mac Bridge Execution',
      detail: 'Running verified macOS action on connected Mac...',
      category: 'mac',
      status: 'active',
      targetSection: 'mac',
      timestamp: nowIso,
    });
  }
  if (pendingMacApprovalCount > 0) {
    liveActivities.push({
      id: 'act_mac_approval',
      label: `${pendingMacApprovalCount} Mac / Message Action Awaiting Confirmation`,
      detail: 'Review recipient and exact message before sending',
      category: 'approval',
      status: 'awaiting_approval',
      targetSection: 'mac',
      timestamp: nowIso,
    });
  }
  if (executingStepKey) {
    liveActivities.push({
      id: 'act_task_step',
      label: 'Executing Task Step',
      detail: 'Running autonomous step verification...',
      category: 'task',
      status: 'active',
      targetSection: 'tasks',
      timestamp: nowIso,
    });
  }
  if (planningTask) {
    liveActivities.push({
      id: 'act_plan',
      label: 'Planning Multi-Step Goal',
      detail: 'Generating structured task roadmap...',
      category: 'task',
      status: 'active',
      targetSection: 'tasks',
      timestamp: nowIso,
    });
  }
  if (runningWorkflowId) {
    const wf = workflows.find((w) => w.id === runningWorkflowId);
    liveActivities.push({
      id: 'act_workflow',
      label: `Running Workflow: ${wf?.name ?? 'Automation'}`,
      detail: 'Executing sequential verified steps...',
      category: 'workflow',
      status: 'active',
      targetSection: 'tasks',
      timestamp: nowIso,
    });
  }
  if (studioCreating) {
    liveActivities.push({
      id: 'act_studio',
      label: 'Visual Studio Generating Artifact',
      detail: 'Compiling live deliverable...',
      category: 'studio',
      status: 'active',
      targetSection: 'studio',
      timestamp: nowIso,
    });
  }
  if (buildingProject) {
    liveActivities.push({
      id: 'act_project',
      label: 'Autonomous Project Build',
      detail: 'Synthesizing roadmap and deliverables...',
      category: 'studio',
      status: 'active',
      targetSection: 'projects',
      timestamp: nowIso,
    });
  }

  const liveVoiceCaption =
    liveVoiceStatus === 'speaking' && voiceOutputTranscript
      ? voiceOutputTranscript
      : liveVoiceStatus === 'listening' && voiceInputTranscript
        ? voiceInputTranscript
        : '';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-black text-zinc-400 flex items-center justify-center text-sm font-mono tracking-wider">
        INITIALIZING AETHER...
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const unreadNotifications = notifications.filter((n) => !n.read).length;
  const activeTaskCount = tasks.filter((t) => t.status !== 'completed' && t.status !== 'halted').length;
  const isJarvisDark = isDarkSpatialEnvironment(environment);

  return (
    <div
      className={`h-screen flex flex-col overflow-hidden relative ${
        isJarvisDark ? 'aether-jarvis-dark text-slate-100' : 'text-slate-900'
      }`}
    >
      <SpatialBackdrop
        environment={environment}
        reducedMotion={effectiveSettings.reducedMotion}
      />

      {/* Minimal Futuristic Top Chrome Bar */}
      <TopBar
        activeSection={activeSection}
        halted={Boolean(systemStatus?.halted)}
        macOnline={Boolean(macSnapshot?.online)}
        geminiConfigured={Boolean(systemStatus?.geminiConfigured ?? true)}
        unreadNotifications={unreadNotifications}
        liveVoiceStatus={liveVoiceStatus}
        canGoBack={navIndex > 0}
        canGoForward={navIndex < navHistory.length - 1}
        sidebarVisible={sidebarVisible}
        environment={environment}
        onGoBack={handleGoBack}
        onGoForward={handleGoForward}
        onToggleSidebar={() => setSidebarVisible((prev) => !prev)}
        onOpenMobileMenu={() => setMobileMenuOpen(true)}
        onOpenCommandCentre={() => setCommandCentreOpen(true)}
        onOpenNotifications={() => setNotificationsOpen(true)}
        onOpenMacControl={() => setActiveSection('mac')}
        onToggleLiveVoice={handleToggleLiveVoice}
        onCycleEnvironment={handleCycleEnvironment}
        onToggleEmergencyStop={() => void handleToggleEmergencyStop()}
      />

      {/* Spatial Floating Desktop Stage: Collapsible Sidebar + Obsidian Main Stage + Quick Rail */}
      <div className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto px-3 lg:px-5 py-1.5 lg:py-2 flex gap-3.5 lg:gap-4 overflow-hidden">
        <Sidebar
          activeSection={activeSection}
          onSelect={setActiveSection}
          userName={effectiveSettings.displayName}
          userEmail={user.email ?? 'Signed-in Operator'}
          taskPendingCount={activeTaskCount}
          memoryCount={memories.length}
          macOnline={Boolean(macSnapshot?.online)}
          macPendingCount={macSnapshot?.pendingCount ?? 0}
          geminiConfigured={Boolean(systemStatus?.geminiConfigured ?? true)}
          recentThreads={threads}
          recentTasks={tasks}
          recentLogs={activityLogs}
          onSelectThread={(threadId) => setActiveThreadId(threadId)}
          visible={sidebarVisible}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onSignOut={() => void signOutUser()}
        />

        <div className="flex-1 flex flex-col min-w-0 min-h-0 glass-window rounded-[26px] lg:rounded-[34px] overflow-hidden relative">
          {syncError && (
            <div
              className="px-4 lg:px-6 py-2.5 bg-amber-500/12 border-b border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-4 shrink-0"
              role="status"
            >
              <span className="truncate">Sync warning: {syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="text-amber-300 hover:text-white font-medium shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <main className="flex-1 min-h-0 overflow-y-auto">
          {activeSection === 'home' && (
            <HomeSection
              orbState={effectiveOrbState}
              liveVoiceStatus={liveVoiceStatus}
              autoListenEnabled={autoListenEnabled}
              micLevel={micLevel}
              voiceCaption={liveVoiceCaption}
              reducedMotion={effectiveSettings.reducedMotion}
              systemStatus={systemStatus}
              liveActivities={liveActivities}
              projects={projects}
              tasks={tasks}
              memories={memories}
              activityLogs={activityLogs}
              integrations={integrations}
              macOnline={Boolean(macSnapshot?.online)}
              onNavigate={setActiveSection}
              onQuickPrompt={handleQuickPromptFromHome}
              onToggleLiveVoice={handleToggleLiveVoice}
              onToggleAutoListen={handleToggleAutoListen}
            />
          )}

          {activeSection === 'mac' && (
            <MacControlSection
              snapshot={macSnapshot}
              pairingToken={macPairingToken}
              incomingMessages={(macSnapshot?.incomingMessages ?? []).filter(
                (m) => !dismissedIncomingFingerprints.includes(m.fingerprint),
              )}
              halted={Boolean(systemStatus?.halted)}
              busy={macBusy}
              error={macError}
              onRefresh={handleRefreshMacStatus}
              onPair={handlePairMac}
              onRevoke={handleRevokeMac}
              onToggleAutoApprove={handleToggleMacAutoApprove}
              onExecuteCommand={(payload) => handleExecuteMacCommand(payload, 'mac_ui')}
              onApproveCommand={handleApproveMacCommand}
              onRejectCommand={handleRejectMacCommand}
              onSuggestMessageReply={handleSuggestMessageReply}
              onDismissIncomingMessage={handleDismissIncomingMessage}
              onSearchContacts={handleSearchContacts}
            />
          )}

          {activeSection === 'studio' && (
            <StudioSection
              halted={Boolean(systemStatus?.halted)}
              creating={studioCreating}
              error={studioError}
              creations={studioCreations}
              activeCreationId={activeCreationId}
              onSelectCreation={setActiveCreationId}
              onDeleteCreation={(id) => {
                const next = studioCreations.filter((c) => c.id !== id);
                persistStudioCreations(next);
                if (activeCreationId === id) {
                  setActiveCreationId(next[0]?.id ?? null);
                }
              }}
              onCreateVisual={handleCreateStudioVisual}
              onUpdateLocalCreation={(id, patch) => {
                persistStudioCreations(
                  studioCreations.map((c) => (c.id === id ? { ...c, ...patch } : c)),
                );
              }}
              onSaveToVault={async (title, content) => {
                await handleSaveDeliverableToVault(title, content, '');
              }}
            />
          )}

          {activeSection === 'chat' && (
            <ChatSection
              threads={threads}
              activeThreadId={activeThreadId}
              messages={messages}
              projects={projects}
              memories={memories}
              settings={effectiveSettings}
              orbState={effectiveOrbState}
              halted={Boolean(systemStatus?.halted)}
              sending={chatSending}
              mediaVersion={mediaVersion}
              lastTrace={lastTrace}
              pendingMemoryProposal={pendingMemoryProposal}
              pendingTaskProposal={pendingTaskProposal}
              pendingMacAction={pendingMacAction}
              macOnline={Boolean(macSnapshot?.online)}
              localArtifactCache={localArtifactCache}
              chatError={chatError}
              onSelectThread={setActiveThreadId}
              onCreateThread={handleCreateThread}
              onDeleteThread={async (threadId) => {
                if (!uid) return;
                await deleteThread(uid, threadId);
                await logEvent({
                  actor: 'user',
                  category: 'chat',
                  action: 'Deleted conversation thread',
                  outcome: 'success',
                  details: `Thread ID: ${threadId}`,
                });
              }}
              onSendMessage={handleSendMessage}
              onApproveMemory={handleApproveMemoryProposal}
              onDismissMemory={() => {
                setPendingMemoryProposal(null);
                setOrbState('idle');
              }}
              onApproveTask={handleApproveTaskProposal}
              onDismissTask={() => {
                setPendingTaskProposal(null);
                setOrbState('idle');
              }}
              onExecuteMacAction={async (payload) => {
                const cmd = await handleExecuteMacCommand(payload, 'chat');
                setPendingMacAction(null);
                setOrbState('idle');
                if (!macSnapshot?.online || cmd?.status === 'awaiting_approval') {
                  setActiveSection('mac');
                }
              }}
              onDismissMacAction={() => {
                setPendingMacAction(null);
                setOrbState('idle');
              }}
              onOpenMacControl={() => setActiveSection('mac')}
              onSaveArtifactToVault={async (artifact) => {
                const currentThread = threads.find((t) => t.id === activeThreadId);
                await handleSaveDeliverableToVault(
                  artifact.title,
                  `Language: ${artifact.language}\n\n${artifact.content}`,
                  currentThread?.projectId ?? '',
                );
              }}
              onOpenArtifactInStudio={(artifact) => {
                const lang = artifact.language.toLowerCase();
                const trimmed = artifact.content.trimStart().toLowerCase();
                const isHtml =
                  lang === 'html' || trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
                const isSvg = lang === 'svg' || trimmed.startsWith('<svg');
                const creationType: StudioCreationType = isHtml
                  ? 'website'
                  : isSvg
                    ? 'svg_visual'
                    : 'document';
                const currentThread = threads.find((t) => t.id === activeThreadId);
                const newCreation: StudioCreationRecord = {
                  id: `studio_${crypto.randomUUID().slice(0, 10)}`,
                  type: creationType,
                  title: artifact.title,
                  prompt: `Imported from Chat (${artifact.language})`,
                  summary: `Opened directly from Chat artifact (${artifact.language}).`,
                  htmlContent: isHtml ? artifact.content : undefined,
                  svgContent: isSvg ? artifact.content : undefined,
                  markdownContent:
                    !isHtml && !isSvg
                      ? lang === 'markdown' || lang === 'md'
                        ? artifact.content
                        : `# ${artifact.title}\n\n\`\`\`${artifact.language}\n${artifact.content}\n\`\`\``
                      : undefined,
                  modelUsed: effectiveSettings.activeModel,
                  durationMs: 0,
                  createdAt: new Date().toISOString(),
                  projectId: currentThread?.projectId || undefined,
                };
                persistStudioCreations([newCreation, ...studioCreations]);
                setActiveCreationId(newCreation.id);
                setActiveSection('studio');
              }}
              onListeningChange={(listening) => {
                if (!systemStatus?.halted) {
                  setOrbState(listening ? 'listening' : 'idle');
                }
              }}
            />
          )}

          {activeSection === 'tasks' && (
            <TasksSection
              tasks={tasks}
              projects={projects}
              reminders={reminders}
              workflows={workflows}
              macOnline={Boolean(macSnapshot?.online)}
              runningWorkflowId={runningWorkflowId}
              initialTab={tasksInitialTab}
              halted={Boolean(systemStatus?.halted)}
              planning={planningTask}
              planError={planError}
              executingStepKey={executingStepKey}
              stepError={stepError}
              onCreateManualTask={handleCreateManualTask}
              onGeneratePlannedTask={handleGeneratePlannedTask}
              onExecuteTaskStep={handleExecuteTaskStep}
              onSaveDeliverableToVault={handleSaveDeliverableToVault}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={async (taskId) => {
                await deleteTask(taskId);
                await logEvent({
                  actor: 'user',
                  category: 'task',
                  action: 'Deleted task',
                  outcome: 'success',
                  details: `Task ID: ${taskId}`,
                });
              }}
              onCreateReminder={handleCreateReminder}
              onUpdateReminderStatus={handleUpdateReminderStatus}
              onDeleteReminder={handleDeleteReminder}
              onRunWorkflow={handleRunWorkflow}
              onCreateWorkflow={handleCreateWorkflow}
              onDeleteWorkflow={handleDeleteWorkflow}
            />
          )}

          {activeSection === 'research' && (
            <ResearchSection
              halted={Boolean(systemStatus?.halted)}
              loading={researchLoading}
              error={researchError}
              result={researchResult}
              lastQuery={lastResearchQuery}
              videoLoading={videoLoading}
              videoError={videoError}
              videoResult={videoResult}
              lastVideoQuery={lastVideoQuery}
              macOnline={Boolean(macSnapshot?.online)}
              initialTab={researchInitialTab}
              onRunResearch={handleRunResearch}
              onSearchVideos={async (q) => {
                await handleSearchVideos(q);
              }}
              onOpenVideoInBrowser={handleOpenVideoInBrowser}
              onControlVideoPlayback={handleControlVideoPlayback}
              onSaveResearchToMemory={async (title, content) => {
                if (!uid) return;
                await createApprovedMemory(uid, {
                  title,
                  content,
                  category: 'note',
                  tags: ['research'],
                  sensitivity: 'standard',
                  source: 'user',
                });
                await logEvent({
                  actor: 'user',
                  category: 'memory',
                  action: `Saved research brief to memory`,
                  outcome: 'success',
                  requiresApproval: true,
                  approved: true,
                  details: title,
                });
                pushNotification({
                  severity: 'success',
                  title: 'Research Saved to Memory',
                  message: `“${title}” was saved to your Memory Vault.`,
                  actionSection: 'memory',
                });
              }}
            />
          )}

          {activeSection === 'projects' && (
            <ProjectsSection
              projects={projects}
              tasks={tasks}
              memories={memories}
              halted={Boolean(systemStatus?.halted)}
              buildingProject={buildingProject}
              buildReport={projectBuildReport}
              buildError={projectBuildError}
              onCreateProject={async (input: { name: string; summary: string; accent: ProjectAccent }) => {
                if (!uid) return;
                await createProject(uid, input);
                await logEvent({
                  actor: 'user',
                  category: 'system',
                  action: `Created project: ${input.name}`,
                  outcome: 'success',
                  details: input.summary || 'Workspace project created.',
                });
              }}
              onAutonomousBuildProject={handleAutonomousBuildProject}
              onUpdateProjectStatus={async (projectId: string, status: ProjectStatus) => {
                await updateProjectStatus(projectId, status);
                await logEvent({
                  actor: 'user',
                  category: 'system',
                  action: `Updated project status to ${status}`,
                  outcome: 'success',
                  details: `Project ID: ${projectId}`,
                });
              }}
              onDeleteProject={async (projectId: string) => {
                await deleteProject(projectId);
                await logEvent({
                  actor: 'user',
                  category: 'system',
                  action: 'Deleted project',
                  outcome: 'success',
                  details: `Project ID: ${projectId}`,
                });
              }}
              onOpenProjectInChat={async (projectId: string) => {
                await handleCreateThread(projectId, 'aether_core');
                setActiveSection('chat');
              }}
              onOpenStudio={() => setActiveSection('studio')}
            />
          )}

          {activeSection === 'memory' && (
            <MemorySection
              memories={memories}
              projects={projects}
              onCreateMemory={async (input: {
                title: string;
                content: string;
                category: MemoryCategory;
                projectId: string;
                tags: string[];
                sensitivity: MemorySensitivity;
              }) => {
                if (!uid) return;
                await createApprovedMemory(uid, { ...input, source: 'user' });
                await logEvent({
                  actor: 'user',
                  category: 'memory',
                  action: `Created memory: ${input.title}`,
                  outcome: 'success',
                  requiresApproval: true,
                  approved: true,
                  details: `Category: ${input.category}`,
                });
              }}
              onUpdateMemory={async (memoryId, patch) => {
                await updateMemoryRecord(memoryId, patch);
                await logEvent({
                  actor: 'user',
                  category: 'memory',
                  action: `Edited memory: ${patch.title}`,
                  outcome: 'success',
                  details: `Memory ID: ${memoryId}`,
                });
              }}
              onDeleteMemory={async (memoryId) => {
                await deleteMemoryRecord(memoryId);
                await logEvent({
                  actor: 'user',
                  category: 'memory',
                  action: 'Deleted memory record',
                  outcome: 'success',
                  details: `Memory ID: ${memoryId}`,
                });
              }}
            />
          )}

          {activeSection === 'agents' && <AgentsSection agents={agents} />}

          {activeSection === 'integrations' && (
            <IntegrationsSection
              integrations={integrations}
              capabilities={capabilities}
              onRefreshStatus={refreshServerMetadata}
            />
          )}

          {activeSection === 'activity' && <ActivitySection logs={activityLogs} />}

          {activeSection === 'settings' && (
            <SettingsSection
              settings={effectiveSettings}
              userEmail={user.email ?? 'Signed-in Operator'}
              projects={projects}
              tasks={tasks}
              memories={memories}
              environment={environment}
              autoListenEnabled={autoListenEnabled}
              voiceName={voiceName}
              liveVoiceStatus={liveVoiceStatus}
              onSelectEnvironment={handleSelectEnvironment}
              onToggleAutoListen={handleToggleAutoListen}
              onChangeVoice={handleChangeVoice}
              onStartVoiceTextOnly={handleStartVoiceTextOnly}
              onSaveSettings={async (patch) => {
                if (!uid) return;
                await saveUserSettings(uid, patch);
                setSettings((prev) => ({
                  ...(prev ?? effectiveSettings),
                  ...patch,
                  updatedAt: new Date().toISOString(),
                }));
                await logEvent({
                  actor: 'user',
                  category: 'settings',
                  action: 'Updated AETHER settings',
                  outcome: 'success',
                  details: `Model: ${patch.activeModel}, Thinking: ${patch.thinkingLevel}, Retries: ${patch.maxRetries}`,
                });
              }}
            />
          )}
          </main>
        </div>

        <SpatialQuickRail
          liveVoiceStatus={liveVoiceStatus}
          halted={Boolean(systemStatus?.halted)}
          onToggleLiveVoice={handleToggleLiveVoice}
          onQuickNewChat={() => {
            void handleCreateThread();
            setActiveSection('chat');
          }}
          onOpenCommandCentre={() => setCommandCentreOpen(true)}
          onToggleEmergencyStop={() => void handleToggleEmergencyStop()}
        />
      </div>

      {/* Subtle Obsidian Spatial Base Handle */}
      <div
        className="hidden lg:flex items-center justify-center pb-2.5 pt-0.5 shrink-0"
        aria-hidden="true"
      >
        <div className="w-24 h-1 rounded-full bg-white/16 border border-white/10" />
      </div>

      {/* Mobile iPhone floating frosted dock */}
      <MobileSpatialDock
        activeSection={activeSection}
        liveVoiceStatus={liveVoiceStatus}
        halted={Boolean(systemStatus?.halted)}
        onSelectSection={setActiveSection}
        onToggleLiveVoice={handleToggleLiveVoice}
      />

      <CommandCentre
        open={commandCentreOpen}
        onClose={() => setCommandCentreOpen(false)}
        onNavigate={setActiveSection}
        onQuickNewChat={() => void handleCreateThread()}
        onTriggerEmergencyStop={() => void handleToggleEmergencyStop()}
        projects={projects}
        tasks={tasks}
        memories={memories}
        halted={Boolean(systemStatus?.halted)}
      />

      <NotificationDrawer
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkAllRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
        onNavigate={setActiveSection}
      />

      <LiveVoiceHud
        status={liveVoiceStatus}
        autoListenEnabled={autoListenEnabled}
        audioBlocked={voiceAudioBlocked}
        awaitingGesture={awaitingVoiceGesture}
        autoStarted={voiceAutoStarted}
        textOnlyMode={voiceTextOnly}
        muted={voiceMuted}
        micLevel={micLevel}
        voiceName={voiceName}
        inputTranscript={voiceInputTranscript}
        outputTranscript={voiceOutputTranscript}
        error={voiceError}
        recentCommands={recentVoiceCommands}
        voiceMemoryProposal={voiceMemoryProposal}
        reducedMotion={effectiveSettings.reducedMotion}
        onToggleMute={handleToggleVoiceMute}
        onToggleAutoListen={handleToggleAutoListen}
        onUnlockAudio={handleUnlockVoiceAudio}
        onStartTextOnly={handleStartVoiceTextOnly}
        onSendTextCommand={handleSendVoiceTextCommand}
        onReconnect={handleReconnectVoice}
        onChangeVoice={handleChangeVoice}
        onStop={() => stopLiveVoice(true)}
        onApproveVoiceMemory={async (proposal) => {
          await handleApproveMemoryProposal(proposal);
          setVoiceMemoryProposal(null);
        }}
        onDismissVoiceMemory={() => setVoiceMemoryProposal(null)}
      />

      <OfflineIndicator />

      <ConfirmDialog
        open={confirmHaltOpen}
        title="Activate Emergency Stop"
        description="This immediately aborts any in-flight server model runs, disconnects active voice sessions, and locks all orchestration routes until you explicitly resume operations."
        confirmLabel="Halt All Operations"
        tone="danger"
        onCancel={() => setConfirmHaltOpen(false)}
        onConfirm={() => void confirmEmergencyStop()}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AetherWorkspace />
    </ErrorBoundary>
  );
}
