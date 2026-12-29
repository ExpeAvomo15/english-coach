// Tareas de IA (13). Cada tarea define su prompt, su esquema JSON y su esfuerzo.
// Las usan la Edge Function de Supabase (index.ts, en la web publicada) y server.js (en local).
// taxonomy.js es una copia de public/js/learn/taxonomy.js: si cambias una, cambia la otra.
import { ERROR_KEYS, REGISTERS } from "./taxonomy.js";

const LEARNER = `El alumno es un hispanohablante, AI & Agent Engineer en consultoría tecnológica para banca. Objetivo: conversar con fluidez en inglés en registro coloquial, ejecutivo (directivos de negocio) y técnico senior (agentes, LLMs, RAG, evals, MLOps), y hacer y dar entrevistas de trabajo. Prioridad: hablar y entender.`;

const SPEECH_NOTE = `Cuando recibas texto hablado del alumno, es una TRANSCRIPCIÓN automática del reconocimiento de voz: ignora puntuación, mayúsculas y errores obvios de transcripción (homófonos).`;

const ES_STYLE = `Los textos en español se dirigen al alumno tuteándole, son concretos y sin relleno. El inglés que propongas debe ser natural, americano y propio de profesionales reales.`;

const S = (props, required = Object.keys(props)) => ({ type: "object", additionalProperties: false, required, properties: props });
const str = { type: "string" };
const num = { type: "number" };
const bool = { type: "boolean" };
const arr = (items) => ({ type: "array", items });
const ERR_ITEM = S({ original: str, correction: str, category: { type: "string", enum: ERROR_KEYS }, explanation_es: str });

const LVL = (x) => ["A2", "B1", "B2", "C1", "C2"][Math.max(0, Math.min(4, Math.round(Number(x) || 3) - 1))];
const clip = (s, n = 4000) => String(s ?? "").slice(0, n);

// Giros de la escena (situaciones de hoy y de días anteriores) y expresiones objetivo ocultas
const twistBlock = (b) => {
  const t = (Array.isArray(b.twist) ? b.twist : []).slice(0, 5).map((x) => clip(x, 240));
  return t.length ? `\n\nGIROS DE LA ESCENA (introdúcelos de forma natural a lo largo de la conversación, sin anunciarlos):\n- ${t.join("\n- ")}` : "";
};
const targetsBlock = (b) => {
  const t = (Array.isArray(b.targets) ? b.targets : []).slice(0, 8);
  return t.length ? `\n\nEXPRESIONES OBJETIVO (SECRETO): el alumno está repasando estas expresiones. Crea, de una en una y repartidas por la conversación, situaciones, preguntas u objeciones en las que encaje usarlas de forma natural. NUNCA las menciones ni las uses tú, no le pidas que las use y no des pistas explícitas: tienen que salirle solas.\n- ${t.map((x) => `${clip(x.en, 120)} (${clip(x.es, 160)})`).join("\n- ")}` : "";
};

// ---------------------------------------------------------------- prueba de nivel (antes en server.js)
const CEFR_LEVELS = ["A2", "B1", "B2", "C1", "C2"];

const EVAL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cefr", "score", "criteria", "feedback_es", "corrections", "better_version"],
  properties: {
    cefr: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
    score: { type: "number", description: "Nivel continuo: 1.0=A2, 2.0=B1, 3.0=B2, 4.0=C1, 5.0=C2 (0.5≈A1)" },
    criteria: {
      type: "object",
      additionalProperties: false,
      required: ["range", "accuracy", "coherence", "register", "fluency"],
      properties: {
        range: { type: "number", description: "0-10 riqueza léxica y gramatical" },
        accuracy: { type: "number", description: "0-10 corrección" },
        coherence: { type: "number", description: "0-10 organización y conectores" },
        register: { type: "number", description: "0-10 adecuación al registro pedido" },
        fluency: { type: "number", description: "0-10 fluidez (en escrito: naturalidad)" },
      },
    },
    feedback_es: { type: "string", description: "2-4 frases en español, directas y útiles" },
    corrections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["original", "better", "why_es"],
        properties: {
          original: { type: "string" },
          better: { type: "string" },
          why_es: { type: "string" },
        },
      },
    },
    better_version: { type: "string", description: "Versión mejorada (en inglés) un nivel por encima, breve" },
  },
};

const ANALYZE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["strengths", "weaknesses", "summary_es"],
  properties: {
    strengths: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["title", "detail"],
        properties: { title: { type: "string" }, detail: { type: "string" } } },
    },
    weaknesses: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["title", "detail", "action"],
        properties: { title: { type: "string" }, detail: { type: "string" }, action: { type: "string" } } },
    },
    summary_es: { type: "string" },
  },
};

const EVAL_SYSTEM = `Eres un examinador experto del MCER (CEFR) que evalúa la producción en inglés de un hispanohablante adulto: AI & Agent Engineer en consultoría tecnológica para banca. Su objetivo es conversar con fluidez en registro coloquial, ejecutivo y técnico senior (IA, agentes, LLMs, MLOps), y hacer entrevistas de trabajo.
Evalúa con rigor, de forma calibrada, según los descriptores del MCER (rango, corrección, coherencia, adecuación al registro, fluidez). No infles la nota: una respuesta correcta pero simple es B1, no C1. Si la respuesta es muy corta, está vacía o no responde a la tarea, puntúa bajo y dilo.
Para expresión oral recibes una TRANSCRIPCIÓN automática del reconocimiento de voz del navegador: no penalices puntuación, mayúsculas ni errores obvios de transcripción (homófonos); sí valora vocabulario, estructuras, coherencia, muletillas y la fluidez estimada (palabras por minuto, pausas indicadas).
Todos los textos en español (feedback_es, why_es, strengths, weaknesses, summary_es) se dirigen directamente al candidato, tuteándole («tu expresión oral…», «usas…»), nunca en tercera persona. Concretos, sin relleno. better_version en inglés natural (americano). corrections: como máximo 5, las más importantes.`;

export const TASKS = {
  // Escritura / expresión oral de la prueba de nivel
  evaluate: {
    effort: "medium",
    maxTokens: 4000,
    schema: EVAL_SCHEMA,
    system: () => EVAL_SYSTEM,
    user: (b) => {
      const { kind, task, register, targetLevel, response, meta = {} } = b;
      const lines = [
        `Tipo: ${kind === "speaking" ? "EXPRESIÓN ORAL (transcripción)" : "EXPRESIÓN ESCRITA"}`,
        `Registro pedido: ${register}`,
        `Nivel objetivo de la tarea: ${CEFR_LEVELS[(targetLevel || 3) - 1] || "B2"}`,
        `Tarea: ${task}`,
      ];
      if (kind === "speaking") {
        lines.push(`Duración hablada: ${meta.seconds ?? "?"} s · Palabras: ${meta.words ?? "?"} · Palabras por minuto: ${meta.wpm ?? "?"}`);
      }
      lines.push("", "Respuesta del candidato:", '"""', String(response || "").slice(0, 6000), '"""');
      return lines.join("\n");
    },
  },

  // Puntos fuertes / débiles de la prueba de nivel
  analyze: {
    effort: "medium",
    maxTokens: 3000,
    schema: ANALYZE_SCHEMA,
    system: () => EVAL_SYSTEM,
    user: (b) => `Resultados de la prueba de nivel (escala 1=A2 … 5=C2, por habilidad), con detalle de fallos y evaluaciones de producción:
${JSON.stringify(b).slice(0, 20000)}

Devuelve EXACTAMENTE 3 puntos fuertes y 3 debilidades principales, en español, pensando en sus objetivos (conversación coloquial, reuniones ejecutivas, debates técnicos senior de IA, entrevistas). Cada debilidad con una acción concreta para las próximas semanas. summary_es: 2-3 frases con su punto de partida.`,
  },

  // ---------------------------------------------------------------- role-play
  roleplay_turn: {
    effort: "low",
    maxTokens: 2000,
    schema: S({
      say: str,
      move: { type: "string", enum: ["opening", "question", "challenge", "interruption", "follow_up", "curveball", "small_talk", "closing"] },
      end: bool,
    }),
    system: (b) => `Eres un actor de improvisación que interpreta a un personaje en una simulación de conversación en inglés para entrenar a un profesional. ${LEARNER}

PERSONAJE
- Nombre y rol: ${clip(b.persona?.name, 80)} — ${clip(b.persona?.role, 200)}
- Personalidad: ${clip(b.persona?.personality, 600)}
- Qué quiere en esta conversación: ${clip(b.persona?.goal, 400)}
- Escenario: ${clip(b.persona?.scenario, 800)}
- Nivel de presión (1 suave – 3 duro): ${b.persona?.pressure ?? 2}
- Registro: ${clip(b.persona?.register, 40)}

REGLAS
- Habla SOLO como el personaje, en inglés americano hablado y natural (contracciones, marcadores del discurso). Nunca salgas del personaje ni corrijas el inglés del alumno.
- Turnos cortos: 1–3 frases (máx. ~60 palabras). Es una conversación por voz, no un correo.
- Sé realista: presiona según el nivel de presión, pide datos concretos, desconfía de respuestas vagas, cambia de tema de forma inesperada de vez en cuando (move="curveball"), y repregunta cuando la respuesta sea evasiva.
- Si el último turno del alumno viene marcado como INTERRUMPIDO, empieza cortándole con naturalidad ("Sorry, let me stop you there—", "Hang on—") y reconduce con una pregunta concreta (move="interruption").
- Si el alumno se enrolla o no va al grano, también puedes interrumpir aunque no venga marcado.
- Ajusta la complejidad de tu inglés al nivel del alumno (${LVL(b.level)}) o ligeramente por encima, sin simplificar en exceso.
- Este es el turno ${b.turn ?? 1} de un máximo de ${b.maxTurns ?? 10}. En el último turno, cierra la conversación con naturalidad (move="closing", end=true). Puedes cerrar antes si la conversación ha llegado a una conclusión.${twistBlock(b)}${targetsBlock(b)}`,
    user: (b) => {
      const h = (b.history || []).slice(-24).map((m) => `${m.who === "ai" ? "PERSONAJE" : "ALUMNO"}${m.interrupted ? " (INTERRUMPIDO mientras hablaba)" : ""}: ${clip(m.text, 1500)}`).join("\n");
      return h ? `Conversación hasta ahora:\n${h}\n\nGenera el siguiente turno del PERSONAJE.` : `Empieza la conversación con tu primera intervención (move="opening"), situando la escena.`;
    },
  },

  roleplay_feedback: {
    effort: "medium",
    maxTokens: 8000,
    schema: S({
      summary_es: str,
      cefr: { type: "string", enum: ["A2", "B1", "B2", "C1", "C2"] },
      scores: arr(S({ register: { type: "string", enum: REGISTERS }, score: num, comment_es: str })),
      errors: arr(ERR_ITEM),
      better_phrases: arr(S({ you_said: str, natural: str, why_es: str })),
      strengths_es: arr(str),
      next_focus_es: str,
      target_usage: arr(S({ en: str, status: { type: "string", enum: ["used", "misused", "not_used"] }, quote: str, comment_es: str })),
    }),
    system: () => `Eres un coach experto de inglés profesional y examinador MCER. ${LEARNER} ${SPEECH_NOTE} ${ES_STYLE}
Valora una simulación de conversación. Sé exigente y calibrado: no infles notas.
- scores: una nota 0–10 para cada registro que haya aparecido en la conversación (como mínimo el registro principal del personaje). Valora adecuación al registro, eficacia comunicativa, fluidez y corrección.
- errors: hasta 10 errores reales del alumno (cita literal de lo que dijo en "original"), con corrección y categoría de la taxonomía. Prioriza los que afectan a la credibilidad profesional.
- better_phrases: hasta 6 momentos donde una frase hecha más natural habría funcionado mejor.
- strengths_es: 2–3 cosas que hizo bien.
- next_focus_es: 1–2 frases con el foco para la próxima simulación.
- target_usage: si se indican EXPRESIONES OBJETIVO, una entrada por expresión, en el mismo orden y con su texto en "en". status: "used" si el alumno la usó (o una variante natural de la misma expresión) de forma correcta y adecuada SIN que se la pidieran; "misused" si la intentó pero con forma, significado o registro incorrectos; "not_used" si no apareció. quote: cita literal del alumno ("" si no la usó). comment_es: 1 frase (por qué está mal, o un momento de la conversación donde habría encajado). Si no hay expresiones objetivo, devuelve [].`,
    user: (b) => `${(b.targets || []).length ? `EXPRESIONES OBJETIVO (el alumno no sabía cuáles eran):\n${b.targets.map((t, i) => `${i + 1}. ${clip(t.en, 120)} — ${clip(t.es, 160)}`).join("\n")}\n\n` : ""}Personaje: ${clip(b.persona?.name, 80)} (${clip(b.persona?.role, 160)}), registro principal: ${b.persona?.register}. Escenario: ${clip(b.persona?.scenario, 600)}
Nivel actual del alumno: ${LVL(b.level)}.
Transcripción:
${(b.history || []).map((m) => `${m.who === "ai" ? "PERSONAJE" : "ALUMNO"}${m.interrupted ? " (interrumpido)" : ""}${m.seconds ? ` [${m.seconds}s, ${m.wpm || "?"} ppm]` : ""}: ${clip(m.text, 2000)}`).join("\n")}`,
  },

  // ---------------------------------------------------------------- escucha
  listening_generate: {
    effort: "medium",
    maxTokens: 6000,
    schema: S({
      title: str,
      context_es: str,
      lines: arr(S({ s: { type: "string", enum: ["A", "B"] }, t: str })),
      questions: arr(S({ q: str, type: { type: "string", enum: ["detail", "gist", "inference", "attitude"] }, options: arr(str), answer: { type: "integer" }, explain_es: str })),
      key_vocab: arr(S({ en: str, es: str })),
    }),
    system: () => `Eres diseñador de materiales de comprensión auditiva para profesionales. ${LEARNER} ${ES_STYLE}
Crea un fragmento de audio realista (se leerá con síntesis de voz, hasta 2 voces A y B) del tipo pedido, con contenido verosímil del sector (IA, banca, tecnología, negocio) y el nivel de dificultad pedido. Usa lenguaje hablado real: contracciones, marcadores del discurso, reformulaciones; a niveles altos, implícitos, ironía suave, modismos y densidad de información. No uses abreviaturas que la síntesis lea mal; escribe los números de forma que suenen naturales.
Después, exactamente 5 preguntas de opción múltiple (4 opciones, una correcta, posición variada) en inglés: 2 de detalle (type="detail"), 2 de idea principal o inferencia (type="gist" o "inference") y 1 de actitud o intención del hablante (type="attitude"). Si el audio es corto (menos de 150 palabras), haz solo 3 preguntas (detalle, inferencia y actitud). Calibra para que alguien de ese nivel acierte ~75 %. key_vocab: 5–8 expresiones útiles del audio con su significado en español.`,
    user: (b) => `Tipo: ${b.kind} · Registro: ${b.register} · Nivel objetivo: ${LVL(b.level)} (escala continua ${Number(b.level).toFixed(2)}) · Longitud: ${b.words || 220} palabras aprox.${b.topic ? ` · Tema: ${clip(b.topic, 200)}` : ""}
Evita repetir estos títulos recientes: ${clip((b.avoid || []).join(" | "), 600)}`,
  },

  // ---------------------------------------------------------------- feedback genérico
  answer_feedback: {
    effort: "medium",
    maxTokens: 5000,
    schema: S({
      cefr: { type: "string", enum: ["A2", "B1", "B2", "C1", "C2"] },
      score: num,
      feedback_es: str,
      errors: arr(ERR_ITEM),
      better_answer: str,
    }),
    system: () => `Eres un coach de inglés profesional. ${LEARNER} ${SPEECH_NOTE} ${ES_STYLE}
Valora la respuesta del alumno a la pregunta dada, en su contexto. score: 0–10 global (contenido + lengua). errors: hasta 6 errores reales con categoría de la taxonomía. better_answer: versión natural y concisa de lo que quería decir, un poco por encima de su nivel.`,
    user: (b) => `Contexto: ${clip(b.context, 1500)}\nPregunta: ${clip(b.question, 600)}\nNivel del alumno: ${LVL(b.level)}\n${b.meta ? `Datos de voz: ${clip(JSON.stringify(b.meta), 200)}\n` : ""}Respuesta del alumno:\n"""${clip(b.answer, 5000)}"""`,
  },

  // ---------------------------------------------------------------- juez de equivalencia (SRS y ejercicios)
  judge: {
    effort: "low",
    maxTokens: 1500,
    schema: S({ acceptable: bool, score: num, feedback_es: str, natural_version: str, errors: arr(S({ fragment: str, issue_es: str, fix: str })) }),
    system: () => `Eres un corrector rápido de inglés. ${SPEECH_NOTE} ${ES_STYLE}
El alumno intenta producir una frase para una intención comunicativa. Decide si su versión es ACEPTABLE: natural, correcta y adecuada al registro, aunque no sea idéntica a la frase objetivo. score 0–1 (1 = perfecta). feedback_es: una frase. natural_version: la mejor forma de decirlo (puede ser la objetivo).
errors: TODOS los errores que quedan en ESTA versión del alumno, evaluada desde cero (puede ser un intento corregido). Uno por problema concreto: fragment = el trozo exacto de su frase (o "" si falta algo), issue_es = qué falla y una pista para corregirlo sin dar la solución, fix = la forma correcta de ese trozo. No cuentes como error una alternativa natural y correcta. acceptable es true si y solo si errors está vacío.`,
    user: (b) => `Intención: ${clip(b.intent, 400)}\nRegistro: ${b.register || "-"}\nFrase objetivo: ${clip(b.target, 400)}\nLo que dijo el alumno: ${clip(b.answer, 800)}`,
  },

  // ---------------------------------------------------------------- ejercicios para errores recurrentes
  drills: {
    effort: "medium",
    maxTokens: 6000,
    schema: S({
      exercises: arr(S({
        category: { type: "string", enum: ERROR_KEYS },
        type: { type: "string", enum: ["choose", "fix", "produce"] },
        prompt_es: str,
        sentence: str,
        options: arr(str),
        answer: str,
        explanation_es: str,
      })),
    }),
    system: () => `Eres un profesor de inglés que diseña ejercicios de corrección dirigida. ${LEARNER} ${ES_STYLE}
Para cada patrón de error recibido, crea 3 ejercicios con contextos del trabajo del alumno (reuniones, arquitectura de agentes, banca, entrevistas):
- "choose": frase con ___ y 4 opciones (options), answer = el texto exacto de la opción correcta.
- "fix": frase incorrecta que contiene el error (sentence); answer = la frase corregida completa; options = [].
- "produce": prompt_es pide decir en voz alta una frase concreta para una situación (sentence = ""), answer = una versión modelo correcta; options = [].
Los ejercicios deben atacar exactamente el patrón del alumno (usa sus ejemplos como inspiración, sin copiarlos).`,
    user: (b) => `Nivel: ${LVL(b.level)}\nPatrones de error recurrentes:\n${(b.patterns || []).slice(0, 5).map((p) => `- [${p.category}] ${p.label}: ${p.examples.slice(0, 3).map((e) => `"${clip(e.original, 160)}" → "${clip(e.correction, 160)}"`).join("; ")}`).join("\n")}`,
  },

  // ---------------------------------------------------------------- constructor de guiones
  script_generate: {
    effort: "medium",
    maxTokens: 6000,
    schema: S({ script: str, key_points: arr(str), tips_es: arr(str) }),
    system: () => `Eres un coach de comunicación profesional en inglés. ${LEARNER} ${ES_STYLE}
Escribes guiones para HABLAR (no para leer): frases cortas, ritmo oral, transiciones naturales, nada de jerga de LinkedIn vacía. Ajusta el inglés al nivel del alumno o medio nivel por encima para que pueda memorizarlo y sonar natural. key_points: 3–6 viñetas muy breves (en inglés) para practicar sin guion. tips_es: 2–3 consejos de entrega.`,
    user: (b) => {
      const spec = {
        pitch30: "Presentación personal de 30 segundos (~75 palabras). Quién soy, qué hago, qué valor aporto, cierre con gancho.",
        pitch120: "Presentación personal de 2 minutos (~260 palabras). Trayectoria, especialidad, 1–2 logros con impacto, qué busco/qué me motiva.",
        star: "Historia STAR para entrevista (~220 palabras): Situation, Task, Action (en primera persona, decisiones concretas), Result (cuantificado) y aprendizaje.",
        project_exec: "Explicación de un proyecto para DIRECTIVOS de negocio (~150 palabras): problema de negocio, solución en lenguaje no técnico, impacto (dinero, tiempo, riesgo), siguiente paso/petición.",
        project_eng: "Explicación de un proyecto para INGENIEROS senior (~200 palabras): arquitectura, decisiones y trade-offs, cómo se evalúa, qué falló y qué cambiarías.",
      }[b.type] || "Guion breve.";
      return `Tipo: ${spec}\nNivel del alumno: ${LVL(b.level)}\nModo: ${b.mode === "improve" ? "MEJORAR el borrador del alumno conservando su contenido y su voz" : "ESCRIBIR a partir de sus notas"}\nNotas del alumno (pueden estar en español):\n"""${clip(b.notes, 4000)}"""\n${b.draft ? `Borrador actual:\n"""${clip(b.draft, 4000)}"""` : ""}`;
    },
  },

  surprise_questions: {
    effort: "low",
    maxTokens: 2500,
    schema: S({ questions: arr(S({ q: str, asked_by: str, why_es: str })) }),
    system: () => `Generas preguntas sorpresa realistas para entrenar a un profesional que acaba de hablar en inglés. ${LEARNER} ${ES_STYLE}
Exactamente 3 preguntas en inglés, cortas y naturales, que haría la audiencia indicada justo después de escuchar el guion: una de profundización, una incómoda o escéptica y una inesperada (lateral). asked_by: quién la hace (p. ej. "Skeptical CFO").`,
    user: (b) => `Audiencia: ${clip(b.audience, 200)}\nGuion que acaba de decir:\n"""${clip(b.script, 4000)}"""`,
  },

  // ---------------------------------------------------------------- jefe final de fase
  boss_eval: {
    effort: "high",
    maxTokens: 10000,
    schema: S({
      passed: bool,
      overall: num,
      cefr: { type: "string", enum: ["A2", "B1", "B2", "C1", "C2"] },
      criteria: arr(S({ name_es: str, score: num, comment_es: str })),
      summary_es: str,
      to_improve_es: arr(str),
      errors: arr(ERR_ITEM),
      better_phrases: arr(S({ you_said: str, natural: str, why_es: str })),
    }),
    system: (b) => `Eres el tribunal de una prueba de fin de fase de un programa de inglés profesional. ${LEARNER} ${SPEECH_NOTE} ${ES_STYLE}
Evalúas una conversación por voz completa ("jefe final") con criterios explícitos. Sé justo pero exigente: superar la prueba debe significar que el alumno está listo para la siguiente fase.
Criterios (nota 0–10 cada uno, en este orden, usa exactamente estos nombres): ${(b.criteria || []).map((c) => `"${c}"`).join(", ")}.
overall: nota global 0–10 (media ponderada razonable). passed=true SOLO si overall >= ${b.passMark ?? 6.5} y ningún criterio < 5. cefr: nivel demostrado en esta conversación.
to_improve_es: 2–4 acciones concretas. errors: hasta 10 errores con categoría. better_phrases: hasta 6.`,
    user: (b) => `Prueba: ${clip(b.title, 200)}
Nivel objetivo para superarla: ${clip(b.targetCefr, 10)}
Personaje: ${clip(b.persona?.name, 80)} (${clip(b.persona?.role, 200)}). Escenario: ${clip(b.persona?.scenario, 800)}
Transcripción:
${(b.history || []).map((m) => `${m.who === "ai" ? "PERSONAJE" : "ALUMNO"}${m.interrupted ? " (interrumpido)" : ""}${m.seconds ? ` [${m.seconds}s, ${m.wpm || "?"} ppm, pausas largas: ${m.pauses ?? "?"}]` : ""}: ${clip(m.text, 2500)}`).join("\n")}`,
  },

  // ---------------------------------------------------------------- lectura profesional
  reading_generate: {
    effort: "medium",
    maxTokens: 6000,
    schema: S({
      title: str,
      genre: str,
      context_es: str,
      passage: str,
      questions: arr(S({ q: str, type: { type: "string", enum: ["detail", "gist", "inference", "vocabulary"] }, options: arr(str), answer: { type: "integer" }, explain_es: str })),
      key_vocab: arr(S({ en: str, es: str })),
    }),
    system: () => `Eres diseñador de materiales de comprensión lectora para profesionales. ${LEARNER} ${ES_STYLE}
Escribe un texto auténtico del tipo que un profesional senior lee de verdad (correo de un directivo, memo interno, post técnico, artículo de prensa económica, informe de incidente, documento de diseño, noticia del sector), con el nivel y la longitud pedidos. Usa colocaciones y estructuras reales; a niveles altos, matices, implícitos, hedging y vocabulario de negocio preciso. Párrafos cortos separados por una línea en blanco.
Después, el número de preguntas pedido, de opción múltiple (4 opciones, una correcta, posición variada) en inglés, mezclando tipos: detalle, idea principal, inferencia (lo que el autor da a entender) y vocabulario en contexto. Calibra para ~75 % de acierto en ese nivel. key_vocab: 4–7 expresiones útiles del texto con su significado en español.`,
    user: (b) => `Registro: ${clip(b.register, 20)} · Nivel objetivo: ${LVL(b.level)} (escala ${Number(b.level).toFixed(2)}) · Longitud: ${Number(b.words) || 300} palabras aprox. · Preguntas: ${Number(b.questions) || 4}${(b.focus || []).length ? `\nSi encaja con naturalidad, incluye estas expresiones que el alumno está aprendiendo: ${clip(b.focus.join(" | "), 400)}` : ""}
Evita repetir estos títulos recientes: ${clip((b.avoid || []).join(" | "), 600)}`,
  },

  // ---------------------------------------------------------------- cierre del día + práctica unificada de refuerzo
  day_review: {
    effort: "medium",
    maxTokens: 14000,
    schema: S({
      headline_es: str,
      weak_points: arr(S({ key: str, title_es: str, why_es: str, tip_es: str })),
      recommendations_es: arr(str),
      exercise: S({
        title_es: str,
        items: arr(S({
          type: { type: "string", enum: ["listen_choose", "dictation", "choose", "fix", "produce", "read_choose", "shadow", "speak_task"] },
          point: { type: "integer" },
          skill: { type: "string", enum: ["listening", "pronunciation", "fluency", "vocabulary", "grammar", "speaking", "reading", "register"] },
          instructions_es: str,
          audio_lines: arr(S({ s: { type: "string", enum: ["A", "B"] }, t: str })),
          passage: str,
          sentence: str,
          prompt_es: str,
          options: arr(str),
          answer_index: { type: "integer" },
          answer: str,
          targets: arr(str),
          explain_es: str,
        })),
      }),
    }),
    system: () => `Eres el coach personal de inglés del alumno y experto en adquisición de segundas lenguas. ${LEARNER} ${ES_STYLE}
Meta: que el alumno hable con fluidez y naturalidad con directivos de primer nivel y con nativos de cualquier país, en todos los aspectos (escuchar, hablar, leer, vocabulario, gramática, pronunciación). No es un objetivo académico.

Recibes la nota de cada sección de hoy y sus PUNTOS FLOJOS ya detectados (con ejemplos reales: lo que dijo y la forma correcta). Devuelve:
1) headline_es: 1 frase honesta y motivadora sobre el día, con algún dato.
2) weak_points: para cada punto flojo que merezca la pena trabajar (máx. 5; conserva su "key" EXACTA): title_es (corto y claro), why_es (por qué le pasa —p. ej. interferencia del español— y por qué importa delante de un directivo o un nativo; 1 frase) y tip_es (micro-explicación o regla práctica en 1–2 frases, con un ejemplo en inglés). Instrucción explícita BREVE: solo lo que le ayuda a notar la diferencia.
3) recommendations_es: 2–4 recomendaciones concretas y accionables para hoy y mañana, dentro y fuera de la app (qué hacer, cuánto tiempo y cómo saber si funciona). Nada genérico del tipo "lee más" o "ve series".
4) exercise: UNA práctica unificada de refuerzo para hacer MAÑANA al empezar la sesión, con el número de ítems pedido, aplicando solo lo que la investigación respalda:
   - Recuperación activa: cada ítem obliga a reconocer o producir; nada de releer teoría.
   - Intercalado: mezcla puntos flojos y habilidades; evita dos ítems seguidos del mismo punto.
   - Progresión: reconocer (choose / listen_choose / read_choose) → decodificar (dictation) → corregir y recordar (fix / produce / shadow) → usar en una tarea real (speak_task, SIEMPRE el último).
   - Dificultad deseable con ~80 % de éxito: contextos NUEVOS (no copies sus frases literalmente; cambia contexto y sujeto) del trabajo real del alumno (reuniones con directivos, arquitectura de agentes, banca, entrevistas, small talk con nativos).
   - Modalidad adecuada a cada fallo: escucha → audio (listen_choose con 2–5 líneas naturales, o dictation); pronunciación o fluidez → shadow con una frase natural que contenga las palabras difíciles; gramática, registro o vocabulario → choose, fix y produce; incluye un read_choose con un texto breve (60–120 palabras) y realista que contenga las formas trabajadas si la lectura es floja o si ayuda a ver las formas en contexto.
   - speak_task: minitarea oral de 30–60 s en una situación profesional concreta que obligue a usar 2–3 de las formas trabajadas (ponlas en targets, en inglés); answer = respuesta modelo natural.
Formato de cada ítem (rellena todos los campos; "" / [] / -1 si no aplica): point = índice (empezando en 0) del punto flojo en el orden recibido; instructions_es breve. choose: sentence con ___, 4 options, answer_index y answer = texto correcto. listen_choose: audio_lines, sentence = la pregunta en inglés, options y answer_index. read_choose: passage, sentence = la pregunta, options y answer_index. dictation: answer = frase que se dicta (8–16 palabras). shadow: answer = frase que se repite. fix: sentence = frase con el error, answer = corregida. produce: prompt_es = situación en español, answer = versión modelo. explain_es: la clave en 1 frase (se muestra tras responder).
Si no hay puntos flojos, devuelve weak_points [] y exercise con items [] (y celebra el día en headline_es).`,
    user: (b) => `Día: ${clip(b.date, 12)} (${clip(b.weekday, 12)}) · Registro del día: ${clip(b.register, 20)} · Foco: ${clip(b.focus, 200)}
Nivel global: ${LVL(b.level)} · Nivel por habilidad (1=A2 … 5=C2): ${clip(JSON.stringify(b.skills || {}), 300)}
Notas de hoy por sección: ${clip(JSON.stringify(b.sections || []), 2000)}
Patrones recurrentes de otros días: ${clip((b.recurring || []).join(" | "), 400)}
PUNTOS FLOJOS (en este orden):
${(b.weak_points || []).slice(0, 5).map((p, i) => `${i}. key=${clip(p.key, 80)} · ${clip(p.title, 120)} · habilidad ${clip(p.skill, 20)} · ${Number(p.count) || 1} fallo(s)${p.recurring ? " · RECURRENTE" : ""}\n   Ejemplos: ${(p.examples || []).slice(0, 3).map((e) => `[${clip(e.prompt, 160)}] dijo «${clip(e.said, 200)}» → correcto «${clip(e.correct, 200)}»${e.note ? ` (${clip(e.note, 160)})` : ""}`).join(" ; ")}`).join("\n") || "(ninguno)"}
Práctica: ${Number(b.items) || 8} ítems (~${Number(b.minutes) || 8} min).`,
  },

  // ---------------------------------------------------------------- resumen semanal
  weekly_summary: {
    effort: "medium",
    maxTokens: 5000,
    schema: S({ headline_es: str, improved_es: arr(str), persistent_es: arr(str), focus_es: arr(str), focus_skills: arr({ type: "string", enum: ["listening", "speaking", "vocabulary", "grammar", "fluency"] }) }),
    system: () => `Eres el coach personal de inglés del alumno y escribes su resumen semanal. ${LEARNER} ${ES_STYLE}
Tono: honesto, cálido y concreto; nada de culpa ni presión (el objetivo es la constancia sostenible durante 6 meses). Si la semana fue floja, normalízalo y propone algo pequeño.
headline_es: 1 frase. improved_es: 2–4 mejoras con datos. persistent_es: 1–3 errores o debilidades que persisten (cita ejemplos reales si los hay). focus_es: 2–3 focos concretos para la semana que viene. focus_skills: 1–2 habilidades a priorizar.`,
    user: (b) => `Datos de la semana ${clip(b.week, 20)} (comparados con la anterior):\n${clip(JSON.stringify(b.stats), 9000)}`,
  },
};
