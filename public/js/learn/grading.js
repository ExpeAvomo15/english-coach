// Nota y correcciones de cada sección de la sesión diaria.
// Cada módulo, al terminar, entrega `result.items`: lo que el alumno hizo pieza a pieza.
// Aquí se normaliza en una nota 0–10 + aciertos/errores con su corrección.
//
// Ítem normalizado:
//   { ok, skill, key, prompt, given, expected, note_es, category? }
//   skill: listening | pronunciation | fluency | vocabulary | grammar | speaking | reading | register
//   key:   agrupa errores del mismo tipo para el resumen del día (expr:<card>, cat:<error>, pron:<word>, listen:<tipo>…)
import { ERROR_CATEGORIES } from "./taxonomy.js";

const r1 = (x) => Math.round(x * 10) / 10;
const clamp10 = (x) => Math.max(0, Math.min(10, x));

// skill de un error según su categoría de la taxonomía
export function skillOfCategory(cat) {
  if (cat === "pronunciation") return "pronunciation";
  if (["vocabulary", "collocation", "false-friend"].includes(cat)) return "vocabulary";
  if (cat?.startsWith("register-")) return "register";
  if (cat === "filler") return "fluency";
  return "grammar";
}

export const SKILL_ES = {
  listening: "Comprensión auditiva", pronunciation: "Pronunciación", fluency: "Fluidez", vocabulary: "Vocabulario y expresiones",
  grammar: "Gramática", speaking: "Expresión oral", reading: "Comprensión lectora", register: "Registro y tono",
};

export const errorItem = (e) => ({
  ok: false, skill: skillOfCategory(e.category), key: "cat:" + (e.category || "other"), category: e.category || "other",
  prompt: ERROR_CATEGORIES[e.category] || "Error", given: e.original, expected: e.correction, note_es: e.explanation_es || "",
});

// Nota por módulo. Devuelve null si no hay nada evaluable (p. ej. «Paso hecho ✓» a mano).
export function gradeResult(module, result = {}) {
  if (!result || result.manual || result.skipped) return null;
  const items = Array.isArray(result.items) ? result.items : [];
  const okN = items.filter((i) => i.ok).length;
  const ratio = items.length ? okN / items.length : null;
  let score = null, note_es = "";

  switch (module) {
    case "shadowing": {
      if (!result.practiced) return null;
      score = (result.avg || 0) / 10;
      note_es = "Nota = media de precisión (60 %) y fluidez (40 %) de cada frase repetida.";
      break;
    }
    case "chunks": {
      const tried = items.filter((i) => i.tried);
      if (!tried.length) return { score: null, ok: 0, wrong: 0, items, note_es: "No repetiste los ejemplos en voz alta: sin nota. Decirlos en voz alta es lo que los fija." };
      score = (tried.reduce((a, i) => a + (i.acc || 0), 0) / tried.length) * 10;
      note_es = "Nota = cuánto del ejemplo reprodujiste al repetirlo en voz alta.";
      break;
    }
    case "review":
      if (!items.length) return null;
      score = ratio * 10;
      note_es = "Nota = expresiones recordadas a la primera (sin ver la respuesta).";
      break;
    case "listening":
    case "reading":
      if (!result.total) return null;
      score = (result.correct / result.total) * 10;
      note_es = module === "reading" ? "En lectura, un 7–8 es la zona ideal: el nivel del texto se ajusta para que entiendas un 70–80 %." : "En escucha, un 7–8 es la zona ideal: la dificultad se ajusta para que entiendas un 70–80 %.";
      break;
    case "reallisten":
      if (result.comprehension == null) return null;
      score = result.comprehension / 10 - (items.filter((i) => !i.ok).length > 3 ? 1 : 0);
      note_es = "Nota = tu comprensión declarada, ajustada por los errores al responder.";
      break;
    case "drills":
    case "reinforce":
      if (!items.length) return null;
      score = ratio * 10;
      note_es = module === "reinforce" ? "Nota = ejercicios resueltos bien a la primera." : "Nota = ejercicios correctos.";
      break;
    case "scripts":
      if (result.avg == null) return null;
      score = result.avg;
      note_es = "Nota = media de tus respuestas a las preguntas sorpresa.";
      break;
    case "roleplay": {
      const sc = (result.scores || []).map((s) => s.score).filter((x) => typeof x === "number");
      if (!sc.length) return null;
      score = sc.reduce((a, b) => a + b, 0) / sc.length;
      note_es = "Nota = media de la valoración por registro (eficacia, adecuación, fluidez y corrección).";
      break;
    }
    default:
      return null;
  }
  const wrong = items.filter((i) => !i.ok).length;
  return { score: r1(clamp10(score)), ok: okN, wrong, items, note_es };
}

export const gradeLabel = (s) => (s == null ? "Sin nota" : s >= 9 ? "Excelente" : s >= 7.5 ? "Muy bien" : s >= 6 ? "Bien" : s >= 4.5 ? "Flojo" : "A reforzar");
export const gradeClass = (s) => (s == null ? "" : s >= 7.5 ? "good" : s >= 6 ? "info" : s >= 4.5 ? "warn" : "bad");

// Nota del día: media ponderada por minutos de las secciones con nota
export function dayScore(steps) {
  const g = steps.filter((s) => s.grade?.score != null);
  const w = g.reduce((a, s) => a + (s.minutes || 1), 0);
  return w ? r1(g.reduce((a, s) => a + s.grade.score * (s.minutes || 1), 0) / w) : null;
}
