// Comparación palabra a palabra entre un texto original y una transcripción.
const CONTRACTIONS = {
  "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are", "he's": "he is", "she's": "she is", "it's": "it is",
  "that's": "that is", "there's": "there is", "what's": "what is", "here's": "here is", "let's": "let us", "who's": "who is",
  "i've": "i have", "you've": "you have", "we've": "we have", "they've": "they have", "i'd": "i would", "you'd": "you would",
  "we'd": "we would", "they'd": "they would", "i'll": "i will", "you'll": "you will", "we'll": "we will", "it'll": "it will",
  "they'll": "they will", "don't": "do not", "doesn't": "does not", "didn't": "did not", "isn't": "is not", "aren't": "are not",
  "wasn't": "was not", "weren't": "were not", "won't": "will not", "wouldn't": "would not", "can't": "cannot", "couldn't": "could not",
  "shouldn't": "should not", "haven't": "have not", "hasn't": "has not", "hadn't": "had not", "gonna": "going to", "wanna": "want to",
  "gotta": "got to", "kinda": "kind of", "sorta": "sort of", "y'all": "you all", "ok": "okay", "can not": "cannot",
};
const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const STOP = new Set("a an the and or but so to of in on at for with by from as is are was were be been am i you we they he she it this that these those there here do does did have has had will would can could should may might must not no yes our your my their his her its me us them what which who when where why how if then than just very really also about into over up out".split(" "));

export function tokens(text) {
  let t = " " + String(text || "").toLowerCase().replace(/[’`]/g, "'").replace(/\[[^\]]*\]/g, " ").replace(/…|\.\.\./g, " ") + " ";
  t = t.replace(/(\d+)\s*%/g, "$1 percent");
  t = t.replace(/[^a-z0-9'\s-]/g, " ").replace(/-/g, " ");
  return t.split(/\s+/).filter(Boolean).flatMap((w) => {
    if (CONTRACTIONS[w]) return CONTRACTIONS[w].split(" ");
    if (/^\d+$/.test(w) && +w <= 20) return [NUM[+w]];
    return [w.replace(/^'+|'+$/g, "")];
  }).filter(Boolean);
}

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
// el reconocimiento de voz a veces escribe una palabra con una letra distinta
const close = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && lev(a, b) <= 1) || (a.length >= 4 && b.length >= 4 && a.replace(/s$/, "") === b.replace(/s$/, ""));

// Alineación por programación dinámica → [{op:'ok'|'sub'|'del'|'ins', ref, hyp}]
export function align(refText, hypText) {
  const R = tokens(refText), H = tokens(hypText);
  const m = R.length, n = H.length;
  const D = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) D[i][0] = i;
  for (let j = 0; j <= n; j++) D[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (close(R[i - 1], H[j - 1]) ? 0 : 1));
  }
  const ops = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (close(R[i - 1], H[j - 1]) ? 0 : 1)) {
      ops.push({ op: close(R[i - 1], H[j - 1]) ? "ok" : "sub", ref: R[i - 1], hyp: H[j - 1] }); i--; j--;
    } else if (i > 0 && D[i][j] === D[i - 1][j] + 1) { ops.push({ op: "del", ref: R[i - 1] }); i--; }
    else { ops.push({ op: "ins", hyp: H[j - 1] }); j--; }
  }
  ops.reverse();
  const ok = ops.filter((o) => o.op === "ok").length;
  return {
    ops, refCount: m, hypCount: n, ok,
    accuracy: m ? ok / m : 0,                       // % del original reproducido
    similarity: m + n ? (2 * ok) / (m + n) : 0,     // F1 entre original y transcripción
    missed: ops.filter((o) => o.op === "del" || o.op === "sub").map((o) => o.ref),
  };
}

export function diffHTML(result, esc) {
  return result.ops.map((o) => {
    if (o.op === "ok") return `<span class="w-ok">${esc(o.ref)}</span>`;
    if (o.op === "del") return `<span class="w-miss" title="No dicho">${esc(o.ref)}</span>`;
    if (o.op === "sub") return `<span class="w-sub" title="Dijiste: ${esc(o.hyp)}">${esc(o.ref)}</span>`;
    return `<span class="w-ins" title="Añadido">${esc(o.hyp)}</span>`;
  }).join(" ");
}

// Cobertura de palabras de contenido (para practicar un guion sin leerlo)
export function contentCoverage(refText, hypText) {
  const R = [...new Set(tokens(refText).filter((w) => !STOP.has(w) && w.length > 2))];
  const H = tokens(hypText);
  const hit = R.filter((w) => H.some((h) => close(w, h)));
  return { coverage: R.length ? hit.length / R.length : 0, missing: R.filter((w) => !hit.includes(w)) };
}
