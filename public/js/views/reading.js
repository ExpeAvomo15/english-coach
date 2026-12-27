// Lectura profesional: textos reales del trabajo (correos de directivos, memos, posts técnicos, prensa económica)
// calibrados para entender un 70–80 %. Longitud según el tiempo de la sesión. Lectura con objetivo:
// preguntas de detalle, idea principal, inferencia y vocabulario en contexto, con corrección inmediata.
import { update } from "../store.js";
import { alive, esc, ai, aiOn, spinner, sessionBar, bindSessionBar, today, shuffle, noAINotice, sayBtn, bindSayButtons } from "../ui.js";
import { learn, addCustomCard, latestTest } from "../learn/model.js";
import { track, addEvidence } from "../learn/progress.js";
import { pickTargets } from "../learn/expressions.js";
import { ITEMS } from "../items.js";
import { levelLabel, clamp, REGISTER_ES } from "../levels.js";
import { cheer } from "../fun.js";

const TYPE_ES = { detail: "Detalle", gist: "Idea principal", inference: "Inferencia", vocabulary: "Vocabulario en contexto" };

function state() {
  const L = learn();
  if (!L.read) update((s) => { s.learn.read = { level: Math.max(1, (latestTest()?.skills?.reading?.score ?? 2.8) - 0.1), history: [], current: null }; });
  return learn().read;
}

export function render(root, ctx) {
  const R = state();
  const p = ctx?.params || {};
  const level = clamp(R.level, 0.8, 5.3);
  const register = p.register || shuffle(["tecnico", "ejecutivo", "coloquial"])[0];
  const words = p.words || 300;
  let ex = R.current && R.current.date === today() && !R.current.finished && R.current.words === words ? R.current : null;
  let t0 = 0;

  const header = () => `${sessionBar(ctx)}
    <div class="card stack">
      <div class="row between"><h1 class="mt0">Lectura profesional</h1><span class="section-chip">Nivel ${esc(levelLabel(level).text)}</span></div>
      <p class="text-2 mt0">Lee una vez con un objetivo: entender qué se pide y qué se da a entender. Luego responde sin releer todo; vuelve al texto solo para comprobar.</p>
      ${aiOn() ? "" : noAINotice("se usan textos cortos del banco local.")}
    </div>`;

  async function generate() {
    const ok = alive();
    root.innerHTML = header() + `<div class="card">${spinner("Preparando tu texto… (~15 s)")}</div>`;
    bindSessionBar(root, ctx);
    try {
      let data;
      if (aiOn()) {
        const focus = pickTargets(3, { register }).map((t) => t.en);
        data = await ai("reading_generate", { register, level, words, questions: p.questions || 4, focus, avoid: R.history.slice(-10).map((h) => h.title) });
        data.questions = data.questions.filter((q) => q.options?.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length);
        if (!data.questions.length || !data.passage) throw new Error("El texto generado no tenía preguntas válidas");
      } else {
        const pool = shuffle(ITEMS.reading.filter((i) => Math.abs(i.level - level) <= 1)).slice(0, Math.max(1, Math.min(3, Math.round(words / 120))));
        data = { title: "Textos del banco local", genre: "", context_es: "Textos breves con una pregunta cada uno.", passage: pool.map((i) => i.passage).join("\n\n— — —\n\n"), questions: pool.map((i) => ({ q: i.question, type: "detail", options: i.options, answer: i.answer, explain_es: i.explain })), key_vocab: [] };
      }
      ex = { date: today(), level, words, data, answers: {}, finished: false };
      update((s) => { s.learn.read.current = ex; });
      if (ok()) draw();
    } catch (e) {
      if (!ok()) return;
      root.innerHTML = header() + `<div class="card notice bad">No se pudo generar el texto: ${esc(e.message)} <button class="btn" id="retry">Reintentar</button></div>`;
      bindSessionBar(root, ctx);
      root.querySelector("#retry").addEventListener("click", generate);
    }
  }

  function draw(show = false) {
    const d = ex.data;
    if (!t0) t0 = Date.now();
    root.innerHTML = header() + `
      <div class="card stack">
        <div class="row between"><h2 class="mt0">${esc(d.title)}</h2><span class="tag">${esc(d.genre || REGISTER_ES[register] || "")}</span></div>
        ${d.context_es ? `<p class="text-2 mt0">${esc(d.context_es)}</p>` : ""}
        <div class="passage en" lang="en" style="white-space:pre-wrap">${esc(d.passage)}</div>
      </div>
      <div class="card stack">
        <h3 class="mt0">Preguntas</h3>
        ${d.questions.map((q, qi) => `<div class="stack" style="gap:6px">
          <p class="en mt0" lang="en"><b>${qi + 1}. ${esc(q.q)}</b> ${q.type ? `<small class="muted">· ${esc(TYPE_ES[q.type] || q.type)}</small>` : ""}</p>
          <div class="choices">${q.options.map((o, oi) => {
            const cls = show ? (oi === q.answer ? "correct" : ex.answers[qi] === oi ? "wrong" : "") : ex.answers[qi] === oi ? "selected" : "";
            return `<button class="choice ${cls}" data-q="${qi}" data-o="${oi}" ${show ? "disabled" : ""}><span class="key">${"ABCD"[oi]}</span><span lang="en">${esc(o)}</span></button>`;
          }).join("")}</div>
          ${show ? `<small class="text-2">${esc(q.explain_es)}</small>` : ""}
        </div>`).join("")}
        ${show ? "" : `<button class="btn primary" id="check" disabled>Corregir</button>`}
        <div id="out"></div>
      </div>`;
    bindSessionBar(root, ctx);
    root.querySelectorAll(".choice:not([disabled])").forEach((b) => b.addEventListener("click", () => {
      ex.answers[+b.dataset.q] = +b.dataset.o;
      root.querySelectorAll(`[data-q="${b.dataset.q}"]`).forEach((x) => x.classList.toggle("selected", x === b));
      root.querySelector("#check").disabled = Object.keys(ex.answers).length < d.questions.length;
    }));
    root.querySelector("#check")?.addEventListener("click", check);
  }

  function check() {
    const d = ex.data;
    const correct = d.questions.filter((q, i) => ex.answers[i] === q.answer).length;
    const acc = correct / d.questions.length;
    const wpm = Math.round((d.passage.split(/\s+/).length / Math.max(0.3, (Date.now() - t0) / 60000)));
    cheer(acc >= 0.6);
    const delta = acc >= 0.9 ? 0.25 : acc > 0.8 ? 0.12 : acc >= 0.7 ? 0 : acc >= 0.5 ? -0.2 : -0.35;
    track("reading_done", { acc, level: ex.level }, 8);
    addEvidence("reading", acc >= 0.7 ? ex.level + (acc > 0.85 ? 0.2 : 0) : ex.level - 0.5, { src: "reading" });
    update((s) => {
      const r = s.learn.read;
      r.level = clamp(r.level + delta, 0.8, 5.3);
      r.history.push({ d: today(), title: d.title, level: ex.level, correct, total: d.questions.length, wpm });
      if (r.history.length > 300) r.history = r.history.slice(-300);
      r.current = { ...ex, finished: true };
    });
    ex.finished = true;
    draw(true);
    const out = root.querySelector("#out");
    out.innerHTML = `<div class="notice ${acc >= 0.7 && acc <= 0.8 ? "good" : acc > 0.8 ? "info" : "warn"} mt1">
        <b>${correct}/${d.questions.length} (${Math.round(acc * 100)} %)</b> · ~${wpm} palabras/min de lectura.
        ${acc > 0.8 ? "Por encima de la zona objetivo: el próximo texto será más exigente." : acc >= 0.7 ? "En la zona objetivo (70–80 %)." : "Por debajo de la zona objetivo: el próximo será algo más asequible."}
      </div>
      ${d.key_vocab?.length ? `<h3 class="mt2">Expresiones del texto</h3><ul class="list-clean">${d.key_vocab.map((v, i) => `<li class="row between"><span><b class="en" lang="en">${esc(v.en)}</b> ${sayBtn(v.en)} — <span class="text-2">${esc(v.es)}</span></span><button class="btn ghost" data-add="${i}">+ Repaso</button></li>`).join("")}</ul>` : ""}
      <div class="row mt2">${ctx ? `<button class="btn primary" id="done">Continuar sesión →</button>` : `<button class="btn primary" id="again">Otro texto</button>`}</div>`;
    bindSayButtons(out);
    out.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const v = d.key_vocab[+b.dataset.add];
      addCustomCard(v.en, `${v.es} (del texto «${d.title}»)`, register);
      b.textContent = "✓ Añadida"; b.disabled = true;
    }));
    out.querySelector("#again")?.addEventListener("click", () => { t0 = 0; generate(); });
    out.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ correct, total: d.questions.length, wpm, title: d.title, items: d.questions.map((q, i) => ({
      ok: ex.answers[i] === q.answer, skill: "reading", key: "read:" + (q.type || "gist"), prompt: q.q, given: q.options[ex.answers[i]] ?? "", expected: q.options[q.answer], note_es: q.explain_es || "",
    })) }));
  }

  if (ex) draw(); else generate();
}
