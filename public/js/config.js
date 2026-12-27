// Configuración de la app: a dónde van las llamadas.

// ---------- Supabase (progreso en la nube + inicio de sesión) ----------
// Solo la clave PUBLICABLE (sb_publishable_… o la antigua «anon»). Es pública por diseño:
// lo que protege los datos es Row Level Security en la base de datos.
// NUNCA pongas aquí la clave secreta (sb_secret_… / service_role).
export const SUPABASE_URL = "https://chwofspwamxldjrdsiuh.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_gOxCxxaCuAfFhP1710MEzQ_beWurQr5"; // ← pega aquí tu clave publicable, entre las comillas

// ---------- Servidor local (IA, grabaciones, copias en disco) ----------
// - Con `npm start` (localhost o un túnel propio) → "/api": el servidor Node de server.js.
// - En GitHub Pages (*.github.io) → null: no hay servidor. La IA aparece como no disponible
//   (se usa el evaluador local) y las grabaciones no guardan audio.
export const API_BASE = location.hostname.endsWith(".github.io") ? null : "/api";

export const hasBackend = API_BASE !== null;

// path empieza por "/": apiUrl("/status") → "/api/status"
export const apiUrl = (path) => API_BASE + path;

// fetch al servidor. Sin servidor no hace ninguna petición: devuelve una promesa rechazada,
// que los llamadores ya tratan igual que «el servidor no responde».
export function apiFetch(path, opts) {
  if (!hasBackend) return Promise.reject(new Error("no_backend"));
  return fetch(apiUrl(path), opts);
}
