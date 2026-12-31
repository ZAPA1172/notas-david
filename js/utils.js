// Traducir y capturar la pantalla con lo que trae el navegador.
export const LANGS = { es: 'Español', en: 'Inglés', fr: 'Francés', de: 'Alemán', it: 'Italiano', pt: 'Portugués', nl: 'Neerlandés', pl: 'Polaco', ru: 'Ruso', uk: 'Ucraniano', tr: 'Turco', ar: 'Árabe', hi: 'Hindi', id: 'Indonesio', vi: 'Vietnamita', th: 'Tailandés', ja: 'Japonés', ko: 'Coreano', zh: 'Chino' };

// ---------- traducir ----------
// El traductor de Chrome trabaja dentro del aparato: el texto no sale de él.
export const canTranslate = () => typeof self.Translator === 'function';
const watch = (say) => (m) => m.addEventListener('downloadprogress', (e) => { if (e.loaded < 1) say(`Descargando el idioma… ${Math.round(e.loaded * 100)} %`); });

export async function detect(text, say) {
  if (typeof self.LanguageDetector !== 'function') return null;
  const d = await self.LanguageDetector.create({ monitor: watch(say) });
  try {
    const [best] = await d.detect(text.slice(0, 2000));
    return best && best.detectedLanguage !== 'und' && best.confidence > 0.4 ? best.detectedLanguage.split('-')[0] : null;
  } finally { d.destroy?.(); }
}
export async function translate(text, from, to, say) {
  const pair = { sourceLanguage: from, targetLanguage: to };
  if (await self.Translator.availability(pair) === 'unavailable') return null;
  const t = await self.Translator.create({ ...pair, monitor: watch(say) });
  say('Traduciendo…');
  try { // línea a línea, para conservar los párrafos
    const out = [];
    for (const line of text.split('\n')) out.push(line.trim() ? await t.translate(line) : '');
    return out.join('\n');
  } finally { t.destroy?.(); }
}

// ---------- captura ----------
export const canCapture = () => !!navigator.mediaDevices?.getDisplayMedia;
// El navegador pregunta qué pantalla o ventana; se toma una sola imagen y se deja de mirar.
export async function capture() {
  const opts = { video: true, audio: false };
  if (typeof self.CaptureController === 'function') {
    opts.controller = new self.CaptureController();
    try { opts.controller.setFocusBehavior('no-focus-change'); } catch { /* da igual quién quede delante */ }
  }
  const stream = await navigator.mediaDevices.getDisplayMedia(opts);
  try {
    const video = document.createElement('video');
    video.muted = true; video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 350)); // que desaparezca la ventana de elegir
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    video.srcObject = null;
    return c;
  } finally { stream.getTracks().forEach((t) => t.stop()); }
}
export function cut(canvas, { x, y, w, h }) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  c.getContext('2d').drawImage(canvas, Math.round(x), Math.round(y), c.width, c.height, 0, 0, c.width, c.height);
  return c;
}
