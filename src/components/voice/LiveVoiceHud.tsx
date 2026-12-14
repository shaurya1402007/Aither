import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Ear,
  ExternalLink,
  Mic,
  MicOff,
  PhoneOff,
  RotateCw,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { LiveVoiceStatus } from '../../lib/liveVoiceClient';
import type { ProposedMemory } from '../../types/aether';
import { AetherOrb } from '../orb/AetherOrb';

export interface VoiceCommandRecord {
  id: string;
  command: string;
  outcome: string;
  timestamp: string;
}

interface LiveVoiceHudProps {
  status: LiveVoiceStatus;
  autoListenEnabled: boolean;
  audioBlocked: boolean;
  awaitingGesture: boolean;
  autoStarted: boolean;
  textOnlyMode: boolean;
  muted: boolean;
  micLevel: number;
  voiceName: string;
  inputTranscript: string;
  outputTranscript: string;
  error: string | null;
  recentCommands: VoiceCommandRecord[];
  voiceMemoryProposal: ProposedMemory | null;
  reducedMotion: boolean;
  onToggleMute: () => void;
  onToggleAutoListen: () => void;
  onUnlockAudio: () => void;
  onStartTextOnly: () => void;
  onSendTextCommand: (text: string) => void;
  onReconnect: () => void;
  onChangeVoice: (voice: string) => void;
  onStop: () => void;
  onApproveVoiceMemory: (proposal: ProposedMemory) => Promise<void>;
  onDismissVoiceMemory: () => void;
}

const VOICES = ['Zephyr', 'Puck', 'Kore', 'Charon', 'Fenrir'];

export function LiveVoiceHud({
  status,
  autoListenEnabled,
  audioBlocked,
  awaitingGesture,
  autoStarted,
  textOnlyMode,
  muted,
  micLevel,
  voiceName,
  inputTranscript,
  outputTranscript,
  error,
  recentCommands,
  voiceMemoryProposal,
  reducedMotion,
  onToggleMute,
  onToggleAutoListen,
  onUnlockAudio,
  onStartTextOnly,
  onSendTextCommand,
  onReconnect,
  onChangeVoice,
  onStop,
  onApproveVoiceMemory,
  onDismissVoiceMemory,
}: LiveVoiceHudProps) {
  const [minimized, setMinimized] = useState(autoStarted);
  const [commandInput, setCommandInput] = useState('');

  useEffect(() => {
    if (voiceMemoryProposal || status === 'error' || textOnlyMode) {
      setMinimized(false);
    }
  }, [voiceMemoryProposal, status, textOnlyMode]);

  useEffect(() => {
    if (status === 'connecting' && !autoStarted) {
      setMinimized(false);
    } else if (status === 'connecting' && autoStarted) {
      setMinimized(true);
    }
  }, [status, autoStarted]);

  if (awaitingGesture && status === 'disconnected' && autoListenEnabled) {
    return (
      <motion.button
        type="button"
        onClick={onUnlockAudio}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="fixed bottom-20 lg:bottom-6 right-5 z-40 rounded-full border border-cyan-400/35 bg-[#070a12] px-4 py-2.5 flex items-center gap-3 text-left shadow-[0_18px_48px_rgba(0,0,0,0.85)] hover:border-cyan-300/60 transition-all cursor-pointer"
        aria-label="Enable hands-free auto-listening"
      >
        <AetherOrb state="idle" size={30} audioLevel={0} reducedMotion={reducedMotion} />
        <div className="text-xs pr-1">
          <div className="text-white font-semibold">Tap to enable Auto-Listen</div>
          <div className="text-zinc-400 text-[11px]">AETHER will listen & respond automatically</div>
        </div>
      </motion.button>
    );
  }

  if (status === 'disconnected' && !error) {
    return null;
  }

  const orbState =
    status === 'error'
      ? 'error'
      : status === 'speaking'
        ? 'speaking'
        : status === 'connecting'
          ? 'reasoning'
          : 'listening';

  const statusText = audioBlocked
    ? 'Tap to unlock live voice audio'
    : status === 'connecting'
      ? textOnlyMode
        ? 'Connecting Voice Text Mode...'
        : 'Connecting live voice...'
      : status === 'speaking'
        ? 'AETHER Speaking'
        : status === 'error'
          ? 'Microphone Access Blocked'
          : textOnlyMode
            ? 'Voice Text Mode · Type & Hear AETHER'
            : muted
              ? 'Microphone Paused'
              : 'Listening · Speak naturally';

  const latestCaption =
    status === 'speaking' && outputTranscript
      ? outputTranscript
      : inputTranscript || outputTranscript || '';

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';
  const canSendCommand = status === 'listening' || status === 'speaking';

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || !canSendCommand) return;
    setCommandInput('');
    onSendTextCommand(trimmed);
  };

  if (minimized) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="fixed bottom-20 lg:bottom-6 right-5 z-40 rounded-2xl border border-white/15 bg-[#070a12] shadow-[0_20px_56px_rgba(0,0,0,0.85)] px-3.5 py-2.5 flex items-center gap-3 max-w-[min(calc(100vw-2rem),400px)]"
        role="region"
        aria-label="Live Voice Bar"
      >
        <button
          type="button"
          onClick={audioBlocked ? onUnlockAudio : () => setMinimized(false)}
          className="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <AetherOrb state={orbState} size={34} audioLevel={micLevel} reducedMotion={reducedMotion} />
          <div className="text-xs min-w-0 flex-1">
            <div className="text-white font-semibold flex items-center gap-1.5">
              <span className="truncate">{statusText}</span>
              {autoListenEnabled && !audioBlocked && status === 'listening' && !muted && !textOnlyMode && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              )}
            </div>
            <div className="text-zinc-400 text-[11px] truncate mt-0.5">
              {latestCaption || (autoListenEnabled ? `Hands-free · ${voiceName}` : voiceName)}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {!textOnlyMode && (
            <button
              type="button"
              onClick={onToggleMute}
              className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-200 transition-colors"
              aria-label={muted ? 'Resume microphone' : 'Pause microphone'}
              title={muted ? 'Resume microphone' : 'Pause microphone'}
            >
              {muted ? <MicOff className="w-4 h-4 text-amber-400" /> : <Mic className="w-4 h-4 text-cyan-300" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-300 transition-colors"
            aria-label="Expand Voice HUD"
            title="Expand Voice HUD"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onStop}
            className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 transition-colors"
            aria-label="Stop live voice listening"
            title="Stop listening"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl rounded-3xl border border-white/16 bg-[#070a12] shadow-[0_28px_90px_rgba(0,0,0,0.9)] p-5 space-y-4"
      role="region"
      aria-label="AETHER Live Voice Command HUD"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <AetherOrb state={orbState} size={54} audioLevel={micLevel} reducedMotion={reducedMotion} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-white truncate">{statusText}</span>
              {status === 'speaking' && <Volume2 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />}
            </div>
            <div className="text-xs text-zinc-400 truncate mt-0.5">
              {textOnlyMode
                ? 'Type any command below — AETHER will execute tools and speak back aloud.'
                : 'Speak naturally in English, Hindi, or Hinglish — AETHER listens and responds automatically.'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleAutoListen}
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
              autoListenEnabled
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                : 'border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
            }`}
            title="Automatically start listening whenever AETHER opens"
          >
            <Ear className="w-3.5 h-3.5" />
            <span>{autoListenEnabled ? 'Auto ON' : 'Auto OFF'}</span>
          </button>

          <select
            value={voiceName}
            onChange={(e) => onChangeVoice(e.target.value)}
            aria-label="AETHER voice preset"
            className="glass-input rounded-xl px-2.5 py-1.5 text-xs focus:outline-none"
          >
            {VOICES.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          {!textOnlyMode && (
            <button
              type="button"
              onClick={onToggleMute}
              disabled={status === 'error' || status === 'connecting'}
              className={`p-2 rounded-xl border transition-colors ${
                muted
                  ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                  : 'border-white/12 bg-white/[0.05] text-cyan-300 hover:bg-white/[0.1]'
              }`}
              aria-label={muted ? 'Resume microphone' : 'Pause microphone'}
              title={muted ? 'Resume microphone' : 'Pause microphone'}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onReconnect}
            className="p-2 rounded-xl border border-white/12 bg-white/[0.05] text-zinc-300 hover:text-white hover:bg-white/[0.1]"
            aria-label="Reconnect live voice session"
            title="Reconnect"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="p-2 rounded-xl border border-white/12 bg-white/[0.05] text-zinc-300 hover:text-white hover:bg-white/[0.1]"
            aria-label="Minimize Voice HUD"
            title="Minimize"
          >
            <ChevronDown className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onStop}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/25 text-xs font-medium text-rose-300 transition-colors"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        </div>
      </div>

      {audioBlocked && (
        <button
          type="button"
          onClick={onUnlockAudio}
          className="w-full rounded-xl border border-cyan-400/35 bg-cyan-500/12 hover:bg-cyan-500/20 px-3.5 py-2.5 text-xs font-medium text-cyan-200 text-left transition-colors"
        >
          Your browser paused audio until your first tap. Click here to unlock live voice playback and microphone input.
        </button>
      )}

      {/* Live Acoustic Level Bar */}
      {!textOnlyMode && (
        <div className="h-1 bg-white/10 rounded-full overflow-hidden" aria-hidden="true">
          <div
            className="h-full bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500 transition-all duration-75"
            style={{
              width: `${Math.max(status === 'listening' && !muted ? 4 : 0, Math.round(micLevel * 100))}%`,
            }}
          />
        </div>
      )}

      {/* Error & Permission Recovery Bar */}
      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 space-y-3 text-xs text-rose-200">
          <div className="leading-relaxed">{error}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onStartTextOnly}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white hover:bg-zinc-200 text-black font-semibold transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Use Voice Text Mode (No Mic)</span>
            </button>
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-white/14 bg-white/[0.06] text-zinc-200 hover:text-white font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Standalone Window</span>
            </a>
          </div>
        </div>
      )}

      {/* Live Transcript Readout */}
      {(inputTranscript || outputTranscript) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1">
            <div className="text-[11px] font-medium text-zinc-400">You</div>
            <div className="text-white leading-relaxed min-h-[1.25rem]">
              {inputTranscript || (textOnlyMode ? 'Type a command below...' : 'Listening...')}
            </div>
          </div>
          <div className="rounded-xl bg-cyan-500/[0.07] border border-cyan-400/25 p-3 space-y-1">
            <div className="text-[11px] font-medium text-cyan-300">AETHER</div>
            <div className="text-white leading-relaxed min-h-[1.25rem]">
              {outputTranscript || 'Ready'}
            </div>
          </div>
        </div>
      )}

      {/* Inline Voice Text Command Bar */}
      {canSendCommand && (
        <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            placeholder={
              textOnlyMode
                ? 'Command AETHER (e.g., "Search latest AI news" or "Create a task")...'
                : 'Or type a command into Live Voice...'
            }
            className="flex-1 glass-input rounded-full px-4 py-2 text-xs focus:outline-none min-w-0"
          />
          <button
            type="submit"
            disabled={!commandInput.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-zinc-200 disabled:opacity-35 text-black text-xs font-semibold transition-colors shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      )}

      {/* Voice-proposed Memory Explicit Approval */}
      {voiceMemoryProposal && (
        <div className="rounded-xl border border-violet-400/35 bg-violet-500/12 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="min-w-0 flex-1">
            <div className="text-violet-200 font-semibold">
              Approve memory: {voiceMemoryProposal.title}
            </div>
            <div className="text-zinc-300 truncate mt-0.5">{voiceMemoryProposal.content}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onApproveVoiceMemory(voiceMemoryProposal)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-medium"
            >
              <Check className="w-3.5 h-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={onDismissVoiceMemory}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
              aria-label="Dismiss voice memory proposal"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Executed Voice Commands Feed */}
      {recentCommands.length > 0 && (
        <div className="border-t border-white/10 pt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-300">
          {recentCommands.slice(0, 3).map((cmd) => (
            <span key={cmd.id} className="inline-flex items-center gap-1.5 font-mono">
              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
              <span>{cmd.command}</span>
            </span>
          ))}
        </div>
      )}
    </motion.div>
  );
}
