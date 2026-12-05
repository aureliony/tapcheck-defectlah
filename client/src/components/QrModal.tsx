import React, { useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';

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
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Share live report QR code"
      >
        <div className="sheet-drag-handle" aria-hidden="true" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <span className="live-sync-pill" style={{ marginBottom: 8 }}>
              <span className="pulse" /> Live report
            </span>
            <h2 style={{ margin: '4px 0 2px', fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>
              Share with phone
            </h2>
            <div className="rail-subtitle">
              {unitLabel} · {defectCount} {defectCount === 1 ? 'issue' : 'issues'}
            </div>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            placeItems: 'center',
            padding: 18,
            background: 'var(--md-surface-container-low)',
            border: '1px solid var(--md-hairline)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Scan to open live report"
              width={216}
              height={216}
              style={{ borderRadius: 10, background: '#fff', padding: 8, boxShadow: 'var(--elev-1)' }}
            />
          ) : (
            <div className="rail-subtitle">Creating QR…</div>
          )}
        </div>

        <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5, color: 'var(--md-on-surface-variant)' }}>
          Scan to view photos, voice notes, and live pass/fail repair updates on any phone.
        </p>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="btn-outline"
            style={{ flex: 1, minHeight: 42 }}
            onClick={handleCopy}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tape"
            style={{ flex: 1, minHeight: 42, textDecoration: 'none' }}
          >
            <ExternalLink size={14} />
            Open
          </a>
        </div>
      </div>
    </div>
  );
};
