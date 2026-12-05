import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ClipboardCopy,
  FileText,
  MoveHorizontal,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type { DefectRecord, DefectStatus, DispatchAudio, Dossier } from '../../../shared/types';

interface MobileDossierPageProps {
  dossierId: string;
}

const DISPATCH_ORDER: Array<'zh' | 'ms' | 'en' | 'sg'> = ['zh', 'ms', 'en', 'sg'];

const friendlyStatus = (status: DefectStatus): string => {
  if (status === 'VERIFIED_CLOSED') return 'Passed';
  if (status === 'REWORK_REJECTED') return 'Fix Rejected';
  return 'Needs Fix';
};

const MobileBeforeAfterCard: React.FC<{
  defect: DefectRecord;
  wipePct: number;
  onChangeWipe: (pct: number) => void;
}> = ({ defect, wipePct, onChangeWipe }) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = (clientX: number) => {
    const el = boxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    onChangeWipe(Math.round(Math.max(5, Math.min(95, pct))));
  };

  return (
    <>
      <div
        ref={boxRef}
        style={{
          position: 'relative',
          borderRadius: 'var(--radius-md)',
          overflow: 'hidden',
          border: '1px solid var(--md-outline-variant)',
          background: '#141518',
          touchAction: defect.passSpecImageUrl ? 'pan-y' : 'auto',
          userSelect: 'none',
        }}
        onClick={(e) => {
          if (defect.passSpecImageUrl) updateFromClientX(e.clientX);
        }}
      >
        <img
          src={defect.imageUrl}
          alt={defect.title}
          style={{ width: '100%', display: 'block', pointerEvents: 'none' }}
        />
        {defect.passSpecImageUrl && (
          <>
            <div
              className="wipe-after-clip"
              style={{ clipPath: `inset(0 0 0 ${wipePct}%)` }}
            >
              <img
                src={defect.passSpecImageUrl}
                alt="Fixed preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }}
              />
            </div>
            <span className="wipe-corner-tag left">Before</span>
            <span className="wipe-corner-tag right">Fixed</span>
            <div
              className="wipe-divider"
              role="slider"
              tabIndex={0}
              aria-label={`Before and after slider for ${defect.title}`}
              aria-valuemin={5}
              aria-valuemax={95}
              aria-valuenow={wipePct}
              style={{ left: `${wipePct}%` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                draggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                updateFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
            >
              <div className="wipe-handle" style={{ width: 34, height: 34 }}>
                <MoveHorizontal size={15} />
              </div>
            </div>
          </>
        )}
      </div>

      {defect.passSpecImageUrl && (
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 12,
            color: 'var(--md-on-surface-variant)',
          }}
        >
          <span>Before</span>
          <input
            type="range"
            className="md-range"
            min={5}
            max={95}
            value={wipePct}
            onChange={(e) => onChangeWipe(Number(e.target.value))}
          />
          <span>Fixed</span>
        </label>
      )}
    </>
  );
};

export const MobileDossierPage: React.FC<MobileDossierPageProps> = ({ dossierId }) => {
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [connected, setConnected] = useState(false);
  const [wipeMap, setWipeMap] = useState<Record<string, number>>({});
  const [langMap, setLangMap] = useState<Record<string, 'zh' | 'ms' | 'en' | 'sg'>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const handleCopyNotice = (e: React.MouseEvent, defect: DefectRecord) => {
    e.preventDefault();
    e.stopPropagation();
    const text = `[TapCheck Inspection Notice]\nUnit: ${dossier?.unitLabel ?? ''}\nIssue ${defect.code}: ${defect.title}\nRule: ${defect.agentAnalysis.clauseCited}\n\n${defect.agentAnalysis.disputeNotice}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(defect.id);
    setTimeout(() => setCopiedId((prev) => (prev === defect.id ? null : prev)), 1800);
  };

  const defects = dossier?.defects ?? [];
  const verifiedCount = defects.filter((d) => d.status === 'VERIFIED_CLOSED').length;
  const openCount = defects.length - verifiedCount;

  return (
    <div className="mobile-dossier-shell">
      <header className="mobile-dossier-topbar">
        <div className="mobile-dossier-topbar-inner">
          <a href="/" className="btn-outline btn-sm" style={{ textDecoration: 'none' }}>
            <ArrowLeft size={14} /> Back
          </a>
          <span className={`live-sync-pill ${connected ? '' : 'syncing'}`}>
            <span className="pulse" /> {connected ? 'Live' : 'Connecting…'}
          </span>
        </div>
      </header>

      <main className="mobile-dossier-page">
        <section className="spec-card">
          <div className="spec-card-head">
            <div>
              <h1 style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
                {dossier?.unitLabel ?? 'Loading report…'}
              </h1>
              <div className="rail-subtitle">
                TapCheck Defect Report · {dossier?.propertyType ?? 'Property check'}
              </div>
              {defects.length > 0 && (
                <div className="dossier-hero-stats">
                  {openCount > 0 && (
                    <span className="hero-stat-chip open tabular-nums">
                      {openCount} needs fix
                    </span>
                  )}
                  {verifiedCount > 0 && (
                    <span className="hero-stat-chip verified tabular-nums">
                      {verifiedCount} passed
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {!dossier || defects.length === 0 ? (
          <div className="rail-onboarding">
            <h3>No issues logged yet</h3>
            <p>
              This report updates live as defects are scanned or repaired.
            </p>
          </div>
        ) : (
          defects.map((defect: DefectRecord) => {
            const wipePct = wipeMap[defect.id] ?? 42;
            const latestRev = defect.reverificationHistory[0];
            const availableDispatches = DISPATCH_ORDER
              .map((code) => defect.dispatches[code])
              .filter((d): d is DispatchAudio => Boolean(d));
            const activeLang = langMap[defect.id] ?? availableDispatches[0]?.language;
            const activeDispatch = activeLang ? defect.dispatches[activeLang] : availableDispatches[0];

            return (
              <article key={defect.id} className="spec-card">
                <div className="spec-card-head">
                  <div>
                    <div className="defect-code-row">
                      <span className="defect-code-tag">{defect.code}</span>
                      <span className={`status-stamp ${defect.status}`}>
                        {friendlyStatus(defect.status)}
                      </span>
                    </div>
                    <h2 className="spec-card-title" style={{ fontSize: 16.5 }}>
                      {defect.title}
                    </h2>
                    <div className="rail-subtitle">{defect.roomZone}</div>
                  </div>
                </div>

                <div className="spec-card-body">
                  <MobileBeforeAfterCard
                    defect={defect}
                    wipePct={wipePct}
                    onChangeWipe={(pct) => setWipe(defect.id, pct)}
                  />

                  <div className="kv-grid">
                    <div className="kv-box">
                      <div className="kv-label">Est. Cost</div>
                      <div className="kv-val mono">{defect.agentAnalysis.estCostSgd}</div>
                    </div>
                    <div className="kv-box">
                      <div className="kv-label">Who Pays</div>
                      <div className="kv-val">{defect.agentAnalysis.liability}</div>
                    </div>
                  </div>

                  {activeDispatch && (
                    <div
                      style={{
                        border: '1px solid var(--md-hairline)',
                        borderRadius: 'var(--radius-md)',
                        padding: 12,
                        background: 'var(--md-surface-container-low)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div className="section-label" style={{ marginBottom: 0 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--md-on-surface)', fontWeight: 600 }}>
                          <Volume2 size={14} color="var(--md-primary)" /> Contractor voice note
                        </span>
                      </div>

                      {availableDispatches.length > 1 && (
                        <div
                          className="lang-tabs"
                          style={{ gridTemplateColumns: `repeat(${availableDispatches.length}, 1fr)` }}
                        >
                          {availableDispatches.map((d) => (
                            <button
                              key={d.language}
                              type="button"
                              className={`lang-btn ${activeDispatch.language === d.language ? 'active' : ''}`}
                              onClick={() => setLangMap((prev) => ({ ...prev, [defect.id]: d.language }))}
                            >
                              {d.languageLabel}
                            </button>
                          ))}
                        </div>
                      )}

                      <audio key={activeDispatch.audioUrl} controls preload="metadata" src={activeDispatch.audioUrl} className="audio-el" />
                      <div className="subtitle-strip" style={{ background: 'var(--md-surface)' }}>
                        <span className="subtitle-native">{activeDispatch.scriptNative}</span>
                        {activeDispatch.language !== 'en' && (
                          <span className="subtitle-en">{activeDispatch.scriptEnglish}</span>
                        )}
                      </div>
                    </div>
                  )}

                  <details className="notice-collapse">
                    <summary className="notice-collapse-summary">
                      <span className="notice-collapse-label">
                        <FileText size={14} color="var(--md-primary)" />
                        Official notice letter
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="copy-inline-btn"
                          onClick={(e) => handleCopyNotice(e, defect)}
                        >
                          {copiedId === defect.id ? <Check size={12} /> : <ClipboardCopy size={12} />}
                          {copiedId === defect.id ? 'Copied' : 'Copy'}
                        </button>
                        <ChevronDown size={15} className="notice-chevron" />
                      </span>
                    </summary>
                    <div className="notice-box" style={{ marginTop: 8 }}>
                      <strong>{defect.agentAnalysis.clauseCited}</strong>
                      <div style={{ marginTop: 4 }}>{defect.agentAnalysis.disputeNotice}</div>
                    </div>
                  </details>

                  {latestRev && (
                    <div
                      className={`verdict-report ${
                        latestRev.verdict === 'CONQUAS_VERIFIED_PASS' ? 'pass' : 'fail'
                      }`}
                    >
                      <div className="verdict-report-head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {latestRev.verdict === 'CONQUAS_VERIFIED_PASS' ? (
                            <ShieldCheck size={15} />
                          ) : (
                            <ShieldAlert size={15} />
                          )}
                          {latestRev.verdict === 'CONQUAS_VERIFIED_PASS'
                            ? 'Repair Passed'
                            : 'Fix Rejected'}
                        </span>
                        <span>Same room {latestRev.outsideMaskPreservationPct}%</span>
                      </div>
                      <img
                        src={latestRev.afterImageUrl}
                        alt="Repair photo"
                        className="verdict-photo"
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
    </div>
  );
};
