// Módulo 6 · Registro de errores + ejercicios dirigidos a los errores recurrentes
import { update } from "../store.js";
import { bindSayButtons, alive, esc, ai, aiOn, spinner, sessionBar, bindSessionBar, mountRecorder, fmtDate, shuffle, uid } from "../ui.js";
import { learn, globalLevel } from "../learn/model.js";
import { errorGroups, recurringPatterns, activePatterns, recordDrill, localDrills } from "../learn/errors.js";
import { align, tokens } from "../learn/compare.js";
import { track, addEvidence } from "../learn/progress.js";
import { ERROR_CATEGORIES } from "../learn/taxonomy.js";
import { skillOfCategory } from "../learn/grading.js";
import { cheer } from "../fun.js";
import { createCorrection } from "../learn/correction.js";

export function render(root, ctx) {
  if (ctx) return drills(root, ctx, ctx.params?.count || 6);
  const L = learn();
  const groups = errorGroups();
  const rec = recurringPatterns();
  root.innerHTML = `
    <div class="card stack">
      <h1 class="mt0">Registro de errores</h1>
      <p class="text-2 mt0">Se guardan solos los errores detectados en simulaciones, guiones, escucha y shadowing. Los que se repiten (2 días distintos o 3 veces) se convierten en <b>errores recurrentes</b>: generan tarjetas de repaso y ejercicios específicos. Un patrón queda dominado tras 4 aciertos seguidos y se reabre si vuelve a aparecer.</p>
      <div class="grid-3">
        <div class="stat"><b>${L.errors.length}</b><small>errores guardados</small></div>
        <div class="stat"><b>${rec.filter((p) => !p.mastered).length}</b><small>patrones recurrentes activos</small></div>
        <div class="stat"><b>${rec.filter((p) => p.mastered).length}</b><small>patrones dominados</small></div>
      </div>
      <button class="btn primary lg" id="practice" ${L.errors.length ? "" : "disabled"}>🎯 Practicar mis errores</button>
    </div>
    ${rec.length ? `<div class="card stack"><h2 class="mt0">Errores recurrentes</h2>${rec.map((p) => `
      <div class="row between" style="flex-wrap:nowrap;gap:10px">
        <div><b>${esc(p.label)}</b> <span class="tag">${p.count}× · ${p.days} días</span>${p.mastered ? ' <span class="tag good-tag">dominado</span>' : p.streak ? ` <span class="tag">racha ${p.streak}/4</span>` : ""}
          <br><small class="en text-2" lang="en"><span class="strike">${esc(p.examples[0].original)}</span> → ${esc(p.examples[0].correction)}</small></div>
      </div>`).join("")}</div>` : ""}
    ${groups.length ? `<h2 class="mt3">Todos los errores por categoría</h2>${groups.map((g) => `
      <details><summary>${esc(g.label)} <span class="tag">${g.list.length}</span></summary>
        <ul class="list-clean mt1">${g.list.slice(0, 30).map((e) => `<li><span class="en" lang="en"><span class="strike">${esc(e.original)}</span> → <b class="good-ink">${esc(e.correction)}</b></span><br><small class="text-2">${esc(e.explanation_es)}</small><br><small class="muted">${fmtDate(e.date)} · ${esc(e.source)}${e.context ? " · " + esc(e.context.slice(0, 60)) : ""}</small></li>`).join("")}</ul>
      </details>`).join("")}` : `<div class="card"><p class="muted">Aún no hay errores registrados. Haz una simulación o practica un guion y aparecerán aquí.</p></div>`}`;
  root.querySelector("#practice").addEventListener("click", () => drills(root, null, 8));
}

async function getExercises(n) {
  const L = learn();
  let patterns = activePatterns();
  if (!patterns.length) {
    // sin recurrentes: practicar las categorías más frecuentes igualmente
    patterns = errorGroups().slice(0, 3).map((g) => ({ category: g.category, label: g.label, examples: g.list.slice(0, 3) }));
  }
  if (!patterns.length) return [];
  const cats = new Set(patterns.map((p) => p.category));
  let pend = (L.drills.pending || []).filter((d) => cats.has(d.category));
  if (pend.length < n) {
    let fresh;
    const pron = patterns.filter((p) => p.category === "pronunciation");
    patterns = patterns.filter((p) => p.category !== "pronunciation");
    fresh = localDrills(pron);
    if (aiOn() && patterns.length) {
      const out = await ai("drills", { level: globalLevel(), patterns: patterns.slice(0, 4).map((p) => ({ category: p.category, label: p.label, examples: p.examples.map((e) => ({ original: e.original, correction: e.correction })) })) });
      fresh = [...fresh, ...out.exercises.map((e) => ({ ...e, id: uid("d") })).filter((e) => e.type !== "choose" || e.options.includes(e.answer))];
    } else fresh = [...fresh, ...localDrills(patterns)];
    const seen = new Set(pend.map((d) => d.category + "|" + d.sentence + "|" + d.answer));
    pend = [...pend, ...shuffle(fresh).filter((d) => !seen.has(d.category + "|" + d.sentence + "|" + d.answer))];
    update((s) => { s.learn.drills.pending = pend.slice(0, 40); });
  }
  return pend.slice(0, n);
}

function drills(root, ctx, n) {
  root.innerHTML = `${sessionBar(ctx)}<div class="card">${spinner("Preparando ejercicios sobre tus errores…")}</div>`;
  bindSessionBar(root, ctx);
  const live = alive();
  getExercises(n).then((list) => {
    if (!live()) return;
    if (!list.length) {
      root.innerHTML = `${sessionBar(ctx)}<div class="card stack"><h2>Sin errores que practicar</h2><p class="text-2">Cuando hagas simulaciones o guiones, tus errores aparecerán aquí con ejercicios a medida.</p>${ctx ? `<button class="btn primary" id="done">Continuar sesión →</button>` : ""}</div>`;
      bindSessionBar(root, ctx);
      root.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ skipped: true }));
      return;
    }
    let i = 0, ok = 0;
    const items = [];
    const next = () => {
      if (i >= list.length) {
        root.innerHTML = `${sessionBar(ctx)}<div class="card stack center" style="padding:28px"><div style="font-size:2rem">🎯</div><h2>${ok}/${list.length} correctos</h2><p class="text-2">Cada acierto suma a la racha del patrón; con 4 seguidos, queda dominado.</p>${ctx ? `<button class="btn primary" id="done">Continuar sesión →</button>` : `<a class="btn primary" href="#/m/errors">Volver al registro</a>`}</div>`;
        bindSessionBar(root, ctx);
        root.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ ok, total: list.length, items }));
        return;
      }
      drill(list[i], (good, said) => {
        if (good) ok++;
        const d = list[i];
        items.push({ ok: good, skill: skillOfCategory(d.category), key: "cat:" + d.category, category: d.category, prompt: d.prompt_es + (d.sentence ? " — " + d.sentence : ""), given: said ?? "", expected: d.answer, note_es: d.explanation_es || "" });
        recordDrill(list[i].category, good);
        track("drill", { ok: good, category: list[i].category });
        const id = list[i].id;
        update((s) => { s.learn.drills.pending = (s.learn.drills.pending || []).filter((d) => d.id !== id); });
        i++;
      }, next, `${i + 1}/${list.length}`);
    };
    next();
  }).catch((e) => {
    if (!live()) return;
    root.innerHTML = `${sessionBar(ctx)}<div class="card notice bad">No se pudieron preparar los ejercicios: ${esc(e.message)}</div>`;
    bindSessionBar(root, ctx);
  });

  function drill(d, onGraded, onNext, counter) {
    root.innerHTML = `${sessionBar(ctx)}
      <div class="card stack">
        <div class="row between"><small class="muted">Ejercicio ${counter}</small><span class="tag">${esc(ERROR_CATEGORIES[d.category] || d.category)}</span></div>
        <p class="mt0"><b>${esc(d.prompt_es || (d.type === "fix" ? "Corrige la frase y dila en voz alta" : "Elige la opción correcta"))}</b></p>
        ${d.sentence ? `<p class="prompt-en en" lang="en">${esc(d.sentence)}</p>` : ""}
        ${d.word ? `<div class="row"><button class="btn ghost" data-say="${esc(d.word)}">🔊 Escuchar «${esc(d.word)}»</button></div>` : ""}
        <div id="area"></div><div id="res"></div>
        <div class="row" style="justify-content:flex-end"><button class="btn primary hidden" id="next">Siguiente →</button></div>
      </div>`;
    bindSessionBar(root, ctx);
    bindSayButtons(root);
    const area = root.querySelector("#area"), res = root.querySelector("#res"), nextBtn = root.querySelector("#next");
    nextBtn.addEventListener("click", onNext);
    let graded = false;
    let said = "";
    const grade = (good, html) => {
      if (graded) return; graded = true;
      onGraded(good, said);
      cheer(good);
      res.innerHTML = `<div class="notice ${good ? "good" : "bad"} mt1">${good ? "✓ Correcto." : "✗ No del todo."} ${html || ""}<br><span class="en" lang="en">Respuesta: <b>${esc(d.answer)}</b></span><br><small>${esc(d.explanation_es)}</small></div>`;
      nextBtn.classList.remove("hidden");
    };
    if (d.type === "choose" && d.options?.length) {
      area.innerHTML = `<div class="choices">${d.options.map((o, k) => `<button class="choice" data-k="${k}"><span class="key">${k + 1}</span><span class="en" lang="en">${esc(o)}</span></button>`).join("")}</div>`;
      area.querySelectorAll(".choice").forEach((b) => b.addEventListener("click", () => {
        if (graded) return;
        const good = d.options[+b.dataset.k] === d.answer;
        said = d.options[+b.dataset.k];
        area.querySelectorAll(".choice").forEach((x) => { const opt = d.options[+x.dataset.k]; x.classList.toggle("correct", opt === d.answer); if (x === b && !good) x.classList.add("wrong"); });
        grade(good);
      }));
      return;
    }
    // Bucle de corrección: cada envío se reevalúa desde cero; la nota cuenta el primer intento.
    const corr = createCorrection({
      target: d.answer, intent: d.prompt_es + (d.sentence ? ` — ${d.sentence}` : ""),
      check: d.word ? (text) => (tokens(d.word).every((x) => tokens(text).includes(x)) ? [] : [{ fragment: text, issue_es: `No se reconoció «${d.word}». Escúchala otra vez y repítela más despacio.`, fix: d.word }]) : null,
    });
    const ok2 = alive();
    let busy = false, recorded = false;
    const close = (resolved) => {
      if (graded || !ok2()) return;
      graded = true;
      if (!recorded) { said = ""; onGraded(false, said); }
      cheer(resolved);
      const n = corr.attempts.length;
      res.innerHTML = `<div class="notice ${resolved ? "good" : "bad"} mt1 stack" style="gap:6px">
        <div>${resolved ? (n > 1 ? `✓ Resuelto en ${n} intentos.` : "✓ Correcto a la primera.") : "Respuesta:"}</div>
        ${corr.html(esc, { reveal: true })}
        <span class="en" lang="en">Modelo: <b>${esc(d.answer)}</b></span>
        ${d.explanation_es ? `<small>${esc(d.explanation_es)}</small>` : ""}</div>`;
      nextBtn.classList.remove("hidden");
    };
    mountRecorder(area, {
      label: "🎙️ Decirlo", maxSeconds: 40, placeholder: "Escribe la frase…",
      onResult: async (r) => {
        const text = (r.text || "").trim();
        if (graded || busy || !text) return;
        busy = true; said = text;
        const isFirst = !corr.attempts.length;
        res.innerHTML = spinner(isFirst ? "Comprobando…" : "Reevaluando tu corrección…");
        let entry;
        try { entry = await corr.submit(text); } catch (e) { busy = false; res.innerHTML = `<div class="notice bad mt1">${esc(e.message)}</div>`; return; }
        busy = false;
        if (!ok2()) return;
        if (isFirst) { recorded = true; onGraded(entry.resolved, said); }
        if (entry.resolved) return close(true);
        res.innerHTML = `<div class="notice warn mt1 stack" style="gap:6px">
          <div>${isFirst ? "✗ Todavía no." : `Intento ${entry.n}:`} <span class="en" lang="en">${esc(text)}</span></div>
          ${corr.html(esc)}
          <small><b>Corrígelo y vuelve a enviarlo.</b> Se reevalúa la frase entera cada vez.</small>
          <div class="row">${d.type === "produce" && !aiOn() ? `<button class="btn" id="y">Lo he dicho bien</button>` : ""}<button class="btn ghost" id="reveal">Ver respuesta y seguir</button></div></div>`;
        res.querySelector("#y")?.addEventListener("click", () => close(true));
        res.querySelector("#reveal").addEventListener("click", () => close(false));
      },
    });
  }
}
