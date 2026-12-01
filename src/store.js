// Storico dei referti e profilo arbitro, solo su questo dispositivo.
import { emptyState, score } from './cells.js';

const KEY = 'referti.v1';
// randomUUID esiste solo su https: fallback per aperture da file o http locale.
export const uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

function read() {
  let db;
  try { db = JSON.parse(globalThis.localStorage.getItem(KEY)); } catch { /* storico illeggibile: si riparte vuoti */ }
  db ||= { profilo: null, referti: {} };
  db.eliminati ||= {}; // id -> data eliminazione, perché la sincronizzazione non faccia ricomparire i referti eliminati
  return db;
}
function write(db) {
  try { globalThis.localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { return false; }
}

export function available() {
  try { globalThis.localStorage.setItem(KEY + '.test', '1'); globalThis.localStorage.removeItem?.(KEY + '.test'); return true; } catch { return false; }
}

export const loadProfile = () => read().profilo;
export function saveProfile(arbitro) { const db = read(); db.profilo = arbitro; write(db); }

export function listReports() {
  return Object.values(read().referti).map(r => {
    const sc = score(r);
    return { id: r.id, data: r.gara.data, casa: r.gara.casa, ospite: r.gara.ospite, campionato: r.gara.campionato,
      punteggio: `${sc[1].tot} - ${sc[2].tot}`, stato: r.inviato ? 'inviato' : 'bozza', aggiornato: r.aggiornato };
  }).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.aggiornato || '').localeCompare(a.aggiornato || ''));
}

export const getReport = id => structuredClone(read().referti[id] ?? null);

export function saveReport(state) {
  const db = read();
  const r = { ...structuredClone(state), id: state.id || uid(), aggiornato: new Date().toISOString() };
  db.referti[r.id] = r;
  write(db);
  return r.id;
}

export function deleteReport(id) { const db = read(); delete db.referti[id]; db.eliminati[id] = new Date().toISOString(); write(db); }

export function markSent(id) {
  const db = read();
  if (db.referti[id]) { db.referti[id].inviato = true; db.referti[id].aggiornato = new Date().toISOString(); write(db); }
}

/** Nuovo referto dalla stessa gara: stesse squadre, campionato e team arbitrale, eventi e data vuoti. */
export function duplicateReport(id) {
  const src = read().referti[id];
  const s = emptyState();
  s.arbitro = src.arbitro;
  s.gara = { ...src.gara, data: '', ora: '' };
  s.team = src.team;
  return saveReport(s);
}

export const exportBackup = () => JSON.stringify({ versione: 1, ...read() }, null, 1);

export function importBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('File di backup non valido'); }
  if (!data || typeof data.referti !== 'object') throw new Error('File di backup non valido');
  const db = read();
  let aggiunti = 0, aggiornati = 0;
  for (const [id, quando] of Object.entries(data.eliminati || {})) {
    if (typeof quando !== 'string') continue;
    if (quando > (db.eliminati[id] || '')) db.eliminati[id] = quando;
    if (db.referti[id] && (db.referti[id].aggiornato || '') <= quando) delete db.referti[id];
  }
  for (const [id, r] of Object.entries(data.referti)) {
    if (db.eliminati[id] && (r?.aggiornato || '') <= db.eliminati[id]) continue; // eliminato dopo l'ultima modifica
    if (!r || typeof r !== 'object' || !r.gara || typeof r.gara !== 'object') continue; // voce malformata: non deve rompere lo storico
    r.id = id;
    const cur = db.referti[id];
    if (!cur) { db.referti[id] = r; aggiunti++; }
    else if ((r.aggiornato || '') > (cur.aggiornato || '')) { db.referti[id] = r; aggiornati++; }
  }
  if (!db.profilo && data.profilo) db.profilo = data.profilo;
  write(db);
  return { aggiunti, aggiornati };
}
