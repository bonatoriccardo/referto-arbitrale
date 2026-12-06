// Allegati (foto e PDF dei documenti cartacei) in IndexedDB: le foto sono troppo pesanti per localStorage.
import { uid } from './store.js';
const DB = 'referti-allegati', STORE = 'allegati';
export const CATEGORIE = { B: 'MOD B (elenchi giocatori)', DAA: 'MOD D integrativo assistente', DAE: 'DAE', DOC: 'Altri documenti' };

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('report', 'reportId');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out.result ?? out);
    t.onerror = () => rej(t.error);
  });
}

/** Foto -> JPEG max 1600 px, con effetto scansione (bianco e nero, più contrasto) se richiesto. */
export async function processImage(file, scan) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d');
  if (scan) ctx.filter = 'grayscale(1) contrast(1.4)';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
  return new Uint8Array(await blob.arrayBuffer());
}

export async function addAttachment(reportId, categoria, file, scan = true) {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const bytes = isPdf ? new Uint8Array(await file.arrayBuffer()) : await processImage(file, scan);
  const a = { id: uid(), reportId, categoria, nome: file.name || 'foto.jpg', tipo: isPdf ? 'application/pdf' : 'image/jpeg', bytes, creato: Date.now() };
  await tx('readwrite', s => s.put(a));
  return a;
}

export async function listAttachments(reportId) {
  if (!reportId) return []; // getAll(undefined) restituirebbe gli allegati di tutti i referti
  const all = await tx('readonly', s => s.index('report').getAll(reportId));
  return all.sort((a, b) => a.creato - b.creato);
}

export const removeAttachment = id => tx('readwrite', s => s.delete(id));

export async function removeAll(reportId) {
  for (const a of await listAttachments(reportId)) await removeAttachment(a.id);
}

/** Sposta un allegato prima del precedente della stessa categoria (scambia gli ordini). */
export async function moveUp(reportId, id) {
  const list = await listAttachments(reportId);
  const i = list.findIndex(a => a.id === id);
  const prev = list.slice(0, i).reverse().find(a => a.categoria === list[i].categoria);
  if (!prev) return;
  [list[i].creato, prev.creato] = [prev.creato, list[i].creato];
  await tx('readwrite', s => { s.put(list[i]); s.put(prev); return {}; });
}

export function byCategory(list) {
  const out = { B: [], DAA: [], DAE: [], DOC: [] };
  for (const a of list) out[a.categoria]?.push(a);
  return out;
}

/** Firma fotografata: lo sfondo (il foglio, anche se in ombra) diventa trasparente, resta l'inchiostro.
 *  Modifica i pixel RGBA sul posto e restituisce il riquadro dell'inchiostro, o null se non c'è. */
export function inchiostro(px, w, h) {
  const lum = i => 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  // Colore del foglio zona per zona (il 10% più chiaro di ogni riquadro di 32 px), così ombre e vignettatura spariscono.
  const T = 32, tw = Math.ceil(w / T), th = Math.ceil(h / T), tile = [];
  for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
    const v = [];
    for (let y = ty * T; y < Math.min(h, ty * T + T); y++) for (let x = tx * T; x < Math.min(w, tx * T + T); x++) v.push(lum(4 * (y * w + x)));
    v.sort((p, q) => p - q);
    tile.push(v[Math.floor(v.length * 0.9)]);
  }
  // il massimo coi riquadri vicini: un riquadro pieno d'inchiostro non diventa "foglio"
  const bg = tile.map((_, k) => {
    const tx = k % tw, ty = (k / tw) | 0;
    let m = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < tw && y < th) m = Math.max(m, tile[y * tw + x]);
    }
    return m;
  });
  let box = null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (y * w + x), f = bg[((y / T) | 0) * tw + ((x / T) | 0)], t1 = f * 0.8, t0 = f * 0.45;
    const a = Math.round(255 * Math.min(1, Math.max(0, (t1 - lum(i)) / (t1 - t0))));
    px[i + 3] = a;
    if (a < 64) continue;
    box = box ? { x0: Math.min(box.x0, x), y0: Math.min(box.y0, y), x1: Math.max(box.x1, x), y1: Math.max(box.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
  }
  return box;
}

/** Foto o scansione della firma -> PNG trasparente ritagliato sull'inchiostro (max 800 px). */
export async function processFirma(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const b = inchiostro(img.data, c.width, c.height);
  if (!b) throw new Error('Non trovo la firma nella foto: firma con una penna scura su un foglio bianco.');
  ctx.putImageData(img, 0, 0);
  const m = 4, x = Math.max(0, b.x0 - m), y = Math.max(0, b.y0 - m), w = Math.min(c.width, b.x1 + m) - x, h = Math.min(c.height, b.y1 + m) - y;
  const s = Math.min(1, 800 / w);
  const out = Object.assign(document.createElement('canvas'), { width: Math.round(w * s), height: Math.round(h * s) });
  out.getContext('2d').drawImage(c, x, y, w, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}
