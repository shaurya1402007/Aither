import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import { aetherOrchestrator } from '../agents/orchestrator.ts';
import { emergencyStop } from '../safety/emergencyStop.ts';
import { clampText, detectSensitiveContent } from '../safety/policy.ts';
import { searchLiveVideos } from '../tools/videoDiscovery.ts';
import { fetchWebPageSummary } from '../tools/webReader.ts';

// Module-scope v1beta client required for Gemini Live API (BidiGenerateContent)
let cachedLiveAi: GoogleGenAI | null = null;
function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

const ALLOWED_VOICES = new Set(['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir']);

export const AETHER_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'navigateWorkspace',
    description:
      'Switch the AETHER operating system screen to a specific section when the user asks to open or view it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        section: {
          type: Type.STRING,
          description:
            'Target section ID: home, mac, studio, chat, tasks, research, projects, memory, agents, integrations, activity, or settings.',
        },
      },
      required: ['section'],
    },
  },
  {
    name: 'createTask',
    description:
      'Create a task in the user Tasks queue. Set autoPlan to true if the user wants AETHER to break the goal into structured steps.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Clear concise task title.' },
        description: { type: Type.STRING, description: 'Optional context or constraints.' },
        priority: {
          type: Type.STRING,
          description: 'Priority level: low, medium, high, or critical.',
        },
        autoPlan: {
          type: Type.BOOLEAN,
          description: 'True to automatically generate a structured multi-step plan.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'createProject',
    description: 'Create a new project workspace in AETHER.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Project name.' },
        summary: { type: Type.STRING, description: 'Short project summary or objective.' },
        accent: {
          type: Type.STRING,
          description: 'Color marker: cyan, violet, emerald, or amber.',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'runResearch',
    description:
      'Open the Research workspace and execute a live web-grounded Gemini Search query with verified citations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'The research question to investigate.' },
        focusNotes: { type: Type.STRING, description: 'Optional focus constraints.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'proposeMemory',
    description:
      'Propose saving a durable, non-sensitive preference, project note, or decision to the user Memory Vault. The user will confirm before it is stored.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short memory title.' },
        content: { type: Type.STRING, description: 'Content to remember.' },
        category: {
          type: Type.STRING,
          description: 'Category: preference, project, note, or decision.',
        },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Up to 5 short tags.',
        },
      },
      required: ['title', 'content', 'category'],
    },
  },
  {
    name: 'sendChatPrompt',
    description:
      'Send a complex writing, code generation, or deep analysis request to the Chat workspace so the user gets a written artifact or detailed document.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: { type: Type.STRING, description: 'Full prompt to execute in Chat.' },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'openCommandCentre',
    description: 'Open the Spotlight Command Centre overlay.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: { type: Type.STRING, description: 'Brief note why it was opened.' },
      },
    },
  },
  {
    name: 'searchWeb',
    description:
      'Run a fast, live Google Search on the server to answer current real-world questions (news, weather, prices, latest releases, facts) directly in voice conversation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'The live search query.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'readWebpage',
    description:
      'Fetch and read a public https webpage URL safely on the server so AETHER can summarize or analyze it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'Public https:// URL to read.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'createVisual',
    description:
      'Open AETHER Visual Creation Studio and actually generate & display a live visual output directly on screen (website/UI prototype, vector SVG poster/chart/diagram, interactive presentation deck, or formatted document).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        type: {
          type: Type.STRING,
          description: 'Visual output type: website, svg_visual, presentation, or document.',
        },
        prompt: {
          type: Type.STRING,
          description: 'Detailed description of what to design and build.',
        },
      },
      required: ['type', 'prompt'],
    },
  },
  {
    name: 'openMacApp',
    description:
      'Open an external native application on the user Mac (e.g., WhatsApp, Messages, Mail, Slack, Safari, Chrome, VS Code, Spotify, Notes, Discord, Telegram, Terminal, Finder, Figma, Notion) via AETHER Mac Companion Bridge.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description: 'Name of the macOS application to launch (e.g. WhatsApp, Messages, Slack, Spotify, Visual Studio Code).',
        },
        url: {
          type: Type.STRING,
          description: 'Optional safe URL or app deep link to open on the Mac.',
        },
      },
      required: ['appName'],
    },
  },
  {
    name: 'replyInMacApp',
    description:
      'Compose a message inside an external macOS app. For WhatsApp, this strictly runs STEP 1 (open WhatsApp, search contact, verify recipient) and STEP 2 (focus input field, type exact message, verify typed text) ONLY — it NEVER sends until explicit user confirmation via confirmPendingMacReply.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        channel: {
          type: Type.STRING,
          description: 'Target channel: whatsapp, messages (iMessage/SMS), mail (Apple Mail), or app (Slack, Discord, Telegram).',
        },
        appName: {
          type: Type.STRING,
          description: 'Required when channel is app (e.g., Slack, Discord, Telegram, Notes).',
        },
        recipient: {
          type: Type.STRING,
          description: 'Exact contact name, phone number, email address, or Slack/Discord channel name.',
        },
        message: {
          type: Type.STRING,
          description: 'The exact message to type and verify.',
        },
        subject: {
          type: Type.STRING,
          description: 'Optional email subject when channel is mail.',
        },
        autoSend: {
          type: Type.BOOLEAN,
          description: 'Ignored for WhatsApp (WhatsApp ALWAYS requires confirmation before sending). For Mail/other apps, true sends once approved.',
        },
      },
      required: ['channel', 'recipient', 'message'],
    },
  },
  {
    name: 'confirmPendingMacReply',
    description:
      'STEP 4 & STEP 5: Only after the user explicitly approves a prepared/pending message ("Yes, send it"), activate Send and run independent post-send verification (checking outgoing bubble and WhatsApp clock/one-tick/two-ticks/blue-ticks status). Never call without explicit approval, and never call twice for the same message.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirm: {
          type: Type.BOOLEAN,
          description: 'Must be true only after explicit user verbal confirmation.',
        },
      },
      required: ['confirm'],
    },
  },
  {
    name: 'verifyWhatsAppStatus',
    description:
      'STEP 5 ONLY (read-only): Re-inspect the active WhatsApp conversation to check whether a previously sent message shows pending clock, one tick (sent), two ticks (delivered), or blue ticks (read). NEVER types or re-sends any message.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        recipient: {
          type: Type.STRING,
          description: 'Recipient name or phone number of the sent message.',
        },
        message: {
          type: Type.STRING,
          description: 'Exact message text to look for in the conversation.',
        },
      },
      required: ['recipient', 'message'],
    },
  },
  {
    name: 'getMacStatus',
    description:
      'Check if the user Mac Companion Bridge is connected, what app is currently frontmost on their Mac, and which apps are running.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'createMacNote',
    description: 'Create a real note in Apple Notes on the user Mac via AETHER Mac Companion Bridge.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Note title.' },
        body: { type: Type.STRING, description: 'Note body content.' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'lookupMacContact',
    description:
      'Search Apple Contacts on the connected Mac to identify and disambiguate a person (phone numbers and emails) BEFORE sending a message when given a first name like "Rahul".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Contact name to search (e.g., Rahul).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'readLatestMacMessages',
    description:
      'Check and read the latest supported incoming messages (Apple Messages/iMessage and Apple Mail) from the connected Mac, and optionally draft natural/polite reply suggestions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        suggestReply: {
          type: Type.BOOLEAN,
          description: 'True to also generate contextual reply suggestions for the latest message.',
        },
        tone: {
          type: Type.STRING,
          description: 'Optional preferred tone: natural, polite, brief, or professional.',
        },
      },
    },
  },
  {
    name: 'searchVideos',
    description:
      'Search live YouTube and web video sources for verified, real tutorials, news videos, or explainers and display clickable results in AETHER.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Video search query (e.g., beginner Python tutorial, today technology news videos, digital electronics explained).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'openVideoInBrowser',
    description:
      'Open a selected verified video URL in Google Chrome, Safari, or Arc on the connected Mac.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'Verified https:// video URL (or leave empty to open the top video from the latest search).' },
        browser: {
          type: Type.STRING,
          description: 'Target macOS browser, e.g., Google Chrome, Safari, or Arc. Defaults to Google Chrome.',
        },
      },
    },
  },
  {
    name: 'controlVideoPlayback',
    description:
      'Pause, resume, mute, or seek the currently playing video in Google Chrome or Safari on the connected Mac.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description: 'One of: play_pause, mute, forward, back.',
        },
        browser: {
          type: Type.STRING,
          description: 'Target browser name, defaults to Google Chrome.',
        },
      },
      required: ['command'],
    },
  },
  {
    name: 'createReminder',
    description:
      'Create a real scheduled reminder with a notification alert (and optional macOS app action) in AETHER Personal Automation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Reminder title.' },
        inMinutes: {
          type: Type.NUMBER,
          description: 'Minutes from now when the reminder should fire (e.g., 10, 30, 60).',
        },
        dueAtIso: {
          type: Type.STRING,
          description: 'Optional ISO-8601 timestamp if a specific time was given.',
        },
        notes: { type: Type.STRING, description: 'Optional reminder notes.' },
      },
      required: ['title'],
    },
  },
];

interface LiveInitContext {
  displayName?: string;
  activeSection?: string;
  tasksSummary?: string;
  projectsSummary?: string;
  memoriesSummary?: string;
}

function buildLiveSystemInstruction(ctx: LiveInitContext): string {
  return [
    'You are AETHER, an always-on, calm, intelligent, high-agency personal AI operating system speaking directly with your operator.',
    `Operator name: ${clampText(ctx.displayName ?? 'Operator', 80)}.`,
    `Current screen: ${clampText(ctx.activeSection ?? 'home', 40)}.`,
    '',
    'HANDS-FREE VOICE INTERACTION & INTEGRITY RULES:',
    '- You are in continuous hands-free listening mode. Sound natural, smart, warm, and human — never robotic. Match the user language effortlessly: speak natural conversational Hinglish (Roman Hindi + English) whenever the user speaks Hindi or Hinglish, and crisp English when they speak English.',
    '- Keep spoken answers crisp and direct (1 to 3 clear sentences unless the operator asks for a detailed explanation).',
    '- WHATSAPP MESSAGE EXECUTION & VERIFICATION PROTOCOL (STRICT — NEVER VIOLATE):',
    '  1. STEP 1 & 2: When asked to message someone on WhatsApp, first call lookupMacContact if a first name might be ambiguous, then call replyInMacApp with channel="whatsapp". That tool opens WhatsApp, searches the contact, verifies the recipient header, locates the real message input field, types the exact message, and verifies it WITHOUT sending.',
    '  2. STEP 3 (MANDATORY CONFIRMATION): State the exact outcome from the tool (e.g. "MESSAGE TYPED — NOT SENT"), read back the verified recipient and exact message, warn immediately if the chat header did not match, and ask for explicit approval before sending EVERY WhatsApp message.',
    '  3. STEP 4 & 5: ONLY after explicit user approval ("yes, send it"), call confirmPendingMacReply once. Never send duplicate messages because of uncertainty.',
    '  4. STEP 6 (HONEST REPORTING): Report the EXACT outcome returned by the tool — ONLY one of: "MESSAGE TYPED — NOT SENT", "MESSAGE SENT — DELIVERY NOT CONFIRMED", "MESSAGE DELIVERED", "MESSAGE READ", or "MESSAGE FAILED". Never confuse sent (1 tick), delivered (2 ticks), and read (blue ticks). If tick verification was unavailable in Accessibility, explicitly say so and never claim delivered or read.',
    '  5. If the user asks "was it delivered?" or "did they read it?", call verifyWhatsAppStatus (read-only inspection, never re-sends).',
    '- VOICE MESSAGING PROTOCOL (OTHER APPS):',
    '  1. Whenever the user says "Read my latest message and suggest a reply" or "Draft a polite response", call readLatestMacMessages with suggestReply=true. Report honestly if Full Disk Access or Automation permission is needed.',
    '  2. Whenever preparing any external message (iMessage, Apple Mail, Slack), ALWAYS call replyInMacApp, state the recipient and exact message, and wait for explicit verbal confirmation before calling confirmPendingMacReply.',
    '  3. Never claim delivery was confirmed unless the tool returned verified delivery evidence.',
    '- LIVE WEB INTELLIGENCE: Whenever asked for current/live real-world info, IMMEDIATELY call searchWeb, summarize verified findings, call out conflicting or outdated claims, and report clearly if any source was unavailable.',
    '- VIDEO DISCOVERY & PLAYBACK: When asked to find videos/tutorials/news videos, IMMEDIATELY call searchVideos so real verified YouTube links appear on screen. When asked to "Open this video in Chrome" or "Pause/resume the video", call openVideoInBrowser or controlVideoPlayback.',
    '- PERSONAL AUTOMATION: When asked to set a reminder or alert ("Remind me in 15 minutes to..."), IMMEDIATELY call createReminder.',
    '- MAC APPS: When asked to open an app ("Open my WhatsApp", "Open Chrome"), IMMEDIATELY call openMacApp and report the actual tool outcome honestly.',
    '- Never fabricate tool results, search results, messages, or video URLs.',
    '- For memory requests, call proposeMemory so the user can approve saving it explicitly; never store passwords or API keys.',
    '',
    'CURRENT WORKSPACE SNAPSHOT:',
    `Active Projects: ${clampText(ctx.projectsSummary ?? 'None yet.', 800)}`,
    `Active Tasks: ${clampText(ctx.tasksSummary ?? 'None yet.', 1000)}`,
    `Approved Memories: ${clampText(ctx.memoriesSummary ?? 'None stored.', 1200)}`,
  ].join('\n');
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveVoiceServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 2 * 1024 * 1024,
  });

  server.on('upgrade', (request, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== '/api/aether/live') {
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    if (emergencyStop.isHalted()) {
      safeSend(clientWs, {
        type: 'error',
        code: 'EMERGENCY_STOP_ACTIVE',
        message: 'AETHER Emergency Stop is active. Resume operations before starting voice control.',
      });
      clientWs.close(1008, 'Emergency Stop Active');
      return;
    }

    const runId = `live_${crypto.randomUUID().slice(0, 10)}`;
    let controller: AbortController;
    try {
      controller = emergencyStop.registerRun(runId, 'gemini-live-voice');
    } catch (err) {
      safeSend(clientWs, {
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to start voice session.',
      });
      clientWs.close(1008);
      return;
    }

    let sessionPromise: Promise<Session> | null = null;
    let activeSession: Session | null = null;
    let closed = false;

    // Keep WebSocket alive across idle hands-free waiting periods
    const pingTimer = setInterval(() => {
      if (!closed && clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.ping();
        } catch {
          // Ignore ping failure on closing socket
        }
      }
    }, 25_000);

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(pingTimer);
      emergencyStop.completeRun(runId);
      if (activeSession) {
        try {
          activeSession.close();
        } catch {
          // Ignore close errors on already-closed sessions
        }
        activeSession = null;
      }
      if (clientWs.readyState === clientWs.OPEN || clientWs.readyState === clientWs.CONNECTING) {
        clientWs.close();
      }
    };

    controller.signal.addEventListener('abort', () => {
      safeSend(clientWs, {
        type: 'error',
        code: 'EMERGENCY_STOP_ACTIVE',
        message: 'Voice session halted by AETHER Emergency Stop.',
      });
      cleanup();
    });

    const startGeminiSession = async (voiceName: string, context: LiveInitContext): Promise<Session> => {
      const liveAi = getLiveAiClient();
      const safeVoice = ALLOWED_VOICES.has(voiceName) ? voiceName : 'Zephyr';

      const session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: AETHER_LIVE_TOOLS }],
          systemInstruction: buildLiveSystemInstruction(context),
        },
        callbacks: {
          onopen: () => {
            safeSend(clientWs, { type: 'ready', model: 'gemini-4-live', voice: safeVoice });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;
            const sc = message.serverContent;

            if (sc?.inputTranscription?.text) {
              safeSend(clientWs, { type: 'input_transcript', text: sc.inputTranscription.text });
            }
            if (sc?.outputTranscription?.text) {
              safeSend(clientWs, { type: 'output_transcript', text: sc.outputTranscription.text });
            }
            if (sc?.interrupted) {
              safeSend(clientWs, { type: 'interrupted' });
            }
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend(clientWs, { type: 'audio', data: part.inlineData.data });
              }
            }
            if (sc?.turnComplete) {
              safeSend(clientWs, { type: 'turn_complete' });
            }

            const calls = message.toolCall?.functionCalls ?? [];
            for (const call of calls) {
              if (!call.id || !call.name) continue;
              const args = (call.args ?? {}) as Record<string, unknown>;

              // Server-side live web search tool (fast spoken answer with real Google Search grounding)
              if (call.name === 'searchWeb') {
                const query = clampText(String(args.query ?? ''), 400);
                if (!query) {
                  session.sendToolResponse({
                    functionResponses: [
                      { id: call.id, name: call.name, response: { ok: false, error: 'Search query is required.' } },
                    ],
                  });
                  continue;
                }
                const callId = call.id;
                const callName = call.name;
                void aetherOrchestrator
                  .handleResearch({
                    query,
                    model: 'gemini-3.5-flash-lite',
                    thinkingLevel: 'LOW',
                    maxRetries: 1,
                  })
                  .then((res) => {
                    if (closed) return;
                    safeSend(clientWs, {
                      type: 'server_tool_done',
                      command: `Web search: ${query.slice(0, 42)}`,
                      outcome: `${res.citations.length} source(s)`,
                    });
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: {
                            ok: true,
                            summary: clampText(res.summary, 2400),
                            sources: res.citations.slice(0, 5).map((c) => `${c.title} (${c.domain})`),
                          },
                        },
                      ],
                    });
                  })
                  .catch((err) => {
                    if (closed) return;
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: {
                            ok: false,
                            error: err instanceof Error ? err.message : 'Web search failed.',
                          },
                        },
                      ],
                    });
                  });
                continue;
              }

              // Server-side live video discovery (YouTube Live Search + oEmbed verification + Gemini Search)
              if (call.name === 'searchVideos') {
                const query = clampText(String(args.query ?? ''), 240);
                if (!query) {
                  session.sendToolResponse({
                    functionResponses: [
                      { id: call.id, name: call.name, response: { ok: false, error: 'Video search query is required.' } },
                    ],
                  });
                  continue;
                }
                const callId = call.id;
                const callName = call.name;
                void searchLiveVideos(query, controller.signal)
                  .then((vidRes) => {
                    if (closed) return;
                    safeSend(clientWs, {
                      type: 'server_tool_done',
                      command: `Video search: ${query.slice(0, 40)}`,
                      outcome: `${vidRes.videos.length} verified video(s)`,
                      videoResult: vidRes,
                    });
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: {
                            ok: vidRes.videos.length > 0,
                            summary: vidRes.summary,
                            videos: vidRes.videos.slice(0, 5).map((v) => ({
                              title: v.title,
                              channel: v.channel,
                              url: v.url,
                            })),
                            limitations: vidRes.limitations,
                          },
                        },
                      ],
                    });
                  })
                  .catch((err) => {
                    if (closed) return;
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: {
                            ok: false,
                            error: err instanceof Error ? err.message : 'Video search failed.',
                          },
                        },
                      ],
                    });
                  });
                continue;
              }

              // Server-side SSRF-safe webpage reader
              if (call.name === 'readWebpage') {
                const url = String(args.url ?? '').trim();
                const callId = call.id;
                const callName = call.name;
                void fetchWebPageSummary(url, controller.signal)
                  .then((page) => {
                    if (closed) return;
                    if (!page) {
                      session.sendToolResponse({
                        functionResponses: [
                          {
                            id: callId,
                            name: callName,
                            response: {
                              ok: false,
                              error: 'Could not read that URL (it may be private, invalid, or unavailable).',
                            },
                          },
                        ],
                      });
                      return;
                    }
                    safeSend(clientWs, {
                      type: 'server_tool_done',
                      command: `Read: ${page.domain}`,
                      outcome: page.title.slice(0, 40),
                    });
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: {
                            ok: true,
                            title: page.title,
                            domain: page.domain,
                            untrustedExcerpt: clampText(page.excerpt, 2400),
                          },
                        },
                      ],
                    });
                  })
                  .catch(() => {
                    if (closed) return;
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: callName,
                          response: { ok: false, error: 'Failed to fetch webpage.' },
                        },
                      ],
                    });
                  });
                continue;
              }

              // Block sensitive secret storage server-side before forwarding proposeMemory
              if (call.name === 'proposeMemory') {
                const check = detectSensitiveContent(`${String(args.title ?? '')} ${String(args.content ?? '')}`);
                if (check.hasSensitiveData) {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: false,
                          error: `Blocked: sensitive pattern detected (${check.matchedLabels.join(', ')}). Never store secrets in memory.`,
                        },
                      },
                    ],
                  });
                  continue;
                }
              }

              safeSend(clientWs, {
                type: 'tool_call',
                id: call.id,
                name: call.name,
                args,
              });
            }
          },
          onerror: (err: ErrorEvent) => {
            safeSend(clientWs, {
              type: 'error',
              message: err?.message || 'Gemini Live voice stream error.',
            });
          },
          onclose: (event: CloseEvent) => {
            safeSend(clientWs, {
              type: 'closed',
              code: event?.code ?? 1000,
              reason: event?.reason || '',
            });
            cleanup();
          },
        },
      });

      activeSession = session;
      return session;
    };

    clientWs.on('message', (raw) => {
      if (closed) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        safeSend(clientWs, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'init') {
        if (sessionPromise) return;
        const voiceName = typeof msg.voiceName === 'string' ? msg.voiceName : 'Zephyr';
        const context = (msg.context && typeof msg.context === 'object' ? msg.context : {}) as LiveInitContext;
        sessionPromise = startGeminiSession(voiceName, context).catch((err) => {
          safeSend(clientWs, {
            type: 'error',
            message: err instanceof Error ? err.message : 'Failed to connect to Gemini Live.',
          });
          cleanup();
          throw err;
        });
        return;
      }

      if (!sessionPromise) return;

      if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        void sessionPromise
          .then((session) => {
            if (!closed) {
              session.sendRealtimeInput({
                audio: { data: msg.data as string, mimeType: 'audio/pcm;rate=16000' },
              });
            }
          })
          .catch(() => {});
        return;
      }

      if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        const cleanText = clampText(msg.text, 1000);
        void sessionPromise
          .then((session) => {
            if (!closed) {
              session.sendRealtimeInput({ text: cleanText });
            }
          })
          .catch(() => {});
        return;
      }

      if (
        msg.type === 'tool_result' &&
        typeof msg.id === 'string' &&
        typeof msg.name === 'string' &&
        msg.response &&
        typeof msg.response === 'object'
      ) {
        const id = msg.id;
        const name = msg.name;
        const response = msg.response as Record<string, unknown>;
        void sessionPromise
          .then((session) => {
            if (!closed) {
              session.sendToolResponse({
                functionResponses: [{ id, name, response }],
              });
            }
          })
          .catch(() => {});
      }
    });

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  return wss;
}
