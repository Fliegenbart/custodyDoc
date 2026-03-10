import { Preferences } from "@capacitor/preferences";

import { STORAGE_KEYS } from "./custody-constants.mjs";

async function readFromCapacitorPreferences(key) {
  const result = await Preferences.get({ key });
  return parseJson(result.value || null);
}

async function writeToCapacitorPreferences(key, value) {
  await Preferences.set({ key, value: JSON.stringify(value) });
}

function parseJson(rawValue) {
  if (!rawValue) return null;
  try {
    return JSON.parse(rawValue);
  } catch {
    return null;
  }
}

async function readFromWindowStorage(key) {
  const result = await window.storage.get(key);
  return parseJson(result?.value || null);
}

async function writeToWindowStorage(key, value) {
  await window.storage.set(key, JSON.stringify(value));
}

function readFromLocalStorage(key) {
  return parseJson(window.localStorage.getItem(key));
}

function writeToLocalStorage(key, value) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function getAvailableBackends() {
  const backends = [];
  backends.push("capacitor.preferences");
  if (typeof window !== "undefined" && window.storage?.get && window.storage?.set) {
    backends.push("window.storage");
  }
  if (typeof window !== "undefined" && window.localStorage) {
    backends.push("localStorage");
  }
  return backends;
}

async function readJson(key, legacyKeys = []) {
  const backends = getAvailableBackends();
  const keys = [key, ...legacyKeys];
  let lastError = null;

  for (const backend of backends) {
    for (const candidateKey of keys) {
      try {
        let value;
        if (backend === "capacitor.preferences") {
          value = await readFromCapacitorPreferences(candidateKey);
        } else if (backend === "window.storage") {
          value = await readFromWindowStorage(candidateKey);
        } else {
          value = readFromLocalStorage(candidateKey);
        }

        if (value != null) {
          return {
            ok: true,
            data: value,
            backend,
            legacyKeyUsed: candidateKey !== key,
          };
        }
      } catch (error) {
        lastError = error;
      }
    }
  }

  if (!backends.length) {
    return {
      ok: false,
      data: null,
      backend: "none",
      error: "Kein Browser-Speicher verfügbar.",
    };
  }

  return {
    ok: !lastError,
    data: null,
    backend: backends[0],
    error: lastError ? "Gespeicherte Daten konnten nicht gelesen werden." : null,
    legacyKeyUsed: false,
  };
}

async function writeJson(key, value) {
  const backends = getAvailableBackends();
  let lastError = null;

  for (const backend of backends) {
    try {
      if (backend === "capacitor.preferences") {
        await writeToCapacitorPreferences(key, value);
      } else if (backend === "window.storage") {
        await writeToWindowStorage(key, value);
      } else {
        writeToLocalStorage(key, value);
      }

      return {
        ok: true,
        backend,
        fallbackUsed: backend !== "window.storage" && backends.includes("window.storage"),
      };
    } catch (error) {
      lastError = error;
    }
  }

  return {
    ok: false,
    backend: backends[0] || "none",
    error: lastError ? "Daten konnten nicht gespeichert werden." : "Kein Browser-Speicher verfügbar.",
    fallbackUsed: false,
  };
}

export async function loadEntries() {
  return readJson(STORAGE_KEYS.entries, [STORAGE_KEYS.legacyEntries]);
}

export async function saveEntries(entries) {
  return writeJson(STORAGE_KEYS.entries, entries);
}

export async function loadSettings() {
  return readJson(STORAGE_KEYS.settings);
}

export async function saveSettings(settings) {
  return writeJson(STORAGE_KEYS.settings, settings);
}
