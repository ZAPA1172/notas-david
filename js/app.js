import * as store from './store.js';
import { clean, toText, textToHtml, toDocument, TEXT_COLORS, MARK_COLORS } from './html.js';
import { zip, safeName } from './zip.js';
import { makePdf } from './pdf.js';
import { anchor, isMaps, kindOf, labelOf, linkify, pasteLinks, routeUrl, toUrl } from './links.js';
import { convert, docxToHtml, expand, NOTE_FILE } from './import.js';

const $ = (s) => document.querySelector(s);
const AUTOLOCK = 5 * 60000;

// ---------- piezas ----------
const ICONS = {
  note: '<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h5"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  file: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>',
  photo: '<path d="M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5"/><circle cx="16" cy="9" r="1.5"/>',
  lock: '<path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4"/>',
  open: '<path d="M3 11h12v10H3zM12 11V7a4 4 0 0 1 8 0v3"/>',
  dots: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4M5 12v9h14v-9"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
  move: '<path d="M3 6h6l2 2h10v11H3zM9 14h6M13 11.500l2.500 2.500-2.500 2.500"/>',
  down: '<path d="M12 3v12M8 11l4 4 4-4M5 20h14"/>',
  up: '<path d="M12 16V4M8 8l4-4 4 4M5 20h14"/>',
  print: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>',
  bold: '<path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z" stroke-width="2.600"/>',
  italic: '<path d="M10 4h8M6 20h8M14 4l-4 16"/>',
  under: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  color: '<path d="M6 16L12 3l6 13M8.500 11h7"/><path d="M5 21h14" stroke="#c62828" stroke-width="3"/>',
  mark: '<path d="M9 14l7-10 4 3-7 10-4 1z"/><path d="M4 21h16" stroke="#ffd400" stroke-width="4"/>',
  head: '<path d="M6 4v16M18 4v16M6 12h12"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.200"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1.500 1.500M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1.500-1.500"/>',
  pin: '<path d="M12 21c-4-5-7-8-7-12a7 7 0 0 1 14 0c0 4-3 7-7 12z"/><circle cx="12" cy="9" r="2.500"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  moon: '<path d="M20 14A8.500 8.500 0 0 1 10 4a8.500 8.500 0 1 0 10 10z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/>',
  chat: '<path d="M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5"/>',
  undo: '<path d="M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"/>',
};
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
}
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

// Contraseña con botón para verla mientras se escribe.
function withEye(input) {
  const btn = h('button', { type: 'button', className: 'icon eye' });
  const show = (on) => {
    input.type = on ? 'text' : 'password';
    const label = on ? 'Ocultar contraseña' : 'Mostrar contraseña';
    btn.replaceChildren(icon(on ? 'eyeoff' : 'eye'));
    btn.title = label; btn.setAttribute('aria-label', label);
  };
  btn.addEventListener('click', () => { show(input.type === 'password'); input.focus(); });
  for (const [k, v] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false']]) input.setAttribute(k, v);
  show(false);
  return h('span', { className: 'pw' }, input, btn);
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  // dentro de un diálogo abierto el aviso quedaría tapado
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4500);
}
const fail = (e) => {
  if (!(e instanceof store.AppError)) console.error(e);
  toast(e instanceof store.AppError ? e.message : 'Algo ha fallado y no se ha completado. Inténtalo otra vez.');
};
// Empieza en el acto: pegar y soltar deben responder antes de que actúe el navegador.
const act = (fn) => (...a) => { try { return Promise.resolve(fn(...a)).catch(fail); } catch (e) { return fail(e); } };

function dialog(build) {
  return new Promise((done) => {
    const d = h('dialog');
    let result = null;
    const close = (v) => { result = v; d.close(); };
    d.append(...build(close));
    d.addEventListener('close', () => { if (d.contains($('#toast'))) document.body.append($('#toast')); d.remove(); done(result); });
    d.addEventListener('click', (e) => { if (e.target === d) close(null); });
    document.body.append(d);
    d.showModal();
  });
}
// submit puede lanzar un error: se muestra sin cerrar la ventana.
const form = ({ title, text, fields = [], ok = 'Aceptar', danger, submit = (v) => v }) => dialog((close) => {
  const inputs = fields.map((f) => f.options
    ? h('select', { name: f.name }, f.options.map((o) => h('option', { value: o.value, textContent: o.label })))
    : h('input', { name: f.name, type: f.type || 'text', autocomplete: f.autocomplete || 'off', required: f.type === 'password' || f.type === 'checkbox', checked: false, value: f.type === 'checkbox' ? 'on' : f.value || '' }));
  const err = h('p', { className: 'err', role: 'alert' });
  const go = h('button', { className: 'btn ' + (danger ? 'danger' : 'primary'), textContent: ok });
  const f = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    go.disabled = true; err.textContent = '';
    try {
      const r = await submit(Object.fromEntries(inputs.map((i) => [i.name, i.value])));
      close(r ?? true);
    } catch (x) {
      if (!(x instanceof store.AppError)) console.error(x);
      err.textContent = x instanceof store.AppError ? x.message : 'Algo ha fallado. Inténtalo otra vez.';
      go.disabled = false;
    }
  } },
  h('h2', { textContent: title }), text && h('p', { textContent: text }),
  fields.map((x, i) => x.type === 'checkbox'
    ? h('label', { className: 'check' }, inputs[i], x.label)
    : h('label', {}, x.label, x.type === 'password' ? withEye(inputs[i]) : inputs[i])),
  err,
  h('div', { className: 'acts' }, h('button', { type: 'button', className: 'btn', textContent: 'Cancelar', onclick: () => close(null) }), go));
  return [f];
});
const menu = (title, options) => dialog((close) => [
  h('h2', { textContent: title }),
  h('div', { className: 'menu' }, options.filter(Boolean).map(([ic, label, fn, danger]) =>
    h('button', { className: danger ? 'danger' : '', onclick: () => close(fn) }, icon(ic), label))),
  h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cerrar', onclick: () => close(null) })),
]).then((fn) => fn && act(fn)());

// ---------- estado y navegación ----------
let folder = null;   // carpeta que se ve en la lista
let current = null;  // elemento abierto a la derecha
let special = '';    // 'trash'
let query = '';
let editor = null;
const urls = [];

const go = (hash) => { if (location.hash === hash) return route(); location.hash = hash; };
const goFolder = (id) => go(id ? `#/f/${id}` : '#/');
const goItem = (id) => go(`#/i/${id}`);
const title = (v) => v.name || v.snippet.split('\n')[0].slice(0, 80) || (v.locked ? 'Protegido' : v.type === 'note' ? 'Nota sin título' : 'Sin nombre');

const route = act(async () => {
  await leaveEditor();
  clearPrint();
  const [, kind, id] = location.hash.split('/');
  current = null; special = '';
  if (kind === 'trash') { special = 'trash'; folder = null; }
  else if (kind && (!store.items.has(id) || store.inTrash(id))) { folder = null; history.replaceState(null, '', '#/'); }
  else if (kind === 'f') folder = id;
  else if (kind === 'i') { current = id; folder = store.items.get(id).parentId; }
  else folder = null;
  renderList();
  await renderDetail();
});

// ---------- lista ----------
const fmtDate = (t) => {
  const d = new Date(t), today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
};
const fmtSize = (n) => n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(1).replace('.', ',')} MB`;
const iconOf = (v) => v.type === 'file' ? (v.mime.startsWith('image/') ? 'photo' : 'file') : v.type;

function row(v) {
  let sub;
  if (v.type === 'folder') sub = 'Carpeta · ' + (v.locked ? 'cerrada con contraseña' : plural(store.children(v.id).length).toLowerCase());
  else if (v.locked) sub = v.type === 'note' ? 'Nota · cerrada con contraseña' : 'Archivo · cerrado con contraseña';
  else sub = `${v.type === 'note' ? 'Nota' : 'Archivo'} · ${fmtDate(v.updated)} · ${v.type === 'file' ? fmtSize(v.size) : (v.name ? v.snippet : v.snippet.split('\n').slice(1).join(' ')).trim() || 'Sin más texto'}`;
  const name = title(v);
  return h('div', { className: 'row' + (v.id === current ? ' on' : '') },
    h('button', { className: 'go', onclick: () => special === 'trash' ? trashMenu(v) : v.type === 'folder' ? goFolder(v.id) : goItem(v.id) },
      icon(iconOf(v)), h('span', { className: 't' }, h('b', { textContent: name }), h('small', { textContent: sub })),
      v.isVault && h('span', { className: 'pad' + (v.locked ? '' : ' off'), title: v.locked ? 'Con contraseña, cerrada' : 'Con contraseña, abierta ahora' }, icon(v.locked ? 'lock' : 'open'))),
    h('button', { className: 'icon', 'aria-label': `Opciones de ${name}`, onclick: () => special === 'trash' ? trashMenu(v) : itemMenu(v.id) }, icon('dots')));
}
const plural = (n) => n === 0 ? 'Vacía' : n === 1 ? '1 elemento' : `${n} elementos`;
const sorted = (list) => list.sort((a, b) => (b.type === 'folder') - (a.type === 'folder') ||
  (a.type === 'folder' ? title(a).localeCompare(title(b), 'es') : b.updated - a.updated));

let searchRun = 0;
function renderList() {
  searchRun++;
  document.body.classList.toggle('open', !!current);
  $('#lockall').hidden = !store.openVaults().length;
  const list = $('#list'), crumbs = $('#crumbs');
  const crumb = (label, onclick, here) => h('button', { className: 'crumb', textContent: label, onclick, 'aria-current': here ? 'page' : null });
  const path = folder ? store.ancestors(folder) : [];
  crumbs.replaceChildren(...special
    ? [crumb('Todas', () => goFolder(null)), '›', crumb('Papelera', () => {}, true)]
    : [crumb('Todas', () => goFolder(null), !folder), ...path.flatMap((r, i) => ['›', crumb(title(store.view(r.id)), () => goFolder(r.id), i === path.length - 1)])]);
  if (folder || special) crumbs.prepend(h('button', { className: 'icon up', title: 'Volver', 'aria-label': 'Volver atrás', onclick: () => goFolder(special ? null : store.items.get(folder)?.parentId) }, icon('back')));
  const locked = folder && store.isLocked(folder);
  $('#adds').hidden = !!special || !!locked;
  $('#addfolder span').textContent = folder ? 'Subcarpeta' : 'Carpeta';
  if (query) return search();
  if (locked) return list.replaceChildren(current
    ? h('div', { className: 'empty' }, h('h2', { textContent: 'Carpeta bloqueada' }))
    : unlockForm(store.vaultOf(folder), 'l'));
  const found = sorted(special ? store.trashed() : store.children(folder));
  list.replaceChildren(...found.map(row));
  if (!found.length) list.append(special
    ? h('div', { className: 'empty' }, h('h2', { textContent: 'La papelera está vacía' }))
    : h('div', { className: 'empty' }, h('h2', { textContent: folder ? 'Esta carpeta está vacía' : 'Aún no hay notas' }), h('p', { textContent: 'Pulsa «Nota» para escribir, o añade fotos y archivos.' })));
}

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function search() {
  const run = searchRun, q = fold(query), found = [];
  let hidden = 0;
  for (const id of [...store.items.keys()]) {
    if (!store.items.has(id) || store.inTrash(id)) continue;
    const v = store.view(id);
    if (v.locked) hidden++;
    if (fold(v.name).includes(q)) found.push(v);
    else if (v.type === 'note' && !v.locked && fold(toText(await store.read(id).catch(() => ''))).includes(q)) found.push(v);
    if (run !== searchRun) return;
  }
  $('#list').replaceChildren(...sorted(found).map(row),
    ...(found.length ? [] : [h('div', { className: 'empty' }, h('h2', { textContent: 'Sin resultados' }), h('p', { textContent: hidden ? 'No se busca dentro de lo protegido mientras está bloqueado.' : 'Prueba con otra palabra.' }))]));
}

function unlockForm(vault, key) {
  const v = store.view(vault);
  const pw = h('input', { type: 'password', autocomplete: 'off', id: 'pw-' + key, required: true, 'aria-label': 'Contraseña' });
  const err = h('p', { className: 'err', role: 'alert' });
  const btn = h('button', { className: 'btn primary', textContent: 'Abrir' });
  return h('form', { className: 'unlock', onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; btn.textContent = 'Abriendo…'; err.textContent = '';
    try { await store.unlock(vault, pw.value); touch(); await route(); } catch (x) {
      err.textContent = x instanceof store.AppError ? x.message : 'No se ha podido abrir.';
      btn.disabled = false; btn.textContent = 'Abrir'; pw.select();
    }
  } }, icon('lock'), h('h2', { textContent: title(v) }), h('p', { textContent: 'Está encriptado. Escribe su contraseña.' }), withEye(pw), err, btn,
    h('button', { type: 'button', className: 'btn', onclick: () => goFolder(store.items.get(vault)?.parentId) }, icon('back'), 'Volver'));
}

// ---------- detalle ----------
async function renderDetail() {
  const main = $('#detail');
  urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  if (!current) return main.replaceChildren(h('div', { className: 'empty' }, h('h2', { textContent: 'Nada abierto' }), h('p', { textContent: 'Elige una nota de la lista o crea una nueva.' })));
  const id = current, v = store.view(id);
  const bar = h('header', { className: 'bar' },
    h('button', { id: 'back', className: 'icon', 'aria-label': 'Volver', onclick: () => goFolder(folder) }, icon('back')),
    v.type === 'file' && h('span', { className: 'dtitle', textContent: title(v) }),
    h('span', { id: 'saved' }), h('span', { className: 'grow' }),
    v.type === 'note' && !v.locked && h('button', { className: 'icon', title: 'Preguntar a Claude', 'aria-label': 'Preguntar a Claude', onclick: act(() => askClaude(id)) }, icon('chat')),
    !v.locked && h('button', { className: 'icon', title: 'Imprimir', 'aria-label': 'Imprimir', onclick: act(() => printItem(id)) }, icon('print')),
    !v.locked && h('button', { className: 'icon', title: 'Compartir', 'aria-label': 'Compartir', onclick: act(() => share(id)) }, icon('share')),
    h('button', { className: 'icon', 'aria-label': 'Opciones', onclick: () => itemMenu(id) }, icon('dots')));
  if (v.locked) return main.replaceChildren(bar, unlockForm(v.vault, 'd'));
  const body = await store.read(id);
  if (id !== current) return;
  main.replaceChildren(bar, ...(v.type === 'note' ? noteEditor(v, body) : fileViewer(v, body)));
  if (v.type === 'note' && !v.name && !body) $('#body').focus();
}

function fileViewer(v, buf) {
  const url = (type) => { const u = URL.createObjectURL(new Blob([buf], { type })); urls.push(u); return u; };
  const m = v.mime, name = title(v);
  const asText = /^text\/|json|xml$/.test(m) || /\.(txt|md|csv|log)$/i.test(v.name);
  let el;
  if (m.startsWith('image/')) {
    el = h('img', { src: url(m), alt: name, onerror: () => el.replaceWith(noPreview()) });
  } else if (m === 'application/pdf') el = h('iframe', { src: url(m), title: name });
  else if (m.startsWith('video/')) el = h('video', { src: url(m), controls: true, playsInline: true });
  else if (m.startsWith('audio/')) el = h('audio', { src: url(m), controls: true });
  else if (asText && buf.byteLength < 2e6) el = h('pre', { textContent: new TextDecoder().decode(buf) });
  else el = noPreview();
  function noPreview() {
    return h('div', { className: 'empty' }, h('h2', { textContent: 'Sin vista previa' }), h('p', { textContent: 'Guárdalo o compártelo para abrirlo con otra app.' }),
      h('button', { className: 'btn primary', textContent: 'Guardar o compartir', onclick: act(() => share(v.id)) }));
  }
  return [h('div', { className: 'viewer' }, el)];
}

function noteEditor(v, html) {
  const titleEl = h('input', { id: 'title', value: v.name, placeholder: 'Título', 'aria-label': 'Título', autocomplete: 'off', maxLength: 200 });
  const body = h('div', { id: 'body', contentEditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texto de la nota', spellcheck: true });
  body.innerHTML = clean(html) || '<p><br></p>';
  linkify(body);
  const ed = editor = { id: v.id, titleEl, body, dirty: false, timer: 0, blankStart: !v.name && !html };
  const blank = () => body.classList.toggle('blank', !body.textContent && !body.querySelector('img,li'));
  const changed = () => {
    // Chrome añade tamaños de letra al insertar; aquí sobran
    for (const el of body.querySelectorAll('[style*="font-size"]')) dropStyle(el, 'font-size');
    ed.dirty = true; blank();
    $('#saved').textContent = 'Guardando…';
    clearTimeout(ed.timer);
    ed.timer = setTimeout(() => flush().catch(fail), 500);
  };
  const exec = (cmd, val = null) => {
    body.focus();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, val);
    if (val === 'transparent') {
      for (const el of body.querySelectorAll('[style*="background-color"]')) {
        if (/transparent|, 0\)$/.test(el.style.backgroundColor) && !el.parentElement.closest('#body [style*="background-color"]')) dropStyle(el, 'background-color');
      }
    }
    changed(); marks();
  };
  const dropStyle = (el, prop) => { el.style.removeProperty(prop); if (!el.getAttribute('style')) el.removeAttribute('style'); };
  const toggles = {};
  const tool = (ic, label, fn, cmd) => {
    const b = h('button', { className: 'icon', title: label, 'aria-label': label, onpointerdown: (e) => e.preventDefault(), onmousedown: (e) => e.preventDefault(), onclick: fn }, icon(ic));
    if (cmd) { b.setAttribute('aria-pressed', 'false'); toggles[cmd] = b; }
    return b;
  };
  const inHeading = () => /^h[1-6]$/i.test(document.queryCommandValue('formatBlock'));
  const marks = () => {
    if (document.activeElement !== body || !body.contains(getSelection().anchorNode)) return;
    for (const c of ['bold', 'italic', 'underline', 'insertUnorderedList']) toggles[c].setAttribute('aria-pressed', document.queryCommandState(c));
    toggles.head.setAttribute('aria-pressed', inHeading());
  };
  ed.marks = marks;

  const sw = h('div', { className: 'swatches', hidden: true });
  const swatches = (kind) => {
    if (!sw.hidden && sw.dataset.kind === kind) { sw.hidden = true; return; }
    const isMark = kind === 'mark';
    const keep = (e) => e.preventDefault();
    const pick = (val) => () => { exec(isMark ? 'hiliteColor' : 'foreColor', val); sw.hidden = true; };
    sw.dataset.kind = kind;
    sw.replaceChildren(
      ...Object.entries(isMark ? MARK_COLORS : TEXT_COLORS).map(([n, c]) =>
        h('button', { className: 'sw', textContent: n, style: isMark ? `background:${c}` : `color:${c}`, onpointerdown: keep, onmousedown: keep, onclick: pick(c) })),
      h('button', { className: 'sw', textContent: isMark ? 'Sin marcar' : 'Color normal', onpointerdown: keep, onmousedown: keep, onclick: isMark ? pick('transparent') : () => { plainColor(); sw.hidden = true; } }));
    sw.hidden = false;
  };
  // Marca el tramo con un color centinela y después lo quita, para volver al color del tema.
  const plainColor = () => {
    exec('foreColor', '#010203');
    for (const el of body.querySelectorAll('[style*="color"]')) {
      if (el.style.color === 'rgb(1, 2, 3)') dropStyle(el, 'color');
    }
    changed();
  };

  // ----- enlaces -----
  const saveRange = () => {
    const s = getSelection();
    return s.rangeCount && body.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
  };
  const insertLink = (at, url, label) => {
    if (editor !== ed) return;
    body.focus();
    const s = getSelection();
    if (at) { s.removeAllRanges(); s.addRange(at); } else { s.selectAllChildren(body); s.collapseToEnd(); }
    document.execCommand('insertHTML', false, anchor(url, label) + '&nbsp;');
    changed();
  };
  const askLink = (url, label, ok) => form({
    title: ok === 'Insertar' ? 'Insertar enlace' : 'Cambiar enlace',
    text: 'Vale un enlace de Maps, una web, un correo o un teléfono.',
    fields: [{ name: 'url', label: 'Enlace', value: url }, { name: 'label', label: 'Texto que se verá (opcional)', value: label }], ok,
    submit: (f) => {
      const u = toUrl(f.url);
      if (!u) throw new store.AppError('Eso no parece un enlace, un correo ni un teléfono.');
      return { url: u, label: f.label.trim() };
    },
  });
  const askRoute = () => form({
    title: 'Crear ruta de Maps',
    fields: [
      { name: 'from', label: 'Desde (vacío: desde donde estés)' },
      { name: 'stops', label: 'Paradas, separadas por punto y coma (opcional)' },
      { name: 'to', label: 'Hasta' },
      { name: 'mode', label: 'Cómo', options: [{ value: 'driving', label: 'En coche' }, { value: 'walking', label: 'A pie' }, { value: 'bicycling', label: 'En bici' }, { value: 'transit', label: 'Transporte público' }] },
    ], ok: 'Insertar',
    submit: (f) => {
      const stops = f.stops.split(';').map((x) => x.trim()).filter(Boolean);
      if (!f.to.trim()) throw new store.AppError('Escribe hasta dónde va la ruta.');
      if (stops.length > 9) throw new store.AppError('Maps admite 9 paradas como mucho. Divide el circuito en varias rutas.');
      if (stops.length && f.mode === 'transit') throw new store.AppError('En transporte público, Maps no admite paradas intermedias.');
      const url = routeUrl({ from: f.from.trim(), stops, to: f.to.trim(), mode: f.mode });
      return { url, label: labelOf(url) };
    },
  });
  const linkMenu = () => {
    const at = saveRange(), text = at ? at.toString().trim() : '';
    hideCard();
    menu('Insertar enlace', [
      ['link', 'Pegar enlace de Maps, web o correo', async () => { const r = await askLink(toUrl(text), toUrl(text) ? '' : text, 'Insertar'); if (r) insertLink(at, r.url, r.label); }],
      ['pin', 'Crear ruta de Maps', async () => { const r = await askRoute(); if (r) insertLink(at, r.url, text || r.label); }],
    ]);
  };
  // Al tocar un enlace aparece debajo qué hacer con él.
  const card = h('div', { className: 'card', hidden: true, contentEditable: 'false' });
  const hideCard = () => { card.hidden = true; };
  const showCard = (a) => {
    const url = a.href, web = /^http/.test(url);
    card.replaceChildren(
      h('a', { className: 'btn primary', href: url, target: web ? '_blank' : null, rel: 'noopener noreferrer', onclick: () => setTimeout(hideCard) },
        icon(isMaps(url) ? 'pin' : 'link'), { maps: 'Abrir en Maps', mail: 'Escribir correo', tel: 'Llamar', web: 'Abrir web' }[kindOf(url)]),
      h('button', { className: 'btn', textContent: 'Cambiar', onclick: act(async () => {
        hideCard();
        const r = await askLink(url.replace(/^(mailto|tel):/, ''), a.textContent, 'Guardar');
        if (!r || !a.isConnected) return;
        a.setAttribute('href', r.url); a.textContent = r.label || labelOf(r.url);
        changed();
      }) }),
      h('button', { className: 'btn', textContent: 'Quitar', title: 'Quita el enlace y deja el texto', onclick: () => { hideCard(); a.replaceWith(...a.childNodes); changed(); } }));
    card.hidden = false;
    const box = card.offsetParent.getBoundingClientRect(), rects = a.getClientRects(), r = rects[rects.length - 1];
    card.style.top = `${r.bottom - box.top + 6}px`;
    card.style.left = `${Math.max(8, Math.min(r.left - box.left, box.width - card.offsetWidth - 8))}px`;
  };

  const picker = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  let range = null;
  picker.addEventListener('change', act(async () => {
    const files = [...picker.files];
    picker.value = '';
    await addPhotos(files);
  }));
  const addPhotos = async (files) => {
    for (const f of files) {
      const src = await shrink(f);
      if (editor !== ed) return;
      body.focus();
      if (range) { getSelection().removeAllRanges(); getSelection().addRange(range); range = null; }
      else if (!body.contains(getSelection().anchorNode)) getSelection().selectAllChildren(body), getSelection().collapseToEnd();
      getSelection().collapseToEnd(); // la foto no sustituye al texto seleccionado
      const img = h('img', { src, alt: f.name });
      document.execCommand('insertHTML', false, img.outerHTML + '<p><br></p>');
      changed();
    }
  };

  body.addEventListener('input', () => {
    hideCard();
    // tras borrarlo todo, el navegador puede dejar el texto fuera de un párrafo
    if ([...body.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) document.execCommand('formatBlock', false, '<p>');
    changed();
  });
  titleEl.addEventListener('input', changed);
  titleEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); body.focus(); } });
  body.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  body.addEventListener('paste', act(async (e) => {
    e.preventDefault();
    const photos = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    const rich = e.clipboardData.getData('text/html'), text = e.clipboardData.getData('text/plain');
    if (photos.length && !text) return addPhotos(photos);
    const s = getSelection(), only = toUrl(text);
    if (only && /^(https?:|www\.)/i.test(text.trim()) && s.toString().trim()) document.execCommand('insertHTML', false, anchor(only, s.toString().trim()));
    else if ((only || !rich) && pasteLinks(text)) document.execCommand('insertHTML', false, pasteLinks(text));
    else if (rich) document.execCommand('insertHTML', false, clean(rich, { paste: true }));
    else document.execCommand('insertText', false, text);
    changed();
  }));
  body.addEventListener('drop', act(async (e) => {
    e.preventDefault(); e.stopPropagation();
    await addPhotos([...e.dataTransfer.files].filter((f) => f.type.startsWith('image/')));
  }));
  body.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a) return hideCard();
    e.preventDefault();
    if (e.metaKey || e.ctrlKey) window.open(a.href, '_blank', 'noopener'); else showCard(a);
  });
  blank();

  return [
    h('div', { className: 'tools', role: 'toolbar', 'aria-label': 'Formato' },
      tool('bold', 'Negrita', () => exec('bold'), 'bold'),
      tool('mark', 'Marcar con color', () => swatches('mark')),
      tool('color', 'Color de letra', () => swatches('text')),
      h('span', { className: 'sep' }),
      tool('photo', 'Añadir foto', () => {
        range = saveRange();
        picker.click();
      }),
      tool('link', 'Insertar enlace o ruta', linkMenu),
      h('span', { className: 'sep' }),
      tool('italic', 'Cursiva', () => exec('italic'), 'italic'),
      tool('under', 'Subrayado', () => exec('underline'), 'underline'),
      tool('head', 'Encabezado', () => exec('formatBlock', inHeading() ? '<p>' : '<h2>'), 'head'),
      tool('list', 'Lista', () => exec('insertUnorderedList'), 'insertUnorderedList'),
      tool('undo', 'Deshacer', () => exec('undo')), picker),
    sw,
    h('div', { className: 'scroll' }, h('div', { className: 'sheet' }, titleEl, body, card)),
  ];
}
document.addEventListener('selectionchange', () => editor?.marks());

async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new store.AppError(`Este navegador no puede leer la foto «${file.name}». Prueba con JPG o PNG.`); }
  if (file.size < 300000 && /^image\/(png|jpeg|webp|gif)$/.test(file.type)) {
    return new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(file); });
  }
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

async function flush() {
  const ed = editor;
  if (!ed) return;
  clearTimeout(ed.timer);
  if (ed.saving) await ed.saving.catch(() => {});
  if (!ed.dirty) return;
  ed.dirty = false;
  const html = ed.body.classList.contains('blank') ? '' : ed.body.innerHTML;
  ed.saving = store.updateNote(ed.id, { name: ed.titleEl.value.trim(), html, snippet: toText(html).slice(0, 200) });
  try { await ed.saving; } catch (e) {
    ed.dirty = true;
    if (editor === ed && $('#saved')) $('#saved').textContent = 'Sin guardar';
    throw e;
  }
  if (editor === ed && !ed.dirty && $('#saved')) $('#saved').textContent = 'Guardado';
  if (!query) renderList();
}
async function leaveEditor() {
  if (!editor) return;
  await flush();
  const ed = editor;
  editor = null;
  // una nota nueva que se queda en blanco no se conserva
  if (ed.blankStart && !ed.titleEl.value.trim() && ed.body.classList.contains('blank') && store.items.has(ed.id)) await store.purge(ed.id);
}

// ---------- añadir ----------
const addNote = act(async () => {
  clearQuery();
  goItem(await store.create({ type: 'note', parentId: folder, body: '' }));
});
const newFolderIn = async (parentId) => {
  const id = await form({
    title: parentId ? 'Nueva subcarpeta' : 'Nueva carpeta', text: parentId ? `Se crea dentro de «${title(store.view(parentId))}».` : '',
    fields: [{ name: 'n', label: 'Nombre' }], ok: 'Crear', submit: ({ n }) => {
      if (!n.trim()) throw new store.AppError('Escribe un nombre.');
      return store.create({ type: 'folder', parentId, name: n.trim() });
    },
  });
  if (!id) return;
  clearQuery();
  toast('Carpeta creada');
  if (folder === parentId && !current) renderList(); else goFolder(parentId);
};
const addFolder = act(() => newFolderIn(folder));
const addFiles = act(async (files) => {
  const parentId = folder;
  let last;
  for (const f of files) last = await store.create({ type: 'file', parentId, name: f.name, mime: f.type, body: await f.arrayBuffer() });
  clearQuery();
  if (files.length === 1) goItem(last); else renderList();
  if (files.length) toast(files.length === 1 ? 'Archivo añadido' : `${files.length} archivos añadidos`);
});
function pickFiles(accept, cb) {
  const i = h('input', { type: 'file', multiple: !accept, accept: accept || '', hidden: true, onchange: () => { cb([...i.files]); i.remove(); }, oncancel: () => i.remove() });
  document.body.append(i);
  i.click();
}
function clearQuery() { query = ''; $('#q').value = ''; }

// ---------- opciones ----------
function itemMenu(id) {
  const v = store.view(id);
  const folderish = v.type === 'folder';
  const nameLocked = v.locked && !v.isVault;
  return menu(title(v), [
    folderish && !v.locked && ['folder', 'Crear una subcarpeta dentro', () => newFolderIn(id)],
    !nameLocked && ['move', 'Mover a otra carpeta', () => moveTo(v)],
    !v.locked && ['share', folderish ? 'Compartir carpeta con otra app' : 'Compartir con otra app', () => share(id)],
    !v.locked && ['print', folderish ? 'Imprimir carpeta' : 'Imprimir', () => printItem(id)],
    v.type === 'file' && !v.locked && NOTE_FILE.test(v.name) && ['note', 'Convertir en nota', () => toNote(v)],
    !nameLocked && ['edit', 'Cambiar nombre', () => rename(v)],
    !v.vault && ['lock', 'Proteger con contraseña', () => protect(v)],
    v.isVault && !v.locked && ['lock', 'Bloquear ahora', () => lockVaults([id])],
    v.isVault && ['edit', 'Cambiar contraseña', () => changePw(v)],
    v.isVault && !v.locked && ['open', 'Quitar protección', () => unprotect(v)],
    ['trash', 'Mover a la papelera', async () => {
      await flush();
      await store.trash(id);
      toast('Movido a la papelera');
      if (current && store.inTrash(current)) { editor = null; goFolder(store.inTrash(folder ?? '') ? v.parentId : folder); }
      else if (folder && store.inTrash(folder)) goFolder(v.parentId);
      else renderList();
    }, true],
  ]);
}
const trashMenu = (v) => menu(title(v), [
  ['undo', 'Restaurar', async () => { await store.restore(v.id); toast('Restaurado'); renderList(); }],
  ['trash', 'Eliminar para siempre', async () => {
    const n = store.descendants(v.id).length;
    if (await form({ title: `¿Eliminar «${title(v)}» para siempre?`, text: `${n ? `También se elimina lo que contiene (${plural(n)}). ` : ''}No se puede deshacer.`, ok: 'Eliminar', danger: true })) { await store.purge(v.id); renderList(); }
  }, true],
]);

async function rename(v) {
  await flush();
  const ok = await form({ title: 'Cambiar nombre', fields: [{ name: 'n', label: 'Nombre', value: v.name }], ok: 'Guardar', submit: ({ n }) => {
    if (!n.trim()) throw new store.AppError('Escribe un nombre.');
    return store.rename(v.id, n.trim());
  } });
  if (ok) await route();
}
// Enseña todas las carpetas: la que no sirve sale apagada y dice por qué.
async function moveTo(v) {
  await flush();
  const inside = new Set([v.id, ...store.descendants(v.id)]);
  const ownPw = [...inside].some((i) => store.items.get(i).lock);
  const rootOf = (id) => store.ancestors(id)[0]?.id;
  const rows = [];
  for (const r of store.items.values()) {
    if (r.type !== 'folder' || store.inTrash(r.id)) continue;
    const f = store.view(r.id);
    if (f.locked && !f.isVault) continue; // dentro de una cerrada: ni el nombre se puede leer
    const path = store.ancestors(r.id).slice(0, -1).map((a) => title(store.view(a.id))).join(' › ');
    const no = r.id === v.id ? 'Es la que estás moviendo' : inside.has(r.id) ? 'Está dentro de lo que mueves'
      : r.id === v.parentId ? 'Ya está aquí' : ownPw && f.vault ? 'No se puede: lo que mueves ya lleva su propia contraseña' : '';
    rows.push({ id: r.id, f, name: title(f), path, no, near: rootOf(r.id) === rootOf(v.id) });
  }
  // primero las carpetas de fuera, que suelen ser el destino
  rows.sort((a, b) => !!a.no - !!b.no || a.near - b.near || !!a.path - !!b.path || `${a.path} ${a.name}`.localeCompare(`${b.path} ${b.name}`, 'es'));
  const pick = await dialog((close) => {
    const item = (r) => h('button', { className: 'dest', disabled: !!r.no, onclick: () => close({ to: r.id }) },
      icon('folder'), h('span', { className: 't' }, h('b', { textContent: r.name }),
        h('small', { textContent: [r.no, r.path && `Dentro de ${r.path}`, r.f?.isVault && (r.f.locked ? 'Pide contraseña' : 'Con contraseña')].filter(Boolean).join(' · ') })),
      r.f?.isVault && h('span', { className: 'pad' + (r.f.locked ? '' : ' off') }, icon(r.f.locked ? 'lock' : 'open')));
    return [
      h('h2', { textContent: `Mover «${title(v)}»` }),
      h('p', { textContent: 'Pulsa la carpeta donde quieres ponerlo. Aquí solo salen carpetas, no notas.' }),
      h('button', { className: 'btn', onclick: () => close({ make: true }) }, icon('folder'), 'Crear una carpeta nueva'),
      h('div', { className: 'dests' }, rows.map(item), v.parentId && item({ id: null, name: 'Todas (sin carpeta)', path: '', no: '' })),
      h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close(null) })),
    ];
  });
  if (!pick) return;
  let { to } = pick;
  if (pick.make) {
    to = await form({ title: 'Carpeta nueva', fields: [{ name: 'n', label: 'Nombre' }], ok: 'Crear y mover', submit: ({ n }) => {
      if (!n.trim()) throw new store.AppError('Escribe un nombre.');
      return store.create({ type: 'folder', name: n.trim() });
    } });
    if (!to) return;
    renderList();
  }
  const where = to ? title(store.view(to)) : 'Todas';
  if (to && store.isLocked(to)) {
    if (!await form({
      title: `Abrir «${where}»`, text: 'Escribe la contraseña de esa carpeta para poder guardar dentro.',
      fields: [{ name: 'p', label: 'Contraseña', type: 'password' }], ok: 'Abrir y mover',
      submit: async ({ p }) => { await store.unlock(to, p); touch(); await store.move(v.id, to); },
    })) return;
  } else {
    if (v.vault && !v.isVault && !(to && store.vaultOf(to)) && !await form({
      title: '¿Quitarle la protección?', text: `«${where}» no tiene contraseña. Si lo mueves ahí, dejará de estar encriptado.`, ok: 'Mover sin contraseña', danger: true,
    })) return;
    await store.move(v.id, to);
  }
  toast(`Movido a «${where}»`);
  await route();
}

const newPwFields = [
  { name: 'p1', label: 'Contraseña nueva (mínimo 8 caracteres)', type: 'password', autocomplete: 'new-password' },
  { name: 'p2', label: 'Repítela', type: 'password', autocomplete: 'new-password' },
];
const checkPw = ({ p1, p2 }) => {
  if (p1.length < 8) throw new store.AppError('Usa al menos 8 caracteres.');
  if (p1 !== p2) throw new store.AppError('Las dos contraseñas no coinciden.');
};
async function protect(v) {
  await flush();
  const ok = await form({
    title: `Proteger «${title(v)}»`,
    text: `${v.type === 'folder' ? 'Se encriptará todo lo que contiene, incluidos los nombres.' : 'Se encriptará el contenido.'} El nombre «${title(v)}» seguirá a la vista.`,
    fields: [...newPwFields, { name: 'c', label: 'Entiendo que si la olvido nadie podrá recuperar el contenido', type: 'checkbox' }],
    ok: 'Proteger',
    submit: async (f) => {
      checkPw(f);
      // sin título, la primera línea dejaría de verse: se queda como nombre
      if (!v.name) await store.rename(v.id, title(v));
      await store.protect(v.id, f.p1);
    },
  });
  if (ok) { touch(); toast('Protegido. Se bloquea solo a los 5 minutos sin usarlo.'); await route(); }
}
async function changePw(v) {
  const ok = await form({ title: 'Cambiar contraseña', fields: [{ name: 'old', label: 'Contraseña actual', type: 'password' }, ...newPwFields], ok: 'Cambiar',
    submit: (f) => { checkPw(f); return store.changePassword(v.id, f.old, f.p1); } });
  if (ok) toast('Contraseña cambiada');
}
async function unprotect(v) {
  await flush();
  if (await form({ title: `¿Quitar la protección de «${title(v)}»?`, text: 'El contenido se guardará sin encriptar y se abrirá sin contraseña.', ok: 'Quitar protección', danger: true, submit: () => store.unprotect(v.id) })) { toast('Protección quitada'); await route(); }
}
async function toNote(v) {
  const problems = [];
  const data = await store.read(v.id);
  for await (const n of convert([{ path: v.name.replace(/\//g, '-'), bytes: async () => data }], toImg, problems)) {
    goItem(await store.create({ parentId: v.parentId, type: 'note', name: n.name, body: n.body, snippet: n.snippet }));
  }
  if (problems.length) throw new store.AppError('No se ha podido convertir este archivo.');
}

// ---------- importar ----------
async function toImg(bytes, name, mime) {
  try { return h('img', { src: await shrink(new File([bytes], name, { type: mime })), alt: name }).outerHTML; } catch { return ''; }
}
const importMenu = () => dialog((close) => [
  h('h2', { textContent: 'Importar notas' }),
  h('p', { textContent: `Se guardan en ${folder ? `«${title(store.view(folder))}»${store.vaultOf(folder) ? ', protegida con contraseña' : ', que no tiene contraseña'}` : 'una carpeta nueva sin contraseña'}. ${folder && store.vaultOf(folder) ? '' : 'Si llevan claves, entra antes en una carpeta protegida. '}Los originales no se tocan.` }),
  h('dl', { className: 'how' }, [
    ['Google Drive', 'Elige los archivos desde Drive en la ventana que se abre. Un documento de Google hay que descargarlo antes como Word (.docx).'],
    ['Google Keep', 'En takeout.google.com descarga solo Keep y elige aquí el ZIP.'],
    ['Evernote', 'Exporta la libreta en formato ENEX.'],
    ['Notion, Obsidian, Joplin', 'Exporta en Markdown. Si son varias notas, en un ZIP.'],
    ['Notas de Apple, Samsung Notes', 'Exporta la nota en Markdown, Word, texto o PDF, según te deje la app.'],
  ].flatMap(([a, b]) => [h('dt', { textContent: a }), h('dd', { textContent: b })])),
  h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close() }),
    h('button', { className: 'btn primary', textContent: 'Elegir archivos', onclick: () => { pickFiles('', importFiles); close(); } })),
]);
const importFiles = act(async (files) => {
  if (!files.length) return;
  const into = folder;
  if (into && store.isLocked(into)) throw new store.AppError('La carpeta está bloqueada. Ábrela primero.');
  toast('Importando…');
  const entries = await expand(files), problems = [];
  if (entries.length === 1 && /\.json$/i.test(entries[0].path) && (await new Blob([await entries[0].bytes()]).slice(0, 40).text()).includes('"notas-app"')) {
    throw new store.AppError('Eso es una copia de seguridad de Notas. Usa «Restaurar una copia».');
  }
  const single = files.length === 1 && entries.length === 1 && !/\.enex$/i.test(entries[0].path);
  let root = into, last, count = 0;
  const dirs = new Map();
  const folderFor = async (path) => {
    if (!root && !single) root = await store.create({ type: 'folder', name: `Importado ${new Date().toLocaleDateString('es')}` });
    if (!path) return root;
    if (!dirs.has(path)) {
      const cut = path.lastIndexOf('/');
      const parentId = await folderFor(cut < 0 ? '' : path.slice(0, cut));
      dirs.set(path, await store.create({ type: 'folder', parentId, name: path.slice(cut + 1) }));
    }
    return dirs.get(path);
  };
  for await (const { dir, ...n } of convert(entries, toImg, problems)) {
    last = await store.create({ ...n, parentId: await folderFor(dir) });
    touch();
    if (++count % 10 === 0) toast(`Importando… ${count}`);
  }
  if (!count && !problems.length) throw new store.AppError('No he encontrado notas en esos archivos.');
  clearQuery();
  if (single && last) goItem(last); else { goFolder(root); renderList(); }
  if (problems.length) {
    toast('');
    await menu(`Importado: ${plural(count)}. No se ha podido con ${problems.length}`, problems.slice(0, 30).map((p) => ['file', p || 'Sin nombre', () => {}]));
  } else toast(`Importado: ${plural(count)}`);
});

// ---------- bloqueo ----------
let lastTouch = Date.now();
const touch = () => { lastTouch = Date.now(); };
async function lockVaults(ids) {
  if (editor && ids.includes(store.vaultOf(editor.id))) { await flush(); editor = null; }
  for (const id of ids) await store.lock(id);
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  await route();
}
const checkIdle = act(async () => {
  if (store.openVaults().length && Date.now() - lastTouch > AUTOLOCK) await lockVaults(store.openVaults());
});

// ---------- compartir ----------
const noteFile = (v, html, kind) => kind === 'txt'
  ? { name: safeName(title(v)) + '.txt', data: `${title(v)}\n\n${toText(html, { links: true })}\n`, type: 'text/plain' }
  : { name: safeName(title(v)) + '.html', data: toDocument(title(v), html), type: 'text/html' };

const pdfFile = async (name, sections) => new File([await makePdf(name, sections)], safeName(name) + '.pdf', { type: 'application/pdf' });
const isText = (v) => /^text\/(plain|markdown|csv)/.test(v.mime) || /\.(txt|md|csv|log)$/i.test(v.name);

// Lo que cabe en un PDF (notas, fotos y textos) o null si no se puede convertir.
async function pdfSection(v, where) {
  const body = await store.read(v.id);
  if (v.type === 'note') return { title: title(v), where, html: body };
  if (v.mime.startsWith('image/')) { const img = await toImg(body, v.name, v.mime); return img && { title: v.name, where, html: img }; }
  if (isText(v) && body.byteLength < 2e6) return { title: v.name, where, html: textToHtml(new TextDecoder().decode(body)) };
  return null;
}
const original = async (v) => new File([await store.read(v.id)], safeName(v.name), { type: v.mime });

async function share(id) {
  await flush();
  const v = store.view(id);
  const warn = v.vault ? 'Ojo: la copia que envíes saldrá sin encriptar.' : '';
  if (v.type === 'folder') {
    return menu('¿Cómo la compartes?', [
      ['file', 'PDF', () => shareFolderPdf(id, warn)],
      ['folder', 'ZIP, con los archivos originales', async () => {
        const { blob, skipped } = await folderZip(id);
        return deliver([new File([blob], safeName(title(v)) + '.zip', { type: 'application/zip' })], [warn, skippedText(skipped)]);
      }],
    ]);
  }
  if (v.type === 'file') {
    const file = await original(v);
    if (!v.mime.startsWith('image/') && !isText(v)) return deliver([file], [warn]);
    return menu('¿En qué formato?', [
      ['file', 'PDF', async () => {
        const s = await pdfSection(v);
        if (!s) throw new store.AppError('Este navegador no puede leer esa foto para pasarla a PDF. Comparte el original.');
        return deliver([await pdfFile(v.name.replace(/\.[^.]+$/, ''), [s])], [warn]);
      }],
      ['photo', 'Archivo original', () => deliver([file], [warn])],
    ]);
  }
  const body = await store.read(id);
  const make = (k) => { const f = noteFile(v, body, k); return new File([f.data], f.name, { type: f.type }); };
  return menu('¿En qué formato?', [
    ['file', 'PDF', async () => deliver([await pdfFile(title(v), [{ title: title(v), html: body }])], [warn])],
    ['note', 'Página web (HTML)', () => deliver([make('html')], [warn])],
    ['list', 'Solo texto (TXT)', () => deliver([make('txt')], [warn])],
  ]);
}
const skippedText = (n) => n && `No se incluye lo que está bloqueado (${plural(n)}).`;

// Recorre una carpeta: lo que va en páginas, lo que no se puede convertir y lo bloqueado.
async function collect(id, word = false) {
  const sections = [], extra = [];
  let skipped = 0;
  const walk = async (fid, where) => {
    for (const v of sorted(store.children(fid))) {
      if (v.locked) { skipped++; continue; }
      if (v.type === 'folder') { await walk(v.id, [where, title(v)].filter(Boolean).join(' › ')); continue; }
      const s = await pdfSection(v, where) || (word && await wordSection(v, where));
      if (s) sections.push(s); else extra.push(v);
    }
  };
  await walk(id, '');
  return { sections, extra, skipped };
}
async function wordSection(v, where) {
  if (!/\.docx$/i.test(v.name)) return null;
  try { return { title: v.name.replace(/\.docx$/i, ''), where, html: await docxToHtml(await store.read(v.id), toImg) }; } catch { return null; }
}

// Un PDF con notas, fotos y textos. Lo que no se puede convertir va al lado, tal cual.
async function shareFolderPdf(id, warn) {
  toast('Preparando el PDF…');
  const { sections, extra: rest, skipped } = await collect(id);
  const extra = [];
  for (const v of rest) extra.push(await original(v));
  if (!sections.length && !extra.length) throw new store.AppError(skipped ? 'Todo lo que contiene está bloqueado.' : 'La carpeta está vacía.');
  const name = title(store.view(id));
  const files = [...(sections.length ? [await pdfFile(name, sections)] : []), ...extra];
  return deliver(files, [warn, skippedText(skipped)]);
}

// El menú de compartir exige una pulsación reciente, por eso hay un paso con botones.
function deliver(files, notes = []) {
  const ok = files.filter((f) => navigator.canShare?.({ files: [f] }));
  const send = ok.length > 1 && !navigator.canShare({ files: ok }) ? ok.slice(0, 1) : ok;
  const rest = files.filter((f) => !send.includes(f));
  const text = [
    files.length > 1 ? files.map((f) => `${f.name} (${fmtSize(f.size)})`).join('\n') : fmtSize(files[0].size),
    ...notes,
    rest.length && (send.length
      ? `«Compartir» no puede enviar: ${rest.map((f) => f.name).join(', ')}. Pulsa «Guardar» y adjúntalo tú.`
      : 'Este navegador no permite enviarlo directamente. Guárdalo y adjúntalo desde la otra app.'),
  ].filter(Boolean).join('\n');
  return dialog((close) => [
    h('h2', { textContent: files.length > 1 ? `${files.length} archivos` : files[0].name }), h('p', { textContent: text }),
    h('div', { className: 'acts' },
      h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close() }),
      h('button', { className: 'btn' + (send.length ? '' : ' primary'), onclick: () => { files.forEach(download); close(); } }, icon('down'), 'Guardar'),
      send.length > 0 && h('button', { className: 'btn primary', onclick: () => navigator.share({ files: send }).then(() => { if (!rest.length) close(); }, (e) => { if (e.name !== 'AbortError') toast('No se ha podido compartir. Prueba con «Guardar».'); }) }, icon('share'), 'Compartir')),
  ]);
}
function download(file) {
  const a = h('a', { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function folderZip(root) {
  const entries = [];
  let skipped = 0;
  const walk = async (id, prefix) => {
    entries.push({ path: prefix, data: null, date: Date.now() });
    const used = new Set();
    const unique = (n) => {
      const [, stem, ext] = n.match(/^(.*?)(\.[^.]{1,8})?$/s);
      let out = n;
      for (let i = 2; used.has(out.toLowerCase()); i++) out = `${stem} (${i})${ext || ''}`;
      used.add(out.toLowerCase());
      return out;
    };
    for (const v of store.children(id)) {
      if (v.locked) { skipped++; continue; }
      if (v.type === 'folder') { await walk(v.id, prefix + unique(safeName(title(v))) + '/'); continue; }
      const body = await store.read(v.id);
      const f = v.type === 'note' ? noteFile(v, body) : { name: safeName(v.name), data: body };
      entries.push({ path: prefix + unique(f.name), data: typeof f.data === 'string' ? new TextEncoder().encode(f.data) : new Uint8Array(f.data), date: v.updated });
    }
  };
  await walk(root, safeName(title(store.view(root))) + '/');
  return { blob: zip(entries), skipped };
}

// ---------- imprimir ----------
const isPdf = (v) => v.mime === 'application/pdf' || /\.pdf$/i.test(v.name);

async function printItem(id) {
  await flush();
  const v = store.view(id);
  if (v.type === 'folder') {
    toast('Preparando…');
    const { sections, extra, skipped } = await collect(id, true);
    if (!sections.length) throw new store.AppError(extra.length ? 'Aquí solo hay archivos que se imprimen de uno en uno: ábrelos y pulsa Imprimir.' : skipped ? 'Todo lo que contiene está bloqueado.' : 'La carpeta está vacía.');
    const notes = [extra.length && `Estos no entran, imprímelos aparte: ${extra.map((x) => x.name).join(', ')}.`, skippedText(skipped)].filter(Boolean);
    if (notes.length && !await form({ title: `Imprimir «${title(v)}»`, text: notes.join('\n'), ok: 'Imprimir' })) return;
    return printSections(title(v), sections);
  }
  if (isPdf(v)) return printPdf(v);
  const s = await pdfSection(v) || await wordSection(v);
  if (!s) throw new store.AppError('Este tipo de archivo no se puede imprimir desde aquí. Compártelo y ábrelo con su app.');
  return printSections(title(v), [s]);
}

function clearPrint() {
  $('#print').replaceChildren();
  document.body.classList.remove('printing');
  document.title = 'Notas David';
}
// Se imprime una versión limpia, siempre en claro y sin los botones de la app.
async function printSections(name, sections) {
  clearPrint();
  const box = $('#print');
  for (const s of sections) {
    const el = h('section', {}, s.where && h('p', { className: 'where', textContent: s.where }), h('h1', { textContent: s.title }), h('div'));
    el.lastChild.innerHTML = clean(s.html);
    box.append(el);
  }
  await Promise.all([...box.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
  document.body.classList.add('printing');
  document.title = safeName(name); // nombre propuesto si se guarda como PDF
  let started = false;
  addEventListener('beforeprint', () => { started = true; }, { once: true });
  try { window.print(); } catch { /* se ofrece el PDF */ }
  setTimeout(act(async () => {
    if (started) return;
    clearPrint();
    await deliver([await pdfFile(name, sections)], ['Este dispositivo no ha abierto la impresión. Guarda o comparte este PDF e imprímelo desde ahí.']);
  }), 1500);
}
async function printPdf(v) {
  const file = await original(v);
  const other = () => deliver([file], ['Este navegador no imprime PDF directamente. Compártelo o guárdalo, ábrelo y pulsa Imprimir.']);
  if (!navigator.pdfViewerEnabled || matchMedia('(pointer: coarse)').matches) return other();
  const url = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
  urls.push(url);
  document.querySelectorAll('.pdfprint').forEach((x) => x.remove());
  const frame = h('iframe', { className: 'pdfprint', title: 'Impresión', src: url, onload: () => setTimeout(() => {
    try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { other(); }
  }, 300) });
  document.body.append(frame);
}

// ---------- Claude ----------
// La nota va por el portapapeles, nunca en la dirección web: solo sale si la persona la pega.
async function askClaude(id) {
  await flush();
  const v = store.view(id);
  const text = `${title(v)}\n\n${toText(await store.read(id), { links: true })}`;
  await dialog((close) => [
    h('h2', { textContent: 'Preguntar a Claude' }),
    h('p', { textContent: `Se copia el texto de «${title(v)}» y se abre Claude. Pégalo allí y escribe tu pregunta. Las fotos no se copian.${v.vault ? '\nOjo: esta nota está protegida y el texto copiado va sin encriptar.' : ''}` }),
    h('div', { className: 'acts' },
      h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close() }),
      h('a', { className: 'btn primary', href: 'https://claude.ai/new', target: '_blank', rel: 'noopener noreferrer', textContent: 'Copiar y abrir Claude', onclick: () => {
        navigator.clipboard.writeText(text).then(() => toast('Nota copiada'), () => toast('No se ha podido copiar. Copia el texto a mano.'));
        setTimeout(close, 300);
      } })),
  ]);
}

// ---------- menú general ----------
const MODES = { dia: ['sun', 'Modo día'], noche: ['moon', 'Modo noche'], auto: ['auto', 'Automático, como el aparato'] };
const themeMenu = () => menu('Modo día o noche', Object.entries(MODES).map(([k, [ic, label]]) =>
  [ic, label + (theme.get() === k ? ' ✓' : ''), () => theme.set(k)]));

let installer = null; // Chrome avisa cuando la app se puede instalar
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; });
addEventListener('appinstalled', () => { installer = null; toast('Instalada. Ya tienes su icono.'); });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
async function install() {
  if (installer) { const e = installer; installer = null; await e.prompt(); return; }
  const apple = /iPad|iPhone/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const how = apple ? 'Pulsa el botón Compartir del navegador y elige «Añadir a pantalla de inicio».'
    : /Android/.test(navigator.userAgent) ? 'Abre el menú ⋮ de Chrome y elige «Añadir a pantalla de inicio» o «Instalar aplicación».'
      : 'En Chrome: menú ⋮ → «Enviar, guardar y compartir» → «Instalar página como aplicación». Si ya la instalaste, búscala en Launchpad.';
  await dialog((close) => [h('h2', { textContent: 'Tener Notas como app' }), h('p', { textContent: how }),
    h('div', { className: 'acts' }, h('button', { className: 'btn primary', textContent: 'Entendido', onclick: () => close() }))]);
}

const mainMenu = () => menu('Notas', [
  !installed() && ['down', 'Instalar como app, con su icono', install],
  !special && !(folder && store.isLocked(folder)) && ['up', 'Importar notas de otras apps', importMenu],
  ['down', 'Hacer copia de seguridad', async () => {
    await flush();
    const f = new File([await store.exportBackup()], `Copia Notas ${new Date().toLocaleDateString('sv')}.json`, { type: 'application/json' });
    await deliver([f], ['Lo protegido va encriptado. El resto va sin encriptar.']);
  }],
  ['up', 'Restaurar una copia', () => pickFiles('.json,application/json', act(async ([f]) => {
    if (!f) return;
    const { id, count } = await store.importBackup(f, `Copia restaurada ${new Date().toLocaleDateString('es')}`);
    toast(`Restaurado: ${plural(count)}, en una carpeta nueva`);
    goFolder(id);
  }))],
  [MODES[theme.get()][0], 'Modo día o noche', themeMenu],
  ['trash', 'Papelera', () => go('#/trash')],
]);

// ---------- arranque ----------
$('#more').append(icon('dots'));
$('#claude').append(icon('chat'), h('span', { textContent: 'Claude' }));
$('#addnote').append(icon('plus'), 'Nota');
$('#addfolder').append(icon('folder'), h('span', { textContent: 'Carpeta' }));
$('#addfile').append(icon('photo'), 'Archivo');
$('#home').onclick = () => { clearQuery(); goFolder(null); };
$('#more').onclick = mainMenu;
$('#lockall').onclick = act(() => lockVaults(store.openVaults()));
$('#addnote').onclick = addNote;
$('#addfolder').onclick = addFolder;
$('#addfile').onclick = () => pickFiles('', addFiles);
let qTimer;
$('#q').oninput = (e) => { query = e.target.value.trim(); clearTimeout(qTimer); qTimer = setTimeout(renderList, 200); };
const list = $('#list');
addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); list.classList.add('drop'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) list.classList.remove('drop'); });
addEventListener('drop', (e) => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
  list.classList.remove('drop');
  if (e.target.closest?.('#body')) return; // en la nota, la foto va dentro del texto
  if (e.dataTransfer.files.length && !special && !(folder && store.isLocked(folder))) addFiles([...e.dataTransfer.files]);
}, true);
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, touch, true);
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p' && current && !store.isLocked(current)) { e.preventDefault(); act(printItem)(current); }
});
addEventListener('hashchange', route);
addEventListener('beforeunload', (e) => { if (editor?.dirty) { flush().catch(() => {}); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush().catch(fail); else checkIdle(); });
setInterval(checkIdle, 15000);

async function start() {
  await store.open();
  navigator.storage?.persist?.();
  await route();
}
// Una sola ventana a la vez: dos editando lo mismo podrían pisarse.
const waiting = setTimeout(() => {
  $('#detail').replaceChildren(h('div', { className: 'empty' }, h('h2', { textContent: 'Notas ya está abierta en otra ventana' }), h('p', { textContent: 'Cierra la otra y esta seguirá sola.' })));
  document.body.classList.add('open');
}, 700);
navigator.locks.request('notas-app', async () => {
  clearTimeout(waiting);
  await start().catch(fail);
  return new Promise(() => {});
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
