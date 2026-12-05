import React, { useEffect, useRef } from 'react';
import { Activity, Crosshair, Mic, Radio, Sparkles } from 'lucide-react';
import type { AcousticBaseline, AcousticTelemetry } from '../../../shared/types';

interface AcousticStripProps {
  telemetry: AcousticTelemetry | null;
  baseline: AcousticBaseline | null;
  isProbingMic: boolean;
  liveStatus: 'disconnected' | 'connecting' | 'ready' | 'speaking' | 'error';
  isInspecting: boolean;
  onCalibrateBaseline: () => void;
  onRunMicTapProbe: () => void;
  onToggleGeminiLive: () => void;
  onTriggerInspect: () => void;
}

export const AcousticStrip: React.FC<AcousticStripProps> = ({
  telemetry,
  baseline,
  isProbingMic,
  liveStatus,
  isInspecting,
  onCalibrateBaseline,
  onRunMicTapProbe,
  onToggleGeminiLive,
  onTriggerInspect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(240, rect.width);
    const H = Math.max(44, rect.height);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    // Background
    ctx.fillStyle = '#101215';
    ctx.fillRect(0, 0, W, H);

    // Subtle horizontal measurement ticks
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66]) {
      ctx.beginPath();
      ctx.moveTo(0, H * frac);
      ctx.lineTo(W, H * frac);
      ctx.stroke();
    }

    // Hollow cavity resonance band boundary (~1.8 kHz out of 200..6500 Hz -> ~25% across X)
    const boundaryX = W * ((1800 - 200) / (6500 - 200));
    ctx.save();
    ctx.fillStyle = 'rgba(224, 62, 45, 0.08)';
    ctx.fillRect(0, 0, boundaryX, H);
    ctx.strokeStyle = 'rgba(224, 62, 45, 0.55)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(boundaryX, 0);
    ctx.lineTo(boundaryX, H);
    ctx.stroke();
    ctx.restore();

    // Frequency labels
    ctx.fillStyle = 'rgba(180, 188, 200, 0.65)';
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillText('HOLLOW <1.8kHz', 5, 10);
    ctx.fillText('SOLID 2.5–6kHz', boundaryX + 6, 10);

    const bins = telemetry?.spectrumBins ?? new Array(48).fill(0.04);
    const barGap = 2;
    const barW = Math.max(2, (W - 8) / bins.length - barGap);

    for (let i = 0; i < bins.length; i++) {
      const mag = bins[i];
      const x = 4 + i * (barW + barGap);
      const barH = Math.max(2, mag * (H - 14));
      const y = H - barH - 2;
      const freq = 200 + (i / bins.length) * (6500 - 200);

      if (!telemetry) {
        ctx.fillStyle = '#2B313B';
      } else if (freq <= 1800) {
        ctx.fillStyle = telemetry.verdict === 'HOLLOW_CONFIRMED' ? '#FF5947' : '#D98A2B';
      } else {
        ctx.fillStyle = telemetry.verdict === 'SOLID' ? '#36D399' : '#6390FF';
      }
      ctx.fillRect(x, y, barW, barH);
    }
  }, [telemetry]);

  const isHollow = telemetry?.verdict === 'HOLLOW_CONFIRMED';
  const isSolid = telemetry?.verdict === 'SOLID';

  return (
    <section className="acoustic-strip" aria-label="Impact-Echo Acoustic FFT Instrument">
      <div className="acoustic-top-row">
        <div className="fft-panel">
          <div className="fft-header">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Activity size={12} />
              IMPACT-ECHO 2048-HANN FFT {telemetry?.label ? `· ${telemetry.label}` : ''}
            </span>
            <span>
              {baseline
                ? `SOLID REF: ${baseline.spectralCentroidHz}Hz / ${baseline.decayMs}ms`
                : 'UNCALIBRATED · TAP SOLID TILE'}
            </span>
          </div>
          <div className="fft-canvas-wrap">
            <canvas ref={canvasRef} className="fft-canvas" />
          </div>
        </div>

        <div className="acoustic-metrics">
          <div className="metric-cell">
            <span className="metric-label">Peak Freq</span>
            <span className={`metric-value ${isHollow ? 'hollow' : isSolid ? 'solid' : ''}`}>
              {telemetry ? `${telemetry.peakFreqHz} Hz` : '—'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">Decay T20</span>
            <span className={`metric-value ${isHollow ? 'hollow' : isSolid ? 'solid' : ''}`}>
              {telemetry ? `${telemetry.decayMs} ms` : '—'}
            </span>
          </div>
          <div className="metric-cell">
            <span className="metric-label">{telemetry?.calibrated ? 'Δ Centroid' : 'Hollow Idx'}</span>
            <span className={`metric-value ${isHollow ? 'hollow' : isSolid ? 'solid' : ''}`}>
              {telemetry
                ? telemetry.calibrated && telemetry.deltaCentroidPct !== undefined
                  ? `${telemetry.deltaCentroidPct > 0 ? '+' : ''}${telemetry.deltaCentroidPct}%`
                  : telemetry.hollownessIndex.toFixed(2)
                : '—'}
            </span>
          </div>
          <div>
            <span className={`verdict-chip ${isHollow ? 'hollow' : isSolid ? 'solid' : 'idle'}`}>
              {telemetry
                ? isHollow
                  ? 'HOLLOW VOID'
                  : isSolid
                    ? 'SOLID · PASS'
                    : 'SUSPECT'
                : 'READY TO TAP'}
            </span>
          </div>
        </div>
      </div>

      <div className="acoustic-bottom-row">
        <div className="acoustic-controls">
          <button
            id="btn-calibrate-solid"
            type="button"
            className="btn-dark"
            onClick={onCalibrateBaseline}
            disabled={!telemetry}
            title="Lock current solid tap as reference baseline for relative Δ scoring"
          >
            <Crosshair size={13} />
            {baseline ? 'Recalibrate Solid' : 'Set Solid Ref'}
          </button>

          <button
            id="btn-raw-tap-probe"
            type="button"
            className={`btn-dark ${isProbingMic ? 'recording' : ''}`}
            onClick={onRunMicTapProbe}
            disabled={isProbingMic}
            title="Capture 2.4s raw 48kHz un-suppressed mic audio (disables WebRTC noiseSuppression so tile taps stay crisp)"
          >
            <Mic size={13} />
            {isProbingMic ? 'Tap Surface Now (2.4s)...' : 'Raw Tap Probe (48kHz)'}
          </button>

          <button
            id="btn-gemini-live"
            type="button"
            className={`btn-dark ${liveStatus === 'ready' || liveStatus === 'speaking' ? 'live-on' : ''}`}
            onClick={onToggleGeminiLive}
            title="Start hands-free Gemini 4 Live bidirectional voice + vision session"
          >
            <Radio size={13} />
            {liveStatus === 'connecting'
              ? 'Linking Live...'
              : liveStatus === 'ready' || liveStatus === 'speaking'
                ? 'Gemini 4 Live ON'
                : 'Gemini 4 Live Voice'}
          </button>
        </div>

        <button
          id="btn-run-inspection"
          type="button"
          className="btn-tape"
          onClick={onTriggerInspect}
          disabled={isInspecting}
        >
          <Sparkles size={13} />
          {isInspecting ? 'Running Gemini 4 Pipeline...' : 'Pin & Inspect Frame'}
        </button>
      </div>
    </section>
  );
};
