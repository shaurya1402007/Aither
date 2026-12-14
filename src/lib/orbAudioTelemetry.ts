/**
 * Zero-React-rerender real-time Web Audio AnalyserNode telemetry store.
 * Populated directly from LiveVoiceClient's input (microphone) and output (AI speech)
 * AnalyserNodes and read at 60fps inside the Three.js Quantum Orb render loop.
 */
export interface OrbAudioTelemetry {
  micLevel: number;
  outputLevel: number;
  lowBand: number;
  midBand: number;
  highBand: number;
  bins: Float32Array;
  isMicActive: boolean;
  isOutputActive: boolean;
}

export const orbAudioTelemetry: OrbAudioTelemetry = {
  micLevel: 0,
  outputLevel: 0,
  lowBand: 0,
  midBand: 0,
  highBand: 0,
  bins: new Float32Array(32),
  isMicActive: false,
  isOutputActive: false,
};

export function resetOrbAudioTelemetry(): void {
  orbAudioTelemetry.micLevel = 0;
  orbAudioTelemetry.outputLevel = 0;
  orbAudioTelemetry.lowBand = 0;
  orbAudioTelemetry.midBand = 0;
  orbAudioTelemetry.highBand = 0;
  orbAudioTelemetry.bins.fill(0);
  orbAudioTelemetry.isMicActive = false;
  orbAudioTelemetry.isOutputActive = false;
}
