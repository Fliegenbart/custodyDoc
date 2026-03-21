import { useRef, useState } from "react";

import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Capacitor } from "@capacitor/core";

import { CATEGORIES, SEVERITY, SEV_COLORS } from "../custody-constants.mjs";
import {
  createEntryDraft,
  deriveCapturedPartsFromIso,
  formatEntryDateTime,
  formatIsoDateTime,
  getLocalTimeZone,
} from "../custody-model.mjs";
import { Badge, Btn, Card } from "./base.jsx";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`"${file.name}" konnte nicht gelesen werden.`));
    reader.readAsDataURL(file);
  });
}

function estimateDataUrlSize(dataUrl) {
  const base64 = dataUrl.split(",")[1] || "";
  return Math.ceil((base64.length * 3) / 4);
}

function createPhotoRecord({ data, name }) {
  return {
    id: globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    data,
    name,
    addedAt: new Date().toISOString(),
  };
}

export function PhotoAttachments({ photos = [], onChange, readOnly = false, onMessage }) {
  const fileRef = useRef(null);

  function appendPhotos(nextPhotos) {
    if (nextPhotos.length) {
      onChange([...photos, ...nextPhotos]);
    }
  }

  async function handleAdd(event) {
    const input = event.target;
    const files = Array.from(input.files || []);
    if (!files.length) return;

    const messages = [];
    const validFiles = [];

    files.forEach(file => {
      if (!file.type.startsWith("image/")) {
        messages.push(`"${file.name}" ist kein Bild und wurde übersprungen.`);
        return;
      }
      if (file.size > 2 * 1024 * 1024) {
        messages.push(`"${file.name}" ist größer als 2 MB und wurde übersprungen.`);
        return;
      }
      validFiles.push(file);
    });

    const remainingSlots = Math.max(0, 5 - photos.length);
    if (validFiles.length > remainingSlots) {
      messages.push(`Es werden maximal 5 Fotos gespeichert. ${validFiles.length - remainingSlots} Datei(en) wurden ausgelassen.`);
    }

    try {
      const nextPhotos = await Promise.all(
        validFiles.slice(0, remainingSlots).map(async file => createPhotoRecord({
          data: await readFileAsDataUrl(file),
          name: file.name,
        }))
      );
      appendPhotos(nextPhotos);
    } catch (error) {
      messages.push(error.message || "Mindestens ein Bild konnte nicht gelesen werden.");
    }

    if (messages.length) {
      onMessage?.(messages.join(" "));
    }

    input.value = "";
  }

  async function handleNativePhoto(source) {
    const remainingSlots = Math.max(0, 5 - photos.length);
    if (remainingSlots <= 0) {
      onMessage?.("Es können maximal 5 Fotos pro Eintrag gespeichert werden.");
      return;
    }

    try {
      const photo = await Camera.getPhoto({
        source,
        quality: 80,
        resultType: CameraResultType.DataUrl,
        allowEditing: false,
      });

      if (!photo.dataUrl) {
        onMessage?.("Das Foto konnte nicht übernommen werden.");
        return;
      }

      if (estimateDataUrlSize(photo.dataUrl) > 2 * 1024 * 1024) {
        onMessage?.("Das ausgewählte Foto ist größer als 2 MB. Bitte wählen Sie ein kleineres Bild.");
        return;
      }

      appendPhotos([
        createPhotoRecord({
          data: photo.dataUrl,
          name: photo.format ? `foto.${photo.format}` : "foto.jpg",
        }),
      ]);
    } catch (error) {
      if (error?.message?.toLowerCase().includes("cancel")) return;
      onMessage?.(error.message || "Der Kamerazugriff ist fehlgeschlagen.");
    }
  }

  function handleRemove(id) {
    onChange(photos.filter(photo => photo.id !== id));
  }

  return (
    <div className="field" style={{ gap: 12 }}>
      {photos.length ? (
        <div className="photos-grid">
          {photos.map(photo => (
            <div key={photo.id} className="photo-thumb">
              <img src={photo.data} alt={photo.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              {!readOnly ? (
                <button type="button" className="photo-remove" onClick={() => handleRemove(photo.id)}>
                  ×
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      {!readOnly && photos.length < 5 ? (
        <div className="photo-actions">
          <Btn variant="outline" onClick={() => handleNativePhoto(CameraSource.Camera)}>Kamera</Btn>
          <Btn variant="outline" onClick={() => handleNativePhoto(CameraSource.Photos)}>Mediathek</Btn>
          <Btn variant="ghost" onClick={() => fileRef.current?.click()}>{Capacitor.isNativePlatform() ? "Datei" : "Dateien wählen"}</Btn>
        </div>
      ) : null}

      {!readOnly ? (
        <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleAdd} style={{ display: "none" }} />
      ) : null}
    </div>
  );
}

function ExchangeConfirmation({ entry, onConfirm }) {
  if (entry.category !== "exchange") return null;

  return (
    <div className="trust-note" style={{ background: entry.confirmedAt ? "rgba(37, 122, 88, 0.1)" : "rgba(184, 140, 46, 0.1)", color: "var(--text)" }}>
      {entry.confirmedAt ? (
        <div>Übergabe bestätigt am {formatIsoDateTime(entry.confirmedAt)} von {entry.confirmedBy || "–"}.</div>
      ) : (
        <div className="inline-actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span>Noch nicht bestätigt.</span>
          <Btn onClick={() => onConfirm(entry)}>Bestätigen</Btn>
        </div>
      )}
    </div>
  );
}

export function EntryForm({ onSave, editEntry, onCancel, parentA, parentB, initialCategory = "exchange", onMessage }) {
  const seedCategory = editEntry?.category || initialCategory;
  const defaultCaptured = deriveCapturedPartsFromIso(new Date().toISOString(), editEntry?.capturedTimezone || getLocalTimeZone());

  const [category, setCategory] = useState(seedCategory);
  const [title, setTitle] = useState(editEntry?.title || "");
  const [description, setDescription] = useState(editEntry?.description || "");
  const [severity, setSeverity] = useState(editEntry?.severity ?? 0);
  const [persons, setPersons] = useState(editEntry?.persons || "");
  const [location, setLocation] = useState(editEntry?.location || "");
  const [amount, setAmount] = useState(editEntry?.amount ?? "");
  const [capturedDate, setCapturedDate] = useState(editEntry?.capturedDate || defaultCaptured.capturedDate);
  const [capturedTime, setCapturedTime] = useState(editEntry?.capturedTime || defaultCaptured.capturedTime);
  const [photos, setPhotos] = useState(editEntry?.photos || []);
  const [author, setAuthor] = useState(editEntry?.author || parentA || "");
  const [exchangeFrom, setExchangeFrom] = useState(editEntry?.exchangeFrom || parentA || "");
  const [exchangeTo, setExchangeTo] = useState(editEntry?.exchangeTo || parentB || "");
  const [saving, setSaving] = useState(false);

  const categoryObject = CATEGORIES.find(item => item.id === category);

  async function submit() {
    if (!title.trim()) {
      onMessage?.("Bitte einen Betreff eintragen.");
      return;
    }

    if ((category === "payment" || category === "drive") && amount !== "") {
      const parsedAmount = Number.parseFloat(amount);
      if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
        onMessage?.("Betrag oder Kilometer müssen eine gültige positive Zahl sein.");
        return;
      }
    }

    setSaving(true);
    try {
      const entry = createEntryDraft({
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
      });

      await onSave(entry);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="form-shell">
      <div className="form-header">
        <div>
          <h2 className="form-title">{editEntry ? "Eintrag bearbeiten" : "Vorgang erfassen"}</h2>
          <p className="mini-note">Zeitzone der Erfassung: {editEntry?.capturedTimezone || getLocalTimeZone()}</p>
        </div>
        <Badge color={categoryObject.color} filled>{categoryObject.icon} {categoryObject.label}</Badge>
      </div>

      <div className="chip-row">
        {CATEGORIES.map(item => (
          <button
            key={item.id}
            type="button"
            className={`chip${category === item.id ? " is-active" : ""}`}
            style={category === item.id ? { borderColor: `${item.color}44`, color: item.color } : undefined}
            onClick={() => setCategory(item.id)}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="field-grid">
        <div className="field is-wide">
          <label className="field-label">Betreff *</label>
          <input value={title} onChange={event => setTitle(event.target.value)} placeholder="Kurzbeschreibung des Vorgangs" />
        </div>

        <div className="field is-wide">
          <label className="field-label">Beschreibung</label>
          <textarea value={description} onChange={event => setDescription(event.target.value)} rows={4} placeholder="Detaillierte Beschreibung, Beobachtungen, Kontext..." />
        </div>

        {category === "exchange" ? (
          <>
            <div className="field">
              <label className="field-label">Übergabe von</label>
              <input value={exchangeFrom} onChange={event => setExchangeFrom(event.target.value)} placeholder="Elternteil A" />
            </div>
            <div className="field">
              <label className="field-label">Übergabe an</label>
              <input value={exchangeTo} onChange={event => setExchangeTo(event.target.value)} placeholder="Elternteil B" />
            </div>
          </>
        ) : null}

        <div className="field">
          <label className="field-label">Erfasst durch</label>
          <input value={author} onChange={event => setAuthor(event.target.value)} placeholder="Ihr Name" />
        </div>

        <div className="field">
          <label className="field-label">Beteiligte Personen</label>
          <input value={persons} onChange={event => setPersons(event.target.value)} placeholder="z. B. Kind, Großeltern" />
        </div>

        <div className="field">
          <label className="field-label">Ort</label>
          <input value={location} onChange={event => setLocation(event.target.value)} placeholder="z. B. Wohnung oder Schule" />
        </div>

        {(category === "payment" || category === "drive") ? (
          <div className="field">
            <label className="field-label">{category === "payment" ? "Betrag (€)" : "Kilometer"}</label>
            <input type="number" min="0" step="0.01" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" />
          </div>
        ) : null}

        <div className="field">
          <label className="field-label">Datum</label>
          <input type="date" value={capturedDate} onChange={event => setCapturedDate(event.target.value)} />
        </div>

        <div className="field">
          <label className="field-label">Uhrzeit</label>
          <input type="time" value={capturedTime} onChange={event => setCapturedTime(event.target.value)} />
        </div>

        <div className="field is-wide">
          <label className="field-label">Priorität</label>
          <div className="chip-row">
            {SEVERITY.map((label, index) => (
              <button
                key={label}
                type="button"
                className={`chip${severity === index ? " is-active" : ""}`}
                style={severity === index ? { color: SEV_COLORS[index], borderColor: `${SEV_COLORS[index]}55` } : undefined}
                onClick={() => setSeverity(index)}
              >
                <span>{index === 2 ? "🔴" : index === 1 ? "🟡" : "⚪"}</span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field is-wide">
          <label className="field-label">Fotos</label>
          <PhotoAttachments photos={photos} onChange={setPhotos} onMessage={onMessage} />
        </div>
      </div>

      <div className="inline-actions" style={{ justifyContent: "flex-end" }}>
        {onCancel ? <Btn variant="outline" onClick={onCancel}>Abbrechen</Btn> : null}
        <Btn color={categoryObject.color} disabled={!title.trim() || saving} onClick={submit}>
          {saving ? "Speichert..." : editEntry ? "Speichern" : "Eintrag erfassen"}
        </Btn>
      </div>
    </Card>
  );
}

export function EntryCard({ entry, onEdit, onDelete, onConfirm }) {
  const [open, setOpen] = useState(false);
  const category = CATEGORIES.find(item => item.id === entry.category);
  const checksum = entry.integrity?.sha256 || entry.hash;

  return (
    <article className={`entry-shell${open ? " is-open" : ""}`}>
      <div className="entry-header">
        <button type="button" onClick={() => setOpen(current => !current)} style={{ all: "unset", cursor: "pointer", flex: 1 }}>
          <div className="entry-main">
            <div className="badge-row">
              <Badge color={category?.color}>{category?.icon} {category?.label}</Badge>
              {entry.severity > 0 ? <Badge color={SEV_COLORS[entry.severity]}>{SEVERITY[entry.severity]}</Badge> : null}
              {entry.confirmedAt ? <Badge color="#257a58" filled>Bestätigt</Badge> : null}
              {entry.photos?.length > 0 ? <Badge color="#6d7b80">{entry.photos.length} Fotos</Badge> : null}
            </div>
            <h3 className="entry-title">{entry.title}</h3>
            <div className="entry-meta">
              <span>{formatEntryDateTime(entry)}</span>
              {entry.location ? <span>{entry.location}</span> : null}
              {entry.amount != null ? <span>{entry.category === "payment" ? `€ ${entry.amount.toFixed(2)}` : `${entry.amount} km`}</span> : null}
              {entry.author ? <span>{entry.author}</span> : null}
            </div>
          </div>
        </button>

        <div className="entry-actions">
          <button type="button" className="icon-button" onClick={() => onEdit(entry)} aria-label="Bearbeiten">✏️</button>
          <button type="button" className="icon-button" onClick={() => onDelete(entry)} aria-label="Löschen">🗑️</button>
        </div>
      </div>

      {open ? (
        <div className="entry-expanded">
          {entry.description ? <p className="mini-note" style={{ margin: 0 }}>{entry.description}</p> : null}
          {entry.exchangeFrom ? <div className="mini-note">Übergabe: <strong>{entry.exchangeFrom}</strong> → <strong>{entry.exchangeTo}</strong></div> : null}
          {entry.persons ? <div className="mini-note">Beteiligte: <strong>{entry.persons}</strong></div> : null}
          {entry.photos?.length ? <PhotoAttachments photos={entry.photos} onChange={() => {}} readOnly /> : null}
          <ExchangeConfirmation entry={entry} onConfirm={onConfirm} />
          <div className="metadata-strip">
            <span>ID: {entry.id}</span>
            <span>Erfasst: {formatIsoDateTime(entry.createdAt)}</span>
            {entry.modifiedAt !== entry.createdAt ? <span>Geändert: {formatIsoDateTime(entry.modifiedAt)}</span> : null}
            {entry.confirmedAt ? <span>Bestätigt: {formatIsoDateTime(entry.confirmedAt)}</span> : null}
            <span>Prüfsumme: {checksum}</span>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function SettingsView({ parentA, parentB, setParentA, setParentB, onSave, entries, onClearData }) {
  return (
    <div className="settings-grid">
      <Card>
        <h2 className="section-title" style={{ fontSize: "2.2rem", marginTop: 0 }}>Elternteile</h2>
        <p className="mini-note">Die Namen werden in neue Einträge und Export-Kopfzeilen übernommen.</p>
        <div className="field-grid" style={{ marginTop: 18 }}>
          <div className="field">
            <label className="field-label">Elternteil A</label>
            <input value={parentA} onChange={event => setParentA(event.target.value)} placeholder="Ihr Name" />
          </div>
          <div className="field">
            <label className="field-label">Elternteil B</label>
            <input value={parentB} onChange={event => setParentB(event.target.value)} placeholder="Name des anderen Elternteils" />
          </div>
        </div>
        <div className="inline-actions" style={{ marginTop: 18 }}>
          <Btn onClick={onSave}>Speichern</Btn>
        </div>
      </Card>

      <div className="settings-stack">
        <Card>
          <h3 style={{ marginTop: 0 }}>Überblick</h3>
          <div className="mini-note" style={{ display: "grid", gap: 8 }}>
            {CATEGORIES.map(category => {
              const count = entries.filter(entry => entry.category === category.id).length;
              return <div key={category.id}>{category.label}: <strong>{count}</strong></div>;
            })}
            <div>Fotos gesamt: <strong>{entries.reduce((sum, entry) => sum + (entry.photos?.length || 0), 0)}</strong></div>
            <div>Bestätigte Übergaben: <strong>{entries.filter(entry => entry.confirmedAt).length}</strong></div>
          </div>
        </Card>

        <Card className="settings-danger">
          <h3 style={{ marginTop: 0, color: "var(--danger)" }}>Gefahrenzone</h3>
          <p className="mini-note">Alle Daten werden lokal und unwiderruflich gelöscht. Vorher am besten exportieren.</p>
          <Btn variant="danger" onClick={onClearData}>Alle Daten löschen</Btn>
        </Card>
      </div>
    </div>
  );
}
