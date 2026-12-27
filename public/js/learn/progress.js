// Gamificación y seguimiento: eventos → XP, racha con comodines, nivel ligado al MCER,
// misiones semanales, insignias, fases con jefe final y recalibración automática del plan.
// Principio: los XP miden constancia; el NIVEL solo sube con evidencia real de dominio.
import { getState, update } from "../store.js";
import { today, toast, uid, aiOn } from "../ui.js";
import { learn, minutesPerDay, latestTest } from "./model.js";
import { activePatterns, recurringPatterns, LOCAL_DRILLS } from "./errors.js";
import { CHUNKS } from "../data/chunks.js";
import { clamp, LEVELS, cefrToScore } from "../levels.js";

// ------------------------------------------------------------------ fechas y semanas
export const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
export const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
export function weekStart(d = today()) { const x = new Date(d + "T12:00:00"); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x.toLocaleDateString("sv-SE"); }
export function weekKey(d = today()) {
  const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + 3 - ((x.getDay() + 6) % 7));
  const y = x.getFullYear(); const w1 = new Date(y, 0, 4);
  return `${y}-W${String(1 + Math.round(((x - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7)).padStart(2, "0")}`;
}

// ------------------------------------------------------------------ estado de progreso
function P() {
  const L = learn();
  if (!L.progress) {
    update((s) => {
      s.learn.progress = { events: [], badges: {}, missions: {}, weekly: {}, evidence: [], phase: null, bosses: [], planLog: [], recordings: [] };
    });
  }
  const p = getState().learn.progress;
  const DEF = { events: [], badges: {}, missions: {}, weekly: {}, evidence: [], bosses: [], planLog: [], recordings: [] };
  const miss = Object.keys(DEF).filter((k) => p[k] == null);
  if (miss.length) update((s) => { for (const k of miss) s.learn.progress[k] = structuredClone(DEF[k]); });
  if (!getState().learn.progress.phase && getState().plan) initPhase();
  return getState().learn.progress;
}
export const progress = () => P();

// ------------------------------------------------------------------ XP
// Más peso a hablar que a leer o escuchar. Por encima de 1,5× tu tiempo diario, la mitad de XP.
export const XP = {
  roleplay_turn: 6, roleplay_done: 15, script_practice: 12, script_answer: 8, shadow_item: 3,
  review_card: 2, drill: 2, listening_done: 8, real_content: 8, chunk_learned: 2,
  session_complete: 25, consolidation_done: 60, weekly_challenge_done: 100, stage_up: 3, target_used: 4, test_done: 50, monthly_recording: 30, boss_attempt: 40, boss_pass: 150, mission_complete: 0,
};
const SPEAKING = new Set(["target_used", "roleplay_turn", "roleplay_done", "script_practice", "script_answer", "shadow_item", "review_card", "boss_attempt", "monthly_recording"]);

export function track(type, meta = {}, xpOverride) {
  P();
  const minsToday = learn().activity[today()] || 0;
  const tired = minsToday > minutesPerDay() * 1.5;
  let xp = Math.round((xpOverride ?? XP[type] ?? 0) * (tired && type !== "mission_complete" ? 0.5 : 1));
  if (tired && !sessionStorage.getItem("tired-" + today())) {
    sessionStorage.setItem("tired-" + today(), "1");
    toast("Ya has superado tu objetivo de hoy de sobra. Descansar también consolida lo aprendido 🙂", 5000);
  }
  update((s) => {
    const ev = s.learn.progress.events;
    ev.push({ d: today(), t: type, xp, m: meta, sp: SPEAKING.has(type) ? 1 : 0 });
    if (ev.length > 8000) s.learn.progress.events = ev.slice(-8000);
  });
  afterEvent();
  return xp;
}

export function xpTotals() {
  const ev = P().events;
  const wk = weekStart();
  let total = 0, week = 0, todayXp = 0, speaking = 0;
  for (const e of ev) { total += e.xp; if (e.d >= wk) week += e.xp; if (e.d === today()) todayXp += e.xp; if (e.sp) speaking += e.xp; }
  return { total, week, today: todayXp, speakingShare: total ? speaking / total : 0 };
}

// ------------------------------------------------------------------ evidencia de nivel
// skill: speaking | listening | fluency(wpm) | register(0-10, con register)
export function addEvidence(skill, score, extra = {}) {
  update((s) => {
    const e = s.learn.progress.evidence;
    e.push({ d: today(), skill, score: Math.round(score * 100) / 100, ...extra });
    if (e.length > 3000) s.learn.progress.evidence = e.slice(-3000);
  });
}

// Nivel de la app: medido (última prueba) ajustado por la evidencia de práctica de los
// últimos 30 días, como mucho ±1 subnivel. Una prueba o un jefe final lo confirman.
export function appLevel() {
  const t = latestTest();
  const measured = t ? t.global : null;
  if (measured == null) return null;
  const since = addDays(today(), -30);
  const ev = P().evidence.filter((e) => e.d >= since && (e.skill === "speaking" || e.skill === "listening"));
  let practice = measured;
  if (ev.length >= 5) practice = 0.5 * measured + 0.5 * (ev.reduce((a, e) => a + e.score, 0) / ev.length);
  const bossBonus = P().bosses.filter((b) => b.passed && b.d >= (t.date || "")).length ? 0.1 : 0;
  const score = clamp(practice + bossBonus, measured - 0.34, measured + 0.34);
  // 15 subniveles: A2− (1) … C2+ (15)
  const pos = score * 3 - 1;
  const n = clamp(Math.round(pos), 1, 15);
  const into = clamp(pos - (n - 0.5), 0, 0.999);
  const cefr = LEVELS[clamp(Math.round(score), 1, 5) - 1];
  const mod = ["−", "", "+"][(n - 1) % 3];
  return { score, measured, practice, n, into, label: LEVELS[Math.floor((n - 1) / 3)] + mod, cefr, evidenceCount: ev.length, capped: practice > measured + 0.34 };
}

// ------------------------------------------------------------------ racha con comodines
const FREEZES_PER_WEEK = 2;
const isWeekendDay = (d) => { const w = new Date(d + "T12:00:00").getDay(); return w === 0 || w === 6; };
export function isActiveDay(d) {
  const L = learn();
  const mins = L.activity[d] || 0;
  const steps = L.sessions?.[d]?.steps?.filter((s) => s.done).length || 0;
  return mins >= 10 || steps >= 1;
}
export function streakInfo() {
  const L = learn();
  const days = [...Object.keys(L.activity).filter((d) => L.activity[d] > 0), ...Object.keys(L.sessions || {}).filter((d) => L.sessions[d].steps?.some((s) => s.done))].sort();
  const first = days[0];
  const t = today();
  const activeToday = isActiveDay(t);
  if (!first) return { days: 0, activeToday, freezesLeft: FREEZES_PER_WEEK, frozen: [] };
  let n = activeToday ? 1 : 0;
  const used = {}; const frozen = [];
  let d = addDays(t, -1);
  while (d >= first) {
    if (isActiveDay(d)) n++;
    else if (isWeekendDay(d)) { /* sábado y domingo son extra: si no los haces, la racha no se rompe */ }
    else {
      const w = weekKey(d);
      if ((used[w] || 0) < FREEZES_PER_WEEK) { used[w] = (used[w] || 0) + 1; frozen.push(d); }
      else break;
    }
    d = addDays(d, -1);
  }
  const wk = weekKey(t);
  const usedThisWeek = frozen.filter((x) => weekKey(x) === wk).length;
  return { days: n, activeToday, freezesLeft: Math.max(0, FREEZES_PER_WEEK - usedThisWeek), frozen };
}

// ------------------------------------------------------------------ misiones semanales
const SCALE = (m) => (m <= 30 ? 0 : m <= 60 ? 1 : m <= 90 ? 2 : 3);
const REG_ES = { coloquial: "coloquiales", ejecutivo: "ejecutivas", tecnico: "técnicas" };
const REG_ES2 = { coloquial: "coloquial", ejecutivo: "ejecutivo", tecnico: "técnico" };

export function weekMissions() {
  const p = P();
  const wk = weekKey();
  if (p.missions[wk]) return p.missions[wk];
  const s = SCALE(minutesPerDay());
  const phase = currentPhaseKey();
  const regs = ["ejecutivo", "tecnico", "coloquial"];
  const weekly = p.weekly[prevWeekKey()];
  const reg = regs[Number(wk.slice(-2)) % 3];
  const list = [
    { id: "days", title: `Practica ${[4, 4, 5, 5][s]} días esta semana`, goal: [4, 4, 5, 5][s], xp: 60, kind: "days" },
    phase === "base" && !weekly?.focus_skills?.includes("speaking")
      ? { id: "shadow", title: `Haz shadowing de ${[15, 25, 35, 45][s]} frases con 80+ de puntuación`, goal: [15, 25, 35, 45][s], xp: 80, kind: "shadow80" }
      : { id: "rp", title: `Completa ${[1, 2, 3, 4][s]} simulaci${s ? "ones" : "ón"} ${REG_ES[reg]}`, goal: [1, 2, 3, 4][s], xp: 100, kind: "roleplay", register: reg },
    { id: "chunks", title: `Domina ${[8, 12, 16, 20][s]} frases de registro ${REG_ES2[reg]}`, goal: [8, 12, 16, 20][s], xp: 80, kind: "chunks", register: reg },
  ];
  if (activePatterns().some((p) => aiOn() || LOCAL_DRILLS[p.category] || p.category === "pronunciation")) list.push({ id: "drills", title: `Supera ${[5, 8, 10, 12][s]} ejercicios de tus errores recurrentes`, goal: [5, 8, 10, 12][s], xp: 70, kind: "drills" });
  else if (weekly?.focus_skills?.includes("listening") || phase !== "base") list.push({ id: "listen", title: `Completa ${[2, 3, 4, 5][s]} escuchas en tu zona (70–80 % o más)`, goal: [2, 3, 4, 5][s], xp: 70, kind: "listen" });
  else list.push({ id: "script", title: `Cuenta un guion sin leer ${[2, 3, 4, 5][s]} veces con 70 %+ de cobertura`, goal: [2, 3, 4, 5][s], xp: 70, kind: "script" });
  update((st) => { st.learn.progress.missions[wk] = list.map((m) => ({ ...m, done: false })); });
  return P().missions[wk];
}
const prevWeekKey = () => weekKey(addDays(weekStart(), -3));

export function missionProgress(m, wk = weekKey()) {
  const from = wk === weekKey() ? weekStart() : weekStartOfKey(wk);
  const to = addDays(from, 6);
  const ev = P().events.filter((e) => e.d >= from && e.d <= to);
  const L = learn();
  switch (m.kind) {
    case "days": { let n = 0; for (let i = 0; i < 7; i++) if (isActiveDay(addDays(from, i))) n++; return n; }
    case "shadow80": return new Set(ev.filter((e) => e.t === "shadow_item" && e.m.score >= 80).map((e) => (e.m.id || "") + "|" + e.d)).size;
    case "roleplay": return ev.filter((e) => e.t === "roleplay_done" && e.m.register === m.register && (e.m.userTurns || 0) >= 3).length;
    case "chunks": {
      // dominar = tarjeta de frase con ≥2 repasos correctos seguidos, alcanzado esta semana
      return Object.values(L.cards).filter((c) => {
        if (c.kind !== "chunk" || c.reps < 2) return false;
        const ch = CHUNKS.find((x) => x.id === c.ref);
        return ch?.register === m.register && c.history?.some((h) => h.d >= from && h.d <= to && h.g >= 2);
      }).length;
    }
    case "drills": return ev.filter((e) => e.t === "drill" && e.m.ok).length;
    case "listen": return ev.filter((e) => (e.t === "listening_done" && e.m.acc >= 0.7) || (e.t === "real_content" && e.m.comp >= 70)).length;
    case "script": return ev.filter((e) => e.t === "script_practice" && e.m.mode === "without" && e.m.coverage >= 70).length;
    default: return 0;
  }
}
function weekStartOfKey(wk) { const [y, w] = wk.split("-W").map(Number); const jan4 = new Date(y, 0, 4); const mon = new Date(jan4); mon.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (w - 1) * 7); return mon.toLocaleDateString("sv-SE"); }

function checkMissions() {
  const wk = weekKey();
  const list = P().missions[wk];
  if (!list) return;
  list.forEach((m, i) => {
    if (!m.done && missionProgress(m) >= m.goal) {
      update((s) => { s.learn.progress.missions[wk][i].done = today(); });
      track("mission_complete", { id: m.id }, m.xp);
      toast(`🎯 Misión cumplida: ${m.title} (+${m.xp} XP)`, 4500);
    }
  });
}

// ------------------------------------------------------------------ insignias
export const BADGES = [
  { id: "first-step", icon: "👣", name: "Primer paso", desc: "Completa tu primera sesión diaria" },
  { id: "first-rp", icon: "🎭", name: "Rompe el hielo", desc: "Termina tu primera simulación" },
  { id: "first-interview", icon: "🎯", name: "Primera entrevista", desc: "Completa una entrevista simulada entera (6+ respuestas)" },
  { id: "smooth-tech", icon: "🛠️", name: "Debate sin pausas", desc: "Debate técnico de 4+ respuestas sin pausas largas" },
  { id: "cfo-survivor", icon: "💼", name: "Superviviente del CFO", desc: "Simulación con presión dura y nota ejecutiva ≥ 7" },
  { id: "streak-7", icon: "🔥", name: "Una semana", desc: "Racha de 7 días" },
  { id: "streak-30", icon: "🌟", name: "Un mes constante", desc: "Racha de 30 días" },
  { id: "streak-100", icon: "🏔️", name: "Cien días", desc: "Racha de 100 días" },
  { id: "chunks-50", icon: "💬", name: "50 frases dominadas", desc: "50 frases hechas con 2+ repasos correctos" },
  { id: "reviews-500", icon: "🔁", name: "Memoria de acero", desc: "500 tarjetas repasadas" },
  { id: "shadow-100", icon: "🗣️", name: "Eco perfecto", desc: "100 frases de shadowing con 85+" },
  { id: "pattern-fixed", icon: "🩹", name: "Error corregido", desc: "Domina un patrón de error recurrente" },
  { id: "pitch-ready", icon: "🎤", name: "Pitch sin guion", desc: "Cuenta tu presentación sin guion con 80 %+ de cobertura" },
  { id: "hours-10", icon: "⏱️", name: "10 horas", desc: "10 horas de práctica acumuladas" },
  { id: "hours-50", icon: "⌛", name: "50 horas", desc: "50 horas de práctica acumuladas" },
  { id: "recording-1", icon: "🎙️", name: "Primera grabación", desc: "Haz tu primera grabación mensual" },
  { id: "recording-3", icon: "📼", name: "Tres meses en audio", desc: "Tres grabaciones mensuales" },
  { id: "boss-1", icon: "🏰", name: "Fase Base superada", desc: "Vence al jefe final de la fase Base" },
  { id: "boss-2", icon: "⚔️", name: "Fase Situaciones superada", desc: "Vence al jefe final de Situaciones" },
  { id: "boss-3", icon: "👑", name: "Presión real superada", desc: "Vence al jefe final de Presión real" },
  { id: "level-up", icon: "📈", name: "Subida medida", desc: "Sube un subnivel en la prueba mensual" },
  { id: "consolidation-1", icon: "🧱", name: "Sábado sólido", desc: "Completa tu primera consolidación de sábado" },
  { id: "challenge-1", icon: "🏆", name: "Reto semanal", desc: "Completa tu primer reto semanal de domingo" },
  { id: "challenge-4", icon: "🗓️", name: "Un mes de retos", desc: "Completa 4 retos semanales" },
  { id: "spont-10", icon: "⚡", name: "Sale solo", desc: "10 expresiones en estado Espontánea o Dominada" },
  { id: "mastered-25", icon: "🎓", name: "Repertorio propio", desc: "25 expresiones dominadas" },
];

function badgeChecks() {
  const p = getState().learn.progress;
  const L = getState().learn;
  const ev = p.events;
  const rp = ev.filter((e) => e.t === "roleplay_done");
  const tests = getState().tests;
  const hours = Object.values(L.activity).reduce((a, b) => a + b, 0) / 60;
  const mastered = Object.values(L.cards).filter((c) => c.kind === "chunk" && c.reps >= 2).length;
  return {
    "first-step": ev.some((e) => e.t === "session_complete") || Object.values(L.sessions).some((s) => s.steps.some((x) => x.done)),
    "first-rp": rp.length > 0,
    "first-interview": rp.some((e) => e.m.personaId === "interviewer" && e.m.userTurns >= 6),
    "smooth-tech": rp.some((e) => e.m.register === "tecnico" && e.m.userTurns >= 4 && e.m.longPauses === 0 && !e.m.typed),
    "cfo-survivor": rp.some((e) => e.m.pressure === 3 && (e.m.scores || []).some((s) => s.register === "ejecutivo" && s.score >= 7)),
    "streak-7": streakInfo().days >= 7,
    "streak-30": streakInfo().days >= 30,
    "streak-100": streakInfo().days >= 100,
    "chunks-50": mastered >= 50,
    "reviews-500": ev.filter((e) => e.t === "review_card").length >= 500,
    "shadow-100": new Set(ev.filter((e) => e.t === "shadow_item" && e.m.score >= 85).map((e) => (e.m.id || "") + "|" + e.d)).size >= 100,
    "pattern-fixed": Object.values(L.errorStatus || {}).some((s) => s.mastered),
    "pitch-ready": ev.some((e) => e.t === "script_practice" && e.m.mode === "without" && e.m.coverage >= 80 && String(e.m.type).startsWith("pitch")),
    "hours-10": hours >= 10,
    "hours-50": hours >= 50,
    "recording-1": p.recordings.length >= 1,
    "recording-3": p.recordings.length >= 3,
    "boss-1": p.bosses.some((b) => b.phase === "base" && b.passed),
    "boss-2": p.bosses.some((b) => b.phase === "situaciones" && b.passed),
    "boss-3": p.bosses.some((b) => b.phase === "presion" && b.passed),
    "consolidation-1": ev.some((e) => e.t === "consolidation_done"),
    "challenge-1": ev.some((e) => e.t === "weekly_challenge_done"),
    "challenge-4": ev.filter((e) => e.t === "weekly_challenge_done").length >= 4,
    "spont-10": Object.values(L.cards).filter((c) => (c.kind === "chunk" || c.kind === "custom") && c.stage >= 3).length >= 10,
    "mastered-25": Object.values(L.cards).filter((c) => (c.kind === "chunk" || c.kind === "custom") && c.stage === 4).length >= 25,
    "level-up": tests.length >= 2 && tests.some((t, i) => i > 0 && Math.round(t.global * 3) > Math.round(tests[i - 1].global * 3)),
  };
}
function checkBadges() {
  const got = badgeChecks();
  const have = P().badges;
  const fresh = BADGES.filter((b) => got[b.id] && !have[b.id]);
  if (!fresh.length) return;
  update((s) => { for (const b of fresh) s.learn.progress.badges[b.id] = today(); });
  fresh.forEach((b, i) => setTimeout(() => toast(`${b.icon} Insignia desbloqueada: ${b.name}`, 4500), i * 1800));
}

let busy = false;
function afterEvent() {
  if (busy) return; busy = true;
  try { weekMissions(); checkMissions(); checkBadges(); } finally { busy = false; }
}
export const refreshProgress = afterEvent;

// ------------------------------------------------------------------ fases y jefes finales
export const BOSSES = {
  base: {
    title: "Jefe final · Base: entrevista de presentación",
    desc: "Una entrevista de 8 intervenciones con una hiring manager: preséntate, explica tu trabajo y un proyecto, y responde a repreguntas sin bloquearte.",
    targetCefr: "B2", passMark: 6.5, turns: 8,
    criteria: ["Fluidez y continuidad", "Claridad al explicar tu trabajo", "Corrección gramatical", "Vocabulario y frases hechas", "Comprensión de las preguntas"],
    persona: { id: "boss-base", name: "Dana Brooks", icon: "🎯", voice: "A", register: "ejecutivo", pressure: 2, interruptAfter: 60, role: "Hiring manager, Head of AI Engineering at a US fintech", personality: "Warm but probing; asks for specifics and follows up on vague answers.", goal: "Decide if the candidate communicates clearly enough to work in an English-speaking AI team.", scenario: "First-round video interview for an AI Engineer role. Start with 'tell me about yourself', then dig into one project and the candidate's role in it." },
  },
  situaciones: {
    title: "Jefe final · Situaciones: reunión difícil con el CFO",
    desc: "Presentas una propuesta de IA a una CFO escéptica que discute costes, riesgos y plazos. Tienes que defenderla, discrepar con tacto y cerrar con un siguiente paso.",
    targetCefr: "B2+", passMark: 6.5, turns: 10,
    criteria: ["Ir al grano y estructurar", "Discrepar y negociar con tacto", "Responder a objeciones con datos", "Registro ejecutivo", "Corrección y fluidez"],
    persona: { id: "boss-situaciones", name: "Margaret Hale", icon: "💼", voice: "A", register: "ejecutivo", pressure: 3, interruptAfter: 35, role: "CFO of a mid-size retail bank", personality: "Skeptical, numbers-driven, interrupts vague answers, tests composure.", goal: "Decide whether to fund the AI agent program; push hard on cost, ROI, accountability and timeline.", scenario: "Budget meeting: the consultant proposes a 6-month AI agent program for loan operations. She has 15 minutes and three failed AI pilots behind her." },
  },
  presion: {
    title: "Jefe final · Presión real: panel técnico y de negocio",
    desc: "Entrevista final de 12 intervenciones con un panel: system design de agentes con un ingeniero principal y preguntas de impacto de negocio, a velocidad real y con interrupciones.",
    targetCefr: "C1", passMark: 7, turns: 12,
    criteria: ["Defensa de decisiones técnicas", "Comunicación con negocio", "Gestión de la presión y las interrupciones", "Precisión y riqueza del lenguaje", "Fluidez a velocidad real"],
    persona: { id: "boss-presion", name: "Raj Mehta & Dana Brooks", icon: "👑", voice: "B", register: "tecnico", pressure: 3, interruptAfter: 40, role: "Final-round interview panel: principal engineer (Raj) and head of AI (Dana)", personality: "Raj is sharp and skeptical about architecture; Dana focuses on business impact and leadership. They alternate, interrupt and ask curveballs.", goal: "Decide whether to hire the candidate as Senior AI Engineer (agents).", scenario: "Final-round panel. System design of an agentic system for a bank, trade-offs, evals, a failure story, and how to explain it to executives. Indicate who is speaking (Raj: / Dana:)." },
  },
};
export const PHASES = ["base", "situaciones", "presion"];

function initPhase() {
  const plan = getState().plan;
  if (!plan) return;
  const d = today();
  const ph = plan.phases.find((x) => d >= x.from && d < x.to) || (d < plan.phases[0].from ? plan.phases[0] : plan.phases.at(-1));
  update((s) => { s.learn.progress.phase = { key: ph.key, since: d }; });
}

export function currentPhaseKey() {
  const L = getState().learn;
  return L?.progress?.phase?.key || "base";
}
export function bossStatus() {
  const p = P();
  const plan = getState().plan;
  const key = currentPhaseKey();
  const ph = plan?.phases.find((x) => x.key === key);
  const passed = p.bosses.some((b) => b.phase === key && b.passed);
  const daysLeft = ph ? daysBetween(today(), ph.to) : null;
  return { key, boss: BOSSES[key], passed, attempts: p.bosses.filter((b) => b.phase === key), daysLeft, recommended: daysLeft != null && daysLeft <= 14, finished: key === "presion" && passed };
}

export function recordBoss(result, key = currentPhaseKey()) {
  const alreadyPassed = P().bosses.some((b) => b.phase === key && b.passed);
  update((s) => { s.learn.progress.bosses.push({ id: uid("b"), d: today(), phase: key, passed: result.passed, overall: result.overall, cefr: result.cefr }); });
  addEvidence("speaking", cefrToScore(result.cefr), { src: "boss" });
  track("boss_attempt", { phase: key, passed: result.passed });
  if (result.passed && !alreadyPassed) {
    track("boss_pass", { phase: key });
    if (currentPhaseKey() === key) advancePhase(key);
  }
}

function logPlan(msg) {
  update((s) => { s.learn.progress.planLog.push({ d: today(), msg }); if (s.learn.progress.planLog.length > 60) s.learn.progress.planLog = s.learn.progress.planLog.slice(-60); });
}

function advancePhase(key) {
  if (!getState().plan) return;
  const i = PHASES.indexOf(key);
  if (i < 0 || i === PHASES.length - 1) { logPlan("¡Has superado el último jefe final! Tu plan de 6 meses está completo; desde aquí, mantenimiento y nuevos retos."); return; }
  const next = PHASES[i + 1];
  update((s) => {
    const phases = s.plan.phases;
    const cur = phases[i];
    const d = today();
    const shift = daysBetween(cur.to, d); // negativo si vas adelantado
    cur.to = d;
    for (let j = i + 1; j < phases.length; j++) { phases[j].from = addDays(phases[j].from, shift); phases[j].to = addDays(phases[j].to, shift); }
    s.learn.progress.phase = { key: next, since: d };
  });
  logPlan(`Jefe final superado: empiezas la fase «${getState().plan.phases[i + 1].name}».`);
}

// ------------------------------------------------------------------ recalibración del plan
// Compara tu nivel real con la trayectoria prevista y mueve fechas y objetivo.
export function recalibrate(trigger = "auto") {
  const s = getState();
  const plan = s.plan;
  const lv = appLevel();
  if (!plan || !lv) return null;
  P();
  const start = plan.phases[0].from;
  const elapsed = daysBetween(start, today());
  const notes = [];
  const key = currentPhaseKey();
  const i = PHASES.indexOf(key);
  const cur = plan.phases[i];
  const bossPassed = P().bosses.some((b) => b.phase === key && b.passed);

  // 1) fase vencida sin jefe superado → se alarga 2 semanas (máx. 2 veces por fase)
  if (cur && today() >= cur.to && !bossPassed) {
    const ext = (plan.extensions?.[key] || 0);
    if (ext < 2) {
      update((st) => {
        const ph = st.plan.phases;
        for (let j = i; j < ph.length; j++) { if (j > i) ph[j].from = addDays(ph[j].from, 14); ph[j].to = addDays(ph[j].to, 14); }
        st.plan.extensions = { ...(st.plan.extensions || {}), [key]: ext + 1 };
      });
      notes.push(`La fase «${cur.name}» se alarga 2 semanas: su jefe final está pendiente. Inténtalo cuando te sientas listo.`);
    }
  }

  // 2) ritmo frente a lo previsto (a partir de la semana 3)
  if (elapsed >= 21) {
    const total = daysBetween(start, plan.phases.at(-1).to) || 182;
    const expected = plan.start.global + (plan.target.global - plan.start.global) * clamp(elapsed / total, 0, 1);
    const diff = lv.score - expected;
    const last = plan.lastRecal || {};
    const recent = last.d && daysBetween(last.d, today()) < 14;
    if (!recent && Math.abs(diff) >= 0.25 && cur && !bossPassed) {
      if (diff > 0 && key !== "presion") {
        const newTo = addDays(cur.to, -7);
        if (daysBetween(today(), newTo) >= 7) {
          update((st) => { const ph = st.plan.phases; for (let j = i; j < ph.length; j++) { if (j > i) ph[j].from = addDays(ph[j].from, -7); ph[j].to = addDays(ph[j].to, -7); } });
          notes.push(`Vas más rápido de lo previsto (+${diff.toFixed(2)}): adelanto 1 semana el jefe final de «${cur.name}» y las fases siguientes.`);
        }
      } else if (diff < 0) {
        update((st) => { const ph = st.plan.phases; for (let j = i; j < ph.length; j++) { if (j > i) ph[j].from = addDays(ph[j].from, 7); ph[j].to = addDays(ph[j].to, 7); } });
        notes.push(`Vas algo más lento de lo previsto (${diff.toFixed(2)}): doy 1 semana más a «${cur.name}». Es normal; lo importante es la constancia.`);
      }
      if (diff >= 0.4) { update((st) => { st.plan.target.global = Math.min(5.3, st.plan.target.global + 0.15); }); notes.push("Subo ligeramente tu objetivo a 6 meses."); }
      if (diff <= -0.5) { update((st) => { st.plan.target.global = Math.max(st.plan.start.global + 0.3, st.plan.target.global - 0.15); }); notes.push("Ajusto el objetivo a 6 meses para que sea realista."); }
      update((st) => { st.plan.lastRecal = { d: today(), diff: Math.round(diff * 100) / 100, trigger }; });
    }
  }
  notes.forEach(logPlan);
  return notes;
}

// Se llama al arrancar la app y tras cada evento importante (prueba, jefe, resumen semanal)
export function dailyMaintenance() {
  P();
  const k = "maint-" + today();
  if (sessionStorage.getItem(k)) return;
  sessionStorage.setItem(k, "1");
  recalibrate("daily");
  afterEvent();
}

// ------------------------------------------------------------------ estadísticas semanales
export function weekStats(wk = weekKey()) {
  const from = wk === weekKey() ? weekStart() : weekStartOfKey(wk);
  const to = addDays(from, 6);
  const p = P(), L = learn();
  const ev = p.events.filter((e) => e.d >= from && e.d <= to);
  const evi = p.evidence.filter((e) => e.d >= from && e.d <= to);
  const avg = (a) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 100) / 100 : null);
  let minutes = 0, days = 0;
  for (let i = 0; i < 7; i++) { const d = addDays(from, i); minutes += L.activity[d] || 0; if (isActiveDay(d)) days++; }
  const errs = L.errors.filter((e) => e.date >= from && e.date <= to);
  const byCat = {};
  errs.forEach((e) => { (byCat[e.category] ||= []).push(`${e.original} → ${e.correction}`); });
  return {
    from, to, minutes: Math.round(minutes), activeDays: days, xp: ev.reduce((a, e) => a + e.xp, 0),
    roleplays: ev.filter((e) => e.t === "roleplay_done").map((e) => ({ persona: e.m.personaName, register: e.m.register, cefr: e.m.cefr, scores: e.m.scores })),
    speakingLevel: avg(evi.filter((e) => e.skill === "speaking").map((e) => e.score)),
    listeningLevel: avg(evi.filter((e) => e.skill === "listening").map((e) => e.score)),
    wpm: avg(evi.filter((e) => e.skill === "fluency").map((e) => e.score)),
    registers: Object.fromEntries(["coloquial", "ejecutivo", "tecnico"].map((r) => [r, avg(evi.filter((e) => e.skill === "register" && e.register === r).map((e) => e.score))])),
    shadowAvg: avg(ev.filter((e) => e.t === "shadow_item").map((e) => e.m.score)),
    cardsReviewed: ev.filter((e) => e.t === "review_card").length,
    drills: { ok: ev.filter((e) => e.t === "drill" && e.m.ok).length, total: ev.filter((e) => e.t === "drill").length },
    errorsByCategory: Object.fromEntries(Object.entries(byCat).map(([k, v]) => [k, { count: v.length, examples: v.slice(0, 3) }])),
    recurring: recurringPatterns().map((r) => ({ category: r.category, count: r.count, mastered: r.mastered })),
    missions: (p.missions[wk] || []).map((m) => ({ title: m.title, done: !!m.done, progress: missionProgress(m, wk), goal: m.goal })),
  };
}
export { prevWeekKey };
export const weeklyFocus = () => getState().learn?.progress?.weekly?.[prevWeekKey()]?.focus_skills || [];
