import { CATEGORIES, SEVERITY, SEV_COLORS } from "./custody-constants.mjs";
import {
  compareEntries,
  formatEntryDate,
  formatEntryDateTime,
  formatIsoDateTime,
} from "./custody-model.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeCsv(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function filterAndSortEntries(entries, filterCat) {
  const filtered = filterCat === "all" ? entries : entries.filter(entry => entry.category === filterCat);
  return [...filtered].sort((a, b) => compareEntries(a, b, "asc"));
}

function getCategoryLabel(categoryId) {
  return CATEGORIES.find(category => category.id === categoryId)?.label || categoryId;
}

function buildFilename(prefix, extension) {
  return `${prefix}_${new Date().toISOString().slice(0, 10)}.${extension}`;
}

export function buildHtmlExport(entries, { filterCat, parentA, parentB }) {
  const sorted = filterAndSortEntries(entries, filterCat);
  const payments = sorted.filter(entry => entry.category === "payment" && entry.amount);
  const totalPayments = payments.reduce((sum, entry) => sum + entry.amount, 0);

  let html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Sorgerechts-Dokumentation</title>
<style>
@page { size: A4; margin: 20mm 18mm 25mm 18mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 10pt; color: #1e293b; line-height: 1.5; }
.header { border-bottom: 2px solid #3b82f6; padding-bottom: 12px; margin-bottom: 20px; }
.header h1 { font-size: 18pt; color: #1e293b; margin-bottom: 2px; }
.header .sub { font-size: 9pt; color: #64748b; }
.meta-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 9pt; }
.meta-table td { padding: 4px 10px; border: 1px solid #e2e8f0; }
.meta-table td:first-child { background: #f8fafc; font-weight: 600; width: 160px; color: #475569; }
.cat-header { background: #f1f5f9; padding: 8px 12px; font-weight: 700; font-size: 11pt; color: #334155;
  border-left: 4px solid #3b82f6; margin: 16px 0 10px; page-break-after: avoid; }
.entry { border: 1px solid #e2e8f0; border-radius: 4px; padding: 10px 14px; margin-bottom: 8px; page-break-inside: avoid; }
.entry-title { font-weight: 700; font-size: 10.5pt; color: #1e293b; margin-bottom: 4px; }
.entry-meta { font-size: 8pt; color: #94a3b8; margin-bottom: 4px; }
.entry-desc { font-size: 9.5pt; color: #475569; margin: 6px 0; white-space: pre-wrap; }
.entry-hash { font-size: 7.5pt; color: #cbd5e1; font-family: 'Courier New', monospace; margin-top: 6px;
  padding-top: 4px; border-top: 1px solid #f1f5f9; word-break: break-all; }
.badge { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 8pt; font-weight: 600; margin-right: 4px; }
.summary { border: 2px solid #10b981; border-radius: 6px; padding: 14px; margin-top: 20px; }
.summary h3 { color: #10b981; font-size: 11pt; margin-bottom: 8px; }
.footer { margin-top: 30px; padding-top: 10px; border-top: 1px solid #e2e8f0;
  font-size: 7.5pt; color: #94a3b8; text-align: center; }
.confirmed { background: #f0fdf4; border-color: #bbf7d0; }
.photo-row { display: flex; gap: 6px; margin: 6px 0; flex-wrap: wrap; }
.photo-row img { width: 80px; height: 60px; object-fit: cover; border-radius: 4px; border: 1px solid #e2e8f0; }
</style></head><body>
<div class="header">
  <h1>Sorgerechts-Dokumentation</h1>
  <div class="sub">Druckvorlage zur Beweissicherung</div>
</div>
<table class="meta-table">
  <tr><td>Exportdatum</td><td>${escapeHtml(formatIsoDateTime(new Date().toISOString()))}</td></tr>
  <tr><td>Anzahl Einträge</td><td>${sorted.length}</td></tr>
  ${sorted.length > 0 ? `<tr><td>Zeitraum</td><td>${escapeHtml(formatEntryDate(sorted[0]))} &ndash; ${escapeHtml(formatEntryDate(sorted[sorted.length - 1]))}</td></tr>` : ""}
  <tr><td>Kategorie</td><td>${escapeHtml(filterCat === "all" ? "Alle Kategorien" : getCategoryLabel(filterCat))}</td></tr>
  ${parentA ? `<tr><td>Elternteil A</td><td>${escapeHtml(parentA)}</td></tr>` : ""}
  ${parentB ? `<tr><td>Elternteil B</td><td>${escapeHtml(parentB)}</td></tr>` : ""}
</table>`;

  const entriesByCategory = {};
  sorted.forEach(entry => {
    if (!entriesByCategory[entry.category]) {
      entriesByCategory[entry.category] = [];
    }
    entriesByCategory[entry.category].push(entry);
  });

  Object.keys(entriesByCategory).forEach(categoryId => {
    const category = CATEGORIES.find(item => item.id === categoryId);
    html += `<div class="cat-header" style="border-color:${category?.color}">${escapeHtml(category?.icon || "")} ${escapeHtml(category?.label?.toUpperCase() || categoryId)} (${entriesByCategory[categoryId].length})</div>`;

    entriesByCategory[categoryId].forEach(entry => {
      const isConfirmed = entry.confirmedAt ? " confirmed" : "";
      const checksum = entry.integrity?.sha256 || entry.hash || "";
      html += `<div class="entry${isConfirmed}">
        <div class="entry-title">${escapeHtml(entry.title)}</div>
        <div class="entry-meta">
          ${escapeHtml(formatEntryDateTime(entry))}
          ${entry.location ? ` &middot; ${escapeHtml(entry.location)}` : ""}
          ${entry.author ? ` &middot; ${escapeHtml(entry.author)}` : ""}
          ${entry.amount != null ? ` &middot; <strong>${escapeHtml(entry.category === "payment" ? `€ ${entry.amount.toFixed(2)}` : `${entry.amount} km`)}</strong>` : ""}
        </div>
        <div style="margin:4px 0;">
          <span class="badge" style="background:${category?.color}15;color:${category?.color}">${escapeHtml(category?.label || categoryId)}</span>
          <span class="badge" style="background:${SEV_COLORS[entry.severity]}15;color:${SEV_COLORS[entry.severity]}">${escapeHtml(SEVERITY[entry.severity])}</span>
          ${entry.confirmedAt ? '<span class="badge" style="background:#d1fae5;color:#10b981">Bestätigt</span>' : ""}
        </div>
        ${entry.description ? `<div class="entry-desc">${escapeHtml(entry.description)}</div>` : ""}
        ${entry.exchangeFrom ? `<div style="font-size:9pt;color:#475569;">Übergabe: <strong>${escapeHtml(entry.exchangeFrom)}</strong> an <strong>${escapeHtml(entry.exchangeTo)}</strong></div>` : ""}
        ${entry.persons ? `<div style="font-size:9pt;color:#475569;">Beteiligte: ${escapeHtml(entry.persons)}</div>` : ""}
        ${entry.photos?.length > 0 ? `<div class="photo-row">${entry.photos.map(photo => `<img src="${escapeHtml(photo.data)}" alt="${escapeHtml(photo.name || "Foto")}" />`).join("")}</div>` : ""}
        <div class="entry-hash">ID: ${escapeHtml(entry.id)} | Erfasst: ${escapeHtml(formatIsoDateTime(entry.createdAt))}${entry.modifiedAt !== entry.createdAt ? ` | Geändert: ${escapeHtml(formatIsoDateTime(entry.modifiedAt))}` : ""}${entry.confirmedAt ? ` | Bestätigt: ${escapeHtml(formatIsoDateTime(entry.confirmedAt))}` : ""} | Prüfsumme: ${escapeHtml(checksum)}</div>
      </div>`;
    });
  });

  if (payments.length > 0) {
    html += `<div class="summary"><h3>Zahlungsübersicht</h3>
      <p>Anzahl: <strong>${payments.length}</strong> &middot; Gesamtbetrag: <strong>€ ${totalPayments.toFixed(2)}</strong></p></div>`;
  }

  html += `<div class="footer">
    Automatisch erstellte Druckvorlage &middot; Jeder Eintrag enthält eine SHA-256-Prüfsumme &middot;
    Änderungen werden über abweichende Prüfsummen nachvollziehbar &middot; Export erstellt am ${escapeHtml(formatIsoDateTime(new Date().toISOString()))}
  </div></body></html>`;

  return {
    filename: buildFilename("Sorgerecht_Druckvorlage", "html"),
    mimeType: "text/html;charset=utf-8",
    content: html,
  };
}

export function buildCsvExport(entries, { filterCat }) {
  const sorted = filterAndSortEntries(entries, filterCat);
  const header = [
    "Datum",
    "Uhrzeit",
    "Zeitzone",
    "Kategorie",
    "Betreff",
    "Beschreibung",
    "Prioritaet",
    "Beteiligte",
    "Ort",
    "Betrag_km",
    "Erfasser",
    "Von",
    "An",
    "Bestaetigt",
    "Erstellt",
    "Geaendert",
    "Pruefsumme",
  ].join(";");

  const rows = sorted.map(entry => {
    const category = CATEGORIES.find(item => item.id === entry.category);
    return [
      escapeCsv(entry.capturedDate),
      escapeCsv(entry.capturedTime),
      escapeCsv(entry.capturedTimezone),
      escapeCsv(category?.label || entry.category),
      escapeCsv(entry.title),
      escapeCsv(entry.description || ""),
      escapeCsv(SEVERITY[entry.severity]),
      escapeCsv(entry.persons || ""),
      escapeCsv(entry.location || ""),
      escapeCsv(entry.amount ?? ""),
      escapeCsv(entry.author || ""),
      escapeCsv(entry.exchangeFrom || ""),
      escapeCsv(entry.exchangeTo || ""),
      escapeCsv(entry.confirmedAt ? formatIsoDateTime(entry.confirmedAt) : ""),
      escapeCsv(entry.createdAt ? formatIsoDateTime(entry.createdAt) : ""),
      escapeCsv(entry.modifiedAt ? formatIsoDateTime(entry.modifiedAt) : ""),
      escapeCsv(entry.integrity?.sha256 || entry.hash || ""),
    ].join(";");
  });

  return {
    filename: buildFilename("Sorgerecht", "csv"),
    mimeType: "text/csv;charset=utf-8",
    content: [header, ...rows].join("\n"),
  };
}
