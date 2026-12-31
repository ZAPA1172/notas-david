// Calendario: enseña las citas de Google Calendar, solo para leer.
// El ID de cliente, el permiso (dura una hora) y qué calendarios se ven se guardan solo en
// este aparato. También las últimas citas vistas de los meses cercanos, para verlas sin conexión.
const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
const API = 'https://www.googleapis.com/calendar/v3/';
const GSI = 'https://accounts.google.com/gsi/client';
const FRESH = 5 * 60000;

let ui;                 // piezas de app.js
let root, side, main;   // zonas de la pantalla
let month = firstOf(new Date());  // mes grande
let mini = month;                 // mes pequeño
let picked = null;                // día elegido en el mes pequeño
let calendars = null;             // null: aún no se han pedido
let cache = new Map();            // `${calendario}|${mes}` -> { at, events }
let failed = new Set();
let problem = '';
let loading = 0, run = 0, printing = false, active = false, sideOpen = false;

const get = (k, or = null) => { try { return JSON.parse(localStorage.getItem('cal-' + k)) ?? or; } catch { return or; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem('cal-' + k); else localStorage.setItem('cal-' + k, JSON.stringify(v)); } catch { /* sin sitio: solo mientras esté abierta */ } };

// ---------- fechas ----------
// Un día es un número entero, para que los cambios de hora no muevan nada.
function firstOf(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const dayNo = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
const dateOf = (n) => { const u = new Date(n * 864e5); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()); };
const monday = (n) => n - (n + 3) % 7; // el día 0 (1-1-1970) fue jueves
const keyOf = (d) => `${d.getFullYear()}-${d.getMonth()}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const monthName = (d) => cap(d.toLocaleDateString('es', { month: 'long', year: 'numeric' }));
const longDay = (n) => cap(dateOf(n).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
const hour = (t) => new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
function range(m) { // semanas enteras que cubren el mes
  const from = monday(dayNo(m)), to = monday(dayNo(addMonths(m, 1)) - 1) + 7;
  return { from, to };
}

// ---------- Google ----------
// Un solo permiso para todo: el calendario (solo leer) y, si está activada, la copia de las notas en Drive.
let extra = { scope: '', on: () => false, done: () => {} };
export const alsoAsk = (x) => { extra = x; };
export const token = (scope = SCOPE) => { const t = get('permiso'); return t && t.hasta > Date.now() && String(t.alcance ?? SCOPE).split(' ').includes(scope) ? t.valor : null; };
export const badToken = (t) => { if (get('permiso')?.valor === t) set('permiso', null); };
let gsi = null;
function loadGsi() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return gsi ??= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = GSI; s.async = true;
    s.onload = ok;
    s.onerror = () => { gsi = null; s.remove(); no(new Error('gsi')); };
    document.head.append(s);
  });
}
const origin = () => location.origin;

// La ventana de Google solo se abre si responde a una pulsación. En la página del calendario la
// librería se carga antes; en la inicial, solo al pulsar «conectar», para no tenerla junto a las notas.
export function connect(what) {
  const drive = what === 'drive', need = drive ? extra.scope : SCOPE;
  const id = get('cliente');
  if (!id) return setup();
  if (!window.google?.accounts?.oauth2) {
    ui.toast('Abriendo Google…');
    loadGsi().then(() => { if (window.google?.accounts?.oauth2) connect(what); }, () => ui.toast('No se ha podido abrir Google. Comprueba tu conexión a internet.'));
    return;
  }
  const client = window.google.accounts.oauth2.initTokenClient({
    client_id: id,
    scope: [(!drive || get('usado')) && SCOPE, extra.on() && extra.scope].filter(Boolean).join(' '),
    include_granted_scopes: false,
    callback: (r) => {
      if (get('cliente') !== id) return;
      if (r.error) return ui.toast(r.error === 'access_denied' ? 'No has dado permiso, así que no se ha conectado.' : 'Google no ha dejado conectar. Revisa el ID de cliente.');
      const given = String(r.scope || '').split(' ');
      if (!given.includes(need)) ui.toast(drive ? 'Falta el permiso para guardar en Drive. Vuelve a conectar y marca esa casilla.' : 'Falta el permiso para ver el calendario. Vuelve a conectar y marca esa casilla.');
      if (!given.includes(SCOPE) && !given.includes(extra.scope)) return;
      set('permiso', { valor: r.access_token, hasta: Date.now() + (Number(r.expires_in) - 60) * 1000, alcance: given.join(' ') });
      set('conectado', true);
      problem = '';
      if (given.includes(SCOPE)) { set('usado', true); refresh(); }
      if (extra.on() && given.includes(extra.scope)) extra.done();
    },
    error_callback: (e) => ui.toast(e.type === 'popup_failed_to_open'
      ? 'El navegador no ha abierto la ventana de Google. Pulsa conectar otra vez; si sigue igual, permite las ventanas emergentes.'
      : 'Se ha cerrado la ventana de Google sin terminar de conectar.'),
  });
  client.requestAccessToken({ prompt: get('usado') || get('conectado') ? '' : 'select_account' });
}

class ApiError extends Error { constructor(status, reason) { super(reason); this.status = status; this.reason = reason; } }
async function call(path, params) {
  const t = token();
  if (!t) throw new ApiError(401, '');
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  const r = await fetch(url, { headers: { Authorization: `Bearer ${t}` }, cache: 'no-store', referrerPolicy: 'no-referrer' });
  if (r.ok) return r.json();
  const e = await r.json().catch(() => ({}));
  if (r.status === 401) badToken(t);
  throw new ApiError(r.status, e.error?.errors?.[0]?.reason || '');
}
async function all(path, params) {
  const out = [];
  let pageToken = '';
  do {
    const r = await call(path, { ...params, pageToken });
    out.push(...(r.items || []));
    pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out;
}

// ---------- citas guardadas, para verlas sin conexión ----------
let savedAt = 0, stale = false; // stale: lo que hay es de otro día y falta ponerlo al día
const nearKeys = () => [-1, 0, 1, 2, 3].map((n) => keyOf(addMonths(new Date(), n)));
function keep() {
  const near = nearKeys(), months = [...cache].filter(([k]) => near.includes(k.slice(k.lastIndexOf('|') + 1)));
  const data = (small) => JSON.stringify({ at: Date.now(), calendars, months: months.map(([k, m]) => [k, m.events.map(({ cal, text, ...e }) => ({ ...e, cal: cal.id, text: small ? '' : text }))]) });
  for (const small of [false, true]) try { localStorage.setItem('cal-citas', data(small)); savedAt = Date.now(); return; } catch { /* no cabe: sin las descripciones */ }
}
function recall() {
  const d = get('citas');
  if (!get('usado') || !Array.isArray(d?.calendars) || !Array.isArray(d.months)) return;
  const byId = new Map(d.calendars.map((c) => [c.id, c]));
  calendars = d.calendars; savedAt = d.at; stale = true;
  cache = new Map(d.months.map(([k, list]) => [k, { at: 0, events: list.filter((e) => byId.has(e.cal)).map((e) => ({ ...e, cal: byId.get(e.cal) })) }]));
}
const savedText = () => savedAt && calendars ? ` Estas son las citas que guardé el ${new Date(savedAt).toLocaleDateString('es', { day: 'numeric', month: 'long' })} a las ${hour(savedAt)}.` : '';

const shown = (c) => get('ver', {})[c.id] ?? c.on;
const visible = () => (calendars || []).filter(shown);

function readEvent(e, c) {
  if (e.status === 'cancelled' || e.eventType === 'workingLocation' || !e.start || !e.end) return null;
  const allDay = !!e.start.date;
  let from, to, start = 0, end = 0;
  if (allDay) {
    from = Date.parse(e.start.date) / 864e5;
    to = Math.max(from, Date.parse(e.end.date) / 864e5 - 1);
  } else {
    start = Date.parse(e.start.dateTime); end = Date.parse(e.end.dateTime);
    from = dayNo(new Date(start));
    to = end > start ? dayNo(new Date(end - 1)) : from; // si acaba a las 00:00, no ocupa el día siguiente
  }
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return {
    id: `${c.id}|${e.id}`, cal: c, allDay, from, to, start, end,
    name: e.summary || (c.busy ? 'Ocupado' : 'Sin título'),
    place: e.location || '', text: e.description || '', link: e.htmlLink || '',
    no: (e.attendees || []).some((a) => a.self && a.responseStatus === 'declined'),
  };
}

function explain(e) {
  if (e instanceof ApiError) {
    if (e.status === 401) return '';
    if (e.reason === 'accessNotConfigured') return 'Falta activar «Google Calendar API» en tu proyecto de Google. Si acabas de hacerlo, espera unos minutos.';
    if (/limit/i.test(e.reason) || e.status === 429) return 'Google pide esperar un poco. Prueba dentro de un minuto.';
    return 'Google no ha respondido bien. Prueba otra vez en un momento.';
  }
  return 'No hay conexión con Google. Comprueba internet y pulsa actualizar.';
}

async function load(force = false) {
  if (!token()) return render();
  const mine = ++run, months = active ? [month] : homeMonths();
  loading++;
  render();
  try {
    if (!calendars || force || stale) {
      const list = await all('users/me/calendarList', { maxResults: '250', fields: 'nextPageToken,items(id,summary,summaryOverride,backgroundColor,selected,primary,accessRole)' });
      if (mine !== run) return;
      calendars = list.map((c) => ({
        id: c.id, name: c.summaryOverride || c.summary || 'Sin nombre', on: !!(c.selected || c.primary), first: !!c.primary,
        busy: c.accessRole === 'freeBusyReader', color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor) ? c.backgroundColor : '#1a73e8',
      })).sort((a, b) => b.first - a.first || a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
      render();
    }
    problem = '';
    const errors = [];
    failed = new Set();
    await Promise.all(months.flatMap((m) => visible().map(async (c) => {
      const { from, to } = range(m), key = `${c.id}|${keyOf(m)}`, had = cache.get(key);
      if (!force && had && Date.now() - had.at < FRESH) return;
      try {
        const items = await all(`calendars/${encodeURIComponent(c.id)}/events`, {
          timeMin: dateOf(from).toISOString(), timeMax: dateOf(to).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '2500',
          fields: 'nextPageToken,items(id,status,eventType,summary,location,description,htmlLink,start,end,attendees(self,responseStatus))',
        });
        if (mine !== run) return;
        cache.set(key, { at: Date.now(), events: items.map((e) => readEvent(e, c)).filter(Boolean) });
      } catch (e) { if (mine === run) { failed.add(c.id); errors.push(e); } }
    })));
    if (mine === run) { if (errors.length) problem = explain(errors[0]); else { stale = false; keep(); } }
  } catch (e) {
    if (mine === run) problem = explain(e);
  } finally {
    loading--;
    render();
  }
}
const refresh = () => load(true);

function forget() { // borra de este aparato todo lo que vino de Google
  run++;
  savedAt = 0; stale = false; set('citas', null);
  calendars = null; cache = new Map(); failed = new Set(); problem = '';
  set('permiso', null); set('ver', null); set('usado', null); set('conectado', null);
}

// ---------- ventanas ----------
function setup() {
  const { h, icon } = ui;
  loadGsi().catch(() => {});
  return ui.dialog((close) => {
    const input = h('input', { type: 'text', value: get('cliente', ''), autocomplete: 'off', spellcheck: false, placeholder: '…apps.googleusercontent.com' });
    const err = h('p', { className: 'err', role: 'alert' });
    const copy = h('button', { type: 'button', className: 'btn small', textContent: 'Copiar', onclick: () => navigator.clipboard.writeText(origin()).then(() => ui.toast('Dirección copiada'), () => ui.toast('No se ha podido copiar. Cópiala a mano.')) });
    return [h('form', { onsubmit: (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (/^GOCSPX/i.test(v)) { input.value = ''; err.textContent = 'Eso es el «client secret» y aquí no hace falta. Pega el ID de cliente.'; return; }
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(v)) { err.textContent = 'No parece un ID de cliente. Termina en .apps.googleusercontent.com'; return; }
      if (v !== get('cliente')) forget();
      set('cliente', v);
      if (get('cliente') !== v) { err.textContent = 'Este navegador no deja guardar datos, así que no se puede conectar.'; return; }
      close(true);
      render();
    } },
    h('h2', { textContent: 'Conectar con Google' }),
    h('p', { textContent: 'Pega el ID de cliente que te da Google. Se guarda solo en este aparato. Es el mismo para el calendario, que la app solo puede leer, y para las notas.' }),
    h('label', {}, 'ID de cliente', input), err,
    h('p', { textContent: 'En Google, en «Orígenes autorizados de JavaScript», tiene que estar esta dirección:' }),
    h('div', { className: 'calorigin' }, h('code', { textContent: origin() }), copy),
    h('div', { className: 'acts' }, h('button', { type: 'button', className: 'btn', textContent: 'Cancelar', onclick: () => close(null) }), h('button', { className: 'btn primary', textContent: 'Guardar' })))];
  });
}

const options = () => ui.menu('Calendario', [
  token() ? ['undo', 'Actualizar las citas', refresh] : ['link', 'Conectar Google Calendar', connect],
  ['print', 'Imprimir el mes', print],
  ['edit', get('cliente') ? 'Cambiar el ID de cliente' : 'Poner el ID de cliente', setup],
  (get('usado') || token()) && ['lock', 'Desconectar Google Calendar', () => {
    const t = token(), keep = extra.on() && get('permiso'); // las notas siguen conectadas
    forget();
    if (keep) set('permiso', { ...keep, alcance: extra.scope });
    else if (t && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(t, () => {});
    render();
    ui.toast('Desconectado. Tus citas ya no están en la app.');
  }, true],
]);

const when = (e) => {
  if (e.allDay) return e.from === e.to ? `${longDay(e.from)} · Todo el día` : `Del ${longDay(e.from).toLowerCase()} al ${longDay(e.to).toLowerCase()}`;
  if (e.from === e.to) return `${longDay(e.from)} · ${hour(e.start)}${e.end > e.start ? ` a ${hour(e.end)}` : ''}`;
  return `${longDay(e.from)}, ${hour(e.start)}, hasta ${longDay(dayNo(new Date(e.end))).toLowerCase()}, ${hour(e.end)}`;
};
const plain = (s) => new DOMParser().parseFromString(s.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n'), 'text/html').body.textContent.trim();

const showEvent = (e) => ui.dialog((close) => {
  const { h } = ui;
  return [
    h('h2', { textContent: e.name }),
    h('p', { textContent: when(e) }),
    h('p', { className: 'calof' }, dot(e.cal), e.cal.name),
    e.no && h('p', { textContent: 'Dijiste que no asistirías.' }),
    e.place && h('p', { textContent: `Lugar: ${e.place}` }),
    e.text && h('p', { className: 'caltext', textContent: plain(e.text) }),
    h('div', { className: 'acts' },
      /^https:\/\/(www|calendar)\.google\.com\//.test(e.link) && h('a', { className: 'btn', href: e.link, target: '_blank', rel: 'noopener noreferrer', textContent: 'Abrir en Google' }),
      h('button', { className: 'btn primary', textContent: 'Cerrar', onclick: () => close() })),
  ].filter(Boolean);
});

function showDay(n) {
  const { h } = ui, list = eventsNow().filter((e) => e.from <= n && e.to >= n).sort(byTime);
  return ui.dialog((close) => [
    h('h2', { textContent: longDay(n) }),
    list.length ? h('div', { className: 'menu' }, list.map((e) => h('button', { className: e.no ? 'calno' : '', onclick: () => close(e) }, dot(e.cal),
      h('span', { className: 't' }, h('b', { textContent: e.name }), h('small', { textContent: hours(e, n) })))))
      : h('p', { textContent: token() ? 'No hay citas este día.' : calendars ? 'No tengo citas guardadas de este día.' : 'Conecta Google Calendar para ver tus citas.' }),
    h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Cerrar', onclick: () => close(null) })),
  ]).then((e) => e && showEvent(e));
}
const hours = (e, n) => {
  if (e.allDay) return 'Todo el día';
  const a = e.from === n ? hour(e.start) : '', b = e.to === n && e.end > e.start ? hour(e.end) : '';
  return a && b ? `${a} a ${b}` : a ? (e.to > n ? `Desde las ${a}` : a) : b ? `Hasta las ${b}` : 'Todo el día';
};

// ---------- dibujo ----------
const byTime = (a, b) => b.allDay - a.allDay || a.start - b.start || a.name.localeCompare(b.name, 'es');
const byLane = (a, b) => (b.to > b.from) - (a.to > a.from) || b.allDay - a.allDay || a.from - b.from || b.to - a.to || a.start - b.start || a.name.localeCompare(b.name, 'es');
const eventsIn = (months) => [...new Map(months.flatMap((m) => visible().flatMap((c) => cache.get(`${c.id}|${keyOf(m)}`)?.events || [])).map((e) => [e.id, e])).values()];
const eventsNow = () => eventsIn([month]);
// letra negra o blanca según el color, para que siempre se lea
const inkOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b > .179 ? '#111418' : '#ffffff';
};
const tint = (el, c) => { el.style.setProperty('--c', c.color); el.style.setProperty('--on', inkOn(c.color)); return el; };
const dot = (c) => tint(ui.h('span', { className: 'caldot' }), c);

function goMonth(d) { month = firstOf(d); mini = month; run++; load(); }

// Rejilla del mes pequeño; la usan la página del calendario y la página inicial.
function miniMonth(m, chosen, { move, pick, dots }) {
  const { h, icon } = ui, { from } = range(m), today = dayNo(new Date());
  const arrow = (n, label) => h('button', { className: 'icon' + (n > 0 ? ' next' : ''), 'aria-label': label, title: label, onclick: () => move(n) }, icon('back'));
  return h('section', { className: 'mini', 'aria-label': 'Mes pequeño' },
    h('div', { className: 'minihead' }, h('b', { textContent: monthName(m), 'aria-live': 'polite' }), arrow(-1, 'Mes anterior'), arrow(1, 'Mes siguiente')),
    h('div', { className: 'minidays' },
      ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => h('span', { 'aria-hidden': 'true', textContent: d })),
      Array.from({ length: 42 }, (_, i) => {
        const n = from + i, d = dateOf(n), list = dots ? dots(n) : [];
        const colors = [...new Map(list.map((e) => [e.cal.id, e.cal])).values()].slice(0, 3);
        return h('button', { className: [d.getMonth() !== m.getMonth() && 'out', n === today && 'today', n === chosen && 'picked'].filter(Boolean).join(' '),
          'aria-label': longDay(n) + (list.length ? `, ${list.length === 1 ? '1 cita' : `${list.length} citas`}` : ''), 'aria-current': n === today ? 'date' : null, onclick: () => pick(n) },
        String(d.getDate()), colors.length > 0 && h('i', { className: 'minidots' }, colors.map(dot)));
      })));
}
const drawMini = () => miniMonth(mini, picked, {
  move: (n) => { mini = addMonths(mini, n); drawSide(); side.querySelector(n > 0 ? '.next' : '.icon').focus(); },
  pick: (n) => { picked = n; sideOpen = false; goMonth(dateOf(n)); },
});

// ---------- página inicial ----------
// Fijo a la vista: mes pequeño y los días con sus citas. En el móvil y el iPad se recoge en una
// tira con la próxima cita: en el móvil, solo al abrir una nota; en el iPad, cuando la persona quiere.
let home = null, homeMonth = firstOf(new Date()), homeDay = null;
const DAYS = 14;
let folded = false;
const phone = matchMedia('(max-width:760px),(max-width:1000px) and (max-height:560px)');
const pad = matchMedia('(min-width:761px) and (max-width:1000px) and (min-height:561px),(min-width:1001px) and (any-pointer:coarse)');
const isFolded = () => phone.matches ? folded : pad.matches && get('recogido') === true;
const toggle = () => { if (phone.matches) folded = !folded; else set('recogido', isFolded() ? null : true); drawHome(); };
const homeOn = () => !active && !!home;
const thisMonth = () => keyOf(homeMonth) === keyOf(new Date());
// desde hoy hacen falta dos semanas, que pueden caer en el mes siguiente
const homeMonths = () => thisMonth() ? [homeMonth, addMonths(homeMonth, 1)] : [homeMonth];

function drawHome() {
  const { h, icon } = ui, today = dayNo(new Date());
  const events = eventsIn(homeMonths()).sort(byTime), on = (n) => events.filter((e) => e.from <= n && e.to >= n);
  const from = homeDay ?? (thisMonth() ? today : dayNo(homeMonth));
  const to = homeDay ?? (thisMonth() ? today + DAYS - 1 : dayNo(addMonths(homeMonth, 1)) - 1);
  const days = [];
  for (let n = from; n <= to; n++) { const list = on(n); if (list.length || homeDay !== null) days.push([n, list]); }
  const name = (n) => (n === today ? 'Hoy, ' : n === today + 1 ? 'Mañana, ' : '') + dateOf(n).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
  const label = home.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null, keep = home.scrollTop;
  const focusBack = () => label && !document.querySelector('dialog[open]') && [...home.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === label)?.focus({ preventScroll: true });
  const nowNo = Date.now(), next = eventsIn([firstOf(new Date()), addMonths(firstOf(new Date()), 1)]).sort((a, b) => Math.max(a.from, today) - Math.max(b.from, today) || byTime(a, b)).find((e) => !e.no && e.to >= today && !(e.end && e.end < nowNo));
  const strip = h('button', { className: 'calstrip', 'aria-label': 'Calendario, abrir o cerrar', 'aria-expanded': String(!isFolded()), onclick: toggle }, icon('cal'),
    h('b', { textContent: new Date().toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' }) }),
    h('span', { textContent: next ? `${next.from > today ? dateOf(next.from).toLocaleDateString('es', { weekday: 'short', day: 'numeric' }) + ': ' : ''}${next.name}` : token() || calendars ? (loading ? '' : 'Sin citas próximas') : 'Calendario' }), icon('back'));
  home.classList.toggle('tab', phone.matches || pad.matches);
  home.classList.toggle('folded', isFolded());
  home.parentElement?.classList.toggle('low', pad.matches && isFolded());
  home.replaceChildren(...[strip,
    h('div', { className: 'homehead' }, h('h2', { textContent: 'Calendario' }),
      (homeDay !== null || !thisMonth()) && h('button', { className: 'btn small', textContent: 'Hoy', onclick: () => { homeDay = null; homeMonth = firstOf(new Date()); load(); } }),
      h('button', { className: 'btn small', textContent: 'Ver grande', onclick: () => { month = mini = homeMonth; picked = homeDay; ui.open(); } })),
    miniMonth(homeMonth, homeDay, {
      dots: on,
      move: (n) => { homeMonth = addMonths(homeMonth, n); homeDay = null; load(); },
      pick: (n) => { homeDay = homeDay === n ? null : n; homeMonth = firstOf(dateOf(n)); load(); },
    }),
    drawNotice(),
    (token() || calendars) && h('div', { className: 'agenda' },
      days.map(([n, list]) => h('section', {}, h('h3', { textContent: cap(name(n)) }),
        list.length ? list.map((e) => h('button', { className: e.no ? 'calno' : '', onclick: () => showEvent(e) }, dot(e.cal),
          h('span', { className: 't' }, h('b', { textContent: e.name }), h('small', { textContent: hours(e, n) }))))
          : h('p', { textContent: loading ? 'Buscando tus citas…' : 'No hay citas este día.' }))),
      !days.length && h('p', { textContent: loading ? 'Buscando tus citas…' : problem ? '' : thisMonth() ? 'No tienes citas en las próximas dos semanas.' : 'No hay citas este mes.' })),
  ].filter(Boolean));
  home.scrollTop = keep;
  focusBack();
}
export function mount() {
  home = ui.h('aside', { id: 'calhome', 'aria-label': 'Calendario' });
  document.querySelector('#app').append(home);
  document.querySelector('#app').classList.add('withcal');
  drawHome();
  if (homeOn()) load();
}
// En el móvil, abierto en el inicio y plegado dentro de una nota o carpeta.
export function fold(on) {
  on ||= innerHeight < 600;
  if (folded === on) return;
  folded = on;
  if (home) drawHome();
}

function drawSide() {
  const { h } = ui, keep = side.scrollTop;
  side.replaceChildren(drawMini(), h('section', { className: 'mine' },
    h('h2', { textContent: 'Mis calendarios' }),
    calendars ? calendars.map((c) => {
      const box = h('input', { type: 'checkbox', checked: shown(c), onchange: () => { set('ver', { ...get('ver', {}), [c.id]: box.checked }); load(); } });
      return tint(h('label', {}, box, h('span', { textContent: c.name }), failed.has(c.id) && shown(c) && h('small', { textContent: 'No se ha podido leer' })), c);
    }) : h('p', { textContent: token() ? (problem || 'Buscando tus calendarios…') : 'Aparecerán aquí al conectar Google Calendar.' }),
    calendars && !calendars.length && h('p', { textContent: 'No hay calendarios en esta cuenta.' })));
  side.scrollTop = keep;
}

function drawHead() {
  const { h, icon } = ui;
  const arrow = (n, label) => h('button', { className: 'icon' + (n > 0 ? ' next' : ''), 'aria-label': label, title: label, onclick: () => goMonth(addMonths(month, n)) }, icon('back'));
  return h('header', { className: 'bar calbar' },
    h('button', { className: 'btn', 'aria-label': 'Volver a las notas', onclick: () => ui.leave() }, icon('back'), h('span', { textContent: 'Notas' })),
    h('button', { className: 'btn', textContent: 'Hoy', onclick: () => { picked = null; goMonth(new Date()); } }),
    h('span', { className: 'calnav' }, arrow(-1, 'Mes anterior'), arrow(1, 'Mes siguiente')),
    h('h1', { textContent: monthName(month), 'aria-live': 'polite' }),
    h('span', { className: 'grow' }),
    loading > 0 && h('span', { className: 'calwait', role: 'status', textContent: 'Actualizando…' }),
    h('button', { className: 'icon sidebtn', 'aria-label': 'Mes pequeño y mis calendarios', 'aria-expanded': String(sideOpen), title: 'Mis calendarios', onclick: () => { sideOpen = !sideOpen; render(); } }, icon('list')),
    h('button', { className: 'icon calprint', 'aria-label': 'Imprimir el mes', title: 'Imprimir el mes', onclick: () => print() }, icon('print')),
    h('button', { className: 'icon', 'aria-label': 'Opciones del calendario', title: 'Opciones', onclick: options }, icon('dots')));
}

function drawNotice() {
  const { h, icon } = ui;
  if (!token()) return h('div', { className: 'calnotice', role: 'status' },
    h('span', { textContent: get('usado') ? (navigator.onLine ? 'La conexión con Google ha caducado (dura una hora). Vuelve a conectar para ver tus citas al día.' : 'No hay internet.') + savedText() : 'Conecta tu Google Calendar para ver aquí tus citas. Solo para leer.' }),
    h('button', { className: 'btn primary', onclick: connect }, icon('link'), get('usado') ? 'Volver a conectar' : 'Conectar Google Calendar'));
  if (problem) return h('div', { className: 'calnotice', role: 'alert' }, h('span', { textContent: problem + savedText() }), h('button', { className: 'btn', textContent: 'Actualizar', onclick: refresh }));
  return null;
}

// Cada semana reparte sus citas en filas; las que duran varios días son una barra seguida.
function drawWeek(from, events, max) {
  const { h } = ui, today = dayNo(new Date()), busy = [], segs = [];
  for (const e of events.filter((x) => x.from < from + 7 && x.to >= from).sort(byLane)) {
    const a = Math.max(e.from, from) - from, b = Math.min(e.to, from + 6) - from;
    let lane = 0;
    while (busy[lane]?.slice(a, b + 1).some(Boolean)) lane++;
    busy[lane] ??= Array(7).fill(false);
    busy[lane].fill(true, a, b + 1);
    segs.push({ e, a, b, lane });
  }
  const over = (d) => segs.some((s) => s.lane >= max && s.a <= d && s.b >= d);
  const fits = (s) => { if (s.lane !== max - 1) return s.lane < max; for (let d = s.a; d <= s.b; d++) if (over(d)) return false; return true; };
  const hidden = segs.filter((s) => !fits(s));
  const cells = [], items = [];
  for (let d = 0; d < 7; d++) {
    const n = from + d, date = dateOf(n), count = segs.filter((s) => s.a <= d && s.b >= d).length;
    const cell = h('button', { className: ['calday', date.getMonth() !== month.getMonth() && 'out', n === today && 'today', n === picked && 'picked'].filter(Boolean).join(' '),
      'aria-label': `${longDay(n)}, ${count === 1 ? '1 cita' : `${count} citas`}`, 'aria-current': n === today ? 'date' : null, onclick: () => showDay(n) },
    h('span', { textContent: date.getDate() }));
    cell.style.gridArea = `1 / ${d + 1} / -1 / auto`;
    cells.push(cell);
    const more = hidden.filter((s) => s.a <= d && s.b >= d).length;
    if (more) {
      const el = h('button', { className: 'calmore', 'aria-label': `${more} más el ${longDay(n).toLowerCase()}`, onclick: () => showDay(n) }, h('span', { textContent: `+${more}` }), h('i', { textContent: ' más' }));
      el.style.gridArea = `${max + 1} / ${d + 1}`;
      items.push(el);
    }
  }
  for (const { e, a, b, lane } of segs.filter(fits)) {
    const solid = e.allDay || e.to > e.from;
    const el = tint(h('button', { className: ['calev', solid && 'solid', e.no && 'calno', e.from < from && 'cutl', e.to > from + 6 && 'cutr'].filter(Boolean).join(' '),
      title: `${e.name}\n${when(e)}\n${e.cal.name}`, 'aria-label': `${e.name}, ${when(e)}, ${e.cal.name}`, onclick: () => showEvent(e) },
    !e.allDay && e.from >= from && h('time', { textContent: hour(e.start) }), h('span', { textContent: e.name })), e.cal);
    el.style.gridArea = `${lane + 2} / ${a + 1} / auto / ${b + 2}`;
    items.push(el);
  }
  const el = h('div', { className: 'calweek' }, cells, items);
  el.style.setProperty('--lanes', Number.isFinite(max) ? max : Math.max(busy.length, 2));
  return el;
}

let grid = null, lastMax = 0;
const HEAD = 34, LANE = 22; // alto del número del día y de cada cita, igual que en styles.css
function drawGrid() {
  if (!grid) return;
  const { from, to } = range(month), weeks = (to - from) / 7;
  const fit = Math.max(2, Math.floor((grid.clientHeight / weeks - HEAD - 2) / LANE));
  lastMax = fit;
  const events = eventsNow();
  grid.replaceChildren(...Array.from({ length: weeks }, (_, i) => drawWeek(from + i * 7, events, printing ? Infinity : fit)));
  grid.style.setProperty('--weeks', weeks);
}
const sizes = new ResizeObserver(() => {
  if (!grid || printing) return;
  const { from, to } = range(month);
  if (Math.max(2, Math.floor((grid.clientHeight / ((to - from) / 7) - HEAD - 2) / LANE)) !== lastMax) drawGrid();
});

function render() {
  if (!active) { if (homeOn()) drawHome(); return; }
  const { h } = ui;
  // al volver a dibujar, el teclado se queda en el mismo botón
  const label = root.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  const zone = side.contains(document.activeElement) ? side : main;
  root.classList.toggle('sideopen', sideOpen);
  drawSide();
  sizes.disconnect();
  grid = h('div', { className: 'calgrid' });
  main.replaceChildren(...[drawHead(), drawNotice(),
    h('div', { className: 'calnames', 'aria-hidden': 'true' }, ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => h('span', { textContent: d }))), grid].filter(Boolean));
  drawGrid();
  sizes.observe(grid);
  if (label && !document.querySelector('dialog[open]')) [...zone.querySelectorAll('button[aria-label]')].find((b) => b.getAttribute('aria-label') === label)?.focus({ preventScroll: true });
}

// ---------- imprimir ----------
// En papel salen todas las citas, sin «+2 más».
function print() {
  let started = false;
  const seen = () => { started = true; };
  addEventListener('beforeprint', seen, { once: true });
  try { window.print(); } catch { /* se ofrece el PDF */ }
  setTimeout(() => {
    removeEventListener('beforeprint', seen);
    if (started) return;
    const days = [], events = eventsNow();
    for (let n = dayNo(month); n < dayNo(addMonths(month, 1)); n++) {
      const list = events.filter((e) => e.from <= n && e.to >= n).sort(byTime);
      if (list.length) days.push({ day: longDay(n), lines: list.map((e) => `${hours(e, n)} · ${e.name}`) });
    }
    ui.pdf(`Calendario ${monthName(month)}`, days);
  }, 1500);
}
addEventListener('beforeprint', () => { if (active) { printing = true; drawGrid(); document.title = `Calendario ${monthName(month)}`; } });
addEventListener('afterprint', () => { if (printing) { printing = false; document.title = ui.appName(); drawGrid(); } });

// ---------- entrada y salida ----------
export function init(pieces) {
  ui = pieces;
  root = document.querySelector('#cal');
  side = ui.h('aside', { id: 'calside' });
  main = ui.h('main', { id: 'calmain' });
  root.append(side, main);
  recall();
  addEventListener('online', () => { if (active || homeOn()) load(); });
  addEventListener('offline', render);
  let had = !!token();
  setInterval(() => { // avisa cuando se acaba la hora
    if (had && !token()) render();
    had = !!token();
  }, 20000);
  const wake = () => { if ((active || homeOn()) && !document.hidden && !document.querySelector('dialog[open]')) load(); };
  document.addEventListener('visibilitychange', wake);
  for (const q of [phone, pad]) q.addEventListener('change', () => { if (home) drawHome(); });
  matchMedia('(max-height:600px) and (orientation:landscape)').addEventListener('change', (e) => { if (e.matches) fold(true); });
}
export function show() {
  active = true;
  root.hidden = false;
  document.body.classList.add('cal');
  if (get('cliente') && !token()) loadGsi().catch(() => {});
  load();
}
export function hide() {
  const was = active;
  active = false; sideOpen = false;
  root.hidden = true;
  document.body.classList.remove('cal');
  if (was && home) load();
}
