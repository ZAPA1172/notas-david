// ZIP mínimo sin compresión (las fotos ya vienen comprimidas).
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (u) => { let c = ~0; for (const b of u) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

export const safeName = (s) => (s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/^\.+/, '').trim().slice(0, 100).replace(/[. ]+$/, '') || 'Sin título');

// entries: [{path, data: Uint8Array|null, date}] — data null = carpeta (path acaba en /)
export function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const { path, data, date } of entries) {
    const name = new TextEncoder().encode(path);
    const body = data ?? new Uint8Array();
    const d = new Date(date);
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true); common.setUint16(2, 0x0800, true);
    common.setUint16(6, d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, true);
    common.setUint16(8, Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate(), true);
    common.setUint32(10, crc32(body), true);
    common.setUint32(14, body.length, true); common.setUint32(18, body.length, true);
    common.setUint16(22, name.length, true);
    const tail = new DataView(new ArrayBuffer(14)); // comentario, disco, atributos, posición
    tail.setUint32(6, data ? 0 : 0x10, true); tail.setUint32(10, offset, true);
    parts.push(new Uint8Array([80, 75, 3, 4]), common, name, body);
    central.push(new Uint8Array([80, 75, 1, 2, 20, 0]), common, tail, name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
