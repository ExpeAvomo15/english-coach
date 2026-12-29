// Lógica HTTP de la Edge Function "ai" (sin nada específico de Deno, para poder probarla con Node).
//
//   GET/POST  /functions/v1/ai/status   → { ai, model, reason }
//   POST      /functions/v1/ai/<tarea>  → JSON de la tarea (evaluate, analyze, roleplay_turn, …)
//
// Seguridad: TODA petición necesita el token de sesión de Supabase (Authorization: Bearer …) de
// la cuenta cuyo UUID está en el secreto ALLOWED_USER_ID. Sin token o con un token no válido → 401;
// con la sesión de otra cuenta → 403. La clave de Anthropic solo existe aquí, como secreto de
// Supabase (ANTHROPIC_API_KEY): nunca está en el repositorio ni llega al navegador.
import { runTask, DEFAULT_MODEL } from "./claude.js";
import { TASKS } from "./tasks.js";

const ALLOWED_ORIGINS = new Set([
  "https://expeavomo15.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
const MAX_BODY = 2_000_000; // bytes

// env(name) → valor o undefined · makeClient(apiKey) → cliente de Anthropic · fetchImpl para Auth
export function createHandler({ env, makeClient, fetchImpl = fetch }) {
  let client = null;
  let clientKey = null;

  function cors(req) {
    const origin = req.headers.get("origin");
    const h = {
      "Vary": "Origin",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Max-Age": "86400",
    };
    if (origin && ALLOWED_ORIGINS.has(origin)) h["Access-Control-Allow-Origin"] = origin;
    return h;
  }
  const json = (req, status, data) => new Response(JSON.stringify(data), {
    status, headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

  // → { id } del usuario del token, o null si el token no es válido. Lo comprueba el propio
  // servidor de Auth de Supabase (firma, caducidad y que la sesión siga existiendo).
  async function userFromToken(req) {
    const m = (req.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i);
    if (!m) return null;
    const base = env("SUPABASE_URL");
    const apikey = req.headers.get("apikey") || env("SUPABASE_ANON_KEY");
    if (!base || !apikey) return null;
    try {
      const r = await fetchImpl(`${base}/auth/v1/user`, { headers: { Authorization: `Bearer ${m[1]}`, apikey } });
      if (!r.ok) return null;
      const u = await r.json();
      return typeof u?.id === "string" ? u : null;
    } catch {
      return null;
    }
  }

  async function readJSON(req) {
    const len = Number(req.headers.get("content-length") || 0);
    if (len > MAX_BODY) throw Object.assign(new Error("too_large"), { status: 413 });
    const text = await req.text();
    if (text.length > MAX_BODY) throw Object.assign(new Error("too_large"), { status: 413 });
    if (!text) return {};
    try { return JSON.parse(text); } catch { throw Object.assign(new Error("bad_json"), { status: 400 }); }
  }

  return async function handle(req) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== "GET" && req.method !== "POST") return json(req, 405, { error: "method_not_allowed" });

    const name = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";

    // 1) ¿Quién llama? Primero la identidad, antes de mirar nada más.
    const allowed = String(env("ALLOWED_USER_ID") || "").trim().toLowerCase();
    if (!allowed) return json(req, 403, { error: "not_configured", reason: "La función no tiene ALLOWED_USER_ID configurado." });
    const user = await userFromToken(req);
    if (!user) return json(req, 401, { error: "unauthorized", reason: "Falta la sesión o ha caducado: vuelve a iniciar sesión." });
    if (user.id.toLowerCase() !== allowed) return json(req, 403, { error: "forbidden", reason: "Esta cuenta no tiene acceso a la IA." });

    // 2) La clave de Anthropic
    const apiKey = env("ANTHROPIC_API_KEY");
    const model = env("CLAUDE_MODEL") || DEFAULT_MODEL;
    if (name === "status") {
      return json(req, 200, apiKey ? { ai: true, model, reason: "" } : { ai: false, model: null, reason: "Falta el secreto ANTHROPIC_API_KEY en Supabase." });
    }
    if (req.method !== "POST") return json(req, 405, { error: "method_not_allowed" });
    if (!Object.hasOwn(TASKS, name)) return json(req, 404, { error: "unknown_task" });
    if (!apiKey) return json(req, 503, { error: "ai_unavailable", reason: "Falta el secreto ANTHROPIC_API_KEY en Supabase." });

    // 3) La tarea
    try {
      const body = await readJSON(req);
      if (!client || clientKey !== apiKey) { client = makeClient(apiKey); clientKey = apiKey; }
      const t0 = Date.now();
      const out = await runTask(client, model, name, body);
      console.log(`[ai] ${name} ${Date.now() - t0} ms`);
      return json(req, 200, out);
    } catch (e) {
      if (e?.status === 413 || e?.status === 400 && e.message === "bad_json") return json(req, e.status, { error: e.message });
      console.error("[ai] error", name, e?.status || "", e?.message);
      return json(req, 502, { error: "server_error", message: String(e?.message || "error").slice(0, 300) });
    }
  };
}
