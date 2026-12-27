// Ciclo de vida de las expresiones: detección de uso, avance de estado, objetivos para
// simulaciones y cola de repaso priorizada (control de carga).
import { getState, update } from "../store.js";
import { today } from "../ui.js";
import { learn, cardContent } from "./model.js";
import { schedule, stageOf, isExpression, STAGES } from "./srs.js";

const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
export function weekStartOf(d = today()) { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toLocaleDateString("sv-SE"); }

// ------------------------------------------------------------------ ¿ha usado la expresión?
const WILD = new Set(["someone", "somebody", "something", "sb", "sth", "x", "y", "z", "etc"]);
const POSS = new Set(["my", "your", "his", "her", "our", "their", "its", "one's"]);
const norm = (t) => String(t || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/…|\.\.\./g, " ").replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
const stem = (w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w);
const same = (a, b) => a === b || stem(a) === stem(b) || (POSS.has(a) && POSS.has(b)) || (["i'm", "i am"].includes(a) && ["i'm", "i am"].includes(b));

// Núcleo de la expresión: sin «to» inicial de los infinitivos ni comodines (someone, something…)
function core(target) {
  let p = norm(target);
  if (p[0] === "to" && p.length > 2) p = p.slice(1);
  return p.filter((w) => !WILD.has(w));
}

// 0..1: qué parte del núcleo aparece en orden en el texto (con huecos de hasta 3 palabras)
export function matchExpression(text, target) {
  const T = norm(text), P = core(target);
  if (!P.length || !T.length) return 0;
  let best = 0;
  for (let i = 0; i < T.length; i++) {
    if (!same(T[i], P[0]) && !(P[1] && same(T[i], P[1]))) continue;
    let j = same(T[i], P[0]) ? 1 : 2, k = i + 1, gap = 0, hit = 1;
    while (j < P.length && k < T.length && gap <= 3) {
      if (same(T[k], P[j])) { hit++; j++; gap = 0; } else gap++;
      k++;
    }
    best = Math.max(best, hit / P.length);
    if (best === 1) break;
  }
  return P.length === 1 ? (best === 1 ? 1 : 0) : best;
}
export const USED = 0.8, PARTIAL = 0.55;

// Hueco en el ejemplo para el ejercicio en contexto: «… ▁▁▁ …» o null si no se encuentra
export function maskExample(example, target) {
  if (!example) return null;
  const words = core(target);
  if (words.length < 1) return null;
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’]");
  const re = new RegExp(words.map((w) => (POSS.has(w) ? "(?:my|your|his|her|our|their|its)" : esc(w) + "\\w{0,3}")).join("[\\s,]+(?:\\w+[\\s,]+){0,2}?"), "i");
  const m = example.match(re);
  if (!m || m[0].length < 3) return null;
  return example.slice(0, m.index) + "▁▁▁▁" + example.slice(m.index + m[0].length);
}

// ------------------------------------------------------------------ estados
export const expressionCards = () => Object.values(learn().cards).filter((c) => isExpression(c) && cardContent(c));

export function stageCounts() {
  const n = [0, 0, 0, 0, 0];
  for (const c of expressionCards()) n[stageOf(c)]++;
  return n;
}

function log(c, entry) { c.uses = [...(c.uses || []), { d: today(), ...entry }].slice(-30); }
function setStage(c, to, src) {
  const from = stageOf(c);
  if (to === from) { c.stage = from; return 0; }
  c.stage = to;
  c.stageLog = [...(c.stageLog || []), { d: today(), from, to, src }].slice(-20);
  return to - from;
}

// Calificar una tarjeta en el repaso.
// produced: la ha dicho (voz o texto), no solo «ver respuesta». mode: cue | context.
// practice: repaso anticipado (fin de semana): si acierta, no adelanta la programación.
export function gradeCard(id, g, { produced = false, ok = null, mode = "cue", practice = false } = {}) {
  let advanced = 0;
  update((s) => {
    let c = s.learn.cards[id];
    if (!c) return;
    const st = stageOf(c);
    const success = produced && g >= 2 && ok !== false;
    if (st != null) {
      if (success && mode === "cue" && st === 0) advanced = setStage(c, 1, "repaso guiado");
      else if (success && mode === "context" && st <= 1) advanced = setStage(c, st + 1, "ejercicio en contexto");
      else if (g === 0 && st === 4) advanced = setStage(c, 3, "fallo en repaso");
      else c.stage = st;
      log(c, { mode, ok: success, src: "review" });
    }
    const early = practice && c.due > today();
    if (early && g >= 2) c.history = [...(c.history || []), { d: today(), g, early: 1 }].slice(-20);
    else {
      c = s.learn.cards[id] = schedule(c, g); // conserva stage, stageLog y uses
      if (c.stage === 3 && g >= 2 && c.interval >= 21) advanced += setStage(c, 4, "repasos espaciados");
    }
  });
  return advanced;
}

// Resultado de las expresiones objetivo de una simulación: used | misused | not_used
export function applyTargetUsage(results, src = "simulación") {
  const out = [];
  update((s) => {
    for (const r of results) {
      const c = s.learn.cards[r.id];
      if (!c) continue;
      const st = stageOf(c);
      let from = st, to = st;
      if (r.status === "used") {
        const spontDays = new Set([...(c.uses || []).filter((u) => u.mode === "spont" && u.ok).map((u) => u.d), today()]).size;
        if (st < 3) to = st + 1;
        else if (st === 3 && spontDays >= 3) to = 4;
        setStage(c, to, src);
        log(c, { mode: "spont", ok: true, src });
        if (c.due <= addDays(today(), 2)) Object.assign(c, schedule(c, 2)); // cuenta como repaso acertado
      } else if (r.status === "misused") {
        if (st === 4) { setStage(c, 3, src); to = 3; }
        c.interval = Math.min(c.interval || 0, 1); c.due = addDays(today(), 1); c.ef = Math.max(1.3, (c.ef || 2.5) - 0.15);
        log(c, { mode: "spont", ok: false, src, quote: r.quote || "" });
      } else {
        if (c.due > addDays(today(), 1)) c.due = addDays(today(), 1);
        log(c, { mode: "target", ok: false, src });
      }
      out.push({ ...r, from, to });
    }
  });
  return out;
}

// ------------------------------------------------------------------ prioridad y carga
// Urgencia (cuánto se ha pasado) + cercanía a avanzar de estado + fallos previos
export function priority(c, d = today()) {
  const overdue = Math.max(0, daysBetween(c.due, d));
  const st = stageOf(c);
  return (overdue + 1) / Math.max(1, c.interval || 1) * 2 + (st === 0 || st === 1 ? 1 : st === 2 ? 0.6 : 0) + (c.lapses || 0) * 0.3 + (isExpression(c) ? 0 : 0.5);
}

// Cola de repaso. scope "due": lo que toca hoy, priorizado · "week": todo lo trabajado esta semana
export function reviewQueue({ max = 20, newLimit = 8, scope = "due", exclude = [] } = {}) {
  const L = learn();
  const d = today();
  const all = Object.values(L.cards).filter((c) => cardContent(c) && !exclude.includes(c.id));
  if (scope === "week") {
    const from = weekStartOf(d);
    const week = all.filter((c) => isExpression(c) && (c.added >= from || (c.history || []).some((h) => h.d >= from) || (c.uses || []).some((u) => u.d >= from)));
    const reviewedToday = (c) => (c.history || []).some((h) => h.d === d);
    return week.filter((c) => !reviewedToday(c)).sort((a, b) => stageOf(a) - stageOf(b) || (b.lapses || 0) - (a.lapses || 0)).slice(0, max);
  }
  const seen = (c) => (c.history?.length || 0) > 0;
  const due = all.filter((c) => seen(c) && c.due <= d).sort((a, b) => priority(b, d) - priority(a, d));
  const introducedToday = all.filter((c) => c.history?.[0]?.d === d).length;
  // si hay muchos repasos atrasados, no meter tarjetas nuevas: no saturar
  const room = Math.max(0, max - due.length);
  const fresh = all.filter((c) => !seen(c) && c.due <= d).sort((a, b) => (a.added || "").localeCompare(b.added || "")).slice(0, Math.min(room, Math.max(0, newLimit - introducedToday)));
  return [...due.slice(0, max), ...fresh].slice(0, max);
}
export const dueCount = () => reviewQueue({ max: 999, newLimit: 0 }).length;

// ------------------------------------------------------------------ objetivos de una simulación
export function pickTargets(n = 4, { register = null, scope = "due", exclude = [] } = {}) {
  const d = today();
  const from = weekStartOf(d);
  const targetedToday = new Set((getState().learn.roleplays || []).filter((r) => r.date === d).flatMap((r) => (r.targets || []).map((t) => t.id)));
  let pool = expressionCards().filter((c) => !exclude.includes(c.id) && !targetedToday.has(c.id));
  if (scope === "week") {
    const wk = pool.filter((c) => c.added >= from || (c.history || []).some((h) => h.d >= from) || (c.uses || []).some((u) => u.d >= from));
    if (wk.length >= 3) pool = wk;
  }
  // foco del último resumen semanal: lo que se resistía sale antes como objetivo
  const focus = new Set(Object.values(getState().learn.progress?.weekly || {}).filter((w) => w.d && daysBetween(w.d, d) <= 8).flatMap((w) => w.focus_expr || []));
  const score = (c) => {
    const st = stageOf(c);
    if (focus.has(c.id)) return 10 + Math.random();
    const overdue = daysBetween(c.due, d);
    let s = [0.4, 2, 3, 1.5, 0.2][st];
    if (st === 0 && c.history?.length) s += 0.6;
    if (overdue >= 0) s += 2; else if (overdue >= -3) s += 1;
    if (register && cardContent(c)?.register === register) s += 0.5;
    return s + Math.random() * 0.3;
  };
  return pool.map((c) => ({ c, s: score(c) })).sort((a, b) => b.s - a.s).slice(0, n).map(({ c }) => {
    const k = cardContent(c);
    return { id: c.id, en: k.target, es: k.front, stage: stageOf(c) };
  });
}

// Detección local (sin IA) en los turnos del alumno
export function detectUsage(targets, userTexts) {
  const text = userTexts.join(" \n ");
  return targets.map((t) => {
    const sc = Math.max(0, ...userTexts.map((u) => matchExpression(u, t.en)), matchExpression(text, t.en) * 0.95);
    return { id: t.id, en: t.en, status: sc >= USED ? "used" : sc >= PARTIAL ? "misused" : "not_used", score: Math.round(sc * 100) / 100 };
  });
}

// Mezcla la valoración de la IA con la detección local (la detección literal manda si la IA no la vio)
export function mergeUsage(targets, local, aiList = []) {
  return targets.map((t) => {
    const l = local.find((x) => x.id === t.id) || { status: "not_used" };
    const i = targets.indexOf(t);
    const a = aiList.find((x) => x.en && core(x.en).join(" ") === core(t.en).join(" ")) || (aiList.length === targets.length ? aiList[i] : null);
    let status = a?.status || l.status;
    if (l.status === "used" && status === "not_used") status = "used";
    return { id: t.id, en: t.en, es: t.es, status, quote: a?.quote || "", comment_es: a?.comment_es || (status === "misused" ? "La has usado de forma incompleta o forzada." : "") };
  });
}

// ------------------------------------------------------------------ resumen semanal de expresiones
export function weekExpressionReport(from = weekStartOf()) {
  const to = addDays(from, 6);
  const inWeek = (d) => d >= from && d <= to;
  const cards = expressionCards();
  const name = (c) => cardContent(c)?.target;
  const advanced = cards.filter((c) => (c.stageLog || []).some((l) => inWeek(l.d) && l.to > l.from));
  const mastered = cards.filter((c) => stageOf(c) >= 3 && ((c.stageLog || []).some((l) => inWeek(l.d)) || (c.uses || []).some((u) => inWeek(u.d) && u.ok)));
  const resisting = cards.map((c) => {
    const fails = (c.history || []).filter((h) => inWeek(h.d) && h.g <= 1).length + (c.uses || []).filter((u) => inWeek(u.d) && !u.ok).length;
    return { c, fails };
  }).filter((x) => x.fails >= 2 || (x.fails >= 1 && stageOf(x.c) <= 1)).sort((a, b) => b.fails - a.fails);
  const worked = cards.filter((c) => c.added >= from && c.added <= to || (c.history || []).some((h) => inWeek(h.d)) || (c.uses || []).some((u) => inWeek(u.d)));
  return {
    worked: worked.length,
    advanced: advanced.map((c) => ({ en: name(c), stage: STAGES[stageOf(c)].name })),
    mastered: mastered.map((c) => ({ en: name(c), stage: STAGES[stageOf(c)].name })),
    resisting: resisting.slice(0, 8).map(({ c, fails }) => ({ id: c.id, en: name(c), stage: STAGES[stageOf(c)].name, fails })),
  };
}
