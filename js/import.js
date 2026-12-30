// Trae notas de otras apps. Todo se lee en el propio dispositivo.
// Entiende: Google Keep (Takeout), Evernote (.enex), Word / Google Docs (.docx),
// Markdown, HTML, texto, y ZIP con cualquier mezcla de lo anterior.
import { AppError } from './store.js';
import { clean, esc, toText, textToHtml, TEXT_COLORS, MARK_COLORS } from './html.js';

const MAX = 300e6; // tope por archivo descomprimido
const ext = (p) => (p.match(/\.([^./]+)$/)?.[1] || '').toLowerCase();
const base = (p) => p.split('/').pop();
const stem = (p) => base(p).replace(/\.[^.]+$/, '');
const dir = (p) => p.split('/').slice(0, -1).join('/');
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime', '3gp': 'video/3gpp', amr: 'audio/amr' };
const mimeOf = (p) => MIME[ext(p)] || '';
export const NOTE_FILE = /\.(txt|md|markdown|html?|docx)$/i;

// ---------- ZIP ----------
export async function unzip(blob) {
  const bad = () => new AppError('El ZIP está dañado o no se puede leer.');
  const tail = new DataView(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  const count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  if (at === 0xffffffff || count === 0xffff) throw new AppError('Ese ZIP es demasiado grande. Descomprímelo y elige los archivos.');
  const cd = new DataView(await blob.slice(at, at + size).arrayBuffer());
  const out = [];
  try {
    for (let p = 0, i = 0; i < count; i++) {
      if (cd.getUint32(p, true) !== 0x02014b50) throw bad();
      const flags = cd.getUint16(p + 8, true), method = cd.getUint16(p + 10, true);
      const packed = cd.getUint32(p + 20, true), full = cd.getUint32(p + 24, true);
      const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
      const pos = cd.getUint32(p + 42, true);
      const raw = new Uint8Array(cd.buffer, p + 46, nl);
      let path;
      try { path = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { path = new TextDecoder('latin1').decode(raw); }
      p += 46 + nl + xl + cl;
      path = path.replace(/\\/g, '/').split('/').filter((s) => s && s !== '.' && s !== '..').join('/') + (/[\\/]$/.test(path) ? '/' : '');
      if (path.endsWith('/') || /(^|\/)(__MACOSX|\.DS_Store|\._)/.test(path)) continue;
      out.push({ path, bytes: async () => {
        if (flags & 1) throw new AppError('El ZIP tiene contraseña.');
        if (full > MAX) throw new AppError('Archivo demasiado grande.');
        const lh = new DataView(await blob.slice(pos, pos + 30).arrayBuffer());
        const from = pos + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const data = blob.slice(from, from + packed);
        if (method === 0) return data.arrayBuffer();
        if (method !== 8) throw bad();
        const r = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        const parts = []; let n = 0;
        for (let c; !(c = await r.read()).done;) { n += c.value.length; if (n > MAX) { r.cancel(); throw bad(); } parts.push(c.value); }
        return new Blob(parts).arrayBuffer();
      } });
    }
  } catch (x) { throw x instanceof AppError ? x : bad(); }
  return out;
}

// ---------- MD5 (Evernote nombra así sus adjuntos) ----------
export function md5(buf) {
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const T = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) | 0);
  const u = new Uint8Array(buf), len = ((u.length + 72) >> 6) << 6;
  const p = new Uint8Array(len); p.set(u); p[u.length] = 128;
  const v = new DataView(p.buffer);
  v.setUint32(len - 8, u.length * 8 >>> 0, true); v.setUint32(len - 4, Math.floor(u.length / 2 ** 29), true);
  let h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let o = 0; o < len; o += 64) {
    let [a, b, c, d] = h;
    for (let i = 0; i < 64; i++) {
      const q = i >> 4;
      const F = q === 0 ? (b & c) | (~b & d) : q === 1 ? (d & b) | (~d & c) : q === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const g = q === 0 ? i : q === 1 ? (5 * i + 1) % 16 : q === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const x = (a + F + T[i] + v.getInt32(o + g * 4, true)) | 0, s = S[q * 4 + (i % 4)];
      a = d; d = c; c = b; b = (b + ((x << s) | (x >>> (32 - s)))) | 0;
    }
    h = [h[0] + a | 0, h[1] + b | 0, h[2] + c | 0, h[3] + d | 0];
  }
  const r = new DataView(new ArrayBuffer(16));
  h.forEach((x, i) => r.setInt32(i * 4, x, true));
  return [...new Uint8Array(r.buffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- formatos ----------
const near = (hex, set, minSat) => { // color de la app más parecido, o nada si es negro, gris o blanco
  const p = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const c = p(hex);
  if (Math.max(...c) - Math.min(...c) < minSat) return '';
  const hue = (q) => { const m = Math.max(...q), n = Math.min(...q); return q.map((x) => (x - n) / (m - n || 1)); };
  const dist = (x) => hue(p(x)).reduce((s, v, i) => s + (v - hue(c)[i]) ** 2, 0);
  return Object.entries(set).filter(([n]) => n !== 'Gris').map(([, v]) => v).sort((a, b) => dist(a) - dist(b))[0];
};

export async function docxToHtml(buf, toImg) {
  const files = new Map((await unzip(new Blob([buf]))).map((x) => [x.path, x]));
  const xml = async (p) => files.has(p) ? new DOMParser().parseFromString(new TextDecoder().decode(await files.get(p).bytes()), 'text/xml') : null;
  const doc = await xml('word/document.xml');
  if (!doc) throw new AppError('No es un documento de Word válido.');
  const rels = new Map([...(await xml('word/_rels/document.xml.rels'))?.getElementsByTagName('Relationship') ?? []].map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  const kid = (n, name) => n && [...n.children].find((c) => c.localName === name);
  const at = (n, name) => n ? [...n.attributes].find((a) => a.localName === name)?.value : undefined;
  const on = (pr, name) => { const n = kid(pr, name); return !!n && !/^(0|false|none)$/.test(at(n, 'val') ?? '1'); };
  const HL = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkYellow: '#808000', darkGreen: '#008000', darkCyan: '#008080', darkRed: '#800000', darkBlue: '#000080', darkMagenta: '#800080' };
  const run = async (r) => {
    const pr = kid(r, 'rPr');
    let s = '';
    for (const c of r.children) {
      if (c.localName === 't') s += esc(c.textContent);
      else if (c.localName === 'tab') s += ' ';
      else if (c.localName === 'br' || c.localName === 'cr') s += '<br>';
      else if (c.localName === 'drawing' || c.localName === 'pict') {
        for (const b of c.getElementsByTagName('*')) {
          if (b.localName !== 'blip' && b.localName !== 'imagedata') continue;
          const target = rels.get(at(b, 'embed') ?? at(b, 'id'));
          const file = target && files.get(target.startsWith('/') ? target.slice(1) : 'word/' + target);
          if (file) s += await toImg(await file.bytes(), base(target), mimeOf(target));
        }
      }
    }
    if (!s || !pr) return s;
    const color = at(kid(pr, 'color'), 'val'), fill = at(kid(pr, 'shd'), 'fill'), hl = HL[at(kid(pr, 'highlight'), 'val')];
    const hex = (x) => /^[0-9a-f]{6}$/i.test(x || '') ? '#' + x : '';
    const css = [];
    const fg = hex(color) && near(hex(color), TEXT_COLORS, 60);
    const bg = (hl || hex(fill)) && near(hl || hex(fill), MARK_COLORS, 40);
    if (fg) css.push(`color:${fg}`);
    if (bg) css.push(`background-color:${bg}`);
    if (css.length) s = `<span style="${css.join(';')}">${s}</span>`;
    if (on(pr, 'b')) s = `<b>${s}</b>`;
    if (on(pr, 'i')) s = `<i>${s}</i>`;
    if (on(pr, 'u')) s = `<u>${s}</u>`;
    if (on(pr, 'strike')) s = `<s>${s}</s>`;
    return s;
  };
  const inline = async (n) => {
    let s = '';
    for (const c of n.children) {
      if (c.localName === 'r') s += await run(c);
      else if (c.localName === 'hyperlink') { const t = await inline(c), u = rels.get(at(c, 'id')); s += u ? `<a href="${esc(u)}">${t}</a>` : t; }
      else if (['ins', 'smartTag', 'sdt', 'sdtContent'].includes(c.localName)) s += await inline(c);
    }
    return s;
  };
  const blocks = async (n) => {
    let s = '', list = false;
    for (const c of n.children) {
      const pr = kid(c, 'pPr'), li = c.localName === 'p' && !!kid(pr, 'numPr');
      if (list !== li) { s += li ? '<ul>' : '</ul>'; list = li; }
      if (c.localName === 'p') {
        const st = at(kid(pr, 'pStyle'), 'val') || '';
        const tag = li ? 'li' : /^(heading|t[ií]tulo|title|ttulo)/i.test(st) ? 'h2' : 'p';
        s += `<${tag}>${await inline(c) || '<br>'}</${tag}>`;
      } else if (c.localName === 'tbl') {
        s += '<table>';
        for (const tr of c.children) if (tr.localName === 'tr') {
          s += '<tr>';
          for (const tc of tr.children) if (tc.localName === 'tc') s += `<td>${await blocks(tc)}</td>`;
          s += '</tr>';
        }
        s += '</table>';
      } else if (c.localName === 'sdt') s += await blocks(kid(c, 'sdtContent') ?? c);
    }
    return s + (list ? '</ul>' : '');
  };
  return blocks(kid(doc.documentElement, 'body'));
}

function mdToHtml(md) {
  const inline = (t) => {
    const keep = [];
    const hold = (x) => `\u0001${keep.push(x) - 1}\u0002`;
    return esc(t)
      .replace(/`([^`]+)`/g, (_, c) => hold(`<code>${c}</code>`))
      .replace(/!\[\[([^\]|]+)[^\]]*\]\]/g, (_, s) => hold(`<img src="${s}">`))
      .replace(/!\[([^\]]*)\]\(&#60;([^)]*?)&#62;\)|!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_, a, s, a2, s2) => hold(`<img alt="${a ?? a2}" src="${s ?? s2}">`))
      .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_, a, u) => hold(`<a href="${u}">`) + a + '</a>')
      .replace(/(\*\*|__)(?=\S)(.+?)\1/g, '<b>$2</b>')
      .replace(/(^|[^\w*])[*_](?=\S)([^*_]+?)[*_](?!\w)/g, '$1<i>$2</i>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/==(.+?)==/g, `<span style="background-color:${MARK_COLORS.Amarillo}">$1</span>`)
      .replace(/\u0001(\d+)\u0002/g, (_, i) => keep[i]);
  };
  let out = '', list = '', code = null;
  const end = () => { if (list) out += `</${list}>`; list = ''; };
  for (const l of md.replace(/^\ufeff?---\r?\n[\s\S]*?\r?\n---\r?\n/, '').split(/\r?\n/)) {
    if (/^\s*```/.test(l)) { if (code === null) { end(); code = []; } else { out += `<pre>${esc(code.join('\n'))}</pre>`; code = null; } continue; }
    if (code) { code.push(l); continue; }
    let m;
    if ((m = l.match(/^#{1,6}\s+(.*)/))) { end(); out += `<h2>${inline(m[1])}</h2>`; }
    else if ((m = l.match(/^\s*(?:([-*+])|\d+[.)])\s+(\[[ xX]\]\s+)?(.*)/))) {
      const t = m[1] ? 'ul' : 'ol';
      if (list !== t) { end(); out += `<${t}>`; list = t; }
      out += `<li>${m[2] ? (/x/i.test(m[2]) ? '☑ ' : '☐ ') : ''}${inline(m[3])}</li>`;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { end(); out += '<hr>'; }
    else if (!l.trim()) end();
    else { end(); out += `<p>${inline(l.replace(/^>\s?/, ''))}</p>`; }
  }
  if (code) out += `<pre>${esc(code.join('\n'))}</pre>`;
  end();
  return out;
}

const text = async (e) => {
  const b = await e.bytes(), u = new Uint8Array(b);
  if ((u[0] === 255 && u[1] === 254) || (u[0] === 254 && u[1] === 255)) return new TextDecoder(u[0] === 255 ? 'utf-16le' : 'utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
};
const enDate = (s) => { const m = s?.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/); return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) : 0; };

function note(o, html) {
  const h = clean(html);
  return { ...o, type: 'note', body: h, snippet: toText(h).slice(0, 200) };
}

// entries: [{path, bytes()}]. Emite notas y archivos uno a uno para no llenar la memoria.
// toImg(bytes, nombre, mime) devuelve '<img…>' o '' si el navegador no puede leerla.
export async function* convert(entries, toImg, problems) {
  const byPath = new Map(entries.map((e) => [e.path, e]));
  const used = new Set();
  const keep = [];
  for (const e of entries) {
    if (ext(e.path) !== 'json') continue;
    try {
      const o = JSON.parse(await text(e));
      if (o?.app === 'notas-app') continue;
      if (o && typeof o === 'object' && 'isTrashed' in o && ('textContent' in o || 'listContent' in o || 'attachments' in o || 'title' in o)) keep.push([e, o]);
    } catch { /* no es de Keep: irá como archivo */ }
  }
  const find = (from, src) => { // imagen citada desde una nota
    let s = src; try { s = decodeURIComponent(src); } catch { /* tal cual */ }
    const parts = dir(from) ? dir(from).split('/') : [];
    for (const p of s.split(/[?#]/)[0].split('/')) p === '..' ? parts.pop() : p && p !== '.' && parts.push(p);
    return byPath.get(parts.join('/')) ?? entries.find((x) => base(x.path) === base(s));
  };
  const asFile = async (e, d = dir(e.path)) => ({ dir: d, type: 'file', name: base(e.path), mime: e.mime || mimeOf(e.path), body: await e.bytes(), created: e.date, updated: e.date });

  // Google Keep
  const keepDirs = new Set(keep.map(([e]) => dir(e.path)));
  for (const [e, o] of keep) {
    used.add(e.path);
    used.add(e.path.replace(/json$/i, 'html'));
    for (const x of entries) if (dir(x.path) === dir(e.path) && /\.txt$/i.test(x.path) && /^(Labels|Etiquetas)\.txt$/i.test(base(x.path))) used.add(x.path);
    try {
      let html = o.listContent ? `<ul>${o.listContent.map((i) => `<li>${i.isChecked ? '☑' : '☐'} ${esc(i.text || '')}</li>`).join('')}</ul>` : textToHtml(o.textContent || '');
      const extra = [];
      for (const a of o.attachments ?? []) {
        const f = find(e.path, a.filePath || '') ?? entries.find((x) => dir(x.path) === dir(e.path) && stem(x.path) === stem(a.filePath || ''));
        if (!f) { problems.push(a.filePath); continue; }
        used.add(f.path);
        if (o.isTrashed) continue;
        const img = (a.mimetype || mimeOf(f.path)).startsWith('image/') && await toImg(await f.bytes(), base(f.path), a.mimetype || mimeOf(f.path));
        if (img) html += img; else extra.push(await asFile(f, ''));
      }
      if (o.isTrashed) continue;
      for (const a of o.annotations ?? []) if (a.url && !(o.textContent || '').includes(a.url)) html += `<p><a href="${esc(a.url)}">${esc(a.title || a.url)}</a></p>`;
      const updated = Math.round(o.userEditedTimestampUsec / 1000) || 0;
      yield note({ dir: o.isArchived ? 'Archivadas' : o.labels?.[0]?.name?.replace(/\//g, '-') || '', name: o.title || '', created: Math.round(o.createdTimestampUsec / 1000) || updated, updated }, html);
      yield* extra;
    } catch (x) { console.error(x); problems.push(base(e.path)); }
  }

  if (keep.length) for (const x of entries) if (/^archive_browser\.html$/i.test(base(x.path))) used.add(x.path); // índice de Takeout

  const later = [];
  for (const e of entries) {
    if (used.has(e.path)) continue;
    const x = ext(e.path);
    try {
      if (x === 'enex') {
        const doc = new DOMParser().parseFromString(await text(e), 'text/xml');
        if (doc.querySelector('parsererror')) throw new Error('enex');
        const book = [dir(e.path), stem(e.path)].filter(Boolean).join('/');
        for (const n of doc.getElementsByTagName('note')) {
          const get = (t) => [...n.children].find((c) => c.tagName === t)?.textContent;
          const name = get('title') || '';
          try {
            const res = new Map();
            for (const r of n.getElementsByTagName('resource')) {
              const b = Uint8Array.from(atob((r.querySelector('data')?.textContent || '').replace(/\s/g, '')), (c) => c.charCodeAt(0)).buffer;
              const mime = r.querySelector('mime')?.textContent || '';
              res.set(md5(b), { b, mime, name: r.querySelector('file-name')?.textContent || `Adjunto.${Object.keys(MIME).find((k) => MIME[k] === mime) || 'bin'}` });
            }
            const body = new DOMParser().parseFromString((get('content') || '').replace(/<(en-media|en-todo)\b([^>]*?)\/>/g, '<$1$2></$1>'), 'text/html').body;
            for (const t of body.querySelectorAll('en-todo')) t.replaceWith(t.getAttribute('checked') === 'true' ? '☑ ' : '☐ ');
            const put = new Set();
            for (const m of body.querySelectorAll('en-media')) {
              const hash = m.getAttribute('hash'), r = res.get(hash);
              const img = r?.mime.startsWith('image/') && await toImg(r.b, r.name, r.mime);
              if (img) { put.add(hash); m.outerHTML = img; } else m.replaceWith(r ? `[${r.name}]` : '');
            }
            const created = enDate(get('created')), updated = enDate(get('updated')) || created;
            yield { ...note({ dir: book, name, created, updated }, clean(body.innerHTML, { paste: true })) };
            for (const [k, r] of res) if (!put.has(k)) yield { dir: book, type: 'file', name: r.name, mime: r.mime, body: r.b, created, updated };
          } catch (err) { console.error(err); problems.push(name || 'nota de Evernote'); }
        }
      } else if (NOTE_FILE.test(e.path)) {
        let html;
        if (x === 'docx') html = await docxToHtml(await e.bytes(), toImg);
        else {
          const t = await text(e);
          html = x === 'txt' ? textToHtml(t) : x.startsWith('htm') ? t : mdToHtml(t);
          if (x !== 'txt') {
            const d = new DOMParser().parseFromString(html, 'text/html');
            for (const i of d.querySelectorAll('img')) {
              const src = i.getAttribute('src') || '';
              if (/^(data|https?):/i.test(src)) continue;
              const f = find(e.path, src);
              const img = f && await toImg(await f.bytes(), base(f.path), mimeOf(f.path));
              if (img) { used.add(f.path); i.outerHTML = img; }
            }
            html = clean(d.body.innerHTML, { paste: true });
          }
        }
        // Notion añade un código de 32 letras al nombre
        yield note({ dir: dir(e.path), name: stem(e.path).replace(/ [0-9a-f]{32}$/, ''), created: e.date, updated: e.date }, html);
      } else later.push(e); // los archivos, al final: algunos ya habrán entrado dentro de una nota
    } catch (err) { console.error(err); problems.push(base(e.path)); }
  }
  for (const e of later) {
    if (used.has(e.path)) continue;
    try { yield await asFile(e, keepDirs.has(dir(e.path)) ? '' : undefined); } catch (err) { console.error(err); problems.push(base(e.path)); }
  }
}

// files: FileList -> lista plana, abriendo los ZIP.
export async function expand(files) {
  const out = [];
  for (const f of files) {
    if (ext(f.name) === 'zip') {
      const all = await unzip(f);
      out.push(...all.map((e) => files.length > 1 && !/takeout/i.test(f.name) ? { ...e, path: `${stem(f.name)}/${e.path}` } : e));
    } else out.push({ path: f.name, bytes: () => f.arrayBuffer(), mime: f.type, date: f.lastModified });
  }
  return out;
}
