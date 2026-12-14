import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Globe,
  Layers,
  Mic,
  MicOff,
  Save,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
  AlertTriangle,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { LiveVoiceStatus } from '../../lib/liveVoiceClient';
import type {
  AetherModelId,
  MemoryRecord,
  ProjectRecord,
  TaskRecord,
  ThinkingDepth,
  UserSettingsRecord,
} from '../../types/aether';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { SPATIAL_ENVIRONMENTS, type SpatialEnvironmentId } from '../layout/SpatialBackdrop';

type SettingsTab = 'voice' | 'devices' | 'intelligence' | 'safety' | 'appearance';

interface SettingsSectionProps {
  settings: UserSettingsRecord;
  userEmail: string;
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  memories: MemoryRecord[];
  environment: SpatialEnvironmentId;
  autoListenEnabled: boolean;
  voiceName: string;
  liveVoiceStatus: LiveVoiceStatus;
  onSelectEnvironment: (env: SpatialEnvironmentId) => void;
  onToggleAutoListen: () => void;
  onChangeVoice: (voice: string) => void;
  onStartVoiceTextOnly: () => void;
  onSaveSettings: (
    patch: Pick<
      UserSettingsRecord,
      | 'displayName'
      | 'activeModel'
      | 'thinkingLevel'
      | 'requireApprovalForMemory'
      | 'requireApprovalForConsequential'
      | 'maxRetries'
      | 'reducedMotion'
    >,
  ) => Promise<void>;
}

const VOICES = [
  { id: 'Zephyr', note: 'Clear & poised' },
  { id: 'Puck', note: 'Energetic & warm' },
  { id: 'Kore', note: 'Calm & articulate' },
  { id: 'Charon', note: 'Deep & measured' },
  { id: 'Fenrir', note: 'Crisp & direct' },
];

function AppleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60 ${
        checked
          ? 'bg-emerald-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]'
          : 'bg-slate-900/18 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-[0_2px_6px_rgba(15,23,42,0.22)] transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function SettingsSection({
  settings,
  userEmail,
  projects,
  tasks,
  memories,
  environment,
  autoListenEnabled,
  voiceName,
  liveVoiceStatus,
  onSelectEnvironment,
  onToggleAutoListen,
  onChangeVoice,
  onStartVoiceTextOnly,
  onSaveSettings,
}: SettingsSectionProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('voice');
  const [displayName, setDisplayName] = useState(settings.displayName);
  const [activeModel, setActiveModel] = useState<AetherModelId>(settings.activeModel);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingDepth>(settings.thinkingLevel);
  const [requireApprovalForMemory, setRequireApprovalForMemory] = useState(
    settings.requireApprovalForMemory,
  );
  const [requireApprovalForConsequential, setRequireApprovalForConsequential] = useState(
    settings.requireApprovalForConsequential,
  );
  const [maxRetries, setMaxRetries] = useState(settings.maxRetries);
  const [reducedMotion, setReducedMotion] = useState(settings.reducedMotion);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmSafetyRelax, setConfirmSafetyRelax] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Microphone diagnostics & live acoustic test
  const [micPermission, setMicPermission] = useState<'granted' | 'prompt' | 'denied' | 'unknown'>(
    'unknown',
  );
  const [micTesting, setMicTesting] = useState(false);
  const [micTestLevel, setMicTestLevel] = useState(0);
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const [micTestPassed, setMicTestPassed] = useState(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  useEffect(() => {
    setDisplayName(settings.displayName);
    setActiveModel(settings.activeModel);
    setThinkingLevel(settings.thinkingLevel);
    setRequireApprovalForMemory(settings.requireApprovalForMemory);
    setRequireApprovalForConsequential(settings.requireApprovalForConsequential);
    setMaxRetries(settings.maxRetries);
    setReducedMotion(settings.reducedMotion);
  }, [settings]);

  // Query browser microphone permission status when supported
  useEffect(() => {
    let active = true;
    let statusObj: PermissionStatus | null = null;
    const onChange = () => {
      if (active && statusObj) {
        setMicPermission(statusObj.state as 'granted' | 'prompt' | 'denied');
      }
    };

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((perm) => {
          if (!active) return;
          statusObj = perm;
          setMicPermission(perm.state as 'granted' | 'prompt' | 'denied');
          perm.addEventListener('change', onChange);
        })
        .catch(() => {
          if (active) setMicPermission('unknown');
        });
    }

    return () => {
      active = false;
      statusObj?.removeEventListener('change', onChange);
    };
  }, []);

  const stopMicTest = () => {
    if (micRafRef.current !== null) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (micCtxRef.current && micCtxRef.current.state !== 'closed') {
      void micCtxRef.current.close().catch(() => {});
    }
    micCtxRef.current = null;
    setMicTesting(false);
    setMicTestLevel(0);
  };

  useEffect(() => {
    return () => stopMicTest();
  }, []);

  const handleToggleMicTest = async () => {
    if (micTesting) {
      stopMicTest();
      return;
    }
    setMicTestError(null);
    setMicTestPassed(false);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestError(
        'Microphone API is unavailable in this browser context. Open AETHER in its own standalone tab or use Voice Text Mode.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      micStreamRef.current = stream;
      setMicPermission('granted');
      setMicTesting(true);
      setMicTestPassed(true);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      micCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);

      const loop = () => {
        if (!micStreamRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setMicTestLevel(Math.min(1, rms * 5.2));
        micRafRef.current = requestAnimationFrame(loop);
      };
      micRafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setMicPermission('denied');
        setMicTestError(
          isInIframe
            ? 'This embedded preview blocks microphone access. Open AETHER in a full standalone tab below to unlock your microphone immediately, or use Voice Text Mode.'
            : 'Microphone permission was denied by your browser. Click the lock/site-settings icon in your address bar, allow Microphone, and retry.',
        );
      } else {
        setMicTestError(
          err instanceof Error ? err.message : 'Unable to access a microphone on this device.',
        );
      }
      stopMicTest();
    }
  };

  const hasUnsavedChanges =
    displayName !== settings.displayName ||
    activeModel !== settings.activeModel ||
    thinkingLevel !== settings.thinkingLevel ||
    requireApprovalForMemory !== settings.requireApprovalForMemory ||
    requireApprovalForConsequential !== settings.requireApprovalForConsequential ||
    maxRetries !== settings.maxRetries ||
    reducedMotion !== settings.reducedMotion;

  const commitSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await onSaveSettings({
        displayName: displayName.trim() || 'Operator',
        activeModel,
        thinkingLevel,
        requireApprovalForMemory,
        requireApprovalForConsequential,
        maxRetries,
        reducedMotion,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2400);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const relaxingSafety =
      (settings.requireApprovalForMemory && !requireApprovalForMemory) ||
      (settings.requireApprovalForConsequential && !requireApprovalForConsequential);

    if (relaxingSafety) {
      setConfirmSafetyRelax(true);
      return;
    }
    await commitSave();
  };

  const handleExportWorkspace = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      projects,
      tasks,
      memories,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-workspace-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const initials = (displayName || 'OP')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    subtitle: string;
    icon: typeof Mic;
    badgeBg: string;
  }> = [
    {
      id: 'voice',
      label: 'Voice & Permissions',
      subtitle: micPermission === 'denied' ? 'Action needed' : 'Mic & Gemini Live',
      icon: Mic,
      badgeBg: 'from-sky-500 to-cyan-600',
    },
    {
      id: 'devices',
      label: 'Install on Devices',
      subtitle: isInstalled ? 'Installed' : 'iPhone, Mac, PC, Android',
      icon: Smartphone,
      badgeBg: 'from-indigo-500 to-blue-600',
    },
    {
      id: 'intelligence',
      label: 'Intelligence & Server',
      subtitle: activeModel,
      icon: Cpu,
      badgeBg: 'from-violet-500 to-purple-600',
    },
    {
      id: 'safety',
      label: 'Safety & Privacy',
      subtitle: 'Approvals & export',
      icon: ShieldCheck,
      badgeBg: 'from-emerald-500 to-teal-600',
    },
    {
      id: 'appearance',
      label: 'Appearance & Glass',
      subtitle: SPATIAL_ENVIRONMENTS.find((e) => e.id === environment)?.label ?? 'HD Glass',
      icon: Layers,
      badgeBg: 'from-amber-500 to-orange-500',
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-950 tracking-tight">System Settings</h1>
          <p className="text-sm text-slate-700 mt-0.5">
            Configure hands-free voice permissions, cross-device installation, Gemini server intelligence, and HD glass environments.
          </p>
        </div>

        {(hasUnsavedChanges || saved) && (
          <button
            type="button"
            disabled={saving}
            onClick={(e) => void handleSubmit(e as unknown as FormEvent)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-xs shadow-sm transition-all"
          >
            {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : saved ? 'Changes Saved' : 'Save Changes'}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Apple macOS / visionOS Settings Sidebar */}
        <aside className="lg:col-span-4 space-y-3">
          {/* Operator Identity Card */}
          <div className="glass-surface rounded-[24px] p-4 flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-sky-500 via-cyan-500 to-indigo-600 text-white font-semibold text-base flex items-center justify-center shadow-[0_6px_18px_rgba(2,132,199,0.28)] shrink-0">
              {initials || 'OP'}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-950 truncate">{displayName || 'Operator'}</div>
              <div className="text-xs text-slate-600 truncate">{userEmail}</div>
              <div className="text-[11px] text-sky-700 font-medium mt-0.5">
                AETHER Personal OS · Active
              </div>
            </div>
          </div>

          {/* Category Navigation List */}
          <nav
            aria-label="Settings categories"
            className="glass-surface rounded-[24px] p-2 flex lg:flex-col gap-1 overflow-x-auto"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-[16px] text-left transition-all shrink-0 lg:w-full ${
                    isSelected
                      ? 'bg-white/75 shadow-[0_2px_10px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-950'
                      : 'text-slate-700 hover:bg-white/40 hover:text-slate-950'
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-[10px] bg-gradient-to-br ${tab.badgeBg} text-white flex items-center justify-center shadow-sm shrink-0`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{tab.label}</div>
                    <div className="text-[11px] text-slate-600 truncate hidden lg:block">
                      {tab.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Settings Detail Pane */}
        <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-5">
          {/* TAB 1: VOICE & PERMISSIONS */}
          {activeTab === 'voice' && (
            <div className="space-y-5">
              <section className="glass-surface rounded-[26px] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-950">
                      Microphone & Live Voice Diagnostics
                    </h2>
                    <p className="text-xs text-slate-700 mt-1">
                      Verify native microphone access or unlock full permissions by launching AETHER in a standalone window.
                    </p>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold ${
                      micPermission === 'granted' || micTestPassed
                        ? 'bg-emerald-500/15 text-emerald-900 border border-emerald-500/30'
                        : micPermission === 'denied'
                          ? 'bg-rose-500/15 text-rose-900 border border-rose-500/30'
                          : 'bg-sky-500/15 text-sky-900 border border-sky-500/30'
                    }`}
                  >
                    {micPermission === 'granted' || micTestPassed
                      ? 'Mic Allowed'
                      : micPermission === 'denied'
                        ? 'Mic Blocked'
                        : micPermission === 'prompt'
                          ? 'Prompt Ready'
                          : 'Check Mic'}
                  </span>
                </div>

                {/* Live Mic Test Row */}
                <div className="rounded-2xl bg-white/45 border border-white/75 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-slate-950">Acoustic Input Test</div>
                      <div className="text-xs text-slate-600">
                        {micTesting
                          ? 'Speak now — watch the acoustic bar respond in real time.'
                          : `Live Voice session is currently ${liveVoiceStatus}.`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleMicTest()}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-all ${
                        micTesting
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {micTesting ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>{micTesting ? 'Stop Test' : 'Test Microphone'}</span>
                    </button>
                  </div>

                  <div className="h-2 bg-slate-900/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-500 via-cyan-500 to-indigo-500 transition-all duration-75"
                      style={{ width: `${Math.round(micTestLevel * 100)}%` }}
                    />
                  </div>

                  {micTestError && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-500/12 p-3 text-xs text-amber-950 flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>{micTestError}</span>
                    </div>
                  )}
                </div>

                {/* Embedded Preview / Blocked Permission Recovery Card */}
                {(isInIframe || micPermission === 'denied' || micTestError) && (
                  <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 space-y-3">
                    <div className="text-xs font-semibold text-sky-950">
                      Browser Denying Microphone? Two Instant Solutions
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed">
                      Embedded browser previews often restrict microphone hardware permissions. Launch AETHER directly in its own full browser tab to grant native microphone access on Mac, Windows, iPhone, or Android — or command AETHER with spoken voice responses right now via Voice Text Mode.
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={currentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Full Standalone App</span>
                      </a>
                      <button
                        type="button"
                        onClick={onStartVoiceTextOnly}
                        className="glass-control inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-sky-950 hover:text-slate-950 transition-colors"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-sky-700" />
                        <span>Use Voice Text Mode (No Mic)</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Apple-Style Grouped Rows */}
                <div className="divide-y divide-slate-900/[0.08] rounded-2xl bg-white/40 border border-white/70 overflow-hidden">
                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-slate-950">
                        Hands-Free Auto-Listen on Launch
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Automatically connect Gemini Live voice and listen as soon as you open AETHER.
                      </p>
                    </div>
                    <AppleSwitch
                      checked={autoListenEnabled}
                      onChange={onToggleAutoListen}
                      label="Toggle hands-free auto-listen"
                    />
                  </div>

                  <div className="p-4 space-y-2.5">
                    <div>
                      <div className="text-sm font-medium text-slate-950">AETHER Voice Persona</div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Select the real-time Gemini Live acoustic voice used when AETHER speaks back.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {VOICES.map((v) => {
                        const active = voiceName === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => onChangeVoice(v.id)}
                            className={`rounded-2xl px-3 py-2.5 text-left transition-all border ${
                              active
                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                : 'bg-white/55 hover:bg-white/80 text-slate-900 border-white/75'
                            }`}
                          >
                            <div className="text-xs font-semibold">{v.id}</div>
                            <div
                              className={`text-[10px] mt-0.5 ${
                                active ? 'text-slate-300' : 'text-slate-600'
                              }`}
                            >
                              {v.note}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: INSTALL ON DEVICES (PWA) */}
          {activeTab === 'devices' && (
            <section className="glass-surface rounded-[26px] p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-950">
                    Install AETHER on Any Device
                  </h2>
                  <p className="text-xs text-slate-700 mt-1">
                    AETHER is an installable Progressive Web App with offline shell caching, native-style full-screen windows, and synced cloud workspace state.
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    isInstalled
                      ? 'bg-emerald-500/15 text-emerald-900 border border-emerald-500/30'
                      : 'bg-sky-500/15 text-sky-900 border border-sky-500/30'
                  }`}
                >
                  {isInstalled ? 'Installed App' : isInstallable ? 'Ready to Install' : 'Web App'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => void install()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install AETHER on This Device</span>
                  </button>
                )}

                {isInIframe && (
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open Standalone Tab to Install</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="glass-control inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold text-slate-900 hover:text-slate-950 transition-colors"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'App Link Copied' : 'Copy Link for Another Device'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-2xl bg-white/45 border border-white/75 p-4 space-y-1.5">
                  <div className="font-semibold text-slate-950 flex items-center gap-2">
                    <Share className="w-4 h-4 text-sky-700" />
                    <span>iPhone & iPad (Safari)</span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    Open the standalone link in Safari, tap the <strong>Share</strong> button, and choose <strong>Add to Home Screen</strong>. AETHER launches full-screen with its own crystal icon.
                  </p>
                  {isIOS && (
                    <div className="text-[11px] font-medium text-sky-800 pt-1">
                      Detected iOS device — follow the Safari Share step above.
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white/45 border border-white/75 p-4 space-y-1.5">
                  <div className="font-semibold text-slate-950 flex items-center gap-2">
                    <Globe className="w-4 h-4 text-sky-700" />
                    <span>Mac, Windows & Android</span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">
                    Open in Chrome, Edge, or Brave and click the <strong>Install</strong> button above (or the address-bar install icon) to pin AETHER to your Dock, Start Menu, or Home Screen.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: INTELLIGENCE & SERVER */}
          {activeTab === 'intelligence' && (
            <section className="glass-surface rounded-[26px] p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  Intelligence Engine & Server Capabilities
                </h2>
                <p className="text-xs text-slate-700 mt-1">
                  All Gemini inference, live web search, webpage reading, and autonomous task step execution run securely on the AETHER Node.js server.
                </p>
              </div>

              <div className="divide-y divide-slate-900/[0.08] rounded-2xl bg-white/40 border border-white/70 overflow-hidden">
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="set-name" className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Operator Display Name
                    </label>
                    <input
                      id="set-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-950 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="set-model" className="block text-xs font-semibold text-slate-800 mb-1.5">
                      Server Gemini Model
                    </label>
                    <select
                      id="set-model"
                      value={activeModel}
                      onChange={(e) => setActiveModel(e.target.value as AetherModelId)}
                      className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-950 focus:outline-none"
                    >
                      <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced Default)</option>
                      <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast / Low Latency)</option>
                    </select>
                  </div>
                </div>

                {/* Apple Segmented Control for Reasoning Depth */}
                <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-950">Reasoning Depth</div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Controls server-side planning, synthesis, and step verification rigor.
                    </p>
                  </div>
                  <div className="inline-flex p-1 rounded-full bg-slate-900/10 gap-1">
                    {(['LOW', 'MEDIUM', 'HIGH'] as ThinkingDepth[]).map((level) => (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setThinkingLevel(level)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                          thinkingLevel === level
                            ? 'bg-white text-slate-950 shadow-sm'
                            : 'text-slate-700 hover:text-slate-950'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Retry Cap Stepper */}
                <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-950">Bounded Retry Cap</div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Maximum automatic server retries before surfacing an explicit failure (1–3).
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-2">
                    {[1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setMaxRetries(n)}
                        className={`w-9 h-9 rounded-full text-xs font-mono font-semibold transition-all ${
                          maxRetries === n
                            ? 'bg-slate-900 text-white shadow-sm'
                            : 'glass-control text-slate-800 hover:text-slate-950'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-white/45 border border-white/75 p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-950 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-sky-700" />
                  <span>Active Autonomous Server Tools</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Gemini Live Voice Bridge (gemini-4-live)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Live Google Search Grounding</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>SSRF-Safe Live Webpage Reader</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Autonomous Task Step Executor</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* TAB 4: SAFETY & PRIVACY */}
          {activeTab === 'safety' && (
            <section className="glass-surface rounded-[26px] p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  Safety Guardrails & Data Portability
                </h2>
                <p className="text-xs text-slate-700 mt-1">
                  Control explicit approval gates, motion accessibility, and full JSON export of your personal workspace.
                </p>
              </div>

              <div className="divide-y divide-slate-900/[0.08] rounded-2xl bg-white/40 border border-white/70 overflow-hidden">
                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-950">
                      Require explicit approval before saving memory
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Database rules enforce user-consented memory writes and block silent credential storage.
                    </p>
                  </div>
                  <AppleSwitch
                    checked={requireApprovalForMemory}
                    onChange={setRequireApprovalForMemory}
                    label="Require explicit approval before saving memory"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-950">
                      Approval gates on consequential actions
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Flags external communications, financial transfers, and deletions for explicit review.
                    </p>
                  </div>
                  <AppleSwitch
                    checked={requireApprovalForConsequential}
                    onChange={setRequireApprovalForConsequential}
                    label="Approval gates on consequential actions"
                  />
                </div>

                <div className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-medium text-slate-950">Reduced motion mode</div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Renders the 3D Quantum Intelligence Orb in a calm calibrated state and disables parallax.
                    </p>
                  </div>
                  <AppleSwitch
                    checked={reducedMotion}
                    onChange={setReducedMotion}
                    label="Reduced motion mode"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-white/45 border border-white/75 p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-slate-950">Export Workspace Archive</div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Download {projects.length} projects, {tasks.length} tasks, and {memories.length} approved memories as clean JSON.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportWorkspace}
                  className="glass-control inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold text-slate-900 hover:text-slate-950 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </button>
              </div>
            </section>
          )}

          {/* TAB 5: APPEARANCE & GLASS */}
          {activeTab === 'appearance' && (
            <section className="glass-surface rounded-[26px] p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-950">
                  Spatial Glass Environment
                </h2>
                <p className="text-xs text-slate-700 mt-1">
                  Choose the high-definition atmospheric backdrop refracted behind AETHER&apos;s crystal transparent glass surfaces.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {SPATIAL_ENVIRONMENTS.map((env) => {
                  const selected = environment === env.id;
                  return (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => onSelectEnvironment(env.id)}
                      className={`group rounded-[22px] overflow-hidden text-left transition-all border-2 ${
                        selected
                          ? 'border-sky-600 shadow-[0_10px_28px_rgba(2,132,199,0.25)]'
                          : 'border-white/70 hover:border-white'
                      }`}
                    >
                      <div
                        className="aspect-[16/10] w-full relative overflow-hidden"
                        style={{ background: env.previewGradient }}
                      >
                        {env.imageUrl && (
                          <img
                            src={env.imageUrl}
                            alt={env.label}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        {selected && (
                          <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-sky-500 text-white flex items-center justify-center shadow">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="p-3 bg-white/60 backdrop-blur-md">
                        <div className="text-xs font-semibold text-slate-950">{env.label}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {selected ? 'Active backdrop' : 'Tap to apply'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Persistent Save Bar for Model/Safety Tabs */}
          {(activeTab === 'intelligence' || activeTab === 'safety') && (
            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold text-sm transition-colors shadow-sm"
              >
                {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                <span>{saving ? 'Saving...' : saved ? 'Settings Saved' : 'Save Settings'}</span>
              </button>
            </div>
          )}
        </form>
      </div>

      <ConfirmDialog
        open={confirmSafetyRelax}
        title="Confirm Safety Policy Change"
        description="You are reducing a confirmation guardrail. Confirm that you intend to update this AETHER safety preference."
        confirmLabel="Confirm Settings Change"
        tone="warning"
        onCancel={() => setConfirmSafetyRelax(false)}
        onConfirm={() => {
          setConfirmSafetyRelax(false);
          void commitSave();
        }}
      />
    </div>
  );
}
