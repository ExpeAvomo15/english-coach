// Grabación mensual: la misma tarea hablada cada mes, con el audio guardado para
// escucharlo y comparar la evolución (fluidez, vocabulario, nota de la IA).
import { update } from "../store.js";
import { esc, spinner, fmtDate, today, uid, toast, wordCount, say, onCleanup, alive } from "../ui.js";
import { support, createRecognizer, stopSpeaking } from "../speech.js";
import { evaluateOpen } from "../evaluator.js";
import { learn } from "../learn/model.js";
import { progress, track, addEvidence } from "../learn/progress.js";
import { levelLabel } from "../levels.js";
import { apiFetch, apiUrl, hasBackend } from "../config.js";

export const MONTHLY_TASK = {
  en: "Imagine you're meeting a new senior colleague at your company. Introduce yourself: what you do, a project you're proud of and why, and one technical or business decision you made that you would defend. Speak for about ninety seconds.",
  es: "La misma tarea todos los meses: preséntate a un nuevo compañero senior. Qué haces, un proyecto del que estés orgulloso y por qué, y una decisión técnica o de negocio que defenderías. Unos 90 segundos.",
  seconds: 90,
};

export function render(root) {
  learn();
  const recs = progress().recordings;
  const month = today().slice(0, 7);
  const thisMonth = recs.find((r) => r.d.slice(0, 7) === month);
  const first = recs[0], last = recs.at(-1), prev = recs.at(-2);
  root.innerHTML = `
    <div class="card stack">
      <h1 class="mt0">🎙️ Grabación mensual</h1>
      <p class="text-2 mt0">${esc(MONTHLY_TASK.es)} Se guarda el audio para que puedas escucharte mes a mes.</p>
      <p class="prompt-en en" lang="en">${esc(MONTHLY_TASK.en)}</p>
      <div class="row"><button class="btn ghost" id="listen">🔊 Escuchar la tarea</button></div>
      ${thisMonth ? `<div class="notice good">Ya tienes la grabación de este mes (${fmtDate(thisMonth.d)}). Puedes repetirla: se sustituirá.</div>` : ""}
      <div id="rec"></div>
    </div>
    ${recs.length >= 2 ? compareHTML(first, prev, last) : ""}
    ${recs.length ? `<h2 class="mt3">Tus grabaciones</h2>${[...recs].reverse().map(recCard).join("")}` : ""}`;
  root.querySelector("#listen").addEventListener("click", () => say(MONTHLY_TASK.en, 1).catch(() => {}));
  recorder(root.querySelector("#rec"), (entry) => { toast("Grabación guardada"); render(root); void entry; });
}

// El audio vive en el backend: sin él (GitHub Pages) no se puede reproducir ni guardar
const audioTag = (r) => (r.audio && hasBackend ? `<audio controls preload="none" src="${esc(apiUrl("/recordings/" + r.id))}" style="width:100%"></audio>` : "");
const fmtScore = (r) => (r.eval ? `${levelLabel(r.eval.score).text}` : "–");
function recCard(r) {
  return `<div class="card stack">
    <div class="row between"><b>${new Date(r.d + "T12:00:00").toLocaleDateString("es-ES", { month: "long", year: "numeric" })}</b><span class="tag">${fmtScore(r)}</span></div>
    ${audioTag(r) || `<small class="muted">${r.audio ? "El audio está guardado en el servidor local; aquí no se puede reproducir." : "Sin audio (el navegador no permitió grabar)."}</small>`}
    <div class="grid-3"><div class="stat"><b>${r.seconds}s</b><small>duración</small></div><div class="stat"><b>${r.wpm || "–"}</b><small>palabras/min</small></div><div class="stat"><b>${r.words}</b><small>palabras</small></div></div>
    <details><summary>Transcripción y comentarios</summary><p class="en mt1" lang="en">${esc(r.transcript)}</p>${r.eval ? `<p>${esc(r.eval.feedback_es)}</p>` : ""}</details>
  </div>`;
}
function compareHTML(first, prev, last) {
  const d = (a, b, f = (x) => x) => { if (a == null || b == null) return "–"; const v = b - a; return `<span class="${v > 0 ? "delta-up" : v < 0 ? "delta-down" : "muted"}">${v > 0 ? "+" : ""}${f(v)}</span>`; };
  const row = (name, get, f) => `<tr><td>${name}</td><td class="num">${get(first) ?? "–"}</td><td class="num">${get(last) ?? "–"}</td><td class="num">${d(get(prev), get(last), f)}</td><td class="num">${d(get(first), get(last), f)}</td></tr>`;
  return `<div class="card stack"><h2 class="mt0">Tu evolución</h2>
    <div class="grid-2"><div><small class="muted">Primera · ${fmtDate(first.d)}</small>${audioTag(first)}</div>
      <div><small class="muted">Última · ${fmtDate(last.d)}</small>${audioTag(last)}</div></div>
    <div class="scroll-x"><table class="tbl"><thead><tr><th></th><th class="num">Primera</th><th class="num">Última</th><th class="num">vs. anterior</th><th class="num">vs. primera</th></tr></thead><tbody>
      ${row("Nivel (IA)", (r) => (r.eval ? Math.round(r.eval.score * 100) / 100 : null), (v) => v.toFixed(2))}
      ${row("Palabras/min", (r) => r.wpm || null, (v) => Math.round(v))}
      ${row("Palabras", (r) => r.words, (v) => Math.round(v))}
      ${row("Pausas largas", (r) => r.pauses ?? null, (v) => Math.round(v))}
      ${row("Riqueza léxica (0–10)", (r) => r.eval?.criteria?.range ?? null, (v) => v.toFixed(1))}
      ${row("Fluidez (0–10)", (r) => r.eval?.criteria?.fluency ?? null, (v) => v.toFixed(1))}
    </tbody></table></div>
    <small class="muted">Consejo: escucha la primera y la última seguidas. Fíjate en el ritmo, las pausas y cuánto tardas en arrancar.</small></div>`;
}

function recorder(el, onSaved) {
  const canSTT = support.stt && support.secure;
  const canRec = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  if (!canSTT && !canRec) { el.innerHTML = `<div class="notice bad">Tu navegador no permite grabar ni transcribir. Usa Chrome, Edge o Safari en HTTPS/localhost.</div>`; return; }
  el.innerHTML = `<div class="row between"><button class="btn primary lg" id="rb">⏺ Empezar a grabar</button><span class="row" style="gap:8px"><span class="pulse hidden" id="dot"></span><span class="timer" id="tm">0:00</span><small class="muted">/ 1:30</small></span></div>
    <div class="transcript en mt1" lang="en" id="tr"><span class="muted">La transcripción aparecerá aquí.</span></div><div id="st"></div>`;
  const rb = el.querySelector("#rb"), dot = el.querySelector("#dot"), tm = el.querySelector("#tm"), tr = el.querySelector("#tr"), st = el.querySelector("#st");
  let mr = null, chunks = [], stream = null, recog = null, t0 = 0, iv = null, on = false;
  const ok = alive();
  // si sales a mitad de grabación, se descarta (sin guardar ni puntuar)
  onCleanup(() => {
    if (!on) return;
    on = false; clearInterval(iv);
    try { recog?.stop(); } catch { /* noop */ }
    try { mr?.stop(); } catch { /* noop */ }
    stream?.getTracks().forEach((t) => t.stop());
  });
  rb.addEventListener("click", async () => {
    if (on) return stop();
    stopSpeaking();
    try {
      if (canRec) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
        mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
        chunks = [];
        mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        mr.start(1000);
      }
    } catch (e) { toast("No se pudo acceder al micrófono: " + e.message); return; }
    if (canSTT) {
      recog = createRecognizer({ onUpdate: (f, i) => { tr.innerHTML = esc(f) + (i ? ` <span class="interim">${esc(i)}</span>` : ""); }, onError: (e) => toast("Transcripción: " + e) });
      try { recog.start(); } catch { recog = null; }
    }
    on = true; t0 = Date.now(); dot.classList.remove("hidden"); rb.textContent = "⏹ Terminar"; rb.classList.add("rec"); rb.classList.remove("primary");
    iv = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); tm.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; if (s >= 180) stop(); }, 250);
  });

  async function stop() {
    if (!on) return;
    on = false; clearInterval(iv); dot.classList.add("hidden"); rb.disabled = true; rb.textContent = "Guardando…";
    const seconds = Math.max(1, Math.round((Date.now() - t0) / 1000));
    const r = recog ? recog.stop() : { text: "", pauses: 0 };
    const blob = await new Promise((res) => { if (!mr) return res(null); mr.onstop = () => res(new Blob(chunks, { type: mr.mimeType || "audio/webm" })); mr.stop(); });
    stream?.getTracks().forEach((t) => t.stop());
    await new Promise((res) => setTimeout(res, 700));
    const text = (recog?.text || r.text || "").trim();
    const words = wordCount(text);
    const id = uid("rec").toLowerCase().replace(/[^a-z0-9-]/g, "");
    st.innerHTML = spinner("Guardando el audio y evaluando…");
    let audio = false;
    if (blob && blob.size > 1000) {
      try {
        const up = await apiFetch("/recordings/" + id, { method: "POST", headers: { "Content-Type": blob.type.split(";")[0] || "audio/webm" }, body: blob });
        audio = up.ok;
      } catch { audio = false; }
    }
    const wpm = text ? Math.round(words / (seconds / 60)) : 0;
    const ev = text ? await evaluateOpen({ kind: "speaking", task: MONTHLY_TASK.en, register: "ejecutivo", targetLevel: 3, response: text, meta: { seconds, words, wpm } }) : null;
    const entry = { id, d: today(), seconds, words, wpm, pauses: r.pauses || 0, transcript: text, audio, eval: ev ? { cefr: ev.cefr, score: ev.score, criteria: ev.criteria, feedback_es: ev.feedback_es, source: ev.source } : null };
    const firstThisMonth = !progress().recordings.some((x) => x.d.slice(0, 7) === entry.d.slice(0, 7));
    update((s) => {
      const list = s.learn.progress.recordings.filter((x) => x.d.slice(0, 7) !== entry.d.slice(0, 7));
      s.learn.progress.recordings = [...list, entry];
    });
    if (firstThisMonth) track("monthly_recording", { wpm, words });
    if (ev && ev.source === "claude") addEvidence("speaking", ev.score, { src: "monthly" });
    if (wpm) addEvidence("fluency", wpm, { src: "monthly" });
    if (ok()) onSaved(entry);
  }
}
