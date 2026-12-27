// Temporizador de la sesión: visible, discreto y con pausa.
// - Arranca al elegir el tiempo del día. Cuenta solo con la pestaña visible (se pausa sola si te vas).
// - Al llegar a 0 se para y pregunta: ¿sigues? (+5/+10/+15 → la sesión se reajusta)
//   o ¿lo dejas? (lo pendiente pasa a la siguiente sesión como refuerzo).
import { getState, update } from "./store.js";
import { today, esc, toast } from "./ui.js";
import { celebrate, phrase, sfx, sfxOn, setSfx } from "./fun.js";

const T = () => getState().learn?.timer?.[today()] || null;
const now = () => Date.now();
export const timerOf = T;

export function elapsedSec(t = T()) {
  if (!t) return 0;
  return Math.min(t.total, t.elapsed + (t.running && t.startedAt ? (now() - t.startedAt) / 1000 : 0));
}
export const remainingSec = (t = T()) => (t ? Math.max(0, t.total - elapsedSec(t)) : 0);

function save(mut) {
  update((s) => {
    const all = (s.learn.timer ||= {});
    const t = all[today()];
    if (t) mut(t);
    for (const k of Object.keys(all)) if (k < today()) delete all[k];
  });
  draw();
}

export function startTimer(minutes, { elapsedMin = 0 } = {}) {
  update((s) => {
    const all = (s.learn.timer ||= {});
    all[today()] = { total: Math.round(minutes * 60), elapsed: Math.round(elapsedMin * 60), running: true, startedAt: now(), ended: false, finished: false };
  });
  draw();
}
export function pause(auto = false) { const t = T(); if (!t?.running) return; save((x) => { x.elapsed = elapsedSec(x); x.running = false; x.startedAt = null; x.autoPaused = auto; }); }
export function resume() { const t = T(); if (!t || t.running || t.ended || t.finished) return; save((x) => { x.running = true; x.startedAt = now(); x.autoPaused = false; }); }
export function addMinutes(n) {
  save((x) => { x.elapsed = elapsedSec(x); x.total += n * 60; x.ended = false; x.running = true; x.startedAt = now(); x.extended = (x.extended || 0) + n; });
}
// la sesión terminó (todo hecho o cerrada): el reloj se queda quieto
export function finishTimer() { const t = T(); if (!t || t.finished) return; save((x) => { x.elapsed = elapsedSec(x); x.running = false; x.startedAt = null; x.finished = true; }); }

// ------------------------------------------------------------------ widget
let el = null, iv = null, hooks = {};
// hooks: { extend(n) → texto, close() , visible() → bool }
export function mountTimer(h) {
  hooks = h;
  if (el) return;
  el = document.createElement("div");
  el.id = "sesstimer";
  el.className = "sess-timer hidden";
  el.innerHTML = `
    <button class="st-btn" data-act="toggle" aria-label="Pausar o reanudar">⏸</button>
    <button class="st-time" data-act="menu" aria-label="Opciones del temporizador"><svg viewBox="0 0 36 36" class="st-ring"><circle cx="18" cy="18" r="15.5" class="st-track"/><circle cx="18" cy="18" r="15.5" class="st-bar"/></svg><span>0:00</span></button>
    <div class="st-menu hidden" role="menu">
      <button data-act="add5">+5 min</button><button data-act="add10">+10 min</button>
      <button data-act="sfx">🔊 Sonidos</button>
      <button data-act="stop" class="danger-ink">Terminar por hoy</button>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener("click", (e) => {
    const a = e.target.closest("[data-act]")?.dataset.act;
    if (!a) return;
    const menu = el.querySelector(".st-menu");
    if (a === "toggle") { const t = T(); t?.running ? pause() : resume(); }
    if (a === "menu") { menu.classList.toggle("hidden"); el.querySelector('[data-act="sfx"]').textContent = sfxOn() ? "🔊 Sonidos: sí" : "🔇 Sonidos: no"; return; }
    if (a === "add5" || a === "add10") { const n = a === "add5" ? 5 : 10; addMinutes(n); const note = hooks.extend?.(n); toast(note || `+${n} min`, 4500); }
    if (a === "sfx") { setSfx(!sfxOn()); el.querySelector('[data-act="sfx"]').textContent = sfxOn() ? "🔊 Sonidos: sí" : "🔇 Sonidos: no"; return; }
    if (a === "stop") { if (confirm("¿Terminar la sesión de hoy? Lo que no hayas hecho pasará a tu próxima sesión.")) { finishTimer(); hooks.close?.(); } }
    menu.classList.add("hidden");
  });
  document.addEventListener("visibilitychange", () => {
    const t = T();
    if (document.visibilityState === "hidden") { if (t?.running) pause(true); }
    else if (t && !t.running && t.autoPaused) resume();
  });
  iv = setInterval(tick, 1000);
  // recarga de la página: si se pausó sola al salir, sigue
  const t = T();
  if (t && !t.running && t.autoPaused && !t.ended && !t.finished) resume();
  draw();
}

function tick() {
  const t = T();
  if (t?.running && remainingSec(t) <= 0 && !t.ended) {
    save((x) => { x.elapsed = x.total; x.running = false; x.startedAt = null; x.ended = true; });
    timeUp();
  }
  draw();
}

const fmt = (s) => { s = Math.ceil(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export function draw() {
  if (!el) return;
  const t = T();
  const show = !!t && !t.finished && (hooks.visible?.() ?? true);
  el.classList.toggle("hidden", !show);
  document.body.classList.toggle("has-timer", show);
  if (!show) return;
  const rem = remainingSec(t);
  el.querySelector(".st-time span").textContent = t.ended ? "0:00" : fmt(rem);
  el.querySelector('[data-act="toggle"]').textContent = t.running ? "⏸" : "▶";
  el.querySelector('[data-act="toggle"]').title = t.running ? "Pausar" : "Reanudar";
  el.classList.toggle("paused", !t.running && !t.ended);
  el.classList.toggle("low", rem <= 60 && !t.ended);
  const frac = t.total ? rem / t.total : 0;
  const C = 2 * Math.PI * 15.5;
  const bar = el.querySelector(".st-bar");
  bar.style.strokeDasharray = C;
  bar.style.strokeDashoffset = C * (1 - frac);
}

// ------------------------------------------------------------------ fin del tiempo
function timeUp() {
  sfx("win");
  const left = hooks.leftover?.() || [];
  const mins = Math.round((T()?.total || 0) / 60);
  if (!left.length) { celebrate({ emoji: "⏱️", title: phrase("timeUp"), msg: `${mins} minutos de inglés de verdad. ¡Así se avanza!` }); return; }
  const back = document.createElement("div");
  back.className = "modal-back";
  back.innerHTML = `<div class="modal card stack" role="dialog" aria-modal="true" aria-labelledby="tu-title">
      <div style="font-size:2.4rem;text-align:center">⏰</div>
      <h2 id="tu-title" class="mt0" style="text-align:center">${esc(phrase("timeUp"))}</h2>
      <p class="text-2 mt0" style="text-align:center">Has completado tus ${mins} min. Te queda: ${left.map((x) => `<b>${esc(x.title)}</b>`).join(", ")} (≈${left.reduce((a, x) => a + (x.minutes || 0), 0)} min).</p>
      <p class="mt0" style="text-align:center"><b>¿Quieres seguir?</b></p>
      <div class="row" style="justify-content:center;gap:8px">${[5, 10, 15].map((n) => `<button class="btn primary" data-more="${n}">+${n} min</button>`).join("")}</div>
      <button class="btn ghost" id="tu-stop">Lo dejo por hoy: guárdalo para la próxima</button>
      <small class="muted" style="text-align:center">Si sigues, reajusto lo que queda a ese tiempo, priorizando lo que más te ayuda.</small>
    </div>`;
  document.body.appendChild(back);
  const close = () => back.remove();
  back.querySelectorAll("[data-more]").forEach((b) => b.addEventListener("click", () => {
    const n = +b.dataset.more;
    close();
    addMinutes(n);
    const note = hooks.extend?.(n);
    toast(note || `+${n} min`, 5000);
  }));
  back.querySelector("#tu-stop").addEventListener("click", () => {
    close();
    finishTimer();
    hooks.close?.();
  });
}
