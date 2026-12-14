import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Command,
  Laptop,
  Layers,
  Menu,
  Mic,
  MicOff,
  OctagonX,
  PanelLeft,
  Play,
  Volume2,
} from 'lucide-react';
import type { LiveVoiceStatus } from '../../lib/liveVoiceClient';
import type { SectionId } from '../../types/aether';
import { PWAInstallButton } from '../common/PWAInstallControls';
import { SPATIAL_ENVIRONMENTS, type SpatialEnvironmentId } from './SpatialBackdrop';

interface TopBarProps {
  activeSection: SectionId;
  halted: boolean;
  macOnline?: boolean;
  geminiConfigured?: boolean;
  liveVoiceStatus: LiveVoiceStatus;
  unreadNotifications: number;
  canGoBack: boolean;
  canGoForward: boolean;
  sidebarVisible: boolean;
  environment: SpatialEnvironmentId;
  onGoBack: () => void;
  onGoForward: () => void;
  onToggleSidebar: () => void;
  onOpenMobileMenu: () => void;
  onOpenCommandCentre: () => void;
  onToggleLiveVoice: () => void;
  onCycleEnvironment: () => void;
  onOpenNotifications: () => void;
  onOpenMacControl?: () => void;
  onToggleEmergencyStop: () => void;
}

const SECTION_LABELS: Record<SectionId, string> = {
  home: 'Core',
  mac: 'Mac Control',
  studio: 'Studio',
  chat: 'Chat',
  tasks: 'Tasks',
  research: 'Research',
  projects: 'Projects',
  memory: 'Memory',
  agents: 'Agents',
  integrations: 'Permissions & APIs',
  activity: 'Activity',
  settings: 'Settings',
};

export function TopBar({
  activeSection,
  halted,
  macOnline = false,
  geminiConfigured = true,
  liveVoiceStatus,
  unreadNotifications,
  canGoBack,
  canGoForward,
  sidebarVisible,
  environment,
  onGoBack,
  onGoForward,
  onToggleSidebar,
  onOpenMobileMenu,
  onOpenCommandCentre,
  onToggleLiveVoice,
  onCycleEnvironment,
  onOpenNotifications,
  onOpenMacControl,
  onToggleEmergencyStop,
}: TopBarProps) {
  const voiceActive =
    liveVoiceStatus === 'connecting' ||
    liveVoiceStatus === 'listening' ||
    liveVoiceStatus === 'speaking';

  const envLabel =
    SPATIAL_ENVIRONMENTS.find((e) => e.id === environment)?.label ?? 'Pure Black';

  return (
    <header className="w-full max-w-[1400px] mx-auto px-3 lg:px-4 pt-2.5 lg:pt-3 pb-1.5 shrink-0 z-20">
      <div className="glass-chrome-bar rounded-full h-11 lg:h-12 px-2.5 lg:px-4 flex items-center justify-between gap-2 lg:gap-4">
        {/* Left: Sidebar toggle, AETHER wordmark, history */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 rounded-full text-slate-800 hover:text-slate-950 hover:bg-white/45 transition-colors"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleSidebar}
            title={sidebarVisible ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-label={sidebarVisible ? 'Collapse sidebar' : 'Expand sidebar'}
            className={`hidden lg:inline-flex p-2 rounded-full transition-colors ${
              sidebarVisible
                ? 'text-cyan-300 bg-white/[0.08] border border-white/15'
                : 'text-slate-700 hover:text-slate-950 hover:bg-white/[0.06]'
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          {!sidebarVisible && (
            <span
              className="hidden sm:inline-block pl-1 pr-2 text-xs font-semibold tracking-[0.28em] aether-chrome-text select-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              AETHER
            </span>
          )}

          <div className="hidden sm:flex items-center gap-0.5">
            <button
              type="button"
              onClick={onGoBack}
              disabled={!canGoBack}
              aria-label="Go back"
              title="Back"
              className="p-1.5 rounded-full text-slate-700 hover:text-slate-950 hover:bg-white/45 disabled:opacity-25 disabled:hover:bg-transparent transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onGoForward}
              disabled={!canGoForward}
              aria-label="Go forward"
              title="Forward"
              className="p-1.5 rounded-full text-slate-700 hover:text-slate-950 hover:bg-white/45 disabled:opacity-25 disabled:hover:bg-transparent transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Center: Clean Spatial Command Omnibar */}
        <button
          type="button"
          onClick={onOpenCommandCentre}
          aria-label="Open Spotlight Command Centre"
          className="flex-1 max-w-md mx-auto h-8 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/12 flex items-center justify-between gap-2 text-xs text-slate-900 transition-colors min-w-0"
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            {voiceActive ? (
              <Volume2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            ) : (
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  halted
                    ? 'bg-rose-400'
                    : geminiConfigured
                      ? 'bg-cyan-400'
                      : 'bg-amber-400'
                }`}
              />
            )}
            <span className="truncate font-medium tracking-wide text-[12px]">
              {voiceActive
                ? liveVoiceStatus === 'speaking'
                  ? 'AETHER · Speaking'
                  : liveVoiceStatus === 'connecting'
                    ? 'AETHER · Connecting Voice'
                    : 'AETHER · Listening'
                : `AETHER / ${SECTION_LABELS[activeSection]}`}
            </span>
          </span>
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-mono text-slate-600 shrink-0">
            <Command className="w-3 h-3" />K
          </span>
        </button>

        {/* Right: Real Mac Bridge status, Voice, Backdrop, Notifications, Emergency Stop */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenMacControl && (
            <button
              type="button"
              onClick={onOpenMacControl}
              title={macOnline ? 'Mac Companion Bridge connected' : 'Mac Companion Bridge disconnected — click to connect'}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                macOnline
                  ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-white/12 bg-white/[0.04] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
              }`}
            >
              <Laptop className="w-3.5 h-3.5" />
              <span>{macOnline ? 'Mac Linked' : 'Mac Offline'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={halted}
            onClick={onToggleLiveVoice}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap shrink-0 disabled:opacity-45 ${
              voiceActive
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 border border-cyan-300/40 text-white shadow-[0_0_24px_rgba(34,211,238,0.35)]'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
            aria-label={voiceActive ? 'Stop live voice listening' : 'Start live voice command'}
          >
            {voiceActive ? (
              <Mic className="w-3.5 h-3.5" />
            ) : (
              <MicOff className="w-3.5 h-3.5 opacity-80" />
            )}
            <span className="hidden sm:inline">
              {liveVoiceStatus === 'connecting'
                ? 'Connecting'
                : liveVoiceStatus === 'speaking'
                  ? 'Speaking'
                  : liveVoiceStatus === 'listening'
                    ? 'Listening'
                    : 'Voice'}
            </span>
          </button>

          <PWAInstallButton />

          <button
            type="button"
            onClick={onCycleEnvironment}
            title={`Backdrop: ${envLabel} (click to switch)`}
            aria-label={`Switch spatial environment (current: ${envLabel})`}
            className="hidden md:inline-flex p-2 rounded-full text-slate-700 hover:text-slate-950 hover:bg-white/45 transition-colors"
          >
            <Layers className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs text-slate-700 hover:text-slate-950 hover:bg-white/45 transition-colors whitespace-nowrap shrink-0"
            aria-label={`Open notifications (${unreadNotifications} unread)`}
          >
            <Bell className="w-3.5 h-3.5" />
            {unreadNotifications > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-cyan-300">
                {unreadNotifications}
              </span>
            )}
          </button>

          {halted ? (
            <button
              type="button"
              onClick={onToggleEmergencyStop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-300 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Resume</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleEmergencyStop}
              title="Emergency Stop"
              aria-label="Activate Emergency Stop"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300 transition-colors whitespace-nowrap shrink-0"
            >
              <OctagonX className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Stop</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

