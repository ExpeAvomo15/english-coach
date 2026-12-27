// Práctica unificada de refuerzo (al inicio de la sesión): ataca los puntos flojos del último día
// mezclando audio, dictado, vocabulario, gramática, lectura, pronunciación y una minitarea oral.
// 1) Micro-explicación de cada punto (breve, contrastiva). 2) Ejercicios intercalados de menos a más
// difícil. 3) Lo fallado vuelve al final una vez (re-aprendizaje sucesivo). La nota cuenta el primer intento.
// En los ejercicios de producir/corregir, cada corrección se reevalúa desde cero hasta llegar a 0 errores.
import { esc, ai, aiOn, alive, spinner, say, sessionBar, bindSessionBar, mountRecorder, sayBtn, bindSayButtons, wordCount } from "../ui.js";
import { stopSpeaking } from "../speech.js";
import { align, diffHTML } from "../learn/compare.js";
import { matchExpression, USED } from "../learn/expressions.js";
import { globalLevel } from "../learn/model.js";
import { savedReview, ensureDayReview } from "../learn/daily.js";
import { track } from "../learn/progress.js";
import { skillName } from "../learn/profile.js";
import { SKILL_ES } from "../learn/grading.js";
import { cheer } from "../fun.js";
import { createCorrection } from "../learn/correction.js";

const TYPE_ES = { listen_choose: "🎧 Escucha", dictation: "✍️ Dictado", choose: "🧩 Elige", fix: "🔧 Corrige", produce: "💬 Dilo en inglés", read_choose: "📖 Lectura", shadow: "🗣️ Repite", speak_task: "🎯 Minitarea oral" };

export function render(root, ctx) {
  const from = ctx?.params?.from;
  const ok = alive();
  root.innerHTML = `${sessionBar(ctx)}<div class="card">${spinner("Preparando tu práctica de refuerzo…")}</div>`;
  bindSessionBar(root, ctx);
  const rev = from && savedReview(from);
  const go = (r) => { if (!ok()) return; if (!r?.exercise?.items?.length) return empty(root, ctx); intro(root, ctx, r); };
  if (rev?.exercise?.items?.length && (rev.source === "ai" || !aiOn())) go(rev);
  else if (from) ensureDayReview(from).then(go).catch(() => go(null));
  else go(null);
}

function empty(root, ctx) {
  root.innerHTML = `${sessionBar(ctx)}<div class="card stack center" style="padding:28px"><div style="font-size:2rem">✅</div><h2>Nada que reforzar</h2><p class="text-2">No quedaron puntos flojos del último día. Seguimos.</p><button class="btn primary" id="done">Continuar sesión →</button></div>`;
  bindSessionBar(root, ctx);
  root.querySelector("#done").addEventListener("click", () => ctx.onDone({ skipped: true }));
}

function intro(root, ctx, rev) {
  const pts = rev.weakPoints || [];
  const items = rev.exercise.items;
  const skills = [...new Set(items.map((i) => i.skill))].map((s) => SKILL_ES[s] || skillName(s));
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <h1 class="mt0">🎯 ${esc(rev.exercise.title_es || "Refuerzo de tus puntos flojos")}</h1>
      <p class="text-2 mt0">${items.length} ejercicios mezclados (${esc(skills.join(", "))}). Primero reconoces, luego produces y al final lo usas en una situación real. Lo que falles volverá al final una vez.</p>
    </div>
    ${pts.length ? `<div class="card stack"><h3 class="mt0">Lo que vamos a reforzar</h3>
      ${pts.map((p, i) => `<div class="stack" style="gap:4px"><b>${i + 1}. ${esc(p.title_es)}</b>${p.why_es ? `<small class="text-2">${esc(p.why_es)}</small>` : ""}${p.tip_es ? `<small>💡 ${esc(p.tip_es)}</small>` : ""}</div>`).join("")}
    </div>` : ""}
    <button class="btn primary lg" id="go">Empezar →</button>`;
  bindSessionBar(root, ctx);
  root.querySelector("#go").addEventListener("click", () => run(root, ctx, rev));
}

function run(root, ctx, rev) {
  const pts = rev.weakPoints || [];
  const queue = rev.exercise.items.map((it) => ({ it, retry: false }));
  const first = new Map(); // id → resultado del primer intento
  const total = queue.length;
  let n = 0;

  const next = () => {
    stopSpeaking();
    const q = queue.shift();
    if (!q) return finish();
    n++;
    play(q);
  };

  function play({ it, retry }) {
    const ok = alive();
    let graded = false, plays = 0, said = "";
    const point = pts[it.point];
    root.innerHTML = `${sessionBar(ctx)}
      <div class="card stack">
        <div class="row between"><small class="muted">${retry ? "🔁 Otra vez (falló antes)" : `Ejercicio ${Math.min(n, total)} de ${total}`}</small><span class="tag">${esc(TYPE_ES[it.type] || it.type)}</span></div>
        ${point ? `<small class="muted">Refuerzo: ${esc(point.title_es)}</small>` : ""}
        ${it.instructions_es ? `<p class="mt0"><b>${esc(it.instructions_es)}</b></p>` : ""}
        <div id="body" class="stack"></div>
        <div id="res"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary hidden" id="next">Siguiente →</button></div>
      </div>`;
    bindSessionBar(root, ctx);
    const body = root.querySelector("#body"), res = root.querySelector("#res"), nextBtn = root.querySelector("#next");
    nextBtn.addEventListener("click", next);

    // primer intento: es lo que cuenta para la nota y decide si el ejercicio vuelve al final
    const record = (good) => {
      if (!first.has(it.id)) first.set(it.id, { good, said });
      if (!good && !retry) queue.push({ it, retry: true });
      track("drill", { ok: good, category: "reinforce" });
      cheer(good);
    };
    const grade = (good, extra = "") => {
      if (graded || !ok()) return;
      graded = true;
      record(good);
      res.innerHTML = `<div class="notice ${good ? "good" : "bad"} mt1">${good ? "✓ Correcto." : "✗ No del todo."} ${extra}
        ${it.answer && it.type !== "speak_task" ? `<br><span class="en" lang="en">Respuesta: <b>${esc(it.answer)}</b></span> ${sayBtn(it.answer)}` : ""}
        ${it.explain_es ? `<br><small>${esc(it.explain_es)}</small>` : ""}</div>`;
      bindSayButtons(res);
      body.querySelectorAll("button.choice").forEach((b) => (b.disabled = true));
      nextBtn.classList.remove("hidden");
    };

    const choices = (label) => {
      body.insertAdjacentHTML("beforeend", `${label ? `<p class="en mt0" lang="en"><b>${esc(label)}</b></p>` : ""}<div class="choices">${it.options.map((o, k) => `<button class="choice" data-k="${k}"><span class="key">${"ABCD"[k] || k + 1}</span><span class="en" lang="en">${esc(o)}</span></button>`).join("")}</div>`);
      body.querySelectorAll(".choice").forEach((b) => b.addEventListener("click", () => {
        if (graded) return;
        const k = +b.dataset.k;
        said = it.options[k];
        body.querySelectorAll(".choice").forEach((x) => { if (+x.dataset.k === it.answer_index) x.classList.add("correct"); else if (x === b) x.classList.add("wrong"); });
        grade(k === it.answer_index);
      }));
    };
    const audioBtn = (lines, { limit = 0, slow = false } = {}) => {
      body.insertAdjacentHTML("beforeend", `<div class="row" style="gap:8px"><button class="btn primary" id="play">▶ Escuchar</button>${slow ? `<button class="btn ghost" id="slow">🐢 Más despacio</button>` : ""}<small class="muted" id="plays">${limit ? `Máximo ${limit} escuchas antes de responder` : ""}</small></div>`);
      const run = async (rate) => {
        if (limit && !graded && plays >= limit) return;
        plays++;
        if (limit && !graded) body.querySelector("#plays").textContent = plays >= limit ? "Sin escuchas restantes hasta responder" : `Te quedan ${limit - plays}`;
        try { await say(lines, rate); } catch { /* noop */ }
      };
      body.querySelector("#play").addEventListener("click", () => run(1));
      body.querySelector("#slow")?.addEventListener("click", () => run(0.75));
    };
    // Bucle de corrección: cada envío se reevalúa entero; el ejercicio sigue abierto hasta 0 errores o «Ver respuesta».
    let corr = null, busy = false;
    const close = (resolved) => {
      if (graded || !ok()) return;
      graded = true;
      if (!corr.attempts.length) { said = ""; record(false); }
      else if (resolved && corr.attempts.length > 1) cheer(true);
      const n = corr.attempts.length;
      res.innerHTML = `<div class="notice ${resolved ? "good" : "bad"} mt1 stack" style="gap:6px">
        <div>${resolved ? (n > 1 ? `✓ Resuelto en ${n} intentos.` : "✓ Correcto a la primera.") : "Respuesta:"}</div>
        ${corr.html(esc, { reveal: true })}
        ${it.answer ? `<span class="en" lang="en">Modelo: <b>${esc(it.answer)}</b></span> ${sayBtn(it.answer)}` : ""}
        ${corr.last?.natural_version && corr.last.natural_version !== it.answer ? `<span class="en" lang="en">Tu versión, natural: <b>${esc(corr.last.natural_version)}</b></span>` : ""}
        ${it.explain_es ? `<small>${esc(it.explain_es)}</small>` : ""}</div>`;
      bindSayButtons(res);
      nextBtn.classList.remove("hidden");
    };
    const submit = async (text, meta) => {
      text = (text || "").trim();
      if (graded || busy || !text || !ok()) return;
      busy = true; said = text;
      const isFirst = !corr.attempts.length;
      res.innerHTML = spinner(isFirst ? "Comprobando…" : "Reevaluando tu corrección…");
      let entry;
      try { entry = await corr.submit(text, meta); } catch (e) { busy = false; res.innerHTML = `<div class="notice bad mt1">${esc(e.message)}</div>`; return; }
      busy = false;
      if (!ok()) return;
      if (isFirst) record(entry.resolved);
      if (entry.resolved) return close(true);
      res.innerHTML = `<div class="notice warn mt1 stack" style="gap:6px">
        <div>${isFirst ? "✗ Todavía no." : `Intento ${entry.n}:`} <span class="en" lang="en">${esc(text)}</span></div>
        ${corr.html(esc)}
        <small><b>Corrígelo y vuelve a enviarlo.</b> Se reevalúa la frase entera cada vez.</small>
        <div class="row"><button class="btn ghost" id="reveal">Ver respuesta y seguir</button></div></div>`;
      res.querySelector("#reveal").addEventListener("click", () => close(false));
    };

    switch (it.type) {
      case "choose":
        body.innerHTML = `<p class="prompt-en en" lang="en">${esc(it.sentence)}</p>`;
        choices();
        break;
      case "listen_choose":
        audioBtn(it.audio_lines, { limit: 2 });
        body.insertAdjacentHTML("beforeend", `<details><summary class="muted">Ver transcripción (después de responder)</summary><div class="passage en mt1" lang="en">${it.audio_lines.map((l) => esc(l.t)).join("<br>")}</div></details>`);
        body.querySelector("details").addEventListener("toggle", (e) => { if (!graded) e.target.open = false; });
        choices(it.sentence);
        break;
      case "read_choose":
        body.innerHTML = `<div class="passage en" lang="en" style="white-space:pre-wrap">${esc(it.passage)}</div>`;
        choices(it.sentence);
        break;
      case "dictation": {
        audioBtn([{ s: "A", t: it.answer }], { slow: true });
        corr = createCorrection({ target: it.answer, mode: "exact", pass: (a) => a.similarity >= 0.9 });
        body.insertAdjacentHTML("beforeend", `<textarea id="dict" lang="en" spellcheck="false" autocomplete="off" placeholder="Escribe lo que oyes…" style="min-height:70px"></textarea><div class="row" style="justify-content:flex-end"><button class="btn" id="chk">Comprobar</button></div>`);
        body.querySelector("#chk").addEventListener("click", () => submit(body.querySelector("#dict").value));
        break;
      }
      case "fix":
        body.innerHTML = `<p class="prompt-en en" lang="en">${esc(it.sentence)}</p><div id="rec"></div>`;
        corr = createCorrection({ target: it.answer, intent: `Corregir: ${it.sentence}` });
        mountRecorder(body.querySelector("#rec"), { label: "🎙️ Decirlo corregido", maxSeconds: 40, placeholder: "Escribe la frase corregida…", onResult: (r) => submit(r.text) });
        break;
      case "produce":
        body.innerHTML = `<p class="prompt-es">${esc(it.prompt_es)}</p><div id="rec"></div><button class="btn ghost" id="giveup">No me sale: ver respuesta</button>`;
        corr = createCorrection({ target: it.answer, intent: it.prompt_es });
        mountRecorder(body.querySelector("#rec"), { label: "🎙️ Decirlo", maxSeconds: 40, onResult: (r) => submit(r.text) });
        body.querySelector("#giveup").addEventListener("click", () => close(false));
        break;
      case "shadow":
        body.innerHTML = `<p class="prompt-en en" lang="en">${esc(it.answer)}</p>`;
        audioBtn([{ s: "A", t: it.answer }], { slow: true });
        body.insertAdjacentHTML("beforeend", `<div id="rec"></div>`);
        corr = createCorrection({ target: it.answer, mode: "exact", pass: (a, m) => (m?.typed ? a.similarity >= 0.9 : a.accuracy >= 0.8) });
        mountRecorder(body.querySelector("#rec"), { label: "🎙️ Repetir", maxSeconds: 30, onResult: (r) => submit(r.text, { typed: r.typed }) });
        break;
      case "speak_task":
        body.innerHTML = `<p class="prompt-es">${esc(it.prompt_es)}</p>${it.targets.length ? `<p class="mt0"><small class="muted">Usa con naturalidad:</small> ${it.targets.map((t) => `<span class="tag en" lang="en">${esc(t)}</span>`).join(" ")}</p>` : ""}<div id="rec"></div>`;
        mountRecorder(body.querySelector("#rec"), { label: "🎙️ Hablar (30–60 s)", maxSeconds: 90, onResult: async (r) => {
          if (graded) return;
          said = r.text;
          const used = it.targets.filter((t) => matchExpression(r.text, t) >= USED);
          const usedHTML = it.targets.length ? `<br><small>Expresiones usadas: ${used.length}/${it.targets.length}${used.length < it.targets.length ? ` · te faltó: ${it.targets.filter((t) => !used.includes(t)).map((t) => `<span class="en" lang="en">${esc(t)}</span>`).join(", ")}` : ""}</small>` : "";
          if (aiOn()) {
            res.innerHTML = spinner("Valorando…");
            try {
              const out = await ai("answer_feedback", { context: `Minitarea de refuerzo. Debe usar con naturalidad: ${it.targets.join(" | ") || "(libre)"}. Valora sobre todo si usa correctamente esas formas y suena natural.`, question: it.prompt_es, answer: r.text, level: globalLevel(), meta: r.typed ? null : { seconds: r.seconds, wpm: r.wpm } });
              if (!ok()) return;
              res.innerHTML = "";
              return grade(out.score >= 6 && used.length >= Math.ceil(it.targets.length / 2), `${Math.round(out.score * 10) / 10}/10 · ${esc(out.feedback_es)}${usedHTML}${out.better_answer ? `<div class="passage en mt1" lang="en">${esc(out.better_answer)}</div>` : ""}`);
            } catch { res.innerHTML = ""; }
          }
          grade(wordCount(r.text) >= 25 && used.length >= Math.ceil(it.targets.length / 2), `<span class="en" lang="en">Dijiste: ${esc(r.text)}</span>${usedHTML}${it.answer ? `<div class="passage en mt1" lang="en">Modelo: ${esc(it.answer)}</div>` : ""}`);
        } });
        break;
    }
  }

  function finish() {
    const items = rev.exercise.items.map((it) => {
      const f = first.get(it.id);
      const p = pts[it.point];
      return {
        ok: !!f?.good, skill: it.skill, key: p?.key || "skill:" + it.skill,
        prompt: it.sentence || it.prompt_es || (it.type === "dictation" ? "Dictado" : it.type), given: f?.said || "", expected: it.answer, note_es: it.explain_es,
        ...(it.type === "listen_choose" && !f?.good ? { lines: it.audio_lines, options: it.options, answer_index: it.answer_index } : {}),
      };
    });
    const good = items.filter((i) => i.ok).length;
    root.innerHTML = `${sessionBar(ctx)}<div class="card stack center" style="padding:28px">
      <div style="font-size:2rem">🎯</div><h2>${good}/${items.length} a la primera</h2>
      <p class="text-2">Lo que hoy siga fallando entrará en el refuerzo de mañana.</p>
      <button class="btn primary" id="done">Ver nota y continuar →</button></div>`;
    bindSessionBar(root, ctx);
    root.querySelector("#done").addEventListener("click", () => ctx.onDone({ ok: good, total: items.length, items }));
  }

  next();
}
