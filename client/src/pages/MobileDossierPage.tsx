import React, { useEffect, useState } from 'react';
import { ArrowLeft, MoveHorizontal, ShieldAlert, ShieldCheck, Volume2 } from 'lucide-react';
import type { DefectRecord, Dossier } from '../../../shared/types';

interface MobileDossierPageProps {
  dossierId: string;
}

export const MobileDossierPage: React.FC<MobileDossierPageProps> = ({ dossierId }) => {
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [connected, setConnected] = useState(false);
  const [wipeMap, setWipeMap] = useState<Record<string, number>>({});

  useEffect(() => {
    let active = true;
    fetch(`/api/dossier/${encodeURIComponent(dossierId)}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d.dossier) setDossier(d.dossier);
      })
      .catch(() => {});

    const es = new EventSource(`/api/dossier/${encodeURIComponent(dossierId)}/events`);
    es.onopen = () => setConnected(true);
    es.addEventListener('dossier_sync', (ev) => {
      setConnected(true);
      try {
        const next = JSON.parse((ev as MessageEvent).data) as Dossier;
        setDossier(next);
      } catch {
        // ignore parse glitch
      }
    });
    es.onerror = () => setConnected(false);

    return () => {
      active = false;
      es.close();
    };
  }, [dossierId]);

  const setWipe = (id: string, val: number) => {
    setWipeMap((prev) => ({ ...prev, [id]: val }));
  };

  return (
    <main className="mobile-dossier-page">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <a
          href="/"
          className="btn-outline"
          style={{ textDecoration: 'none', padding: '5px 10px', fontSize: 11 }}
        >
          <ArrowLeft size={12} /> Open Workbench
        </a>
        <span className="live-sync-pill">
          <span className="pulse" /> {connected ? 'LIVE SSE CONNECTED' : 'SYNCING...'}
        </span>
      </header>

      <section className="spec-card">
        <div className="spec-card-head">
          <div>
            <div className="unit-badge" style={{ display: 'inline-block', marginBottom: 6 }}>
              TAPCHECK // OFFICIAL BCA CONQUAS DOSSIER
            </div>
            <h1 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>
              {dossier?.unitLabel ?? 'Loading Unit Dossier...'}
            </h1>
            <div className="rail-subtitle">
              {dossier?.propertyType ?? 'Singapore Property Inspection'} · Updated{' '}
              {dossier?.updatedAt ? new Date(dossier.updatedAt).toLocaleTimeString() : '—'}
            </div>
          </div>
        </div>
      </section>

      {!dossier || dossier.defects.length === 0 ? (
        <div className="rail-onboarding">
          <h3>Waiting for Inspector Findings...</h3>
          <p>
            This live mobile dossier is connected via Server-Sent Events. As soon as TapCheck pins a defect or verifies
            a contractor fix on the workbench, it appears here automatically.
          </p>
        </div>
      ) : (
        dossier.defects.map((defect: DefectRecord) => {
          const wipePct = wipeMap[defect.id] ?? 50;
          const latestRev = defect.reverificationHistory[0];
          const primaryDispatch =
            defect.dispatches.zh ?? defect.dispatches.ms ?? defect.dispatches.en ?? defect.dispatches.sg;

          return (
            <article key={defect.id} className="spec-card">
              <div className="spec-card-head">
                <div>
                  <div className="defect-code-row">
                    <span className="defect-code-tag">{defect.code}</span>
                    <span className={`status-stamp ${defect.status}`}>{defect.status.replace('_', ' ')}</span>
                  </div>
                  <h2 className="spec-card-title" style={{ fontSize: 16 }}>
                    {defect.title}
                  </h2>
                  <div className="rail-subtitle">{defect.roomZone}</div>
                </div>
              </div>

              <div className="spec-card-body">
                {/* Interactive Before / Pass Spec Photo */}
                <div
                  style={{
                    position: 'relative',
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: '1px solid var(--border-strong)',
                    background: '#141619',
                  }}
                >
                  <img
                    src={defect.imageUrl}
                    alt={defect.title}
                    style={{ width: '100%', display: 'block' }}
                  />
                  {defect.passSpecImageUrl && (
                    <>
                      <div
                        className="wipe-after-clip"
                        style={{ clipPath: `inset(0 0 0 ${wipePct}%)` }}
                      >
                        <img
                          src={defect.passSpecImageUrl}
                          alt="CONQUAS Pass Spec"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      </div>
                      <span className="wipe-corner-tag left">DEFECT</span>
                      <span className="wipe-corner-tag right">
                        CONQUAS SPEC {defect.outsideMaskPreservationPct ? `(${defect.outsideMaskPreservationPct}%)` : ''}
                      </span>
                      <div className="wipe-divider" style={{ left: `${wipePct}%`, pointerEvents: 'none' }}>
                        <div className="wipe-handle" style={{ width: 26, height: 26 }}>
                          <MoveHorizontal size={13} />
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {defect.passSpecImageUrl && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, fontFamily: 'var(--font-mono)' }}>
                    <span>REALITY</span>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={wipePct}
                      onChange={(e) => setWipe(defect.id, Number(e.target.value))}
                      style={{ flex: 1 }}
                    />
                    <span>PASS SPEC</span>
                  </label>
                )}

                {defect.acoustic && (
                  <div className="kv-grid">
                    <div className="kv-box">
                      <div className="kv-label">Impact-Echo Acoustic Proof</div>
                      <div className="kv-val mono">
                        {defect.acoustic.verdict} · {defect.acoustic.peakFreqHz}Hz / T20 {defect.acoustic.decayMs}ms
                      </div>
                    </div>
                    <div className="kv-box">
                      <div className="kv-label">Est. Rectification / Deposit</div>
                      <div className="kv-val mono">{defect.agentAnalysis.estCostSgd}</div>
                    </div>
                  </div>
                )}

                <div className="notice-box">
                  <strong>{defect.agentAnalysis.clauseCited}</strong>
                  <div style={{ marginTop: 4 }}>{defect.agentAnalysis.disputeNotice}</div>
                </div>

                {primaryDispatch && (
                  <div className="dispatch-panel">
                    <div className="section-label" style={{ marginBottom: 0 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Volume2 size={12} /> Contractor Voice Dispatch ({primaryDispatch.languageLabel})
                      </span>
                    </div>
                    <audio controls src={primaryDispatch.audioUrl} className="audio-el" />
                    <div className="subtitle-strip">
                      <span className="subtitle-native">{primaryDispatch.scriptNative}</span>
                      <span className="subtitle-en">EN: {primaryDispatch.scriptEnglish}</span>
                    </div>
                  </div>
                )}

                {latestRev && (
                  <div
                    className={`verdict-report ${
                      latestRev.verdict === 'CONQUAS_VERIFIED_PASS' ? 'pass' : 'fail'
                    }`}
                  >
                    <div className="verdict-report-head">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {latestRev.verdict === 'CONQUAS_VERIFIED_PASS' ? (
                          <ShieldCheck size={14} />
                        ) : (
                          <ShieldAlert size={14} />
                        )}
                        {latestRev.verdict === 'CONQUAS_VERIFIED_PASS'
                          ? 'CONQUAS VERIFIED PASS'
                          : 'CONTRACTOR REWORK REJECTED'}
                      </span>
                      <span>IoU {latestRev.structuralAnchorIoU.toFixed(2)}</span>
                    </div>
                    <img
                      src={latestRev.afterImageUrl}
                      alt="Re-inspection evidence"
                      style={{ width: '100%', maxHeight: 160, objectFit: 'cover', borderRadius: 4 }}
                    />
                    <p className="verdict-summary">{latestRev.summary}</p>
                  </div>
                )}
              </div>
            </article>
          );
        })
      )}
    </main>
  );
};
