import { canTurn, turn, fromDataUrl, toDataUrl } from './photo.js';
import * as store from './store.js';
import * as calendar from './calendar.js';
import { excerpt, find, marked, paint, parse, rangesIn, score } from './find.js';
import { clean, esc, isInk, toText, textToHtml, toDocument, TEXT_COLORS, MARK_COLORS } from './html.js';
import { zip, safeName } from './zip.js';
import { makePdf } from './pdf.js';
import { anchor, isMaps, kindOf, labelOf, linkify, pasteLinks, routeUrl, toUrl } from './links.js';
import * as sync from './sync.js';
import { canCapture, canTranslate, capture, cut, detect, LANGS, translate } from './utils.js';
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
  color: '<path d="M6 16L12 3l6 13M8.5 11h7"/><path d="M5 21h14" stroke="#c62828" stroke-width="3"/>',
  mark: '<path d="M9 14l7-10 4 3-7 10-4 1z"/><path d="M4 21h16" stroke="#ffd400" stroke-width="4"/>',
  head: '<path d="M6 4v16M18 4v16M6 12h12"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.200"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-6-6l-1.500 1.500M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 6 6l1.500-1.500"/>',
  pin: '<path d="M12 21c-4-5-7-8-7-12a7 7 0 0 1 14 0c0 4-3 7-7 12z"/><circle cx="12" cy="9" r="2.500"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  moon: '<path d="M20 14A8.5 8.5 0 0 1 10 4a8.5 8.5 0 1 0 10 10z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/>',
  chat: '<path d="M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5"/>',
  clip: '<path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7L9.300 17a1.6 1.6 0 0 1-2.3-2.3L14.500 7.500"/>',
  turn: '<path d="M20 4v6h-6M20 10a8 8 0 1 0 .5 5"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3"/>',
  grip: '<path d="M5 8h14M5 12h14M5 16h14"/>',
  cal: '<path d="M4 6h16v15H4zM4 10.500h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.500h.01M12 17.500h.01"/>',
  lang: '<path d="M3 6h10M8 3v3M11 6c-1 4-4 7-7 8.500M5.500 9c1 2.500 3.500 4.500 6 5.500M12 21l4.500-11L21 21M13.500 17.500h6"/>',
  shot: '<path d="M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4"/><circle cx="12" cy="12" r="3.200"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
  sync: '<path d="M4 11a8 8 0 0 1 14-4.500L20 9M20 4v5h-5M20 13a8 8 0 0 1-14 4.500L4 15M4 20v-5h5"/>',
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
// Es un cuadro de texto de una línea tapado con puntos, no una casilla normal: los
// navegadores solo guardan y rellenan contraseñas en las casillas (<input>).
const canMask = CSS.supports('-webkit-text-security', 'disc');
function pwField(props) {
  const el = canMask ? h('textarea', { ...props, className: 'pwbox masked', rows: 1, wrap: 'off' }) : h('input', { ...props, type: 'password' });
  for (const [k, v] of [['autocomplete', 'off'], ['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false']]) el.setAttribute(k, v);
  if (canMask) {
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); el.form?.requestSubmit(); } });
    el.addEventListener('input', () => { if (/[\r\n]/.test(el.value)) el.value = el.value.replace(/[\r\n]+/g, ''); });
  }
  return el;
}
function withEye(input) {
  const btn = h('button', { type: 'button', className: 'icon eye' });
  let shown = false;
  const show = (on) => {
    shown = on;
    if (canMask) input.classList.toggle('masked', !on); else input.type = on ? 'text' : 'password';
    const label = on ? 'Ocultar contraseña' : 'Mostrar contraseña';
    btn.replaceChildren(icon(on ? 'eyeoff' : 'eye'));
    btn.title = label; btn.setAttribute('aria-label', label);
  };
  btn.addEventListener('click', () => { show(!shown); input.focus(); });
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
    : f.type === 'password' ? pwField({ name: f.name, required: true })
    : h('input', { name: f.name, type: f.type || 'text', autocomplete: f.autocomplete || 'off', required: f.type === 'checkbox', checked: false, value: f.type === 'checkbox' ? 'on' : f.value || '' }));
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
let inNotes = false; // apartado «Notas»: los títulos de todas, sueltas y en carpetas
let query = '';
let inside = false; // buscar también dentro de otras palabras
const terms = () => parse(query, inside);
let editor = null;
const urls = [];

const go = (hash) => { if (location.hash === hash) return route(); location.hash = hash; };
const goFolder = (id) => go(id ? `#/f/${id}` : '#/');
const goList = () => inNotes ? go('#/n') : goFolder(folder);
const goItem = (id) => go(`#/i/${id}`);
const title = (v) => v.name || v.snippet.split('\n')[0].slice(0, 80) || (v.locked ? 'Protegido' : v.type === 'note' ? 'Nota sin título' : 'Sin nombre');
// Para menús y ventanas: hay notas importadas cuyo título es casi todo el texto.
const short = (v) => { const t = title(v).split('\n')[0].trim(); return t.length > 40 ? t.slice(0, 38).trimEnd() + '…' : t; };

const route = act(async () => {
  await leaveEditor();
  clearPrint();
  const [, kind, id] = location.hash.split('/');
  const wasNotes = inNotes;
  current = null; special = ''; inNotes = false;
  calendar.fold(!!kind);
  if (kind === 'cal') { folder = null; calendar.show(); renderList(); return renderDetail(); }
  calendar.hide();
  if (kind === 'trash') { special = 'trash'; folder = null; }
  else if (kind === 'n') { inNotes = true; folder = null; }
  else if (kind && (!store.items.has(id) || store.inTrash(id))) { folder = null; history.replaceState(null, '', '#/'); }
  else if (kind === 'f') folder = id;
  else if (kind === 'i') {
    current = id; folder = store.items.get(id).parentId;
    inNotes = listed(store.items.get(id)) && (wasNotes || !folder);
    if (inNotes) folder = null;
  }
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

function row(v, hit) { // hit: palabra buscada y texto donde se ha encontrado
  let sub;
  if (v.type === 'folder') sub = 'Carpeta · ' + (v.locked ? 'cerrada con contraseña' : plural(store.children(v.id).length).toLowerCase());
  else if (v.locked) sub = v.type === 'note' ? 'Nota · cerrada con contraseña' : 'Archivo · cerrado con contraseña';
  else sub = `${v.type === 'note' ? 'Nota' : 'Archivo'} · ${fmtDate(v.updated)} · ${v.type === 'file' ? [v.snippet.replace(/\s+/g, ' ').slice(0, 200), fmtSize(v.size)].filter(Boolean).join(' · ') : (v.name ? v.snippet : v.snippet.split('\n').slice(1).join(' ')).trim() || 'Sin más texto'}`;
  if (inNotes && !hit && v.parentId) sub = sub.replace('Nota · ', `Nota · en ${short(store.view(v.parentId))} · `);
  let name = title(v);
  if (hit) {
    // hay títulos que son casi toda la nota: se enseña el trozo donde está la palabra
    if ((find(name, hit.q)[0]?.[0] ?? 0) > 30) name = excerpt(name, hit.q);
    const up = store.items.get(v.parentId);
    sub = [v.type === 'folder' ? 'Carpeta' : v.type === 'note' ? 'Nota' : 'Archivo', up && `en ${short(store.view(up.id))}`, v.locked ? 'cerrado con contraseña' : excerpt(hit.text, hit.q) || hit.text.replace(/\s+/g, ' ').slice(0, 100)].filter(Boolean).join(' · ');
  }
  const el = h('div', { className: 'row' + (v.id === current ? ' on' : '') + (hit ? ' found' : '') },
    order() === 'mano' && !special && !query && !(inNotes && v.parentId) && gripFor(v),
    h('button', { className: 'go', onclick: () => special === 'trash' ? trashMenu(v) : v.type === 'folder' ? goFolder(v.id) : goItem(v.id) },
      icon(iconOf(v)), h('span', { className: 't' }, h('b', {}, hit ? marked(name, hit.q) : name), h('small', {}, hit ? marked(sub, hit.q) : sub)),
      v.isVault && h('span', { className: 'pad' + (v.locked ? '' : ' off'), title: v.locked ? 'Con contraseña, cerrada' : 'Con contraseña, abierta ahora' }, icon(v.locked ? 'lock' : 'open'))),
    h('button', { className: 'icon', 'aria-label': `Opciones de ${short(v)}`, onclick: () => special === 'trash' ? trashMenu(v) : itemMenu(v.id) }, icon('dots')));
  el.dataset.id = v.id;
  return el;
}
const plural = (n) => n === 0 ? 'Vacía' : n === 1 ? '1 elemento' : `${n} elementos`;

// ---------- orden ----------
// 'fecha' (lo último arriba), 'abc' o 'mano' (el que se deja arrastrando).
let orderMode = 'fecha';
try { orderMode = localStorage.getItem('orden') || 'fecha'; } catch { /* sin permiso: por fecha */ }
const order = () => orderMode;
const byName = (a, b) => title(a).localeCompare(title(b), 'es', { numeric: true, sensitivity: 'base' });
const byDefault = (a, b) => (b.type === 'folder') - (a.type === 'folder') ||
  (a.type === 'folder' || orderMode === 'abc' ? byName(a, b) : b.updated - a.updated);
// a mano: lo que aún no tiene sitio, arriba
const sorted = (list) => list.sort((a, b) => orderMode !== 'mano' ? byDefault(a, b)
  : (a.pos !== null) - (b.pos !== null) || (a.pos === null ? byDefault(a, b) : a.pos - b.pos));
// En «Notas» solo se ordenan a mano las sueltas: las de una carpeta siguen el orden de su carpeta.
const shownIds = () => [...$('#list').querySelectorAll('.row[data-id]')].map((r) => r.dataset.id).filter((id) => !inNotes || !store.items.get(id)?.parentId);
// Lo protegido no sale en «Notas»: se queda en su carpeta.
const listed = (r) => r.type === 'note' && !store.inTrash(r.id) && (!r.parentId || !store.vaultOf(r.id));
const allNotes = () => [...store.items.values()].filter(listed).map((r) => store.view(r.id));
const looseNotes = () => allNotes().filter((v) => !v.parentId);
function shownHere() {
  if (special) return sorted(store.trashed());
  if (folder) return sorted(store.children(folder));
  if (!inNotes) return sorted(store.children(null).filter((v) => v.type !== 'note'));
  return orderMode === 'mano' ? [...sorted(looseNotes()), ...allNotes().filter((v) => v.parentId).sort(byDefault)] : sorted(allNotes());
}
const orderMenu = () => menu('Ordenar', [
  ['abc', 'Por orden alfabético'], ['fecha', 'Lo más reciente arriba'], ['mano', 'A mi manera, arrastrando'],
].map(([mode, label]) => ['sort', label + (mode === orderMode ? ' ✓' : ''), async () => {
  // se empieza desde lo que hay en pantalla, si aquí nunca se ordenó a mano
  if (mode === 'mano' && !(inNotes ? looseNotes() : shownHere()).some((v) => v.pos !== null)) await store.reorder(shownIds());
  orderMode = mode;
  try { localStorage.setItem('orden', mode); } catch { /* solo esta vez */ }
  renderList();
  if (mode === 'mano') toast('Arrastra desde las tres rayitas de la izquierda');
}]));
let dragging = false, renderLater = false;
const saveOrder = () => act(store.reorder)(shownIds());
const canSwap = (el) => !!el?.dataset.id && !!el.querySelector('.grip');
function gripFor(v) {
  const grip = h('button', { className: 'icon grip', title: 'Arrastra para cambiarlo de sitio', 'aria-label': `Cambiar de sitio ${short(v)}. Flechas arriba y abajo` }, icon('grip'));
  // Se mueven las filas vecinas, nunca la que se arrastra: así no se suelta del dedo.
  const step = (up) => {
    const row = grip.parentElement, other = up ? row.previousElementSibling : row.nextElementSibling;
    if (!canSwap(other)) return false;
    if (up) row.after(other); else row.before(other);
    return true;
  };
  grip.onkeydown = (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (step(e.key === 'ArrowUp')) { grip.scrollIntoView({ block: 'nearest' }); saveOrder(); }
  };
  grip.onpointerdown = (e) => {
    if (e.button || dragging) return;
    e.preventDefault();
    const row = grip.parentElement, box = $('#list');
    const before = shownIds().join();
    let y = e.clientY, frame;
    dragging = true;
    row.classList.add('drag');
    const place = () => {
      for (;;) {
        const p = row.previousElementSibling, n = row.nextElementSibling;
        const mid = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
        if (canSwap(p) && y < mid(p)) step(true);
        else if (canSwap(n) && y > mid(n)) step(false);
        else break;
      }
    };
    const tick = () => {
      const r = box.getBoundingClientRect();
      const d = y < r.top + 40 ? -9 : y > r.bottom - 40 ? 9 : 0;
      if (d) { box.scrollTop += d; place(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev) => { if (ev.pointerId === e.pointerId) { y = ev.clientY; place(); } };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(frame);
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      row.classList.remove('drag');
      dragging = false;
      const ids = shownIds();
      act(async () => {
        if (ids.join() !== before) await store.reorder(ids);
        if (renderLater) { renderLater = false; renderList(); }
      })();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    frame = requestAnimationFrame(tick);
  };
  return grip;
}

const calendarRow = () => h('div', { className: 'row' }, h('button', { className: 'go', onclick: () => go('#/cal') }, icon('cal'),
  h('span', { className: 't' }, h('b', { textContent: 'Calendario' }), h('small', { textContent: 'Tus citas de Google' }))));
function notesRow() {
  const n = allNotes().length;
  return h('div', { className: 'row notesrow' }, h('button', { className: 'go', onclick: () => go('#/n') }, icon('note'),
    h('span', { className: 't' }, h('b', { textContent: 'Notas' }), h('small', { textContent: n === 0 ? 'Aún no hay notas' : n === 1 ? '1 nota' : `${n} notas` }))),
  h('button', { className: 'btn primary newnote', 'aria-label': 'Nota nueva', onclick: addNote }, icon('plus'), 'Nota'));
}

let searchRun = 0;
function renderList() {
  if (dragging) { renderLater = true; return; }
  searchRun++;
  document.body.classList.toggle('open', !!current);
  $('#lockall').hidden = !store.openVaults().length;
  const list = $('#list'), crumbs = $('#crumbs');
  const crumb = (label, onclick, here) => h('button', { className: 'crumb', textContent: label, onclick, 'aria-current': here ? 'page' : null });
  const path = folder ? store.ancestors(folder) : [];
  crumbs.replaceChildren(...special
    ? [crumb('Inicio', () => goFolder(null)), '›', crumb('Papelera', () => {}, true)]
    : inNotes ? [crumb('Inicio', () => goFolder(null)), '›', crumb('Notas', () => go('#/n'), true)]
    : [crumb('Inicio', () => goFolder(null), !folder), ...path.flatMap((r, i) => ['›', crumb(short(store.view(r.id)), () => goFolder(r.id), i === path.length - 1)])]);
  if (folder || special || inNotes) crumbs.prepend(h('button', { className: 'icon up', title: 'Volver', 'aria-label': 'Volver atrás', onclick: () => goFolder(special || inNotes ? null : store.items.get(folder)?.parentId) }, icon('back')));
  const locked = folder && store.isLocked(folder);
  $('#adds').hidden = !!special || !!locked;
  // en el inicio, «Nota» ocupa el sitio de «Archivo», que está en ⋯
  const home = !folder && !inNotes;
  $('#addnote').classList.toggle('last', home);
  $('#addfolder').hidden = inNotes;
  $('#addfile').hidden = inNotes || home;
  $('#addfolder span').textContent = folder ? 'Subcarpeta' : 'Carpeta';
  if (!special && !locked && !query) crumbs.append(h('button', { className: 'crumb order', title: 'Cambiar el orden', onclick: orderMenu }, icon('sort'), 'Ordenar'));
  if (query) return search();
  if (locked) return list.replaceChildren(current
    ? h('div', { className: 'empty' }, h('h2', { textContent: 'Carpeta bloqueada' }))
    : unlockForm(store.vaultOf(folder), 'l'));
  const found = shownHere();
  list.replaceChildren(...(!folder && !special && !inNotes ? [calendarRow(), notesRow()] : []), ...found.map((v) => row(v)));
  if (!found.length && (folder || special || inNotes)) list.append(special
    ? h('div', { className: 'empty' }, h('h2', { textContent: 'La papelera está vacía' }))
    : h('div', { className: 'empty' }, h('h2', { textContent: folder ? 'Esta carpeta está vacía' : 'Aún no hay notas' }), h('p', { textContent: 'Pulsa «Nota» para escribir, o añade fotos y archivos.' })));
}

// Lo que contiene lo buscado: [{ v, text, points }], lo más parecido primero.
// `ids` limita dónde se mira; `stop` corta si ya no interesa. found.more: cuántos hay solo por dentro de otras palabras.
async function seek(q, ids = [...store.items.keys()], stop = () => false) {
  const found = [], wide = { ...q, inside: true };
  let more = 0;
  for (const id of ids) {
    if (!store.items.has(id) || store.inTrash(id)) continue;
    const v = store.view(id);
    const text = v.type === 'file' ? v.snippet : v.type === 'note' && !v.locked ? toText(await store.read(id).catch(() => '')) : '';
    if (stop()) return null;
    const points = score(v.name, text, q);
    if (points) found.push({ v, text, points }); else if (!q.inside && score(v.name, text, wide)) more++;
  }
  const place = new Map(sorted(found.map((f) => f.v)).map((v, i) => [v.id, i]));
  found.sort((a, b) => b.points - a.points || place.get(a.v.id) - place.get(b.v.id));
  found.more = more;
  return found;
}
const closedVaults = () => [...store.items.values()].filter((r) => r.lock && store.isLocked(r.id) && !store.inTrash(r.id)).map((r) => r.id);

async function search() {
  const run = searchRun, q = terms();
  const found = await seek(q, undefined, () => run !== searchRun);
  if (!found || run !== searchRun) return;
  const closed = closedVaults().length;
  $('#list').replaceChildren(
    ...(closed ? [h('div', { className: 'row' }, h('button', { className: 'go', onclick: act(searchClosed) }, icon('lock'),
      h('span', { className: 't' }, h('b', { textContent: 'Buscar también en lo protegido' }), h('small', { textContent: closed === 1 ? 'Hay 1 sitio cerrado con contraseña' : `Hay ${closed} sitios cerrados con contraseña` }))))] : []),
    ...found.map(({ v, text }) => row(v, { q, text })),
    ...(found.length ? [] : [h('div', { className: 'empty' }, h('h2', { textContent: 'Sin resultados' }), h('p', { textContent: closed ? 'Puede estar en lo protegido: pulsa arriba y escribe la contraseña.' : 'Prueba con otra palabra.' }))]),
    ...(found.more ? [h('button', { className: 'btn wide', textContent: `Ver ${found.more} más donde sale dentro de otra palabra`, onclick: () => { inside = true; hitNow = 0; renderList(); } })] : []));
  showHits(false);
}

// Lo encriptado no se puede mirar sin su contraseña: se pide, se busca dentro
// y lo que no tenga la palabra se vuelve a cerrar en el acto.
async function searchClosed() {
  const said = query, q = terms();
  if (!said) return;
  const opened = await form({
    title: 'Buscar en lo protegido', text: `Escribe la contraseña para buscar «${said}» dentro. Se mirará en todo lo que se abra con ella.`, ok: 'Buscar',
    fields: [{ name: 'pw', type: 'password', label: 'Contraseña' }],
    submit: async ({ pw }) => {
      const ok = [];
      let broken = null;
      toast('Buscando…');
      for (const id of closedVaults()) {
        try { await store.unlock(id, pw); ok.push(id); } catch (e) { if (!(e instanceof store.AppError)) broken = e; }
      }
      if (!ok.length) throw broken || new store.AppError('Esa contraseña no abre nada de lo que está cerrado.');
      return ok;
    },
  });
  if (!opened) return;
  touch();
  const hits = [];
  for (const id of opened) {
    const inside = (await seek(q, [id, ...store.descendants(id)])).filter((f) => f.v.type !== 'folder' || f.v.id !== id);
    if (inside.length) hits.push(...inside); else await store.lock(id);
  }
  if (!hits.length) { renderList(); return toast(`«${said}» no está en lo que abre esa contraseña. Lo he vuelto a cerrar.`); }
  if (hits.length === 1 && hits[0].v.type !== 'folder') return goItem(hits[0].v.id);
  if (current && opened.includes(store.vaultOf(current))) await route(); else renderList();
  toast(`Encontrado en ${hits.length} sitios. Pulsa el que quieras.`);
}

// ---------- palabras marcadas en la nota abierta ----------
let hits = [], hitNow = 0, hitsOff = '';
function clearHits() { hits = []; paint([]); $('#hits')?.remove(); document.querySelectorAll('.hit').forEach((x) => x.classList.remove('hit')); }
function goHit(n, scroll = true) {
  hitNow = (n + hits.length) % hits.length;
  paint(hits, hits[hitNow]);
  $('#hits b').textContent = `${hitNow + 1} de ${hits.length}`;
  const box = $('#detail .scroll');
  if (scroll) box.scrollTop += hits[hitNow].getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
}
function showHits(scroll = true) {
  clearHits();
  if (!query || !current || hitsOff === current + query) return;
  const about = $('#detail .about'), body = editor?.id === current ? editor.body : null;
  if (about) about.classList.toggle('hit', find(about.value, terms()).length > 0);
  if (!body) return;
  editor.titleEl.classList.toggle('hit', find(editor.titleEl.value, terms()).length > 0);
  hits = rangesIn(body, terms());
  if (!hits.length) return;
  const step = (n, label) => h('button', { className: 'icon' + (n > 0 ? ' down' : ' upw'), title: label, 'aria-label': label, onclick: () => goHit(hitNow + n) }, icon('back'));
  $('#detail .scroll').before(h('div', { id: 'hits' }, h('span', { textContent: `«${query}»` }), h('b', { role: 'status' }), h('span', { className: 'grow' }),
    step(-1, 'Anterior'), step(1, 'Siguiente'), h('button', { className: 'btn small', textContent: 'Quitar marcas', onclick: () => { hitsOff = current + query; clearHits(); } })));
  goHit(Math.min(hitNow, hits.length - 1), scroll);
}
let hitTimer; // al escribir en la nota, las marcas se ponen al día
document.addEventListener('input', (e) => { if (hits.length && e.target.closest?.('#body')) { clearTimeout(hitTimer); hitTimer = setTimeout(() => showHits(false), 400); } });

function unlockForm(vault, key) {
  const v = store.view(vault);
  const pw = pwField({ required: true, 'aria-label': 'Contraseña' });
  const err = h('p', { className: 'err', role: 'alert' });
  const btn = h('button', { className: 'btn primary', textContent: 'Abrir' });
  return h('form', { className: 'unlock', onsubmit: async (e) => {
    e.preventDefault();
    btn.disabled = true; btn.textContent = 'Abriendo…'; err.textContent = '';
    try { await store.unlock(vault, pw.value); touch(); await route(); } catch (x) {
      err.textContent = x instanceof store.AppError ? x.message : 'No se ha podido abrir.';
      btn.disabled = false; btn.textContent = 'Abrir'; pw.select();
    }
  } }, icon('lock'), h('h2', { textContent: short(v) }), h('p', { textContent: 'Está encriptado. Escribe su contraseña.' }), withEye(pw), err, btn,
    h('button', { type: 'button', className: 'btn', onclick: () => inNotes ? goList() : goFolder(store.items.get(vault)?.parentId) }, icon('back'), 'Volver'));
}

// ---------- archivos dentro de una nota ----------
// El archivo se guarda en la misma carpeta que la nota, y la nota lleva un enlace a él
// («#/a/» + cid). El cid no cambia al mover, proteger ni restaurar una copia.
const FILE_LINK = '#/a/';
function linkedFile(cid, noteId) {
  const note = store.items.get(noteId), rootOf = (id) => store.ancestors(id)[0]?.id;
  const score = (r) => (store.inTrash(r.id) ? 0 : 4) + (r.parentId === note.parentId ? 2 : 0) + (rootOf(r.id) === rootOf(noteId) ? 1 : 0);
  return [...store.items.values()].filter((r) => r.type === 'file' && r.cid === cid).sort((a, b) => score(b) - score(a))[0] ?? null;
}
// Los archivos de una nota que están a su lado: la acompañan cuando se mueve o se protege.
async function filesOf(noteId) {
  const note = store.items.get(noteId);
  if (note?.type !== 'note' || store.isLocked(noteId)) return [];
  const cids = new Set([...(await store.read(noteId)).matchAll(/href="#\/a\/([\w-]+)"/g)].map((m) => m[1]));
  return [...cids].map((c) => linkedFile(c, noteId)).filter((r) => r && r.parentId === note.parentId && !r.lock && !store.inTrash(r.id)).map((r) => r.id);
}
async function moveAll(id, to) {
  const files = await filesOf(id);
  await store.move(id, to);
  for (const f of files) await store.move(f, to);
}
async function folderFrom(noteId) {
  const files = await filesOf(noteId);
  const id = await store.toFolder(noteId);
  for (const f of files) await store.move(f, id);
  return id;
}
let backTo = null; // la nota desde la que se abrió un archivo

// ---------- detalle ----------
async function renderDetail() {
  const main = $('#detail');
  clearHits(); hitNow = 0;
  urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
  if (!current) {
    return main.replaceChildren(h('div', { className: 'homepage' },
      h('div', { className: 'empty' }, h('h2', { textContent: 'Nada abierto' }), h('p', { textContent: 'Pulsa «Notas» y elige una, o crea una nueva.' }))));
  }
  const id = current, v = store.view(id);
  const bar = h('header', { className: 'bar' },
    h('button', { id: 'back', className: 'icon', 'aria-label': 'Volver', onclick: () => backTo?.file === id && store.items.has(backTo.note) ? goItem(backTo.note) : goList() }, icon('back')),
    v.type === 'file' && h('span', { className: 'dtitle', textContent: short(v) }),
    h('span', { id: 'saved' }), h('span', { className: 'grow' }),
    !v.locked && h('button', { className: 'btn movebtn', title: 'Mover a otra carpeta', 'aria-label': 'Mover a otra carpeta', onclick: act(async () => { await flush(); await moveTo(store.view(id)); }) }, icon('move'), h('span', { textContent: 'Mover' })),
    v.type === 'note' && !v.locked && h('button', { className: 'icon', title: 'Preguntar a Claude', 'aria-label': 'Preguntar a Claude', onclick: act(() => askClaude(id)) }, icon('chat')),
    v.type === 'note' && !v.locked && h('button', { className: 'icon', title: 'Enviar por correo', 'aria-label': 'Enviar por correo', onclick: act(() => mailNote(id)) }, icon('send')),
    !v.locked && h('button', { className: 'icon', title: 'Imprimir', 'aria-label': 'Imprimir', onclick: act(() => printItem(id)) }, icon('print')),
    !v.locked && h('button', { className: 'icon', title: 'Compartir', 'aria-label': 'Compartir', onclick: act(() => share(id)) }, icon('share')),
    h('button', { className: 'icon', 'aria-label': 'Opciones', onclick: () => itemMenu(id) }, icon('dots')));
  if (v.locked) return main.replaceChildren(bar, unlockForm(v.vault, 'd'));
  const body = await store.read(id);
  if (id !== current) return;
  main.replaceChildren(bar, ...(v.type === 'note' ? noteEditor(v, body) : fileViewer(v, body)));
  if (v.type === 'note' && !v.name && !body) $('#body').focus();
  showHits();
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
  const turnBtn = m.startsWith('image/') && canTurn(m) && h('button', { className: 'btn turn', onclick: act(async () => {
    turnBtn.disabled = true;
    try {
      await flush();
      const out = await turnPhoto(new Blob([buf], { type: m }));
      const bytes = await out.arrayBuffer();
      const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[out.type];
      // si cambia el tipo de foto (HEIC a JPG), cambia también el final del nombre
      const kept = out.type === m || m === 'image/jpg';
      await store.updateFile(v.id, bytes, kept ? {} : { mime: out.type, name: v.name.replace(/\.[^.]+$/, '') + '.' + ext });
      if (current !== v.id) return;
      if (!kept) return renderList(), renderDetail();
      buf = bytes; el.src = url(m);
      renderList();
    } finally { turnBtn.disabled = false; }
  }) }, icon('turn'), 'Girar');
  if (turnBtn) el.addEventListener('error', () => turnBtn.remove());
  // Lo que se escribe sobre la foto o el archivo va en su ficha: se mueve, se encripta y se busca con él.
  const text = h('textarea', { className: 'about', rows: 2, value: v.snippet, placeholder: m.startsWith('image/') ? 'Escribe algo sobre esta foto…' : 'Escribe algo sobre este archivo…', 'aria-label': 'Texto sobre este archivo', oninput: () => {
    cap.dirty = true;
    $('#saved').textContent = 'Guardando…';
    clearTimeout(cap.timer);
    cap.timer = setTimeout(() => flush().catch(fail), 500);
  } });
  const cap = caption = { id: v.id, el: text, dirty: false, timer: 0 };
  return [h('div', { className: 'viewer' }, el), h('div', { className: 'under' }, text, turnBtn)];
}
let caption = null;
async function saveCaption() {
  const cap = caption;
  if (!cap) return;
  clearTimeout(cap.timer);
  if (cap.saving) await cap.saving.catch(() => {});
  if (!cap.dirty || !store.items.has(cap.id)) return;
  cap.dirty = false;
  cap.saving = store.updateFile(cap.id, undefined, { snippet: cap.el.value.trim() });
  try { await cap.saving; } catch (e) {
    cap.dirty = true;
    if (caption === cap && $('#saved')) $('#saved').textContent = 'Sin guardar';
    throw e;
  }
  if (caption === cap && !cap.dirty && $('#saved')) $('#saved').textContent = 'Guardado';
  if (!query) renderList();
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
    for (const el of body.querySelectorAll('[style*="color"]')) if (isInk(el.style.color)) dropStyle(el, 'color');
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
    placeCard(a);
  };
  const placeCard = (a) => {
    card.hidden = false;
    const box = card.offsetParent.getBoundingClientRect(), rects = a.getClientRects(), r = rects[rects.length - 1];
    card.style.top = `${r.bottom - box.top + 6}px`;
    card.style.left = `${Math.max(8, Math.min(r.left - box.left, box.width - card.offsetWidth - 8))}px`;
  };

  // ----- archivos -----
  const showFileCard = (a) => {
    const file = () => {
      const r = linkedFile(a.getAttribute('href').slice(FILE_LINK.length), v.id);
      if (!r) throw new store.AppError('Ese archivo ya no está guardado aquí.');
      if (store.inTrash(r.id)) throw new store.AppError('Ese archivo está en la papelera. Restáuralo para poder abrirlo.');
      return r.id;
    };
    card.replaceChildren(
      h('button', { className: 'btn primary', onclick: act(async () => { const id = file(); backTo = { file: id, note: v.id }; hideCard(); goItem(id); }) }, icon('file'), 'Abrir'),
      h('button', { className: 'btn', textContent: 'Compartir', onclick: act(async () => {
        const id = file();
        hideCard();
        if (store.isLocked(id)) throw new store.AppError('Ese archivo está bloqueado. Ábrelo primero con su contraseña.');
        await share(id);
      }) }),
      h('button', { className: 'btn', textContent: 'Quitar', title: 'Lo quita de la nota; el archivo sigue en la carpeta', onclick: () => { hideCard(); a.remove(); changed(); toast('Quitado de la nota. El archivo sigue en su carpeta.'); } }));
    placeCard(a);
  };
  const attach = async (files, at) => {
    for (const f of files) {
      const id = await store.create({ type: 'file', parentId: store.items.get(v.id).parentId, name: f.name, mime: f.type, body: await f.arrayBuffer() });
      if (editor !== ed) return renderList();
      insertLink(at, FILE_LINK + store.items.get(id).cid, f.name);
      at = saveRange();
    }
    renderList();
    if (files.length) toast(files.length === 1 ? 'Archivo añadido a la nota' : `${files.length} archivos añadidos a la nota`);
  };
  // Una nota con su propia contraseña no puede proteger lo que tiene al lado: pasa a una carpeta con esa misma contraseña.
  const roomForFiles = async () => {
    if (!store.view(v.id).isVault) return true;
    await flush();
    const ok = await form({ title: 'Primero, una carpeta', ok: 'Crear la carpeta',
      text: 'Esta nota tiene su propia contraseña. Para que el archivo también quede protegido, la nota pasará a una carpeta con la misma contraseña.',
      submit: () => folderFrom(v.id) });
    if (ok) { await route(); toast('Hecho. Pulsa otra vez el clip para elegir el archivo.'); }
    return false;
  };
  const pickAttach = act(async () => {
    const at = saveRange();
    hideCard();
    if (store.view(v.id).isVault) return void await roomForFiles();
    pickFiles('', act((files) => attach(files, at)));
  });

  // Al tocar una foto aparece el botón para girarla; se queda para poder repetir.
  const showPhotoCard = (img, y) => {
    const btn = h('button', { className: 'btn', onclick: act(async () => {
      btn.disabled = true;
      try {
        const src = await toDataUrl(await turnPhoto(fromDataUrl(img.src)));
        if (editor !== ed || !img.isConnected) return;
        img.src = src;
        changed();
      } finally { btn.disabled = false; }
    }) }, icon('turn'), 'Girar');
    card.replaceChildren(btn);
    card.hidden = false;
    const box = card.offsetParent.getBoundingClientRect(), r = img.getBoundingClientRect();
    card.style.top = `${Math.max(r.top + 8, Math.min(y - card.offsetHeight / 2, r.bottom - card.offsetHeight - 8)) - box.top}px`;
    card.style.left = `${Math.max(8, r.left - box.left + 8)}px`;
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

  // ----- traducir y capturar -----
  const translateMenu = act(async () => {
    const at = saveRange(), picked = at ? getSelection().toString().trim() : '';
    hideCard();
    const text = picked || toText(body.innerHTML).replace(/\[foto\]/g, '').trim();
    if (!text) throw new store.AppError('Escribe algo o marca el texto que quieras traducir.');
    const photo = picked && at.cloneContents().querySelector('img');
    const r = await translateDialog(text, { whole: !picked, swap: !!picked && !photo });
    if (!r || editor !== ed) return;
    body.focus();
    const s = getSelection(), html = r.text.split('\n').map(esc).join('<br>');
    if (r.how === 'swap') { s.removeAllRanges(); s.addRange(at); } else {
      let block = picked ? at.endContainer : body.lastChild;
      while (block && block !== body && block.parentNode !== body) block = block.parentNode;
      s.selectAllChildren(block || body); s.collapseToEnd();
      document.execCommand('insertParagraph');
    }
    document.execCommand('insertHTML', false, html);
    changed();
  });
  const shoot = act(async () => {
    const at = saveRange();
    hideCard();
    const file = await screenshot();
    if (!file || editor !== ed) return;
    range = at;
    await addPhotos([file]);
  });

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
    const all = [...e.dataTransfer.files], isPhoto = (f) => f.type.startsWith('image/');
    const others = all.filter((f) => !isPhoto(f));
    if (others.length && !await roomForFiles()) return;
    await addPhotos(all.filter(isPhoto));
    if (others.length) await attach(others, saveRange());
  }));
  body.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    const img = !a && e.target.closest('img');
    if (img && canTurn(img.src.slice(5).split(';')[0])) return showPhotoCard(img, e.clientY);
    if (!a) return hideCard();
    e.preventDefault();
    if (a.getAttribute('href').startsWith(FILE_LINK)) return showFileCard(a);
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
      tool('clip', 'Añadir archivo', pickAttach),
      tool('link', 'Insertar enlace o ruta', linkMenu),
      tool('lang', 'Traducir lo marcado', translateMenu),
      canCapture() && tool('shot', 'Captura de pantalla', shoot),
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

// ---------- traducir ----------
function translateDialog(text, { whole, swap }) {
  const brief = text.length > 400 ? text.slice(0, 400).trimEnd() + '…' : text;
  const copy = (t, ok) => navigator.clipboard.writeText(t).then(() => toast(ok), () => toast('No se ha podido copiar.'));
  let to = 'es';
  try { to = LANGS[localStorage.getItem('traducir-a')] ? localStorage.getItem('traducir-a') : 'es'; } catch { /* al español */ }
  const pick = (name, extra) => h('select', { name }, [...extra, ...Object.entries(LANGS)].map(([value, label]) => h('option', { value, textContent: label })));
  const target = pick('to', []);
  target.value = to;
  return dialog((close) => {
    const head = [h('h2', { textContent: whole ? 'Traducir la nota' : 'Traducir lo marcado' }), h('div', { className: 'trtext', textContent: brief })];
    if (!canTranslate()) return [...head,
      h('p', { textContent: 'Este navegador no trae traductor. Puedo copiar el texto y abrir Google Traductor para que lo pegues allí. Ojo: lo que pegues lo recibe Google.' }),
      h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close(null) }),
        h('a', { className: 'btn primary', href: 'https://translate.google.com/?sl=auto&tl=es', target: '_blank', rel: 'noopener noreferrer', textContent: 'Copiar y abrir', onclick: () => { copy(text, 'Texto copiado'); setTimeout(() => close(null), 300); } }))];
    const source = pick('from', [['', 'Detectar idioma']]);
    const state = h('p', { className: 'err', role: 'status' });
    const out = h('div', { className: 'trtext trout', hidden: true, tabIndex: 0 });
    const go = h('button', { className: 'btn primary', textContent: 'Traducir' });
    const after = h('div', { className: 'acts', hidden: true });
    const say = (t) => { state.textContent = t; };
    go.onclick = async () => {
      go.disabled = true; out.hidden = after.hidden = true; say('Preparando…');
      try {
        const from = source.value || await detect(text, say);
        if (!from) return say('No reconozco el idioma. Elígelo en «De» y pulsa Traducir.');
        if (from === target.value) return say(`Ya está en ${(LANGS[from] || from).toLowerCase()}. Elige otro idioma en «A».`);
        const done = await translate(text, from, target.value, say);
        if (done === null) return say('Chrome no sabe traducir entre esos dos idiomas.');
        try { localStorage.setItem('traducir-a', target.value); } catch { /* solo esta vez */ }
        say(source.value ? '' : `Del ${(LANGS[from] || from).toLowerCase()}`);
        out.textContent = done; out.hidden = after.hidden = false;
        after.replaceChildren(...[h('button', { className: 'btn', textContent: 'Copiar', onclick: () => copy(done, 'Traducción copiada') }),
          swap && h('button', { className: 'btn', textContent: 'Sustituir', onclick: () => close({ how: 'swap', text: done }) }),
          h('button', { className: 'btn', textContent: whole ? 'Poner al final' : 'Poner debajo', onclick: () => close({ how: 'below', text: done }) })].filter(Boolean));
      } catch (e) {
        if (e.name === 'NotAllowedError') say('El idioma ya está listo. Pulsa Traducir otra vez.');
        else { console.error(e); say('No se ha podido traducir. Comprueba internet (hace falta la primera vez con cada idioma) y prueba otra vez.'); }
      } finally { go.disabled = false; }
    };
    return [...head, h('div', { className: 'trlangs' }, h('label', {}, 'De', source), h('label', {}, 'A', target)), state, out, after,
      h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cerrar', onclick: () => close(null) }), go)];
  });
}

// ---------- captura de pantalla ----------
async function screenshot() {
  let full;
  try { full = await capture(); } catch (e) {
    if (e.name !== 'NotAllowedError') console.error(e);
    throw new store.AppError('No se ha hecho la captura. Si no la has cancelado tú, mira en Ajustes del Sistema → Privacidad y seguridad → Grabación de pantalla que Chrome tenga permiso.');
  }
  const area = await cropDialog(full);
  if (!area) return null;
  const blob = await new Promise((r) => cut(full, area).toBlob(r, 'image/png'));
  const d = new Date(), two = (n) => String(n).padStart(2, '0');
  return new File([blob], `Captura ${d.toLocaleDateString('sv')} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.png`, { type: 'image/png' });
}
// Se arrastra sobre la imagen para quedarse con un trozo; sin arrastrar, entra entera.
function cropDialog(full) {
  const all = { x: 0, y: 0, w: full.width, h: full.height };
  return dialog((close) => {
    let area = null, start = null;
    const box = h('div', { className: 'cropbox' }), frame = h('div', { className: 'cropframe', hidden: true });
    const ok = h('button', { className: 'btn primary', textContent: 'Usar entera', onclick: () => close(area || all) });
    const again = h('button', { className: 'btn', textContent: 'Quitar recorte', hidden: true, onclick: () => set(null) });
    const set = (a) => {
      area = a; frame.hidden = again.hidden = !a; ok.textContent = a ? 'Usar el recorte' : 'Usar entera';
      if (a) Object.assign(frame.style, { left: `${a.x / full.width * 100}%`, top: `${a.y / full.height * 100}%`, width: `${a.w / full.width * 100}%`, height: `${a.h / full.height * 100}%` });
    };
    const spot = (e) => {
      const r = full.getBoundingClientRect(), k = (v, m) => Math.max(0, Math.min(1, v)) * m;
      return { x: k((e.clientX - r.left) / r.width, full.width), y: k((e.clientY - r.top) / r.height, full.height) };
    };
    box.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); box.setPointerCapture(e.pointerId); start = spot(e); set(null); };
    box.onpointermove = (e) => {
      if (!start) return;
      const p = spot(e), a = { x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      set(a.w > 8 && a.h > 8 ? a : null);
    };
    box.onpointerup = box.onpointercancel = () => { start = null; };
    box.append(full, frame);
    queueMicrotask(() => box.closest('dialog')?.classList.add('widebox'));
    return [h('h2', { textContent: 'Captura de pantalla' }), h('p', { textContent: 'Arrastra sobre la imagen para quedarte solo con un trozo, o úsala entera.' }), box,
      h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close(null) }), again, ok)];
  });
}

async function turnPhoto(blob) {
  try { return await turn(blob); } catch { throw new store.AppError('Este navegador no puede girar esta foto.'); }
}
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
  await saveCaption();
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
// ----- sincronización -----
const touches = (id, ids) => store.ancestors(id).some((r) => ids.has(r.id));
// Lo que se está escribiendo o arrastrando manda: si no se puede cambiar ahora, se deja para luego.
function holdFor(ids) {
  if (dragging) return false;
  if (caption?.dirty && touches(caption.id, ids)) return false;
  if (!editor || !touches(editor.id, ids)) return true;
  if (editor.dirty) return false;
  editor.body.contentEditable = 'false'; editor.titleEl.readOnly = true; // un instante, hasta pintar lo nuevo
  return true;
}
async function synced(ids) {
  const here = current ?? folder;
  if (!here || !(ids.has(here) || touches(here, ids))) return renderList();
  const top = $('#detail .scroll')?.scrollTop;
  if (editor && !editor.dirty) { clearTimeout(editor.timer); editor = null; }
  if (caption && !caption.dirty) caption = null;
  await route();
  if (top && $('#detail .scroll')) $('#detail .scroll').scrollTop = top;
}
async function leaveEditor() {
  await saveCaption();
  caption = null;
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
    title: parentId ? 'Nueva subcarpeta' : 'Nueva carpeta', text: parentId ? `Se crea dentro de «${short(store.view(parentId))}».` : '',
    fields: [{ name: 'n', label: 'Nombre' }], ok: 'Crear', submit: ({ n }) => {
      if (!n.trim()) throw new store.AppError('Escribe un nombre.');
      return store.create({ type: 'folder', parentId, name: n.trim() });
    },
  });
  if (!id) return;
  clearQuery();
  toast('Carpeta creada');
  if (folder === parentId && !current && !inNotes) renderList(); else goFolder(parentId);
};
const addFolder = act(() => newFolderIn(folder));
const addFiles = act(async (files) => {
  const parentId = folder;
  let last;
  for (const f of files) last = await store.create({ type: 'file', parentId, name: f.name, mime: f.type, body: await f.arrayBuffer() });
  clearQuery();
  if (files.length === 1) goItem(last); else if (inNotes) goFolder(null); else renderList();
  if (files.length) toast(files.length === 1 ? 'Archivo añadido' : `${files.length} archivos añadidos`);
});
function pickFiles(accept, cb) {
  const i = h('input', { type: 'file', multiple: !accept, accept: accept || '', hidden: true, onchange: () => { cb([...i.files]); i.remove(); }, oncancel: () => i.remove() });
  document.body.append(i);
  i.click();
}
function clearQuery() { query = ''; inside = false; $('#q').value = ''; clearHits(); }

// ---------- opciones ----------
function itemMenu(id) {
  const v = store.view(id);
  const folderish = v.type === 'folder';
  const nameLocked = v.locked && !v.isVault;
  return menu(short(v), [
    v.type === 'note' && !v.locked && ['folder', 'Convertir en carpeta', () => makeFolder(v)],
    orderMode === 'mano' && !special && !query && shownIds().indexOf(id) > 0 && ['sort', 'Poner arriba del todo', async () => { await store.reorder([id, ...shownIds().filter((x) => x !== id)]); renderList(); }],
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
      if (current && store.inTrash(current)) { editor = null; if (inNotes) goList(); else goFolder(store.inTrash(folder ?? '') ? v.parentId : folder); }
      else if (folder && store.inTrash(folder)) goFolder(v.parentId);
      else renderList();
    }, true],
  ]);
}
const trashMenu = (v) => menu(short(v), [
  ['undo', 'Restaurar', async () => { await store.restore(v.id); toast('Restaurado'); renderList(); }],
  ['trash', 'Eliminar para siempre', async () => {
    const n = store.descendants(v.id).length;
    if (await form({ title: `¿Eliminar «${short(v)}» para siempre?`, text: `${n ? `También se elimina lo que contiene (${plural(n)}). ` : ''}No se puede deshacer.`, ok: 'Eliminar', danger: true })) { await store.purge(v.id); renderList(); }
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
async function makeFolder(v, then) {
  await flush();
  const locked = v.locked;
  return form({
    title: `Convertir «${short(v)}» en carpeta`,
    text: `Se crea la carpeta «${short(v)}» y la nota se queda dentro, sin perder nada.${v.isVault ? ' La carpeta tendrá la misma contraseña que la nota.' : ''}`,
    fields: locked ? [{ name: 'p', label: 'Contraseña', type: 'password' }] : [], ok: then ? 'Convertir y mover' : 'Convertir',
    submit: async ({ p }) => {
      if (store.isLocked(v.id)) { await store.unlock(v.id, p); touch(); }
      const id = await folderFrom(v.id);
      if (then) await then(id); else { toast('Ya es una carpeta'); goFolder(id); }
    },
  });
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
    const path = store.ancestors(r.id).slice(0, -1).map((a) => short(store.view(a.id))).join(' › ');
    const no = r.id === v.id ? 'Es la que estás moviendo' : inside.has(r.id) ? 'Está dentro de lo que mueves'
      : r.id === v.parentId ? 'Ya está aquí' : ownPw && f.vault ? 'No se puede: lo que mueves ya lleva su propia contraseña' : '';
    rows.push({ id: r.id, f, name: short(f), path, no, parent: r.parentId, near: rootOf(r.id) === rootOf(v.id) });
  }
  // primero las carpetas de fuera, que suelen ser el destino
  rows.sort((a, b) => !!a.no - !!b.no || a.near - b.near || !!a.path - !!b.path || `${a.path} ${a.name}`.localeCompare(`${b.path} ${b.name}`, 'es'));
  // notas sueltas del panel principal: a menudo se creó una nota queriendo una carpeta
  const loose = store.children(null).filter((n) => n.type === 'note' && n.id !== v.id && !(ownPw && n.isVault)).sort((a, b) => b.updated - a.updated);
  const pick = await dialog((close) => {
    const noteItem = (n) => h('button', { className: 'dest', onclick: () => close({ note: n }) },
      icon('note'), h('span', { className: 't' }, h('b', { textContent: short(n) }), h('small', { textContent: 'Es una nota. Púlsala para hacerla carpeta' })),
      n.isVault && h('span', { className: 'pad' + (n.locked ? '' : ' off') }, icon(n.locked ? 'lock' : 'open')));
    const looseBox = h('div', { hidden: loose.length > 4 }, loose.map(noteItem));
    const item = (r) => {
      const kids = r.id ? rows.filter((k) => k.parent === r.id) : [];
      const note = [r.no, r.out && 'Se queda suelta en el panel principal', !r.no && r.f?.locked && 'Pide contraseña'].filter(Boolean).join(' · ');
      const go = h('button', { className: 'dest', disabled: !!r.no, onclick: () => close({ to: r.id }) },
        icon(r.out ? 'undo' : 'folder'), h('span', { className: 't' }, h('b', { textContent: r.name }), note && h('small', { textContent: note })),
        r.f?.isVault && h('span', { className: 'pad' + (r.f.locked ? '' : ' off') }, icon(r.f.locked ? 'lock' : 'open')));
      if (!kids.length) return go;
      // las de dentro no se ven hasta que se piden
      const inner = h('div', { className: 'kids', hidden: true });
      const label = () => `${inner.hidden ? 'Ver' : 'Ocultar'} ${kids.length === 1 ? 'la de dentro' : `las ${kids.length} de dentro`}`;
      const more = h('button', { className: 'btn small', textContent: label(), 'aria-expanded': 'false', onclick: () => {
        if (!inner.childElementCount) inner.append(...kids.map(item));
        inner.hidden = !inner.hidden;
        more.textContent = label(); more.setAttribute('aria-expanded', String(!inner.hidden));
      } });
      return h('div', {}, h('div', { className: 'destrow' }, go, more), inner);
    };
    return [
      h('h2', { textContent: `Mover «${short(v)}»` }),
      h('p', { textContent: 'Pulsa la carpeta donde quieres ponerlo.' }),
      h('button', { className: 'btn', onclick: () => close({ make: true }) }, icon('folder'), 'Crear una carpeta nueva'),
      h('div', { className: 'dests' }, rows.filter((k) => !k.parent).map(item), v.parentId && item({ id: null, name: 'Sacar de las carpetas', path: '', no: '', out: true }),
        loose.length > 4 && h('button', { className: 'btn small', textContent: `¿No sale? Ver ${loose.length} notas sueltas`, onclick: (e) => { looseBox.hidden = false; e.currentTarget.remove(); } }),
        loose.length && looseBox),
      h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cancelar', onclick: () => close(null) })),
    ];
  });
  if (!pick) return;
  if (pick.note) {
    if (await makeFolder(pick.note, (id) => moveAll(v.id, id))) { toast(`Movido a «${short(pick.note)}»`); await route(); }
    return;
  }
  let { to } = pick;
  if (pick.make) {
    to = await form({ title: 'Carpeta nueva', fields: [{ name: 'n', label: 'Nombre' }], ok: 'Crear y mover', submit: ({ n }) => {
      if (!n.trim()) throw new store.AppError('Escribe un nombre.');
      return store.create({ type: 'folder', name: n.trim() });
    } });
    if (!to) return;
    renderList();
  }
  const where = to ? short(store.view(to)) : 'Panel principal';
  if (to && store.isLocked(to)) {
    if (!await form({
      title: `Abrir «${where}»`, text: 'Escribe la contraseña de esa carpeta para poder guardar dentro.',
      fields: [{ name: 'p', label: 'Contraseña', type: 'password' }], ok: 'Abrir y mover',
      submit: async ({ p }) => { await store.unlock(to, p); touch(); await moveAll(v.id, to); },
    })) return;
  } else {
    if (v.vault && !v.isVault && !(to && store.vaultOf(to)) && !await form({
      title: '¿Quitarle la protección?', text: `«${where}» no tiene contraseña. Si lo mueves ahí, dejará de estar encriptado.`, ok: 'Mover sin contraseña', danger: true,
    })) return;
    await moveAll(v.id, to);
  }
  toast(`Movido a «${where}»`);
  await route();
}

const newPwFields = [
  { name: 'p1', label: 'Contraseña nueva (mínimo 8 caracteres)', type: 'password' },
  { name: 'p2', label: 'Repítela', type: 'password' },
];
const checkPw = ({ p1, p2 }) => {
  if (p1.length < 8) throw new store.AppError('Usa al menos 8 caracteres.');
  if (p1 !== p2) throw new store.AppError('Las dos contraseñas no coinciden.');
};
async function protect(v) {
  await flush();
  const files = await filesOf(v.id);
  let target = files.length ? null : v.id; // con archivos, se protege una carpeta que lo lleva todo
  const ok = await form({
    title: `Proteger «${short(v)}»`,
    text: `${files.length ? `La nota y ${files.length === 1 ? 'su archivo' : `sus ${files.length} archivos`} pasarán juntos a una carpeta con contraseña.` : v.type === 'folder' ? 'Se encriptará todo lo que contiene, incluidos los nombres.' : 'Se encriptará el contenido.'} ${title(v).length > 40 ? `Ojo: el título es muy largo y se seguirá viendo entero (${title(v).length} letras). Si lleva claves, cancela y mueve la nota a una carpeta protegida: ahí se encripta también el título.` : `El nombre «${short(v)}» seguirá a la vista.`}`,
    fields: [...newPwFields, { name: 'c', label: 'Entiendo que si la olvido nadie podrá recuperar el contenido', type: 'checkbox' }],
    ok: 'Proteger',
    submit: async (f) => {
      checkPw(f);
      // sin título, la primera línea dejaría de verse: se queda como nombre
      if (!v.name) await store.rename(v.id, title(v));
      target ??= await folderFrom(v.id);
      await store.protect(target, f.p1);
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
  if (await form({ title: `¿Quitar la protección de «${short(v)}»?`, text: 'El contenido se guardará sin encriptar y se abrirá sin contraseña.', ok: 'Quitar protección', danger: true, submit: () => store.unprotect(v.id) })) { toast('Protección quitada'); await route(); }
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
  h('p', { textContent: `Se guardan en ${folder ? `«${short(store.view(folder))}»${store.vaultOf(folder) ? ', protegida con contraseña' : ', que no tiene contraseña'}` : 'una carpeta nueva sin contraseña'}. ${folder && store.vaultOf(folder) ? '' : 'Si llevan claves, entra antes en una carpeta protegida. '}Los originales no se tocan.` }),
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
  await saveCaption();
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
const about = (v) => v.type === 'file' && v.snippet ? textToHtml(v.snippet) : '';
async function pdfSection(v, where) {
  const body = await store.read(v.id);
  if (v.type === 'note') return { title: title(v), where, html: body };
  if (v.mime.startsWith('image/')) { const img = await toImg(body, v.name, v.mime); return img && { title: v.name, where, html: img + about(v) }; }
  if (isText(v) && body.byteLength < 2e6) return { title: v.name, where, html: about(v) + textToHtml(new TextDecoder().decode(body)) };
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
    if (!v.mime.startsWith('image/') && !isText(v)) return deliver([file], [warn, v.snippet && 'Lo que has escrito sobre el archivo no se envía.']);
    return menu('¿En qué formato?', [
      ['file', 'PDF', async () => {
        const s = await pdfSection(v);
        if (!s) throw new store.AppError('Este navegador no puede leer esa foto para pasarla a PDF. Comparte el original.');
        return deliver([await pdfFile(v.name.replace(/\.[^.]+$/, ''), [s])], [warn]);
      }],
      ['photo', v.snippet ? 'Archivo original, sin lo que has escrito' : 'Archivo original', () => deliver([file], [warn])],
    ]);
  }
  const body = await store.read(id);
  const files = (await filesOf(id)).map((f) => store.view(f));
  const make = (k) => { const f = noteFile(v, body, k); return new File([f.data], f.name, { type: f.type }); };
  return menu('¿En qué formato?', [
    ['file', 'PDF', async () => deliver([await pdfFile(title(v), [{ title: title(v), html: body }])], [warn])],
    files.length && ['clip', files.length === 1 ? 'PDF y su archivo' : `PDF y sus ${files.length} archivos`, async () => deliver([await pdfFile(title(v), [{ title: title(v), html: body }]), ...await Promise.all(files.map(original))], [warn])],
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
      if (s) sections.push(s); else {
        extra.push(v);
        if (about(v)) sections.push({ title: v.name, where, html: about(v) });
      }
    }
  };
  await walk(id, '');
  return { sections, extra, skipped };
}
async function wordSection(v, where) {
  if (!/\.docx$/i.test(v.name)) return null;
  try { return { title: v.name.replace(/\.docx$/i, ''), where, html: about(v) + await docxToHtml(await store.read(v.id), toImg) }; } catch { return null; }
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
      if (about(v)) entries.push({ path: prefix + unique(f.name + '.txt'), data: new TextEncoder().encode(v.snippet), date: v.updated });
    }
  };
  await walk(root, safeName(title(store.view(root))) + '/');
  return { blob: zip(entries), skipped };
}

// ---------- correo ----------
// La app solo prepara el correo: el destinatario y el envío los pone la persona.
const openLink = (href, blank) => h('a', { href, target: blank ? '_blank' : null, rel: 'noopener noreferrer' }).click();
async function mailNote(id) {
  await flush();
  const v = store.view(id), body = await store.read(id), name = title(v);
  const text = toText(body, { links: true }).replace(/\[foto\]/g, '').trim();
  const photos = /<img/i.test(body);
  if (!text && !photos && !v.name) throw new store.AppError('La nota está vacía.');
  const copy = async () => {
    const plain = new Blob([text], { type: 'text/plain' }), rich = new Blob([clean(body)], { type: 'text/html' });
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': plain, 'text/html': rich })]); } catch { await navigator.clipboard.writeText(text); }
  };
  await menu(`Enviar por correo${v.vault ? '. Ojo: saldrá sin encriptar' : ''}`, [
    ['send', photos ? 'Con mi app de correo, solo el texto' : 'Con mi app de correo', async () => {
      const link = `mailto:?subject=${encodeURIComponent(name)}&body=${encodeURIComponent(text.replace(/\n/g, '\r\n'))}`;
      if (link.length < 12000) return openLink(link);
      await copy(); // demasiado larga para pasarla entera al correo
      openLink(`mailto:?subject=${encodeURIComponent(name)}`);
      toast('La nota es larga: la he copiado. Pégala en el correo.');
    }],
    ['chat', 'Con Gmail: copio la nota y la pegas', async () => {
      const done = copy();
      openLink('https://mail.google.com/mail/?view=cm&fs=1', true);
      await done.then(() => toast('Nota copiada. Pégala en el correo.'), () => toast('No se ha podido copiar. Copia el texto a mano.'));
    }],
    ['file', photos ? 'En PDF, con sus fotos' : 'En PDF', async () => deliver([await pdfFile(name, [{ title: name, html: body }])], ['Pulsa «Compartir» y elige tu correo, o «Guardar» y adjúntalo tú.'])],
  ]);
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
    if (notes.length && !await form({ title: `Imprimir «${short(v)}»`, text: notes.join('\n'), ok: 'Imprimir' })) return;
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
  document.title = appName();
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
    h('p', { textContent: `Se copia el texto de «${short(v)}» y se abre Claude. Pégalo allí y escribe tu pregunta. Las fotos y los archivos no se copian.${v.vault ? '\nOjo: esta nota está protegida y el texto copiado va sin encriptar.' : ''}` }),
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

// Como «recargar» en un navegador, que en la app del móvil no existe: guarda lo que se está
// escribiendo, busca la versión nueva y vuelve a empezar. Si no se puede guardar, no reinicia.
const restart = act(async () => {
  await flush();
  toast('Reiniciando…');
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const late = new Promise((r) => setTimeout(r, 8000));
    await Promise.race([reg?.update(), late]);
    const next = reg?.installing || reg?.waiting;
    if (next) await Promise.race([late, new Promise((r) => { const look = () => /activated|redundant/.test(next.state) && r(); next.addEventListener('statechange', look); look(); })]);
  } catch { /* sin internet: se reinicia con la que hay */ }
  await flush();
  location.reload();
});

// Cada persona puede poner su nombre a la app. Se guarda solo en su aparato.
const APP = 'Notas David';
const appName = () => { try { return localStorage.getItem('nombre-app') || APP; } catch { return APP; } };
const showName = () => { $('#home').textContent = $('#home').title = document.title = appName(); };
const renameApp = () => form({
  title: 'Nombre de la app', text: 'Por ejemplo «Notas Ana». Solo cambia en este aparato. Si lo dejas vacío, vuelve el nombre de siempre.',
  fields: [{ name: 'n', label: 'Nombre', value: appName() }], ok: 'Guardar', submit: ({ n }) => {
    const name = n.trim().replace(/\s+/g, ' ').slice(0, 30).trim();
    try { if (name && name !== APP) localStorage.setItem('nombre-app', name); else localStorage.removeItem('nombre-app'); }
    catch { throw new store.AppError('No se ha podido guardar el nombre en este aparato.'); }
    showName();
  },
});

const mainMenu = () => menu('Notas', [
  ['sync', 'Reiniciar la app', restart],
  !installed() && ['down', 'Instalar como app, con su icono', install],
  !special && !(folder && store.isLocked(folder)) && ['up', 'Importar notas de otras apps', importMenu],
  !folder && !special && !inNotes && ['photo', 'Añadir foto o archivo', () => pickFiles('', addFiles)],
  canCapture() && !special && !(folder && store.isLocked(folder)) && ['shot', 'Captura de pantalla', async () => { const f = await screenshot(); if (f) await addFiles([f]); }],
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
  ['cal', 'Calendario', () => go('#/cal')],
  [MODES[theme.get()][0], 'Modo día o noche', themeMenu],
  ['edit', 'Cambiar el nombre de la app', renameApp],
  ['trash', 'Papelera', () => go('#/trash')],
]);

// ---------- arranque ----------
calendar.init({ appName, h, icon, dialog, menu, toast, leave: () => goFolder(null), open: () => go('#/cal'),
  pdf: act(async (name, days) => deliver([await pdfFile(name, [{ title: name, html: days.map((d) => `<h2>${textToHtml(d.day).slice(3, -4)}</h2>${textToHtml(d.lines.join('\n'))}`).join('') || '<p>Sin citas</p>' }])],
    ['Este dispositivo no ha abierto la impresión. Guarda o comparte este PDF e imprímelo desde ahí.'])) });
showName();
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
$('#q').oninput = (e) => { query = e.target.value.trim(); clearTimeout(qTimer); qTimer = setTimeout(() => { hitsOff = ''; hitNow = 0; inside = false; if (!query) clearHits(); renderList(); }, 200); };
$('#q').onkeydown = (e) => { // Intro: busca también en lo protegido
  if (e.key !== 'Enter' || e.isComposing || !query) return;
  e.preventDefault();
  if (closedVaults().length) act(searchClosed)();
};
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
addEventListener('beforeunload', (e) => { if (editor?.dirty || caption?.dirty) { flush().catch(() => {}); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush().catch(fail); else checkIdle(); });
setInterval(checkIdle, 15000);

async function start() {
  await store.open();
  navigator.storage?.persist?.();
  await route();
  calendar.mount();
  calendar.alsoAsk({ scope: sync.SCOPE, on: sync.isOn, done: sync.connected });
  await sync.init({ h, icon, dialog, menu, toast, flush, hold: holdFor, applied: synced, token: () => calendar.token(sync.SCOPE), badToken: calendar.badToken, connect: () => calendar.connect('drive'), restart });
  try { localStorage.removeItem('mensajes-leidos'); } catch { /* nada que quitar */ }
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
