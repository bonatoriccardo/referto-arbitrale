import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codifica, decodifica, qrSvg } from '../src/passaggio.js';

// Partita piena: 28 segnature, 16 cambi, 4 temporanee, 5 cartellini. Deve stare in un QR leggibile da schermo.
const r = { tempi: [{ inizio: '15:30', fine: '16:12' }, { inizio: '16:25', fine: '17:08' }], punti: [], sostTemp: [], sostDef: [], gialli: [], secondiGialli: [], rossi: [] };
for (let i = 0; i < 28; i++) r.punti.push({ squadra: 1 + i % 2, tempo: 1 + (i % 4 > 1), tipo: ['meta', 'trasf', 'puniz'][i % 3] });
for (let i = 0; i < 16; i++) r.sostDef.push({ squadra: 1 + i % 2, tempo: 2, al: String(41 + i), esce: String(1 + i), entra: String(16 + (i % 8)) });
for (let i = 0; i < 4; i++) r.sostTemp.push({ squadra: 1 + i % 2, tempo: 1, nEsce: '1', esce: '', nEntra: '17', entra: '', min: '12', tempoRientro: 1, minRientro: '24' });
for (let i = 0; i < 4; i++) r.gialli.push({ squadra: 1 + i % 2, maglia: '6', cognome: '', tessera: '', tempo: '1', minuto: '30' });
r.rossi.push({ squadra: 2, maglia: '3', cognome: '', tessera: '', tempo: '2', minuto: '70', motivo: '' });
const file = { tipo: 'quarto-ufficiale', v: 1, gara: { casa: 'Petrarca Rugby Padova', ospite: 'Rugby Vicenza' }, referto: r };

test('il QR riporta il file identico e resta piccolo', async () => {
  const t = await codifica(file);
  assert.ok(t.startsWith('Q4.') && t.length < 1000, `lunghezza ${t.length}`);
  assert.deepEqual(await decodifica(t), file);
  const lato = +qrSvg(t).match(/viewBox="0 0 (\d+)/)[1] / 4 - 8;
  assert.ok(lato <= 97, `QR di ${lato} moduli`); // versione 20 o meno: si legge da uno schermo di telefono
});

test('un QR qualsiasi o rovinato viene rifiutato con un messaggio chiaro', async () => {
  await assert.rejects(decodifica('https://example.com'), /non viene dal quarto ufficiale/);
  await assert.rejects(decodifica('Q4.abc'), /QR letto male/);
});
