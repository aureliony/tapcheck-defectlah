import type { AcousticBaseline, AcousticTelemetry, AcousticVerdict } from '../types.js';

const FFT_SIZE = 2048;

/**
 * Pure TypeScript in-place radix-2 Cooley-Tukey FFT.
 * Shared identically between Browser WebAudio and Node.js verification tests.
 */
export function fftRadix2(real: Float64Array, imag: Float64Array): void {
  const n = real.length;
  if ((n & (n - 1)) !== 0) {
    throw new Error(`FFT size must be power of 2, got ${n}`);
  }

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i];
      real[i] = real[j];
      real[j] = tr;
      const ti = imag[i];
      imag[i] = imag[j];
      imag[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const angle = k * step;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const uR = real[i + k];
        const uI = imag[i + k];
        const vR = real[i + k + half] * wr - imag[i + k + half] * wi;
        const vI = real[i + k + half] * wi + imag[i + k + half] * wr;
        real[i + k] = uR + vR;
        imag[i + k] = uI + vI;
        real[i + k + half] = uR - vR;
        imag[i + k + half] = uI - vI;
      }
    }
  }
}

/**
 * Parse a standard PCM 16-bit mono/stereo WAV buffer into normalized Float32 samples.
 */
export function decodeWavPcm16(buffer: ArrayBuffer): { samples: Float32Array; sampleRate: number } {
  const view = new DataView(buffer);
  if (
    view.getUint8(0) !== 0x52 || // R
    view.getUint8(1) !== 0x49 || // I
    view.getUint8(2) !== 0x46 || // F
    view.getUint8(3) !== 0x46    // F
  ) {
    throw new Error('Invalid WAV header: missing RIFF');
  }

  let offset = 12;
  let sampleRate = 44100;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= view.byteLength) {
    const id =
      String.fromCharCode(view.getUint8(offset)) +
      String.fromCharCode(view.getUint8(offset + 1)) +
      String.fromCharCode(view.getUint8(offset + 2)) +
      String.fromCharCode(view.getUint8(offset + 3));
    const chunkSize = view.getUint32(offset + 4, true);
    if (id === 'fmt ') {
      numChannels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || bitsPerSample !== 16) {
    throw new Error(`Unsupported WAV format (bitsPerSample=${bitsPerSample})`);
  }

  const bytesPerFrame = numChannels * 2;
  const frameCount = Math.floor(Math.min(dataSize, view.byteLength - dataOffset) / bytesPerFrame);
  const samples = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      sum += view.getInt16(dataOffset + i * bytesPerFrame + ch * 2, true) / 32768;
    }
    samples[i] = sum / numChannels;
  }
  return { samples, sampleRate };
}

/**
 * Real Impact-Echo Acoustic Tap Analyzer.
 *
 * Physics basis (ASTM C1383 / BCA CONQUAS tile tapping test):
 * - A solidly bonded ceramic tile acts as a stiff coupled half-space:
 *   short high-frequency flexural click (2.4–6.0 kHz), rapid decay (T20 ~ 12–35 ms).
 * - A hollow / debonded tile acts as a flexural plate over an air void:
 *   lower resonant drum peak (450–1650 Hz), strong low/high energy ratio, longer ring-down (T20 ~ 55–180 ms).
 */
export function analyzeTapImpulse(
  rawSamples: Float32Array,
  sampleRate: number,
  options?: {
    baseline?: AcousticBaseline | null;
    source?: 'live_mic' | 'sample_probe';
    label?: string;
  }
): AcousticTelemetry {
  if (rawSamples.length < 256) {
    throw new Error('Audio buffer too short for impact-echo analysis');
  }

  // 1. Locate the sharpest impulse peak (transient tap onset)
  let peakIdx = 0;
  let peakAbs = 0;
  for (let i = 0; i < rawSamples.length; i++) {
    const a = Math.abs(rawSamples[i]);
    if (a > peakAbs) {
      peakAbs = a;
      peakIdx = i;
    }
  }

  // Walk slightly backward to true onset (10% of peak)
  let onsetIdx = peakIdx;
  const onsetThresh = peakAbs * 0.12;
  const maxBack = Math.min(peakIdx, Math.floor(sampleRate * 0.006));
  for (let i = peakIdx; i >= peakIdx - maxBack; i--) {
    if (Math.abs(rawSamples[i]) >= onsetThresh) {
      onsetIdx = i;
    }
  }

  // 2. Compute T20 envelope decay time (ms for RMS envelope to fall 20 dB below peak)
  const frameLen = Math.max(32, Math.floor(sampleRate * 0.004)); // 4ms sliding window
  const stepLen = Math.max(16, Math.floor(sampleRate * 0.002));  // 2ms hop
  const maxDecaySamples = Math.min(rawSamples.length - onsetIdx, Math.floor(sampleRate * 0.22));
  const envelopes: number[] = [];
  let maxEnv = 1e-9;

  for (let s = 0; s + frameLen <= maxDecaySamples; s += stepLen) {
    let sumSq = 0;
    for (let k = 0; k < frameLen; k++) {
      const v = rawSamples[onsetIdx + s + k];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / frameLen);
    envelopes.push(rms);
    if (rms > maxEnv) maxEnv = rms;
  }

  let peakEnvIdx = 0;
  for (let i = 0; i < envelopes.length; i++) {
    if (envelopes[i] === maxEnv) {
      peakEnvIdx = i;
      break;
    }
  }

  const target20dB = maxEnv * 0.1; // -20 dB amplitude ratio = 0.1
  let decayFrames = envelopes.length - peakEnvIdx;
  let consecutiveBelow = 0;
  for (let i = peakEnvIdx + 1; i < envelopes.length; i++) {
    if (envelopes[i] <= target20dB) {
      consecutiveBelow++;
      if (consecutiveBelow >= 2) {
        decayFrames = i - peakEnvIdx;
        break;
      }
    } else {
      consecutiveBelow = 0;
    }
  }
  const decayMs = Math.max(8, Math.min(220, (decayFrames * stepLen * 1000) / sampleRate));

  // 3. Extract Hann-windowed ring-down slice (skip first 2ms direct strike click if buffer allows)
  const ringOffset = Math.min(
    Math.max(0, rawSamples.length - FFT_SIZE),
    onsetIdx + Math.floor(sampleRate * 0.002)
  );
  const real = new Float64Array(FFT_SIZE);
  const imag = new Float64Array(FFT_SIZE);

  for (let i = 0; i < FFT_SIZE; i++) {
    const idx = ringOffset + i;
    const s = idx < rawSamples.length ? rawSamples[idx] : 0;
    const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
    real[i] = s * hann;
  }

  fftRadix2(real, imag);

  // 4. Spectral features in [250 Hz .. 6500 Hz]
  const binHz = sampleRate / FFT_SIZE;
  const minBin = Math.max(1, Math.floor(250 / binHz));
  const maxBin = Math.min(FFT_SIZE / 2 - 1, Math.ceil(6500 / binHz));

  const mag = new Float64Array(FFT_SIZE / 2);
  let peakBin = minBin;
  let peakMag = 0;
  let weightedFreqSum = 0;
  let magSum = 0;

  let lowBandEnergy = 0;  // 300 - 1800 Hz (hollow flexural plate + air cavity band)
  let highBandEnergy = 0; // 2400 - 6200 Hz (solid ceramic stiff click band)

  for (let b = minBin; b <= maxBin; b++) {
    const m = Math.hypot(real[b], imag[b]);
    mag[b] = m;
    const freq = b * binHz;
    const power = m * m;

    if (m > peakMag) {
      peakMag = m;
      peakBin = b;
    }
    weightedFreqSum += freq * m;
    magSum += m;

    if (freq >= 300 && freq <= 1800) lowBandEnergy += power;
    if (freq >= 2400 && freq <= 6200) highBandEnergy += power;
  }

  const peakFreqHz = Math.round(peakBin * binHz);
  const spectralCentroidHz = Math.round(magSum > 0 ? weightedFreqSum / magSum : 2500);
  const hollowBandRatio = Number((lowBandEnergy / (highBandEnergy + 1e-9)).toFixed(2));

  // Estimate Q-factor around dominant peak (-3 dB bandwidth = 0.707 * peakMag)
  const halfPowerMag = peakMag * 0.7071;
  let leftBin = peakBin;
  while (leftBin > minBin && mag[leftBin] >= halfPowerMag) leftBin--;
  let rightBin = peakBin;
  while (rightBin < maxBin && mag[rightBin] >= halfPowerMag) rightBin++;
  const bwHz = Math.max(binHz, (rightBin - leftBin) * binHz);
  const qFactor = Number(Math.min(35, Math.max(0.5, peakFreqHz / bwHz)).toFixed(2));

  // Peak RMS dB
  const peakRmsDb = Number((20 * Math.log10(Math.max(1e-5, peakAbs))).toFixed(1));

  // 5. Build 48 normalized spectrum bins (200Hz .. 6500Hz) for crisp oscilloscope UI
  const NUM_UI_BINS = 48;
  const spectrumBins: number[] = [];
  const startBin = Math.max(1, Math.floor(200 / binHz));
  const endBin = Math.min(FFT_SIZE / 2 - 1, Math.ceil(6500 / binHz));
  const span = Math.max(1, endBin - startBin);
  const normPeak = Math.max(1e-9, peakMag);

  for (let i = 0; i < NUM_UI_BINS; i++) {
    const b0 = startBin + Math.floor((i * span) / NUM_UI_BINS);
    const b1 = Math.max(b0 + 1, startBin + Math.floor(((i + 1) * span) / NUM_UI_BINS));
    let maxVal = 0;
    for (let b = b0; b < b1 && b <= endBin; b++) {
      const m = Math.hypot(real[b], imag[b]);
      if (m > maxVal) maxVal = m;
    }
    spectrumBins.push(Number(Math.min(1, maxVal / normPeak).toFixed(3)));
  }

  // 6. Build 80-point waveform preview of the 60ms impulse window
  const previewLen = Math.min(rawSamples.length - onsetIdx, Math.floor(sampleRate * 0.065));
  const waveformPreview: number[] = [];
  const waveNorm = Math.max(1e-5, peakAbs);
  for (let i = 0; i < 80; i++) {
    const idx = onsetIdx + Math.floor((i * previewLen) / 80);
    waveformPreview.push(Number(((rawSamples[idx] ?? 0) / waveNorm).toFixed(3)));
  }

  // 7. Compute calibrated or absolute Hollowness Index (0..1)
  const baseline = options?.baseline;
  let deltaCentroidPct: number | undefined;
  let deltaDecayRatio: number | undefined;
  let hollownessIndex: number;

  if (baseline && baseline.spectralCentroidHz > 0 && baseline.decayMs > 0) {
    deltaCentroidPct = Math.round(
      ((spectralCentroidHz - baseline.spectralCentroidHz) / baseline.spectralCentroidHz) * 100
    );
    deltaDecayRatio = Number((decayMs / baseline.decayMs).toFixed(2));
    const ratioGain = Math.log10((hollowBandRatio + 0.15) / (baseline.hollowBandRatio + 0.15));

    // Relative-baseline calibrated scoring:
    // Lower centroid (-25% to -60%), longer decay (1.8x to 4x), higher low/high ratio -> hollow
    const centroidScore = clamp01((-deltaCentroidPct - 12) / 42);
    const decayScore = clamp01((deltaDecayRatio - 1.25) / 1.8);
    const bandScore = clamp01((ratioGain - 0.25) / 1.15);
    hollownessIndex = Number((0.42 * bandScore + 0.33 * centroidScore + 0.25 * decayScore).toFixed(3));
  } else {
    // Absolute physics model for ceramic/porcelain floor & wall tiles
    const bandScore = clamp01((Math.log10(hollowBandRatio + 0.05) + 0.2) / 1.35);
    const centroidScore = clamp01((2650 - spectralCentroidHz) / 1550);
    const decayScore = clamp01((decayMs - 34) / 65);
    const peakScore = peakFreqHz <= 1750 ? 1 : peakFreqHz <= 2300 ? 0.45 : 0;
    hollownessIndex = Number(
      (0.38 * bandScore + 0.26 * centroidScore + 0.22 * decayScore + 0.14 * peakScore).toFixed(3)
    );
  }

  let verdict: AcousticVerdict = 'SOLID';
  if (hollownessIndex >= 0.62) {
    verdict = 'HOLLOW_CONFIRMED';
  } else if (hollownessIndex >= 0.40) {
    verdict = 'SUSPECT';
  }

  return {
    peakFreqHz,
    spectralCentroidHz,
    hollowBandRatio,
    decayMs: Number(decayMs.toFixed(1)),
    qFactor,
    peakRmsDb,
    hollownessIndex,
    verdict,
    calibrated: Boolean(baseline),
    deltaCentroidPct,
    deltaDecayRatio,
    spectrumBins,
    waveformPreview,
    sampleRate,
    source: options?.source ?? 'sample_probe',
    label: options?.label,
  };
}

export function createBaselineFromTelemetry(t: AcousticTelemetry): AcousticBaseline {
  return {
    peakFreqHz: t.peakFreqHz,
    spectralCentroidHz: t.spectralCentroidHz,
    hollowBandRatio: t.hollowBandRatio,
    decayMs: t.decayMs,
    qFactor: t.qFactor,
    calibratedAt: new Date().toISOString(),
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}
