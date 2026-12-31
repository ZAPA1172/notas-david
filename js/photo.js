// Gira fotos 90° a la derecha. En JPG solo cambia la marca de orientación, así que
// la foto no pierde calidad, fecha ni lugar. En el resto se vuelve a dibujar.
const NEXT = [0, 6, 7, 8, 5, 2, 3, 4, 1]; // orientación EXIF -> la misma, girada a la derecha
const TAG = 0x0112;

export const canTurn = (mime) => /^image\/(jpe?g|png|webp|hei[cf]|avif)$/i.test(mime);

// Dónde está la marca: { at, little } si existe; { insert } si se puede añadir; null si no conviene tocarlo.
function findMark(v) {
  let p = 2, insert = 2;
  while (p + 4 <= v.byteLength && v.getUint8(p) === 0xff) {
    const kind = v.getUint8(p + 1), size = v.getUint16(p + 2);
    if (kind === 0xda || kind === 0xd9) break;
    if (kind === 0xe0 && p === 2) insert = p + 2 + size;
    if (kind === 0xe1 && v.getUint32(p + 4) === 0x45786966) { // «Exif»
      const t = p + 10, little = v.getUint16(t) === 0x4949;
      const dir = t + v.getUint32(t + 4, little), count = v.getUint16(dir, little);
      for (let i = 0; i < count; i++) {
        const e = dir + 2 + i * 12;
        if (v.getUint16(e, little) === TAG) return { at: e + 8, little };
      }
      return null;
    }
    p += 2 + size;
  }
  return { insert };
}

function turnJpeg(buf) {
  const v = new DataView(buf.slice(0));
  const mark = findMark(v);
  if (!mark) return null;
  if (mark.at) {
    const now = v.getUint16(mark.at, mark.little);
    v.setUint16(mark.at, NEXT[now] || 6, mark.little);
    return new Blob([v.buffer], { type: 'image/jpeg' });
  }
  const exif = new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0,
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  return new Blob([buf.slice(0, mark.insert), exif, buf.slice(mark.insert)], { type: 'image/jpeg' });
}

async function redraw(blob) {
  const bmp = await createImageBitmap(blob);
  // algunos iPad no admiten lienzos de más de 16 millones de puntos
  const k = Math.min(1, Math.sqrt(16e6 / (bmp.width * bmp.height)));
  const w = Math.round(bmp.width * k), hgt = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = hgt; c.height = w;
  const x = c.getContext('2d');
  x.translate(hgt, 0); x.rotate(Math.PI / 2);
  x.drawImage(bmp, 0, 0, w, hgt);
  const type = /png|webp/.test(blob.type) ? blob.type : 'image/jpeg';
  const out = await new Promise((r) => c.toBlob(r, type, 0.95));
  if (!out) throw new Error('sin lienzo');
  return out;
}

export async function turn(blob) {
  const buf = await blob.arrayBuffer(), b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xd8) {
    let out = null;
    try { out = turnJpeg(buf); } catch { /* marca rara: se vuelve a dibujar */ }
    if (out) return out;
  }
  return redraw(blob);
}

export function fromDataUrl(url) {
  const [head, data] = url.split(',');
  return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: head.slice(5).split(';')[0] });
}
export const toDataUrl = (blob) => new Promise((ok, ko) => {
  const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(blob);
});
