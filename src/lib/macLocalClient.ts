import type {
  IncomingMessageRecord,
  MacActionPayload,
  MacContactMatch,
  MacPermissionStatus,
  WhatsAppProtocolReport,
} from '../types/aether';

const LOCAL_BRIDGE_BASE = 'http://127.0.0.1:4789';

export interface LocalMacHealth {
  ok: boolean;
  mode: 'local_direct';
  deviceName: string;
  macOsVersion: string;
  frontmostApp: string;
  runningApps: string[];
  installedApps: string[];
  permissions?: MacPermissionStatus;
  incomingMessages?: IncomingMessageRecord[];
  timestamp: string;
}

export interface LocalMacMessagesResponse {
  ok: boolean;
  messages: IncomingMessageRecord[];
  permissions?: MacPermissionStatus;
  timestamp: string;
}

export interface LocalMacExecResult {
  ok: boolean;
  unreachable?: boolean;
  authMismatch?: boolean;
  output?: string;
  error?: string;
  deliveryNote?: string;
  contacts?: MacContactMatch[];
  whatsappReport?: WhatsAppProtocolReport;
  meta?: {
    frontmostApp?: string;
    runningApps?: string[];
    installedApps?: string[];
    permissions?: MacPermissionStatus;
    incomingMessages?: IncomingMessageRecord[];
  };
}

export async function probeLocalMacBridge(token: string): Promise<LocalMacHealth | null> {
  if (!token) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${LOCAL_BRIDGE_BASE}/health`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LocalMacHealth;
    return data?.ok ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchLocalMacMessages(token: string): Promise<LocalMacMessagesResponse | null> {
  if (!token) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${LOCAL_BRIDGE_BASE}/messages`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as LocalMacMessagesResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function executeLocalMacBridge(
  token: string,
  payload: MacActionPayload,
): Promise<LocalMacExecResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 18_000);
  try {
    const res = await fetch(`${LOCAL_BRIDGE_BASE}/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ payload }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as LocalMacExecResult;
    if (res.status === 401) {
      return {
        ok: false,
        authMismatch: true,
        error:
          'An older Mac Bridge instance is still running on port 4789 with an outdated pairing key. Paste the latest 1-line command from Mac Control into Terminal to reconnect cleanly.',
      };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || `Local bridge HTTP ${res.status}` };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      unreachable: true,
      error: err instanceof Error ? err.message : 'Unable to reach local Mac Bridge on 127.0.0.1:4789.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
