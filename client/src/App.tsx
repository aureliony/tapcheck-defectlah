import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Gauge, QrCode, Upload } from 'lucide-react';
import { createBaselineFromTelemetry } from '../../shared/dsp/tapAnalyzer';
import type {
  AcousticBaseline,
  AcousticTelemetry,
  DefectRecord,
  DemoScenario,
  DemoTileHotspot,
  Dossier,
} from '../../shared/types';
import { AcousticStrip } from './components/AcousticStrip';
import { DossierRail } from './components/DossierRail';
import { QrModal } from './components/QrModal';
import { SpatialViewport } from './components/SpatialViewport';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { captureLiveMicTapProbe, runSampleTapProbe } from './lib/audioEngine';
import { GeminiLiveClient } from './lib/liveClient';
import { MobileDossierPage } from './pages/MobileDossierPage';

type StageItem = {
  label: string;
  model: string;
  status: 'pending' | 'running' | 'done';
  metric?: string;
};

const INITIAL_STAGES: StageItem[] = [
  { label: 'Pass 1 Spatial Grounding', model: 'gemini-robotics-er-2', status: 'pending' },
  { label: 'CONQUAS Vector Match', model: 'gemini-embedding-2', status: 'pending' },
  { label: 'Stateful Compliance Agent', model: 'Interactions API', status: 'pending' },
  { label: 'Contractor Audio Dispatch', model: 'gemini-3.8-flash-tts', status: 'pending' },
  { label: 'CONQUAS Pass-Spec Edit', model: 'nano-banana-2.1 + SSIM', status: 'pending' },
];

export const App: React.FC = () => {
  // Route `/dossier/:id` directly to the mobile-first SSE live dossier page
  const dossierMatch = window.location.pathname.match(/^\/dossier\/([^/]+)/);
  if (dossierMatch) {
    return <MobileDossierPage dossierId={decodeURIComponent(dossierMatch[1])} />;
  }
  return <WorkbenchApp />;
};

const WorkbenchApp: React.FC = () => {

  const [scenarios, setScenarios] = useState<DemoScenario[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('tengah-bto');
  const [mode, setMode] = useState<'scenario' | 'live_camera' | 'upload'>('scenario');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadPendingInspect, setUploadPendingInspect] = useState(false);

  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [activeDefectId, setActiveDefectId] = useState<string | null>(null);
  const [tappedResults, setTappedResults] = useState<Record<string, AcousticTelemetry>>({});
  const [acoustic, setAcoustic] = useState<AcousticTelemetry | null>(null);
  const [baseline, setBaseline] = useState<AcousticBaseline | null>(null);

  const [isInspecting, setIsInspecting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [pipelineStages, setPipelineStages] = useState<StageItem[]>(INITIAL_STAGES);
  const [isProbingMic, setIsProbingMic] = useState(false);
  const [loadingDispatchLang, setLoadingDispatchLang] = useState<string | null>(null);
  const [isReverifying, setIsReverifying] = useState(false);

  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInfo, setQrInfo] = useState<{ shareUrl: string; qrDataUrl: string }>({ shareUrl: '', qrDataUrl: '' });

  const [liveStatus, setLiveStatus] = useState<'disconnected' | 'connecting' | 'ready' | 'speaking' | 'error'>('disconnected');
  const [liveTranscript, setLiveTranscript] = useState('');
  const liveClientRef = useRef<GeminiLiveClient | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const scenario = scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];
  const activeDossierId = `sg-${activeScenarioId}`;
  const activeDefect =
    dossier?.defects.find((d) => d.id === activeDefectId) ?? dossier?.defects[0] ?? null;

  // 1. Load SG Scenarios immediately on mount (zero blank state!)
  useEffect(() => {
    fetch('/api/scenarios')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.scenarios) && d.scenarios.length) {
          setScenarios(d.scenarios);
        }
      })
      .catch(console.error);
  }, []);

  // 2. Load Dossier whenever scenario changes
  const refreshDossier = useCallback(async (dossierId: string) => {
    const resp = await fetch(`/api/dossier/${encodeURIComponent(dossierId)}`);
    const data = await resp.json();
    if (data.dossier) {
      setDossier(data.dossier);
      setActiveDefectId((prev) => {
        if (prev && data.dossier.defects.some((d: DefectRecord) => d.id === prev)) return prev;
        return data.dossier.defects[0]?.id ?? null;
      });
    }
    if (data.shareUrl && data.qrDataUrl) {
      setQrInfo({ shareUrl: data.shareUrl, qrDataUrl: data.qrDataUrl });
    }
  }, []);

  useEffect(() => {
    refreshDossier(activeDossierId);
    setTappedResults({});
    setAcoustic(null);
    setBaseline(null);
  }, [activeDossierId, refreshDossier]);

  // Manage live camera stream cleanly
  const stopCamera = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      camStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn('Camera unavailable:', err);
      alert('Camera access was blocked or unavailable — use any SG Scenario or Upload Photo instead.');
      setMode('scenario');
    }
  }, []);

  useEffect(() => {
    if (mode === 'live_camera') {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [mode, startCamera, stopCamera]);

  // 3. Streaming Multimodal Inspection Pipeline (SSE over fetch)
  const runInspection = useCallback(
    async (opts?: {
      imageBase64?: string;
      imageUrl?: string;
      acousticOverride?: AcousticTelemetry | null;
      userHint?: string;
    }) => {
      if (!scenario || isInspecting) return;
      setIsInspecting(true);
      setUploadPendingInspect(false);
      setProgressLabel('Running Pass 1 Spatial Grounding (gemini-robotics-er-2-preview)...');
      setPipelineStages([
        { label: 'Pass 1 Spatial Grounding', model: 'gemini-robotics-er-2', status: 'running' },
        { label: 'CONQUAS Vector Match', model: 'gemini-embedding-2', status: 'pending' },
        { label: 'Stateful Compliance Agent', model: 'Interactions API', status: 'pending' },
        { label: 'Contractor Audio Dispatch', model: 'gemini-3.8-flash-tts', status: 'pending' },
        { label: 'CONQUAS Pass-Spec Edit', model: 'nano-banana-2.1 + SSIM', status: 'pending' },
      ]);

      try {
        const bodyPayload = {
          dossierId: activeDossierId,
          unitLabel: scenario.unitLabel,
          propertyType: scenario.propertyType,
          roomZone: scenario.roomZone,
          imageBase64: opts?.imageBase64 ?? (mode === 'upload' ? uploadedBase64 ?? undefined : undefined),
          imageUrl:
            opts?.imageBase64 || (mode === 'upload' && uploadedBase64)
              ? undefined
              : opts?.imageUrl ?? scenario.imageUrl,
          acoustic: opts?.acousticOverride !== undefined ? opts.acousticOverride : acoustic,
          userHint: opts?.userHint ?? scenario.headline,
          autoGeneratePassSpec: true,
          autoGenerateDispatchLang: 'zh',
        };

        const resp = await fetch('/api/inspect/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bodyPayload),
        });

        if (!resp.ok || !resp.body) {
          throw new Error(`Inspection failed (${resp.status})`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const updateStage = (label: string, status: 'running' | 'done', metric?: string) => {
          setPipelineStages((prev) =>
            prev.map((s) => (s.label === label ? { ...s, status, metric: metric ?? s.metric } : s))
          );
        };

        const processChunk = (rawEvent: string) => {
          let eventName = 'message';
          let dataStr = '';
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) return;
          const payload = JSON.parse(dataStr);

          if (eventName === 'spatial_pinned') {
            updateStage('Pass 1 Spatial Grounding', 'done', `${payload.boxes.length} pins`);
            updateStage('CONQUAS Vector Match', 'running');
            setProgressLabel('Matching cropped defect in 3072-dim BCA CONQUAS vector space...');
            // Show spatial pins IMMEDIATELY on canvas!
            setDossier((prev) => {
              const tempDef: DefectRecord = {
                id: payload.defectId,
                dossierId: activeDossierId,
                code: payload.defectCode,
                title: payload.title,
                roomZone: scenario.roomZone,
                status: 'INSPECTED',
                severity: 'CRITICAL',
                imageUrl: payload.imageUrl,
                boxes: payload.boxes,
                acoustic: bodyPayload.acoustic ?? undefined,
                conquasMatches: [],
                agentAnalysis: {
                  clauseCited: 'Matching BCA CONQUAS...',
                  toleranceRule: 'Evaluating...',
                  liability: 'Evaluating...',
                  estCostSgd: 'Calculating...',
                  disputeNotice: 'Drafting formal HDB BSC / landlord notice via Interactions API...',
                  recommendedAction: 'Compiling rectification spec...',
                },
                dispatches: {},
                reverificationHistory: [],
                telemetry: payload.telemetry ?? [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              const base: Dossier = prev ?? {
                id: activeDossierId,
                unitLabel: scenario.unitLabel,
                propertyType: scenario.propertyType,
                inspectorMode: 'TapCheck',
                interactionChain: [],
                defects: [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              return { ...base, defects: [tempDef, ...base.defects.filter((d) => d.id !== tempDef.id)] };
            });
            setActiveDefectId(payload.defectId);
          } else if (eventName === 'conquas_matched') {
            const top = payload.conquasMatches?.[0];
            updateStage(
              'CONQUAS Vector Match',
              'done',
              top ? `cos ${Number(top.similarity).toFixed(3)}` : 'MATCHED'
            );
            updateStage('Stateful Compliance Agent', 'running');
            updateStage('CONQUAS Pass-Spec Edit', 'running');
            setProgressLabel('Parallel fan-out: Stateful Agent + Mandarin TTS + Nano Banana Pass-Spec...');
            setDossier((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                defects: prev.defects.map((d) =>
                  d.id === payload.defectId
                    ? { ...d, conquasMatches: payload.conquasMatches, telemetry: payload.telemetry }
                    : d
                ),
              };
            });
          } else if (eventName === 'dossier_updated') {
            updateStage('Stateful Compliance Agent', 'done', payload.defect.agentAnalysis.estCostSgd);
            updateStage('Contractor Audio Dispatch', 'running');
            setProgressLabel('Synthesizing Singapore Mandarin contractor audio + rendering Pass-Spec...');
            setDossier((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                interactionChain: payload.interactionId
                  ? [...new Set([...prev.interactionChain, payload.interactionId])]
                  : prev.interactionChain,
                defects: prev.defects.map((d) => (d.id === payload.defect.id ? payload.defect : d)),
              };
            });
          } else if (eventName === 'tts_ready') {
            updateStage('Contractor Audio Dispatch', 'done', 'RIFF WAV READY');
            setDossier((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                defects: prev.defects.map((d) =>
                  d.id === payload.defectId
                    ? {
                        ...d,
                        status: 'DISPATCHED',
                        dispatches: { ...d.dispatches, [payload.dispatch.language]: payload.dispatch },
                        telemetry: payload.telemetry,
                      }
                    : d
                ),
              };
            });
          } else if (eventName === 'pass_spec_ready') {
            updateStage(
              'CONQUAS Pass-Spec Edit',
              'done',
              `Room ${payload.outsideMaskPreservationPct}%`
            );
            setDossier((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                defects: prev.defects.map((d) =>
                  d.id === payload.defectId
                    ? {
                        ...d,
                        passSpecImageUrl: payload.passSpecImageUrl,
                        outsideMaskPreservationPct: payload.outsideMaskPreservationPct,
                        telemetry: payload.telemetry,
                      }
                    : d
                ),
              };
            });
          } else if (eventName === 'complete') {
            setDossier(payload.dossier);
            setActiveDefectId(payload.defect.id);
            setProgressLabel('');
          } else if (eventName === 'error') {
            console.error('Pipeline error:', payload.message);
            setProgressLabel(`Error: ${payload.message}`);
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            if (part.trim()) processChunk(part);
          }
        }
      } catch (err) {
        console.error(err);
        setProgressLabel(err instanceof Error ? err.message : 'Inspection error');
      } finally {
        setIsInspecting(false);
        refreshDossier(activeDossierId);
      }
    },
    [scenario, isInspecting, activeDossierId, mode, uploadedBase64, acoustic, refreshDossier]
  );

  // 4. Interactive Click-to-Tap Hotspot Handler (runs REAL FFT DSP + auto-inspects on Hollow Void!)
  const handleTapHotspot = async (hs: DemoTileHotspot) => {
    try {
      const tel = await runSampleTapProbe({
        audioUrl: hs.audioUrl,
        label: hs.label,
        baseline,
      });
      setAcoustic(tel);
      setTappedResults((prev) => ({ ...prev, [hs.id]: tel }));

      // Automatically lock solid baseline on first solid tap so hollow Δ% is immediately calibrated!
      if (tel.verdict === 'SOLID' && !baseline) {
        setBaseline(createBaselineFromTelemetry(tel));
      }

      // Notify Gemini 4 Live session if connected!
      liveClientRef.current?.sendAcousticContext(tel, scenario?.roomZone ?? 'Room');

      // If hollow cavity confirmed, automatically fire full closed-loop Gemini 4 inspection!
      if (tel.verdict === 'HOLLOW_CONFIRMED' && !isInspecting) {
        await runInspection({
          acousticOverride: tel,
          userHint: `${hs.label}: ${hs.description}`,
        });
      }
    } catch (err) {
      console.error('Tap probe failed:', err);
    }
  };

  // 5. Raw 48kHz Live Microphone Tap Probe (bypassing WebRTC noiseSuppression!)
  const handleRunMicTapProbe = async () => {
    if (isProbingMic) return;
    setIsProbingMic(true);
    try {
      const tel = await captureLiveMicTapProbe({
        durationMs: 2400,
        baseline,
        label: 'Live Coin/Rod Probe',
      });
      setAcoustic(tel);
      liveClientRef.current?.sendAcousticContext(tel, scenario?.roomZone ?? 'Live Surface');
    } catch (err) {
      alert('Microphone permission required for Live Raw Tap Probe. You can still click any tile hotspot on screen!');
      console.warn(err);
    } finally {
      setIsProbingMic(false);
    }
  };

  // 6. Toggle Gemini 4 Live Bidirectional Voice + Vision + Tool-Calling Session
  // Keep latest state & handlers in a ref so Live tool calls NEVER read stale closures!
  const liveHandlersRef = useRef<{
    mode: 'scenario' | 'live_camera' | 'upload';
    activeDefect: DefectRecord | null;
    scenario: DemoScenario | undefined;
    runInspection: typeof runInspection;
    handleCaptureCameraFrame: (hint?: string) => Promise<void>;
    handleRunMicTapProbe: () => Promise<void>;
    handleGenerateDispatch: (defectId: string, language: 'zh' | 'ms' | 'en' | 'sg') => Promise<void>;
  } | null>(null);

  const handleToggleGeminiLive = async () => {
    if (liveClientRef.current) {
      liveClientRef.current.disconnect();
      liveClientRef.current = null;
      setLiveTranscript('');
      return;
    }

    const client = new GeminiLiveClient({
      onStatusChange: (status, detail) => {
        setLiveStatus(status);
        if (detail) setLiveTranscript(detail);
      },
      onTranscript: (txt) => setLiveTranscript(txt),
      onToolCall: async (call) => {
        const h = liveHandlersRef.current;
        if (!h) return { status: 'not_ready' };

        if (call.name === 'pin_and_inspect') {
          const hint = String(call.args.focusHint ?? h.scenario?.headline ?? 'Surface defect');
          if (h.mode === 'live_camera' && videoRef.current && videoRef.current.videoWidth > 0) {
            h.handleCaptureCameraFrame(hint);
            return { status: 'started', source: 'live_camera', message: `Captured live camera frame & inspecting: ${hint}` };
          }
          h.runInspection({ userHint: hint });
          return { status: 'started', source: h.mode, message: `Pinning and inspecting: ${hint}` };
        }
        if (call.name === 'start_tap_probe') {
          h.handleRunMicTapProbe();
          return { status: 'started', message: 'Raw 48kHz tap probe listening for 2.4 seconds.' };
        }
        if (call.name === 'dispatch_contractor_voice') {
          const lang = (call.args.language as 'zh' | 'ms' | 'en' | 'sg') || 'zh';
          if (h.activeDefect) {
            h.handleGenerateDispatch(h.activeDefect.id, lang);
            return { status: 'started', language: lang, defectCode: h.activeDefect.code };
          }
          return { status: 'no_active_defect', message: 'No defect pinned yet — call pin_and_inspect first.' };
        }
        return { status: 'ok' };
      },
    });

    liveClientRef.current = client;
    try {
      await client.connect(mode === 'live_camera' ? videoRef.current : null);
    } catch (err) {
      console.error(err);
      setLiveStatus('error');
      setLiveTranscript(err instanceof Error ? err.message : 'Live connection failed');
      liveClientRef.current = null;
    }
  };

  // 7. Capture HD Frame from Live Camera
  const handleCaptureCameraFrame = async (hint?: string) => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    canvas.getContext('2d')?.drawImage(vid, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setUploadedImageUrl(dataUrl);
    setUploadedBase64(dataUrl);
    setUploadPendingInspect(false);
    setMode('upload');
    await runInspection({
      imageBase64: dataUrl,
      userHint: hint ?? 'Live camera captured architectural surface defect',
    });
  };

  // 8. Upload Photo from Laptop (clears stale scenario overlays until inspected!)
  const handleUploadFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedImageUrl(reader.result);
        setUploadedBase64(reader.result);
        setUploadPendingInspect(true);
        setMode('upload');
      }
    };
    reader.readAsDataURL(file);
  };

  // 9. Multilingual Contractor Voice Dispatch (Gemini 3.8 TTS)
  const handleGenerateDispatch = async (defectId: string, language: 'zh' | 'ms' | 'en' | 'sg') => {
    setLoadingDispatchLang(language);
    try {
      const resp = await fetch(
        `/api/dossier/${encodeURIComponent(activeDossierId)}/defects/${encodeURIComponent(defectId)}/dispatch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language }),
        }
      );
      const data = await resp.json();
      if (data.dispatch) {
        setDossier((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            defects: prev.defects.map((d) =>
              d.id === defectId
                ? { ...d, dispatches: { ...d.dispatches, [language]: data.dispatch } }
                : d
            ),
          };
        });
      }
    } finally {
      setLoadingDispatchLang(null);
    }
  };

  // 10. Closed-Loop Pass-2 Re-Inspection (Catches Shoddy Patch OR Verifies CONQUAS Pass & broadcasts live SSE!)
  const handleReverify = async (
    defectId: string,
    params: { afterImageUrl?: string; afterImageBase64?: string; simulateSolidTap?: boolean }
  ) => {
    setIsReverifying(true);
    try {
      let acousticAfter: AcousticTelemetry | null = null;
      if (params.simulateSolidTap && scenario) {
        const solidHs = scenario.hotspots.find((h) => h.expectedKind === 'solid');
        if (solidHs) {
          acousticAfter = await runSampleTapProbe({
            audioUrl: solidHs.audioUrl,
            label: 'Post-Fix Acoustic Check',
            baseline,
          });
          setAcoustic(acousticAfter);
        }
      }

      const resp = await fetch(
        `/api/dossier/${encodeURIComponent(activeDossierId)}/defects/${encodeURIComponent(defectId)}/reverify`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            afterImageUrl: params.afterImageUrl,
            afterImageBase64: params.afterImageBase64,
            acousticAfter,
          }),
        }
      );
      const data = await resp.json();
      if (data.dossier) {
        setDossier(data.dossier);
      }
    } finally {
      setIsReverifying(false);
    }
  };

  liveHandlersRef.current = {
    mode,
    activeDefect,
    scenario,
    runInspection,
    handleCaptureCameraFrame,
    handleRunMicTapProbe,
    handleGenerateDispatch,
  };

  const openQrModal = async () => {
    await refreshDossier(activeDossierId);
    setQrOpen(true);
  };

  if (!scenario) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100vh', fontFamily: 'var(--font-mono)' }}>
        Booting TapCheck Instrument...
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Top Precision Instrument Bar */}
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">TC</div>
          <div className="brand-title">
            <h1>TapCheck</h1>
            <span className="brand-sub">DefectLah · Gemini 4</span>
          </div>
        </div>

        <nav className="case-switcher" aria-label="Inspection Scenarios and Capture Modes">
          {scenarios.map((sc) => (
            <button
              key={sc.id}
              id={`tab-${sc.id}`}
              type="button"
              className={`case-tab ${mode === 'scenario' && activeScenarioId === sc.id ? 'active' : ''}`}
              onClick={() => {
                setMode('scenario');
                setActiveScenarioId(sc.id);
              }}
            >
              {sc.shortLabel}
            </button>
          ))}
          <button
            id="tab-live-cam"
            type="button"
            className={`case-tab ${mode === 'live_camera' ? 'live-active' : ''}`}
            onClick={() => setMode(mode === 'live_camera' ? 'scenario' : 'live_camera')}
          >
            <Camera size={12} /> Live Cam
          </button>
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadFile(f);
            }}
          />
          <button
            id="tab-upload-photo"
            type="button"
            className={`case-tab ${mode === 'upload' ? 'active' : ''}`}
            onClick={() => uploadInputRef.current?.click()}
          >
            <Upload size={12} /> Upload
          </button>
        </nav>

        <div className="topbar-actions">
          <button
            id="btn-telemetry-drawer"
            type="button"
            className="telemetry-pill"
            onClick={() => setTelemetryOpen(true)}
          >
            <span className="led-dot" />
            {activeDefect ? `Verified · ${activeDefect.telemetry.length} Gates` : '6 Gemini 4 Models'}
            <Gauge size={12} />
          </button>

          <button id="btn-publish-qr" type="button" className="btn-primary" onClick={openQrModal}>
            <QrCode size={13} />
            Publish /dossier QR
          </button>
        </div>
      </header>

      {/* Main Spatial Canvas + Structured Dossier Rail */}
      <main className="workbench-grid">
        <div className="viewport-column">
          <SpatialViewport
            scenario={scenario}
            mode={mode}
            uploadedImageUrl={uploadedImageUrl}
            activeDefect={mode === 'upload' && uploadPendingInspect ? null : activeDefect}
            tappedResults={tappedResults}
            isInspecting={isInspecting}
            progressLabel={progressLabel}
            liveStatus={liveStatus}
            liveTranscript={liveTranscript}
            videoRef={videoRef}
            onTapHotspot={handleTapHotspot}
            onCaptureCameraFrame={() => handleCaptureCameraFrame()}
            onUploadFile={handleUploadFile}
          />

          <AcousticStrip
            telemetry={acoustic}
            baseline={baseline}
            isProbingMic={isProbingMic}
            liveStatus={liveStatus}
            isInspecting={isInspecting}
            onCalibrateBaseline={() => {
              if (acoustic) setBaseline(createBaselineFromTelemetry(acoustic));
            }}
            onRunMicTapProbe={handleRunMicTapProbe}
            onToggleGeminiLive={handleToggleGeminiLive}
            onTriggerInspect={() => runInspection()}
          />
        </div>

        <DossierRail
          scenario={scenario}
          defects={dossier?.defects ?? []}
          activeDefect={activeDefect}
          isInspecting={isInspecting}
          pipelineStages={pipelineStages}
          onSelectDefect={setActiveDefectId}
          onQuickInspectScenario={() => runInspection()}
          onGenerateDispatch={handleGenerateDispatch}
          onReverify={handleReverify}
          loadingDispatchLang={loadingDispatchLang}
          isReverifying={isReverifying}
        />
      </main>

      <TelemetryDrawer
        open={telemetryOpen}
        onClose={() => setTelemetryOpen(false)}
        dossier={dossier}
        activeDefect={activeDefect}
        acoustic={acoustic}
        baseline={baseline}
      />

      <QrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        unitLabel={scenario.unitLabel}
        shareUrl={qrInfo.shareUrl}
        qrDataUrl={qrInfo.qrDataUrl}
        defectCount={dossier?.defects.length ?? 0}
      />
    </div>
  );
};
