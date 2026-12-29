import { ArrowRight, CalendarDays, MapPin, Package, X } from "lucide-react";
import { Link, Outlet } from "react-router-dom";
import { formatDate } from "../utils/format";
import Navbar from "./Navbar";

export function AppLayout() {
  return (
    <div className="app-shell">
      <Navbar />
      <main className="site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-inner">
          <Link to="/" className="footer-brand">FindIt</Link>
          <span>Helping lost belongings find their way home.</span>
          <span>Smart matching is a guide, not proof of ownership.</span>
        </div>
      </footer>
    </div>
  );
}

export function LoadingState({ label = "Loading..." }) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorMessage({ children, onDismiss }) {
  if (!children) {
    return null;
  }
  return (
    <div className="alert alert-error" role="alert">
      <span>{children}</span>
      {onDismiss && (
        <button className="icon-button" type="button" aria-label="Dismiss message" onClick={onDismiss}>
          <X size={17} />
        </button>
      )}
    </div>
  );
}

export function SuccessMessage({ children }) {
  if (!children) {
    return null;
  }
  return <div className="alert alert-success" role="status">{children}</div>;
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Package size={22} /></span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action && (
        <Link className="button button-primary button-small" to={action.to}>
          {action.label}<ArrowRight size={16} />
        </Link>
      )}
    </div>
  );
}

export function StatusBadge({ status }) {
  const normalized = String(status || "unknown").toLowerCase();
  return <span className={`status-badge status-${normalized}`}>{normalized.replaceAll("_", " ")}</span>;
}

export function ItemCard({ item, footer }) {
  return (
    <article className="item-card">
      <Link className="item-card-main" to={`/items/${item._id}`}>
        <div className="item-card-top">
          <span className={`type-pill type-${item.type}`}>{item.type === "lost" ? "Lost item" : "Found item"}</span>
          <StatusBadge status={item.status} />
        </div>
        <h3>{item.title}</h3>
        <p className="item-description">{item.description}</p>
        <div className="item-meta">
          <span><Package size={15} />{item.category}</span>
          <span><MapPin size={15} />{item.location}</span>
          <span><CalendarDays size={15} />{formatDate(item.incidentDate)}</span>
        </div>
      </Link>
      {footer && <div className="item-card-footer">{footer}</div>}
    </article>
  );
}

export function Pagination({ pagination, onPageChange }) {
  if (!pagination || pagination.pages <= 1) {
    return null;
  }
  return (
    <nav className="pagination" aria-label="Pagination">
      <button
        type="button"
        className="button button-secondary button-small"
        disabled={pagination.page <= 1}
        onClick={() => onPageChange(pagination.page - 1)}
      >
        Previous
      </button>
      <span>Page {pagination.page} of {pagination.pages}</span>
      <button
        type="button"
        className="button button-secondary button-small"
        disabled={pagination.page >= pagination.pages}
        onClick={() => onPageChange(pagination.page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

export function Modal({ title, children, onClose, size = "default" }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    }}>
      <section className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" type="button" aria-label="Close dialog" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmLabel = "Confirm", onConfirm, onCancel, busy = false, danger = false }) {
  return (
    <Modal title={title} onClose={onCancel} size="small">
      <div className="modal-body">
        <p>{message}</p>
        <div className="form-actions">
          <button className="button button-secondary" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={`button ${danger ? "button-danger" : "button-primary"}`} type="button" onClick={onConfirm} disabled={busy}>
            {busy ? "Please wait..." : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function PageHeading({ eyebrow, title, description, actions }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="page-heading-actions">{actions}</div>}
    </div>
  );
}

export function FormField({ label, id, hint, error, children }) {
  return (
    <div className={`form-field${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <small className="field-hint">{hint}</small>}
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}
