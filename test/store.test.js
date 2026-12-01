import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/store.js';
import { esempio } from './esempio.js';

const memoria = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
beforeEach(() => { globalThis.localStorage = memoria(); });

test('salva e rilegge un referto', () => {
  const id = store.saveReport(esempio());
  const r = store.getReport(id);
  assert.equal(r.id, id);
  assert.equal(r.gara.casa, 'Casa');
});

test('elenco ordinato per data gara, più recente prima', () => {
  const a = esempio(); a.gara.data = '2026-10-01';
  const b = esempio(); b.gara.data = '2026-11-15'; b.gara.casa = 'Altra';
  store.saveReport(a); store.saveReport(b);
  const l = store.listReports();
  assert.deepEqual(l.map(r => r.data), ['2026-11-15', '2026-10-01']);
  assert.equal(l[0].casa, 'Altra');
  assert.equal(l[0].stato, 'bozza');
  assert.equal(l[1].punteggio, '12 - 5');
});

test('duplica tiene gara e squadre, svuota gli eventi', () => {
  const id = store.saveReport(esempio());
  const copia = store.getReport(store.duplicateReport(id));
  assert.notEqual(copia.id, id);
  assert.equal(copia.gara.casa, 'Casa');
  assert.equal(copia.gara.data, '');
  assert.deepEqual(copia.punti, []);
  assert.deepEqual(copia.gialli, []);
});

test('elimina e segna inviato', () => {
  const id = store.saveReport(esempio());
  store.markSent(id);
  assert.equal(store.listReports()[0].stato, 'inviato');
  store.deleteReport(id);
  assert.deepEqual(store.listReports(), []);
});

test('profilo arbitro', () => {
  store.saveProfile({ nome: 'Mario' });
  assert.equal(store.loadProfile().nome, 'Mario');
});

test('backup: esporta e reimporta, vince il più recente', async () => {
  store.saveProfile({ nome: 'Mario' });
  const id = store.saveReport(esempio());
  const backup = store.exportBackup();
  globalThis.localStorage = memoria();
  assert.deepEqual(store.importBackup(backup), { aggiunti: 1, aggiornati: 0 });
  assert.equal(store.loadProfile().nome, 'Mario');
  const r = store.getReport(id); r.gara.casa = 'Nuovo'; store.saveReport(r);
  const vecchio = JSON.parse(backup); vecchio.referti[id].aggiornato = '2000-01-01T00:00:00.000Z';
  assert.deepEqual(store.importBackup(JSON.stringify(vecchio)), { aggiunti: 0, aggiornati: 0 });
  assert.equal(store.getReport(id).gara.casa, 'Nuovo');
  assert.throws(() => store.importBackup('non json'), /File di backup non valido/);
});

test('localStorage non disponibile: nessuna eccezione', () => {
  globalThis.localStorage = { getItem() { throw new Error('bloccato'); }, setItem() { throw new Error('bloccato'); } };
  assert.equal(store.available(), false);
  assert.deepEqual(store.listReports(), []);
  assert.doesNotThrow(() => store.saveReport(esempio()));
});

test('import scarta referti malformati e forza id = chiave', () => {
  const bad = JSON.stringify({ referti: { a: { gara: null }, b: 5, c: { ...esempio(), id: 'altro' } } });
  assert.deepEqual(store.importBackup(bad), { aggiunti: 1, aggiornati: 0 });
  assert.equal(store.getReport('c').id, 'c');
  assert.doesNotThrow(() => store.listReports());
});

test('un referto eliminato non ricompare importando un backup più vecchio', () => {
  const id = store.saveReport(esempio());
  const backup = store.exportBackup();
  store.deleteReport(id);
  assert.deepEqual(store.importBackup(backup), { aggiunti: 0, aggiornati: 0 });
  assert.deepEqual(store.listReports(), []);
  // e l'eliminazione viaggia nel backup verso l'altro dispositivo
  const dopo = store.exportBackup();
  globalThis.localStorage = memoria();
  store.importBackup(backup);
  store.importBackup(dopo);
  assert.deepEqual(store.listReports(), []);
});
