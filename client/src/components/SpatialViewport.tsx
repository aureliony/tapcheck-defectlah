import React, { useEffect, useRef, useState } from 'react';
import { Camera, Columns2, Eye, MoveHorizontal, Radio, Upload } from 'lucide-react';
import type {
  AcousticTelemetry,
  DefectRecord,
  DemoScenario,
  DemoTileHotspot,
  SpatialBox,
} from '../../../shared/types';

interface SpatialViewportProps {
  scenario: DemoScenario;
  mode: 'scenario' | 'live_camera' | 'upload';
  uploadedImageUrl: string | null;
  activeDefect: DefectRecord | null;
  tappedResults: Record<string, AcousticTelemetry>;
  isInspecting: boolean;
  progressLabel: string;
  liveStatus: 'disconnected' | 'connecting' | 'ready' | 'speaking' | 'error';
  liveTranscript: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onTapHotspot: (hotspot: DemoTileHotspot) => void;
  onCaptureCameraFrame: () => void;
  onUploadFile: (file: File) => void;
}

export const SpatialViewport: React.FC<SpatialViewportProps> = ({
  scenario,
  mode,
  uploadedImageUrl,
  activeDefect,
  tappedResults,
  isInspecting,
  progressLabel,
  liveStatus,
  liveTranscript,
  videoRef,
  onTapHotspot,
  onCaptureCameraFrame,
  onUploadFile,
}) => {
  const [wipeEnabled, setWipeEnabled] = useState(true);
  const [wipePct, setWipePct] = useState(54);
  const [showAnchors, setShowAnchors] = useState(true);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-open Before/After wipe slider cleanly at 36% (just left of defect center) so BOTH
  // Reality (left) and sparkling CONQUAS Pass Spec (right) are immediately clear with zero overlap!
  const hasPassSpec = Boolean(activeDefect?.passSpecImageUrl && mode !== 'live_camera');
  useEffect(() => {
    if (activeDefect?.passSpecImageUrl) {
      setWipeEnabled(true);
      setWipePct(36);
    }
  }, [activeDefect?.passSpecImageUrl]);

  const updateWipeFromClientX = (clientX: number) => {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setWipePct(Math.max(4, Math.min(96, pct)));
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      updateWipeFromClientX(e.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const displayImageUrl =
    mode === 'upload' && uploadedImageUrl
      ? uploadedImageUrl
      : activeDefect?.imageUrl ?? scenario.imageUrl;

  const boxes: SpatialBox[] = activeDefect?.boxes ?? [];

  return (
    <>
      <div className="viewport-header">
        <div className="unit-meta">
          <div className="unit-meta-top">
            <span className="unit-badge">
              {mode === 'live_camera'
                ? 'LIVE OPTICAL + AUDIO'
                : mode === 'upload'
                  ? 'CUSTOM PHOTO UPLOAD'
                  : scenario.propertyType}
            </span>
            <span className="unit-title">
              {mode === 'live_camera'
                ? 'Live Camera Workbench — Point at Tile, Wall, or Hinge'
                : mode === 'upload'
                  ? 'Uploaded Site Inspection Frame'
                  : `${scenario.unitLabel} · ${scenario.roomZone}`}
            </span>
          </div>
          <span className="unit-hint">
            {mode === 'live_camera'
              ? 'Hold phone/laptop toward surface, tap with coin using Raw Tap Probe or speak hands-free with Gemini 4 Live.'
              : scenario.hint}
          </span>
        </div>

        <div className="viewport-mode-controls">
          {boxes.some((b) => b.kind === 'anchor') && (
            <button
              type="button"
              className="btn-outline"
              onClick={() => setShowAnchors((v) => !v)}
              title="Toggle Robotics-ER structural anchors used for Pass-2 IoU verification"
            >
              <Eye size={13} />
              {showAnchors ? 'Hide Anchors' : 'Show Anchors'}
            </button>
          )}

          {hasPassSpec && (
            <button
              id="btn-toggle-wipe"
              type="button"
              className={wipeEnabled ? 'btn-tape' : 'btn-outline'}
              onClick={() => setWipeEnabled((v) => !v)}
            >
              <Columns2 size={13} />
              {wipeEnabled ? 'CONQUAS Spec Wipe ON' : 'Compare Pass Spec'}
            </button>
          )}

          {mode === 'upload' && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadFile(file);
                }}
              />
              <button
                type="button"
                className="btn-outline"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={13} />
                Choose Photo
              </button>
            </>
          )}

          {mode === 'live_camera' && (
            <button
              id="btn-capture-live-frame"
              type="button"
              className="btn-tape"
              onClick={onCaptureCameraFrame}
              disabled={isInspecting}
            >
              <Camera size={13} />
              Capture &amp; Pin Frame
            </button>
          )}
        </div>
      </div>

      <div className="spatial-stage">
        {mode === 'live_camera' ? (
          <div className="spatial-frame-box" style={{ width: '100%', height: '100%' }}>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
        ) : (
          <div
            ref={frameRef}
            className="spatial-frame-box"
            onClick={(e) => {
              if (hasPassSpec && wipeEnabled) {
                // Allow clicking anywhere on wipe view to snap divider
                const target = e.target as HTMLElement;
                if (!target.closest('.tap-hotspot')) {
                  updateWipeFromClientX(e.clientX);
                }
              }
            }}
          >
            <img
              src={displayImageUrl}
              alt={scenario.headline}
              className="spatial-img"
              style={{ maxHeight: 'calc(100vh - 252px)' }}
            />

            {/* In-Place Nano Banana 2.1 CONQUAS Pass-Spec Wipe Layer */}
            {hasPassSpec && wipeEnabled && activeDefect?.passSpecImageUrl && (
              <>
                <div
                  className="wipe-after-clip"
                  style={{ clipPath: `inset(0 0 0 ${wipePct}%)` }}
                >
                  <img
                    src={activeDefect.passSpecImageUrl}
                    alt="BCA CONQUAS Pass Spec Target"
                    className="spatial-img"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>

                <span className="wipe-corner-tag left">REALITY · DEFECT</span>
                <span className="wipe-corner-tag right">
                  CONQUAS PASS SPEC · ROOM PRESERVED{' '}
                  {activeDefect.outsideMaskPreservationPct
                    ? `${activeDefect.outsideMaskPreservationPct}%`
                    : 'VERIFIED'}
                </span>

                <div
                  className="wipe-divider"
                  style={{ left: `${wipePct}%` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    draggingRef.current = true;
                  }}
                >
                  <div className="wipe-handle" aria-label="Drag Before/After CONQUAS Pass Spec slider">
                    <MoveHorizontal size={16} />
                  </div>
                </div>
              </>
            )}

            {/* Normalized 0..1000 Y-First Robotics-ER 2 Overlay Layer */}
            <div className="spatial-overlay-layer">
              {boxes.map((box, idx) => {
                if (box.kind === 'anchor' && !showAnchors) return null;
                const top = `${box.ymin / 10}%`;
                const left = `${box.xmin / 10}%`;
                const height = `${Math.max(2, (box.ymax - box.ymin) / 10)}%`;
                const width = `${Math.max(2, (box.xmax - box.xmin) / 10)}%`;
                // Place second defect label along bottom edge so adjacent labels never collide
                const labelBottom = box.kind === 'defect' && idx > 0;

                return (
                  <div
                    key={box.id}
                    className={`er-box ${box.kind}`}
                    style={{ top, left, width, height }}
                  >
                    <span
                      className="er-tape-label"
                      style={labelBottom ? { top: 'auto', bottom: -24, left: 'auto', right: -2 } : undefined}
                    >
                      {box.kind === 'defect'
                        ? `${activeDefect?.code ?? '#01'} ${box.label}`
                        : `ANCHOR · ${box.label}`}
                    </span>
                  </div>
                );
              })}

              {/* Interactive Click-to-Tap Hotspots (hidden cleanly while Pass-Spec Wipe Slider is ON) */}
              {mode === 'scenario' &&
                !(hasPassSpec && wipeEnabled) &&
                scenario.hotspots.map((hs) => {
                  const res = tappedResults[hs.id];
                  const stateClass = res
                    ? res.verdict === 'HOLLOW_CONFIRMED'
                      ? 'tapped-hollow'
                      : 'tapped-solid'
                    : '';
                  return (
                    <button
                      key={hs.id}
                      id={`hotspot-${hs.id}`}
                      type="button"
                      className={`tap-hotspot ${stateClass}`}
                      style={{ left: `${hs.xPct}%`, top: `${hs.yPct}%` }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onTapHotspot(hs);
                      }}
                      title={hs.description}
                    >
                      <span className="tap-ring">
                        <span className="tap-dot" />
                      </span>
                      <span className="tap-tag">
                        {res
                          ? `${hs.label.split(' ')[0]} ${hs.label.split(' ')[1] ?? ''} · ${
                              res.verdict === 'HOLLOW_CONFIRMED'
                                ? `HOLLOW ${res.peakFreqHz}Hz`
                                : `SOLID ${res.peakFreqHz}Hz`
                            }`
                          : `Tap ${hs.label}`}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* Bottom Floating Telemetry / Live Audio Bar */}
        <div className="stage-floating-banner">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {isInspecting && (
              <span className="stage-pill processing">
                <span className="led-dot amber" />
                {progressLabel || 'Running Gemini 4 Multimodal Pipeline...'}
              </span>
            )}
            {(liveStatus === 'ready' || liveStatus === 'speaking') && (
              <span className={`stage-pill ${liveStatus === 'speaking' ? 'live-speaking' : ''}`}>
                <Radio size={12} />
                {liveTranscript ? liveTranscript.slice(0, 90) : 'Gemini 4 Live · Listening (Barge-in ready)'}
              </span>
            )}
          </div>

          {activeDefect && (
            <span className="stage-pill">
              {activeDefect.status === 'VERIFIED_CLOSED' ? (
                <>
                  <span className="led-dot" /> CONQUAS VERIFIED PASS
                </>
              ) : activeDefect.status === 'REWORK_REJECTED' ? (
                <>
                  <span className="led-dot red" /> REWORK REJECTED · DISPUTE ACTIVE
                </>
              ) : (
                <>
                  <span className="led-dot amber" /> {activeDefect.boxes.filter((b) => b.kind === 'defect').length} PINS ·{' '}
                  {activeDefect.boxes.filter((b) => b.kind === 'anchor').length} ANCHORS
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </>
  );
};
