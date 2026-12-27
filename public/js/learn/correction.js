// Bucle de corrección dentro de un ejercicio: cada envío se evalúa DESDE CERO (nunca contra el estado
// del primer intento) y luego se compara con el intento anterior para mostrar qué errores se han
// corregido, cuáles siguen y cuáles son nuevos. Historial «3 → 1 → 0» hasta resolverlo.
import { ai, aiOn } from "../ui.js";
import { align, tokens, diffHTML } from "./compare.js";

// Tramos de error a partir de la alineación palabra a palabra con la frase objetivo.
// Un error por palabra cambiada (las que faltan justo detrás se le suman), uno por bloque que falta
// y uno por bloque que sobra, para que el recuento refleje cada cosa que hay que arreglar.
function spans(a) {
  const out = [];
  let ri = 0, cur = null, prev = "";
  for (const o of a.ops) {
    if (o.op === "ok") { cur = null; prev = o.ref; ri++; continue; }
    if (o.op === "ins") {
      if (cur?.kind === "ins") cur.hyp.push(o.hyp);
      else out.push((cur = { kind: "ins", ref: [], hyp: [o.hyp], start: ri, end: ri, prev }));
    } else if (o.op === "del" && cur && cur.kind !== "ins") { cur.ref.push(o.ref); cur.end = ++ri; }
    else { out.push((cur = { kind: o.op, ref: [o.ref], hyp: o.op === "sub" ? [o.hyp] : [], start: ri, end: ri + 1, prev })); ri++; }
  }
  return out.map((s) => ({
    fragment: s.hyp.join(" "), fix: s.ref.join(" "), kind: s.kind, range: [s.start, s.end],
    issue_es: !s.hyp.length ? `Falta algo${s.prev ? ` después de «${s.prev}»` : " al principio"}.` : !s.ref.length ? `Sobra «${s.hyp.join(" ")}».` : `Revisa «${s.hyp.join(" ")}»: no es lo que va ahí.`,
  }));
}

// solapamiento de palabras (sin artículos): un error a medio corregir sigue siendo el mismo error
const ART = new Set(["a", "an", "the"]);
function overlap(x, y) {
  const A = new Set(tokens(x).filter((w) => !ART.has(w))), B = new Set(tokens(y).filter((w) => !ART.has(w)));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}
// ¿es el mismo error en dos intentos distintos?
function same(a, b) {
  if (a.range && b.range) {
    if (a.fragment && a.fragment === b.fragment && Math.abs(a.range[0] - b.range[0]) <= 1) return true; // la misma palabra en el mismo sitio
    if ((a.kind === "ins") !== (b.kind === "ins")) return false; // lo que sobra no es lo mismo que una palabra mal puesta
    return a.kind === "ins" ? a.range[0] === b.range[0] : a.range[0] < b.range[1] && b.range[0] < a.range[1];
  }
  // lo que escribió el alumno manda; la forma correcta solo cuando falta el fragmento (algo omitido)
  return (a.fragment && b.fragment ? overlap(a.fragment, b.fragment) : overlap(a.fix, b.fix)) >= 0.5;
}

/**
 * createCorrection({ target, intent, register, mode, pass, check })
 *  mode "judge": IA (o comparación local ≥ 85 % sin IA) · mode "exact": reproducir el objetivo (dictado, repetir)
 *  pass(alignment, meta): umbral de aprobado en modo exact · check(text, meta): evaluador propio → { errors }
 */
export function createCorrection({ target, intent = "", register = "", mode = "judge", pass, check }) {
  const attempts = [];

  async function evaluate(text, meta) {
    if (check) { const errors = await check(text, meta); return { errors, resolved: !errors.length }; }
    const a = align(target, text);
    const local = spans(a);
    if (mode === "exact") { const ok = !local.length || !!pass?.(a, meta); return { errors: ok ? [] : local, resolved: ok, diff: a }; }
    if (!local.length) return { errors: [], resolved: true, diff: a };
    if (aiOn()) {
      try {
        const j = await ai("judge", { intent, target, answer: text, register });
        let errors = (j.errors || []).filter((e) => e && (e.issue_es || e.fix));
        if (!errors.length && !j.acceptable) errors = [{ fragment: "", issue_es: j.feedback_es || "Todavía no suena correcto.", fix: j.natural_version || target }];
        return { errors, resolved: !errors.length, feedback_es: j.feedback_es, natural_version: j.natural_version, source: "ai" };
      } catch { /* cae a la comparación local */ }
    }
    const ok = a.similarity >= 0.85;
    return { errors: ok ? [] : local, resolved: ok, diff: a, source: "local" };
  }

  return {
    attempts,
    get last() { return attempts[attempts.length - 1]; },
    async submit(text, meta = {}) {
      const ev = await evaluate(text, meta);
      const prev = this.last;
      const errors = ev.errors.map((e) => ({ ...e, status: !prev ? "open" : prev.errors.some((p) => same(p, e)) ? "remaining" : "new" }));
      const fixed = prev ? prev.errors.filter((p) => !ev.errors.some((e) => same(p, e))) : [];
      const entry = { ...ev, text, errors, fixed, n: attempts.length + 1 };
      attempts.push(entry);
      return entry;
    },
    // Estado actual: historial de errores + lista (corregidos / siguen / nuevos). reveal = mostrar la forma correcta.
    html(esc, { reveal = false } = {}) {
      const e = this.last;
      if (!e) return "";
      const hist = attempts.map((x, i) => {
        const v = x.resolved ? "0 ✓" : String(x.errors.length);
        return i === attempts.length - 1 ? `<b>${v}</b>` : v;
      }).join(" → ");
      const trend = attempts.length > 1 ? (() => {
        const a = attempts[attempts.length - 2].errors.length, b = e.errors.length;
        return b < a ? ` <span class="w-ok">▼ vas mejorando</span>` : b > a ? ` <span class="w-sub">▲ han aparecido errores nuevos</span>` : ` <span class="muted">= mismo número de errores</span>`;
      })() : "";
      const frag = (x) => (x.fragment ? `<span class="en" lang="en">«${esc(x.fragment)}»</span> — ` : "");
      const fix = (x) => (reveal && x.fix ? ` → <b class="en" lang="en">${esc(x.fix)}</b>` : "");
      const label = { open: "•", remaining: "• Sigue:", new: "＋ Nuevo:" };
      return `<div class="stack" style="gap:6px">
        <div><small class="muted">Errores por intento:</small> ${hist}${trend}</div>
        ${e.fixed.length ? `<div>${e.fixed.map((x) => `<div class="w-ok">✓ Corregido: <s>${x.fragment ? esc(x.fragment) : esc(x.issue_es)}</s>${x.fix && x.fragment && !x.range ? ` → <span class="en" lang="en">${esc(x.fix)}</span>` : ""}</div>`).join("")}</div>` : ""}
        ${e.errors.length ? `<div>${e.errors.map((x) => `<div>${label[x.status]} ${frag(x)}${esc(x.issue_es || "")}${fix(x)}</div>`).join("")}</div>` : ""}
        ${e.diff && (mode === "exact" || e.source === "local") ? `<p class="en diff mt0" lang="en">${diffHTML(e.diff, esc)}</p>` : ""}
        ${e.feedback_es && !e.resolved ? `<small class="text-2">${esc(e.feedback_es)}</small>` : ""}
      </div>`;
    },
  };
}
