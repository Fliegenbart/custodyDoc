import { startTransition, useDeferredValue, useEffect, useRef, useState } from "react";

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
import {
  clearBrowserFallbackStorage,
  clearLegacyBrowserEntries,
  loadEntries,
  loadSettings,
  saveEntries,
  saveSettings,
} from "./custody-storage.mjs";
import { Btn, Dialog } from "./ui/base.jsx";
import { EntryForm } from "./ui/components.jsx";
import { EntriesView, ExportView, HomeView, SettingsScreen } from "./ui/screens.jsx";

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
  const [browserSecret, setBrowserSecret] = useState("");
  const [browserVaultMode, setBrowserVaultMode] = useState(null);
  const [browserVaultInput, setBrowserVaultInput] = useState("");
  const [browserVaultConfirm, setBrowserVaultConfirm] = useState("");
  const [browserVaultError, setBrowserVaultError] = useState("");
  const [browserVaultBusy, setBrowserVaultBusy] = useState(false);
  const [browserVaultLocked, setBrowserVaultLocked] = useState(false);
  const toastTimerRef = useRef(null);

  function showToast(message, tone = "success") {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2500);
  }

  function switchView(nextView) {
    startTransition(() => {
      setView(nextView);
      if (nextView !== "new") {
        setEditing(null);
      }
    });
  }

  function beginCreate(category) {
    setInitialCategory(category);
    setEditing(null);
    switchView("new");
  }

  function beginEdit(entry) {
    setEditing(entry);
    switchView("new");
  }

  function getBrowserStorageNotice(secret = browserSecret, locked = browserVaultLocked) {
    if (Capacitor.isNativePlatform()) return "";
    if (locked) return "Der Browser-Speicher ist verschlüsselt. Bitte Passwort eingeben.";
    if (secret) return "Browser-Speicher ist passwortgeschützt und lokal auf diesem Gerät gespeichert.";
    return "Speicherung nutzt lokalen Browser-Speicher. Sie können ihn jetzt verschlüsseln.";
  }

  function updateStorageNotice(result, secret = browserSecret) {
    if (!result) return;
    if (!result.ok && result.error) {
      setStorageNotice(result.error);
      showToast(result.error, "error");
      return;
    }
    const usesBrowserStorage = !Capacitor.isNativePlatform()
      && (result.backend === "capacitor.preferences" || result.backend === "window.storage" || result.backend === "localStorage" || result.fallbackUsed);
    setStorageNotice(usesBrowserStorage ? getBrowserStorageNotice(secret) : "");
  }

  async function persistEntries(nextEntries, secret = browserSecret) {
    const result = await saveEntries(nextEntries, secret);
    updateStorageNotice(result, secret);
    if (result.ok) {
      setEntries(nextEntries);
      if (!Capacitor.isNativePlatform() && result.backend !== "localStorage") {
        clearBrowserFallbackStorage();
      }
    }
    return result.ok;
  }

  async function loadStoredData(secret = browserSecret) {
    const [entriesResult, settingsResult] = await Promise.all([loadEntries(secret), loadSettings(secret)]);

    if (entriesResult.needsSecret || settingsResult.needsSecret) {
      setBrowserVaultLocked(true);
      setEntries([]);
      setParentA("");
      setParentB("");
      setStorageNotice(entriesResult.error || settingsResult.error || "Der Browser-Speicher ist verschlüsselt. Bitte Passwort eingeben.");
      setBrowserVaultMode("unlock");
      setBrowserVaultInput("");
      setBrowserVaultConfirm("");
      setBrowserVaultError("");
      return { ok: false, needsSecret: true };
    }

    let nextEntries = Array.isArray(entriesResult.data) ? entriesResult.data : [];
    const migration = await migrateEntries(nextEntries);
    nextEntries = migration.entries;

    setEntries(nextEntries);
    setParentA(settingsResult.data?.parentA || "");
    setParentB(settingsResult.data?.parentB || "");
    setBrowserVaultLocked(false);
    setStorageNotice(getBrowserStorageNotice(secret, false));

    let migratedDataSaved = true;
    if (migration.changed || entriesResult.legacyKeyUsed) {
      const saveResult = await saveEntries(nextEntries, secret);
      updateStorageNotice(saveResult, secret);
      migratedDataSaved = saveResult.ok;
    }

    if (migratedDataSaved && !Capacitor.isNativePlatform()) {
      if (entriesResult.backend !== "localStorage" || settingsResult.backend !== "localStorage") {
        clearBrowserFallbackStorage();
      } else {
        clearLegacyBrowserEntries();
      }
    }

    return { ok: true, entriesResult, settingsResult };
  }

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        await loadStoredData();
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
      switchView("list");
      showToast(index >= 0 ? "Eintrag aktualisiert" : "Eintrag erfasst");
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
      showToast("Übergabe bestätigt");
    } catch (error) {
      showToast(error.message || "Bestätigung konnte nicht gespeichert werden.", "error");
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteEntry) return;

    const saved = await persistEntries(entries.filter(entry => entry.id !== deleteEntry.id));
    if (!saved) return;

    setDeleteEntry(null);
    showToast("Eintrag gelöscht");
  }

  async function saveParentSettings(secret = browserSecret) {
    const result = await saveSettings({ parentA, parentB }, secret);
    updateStorageNotice(result, secret);
    if (result.ok) {
      if (!Capacitor.isNativePlatform() && result.backend !== "localStorage") {
        clearBrowserFallbackStorage();
      }
      showToast("Einstellungen gespeichert");
    }
  }

  async function clearData(secret = browserSecret) {
    const entriesResult = await saveEntries([], secret);
    const settingsResult = await saveSettings({ parentA: "", parentB: "" }, secret);

    updateStorageNotice(entriesResult, secret);
    updateStorageNotice(settingsResult, secret);
    if (!entriesResult.ok || !settingsResult.ok) return;

    setEntries([]);
    setParentA("");
    setParentB("");
    setEditing(null);
    setClearDialogOpen(false);
    switchView("dashboard");
    if (!Capacitor.isNativePlatform()) {
      if (entriesResult.backend !== "localStorage" || settingsResult.backend !== "localStorage") {
        clearBrowserFallbackStorage();
      } else {
        clearLegacyBrowserEntries();
      }
    }
    showToast("Alle Daten gelöscht");
  }

  async function submitBrowserVaultDialog() {
    const secret = browserVaultInput.trim();

    if (browserVaultMode === "unlock") {
      if (!secret) {
        setBrowserVaultError("Bitte das Passwort eingeben.");
        return;
      }

      setBrowserVaultBusy(true);
      try {
        const result = await loadStoredData(secret);
        if (!result.ok) {
          setBrowserVaultError("Passwort stimmt nicht oder die Browser-Daten konnten nicht gelesen werden.");
          return;
        }

        setBrowserSecret(secret);
        setBrowserVaultMode(null);
        setBrowserVaultInput("");
        setBrowserVaultConfirm("");
        setBrowserVaultError("");
        showToast("Browser-Speicher entsperrt");
      } catch (error) {
        setBrowserVaultError(error.message || "Das Passwort konnte nicht geprüft werden.");
      } finally {
        setBrowserVaultBusy(false);
      }
      return;
    }

    if (browserVaultMode === "protect") {
      if (secret.length < 8) {
        setBrowserVaultError("Bitte ein Passwort mit mindestens 8 Zeichen wählen.");
        return;
      }
      if (secret !== browserVaultConfirm.trim()) {
        setBrowserVaultError("Die Passwörter stimmen nicht überein.");
        return;
      }

      setBrowserVaultBusy(true);
      try {
        const [entriesResult, settingsResult] = await Promise.all([
          saveEntries(entries, secret),
          saveSettings({ parentA, parentB }, secret),
        ]);

        if (!entriesResult.ok || !settingsResult.ok) {
          updateStorageNotice(entriesResult.ok ? settingsResult : entriesResult, secret);
          return;
        }

        if (!Capacitor.isNativePlatform()) {
          if (entriesResult.backend !== "localStorage" || settingsResult.backend !== "localStorage") {
            clearBrowserFallbackStorage();
          } else {
            clearLegacyBrowserEntries();
          }
        }

        setBrowserSecret(secret);
        setBrowserVaultLocked(false);
        setBrowserVaultMode(null);
        setBrowserVaultInput("");
        setBrowserVaultConfirm("");
        setBrowserVaultError("");
        setStorageNotice(getBrowserStorageNotice(secret, false));
        showToast("Browser-Speicher geschützt");
      } catch (error) {
        setBrowserVaultError(error.message || "Der Browser-Speicher konnte nicht geschützt werden.");
      } finally {
        setBrowserVaultBusy(false);
      }
    }
  }

  async function handleExportPrintTemplate() {
    const file = buildHtmlExport(entries, { filterCat: exportCat, parentA, parentB });
    try {
      await downloadBlob(file.content, file.filename, file.mimeType);
      showToast(Capacitor.isNativePlatform() ? "Druckvorlage geteilt" : "Druckvorlage exportiert");
    } catch (error) {
      showToast(error.message || "Export der Druckvorlage fehlgeschlagen.", "error");
    }
  }

  async function handleExportCsv() {
    const file = buildCsvExport(entries, { filterCat: exportCat });
    try {
      await downloadBlob(`\ufeff${file.content}`, file.filename, file.mimeType);
      showToast(Capacitor.isNativePlatform() ? "CSV geteilt" : "CSV exportiert");
    } catch (error) {
      showToast(error.message || "CSV-Export fehlgeschlagen.", "error");
    }
  }

  const deferredSearch = useDeferredValue(search);
  const normalizedSearch = deferredSearch.trim().toLowerCase();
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
      return entryMatchesDateRange(entry, dateFrom, dateTo);
    })
    .sort((a, b) => compareEntries(a, b, sort));

  const stats = {
    total: entries.length,
    month: entries.filter(entry => entryIsInCurrentMonth(entry)).length,
    critical: entries.filter(entry => entry.severity === 2).length,
    payments: entries.filter(entry => entry.category === "payment" && entry.amount).reduce((sum, entry) => sum + entry.amount, 0),
  };

  const navItems = [
    { id: "dashboard", label: "Start", icon: "⌂" },
    { id: "new", label: "Erfassen", icon: "✎" },
    { id: "list", label: "Einträge", icon: "☰" },
    { id: "export", label: "Export", icon: "⇪" },
    { id: "settings", label: "Sicher", icon: "⚙" },
  ];

  const browserVaultAction = !Capacitor.isNativePlatform() ? (
    browserVaultLocked ? (
      <Btn
        variant="outline"
        onClick={() => {
          setBrowserVaultMode("unlock");
          setBrowserVaultInput("");
          setBrowserVaultConfirm("");
          setBrowserVaultError("");
        }}
      >
        Passwort eingeben
      </Btn>
    ) : (
      <Btn
        variant="outline"
        onClick={() => {
          setBrowserVaultMode("protect");
          setBrowserVaultInput("");
          setBrowserVaultConfirm("");
          setBrowserVaultError("");
        }}
      >
        {browserSecret ? "Passwort ändern" : "Browser schützen"}
      </Btn>
    )
  ) : null;

  if (loading) {
    return (
      <div className="app-shell">
        <div className="page-shell" style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}>
          <div style={{ textAlign: "center" }}>
            <div className="brand-name" style={{ marginBottom: 10 }}>CustodyDoc</div>
            <div className="mini-note">Dokumentation wird geladen …</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-lockup">
            <div className="brand-mark">CD</div>
            <div className="brand-copy">
              <div className="brand-name">CustodyDoc</div>
              <div className="brand-subtitle">Local custody documentation</div>
            </div>
          </div>

          <nav className="nav-row desktop-nav">
            {navItems.map(item => (
              <button
                key={item.id}
                type="button"
                className={`nav-pill${view === item.id ? " is-active" : ""}`}
                onClick={() => {
                  setInitialCategory("exchange");
                  switchView(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {toast ? <div className={`toast ${toast.tone === "error" ? "is-error" : "is-success"}`}>{toast.message}</div> : null}

      <main className="main-content">
        <div className="page-shell">
          {view === "dashboard" ? (
            <HomeView
              parentA={parentA}
              stats={stats}
              entries={entries}
              onCreate={beginCreate}
              onEdit={beginEdit}
              onDelete={setDeleteEntry}
              onConfirm={entryToConfirm => {
                setConfirmEntry(entryToConfirm);
                setConfirmName(parentB || "");
                setConfirmError("");
              }}
            />
          ) : null}

          {view === "new" ? (
            <div className="app-section">
              <div className="section-head">
                <h1 className="view-heading">{editing ? "Einen Eintrag sorgfältig anpassen." : "Einen Vorgang direkt und klar festhalten."}</h1>
                <p className="view-copy">Ein guter Eintrag ist ruhig, konkret und vollständig. Die Beweissicherung passiert im Hintergrund automatisch.</p>
              </div>
              <EntryForm
                onSave={handleSave}
                editEntry={editing}
                parentA={parentA}
                parentB={parentB}
                initialCategory={initialCategory}
                onMessage={message => showToast(message, "error")}
                onCancel={editing ? () => { setEditing(null); switchView("list"); } : undefined}
              />
            </div>
          ) : null}

          {view === "list" ? (
            <EntriesView
              entries={entries}
              filtered={filtered}
              search={search}
              setSearch={value => startTransition(() => setSearch(value))}
              filterCat={filterCat}
              setFilterCat={setFilterCat}
              filterSev={filterSev}
              setFilterSev={setFilterSev}
              dateFrom={dateFrom}
              setDateFrom={setDateFrom}
              dateTo={dateTo}
              setDateTo={setDateTo}
              sort={sort}
              onToggleSort={() => setSort(current => current === "desc" ? "asc" : "desc")}
              onReset={() => {
                setSearch("");
                setFilterCat("all");
                setFilterSev(-1);
                setDateFrom("");
                setDateTo("");
              }}
              onEdit={beginEdit}
              onDelete={setDeleteEntry}
              onConfirm={entryToConfirm => {
                setConfirmEntry(entryToConfirm);
                setConfirmName(parentB || "");
                setConfirmError("");
              }}
            />
          ) : null}

          {view === "export" ? (
            <ExportView
              entries={entries}
              exportCat={exportCat}
              setExportCat={setExportCat}
              onExportPrint={handleExportPrintTemplate}
              onExportCsv={handleExportCsv}
            />
          ) : null}

          {view === "settings" ? (
            <SettingsScreen
              parentA={parentA}
              parentB={parentB}
              setParentA={setParentA}
              setParentB={setParentB}
              onSave={saveParentSettings}
              entries={entries}
              onClearData={() => setClearDialogOpen(true)}
              storageNotice={storageNotice}
              browserVaultAction={browserVaultAction}
            />
          ) : null}
        </div>
      </main>

      <nav className="mobile-tabbar">
        {navItems.map(item => (
          <button
            key={item.id}
            type="button"
            className={`mobile-tab-button${view === item.id ? " is-active" : ""}`}
            onClick={() => {
              setInitialCategory("exchange");
              switchView(item.id);
            }}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <Dialog
        open={Boolean(confirmEntry)}
        title="Übergabe bestätigen"
        description={confirmEntry ? `Bestätigen Sie die Übergabe für „${confirmEntry.title}“.` : ""}
        onClose={() => {
          setConfirmEntry(null);
          setConfirmName("");
          setConfirmError("");
        }}
        actions={(
          <>
            <Btn variant="outline" onClick={() => {
              setConfirmEntry(null);
              setConfirmName("");
              setConfirmError("");
            }}>
              Abbrechen
            </Btn>
            <Btn onClick={handleConfirmSave}>Bestätigen</Btn>
          </>
        )}
      >
        <div className="field">
          <label className="field-label">Bestätigung durch</label>
          <input
            value={confirmName}
            onChange={event => {
              setConfirmName(event.target.value);
              if (confirmError) setConfirmError("");
            }}
            placeholder="Name"
          />
          {confirmError ? <div className="mini-note" style={{ color: "var(--danger)" }}>{confirmError}</div> : null}
          {confirmEntry ? <div className="mini-note">Erfasst am {formatEntryDateTime(confirmEntry)}</div> : null}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deleteEntry)}
        title="Eintrag löschen?"
        description={deleteEntry ? `„${deleteEntry.title}“ wird unwiderruflich entfernt.` : ""}
        onClose={() => setDeleteEntry(null)}
        actions={(
          <>
            <Btn variant="outline" onClick={() => setDeleteEntry(null)}>Abbrechen</Btn>
            <Btn variant="danger" onClick={handleDeleteConfirm}>Löschen</Btn>
          </>
        )}
      >
        <p className="mini-note">Prüfen Sie vor dem Löschen, ob der Eintrag bereits exportiert oder anderweitig gesichert wurde.</p>
      </Dialog>

      <Dialog
        open={clearDialogOpen}
        title="Alle Daten löschen?"
        description="Einträge und Einstellungen werden vollständig aus dem lokalen Speicher entfernt."
        onClose={() => setClearDialogOpen(false)}
        actions={(
          <>
            <Btn variant="outline" onClick={() => setClearDialogOpen(false)}>Abbrechen</Btn>
            <Btn variant="danger" onClick={clearData}>Alles löschen</Btn>
          </>
        )}
      >
        <p className="mini-note">Exportieren Sie Ihre Dokumentation vorher als Druckvorlage oder CSV, wenn Sie eine Sicherung behalten möchten.</p>
      </Dialog>

      <Dialog
        open={Boolean(browserVaultMode)}
        title={browserVaultMode === "protect" ? "Browser-Speicher schützen" : "Browser-Speicher entsperren"}
        description={browserVaultMode === "protect"
          ? "Wählen Sie ein Passwort, damit Browser-Daten verschlüsselt gespeichert werden."
          : "Geben Sie das Passwort ein, um die verschlüsselten Browser-Daten zu laden."}
        onClose={() => {
          if (browserVaultBusy) return;
          setBrowserVaultMode(null);
          setBrowserVaultInput("");
          setBrowserVaultConfirm("");
          setBrowserVaultError("");
        }}
        actions={(
          <>
            <Btn
              variant="outline"
              disabled={browserVaultBusy}
              onClick={() => {
                setBrowserVaultMode(null);
                setBrowserVaultInput("");
                setBrowserVaultConfirm("");
                setBrowserVaultError("");
              }}
            >
              Abbrechen
            </Btn>
            <Btn onClick={submitBrowserVaultDialog} disabled={browserVaultBusy}>
              {browserVaultBusy ? "Bitte warten..." : browserVaultMode === "protect" ? "Schützen" : "Entsperren"}
            </Btn>
          </>
        )}
      >
        <div className="field">
          <label className="field-label">{browserVaultMode === "protect" ? "Passwort" : "Passwort eingeben"}</label>
          <input
            type="password"
            value={browserVaultInput}
            onChange={event => {
              setBrowserVaultInput(event.target.value);
              if (browserVaultError) setBrowserVaultError("");
            }}
            placeholder={browserVaultMode === "protect" ? "Mindestens 8 Zeichen" : "Passwort"}
            autoComplete="off"
          />
        </div>
        {browserVaultMode === "protect" ? (
          <div className="field">
            <label className="field-label">Passwort wiederholen</label>
            <input
              type="password"
              value={browserVaultConfirm}
              onChange={event => {
                setBrowserVaultConfirm(event.target.value);
                if (browserVaultError) setBrowserVaultError("");
              }}
              placeholder="Passwort wiederholen"
              autoComplete="off"
            />
          </div>
        ) : null}
        {browserVaultError ? <div className="mini-note" style={{ color: "var(--danger)" }}>{browserVaultError}</div> : null}
        <p className="mini-note">
          {browserVaultMode === "protect"
            ? "Das Passwort wird nur lokal verwendet, um den Browser-Speicher zu verschlüsseln."
            : "Ohne Passwort kann die App die verschlüsselten Browser-Daten nicht lesen."}
        </p>
      </Dialog>
    </div>
  );
}
