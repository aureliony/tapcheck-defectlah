import React, { useEffect, useRef, useState } from 'react';
import { Camera, Columns2, MoveHorizontal, Radio, Upload } from 'lucide-react';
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
  const [wipePct, setWipePct] = useState(34);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasPassSpec = Boolean(activeDefect?.passSpecImageUrl && mode !== 'live_camera');
  useEffect(() => {
    if (activeDefect?.passSpecImageUrl) {
      setWipeEnabled(true);
      setWipePct(34);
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
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const displayImageUrl =
    mode === 'upload' && uploadedImageUrl
      ? uploadedImageUrl
      : activeDefect?.imageUrl ?? scenario.imageUrl;

  // Show only user-facing defect pins (technical room anchors stay inside Telemetry)
  const defectBoxes: SpatialBox[] = (activeDefect?.boxes ?? []).filter((b) => b.kind === 'defect');

  return (
    <>
      <div className="viewport-header">
        <div className="unit-meta">
          <span className="unit-title">
            {mode === 'live_camera'
              ? 'Live Camera'
              : mode === 'upload'
                ? 'Uploaded Photo'
                : scenario.unitLabel}
          </span>
          <span className="unit-hint">
            {mode === 'live_camera'
              ? 'Point at a tile or wall, then tap Capture.'
              : mode === 'upload'
                ? 'Tap Scan Defect below to check this photo.'
                : hasPassSpec && wipeEnabled
                  ? 'Drag the slider to compare Before vs. Fixed.'
                  : 'Tap any dot on the photo to test the sound.'}
          </span>
        </div>

        <div className="viewport-mode-controls">
          {hasPassSpec && (
            <button
              id="btn-toggle-wipe"
              type="button"
              className={wipeEnabled ? 'btn-tonal btn-sm' : 'btn-outline btn-sm'}
              onClick={() => setWipeEnabled((v) => !v)}
            >
              <Columns2 size={14} />
              {wipeEnabled ? 'Before / After' : 'Show Fix Preview'}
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
                className="btn-outline btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                Change Photo
              </button>
            </>
          )}

          {mode === 'live_camera' && (
            <button
              id="btn-capture-live-frame"
              type="button"
              className="btn-tape btn-sm"
              onClick={onCaptureCameraFrame}
              disabled={isInspecting}
            >
              <Camera size={14} />
              Capture
            </button>
          )}
        </div>
      </div>

      <div className={`spatial-stage ${mode === 'live_camera' ? 'is-live-camera' : ''}`}>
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
            />

            {/* Before / After Fix Preview Wipe */}
            {hasPassSpec && wipeEnabled && activeDefect?.passSpecImageUrl && (
              <>
                <div
                  className="wipe-after-clip"
                  style={{ clipPath: `inset(0 0 0 ${wipePct}%)` }}
                >
                  <img
                    src={activeDefect.passSpecImageUrl}
                    alt="Properly fixed target preview"
                    className="spatial-img"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                </div>

                <span className="wipe-corner-tag left">Before</span>
                <span className="wipe-corner-tag right">Fixed</span>

                <div
                  className="wipe-divider"
                  role="slider"
                  tabIndex={0}
                  aria-label="Drag Before and After slider"
                  aria-valuemin={4}
                  aria-valuemax={96}
                  aria-valuenow={Math.round(wipePct)}
                  style={{ left: `${wipePct}%` }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    draggingRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!draggingRef.current) return;
                    updateWipeFromClientX(e.clientX);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') setWipePct((p) => Math.max(4, p - 4));
                    if (e.key === 'ArrowRight') setWipePct((p) => Math.min(96, p + 4));
                  }}
                >
                  <div className="wipe-handle">
                    <MoveHorizontal size={17} />
                  </div>
                </div>
              </>
            )}

            {/* Clean Defect Boxes (No Anchor Clutter) */}
            <div className="spatial-overlay-layer">
              {defectBoxes.map((box, idx) => {
                const top = `${box.ymin / 10}%`;
                const left = `${box.xmin / 10}%`;
                const height = `${Math.max(2, (box.ymax - box.ymin) / 10)}%`;
                const width = `${Math.max(2, (box.xmax - box.xmin) / 10)}%`;
                const labelBottom = idx > 0;
                const alignRight = box.xmin > 620;

                return (
                  <div
                    key={box.id}
                    className="er-box defect"
                    style={{ top, left, width, height }}
                  >
                    <span
                      className="er-tape-label"
                      style={{
                        top: labelBottom ? 'auto' : -24,
                        bottom: labelBottom ? -24 : 'auto',
                        left: alignRight ? 'auto' : -2,
                        right: alignRight ? -2 : 'auto',
                      }}
                    >
                      {box.label}
                    </span>
                  </div>
                );
              })}

              {/* Interactive Tap Hotspots (shown when wipe is off) */}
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
                          ? res.verdict === 'HOLLOW_CONFIRMED'
                            ? 'Hollow!'
                            : 'Solid'
                          : hs.label.split('(')[0].trim()}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* Only show floating pill when actively working, live voice is on, or verified */}
        {(isInspecting ||
          liveStatus === 'ready' ||
          liveStatus === 'speaking' ||
          activeDefect?.status === 'VERIFIED_CLOSED' ||
          activeDefect?.status === 'REWORK_REJECTED') && (
          <div className="stage-floating-banner">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', maxWidth: '100%' }}>
              {isInspecting && (
                <span className="stage-pill processing">
                  <span className="led-dot blue" />
                  {progressLabel ? 'Scanning defect…' : 'Scanning…'}
                </span>
              )}
              {(liveStatus === 'ready' || liveStatus === 'speaking') && (
                <span className={`stage-pill ${liveStatus === 'speaking' ? 'live-speaking' : ''}`}>
                  <Radio size={12} />
                  {liveTranscript ? liveTranscript.slice(0, 72) : 'Listening…'}
                </span>
              )}
            </div>

            {activeDefect?.status === 'VERIFIED_CLOSED' && (
              <span className="stage-pill">
                <span className="led-dot" /> Passed
              </span>
            )}
            {activeDefect?.status === 'REWORK_REJECTED' && (
              <span className="stage-pill">
                <span className="led-dot red" /> Rework needed
              </span>
            )}
          </div>
        )}
      </div>
    </>
  );
};
