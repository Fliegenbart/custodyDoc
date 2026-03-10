export function Badge({ children, color, filled }) {
  return (
    <span style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "3px 10px",
      borderRadius: 20,
      fontSize: 11,
      fontWeight: 600,
      background: filled ? color : color + "12",
      color: filled ? "#fff" : color,
      border: `1px solid ${color}25`,
    }}>{children}</span>
  );
}

export function Card({ children, style, onClick }) {
  return (
    <div onClick={onClick} style={{
      background: "#fff",
      borderRadius: 14,
      padding: 20,
      boxShadow: "0 1px 3px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.03)",
      border: "1px solid #f0f0f0",
      transition: "all 0.2s",
      ...style,
    }}>{children}</div>
  );
}

export function Btn({ children, color = "#3b82f6", variant = "filled", onClick, disabled, type = "button", style: styleOverride }) {
  const base = {
    padding: "10px 20px",
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 600,
    cursor: disabled ? "default" : "pointer",
    transition: "all 0.15s",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    border: "none",
    opacity: disabled ? 0.4 : 1,
  };

  const styles = {
    filled: { ...base, background: color, color: "#fff" },
    outline: { ...base, background: "transparent", color, border: `1.5px solid ${color}30` },
    ghost: { ...base, background: color + "08", color },
  };

  return (
    <button type={type} onClick={disabled ? undefined : onClick} style={{ ...styles[variant], ...styleOverride }}>
      {children}
    </button>
  );
}

export function StatCard({ icon, label, value, color }) {
  return (
    <div style={{
      background: `linear-gradient(135deg, ${color}08, ${color}04)`,
      border: `1px solid ${color}15`,
      borderRadius: 14,
      padding: "16px 20px",
      display: "flex",
      alignItems: "center",
      gap: 14,
      flex: "1 1 160px",
      minWidth: 160,
    }}>
      <div style={{
        width: 42,
        height: 42,
        borderRadius: 12,
        background: color + "12",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 20,
      }}>{icon}</div>
      <div>
        <div style={{ fontSize: 24, fontWeight: 800, color: "#1e293b", fontFamily: "var(--mono)" }}>{value}</div>
        <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 500 }}>{label}</div>
      </div>
    </div>
  );
}

export function Dialog({ open, title, description, children, actions, tone = "default", onClose }) {
  if (!open) return null;

  const toneColors = {
    default: "#3b82f6",
    danger: "#ef4444",
    success: "#10b981",
  };

  return (
    <div style={{
      position: "fixed",
      inset: 0,
      background: "rgba(15,23,42,0.48)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 20,
      zIndex: 250,
    }} onClick={onClose}>
      <div style={{
        width: "100%",
        maxWidth: 460,
        background: "#fff",
        borderRadius: 18,
        border: `1px solid ${toneColors[tone]}20`,
        boxShadow: "0 24px 60px rgba(15,23,42,0.22)",
        overflow: "hidden",
      }} onClick={event => event.stopPropagation()}>
        <div style={{
          padding: "18px 20px 14px",
          borderBottom: "1px solid #eef2f7",
          background: `linear-gradient(180deg, ${toneColors[tone]}08, #fff)`,
        }}>
          <div style={{ fontSize: 17, fontWeight: 800, color: "#1e293b", marginBottom: description ? 6 : 0 }}>{title}</div>
          {description && <div style={{ fontSize: 13, lineHeight: 1.6, color: "#64748b" }}>{description}</div>}
        </div>
        <div style={{ padding: 20 }}>{children}</div>
        <div style={{
          padding: 20,
          borderTop: "1px solid #eef2f7",
          display: "flex",
          justifyContent: "flex-end",
          gap: 10,
          flexWrap: "wrap",
        }}>
          {actions}
        </div>
      </div>
    </div>
  );
}
