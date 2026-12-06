import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyState, newMatch, pairsFor, pagesToPrint, validate, matchState, mailInvio } from '../src/cells.js';
import { renderPdf, fileName } from '../src/pdf.js';
import './fonts.js';

function triangolare() {
  const s = emptyState();
  s.arbitro = { nome: 'Mario', cognome: 'Rossi', telefono: '', email: '', tessera: '123456', comitato: 'Comitato Regionale Veneto' };
  s.gara = { ...s.gara, data: '2026-12-06', campionato: 'UNDER 14' };
  s.multi = true;
  s.squadre = ['Paese', 'Monti', 'Lago'];
  s.incontri = [newMatch(0, 1), ...pairsFor(2).map(([a, b]) => newMatch(a, b))];
  s.incontri[0].punti = [{ squadra: 1, tempo: 1, tipo: 'meta' }, { squadra: 1, tempo: 1, tipo: 'meta' }];
  s.incontri[1].punti = [{ squadra: 2, tempo: 2, tipo: 'drop' }];
  s.incontri[1].gialli = [{ squadra: 1, cognome: 'Neri', maglia: '7', tempo: '1', minuto: '3' }];
  return s;
}

test('abbinamenti tutti contro tutti: A–B, B–C, A–C', () => {
  const s = triangolare();
  assert.deepEqual(s.incontri.map(m => [m.casa, m.ospite]), [[0, 1], [1, 2], [0, 2]]);
  const quattro = [[0, 1], ...pairsFor(2), ...pairsFor(3)];
  assert.equal(new Set(quattro.map(p => p.join())).size, 6);
});

test('un MOD A e un cartellino per incontro, MOD C solo dove serve, numerazione continua', () => {
  const s = triangolare();
  const p = pagesToPrint(s);
  const fogli = p.filter(Array.isArray).map(([f]) => f);
  assert.deepEqual(fogli, ['Mail', 'MOD A', 'MOD A', 'MOD A', 'MOD C', 'MOD D', 'CARTELLINO', 'CARTELLINO', 'CARTELLINO']);
  const fogliPdf = p.filter(Array.isArray);
  const modA = fogliPdf.filter(([f]) => f === 'MOD A').map(([, c]) => c);
  assert.deepEqual(modA.map(c => [c['MOD A!C12'], c['MOD A!L12'], c['MOD A!Q12'], c['MOD A!Z12']]),
    [['Paese', '10', 'Monti', '0'], ['Monti', '0', 'Lago', '3'], ['Paese', '0', 'Lago', '0']]);
  const mail = fogliPdf[0][1];
  assert.equal(mail['Mail!J13'], '9'); // pagine totali
  assert.equal(mail['Mail!C17'], 'UNDER 14: Paese   -   Monti   -   Lago');
  const cart = fogliPdf.filter(([f]) => f === 'CARTELLINO').map(([, c]) => c['CARTELLINO!AK49']);
  assert.deepEqual(cart, ['7', '8', '9']); // pagine reali dei cartellini
  assert.equal(fogliPdf.find(([f]) => f === 'MOD C')[1]['MOD C!B53'], '5');
  assert.equal(fogliPdf.find(([f]) => f === 'MOD D')[1]['MOD D!C47'], '6');
});

test('errori indicati per incontro', () => {
  const s = triangolare();
  s.incontri[2].gialli = Array.from({ length: 9 }, () => ({ squadra: 1, tempo: 1 }));
  assert.ok(validate(s).some(e => e.startsWith('Incontro 3 (Paese–Lago): Troppi cartellini gialli')));
  assert.deepEqual(validate(triangolare()), []);
  assert.equal(matchState(s, 1).gara.ospite, 'Lago');
});

test('PDF del triangolare', async () => {
  const s = triangolare();
  const fields = JSON.parse(readFileSync(new URL('../src/fields.json', import.meta.url)));
  const template = readFileSync(new URL('../template/referto-vuoto.pdf', import.meta.url));
  const out = await renderPdf(null, fields, template, pagesToPrint(s), { B: [], DAA: [], DAE: [], DOC: [] });
  const p = join(mkdtempSync(join(tmpdir(), 'tri-')), 'o.pdf');
  writeFileSync(p, out);
  assert.match(execFileSync('pdfinfo', [p]).toString(), /Pages:\s+9/);
  const testo = n => execFileSync('pdftotext', ['-layout', '-f', String(n), '-l', String(n), p, '-']).toString();
  assert.match(testo(3), /Monti[\s\S]*Lago/);
  assert.equal(fileName(s), 'Referto_2026-12-06_Paese-Monti-Lago.pdf');
});

test('numeri di pagina a due cifre interi nelle caselle strette del cartellino', async () => {
  const { layoutText } = await import('../src/pdf.js');
  const fields = JSON.parse(readFileSync(new URL('../src/fields.json', import.meta.url)));
  for (const [k, v] of [['CARTELLINO!AK49', '10'], ['CARTELLINO!AM49', '11'], ['MOD C!B53', '12']]) {
    const l = layoutText(v, fields[k]).lines[0];
    assert.equal(l.text, v, k);
    assert.ok(l.x > fields[k].x - 3 && l.x + l.width < fields[k].x + fields[k].w + 3, `${k} resta vicino alla casella`);
  }
});

test('mail di invio del triangolare: data e squadre nell\'oggetto', () => {
  assert.equal(mailInvio(triangolare()).oggetto, 'Referto 06/12/2026 - UNDER 14: Paese - Monti - Lago');
});
