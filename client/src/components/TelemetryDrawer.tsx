import React, { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { AcousticBaseline, AcousticTelemetry, DefectRecord, Dossier } from '../../../shared/types';

interface TelemetryDrawerProps {
  open: boolean;
  onClose: () => void;
  dossier: Dossier | null;
  activeDefect: DefectRecord | null;
  acoustic: AcousticTelemetry | null;
  baseline: AcousticBaseline | null;
}

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({
  open,
  onClose,
  dossier,
  activeDefect,
  acoustic,
  baseline,
}) => {
  const [copiedJson, setCopiedJson] = useState(false);

  if (!open) return null;

  const telemetryItems = activeDefect?.telemetry ?? [];
  const totalLatencyMs = telemetryItems.reduce((sum, item) => sum + item.latencyMs, 0);
  const maxLatencyMs = Math.max(1, ...telemetryItems.map((item) => item.latencyMs));

  const handleCopyJson = () => {
    const payload = {
      dossierId: dossier?.id,
      unitLabel: dossier?.unitLabel,
      acoustic,
      baseline,
      activeDefect: activeDefect
        ? {
            id: activeDefect.id,
            code: activeDefect.code,
            status: activeDefect.status,
            boxes: activeDefect.boxes,
            telemetry: activeDefect.telemetry,
          }
        : null,
      interactionChain: dossier?.interactionChain ?? [],
    };
    navigator.clipboard?.writeText(JSON.stringify(payload, null, 2)).catch(() => {});
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Engineering and verification telemetry"
      >
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <div className="sheet-drag-handle" style={{ margin: '0 0 8px' }} />
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, letterSpacing: '-0.015em' }}>
              Verification telemetry
            </h2>
            <div className="rail-subtitle">
              Real empirical metrics · Zero mocked numbers
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={handleCopyJson}
              title="Copy raw diagnostic telemetry as JSON"
            >
              {copiedJson ? <Check size={13} /> : <Copy size={13} />}
              {copiedJson ? 'Copied' : 'Copy JSON'}
            </button>
            <button
              type="button"
              className="btn-icon"
              onClick={onClose}
              aria-label="Close telemetry drawer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {/* 1. Impact-Echo DSP Telemetry */}
          <section>
            <div className="section-label">
              <span>1. Impact-echo FFT DSP (2048-Hann)</span>
              <span className="section-model-tag">shared/dsp/tapAnalyzer.ts</span>
            </div>
            {acoustic ? (
              <table className="telemetry-table">
                <tbody>
                  <tr>
                    <th>Verdict / index</th>
                    <td>{acoustic.verdict} (hollowness={acoustic.hollownessIndex})</td>
                  </tr>
                  <tr>
                    <th>Peak / centroid</th>
                    <td>{acoustic.peakFreqHz} Hz / {acoustic.spectralCentroidHz} Hz</td>
                  </tr>
                  <tr>
                    <th>Low/high ratio</th>
                    <td>{acoustic.hollowBandRatio} (300–1800 Hz vs 2.4–6.2 kHz)</td>
                  </tr>
                  <tr>
                    <th>Envelope T20 / Q</th>
                    <td>{acoustic.decayMs} ms / Q={acoustic.qFactor}</td>
                  </tr>
                  {baseline && (
                    <tr>
                      <th>Baseline Δ</th>
                      <td>
                        ΔCentroid {acoustic.deltaCentroidPct ?? 0}% · Decay {acoustic.deltaDecayRatio ?? 1}× (Ref {baseline.spectralCentroidHz}Hz)
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            ) : (
              <div className="rail-subtitle">Tap any tile or run Raw tap probe to populate live FFT telemetry.</div>
            )}
          </section>

          {/* 2. Multimodal Pipeline Latency & Gate Waterfall */}
          <section>
            <div className="section-label">
              <span>2. Multimodal latency waterfall</span>
              <span className="section-model-tag tabular-nums">
                {telemetryItems.length > 0
                  ? `${telemetryItems.length} stages · ${totalLatencyMs} ms`
                  : '0 stages'}
              </span>
            </div>
            {telemetryItems.length > 0 ? (
              <div className="waterfall-list">
                {telemetryItems.map((t, i) => {
                  const pct = Math.max(6, Math.round((t.latencyMs / maxLatencyMs) * 100));
                  return (
                    <div key={i} className="waterfall-item">
                      <div className="waterfall-top">
                        <span className="waterfall-stage">{t.stage}</span>
                        <span className="waterfall-latency">{t.latencyMs} ms</span>
                      </div>
                      <div className="waterfall-bar-track" aria-hidden="true">
                        <div className="waterfall-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="waterfall-meta">
                        <span>{t.model}</span>
                        <span>{t.metric}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rail-subtitle">Run an inspection to observe live per-model latency and verification metrics.</div>
            )}
          </section>

          {/* 3. Spatial Robotics-ER Coordinates */}
          {activeDefect && activeDefect.boxes.length > 0 && (
            <section>
              <div className="section-label">
                <span>3. Robotics-ER 2 coordinates (Y-first 0..1000)</span>
                <span className="section-model-tag">{activeDefect.boxes.length} boxes</span>
              </div>
              <table className="telemetry-table">
                <thead>
                  <tr>
                    <th>Kind</th>
                    <th>Label</th>
                    <th>[ymin, xmin, ymax, xmax]</th>
                  </tr>
                </thead>
                <tbody>
                  {activeDefect.boxes.map((b) => (
                    <tr key={b.id}>
                      <td>{b.kind.toUpperCase()}</td>
                      <td>{b.label}</td>
                      <td>[{b.ymin}, {b.xmin}, {b.ymax}, {b.xmax}]</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* 4. Stateful Interactions API Chain */}
          <section>
            <div className="section-label">
              <span>4. Managed agent interactions chain</span>
              <span className="section-model-tag">/v1beta/interactions</span>
            </div>
            {dossier?.interactionChain.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {dossier.interactionChain.map((id, i) => (
                  <div key={id} className="interaction-chip">
                    Turn {i + 1}: {id}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rail-subtitle">Stateful interaction IDs will chain here as inspections and re-verifications run.</div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
