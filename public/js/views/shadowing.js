// Módulo 2 · Shadowing: escuchar, repetir en voz alta y comparar con el original
import { update } from "../store.js";
import { esc, mountRecorder, rateControl, bindRate, say, sessionBar, bindSessionBar, shuffle, today, toast } from "../ui.js";
import { stopSpeaking } from "../speech.js";
import { align, diffHTML } from "../learn/compare.js";
import { learn, skillLevel } from "../learn/model.js";
import { logErrors } from "../learn/errors.js";
import { track, addEvidence } from "../learn/progress.js";
import { SHADOWING } from "../data/shadowing.js";
import { CHUNKS } from "../data/chunks.js";
import { REGISTER_ES, levelLabel, clamp } from "../levels.js";
import { cheer } from "../fun.js";

function buildQueue({ register, count = 6, source = "fragments", level, items = [] }) {
  // calentamiento de la sesión: ejemplos de días anteriores intercalados con fragmentos nuevos
  if (items?.length && source === "fragments") {
    const fresh = buildQueue({ register, count: Math.max(0, count - items.length), source, level });
    const out = [];
    for (let i = 0; i < Math.max(items.length, fresh.length); i++) { if (fresh[i]) out.push(fresh[i]); if (items[i]) out.push(items[i]); }
    return out.slice(0, Math.max(count, items.length));
  }
  const custom = (() => { try { return JSON.parse(sessionStorage.getItem("shadow-custom") || "null"); } catch { return null; } })();
  if (source === "custom" && custom?.length) return custom.slice(0, 12);
  const target = clamp(Math.round(level), 1, 5);
  if (source === "chunks") {
    const pool = CHUNKS.filter((c) => (!register || c.register === register) && Math.abs(c.level - target) <= 1);
    return shuffle(pool).slice(0, count).map((c) => ({ id: c.id, text: c.example, context: c.es, register: c.register, level: c.level }));
  }
  const pool = SHADOWING.filter((s) => (!register || s.register === register));
  // mezcla: mayoría en tu nivel, alguna por debajo (confianza) y alguna por encima (reto)
  const at = shuffle(pool.filter((s) => s.level === target));
  const below = shuffle(pool.filter((s) => s.level === target - 1));
  const above = shuffle(pool.filter((s) => s.level === target + 1));
  const q = [...below.slice(0, 1), ...at.slice(0, Math.max(1, count - 2)), ...above.slice(0, 1)];
  for (const s of shuffle(pool)) { if (q.length >= count) break; if (!q.includes(s)) q.push(s); }
  return q.slice(0, count);
}

export function render(root, ctx) {
  const L = learn();
  const level = skillLevel("speaking");
  const st = {
    register: ctx?.params?.register || "",
    source: sessionStorage.getItem("shadow-custom") && !ctx ? "custom" : "fragments",
    queue: [], idx: 0, attempts: {}, detail: {}, mode: "after", hideText: false, audioSec: null,
    rate: level < 2.5 ? 0.85 : 1,
  };
  const reload = () => { st.queue = buildQueue({ register: st.register, count: ctx?.params?.count || 6, source: st.source, level, items: ctx?.params?.items || [] }); st.idx = 0; draw(); };

  function draw() {
    const item = st.queue[st.idx];
    const done = Object.keys(st.attempts).length;
    root.innerHTML = `${sessionBar(ctx)}
      <div class="card stack">
        <div class="row between"><h1 class="mt0">Shadowing</h1><small class="muted">Tu nivel oral: ${esc(levelLabel(level).text)}</small></div>
        <p class="text-2 mt0">Escucha, repite en voz alta imitando ritmo y entonación, y compara. Primero «repetir después»; cuando lo domines, «a la vez» con auriculares.</p>
        ${ctx ? "" : `<div class="row">
          <select id="src" style="width:auto"><option value="fragments">Fragmentos</option><option value="chunks">Frases hechas</option>${sessionStorage.getItem("shadow-custom") ? '<option value="custom">Audio de escucha</option>' : ""}<option value="own">Mi propio texto</option></select>
          <select id="reg" style="width:auto"><option value="">Todos los registros</option><option value="coloquial">Coloquial</option><option value="ejecutivo">Ejecutivo</option><option value="tecnico">Técnico</option></select>
        </div>
        <div id="own" class="hidden stack"><textarea id="owntxt" lang="en" style="min-height:90px" placeholder="Pega aquí frases en inglés (una por línea)…"></textarea><button class="btn" id="ownuse">Usar este texto</button></div>`}
      </div>
      ${item ? `
      <div class="card stack">
        <div class="row between"><small class="muted">Frase ${st.idx + 1} de ${st.queue.length} · ${done} practicadas</small><span class="tag">${esc(REGISTER_ES[item.register] || "")}${item.level ? " · " + ["A2", "B1", "B2", "C1", "C2"][item.level - 1] : ""}</span></div>
        ${item.context ? `<small class="muted">📍 ${esc(item.context)}</small>` : ""}
        <p class="prompt-en en ${st.hideText ? "blurred" : ""}" lang="en" id="txt">${esc(item.text)}</p>
        <div class="row between">
          <div class="row" style="gap:8px"><button class="btn primary" id="play">▶ Escuchar</button><label class="row" style="gap:6px"><input type="checkbox" id="hide" ${st.hideText ? "checked" : ""}><small>Ocultar texto</small></label></div>
          ${rateControl("rate", st.rate)}
        </div>
        <div class="row" style="gap:6px">
          <button class="chip ${st.mode === "after" ? "on" : ""}" data-mode="after">Repetir después</button>
          <button class="chip ${st.mode === "sync" ? "on" : ""}" data-mode="sync">A la vez (auriculares)</button>
        </div>
        <div id="rec"></div>
        <div id="res"></div>
        <div class="row between"><button class="btn ghost" id="prev" ${st.idx ? "" : "disabled"}>← Anterior</button><button class="btn" id="next">${st.idx + 1 < st.queue.length ? "Siguiente →" : "Terminar"}</button></div>
      </div>` : `<div class="card"><p>No hay frases con estos filtros.</p></div>`}`;
    bindSessionBar(root, ctx);
    root.querySelector("#src")?.addEventListener("change", (e) => {
      if (e.target.value === "own") { root.querySelector("#own").classList.remove("hidden"); return; }
      st.source = e.target.value; reload();
    });
    if (root.querySelector("#src")) root.querySelector("#src").value = st.source;
    if (root.querySelector("#reg")) { root.querySelector("#reg").value = st.register; root.querySelector("#reg").addEventListener("change", (e) => { st.register = e.target.value; reload(); }); }
    root.querySelector("#ownuse")?.addEventListener("click", () => {
      const lines = root.querySelector("#owntxt").value.split(/\n+/).map((t) => t.trim()).filter((t) => t.split(/\s+/).length >= 3);
      if (!lines.length) return toast("Escribe al menos una frase de 3 palabras");
      st.queue = lines.map((t, i) => ({ id: "own" + i, text: t, context: "Tu texto", register: "" })); st.idx = 0; draw();
    });
    if (!item) return;
    const getRate = bindRate(root, "rate", (v) => { st.rate = v; st.audioSec = null; });
    root.querySelector("#hide").addEventListener("change", (e) => { st.hideText = e.target.checked; root.querySelector("#txt").classList.toggle("blurred", st.hideText); });
    root.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { st.mode = b.dataset.mode; draw(); }));
    const play = async () => {
      const t0 = performance.now();
      try { await say(item.text, getRate()); } catch { /* noop */ }
      st.audioSec = (performance.now() - t0) / 1000;
    };
    root.querySelector("#play").addEventListener("click", play);
    const rec = mountRecorder(root.querySelector("#rec"), {
      label: st.mode === "sync" ? "▶🎙️ Escuchar y repetir a la vez" : "🎙️ Repetir en voz alta",
      maxSeconds: 40,
      onStart: () => { if (st.mode === "sync") { stopSpeaking(); setTimeout(play, 150); } },
      onResult: (r) => { if (st.queue[st.idx] === item) evaluate(item, r); },
    });
    root.querySelector("#next").addEventListener("click", () => {
      stopSpeaking();
      if (st.idx + 1 < st.queue.length) { st.idx++; draw(); }
      else finish();
    });
    root.querySelector("#prev").addEventListener("click", () => { st.idx = Math.max(0, st.idx - 1); draw(); });
    void rec;
  }

  function evaluate(item, r) {
    const a = align(item.text, r.text);
    const words = item.text.split(/\s+/).length;
    const audioSec = st.audioSec || words / 2.6 / st.rate;
    const userSec = Math.max(0.5, r.seconds - (st.mode === "sync" ? 0 : 0.8));
    const ratio = r.typed ? 1 : userSec / audioSec;
    const fluency = r.typed ? null : Math.round(clamp(100 - Math.max(0, ratio - 1.15) * 90 - (r.pauses || 0) * 8, 0, 100));
    const accuracy = Math.round(a.accuracy * 100);
    const score = fluency == null ? accuracy : Math.round(0.6 * accuracy + 0.4 * fluency);
    if (score >= (st.attempts[item.id] ?? -1)) st.detail[item.id] = { text: item.text, said: r.text, score, accuracy, fluency, missed: [...new Set(a.missed.filter(Boolean))].slice(0, 6) };
    st.attempts[item.id] = Math.max(st.attempts[item.id] || 0, score);
    track("shadow_item", { id: item.id, score, accuracy, fluency, typed: !!r.typed });
    // palabras que fallan una y otra vez → posible problema de pronunciación
    const longMissed = [...new Set(a.missed.filter((w) => w && w.length >= 4))];
    const newPron = [];
    update((s) => {
      const sh = s.learn.shadow;
      sh.history.push({ d: today(), id: item.id, accuracy, fluency, rate: st.rate, mode: st.mode });
      if (sh.history.length > 500) sh.history = sh.history.slice(-500);
      sh.missed ||= {};
      if (!r.typed) for (const w of longMissed) { sh.missed[w] = (sh.missed[w] || 0) + 1; if (sh.missed[w] === 2) newPron.push(w); }
    });
    if (newPron.length) logErrors(newPron.map((w) => ({ original: `«${w}» (no reconocida al hablar)`, correction: w, category: "pronunciation", explanation_es: `El reconocimiento no capta «${w}» cuando la dices. Escúchala, sepárala en sílabas y repítela sola y dentro de la frase.` })), "shadowing", item.text);
    cheer(score >= 70);
    const verdict = score >= 85 ? "¡Muy bien!" : score >= 65 ? "Bien, repite una vez más para pulir." : "Escucha otra vez y repite más despacio.";
    root.querySelector("#res").innerHTML = `
      <div class="grid-3 mt1">
        <div class="stat"><b>${accuracy}%</b><small>Precisión</small></div>
        <div class="stat"><b>${fluency == null ? "–" : fluency + "%"}</b><small>Fluidez${fluency == null ? "" : ` · ritmo ${Math.min(200, Math.round((audioSec / userSec) * 100))}%`}</small></div>
        <div class="stat"><b>${score}</b><small>Puntuación</small></div>
      </div>
      <p class="mt1"><b>${verdict}</b></p>
      <p class="en diff" lang="en">${diffHTML(a, esc)}</p>
      <small class="muted">Verde: dicho · rojo tachado: no captado · ámbar: palabra distinta (pasa el ratón) · gris: añadido.${newPron.length ? ` Añadido al registro de errores: ${newPron.map(esc).join(", ")}.` : ""}</small>`;
  }

  function finish() {
    const scores = Object.values(st.attempts);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    if (ctx) {
      // nota y correcciones: una pieza por frase repetida (la mejor de tus repeticiones)
      const items = Object.values(st.detail).map((x) => {
        const pron = x.accuracy < 80;
        return { ok: x.score >= 70, skill: pron ? "pronunciation" : "fluency", key: pron ? "cat:pronunciation" : "skill:fluency", prompt: x.text, given: x.said, expected: x.text,
          note_es: pron ? (x.missed.length ? `No se captaron: ${x.missed.join(", ")}. Escúchalas a 0,8× y repítelas dentro de la frase.` : "Precisión baja: repite más despacio, palabra a palabra.") : `Fluidez ${x.fluency ?? "–"} %: ve más ligado, sin pausas entre palabras.` };
      });
      return ctx.onDone({ practiced: scores.length, avg, items });
    }
    toast(`Sesión de shadowing: ${scores.length} frases · media ${avg}`);
    reload();
  }

  reload();
  void L;
}
