import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import QRCode from 'qrcode';
import { v4 as uuid } from 'uuid';
import type { AcousticTelemetry, DefectRecord, TelemetryEvent } from '../shared/types.js';
import { DEMO_SCENARIOS, dossierStore } from './data/store.js';
import {
  runClosedLoopReverification,
  runConquasComplianceAgent,
} from './gemini/agent.js';
import { CONQUAS_TAXONOMY, ensureConquasIndex, matchConquasMultimodal } from './gemini/conquas.js';
import { attachGeminiLiveProxy } from './gemini/liveProxy.js';
import { generateConquasPassSpec } from './gemini/passSpec.js';
import { cropDefectRegion, detectSpatialDefectsAndAnchors } from './gemini/robotics.js';
import { generateContractorDispatch } from './gemini/tts.js';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const GENERATED_DIR = path.resolve(PUBLIC_DIR, 'assets/generated');
const DIST_CLIENT_DIR = path.resolve(process.cwd(), 'dist/client');
fs.mkdirSync(GENERATED_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Static assets (sample inspection photos, WAV tap clips, generated pass-spec & TTS files)
app.use('/assets', express.static(path.join(PUBLIC_DIR, 'assets')));

/**
 * Helper: load image buffer from either a local `/assets/...` URL or a data/base64 string.
 */
function resolveImageInput(params: { imageBase64?: string; imageUrl?: string }): {
  buffer: Buffer;
  publicUrl: string;
} {
  if (params.imageBase64) {
    const clean = params.imageBase64.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(clean, 'base64');
    const filename = `capture-${uuid().slice(0, 8)}.jpg`;
    fs.writeFileSync(path.join(GENERATED_DIR, filename), buffer);
    return { buffer, publicUrl: `/assets/generated/${filename}` };
  }
  if (params.imageUrl && params.imageUrl.startsWith('/assets/')) {
    const safeRel = params.imageUrl.replace(/^\/+/, '');
    const absPath = path.resolve(PUBLIC_DIR, safeRel);
    if (!absPath.startsWith(PUBLIC_DIR) || !fs.existsSync(absPath)) {
      throw new Error(`Image asset not found: ${params.imageUrl}`);
    }
    return { buffer: fs.readFileSync(absPath), publicUrl: params.imageUrl };
  }
  throw new Error('Either imageBase64 or valid /assets/ imageUrl is required');
}

// ---------------------------------------------------------------------------
// API Routes
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'TapCheck (DefectLah)',
    models: [
      'gemini-4-live',
      'gemini-robotics-er-2-preview',
      'gemini-embedding-2',
      'gemini-4-hydrogen (Interactions API)',
      'gemini-4-carbon',
      'gemini-nano-banana-2.1',
      'gemini-3.8-flash-tts',
    ],
    conquasClausesLoaded: CONQUAS_TAXONOMY.length,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/scenarios', (_req, res) => {
  res.json({ scenarios: DEMO_SCENARIOS, conquasCount: CONQUAS_TAXONOMY.length });
});

app.get('/api/dossier/:id', async (req, res) => {
  const dossier = dossierStore.getOrCreate(req.params.id);
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  const shareUrl = `${proto}://${host}/dossier/${encodeURIComponent(dossier.id)}`;
  const qrDataUrl = await QRCode.toDataURL(shareUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#141619', light: '#FFFFFF' },
  });
  res.json({ dossier, shareUrl, qrDataUrl });
});

// Live SSE stream for mobile phones scanning `/dossier/:id` QR code!
app.get('/api/dossier/:id/events', (req, res) => {
  const dossierId = req.params.id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const dossier = dossierStore.getOrCreate(dossierId);
  res.write(`event: dossier_sync\ndata: ${JSON.stringify(dossier)}\n\n`);

  const unsubscribe = dossierStore.subscribe(dossierId, res);
  const keepalive = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(keepalive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepalive);
    unsubscribe();
  });
});

/**
 * Progressive Streaming Multimodal Inspection Pipeline (SSE over POST response!)
 * Streams verified stage events as each Gemini modality lands:
 *   1. `spatial_pinned`       (~1.7s — gemini-robotics-er-2-preview)
 *   2. `conquas_matched`      (~0.9s — sharp crop + gemini-embedding-2)
 *   3. `dossier_updated`      (~3.5s — Interactions API stateful CONQUAS Agent)
 *   4. `tts_ready`            (~3.0s — gemini-3.8-flash-tts Mandarin Contractor Dispatch, in parallel!)
 *   5. `pass_spec_ready`      (~16-19s — gemini-nano-banana-2.1 + sharp Outside-Mask Preservation, in parallel!)
 *   6. `complete`             (Final consolidated DefectRecord)
 */
app.post('/api/inspect/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const {
      dossierId = 'sg-tengah-bto',
      unitLabel = 'Blk 128A Tengah Garden #08-42',
      propertyType = 'HDB BTO Key Collection',
      roomZone = 'Living Room Floor',
      imageBase64,
      imageUrl,
      acoustic,
      userHint,
      autoGeneratePassSpec = true,
      autoGenerateDispatchLang = 'zh',
    } = req.body as {
      dossierId?: string;
      unitLabel?: string;
      propertyType?: 'HDB BTO Key Collection' | 'Condo TOP' | 'Rental Handover';
      roomZone?: string;
      imageBase64?: string;
      imageUrl?: string;
      acoustic?: AcousticTelemetry | null;
      userHint?: string;
      autoGeneratePassSpec?: boolean;
      autoGenerateDispatchLang?: 'zh' | 'ms' | 'en' | 'sg';
    };

    const dossier = dossierStore.getOrCreate(dossierId, { unitLabel, propertyType });
    const { buffer: imgBuffer, publicUrl } = resolveImageInput({ imageBase64, imageUrl });
    const telemetry: TelemetryEvent[] = [];

    if (acoustic) {
      telemetry.push({
        stage: 'Impact-Echo FFT DSP',
        model: 'WebAudio 2048-Hann FFT',
        latencyMs: 18,
        status: 'ok',
        metric: `${acoustic.verdict} · ${acoustic.peakFreqHz}Hz · T20 ${acoustic.decayMs}ms`,
      });
    }

    sendEvent('stage_progress', { stage: 'Pass 1 Spatial Grounding', model: 'gemini-robotics-er-2-preview' });

    // STAGE 1: Pass 1 Spatial Grounding (~1.7s)
    const spatial = await detectSpatialDefectsAndAnchors({
      imageBase64: imgBuffer.toString('base64'),
      roomZone,
      acoustic,
      userHint,
    });
    const defectCount = spatial.boxes.filter((b) => b.kind === 'defect').length;
    const anchorCount = spatial.boxes.filter((b) => b.kind === 'anchor').length;
    telemetry.push({
      stage: 'Pass 1 Spatial Grounding',
      model: 'gemini-robotics-er-2-preview',
      latencyMs: spatial.latencyMs,
      status: 'ok',
      metric: `${defectCount} defect pins · ${anchorCount} structural anchors`,
    });

    const defectId = `def-${uuid().slice(0, 8)}`;
    const defectCode = `#${String(dossier.defects.length + 1).padStart(2, '0')}`;
    const primaryDefectBox = spatial.boxes.find((b) => b.kind === 'defect');
    const now = new Date().toISOString();

    const defect: DefectRecord = {
      id: defectId,
      dossierId: dossier.id,
      code: defectCode,
      title: spatial.defectTitle,
      roomZone,
      status: 'INSPECTED',
      severity:
        acoustic?.verdict === 'HOLLOW_CONFIRMED'
          ? 'CRITICAL'
          : primaryDefectBox?.severity ?? 'MAJOR',
      imageUrl: publicUrl,
      boxes: spatial.boxes,
      acoustic: acoustic ?? undefined,
      conquasMatches: [],
      agentAnalysis: {
        clauseCited: 'Matching BCA CONQUAS taxonomy...',
        toleranceRule: 'Evaluating...',
        liability: 'Evaluating...',
        estCostSgd: 'Calculating...',
        disputeNotice: 'Drafting formal notice...',
        recommendedAction: 'Preparing contractor spec...',
      },
      dispatches: {},
      reverificationHistory: [],
      telemetry: [...telemetry],
      createdAt: now,
      updatedAt: now,
    };

    sendEvent('spatial_pinned', {
      defectId,
      defectCode,
      title: defect.title,
      description: spatial.defectDescription,
      boxes: spatial.boxes,
      imageUrl: publicUrl,
      telemetry: defect.telemetry,
    });

    // STAGE 2: Crop Primary Defect Box -> Multimodal gemini-embedding-2 Retrieval (~0.96s)
    sendEvent('stage_progress', { stage: 'CONQUAS Vector Retrieval', model: 'gemini-embedding-2' });
    const croppedB64 = await cropDefectRegion(imgBuffer, primaryDefectBox);
    const acousticText = acoustic
      ? `Acoustic impact-echo verdict: ${acoustic.verdict} (${acoustic.peakFreqHz}Hz, T20 ${acoustic.decayMs}ms, hollowness=${acoustic.hollownessIndex})`
      : undefined;

    const embResult = await matchConquasMultimodal({
      croppedDefectJpegBase64: croppedB64,
      defectSummary: `${spatial.defectTitle}. ${spatial.defectDescription} (${roomZone})`,
      acousticNote: acousticText,
      topK: 3,
    });

    defect.conquasMatches = embResult.matches;
    const topClause = embResult.matches[0];
    telemetry.push({
      stage: 'Multimodal CONQUAS Retrieval',
      model: 'gemini-embedding-2 (3072-dim)',
      latencyMs: embResult.latencyMs,
      status: 'ok',
      metric: `Top-1 ${topClause?.clause.code.split('—')[0].trim()} (cos=${topClause?.similarity})`,
    });
    defect.telemetry = [...telemetry];

    sendEvent('conquas_matched', {
      defectId,
      conquasMatches: embResult.matches,
      telemetry: defect.telemetry,
    });

    // STAGE 3: Parallel Fan-Out — Stateful Interactions Agent + Nano Banana Pass Spec!
    // (Agent completes in ~3.5s, TTS immediately follows in ~3s, while Nano Banana finishes in ~16-18s!)
    sendEvent('stage_progress', {
      stage: 'Parallel Managed Agent + Pass-Spec Render',
      model: 'Interactions API + gemini-nano-banana-2.1',
    });

    const prevInteractionId = dossier.interactionChain[dossier.interactionChain.length - 1];

    const agentAndTtsPromise = (async () => {
      const agentRes = await runConquasComplianceAgent({
        unitLabel: dossier.unitLabel,
        propertyType: dossier.propertyType,
        roomZone,
        defectTitle: defect.title,
        defectDescription: spatial.defectDescription,
        conquasMatches: defect.conquasMatches,
        acoustic,
        previousInteractionId: prevInteractionId,
      });

      defect.agentAnalysis = agentRes.analysis;
      telemetry.push({
        stage: 'Stateful CONQUAS Agent',
        model: 'Interactions API (gemini-4-hydrogen)',
        latencyMs: agentRes.latencyMs,
        status: 'ok',
        metric: `Chain ${agentRes.interactionId.slice(0, 14)}… · ${agentRes.analysis.estCostSgd}`,
      });
      defect.telemetry = [...telemetry];
      defect.updatedAt = new Date().toISOString();
      dossierStore.upsertDefect(dossier.id, defect, agentRes.interactionId);

      sendEvent('dossier_updated', {
        defect,
        interactionId: agentRes.interactionId,
      });

      // Immediately synthesize default Mandarin Contractor Dispatch while Nano Banana finishes!
      try {
        const dispatch = await generateContractorDispatch({
          defect,
          unitLabel: dossier.unitLabel,
          language: autoGenerateDispatchLang,
        });
        defect.dispatches[autoGenerateDispatchLang] = dispatch;
        defect.status = 'DISPATCHED';
        telemetry.push({
          stage: `Contractor Audio (${dispatch.languageLabel})`,
          model: 'gemini-3.8-flash-tts',
          latencyMs: dispatch.generatedMs,
          status: 'ok',
          metric: `RIFF WAV · ${dispatch.scriptNative.length} chars`,
        });
        defect.telemetry = [...telemetry];
        defect.updatedAt = new Date().toISOString();
        dossierStore.upsertDefect(dossier.id, defect);
        sendEvent('tts_ready', { defectId, dispatch, telemetry: defect.telemetry });
      } catch (ttsErr) {
        telemetry.push({
          stage: 'Contractor Audio Dispatch',
          model: 'gemini-3.8-flash-tts',
          latencyMs: 0,
          status: 'warn',
          metric: `Skipped: ${String(ttsErr).slice(0, 60)}`,
        });
      }
    })();

    const passSpecPromise = autoGeneratePassSpec
      ? (async () => {
          try {
            const spec = await generateConquasPassSpec({
              beforeBuffer: imgBuffer,
              defectTitle: defect.title,
              rectificationMethod:
                topClause?.clause.rectificationMethod ??
                'Rectify surface cleanly and flush to BCA CONQUAS standard.',
              boxes: defect.boxes,
            });
            defect.passSpecImageUrl = spec.passSpecImageUrl;
            defect.outsideMaskPreservationPct = spec.outsideMaskPreservationPct;
            telemetry.push({
              stage: 'CONQUAS Pass-Spec Edit + Geometry Check',
              model: 'gemini-nano-banana-2.1 + sharp SSIM',
              latencyMs: spec.latencyMs,
              status: spec.outsideMaskPreservationPct >= 75 ? 'ok' : 'warn',
              metric: `Room Preserved ${spec.outsideMaskPreservationPct}%`,
            });
            defect.telemetry = [...telemetry];
            defect.updatedAt = new Date().toISOString();
            dossierStore.upsertDefect(dossier.id, defect);
            sendEvent('pass_spec_ready', {
              defectId,
              passSpecImageUrl: spec.passSpecImageUrl,
              outsideMaskPreservationPct: spec.outsideMaskPreservationPct,
              telemetry: defect.telemetry,
            });
          } catch (specErr) {
            telemetry.push({
              stage: 'CONQUAS Pass-Spec Edit',
              model: 'gemini-nano-banana-2.1',
              latencyMs: 0,
              status: 'warn',
              metric: `Unavailable: ${String(specErr).slice(0, 60)}`,
            });
          }
        })()
      : Promise.resolve();

    await Promise.allSettled([agentAndTtsPromise, passSpecPromise]);
    const finalDossier = dossierStore.upsertDefect(dossier.id, defect);
    sendEvent('complete', { defect, dossier: finalDossier });
    res.end();
  } catch (err) {
    sendEvent('error', { message: err instanceof Error ? err.message : String(err) });
    res.end();
  }
});

// On-demand Multilingual Contractor Dispatch (zh / ms / en / sg)
app.post('/api/dossier/:dossierId/defects/:defectId/dispatch', async (req, res) => {
  try {
    const { dossierId, defectId } = req.params;
    const { language = 'zh' } = req.body as { language?: 'zh' | 'ms' | 'en' | 'sg' };
    const dossier = dossierStore.get(dossierId);
    const defect = dossier?.defects.find((d) => d.id === defectId);
    if (!dossier || !defect) {
      res.status(404).json({ error: 'Defect not found in dossier' });
      return;
    }

    if (defect.dispatches[language]) {
      res.json({ dispatch: defect.dispatches[language], cached: true });
      return;
    }

    const dispatch = await generateContractorDispatch({
      defect,
      unitLabel: dossier.unitLabel,
      language,
    });
    defect.dispatches[language] = dispatch;
    if (defect.status === 'INSPECTED') defect.status = 'DISPATCHED';
    defect.telemetry.push({
      stage: `Contractor Audio (${dispatch.languageLabel})`,
      model: 'gemini-3.8-flash-tts',
      latencyMs: dispatch.generatedMs,
      status: 'ok',
      metric: `RIFF WAV · ${dispatch.scriptNative.length} chars`,
    });
    defect.updatedAt = new Date().toISOString();
    dossierStore.upsertDefect(dossierId, defect);

    res.json({ dispatch, cached: false });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Closed-Loop Pass 2 Re-Inspection Verification (Catches shoddy contractor patches OR verifies true CONQUAS pass!)
app.post('/api/dossier/:dossierId/defects/:defectId/reverify', async (req, res) => {
  try {
    const { dossierId, defectId } = req.params;
    const { afterImageBase64, afterImageUrl, acousticAfter } = req.body as {
      afterImageBase64?: string;
      afterImageUrl?: string;
      acousticAfter?: AcousticTelemetry | null;
    };

    const dossier = dossierStore.get(dossierId);
    const defect = dossier?.defects.find((d) => d.id === defectId);
    if (!dossier || !defect) {
      res.status(404).json({ error: 'Defect not found in dossier' });
      return;
    }

    const beforeImg = resolveImageInput({ imageUrl: defect.imageUrl });
    const afterImg = resolveImageInput({ imageBase64: afterImageBase64, imageUrl: afterImageUrl });
    const prevInteractionId = dossier.interactionChain[dossier.interactionChain.length - 1];

    const result = await runClosedLoopReverification({
      defect,
      beforeBuffer: beforeImg.buffer,
      afterBuffer: afterImg.buffer,
      afterImageUrl: afterImg.publicUrl,
      acousticAfter,
      previousInteractionId: prevInteractionId,
    });

    defect.reverificationHistory.unshift(result);
    defect.status =
      result.verdict === 'CONQUAS_VERIFIED_PASS' ? 'VERIFIED_CLOSED' : 'REWORK_REJECTED';
    defect.telemetry.push({
      stage: 'Pass 2 Closed-Loop Re-Inspection',
      model: 'Robotics-ER 2 + gemini-4-carbon',
      latencyMs: result.latencyMs,
      status: result.verdict === 'CONQUAS_VERIFIED_PASS' ? 'ok' : 'warn',
      metric: `${result.verdict} · Anchor IoU ${result.structuralAnchorIoU} · Room ${result.outsideMaskPreservationPct}%`,
    });
    defect.updatedAt = new Date().toISOString();

    // Broadcasts LIVE SSE update to all 335 phones viewing `/dossier/:dossierId`!
    const updatedDossier = dossierStore.upsertDefect(dossierId, defect, result.interactionId);
    res.json({ verification: result, defect, dossier: updatedDossier });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Serve compiled Vite SPA in production (Cloud Run)
if (fs.existsSync(DIST_CLIENT_DIR)) {
  app.use(express.static(DIST_CLIENT_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws/') || req.path.startsWith('/assets/')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_CLIENT_DIR, 'index.html'));
  });
}

const server = http.createServer(app);
attachGeminiLiveProxy(server);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n[TapCheck // DefectLah] Server listening on http://localhost:${PORT}`);
  // Warm CONQUAS 3072-dim multimodal index in background so first inspection is instant
  ensureConquasIndex()
    .then((idx) => console.log(`[CONQUAS Index] Ready (${idx.size} clauses × 3072-dim gemini-embedding-2)`))
    .catch((err) => console.warn('[CONQUAS Index] Warmup deferred:', err.message));
});
