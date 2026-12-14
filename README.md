# AETHER — Personal AI Operating System

AETHER is a multimodal, agentic personal AI operating system built with a frosted spatial-glass interface, a Node.js/TypeScript server-side orchestration backend, `@google/genai` model integration, and owner-isolated Firebase Firestore persistence.

## Phase 1 Operational Capabilities
- **10 Dedicated Workspace Sections**: Home, Chat, Tasks, Research, Projects, Memory, Agents, Integrations, Activity, and Settings.
- **Gemini Live Voice Command (`server/live/liveVoiceBridge.ts` & `src/lib/liveVoiceClient.ts`)**: Real-time bidirectional audio streaming over WebSockets (`/api/aether/live`) using `gemini-4-live` (16 kHz PCM mic input, 24 kHz gapless audio output, barge-in cancellation, live transcripts, and live voice function calling for navigation, task creation/planning, project creation, grounded research, and user-approved memory proposals).
- **AETHER Core Orchestrator (`server/agents/orchestrator.ts`)**: Routes user intent across specialist agent contracts (`aether_core`, `planner`, `researcher`, `builder`, `memory_agent`), enforces bounded retries (`1–3`), verifies completion, and tracks execution traces.
- **Server-Side Gemini Integration (`server/providers/geminiProvider.ts`)**: Runs exclusively on the Node.js server using `@google/genai` (`gemini-4-hydrogen` and `gemini-3.5-flash-lite`) via a replaceable `ModelProvider` interface.
- **Grounded Web Research (`/api/aether/research`)**: Uses Gemini Search Grounding with strict external URL scheme/host validation and untrusted-content warnings.
- **User-Controlled Memory Vault**: Every persisted memory requires explicit user approval, is inspectable, editable, and deletable, and blocks credential/secret patterns.
- **Safety & Audit Controls**: Consequential intent detection, step-level confirmation checkpoints, immutable append-only Activity Audit Ledger, and a real server-side **Emergency Stop** (`AbortController` cancellation + live voice disconnect + HTTP 423 route lock).

## Planned Phase 2 & 3 Extension Path (Not Active in Phase 1)
- **Google ADK Multi-Agent Runtime (`AdkRuntimeAdapter`)**: External graph orchestration and MCP tool servers.
- **Workspace OAuth Connectors**: Google Workspace (Gmail, Calendar, Drive) and GitHub with explicit send/write confirmations.
- **Sandboxed Browser Automation**: Isolated container runner with visual confirmation checkpoints before authentication, purchases, or submissions.

## Configuration & Setup
1. **Gemini API Key**: Managed externally via AI Studio **Settings > Secrets** (`GEMINI_API_KEY`). Never exposed to the browser.
2. **Firebase Persistence**: Configured via provisioned `firebase-applet-config.json` and hardened `firestore.rules` (owner-scoped, email-verified writes, immutable activity logs).
3. **Scripts**:
   - `npm run dev` — Starts Express + Vite middleware server on port `3000`.
   - `npm run build` — Builds production frontend bundle to `dist/`.
   - `npm run lint` — Runs TypeScript type-checking (`tsc --noEmit`).
   - `npm run lint:rules` — Audits `firestore.rules` with `@firebase/eslint-plugin-security-rules`.
   - `npm test` — Runs Vitest unit and security-rule invariant test suites.
