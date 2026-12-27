// Panel de práctica libre: acceso directo a los 7 módulos
import { esc } from "../ui.js";
import { learn, dueCards, minutesPerDay } from "../learn/model.js";
import { activePatterns } from "../learn/errors.js";
import { NEW_PER_DAY } from "../learn/srs.js";
import { MODULES } from "./today.js";
import { levelLabel } from "../levels.js";

export function render(root) {
  const L = learn();
  const due = dueCards(NEW_PER_DAY[minutesPerDay()] || 8).length;
  const badge = {
    listening: `Nivel ${levelLabel(L.listen.level).text}`,
    reallisten: `${Object.keys(L.contentDone).length} escuchados`,
    shadowing: `${L.shadow.history.length} repeticiones`,
    chunks: `${Object.values(L.cards).filter((c) => c.kind === "chunk").length} en repaso`,
    review: due ? `${due} pendientes` : "al día",
    roleplay: `${L.roleplays.length} hechas`,
    drills: `${activePatterns().length} patrones activos`,
    scripts: `${Object.keys(L.scripts).length} guiones`,
    reading: L.read ? `Nivel ${levelLabel(L.read.level).text}` : "nuevo",
  };
  const order = ["roleplay", "shadowing", "listening", "reading", "reallisten", "chunks", "review", "scripts", "drills"];
  root.innerHTML = `
    <div class="card stack">
      <h1 class="mt0">Práctica libre</h1>
      <p class="text-2 mt0">Todos los módulos, para cuando quieras practicar algo concreto fuera de la sesión diaria.</p>
    </div>
    <div class="grid-2">${order.map((k) => `<a class="card tile" href="#/m/${k === "drills" ? "errors" : k}">
      <div class="row between"><span style="font-size:1.6rem">${MODULES[k].icon}</span><span class="tag ${k === "review" && due ? "hot" : ""}">${esc(badge[k])}</span></div>
      <b>${esc(k === "drills" ? "Registro de errores" : MODULES[k].name)}</b><small class="muted">${esc(MODULES[k].desc)}</small></a>`).join("")}</div>`;
}
