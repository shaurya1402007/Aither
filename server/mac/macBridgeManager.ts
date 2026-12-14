import crypto from 'node:crypto';
import type {
  MacActionPayload,
  MacActionType,
  MacCommandRecord,
  MacCommandSource,
  MacDeviceSnapshot,
} from '../../src/types/aether.ts';

const ONLINE_WINDOW_MS = 40_000;
const MAX_STORED_COMMANDS = 40;

const ALLOWED_URL_SCHEMES = new Set([
  'https:',
  'http:',
  'mailto:',
  'sms:',
  'whatsapp:',
  'slack:',
  'facetime:',
  'spotify:',
  'vscode:',
  'obsidian:',
  'shortcuts:',
  'notes:',
  'discord:',
  'tg:',
]);

const APP_NAME_REGEX = /^[A-Za-z0-9 ._+&()-]{1,64}$/;

const APP_ALIASES: Record<string, string> = {
  chrome: 'Google Chrome',
  'google chrome': 'Google Chrome',
  vscode: 'Visual Studio Code',
  'vs code': 'Visual Studio Code',
  code: 'Visual Studio Code',
  imessage: 'Messages',
  imessages: 'Messages',
  sms: 'Messages',
  messages: 'Messages',
  whatsapp: 'WhatsApp',
  mail: 'Mail',
  'apple mail': 'Mail',
  gmail: 'Mail',
  safari: 'Safari',
  slack: 'Slack',
  discord: 'Discord',
  telegram: 'Telegram',
  spotify: 'Spotify',
  music: 'Music',
  'apple music': 'Music',
  notes: 'Notes',
  'apple notes': 'Notes',
  finder: 'Finder',
  terminal: 'Terminal',
  iterm: 'iTerm',
  calendar: 'Calendar',
  facetime: 'FaceTime',
  figma: 'Figma',
  notion: 'Notion',
  zoom: 'zoom.us',
  chatgpt: 'ChatGPT',
  arc: 'Arc',
  cursor: 'Cursor',
  xcode: 'Xcode',
  settings: 'System Settings',
  'system settings': 'System Settings',
  calculator: 'Calculator',
  photos: 'Photos',
  preview: 'Preview',
  brave: 'Brave Browser',
  'brave browser': 'Brave Browser',
  edge: 'Microsoft Edge',
  firefox: 'Firefox',
  word: 'Microsoft Word',
  excel: 'Microsoft Excel',
  powerpoint: 'Microsoft PowerPoint',
  teams: 'Microsoft Teams',
  reminders: 'Reminders',
  contacts: 'Contacts',
  maps: 'Maps',
  'app store': 'App Store',
  'activity monitor': 'Activity Monitor',
  'whatsapp desktop': 'WhatsApp',
};

interface PollWaiter {
  resolve: (cmd: MacCommandRecord | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface CompletionWaiter {
  resolve: (cmd: MacCommandRecord) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface UserMacBridgeState {
  ownerId: string;
  tokenHash: Buffer | null;
  tokenHashHex: string | null;
  /** Kept in server memory only, returned strictly to the Firebase-verified owner on browser reconnect */
  activeBridgeToken: string | null;
  deviceName: string;
  macOsVersion: string;
  frontmostApp: string;
  runningApps: string[];
  installedApps: string[];
  lastSeenAt: number | null;
  autoApproveReplies: boolean;
  commands: MacCommandRecord[];
  permissions?: import('../../src/types/aether.ts').MacPermissionStatus;
  incomingMessages: import('../../src/types/aether.ts').IncomingMessageRecord[];
  pollWaiters: PollWaiter[];
  completionWaiters: Map<string, CompletionWaiter[]>;
}

const ALLOWED_MEDIA_COMMANDS = new Set(['play_pause', 'mute', 'forward', 'back']);

export function normalizeMacAppName(raw: string): string {
  const cleaned = raw.trim().replace(/\.app$/i, '').replace(/\s+/g, ' ');
  const aliased = APP_ALIASES[cleaned.toLowerCase()] ?? cleaned;
  if (!aliased || aliased.startsWith('-') || aliased.includes('/') || aliased.includes('..')) {
    throw new Error('Invalid macOS application name.');
  }
  if (!APP_NAME_REGEX.test(aliased)) {
    throw new Error('Application name contains unsupported characters.');
  }
  return aliased;
}

export function validateMacUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2000) {
    throw new Error('URL is empty or exceeds maximum length.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (!ALLOWED_URL_SCHEMES.has(parsed.protocol.toLowerCase())) {
    throw new Error(`URL scheme "${parsed.protocol}" is blocked for security.`);
  }
  return parsed.toString();
}

export function validateMacPayload(input: MacActionPayload): MacActionPayload {
  const action = input.action;
  const cleanText = (v: unknown, max: number) =>
    typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : undefined;

  switch (action) {
    case 'open_app': {
      const appName = normalizeMacAppName(input.appName ?? '');
      return { action, appName };
    }
    case 'list_apps':
    case 'read_context':
    case 'poll_messages':
      return { action };
    case 'open_url': {
      const url = validateMacUrl(input.url ?? '');
      const appName = input.appName?.trim() ? normalizeMacAppName(input.appName) : undefined;
      return { action, url, appName };
    }
    case 'search_contacts': {
      const query = cleanText(input.query ?? input.recipient, 80);
      if (!query) throw new Error('Contact name query is required.');
      return { action, query };
    }
    case 'media_control': {
      const requested = input.mediaCommand ?? 'play_pause';
      if (!ALLOWED_MEDIA_COMMANDS.has(requested)) {
        throw new Error(`Invalid media control command: ${String(requested)}`);
      }
      const appName = input.appName?.trim() ? normalizeMacAppName(input.appName) : 'Google Chrome';
      return { action, mediaCommand: requested, appName };
    }
    case 'create_note': {
      const subject = cleanText(input.subject, 160) || 'AETHER Note';
      const message = cleanText(input.message, 6000);
      if (!message) throw new Error('Note content is required.');
      return { action, subject, message };
    }
    case 'run_shortcut': {
      const shortcutName = cleanText(input.shortcutName, 120);
      if (!shortcutName || shortcutName.startsWith('-') || /[\\/\n\r]/.test(shortcutName)) {
        throw new Error('Invalid macOS Shortcut name.');
      }
      return { action, shortcutName };
    }
    case 'reply_messages': {
      const recipient = cleanText(input.recipient, 140);
      const message = cleanText(input.message, 2500);
      if (!recipient) throw new Error('Recipient name, phone number, or Apple ID is required.');
      if (!message) throw new Error('Reply message text is required.');
      return {
        action,
        appName: 'Messages',
        recipient,
        message,
        autoSend: input.autoSend !== false,
      };
    }
    case 'whatsapp_prepare':
    case 'whatsapp_verify': {
      const recipient = cleanText(input.recipient, 140);
      const message = cleanText(input.message, 2500);
      const sendId = cleanText(input.sendId, 64);
      if (!recipient) throw new Error('WhatsApp contact name or phone number is required.');
      if (!message) throw new Error('WhatsApp message text is required.');
      return {
        action,
        appName: 'WhatsApp',
        recipient,
        message,
        autoSend: false,
        ...(sendId ? { sendId } : {}),
      };
    }
    case 'whatsapp_send':
    case 'reply_whatsapp': {
      const recipient = cleanText(input.recipient, 140);
      const message = cleanText(input.message, 2500);
      const sendId = cleanText(input.sendId, 64) || `wa_${crypto.randomUUID().slice(0, 12)}`;
      if (!recipient) throw new Error('WhatsApp contact name or phone number is required.');
      if (!message) throw new Error('WhatsApp reply message is required.');
      return {
        action,
        appName: 'WhatsApp',
        recipient,
        message,
        autoSend: action === 'whatsapp_send' ? true : Boolean(input.autoSend),
        sendId,
      };
    }
    case 'reply_mail': {
      const recipient = cleanText(input.recipient, 180);
      const subject = cleanText(input.subject, 200) || 'Re: Follow-up';
      const message = cleanText(input.message, 5000);
      if (!recipient) throw new Error('Recipient email address is required.');
      if (!message) throw new Error('Email reply body is required.');
      return {
        action,
        appName: 'Mail',
        recipient,
        subject,
        message,
        autoSend: Boolean(input.autoSend),
      };
    }
    case 'reply_app': {
      const appName = normalizeMacAppName(input.appName || 'Slack');
      const recipient = cleanText(input.recipient, 140);
      const message = cleanText(input.message, 2500);
      if (!message) throw new Error('Reply message text is required.');
      return {
        action,
        appName,
        recipient,
        message,
        autoSend: Boolean(input.autoSend),
      };
    }
    default:
      throw new Error(`Unsupported Mac action: ${String(action)}`);
  }
}

export function isConsequentialMacAction(action: MacActionType): boolean {
  return (
    action === 'reply_messages' ||
    action === 'reply_whatsapp' ||
    action === 'whatsapp_send' ||
    action === 'reply_mail' ||
    action === 'reply_app'
  );
}

export function isMandatoryConfirmationAction(action: MacActionType): boolean {
  // WhatsApp Execution & Verification Protocol: ALWAYS require explicit user confirmation before sending every message
  return action === 'whatsapp_send' || action === 'reply_whatsapp';
}

export function summarizeMacAction(payload: MacActionPayload): string {
  switch (payload.action) {
    case 'open_app':
      return `Open ${payload.appName ?? 'App'} on Mac`;
    case 'list_apps':
      return 'Inspect running & installed Mac apps';
    case 'read_context':
      return 'Read active Mac window context';
    case 'poll_messages':
      return 'Check supported macOS incoming messages';
    case 'search_contacts':
      return `Look up Apple Contact: ${payload.query ?? ''}`;
    case 'media_control':
      return `Video playback (${payload.mediaCommand ?? 'play_pause'}) in ${payload.appName ?? 'Chrome'}`;
    case 'open_url':
      return `Open link${payload.appName ? ` in ${payload.appName}` : ''} (${payload.url?.slice(0, 44) ?? ''})`;
    case 'create_note':
      return `Create Apple Note: ${payload.subject ?? 'Untitled'}`;
    case 'run_shortcut':
      return `Run Mac Shortcut: ${payload.shortcutName ?? ''}`;
    case 'reply_messages':
      return `Send iMessage to ${payload.recipient}`;
    case 'whatsapp_prepare':
      return `Prepare & Verify WhatsApp Message for ${payload.recipient}`;
    case 'whatsapp_send':
      return `Send Verified WhatsApp Message to ${payload.recipient}`;
    case 'whatsapp_verify':
      return `Verify WhatsApp Delivery Status for ${payload.recipient}`;
    case 'reply_whatsapp':
      return `WhatsApp Message to ${payload.recipient}`;
    case 'reply_mail':
      return `${payload.autoSend ? 'Send' : 'Draft'} Apple Mail to ${payload.recipient}`;
    case 'reply_app':
      return `Reply in ${payload.appName}${payload.recipient ? ` (${payload.recipient})` : ''}`;
    default:
      return 'Execute Mac action';
  }
}

function hashToken(raw: string): Buffer {
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

class MacBridgeManager {
  private readonly users = new Map<string, UserMacBridgeState>();
  private readonly tokenIndex = new Map<string, string>();

  private getOrCreate(ownerId: string): UserMacBridgeState {
    let state = this.users.get(ownerId);
    if (!state) {
      state = {
        ownerId,
        tokenHash: null,
        tokenHashHex: null,
        activeBridgeToken: null,
        deviceName: 'Mac',
        macOsVersion: '',
        frontmostApp: '',
        runningApps: [],
        installedApps: [],
        lastSeenAt: null,
        autoApproveReplies: false,
        commands: [],
        incomingMessages: [],
        pollWaiters: [],
        completionWaiters: new Map(),
      };
      this.users.set(ownerId, state);
    }
    return state;
  }

  public createPairing(ownerId: string, deviceName?: string): {
    bridgeToken: string;
    snapshot: MacDeviceSnapshot;
  } {
    const state = this.getOrCreate(ownerId);
    if (state.tokenHashHex) {
      this.tokenIndex.delete(state.tokenHashHex);
    }

    const rawToken = `aether_mac_${crypto.randomBytes(32).toString('hex')}`;
    const digest = hashToken(rawToken);
    const hex = digest.toString('hex');

    state.tokenHash = digest;
    state.tokenHashHex = hex;
    state.activeBridgeToken = rawToken;
    if (deviceName && deviceName.trim()) {
      state.deviceName = deviceName.trim().slice(0, 80);
    }
    this.tokenIndex.set(hex, ownerId);

    // Wake old pollers so they re-authenticate
    this.flushPollWaiters(state, null);

    return {
      bridgeToken: rawToken,
      snapshot: this.getSnapshot(ownerId),
    };
  }

  public getReconnectToken(ownerId: string): { bridgeToken: string | null; snapshot: MacDeviceSnapshot } {
    const state = this.getOrCreate(ownerId);
    return {
      bridgeToken: state.activeBridgeToken,
      snapshot: this.getSnapshot(ownerId),
    };
  }

  public revokePairing(ownerId: string): MacDeviceSnapshot {
    const state = this.getOrCreate(ownerId);
    if (state.tokenHashHex) {
      this.tokenIndex.delete(state.tokenHashHex);
    }
    state.tokenHash = null;
    state.tokenHashHex = null;
    state.activeBridgeToken = null;
    state.lastSeenAt = null;
    state.frontmostApp = '';
    state.runningApps = [];
    state.incomingMessages = [];
    this.flushPollWaiters(state, null);
    return this.getSnapshot(ownerId);
  }

  public authenticateAgentToken(rawToken: string): string | null {
    if (!rawToken || rawToken.length < 20 || rawToken.length > 256) return null;
    const candidateHash = hashToken(rawToken);
    const hex = candidateHash.toString('hex');
    const ownerId = this.tokenIndex.get(hex);
    if (!ownerId) return null;
    const state = this.users.get(ownerId);
    if (!state?.tokenHash || state.tokenHash.length !== candidateHash.length) return null;
    if (!crypto.timingSafeEqual(state.tokenHash, candidateHash)) {
      return null;
    }
    return ownerId;
  }

  public setAutoApproveReplies(ownerId: string, enabled: boolean): MacDeviceSnapshot {
    const state = this.getOrCreate(ownerId);
    state.autoApproveReplies = Boolean(enabled);
    return this.getSnapshot(ownerId);
  }

  public isOnline(ownerId: string): boolean {
    const state = this.users.get(ownerId);
    if (!state || !state.tokenHash) return false;
    if (state.pollWaiters.length > 0) return true;
    return state.lastSeenAt !== null && Date.now() - state.lastSeenAt < ONLINE_WINDOW_MS;
  }

  public getSnapshot(ownerId: string): MacDeviceSnapshot {
    const state = this.getOrCreate(ownerId);
    const online = this.isOnline(ownerId);
    const pendingCount = state.commands.filter((c) => c.status === 'awaiting_approval').length;
    return {
      paired: Boolean(state.tokenHash),
      online,
      connectionMode: online ? 'cloud_relay' : 'disconnected',
      deviceName: state.deviceName,
      macOsVersion: state.macOsVersion,
      frontmostApp: state.frontmostApp,
      runningApps: state.runningApps.slice(0, 30),
      installedApps: state.installedApps.slice(0, 80),
      lastSeenAt: state.lastSeenAt ? new Date(state.lastSeenAt).toISOString() : null,
      autoApproveReplies: state.autoApproveReplies,
      pendingCount,
      commands: state.commands.slice(0, 30),
      permissions: state.permissions,
      incomingMessages: state.incomingMessages.slice(0, 20),
    };
  }

  public enqueueCommand(
    ownerId: string,
    rawPayload: MacActionPayload,
    options?: {
      source?: MacCommandSource;
      forceApproval?: boolean;
      skipApprovalIfTrusted?: boolean;
      whatsappReport?: import('../../src/types/aether.ts').WhatsAppProtocolReport;
    },
  ): MacCommandRecord {
    const state = this.getOrCreate(ownerId);
    const payload = validateMacPayload(rawPayload);
    const consequential = isConsequentialMacAction(payload.action);
    const mandatoryConfirm = isMandatoryConfirmationAction(payload.action);
    const requiresApproval = mandatoryConfirm
      ? true
      : options?.forceApproval
        ? true
        : options?.skipApprovalIfTrusted
          ? false
          : consequential && !state.autoApproveReplies;

    const now = new Date().toISOString();
    const record: MacCommandRecord = {
      id: `mac_${crypto.randomUUID().slice(0, 10)}`,
      ownerId,
      action: payload.action,
      summary: summarizeMacAction(payload),
      payload,
      status: requiresApproval ? 'awaiting_approval' : 'queued',
      requiresApproval,
      source: options?.source ?? 'mac_ui',
      createdAt: now,
      updatedAt: now,
      ...(options?.whatsappReport ? { whatsappReport: options.whatsappReport } : {}),
    };

    state.commands.unshift(record);
    if (state.commands.length > MAX_STORED_COMMANDS) {
      state.commands.length = MAX_STORED_COMMANDS;
    }

    if (record.status === 'queued') {
      this.dispatchNextQueued(state);
    }

    return record;
  }

  public approveCommand(
    ownerId: string,
    commandId: string,
    patch?: Partial<MacActionPayload>,
  ): MacCommandRecord {
    const state = this.getOrCreate(ownerId);
    const cmd = state.commands.find((c) => c.id === commandId);
    if (!cmd) {
      throw new Error('Mac command not found.');
    }
    if (cmd.status !== 'awaiting_approval') {
      return cmd;
    }

    if (patch) {
      cmd.payload = validateMacPayload({ ...cmd.payload, ...patch, action: cmd.payload.action });
      cmd.summary = summarizeMacAction(cmd.payload);
    }

    cmd.status = 'queued';
    cmd.updatedAt = new Date().toISOString();
    this.dispatchNextQueued(state);
    return cmd;
  }

  public approveLatestPending(ownerId: string): MacCommandRecord | null {
    const state = this.getOrCreate(ownerId);
    const pending = state.commands.find((c) => c.status === 'awaiting_approval');
    if (!pending) return null;
    return this.approveCommand(ownerId, pending.id);
  }

  public rejectCommand(ownerId: string, commandId: string): MacCommandRecord {
    const state = this.getOrCreate(ownerId);
    const cmd = state.commands.find((c) => c.id === commandId);
    if (!cmd) {
      throw new Error('Mac command not found.');
    }
    cmd.status = 'rejected';
    cmd.error = 'Cancelled by operator.';
    cmd.updatedAt = new Date().toISOString();
    this.notifyCompletion(state, cmd);
    return cmd;
  }

  public recordHeartbeat(
    ownerId: string,
    meta: {
      deviceName?: string;
      macOsVersion?: string;
      frontmostApp?: string;
      runningApps?: string[];
      installedApps?: string[];
      permissions?: import('../../src/types/aether.ts').MacPermissionStatus;
      incomingMessages?: import('../../src/types/aether.ts').IncomingMessageRecord[];
    },
  ): void {
    const state = this.getOrCreate(ownerId);
    state.lastSeenAt = Date.now();
    if (meta.deviceName) state.deviceName = meta.deviceName.slice(0, 80);
    if (meta.macOsVersion) state.macOsVersion = meta.macOsVersion.slice(0, 60);
    if (typeof meta.frontmostApp === 'string') state.frontmostApp = meta.frontmostApp.slice(0, 80);
    if (Array.isArray(meta.runningApps)) {
      state.runningApps = meta.runningApps
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim().slice(0, 64))
        .slice(0, 40);
    }
    if (Array.isArray(meta.installedApps) && meta.installedApps.length > 0) {
      state.installedApps = meta.installedApps
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.trim().slice(0, 64))
        .slice(0, 100);
    }
    if (meta.permissions) {
      state.permissions = meta.permissions;
    }
    if (Array.isArray(meta.incomingMessages)) {
      const seen = new Set<string>();
      const deduped: import('../../src/types/aether.ts').IncomingMessageRecord[] = [];
      for (const m of meta.incomingMessages) {
        if (!m || !m.fingerprint || seen.has(m.fingerprint)) continue;
        seen.add(m.fingerprint);
        deduped.push({
          ...m,
          sender: String(m.sender ?? 'Unknown').slice(0, 100),
          senderHandle: String(m.senderHandle ?? '').slice(0, 140),
          subject: m.subject ? String(m.subject).slice(0, 160) : undefined,
          preview: String(m.preview ?? '').slice(0, 260),
        });
      }
      state.incomingMessages = deduped.slice(0, 20);
    }
  }

  public waitForNextCommand(ownerId: string, timeoutMs = 20_000): Promise<MacCommandRecord | null> {
    const state = this.getOrCreate(ownerId);
    state.lastSeenAt = Date.now();

    const queued = this.popOldestQueued(state);
    if (queued) {
      return Promise.resolve(queued);
    }

    return new Promise((resolve) => {
      const waiter: PollWaiter = {
        resolve,
        timer: setTimeout(() => {
          state.pollWaiters = state.pollWaiters.filter((w) => w !== waiter);
          resolve(null);
        }, timeoutMs),
      };
      state.pollWaiters.push(waiter);
    });
  }

  public recordCommandResult(
    ownerId: string,
    commandId: string,
    ok: boolean,
    output: string,
    error?: string,
    meta?: {
      frontmostApp?: string;
      runningApps?: string[];
      installedApps?: string[];
      permissions?: import('../../src/types/aether.ts').MacPermissionStatus;
      incomingMessages?: import('../../src/types/aether.ts').IncomingMessageRecord[];
    },
    extra?: {
      deliveryNote?: string;
      contacts?: import('../../src/types/aether.ts').MacContactMatch[];
      whatsappReport?: import('../../src/types/aether.ts').WhatsAppProtocolReport;
      isLocalReport?: boolean;
    },
  ): MacCommandRecord | null {
    const state = this.getOrCreate(ownerId);
    const prevLastSeenAt = state.lastSeenAt;
    if (!extra?.isLocalReport) {
      state.lastSeenAt = Date.now();
    }
    if (meta) {
      this.recordHeartbeat(ownerId, meta);
      if (extra?.isLocalReport) {
        // Keep cloud relay liveness strictly tied to actual cloud pollers/heartbeats
        state.lastSeenAt = prevLastSeenAt;
      }
    }

    const cmd = state.commands.find((c) => c.id === commandId);
    if (!cmd) return null;

    cmd.status = ok ? 'completed' : 'failed';
    cmd.result = output.slice(0, 2000);
    if (extra?.deliveryNote) {
      cmd.deliveryNote = extra.deliveryNote.slice(0, 400);
    }
    if (Array.isArray(extra?.contacts)) {
      cmd.contacts = extra.contacts.slice(0, 10);
    }
    if (extra?.whatsappReport) {
      cmd.whatsappReport = extra.whatsappReport;
    }
    if (!ok) {
      cmd.error = (error || output || 'Mac command execution failed.').slice(0, 800);
    }
    cmd.updatedAt = new Date().toISOString();
    this.notifyCompletion(state, cmd);
    return cmd;
  }

  public waitForCompletion(ownerId: string, commandId: string, timeoutMs = 9000): Promise<MacCommandRecord | null> {
    const state = this.getOrCreate(ownerId);
    const existing = state.commands.find((c) => c.id === commandId);
    if (!existing) return Promise.resolve(null);
    if (existing.status === 'completed' || existing.status === 'failed' || existing.status === 'rejected') {
      return Promise.resolve(existing);
    }

    return new Promise((resolve) => {
      const list = state.completionWaiters.get(commandId) ?? [];
      const waiter: CompletionWaiter = {
        resolve: (cmd) => resolve(cmd),
        timer: setTimeout(() => {
          const current = state.completionWaiters.get(commandId) ?? [];
          state.completionWaiters.set(
            commandId,
            current.filter((w) => w !== waiter),
          );
          resolve(state.commands.find((c) => c.id === commandId) ?? null);
        }, timeoutMs),
      };
      list.push(waiter);
      state.completionWaiters.set(commandId, list);
    });
  }

  private popOldestQueued(state: UserMacBridgeState): MacCommandRecord | null {
    for (let i = state.commands.length - 1; i >= 0; i -= 1) {
      const c = state.commands[i];
      if (c.status === 'queued') {
        c.status = 'running';
        c.updatedAt = new Date().toISOString();
        return c;
      }
    }
    return null;
  }

  private dispatchNextQueued(state: UserMacBridgeState): void {
    if (state.pollWaiters.length === 0) return;
    const cmd = this.popOldestQueued(state);
    if (!cmd) return;
    const waiter = state.pollWaiters.shift();
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(cmd);
    }
  }

  private flushPollWaiters(state: UserMacBridgeState, value: MacCommandRecord | null): void {
    const waiters = state.pollWaiters.splice(0, state.pollWaiters.length);
    for (const w of waiters) {
      clearTimeout(w.timer);
      w.resolve(value);
    }
  }

  private notifyCompletion(state: UserMacBridgeState, cmd: MacCommandRecord): void {
    const waiters = state.completionWaiters.get(cmd.id);
    if (!waiters || waiters.length === 0) return;
    state.completionWaiters.delete(cmd.id);
    for (const w of waiters) {
      clearTimeout(w.timer);
      w.resolve(cmd);
    }
  }
}

export const macBridgeManager = new MacBridgeManager();

export { getMacBridgeAgentScript } from '../../src/lib/macBridgeScript.ts';
