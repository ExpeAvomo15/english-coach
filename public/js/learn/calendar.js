// Calendario del plan: día X de 180 desde tu fecha de inicio (la de tu primera sesión),
// semana, fase e historial de días completados, parciales y no hechos.
import { getState } from "../store.js";
import { today } from "../ui.js";

export const PLAN_DAYS = 180;
export const PHASE_ES = { base: "Base", situaciones: "Situaciones", presion: "Presión real" };
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };
export const isWeekend = (d) => { const w = new Date(d + "T12:00:00").getDay(); return w === 0 || w === 6; };

// Primera sesión registrada (sesiones, actividad o eventos); si no hay, inicio del plan o hoy
export function inferStartDate(state = getState()) {
  const L = state.learn || {};
  const cands = [
    ...Object.keys(L.sessions || {}),
    ...Object.keys(L.activity || {}).filter((d) => L.activity[d] > 0),
    ...(L.progress?.events || []).map((e) => e.d),
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return cands[0] || state.plan?.phases?.[0]?.from || today();
}
export const startDate = () => getState().learn?.curriculum?.startDate || inferStartDate();

export function planDay(d = today()) {
  const n = daysBetween(startDate(), d) + 1;
  const day = Math.max(1, n);
  return { day, shown: Math.min(day, PLAN_DAYS), week: Math.ceil(Math.min(day, PLAN_DAYS) / 7), over: day > PLAN_DAYS };
}

export function phaseName() {
  const s = getState();
  const k = s.learn?.progress?.phase?.key;
  if (k) return PHASE_ES[k];
  const d = today();
  const ph = s.plan?.phases?.find((p) => d >= p.from && d < p.to);
  return PHASE_ES[ph?.key || "base"];
}

// done · partial · missed · rest (fin de semana sin hacer: opcional) · today · extra (fin de semana hecho)
export function dayStatus(d) {
  const L = getState().learn || {};
  const ses = L.sessions?.[d];
  const mins = L.activity?.[d] || 0;
  const steps = ses?.steps || [];
  const done = steps.filter((x) => x.done).length;
  const we = isWeekend(d);
  let status;
  if (steps.length && done === steps.length) status = we ? "extra" : "done";
  else if (done > 0 || mins >= 10) status = "partial";
  else if (d === today()) status = "today";
  else status = we ? "rest" : "missed";
  return { d, status, done, total: steps.length, minutes: Math.round(mins), weekend: we };
}

export function dayHistory(limit = PLAN_DAYS) {
  const from = startDate();
  const t = today();
  const out = [];
  for (let d = from, i = 0; d <= t && i < limit; d = addDays(d, 1), i++) out.push({ ...dayStatus(d), n: i + 1 });
  return out;
}
