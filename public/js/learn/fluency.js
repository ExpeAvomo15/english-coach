// Índice de fluidez: cuánto de capaz y fluido es el alumno HOY, no cuántas sesiones ha hecho.
// Combina por habilidad: la prueba de nivel + la evidencia evaluada de la práctica (30 días) +
// el rendimiento real reciente (notas de las secciones). Ponderado hacia hablar y entender.
// Se suaviza día a día (media móvil) para que la línea refleje tendencia, no ruido.
import { update, getState } from "../store.js";
import { today } from "../ui.js";
import { learn, latestTest } from "./model.js";
import { skillProfile } from "./profile.js";
import { LEVELS } from "../levels.js";

const W = { speaking: 0.3, listening: 0.2, vocabulary: 0.15, grammar: 0.15, pronunciation: 0.1, reading: 0.1 };
const TEST_KEY = { speaking: "speaking", listening: "listening", vocabulary: "vocabulary", grammar: "grammar", reading: "reading", pronunciation: "speaking" };
const EV_KEY = { speaking: "speaking", listening: "listening", reading: "reading", pronunciation: "speaking" };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };

// nivel bruto 0.5–5.5 (1 = A2 … 5 = C2)
export function fluencyRaw() {
  const t = latestTest();
  if (!t) return null;
  const prof = skillProfile();
  const since = addDays(today(), -30);
  const evidence = (getState().learn?.progress?.evidence || []).filter((e) => e.d >= since);
  let sum = 0;
  for (const [k, w] of Object.entries(W)) {
    const base = t.skills?.[TEST_KEY[k]]?.score ?? 2.8;
    let lvl = base;
    const ev = evidence.filter((e) => e.skill === EV_KEY[k] && typeof e.score === "number" && e.score <= 6);
    if (ev.length >= 3) lvl = clamp(0.5 * base + 0.5 * (ev.reduce((a, e) => a + e.score, 0) / ev.length), base - 0.5, base + 0.5);
    const perf = prof.skills[k]?.perf;
    if (perf != null) lvl += clamp(((perf - 7) / 10) * 0.4, -0.3, 0.3);
    sum += w * clamp(lvl, 0.5, 5.5);
  }
  return sum;
}

// Subniveles: A2− (1) … C2+ (15)
export function describe(score) {
  const pos = score * 3 - 1;
  const n = clamp(Math.floor(pos + 0.5), 1, 15);
  const into = clamp(pos - (n - 0.5), 0, 0.999);
  const label = (k) => LEVELS[Math.floor((k - 1) / 3)] + ["−", "", "+"][(k - 1) % 3];
  return { score, n, into, pct: Math.round(into * 100), label: label(n), next: n < 15 ? label(n + 1) : null, overall: Math.round(clamp((score - 0.5) / 5, 0, 1) * 1000) / 10 };
}

// Valor suavizado de hoy (se guarda una vez por día y se actualiza con lo que hagas)
export function fluency() {
  const raw = fluencyRaw();
  if (raw == null) return null;
  const L = learn();
  const F = L.fluency || {};
  const d = today();
  const prevKey = Object.keys(F.hist || {}).filter((k) => k < d).sort().at(-1);
  const prev = prevKey ? F.hist[prevKey] : null;
  const val = prev == null ? raw : prev + 0.35 * (raw - prev);
  const v = Math.round(val * 1000) / 1000;
  if (F.hist?.[d] !== v) {
    update((s) => {
      const f = (s.learn.fluency ||= { hist: {}, best: 0, shown: {} });
      f.hist ||= {}; f.shown ||= {};
      f.hist[d] = v;
      const ks = Object.keys(f.hist).sort();
      for (const k of ks.slice(0, Math.max(0, ks.length - 400))) delete f.hist[k];
    });
  }
  return { ...describe(v), delta7: deltaSince(7, v) };
}

function deltaSince(days, v) {
  const h = learn().fluency?.hist || {};
  const k = Object.keys(h).filter((x) => x <= addDays(today(), -days)).sort().at(-1);
  return k ? Math.round((v - h[k]) * 3 * 100) : null; // en % de subnivel
}

// Hitos pendientes de celebrar: subida de subnivel y rachas
const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 180];
export function pendingMilestones(streakDays) {
  const f = fluency();
  const F = learn().fluency || {};
  const out = [];
  const seenN = F.shown?.maxN;
  if (f && seenN != null && f.n > seenN) out.push({ kind: "level", label: f.label, n: f.n });
  const seenS = F.shown?.streak || 0;
  const hit = STREAK_MILESTONES.filter((m) => m <= streakDays && m > seenS).at(-1);
  if (hit) out.push({ kind: "streak", days: hit });
  update((s) => {
    const fl = (s.learn.fluency ||= { hist: {}, best: 0, shown: {} });
    fl.shown ||= {};
    if (f) fl.shown.maxN = Math.max(fl.shown.maxN ?? f.n, f.n);
    if (hit) fl.shown.streak = hit;
  });
  return out;
}
