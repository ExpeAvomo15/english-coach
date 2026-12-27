// Módulo 1 · Escucha dirigida: audio generado y calibrado (70–80 % de comprensión)
// y recomendaciones de contenido real del sector con preguntas de comprensión.
import { update } from "../store.js";
import { alive, esc, ai, aiOn, spinner, say, sessionBar, bindSessionBar, rateControl, bindRate, mountRecorder, today, toast, shuffle, noAINotice } from "../ui.js";
import { stopSpeaking } from "../speech.js";
import { learn } from "../learn/model.js";
import { logErrors } from "../learn/errors.js";
import { errorItem } from "../learn/grading.js";
import { cheer } from "../fun.js";
import { addCustomCard } from "../learn/model.js";
import { ITEMS } from "../items.js";
import { CONTENT } from "../data/content.js";
import { track, addEvidence } from "../learn/progress.js";
import { cefrToScore } from "../levels.js";
import { levelLabel, clamp, REGISTER_ES } from "../levels.js";

const KIND_ES = { talk: "Charla técnica", podcast: "Podcast", earnings: "Presentación de resultados", founder: "Entrevista a fundador", interview: "Entrevista de trabajo", meeting: "Reunión", news: "Noticias" };
const WORDS = (lv) => Math.round(110 + clamp(lv - 1, 0, 4) * 55);
const RATE = (lv) => [0.88, 0.93, 1.0, 1.05, 1.12][clamp(Math.round(lv), 1, 5) - 1];

export function adaptListening(acc) {
  // objetivo: 70–80 % de comprensión. Por encima subimos dificultad, por debajo bajamos.
  const d = acc >= 0.9 ? 0.3 : acc > 0.8 ? 0.15 : acc >= 0.7 ? 0 : acc >= 0.5 ? -0.2 : -0.35;
  update((s) => { s.learn.listen.level = clamp(s.learn.listen.level + d, 0.8, 5.3); });
  return d;
}

export function render(root, ctx, tab) {
  learn();
  const mode = tab || (ctx?.step?.module === "reallisten" ? "real" : "audio");
  if (mode === "real") return renderReal(root, ctx);
  return renderAudio(root, ctx);
}

function tabs(active, ctx) {
  if (ctx) return "";
  return `<div class="tabs"><a href="#/m/listening" class="${active === "audio" ? "on" : ""}">🎧 Audio guiado</a><a href="#/m/reallisten" class="${active === "real" ? "on" : ""}">🌐 Contenido real</a></div>`;
}

// ------------------------------------------------------------------ audio guiado
function renderAudio(root, ctx) {
  const L = learn();
  const boost = ctx?.params?.boost || 0;
  const level = clamp(L.listen.level + boost, 0.8, 5.3);
  const register = ctx?.params?.register || "tecnico";
  const kind = ctx?.params?.kind || "talk";
  let ex = L.listen.current && L.listen.current.date === today() && !L.listen.current.finished ? L.listen.current : null;
  let plays = 0;

  const header = () => `${sessionBar(ctx)}${tabs("audio", ctx)}
    <div class="card stack">
      <div class="row between"><h1 class="mt0">Escucha dirigida</h1><span class="section-chip">Nivel ${esc(levelLabel(level).text)}</span></div>
      <p class="text-2 mt0">Audio calibrado para que entiendas un 70–80 %: suficiente para seguirlo y lo bastante difícil para aprender. La dificultad se ajusta sola con tus resultados.</p>
      ${aiOn() ? "" : noAINotice("se usan audios del banco local (menos variedad y sin adaptación fina).")}
    </div>`;

  async function generate() {
    const ok = alive();
    root.innerHTML = header() + `<div class="card">${spinner("Preparando tu audio de hoy… (~15 s)")}</div>`;
    bindSessionBar(root, ctx);
    try {
      let data;
      if (aiOn()) {
        const k = ctx ? kind : shuffle(["talk", "podcast", "earnings", "founder", "interview", "meeting"])[0];
        data = await ai("listening_generate", { kind: k, register: ctx ? register : shuffle(["tecnico", "ejecutivo", "coloquial"])[0], level, words: Math.round(WORDS(level) * (ctx?.params?.length || 1)), avoid: L.listen.history.slice(-10).map((h) => h.title) });
        data.kind = k;
        data.questions = data.questions.filter((q) => q.options?.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
        if (!data.questions.length || !data.lines?.length) throw new Error("El audio generado no tenía preguntas válidas");
      } else {
        const items = shuffle(ITEMS.listening.filter((i) => Math.abs(i.level - level) <= 0.6)).slice(0, (ctx?.params?.length || 1) < 0.8 ? 2 : 3);
        data = { title: "Audios del banco local", kind: "meeting", context_es: "Tres audios cortos. Cada uno con una pregunta.", lines: items.flatMap((i) => i.lines), questions: items.map((i) => ({ q: i.question, options: i.options, answer: i.answer, explain_es: i.explain })), key_vocab: [] };
      }
      ex = { date: today(), level, data, answers: {}, finished: false };
      update((s) => { s.learn.listen.current = ex; });
      if (ok()) draw(); // si has salido, queda guardado para cuando vuelvas
    } catch (e) {
      if (!ok()) return;
      root.innerHTML = header() + `<div class="card notice bad">No se pudo generar el audio: ${esc(e.message)} <button class="btn" id="retry">Reintentar</button></div>`;
      root.querySelector("#retry").addEventListener("click", generate);
    }
  }

  function draw(showResults = false) {
    const d = ex.data;
    const answered = Object.keys(ex.answers).length;
    root.innerHTML = header() + `
      <div class="card stack">
        <div class="row between"><h2 class="mt0">${esc(d.title)}</h2><span class="tag">${esc(KIND_ES[d.kind] || d.kind)}</span></div>
        <p class="text-2 mt0">${esc(d.context_es)}</p>
        <div class="row between">
          <div class="row" style="gap:8px"><button class="btn primary" id="play">▶ Escuchar</button><small class="muted" id="plays">${showResults ? "" : "Máximo 2 escuchas antes de responder"}</small></div>
          ${rateControl("rate", RATE(ex.level))}
        </div>
        ${showResults ? `<details><summary>📝 Transcripción</summary><div class="passage en mt1" lang="en">${d.lines.map((l) => `<b>${esc(l.s)}:</b> ${esc(l.t)}`).join("<br>")}</div></details>` : ""}
      </div>
      <div class="card stack">
        <h3>Preguntas</h3>
        ${d.questions.map((q, qi) => `<div class="stack" style="gap:6px">
          <p class="en mt0" lang="en"><b>${qi + 1}. ${esc(q.q)}</b></p>
          <div class="choices">${q.options.map((o, oi) => {
            const cls = showResults ? (oi === q.answer ? "correct" : ex.answers[qi] === oi ? "wrong" : "") : ex.answers[qi] === oi ? "selected" : "";
            return `<button class="choice ${cls}" data-q="${qi}" data-o="${oi}" ${showResults ? "disabled" : ""}><span class="key">${"ABCD"[oi]}</span><span lang="en">${esc(o)}</span></button>`;
          }).join("")}</div>
          ${showResults ? `<small class="text-2">${esc(q.explain_es)}</small>` : ""}
        </div>`).join("")}
        ${showResults ? "" : `<button class="btn primary" id="check" ${answered < d.questions.length ? "disabled" : ""}>Corregir</button>`}
        <div id="out"></div>
      </div>`;
    bindSessionBar(root, ctx);
    const getRate = bindRate(root, "rate");
    const playBtn = root.querySelector("#play");
    playBtn.addEventListener("click", async () => {
      if (!showResults && plays >= 2) return;
      plays++;
      if (!showResults) root.querySelector("#plays").textContent = plays >= 2 ? "Sin escuchas restantes hasta corregir" : "Te queda 1 escucha";
      playBtn.disabled = true; playBtn.textContent = "🔊 Reproduciendo…";
      try { await say(d.lines, getRate()); } catch { /* noop */ }
      playBtn.textContent = "▶ Escuchar de nuevo";
      playBtn.disabled = !showResults && plays >= 2;
    });
    root.querySelectorAll(".choice:not([disabled])").forEach((b) => b.addEventListener("click", () => {
      ex.answers[+b.dataset.q] = +b.dataset.o;
      root.querySelectorAll(`[data-q="${b.dataset.q}"]`).forEach((x) => x.classList.toggle("selected", x === b));
      root.querySelector("#check").disabled = Object.keys(ex.answers).length < d.questions.length;
    }));
    root.querySelector("#check")?.addEventListener("click", () => {
      stopSpeaking();
      const correct = d.questions.filter((q, i) => ex.answers[i] === q.answer).length;
      const acc = correct / d.questions.length;
      const delta = adaptListening(acc);
      cheer(acc >= 0.6);
      track("listening_done", { acc, level: ex.level, kind: d.kind });
      addEvidence("listening", acc >= 0.7 ? ex.level + (acc > 0.85 ? 0.2 : 0) : ex.level - 0.5, { src: "audio" });
      update((s) => {
        s.learn.listen.history.push({ d: today(), title: d.title, kind: d.kind, level: ex.level, correct, total: d.questions.length });
        if (s.learn.listen.history.length > 300) s.learn.listen.history = s.learn.listen.history.slice(-300);
        s.learn.listen.current = { ...ex, finished: true };
      });
      ex.finished = true;
      draw(true);
      root.querySelector("#out").innerHTML = resultsHTML(correct, d, acc, delta);
      bindResults(d, correct);
    });
  }

  function resultsHTML(correct, d, acc, delta) {
    return `<div class="notice ${acc >= 0.7 && acc <= 0.8 ? "good" : acc > 0.8 ? "info" : "warn"} mt1">
        <b>${correct}/${d.questions.length} (${Math.round(acc * 100)} %).</b>
        ${acc > 0.8 ? "Por encima de la zona objetivo: el próximo audio será algo más difícil." : acc >= 0.7 ? "Justo en la zona objetivo (70–80 %). Mantenemos la dificultad." : "Por debajo de la zona objetivo: el próximo audio será algo más asequible."}
        ${delta ? `<small class="muted"> (nivel de escucha ${delta > 0 ? "+" : ""}${delta.toFixed(2)})</small>` : ""}
      </div>
      ${d.key_vocab?.length ? `<h3 class="mt2">Expresiones del audio</h3><ul class="list-clean">${d.key_vocab.map((v, i) => `<li class="row between"><span><b class="en" lang="en">${esc(v.en)}</b> — <span class="text-2">${esc(v.es)}</span></span><button class="btn ghost" data-add="${i}">+ Repaso</button></li>`).join("")}</ul>` : ""}
      <div class="row mt2">
        <button class="btn" id="shadow">🗣️ Shadowing con este audio</button>
        ${ctx ? `<button class="btn primary" id="done">Continuar sesión →</button>` : `<button class="btn primary" id="again">Otro audio</button>`}
      </div>`;
  }
  function bindResults(d, correct) {
    root.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const v = d.key_vocab[+b.dataset.add];
      addCustomCard(v.en, `${v.es} (del audio «${d.title}»)`, "tecnico");
      b.textContent = "✓ Añadida"; b.disabled = true;
    }));
    root.querySelector("#shadow").addEventListener("click", () => {
      const lines = d.lines.flatMap((l) => l.t.match(/[^.!?]+[.!?]+/g) || [l.t]).map((t) => t.trim()).filter((t) => t.split(/\s+/).length >= 5).slice(0, 10);
      sessionStorage.setItem("shadow-custom", JSON.stringify(lines.map((t, i) => ({ id: "aud" + i, text: t, context: d.title, register: "" }))));
      location.hash = "#/m/shadowing";
    });
    root.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ correct, total: d.questions.length, title: d.title, items: d.questions.map((q, i) => {
      const ok = ex.answers[i] === q.answer;
      return { ok, skill: "listening", key: "listen:" + (q.type || "gist"), prompt: q.q, given: q.options[ex.answers[i]] ?? "", expected: q.options[q.answer], note_es: q.explain_es || "",
        ...(ok ? {} : { lines: d.lines, options: q.options, answer_index: q.answer }) };
    }) }));
    root.querySelector("#again")?.addEventListener("click", generate);
  }

  if (ex) draw(); else generate();
}

// ------------------------------------------------------------------ contenido real
function renderReal(root, ctx) {
  const L = learn();
  const lv = L.listen.level;
  const reg = ctx?.params?.register;
  const recent = (id) => { const d = L.contentDone[id]?.date; return d && (Date.now() - new Date(d).getTime()) / 86400000 < 30; };
  // ventana de dificultad: ligeramente por encima de tu nivel para ~70–80 % de comprensión
  const recs = CONTENT.filter((c) => c.level >= lv - 0.8 && c.level <= lv + 0.7 && !recent(c.id))
    .sort((a, b) => (Math.abs(a.level - (lv + 0.2)) - (reg && a.register === reg ? 0.4 : 0)) - (Math.abs(b.level - (lv + 0.2)) - (reg && b.register === reg ? 0.4 : 0)));
  const seed = Math.floor(Date.now() / 86400000);
  const top = recs.length > 3 ? [recs[seed % Math.min(3, recs.length)], ...recs.filter((_, i) => i !== seed % Math.min(3, recs.length)).slice(0, 2)] : recs;

  root.innerHTML = `${sessionBar(ctx)}${tabs("real", ctx)}
    <div class="card stack">
      <h1 class="mt0">Contenido real recomendado</h1>
      <p class="text-2 mt0">Selección del día según tu nivel de escucha (${esc(levelLabel(lv).text)}): charlas técnicas, podcasts de IA, presentaciones de resultados y entrevistas a fundadores. Escucha el fragmento indicado, responde y dime cuánto entendiste: así ajusto las siguientes recomendaciones.</p>
    </div>
    ${top.map((c) => `
      <div class="card stack" data-id="${esc(c.id)}">
        <div class="row between"><h3 class="mt0">${esc(c.title)}</h3><span class="tag">${esc(KIND_ES[c.kind] || c.kind)} · ${["A2", "B1", "B2", "C1", "C2"][c.level - 1]}</span></div>
        <small class="muted">${esc(c.source)} · ${esc(REGISTER_ES[c.register])} · velocidad ${esc(c.speed)} · acento ${esc(c.accent)} · ${c.minutes} min</small>
        <p class="mt0">${esc(c.why_es)}</p>
        <p class="mt0"><b>Qué escuchar:</b> ${esc(c.segment_es)}</p>
        <div><b>Preguntas para escuchar con un objetivo:</b><ol class="en mt1" lang="en" style="padding-left:1.2rem;margin-bottom:0">${c.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ol></div>
        <div class="row"><a class="btn primary" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Abrir ↗</a><button class="btn" data-done="${esc(c.id)}">Ya lo he escuchado</button></div>
        <div class="report"></div>
      </div>`).join("") || `<div class="card"><p>Has visto todas las recomendaciones de tu nivel este mes. ¡Bien! Vuelve a mirar en unos días.</p></div>`}`;
  bindSessionBar(root, ctx);

  root.querySelectorAll("[data-done]").forEach((b) => b.addEventListener("click", () => {
    const c = CONTENT.find((x) => x.id === b.dataset.done);
    const box = b.closest(".card").querySelector(".report");
    b.disabled = true;
    box.innerHTML = `<div class="stack mt1">
        <label><b>¿Cuánto entendiste?</b> <span class="timer" id="cv">75 %</span><input type="range" id="comp" min="30" max="100" step="5" value="75" style="width:100%"></label>
        <p class="mt0"><b>Responde a las preguntas en inglés</b> (hablando o escribiendo, breve):</p>
        <div class="rec"></div><div class="fb"></div>
      </div>`;
    const comp = box.querySelector("#comp");
    comp.addEventListener("input", () => { box.querySelector("#cv").textContent = comp.value + " %"; });
    mountRecorder(box.querySelector(".rec"), {
      maxSeconds: 180, label: "🎙️ Responder", placeholder: "1) … 2) … 3) …",
      onResult: async (r) => {
        if (box.dataset.sent) return;
        box.dataset.sent = "1";
        box.querySelector(".rec").classList.add("hidden");
        const ok = alive();
        const pct = +comp.value;
        track("real_content", { comp: pct, id: c.id });
        addEvidence("listening", pct >= 70 ? c.level : c.level - 0.5, { src: "real" });
        const delta = pct > 85 ? 0.12 : pct < 65 ? -0.15 : 0;
        update((s) => {
          s.learn.contentDone[c.id] = { date: today(), comprehension: pct };
          s.learn.listen.level = clamp(s.learn.listen.level + delta, 0.8, 5.3);
        });
        const fb = box.querySelector(".fb");
        let errs = [];
        if (aiOn()) {
          fb.innerHTML = spinner("Revisando tu respuesta…");
          try {
            const out = await ai("answer_feedback", { context: `El alumno ha escuchado «${c.title}» (${c.source}, ${KIND_ES[c.kind]}). No conoces el contenido exacto: valora sobre todo cómo se expresa y si responde a lo que se pregunta de forma plausible.`, question: c.questions.join(" / "), answer: r.text, level: lv, meta: r.typed ? null : { seconds: r.seconds, wpm: r.wpm } });
            logErrors(out.errors, "escucha-real", c.title);
            errs = out.errors || [];
            if (!ok()) return;
            if (!r.typed) addEvidence("speaking", cefrToScore(out.cefr), { src: "real-answer" });
            fb.innerHTML = feedbackHTML(out);
          } catch (e) { fb.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; }
        } else fb.innerHTML = `<div class="notice info">Guardado. Sin IA no puedo corregir tu respuesta, pero el nivel se ajusta con tu valoración.</div>`;
        fb.insertAdjacentHTML("beforeend", `<div class="notice ${delta > 0 ? "info" : delta < 0 ? "warn" : "good"} mt1">${delta > 0 ? "Entendiste mucho: subo la dificultad de las próximas recomendaciones." : delta < 0 ? "Te costó: las próximas serán algo más asequibles." : "Zona ideal de comprensión."}</div>${ctx ? `<button class="btn primary mt1" id="cont">Continuar sesión →</button>` : ""}`);
        fb.querySelector("#cont")?.addEventListener("click", () => ctx.onDone({ content: c.id, comprehension: pct, items: errs.map(errorItem) }));
      },
    });
  }));
}

export function feedbackHTML(out) {
  return `<div class="stack mt1">
    <div class="row" style="gap:8px"><span class="section-chip">${esc(out.cefr)}</span><b>${Math.round(out.score * 10) / 10}/10</b></div>
    <p class="mt0">${esc(out.feedback_es)}</p>
    ${out.errors?.length ? `<ul class="list-clean">${out.errors.map((e) => `<li class="en"><span class="strike">${esc(e.original)}</span> → <b class="good-ink">${esc(e.correction)}</b><br><small class="text-2">${esc(e.explanation_es)}</small></li>`).join("")}</ul><small class="muted">Errores guardados en tu registro.</small>` : ""}
    ${out.better_answer ? `<div><b>Versión más natural</b><div class="passage en mt1" lang="en">${esc(out.better_answer)}</div></div>` : ""}
  </div>`;
}
