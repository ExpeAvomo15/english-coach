import { loadState, getState, update, exportJSON, importJSON, resetAll, isServerSynced, flushNow } from "./store.js";
import { cloudConfigured, cloudUser, restoreSession, signIn, signUp, signOut, isAllowed } from "./cloud.js";
import { ALLOW_SIGNUP } from "./config.js";
import { runMigrations } from "./learn/migrate.js";
import { planDay, phaseName, PLAN_DAYS } from "./learn/calendar.js";
import * as Weekly from "./views/weekly.js";
import * as Reading from "./views/reading.js";
import * as Reinforce from "./views/reinforce.js";
import * as Report from "./views/report.js";
import { mountTimer, draw as drawTimer } from "./timer.js";
import { extendSession, closeSession, openSteps, liveSteps } from "./learn/session.js";
import { fluency } from "./learn/fluency.js";
import { SECTIONS, newSectionState, nextItem, answerItem, sectionScore, pickOpenTask, itemById } from "./engine.js";
import { SKILLS, LEVELS, levelLabel, levelCode, weightedGlobal, pct, REGISTER_ES, clamp } from "./levels.js";
import { checkAI, getAIStatus, evaluateOpen, analyzeResults, heuristicEvaluate } from "./evaluator.js";
import { support, voicesReady, pickVoices, speakLines, speak, stopSpeaking, createRecognizer, checkMicrophone, browserSupportText } from "./speech.js";
import { generatePlan, refreshPlan } from "./plan.js";
import * as Progress from "./views/progress.js";
import * as Boss from "./views/boss.js";
import * as Recording from "./views/recording.js";
import { dailyMaintenance, track, recalibrate, streakInfo, xpTotals, appLevel, weekMissions, missionProgress, bossStatus } from "./learn/progress.js";
import { runCleanups as runUICleanups, onCleanup as onUICleanup, today as localToday } from "./ui.js";
import { learn, logActivity } from "./learn/model.js";
import { todaySession } from "./learn/session.js";
import * as Today from "./views/today.js";
import * as Practice from "./views/practice.js";
import * as Shadowing from "./views/shadowing.js";
import * as Listening from "./views/listening.js";
import * as Chunks from "./views/chunks.js";
import * as Review from "./views/review.js";
import * as Roleplay from "./views/roleplay.js";
import * as Errors from "./views/errors.js";
import * as Scripts from "./views/scripts.js";

// módulo → (root, ctx, param) ; "drills" se resuelve con la vista de errores
const MODULE_VIEWS = {
  shadowing: (r, c) => Shadowing.render(r, c),
  listening: (r, c) => Listening.render(r, c, "audio"),
  reallisten: (r, c) => Listening.render(r, c, "real"),
  chunks: (r, c, p) => Chunks.render(r, c, p),
  review: (r, c) => Review.render(r, c),
  roleplay: (r, c, p) => (p && !c ? Roleplay.renderPast(r, p) : Roleplay.render(r, c)),
  drills: (r, c) => Errors.render(r, c),
  errors: (r, c) => Errors.render(r, c),
  scripts: (r, c, p) => Scripts.render(r, c, p),
  weekly: (r, c) => Weekly.render(r, c),
  reading: (r, c) => Reading.render(r, c),
  reinforce: (r, c) => (c ? Reinforce.render(r, c) : go("#/today")),
};

// Cabecera fija: «Día X de 180 · Semana Y · Fase Z» y progreso de la sesión de hoy
function renderDayline(route) {
  const el = document.getElementById("dayline");
  if (!el) return;
  const s = getState();
  if (!s.profile || !s.tests.length || (route === "test" && s.inProgress)) { el.classList.add("hidden"); return; }
  try {
    learn();
    const tb = document.querySelector(".topbar");
    if (tb) document.documentElement.style.setProperty("--topbar-h", tb.offsetHeight + "px");
    const ses = todaySession();
    const live = liveSteps(ses);
    const done = live.filter((x) => x.done).length;
    const f = fluency();
    const LV = ["A2", "B1", "B2", "C1", "C2"];
    el.innerHTML = `<div class="container dayline-in">
      ${f ? `<a href="#/progress" class="fluency" title="Tu fluidez real: combina habla (30 %), escucha (20 %), vocabulario, gramática, pronunciación y lectura según tu prueba y lo que demuestras al practicar. Sube cuando hablas y entiendes mejor, no por hacer sesiones.">
        <span class="fl-label">🌱 Fluidez <b>${esc(f.label)}</b>${f.next ? ` <small class="muted">→ ${esc(f.next)}</small>` : ""}</span>
        <span class="fl-track"><span class="fl-fill" style="width:${f.overall}%"></span>${LV.map((l, i) => `<i style="left:${((i + 0.5) / 5) * 100}%" title="${l}"></i>`).join("")}</span>
        <small class="muted fl-pct">${f.pct} %${f.delta7 > 0 ? ` <span class="good-ink">▲${f.delta7}</span>` : ""}</small></a>` : ""}
      <a href="#/today" class="dayline-ses" title="Sesión de hoy"><span>${ses.extra ? (ses.kind === "challenge" ? "Reto" : "Consolidación") : "Hoy"}: ${done}/${live.length}</span><span class="progress mini-progress"><span style="width:${(done / Math.max(1, live.length)) * 100}%"></span></span></a>
    </div>`;
    el.classList.remove("hidden");
  } catch (e) { console.error("cabecera", e); el.classList.add("hidden"); }
}

// minutos de práctica: se registran al salir del módulo y también al cerrar u ocultar la pestaña
let modStart = null;
function flushMinutes() {
  if (modStart == null) return;
  const m = (Date.now() - modStart) / 60000;
  modStart = Date.now();
  if (m > 0.3) logActivity(Math.min(m, 90));
}
window.addEventListener("pagehide", flushMinutes);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushMinutes(); else if (modStart != null) modStart = Date.now(); });

function mountModule(name, ctx, param) {
  const view = MODULE_VIEWS[name];
  if (!view) return go("#/practice");
  learn();
  modStart = Date.now();
  onUICleanup(() => { flushMinutes(); modStart = null; });
  window.scrollTo(0, 0);
  view($app, ctx, param);
}

const $app = document.getElementById("app");
const MINUTES = [15, 30, 45, 60, 75, 90, 105, 120]; // de 15 en 15
let cleanups = [];
const pending = new Map(); // evaluaciones IA en segundo plano

// ---------- utilidades ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (iso) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
const wordCount = (t) => (String(t).trim().match(/[A-Za-z'’-]+/g) || []).length;
const onCleanup = (fn) => cleanups.push(fn);
function toast(msg, ms = 2600) {
  const t = document.getElementById("toast");
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms);
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
const latestTest = () => getState().tests.at(-1) || null;

// ---------- router ----------
function render() {
  cleanups.forEach((fn) => { try { fn(); } catch { /* noop */ } });
  cleanups = [];
  stopSpeaking();
  runUICleanups();
  const s = getState();
  const [route, param] = location.hash.replace(/^#\/?/, "").split("/");
  document.body.classList.toggle("focus-mode", route === "test" && !!s.inProgress);
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.route === (route === "m" ? "practice" : route || "home")));

  renderDayline(route);
  if (!s.profile && route !== "settings") return viewWelcome();
  switch (route) {
    case "": case undefined: return viewHome();
    case "test": return s.inProgress ? viewTest() : viewPreTest();
    case "results": return viewResults(param);
    case "today": {
      if (!param) return Today.render($app);
      if (location.hash.split("/")[3] === "nota") { learn(); window.scrollTo(0, 0); return Report.renderStep($app, param); }
      const ctx = Today.stepContext(param, go);
      if (!ctx) return go("#/today");
      return mountModule(ctx.step.module, ctx);
    }
    case "practice": return Practice.render($app);
    case "progress": learn(); return Progress.render($app);
    case "boss": learn(); return Boss.render($app);
    case "recording": { learn(); modStart = Date.now(); onUICleanup(() => { flushMinutes(); modStart = null; }); return Recording.render($app); }
    case "m": { const [, , mod, sub] = location.hash.split("/"); return mountModule(mod, null, sub ? decodeURIComponent(sub) : undefined); }
    case "plan": return viewPlan();
    case "history": return viewHistory();
    case "settings": return viewSettings();
    default: return viewHome();
  }
}

// ---------- Bienvenida / minutos ----------
function minutesPicker(current) {
  return `<div class="choices minutes" role="radiogroup" aria-label="Minutos al día">
    ${MINUTES.map((m) => `<button class="choice ${current === m ? "selected" : ""}" data-min="${m}" role="radio" aria-checked="${current === m}">
      <span class="big">${m}</span><small>min/día</small></button>`).join("")}
  </div>`;
}

function viewWelcome() {
  let chosen = 60;
  $app.innerHTML = `
    <div class="card accent">
      <h1>Hola 👋 Vamos a medir tu inglés real</h1>
      <p class="text-2">Esta app está pensada para que en 6 meses mantengas conversaciones fluidas en tres registros —coloquial, ejecutivo y técnico senior— y para entrevistas de trabajo. La prioridad es <b>hablar y entender</b>.</p>
    </div>
    <div class="card">
      <h2>¿Cuánto tiempo puedes dedicar al día?</h2>
      <p class="muted">Adaptaré la carga diaria del plan a tu respuesta. Puedes cambiarlo cuando quieras en Ajustes.</p>
      ${minutesPicker(chosen)}
      <p class="muted mt2" id="minhint"></p>
      <button class="btn primary lg block mt2" id="go">Continuar</button>
    </div>`;
  const hint = $app.querySelector("#minhint");
  const hints = {
    15: "Ritmo mínimo: 3 bloques muy cortos. Mejor que nada para no perder la constancia.",
    30: "Ritmo sostenible: 3 bloques cortos al día. Progreso real, algo más lento.",
    45: "Ritmo constante: 4 bloques cortos, con algo más de práctica oral.",
    60: "Ritmo recomendado: 4 bloques, buen equilibrio entre escucha y habla.",
    75: "Ritmo alto: 5 bloques, con margen para una simulación.",
    90: "Ritmo intenso: 5 bloques con simulaciones más largas.",
    105: "Ritmo muy intenso: 6 bloques. Asegúrate de poder sostenerlo.",
    120: "Ritmo de inmersión: 6 bloques. Asegúrate de poder sostenerlo.",
  };
  const sync = () => { $app.querySelectorAll("[data-min]").forEach((b) => { const on = +b.dataset.min === chosen; b.classList.toggle("selected", on); b.setAttribute("aria-checked", on); }); hint.textContent = hints[chosen]; };
  $app.querySelectorAll("[data-min]").forEach((b) => b.addEventListener("click", () => { chosen = +b.dataset.min; sync(); }));
  sync();
  $app.querySelector("#go").addEventListener("click", () => {
    update((s) => { s.profile = { minutesPerDay: chosen, createdAt: new Date().toISOString() }; });
    go("#/test");
  });
}

// ---------- Inicio ----------
function currentPhase(plan) {
  if (!plan) return null;
  const k = getState().learn?.progress?.phase?.key;
  if (k) return plan.phases.find((p) => p.key === k);
  const today = localToday();
  return plan.phases.find((p) => today >= p.from && today < p.to) || (today < plan.phases[0].from ? plan.phases[0] : plan.phases.at(-1));
}

function viewHome() {
  const s = getState();
  const t = latestTest();
  const ai = getAIStatus();
  const resume = s.inProgress ? `<div class="notice warn row between"><span>Tienes una prueba de nivel a medias.</span><a class="btn primary" href="#/test">Continuar prueba</a></div>` : "";

  if (!t) {
    $app.innerHTML = `${resume}
      <div class="card accent stack">
        <h1>Primero, tu prueba de nivel</h1>
        <p class="text-2">20–30 minutos, adaptativa: la dificultad sube si aciertas y baja si fallas. Mide por separado escucha, lectura, vocabulario, gramática, escritura y expresión oral.</p>
        <a class="btn primary lg" href="#/test">${s.inProgress ? "Continuar la prueba" : "Empezar la prueba"}</a>
      </div>
      ${aiNotice(ai)}`;
    return;
  }
  const phase = currentPhase(s.plan);
  const nextRetest = new Date(new Date(t.finishedAt).getTime() + 30 * 86400000).toISOString().slice(0, 10);
  const daysSince = Math.floor((Date.now() - new Date(t.finishedAt).getTime()) / 86400000);
  $app.innerHTML = `${resume}
    <div class="card">
      <div class="row between">
        <div>
          <small class="muted">Tu nivel actual · ${fmtDate(t.finishedAt)}</small>
          <div class="hero-level"><span class="lvl">${levelLabel(t.global).level}</span><span class="sub">${levelLabel(t.global).sub}</span></div>
        </div>
        ${s.plan ? `<div class="center"><small class="muted">Objetivo a 6 meses</small><div style="font-size:1.6rem;font-weight:800">${esc(s.plan.target.label)}</div></div>` : ""}
      </div>
      <div class="mt2">${skillBars(t.skills, true)}</div>
      <div class="row mt2"><a class="btn" href="#/results/${esc(t.id)}">Ver resultado completo</a><a class="btn ghost" href="#/history">Evolución</a></div>
    </div>
    ${sessionCard()}
    ${progressStrip()}
    <div class="card soft row between">
      <div><b>Próxima prueba mensual</b><br><small class="muted">${nextRetest ? fmtDate(nextRetest) : "cuando quieras"} · hace ${daysSince} días de la última</small></div>
      <a class="btn ${daysSince >= 28 ? "primary" : ""}" href="#/test">Repetir prueba</a>
    </div>
    ${aiNotice(ai)}`;
}

function progressStrip() {
  learn();
  const fl = fluency();
  const lv = fl ? { label: fl.label, n: fl.n } : appLevel(), st = streakInfo(), xp = xpTotals(), b = bossStatus();
  const ms = weekMissions();
  const done = ms.filter((m) => m.done || missionProgress(m) >= m.goal).length;
  const recDue = Progress.recordingDue(), testDue = Progress.testDue();
  return `<a class="card strip" href="#/progress">
      <div class="strip-item"><b>${lv ? esc(lv.label) : "–"}</b><small>fluidez ${lv ? lv.n + "/15" : ""}</small></div>
      <div class="strip-item"><b>🔥 ${st.days}</b><small>${"❄️".repeat(st.freezesLeft)} racha</small></div>
      <div class="strip-item"><b>${xp.week}</b><small>XP semana</small></div>
      <div class="strip-item"><b>${done}/${ms.length}</b><small>misiones</small></div>
    </a>
    ${recDue || testDue || (b.recommended && !b.passed) ? `<div class="card soft stack">${testDue ? `<div class="row between"><span>📊 Toca la prueba de nivel mensual</span><a class="btn" href="#/test">Hacerla</a></div>` : ""}${recDue ? `<div class="row between"><span>🎙️ Grabación mensual pendiente</span><a class="btn" href="#/recording">Grabar</a></div>` : ""}${b.recommended && !b.passed ? `<div class="row between"><span>🏰 Tu jefe final te espera</span><a class="btn" href="#/boss">Ver</a></div>` : ""}</div>` : ""}`;
}

function sessionCard() {
  learn();
  const ses = todaySession();
  const done = liveSteps(ses).filter((x) => x.done).length;
  const next = openSteps(ses)[0];
  return `<div class="card accent stack">
      <div class="row between"><h2 class="mt0">Sesión de hoy · ${ses.minutes} min</h2><span class="section-chip">${done}/${liveSteps(ses).length}</span></div>
      <p class="text-2 mt0">${esc(ses.focus)}</p>
      <div class="progress"><div style="width:${(done / Math.max(1, liveSteps(ses).length)) * 100}%"></div></div>
      ${next ? `<a class="btn primary lg" href="#/today">${done ? "Continuar sesión" : "Empezar sesión"} →</a>` : `<div class="notice good">✓ Sesión de hoy completada.</div>`}
    </div>`;
}

function todayFocus() {
  const d = new Date().getDay();
  return ["Fin de semana: opcional y ligero (series, podcast o una conversación real).", "Lunes · foco coloquial: small talk, networking, humor.", "Martes · foco ejecutivo: propuestas, negociación, discrepar con tacto.", "Miércoles · foco técnico senior: arquitectura de agentes, LLMs, MLOps.", "Jueves · foco entrevistas: STAR, behavioral, system design.", "Viernes · mixto y repaso de errores de la semana.", "Fin de semana: opcional y ligero (series, podcast o una conversación real)."][d];
}

function dailyList(blocks) {
  return `<div class="daily">${blocks.map((b) => `<div class="blk"><b>${b.min}′</b><div><b style="color:var(--text)">${esc(b.title)}</b> <span class="tag">${SKILLS[b.skill].short}</span><br><small class="text-2">${esc(b.desc)}</small></div></div>`).join("")}</div>`;
}

function aiNotice(ai) {
  if (ai.ai) return `<div class="notice good">✓ Evaluación con IA activa (${esc(ai.model)}). La escritura y la expresión oral se corrigen con Claude.</div>`;
  return `<div class="notice warn"><b>Evaluación con IA no disponible.</b> ${esc(ai.reason)} Se usará un evaluador local aproximado para escritura y expresión oral (no entiende el contenido ni da correcciones finas).</div>`;
}

// ---------- Barras de habilidad ----------
function skillBars(skills, compact = false, prev = null) {
  const order = ["listening", "speaking", "reading", "vocabulary", "grammar", "writing"];
  return `<div class="skillbars">
    ${order.map((k) => {
      const v = skills[k]; if (!v) return "";
      const d = prev?.[k] ? v.score - prev[k].score : null;
      const delta = d == null ? "" : ` <span class="${d >= 0.05 ? "delta-up" : d <= -0.05 ? "delta-down" : "muted"}" style="font-size:.8rem">${d >= 0 ? "+" : ""}${d.toFixed(1)}</span>`;
      return `<div class="skillbar" title="${esc(SKILLS[k].name)}: ${esc(levelLabel(v.score).text)} (${v.score.toFixed(2)})">
        <span class="name">${SKILLS[k].icon} ${compact ? SKILLS[k].short : SKILLS[k].name}</span>
        <div class="track"><div class="fill" style="width:${pct(v.score)}%"></div><div class="ticks"><span></span><span></span><span></span><span></span><span></span></div></div>
        <span class="val">${esc(levelLabel(v.score).text)}${delta}</span>
      </div>`;
    }).join("")}
    <div class="skillbar" aria-hidden="true"><span class="name"></span><div class="scale-labels">${LEVELS.map((l) => `<span>${l}</span>`).join("")}</div><span></span></div>
  </div>`;
}

// ---------- Antes de la prueba ----------
function viewPreTest() {
  const ai = getAIStatus();
  const isRetest = getState().tests.length > 0;
  $app.innerHTML = `
    <div class="card stack">
      <h1>${isRetest ? "Prueba mensual de nivel" : "Prueba de nivel inicial"}</h1>
      <p class="text-2">Unos 25 minutos en 6 bloques. La dificultad se adapta a tus respuestas, así que es normal que algunas preguntas te resulten difíciles: significa que la prueba está buscando tu techo.</p>
      <ol class="text-2" style="margin:0;padding-left:1.2rem">
        ${SECTIONS.map((s) => `<li>${esc(s.title)} <small class="muted">· ${s.type === "mc" ? s.count + " preguntas" : s.count + " tareas"}</small></li>`).join("")}
      </ol>
      <p class="muted" style="font-size:.9rem">Consejo: no uses traductor ni diccionario. Si no sabes una respuesta, elige la que te suene mejor.</p>
    </div>
    <div class="card stack">
      <h2>Comprobación rápida</h2>
      <div class="row between"><span>🔊 Voz en inglés (síntesis)</span><button class="btn" id="tts">Probar audio</button></div>
      <small class="muted" id="ttsinfo">${support.tts ? "" : "Tu navegador no soporta síntesis de voz: la sección de escucha no funcionará."}</small>
      <div class="row between"><span>🎙️ Micrófono y reconocimiento de voz</span><button class="btn" id="mic">Probar micrófono</button></div>
      <small class="muted" id="micinfo">${support.stt ? "" : "Tu navegador no soporta reconocimiento de voz. En la sección oral podrás escribir lo que dirías (evaluación menos fiable). Usa Chrome, Edge o Safari para la experiencia completa."}</small>
      ${!support.secure ? `<div class="notice bad">Esta página no está en un contexto seguro (HTTPS o localhost): el micrófono estará bloqueado.</div>` : ""}
      ${aiNotice(ai)}
    </div>
    <button class="btn primary lg block" id="start">Empezar la prueba</button>`;

  $app.querySelector("#tts").addEventListener("click", async () => {
    await voicesReady();
    const { A, B } = pickVoices();
    $app.querySelector("#ttsinfo").textContent = A ? `Voces en-US: ${A.name}${B && B !== A ? " y " + B.name : ""}` : "No se encontraron voces en-US en tu sistema; se usará la voz por defecto.";
    speakLines([{ s: "A", t: "Hi! Can you hear me clearly?" }, { s: "B", t: "Yes, loud and clear." }]).catch(() => {});
  });
  $app.querySelector("#mic").addEventListener("click", async () => {
    const info = $app.querySelector("#micinfo");
    const r = await checkMicrophone();
    info.textContent = r.ok ? (support.stt ? "✓ Micrófono disponible y reconocimiento de voz soportado." : "✓ Micrófono disponible, pero este navegador no transcribe voz.") : "✗ " + r.reason;
  });
  $app.querySelector("#start").addEventListener("click", () => {
    update((s) => {
      s.inProgress = { id: "t" + Date.now().toString(36), startedAt: new Date().toISOString(), sectionIdx: 0, stage: "intro", sections: {}, open: { writing: [], speaking: [] }, current: null, plays: 0 };
    });
    render();
  });
}

// ---------- Prueba: estado ----------
function estimate(ip) {
  const vals = [];
  for (const sec of SECTIONS) {
    if (sec.type === "mc" && ip.sections[sec.key]?.answered.length) vals.push(sectionScore(ip.sections[sec.key]));
    if (sec.type === "open") for (const e of ip.open[sec.key]) vals.push((e.eval || e.heur).score);
  }
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 2.6;
}

const OPEN_REGISTERS = {
  writing: ["ejecutivo", ["tecnico", "entrevista", "coloquial"]],
  speaking: ["coloquial", "ejecutivo", ["tecnico", "entrevista"]],
};

function totalSteps() { return SECTIONS.reduce((a, s) => a + s.count, 0); }
function doneSteps(ip) {
  return SECTIONS.reduce((a, s) => a + (s.type === "mc" ? (ip.sections[s.key]?.answered.length || 0) : ip.open[s.key].length), 0);
}

function testHeader(ip, sec) {
  const elapsed = Math.floor((Date.now() - new Date(ip.startedAt).getTime()) / 60000);
  return `<div class="row between" style="margin-bottom:10px">
      <span class="section-chip">${ip.sectionIdx + 1}/${SECTIONS.length} · ${esc(sec.title)}</span>
      <span class="row" style="gap:8px"><small class="muted">${elapsed} min</small><button class="btn ghost" id="quit" style="min-height:32px;padding:4px 10px">Salir</button></span>
    </div>
    <div class="progress" style="margin-bottom:18px"><div style="width:${(doneSteps(ip) / totalSteps()) * 100}%"></div></div>`;
}

function bindQuit() {
  $app.querySelector("#quit")?.addEventListener("click", () => {
    if (confirm("¿Salir de la prueba? Se guarda tu avance y podrás continuar después.")) go("#/");
  });
}

function viewTest() {
  const ip = getState().inProgress;
  const sec = SECTIONS[ip.sectionIdx];
  if (!sec) return finishTest();
  if (ip.stage === "intro") return viewSectionIntro(ip, sec);
  if (sec.type === "mc") return viewMC(ip, sec);
  return sec.key === "writing" ? viewWriting(ip, sec) : viewSpeaking(ip, sec);
}

function viewSectionIntro(ip, sec) {
  $app.innerHTML = `${testHeader(ip, sec)}
    <div class="card stack center" style="padding:32px 20px">
      <div style="font-size:2.4rem">${SKILLS[sec.key].icon}</div>
      <h1>${esc(sec.title)}</h1>
      <p class="text-2">${esc(sec.intro)}</p>
      <button class="btn primary lg" id="go">Empezar sección</button>
    </div>`;
  bindQuit();
  $app.querySelector("#go").addEventListener("click", () => {
    update((s) => {
      const ip = s.inProgress;
      if (sec.type === "mc") {
        ip.sections[sec.key] = newSectionState(sec.key, estimate(ip));
        ip.current = nextItem(ip.sections[sec.key])?.id || null;
        ip.plays = 0;
      } else ip.current = null;
      ip.stage = "item";
    });
    render();
  });
}

function advanceMC(sec) {
  update((s) => {
    const ip = s.inProgress;
    const st = ip.sections[sec.key];
    const nxt = st.answered.length < sec.count ? nextItem(st) : null;
    if (nxt) { ip.current = nxt.id; ip.plays = 0; }
    else { ip.sectionIdx++; ip.stage = "intro"; ip.current = null; }
  });
  render();
}

// ---------- Opción múltiple (vocabulario, gramática, lectura, escucha) ----------
function viewMC(ip, sec) {
  const st = ip.sections[sec.key];
  const item = itemById(sec.key, ip.current);
  if (!item) { update((s) => { s.inProgress.sectionIdx++; s.inProgress.stage = "intro"; }); return render(); }
  let chosen = null;
  const isListen = sec.key === "listening";
  const maxPlays = 2;

  $app.innerHTML = `${testHeader(ip, sec)}
    <div class="card stack">
      <div class="row between"><small class="muted">Pregunta ${st.answered.length + 1} de ${sec.count}</small><span class="tag">${esc(REGISTER_ES[item.register] || "")}</span></div>
      ${sec.key === "reading" ? `<div class="passage en" lang="en">${esc(item.passage)}</div>` : ""}
      ${isListen ? `<div class="row"><button class="btn primary" id="play">▶ Escuchar audio</button><small class="muted" id="plays"></small></div>` : ""}
      <p class="prompt-en en" lang="en">${esc(item.prompt || item.question)}</p>
      <div class="choices" lang="en">
        ${item.options.map((o, i) => `<button class="choice" data-i="${i}"><span class="key">${i + 1}</span><span>${esc(o)}</span></button>`).join("")}
      </div>
      <div class="row between"><span class="kbd-hint">Atajos: teclas 1–4 y Enter</span><button class="btn primary" id="next" disabled>Siguiente</button></div>
    </div>`;
  bindQuit();

  const choose = (i) => {
    chosen = i;
    $app.querySelectorAll(".choice").forEach((b) => b.classList.toggle("selected", +b.dataset.i === i));
    $app.querySelector("#next").disabled = false;
  };
  $app.querySelectorAll(".choice").forEach((b) => b.addEventListener("click", () => choose(+b.dataset.i)));
  const submit = () => {
    if (chosen == null) return;
    update((s) => answerItem(s.inProgress.sections[sec.key], item, chosen));
    advanceMC(sec);
  };
  $app.querySelector("#next").addEventListener("click", submit);
  const onKey = (e) => {
    if (e.target.tagName === "TEXTAREA") return;
    if (/^[1-4]$/.test(e.key) && +e.key <= item.options.length) choose(+e.key - 1);
    if (e.key === "Enter" && chosen != null) { e.preventDefault(); submit(); }
  };
  document.addEventListener("keydown", onKey);
  onCleanup(() => document.removeEventListener("keydown", onKey));

  if (isListen) {
    const playBtn = $app.querySelector("#play");
    const playsEl = $app.querySelector("#plays");
    const rate = [0.88, 0.92, 1.0, 1.05, 1.1][item.level - 1] || 1;
    const refresh = () => {
      const left = maxPlays - getState().inProgress.plays;
      playsEl.textContent = left > 0 ? `Te quedan ${left} reproducción${left > 1 ? "es" : ""}` : "Sin reproducciones restantes";
      playBtn.disabled = left <= 0;
    };
    refresh();
    if (!support.tts) playsEl.textContent = "Tu navegador no soporta síntesis de voz.";
    playBtn.addEventListener("click", async () => {
      update((s) => { s.inProgress.plays++; });
      playBtn.disabled = true; playBtn.textContent = "🔊 Reproduciendo…";
      await voicesReady();
      try { await speakLines(item.lines, { rate }); } catch (e) { toast("Error de audio: " + (e.error || e.message)); }
      playBtn.textContent = "▶ Escuchar de nuevo";
      refresh();
    });
  }
}

// ---------- Escritura ----------
function ensureOpenTask(sec) {
  const ip = getState().inProgress;
  if (ip.current) return itemById(sec.key, ip.current);
  const idx = ip.open[sec.key].length;
  const reg = OPEN_REGISTERS[sec.key][idx];
  const task = pickOpenTask(sec.key, estimate(ip), { register: reg, exclude: ip.open[sec.key].map((e) => e.taskId) });
  update((s) => { s.inProgress.current = task?.id || null; });
  return task;
}

function submitOpen(sec, task, response, meta = {}) {
  const payload = { kind: sec.key, task: task.task || task.prompt, register: task.register, targetLevel: task.level, response, meta };
  const heur = heuristicEvaluate(payload);
  const entry = { taskId: task.id, register: task.register, level: task.level, task: payload.task, response, meta, heur, eval: null };
  update((s) => {
    const ip = s.inProgress;
    ip.open[sec.key].push(entry);
    ip.current = null;
    if (ip.open[sec.key].length >= sec.count) { ip.sectionIdx++; ip.stage = "intro"; }
  });
  const key = sec.key + ":" + task.id;
  const p = evaluateOpen(payload).then((ev) => {
    update((s) => {
      const e = s.inProgress?.open[sec.key].find((x) => x.taskId === task.id);
      if (e) e.eval = ev;
    });
    pending.delete(key);
    return ev;
  });
  pending.set(key, p);
  render();
}

function viewWriting(ip, sec) {
  const task = ensureOpenTask(sec);
  if (!task) { update((s) => { s.inProgress.sectionIdx++; s.inProgress.stage = "intro"; }); return render(); }
  const draftKey = "draft:" + task.id;
  let draft = "";
  try { draft = sessionStorage.getItem(draftKey) || ""; } catch { /* noop */ }
  $app.innerHTML = `${testHeader(ip, sec)}
    <div class="card stack">
      <div class="row between"><small class="muted">Tarea ${ip.open[sec.key].length + 1} de ${sec.count}</small><span class="tag">${esc(REGISTER_ES[task.register] || "")}</span></div>
      <p class="prompt-en en" lang="en">${esc(task.task)}</p>
      <p class="muted" style="font-size:.9rem">💡 ${esc(task.hint_es)} · Extensión: ${task.minWords}–${task.maxWords} palabras.</p>
      <textarea id="txt" lang="en" spellcheck="false" autocapitalize="sentences" placeholder="Write your answer in English…">${esc(draft)}</textarea>
      <div class="row between"><span class="counter" id="cnt"></span><button class="btn primary" id="send">Enviar respuesta</button></div>
      <small class="muted">El corrector ortográfico está desactivado para medir tu nivel real.</small>
    </div>`;
  bindQuit();
  const ta = $app.querySelector("#txt");
  const cnt = $app.querySelector("#cnt");
  const upd = () => {
    const n = wordCount(ta.value);
    cnt.textContent = `${n} palabras`;
    cnt.style.color = n < task.minWords ? "var(--warn)" : n > task.maxWords ? "var(--bad)" : "var(--good)";
    try { sessionStorage.setItem(draftKey, ta.value); } catch { /* noop */ }
  };
  ta.addEventListener("input", upd); upd(); ta.focus();
  $app.querySelector("#send").addEventListener("click", () => {
    const n = wordCount(ta.value);
    if (n < Math.min(20, task.minWords) && !confirm(`Solo has escrito ${n} palabras. Una respuesta tan corta puntuará bajo. ¿Enviar igualmente?`)) return;
    try { sessionStorage.removeItem(draftKey); } catch { /* noop */ }
    submitOpen(sec, task, ta.value.trim());
  });
}

// ---------- Expresión oral ----------
function viewSpeaking(ip, sec) {
  const task = ensureOpenTask(sec);
  if (!task) { update((s) => { s.inProgress.sectionIdx++; s.inProgress.stage = "intro"; }); return render(); }
  const canSTT = support.stt && support.secure;
  $app.innerHTML = `${testHeader(ip, sec)}
    <div class="card stack">
      <div class="row between"><small class="muted">Pregunta ${ip.open[sec.key].length + 1} de ${sec.count}</small><span class="tag">${esc(REGISTER_ES[task.register] || "")}</span></div>
      <p class="prompt-en en" lang="en">${esc(task.prompt)}</p>
      <p class="muted" style="font-size:.9rem">💡 ${esc(task.hint_es)} · Habla unos ${task.seconds} segundos.</p>
      <div class="row"><button class="btn" id="listen">🔊 Escuchar la pregunta</button></div>
      ${canSTT ? `
        <div class="row between">
          <button class="btn primary lg" id="rec">🎙️ Empezar a hablar</button>
          <span class="row" style="gap:8px"><span class="pulse hidden" id="dot"></span><span class="timer" id="tmr">0:00</span><small class="muted">/ ${Math.floor(task.seconds / 60)}:${String(task.seconds % 60).padStart(2, "0")}</small></span>
        </div>
        <div class="transcript en" lang="en" id="tr"><span class="muted">La transcripción aparecerá aquí mientras hablas.</span></div>
        <div class="row between"><button class="btn ghost hidden" id="retry">↺ Repetir</button><button class="btn primary hidden" id="send">Enviar respuesta</button></div>
        <small class="muted">Habla con normalidad. Se tolera alguna pausa; la grabación se detiene sola a los ${task.seconds + 30} s.</small>`
      : `
        <div class="notice warn">Tu navegador no permite transcribir voz${support.secure ? "" : " (la página no está en HTTPS/localhost)"}. Escribe lo que dirías <b>tal como lo dirías hablando</b>, sin revisar. La evaluación será menos fiable y no medirá fluidez.</div>
        <textarea id="txt" lang="en" spellcheck="false" placeholder="Type what you would say…"></textarea>
        <div class="row between"><span class="counter" id="cnt">0 palabras</span><button class="btn primary" id="sendtxt">Enviar</button></div>`}
    </div>`;
  bindQuit();
  $app.querySelector("#listen").addEventListener("click", async () => { await voicesReady(); speak(task.prompt, { rate: 0.98 }).catch(() => {}); });

  if (!canSTT) {
    const ta = $app.querySelector("#txt");
    ta.addEventListener("input", () => { $app.querySelector("#cnt").textContent = wordCount(ta.value) + " palabras"; });
    $app.querySelector("#sendtxt").addEventListener("click", () => {
      submitOpen(sec, task, ta.value.trim(), { typed: true, words: wordCount(ta.value) });
    });
    return;
  }

  const recBtn = $app.querySelector("#rec"), dot = $app.querySelector("#dot"), tmr = $app.querySelector("#tmr");
  const tr = $app.querySelector("#tr"), send = $app.querySelector("#send"), retry = $app.querySelector("#retry");
  let recording = false, result = null, t0 = 0, iv = null;
  const recog = createRecognizer({
    onUpdate: (fin, interim) => { tr.innerHTML = esc(fin) + (interim ? ` <span class="interim">${esc(interim)}</span>` : ""); },
    onError: (err) => { toast(err === "not-allowed" ? "Permiso de micrófono denegado." : err === "network" ? "Error de red: el reconocimiento de voz de Chrome necesita internet." : "Error de reconocimiento: " + err, 4000); stopRec(); },
  });
  const stopRec = () => {
    if (!recording) return;
    recording = false; clearInterval(iv); dot.classList.add("hidden");
    stopSpeaking();
    result = recog.stop();
    // dar un instante a que lleguen los últimos resultados finales
    setTimeout(() => {
      result.text = (recog.text || result.text).trim();
      const words = wordCount(result.text);
      recBtn.classList.add("hidden");
      retry.classList.remove("hidden");
      if (words < 3) { tr.innerHTML = `<span class="muted">No se ha captado tu voz. Revisa el micrófono y pulsa «Repetir».</span>`; return; }
      send.classList.remove("hidden");
    }, 700);
  };
  recBtn.addEventListener("click", () => {
    if (recording) return stopRec();
    stopSpeaking();
    try { recog.start(); } catch (e) { return toast("No se pudo iniciar el micrófono: " + e.message); }
    recording = true; t0 = Date.now(); dot.classList.remove("hidden");
    recBtn.textContent = "⏹ Terminar"; recBtn.classList.remove("primary"); recBtn.classList.add("rec");
    tr.innerHTML = `<span class="muted">Escuchando…</span>`;
    iv = setInterval(() => {
      const sec2 = Math.floor((Date.now() - t0) / 1000);
      tmr.textContent = `${Math.floor(sec2 / 60)}:${String(sec2 % 60).padStart(2, "0")}`;
      tmr.style.color = sec2 > task.seconds ? "var(--warn)" : "";
      if (sec2 >= task.seconds + 30) stopRec();
    }, 250);
  });
  retry.addEventListener("click", () => render());
  send.addEventListener("click", () => {
    const words = wordCount(result.text);
    const seconds = Math.max(1, result.seconds);
    submitOpen(sec, task, result.text, { seconds, words, wpm: Math.round(words / (seconds / 60)), pauses: result.pauses });
  });
  onCleanup(() => { if (recording) { recording = false; clearInterval(iv); try { recog.stop(); } catch { /* noop */ } } });
}

// ---------- Fin de la prueba ----------
let finishing = false;
async function finishTest() {
  document.body.classList.add("focus-mode");
  $app.innerHTML = `<div class="card center stack" style="padding:40px 20px">
      <div class="spinner" style="margin:0 auto"></div>
      <h2>Calculando tu nivel…</h2>
      <p class="muted" id="fstat">Terminando de evaluar tu escritura y expresión oral.</p>
    </div>`;
  if (finishing) return;
  finishing = true;
  try {
    await Promise.allSettled([...pending.values()]);
    const ip = getState().inProgress;
    // evaluar lo que quedase sin evaluación (p. ej. tras recargar la página)
    for (const key of ["writing", "speaking"]) {
      for (const e of ip.open[key]) {
        if (!e.eval) {
          const ev = await evaluateOpen({ kind: key, task: e.task, register: e.register, targetLevel: e.level, response: e.response, meta: e.meta });
          update(() => { e.eval = ev; });
        }
      }
    }
    const skills = {};
    for (const sec of SECTIONS) {
      if (sec.type === "mc") {
        const st = ip.sections[sec.key];
        const score = st ? sectionScore(st) : 2.5;
        skills[sec.key] = { score, label: levelLabel(score).text, correct: st?.answered.filter((a) => a.correct).length || 0, total: st?.answered.length || 0 };
      } else {
        const evs = ip.open[sec.key].map((e) => e.eval || e.heur);
        // la última tarea (más ajustada a tu nivel) pesa algo más
        let num = 0, den = 0;
        evs.forEach((ev, i) => { const w = 1 + i * 0.25; num += ev.score * w; den += w; });
        const score = den ? clamp(num / den, 0.5, 5.5) : 2.5;
        skills[sec.key] = { score, label: levelLabel(score).text, source: evs.every((e) => e.source === "claude") ? "claude" : "heuristic", typed: ip.open[sec.key].some((e) => e.meta?.typed) };
      }
    }
    const global = weightedGlobal(skills);
    const errorsSummary = {};
    for (const sec of SECTIONS.filter((s) => s.type === "mc")) {
      errorsSummary[sec.key] = (ip.sections[sec.key]?.answered || []).filter((a) => !a.correct).map((a) => {
        const it = itemById(sec.key, a.id);
        if (!it) return null; // ítem retirado del banco durante una prueba en curso
        return { level: LEVELS[a.level - 1], register: a.register, q: (it.prompt || it.question).slice(0, 160), chose: it.options[a.chosen], correct: it.options[a.answer] };
      }).filter(Boolean);
    }
    const fstat = $app.querySelector("#fstat");
    if (fstat) fstat.textContent = "Analizando tus puntos fuertes y débiles…";
    const analysis = await analyzeResults({
      global, globalLabel: levelLabel(global).text,
      skills: Object.fromEntries(Object.entries(skills).map(([k, v]) => [k, { score: +v.score.toFixed(2), label: v.label }])),
      mcErrors: errorsSummary,
      open: ["writing", "speaking"].flatMap((k) => ip.open[k].map((e) => ({ kind: k, register: e.register, task: e.task.slice(0, 200), response: e.response.slice(0, 900), cefr: (e.eval || e.heur).cefr, feedback: (e.eval || e.heur).feedback_es, meta: e.meta }))),
    });
    const finishedAt = new Date().toISOString();
    const test = {
      id: ip.id, date: localToday(), startedAt: ip.startedAt, finishedAt,
      durationMin: Math.round((Date.now() - new Date(ip.startedAt).getTime()) / 60000),
      global, globalLabel: levelLabel(global).text, skills,
      strengths: analysis.strengths, weaknesses: analysis.weaknesses, summary_es: analysis.summary_es, analysisSource: analysis.source,
      aiUsed: getAIStatus().ai,
      mc: Object.fromEntries(SECTIONS.filter((s) => s.type === "mc").map((s) => [s.key, ip.sections[s.key]?.answered || []])),
      open: { writing: ip.open.writing, speaking: ip.open.speaking },
    };
    update((s) => {
      s.tests.push(test);
      // primera prueba: plan nuevo; pruebas mensuales: se conserva el calendario y se recalibra
      s.plan = s.plan ? refreshPlan(s.plan, test, s.profile.minutesPerDay) : generatePlan(test, s.profile.minutesPerDay);
      s.inProgress = null;
    });
    pending.clear();
    if (getState().learn) { track("test_done", { global }); recalibrate("test"); }
    go("#/results/" + test.id);
  } catch (e) {
    console.error(e);
    if (!location.hash.startsWith("#/test")) { toast("No se pudieron calcular los resultados: vuelve a la prueba para reintentarlo"); return; }
    $app.innerHTML = `<div class="card notice bad">Error al calcular resultados: ${esc(e.message)}. Tu avance está guardado. <button class="btn" onclick="location.reload()">Reintentar</button></div>`;
  } finally {
    finishing = false;
  }
}

// ---------- Resultados ----------
function viewResults(id) {
  const tests = getState().tests;
  const idx = tests.findIndex((t) => t.id === id);
  const t = tests[idx] || tests.at(-1);
  if (!t) return go("#/");
  const prev = idx > 0 ? tests[idx - 1] : null;
  const g = levelLabel(t.global);
  const gd = prev ? t.global - prev.global : null;

  const reviewMC = Object.entries(t.mc).map(([k, arr]) => {
    const wrong = arr.filter((a) => !a.correct);
    if (!wrong.length) return "";
    return `<details><summary>${SKILLS[k].icon} ${SKILLS[k].name}: ${arr.length - wrong.length}/${arr.length} aciertos · revisar ${wrong.length} fallo${wrong.length > 1 ? "s" : ""}</summary>
      <div class="stack mt1">${wrong.map((a) => {
        const it = itemById(k, a.id); if (!it) return "";
        return `<div class="card soft" style="margin:0">
          <small class="muted">${LEVELS[it.level - 1]} · ${esc(REGISTER_ES[it.register] || "")}</small>
          ${k === "listening" ? `<p class="en" lang="en" style="font-size:.9rem">${it.lines.map((l) => `<b>${l.s}:</b> ${esc(l.t)}`).join("<br>")}</p>` : ""}
          <p class="en" lang="en"><b>${esc(it.prompt || it.question)}</b></p>
          <p class="en" lang="en" style="margin:0">✗ ${esc(it.options[a.chosen])}<br>✓ <b>${esc(it.options[it.answer])}</b></p>
          <p class="text-2 mt1" style="margin-bottom:0;font-size:.92rem">${esc(it.explain)}</p>
        </div>`;
      }).join("")}</div></details>`;
  }).join("");

  const openReview = ["speaking", "writing"].map((k) => (t.open[k] || []).map((e, i) => {
    const ev = e.eval || e.heur;
    return `<details><summary>${SKILLS[k].icon} ${SKILLS[k].name} ${i + 1} · ${esc(REGISTER_ES[e.register] || "")} · <b>${esc(levelLabel(ev.score).text)}</b>${ev.source !== "claude" ? ' <span class="tag">aprox.</span>' : ""}</summary>
      <div class="stack mt1">
        <p class="en" lang="en"><i>${esc(e.task)}</i></p>
        <div class="passage en" lang="en">${esc(e.response) || "<span class='muted'>(vacío)</span>"}</div>
        ${e.meta?.wpm ? `<small class="muted">${e.meta.words} palabras · ${e.meta.seconds} s · ${e.meta.wpm} palabras/min</small>` : ""}
        <p>${esc(ev.feedback_es)}</p>
        ${ev.corrections?.length ? `<div><b>Correcciones</b><ul class="list-clean mt1">${ev.corrections.map((c) => `<li class="en"><span style="text-decoration:line-through;color:var(--bad)">${esc(c.original)}</span> → <b style="color:var(--good)">${esc(c.better)}</b><br><small class="text-2">${esc(c.why_es)}</small></li>`).join("")}</ul></div>` : ""}
        ${ev.better_version ? `<div><b>Versión mejorada</b><div class="passage en mt1" lang="en">${esc(ev.better_version)}</div></div>` : ""}
      </div></details>`;
  }).join("")).join("");

  $app.innerHTML = `
    <div class="card">
      <small class="muted">Resultado · ${fmtDate(t.finishedAt)} · ${t.durationMin} min</small>
      <div class="hero-level mt1"><span class="lvl">${g.level}</span><span class="sub">${g.sub}${gd != null ? ` · <span class="${gd >= 0.05 ? "delta-up" : gd <= -0.05 ? "delta-down" : "muted"}">${gd >= 0 ? "+" : ""}${gd.toFixed(2)} vs. anterior</span>` : ""}</span></div>
      <p class="text-2 mt1">${esc(t.summary_es)}</p>
      <h3 class="mt2">Nivel por habilidad</h3>
      ${skillBars(t.skills, false, prev?.skills)}
      ${!t.aiUsed ? `<div class="notice warn mt2">Escritura y expresión oral evaluadas con el evaluador local aproximado (sin IA). Tómalas como orientativas.</div>` : ""}
      ${t.skills.speaking?.typed ? `<div class="notice warn mt1">La expresión oral se respondió por escrito (sin reconocimiento de voz): no se midió la fluidez.</div>` : ""}
    </div>
    <div class="grid-2">
      <div class="card">
        <h2>💪 Puntos fuertes</h2>
        <ul class="list-clean">${t.strengths.map((s, i) => `<li class="point"><span class="ic good">${i + 1}</span><div><b>${esc(s.title)}</b><br><small class="text-2">${esc(s.detail)}</small></div></li>`).join("")}</ul>
      </div>
      <div class="card">
        <h2>🎯 A mejorar</h2>
        <ul class="list-clean">${t.weaknesses.map((s, i) => `<li class="point"><span class="ic bad">${i + 1}</span><div><b>${esc(s.title)}</b><br><small class="text-2">${esc(s.detail)}</small>${s.action ? `<br><small><b>Acción:</b> ${esc(s.action)}</small>` : ""}</div></li>`).join("")}</ul>
      </div>
    </div>
    <a class="btn primary lg block" href="#/plan">Ver mi plan de 6 meses →</a>
    <h2 class="mt3">Revisión detallada</h2>
    <div class="stack">${openReview}${reviewMC || ""}</div>`;
}

// ---------- Plan ----------
function viewPlan() {
  const s = getState();
  const t = latestTest();
  if (!t || !s.plan) {
    $app.innerHTML = `<div class="card stack"><h1>Tu plan de 6 meses</h1><p class="text-2">El plan se genera a partir de tu prueba de nivel.</p><a class="btn primary" href="#/test">Hacer la prueba</a></div>`;
    return;
  }
  const p = s.plan;
  const now = currentPhase(p);
  $app.innerHTML = `
    <div class="card accent stack">
      <small class="muted">Punto de partida · prueba del ${fmtDate(t.finishedAt)}</small>
      <div class="row" style="gap:16px;align-items:baseline">
        <span style="font-size:2.2rem;font-weight:800;color:var(--accent)">${esc(p.start.label)}</span>
        <span class="muted">→</span>
        <span style="font-size:2.2rem;font-weight:800">${esc(p.target.label)}</span>
        <small class="muted">objetivo en 6 meses</small>
      </div>
      <p>${esc(p.startingPoint.headline)}</p>
      <ul style="margin:0;padding-left:1.2rem" class="text-2">${p.startingPoint.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
    </div>

    ${p.phases.map((ph, i) => `
      <div class="card">
        <div class="phase p${i + 1} stack">
          <div class="row between"><h2 class="mt0">${i + 1}. ${esc(ph.name)}</h2><span class="section-chip">${esc(ph.months)}${ph === now ? " · ahora" : ""}</span></div>
          <small class="muted">${fmtDate(ph.from)} – ${fmtDate(ph.to)}</small>
          <p><b>Objetivo:</b> ${esc(ph.goal)}</p>
          <p class="text-2"><b>Registros:</b> ${esc(ph.register)}</p>
          <div><b>Al terminar la fase podrás:</b><ul style="margin:.3rem 0 0;padding-left:1.2rem" class="text-2">${ph.outcomes.map((o) => `<li>${esc(o)}</li>`).join("")}</ul></div>
          <details ${ph === now ? "open" : ""}><summary>Sesión diaria tipo · ${p.minutesPerDay} min</summary><div class="mt1">${dailyList(ph.daily)}</div></details>
        </div>
      </div>`).join("")}

    <div class="card">
      <h2>Ritmo semanal</h2>
      <div class="scroll-x"><table class="tbl"><tbody>${p.weekly.map((w) => `<tr><td><b>${esc(w.day)}</b></td><td>${esc(w.focus)}</td><td class="text-2">${esc(w.detail)}</td></tr>`).join("")}</tbody></table></div>
    </div>
    <div class="card soft">
      <h3>Pruebas mensuales</h3>
      <p class="text-2">${p.retests.map((d, i) => `Mes ${i + 1}: ${fmtDate(d)}`).join(" · ")}</p>
      <div class="row"><a class="btn" href="#/settings">Cambiar minutos al día (${p.minutesPerDay})</a></div>
    </div>`;
}

// ---------- Evolución ----------
function viewHistory() {
  const tests = getState().tests;
  if (!tests.length) {
    $app.innerHTML = `<div class="card stack"><h1>Evolución</h1><p class="text-2">Aquí verás cómo cambia tu nivel mes a mes. Primero haz la prueba inicial.</p><a class="btn primary" href="#/test">Hacer la prueba</a></div>`;
    return;
  }
  const order = ["listening", "speaking", "reading", "vocabulary", "grammar", "writing"];
  const last = tests.at(-1), first = tests[0];
  const W = 640, H = 200, P = { l: 34, r: 14, t: 12, b: 26 };
  const xs = (i) => P.l + (tests.length === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (tests.length - 1));
  const ys = (v) => P.t + (1 - (v - 0.5) / 5) * (H - P.t - P.b);
  const pts = tests.map((t, i) => [xs(i), ys(t.global)]);
  const chart = `<svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Nivel global por prueba">
    ${LEVELS.map((l, i) => `<line x1="${P.l}" x2="${W - P.r}" y1="${ys(i + 1)}" y2="${ys(i + 1)}" stroke="var(--border)" stroke-width="1"/><text x="4" y="${ys(i + 1) + 4}">${l}</text>`).join("")}
    ${tests.length > 1 ? `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>` : ""}
    ${pts.map(([x, y], i) => `<g><circle cx="${x}" cy="${y}" r="5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/><title>${fmtDate(tests[i].finishedAt)}: ${levelLabel(tests[i].global).text} (${tests[i].global.toFixed(2)})</title>
      <text x="${x}" y="${H - 6}" text-anchor="middle">${new Date(tests[i].finishedAt).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}</text></g>`).join("")}
  </svg>`;
  $app.innerHTML = `
    <div class="card">
      <h1>Evolución</h1>
      <p class="text-2">${tests.length} prueba${tests.length > 1 ? "s" : ""}. ${tests.length > 1 ? `Desde la primera: ${esc(levelLabel(first.global).text)} → ${esc(levelLabel(last.global).text)} (${last.global - first.global >= 0 ? "+" : ""}${(last.global - first.global).toFixed(2)}).` : "Repite la prueba cada mes para comparar."}</p>
      <h3 class="mt2">Nivel global</h3>
      ${chart}
    </div>
    ${tests.length > 1 ? `<div class="card"><h3>Última prueba frente a la anterior</h3>${skillBars(last.skills, false, tests.at(-2).skills)}</div>` : ""}
    <div class="card">
      <h3>Todas las pruebas</h3>
      <div class="scroll-x"><table class="tbl">
        <thead><tr><th>Fecha</th><th class="num">Global</th>${order.map((k) => `<th class="num">${SKILLS[k].short}</th>`).join("")}</tr></thead>
        <tbody>${[...tests].reverse().map((t) => `<tr>
          <td><a href="#/results/${esc(t.id)}">${fmtDate(t.finishedAt)}</a></td>
          <td class="num"><b>${levelCode(t.global)}</b></td>
          ${order.map((k) => `<td class="num">${t.skills[k] ? levelCode(t.skills[k].score) : "–"}</td>`).join("")}
        </tr>`).join("")}</tbody>
      </table></div>
      <small class="muted">Notación: B2− = B2 bajo, B2 = medio, B2+ = alto.</small>
    </div>`;
}

// ---------- Ajustes ----------
function viewSettings() {
  const s = getState();
  const ai = getAIStatus();
  let chosen = s.profile?.minutesPerDay || 60;
  const theme = document.documentElement.dataset.theme || "auto";
  $app.innerHTML = `
    <div class="card stack">
      <h2>Tiempo diario</h2>
      ${minutesPicker(chosen)}
      <button class="btn primary" id="savemin">Guardar y recalcular plan</button>
    </div>
    <div class="card stack">
      <h2>Estado técnico</h2>
      ${aiNotice(ai)}
      <div class="notice info">
        <b>Voz:</b> síntesis ${support.tts ? "✓" : "✗"} · reconocimiento ${support.stt ? "✓" : "✗"} · contexto seguro ${support.secure ? "✓" : "✗"}<br>
        <small>${esc(browserSupportText())}</small>
      </div>
      <div class="notice ${isServerSynced() ? "good" : "warn"}">${!cloudConfigured ? "Supabase no está configurado (falta la clave en js/config.js): el progreso se guarda solo en este navegador." : isServerSynced() ? "✓ Progreso guardado en este navegador y en la nube (Supabase)." : "Hay cambios guardados solo en este navegador (sin conexión con la nube). Se subirán solos al volver la conexión."}</div>
    </div>
    ${cloudUser() ? `<div class="card stack">
      <h2>Cuenta</h2>
      <p class="mt0">Sesión iniciada como <b>${esc(cloudUser().email || "")}</b>.</p>
      <div class="row"><button class="btn" id="logout">Cerrar sesión</button></div>
    </div>` : ""}
    <div class="card stack">
      <h2>Apariencia</h2>
      <select id="theme"><option value="auto">Automático (sistema)</option><option value="light">Claro</option><option value="dark">Oscuro</option></select>
    </div>
    <div class="card stack">
      <h2>Tus datos</h2>
      <p class="text-2 mt0">La copia de seguridad incluye <b>todo</b>: pruebas de nivel, plan y día del plan, XP, racha, insignias, expresiones y sus estados, registro de errores, historial de sesiones y grabaciones (el audio va dentro del archivo).</p>
      <div class="row">
        <button class="btn primary" id="exp">⬇ Exportar copia de seguridad</button>
        <label class="btn">⬆ Importar copia de seguridad<input type="file" id="imp" accept="application/json,.json" class="hidden"></label>
        <button class="btn danger" id="reset">Borrar todo</button>
      </div>
      <small class="muted">«Importar» acepta una copia exportada o el archivo <code>data/progress.json</code> de la versión local, y sube su contenido a la nube. Si lo que tienes ahora es más reciente que el archivo, te avisa antes de sustituir nada. Antes de importar o de actualizar el modelo de datos, la app guarda una copia automática del estado actual en este navegador (y en <code>data/backups/</code> si usas el servidor local).</small>
    </div>`;
  $app.querySelector("#theme").value = theme;
  $app.querySelector("#theme").addEventListener("change", (e) => {
    const v = e.target.value;
    if (v === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;
    try { localStorage.setItem("english-coach:theme", v); } catch { /* noop */ }
  });
  $app.querySelectorAll("[data-min]").forEach((b) => b.addEventListener("click", () => {
    chosen = +b.dataset.min;
    $app.querySelectorAll("[data-min]").forEach((x) => x.classList.toggle("selected", +x.dataset.min === chosen));
  }));
  $app.querySelector("#savemin").addEventListener("click", () => {
    update((st) => {
      st.profile = { ...(st.profile || { createdAt: new Date().toISOString() }), minutesPerDay: chosen };
      const t = st.tests.at(-1);
      if (t) st.plan = refreshPlan(st.plan, t, chosen);
    });
    toast(`Guardado: ${chosen} min/día. Plan recalculado.`);
  });
  $app.querySelector("#exp").addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Preparando copia…";
    try {
      const r = await exportJSON();
      toast(`Copia descargada${r.recordings ? ` (con ${r.recordings} grabación${r.recordings > 1 ? "es" : ""})` : ""}.${r.missing.length ? ` ${r.missing.length} audio(s) no encontrados en el servidor.` : ""}`, 4500);
    } catch (err) { toast("No se pudo exportar: " + err.message, 4500); }
    b.disabled = false; b.textContent = "⬇ Exportar copia de seguridad";
  });
  $app.querySelector("#imp").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!confirm("La copia sustituirá todos tus datos actuales (antes se guarda una copia automática del estado actual). ¿Importar?")) { e.target.value = ""; return; }
    const fmt = (iso) => (iso ? new Date(iso).toLocaleString("es-ES", { dateStyle: "medium", timeStyle: "short" }) : "sin fecha");
    const done = (r) => {
      const where = r.cloud ? "y guardada en la nube" : cloudUser() ? "en este navegador (no se pudo subir a la nube: se subirá al recargar con conexión)" : "en este navegador";
      toast(`Copia restaurada ${where}: ${r.tests} prueba(s) de nivel${r.recordings ? `, ${r.recordings} grabación(es)` : ""}. Recargando…`, 4000);
      setTimeout(() => location.reload(), 1500);
    };
    try { done(await importJSON(f)); }
    catch (err) {
      if (err.code !== "newer_here") { toast("Error: " + err.message, 4500); e.target.value = ""; return; }
      const ok = confirm(`Cuidado: lo que tienes ahora (${fmt(err.current)}) es MÁS RECIENTE que el archivo (${fmt(err.incoming)}).\n\nSi importas, perderás el progreso hecho después de la fecha del archivo (queda una copia automática en este navegador). Si ya importaste este archivo antes, no hace falta repetirlo.\n\n¿Importar de todos modos?`);
      if (!ok) { toast("Importación cancelada: no se ha cambiado nada."); e.target.value = ""; return; }
      try { done(await importJSON(f, { force: true })); } catch (err2) { toast("Error: " + err2.message, 4500); }
    }
    e.target.value = "";
  });
  $app.querySelector("#logout")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    await flushNow(); // que no quede nada sin subir
    await signOut();
    location.reload();
  });
  $app.querySelector("#reset").addEventListener("click", () => {
    if (confirm("¿Borrar todas tus pruebas, el plan y los ajustes? No se puede deshacer (exporta antes una copia si la quieres).")) { resetAll(); go("#/"); }
  });
}

// ---------- inicio de sesión (Supabase) ----------
// mode: "in" (entrar) · "up" (crear cuenta; solo si ALLOW_SIGNUP)
function viewLogin(notice = null, mode = "in", email = "") {
  document.body.classList.add("logged-out");
  if (!ALLOW_SIGNUP) mode = "in";
  const up = mode === "up";
  $app.innerHTML = `
    <div class="card stack" style="max-width:420px;margin:24px auto">
      <h1 class="mt0" id="ltitle">${up ? "Crear tu cuenta" : "Entrar"}</h1>
      <p class="text-2 mt0">${up ? "Solo la primera vez. Después entrarás con este email y contraseña desde cualquier dispositivo." : "English Coach · tu progreso se guarda en la nube."}</p>
      <form id="login" class="stack">
        <label>Email<input type="email" id="em" autocomplete="username" required value="${esc(email)}"></label>
        <label>Contraseña${up ? " (mínimo 6 caracteres)" : ""}<input type="password" id="pw" autocomplete="${up ? "new-password" : "current-password"}" minlength="6" required></label>
        ${up ? `<label>Repite la contraseña<input type="password" id="pw2" autocomplete="new-password" minlength="6" required></label>` : ""}
        <div id="lmsg" class="notice ${notice ? notice.kind : "hidden"}">${notice ? esc(notice.text) : ""}</div>
        <button class="btn primary block" type="submit" id="go">${up ? "Crear cuenta" : "Entrar"}</button>
      </form>
      ${ALLOW_SIGNUP ? `<div class="center" style="border-top:1px solid var(--border);padding-top:12px">
        ${up ? `¿Ya tienes cuenta? <button class="btn ghost" type="button" id="switch">Entrar</button>`
             : `¿Primera vez aquí? <button class="btn" type="button" id="switch">Crear mi cuenta</button>`}
      </div>` : ""}
    </div>`;
  const form = $app.querySelector("#login"), msg = $app.querySelector("#lmsg");
  const show = (kind, text) => { msg.className = "notice " + kind; msg.textContent = text; };
  const busy = (on) => $app.querySelectorAll("button").forEach((b) => (b.disabled = on));
  const val = (id) => $app.querySelector(id)?.value ?? "";
  $app.querySelector("#switch")?.addEventListener("click", () => viewLogin(null, up ? "in" : "up", val("#em").trim()));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const em = val("#em").trim(), pw = val("#pw");
    if (up && pw !== val("#pw2")) return show("bad", "Las dos contraseñas no coinciden.");
    busy(true);
    try {
      if (!up) { await signIn(em, pw); return location.reload(); }
      const r = await signUp(em, pw);
      if (r.user) return location.reload();
      // con confirmación por email: volver a «Entrar» con el email ya puesto y el aviso visible
      viewLogin({ kind: "good", text: "Cuenta creada. Te he enviado un email de confirmación: ábrelo, pulsa el enlace y después entra aquí con tu email y contraseña." }, "in", em);
    } catch (err) { show("bad", err.message); busy(false); }
  });
}

// Una cuenta que no es la permitida (ALLOWED_USER_ID): nunca ve la app
async function viewBlocked() {
  document.body.classList.add("logged-out");
  $app.innerHTML = `
    <div class="card stack center" style="max-width:420px;margin:15vh auto">
      <h1 class="mt0">App no disponible</h1>
      <p class="text-2 mt0">Esta cuenta no tiene acceso.</p>
    </div>`;
  await signOut();
}

// ---------- arranque ----------
(async function init() {
  try { const th = localStorage.getItem("english-coach:theme"); if (th && th !== "auto") document.documentElement.dataset.theme = th; } catch { /* noop */ }
  $app.innerHTML = `<div class="center mt3"><div class="spinner" style="margin:0 auto"></div></div>`;
  let offline = false;
  if (cloudConfigured) {
    const sess = await restoreSession();
    // vuelta del enlace de confirmación del email: supabase-js ya leyó el token; limpiar la URL
    const authError = /error_description=([^&]+)/.exec(location.hash)?.[1];
    if (/access_token=|error_description=/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search + "#/");
    if (!sess.user) return viewLogin(authError ? { kind: "bad", text: decodeURIComponent(authError.replace(/\+/g, " ")) } : null);
    if (!isAllowed(sess.user)) return viewBlocked(); // antes de cargar nada de su progreso
    offline = sess.offline;
  }
  await Promise.all([loadState({ offline }), checkAI()]);
  if (offline) setTimeout(() => toast("Sin conexión: usas la copia guardada en este navegador. Se subirá a la nube al volver la red.", 5000), 600);
  // migración del modelo de datos (una sola vez, con copia previa y sin borrar nada)
  try {
    const m = await runMigrations();
    if (m.ran) setTimeout(() => toast(`Datos actualizados al nuevo modelo de aprendizaje. Tu progreso se conserva (copia previa guardada${m.snapshot.server ? " en data/backups/" : " en este navegador"}).`, 6000), 600);
    else if (m.error) console.warn("migración no aplicada:", m.error);
  } catch (e) { console.error("migración", e); }
  if (getState().profile && getState().tests.length) { try { learn(); dailyMaintenance(); } catch (e) { console.error("mantenimiento", e); } }
  voicesReady();
  if (getState().profile && getState().tests.length) {
    mountTimer({
      visible: () => !/^#\/(test|results)/.test(location.hash),
      leftover: () => openSteps(todaySession()),
      extend: (n) => { const note = extendSession(n); if (location.hash === "#/today") render(); else renderDayline(); return note; },
      close: () => { closeSession(); location.hash === "#/today" ? render() : (location.hash = "#/today"); },
    });
  }
  window.addEventListener("hashchange", () => { render(); drawTimer(); });
  render();
})();
