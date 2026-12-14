import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { orbAudioTelemetry } from '../../lib/orbAudioTelemetry';
import type { OrbState } from '../../types/aether';

interface StateVisualTarget {
  cyanRim: THREE.Color;
  blueBand: THREE.Color;
  violetCore: THREE.Color;
  sparkleHot: THREE.Color;
  auraColor: THREE.Color;
  speedMul: number;
  waveAmp: number;
  waveFreq: number;
  expansion: number;
  glowStrength: number;
  ringOpacity: number;
  scanStrength: number;
  waveformGain: number;
  ribbonSpeed: number;
  coreSwirl: number;
}

const STATE_TARGETS: Record<OrbState, StateVisualTarget> = {
  idle: {
    cyanRim: new THREE.Color('#22F3FF'),
    blueBand: new THREE.Color('#2B7FFF'),
    violetCore: new THREE.Color('#9D4EDD'),
    sparkleHot: new THREE.Color('#F5D0FE'),
    auraColor: new THREE.Color('#06B6D4'),
    speedMul: 0.44,
    waveAmp: 0.085,
    waveFreq: 1.55,
    expansion: 1.0,
    glowStrength: 0.88,
    ringOpacity: 0.24,
    scanStrength: 0.0,
    waveformGain: 0.16,
    ribbonSpeed: 0.28,
    coreSwirl: 0.26,
  },
  listening: {
    cyanRim: new THREE.Color('#00F7FF'),
    blueBand: new THREE.Color('#38BDF8'),
    violetCore: new THREE.Color('#818CF8'),
    sparkleHot: new THREE.Color('#E0F7FF'),
    auraColor: new THREE.Color('#22D3EE'),
    speedMul: 0.88,
    waveAmp: 0.145,
    waveFreq: 1.85,
    expansion: 1.07,
    glowStrength: 1.14,
    ringOpacity: 0.56,
    scanStrength: 0.15,
    waveformGain: 1.0,
    ribbonSpeed: 0.55,
    coreSwirl: 0.62,
  },
  reasoning: {
    cyanRim: new THREE.Color('#5CE1FF'),
    blueBand: new THREE.Color('#4F46E5'),
    violetCore: new THREE.Color('#C084FC'),
    sparkleHot: new THREE.Color('#FAF5FF'),
    auraColor: new THREE.Color('#8B5CF6'),
    speedMul: 1.38,
    waveAmp: 0.155,
    waveFreq: 2.2,
    expansion: 1.03,
    glowStrength: 1.12,
    ringOpacity: 0.62,
    scanStrength: 0.35,
    waveformGain: 0.42,
    ribbonSpeed: 1.15,
    coreSwirl: 1.45,
  },
  speaking: {
    cyanRim: new THREE.Color('#38F2FF'),
    blueBand: new THREE.Color('#2563EB'),
    violetCore: new THREE.Color('#A855F7'),
    sparkleHot: new THREE.Color('#FFFFFF'),
    auraColor: new THREE.Color('#38BDF8'),
    speedMul: 1.08,
    waveAmp: 0.165,
    waveFreq: 1.95,
    expansion: 1.08,
    glowStrength: 1.22,
    ringOpacity: 0.64,
    scanStrength: 0.1,
    waveformGain: 1.15,
    ribbonSpeed: 0.72,
    coreSwirl: 0.85,
  },
  searching: {
    cyanRim: new THREE.Color('#2DD4BF'),
    blueBand: new THREE.Color('#0EA5E9'),
    violetCore: new THREE.Color('#6366F1'),
    sparkleHot: new THREE.Color('#CCFBF1'),
    auraColor: new THREE.Color('#14B8A6'),
    speedMul: 1.18,
    waveAmp: 0.12,
    waveFreq: 2.05,
    expansion: 1.04,
    glowStrength: 1.1,
    ringOpacity: 0.72,
    scanStrength: 1.0,
    waveformGain: 0.32,
    ribbonSpeed: 1.32,
    coreSwirl: 1.05,
  },
  executing: {
    cyanRim: new THREE.Color('#38E8FF'),
    blueBand: new THREE.Color('#2563EB'),
    violetCore: new THREE.Color('#7C3AED'),
    sparkleHot: new THREE.Color('#E0F2FE'),
    auraColor: new THREE.Color('#3B82F6'),
    speedMul: 1.32,
    waveAmp: 0.135,
    waveFreq: 2.1,
    expansion: 1.05,
    glowStrength: 1.16,
    ringOpacity: 0.7,
    scanStrength: 0.78,
    waveformGain: 0.46,
    ribbonSpeed: 1.48,
    coreSwirl: 1.32,
  },
  awaiting_approval: {
    cyanRim: new THREE.Color('#FDE047'),
    blueBand: new THREE.Color('#F59E0B'),
    violetCore: new THREE.Color('#A855F7'),
    sparkleHot: new THREE.Color('#FEF9C3'),
    auraColor: new THREE.Color('#F59E0B'),
    speedMul: 0.52,
    waveAmp: 0.09,
    waveFreq: 1.5,
    expansion: 1.02,
    glowStrength: 0.98,
    ringOpacity: 0.58,
    scanStrength: 0.25,
    waveformGain: 0.2,
    ribbonSpeed: 0.42,
    coreSwirl: 0.38,
  },
  error: {
    cyanRim: new THREE.Color('#FB7185'),
    blueBand: new THREE.Color('#DC2626'),
    violetCore: new THREE.Color('#F59E0B'),
    sparkleHot: new THREE.Color('#FEE2E2'),
    auraColor: new THREE.Color('#EF4444'),
    speedMul: 0.34,
    waveAmp: 0.095,
    waveFreq: 1.45,
    expansion: 0.97,
    glowStrength: 0.9,
    ringOpacity: 0.44,
    scanStrength: 0.0,
    waveformGain: 0.18,
    ribbonSpeed: 0.25,
    coreSwirl: 0.22,
  },
  halted: {
    cyanRim: new THREE.Color('#F43F5E'),
    blueBand: new THREE.Color('#881337'),
    violetCore: new THREE.Color('#475569'),
    sparkleHot: new THREE.Color('#FFE4E6'),
    auraColor: new THREE.Color('#BE123C'),
    speedMul: 0.0,
    waveAmp: 0.03,
    waveFreq: 1.1,
    expansion: 0.93,
    glowStrength: 0.58,
    ringOpacity: 0.24,
    scanStrength: 0.0,
    waveformGain: 0.0,
    ribbonSpeed: 0.0,
    coreSwirl: 0.0,
  },
};

let cachedSoftwareGl: boolean | null = null;
function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = true;
    return true;
  }
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

// ============================================================================
// CUSTOM GLSL SHADERS — IRIDESCENT LIQUID-CRYSTAL HOLOGRAPHIC JARVIS CORE
// ============================================================================

const SIMPLEX_NOISE_GLSL = `
  vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 1.0 / 7.0;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }
`;

// 1. Deep Obsidian Inner Cavity Shader — gives that breathtaking pitch-black velvet center
//    rimmed with soft ultraviolet nebula depth so inner constellation sparkles pop dramatically.
const CAVITY_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vObjPos;

  void main() {
    vObjPos = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CAVITY_FRAGMENT = `
  uniform vec3 uVioletCore;
  uniform vec3 uBlueBand;
  uniform vec3 uCyanRim;
  uniform float uTime;
  uniform float uAudio;
  uniform float uGlow;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vObjPos;

  void main() {
    vec3 viewDir = normalize(vViewPos);
    float ndotv = clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.6);

    // Subtle organic internal nebula sweep around inner edges, pitch black in the very center
    float diag = sin(vObjPos.x * 2.2 - vObjPos.y * 2.4 + uTime * 0.45) * 0.5 + 0.5;
    vec3 edgeNebula = mix(uVioletCore, uBlueBand, diag) * fresnel * (0.48 + uAudio * 0.25);
    vec3 rimTint = uCyanRim * pow(1.0 - ndotv, 5.2) * 0.42;
    vec3 baseVoid = vec3(0.008, 0.006, 0.018);

    vec3 col = baseVoid + (edgeNebula + rimTint) * clamp(uGlow, 0.5, 1.3);
    gl_FragColor = vec4(col, 0.94);
  }
`;

// 2. Iridescent Liquid-Glass / Crystal-Chrome Outer Shell Shader
//    Delivers thin-film chromatic dispersion (electric cyan outer rim, sapphire blue mid-band,
//    ultraviolet inner curve, razor-sharp diagonal liquid-glass caustic streaks, and mouse glint).
const GLASS_SHELL_VERTEX = `
  ${SIMPLEX_NOISE_GLSL}

  uniform float uTime;
  uniform float uAudio;
  uniform float uWaveAmp;
  uniform float uWaveFreq;
  uniform float uClickWave;
  uniform vec2 uPointer;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldNormal;
  varying vec3 vObjPos;
  varying float vDisplace;

  void main() {
    vec3 dir = normalize(position);
    float n = snoise(dir * (uWaveFreq * 0.9) + vec3(uTime * 0.28, -uTime * 0.22, uTime * 0.18));
    float breathing = sin(uTime * 1.15) * 0.012;

    // Subtle cursor magnetic pull on the liquid-glass outer membrane
    vec3 pointerDir = normalize(vec3(uPointer.x * 0.85, -uPointer.y * 0.85, 1.15));
    float pointerPull = pow(max(0.0, dot(dir, pointerDir)), 6.0) * length(uPointer) * 0.045;

    float disp = n * (uWaveAmp * 0.36 + uAudio * 0.06) + breathing + pointerPull + uClickWave * 0.035;
    vec3 pos = position + dir * disp;

    vObjPos = pos;
    vDisplace = disp;
    vNormal = normalize(normalMatrix * normalize(normal + dir * n * 0.14));
    vWorldNormal = normalize(mat3(modelMatrix) * dir);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const GLASS_SHELL_FRAGMENT = `
  uniform vec3 uCyanRim;
  uniform vec3 uBlueBand;
  uniform vec3 uVioletCore;
  uniform vec3 uSparkleHot;
  uniform float uTime;
  uniform float uAudio;
  uniform float uGlow;
  uniform float uScanStrength;
  uniform float uClickWave;
  uniform vec2 uPointer;

  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vWorldNormal;
  varying vec3 vObjPos;
  varying float vDisplace;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 2.35);
    float sharpRim = pow(1.0 - ndotv, 5.4);
    float innerBand = smoothstep(0.18, 0.72, 1.0 - ndotv) * (1.0 - smoothstep(0.76, 0.98, 1.0 - ndotv));

    // Thin-film chromatic interference pattern (cyan outer edge -> sapphire blue -> ultraviolet inner arc)
    float angle = atan(vObjPos.y, vObjPos.x);
    float swirl = sin(angle * 2.0 - uTime * 0.55 + vObjPos.z * 2.6) * 0.5 + 0.5;
    float diagBandA = exp(-pow((vObjPos.x * 0.68 - vObjPos.y * 0.73 - sin(uTime * 0.35) * 0.16) * 3.4, 2.0));
    float diagBandB = exp(-pow((vObjPos.x * 0.68 - vObjPos.y * 0.73 + 0.42 + cos(uTime * 0.28) * 0.12) * 5.8, 2.0));
    float fineSlice = exp(-pow((vObjPos.x * 0.72 - vObjPos.y * 0.69 - 0.36) * 16.0, 2.0));

    // Upper-left ultraviolet & sapphire refraction arc matching reference aesthetic
    float upperArc = clamp((vObjPos.y * 0.55 - vObjPos.x * 0.25 + 0.45), 0.0, 1.0);
    vec3 chromatic = mix(uBlueBand, uVioletCore, smoothstep(0.28, 0.88, upperArc * 0.7 + swirl * 0.35));
    chromatic = mix(chromatic, uCyanRim, smoothstep(0.52, 0.96, fresnel));

    // Metallic liquid-chrome specular reflections (dual studio light lobes + mouse-reactive caustic)
    vec3 L1 = normalize(vec3(-0.62, 0.78, 0.55));
    vec3 L2 = normalize(vec3(0.76, -0.35, 0.62));
    vec3 LMouse = normalize(vec3(uPointer.x * 1.1, -uPointer.y * 1.1, 1.2));

    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 HM = normalize(LMouse + V);

    float spec1 = pow(max(0.0, dot(N, H1)), 42.0) * 0.92;
    float spec2 = pow(max(0.0, dot(N, H2)), 26.0) * 0.58;
    float specM = pow(max(0.0, dot(N, HM)), 32.0) * (0.28 + length(uPointer) * 0.45);

    // Sweeping horizontal/meridian scan line when Searching or Executing
    float scanY = sin(uTime * 2.8) * 1.05;
    float scanBand = exp(-pow((vObjPos.y - scanY) * 9.5, 2.0)) * uScanStrength;

    // Compose luminous translucent liquid glass — stays crystal-clear in the center so galaxy particles shine!
    vec3 col = chromatic * (fresnel * 1.25 + innerBand * 0.52);
    col += uVioletCore * diagBandA * innerBand * 0.65;
    col += uCyanRim * diagBandB * (0.35 + fresnel * 0.75);
    col += mix(uCyanRim, vec3(1.0), 0.6) * fineSlice * (0.32 + fresnel * 0.5);
    col += mix(uCyanRim, vec3(1.0), 0.72) * sharpRim * (1.08 + uAudio * 0.45);
    col += mix(uSparkleHot, vec3(1.0), 0.5) * (spec1 + spec2 + specM);
    col += uCyanRim * scanBand * 0.85;
    col += uSparkleHot * uClickWave * fresnel * 0.65;

    float alpha = clamp(
      fresnel * 0.88 +
      sharpRim * 0.55 +
      innerBand * 0.24 +
      (spec1 + spec2) * 0.52 +
      fineSlice * 0.26 +
      scanBand * 0.42 +
      uAudio * fresnel * 0.18,
      0.04,
      0.94
    ) * clamp(uGlow, 0.55, 1.25);

    gl_FragColor = vec4(col, alpha);
  }
`;

// 3. Inner Galaxy Constellation Particles Shader (violet/magenta/cyan/white sparkling micro-stars inside core)
const GALAXY_VERTEX = `
  attribute float aSize;
  attribute float aSeed;
  attribute float aRadius;
  attribute float aColorMix;

  uniform float uTime;
  uniform float uAudio;
  uniform float uSwirl;
  uniform float uPixelRatio;
  uniform float uClickWave;
  uniform vec2 uPointer;

  varying float vTwinkle;
  varying float vColorMix;
  varying float vDepth;

  void main() {
    float angle = uTime * (0.22 + aSeed * 0.34) * (0.65 + uSwirl * 0.75) + aSeed * 6.2831;
    float ca = cos(angle);
    float sa = sin(angle);

    vec3 p = position;
    // Differential 3D orbital swirl inside the crystal cavity
    vec3 swirled = vec3(
      p.x * ca - p.z * sa,
      p.y + sin(uTime * 0.9 + aSeed * 12.0) * 0.045,
      p.x * sa + p.z * ca
    );

    // Organic audio expansion + subtle magnetic drift toward cursor
    float radialPulse = 1.0 + uAudio * 0.16 + uClickWave * 0.14;
    swirled *= radialPulse;
    swirled.x += uPointer.x * 0.07 * aRadius;
    swirled.y -= uPointer.y * 0.07 * aRadius;

    vec4 mvPos = modelViewMatrix * vec4(swirled, 1.0);
    gl_Position = projectionMatrix * mvPos;

    vTwinkle = 0.55 + 0.45 * sin(uTime * (2.2 + aSeed * 3.8) + aSeed * 31.4);
    vColorMix = aColorMix;
    vDepth = clamp((mvPos.z + 6.4) / 2.6, 0.0, 1.0);

    float px = aSize * (0.82 + vTwinkle * 0.42 + uAudio * 0.35) * uPixelRatio * (5.4 / max(1.2, -mvPos.z));
    gl_PointSize = clamp(px, 1.4, 9.5);
  }
`;

const GALAXY_FRAGMENT = `
  uniform vec3 uVioletCore;
  uniform vec3 uCyanRim;
  uniform vec3 uSparkleHot;
  uniform float uGlow;

  varying float vTwinkle;
  varying float vColorMix;
  varying float vDepth;

  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float d = dot(c, c);
    if (d > 1.0) discard;

    // Bright diamond-like star core with soft plasma bloom halo
    float core = exp(-d * 10.5);
    float halo = exp(-d * 2.6) * 0.55;
    float intensity = core + halo;

    vec3 baseCol = mix(uVioletCore, uCyanRim, smoothstep(0.55, 0.92, vColorMix));
    vec3 col = mix(baseCol, uSparkleHot, clamp(core * 0.95 + vTwinkle * 0.25, 0.0, 1.0));

    float alpha = intensity * (0.45 + vDepth * 0.55) * (0.68 + vTwinkle * 0.32) * clamp(uGlow, 0.55, 1.3);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

// 4. Interconnected Neural Particle-Wave Shell Shader (thousands of fluid micro-beads wrapping the sphere)
const SHELL_DOTS_VERTEX = `
  ${SIMPLEX_NOISE_GLSL}

  attribute float aSize;
  attribute float aSeed;
  attribute vec2 aLatLon;

  uniform float uTime;
  uniform float uAudio;
  uniform float uWaveAmp;
  uniform float uWaveFreq;
  uniform float uPixelRatio;
  uniform float uClickWave;
  uniform float uScanStrength;
  uniform vec2 uPointer;
  uniform float uSpectrum[32];

  varying float vRim;
  varying float vHeight;
  varying float vDepth;
  varying float vVioletBias;
  varying float vScanHit;

  void main() {
    vec3 dir = normalize(position);

    int specIdx = int(clamp(floor(abs(aLatLon.x * 2.0 - 1.0) * 31.0), 0.0, 31.0));
    float specBoost = uSpectrum[specIdx];

    vec3 flowA = dir * uWaveFreq + vec3(uTime * 0.36, -uTime * 0.28, uTime * 0.22);
    float n1 = snoise(flowA);
    float n2 = snoise(dir * (uWaveFreq * 2.1) + vec3(-uTime * 0.44, uTime * 0.38, n1 * 0.4));

    // Click & state-change meridian shockwave
    float shockBand = exp(-pow((aLatLon.x - (1.0 - uClickWave)) * 7.5, 2.0)) * uClickWave;

    // Cursor magnetic attraction bulge
    vec3 pointerDir = normalize(vec3(uPointer.x * 0.9, -uPointer.y * 0.9, 1.15));
    float pointerProx = pow(max(0.0, dot(dir, pointerDir)), 5.0) * length(uPointer);

    // Searching radar scan wave
    float scanLat = fract(uTime * 0.55);
    float scanHit = exp(-pow((aLatLon.x - scanLat) * 14.0, 2.0)) * uScanStrength;

    float radial = 1.05
      + n1 * (uWaveAmp + uAudio * 0.16)
      + n2 * (uWaveAmp * 0.35)
      + specBoost * 0.18
      + shockBand * 0.16
      + pointerProx * 0.11;

    vec3 displaced = dir * radial;
    vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
    gl_Position = projectionMatrix * mvPos;

    vec3 viewNormal = normalize(normalMatrix * dir);
    vec3 viewDir = normalize(-mvPos.xyz);
    float ndotv = clamp(abs(dot(viewNormal, viewDir)), 0.0, 1.0);
    vRim = pow(1.0 - ndotv, 1.45);
    vHeight = clamp((n1 * 0.5 + 0.5) + specBoost * 0.45, 0.0, 1.0);
    vDepth = clamp((mvPos.z + 6.4) / 3.0, 0.0, 1.0);
    vVioletBias = clamp((-displaced.y * 0.45 + displaced.x * 0.3 + 0.38) * 0.72 + n2 * 0.22, 0.0, 1.0);
    vScanHit = clamp(scanHit + shockBand * 1.2 + specBoost * 0.9, 0.0, 1.0);

    float px = aSize * (0.78 + vRim * 0.46 + uAudio * 0.28 + vScanHit * 0.36) * uPixelRatio * (5.4 / max(1.2, -mvPos.z));
    gl_PointSize = clamp(px, 1.2, 6.2);
  }
`;

const SHELL_DOTS_FRAGMENT = `
  uniform vec3 uCyanRim;
  uniform vec3 uBlueBand;
  uniform vec3 uVioletCore;
  uniform vec3 uSparkleHot;
  uniform float uGlow;

  varying float vRim;
  varying float vHeight;
  varying float vDepth;
  varying float vVioletBias;
  varying float vScanHit;

  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float d = dot(c, c);
    if (d > 1.0) discard;

    float shape = exp(-d * 3.6);
    vec3 col = mix(uBlueBand, uCyanRim, smoothstep(0.25, 0.85, vHeight + vRim * 0.35));
    col = mix(col, uVioletCore, smoothstep(0.45, 0.95, vVioletBias) * 0.65);
    col = mix(col, uSparkleHot, clamp(vScanHit * 0.65, 0.0, 0.8));

    // Keep particles crispest around the silhouette & energy crests so the dark crystal interior stays legible
    float rimMask = mix(0.24, 1.0, smoothstep(0.08, 0.78, vRim + vScanHit * 0.55));
    float depthFade = mix(0.22, 1.0, smoothstep(0.05, 0.9, vDepth));
    float alpha = shape * rimMask * depthFade * 0.78 * clamp(uGlow, 0.55, 1.25);

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`;

// 5. Diagonal Sweeping Liquid-Glass / Chromatic Energy Ribbon Shader
const RIBBON_VERTEX = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const RIBBON_FRAGMENT = `
  uniform vec3 uCyanRim;
  uniform vec3 uBlueBand;
  uniform vec3 uVioletCore;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPulseOffset;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float fresnel = pow(1.0 - abs(dot(N, V)), 1.5);

    // Travelling energy pulse along the circumference
    float pulse = 0.55 + 0.45 * sin(vUv.x * 6.28318 * 2.0 - uTime * 2.2 + uPulseOffset);
    float edgeHighlight = pow(abs(vUv.y - 0.5) * 2.0, 2.2);

    vec3 col = mix(uBlueBand, uVioletCore, 0.5 + 0.5 * sin(vUv.x * 6.28318 + uPulseOffset));
    col = mix(col, uCyanRim, clamp(edgeHighlight * 0.8 + fresnel * 0.55, 0.0, 1.0));
    col += vec3(0.75, 0.96, 1.0) * pow(pulse, 4.0) * edgeHighlight * 0.45;

    float alpha = (0.18 + edgeHighlight * 0.62 + fresnel * 0.32) * pulse * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

// 6. Volumetric Outer Aura Halo Shader (soft atmospheric glow fading cleanly into pure black)
const AURA_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURA_FRAGMENT = `
  uniform vec3 uCyanRim;
  uniform vec3 uVioletCore;
  uniform float uGlow;
  uniform float uAudio;
  uniform float uTime;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    // Concentrated halo right outside the crystal sphere rim (r ~ 0.56..0.95)
    float ringGlow = exp(-pow((r - 0.58) * 4.4, 2.0));
    float softFalloff = pow(max(0.0, 1.0 - r), 2.4) * 0.42;

    float angle = atan(p.y, p.x);
    float tint = 0.5 + 0.5 * sin(angle + uTime * 0.35);
    vec3 col = mix(uCyanRim, uVioletCore, tint * 0.38);

    float alpha = (ringGlow * 0.34 + softFalloff * 0.24) * clamp(uGlow, 0.5, 1.35) * (1.0 + uAudio * 0.32);
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.65));
  }
`;

// 7. Ambient Floating Energy Dust Shader
const DUST_VERTEX = `
  attribute float aPhase;
  attribute float aRadius;
  attribute float aSpeed;
  attribute float aTilt;
  attribute float aSize;

  uniform float uTime;
  uniform float uAudio;
  uniform float uPixelRatio;

  varying float vAlpha;
  varying float vTint;

  void main() {
    float angle = aPhase + uTime * aSpeed * (1.0 + uAudio * 0.85);
    float r = aRadius * (1.0 + sin(uTime * 0.85 + aPhase * 2.0) * 0.055 + uAudio * 0.14);

    vec3 pos = vec3(
      cos(angle) * r,
      sin(angle) * r * cos(aTilt),
      sin(angle) * r * sin(aTilt)
    );

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float px = aSize * uPixelRatio * (5.2 / max(1.2, -mvPos.z));
    gl_PointSize = clamp(px, 1.1, 4.8);

    vTint = 0.5 + 0.5 * sin(aPhase * 3.0 + uTime * 0.6);
    vAlpha = (0.22 + 0.46 * clamp((pos.z + 2.0) / 4.0, 0.0, 1.0)) * (0.6 + 0.4 * sin(uTime * 1.9 + aPhase * 5.0));
  }
`;

const DUST_FRAGMENT = `
  uniform vec3 uCyanRim;
  uniform vec3 uVioletCore;
  varying float vAlpha;
  varying float vTint;

  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float d = dot(c, c);
    if (d > 1.0) discard;
    float soft = exp(-d * 4.2);
    vec3 col = mix(uCyanRim, uVioletCore, vTint);
    gl_FragColor = vec4(col, soft * vAlpha);
  }
`;

// ============================================================================
// GEOMETRY BUILDERS
// ============================================================================

function buildStructuredDotSphereGeometry(
  latBands: number,
  maxLonPerBand: number,
  sizeBase: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const sizes: number[] = [];
  const seeds: number[] = [];
  const latLons: number[] = [];

  for (let lat = 1; lat < latBands; lat++) {
    const v = lat / latBands;
    const theta = v * Math.PI;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    const lonCount = Math.max(12, Math.round(maxLonPerBand * sinTheta));

    for (let lon = 0; lon < lonCount; lon++) {
      const u = lon / lonCount;
      const phi = u * Math.PI * 2;
      positions.push(sinTheta * Math.cos(phi), cosTheta, sinTheta * Math.sin(phi));
      const microVar = 0.82 + (((lat * 31 + lon * 17) % 100) / 100) * 0.36;
      sizes.push(sizeBase * microVar);
      seeds.push(((lat * 13 + lon * 29) % 1000) / 1000);
      latLons.push(v, u);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geo.setAttribute('aLatLon', new THREE.Float32BufferAttribute(latLons, 2));
  return geo;
}

function buildInnerGalaxyGeometry(count: number): THREE.BufferGeometry {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const seeds = new Float32Array(count);
  const radii = new Float32Array(count);
  const colorMix = new Float32Array(count);

  // Deterministic golden-ratio spiral clustering concentrated inside the dark core cavity
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const h1 = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const h2 = ((Math.sin(i * 78.233) * 24634.6345) % 1 + 1) % 1;
    const h3 = ((Math.sin(i * 45.164) * 19532.1873) % 1 + 1) % 1;

    // 70% concentrated in a glowing inner nebula cluster, 30% scattered closer to the crystal wall
    const r = i < count * 0.7 ? 0.1 + Math.pow(h1, 0.72) * 0.56 : 0.52 + h1 * 0.36;
    const theta = Math.acos(1 - 2 * h2);
    const phi = i * 2.39996323 + h3 * 0.6;

    positions[i * 3] = r * Math.sin(theta) * Math.cos(phi);
    positions[i * 3 + 1] = r * Math.cos(theta);
    positions[i * 3 + 2] = r * Math.sin(theta) * Math.sin(phi);

    // Mix of delicate star dust + prominent luminous constellation stars
    const isHeroStar = i % 19 === 0;
    sizes[i] = isHeroStar ? 3.2 + h3 * 2.4 : 1.15 + h3 * 1.45;
    seeds[i] = t;
    radii[i] = r;
    colorMix[i] = h3;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
  geo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));
  return geo;
}

// ============================================================================
// NEXT-GENERATION AETHER HOLOGRAPHIC 3D ORB ENGINE
// ============================================================================

const WAVEFORM_SEGMENTS = 128;

export class QuantumOrbEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly rootGroup: THREE.Group;
  private readonly isSoftwareGl: boolean;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private targetState: OrbState;
  private reducedMotion: boolean;
  private propAudioLevel = 0;
  private pointerX = 0;
  private pointerY = 0;
  private dampedPointerX = 0;
  private dampedPointerY = 0;
  private clickWave = 0;
  private materialize = 0;

  // Smoothly interpolated state parameters (zero GC inside animation loop)
  private currentCyan = new THREE.Color('#22F3FF');
  private currentBlue = new THREE.Color('#2B7FFF');
  private currentViolet = new THREE.Color('#9D4EDD');
  private currentHot = new THREE.Color('#F5D0FE');
  private currentAura = new THREE.Color('#06B6D4');
  private currentSpeedMul = 0.44;
  private currentWaveAmp = 0.085;
  private currentWaveFreq = 1.55;
  private currentExpansion = 1.0;
  private currentGlow = 0.88;
  private currentRingOpacity = 0.24;
  private currentScanStrength = 0.0;
  private currentWaveformGain = 0.16;
  private currentRibbonSpeed = 0.28;
  private currentCoreSwirl = 0.26;

  private smoothedAudio = 0;
  private smoothedSpectrum = new Float32Array(32);

  // Scene layers
  private auraMesh!: THREE.Mesh;
  private auraMat!: THREE.ShaderMaterial;
  private cavityMat!: THREE.ShaderMaterial;
  private galaxyPoints!: THREE.Points;
  private galaxyMat!: THREE.ShaderMaterial;
  private shellDots!: THREE.Points;
  private shellDotsMat!: THREE.ShaderMaterial;
  private glassShell!: THREE.Mesh;
  private glassShellMat!: THREE.ShaderMaterial;
  private chromeRimRing!: THREE.Mesh;
  private chromeRimMat!: THREE.MeshPhysicalMaterial;
  private ribbonMeshes: THREE.Mesh[] = [];
  private ribbonMats: THREE.ShaderMaterial[] = [];
  private orbitRingA!: THREE.Mesh;
  private orbitRingB!: THREE.Mesh;
  private orbitRingMatA!: THREE.MeshBasicMaterial;
  private orbitRingMatB!: THREE.MeshBasicMaterial;
  private scanArc!: THREE.Mesh;
  private scanArcMat!: THREE.MeshBasicMaterial;
  private waveformLine!: THREE.LineLoop;
  private waveformPositions!: Float32Array;
  private waveformGeo!: THREE.BufferGeometry;
  private waveformMat!: THREE.LineBasicMaterial;
  private dustMat!: THREE.ShaderMaterial;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.PointLight;

  private simTime = 1.0;
  private lastTs = 0;
  private frameId = 0;
  private timeoutId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    size: number,
    initialState: OrbState,
    reducedMotion: boolean,
  ) {
    this.container = container;
    this.targetState = initialState;
    this.reducedMotion = reducedMotion;
    this.materialize = reducedMotion ? 1 : 0.02;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    this.camera.position.set(0, 0, 5.2);

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      premultipliedAlpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(size, size, false);
    this.renderer.domElement.style.width = `${size}px`;
    this.renderer.domElement.style.height = `${size}px`;
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    // Procedural Studio Environment Reflection for liquid-chrome metallic highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = envTarget.texture;
    this.track(envTarget);
    pmrem.dispose();

    // Balanced 3-point lighting rig for the metallic chrome structural rim
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x1e1b4b, 0.9);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
    this.keyLight.position.set(-3.2, 3.6, 4.2);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.PointLight(0xa855f7, 2.8, 14);
    this.rimLight.position.set(2.6, -2.2, 2.4);
    this.scene.add(this.rimLight);

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    const init = STATE_TARGETS[initialState];
    this.currentCyan.copy(init.cyanRim);
    this.currentBlue.copy(init.blueBand);
    this.currentViolet.copy(init.violetCore);
    this.currentHot.copy(init.sparkleHot);
    this.currentAura.copy(init.auraColor);
    this.currentSpeedMul = init.speedMul;
    this.currentWaveAmp = init.waveAmp;
    this.currentWaveFreq = init.waveFreq;
    this.currentExpansion = init.expansion;
    this.currentGlow = init.glowStrength;
    this.currentRingOpacity = init.ringOpacity;
    this.currentScanStrength = init.scanStrength;
    this.currentWaveformGain = init.waveformGain;
    this.currentRibbonSpeed = init.ribbonSpeed;
    this.currentCoreSwirl = init.coreSwirl;

    this.buildCompositeOrb();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTs = performance.now();
    this.startLoop();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildCompositeOrb(): void {
    const pixelRatio = this.renderer.getPixelRatio();
    const initialSpec = Array.from({ length: 32 }, () => 0);

    // LAYER 0: Volumetric Atmospheric Outer Aura (behind sphere, fades smoothly into pure black)
    const auraGeo = this.track(new THREE.PlaneGeometry(4.15, 4.15));
    this.auraMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uCyanRim: { value: this.currentCyan.clone() },
          uVioletCore: { value: this.currentViolet.clone() },
          uGlow: { value: this.currentGlow },
          uAudio: { value: 0 },
          uTime: { value: this.simTime },
        },
        vertexShader: AURA_VERTEX,
        fragmentShader: AURA_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.auraMesh = new THREE.Mesh(auraGeo, this.auraMat);
    this.auraMesh.position.z = -0.6;
    this.auraMesh.renderOrder = 0;
    this.scene.add(this.auraMesh);

    // LAYER 1: Deep Obsidian Refracting Cavity Core
    const cavityGeo = this.track(new THREE.SphereGeometry(0.95, 48, 48));
    this.cavityMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uVioletCore: { value: this.currentViolet.clone() },
          uBlueBand: { value: this.currentBlue.clone() },
          uCyanRim: { value: this.currentCyan.clone() },
          uTime: { value: this.simTime },
          uAudio: { value: 0 },
          uGlow: { value: this.currentGlow },
        },
        vertexShader: CAVITY_VERTEX,
        fragmentShader: CAVITY_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    );
    const cavityMesh = new THREE.Mesh(cavityGeo, this.cavityMat);
    cavityMesh.renderOrder = 1;
    this.rootGroup.add(cavityMesh);

    // LAYER 2: Inner Galaxy Constellation (~1,500 sparkling violet, magenta & cyan micro-stars inside core)
    const galaxyGeo = this.track(buildInnerGalaxyGeometry(1500));
    this.galaxyMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: this.simTime },
          uAudio: { value: 0 },
          uSwirl: { value: this.currentCoreSwirl },
          uPixelRatio: { value: pixelRatio },
          uClickWave: { value: 0 },
          uPointer: { value: new THREE.Vector2(0, 0) },
          uVioletCore: { value: this.currentViolet.clone() },
          uCyanRim: { value: this.currentCyan.clone() },
          uSparkleHot: { value: this.currentHot.clone() },
          uGlow: { value: this.currentGlow },
        },
        vertexShader: GALAXY_VERTEX,
        fragmentShader: GALAXY_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.galaxyPoints = new THREE.Points(galaxyGeo, this.galaxyMat);
    this.galaxyPoints.frustumCulled = false;
    this.galaxyPoints.renderOrder = 2;
    this.rootGroup.add(this.galaxyPoints);

    // LAYER 3: Interconnected Spherical Energy Particle Lattice (~4,800 fluid displaced particles)
    const shellDotsGeo = this.track(buildStructuredDotSphereGeometry(72, 118, 2.0));
    this.shellDotsMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: this.simTime },
          uAudio: { value: 0 },
          uWaveAmp: { value: this.currentWaveAmp },
          uWaveFreq: { value: this.currentWaveFreq },
          uPixelRatio: { value: pixelRatio },
          uClickWave: { value: 0 },
          uScanStrength: { value: this.currentScanStrength },
          uPointer: { value: new THREE.Vector2(0, 0) },
          uSpectrum: { value: initialSpec.slice() },
          uCyanRim: { value: this.currentCyan.clone() },
          uBlueBand: { value: this.currentBlue.clone() },
          uVioletCore: { value: this.currentViolet.clone() },
          uSparkleHot: { value: this.currentHot.clone() },
          uGlow: { value: this.currentGlow },
        },
        vertexShader: SHELL_DOTS_VERTEX,
        fragmentShader: SHELL_DOTS_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shellDots = new THREE.Points(shellDotsGeo, this.shellDotsMat);
    this.shellDots.frustumCulled = false;
    this.shellDots.renderOrder = 3;
    this.rootGroup.add(this.shellDots);

    // LAYER 4: Sweeping Diagonal Holographic Liquid-Glass Ribbons (3 curved bands across the orb)
    const ribbonConfigs = [
      { radius: 1.07, tube: 0.042, rot: [0.85, 0.52, 0.78] as const, offset: 0.0, opacity: 0.64 },
      { radius: 1.04, tube: 0.024, rot: [-0.72, 0.64, -0.62] as const, offset: 2.1, opacity: 0.56 },
      { radius: 1.09, tube: 0.015, rot: [1.18, -0.42, 0.48] as const, offset: 4.3, opacity: 0.52 },
    ];
    for (const cfg of ribbonConfigs) {
      const rGeo = this.track(new THREE.TorusGeometry(cfg.radius, cfg.tube, 12, 128));
      // Flatten tube slightly to read as a sleek holographic glass ribbon
      rGeo.scale(1, 1, 0.24);
      const rMat = this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            uCyanRim: { value: this.currentCyan.clone() },
            uBlueBand: { value: this.currentBlue.clone() },
            uVioletCore: { value: this.currentViolet.clone() },
            uTime: { value: this.simTime },
            uOpacity: { value: cfg.opacity },
            uPulseOffset: { value: cfg.offset },
          },
          vertexShader: RIBBON_VERTEX,
          fragmentShader: RIBBON_FRAGMENT,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        }),
      );
      const rMesh = new THREE.Mesh(rGeo, rMat);
      rMesh.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
      rMesh.renderOrder = 4;
      this.rootGroup.add(rMesh);
      this.ribbonMeshes.push(rMesh);
      this.ribbonMats.push(rMat);
    }

    // LAYER 5: Iridescent Liquid-Glass / Crystal-Chrome Outer Shell
    const glassGeo = this.track(new THREE.SphereGeometry(1.11, 64, 64));
    this.glassShellMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: this.simTime },
          uAudio: { value: 0 },
          uWaveAmp: { value: this.currentWaveAmp },
          uWaveFreq: { value: this.currentWaveFreq },
          uClickWave: { value: 0 },
          uScanStrength: { value: this.currentScanStrength },
          uPointer: { value: new THREE.Vector2(0, 0) },
          uCyanRim: { value: this.currentCyan.clone() },
          uBlueBand: { value: this.currentBlue.clone() },
          uVioletCore: { value: this.currentViolet.clone() },
          uSparkleHot: { value: this.currentHot.clone() },
          uGlow: { value: this.currentGlow },
        },
        vertexShader: GLASS_SHELL_VERTEX,
        fragmentShader: GLASS_SHELL_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.glassShell = new THREE.Mesh(glassGeo, this.glassShellMat);
    this.glassShell.renderOrder = 5;
    this.rootGroup.add(this.glassShell);

    // LAYER 5B: Precision Brushed Liquid-Chrome Outer Bezel Filament (PBR RoomEnvironment reflections)
    const chromeGeo = this.track(new THREE.TorusGeometry(1.135, 0.0085, 16, 128));
    this.chromeRimMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#d8f8ff'),
        metalness: 0.94,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        emissive: this.currentCyan.clone(),
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.chromeRimRing = new THREE.Mesh(chromeGeo, this.chromeRimMat);
    this.chromeRimRing.rotation.set(0.35, 0.25, 0.12);
    this.chromeRimRing.renderOrder = 5;
    this.rootGroup.add(this.chromeRimRing);

    // LAYER 6A: Precision Peripheral Orbital Field Rings
    const ringGeoA = this.track(new THREE.TorusGeometry(1.36, 0.0042, 8, 128));
    this.orbitRingMatA = this.track(
      new THREE.MeshBasicMaterial({
        color: this.currentCyan.clone(),
        transparent: true,
        opacity: this.currentRingOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.orbitRingA = new THREE.Mesh(ringGeoA, this.orbitRingMatA);
    this.orbitRingA.rotation.set(1.18, 0.34, 0.2);
    this.orbitRingA.renderOrder = 6;
    this.rootGroup.add(this.orbitRingA);

    const ringGeoB = this.track(new THREE.TorusGeometry(1.44, 0.0032, 8, 128));
    this.orbitRingMatB = this.track(
      new THREE.MeshBasicMaterial({
        color: this.currentViolet.clone(),
        transparent: true,
        opacity: this.currentRingOpacity * 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.orbitRingB = new THREE.Mesh(ringGeoB, this.orbitRingMatB);
    this.orbitRingB.rotation.set(-0.96, 0.58, -0.34);
    this.orbitRingB.renderOrder = 6;
    this.rootGroup.add(this.orbitRingB);

    // LAYER 6B: Directional Scanning / Progress Arc (ignites during Searching & Executing)
    const scanGeo = this.track(new THREE.TorusGeometry(1.32, 0.011, 8, 96, Math.PI * 0.65));
    this.scanArcMat = this.track(
      new THREE.MeshBasicMaterial({
        color: this.currentCyan.clone(),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scanArc = new THREE.Mesh(scanGeo, this.scanArcMat);
    this.scanArc.renderOrder = 7;
    this.rootGroup.add(this.scanArc);

    // LAYER 6C: Live Audio-Reactive Circular Waveform Ring (reacts smoothly to mic & voice output)
    this.waveformPositions = new Float32Array(WAVEFORM_SEGMENTS * 3);
    for (let i = 0; i < WAVEFORM_SEGMENTS; i++) {
      const a = (i / WAVEFORM_SEGMENTS) * Math.PI * 2;
      this.waveformPositions[i * 3] = Math.cos(a) * 1.24;
      this.waveformPositions[i * 3 + 1] = Math.sin(a) * 1.24;
      this.waveformPositions[i * 3 + 2] = 0;
    }
    this.waveformGeo = this.track(new THREE.BufferGeometry());
    this.waveformGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.waveformPositions, 3),
    );
    this.waveformMat = this.track(
      new THREE.LineBasicMaterial({
        color: this.currentCyan.clone(),
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.waveformLine = new THREE.LineLoop(this.waveformGeo, this.waveformMat);
    this.waveformLine.renderOrder = 7;
    this.rootGroup.add(this.waveformLine);

    // LAYER 7: Ambient Floating Energy Sparks (~120 particles orbiting cleanly around the orb)
    const dustCount = 120;
    const dPos = new Float32Array(dustCount * 3);
    const dPhase = new Float32Array(dustCount);
    const dRadius = new Float32Array(dustCount);
    const dSpeed = new Float32Array(dustCount);
    const dTilt = new Float32Array(dustCount);
    const dSize = new Float32Array(dustCount);

    for (let i = 0; i < dustCount; i++) {
      dPhase[i] = i * 2.39996323;
      dRadius[i] = 1.26 + (((i * 37) % 100) / 100) * 0.56;
      dSpeed[i] = (i % 2 === 0 ? 1 : -1) * (0.1 + (((i * 19) % 100) / 100) * 0.24);
      dTilt[i] = (((i * 53) % 100) / 100 - 0.5) * Math.PI;
      dSize[i] = 1.15 + (i % 3) * 0.65;
    }

    const dustGeo = this.track(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dPhase, 1));
    dustGeo.setAttribute('aRadius', new THREE.BufferAttribute(dRadius, 1));
    dustGeo.setAttribute('aSpeed', new THREE.BufferAttribute(dSpeed, 1));
    dustGeo.setAttribute('aTilt', new THREE.BufferAttribute(dTilt, 1));
    dustGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));

    this.dustMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uCyanRim: { value: this.currentCyan.clone() },
          uVioletCore: { value: this.currentViolet.clone() },
          uTime: { value: 0 },
          uAudio: { value: 0 },
          uPixelRatio: { value: pixelRatio },
        },
        vertexShader: DUST_VERTEX,
        fragmentShader: DUST_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const dustPoints = new THREE.Points(dustGeo, this.dustMat);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 8;
    this.rootGroup.add(dustPoints);
  }

  public setState(state: OrbState): void {
    const changed = this.targetState !== state;
    this.targetState = state;
    if (changed && state !== 'halted') {
      this.clickWave = Math.max(this.clickWave, 0.78);
    }
  }

  public triggerInteractionPulse(): void {
    this.clickWave = 1.0;
  }

  public setAudioLevel(level: number): void {
    this.propAudioLevel = Math.max(0, Math.min(1, level));
  }

  public setReducedMotion(reduced: boolean): void {
    const changed = this.reducedMotion !== reduced;
    this.reducedMotion = reduced;
    if (reduced) this.materialize = 1;
    if (changed && !this.disposed) {
      this.cancelScheduled();
      this.lastTs = performance.now();
      this.startLoop();
    }
  }

  public setPointer(nx: number, ny: number): void {
    this.pointerX = Math.max(-1, Math.min(1, nx));
    this.pointerY = Math.max(-1, Math.min(1, ny));
  }

  public resize(size: number): void {
    if (this.disposed) return;
    this.renderer.setSize(size, size, false);
    this.renderer.domElement.style.width = `${size}px`;
    this.renderer.domElement.style.height = `${size}px`;
  }

  private cancelScheduled(): void {
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    }
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = 0;
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext;
    if ('fenceSync' in gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.timeoutId = window.setTimeout(cb, 80);
        }
      };
      this.timeoutId = window.setTimeout(poll, 5);
    } else {
      this.timeoutId = window.setTimeout(cb, 80);
    }
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;

      this.updateScene(rawDt);
      this.renderer.render(this.scene, this.camera);

      if (this.reducedMotion) return;
      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.reducedMotion) {
      this.updateScene(0.016);
      this.renderer.render(this.scene, this.camera);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private updateScene(dt: number): void {
    const target = STATE_TARGETS[this.targetState];
    const lerpFast = 1 - Math.exp(-5.0 * dt);
    const lerpAudio = 1 - Math.exp(-16.0 * dt);

    // Smooth startup materialization curve (0 -> 1 over ~1s)
    if (this.materialize < 1) {
      this.materialize = Math.min(1, this.materialize + dt * 1.15);
    }
    const matEase = 1 - Math.pow(1 - this.materialize, 3);

    // Smoothly damp colors and physics state targets
    this.currentCyan.lerp(target.cyanRim, lerpFast);
    this.currentBlue.lerp(target.blueBand, lerpFast);
    this.currentViolet.lerp(target.violetCore, lerpFast);
    this.currentHot.lerp(target.sparkleHot, lerpFast);
    this.currentAura.lerp(target.auraColor, lerpFast);

    this.currentSpeedMul = THREE.MathUtils.damp(this.currentSpeedMul, target.speedMul, 4.5, dt);
    this.currentWaveAmp = THREE.MathUtils.damp(this.currentWaveAmp, target.waveAmp, 4.5, dt);
    this.currentWaveFreq = THREE.MathUtils.damp(this.currentWaveFreq, target.waveFreq, 4.5, dt);
    this.currentExpansion = THREE.MathUtils.damp(this.currentExpansion, target.expansion, 4.5, dt);
    this.currentGlow = THREE.MathUtils.damp(this.currentGlow, target.glowStrength, 4.5, dt);
    this.currentRingOpacity = THREE.MathUtils.damp(this.currentRingOpacity, target.ringOpacity, 4.5, dt);
    this.currentScanStrength = THREE.MathUtils.damp(this.currentScanStrength, target.scanStrength, 5.0, dt);
    this.currentWaveformGain = THREE.MathUtils.damp(this.currentWaveformGain, target.waveformGain, 6.0, dt);
    this.currentRibbonSpeed = THREE.MathUtils.damp(this.currentRibbonSpeed, target.ribbonSpeed, 4.5, dt);
    this.currentCoreSwirl = THREE.MathUtils.damp(this.currentCoreSwirl, target.coreSwirl, 4.5, dt);

    // Smooth magnetic mouse tracking & gentle return to origin
    this.dampedPointerX = THREE.MathUtils.damp(this.dampedPointerX, this.pointerX, 5.2, dt);
    this.dampedPointerY = THREE.MathUtils.damp(this.dampedPointerY, this.pointerY, 5.2, dt);
    this.clickWave = Math.max(0, this.clickWave - dt * 1.2);

    // Real-time microphone / speech output telemetry
    const liveLevel =
      this.targetState === 'halted'
        ? 0
        : Math.max(this.propAudioLevel, orbAudioTelemetry.micLevel, orbAudioTelemetry.outputLevel);
    this.smoothedAudio += (liveLevel - this.smoothedAudio) * lerpAudio;

    const srcBins = orbAudioTelemetry.bins;
    const shellSpecArr = this.shellDotsMat.uniforms.uSpectrum.value as number[];
    for (let i = 0; i < 32; i++) {
      const sample = this.targetState === 'halted' ? 0 : (srcBins[i] ?? 0);
      this.smoothedSpectrum[i] += (sample - this.smoothedSpectrum[i]) * lerpAudio;
      shellSpecArr[i] = this.smoothedSpectrum[i];
    }

    if (!this.reducedMotion && this.targetState !== 'halted') {
      this.simTime += dt * (this.currentSpeedMul + this.smoothedAudio * 0.92);
    }

    const t = this.simTime;
    const audio = this.smoothedAudio;

    // Subtle 3D camera perspective shift following cursor (smoothly returns to 0,0,5.2)
    this.camera.position.x = this.dampedPointerX * 0.36;
    this.camera.position.y = -this.dampedPointerY * 0.28;
    this.camera.lookAt(0, 0, 0);

    // Gentle magnetic attraction & breathing scale
    const breath = this.targetState === 'halted' ? 0 : Math.sin(t * 1.35) * 0.015;
    const finalScale = matEase * this.currentExpansion * (1.0 + breath + audio * 0.068);
    this.rootGroup.scale.setScalar(Math.max(0.01, finalScale));
    this.rootGroup.position.x = this.dampedPointerX * 0.11;
    this.rootGroup.position.y = -this.dampedPointerY * 0.09;

    // Update Aura
    this.auraMat.uniforms.uCyanRim.value.copy(this.currentCyan);
    this.auraMat.uniforms.uVioletCore.value.copy(this.currentViolet);
    this.auraMat.uniforms.uGlow.value = this.currentGlow * matEase;
    this.auraMat.uniforms.uAudio.value = audio;
    this.auraMat.uniforms.uTime.value = t;
    this.auraMesh.position.x = this.rootGroup.position.x * 0.7;
    this.auraMesh.position.y = this.rootGroup.position.y * 0.7;

    // Update Deep Obsidian Cavity
    this.cavityMat.uniforms.uVioletCore.value.copy(this.currentViolet);
    this.cavityMat.uniforms.uBlueBand.value.copy(this.currentBlue);
    this.cavityMat.uniforms.uCyanRim.value.copy(this.currentCyan);
    this.cavityMat.uniforms.uTime.value = t;
    this.cavityMat.uniforms.uAudio.value = audio;
    this.cavityMat.uniforms.uGlow.value = this.currentGlow * matEase;

    // Update Inner Galaxy Constellation
    this.galaxyPoints.rotation.y = t * 0.16 + this.dampedPointerX * 0.32;
    this.galaxyPoints.rotation.x = Math.sin(t * 0.22) * 0.14 + this.dampedPointerY * 0.28;
    this.galaxyMat.uniforms.uTime.value = t;
    this.galaxyMat.uniforms.uAudio.value = audio;
    this.galaxyMat.uniforms.uSwirl.value = this.currentCoreSwirl;
    this.galaxyMat.uniforms.uClickWave.value = this.clickWave;
    this.galaxyMat.uniforms.uPointer.value.set(this.dampedPointerX, this.dampedPointerY);
    this.galaxyMat.uniforms.uVioletCore.value.copy(this.currentViolet);
    this.galaxyMat.uniforms.uCyanRim.value.copy(this.currentCyan);
    this.galaxyMat.uniforms.uSparkleHot.value.copy(this.currentHot);
    this.galaxyMat.uniforms.uGlow.value = this.currentGlow * matEase;

    // Update Interconnected Spherical Particle Shell
    this.shellDots.rotation.y = -t * 0.18 + this.dampedPointerX * 0.42;
    this.shellDots.rotation.x = Math.cos(t * 0.21) * 0.14 + this.dampedPointerY * 0.34;
    this.shellDotsMat.uniforms.uTime.value = t;
    this.shellDotsMat.uniforms.uAudio.value = audio;
    this.shellDotsMat.uniforms.uWaveAmp.value = this.currentWaveAmp;
    this.shellDotsMat.uniforms.uWaveFreq.value = this.currentWaveFreq;
    this.shellDotsMat.uniforms.uClickWave.value = this.clickWave;
    this.shellDotsMat.uniforms.uScanStrength.value = this.currentScanStrength;
    this.shellDotsMat.uniforms.uPointer.value.set(this.dampedPointerX, this.dampedPointerY);
    this.shellDotsMat.uniforms.uCyanRim.value.copy(this.currentCyan);
    this.shellDotsMat.uniforms.uBlueBand.value.copy(this.currentBlue);
    this.shellDotsMat.uniforms.uVioletCore.value.copy(this.currentViolet);
    this.shellDotsMat.uniforms.uSparkleHot.value.copy(this.currentHot);
    this.shellDotsMat.uniforms.uGlow.value = this.currentGlow * matEase;

    // Update Sweeping Diagonal Liquid-Glass Ribbons
    for (let i = 0; i < this.ribbonMeshes.length; i++) {
      const rMesh = this.ribbonMeshes[i];
      const rMat = this.ribbonMats[i];
      const dir = i % 2 === 0 ? 1 : -1;
      rMesh.rotation.z += dt * dir * (0.18 + this.currentRibbonSpeed * 0.42);
      rMesh.rotation.y += dt * (0.12 + this.currentRibbonSpeed * 0.22) * (i === 1 ? -1 : 1);
      rMat.uniforms.uCyanRim.value.copy(this.currentCyan);
      rMat.uniforms.uBlueBand.value.copy(this.currentBlue);
      rMat.uniforms.uVioletCore.value.copy(this.currentViolet);
      rMat.uniforms.uTime.value = t;
      rMat.uniforms.uOpacity.value = (0.48 + audio * 0.28 + this.currentScanStrength * 0.22) * matEase;
    }

    // Update Iridescent Liquid-Glass Outer Shell
    this.glassShell.rotation.y = t * 0.14 + this.dampedPointerX * 0.25;
    this.glassShell.rotation.x = this.dampedPointerY * 0.22;
    this.glassShellMat.uniforms.uTime.value = t;
    this.glassShellMat.uniforms.uAudio.value = audio;
    this.glassShellMat.uniforms.uWaveAmp.value = this.currentWaveAmp;
    this.glassShellMat.uniforms.uWaveFreq.value = this.currentWaveFreq;
    this.glassShellMat.uniforms.uClickWave.value = this.clickWave;
    this.glassShellMat.uniforms.uScanStrength.value = this.currentScanStrength;
    this.glassShellMat.uniforms.uPointer.value.set(this.dampedPointerX, this.dampedPointerY);
    this.glassShellMat.uniforms.uCyanRim.value.copy(this.currentCyan);
    this.glassShellMat.uniforms.uBlueBand.value.copy(this.currentBlue);
    this.glassShellMat.uniforms.uVioletCore.value.copy(this.currentViolet);
    this.glassShellMat.uniforms.uSparkleHot.value.copy(this.currentHot);
    this.glassShellMat.uniforms.uGlow.value = this.currentGlow * matEase;

    // Update Liquid-Chrome Rim Ring & Studio Rim Light
    this.chromeRimRing.rotation.z = t * 0.22;
    this.chromeRimRing.rotation.x = 0.35 + Math.sin(t * 0.32) * 0.18 + this.dampedPointerY * 0.26;
    this.chromeRimRing.rotation.y = 0.25 + Math.cos(t * 0.28) * 0.16 + this.dampedPointerX * 0.26;
    this.chromeRimMat.emissive.copy(this.currentCyan);
    this.chromeRimMat.emissiveIntensity = 0.28 + audio * 0.48 + this.clickWave * 0.35;
    this.rimLight.color.copy(this.currentViolet);

    // Update Peripheral Orbital Telemetry Rings
    this.orbitRingA.rotation.z = t * (0.24 + this.currentRibbonSpeed * 0.35);
    this.orbitRingA.rotation.x = 1.18 + Math.sin(t * 0.38) * 0.14 + this.dampedPointerY * 0.24;
    this.orbitRingMatA.color.copy(this.currentCyan);
    this.orbitRingMatA.opacity =
      (this.currentRingOpacity + audio * 0.32 + this.clickWave * 0.22) * matEase;

    this.orbitRingB.rotation.z = -t * (0.19 + this.currentRibbonSpeed * 0.3);
    this.orbitRingB.rotation.y = 0.58 + Math.cos(t * 0.34) * 0.14 + this.dampedPointerX * 0.24;
    this.orbitRingMatB.color.copy(this.currentViolet);
    this.orbitRingMatB.opacity =
      (this.currentRingOpacity * 0.8 + audio * 0.26 + this.clickWave * 0.18) * matEase;

    // Update Directional Scanning / Task Execution Arc
    this.scanArc.rotation.z = -t * 2.4;
    this.scanArc.rotation.x = Math.sin(t * 0.9) * 0.45 + this.dampedPointerY * 0.18;
    this.scanArc.rotation.y = Math.cos(t * 0.7) * 0.38 + this.dampedPointerX * 0.18;
    this.scanArcMat.color.copy(this.currentCyan);
    this.scanArcMat.opacity = this.currentScanStrength * (0.68 + 0.25 * Math.sin(t * 5.0)) * matEase;

    // Update Live Audio Waveform Ring (smoothly ripples with real microphone / speech FFT)
    const wfGain = this.currentWaveformGain;
    const wfPos = this.waveformPositions;
    for (let i = 0; i < WAVEFORM_SEGMENTS; i++) {
      const a = (i / WAVEFORM_SEGMENTS) * Math.PI * 2;
      const binIdx = Math.floor((i / WAVEFORM_SEGMENTS) * 32) % 32;
      const specVal = this.smoothedSpectrum[binIdx] ?? 0;
      const harmonic =
        Math.sin(a * 6.0 + t * 3.2) * 0.012 +
        Math.cos(a * 10.0 - t * 2.4) * 0.008;
      const r = 1.24 + (specVal * 0.22 + audio * 0.075 + harmonic) * wfGain;
      wfPos[i * 3] = Math.cos(a) * r;
      wfPos[i * 3 + 1] = Math.sin(a) * r;
      wfPos[i * 3 + 2] = Math.sin(a * 4.0 + t * 1.8) * 0.045 * wfGain;
    }
    this.waveformGeo.attributes.position.needsUpdate = true;
    this.waveformLine.rotation.y = this.dampedPointerX * 0.22;
    this.waveformLine.rotation.x = this.dampedPointerY * 0.22;
    this.waveformMat.color.copy(this.currentCyan);
    this.waveformMat.opacity =
      Math.min(0.88, (0.14 + wfGain * 0.34 + audio * 0.45) * matEase);

    // Update Ambient Orbiting Dust Sparks
    this.dustMat.uniforms.uCyanRim.value.copy(this.currentCyan);
    this.dustMat.uniforms.uVioletCore.value.copy(this.currentViolet);
    this.dustMat.uniforms.uTime.value = t;
    this.dustMat.uniforms.uAudio.value = audio;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelScheduled();

    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // Ignore disposal errors
      }
    }
    this.disposables.length = 0;

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
