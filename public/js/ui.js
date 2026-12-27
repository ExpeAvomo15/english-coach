// Utilidades de interfaz compartidas por todas las pantallas
import { support, createRecognizer, speakLines, stopSpeaking, voicesReady } from "./speech.js";
import { getAIStatus } from "./evaluator.js";
import { apiFetch } from "./config.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const wordCount = (t) => (String(t || "").trim().match(/[A-Za-z0-9'’-]+/g) || []).length;
export const fmtDate = (iso) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T12:00:00" : iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
export const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD en hora local
export const uid = (p = "") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ---------- limpieza al cambiar de pantalla ----------
let cleanups = [];
export const onCleanup = (fn) => cleanups.push(fn);
// Cada cambio de pantalla invalida las respuestas asíncronas de la anterior:
// const ok = alive(); await algo; if (!ok()) return;
let viewToken = 0;
export function alive() { const t = viewToken; return () => t === viewToken; }

export function runCleanups() {
  viewToken++;
  cleanups.forEach((fn) => { try { fn(); } catch { /* noop */ } });
  cleanups = [];
  stopSpeaking();
}

export function toast(msg, ms = 2600) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg; t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms);
}

// ---------- IA ----------
export const aiOn = () => !!getAIStatus().ai;
export async function ai(task, body) {
  const r = await apiFetch("/ai/" + task, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.reason || data.error || "Error " + r.status);
  return data;
}
export const spinner = (msg = "") => `<div class="row" style="gap:10px"><div class="spinner"></div><span class="muted">${esc(msg)}</span></div>`;
export const noAINotice = (what) => `<div class="notice warn">Sin IA: ${esc(what)} Arranca el servidor con tu clave en <code>.env</code> para la versión completa.</div>`;

// ---------- audio ----------
export async function say(lines, rate = 1) {
  await voicesReady();
  const L = typeof lines === "string" ? [{ s: "A", t: lines }] : lines;
  return speakLines(L, { rate });
}
// Botón de audio reutilizable: <button data-say="texto">
export function bindSayButtons(root, getRate = () => 1) {
  root.querySelectorAll("[data-say]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    say(b.dataset.say, getRate()).catch(() => toast("No se pudo reproducir el audio"));
  }));
}
export const sayBtn = (text, label = "🔊") => `<button class="btn ghost say" data-say="${esc(text)}" aria-label="Escuchar" title="Escuchar">${label}</button>`;

export function rateControl(id, value = 1) {
  return `<label class="row rate" style="gap:8px"><small class="muted">Velocidad</small>
    <input type="range" id="${id}" min="0.6" max="1.3" step="0.05" value="${value}" style="width:130px">
    <small class="timer" id="${id}-v">${Number(value).toFixed(2)}×</small></label>`;
}
export function bindRate(root, id, onChange) {
  const el = root.querySelector("#" + id), v = root.querySelector("#" + id + "-v");
  el?.addEventListener("input", () => { v.textContent = Number(el.value).toFixed(2) + "×"; onChange?.(Number(el.value)); });
  return () => Number(el?.value || 1);
}

// ---------- grabadora (reconocimiento de voz) ----------
// mountRecorder(el, { maxSeconds, onResult, interruptAfter, minWordsToInterrupt, label, placeholder })
// onResult({ text, seconds, words, wpm, pauses, typed, interrupted })
export function mountRecorder(el, opts = {}) {
  const { maxSeconds = 120, onResult, interruptAfter = 0, minWordsToInterrupt = 35, label = "🎙️ Hablar", onStart } = opts;
  const canSTT = support.stt && support.secure;
  if (!canSTT) {
    el.innerHTML = `<div class="notice warn" style="font-size:.88rem">Tu navegador no transcribe voz${support.secure ? "" : " (hace falta HTTPS o localhost)"}: escribe lo que dirías, sin revisar.</div>
      <textarea class="rec-txt" lang="en" spellcheck="false" placeholder="${esc(opts.placeholder || "Type what you would say…")}" style="min-height:90px"></textarea>
      <div class="row between mt1"><span></span><button class="btn primary rec-send">Enviar</button></div>`;
    const ta = el.querySelector(".rec-txt");
    el.querySelector(".rec-send").addEventListener("click", () => {
      const text = ta.value.trim(); if (!text) return;
      onResult?.({ text, seconds: 0, words: wordCount(text), wpm: 0, pauses: 0, typed: true, interrupted: false });
    });
    return { start() { ta.focus(); }, stop() {}, get recording() { return false; } };
  }
  el.innerHTML = `
    <div class="row between">
      <button class="btn primary lg rec-btn">${esc(label)}</button>
      <span class="row" style="gap:8px"><span class="pulse hidden rec-dot"></span><span class="timer rec-tmr">0:00</span></span>
    </div>
    <div class="transcript en mt1 rec-tr" lang="en"><span class="muted">Pulsa el botón y habla. La transcripción aparece aquí.</span></div>`;
  const btn = el.querySelector(".rec-btn"), dot = el.querySelector(".rec-dot"), tmr = el.querySelector(".rec-tmr"), tr = el.querySelector(".rec-tr");
  let recording = false, t0 = 0, iv = null, finalText = "", disposed = false;
  const recog = createRecognizer({
    onUpdate: (fin, interim) => { finalText = fin; tr.innerHTML = esc(fin) + (interim ? ` <span class="interim">${esc(interim)}</span>` : ""); },
    onError: (err) => {
      toast(err === "not-allowed" ? "Permiso de micrófono denegado." : err === "restart-failed" ? "El micrófono se ha detenido (¿lo está usando otra pestaña?). Vuelve a pulsar «Hablar»." : err === "network" ? "Error de red: el reconocimiento de voz de Chrome necesita internet." : "Error de reconocimiento: " + err, 4000);
      stop();
    },
  });
  function start() {
    if (recording) return;
    stopSpeaking();
    try { recog.start(); } catch (e) { return toast("No se pudo iniciar el micrófono: " + e.message); }
    recording = true; t0 = Date.now(); finalText = "";
    dot.classList.remove("hidden"); btn.textContent = "⏹ Terminar"; btn.classList.remove("primary"); btn.classList.add("rec");
    tr.innerHTML = `<span class="muted">Escuchando…</span>`;
    onStart?.();
    iv = setInterval(() => {
      const s = Math.floor((Date.now() - t0) / 1000);
      tmr.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (s >= maxSeconds) stop();
      else if (interruptAfter && s >= interruptAfter && wordCount(finalText) >= minWordsToInterrupt) stop(true);
    }, 250);
  }
  function stop(interrupted = false) {
    if (!recording) return;
    recording = false; clearInterval(iv); dot.classList.add("hidden");
    const r = recog.stop();
    btn.disabled = true; btn.textContent = "Procesando…";
    setTimeout(() => {
      if (disposed) return; // el usuario ya salió de esta pantalla
      const text = (recog.text || r.text || "").trim();
      btn.disabled = false; btn.textContent = label; btn.classList.add("primary"); btn.classList.remove("rec");
      const seconds = Math.max(1, r.seconds);
      const words = wordCount(text);
      if (words < 1) { tr.innerHTML = `<span class="muted">No se captó tu voz. Revisa el micrófono e inténtalo de nuevo.</span>`; return; }
      onResult?.({ text, seconds, words, wpm: Math.round(words / (seconds / 60)), pauses: r.pauses, typed: false, interrupted });
    }, 650);
  }
  btn.addEventListener("click", () => (recording ? stop() : start()));
  onCleanup(() => { disposed = true; if (recording) { recording = false; clearInterval(iv); try { recog.stop(); } catch { /* noop */ } } });
  return { start, stop, get recording() { return recording; } };
}

// ---------- marco de sesión (cuando un módulo se abre como paso de la sesión diaria) ----------
export function sessionBar(ctx) {
  if (!ctx?.step) return "";
  const BLOCK = { reinforce: "Refuerzo", pending: "Pendiente de ayer", warmup: "Calentamiento", main: "Bloque principal", closing: "Cierre" };
  return `<div class="card soft row between" style="padding:12px 16px">
    <div><small class="muted">Sesión de hoy · paso ${ctx.index + 1}/${ctx.total} · ${BLOCK[ctx.step.block]}</small><br><b>${esc(ctx.step.title)}</b> <small class="muted">· ${ctx.step.minutes} min</small></div>
    <div class="row" style="gap:6px"><a class="btn ghost" href="#/today">Volver</a><button class="btn" id="step-done">Paso hecho ✓</button></div>
  </div>`;
}
export function bindSessionBar(root, ctx) {
  root.querySelector("#step-done")?.addEventListener("click", () => ctx.onDone?.({ manual: true }));
}
