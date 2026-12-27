// Backend de la app: el único sitio donde se decide a dónde van las llamadas a la API.
// - Con `npm start` (localhost o un túnel propio) → "/api": el servidor Node de server.js.
// - En GitHub Pages (*.github.io) → null: no hay backend. El progreso se queda en
//   localStorage y la IA aparece como no disponible (se usa el evaluador local).
// Cuando haya backend en la nube (Supabase), basta con cambiar este valor.
export const API_BASE = location.hostname.endsWith(".github.io") ? null : "/api";

export const hasBackend = API_BASE !== null;

// path empieza por "/": apiUrl("/state") → "/api/state"
export const apiUrl = (path) => API_BASE + path;

// fetch al backend. Sin backend no hace ninguna petición: devuelve una promesa rechazada,
// que los llamadores ya tratan igual que «el servidor no responde».
export function apiFetch(path, opts) {
  if (!hasBackend) return Promise.reject(new Error("no_backend"));
  return fetch(apiUrl(path), opts);
}
