import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/store.js';
import { sync, savePdf, _setToken } from '../src/drive.js';
import { esempio } from './esempio.js';

const memoria = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

// Drive finto: solo le chiamate REST che usa drive.js.
function fakeDrive() {
  const files = new Map(); let n = 0;
  const fetch = async (url, opt = {}) => {
    const u = new URL(url), m = opt.method || 'GET';
    assert.equal(opt.headers.Authorization, 'Bearer T');
    const json = b => ({ ok: true, status: 200, json: async () => b, text: async () => JSON.stringify(b) });
    if (u.pathname === '/drive/v3/files' && m === 'GET') {
      const q = u.searchParams.get('q');
      const name = q.match(/name = '([^']+)'/)?.[1], parent = q.match(/'([^']+)' in parents/)?.[1];
      return json({ files: [...files.values()].filter(f => (!name || f.name === name) && (!parent || f.parents?.includes(parent))).map(({ id, name }) => ({ id, name })) });
    }
    if (u.pathname === '/drive/v3/files' && m === 'POST') { const meta = JSON.parse(opt.body); const f = { id: 'f' + ++n, ...meta, body: null }; files.set(f.id, f); return json({ id: f.id }); }
    const up = u.pathname.match(/^\/upload\/drive\/v3\/files(?:\/(\w+))?$/);
    if (up && m === 'POST') { const meta = JSON.parse(await opt.body.get('metadata').text()); const f = { id: 'f' + ++n, ...meta, body: await opt.body.get('file').text() }; files.set(f.id, f); return json({ id: f.id }); }
    if (up && m === 'PATCH') { files.get(up[1]).body = await opt.body.text(); return json({ id: up[1] }); }
    const get = u.pathname.match(/^\/drive\/v3\/files\/(\w+)$/);
    if (get && u.searchParams.get('alt') === 'media') return { ok: true, status: 200, text: async () => files.get(get[1]).body };
    throw new Error(`chiamata inattesa ${m} ${url}`);
  };
  return { files, fetch };
}

let drive;
beforeEach(() => {
  globalThis.localStorage = memoria();
  drive = fakeDrive();
  globalThis.fetch = drive.fetch;
  _setToken('T');
});

test('due dispositivi si scambiano lo storico tramite Drive', async () => {
  const id = store.saveReport(esempio());
  await sync();
  const [cartella] = [...drive.files.values()].filter(f => f.mimeType === 'application/vnd.google-apps.folder');
  assert.equal(cartella.name, 'Referti arbitrali');
  const json = [...drive.files.values()].find(f => f.name === 'referti.json');
  assert.deepEqual(json.parents, [cartella.id]);

  globalThis.localStorage = memoria(); // secondo telefono, stesso account Google
  const r = await sync();
  assert.equal(r.aggiunti, 1);
  assert.equal(store.getReport(id).gara.casa, 'Casa');
  assert.equal([...drive.files.values()].filter(f => f.name === 'referti.json').length, 1, 'non duplica il file');
});

test('il PDF va nella cartella e un nuovo PDF della stessa gara lo sostituisce', async () => {
  await savePdf(new Blob(['%PDF-1']), 'Referto_A.pdf');
  await savePdf(new Blob(['%PDF-2']), 'Referto_A.pdf');
  const pdf = [...drive.files.values()].filter(f => f.name === 'Referto_A.pdf');
  assert.equal(pdf.length, 1);
  assert.equal(pdf[0].body, '%PDF-2');
});

test('errore di Drive: messaggio comprensibile con il motivo', async () => {
  const err = reason => async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'boh', errors: [{ reason }] } }) });
  globalThis.fetch = err('accessNotConfigured');
  await assert.rejects(sync(), /Google Drive API non è abilitata/);
  globalThis.fetch = err('insufficientPermissions');
  await assert.rejects(sync(), /permesso.*Drive/i);
  globalThis.fetch = err('altro');
  await assert.rejects(sync(), /\(403: altro\)/);
});
