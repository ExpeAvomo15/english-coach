// Migraciones del estado guardado. Reglas:
// - Nunca cambian ni borran claves existentes: solo AÑADEN campos nuevos.
// - Antes de migrar se guarda una instantánea (servidor data/backups/ y este navegador).
// - Se calcula todo sobre una copia, se verifica que los datos antiguos siguen idénticos
//   y se guarda en UNA sola escritura (localStorage es atómico; el servidor escribe a un
//   temporal y renombra). Si se interrumpe antes, la marca no existe y se repite desde cero
//   (es idempotente: se calcula siempre a partir de los datos antiguos).
import { getState, update, snapshot, flushNow } from "../store.js";
import { today } from "../ui.js";
import { inferStage, isExpression } from "./srs.js";
import { inferStartDate } from "./calendar.js";
import { matchExpression, USED } from "./expressions.js";
import { CHUNKS } from "../data/chunks.js";

export const SPIRAL = "2026-11-espiral";

// ¿Contiene `b` todo lo que había en `a`, con los mismos valores?
export function isSuperset(a, b, path = "") {
  if (a === b) return true;
  if (a === null || typeof a !== "object") return Number.isNaN(a) && Number.isNaN(b) ? true : (console.warn("migración: cambia", path), false);
  if (b === null || typeof b !== "object") return (console.warn("migración: falta", path), false);
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return (console.warn("migración: array distinto", path), false);
    return a.every((x, i) => isSuperset(x, b[i], path + "[" + i + "]"));
  }
  return Object.keys(a).every((k) => k in b && isSuperset(a[k], b[k], path + "." + k));
}

function targetOf(state, card) {
  if (card.kind === "chunk") return CHUNKS.find((c) => c.id === card.ref)?.en;
  if (card.kind === "custom") return state.learn.customPhrases?.[card.ref]?.en;
  return null;
}

// Estado inicial de cada expresión a partir de sus aciertos previos y de si ya la usaste
// sola en alguna simulación (transcripciones guardadas)
function migrateSpiral(next) {
  const L = next.learn;
  L.curriculum ||= { startDate: inferStartDate(next), since: today(), model: 2 };
  L.backlog ||= [];
  const rps = L.roleplays || [];
  for (const card of Object.values(L.cards || {})) {
    if (!isExpression(card) || Number.isInteger(card.stage)) continue;
    let stage = inferStage(card);
    const target = targetOf(next, card);
    const spont = target && rps.some((r) => r.date >= (card.added || "") && (r.history || []).some((m) => m.who === "user" && matchExpression(m.text, target) >= USED));
    if (spont) stage = stage >= 2 ? 3 : stage + 1;
    card.stage = stage;
    card.stageLog = [{ d: today(), from: null, to: stage, src: "migración (según tus aciertos previos)" }];
  }
}

export async function runMigrations() {
  const state = getState();
  if (!state.learn || state.migrations?.[SPIRAL]) return { ran: false };
  const before = structuredClone(state);
  const next = structuredClone(state);
  migrateSpiral(next);
  next.migrations = { ...(next.migrations || {}), [SPIRAL]: new Date().toISOString() };

  // comprobaciones: nada antiguo cambia y los totales siguen iguales
  const sum = (s) => JSON.stringify({
    tests: s.tests?.length, events: s.learn?.progress?.events?.length, xp: (s.learn?.progress?.events || []).reduce((a, e) => a + (e.xp || 0), 0),
    badges: Object.keys(s.learn?.progress?.badges || {}).sort(), cards: Object.keys(s.learn?.cards || {}).length, errors: s.learn?.errors?.length,
    sessions: Object.keys(s.learn?.sessions || {}).length, recordings: s.learn?.progress?.recordings?.length, activity: s.learn?.activity,
  });
  if (!isSuperset(before, next) || sum(before) !== sum(next)) {
    console.error("Migración cancelada: la verificación ha fallado. No se ha tocado nada.");
    return { ran: false, error: "verify" };
  }

  // instantánea previa: al menos una copia (servidor o navegador) o no se migra
  const snap = await snapshot("pre-" + SPIRAL);
  if (!snap.server && !snap.local) {
    console.warn("Migración aplazada: no se pudo guardar la copia previa. La app funciona con valores deducidos.");
    return { ran: false, error: "no-backup" };
  }
  // si mientras tanto ha cambiado algo, volver a empezar en la próxima carga
  if (getState().updatedAt !== before.updatedAt) return { ran: false, error: "changed" };

  update((s) => { for (const k of Object.keys(next)) s[k] = next[k]; });
  await flushNow();
  return { ran: true, snapshot: snap, startDate: next.learn.curriculum.startDate };
}
