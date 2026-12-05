import React, { useState } from 'react';
import { Check, Copy, ExternalLink, Radio, X } from 'lucide-react';

interface QrModalProps {
  open: boolean;
  onClose: () => void;
  unitLabel: string;
  shareUrl: string;
  qrDataUrl: string;
  defectCount: number;
}

export const QrModal: React.FC<QrModalProps> = ({
  open,
  onClose,
  unitLabel,
  shareUrl,
  qrDataUrl,
  defectCount,
}) => {
  const [copied, setCopied] = useState(false);
  if (!open) return null;

  const handleCopy = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Live Shareable Dossier QR">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <span className="live-sync-pill" style={{ marginBottom: 8 }}>
              <span className="pulse" /> LIVE SSE SYNC · AUTO-UPDATES ON ALL PHONES
            </span>
            <h2 style={{ margin: '4px 0 2px', fontSize: 18, fontWeight: 800 }}>Live BCA CONQUAS Dossier</h2>
            <div className="rail-subtitle">
              {unitLabel} · {defectCount} verified {defectCount === 1 ? 'entry' : 'entries'}
            </div>
          </div>
          <button type="button" className="btn-outline" onClick={onClose} aria-label="Close QR modal">
            <X size={14} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            placeItems: 'center',
            padding: 18,
            background: 'var(--bg-chalk)',
            border: '1px solid var(--border-hairline)',
            borderRadius: 10,
          }}
        >
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="Scan to open live TapCheck CONQUAS dossier" width={240} height={240} />
          ) : (
            <div className="rail-subtitle">Generating QR...</div>
          )}
        </div>

        <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
          <Radio size={13} style={{ verticalAlign: -2, marginRight: 5, color: 'var(--signal-emerald)' }} />
          Scan on any phone to inspect the pinned defect, scrub the Before/After CONQUAS Pass Spec, and listen to the
          contractor voice dispatch. When Pass-2 Re-Inspection clears, every open phone flips to{' '}
          <strong>CONQUAS VERIFIED PASS</strong> live.
        </p>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-outline" style={{ flex: 1, justifyContent: 'center' }} onClick={handleCopy}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? 'Link Copied' : 'Copy Link'}
          </button>
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary"
            style={{ flex: 1, justifyContent: 'center', textDecoration: 'none' }}
          >
            <ExternalLink size={13} />
            Open Mobile View
          </a>
        </div>
      </div>
    </div>
  );
};
