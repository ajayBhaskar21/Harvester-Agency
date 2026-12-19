import { useEffect } from 'react';

export function Pill({ tone = 'muted', children }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function StatusPill({ map, value }) {
  const item = map?.[value];
  if (!item) return <Pill tone="muted">{value || '—'}</Pill>;
  const icons = { success: 'bi-check-circle-fill', warn: 'bi-hourglass-split', danger: 'bi-exclamation-circle-fill', info: 'bi-folder2-open', muted: 'bi-archive-fill', green: 'bi-house-door-fill', wheat: 'bi-key-fill' };
  return (
    <Pill tone={item.tone}>
      <i className={`bi ${icons[item.tone] || 'bi-dot'}`} />
      {item.label}
    </Pill>
  );
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="empty-state">
      <div className="spinner-border mb-2" role="status" style={{ width: '1.8rem', height: '1.8rem' }} />
      <div className="small">{label}</div>
    </div>
  );
}

export function ErrorAlert({ error, onRetry, children }) {
  if (!error && !children) return null;
  const message = error?.message || children;
  return (
    <div className="farm-alert farm-alert-danger mb-3" role="alert">
      <i className="bi bi-exclamation-triangle-fill" />
      <div className="flex-grow-1">{message}</div>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-danger-soft" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessAlert({ children, onClose }) {
  if (!children) return null;
  return (
    <div className="farm-alert farm-alert-success mb-3" role="status">
      <i className="bi bi-check-circle-fill" />
      <div className="flex-grow-1">{children}</div>
      {onClose && (
        <button type="button" className="btn-close-farm" onClick={onClose} aria-label="Close">
          <i className="bi bi-x-lg" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon = 'bi-inbox', title, children }) {
  return (
    <div className="empty-state">
      <i className={`bi ${icon}`} />
      <div className="title">{title}</div>
      {children && <div className="small">{children}</div>}
    </div>
  );
}

// The page title is shown in the top bar. This row holds an optional short note and actions.
export function PageHeader({ title, subtitle, actions }) {
  if (!subtitle && !actions) return null;
  return (
    <div className="page-head">
      {subtitle && <div className="page-note">{subtitle}</div>}
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Modal({ open, title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="farm-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`farm-modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="farm-modal-head">
          <h5>{title}</h5>
          <button type="button" className="btn-close-farm" onClick={onClose} aria-label="Close">
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <div className="farm-modal-body">{children}</div>
        {footer && <div className="farm-modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function KpiCard({ tone = 'green', icon, label, value, note }) {
  return (
    <div className={`kpi-card kpi-${tone}`}>
      <div className="kpi-top">
        <div>
          <div className="kpi-label">{label}</div>
          <div className="kpi-value">{value}</div>
        </div>
        <div className="kpi-icon">
          <i className={`bi ${icon}`} />
        </div>
      </div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}
