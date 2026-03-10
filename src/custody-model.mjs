import { DATA_VERSION } from "./custody-constants.mjs";

function pad2(value) {
  return String(value).padStart(2, "0");
}

function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortKeys(value[key]);
        return acc;
      }, {});
  }
  return value;
}

function getDatePartsForTimeZone(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(date).reduce((acc, part) => {
    if (part.type !== "literal") {
      acc[part.type] = part.value;
    }
    return acc;
  }, {});

  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 11);
}

export function getLocalTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function parseLocalDateTime(dateValue, timeValue = "12:00") {
  const [year, month, day] = dateValue.split("-").map(Number);
  const [hours, minutes] = timeValue.split(":").map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0).toISOString();
}

export function deriveCapturedPartsFromIso(iso, timeZone = getLocalTimeZone()) {
  if (!iso) {
    const now = new Date();
    const parts = getDatePartsForTimeZone(now, timeZone);
    return { capturedDate: parts.date, capturedTime: parts.time, capturedTimezone: timeZone };
  }

  const parts = getDatePartsForTimeZone(new Date(iso), timeZone);
  return {
    capturedDate: parts.date,
    capturedTime: parts.time,
    capturedTimezone: timeZone,
  };
}

export function formatDateFromParts(dateValue) {
  if (!dateValue) return "";
  const [year, month, day] = dateValue.split("-");
  return `${day}.${month}.${year}`;
}

export function formatTimeFromParts(timeValue) {
  return timeValue || "";
}

export function formatEntryDate(entry) {
  return formatDateFromParts(entry.capturedDate);
}

export function formatEntryTime(entry) {
  return formatTimeFromParts(entry.capturedTime);
}

export function formatEntryDateTime(entry) {
  const date = formatEntryDate(entry);
  const time = formatEntryTime(entry);
  return [date, time].filter(Boolean).join(", ");
}

export function formatIsoDate(iso) {
  return new Date(iso).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatIsoTime(iso) {
  return new Date(iso).toLocaleTimeString("de-DE", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatIsoDateTime(iso) {
  return `${formatIsoDate(iso)}, ${formatIsoTime(iso)}`;
}

export function getEntrySortValue(entry) {
  if (entry.capturedDate) {
    return `${entry.capturedDate}T${entry.capturedTime || "00:00"}:00`;
  }
  return entry.date || "";
}

export function compareEntries(a, b, sort = "desc") {
  const aValue = getEntrySortValue(a);
  const bValue = getEntrySortValue(b);
  if (aValue === bValue) return 0;
  if (sort === "desc") {
    return aValue < bValue ? 1 : -1;
  }
  return aValue > bValue ? 1 : -1;
}

export function entryMatchesDateRange(entry, dateFrom, dateTo) {
  const capturedDate = entry.capturedDate || "";
  if (dateFrom && capturedDate < dateFrom) return false;
  if (dateTo && capturedDate > dateTo) return false;
  return true;
}

export function entryIsInCurrentMonth(entry, now = new Date()) {
  if (!entry.capturedDate) return false;
  const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  return entry.capturedDate.startsWith(month);
}

export function normalizeEntry(entry) {
  const fallbackParts = deriveCapturedPartsFromIso(entry.date, entry.capturedTimezone || getLocalTimeZone());
  return {
    ...entry,
    schemaVersion: DATA_VERSION,
    photos: Array.isArray(entry.photos) ? entry.photos : [],
    capturedDate: entry.capturedDate || fallbackParts.capturedDate,
    capturedTime: entry.capturedTime || fallbackParts.capturedTime,
    capturedTimezone: entry.capturedTimezone || fallbackParts.capturedTimezone,
    severity: Number.isInteger(entry.severity) ? entry.severity : 0,
  };
}

export function createEntryDraft({
  editEntry,
  category,
  title,
  description,
  severity,
  persons,
  location,
  amount,
  capturedDate,
  capturedTime,
  photos,
  author,
  exchangeFrom,
  exchangeTo,
}) {
  const now = new Date();
  const normalized = normalizeEntry({
    ...editEntry,
    id: editEntry?.id || generateId(),
    category,
    title: title.trim(),
    description: description.trim(),
    severity,
    persons: persons.trim(),
    location: location.trim(),
    amount: amount !== "" ? Number.parseFloat(amount) : null,
    date: capturedDate ? parseLocalDateTime(capturedDate, capturedTime || "12:00") : editEntry?.date || now.toISOString(),
    createdAt: editEntry?.createdAt || now.toISOString(),
    modifiedAt: now.toISOString(),
    photos,
    author: author.trim(),
    exchangeFrom: category === "exchange" ? exchangeFrom.trim() : "",
    exchangeTo: category === "exchange" ? exchangeTo.trim() : "",
    confirmedAt: editEntry?.confirmedAt || null,
    confirmedBy: editEntry?.confirmedBy || "",
    capturedDate: capturedDate || editEntry?.capturedDate || deriveCapturedPartsFromIso(now.toISOString()).capturedDate,
    capturedTime: capturedTime || editEntry?.capturedTime || deriveCapturedPartsFromIso(now.toISOString()).capturedTime,
    capturedTimezone: editEntry?.capturedTimezone || getLocalTimeZone(),
  });

  return normalized;
}

function canonicalizeEntry(entry) {
  const normalized = normalizeEntry(entry);
  const { integrity, hash, ...rest } = normalized;
  return sortKeys(rest);
}

export async function computeIntegrity(entry) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("SHA-256 ist in dieser Umgebung nicht verfügbar.");
  }

  const payload = JSON.stringify(canonicalizeEntry(entry));
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(payload));
  const sha256 = Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();

  return {
    version: "sha256-v1",
    sha256,
  };
}

export async function withIntegrity(entry) {
  const normalized = normalizeEntry(entry);
  const integrity = await computeIntegrity(normalized);
  return {
    ...normalized,
    integrity,
    hash: integrity.sha256,
  };
}

export async function migrateEntries(entries = []) {
  let changed = false;
  const migratedEntries = [];

  for (const entry of entries) {
    const nextEntry = await withIntegrity(entry);
    migratedEntries.push(nextEntry);
    if (JSON.stringify(nextEntry) !== JSON.stringify(entry)) {
      changed = true;
    }
  }

  return { entries: migratedEntries, changed };
}
