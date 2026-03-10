import { useEffect, useRef, useState } from "react";

import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

import { CATEGORIES, SEVERITY } from "./custody-constants.mjs";
import { buildCsvExport, buildHtmlExport } from "./custody-export.mjs";
import {
  compareEntries,
  entryIsInCurrentMonth,
  entryMatchesDateRange,
  formatEntryDateTime,
  migrateEntries,
  withIntegrity,
} from "./custody-model.mjs";
import { loadEntries, loadSettings, saveEntries, saveSettings } from "./custody-storage.mjs";
import { Btn, Card, Dialog, StatCard } from "./ui/base.jsx";
import { EntryCard, EntryForm, SettingsView } from "./ui/components.jsx";

async function downloadBlob(content, name, type) {
  if (Capacitor.isNativePlatform()) {
    const result = await Filesystem.writeFile({
      path: name,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });

    await Share.share({
      title: name,
      text: name,
      url: result.uri,
      dialogTitle: "Export teilen",
    });
    return;
  }

  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function CustodyDoc() {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("dashboard");
  const [filterCat, setFilterCat] = useState("all");
  const [filterSev, setFilterSev] = useState(-1);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [sort, setSort] = useState("desc");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [exportCat, setExportCat] = useState("all");
  const [toast, setToast] = useState(null);
  const [parentA, setParentA] = useState("");
  const [parentB, setParentB] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [initialCategory, setInitialCategory] = useState("exchange");
  const [deleteEntry, setDeleteEntry] = useState(null);
  const [confirmEntry, setConfirmEntry] = useState(null);
  const [confirmName, setConfirmName] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const toastTimerRef = useRef(null);

  function showToast(message, tone = "success") {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2500);
  }

  function updateStorageNotice(result, fallbackMessage = "Speicherung nutzt lokalen Browser-Speicher.") {
    if (!result) return;
    if (!result.ok && result.error) {
      setStorageNotice(result.error);
      showToast(result.error, "error");
      return;
    }
    if (result.backend === "localStorage" || result.fallbackUsed) {
      setStorageNotice(fallbackMessage);
    }
  }

  async function persistEntries(nextEntries) {
    const result = await saveEntries(nextEntries);
    updateStorageNotice(result);
    if (result.ok) {
      setEntries(nextEntries);
    }
    return result.ok;
  }

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const [entriesResult, settingsResult] = await Promise.all([loadEntries(), loadSettings()]);

        let nextEntries = Array.isArray(entriesResult.data) ? entriesResult.data : [];
        const migration = await migrateEntries(nextEntries);
        nextEntries = migration.entries;

        if (!active) return;

        setEntries(nextEntries);
        if (settingsResult.data) {
          setParentA(settingsResult.data.parentA || "");
          setParentB(settingsResult.data.parentB || "");
        }

        if (entriesResult.error) {
          setStorageNotice(entriesResult.error);
        } else if (settingsResult.error) {
          setStorageNotice(settingsResult.error);
        } else if (entriesResult.backend === "localStorage" || settingsResult.backend === "localStorage") {
          setStorageNotice("Speicherung nutzt lokalen Browser-Speicher.");
        }

        if (migration.changed || entriesResult.legacyKeyUsed) {
          const saveResult = await saveEntries(nextEntries);
          if (!active) return;
          updateStorageNotice(saveResult);
        }
      } catch (error) {
        if (active) {
          setStorageNotice("Die gespeicherten Daten konnten nicht vollständig geladen werden.");
          showToast(error.message || "Fehler beim Laden der Daten.", "error");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  async function handleSave(entryDraft) {
    try {
      const nextEntry = await withIntegrity(entryDraft);
      const index = entries.findIndex(entry => entry.id === nextEntry.id);
      const nextEntries = index >= 0
        ? entries.map(entry => (entry.id === nextEntry.id ? nextEntry : entry))
        : [nextEntry, ...entries];

      const saved = await persistEntries(nextEntries);
      if (!saved) return;

      setEditing(null);
      setInitialCategory("exchange");
      setView("list");
      showToast(index >= 0 ? "✓ Aktualisiert" : "✓ Erfasst");
    } catch (error) {
      showToast(error.message || "Eintrag konnte nicht gespeichert werden.", "error");
    }
  }

  async function handleConfirmSave() {
    if (!confirmEntry) return;
    if (!confirmName.trim()) {
      setConfirmError("Bitte einen Namen für die Bestätigung eintragen.");
      return;
    }

    try {
      const confirmedAt = new Date().toISOString();
      const nextEntries = await Promise.all(entries.map(async entry => {
        if (entry.id !== confirmEntry.id) return entry;
        return withIntegrity({
          ...entry,
          confirmedAt,
          confirmedBy: confirmName.trim(),
          modifiedAt: confirmedAt,
        });
      }));

      const saved = await persistEntries(nextEntries);
      if (!saved) return;

      setConfirmEntry(null);
      setConfirmName("");
      setConfirmError("");
      showToast("✓ Übergabe bestätigt");
    } catch (error) {
      showToast(error.message || "Bestätigung konnte nicht gespeichert werden.", "error");
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteEntry) return;

    const saved = await persistEntries(entries.filter(entry => entry.id !== deleteEntry.id));
    if (!saved) return;

    setDeleteEntry(null);
    showToast("Gelöscht");
  }

  async function saveParentSettings() {
    const result = await saveSettings({ parentA, parentB });
    updateStorageNotice(result);
    if (result.ok) {
      showToast("✓ Einstellungen gespeichert");
    }
  }

  async function clearData() {
    const entriesResult = await saveEntries([]);
    const settingsResult = await saveSettings({ parentA: "", parentB: "" });

    updateStorageNotice(entriesResult);
    updateStorageNotice(settingsResult);

    if (!entriesResult.ok || !settingsResult.ok) return;

    setEntries([]);
    setParentA("");
    setParentB("");
    setEditing(null);
    setClearDialogOpen(false);
    setView("dashboard");
    showToast("Alle Daten gelöscht");
  }

  async function handleExportPrintTemplate() {
    const file = buildHtmlExport(entries, { filterCat: exportCat, parentA, parentB });
    try {
      await downloadBlob(file.content, file.filename, file.mimeType);
      showToast(Capacitor.isNativePlatform() ? "✓ Druckvorlage geteilt" : "✓ Druckvorlage exportiert");
    } catch (error) {
      showToast(error.message || "Export der Druckvorlage fehlgeschlagen.", "error");
    }
  }

  async function handleExportCsv() {
    const file = buildCsvExport(entries, { filterCat: exportCat });
    try {
      await downloadBlob("\ufeff" + file.content, file.filename, file.mimeType);
      showToast(Capacitor.isNativePlatform() ? "✓ CSV geteilt" : "✓ CSV exportiert");
    } catch (error) {
      showToast(error.message || "CSV-Export fehlgeschlagen.", "error");
    }
  }

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = entries
    .filter(entry => {
      if (filterCat !== "all" && entry.category !== filterCat) return false;
      if (filterSev >= 0 && entry.severity !== filterSev) return false;
      if (normalizedSearch) {
        const haystack = [entry.title, entry.description, entry.persons, entry.location]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }
      if (!entryMatchesDateRange(entry, dateFrom, dateTo)) return false;
      return true;
    })
    .sort((a, b) => compareEntries(a, b, sort));

  const stats = {
    total: entries.length,
    month: entries.filter(entry => entryIsInCurrentMonth(entry)).length,
    critical: entries.filter(entry => entry.severity === 2).length,
    payments: entries.filter(entry => entry.category === "payment" && entry.amount).reduce((sum, entry) => sum + entry.amount, 0),
  };

  const navItems = [
    { id: "dashboard", label: "Übersicht", icon: "📊" },
    { id: "new", label: "Erfassen", icon: "✏️" },
    { id: "list", label: "Einträge", icon: "📋" },
    { id: "export", label: "Export", icon: "📥" },
    { id: "settings", label: "Einstellungen", icon: "⚙️" },
  ];

  if (loading) {
    return (
      <div style={{ minHeight: "100vh", background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "var(--sans)" }}>
        <div style={{ textAlign: "center", color: "#94a3b8" }}>
          <div style={{ fontSize: 40, marginBottom: 12, animation: "pulse 1.5s infinite" }}>📋</div>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Lade Dokumentation...</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      "--sans": "'Nunito', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif",
      "--mono": "'JetBrains Mono', 'SF Mono', 'Apple Color Emoji', 'Segoe UI Emoji', monospace",
      minHeight: "100vh",
      background: "linear-gradient(180deg, #f0f4ff 0%, #f8fafc 30%, #fff 100%)",
      color: "#1e293b",
      fontFamily: "var(--sans)",
    }}>
      <link href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet" />

      <header style={{
        background: "rgba(255,255,255,0.85)",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid #e8ecf4",
        padding: "12px 24px",
        position: "sticky",
        top: 0,
        zIndex: 100,
      }}>
        <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: "linear-gradient(135deg, #3b82f6, #6366f1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 18,
              color: "#fff",
              boxShadow: "0 2px 8px rgba(59,130,246,0.3)",
            }}>📋</div>
            <div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#1e293b", letterSpacing: "-0.01em" }}>CustodyDoc</div>
              <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600 }}>Beweissicherung · Sorgerecht</div>
            </div>
          </div>
          <div className="desktop-nav" style={{ display: "flex", gap: 2, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {navItems.map(item => (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  setView(item.id);
                  setEditing(null);
                  setInitialCategory("exchange");
                }}
                style={{
                  padding: "8px 14px",
                  borderRadius: 10,
                  border: "none",
                  background: view === item.id ? "#3b82f610" : "transparent",
                  color: view === item.id ? "#3b82f6" : "#94a3b8",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  transition: "all 0.15s",
                }}
              >
                <span style={{ marginRight: 3 }}>{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      {toast && (
        <div style={{
          position: "fixed",
          bottom: 24,
          right: 24,
          background: toast.tone === "error" ? "#ef4444" : "#10b981",
          color: "#fff",
          padding: "12px 22px",
          borderRadius: 12,
          fontSize: 13,
          fontWeight: 700,
          zIndex: 200,
          boxShadow: toast.tone === "error"
            ? "0 4px 20px rgba(239,68,68,0.3)"
            : "0 4px 20px rgba(16,185,129,0.3)",
          animation: "slideUp 0.3s ease",
        }}>{toast.message}</div>
      )}

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "24px 24px 80px" }}>
        {storageNotice && (
          <Card style={{
            marginBottom: 18,
            padding: "14px 16px",
            borderColor: "#fde68a",
            background: "linear-gradient(180deg, #fffbea 0%, #fffdf5 100%)",
          }}>
            <div style={{ fontSize: 12, color: "#92400e", lineHeight: 1.7 }}>
              <strong>Hinweis zur Speicherung:</strong> {storageNotice}
            </div>
          </Card>
        )}

        {view === "dashboard" && (
          <div>
            <div style={{ marginBottom: 24 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: 24, fontWeight: 800, color: "#1e293b" }}>
                {parentA ? `Hallo, ${parentA}` : "Willkommen"} 👋
              </h2>
              <p style={{ margin: 0, fontSize: 14, color: "#94a3b8" }}>Ihre Dokumentation auf einen Blick</p>
            </div>

            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 28 }}>
              <StatCard icon="📋" label="Gesamt" value={stats.total} color="#3b82f6" />
              <StatCard icon="📅" label="Diesen Monat" value={stats.month} color="#8b5cf6" />
              <StatCard icon="🔴" label="Kritisch" value={stats.critical} color="#ef4444" />
              <StatCard icon="💶" label="Zahlungen" value={`€${stats.payments.toFixed(0)}`} color="#10b981" />
            </div>

            <h3 style={{ fontSize: 14, fontWeight: 700, color: "#64748b", marginBottom: 12 }}>Schnellerfassung</h3>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10, marginBottom: 28 }}>
              {CATEGORIES.map(category => (
                <Card key={category.id} onClick={() => { setInitialCategory(category.id); setEditing(null); setView("new"); }} style={{
                  cursor: "pointer",
                  padding: "18px 16px",
                  borderTop: `3px solid ${category.color}`,
                }}>
                  <div style={{ fontSize: 26, marginBottom: 6 }}>{category.icon}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: category.color }}>{category.label}</div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>{category.desc}</div>
                </Card>
              ))}
            </div>

            <h3 style={{ fontSize: 14, fontWeight: 700, color: "#64748b", marginBottom: 12 }}>Letzte Einträge</h3>
            {entries
              .slice()
              .sort((a, b) => compareEntries(a, b, "desc"))
              .slice(0, 5)
              .map(entry => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  onEdit={selectedEntry => { setEditing(selectedEntry); setView("new"); }}
                  onDelete={setDeleteEntry}
                  onConfirm={entryToConfirm => {
                    setConfirmEntry(entryToConfirm);
                    setConfirmName(parentB || "");
                    setConfirmError("");
                  }}
                />
              ))}
            {entries.length === 0 && (
              <Card style={{ textAlign: "center", padding: 50, color: "#94a3b8" }}>
                <div style={{ fontSize: 44, marginBottom: 10 }}>📝</div>
                <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Noch keine Einträge</div>
                <div style={{ fontSize: 13 }}>Erfassen Sie Ihren ersten Vorgang über „Erfassen"</div>
              </Card>
            )}
          </div>
        )}

        {view === "new" && (
          <div>
            <h2 style={{ margin: "0 0 20px", fontSize: 24, fontWeight: 800 }}>
              {editing ? "✏️ Eintrag bearbeiten" : "✏️ Vorgang erfassen"}
            </h2>
            <EntryForm
              onSave={handleSave}
              editEntry={editing}
              parentA={parentA}
              parentB={parentB}
              initialCategory={initialCategory}
              onMessage={message => showToast(message, "error")}
              onCancel={editing ? () => { setEditing(null); setView("list"); } : undefined}
            />
          </div>
        )}

        {view === "list" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 10 }}>
              <div>
                <h2 style={{ margin: "0 0 4px", fontSize: 24, fontWeight: 800 }}>📋 Alle Einträge</h2>
                <p style={{ margin: 0, fontSize: 13, color: "#94a3b8" }}>{filtered.length} von {entries.length}</p>
              </div>
              <Btn variant="ghost" color="#64748b" onClick={() => setSort(current => current === "desc" ? "asc" : "desc")}>
                {sort === "desc" ? "↓ Neueste zuerst" : "↑ Älteste zuerst"}
              </Btn>
            </div>

            <Card style={{ marginBottom: 18, padding: 16 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>
                <div style={{ flex: "1 1 200px" }}>
                  <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, marginBottom: 4 }}>SUCHE</div>
                  <input
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Betreff, Beschreibung, Ort..."
                    style={{ width: "100%", padding: "8px 12px", background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 8, color: "#1e293b", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, marginBottom: 4 }}>KATEGORIE</div>
                  <select value={filterCat} onChange={event => setFilterCat(event.target.value)} style={{ padding: "8px 12px", background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 8, color: "#1e293b", fontSize: 13, outline: "none" }}>
                    <option value="all">Alle</option>
                    {CATEGORIES.map(category => <option key={category.id} value={category.id}>{category.icon} {category.label}</option>)}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, marginBottom: 4 }}>PRIORITÄT</div>
                  <select value={filterSev} onChange={event => setFilterSev(Number.parseInt(event.target.value, 10))} style={{ padding: "8px 12px", background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 8, color: "#1e293b", fontSize: 13, outline: "none" }}>
                    <option value={-1}>Alle</option>
                    {SEVERITY.map((label, index) => <option key={label} value={index}>{label}</option>)}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, marginBottom: 4 }}>VON</div>
                  <input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} style={{ padding: "8px 12px", background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 8, color: "#1e293b", fontSize: 13, outline: "none" }} />
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, marginBottom: 4 }}>BIS</div>
                  <input type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} style={{ padding: "8px 12px", background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 8, color: "#1e293b", fontSize: 13, outline: "none" }} />
                </div>
                {(search || filterCat !== "all" || filterSev >= 0 || dateFrom || dateTo) && (
                  <Btn
                    variant="outline"
                    color="#ef4444"
                    onClick={() => {
                      setSearch("");
                      setFilterCat("all");
                      setFilterSev(-1);
                      setDateFrom("");
                      setDateTo("");
                    }}
                    style={{ padding: "8px 14px", fontSize: 11 }}
                  >✕ Reset</Btn>
                )}
              </div>
            </Card>

            {filtered.map(entry => (
              <EntryCard
                key={entry.id}
                entry={entry}
                onEdit={selectedEntry => { setEditing(selectedEntry); setView("new"); }}
                onDelete={setDeleteEntry}
                onConfirm={entryToConfirm => {
                  setConfirmEntry(entryToConfirm);
                  setConfirmName(parentB || "");
                  setConfirmError("");
                }}
              />
            ))}
            {filtered.length === 0 && entries.length > 0 && (
              <Card style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>Keine Treffer für diese Filter.</Card>
            )}
          </div>
        )}

        {view === "export" && (
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 24, fontWeight: 800 }}>📥 Export</h2>
            <p style={{ margin: "0 0 20px", fontSize: 14, color: "#94a3b8" }}>
              Verlässliche Druckvorlage und CSV-Daten mit sanitisiertem Export
            </p>

            <Card>
              <div style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", marginBottom: 8 }}>Kategorie filtern</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button type="button" onClick={() => setExportCat("all")} style={{
                    padding: "8px 16px",
                    borderRadius: 20,
                    border: `1.5px solid ${exportCat === "all" ? "#3b82f6" : "#e2e8f0"}`,
                    background: exportCat === "all" ? "#3b82f610" : "#fff",
                    color: exportCat === "all" ? "#3b82f6" : "#94a3b8",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}>Alle ({entries.length})</button>
                  {CATEGORIES.map(category => {
                    const count = entries.filter(entry => entry.category === category.id).length;
                    return (
                      <button type="button" key={category.id} onClick={() => setExportCat(category.id)} style={{
                        padding: "8px 16px",
                        borderRadius: 20,
                        border: `1.5px solid ${exportCat === category.id ? category.color : "#e2e8f0"}`,
                        background: exportCat === category.id ? category.color + "10" : "#fff",
                        color: exportCat === category.id ? category.color : "#94a3b8",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}>{category.icon} {category.label} ({count})</button>
                    );
                  })}
                </div>
              </div>

              <div style={{
                padding: 16,
                background: "#f8fafc",
                borderRadius: 12,
                marginBottom: 20,
                border: "1px solid #e2e8f0",
              }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", marginBottom: 8 }}>Export-Inhalt</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  {CATEGORIES.map(category => {
                    const count = (exportCat === "all" ? entries : entries.filter(entry => entry.category === exportCat))
                      .filter(entry => entry.category === category.id).length;
                    return count > 0 ? (
                      <div key={category.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569" }}>
                        <span>{category.icon}</span> {category.label}: <strong>{count}</strong>
                      </div>
                    ) : null;
                  })}
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Btn color="#3b82f6" onClick={handleExportPrintTemplate} style={{ flex: 1, justifyContent: "center" }}>
                  📄 Druckvorlage exportieren (.html → Drucken → PDF)
                </Btn>
                <Btn color="#10b981" onClick={handleExportCsv} style={{ flex: 1, justifyContent: "center" }}>
                  📊 Als CSV exportieren
                </Btn>
              </div>

              <div style={{
                marginTop: 20,
                padding: 16,
                background: "#eff6ff",
                border: "1px solid #dbeafe",
                borderRadius: 12,
                fontSize: 12,
                color: "#1e40af",
                lineHeight: 1.7,
              }}>
                <strong>💡 Hinweis zur Beweissicherung:</strong> Jeder Eintrag enthält jetzt eine SHA-256-Prüfsumme.
                Die Druckvorlage und die CSV-Datei escapen Benutzereingaben sauber.
                Für rechtliche Belange: regelmäßig exportieren und sicher aufbewahren.
              </div>
            </Card>
          </div>
        )}

        {view === "settings" && (
          <div>
            <h2 style={{ margin: "0 0 20px", fontSize: 24, fontWeight: 800 }}>⚙️ Einstellungen</h2>
            <SettingsView
              parentA={parentA}
              parentB={parentB}
              setParentA={setParentA}
              setParentB={setParentB}
              onSave={saveParentSettings}
              entries={entries}
              onClearData={() => setClearDialogOpen(true)}
            />
          </div>
        )}
      </main>

      <nav className="mobile-tabbar">
        {navItems.map(item => (
          <button
            type="button"
            key={item.id}
            onClick={() => {
              setView(item.id);
              setEditing(null);
              setInitialCategory("exchange");
            }}
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              background: "transparent",
              color: view === item.id ? "#2563eb" : "#94a3b8",
              padding: "10px 6px 12px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            <span style={{
              width: 34,
              height: 34,
              borderRadius: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: view === item.id ? "#dbeafe" : "transparent",
              fontSize: 16,
            }}>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <Dialog
        open={Boolean(confirmEntry)}
        title="Übergabe bestätigen"
        description={confirmEntry ? `Bestätigen Sie die Übergabe für „${confirmEntry.title}“.` : ""}
        tone="success"
        onClose={() => {
          setConfirmEntry(null);
          setConfirmName("");
          setConfirmError("");
        }}
        actions={(
          <>
            <Btn variant="outline" color="#94a3b8" onClick={() => {
              setConfirmEntry(null);
              setConfirmName("");
              setConfirmError("");
            }}>Abbrechen</Btn>
            <Btn color="#10b981" onClick={handleConfirmSave}>✓ Bestätigen</Btn>
          </>
        )}
      >
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ fontSize: 11, fontWeight: 600, color: "#64748b" }}>Bestätigung durch</label>
          <input
            value={confirmName}
            onChange={event => {
              setConfirmName(event.target.value);
              if (confirmError) setConfirmError("");
            }}
            placeholder="Name"
            style={{ width: "100%", padding: "10px 14px", background: "#f8fafc", border: "1.5px solid #e2e8f0", borderRadius: 10, color: "#1e293b", fontSize: 14, outline: "none", boxSizing: "border-box" }}
          />
          {confirmError && <div style={{ fontSize: 12, color: "#ef4444" }}>{confirmError}</div>}
          {confirmEntry && (
            <div style={{ fontSize: 12, color: "#64748b" }}>
              Erfasst am {formatEntryDateTime(confirmEntry)}
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteEntry)}
        title="Eintrag löschen?"
        description={deleteEntry ? `„${deleteEntry.title}“ wird unwiderruflich entfernt.` : ""}
        tone="danger"
        onClose={() => setDeleteEntry(null)}
        actions={(
          <>
            <Btn variant="outline" color="#94a3b8" onClick={() => setDeleteEntry(null)}>Abbrechen</Btn>
            <Btn color="#ef4444" onClick={handleDeleteConfirm}>🗑 Löschen</Btn>
          </>
        )}
      >
        <div style={{ fontSize: 13, color: "#64748b", lineHeight: 1.7 }}>
          Prüfen Sie vor dem Löschen, ob der Eintrag bereits exportiert oder anderweitig gesichert wurde.
        </div>
      </Dialog>

      <Dialog
        open={clearDialogOpen}
        title="Alle Daten löschen?"
        description="Einträge und Einstellungen werden vollständig aus dem lokalen Speicher entfernt."
        tone="danger"
        onClose={() => setClearDialogOpen(false)}
        actions={(
          <>
            <Btn variant="outline" color="#94a3b8" onClick={() => setClearDialogOpen(false)}>Abbrechen</Btn>
            <Btn color="#ef4444" onClick={clearData}>🗑 Alles löschen</Btn>
          </>
        )}
      >
        <div style={{ fontSize: 13, color: "#64748b", lineHeight: 1.7 }}>
          Exportieren Sie Ihre Dokumentation vorher als Druckvorlage oder CSV, wenn Sie eine Sicherung behalten möchten.
        </div>
      </Dialog>

      <style>{`
        * { box-sizing: border-box; }
        @keyframes slideUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }
        input:focus, textarea:focus, select:focus { border-color: #3b82f6 !important; }
        select option { background: #fff; color: #1e293b; }
        .mobile-tabbar { display: none; }
        @media (max-width: 640px) {
          .desktop-nav { display: none !important; }
          .mobile-tabbar {
            display: flex;
            position: fixed;
            left: 12px;
            right: 12px;
            bottom: 12px;
            border-radius: 18px;
            background: rgba(255,255,255,0.96);
            border: 1px solid #dbe5f0;
            box-shadow: 0 16px 40px rgba(15,23,42,0.18);
            backdrop-filter: blur(16px);
            z-index: 180;
          }
          .nav-label { display: none; }
          main { padding: 16px 12px 110px !important; }
        }
      `}</style>
    </div>
  );
}
