import { describe, expect, it, beforeEach } from 'vitest';
import { AetherCoreOrchestrator, routeIntentToAgent } from '../server/agents/orchestrator.ts';
import { AETHER_LIVE_TOOLS } from '../server/live/liveVoiceBridge.ts';
import {
  getMacBridgeAgentScript,
  macBridgeManager,
  normalizeMacAppName,
  validateMacUrl,
} from '../server/mac/macBridgeManager.ts';
import type { ModelProvider } from '../server/providers/modelProvider.ts';
import { emergencyStop } from '../server/safety/emergencyStop.ts';
import {
  classifyConsequentialIntent,
  detectSensitiveContent,
  validateExternalUrl,
} from '../server/safety/policy.ts';
import {
  extractWeatherCity,
  isEntertainmentOrPollQuery,
  isLiveTimeSensitiveQuery,
} from '../server/tools/universalSearch.ts';
import { extractUrlsFromText } from '../server/tools/webReader.ts';
import { extractYouTubeVideoId } from '../server/tools/videoDiscovery.ts';
import {
  getArtifactFilename,
  parseMessageContent,
  serializeMessageWithArtifact,
  stripEmbeddedArtifactForHistory,
} from '../src/lib/chatArtifacts.ts';
import { downsampleTo16kHzInt16 } from '../src/lib/liveVoiceClient.ts';
import { FIELD_LIMITS } from '../src/types/aether.ts';

function createStubProvider(overrides?: Partial<ModelProvider>): ModelProvider {
  return {
    id: 'test-stub',
    isConfigured: () => true,
    async generateChat() {
      return {
        reply: 'Verified test reply.',
        proposedMemory: {
          title: 'Work preference',
          content: 'Prefers concise architecture reviews.',
          category: 'preference',
          tags: ['style'],
          reason: 'Explicitly stated preference.',
        },
        proposedTask: null,
        artifact: null,
      };
    },
    async generateTaskPlan() {
      return {
        assignedAgent: 'planner',
        priority: 'high',
        verificationCriteria: 'All steps verified.',
        steps: [
          {
            id: 's1',
            title: 'Draft announcement email',
            detail: 'Send an email to all customers',
            assignedAgent: 'planner',
            status: 'pending',
            requiresApproval: false,
          },
        ],
      };
    },
    async runGroundedResearch() {
      return {
        summary: 'Grounded summary.',
        keyFindings: ['Finding 1'],
        limitations: 'Verify primary sources.',
        citations: [
          {
            title: 'Example Docs',
            url: 'https://example.com/docs',
            domain: 'example.com',
            untrustedExternal: true,
          },
        ],
      };
    },
    async executeTaskStep() {
      return {
        output: 'Completed autonomous step deliverable with concrete action items.',
        verificationNote: 'Verified by test stub.',
        citations: [],
        artifact: null,
      };
    },
    async createStudioVisual(input) {
      if (input.type === 'website') {
        return {
          title: 'Test Landing Page',
          summary: 'Rendered HTML prototype.',
          htmlContent: '<!DOCTYPE html><html><body><h1>Hello AETHER</h1></body></html>',
        };
      }
      return {
        title: 'Test Visual',
        summary: 'Vector graphic.',
        svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"><rect width="1200" height="800"/></svg>',
      };
    },
    ...overrides,
  };
}

describe('AETHER Safety Policy', () => {
  it('flags consequential external actions for explicit confirmation', () => {
    const email = classifyConsequentialIntent('Please send an email to the board.');
    expect(email.requiresConfirmation).toBe(true);
    expect(email.categories).toContain('External communication');

    const deletion = classifyConsequentialIntent('Delete all records from the database.');
    expect(deletion.requiresConfirmation).toBe(true);
    expect(deletion.categories).toContain('Destructive data deletion');

    const benign = classifyConsequentialIntent('Summarize the architecture notes.');
    expect(benign.requiresConfirmation).toBe(false);
  });

  it('detects sensitive secrets and credentials to prevent memory leakage', () => {
    const apiKey = detectSensitiveContent('My key is AIzaSyDummyKeyValue123456789012345');
    expect(apiKey.hasSensitiveData).toBe(true);

    const password = detectSensitiveContent('password: supersecretvalue123');
    expect(password.hasSensitiveData).toBe(true);

    const clean = detectSensitiveContent('Prefer TypeScript strict mode.');
    expect(clean.hasSensitiveData).toBe(false);
  });

  it('blocks unsafe URL schemes and private/loopback SSRF hosts', () => {
    expect(validateExternalUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateExternalUrl('http://127.0.0.1:8080/admin').valid).toBe(false);
    expect(validateExternalUrl('http://169.254.169.254/latest/meta-data').valid).toBe(false);
    expect(validateExternalUrl('https://localhost/internal').valid).toBe(false);

    const ok = validateExternalUrl('https://developer.mozilla.org/en-US/');
    expect(ok.valid).toBe(true);
    expect(ok.domain).toBe('developer.mozilla.org');
  });
});

describe('AETHER Emergency Stop & Orchestrator Contracts', () => {
  beforeEach(() => {
    emergencyStop.resume();
  });

  it('aborts active runs immediately and blocks new runs while halted', () => {
    const controller = emergencyStop.registerRun('run_1', 'test');
    expect(controller.signal.aborted).toBe(false);

    const haltResult = emergencyStop.triggerHalt('Manual test halt');
    expect(haltResult.haltedRuns).toBe(1);
    expect(controller.signal.aborted).toBe(true);
    expect(emergencyStop.isHalted()).toBe(true);

    expect(() => emergencyStop.registerRun('run_2', 'blocked')).toThrow(/Emergency Stop/);

    emergencyStop.resume();
    expect(emergencyStop.isHalted()).toBe(false);
  });

  it('routes user intents to appropriate specialist agents', () => {
    expect(routeIntentToAgent('Break down a 3-step roadmap for launch')).toBe('planner');
    expect(routeIntentToAgent('Write a TypeScript API endpoint schema')).toBe('builder');
    expect(routeIntentToAgent('Research the latest benchmark citations')).toBe('researcher');
    expect(routeIntentToAgent('Remember my preference for morning briefings')).toBe('memory_agent');
  });

  it('suppresses automatic memory proposals when input contains sensitive patterns', async () => {
    const orchestrator = new AetherCoreOrchestrator(createStubProvider());
    const result = await orchestrator.handleChat({
      message: 'Remember my password: verysecretpassword123',
      history: [],
      approvedMemories: [],
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'LOW',
      maxRetries: 1,
      requireApprovalForConsequential: true,
    });

    expect(result.proposedMemory).toBeNull();
    expect(result.trace.safetyNotices.some((n) => n.level === 'sensitive_blocked')).toBe(true);
  });

  it('enforces requiresApproval on consequential planned steps even if model omitted it', async () => {
    const orchestrator = new AetherCoreOrchestrator(createStubProvider());
    const plan = await orchestrator.handlePlan({
      goal: 'Roll out customer communication',
      approvedMemories: [],
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'LOW',
      maxRetries: 1,
    });

    expect(plan.steps[0]?.requiresApproval).toBe(true);
    expect(plan.steps[0]?.status).toBe('awaiting_approval');
  });
  it('executes an approved task step autonomously via orchestrator', async () => {
    const orchestrator = new AetherCoreOrchestrator(createStubProvider());
    const result = await orchestrator.handleExecuteStep({
      taskTitle: 'Launch Developer Portal',
      stepTitle: 'Draft API checklist',
      stepDetail: 'List rate limits and auth checks.',
      assignedAgent: 'builder',
      completedContext: [],
      approvedMemories: [],
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'MEDIUM',
      maxRetries: 1,
    });

    expect(result.output).toContain('deliverable');
    expect(result.trace.verified).toBe(true);
    expect(result.trace.routedAgent).toBe('builder');
  });

  it('extracts safe external URLs from text while ignoring private/local URLs', () => {
    const urls = extractUrlsFromText(
      'Compare https://example.com/guide and http://127.0.0.1:3000/secret please.',
    );
    expect(urls).toEqual(['https://example.com/guide']);
  });
});

describe('AETHER Gemini Live Voice Tools & Audio Resampling', () => {
  it('exposes the expected workspace and server live-web tool declarations', () => {
    const names = AETHER_LIVE_TOOLS.map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'navigateWorkspace',
        'createTask',
        'createProject',
        'runResearch',
        'searchWeb',
        'readWebpage',
        'createVisual',
        'openMacApp',
        'replyInMacApp',
        'confirmPendingMacReply',
        'lookupMacContact',
        'readLatestMacMessages',
        'searchVideos',
        'openVideoInBrowser',
        'controlVideoPlayback',
        'createReminder',
        'getMacStatus',
        'createMacNote',
        'proposeMemory',
        'sendChatPrompt',
        'openCommandCentre',
      ]),
    );
  });

  it('downsamples 48 kHz Float32 audio into clamped 16 kHz Int16 PCM', () => {
    const samples48k = new Float32Array(480);
    samples48k.fill(0.5);
    const pcm16k = downsampleTo16kHzInt16(samples48k, 48000);
    expect(pcm16k.length).toBe(160);
    expect(pcm16k[0]).toBeGreaterThan(16000);
    expect(pcm16k[0]).toBeLessThan(16500);

    const clipped = downsampleTo16kHzInt16(new Float32Array([2.5, -2.5]), 16000);
    expect(clipped[0]).toBe(32767);
    expect(clipped[1]).toBe(-32768);
  });
});

describe('AETHER 2.0 Visual Studio & Multi-Provider Research Classifiers', () => {
  beforeEach(() => {
    emergencyStop.resume();
  });

  it('generates real HTML output in Studio and honestly gates paid-only image/video models', async () => {
    const orchestrator = new AetherCoreOrchestrator(createStubProvider());

    const site = await orchestrator.handleStudioCreate({
      type: 'website',
      prompt: 'Build a SaaS landing page',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'LOW',
      maxRetries: 1,
    });
    expect(site.creation.htmlContent).toContain('<h1>Hello AETHER</h1>');
    expect(site.creation.requiresPaidKey).toBeUndefined();

    const video = await orchestrator.handleStudioCreate({
      type: 'video_request',
      prompt: 'Create a cinematic intro video',
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'LOW',
      maxRetries: 1,
    });
    expect(video.creation.requiresPaidKey).toBe(true);
    expect(video.creation.paidKeyNotice).toContain('gemini-omni-1.2-flash');
  });

  it('accurately detects entertainment/poll queries, live queries, and weather cities', () => {
    expect(isEntertainmentOrPollQuery('Bigg Boss voting trends today')).toBe(true);
    expect(isEntertainmentOrPollQuery('Explain React useEffect')).toBe(false);
    expect(isLiveTimeSensitiveQuery('Aaj Delhi ka mausam kaisa hai')).toBe(true);
    expect(extractWeatherCity('Current weather in Mumbai today')).toBe('Mumbai');
  });
});

describe('AETHER Chat Artifact Persistence & Parsing', () => {
  it('round-trips reply + artifact cleanly within Firestore MESSAGE_CONTENT_MAX limit', () => {
    const artifact = {
      title: 'Native macOS/iOS AI Agent Blueprint',
      language: 'swift',
      content: 'import AppIntents\nactor AgentOrchestrator { func run() async {} }',
    };
    const serialized = serializeMessageWithArtifact('Drafted your Swift blueprint.', artifact);
    expect(serialized.length).toBeLessThanOrEqual(FIELD_LIMITS.MESSAGE_CONTENT_MAX);

    const parsed = parseMessageContent(serialized);
    expect(parsed.body).toBe('Drafted your Swift blueprint.');
    expect(parsed.artifact).toEqual(artifact);
    expect(getArtifactFilename(artifact)).toBe('native-macos-ios-ai-agent-blueprint.swift');

    const historyText = stripEmbeddedArtifactForHistory(serialized);
    expect(historyText).toContain('Drafted your Swift blueprint.');
    expect(historyText).toContain('Native macOS/iOS AI Agent Blueprint');
    expect(historyText).not.toContain('actor AgentOrchestrator');
  });

  it('bounds oversized artifacts safely to MESSAGE_CONTENT_MAX and handles malformed markers gracefully', () => {
    const huge = 'x'.repeat(25000);
    const serialized = serializeMessageWithArtifact('Summary reply.', {
      title: 'Huge Spec',
      language: 'markdown',
      content: huge,
    });
    expect(serialized.length).toBeLessThanOrEqual(FIELD_LIMITS.MESSAGE_CONTENT_MAX);

    const parsed = parseMessageContent(serialized);
    expect(parsed.body).toBe('Summary reply.');
    expect(parsed.artifact?.title).toBe('Huge Spec');

    const malformed = parseMessageContent('Hello <!--AETHER_ARTIFACT:{not-json}--> body');
    expect(malformed.artifact).toBeNull();
    expect(malformed.body).toContain('Hello');
  });
});

describe('AETHER Mac Companion Bridge Security & Execution', () => {
  it('validates macOS app names and blocks flag/path/command injection payloads', () => {
    expect(normalizeMacAppName('whatsapp')).toBe('WhatsApp');
    expect(normalizeMacAppName('vscode')).toBe('Visual Studio Code');
    expect(() => normalizeMacAppName('-a Terminal; rm -rf /')).toThrow();
    expect(() => normalizeMacAppName('../Evil.app')).toThrow();
    expect(() => normalizeMacAppName('Mail$(whoami)')).toThrow();
  });

  it('validates Mac URLs against an explicit safe scheme allowlist', () => {
    expect(validateMacUrl('whatsapp://send?phone=919999999999&text=hi')).toContain('whatsapp://');
    expect(() => validateMacUrl('file:///etc/passwd')).toThrow();
    expect(() => validateMacUrl('javascript:alert(1)')).toThrow();
  });

  it('authenticates hashed pairing tokens, enforces reply approval gate, and revokes cleanly', async () => {
    const uid = 'test-mac-owner';
    const { bridgeToken } = macBridgeManager.createPairing(uid, 'Test MacBook');
    expect(macBridgeManager.authenticateAgentToken(bridgeToken)).toBe(uid);
    expect(macBridgeManager.authenticateAgentToken('wrong-token')).toBeNull();

    // Non-destructive app launch queues immediately
    const openCmd = macBridgeManager.enqueueCommand(uid, { action: 'open_app', appName: 'WhatsApp' });
    expect(openCmd.status).toBe('queued');

    // External reply requires explicit operator approval by default
    const replyCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'reply_whatsapp',
      recipient: 'Rahul',
      message: 'On my way!',
      autoSend: true,
    });
    expect(replyCmd.status).toBe('awaiting_approval');
    expect(replyCmd.requiresApproval).toBe(true);

    // Approving queues the command for the paired Mac bridge
    const approved = macBridgeManager.approveCommand(uid, replyCmd.id, { message: 'Be there in 5!' });
    expect(approved.status).toBe('queued');
    expect(approved.payload.message).toBe('Be there in 5!');

    // Agent script contains no hardcoded secrets and uses execFile (no shell execution)
    const script = getMacBridgeAgentScript();
    expect(script).toContain('execFile');
    expect(script).toContain('on run argv');
    expect(script).not.toContain(bridgeToken);

    // Revoking immediately invalidates token and clears reconnect token
    expect(macBridgeManager.getReconnectToken(uid).bridgeToken).toBe(bridgeToken);
    macBridgeManager.revokePairing(uid);
    expect(macBridgeManager.authenticateAgentToken(bridgeToken)).toBeNull();
    expect(macBridgeManager.getReconnectToken(uid).bridgeToken).toBeNull();
  });

  it('validates Mac Bridge v2 actions, deduplicates incoming messages, and supports Keychain mode', () => {
    const uid = 'test-mac-v2';
    const { bridgeToken } = macBridgeManager.createPairing(uid, 'MacBook Pro');

    // Contact search, message poll, media control, browser-targeted URL
    const contactCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'search_contacts',
      query: 'Rahul',
    });
    expect(contactCmd.status).toBe('queued');

    const pollCmd = macBridgeManager.enqueueCommand(uid, { action: 'poll_messages' });
    expect(pollCmd.status).toBe('queued');

    const mediaCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'media_control',
      mediaCommand: 'play_pause',
      appName: 'Google Chrome',
    });
    expect(mediaCmd.status).toBe('queued');

    const browserUrlCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'open_url',
      url: 'https://www.youtube.com/watch?v=rfscVS0vtbw',
      appName: 'Google Chrome',
    });
    expect(browserUrlCmd.status).toBe('queued');

    // Reject invalid media command and unsafe URL schemes
    expect(() =>
      macBridgeManager.enqueueCommand(uid, {
        action: 'media_control',
        mediaCommand: 'rm -rf' as unknown as 'play_pause',
      }),
    ).toThrow();
    expect(() =>
      macBridgeManager.enqueueCommand(uid, {
        action: 'open_url',
        url: 'file:///etc/passwd',
        appName: 'Google Chrome',
      }),
    ).toThrow();

    // Incoming message deduplication by fingerprint on heartbeat
    const sampleMsg = {
      id: 'imsg_1',
      fingerprint: 'imsg:101',
      app: 'Messages' as const,
      sender: '+919876543210',
      senderHandle: '+919876543210',
      preview: 'Are we still on for 5pm?',
      timestamp: new Date().toISOString(),
      unread: true,
    };
    macBridgeManager.recordHeartbeat(uid, {
      deviceName: 'MacBook Pro',
      incomingMessages: [sampleMsg, sampleMsg],
    });
    const snap = macBridgeManager.getSnapshot(uid);
    expect(snap.incomingMessages?.length).toBe(1);
    expect(snap.incomingMessages?.[0]?.fingerprint).toBe('imsg:101');

    // Agent script supports macOS Keychain secret resolution
    const script = getMacBridgeAgentScript();
    expect(script).toContain('AETHER_KEYCHAIN_SERVICE');
    expect(script).toContain('find-generic-password');
    expect(script).not.toContain(bridgeToken);

    macBridgeManager.revokePairing(uid);
  });

  it('extracts valid YouTube video IDs and rejects invalid or unsafe URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=rfscVS0vtbw')).toBe('rfscVS0vtbw');
    expect(extractYouTubeVideoId('https://youtu.be/kqtD5dpn9C8?si=abc')).toBe('kqtD5dpn9C8');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/abcdefghijk')).toBe('abcdefghijk');
    expect(extractYouTubeVideoId('https://evil.example.com/watch?v=rfscVS0vtbw')).toBeNull();
    expect(extractYouTubeVideoId('javascript:alert(1)')).toBeNull();
  });

  it('keeps cloud relay status false on local-direct command reports so subsequent app launches never stall', () => {
    const uid = 'test-local-direct-no-flap';
    macBridgeManager.createPairing(uid, 'Local Mac');
    expect(macBridgeManager.isOnline(uid)).toBe(false);

    const cmd = macBridgeManager.enqueueCommand(uid, { action: 'open_app', appName: 'WhatsApp' });
    const updated = macBridgeManager.recordCommandResult(
      uid,
      cmd.id,
      true,
      'Opened WhatsApp on your Mac.',
      undefined,
      { frontmostApp: 'WhatsApp', runningApps: ['WhatsApp', 'Finder'] },
      { isLocalReport: true },
    );

    expect(updated?.status).toBe('completed');
    expect(macBridgeManager.isOnline(uid)).toBe(false);
    expect(macBridgeManager.getSnapshot(uid).frontmostApp).toBe('WhatsApp');
    macBridgeManager.revokePairing(uid);
  });

  it('enforces the 6-step WhatsApp Execution & Verification Protocol (mandatory confirmation even when autoApproveReplies is on, sendId guard, and exact outcome storage)', () => {
    const uid = 'test-whatsapp-protocol';
    macBridgeManager.createPairing(uid, 'MacBook Air');
    macBridgeManager.setAutoApproveReplies(uid, true);

    // Step 1-2 prepare does not send and queues immediately
    const prepCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'whatsapp_prepare',
      recipient: 'Rahul',
      message: "I'll be there in 10 minutes",
    });
    expect(prepCmd.status).toBe('queued');
    expect(prepCmd.payload.autoSend).toBe(false);

    // Step 3-4 whatsapp_send ALWAYS requires explicit confirmation even with autoApproveReplies=true
    const sendCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'whatsapp_send',
      recipient: 'Rahul',
      message: "I'll be there in 10 minutes",
    });
    expect(sendCmd.status).toBe('awaiting_approval');
    expect(sendCmd.requiresApproval).toBe(true);
    expect(sendCmd.payload.sendId).toMatch(/^wa_/);

    // Approve once -> queued; approving again cannot re-queue or duplicate
    const approved = macBridgeManager.approveCommand(uid, sendCmd.id);
    expect(approved.status).toBe('queued');
    const secondApprove = macBridgeManager.approveCommand(uid, sendCmd.id);
    expect(secondApprove.id).toBe(sendCmd.id);

    // Step 5-6 honest report persists exact WhatsAppProtocolReport outcome
    const report = {
      outcome: 'MESSAGE SENT — DELIVERY NOT CONFIRMED' as const,
      recipientRequested: 'Rahul',
      recipientVerified: 'Rahul',
      recipientMatchConfirmed: true,
      messageExact: "I'll be there in 10 minutes",
      inputFieldFound: true,
      inputVerified: true,
      sendTriggered: true,
      outgoingMessageFound: true,
      tickStatus: 'one_tick_sent' as const,
      verificationAvailable: true,
      verificationNote: 'Verified outgoing message with one tick (sent to server).',
      sendId: sendCmd.payload.sendId,
      checkedAt: new Date().toISOString(),
      steps: [],
    };
    const completed = macBridgeManager.recordCommandResult(
      uid,
      sendCmd.id,
      true,
      'MESSAGE SENT — DELIVERY NOT CONFIRMED.',
      undefined,
      undefined,
      { whatsappReport: report, isLocalReport: true },
    );
    expect(completed?.whatsappReport?.outcome).toBe('MESSAGE SENT — DELIVERY NOT CONFIRMED');
    expect(completed?.whatsappReport?.tickStatus).toBe('one_tick_sent');

    // Read-only verify command never sends
    const verifyCmd = macBridgeManager.enqueueCommand(uid, {
      action: 'whatsapp_verify',
      recipient: 'Rahul',
      message: "I'll be there in 10 minutes",
      sendId: sendCmd.payload.sendId,
    });
    expect(verifyCmd.status).toBe('queued');
    expect(verifyCmd.payload.autoSend).toBe(false);

    // Bridge script contains all 5 exact Step 6 outcomes & duplicate-send guard
    const script = getMacBridgeAgentScript();
    expect(script).toContain('MESSAGE TYPED — NOT SENT');
    expect(script).toContain('MESSAGE SENT — DELIVERY NOT CONFIRMED');
    expect(script).toContain('MESSAGE DELIVERED');
    expect(script).toContain('MESSAGE READ');
    expect(script).toContain('MESSAGE FAILED');
    expect(script).toContain('sentWhatsAppIds');

    macBridgeManager.revokePairing(uid);
  });

  it('forwards multimodal image & file attachments and returns structured imageEdit recipes through orchestrator', async () => {
    emergencyStop.resume();
    let receivedAttachmentCount = 0;
    const provider = createStubProvider({
      async generateChat(input) {
        receivedAttachmentCount = input.attachments?.length ?? 0;
        return {
          reply: 'Applied a high-contrast cinematic grade and center crop to your selected photo.',
          proposedMemory: null,
          proposedTask: null,
          artifact: null,
          imageEdit: {
            targetAttachmentIndex: 0,
            summary: 'Cinematic grade + 16:9 crop',
            contrast: 1.25,
            saturate: 1.15,
            vignette: 0.4,
            crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
          },
        };
      },
    });
    const orchestrator = new AetherCoreOrchestrator(provider);
    const result = await orchestrator.handleChat({
      message: 'Make this photo cinematic and crop the edges',
      attachments: [
        {
          id: 'att_img_1',
          name: 'studio-shot.png',
          mimeType: 'image/png',
          size: 4096,
          kind: 'image',
          selected: true,
          dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        },
        {
          id: 'att_txt_1',
          name: 'notes.md',
          mimeType: 'text/markdown',
          size: 256,
          kind: 'text',
          selected: true,
          textContent: '# Brief\nMake it moody.',
        },
      ],
      history: [],
      approvedMemories: [],
      model: 'gemini-4-hydrogen',
      thinkingLevel: 'LOW',
      maxRetries: 1,
      requireApprovalForConsequential: true,
    });

    expect(receivedAttachmentCount).toBe(2);
    expect(result.imageEdit?.summary).toBe('Cinematic grade + 16:9 crop');
    expect(result.imageEdit?.contrast).toBe(1.25);
    expect(result.trace.toolsInvoked).toContain('tools.multimodalInspect(2)');
    expect(result.trace.toolsInvoked).toContain('tools.imageEditRecipe');
  });
});





