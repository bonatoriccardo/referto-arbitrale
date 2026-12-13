import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from '../vendor/pdf-lib.esm.min.js';
import { renderPdf, countPages, fileName, layoutText } from '../src/pdf.js';
import { toCells, sheetsToPrint } from '../src/cells.js';
import { esempio } from './esempio.js';
import './fonts.js';

const fields = JSON.parse(readFileSync(new URL('../src/fields.json', import.meta.url)));
const template = readFileSync(new URL('../template/referto-vuoto.pdf', import.meta.url));
const fx = n => ({ nome: n, tipo: n.endsWith('.pdf') ? 'application/pdf' : n.endsWith('.png') ? 'image/png' : 'image/jpeg', bytes: readFileSync(new URL(`./fixtures/${n}`, import.meta.url)) });
const dir = mkdtempSync(join(tmpdir(), 'referto-'));
const pdftext = (bytes, page) => { const p = join(dir, 'o.pdf'); writeFileSync(p, bytes); return execFileSync('pdftotext', ['-layout', '-f', String(page), '-l', String(page), p, '-']).toString(); };
const pages = bytes => { const p = join(dir, 'o.pdf'); writeFileSync(p, bytes); return +/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [p]).toString())[1]; };
const vuoti = { B: [], DAA: [], DAE: [], DOC: [] };

test('5 pagine nell\'ordine della numerazione', async () => {
  const s = esempio();
  s.mail.fogli = { B: 0, DAA: 0, DAE: 0, DOC: 0 };
  const out = await renderPdf(toCells(s), fields, template, sheetsToPrint(s), vuoti);
  assert.equal(pages(out), 5);
  assert.match(pdftext(out, 1), /MAIL/);
  assert.match(pdftext(out, 2), /REFERTO/);
  assert.match(pdftext(out, 2), /Rossi Mario/);
  assert.match(pdftext(out, 2), /\b12\b/);
  assert.match(pdftext(out, 3), /CARTELLINO GIALLO/);
  assert.match(pdftext(out, 5), /COMITATO NAZIONALE ARBITRI/);
});

test('allegati nelle posizioni giuste e contati', async () => {
  const s = esempio();
  const allegati = { B: [fx('orizzontale.jpg'), fx('verticale.png')], DAA: [], DAE: [], DOC: [fx('certificato.pdf')] };
  s.mail.fogli = await countPages(allegati);
  assert.deepEqual(s.mail.fogli, { B: 2, DAA: 0, DAE: 0, DOC: 2 });
  const c = toCells(s);
  assert.equal(c['Mail!D25'], '2'); assert.equal(c['Mail!L25'], '2'); assert.equal(c['MOD A!AB37'], 'X');
  const out = await renderPdf(c, fields, template, sheetsToPrint(s), allegati);
  assert.equal(pages(out), 9);
  assert.match(pdftext(out, 3), /^\s*$/); // pagina 3 = foto MOD B (solo immagine)
  assert.match(pdftext(out, 5), /CARTELLINO GIALLO/);
});

test('allegati su pagine A4 (orizzontale per foto orizzontali, scansioni grandi rimpicciolite)', async () => {
  const big = await PDFDocument.create();
  big.addPage([1750, 2640]).drawText('SCANSIONE', { x: 100, y: 2500, size: 80 });
  const s = esempio();
  const allegati = { B: [fx('orizzontale.jpg'), fx('verticale.png')], DAA: [], DAE: [], DOC: [{ nome: 'scan.pdf', tipo: 'application/pdf', bytes: await big.save() }] };
  s.mail.fogli = await countPages(allegati);
  const out = await renderPdf(toCells(s), fields, template, sheetsToPrint(s), allegati);
  const p = join(dir, 'o.pdf'); writeFileSync(p, out);
  const sizes = [...execFileSync('pdfinfo', ['-f', '1', '-l', '99', p]).toString().matchAll(/Page\s+\d+ size:\s+([\d.]+) x ([\d.]+)/g)].map(m => [Math.round(m[1]), Math.round(m[2])]);
  const a4 = [595, 842], land = [842, 595];
  assert.deepEqual(sizes, [a4, a4, land, a4, a4, a4, a4, a4]);
  const last = sizes.length;
  assert.match(pdftext(out, last), /SCANSIONE/);
});

test('allegato non leggibile: errore chiaro', async () => {
  const s = esempio();
  await assert.rejects(renderPdf(toCells(s), fields, template, sheetsToPrint(s), { ...vuoti, DOC: [fx('rotto.pdf')] }), /Allegato non leggibile: rotto\.pdf/);
});

test('testo lungo resta dentro il riquadro', () => {
  const box = fields['MOD D!A14'];
  const testo = 'Durante il secondo tempo un sostenitore della squadra ospite ha lanciato oggetti in campo. '.repeat(25);
  const { size, lines } = layoutText(testo, box);
  assert.ok(size >= 6 && size <= box.size);
  for (const l of lines) {
    assert.ok(l.x >= box.x && l.x + l.width <= box.x + box.w + 0.5, 'x');
    assert.ok(l.y >= box.y && l.y + size <= box.y + box.h + 0.5, 'y');
  }
  const cella = layoutText('Società Sportiva Dilettantistica Rugby Club Nome Lunghissimo', fields['MOD A!C12']);
  assert.ok(cella.lines.every(l => l.x + l.width <= fields['MOD A!C12'].x + fields['MOD A!C12'].w + 0.5));
});

test('accenti e apostrofi', async () => {
  const s = esempio();
  s.arbitro.cognome = 'D’Angelo'; s.arbitro.nome = 'Niccolò';
  s.gara.casa = 'Città 🏉';
  const out = await renderPdf(toCells(s), fields, template, sheetsToPrint(s), vuoti);
  assert.match(pdftext(out, 2), /D.Angelo Niccolò/);
  assert.match(pdftext(out, 2), /Città/);
});

test('nome file', () => {
  assert.equal(fileName(esempio()), 'Referto_2026-11-29_Casa-Ospite.pdf');
});

test('nomi stranieri stampati con le loro lettere, emoji scartate', () => {
  const { lines } = layoutText('Kovačić Łukasz Đorđević Straße Søren 🏉', fields['MOD C!C4']);
  assert.equal(lines.map(l => l.text).join(' '), 'Kovačić Łukasz Đorđević Straße Søren');
});

test('corpo e grassetto della cella Excel', () => {
  const box = fields['MOD A!D7'];
  assert.equal(box.size, 11); assert.equal(box.bold, true);
  const r = layoutText('Mario Rossi', box);
  assert.equal(r.size, 11); assert.equal(r.bold, true);
});

test('overflowFields segnala il testo che non entra nel riquadro', async () => {
  const { overflowFields } = await import('../src/pdf.js');
  const s = esempio();
  assert.deepEqual(overflowFields(toCells(s), fields), []);
  s.gara.campionato = 'SERIE A ELITE MASCHILE';
  s.gara.casa = 'Rugby Città di Castelfranco Veneto ASD Società Sportiva Dilettantistica';
  s.gara.ospite = "Unione Rugby L'Aquila Sportiva Associazione Dilettantistica";
  const over = overflowFields(toCells(s), fields);
  assert.ok(!over.includes('MOD D!E1'), 'la riga GARA del MOD D va a capo invece di tagliare');
  assert.ok(over.includes('MOD A!E22'), 'il nome lunghissimo nella cella stretta viene segnalato');
});
