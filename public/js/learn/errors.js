// Registro de errores: guarda, agrupa por categoría, detecta repeticiones y
// prepara ejercicios específicos (con IA o con el banco local).
import { update, getState } from "../store.js";
import { today, uid } from "../ui.js";
import { ERROR_CATEGORIES, ERROR_KEYS } from "./taxonomy.js";
import { newCard } from "./srs.js";
import { learn } from "./model.js";

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z' ]/g, " ").replace(/\s+/g, " ").trim();

// errs: [{original, correction, category, explanation_es}]
export function logErrors(errs, source, context = "") {
  learn();
  const added = [];
  update((s) => {
    const L = s.learn;
    for (const e of errs || []) {
      if (!e?.original || !e?.correction || norm(e.original) === norm(e.correction)) continue;
      const category = ERROR_KEYS.includes(e.category) ? e.category : "other";
      // misma frase el mismo día y misma fuente = duplicado
      if (L.errors.some((x) => x.date === today() && norm(x.original) === norm(e.original))) continue;
      const entry = { id: uid("e"), date: today(), source, context: String(context).slice(0, 160), category, original: e.original, correction: e.correction, explanation_es: e.explanation_es || "" };
      L.errors.push(entry);
      added.push(entry);
      // una nueva aparición reabre la categoría si estaba dominada
      const st = (L.errorStatus[category] ||= { streak: 0, correct: 0, wrong: 0, mastered: false });
      if (st.mastered) { st.mastered = false; st.streak = 0; }
    }
    if (L.errors.length > 600) L.errors = L.errors.slice(-600);
    // tarjeta de repaso para los errores de categorías recurrentes
    const rec = new Set(recurringFrom(L).map((p) => p.category));
    for (const e of added) {
      if (rec.has(e.category) && e.category !== "pronunciation" && !L.cards["error:" + e.id]) L.cards["error:" + e.id] = newCard("error:" + e.id, "error", e.id);
    }
  });
  return added;
}

function recurringFrom(L) {
  const by = {};
  for (const e of L.errors) (by[e.category] ||= []).push(e);
  return Object.entries(by).map(([category, list]) => {
    const days = new Set(list.map((e) => e.date)).size;
    const st = L.errorStatus[category] || {};
    return {
      category, label: ERROR_CATEGORIES[category], count: list.length, days,
      recurring: (list.length >= 2 && days >= 2) || list.length >= 3,
      mastered: !!st.mastered, streak: st.streak || 0,
      last: list.at(-1).date,
      examples: list.slice(-4).reverse().map((e) => ({ original: e.original, correction: e.correction, explanation_es: e.explanation_es, source: e.source, date: e.date })),
    };
  }).filter((p) => p.recurring).sort((a, b) => b.count - a.count);
}
export const recurringPatterns = () => recurringFrom(learn());
export const activePatterns = () => recurringPatterns().filter((p) => !p.mastered);

export function errorGroups() {
  const L = learn();
  const by = {};
  for (const e of L.errors) (by[e.category] ||= []).push(e);
  return Object.entries(by).map(([category, list]) => ({ category, label: ERROR_CATEGORIES[category], list: [...list].reverse(), status: L.errorStatus[category] || {} }))
    .sort((a, b) => b.list.length - a.list.length);
}

// resultado de un ejercicio dirigido
export function recordDrill(category, ok) {
  update((s) => {
    const st = (s.learn.errorStatus[category] ||= { streak: 0, correct: 0, wrong: 0, mastered: false });
    if (ok) { st.correct++; st.streak++; } else { st.wrong++; st.streak = 0; }
    if (st.streak >= 4) st.mastered = true; // 4 aciertos seguidos = patrón dominado (se reabre si reaparece)
    s.learn.drills.history.push({ d: today(), category, ok });
    if (s.learn.drills.history.length > 400) s.learn.drills.history = s.learn.drills.history.slice(-400);
  });
}

// ---------- Ejercicios locales (sin IA) por categoría ----------
export const LOCAL_DRILLS = {
  "agree-adjective": [
    { type: "choose", sentence: "___ that we should start with a pilot.", options: ["I am agree", "I agree", "I'm agreed", "I agreeing"], answer: "I agree", explanation_es: "«Agree» es un verbo: I agree / I don't agree." },
    { type: "fix", sentence: "I am not agree with the new deadline.", answer: "I don't agree with the new deadline.", explanation_es: "Negativa con auxiliar: I don't agree." },
    { type: "produce", prompt_es: "Di que estás totalmente de acuerdo con la propuesta del CTO.", answer: "I completely agree with your proposal.", explanation_es: "I (completely) agree with…" },
  ],
  "subject-verb": [
    { type: "choose", sentence: "The evaluations ___ a clear drop in accuracy.", options: ["shows", "show", "is showing", "has shown"], answer: "show", explanation_es: "Sujeto plural → verbo sin -s." },
    { type: "fix", sentence: "People is worried about the compliance risks.", answer: "People are worried about the compliance risks.", explanation_es: "«People» es plural: people are." },
    { type: "fix", sentence: "The agent use three different tools.", answer: "The agent uses three different tools.", explanation_es: "Tercera persona del singular: uses." },
  ],
  "preposition": [
    { type: "choose", sentence: "The final cost depends ___ the number of tokens.", options: ["of", "on", "from", "in"], answer: "on", explanation_es: "Depend on, nunca «depend of»." },
    { type: "fix", sentence: "We need to discuss about the architecture tomorrow.", answer: "We need to discuss the architecture tomorrow.", explanation_es: "«Discuss» no lleva preposición." },
    { type: "choose", sentence: "She's really interested ___ agentic workflows.", options: ["on", "in", "for", "about"], answer: "in", explanation_es: "Interested in." },
  ],
  "verb-pattern": [
    { type: "fix", sentence: "Can you explain me how the router works?", answer: "Can you explain to me how the router works?", explanation_es: "Explain something TO someone." },
    { type: "choose", sentence: "I suggest ___ a smaller model first.", options: ["to try", "trying", "try", "that try"], answer: "trying", explanation_es: "Suggest + -ing (o suggest that we try)." },
    { type: "fix", sentence: "They made us to rewrite the whole pipeline.", answer: "They made us rewrite the whole pipeline.", explanation_es: "Make someone do (sin to)." },
  ],
  "false-friend": [
    { type: "choose", sentence: "___, we're running three agents in production.", options: ["Actually", "Currently", "Eventually", "Actively"], answer: "Currently", explanation_es: "Actualmente = currently. Actually = en realidad." },
    { type: "fix", sentence: "I assisted to the AI conference in London.", answer: "I attended the AI conference in London.", explanation_es: "Asistir a = attend. Assist = ayudar." },
    { type: "choose", sentence: "That's a very ___ decision given the budget.", options: ["sensible", "sensitive", "sensitivity", "sense"], answer: "sensible", explanation_es: "Sensato = sensible; sensible (es) = sensitive." },
  ],
  "uncountable": [
    { type: "choose", sentence: "Thanks for all the ___ on the proposal.", options: ["advices", "advice", "an advice", "advise"], answer: "advice", explanation_es: "Advice es incontable." },
    { type: "fix", sentence: "We need more informations about the data sources.", answer: "We need more information about the data sources.", explanation_es: "Information es incontable." },
  ],
  "tense-perfect": [
    { type: "choose", sentence: "I ___ in AI for six years.", options: ["work", "am working", "have been working", "worked since"], answer: "have been working", explanation_es: "Acción que empezó en el pasado y sigue: present perfect (continuous) + for." },
    { type: "fix", sentence: "I work here since 2021.", answer: "I have worked here since 2021.", explanation_es: "Since/for con present perfect." },
  ],
  "missing-subject": [
    { type: "fix", sentence: "Is very important to evaluate the agent.", answer: "It is very important to evaluate the agent.", explanation_es: "El inglés necesita sujeto: It is…" },
    { type: "fix", sentence: "Depends on the use case.", answer: "It depends on the use case.", explanation_es: "It depends…" },
  ],
  "collocation": [
    { type: "choose", sentence: "Can I ___ a question about the latency numbers?", options: ["make", "do", "ask", "say"], answer: "ask", explanation_es: "Ask a question (no «make a question»)." },
    { type: "choose", sentence: "We ___ a lot of mistakes in the first version.", options: ["did", "made", "had", "took"], answer: "made", explanation_es: "Make a mistake." },
  ],
  "article": [
    { type: "fix", sentence: "The people don't trust the chatbots yet.", answer: "People don't trust chatbots yet.", explanation_es: "En generalizaciones no se usa «the»." },
    { type: "choose", sentence: "She's ___ engineer at a fintech.", options: ["—", "an", "the", "a"], answer: "an", explanation_es: "Profesiones llevan a/an." },
  ],
  "question-form": [
    { type: "fix", sentence: "Why you chose this vector database?", answer: "Why did you choose this vector database?", explanation_es: "Preguntas con auxiliar: Why did you…?" },
    { type: "fix", sentence: "Can you tell me what is the budget?", answer: "Can you tell me what the budget is?", explanation_es: "Pregunta indirecta: orden sujeto + verbo." },
  ],
  "register-direct": [
    { type: "produce", prompt_es: "Discrepa con tacto del director, que quiere lanzar la semana que viene.", answer: "I see the urgency, but I'd suggest we run a short pilot first to manage the risk.", explanation_es: "Suaviza: I see…, but I'd suggest…" },
    { type: "choose", sentence: "(A un directivo) ___ this timeline is realistic.", options: ["You're wrong,", "I'm not sure", "No way", "That's stupid,"], answer: "I'm not sure", explanation_es: "Matiza el desacuerdo en contexto ejecutivo." },
  ],
};

export function localDrills(patterns) {
  const out = [];
  // pronunciación: decir en voz alta una frase que contenga la palabra que no se reconoce
  for (const p of patterns.filter((x) => x.category === "pronunciation")) {
    for (const e of p.examples.slice(0, 3)) out.push({ id: uid("d"), category: "pronunciation", type: "produce", word: e.correction, prompt_es: `Escucha «${e.correction}» y di en voz alta una frase de tu trabajo que la contenga.`, sentence: "", options: [], answer: e.correction, explanation_es: "Si el reconocimiento la capta, tu pronunciación es inteligible." });
  }
  for (const p of patterns.slice(0, 4)) {
    for (const d of LOCAL_DRILLS[p.category] || []) out.push({ id: uid("d"), category: p.category, prompt_es: d.prompt_es || (d.type === "fix" ? "Corrige la frase" : "Elige la opción correcta"), options: [], sentence: "", ...d });
  }
  return out;
}

export function errorsBySource() {
  const L = getState().learn;
  return L ? L.errors.length : 0;
}
