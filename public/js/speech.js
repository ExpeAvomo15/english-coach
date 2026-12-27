// Web Speech API: síntesis (TTS) y reconocimiento (STT) en inglés estadounidense
const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
const Recognition = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export const support = {
  tts: !!synth,
  stt: !!Recognition,
  secure: typeof window !== "undefined" ? window.isSecureContext : false,
};

let voicesCache = [];
function loadVoices() {
  if (!synth) return [];
  voicesCache = synth.getVoices().filter((v) => /^en[-_]US/i.test(v.lang));
  return voicesCache;
}
export function voicesReady() {
  return new Promise((resolve) => {
    if (!synth) return resolve([]);
    if (loadVoices().length) return resolve(voicesCache);
    const done = () => resolve(loadVoices());
    synth.addEventListener?.("voiceschanged", done, { once: true });
    setTimeout(done, 1500);
  });
}

// Prioriza voces naturales/neuronales cuando existen
function rankVoice(v) {
  const n = v.name.toLowerCase();
  let s = 0;
  if (/natural|neural|online|premium|enhanced/.test(n)) s += 5;
  if (/google/.test(n)) s += 3;
  if (/samantha|aria|jenny|guy|ava|allison|evan|nathan|zoe|michelle|christopher|eric/.test(n)) s += 2;
  if (v.localService === false) s += 1;
  return s;
}
export function pickVoices() {
  const vs = [...voicesCache].sort((a, b) => rankVoice(b) - rankVoice(a));
  const female = vs.find((v) => /female|samantha|aria|jenny|ava|allison|zoe|michelle|google us english/i.test(v.name));
  const male = vs.find((v) => /male|guy|evan|nathan|christopher|eric|david|mark|alex/i.test(v.name) && v !== female);
  const A = female || vs[0] || null;
  const B = male || vs.find((v) => v !== A) || A;
  return { A, B, all: vs };
}

let generation = 0; // cada cancelación invalida los diálogos en curso
export function stopSpeaking() { generation++; synth?.cancel(); }

// lines: [{s:'A'|'B', t:'...'}] ; rate 0.8–1.15
export function speakLines(lines, { rate = 1, onLine } = {}) {
  return new Promise((resolve, reject) => {
    if (!synth) return reject(new Error("TTS no soportado"));
    synth.cancel();
    const gen = ++generation;
    const { A, B } = pickVoices();
    let i = 0;
    const next = () => {
      if (gen !== generation) return resolve(); // cancelado (navegación u otro audio)
      if (i >= lines.length) return resolve();
      const line = lines[i];
      const u = new SpeechSynthesisUtterance(line.t);
      u.lang = "en-US";
      u.voice = line.s === "B" ? B : A;
      u.rate = rate;
      u.pitch = line.s === "B" && B === A ? 0.85 : 1; // si solo hay una voz, diferencia por tono
      // Chrome a veces no emite onend: avanzamos por tiempo como red de seguridad
      let done = false;
      const words = line.t.split(/\s+/).length;
      const guard = setTimeout(() => finish(), ((words / 2.6) / rate) * 1000 + 3000);
      const finish = () => { if (done) return; done = true; clearTimeout(guard); i++; setTimeout(next, 280); };
      u.onstart = () => onLine?.(i);
      u.onend = finish;
      u.onerror = (e) => { clearTimeout(guard); done = true; (e.error === "interrupted" || e.error === "canceled" ? resolve() : reject(e)); };
      synth.speak(u);
    };
    next();
  });
}

export function speak(text, opts) { return speakLines([{ s: "A", t: text }], opts); }

// Reconocimiento continuo. Devuelve un controlador { start, stop } y emite onUpdate(final, interim)
export function createRecognizer({ onUpdate, onError, onEnd } = {}) {
  if (!Recognition) return null;
  const rec = new Recognition();
  rec.lang = "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let finalText = "";
  let wanted = false;
  let startedAt = 0;
  let lastResultAt = 0;
  let pauses = 0; // silencios largos (>2.5 s) entre fragmentos

  rec.onresult = (ev) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) finalText += (finalText ? " " : "") + r[0].transcript.trim();
      else interim += r[0].transcript;
    }
    const now = performance.now();
    if (lastResultAt && now - lastResultAt > 2500) pauses++;
    lastResultAt = now;
    onUpdate?.(finalText, interim);
  };
  rec.onerror = (e) => {
    if (e.error === "no-speech" || e.error === "aborted") return;
    wanted = false;
    onError?.(e.error);
  };
  // Chrome corta la sesión tras silencios: la reanudamos mientras el usuario quiera grabar
  let restarts = 0, lastRestart = 0;
  rec.onend = () => {
    if (!wanted) return onEnd?.();
    const now = performance.now();
    restarts = now - lastRestart < 1500 ? restarts + 1 : 0; // reinicios muy seguidos = algo va mal
    lastRestart = now;
    if (restarts > 5) { wanted = false; onError?.("restart-failed"); return; }
    setTimeout(() => {
      if (!wanted) return;
      try { rec.start(); } catch { wanted = false; onError?.("restart-failed"); }
    }, restarts ? 300 : 0);
  };

  return {
    start() { finalText = ""; pauses = 0; lastResultAt = 0; wanted = true; startedAt = performance.now(); rec.start(); },
    stop() {
      wanted = false;
      try { rec.stop(); } catch { /* noop */ }
      return { text: finalText.trim(), seconds: Math.round((performance.now() - startedAt) / 1000), pauses };
    },
    get text() { return finalText; },
  };
}

export async function checkMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: "Este navegador no permite acceder al micrófono." };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e.name === "NotAllowedError" ? "Permiso de micrófono denegado." : "No se encontró micrófono (" + e.name + ")." };
  }
}

export function browserSupportText() {
  return "Reconocimiento de voz: Chrome y Edge (escritorio y Android) y Safari 14.1+ (macOS/iOS). Firefox no lo soporta. Síntesis de voz: todos los navegadores modernos (las voces en-US disponibles dependen del sistema).";
}
