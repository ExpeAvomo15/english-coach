// Módulo 3 · Banco de frases hechas (chunks) por situación
import { esc, sayBtn, bindSayButtons, sessionBar, bindSessionBar, mountRecorder, toast } from "../ui.js";
import { SITUATIONS, CHUNKS } from "../data/chunks.js";
import { learn, addChunkCards, hasCard, skillLevel } from "../learn/model.js";
import { align, diffHTML } from "../learn/compare.js";
import { track } from "../learn/progress.js";
import { REGISTER_ES } from "../levels.js";
import { stageOf } from "../learn/srs.js";
import { stageTag } from "./review.js";
import { cheer } from "../fun.js";

const LV = ["A2", "B1", "B2", "C1", "C2"];

export function render(root, ctx, param) {
  learn();
  if (ctx) return guided(root, ctx);
  if (param) return situation(root, param);
  let reg = "";
  const draw = () => {
    const sits = SITUATIONS.filter((s) => !reg || CHUNKS.some((c) => c.situation === s.key && c.register === reg));
    root.innerHTML = `
      <div class="card stack">
        <h1 class="mt0">Frases hechas</h1>
        <p class="text-2 mt0">Bloques de lenguaje listos para usar en cada situación. Escúchalos, mira el ejemplo y añádelos al repaso espaciado para poder decirlos sin pensar.</p>
        <div class="row" style="gap:6px">${["", "coloquial", "ejecutivo", "tecnico"].map((r) => `<button class="chip ${reg === r ? "on" : ""}" data-reg="${r}">${r ? REGISTER_ES[r] : "Todos"}</button>`).join("")}</div>
      </div>
      <div class="grid-2">${sits.map((s) => {
        const list = CHUNKS.filter((c) => c.situation === s.key);
        const inDeck = list.filter((c) => hasCard(c.id)).length;
        return `<a class="card tile" href="#/m/chunks/${s.key}"><div style="font-size:1.6rem">${s.icon}</div><b>${esc(s.name)}</b><small class="muted">${esc(s.desc)}</small><small class="muted mt1">${list.length} frases · ${inDeck} en repaso</small></a>`;
      }).join("")}</div>`;
    root.querySelectorAll("[data-reg]").forEach((b) => b.addEventListener("click", () => { reg = b.dataset.reg; draw(); }));
  };
  draw();
}

function chunkRow(c) {
  const inDeck = hasCard(c.id);
  return `<div class="card stack chunk">
    <div class="row between" style="flex-wrap:nowrap"><b class="en" lang="en" style="font-size:1.05rem">${esc(c.en)}</b>${sayBtn(c.en)}</div>
    <small class="text-2">${esc(c.es)}</small>
    <div class="row between" style="flex-wrap:nowrap"><i class="en text-2" lang="en">${esc(c.example)}</i>${sayBtn(c.example)}</div>
    <div class="row between"><span class="row" style="gap:6px"><span class="tag">${esc(REGISTER_ES[c.register])}</span><span class="tag">${LV[c.level - 1]}</span></span>
      <span class="row" style="gap:6px">${inDeck ? stageTag(stageOf(learn().cards["chunk:" + c.id])) : ""}<button class="btn ${inDeck ? "ghost" : ""}" data-add="${esc(c.id)}" ${inDeck ? "disabled" : ""}>${inDeck ? "✓ En repaso" : "+ Repaso"}</button></span></div>
  </div>`;
}

function situation(root, key) {
  const s = SITUATIONS.find((x) => x.key === key);
  if (!s) { location.hash = "#/m/chunks"; return; }
  const list = CHUNKS.filter((c) => c.situation === key).sort((a, b) => a.level - b.level);
  root.innerHTML = `
    <div class="card stack">
      <a href="#/m/chunks" class="muted" style="text-decoration:none">← Todas las situaciones</a>
      <h1 class="mt0">${s.icon} ${esc(s.name)}</h1>
      <p class="text-2 mt0">${esc(s.desc)}</p>
      <div class="row"><button class="btn primary" id="all">+ Añadir todas al repaso</button><button class="btn" id="shadow">🗣️ Shadowing de los ejemplos</button></div>
    </div>
    ${list.map(chunkRow).join("")}`;
  bindSayButtons(root);
  root.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => { addChunkCards([b.dataset.add]); b.textContent = "✓ En repaso"; b.disabled = true; b.classList.add("ghost"); }));
  root.querySelector("#all").addEventListener("click", () => {
    const n = addChunkCards(list.map((c) => c.id));
    toast(n ? `${n} frases añadidas al repaso` : "Ya estaban todas en el repaso");
    situation(root, key);
  });
  root.querySelector("#shadow").addEventListener("click", () => {
    sessionStorage.setItem("shadow-custom", JSON.stringify(list.map((c) => ({ id: c.id, text: c.example, context: c.es, register: c.register, level: c.level }))));
    location.hash = "#/m/shadowing";
  });
}

// Modo sesión: aprender N frases nuevas de una situación (escuchar → repetir → al repaso)
function guided(root, ctx) {
  const { situation: key, newCount = 5 } = ctx.params;
  const s = SITUATIONS.find((x) => x.key === key) || SITUATIONS[0];
  const lv = Math.round(skillLevel("vocabulary"));
  let list = CHUNKS.filter((c) => c.situation === s.key && !hasCard(c.id)).sort((a, b) => Math.abs(a.level - lv - 0.3) - Math.abs(b.level - lv - 0.3)).slice(0, newCount);
  if (!list.length) list = CHUNKS.filter((c) => c.situation === s.key).slice(0, newCount);
  let i = 0;
  const acc = {}; // mejor repetición de cada ejemplo
  const draw = () => {
    const c = list[i];
    root.innerHTML = `${sessionBar(ctx)}
      <div class="card stack">
        <div class="row between"><h2 class="mt0">${s.icon} ${esc(s.name)}</h2><small class="muted">Frase ${i + 1} de ${list.length}</small></div>
        <small class="text-2">${esc(c.es)}</small>
        <div class="row between" style="flex-wrap:nowrap"><b class="en prompt-en" lang="en">${esc(c.en)}</b>${sayBtn(c.en)}</div>
        <div class="row between" style="flex-wrap:nowrap"><i class="en text-2" lang="en">${esc(c.example)}</i>${sayBtn(c.example)}</div>
        <p class="muted mt0" style="font-size:.9rem">1) Escucha el ejemplo · 2) Repítelo en voz alta · 3) Inventa tu propia frase con este bloque.</p>
        <div id="rec"></div><div id="res"></div>
        <div class="row between"><span class="tag">${esc(REGISTER_ES[c.register])} · ${LV[c.level - 1]}</span><button class="btn primary" id="next">${i + 1 < list.length ? "Siguiente →" : "Terminar"}</button></div>
      </div>`;
    bindSessionBar(root, ctx);
    bindSayButtons(root);
    mountRecorder(root.querySelector("#rec"), {
      label: "🎙️ Repetir el ejemplo", maxSeconds: 30,
      onResult: (r) => {
        const a = align(c.example, r.text);
        if (a.accuracy >= (acc[c.id]?.acc ?? -1)) acc[c.id] = { acc: a.accuracy, said: r.text };
        cheer(a.accuracy >= 0.75);
        root.querySelector("#res").innerHTML = `<p class="mt1"><b>${Math.round(a.accuracy * 100)} %</b> del ejemplo reproducido</p><p class="en diff" lang="en">${diffHTML(a, esc)}</p>`;
      },
    });
    root.querySelector("#next").addEventListener("click", () => {
      addChunkCards([c.id]);
      track("chunk_learned", { id: c.id });
      if (i + 1 < list.length) { i++; draw(); }
      else ctx.onDone({ learned: list.map((x) => x.id), items: list.map((x) => {
        const t = acc[x.id];
        return { tried: !!t, acc: t?.acc ?? 0, ok: !!t && t.acc >= 0.75, skill: "vocabulary", key: "expr:chunk:" + x.id, prompt: x.es, given: t?.said || "(no lo repetiste en voz alta)", expected: x.example, note_es: t ? (t.acc >= 0.75 ? "" : "Repite el ejemplo completo: el bloque tiene que salirte de una pieza.") : "Sin repetirlo en voz alta no se fija igual." };
      }) });
    });
  };
  draw();
}
