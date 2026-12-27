// English Coach — servidor mínimo (sin frameworks)
// - Sirve la SPA de /public
// - /api/status   → ¿hay Claude disponible?
// - /api/evaluate → evalúa escritura / expresión oral con Claude (JSON estructurado)
// - /api/analyze  → puntos fuertes / débiles en español a partir de todos los resultados
// - /api/state    → GET/PUT del progreso persistente en data/progress.json
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { TASKS } from "./ai-tasks.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// Carga .env si existe (ANTHROPIC_API_KEY, PORT, HOST, CLAUDE_MODEL)
try { process.loadEnvFile(path.join(here, ".env")); } catch { /* sin .env: se usan las variables del entorno */ }
const PUBLIC = path.join(here, "public");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(here, "data");
const STATE_FILE = path.join(DATA_DIR, "progress.json");
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "127.0.0.1";
const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

// ---------- Claude ----------
let client = null;
let aiReason = "";
try {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) {
    client = new Anthropic();
  } else {
    aiReason = "No hay ANTHROPIC_API_KEY en el entorno del servidor.";
  }
} catch (e) {
  aiReason = "No se pudo inicializar el SDK de Anthropic: " + e.message;
}

const LEVELS = ["A2", "B1", "B2", "C1", "C2"];

const EVAL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cefr", "score", "criteria", "feedback_es", "corrections", "better_version"],
  properties: {
    cefr: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
    score: { type: "number", description: "Nivel continuo: 1.0=A2, 2.0=B1, 3.0=B2, 4.0=C1, 5.0=C2 (0.5≈A1)" },
    criteria: {
      type: "object",
      additionalProperties: false,
      required: ["range", "accuracy", "coherence", "register", "fluency"],
      properties: {
        range: { type: "number", description: "0-10 riqueza léxica y gramatical" },
        accuracy: { type: "number", description: "0-10 corrección" },
        coherence: { type: "number", description: "0-10 organización y conectores" },
        register: { type: "number", description: "0-10 adecuación al registro pedido" },
        fluency: { type: "number", description: "0-10 fluidez (en escrito: naturalidad)" },
      },
    },
    feedback_es: { type: "string", description: "2-4 frases en español, directas y útiles" },
    corrections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["original", "better", "why_es"],
        properties: {
          original: { type: "string" },
          better: { type: "string" },
          why_es: { type: "string" },
        },
      },
    },
    better_version: { type: "string", description: "Versión mejorada (en inglés) un nivel por encima, breve" },
  },
};

const ANALYZE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["strengths", "weaknesses", "summary_es"],
  properties: {
    strengths: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["title", "detail"],
        properties: { title: { type: "string" }, detail: { type: "string" } } },
    },
    weaknesses: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["title", "detail", "action"],
        properties: { title: { type: "string" }, detail: { type: "string" }, action: { type: "string" } } },
    },
    summary_es: { type: "string" },
  },
};

const EVAL_SYSTEM = `Eres un examinador experto del MCER (CEFR) que evalúa la producción en inglés de un hispanohablante adulto: AI & Agent Engineer en consultoría tecnológica para banca. Su objetivo es conversar con fluidez en registro coloquial, ejecutivo y técnico senior (IA, agentes, LLMs, MLOps), y hacer entrevistas de trabajo.
Evalúa con rigor, de forma calibrada, según los descriptores del MCER (rango, corrección, coherencia, adecuación al registro, fluidez). No infles la nota: una respuesta correcta pero simple es B1, no C1. Si la respuesta es muy corta, está vacía o no responde a la tarea, puntúa bajo y dilo.
Para expresión oral recibes una TRANSCRIPCIÓN automática del reconocimiento de voz del navegador: no penalices puntuación, mayúsculas ni errores obvios de transcripción (homófonos); sí valora vocabulario, estructuras, coherencia, muletillas y la fluidez estimada (palabras por minuto, pausas indicadas).
Todos los textos en español (feedback_es, why_es, strengths, weaknesses, summary_es) se dirigen directamente al candidato, tuteándole («tu expresión oral…», «usas…»), nunca en tercera persona. Concretos, sin relleno. better_version en inglés natural (americano). corrections: como máximo 5, las más importantes.`;

async function callClaude({ system, user, schema, maxTokens = 4000, effort = "medium" }) {
  const params = {
    model: MODEL,
    max_tokens: maxTokens,
    output_config: { effort, format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content: user }],
  };
  let res;
  try {
    // fallbacks "default": si un clasificador de seguridad rechaza la petición, la API la reintenta en otro modelo
    res = await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
  } catch (e) {
    if (e?.status !== 400) throw e;
    console.warn("[claude] reintento sin fallbacks:", e.message);
    res = await client.messages.create(params);
  }
  if (res.stop_reason === "refusal") throw new Error("Claude rechazó la petición");
  if (res.stop_reason === "max_tokens") throw new Error("Respuesta truncada (max_tokens)");
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

async function evaluate(body) {
  const { kind, task, register, targetLevel, response, meta = {} } = body;
  const lines = [
    `Tipo: ${kind === "speaking" ? "EXPRESIÓN ORAL (transcripción)" : "EXPRESIÓN ESCRITA"}`,
    `Registro pedido: ${register}`,
    `Nivel objetivo de la tarea: ${LEVELS[(targetLevel || 3) - 1] || "B2"}`,
    `Tarea: ${task}`,
  ];
  if (kind === "speaking") {
    lines.push(`Duración hablada: ${meta.seconds ?? "?"} s · Palabras: ${meta.words ?? "?"} · Palabras por minuto: ${meta.wpm ?? "?"}`);
  }
  lines.push("", "Respuesta del candidato:", '"""', String(response || "").slice(0, 6000), '"""');
  return callClaude({ system: EVAL_SYSTEM, user: lines.join("\n"), schema: EVAL_SCHEMA });
}

async function analyze(body) {
  const user = `Resultados de la prueba de nivel (escala 1=A2 … 5=C2, por habilidad), con detalle de fallos y evaluaciones de producción:
${JSON.stringify(body).slice(0, 20000)}

Devuelve EXACTAMENTE 3 puntos fuertes y 3 debilidades principales, en español, pensando en sus objetivos (conversación coloquial, reuniones ejecutivas, debates técnicos senior de IA, entrevistas). Cada debilidad con una acción concreta para las próximas semanas. summary_es: 2-3 frases con su punto de partida.`;
  return callClaude({ system: EVAL_SYSTEM, user, schema: ANALYZE_SCHEMA, maxTokens: 3000 });
}

// ---------- HTTP helpers ----------
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

function send(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

async function readBody(req, limit = 15_000_000) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error("Body demasiado grande");
    chunks.push(c);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {};
}

async function serveStatic(req, res) {
  const url = new URL(req.url, "http://x");
  let p = decodeURIComponent(url.pathname);
  if (p === "/") p = "/index.html";
  const file = path.normalize(path.join(PUBLIC, p));
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: "forbidden" });
  try {
    const data = await fs.readFile(file);
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  } catch {
    // SPA fallback
    const html = await fs.readFile(path.join(PUBLIC, "index.html"));
    res.writeHead(200, { "Content-Type": MIME[".html"] });
    res.end(html);
  }
}

// ---------- Rutas ----------
// Solo se aceptan peticiones a la API desde la propia app: evita que otra web abierta en el
// navegador gaste tus créditos de Claude o lea tu progreso (CSRF / DNS rebinding).
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", ...String(process.env.ALLOWED_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)]);
function apiAllowed(req) {
  const host = String(req.headers.host || "").toLowerCase().replace(/:\d+$/, "");
  if (!ALLOWED_HOSTS.has(host)) return false;
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host.toLowerCase() !== String(req.headers.host).toLowerCase()) return false; } catch { return false; } }
  if (req.method === "POST" || req.method === "PUT") {
    const ct = String(req.headers["content-type"] || "").split(";")[0].trim();
    const audio = /^\/api\/recordings\//.test(req.url);
    if (audio ? !ct.startsWith("audio/") : ct !== "application/json") return false; // fuerza preflight CORS
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const { pathname } = new URL(req.url, "http://x");
    if (pathname.startsWith("/api/") && !apiAllowed(req)) return send(res, 403, { error: "forbidden_origin" });
    if (pathname === "/api/status") {
      return send(res, 200, { ai: !!client, model: client ? MODEL : null, reason: client ? "" : aiReason });
    }
    if (pathname === "/api/state" && req.method === "GET") {
      try { return send(res, 200, JSON.parse(await fs.readFile(STATE_FILE, "utf8"))); }
      catch { return send(res, 200, null); }
    }
    if (pathname === "/api/state" && req.method === "PUT") {
      const body = await readBody(req);
      await fs.mkdir(DATA_DIR, { recursive: true });
      // no aceptar un estado más antiguo que el guardado (otra pestaña/dispositivo más reciente)
      try {
        const cur = JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
        if ((Date.parse(cur?.updatedAt) || 0) > (Date.parse(body?.updatedAt) || 0)) return send(res, 409, { error: "stale" });
      } catch { /* sin archivo previo */ }
      const tmp = `${STATE_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(body, null, 2));
      await fs.rename(tmp, STATE_FILE);
      return send(res, 200, { ok: true });
    }
    // Instantáneas de seguridad (antes de migraciones e importaciones): data/backups/, se guardan las 30 últimas
    if (pathname === "/api/backup" && req.method === "POST") {
      const body = await readBody(req);
      if (!body || typeof body !== "object" || !body.state) return send(res, 400, { error: "bad_backup" });
      const dir = path.join(DATA_DIR, "backups");
      await fs.mkdir(dir, { recursive: true });
      const tag = String(body.reason || "manual").replace(/[^a-z0-9-]/gi, "").slice(0, 40) || "manual";
      const file = path.join(dir, `progress-${new Date().toISOString().replace(/[:.]/g, "-")}-${tag}.json`);
      const tmp = file + ".tmp";
      await fs.writeFile(tmp, JSON.stringify(body.state, null, 2));
      await fs.rename(tmp, file);
      const all = (await fs.readdir(dir)).filter((f) => f.startsWith("progress-") && f.endsWith(".json")).sort();
      for (const f of all.slice(0, Math.max(0, all.length - 30))) await fs.rm(path.join(dir, f), { force: true });
      return send(res, 200, { ok: true, file: path.basename(file) });
    }
    if ((pathname === "/api/evaluate" || pathname === "/api/analyze") && req.method === "POST") {
      if (!client) return send(res, 503, { error: "ai_unavailable", reason: aiReason });
      const body = await readBody(req);
      const out = pathname === "/api/evaluate" ? await evaluate(body) : await analyze(body);
      return send(res, 200, out);
    }
    // Grabaciones de audio (grabación mensual): POST binario / GET para reproducir
    const rm = pathname.match(/^\/api\/recordings\/([a-z0-9-]{4,40})$/);
    if (rm) {
      const dir = path.join(DATA_DIR, "recordings");
      const AUDIO = { webm: "audio/webm", ogg: "audio/ogg", mp4: "audio/mp4", m4a: "audio/mp4", wav: "audio/wav" };
      if (req.method === "POST") {
        const type = String(req.headers["content-type"] || "audio/webm").split(";")[0];
        const ext = Object.entries(AUDIO).find(([, t]) => t === type)?.[0];
        if (!ext) return send(res, 415, { error: "unsupported_type" });
        if (Number(req.headers["content-length"] || 0) > 25_000_000) return send(res, 413, { error: "too_large" });
        const chunks = []; let size = 0;
        for await (const c of req) { size += c.length; if (size > 25_000_000) return send(res, 413, { error: "too_large" }); chunks.push(c); }
        await fs.mkdir(dir, { recursive: true });
        for (const e of Object.keys(AUDIO)) await fs.rm(path.join(dir, `${rm[1]}.${e}`), { force: true });
        await fs.writeFile(path.join(dir, `${rm[1]}.${ext}`), Buffer.concat(chunks));
        return send(res, 200, { ok: true, bytes: size });
      }
      if (req.method === "GET") {
        for (const [e, t] of Object.entries(AUDIO)) {
          try {
            const data = await fs.readFile(path.join(dir, `${rm[1]}.${e}`));
            res.writeHead(200, { "Content-Type": t, "Content-Length": data.length, "Cache-Control": "private, max-age=3600" });
            return res.end(data);
          } catch { /* probar la siguiente extensión */ }
        }
        return send(res, 404, { error: "not_found" });
      }
    }
    const m = pathname.match(/^\/api\/ai\/([a-z_]+)$/);
    if (m && req.method === "POST") {
      const task = TASKS[m[1]];
      if (!task) return send(res, 404, { error: "unknown_task" });
      if (!client) return send(res, 503, { error: "ai_unavailable", reason: aiReason });
      const body = await readBody(req);
      const t0 = Date.now();
      const out = await callClaude({ system: task.system(body), user: task.user(body), schema: task.schema, maxTokens: task.maxTokens, effort: task.effort });
      console.log(`[ai] ${m[1]} ${Date.now() - t0} ms`);
      return send(res, 200, out);
    }
    if (pathname.startsWith("/api/")) return send(res, 404, { error: "not_found" });
    return serveStatic(req, res);
  } catch (e) {
    console.error("[error]", e?.status || "", e?.message);
    return send(res, e?.status && e.status < 600 ? 502 : 500, { error: "server_error", message: e?.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  English Coach → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  console.log(client ? `  Claude: activo (${MODEL})` : `  Claude: NO disponible — ${aiReason} Se usará el evaluador local.`);
  console.log("");
});
