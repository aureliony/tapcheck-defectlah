import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  FileText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import type { DefectRecord, DefectStatus, DemoScenario } from '../../../shared/types';

interface DossierRailProps {
  className?: string;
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

const friendlyStatus = (status: DefectStatus): string => {
  if (status === 'VERIFIED_CLOSED') return 'Passed';
  if (status === 'REWORK_REJECTED') return 'Fix Rejected';
  return 'Needs Fix';
};

export const DossierRail: React.FC<DossierRailProps> = ({
  className,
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
  const topClause = activeDefect?.conquasMatches[0]?.clause;

  const handleLangClick = async (lang: 'zh' | 'ms' | 'en' | 'sg') => {
    setSelectedLang(lang);
    if (activeDefect && !activeDefect.dispatches[lang]) {
      await onGenerateDispatch(activeDefect.id, lang);
    }
  };

  const handleCopyNotice = (e?: React.MouseEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    if (!activeDefect) return;
    const text = `[TapCheck Inspection Notice]\nUnit: ${scenario.unitLabel}\nZone: ${activeDefect.roomZone}\nIssue ${activeDefect.code}: ${activeDefect.title}\nRule: ${activeDefect.agentAnalysis.clauseCited}\nEst. Cost: ${activeDefect.agentAnalysis.estCostSgd} (${activeDefect.agentAnalysis.liability})\n\n${activeDefect.agentAnalysis.disputeNotice}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  };

  const completedStages = pipelineStages.filter((s) => s.status === 'done').length;
  const runningStages = pipelineStages.filter((s) => s.status === 'running').length;
  const progressPct = Math.min(
    100,
    Math.round(((completedStages + runningStages * 0.4) / Math.max(1, pipelineStages.length)) * 100)
  );
  const currentStage = pipelineStages.find((s) => s.status === 'running');

  return (
    <aside
      className={`dossier-rail ${className ?? ''}`.trim()}
      aria-label="Defect report"
    >
      <div className="rail-header">
        <div className="rail-title-group">
          <h2>Defect Report</h2>
          <div className="rail-subtitle">
            {defects.length > 0
              ? `${defects.length} ${defects.length === 1 ? 'issue' : 'issues'} found`
              : 'Tap a spot or scan photo'}
          </div>
        </div>
        {defects.length > 1 && (
          <select
            aria-label="Select issue"
            className="rail-select"
            value={activeDefect?.id ?? ''}
            onChange={(e) => onSelectDefect(e.target.value)}
          >
            {defects.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} · {d.title.slice(0, 20)}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="rail-scroll">
        {/* Compact Clean Progress Card while scanning */}
        {(isInspecting || pipelineStages.some((s) => s.status === 'running')) && (
          <div className="pipeline-stepper" role="status" aria-live="polite">
            <div className="section-label" style={{ marginBottom: 0 }}>
              <span style={{ color: 'var(--md-on-primary-container)', fontWeight: 600 }}>
                {currentStage ? currentStage.label : 'Checking photo…'}
              </span>
              <span className="section-model-tag tabular-nums">{progressPct}%</span>
            </div>
            <div className="pipeline-progress-track" aria-hidden="true">
              <div className="pipeline-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {!activeDefect ? (
          <div className="rail-onboarding">
            <div>
              <h3>Check for defects in 3 steps</h3>
              <p style={{ marginTop: 4 }}>
                No technical jargon — just tap, scan, and send to your contractor.
              </p>
            </div>
            <ol className="quick-steps">
              <li className="quick-step-item">
                <span className="quick-step-num">1</span>
                <span>Tap a tile on the photo to hear if it’s solid or hollow.</span>
              </li>
              <li className="quick-step-item">
                <span className="quick-step-num">2</span>
                <span>Send a translated voice message straight to the contractor.</span>
              </li>
              <li className="quick-step-item">
                <span className="quick-step-num">3</span>
                <span>Snap an after-photo to verify the repair actually passes.</span>
              </li>
            </ol>
            <button
              id="btn-quick-start-inspect"
              type="button"
              className="btn-tape"
              onClick={onQuickInspectScenario}
              disabled={isInspecting}
              style={{ width: '100%', minHeight: 44 }}
            >
              <Sparkles size={15} />
              Scan This Photo
            </button>
          </div>
        ) : (
          <div className="dossier-stack">
            {/* 1. Simple Summary Card */}
            <section className="spec-card" aria-label="Issue summary">
              <div className="spec-card-head">
                <div>
                  <div className="defect-code-row">
                    <span className="defect-code-tag">{activeDefect.code}</span>
                    <span className={`status-stamp ${activeDefect.status}`}>
                      {friendlyStatus(activeDefect.status)}
                    </span>
                  </div>
                  <h3 className="spec-card-title">{activeDefect.title}</h3>
                </div>
              </div>

              <div className="spec-card-body">
                <div className="kv-grid">
                  <div className="kv-box">
                    <div className="kv-label">Est. Cost</div>
                    <div className="kv-val mono">{activeDefect.agentAnalysis.estCostSgd}</div>
                  </div>
                  <div className="kv-box">
                    <div className="kv-label">Who Pays</div>
                    <div className="kv-val">{activeDefect.agentAnalysis.liability}</div>
                  </div>
                </div>

                {topClause && (
                  <div className="rule-banner">
                    <div className="rule-banner-title">{topClause.code}</div>
                    <div className="rule-banner-desc">{topClause.tolerance}</div>
                  </div>
                )}

                {/* Collapsible Official Notice Letter — 1-tap Copy without wall of text */}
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
                        onClick={handleCopyNotice}
                      >
                        {copiedNotice ? <Check size={12} /> : <ClipboardCopy size={12} />}
                        {copiedNotice ? 'Copied' : 'Copy'}
                      </button>
                      <ChevronDown size={15} className="notice-chevron" />
                    </span>
                  </summary>
                  <div className="notice-box" style={{ marginTop: 8 }}>
                    {activeDefect.agentAnalysis.disputeNotice}
                  </div>
                </details>
              </div>
            </section>

            {/* 2. Contractor Voice Message */}
            <section className="dispatch-panel" aria-label="Contractor voice message">
              <div className="section-label" style={{ marginBottom: 0 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--md-on-surface)', fontWeight: 600 }}>
                  <Volume2 size={15} color="var(--md-primary)" /> Voice message for contractor
                </span>
              </div>

              <div className="lang-tabs" role="tablist" aria-label="Choose language">
                {LANGS.map((l) => (
                  <button
                    key={l.code}
                    id={`btn-lang-${l.code}`}
                    type="button"
                    role="tab"
                    aria-selected={selectedLang === l.code}
                    className={`lang-btn ${selectedLang === l.code ? 'active' : ''}`}
                    onClick={() => handleLangClick(l.code)}
                    disabled={loadingDispatchLang === l.code}
                  >
                    {loadingDispatchLang === l.code ? '…' : l.label}
                  </button>
                ))}
              </div>

              {activeDispatch ? (
                <>
                  <audio
                    key={activeDispatch.audioUrl}
                    controls
                    preload="metadata"
                    src={activeDispatch.audioUrl}
                    className="audio-el"
                  />
                  <div className="subtitle-strip">
                    <span className="subtitle-native">{activeDispatch.scriptNative}</span>
                    {activeDispatch.language !== 'en' && (
                      <span className="subtitle-en">{activeDispatch.scriptEnglish}</span>
                    )}
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="btn-outline"
                  style={{ width: '100%' }}
                  onClick={() => onGenerateDispatch(activeDefect.id, selectedLang)}
                  disabled={Boolean(loadingDispatchLang)}
                >
                  {loadingDispatchLang
                    ? 'Creating audio…'
                    : `Create ${LANGS.find((l) => l.code === selectedLang)?.label} voice note`}
                </button>
              )}
            </section>

            {/* 3. Verify the Repair */}
            <section className="reverify-panel" aria-label="Verify repair">
              <div className="section-label" style={{ marginBottom: 0 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--md-on-surface)', fontWeight: 600 }}>
                  <ShieldCheck size={15} color="var(--md-success)" /> Verify repair
                </span>
              </div>

              <div className="reverify-btn-row">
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
                  title={scenario.shoddyFixLabel}
                >
                  <AlertTriangle size={14} />
                  <span>{isReverifying ? 'Checking…' : 'Test bad fix'}</span>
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
                  title={scenario.properFixLabel}
                >
                  <CheckCircle2 size={14} />
                  <span>{isReverifying ? 'Checking…' : 'Test good fix'}</span>
                </button>
              </div>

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
                className="btn-outline btn-sm"
                style={{ width: '100%' }}
                disabled={isReverifying}
                onClick={() => reverifyFileRef.current?.click()}
              >
                <Upload size={13} />
                Upload after-photo
              </button>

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
                        {isPass ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
                        {isPass ? 'Repair Passed' : 'Fix Rejected'}
                      </span>
                      <span>Same room {rev.outsideMaskPreservationPct}%</span>
                    </div>
                    <img
                      src={rev.afterImageUrl}
                      alt="Repair photo"
                      className="verdict-photo"
                    />
                    <p className="verdict-summary">{rev.summary}</p>
                  </div>
                );
              })}
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
