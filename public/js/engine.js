// Motor adaptativo de la prueba de nivel.
// Cada sección de opción múltiple usa una escalera (staircase) con paso decreciente:
// acierto → sube de nivel, fallo → baja. La puntuación final combina la posición final
// de la escalera con la evidencia ponderada de cada ítem.
import { ITEMS } from "./items.js";
import { clamp } from "./levels.js";

export const SECTIONS = [
  { key: "vocabulary", type: "mc", count: 7, title: "Vocabulario y expresiones", intro: "Elige la opción que suena más natural en inglés real. Rápido: confía en tu instinto." },
  { key: "grammar",    type: "mc", count: 7, title: "Gramática en contexto",    intro: "Frases de trabajo y del día a día. Elige la forma correcta." },
  { key: "reading",    type: "mc", count: 4, title: "Comprensión lectora",      intro: "Correos, documentos técnicos y notas de negocio. Lee y responde." },
  { key: "listening",  type: "mc", count: 5, title: "Comprensión auditiva",     intro: "Escucharás audios con voces en inglés estadounidense. Puedes oír cada audio 2 veces como máximo. No hay texto en pantalla." },
  { key: "writing",    type: "open", count: 2, title: "Expresión escrita",      intro: "Dos respuestas cortas en contextos reales. Escribe como lo harías en el trabajo: claro y natural." },
  { key: "speaking",   type: "open", count: 3, title: "Expresión oral",         intro: "Tres preguntas, una por registro: coloquial, ejecutivo y técnico. Responde en voz alta; se transcribe y se evalúa." },
];

const STEPS = [1.0, 0.75, 0.6, 0.5, 0.4, 0.35, 0.3, 0.25];

export function newSectionState(key, startTheta) {
  return { key, theta: clamp(startTheta, 1, 5), answered: [], usedIds: [] };
}

function pool(key) { return ITEMS[key] || []; }

// Elige el siguiente ítem del nivel más cercano a theta que no se haya usado
export function nextItem(sec) {
  const target = clamp(Math.round(sec.theta), 1, 5);
  const avail = pool(sec.key).filter((it) => !sec.usedIds.includes(it.id));
  if (!avail.length) return null;
  const byDist = avail
    .map((it) => ({ it, d: Math.abs(it.level - target) + Math.random() * 0.1 }))
    .sort((a, b) => a.d - b.d);
  return byDist[0].it;
}

export function answerItem(sec, item, chosen) {
  const correct = chosen === item.answer;
  const step = STEPS[Math.min(sec.answered.length, STEPS.length - 1)];
  // el movimiento también depende de la dificultad del ítem frente a theta
  const gap = item.level - sec.theta;
  let delta = correct ? step * (gap >= -0.5 ? 1 : 0.5) : -step * (gap <= 0.5 ? 1 : 0.5);
  sec.theta = clamp(sec.theta + delta, 0.6, 5.4);
  sec.usedIds.push(item.id);
  sec.answered.push({ id: item.id, level: item.level, register: item.register, chosen, answer: item.answer, correct });
  return correct;
}

export function sectionScore(sec) {
  const a = sec.answered;
  if (!a.length) return sec.theta;
  // evidencia: acierto en nivel L → L+0.4 ; fallo → L-0.6 ; ítems tardíos pesan más
  let num = 0, den = 0;
  a.forEach((x, i) => {
    const w = 1 + i * 0.35;
    num += (x.correct ? x.level + 0.4 : x.level - 0.6) * w;
    den += w;
  });
  const evidence = num / den;
  return clamp(0.55 * sec.theta + 0.45 * evidence, 0.5, 5.5);
}

// Para tareas abiertas: elige la tarea cuyo nivel encaje mejor con la estimación actual
export function pickOpenTask(key, estimate, { register, exclude = [] } = {}) {
  let cand = pool(key).filter((t) => !exclude.includes(t.id));
  if (register) {
    const reg = cand.filter((t) => (Array.isArray(register) ? register.includes(t.register) : t.register === register));
    if (reg.length) cand = reg;
  }
  return cand.sort((a, b) => Math.abs(a.level - estimate) - Math.abs(b.level - estimate))[0] || null;
}

export function itemById(key, id) { return pool(key).find((x) => x.id === id); }
