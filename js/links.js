// Enlaces de Maps, webs, correos y teléfonos.
import { esc } from './html.js';

const MAPS = /^https?:\/\/((www\.)?google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.apple\.com)/i;
export const isMaps = (u) => MAPS.test(u);
export const kindOf = (u) => isMaps(u) ? 'maps' : /^mailto:/i.test(u) ? 'mail' : /^tel:/i.test(u) ? 'tel' : 'web';

// Lo que escriba o pegue la persona -> dirección completa, o '' si no lo parece.
export function toUrl(raw) {
  const s = raw.trim();
  if (/^[^\s@:/]+@[^\s@/]+\.[^\s@/]+$/.test(s)) return 'mailto:' + s;
  if (/^\+?[\d\s().-]{6,}$/.test(s) && s.replace(/\D/g, '').length >= 6) return 'tel:' + s.replace(/[^\d+]/g, '');
  if (/^(mailto|tel):\S+$/i.test(s)) return s;
  if (/\s/.test(s)) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.href : '';
  } catch { return ''; }
}

const place = (s) => { let t = s.replace(/\+/g, ' '); try { t = decodeURIComponent(t); } catch { /* tal cual */ } return t.trim(); };
export function labelOf(url) {
  if (kindOf(url) !== 'web' && !isMaps(url)) return url.replace(/^\w+:/, '').split('?')[0];
  const u = new URL(url);
  if (!isMaps(url)) return u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 && u.pathname.length < 30 ? place(u.pathname) : '');
  const q = u.searchParams, path = u.pathname.split('/');
  const stops = path[2] === 'dir' && path[3]
    ? path.slice(3).filter((p) => p && !/^(@|data=|am=)/.test(p)).map(place)
    : [q.get('origin') || q.get('saddr'), ...(q.get('waypoints') || '').split('|'), q.get('destination') || q.get('daddr')].filter(Boolean);
  if (stops.length) return stops.length > 1 ? `Ruta: ${stops.join(' → ')}` : `Ruta a ${stops[0]}`;
  const one = path[2] === 'place' || path[2] === 'search' ? place(path[3] || '') : '';
  return one || q.get('query') || q.get('q') || 'Ver en Maps';
}

// Formato oficial de Google Maps: abre la app si está instalada y, si no, la web.
export function routeUrl({ from, stops = [], to, mode }) {
  const q = new URLSearchParams({ api: '1' });
  if (from) q.set('origin', from);
  q.set('destination', to);
  if (stops.length) q.set('waypoints', stops.join('|'));
  if (mode) q.set('travelmode', mode);
  return 'https://www.google.com/maps/dir/?' + q;
}

export const anchor = (url, label) => `<a href="${esc(url)}">${esc(label || labelOf(url))}</a>`;

const FIND = /https?:\/\/[^\s<>"]+|www\.[^\s<>"]+\.[^\s<>"]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;
function split(text) { // [texto, {url}, texto…]
  const out = [];
  let at = 0;
  for (const m of text.matchAll(FIND)) {
    let s = m[0];
    const extra = () => s.split(')').length > s.split('(').length; // paréntesis que cierra la frase, no el enlace
    while (/[.,;:!?»'”]$/.test(s) || (s.endsWith(')') && extra())) s = s.slice(0, -1);
    const url = toUrl(s);
    if (!url) continue;
    out.push(text.slice(at, m.index), { url });
    at = m.index + s.length;
  }
  out.push(text.slice(at));
  return out;
}

// Texto pegado -> HTML con enlaces, o '' si no lleva ninguno.
export function pasteLinks(text) {
  const t = text.trim();
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // El botón «Compartir» de Maps copia el nombre del sitio y, debajo, el enlace.
  const last = toUrl(lines.at(-1) || '');
  if (lines.length > 1 && lines.length < 6 && isMaps(last) && lines.slice(0, -1).every((l) => l.length < 120 && !/https?:/.test(l))) return anchor(last, lines[0]) + '&nbsp;';
  const parts = t.split(/\r?\n/).map((l) => split(l));
  if (!parts.some((p) => p.length > 1)) return '';
  const html = parts.map((p) => p.map((x) => typeof x === 'string' ? esc(x) : anchor(x.url)).join(''));
  return html.length > 1 ? html.map((l) => `<p>${l || '<br>'}</p>`).join('') : html[0] + '&nbsp;';
}

// Direcciones escritas a mano dentro de una nota: se vuelven enlaces al abrirla.
export function linkify(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), found = [];
  for (let n; (n = w.nextNode());) if (!n.parentElement.closest('a,code,pre')) found.push(n);
  for (const n of found) {
    const p = split(n.data);
    if (p.length < 2) continue;
    const t = document.createElement('template');
    t.innerHTML = p.map((x) => typeof x === 'string' ? esc(x) : anchor(x.url)).join('');
    n.replaceWith(t.content);
  }
}
