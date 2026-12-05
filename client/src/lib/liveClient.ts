import type { AcousticTelemetry } from '../../../shared/types';

export interface LiveToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface GeminiLiveCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'ready' | 'speaking' | 'error', detail?: string) => void;
  onToolCall: (call: LiveToolCall) => Promise<Record<string, unknown>>;
  onTranscript?: (text: string) => void;
}

/**
 * Browser client for TapCheck's server-proxied gemini-4-live (BidiGenerateContent) session.
 * - Captures 16kHz Int16 PCM mic audio (echoCancellation: true for live barge-in).
 * - Streams 1fps 768px JPEG keyframes from webcam when active.
 * - Plays 24kHz Int16 PCM model audio via scheduled WebAudio queue with instant
 *   queue flush on `serverContent.interrupted` for crisp barge-in!
 */
export class GeminiLiveClient {
  private ws: WebSocket | null = null;
  private micStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private playbackCtx: AudioContext | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private nextPlayTime = 0;
  private videoInterval: number | null = null;
  private callbacks: GeminiLiveCallbacks;

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(videoEl?: HTMLVideoElement | null): Promise<void> {
    this.callbacks.onStatusChange('connecting', 'Connecting to Gemini 4 Live...');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/live`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Gemini 4 Live handshake timeout')), 12000);
      ws.onopen = () => {
        // Server automatically sends setup message upstream
      };
      ws.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('WebSocket error connecting to /ws/live'));
      };
      ws.onmessage = async (ev) => {
        const rawText = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          return;
        }
        if ('setupComplete' in msg) {
          clearTimeout(timeout);
          this.callbacks.onStatusChange('ready', 'Gemini 4 Live active · Speak hands-free');
          ws.onmessage = (e) => this.handleMessage(e);
          resolve();
        } else if (msg.type === 'error') {
          clearTimeout(timeout);
          reject(new Error(String(msg.message ?? 'Live upstream error')));
        }
      };
    });

    // Start 16kHz PCM microphone streaming
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctx({ sampleRate: 16000 });
      this.sourceNode = this.audioCtx.createMediaStreamSource(this.micStream);
      this.processor = this.audioCtx.createScriptProcessor(2048, 1, 1);

      this.processor.onaudioprocess = (ev) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const input = ev.inputBuffer.getChannelData(0);
        const pcm16 = downsampleToInt16(input, this.audioCtx?.sampleRate ?? 16000, 16000);
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [
                {
                  mimeType: 'audio/pcm;rate=16000',
                  data: uint8ToBase64(new Uint8Array(pcm16.buffer)),
                },
              ],
            },
          })
        );
      };

      // Route through a zero-gain node to prevent any auditorium PA feedback loop
      const silentGain = this.audioCtx.createGain();
      silentGain.gain.value = 0;
      this.sourceNode.connect(this.processor);
      this.processor.connect(silentGain);
      silentGain.connect(this.audioCtx.destination);
    } catch {
      this.callbacks.onStatusChange('ready', 'Gemini 4 Live connected (mic unavailable — telemetry mode)');
    }

    // Stream 1fps 768px JPEG keyframes if webcam video element is active
    if (videoEl) {
      const canvas = document.createElement('canvas');
      this.videoInterval = window.setInterval(() => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        if (!videoEl.videoWidth || !videoEl.videoHeight) return;
        const scale = Math.min(1, 768 / Math.max(videoEl.videoWidth, videoEl.videoHeight));
        canvas.width = Math.round(videoEl.videoWidth * scale);
        canvas.height = Math.round(videoEl.videoHeight * scale);
        const c2d = canvas.getContext('2d');
        if (!c2d) return;
        c2d.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        const b64 = canvas.toDataURL('image/jpeg', 0.68).split(',')[1];
        this.ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [{ mimeType: 'image/jpeg', data: b64 }],
            },
          })
        );
      }, 1100);
    }
  }

  /**
   * Injects real measured DSP tap telemetry directly into the live Gemini 4 audio session
   * so Gemini 4 Live can verbally react & call `pin_and_inspect` grounded in real physics!
   */
  sendAcousticContext(tel: AcousticTelemetry, roomZone: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const summary = `[ACOUSTIC TAP PROBE TELEMETRY] Zone=${roomZone}, Label=${tel.label ?? 'Surface'}, Verdict=${tel.verdict}, PeakFreq=${tel.peakFreqHz}Hz, Centroid=${tel.spectralCentroidHz}Hz, T20=${tel.decayMs}ms, HollownessIndex=${tel.hollownessIndex}${
      tel.calibrated ? `, DeltaCentroid=${tel.deltaCentroidPct}%, DecayRatio=${tel.deltaDecayRatio}x vs solid baseline` : ''
    }. Announce the finding concisely in 1 sentence${tel.verdict === 'HOLLOW_CONFIRMED' ? ' and call pin_and_inspect.' : '.'}`;

    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: summary }] }],
          turnComplete: true,
        },
      })
    );
  }

  private async handleMessage(ev: MessageEvent) {
    const rawText = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      return;
    }

    const serverContent = msg.serverContent as
      | {
          interrupted?: boolean;
          turnComplete?: boolean;
          modelTurn?: { parts?: Array<{ text?: string; inlineData?: { mimeType?: string; data?: string } }> };
        }
      | undefined;

    // Instant barge-in flush!
    if (serverContent?.interrupted) {
      this.flushPlaybackQueue();
      this.callbacks.onStatusChange('ready', 'Barge-in detected · Listening...');
    }

    if (serverContent?.modelTurn?.parts) {
      for (const part of serverContent.modelTurn.parts) {
        if (part.text) {
          this.callbacks.onTranscript?.(part.text);
        }
        if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
          this.callbacks.onStatusChange('speaking', 'Gemini 4 Live speaking...');
          this.enqueuePcm24k(part.inlineData.data);
        }
      }
    }

    if (serverContent?.turnComplete) {
      this.callbacks.onStatusChange('ready', 'Gemini 4 Live active · Listening...');
    }

    // Handle live tool calls from Gemini 4 Live
    const toolCall = msg.toolCall as { functionCalls?: Array<{ id: string; name: string; args?: Record<string, unknown> }> } | undefined;
    if (toolCall?.functionCalls?.length) {
      const responses = [];
      for (const fn of toolCall.functionCalls) {
        const result = await this.callbacks.onToolCall({
          id: fn.id,
          name: fn.name,
          args: fn.args ?? {},
        });
        responses.push({
          id: fn.id,
          name: fn.name,
          response: result,
        });
      }
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
      }
    }
  }

  private enqueuePcm24k(base64Data: string) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.playbackCtx) {
      this.playbackCtx = new Ctx({ sampleRate: 24000 });
    }
    if (this.playbackCtx.state === 'suspended') {
      this.playbackCtx.resume().catch(() => {});
    }

    const bytes = base64ToUint8(base64Data);
    const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const audioBuf = this.playbackCtx.createBuffer(1, int16.length, 24000);
    const channel = audioBuf.getChannelData(0);
    for (let i = 0; i < int16.length; i++) {
      channel[i] = int16[i] / 32768;
    }

    const src = this.playbackCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(this.playbackCtx.destination);
    const now = this.playbackCtx.currentTime;
    const startAt = Math.max(now + 0.01, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuf.duration;
    this.activeSources.push(src);
    src.onended = () => {
      this.activeSources = this.activeSources.filter((s) => s !== src);
    };
  }

  private flushPlaybackQueue() {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
    if (this.playbackCtx) {
      this.nextPlayTime = this.playbackCtx.currentTime;
    }
  }

  disconnect() {
    if (this.videoInterval) {
      clearInterval(this.videoInterval);
      this.videoInterval = null;
    }
    this.flushPlaybackQueue();
    this.processor?.disconnect();
    this.sourceNode?.disconnect();
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.playbackCtx?.close().catch(() => {});
    this.playbackCtx = null;
    this.ws?.close();
    this.ws = null;
    this.callbacks.onStatusChange('disconnected');
  }
}

function downsampleToInt16(input: Float32Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = fromRate / toRate;
  const newLen = Math.round(input.length / ratio);
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = Math.min(input.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, input[idx]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
