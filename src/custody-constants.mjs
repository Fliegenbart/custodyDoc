export const DATA_VERSION = 3;

export const STORAGE_KEYS = {
  entries: "custody-entries-v3",
  legacyEntries: "custody-entries-v2",
  settings: "custody-settings",
};

export const CATEGORIES = [
  { id: "exchange", label: "Übergabe", icon: "🤝", color: "#3b82f6", desc: "Kind-Übergaben dokumentieren" },
  { id: "payment", label: "Zahlung", icon: "💶", color: "#10b981", desc: "Unterhalt & Ausgaben" },
  { id: "drive", label: "Fahrt", icon: "🚗", color: "#8b5cf6", desc: "Fahrten & Transport" },
  { id: "medication", label: "Medikation", icon: "💊", color: "#ef4444", desc: "Medikamente & Gesundheit" },
  { id: "incident", label: "Vorfall", icon: "⚡", color: "#f59e0b", desc: "Vorfälle & Abweichungen" },
  { id: "communication", label: "Kommunikation", icon: "💬", color: "#6366f1", desc: "Nachrichten & Absprachen" },
];

export const SEVERITY = ["Normal", "Wichtig", "Kritisch"];
export const SEV_COLORS = ["#64748b", "#f59e0b", "#ef4444"];
