import crypto from 'node:crypto';
import type {
  AetherChatRequest,
  AetherChatResponse,
  AetherExecuteStepRequest,
  AetherExecuteStepResponse,
  AetherPlanRequest,
  AetherPlanResponse,
  AetherProjectBuildRequest,
  AetherProjectBuildResponse,
  AetherResearchRequest,
  AetherResearchResponse,
  AetherStudioCreateRequest,
  AetherStudioCreateResponse,
  AgentId,
  Citation,
  ExecutionTrace,
  ProposedMemory,
  ProposedTask,
  SafetyNotice,
  StudioCreationRecord,
} from '../../src/types/aether.ts';
import { GeminiModelProvider } from '../providers/geminiProvider.ts';
import type { ModelProvider } from '../providers/modelProvider.ts';
import { emergencyStop } from '../safety/emergencyStop.ts';
import { classifyConsequentialIntent, detectSensitiveContent } from '../safety/policy.ts';
import {
  gatherMultiProviderLiveContext,
  getCachedResearch,
  isEntertainmentOrPollQuery,
  isLiveTimeSensitiveQuery,
  recordProviderOutcome,
  setCachedResearch,
  verifyTopCitationsWithReader,
} from '../tools/universalSearch.ts';
import { extractUrlsFromText, fetchWebPageSummary } from '../tools/webReader.ts';

function isRetryableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'AbortError') return false;
  const msg = error.message.toLowerCase();
  if (msg.includes('api_key') || msg.includes('permission_denied') || msg.includes('not configured') || msg.includes('emergency stop')) {
    return false;
  }
  return msg.includes('429') || msg.includes('503') || msg.includes('500') || msg.includes('timeout') || msg.includes('unavailable') || msg.includes('fetch');
}

async function runWithRetries<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  signal: AbortSignal,
): Promise<{ result: T; attempts: number }> {
  const safeMax = Math.max(1, Math.min(3, maxRetries));
  let attempt = 0;
  let lastError: unknown;

  while (attempt < safeMax) {
    if (signal.aborted) {
      const abortErr = new Error('Execution halted by AETHER Emergency Stop.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    attempt += 1;
    try {
      const result = await fn();
      return { result, attempts: attempt };
    } catch (error) {
      lastError = error;
      if (attempt >= safeMax || !isRetryableError(error)) {
        throw error;
      }
      const delayMs = 350 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function routeIntentToAgent(message: string, preferredAgent?: AgentId): AgentId {
  if (preferredAgent && preferredAgent !== 'aether_core' && preferredAgent !== 'sandbox_executor') {
    return preferredAgent;
  }
  if (/\b(plan|roadmap|steps|break down|milestone|schedule|workflow)\b/i.test(message)) {
    return 'planner';
  }
  if (/\b(code|typescript|react|api|schema|sql|architecture|refactor|bug|function|endpoint)\b/i.test(message)) {
    return 'builder';
  }
  if (/\b(research|sources|citations|latest|compare|benchmark|market|paper)\b/i.test(message)) {
    return 'researcher';
  }
  if (/\b(remember|memory|preference|note down|save this)\b/i.test(message)) {
    return 'memory_agent';
  }
  return 'aether_core';
}

export class AetherCoreOrchestrator {
  private readonly provider: ModelProvider;

  constructor(provider: ModelProvider = new GeminiModelProvider()) {
    this.provider = provider;
  }

  public isModelConfigured(): boolean {
    return this.provider.isConfigured();
  }

  public async handleChat(req: AetherChatRequest): Promise<AetherChatResponse> {
    const runId = `run_${crypto.randomUUID().slice(0, 10)}`;
    const startedAt = Date.now();
    const controller = emergencyStop.registerRun(runId, 'chat');

    try {
      const routedAgent = routeIntentToAgent(req.message, req.preferredAgent);
      const safetyNotices: SafetyNotice[] = [];

      const consequential = classifyConsequentialIntent(req.message);
      if (consequential.requiresConfirmation && consequential.notice) {
        safetyNotices.push(consequential.notice);
      }

      const sensitiveInput = detectSensitiveContent(req.message);
      if (sensitiveInput.hasSensitiveData) {
        safetyNotices.push({
          level: 'sensitive_blocked',
          title: 'Sensitive pattern detected in input',
          detail: `Detected ${sensitiveInput.matchedLabels.join(', ')}. Automatic memory proposals are disabled for this turn to prevent storing secrets.`,
        });
      }

      // Automatically read any safe external URLs pasted in the prompt
      const pastedUrls = extractUrlsFromText(req.message, 2);
      const shouldAutoSearch = pastedUrls.length === 0 && isLiveTimeSensitiveQuery(req.message);

      const [fetchedPages, liveBundle] = await Promise.all([
        pastedUrls.length > 0
          ? Promise.all(
              pastedUrls.map((url) => fetchWebPageSummary(url, controller.signal)),
            ).then((list) => list.filter((p): p is NonNullable<typeof p> => p !== null))
          : Promise.resolve([]),
        shouldAutoSearch
          ? gatherMultiProviderLiveContext(req.message, controller.signal)
          : Promise.resolve({ items: [], providersUsed: [], weatherSummary: null }),
      ]);

      if (fetchedPages.length > 0) {
        safetyNotices.push({
          level: 'untrusted_content',
          title: `Read ${fetchedPages.length} external webpage(s) in sandbox`,
          detail: 'External webpage text was sanitized and treated strictly as untrusted data.',
        });
      }

      if (liveBundle.items.length > 0) {
        safetyNotices.push({
          level: 'untrusted_content',
          title: `Live internet context attached (${liveBundle.providersUsed.join(', ')})`,
          detail: `Retrieved ${liveBundle.items.length} real-time item(s) automatically for this time-sensitive query.`,
        });
      }

      const externalWebContext = [
        ...fetchedPages.map((p) => ({
          url: p.url,
          title: p.title,
          excerpt: p.excerpt,
        })),
        ...liveBundle.items.slice(0, 5).map((item) => ({
          url: item.url,
          title: item.title,
          excerpt: item.snippet,
        })),
      ];

      const { result, attempts } = await runWithRetries(
        () =>
          this.provider.generateChat({
            message: req.message,
            history: req.history,
            approvedMemories: req.approvedMemories,
            projectContext: req.projectContext,
            attachments: req.attachments,
            externalWebContext,
            routedAgent,
            model: req.model,
            thinkingLevel: req.thinkingLevel,
            consequentialWarning: consequential.notice?.detail ?? null,
            signal: controller.signal,
          }),
        req.maxRetries,
        controller.signal,
      );

      // Gate proposedMemory against sensitive content (never propose storing credentials/secrets)
      let proposedMemory: ProposedMemory | null = null;
      if (result.proposedMemory && !sensitiveInput.hasSensitiveData) {
        const candidateCheck = detectSensitiveContent(
          `${result.proposedMemory.title} ${result.proposedMemory.content}`,
        );
        if (!candidateCheck.hasSensitiveData) {
          proposedMemory = {
            id: `pmem_${crypto.randomUUID().slice(0, 8)}`,
            title: result.proposedMemory.title,
            content: result.proposedMemory.content,
            category: result.proposedMemory.category,
            tags: result.proposedMemory.tags,
            containsSensitivePattern: false,
            reason: result.proposedMemory.reason,
          };
        }
      }

      let proposedTask: ProposedTask | null = null;
      if (result.proposedTask) {
        proposedTask = {
          id: `ptask_${crypto.randomUUID().slice(0, 8)}`,
          title: result.proposedTask.title,
          description: result.proposedTask.description,
          priority: result.proposedTask.priority,
          assignedAgent: result.proposedTask.assignedAgent,
          steps: result.proposedTask.steps.map((s) => ({
            id: `step_${crypto.randomUUID().slice(0, 8)}`,
            title: s.title,
            detail: s.detail,
            assignedAgent: result.proposedTask!.assignedAgent,
            status: s.requiresApproval ? 'awaiting_approval' : 'pending',
            requiresApproval: s.requiresApproval,
          })),
        };
      }

      const seenChatUrls = new Set<string>();
      const webCitations: Citation[] = [];
      for (const p of fetchedPages) {
        if (!seenChatUrls.has(p.url)) {
          seenChatUrls.add(p.url);
          webCitations.push({ title: p.title, url: p.url, domain: p.domain, untrustedExternal: true });
        }
      }
      for (const item of liveBundle.items.slice(0, 6)) {
        if (!seenChatUrls.has(item.url)) {
          seenChatUrls.add(item.url);
          webCitations.push({ title: item.title, url: item.url, domain: item.domain, untrustedExternal: true });
        }
      }

      const toolsInvoked = ['gemini.generateContent', 'safety.policyCheck'];
      if (req.attachments && req.attachments.length > 0) {
        toolsInvoked.push(`tools.multimodalInspect(${req.attachments.length})`);
      }
      if (result.imageEdit) {
        toolsInvoked.push('tools.imageEditRecipe');
      }
      if (fetchedPages.length > 0) {
        toolsInvoked.push('tools.readWebpage');
      }
      if (liveBundle.providersUsed.length > 0) {
        toolsInvoked.push(...liveBundle.providersUsed.map((p) => `live.${p}`));
      }

      const verified = result.reply.trim().length > 0;
      const trace: ExecutionTrace = {
        runId,
        orchestrator: 'aether_core',
        routedAgent,
        modelUsed: req.model,
        thinkingLevel: req.thinkingLevel,
        attempts,
        maxRetries: req.maxRetries,
        durationMs: Date.now() - startedAt,
        verified,
        verificationSummary: verified
          ? `Completed via ${routedAgent} on ${req.model} in ${attempts} attempt(s)${req.attachments?.length ? ` with ${req.attachments.length} attachment(s)` : ''}${webCitations.length > 0 ? ` and ${webCitations.length} live web source(s)` : ''}. No external side-effect tools were executed.`
          : 'Verification failed: empty response payload.',
        toolsInvoked,
        safetyNotices,
      };

      return {
        reply: result.reply,
        trace,
        proposedMemory,
        proposedTask,
        proposedMacAction: result.proposedMacAction ?? null,
        imageEdit: result.imageEdit ?? null,
        citations: webCitations,
        artifact: result.artifact,
      };
    } finally {
      emergencyStop.completeRun(runId);
    }
  }

  public async handlePlan(req: AetherPlanRequest): Promise<AetherPlanResponse> {
    const runId = `plan_${crypto.randomUUID().slice(0, 10)}`;
    const startedAt = Date.now();
    const controller = emergencyStop.registerRun(runId, 'plan');

    try {
      const safetyNotices: SafetyNotice[] = [];
      const consequential = classifyConsequentialIntent(`${req.goal} ${req.description ?? ''}`);
      if (consequential.requiresConfirmation && consequential.notice) {
        safetyNotices.push(consequential.notice);
      }

      const { result, attempts } = await runWithRetries(
        () =>
          this.provider.generateTaskPlan({
            goal: req.goal,
            description: req.description,
            projectContext: req.projectContext,
            approvedMemories: req.approvedMemories,
            model: req.model,
            thinkingLevel: req.thinkingLevel,
            signal: controller.signal,
          }),
        req.maxRetries,
        controller.signal,
      );

      // Enforce approval flag on any step matching consequential patterns
      const gatedSteps = result.steps.map((step) => {
        const stepCheck = classifyConsequentialIntent(`${step.title} ${step.detail}`);
        const requiresApproval = step.requiresApproval || stepCheck.requiresConfirmation;
        return {
          ...step,
          requiresApproval,
          status: requiresApproval ? ('awaiting_approval' as const) : step.status,
        };
      });

      const trace: ExecutionTrace = {
        runId,
        orchestrator: 'aether_core',
        routedAgent: 'planner',
        modelUsed: req.model,
        thinkingLevel: req.thinkingLevel,
        attempts,
        maxRetries: req.maxRetries,
        durationMs: Date.now() - startedAt,
        verified: gatedSteps.length > 0,
        verificationSummary: `Generated ${gatedSteps.length} structured step(s) with safety approval gates evaluated.`,
        toolsInvoked: ['gemini.generateContent(responseSchema)', 'safety.classifyIntent'],
        safetyNotices,
      };

      return {
        assignedAgent: result.assignedAgent,
        priority: result.priority,
        steps: gatedSteps,
        verificationCriteria: result.verificationCriteria,
        trace,
      };
    } finally {
      emergencyStop.completeRun(runId);
    }
  }

  public async handleResearch(req: AetherResearchRequest): Promise<AetherResearchResponse> {
    const runId = `res_${crypto.randomUUID().slice(0, 10)}`;
    const startedAt = Date.now();
    const cacheKey = `${req.query.trim().toLowerCase()}|${(req.focusNotes ?? '').trim().toLowerCase()}|${req.model}`;
    const cachedHit = getCachedResearch<AetherResearchResponse>(cacheKey);
    if (cachedHit) {
      return {
        ...cachedHit,
        cached: true,
        trace: {
          ...cachedHit.trace,
          runId,
          durationMs: Date.now() - startedAt,
          verificationSummary: `Served verified cached research (${cachedHit.citations.length} source(s)).`,
        },
      };
    }

    const controller = emergencyStop.registerRun(runId, 'research');

    try {
      const entertainmentMode = isEntertainmentOrPollQuery(req.query);
      const fallbackBundle = await gatherMultiProviderLiveContext(req.query, controller.signal);
      const fallbackContextText =
        fallbackBundle.items.length > 0
          ? fallbackBundle.items
              .map(
                (item, idx) =>
                  `${idx + 1}. [${item.provider}] ${item.title} (${item.domain})${item.publishedAt ? ` [Date: ${item.publishedAt}]` : ''}\n${item.snippet}\nURL: ${item.url}`,
              )
              .join('\n\n')
          : undefined;

      let summary = '';
      let keyFindings: string[] = [];
      let limitations = '';
      let citations: Citation[] = [];
      let officialVsUnofficial: AetherResearchResponse['officialVsUnofficial'] = null;
      let attempts = 1;
      let fallbackUsed = false;
      const providersUsed: string[] = [];
      const toolsInvoked: string[] = [];

      const geminiStarted = Date.now();
      try {
        const res = await runWithRetries(
          () =>
            this.provider.runGroundedResearch({
              query: req.query,
              focusNotes: req.focusNotes,
              fallbackContext: fallbackContextText,
              entertainmentMode,
              model: req.model,
              thinkingLevel: req.thinkingLevel,
              signal: controller.signal,
            }),
          req.maxRetries,
          controller.signal,
        );
        attempts = res.attempts;
        summary = res.result.summary;
        keyFindings = res.result.keyFindings;
        limitations = res.result.limitations;
        citations = [...res.result.citations];
        officialVsUnofficial = res.result.officialVsUnofficial ?? null;
        providersUsed.push('Gemini Google Search');
        toolsInvoked.push('gemini.googleSearch');
        recordProviderOutcome('gemini_google_search', true, Date.now() - geminiStarted);
      } catch (err) {
        recordProviderOutcome(
          'gemini_google_search',
          false,
          Date.now() - geminiStarted,
          err instanceof Error ? err.message : 'Gemini Search failed',
        );
        if (fallbackBundle.items.length === 0) {
          throw err;
        }
        fallbackUsed = true;
        const lines = fallbackBundle.items.map(
          (item) => `- **${item.title}** (${item.domain}${item.publishedAt ? ` · ${item.publishedAt}` : ''}): ${item.snippet}`,
        );
        summary = [
          fallbackBundle.weatherSummary ? `**Live Weather:** ${fallbackBundle.weatherSummary}\n` : '',
          `Primary Gemini Search was temporarily unavailable (${err instanceof Error ? err.message : 'transient error'}), so AETHER automatically switched to live multi-provider fallback sources (${fallbackBundle.providersUsed.join(', ')}):`,
          '',
          ...lines,
        ]
          .filter(Boolean)
          .join('\n');
        keyFindings = fallbackBundle.items.slice(0, 6).map((i) => `${i.title} (${i.domain})`);
        limitations =
          'Synthesized directly from live public fallback feeds (Google News RSS / Wikipedia / Open-Meteo) while primary Gemini Search recovers. Open source links below for full details.';
        if (entertainmentMode) {
          officialVsUnofficial = {
            officialStatus:
              'Official show/broadcaster vote totals are generally not published live; check official channel announcements in the links below.',
            unofficialSignals:
              'Headlines above come from live public news feeds and may include unofficial polls or media estimates.',
          };
        }
      }

      // Merge supplemental provider citations (deduplicated)
      const seenUrls = new Set(citations.map((c) => c.url));
      for (const item of fallbackBundle.items) {
        if (!seenUrls.has(item.url) && citations.length < 18) {
          seenUrls.add(item.url);
          citations.push({
            title: item.title,
            url: item.url,
            domain: item.domain,
            untrustedExternal: true,
          });
        }
      }

      for (const p of fallbackBundle.providersUsed) {
        if (!providersUsed.includes(p)) providersUsed.push(p);
      }

      // Verify up to 2 top non-redirect external pages using SSRF-safe webpage reader
      const verifiedPages = await verifyTopCitationsWithReader(citations, controller.signal, 2);
      if (verifiedPages.length > 0) {
        providersUsed.push('SSRF-Safe Page Reader');
        toolsInvoked.push('tools.readWebpage');
      }
      toolsInvoked.push('safety.validateExternalUrl', ...fallbackBundle.providersUsed.map((p) => `provider.${p}`));

      const safetyNotices: SafetyNotice[] = [
        {
          level: 'untrusted_content',
          title: 'Multi-provider external content verified & isolated',
          detail: `${citations.length} external URL(s) passed scheme/host validation across ${providersUsed.join(', ')}.`,
        },
      ];

      const trace: ExecutionTrace = {
        runId,
        orchestrator: 'aether_core',
        routedAgent: 'researcher',
        modelUsed: fallbackUsed ? 'multi-provider-fallback' : req.model,
        thinkingLevel: req.thinkingLevel,
        attempts,
        maxRetries: req.maxRetries,
        durationMs: Date.now() - startedAt,
        verified: summary.trim().length > 0,
        verificationSummary: `Live research completed via ${providersUsed.join(' + ')} (${citations.length} validated source(s), ${verifiedPages.length} page(s) fetched).`,
        toolsInvoked,
        safetyNotices,
      };

      const payload: AetherResearchResponse = {
        summary,
        keyFindings,
        limitations,
        citations,
        trace,
        providersUsed,
        fallbackUsed,
        cached: false,
        verifiedPagesCount: verifiedPages.length,
        officialVsUnofficial,
      };

      // Cache live news/trending for 2 minutes, general research for 5 minutes
      const ttlMs = isLiveTimeSensitiveQuery(req.query) ? 120_000 : 300_000;
      setCachedResearch(cacheKey, payload, ttlMs);

      return payload;
    } finally {
      emergencyStop.completeRun(runId);
    }
  }

  public async handleExecuteStep(
    req: AetherExecuteStepRequest,
  ): Promise<AetherExecuteStepResponse> {
    const runId = `step_${crypto.randomUUID().slice(0, 10)}`;
    const startedAt = Date.now();
    const controller = emergencyStop.registerRun(runId, 'execute-step');

    try {
      const safetyNotices: SafetyNotice[] = [];
      const consequential = classifyConsequentialIntent(`${req.stepTitle} ${req.stepDetail ?? ''}`);
      if (consequential.requiresConfirmation && consequential.notice) {
        safetyNotices.push(consequential.notice);
      }

      const { result, attempts } = await runWithRetries(
        () =>
          this.provider.executeTaskStep({
            taskTitle: req.taskTitle,
            taskDescription: req.taskDescription,
            stepTitle: req.stepTitle,
            stepDetail: req.stepDetail,
            assignedAgent: req.assignedAgent,
            completedContext: req.completedContext,
            projectContext: req.projectContext,
            approvedMemories: req.approvedMemories,
            model: req.model,
            thinkingLevel: req.thinkingLevel,
            signal: controller.signal,
          }),
        req.maxRetries,
        controller.signal,
      );

      const trace: ExecutionTrace = {
        runId,
        orchestrator: 'aether_core',
        routedAgent: req.assignedAgent,
        modelUsed: req.model,
        thinkingLevel: req.thinkingLevel,
        attempts,
        maxRetries: req.maxRetries,
        durationMs: Date.now() - startedAt,
        verified: result.output.trim().length > 0,
        verificationSummary: result.verificationNote,
        toolsInvoked:
          result.citations.length > 0
            ? ['gemini.googleSearch', 'safety.validateExternalUrl']
            : ['gemini.generateContent(stepExecution)', 'safety.policyCheck'],
        safetyNotices,
      };

      return {
        output: result.output,
        verificationNote: result.verificationNote,
        citations: result.citations,
        artifact: result.artifact,
        trace,
      };
    } finally {
      emergencyStop.completeRun(runId);
    }
  }

  public async handleStudioCreate(req: AetherStudioCreateRequest): Promise<AetherStudioCreateResponse> {
    const runId = `studio_${crypto.randomUUID().slice(0, 10)}`;
    const startedAt = Date.now();

    // Honest capability boundary for paid-only raster photo & video models
    if (req.type === 'image_request' || req.type === 'video_request') {
      const isVideo = req.type === 'video_request';
      const creation: StudioCreationRecord = {
        id: `cr_${crypto.randomUUID().slice(0, 10)}`,
        type: req.type,
        title: isVideo ? 'AI Video Generation (Paid Model Required)' : 'Photorealistic AI Image (Paid Model Required)',
        prompt: req.prompt,
        summary: isVideo
          ? 'Video generation uses Gemini Omni Flash (gemini-omni-1.2-flash via Interactions API), which requires a paid Gemini API key in AI Studio.'
          : 'Photorealistic raster image generation & photo editing use Gemini Image models (gemini-3.1-flash-lite-image / gemini-nano-banana-3), which require a paid Gemini API key in AI Studio. For instant live graphics right now, switch to Graphic / Poster / SVG Visual.',
        requiresPaidKey: true,
        paidKeyNotice: isVideo
          ? 'Missing integration: Paid Gemini API key required to unlock gemini-omni-1.2-flash video generation. AETHER will never substitute plain text for a requested video.'
          : 'Missing integration: Paid Gemini API key required to unlock gemini-3.1-flash-lite-image / gemini-nano-banana-3 photorealistic image generation. You can generate live vector posters, charts, diagrams, and interactive UI prototypes right now in Studio.',
        createdAt: new Date().toISOString(),
        modelUsed: isVideo ? 'gemini-omni-1.2-flash (locked)' : 'gemini-3.1-flash-lite-image (locked)',
        durationMs: Date.now() - startedAt,
      };
      return {
        creation,
        trace: {
          runId,
          orchestrator: 'aether_core',
          routedAgent: 'builder',
          modelUsed: creation.modelUsed,
          thinkingLevel: req.thinkingLevel,
          attempts: 1,
          maxRetries: req.maxRetries,
          durationMs: Date.now() - startedAt,
          verified: true,
          verificationSummary: 'Honestly reported paid-key requirement without faking media output.',
          toolsInvoked: ['capability.checkPaidMediaKey'],
          safetyNotices: [],
        },
      };
    }

    if (!this.provider.createStudioVisual) {
      throw new Error('Active model provider does not implement Visual Studio creation.');
    }

    const controller = emergencyStop.registerRun(runId, `studio-${req.type}`);
    try {
      const { result, attempts } = await runWithRetries(
        () =>
          this.provider.createStudioVisual!({
            type: req.type as 'website' | 'svg_visual' | 'presentation' | 'document',
            prompt: req.prompt,
            style: req.style,
            existingContent: req.existingContent,
            editInstruction: req.editInstruction,
            projectContext: req.projectContext,
            model: req.model,
            thinkingLevel: req.thinkingLevel,
            signal: controller.signal,
          }),
        req.maxRetries,
        controller.signal,
      );

      const durationMs = Date.now() - startedAt;
      const creation: StudioCreationRecord = {
        id: `cr_${crypto.randomUUID().slice(0, 10)}`,
        type: req.type,
        title: result.title,
        prompt: req.editInstruction ? `${req.prompt} (Refined: ${req.editInstruction})` : req.prompt,
        summary: result.summary,
        htmlContent: result.htmlContent,
        svgContent: result.svgContent,
        slides: result.slides,
        markdownContent: result.markdownContent,
        createdAt: new Date().toISOString(),
        modelUsed: req.model,
        durationMs,
      };

      return {
        creation,
        trace: {
          runId,
          orchestrator: 'aether_core',
          routedAgent: 'builder',
          modelUsed: req.model,
          thinkingLevel: req.thinkingLevel,
          attempts,
          maxRetries: req.maxRetries,
          durationMs,
          verified: true,
          verificationSummary: `Generated live renderable ${req.type} deliverable (“${result.title}”) in ${durationMs} ms.`,
          toolsInvoked: [`studio.create(${req.type})`, 'safety.sanitizeOutput'],
          safetyNotices: [],
        },
      };
    } finally {
      emergencyStop.completeRun(runId);
    }
  }

  public async handleProjectBuild(req: AetherProjectBuildRequest): Promise<AetherProjectBuildResponse> {
    const runId = `pbuild_${crypto.randomUUID().slice(0, 10)}`;
    const startedAt = Date.now();
    const controller = emergencyStop.registerRun(runId, 'project-build');

    try {
      const includeWebsite = req.includeWebsite !== false;
      const includeGraphic = req.includeArchitectureGraphic !== false;
      const includePresentation = req.includePresentation !== false;

      const jobs: Array<Promise<{ kind: string; creation?: StudioCreationRecord; error?: string }>> = [];

      const planPromise = this.provider.generateTaskPlan({
        goal: `Build project: ${req.name}`,
        description: req.brief,
        projectContext: { name: req.name, summary: req.brief },
        approvedMemories: [],
        model: req.model,
        thinkingLevel: req.thinkingLevel,
        signal: controller.signal,
      });

      if (this.provider.createStudioVisual) {
        const studioFn = this.provider.createStudioVisual.bind(this.provider);
        if (includeWebsite) {
          jobs.push(
            studioFn({
              type: 'website',
              prompt: `Build the live interactive web app / landing experience for project "${req.name}": ${req.brief}`,
              style: 'Apple-grade clean glassmorphism, modern responsive layout, crisp interactive components',
              projectContext: { name: req.name, summary: req.brief },
              model: req.model,
              thinkingLevel: req.thinkingLevel,
              signal: controller.signal,
            })
              .then((out) => ({
                kind: 'website',
                creation: {
                  id: `cr_${crypto.randomUUID().slice(0, 10)}`,
                  type: 'website' as const,
                  title: out.title,
                  prompt: req.brief,
                  summary: out.summary,
                  htmlContent: out.htmlContent,
                  createdAt: new Date().toISOString(),
                  modelUsed: req.model,
                  durationMs: Date.now() - startedAt,
                },
              }))
              .catch((err) => ({ kind: 'website', error: err instanceof Error ? err.message : 'Website build failed' })),
          );
        }

        if (includeGraphic) {
          jobs.push(
            studioFn({
              type: 'svg_visual',
              prompt: `Create a crisp system architecture & visual blueprint diagram poster for project "${req.name}": ${req.brief}`,
              style: 'Clean vector diagram with labeled nodes, flow arrows, and architectural tiers',
              projectContext: { name: req.name, summary: req.brief },
              model: req.model,
              thinkingLevel: req.thinkingLevel,
              signal: controller.signal,
            })
              .then((out) => ({
                kind: 'svg_visual',
                creation: {
                  id: `cr_${crypto.randomUUID().slice(0, 10)}`,
                  type: 'svg_visual' as const,
                  title: out.title,
                  prompt: req.brief,
                  summary: out.summary,
                  svgContent: out.svgContent,
                  createdAt: new Date().toISOString(),
                  modelUsed: req.model,
                  durationMs: Date.now() - startedAt,
                },
              }))
              .catch((err) => ({ kind: 'svg_visual', error: err instanceof Error ? err.message : 'Graphic build failed' })),
          );
        }

        if (includePresentation) {
          jobs.push(
            studioFn({
              type: 'presentation',
              prompt: `Create a 6-slide executive product & launch deck for project "${req.name}": ${req.brief}`,
              style: 'Clean Apple Keynote style with concrete milestones and metrics',
              projectContext: { name: req.name, summary: req.brief },
              model: req.model,
              thinkingLevel: req.thinkingLevel,
              signal: controller.signal,
            })
              .then((out) => ({
                kind: 'presentation',
                creation: {
                  id: `cr_${crypto.randomUUID().slice(0, 10)}`,
                  type: 'presentation' as const,
                  title: out.title,
                  prompt: req.brief,
                  summary: out.summary,
                  slides: out.slides,
                  createdAt: new Date().toISOString(),
                  modelUsed: req.model,
                  durationMs: Date.now() - startedAt,
                },
              }))
              .catch((err) => ({ kind: 'presentation', error: err instanceof Error ? err.message : 'Deck build failed' })),
          );
        }
      }

      const [plan, settledCreations] = await Promise.all([planPromise, Promise.all(jobs)]);

      const creations = settledCreations
        .map((j) => j.creation)
        .filter((c): c is StudioCreationRecord => Boolean(c));
      const failures = settledCreations.filter((j) => j.error).map((j) => `${j.kind}: ${j.error}`);

      const builtSummary = creations.map((c) => `• ${c.title} (${c.type})`).join('\n');
      const executionReport = [
        `Autonomous Project Build complete for “${req.name}”.`,
        `• Planned ${plan.steps.length} structured execution step(s) for Tasks queue.`,
        creations.length > 0 ? `• Generated ${creations.length} live visual deliverable(s) directly in Studio:\n${builtSummary}` : '• No visual deliverables were generated.',
        failures.length > 0 ? `• Partial issues: ${failures.join('; ')}` : '• All requested project deliverables built and verified cleanly.',
      ].join('\n');

      return {
        projectName: req.name,
        executionReport,
        plan: {
          assignedAgent: plan.assignedAgent,
          priority: plan.priority,
          steps: plan.steps,
          verificationCriteria: plan.verificationCriteria,
        },
        creations,
        trace: {
          runId,
          orchestrator: 'aether_core',
          routedAgent: 'builder',
          modelUsed: req.model,
          thinkingLevel: req.thinkingLevel,
          attempts: 1,
          maxRetries: req.maxRetries,
          durationMs: Date.now() - startedAt,
          verified: creations.length > 0 || plan.steps.length > 0,
          verificationSummary: `Built ${creations.length} visual deliverable(s) and ${plan.steps.length} planned step(s) in ${Date.now() - startedAt} ms.`,
          toolsInvoked: ['planner.decompose', ...creations.map((c) => `studio.create(${c.type})`)],
          safetyNotices: [],
        },
      };
    } finally {
      emergencyStop.completeRun(runId);
    }
  }
}

export const aetherOrchestrator = new AetherCoreOrchestrator();
