// Buscar palabras sin mirar mayúsculas ni acentos, y marcarlas en pantalla.
// En la nota se marcan sin tocar su texto: las marcas no se guardan, ni se copian ni se imprimen.
export const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u00a0/g, ' ').toLowerCase();

// Lo que se busca: la frase tal cual y, si no aparece junta, todas sus palabras en cualquier orden.
// Cada palabra se busca desde su principio: «tado» no encuentra «estado». Con inside, también por dentro.
export const parse = (query, inside = false) => {
  const words = [...new Set(fold(query).split(/\s+/).filter(Boolean))];
  return { phrase: fold(query).trim().replace(/\s+/g, ' '), words, inside };
};
const LETTER = /[\p{L}\p{N}]/u;
function flatten(text) {
  let flat = '';
  const at = [];
  let i = 0;
  for (const ch of text) {
    const f = fold(ch);
    for (let k = 0; k < f.length; k++) at.push(i);
    flat += f;
    i += ch.length;
  }
  return { flat, at };
}
function places(flat, word, inside) {
  const out = [];
  if (!word) return out;
  for (let p = flat.indexOf(word); p >= 0; p = flat.indexOf(word, p + 1)) {
    if (!inside && p > 0 && LETTER.test(word[0]) && LETTER.test(flat[p - 1])) continue;
    if (!out.length || p >= out[out.length - 1][1]) out.push([p, p + word.length]);
  }
  return out;
}
// Dónde está dentro del texto: [[principio, final], …]
export function find(text, q) {
  const { flat, at } = flatten(text);
  let list = places(flat, q.phrase, q.inside);
  if (!list.length && q.words.length > 1) {
    list = q.words.flatMap((w) => places(flat, w, q.inside)).sort((a, b) => a[0] - b[0] || b[1] - a[1])
      .filter((r, k, all) => !all.slice(0, k).some((o) => o[1] > r[0]));
  }
  return list.map(([a, b]) => [at[a], at[b] ?? text.length]);
}
// Cuánto se parece: 0 es que no está; cuanto más alto, antes sale en la lista.
export function score(name, text, q) {
  const n = fold(name), t = fold(text);
  const all = (s) => q.words.length > 0 && q.words.every((w) => places(s, w, q.inside).length);
  const exact = (s) => places(s, q.phrase, q.inside).some(([a, b]) => !(a > 0 && LETTER.test(s[a - 1])) && !(b < s.length && LETTER.test(s[b])));
  if (!all(n + '\n' + t)) return 0;
  return n.trim() === q.phrase ? 6 : exact(n) ? 5 : places(n, q.phrase, q.inside).length ? 4 : exact(t) ? 3 : all(n) || places(t, q.phrase, q.inside).length ? 2 : 1;
}

// Texto con las palabras encontradas dentro de <mark>
export function marked(text, q) {
  const out = [];
  let last = 0;
  for (const [a, b] of find(text, q)) {
    const m = document.createElement('mark');
    m.textContent = text.slice(a, b);
    out.push(text.slice(last, a), m);
    last = b;
  }
  out.push(text.slice(last));
  return out;
}

// Un trozo de texto alrededor de lo encontrado
export function excerpt(text, q) {
  const flat = text.replace(/\s+/g, ' ').trim(), [hit] = find(flat, q);
  if (!hit) return '';
  const from = hit[0] < 26 ? 0 : flat.indexOf(' ', hit[0] - 24) + 1 || hit[0];
  const start = Math.min(from, hit[0]);
  return (start ? '…' : '') + flat.slice(start, hit[1] + 120);
}

const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TR|TD|TH|TABLE|HR|BR|IMG)$/;
export function rangesIn(box, q) {
  let text = '';
  const nodes = [];
  const walk = (n) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { nodes.push([text.length, c]); text += c.data; continue; }
      if (c.nodeType !== 1) continue;
      const cut = BLOCK.test(c.tagName);
      if (cut) text += '\n';
      walk(c);
      if (cut) text += '\n';
    }
  };
  walk(box);
  const place = (pos, end) => { // el final pertenece al trozo que termina, no al siguiente
    let k = nodes.length - 1;
    while (k > 0 && (end ? nodes[k][0] >= pos : nodes[k][0] > pos)) k--;
    return [nodes[k][1], Math.min(pos - nodes[k][0], nodes[k][1].length)];
  };
  return find(text, q).map(([a, b]) => {
    const r = document.createRange();
    r.setStart(...place(a, false)); r.setEnd(...place(b, true));
    return r;
  });
}
const canPaint = typeof Highlight === 'function' && !!CSS.highlights;
export function paint(ranges, now = null) {
  if (!canPaint) return;
  CSS.highlights.delete('busca'); CSS.highlights.delete('busca-ahora');
  if (!ranges.length) return;
  CSS.highlights.set('busca', new Highlight(...ranges));
  if (now) { const one = new Highlight(now); one.priority = 1; CSS.highlights.set('busca-ahora', one); }
}
