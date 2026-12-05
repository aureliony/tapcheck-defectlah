import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { analyzeTapImpulse, createBaselineFromTelemetry } from '../shared/dsp/tapAnalyzer.js';

dotenv.config();

const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  console.error('Missing GEMINI_API_KEY in .env');
  process.exit(1);
}

const OUT_DIR = path.resolve(process.cwd(), 'public/assets/samples');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// 1. Physically Modeled Impact-Echo Modal Synthesizer (44.1 kHz, 16-bit PCM WAV)
// ---------------------------------------------------------------------------
interface ModalComponent {
  freqHz: number;
  amp: number;
  decayRate: number; // exponential damping coefficient (1/sec)
}

function synthesizeTapWav(
  modes: ModalComponent[],
  noiseAmp: number,
  noiseDecay: number,
  durationSec = 0.45,
  sampleRate = 44100
): Buffer {
  const numSamples = Math.floor(durationSec * sampleRate);
  const floatBuf = new Float32Array(numSamples);

  // Two distinct taps (t=0.03s and t=0.24s) so humans hear an authentic "tink-tink" or "TOK-TOK"
  // while DSP locks cleanly onto the primary impulse at t=0.03s
  const strikeTimes = [0.03, 0.24];
  let seed = 4219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  for (let sIdx = 0; sIdx < strikeTimes.length; sIdx++) {
    const t0 = strikeTimes[sIdx];
    const gain = sIdx === 0 ? 1.0 : 0.78;
    const startSample = Math.floor(t0 * sampleRate);
    for (let i = startSample; i < numSamples; i++) {
      const t = (i - startSample) / sampleRate;
      if (t > 0.21) break;
      // Smooth 0.35ms metal-rod contact attack envelope
      const attack = 1 - Math.exp(-t / 0.00035);
      let val = 0;
      for (const m of modes) {
        val += m.amp * Math.exp(-m.decayRate * t) * Math.sin(2 * Math.PI * m.freqHz * t);
      }
      // Metal tapping-rod contact transient click
      const noise = noiseAmp * Math.exp(-noiseDecay * t) * rand();
      floatBuf[i] += gain * attack * (val + noise);
    }
  }

  // Normalize peak to -1.5 dBFS (0.84)
  let maxAbs = 1e-6;
  for (let i = 0; i < numSamples; i++) {
    if (Math.abs(floatBuf[i]) > maxAbs) maxAbs = Math.abs(floatBuf[i]);
  }
  const scale = 0.84 / maxAbs;

  // Encode RIFF PCM 16-bit mono WAV
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20);  // PCM format
  buf.writeUInt16LE(1, 22);  // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, floatBuf[i] * scale));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function generateAudioAssets() {
  const presets: Record<string, { modes: ModalComponent[]; noiseAmp: number; noiseDecay: number }> = {
    // Crisp high-frequency bonded porcelain ceramic tile ("tink-tink")
    'tap-solid-a1.wav': {
      modes: [
        { freqHz: 3180, amp: 0.72, decayRate: 135 },
        { freqHz: 4520, amp: 0.55, decayRate: 165 },
        { freqHz: 5680, amp: 0.34, decayRate: 195 },
        { freqHz: 1120, amp: 0.08, decayRate: 150 },
      ],
      noiseAmp: 0.42,
      noiseDecay: 420,
    },
    // Debonded hollow tile over trapped air void ("TOK-TOK" resonant drum)
    'tap-hollow-b2.wav': {
      modes: [
        { freqHz: 840, amp: 0.92, decayRate: 24 },
        { freqHz: 1210, amp: 0.76, decayRate: 30 },
        { freqHz: 1490, amp: 0.44, decayRate: 36 },
        { freqHz: 3100, amp: 0.10, decayRate: 180 },
      ],
      noiseAmp: 0.16,
      noiseDecay: 380,
    },
    // Second solid tile control (slightly different pitch)
    'tap-solid-c1.wav': {
      modes: [
        { freqHz: 3420, amp: 0.76, decayRate: 140 },
        { freqHz: 4860, amp: 0.48, decayRate: 175 },
        { freqHz: 2680, amp: 0.35, decayRate: 145 },
      ],
      noiseAmp: 0.38,
      noiseDecay: 410,
    },
    // Solid RC concrete wall ("tick-tick")
    'tap-wall-solid.wav': {
      modes: [
        { freqHz: 3680, amp: 0.80, decayRate: 160 },
        { freqHz: 4940, amp: 0.52, decayRate: 190 },
        { freqHz: 2450, amp: 0.28, decayRate: 155 },
      ],
      noiseAmp: 0.45,
      noiseDecay: 460,
    },
    // Delaminated hollow skim-coat plaster pocket ("thok-thok")
    'tap-wall-hollow.wav': {
      modes: [
        { freqHz: 940, amp: 0.88, decayRate: 29 },
        { freqHz: 1360, amp: 0.62, decayRate: 34 },
        { freqHz: 610, amp: 0.45, decayRate: 26 },
        { freqHz: 2950, amp: 0.12, decayRate: 170 },
      ],
      noiseAmp: 0.18,
      noiseDecay: 360,
    },
    // Solid dry carpentry panel
    'tap-cabinet-solid.wav': {
      modes: [
        { freqHz: 2920, amp: 0.74, decayRate: 125 },
        { freqHz: 4150, amp: 0.50, decayRate: 155 },
        { freqHz: 1850, amp: 0.22, decayRate: 130 },
      ],
      noiseAmp: 0.36,
      noiseDecay: 390,
    },
    // Swollen / water-damaged delaminated kickboard
    'tap-cabinet-damp.wav': {
      modes: [
        { freqHz: 660, amp: 0.90, decayRate: 26 },
        { freqHz: 1020, amp: 0.68, decayRate: 32 },
        { freqHz: 1410, amp: 0.35, decayRate: 40 },
        { freqHz: 2800, amp: 0.08, decayRate: 190 },
      ],
      noiseAmp: 0.14,
      noiseDecay: 350,
    },
  };

  let solidBaseline = null;
  for (const [filename, cfg] of Object.entries(presets)) {
    const wav = synthesizeTapWav(cfg.modes, cfg.noiseAmp, cfg.noiseDecay);
    const outPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(outPath, wav);

    // Quick empirical DSP check
    const samples = new Float32Array((wav.length - 44) / 2);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = wav.readInt16LE(44 + i * 2) / 32768;
    }
    const firstTap = samples.subarray(0, Math.floor(0.21 * 44100));
    const tel = analyzeTapImpulse(firstTap, 44100, { baseline: solidBaseline, label: filename });
    if (filename === 'tap-solid-a1.wav') {
      solidBaseline = createBaselineFromTelemetry(tel);
    }
    console.log(
      `[WAV] ${filename.padEnd(24)} peak=${String(tel.peakFreqHz).padStart(4)}Hz centroid=${String(tel.spectralCentroidHz).padStart(4)}Hz ratio=${String(tel.hollowBandRatio).padStart(6)} T20=${String(tel.decayMs).padStart(5)}ms idx=${tel.hollownessIndex} -> ${tel.verdict}`
    );
  }
}

// ---------------------------------------------------------------------------
// 2. Realistic Singapore Inspection Photos via gemini-nano-banana-2.1
// ---------------------------------------------------------------------------
async function generateImage(prompt: string, outFile: string, refImagePath?: string) {
  const fullOut = path.join(OUT_DIR, outFile);
  if (fs.existsSync(fullOut) && fs.statSync(fullOut).size > 25000) {
    console.log(`[IMG] Skipping existing ${outFile}`);
    return fullOut;
  }

  const parts: Array<Record<string, unknown>> = [];
  if (refImagePath) {
    const b64 = fs.readFileSync(refImagePath).toString('base64');
    parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
  }
  parts.push({ text: prompt });

  console.log(`[IMG] Generating ${outFile} via gemini-nano-banana-2.1...`);
  const resp = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-2.1:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': API_KEY!,
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
        },
      }),
    }
  );
  if (!resp.ok) {
    throw new Error(`Nano Banana error (${resp.status}): ${(await resp.text()).slice(0, 300)}`);
  }
  const data = (await resp.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
  };
  const imgPart = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
  if (!imgPart?.inlineData?.data) {
    throw new Error(`No image returned for ${outFile}`);
  }
  const buf = Buffer.from(imgPart.inlineData.data, 'base64');
  fs.writeFileSync(fullOut, buf);
  console.log(`[IMG] Saved ${outFile} (${(buf.length / 1024).toFixed(0)} KB)`);
  return fullOut;
}

async function main() {
  generateAudioAssets();

  // Base Defect Photos (in parallel!)
  const [btoBase, wallBase, rentalBase] = await Promise.all([
    generateImage(
      'Photorealistic smartphone architectural inspection photograph of a brand-new Singapore HDB BTO living room floor with large 600x600mm matte light-grey porcelain floor tiles and white skirting board along the top wall edge. Natural daylight from a side window. Standing 45-degree downward camera angle, sharp focus. Clearly visible defect on the center-right tile: a noticeable chipped corner, slightly raised uneven tile lippage edge casting a crisp shadow, and cracked crumbling grout line along the joint. Surrounding tiles are clean and intact. Realistic documentary lighting, no text, no watermarks, no UI overlays.',
      'tengah-bto-defect.jpg'
    ),
    generateImage(
      'Photorealistic smartphone architectural inspection photograph of a freshly painted matte white interior bedroom wall in a new Singapore HDB BTO flat, with a silver aluminium window frame on the right edge and a white electrical power socket near the bottom left. Natural daylight. Clearly visible defect in the center of the wall: a prominent 40cm diagonal hairline plaster crack running downward from the upper window corner with minor flaking paint and uneven skim-coat blistering along the crack. Realistic documentary photo, sharp texture, no text, no watermarks.',
      'punggol-wall-defect.jpg'
    ),
    generateImage(
      'Photorealistic smartphone architectural inspection photograph of modern light-oak laminate lower kitchen cabinets and grey tiled floor in a Singapore apartment during rental handover. Clearly visible defects: the right-hand cabinet door hangs noticeably crooked and misaligned by 8mm with a visibly uneven vertical gap compared to the adjacent door, AND there is a distinct brownish damp water-seepage stain and slight laminate swelling along the lower toe-kick baseboard beneath the door. Clean natural kitchen lighting, realistic documentary photo, no text, no watermarks.',
      'rental-handover-defect.jpg'
    ),
  ]);

  // In-Place Shoddy Contractor Patch [FAIL] & Proper CONQUAS Fix [PASS] edits (in parallel!)
  await Promise.all([
    generateImage(
      'Edit ONLY the defective center-right floor tile corner and grout joint in this exact photo while keeping the exact same camera angle, lighting, wall skirting, and all other tiles completely unchanged. Show a sloppy, substandard contractor repair attempt: mismatched rough dark-grey cement smeared messily over the chipped corner, uneven lumpy grout line, and the tile corner still visibly protruding with lippage and grout haze smudges. Realistic smartphone photo, no text.',
      'tengah-bto-shoddy-fix.jpg',
      btoBase
    ),
    generateImage(
      'Edit ONLY the defective center-right floor tile and its grout joint in this exact photo while keeping the exact same camera angle, lighting, wall skirting, and every surrounding tile 100% identical. Show a flawless BCA CONQUAS-compliant rectification: the chipped tile is cleanly replaced with an identical matching matte light-grey porcelain tile, completely flush with zero lippage, crisp straight uniform light-grey grout lines, spotless clean surface. Realistic smartphone photo, no text.',
      'tengah-bto-proper-fix.jpg',
      btoBase
    ),
    generateImage(
      'Edit ONLY the diagonal crack area on the white wall in this exact photo while keeping the aluminium window frame, power socket, camera angle, and lighting identical. Show a sloppy contractor touch-up: a visible raised thick ridge of mismatched brighter white putty smeared crudely along the crack line with uneven brush marks and a faint crack still peeking through. Realistic smartphone photo, no text.',
      'punggol-wall-shoddy-fix.jpg',
      wallBase
    ),
    generateImage(
      'Edit ONLY the diagonal crack and flaking plaster area on the white wall in this exact photo while keeping the aluminium window frame, power socket, camera angle, and lighting 100% identical. Show a flawless BCA CONQUAS-compliant rectification: the crack is completely sealed, smoothly skim-coated flush with the wall, and evenly repainted in matching matte white with zero ridge or sheen difference. Realistic smartphone photo, no text.',
      'punggol-wall-proper-fix.jpg',
      wallBase
    ),
    generateImage(
      'Edit ONLY the misaligned right cabinet door and lower water-stained kickboard in this exact photo while keeping the exact same kitchen floor tiles, adjacent cabinets, camera angle, and lighting identical. Show a sloppy contractor fix: the cabinet door is still noticeably crooked by 4-5mm and there is messy white silicone caulk smeared crudely over the water stain on the kickboard. Realistic smartphone photo, no text.',
      'rental-handover-shoddy-fix.jpg',
      rentalBase
    ),
    generateImage(
      'Edit ONLY the misaligned right cabinet door and lower water-stained kickboard in this exact photo while keeping the exact same kitchen floor tiles, adjacent cabinets, camera angle, and lighting 100% identical. Show a flawless BCA CONQUAS-compliant rectification: the cabinet door hinge is perfectly plumbed and aligned flush with an even uniform 2mm shadow gap matching the left door, and the water-stained kickboard is cleanly replaced with dry unblemished light-oak laminate. Realistic smartphone photo, no text.',
      'rental-handover-proper-fix.jpg',
      rentalBase
    ),
  ]);

  console.log('\nALL DEMO AUDIO & IMAGE ASSETS GENERATED SUCCESSFULLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
