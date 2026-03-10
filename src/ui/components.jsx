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

export function PhotoAttachments({ photos = [], onChange, readOnly, onMessage }) {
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
        validFiles.slice(0, remainingSlots).map(async file => ({
          ...createPhotoRecord({
            data: await readFileAsDataUrl(file),
            name: file.name,
          }),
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
      if (error?.message?.toLowerCase().includes("cancel")) {
        return;
      }
      onMessage?.(error.message || "Der Kamerazugriff ist fehlgeschlagen.");
    }
  }

  function handleRemove(id) {
    onChange(photos.filter(photo => photo.id !== id));
  }

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: readOnly ? 0 : 8 }}>
        {photos.map(photo => (
          <div key={photo.id} style={{ position: "relative", width: 72, height: 72, borderRadius: 10, overflow: "hidden", border: "1px solid #e2e8f0" }}>
            <img src={photo.data} alt={photo.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            {!readOnly && (
              <button type="button" onClick={() => handleRemove(photo.id)} style={{
                position: "absolute",
                top: 2,
                right: 2,
                width: 20,
                height: 20,
                borderRadius: "50%",
                background: "#ef444490",
                border: "none",
                color: "#fff",
                fontSize: 10,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}>✕</button>
            )}
          </div>
        ))}
      </div>
      {!readOnly && photos.length < 5 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" onClick={() => handleNativePhoto(CameraSource.Camera)} style={{
            padding: "8px 12px",
            borderRadius: 10,
            border: "1.5px solid #dbeafe",
            background: "linear-gradient(180deg, #eff6ff, #ffffff)",
            color: "#2563eb",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
          }}>
            📷 Kamera
          </button>
          <button type="button" onClick={() => handleNativePhoto(CameraSource.Photos)} style={{
            padding: "8px 12px",
            borderRadius: 10,
            border: "1.5px solid #e2e8f0",
            background: "#fff",
            color: "#475569",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
          }}>
            🖼 Mediathek
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} style={{
            padding: "8px 12px",
            borderRadius: 10,
            border: `1.5px dashed ${Capacitor.isNativePlatform() ? "#cbd5e1" : "#d1d5db"}`,
            background: "#fafafa",
            color: "#64748b",
            fontSize: 12,
            fontWeight: 700,
            cursor: "pointer",
          }}>
            📎 Datei
          </button>
        </div>
      )}
      {!readOnly && (
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleAdd}
          style={{ display: "none" }}
        />
      )}
    </div>
  );
}

function ExchangeConfirmation({ entry, onConfirm }) {
  if (entry.category !== "exchange") return null;
  const confirmed = entry.confirmedAt;

  return (
    <div style={{
      marginTop: 12,
      padding: "10px 14px",
      borderRadius: 10,
      background: confirmed ? "#10b98108" : "#f59e0b08",
      border: `1px solid ${confirmed ? "#10b98120" : "#f59e0b20"}`,
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 8,
    }}>
      <div style={{ fontSize: 12, color: confirmed ? "#10b981" : "#f59e0b" }}>
        {confirmed
          ? `✓ Übergabe bestätigt am ${formatIsoDateTime(entry.confirmedAt)} von ${entry.confirmedBy || "–"}`
          : "Übergabe noch nicht bestätigt"}
      </div>
      {!confirmed && (
        <Btn color="#10b981" variant="filled" onClick={() => onConfirm(entry)} style={{ padding: "6px 14px", fontSize: 11 }}>
          ✓ Bestätigen
        </Btn>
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
  const inputStyle = {
    width: "100%",
    padding: "10px 14px",
    background: "#f8fafc",
    border: "1.5px solid #e2e8f0",
    borderRadius: 10,
    color: "#1e293b",
    fontSize: 14,
    fontFamily: "var(--sans)",
    outline: "none",
    boxSizing: "border-box",
    transition: "border-color 0.2s",
  };
  const labelStyle = { fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, display: "block" };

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
    <Card style={{ marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
        <span style={{ fontSize: 24 }}>{categoryObject.icon}</span>
        <div>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "#1e293b" }}>
            {editEntry ? "Eintrag bearbeiten" : "Neuer Eintrag"}
          </h3>
          <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
            Zeitzone der Erfassung: {editEntry?.capturedTimezone || getLocalTimeZone()}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 20 }}>
        {CATEGORIES.map(item => (
          <button type="button" key={item.id} onClick={() => setCategory(item.id)} style={{
            padding: "7px 14px",
            borderRadius: 20,
            border: `1.5px solid ${category === item.id ? item.color : "#e2e8f0"}`,
            background: category === item.id ? item.color + "10" : "#fff",
            color: category === item.id ? item.color : "#94a3b8",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            transition: "all 0.15s",
          }}>{item.icon} {item.label}</button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={labelStyle}>Betreff *</label>
          <input value={title} onChange={event => setTitle(event.target.value)} placeholder="Kurzbeschreibung des Vorgangs" style={inputStyle} />
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={labelStyle}>Beschreibung</label>
          <textarea
            value={description}
            onChange={event => setDescription(event.target.value)}
            rows={3}
            placeholder="Detaillierte Beschreibung, Beobachtungen, Kontext..."
            style={{ ...inputStyle, resize: "vertical" }}
          />
        </div>

        {category === "exchange" && (
          <>
            <div>
              <label style={labelStyle}>Übergabe von</label>
              <input value={exchangeFrom} onChange={event => setExchangeFrom(event.target.value)} placeholder="Elternteil A" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Übergabe an</label>
              <input value={exchangeTo} onChange={event => setExchangeTo(event.target.value)} placeholder="Elternteil B" style={inputStyle} />
            </div>
          </>
        )}

        <div>
          <label style={labelStyle}>Erfasst durch</label>
          <input value={author} onChange={event => setAuthor(event.target.value)} placeholder="Ihr Name" style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>Beteiligte Personen</label>
          <input value={persons} onChange={event => setPersons(event.target.value)} placeholder="z.B. Kind, Großeltern" style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>Ort</label>
          <input value={location} onChange={event => setLocation(event.target.value)} placeholder="z.B. Wohnung, Schule" style={inputStyle} />
        </div>
        {(category === "payment" || category === "drive") && (
          <div>
            <label style={labelStyle}>{category === "payment" ? "Betrag (€)" : "Kilometer"}</label>
            <input type="number" step="0.01" min="0" value={amount} onChange={event => setAmount(event.target.value)} placeholder="0.00" style={inputStyle} />
          </div>
        )}
        <div>
          <label style={labelStyle}>Datum</label>
          <input type="date" value={capturedDate} onChange={event => setCapturedDate(event.target.value)} style={inputStyle} />
        </div>
        <div>
          <label style={labelStyle}>Uhrzeit</label>
          <input type="time" value={capturedTime} onChange={event => setCapturedTime(event.target.value)} style={inputStyle} />
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={labelStyle}>Priorität</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {SEVERITY.map((label, index) => (
              <button type="button" key={label} onClick={() => setSeverity(index)} style={{
                padding: "8px 18px",
                borderRadius: 20,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                border: `1.5px solid ${severity === index ? SEV_COLORS[index] : "#e2e8f0"}`,
                background: severity === index ? SEV_COLORS[index] + "10" : "#fff",
                color: severity === index ? SEV_COLORS[index] : "#94a3b8",
                transition: "all 0.15s",
              }}>{index === 2 ? "🔴" : index === 1 ? "🟡" : "⚪"} {label}</button>
            ))}
          </div>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <label style={labelStyle}>Fotos (max. 5, je max. 2 MB)</label>
          <PhotoAttachments photos={photos} onChange={setPhotos} onMessage={onMessage} />
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
        {onCancel && <Btn variant="outline" color="#94a3b8" onClick={onCancel}>Abbrechen</Btn>}
        <Btn color={categoryObject.color} disabled={!title.trim() || saving} onClick={submit}>
          {saving ? "Speichert..." : editEntry ? "💾 Speichern" : "✓ Eintrag erfassen"}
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
    <Card style={{
      marginBottom: 10,
      borderLeft: `4px solid ${category?.color || "#94a3b8"}`,
      cursor: "pointer",
      padding: "16px 20px",
    }} onClick={() => setOpen(current => !current)}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
            <Badge color={category?.color}>{category?.icon} {category?.label}</Badge>
            {entry.severity > 0 && <Badge color={SEV_COLORS[entry.severity]}>{SEVERITY[entry.severity]}</Badge>}
            {entry.confirmedAt && <Badge color="#10b981" filled>✓ Bestätigt</Badge>}
            {entry.photos?.length > 0 && <Badge color="#64748b">📷 {entry.photos.length}</Badge>}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#1e293b", marginBottom: 4 }}>{entry.title}</div>
          <div style={{ fontSize: 12, color: "#94a3b8", fontFamily: "var(--mono)", display: "flex", gap: 12, flexWrap: "wrap" }}>
            <span>📅 {formatEntryDateTime(entry)}</span>
            {entry.location && <span>📍 {entry.location}</span>}
            {entry.amount != null && (
              <span style={{ color: category?.color, fontWeight: 600 }}>
                {entry.category === "payment" ? `€ ${entry.amount.toFixed(2)}` : `${entry.amount} km`}
              </span>
            )}
            {entry.author && <span>✏️ {entry.author}</span>}
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, marginLeft: 10, flexShrink: 0 }} onClick={event => event.stopPropagation()}>
          <button type="button" onClick={() => onEdit(entry)} style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            border: "1px solid #e2e8f0",
            background: "#fff",
            color: "#64748b",
            cursor: "pointer",
            fontSize: 13,
          }}>✏️</button>
          <button type="button" onClick={() => onDelete(entry)} style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            border: "1px solid #fee2e2",
            background: "#fff",
            color: "#ef4444",
            cursor: "pointer",
            fontSize: 13,
          }}>🗑</button>
        </div>
      </div>

      {open && (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #f1f5f9" }} onClick={event => event.stopPropagation()}>
          {entry.description && <p style={{ margin: "0 0 10px", fontSize: 13, color: "#475569", lineHeight: 1.7 }}>{entry.description}</p>}
          {entry.exchangeFrom && (
            <div style={{ fontSize: 12, color: "#64748b", marginBottom: 4 }}>
              Übergabe: <strong style={{ color: "#3b82f6" }}>{entry.exchangeFrom}</strong> → <strong style={{ color: "#3b82f6" }}>{entry.exchangeTo}</strong>
            </div>
          )}
          {entry.persons && <div style={{ fontSize: 12, color: "#64748b", marginBottom: 8 }}>Beteiligte: <strong>{entry.persons}</strong></div>}
          {entry.photos?.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <PhotoAttachments photos={entry.photos} onChange={() => {}} readOnly />
            </div>
          )}
          <ExchangeConfirmation entry={entry} onConfirm={onConfirm} />
          <div style={{
            marginTop: 12,
            padding: "8px 12px",
            background: "#f8fafc",
            borderRadius: 8,
            fontFamily: "var(--mono)",
            fontSize: 10,
            color: "#94a3b8",
            display: "flex",
            gap: 14,
            flexWrap: "wrap",
          }}>
            <span>ID: {entry.id}</span>
            <span>Erfasst: {formatIsoDateTime(entry.createdAt)}</span>
            {entry.modifiedAt !== entry.createdAt && <span>Geändert: {formatIsoDateTime(entry.modifiedAt)}</span>}
            {entry.confirmedAt && <span>Bestätigt: {formatIsoDateTime(entry.confirmedAt)}</span>}
            <span>Prüfsumme: {checksum}</span>
          </div>
        </div>
      )}
    </Card>
  );
}

export function SettingsView({ parentA, parentB, setParentA, setParentB, onSave, entries, onClearData }) {
  const inputStyle = {
    width: "100%",
    padding: "10px 14px",
    background: "#f8fafc",
    border: "1.5px solid #e2e8f0",
    borderRadius: 10,
    color: "#1e293b",
    fontSize: 14,
    outline: "none",
    boxSizing: "border-box",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: "#1e293b", marginBottom: 16 }}>👨‍👩‍👧 Elternteile</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, display: "block" }}>Elternteil A (Sie)</label>
            <input value={parentA} onChange={event => setParentA(event.target.value)} placeholder="Ihr Name" style={inputStyle} />
          </div>
          <div>
            <label style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginBottom: 5, display: "block" }}>Elternteil B</label>
            <input value={parentB} onChange={event => setParentB(event.target.value)} placeholder="Name des anderen Elternteils" style={inputStyle} />
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <Btn color="#3b82f6" onClick={onSave}>💾 Speichern</Btn>
        </div>
        <p style={{ marginTop: 14, fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
          Die Namen werden automatisch in neue Einträge übernommen und erscheinen im Export-Header.
        </p>
      </Card>

      <Card>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: "#1e293b", marginBottom: 12 }}>📊 Statistiken</h3>
        <div style={{ fontSize: 13, color: "#475569", lineHeight: 1.8 }}>
          {CATEGORIES.map(category => {
            const count = entries.filter(entry => entry.category === category.id).length;
            return <div key={category.id}>{category.icon} {category.label}: <strong>{count}</strong> Einträge</div>;
          })}
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #f1f5f9" }}>
            📎 Fotos gesamt: <strong>{entries.reduce((sum, entry) => sum + (entry.photos?.length || 0), 0)}</strong>
          </div>
          <div>✓ Bestätigte Übergaben: <strong>{entries.filter(entry => entry.confirmedAt).length}</strong></div>
        </div>
      </Card>

      <Card style={{ borderColor: "#fee2e2" }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, color: "#ef4444", marginBottom: 8 }}>⚠️ Gefahrenzone</h3>
        <p style={{ fontSize: 12, color: "#94a3b8", marginBottom: 12 }}>Alle Daten unwiderruflich löschen. Bitte vorher exportieren!</p>
        <Btn color="#ef4444" variant="outline" onClick={onClearData}>🗑 Alle Daten löschen</Btn>
      </Card>
    </div>
  );
}
