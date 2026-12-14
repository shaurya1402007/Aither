import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  Inbox,
  KeyRound,
  Laptop,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  PowerOff,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { getMacBridgeAgentScript } from '../../lib/macBridgeScript';
import type {
  IncomingMessageRecord,
  MacActionPayload,
  MacCommandRecord,
  MacContactMatch,
  MacDeviceSnapshot,
  MessageReplySuggestionResponse,
} from '../../types/aether';

interface MacControlSectionProps {
  snapshot: MacDeviceSnapshot | null;
  pairingToken: string | null;
  incomingMessages: IncomingMessageRecord[];
  halted: boolean;
  busy: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onPair: () => Promise<void>;
  onRevoke: () => Promise<void>;
  onToggleAutoApprove: (enabled: boolean) => Promise<void>;
  onExecuteCommand: (payload: MacActionPayload) => Promise<MacCommandRecord | null>;
  onApproveCommand: (commandId: string, patch?: Partial<MacActionPayload>) => Promise<void>;
  onRejectCommand: (commandId: string) => Promise<void>;
  onSuggestMessageReply: (
    msg: IncomingMessageRecord,
    tone?: 'natural' | 'polite' | 'brief' | 'professional',
  ) => Promise<MessageReplySuggestionResponse | null>;
  onDismissIncomingMessage: (fingerprint: string) => void;
  onSearchContacts: (query: string) => Promise<MacContactMatch[]>;
}

interface QuickMacApp {
  name: string;
  label: string;
  deepLink?: string;
}

const QUICK_MAC_APPS: QuickMacApp[] = [
  { name: 'WhatsApp', label: 'WhatsApp', deepLink: 'whatsapp://' },
  { name: 'Messages', label: 'Messages', deepLink: 'sms:' },
  { name: 'Mail', label: 'Apple Mail', deepLink: 'mailto:' },
  { name: 'Slack', label: 'Slack', deepLink: 'slack://' },
  { name: 'Safari', label: 'Safari' },
  { name: 'Google Chrome', label: 'Chrome' },
  { name: 'Visual Studio Code', label: 'VS Code', deepLink: 'vscode://' },
  { name: 'Spotify', label: 'Spotify', deepLink: 'spotify://' },
  { name: 'Notes', label: 'Apple Notes', deepLink: 'notes://' },
  { name: 'Discord', label: 'Discord', deepLink: 'discord://' },
  { name: 'Telegram', label: 'Telegram', deepLink: 'tg://' },
  { name: 'Finder', label: 'Finder' },
];

type ReplyChannel = 'reply_whatsapp' | 'reply_messages' | 'reply_mail' | 'reply_app';

const QUICK_REPLY_PRESETS = [
  "Hey, I'll be there in 10 minutes!",
  'Got it, thanks — checking this right now.',
  'In a meeting right now, will call you back shortly.',
];

function encodeScriptToBase64(scriptText: string): string {
  const bytes = new TextEncoder().encode(scriptText);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function MacControlSection({
  snapshot,
  pairingToken,
  incomingMessages,
  halted,
  busy,
  error,
  onRefresh,
  onPair,
  onRevoke,
  onToggleAutoApprove,
  onExecuteCommand,
  onApproveCommand,
  onRejectCommand,
  onSuggestMessageReply,
  onDismissIncomingMessage,
  onSearchContacts,
}: MacControlSectionProps) {
  const [customApp, setCustomApp] = useState('');
  const [channel, setChannel] = useState<ReplyChannel>('reply_whatsapp');
  const [targetAppName, setTargetAppName] = useState('Slack');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [autoSend, setAutoSend] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedServiceCmd, setCopiedServiceCmd] = useState(false);
  const [copiedUninstallCmd, setCopiedUninstallCmd] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editingCommandId, setEditingCommandId] = useState<string | null>(null);
  const [editedMessage, setEditedMessage] = useState('');

  // Intelligent Message Assistant state
  const [privacyMask, setPrivacyMask] = useState(true);
  const [revealedFingerprints, setRevealedFingerprints] = useState<Record<string, boolean>>({});
  const [suggestingId, setSuggestingId] = useState<string | null>(null);
  const [suggestionsByFp, setSuggestionsByFp] = useState<Record<string, MessageReplySuggestionResponse>>({});
  const [editingReplyFp, setEditingReplyFp] = useState<string | null>(null);
  const [draftReplyText, setDraftReplyText] = useState('');

  // Contact disambiguation state
  const [searchingContacts, setSearchingContacts] = useState(false);
  const [contactMatches, setContactMatches] = useState<MacContactMatch[]>([]);
  const [contactNotice, setContactNotice] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isOnline = Boolean(snapshot?.online);
  const isPaired = Boolean(snapshot?.paired);
  const pendingCommands = (snapshot?.commands ?? []).filter(
    (c) => c.status === 'awaiting_approval',
  );
  const historyCommands = (snapshot?.commands ?? []).filter(
    (c) => c.status !== 'awaiting_approval',
  );
  const visibleIncoming = incomingMessages.filter((m) => !m.dismissed);

  const scriptBase64 = pairingToken ? encodeScriptToBase64(getMacBridgeAgentScript()) : '';

  // Foreground 1-line Terminal command (stops any old bridge process on port 4789, zero curl, zero download)
  const oneLineTerminalCommand = pairingToken
    ? `pkill -f '.aether-mac-bridge.mjs' 2>/dev/null || true; sleep 0.3; node -e "const fs=require('fs'),os=require('os');fs.writeFileSync(os.homedir()+'/.aether-mac-bridge.mjs',Buffer.from('${scriptBase64}','base64'))" && AETHER_SERVER_URL="${origin}" AETHER_ALLOWED_ORIGIN="${origin}" AETHER_BRIDGE_TOKEN="${pairingToken}" AETHER_LOCAL_PORT="4789" node ~/.aether-mac-bridge.mjs`
    : '';

  // Persistent macOS LaunchAgent installer using macOS Keychain (zero plaintext secret in .plist)
  const persistentLaunchAgentCommand = pairingToken
    ? `pkill -f '.aether-mac-bridge.mjs' 2>/dev/null || true; sleep 0.3; security add-generic-password -U -a "$USER" -s "aether-mac-bridge" -w "${pairingToken}" && node -e "const fs=require('fs'),os=require('os'),p=require('path');const h=os.homedir();fs.writeFileSync(p.join(h,'.aether-mac-bridge.mjs'),Buffer.from('${scriptBase64}','base64'));const la=p.join(h,'Library','LaunchAgents');fs.mkdirSync(la,{recursive:true});const plist=['<?xml version=\"1.0\" encoding=\"UTF-8\"?>','<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">','<plist version=\"1.0\"><dict>','<key>Label</key><string>com.aether.macbridge</string>','<key>ProgramArguments</key><array><string>'+process.execPath+'</string><string>'+p.join(h,'.aether-mac-bridge.mjs')+'</string></array>','<key>EnvironmentVariables</key><dict><key>AETHER_SERVER_URL</key><string>${origin}</string><key>AETHER_ALLOWED_ORIGIN</key><string>${origin}</string><key>AETHER_LOCAL_PORT</key><string>4789</string><key>AETHER_KEYCHAIN_SERVICE</key><string>aether-mac-bridge</string></dict>','<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>','<key>StandardOutPath</key><string>/tmp/aether-mac-bridge.log</string>','<key>StandardErrorPath</key><string>/tmp/aether-mac-bridge.err.log</string>','</dict></plist>'].join('\\n');fs.writeFileSync(p.join(la,'com.aether.macbridge.plist'),plist);" && launchctl unload "$HOME/Library/LaunchAgents/com.aether.macbridge.plist" 2>/dev/null || true; launchctl load -w "$HOME/Library/LaunchAgents/com.aether.macbridge.plist" && echo "AETHER Persistent Background Service installed with macOS Keychain!"`
    : '';

  const uninstallLaunchAgentCommand =
    'launchctl unload -w "$HOME/Library/LaunchAgents/com.aether.macbridge.plist" 2>/dev/null; pkill -f ".aether-mac-bridge.mjs" 2>/dev/null || true; rm -f "$HOME/Library/LaunchAgents/com.aether.macbridge.plist"; security delete-generic-password -a "$USER" -s "aether-mac-bridge" 2>/dev/null; echo "AETHER Background Service removed."';

  const copyText = async (
    text: string,
    onDone: () => void,
    successMsg: string,
  ) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onDone();
      setFeedback(successMsg);
    } catch {
      setFeedback('Unable to access clipboard automatically — click Download .command instead.');
    }
  };

  const handleDownloadLauncher = () => {
    if (!pairingToken) return;
    setFeedback(null);
    const bridgeScript = getMacBridgeAgentScript();
    const launcher = [
      '#!/bin/bash',
      'set -e',
      'clear',
      'echo "Starting AETHER Mac Companion Bridge..."',
      'pkill -f ".aether-mac-bridge.mjs" 2>/dev/null || true',
      'sleep 0.3',
      'if ! command -v node >/dev/null 2>&1; then',
      '  echo "Node.js 18+ is required. Install it from https://nodejs.org or via: brew install node"',
      '  read -p "Press Enter to close..."',
      '  exit 1',
      'fi',
      "cat << 'AETHER_BRIDGE_EOF' > \"$HOME/.aether-mac-bridge.mjs\"",
      bridgeScript,
      'AETHER_BRIDGE_EOF',
      `export AETHER_SERVER_URL="${origin}"`,
      `export AETHER_ALLOWED_ORIGIN="${origin}"`,
      `export AETHER_BRIDGE_TOKEN="${pairingToken}"`,
      'export AETHER_LOCAL_PORT="4789"',
      'node "$HOME/.aether-mac-bridge.mjs"',
      '',
    ].join('\n');

    const blob = new Blob([launcher], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'AetherMacBridge.command';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setFeedback(
      'Downloaded AetherMacBridge.command. Run in Terminal: chmod +x ~/Downloads/AetherMacBridge.command && ~/Downloads/AetherMacBridge.command',
    );
  };

  const handleOpenApp = async (app: QuickMacApp) => {
    setFeedback(null);
    if (!isOnline && app.deepLink) {
      const anchor = document.createElement('a');
      anchor.href = app.deepLink;
      anchor.rel = 'noopener noreferrer';
      anchor.click();
      setFeedback(
        `Triggered native macOS link (${app.deepLink}). Connect the Mac Bridge above for full app launching and hands-free replies.`,
      );
      return;
    }
    const result = await onExecuteCommand({ action: 'open_app', appName: app.name });
    if (result) {
      setFeedback(
        result.result ||
          (isOnline
            ? `Dispatched open command for ${app.label}.`
            : `Queued "${app.label}" — run the 1-line Mac Bridge command above to execute on your Mac.`),
      );
    }
  };

  const handleOpenCustomApp = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customApp.trim();
    if (!cleaned) return;
    setFeedback(null);
    const result = await onExecuteCommand({ action: 'open_app', appName: cleaned });
    if (result) {
      setCustomApp('');
      setFeedback(
        result.result ||
          (isOnline
            ? `Opened ${cleaned} on your Mac.`
            : `Queued "${cleaned}" — start the Mac Bridge above to launch it on your Mac.`),
      );
    }
  };

  const handleLookupContacts = async () => {
    const q = recipient.trim();
    if (!q || !isOnline) return;
    setSearchingContacts(true);
    setContactNotice(null);
    try {
      const matches = await onSearchContacts(q);
      setContactMatches(matches);
      if (matches.length === 0) {
        setContactNotice(`No Apple Contacts found matching "${q}".`);
      } else if (matches.length > 1) {
        setContactNotice(`Found ${matches.length} contacts matching "${q}" — pick the exact person below before sending.`);
      } else {
        setContactNotice(`Matched contact: ${matches[0].name}. Select a phone or email below.`);
      }
    } finally {
      setSearchingContacts(false);
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    if (channel !== 'reply_app' && !recipient.trim()) return;
    setFeedback(null);

    const payload: MacActionPayload = {
      action: channel,
      appName: channel === 'reply_app' ? targetAppName.trim() || 'Slack' : undefined,
      recipient: recipient.trim() || undefined,
      subject: channel === 'reply_mail' ? subject.trim() || 'Re: Follow-up' : undefined,
      message: message.trim(),
      autoSend,
    };

    const result = await onExecuteCommand(payload);
    if (result) {
      if (channel === 'reply_whatsapp') {
        const wa = result.whatsappReport;
        if (result.status === 'awaiting_approval') {
          setMessage('');
          setContactMatches([]);
          setFeedback(
            `${wa?.outcome || 'MESSAGE TYPED — NOT SENT'}: Verified in WhatsApp input field for ${wa?.recipientVerified || recipient.trim()}. Confirm below before sending.`,
          );
        } else {
          setFeedback(
            `${wa?.outcome || 'MESSAGE FAILED'}: ${wa?.failureReason || result.error || result.result || 'Could not type and verify WhatsApp message.'}`,
          );
        }
      } else {
        setMessage('');
        setContactMatches([]);
        if (result.status === 'awaiting_approval') {
          setFeedback('Reply queued for your explicit confirmation below before sending on your Mac.');
        } else if (result.status === 'completed') {
          setFeedback(
            [result.result || 'Reply executed on your Mac.', result.deliveryNote]
              .filter(Boolean)
              .join(' — '),
          );
        } else if (!isOnline) {
          setFeedback('Reply queued — connect your Mac Bridge above to deliver it.');
        }
      }
    }
  };

  const handleRequestSuggestions = async (
    msg: IncomingMessageRecord,
    tone: 'natural' | 'polite' | 'brief' | 'professional' = 'natural',
  ) => {
    setSuggestingId(msg.fingerprint);
    try {
      const res = await onSuggestMessageReply(msg, tone);
      if (res) {
        setSuggestionsByFp((prev) => ({ ...prev, [msg.fingerprint]: res }));
      }
    } finally {
      setSuggestingId(null);
    }
  };

  const handleQueueReplyForIncoming = async (msg: IncomingMessageRecord, text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    const payload: MacActionPayload =
      msg.app === 'Mail'
        ? {
            action: 'reply_mail',
            recipient: msg.senderHandle || msg.sender,
            subject: msg.subject ? (msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`) : 'Re: Follow-up',
            message: cleanText,
            autoSend: true,
          }
        : {
            action: 'reply_messages',
            recipient: msg.senderHandle || msg.sender,
            message: cleanText,
            autoSend: true,
          };

    const result = await onExecuteCommand(payload);
    setEditingReplyFp(null);
    if (result?.status === 'awaiting_approval') {
      setFeedback(`Prepared ${msg.app} reply to ${msg.sender}. Confirm in the Pending Confirmation card below to send.`);
    } else if (result?.status === 'completed') {
      setFeedback(result.result || `Reply handed to ${msg.app}.`);
      onDismissIncomingMessage(msg.fingerprint);
    }
  };

  const permBadge = (state?: 'granted' | 'denied' | 'unknown') => {
    if (state === 'granted') {
      return <span className="text-[11px] font-mono text-emerald-500">granted</span>;
    }
    if (state === 'denied') {
      return <span className="text-[11px] font-mono text-rose-500 font-semibold">denied</span>;
    }
    return <span className="text-[11px] font-mono text-slate-500">not checked</span>;
  };

  const whatsappOutcomeStyle = (outcome: string) => {
    switch (outcome) {
      case 'MESSAGE READ':
        return 'bg-sky-500/20 text-sky-400 border-sky-500/40';
      case 'MESSAGE DELIVERED':
        return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40';
      case 'MESSAGE SENT — DELIVERY NOT CONFIRMED':
        return 'bg-amber-500/20 text-amber-400 border-amber-500/40';
      case 'MESSAGE TYPED — NOT SENT':
        return 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40';
      default:
        return 'bg-rose-500/20 text-rose-400 border-rose-500/40';
    }
  };

  const formatTickStatus = (tickStatus?: string) => {
    switch (tickStatus) {
      case 'blue_ticks_read':
        return 'Blue ticks (Read)';
      case 'two_ticks_delivered':
        return 'Two ticks (Delivered)';
      case 'one_tick_sent':
        return 'One tick (Sent to server)';
      case 'clock_pending':
        return 'Clock (Pending)';
      case 'unavailable':
        return 'Tick inspection unavailable';
      default:
        return 'Not sent yet';
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8 space-y-6">
      {/* Header & Live Connection Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className="text-xl sm:text-2xl font-semibold text-slate-950 tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Mac Control & Message Assistant
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Monitor supported incoming macOS messages with AI reply suggestions, disambiguate Apple Contacts, launch apps, and send confirmed replies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="glass-control px-3.5 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium">
            <span
              className={`w-2 h-2 rounded-full ${
                isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            />
            <span className="text-slate-900">
              {isOnline
                ? `${snapshot?.deviceName || 'Mac'} · ${snapshot?.connectionMode === 'local_direct' ? 'Local Direct' : 'Connected'}`
                : isPaired
                  ? 'Bridge Disconnected · Waiting'
                  : 'Mac Not Connected'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={busy}
            className="glass-control inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-slate-800 hover:text-slate-950 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          {isPaired && (
            <button
              type="button"
              onClick={() => void onRevoke()}
              disabled={busy}
              className="glass-control inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-rose-700 hover:text-rose-900 disabled:opacity-50"
            >
              <PowerOff className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          )}
        </div>
      </div>

      {/* Disconnection warning if paired previously but Mac Bridge is offline */}
      {isPaired && !isOnline && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Mac Bridge Disconnected:</span> AETHER will never mark Mac actions as completed while offline. Start the bridge below (or install the persistent macOS LaunchAgent so it stays online across restarts).
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 flex items-center justify-between gap-3">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-full hover:bg-white/10"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── MODULE 1: INTELLIGENT MESSAGE ASSISTANT (LIVE INBOX) ── */}
      <section className="glass-surface rounded-[24px] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl glass-control flex items-center justify-center shrink-0">
              <Inbox className="w-4 h-4 text-sky-600" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-950">
                Intelligent Message Assistant ({visibleIncoming.length})
              </h2>
              <p className="text-xs text-slate-600">
                Live deduplicated notifications from permitted macOS sources (Apple Messages &amp; Apple Mail) with AI context analysis and draft replies.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPrivacyMask((v) => !v)}
              className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
            >
              {privacyMask ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{privacyMask ? 'Privacy Mask On' : 'Previews Visible'}</span>
            </button>
            <button
              type="button"
              disabled={!isOnline || busy || halted}
              onClick={() => void onExecuteCommand({ action: 'poll_messages' })}
              className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800 disabled:opacity-45"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Check Inbox Now</span>
            </button>
          </div>
        </div>

        {visibleIncoming.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-center space-y-1.5">
            <div className="text-xs font-semibold text-slate-800">
              {isOnline
                ? 'No new supported incoming messages detected'
                : 'Connect your Mac Bridge to monitor Apple Messages & Apple Mail'}
            </div>
            <p className="text-[11px] text-slate-500 max-w-xl mx-auto">
              AETHER never simulates fake messages. When connected, unread Apple Mail messages (when Mail is open) and incoming iMessages (when Terminal/node has Full Disk Access) appear here automatically without duplicates.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleIncoming.map((msg) => {
              const isRevealed = !privacyMask || Boolean(revealedFingerprints[msg.fingerprint]);
              const aiResult = suggestionsByFp[msg.fingerprint];
              const isEditingThis = editingReplyFp === msg.fingerprint;

              return (
                <div
                  key={msg.fingerprint}
                  className="glass-control rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600">
                          {msg.app}
                        </span>
                        <span className="text-sm font-semibold text-slate-950 truncate">
                          {msg.sender}
                        </span>
                        {msg.senderHandle && msg.senderHandle !== msg.sender && (
                          <span className="text-[11px] font-mono text-slate-500 truncate">
                            {msg.senderHandle}
                          </span>
                        )}
                      </div>
                      {msg.subject && (
                        <div className="text-xs font-medium text-slate-800 mt-1">
                          Subject: {msg.subject}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-slate-500">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDismissIncomingMessage(msg.fingerprint)}
                        className="p-1 rounded-full text-slate-500 hover:text-slate-900"
                        title="Dismiss notification"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Privacy-protected message preview */}
                  <div
                    onClick={() =>
                      setRevealedFingerprints((prev) => ({
                        ...prev,
                        [msg.fingerprint]: !prev[msg.fingerprint],
                      }))
                    }
                    className={`rounded-xl bg-black/30 border border-white/10 px-3.5 py-2.5 text-xs text-slate-800 cursor-pointer transition-all ${
                      isRevealed ? '' : 'blur-sm select-none hover:blur-none'
                    }`}
                    title={isRevealed ? 'Click to mask' : 'Click to reveal message preview'}
                  >
                    {msg.preview}
                  </div>

                  {/* AI Understanding & Reply Suggestions */}
                  {aiResult && (
                    <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-sky-700">
                          Context: {aiResult.intentSummary}
                        </span>
                        <span className="font-mono text-slate-600">
                          urgency: {aiResult.urgency}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {aiResult.suggestions.map((sug, idx) => (
                          <div
                            key={`${msg.fingerprint}-sug-${idx}`}
                            className="rounded-xl bg-black/30 border border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-500">
                                {sug.label}
                              </span>
                              <p className="text-xs text-slate-900 mt-0.5">{sug.text}</p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busy || halted}
                                onClick={() => void handleQueueReplyForIncoming(msg, sug.text)}
                                className="px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                              >
                                Approve & Queue
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReplyFp(msg.fingerprint);
                                  setDraftReplyText(sug.text);
                                }}
                                className="glass-control px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-800"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {isEditingThis && (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={draftReplyText}
                        onChange={(e) => setDraftReplyText(e.target.value)}
                        className="w-full glass-input rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!draftReplyText.trim() || busy || halted}
                          onClick={() => void handleQueueReplyForIncoming(msg, draftReplyText)}
                          className="px-3.5 py-1.5 rounded-full bg-slate-900 text-white text-xs font-semibold"
                        >
                          Queue Edited Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingReplyFp(null)}
                          className="glass-control px-3 py-1.5 rounded-full text-xs text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={suggestingId === msg.fingerprint || halted}
                      onClick={() => void handleRequestSuggestions(msg, 'natural')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {suggestingId === msg.fingerprint ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{aiResult ? 'Regenerate Replies' : 'Understand & Suggest Reply'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={suggestingId === msg.fingerprint || halted}
                      onClick={() => void handleRequestSuggestions(msg, 'polite')}
                      className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                    >
                      Draft Polite Reply
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingReplyFp(msg.fingerprint);
                        setDraftReplyText('');
                      }}
                      className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                    >
                      Custom Reply
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Pending Reply Approvals (Confirmation Gate BEFORE External Send) */}
      {pendingCommands.length > 0 && (
        <section className="glass-surface rounded-[24px] p-5 sm:p-6 space-y-4 border border-amber-500/35">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-950">
                Confirm Before Sending ({pendingCommands.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              Verify recipient, app, and exact text before external delivery
            </span>
          </div>

          <div className="space-y-3">
            {pendingCommands.map((cmd) => {
              const isEditing = editingCommandId === cmd.id;
              return (
                <div key={cmd.id} className="glass-control rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-950">{cmd.summary}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        App: {cmd.payload.appName || cmd.action} · Recipient: {cmd.payload.recipient || 'Active chat'} · Source: {cmd.source} · {cmd.payload.autoSend ? 'Will submit' : 'Draft only'}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-amber-600">awaiting_confirmation</span>
                  </div>

                  {cmd.whatsappReport && (
                    <div className="rounded-xl border border-white/15 bg-black/35 p-3 space-y-2 text-[11px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`font-mono font-semibold px-2.5 py-0.5 rounded-full border ${whatsappOutcomeStyle(
                            cmd.whatsappReport.outcome,
                          )}`}
                        >
                          {cmd.whatsappReport.outcome}
                        </span>
                        <span className="text-slate-500 font-mono">
                          {cmd.whatsappReport.recipientMatchConfirmed
                            ? `Verified Chat: ${cmd.whatsappReport.recipientVerified || cmd.whatsappReport.recipientRequested}`
                            : cmd.whatsappReport.recipientVerified
                              ? `Header Warning: "${cmd.whatsappReport.recipientVerified}" ≠ "${cmd.whatsappReport.recipientRequested}"`
                              : `Chat Opened: ${cmd.whatsappReport.recipientRequested}`}
                        </span>
                      </div>

                      {!cmd.whatsappReport.recipientMatchConfirmed && cmd.whatsappReport.recipientVerified && (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-amber-300">
                          Verify recipient identity in WhatsApp before approving: open chat header reads “{cmd.whatsappReport.recipientVerified}”.
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {cmd.whatsappReport.steps.slice(0, 6).map((st) => (
                          <div
                            key={`${cmd.id}-st-${st.step}`}
                            className="flex items-start gap-1.5 text-[11px] text-slate-700"
                          >
                            <span
                              className={`font-mono font-semibold shrink-0 ${
                                st.status === 'done'
                                  ? 'text-emerald-400'
                                  : st.status === 'failed'
                                    ? 'text-rose-400'
                                    : st.status === 'unavailable'
                                      ? 'text-amber-400'
                                      : 'text-slate-500'
                              }`}
                            >
                              S{st.step}
                            </span>
                            <span className="truncate" title={st.detail}>
                              {st.label}: {st.detail}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {cmd.payload.message &&
                    (isEditing ? (
                      <textarea
                        value={editedMessage}
                        onChange={(e) => setEditedMessage(e.target.value)}
                        rows={3}
                        className="w-full rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-slate-950 focus:outline-none"
                      />
                    ) : (
                      <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-xs text-slate-800 whitespace-pre-wrap">
                        {cmd.payload.message}
                      </div>
                    ))}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || halted}
                      onClick={async () => {
                        await onApproveCommand(
                          cmd.id,
                          isEditing ? { message: editedMessage.trim() } : undefined,
                        );
                        setEditingCommandId(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-45"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        {cmd.action === 'whatsapp_send'
                          ? 'Approve & Send in WhatsApp (Step 4–5)'
                          : 'Confirm & Send on Mac'}
                      </span>
                    </button>

                    {!isEditing && cmd.payload.message && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCommandId(cmd.id);
                          setEditedMessage(cmd.payload.message ?? '');
                        }}
                        className="glass-control px-3.5 py-1.5 rounded-full text-xs font-medium text-slate-800"
                      >
                        Edit Message
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRejectCommand(cmd.id)}
                      className="glass-control inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium text-rose-700"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel (Leave Unsent)</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Mac Bridge Pairing, Background Service & Security */}
      <section className="glass-surface rounded-[24px] p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl glass-control flex items-center justify-center shrink-0">
              <Laptop className="w-5 h-5 text-slate-900" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-950">
                AETHER Mac Companion Bridge v2
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
                Zero-dependency local bridge over loopback (`127.0.0.1:4789`) + HTTPS relay. Supports instant Terminal run OR persistent macOS LaunchAgent background service backed by macOS Keychain.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void onPair()}
            disabled={busy || halted}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-all disabled:opacity-45 shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{pairingToken ? 'Regenerate Pairing Key' : 'Pair This Mac'}</span>
          </button>
        </div>

        {isOnline && snapshot && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="glass-control rounded-2xl px-4 py-3">
              <div className="text-[11px] text-slate-500">Device</div>
              <div className="text-sm font-medium text-slate-950 mt-0.5 truncate">
                {snapshot.deviceName} {snapshot.macOsVersion ? `· ${snapshot.macOsVersion}` : ''}
              </div>
            </div>
            <div className="glass-control rounded-2xl px-4 py-3">
              <div className="text-[11px] text-slate-500">Frontmost App</div>
              <div className="text-sm font-medium text-slate-950 mt-0.5 truncate">
                {snapshot.frontmostApp || 'Synced'}
              </div>
            </div>
            <div className="glass-control rounded-2xl px-4 py-3">
              <div className="text-[11px] text-slate-500">Running / Installed</div>
              <div className="text-sm font-mono font-medium text-slate-950 mt-0.5">
                {snapshot.runningApps.length} open · {snapshot.installedApps.length || '—'} apps
              </div>
            </div>
          </div>
        )}

        {pairingToken && (
          <div className="rounded-2xl border border-white/15 bg-black/40 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-950">
                <Terminal className="w-4 h-4 text-sky-600" />
                <span>Connect Your Mac (Instant or Persistent Background Service)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      oneLineTerminalCommand,
                      () => {
                        setCopiedCmd(true);
                        setTimeout(() => setCopiedCmd(false), 2500);
                      },
                      'Copied 1-Line Terminal Command! Paste in macOS Terminal and press Enter.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCmd ? 'Copied! Paste in Terminal' : 'Copy 1-Line Terminal Command'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      persistentLaunchAgentCommand,
                      () => {
                        setCopiedServiceCmd(true);
                        setTimeout(() => setCopiedServiceCmd(false), 2500);
                      },
                      'Copied Persistent LaunchAgent Installer! Paste in Terminal — stores your key in macOS Keychain and auto-starts on login.',
                    )
                  }
                  className="glass-control inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-emerald-700"
                >
                  {copiedServiceCmd ? <Check className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>{copiedServiceCmd ? 'Copied Service Installer!' : 'Install Background Service (Keychain)'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadLauncher}
                  className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-900"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .command</span>
                </button>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 space-y-1">
              <div>• <strong className="text-slate-700">1-Line Command:</strong> Runs directly in Terminal (press Ctrl+C to stop).</div>
              <div>• <strong className="text-slate-700">Background Service (Recommended):</strong> Stores token securely in <strong className="text-slate-700">macOS Keychain</strong> (zero plaintext secret in `.plist`) and installs a `launchd` LaunchAgent so AETHER reconnects automatically after browser or Mac restarts.</div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
              <span className="text-[11px] text-slate-500">
                Need to remove the persistent LaunchAgent &amp; Keychain entry later?
              </span>
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    uninstallLaunchAgentCommand,
                    () => {
                      setCopiedUninstallCmd(true);
                      setTimeout(() => setCopiedUninstallCmd(false), 2200);
                    },
                    'Copied LaunchAgent uninstall command.',
                  )
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-500"
              >
                <Trash2 className="w-3 h-3" />
                <span>{copiedUninstallCmd ? 'Copied Uninstall Command' : 'Copy Uninstall Service Command'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Confirmation Gate Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-slate-950">
                External Message Confirmation Gate
              </div>
              <div className="text-[11px] text-slate-500">
                Keep Approval Gate On (recommended) so AETHER always shows the recipient and exact message and waits for your confirmation before sending.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onToggleAutoApprove(!snapshot?.autoApproveReplies)}
            disabled={busy || halted}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              snapshot?.autoApproveReplies
                ? 'bg-emerald-500/20 text-emerald-700 border border-emerald-500/40'
                : 'glass-control text-slate-800'
            }`}
          >
            {snapshot?.autoApproveReplies ? 'Auto-Send On' : 'Confirmation Gate On'}
          </button>
        </div>
      </section>

      {/* Main 2-Column Workspace: Launch Apps + Reply Composer with Contact Disambiguation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 glass-surface rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AppWindow className="w-4 h-4 text-sky-600" />
              <h2 className="text-sm sm:text-base font-semibold text-slate-950">
                Open External Mac Apps
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              {isOnline ? 'Live Mac Bridge' : 'Deep-link fallback'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {QUICK_MAC_APPS.map((app) => (
              <button
                key={app.name}
                type="button"
                disabled={busy || halted}
                onClick={() => void handleOpenApp(app)}
                className="glass-control rounded-2xl px-3.5 py-3 text-left flex items-center justify-between gap-2 hover:border-sky-400/50 transition-all disabled:opacity-45"
              >
                <span className="text-xs font-medium text-slate-900 truncate">{app.label}</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>
            ))}
          </div>

          <form onSubmit={handleOpenCustomApp} className="flex items-center gap-2 pt-2">
            <input
              type="text"
              value={customApp}
              onChange={(e) => setCustomApp(e.target.value)}
              disabled={busy || halted}
              placeholder="Open any other Mac app (e.g. Figma, Notion, Cursor)..."
              className="flex-1 glass-input rounded-full px-4 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!customApp.trim() || busy || halted}
              className="px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-45 shrink-0"
            >
              Launch
            </button>
          </form>
        </section>

        {/* Right: Reply Composer with Real Contact Disambiguation */}
        <section className="lg:col-span-6 glass-surface rounded-[24px] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-sky-600" />
            <h2 className="text-sm sm:text-base font-semibold text-slate-950">
              Compose & Send Reply on Mac
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'reply_whatsapp', label: 'WhatsApp', icon: MessageCircle },
                { id: 'reply_messages', label: 'iMessage', icon: MessageSquare },
                { id: 'reply_mail', label: 'Apple Mail', icon: Mail },
                { id: 'reply_app', label: 'Slack / Other App', icon: AppWindow },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = channel === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setChannel(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                    active ? 'bg-slate-900 text-white' : 'glass-control text-slate-700 hover:text-slate-950'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSendReply} className="space-y-3">
            {channel === 'reply_app' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Target Mac App
                </label>
                <input
                  type="text"
                  value={targetAppName}
                  onChange={(e) => setTargetAppName(e.target.value)}
                  placeholder="Slack, Discord, Telegram, Notion..."
                  className="w-full glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                {channel === 'reply_mail'
                  ? 'Recipient Email'
                  : channel === 'reply_whatsapp'
                    ? 'Contact Name or Phone Number'
                    : channel === 'reply_messages'
                      ? 'Contact Name, Phone, or Apple ID'
                      : 'Channel / Contact Name (optional)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder={
                    channel === 'reply_mail'
                      ? 'alex@company.com'
                      : channel === 'reply_whatsapp'
                        ? 'Rahul or +919876543210'
                        : channel === 'reply_messages'
                          ? 'Mom or +14155550199'
                          : '#engineering or @alex'
                  }
                  className="flex-1 glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!recipient.trim() || !isOnline || searchingContacts}
                  onClick={() => void handleLookupContacts()}
                  className="glass-control inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-800 disabled:opacity-45 shrink-0"
                  title="Search Apple Contacts to disambiguate"
                >
                  {searchingContacts ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Contacts</span>
                </button>
              </div>
            </div>

            {contactNotice && (
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 space-y-2 text-xs">
                <div className="text-sky-700 font-medium">{contactNotice}</div>
                {contactMatches.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {contactMatches.map((c, idx) => (
                      <div key={`${c.name}-${idx}`} className="flex flex-wrap gap-1">
                        {c.phones.map((ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() => {
                              setRecipient(ph);
                              setContactMatches([]);
                              setContactNotice(`Selected ${c.name} (${ph}).`);
                            }}
                            className="glass-control inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-slate-900"
                          >
                            <UserCheck className="w-3 h-3 text-emerald-500" />
                            <span>{c.name} · {ph}</span>
                          </button>
                        ))}
                        {c.emails.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              setRecipient(em);
                              setContactMatches([]);
                              setContactNotice(`Selected ${c.name} (${em}).`);
                            }}
                            className="glass-control inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-slate-900"
                          >
                            <Mail className="w-3 h-3 text-sky-500" />
                            <span>{c.name} · {em}</span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {channel === 'reply_mail' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Subject</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Re: Project update"
                  className="w-full glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Reply Message
              </label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Type your reply or tap a quick preset..."
                className="w-full glass-input rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none resize-none"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {QUICK_REPLY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMessage(preset)}
                    className="glass-control px-2.5 py-1 rounded-full text-[11px] text-slate-700 hover:text-slate-950"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              {channel === 'reply_whatsapp' ? (
                <div className="text-[11px] text-slate-500">
                  6-Step Verified Protocol: opens chat, types &amp; verifies input first, then asks your approval before sending.
                </div>
              ) : (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSend}
                    onChange={(e) => setAutoSend(e.target.checked)}
                    className="rounded border-slate-400"
                  />
                  <span>Send automatically after confirmation</span>
                </label>
              )}

              <button
                type="submit"
                disabled={
                  busy ||
                  halted ||
                  !message.trim() ||
                  (channel !== 'reply_app' && !recipient.trim())
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {channel === 'reply_whatsapp'
                    ? 'Step 1–2: Type & Verify in WhatsApp'
                    : snapshot?.autoApproveReplies
                      ? 'Send on Mac'
                      : 'Review & Confirm Send'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* macOS Permissions & Supported vs Unsupported Apps Transparency Card */}
      <section className="glass-surface rounded-[24px] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-sky-600" />
          <h2 className="text-sm sm:text-base font-semibold text-slate-950">
            macOS Permissions &amp; Integration Limitations
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="glass-control rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Automation</div>
            <div className="mt-0.5">{permBadge(snapshot?.permissions?.automation)}</div>
          </div>
          <div className="glass-control rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Full Disk Access</div>
            <div className="mt-0.5">{permBadge(snapshot?.permissions?.fullDiskAccess)}</div>
          </div>
          <div className="glass-control rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Accessibility</div>
            <div className="mt-0.5">{permBadge(snapshot?.permissions?.accessibility)}</div>
          </div>
          <div className="glass-control rounded-2xl px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Apple Contacts</div>
            <div className="mt-0.5">{permBadge(snapshot?.permissions?.contacts)}</div>
          </div>
        </div>

        {snapshot?.permissions?.notes && snapshot.permissions.notes.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1 text-xs text-amber-900">
            {snapshot.permissions.notes.map((note, idx) => (
              <div key={idx}>• {note}</div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-1.5">
            <div className="font-semibold text-emerald-700">Live Incoming Monitoring Supported</div>
            <ul className="space-y-1 text-slate-700 list-disc pl-4">
              <li>Apple Messages / iMessage (read-only SQLite when Full Disk Access is granted)</li>
              <li>Apple Mail (unread inbox messages when Mail.app is open &amp; Automation is granted)</li>
            </ul>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 space-y-1.5">
            <div className="font-semibold text-slate-800">Open + Confirmed Reply Only (No Local Inbox API)</div>
            <ul className="space-y-1 text-slate-600 list-disc pl-4">
              <li>WhatsApp Desktop, Slack, Discord, and Telegram are sandboxed on macOS and do not expose incoming message streams to local AppleScript. AETHER will never bypass app security or fake incoming messages.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* External Mac Action Audit Log */}
      <section className="glass-surface rounded-[24px] p-5 sm:p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-950">External Mac Action Audit History</h2>
          <span className="text-[11px] font-mono text-slate-500">
            {historyCommands.length} recorded
          </span>
        </div>

        {historyCommands.length === 0 ? (
          <p className="text-xs text-slate-500">
            No Mac commands executed yet. Try opening an app or testing a reply above.
          </p>
        ) : (
          <div className="divide-y divide-white/10">
            {historyCommands.slice(0, 12).map((cmd) => (
              <div key={cmd.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {cmd.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : cmd.status === 'failed' || cmd.status === 'rejected' ? (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-950">{cmd.summary}</span>
                      {cmd.whatsappReport && (
                        <span
                          className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${whatsappOutcomeStyle(
                            cmd.whatsappReport.outcome,
                          )}`}
                        >
                          {cmd.whatsappReport.outcome}
                        </span>
                      )}
                    </div>
                    {cmd.whatsappReport && (
                      <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                        <span>
                          Status indicator: <strong>{formatTickStatus(cmd.whatsappReport.tickStatus)}</strong>
                        </span>
                        {cmd.whatsappReport.recipientVerified && (
                          <span>· Chat: {cmd.whatsappReport.recipientVerified}</span>
                        )}
                      </div>
                    )}
                    {(cmd.result || cmd.error) && (
                      <div className="text-[11px] text-slate-600">
                        {cmd.error || cmd.result}
                      </div>
                    )}
                    {cmd.deliveryNote && !cmd.whatsappReport && (
                      <div className="text-[11px] text-amber-700">
                        Delivery note: {cmd.deliveryNote}
                      </div>
                    )}
                    {(cmd.action === 'whatsapp_send' || cmd.action === 'whatsapp_verify') &&
                      cmd.payload.recipient &&
                      cmd.payload.message && (
                        <div className="pt-1">
                          <button
                            type="button"
                            disabled={!isOnline || busy || halted}
                            onClick={() =>
                              void onExecuteCommand({
                                action: 'whatsapp_verify',
                                recipient: cmd.payload.recipient,
                                message: cmd.payload.message,
                                sendId: cmd.payload.sendId,
                              })
                            }
                            className="glass-control inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-sky-400 disabled:opacity-45"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Re-Check Delivery Ticks (No Re-Send)</span>
                          </button>
                        </div>
                      )}
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-500 shrink-0">
                  {cmd.status} · {cmd.source}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
