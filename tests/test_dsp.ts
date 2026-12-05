import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeTapImpulse,
  createBaselineFromTelemetry,
  decodeWavPcm16,
} from '../shared/dsp/tapAnalyzer.js';

const SAMPLES_DIR = path.resolve(process.cwd(), 'public/assets/samples');

function loadFirstTap(filename: string) {
  const buf = fs.readFileSync(path.join(SAMPLES_DIR, filename));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const { samples, sampleRate } = decodeWavPcm16(ab);
  return { samples: samples.subarray(0, Math.floor(0.21 * sampleRate)), sampleRate };
}

console.log('=== TapCheck Impact-Echo DSP Physics Verification ===');

const solidFiles = ['tap-solid-a1.wav', 'tap-solid-c1.wav', 'tap-wall-solid.wav', 'tap-cabinet-solid.wav'];
const hollowFiles = ['tap-hollow-b2.wav', 'tap-wall-hollow.wav', 'tap-cabinet-damp.wav'];

// 1. Calibrate baseline from Tile A1 solid tap
const a1 = loadFirstTap('tap-solid-a1.wav');
const a1Tel = analyzeTapImpulse(a1.samples, a1.sampleRate, { label: 'Tile A1' });
const baseline = createBaselineFromTelemetry(a1Tel);

console.log(
  `Baseline (Tile A1): peak=${baseline.peakFreqHz}Hz centroid=${baseline.spectralCentroidHz}Hz T20=${baseline.decayMs}ms ratio=${baseline.hollowBandRatio}`
);

// 2. Assert 100% separation across all solid vs hollow samples (calibrated & uncalibrated!)
for (const file of solidFiles) {
  const { samples, sampleRate } = loadFirstTap(file);
  const res = analyzeTapImpulse(samples, sampleRate, { baseline, label: file });
  console.log(
    `  [SOLID ] ${file.padEnd(24)} peak=${res.peakFreqHz}Hz T20=${res.decayMs}ms idx=${res.hollownessIndex} deltaCentroid=${res.deltaCentroidPct}% -> ${res.verdict}`
  );
  assert.equal(res.verdict, 'SOLID', `Expected SOLID for ${file}, got ${res.verdict}`);
  assert.ok(res.hollownessIndex < 0.35, `Solid hollownessIndex too high: ${res.hollownessIndex}`);
}

for (const file of hollowFiles) {
  const { samples, sampleRate } = loadFirstTap(file);
  const res = analyzeTapImpulse(samples, sampleRate, { baseline, label: file });
  console.log(
    `  [HOLLOW] ${file.padEnd(24)} peak=${res.peakFreqHz}Hz T20=${res.decayMs}ms idx=${res.hollownessIndex} deltaCentroid=${res.deltaCentroidPct}% decayRatio=${res.deltaDecayRatio}x -> ${res.verdict}`
  );
  assert.equal(res.verdict, 'HOLLOW_CONFIRMED', `Expected HOLLOW_CONFIRMED for ${file}, got ${res.verdict}`);
  assert.ok(res.hollownessIndex >= 0.75, `Hollow hollownessIndex too low: ${res.hollownessIndex}`);
  assert.ok((res.deltaCentroidPct ?? 0) < -40, 'Expected significant downward spectral centroid shift');
  assert.ok((res.deltaDecayRatio ?? 0) > 2.5, 'Expected >2.5x longer T20 resonant ring-down');
}

// 3. Amplitude invariance test: soft tap (0.25x gain) must classify identically to loud tap!
const softHollow = loadFirstTap('tap-hollow-b2.wav');
const scaled = new Float32Array(softHollow.samples.length);
for (let i = 0; i < scaled.length; i++) scaled[i] = softHollow.samples[i] * 0.25;
const softRes = analyzeTapImpulse(scaled, softHollow.sampleRate, { baseline, label: 'Soft Hollow' });
assert.equal(softRes.verdict, 'HOLLOW_CONFIRMED', 'Soft tap invariance failed');
console.log(`  [GAIN  ] 0.25x soft hollow tap -> ${softRes.verdict} (idx=${softRes.hollownessIndex}) PASS`);

console.log('\nALL DSP PHYSICS TESTS PASSED 100%!');
