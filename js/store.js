// Almacenamiento local (IndexedDB) y encriptado.
//
// Cada elemento (carpeta, nota o archivo) tiene una ficha en "items" y, si no es
// carpeta, un contenido en "contents". Proteger un elemento lo convierte en
// "bóveda": se crea una clave aleatoria, que se guarda envuelta con la contraseña.
// Todo lo que cuelga de una carpeta protegida se guarda encriptado con esa clave.
// En cada ruta hay como mucho una bóveda.

const ITERATIONS = 600000;
const te = new TextEncoder();
const td = new TextDecoder();

export const items = new Map();
const plain = new Map(); // id -> {name, snippet, mime} ya desencriptado
let onPurge = () => {}, onChange = () => {}; // avisos para la sincronización
export const watch = ({ purge, change }) => { onPurge = purge; onChange = change; };
const keys = new Map();  // id de bóveda -> clave, solo en memoria
let db;
let chain = Promise.resolve();

export class AppError extends Error {}

// Las operaciones van en fila: así nunca se cruzan un guardado y un bloqueo.
function queued(fn) {
  return (...args) => {
    const p = chain.then(() => fn(...args));
    chain = p.catch(() => {});
    return p;
  };
}

const newId = () => crypto.randomUUID();
const promisify = (r) => new Promise((ok, ko) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});

export async function open(name = 'notas-app') {
  const req = indexedDB.open(name, 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('items', { keyPath: 'id' });
    req.result.createObjectStore('contents', { keyPath: 'id' });
  };
  db = await promisify(req);
  items.clear(); plain.clear(); keys.clear();
  for (const r of await promisify(db.transaction('items').objectStore('items').getAll())) items.set(r.id, r);
  await nameKeys();
}
// Cada clave tiene un nombre (kid), que también lleva lo encriptado con ella.
async function nameKeys() {
  const put = new Map();
  for (const r of items.values()) if (r.lock && !r.lock.kid) put.set(r.id, { ...r, lock: { ...r.lock, kid: newId() } });
  for (const r of items.values()) {
    if (!r.enc || r.kid) continue;
    const v = vaultOf(r.id), lock = (put.get(v) ?? items.get(v))?.lock;
    if (lock) put.set(r.id, { ...(put.get(r.id) ?? r), kid: lock.kid });
  }
  if (put.size) await commit({ put: [...put.values()], quiet: true });
}

// Escribe todo o nada, y solo después actualiza la memoria.
function commit({ put = [], contents = [], del = [], quiet = false }) {
  return new Promise((ok, ko) => {
    const tx = db.transaction(['items', 'contents'], 'readwrite', { durability: 'strict' });
    const si = tx.objectStore('items'), sc = tx.objectStore('contents');
    put.forEach((r) => si.put(r));
    contents.forEach((r) => sc.put(r));
    del.forEach((id) => { si.delete(id); sc.delete(id); });
    tx.oncomplete = () => {
      put.forEach((r) => items.set(r.id, r));
      del.forEach((id) => { items.delete(id); plain.delete(id); keys.delete(id); });
      if (!quiet) onChange();
      ok();
    };
    tx.onerror = tx.onabort = () => ko(tx.error?.name === 'QuotaExceededError'
      ? new AppError('No queda espacio para guardar en este navegador.')
      : tx.error || new Error('No se pudo guardar'));
  });
}
const getContent = (id) => promisify(db.transaction('contents').objectStore('contents').get(id));

// ---------- árbol ----------
const rec = (id) => {
  const r = items.get(id);
  if (!r) throw new AppError('Ese elemento ya no existe.');
  return r;
};

export function ancestors(id) { // desde la raíz hasta el propio elemento
  const out = [];
  const seen = new Set();
  for (let r = items.get(id); r && !seen.has(r.id); r = items.get(r.parentId)) { seen.add(r.id); out.unshift(r); }
  return out;
}
export const vaultOf = (id) => ancestors(id).find((r) => r.lock)?.id ?? null;
export const inTrash = (id) => ancestors(id).some((r) => r.deletedAt);
export const isLocked = (id) => { const v = vaultOf(id); return !!v && !keys.has(v); };
export const openVaults = () => [...keys.keys()];

export function descendants(id) {
  const out = [];
  const seen = new Set([id]);
  const walk = (p) => {
    for (const r of items.values()) if (r.parentId === p && !seen.has(r.id)) { seen.add(r.id); out.push(r.id); walk(r.id); }
  };
  walk(id);
  return out;
}

export function view(id) {
  const r = rec(id);
  const vault = vaultOf(id);
  const locked = !!vault && !keys.has(vault);
  const p = vault ? plain.get(id) : r;
  return {
    id, parentId: r.parentId, type: r.type, size: r.size, created: r.created, updated: r.updated,
    deletedAt: r.deletedAt, vault, locked, isVault: !!r.lock, pos: r.pos ?? null,
    name: (vault && vault !== id ? p?.name : r.name) || (!vault && r.enc ? 'Protegido' : ''),
    snippet: p?.snippet || '',
    mime: (vault && vault !== id ? p?.mime : r.mime) || '',
  };
}
export const children = (parentId) =>
  [...items.values()].filter((r) => r.parentId === parentId && !r.deletedAt).map((r) => view(r.id));
export const trashed = () => [...items.values()].filter((r) => r.deletedAt).map((r) => view(r.id));

// ---------- cifrado ----------
async function kek(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function enc(key, data, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, data) };
}
const dec = (key, box, aad) =>
  crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: te.encode(aad) }, key, box.data);

async function wrap(raw, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { v: 1, salt, iter: ITERATIONS, ...(await enc(await kek(password, salt, ITERATIONS), raw, 'clave')) };
}
async function unwrap(lock, password) {
  try {
    return await dec(await kek(password, lock.salt, lock.iter), lock, 'clave');
  } catch { throw new AppError('La contraseña no es correcta.'); }
}
const importKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

function keyFor(vault) {
  if (!vault) return null;
  const k = keys.get(vault);
  if (!k) throw new AppError('Está bloqueado. Ábrelo primero con su contraseña.');
  return k;
}

const metaOf = (id) => { const v = view(id); return { name: v.name, snippet: v.snippet, mime: v.mime }; };

async function sealItem(base, meta, vault, key, kid = items.get(vault)?.lock?.kid) {
  const r = { ...base, enc: null, kid: vault ? kid ?? null : null };
  if (!vault) return { ...r, ...meta };
  if (vault === base.id) { // el nombre de lo protegido queda a la vista para poder encontrarlo
    return { ...r, name: meta.name, mime: meta.mime, snippet: '',
      enc: await enc(key, te.encode(JSON.stringify({ snippet: meta.snippet })), base.cid + ':ficha') };
  }
  return { ...r, name: '', mime: '', snippet: '',
    enc: await enc(key, te.encode(JSON.stringify(meta)), base.cid + ':ficha') };
}
async function sealContent(r, body, key) {
  if (!key) return { id: r.id, body };
  const data = typeof body === 'string' ? te.encode(body) : body;
  return { id: r.id, box: await enc(key, data, r.cid + ':contenido') };
}
async function openContent(id) {
  const r = rec(id);
  const c = await getContent(id);
  if (!c) return r.type === 'note' ? '' : new ArrayBuffer(0);
  if (!c.box) return c.body;
  if (!vaultOf(id) || r.kid !== items.get(vaultOf(id)).lock.kid) throw new AppError('Todavía falta la carpeta protegida de esta nota. Sincroniza otra vez.');
  const buf = await dec(keyFor(vaultOf(id)), c.box, r.cid + ':contenido');
  return r.type === 'note' ? td.decode(buf) : buf;
}

// ---------- operaciones ----------
export const read = queued(openContent);

export const create = queued(async ({ type, parentId = null, name = '', mime = '', snippet = '', body, created, updated }) => {
  if (parentId) rec(parentId);
  const now = Date.now();
  const base = { id: newId(), cid: newId(), parentId, type, size: body?.byteLength ?? body?.length ?? 0, created: created || now, updated: updated || now, deletedAt: 0, lock: null };
  const vault = parentId ? vaultOf(parentId) : null;
  const key = keyFor(vault);
  const meta = { name, snippet, mime };
  const r = await sealItem(base, meta, vault, key);
  await commit({ put: [r], contents: type === 'folder' ? [] : [await sealContent(r, body ?? '', key)] });
  if (vault) plain.set(r.id, meta);
  return r.id;
});

async function saveMeta(id, change, body) {
  const vault = vaultOf(id), key = keyFor(vault);
  const meta = { ...metaOf(id), ...change };
  const base = { ...rec(id), updated: Date.now() };
  if (body !== undefined) base.size = body.byteLength ?? body.length;
  const r = await sealItem(base, meta, vault, key);
  await commit({ put: [r], contents: body === undefined ? [] : [await sealContent(r, body, key)] });
  if (vault) plain.set(id, meta);
}
export const updateNote = queued((id, { name, snippet, html }) => saveMeta(id, { name, snippet }, html));
export const updateFile = queued((id, bytes, change = {}) => saveMeta(id, change, bytes));
export const rename = queued((id, name) => saveMeta(id, { name }));

// Reescribe un elemento y todo lo que contiene con otra clave (o sin ninguna).
async function rekey(id, vault, key, patch, kid) {
  const put = [], contents = [], metas = new Map();
  for (const i of [id, ...descendants(id)]) {
    const base = i === id ? { ...rec(i), ...patch } : rec(i);
    const meta = metaOf(i);
    metas.set(i, meta);
    put.push(await sealItem(base, meta, vault, key, kid));
    if (base.type !== 'folder') contents.push(await sealContent(base, await openContent(i), key));
  }
  await commit({ put, contents });
  for (const [i, m] of metas) vault ? plain.set(i, m) : plain.delete(i);
}

const hasInnerVault = (id) => descendants(id).some((d) => items.get(d).lock);

export const move = queued(async (id, parentId) => {
  const r = rec(id);
  if (parentId && (parentId === id || descendants(id).includes(parentId))) throw new AppError('Una carpeta no se puede meter dentro de sí misma.');
  if (parentId && rec(parentId).type !== 'folder') throw new AppError('Elige una carpeta.');
  const from = vaultOf(id), to = parentId ? vaultOf(parentId) : null;
  if (to && to !== from && (r.lock || hasInnerVault(id))) {
    throw new AppError('Ya tiene su propia contraseña. Quítasela antes de meterlo en una carpeta protegida.');
  }
  if (from === to || from === id) return commit({ put: [{ ...r, parentId, pos: null }] });
  keyFor(from);
  await rekey(id, to, keyFor(to), { parentId, pos: null });
});

// Convierte una nota en carpeta: crea una con su nombre y mete la nota dentro.
// Si la nota tenía contraseña, la contraseña pasa a la carpeta y nada queda sin encriptar.
export const toFolder = queued(async (id) => {
  const r = rec(id);
  if (r.type === 'folder') throw new AppError('Ya es una carpeta.');
  const vault = vaultOf(id), key = keyFor(vault), now = Date.now();
  const meta = metaOf(id);
  const line = (meta.name || meta.snippet).trim().split('\n')[0];
  const name = (line.length > 40 ? line.slice(0, 38).trimEnd() + '…' : line) || 'Carpeta';
  const base = { id: newId(), cid: newId(), parentId: r.parentId, type: 'folder', size: 0, created: now, updated: now, deletedAt: 0, lock: r.lock, pos: r.pos ?? null };
  const inVault = r.lock ? base.id : vault, fmeta = { name, snippet: '', mime: '' }, kid = r.lock?.kid ?? items.get(vault)?.lock.kid;
  await commit({ put: [
    await sealItem(base, fmeta, inVault, key, kid),
    await sealItem({ ...r, parentId: base.id, lock: null, pos: null }, meta, inVault, key, kid),
  ] });
  if (r.lock) { keys.set(base.id, key); keys.delete(id); }
  if (inVault) { plain.set(base.id, fmeta); plain.set(id, meta); }
  return base.id;
});

export const protect = queued(async (id, password) => {
  if (vaultOf(id)) throw new AppError('Ya está protegido.');
  if (hasInnerVault(id)) throw new AppError('Dentro hay algo que ya tiene contraseña (mira también en la papelera). Quítasela primero.');
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await importKey(raw);
  const kid = newId();
  await rekey(id, id, key, { lock: { ...await wrap(raw, password), kid } }, kid);
  keys.set(id, key);
});

export const unprotect = queued(async (id) => {
  keyFor(id);
  await rekey(id, null, null, { lock: null });
  keys.delete(id);
});

export const changePassword = queued(async (id, oldPassword, newPassword) => {
  const raw = await unwrap(rec(id).lock, oldPassword);
  await commit({ put: [{ ...rec(id), lock: { ...await wrap(raw, newPassword), kid: rec(id).lock.kid } }] });
});

export const unlock = queued(async (id, password) => {
  const r = rec(id);
  const key = await importKey(await unwrap(r.lock, password));
  const found = new Map();
  for (const i of [id, ...descendants(id)]) {
    const it = items.get(i);
    // al sincronizar puede haber algo a medias: sin encriptar aún, o con otra clave
    if (!it.enc) { found.set(i, { name: it.name, snippet: it.snippet, mime: it.mime }); continue; }
    if (it.kid !== r.lock.kid) continue;
    const p = JSON.parse(td.decode(await dec(key, it.enc, it.cid + ':ficha')));
    found.set(i, i === id ? { name: r.name, mime: r.mime, ...p } : p);
  }
  for (const [i, p] of found) plain.set(i, p);
  keys.set(id, key);
  await sealLoose(id);
});

// Encripta lo que ha llegado sin encriptar a una carpeta protegida que está abierta.
async function sealLoose(vault, quiet = false) {
  const key = keys.get(vault), put = [], contents = [];
  for (const i of [vault, ...descendants(vault)]) {
    const r = items.get(i);
    if (r.enc) continue;
    if (!plain.has(i)) plain.set(i, { name: r.name, snippet: r.snippet, mime: r.mime });
    put.push(await sealItem(r, plain.get(i), vault, key));
    if (r.type !== 'folder') contents.push(await sealContent(r, await openContent(i), key));
  }
  if (put.length) await commit({ put, contents, quiet });
  return put.map((r) => r.id);
}

export const lock = queued(async (id) => {
  keys.delete(id);
  for (const i of [id, ...descendants(id)]) plain.delete(i);
});

// Orden a mano: guarda el sitio de cada elemento dentro de su carpeta.
export const reorder = queued((ids) =>
  commit({ put: ids.filter((id) => items.has(id)).map((id, pos) => ({ ...items.get(id), pos })) }));

export const trash = queued((id) => commit({ put: [{ ...rec(id), deletedAt: Date.now() }] }));
export const restore = queued((id) =>
  commit({ put: ancestors(id).filter((r) => r.deletedAt).map((r) => ({ ...r, deletedAt: 0 })) }));
export const purge = queued(async (id) => {
  const del = [id, ...descendants(id)];
  await commit({ del });
  onPurge(del);
});

// ---------- sincronización (js/sync.js) ----------
export const allLocks = () => new Map([...items.values()].filter((r) => r.lock).map((r) => [r.lock.kid, r.lock]));
// La ficha y el contenido tal como están guardados, a la vez. Con lo encriptado va su clave envuelta.
export const exportItem = queued(async (id) => {
  const r = items.get(id);
  if (!r) return null;
  const lock = r.enc ? items.get(vaultOf(id))?.lock : null;
  return { rec: r, content: r.type === 'folder' ? null : await getContent(id) ?? null, lock: lock?.kid === r.kid ? lock : null };
});
// Lo que llega de fuera se revisa como una copia de seguridad.
export function checked(it, id) {
  if (!it || !['folder', 'note', 'file'].includes(it.type) || !it.cid) return null;
  const now = Date.now();
  return { ...it, id, cid: String(it.cid), parentId: it.parentId ? String(it.parentId) : null, name: String(it.name || ''), snippet: String(it.snippet || ''), mime: String(it.mime || ''),
    size: Number(it.size) || 0, created: Number(it.created) || now, updated: Number(it.updated) || now, deletedAt: Number(it.deletedAt) || 0,
    lock: it.lock || null, enc: it.enc || null, kid: it.kid || null, pos: Number.isFinite(it.pos) ? it.pos : null };
}
async function refreshOpen(changed) {
  changed.forEach((id) => plain.delete(id));
  for (const [v, key] of [...keys]) {
    const top = items.get(v), all = [v, ...descendants(v)];
    let good = !!top?.lock && vaultOf(v) === v;
    for (const i of good ? all : []) {
      const r = items.get(i);
      if (plain.has(i)) continue;
      if (!r.enc) { plain.set(i, { name: r.name, snippet: r.snippet, mime: r.mime }); continue; }
      if (r.kid !== top.lock.kid) continue;
      try {
        const p = JSON.parse(td.decode(await dec(key, r.enc, r.cid + ':ficha')));
        plain.set(i, i === v ? { name: r.name, mime: r.mime, ...p } : p);
      } catch { good = false; break; } // ahora tiene otra clave: se cierra
    }
    if (!good) { keys.delete(v); all.forEach((i) => plain.delete(i)); }
  }
}
// Pone lo que viene de Drive, todo o nada. No lo hace si algo ha cambiado aquí entretanto.
export const applySync = queued(async ({ put, contents, del, expect, gate }) => {
  for (const [id, r] of expect) if (items.get(id) !== r) return false;
  if (!gate()) return false;
  await commit({ put, contents, del: del.filter((id) => items.has(id)), quiet: true });
  await refreshOpen([...put.map((r) => r.id), ...del]);
  return true;
});
// Arregla lo que queda descolocado cuando dos aparatos cambian carpetas a la vez.
// Devuelve lo que ha cambiado, o null si no es buen momento.
export const settle = queued(async (locks, gate) => {
  const touched = new Set();
  const fix = async (r, patch) => {
    if (!gate(new Set([r.id]))) return false;
    await commit({ put: [{ ...r, ...patch }], quiet: true });
    touched.add(r.id);
    return true;
  };
  for (const r of [...items.values()]) {
    if (!r.parentId) continue;
    const up = items.get(r.parentId);
    let loop = false;
    if (up) { // ¿una carpeta dentro de sí misma? se suelta siempre la misma en todos los aparatos
      const seen = [r.id];
      for (let p = up; p && !loop; p = items.get(p.parentId)) { if (p.id === r.id) loop = seen.every((x) => x >= r.id); else if (seen.includes(p.id)) break; seen.push(p.id); }
    }
    if ((up?.type !== 'folder' || loop) && !await fix(r, { parentId: null, pos: null })) return null;
  }
  for (const r of [...items.values()]) {
    if (r.lock && vaultOf(r.id) !== r.id && !await fix(r, { parentId: null, pos: null })) return null;
  }
  // encriptado con una clave que no es la de su carpeta: pasa a tener su propia contraseña, la de antes
  for (const r of [...items.values()].filter((x) => x.enc && !x.lock).sort((a, b) => ancestors(a.id).length - ancestors(b.id).length)) {
    const v = vaultOf(r.id), lock = locks.get(r.kid);
    if (v ? items.get(v).lock.kid === r.kid : false) continue;
    if (!lock) { console.error('sin clave', r.id, r.kid); continue; }
    if (!await fix(r, { lock, parentId: v ? null : r.parentId, name: r.type === 'folder' ? 'Carpeta protegida' : 'Nota protegida (otra versión)' })) return null;
  }
  if (touched.size) await refreshOpen([...touched]);
  for (const v of [...keys.keys()]) {
    const loose = [v, ...descendants(v)].filter((i) => !items.get(i).enc);
    if (!loose.length) continue;
    if (!gate(new Set(loose))) return null;
    (await sealLoose(v, true)).forEach((i) => touched.add(i));
  }
  return touched;
});

// ---------- copia de seguridad ----------
// Una línea JSON por elemento. Lo encriptado sale encriptado, sin pedir contraseña.
const b64 = (buf) => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
};
export const pack = (v) => {
  if (v instanceof ArrayBuffer) return { $b: b64(v) };
  if (ArrayBuffer.isView(v)) return { $u: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) };
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
  return v;
};
export const unpack = (v) => {
  if (!v || typeof v !== 'object') return v;
  const s = v.$b ?? v.$u;
  if (typeof s === 'string') {
    const u = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    return v.$u !== undefined ? u : u.buffer;
  }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]));
};

export const exportBackup = queued(async () => {
  const parts = [JSON.stringify({ app: 'notas-app', v: 1, date: Date.now() }) + '\n'];
  for (const r of items.values()) {
    const c = r.type === 'folder' ? null : await getContent(r.id);
    parts.push(new Blob([JSON.stringify({ item: pack(r), content: pack(c) }) + '\n']));
  }
  return new Blob(parts, { type: 'application/json' });
});

async function* lines(blob) {
  const reader = blob.stream().getReader();
  const d = new TextDecoder();
  let parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    const bits = (done ? d.decode() : d.decode(value, { stream: true })).split('\n');
    parts.push(bits[0]);
    for (let i = 1; i < bits.length; i++) { yield parts.join(''); parts = [bits[i]]; }
    if (done) { yield parts.join(''); return; }
  }
}

// Restaura siempre en una carpeta nueva: nunca pisa lo que ya hay.
export const importBackup = queued(async (blob, folderName) => {
  const bad = () => new AppError('Este archivo no es una copia de Notas o está dañado.');
  const rows = [];
  let head = null;
  try {
    for await (const line of lines(blob)) {
      if (!line) continue;
      const o = JSON.parse(line);
      if (!head) { head = o; if (o.app !== 'notas-app' || o.v !== 1) throw bad(); continue; }
      const it = unpack(o.item);
      if (!['folder', 'note', 'file'].includes(it.type) || !it.id || !it.cid) throw bad();
      rows.push({ it, content: unpack(o.content) });
    }
  } catch { throw bad(); }
  if (!head) throw bad();
  const now = Date.now();
  const root = { id: newId(), cid: newId(), parentId: null, type: 'folder', name: folderName, snippet: '', mime: '', size: 0, created: now, updated: now, deletedAt: 0, lock: null, enc: null };
  const ids = new Map(rows.map(({ it }) => [it.id, newId()]));
  const put = [root], contents = [];
  for (const { it, content } of rows) {
    const id = ids.get(it.id);
    put.push({
      id, cid: String(it.cid), parentId: ids.get(it.parentId) ?? root.id, type: it.type,
      name: String(it.name || ''), snippet: String(it.snippet || ''), mime: String(it.mime || ''),
      size: Number(it.size) || 0, created: Number(it.created) || now, updated: Number(it.updated) || now,
      deletedAt: Number(it.deletedAt) || 0, lock: it.lock || null, enc: it.enc || null, kid: it.kid || null, pos: Number.isFinite(it.pos) ? it.pos : null,
    });
    if (content) contents.push(content.box ? { id, box: content.box } : { id, body: content.body });
  }
  await commit({ put, contents });
  await nameKeys(); // las copias antiguas no traen el nombre de la clave
  return { id: root.id, count: rows.length };
});
