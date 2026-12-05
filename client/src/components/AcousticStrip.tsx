import React, { useCallback, useEffect, useRef } from 'react';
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
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const drawSpectrum = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const W = Math.max(200, Math.round(rect.width));
    const H = Math.max(40, Math.round(rect.height));
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#131416';
    ctx.fillRect(0, 0, W, H);

    // Hollow resonance threshold (~1.8 kHz across 200..6500 Hz)
    const boundaryX = W * ((1800 - 200) / (6500 - 200));
    ctx.save();
    ctx.fillStyle = 'rgba(242, 139, 130, 0.08)';
    ctx.fillRect(0, 0, boundaryX, H);
    ctx.strokeStyle = 'rgba(242, 139, 130, 0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(boundaryX, 0);
    ctx.lineTo(boundaryX, H);
    ctx.stroke();
    ctx.restore();

    // Clean, non-overlapping zone labels
    ctx.fillStyle = 'rgba(154, 160, 166, 0.85)';
    ctx.font = '500 9.5px "Roboto Mono", monospace';
    ctx.fillText('Hollow', 7, 12);
    ctx.fillText('Solid', boundaryX + 8, 12);

    const bins = telemetry?.spectrumBins ?? new Array(44).fill(0.05);
    const barGap = 2;
    const barW = Math.max(2, (W - 12) / bins.length - barGap);

    for (let i = 0; i < bins.length; i++) {
      const mag = bins[i];
      const x = 6 + i * (barW + barGap);
      const barH = Math.max(2.5, mag * (H - 17));
      const y = H - barH - 2;
      const freq = 200 + (i / bins.length) * (6500 - 200);

      if (!telemetry) {
        ctx.fillStyle = '#303134';
      } else if (freq <= 1800) {
        ctx.fillStyle = telemetry.verdict === 'HOLLOW_CONFIRMED' ? '#F28B82' : '#FDD663';
      } else {
        ctx.fillStyle = telemetry.verdict === 'SOLID' ? '#81C995' : '#8AB4F8';
      }

      const radius = Math.min(2, barW / 2);
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, [radius, radius, 0, 0]);
      ctx.fill();
    }
  }, [telemetry]);

  useEffect(() => {
    drawSpectrum();
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => drawSpectrum());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [drawSpectrum]);

  const isHollow = telemetry?.verdict === 'HOLLOW_CONFIRMED';
  const isSolid = telemetry?.verdict === 'SOLID';

  return (
    <section className="acoustic-strip" aria-label="Tap sound check">
      <div className="acoustic-simple-top">
        <div className="fft-header">
          <span className="fft-title">
            <Activity size={14} />
            Tap Sound Check
            {telemetry && (
              <span className="fft-readout tabular-nums">
                {telemetry.peakFreqHz} Hz · {telemetry.decayMs} ms
              </span>
            )}
          </span>

          <span className={`verdict-chip ${isHollow ? 'hollow' : isSolid ? 'solid' : 'idle'}`}>
            <span
              className={`led-dot ${isHollow ? 'red' : isSolid ? '' : 'muted'}`}
              aria-hidden="true"
            />
            {telemetry
              ? isHollow
                ? 'Hollow!'
                : isSolid
                  ? 'Solid'
                  : 'Check again'
              : 'Ready'}
          </span>
        </div>

        <div ref={wrapRef} className="fft-canvas-wrap">
          <canvas ref={canvasRef} className="fft-canvas" />
        </div>
      </div>

      <div className="acoustic-bottom-row">
        <div className="acoustic-controls">
          <button
            id="btn-raw-tap-probe"
            type="button"
            className={`btn-dark ${isProbingMic ? 'recording' : ''}`}
            onClick={onRunMicTapProbe}
            disabled={isProbingMic}
            title="Listen with your mic while you tap a tile"
          >
            <Mic size={14} />
            {isProbingMic ? 'Listening…' : 'Tap Mic'}
          </button>

          <button
            id="btn-gemini-live"
            type="button"
            className={`btn-dark ${liveStatus === 'ready' || liveStatus === 'speaking' ? 'live-on' : ''}`}
            onClick={onToggleGeminiLive}
            title="Hands-free voice assistant"
          >
            <Radio size={14} />
            {liveStatus === 'connecting'
              ? 'Connecting…'
              : liveStatus === 'ready' || liveStatus === 'speaking'
                ? 'Voice On'
                : 'Voice Help'}
          </button>

          {telemetry && (
            <button
              id="btn-calibrate-solid"
              type="button"
              className="btn-dark"
              onClick={onCalibrateBaseline}
              title="Save this solid tap as your baseline"
            >
              <Crosshair size={14} />
              {baseline ? 'Ref Saved' : 'Set Ref'}
            </button>
          )}
        </div>

        <button
          id="btn-run-inspection"
          type="button"
          className="btn-tape"
          onClick={onTriggerInspect}
          disabled={isInspecting}
        >
          <Sparkles size={14} />
          {isInspecting ? 'Scanning…' : 'Scan Defect'}
        </button>
      </div>
    </section>
  );
};
