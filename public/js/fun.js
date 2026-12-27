// Refuerzo positivo y celebraciones (estilo Duolingo, sin infantilizar):
// - micro-feedback en cada acierto/fallo con frases variadas y racha de aciertos (combo)
// - celebración al terminar sección, sesión y al alcanzar hitos (subnivel de fluidez, rachas)
// - errores enmarcados como parte del aprendizaje (mentalidad de crecimiento), nunca como castigo
// - sonidos suaves opcionales; respeta «reducir movimiento» del sistema
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const PHRASES = {
  ok: ["¡Eso es! ✨", "¡Clavado! 🎯", "Suena natural 👌", "¡Muy bien!", "Así se dice 💬", "¡Perfecto!", "Like a native 😎", "¡Bien visto! 👀", "Nice one! 🙌", "¡Fino! 👏", "Spot on! ✅", "¡Así me gusta! 💪"],
  wrong: ["Casi. Así es como se aprende 💪", "Buen intento: ahora ya lo sabes 🧠", "Tranquilo: este volverá y lo clavarás", "Fallar aquí es entrenar 🏋️", "Ni los nativos nacen sabiendo 😉", "Un paso más cerca 👣", "Esto mañana te sale solo 🌱", "Lo importante es que te has atrevido 👊"],
  combo: { 3: "🔥 ¡3 seguidas!", 5: "⚡ ¡5 seguidas! Estás on fire", 8: "🚀 ¡8 seguidas! Imparable", 12: "👑 ¡12 seguidas! Modo nativo", 20: "🌟 ¡20 seguidas! Leyenda" },
  sectionGreat: ["¡Sección bordada! 🌟", "¡Qué nivelazo! 🚀", "Eso ha sonado a profesional de verdad 💼", "¡Brutal! Sigue así 🔥", "¡Impecable! 👏"],
  sectionGood: ["¡Bien hecho! Vas sólido 💪", "Buen trabajo, se nota el progreso 📈", "¡Sección superada! ✅", "Muy bien: cada vez más natural 🗣️"],
  sectionLow: ["Hoy ha costado, y eso es justo lo que te hace avanzar 💪", "Lo difícil es lo que más enseña. Mañana lo reforzamos 🌱", "Cada error de hoy es un acierto de mañana 🧠", "Has dado la cara, que es lo importante 👊"],
  dayDone: ["¡Sesión completada! Hoy hablas un poco mejor que ayer 🎉", "¡Día superado! La constancia es tu superpoder 🔥", "¡Hecho! Así es como se llega a la fluidez 🚀", "¡Otro día más cerca de hablar sin pensar! 🌟"],
  timeUp: ["¡Tiempo cumplido! 🎉", "¡Objetivo de tiempo conseguido! ⏱️", "¡Lo has dado todo hoy! 💪"],
};

// ------------------------------------------------------------------ sonido (WebAudio, muy suave)
let ctx = null;
export const sfxOn = () => { try { return localStorage.getItem("ec-sfx") !== "0"; } catch { return true; } };
export const setSfx = (on) => { try { localStorage.setItem("ec-sfx", on ? "1" : "0"); } catch { /* noop */ } };
export function sfx(kind) {
  if (!sfxOn()) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    const notes = { ok: [[880, 0], [1318.5, 0.08]], wrong: [[330, 0], [262, 0.1]], win: [[523.3, 0], [659.3, 0.1], [784, 0.2], [1046.5, 0.3]], tick: [[660, 0]] }[kind] || [];
    const t0 = ctx.currentTime;
    for (const [f, dt] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = kind === "wrong" ? "triangle" : "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + dt);
      g.gain.exponentialRampToValueAtTime(kind === "wrong" ? 0.05 : 0.08, t0 + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.22);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + dt); o.stop(t0 + dt + 0.25);
    }
  } catch { /* sin audio */ }
}

// ------------------------------------------------------------------ confeti (DOM + CSS)
export function confetti(n = 70) {
  if (reduced()) return;
  const box = document.createElement("div");
  box.className = "confetti";
  const colors = ["#2dd4bf", "#f59e0b", "#6366f1", "#ec4899", "#22c55e", "#f43f5e"];
  for (let i = 0; i < n; i++) {
    const p = document.createElement("i");
    p.style.left = Math.random() * 100 + "vw";
    p.style.background = pick(colors);
    p.style.animationDelay = Math.random() * 0.4 + "s";
    p.style.animationDuration = 1.6 + Math.random() * 1.4 + "s";
    p.style.setProperty("--dx", (Math.random() * 2 - 1) * 120 + "px");
    p.style.setProperty("--rot", Math.random() * 720 + "deg");
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3400);
}

// ------------------------------------------------------------------ micro-feedback por ítem
let combo = 0;
export function cheer(ok) {
  combo = ok ? combo + 1 : 0;
  sfx(ok ? "ok" : "wrong");
  const comboMsg = ok && PHRASES.combo[combo];
  bubble(comboMsg || pick(ok ? PHRASES.ok : PHRASES.wrong), ok ? (comboMsg ? "combo" : "ok") : "wrong");
  if (comboMsg && combo >= 5) confetti(30);
}
export const resetCombo = () => { combo = 0; };

function bubble(text, kind) {
  document.querySelector(".cheer")?.remove();
  const el = document.createElement("div");
  el.className = "cheer " + kind;
  el.setAttribute("role", "status");
  el.textContent = text;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, kind === "wrong" ? 2000 : 1500);
}

// ------------------------------------------------------------------ celebración grande (cola)
const queue = [];
let showing = false;
export function celebrate({ emoji = "🎉", title, msg = "", big = true, sound = "win", confetti: conf = true, ms = 3200 }) {
  queue.push({ emoji, title, msg, big, sound, conf, ms });
  if (!showing) nextCelebration();
}
function nextCelebration() {
  const c = queue.shift();
  if (!c) { showing = false; return; }
  showing = true;
  if (c.sound) sfx(c.sound);
  if (c.conf) confetti(c.big ? 90 : 40);
  const el = document.createElement("div");
  el.className = "celebrate";
  el.innerHTML = `<div class="celebrate-card"><div class="celebrate-emoji">${c.emoji}</div><b></b><p></p><small class="muted">Toca para continuar</small></div>`;
  el.querySelector("b").textContent = c.title;
  el.querySelector("p").textContent = c.msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  const close = () => { if (!el.isConnected) return; el.classList.remove("show"); setTimeout(() => { el.remove(); nextCelebration(); }, 250); };
  el.addEventListener("click", close);
  setTimeout(close, c.ms);
}

// Una sola vez por clave (sobrevive a recargas del mismo día)
export function once(key) {
  try { if (sessionStorage.getItem("cel:" + key)) return false; sessionStorage.setItem("cel:" + key, "1"); return true; } catch { return true; }
}
export const phrase = (k) => pick(PHRASES[k]);
