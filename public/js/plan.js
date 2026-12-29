// Generador del plan de 6 meses (Base → Situaciones → Presión real), adaptado
// a los resultados por habilidad y a los minutos diarios disponibles.
import { SKILLS, levelLabel, clamp } from "./levels.js";

// Mejora esperada en 6 meses según los minutos al día (15 en 15, de 15 a 120)
const GAIN_BY_MIN = { 15: 0.35, 30: 0.55, 45: 0.75, 60: 0.9, 75: 1.05, 90: 1.2, 105: 1.33, 120: 1.45 };

const ACTIVITIES = {
  base: [
    { id: "shadow", skill: "listening", pri: 1.3, title: "Escucha activa + shadowing", desc: "Audio corto de tecnología o negocio (podcast/charla). Escucha, luego repite frase a frase imitando ritmo y entonación." },
    { id: "monologue", skill: "speaking", pri: 1.4, title: "Monólogo guiado grabado", desc: "Explica en voz alta 2 min un tema de tu trabajo (p. ej. «qué es un agente y cuándo no usarlo»). Escúchate y repite mejorando 1 cosa." },
    { id: "chunks", skill: "vocabulary", pri: 1.1, title: "Expresiones en contexto (repaso espaciado)", desc: "10 expresiones nuevas por semana (reuniones, small talk, debate técnico). Repaso diario y 1 frase propia por expresión." },
    { id: "grammar", skill: "grammar", pri: 0.8, title: "Gramática funcional", desc: "1 estructura por semana (condicionales, matizar, tiempos perfectos), practicada solo con frases sobre tu trabajo." },
    { id: "read", skill: "reading", pri: 0.8, title: "Lectura técnica / negocio", desc: "1 artículo, design doc o postmortem. Resume la postura del autor en 2 frases en inglés." },
    { id: "write", skill: "writing", pri: 0.8, title: "Escritura breve", desc: "Reescribe en inglés un mensaje real de tu día (Slack, correo) con la regla «conclusión primero»." },
  ],
  situaciones: [
    { id: "roleplay", skill: "speaking", pri: 1.5, title: "Roleplay del día", desc: "Lunes coloquial · martes reunión ejecutiva · miércoles debate técnico · jueves entrevista · viernes mixto. 5–10 min hablando sin parar." },
    { id: "meetings", skill: "listening", pri: 1.3, title: "Escucha de reuniones y debates reales", desc: "Paneles, earnings calls, charlas de arquitectura. Anota cómo discrepan, interrumpen y matizan." },
    { id: "phrasebank", skill: "vocabulary", pri: 1.1, title: "Banco de frases por situación", desc: "Negociar, discrepar con tacto, pedir aclaraciones, ganar tiempo, defender un trade-off. 5 frases/semana a automatizar." },
    { id: "star", skill: "speaking", pri: 1.0, title: "Historias STAR para entrevistas", desc: "Prepara y cuenta en voz alta 1 historia (Situation, Task, Action, Result) por semana; cronométrala en 2 min." },
    { id: "execwrite", skill: "writing", pri: 0.8, title: "Escritura ejecutiva", desc: "Propuesta de 5 líneas o respuesta a un directivo: contexto, recomendación, riesgo, siguiente paso." },
    { id: "readcrit", skill: "reading", pri: 0.7, title: "Lectura crítica", desc: "RFCs, papers aplicados, notas de regulación bancaria sobre IA. Identifica supuestos y objeciones." },
    { id: "grammar2", skill: "grammar", pri: 0.6, title: "Precisión en contexto", desc: "Revisa tus errores recurrentes de la semana y practica la versión correcta en voz alta." },
  ],
  presion: [
    { id: "sim", skill: "speaking", pri: 1.6, title: "Simulación a velocidad real", desc: "Reunión, negociación o debate de arquitectura con interrupciones y preguntas difíciles. Sin preparar." },
    { id: "fastlisten", skill: "listening", pri: 1.3, title: "Escucha rápida y con ruido", desc: "Audio a 1.1–1.25x, varios hablantes, acentos distintos. Resume en voz alta lo que se decidió." },
    { id: "interview", skill: "speaking", pri: 1.1, title: "Entrevista completa", desc: "Una vez por semana: entrevista de 30 min (behavioral + system design de IA). Como candidato y como entrevistador." },
    { id: "native", skill: "speaking", pri: 1.0, title: "Conversación con personas reales", desc: "Meetups, tándem o tutor 1–2 veces por semana: lo que no se entrena con IA (humor, ritmo, solapamientos)." },
    { id: "idioms", skill: "vocabulary", pri: 0.9, title: "Expresiones de alto nivel", desc: "Idioms de negocio, humor y understatement; úsalos en las simulaciones de la semana." },
    { id: "review", skill: "writing", pri: 0.7, title: "Revisión de errores", desc: "Repasa el registro de correcciones y reescribe tus 5 errores más frecuentes." },
    { id: "readfast", skill: "reading", pri: 0.6, title: "Lectura rápida", desc: "Escanea un documento largo en 5 min y explica sus 3 ideas clave." },
  ],
};

function skillWeights(skills) {
  const scores = Object.values(skills).map((s) => s.score);
  const max = Math.max(...scores);
  const w = {};
  for (const k of Object.keys(SKILLS)) w[k] = 1 + clamp(max - (skills[k]?.score ?? max), 0, 2) * 0.55;
  return w;
}

function dailyBlocks(phaseKey, minutes, weights) {
  const k = minutes <= 30 ? 3 : minutes <= 60 ? 4 : minutes <= 90 ? 5 : 6;
  const acts = ACTIVITIES[phaseKey]
    .map((a) => ({ ...a, w: a.pri * weights[a.skill] }))
    .sort((a, b) => b.w - a.w)
    .slice(0, k);
  if (!acts.some((a) => a.skill === "speaking")) acts[acts.length - 1] = { ...ACTIVITIES[phaseKey].find((a) => a.skill === "speaking"), w: 1 };
  const total = acts.reduce((s, a) => s + a.w, 0);
  let blocks = acts.map((a) => ({ ...a, min: Math.max(5, Math.round((a.w / total) * minutes / 5) * 5) }));
  // ajustar para que sume exactamente
  let diff = minutes - blocks.reduce((s, b) => s + b.min, 0);
  let i = 0;
  while (diff !== 0 && i < 50) {
    const b = blocks[i % blocks.length];
    if (diff > 0) { b.min += 5; diff -= 5; } else if (b.min > 5) { b.min -= 5; diff += 5; }
    i++;
  }
  return blocks.map(({ id, title, desc, min, skill }) => ({ id, title, desc, min, skill }));
}

function addMonths(date, m) {
  // fechas locales a mediodía (evita saltos por horario de verano) y sin desbordar fin de mes
  const d = new Date(date + "T12:00:00");
  const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + m);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.toLocaleDateString("sv-SE");
}

export function generatePlan(test, minutesPerDay) {
  const weights = skillWeights(test.skills);
  const g = test.global;
  const highFactor = g >= 4 ? 0.55 : g >= 3.3 ? 0.8 : 1;
  const gain = (GAIN_BY_MIN[minutesPerDay] || 0.9) * highFactor;
  const target = clamp(g + gain, g, 5.2);
  const sorted = Object.entries(test.skills).sort((a, b) => a[1].score - b[1].score);
  const weakest = sorted.slice(0, 2).map(([k]) => k);
  const strongest = sorted[sorted.length - 1][0];
  const oralGap = (test.skills.listening.score + test.skills.reading.score) / 2 - test.skills.speaking.score;

  const startingPoint = {
    global: g,
    label: levelLabel(g).text,
    headline: `Empiezas en ${levelLabel(g).text}. Con ${minutesPerDay} min/día, un objetivo realista a 6 meses es ${levelLabel(target).text} global, con la expresión oral como prioridad.`,
    notes: [
      oralGap > 0.4
        ? "Entiendes bastante más de lo que produces: el cuello de botella es automatizar la expresión oral, no aprender más reglas."
        : "Tu comprensión y tu producción están equilibradas: avanza en ambas a la vez con práctica situacional.",
      `Prioridad inicial: ${weakest.map((k) => SKILLS[k].name.toLowerCase()).join(" y ")}.`,
      `Apóyate en tu punto fuerte (${SKILLS[strongest].name.toLowerCase()}) como fuente de input.`,
    ],
  };

  const regFocus = {
    base: "Coloquial y técnico explicativo (explicar lo que haces con claridad).",
    situaciones: "Ejecutivo (reuniones, propuestas, negociar, discrepar con tacto) y técnico senior (defender decisiones).",
    presion: "Los tres registros a velocidad real, más entrevistas completas.",
  };

  const phases = [
    {
      key: "base", name: "Base", months: "Meses 1–2", from: test.date, to: addMonths(test.date, 2),
      goal: "Automatizar el inglés de alta frecuencia: entender a velocidad natural y hablar 2 minutos seguidos sin bloquearte.",
      register: regFocus.base,
      outcomes: [
        "Presentarte y explicar tu trabajo (IA y agentes en banca) en 2 minutos fluidos.",
        "Small talk de networking: 10 aperturas y 10 respuestas automatizadas.",
        "Seguir una charla técnica en inglés sin subtítulos captando las ideas clave.",
        "Corregir tus 5 errores recurrentes detectados en la prueba.",
      ],
      daily: dailyBlocks("base", minutesPerDay, weights),
    },
    {
      key: "situaciones", name: "Situaciones", months: "Meses 3–4", from: addMonths(test.date, 2), to: addMonths(test.date, 4),
      goal: "Dominar las situaciones concretas de tu trabajo: reuniones con directivos, debates de arquitectura y entrevistas.",
      register: regFocus.situaciones,
      outcomes: [
        "Discrepar con tacto y proponer alternativas en una reunión ejecutiva.",
        "Defender un trade-off técnico (p. ej. RAG vs fine-tuning, coste vs latencia) ante objeciones.",
        "Contar 6 historias STAR de entrevista con naturalidad.",
        "Escribir propuestas ejecutivas de 5 líneas sin revisar con traductor.",
      ],
      daily: dailyBlocks("situaciones", minutesPerDay, weights),
    },
    {
      key: "presion", name: "Presión real", months: "Meses 5–6", from: addMonths(test.date, 4), to: addMonths(test.date, 6),
      goal: "Rendir bajo presión: velocidad nativa, interrupciones, humor, preguntas difíciles e interlocutores reales.",
      register: regFocus.presion,
      outcomes: [
        "Entrevista completa de 45 min en inglés (behavioral + diseño de sistemas de IA).",
        "Liderar 15 min de una reunión de arquitectura con ingenieros senior.",
        "Seguir conversaciones informales de grupo con humor y habla rápida.",
        "Entrevistar tú a un candidato en inglés.",
      ],
      daily: dailyBlocks("presion", minutesPerDay, weights),
    },
  ];

  const weekly = [
    { day: "Lunes", focus: "Coloquial", detail: "Small talk, networking, anécdotas, humor." },
    { day: "Martes", focus: "Ejecutivo", detail: "Propuestas, negociación, discrepar con tacto, ser conciso." },
    { day: "Miércoles", focus: "Técnico senior", detail: "Arquitectura de agentes, LLMs, evals, MLOps, trade-offs." },
    { day: "Jueves", focus: "Entrevistas", detail: "Preguntas behavioral, STAR, system design." },
    { day: "Viernes", focus: "Mixto + repaso", detail: "Recupera lo más difícil de la semana y revisa errores." },
    { day: "Fin de semana", focus: "Opcional (ligero)", detail: "Series, podcasts o una conversación real. Sin presión." },
  ];

  const retests = [1, 2, 3, 4, 5, 6].map((m) => addMonths(test.date, m));

  return {
    generatedAt: new Date().toISOString(),
    fromTestId: test.id,
    minutesPerDay,
    start: { global: g, label: levelLabel(g).text },
    target: { global: target, label: levelLabel(target).text },
    startingPoint,
    phases,
    weekly,
    retests,
  };
}

// Plan solo recalculando la carga diaria (cuando cambian los minutos)
export function rescalePlan(plan, test, minutesPerDay) {
  return generatePlan(test, minutesPerDay);
}

// Actualiza un plan existente con una prueba nueva o con otros minutos/día SIN reiniciar
// el calendario: conserva fechas de fases, objetivo, ajustes y extensiones; recalcula la
// sesión tipo y el punto de partida con las debilidades actuales.
export function refreshPlan(oldPlan, test, minutesPerDay) {
  if (!oldPlan) return generatePlan(test, minutesPerDay);
  const fresh = generatePlan(test, minutesPerDay);
  return {
    ...oldPlan,
    minutesPerDay,
    generatedAt: fresh.generatedAt,
    fromTestId: test.id,
    current: { global: test.global, label: fresh.start.label, date: test.date },
    startingPoint: { ...fresh.startingPoint, headline: `Ahora estás en ${fresh.start.label} (prueba del ${test.date}). Con ${minutesPerDay} min/día, tu objetivo sigue siendo ${oldPlan.target.label}; el calendario se ajusta solo a tu ritmo.` },
    phases: oldPlan.phases.map((ph, i) => ({ ...ph, daily: fresh.phases[i].daily })),
    weekly: fresh.weekly,
  };
}
