// Llamada a Claude con salida JSON estructurada. La usan la Edge Function (index.ts) y server.js.
import { TASKS } from "./tasks.js";

export const DEFAULT_MODEL = "claude-opus-5-5";

export async function callClaude(client, { model = DEFAULT_MODEL, system, user, schema, maxTokens = 4000, effort = "medium" }) {
  const params = {
    model,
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

// Ejecuta una de las 13 tareas por su nombre. Lanza un error con status 404 si no existe.
export function runTask(client, model, name, body) {
  const t = Object.hasOwn(TASKS, name) ? TASKS[name] : null;
  if (!t) throw Object.assign(new Error("unknown_task"), { status: 404 });
  return callClaude(client, { model, system: t.system(body), user: t.user(body), schema: t.schema, maxTokens: t.maxTokens, effort: t.effort });
}
