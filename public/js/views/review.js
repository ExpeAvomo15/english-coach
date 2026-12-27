// Módulo 4 · Repetición espaciada (SM-2 + estados de cada expresión) con recuerdo activo oral.
// Nueva: la dices a partir de la pista en español (→ Guiada).
// Guiada y siguientes: la usas en una situación preparada, con un hueco en el ejemplo (→ En contexto).
// Espontánea solo se alcanza usándola sin pista en una simulación. Avanza al PRODUCIRLA bien.
import { esc, sayBtn, bindSayButtons, sessionBar, bindSessionBar, mountRecorder, ai, aiOn, spinner, toast, wordCount } from "../ui.js";
import { learn, cardContent, minutesPerDay } from "../learn/model.js";
import { suggestGrade, previewIntervals, NEW_PER_DAY, STAGES, stageOf } from "../learn/srs.js";
import { reviewQueue, gradeCard, maskExample, matchExpression, USED } from "../learn/expressions.js";
import { recordDrill } from "../learn/errors.js";
import { align, diffHTML } from "../learn/compare.js";
import { track } from "../learn/progress.js";
import { REGISTER_ES } from "../levels.js";
import { cheer } from "../fun.js";

const GRADES = [
  { g: 0, label: "Otra vez", cls: "danger" },
  { g: 1, label: "Difícil", cls: "" },
  { g: 2, label: "Bien", cls: "" },
  { g: 3, label: "Fácil", cls: "" },
];

export const stageTag = (st) => (st == null ? "" : `<span class="tag stage-${st}" title="${esc(STAGES[st].desc)}">${STAGES[st].icon} ${esc(STAGES[st].name)}</span>`);

export function render(root, ctx) {
  const L = learn();
  const p = ctx?.params || {};
  const scope = p.scope || "due";
  const max = p.max || 50;
  let queue = reviewQueue({ max, newLimit: NEW_PER_DAY[minutesPerDay()] || 8, scope }).map((c) => c.id);
  const requeued = new Set();
  const stats = { done: 0, good: 0, advanced: 0 };
  const items = []; // primer intento de cada tarjeta, para la nota y las correcciones
  const total = Object.keys(L.cards).length;

  function empty() {
    root.innerHTML = `${sessionBar(ctx)}
      <div class="card stack center" style="padding:32px 20px">
        <div style="font-size:2.2rem">${stats.done ? "🎉" : "✅"}</div>
        <h2>${stats.done ? `Repaso terminado: ${stats.done} tarjetas` : scope === "week" ? "No quedan expresiones de esta semana por repasar hoy" : "No tienes tarjetas pendientes"}</h2>
        <p class="text-2">${stats.done ? `${stats.good} recordadas a la primera${stats.advanced ? ` · ${stats.advanced} expresiones han subido de estado` : ""}.` : total ? "Todas tus tarjetas están programadas para más adelante." : "Aún no tienes tarjetas. Añade frases hechas al repaso desde el banco de frases."}</p>
        <div class="row" style="justify-content:center">${ctx ? `<button class="btn primary" id="done">Continuar sesión →</button>` : `<a class="btn primary" href="#/m/chunks">Ir a frases hechas</a>`}</div>
        <small class="muted">${total} tarjetas en total</small>
      </div>`;
    bindSessionBar(root, ctx);
    root.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ ...stats, items }));
  }

  function next() {
    if (!queue.length) return empty();
    const id = queue[0];
    const card = learn().cards[id];
    const content = card && cardContent(card);
    if (!content) { queue.shift(); return next(); }
    const st = stageOf(card);
    const masked = st != null && st >= 1 ? maskExample(content.example, content.target) : null;
    const mode = st != null && st >= 1 ? "context" : "cue";
    let similarity = 0, accepted = null, shown = false, graded = false, said = "";

    const promptHTML = mode === "cue"
      ? `<p class="prompt-es" style="white-space:pre-wrap">${esc(content.front)}</p><small class="muted">Dilo en inglés en voz alta, como lo dirías en la situación real.</small>`
      : masked
        ? `<small class="muted">📍 ${esc(content.front)}</small><p class="prompt-en en" lang="en">${esc(masked)}</p><small class="muted">Di la frase completa en voz alta, rellenando el hueco con la expresión.</small>`
        : `<p class="prompt-es" style="white-space:pre-wrap">${esc(content.front)}</p><small class="muted">Úsala en una frase completa sobre una situación de tu trabajo (no solo la expresión).</small>`;

    root.innerHTML = `${sessionBar(ctx)}
      <div class="card stack">
        <div class="row between"><small class="muted">${queue.length} pendiente${queue.length > 1 ? "s" : ""} · ${stats.done} hechas${scope === "week" ? " · repaso de la semana" : ""}</small>
          <span class="row" style="gap:6px">${content.isError ? `<span class="tag">Error recurrente</span>` : stageTag(st)}${content.register ? `<span class="tag">${esc(REGISTER_ES[content.register] || "")}</span>` : ""}</span></div>
        ${promptHTML}
        <div id="rec"></div>
        <button class="btn ghost" id="reveal">No me sale: ver respuesta</button>
        <div id="ans"></div>
      </div>`;
    bindSessionBar(root, ctx);
    const rec = mountRecorder(root.querySelector("#rec"), { label: "🎙️ Decirlo", maxSeconds: 30, onResult: (r) => show(r.text) });
    root.querySelector("#reveal").addEventListener("click", () => { if (rec.recording) rec.stop(); show(""); });

    const okNow = () => (mode === "cue" ? similarity >= 0.75 : similarity >= USED && (masked || wordCount(said) >= 4)) || accepted === true;

    function show(text) {
      // un único resultado por tarjeta, y solo si sigue siendo la tarjeta en pantalla
      if (shown || queue[0] !== id) return;
      shown = true; said = text;
      root.querySelector("#rec").classList.add("hidden");
      root.querySelector("#reveal").classList.add("hidden");
      const a = said ? align(mode === "context" && masked ? content.example : content.target, said) : null;
      similarity = !said ? 0 : mode === "cue" ? a.similarity : matchExpression(said, content.target);
      const full = mode === "context" && content.example ? content.example : content.target;
      const ans = root.querySelector("#ans");
      ans.innerHTML = `
        <div class="passage stack" style="gap:6px">
          <div class="row between" style="flex-wrap:nowrap"><b class="en" lang="en" style="font-size:1.1rem">${esc(content.target)}</b>${sayBtn(content.target)}</div>
          ${content.example ? `<div class="row between" style="flex-wrap:nowrap"><i class="en text-2" lang="en">${esc(content.example)}</i>${sayBtn(content.example)}</div>` : ""}
        </div>
        ${a ? `<p class="mt1"><small class="muted">Tú dijiste:</small> <span class="en" lang="en">${esc(said)}</span></p>${mode === "cue" || masked ? `<p class="en diff" lang="en">${diffHTML(a, esc)}</p>` : ""}<p><b>${Math.round(similarity * 100)} %</b> ${mode === "cue" ? "de coincidencia" : "de la expresión usada"}</p>` : ""}
        <div id="judge"></div>
        ${a && aiOn() && !okNow() ? `<button class="btn ghost" id="j">¿Mi versión también vale? (IA)</button>` : ""}
        ${!said && st != null ? `<small class="muted">Sin decirla en voz alta, la expresión no avanza de estado (solo se reprograma).</small>` : ""}
        <p class="muted mt1" style="margin-bottom:6px">¿Qué tal te ha salido?</p>
        <div class="grades">${GRADES.map((g, i) => `<button class="btn ${g.cls}" data-g="${g.g}"><span>${g.label}</span><small class="muted">${previewIntervals(card)[i]}</small></button>`).join("")}</div>`;
      bindSayButtons(ans);
      highlight();
      ans.querySelector("#j")?.addEventListener("click", async (e) => {
        e.target.remove();
        const box = ans.querySelector("#judge");
        box.innerHTML = spinner("Comprobando…");
        try {
          const intent = mode === "cue" ? content.front : `${content.front}. Debe usar la expresión «${content.target}»${masked ? ` en la frase: ${masked}` : " en una frase completa"}.`;
          const j = await ai("judge", { intent, target: mode === "context" ? full : content.target, answer: said, register: content.register });
          if (graded || queue[0] !== id) return;
          accepted = j.acceptable;
          box.innerHTML = `<div class="notice ${j.acceptable ? "good" : "warn"} mt1">${j.acceptable ? "✓ Tu versión vale." : "✗ No del todo."} ${esc(j.feedback_es)}${j.natural_version ? `<br><span class="en" lang="en"><b>${esc(j.natural_version)}</b></span>` : ""}</div>`;
          highlight();
        } catch (err) { box.innerHTML = `<div class="notice bad">${esc(err.message)}</div>`; }
      });
      ans.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => grade(+b.dataset.g)));
    }
    function highlight() {
      const sug = said ? suggestGrade(similarity, accepted) : 0;
      root.querySelectorAll("[data-g]").forEach((b) => b.classList.toggle("primary", +b.dataset.g === sug));
    }
    function grade(g) {
      if (graded) return;
      graded = true;
      const adv = gradeCard(id, g, { produced: !!said, ok: okNow(), mode, practice: scope === "week" });
      if (content.isError) recordDrill(learn().errors.find((e) => e.id === card.ref)?.category || "other", g >= 2);
      stats.done++;
      if (!requeued.has(id)) cheer(g >= 2 && !!said);
      track("review_card", { g, kind: card.kind, mode, stage: st });
      if (adv > 0) {
        stats.advanced++;
        const ns = stageOf(learn().cards[id]);
        track("stage_up", { id, from: st, to: ns });
        toast(`${STAGES[ns].icon} «${content.target}» ahora está ${STAGES[ns].name}`, 3200);
      }
      if (g >= 2 && !requeued.has(id)) stats.good++;
      if (!requeued.has(id)) {
        const err = content.isError ? learn().errors.find((e) => e.id === card.ref) : null;
        items.push({ ok: g >= 2 && !!said, skill: err ? (err.category === "pronunciation" ? "pronunciation" : "grammar") : "vocabulary", key: err ? "cat:" + err.category : "expr:" + id, category: err?.category,
          prompt: content.front, given: said || "(viste la respuesta)", expected: mode === "context" && content.example ? content.example : content.target,
          note_es: g >= 2 && said ? "" : err?.explanation_es || (mode === "cue" ? "Recuérdala desde la pista en español antes de mirar." : "Úsala dentro de la frase completa.") });
      }
      queue.shift();
      if (g === 0 && !requeued.has(id)) { requeued.add(id); queue.push(id); } // vuelve al final de la cola una vez
      next();
    }
  }
  next();
}
