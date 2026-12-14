export type SectionId =
  | 'home'
  | 'mac'
  | 'studio'
  | 'chat'
  | 'tasks'
  | 'research'
  | 'projects'
  | 'memory'
  | 'agents'
  | 'integrations'
  | 'activity'
  | 'settings';

export type OrbState =
  | 'idle'
  | 'listening'
  | 'reasoning'
  | 'speaking'
  | 'searching'
  | 'executing'
  | 'awaiting_approval'
  | 'halted'
  | 'error';

export interface LiveTaskActivity {
  id: string;
  label: string;
  detail: string;
  category: 'search' | 'video' | 'mac' | 'whatsapp' | 'task' | 'chat' | 'studio' | 'workflow' | 'approval';
  status: 'active' | 'awaiting_approval' | 'completed' | 'error';
  progress?: number;
  targetSection?: SectionId;
  timestamp: string;
}

export type AetherModelId = 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
export type ThinkingDepth = 'LOW' | 'MEDIUM' | 'HIGH';

export type AgentId =
  | 'aether_core'
  | 'planner'
  | 'researcher'
  | 'builder'
  | 'memory_agent'
  | 'sandbox_executor';

export type ProjectStatus = 'active' | 'paused' | 'archived';
export type ProjectAccent = 'cyan' | 'violet' | 'emerald' | 'amber';

export type TaskStatus =
  | 'queued'
  | 'planned'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'halted';

export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

export type MemoryCategory = 'preference' | 'project' | 'note' | 'decision';
export type MemorySensitivity = 'standard' | 'sensitive';
export type MemorySource = 'user' | 'agent_proposed';

export type ActivityActor =
  | 'user'
  | 'aether_core'
  | 'planner'
  | 'researcher'
  | 'builder'
  | 'memory_agent'
  | 'safety_gate';

export type ActivityCategory =
  | 'chat'
  | 'task'
  | 'memory'
  | 'research'
  | 'safety'
  | 'settings'
  | 'system';

export type ActivityOutcome =
  | 'success'
  | 'denied'
  | 'error'
  | 'halted'
  | 'pending_approval';

export interface Citation {
  title: string;
  url: string;
  domain: string;
  untrustedExternal: boolean;
}

export interface TaskStep {
  id: string;
  title: string;
  detail: string;
  assignedAgent: AgentId;
  status: 'pending' | 'in_progress' | 'awaiting_approval' | 'verified' | 'failed' | 'halted';
  requiresApproval: boolean;
  approved?: boolean;
  verificationNote?: string;
  output?: string;
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  summary: string;
  status: ProjectStatus;
  accent: ProjectAccent;
  createdAt: string;
  updatedAt: string;
}

export interface TaskRecord {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  assignedAgent: AgentId;
  steps: TaskStep[];
  verificationSummary: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryRecord {
  id: string;
  ownerId: string;
  projectId: string;
  category: MemoryCategory;
  title: string;
  content: string;
  tags: string[];
  approvedByUser: boolean;
  sensitivity: MemorySensitivity;
  source: MemorySource;
  createdAt: string;
  updatedAt: string;
}

export interface ChatThreadRecord {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  activeAgent: AgentId;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageRecord {
  id: string;
  ownerId: string;
  threadId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  agentId: AgentId;
  modelUsed: string;
  citations: Citation[];
  planSummary: string;
  verified: boolean;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  actor: ActivityActor;
  category: ActivityCategory;
  action: string;
  outcome: ActivityOutcome;
  requiresApproval: boolean;
  approved: boolean;
  details: string;
  createdAt: string;
}

export interface UserSettingsRecord {
  ownerId: string;
  displayName: string;
  activeModel: AetherModelId;
  thinkingLevel: ThinkingDepth;
  requireApprovalForMemory: boolean;
  requireApprovalForConsequential: boolean;
  maxRetries: number;
  reducedMotion: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProposedMemory {
  id: string;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  containsSensitivePattern: boolean;
  reason: string;
}

export interface ProposedTask {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  assignedAgent: AgentId;
  steps: TaskStep[];
}

export interface SafetyNotice {
  level: 'info' | 'approval_required' | 'sensitive_blocked' | 'untrusted_content';
  title: string;
  detail: string;
  categories?: string[];
}

export interface ExecutionTrace {
  runId: string;
  orchestrator: 'aether_core';
  routedAgent: AgentId;
  modelUsed: string;
  thinkingLevel: ThinkingDepth;
  attempts: number;
  maxRetries: number;
  durationMs: number;
  verified: boolean;
  verificationSummary: string;
  toolsInvoked: string[];
  safetyNotices: SafetyNotice[];
}

export interface AgentContract {
  id: AgentId;
  name: string;
  role: string;
  phase: 'Phase 1 Active' | 'Phase 2 Planned' | 'Phase 3 Planned';
  operational: boolean;
  description: string;
  responsibilities: string[];
  allowedTools: string[];
  requiresApprovalFor: string[];
  maxRetries: number;
  inputContract: string;
  outputContract: string;
}

export interface IntegrationSpec {
  id: string;
  name: string;
  category: 'Core Model' | 'Persistence' | 'Research' | 'Voice & Multimodal' | 'Orchestration' | 'Workspace Connectors' | 'Sandboxed Automation';
  status: 'connected' | 'not_configured' | 'planned_phase_2' | 'planned_phase_3';
  phase: 'Phase 1' | 'Phase 2' | 'Phase 3';
  description: string;
  permissions: string[];
  requiredConfig: string[];
  setupNotes: string;
}

export interface NotificationItem {
  id: string;
  severity: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  actionSection?: SectionId;
}

export interface SystemStatusResponse {
  status: 'operational' | 'halted' | 'degraded';
  halted: boolean;
  haltReason: string | null;
  haltedAt: string | null;
  activeRuns: number;
  geminiConfigured: boolean;
  availableModels: AetherModelId[];
  serverTimestamp: string;
  capabilities: {
    chat: boolean;
    taskPlanning: boolean;
    groundedResearch: boolean;
    liveVoice: boolean;
    browserSandbox: boolean;
    adkRuntime: boolean;
  };
}

export type ChatAttachmentKind = 'image' | 'pdf' | 'text' | 'audio' | 'binary';

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: ChatAttachmentKind;
  dataBase64?: string;
  textContent?: string;
  previewUrl?: string;
  selected?: boolean;
  width?: number;
  height?: number;
}

export interface ImageEditCrop {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  width: number; // 0.05..1 normalized
  height: number; // 0.05..1 normalized
}

export interface ImageEditRecipe {
  targetAttachmentIndex: number;
  summary: string;
  crop?: ImageEditCrop;
  rotate?: 0 | 90 | 180 | 270;
  flipH?: boolean;
  flipV?: boolean;
  brightness?: number; // 0.2..2.5 (1 = normal)
  contrast?: number; // 0.2..2.5 (1 = normal)
  saturate?: number; // 0..3 (1 = normal)
  hueRotate?: number; // -180..180 deg
  grayscale?: number; // 0..1
  sepia?: number; // 0..1
  blur?: number; // 0..16 px
  vignette?: number; // 0..1
  tintColor?: string; // hex e.g. #22d3ee
  tintOpacity?: number; // 0..0.6
  overlayText?: string;
  overlayPosition?: 'top' | 'center' | 'bottom';
}

export interface EditedImageResult {
  id: string;
  sourceName: string;
  summary: string;
  beforeDataUrl: string;
  afterDataUrl: string;
  recipe: ImageEditRecipe;
  createdAt: string;
}

export interface AetherChatRequest {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  approvedMemories: Array<{ title: string; content: string; category: MemoryCategory }>;
  projectContext?: { name: string; summary: string } | null;
  attachments?: ChatAttachment[];
  preferredAgent?: AgentId;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  maxRetries: number;
  requireApprovalForConsequential: boolean;
}

export interface AetherChatResponse {
  reply: string;
  trace: ExecutionTrace;
  proposedMemory: ProposedMemory | null;
  proposedTask: ProposedTask | null;
  proposedMacAction?: MacActionPayload | null;
  imageEdit?: ImageEditRecipe | null;
  citations: Citation[];
  artifact?: {
    title: string;
    language: string;
    content: string;
  } | null;
}

export interface AetherPlanRequest {
  goal: string;
  description?: string;
  projectContext?: { name: string; summary: string } | null;
  approvedMemories: Array<{ title: string; content: string; category: MemoryCategory }>;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  maxRetries: number;
}

export interface AetherPlanResponse {
  assignedAgent: AgentId;
  priority: TaskPriority;
  steps: TaskStep[];
  verificationCriteria: string;
  trace: ExecutionTrace;
}

export interface AetherResearchRequest {
  query: string;
  focusNotes?: string;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  maxRetries: number;
}

export interface ProviderHealthItem {
  id: string;
  name: string;
  category: 'search' | 'news' | 'knowledge' | 'weather' | 'reader' | 'model';
  status: 'healthy' | 'degraded' | 'not_configured';
  successCount: number;
  errorCount: number;
  avgLatencyMs: number;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export interface AetherResearchResponse {
  summary: string;
  keyFindings: string[];
  limitations: string;
  citations: Citation[];
  trace: ExecutionTrace;
  providersUsed?: string[];
  fallbackUsed?: boolean;
  cached?: boolean;
  verifiedPagesCount?: number;
  officialVsUnofficial?: {
    officialStatus: string;
    unofficialSignals: string;
  } | null;
}

export interface AetherExecuteStepRequest {
  taskTitle: string;
  taskDescription?: string;
  stepTitle: string;
  stepDetail?: string;
  assignedAgent: AgentId;
  completedContext?: string[];
  projectContext?: { name: string; summary: string } | null;
  approvedMemories: Array<{ title: string; content: string; category: MemoryCategory }>;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  maxRetries: number;
}

export interface AetherExecuteStepResponse {
  output: string;
  verificationNote: string;
  citations: Citation[];
  artifact?: {
    title: string;
    language: string;
    content: string;
  } | null;
  trace: ExecutionTrace;
}

export type StudioCreationType =
  | 'website'
  | 'svg_visual'
  | 'presentation'
  | 'document'
  | 'image_request'
  | 'video_request';

export interface StudioSlide {
  slideNumber: number;
  title: string;
  subtitle?: string;
  layout: 'hero' | 'bullets' | 'metrics' | 'split' | 'closing';
  bullets: string[];
  metricValue?: string;
  metricLabel?: string;
  accentColor: 'sky' | 'violet' | 'emerald' | 'amber' | 'slate';
  speakerNotes: string;
}

export interface StudioCreationRecord {
  id: string;
  type: StudioCreationType;
  title: string;
  prompt: string;
  summary: string;
  htmlContent?: string;
  svgContent?: string;
  slides?: StudioSlide[];
  markdownContent?: string;
  imageDataUrl?: string;
  requiresPaidKey?: boolean;
  paidKeyNotice?: string;
  projectId?: string;
  createdAt: string;
  modelUsed: string;
  durationMs: number;
}

export interface AetherStudioCreateRequest {
  type: StudioCreationType;
  prompt: string;
  style?: string;
  existingContent?: string;
  editInstruction?: string;
  projectContext?: { name: string; summary: string } | null;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  maxRetries: number;
}

export interface AetherStudioCreateResponse {
  creation: StudioCreationRecord;
  trace: ExecutionTrace;
}

export interface AetherProjectBuildRequest {
  name: string;
  brief: string;
  includeWebsite?: boolean;
  includeArchitectureGraphic?: boolean;
  includePresentation?: boolean;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  maxRetries: number;
}

export interface AetherProjectBuildResponse {
  projectName: string;
  executionReport: string;
  plan: {
    assignedAgent: AgentId;
    priority: TaskPriority;
    steps: TaskStep[];
    verificationCriteria: string;
  };
  creations: StudioCreationRecord[];
  trace: ExecutionTrace;
}

export interface CapabilityRegistryResponse {
  serverTimestamp: string;
  geminiConfigured: boolean;
  paidMediaModelsUnlocked: boolean;
  cacheStats: {
    entries: number;
    hits: number;
    misses: number;
  };
  providers: ProviderHealthItem[];
  capabilities: {
    liveMultiProviderResearch: boolean;
    liveWebsiteCreation: boolean;
    liveVectorGraphicCreation: boolean;
    livePresentationCreation: boolean;
    liveDocumentCreation: boolean;
    autonomousProjectBuilder: boolean;
    geminiLiveVoice: boolean;
    rasterAiImageGeneration: boolean;
    aiVideoGeneration: boolean;
    nativeOsContactsSmsControl: boolean;
  };
}

export type MacActionType =
  | 'open_app'
  | 'list_apps'
  | 'read_context'
  | 'reply_messages'
  | 'reply_whatsapp'
  | 'whatsapp_prepare'
  | 'whatsapp_send'
  | 'whatsapp_verify'
  | 'reply_mail'
  | 'reply_app'
  | 'create_note'
  | 'open_url'
  | 'run_shortcut'
  | 'search_contacts'
  | 'poll_messages'
  | 'media_control';

export type WhatsAppOutcome =
  | 'MESSAGE TYPED — NOT SENT'
  | 'MESSAGE SENT — DELIVERY NOT CONFIRMED'
  | 'MESSAGE DELIVERED'
  | 'MESSAGE READ'
  | 'MESSAGE FAILED';

export type WhatsAppTickStatus =
  | 'none'
  | 'clock_pending'
  | 'one_tick_sent'
  | 'two_ticks_delivered'
  | 'blue_ticks_read'
  | 'unavailable';

export interface WhatsAppProtocolStep {
  step: 1 | 2 | 3 | 4 | 5 | 6;
  label: string;
  status: 'done' | 'waiting' | 'failed' | 'unavailable';
  detail: string;
}

export interface WhatsAppProtocolReport {
  outcome: WhatsAppOutcome;
  recipientRequested: string;
  recipientVerified?: string;
  recipientMatchConfirmed: boolean;
  messageExact: string;
  inputFieldFound: boolean;
  inputVerified: boolean;
  sendTriggered: boolean;
  outgoingMessageFound: boolean;
  tickStatus: WhatsAppTickStatus;
  verificationAvailable: boolean;
  verificationNote: string;
  failureReason?: string;
  sendId?: string;
  checkedAt: string;
  steps: WhatsAppProtocolStep[];
}

export type MacCommandStatus =
  | 'awaiting_approval'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'rejected';

export type MacCommandSource = 'mac_ui' | 'voice' | 'chat' | 'automation';

export type MacMediaCommand = 'play_pause' | 'mute' | 'forward' | 'back';

export interface MacActionPayload {
  action: MacActionType;
  appName?: string;
  recipient?: string;
  subject?: string;
  message?: string;
  url?: string;
  shortcutName?: string;
  autoSend?: boolean;
  query?: string;
  mediaCommand?: MacMediaCommand;
  sendId?: string;
}

export interface MacContactMatch {
  name: string;
  phones: string[];
  emails: string[];
}

export interface MacPermissionStatus {
  automation: 'granted' | 'denied' | 'unknown';
  fullDiskAccess: 'granted' | 'denied' | 'unknown';
  accessibility: 'granted' | 'denied' | 'unknown';
  contacts: 'granted' | 'denied' | 'unknown';
  notes: string[];
  supportedInboxApps: string[];
  unsupportedInboxApps: Array<{ app: string; reason: string }>;
}

export interface IncomingMessageRecord {
  id: string;
  fingerprint: string;
  app: 'Messages' | 'Mail';
  sender: string;
  senderHandle: string;
  subject?: string;
  preview: string;
  timestamp: string;
  unread: boolean;
  suggestedReplies?: string[];
  intentSummary?: string;
  dismissed?: boolean;
  replied?: boolean;
}

export interface MacCommandRecord {
  id: string;
  ownerId: string;
  action: MacActionType;
  summary: string;
  payload: MacActionPayload;
  status: MacCommandStatus;
  requiresApproval: boolean;
  source: MacCommandSource;
  createdAt: string;
  updatedAt: string;
  result?: string;
  error?: string;
  deliveryNote?: string;
  contacts?: MacContactMatch[];
  whatsappReport?: WhatsAppProtocolReport;
}

export interface MacDeviceSnapshot {
  paired: boolean;
  online: boolean;
  connectionMode?: 'local_direct' | 'cloud_relay' | 'disconnected';
  deviceName: string;
  macOsVersion: string;
  frontmostApp: string;
  runningApps: string[];
  installedApps: string[];
  lastSeenAt: string | null;
  autoApproveReplies: boolean;
  pendingCount: number;
  commands: MacCommandRecord[];
  permissions?: MacPermissionStatus;
  incomingMessages?: IncomingMessageRecord[];
}

export interface VideoResult {
  id: string;
  title: string;
  channel: string;
  url: string;
  thumbnailUrl?: string;
  publishedAt?: string;
  description?: string;
  source: 'youtube_search' | 'google_search';
  verified: boolean;
}

export interface VideoSearchResponse {
  query: string;
  summary: string;
  videos: VideoResult[];
  limitations: string;
  providersUsed: string[];
  durationMs: number;
}

export interface MessageReplySuggestionRequest {
  app: 'Messages' | 'Mail' | 'WhatsApp' | 'Slack' | 'Other';
  sender: string;
  subject?: string;
  preview: string;
  tone?: 'natural' | 'polite' | 'brief' | 'professional';
  userInstruction?: string;
}

export interface MessageReplySuggestionResponse {
  intentSummary: string;
  urgency: 'low' | 'normal' | 'high';
  suggestions: Array<{
    label: string;
    text: string;
  }>;
  modelUsed: string;
  durationMs: number;
}

export interface ReminderRecord {
  id: string;
  title: string;
  notes?: string;
  dueAt: string;
  status: 'scheduled' | 'triggered' | 'completed' | 'dismissed';
  repeat?: 'none' | 'daily' | 'weekly';
  macAction?: MacActionPayload | null;
  createdAt: string;
  triggeredAt?: string;
}

export interface AutomationWorkflowStep {
  id: string;
  label: string;
  kind: 'mac_action' | 'research' | 'video_search' | 'reminder';
  payload: Record<string, unknown>;
}

export interface AutomationWorkflowRecord {
  id: string;
  name: string;
  description: string;
  steps: AutomationWorkflowStep[];
  createdAt: string;
  lastRunAt?: string;
  lastOutcome?: 'success' | 'partial' | 'failed';
  lastReport?: string;
}

export const FIELD_LIMITS = {
  DISPLAY_NAME_MAX: 80,
  PROJECT_NAME_MAX: 120,
  PROJECT_SUMMARY_MAX: 1000,
  TASK_TITLE_MAX: 200,
  TASK_DESC_MAX: 2000,
  TASK_STEPS_MAX: 20,
  MEMORY_TITLE_MAX: 160,
  MEMORY_CONTENT_MAX: 4000,
  MEMORY_TAGS_MAX: 10,
  THREAD_TITLE_MAX: 160,
  MESSAGE_CONTENT_MAX: 16000,
  ACTIVITY_ACTION_MAX: 160,
  ACTIVITY_DETAILS_MAX: 1500,
} as const;
