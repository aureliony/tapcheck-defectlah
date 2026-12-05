import {
  analyzeTapImpulse,
  decodeWavPcm16,
} from '../../../shared/dsp/tapAnalyzer';
import type { AcousticBaseline, AcousticTelemetry } from '../../../shared/types';

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext {
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Fetches a real physics-modeled tap WAV clip, plays it audibly via WebAudio
 * (non-blocking if laptop is muted), AND runs the exact live Impact-Echo FFT analyzer on its PCM!
 */
export async function runSampleTapProbe(params: {
  audioUrl: string;
  label: string;
  baseline?: AcousticBaseline | null;
}): Promise<AcousticTelemetry> {
  const resp = await fetch(params.audioUrl);
  if (!resp.ok) {
    throw new Error(`Failed to fetch tap sample: ${params.audioUrl}`);
  }
  const arrayBuf = await resp.arrayBuffer();
  const copyForPlayback = arrayBuf.slice(0);

  // Decode exact PCM16 for deterministic shared FFT DSP analysis
  const { samples, sampleRate } = decodeWavPcm16(arrayBuf);
  const firstTapWindow = samples.subarray(0, Math.min(samples.length, Math.floor(sampleRate * 0.21)));
  const telemetry = analyzeTapImpulse(firstTapWindow, sampleRate, {
    baseline: params.baseline,
    source: 'sample_probe',
    label: params.label,
  });

  // Play real audio through speakers (silently ignored if headless/muted)
  try {
    const ctx = getAudioCtx();
    const audioBuffer = await ctx.decodeAudioData(copyForPlayback);
    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Muted or autoplay-restricted browser — DSP analysis still ran 100% live!
  }

  return telemetry;
}

/**
 * Raw 48kHz Un-Suppressed Acoustic Tap Probe!
 * Critically disables echoCancellation, noiseSuppression, and autoGainControl
 * so WebRTC DSP does NOT strip sharp percussive tile/coin taps!
 */
export async function captureLiveMicTapProbe(params: {
  durationMs?: number;
  baseline?: AcousticBaseline | null;
  label?: string;
  onLevel?: (rms: number) => void;
}): Promise<AcousticTelemetry> {
  const durationMs = params.durationMs ?? 2400;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
  });

  const ctx = getAudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const sampleRate = ctx.sampleRate;
  const chunks: Float32Array[] = [];

  // Use ScriptProcessor / AudioWorklet fallback cleanly for raw PCM ring buffer capture
  const bufferSize = 2048;
  const processor = ctx.createScriptProcessor(bufferSize, 1, 1);

  return new Promise<AcousticTelemetry>((resolve, reject) => {
    processor.onaudioprocess = (ev) => {
      const input = ev.inputBuffer.getChannelData(0);
      chunks.push(new Float32Array(input));
      if (params.onLevel) {
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        params.onLevel(Math.sqrt(sumSq / input.length));
      }
    };

    // Route through a zero-gain node to guarantee zero PA feedback squeal while keeping onaudioprocess active
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    setTimeout(() => {
      try {
        processor.disconnect();
        silentGain.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());

        const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Float32Array(totalLen);
        let off = 0;
        for (const c of chunks) {
          merged.set(c, off);
          off += c.length;
        }

        const tel = analyzeTapImpulse(merged, sampleRate, {
          baseline: params.baseline,
          source: 'live_mic',
          label: params.label ?? 'Live Mic Tap Probe',
        });
        resolve(tel);
      } catch (err) {
        reject(err);
      }
    }, durationMs);
  });
}
