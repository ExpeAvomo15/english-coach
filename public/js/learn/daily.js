// Cierre del día y refuerzo del día siguiente.
//
// 1) Resumen del día: nota de cada sección, aciertos/errores y PUNTOS FLOJOS (máx. 5, priorizados).
// 2) Recomendaciones concretas para reforzarlos (en la app y en el día a día).
// 3) Práctica unificada de refuerzo (audio, vocabulario, gramática, lectura, pronunciación y habla
//    mezclados) que se coloca al INICIO de la siguiente sesión.
//
// Principios aplicados (solo lo que tiene respaldo empírico sólido):
// - Recuperación activa (testing effect): todo ejercicio pide producir o reconocer, nunca releer.
// - Espaciado: el refuerzo llega al día siguiente, no justo después del error.
// - Intercalado: se mezclan habilidades y puntos flojos en lugar de bloques de lo mismo.
// - Feedback correctivo inmediato + instrucción explícita BREVE y contrastiva con el español.
// - Dificultad deseable con éxito ~80 %: reconocer → recordar → producir → usar en una tarea real.
// - Output forzado (Swain) y transferencia: termina con una minitarea oral en contexto profesional.
// - Pocos focos a la vez (carga cognitiva): máx. 5 puntos; los fallos vuelven al final (re-aprendizaje sucesivo).
import { update, getState } from "../store.js";
import { today, uid, ai, aiOn } from "../ui.js";
import { learn, cardContent, minutesPerDay, globalLevel, latestTest } from "./model.js";
import { recurringPatterns, LOCAL_DRILLS } from "./errors.js";
import { ERROR_CATEGORIES } from "./taxonomy.js";
import { errorItem, dayScore, SKILL_ES } from "./grading.js";
import { sessionMinutes } from "./profile.js";

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9' ]/g, " ").replace(/\s+/g, " ").trim();
const WD = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);

// Impacto comunicativo de cada categoría (lo que más resta credibilidad profesional pesa más)
const IMPACT = {
  "register-direct": 3, "false-friend": 3, "question-form": 2.5, "subject-verb": 2.5, "missing-subject": 2.5, "agree-adjective": 2.5,
  "tense-perfect": 2, "verb-pattern": 2, "collocation": 2, "vocabulary": 2, "pronunciation": 2, "word-order": 2, "conditional": 1.5,
  "preposition": 1.5, "article": 1, "uncountable": 1, "comparative": 1, "tense-other": 1.5, "register-informal": 2, "register-formal": 1.5, "filler": 1, "other": 1,
};
const LISTEN_ES = { detail: "detalles concretos (cifras, nombres, plazos)", gist: "la idea principal", inference: "lo que se da a entender sin decirlo", attitude: "la actitud o intención del hablante" };

// ------------------------------------------------------------------ ítems del día
export function dayItems(d) {
  const L = learn();
  const ses = L.sessions[d];
  const out = [];
  const seen = new Set();
  const add = (it, module, stepTitle) => {
    const sig = it.key + "|" + norm(it.given || it.prompt);
    if (seen.has(sig)) return;
    seen.add(sig);
    out.push({ ...it, module, stepTitle });
  };
  for (const st of ses?.steps || []) for (const it of st.grade?.items || []) add(it, st.module, st.title);
  // errores registrados ese día (simulaciones, guiones, escucha real, jefe…) aunque el paso se marcase a mano
  for (const e of L.errors.filter((x) => x.date === d)) add(errorItem(e), e.source, e.context);
  // tarjetas falladas ese día fuera de la sesión
  for (const c of Object.values(L.cards)) {
    const h = (c.history || []).filter((x) => x.d === d);
    if (!h.length || out.some((i) => i.key === "expr:" + c.id)) continue;
    const k = cardContent(c);
    if (!k || k.isError) continue;
    const fail = h.some((x) => x.g < 2);
    add({ ok: !fail, skill: "vocabulary", key: "expr:" + c.id, prompt: k.front, given: "", expected: k.target, note_es: "" }, "review", "Repaso");
  }
  return out;
}

// ------------------------------------------------------------------ puntos flojos
export function weakPointsFor(d, items = dayItems(d), carry = []) {
  const rec = new Set(recurringPatterns().map((p) => p.category));
  const groups = new Map();
  for (const it of [...items.filter((i) => !i.ok), ...carry]) {
    const g = groups.get(it.key) || { key: it.key, skill: it.skill, count: 0, examples: [], carried: 0 };
    g.count++;
    if (it.carried) g.carried++;
    if (g.examples.length < 4) g.examples.push({ prompt: it.prompt || "", given: it.given || "", expected: it.expected || "", note_es: it.note_es || "", lines: it.lines, options: it.options, answer_index: it.answer_index });
    groups.set(it.key, g);
  }
  const L = learn();
  const weakSkills = latestTest() ? Object.entries(latestTest().skills).sort((a, b) => a[1].score - b[1].score).slice(0, 2).map(([k]) => k) : [];
  const list = [...groups.values()].map((g) => {
    const [kind, ref] = [g.key.split(":")[0], g.key.slice(g.key.indexOf(":") + 1)];
    let title = g.key, w = g.count * 2;
    if (kind === "cat") { title = ERROR_CATEGORIES[ref] || ref; w += (IMPACT[ref] || 1) + (rec.has(ref) ? 2.5 : 0); }
    else if (kind === "expr") { const c = L.cards[ref]; const k = c && cardContent(c); title = k ? `«${k.target}»` : "Expresión"; w += 1.5; }
    else if (kind === "listen") { title = `Escucha: ${LISTEN_ES[ref] || "comprensión"}`; w += 2; }
    else if (kind === "skill") { title = SKILL_ES[ref] || ref; w += 1.5; }
    else if (kind === "read") { title = `Lectura: ${{ detail: "detalles concretos", gist: "la idea principal", inference: "lo que el autor da a entender", vocabulary: "vocabulario en contexto" }[ref] || "comprensión del texto"}`; w += 1.5; }
    if (weakSkills.includes(g.skill) || (g.skill === "pronunciation" && weakSkills.includes("speaking"))) w += 1;
    w += g.carried * 1.5; // ya falló en el refuerzo anterior: insistir
    return { ...g, kind, ref, title, weight: Math.round(w * 10) / 10, recurring: kind === "cat" && rec.has(ref) };
  });
  return list.sort((a, b) => b.weight - a.weight).slice(0, 5);
}

// ------------------------------------------------------------------ recomendaciones (respaldo sin IA)
const REC = {
  grammar: (p) => `Elige UNA forma para vigilar mañana (${p.title.toLowerCase()}) y fíjate solo en ella durante la simulación: atender a una forma cada vez funciona; corregirlo todo a la vez, no.`,
  vocabulary: (p) => `Usa ${p.kind === "expr" ? p.title : "estas expresiones"} hoy fuera de la app (un mensaje, un comentario en una reunión o en voz alta contándote tu día). Usarla de verdad es lo que la vuelve espontánea.`,
  pronunciation: (p) => `Pronunciación: escucha la palabra a 0,8×, repítela 3 veces sola y 3 dentro de una frase, y grábate. Compárala con el audio: el contraste es lo que corrige, no la repetición a ciegas.`,
  fluency: () => `Fluidez: 5 minutos de shadowing «a la vez» con auriculares sobre un audio que ya entiendas. Mantener el ritmo del nativo importa más que la perfección.`,
  listening: (p) => `Escucha 10–15 min de un podcast de tu sector: primero sin texto, luego con la transcripción buscando dónde te perdiste (${p.ref && LISTEN_ES[p.ref] ? LISTEN_ES[p.ref] : "la idea principal"}). Ese contraste entrena la decodificación.`,
  register: () => `Registro: antes de discrepar o pedir algo, usa un suavizador («I see your point, but…», «Would it make sense to…?»). Prepara 2 y úsalos mañana a propósito.`,
  reading: () => `Lectura: lee un artículo corto de tu sector y resume en voz alta en 3 frases sin mirar. Leer con un objetivo de salida fija mucho más que leer por leer.`,
  speaking: () => `Habla: cuéntate en voz alta 2 minutos lo que hiciste hoy en el trabajo, en inglés, sin parar a corregirte. La fluidez se construye con volumen de habla.`,
};
function localRecommendations(points, sections) {
  const out = [];
  const used = new Set();
  for (const p of points) {
    if (used.has(p.skill)) continue; // una recomendación por habilidad
    used.add(p.skill);
    const f = REC[p.skill] || REC.grammar;
    const t = f(p);
    if (!out.includes(t)) out.push(t);
    if (out.length >= 3) break;
  }
  const low = sections.filter((s) => s.score != null && s.score < 6).map((s) => s.title);
  if (low.length) out.push(`Mañana, en «${low[0]}», ve más despacio: precisión primero, velocidad después.`);
  if (!out.length) out.push("Día sólido. Mantén la constancia: el progreso viene de practicar a diario, no de sesiones largas.");
  return out.slice(0, 4);
}

// ------------------------------------------------------------------ práctica unificada (respaldo sin IA)
const ORDER = { choose: 0, listen_choose: 0, read_choose: 0, dictation: 1, fix: 2, shadow: 2, produce: 3, speak_task: 4 };
export const exerciseSize = (M = sessionMinutes()) => (M <= 15 ? { minutes: 4, items: 5 } : M <= 30 ? { minutes: 6, items: 7 } : M <= 60 ? { minutes: 8, items: 9 } : { minutes: 10, items: 11 });

function localExercise(points) {
  const items = [];
  const L = learn();
  points.forEach((p, pi) => {
    const ex = p.examples || [];
    if (p.kind === "cat" && p.ref === "pronunciation") {
      for (const e of ex.slice(0, 2)) items.push({ type: "shadow", point: pi, skill: "pronunciation", instructions_es: `Escucha y repite. Cuida «${e.expected}».`, answer: e.prompt && e.prompt.split(/\s+/).length > 3 ? e.prompt : e.expected, explain_es: e.note_es });
    } else if (p.kind === "cat") {
      const d = (LOCAL_DRILLS[p.ref] || [])[0];
      if (d?.type === "choose") items.push({ type: "choose", point: pi, skill: p.skill, instructions_es: "Elige la opción correcta.", sentence: d.sentence, options: d.options, answer_index: d.options.indexOf(d.answer), answer: d.answer, explain_es: d.explanation_es });
      for (const e of ex.filter((x) => x.given && x.expected && !x.given.startsWith("«")).slice(0, 2)) items.push({ type: "fix", point: pi, skill: p.skill, instructions_es: "Esta frase es tuya y tiene un error. Dila corregida.", sentence: e.given, answer: e.expected, explain_es: e.note_es });
    } else if (p.kind === "expr") {
      const c = L.cards[p.ref]; const k = c && cardContent(c);
      if (k) {
        items.push({ type: "produce", point: pi, skill: "vocabulary", instructions_es: "Dilo en inglés.", prompt_es: k.front, answer: k.target, explain_es: "" });
        if (k.example) items.push({ type: "dictation", point: pi, skill: "listening", instructions_es: "Escucha y escribe exactamente lo que oyes.", answer: k.example, explain_es: "" });
      }
    } else if (p.kind === "listen") {
      const e = ex.find((x) => x.lines?.length && x.options?.length);
      if (e) {
        items.push({ type: "listen_choose", point: pi, skill: "listening", instructions_es: "Vuelve a escuchar el audio de ayer y responde.", audio_lines: e.lines, sentence: e.prompt, options: e.options, answer_index: e.answer_index, answer: e.expected, explain_es: e.note_es });
        const sent = e.lines.flatMap((l) => l.t.match(/[^.!?]+[.!?]+/g) || [l.t]).map((t) => t.trim()).filter((t) => t.split(/\s+/).length >= 7)[0];
        if (sent) items.push({ type: "dictation", point: pi, skill: "listening", instructions_es: "Escucha y escribe exactamente lo que oyes.", answer: sent, explain_es: "Dictado: entrena a separar palabras en el habla rápida." });
      }
    } else if (p.kind === "skill" && p.ref === "fluency") {
      for (const e of ex.slice(0, 2)) if (e.expected) items.push({ type: "shadow", point: pi, skill: "fluency", instructions_es: "Repite a la vez que el audio, sin pararte.", answer: e.expected, explain_es: "" });
    }
  });
  // minitarea final: usar lo corregido en una situación real
  const targets = points.flatMap((p) => (p.kind === "expr" ? [p.title.replace(/[«»]/g, "")] : p.kind === "cat" && p.examples[0]?.expected && !p.examples[0].given?.startsWith("«") ? [] : [])).slice(0, 3);
  items.push({ type: "speak_task", point: 0, skill: "speaking", instructions_es: "Minitarea oral (30–45 s).", prompt_es: `Cuéntale a un compañero en una reunión cómo va tu proyecto actual y qué necesitas de él.${targets.length ? " Usa con naturalidad: " + targets.join(" · ") + "." : " Cuida los puntos que acabas de practicar."}`, answer: "", targets, explain_es: "" });
  return interleave(items.map((x) => normItem(x)).filter(Boolean));
}

// recognition → recall → producción → tarea, alternando puntos flojos dentro de cada nivel
function interleave(items) {
  const byLevel = {};
  for (const it of items) (byLevel[ORDER[it.type] ?? 2] ||= []).push(it);
  const out = [];
  for (const lvl of Object.keys(byLevel).sort()) {
    const groups = {};
    for (const it of byLevel[lvl]) (groups[it.point] ||= []).push(it);
    const qs = Object.values(groups);
    while (qs.some((q) => q.length)) for (const q of qs) if (q.length) out.push(q.shift());
  }
  return out;
}

const TYPES = ["listen_choose", "dictation", "choose", "fix", "produce", "read_choose", "shadow", "speak_task"];
export function normItem(x) {
  if (!x || !TYPES.includes(x.type)) return null;
  const it = {
    id: uid("rf"), type: x.type, point: Number.isInteger(x.point) ? x.point : 0, skill: x.skill || "grammar",
    instructions_es: String(x.instructions_es || ""), audio_lines: Array.isArray(x.audio_lines) ? x.audio_lines.filter((l) => l?.t).map((l) => ({ s: l.s === "B" ? "B" : "A", t: String(l.t) })) : [],
    passage: String(x.passage || ""), sentence: String(x.sentence || ""), prompt_es: String(x.prompt_es || ""),
    options: Array.isArray(x.options) ? x.options.map(String) : [], answer_index: Number.isInteger(x.answer_index) ? x.answer_index : -1,
    answer: String(x.answer || ""), explain_es: String(x.explain_es || ""), targets: Array.isArray(x.targets) ? x.targets.map(String).slice(0, 4) : [],
  };
  const hasChoice = it.options.length >= 2 && it.answer_index >= 0 && it.answer_index < it.options.length;
  if (["choose", "listen_choose", "read_choose"].includes(it.type) && !hasChoice) return null;
  if (it.type === "listen_choose" && !it.audio_lines.length) return null;
  if (it.type === "read_choose" && it.passage.split(/\s+/).length < 25) return null;
  if (["dictation", "shadow"].includes(it.type) && it.answer.split(/\s+/).length < 2) return null;
  if (it.type === "fix" && (!it.sentence || !it.answer)) return null;
  if (it.type === "produce" && (!it.prompt_es || !it.answer)) return null;
  if (it.type === "speak_task" && !it.prompt_es) return null;
  if (hasChoice && !it.answer) it.answer = it.options[it.answer_index];
  return it;
}

// ------------------------------------------------------------------ refuerzo pendiente de un día anterior (no hecho o con fallos)
function carriedFrom(d) {
  const L = learn();
  const k = Object.keys(L.reinforce || {}).filter((x) => x < d).sort().at(-1);
  const r = k && L.reinforce[k];
  if (!r || daysBetween(k, d) > 7) return [];
  // el refuerzo se hizo como paso de una sesión: sus fallos ya están en los ítems de ese día
  if (r.doneOn) return [];
  return (r.weakPoints || []).flatMap((p) => (p.examples || []).slice(0, 2).map((e) => ({ ok: false, carried: true, key: p.key, skill: p.skill, prompt: e.prompt, given: e.given, expected: e.expected, note_es: e.note_es, lines: e.lines, options: e.options, answer_index: e.answer_index })));
}

// ------------------------------------------------------------------ resumen local (inmediato)
export function localDayReview(d) {
  const L = learn();
  const ses = L.sessions[d];
  const items = dayItems(d);
  const carry = carriedFrom(d).filter((c) => !items.some((i) => i.key === c.key));
  const points = weakPointsFor(d, items, carry);
  const sections = (ses?.steps || []).filter((s) => s.done).map((s) => ({ id: s.id, title: s.title, module: s.module, score: s.grade?.score ?? null, ok: s.grade?.ok || 0, wrong: s.grade?.wrong || 0 }));
  return {
    d, sig: sigOf(d), source: "local", createdAt: new Date().toISOString(),
    score: dayScore(ses?.steps || []),
    totals: { ok: items.filter((i) => i.ok).length, wrong: items.filter((i) => !i.ok).length },
    sections,
    headline_es: "",
    weakPoints: points.map((p) => ({ key: p.key, kind: p.kind, ref: p.ref, skill: p.skill, title_es: p.title, why_es: p.recurring ? "Patrón recurrente: ya te ha pasado otros días." : p.carried ? "Ya falló en el refuerzo anterior." : "", tip_es: p.examples[0]?.note_es || "", count: p.count, examples: p.examples })),
    recommendations_es: localRecommendations(points, sections),
    exercise: points.length ? { title_es: "Refuerzo de tus puntos flojos", items: localExercise(points) } : null,
  };
}

const sigOf = (d) => {
  const s = learn().sessions[d];
  return `${(s?.steps || []).filter((x) => x.done).length}|${dayItems(d).length}`;
};

export const savedReview = (d) => learn().reinforce?.[d] || null;

function save(rev) {
  update((s) => {
    const R = (s.learn.reinforce ||= {});
    R[rev.d] = { ...(R[rev.d] || {}), ...rev };
    const keys = Object.keys(R).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 30))) delete R[k];
  });
  return savedReview(rev.d);
}

// Resumen + práctica del día (IA si está disponible; si no, local). Se cachea por día.
const inflight = new Map();
export function ensureDayReview(d, { force = false } = {}) {
  const cur = savedReview(d);
  const sig = sigOf(d);
  if (cur && cur.sig === sig && !force && (cur.source === "ai" || !aiOn())) return Promise.resolve(cur);
  if (inflight.has(d)) return inflight.get(d);
  const local = localDayReview(d);
  const p = (async () => {
    if (!aiOn() || !local.weakPoints.length && !local.sections.length) return save(local);
    try {
      const out = await ai("day_review", payload(d, local));
      const points = local.weakPoints.map((p) => {
        const a = (out.weak_points || []).find((x) => x.key === p.key);
        return a ? { ...p, title_es: a.title_es || p.title_es, why_es: a.why_es || p.why_es, tip_es: a.tip_es || p.tip_es } : p;
      }).filter((p) => !out.weak_points?.length || out.weak_points.some((x) => x.key === p.key));
      let items = (out.exercise?.items || []).map(normItem).filter(Boolean);
      if (items.length < 4) items = local.exercise?.items || [];
      return save({ ...local, source: "ai", headline_es: out.headline_es || "", weakPoints: points.length ? points : local.weakPoints, recommendations_es: out.recommendations_es?.length ? out.recommendations_es : local.recommendations_es, exercise: points.length || items.length ? { title_es: out.exercise?.title_es || local.exercise?.title_es || "Refuerzo", items } : null });
    } catch (e) {
      console.warn("day_review", e);
      return save(local);
    }
  })().finally(() => inflight.delete(d));
  inflight.set(d, p);
  return p;
}

function payload(d, local) {
  const t = latestTest();
  const ses = learn().sessions[d];
  const size = exerciseSize();
  return {
    date: d, weekday: WD[new Date(d + "T12:00:00").getDay()], level: globalLevel(),
    skills: t ? Object.fromEntries(Object.entries(t.skills).map(([k, v]) => [k, Math.round(v.score * 10) / 10])) : {},
    register: ses?.register || "ejecutivo", focus: ses?.focus || "",
    sections: local.sections.map((s) => ({ title: s.title, module: s.module, score: s.score, ok: s.ok, wrong: s.wrong })),
    weak_points: local.weakPoints.map((p) => ({ key: p.key, skill: p.skill, title: p.title_es, count: p.count, recurring: !!p.why_es, examples: p.examples.map((e) => ({ prompt: e.prompt, said: e.given, correct: e.expected, note: e.note_es })) })),
    recurring: recurringPatterns().slice(0, 3).map((p) => p.label),
    items: size.items, minutes: size.minutes,
  };
}

// ------------------------------------------------------------------ para el generador de sesiones
// Refuerzo a colocar al inicio de la sesión `d`: el del último día con resumen, si aún no se programó en otro día.
export function reinforcementFor(d) {
  const L = learn();
  const prev = Object.keys(L.sessions).filter((k) => k < d && L.sessions[k].steps?.some((s) => s.done)).sort().at(-1);
  if (!prev || daysBetween(prev, d) > 7) return null;
  const r = L.reinforce?.[prev];
  if (r?.scheduledOn && r.scheduledOn !== d) return null;
  // sin resumen guardado (no se abrió el cierre del día): se calcula ahora
  const rev = r || localDayReview(prev);
  if (!rev.weakPoints?.length) return null;
  return { from: prev, points: rev.weakPoints.length };
}

export function markScheduled(from, d) {
  update((s) => {
    const R = (s.learn.reinforce ||= {});
    if (!R[from]) R[from] = localDayReview(from);
    R[from].scheduledOn = d;
  });
}
export function markDone(from, d = today()) {
  update((s) => { if (s.learn.reinforce?.[from]) s.learn.reinforce[from].doneOn = d; });
}
export const reinforcementLabel = (from, d = today()) => (daysBetween(from, d) === 1 ? "Refuerzo de ayer" : `Refuerzo del ${WD[new Date(from + "T12:00:00").getDay()]}`);
export { getState };
