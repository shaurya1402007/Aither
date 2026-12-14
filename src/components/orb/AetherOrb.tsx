import { useEffect, useRef, useState, type PointerEvent, type TouchEvent } from 'react';
import { orbAudioTelemetry } from '../../lib/orbAudioTelemetry';
import type { OrbState } from '../../types/aether';
import { QuantumOrbEngine } from './QuantumOrbWebGL';

interface AetherOrbProps {
  state: OrbState;
  size?: number;
  audioLevel?: number;
  reducedMotion?: boolean;
  trackGlobalPointer?: boolean;
  label?: string;
}

const FALLBACK_PALETTES: Record<
  OrbState,
  { cyan: string; blue: string; violet: string; hot: string; speed: number; scan: boolean }
> = {
  idle: { cyan: '#22F3FF', blue: '#2B7FFF', violet: '#A855F7', hot: '#F5D0FE', speed: 0.52, scan: false },
  listening: { cyan: '#00F7FF', blue: '#38BDF8', violet: '#818CF8', hot: '#E0F7FF', speed: 1.15, scan: false },
  reasoning: { cyan: '#67E8F9', blue: '#4F46E5', violet: '#C084FC', hot: '#FAF5FF', speed: 1.55, scan: false },
  speaking: { cyan: '#38F2FF', blue: '#2563EB', violet: '#A855F7', hot: '#FFFFFF', speed: 1.32, scan: false },
  searching: { cyan: '#2DD4BF', blue: '#0EA5E9', violet: '#6366F1', hot: '#CCFBF1', speed: 1.45, scan: true },
  executing: { cyan: '#38E8FF', blue: '#2563EB', violet: '#7C3AED', hot: '#E0F2FE', speed: 1.65, scan: true },
  awaiting_approval: { cyan: '#FDE047', blue: '#F59E0B', violet: '#A855F7', hot: '#FEF9C3', speed: 0.65, scan: false },
  halted: { cyan: '#F43F5E', blue: '#881337', violet: '#64748B', hot: '#FFE4E6', speed: 0, scan: false },
  error: { cyan: '#FB7185', blue: '#DC2626', violet: '#F59E0B', hot: '#FEE2E2', speed: 0.4, scan: false },
};

/**
 * HiDPI Canvas2D holographic crystal fallback (used for compact HUD orbs < 88px
 * to conserve WebGL contexts and as a graceful fallback if WebGL is unavailable).
 */
function FallbackCanvasOrb({
  state,
  size,
  audioLevel,
  reducedMotion,
}: {
  state: OrbState;
  size: number;
  audioLevel: number;
  reducedMotion: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef(audioLevel);

  useEffect(() => {
    audioRef.current = Math.max(0, Math.min(1, audioLevel));
  }, [audioLevel]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const mediaReduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const isStatic = reducedMotion || mediaReduce || state === 'halted';

    let rafId = 0;
    let phase = 0.8;
    let smoothedAudio = 0;
    let lastTs = performance.now();

    const starCount = size >= 120 ? 52 : 22;

    const draw = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const palette = FALLBACK_PALETTES[state];
      const liveAudio = isStatic
        ? 0
        : Math.max(audioRef.current, orbAudioTelemetry.micLevel, orbAudioTelemetry.outputLevel);
      smoothedAudio += (liveAudio - smoothedAudio) * Math.min(1, dt * 14);
      if (!isStatic) {
        phase += dt * (palette.speed + smoothedAudio * 1.6);
      }

      const cx = size / 2;
      const cy = size / 2;
      const r = size * (0.37 + smoothedAudio * 0.03);

      ctx.clearRect(0, 0, size, size);

      // Soft volumetric outer aura
      const aura = ctx.createRadialGradient(cx, cy, r * 0.65, cx, cy, r * 1.32);
      aura.addColorStop(0, `${palette.cyan}40`);
      aura.addColorStop(0.55, `${palette.violet}24`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.32, 0, Math.PI * 2);
      ctx.fill();

      // Deep obsidian cavity interior
      const cavity = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      cavity.addColorStop(0, '#020208');
      cavity.addColorStop(0.68, '#080518');
      cavity.addColorStop(0.88, `${palette.violet}55`);
      cavity.addColorStop(1, `${palette.cyan}88`);
      ctx.fillStyle = cavity;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Sparkling inner violet/cyan constellation stars
      for (let i = 0; i < starCount; i++) {
        const a = i * 2.39996 + phase * (0.28 + (i % 5) * 0.08);
        const dist = r * (0.12 + (((i * 37) % 100) / 100) * 0.64);
        const sx = cx + Math.cos(a) * dist;
        const sy = cy + Math.sin(a * 1.07) * dist * 0.92;
        const twinkle = 0.45 + 0.55 * Math.sin(phase * 2.4 + i * 1.7);
        const sr = Math.max(0.6, (size / 140) * (i % 7 === 0 ? 2.1 : 1.1) * (0.7 + twinkle * 0.4));
        ctx.fillStyle = i % 3 === 0 ? palette.hot : i % 3 === 1 ? palette.violet : palette.cyan;
        ctx.globalAlpha = 0.4 + twinkle * 0.58;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Sweeping diagonal iridescent liquid-glass arc
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      ctx.strokeStyle = `${palette.cyan}B8`;
      ctx.lineWidth = Math.max(1.1, size * 0.012);
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        r * 1.15,
        r * 0.34,
        -0.68 + Math.sin(phase * 0.35) * 0.08,
        0,
        Math.PI * 2,
      );
      ctx.stroke();

      ctx.strokeStyle = `${palette.blue}99`;
      ctx.lineWidth = Math.max(0.9, size * 0.01);
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        r * 1.08,
        r * 0.46,
        0.58 - Math.cos(phase * 0.3) * 0.08,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
      ctx.restore();

      // Razor-crisp cyan Fresnel glass rim
      const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      rim.addColorStop(0, palette.cyan);
      rim.addColorStop(0.5, palette.blue);
      rim.addColorStop(1, palette.violet);
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(1.25, size * 0.022);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Active scanning sweep arc for searching / executing states
      if (palette.scan) {
        ctx.strokeStyle = palette.cyan;
        ctx.lineWidth = Math.max(1.2, size * 0.016);
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.14, phase * 1.8, phase * 1.8 + Math.PI * 0.65);
        ctx.stroke();
      }

      if (!isStatic) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [state, size, reducedMotion]);

  return <canvas ref={canvasRef} style={{ width: size, height: size, display: 'block' }} />;
}

export function AetherOrb({
  state,
  size = 168,
  audioLevel = 0,
  reducedMotion = false,
  trackGlobalPointer = false,
  label,
}: AetherOrbProps) {
  const useWebGL = size >= 88;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<QuantumOrbEngine | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const initialStateRef = useRef(state);
  const initialReducedRef = useRef(reducedMotion);
  const initialSizeRef = useRef(size);

  // Initialize Three.js WebGL engine once per mounted Hero orb
  useEffect(() => {
    if (!useWebGL || webglFailed || !mountRef.current) return;

    const mountEl = mountRef.current;
    const mediaReduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    try {
      const engine = new QuantumOrbEngine(
        mountEl,
        initialSizeRef.current,
        initialStateRef.current,
        initialReducedRef.current || mediaReduce,
      );
      engineRef.current = engine;

      const canvas = mountEl.querySelector('canvas');
      const onContextLost = (ev: Event) => {
        ev.preventDefault();
        setWebglFailed(true);
      };
      const onContextRestored = () => {
        setWebglFailed(false);
      };
      canvas?.addEventListener('webglcontextlost', onContextLost);
      canvas?.addEventListener('webglcontextrestored', onContextRestored);

      return () => {
        canvas?.removeEventListener('webglcontextlost', onContextLost);
        canvas?.removeEventListener('webglcontextrestored', onContextRestored);
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setWebglFailed(true);
      return undefined;
    }
  }, [useWebGL, webglFailed]);

  // Smooth global cursor parallax & magnetic attraction across the viewport
  useEffect(() => {
    if (!useWebGL || !trackGlobalPointer || reducedMotion) return;
    const mediaReduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (mediaReduce) return;

    const onGlobalPointerMove = (e: globalThis.PointerEvent) => {
      const engine = engineRef.current;
      const el = wrapperRef.current;
      if (!engine || !el) return;
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const span = Math.max(rect.width * 1.45, 360);
      const nx = Math.max(-1, Math.min(1, (e.clientX - centerX) / span));
      const ny = Math.max(-1, Math.min(1, (e.clientY - centerY) / span));
      engine.setPointer(nx, ny);
    };

    const onGlobalPointerLeave = () => {
      engineRef.current?.setPointer(0, 0);
    };

    window.addEventListener('pointermove', onGlobalPointerMove, { passive: true });
    document.addEventListener('mouseleave', onGlobalPointerLeave);
    return () => {
      window.removeEventListener('pointermove', onGlobalPointerMove);
      document.removeEventListener('mouseleave', onGlobalPointerLeave);
    };
  }, [useWebGL, trackGlobalPointer, reducedMotion]);

  useEffect(() => {
    engineRef.current?.setState(state);
  }, [state]);

  useEffect(() => {
    engineRef.current?.setAudioLevel(audioLevel);
  }, [audioLevel]);

  useEffect(() => {
    const mediaReduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    engineRef.current?.setReducedMotion(reducedMotion || mediaReduce);
  }, [reducedMotion]);

  useEffect(() => {
    engineRef.current?.resize(size);
  }, [size]);

  const updatePointerFromClient = (clientX: number, clientY: number, el: HTMLDivElement) => {
    if (!engineRef.current) return;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    engineRef.current.setPointer(nx, ny);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (trackGlobalPointer) return;
    updatePointerFromClient(e.clientX, e.clientY, e.currentTarget);
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    updatePointerFromClient(touch.clientX, touch.clientY, e.currentTarget);
  };

  const handlePointerDown = () => {
    engineRef.current?.triggerInteractionPulse();
  };

  const handlePointerReset = () => {
    if (trackGlobalPointer) return;
    engineRef.current?.setPointer(0, 0);
  };

  return (
    <div
      ref={wrapperRef}
      className="relative inline-flex items-center justify-center select-none shrink-0 touch-manipulation"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? `AETHER Holographic Core state: ${state.replace('_', ' ')}`}
      onPointerMove={useWebGL ? handlePointerMove : undefined}
      onPointerDown={useWebGL ? handlePointerDown : undefined}
      onPointerLeave={useWebGL ? handlePointerReset : undefined}
      onTouchMove={useWebGL ? handleTouchMove : undefined}
      onTouchEnd={useWebGL ? handlePointerReset : undefined}
    >
      {useWebGL && !webglFailed ? (
        <div
          ref={mountRef}
          className="w-full h-full pointer-events-none"
          style={{ width: size, height: size }}
        />
      ) : (
        <FallbackCanvasOrb
          state={state}
          size={size}
          audioLevel={audioLevel}
          reducedMotion={reducedMotion}
        />
      )}
    </div>
  );
}
