import heroDocumentary from "../assets/hero-documentary.svg";
import { CATEGORIES, SEVERITY } from "../custody-constants.mjs";
import { compareEntries } from "../custody-model.mjs";
import { Btn, Card, StatCard } from "./base.jsx";
import { EntryCard, SettingsView } from "./components.jsx";

export function HomeView({ parentA, stats, entries, onCreate, onEdit, onDelete, onConfirm }) {
  const recentEntries = entries
    .slice()
    .sort((a, b) => compareEntries(a, b, "desc"))
    .slice(0, 4);

  return (
    <div className="app-section">
      <section className="hero">
        <img className="hero-image" src={heroDocumentary} alt="Dokumente, Übergabe und ruhige Beleg-Szene" />
        <div className="hero-content">
          <div className="hero-brand">
            <div className="eyebrow">Privat. Lokal. Verlässlich.</div>
            <h1 className="hero-title">CustodyDoc</h1>
          </div>
          <p className="hero-headline">
            Behalte Übergaben, Vorfälle und Absprachen ruhig, klar und nachvollziehbar fest.
          </p>
          <p className="hero-copy">
            Für Eltern, die in belastenden Situationen Struktur brauchen. Alles bleibt lokal auf diesem Gerät und lässt
            sich sauber als Bericht oder CSV exportieren.
          </p>
          <div className="hero-actions">
            <Btn onClick={() => onCreate("exchange")}>Neuen Vorgang erfassen</Btn>
            <Btn variant="outline" onClick={() => onCreate("incident")}>Vorfall dokumentieren</Btn>
          </div>
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <h2 className="section-title">{parentA ? `Guten Tag, ${parentA}.` : "Ein ruhiger Start in Ihre Dokumentation."}</h2>
          <p className="support-copy">
            Die App hilft Ihnen, wichtige Situationen zeitnah und geordnet festzuhalten. Danach finden Sie alles schnell
            wieder.
          </p>
        </div>
        <div className="summary-grid">
          <StatCard icon="📋" label="Einträge gesamt" value={stats.total} color="#1e5f66" />
          <StatCard icon="📅" label="Diesen Monat" value={stats.month} color="#257a58" />
          <StatCard icon="🔴" label="Kritisch" value={stats.critical} color="#b0473c" />
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <h2 className="section-title">Schnell den richtigen Vorgang beginnen.</h2>
          <p className="support-copy">Jede Kategorie hat genau einen Zweck. Wähle den passenden Einstieg und erfasse dann in Ruhe die Details.</p>
        </div>
        <div className="home-actions-grid">
          {CATEGORIES.map(category => (
            <button
              key={category.id}
              type="button"
              className="surface-link"
              onClick={() => onCreate(category.id)}
              style={{ borderColor: `${category.color}28` }}
            >
              <div className="surface-link-icon">{category.icon}</div>
              <div className="surface-link-title">{category.label}</div>
              <div className="surface-link-copy">{category.desc}</div>
              <div className="surface-link-meta">Jetzt erfassen</div>
            </button>
          ))}
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <h2 className="section-title">Zuletzt festgehalten.</h2>
          <p className="support-copy">Die neuesten Einträge liegen direkt griffbereit, damit Sie kontrollieren oder weiterarbeiten können.</p>
        </div>
        <div className="entries-stack">
          {recentEntries.length ? recentEntries.map(entry => (
            <EntryCard key={entry.id} entry={entry} onEdit={onEdit} onDelete={onDelete} onConfirm={onConfirm} />
          )) : (
            <Card>
              <h3 style={{ marginTop: 0 }}>Noch keine Einträge</h3>
              <p className="mini-note">Beginnen Sie mit einer ersten Übergabe, Nachricht oder Beobachtung.</p>
            </Card>
          )}
        </div>
      </section>
    </div>
  );
}

export function EntriesView({
  entries,
  filtered,
  search,
  setSearch,
  filterCat,
  setFilterCat,
  filterSev,
  setFilterSev,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  sort,
  onToggleSort,
  onReset,
  onEdit,
  onDelete,
  onConfirm,
}) {
  return (
    <div className="app-section">
      <div className="section-head">
        <h1 className="view-heading">Einträge lesen statt suchen müssen.</h1>
        <p className="view-copy">Filtern Sie ruhig und gezielt nach Kategorie, Zeitraum oder Priorität. Die Darstellung bleibt lesbar wie eine fortlaufende Dokumentation.</p>
      </div>

      <Card className="filter-panel">
        <div className="inline-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <strong>{filtered.length}</strong> von {entries.length} Einträgen sichtbar
          </div>
          <Btn variant="ghost" onClick={onToggleSort}>
            {sort === "desc" ? "Neueste zuerst" : "Älteste zuerst"}
          </Btn>
        </div>
        <div className="filter-grid">
          <div className="field">
            <label className="field-label">Suche</label>
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Betreff, Beschreibung oder Ort" />
          </div>
          <div className="field">
            <label className="field-label">Kategorie</label>
            <select value={filterCat} onChange={event => setFilterCat(event.target.value)}>
              <option value="all">Alle</option>
              {CATEGORIES.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label">Priorität</label>
            <select value={filterSev} onChange={event => setFilterSev(Number.parseInt(event.target.value, 10))}>
              <option value={-1}>Alle</option>
              {SEVERITY.map((label, index) => <option key={label} value={index}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label">Von</label>
            <input type="date" value={dateFrom} onChange={event => setDateFrom(event.target.value)} />
          </div>
          <div className="field">
            <label className="field-label">Bis</label>
            <input type="date" value={dateTo} onChange={event => setDateTo(event.target.value)} />
          </div>
        </div>
        {(search || filterCat !== "all" || filterSev >= 0 || dateFrom || dateTo) ? (
          <div className="inline-actions">
            <Btn variant="outline" onClick={onReset}>Filter zurücksetzen</Btn>
          </div>
        ) : null}
      </Card>

      <div className="section-block" style={{ paddingTop: 24 }}>
        <div className="entries-stack">
          {filtered.length ? filtered.map(entry => (
            <EntryCard key={entry.id} entry={entry} onEdit={onEdit} onDelete={onDelete} onConfirm={onConfirm} />
          )) : (
            <Card>
              <h3 style={{ marginTop: 0 }}>Keine Treffer</h3>
              <p className="mini-note">Für diese Kombination aus Suche und Filtern wurden keine Einträge gefunden.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

export function ExportView({ entries, exportCat, setExportCat, onExportPrint, onExportCsv }) {
  const scopedEntries = exportCat === "all" ? entries : entries.filter(entry => entry.category === exportCat);

  return (
    <div className="app-section">
      <div className="section-head">
        <h1 className="view-heading">Exportieren, wenn Sie Ruhe und Nachweis brauchen.</h1>
        <p className="view-copy">Wählen Sie, was wirklich mit hinausgehen soll. Die Ausgabe bleibt klar, sachlich und für spätere Ablage geeignet.</p>
      </div>

      <div className="export-stack">
        <Card>
          <div className="field">
            <label className="field-label">Kategorie</label>
            <select value={exportCat} onChange={event => setExportCat(event.target.value)}>
              <option value="all">Alle Kategorien</option>
              {CATEGORIES.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </div>
        </Card>

        <div className="summary-grid">
          <div className="summary-item">
            <div className="summary-item-value">{scopedEntries.length}</div>
            <div className="summary-item-label">Einträge im Export</div>
          </div>
          <div className="summary-item">
            <div className="summary-item-value">{scopedEntries.filter(entry => entry.confirmedAt).length}</div>
            <div className="summary-item-label">Bestätigt</div>
          </div>
          <div className="summary-item">
            <div className="summary-item-value">{scopedEntries.reduce((sum, entry) => sum + (entry.photos?.length || 0), 0)}</div>
            <div className="summary-item-label">Fotos enthalten</div>
          </div>
        </div>

        <Card>
          <div className="inline-actions">
            <Btn onClick={onExportPrint}>Druckvorlage exportieren</Btn>
            <Btn variant="outline" onClick={onExportCsv}>CSV exportieren</Btn>
          </div>
        </Card>

        <div className="trust-note">
          <strong>Hinweis:</strong> Jeder Eintrag wird mit SHA-256-Prüfsumme exportiert. Für sensible Fälle empfiehlt sich ein regelmäßiger Export an einen sicheren Ort außerhalb des Geräts.
        </div>
      </div>
    </div>
  );
}

export function SettingsScreen({ parentA, parentB, setParentA, setParentB, onSave, entries, onClearData, storageNotice, browserVaultAction }) {
  return (
    <div className="app-section">
      <div className="section-head">
        <h1 className="view-heading">Ihre Daten sollen sich geordnet und sicher anfühlen.</h1>
        <p className="view-copy">Hier pflegen Sie Namen, behalten den lokalen Speicher im Blick und verwalten den Schutz der App im Browser.</p>
      </div>

      <div className="settings-stack">
        {storageNotice ? (
          <div className="storage-banner">
            <div className="mini-note"><strong>Speicherstatus:</strong> {storageNotice}</div>
            {browserVaultAction}
          </div>
        ) : null}
        <SettingsView
          parentA={parentA}
          parentB={parentB}
          setParentA={setParentA}
          setParentB={setParentB}
          onSave={onSave}
          entries={entries}
          onClearData={onClearData}
        />
      </div>
    </div>
  );
}
