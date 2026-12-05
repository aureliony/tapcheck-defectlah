import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import type { DefectRecord, DemoScenario } from '../../../shared/types';

interface DossierRailProps {
  scenario: DemoScenario;
  defects: DefectRecord[];
  activeDefect: DefectRecord | null;
  isInspecting: boolean;
  pipelineStages: Array<{ label: string; model: string; status: 'pending' | 'running' | 'done'; metric?: string }>;
  onSelectDefect: (id: string) => void;
  onQuickInspectScenario: () => void;
  onGenerateDispatch: (defectId: string, lang: 'zh' | 'ms' | 'en' | 'sg') => Promise<void>;
  onReverify: (defectId: string, params: { afterImageUrl?: string; afterImageBase64?: string; simulateSolidTap?: boolean }) => Promise<void>;
  loadingDispatchLang: string | null;
  isReverifying: boolean;
}

const LANGS: Array<{ code: 'zh' | 'ms' | 'en' | 'sg'; label: string }> = [
  { code: 'zh', label: '中文' },
  { code: 'ms', label: 'Melayu' },
  { code: 'en', label: 'English' },
  { code: 'sg', label: 'Singlish' },
];

export const DossierRail: React.FC<DossierRailProps> = ({
  scenario,
  defects,
  activeDefect,
  isInspecting,
  pipelineStages,
  onSelectDefect,
  onQuickInspectScenario,
  onGenerateDispatch,
  onReverify,
  loadingDispatchLang,
  isReverifying,
}) => {
  const [selectedLang, setSelectedLang] = useState<'zh' | 'ms' | 'en' | 'sg'>('zh');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const reverifyFileRef = useRef<HTMLInputElement | null>(null);
  const latestVerdictRef = useRef<HTMLDivElement | null>(null);

  const revCount = activeDefect?.reverificationHistory.length ?? 0;
  useEffect(() => {
    if (revCount > 0) {
      latestVerdictRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [revCount]);

  const activeDispatch = activeDefect?.dispatches[selectedLang];

  const handleLangClick = async (lang: 'zh' | 'ms' | 'en' | 'sg') => {
    setSelectedLang(lang);
    if (activeDefect && !activeDefect.dispatches[lang]) {
      await onGenerateDispatch(activeDefect.id, lang);
    }
  };

  const handleCopyNotice = () => {
    if (!activeDefect) return;
    const text = `[TapCheck BCA CONQUAS Inspection Notice]\nUnit: ${scenario.unitLabel}\nZone: ${activeDefect.roomZone}\nDefect ${activeDefect.code}: ${activeDefect.title}\nClause: ${activeDefect.agentAnalysis.clauseCited}\nTolerance: ${activeDefect.agentAnalysis.toleranceRule}\nLiability: ${activeDefect.agentAnalysis.liability} (${activeDefect.agentAnalysis.estCostSgd})\n\n${activeDefect.agentAnalysis.disputeNotice}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  };

  return (
    <aside className="dossier-rail" aria-label="BCA CONQUAS Managed Agent Dossier">
      <div className="rail-header">
        <div className="rail-title-group">
          <h2>CONQUAS Managed Dossier</h2>
          <div className="rail-subtitle">
            {defects.length > 0
              ? `${defects.length} logged · Stateful Interactions API`
              : 'Zero chat boxes · Closed-loop verification'}
          </div>
        </div>
        {defects.length > 1 && (
          <select
            aria-label="Select logged defect"
            value={activeDefect?.id ?? ''}
            onChange={(e) => onSelectDefect(e.target.value)}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              padding: '4px 6px',
              borderRadius: 4,
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-chalk)',
            }}
          >
            {defects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} {d.title.slice(0, 22)}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="rail-scroll">
        {/* Live Progressive Pipeline Stepper */}
        {(isInspecting || pipelineStages.some((s) => s.status === 'running')) && (
          <div className="pipeline-stepper">
            <div className="section-label" style={{ marginBottom: 2 }}>
              <span>LIVE MULTIMODAL PIPELINE</span>
              <span>STREAMING SSE</span>
            </div>
            {pipelineStages.map((st) => (
              <div key={st.label} className="step-row">
                <span className="step-name">
                  <span
                    className={`led-dot ${
                      st.status === 'done' ? '' : st.status === 'running' ? 'amber' : 'red'
                    }`}
                    style={st.status === 'pending' ? { background: '#C4BEB2' } : undefined}
                  />
                  {st.label}
                </span>
                <span className={`step-status ${st.status}`}>
                  {st.status === 'done'
                    ? st.metric ?? 'DONE'
                    : st.status === 'running'
                      ? st.model
                      : 'QUEUED'}
                </span>
              </div>
            ))}
          </div>
        )}

        {!activeDefect ? (
          <div className="rail-onboarding">
            <h3>Start Closed-Loop Inspection</h3>
            <p>
              TapCheck fuses real impact-echo FFT acoustics with Gemini 4 spatial grounding, BCA CONQUAS vector clauses,
              in-place Pass-Spec edits, and multilingual contractor dispatch.
            </p>
            <ol className="quick-steps">
              <li>
                <strong>Tap a solid reference</strong> (e.g. Tile A1) on the photo to calibrate the surface baseline.
              </li>
              <li>
                <strong>Tap the suspect defect</strong> (e.g. Tile B2) — watch FFT spike Vermilion &amp; auto-run Gemini 4!
              </li>
              <li>
                <strong>Catch a contractor shortcut</strong> using Pass-2 Re-Inspection, then push live QR updates.
              </li>
            </ol>
            <button
              id="btn-quick-start-inspect"
              type="button"
              className="btn-tape"
              onClick={onQuickInspectScenario}
              disabled={isInspecting}
              style={{ justifyContent: 'center' }}
            >
              <Sparkles size={14} />
              Run Full Inspection on This Frame
            </button>
          </div>
        ) : (
          <div className="spec-card">
            <div className="spec-card-head">
              <div>
                <div className="defect-code-row">
                  <span className="defect-code-tag">{activeDefect.code}</span>
                  <span className={`status-stamp ${activeDefect.status}`}>
                    {activeDefect.status.replace('_', ' ')}
                  </span>
                </div>
                <h3 className="spec-card-title">{activeDefect.title}</h3>
              </div>
            </div>

            <div className="spec-card-body">
              {/* Key Liability & Financial Impact Grid */}
              <div className="kv-grid">
                <div className="kv-box">
                  <div className="kv-label">Est. Rectification / Deposit Risk</div>
                  <div className="kv-val mono">{activeDefect.agentAnalysis.estCostSgd}</div>
                </div>
                <div className="kv-box">
                  <div className="kv-label">Responsible Party</div>
                  <div className="kv-val">{activeDefect.agentAnalysis.liability}</div>
                </div>
              </div>

              {/* Embedding-2 Top-3 BCA CONQUAS Clause Matches */}
              {activeDefect.conquasMatches.length > 0 && (
                <div>
                  <div className="section-label">
                    <span>BCA CONQUAS Vector Match</span>
                    <span>gemini-embedding-2 · 3072d</span>
                  </div>
                  <div className="clause-match-list">
                    {activeDefect.conquasMatches.slice(0, 3).map((m, idx) => (
                      <div key={m.clause.code} className={`clause-row ${idx === 0 ? 'top' : ''}`}>
                        <div className="clause-row-head">
                          <span>{m.clause.code}</span>
                          <span className="cos-badge">cos {m.similarity.toFixed(3)}</span>
                        </div>
                        {idx === 0 && <div className="clause-tolerance">{m.clause.tolerance}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Formal Notice Drafted by Stateful Interactions Agent */}
              <div>
                <div className="section-label">
                  <span>Formal HDB BSC / Landlord Notice</span>
                  <button
                    type="button"
                    onClick={handleCopyNotice}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--signal-tape-blue)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: 0,
                    }}
                  >
                    <ClipboardCopy size={11} />
                    {copiedNotice ? 'COPIED!' : 'COPY'}
                  </button>
                </div>
                <div className="notice-box">{activeDefect.agentAnalysis.disputeNotice}</div>
              </div>

              {/* Multilingual Contractor Voice Dispatch (Gemini 3.8 Flash TTS) */}
              <div className="dispatch-panel">
                <div className="section-label" style={{ marginBottom: 0 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Volume2 size={12} /> Contractor Voice Dispatch
                  </span>
                  <span>gemini-3.8-flash-tts</span>
                </div>

                <div className="lang-tabs">
                  {LANGS.map((l) => (
                    <button
                      key={l.code}
                      id={`btn-lang-${l.code}`}
                      type="button"
                      className={`lang-btn ${selectedLang === l.code ? 'active' : ''}`}
                      onClick={() => handleLangClick(l.code)}
                      disabled={loadingDispatchLang === l.code}
                    >
                      {loadingDispatchLang === l.code ? '...' : l.label}
                    </button>
                  ))}
                </div>

                {activeDispatch ? (
                  <>
                    <audio
                      key={activeDispatch.audioUrl}
                      controls
                      src={activeDispatch.audioUrl}
                      className="audio-el"
                    />
                    <div className="subtitle-strip">
                      <span className="subtitle-native">{activeDispatch.scriptNative}</span>
                      <span className="subtitle-en">EN: {activeDispatch.scriptEnglish}</span>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ justifyContent: 'center' }}
                    onClick={() => onGenerateDispatch(activeDefect.id, selectedLang)}
                    disabled={Boolean(loadingDispatchLang)}
                  >
                    {loadingDispatchLang
                      ? 'Synthesizing studio WAV...'
                      : `Generate ${LANGS.find((l) => l.code === selectedLang)?.label} WhatsApp Audio`}
                  </button>
                )}
              </div>

              {/* Closed-Loop Pass-2 Contractor Re-Inspection Gate */}
              <div className="reverify-panel">
                <div className="section-label" style={{ marginBottom: 0 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <ShieldCheck size={12} /> Closed-Loop Pass-2 Re-Inspection
                  </span>
                  <span>Robotics-ER + G4 Carbon</span>
                </div>

                <div className="reverify-actions">
                  <button
                    id="btn-reverify-shoddy"
                    type="button"
                    className="reverify-btn-fail"
                    disabled={isReverifying}
                    onClick={() =>
                      onReverify(activeDefect.id, {
                        afterImageUrl: scenario.shoddyFixImageUrl,
                        simulateSolidTap: false,
                      })
                    }
                  >
                    <span>
                      <AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 5 }} />
                      {isReverifying ? 'Auditing contractor photo...' : scenario.shoddyFixLabel}
                    </span>
                  </button>

                  <button
                    id="btn-reverify-proper"
                    type="button"
                    className="reverify-btn-pass"
                    disabled={isReverifying}
                    onClick={() =>
                      onReverify(activeDefect.id, {
                        afterImageUrl: scenario.properFixImageUrl,
                        simulateSolidTap: true,
                      })
                    }
                  >
                    <span>
                      <CheckCircle2 size={12} style={{ verticalAlign: -2, marginRight: 5 }} />
                      {isReverifying ? 'Auditing contractor photo...' : scenario.properFixLabel}
                    </span>
                  </button>

                  <input
                    ref={reverifyFileRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          onReverify(activeDefect.id, { afterImageBase64: reader.result });
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ justifyContent: 'center', fontSize: 11 }}
                    disabled={isReverifying}
                    onClick={() => reverifyFileRef.current?.click()}
                  >
                    <Upload size={12} />
                    Upload Real Contractor After-Photo
                  </button>
                </div>

                {activeDefect.reverificationHistory.map((rev, idx) => {
                  const isPass = rev.verdict === 'CONQUAS_VERIFIED_PASS';
                  return (
                    <div
                      key={`${rev.verifiedAt}-${idx}`}
                      ref={idx === 0 ? latestVerdictRef : undefined}
                      className={`verdict-report ${isPass ? 'pass' : 'fail'}`}
                    >
                      <div className="verdict-report-head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {isPass ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                          {isPass ? 'CONQUAS VERIFIED PASS' : 'REWORK REJECTED'}
                        </span>
                        <span>
                          IoU {rev.structuralAnchorIoU.toFixed(2)} · Room {rev.outsideMaskPreservationPct}%
                        </span>
                      </div>
                      <img
                        src={rev.afterImageUrl}
                        alt="Contractor re-inspection photo"
                        style={{
                          width: '100%',
                          maxHeight: 130,
                          objectFit: 'cover',
                          borderRadius: 4,
                          border: '1px solid rgba(0,0,0,0.12)',
                        }}
                      />
                      <p className="verdict-summary">{rev.summary}</p>
                      {rev.findings.length > 0 && (
                        <ul className="verdict-findings">
                          {rev.findings.slice(0, 3).map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
