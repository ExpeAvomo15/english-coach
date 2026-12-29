# English Coach — fase 1

Web app personal de aprendizaje de inglés: base de la app + prueba de nivel inicial adaptativa.

## Arrancar

```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # opcional: activa la evaluación con Claude
npm start                             # → http://localhost:5173
```

Variables opcionales: `PORT` (5173), `HOST` (127.0.0.1). Para usarla desde el móvil, mejor un túnel HTTPS (ver abajo) y añade su dominio a `ALLOWED_HOSTS` (separados por comas); la API rechaza peticiones de otros orígenes. No la expongas a una red que no controles: no tiene usuarios ni contraseña, `CLAUDE_MODEL` (por defecto `claude-opus-5-5`).

## Estructura

```
server.js            Servidor Node sin dependencias extra: estáticos + API
  GET  /api/status     ¿Claude disponible?
  POST /api/evaluate   Evalúa escritura / expresión oral (JSON estructurado, MCER)
  POST /api/analyze    3 puntos fuertes + 3 debilidades en español
  GET/PUT /api/state   Progreso persistente en data/progress.json
public/
  index.html, css/styles.css
  js/app.js          Router por hash y pantallas
  js/engine.js       Motor adaptativo (escalera con paso decreciente por sección)
  js/items.js        Banco de ítems (80 de opción múltiple A2–C2 + 12 tareas abiertas)
  js/evaluator.js    Cliente de IA + evaluador heurístico local de respaldo
  js/speech.js       Web Speech API (TTS en-US con 2 voces, STT continuo)
  js/plan.js         Plan de 6 meses: Base → Situaciones → Presión real
  js/store.js        localStorage + sincronización con el servidor, exportar/importar
```

## Fase 2 · Motor de aprendizaje diario

| Módulo | Ruta | Qué hace |
|---|---|---|
| Sesión diaria | `#/today` | Calentamiento (shadowing) → bloque principal → repaso. Según minutos/día, fase del plan, foco del día y debilidades. |
| Escucha dirigida | `#/m/listening` | Audio generado y calibrado al 70–80 % de comprensión (5 preguntas). La dificultad se ajusta sola. |
| Contenido real | `#/m/reallisten` | 36 fuentes reales (charlas, podcasts de IA, resultados, fundadores) por nivel, con preguntas y autoevaluación. |
| Shadowing | `#/m/shadowing` | Escucha → repite → comparación palabra a palabra: precisión, fluidez y ritmo. Velocidad 0,6–1,3×. |
| Frases hechas | `#/m/chunks` | 144 chunks en 18 situaciones, con audio, ejemplo, registro y nivel. |
| Repaso espaciado | `#/m/review` | SM-2 con recuerdo activo oral (español → lo dices en inglés). Juez IA para versiones alternativas. |
| Simulaciones | `#/m/roleplay` | Role-plays por voz con 7 personajes (o los tuyos). Interrumpen, presionan, valoración por registro. |
| Registro de errores | `#/m/errors` | Guarda errores de todos los módulos (taxonomía fija), detecta recurrentes y genera ejercicios. |
| Guiones | `#/m/scripts` | Pitch 30 s / 2 min, STAR, proyectos (directivos/ingenieros): con guion → sin guion → preguntas sorpresa. |

Tareas de IA (`supabase/functions/ai/tasks.js`): `evaluate`, `analyze`, `roleplay_turn`, `roleplay_feedback`, `listening_generate`, `answer_feedback`, `judge`, `drills`, `script_generate`, `surprise_questions`, `boss_eval`, `reading_generate`, `day_review`, `weekly_summary`.
En la web publicada las sirve la Edge Function de Supabase `ai` (`POST …/functions/v1/ai/<tarea>`), que exige la sesión de la cuenta en el secreto `ALLOWED_USER_ID` y guarda la clave de Anthropic como secreto `ANTHROPIC_API_KEY`. En local, `npm start` las sirve en `POST /api/ai/<tarea>` con la clave de tu `.env`.

## Fase 3 · Gamificación y seguimiento

- **XP** por actividad (hablar pesa más); por encima de 1,5× tu tiempo diario, la mitad de XP y una sugerencia de descanso.
- **Racha** con 2 comodines automáticos por semana; un día cuenta con 10 min o un paso de la sesión.
- **Nivel de la app** (15 subniveles A2− … C2+) = prueba medida ± 1 subnivel según la práctica evaluada de 30 días. Los XP no suben el nivel.
- **Misiones semanales**, **21 insignias**, **jefe final** por fase (evaluado por IA; superarlo desbloquea la siguiente fase), **mapa** del recorrido.
- **Panel** `#/progress`: evolución por habilidad (escucha, habla, vocabulario, fluidez) y por registro; **resumen semanal**; registro de **ajustes automáticos del plan**.
- **Grabación mensual** `#/recording`: misma tarea cada mes, audio guardado en `data/recordings/`.
- **Prueba mensual**: conserva el calendario del plan y recalibra fases y objetivo.

## Prueba de nivel (~25 min)

| Bloque | Formato | Adaptación |
|---|---|---|
| Vocabulario y expresiones | 7 ítems | escalera A2–C2 |
| Gramática en contexto | 7 ítems | escalera |
| Comprensión lectora | 4 textos | escalera |
| Comprensión auditiva | 5 audios (TTS, máx. 2 escuchas) | escalera + velocidad por nivel |
| Expresión escrita | 2 tareas (ejecutivo, técnico/entrevista) | nivel de tarea según estimación |
| Expresión oral | 3 preguntas (coloquial, ejecutivo, técnico) | nivel de tarea según estimación |

Nivel global = media ponderada (oral 24 %, escucha 22 %, vocabulario 16 %, lectura 14 %, escritura 14 %, gramática 10 %), porque la prioridad es hablar y entender.

## Compatibilidad de voz

- **Reconocimiento de voz:** Chrome y Edge (escritorio y Android), Safari 14.1+ (macOS/iOS). **No funciona en Firefox.** En Chrome, el audio se procesa en servidores de Google y necesita internet.
- **Síntesis de voz:** todos los navegadores modernos; las voces en-US disponibles dependen del sistema operativo (las mejores: «Google US English» en Chrome, «Microsoft … Online (Natural)» en Edge, Samantha/Ava en Apple).
- El micrófono exige contexto seguro: `localhost` o HTTPS. Para usarlo desde el móvil, expón el servidor con HTTPS (p. ej. `cloudflared tunnel --url http://localhost:5173` o `ngrok http 5173`).

## Fase 4 · Modelo en espiral (nov 2026)

- **Cabecera fija:** «Día X de 180 · Semana Y · Fase Z» + progreso de hoy. El día cuenta desde la primera sesión (`learn.curriculum.startDate`).
- **Sesión en espiral** (`learn/session.js`, `model: 2`): pendiente de ayer (≤10 min) → calentamiento mixto → frases nuevas → repaso → escucha/guion → repaso → simulación combinada. El resto de lo no hecho pasa a `learn.backlog` y se reprograma.
- **Ciclo de vida de expresiones** (`learn/expressions.js`, `card.stage` 0–4): Nueva → Guiada → En contexto → Espontánea → Dominada. SM-2 con intervalo máximo por estado (1/3/7/21 días/sin límite).
- **Simulaciones:** 3–6 expresiones objetivo ocultas y giros de situación; la valoración (`target_usage`) avanza o reprograma cada expresión.
- **Fin de semana:** sábado de consolidación y domingo con reto semanal y resumen (`#/m/weekly`). Son extra: XP propios y no rompen la racha.
- **Datos:** migración única `2026-11-espiral` (`learn/migrate.js`), solo añade campos, con instantánea previa en `data/backups/`. Ajustes → Exportar/Importar copia de seguridad (incluye grabaciones).

## Fase 5 · Notas, refuerzo diario y sesiones adaptativas (nov 2026)

- **Tiempo de hoy:** al empezar eliges 10–120 min (`learn.dayMinutes`). La sesión se rediseña: con ≤20 min, refuerzo + las 2 habilidades más flojas; con más, estructura en espiral con audio/lectura/simulación dimensionados a sus minutos.
- **Perfil adaptativo** (`learn/profile.js`): necesidad 0–1 por habilidad (habla, escucha, vocabulario, gramática, lectura, pronunciación) = prueba de nivel + notas de los últimos 14 días + errores recurrentes. Más tiempo a lo flojo; lo fuerte, hueco corto de mantenimiento cada 3–4 días.
- **Nota por sección** (`learn/grading.js`): cada módulo entrega `result.items` (acierto/error con corrección) → nota 0–10 en `step.grade`; pantalla `#/today/<paso>/nota` con correcciones.
- **Resumen del día** (`learn/daily.js`, tarea IA `day_review`): nota del día, aciertos/errores, hasta 5 puntos flojos priorizados (frecuencia × impacto × recurrencia) y recomendaciones.
- **Refuerzo** (`views/reinforce.js`): práctica unificada al inicio de la siguiente sesión (escucha, dictado, elige, corrige, dilo, lectura, shadowing y minitarea oral), intercalada y de menos a más; lo fallado vuelve al final una vez y lo que siga fallando pasa al día siguiente. Sin IA, versión local.
- **Lectura profesional** (`views/reading.js`, tarea IA `reading_generate`): textos reales del trabajo calibrados al 70–80 %, longitud según los minutos.

## Fase 6 · Tiempo real, fluidez y gamificación (nov 2026)

- **Primero el tiempo:** `#/today` pide cuánto tiempo tienes antes de nada y enseña la sesión resultante; «¡Vamos!» arranca el temporizador.
- **Temporizador** (`timer.js`, `learn.timer`): flotante, con pausa (se pausa solo al cambiar de pestaña) y menú (+5/+10, sonidos, terminar). Al llegar a 0 pregunta si sigues: `extendSession(n)` reajusta lo que queda (prioriza refuerzo, pendiente y lo más flojo; acorta lo más valioso si no cabe; recupera lo aplazado; si sobra, añade la habilidad más floja no trabajada hoy). «Lo dejo» → `closeSession()`: lo que falta abre la próxima sesión («Lo que quedó de ayer»).
- **Línea de fluidez** (`learn/fluency.js`) en la cabecera de toda la app: A2−…C2+ ponderado hacia hablar y entender, con prueba + evidencia + notas reales, suavizado diario. No sube por hacer sesiones.
- **Gamificación** (`fun.js`): ánimo en cada acierto/fallo con racha de aciertos, celebración al terminar sección/sesión, hitos de fluidez y de racha, confeti y sonidos suaves (desactivables desde el temporizador). Respeta «reducir movimiento».
