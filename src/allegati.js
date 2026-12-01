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
