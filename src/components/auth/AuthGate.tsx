import { useState, type MouseEvent } from 'react';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { signInWithGoogle } from '../../lib/firebase';
import { SpatialBackdrop } from '../layout/SpatialBackdrop';
import { AetherOrb } from '../orb/AetherOrb';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rotateX = useSpring(rawY, { stiffness: 150, damping: 22 });
  const rotateY = useSpring(rawX, { stiffness: 150, damping: 22 });

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rawX.set(nx * 7);
    rawY.set(-ny * 7);
  };

  const handleMouseLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen aether-jarvis-dark text-zinc-100 flex flex-col justify-between p-5 lg:p-10 relative overflow-hidden">
      <SpatialBackdrop environment="obsidian" />

      <header className="max-w-5xl w-full mx-auto relative z-10">
        <div className="glass-chrome-bar rounded-full h-12 px-5 flex items-center justify-between">
          <span
            className="text-sm font-semibold tracking-[0.28em] aether-chrome-text"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            AETHER
          </span>
          <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-400">
            Personal AI Operating System
          </span>
        </div>
      </header>

      <main className="max-w-5xl w-full mx-auto py-8 flex flex-col items-center relative z-10">
        <div className="glass-window rounded-[34px] p-8 lg:p-12 w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-cyan-300/90">
              Voice-First Core · Multimodal Intelligence · Mac Automation
            </div>
            <h1
              className="text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.08]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Your futuristic personal AI operating system.
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-xl">
              Command AETHER by voice or text to run live cited research, edit images and analyze
              files, automate your Mac, and manage user-approved memory inside a private obsidian
              workspace.
            </p>

            <div className="pt-1 space-y-3">
              <button
                type="button"
                disabled={loading}
                onClick={handleSignIn}
                className="inline-flex items-center gap-3 px-6 py-3 rounded-full bg-white text-black hover:bg-zinc-200 disabled:opacity-60 font-semibold text-sm shadow-[0_0_32px_rgba(34,211,238,0.22)] transition-all"
              >
                <span>{loading ? 'Signing in...' : 'Sign in with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {error && (
                <p className="text-xs text-rose-300 max-w-md" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className="pt-6 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-zinc-400">
              <div className="space-y-1">
                <div className="text-white font-semibold flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-cyan-400" />
                  Owner-isolated workspace
                </div>
                <p className="leading-relaxed">
                  Projects, tasks, memories, and audit logs stay private to your signed-in account.
                </p>
              </div>
              <div className="space-y-1">
                <div className="text-white font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-violet-400" />
                  Explicit verification controls
                </div>
                <p className="leading-relaxed">
                  External messages require approval, memories save only on consent, and Emergency Stop halts active runs.
                </p>
              </div>
            </div>
          </div>

          <div
            className="lg:col-span-5"
            style={{ perspective: 1000 }}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <motion.div
              style={{ rotateX, rotateY }}
              className="rounded-[28px] border border-white/10 bg-[#04060b] p-8 flex flex-col items-center justify-center"
            >
              <AetherOrb state={loading ? 'reasoning' : 'idle'} size={250} trackGlobalPointer />
              <div className="mt-5 text-center space-y-1">
                <div
                  className="text-sm font-semibold tracking-[0.28em] aether-chrome-text"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  AETHER
                </div>
                <div className="text-[11px] text-zinc-500 font-mono">
                  Sign in to initialize core
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto relative z-10 text-xs text-zinc-500 flex flex-wrap items-center justify-between gap-4">
        <span>AETHER Personal OS</span>
        <span>Server-side AI · Voice & Explicit Audit Control</span>
      </footer>
    </div>
  );
}
