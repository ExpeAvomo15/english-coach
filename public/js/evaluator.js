// Evaluación de respuestas abiertas: Claude (vía la Edge Function de Supabase) o evaluador heurístico local.
import { clamp, cefrToScore, levelOf, SKILLS, levelLabel } from "./levels.js";
import { apiFetch, hasBackend, AI_URL, SUPABASE_ANON_KEY } from "./config.js";
import { accessToken, cloudUser } from "./cloud.js";

let aiStatus = { ai: false, model: null, reason: "Sin comprobar" };
let route = null; // "edge" (Edge Function de Supabase) | "local" (server.js con npm start)

const TIMEOUT_MS = 160_000; // las tareas largas (cierre del día) tardan; la función corta a los ~150 s

// Llamada a la Edge Function con el token de sesión. task = "status" | "evaluate" | "analyze" | <tarea>
async function edgeFetch(task, body, ms = TIMEOUT_MS) {
  const token = await accessToken();
  if (!token) throw Object.assign(new Error("no_session"), { status: 401 });
  return fetch(`${AI_URL}/${task}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
}
const LOCAL_PATH = (task) => (task === "status" || task === "evaluate" || task === "analyze" ? "/" + task : "/ai/" + task);

// Petición de IA por la vía activa → Response. La usan evaluateOpen, analyzeResults y ui.ai().
export function aiRequest(task, body) {
  if (route === "edge") return edgeFetch(task, body);
  return apiFetch(LOCAL_PATH(task), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

const EDGE_REASON = {
  401: "Tu sesión ha caducado: cierra sesión y vuelve a entrar.",
  403: "Esta cuenta no tiene acceso a la IA.",
  404: "La función de IA aún no está desplegada en Supabase.",
};

export async function checkAI() {
  route = null;
  let reason = "";
  if (AI_URL && cloudUser()) {
    try {
      const r = await edgeFetch("status", undefined, 10_000);
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ai) { route = "edge"; aiStatus = { ai: true, model: data.model, reason: "" }; return aiStatus; }
      reason = data.reason || EDGE_REASON[r.status] || `La función de IA respondió con un error (${r.status}).`;
    } catch (e) {
      reason = e?.status === 401 ? EDGE_REASON[401] : navigator.onLine === false ? "Sin conexión a internet." : "No se pudo contactar con la función de IA de Supabase (¿está desplegada?).";
    }
  } else if (!AI_URL) {
    reason = "Supabase no está configurado en js/config.js.";
  } else {
    reason = "Inicia sesión para usar la IA.";
  }
  // Respaldo en local: server.js con tu .env (solo con npm start)
  if (hasBackend) {
    try {
      const r = await apiFetch("/status");
      const data = await r.json();
      if (data.ai) { route = "local"; aiStatus = data; return aiStatus; }
    } catch { /* sin servidor local */ }
  }
  aiStatus = { ai: false, model: null, reason };
  return aiStatus;
}
export function getAIStatus() { return aiStatus; }

export async function evaluateOpen(payload) {
  if (aiStatus.ai) {
    try {
      const r = await aiRequest("evaluate", payload);
      if (r.ok) {
        const out = await r.json();
        out.corrections = (out.corrections || []).slice(0, 5);
        return { ...out, score: clamp(Number(out.score) || cefrToScore(out.cefr), 0.5, 5.5), source: "claude" };
      }
      console.warn("Evaluación IA falló, uso heurística", await r.text());
    } catch (e) { console.warn("Evaluación IA falló, uso heurística", e); }
  }
  return heuristicEvaluate(payload);
}

export async function analyzeResults(summary) {
  if (aiStatus.ai) {
    try {
      const r = await aiRequest("analyze", summary);
      if (r.ok) { const a = await r.json(); return { ...a, strengths: a.strengths.slice(0, 3), weaknesses: a.weaknesses.slice(0, 3), source: "claude" }; }
    } catch (e) { console.warn("Análisis IA falló, uso reglas", e); }
  }
  return ruleBasedAnalysis(summary);
}

// ---------------------------------------------------------------------------
// Evaluador heurístico (sin IA). Mide rasgos observables del texto; no entiende
// el contenido, así que no puede juzgar si la respuesta es pertinente ni corregir.
// ---------------------------------------------------------------------------
const COMMON = new Set(`the be to of and a in that have i it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us is are was were been has had did does am i'm it's don't can't that's there's let's ok okay yeah really very much more many thing things lot need going great right sure thanks thank please mean kind sort pretty actually maybe probably team project meeting data model system client business question problem part`.split(/\s+/));

const CONNECTORS = {
  2: ["because", "but", "so", "then", "also", "first", "for example", "and then", "after that", "i think"],
  3: ["however", "although", "whereas", "on the other hand", "in addition", "as a result", "instead", "unless", "even though", "in my opinion", "that's why", "for instance", "overall", "therefore"],
  4: ["nevertheless", "that said", "having said that", "by contrast", "consequently", "arguably", "to be fair", "in hindsight", "given that", "provided that", "the trade-off", "trade-off", "bear in mind", "to put it another way", "on balance", "the bottom line"],
  5: ["notwithstanding", "albeit", "insofar as", "be that as it may", "by the same token", "it's worth noting", "not least because", "lest", "were we to", "had we"],
};
const STRUCTURES = [
  [/\bif\b[^.?!]{3,60}\bwould\b/i, 0.5], [/\bwould have\b|\bcould have\b|\bshould have\b|\bmight have\b/i, 0.6],
  [/\bhad\b \w+ed\b/i, 0.3], [/\b(which|who|whose)\b/i, 0.3], [/\bhas been\b|\bhave been\b/i, 0.3],
  [/\b(is|are|was|were|be|been|being) \w+ed\b/i, 0.3], [/\bwhat (we|i|you) need\b|\bwhat matters\b|\bthe reason (why|is)\b/i, 0.4],
  [/\bnot only\b|\bnever have i\b|\brarely do\b|\bonly then\b/i, 0.6], [/\b(i'd|we'd) (suggest|recommend|argue)\b|\bi'd push back\b/i, 0.4],
];
const ERRORS = [
  [/\bi am agree\b|\bi'm agree\b/i, "«I am agree» → «I agree»", "agree-adjective"],
  [/\bdepends? of\b/i, "«depend of» → «depend on»", "preposition"],
  [/\bexplain (me|us|him|her)\b/i, "«explain me» → «explain to me»", "verb-pattern"],
  [/\bpeople is\b/i, "«people is» → «people are»", "subject-verb"],
  [/\bsince (two|three|four|five|\d+) (years|months|weeks)\b/i, "«since two years» → «for two years»", "tense-perfect"],
  [/\bmore (better|easier|faster|bigger)\b/i, "«more better» → «better»", "comparative"],
  [/\bfor to\b/i, "«for to + verbo» → «to + verbo»", "verb-pattern"],
  [/\bi have \d+ years\b/i, "«I have 30 years» → «I'm 30»", "collocation"],
  [/\bmake a question\b/i, "«make a question» → «ask a question»", "collocation"],
  [/\bthe (people|life|money) (is|are)\b/i, "Artículo innecesario en generalizaciones («People are…»)", "article"],
  [/\bactually\b.*\bnow\b/i, "Ojo: «actually» = en realidad, no «actualmente» (currently)", "false-friend"],
  [/\bassist to\b/i, "«assist to a meeting» → «attend a meeting»", "false-friend"],
  [/\bdiscuss about\b/i, "«discuss about» → «discuss»", "preposition"],
];
const FILLERS = /\b(?:um+|uh+|erm|you know|i mean)\b|\blike,/gi;

export function heuristicEvaluate({ kind, response = "", register, meta = {}, task = "" }) {
  const text = String(response).trim();
  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  const n = words.length;
  if (n < 8) {
    return mk(0.8, { range: 1, accuracy: 2, coherence: 1, register: 1, fluency: 1 },
      "La respuesta es demasiado corta para evaluarla. Intenta desarrollar al menos 4–5 frases.", [], "", kind);
  }
  const sample = words.slice(0, 120);
  const ttr = new Set(sample).size / sample.length;                       // diversidad léxica
  const rare = words.filter((w) => w.length >= 7 && !COMMON.has(w)).length / n; // léxico menos frecuente
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().split(/\s+/).length > 2);
  const avgLen = sentences.length ? n / sentences.length : n;
  const lower = " " + text.toLowerCase() + " ";
  let connScore = 0;
  const used = [];
  for (const [lvl, list] of Object.entries(CONNECTORS)) for (const c of list) if (lower.includes(" " + c + " ") || lower.includes(" " + c + ",")) { connScore = Math.max(connScore, Number(lvl)); used.push(c); }
  const structBonus = STRUCTURES.reduce((s, [re, b]) => s + (re.test(text) ? b : 0), 0);
  const errs = ERRORS.filter(([re]) => re.test(text)).map(([, m, cat]) => Object.assign(new String(m), { cat }));
  const fillers = (text.match(FILLERS) || []).length;

  // Calibración conservadora: sin IA es preferible infravalorar que inflar.
  const expectedTTR = 0.95 - 0.0028 * Math.min(n, 150); // la diversidad baja con la longitud
  const advancedConn = new Set(used.filter((c) => [3, 4, 5].some((l) => CONNECTORS[l].includes(c)))).size;
  let s = 1.0;
  s += clamp(rare * 5, 0, 0.7);                                   // léxico menos frecuente (tope: la jerga técnica infla)
  s += clamp((ttr - expectedTTR) * 4, -0.4, 0.5);                 // diversidad corregida por longitud
  s += [0, 0, 0.2, 0.5, 0.8, 1.0][connScore] ?? 0;                // nivel del mejor conector
  s += Math.min(advancedConn * 0.1, 0.3);
  s += clamp(structBonus, 0, 0.8);
  s += avgLen < 7 ? -0.3 : 0;
  s += n < 40 ? -0.5 : n < 70 ? -0.2 : n >= 100 ? 0.2 : 0;
  s -= errs.length * 0.4;

  let fluency = 6;
  if (kind === "speaking" && meta.wpm) {
    const w = meta.wpm;
    fluency = w < 60 ? 3 : w < 85 ? 5 : w < 110 ? 6.5 : w <= 160 ? 8 : 7;
    s += w < 60 ? -0.5 : w < 85 ? -0.25 : w >= 110 && w <= 160 ? 0.2 : 0;
    s -= Math.min(fillers, 6) * 0.08;
  }
  s = clamp(s, 0.6, 4.45); // sin IA no se otorga más de C1 alto
  const crit = {
    range: clamp(Math.round((ttr * 8 + rare * 25) * 10) / 10, 0, 10),
    accuracy: clamp(8 - errs.length * 1.5, 0, 10),
    coherence: clamp(3 + connScore * 1.3, 0, 10),
    register: 5,
    fluency,
  };
  const fb = [];
  fb.push(`Evaluación aproximada sin IA: ${n} palabras, diversidad léxica ${(ttr * 100).toFixed(0)}%, conectores detectados: ${used.slice(0, 5).join(", ") || "ninguno relevante"}.`);
  if (kind === "speaking" && meta.wpm) fb.push(`Ritmo: ${meta.wpm} palabras/min (conversación nativa ≈ 130–160).`);
  if (connScore < 3) fb.push("Usa más conectores de nivel B2–C1 (however, that said, the trade-off is…).");
  if (errs.length) fb.push("Errores típicos detectados.");
  return mk(s, crit, fb.join(" "), errs.map((e) => ({ original: e.split("→")[0].replace(/[«»]/g, "").trim(), better: (e.split("→")[1] || "").replace(/[«»]/g, "").trim(), why_es: String(e), category: e.cat || "other" })), "", kind);
}

function mk(score, criteria, feedback_es, corrections, better_version, kind) {
  return { cefr: levelOf(score), score, criteria, feedback_es, corrections, better_version, source: "heuristic", kind };
}

// ---------------------------------------------------------------------------
// Análisis por reglas (sin IA): fortalezas y debilidades a partir de puntuaciones
// ---------------------------------------------------------------------------
const STRENGTH_TXT = {
  listening: "Entiendes bien el inglés hablado a velocidad natural; es la base para seguir reuniones y debates.",
  speaking: "Te expresas oralmente con soltura relativa frente a tus otras habilidades: buen punto de partida para la práctica conversacional.",
  reading: "Lees con solvencia textos de negocio y tecnología: puedes usar lectura como fuente de vocabulario activo.",
  vocabulary: "Tienes un buen repertorio de vocabulario y expresiones hechas, clave para sonar natural.",
  grammar: "Tu control gramatical es sólido; puedes centrarte en fluidez sin miedo a errores básicos.",
  writing: "Escribes con claridad y estructura: útil para correos y documentos ejecutivos.",
};
const WEAK_TXT = {
  listening: ["Te cuesta seguir el inglés hablado rápido o con implícitos.", "15 min/día de escucha activa con podcasts de tecnología y negocio + shadowing de frases."],
  speaking: ["Tu expresión oral va por detrás de tu comprensión: falta automatizar frases y ganar ritmo.", "Roleplays orales diarios de 5–10 min y grabarte explicando decisiones técnicas."],
  reading: ["La lectura de textos complejos con matices (tono, postura del autor) aún te frena.", "Lee 1 artículo técnico o de negocio al día y resume su postura en 2 frases."],
  vocabulary: ["Te faltan expresiones idiomáticas y colocaciones que usan los nativos en reuniones.", "Tarjetas de repaso espaciado con 10 expresiones/semana, usadas en frases propias."],
  grammar: ["Hay estructuras que todavía no controlas (condicionales, tiempos perfectos, matización).", "Micro-dosis: 1 estructura por semana practicada en frases sobre tu trabajo."],
  writing: ["Tu escritura necesita más precisión y registro (concisión ejecutiva).", "Reescribe 1 correo de trabajo al día en inglés con la regla «conclusión primero»."],
};

export function ruleBasedAnalysis(summary) {
  const skills = Object.entries(summary.skills).filter(([, v]) => v?.score != null).sort((a, b) => b[1].score - a[1].score);
  const strengths = skills.slice(0, 3).map(([k, v]) => ({ title: `${SKILLS[k].name} (${levelLabel(v.score).text})`, detail: STRENGTH_TXT[k] }));
  const weaknesses = skills.slice(-3).reverse().map(([k, v]) => ({ title: `${SKILLS[k].name} (${levelLabel(v.score).text})`, detail: WEAK_TXT[k][0], action: WEAK_TXT[k][1] }));
  const g = levelLabel(summary.global);
  return {
    strengths, weaknesses,
    summary_es: `Tu punto de partida global es ${g.text}. Tu habilidad más fuerte es ${SKILLS[skills[0][0]].name.toLowerCase()} y la que más margen tiene es ${SKILLS[skills[skills.length - 1][0]].name.toLowerCase()}. (Análisis por reglas, sin IA.)`,
    source: "rules",
  };
}
