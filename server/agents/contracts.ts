import type { AgentContract, IntegrationSpec } from '../../src/types/aether.ts';

export const AGENT_CONTRACTS: AgentContract[] = [
  {
    id: 'aether_core',
    name: 'AETHER Core',
    role: 'Primary Orchestrator',
    phase: 'Phase 1 Active',
    operational: true,
    description:
      'Classifies user intent, applies user-approved memory context, enforces least-privilege safety boundaries, delegates to specialist prompts/contracts, and verifies responses before reporting completion.',
    responsibilities: [
      'Intent classification and specialist routing',
      'Context assembly strictly from user-approved memory records',
      'Bounded retry execution with Emergency Stop abort awareness',
      'Final verification check ensuring no unexecuted tools are fabricated',
    ],
    allowedTools: ['gemini.generateContent', 'safety.classifyIntent', 'memory.proposeCandidate'],
    requiresApprovalFor: [
      'Persisting any long-term memory entry',
      'External communications, financial transactions, or data deletion',
      'Changing safety or authentication settings',
    ],
    maxRetries: 2,
    inputContract: 'AetherChatRequest { message, history[], approvedMemories[], projectContext?, model, thinkingLevel }',
    outputContract: 'AetherChatResponse { reply, trace, proposedMemory?, proposedTask?, citations[], artifact? }',
  },
  {
    id: 'planner',
    name: 'Planner Agent',
    role: 'Structured Task Decomposition',
    phase: 'Phase 1 Active',
    operational: true,
    description:
      'Transforms complex goals into ordered, verifiable multi-step plans with explicit agent assignment, priority, and approval gates on consequential steps.',
    responsibilities: [
      'Decompose objectives into concrete, independently verifiable steps',
      'Mark consequential or irreversible steps with requiresApproval = true',
      'Define explicit verification criteria for task completion',
    ],
    allowedTools: ['gemini.generateContent(responseSchema)'],
    requiresApprovalFor: ['Marking consequential steps approved for execution'],
    maxRetries: 2,
    inputContract: 'AetherPlanRequest { goal, description?, projectContext?, approvedMemories[] }',
    outputContract: 'AetherPlanResponse { assignedAgent, priority, steps[], verificationCriteria, trace }',
  },
  {
    id: 'researcher',
    name: 'Research Agent',
    role: 'Grounded Web Research & Synthesis',
    phase: 'Phase 1 Active',
    operational: true,
    description:
      'Performs live web-grounded research via Gemini Search Grounding, treats all external pages as untrusted content, validates URLs, and reports explicit citations and epistemic limits.',
    responsibilities: [
      'Execute grounded web search via server-side Gemini Search Grounding',
      'Validate and normalize source URLs, rejecting unsafe schemes or private hosts',
      'Separate verified citations from synthesis and state research limitations clearly',
    ],
    allowedTools: ['gemini.googleSearch'],
    requiresApprovalFor: ['Saving synthesized findings into long-term memory'],
    maxRetries: 2,
    inputContract: 'AetherResearchRequest { query, focusNotes?, model, thinkingLevel }',
    outputContract: 'AetherResearchResponse { summary, keyFindings[], limitations, citations[], trace }',
  },
  {
    id: 'builder',
    name: 'Software Builder',
    role: 'Architecture & Code Artifact Drafting',
    phase: 'Phase 1 Active',
    operational: true,
    description:
      'Designs technical architectures and drafts inspectable code or configuration artifacts inside the workspace without claiming direct repository writes or shell execution.',
    responsibilities: [
      'Produce structured TypeScript, API, schema, or specification artifacts',
      'Highlight security, testing, and deployment trade-offs honestly',
      'Never claim commits, builds, or deployments ran unless a verified integration executed them',
    ],
    allowedTools: ['gemini.generateContent', 'artifact.format'],
    requiresApprovalFor: ['Direct repository writes or deployments (requires Phase 2 GitHub integration)'],
    maxRetries: 2,
    inputContract: 'AetherChatRequest { preferredAgent: "builder", message, projectContext? }',
    outputContract: 'AetherChatResponse { reply, artifact: { title, language, content }, trace }',
  },
  {
    id: 'memory_agent',
    name: 'Knowledge & Memory Agent',
    role: 'Explicit Memory Curation',
    phase: 'Phase 1 Active',
    operational: true,
    description:
      'Identifies durable user preferences, project decisions, or reference notes and submits them as explicit confirmation proposals. Never stores sensitive credentials or writes silently.',
    responsibilities: [
      'Scan candidate memories for sensitive secrets or PII patterns',
      'Surface structured memory proposals for explicit user approval',
      'Respect user edits and deletions across all subsequent turns',
    ],
    allowedTools: ['safety.detectSensitiveContent', 'memory.proposeCandidate'],
    requiresApprovalFor: ['Every single persistent memory write'],
    maxRetries: 1,
    inputContract: 'Conversation turn + existing approved memory titles',
    outputContract: 'ProposedMemory | null (requires explicit user click to persist to Firestore)',
  },
  {
    id: 'sandbox_executor',
    name: 'Sandboxed Automation Agent',
    role: 'Isolated Browser & Tool Execution',
    phase: 'Phase 2 Planned',
    operational: false,
    description:
      'Defined interface for future isolated browser and computer-use execution inside an ephemeral container sandbox with step-level visual confirmation and replay logs. Not active in Phase 1.',
    responsibilities: [
      'Execute approved web workflows inside an isolated non-privileged sandbox',
      'Capture deterministic action logs and pause on login/payment/submission boundaries',
    ],
    allowedTools: ['sandbox.browser (Phase 2 — not provisioned)'],
    requiresApprovalFor: ['Every form submission, download, login, or external side effect'],
    maxRetries: 1,
    inputContract: 'SandboxedActionPlan (Phase 2 specification)',
    outputContract: 'VerifiedSandboxTranscript (Phase 2 specification)',
  },
];

export function buildIntegrationRegistry(geminiConfigured: boolean): IntegrationSpec[] {
  return [
    {
      id: 'gemini_core',
      name: 'Gemini Model Engine',
      category: 'Core Model',
      status: geminiConfigured ? 'connected' : 'not_configured',
      phase: 'Phase 1',
      description:
        'Server-side @google/genai integration powering AETHER Core reasoning, structured task planning, and artifact generation via replaceable ModelProvider.',
      permissions: ['Server-side inference only', 'No browser key exposure'],
      requiredConfig: ['GEMINI_API_KEY (configured via AI Studio Secrets)'],
      setupNotes: geminiConfigured
        ? 'Connected on the Node.js server. Active models: gemini-4-hydrogen and gemini-3.5-flash-lite.'
        : 'GEMINI_API_KEY is not detected in server environment. Configure it in AI Studio Settings > Secrets.',
    },
    {
      id: 'firebase_persistence',
      name: 'Firebase Firestore & Auth',
      category: 'Persistence',
      status: 'connected',
      phase: 'Phase 1',
      description:
        'Owner-isolated persistent storage for projects, tasks, approved long-term memories, chat threads, settings, and append-only audit activity logs.',
      permissions: ['Google Sign-In authentication', 'Strict ownerId Firestore security rules'],
      requiredConfig: ['firebase-applet-config.json (provisioned)', 'firestore.rules (deployed)'],
      setupNotes: 'Provisioned and secured with owner-scoped Firestore rules and server-timestamp enforcement.',
    },
    {
      id: 'google_search_grounding',
      name: 'Universal Multi-Provider Live Research',
      category: 'Research',
      status: 'connected',
      phase: 'Phase 1',
      description:
        'Multi-provider live internet intelligence combining Gemini Google Search Grounding, Google News Live RSS, Wikipedia REST API, Open-Meteo real-time weather, TTL caching, automatic fallback, and SSRF-safe webpage verification.',
      permissions: ['Read-only live web search & RSS/API retrieval', 'Strict URL scheme/host validation'],
      requiredConfig: ['GEMINI_API_KEY (primary grounding)', 'Public News/Wiki/Weather fallbacks (zero-key)'],
      setupNotes: geminiConfigured
        ? 'Active across Research, Chat (auto-grounded for live queries), and Gemini Live Voice.'
        : 'Public fallback providers active; add GEMINI_API_KEY for Gemini Search Grounding synthesis.',
    },
    {
      id: 'visual_creation_studio',
      name: 'AETHER Visual Creation Studio',
      category: 'Core Model',
      status: geminiConfigured ? 'connected' : 'not_configured',
      phase: 'Phase 1',
      description:
        'Direct-on-screen creation workspace generating live interactive HTML5 websites/UI prototypes, high-resolution vector SVG posters/charts/diagrams (with PNG export), interactive multi-slide presentation decks, and structured documents.',
      permissions: ['Sandboxed iframe rendering', 'Sanitized SVG generation', 'Local export & Vault saving'],
      requiredConfig: ['GEMINI_API_KEY (server-side)'],
      setupNotes: geminiConfigured
        ? 'Active in the Studio tab and Autonomous Project Builder.'
        : 'Requires server-side GEMINI_API_KEY.',
    },
    {
      id: 'paid_media_generation',
      name: 'Photorealistic AI Image & Video Engine',
      category: 'Voice & Multimodal',
      status: 'not_configured',
      phase: 'Phase 2',
      description:
        'Raster AI image generation & photo editing (gemini-3.1-flash-lite-image / gemini-nano-banana-3) and AI video generation (gemini-omni-1.2-flash via Interactions API).',
      permissions: ['User-selected Paid Gemini API Key via AI Studio billing'],
      requiredConfig: ['Paid GEMINI_API_KEY selected via AI Studio paid model flow'],
      setupNotes:
        'Not unlocked yet — requires selecting a paid Gemini API key. AETHER never fakes photos or videos with text descriptions.',
    },
    {
      id: 'gemini_live_voice',
      name: 'Gemini Live Voice Stream',
      category: 'Voice & Multimodal',
      status: geminiConfigured ? 'connected' : 'not_configured',
      phase: 'Phase 1',
      description:
        'Real-time bidirectional voice control over WebSocket (/api/aether/live) powered by gemini-4-live (16 kHz PCM input / 24 kHz PCM output) with live voice command execution and Visual Studio triggers.',
      permissions: ['Explicit microphone permission', 'Server WebSocket audio proxy', 'Workspace tool calling'],
      requiredConfig: ['GEMINI_API_KEY (server-side)', 'Browser microphone permission'],
      setupNotes: geminiConfigured
        ? 'Active via /api/aether/live. Speak commands naturally in English or Hinglish hands-free.'
        : 'Requires server-side GEMINI_API_KEY.',
    },
    {
      id: 'aether_mac_bridge',
      name: 'AETHER Mac Companion Bridge',
      category: 'Sandboxed Automation',
      status: 'connected',
      phase: 'Phase 1',
      description:
        'Zero-dependency local macOS companion daemon connecting your Mac securely over outbound HTTPS to open native Mac apps (WhatsApp, Messages, Mail, Slack, Safari, Chrome, VS Code, Spotify, Notes) and compose/send replies with operator approval gates.',
      permissions: [
        'Strict allowlisted actions (no arbitrary shell execution)',
        'Cryptographic Firebase Auth + hashed 256-bit revocable pairing token',
        'Operator approval gate before sending external replies',
      ],
      requiredConfig: ['Run 1-line pairing command or .command launcher from Mac Control'],
      setupNotes:
        'Open Mac Control in the sidebar to pair your Mac in 10 seconds and control external apps via UI, Chat, or Hands-Free Voice.',
    },
    {
      id: 'google_adk_runtime',
      name: 'Google ADK Multi-Agent Bridge',
      category: 'Orchestration',
      status: 'planned_phase_2',
      phase: 'Phase 2',
      description:
        'Pluggable orchestration adapter to execute persistent multi-agent DAG workflows and MCP tool servers via Google Agent Development Kit.',
      permissions: ['Scoped tool manifests per specialist agent'],
      requiredConfig: ['ADK runtime endpoint / service credentials'],
      setupNotes: 'Phase 1 runs AETHER Core native TypeScript orchestrator with ADK-compatible agent contracts.',
    },
    {
      id: 'google_workspace',
      name: 'Google Workspace (Gmail, Calendar, Drive)',
      category: 'Workspace Connectors',
      status: 'not_configured',
      phase: 'Phase 2',
      description:
        'Explicitly consented OAuth access to read calendar schedules, draft emails, and search Drive documents with mandatory send confirmation.',
      permissions: ['Least-privilege OAuth scopes', 'Draft-only unless explicitly confirmed'],
      requiredConfig: ['Google Workspace OAuth Client & Scope Consent'],
      setupNotes: 'Not connected in Phase 1. AETHER will never claim to read or send emails until this connector is configured.',
    },
    {
      id: 'github_mcp',
      name: 'GitHub Repository Connector',
      category: 'Workspace Connectors',
      status: 'not_configured',
      phase: 'Phase 2',
      description:
        'Read repositories, inspect pull requests, and open draft PRs with user approval.',
      permissions: ['Scoped OAuth token', 'No force-push or direct merge'],
      requiredConfig: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
      setupNotes: 'Not connected in Phase 1. Software Builder generates inspectable artifacts locally in workspace.',
    },
    {
      id: 'sandboxed_browser',
      name: 'Isolated Browser Sandbox',
      category: 'Sandboxed Automation',
      status: 'planned_phase_3',
      phase: 'Phase 3',
      description:
        'Ephemeral containerized browser environment for executing approved web workflows with visual checkpoints and untrusted-content isolation.',
      permissions: ['Zero host filesystem access', 'Mandatory pause before auth/payments/submissions'],
      requiredConfig: ['SANDBOX_RUNNER_URL', 'SANDBOX_AUTH_TOKEN'],
      setupNotes: 'Planned for Phase 3. Explicitly disabled in Phase 1 for safety.',
    },
  ];
}
