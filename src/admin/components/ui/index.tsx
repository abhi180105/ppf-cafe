import { ReactNode, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Inbox, LucideIcon, RefreshCw, X } from 'lucide-react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export const PageHeader = ({ title, subtitle, actions }: PageHeaderProps) => (
  <header className="ui-page-header">
    <div>
      <h1 className="ui-page-title">{title}</h1>
      {subtitle && <p className="ui-page-subtitle">{subtitle}</p>}
    </div>
    {actions && <div className="ui-actions-row">{actions}</div>}
  </header>
);

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

export const StatusBadge = ({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) => (
  <span className={`ui-badge ui-badge-${tone}`}>{children}</span>
);

export interface StatCardProps {
  label: string;
  value: string | number;
  meta?: string;
  icon: LucideIcon;
  tone?: 'primary' | 'success' | 'warning' | 'info' | 'neutral';
  to?: string;
}

export const StatCard = ({ label, value, meta, icon: Icon, tone = 'primary', to }: StatCardProps) => {
  const inner = (
    <>
      <div className={`ui-stat-icon tone-${tone}`} aria-hidden="true">
        <Icon size={20} />
      </div>
      <div className="ui-stat-content">
        <span className="ui-stat-label">{label}</span>
        <span className="ui-stat-value">{value}</span>
        {meta && <span className="ui-stat-meta">{meta}</span>}
      </div>
    </>
  );

  if (to) {
    return (
      <Link to={to} className="ui-stat-card">
        {inner}
      </Link>
    );
  }
  return <div className="ui-stat-card">{inner}</div>;
};

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  size?: 'sm' | 'md' | 'lg';
  children: ReactNode;
  footer?: ReactNode;
}

export const Modal = ({ isOpen, onClose, title, size = 'md', children, footer }: ModalProps) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="ui-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className={`ui-modal ui-modal-${size}`} onClick={(e) => e.stopPropagation()}>
        <div className="ui-modal-header">
          <h2>{title}</h2>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <div className="ui-modal-body">{children}</div>
        {footer && <div className="ui-modal-footer">{footer}</div>}
      </div>
    </div>
  );
};

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

export const Drawer = ({ isOpen, onClose, title, children }: DrawerProps) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="ui-drawer-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <aside className="ui-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ui-drawer-header">
          <h2>{title}</h2>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-sm" onClick={onClose} aria-label="Close drawer">
            <X size={18} />
          </button>
        </div>
        <div className="ui-drawer-body">{children}</div>
      </aside>
    </div>
  );
};

export const LoadingState = ({ label = 'Loading...' }: { label?: string }) => (
  <div className="ui-state-box" role="status" aria-live="polite">
    <div className="ui-spinner" />
    <p>{label}</p>
  </div>
);

export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="ui-state-box" role="alert">
    <AlertCircle size={32} color="var(--error-color)" />
    <h3>Something went wrong</h3>
    <p>{message}</p>
    {onRetry && (
      <button type="button" className="ui-btn ui-btn-primary" onClick={onRetry}>
        <RefreshCw size={15} /> Retry
      </button>
    )}
  </div>
);

export const EmptyState = ({
  icon: Icon = Inbox,
  title,
  message,
  action,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  message: string;
  action?: ReactNode;
  compact?: boolean;
}) => (
  <div className={`ui-state-box ${compact ? 'compact' : ''}`}>
    <Icon size={compact ? 26 : 34} color="var(--text-muted)" />
    <h3>{title}</h3>
    <p>{message}</p>
    {action}
  </div>
);

export const ToggleSwitch = ({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: () => void;
  label?: string;
  disabled?: boolean;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    className={`ui-switch ${checked ? 'on' : ''}`}
    onClick={onChange}
  >
    <span className="ui-switch-track">
      <span className="ui-switch-thumb" />
    </span>
    {label && <span>{label}</span>}
  </button>
);

