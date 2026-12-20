// Partite simulate per il quarto ufficiale: ogni test è uno scenario di gara con le regole che deve rispettare.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q4 from '../src/quarto.js';
import { emptyState, toCells, score, validate } from '../src/cells.js';

const M = 60000;
const T0 = Date.parse('2026-12-14T14:30:00Z'); // 15:30 a Roma
// Gara con il cronometro che parte a T0; at(m) = m minuti reali dopo il calcio d'inizio.
function gara(opts = {}) {
  const Q = Q4.nuovoQuarto({ casa: 'Petrarca', ospite: 'Vicenza', campionato: 'SERIE B', ...opts });
  Q4.avvia(Q, T0);
  return Q;
}
const at = m => T0 + m * M;
const ok = r => { assert.deepEqual(r.errori, [], 'non doveva dare errori'); assert.ok(r.ok); return r; };
const no = (r, re) => { assert.equal(r.ok, false); assert.match(r.errori.join(' | '), re); return r; };

test('orologi: il tempo di gioco si ferma con Pausa, il minuto del 2° tempo parte da 41', () => {
  const Q = gara();
  Q4.pausa(Q, at(10)); // 10' giocati
  assert.equal(Q4.minuto(Q, at(13)), 11);
  Q4.avvia(Q, at(13)); // 3' di fermo non contano
  assert.equal(Q4.minuto(Q, at(20)), 18);
  Q4.fineTempo(Q, at(45));
  Q4.avvia(Q, at(60));
  assert.equal(Q4.minuto(Q, at(60.5)), 41);
  assert.equal(Q4.minuto(Q, at(70.2)), 51);
});

test('sangue: 15 minuti reali anche se il gioco è fermo', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(20), { squadra: 1, esce: 4, entra: 19, motivo: 'sangue' }));
  Q4.pausa(Q, at(22)); // gioco fermo per 10 minuti: il conto del sangue va avanti lo stesso
  let t = Q4.stato(Q, at(32)).temp[1][0];
  assert.equal(t.restaReale, 3 * M);
  assert.equal(t.stato, 'può rientrare');
  ok(Q4.rientro(Q, at(34), c.evento.id));
  const s = Q4.stato(Q, at(34));
  assert.ok(s.inCampo[1].includes(4) && !s.inCampo[1].includes(19));
  assert.equal(s.sostUsate[1], 0, 'la temporanea non conta tra le sostituzioni');
});

test('sangue: oltre 15 minuti va confermato, poi definitiva e il giocatore non può più rientrare', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 4, entra: 19, motivo: 'sangue' }));
  assert.equal(Q4.stato(Q, at(25.5)).temp[1][0].stato, 'scaduto: da confermare');
  no(Q4.rientro(Q, at(25.5), c.evento.id), /presentato pronto entro le 15:55/);
  Q4.definitiva(Q, at(26), c.evento.id);
  const s = Q4.stato(Q, at(26));
  assert.equal(s.temp[1][0].stato, 'definitiva');
  assert.equal(s.sostUsate[1], 1, 'diventata definitiva, ora conta');
  no(Q4.rientro(Q, at(26), c.evento.id), /già diventata definitiva/);
  no(Q4.cambio(Q, at(30), { squadra: 1, esce: 5, entra: 4, motivo: 'tattico' }), /non può rientrare/);
});

test('HIA: 12 minuti esatti; chi si presenta in tempo rientra alla prima occasione', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(5), { squadra: 2, esce: 10, entra: 22, motivo: 'hia' }));
  no(Q4.rientro(Q, at(12), c.evento.id), /Troppo presto.*mancano 5'/);
  assert.equal(Q4.stato(Q, at(17)).temp[2][0].stato, 'può rientrare');
  ok(Q4.rientro(Q, at(17), c.evento.id));
});

test('sangue + HIA: rientro tra 12 e 17 minuti', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(30), { squadra: 2, esce: 3, entra: 18, motivo: 'sangueHia' }));
  no(Q4.rientro(Q, at(41), c.evento.id), /Troppo presto/);
  assert.equal(Q4.stato(Q, at(46)).temp[2][0].stato, 'può rientrare');
  assert.equal(Q4.stato(Q, at(47.1)).temp[2][0].stato, 'scaduto: da confermare');
});

test("HIA ammesso anche con le sostituzioni finite (3.27); un tattico in più no", () => {
  const Q = gara();
  Q.squadre[1].maxSost = 2;
  ok(Q4.cambio(Q, at(1), { squadra: 1, esce: 9, entra: 21, motivo: 'tattico' }));
  ok(Q4.cambio(Q, at(2), { squadra: 1, esce: 10, entra: 22, motivo: 'tattico' }));
  no(Q4.cambio(Q, at(3), { squadra: 1, esce: 11, entra: 23, motivo: 'tattico' }), /Sostituzioni finite/);
  ok(Q4.cambio(Q, at(4), { squadra: 1, esce: 11, entra: 23, motivo: 'hia' }));
});

test('temporanea che scade durante l\'intervallo: rientro valido solo al via del 2° tempo (3.32)', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(38), { squadra: 1, esce: 6, entra: 20, motivo: 'sangue' })); // scade a 53'
  Q4.fineTempo(Q, at(41));
  let t = Q4.stato(Q, at(55)).temp[1][0];
  assert.equal(t.stato, 'rientro al via del prossimo tempo');
  ok(Q4.rientro(Q, at(55), c.evento.id)); // rientra prima che riprenda il gioco
  Q4.avvia(Q, at(56));
  assert.equal(Q4.stato(Q, at(57)).temp[1][0].stato, 'rientrato');
});

test('temporanea scaduta all\'intervallo e non rientrata al via: da confermare come definitiva', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(38), { squadra: 1, esce: 6, entra: 20, motivo: 'sangue' }));
  Q4.fineTempo(Q, at(41));
  Q4.avvia(Q, at(56));
  assert.equal(Q4.stato(Q, at(57)).temp[1][0].stato, 'scaduto: da confermare');
  no(Q4.rientro(Q, at(57), c.evento.id), /3\.25/);
});

test('infortunio e commozione: il giocatore non rientra mai (3.21, 3.24)', () => {
  const Q = gara();
  ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 12, entra: 22, motivo: 'infortunio' }));
  ok(Q4.cambio(Q, at(11), { squadra: 1, esce: 13, entra: 23, motivo: 'commozione' }));
  no(Q4.cambio(Q, at(30), { squadra: 1, esce: 22, entra: 12, motivo: 'sangue' }), /non può rientrare/);
  no(Q4.cambio(Q, at(30), { squadra: 1, esce: 23, entra: 13, motivo: 'hia' }), /non può rientrare/);
});

test('sostituito tattico: rientra solo nei casi della 3.33', () => {
  const Q = gara();
  ok(Q4.cambio(Q, at(50), { squadra: 1, esce: 10, entra: 22, motivo: 'tattico' }));
  no(Q4.cambio(Q, at(55), { squadra: 1, esce: 12, entra: 10, motivo: 'tattico' }), /3\.33/);
  no(Q4.cambio(Q, at(55), { squadra: 1, esce: 12, entra: 10, motivo: 'infortunio' }), /3\.33/); // infortunio normale di un trequarti
  ok(Q4.cambio(Q, at(55), { squadra: 1, esce: 12, entra: 10, motivo: 'infortunio', giocoSleale: true }));
  ok(Q4.cambio(Q, at(60), { squadra: 1, esce: 22, entra: 21, motivo: 'tattico' }));
  ok(Q4.cambio(Q, at(62), { squadra: 1, esce: 21, entra: 22, motivo: 'sangue' })); // il 22, già sostituito, rientra per sangue
});

test('sostituto temporaneo a sua volta sostituito (3.28) e rientro del titolare', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(10), { squadra: 2, esce: 7, entra: 20, motivo: 'sangue' }));
  ok(Q4.cambio(Q, at(12), { squadra: 2, esce: 20, entra: 21, motivo: 'hia' }));
  ok(Q4.rientro(Q, at(20), c.evento.id));
  const s = Q4.stato(Q, at(20));
  assert.ok(s.inCampo[2].includes(7) && !s.inCampo[2].includes(21) && !s.inCampo[2].includes(20));
});

test('sostituto temporaneo ammonito: il titolare rientra solo a fine sospensione (3.31)', () => {
  const Q = gara();
  const c = ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 8, entra: 20, motivo: 'sangue' }));
  ok(Q4.cartellino(Q, at(12), { squadra: 1, n: 20, colore: 'giallo' }));
  no(Q4.rientro(Q, at(18), c.evento.id), /3\.31/);
  ok(Q4.rientro(Q, at(22.5), c.evento.id));
});

test('sostituto temporaneo espulso: il titolare diventa sostituito tattico (3.30)', () => {
  const Q = gara();
  ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 8, entra: 20, motivo: 'sangue' }));
  ok(Q4.cartellino(Q, at(12), { squadra: 1, n: 20, colore: 'rosso' }));
  assert.equal(Q4.stato(Q, at(12)).fuori[1][8], 'tattico');
  no(Q4.cambio(Q, at(14), { squadra: 1, esce: 9, entra: 8, motivo: 'tattico' }), /3\.33/);
});

test('giallo: 10 minuti di gioco, il conto si ferma con il cronometro e continua nel 2° tempo', () => {
  const Q = gara();
  ok(Q4.cartellino(Q, at(35), { squadra: 2, n: 6, colore: 'giallo' }));
  Q4.pausa(Q, at(37)); // 2' giocati
  assert.equal(Q4.stato(Q, at(45)).sanzioni[2][0].restaGioco, 8 * M);
  Q4.avvia(Q, at(45));
  Q4.fineTempo(Q, at(48)); // 5' giocati
  Q4.avvia(Q, at(60));
  assert.equal(Q4.stato(Q, at(64)).sanzioni[2][0].restaGioco, 1 * M);
  const s = Q4.stato(Q, at(65));
  assert.ok(s.inCampo[2].includes(6) && s.inCampo[2].length === 15, 'a fine giallo il giocatore torna in campo');
});

test("rosso da 20': solo Serie A Elite maschile, poi entra un sostituto", () => {
  no(Q4.cartellino(gara(), at(5), { squadra: 1, n: 4, colore: 'rosso20' }), /Elite maschile/);
  no(Q4.cartellino(gara({ campionato: 'SERIE A ELITE FEMM' }), at(5), { squadra: 1, n: 4, colore: 'rosso20' }), /Elite maschile/);
  const Q = gara({ campionato: 'SERIE A ELITE MASCHILE' });
  ok(Q4.cartellino(Q, at(5), { squadra: 1, n: 4, colore: 'rosso20' }));
  assert.equal(Q4.stato(Q, at(6)).inCampo[1].length, 14);
  no(Q4.cambio(Q, at(15), { squadra: 1, esce: 4, entra: 19, motivo: 'rosso20' }), /mancano 10' di gioco/);
  Q4.pausa(Q, at(20)); Q4.avvia(Q, at(25)); // 5' di fermo: il rosso conta solo il tempo di gioco
  no(Q4.cambio(Q, at(29), { squadra: 1, esce: 4, entra: 19, motivo: 'rosso20' }), /non ancora scaduto/);
  ok(Q4.cambio(Q, at(30), { squadra: 1, esce: 4, entra: 19, motivo: 'rosso20' }));
  const s = Q4.stato(Q, at(30));
  assert.equal(s.inCampo[1].length, 15);
  assert.equal(s.sostUsate[1], 1);
  assert.ok(!s.inCampo[1].includes(4), "l'espulso non rientra");
  no(Q4.cambio(Q, at(31), { squadra: 1, esce: 4, entra: 20, motivo: 'rosso20' }), /già stato sostituito/);
});

test('prima linea: chi entra deve saper fare il ruolo, anche con più ruoli (3.10)', () => {
  const Q = gara();
  const p = Q.squadre[1].panchina;
  p[0].ruoli = ['PS', 'PD']; p[1].ruoli = ['T', 'PD']; p[2].ruoli = ['PS', 'T', 'PD'];
  const r = ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 1, entra: 17, motivo: 'tattico' }));
  assert.match(r.avvisi.join(), /Esce il PS: il n° 17 non è indicato.*Possono farlo: 16, 18/);
  const Q2 = gara(); Q2.squadre[1].panchina[0].ruoli = ['PS', 'PD'];
  const r2 = ok(Q4.cambio(Q2, at(10), { squadra: 1, esce: 3, entra: 16, motivo: 'sangue' }));
  assert.deepEqual(r2.avvisi.filter(a => /Esce il/.test(a)), []);
  assert.equal(Q4.stato(Q2, at(10)).ruoloInCampo[1][16], 'PD');
});

test('giallo a una prima linea senza ricambi in campo: avviso 3.19', () => {
  const Q = gara();
  const r = ok(Q4.cartellino(Q, at(10), { squadra: 2, n: 2, colore: 'giallo' }));
  assert.match(r.avvisi.join(), /3\.19-3\.20/);
  // la squadra nomina il 12 che esce per far entrare un tallonatore
  Q.squadre[2].panchina[0].ruoli = ['T'];
  ok(Q4.cambio(Q, at(11), { squadra: 2, esce: 12, entra: 16, motivo: 'tattico', nominato: true }));
  assert.equal(Q4.stato(Q, at(12)).ruoloInCampo[2][16], 'T');
  assert.equal(Q4.stato(Q, at(20.5)).ruoloInCampo[2][2], 'T', 'finito il giallo il tallonatore torna con il suo ruolo');
});

test('distinta: controllo della 3.8 con numeri liberi e ruoli multipli', () => {
  const sq = Q4.nuovoQuarto().squadre[1];
  assert.match(Q4.controlloDistinta(sq).join(), /servono 6 prime linee, ne hai 3/);
  sq.panchina = [16, 17, 18, 19, 20, 21, 24, 25].map(n => ({ n, ruoli: [] }));
  sq.panchina[0].ruoli = ['PS', 'PD']; sq.panchina[1].ruoli = ['T', 'PD']; sq.panchina[2].ruoli = ['PS', 'T', 'PD'];
  assert.deepEqual(Q4.controlloDistinta(sq), []);
  sq.panchina[2].ruoli = []; // restano due prime linee in panchina: con 23 non basta (3.9)
  assert.match(Q4.controlloDistinta(sq).join(), /distinta da 22/);
  sq.panchina.pop(); // 22 giocatori, 5 prime linee, PS/PD + T coperti da due giocatori diversi
  assert.deepEqual(Q4.controlloDistinta(sq), []);
  sq.panchina[3].n = 17;
  assert.match(Q4.controlloDistinta(sq).join(), /Numeri ripetuti in distinta: 17/);
});

test('tabella World Rugby delle mischie no-contest', () => {
  assert.equal(Q4.giocatoriNoContest('giallo', 'infortunio'), 13);
  assert.equal(Q4.giocatoriNoContest('infortunio', 'infortunio'), 14);
  assert.equal(Q4.giocatoriNoContest('giallo', 'giallo'), 12);
  assert.equal(Q4.giocatoriNoContest('sangue', 'hia'), 15);
  assert.equal(Q4.giocatoriNoContest('rossoScaduto', 'giallo'), 13);
  assert.equal(Q4.giocatoriNoContest('giallo', 'rossoScaduto'), null);
  // in gara: giallo al pilone, poi tallonatore infortunato senza ricambi → 13 in campo
  const Q = gara();
  ok(Q4.cartellino(Q, at(10), { squadra: 2, n: 1, colore: 'giallo' }));
  ok(Q4.cambio(Q, at(12), { squadra: 2, esce: 2, entra: 16, motivo: 'infortunio' }));
  Q4.noContest(Q, at(12), 2);
  assert.deepEqual(Q4.avvisiNoContest(Q, at(12))[2], { attesi: 13, inCampo: 14, ok: false });
});

test('partita completa simulata: i dati passano al referto e il referto si stampa', () => {
  const Q = gara();
  Q4.punto(Q, at(3), 1, 'meta', 7); Q4.punto(Q, at(4), 1, 'trasf', 10);
  Q4.punto(Q, at(8), 2, 'puniz', 10);
  const hia = ok(Q4.cambio(Q, at(19), { squadra: 2, esce: 3, entra: 17, motivo: 'hia' }));
  ok(Q4.cartellino(Q, at(14), { squadra: 2, n: 6, colore: 'giallo' }));
  ok(Q4.rientro(Q, at(31), hia.evento.id));
  Q4.fineTempo(Q, at(42));
  Q4.avvia(Q, at(55));
  ok(Q4.cambio(Q, at(70), { squadra: 1, esce: 1, entra: 16, motivo: 'tattico' }));
  Q4.punto(Q, at(80), 1, 'meta', 11);
  Q4.fineTempo(Q, at(97));

  const r = Q4.perReferto(Q, at(98));
  assert.deepEqual(r.tempi, [{ inizio: '15:30', fine: '16:12' }, { inizio: '16:25', fine: '17:07' }]);
  assert.deepEqual(r.sostTemp, [{ squadra: 2, tempo: 1, nEsce: '3', esce: '', nEntra: '17', entra: '', min: '20', tempoRientro: 1, minRientro: '32' }]);
  assert.deepEqual(r.sostDef, [{ squadra: 1, tempo: 2, al: '56', esce: '1', entra: '16', motivo: 'tattico' }]);
  assert.deepEqual(r.gialli, [{ squadra: 2, maglia: '6', cognome: '', tessera: '', tempo: '1', minuto: '15' }]);

  // dentro il referto vero: punteggio e caselle del cartellino
  const s = Object.assign(emptyState(), r);
  s.gara = { ...s.gara, casa: 'Petrarca', ospite: 'Vicenza', campionato: 'SERIE B', data: '2026-12-14' };
  assert.equal(score(s)[1].tot, 12);
  assert.equal(score(s)[2].tot, 3);
  const c = toCells(s);
  assert.equal(c['MOD A!L12'], '12');
  assert.equal(c['MOD A!Z12'], '3');
  assert.equal(c['MOD A!D11'], '15:30');
  assert.ok(!validate(s).some(e => /Troppe|Troppi/.test(e)));
});

test('stato salvabile: dopo JSON (chiusura app o QR) i conti sono identici', () => {
  const Q = gara();
  ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 4, entra: 19, motivo: 'sangue' }));
  ok(Q4.cartellino(Q, at(11), { squadra: 2, n: 6, colore: 'giallo' }));
  const copia = JSON.parse(JSON.stringify(Q));
  assert.deepEqual(Q4.stato(copia, at(17)).temp, Q4.stato(Q, at(17)).temp);
  assert.deepEqual(Q4.stato(copia, at(17)).sanzioni, Q4.stato(Q, at(17)).sanzioni);
});

test('intervallo e supplementari: 2 x 10\', minuti da 81, giallo che continua, referto su due tempi', () => {
  const Q = gara();
  Q4.fineTempo(Q, at(41));
  assert.deepEqual(Q4.intervallo(Q), { da: at(41), prossimo: 2 }); // il conto dell'intervallo parte a fine 1° tempo
  Q4.avvia(Q, at(55));
  assert.equal(Q4.intervallo(Q), null);
  ok(Q4.cartellino(Q, at(91), { squadra: 2, n: 6, colore: 'giallo' })); // 37' del 2° tempo: restano 7' dopo i regolamentari
  Q4.fineTempo(Q, at(94));
  assert.ok(Q4.finita(Q) && !Q4.intervallo(Q), 'pari: la gara finisce, a meno di supplementari');
  Q4.supplementari(Q);
  assert.ok(!Q4.finita(Q));
  assert.deepEqual(Q4.intervallo(Q), { da: at(94), prossimo: 3 });
  Q4.avvia(Q, at(99));
  assert.equal(Q4.minuto(Q, at(99.5)), 81);
  assert.equal(Q4.stato(Q, at(105)).sanzioni[2][0].finita, false);
  assert.equal(Q4.stato(Q, at(106.1)).sanzioni[2][0].finita, true); // 3' + 7' di gioco: rientra nel 1° supplementare
  Q4.punto(Q, at(104), 1, 'puniz', 10);
  Q4.fineTempo(Q, at(109));
  assert.deepEqual(Q4.intervallo(Q), { da: at(109), prossimo: 4 });
  Q4.avvia(Q, at(110));
  assert.equal(Q4.minuto(Q, at(110.5)), 91);
  Q4.fineTempo(Q, at(120));
  assert.ok(Q4.finita(Q));
  const r = Q4.perReferto(Q, at(121));
  assert.deepEqual(r.punti, [{ squadra: 1, tempo: 2, tipo: 'puniz' }]); // il referto FIR ha due tempi
  assert.equal(r.tempi.length, 2);
});

test('sangue che scade nell\'intervallo prima dei supplementari: rientro al via del 1° supplementare (3.32)', () => {
  const Q = gara();
  Q4.fineTempo(Q, at(41)); Q4.avvia(Q, at(55));
  const c = ok(Q4.cambio(Q, at(90), { squadra: 1, esce: 1, entra: 16, motivo: 'sangue' }));
  Q4.fineTempo(Q, at(95));
  Q4.supplementari(Q);
  const t = () => Q4.stato(Q, at(106)).temp[1].find(x => x.id === c.evento.id);
  assert.equal(t().stato, 'rientro al via del prossimo tempo');
  assert.ok(!t().scaduto);
});

test('modifica di un evento: cambio corretto con le regole di allora, minuto spostato, conferme collegate', () => {
  const Q = gara();
  ok(Q4.cambio(Q, at(10), { squadra: 1, esce: 4, entra: 19, motivo: 'tattico' }));
  const p = Q4.punto(Q, at(15), 1, 'meta', 7);
  const c = ok(Q4.cambio(Q, at(20), { squadra: 1, esce: 5, entra: 20, motivo: 'sangue' }));
  // era un infortunio, non sangue, ed è avvenuto al 18': la temporanea sparisce e conta tra le sostituzioni
  ok(Q4.modifica(Q, at(30), c.evento.id, { squadra: 1, esce: 5, entra: 20, motivo: 'infortunio', min: 18 }));
  let s = Q4.stato(Q, at(30));
  assert.equal(s.temp[1].length, 0);
  assert.equal(s.sostUsate[1], 2);
  assert.equal(s.fuori[1][5], 'infortunio');
  assert.equal(Q.eventi.find(e => e.id === c.evento.id).min, 18);
  // ricontrollata sulla gara di allora: il 4 era già uscito per scelta tecnica e non può entrare al posto del 5
  no(Q4.modifica(Q, at(30), c.evento.id, { squadra: 1, esce: 5, entra: 4, motivo: 'infortunio' }), /scelta tecnica/);
  // temporanea con rientro: cambiando motivo in tattico il rientro collegato si toglie
  const h = ok(Q4.cambio(Q, at(31), { squadra: 2, esce: 2, entra: 16, motivo: 'sangue' }));
  ok(Q4.rientro(Q, at(35), h.evento.id));
  ok(Q4.modifica(Q, at(36), h.evento.id, { squadra: 2, esce: 2, entra: 16, motivo: 'tattico' }));
  assert.equal(Q.eventi.filter(e => e.ref === h.evento.id).length, 0);
  s = Q4.stato(Q, at(36));
  assert.ok(s.inCampo[2].includes(16) && !s.inCampo[2].includes(2));
  // punto: tipo e squadra corretti
  Q4.modifica(Q, at(37), p.id, { squadra: 2, punto: 'drop', n: 10 });
  assert.deepEqual(Q4.perReferto(Q, at(37)).punti, [{ squadra: 2, tempo: 1, tipo: 'drop' }]);
  assert.equal(Q4.perReferto(Q, at(37)).sostDef.find(x => x.esce === '5').motivo, 'infortunio');
});

test('meta tecnica: sul referto una meta e una trasformazione', () => {
  const Q = gara();
  Q4.punto(Q, at(5), 2, 'metaTecnica');
  assert.deepEqual(Q4.perReferto(Q, at(6)).punti, [{ squadra: 2, tempo: 1, tipo: 'meta' }, { squadra: 2, tempo: 1, tipo: 'trasf' }]);
});
