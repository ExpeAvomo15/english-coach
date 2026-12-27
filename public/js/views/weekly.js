// Resumen semanal (domingo, tras el reto): qué dominas ya, qué se te resiste y foco de la semana siguiente
import { getState, update } from "../store.js";
import { esc, spinner, sessionBar, bindSessionBar, alive, today } from "../ui.js";
import { learn } from "../learn/model.js";
import { weekKey, weekStart } from "../learn/progress.js";
import { weekExpressionReport, stageCounts } from "../learn/expressions.js";
import { STAGES } from "../learn/srs.js";
import { buildWeekly } from "./progress.js";

export function render(root, ctx) {
  learn();
  const ok = alive();
  const wk = weekKey();
  const from = weekStart();
  const rep = weekExpressionReport(from);
  const counts = stageCounts();
  const challenge = [...(getState().learn.roleplays || [])].reverse().find((r) => r.challenge && r.date >= from);
  const list = (a, empty) => (a.length ? `<ul class="list-clean">${a.map((x) => `<li><b class="en" lang="en">${esc(x.en)}</b> <small class="muted">· ${esc(x.stage)}${x.fails ? ` · ${x.fails} fallo${x.fails > 1 ? "s" : ""}` : ""}</small></li>`).join("")}</ul>` : `<p class="muted mt0">${empty}</p>`);
  const ch = challenge?.targets || [];

  root.innerHTML = `${sessionBar(ctx)}
    <div class="card stack">
      <small class="muted">Semana ${esc(wk)}</small>
      <h1 class="mt0">Resumen semanal</h1>
      <p class="text-2 mt0">${rep.worked} expresiones trabajadas esta semana${rep.advanced.length ? ` · ${rep.advanced.length} han subido de estado` : ""}.</p>
      <div class="stage-row">${STAGES.map((s, i) => `<div class="stage-cell stage-${i}"><b>${counts[i]}</b><small>${s.icon} ${esc(s.name)}</small></div>`).join("")}</div>
    </div>
    ${challenge ? `<div class="card stack"><h3 class="mt0">🏆 Reto semanal</h3>
      <p class="mt0">${esc(challenge.feedback?.summary_es || "")}</p>
      ${ch.length ? `<small class="text-2">Expresiones objetivo: <b>${ch.filter((t) => t.status === "used").length}</b> usadas · ${ch.filter((t) => t.status === "misused").length} mal usadas · ${ch.filter((t) => t.status === "not_used").length} sin usar.</small>` : ""}</div>` : ""}
    <div class="grid-2">
      <div class="card stack"><h3 class="mt0">✅ Ya dominas</h3>${list(rep.mastered, "Aún ninguna esta semana: llegan cuando las usas solas en una simulación.")}</div>
      <div class="card stack"><h3 class="mt0">🧗 Se te resiste</h3>${list(rep.resisting, "Nada se te ha atascado esta semana.")}</div>
    </div>
    <div class="card stack" id="focus">${spinner("Preparando el foco de la semana que viene…")}</div>
    ${ctx ? `<button class="btn primary lg" id="done">Terminar el reto semanal ✓</button>` : ""}`;
  bindSessionBar(root, ctx);
  root.querySelector("#done")?.addEventListener("click", () => ctx.onDone({ week: wk }));

  (async () => {
    let w = getState().learn.progress?.weekly?.[wk];
    if (!w || w.d !== today()) { try { w = await buildWeekly(wk); } catch { w = w || null; } }
    if (!ok()) return;
    const focus = [...rep.resisting.slice(0, 3).map((x) => `Recuperar «${x.en}»: volverá antes al repaso y como objetivo en las simulaciones.`), ...(w?.focus_es || [])].slice(0, 5);
    update((s) => { s.learn.progress.weekly[wk] = { ...(s.learn.progress.weekly[wk] || w || {}), expressions: rep, focus_expr: rep.resisting.slice(0, 3).map((x) => x.id) }; });
    const box = root.querySelector("#focus");
    if (!box) return;
    box.innerHTML = `<h3 class="mt0">🎯 Foco de la semana que viene</h3>
      ${w?.headline_es ? `<p class="mt0"><b>${esc(w.headline_es)}</b></p>` : ""}
      <ul style="margin:0;padding-left:1.2rem">${focus.map((x) => `<li>${esc(x)}</li>`).join("") || "<li>Mantener el ritmo: 10 minutos al día bastan.</li>"}</ul>
      ${w?.improved_es?.length ? `<details><summary>Lo que ha mejorado</summary><ul>${w.improved_es.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}`;
  })();
}
