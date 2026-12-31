// Generador de PDF sin dependencias: el navegador maqueta el HTML fuera de la vista
// y aquí se copia cada tramo de texto, foto y color a su sitio en páginas A4.
import { clean, esc } from './html.js';

const K = 0.75;                       // píxeles -> puntos
const PW = 595.28, PH = 841.89, M = 48; // A4 y margen, en puntos
const W = (PW - 2 * M) / K;           // ancho útil en píxeles
const H = (PH - 2 * M - 14) / K;      // alto útil, dejando sitio al número de página

// Anchos de Helvetica (caracteres 32 a 126)
const NORMAL = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const BOLD = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const OTHER = { '¿': 611, '¡': 333, '•': 350, '—': 1000, '…': 1000, 'º': 365, 'ª': 370, '·': 278, '°': 400, '‘': 222, '’': 222, '“': 333, '”': 333, 'ı': 278 };
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function byteOf(ch) {
  const c = ch.codePointAt(0);
  if ((c >= 32 && c < 127) || (c >= 160 && c < 256)) return c;
  const i = CP1252.indexOf(ch);
  return i >= 0 && c > 255 ? 128 + i : -1;
}
function widthOf(text, bold) {
  let w = 0;
  for (const ch of text) {
    const c = ch.normalize('NFD').charCodeAt(0);
    w += OTHER[ch] ?? (c === 160 ? 278 : (bold ? BOLD : NORMAL)[c - 32]) ?? 556;
  }
  return w / 1000;
}

const rgba = (s) => { const m = s.match(/[\d.]+/g)?.map(Number) || [0, 0, 0]; return { c: m.slice(0, 3), a: m[3] ?? 1 }; };
const f = (n) => (Math.round(n * 100) / 100).toString();
const ink = (c, op) => c.map((x) => f(x / 255)).join(' ') + ' ' + op;

async function jpeg(canvas) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.88));
  return { w: canvas.width, h: canvas.height, data: new Uint8Array(await blob.arrayBuffer()) };
}
function canvasOf(w, h, bg = '#fff') {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
  return [c, x];
}

const CSS = `
.pdfbox{position:absolute;left:-99999px;top:0;width:${W}px;background:#fff;color:#17191c;font:15px/1.5 Helvetica,Arial,sans-serif;text-align:left;overflow-wrap:anywhere;font-kerning:none;font-variant-ligatures:none}
.pdfbox h1{font-size:25px;line-height:1.25;margin:0 0 14px}.pdfbox h2,.pdfbox h3{font-size:19px;line-height:1.3;margin:16px 0 6px}
.pdfbox p{margin:0 0 7px}.pdfbox .where{color:#6b7280;font-size:12px;margin:0 0 4px}
.pdfbox ul,.pdfbox ol{list-style:none;margin:0 0 7px;padding:0 0 0 24px}.pdfbox li{position:relative}
.pdfbox .dot{position:absolute;right:100%;margin-right:8px;white-space:nowrap}
.pdfbox img{display:block;max-width:100%;max-height:${Math.floor(H - 110)}px;margin:6px 0}
.pdfbox a{color:#1559b7}.pdfbox table{border-collapse:collapse;width:100%}.pdfbox td,.pdfbox th{padding:4px 8px 4px 0;vertical-align:top;text-align:left}
.pdfbox pre{white-space:pre-wrap;font:inherit}`;

// Devuelve los elementos dibujables de un apartado, en píxeles relativos a su caja.
async function layout({ title, where, html }) {
  const box = document.createElement('div');
  box.className = 'pdfbox';
  box.innerHTML = `${where ? `<p class="where">${esc(where)}</p>` : ''}<h1>${esc(title)}</h1>${clean(html)}`;
  for (const li of box.querySelectorAll('li')) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.textContent = li.parentElement.tagName === 'OL' ? `${[...li.parentElement.children].filter((x) => x.tagName === 'LI').indexOf(li) + 1}.` : '•';
    li.prepend(dot);
  }
  document.body.append(box);
  try {
    await Promise.all([...box.querySelectorAll('img')].map((i) => i.decode().catch(() => i.remove())));
    const o = box.getBoundingClientRect();
    const out = [];
    const [, mx] = canvasOf(1, 1);
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n; (n = walker.nextNode());) {
      if (!n.data.trim()) continue;
      const cs = getComputedStyle(n.parentElement);
      let bg = null, under = false, strike = false, href = '';
      for (let e = n.parentElement; e !== box; e = e.parentElement) {
        const s = e === n.parentElement ? cs : getComputedStyle(e);
        if (!bg) { const b = rgba(s.backgroundColor); if (b.a > 0) bg = b.c; }
        under ||= s.textDecorationLine.includes('underline');
        strike ||= s.textDecorationLine.includes('line-through');
        if (e.tagName === 'A') href = (e.getAttribute('href') || '').replace(/^#.*/, '');
      }
      const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 600, italic = cs.fontStyle !== 'normal';
      mx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px Helvetica,Arial,sans-serif`;
      const fm = mx.measureText('x');
      const rise = fm.fontBoundingBoxAscent / (fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent);
      const style = { size, bold, italic, bg, under, strike, href, color: rgba(cs.color).c, font: mx.font };
      let run = null;
      const piece = (from, to) => {
        const text = n.data.slice(from, to);
        range.setStart(n, from); range.setEnd(n, to);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (!rects.length) { if (run) run.gap = true; return; }
        if (rects.length > 1 && Math.abs(rects[0].top - rects.at(-1).top) > 2 && [...text].length > 1) { // palabra partida en dos líneas
          let i = from;
          for (const ch of text) { piece(i, i + ch.length); i += ch.length; }
          return;
        }
        const r = rects[0], right = Math.max(...rects.map((q) => q.right));
        const plain = [...text].every((ch) => byteOf(ch) >= 0 || /\s/.test(ch));
        const t = text.replace(/\s/g, ' ');
        if (run && run.plain === plain && Math.abs(run.top + o.top - r.top) < 2) {
          run.text += (run.gap ? ' ' : '') + t; run.right = right - o.left; run.gap = false;
          return;
        }
        run = { kind: 'text', text: t, plain, ...style, left: r.left - o.left, right: right - o.left, top: r.top - o.top, bottom: r.bottom - o.top, base: r.top - o.top + r.height * rise };
        out.push(run);
      };
      for (const m of n.data.matchAll(/\s+|\S+/g)) piece(m.index, m.index + m[0].length);
    }
    for (const i of box.querySelectorAll('img')) {
      const r = i.getBoundingClientRect();
      const k = Math.min(1, 1800 / Math.max(i.naturalWidth, i.naturalHeight));
      const [c, x] = canvasOf(i.naturalWidth * k, i.naturalHeight * k);
      x.drawImage(i, 0, 0, c.width, c.height);
      out.push({ kind: 'img', img: await jpeg(c), left: r.left - o.left, right: r.right - o.left, top: r.top - o.top, bottom: r.bottom - o.top });
    }
    // Emojis y alfabetos que Helvetica no tiene: se dibujan como imagen.
    for (const it of out) {
      if (it.kind !== 'text' || it.plain) continue;
      const S = 4, h = it.bottom - it.top;
      const [c, x] = canvasOf((it.right - it.left) * S, h * S, it.bg ? `rgb(${it.bg})` : '#fff');
      x.scale(S, S); x.font = it.font; x.fillStyle = `rgb(${it.color})`;
      x.fillText(it.text, 0, it.base - it.top);
      it.img = await jpeg(c);
    }
    return out;
  } finally { box.remove(); }
}

function paginate(items) {
  const pages = [];
  let rest = items, start = 0;
  while (rest.length) {
    const over = rest.filter((i) => i.bottom > start + H);
    let next = over.length ? Math.min(...over.map((i) => i.top)) : Infinity;
    if (next <= start) next = start + H; // algo más alto que la página: se corta
    const here = rest.filter((i) => i.top < next);
    if (here.length) pages.push({ start, items: here });
    rest = rest.filter((i) => i.top >= next);
    start = rest.length ? Math.min(...rest.map((i) => i.top)) : next;
  }
  return pages.length ? pages : [{ start: 0, items: [] }];
}

const hex = (bytes) => bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
const utf16 = (s) => { let r = 'feff'; for (let i = 0; i < s.length; i++) r += s.charCodeAt(i).toString(16).padStart(4, '0'); return `<${r}>`; };

// sections: [{title, where, html}] — cada una empieza en página nueva.
export async function makePdf(docTitle, sections) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const pages = [];
  try { for (const s of sections) pages.push(...paginate(await layout(s))); } finally { style.remove(); }

  const objs = []; // cada objeto: lista de trozos
  const add = (...parts) => objs.push(parts);
  add('<</Type/Catalog/Pages 2 0 R>>'); add(''); // 2 se rellena al final
  const fonts = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique']
    .map((n, i) => `/F${i} ${add(`<</Type/Font/Subtype/Type1/BaseFont/${n}/Encoding/WinAnsiEncoding>>`)} 0 R`).join('');
  const kids = [];
  pages.forEach((p, pi) => {
    const X = (x) => f(M + x * K), Y = (y) => f(PH - M - (y - p.start) * K);
    const back = [], front = [], xo = [], links = [];
    for (const it of p.items) {
      const w = it.right - it.left, h = it.bottom - it.top;
      if (it.bg) back.push(`${ink(it.bg, 'rg')} ${X(it.left)} ${Y(it.bottom)} ${f(w * K)} ${f(h * K)} re f`);
      if (it.img) {
        const id = add(`<</Type/XObject/Subtype/Image/Width ${it.img.w}/Height ${it.img.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${it.img.data.length}>>stream\n`, it.img.data, '\nendstream');
        xo.push(`/I${id} ${id} 0 R`);
        front.push(`q ${f(w * K)} 0 0 ${f(h * K)} ${X(it.left)} ${Y(it.bottom)} cm /I${id} Do Q`);
      } else {
        const text = it.text.trimEnd();
        const own = widthOf(it.text, it.bold) * it.size;
        front.push(`BT ${ink(it.color, 'rg')} /F${it.bold + 2 * it.italic} ${f(it.size * K)} Tf ${f(own ? 100 * w / own : 100)} Tz ${X(it.left)} ${Y(it.base)} Td <${hex([...text].map(byteOf))}> Tj ET`);
      }
      const line = (y) => front.push(`${ink(it.color, 'RG')} ${f(it.size * K * 0.06)} w ${X(it.left)} ${Y(y)} m ${X(it.right)} ${Y(y)} l S`);
      if (it.under) line(it.base + it.size * 0.12);
      if (it.strike) line(it.base - it.size * 0.28);
      if (it.href) links.push(`<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${X(it.left)} ${Y(it.bottom)} ${X(it.right)} ${Y(it.top)}]/A<</S/URI/URI<${hex([...new TextEncoder().encode(it.href)])}>>>>>`);
    }
    if (pages.length > 1) {
      const t = `${pi + 1} / ${pages.length}`;
      front.push(`BT 0.45 g /F0 8.5 Tf 100 Tz ${f(PW / 2 - widthOf(t) * 4.25)} 30 Td <${hex([...t].map(byteOf))}> Tj ET`);
    }
    const body = [`q ${f(M - 30)} ${f(M)} ${f(PW - 2 * M + 60)} ${f(PH - 2 * M + 4)} re W n`, ...back, ...front.slice(0, pages.length > 1 ? -1 : undefined), 'Q', ...(pages.length > 1 ? front.slice(-1) : [])].join('\n');
    const content = add(`<</Length ${body.length}>>stream\n${body}\nendstream`);
    kids.push(add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Contents ${content} 0 R/Resources<</Font<<${fonts}>>/XObject<<${xo.join('')}>>>>${links.length ? `/Annots[${links.join('')}]` : ''}>>`));
  });
  objs[1] = [`<</Type/Pages/Count ${kids.length}/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]>>`];
  const info = add(`<</Title${utf16(docTitle)}>>`);

  const enc = new TextEncoder(), parts = [], offsets = [];
  let pos = 0;
  const push = (x) => { const u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); pos += u.length; };
  push('%PDF-1.4\n');
  objs.forEach((o, i) => { offsets.push(pos); push(`${i + 1} 0 obj\n`); o.forEach(push); push('\nendobj\n'); });
  const xref = pos;
  push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
