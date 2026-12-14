import type {
  AetherModelId,
  AgentId,
  ChatAttachment,
  Citation,
  ImageEditRecipe,
  MacActionPayload,
  MemoryCategory,
  TaskPriority,
  TaskStep,
  ThinkingDepth,
} from '../../src/types/aether.ts';

export interface ProviderChatInput {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  approvedMemories: Array<{ title: string; content: string; category: MemoryCategory }>;
  projectContext?: { name: string; summary: string } | null;
  attachments?: ChatAttachment[];
  externalWebContext?: Array<{ url: string; title: string; excerpt: string }>;
  routedAgent: AgentId;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  consequentialWarning?: string | null;
  signal: AbortSignal;
}

export interface ProviderChatOutput {
  reply: string;
  proposedMemory: {
    title: string;
    content: string;
    category: MemoryCategory;
    tags: string[];
    reason: string;
  } | null;
  proposedTask: {
    title: string;
    description: string;
    priority: TaskPriority;
    assignedAgent: AgentId;
    steps: Array<{
      title: string;
      detail: string;
      requiresApproval: boolean;
    }>;
  } | null;
  proposedMacAction?: MacActionPayload | null;
  imageEdit?: ImageEditRecipe | null;
  artifact: {
    title: string;
    language: string;
    content: string;
  } | null;
}

export interface ProviderPlanInput {
  goal: string;
  description?: string;
  projectContext?: { name: string; summary: string } | null;
  approvedMemories: Array<{ title: string; content: string; category: MemoryCategory }>;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  signal: AbortSignal;
}

export interface ProviderPlanOutput {
  assignedAgent: AgentId;
  priority: TaskPriority;
  steps: TaskStep[];
  verificationCriteria: string;
}

export interface ProviderResearchInput {
  query: string;
  focusNotes?: string;
  fallbackContext?: string;
  entertainmentMode?: boolean;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  signal: AbortSignal;
}

export interface ProviderResearchOutput {
  summary: string;
  keyFindings: string[];
  limitations: string;
  citations: Citation[];
  officialVsUnofficial?: {
    officialStatus: string;
    unofficialSignals: string;
  } | null;
}

export interface ProviderExecuteStepInput {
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
  signal: AbortSignal;
}

export interface ProviderExecuteStepOutput {
  output: string;
  verificationNote: string;
  citations: Citation[];
  artifact: {
    title: string;
    language: string;
    content: string;
  } | null;
}

export interface ProviderStudioInput {
  type: 'website' | 'svg_visual' | 'presentation' | 'document';
  prompt: string;
  style?: string;
  existingContent?: string;
  editInstruction?: string;
  projectContext?: { name: string; summary: string } | null;
  model: AetherModelId;
  thinkingLevel: ThinkingDepth;
  signal: AbortSignal;
}

export interface ProviderStudioOutput {
  title: string;
  summary: string;
  htmlContent?: string;
  svgContent?: string;
  slides?: Array<{
    slideNumber: number;
    title: string;
    subtitle?: string;
    layout: 'hero' | 'bullets' | 'metrics' | 'split' | 'closing';
    bullets: string[];
    metricValue?: string;
    metricLabel?: string;
    accentColor: 'sky' | 'violet' | 'emerald' | 'amber' | 'slate';
    speakerNotes: string;
  }>;
  markdownContent?: string;
}

/**
 * Replaceable model provider contract.
 * Phase 1 implements GeminiModelProvider; future providers (Anthropic, OpenAI,
 * local vLLM/Ollama) can implement this interface without modifying orchestrator logic.
 */
export interface ModelProvider {
  readonly id: string;
  isConfigured(): boolean;
  generateChat(input: ProviderChatInput): Promise<ProviderChatOutput>;
  generateTaskPlan(input: ProviderPlanInput): Promise<ProviderPlanOutput>;
  runGroundedResearch(input: ProviderResearchInput): Promise<ProviderResearchOutput>;
  executeTaskStep(input: ProviderExecuteStepInput): Promise<ProviderExecuteStepOutput>;
  createStudioVisual?(input: ProviderStudioInput): Promise<ProviderStudioOutput>;
}

/**
 * Phase 2 interface for Gemini Live bidirectional audio streaming (gemini-4-live).
 * Intentionally unimplemented in Phase 1; surfaced honestly in Integrations & Settings.
 */
export interface VoiceSessionProvider {
  readonly id: string;
  readonly operational: boolean;
  openSession(options: { sampleRateHz: number; model: string }): Promise<never>;
}

/**
 * Phase 2 interface for Google ADK (Agent Development Kit) runtime delegation.
 */
export interface AdkRuntimeAdapter {
  readonly id: string;
  readonly operational: boolean;
  dispatchGraph(workflowId: string, payload: Record<string, unknown>): Promise<never>;
}
