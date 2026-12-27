// Estado persistente: localStorage (inmediato) + data/progress.json en el servidor (copia duradera)
// Sin backend (GitHub Pages, ver config.js) solo se usa localStorage.
import { apiFetch, hasBackend } from "./config.js";

const KEY = "english-coach:v1";

const DEFAULT = () => ({
  version: 1,
  profile: null,          // { minutesPerDay, createdAt }
  tests: [],              // resultados de pruebas de nivel (más antiguo → más reciente)
  plan: null,             // plan de 6 meses generado a partir de la última prueba
  inProgress: null,       // prueba en curso (para reanudar)
  updatedAt: null,
});

let state = DEFAULT();
let saveTimer = null;
let serverOk = false;

function safeLocalGet() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
function safeLocalSet(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* cuota o modo privado */ }
}

export async function loadState() {
  const local = safeLocalGet();
  let remote = null;
  try {
    const r = await apiFetch("/state");
    if (r.ok) { remote = await r.json(); serverOk = true; }
  } catch { serverOk = false; }
  // gana el más reciente; un estado sin fecha (nunca guardado) nunca gana a uno con fecha
  const ts = (x) => Date.parse(x?.updatedAt) || 0;
  const pick = [local, remote].filter(Boolean).sort((a, b) => ts(b) - ts(a))[0];
  state = { ...DEFAULT(), ...(pick || {}) };
  safeLocalSet(state);
  // si la copia local era más nueva (p. ej. se cerró la pestaña antes de sincronizar), súbela
  if (serverOk && pick === local && ts(local) > ts(remote)) pushRemote();
  return state;
}

export function getState() { return state; }

export function update(mutator) {
  mutator(state);
  state.updatedAt = new Date().toISOString();
  safeLocalSet(state);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; pushRemote(); }, 400);
  return state;
}

let inFlight = false, again = false;
async function pushRemote() {
  if (!hasBackend) return; // solo localStorage, que update() ya ha escrito
  if (inFlight) { again = true; return; } // nunca dos PUT a la vez
  inFlight = true;
  try {
    const r = await apiFetch("/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
    serverOk = r.ok || r.status === 409;
  } catch { serverOk = false; }
  inFlight = false;
  if (again) { again = false; pushRemote(); }
}
// al cerrar o esconder la pestaña, enviar lo pendiente
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (!saveTimer || !hasBackend) return;
    clearTimeout(saveTimer); saveTimer = null;
    try { apiFetch("/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state), keepalive: true }); } catch { /* noop */ }
  });
}

export function isServerSynced() { return serverOk; }

// Guarda ya en el servidor lo pendiente (antes de recargar la página tras importar o migrar)
export async function flushNow() {
  clearTimeout(saveTimer); saveTimer = null;
  for (let i = 0; inFlight && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  again = false;
  await pushRemote();
}

// ---------- copias de seguridad ----------
// Formato: { kind: "english-coach-backup", format: 1, exportedAt, state, recordings: { id: { type, data(base64) } } }
// Las grabaciones mensuales viven en data/recordings/ del servidor: se incluyen en el archivo.
const toB64 = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function buildBackup() {
  const recordings = {};
  const missing = [];
  for (const r of state.learn?.progress?.recordings || []) {
    if (!r.audio || !r.id) continue;
    try {
      const res = await apiFetch("/recordings/" + encodeURIComponent(r.id));
      if (!res.ok) { missing.push(r.id); continue; }
      recordings[r.id] = { type: (res.headers.get("Content-Type") || "audio/webm").split(";")[0], data: toB64(await res.arrayBuffer()) };
    } catch { missing.push(r.id); }
  }
  return { backup: { kind: "english-coach-backup", format: 1, exportedAt: new Date().toISOString(), state: structuredClone(state), recordings }, missing };
}

export async function exportJSON() {
  const { backup, missing } = await buildBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `english-coach-copia-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { recordings: Object.keys(backup.recordings).length, missing };
}

// Instantánea en el servidor (data/backups/) y en este navegador, sin descargar nada
export async function snapshot(reason) {
  let server = false, local = false;
  try {
    const r = await apiFetch("/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, state }) });
    server = r.ok;
  } catch { /* sin servidor */ }
  try { localStorage.setItem(KEY + ":backup:" + reason, JSON.stringify({ at: new Date().toISOString(), state })); local = true; } catch { /* cuota */ }
  return { server, local };
}

export async function importJSON(file) {
  const data = JSON.parse(await file.text());
  const isBackup = data?.kind === "english-coach-backup";
  const incoming = isBackup ? data.state : data; // también acepta las copias antiguas (solo el estado)
  if (!incoming || typeof incoming !== "object" || !Array.isArray(incoming.tests)) throw new Error("Archivo no válido");
  // antes de sustituir nada, guardar una copia del estado actual
  await snapshot("pre-import");
  // restaurar primero las grabaciones (si fallan, el estado actual sigue intacto)
  let restored = 0;
  // sin backend no hay dónde guardar el audio: se restaura solo el estado
  for (const [id, rec] of Object.entries(isBackup && hasBackend ? data.recordings || {} : {})) {
    if (!/^[a-z0-9-]{4,40}$/.test(id) || !rec?.data) continue;
    const r = await apiFetch("/recordings/" + id, { method: "POST", headers: { "Content-Type": rec.type || "audio/webm" }, body: fromB64(rec.data) });
    if (r.ok) restored++;
  }
  // sustituir el estado completo (incluido el aprendizaje), no mezclarlo
  update((s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, DEFAULT(), structuredClone(incoming)); });
  await flushNow();
  return { recordings: restored };
}

export function resetAll() {
  update((s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, DEFAULT()); });
}
