import React from 'react';
import { X } from 'lucide-react';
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
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Verification Telemetry">
        <div className="drawer-head">
          <div>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Engineering &amp; Verification Telemetry</h2>
            <div className="rail-subtitle">Real empirical metrics · Zero mocked numbers</div>
          </div>
          <button type="button" className="btn-outline" onClick={onClose} aria-label="Close telemetry drawer">
            <X size={14} />
          </button>
        </div>

        <div className="drawer-body">
          {/* 1. Impact-Echo DSP Telemetry */}
          <div>
            <div className="section-label">
              <span>1. Impact-Echo FFT DSP (2048-Hann)</span>
              <span>shared/dsp/tapAnalyzer.ts</span>
            </div>
            {acoustic ? (
              <table className="telemetry-table">
                <tbody>
                  <tr>
                    <th>Verdict / Index</th>
                    <td>{acoustic.verdict} (hollowness={acoustic.hollownessIndex})</td>
                  </tr>
                  <tr>
                    <th>Peak / Centroid</th>
                    <td>{acoustic.peakFreqHz} Hz / {acoustic.spectralCentroidHz} Hz</td>
                  </tr>
                  <tr>
                    <th>Low/High Ratio</th>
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
              <div className="rail-subtitle">Tap any tile or run Raw Tap Probe to populate live FFT telemetry.</div>
            )}
          </div>

          {/* 2. Multimodal Pipeline Latency & Gate Waterfall */}
          <div>
            <div className="section-label">
              <span>2. Multimodal Stage Waterfall</span>
              <span>{activeDefect?.telemetry.length ?? 0} stages logged</span>
            </div>
            {activeDefect?.telemetry.length ? (
              <table className="telemetry-table">
                <thead>
                  <tr>
                    <th>Stage</th>
                    <th>Model</th>
                    <th>Latency</th>
                    <th>Verified Metric</th>
                  </tr>
                </thead>
                <tbody>
                  {activeDefect.telemetry.map((t, i) => (
                    <tr key={i}>
                      <td>{t.stage}</td>
                      <td>{t.model}</td>
                      <td>{t.latencyMs}ms</td>
                      <td>{t.metric}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="rail-subtitle">Run an inspection to observe live per-model latency and verification metrics.</div>
            )}
          </div>

          {/* 3. Spatial Robotics-ER Coordinates */}
          {activeDefect && activeDefect.boxes.length > 0 && (
            <div>
              <div className="section-label">
                <span>3. Robotics-ER 2 Coordinates (Y-First 0..1000)</span>
                <span>{activeDefect.boxes.length} boxes</span>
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
            </div>
          )}

          {/* 4. Stateful Interactions API Chain */}
          <div>
            <div className="section-label">
              <span>4. Managed Agent Interactions Chain</span>
              <span>/v1beta/interactions</span>
            </div>
            {dossier?.interactionChain.length ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {dossier.interactionChain.map((id, i) => (
                  <div
                    key={id}
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10.5,
                      padding: '6px 8px',
                      background: 'var(--bg-chalk)',
                      border: '1px solid var(--border-hairline)',
                      borderRadius: 4,
                      wordBreak: 'break-all',
                    }}
                  >
                    Turn {i + 1}: {id}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rail-subtitle">Stateful interaction IDs will chain here as inspections &amp; re-verifications run.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
