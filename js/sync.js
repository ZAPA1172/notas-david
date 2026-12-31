// Las mismas notas en todos los aparatos, a través de Google Drive.
//
// Se guardan en el espacio reservado de la app (appDataFolder): la app no puede ver el resto
// de Drive. Cada cambio sube una versión nueva, que dice a cuáles sustituye; nada se pisa.
//   v1.<elemento>.<tipo>.<versión>.<anteriores>   ficha y contenido pequeño (JSON)
//   c1.<elemento>.<huella>                        contenido grande
//   b1.<aparato>.<desde>                          «estoy subiendo, espera»; se renueva cada 30 s
// Reglas: que algo falte nunca significa borrarlo (los borrados se dicen con tipo x); si dos
// aparatos cambian lo mismo a la vez, queda lo último y lo otro se guarda como copia; lo
// protegido viaja encriptado, con su clave envuelta en la contraseña.
import * as store from './store.js';

export const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const API = 'https://www.googleapis.com/drive/v3/files';
const UP = 'https://www.googleapis.com/upload/drive/v3/files';
const INLINE = 48 * 1024, SMALL = 4 * 1024 * 1024;
const BUSY = 2 * 60000;    // una señal de «subiendo» que no se renueva en este tiempo es de un aparato que se cerró
const BEAT = 30000;
const OLD = 10 * 60000;    // margen antes de volver a subir lo que falta en Drive
const KEEP = 60, PAST = 100;
const MARK = ' (otra versión)';

let ui, db;
const states = new Map(); // id -> { id, rev, anc, was, ch, fp, ref, dead, at, up }
const purged = new Set();

const get = (k, or = null) => { try { return JSON.parse(localStorage.getItem('sinc-' + k)) ?? or; } catch { return or; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem('sinc-' + k); else localStorage.setItem('sinc-' + k, JSON.stringify(v)); } catch { /* sin sitio */ } };
export const isOn = () => get('activa') === true;

class DriveError extends Error { constructor(status, reason) { super(`${status} ${reason}`); this.status = status; this.reason = reason; } }
class Later extends Error {}   // otro aparato está subiendo, o algo ha cambiado a mitad: se repite
class NoToken extends Error {}

// ---------- lo que sabe este aparato ----------
const done = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
async function openState() {
  const q = indexedDB.open('notas-sync', 1);
  q.onupgradeneeded = () => { q.result.createObjectStore('state', { keyPath: 'id' }); q.result.createObjectStore('purged', { keyPath: 'id' }); q.result.createObjectStore('locks', { keyPath: 'kid' }); };
  db = await done(q);
  for (const s of await done(db.transaction('state').objectStore('state').getAll())) states.set(s.id, s);
  for (const p of await done(db.transaction('purged').objectStore('purged').getAll())) purged.add(p.id);
}
const write = (name, fn) => new Promise((ok, ko) => {
  const tx = db.transaction(name, 'readwrite');
  fn(tx.objectStore(name));
  tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => ko(tx.error);
});
async function saveStates(list) {
  await write('state', (s) => list.forEach((x) => s.put(x)));
  list.forEach((x) => states.set(x.id, x));
}
// Claves (envueltas en su contraseña) que pueden hacer falta para recolocar lo encriptado.
// Se guardan antes de tocar nada y se olvidan cuando todo está en su sitio, aunque haya un corte en medio.
async function keptLocks() {
  const m = new Map((await done(db.transaction('locks').objectStore('locks').getAll())).map((l) => [l.kid, l]));
  for (const [k, l] of store.allLocks()) m.set(k, l);
  return m;
}
const keepLocks = (locks) => write('locks', (s) => locks.forEach((l) => s.put(l)));
const dropLocks = () => write('locks', (s) => s.clear());
async function clearPurged(ids) {
  await write('purged', (s) => ids.forEach((id) => s.delete(id)));
  ids.forEach((id) => purged.delete(id));
}
function onPurge(ids) {
  const mine = ids.filter((id) => states.has(id));
  if (!mine.length) return;
  mine.forEach((id) => purged.add(id));
  write('purged', (s) => mine.forEach((id) => s.put({ id }))).catch(console.error);
}

// Huella de una ficha: cambia con cualquier guardado.
const prints = new WeakMap();
function fpOf(rec) {
  let f = prints.get(rec);
  if (f) return f;
  const s = JSON.stringify(store.pack(rec));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  f = `${s.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
  prints.set(rec, f);
  return f;
}
const hash = async (data, n = 32) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data))]
  .map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, n);
const newRev = () => [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join('');
const uniq = (list, n) => [...new Set(list)].slice(0, n);

// ---------- Drive ----------
const wait = (t) => new Promise((r) => setTimeout(r, t));
// Ninguna petición puede quedarse colgada para siempre: bloquearía todas las siguientes.
const limit = (bytes = 0) => 30000 + bytes / 20; // 20 KB por segundo como poco
const sizes = new Map();
async function ask(url, init = {}, tries = 4, ms = limit()) {
  for (let i = 1; ; i++) {
    const t = ui.token();
    if (!t) throw new NoToken();
    let r;
    try {
      r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${t}` }, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(ms) });
    } catch (e) { if (i >= 2 || e.name === 'TimeoutError') throw e; await wait(800); continue; }
    if (r.ok) return r;
    if (r.status === 401) { ui.badToken(t); throw new NoToken(); }
    const e = await r.json().catch(() => ({}));
    const reason = e.error?.errors?.[0]?.reason || '';
    if (i < tries && (r.status === 429 || r.status >= 500 || /rateLimit/i.test(reason))) { await wait(700 * 2 ** i * (0.7 + Math.random() * 0.6)); continue; }
    throw new DriveError(r.status, reason);
  }
}
async function list() {
  const files = [];
  let page = '';
  do {
    const p = new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,createdTime,size)' });
    if (page) p.set('pageToken', page);
    const r = await (await ask(`${API}?${p}`)).json();
    files.push(...(r.files || []));
    page = r.nextPageToken || '';
  } while (page);
  const out = { versions: new Map(), blobs: new Map(), busy: [] };
  sizes.clear();
  for (const f of files) {
    sizes.set(f.id, Number(f.size) || 0);
    const [kind, id, type, rev, anc] = f.name.split('.');
    if (kind === 'v1' && rev) { if (!out.versions.has(id)) out.versions.set(id, []); out.versions.get(id).push({ file: f.id, id, type, rev, anc: anc ? anc.split('_') : [] }); }
    else if (kind === 'c1') out.blobs.set(f.name, f.id);
    else if (kind === 'b1') out.busy.push({ file: f.id, device: id, at: Number(type) || Date.parse(f.createdTime) || 0, made: Date.parse(f.createdTime) || 0 });
  }
  return out;
}
async function upload(name, bytes, type = 'application/json') {
  const meta = JSON.stringify({ name, parents: ['appDataFolder'] });
  if (bytes.byteLength <= SMALL) {
    const edge = 'notas' + newRev();
    const body = new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${edge}\r\nContent-Type: ${type}\r\n\r\n`, bytes, `\r\n--${edge}--`]);
    return (await (await ask(`${UP}?uploadType=multipart&fields=id,createdTime`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body }, 4, limit(bytes.byteLength))).json());
  }
  const r = await ask(`${UP}?uploadType=resumable&fields=id,createdTime`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type }, body: meta });
  const to = r.headers.get('Location');
  if (!to?.startsWith(UP + '?')) throw new DriveError(0, 'upload');
  return (await ask(to, { method: 'PUT', headers: { 'Content-Type': type }, body: new Blob([bytes]) }, 4, limit(bytes.byteLength))).json();
}
const download = async (file) => {
  try { return await (await ask(`${API}/${encodeURIComponent(file)}?alt=media`, {}, 4, limit(sizes.get(file)))).arrayBuffer(); }
  catch (e) { if (e.status === 404) throw new Later(); throw e; } // la han sustituido mientras tanto
};
const remove = async (file) => { try { await ask(`${API}/${encodeURIComponent(file)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } };
async function pool(jobs, n = 4) {
  const out = [];
  let i = 0, bad = null;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (i < jobs.length && !bad) { const k = i++; try { out[k] = await jobs[k](); } catch (e) { bad ??= e; } }
  }));
  if (bad) throw bad;
  return out;
}

// ---------- versiones ----------
const bytesOf = (content) => !content ? null : content.box ? new Uint8Array(content.box.data) : typeof content.body === 'string' ? new TextEncoder().encode(content.body) : new Uint8Array(content.body);
// Lo que identifica lo escrito: si coincide, dos versiones dicen lo mismo.
const textMark = (item, contentHash) => hash(JSON.stringify([item.name, item.mime, item.snippet, store.pack(item.enc)]) + contentHash, 12);

async function describe(rec, content) { // lo local, listo para subir o comparar
  const bytes = bytesOf(content), h = bytes ? await hash(bytes) : '';
  return { item: rec, type: rec.type, content, bytes, hash: h, ch: await textMark(rec, h), dead: false };
}
async function fetchVersion(v, blobs) {
  if (v.type === 'x') return { ...v, dead: true, ch: '', was: [] };
  let o;
  try { o = JSON.parse(new TextDecoder().decode(await download(v.file))); } catch (e) { if (e instanceof SyntaxError) throw new DriveError(0, 'dañado'); throw e; }
  const item = store.checked(store.unpack(o.item), v.id);
  if (!item) throw new DriveError(0, 'dañado');
  let content = null;
  if (o.content) {
    let data;
    if (o.content.ref) {
      const file = blobs.get(o.content.ref);
      if (!file) throw new Later();
      data = await download(file);
    } else data = store.unpack(o.content.data);
    content = o.content.iv ? { id: v.id, box: { iv: store.unpack(o.content.iv), data } } : { id: v.id, body: o.content.text ? new TextDecoder().decode(data) : data };
  }
  return { ...v, item, content, ch: String(o.ch), was: Array.isArray(o.was) ? o.was.map(String) : [], lock: o.lock ? store.unpack(o.lock) : null, ref: o.content?.ref || null, dead: false };
}

const blank = (r) => r.type === 'note' && !r.size && !r.name && !r.enc;
const isDirty = (id) => {
  const st = states.get(id), r = store.items.get(id);
  if (!r) return purged.has(id) && !!st && !st.dead;
  return st ? st.dead || st.up || st.fp !== fpOf(r) : !blank(r);
};
const allDirty = (versions) => {
  const out = [...store.items.keys()].filter(isDirty);
  for (const id of purged) if (!store.items.has(id) && isDirty(id)) out.push(id);
  // lo que ya se subió y no está en Drive (se vació, o es otra cuenta) se vuelve a subir
  for (const [id, st] of states) if (!st.dead && !out.includes(id) && store.items.has(id) && !versions.has(id) && Date.now() - st.at > OLD) out.push(id);
  return out;
};

// Qué hay nuevo en Drive para cada elemento.
function plan(remote) {
  const out = [];
  for (const [id, files] of remote.versions) {
    const all = [...new Map(files.map((v) => [v.rev, v])).values()];
    const st = states.get(id), old = new Set(all.flatMap((v) => v.anc));
    const heads = all.filter((v) => !old.has(v.rev) && !st?.anc.includes(v.rev));
    const local = store.items.get(id);
    let fresh = heads.filter((v) => v.rev !== st?.rev);
    if (!fresh.length) {
      // falta aquí sin que nadie lo haya borrado: se recupera
      if (st && !st.dead && !local && !purged.has(id)) fresh = heads; else continue;
    }
    const dirty = isDirty(id);
    const joins = dirty || (!st && !!local) || (!!st && fresh !== heads && heads.some((v) => v.rev === st.rev));
    out.push({ id, fresh, local, dirty, joins: joins && (!!local || purged.has(id) || !!st?.dead), st });
  }
  return out;
}

const rank = (a, b) => a.dead - b.dead || !!a.item?.deletedAt - !!b.item?.deletedAt || (b.item?.updated ?? 0) - (a.item?.updated ?? 0) || (a.rev < b.rev ? -1 : 1);

async function resolve(p, remote, locks) {
  const parts = await pool(p.fresh.map((v) => () => fetchVersion(v, remote.blobs)), 2);
  parts.forEach((v) => { if (v.lock?.kid) locks.set(v.lock.kid, v.lock); });
  const expect = new Map([[p.id, p.local]]);
  if (p.joins) {
    const { st, dirty } = p, base = { id: p.id, rev: dirty ? newRev() : st.rev, anc: dirty && st ? [st.rev, ...st.anc] : st?.anc ?? [] };
    if (p.local) {
      const got = await store.exportItem(p.id);
      if (!got || got.rec !== p.local) throw new Later();
      const d = await describe(got.rec, got.content);
      parts.push({ ...base, ...d, was: st ? [st.ch, ...st.was] : [], ref: st?.ref ?? null });
    } else parts.push({ ...base, dead: true, ch: '', was: st?.was ?? [] });
  }
  parts.sort(rank);
  const [win, ...rest] = parts, put = [], contents = [], del = [], next = [];
  const state = (v, rec, up, extra = {}) => ({ id: rec?.id ?? p.id, rev: v.rev, anc: uniq(v.anc, KEEP), was: uniq(v.was.filter(Boolean), PAST), ch: v.ch, fp: rec ? fpOf(rec) : '', ref: up ? null : v.ref ?? null, dead: v.dead, at: Date.now(), up, ...extra });
  if (win.dead) { if (p.local) del.push(p.id); } else { put.push(win.item); if (win.content) contents.push(win.content); }
  if (!rest.length) next.push(state(win, win.dead ? null : win.item, false));
  else {
    const revs = parts.map((v) => v.rev).sort();
    next.push(state({ ...win, rev: 'm' + await hash(revs.join(), 11), anc: [...revs, ...parts.flatMap((v) => v.anc)], was: parts.flatMap((v) => [v.ch, ...v.was]) },
      win.dead ? null : win.item, true, { olds: uniq(parts.map((v) => v.ref).filter(Boolean)) }));
    for (const v of rest) {
      if (v.dead || v.type === 'folder' || v.ch === win.ch || win.was.includes(v.ch) || (!v.item.size && !v.item.enc && !v.item.name)) continue;
      const id = 'copia-' + await hash(p.id + v.rev, 24);
      if (store.items.has(id) || states.has(id) || remote.versions.has(id)) continue;
      const item = { ...v.item, id, deletedAt: 0, pos: null, name: v.item.name ? v.item.name + MARK : v.item.name };
      put.push(item); if (v.content) contents.push({ ...v.content, id });
      expect.set(id, undefined);
      next.push(state({ rev: 'c' + await hash(id, 11), anc: [], was: [], ch: v.ch, dead: false }, item, true));
      copies++;
    }
  }
  return { put, contents, del, expect, next };
}
let copies = 0;

async function pull(remote, locks) {
  const todo = plan(remote);
  if (!todo.length) return 0;
  // Primero, de una vez, las carpetas y lo que ya existe aquí: así nunca queda a medias
  // una carpeta que se acaba de proteger. Lo nuevo entra después, por tandas.
  const first = todo.filter((p) => p.local || p.st || p.joins || p.fresh.some((v) => v.type === 'folder' || v.type === 'x'));
  const rest = todo.filter((p) => !first.includes(p));
  const batches = [first];
  for (let i = 0; i < rest.length; i += 12) batches.push(rest.slice(i, i + 12));
  let n = 0;
  for (const batch of batches) {
    if (!batch.length) continue;
    status('busy', todo.length > 12 ? `Bajando ${n} de ${todo.length}…` : 'Sincronizando…');
    const got = await pool(batch.map((p) => () => resolve(p, remote, locks)));
    const put = got.flatMap((g) => g.put), del = got.flatMap((g) => g.del), next = got.flatMap((g) => g.next);
    const ids = new Set([...put.map((r) => r.id), ...del]);
    let ok;
    await keepLocks(locks);
    try {
      ok = await store.applySync({ put, del, contents: got.flatMap((g) => g.contents), expect: new Map(got.flatMap((g) => [...g.expect])), gate: () => ui.hold(ids) });
      if (!ok) throw new Later();
      await saveStates(next);
      const back = batch.map((p) => p.id).filter((id) => purged.has(id) && store.items.has(id));
      if (back.length) await clearPurged(back);
    } finally { if (ok !== false) await ui.applied(ids); }
    n += batch.length;
  }
  return n;
}

async function push(ids, remote, keepMark) {
  let n = 0;
  await pool(ids.map((id) => async () => {
    await keepMark();
    status('busy', ids.length > 5 ? `Subiendo ${n} de ${ids.length}…` : 'Sincronizando…');
    const st = states.get(id), got = store.items.has(id) ? await store.exportItem(id) : null;
    const files = remote.versions.get(id) || [], olds = [...(st?.olds || []), st?.ref].filter(Boolean);
    let v;
    if (!got) {
      if (!purged.has(id)) return;
      v = { type: 'x', dead: true, ch: '', fp: '', ref: null };
      v.body = new TextEncoder().encode('{}');
    } else {
      const d = await describe(got.rec, got.content), vault = got.lock;
      const big = d.bytes && d.bytes.byteLength > INLINE, ref = big ? `c1.${id}.${d.hash}` : null;
      if (big && !remote.blobs.has(ref)) remote.blobs.set(ref, (await upload(ref, d.bytes, 'application/octet-stream')).id);
      const content = d.bytes && { text: typeof got.content.body === 'string', iv: got.content.box ? store.pack(got.content.box.iv) : null, ...(big ? { ref } : { data: store.pack(d.bytes.slice().buffer) }) };
      v = { type: d.type, dead: false, ch: d.ch, fp: fpOf(got.rec), ref };
      v.was = uniq([st?.ch !== d.ch && st?.ch, ...(st?.was || [])].filter(Boolean), PAST);
      v.body = new TextEncoder().encode(JSON.stringify({ item: store.pack(got.rec), content, ch: d.ch, was: v.was, lock: vault ? store.pack(vault) : null }));
    }
    const same = st && !st.dead && !v.dead && st.fp === v.fp; // unión pendiente, o falta en Drive
    const rev = same ? st.rev : newRev(), anc = uniq(same ? st.anc : st ? [st.rev, ...st.anc] : [], KEEP);
    if (!files.some((f) => f.rev === rev)) await upload(['v1', id, v.type, rev, anc.join('_')].join('.'), v.body);
    await saveStates([{ id, rev, anc, was: v.was ?? st?.was ?? [], ch: v.ch, fp: v.fp, ref: v.ref, dead: v.dead, at: Date.now(), up: false }]);
    if (v.dead) await clearPurged([id]);
    for (const f of files) if (anc.includes(f.rev)) await remove(f.file);
    for (const o of new Set(olds)) if (o !== v.ref && o.split('.')[1] === id && remote.blobs.has(o)) await remove(remote.blobs.get(o));
    n++;
  }), 4);
}

// ---------- una pasada ----------
const device = () => { let d = get('aparato'); if (!d) set('aparato', d = newRev()); return d; };
let running = null, timer = 0, again = false;

// Una señal cuenta mientras se renueve. Se mide con el reloj de este aparato desde que la ve por primera vez.
const seen = new Map();
function alive(b) {
  if (!seen.has(b.file)) seen.set(b.file, Date.now());
  return Date.now() - seen.get(b.file) < BUSY && Date.now() - b.made < 5 * BUSY;
}

async function round() {
  const me = device();
  let mark = null, settled = false;
  const newMark = async () => {
    const old = mark, f = await upload(['b1', me, old?.at].filter(Boolean).join('.'), new TextEncoder().encode('{}'));
    const made = Date.parse(f.createdTime) || Date.now();
    mark = { file: f.id, at: old?.at ?? made, renewed: Date.now() };
    if (old) await remove(old.file);
  };
  let renewing = null;
  const beat = () => (renewing ??= newMark().finally(() => { renewing = null; }));
  // si el aparato ha estado dormido y la señal ha caducado, otro puede haber empezado: se vuelve a mirar
  const keepMark = async () => { if (Date.now() - mark.renewed > BUSY * 0.8) throw new Later(); if (Date.now() - mark.renewed > BEAT) await beat(); };
  const beating = setInterval(() => { if (mark && Date.now() - mark.renewed < BUSY * 0.8) beat().catch(() => {}); }, BEAT);
  try {
    for (let i = 0; i < 8; i++) {
      await ui.flush();
      const remote = await list();
      for (const b of remote.busy) if (b.device === me && b.file !== mark?.file) await remove(b.file);
      const others = remote.busy.filter((b) => b.device !== me && alive(b));
      if (others.some((b) => !mark || b.at < mark.at || (b.at === mark.at && b.device < me))) throw new Later();
      const locks = await keptLocks();
      await pull(remote, locks);
      const fixed = await store.settle(locks, (ids) => ui.hold(ids));
      if (fixed === null) throw new Later();
      await dropLocks();
      if (fixed.size) await ui.applied(fixed);
      const todo = allDirty(remote.versions);
      if (!todo.length) { settled = true; break; }
      if (!mark) { await beat(); continue; } // se vuelve a mirar, ya con la señal puesta
      await push(todo, remote, keepMark);
    }
    if (!settled) again = true;
  } finally {
    clearInterval(beating);
    await renewing?.catch(() => {});
    if (mark) await remove(mark.file).catch(() => {});
  }
}

export function run() {
  if (!isOn()) return Promise.resolve();
  if (running) { again = true; return running; }
  if (!ui.token()) { status('need'); return Promise.resolve(); }
  clearTimeout(timer);
  again = false; copies = 0;
  status('busy', 'Sincronizando…');
  let next = 0;
  running = round().then(() => {
    set('hora', Date.now());
    status('ok');
    if (copies) ui.toast(copies === 1 ? 'Una nota se cambió en dos sitios a la vez: he guardado las dos versiones.' : `${copies} notas se cambiaron en dos sitios a la vez: he guardado las dos versiones de cada una.`);
    if (again) next = 3000;
  }, (e) => {
    if (e instanceof NoToken) return status('need');
    if (e instanceof Later) { status('busy', 'Otro aparato está sincronizando. Espero mi turno (dos minutos como mucho)…'); next = 6000 + Math.random() * 5000; return; }
    console.error(e);
    status('error', explain(e));
    next = 60000;
  }).finally(() => { running = null; if (next) plan2(next); });
  return running;
}
const plan2 = (t) => { clearTimeout(timer); timer = setTimeout(() => { if (!document.hidden) run(); }, t); };

function explain(e) {
  if (e instanceof store.AppError) return e.message;
  if (e instanceof DriveError) {
    if (e.reason === 'accessNotConfigured') return 'Falta activar «Google Drive API» en tu proyecto de Google.';
    if (/storageQuota/i.test(e.reason)) return 'No queda sitio en tu Google Drive.';
    if (e.status === 403) return 'Google no deja guardar. Vuelve a conectar.';
    return 'Google Drive no ha respondido bien. Lo intento otra vez en un minuto.';
  }
  return 'Sin conexión con Google Drive. Tus cambios están guardados aquí y subirán después.';
}

// ---------- pantalla ----------
let bar, state = 'off', note = '';
function status(s, text = '') { state = s; note = text; draw(); }
function draw() {
  const t = get('hora'), d = t && new Date(t);
  const when = d ? `${d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ', '}${d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}` : '';
  const text = !isOn() ? 'Tener estas notas en todos tus aparatos'
    : state === 'busy' ? note : state === 'error' ? note
    : state === 'need' ? (when ? `Pulsa para seguir sincronizando (última vez: ${when})` : 'Pulsa para conectar con Google Drive')
    : when ? `Sincronizado con Drive · ${when}` : 'Sincronizar con Drive';
  bar.className = `s-${isOn() ? state : 'off'}`;
  bar.replaceChildren(ui.icon('sync'), ui.h('span', { textContent: text }));
  shown?.();
}
const tap = () => !isOn() ? start() : state === 'need' ? ui.connect() : panel();
const lost = () => { if (isOn() && !ui.token() && !running) status('need'); };

async function start() {
  const { h } = ui;
  const yes = await ui.dialog((close) => [
    h('h2', { textContent: 'Las mismas notas en todos tus aparatos' }),
    h('p', { textContent: 'La app guardará una copia de tus notas, fotos y archivos en un espacio reservado de tu Google Drive. No puede ver ni tocar el resto de tu Drive.' }),
    h('p', { textContent: 'Lo que tiene contraseña sube encriptado: ni Google puede leerlo. Lo demás sube sin encriptar, como cualquier archivo de tu Drive.' }),
    h('p', { textContent: 'Hay que activarlo en cada aparato, con la misma cuenta de Google. El permiso dura una hora: después basta una pulsación para seguir.' }),
    h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Ahora no', onclick: () => close(false) }),
      h('button', { className: 'btn primary', textContent: 'Activar', onclick: () => { close(true); } }))]);
  if (!yes) return;
  set('activa', true);
  status(ui.token() ? 'ok' : 'need');
  if (ui.token()) run(); else ui.connect();
}
// Sincroniza en ese momento y enseña con qué cuenta y cuántas notas hay a cada lado: comparando
// esta pantalla en dos aparatos se ve por qué no salen las mismas.
let shown = null;
async function panel() {
  const { h } = ui;
  const now = h('p', { role: 'status' }), who = h('p', { textContent: 'Cuenta de Google: …' }), count = h('p', { textContent: `Notas en este aparato: ${here()}` }), there = h('p', { textContent: 'Notas en Drive: …' });
  shown = () => { now.textContent = bar.textContent; };
  shown();
  const look = (async () => {
    for (let i = 0; i < 2; i++) { await run(); if (state === 'ok') break; }
    count.textContent = `Notas en este aparato: ${here()}`;
    try {
      const { versions } = await list();
      let n = 0;
      for (const files of versions.values()) { const old = new Set(files.flatMap((v) => v.anc)); if (files.some((v) => v.type === 'note' && !old.has(v.rev))) n++; }
      there.textContent = `Notas en Drive: ${n}`;
      const a = await (await ask('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).json();
      who.textContent = `Cuenta de Google: ${a.user?.emailAddress || 'no la dice'}`;
    } catch (e) {
      const why = e instanceof NoToken ? 'hay que volver a conectar' : explain(e);
      for (const p of [there, who]) if (p.textContent.endsWith('…')) p.textContent = p.textContent.slice(0, -1) + why;
    }
  })();
  look.catch(console.error);
  const what = await ui.dialog((close) => [
    h('h2', { textContent: 'Sincronizar con Google Drive' }), now, who, count, there,
    h('p', { textContent: 'La cuenta tiene que ser la misma en todos los aparatos. Los números cuentan también la papelera.' }),
    h('div', { className: 'acts' }, h('button', { className: 'btn', textContent: 'Dejar de sincronizar aquí', onclick: () => close('off') }),
      h('button', { className: 'btn', textContent: 'Reiniciar la app', onclick: () => close('again') }),
      h('button', { className: 'btn primary', textContent: 'Cerrar', onclick: () => close() }))]);
  shown = null;
  if (what === 'again') return ui.restart();
  if (what !== 'off') return;
  set('activa', null); clearTimeout(timer); draw();
  ui.toast('Desactivado aquí. Tus notas siguen en este aparato y en Drive.');
}
const here = () => [...store.items.values()].filter((r) => r.type === 'note' && !blank(r)).length;

export async function init(pieces) {
  ui = pieces;
  bar = document.querySelector('#sync');
  bar.onclick = tap;
  await openState();
  store.watch({ purge: onPurge, change: () => { if (isOn() && !running) plan2(6000); else if (running) again = true; } });
  document.addEventListener('visibilitychange', () => { if (isOn() && ui.token()) run(); });
  addEventListener('online', () => { if (isOn()) run(); });
  setInterval(() => { lost(); if (isOn() && !document.hidden && ui.token() && !running) run(); }, 45000);
  draw();
  if (isOn()) run();
}
export const connected = () => { if (isOn()) run(); };
