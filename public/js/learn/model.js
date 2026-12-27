// Modelo del alumno: estado de aprendizaje persistente + lecturas derivadas
import { getState, update } from "../store.js";
import { today } from "../ui.js";
import { newCard } from "./srs.js";
import { CHUNKS } from "../data/chunks.js";
import { reviewQueue } from "./expressions.js";

export function learn() {
  const s = getState();
  if (!s.learn) {
    const t = s.tests?.at(-1);
    update((st) => {
      st.learn = {
        listen: { level: t ? Math.max(1, t.skills.listening.score - 0.15) : 2.8, history: [] },
        shadow: { history: [] },
        cards: {},
        errors: [],
        errorStatus: {},
        drills: { pending: [], history: [] },
        roleplays: [],
        personas: [],
        scripts: {},
        sessions: {},
        activity: {},
        contentDone: {},
        customPhrases: {},
      };
    });
  }
  // estados guardados por versiones anteriores: completar las claves que falten
  const L = getState().learn;
  const DEF = { listen: () => ({ level: 2.8, history: [] }), shadow: () => ({ history: [] }), cards: () => ({}), errors: () => [], errorStatus: () => ({}), drills: () => ({ pending: [], history: [] }), roleplays: () => [], personas: () => [], scripts: () => ({}), sessions: () => ({}), activity: () => ({}), contentDone: () => ({}), customPhrases: () => ({}) };
  const missing = Object.keys(DEF).filter((k) => L[k] == null);
  if (missing.length || !L.shadow.missed || !L.drills.pending || !L.listen.history) {
    update((st) => {
      for (const k of missing) st.learn[k] = DEF[k]();
      st.learn.shadow.missed ||= {};
      st.learn.drills.pending ||= []; st.learn.drills.history ||= [];
      st.learn.listen.history ||= [];
    });
  }
  return getState().learn;
}

export const latestTest = () => getState().tests?.at(-1) || null;
export const minutesPerDay = () => getState().profile?.minutesPerDay || 60;

// nivel por habilidad (1=A2 … 5=C2), de la última prueba
export function skillLevel(skill) {
  const t = latestTest();
  return t?.skills?.[skill]?.score ?? 2.8;
}
export const globalLevel = () => latestTest()?.global ?? 2.8;

export function weakestSkills(n = 2) {
  const t = latestTest();
  if (!t) return ["speaking", "listening"];
  return Object.entries(t.skills).sort((a, b) => a[1].score - b[1].score).slice(0, n).map(([k]) => k);
}

export function currentPhaseKey() {
  const k = getState().learn?.progress?.phase?.key;
  if (k) return k;
  const plan = getState().plan;
  if (!plan) return "base";
  const d = today();
  const ph = plan.phases.find((p) => d >= p.from && d < p.to) || (d < plan.phases[0].from ? plan.phases[0] : plan.phases.at(-1));
  return ph.key;
}

// ---------- actividad y racha ----------
export function logActivity(minutes) {
  update((s) => {
    const a = s.learn.activity;
    a[today()] = Math.round(((a[today()] || 0) + minutes) * 10) / 10;
  });
}
export function streak() {
  const a = learn().activity;
  let n = 0;
  const d = new Date();
  if (!a[d.toLocaleDateString("sv-SE")]) d.setDate(d.getDate() - 1); // hoy aún no cuenta
  while (a[d.toLocaleDateString("sv-SE")] > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ---------- tarjetas ----------
export function addChunkCards(ids) {
  let added = 0;
  update((s) => {
    for (const id of ids) {
      const key = "chunk:" + id;
      if (!s.learn.cards[key]) { s.learn.cards[key] = newCard(key, "chunk", id); added++; }
    }
  });
  return added;
}
export function addCustomCard(en, es, register = "tecnico", example = "") {
  const id = "p" + Date.now().toString(36);
  update((s) => {
    s.learn.customPhrases[id] = { id, en, es, register, example, situation: "custom", level: 3 };
    s.learn.cards["custom:" + id] = newCard("custom:" + id, "custom", id);
  });
}
export const hasCard = (chunkId) => !!learn().cards["chunk:" + chunkId];

// Contenido que muestra una tarjeta (frente en español → frase en inglés)
export function cardContent(card) {
  const L = learn();
  if (card.kind === "chunk") {
    const c = CHUNKS.find((x) => x.id === card.ref);
    return c ? { front: c.es, target: c.en, example: c.example, register: c.register } : null;
  }
  if (card.kind === "custom") {
    const c = L.customPhrases[card.ref];
    return c ? { front: c.es, target: c.en, example: c.example, register: c.register } : null;
  }
  if (card.kind === "error") {
    const e = L.errors.find((x) => x.id === card.ref);
    return e ? { front: `Dilo correctamente (${e.explanation_es || "corrige el error"}):\n«${e.original}»`, target: e.correction, example: "", register: "", isError: true } : null;
  }
  return null;
}

// Cola de repaso priorizada (urgencia + cercanía a avanzar de estado); ver expressions.js
export function dueCards(limitNew = 8, max = 999) {
  return reviewQueue({ max, newLimit: limitNew });
}
