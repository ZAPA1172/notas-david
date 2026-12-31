// Limpieza de HTML: solo pasa el formato que usa el editor, nunca código.
export const TEXT_COLORS = { Rojo: '#c62828', Naranja: '#b45309', Verde: '#2e7d32', Azul: '#1565c0', Morado: '#7b1fa2', Gris: '#6b7280' };
export const MARK_COLORS = { Amarillo: '#ffe45c', Verde: '#b5f0b0', Azul: '#b3e1ff', Rosa: '#ffc2dc', Naranja: '#ffd09e' };

const TAGS = new Set('P DIV BR B STRONG I EM U S STRIKE DEL H1 H2 H3 UL OL LI A SPAN FONT MARK IMG BLOCKQUOTE PRE CODE HR TABLE THEAD TBODY TR TD TH'.split(' '));
const DROP = new Set('SCRIPT STYLE TEMPLATE IFRAME OBJECT EMBED SVG MATH NOSCRIPT TITLE HEAD META LINK TEXTAREA SELECT'.split(' '));
const STYLES = ['color', 'background-color', 'font-weight', 'font-style', 'text-decoration-line', 'text-align'];

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const OWN = {
  color: new Set(Object.values(TEXT_COLORS).map(rgb)),
  'background-color': new Set(Object.values(MARK_COLORS).map(rgb)),
};

// Color de letra del tema (día y noche). Chrome lo deja fijo a veces al insertar, y con el otro tema no se leería.
const INK = new Set(['#181c24', '#eceef2'].map(rgb));
export const isInk = (color) => INK.has(color);

// paste: además descarta los colores ajenos, que harían ilegible la nota.
export function clean(html, { paste = false } = {}) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = document.createDocumentFragment();
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.data); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toUpperCase();
      if (DROP.has(tag)) continue;
      if (!TAGS.has(tag)) { walk(n, to); continue; }
      const el = document.createElement(tag);
      for (const p of STYLES) {
        const v = n.style?.getPropertyValue(p);
        if (!v || /url|var|expression/i.test(v)) continue;
        if (p === 'color' && isInk(v)) continue;
        if (paste && OWN[p] && !OWN[p].has(v)) continue;
        el.style.setProperty(p, v);
      }
      if (tag === 'FONT' && !paste && /^#[0-9a-f]{6}$/i.test(n.getAttribute('color') || '')) el.setAttribute('color', n.getAttribute('color'));
      if (tag === 'A') {
        const href = n.getAttribute('href') || '';
        if (/^(https?:|mailto:|tel:)/i.test(href) || /^#\/a\/[\w-]+$/.test(href)) { el.setAttribute('href', href); if (/^http/i.test(href)) { el.rel = 'noopener noreferrer'; el.target = '_blank'; } }
      }
      if (tag === 'IMG') {
        const src = n.getAttribute('src') || '';
        if (!/^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)) continue;
        el.setAttribute('src', src);
        el.alt = n.getAttribute('alt') || '';
      }
      if ((tag === 'SPAN' || tag === 'FONT') && !el.attributes.length) { walk(n, to); continue; }
      walk(n, el);
      to.append(el);
    }
  };
  walk(doc.body, out);
  const box = document.createElement('div');
  box.append(out);
  return box.innerHTML;
}

const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TR|TABLE|HR)$/;
// links: escribe también la dirección, para que no se pierda en el texto
export function toText(html, { links = false } = {}) {
  let out = '';
  const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; };
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) out += c.data;
      else if (c.nodeType === 1) {
        if (c.tagName === 'BR') { out += '\n'; continue; }
        if (c.tagName === 'IMG') { out += '[foto]'; continue; }
        const block = BLOCK.test(c.tagName);
        if (block) nl();
        if (c.tagName === 'LI') out += '- ';
        walk(c);
        const href = links && c.tagName === 'A' && c.getAttribute('href')?.replace(/^(mailto|tel):/, '');
        if (href && !href.startsWith('#') && !c.textContent.includes(href)) out += ` (${href})`;
        if (block) nl();
      }
    }
  };
  walk(new DOMParser().parseFromString(clean(html), 'text/html').body);
  return out.replace(/\u00a0/g, ' ').trim();
}

export const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const textToHtml = (t) => t.split(/\r?\n/).map((l) => `<p>${esc(l) || '<br>'}</p>`).join('');

export const toDocument = (title, html) => `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>body{max-width:42rem;margin:2rem auto;padding:0 1rem;font:17px/1.55 system-ui,sans-serif;color:#17191c}img{max-width:100%;height:auto}</style>
</head><body><h1>${esc(title)}</h1>
${clean(html).replace(/ href="#[^"]*"/g, '')}
</body></html>`;
