// Sesión diaria en espiral: pendiente de ayer → calentamiento → contenido nuevo intercalado con repasos → simulación
import { getState, update } from "../store.js";
import { esc, toast, fmtDate, today } from "../ui.js";
import { todaySession, completeStep, setTodayMinutes, openSteps, liveSteps } from "../learn/session.js";
import { timerOf, startTimer, finishTimer, draw as drawTimer } from "../timer.js";
import { celebrate, phrase, once, sfx, resetCombo } from "../fun.js";
import { fluency, pendingMilestones } from "../learn/fluency.js";
import { chosenMinutes, skillName } from "../learn/profile.js";
import { minutesPerDay } from "../learn/model.js";
import { gradeClass } from "../learn/grading.js";
import { mountDaySummary } from "./report.js";
import { learn, dueCards } from "../learn/model.js";
import { streakInfo } from "../learn/progress.js";
import { activePatterns } from "../learn/errors.js";
import { stageCounts } from "../learn/expressions.js";
import { STAGES } from "../learn/srs.js";
import { planDay, phaseName, dayHistory, PLAN_DAYS } from "../learn/calendar.js";
import { PERSONAS } from "../data/personas.js";
import { SITUATIONS } from "../data/chunks.js";
import { TYPES } from "./scripts.js";

export const MODULES = {
  reinforce: { name: "Refuerzo", icon: "🎯", desc: "Práctica unificada sobre los puntos flojos del último día." },
  reading: { name: "Lectura profesional", icon: "📖", desc: "Correos, memos, posts técnicos y prensa económica, calibrados a tu nivel." },
  listening: { name: "Escucha dirigida", icon: "🎧", desc: "Audio calibrado a tu nivel (70–80 % de comprensión) con preguntas." },
  reallisten: { name: "Contenido real", icon: "🌐", desc: "Charlas, podcasts, resultados y fundadores de tu sector." },
  shadowing: { name: "Shadowing", icon: "🗣️", desc: "Escucha, repite y compara: precisión y fluidez." },
  chunks: { name: "Frases hechas", icon: "💬", desc: "Bloques listos para cada situación profesional." },
  review: { name: "Repaso espaciado", icon: "🔁", desc: "Recuerdo activo oral: de la pista en español a usarla en contexto." },
  roleplay: { name: "Simulaciones", icon: "🎭", desc: "Role-plays por voz con personajes que presionan." },
  drills: { name: "Errores recurrentes", icon: "🎯", desc: "Ejercicios a medida de tus errores." },
  scripts: { name: "Guiones", icon: "📝", desc: "Pitch, STAR y proyectos: con guion, sin guion y preguntas sorpresa." },
  weekly: { name: "Resumen semanal", icon: "📊", desc: "Qué dominas, qué se te resiste y el foco de la semana siguiente." },
};
const BLOCKS = [["reinforce", "Refuerzo · tus puntos flojos del último día"], ["warmup", "Calentamiento"], ["main", "Bloque principal · nuevo y repaso intercalados"], ["closing", "Cierre"]];
const sitName = (k) => SITUATIONS.find((x) => x.key === k)?.name || k;
const MIXTAG = (st) => (st.block === "pending" ? `<span class="tag">De ayer</span>` : st.mix >= 1 ? `<span class="tag mix-review">Repaso</span>` : st.mix > 0 && !(st.module === "shadowing" && !st.params?.items?.length) ? `<span class="tag mix-mixed">Mixto</span>` : `<span class="tag mix-new">Nuevo</span>`);

function stepDetail(st) {
  const p = st.params || {};
  switch (st.module) {
    case "roleplay": {
      if (p.challenge) return `🏆 Conversación libre · ${p.targets || 6} expresiones de la semana ocultas · evaluada al final`;
      const per = PERSONAS.find((x) => x.id === p.personaId);
      const sits = [p.situation, p.blend].filter(Boolean).map(sitName).join(" + ");
      return `${per ? `${per.icon} ${per.name} · presión ${["", "suave", "firme", "dura"][p.pressure]}` : ""}${sits ? ` · ${sits}` : ""}${p.turns ? ` · ${p.turns} intervenciones` : ""}${p.targets ? ` · ${p.targets} expresiones objetivo ocultas` : ""}`;
    }
    case "chunks": { const s = SITUATIONS.find((x) => x.key === p.situation); return s ? `${s.icon} ${s.name} · ${p.newCount} frases nuevas` : ""; }
    case "scripts": return TYPES[p.type]?.name || "";
    case "listening": return `${p.length && p.length !== 1 ? (p.length < 1 ? "Audio corto · " : "Audio largo · ") : ""}${{ talk: "Charla técnica", podcast: "Podcast", earnings: "Presentación de resultados", founder: "Entrevista a fundador", interview: "Entrevista", meeting: "Reunión" }[p.kind] || ""}${p.boost ? " · por encima de tu nivel" : ""}`;
    case "shadowing": return p.items?.length ? `${p.count || p.items.length} fragmentos · ${p.items.length} de días anteriores` : `${p.count} fragmentos`;
    case "review": {
      if (p.scope === "week") return `Expresiones de esta semana, mezcladas · hasta ${p.max}`;
      const n = dueCards(8).length;
      return n ? `${Math.min(n, p.max || n)} de ${n} tarjetas pendientes (las más urgentes primero)` : "Sin tarjetas pendientes ahora";
    }
    case "drills": return `${activePatterns().length} patrones activos · ${p.count || 6} ejercicios`;
    case "reinforce": return `${p.items || 8} ejercicios mezclados: audio, vocabulario, gramática, lectura y habla`;
    case "reading": return `Texto de ~${p.words || 300} palabras · ${p.questions || 4} preguntas`;
    default: return MODULES[st.module]?.desc || "";
  }
}

const stepCard = (st, nextStep) => st.closed && !st.done ? `<div class="card step closed"><span class="step-ic">⏭</span><span style="flex:1"><b>${esc(st.title)}</b><br><small class="text-2">${st.deferred ? "No cabía en el tiempo: pasa a tu próxima sesión" : "Pasa a tu próxima sesión"}</small></span><span class="tag">${st.minutes}′</span></div>` : `<a class="card step ${st.done ? "done" : st === nextStep ? "next" : ""}" href="#/today/${st.id}${st.done ? "/nota" : ""}">
  <span class="step-ic">${st.done ? "✓" : MODULES[st.module]?.icon || "•"}</span>
  <span style="flex:1"><b>${esc(st.title)}</b> ${st.module === "reinforce" ? `<span class="tag mix-review">Refuerzo</span>` : MIXTAG(st)}<br><small class="text-2">${st.done ? (st.grade?.items?.length ? `${st.grade.ok} aciertos · ${st.grade.wrong} errores · ver correcciones` : "Ver nota") : esc(stepDetail(st))}</small></span>
  ${st.done ? `<span class="score-badge ${gradeClass(st.grade?.score)}">${st.grade?.score == null ? "–" : String(st.grade.score).replace(".", ",")}</span>` : `<span class="tag">${st.minutes}′</span>`}</a>`;

export function stagesHTML() {
  const n = stageCounts();
  const total = n.reduce((a, b) => a + b, 0);
  return `<div class="card stack">
    <div class="row between"><h3 class="mt0">Tus expresiones</h3><small class="muted">${total} en total</small></div>
    <div class="stage-row">${STAGES.map((s, i) => `<div class="stage-cell stage-${i}" title="${esc(s.desc)}"><b>${n[i]}</b><small>${s.icon} ${esc(s.name)}</small></div>`).join("")}</div>
    <small class="muted">Solo avanzan cuando las <b>dices</b> bien: pista en español → situación preparada → simulación sin pista.</small>
  </div>`;
}

const STATUS = { done: ["✓", "Completado"], extra: ["★", "Extra de fin de semana hecho"], partial: ["◐", "Parcial"], missed: ["✗", "No hecho"], rest: ["·", "Fin de semana (opcional)"], today: ["•", "Hoy"] };
export function historyHTML() {
  const h = dayHistory();
  if (!h.length) return "";
  const c = (k) => h.filter((x) => x.status === k).length;
  return `<div class="card stack">
    <div class="row between"><h3 class="mt0">Historial del plan</h3><small class="muted">${c("done") + c("extra")} completados · ${c("partial")} parciales · ${c("missed")} no hechos</small></div>
    <div class="days">${h.map((x) => `<span class="day day-${x.status}" title="Día ${x.n} · ${fmtDate(x.d)} · ${STATUS[x.status][1]}${x.total ? ` (${x.done}/${x.total} pasos)` : ""}${x.minutes ? ` · ${x.minutes} min` : ""}">${x.n}</span>`).join("")}</div>
    <div class="row" style="gap:12px">${["done", "partial", "missed", "rest"].map((k) => `<small class="muted"><span class="day day-${k} mini"></span> ${STATUS[k][1]}</small>`).join("")}</div>
  </div>`;
}

// ------------------------------------------------------------------ 1) ¿Cuánto tiempo tienes hoy?
const OPTS = [10, 15, 20, 30, 45, 60, 90, 120];
function gate(root, s) {
  const chosen = chosenMinutes() ?? minutesPerDay();
  const f = fluency();
  const st = streakInfo();
  const live = liveSteps(s);
  root.innerHTML = `
    <div class="card stack gate">
      <div class="row between"><small class="muted">${new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}</small>
        <span class="row" style="gap:10px"><b>🔥 ${st.days}</b>${f ? `<span class="tag">Fluidez ${esc(f.label)}</span>` : ""}</span></div>
      <h1 class="mt0">¿Cuánto tiempo tienes hoy?</h1>
      <p class="text-2 mt0">Diseño la sesión para ese tiempo. Aunque sean 10 minutos, cuentan: lo que más te hace avanzar es practicar cada día.</p>
      <div class="time-chips">${OPTS.map((m) => `<button class="chip lg ${chosen === m ? "on" : ""}" data-min="${m}">${m}<small> min</small></button>`).join("")}</div>
    </div>
    <div class="card stack">
      <div class="row between"><h3 class="mt0">Tu sesión de ${s.totalMinutes || s.minutes} min</h3><small class="muted">${live.length} pasos</small></div>
      ${s.focusNote ? `<div class="notice info">🧭 ${esc(s.focusNote)}</div>` : ""}
      <ol class="gate-steps">${live.map((x) => `<li><span>${MODULES[x.module]?.icon || "•"} ${esc(x.title)}</span><small class="muted">${x.minutes}′</small></li>`).join("")}</ol>
      <button class="btn primary lg" id="go">¡Vamos! ⏱️ Empezar ${s.totalMinutes || s.minutes} min →</button>
      <small class="muted center">Verás el tiempo en una esquina. Puedes pausarlo cuando quieras.</small>
    </div>`;
  root.querySelectorAll("[data-min]").forEach((b) => b.addEventListener("click", () => {
    setTodayMinutes(+b.dataset.min);
    sfx("tick");
    gate(root, todaySession());
  }));
  root.querySelector("#go").addEventListener("click", () => {
    if (chosenMinutes() == null) setTodayMinutes(chosen);
    const ses = todaySession();
    startTimer(ses.totalMinutes || ses.minutes);
    resetCombo();
    const next = openSteps(ses)[0];
    location.hash = next ? `#/today/${next.id}` : "#/today";
  });
}

// ------------------------------------------------------------------ 2) la sesión
export function render(root, { regenerate = false } = {}) {
  learn();
  const hasTest = getState().tests.length > 0;
  const s = todaySession({ regenerate });
  const live = liveSteps(s);
  const done = live.filter((x) => x.done).length;
  const nextStep = openSteps(s)[0];
  // primero el tiempo: si aún no has empezado hoy, se elige antes de nada
  if (!timerOf() && !done && !s.closedAt && hasTest) return gate(root, s);
  // sesión empezada con una versión anterior (sin temporizador): el reloj arranca con lo que ya llevas
  if (!timerOf() && nextStep) startTimer(s.totalMinutes || s.minutes, { elapsedMin: Math.min(learn().activity[s.date] || 0, (s.totalMinutes || s.minutes) - 1) });
  if (!nextStep) finishTimer();
  const mins = learn().activity[s.date] || 0;
  const pd = planDay();
  const pending = s.steps.filter((x) => x.block === "pending" || x.block === "reinforce");
  const closed = s.steps.filter((x) => x.closed && !x.done);
  const share = Math.round((s.reviewShare || 0) * 100);
  root.innerHTML = `
    ${hasTest ? "" : `<div class="notice warn">Aún no has hecho la prueba de nivel: la sesión usa valores por defecto. <a href="#/test">Hacer la prueba</a></div>`}
    <div class="card stack">
      <div class="row between"><div><small class="muted">${new Date().toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })} · Día ${pd.shown} de ${PLAN_DAYS} · Semana ${pd.week} · Fase ${esc(phaseName())}</small><h1 class="mt0">${s.extra ? (s.kind === "challenge" ? "Reto semanal" : "Consolidación") : "Sesión de hoy"}</h1></div>
        <div class="center"><div style="font-size:1.6rem;font-weight:800">🔥 ${streakInfo().days}</div><small class="muted">días seguidos</small></div></div>
      <p class="text-2 mt0"><b>${esc(s.focus)}</b> · ${s.totalMinutes || s.minutes} min${s.extra ? ` · extra con recompensa propia (+${s.kind === "challenge" ? 100 : 60} XP); si no lo haces, la racha no se rompe` : ""}</p>
      ${s.focusNote && nextStep ? `<div class="notice info">🧭 ${esc(s.focusNote)}</div>` : ""}
      ${share && nextStep ? `<div class="mixbar" title="Reparto aproximado del tiempo"><div style="width:${100 - share}%"></div></div><small class="muted">≈ ${100 - share} % contenido nuevo · ${share} % de días anteriores, intercalado</small>` : ""}
      <div class="progress"><div style="width:${(done / Math.max(1, live.length)) * 100}%"></div></div>
      <small class="muted">${done}/${live.length} pasos · ${Math.round(mins)} min practicados hoy</small>
      ${s.load?.overloaded && nextStep ? `<div class="notice warn">Tienes ${s.load.due} repasos acumulados: hoy no hay frases nuevas y los repasos van por urgencia. Se irán poniendo al día solos.</div>` : ""}
      ${nextStep ? `<a class="btn primary lg" href="#/today/${nextStep.id}">${done ? "Continuar" : "Empezar"}: ${esc(nextStep.title)} →</a>`
        : s.closedAt ? `<div class="notice info"><b>Sesión guardada.</b> ${closed.length ? `Lo que faltaba (${closed.map((x) => esc(x.title)).join(", ")}) abrirá tu próxima sesión.` : ""}</div>`
        : `<div class="notice good"><b>¡${s.extra ? "Hecho" : "Sesión completada"}!</b> Abajo tienes tu resumen del día.</div>`}
    </div>
    ${nextStep ? "" : `<div id="daysum"></div>`}
    ${pending.length ? `<h3 class="mt2">🎯 Refuerzo · lo flojo y lo que quedó del último día <small class="muted">· ${pending.reduce((a, x) => a + x.minutes, 0)} min</small></h3>${pending.map((st) => stepCard(st, nextStep)).join("")}
      ${s.carry?.backlog?.length ? `<small class="muted">Además, ${s.carry.backlog.map((b) => esc(b.title)).join(", ")} se reprograma en los próximos días.</small>` : ""}` : ""}
    ${BLOCKS.filter(([b]) => b !== "reinforce").map(([b, name]) => {
      const steps = s.steps.filter((x) => x.block === b);
      if (!steps.length) return "";
      return `<h3 class="mt2">${name} <small class="muted">· ${steps.filter((x) => !x.closed || x.done).reduce((a, x) => a + x.minutes, 0)} min</small></h3>${steps.map((st) => stepCard(st, nextStep)).join("")}`;
    }).join("")}
    <div class="row mt2">${!done ? `<button class="btn ghost" id="retime">⏱️ Cambiar el tiempo de hoy</button>` : ""}<button class="btn ghost" id="regen">↻ Regenerar sesión</button><a class="btn ghost" href="#/practice">Práctica libre</a></div>
    <div class="mt2">${stagesHTML()}</div>
    ${historyHTML()}`;
  if (!nextStep) {
    mountDaySummary(root.querySelector("#daysum"), s.date);
    if (!s.closedAt && once("day-" + s.date)) celebrate({ emoji: "🏆", title: phrase("dayDone"), msg: `${done} secciones · ${Math.round(mins)} min de práctica. ¡Mañana más!` });
    else if (s.closedAt && once("closed-" + s.date)) celebrate({ emoji: "💪", title: "¡Bien hecho por hoy!", msg: "Has practicado, que es lo que cuenta. Lo pendiente te espera mañana como refuerzo.", big: false });
    milestones();
  }
  root.querySelector("#retime")?.addEventListener("click", () => { update((st) => { delete st.learn.timer?.[today()]; }); drawTimer(); render(root); });
  root.querySelector("#regen").addEventListener("click", () => {
    if (done && !confirm("Se perderá el progreso de la sesión de hoy. ¿Regenerar?")) return;
    render(root, { regenerate: true });
    toast("Sesión regenerada");
  });
}

// hitos: subida de subnivel de fluidez y rachas
export function milestones() {
  for (const m of pendingMilestones(streakInfo().days)) {
    if (m.kind === "level") celebrate({ emoji: "🌟", title: `¡Nuevo hito! Fluidez ${m.label}`, msg: "Tu inglés ha subido un escalón con lo que has demostrado practicando. ¡Se nota!" });
    if (m.kind === "streak") celebrate({ emoji: "🔥", title: `¡${m.days} días seguidos!`, msg: m.days >= 30 ? "Esto ya es un hábito de verdad. Así se llega a la fluidez." : "La constancia es lo que más rápido te hace avanzar. ¡Sigue!" });
  }
}

// ctx para abrir un módulo como paso de la sesión
export function stepContext(stepId, navigate) {
  const s = todaySession();
  const index = s.steps.findIndex((x) => x.id === stepId);
  if (index < 0) return null;
  const step = s.steps[index];
  if (step.closed && !step.done) return null;
  const live = liveSteps(s);
  return {
    step, index: live.indexOf(step), total: live.length, params: step.params || {},
    onDone(result = {}) {
      completeStep(step.id, result);
      if (!openSteps(todaySession())[0]) finishTimer();
      navigate(`#/today/${step.id}/nota`);
    },
  };
}
