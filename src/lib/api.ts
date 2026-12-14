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
  AgentContract,
  CapabilityRegistryResponse,
  IntegrationSpec,
  MacActionPayload,
  MacCommandRecord,
  MacCommandSource,
  MacDeviceSnapshot,
  SystemStatusResponse,
} from '../types/aether';
import { auth } from './firebase';

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed with status ${response.status}`;
    const err = new Error(message) as Error & { code?: string; status?: number };
    err.code = typeof data.code === 'string' ? data.code : undefined;
    err.status = response.status;
    throw err;
  }
  return data as T;
}

async function authedApiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with your Google account first to use Mac Control.');
  }
  const idToken = await user.getIdToken();
  return apiRequest<T>(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...(options?.headers ?? {}),
    },
  });
}

export const aetherApi = {
  getStatus(): Promise<SystemStatusResponse> {
    return apiRequest<SystemStatusResponse>('/api/aether/status');
  },

  getAgents(): Promise<{ agents: AgentContract[] }> {
    return apiRequest<{ agents: AgentContract[] }>('/api/aether/agents');
  },

  getIntegrations(): Promise<{ integrations: IntegrationSpec[] }> {
    return apiRequest<{ integrations: IntegrationSpec[] }>('/api/aether/integrations');
  },

  getCapabilities(): Promise<CapabilityRegistryResponse> {
    return apiRequest<CapabilityRegistryResponse>('/api/aether/capabilities');
  },

  sendChat(payload: AetherChatRequest, signal?: AbortSignal): Promise<AetherChatResponse> {
    return apiRequest<AetherChatResponse>('/api/aether/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  generatePlan(payload: AetherPlanRequest, signal?: AbortSignal): Promise<AetherPlanResponse> {
    return apiRequest<AetherPlanResponse>('/api/aether/plan', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  executeTaskStep(
    payload: AetherExecuteStepRequest,
    signal?: AbortSignal,
  ): Promise<AetherExecuteStepResponse> {
    return apiRequest<AetherExecuteStepResponse>('/api/aether/execute-step', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  runResearch(payload: AetherResearchRequest, signal?: AbortSignal): Promise<AetherResearchResponse> {
    return apiRequest<AetherResearchResponse>('/api/aether/research', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  createStudioVisual(
    payload: AetherStudioCreateRequest,
    signal?: AbortSignal,
  ): Promise<AetherStudioCreateResponse> {
    return apiRequest<AetherStudioCreateResponse>('/api/aether/studio/create', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  buildProject(
    payload: AetherProjectBuildRequest,
    signal?: AbortSignal,
  ): Promise<AetherProjectBuildResponse> {
    return apiRequest<AetherProjectBuildResponse>('/api/aether/project/build', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  triggerEmergencyStop(reason: string): Promise<{ halted: boolean; haltedRuns: number; haltedAt: string; reason: string }> {
    return apiRequest('/api/aether/halt', {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  resumeSystem(): Promise<{ halted: boolean; activeRuns: number }> {
    return apiRequest('/api/aether/resume', {
      method: 'POST',
    });
  },

  // ── AETHER Mac Companion Bridge ──

  getMacStatus(): Promise<MacDeviceSnapshot> {
    return authedApiRequest<MacDeviceSnapshot>('/api/aether/mac/status');
  },

  pairMacDevice(deviceName?: string): Promise<{ bridgeToken: string; snapshot: MacDeviceSnapshot }> {
    return authedApiRequest<{ bridgeToken: string; snapshot: MacDeviceSnapshot }>(
      '/api/aether/mac/pair',
      {
        method: 'POST',
        body: JSON.stringify({ deviceName }),
      },
    );
  },

  revokeMacPairing(): Promise<MacDeviceSnapshot> {
    return authedApiRequest<MacDeviceSnapshot>('/api/aether/mac/revoke', {
      method: 'POST',
    });
  },

  updateMacSettings(autoApproveReplies: boolean): Promise<MacDeviceSnapshot> {
    return authedApiRequest<MacDeviceSnapshot>('/api/aether/mac/settings', {
      method: 'POST',
      body: JSON.stringify({ autoApproveReplies }),
    });
  },

  sendMacCommand(
    payload: MacActionPayload,
    options?: {
      source?: MacCommandSource;
      waitForResult?: boolean;
      forceApproval?: boolean;
      whatsappReport?: import('../types/aether').WhatsAppProtocolReport;
    },
  ): Promise<{ command: MacCommandRecord; online: boolean; snapshot: MacDeviceSnapshot }> {
    return authedApiRequest('/api/aether/mac/command', {
      method: 'POST',
      body: JSON.stringify({
        payload,
        source: options?.source ?? 'mac_ui',
        waitForResult: options?.waitForResult ?? true,
        forceApproval: options?.forceApproval,
        whatsappReport: options?.whatsappReport,
      }),
    });
  },

  approveMacCommand(
    commandId: string,
    patch?: Partial<MacActionPayload>,
  ): Promise<{ command: MacCommandRecord; online: boolean; snapshot: MacDeviceSnapshot }> {
    return authedApiRequest(`/api/aether/mac/command/${encodeURIComponent(commandId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ patch, waitForResult: true }),
    });
  },

  approveLatestMacCommand(): Promise<{
    command: MacCommandRecord;
    online: boolean;
    snapshot: MacDeviceSnapshot;
  }> {
    return authedApiRequest('/api/aether/mac/command/approve-latest', {
      method: 'POST',
    });
  },

  rejectMacCommand(commandId: string): Promise<{ command: MacCommandRecord; snapshot: MacDeviceSnapshot }> {
    return authedApiRequest(`/api/aether/mac/command/${encodeURIComponent(commandId)}/reject`, {
      method: 'POST',
    });
  },

  reconnectMacBridge(): Promise<{ bridgeToken: string | null; snapshot: MacDeviceSnapshot }> {
    return authedApiRequest<{ bridgeToken: string | null; snapshot: MacDeviceSnapshot }>(
      '/api/aether/mac/reconnect',
      { method: 'POST' },
    );
  },

  reportLocalMacResult(
    commandId: string,
    payload: {
      ok: boolean;
      output: string;
      error?: string;
      deliveryNote?: string;
      contacts?: import('../types/aether').MacContactMatch[];
      whatsappReport?: import('../types/aether').WhatsAppProtocolReport;
      meta?: {
        frontmostApp?: string;
        runningApps?: string[];
        installedApps?: string[];
        permissions?: import('../types/aether').MacPermissionStatus;
        incomingMessages?: import('../types/aether').IncomingMessageRecord[];
      };
    },
  ): Promise<{ command: MacCommandRecord | null; snapshot: MacDeviceSnapshot }> {
    return authedApiRequest(`/api/aether/mac/command/${encodeURIComponent(commandId)}/local-result`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  suggestMessageReply(
    payload: import('../types/aether').MessageReplySuggestionRequest,
    signal?: AbortSignal,
  ): Promise<import('../types/aether').MessageReplySuggestionResponse> {
    return authedApiRequest('/api/aether/messages/suggest-reply', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  searchVideos(
    query: string,
    signal?: AbortSignal,
  ): Promise<import('../types/aether').VideoSearchResponse> {
    return apiRequest('/api/aether/videos/search', {
      method: 'POST',
      body: JSON.stringify({ query }),
      signal,
    });
  },

  async fetchMacBridgeScript(): Promise<string> {
    const res = await fetch('/api/aether/mac/script.mjs', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Unable to fetch Mac Bridge script (HTTP ${res.status}).`);
    }
    return res.text();
  },
};
