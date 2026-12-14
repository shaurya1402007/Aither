import {
  CheckSquare,
  Command,
  Globe,
  Home,
  Lock,
  MessageSquarePlus,
  Mic,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { LiveVoiceStatus } from '../../lib/liveVoiceClient';
import type { SectionId } from '../../types/aether';

interface SpatialQuickRailProps {
  liveVoiceStatus: LiveVoiceStatus;
  halted: boolean;
  onToggleLiveVoice: () => void;
  onQuickNewChat: () => void;
  onOpenCommandCentre: () => void;
  onToggleEmergencyStop: () => void;
}

export function SpatialQuickRail({
  liveVoiceStatus,
  halted,
  onToggleLiveVoice,
  onQuickNewChat,
  onOpenCommandCentre,
  onToggleEmergencyStop,
}: SpatialQuickRailProps) {
  const voiceActive =
    liveVoiceStatus === 'connecting' ||
    liveVoiceStatus === 'listening' ||
    liveVoiceStatus === 'speaking';

  return (
    <aside
      className="hidden xl:flex flex-col items-center justify-center shrink-0 self-center"
      aria-label="Quick spatial controls"
    >
      <div className="glass-rail rounded-full py-2.5 px-2 flex flex-col items-center gap-2">
        <button
          type="button"
          disabled={halted}
          onClick={onToggleLiveVoice}
          title={voiceActive ? 'Stop live voice session' : 'Talk to AETHER (Live Voice)'}
          aria-label={voiceActive ? 'Stop live voice session' : 'Talk to AETHER'}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-all disabled:opacity-40 ${
            voiceActive
              ? 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-[0_0_24px_rgba(34,211,238,0.4)]'
              : 'text-slate-700 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          {liveVoiceStatus === 'speaking' ? (
            <Volume2 className="w-4 h-4" />
          ) : (
            <Mic className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onQuickNewChat}
          title="New Chat Session"
          aria-label="Start new chat session"
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          <MessageSquarePlus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenCommandCentre}
          title="Spotlight Command Centre (⌘K)"
          aria-label="Open Spotlight Command Centre"
          className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          <Command className="w-4 h-4" />
        </button>

        <div className="w-5 h-px bg-white/15 my-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleEmergencyStop}
          title={halted ? 'Resume AETHER operations' : 'Emergency Stop & Lock'}
          aria-label={halted ? 'Resume AETHER operations' : 'Emergency Stop and Lock'}
          className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
            halted
              ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
              : 'text-slate-600 hover:text-rose-400 hover:bg-rose-500/15'
          }`}
        >
          {halted ? <Play className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
        </button>
      </div>
    </aside>
  );
}

interface MobileSpatialDockProps {
  activeSection: SectionId;
  liveVoiceStatus: LiveVoiceStatus;
  halted: boolean;
  onSelectSection: (section: SectionId) => void;
  onToggleLiveVoice: () => void;
}

export function MobileSpatialDock({
  activeSection,
  liveVoiceStatus,
  halted,
  onSelectSection,
  onToggleLiveVoice,
}: MobileSpatialDockProps) {
  const voiceActive =
    liveVoiceStatus === 'connecting' ||
    liveVoiceStatus === 'listening' ||
    liveVoiceStatus === 'speaking';

  return (
    <nav className="lg:hidden px-3 pb-2.5 pt-1 shrink-0 z-20" aria-label="Mobile quick dock">
      <div className="glass-chrome-bar rounded-full h-14 px-2 flex items-center justify-around max-w-md mx-auto">
        <button
          type="button"
          onClick={() => onSelectSection('home')}
          aria-label="Home"
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
            activeSection === 'home'
              ? 'bg-cyan-500/18 border border-cyan-400/35 text-cyan-300'
              : 'text-slate-600 hover:text-white'
          }`}
        >
          <Home className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('studio')}
          aria-label="Visual Studio"
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
            activeSection === 'studio'
              ? 'bg-cyan-500/18 border border-cyan-400/35 text-cyan-300'
              : 'text-slate-600 hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={halted}
          onClick={onToggleLiveVoice}
          aria-label={voiceActive ? 'Stop live voice' : 'Talk to AETHER'}
          className={`w-12 h-11 rounded-full flex items-center justify-center transition-all disabled:opacity-40 ${
            voiceActive
              ? 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-[0_0_24px_rgba(34,211,238,0.4)]'
              : 'bg-slate-900 text-white'
          }`}
        >
          {liveVoiceStatus === 'speaking' ? (
            <Volume2 className="w-5 h-5" />
          ) : (
            <Mic className="w-5 h-5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('tasks')}
          aria-label="Tasks"
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
            activeSection === 'tasks'
              ? 'bg-cyan-500/18 border border-cyan-400/35 text-cyan-300'
              : 'text-slate-600 hover:text-white'
          }`}
        >
          <CheckSquare className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('research')}
          aria-label="Research"
          className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
            activeSection === 'research'
              ? 'bg-cyan-500/18 border border-cyan-400/35 text-cyan-300'
              : 'text-slate-600 hover:text-white'
          }`}
        >
          <Globe className="w-4 h-4" />
        </button>
      </div>
    </nav>
  );
}

