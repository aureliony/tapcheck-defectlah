import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { analyzeTapImpulse, createBaselineFromTelemetry, decodeWavPcm16 } from '../shared/dsp/tapAnalyzer.js';
import { runClosedLoopReverification, runConquasComplianceAgent } from '../server/gemini/agent.js';
import { matchConquasMultimodal } from '../server/gemini/conquas.js';
import { generateConquasPassSpec } from '../server/gemini/passSpec.js';
import { cropDefectRegion, detectSpatialDefectsAndAnchors } from '../server/gemini/robotics.js';
import { generateContractorDispatch } from '../server/gemini/tts.js';
import type { DefectRecord } from '../shared/types.js';

dotenv.config();

const SAMPLES = path.resolve(process.cwd(), 'public/assets/samples');

function loadTap(name: string) {
  const b = fs.readFileSync(path.join(SAMPLES, name));
  const { samples, sampleRate } = decodeWavPcm16(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return { samples: samples.subarray(0, Math.floor(0.21 * sampleRate)), sampleRate };
}

async function main() {
  console.log('=== TapCheck End-to-End Gemini 4 Multimodal Pipeline Test ===\n');

  const solid = loadTap('tap-solid-a1.wav');
  const baseline = createBaselineFromTelemetry(analyzeTapImpulse(solid.samples, solid.sampleRate));
  const hollow = loadTap('tap-hollow-b2.wav');
  const hollowTel = analyzeTapImpulse(hollow.samples, hollow.sampleRate, { baseline, label: 'Tile B2' });

  const beforeBuf = fs.readFileSync(path.join(SAMPLES, 'tengah-bto-defect.jpg'));

  // 1. Pass 1 Robotics-ER Spatial Grounding
  const spatial = await detectSpatialDefectsAndAnchors({
    imageBase64: beforeBuf.toString('base64'),
    roomZone: 'Living Room Floor (600x600 Homogeneous Tile)',
    acoustic: hollowTel,
    userHint: 'Tile B2 chipped corner and crumbling grout with hollow tap resonance',
  });
  console.log(`[1] Robotics-ER Pass 1 (${spatial.latencyMs}ms): "${spatial.defectTitle}"`);
  console.log('    Boxes:', spatial.boxes.map((b) => `${b.kind}:${b.label}@[${b.ymin},${b.xmin},${b.ymax},${b.xmax}]`).join(' | '));
  assert.ok(spatial.boxes.some((b) => b.kind === 'defect'), 'Must detect at least 1 defect box');
  assert.ok(spatial.boxes.some((b) => b.kind === 'anchor'), 'Must detect at least 1 structural anchor');

  // 2. Crop + gemini-embedding-2 Multimodal CONQUAS Retrieval
  const cropB64 = await cropDefectRegion(beforeBuf, spatial.boxes.find((b) => b.kind === 'defect'));
  const emb = await matchConquasMultimodal({
    croppedDefectJpegBase64: cropB64,
    defectSummary: `${spatial.defectTitle}. ${spatial.defectDescription}`,
    acousticNote: `HOLLOW_CONFIRMED (${hollowTel.peakFreqHz}Hz, T20 ${hollowTel.decayMs}ms)`,
    topK: 3,
  });
  console.log(`[2] Embedding-2 CONQUAS (${emb.latencyMs}ms, ${emb.embeddingDim}d):`);
  for (const m of emb.matches) {
    console.log(`    cos=${m.similarity} | ${m.clause.code} — ${m.clause.title}`);
  }
  assert.ok(emb.matches[0].clause.category === 'Flooring & Tiling', 'Top-1 match must be Flooring & Tiling');

  // 3. Stateful Managed Agent via Interactions API
  const agent = await runConquasComplianceAgent({
    unitLabel: 'Blk 128A Tengah Garden #08-42',
    propertyType: 'HDB BTO Key Collection',
    roomZone: 'Living Room Floor',
    defectTitle: spatial.defectTitle,
    defectDescription: spatial.defectDescription,
    conquasMatches: emb.matches,
    acoustic: hollowTel,
  });
  console.log(`[3] Interactions Compliance Agent (${agent.latencyMs}ms, id=${agent.interactionId}):`);
  console.log(`    Clause=${agent.analysis.clauseCited} | Cost=${agent.analysis.estCostSgd}`);
  assert.ok(agent.interactionId.length > 5, 'Must return real interaction ID');

  const defect: DefectRecord = {
    id: 'test-def-1',
    dossierId: 'sg-tengah-bto',
    code: '#01',
    title: spatial.defectTitle,
    roomZone: 'Living Room Floor',
    status: 'INSPECTED',
    severity: 'CRITICAL',
    imageUrl: '/assets/samples/tengah-bto-defect.jpg',
    boxes: spatial.boxes,
    acoustic: hollowTel,
    conquasMatches: emb.matches,
    agentAnalysis: agent.analysis,
    dispatches: {},
    reverificationHistory: [],
    telemetry: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // 4. Parallel: Mandarin TTS Dispatch + Nano Banana Pass-Spec + Outside-Mask Preservation
  const [tts, passSpec] = await Promise.all([
    generateContractorDispatch({ defect, unitLabel: 'Blk 128A Tengah #08-42', language: 'zh' }),
    generateConquasPassSpec({
      beforeBuffer: beforeBuf,
      defectTitle: defect.title,
      rectificationMethod: emb.matches[0].clause.rectificationMethod,
      boxes: defect.boxes,
    }),
  ]);
  console.log(`[4a] Gemini 3.8 TTS Mandarin (${tts.generatedMs}ms): "${tts.scriptNative}"`);
  console.log(`[4b] Nano Banana Pass-Spec (${passSpec.latencyMs}ms): Room Preserved=${passSpec.outsideMaskPreservationPct}% -> ${passSpec.passSpecImageUrl}`);
  assert.ok(passSpec.outsideMaskPreservationPct >= 70, `Expected high room preservation, got ${passSpec.outsideMaskPreservationPct}%`);

  // 5. Closed-Loop Re-Inspection NEGATIVE TEST (Shoddy Cement Smear -> MUST REJECT!)
  const shoddyBuf = fs.readFileSync(path.join(SAMPLES, 'tengah-bto-shoddy-fix.jpg'));
  const failVerify = await runClosedLoopReverification({
    defect,
    beforeBuffer: beforeBuf,
    afterBuffer: shoddyBuf,
    afterImageUrl: '/assets/samples/tengah-bto-shoddy-fix.jpg',
    previousInteractionId: agent.interactionId,
  });
  console.log(`[5a] Re-Inspection NEGATIVE TEST (${failVerify.latencyMs}ms): verdict=${failVerify.verdict} | IoU=${failVerify.structuralAnchorIoU} | Room=${failVerify.outsideMaskPreservationPct}%`);
  console.log(`     Summary: ${failVerify.summary}`);
  assert.equal(failVerify.verdict, 'REJECTED_REWORK', 'Shoddy cement smear MUST be rejected!');

  // 6. Closed-Loop Re-Inspection POSITIVE TEST (Flush Proper Fix + Solid Tap -> MUST PASS!)
  const properBuf = fs.readFileSync(path.join(SAMPLES, 'tengah-bto-proper-fix.jpg'));
  const solidAfterTel = analyzeTapImpulse(solid.samples, solid.sampleRate, { baseline, label: 'Post-Fix Tile B2' });
  const passVerify = await runClosedLoopReverification({
    defect,
    beforeBuffer: beforeBuf,
    afterBuffer: properBuf,
    afterImageUrl: '/assets/samples/tengah-bto-proper-fix.jpg',
    acousticAfter: solidAfterTel,
    previousInteractionId: failVerify.interactionId ?? agent.interactionId,
  });
  console.log(`[5b] Re-Inspection POSITIVE TEST (${passVerify.latencyMs}ms): verdict=${passVerify.verdict} | IoU=${passVerify.structuralAnchorIoU} | Room=${passVerify.outsideMaskPreservationPct}%`);
  console.log(`     Summary: ${passVerify.summary}`);
  assert.equal(passVerify.verdict, 'CONQUAS_VERIFIED_PASS', 'Proper flush replacement MUST pass!');

  console.log('\nALL 6 MULTIMODAL GEMINI 4 END-TO-END TESTS PASSED 100%!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
