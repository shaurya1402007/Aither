import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getMacBridgeAgentScript, macBridgeManager } from '../mac/macBridgeManager.ts';
import { emergencyStop } from '../safety/emergencyStop.ts';
import { requireFirebaseUser, type VerifiedFirebaseUser } from '../safety/firebaseAuth.ts';

const MacActionEnum = z.enum([
  'open_app',
  'list_apps',
  'read_context',
  'reply_messages',
  'reply_whatsapp',
  'whatsapp_prepare',
  'whatsapp_send',
  'whatsapp_verify',
  'reply_mail',
  'reply_app',
  'create_note',
  'open_url',
  'run_shortcut',
  'search_contacts',
  'poll_messages',
  'media_control',
]);

const WhatsAppProtocolStepSchema = z.object({
  step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
  label: z.string().max(80),
  status: z.enum(['done', 'waiting', 'failed', 'unavailable']),
  detail: z.string().max(400),
});

const WhatsAppProtocolReportSchema = z.object({
  outcome: z.enum([
    'MESSAGE TYPED — NOT SENT',
    'MESSAGE SENT — DELIVERY NOT CONFIRMED',
    'MESSAGE DELIVERED',
    'MESSAGE READ',
    'MESSAGE FAILED',
  ]),
  recipientRequested: z.string().max(180),
  recipientVerified: z.string().max(180).optional(),
  recipientMatchConfirmed: z.boolean(),
  messageExact: z.string().max(3000),
  inputFieldFound: z.boolean(),
  inputVerified: z.boolean(),
  sendTriggered: z.boolean(),
  outgoingMessageFound: z.boolean(),
  tickStatus: z.enum([
    'none',
    'clock_pending',
    'one_tick_sent',
    'two_ticks_delivered',
    'blue_ticks_read',
    'unavailable',
  ]),
  verificationAvailable: z.boolean(),
  verificationNote: z.string().max(500),
  failureReason: z.string().max(500).optional(),
  sendId: z.string().max(64).optional(),
  checkedAt: z.string().max(60),
  steps: z.array(WhatsAppProtocolStepSchema).max(8),
});

const MacActionPayloadSchema = z.object({
  action: MacActionEnum,
  appName: z.string().max(80).optional(),
  recipient: z.string().max(180).optional(),
  subject: z.string().max(200).optional(),
  message: z.string().max(6000).optional(),
  url: z.string().max(2000).optional(),
  shortcutName: z.string().max(120).optional(),
  autoSend: z.boolean().optional(),
  query: z.string().max(120).optional(),
  mediaCommand: z.enum(['play_pause', 'mute', 'forward', 'back']).optional(),
  sendId: z.string().max(64).optional(),
});

const EnqueueCommandSchema = z.object({
  payload: MacActionPayloadSchema,
  source: z.enum(['mac_ui', 'voice', 'chat', 'automation']).default('mac_ui'),
  waitForResult: z.boolean().default(true),
  forceApproval: z.boolean().optional(),
  whatsappReport: WhatsAppProtocolReportSchema.optional(),
});

const ApproveCommandSchema = z.object({
  patch: MacActionPayloadSchema.partial().optional(),
  waitForResult: z.boolean().default(true),
});

const PairRequestSchema = z.object({
  deviceName: z.string().max(80).optional(),
});

const SettingsSchema = z.object({
  autoApproveReplies: z.boolean(),
});

const PermissionStateEnum = z.enum(['granted', 'denied', 'unknown']);

const PermissionsSchema = z.object({
  automation: PermissionStateEnum,
  fullDiskAccess: PermissionStateEnum,
  accessibility: PermissionStateEnum,
  contacts: PermissionStateEnum,
  notes: z.array(z.string().max(300)).max(10).default([]),
  supportedInboxApps: z.array(z.string().max(120)).max(10).default([]),
  unsupportedInboxApps: z
    .array(z.object({ app: z.string().max(64), reason: z.string().max(320) }))
    .max(12)
    .default([]),
});

const IncomingMessageSchema = z.object({
  id: z.string().min(2).max(80),
  fingerprint: z.string().min(2).max(120),
  app: z.enum(['Messages', 'Mail']),
  sender: z.string().max(120),
  senderHandle: z.string().max(160),
  subject: z.string().max(200).optional(),
  preview: z.string().max(400),
  timestamp: z.string().max(60),
  unread: z.boolean().default(true),
});

const ContactMatchSchema = z.object({
  name: z.string().max(120),
  phones: z.array(z.string().max(40)).max(6).default([]),
  emails: z.array(z.string().max(120)).max(6).default([]),
});

const AgentHeartbeatSchema = z.object({
  deviceName: z.string().max(80).optional(),
  macOsVersion: z.string().max(60).optional(),
  frontmostApp: z.string().max(80).optional(),
  runningApps: z.array(z.string().max(64)).max(40).optional(),
  installedApps: z.array(z.string().max(64)).max(100).optional(),
  permissions: PermissionsSchema.optional(),
  incomingMessages: z.array(IncomingMessageSchema).max(25).optional(),
});

const AgentResultSchema = z.object({
  commandId: z.string().min(4).max(64),
  ok: z.boolean(),
  output: z.string().max(2500).default(''),
  error: z.string().max(1000).optional(),
  deliveryNote: z.string().max(400).optional(),
  contacts: z.array(ContactMatchSchema).max(12).optional(),
  whatsappReport: WhatsAppProtocolReportSchema.optional(),
  meta: AgentHeartbeatSchema.optional(),
});

function getAuthedUser(res: Response): VerifiedFirebaseUser {
  return res.locals.firebaseUser as VerifiedFirebaseUser;
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return '';
  return header.slice('Bearer '.length).trim();
}

export function createMacBridgeRouter(): Router {
  const router = Router();

  // Public, token-free companion agent script download (zero secrets embedded)
  router.get('/script.mjs', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(getMacBridgeAgentScript());
  });

  // ── Operator routes (cryptographically verified Firebase ID token required) ──

  router.get('/status', requireFirebaseUser, (_req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    res.json(macBridgeManager.getSnapshot(uid));
  });

  // Safe browser-restart reconnection: returns the owner's active in-memory bridge token strictly after Firebase verification
  router.post('/reconnect', requireFirebaseUser, (_req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    res.setHeader('Cache-Control', 'no-store');
    res.json(macBridgeManager.getReconnectToken(uid));
  });

  router.post('/pair', requireFirebaseUser, (req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    const parsed = PairRequestSchema.safeParse(req.body ?? {});
    const deviceName = parsed.success ? parsed.data.deviceName : undefined;
    const { bridgeToken, snapshot } = macBridgeManager.createPairing(uid, deviceName);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ bridgeToken, snapshot });
  });

  router.post('/revoke', requireFirebaseUser, (_req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    const snapshot = macBridgeManager.revokePairing(uid);
    res.json(snapshot);
  });

  router.post('/settings', requireFirebaseUser, (req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    const parsed = SettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid Mac Bridge settings payload.' });
      return;
    }
    res.json(macBridgeManager.setAutoApproveReplies(uid, parsed.data.autoApproveReplies));
  });

  router.post('/command', requireFirebaseUser, async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active. Resume operations before running Mac commands.',
      });
      return;
    }

    const { uid } = getAuthedUser(res);
    const parsed = EnqueueCommandSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Invalid Mac command payload.',
        details: parsed.error.flatten(),
      });
      return;
    }

    try {
      const cmd = macBridgeManager.enqueueCommand(uid, parsed.data.payload, {
        source: parsed.data.source,
        forceApproval: parsed.data.forceApproval,
        whatsappReport: parsed.data.whatsappReport,
      });

      const online = macBridgeManager.isOnline(uid);
      let finalCommand = cmd;
      if (parsed.data.waitForResult && cmd.status === 'queued' && online) {
        const settled = await macBridgeManager.waitForCompletion(uid, cmd.id, 8500);
        if (settled) finalCommand = settled;
      }

      res.json({
        command: finalCommand,
        online,
        snapshot: macBridgeManager.getSnapshot(uid),
      });
    } catch (err) {
      res.status(400).json({
        code: 'MAC_VALIDATION_ERROR',
        error: err instanceof Error ? err.message : 'Unable to queue Mac command.',
      });
    }
  });

  router.post('/command/:id/approve', requireFirebaseUser, async (req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({
        code: 'EMERGENCY_STOP_ACTIVE',
        error: 'AETHER Emergency Stop is active.',
      });
      return;
    }

    const { uid } = getAuthedUser(res);
    const commandId = String(req.params.id ?? '');
    const parsed = ApproveCommandSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid approval payload.' });
      return;
    }

    try {
      const cmd = macBridgeManager.approveCommand(uid, commandId, parsed.data.patch);
      const online = macBridgeManager.isOnline(uid);
      let finalCommand = cmd;
      if (parsed.data.waitForResult && online) {
        const settled = await macBridgeManager.waitForCompletion(uid, cmd.id, 9500);
        if (settled) finalCommand = settled;
      }
      res.json({
        command: finalCommand,
        online,
        snapshot: macBridgeManager.getSnapshot(uid),
      });
    } catch (err) {
      res.status(400).json({
        code: 'MAC_APPROVE_ERROR',
        error: err instanceof Error ? err.message : 'Unable to approve Mac command.',
      });
    }
  });

  router.post('/command/approve-latest', requireFirebaseUser, async (_req: Request, res: Response) => {
    if (emergencyStop.isHalted()) {
      res.status(423).json({ code: 'EMERGENCY_STOP_ACTIVE', error: 'Emergency Stop is active.' });
      return;
    }
    const { uid } = getAuthedUser(res);
    const cmd = macBridgeManager.approveLatestPending(uid);
    if (!cmd) {
      res.status(404).json({ code: 'NO_PENDING_COMMAND', error: 'No pending Mac reply waiting for approval.' });
      return;
    }
    const online = macBridgeManager.isOnline(uid);
    let finalCommand = cmd;
    if (online) {
      const settled = await macBridgeManager.waitForCompletion(uid, cmd.id, 9500);
      if (settled) finalCommand = settled;
    }
    res.json({ command: finalCommand, online, snapshot: macBridgeManager.getSnapshot(uid) });
  });

  router.post('/command/:id/reject', requireFirebaseUser, (req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    const commandId = String(req.params.id ?? '');
    try {
      const cmd = macBridgeManager.rejectCommand(uid, commandId);
      res.json({ command: cmd, snapshot: macBridgeManager.getSnapshot(uid) });
    } catch (err) {
      res.status(404).json({
        code: 'NOT_FOUND',
        error: err instanceof Error ? err.message : 'Mac command not found.',
      });
    }
  });

  router.post('/command/:id/local-result', requireFirebaseUser, (req: Request, res: Response) => {
    const { uid } = getAuthedUser(res);
    const commandId = String(req.params.id ?? '');
    const parsed = AgentResultSchema.safeParse({ ...(req.body ?? {}), commandId });
    if (!parsed.success) {
      res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid local result payload.' });
      return;
    }
    const updated = macBridgeManager.recordCommandResult(
      uid,
      commandId,
      parsed.data.ok,
      parsed.data.output,
      parsed.data.error,
      parsed.data.meta,
      {
        deliveryNote: parsed.data.deliveryNote,
        contacts: parsed.data.contacts,
        whatsappReport: parsed.data.whatsappReport,
        isLocalReport: true,
      },
    );
    res.json({ command: updated, snapshot: macBridgeManager.getSnapshot(uid) });
  });

  // ── Companion Agent routes (authenticated by hashed 256-bit bridge token) ──

  router.post('/agent/heartbeat', (req: Request, res: Response) => {
    const ownerId = macBridgeManager.authenticateAgentToken(extractBearerToken(req));
    if (!ownerId) {
      res.status(401).json({ code: 'INVALID_BRIDGE_TOKEN', error: 'Invalid or revoked Mac Bridge token.' });
      return;
    }
    const parsed = AgentHeartbeatSchema.safeParse(req.body ?? {});
    if (parsed.success) {
      macBridgeManager.recordHeartbeat(ownerId, parsed.data);
    }
    res.json({ ok: true, serverTime: new Date().toISOString() });
  });

  router.post('/agent/poll', async (req: Request, res: Response) => {
    const ownerId = macBridgeManager.authenticateAgentToken(extractBearerToken(req));
    if (!ownerId) {
      res.status(401).json({ code: 'INVALID_BRIDGE_TOKEN', error: 'Invalid or revoked Mac Bridge token.' });
      return;
    }
    if (emergencyStop.isHalted()) {
      res.json({ command: null, halted: true });
      return;
    }

    const parsed = AgentHeartbeatSchema.safeParse(req.body ?? {});
    if (parsed.success) {
      macBridgeManager.recordHeartbeat(ownerId, parsed.data);
    }

    const command = await macBridgeManager.waitForNextCommand(ownerId, 20_000);
    res.json({ command });
  });

  router.post('/agent/result', (req: Request, res: Response) => {
    const ownerId = macBridgeManager.authenticateAgentToken(extractBearerToken(req));
    if (!ownerId) {
      res.status(401).json({ code: 'INVALID_BRIDGE_TOKEN', error: 'Invalid or revoked Mac Bridge token.' });
      return;
    }

    const parsed = AgentResultSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'INVALID_REQUEST', error: 'Invalid agent result payload.' });
      return;
    }

    const updated = macBridgeManager.recordCommandResult(
      ownerId,
      parsed.data.commandId,
      parsed.data.ok,
      parsed.data.output,
      parsed.data.error,
      parsed.data.meta,
      {
        deliveryNote: parsed.data.deliveryNote,
        contacts: parsed.data.contacts,
        whatsappReport: parsed.data.whatsappReport,
      },
    );
    res.json({ ok: true, command: updated });
  });

  return router;
}
