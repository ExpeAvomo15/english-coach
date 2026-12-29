// Supabase: sesión (email + contraseña) y la fila de progreso del usuario (tabla public.progress).
// El cliente viene del <script> de supabase-js en index.html (global window.supabase).
import { SUPABASE_URL, SUPABASE_ANON_KEY, ALLOWED_USER_ID } from "./config.js";

// Puerta de acceso (etapa 2): con ALLOWED_USER_ID puesto, solo esa cuenta puede usar la app.
// Es la capa visible; lo que protege los datos es RLS (cada cuenta solo ve su propia fila)
// y tener desactivado el registro en Supabase.
export const isAllowed = (u) => !!u && (!ALLOWED_USER_ID || u.id === ALLOWED_USER_ID.trim());

export const cloudConfigured = !!(SUPABASE_URL && SUPABASE_ANON_KEY && typeof window !== "undefined" && window.supabase?.createClient);

const sb = cloudConfigured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

let user = null;
export const cloudUser = () => user;

// La sesión que supabase-js guarda en localStorage. Sin red no se puede renovar el token,
// pero sí saber quién inició sesión en este navegador para abrir su copia local.
const storageKey = () => `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
function storedUser() {
  try { return JSON.parse(localStorage.getItem(storageKey()) || "null")?.user || null; } catch { return null; }
}

// → { user, offline }. user null = hay que iniciar sesión.
// Sin red y con el token caducado, supabase-js reintenta renovarlo durante mucho rato: se espera
// como mucho unos segundos y, si no responde, se abre la copia local de quien inició sesión.
export async function restoreSession() {
  if (!sb) return { user: null, offline: false };
  const local = storedUser();
  if (local && navigator.onLine === false) { user = local; return { user, offline: true }; }
  try {
    const res = await Promise.race([sb.auth.getSession(), new Promise((r) => setTimeout(() => r({ timedOut: true }), 6000))]);
    if (!res.timedOut) {
      const { data, error } = res;
      if (data?.session) { user = data.session.user; return { user, offline: false }; }
      if (!error) return { user: null, offline: false }; // sin sesión
    }
  } catch { /* red caída */ }
  user = storedUser() || local;
  return { user, offline: !!user };
}

const ERR_ES = {
  "Invalid login credentials": "Email o contraseña incorrectos.",
  "Email not confirmed": "Aún no has confirmado el email: abre el enlace que te ha llegado.",
  "User already registered": "Ya existe una cuenta con ese email: usa «Entrar».",
  "Signups not allowed for this instance": "El registro de cuentas nuevas está desactivado.",
};
const esMsg = (e) => ERR_ES[e?.message] || e?.message || "Error desconocido";

export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(esMsg(error));
  user = data.user;
  return user;
}

// → { user } con sesión iniciada, o { needsConfirm: true } si Supabase exige confirmar el email
export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(esMsg(error));
  // con la confirmación por email activada, Supabase no da error para un email ya registrado:
  // devuelve un usuario sin identidades
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error(ERR_ES["User already registered"]);
  if (data.session) { user = data.user; return { user }; }
  return { needsConfirm: true };
}

// Cierra la sesión en Supabase (revoca el token) y SIEMPRE borra la de este navegador,
// aunque no haya red (sin red, signOut de supabase-js puede quedarse esperando).
export async function signOut() {
  user = null;
  try { await withTimeout(sb.auth.signOut(), 4000); } catch { /* sin red */ }
  try { localStorage.removeItem(storageKey()); } catch { /* noop */ }
}

// Sin red, las peticiones esperan a que supabase-js renueve el token y pueden quedarse colgadas:
// cada llamada tiene un tope de tiempo y, si lo pasa, cuenta como «sin conexión».
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

// Token de la sesión actual para llamar a la Edge Function de IA (supabase-js lo renueva si caducó).
// null = sin sesión o sin red.
export async function accessToken() {
  if (!sb) return null;
  try {
    const { data } = await withTimeout(sb.auth.getSession(), 6000);
    return data?.session?.access_token || null;
  } catch { return null; }
}

// Estado guardado en la nube, o null si aún no hay fila
export async function loadRemote() {
  const { data, error } = await withTimeout(sb.from("progress").select("state").eq("user_id", user.id).maybeSingle(), 10000);
  if (error) throw error;
  return data?.state ?? null;
}

// Guarda solo si no hay en la nube un estado más reciente (lo decide la función save_progress
// en la base de datos, de forma atómica). → true guardado · false la nube ya tenía uno más nuevo
export async function saveRemote(state) {
  const { data, error } = await withTimeout(sb.rpc("save_progress", { p_state: state, p_updated_at: state.updatedAt || new Date().toISOString() }), 20000);
  if (error) throw error;
  return data === true;
}
