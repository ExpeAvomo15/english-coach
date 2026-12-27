// Nota de cada sección (al terminarla) y resumen del día (al terminar todas).
import { esc, sayBtn, bindSayButtons, alive, aiOn, spinner } from "../ui.js";
import { todaySession, openSteps, liveSteps } from "../learn/session.js";
import { celebrate, phrase, once } from "../fun.js";
import { gradeLabel, gradeClass, SKILL_ES } from "../learn/grading.js";
import { ensureDayReview, localDayReview, savedReview, exerciseSize } from "../learn/daily.js";
import { skillProfile, skillName } from "../learn/profile.js";

const isEn = (t) => /[a-z]/i.test(t || "") && !/[áéíóúñ¿¡]/i.test(t || "") && !String(t).startsWith("(");
const scoreBadge = (s, big = false) => `<span class="score-badge ${gradeClass(s)} ${big ? "big" : ""}">${s == null ? "–" : String(s).replace(".", ",")}<small>${s == null ? "" : "/10"}</small></span>`;

function itemHTML(it) {
  return `<li class="stack" style="gap:4px">
    ${it.prompt ? `<small class="muted">${esc(it.prompt)}</small>` : ""}
    ${it.given ? `<span>${it.ok ? "" : `<small class="muted">Tú:</small> `}<span class="${it.ok ? "good-ink" : "strike"} ${isEn(it.given) ? "en" : ""}" lang="en">${esc(it.given)}</span></span>` : ""}
    ${!it.ok && it.expected ? `<span class="row" style="gap:6px;flex-wrap:nowrap"><span>→ <b class="good-ink en" lang="en">${esc(it.expected)}</b></span>${isEn(it.expected) ? sayBtn(it.expected) : ""}</span>` : ""}
    ${!it.ok && it.note_es ? `<small class="text-2">${esc(it.note_es)}</small>` : ""}
  </li>`;
}

// ------------------------------------------------------------------ nota de una sección
export function renderStep(root, stepId) {
  const s = todaySession();
  const step = s.steps.find((x) => x.id === stepId);
  if (!step || !step.done) { location.hash = "#/today"; return; }
  const g = step.grade;
  const next = openSteps(s)[0];
  const live = liveSteps(s);
  const items = g?.items || [];
  const wrong = items.filter((i) => !i.ok), right = items.filter((i) => i.ok);
  const bySkill = {};
  for (const i of wrong) bySkill[i.skill] = (bySkill[i.skill] || 0) + 1;
  root.innerHTML = `
    <div class="card stack">
      <small class="muted">Sección terminada · ${live.filter((x) => x.done).length}/${live.length} de hoy</small>
      <div class="progress"><div style="width:${(live.filter((x) => x.done).length / Math.max(1, live.length)) * 100}%"></div></div>
      <div class="row between" style="flex-wrap:nowrap;gap:16px">
        <div><h1 class="mt0">${esc(step.title)}</h1><p class="mt0"><b>${gradeLabel(g?.score)}</b>${items.length ? ` · ${g.ok} acierto${g.ok === 1 ? "" : "s"} · ${g.wrong} error${g.wrong === 1 ? "" : "es"}` : ""}</p></div>
        ${scoreBadge(g?.score, true)}
      </div>
      ${g?.note_es ? `<small class="muted">${esc(g.note_es)}</small>` : !g ? `<small class="muted">Esta sección no tiene nota${step.result?.manual ? " (la marcaste como hecha sin terminar el ejercicio)" : ""}.</small>` : ""}
      ${Object.keys(bySkill).length ? `<div class="row" style="gap:6px">${Object.entries(bySkill).map(([k, n]) => `<span class="tag">${esc(SKILL_ES[k] || k)}: ${n}</span>`).join("")}</div>` : ""}
    </div>
    ${wrong.length ? `<div class="card stack"><h3 class="mt0">❌ Correcciones (${wrong.length})</h3><ul class="list-clean report-list">${wrong.map(itemHTML).join("")}</ul>
      <small class="muted">Lo que falles hoy entra en tu práctica de refuerzo de mañana.</small></div>` : items.length ? `<div class="notice good">Sin errores en esta sección. 👏</div>` : ""}
    ${right.length ? `<details class="card"><summary><b>✅ Aciertos (${right.length})</b></summary><ul class="list-clean report-list mt1">${right.map(itemHTML).join("")}</ul></details>` : ""}
    <div class="row mt2">
      ${next ? `<a class="btn primary lg" href="#/today/${next.id}">Siguiente: ${esc(next.title)} →</a>` : `<a class="btn primary lg" href="#/today">Ver resumen del día →</a>`}
      <a class="btn ghost" href="#/today">Volver a la sesión</a>
    </div>`;
  bindSayButtons(root);
  // refuerzo positivo al cerrar la sección (una vez)
  if (once(`step-${s.date}-${step.id}`)) {
    const sc = g?.score;
    if (sc == null) celebrate({ emoji: "✅", title: "¡Sección hecha!", msg: next ? `Siguiente: ${next.title}` : "¡Era la última!", big: false, confetti: false, sound: "ok", ms: 1800 });
    else if (sc >= 7.5) celebrate({ emoji: sc >= 9 ? "🌟" : "🎉", title: phrase("sectionGreat"), msg: `${String(sc).replace(".", ",")}/10 en ${step.title}`, big: sc >= 9 });
    else if (sc >= 5) celebrate({ emoji: "💪", title: phrase("sectionGood"), msg: `${String(sc).replace(".", ",")}/10 · ${g.wrong ? `${g.wrong} cosas que mañana reforzamos` : "sin errores"}`, big: false, confetti: false, sound: "ok", ms: 2600 });
    else celebrate({ emoji: "🌱", title: phrase("sectionLow"), msg: "Los fallos de hoy ya están en tu refuerzo de mañana. Así es como se aprende.", big: false, confetti: false, sound: null, ms: 3200 });
  }
}

// ------------------------------------------------------------------ resumen del día
function summaryHTML(rev, { loading = false } = {}) {
  const pts = rev.weakPoints || [];
  const size = exerciseSize();
  return `
    <div class="card stack">
      <div class="row between" style="flex-wrap:nowrap;gap:16px">
        <div><small class="muted">Resumen del día</small><h2 class="mt0">${rev.score == null ? "Sesión completada" : gradeLabel(rev.score)}</h2>
          <p class="mt0">${rev.totals.ok} aciertos · ${rev.totals.wrong} errores</p></div>
        ${scoreBadge(rev.score, true)}
      </div>
      ${rev.headline_es ? `<p class="mt0"><b>${esc(rev.headline_es)}</b></p>` : ""}
      <ul class="list-clean">${rev.sections.map((s) => `<li class="row between"><a href="#/today/${s.id}/nota">${esc(s.title)}</a><span class="row" style="gap:6px">${s.ok + s.wrong ? `<small class="muted">${s.ok}✓ ${s.wrong}✗</small>` : ""}${scoreBadge(s.score)}</span></li>`).join("")}</ul>
      <small class="muted">Pulsa una sección para ver sus correcciones.</small>
    </div>
    ${pts.length ? `<div class="card stack"><h3 class="mt0">🎯 Puntos a reforzar</h3>
      ${pts.map((p, i) => `<div class="stack" style="gap:4px">
        <b>${i + 1}. ${esc(p.title_es)} <small class="muted">· ${esc(SKILL_ES[p.skill] || p.skill)}${p.count > 1 ? ` · ${p.count} fallos` : ""}</small></b>
        ${p.why_es ? `<small class="text-2">${esc(p.why_es)}</small>` : ""}
        ${p.tip_es ? `<small>💡 ${esc(p.tip_es)}</small>` : ""}
        ${p.examples?.[0]?.given && p.examples[0].expected ? `<small><span class="strike en" lang="en">${esc(p.examples[0].given)}</span> → <b class="good-ink en" lang="en">${esc(p.examples[0].expected)}</b></small>` : ""}
      </div>`).join("")}
      <div class="notice info">Mañana, antes de la sesión, tendrás una práctica de refuerzo (~${size.minutes} min) que mezcla audio, vocabulario, gramática y habla sobre estos puntos.</div>
    </div>` : `<div class="notice good">Hoy no quedan puntos flojos claros. Mañana la sesión sube un poco la exigencia.</div>`}
    <div class="card stack"><h3 class="mt0">📌 Recomendaciones</h3>
      ${loading ? spinner("Afinando el análisis…") : ""}
      <ul style="margin:0;padding-left:1.2rem">${(rev.recommendations_es || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    </div>
    ${profileHTML()}`;
}

export function profileHTML() {
  const p = skillProfile();
  return `<div class="card stack"><h3 class="mt0">🧭 Cómo se adaptan tus sesiones</h3>
    <small class="muted">Según tu prueba de nivel, tus notas de los últimos 14 días y tus errores recurrentes. Más barra = más tiempo en tus sesiones.</small>
    ${p.sorted.map((k) => { const s = p.skills[k]; return `<div class="row between" style="flex-wrap:nowrap;gap:10px"><small style="min-width:170px">${esc(skillName(k))}</small><div class="progress" style="flex:1"><div style="width:${Math.round(s.need * 100)}%"></div></div><small class="muted" style="min-width:64px;text-align:right">${s.perf == null ? "sin datos" : String(s.perf).replace(".", ",") + "/10"}</small></div>`; }).join("")}
  </div>`;
}

export function mountDaySummary(box, d) {
  const ok = alive();
  const cur = savedReview(d);
  const local = cur || localDayReview(d);
  box.innerHTML = summaryHTML(local, { loading: aiOn() && local.source !== "ai" });
  ensureDayReview(d).then((rev) => { if (ok() && box.isConnected) box.innerHTML = summaryHTML(rev); }).catch(() => { if (ok() && box.isConnected) box.innerHTML = summaryHTML(local); });
}
