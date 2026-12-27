// Escala interna continua: 1 = A2 · 2 = B1 · 3 = B2 · 4 = C1 · 5 = C2 (0.5 ≈ A1)
export const LEVELS = ["A2", "B1", "B2", "C1", "C2"];

export const SKILLS = {
  listening:  { name: "Comprensión auditiva",  short: "Escucha",     weight: 0.22, icon: "🎧" },
  speaking:   { name: "Expresión oral",        short: "Habla",       weight: 0.24, icon: "🗣️" },
  reading:    { name: "Comprensión lectora",   short: "Lectura",     weight: 0.14, icon: "📄" },
  vocabulary: { name: "Vocabulario y expresiones", short: "Vocabulario", weight: 0.16, icon: "💬" },
  grammar:    { name: "Gramática en contexto", short: "Gramática",   weight: 0.10, icon: "🧩" },
  writing:    { name: "Expresión escrita",     short: "Escritura",   weight: 0.14, icon: "✍️" },
};

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function levelOf(score) {
  const idx = clamp(Math.round(score), 1, 5);
  return LEVELS[idx - 1];
}

// Subnivel: bajo / medio / alto dentro de la banda
export function levelLabel(score) {
  if (score < 0.75) return { level: "A2", sub: "bajo", text: "A2 bajo (≈A1)" };
  const idx = clamp(Math.round(score), 1, 5);
  const frac = score - idx;
  const sub = frac < -0.17 ? "bajo" : frac > 0.17 ? "alto" : "medio";
  const level = LEVELS[idx - 1];
  return { level, sub, text: `${level} ${sub}` };
}

// "B2.1 / B2.2" estilo compacto
export function levelCode(score) {
  const { level, sub } = levelLabel(score);
  return level + (sub === "bajo" ? "−" : sub === "alto" ? "+" : "");
}

export function cefrToScore(cefr) {
  const map = { A1: 0.5, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };
  return map[cefr] ?? 3;
}

export function weightedGlobal(skills) {
  let sum = 0, w = 0;
  for (const [k, meta] of Object.entries(SKILLS)) {
    if (skills[k]?.score != null) { sum += skills[k].score * meta.weight; w += meta.weight; }
  }
  return w ? sum / w : 0;
}

// Posición 0–100% en la barra A2..C2 (0.5 → 0%, 5.5 → 100%)
export function pct(score) { return clamp(((score - 0.5) / 5) * 100, 0, 100); }

export const REGISTER_ES = { coloquial: "Coloquial", ejecutivo: "Ejecutivo", tecnico: "Técnico", entrevista: "Entrevista" };
