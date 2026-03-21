export function Badge({ children, color, filled = false }) {
  return (
    <span
      className={`badge${filled ? " is-filled" : ""}`}
      style={{
        color: filled ? "#fff" : color,
        background: filled ? color : `${color}14`,
        borderColor: `${color}28`,
      }}
    >
      {children}
    </span>
  );
}

export function Card({ children, className = "", style, onClick }) {
  return (
    <div className={`surface-panel ${className}`.trim()} style={style} onClick={onClick}>
      {children}
    </div>
  );
}

export function Btn({
  children,
  color = "var(--brand)",
  variant = "filled",
  onClick,
  disabled = false,
  type = "button",
  style,
}) {
  const className = {
    filled: "btn btn-primary",
    outline: "btn btn-outline",
    ghost: "btn btn-soft",
    danger: "btn btn-danger",
  }[variant] || "btn btn-primary";

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={className}
      style={variant === "filled" ? { background: color, ...style } : style}
    >
      {children}
    </button>
  );
}

export function StatCard({ icon, label, value, color }) {
  return (
    <div className="summary-item" style={{ borderColor: `${color}1f`, background: `${color}10` }}>
      <div style={{ fontSize: "1.4rem", marginBottom: 14 }}>{icon}</div>
      <div className="summary-item-value">{value}</div>
      <div className="summary-item-label">{label}</div>
    </div>
  );
}

export function Dialog({ open, title, description, children, actions, onClose }) {
  if (!open) return null;

  return (
    <div className="dialog-scrim" onClick={onClose}>
      <div className="dialog-panel" onClick={event => event.stopPropagation()}>
        <div className="dialog-header">
          <div className="dialog-title">{title}</div>
          {description ? <div className="mini-note">{description}</div> : null}
        </div>
        <div className="dialog-body">{children}</div>
        <div className="dialog-actions">{actions}</div>
      </div>
    </div>
  );
}
