// Estado persistente: localStorage (inmediato, caché sin conexión) + Supabase (copia en la nube).
// La nube guarda una fila por usuario en public.progress; gana siempre el estado más reciente
// (updatedAt). Sin sesión o sin Supabase configurado, solo se usa localStorage.
// Las copias de seguridad y el audio de las grabaciones siguen yendo al servidor local (config.js).
import { apiFetch, hasBackend } from "./config.js";
import { cloudUser, loadRemote, saveRemote } from "./cloud.js";

const KEY = "english-coach:v1";
const OWNER_KEY = KEY + ":owner"; // id del usuario de Supabase al que pertenece la caché local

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
let serverOk = false;   // la última comunicación con la nube fue bien
let dirty = false;      // hay cambios que la nube aún no tiene
const ts = (x) => Date.parse(x?.updatedAt) || 0;

function safeLocalGet() {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
function safeLocalSet(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* cuota o modo privado */ }
}

// Llamar después de restaurar la sesión (cloud.js). offline: sesión guardada pero sin red
// (no se intenta leer la nube; lo hecho sin conexión se sube al volver la red).
export async function loadState({ offline = false } = {}) {
  const u = cloudUser();
  let local = safeLocalGet();
  let owner = null;
  try { owner = localStorage.getItem(OWNER_KEY); } catch { /* noop */ }
  // una caché de otra cuenta no se mezcla; una sin dueño (anterior a Supabase) se adopta
  if (u && owner && owner !== u.id) local = null;
  let remote = null;
  serverOk = false;
  if (u && !offline) {
    try { remote = await loadRemote(); serverOk = true; } catch (e) { console.warn("[nube] no se pudo leer el progreso:", e?.message || e); }
  }
  // gana el más reciente; un estado sin fecha (nunca guardado) nunca gana a uno con fecha
  const pick = [local, remote].filter(Boolean).sort((a, b) => ts(b) - ts(a))[0];
  state = { ...DEFAULT(), ...(pick || {}) };
  safeLocalSet(state);
  if (u) { try { localStorage.setItem(OWNER_KEY, u.id); } catch { /* noop */ } }
  // la copia local es más nueva (sin conexión, o primera vez con datos de antes): súbela
  dirty = !!u && pick === local && ts(local) > ts(remote);
  if (dirty && serverOk) pushRemote();
  return state;
}

export function getState() { return state; }

export function update(mutator) {
  mutator(state);
  state.updatedAt = new Date().toISOString();
  safeLocalSet(state);
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; pushRemote(); }, 400);
  return state;
}

let inFlight = false, again = false;
let lastSaved = null; // true guardado · false la nube tenía uno más reciente · null error
async function pushRemote() {
  if (!cloudUser()) return; // sin sesión: solo localStorage, que update() ya ha escrito
  if (inFlight) { again = true; return; } // nunca dos escrituras a la vez
  inFlight = true;
  const sent = state.updatedAt;
  try {
    lastSaved = await saveRemote(state);
    serverOk = true;
    // si la nube tenía uno más reciente (otra pestaña u otro dispositivo), no se pisa:
    // se queda el de la nube y este se carga al recargar la página
    if (state.updatedAt === sent) dirty = false;
  } catch (e) {
    serverOk = false; lastSaved = null;
    console.warn("[nube] no se pudo guardar (queda en este navegador):", e?.message || e);
  }
  inFlight = false;
  if (again) { again = false; pushRemote(); }
}
if (typeof window !== "undefined") {
  // al esconder o cerrar la pestaña, enviar lo pendiente (si no llega, la caché local más
  // reciente se sube en la próxima carga)
  const flushPending = () => { if (!saveTimer) return; clearTimeout(saveTimer); saveTimer = null; pushRemote(); };
  window.addEventListener("pagehide", flushPending);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPending(); });
  // al recuperar la conexión, subir lo que se hizo sin ella
  window.addEventListener("online", () => { if (dirty) pushRemote(); });
}

// ¿la nube tiene todo lo de este navegador?
export function isServerSynced() { return serverOk && !dirty; }

// Guarda ya en la nube lo pendiente (antes de recargar la página tras importar o migrar).
// → true si la nube tiene ahora este estado
export async function flushNow() {
  clearTimeout(saveTimer); saveTimer = null;
  for (let i = 0; inFlight && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
  again = false;
  await pushRemote();
  return lastSaved === true && !dirty;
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

// ¿hay progreso de verdad? (un estado recién creado o solo con el tiempo diario no cuenta)
const hasProgress = (s) => (s?.tests?.length || 0) > 0;

// Sustituye todo el estado por el del archivo (copia de seguridad, o data/progress.json tal cual).
// Protección: si lo que hay ahora es MÁS RECIENTE que el archivo, no se importa salvo con
// { force: true } (error con code "newer_here"): importar dos veces el mismo archivo antiguo
// no puede pisar el progreso hecho después.
export async function importJSON(file, { force = false } = {}) {
  const data = JSON.parse(await file.text());
  const isBackup = data?.kind === "english-coach-backup";
  const incoming = isBackup ? data.state : data; // también acepta las copias antiguas (solo el estado)
  if (!incoming || typeof incoming !== "object" || !Array.isArray(incoming.tests)) throw new Error("Archivo no válido");
  if (!force && hasProgress(state) && ts(state) >= ts(incoming)) {
    const e = new Error("Lo que tienes ahora es más reciente que el archivo");
    e.code = "newer_here"; e.current = state.updatedAt; e.incoming = incoming.updatedAt || null;
    throw e;
  }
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
  const cloud = await flushNow();
  return { recordings: restored, cloud, tests: incoming.tests.length };
}

export function resetAll() {
  update((s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, DEFAULT()); });
}
