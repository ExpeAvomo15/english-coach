// Módulo 5 · Simulaciones de conversación por voz con personajes configurables
import { update } from "../store.js";
import { esc, ai, aiOn, spinner, say, sessionBar, bindSessionBar, mountRecorder, uid, today, toast, noAINotice, fmtDate, alive } from "../ui.js";
import { stopSpeaking } from "../speech.js";
import { learn, globalLevel, skillLevel, addCustomCard } from "../learn/model.js";
import { logErrors } from "../learn/errors.js";
import { errorItem } from "../learn/grading.js";
import { heuristicEvaluate } from "../evaluator.js";
import { PERSONAS, INTERRUPT_LINES } from "../data/personas.js";
import { REGISTER_ES, cefrToScore } from "../levels.js";
import { track, addEvidence } from "../learn/progress.js";
import { pickTargets, detectUsage, mergeUsage, applyTargetUsage } from "../learn/expressions.js";
import { STAGES } from "../learn/srs.js";
import { SITUATION_TWIST } from "../learn/session.js";
import { SITUATIONS } from "../data/chunks.js";

// Personaje del reto semanal (domingo): conversación libre que recorre las situaciones de la semana
const CHALLENGE = {
  id: "weekly-challenge", name: "Alex Rivera", icon: "🏆", voice: "B", register: "ejecutivo", pressure: 2, interruptAfter: 50,
  role: "Senior colleague and mentor at your consulting firm",
  personality: "Friendly, curious and quick. Moves between casual chat and business, asks follow-ups and sometimes plays devil's advocate.",
  goal: "Have a free, natural conversation that gets the learner to use what they practised this week.",
  scenario: "Sunday-evening catch-up call about the learner's week: a client meeting, a technical discussion, something that went wrong and plans for next week. Move naturally between topics.",
  fallback: ["Hey! Good to see you. So, how was your week, honestly?", "What was the toughest meeting you had?", "And how did you handle the pushback?", "If you had to explain your current project to my mom, how would you put it?", "What's one thing you'd do differently?", "Okay, I'm going to disagree with you on that. Convince me.", "What's the plan for next week?", "Nice. Let's catch up again next Sunday."],
};

// Giros de la escena: situación nueva + situación de días anteriores
function twistsFor(p = {}) {
  const keys = [...new Set([p.situation, p.blend, ...(p.sits || [])].filter(Boolean))];
  return keys.map((k) => SITUATION_TWIST[k]).filter(Boolean);
}
const sitNames = (p = {}) => [...new Set([p.situation, p.blend, ...(p.sits || [])].filter(Boolean))].map((k) => SITUATIONS.find((s) => s.key === k)?.name).filter(Boolean);

const PRESSURE = ["", "Suave", "Firme", "Duro"];
const allPersonas = () => [...PERSONAS, ...(learn().personas || [])];

export function render(root, ctx) {
  learn();
  if (ctx?.params?.challenge) return intro(root, ctx, { ...CHALLENGE, pressure: ctx.params.pressure || 2 }, ctx.params.turns || 10);
  const preset = ctx?.params?.personaId ? allPersonas().find((p) => p.id === ctx.params.personaId) : null;
  if (preset) return intro(root, ctx, { ...preset, pressure: ctx.params.pressure || preset.pressure }, ctx.params.turns || 8);
  picker(root, ctx);
}

// ------------------------------------------------------------------ elegir personaje
function picker(root, ctx) {
  const L = learn();
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <h1 class="mt0">Simulaciones de conversación</h1>
      <p class="text-2 mt0">Conversaciones por voz con personajes que presionan, interrumpen y hacen preguntas inesperadas. Al terminar recibes una valoración con tus errores, frases más naturales y una nota por registro.</p>
      ${aiOn() ? "" : noAINotice("el personaje sigue un guion fijo (no reacciona a lo que dices) y la valoración es aproximada.")}
    </div>
    <div class="grid-2">${allPersonas().map((p) => `
      <div class="card stack tile">
        <div class="row between"><span style="font-size:1.6rem">${p.icon || "🧑"}</span><span class="tag">${esc(REGISTER_ES[p.register] || p.register)} · presión ${PRESSURE[p.pressure]}</span></div>
        <b>${esc(p.name)}</b><small class="text-2">${esc(p.role)}</small>
        <small class="muted">${esc(p.scenario)}</small>
        <div class="row"><button class="btn primary" data-go="${esc(p.id)}">Empezar</button><button class="btn ghost" data-edit="${esc(p.id)}">Personalizar</button></div>
      </div>`).join("")}
      <button class="card tile center" id="new" style="border-style:dashed;cursor:pointer"><div style="font-size:1.6rem">＋</div><b>Crear personaje</b><small class="muted">Define rol, personalidad, objetivo y presión</small></button>
    </div>
    ${L.roleplays.length ? `<div class="card"><h3>Simulaciones anteriores</h3><table class="tbl"><tbody>${[...L.roleplays].reverse().slice(0, 12).map((r) => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.personaName)}</td><td>${esc(r.feedback?.cefr || "")}</td><td class="num">${(r.feedback?.scores || []).map((s) => `${esc(REGISTER_ES[s.register] || s.register)} ${Math.round(s.score * 10) / 10}`).join(" · ")}</td><td><a href="#/m/roleplay/${esc(r.id)}">Ver</a></td></tr>`).join("")}</tbody></table></div>` : ""}`;
  bindSessionBar(root, ctx);
  root.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => intro(root, ctx, allPersonas().find((p) => p.id === b.dataset.go), 8)));
  root.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => editor(root, ctx, allPersonas().find((p) => p.id === b.dataset.edit))));
  root.querySelector("#new").addEventListener("click", () => editor(root, ctx, { name: "", role: "", personality: "", goal: "", scenario: "", pressure: 2, register: "ejecutivo", interruptAfter: 45, voice: "A", icon: "🧑" }));
}

function editor(root, ctx, p) {
  const isPreset = PERSONAS.some((x) => x.id === p.id);
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <h2 class="mt0">${p.id ? "Personalizar: " + esc(p.name) : "Nuevo personaje"}</h2>
      ${isPreset ? `<small class="muted">Se guardará como un personaje nuevo; el original no cambia.</small>` : ""}
      <div class="grid-2">
        <label>Nombre<input type="text" id="f-name" value="${esc(p.name)}"></label>
        <label>Rol<input type="text" id="f-role" value="${esc(p.role)}" placeholder="CTO of a neobank"></label>
      </div>
      <label>Personalidad (en inglés o español)<textarea id="f-personality" style="min-height:80px">${esc(p.personality)}</textarea></label>
      <label>Qué quiere conseguir<textarea id="f-goal" style="min-height:60px">${esc(p.goal)}</textarea></label>
      <label>Escenario<textarea id="f-scenario" style="min-height:60px">${esc(p.scenario)}</textarea></label>
      <div class="grid-3">
        <label>Presión<select id="f-pressure">${[1, 2, 3].map((n) => `<option value="${n}" ${p.pressure == n ? "selected" : ""}>${PRESSURE[n]}</option>`).join("")}</select></label>
        <label>Registro<select id="f-register">${["coloquial", "ejecutivo", "tecnico"].map((r) => `<option value="${r}" ${p.register === r ? "selected" : ""}>${REGISTER_ES[r]}</option>`).join("")}</select></label>
        <label>Interrumpe tras (s)<input type="text" inputmode="numeric" id="f-int" value="${p.interruptAfter || 45}"></label>
      </div>
      <label>Voz<select id="f-voice"><option value="A" ${p.voice !== "B" ? "selected" : ""}>Voz 1</option><option value="B" ${p.voice === "B" ? "selected" : ""}>Voz 2</option></select></label>
      <div class="row"><button class="btn primary" id="save">Guardar y empezar</button><button class="btn ghost" id="cancel">Cancelar</button>${p.id && !isPreset ? `<button class="btn danger" id="del">Borrar</button>` : ""}</div>
    </div>`;
  bindSessionBar(root, ctx);
  const v = (id) => root.querySelector("#f-" + id).value.trim();
  root.querySelector("#cancel").addEventListener("click", () => picker(root, ctx));
  root.querySelector("#del")?.addEventListener("click", () => { update((s) => { s.learn.personas = s.learn.personas.filter((x) => x.id !== p.id); }); picker(root, ctx); });
  root.querySelector("#save").addEventListener("click", () => {
    if (!v("name") || !v("role")) return toast("Pon al menos nombre y rol");
    const np = { ...p, id: isPreset || !p.id ? uid("pers") : p.id, name: v("name"), role: v("role"), personality: v("personality"), goal: v("goal"), scenario: v("scenario"), pressure: +v("pressure"), register: v("register"), interruptAfter: Math.max(15, +v("int") || 45), voice: v("voice"), fallback: p.fallback || PERSONAS[0].fallback };
    update((s) => { s.learn.personas = [...s.learn.personas.filter((x) => x.id !== np.id), np]; });
    intro(root, ctx, np, 8);
  });
}

// ------------------------------------------------------------------ previa
function intro(root, ctx, persona, turns) {
  const showText = skillLevel("listening") < 2.8;
  const p = ctx?.params || {};
  // 3–6 expresiones que te toca repasar: el personaje te llevará a usarlas (no se muestran)
  const targets = pickTargets(Math.min(6, Math.max(3, p.targets || 4)), { register: persona.register, scope: p.targetScope || "due" });
  const twist = twistsFor(p);
  const names = sitNames(p);
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <div class="row between"><h1 class="mt0">${persona.icon || "🧑"} ${esc(persona.name)}</h1><span class="tag">presión ${PRESSURE[persona.pressure]}</span></div>
      <p class="text-2 mt0"><b>${esc(persona.role)}</b>. ${esc(persona.scenario)}</p>
      <p class="mt0"><b>Su objetivo:</b> ${esc(persona.goal)}</p>
      ${names.length ? `<p class="mt0"><b>${p.challenge ? "Situaciones de la semana" : "Situaciones"}:</b> ${names.map(esc).join(" · ")}</p>` : ""}
      ${targets.length ? `<div class="notice">🎯 El personaje te pondrá en situaciones para que uses ${targets.length} expresiones que te toca repasar. No te diremos cuáles hasta el final: úsalas cuando te salgan solas.</div>` : ""}
      <div class="notice info">Cómo funciona: escucha al personaje y responde en voz alta. Si te enrollas más de ~${persona.interruptAfter} s, te cortará. Puedes interrumpirle tú pulsando «Hablar» mientras habla. Usa auriculares si puedes.</div>
      <div class="grid-2">
        <label>Duración<select id="turns">${[6, 8, 12, 16].map((n) => `<option value="${n}" ${n === turns ? "selected" : ""}>${n} intervenciones (~${Math.round(n * 1.2)} min)</option>`).join("")}</select></label>
        <label class="row" style="gap:8px;align-self:end"><input type="checkbox" id="showtext" ${showText ? "checked" : ""}> Mostrar el texto del personaje</label>
      </div>
      <label class="row" style="gap:8px"><input type="checkbox" id="autolisten" checked> Activar el micrófono automáticamente cuando termine de hablar</label>
      <div class="row"><button class="btn primary lg" id="go">Empezar conversación</button>${ctx ? "" : `<button class="btn ghost" id="back">← Otros personajes</button>`}</div>
    </div>`;
  bindSessionBar(root, ctx);
  root.querySelector("#back")?.addEventListener("click", () => picker(root, ctx));
  root.querySelector("#go").addEventListener("click", () => conversation(root, ctx, persona, {
    maxTurns: +root.querySelector("#turns").value,
    showText: root.querySelector("#showtext").checked,
    autoListen: root.querySelector("#autolisten").checked,
    targets, twist, challenge: !!p.challenge,
  }));
}

// ------------------------------------------------------------------ conversación
export function conversation(root, ctx, persona, opts) {
  const level = globalLevel();
  const conv = { history: [], turn: 0, ended: false, busy: false, fbIdx: 0 };
  const ok = alive(); // false en cuanto el usuario sale de esta pantalla
  let recorder = null;
  const interruptAfter = Math.round(persona.interruptAfter * (persona.pressure === 3 ? 0.9 : persona.pressure === 1 ? 1.3 : 1));

  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <div class="row between"><b>${persona.icon || "🧑"} ${esc(persona.name)} <small class="muted">· ${esc(persona.role)}</small></b><small class="muted" id="cnt"></small></div>
      <div class="chat" id="chat"></div>
      <div id="status"></div>
      <div id="rec"></div>
      <div class="row between"><label class="row" style="gap:6px"><input type="checkbox" id="st" ${opts.showText ? "checked" : ""}><small>Ver texto</small></label><button class="btn" id="end">Terminar y valorar</button></div>
    </div>`;
  bindSessionBar(root, ctx);
  const chat = root.querySelector("#chat"), status = root.querySelector("#status");
  root.querySelector("#st").addEventListener("change", (e) => { opts.showText = e.target.checked; chat.classList.toggle("hide-ai", !opts.showText); });
  chat.classList.toggle("hide-ai", !opts.showText);
  root.querySelector("#end").addEventListener("click", () => finish());

  const addBubble = (m) => {
    const div = document.createElement("div");
    div.className = "bubble " + (m.who === "ai" ? "ai" : "me");
    div.innerHTML = m.who === "ai"
      ? `<span class="txt en" lang="en">${esc(m.text)}</span><button class="btn ghost say-again" title="Repetir">🔊</button>`
      : `<span class="en" lang="en">${esc(m.text)}</span>${m.interrupted ? ' <small class="muted">(te ha cortado)</small>' : ""}`;
    div.querySelector(".say-again")?.addEventListener("click", () => say([{ s: persona.voice || "A", t: m.text }], 1).catch(() => {}));
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
  };
  const updCount = () => { root.querySelector("#cnt").textContent = `${conv.turn}/${opts.maxTurns}`; };

  async function aiTurn() {
    conv.busy = true;
    status.innerHTML = spinner(`${persona.name} está pensando…`);
    let line, end = false;
    const lastUser = conv.history.at(-1);
    try {
      if (aiOn()) {
        const r = await ai("roleplay_turn", { persona, level, turn: conv.turn + 1, maxTurns: opts.maxTurns, history: conv.history, twist: opts.twist || [], targets: (opts.targets || []).map((t) => ({ en: t.en, es: t.es })) });
        if (!ok() || conv.ended) return;
        line = r.say; end = r.end;
      } else {
        const fb = persona.fallback || PERSONAS[0].fallback;
        line = (lastUser?.interrupted ? INTERRUPT_LINES[Math.floor(Math.random() * INTERRUPT_LINES.length)] + " " : "") + (fb[conv.fbIdx++] || "Okay, I think that's all I needed. Thanks.");
        end = conv.fbIdx >= fb.length;
      }
    } catch (e) {
      if (!ok()) return;
      status.innerHTML = `<div class="notice bad">Error: ${esc(e.message)} <button class="btn" id="retry">Reintentar</button></div>`;
      status.querySelector("#retry").addEventListener("click", aiTurn);
      conv.busy = false;
      return;
    }
    conv.turn++; updCount();
    conv.history.push({ who: "ai", text: line });
    addBubble({ who: "ai", text: line });
    status.innerHTML = `<small class="muted">🔊 ${esc(persona.name)} habla… (pulsa «Hablar» para interrumpir)</small>`;
    conv.busy = false;
    if (end || conv.turn >= opts.maxTurns) conv.ended = true;
    try { await say([{ s: persona.voice || "A", t: line }], 1); } catch { /* noop */ }
    if (!ok() || conv.finishing) return;
    if (conv.ended) { status.innerHTML = `<div class="notice info">La conversación ha terminado. Pulsa «Terminar y valorar».</div>`; root.querySelector("#rec").innerHTML = ""; return; }
    status.innerHTML = `<small class="muted">Tu turno.</small>`;
    if (opts.autoListen && recorder && !recorder.recording) recorder.start();
  }

  recorder = mountRecorder(root.querySelector("#rec"), {
    label: "🎙️ Hablar", maxSeconds: 150, interruptAfter, minWordsToInterrupt: 30,
    onStart: () => stopSpeaking(),
    onResult: (r) => {
      if (!ok() || conv.finishing) return;
      if (conv.busy || conv.ended) { toast("Espera a que el personaje termine de responder"); return; }
      const m = { who: "user", text: r.text, seconds: r.seconds, wpm: r.wpm, interrupted: r.interrupted, pauses: r.pauses || 0, typed: !!r.typed };
      track("roleplay_turn", { personaId: persona.id });
      conv.history.push(m);
      addBubble(m);
      if (r.interrupted) toast(`${persona.name} te interrumpe`);
      aiTurn();
    },
  });

  async function finish() {
    if (conv.finishing) return;
    stopSpeaking();
    const userTurns = conv.history.filter((m) => m.who === "user");
    if (userTurns.length < 2 && !confirm("Has hablado muy poco: la valoración será poco fiable. ¿Valorar igualmente?")) return;
    // cerrar la conversación: nada que llegue tarde (grabadora, IA) entra ya en el historial
    conv.finishing = true; conv.ended = true;
    if (recorder?.recording) recorder.stop();
    const history = [...conv.history];
    conv.history = history;
    if (opts.onFinish) return opts.onFinish(history);
    root.innerHTML = `${sessionBar(ctx)}<div class="card">${spinner("Preparando tu valoración… (~20 s)")}</div>`;
    let fb;
    try {
      if (aiOn()) fb = await ai("roleplay_feedback", { persona, level, history: conv.history, targets: (opts.targets || []).map((t) => ({ en: t.en, es: t.es })) });
      if (!ok()) { if (fb) saveRec(fb); return; } // guarda la valoración aunque hayas salido
      else {
        const text = userTurns.map((m) => m.text).join(" ");
        const secs = userTurns.reduce((a, m) => a + (m.seconds || 0), 0);
        const h = heuristicEvaluate({ kind: "speaking", response: text, meta: { wpm: secs ? Math.round(text.split(/\s+/).length / (secs / 60)) : 0 } });
        fb = { summary_es: h.feedback_es + " (Valoración aproximada sin IA.)", cefr: h.cefr, scores: [{ register: persona.register, score: Math.round(h.score * 20) / 10, comment_es: "Estimación por rasgos del texto (vocabulario, conectores, ritmo)." }], errors: (h.corrections || []).map((c) => ({ original: c.original, correction: c.better, category: c.category || "other", explanation_es: c.why_es })), better_phrases: [], strengths_es: [], next_focus_es: "Activa la IA para recibir correcciones y frases alternativas." };
      }
    } catch (e) {
      if (!ok()) return;
      conv.finishing = false;
      root.innerHTML = `${sessionBar(ctx)}<div class="card notice bad">No se pudo valorar: ${esc(e.message)} <button class="btn" id="retry">Reintentar</button></div>`;
      root.querySelector("#retry").addEventListener("click", finish);
      return;
    }
    showFeedback(root, ctx, saveRec(fb));
  }
  function saveRec(fb) {
    // expresiones objetivo: detección local + valoración de la IA → avanzan, se reprograman antes o se corrigen
    let targets = [];
    if (opts.targets?.length) {
      const texts = conv.history.filter((m) => m.who === "user").map((m) => m.text);
      const merged = mergeUsage(opts.targets, detectUsage(opts.targets, texts), fb.target_usage || []);
      targets = applyTargetUsage(merged, opts.challenge ? "reto semanal" : "simulación");
    }
    const rec = { id: uid("rp"), date: today(), personaId: persona.id, personaName: persona.name, register: persona.register, pressure: persona.pressure, history: conv.history, feedback: fb, targets, challenge: !!opts.challenge, twist: opts.twist || [] };
    update((s) => { s.learn.roleplays.push(rec); if (s.learn.roleplays.length > 80) s.learn.roleplays = s.learn.roleplays.slice(-80); });
    logErrors(fb.errors, "simulación", persona.name);
    trackRoleplay(rec);
    return rec;
  }

  updCount();
  aiTurn();
}

// XP, evidencia de nivel y datos para misiones/insignias
export function trackRoleplay(rec) {
  const fb = rec.feedback;
  const users = rec.history.filter((m) => m.who === "user");
  const spoken = users.filter((m) => !m.typed && m.wpm);
  for (const t of rec.targets || []) {
    if (t.status === "used") track("target_used", { id: t.id });
    if (t.to > t.from) track("stage_up", { id: t.id, from: t.from, to: t.to, src: "roleplay" });
  }
  track("roleplay_done", {
    personaId: rec.personaId, personaName: rec.personaName, register: rec.register, pressure: rec.pressure,
    userTurns: users.length, longPauses: users.reduce((a, m) => a + (m.pauses || 0), 0), typed: users.some((m) => m.typed),
    scores: fb.scores, cefr: fb.cefr,
  });
  if (users.length >= 3 && !users.every((m) => m.typed)) addEvidence("speaking", cefrToScore(fb.cefr), { src: "roleplay", register: rec.register });
  for (const s of fb.scores || []) addEvidence("register", s.score, { register: s.register });
  if (spoken.length >= 2) addEvidence("fluency", Math.round(spoken.reduce((a, m) => a + m.wpm, 0) / spoken.length));
}

// ------------------------------------------------------------------ valoración
export function showFeedback(root, ctx, rec) {
  const fb = rec.feedback;
  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <small class="muted">${fmtDate(rec.date)} · ${esc(rec.personaName)}</small>
      <div class="row between"><h1 class="mt0">Valoración</h1><span class="section-chip">${esc(fb.cefr)}</span></div>
      <p>${esc(fb.summary_es)}</p>
      <div class="grid-3">${(fb.scores || []).map((s) => `<div class="stat"><b>${Math.round(s.score * 10) / 10}<small>/10</small></b><small>${esc(REGISTER_ES[s.register] || s.register)}</small><small class="text-2" style="text-align:left">${esc(s.comment_es)}</small></div>`).join("")}</div>
    </div>
    ${targetsHTML(rec)}
    ${fb.strengths_es?.length ? `<div class="card"><h3>💪 Lo que hiciste bien</h3><ul style="margin:0;padding-left:1.2rem">${fb.strengths_es.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>` : ""}
    ${fb.errors?.length ? `<div class="card stack"><h3>❌ Errores <small class="muted">(guardados en tu registro)</small></h3><ul class="list-clean">${fb.errors.map((e) => `<li class="en"><span class="strike">${esc(e.original)}</span> → <b class="good-ink">${esc(e.correction)}</b><br><small class="text-2">${esc(e.explanation_es)}</small></li>`).join("")}</ul></div>` : ""}
    ${fb.better_phrases?.length ? `<div class="card stack"><h3>✨ Frases más naturales</h3><ul class="list-clean">${fb.better_phrases.map((b, i) => `<li><small class="muted">Dijiste:</small> <span class="en" lang="en">${esc(b.you_said)}</span><br><b class="en" lang="en">${esc(b.natural)}</b> <button class="btn ghost" data-add="${i}">+ Repaso</button><br><small class="text-2">${esc(b.why_es)}</small></li>`).join("")}</ul></div>` : ""}
    ${fb.next_focus_es ? `<div class="card accent"><b>Próximo foco:</b> ${esc(fb.next_focus_es)}</div>` : ""}
    <details class="mb"><summary>Transcripción</summary><div class="chat mt1">${rec.history.map((m) => `<div class="bubble ${m.who === "ai" ? "ai" : "me"}"><span class="en" lang="en">${esc(m.text)}</span></div>`).join("")}</div></details>
    <div class="row mt2">${ctx ? `<button class="btn primary lg" id="done">Continuar sesión →</button>` : `<a class="btn primary" href="#/m/roleplay">Otra simulación</a>`}</div>`;
  bindSessionBar(root, ctx);
  root.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => {
    const p = fb.better_phrases[+b.dataset.add];
    addCustomCard(p.natural, `${p.why_es} (en lugar de «${p.you_said}»)`, rec.register);
    b.textContent = "✓"; b.disabled = true;
  }));
  root.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ roleplay: rec.id, scores: fb.scores, items: [
    ...(fb.errors || []).map(errorItem),
    ...(fb.better_phrases || []).map((b) => ({ ok: false, skill: "register", key: "skill:register", prompt: "Frase más natural", given: b.you_said, expected: b.natural, note_es: b.why_es })),
    ...(rec.targets || []).map((t) => ({ ok: t.status === "used", skill: "vocabulary", key: "expr:" + t.id, prompt: t.es || "", given: t.quote || (t.status === "not_used" ? "(no la usaste)" : ""), expected: t.en, note_es: t.comment_es || "" })),
  ] }));
}

function targetsHTML(rec) {
  const t = rec.targets || [];
  if (!t.length) return "";
  const group = (status, title, cls) => {
    const list = t.filter((x) => x.status === status);
    if (!list.length) return "";
    return `<div class="stack" style="gap:6px"><b class="${cls}">${title} (${list.length})</b><ul class="list-clean">${list.map((x) => `<li><b class="en" lang="en">${esc(x.en)}</b>${x.to !== x.from && x.to != null ? ` <span class="tag stage-${x.to}">${STAGES[x.from]?.icon || ""} → ${STAGES[x.to].icon} ${esc(STAGES[x.to].name)}</span>` : ""}<br><small class="text-2">${esc(x.es || "")}</small>${x.quote ? `<br><small class="muted">Dijiste: «<span class="en" lang="en">${esc(x.quote)}</span>»</small>` : ""}${x.comment_es ? `<br><small class="text-2">${esc(x.comment_es)}</small>` : ""}</li>`).join("")}</ul></div>`;
  };
  return `<div class="card stack"><h3 class="mt0">🎯 Expresiones objetivo</h3>
    <small class="muted">El personaje intentaba llevarte a usarlas. Las usadas avanzan de estado; las no usadas o mal usadas vuelven antes al repaso.</small>
    ${group("used", "✓ Las usaste", "good-ink")}${group("misused", "⚠ Las usaste mal o a medias", "bad-ink")}${group("not_used", "○ No las usaste", "muted")}</div>`;
}

export function renderPast(root, id) {
  const rec = learn().roleplays.find((r) => r.id === id);
  if (!rec) { location.hash = "#/m/roleplay"; return; }
  showFeedback(root, null, rec);
}
