// Generador de la sesión diaria — currículo en espiral.
// Entre semana: ~60-70 % contenido nuevo y ~30-40 % de días anteriores, INTERCALADO:
//   [Pendiente de ayer] → calentamiento mixto → frases nuevas → repaso A → escucha/guion → repaso B → simulación
//   (la simulación mezcla la situación de hoy con una anterior y esconde 3-6 expresiones objetivo).
// Sábado: consolidación (25-30 min). Domingo: reto semanal + resumen. Son extra: no rompen la racha.
// Control de carga: respeta los minutos/día; con muchos repasos atrasados, menos frases nuevas.
import { update, getState } from "../store.js";
import { today, uid } from "../ui.js";
import { learn, currentPhaseKey, cardContent } from "./model.js";
import { activePatterns, errorGroups } from "./errors.js";
import { dueCount, expressionCards, weekStartOf } from "./expressions.js";
import { stageOf } from "./srs.js";
import { CHUNKS, SITUATIONS } from "../data/chunks.js";
import { gradeResult } from "./grading.js";
import { reinforcementFor, exerciseSize, markScheduled, markDone, reinforcementLabel } from "./daily.js";
import { skillProfile, sessionMinutes, skillName } from "./profile.js";

// 3: tiempo elegido cada día, reparto adaptativo por habilidad, refuerzo al inicio, notas por sección
export const SESSION_MODEL = 3;

const DAY = [
  null, // domingo: reto semanal
  { reg: "coloquial", focus: "Coloquial: small talk, networking, humor", personas: ["afterwork", "networking"], sits: ["smalltalk", "afterwork", "networking"] },
  { reg: "ejecutivo", focus: "Ejecutivo: propuestas, negociación, discrepar con tacto", personas: ["cfo", "po"], sits: ["recommend", "disagree", "negotiate", "pushback", "badnews"] },
  { reg: "tecnico", focus: "Técnico senior: arquitectura, trade-offs, defender decisiones", personas: ["engineer", "risk"], sits: ["defend", "tradeoffs", "clarify", "uncertainty", "buytime"] },
  { reg: "ejecutivo", focus: "Entrevistas: historias STAR y presentación personal", personas: ["interviewer"], sits: ["interview", "buytime", "uncertainty"], interview: true },
  { reg: "ejecutivo", focus: "Mixto: repaso de la semana y riesgos", personas: ["risk", "po", "engineer"], sits: ["recap", "close", "feedback", "interrupt"] },
  null, // sábado: consolidación
];

// Qué hace el personaje para que el alumno necesite cada situación (se le pasa a la IA)
export const SITUATION_TWIST = {
  disagree: "At some point, propose something debatable so the learner has to disagree politely.",
  recommend: "Ask the learner for a clear recommendation and what they need from you.",
  clarify: "At some point give a vague or overly technical explanation so the learner has to ask for clarification.",
  buytime: "Ask a tough, unexpected question that forces the learner to buy a few seconds before answering.",
  close: "Near the end, let the learner wrap up the meeting and agree on next steps.",
  smalltalk: "Open with some casual small talk (weekend, travel, weather) before getting to business.",
  interrupt: "At some point talk at length so the learner needs to interrupt you and take the floor.",
  badnews: "Ask for a status update in a way that makes the learner deliver bad news (a delay, a risk or a cut).",
  negotiate: "Push for more scope, less budget or a tighter deadline so the learner has to negotiate.",
  defend: "Challenge one of the learner's technical decisions and make them defend it.",
  tradeoffs: "Ask the learner to compare two options and explain the trade-offs.",
  uncertainty: "Ask something the learner cannot know for sure, so they must admit uncertainty credibly.",
  recap: "Let the discussion get a bit messy so the learner needs to summarize and check alignment.",
  interview: "Ask the learner about their background and one concrete achievement.",
  networking: "Act as if you have just met and are curious about what the learner does.",
  afterwork: "Make a light joke or share a funny anecdote and see how the learner reacts.",
  pushback: "Raise a strong objection and keep pressing on it.",
  feedback: "Ask the learner for feedback on something you did, or give them some candid feedback.",
};

const LISTEN_KINDS = { coloquial: ["podcast", "founder"], ejecutivo: ["earnings", "meeting", "interview"], tecnico: ["talk", "podcast", "meeting"] };
const PRIORITY = ["chunks", "listening", "reading", "scripts", "drills", "reallisten"]; // qué se rescata primero de ayer
const MIX = { shadowing: 0.5, chunks: 0, review: 1, listening: 0, reading: 0, reallisten: 0, scripts: 0.2, drills: 0.6, roleplay: 0.4, weekly: 1, reinforce: 1 };

const r5 = (x) => Math.max(5, Math.round(x / 5) * 5);
const pick = (arr, seed) => arr[((seed % arr.length) + arr.length) % arr.length];
const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
const WEEKDAY_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export function dayInfo(date = new Date()) {
  const wd = date.getDay();
  if (wd === 6) return { reg: "ejecutivo", focus: "Sábado: consolidación de la semana (extra)", extra: true, kind: "consolidation" };
  if (wd === 0) return { reg: "ejecutivo", focus: "Domingo: reto semanal y resumen (extra)", extra: true, kind: "challenge" };
  return DAY[wd];
}

// ------------------------------------------------------------------ contexto
const introduced = (sit) => CHUNKS.filter((c) => c.situation === sit && learn().cards["chunk:" + c.id]).length;
const remaining = (sit) => CHUNKS.filter((c) => c.situation === sit).length - introduced(sit);

// Situaciones trabajadas antes de `d` (más recientes primero)
export function priorSituations(d) {
  const L = learn();
  const out = [];
  for (const k of Object.keys(L.sessions).filter((x) => x < d).sort().reverse()) {
    for (const st of L.sessions[k].steps || []) {
      const s = st.params?.situation;
      if (s && !out.includes(s)) out.push(s);
    }
  }
  for (const c of Object.values(L.cards)) {
    const ch = c.kind === "chunk" && CHUNKS.find((x) => x.id === c.ref);
    if (ch && c.added < d && !out.includes(ch.situation)) out.push(ch.situation);
  }
  return out;
}

// Situaciones de la semana en curso (para el fin de semana)
export function weekSituations(d = today()) {
  const L = learn();
  const from = weekStartOf(d);
  const out = [];
  for (const k of Object.keys(L.sessions).filter((x) => x >= from && x < d).sort()) {
    for (const st of L.sessions[k].steps || []) { const s = st.params?.situation; if (s && !out.includes(s)) out.push(s); }
  }
  return out;
}

// Ejemplos de expresiones de días anteriores para el calentamiento (shadowing)
function recycledShadow(d, n, { week = false } = {}) {
  const from = week ? weekStartOf(d) : "0000";
  const cards = expressionCards().filter((c) => c.added < d && c.added >= from || (week && (c.history || []).some((h) => h.d >= from)));
  const sorted = cards.sort((a, b) => stageOf(a) - stageOf(b) || (a.due || "").localeCompare(b.due || ""));
  return sorted.slice(0, n).map((c) => {
    const k = cardContent(c);
    return { id: c.id, text: k.example || k.target, context: "Repaso · " + k.front, register: k.register, level: CHUNKS.find((x) => x.id === c.ref)?.level };
  });
}

// ------------------------------------------------------------------ pendiente de la última sesión
function carryOver(d) {
  const L = learn();
  const prevKey = Object.keys(L.sessions).filter((k) => k < d).sort().at(-1);
  if (!prevKey || daysBetween(prevKey, d) > 7) return null;
  const prev = L.sessions[prevKey];
  if ((prev.extra || prev.light) && !prev.closedAt) return null; // fin de semana: extra, no se arrastra (salvo si lo cerraste a medias)
  const undone = (prev.steps || []).filter((s) => !s.done && s.module !== "review" && s.block !== "warmup" && s.block !== "reinforce" && !s.carried && !s.fromBacklog);
  const roleplay = undone.find((s) => s.module === "roleplay");
  const rest = undone.filter((s) => s.module !== "roleplay").sort((a, b) => PRIORITY.indexOf(a.module) - PRIORITY.indexOf(b.module));
  const when = prevKey === addDays(d, -1) ? "de ayer" : `del ${WEEKDAY_ES[new Date(prevKey + "T12:00:00").getDay()]}`;
  const label = prev.closedAt ? `Lo que quedó ${when}` : `Pendiente ${when}`;
  let pending = null;
  if (rest[0]) {
    const s = rest[0];
    const params = { ...(s.params || {}) };
    if (s.module === "chunks") params.newCount = Math.min(3, params.newCount || 3);
    if (s.module === "drills") params.count = Math.min(4, params.count || 4);
    pending = { block: "pending", module: s.module, title: `${label}: ${s.title}`, baseTitle: s.title, minutes: Math.min(10, s.minutes || 10), params, carried: true, from: prevKey };
  }
  const backlog = rest.slice(1).map((s) => ({ id: uid("bl"), module: s.module, title: s.title, minutes: s.minutes, params: s.params || {}, from: prevKey, added: d }));
  // una simulación sin hacer no se arrastra: su situación se mezcla en la de hoy
  return { prevKey, label, pending, backlog, blendSituation: roleplay?.params?.situation || null };
}

// ------------------------------------------------------------------ piezas comunes
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
const TURNS = (min) => clampN(Math.round(min * 0.8), 4, 14);           // intervenciones de la simulación
const LISTEN_LEN = (min) => clampN(Math.round((min / 8) * 100) / 100, 0.5, 1.5); // factor de longitud del audio
const READ_WORDS = (min) => clampN(Math.round(min * 55), 120, 700);       // palabras del texto de lectura
const hasErrors = () => activePatterns().length > 0 || errorGroups().length > 0;
const CAP = { drills: 12, listening: 15, reading: 15, scripts: 15, reallisten: 20 }; // máximo por sección de relleno
// días desde la última vez que se hizo alguno de estos módulos (99 si nunca)
function sinceLast(mods, d) {
  const k = Object.keys(learn().sessions).filter((x) => x < d && learn().sessions[x].steps?.some((s) => s.done && mods.includes(s.module))).sort().at(-1);
  return k ? daysBetween(k, d) : 99;
}

function reinforceStep(d, M) {
  const r = reinforcementFor(d);
  if (!r) return null;
  const size = exerciseSize(M);
  return { block: "reinforce", module: "reinforce", title: `${reinforcementLabel(r.from, d)}: tus puntos flojos`, minutes: size.minutes, params: { from: r.from, items: size.items } };
}

function focusNote(prof, M, compact) {
  const f = prof.focus.map(skillName);
  const s = prof.strong.map(skillName);
  return `${compact ? `Con ${M} min hoy nos centramos` : "Hoy pesa más"} en ${f.join(" y ")}: es donde más flojeas ahora mismo.${s.length ? ` ${s.join(" y ")} ${s.length > 1 ? "van" : "va"} en mantenimiento (es tu punto fuerte).` : ""}`;
}

// Un paso dedicado a una habilidad, dimensionado a sus minutos
function skillStep(k, min, c) {
  switch (k) {
    case "speaking": return { block: "main", module: "roleplay", title: "Simulación corta", minutes: min, params: { personaId: c.persona, pressure: c.pressure, turns: TURNS(min), situation: c.situation, blend: c.blend, targets: 3 } };
    case "listening": return { block: "main", module: "listening", title: "Escucha dirigida", minutes: min, params: { register: c.day.reg, kind: pick(LISTEN_KINDS[c.day.reg], c.seed), boost: c.phase === "presion" ? 0.3 : 0, length: LISTEN_LEN(min) } };
    case "reading": return { block: "main", module: "reading", title: "Lectura profesional", minutes: min, params: { register: c.day.reg, words: READ_WORDS(min), questions: min <= 6 ? 3 : 4 } };
    case "grammar": return { block: "main", module: "drills", title: "Corrección de tus errores recurrentes", minutes: min, params: { count: clampN(Math.round(min / 1.2), 3, 8) } };
    case "pronunciation": return { block: "main", module: "shadowing", title: "Shadowing: pronunciación y ritmo", minutes: min, params: { register: c.day.reg, count: clampN(Math.round(min / 1.3), 3, 8), items: recycledShadow(c.d, 2) } };
    default: return c.overloaded
      ? { block: "main", module: "review", title: "Repaso de expresiones", minutes: min, params: { max: Math.max(4, Math.round(min * 1.6)), slot: 3 } }
      : { block: "main", module: "chunks", title: "Frases nuevas: " + (SITUATIONS.find((s) => s.key === c.situation)?.name || c.situation), minutes: min, params: { situation: c.situation, newCount: clampN(Math.round(min / 1.5), 2, 6) } };
  }
}

// ------------------------------------------------------------------ entre semana
function weekday(date, d) {
  const L = learn();
  const M = sessionMinutes(d);
  const phase = currentPhaseKey();
  const day = DAY[date.getDay()];
  const seed = Math.floor(date.getTime() / 86400000);
  const prof = skillProfile(d);
  const need = (k) => prof.skills[k]?.need ?? 0.5;
  const pressure = phase === "base" ? 1 : phase === "situaciones" ? 2 : 3;
  const persona = pick(day.personas, Math.floor(seed / 7));
  const due = dueCount();
  const heavy = due > 25, overloaded = due > 50;

  // situación nueva de hoy: la del foco con más frases aún por aprender (progresivo)
  const sits = [...day.sits].sort((a, b) => (remaining(b) > 0) - (remaining(a) > 0) || introduced(a) - introduced(b) || day.sits.indexOf(a) - day.sits.indexOf(b));
  const situation = remaining(sits[0]) > 0 ? sits[0] : pick(day.sits, seed);
  const carry = carryOver(d);
  const prior = priorSituations(d).filter((s) => s !== situation);
  const blend = carry?.blendSituation && carry.blendSituation !== situation ? carry.blendSituation : prior[0] || pick(DAY[((date.getDay() + 3) % 5) + 1].sits, seed);
  const c = { d, day, seed, phase, persona, pressure, situation, blend, overloaded };

  const compact = M <= 20;
  const rf = reinforceStep(d, M);
  let pending = carry?.pending || null;
  if (pending && compact) {
    // sesión corta: lo de ayer se reprograma, hoy solo refuerzo + foco
    carry.backlog.unshift({ id: uid("bl"), module: pending.module, title: pending.baseTitle, minutes: pending.minutes, params: pending.params, from: carry.prevKey, added: d });
    pending = null;
  }
  if (pending) pending.minutes = Math.min(pending.minutes, M <= 30 ? 5 : 10);
  const steps = [];
  if (rf) steps.push(rf);
  if (pending) steps.push(pending);
  let B = M - (rf?.minutes || 0) - (pending?.minutes || 0);
  const result = (extra = {}) => ({
    focus: day.focus, focusNote: focusNote(prof, M, compact), profile: { focus: prof.focus, strong: prof.strong }, register: day.reg, steps,
    carry: carry && { prevKey: carry.prevKey, backlog: carry.backlog, label: carry.label },
    load: { due, heavy, overloaded }, ...extra,
  });

  // --- sesión corta: refuerzo + las 2 habilidades más flojas (+ un repaso espaciado si toca)
  if (compact) {
    B = Math.max(B, 6);
    const focus = [...new Set(prof.sorted.map((k) => (k === "grammar" && !hasErrors() ? "speaking" : k)))].slice(0, 2);
    const R = due > 0 && B >= 10 ? clampN(Math.round(B * 0.2), 2, 4) : 0;
    const rest = B - R;
    const parts = rest < 9 ? [rest] : (() => { const w0 = need(focus[0]) / (need(focus[0]) + need(focus[1]) || 1); const a = clampN(Math.round(rest * w0), 4, rest - 4); return [a, rest - a]; })();
    parts.forEach((min, i) => {
      steps.push(skillStep(focus[i], min, c));
      if (i === 0 && R) steps.push({ block: "main", module: "review", title: "Repaso rápido", minutes: R, params: { max: Math.max(3, Math.round(R * 1.6)), slot: 1 } });
    });
    if (R && parts.length === 1) { /* ya insertado tras el primero */ }
    return result();
  }

  // --- sesión completa: estructura en espiral con el tiempo repartido según el perfil
  const warm = (M <= 30 ? 4 : M <= 60 ? 5 : M <= 90 ? 7 : 9) + (need("pronunciation") > 0.65 && M > 30 ? 1 : 0);
  const R = clampN(Math.round(M * (0.1 + need("vocabulary") * 0.08)) + (heavy ? 2 : 0), 4, 12);
  B -= warm + R;
  const newCount = overloaded ? 0 : heavy ? 2 : Math.max(2, Math.round((M <= 30 ? 3 : M <= 60 ? 5 : 7) * (0.7 + need("vocabulary") * 0.6)));
  let rpMin = Math.min(25, Math.max(8, r5(B * (0.32 + need("speaking") * 0.28))));
  let chunksMin = newCount ? Math.max(4, Math.round(newCount * 1.2)) : 0;
  if (B - rpMin - chunksMin < 0) chunksMin = B - rpMin >= 4 ? B - rpMin : 0;
  let fillMin = Math.max(0, B - rpMin - chunksMin);

  // relleno: lo pendiente de días anteriores y las habilidades que más lo necesitan
  const bl = (L.backlog || []).filter((x) => x.added < d && (!x.usedOn || x.usedOn === d)).sort((a, b) => a.from.localeCompare(b.from))[0];
  const cand = [];
  if (bl) cand.push({ w: 9, module: bl.module, title: `Reprogramado: ${bl.title}`, make: () => bl.params, fromBacklog: bl.id });
  // mantenimiento: lo que ya dominas vuelve cada pocos días para no perderlo
  const maint = (mods, every) => (sinceLast(mods, d) >= every ? 0.9 : 0);
  const SKILL_OF = { listening: "listening", reallisten: "listening", reading: "reading", drills: "grammar", scripts: "speaking" };
  cand.push({ w: 0.4 + need("listening") * 1.8 + (phase === "base" ? 0.2 : 0) + maint(["listening", "reallisten"], 3), module: "listening", title: "Escucha dirigida", make: (m) => skillStep("listening", m, c).params });
  cand.push({ w: 0.3 + need("reading") * 1.8 + maint(["reading"], 4), module: "reading", title: "Lectura profesional", make: (m) => skillStep("reading", m, c).params });
  if (day.interview || phase !== "base" || M >= 90) {
    const type = day.interview ? pick(["star", "pitch30", "pitch120"], seed) : day.reg === "tecnico" ? "project_eng" : day.reg === "ejecutivo" ? "project_exec" : "pitch30";
    cand.push({ w: (day.interview ? 2.0 : phase === "presion" ? 1.2 : 0.6) + need("speaking") * 0.6, module: "scripts", title: "Guion y preguntas sorpresa", make: () => ({ type, mode: phase === "presion" ? "without" : "auto" }) });
  }
  if (M >= 90) cand.push({ w: 0.5 + need("listening"), module: "reallisten", title: "Contenido real recomendado", make: () => ({ register: day.reg }) });
  if (hasErrors()) cand.push({ w: 0.4 + need("grammar") * 2, module: "drills", title: "Corrección de tus errores recurrentes", make: (m) => skillStep("grammar", m, c).params });
  cand.sort((a, b) => b.w - a.w);
  const fillers = [];
  for (const f of cand) {
    if (fillMin < 4) break;
    if (fillers.some((x) => x.module === f.module)) continue;
    const cap = need(SKILL_OF[f.module]) < 0.35 ? 8 : CAP[f.module] || 15; // lo que dominas: hueco corto de mantenimiento
    const m = Math.min(cap, fillMin >= 14 && fillers.length === 0 ? Math.max(4, Math.round(fillMin * 0.55)) : fillMin);
    fillers.push({ module: f.module, title: f.title, minutes: m, params: f.make(m), ...(f.fromBacklog ? { fromBacklog: f.fromBacklog } : {}) });
    fillMin -= m;
  }
  // lo que sobre, a hablar (hasta 30 min seguidos); si aún sobra, más repaso espaciado
  const extraRp = Math.min(fillMin, Math.max(0, 30 - rpMin));
  rpMin += extraRp; fillMin -= extraRp;

  const tN = M <= 30 ? 3 : M <= 60 ? 4 : M <= 90 ? 5 : 6;
  const RA = R >= 6 ? Math.ceil(R / 2) : R, RB = (R >= 6 ? R - RA : 0) + fillMin;
  const shadowItems = recycledShadow(d, Math.floor((M <= 30 ? 4 : 6) / 2));
  steps.push({ block: "warmup", module: "shadowing", title: shadowItems.length ? "Calentamiento: shadowing (nuevo + días anteriores)" : "Calentamiento: shadowing", minutes: warm, params: { register: day.reg, count: M <= 30 ? 4 : 6, items: shadowItems } });
  if (chunksMin) steps.push({ block: "main", module: "chunks", title: "Frases nuevas: " + (SITUATIONS.find((s) => s.key === situation)?.name || situation), minutes: chunksMin, params: { situation, newCount } });
  steps.push({ block: "main", module: "review", title: "Repaso rápido", minutes: RA, params: { max: Math.max(4, Math.round(RA * 1.6)), slot: 1 } });
  for (const f of fillers) steps.push({ block: "main", ...f });
  if (RB) steps.push({ block: "main", module: "review", title: "Repaso rápido (2)", minutes: RB, params: { max: Math.max(3, Math.round(RB * 1.6)), slot: 2 } });
  steps.push({ block: "main", module: "roleplay", title: blend ? "Simulación combinada (hoy + días anteriores)" : "Simulación", minutes: rpMin, params: { personaId: persona, pressure, turns: TURNS(rpMin), situation, blend, targets: tN } });

  return result({ backlogUsed: bl && fillers.some((f) => f.fromBacklog === bl.id) ? bl.id : null, load: { due, heavy, overloaded, newCount } });
}

// ------------------------------------------------------------------ fin de semana (se escala al tiempo elegido)
const scaleSteps = (steps, f) => steps.map((s) => ({ ...s, minutes: Math.max(3, Math.round(s.minutes * f)), params: { ...s.params, ...(s.params.max ? { max: Math.max(3, Math.round(s.params.max * f)) } : {}), ...(s.params.turns ? { turns: TURNS(s.minutes * f) } : {}) } }));

function saturday(date, d) {
  const sits = weekSituations(d);
  const situation = sits[0] || "smalltalk", blend = sits[1] || sits[0] || "recommend";
  const L = learn();
  const from = weekStartOf(d);
  const used = Object.keys(L.sessions).filter((k) => k >= from && k < d).flatMap((k) => L.sessions[k].steps.filter((s) => s.module === "roleplay").map((s) => s.params?.personaId)).filter(Boolean);
  const persona = used.at(-1) || "po";
  const items = recycledShadow(d, 5, { week: true });
  const M = sessionMinutes(d);
  const rf = reinforceStep(d, M);
  const base = [
    { block: "warmup", module: "shadowing", title: "Calentamiento: ejemplos de la semana", minutes: 5, params: { count: 5, items } },
    { block: "main", module: "review", title: "Repaso de la semana (1)", minutes: 8, params: { scope: "week", max: 12, slot: 1 } },
    { block: "main", module: "roleplay", title: "Minisimulación: situaciones de la semana", minutes: 8, params: { personaId: persona, pressure: 2, turns: 6, situation, blend, targets: 4, targetScope: "week" } },
    { block: "main", module: "review", title: "Repaso de la semana (2)", minutes: 6, params: { scope: "week", max: 10, slot: 2 } },
  ];
  const f = clampN((M - (rf?.minutes || 0)) / 27, 0.4, 2.5);
  return {
    focus: "Sábado · Consolidación: todo lo de la semana, intercalado", register: "ejecutivo", extra: true, kind: "consolidation",
    steps: [...(rf ? [rf] : []), ...scaleSteps(f < 0.6 ? base.filter((s) => s.module !== "shadowing" && s.params.slot !== 2) : base, f)],
  };
}

function sunday(date, d) {
  const sits = weekSituations(d);
  const M = sessionMinutes(d);
  const rf = reinforceStep(d, M);
  const f = clampN((M - (rf?.minutes || 0)) / 25, 0.5, 2.5);
  return {
    focus: "Domingo · Reto semanal: conversación libre con lo aprendido", register: "ejecutivo", extra: true, kind: "challenge",
    steps: [...(rf ? [rf] : []), ...scaleSteps([
      { block: "warmup", module: "review", title: "Activación: expresiones de la semana", minutes: 5, params: { scope: "week", max: 6, slot: 1 } },
      { block: "main", module: "roleplay", title: "Reto semanal: conversación libre", minutes: 15, params: { challenge: true, turns: 10, pressure: 2, sits: sits.slice(0, 4), targets: 6, targetScope: "week" } },
    ], f), { block: "closing", module: "weekly", title: "Resumen semanal: qué dominas, qué se resiste y foco", minutes: 5, params: {} }],
  };
}

// ------------------------------------------------------------------ API
export function buildSession(date = new Date()) {
  const d = date.toLocaleDateString("sv-SE");
  const wd = date.getDay();
  const core = wd === 6 ? saturday(date, d) : wd === 0 ? sunday(date, d) : weekday(date, d);
  const steps = core.steps.map((s, i) => ({ ...s, mix: MIX[s.module] ?? 0, id: "s" + i, done: false, result: null }));
  const recycled = steps.reduce((a, s) => a + s.minutes * (s.module === "shadowing" && !s.params?.items?.length ? 0 : s.mix), 0);
  const total = steps.reduce((a, s) => a + s.minutes, 0);
  return {
    model: SESSION_MODEL, date: d, createdAt: new Date().toISOString(), minutes: sessionMinutes(d), phase: currentPhaseKey(),
    focus: core.focus, focusNote: core.focusNote || "", profile: core.profile || null, register: core.register, light: false, extra: !!core.extra, kind: core.kind || "weekday",
    reviewShare: total ? Math.round((recycled / total) * 100) / 100 : 0, totalMinutes: total,
    carry: core.carry || null, backlogUsed: core.backlogUsed || null, load: core.load || null,
    steps,
  };
}

export function todaySession({ regenerate = false } = {}) {
  const L = learn();
  const d = today();
  const cur = L.sessions[d];
  const stale = cur && cur.minutes !== sessionMinutes(d) && !cur.steps.some((x) => x.done);
  const old = cur && cur.model !== SESSION_MODEL;
  if (!cur || regenerate || stale || old) {
    const s = buildSession();
    if (old) {
      // sesión de hoy creada con el modelo anterior: conservar lo ya hecho y guardar la original
      for (const st of cur.steps.filter((x) => x.done)) {
        const m = s.steps.find((x) => !x.done && x.module === st.module && x.block !== "pending");
        if (m) Object.assign(m, { done: true, result: st.result, grade: st.grade || null, doneAt: st.doneAt });
      }
      s.replaced = structuredClone(cur);
    }
    update((st) => {
      const Ls = st.learn;
      Ls.sessions[d] = s;
      Ls.backlog ||= [];
      // lo no prioritario de la última sesión, reprogramado (una sola vez por sesión de origen)
      if (s.carry?.prevKey && Ls.sessions[s.carry.prevKey] && Ls.sessions[s.carry.prevKey].carriedTo !== d) {
        Ls.sessions[s.carry.prevKey].carriedTo = d;
        Ls.backlog.push(...s.carry.backlog);
      }
      if (s.backlogUsed) { const b = Ls.backlog.find((x) => x.id === s.backlogUsed); if (b) b.usedOn = d; }
      // limpiar: lo ya programado otro día y lo de hace más de 10 días; máximo 6
      Ls.backlog = Ls.backlog.filter((x) => !(x.usedOn && x.usedOn < d) && daysBetween(x.from, d) <= 10).slice(-6);
      // conservar los últimos 200 días (historial del plan de 180)
      const keys = Object.keys(Ls.sessions).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete Ls.sessions[k];
    });
    const rf = s.steps.find((x) => x.module === "reinforce");
    if (rf) markScheduled(rf.params.from, d);
  }
  return getState().learn.sessions[d];
}

// Tiempo disponible hoy (se elige al empezar la sesión): regenera la sesión para ese tiempo
export function setTodayMinutes(min) {
  update((s) => { (s.learn.dayMinutes ||= {})[today()] = min; const k = Object.keys(s.learn.dayMinutes).sort(); for (const x of k.slice(0, Math.max(0, k.length - 60))) delete s.learn.dayMinutes[x]; });
  return todaySession(); // si cambia el tiempo y aún no has empezado, se regenera sola
}

import { track, weeklyFocus } from "./progress.js";

export function completeStep(stepId, result = {}) {
  const before = getState().learn.sessions[today()]?.steps.every((x) => x.done || x.closed);
  let module = null, from = null;
  update((st) => {
    const s = st.learn.sessions[today()];
    const step = s?.steps.find((x) => x.id === stepId);
    if (step && !step.done) {
      const { items, ...rest } = result || {};
      step.done = true; step.result = rest; step.doneAt = new Date().toISOString();
      step.grade = gradeResult(step.module, result);
      module = step.module; from = step.params?.from;
      // los minutos reales los registra el router al salir de cada módulo (logActivity)
    }
  });
  if (module === "reinforce" && from) markDone(from);
  const ses = getState().learn.sessions[today()];
  const after = ses?.steps.every((x) => x.done || x.closed);
  if (!after || before) return;
  if (ses.closedAt) return; // la dejaste a medias: no cuenta como sesión completa (sí la racha)
  const ev = getState().learn.progress?.events || [];
  if (ses.extra) {
    const t = ses.kind === "challenge" ? "weekly_challenge_done" : "consolidation_done";
    if (!ev.some((e) => e.t === t && e.d === today())) track(t, {});
  } else if (!ev.some((e) => e.t === "session_complete" && e.d === today())) track("session_complete", {});
}
void weeklyFocus;

// ------------------------------------------------------------------ tiempo real del día: ampliar o cerrar
export const openSteps = (s) => (s?.steps || []).filter((x) => !x.done && !x.closed);
export const liveSteps = (s) => (s?.steps || []).filter((x) => x.done || !x.closed);
const MODULE_SKILL = { roleplay: "speaking", scripts: "speaking", listening: "listening", reallisten: "listening", reading: "reading", drills: "grammar", review: "vocabulary", chunks: "vocabulary", shadowing: "pronunciation" };

// contexto para crear pasos nuevos a mitad de sesión
function ctxFor(S, d) {
  const date = new Date(d + "T12:00:00");
  const day = DAY[date.getDay()] || { reg: S.register || "ejecutivo", personas: ["po"], sits: ["recommend"] };
  const rp = S.steps.find((x) => x.module === "roleplay")?.params || {};
  const ch = S.steps.find((x) => x.module === "chunks")?.params || {};
  const phase = currentPhaseKey();
  return { d, day, seed: Math.floor(date.getTime() / 86400000), phase, persona: rp.personaId || day.personas[0], pressure: rp.pressure || (phase === "base" ? 1 : phase === "situaciones" ? 2 : 3), situation: rp.situation || ch.situation || day.sits[0], blend: rp.blend || null, overloaded: false };
}

// Más tiempo: reajusta lo que queda. Si no cabe todo, prioriza (refuerzo > pendiente > lo que más flojea)
// y lo demás pasa a la próxima sesión; si sobra, añade práctica de lo que más te cuesta.
export function extendSession(extra) {
  const d = today();
  const S0 = getState().learn.sessions[d];
  if (!S0) return "";
  const prof = skillProfile(d);
  const need = (m) => prof.skills[MODULE_SKILL[m]]?.need ?? 0.4;
  const open = openSteps(S0);
  const left = open.reduce((a, x) => a + (x.minutes || 0), 0);
  let note = "";
  update((st) => {
    st.learn.dayMinutes ||= {};
    st.learn.dayMinutes[d] = (st.learn.dayMinutes[d] ?? S0.minutes) + extra;
    const S = st.learn.sessions[d];
    S.minutes = st.learn.dayMinutes[d];
    const openS = S.steps.filter((x) => !x.done && !x.closed);
    if (left > extra + 2) {
      const rank = (x) => (x.block === "reinforce" ? 10 : x.block === "pending" ? 8 : 0) + need(x.module) * 5 + (x.module === "roleplay" ? 1.5 : 0);
      const ranked = [...openS].sort((a, b) => rank(b) - rank(a));
      let acc = 0;
      const keep = new Set();
      const shrink = (x, m) => { x.minutes = m; if (x.params?.turns) x.params.turns = Math.max(4, Math.round(m * 0.8)); if (x.params?.max) x.params.max = Math.max(3, Math.round(m * 1.6)); if (x.params?.count) x.params.count = Math.max(3, Math.round(m / 1.3)); if (x.params?.words) x.params.words = Math.max(120, Math.round(m * 55)); };
      for (const x of ranked) {
        const budget = extra + 2 - acc;
        if (x.minutes <= budget) { keep.add(x.id); acc += x.minutes; }
        else if (!keep.size && budget >= 4) { shrink(x, Math.min(x.minutes, extra)); keep.add(x.id); acc += x.minutes; } // lo más valioso, en versión corta
      }
      if (!keep.size) { shrink(ranked[0], extra); keep.add(ranked[0].id); }
      const out = openS.filter((x) => !keep.has(x.id));
      for (const x of out) { x.closed = true; x.deferred = true; }
      note = `Con ${extra} min más: ${openS.filter((x) => keep.has(x.id)).map((x) => x.title).join(" + ")}. ${out.length ? `Lo demás (${out.map((x) => x.title).join(", ")}) pasa a tu próxima sesión.` : ""}`;
    } else if (extra - left >= 4) {
      // primero, lo que se aplazó antes hoy por falta de tiempo
      let spare = extra - left;
      const back = [];
      for (const x of S.steps.filter((y) => y.deferred && !y.done).sort((a, b) => need(b.module) - need(a.module))) {
        if (x.minutes <= spare) { x.closed = false; x.deferred = false; spare -= x.minutes; back.push(x.title); }
      }
      if (spare < 4) { note = `Recupero lo aplazado: ${back.join(", ")}.`; S.totalMinutes = S.steps.filter((x) => x.done || !x.closed).reduce((a, x) => a + x.minutes, 0); return; }
      const have = new Set(S.steps.filter((x) => x.done || !x.closed).map((x) => x.module));
      const skill = prof.sorted.find((k) => !have.has({ speaking: "roleplay", listening: "listening", vocabulary: "chunks", grammar: "drills", reading: "reading", pronunciation: "shadowing" }[k]) && (k !== "grammar" || hasErrors())) || "speaking";
      const step = skillStep(skill, spare, ctxFor(S, d));
      step.id = "x" + S.steps.length;
      Object.assign(step, { mix: MIX[step.module] ?? 0, done: false, result: null, added: true });
      S.steps.push(step);
      note = `${back.length ? `Recupero lo aplazado (${back.join(", ")}) y a` : "A"}ñado «${step.title}» (${step.minutes} min): ${skillName(skill).toLowerCase()} es de lo que más te cuesta ahora.`;
    } else note = `+${extra} min: te da para terminar lo que queda.`;
    S.totalMinutes = S.steps.filter((x) => x.done || !x.closed).reduce((a, x) => a + x.minutes, 0);
  });
  return note;
}

// Lo dejas por hoy: lo que falta se guarda y abrirá tu próxima sesión (bloque de refuerzo)
export function closeSession() {
  const d = today();
  update((st) => {
    const S = st.learn.sessions[d];
    if (!S) return;
    for (const x of S.steps) if (!x.done && !x.closed) x.closed = true;
    S.closedAt = new Date().toISOString();
  });
}
