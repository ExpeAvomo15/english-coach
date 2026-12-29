// Jefe final de cada fase: una conversación completa evaluada por IA con criterios explícitos.
// Superarlo desbloquea la siguiente fase (y el plan se recoloca).
import { esc, ai, aiOn, spinner, fmtDate, toast, alive } from "../ui.js";
import { learn, globalLevel, addCustomCard } from "../learn/model.js";
import { logErrors } from "../learn/errors.js";
import { bossStatus, recordBoss, BOSSES, PHASES, progress } from "../learn/progress.js";
import { conversation } from "./roleplay.js";
import { getAIStatus } from "../evaluator.js";

const PHASE_ES = { base: "Base", situaciones: "Situaciones", presion: "Presión real" };

export function render(root) {
  learn();
  const st = bossStatus();
  const b = st.boss;
  const all = progress().bosses;
  const curIdx = PHASES.indexOf(st.key);
  root.innerHTML = `
    <div class="card stack">
      <small class="muted">Fase actual: ${esc(PHASE_ES[st.key])}</small>
      <h1 class="mt0">🏰 ${esc(b.title)}</h1>
      <p class="text-2 mt0">${esc(b.desc)}</p>
      <div class="notice info"><b>Para superarlo:</b> nota global ≥ ${b.passMark}/10 y ningún criterio por debajo de 5. Nivel orientativo: ${esc(b.targetCefr)}.<br>
        <b>Criterios:</b> ${b.criteria.map(esc).join(" · ")}</div>
      ${st.passed ? `<div class="notice good">✓ Ya lo superaste. Puedes repetirlo para practicar; no cambia tu fase.</div>` : st.recommended ? `<div class="notice warn">Tu fase termina pronto: buen momento para intentarlo.</div>` : `<div class="notice info">Puedes intentarlo cuando quieras. Si lo superas antes de tiempo, empiezas la siguiente fase antes y el plan se recoloca.</div>`}
      ${aiOn() ? "" : `<div class="notice bad">El jefe final necesita la IA para evaluarse con justicia. ${esc(getAIStatus().reason || "")}</div>`}
      <div class="row"><button class="btn primary lg" id="go" ${aiOn() ? "" : "disabled"}>Enfrentarse (${b.turns} intervenciones, ~${Math.round(b.turns * 1.4)} min)</button></div>
      <small class="muted">Consejo: usa auriculares, busca un sitio tranquilo y no leas notas. Igual que en la vida real.</small>
    </div>
    ${all.length ? `<div class="card"><h3>Intentos</h3><table class="tbl"><thead><tr><th>Fecha</th><th>Fase</th><th class="num">Nota</th><th>MCER</th><th>Resultado</th></tr></thead><tbody>${[...all].reverse().map((a) => `<tr><td>${fmtDate(a.d)}</td><td>${esc(PHASE_ES[a.phase])}</td><td class="num">${a.overall?.toFixed?.(1) ?? "–"}</td><td>${esc(a.cefr || "")}</td><td>${a.passed ? "✅ superado" : "—"}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <div class="card"><h3>Los tres jefes</h3><ol style="margin:0;padding-left:1.2rem">${PHASES.map((k, i) => `<li class="${i < curIdx ? "muted" : ""}"><b>${esc(BOSSES[k].title)}</b>${i > curIdx ? " 🔒" : i < curIdx ? " ✓" : " ← ahora"}</li>`).join("")}</ol></div>`;
  root.querySelector("#go").addEventListener("click", () => fight(root, st.key));
}

function fight(root, key) {
  const b = BOSSES[key];
  conversation(root, null, b.persona, {
    maxTurns: b.turns, showText: false, autoListen: true,
    onFinish: (history) => evaluate(root, b, history, key),
  });
}

async function evaluate(root, b, history, key) {
  const ok = alive();
  root.innerHTML = `<div class="card">${spinner("El tribunal está evaluando tu conversación… (~30 s)")}</div>`;
  let r;
  try {
    r = await ai("boss_eval", { title: b.title, targetCefr: b.targetCefr, passMark: b.passMark, criteria: b.criteria, persona: b.persona, level: globalLevel(), history });
  } catch (e) {
    if (!ok()) return;
    root.innerHTML = `<div class="card notice bad">No se pudo evaluar: ${esc(e.message)}. La conversación no se ha perdido: <button class="btn" id="retry">Reintentar evaluación</button></div>`;
    root.querySelector("#retry").addEventListener("click", () => evaluate(root, b, history, key));
    return;
  }
  // la regla de aprobado se aplica también aquí, por si el modelo no la respeta
  const passed = !!r.passed && r.overall >= b.passMark && r.criteria.length > 0 && r.criteria.every((c) => c.score >= 5);
  logErrors(r.errors, "jefe final", b.title);
  recordBoss({ ...r, passed }, key); // se registra aunque hayas salido de la pantalla
  if (ok()) result(root, b, { ...r, passed });
}

function result(root, b, r) {
  root.innerHTML = `
    <div class="card stack center ${r.passed ? "accent" : ""}" style="padding:28px 20px">
      <div style="font-size:3rem">${r.passed ? "🏆" : "🛡️"}</div>
      <h1 class="mt0">${r.passed ? "¡Jefe final superado!" : "Esta vez no, pero estás cerca"}</h1>
      <div class="row" style="justify-content:center;gap:10px"><span class="lvl-big">${r.overall.toFixed(1)}</span><span class="muted">/10 · ${esc(r.cefr)}</span></div>
      <p class="text-2">${esc(r.summary_es)}</p>
      ${r.passed ? `<p><b>Nueva fase desbloqueada.</b> Tu plan y tus sesiones diarias se han actualizado.</p>` : `<p class="text-2">Necesitas ${b.passMark}/10 y ningún criterio por debajo de 5. Trabaja los puntos de abajo unos días y vuelve a intentarlo.</p>`}
    </div>
    <div class="card stack"><h3>Criterios</h3>${r.criteria.map((c) => `<div><div class="row between"><b>${esc(c.name_es)}</b><span class="${c.score < 5 ? "bad-ink" : ""}">${c.score.toFixed(1)}</span></div><div class="progress"><div style="width:${c.score * 10}%"></div></div><small class="text-2">${esc(c.comment_es)}</small></div>`).join("")}</div>
    <div class="card"><h3>🎯 Qué mejorar</h3><ul style="margin:0;padding-left:1.2rem">${r.to_improve_es.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
    ${r.errors?.length ? `<div class="card"><h3>❌ Errores <small class="muted">(guardados en tu registro)</small></h3><ul class="list-clean">${r.errors.map((e) => `<li class="en"><span class="strike">${esc(e.original)}</span> → <b class="good-ink">${esc(e.correction)}</b><br><small class="text-2">${esc(e.explanation_es)}</small></li>`).join("")}</ul></div>` : ""}
    ${r.better_phrases?.length ? `<div class="card"><h3>✨ Frases más naturales</h3><ul class="list-clean">${r.better_phrases.map((p, i) => `<li><small class="muted">Dijiste:</small> <span class="en">${esc(p.you_said)}</span><br><b class="en">${esc(p.natural)}</b> <button class="btn ghost" data-add="${i}">+ Repaso</button><br><small class="text-2">${esc(p.why_es)}</small></li>`).join("")}</ul></div>` : ""}
    <div class="row"><a class="btn primary" href="#/progress">Ver mi progreso</a><a class="btn" href="#/boss">Volver</a></div>`;
  root.querySelectorAll("[data-add]").forEach((btn) => btn.addEventListener("click", () => {
    const p = r.better_phrases[+btn.dataset.add];
    addCustomCard(p.natural, `${p.why_es} (en lugar de «${p.you_said}»)`, b.persona.register);
    btn.textContent = "✓"; btn.disabled = true; toast("Añadida al repaso");
  }));
}
