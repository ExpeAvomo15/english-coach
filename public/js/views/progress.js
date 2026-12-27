// Panel de progreso: nivel ligado al MCER, XP, racha con comodines, mapa de 6 meses,
// jefe final, misiones, resumen semanal, evolución por habilidad y registro, insignias.
import { getState, update } from "../store.js";
import { esc, ai, aiOn, spinner, fmtDate, today } from "../ui.js";
import { learn } from "../learn/model.js";
import {
  progress, appLevel, xpTotals, streakInfo, weekMissions, missionProgress, BADGES, bossStatus, PHASES,
  weekKey, weekStart, addDays, daysBetween, weekStats, prevWeekKey, recalibrate, isActiveDay,
} from "../learn/progress.js";
import { ERROR_CATEGORIES } from "../learn/taxonomy.js";
import { stagesHTML, historyHTML } from "./today.js";
import { LEVELS, levelLabel, REGISTER_ES, SKILLS } from "../levels.js";

const PHASE_ES = { base: "Base", situaciones: "Situaciones", presion: "Presión real" };

export function render(root) {
  learn();
  const p = progress();
  const lv = appLevel();
  const xp = xpTotals();
  const st = streakInfo();
  const plan = getState().plan;
  const boss = bossStatus();
  const missions = weekMissions();

  root.innerHTML = `
    <div class="grid-2">
      <div class="card stack">
        <small class="muted">Tu nivel en la app</small>
        ${lv ? `<div class="row" style="gap:10px;align-items:baseline"><span class="lvl-big">${esc(lv.label)}</span><span class="muted">nivel ${lv.n} de 15</span></div>
          <div class="progress"><div style="width:${Math.round(lv.into * 100)}%"></div></div>
          <small class="text-2">Medido en tu última prueba: <b>${esc(levelLabel(lv.measured).text)}</b>. ${lv.evidenceCount >= 5 ? `Tu práctica del último mes apunta a <b>${esc(levelLabel(lv.practice).text)}</b>.` : "Con más práctica evaluada, el nivel se afinará."} ${lv.capped ? "Para subir más, confírmalo en la prueba mensual o en un jefe final." : ""}</small>`
          : `<p>Haz la prueba de nivel para empezar.</p><a class="btn primary" href="#/test">Hacer la prueba</a>`}
      </div>
      <div class="card stack">
        <div class="row between"><div><small class="muted">Racha</small><div class="lvl-big">🔥 ${st.days}</div></div>
          <div class="center"><small class="muted">Comodines esta semana</small><div style="font-size:1.4rem">${"❄️".repeat(st.freezesLeft)}${"<span style='opacity:.25'>❄️</span>".repeat(2 - st.freezesLeft)}</div></div></div>
        <small class="text-2">${st.activeToday ? "Hoy ya cuenta ✓" : "Hoy aún no cuenta: con 10 minutos basta."} Si un día no puedes, se usa un comodín solo (2 por semana).</small>
        <div class="row between"><span><b>${xp.total.toLocaleString("es-ES")}</b> XP <small class="muted">· ${xp.week} esta semana</small></span><small class="muted">${Math.round(xp.speakingShare * 100)} % hablando</small></div>
      </div>
    </div>

    ${plan ? `<div class="card stack"><div class="row between"><h2 class="mt0">Tu recorrido</h2><small class="muted">${fmtDate(plan.phases[0].from)} → ${fmtDate(plan.phases.at(-1).to)}</small></div>${mapSVG(plan, boss)}</div>` : ""}

    ${plan ? `<div class="card stack ${boss.passed ? "" : boss.recommended ? "accent" : ""}">
      <div class="row between"><h2 class="mt0">🏰 ${esc(boss.boss.title)}</h2>${boss.passed ? `<span class="tag good-tag">superado</span>` : boss.daysLeft != null ? `<span class="tag">${boss.daysLeft > 0 ? `faltan ${boss.daysLeft} días` : "pendiente"}</span>` : ""}</div>
      <p class="text-2 mt0">${esc(boss.boss.desc)}</p>
      <a class="btn ${boss.recommended && !boss.passed ? "primary" : ""}" href="#/boss">${boss.passed ? "Ver resultado" : boss.attempts.length ? `Volver a intentarlo (${boss.attempts.length} intento${boss.attempts.length > 1 ? "s" : ""})` : "Ver el reto"}</a>
    </div>` : ""}

    <div class="card stack">
      <div class="row between"><h2 class="mt0">Misiones de la semana</h2><small class="muted">${weekKey()}</small></div>
      ${missions.map((m) => { const n = Math.min(missionProgress(m), m.goal); return `<div class="mission ${m.done ? "done" : ""}">
        <div class="row between" style="flex-wrap:nowrap"><span>${m.done ? "✅" : "🎯"} ${esc(m.title)}</span><small class="muted">+${m.xp} XP</small></div>
        <div class="progress"><div style="width:${(n / m.goal) * 100}%"></div></div><small class="muted">${n}/${m.goal}</small></div>`; }).join("")}
      <small class="muted">Las misiones se ajustan a tus minutos al día y nunca exigen practicar los 7 días.</small>
    </div>

    ${stagesHTML()}
    ${historyHTML()}

    <div class="card stack" id="weekly"></div>

    <div class="card stack">
      <h2 class="mt0">Evolución por habilidad</h2>
      <small class="muted">Medias semanales de lo que la IA y los ejercicios han medido al practicar (últimas 12 semanas).</small>
      ${skillCharts()}
    </div>
    <div class="card stack">
      <h2 class="mt0">Evolución por registro</h2>
      <small class="muted">Nota media (0–10) en simulaciones por registro.</small>
      ${registerCharts()}
    </div>

    <div class="grid-2">
      <a class="card tile" href="#/recording"><span style="font-size:1.5rem">🎙️</span><b>Grabación mensual</b><small class="muted">${p.recordings.length ? `${p.recordings.length} grabación${p.recordings.length > 1 ? "es" : ""} · última ${fmtDate(p.recordings.at(-1).d)}` : "La misma tarea cada mes para escuchar tu evolución"}</small>${recordingDue() ? `<span class="tag hot" style="align-self:flex-start">toca este mes</span>` : ""}</a>
      <a class="card tile" href="#/history"><span style="font-size:1.5rem">📊</span><b>Pruebas de nivel</b><small class="muted">${getState().tests.length} prueba${getState().tests.length === 1 ? "" : "s"} · comparativa mes a mes</small>${testDue() ? `<span class="tag hot" style="align-self:flex-start">toca repetirla</span>` : ""}</a>
    </div>

    <div class="card stack">
      <h2 class="mt0">Insignias <small class="muted">${Object.keys(p.badges).length}/${BADGES.length}</small></h2>
      <div class="badges">${BADGES.map((b) => `<div class="badge ${p.badges[b.id] ? "on" : ""}" title="${esc(b.desc)}"><span>${b.icon}</span><b>${esc(b.name)}</b><small>${p.badges[b.id] ? fmtDate(p.badges[b.id]) : esc(b.desc)}</small></div>`).join("")}</div>
    </div>

    ${p.planLog.length ? `<div class="card stack"><h2 class="mt0">Ajustes automáticos del plan</h2><ul class="list-clean">${[...p.planLog].reverse().slice(0, 10).map((l) => `<li><small class="muted">${fmtDate(l.d)}</small><br>${esc(l.msg)}</li>`).join("")}</ul></div>` : ""}`;

  weeklyCard(root.querySelector("#weekly"));
}

export const recordingDue = () => !progress().recordings.some((r) => r.d.slice(0, 7) === today().slice(0, 7));
export const testDue = () => { const t = getState().tests.at(-1); return !!t && daysBetween(t.date, today()) >= 28; };

// ------------------------------------------------------------------ mapa del recorrido
function mapSVG(plan, boss) {
  const W = 340, rowH = 96, padX = 26;
  const t = today();
  const rows = plan.phases.map((ph, r) => {
    const weeks = Math.max(1, Math.ceil(daysBetween(ph.from, ph.to) / 7));
    const y = 30 + r * rowH;
    const ltr = r % 2 === 0;
    const nodes = Array.from({ length: weeks }, (_, i) => {
      const from = addDays(ph.from, i * 7), to = addDays(from, 6);
      let active = 0; for (let k = 0; k < 7; k++) if (isActiveDay(addDays(from, k))) active++;
      const frac = weeks === 1 ? 0.5 : i / (weeks - 1);
      const x = ltr ? padX + frac * (W - 2 * padX - 30) : W - padX - 30 - frac * (W - 2 * padX - 30);
      return { x, y, from, to, active, now: t >= from && t <= to, past: to < t };
    });
    const bx = ltr ? W - padX : padX;
    return { ph, nodes, y, bx, ltr };
  });
  let path = "";
  rows.forEach((r, i) => {
    const pts = r.nodes.map((n) => `${n.x},${n.y}`);
    path += (i ? " L" : "M") + pts.join(" L") + ` L${r.bx},${r.y}`;
    if (i < rows.length - 1) path += ` C${r.bx + (r.ltr ? 22 : -22)},${r.y} ${r.bx + (r.ltr ? 22 : -22)},${rows[i + 1].y} ${rows[i + 1].ltr ? padX : W - padX - 30},${rows[i + 1].y}`;
  });
  const passed = (k) => progress().bosses.some((b) => b.phase === k && b.passed);
  const H = 30 + rows.length * rowH - 30;
  return `<svg class="map" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Mapa del plan de 6 meses">
    <path d="${path}" fill="none" stroke="var(--border)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 6"/>
    ${rows.map((r) => `
      <text x="${r.ltr ? padX - 6 : W - padX + 6}" y="${r.y - 16}" text-anchor="${r.ltr ? "start" : "end"}" class="map-lbl">${esc(PHASE_ES[r.ph.key])} · ${esc(r.ph.months)}</text>
      ${r.nodes.map((n) => `<g><circle cx="${n.x}" cy="${n.y}" r="${n.now ? 8 : 5.5}" fill="${n.past || n.now ? (n.active >= 3 ? "var(--accent)" : n.active ? "var(--accent-2)" : "var(--surface)") : "var(--surface)"}" stroke="${n.past || n.now ? "var(--accent)" : "var(--border)"}" stroke-width="2"/>
        <title>Semana del ${fmtDate(n.from)}: ${n.past || n.now ? `${n.active} días de práctica` : "futura"}</title></g>
        ${n.now ? `<text x="${n.x}" y="${n.y + 24}" text-anchor="middle" class="map-you">Estás aquí</text>` : ""}`).join("")}
      <g><text x="${r.bx}" y="${r.y + 7}" text-anchor="middle" font-size="20">${passed(r.ph.key) ? "🏆" : "🏰"}</text><title>Jefe final: ${passed(r.ph.key) ? "superado" : "pendiente"}</title></g>`).join("")}
  </svg>
  <div class="row" style="gap:14px;font-size:.8rem"><span><span class="dot" style="background:var(--accent)"></span> semana con 3+ días</span><span><span class="dot" style="background:var(--accent-2)"></span> 1–2 días</span><span><span class="dot" style="background:var(--surface);border:2px solid var(--accent)"></span> sin práctica</span><span>🏰 jefe final</span></div>`;
}

// ------------------------------------------------------------------ gráficas
const WEEKS = 12;
function weekBuckets() {
  const start = addDays(weekStart(), -7 * (WEEKS - 1));
  return Array.from({ length: WEEKS }, (_, i) => { const from = addDays(start, i * 7); return { from, to: addDays(from, 6) }; });
}
function seriesFromEvidence(filter) {
  const ev = progress().evidence.filter(filter);
  return weekBuckets().map((b) => {
    const v = ev.filter((e) => e.d >= b.from && e.d <= b.to).map((e) => e.score);
    return { x: b.from, y: v.length ? v.reduce((a, c) => a + c, 0) / v.length : null, n: v.length };
  });
}
function vocabSeries() {
  const cards = Object.values(learn().cards).filter((c) => c.kind === "chunk" || c.kind === "custom");
  return weekBuckets().map((b) => ({ x: b.from, y: cards.filter((c) => (c.history || []).filter((h) => h.d <= b.to && h.g >= 2).length >= 2).length, n: 1 }));
}

function lineChart(pts, { min, max, fmt = (v) => v.toFixed(1), ticks = [], label }) {
  const W = 300, H = 120, L = 34, R = 8, T = 10, B = 20;
  const xs = (i) => L + (i * (W - L - R)) / (pts.length - 1);
  const ys = (v) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);
  const valid = pts.map((p, i) => ({ ...p, i })).filter((p) => p.y != null);
  let d = "", prev = null;
  for (const p of valid) { d += (prev != null && p.i === prev + 1 ? " L" : " M") + `${xs(p.i)},${ys(p.y)}`; prev = p.i; }
  const last = valid.at(-1);
  return `<figure class="chart-card"><figcaption><b>${esc(label)}</b>${last ? ` <span class="muted">· ${esc(fmt(last.y))}</span>` : ""}</figcaption>
    <svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(label)}">
      ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${ys(t.v)}" y2="${ys(t.v)}" stroke="var(--border)" stroke-width="1"/><text x="${L - 4}" y="${ys(t.v) + 4}" text-anchor="end">${esc(t.l)}</text>`).join("")}
      <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${valid.map((p) => `<g><circle cx="${xs(p.i)}" cy="${ys(p.y)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/><circle cx="${xs(p.i)}" cy="${ys(p.y)}" r="12" fill="transparent"><title>Semana del ${fmtDate(p.x)}: ${fmt(p.y)}${p.n > 1 ? ` (${p.n} mediciones)` : ""}</title></circle></g>`).join("")}
      <text x="${L}" y="${H - 4}">${new Date(pts[0].x).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}</text>
      <text x="${W - R}" y="${H - 4}" text-anchor="end">esta semana</text>
    </svg>
    ${valid.length ? "" : `<small class="muted">Aún sin datos</small>`}</figure>`;
}
const CEFR_TICKS = [1, 2, 3, 4, 5].map((v) => ({ v, l: LEVELS[v - 1] }));
function skillCharts() {
  const lvFmt = (v) => levelLabel(v).text;
  return `<div class="charts">
    ${lineChart(seriesFromEvidence((e) => e.skill === "listening"), { min: 0.5, max: 5.5, fmt: lvFmt, ticks: CEFR_TICKS, label: "🎧 Escucha" })}
    ${lineChart(seriesFromEvidence((e) => e.skill === "speaking"), { min: 0.5, max: 5.5, fmt: lvFmt, ticks: CEFR_TICKS, label: "🗣️ Habla" })}
    ${lineChart(vocabSeries(), { min: 0, max: Math.max(20, ...vocabSeries().map((p) => p.y)), fmt: (v) => `${Math.round(v)} frases`, ticks: [], label: "💬 Vocabulario (frases dominadas)" })}
    ${lineChart(seriesFromEvidence((e) => e.skill === "fluency"), { min: 60, max: 180, fmt: (v) => `${Math.round(v)} ppm`, ticks: [{ v: 100, l: "100" }, { v: 140, l: "140" }], label: "⏩ Fluidez (palabras/min)" })}
  </div>`;
}
function registerCharts() {
  return `<div class="charts three">${["coloquial", "ejecutivo", "tecnico"].map((r) => lineChart(seriesFromEvidence((e) => e.skill === "register" && e.register === r), { min: 0, max: 10, fmt: (v) => v.toFixed(1) + "/10", ticks: [{ v: 5, l: "5" }, { v: 8, l: "8" }], label: REGISTER_ES[r] })).join("")}</div>`;
}

// ------------------------------------------------------------------ resumen semanal
async function weeklyCard(el) {
  const p = progress();
  const prev = prevWeekKey();
  const cached = p.weekly[prev];
  const stats = weekStats(prev);
  const hadActivity = stats.minutes > 0 || stats.xp > 0;
  const cur = weekStats(weekKey());
  el.innerHTML = `<div class="row between"><h2 class="mt0">Resumen semanal</h2><small class="muted">semana del ${fmtDate(stats.from)}</small></div>
    <div class="grid-3"><div class="stat"><b>${cur.minutes}</b><small>min esta semana</small></div><div class="stat"><b>${cur.activeDays}/7</b><small>días activos</small></div><div class="stat"><b>${cur.xp}</b><small>XP esta semana</small></div></div>
    <div id="wsum"></div>`;
  const box = el.querySelector("#wsum");
  if (cached) { box.innerHTML = summaryHTML(cached); return; }
  if (!hadActivity) { box.innerHTML = `<p class="muted">El resumen de la semana pasada aparecerá aquí cuando tengas una semana completa de práctica.</p>`; return; }
  box.innerHTML = `<button class="btn primary" id="gen">Generar el resumen de la semana pasada</button>`;
  box.querySelector("#gen").addEventListener("click", async () => {
    box.innerHTML = spinner("Analizando tu semana…");
    const out = await buildWeekly(prev);
    box.innerHTML = summaryHTML(out);
  });
}

export async function buildWeekly(wk) {
  const stats = { thisWeek: weekStats(wk), previousWeek: weekStats(weekKey(addDays(weekStartFromStats(wk), -3))) };
  let out;
  if (aiOn()) {
    try { out = { ...(await ai("weekly_summary", { week: wk, stats })), source: "claude" }; } catch { out = null; }
  }
  if (!out) out = ruleWeekly(stats);
  update((s) => { s.learn.progress.weekly[wk] = { ...out, d: today() }; });
  recalibrate("weekly");
  return out;
}
const weekStartFromStats = (wk) => weekStats(wk).from;

function ruleWeekly({ thisWeek: a, previousWeek: b }) {
  const improved = [], persistent = [], focus = [];
  const cmp = (x, y, name, fmt) => { if (x != null && y != null && x > y + 0.05) improved.push(`${name}: ${fmt(y)} → ${fmt(x)}`); };
  cmp(a.speakingLevel, b.speakingLevel, "Habla", (v) => levelLabel(v).text);
  cmp(a.listeningLevel, b.listeningLevel, "Escucha", (v) => levelLabel(v).text);
  cmp(a.wpm, b.wpm, "Fluidez", (v) => Math.round(v) + " ppm");
  if (a.activeDays > b.activeDays) improved.push(`Más constancia: ${a.activeDays} días activos (antes ${b.activeDays}).`);
  if (!improved.length && a.minutes) improved.push(`Has practicado ${a.minutes} minutos en ${a.activeDays} días.`);
  const cats = Object.entries(a.errorsByCategory).sort((x, y) => y[1].count - x[1].count).slice(0, 2);
  cats.forEach(([k, v]) => persistent.push(`${ERROR_CATEGORIES[k] || k}: ${v.count} veces (p. ej. ${v.examples[0]})`));
  if (cats.length) focus.push(`Ejercicios de «${ERROR_CATEGORIES[cats[0][0]]}» en el repaso final de cada día.`);
  const regs = Object.entries(a.registers).filter(([, v]) => v != null).sort((x, y) => x[1] - y[1]);
  if (regs.length) focus.push(`Una simulación extra de registro ${REGISTER_ES[regs[0][0]].toLowerCase()} (tu nota más baja: ${regs[0][1]}/10).`);
  if (a.activeDays < 4) focus.push("Objetivo pequeño: 4 días de práctica, aunque sean de 10 minutos.");
  return { headline_es: a.activeDays >= 4 ? "Buena semana de constancia." : "Semana irregular: es normal, retomamos con algo pequeño.", improved_es: improved, persistent_es: persistent, focus_es: focus.slice(0, 3), focus_skills: [], source: "rules" };
}

function summaryHTML(w) {
  const list = (a) => (a?.length ? `<ul style="margin:.3rem 0 0;padding-left:1.2rem">${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted mt0">—</p>`);
  return `<p class="mt1"><b>${esc(w.headline_es)}</b></p>
    <div class="grid-3">
      <div><b>📈 Has mejorado</b>${list(w.improved_es)}</div>
      <div><b>🔁 Persiste</b>${list(w.persistent_es)}</div>
      <div><b>🎯 Foco próxima semana</b>${list(w.focus_es)}</div>
    </div>${w.source === "rules" ? `<small class="muted">Resumen por reglas (sin IA).</small>` : ""}`;
}

export { PHASES, SKILLS };
