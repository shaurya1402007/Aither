import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Camera,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FolderOpen,
  Lock,
  MapPin,
  Mic,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  VideoOff,
} from 'lucide-react';
import type { CapabilityRegistryResponse, IntegrationSpec } from '../../types/aether';

interface IntegrationsSectionProps {
  integrations: IntegrationSpec[];
  capabilities: CapabilityRegistryResponse | null;
  onRefreshStatus: () => Promise<void>;
}

const STATUS_DISPLAY: Record<IntegrationSpec['status'], { label: string; tone: string }> = {
  connected: { label: 'Connected', tone: 'text-emerald-700' },
  not_configured: { label: 'Setup Required', tone: 'text-amber-700' },
  planned_phase_2: { label: 'Planned · Phase 2', tone: 'text-violet-700' },
  planned_phase_3: { label: 'Planned · Phase 3', tone: 'text-slate-600' },
};

type PermStatus = 'granted' | 'denied' | 'prompt' | 'unsupported';

interface BrowserPermState {
  microphone: PermStatus;
  camera: PermStatus;
  notifications: PermStatus;
  geolocation: PermStatus;
  clipboard: PermStatus;
}

const NATIVE_OS_LIMITATIONS = [
  {
    name: 'Contacts & Phone Calls',
    detail: 'Web browsers/PWAs cannot directly read OS Contacts or place silent calls (only tel: handoff). Requires a native Android/iOS wrapper or Google People OAuth.',
  },
  {
    name: 'Photos / Camera Roll Library',
    detail: 'Browsers restrict background access to device photo libraries. Users can grant per-file access via the File Picker above.',
  },
  {
    name: 'SMS / WhatsApp / Direct App Automation',
    detail: 'Operating systems block web apps from sending SMS/WhatsApp messages or controlling third-party apps directly. Requires official Business APIs or native OS accessibility.',
  },
  {
    name: 'Native Calendar / Reminders',
    detail: 'Requires Google Calendar OAuth integration (Phase 2 connector) rather than browser permissions.',
  },
];

async function queryBrowserPermission(name: string): Promise<PermStatus> {
  try {
    if (!navigator.permissions?.query) return 'prompt';
    const res = await navigator.permissions.query({ name: name as PermissionName });
    if (res.state === 'granted' || res.state === 'denied' || res.state === 'prompt') {
      return res.state;
    }
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export function IntegrationsSection({
  integrations,
  capabilities,
  onRefreshStatus,
}: IntegrationsSectionProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [perms, setPerms] = useState<BrowserPermState>({
    microphone: 'prompt',
    camera: 'prompt',
    notifications: 'prompt',
    geolocation: 'prompt',
    clipboard: 'prompt',
  });
  const [permFeedback, setPermFeedback] = useState<string | null>(null);
  const [locationResult, setLocationResult] = useState<string | null>(null);
  const [pickedFileInfo, setPickedFileInfo] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const checkAllPermissions = useCallback(async () => {
    const [mic, cam, geo, clip] = await Promise.all([
      queryBrowserPermission('microphone'),
      queryBrowserPermission('camera'),
      queryBrowserPermission('geolocation'),
      queryBrowserPermission('clipboard-read'),
    ]);
    const notif: PermStatus =
      typeof Notification === 'undefined'
        ? 'unsupported'
        : Notification.permission === 'granted'
          ? 'granted'
          : Notification.permission === 'denied'
            ? 'denied'
            : 'prompt';
    const hasMedia = typeof navigator.mediaDevices?.getUserMedia === 'function';
    setPerms({
      microphone: hasMedia ? mic : 'unsupported',
      camera: hasMedia ? cam : 'unsupported',
      notifications: notif,
      geolocation: navigator.geolocation ? geo : 'unsupported',
      clipboard: navigator.clipboard ? clip : 'unsupported',
    });
  }, []);

  useEffect(() => {
    void checkAllPermissions();
    return () => {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    };
  }, [checkAllPermissions]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([onRefreshStatus(), checkAllPermissions()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleRequestMic = async () => {
    setPermFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setPermFeedback('Microphone permission granted and verified.');
      await checkAllPermissions();
    } catch (err) {
      setPermFeedback(
        err instanceof Error
          ? `Microphone blocked: ${err.message}. Allow Microphone in browser site settings or open AETHER in a full browser tab.`
          : 'Microphone request denied.',
      );
      await checkAllPermissions();
    }
  };

  const handleToggleCamera = async () => {
    setPermFeedback(null);
    if (cameraActive) {
      cameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
      setCameraActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 480, height: 270 } });
      cameraStreamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
        }
      }, 30);
      setPermFeedback('Camera permission granted — live local preview active (never uploaded).');
      await checkAllPermissions();
    } catch (err) {
      setPermFeedback(
        err instanceof Error ? `Camera access blocked: ${err.message}` : 'Camera permission denied.',
      );
      await checkAllPermissions();
    }
  };

  const handleRequestNotifications = async () => {
    setPermFeedback(null);
    if (typeof Notification === 'undefined') {
      setPermFeedback('Notifications API is not supported on this browser.');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      await checkAllPermissions();
      if (res === 'granted') {
        new Notification('AETHER OS', { body: 'System notifications are active and verified.' });
        setPermFeedback('Notification permission granted — test alert sent.');
      } else {
        setPermFeedback(`Notification permission status: ${res}.`);
      }
    } catch (err) {
      setPermFeedback(err instanceof Error ? err.message : 'Notification permission request failed.');
    }
  };

  const handleRequestLocation = () => {
    setPermFeedback(null);
    if (!navigator.geolocation) {
      setPermFeedback('Geolocation is unavailable on this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)} (±${Math.round(pos.coords.accuracy)}m)`;
        setLocationResult(coords);
        setPermFeedback(`Location verified: ${coords}`);
        void checkAllPermissions();
      },
      (err) => {
        setPermFeedback(`Location denied or unavailable: ${err.message}`);
        void checkAllPermissions();
      },
      { timeout: 8000 },
    );
  };

  const permBadge = (state: PermStatus) => {
    if (state === 'granted') return 'text-emerald-700';
    if (state === 'denied') return 'text-rose-700';
    if (state === 'unsupported') return 'text-slate-500';
    return 'text-amber-700';
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Permissions, Live Health & Integrations
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage real browser/device permissions, inspect live multi-provider API health, and
            verify connected vs. unconfigured AETHER integrations honestly.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="glass-control inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-medium text-slate-800 hover:text-slate-950 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Verify Live Status</span>
        </button>
      </div>

      {/* Real Device & Browser Permissions Manager */}
      <section className="glass-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-900/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-700" />
            <h2 className="text-sm font-semibold text-slate-900">Device & Browser Permissions</h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Explicit consent · Zero silent access
          </span>
        </div>

        {permFeedback && (
          <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-3.5 py-2.5 text-xs text-sky-950">
            {permFeedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white/45 border border-white/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Mic className="w-4 h-4 text-sky-700" />
                Microphone
              </span>
              <span className={`text-[11px] font-mono font-semibold ${permBadge(perms.microphone)}`}>
                {perms.microphone}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Powers hands-free Gemini Live Voice and real-time Quantum Orb audio spectrum.
            </p>
            <button
              type="button"
              onClick={() => void handleRequestMic()}
              className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-900"
            >
              Request / Verify Mic
            </button>
          </div>

          <div className="rounded-xl bg-white/45 border border-white/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Camera className="w-4 h-4 text-sky-700" />
                Camera
              </span>
              <span className={`text-[11px] font-mono font-semibold ${permBadge(perms.camera)}`}>
                {perms.camera}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              Verify device camera access locally. Preview stays strictly on your device.
            </p>
            <button
              type="button"
              onClick={() => void handleToggleCamera()}
              className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-900"
            >
              {cameraActive ? <VideoOff className="w-3.5 h-3.5 text-rose-600" /> : <Camera className="w-3.5 h-3.5" />}
              <span>{cameraActive ? 'Stop Camera Preview' : 'Test Camera Access'}</span>
            </button>
            {cameraActive && (
              <video
                ref={cameraVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-28 object-cover rounded-lg border border-slate-900/15 mt-2 bg-slate-950"
              />
            )}
          </div>

          <div className="rounded-xl bg-white/45 border border-white/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <Bell className="w-4 h-4 text-sky-700" />
                Notifications
              </span>
              <span className={`text-[11px] font-mono font-semibold ${permBadge(perms.notifications)}`}>
                {perms.notifications}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              System alerts for completed tasks, project builds, and safety approval prompts.
            </p>
            <button
              type="button"
              onClick={() => void handleRequestNotifications()}
              className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-900"
            >
              Enable & Test Alert
            </button>
          </div>

          <div className="rounded-xl bg-white/45 border border-white/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <MapPin className="w-4 h-4 text-sky-700" />
                Location (GPS)
              </span>
              <span className={`text-[11px] font-mono font-semibold ${permBadge(perms.geolocation)}`}>
                {perms.geolocation}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              {locationResult ? `Verified: ${locationResult}` : 'Optional local weather and regional context.'}
            </p>
            <button
              type="button"
              onClick={handleRequestLocation}
              className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-900"
            >
              Verify Location
            </button>
          </div>

          <div className="rounded-xl bg-white/45 border border-white/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <FolderOpen className="w-4 h-4 text-sky-700" />
                User-Selected Files
              </span>
              <span className="text-[11px] font-mono font-semibold text-emerald-700">on-demand</span>
            </div>
            <p className="text-[11px] text-slate-600">
              {pickedFileInfo ?? 'Per-file read access when you pick files explicitly.'}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setPickedFileInfo(`Verified file read: ${f.name} (${Math.round(f.size / 1024)} KB)`);
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="glass-control px-3 py-1.5 rounded-full text-xs font-medium text-slate-900"
            >
              Test File Picker
            </button>
          </div>

          <div className="rounded-xl bg-white/45 border border-white/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ClipboardCheck className="w-4 h-4 text-sky-700" />
                Clipboard
              </span>
              <span className={`text-[11px] font-mono font-semibold ${permBadge(perms.clipboard)}`}>
                {perms.clipboard}
              </span>
            </div>
            <p className="text-[11px] text-slate-600">
              One-click copying of code artifacts, HTML websites, SVGs, and reports.
            </p>
            <div className="text-[11px] font-mono text-slate-500">Active via user click actions</div>
          </div>
        </div>

        {/* Honest Native Device Boundary Disclosure */}
        <div className="pt-3 border-t border-slate-900/[0.08] space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Smartphone className="w-3.5 h-3.5 text-amber-700" />
            <span>Native OS Boundaries (Honest Browser / PWA Limits)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {NATIVE_OS_LIMITATIONS.map((lim) => (
              <div
                key={lim.name}
                className="rounded-xl bg-amber-500/8 border border-amber-500/20 px-3.5 py-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{lim.name}</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-800">
                    <Lock className="w-3 h-3" />
                    Native / OAuth Only
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">{lim.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Multi-Provider API & Cache Health Monitor */}
      {capabilities && (
        <section className="glass-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/[0.08] pb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-700" />
              <h2 className="text-sm font-semibold text-slate-900">
                Live Server Provider Health & Research Cache
              </h2>
            </div>
            <div className="text-[11px] font-mono text-slate-600">
              Cache: {capabilities.cacheStats.entries} entries · {capabilities.cacheStats.hits} hits /{' '}
              {capabilities.cacheStats.misses} misses
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {capabilities.providers.map((prov) => (
              <div
                key={prov.id}
                className="rounded-xl bg-white/45 border border-white/75 p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">{prov.name}</span>
                  <span
                    className={`text-[11px] font-mono font-semibold ${
                      prov.status === 'healthy'
                        ? 'text-emerald-700'
                        : prov.status === 'degraded'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                    }`}
                  >
                    {prov.status}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-600">
                  OK: {prov.successCount} · Err: {prov.errorCount} · Avg: {prov.avgLatencyMs} ms
                </div>
                {prov.lastError && (
                  <div className="text-[11px] text-rose-700 truncate">{prov.lastError}</div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Integration Registry */}
      <div className="divide-y divide-slate-900/[0.08] glass-surface rounded-2xl">
        {integrations.map((item) => {
          const status = STATUS_DISPLAY[item.status];
          const expanded = expandedId === item.id;
          return (
            <div key={item.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900">{item.name}</h2>
                    <span className="text-xs text-slate-500">· {item.category}</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className={`text-xs font-mono font-semibold ${status.tone}`}>{status.label}</span>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : item.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-950"
                  >
                    <span>{expanded ? 'Hide details' : 'Setup & scopes'}</span>
                    {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {expanded && (
                <div className="pt-3 border-t border-slate-900/[0.08] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800">Required Configuration</div>
                    <ul className="space-y-1 font-mono text-[11px] text-slate-600">
                      {item.requiredConfig.map((cfg) => (
                        <li key={cfg}>{cfg}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800">Least-Privilege Boundaries</div>
                    <ul className="space-y-1 text-slate-600">
                      {item.permissions.map((perm) => (
                        <li key={perm}>{perm}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800">Current State Notes</div>
                    <p className="text-slate-600 leading-relaxed">{item.setupNotes}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
