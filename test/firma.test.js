import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderPdf } from '../src/pdf.js';
import { toCells, sheetsToPrint } from '../src/cells.js';
import { inchiostro } from '../src/allegati.js';
import { esempio } from './esempio.js';
import './fonts.js';

const fields = JSON.parse(readFileSync(new URL('../src/fields.json', import.meta.url)));
const template = readFileSync(new URL('../template/referto-vuoto.pdf', import.meta.url));
const firma = readFileSync(new URL('./fixtures/firma.png', import.meta.url));

test('la firma compare in ogni modulo con riquadro firma, non nella Mail', async () => {
  const s = esempio();
  s.mail.fogli = { B: 0, DAA: 0, DAE: 0, DOC: 0 };
  const sheets = sheetsToPrint(s);
  const out = await renderPdf(toCells(s), fields, template, sheets, { B: [], DAA: [], DAE: [], DOC: [] }, firma);
  const p = join(mkdtempSync(join(tmpdir(), 'firma-')), 'o.pdf');
  writeFileSync(p, out);
  const pagine = execFileSync('pdfimages', ['-list', p]).toString().split('\n').slice(2).filter(Boolean).map(l => +l.trim().split(/\s+/)[0]);
  const attese = sheets.filter(x => !x.startsWith('allegati:')).map((x, i) => [x, i + 1]).filter(([x]) => ['MOD A', 'MOD C', 'MOD C1', 'MOD D', 'CARTELLINO'].includes(x)).map(([, n]) => n);
  assert.ok(attese.length >= 3);
  assert.deepEqual([...new Set(pagine)], attese);
});

test('senza firma nessuna immagine', async () => {
  const s = esempio();
  s.mail.fogli = { B: 0, DAA: 0, DAE: 0, DOC: 0 };
  const out = await renderPdf(toCells(s), fields, template, sheetsToPrint(s), { B: [], DAA: [], DAE: [], DOC: [] });
  const p = join(mkdtempSync(join(tmpdir(), 'firma-')), 'o.pdf');
  writeFileSync(p, out);
  assert.equal(execFileSync('pdfimages', ['-list', p]).toString().split('\n').slice(2).filter(Boolean).length, 0);
});

test('inchiostro: foglio grigio in ombra trasparente, tratto scuro opaco e ritagliato', () => {
  const w = 10, h = 6, px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([170, 170, 165, 255], 4 * i); // foglio in ombra
  for (let x = 2; x < 7; x++) px.set([20, 30, 90, 255], 4 * (3 * w + x)); // penna blu sulla riga 3
  assert.deepEqual(inchiostro(px, w, h), { x0: 2, y0: 3, x1: 6, y1: 3 });
  assert.equal(px[3], 0);
  assert.equal(px[4 * (3 * w + 4) + 3], 255);
  const bianco = new Uint8ClampedArray(16).fill(255);
  assert.equal(inchiostro(bianco, 2, 2), null);
});
