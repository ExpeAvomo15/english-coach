// Módulo 7 · Constructor de guiones: presentación (30 s y 2 min), historias STAR y
// proyectos en dos versiones (directivos / ingenieros). Practicar con guion → sin guion → preguntas sorpresa.
import { update } from "../store.js";
import { alive, esc, ai, aiOn, spinner, say, sessionBar, bindSessionBar, mountRecorder, uid, today, toast, wordCount, fmtDate } from "../ui.js";
import { learn, globalLevel } from "../learn/model.js";
import { logErrors } from "../learn/errors.js";
import { errorItem } from "../learn/grading.js";
import { align, contentCoverage, diffHTML } from "../learn/compare.js";
import { heuristicEvaluate } from "../evaluator.js";
import { track, addEvidence } from "../learn/progress.js";
import { cefrToScore } from "../levels.js";
import { feedbackHTML } from "./listening.js";

export const TYPES = {
  pitch30: { name: "Presentación personal · 30 s", icon: "⚡", seconds: 30, words: 75, audience: "A senior executive you just met at an industry event", single: true },
  pitch120: { name: "Presentación personal · 2 min", icon: "🎤", seconds: 120, words: 260, audience: "Interviewer at a US tech company", single: true },
  star: { name: "Historia STAR", icon: "⭐", seconds: 120, words: 220, audience: "Demanding hiring manager" },
  project_exec: { name: "Proyecto · versión directivos", icon: "💼", seconds: 75, words: 150, audience: "Skeptical CFO of a bank" },
  project_eng: { name: "Proyecto · versión ingenieros", icon: "🛠️", seconds: 100, words: 200, audience: "Principal engineer reviewing the architecture" },
};
const LOCAL_Q = {
  pitch30: ["So what does that look like day to day?", "What makes you different from other AI consultants?", "Interesting. What are you working on right now?"],
  pitch120: ["What's the project you're proudest of, and why?", "Why are you looking for a change now?", "Where do you see yourself in three years?"],
  star: ["What would you do differently if you faced that again?", "How did you measure the result?", "What did the stakeholder say afterwards?"],
  project_exec: ["How much will this cost us, and when do we break even?", "What happens if the agent makes a mistake with a customer?", "Why can't we just buy an off-the-shelf solution?"],
  project_eng: ["Why didn't you use a single agent with more tools?", "How do you evaluate regressions before each release?", "What's the worst failure you've seen in production?"],
};
const NOTES_HINT = {
  pitch30: "Quién eres, qué haces, para quién, un dato de impacto, qué buscas.",
  pitch120: "Trayectoria (2–3 hitos), especialidad, 1–2 logros con cifras, por qué te mueve lo que haces, qué buscas ahora.",
  star: "Situación, tu tarea, lo que TÚ hiciste (decisiones), resultado con cifras, qué aprendiste.",
  project_exec: "Problema de negocio, solución en lenguaje llano, impacto (dinero, tiempo, riesgo), coste, siguiente paso.",
  project_eng: "Arquitectura, por qué esas decisiones, trade-offs, cómo evaluáis, qué falló, qué cambiarías.",
};

const scripts = () => learn().scripts;

export function render(root, ctx, param) {
  learn();
  if (ctx) {
    const type = ctx.params?.type || "pitch30";
    let s = Object.values(scripts()).filter((x) => x.type === type && x.script).sort((a, b) => (a.practice?.length || 0) - (b.practice?.length || 0))[0];
    if (!s) s = Object.values(scripts()).find((x) => x.type === type) || create(type);
    if (!s.script) return edit(root, ctx, s.id, "Para practicar, primero prepara este guion (2–3 minutos).");
    const withCount = (s.practice || []).filter((p) => p.mode === "with").length;
    const stage = ctx.params.mode === "without" || withCount >= 2 ? "without" : "with";
    return practice(root, ctx, s.id, stage);
  }
  if (param) return edit(root, null, param);
  list(root);
}

function create(type, title) {
  const s = { id: uid("sc"), type, title: title || TYPES[type].name, notes: "", script: "", key_points: [], tips: [], practice: [], created: today() };
  update((st) => { st.learn.scripts[s.id] = s; });
  return s;
}

function list(root) {
  const all = Object.values(scripts());
  const byType = (t) => all.filter((s) => s.type === t);
  const row = (s) => {
    const last = s.practice?.at(-1);
    return `<a class="card tile" href="#/m/scripts/${s.id}"><div class="row between"><span style="font-size:1.4rem">${TYPES[s.type].icon}</span><span class="tag">${s.script ? `${(s.practice || []).length} prácticas` : "sin guion"}</span></div><b>${esc(s.title)}</b><small class="muted">${esc(TYPES[s.type].name)}${last ? " · última: " + fmtDate(last.date) : ""}</small></a>`;
  };
  root.innerHTML = `
    <div class="card stack">
      <h1 class="mt0">Constructor de guiones</h1>
      <p class="text-2 mt0">Prepara lo que más vas a repetir: tu presentación, tus historias STAR y tus proyectos contados a directivos y a ingenieros. Flujo: <b>1)</b> guion (lo escribe o mejora la IA a partir de tus notas) → <b>2)</b> práctica leyendo → <b>3)</b> práctica sin guion → <b>4)</b> preguntas sorpresa.</p>
    </div>
    <h2>Presentación personal</h2>
    <div class="grid-2">${["pitch30", "pitch120"].map((t) => byType(t)[0] ? row(byType(t)[0]) : `<button class="card tile" data-new="${t}" style="cursor:pointer;text-align:left"><span style="font-size:1.4rem">${TYPES[t].icon}</span><b>${TYPES[t].name}</b><small class="muted">Crear</small></button>`).join("")}</div>
    <div class="row between mt2"><h2 class="mt0">Historias STAR</h2><button class="btn" data-new="star">+ Nueva historia</button></div>
    <div class="grid-2">${byType("star").map(row).join("") || `<p class="muted">Prepara 5–6 historias: un logro, un conflicto con un stakeholder, un error, liderazgo, una decisión difícil, presión de plazos.</p>`}</div>
    <div class="row between mt2"><h2 class="mt0">Mis proyectos</h2><button class="btn" data-new="project">+ Nuevo proyecto</button></div>
    <div class="grid-2">${all.filter((s) => s.type.startsWith("project")).map(row).join("") || `<p class="muted">Cada proyecto crea dos versiones: para directivos y para ingenieros.</p>`}</div>`;
  root.querySelectorAll("[data-new]").forEach((b) => b.addEventListener("click", () => {
    const t = b.dataset.new;
    if (t === "project") {
      const name = prompt("Nombre del proyecto (p. ej. «Agente de triaje de incidencias»):");
      if (!name) return;
      const a = create("project_exec", name + " · directivos");
      const c = create("project_eng", name + " · ingenieros");
      update((st) => { st.learn.scripts[a.id].pair = c.id; st.learn.scripts[c.id].pair = a.id; });
      location.hash = "#/m/scripts/" + a.id;
      return;
    }
    const title = t === "star" ? prompt("Título de la historia (p. ej. «Conflicto con el área de riesgos»):") : null;
    if (t === "star" && !title) return;
    location.hash = "#/m/scripts/" + create(t, title || undefined).id;
  }));
}

// ------------------------------------------------------------------ editor
function edit(root, ctx, id, notice = "") {
  const s = scripts()[id];
  if (!s) { location.hash = "#/m/scripts"; return; }
  const T = TYPES[s.type];
  const pair = s.pair ? scripts()[s.pair] : null;
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      ${ctx ? "" : `<a href="#/m/scripts" class="muted" style="text-decoration:none">← Guiones</a>`}
      ${notice ? `<div class="notice info">${esc(notice)}</div>` : ""}
      <div class="row between"><h1 class="mt0">${T.icon} ${esc(s.title)}</h1><span class="tag">${T.seconds} s · ~${T.words} palabras</span></div>
      ${pair ? `<small>Versión gemela: <a href="#/m/scripts/${pair.id}">${esc(pair.title)}</a></small>` : ""}
      <label><b>Tus notas</b> <small class="muted">(en español o inglés): ${esc(NOTES_HINT[s.type])}</small>
        <textarea id="notes" style="min-height:110px">${esc(s.notes)}</textarea></label>
      <div class="row">
        <button class="btn primary" id="gen" ${aiOn() ? "" : "disabled"}>✨ Escribir guion con mis notas</button>
        <button class="btn" id="imp" ${aiOn() && s.script ? "" : "disabled"}>✨ Mejorar mi borrador</button>
        ${pair && pair.notes && !s.notes ? `<button class="btn ghost" id="copy">Copiar notas de la otra versión</button>` : ""}
      </div>
      ${aiOn() ? "" : `<small class="muted">Sin IA: escribe tu guion directamente abajo.</small>`}
      <div id="st"></div>
      <label><b>Guion</b> <small class="muted" id="wc"></small><textarea id="script" lang="en" style="min-height:200px">${esc(s.script)}</textarea></label>
      <label><b>Ideas clave</b> <small class="muted">(una por línea; te servirán de chuleta al practicar sin guion)</small><textarea id="kp" lang="en" style="min-height:90px">${esc((s.key_points || []).join("\n"))}</textarea></label>
      ${s.tips?.length ? `<div class="notice info"><b>Consejos:</b><ul style="margin:.3rem 0 0;padding-left:1.2rem">${s.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>` : ""}
      <div class="row"><button class="btn primary" id="save">Guardar</button><button class="btn" id="go">▶ Practicar</button>${ctx ? "" : `<button class="btn danger" id="del">Borrar</button>`}</div>
    </div>
    ${(s.practice || []).length ? `<div class="card"><h3>Historial de práctica</h3><table class="tbl"><thead><tr><th>Fecha</th><th>Modo</th><th class="num">Duración</th><th class="num">Cobertura</th><th class="num">ppm</th></tr></thead><tbody>${[...s.practice].reverse().slice(0, 15).map((p) => `<tr><td>${fmtDate(p.date)}</td><td>${p.mode === "with" ? "Con guion" : p.mode === "without" ? "Sin guion" : "Preguntas"}</td><td class="num">${p.seconds || "–"} s</td><td class="num">${p.coverage != null ? p.coverage + " %" : "–"}</td><td class="num">${p.wpm || "–"}</td></tr>`).join("")}</tbody></table></div>` : ""}`;
  bindSessionBar(root, ctx);
  const ta = root.querySelector("#script"), wc = root.querySelector("#wc");
  const upd = () => { const n = wordCount(ta.value); wc.textContent = `${n} palabras · ~${Math.round(n / 2.2)} s hablando`; };
  ta.addEventListener("input", upd); upd();
  const save = (extra = {}) => update((st) => {
    Object.assign(st.learn.scripts[id], { notes: root.querySelector("#notes").value.trim(), script: ta.value.trim(), key_points: root.querySelector("#kp").value.split("\n").map((x) => x.trim()).filter(Boolean), ...extra });
  });
  root.querySelector("#copy")?.addEventListener("click", () => { root.querySelector("#notes").value = pair.notes; });
  const run = async (mode) => {
    save();
    const notes = root.querySelector("#notes").value.trim();
    if (mode === "generate" && notes.length < 20) return toast("Escribe primero unas notas con tus datos reales");
    const box = root.querySelector("#st");
    const ok = alive();
    box.innerHTML = spinner(mode === "generate" ? "Escribiendo tu guion…" : "Mejorando tu borrador…");
    try {
      const out = await ai("script_generate", { type: s.type, level: globalLevel(), mode, notes, draft: mode === "improve" ? ta.value : "" });
      // se guarda en el estado aunque hayas salido de la pantalla
      update((st) => { if (st.learn.scripts[id]) Object.assign(st.learn.scripts[id], { script: out.script, key_points: out.key_points, tips: out.tips_es }); });
      if (ok()) edit(root, ctx, id, "Guion listo. Léelo en voz alta, ajusta lo que no suene a ti y guarda.");
    } catch (e) { if (ok()) box.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; }
  };
  root.querySelector("#gen").addEventListener("click", () => run("generate"));
  root.querySelector("#imp").addEventListener("click", () => run("improve"));
  root.querySelector("#save").addEventListener("click", () => { save(); toast("Guardado"); edit(root, ctx, id); });
  root.querySelector("#go").addEventListener("click", () => { save(); if (!ta.value.trim()) return toast("Primero escribe o genera el guion"); practice(root, ctx, id, (s.practice || []).filter((p) => p.mode === "with").length >= 2 ? "without" : "with"); });
  root.querySelector("#del")?.addEventListener("click", () => { if (confirm("¿Borrar este guion?")) { update((st) => { delete st.learn.scripts[id]; }); location.hash = "#/m/scripts"; } });
}

// ------------------------------------------------------------------ práctica
function practice(root, ctx, id, stage) {
  const s = scripts()[id];
  const T = TYPES[s.type];
  const stages = [["with", "1 · Con guion"], ["without", "2 · Sin guion"], ["surprise", "3 · Preguntas sorpresa"]];
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <div class="row between"><h2 class="mt0">${T.icon} ${esc(s.title)}</h2><button class="btn ghost" id="edit">Editar guion</button></div>
      <div class="tabs">${stages.map(([k, l]) => `<a href="javascript:void 0" data-stage="${k}" class="${k === stage ? "on" : ""}">${l}</a>`).join("")}</div>
      <div id="body"></div>
    </div>`;
  bindSessionBar(root, ctx);
  root.querySelector("#edit").addEventListener("click", () => edit(root, ctx, id));
  root.querySelectorAll("[data-stage]").forEach((a) => a.addEventListener("click", () => practice(root, ctx, id, a.dataset.stage)));
  const body = root.querySelector("#body");
  const logPractice = (p) => { update((st) => { (st.learn.scripts[id].practice ||= []).push({ date: today(), ...p }); }); if (p.mode !== "surprise") track("script_practice", { mode: p.mode, coverage: p.coverage, type: s.type }); };
  const timing = (sec) => sec <= T.seconds * 1.15 && sec >= T.seconds * 0.6 ? `<span class="good-ink">${sec} s ✓</span>` : `<span class="bad-ink">${sec} s</span> <small class="muted">(objetivo ${T.seconds} s)</small>`;
  const nextBtn = (label, to) => `<button class="btn primary mt1" data-to="${to}">${label}</button>`;
  const bindNext = (el) => el.querySelectorAll("[data-to]").forEach((b) => b.addEventListener("click", () => practice(root, ctx, id, b.dataset.to)));

  if (stage === "with") {
    body.innerHTML = `<p class="muted mt0">Lee en voz alta como si hablaras, no como si leyeras. Objetivo: ${T.seconds} s.</p>
      <div class="teleprompter en" lang="en">${esc(s.script).replace(/\n/g, "<br>")}</div>
      <div class="row"><button class="btn ghost" id="model">🔊 Escuchar modelo</button></div>
      <div id="rec"></div><div id="res"></div>`;
    body.querySelector("#model").addEventListener("click", () => say(s.script, 1).catch(() => {}));
    mountRecorder(body.querySelector("#rec"), {
      label: "🎙️ Leer en voz alta", maxSeconds: T.seconds * 2 + 30,
      onResult: (r) => {
        const a = align(s.script, r.text);
        const cov = Math.round(a.accuracy * 100);
        logPractice({ mode: "with", seconds: r.seconds, wpm: r.wpm, coverage: cov });
        body.querySelector("#res").innerHTML = `<div class="grid-3 mt1"><div class="stat"><b>${cov} %</b><small>del guion</small></div><div class="stat"><b>${timing(r.seconds)}</b><small>duración</small></div><div class="stat"><b>${r.wpm || "–"}</b><small>palabras/min (nativo 130–160)</small></div></div>
          <details class="mt1"><summary>Comparación palabra a palabra</summary><p class="en diff" lang="en">${diffHTML(a, esc)}</p></details>
          ${cov >= 85 ? nextBtn("Ahora sin guion →", "without") : `<p class="muted">Repite hasta superar el 85 % antes de pasar a sin guion.</p>`}`;
        bindNext(body);
      },
    });
    return;
  }

  if (stage === "without") {
    body.innerHTML = `<p class="muted mt0">Cuéntalo sin leer. No hace falta repetir palabra por palabra: lo importante es cubrir las ideas con naturalidad.</p>
      <details><summary>Ver ideas clave (chuleta)</summary><ul class="en" lang="en">${(s.key_points || []).map((k) => `<li>${esc(k)}</li>`).join("") || "<li>Sin ideas clave: añádelas en el editor.</li>"}</ul></details>
      <div id="rec"></div><div id="res"></div>`;
    mountRecorder(body.querySelector("#rec"), {
      label: "🎙️ Contarlo sin guion", maxSeconds: T.seconds * 2 + 30,
      onResult: (r) => {
        const c = contentCoverage(s.script, r.text);
        const cov = Math.round(c.coverage * 100);
        logPractice({ mode: "without", seconds: r.seconds, wpm: r.wpm, coverage: cov });
        body.querySelector("#res").innerHTML = `<div class="grid-3 mt1"><div class="stat"><b>${cov} %</b><small>contenido cubierto</small></div><div class="stat"><b>${timing(r.seconds)}</b><small>duración</small></div><div class="stat"><b>${r.wpm || "–"}</b><small>palabras/min</small></div></div>
          ${c.missing.length ? `<p class="mt1"><small class="muted">Palabras clave que no usaste:</small> <span class="en" lang="en">${c.missing.slice(0, 14).map(esc).join(", ")}</span></p>` : ""}
          <details><summary>Lo que dijiste</summary><p class="en" lang="en">${esc(r.text)}</p></details>
          ${nextBtn("Preguntas sorpresa →", "surprise")}`;
        bindNext(body);
      },
    });
    return;
  }

  // preguntas sorpresa
  body.innerHTML = spinner("Preparando preguntas…");
  const ok = alive();
  (async () => {
    let qs;
    try {
      qs = aiOn() ? (await ai("surprise_questions", { audience: T.audience, script: s.script })).questions : LOCAL_Q[s.type].map((q) => ({ q, asked_by: T.audience, why_es: "" }));
    } catch (e) { if (ok()) body.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; return; }
    if (!ok()) return;
    let i = 0;
    const scores = [];
    const items = [];
    const ask = () => {
      if (i >= qs.length) {
        const avg = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null;
        logPractice({ mode: "surprise", score: avg });
        body.innerHTML = `<div class="center stack" style="padding:16px"><div style="font-size:2rem">🎯</div><h3>Preguntas sorpresa completadas${avg != null ? ` · media ${avg}/10` : ""}</h3>${ctx ? `<button class="btn primary" id="done">Continuar sesión →</button>` : `<div class="row" style="justify-content:center"><button class="btn" data-to="surprise">Otras preguntas</button><a class="btn primary" href="#/m/scripts">Guiones</a></div>`}</div>`;
        bindNext(body);
        body.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ script: id, avg, items }));
        return;
      }
      const q = qs[i];
      body.innerHTML = `<small class="muted">Pregunta ${i + 1} de ${qs.length} · ${esc(q.asked_by)}</small>
        <p class="prompt-en en mt1" lang="en">${esc(q.q)}</p>
        <div class="row"><button class="btn ghost" id="again">🔊 Repetir pregunta</button></div>
        <div id="rec"></div><div id="res"></div>`;
      const speakQ = () => say([{ s: "B", t: q.q }], 1).catch(() => {});
      body.querySelector("#again").addEventListener("click", speakQ);
      speakQ();
      mountRecorder(body.querySelector("#rec"), {
        label: "🎙️ Responder", maxSeconds: 120,
        onResult: async (r) => {
          const res = body.querySelector("#res");
          body.querySelector("#rec").classList.add("hidden");
          if (aiOn()) {
            res.innerHTML = spinner("Valorando tu respuesta…");
            try {
              const out = await ai("answer_feedback", { context: `Acaba de presentar este guion a: ${T.audience}.\n${s.script}`, question: q.q, answer: r.text, level: globalLevel(), meta: r.typed ? null : { seconds: r.seconds, wpm: r.wpm } });
              if (!ok()) { logErrors(out.errors, "guiones", s.title); return; }
              scores.push(out.score);
              items.push({ ok: out.score >= 7, skill: "speaking", key: "skill:speaking", prompt: q.q, given: r.text, expected: out.better_answer || "", note_es: out.feedback_es || "" }, ...(out.errors || []).map(errorItem));
              track("script_answer", { score: out.score, type: s.type });
              if (!r.typed) addEvidence("speaking", cefrToScore(out.cefr), { src: "script-answer" });
              logErrors(out.errors, "guiones", s.title);
              res.innerHTML = `<p class="en mt1" lang="en"><small class="muted">Dijiste:</small> ${esc(r.text)}</p>` + feedbackHTML(out);
            } catch (e) { res.innerHTML = `<div class="notice bad">${esc(e.message)}</div>`; }
          } else {
            const h = heuristicEvaluate({ kind: "speaking", response: r.text, meta: { wpm: r.wpm } });
            scores.push(Math.round(h.score * 20) / 10);
            res.innerHTML = `<p class="en mt1" lang="en">${esc(r.text)}</p><p>${esc(h.feedback_es)}</p>`;
          }
          res.insertAdjacentHTML("beforeend", `<button class="btn primary mt1" id="nq">${i + 1 < qs.length ? "Siguiente pregunta →" : "Terminar"}</button>`);
          res.querySelector("#nq").addEventListener("click", () => { i++; ask(); });
        },
      });
    };
    ask();
  })();
}
