import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

export type SpatialEnvironmentId =
  | 'obsidian'
  | 'jarvis'
  | 'nebula'
  | 'horizon'
  | 'atrium'
  | 'alpine';

export interface SpatialEnvironmentSpec {
  id: SpatialEnvironmentId;
  label: string;
  tone: 'dark' | 'light';
  imageUrl: string | null;
  previewGradient: string;
}

export const SPATIAL_ENVIRONMENTS: SpatialEnvironmentSpec[] = [
  {
    id: 'obsidian',
    label: 'Pure Black',
    tone: 'dark',
    imageUrl: null,
    previewGradient: 'linear-gradient(180deg, #000000 0%, #050507 100%)',
  },
  {
    id: 'jarvis',
    label: 'Jarvis Aurora',
    tone: 'dark',
    imageUrl: null,
    previewGradient:
      'radial-gradient(circle at 24% 28%, rgba(34,211,238,0.58) 0%, transparent 52%), radial-gradient(circle at 78% 72%, rgba(168,85,247,0.54) 0%, transparent 56%), linear-gradient(135deg, #000000 0%, #070712 50%, #0a0414 100%)',
  },
  {
    id: 'nebula',
    label: 'Cyber Prism',
    tone: 'dark',
    imageUrl: null,
    previewGradient:
      'radial-gradient(circle at 20% 75%, rgba(236,72,153,0.48) 0%, transparent 50%), radial-gradient(circle at 80% 24%, rgba(6,182,212,0.56) 0%, transparent 52%), linear-gradient(145deg, #020206 0%, #0b071c 55%, #12041c 100%)',
  },
  {
    id: 'horizon',
    label: 'Alpine Lake HD',
    tone: 'light',
    imageUrl: '/src/assets/images/hd_glass_horizon_1797231337167.jpg',
    previewGradient: 'linear-gradient(180deg, #cce8fa 0%, #6bb7d8 52%, #1e7ea3 100%)',
  },
  {
    id: 'atrium',
    label: 'Ocean Pavilion HD',
    tone: 'light',
    imageUrl: '/src/assets/images/hd_glass_atrium_1797231336740.jpg',
    previewGradient: 'linear-gradient(180deg, #e0f2fe 0%, #7dd3fc 52%, #0284c7 100%)',
  },
  {
    id: 'alpine',
    label: 'Cloud Terrace HD',
    tone: 'light',
    imageUrl: '/src/assets/images/spatial_daylight_alpine_1797230787522.jpg',
    previewGradient: 'linear-gradient(180deg, #f0f9ff 0%, #bae6fd 55%, #38bdf8 100%)',
  },
];

export function isDarkSpatialEnvironment(envId: SpatialEnvironmentId): boolean {
  const found = SPATIAL_ENVIRONMENTS.find((env) => env.id === envId);
  return found ? found.tone === 'dark' : true;
}

function AmbientMicroParticles({ reducedMotion }: { reducedMotion: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = 48;
    const stars = Array.from({ length: count }, (_, idx) => {
      const seed = (idx * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 37) % 233280) / 233280;
      const r3 = ((seed * 101) % 233280) / 233280;
      const hue = idx % 3 === 0 ? '34, 211, 238' : idx % 3 === 1 ? '167, 139, 250' : '226, 232, 240';
      return {
        x: r1 * width,
        y: r2 * height,
        vx: (r3 - 0.5) * 0.14,
        vy: -0.05 - r3 * 0.12,
        radius: 0.7 + r3 * 1.15,
        alpha: 0.10 + r2 * 0.22,
        phase: r1 * Math.PI * 2,
        hue,
      };
    });

    const drawFrame = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const t = time * 0.001;
      for (const s of stars) {
        if (!reducedMotion) {
          s.x += s.vx;
          s.y += s.vy;
          if (s.x < -10) s.x = width + 10;
          if (s.x > width + 10) s.x = -10;
          if (s.y < -10) s.y = height + 10;
          if (s.y > height + 10) s.y = -10;
        }
        const twinkle = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(t * 1.1 + s.phase);
        ctx.fillStyle = `rgba(${s.hue}, ${(s.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(0);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-none opacity-80"
      aria-hidden="true"
    />
  );
}

interface SpatialBackdropProps {
  environment: SpatialEnvironmentId;
  reducedMotion?: boolean;
}

export function SpatialBackdrop({ environment, reducedMotion = false }: SpatialBackdropProps) {
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const offsetX = useSpring(rawX, { stiffness: 70, damping: 24 });
  const offsetY = useSpring(rawY, { stiffness: 70, damping: 24 });

  useEffect(() => {
    if (reducedMotion) {
      rawX.set(0);
      rawY.set(0);
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const nx = e.clientX / window.innerWidth - 0.5;
      const ny = e.clientY / window.innerHeight - 0.5;
      rawX.set(-nx * 18);
      rawY.set(-ny * 12);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [reducedMotion, rawX, rawY]);

  const activeEnv =
    SPATIAL_ENVIRONMENTS.find((env) => env.id === environment) ?? SPATIAL_ENVIRONMENTS[0];
  const showImage = Boolean(activeEnv.imageUrl && !failedUrls[activeEnv.imageUrl]);
  const isDark = activeEnv.tone === 'dark';

  return (
    <div
      className={`fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none ${
        isDark ? 'bg-black' : 'aether-spatial-bg'
      }`}
      aria-hidden="true"
    >
      {/* Pure Jet-Black default — zero blueish haze, subtle volumetric depth at center */}
      {activeEnv.id === 'obsidian' && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(44% 40% at 50% 44%, rgba(14, 165, 233, 0.055) 0%, rgba(124, 58, 237, 0.025) 45%, #000000 100%)',
          }}
        />
      )}

      {/* Optional Colorful Dark Backdrops */}
      {isDark && activeEnv.id !== 'obsidian' && (
        <motion.div
          key={activeEnv.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          style={reducedMotion ? undefined : { x: offsetX, y: offsetY }}
          className="absolute -inset-8"
        >
          {activeEnv.id === 'jarvis' && (
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(56% 48% at 18% 22%, rgba(6, 182, 212, 0.24) 0%, transparent 66%), radial-gradient(54% 50% at 84% 78%, rgba(147, 51, 234, 0.26) 0%, transparent 66%), linear-gradient(145deg, #000000 0%, #05050d 55%, #080412 100%)',
              }}
            />
          )}

          {activeEnv.id === 'nebula' && (
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(56% 48% at 18% 78%, rgba(236, 72, 153, 0.26) 0%, transparent 64%), radial-gradient(56% 50% at 82% 20%, rgba(34, 211, 238, 0.28) 0%, transparent 64%), radial-gradient(50% 45% at 50% 50%, rgba(139, 92, 246, 0.20) 0%, transparent 68%), linear-gradient(145deg, #000000 0%, #070514 55%, #100418 100%)',
              }}
            />
          )}
        </motion.div>
      )}

      {isDark && <AmbientMicroParticles reducedMotion={reducedMotion} />}

      {/* Daylight HD Wallpaper Backdrops */}
      {showImage && activeEnv.imageUrl && (
        <motion.img
          key={activeEnv.imageUrl}
          src={activeEnv.imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() =>
            setFailedUrls((prev) => ({
              ...prev,
              [activeEnv.imageUrl!]: true,
            }))
          }
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          style={reducedMotion ? undefined : { x: offsetX, y: offsetY }}
          className="w-full h-full object-cover scale-[1.06] contrast-[1.05] saturate-[1.12]"
        />
      )}
    </div>
  );
}

