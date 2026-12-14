import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { CapabilityRegistryResponse, SystemStatusResponse } from '../../src/types/aether.ts';
import { AGENT_CONTRACTS, buildIntegrationRegistry } from '../agents/contracts.ts';
import { aetherOrchestrator } from '../agents/orchestrator.ts';
import { emergencyStop } from '../safety/emergencyStop.ts';
import { requireFirebaseUser } from '../safety/firebaseAuth.ts';
import { generateMessageReplySuggestions } from '../tools/messageAssistant.ts';
import { getProviderHealthSnapshot, getResearchCacheStats } from '../tools/universalSearch.ts';
import { searchLiveVideos } from '../tools/videoDiscovery.ts';
import { createMacBridgeRouter } from './macBridge.ts';

const ModelSchema = z.enum(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
const ThinkingSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
const AgentSchema = z.enum(['aether_core', 'planner', 'researcher', 'builder', 'memory_agent', 'sandbox_executor']);
const MemoryCatSchema = z.enum(['preference', 'project', 'note', 'decision']);
const StudioTypeSchema = z.enum([
  'website',
  'svg_visual',
  'presentation',
  'document',
  'image_request',
  'video_request',
]);

const StudioCreateSchema = z.object({
  type: StudioTypeSchema,
  prompt: z.string().min(3).max(4000),
  style: z.string().max(400).optional(),
  existingContent: z.string().max(60000).optional(),
  editInstruction: z.string().max(1500).optional(),
  projectContext: z
    .object({
      name: z.string().max(120),
      summary: z.string().max(1000),
    })
    .nullable()
    .optional(),
  model: ModelSchema.default('gemini-4-hydrogen'),
  thinkingLevel: ThinkingSchema.default('MEDIUM'),
  maxRetries: z.number().int().min(1).max(3).default(2),
});

const ProjectBuildSchema = z.object({
  name: z.string().min(2).max(120),
  brief: z.string().min(6).max(3000),
  includeWebsite: z.boolean().default(true),
  includeArchitectureGraphic: z.boolean().default(true),
  includePresentation: z.boolean().default(true),
  model: ModelSchema.default('gemini-4-hydrogen'),
  thinkingLevel: ThinkingSchema.default('MEDIUM'),
  maxRetries: z.number().int().min(1).max(3).default(2),
});

const ChatAttachmentSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(200),
  mimeType: z.string().min(1).max(120),
  size: z.number().int().min(0).max(12_000_000),
  kind: z.enum(['image', 'pdf', 'text', 'audio', 'binary']),
  dataBase64: z.string().max(11_000_000).optional(),
  textContent: z.string().max(200_000).optional(),
  selected: z.boolean().optional(),
  width: z.number().int().min(1).max(16000).optional(),
  height: z.number().int().min(1).max(16000).optional(),
});

const ChatRequestSchema = z
  .object({
    message: z.string().max(8000).default(''),
    history: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          content: z.string().max(8000),
        }),
      )
      .max(20)
      .default([]),
    approvedMemories: z
      .array(
        z.object({
          title: z.string().max(160),
          content: z.string().max(2000),
          category: MemoryCatSchema,
        }),
      )
      .max(20)
      .default([]),
    projectContext: z
      .object({
        name: z.string().max(120),
        summary: z.string().max(1000),
      })
      .nullable()
      .optional(),
    attachments: z.array(ChatAttachmentSchema).max(6).optional(),
    preferredAgent: AgentSchema.optional(),
    model: ModelSchema.default('gemini-4-hydrogen'),
    thinkingLevel: ThinkingSchema.default('MEDIUM'),
    maxRetries: z.number().int().min(1).max(3).default(2),
    requireApprovalForConsequential: z.boolean().default(true),
  })
  .refine(
    (data) => data.message.trim().length > 0 || (data.attachments && data.attachments.length > 0),
    { message: 'Provide either a message or at least one file/image attachment.' },
  )
  .transform((data) => ({
    ...data,
    message: data.message.trim() || 'Analyze the attached file(s) and let me know what you can help me do with them.',
  }));

const PlanRequestSchema = z.object({
  goal: z.string().min(3).max(400),
  description: z.string().max(2000).optional(),
  projectContext: z
    .object({
      name: z.string().max(120),
      summary: z.string().max(1000),
    })
    .nullable()
    .optional(),
  approvedMemories: z
    .array(
      z.object({
        title: z.string().max(160),
        content: z.string().max(2000),
        category: MemoryCatSchema,
      }),
    )
    .max(15)
    .default([]),
  model: ModelSchema.default('gemini-4-hydrogen'),
  thinkingLevel: ThinkingSchema.default('MEDIUM'),
  maxRetries: z.number().int().min(1).max(3).default(2),
});

const ResearchRequestSchema = z.object({
  query: z.string().min(3).max(600),
  focusNotes: z.string().max(1000).optional(),
  model: ModelSchema.default('gemini-4-hydrogen'),
  thinkingLevel: ThinkingSchema.default('MEDIUM'),
  maxRetries: z.number().int().min(1).max(3).default(2),
});

const ExecuteStepRequestSchema = z.object({
  taskTitle: z.string().min(1).max(200),
  taskDescription: z.string().max(2000).optional(),
  stepTitle: z.string().min(1).max(200),
  stepDetail: z.string().max(800).optional(),
  assignedAgent: AgentSchema.default('aether_core'),
  completedContext: z.array(z.string().max(1500)).max(10).optional(),
  projectContext: z
    .object({
      name: z.string().max(120),
      summary: z.string().max(1000),
    })
    .nullable()
    .optional(),
  approvedMemories: z
    .array(
      z.object({
        title: z.string().max(160),
        content: z.string().max(2000),
        category: MemoryCatSchema,
      }),
    )
    .max(15)
    .default([]),
  model: ModelSchema.default('gemini-4-hydrogen'),
  thinkingLevel: ThinkingSchema.default('MEDIUM'),
  maxRetries: z.number().int().min(1).max(3).default(2),
});

const HaltSchema = z.object({
  reason: z.string().max(240).optional(),
});

function formatApiError(error: unknown): { status: number; message: string; code: string } {
  if (error instanceof Error) {
    const statusCode = (error as Error & { statusCode?: number }).statusCode;
    if (error.name === 'AbortError' || error.message.includes('Emergency Stop')) {
      return { status: 423, message: error.message, code: 'EMERGENCY_STOP_ACTIVE' };
    }
    if (statusCode === 503 || error.message.includes('GEMINI_API_KEY')) {
      return {
        status: 503,
        message: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
        code: 'MODEL_NOT_CONFIGURED',
      };
    }
    if (error.message.includes('429') || error.message.includes('RESOURCE_EXHAUSTED')) {
      return {
        status: 429,
        message: 'Gemini API quota or rate limit reached. Retry shortly or check quota in Settings > Secrets.',
        code: 'QUOTA_EXCEEDED',
      };
    }
    if (error.message.includes('API_KEY_INVALID') || error.message.includes('PERMISSION_DENIED')) {
      return {
        status: 403,
        message: 'Gemini API rejected the configured key. Verify GEMINI_API_KEY in Settings > Secrets.',
        code: 'API_KEY_INVALID',
      };
    }
    return { status: 500, message: error.message, code: 'ORCHESTRATION_ERROR' };
  }
  return { status: 500, message: 'Unexpected server error occurred.', code: 'UNKNOWN_ERROR' };
}

export function createAetherRouter(): Router {
  const router = Router();

  router.use('/mac', createMacBridgeRouter());

  router.get('/status', (_req: Request, res: Response) => {
    const stop = emergencyStop.getSnapshot();
    const geminiConfigured = aetherOrchestrator.isModelConfigured();
    const payload: SystemStatusResponse = {
      status: stop.halted ? 'halted' : geminiConfigured ? 'operational' : 'degraded',
      halted: stop.halted,
      haltReason: stop.reason,
      haltedAt: stop.haltedAt,
      activeRuns: stop.activeRuns,
      geminiConfigured,
      availableModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
      serverTimestamp: new Date().toISOString(),
      capabilities: {
        chat: geminiConfigured && !stop.halted,
        taskPlanning: geminiConfigured && !stop.halted,
        groundedResearch: geminiConfigured && !stop.halted,
        liveVoice: geminiConfigured && !stop.halted,
        browserSandbox: false,
        adkRuntime: false,
      },
    };
    res.json(payload);
  });

  router.get('/agents', (_req: Request, res: Response) => {
    res.json({ agents: AGENT_CONTRACTS });
  });

  router.get('/integrations', (_req: Request, res: Response) => {
    res.json({ integrations: buildIntegrationRegistry(aetherOrchestrator.isModelConfigured()) });
  });

  router.get('/capabilities', (_req: Request, res: Response) => {
    const geminiConfigured = aetherOrchestrator.isModelConfigured();
    const stop = emergencyStop.getSnapshot();
    const active = geminiConfigured && !stop.halted;
    const payload: CapabilityRegistryResponse = {
      serverTimestamp: new Date().toISOString(),
      geminiConfigured,
      paidMediaModelsUnlocked: false,
      cacheStats: getResearchCacheStats(),
      providers: getProviderHealthSnapshot(),
      capabilities: {
        liveMultiProviderResearch: !stop.halted,
        liveWebsiteCreation: active,
        liveVectorGraphicCreation: active,
        livePresentationCreation: active,
        liveDocumentCreation: active,
        autonomousProjectBuilder: active,
        geminiLiveVoice: active,
        rasterAiImageGeneration: false,
        aiVideoGeneration: false,
        nativeOsContactsSmsControl: false,
      },
    };
    res.json(payload);
  });

  router.post('/halt', (req: Request, res: Response) => {
    const parsed = HaltSchema.safeParse(req.body ?? {});
    const reason = parsed.success ? parsed.data.reason ?? 'Operator activated Emergency Stop.' : 'Operator activated Emergency Stop.';
    const result = emergencyStop.triggerHalt(reason);
    res.json({
      halted: true,
      haltedRuns: result.haltedRuns,
      haltedAt: result.haltedAt,
      reason,
    });
  });

  router.post('/resume', (_req: Request, res: Response) => {
    const snapshot = emergencyStop.resume();
    res.json(snapshot);
  });

  router.post('/chat', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before sending requests.',
      });
      return;
    }

    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid chat request payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const response = await aetherOrchestrator.handleChat(parsed.data);
      res.json(response);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    }
  });

  router.post('/plan', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before generating plans.',
      });
      return;
    }

    const parsed = PlanRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid task planning payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const response = await aetherOrchestrator.handlePlan(parsed.data);
      res.json(response);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    }
  });

  router.post('/research', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before running research.',
      });
      return;
    }

    const parsed = ResearchRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid research payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const response = await aetherOrchestrator.handleResearch(parsed.data);
      res.json(response);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    }
  });

  router.post('/execute-step', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before executing task steps.',
      });
      return;
    }

    const parsed = ExecuteStepRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid task step execution payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const response = await aetherOrchestrator.handleExecuteStep(parsed.data);
      res.json(response);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    }
  });

  router.post('/studio/create', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before creating visual outputs.',
      });
      return;
    }

    const parsed = StudioCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid studio creation payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const response = await aetherOrchestrator.handleStudioCreate(parsed.data);
      res.json(response);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    }
  });

  router.post('/project/build', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before building projects.',
      });
      return;
    }

    const parsed = ProjectBuildSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid autonomous project build payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const response = await aetherOrchestrator.handleProjectBuild(parsed.data);
      res.json(response);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    }
  });

  const MessageSuggestSchema = z.object({
    app: z.enum(['Messages', 'Mail', 'WhatsApp', 'Slack', 'Other']).default('Messages'),
    sender: z.string().min(1).max(120),
    subject: z.string().max(200).optional(),
    preview: z.string().min(1).max(1200),
    tone: z.enum(['natural', 'polite', 'brief', 'professional']).optional(),
    userInstruction: z.string().max(300).optional(),
  });

  const VideoSearchSchema = z.object({
    query: z.string().min(2).max(240),
  });

  router.post('/messages/suggest-reply', requireFirebaseUser, async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before drafting message replies.',
      });
      return;
    }

    const parsed = MessageSuggestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid message reply suggestion payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const runId = `msg_${Date.now().toString(36)}`;
    const controller = emergencyStop.registerRun(runId, 'message-suggest');
    try {
      const result = await generateMessageReplySuggestions(parsed.data, controller.signal);
      res.json(result);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    } finally {
      emergencyStop.completeRun(runId);
    }
  });

  router.post('/videos/search', async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before searching videos.',
      });
      return;
    }

    const parsed = VideoSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid video search query.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const runId = `vid_${Date.now().toString(36)}`;
    const controller = emergencyStop.registerRun(runId, 'video-search');
    try {
      const result = await searchLiveVideos(parsed.data.query, controller.signal);
      res.json(result);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ code: formatted.code, error: formatted.message });
    } finally {
      emergencyStop.completeRun(runId);
    }
  });

  return router;
}
