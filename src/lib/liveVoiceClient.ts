import { orbAudioTelemetry, resetOrbAudioTelemetry } from './orbAudioTelemetry';

export type LiveVoiceStatus = 'disconnected' | 'connecting' | 'listening' | 'speaking' | 'error';

export interface LiveToolCallEvent {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LiveVoiceCallbacks {
  onStatusChange: (status: LiveVoiceStatus) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onTurnComplete: () => void;
  onToolCall: (call: LiveToolCallEvent) => Promise<Record<string, unknown>>;
  onServerToolDone?: (
    command: string,
    outcome: string,
    extra?: { videoResult?: import('../types/aether').VideoSearchResponse },
  ) => void;
  onMicLevel: (level: number) => void;
  onError: (message: string, code?: string) => void;
  onAudioBlockedChange?: (blocked: boolean) => void;
}

export interface LiveVoiceInitPayload {
  voiceName: string;
  autoReconnect?: boolean;
  textOnly?: boolean;
  context: {
    displayName: string;
    activeSection: string;
    tasksSummary: string;
    projectsSummary: string;
    memoriesSummary: string;
  };
}

function createSafeAudioContext(preferredSampleRate: number): AudioContext {
  try {
    return new AudioContext({ sampleRate: preferredSampleRate });
  } catch {
    return new AudioContext();
  }
}

export function downsampleTo16kHzInt16(float32: Float32Array, sourceRate: number): Int16Array {
  const targetRate = 16000;
  if (sourceRate === targetRate) {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = sourceRate / targetRate;
  const newLength = Math.max(1, Math.floor(float32.length / ratio));
  const out = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < out.length) {
    const nextOffsetBuffer = Math.min(float32.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += float32[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export class LiveVoiceClient {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private silentGainNode: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private outputMeterRafId = 0;
  private analyserTimeBuf = new Uint8Array(128);
  private analyserFreqBuf = new Uint8Array(64);
  private nextStartTime = 0;
  private muted = false;
  private ready = false;
  private manualDisconnect = false;
  private fatalError = false;
  private autoReconnect = true;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stabilityTimer: ReturnType<typeof setTimeout> | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private gestureUnlockerCleanup: (() => void) | null = null;
  private visibilityRecoveryCleanup: (() => void) | null = null;
  private lastInit: LiveVoiceInitPayload | null = null;
  private callbacks: LiveVoiceCallbacks;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.callbacks.onMicLevel(0);
    }
  }

  public setAutoReconnect(enabled: boolean) {
    this.autoReconnect = enabled;
    if (!enabled && this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public sendTextCommand(text: string): boolean {
    const clean = text.trim();
    if (!clean || !this.ready || this.ws?.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify({ type: 'text', text: clean }));
    this.callbacks.onInputTranscript(clean);
    return true;
  }

  public async resumeAudioIfSuspended(): Promise<boolean> {
    try {
      await Promise.all([
        this.inputCtx?.state === 'suspended' ? this.inputCtx.resume() : Promise.resolve(),
        this.outputCtx?.state === 'suspended' ? this.outputCtx.resume() : Promise.resolve(),
      ]);
    } catch {
      // Browser may still require a direct user gesture
    }
    const stillBlocked =
      this.inputCtx?.state === 'suspended' || this.outputCtx?.state === 'suspended';
    this.callbacks.onAudioBlockedChange?.(Boolean(stillBlocked));
    if (!stillBlocked) {
      this.clearGestureUnlocker();
    }
    return !stillBlocked;
  }

  private clearGestureUnlocker() {
    if (this.gestureUnlockerCleanup) {
      this.gestureUnlockerCleanup();
      this.gestureUnlockerCleanup = null;
    }
  }

  private installGestureUnlocker() {
    if (this.gestureUnlockerCleanup || typeof window === 'undefined') return;
    const unlock = () => {
      void this.resumeAudioIfSuspended();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'click'];
    for (const evt of events) {
      window.addEventListener(evt, unlock, { passive: true });
    }
    this.gestureUnlockerCleanup = () => {
      for (const evt of events) {
        window.removeEventListener(evt, unlock);
      }
    };
  }

  private clearVisibilityRecovery() {
    if (this.visibilityRecoveryCleanup) {
      this.visibilityRecoveryCleanup();
      this.visibilityRecoveryCleanup = null;
    }
  }

  private installVisibilityRecovery() {
    if (this.visibilityRecoveryCleanup || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const recover = () => {
      if (document.visibilityState === 'hidden') return;
      if (this.manualDisconnect || this.fatalError || !this.lastInit) return;
      void this.resumeAudioIfSuspended();
      const wsState = this.ws?.readyState;
      const isLiveOrConnecting =
        wsState === WebSocket.OPEN || wsState === WebSocket.CONNECTING;
      if (!isLiveOrConnecting && this.autoReconnect) {
        this.reconnectAttempts = 0;
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        void this.openSession(this.lastInit);
      }
    };
    document.addEventListener('visibilitychange', recover);
    window.addEventListener('focus', recover);
    this.visibilityRecoveryCleanup = () => {
      document.removeEventListener('visibilitychange', recover);
      window.removeEventListener('focus', recover);
    };
  }

  public async connect(init: LiveVoiceInitPayload): Promise<void> {
    this.lastInit = init;
    this.autoReconnect = init.autoReconnect ?? true;
    this.manualDisconnect = false;
    this.fatalError = false;
    this.reconnectAttempts = 0;

    this.teardownSession(false);
    this.installVisibilityRecovery();
    await this.openSession(init);
  }

  private async openSession(init: LiveVoiceInitPayload): Promise<void> {
    if (this.manualDisconnect) return;
    this.callbacks.onStatusChange('connecting');

    if (!init.textOnly) {
      if (!navigator.mediaDevices?.getUserMedia) {
        this.fatalError = true;
        this.callbacks.onStatusChange('error');
        this.callbacks.onError('Microphone capture is not supported in this browser.', 'UNSUPPORTED');
        return;
      }

      // Reuse active microphone stream across seamless auto-reconnects when possible
      const hasLiveTrack =
        this.mediaStream?.getAudioTracks().some((track) => track.readyState === 'live') ?? false;

      if (!hasLiveTrack) {
        try {
          this.mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
        } catch (err) {
          const errName = err instanceof Error ? err.name : '';
          const isPermissionBlock =
            errName === 'NotAllowedError' || errName === 'PermissionDeniedError';
          this.fatalError = true;
          const msg = isPermissionBlock
            ? 'Microphone permission was blocked by this browser or embedded preview. Open the standalone app or use Voice Text Mode below.'
            : err instanceof Error
              ? `Unable to access microphone: ${err.message}`
              : 'Unable to access microphone.';
          this.callbacks.onStatusChange('error');
          this.callbacks.onError(msg, isPermissionBlock ? 'MIC_DENIED' : 'MIC_ERROR');
          return;
        }
      }
    }

    if (this.manualDisconnect) {
      this.teardownSession(true);
      return;
    }

    if (!init.textOnly && (!this.inputCtx || this.inputCtx.state === 'closed')) {
      this.inputCtx = createSafeAudioContext(16000);
    }
    if (!this.outputCtx || this.outputCtx.state === 'closed') {
      this.outputCtx = createSafeAudioContext(24000);
    }

    const audioUnlocked = await this.resumeAudioIfSuspended();
    if (!audioUnlocked) {
      this.installGestureUnlocker();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/aether/live`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws || this.manualDisconnect) {
        ws.close();
        return;
      }
      ws.send(
        JSON.stringify({
          type: 'init',
          voiceName: init.voiceName,
          context: init.context,
        }),
      );

      this.clearKeepalive();
      this.keepaliveTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 15_000);
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'pong') {
        return;
      }

      if (msg.type === 'ready') {
        this.ready = true;
        if (!init.textOnly) {
          this.startMicCapture();
        }
        this.callbacks.onStatusChange('listening');
        if (this.stabilityTimer) clearTimeout(this.stabilityTimer);
        this.stabilityTimer = setTimeout(() => {
          this.reconnectAttempts = 0;
        }, 10_000);
        return;
      }

      if (
        msg.type === 'server_tool_done' &&
        typeof msg.command === 'string' &&
        typeof msg.outcome === 'string'
      ) {
        this.callbacks.onServerToolDone?.(msg.command, msg.outcome, {
          videoResult: msg.videoResult as import('../types/aether').VideoSearchResponse | undefined,
        });
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        this.callbacks.onStatusChange('speaking');
        this.enqueuePlayback(msg.data);
        return;
      }

      if (msg.type === 'interrupted') {
        this.stopPlaybackQueue();
        this.callbacks.onStatusChange('listening');
        return;
      }

      if (msg.type === 'turn_complete') {
        if (this.activeSources.size === 0) {
          this.callbacks.onStatusChange('listening');
        }
        this.callbacks.onTurnComplete();
        return;
      }

      if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
        this.callbacks.onInputTranscript(msg.text);
        return;
      }

      if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
        this.callbacks.onOutputTranscript(msg.text);
        return;
      }

      if (msg.type === 'tool_call' && typeof msg.id === 'string' && typeof msg.name === 'string') {
        const call: LiveToolCallEvent = {
          id: msg.id,
          name: msg.name,
          args: (msg.args && typeof msg.args === 'object' ? msg.args : {}) as Record<string, unknown>,
        };
        void this.callbacks
          .onToolCall(call)
          .then((response) => {
            if (this.ws?.readyState === WebSocket.OPEN) {
              this.ws.send(
                JSON.stringify({
                  type: 'tool_result',
                  id: call.id,
                  name: call.name,
                  response,
                }),
              );
            }
          })
          .catch((err) => {
            if (this.ws?.readyState === WebSocket.OPEN) {
              this.ws.send(
                JSON.stringify({
                  type: 'tool_result',
                  id: call.id,
                  name: call.name,
                  response: {
                    ok: false,
                    error: err instanceof Error ? err.message : 'Tool execution failed.',
                  },
                }),
              );
            }
          });
        return;
      }

      if (msg.type === 'error' && typeof msg.message === 'string') {
        const code = typeof msg.code === 'string' ? msg.code : undefined;
        if (code === 'EMERGENCY_STOP_ACTIVE') {
          this.fatalError = true;
          this.callbacks.onStatusChange('error');
          this.callbacks.onError(msg.message, code);
          this.disconnect(true);
          return;
        }
        // If auto-reconnect is enabled and we haven't exhausted retries, let onclose seamlessly reconnect
        if (this.autoReconnect && !this.manualDisconnect && this.reconnectAttempts < 8) {
          return;
        }
        this.fatalError = true;
        this.callbacks.onStatusChange('error');
        this.callbacks.onError(msg.message, code);
        this.disconnect(true);
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      if (!this.autoReconnect || this.manualDisconnect || this.reconnectAttempts >= 8) {
        this.callbacks.onStatusChange('error');
        this.callbacks.onError('Live voice WebSocket connection encountered an error.', 'WS_ERROR');
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.ready = false;
      this.clearKeepalive();
      this.stopPlaybackQueue();
      this.teardownAudioGraph();

      if (this.manualDisconnect || this.fatalError) {
        return;
      }

      if (this.autoReconnect && this.lastInit && this.reconnectAttempts < 8) {
        const delayMs = Math.min(6_000, 900 * Math.pow(1.6, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.callbacks.onStatusChange('connecting');
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (!this.manualDisconnect && this.lastInit) {
            void this.openSession(this.lastInit);
          }
        }, delayMs);
        return;
      }

      this.teardownSession(true);
      this.callbacks.onStatusChange('disconnected');
    };
  }

  private clearKeepalive() {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  private teardownAudioGraph() {
    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {}
      this.processorNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.inputAnalyser) {
      try {
        this.inputAnalyser.disconnect();
      } catch {}
      this.inputAnalyser = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {}
      this.silentGainNode = null;
    }
    orbAudioTelemetry.isMicActive = false;
    orbAudioTelemetry.micLevel = 0;
  }

  private sampleAnalyserBands(analyser: AnalyserNode, target: 'mic' | 'output'): number {
    analyser.getByteTimeDomainData(this.analyserTimeBuf);
    let sumSq = 0;
    for (let i = 0; i < this.analyserTimeBuf.length; i++) {
      const v = (this.analyserTimeBuf[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.min(1, Math.sqrt(sumSq / this.analyserTimeBuf.length) * 4.8);

    analyser.getByteFrequencyData(this.analyserFreqBuf);
    let low = 0;
    let mid = 0;
    let high = 0;
    for (let i = 0; i < 32; i++) {
      const norm = this.analyserFreqBuf[i] / 255;
      orbAudioTelemetry.bins[i] = norm;
      if (i < 8) low += norm;
      else if (i < 20) mid += norm;
      else high += norm;
    }
    orbAudioTelemetry.lowBand = low / 8;
    orbAudioTelemetry.midBand = mid / 12;
    orbAudioTelemetry.highBand = high / 12;

    if (target === 'mic') {
      orbAudioTelemetry.micLevel = rms;
      orbAudioTelemetry.isMicActive = true;
    } else {
      orbAudioTelemetry.outputLevel = rms;
      orbAudioTelemetry.isOutputActive = true;
    }
    return rms;
  }

  private startOutputMeterLoop() {
    if (this.outputMeterRafId) return;
    const tick = () => {
      if (this.activeSources.size === 0 || !this.outputAnalyser) {
        this.outputMeterRafId = 0;
        orbAudioTelemetry.outputLevel = 0;
        orbAudioTelemetry.isOutputActive = false;
        return;
      }
      this.sampleAnalyserBands(this.outputAnalyser, 'output');
      this.outputMeterRafId = requestAnimationFrame(tick);
    };
    this.outputMeterRafId = requestAnimationFrame(tick);
  }

  private startMicCapture() {
    if (!this.inputCtx || !this.mediaStream) return;
    this.teardownAudioGraph();

    this.sourceNode = this.inputCtx.createMediaStreamSource(this.mediaStream);
    this.inputAnalyser = this.inputCtx.createAnalyser();
    this.inputAnalyser.fftSize = 128;
    this.inputAnalyser.smoothingTimeConstant = 0.72;

    this.processorNode = this.inputCtx.createScriptProcessor(4096, 1, 1);
    this.silentGainNode = this.inputCtx.createGain();
    this.silentGainNode.gain.value = 0;

    let lastUiLevelTs = 0;

    this.processorNode.onaudioprocess = (event) => {
      if (!this.ready || this.muted || this.ws?.readyState !== WebSocket.OPEN || !this.inputCtx) {
        orbAudioTelemetry.micLevel = 0;
        return;
      }
      const inputData = event.inputBuffer.getChannelData(0);

      // Compute real AnalyserNode spectrum & RMS for the 3D Quantum Orb
      const level = this.inputAnalyser
        ? this.sampleAnalyserBands(this.inputAnalyser, 'mic')
        : 0;

      // Throttle React state callback to ~15Hz while WebGL orb reads 60fps telemetry directly
      const now = performance.now();
      if (now - lastUiLevelTs > 65) {
        lastUiLevelTs = now;
        this.callbacks.onMicLevel(level);
      }

      const pcm16 = downsampleTo16kHzInt16(inputData, this.inputCtx.sampleRate);
      const base64 = int16ToBase64(pcm16);
      this.ws.send(JSON.stringify({ type: 'audio', data: base64 }));
    };

    this.sourceNode.connect(this.inputAnalyser);
    this.inputAnalyser.connect(this.processorNode);
    this.processorNode.connect(this.silentGainNode);
    this.silentGainNode.connect(this.inputCtx.destination);
  }

  private enqueuePlayback(base64Pcm: string) {
    if (!this.outputCtx) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().then(() => {
        if (this.outputCtx?.state === 'suspended') {
          this.callbacks.onAudioBlockedChange?.(true);
          this.installGestureUnlocker();
        }
      });
    }

    if (!this.outputAnalyser) {
      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 128;
      this.outputAnalyser.smoothingTimeConstant = 0.75;
      this.outputAnalyser.connect(this.outputCtx.destination);
    }

    const float32 = base64ToFloat32Pcm(base64Pcm);
    if (float32.length === 0) return;

    const audioBuffer = this.outputCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32 as Float32Array<ArrayBuffer>, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputAnalyser);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    this.startOutputMeterLoop();
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.ready) {
        orbAudioTelemetry.outputLevel = 0;
        orbAudioTelemetry.isOutputActive = false;
        this.callbacks.onStatusChange('listening');
      }
    };
    source.start(startAt);
  }

  private stopPlaybackQueue() {
    if (this.outputMeterRafId) {
      cancelAnimationFrame(this.outputMeterRafId);
      this.outputMeterRafId = 0;
    }
    orbAudioTelemetry.outputLevel = 0;
    orbAudioTelemetry.isOutputActive = false;
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
  }

  private teardownSession(releaseMicAndContexts: boolean) {
    this.ready = false;
    this.clearKeepalive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.stabilityTimer) {
      clearTimeout(this.stabilityTimer);
      this.stabilityTimer = null;
    }
    this.stopPlaybackQueue();
    this.teardownAudioGraph();

    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
    }

    if (releaseMicAndContexts) {
      this.clearGestureUnlocker();
      this.clearVisibilityRecovery();
      this.callbacks.onAudioBlockedChange?.(false);
      if (this.mediaStream) {
        for (const track of this.mediaStream.getTracks()) {
          track.stop();
        }
        this.mediaStream = null;
      }
      if (this.inputCtx) {
        void this.inputCtx.close();
        this.inputCtx = null;
      }
      if (this.outputAnalyser) {
        try {
          this.outputAnalyser.disconnect();
        } catch {}
        this.outputAnalyser = null;
      }
      if (this.outputCtx) {
        void this.outputCtx.close();
        this.outputCtx = null;
      }
      resetOrbAudioTelemetry();
    }

    this.callbacks.onMicLevel(0);
  }

  public disconnect(preserveErrorStatus = false) {
    this.manualDisconnect = true;
    this.teardownSession(true);
    if (!preserveErrorStatus) {
      this.callbacks.onStatusChange('disconnected');
    }
  }
}
