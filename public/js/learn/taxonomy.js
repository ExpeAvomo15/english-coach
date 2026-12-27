// Taxonomía fija de errores. Compartida por cliente y servidor (Claude clasifica
// cada error en una de estas categorías), lo que permite detectar repeticiones.
export const ERROR_CATEGORIES = {
  "agree-adjective": "«I am agree» (agree es verbo)",
  "subject-verb": "Concordancia sujeto-verbo",
  "preposition": "Preposiciones",
  "article": "Artículos (the / a / Ø)",
  "uncountable": "Incontables (advice, information…)",
  "verb-pattern": "Estructura verbal (gerundio/infinitivo, explain to…)",
  "tense-perfect": "Present perfect / for–since",
  "tense-other": "Otros tiempos verbales",
  "conditional": "Condicionales",
  "question-form": "Formación de preguntas",
  "word-order": "Orden de palabras",
  "false-friend": "Falsos amigos (actually, assist, eventually…)",
  "missing-subject": "Sujeto omitido («Is important…»)",
  "comparative": "Comparativos y superlativos",
  "collocation": "Colocaciones (make/do, take/have…)",
  "vocabulary": "Vocabulario impreciso",
  "register-direct": "Demasiado directo / poco diplomático",
  "register-informal": "Demasiado informal para el contexto",
  "register-formal": "Demasiado rígido o formal",
  "filler": "Muletillas y relleno",
  "pronunciation": "Pronunciación (palabras que no se reconocieron)",
  "other": "Otros",
};
export const ERROR_KEYS = Object.keys(ERROR_CATEGORIES);
export const REGISTERS = ["coloquial", "ejecutivo", "tecnico"];
