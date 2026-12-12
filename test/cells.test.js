import test from 'node:test';
import assert from 'node:assert/strict';
import { toCells, sheetsToPrint, score, validate, emptyState, mailInvio } from '../src/cells.js';
import { esempio } from './esempio.js';


test('punteggio', () => {
  const s = esempio();
  assert.equal(score(s)[1].tot, 12);
  assert.equal(score(s)[2].tot, 5);
  const c = toCells(s);
  assert.equal(c['MOD A!L12'], '12');
  assert.equal(c['MOD A!Z12'], '5');
  assert.equal(c['MOD A!G15'], '2');
  assert.equal(c['MOD A!U16'], '1');
});

test('caselle del cartellino riempite riga per riga', () => {
  const c = toCells(esempio());
  assert.equal(c['CARTELLINO!A9'], 'X'); // anche se un vecchio referto ha il minuto, si stampa solo la X
  assert.equal(c['CARTELLINO!B9'], 'X');
  assert.equal(c['CARTELLINO!A12'], 'X');
  assert.equal(c['CARTELLINO!H32'], 'X');
});

test('intestazioni e firme', () => {
  const c = toCells(esempio());
  assert.equal(c['Mail!C17'], 'SERIE B: Casa   -   Ospite');
  assert.equal(c['Mail!H12'], 'COMITATO REGIONALE VENETO Ufficio del Giudice Sportivo');
  assert.equal(c['Mail!H4'], 'Via Sile 17');
  assert.equal(c['MOD A!S43'], 'Rossi Mario');
  assert.equal(c['MOD A!D7'], 'Mario Rossi');
  assert.equal(c['MOD A!V1'], '29/11/2026');
});

test('fogli e numerazione con un giallo', () => {
  const s = esempio();
  const c = toCells(s);
  assert.deepEqual(sheetsToPrint(s), ['Mail', 'MOD A', 'allegati:B', 'MOD C', 'MOD D', 'allegati:DAA', 'CARTELLINO', 'allegati:DAE', 'allegati:DOC']);
  assert.equal(c['Mail!E25'], '1');
  assert.equal(c['Mail!F25'], '0');
  assert.equal(c['Mail!J13'], '8');
  assert.equal(c['MOD C!B53'], '5');
  assert.equal(c['MOD D!C47'], '6');
  assert.equal(c['CARTELLINO!AK49'], '7');
  assert.equal(c['MOD A!J36'], 'X');
  assert.equal(c['MOD A!T36'], ' ');
  // il giallo finisce anche tra gli ammoniti del cartellino (squadra 2, 1° tempo)
  assert.equal(c['CARTELLINO!AB11'], '30');
  assert.equal(c['CARTELLINO!AE11'], '7');
});

test('sostituzione temporanea con riga di rientro', () => {
  const s = esempio();
  s.sostTemp = [{ squadra: 1, tempo: 1, nEsce: '5', esce: 'Bianchi', nEntra: '16', entra: 'Verdi', min: '23', minRientro: '31' }];
  const c = toCells(s);
  assert.deepEqual([c['MOD A!A24'], c['MOD A!B24'], c['MOD A!G24'], c['MOD A!H24'], c['MOD A!M24']], ['5', 'Bianchi', '16', 'Verdi', '1°/23']);
  assert.deepEqual([c['MOD A!A25'], c['MOD A!B25'], c['MOD A!G25'], c['MOD A!H25'], c['MOD A!M25']], ['16', 'Verdi', '5', 'Bianchi', '1°/31']);
  assert.deepEqual([c['CARTELLINO!N4'], c['CARTELLINO!S4'], c['CARTELLINO!X4']], ['23', '5', '16']);
  assert.deepEqual([c['CARTELLINO!N5'], c['CARTELLINO!S5'], c['CARTELLINO!X5']], ['31', '16', '5'], 'rientro: esce chi era entrato');
});

test('rientro nell\'altro tempo e minuti non ancora scritti', () => {
  const s = esempio();
  s.sostTemp = [{ squadra: 2, tempo: 1, nEsce: '5', nEntra: '16', min: '38', tempoRientro: 2, minRientro: '43' }, { squadra: 2, tempo: 2, nEsce: '7', nEntra: '18', min: '', minRientro: '' }];
  const c = toCells(s);
  assert.deepEqual([c['MOD A!AA24'], c['MOD A!AA25'], c['MOD A!AA26'], c['MOD A!AA27']], ['1°/38', '2°/43', '', '']);
  // cartellino: uscita nel 1° tempo, rientro e seconda uscita nel 2°, in ordine di minuto; senza minuto di rientro nessuna riga
  assert.deepEqual([c['CARTELLINO!AB4'], c['CARTELLINO!AG4'], c['CARTELLINO!AL4']], ['38', '5', '16']);
  assert.equal(c['CARTELLINO!AB5'], undefined, 'nessuna riga di rientro senza minuto');
  assert.deepEqual([c['CARTELLINO!AB27'], c['CARTELLINO!AG27'], c['CARTELLINO!AL27']], ['', '7', '18'], 'seconda uscita, minuto vuoto: prima');
  assert.deepEqual([c['CARTELLINO!AB28'], c['CARTELLINO!AG28'], c['CARTELLINO!AL28']], ['43', '16', '5']);
});

test('MOD A deriva le caselle SI dal MOD D', () => {
  const s = esempio();
  s.modD.medico = 'NO';
  s.modD.pubblico = 'Scorretto';
  const c = toCells(s);
  assert.equal(c['MOD A!J37'], 'X');
  assert.equal(c['MOD A!T37'], 'X');
  assert.equal(c['MOD A!J38'], '');
  assert.equal(c['MOD D!V3'], 'X');
  assert.equal(c['MOD D!V6'], 'X');
});

test('stato vuoto: niente #N/A, 1899 o undefined', () => {
  const c = toCells(emptyState());
  for (const [k, v] of Object.entries(c)) {
    assert.equal(typeof v, 'string', k);
    assert.ok(!/#N\/A|1899|undefined|NaN/.test(v), `${k}=${v}`);
  }
  assert.equal(c['MOD A!V1'], '');
  assert.equal(c['Mail!H12'], '');
});

test('validate segnala eventi oltre le caselle disponibili', () => {
  const s = esempio();
  s.punti = Array.from({ length: 16 }, () => ({ squadra: 1, tempo: 1, tipo: 'meta', nota: '' }));
  assert.deepEqual(validate(s), ['Troppe mete per Casa nel 1° tempo (max 15)']);
  s.punti = [];
  s.gialli = Array(9).fill(esempio().gialli[0]);
  assert.ok(validate(s).includes('Troppi cartellini gialli (max 8)'));
  s.gialli = [];
  s.secondiGialli = Array(5).fill({ squadra: 1 });
  s.rossi = Array(6).fill({ squadra: 1 });
  s.tesseratiEspulsi = Array(9).fill({ squadra: 1 });
  s.sostTemp = Array(7).fill({ squadra: 2, tempo: 1 });
  const v = validate(s);
  const r = esempio(); // 3 uscite e 3 rientri nello stesso tempo = 6 righe sul cartellino, che ne ha 5
  r.sostTemp = Array(3).fill({ squadra: 1, tempo: 1, min: '10', tempoRientro: 1, minRientro: '20' });
  assert.ok(validate(r).some(m => /nel 1° tempo sul cartellino \(max 5\)/.test(m)));
  for (const m of ['Troppi secondi gialli (max 4)', 'Troppi cartellini rossi (max 5)', 'Troppi tesserati espulsi (max 8)', 'Troppe sostituzioni temporanee per Ospite (max 6)'])
    assert.ok(v.includes(m), m);
  assert.deepEqual(validate(esempio()), []);
});

test('ogni cella scritta esiste nella mappa dei campi', async () => {
  const { readFileSync } = await import('node:fs');
  const fields = JSON.parse(readFileSync(new URL('../src/fields.json', import.meta.url)));
  const s = esempio();
  s.sostTemp = Array.from({ length: 6 }, (_, i) => ({ squadra: 1 + (i % 2), tempo: 1 + (i % 2), nEsce: '1', esce: 'a', nEntra: '2', entra: 'b', min: '3', minRientro: '4' }));
  s.secondiGialli = [{ squadra: 1, tempo: '2', minuto: '50', maglia: '3' }];
  s.rossi = Array(5).fill({ squadra: 2, tempo: '2', minuto: '70', maglia: '4', motivo: 'm' });
  s.tesseratiEspulsi = Array(8).fill({ squadra: 1, nome: 'x', tessera: '1', tempo: '1', minuto: '2', motivo: 'm' });
  s.sostDef = [{ squadra: 1, tempo: 1, al: '40', esce: '1', entra: '16' }, { squadra: 2, tempo: 2, al: '60', esce: '2', entra: '17' }];
  const missing = Object.keys(toCells(s)).filter(k => !fields[k]);
  assert.deepEqual(missing, []);
});

test('mail di invio: data in testa all\'oggetto, testo con gara e firma', () => {
  const s = esempio();
  const m = mailInvio(s);
  assert.equal(m.oggetto, 'Referto 29/11/2026 - SERIE B: Casa - Ospite');
  assert.match(m.corpo, /^Gentile Giudice Sportivo,/);
  assert.match(m.corpo, /Data: 29\/11\/2026, ore 14:30/);
  assert.match(m.corpo, /Campo: Stadio Comunale, Treviso/);
  assert.match(m.corpo, /Mario Rossi\nArbitro FIR, tessera 123456\nTel\. 333 1234567$/);
  s.gara.data = ''; s.gara.ora = '';
  assert.equal(mailInvio(s).oggetto, 'Referto SERIE B: Casa - Ospite');
  assert.doesNotMatch(mailInvio(s).corpo, /Data:/);
});

test('U14: trasformazione da 3 punti, sul cartellino resta una X tra le trasformazioni', () => {
  const s = esempio();
  const prima = score(s)[1];
  s.punti.push({ squadra: 1, tempo: 2, tipo: 'trasf', valore: 3 });
  const sc = score(s)[1];
  assert.equal(sc.tot, prima.tot + 3);
  assert.equal(sc.trasf[1], prima.trasf[1] + 1);
  const c = toCells(s);
  assert.equal(c['MOD A!I17'], String(prima.trasf[0] + prima.trasf[1] + 1));
  assert.equal(c['MOD A!I19'], String(prima.pt.trasf + 3));
  assert.equal(c['CARTELLINO!A35'], 'X'); // prima casella trasformazioni del 2° tempo
});
