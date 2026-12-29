// Repetición espaciada: SM-2 (SuperMemo 2) con 4 botones al estilo Anki.
// again=0 · hard=1 · good=2 · easy=3   → calidad SM-2 q = 1 · 3 · 4 · 5
import { today } from "../ui.js";

const Q = [1, 3, 4, 5];
const addDays = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };

// ---------- ciclo de vida de una expresión ----------
// Nueva → Guiada → En contexto → Espontánea → Dominada. Solo avanza al PRODUCIRLA bien.
export const STAGES = [
  { key: "new", name: "Nueva", icon: "🌱", desc: "La escuchas y la entiendes." },
  { key: "guided", name: "Guiada", icon: "🗣️", desc: "La dices en voz alta a partir de una pista en español." },
  { key: "context", name: "En contexto", icon: "🧩", desc: "La usas en un ejercicio o situación preparada." },
  { key: "spont", name: "Espontánea", icon: "⚡", desc: "La usas sin que te la pidan en una simulación." },
  { key: "mastered", name: "Dominada", icon: "🏆", desc: "Solo repasos muy espaciados." },
];
// intervalo máximo (días) entre repasos según el estado: lo poco consolidado vuelve pronto
export const STAGE_CAP = [1, 3, 7, 21, Infinity];
export const isExpression = (card) => card?.kind === "chunk" || card?.kind === "custom";

// Estado deducido de los aciertos previos (para tarjetas anteriores a los estados)
export function inferStage(card) {
  const hist = card?.history || [];
  const correct = hist.filter((h) => h.g >= 2).length;
  if (!correct) return 0;
  if (correct >= 3 && (card.reps || 0) >= 2) return 2;
  return 1;
}
export const stageOf = (card) => (isExpression(card) ? (Number.isInteger(card.stage) ? card.stage : inferStage(card)) : null);

export function newCard(id, kind, ref, extra = {}) {
  const c = { id, kind, ref, ef: 2.5, interval: 0, reps: 0, lapses: 0, due: today(), added: today(), last: null, history: [], ...extra };
  if (isExpression(c) && c.stage == null) c.stage = 0;
  return c;
}

export function schedule(card, grade) {
  const q = Q[grade];
  const c = { ...card, history: [...(card.history || []), { d: today(), g: grade }].slice(-20), last: today() };
  if (q < 3) {
    c.reps = 0; c.lapses++; c.interval = 0; c.due = today(); // vuelve a salir en esta misma sesión / hoy
  } else {
    c.reps++;
    if (c.reps === 1) c.interval = grade === 3 ? 3 : 1;
    else if (c.reps === 2) c.interval = grade === 1 ? 3 : grade === 3 ? 7 : 5;
    else c.interval = Math.max(c.interval + 1, Math.round(c.interval * c.ef * (grade === 1 ? 0.75 : grade === 3 ? 1.3 : 1)));
    const st = stageOf(c);
    if (st != null) c.interval = Math.min(365, Math.max(1, Math.round(Math.min(c.interval, STAGE_CAP[st]) * (st === 4 ? 1.3 : 1))));
    c.due = addDays(today(), c.interval);
  }
  c.ef = Math.max(1.3, c.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  return c;
}

// Calificación sugerida a partir de la similitud con la frase objetivo
export function suggestGrade(similarity, accepted = null) {
  if (accepted === false) return 0;
  if (similarity >= 0.92) return 3;
  if (similarity >= 0.75 || accepted === true) return 2;
  if (similarity >= 0.5) return 1;
  return 0;
}

export function previewIntervals(card) {
  return [0, 1, 2, 3].map((g) => { const c = schedule(card, g); return c.interval === 0 ? "hoy" : c.interval === 1 ? "1 día" : c.interval + " días"; });
}

export const NEW_PER_DAY = { 15: 3, 30: 5, 45: 7, 60: 8, 75: 9, 90: 10, 105: 11, 120: 12 };
