// Perfil adaptativo del alumno: en qué flojea y qué se le da mejor, con datos REALES.
// Combina (a) la última prueba de nivel, (b) el rendimiento de los últimos 14 días en cada
// habilidad (notas de las secciones y ejercicios pieza a pieza) y (c) los errores recurrentes.
// El generador de sesiones lo usa para repartir el tiempo: más a lo flojo, mantenimiento a lo fuerte.
import { getState } from "../store.js";
import { today } from "../ui.js";
import { learn, minutesPerDay, latestTest } from "./model.js";
import { activePatterns } from "./errors.js";
import { skillOfCategory, SKILL_ES } from "./grading.js";

// Habilidades que la sesión entrena (pronunciación y fluidez se agrupan con la expresión oral en la prueba)
export const TRAIN_SKILLS = ["speaking", "listening", "vocabulary", "grammar", "reading", "pronunciation"];
const TEST_KEY = { speaking: "speaking", listening: "listening", vocabulary: "vocabulary", grammar: "grammar", reading: "reading", pronunciation: "speaking" };
const ITEM_SKILL = { fluency: "speaking", register: "speaking", speaking: "speaking", listening: "listening", vocabulary: "vocabulary", grammar: "grammar", reading: "reading", pronunciation: "pronunciation" };
const MODULE_SKILL = { roleplay: "speaking", scripts: "speaking", listening: "listening", reallisten: "listening", reading: "reading", drills: "grammar", review: "vocabulary", chunks: "vocabulary", shadowing: "pronunciation" };
const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };

// Tiempo de la sesión de un día: el elegido al empezar o el habitual del perfil
export const sessionMinutes = (d = today()) => getState().learn?.dayMinutes?.[d] ?? minutesPerDay();
export const chosenMinutes = (d = today()) => getState().learn?.dayMinutes?.[d] ?? null;

// need: 0 (dominado) … 1 (lo más flojo). level: 1–5 (A2–C2) de la prueba. perf: 0–10 reciente (o null).
export function skillProfile(d = today()) {
  const t = latestTest();
  const L = learn();
  const from = addDays(d, -14);
  const acc = Object.fromEntries(TRAIN_SKILLS.map((k) => [k, { ok: 0, n: 0, sc: [] }]));
  for (const [k, ses] of Object.entries(L.sessions || {})) {
    if (k < from || k > d) continue;
    for (const st of ses.steps || []) {
      const g = st.grade;
      if (!g) continue;
      const ms = MODULE_SKILL[st.module];
      if (ms && g.score != null) acc[ms].sc.push(g.score);
      for (const it of g.items || []) { const s = ITEM_SKILL[it.skill]; if (s) { acc[s].n++; if (it.ok) acc[s].ok++; } }
    }
  }
  // errores recurrentes sin dominar: empujan su habilidad
  const pressure = {};
  for (const p of activePatterns()) { const s = ITEM_SKILL[skillOfCategory(p.category)] || "grammar"; pressure[s] = (pressure[s] || 0) + Math.min(0.15, p.count * 0.03); }

  const out = {};
  for (const k of TRAIN_SKILLS) {
    const level = t?.skills?.[TEST_KEY[k]]?.score ?? 2.8;
    const a = acc[k];
    const parts = [];
    if (a.n >= 4) parts.push((a.ok / a.n) * 10);
    if (a.sc.length) parts.push(a.sc.reduce((x, y) => x + y, 0) / a.sc.length);
    const perf = parts.length ? parts.reduce((x, y) => x + y, 0) / parts.length : null;
    // nivel: lejos de C2 = más necesidad. Rendimiento: por debajo de 8/10 = más necesidad.
    const fromLevel = Math.max(0, Math.min(1, (5 - level) / 3.5));
    const fromPerf = perf == null ? null : Math.max(0, Math.min(1, (8.5 - perf) / 6));
    const evidence = Math.min(1, (a.n + a.sc.length * 3) / 20); // cuanto más dato reciente, más pesa
    let need = fromPerf == null ? fromLevel : fromLevel * (1 - 0.6 * evidence) + fromPerf * 0.6 * evidence;
    need = Math.min(1, need + (pressure[k] || 0));
    // hablar es la prioridad del alumno (directivos y nativos): nunca baja de un mínimo
    if (k === "speaking") need = Math.max(need, 0.45);
    out[k] = { need: Math.round(need * 100) / 100, level, perf: perf == null ? null : Math.round(perf * 10) / 10, samples: a.n + a.sc.length };
  }
  const sorted = TRAIN_SKILLS.slice().sort((a, b) => out[b].need - out[a].need);
  return { skills: out, focus: sorted.slice(0, 2), strong: sorted.slice(-2).filter((k) => out[k].need < 0.35), sorted };
}

export const skillName = (k) => ({ speaking: "Expresión oral", listening: "Comprensión auditiva", vocabulary: "Vocabulario y expresiones", grammar: "Gramática", reading: "Comprensión lectora", pronunciation: "Pronunciación y fluidez" }[k] || SKILL_ES[k] || k);
