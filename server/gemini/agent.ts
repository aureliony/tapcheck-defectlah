import type {
  AcousticTelemetry,
  ConquasMatch,
  DefectRecord,
  SpatialBox,
  VerificationResult,
} from '../../shared/types.js';
import {
  createInteraction,
  extractTextFromGenerateContent,
  generateContent,
  parseJsonLoose,
} from './client.js';
import {
  computeOutsideMaskPreservation,
  computeStructuralAnchorIoU,
  detectSpatialDefectsAndAnchors,
} from './robotics.js';

interface AgentCompliancePayload {
  clauseCited: string;
  toleranceRule: string;
  liability: string;
  estCostSgd: string;
  disputeNotice: string;
  recommendedAction: string;
}

/**
 * Stateful Managed Agent via Gemini Interactions API (/v1beta/interactions).
 * Chains previous_interaction_id across the full property inspection lifecycle
 * (Inspection -> CONQUAS Citation -> Contractor Dispatch -> Rework Rejection -> Final Verified Closure).
 */
export async function runConquasComplianceAgent(params: {
  unitLabel: string;
  propertyType: string;
  roomZone: string;
  defectTitle: string;
  defectDescription: string;
  conquasMatches: ConquasMatch[];
  acoustic?: AcousticTelemetry | null;
  previousInteractionId?: string;
}): Promise<{
  analysis: DefectRecord['agentAnalysis'];
  interactionId: string;
  latencyMs: number;
}> {
  const topMatch = params.conquasMatches[0];
  const taxonomyContext = params.conquasMatches
    .map(
      (m, i) =>
        `${i + 1}. ${m.clause.code} (cosine=${m.similarity}): ${m.clause.title} | Tolerance: ${m.clause.tolerance} | Est SGD $${m.clause.estCostSgd[0]}–$${m.clause.estCostSgd[1]} | Default Liability: ${m.clause.liabilityDefault}`
    )
    .join('\n');

  const acousticSummary = params.acoustic
    ? `Acoustic Impact-Echo Telemetry: verdict=${params.acoustic.verdict}, peakFreq=${params.acoustic.peakFreqHz}Hz, spectralCentroid=${params.acoustic.spectralCentroidHz}Hz, lowHighRatio=${params.acoustic.hollowBandRatio}, T20_decay=${params.acoustic.decayMs}ms, hollownessIndex=${params.acoustic.hollownessIndex}${
        params.acoustic.calibrated
          ? ` (calibrated vs solid baseline: deltaCentroid=${params.acoustic.deltaCentroidPct}%, decayRatio=${params.acoustic.deltaDecayRatio}x)`
          : ''
      }.`
    : 'Visual inspection only (no acoustic tap probe attached).';

  const prompt = `You are TapCheck's autonomous Singapore BCA CONQUAS Compliance & Dispute Managed Agent.
Unit: ${params.unitLabel} (${params.propertyType})
Room/Zone: ${params.roomZone}
Observed Defect: ${params.defectTitle} — ${params.defectDescription}
${acousticSummary}

Top Multimodal Embedding-2 BCA CONQUAS Matches:
${taxonomyContext}

Update this unit's stateful rectification dossier and return STRICT JSON ONLY (no markdown):
{
  "clauseCited": "Exact BCA CONQUAS code & title from the best match",
  "toleranceRule": "Concise 1-sentence measurable pass/fail tolerance rule",
  "liability": "Exact responsible party (e.g. HDB BSC / Developer 12-Month DLP, or Landlord Wear & Tear / Deposit Protected)",
  "estCostSgd": "Formatted SGD repair / deposit protection range e.g. S$450 – S$850",
  "disputeNotice": "Crisp 2-sentence formal notice paragraph referencing measured physics/visual evidence & CONQUAS clause suitable for HDB BSC portal or landlord email",
  "recommendedAction": "Concrete technical rectification instruction for the site contractor"
}`;

  try {
    const { id, text, latencyMs } = await createInteraction({
      model: 'gemini-4-hydrogen',
      input: prompt,
      previous_interaction_id: params.previousInteractionId,
    });
    const parsed = parseJsonLoose<AgentCompliancePayload>(text);
    return {
      analysis: {
        clauseCited: parsed.clauseCited || topMatch?.clause.code || 'CONQUAS §4.1.1',
        toleranceRule: parsed.toleranceRule || topMatch?.clause.tolerance || 'Zero defect tolerance.',
        liability: parsed.liability || topMatch?.clause.liabilityDefault || 'HDB BSC / Developer DLP',
        estCostSgd:
          parsed.estCostSgd ||
          (topMatch ? `S$${topMatch.clause.estCostSgd[0]} – S$${topMatch.clause.estCostSgd[1]}` : 'S$300 – S$650'),
        disputeNotice:
          parsed.disputeNotice ||
          `Defect identified at ${params.roomZone} fails ${topMatch?.clause.code ?? 'BCA CONQUAS'} tolerance and requires full rectification prior to sign-off.`,
        recommendedAction: parsed.recommendedAction || topMatch?.clause.rectificationMethod || 'Rectify to CONQUAS standard.',
        interactionId: id,
      },
      interactionId: id,
      latencyMs,
    };
  } catch (err) {
    // Graceful fallback to direct gemini-4-carbon if Interactions chaining has transient hiccup
    const { data, latencyMs } = await generateContent('gemini-4-carbon', {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const parsed = parseJsonLoose<AgentCompliancePayload>(extractTextFromGenerateContent(data));
    return {
      analysis: {
        ...parsed,
        interactionId: `fallback-carbon-${Date.now()}`,
      },
      interactionId: `fallback-carbon-${Date.now()}`,
      latencyMs,
    };
  }
}

interface RawReverifyAudit {
  verdict: 'CONQUAS_VERIFIED_PASS' | 'REJECTED_REWORK';
  defectCleared: boolean;
  summary: string;
  findings: string[];
}

/**
 * Closed-Loop Pass 2 Contractor Re-Inspection Verifier:
 * 1. Runs Pass 2 gemini-robotics-er-2-preview on the contractor's "After" photo to extract structural anchors + remaining defects.
 * 2. Computes real Structural Anchor IoU + real sharp Outside-Mask Structural Preservation %.
 * 3. Runs gemini-4-carbon visual diff audit (Before vs After) + logs stateful state transition via /v1beta/interactions!
 * Catches BOTH wrong-room photos AND shoddy contractor touch-ups (smeared grout, putty ridge, still-crooked door)!
 */
export async function runClosedLoopReverification(params: {
  defect: DefectRecord;
  beforeBuffer: Buffer;
  afterBuffer: Buffer;
  afterImageUrl: string;
  acousticAfter?: AcousticTelemetry | null;
  previousInteractionId?: string;
}): Promise<VerificationResult> {
  const t0 = Date.now();
  const beforeAnchors = params.defect.boxes.filter((b) => b.kind === 'anchor');

  // Parallel: Pass 2 Robotics-ER spatial check + sharp Outside-Mask preservation + Gemini 4 Carbon visual diff
  const [pass2Spatial, outsideMaskPreservationPct, carbonAudit] = await Promise.all([
    detectSpatialDefectsAndAnchors({
      imageBase64: params.afterBuffer.toString('base64'),
      roomZone: params.defect.roomZone,
      acoustic: params.acousticAfter ?? null,
      userHint: `Re-inspect whether "${params.defect.title}" has been cleanly rectified without sloppy cement smears, putty ridges, crooked gaps, or leftover defects.`,
    }),
    computeOutsideMaskPreservation(params.beforeBuffer, params.afterBuffer, params.defect.boxes),
    (async () => {
      const prompt = `You are a STRICT Singapore BCA CONQUAS final sign-off auditor comparing Image 1 (BEFORE defect) and Image 2 (AFTER contractor claims fixed).
Original Defect: ${params.defect.title}
CONQUAS Rule: ${params.defect.agentAnalysis.clauseCited} — ${params.defect.agentAnalysis.toleranceRule}
${
  params.acousticAfter
    ? `Post-fix acoustic tap test: verdict=${params.acousticAfter.verdict}, peakFreq=${params.acousticAfter.peakFreqHz}Hz, T20=${params.acousticAfter.decayMs}ms.`
    : ''
}

BE RUTHLESS AND HONEST:
- If Image 2 shows a sloppy shortcut (smeared dark cement, uneven lumpy grout, raised putty ridge, visible faint crack, mismatched glossy touch-up patch, crooked cabinet gap, messy silicone smear, or residual stain), you MUST return "REJECTED_REWORK".
- If Image 2 shows a completely different room/surface, return "REJECTED_REWORK".
- ONLY return "CONQUAS_VERIFIED_PASS" if the defect is cleanly, flushly, and professionally rectified to BCA CONQUAS pass standard AND matches the same room.

Return STRICT JSON ONLY:
{
  "verdict": "CONQUAS_VERIFIED_PASS" | "REJECTED_REWORK",
  "defectCleared": true | false,
  "summary": "Crisp 1-2 sentence pass or rejection ruling citing exact visual/acoustic evidence",
  "findings": ["Bullet 1", "Bullet 2", "Bullet 3"]
}`;

      const { data } = await generateContent(
        'gemini-4-carbon',
        {
          contents: [
            {
              parts: [
                { text: 'IMAGE 1 — BEFORE (ORIGINAL DEFECT):' },
                { inlineData: { mimeType: 'image/jpeg', data: params.beforeBuffer.toString('base64') } },
                { text: 'IMAGE 2 — AFTER (CONTRACTOR RECTIFICATION CLAIM):' },
                { inlineData: { mimeType: 'image/jpeg', data: params.afterBuffer.toString('base64') } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.05,
            responseMimeType: 'application/json',
          },
        },
        45000
      );
      return parseJsonLoose<RawReverifyAudit>(extractTextFromGenerateContent(data));
    })(),
  ]);

  const afterAnchors = pass2Spatial.boxes.filter((b) => b.kind === 'anchor');
  const structuralAnchorIoU = computeStructuralAnchorIoU(beforeAnchors, afterAnchors);

  // Hard deterministic guardrails on top of Gemini 4 Carbon
  const acousticFailed = params.acousticAfter?.verdict === 'HOLLOW_CONFIRMED';
  const roomMismatch = outsideMaskPreservationPct < 42 && structuralAnchorIoU < 0.2;

  let finalVerdict: 'CONQUAS_VERIFIED_PASS' | 'REJECTED_REWORK' = carbonAudit.verdict;
  const findings = [...(carbonAudit.findings ?? [])];
  let summary = carbonAudit.summary;

  if (roomMismatch) {
    finalVerdict = 'REJECTED_REWORK';
    findings.unshift(
      `Room geometry mismatch detected (Outside-Mask Preservation ${outsideMaskPreservationPct}%, Anchor IoU ${structuralAnchorIoU}) — contractor may have submitted a different room.`
    );
    summary = 'Verification rejected: after-photo geometry does not match original inspection frame.';
  } else if (acousticFailed) {
    finalVerdict = 'REJECTED_REWORK';
    findings.unshift(
      `Post-fix acoustic tap still detects hollow void (${params.acousticAfter?.peakFreqHz}Hz, T20 ${params.acousticAfter?.decayMs}ms).`
    );
    summary = 'Visual patch failed acoustic re-test: hollow air void remains under surface.';
  }

  // Record stateful transition in Interactions API chain
  let interactionId: string | undefined;
  try {
    const stateTurn = await createInteraction({
      model: 'gemini-4-hydrogen',
      previous_interaction_id: params.previousInteractionId,
      input: `Log closed-loop re-inspection state transition for ${params.defect.code} (${params.defect.title}): verdict=${finalVerdict}, outsideMaskPreservation=${outsideMaskPreservationPct}%, anchorIoU=${structuralAnchorIoU}. Summary: ${summary}. Acknowledge in 1 short sentence.`,
    });
    interactionId = stateTurn.id;
  } catch {
    // non-fatal audit log
  }

  return {
    verdict: finalVerdict,
    structuralAnchorIoU,
    outsideMaskPreservationPct,
    defectCleared: finalVerdict === 'CONQUAS_VERIFIED_PASS' && Boolean(carbonAudit.defectCleared),
    acousticVerified: params.acousticAfter ? params.acousticAfter.verdict === 'SOLID' : undefined,
    summary,
    findings: findings.slice(0, 4),
    afterImageUrl: params.afterImageUrl,
    afterBoxes: pass2Spatial.boxes,
    interactionId,
    verifiedAt: new Date().toISOString(),
    latencyMs: Date.now() - t0,
  };
}
