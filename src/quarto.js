// Quarto ufficiale: motore della Regola 3 di World Rugby, senza interfaccia.
// Lo stato è un elenco di eventi; tutto il resto (chi è in campo, tempi, avvisi) si ricalcola da lì.
// Due orologi: il tempo di gioco (si ferma con Pausa) per cronometro e cartellini,
// l'orologio reale (Date.now) per sangue e HIA, che non si fermano mai, nemmeno all'intervallo.

const MIN = 60000;
export const RUOLI = ['PS', 'T', 'PD'];
export const ELITE_20 = 'SERIE A ELITE MASCHILE'; // unico campionato col rosso da 20' (Riccardo, 14 dic 2026)

// Tempi medici in minuti reali (tabella World Rugby "Medical replacements"): [minimo, massimo].
export const MEDICI = { sangue: [0, 15], hia: [12, 12], sangueHia: [12, 17] };
export const TEMPORANEI = Object.keys(MEDICI);
const CONTANO = ['tattico', 'infortunio', 'commozione', 'rosso20']; // le temporanee non contano tra le sostituzioni
const MAI_PIU = ['infortunio', 'commozione']; // 3.21, 3.24
const SANZIONE = { giallo: 10, rosso20: 20 }; // minuti di gioco

export function nuovoQuarto({ casa = '', ospite = '', campionato = '', durata = 40, intervallo = 15, durataSupp = 10 } = {}) {
  const squadra = () => ({
    cap: '', vice: '', maxSost: 8,
    titolari: Array.from({ length: 15 }, (_, i) => ({ n: i + 1, ruoli: [['PS'], ['T'], ['PD']][i] || [] })),
    panchina: Array.from({ length: 8 }, (_, i) => ({ n: 16 + i, ruoli: [] })),
  });
  return { gara: { casa, ospite, campionato, durata, intervallo, durataSupp }, squadre: { 1: squadra(), 2: squadra() },
    orologio: { tempo: 1, corre: false, base: 0, da: 0, inizi: [], fini: [] }, eventi: [], seq: 0 };
}

// ---------- orologio ----------
export const gioco = (Q, now) => Q.orologio.base + (Q.orologio.corre ? now - Q.orologio.da : 0);
// Tempi 1-2 regolamentari, 3-4 supplementari (Legge 5: durata e intervallo li decide il regolamento della competizione).
export const nomeTempo = t => (t <= 2 ? `${t}° tempo` : `${t - 2}° supplementare`);
const inizioTempo = (g, t) => (t <= 2 ? (t - 1) * g.durata : 2 * g.durata + (t - 3) * (g.durataSupp ?? 10));
// Minuto da scrivere sul referto: si conta dall'inizio della gara (il 2° tempo parte da 41, il 1° supplementare da 81).
export const minuto = (Q, now) => Math.floor(gioco(Q, now) / MIN) + 1 + inizioTempo(Q.gara, Q.orologio.tempo);
export function avvia(Q, now) {
  const o = Q.orologio; if (o.corre) return;
  if (o.inizi.length < o.tempo) o.inizi.push(now);
  o.corre = true; o.da = now;
}
export function pausa(Q, now) { const o = Q.orologio; if (!o.corre) return; o.base += now - o.da; o.corre = false; }
export function fineTempo(Q, now) {
  pausa(Q, now); const o = Q.orologio; o.fini[o.tempo - 1] = now;
  // dopo il 2° tempo la gara è finita, salvo supplementari (li chiede il quarto uomo)
  if (o.tempo === 1 || o.tempo === 3) prossimo(o);
}
export function supplementari(Q) { const o = Q.orologio; if (o.tempo === 2 && o.fini[1] != null) prossimo(o); }
// il tempo di gioco delle sanzioni in corso passa al tempo dopo: si salva quanto ne era trascorso
function prossimo(o) { o.giocoPrec = (o.giocoPrec ?? o.giocoPrimo ?? 0) + o.base; o.tempo++; o.base = 0; }
export const finita = Q => { const o = Q.orologio; return o.fini.length === 4 || (o.tempo === 2 && o.fini.length === 2); };
// Intervallo in corso (dalla fine di un tempo al via del successivo): { da, tempo che segue }, altrimenti null.
export function intervallo(Q) {
  const o = Q.orologio;
  return o.fini.length === o.tempo - 1 && o.inizi.length < o.tempo ? { da: o.fini[o.tempo - 2], prossimo: o.tempo } : null;
}
// Tempo di gioco totale dei tempi giocati per i conti delle sanzioni, che continuano nei tempi dopo.
const giocoTot = (Q, now) => (Q.orologio.tempo > 1 ? Q.orologio.giocoPrec ?? Q.orologio.giocoPrimo ?? 0 : 0) + gioco(Q, now);

// ---------- eventi ----------
function add(Q, now, e) {
  const ev = { id: ++Q.seq, ts: now, tempo: Q.orologio.tempo, min: minuto(Q, now), gt: giocoTot(Q, now), ...e };
  Q.eventi.push(ev); return ev;
}
export const punto = (Q, now, squadra, tipo, n = '') => add(Q, now, { tipo: 'punto', squadra, punto: tipo, n });

// Ogni azione restituisce { ok, errori, avvisi, evento }: con errori non registra nulla (regola violata),
// gli avvisi invece si mostrano ma l'evento resta. forza: true registra comunque (decide l'arbitro).
export function cambio(Q, now, { squadra, esce, entra, motivo, giocoSleale = false, nominato = false }, { forza = false } = {}) {
  const v = verificaCambio(Q, now, { squadra, esce, entra, motivo, giocoSleale, nominato });
  if (v.errori.length && !forza) return { ok: false, ...v };
  const evento = add(Q, now, { tipo: 'cambio', squadra, esce: +esce, entra: +entra, motivo, giocoSleale, nominato });
  return { ok: true, ...v, evento };
}
export function rientro(Q, now, idCambio, { forza = false } = {}) {
  const v = verificaRientro(Q, now, idCambio);
  if (v.errori.length && !forza) return { ok: false, ...v };
  const squadra = Q.eventi.find(e => e.id === idCambio).squadra;
  const evento = add(Q, now, { tipo: 'rientro', squadra, ref: idCambio });
  return { ok: true, ...v, evento };
}
// Temporanea non rientrata in tempo: diventa definitiva e conta tra le sostituzioni.
export function definitiva(Q, now, idCambio) {
  const squadra = Q.eventi.find(e => e.id === idCambio).squadra;
  return add(Q, now, { tipo: 'definitiva', squadra, ref: idCambio });
}
export function cartellino(Q, now, { squadra, n, colore }, { forza = false } = {}) {
  const errori = [], avvisi = [];
  const s = stato(Q, now);
  if (colore === 'rosso20' && Q.gara.campionato !== ELITE_20) errori.push("Il rosso da 20' vale solo in Serie A Elite maschile: qui il rosso è definitivo.");
  if (!s.inCampo[squadra].includes(+n)) avvisi.push(`Il n° ${n} non risulta in campo.`);
  if (errori.length && !forza) return { ok: false, errori, avvisi };
  const evento = add(Q, now, { tipo: 'cartellino', squadra, n: +n, colore });
  const s2 = stato(Q, now);
  const fr = s.ruoloInCampo[squadra][+n];
  if (fr && ['giallo', 'rosso', 'rosso20', 'secondoGiallo'].includes(colore) && !s2.copre[squadra].includes(fr))
    avvisi.push(`Esce una prima linea (${fr}) e in campo nessuno la copre: la squadra indica un giocatore che esce per far entrare una prima linea (3.19-3.20), oppure mischie no-contest.`);
  return { ok: true, errori, avvisi, evento };
}
export function noContest(Q, now, squadra) { return add(Q, now, { tipo: 'nocontest', squadra }); }

// Gara com'era subito prima di un evento: lì si ricontrolla la correzione, con le stesse regole di quando è stato registrato.
export const prima = (Q, id) => ({ ...Q, eventi: Q.eventi.slice(0, Q.eventi.findIndex(e => e.id === id)) });
// Corregge un evento già registrato (punto, cambio, cartellino): dati come per crearlo, più min per spostarne il minuto.
export function modifica(Q, now, id, dati, opz = {}) {
  const i = Q.eventi.findIndex(e => e.id === id), e = Q.eventi[i], P = prima(Q, id);
  const r = e.tipo === 'cambio' ? cambio(P, now, dati, opz) : e.tipo === 'cartellino' ? cartellino(P, now, dati, opz)
    : { ok: true, errori: [], avvisi: [], evento: { tipo: 'punto', squadra: dati.squadra, punto: dati.punto, n: dati.n ?? '' } };
  if (!r.ok) return r;
  const sposta = (Math.max(1, +dati.min || e.min) - e.min) * MIN; // anche l'orologio reale: i conti medici partono dal minuto giusto
  const nuovo = { ...r.evento, id, tempo: e.tempo, min: e.min + sposta / MIN, ts: e.ts + sposta, gt: e.gt + sposta };
  Q.eventi[i] = nuovo;
  // rientro e definitiva seguono la loro temporanea; se il cambio non è più temporaneo non hanno più senso
  const temp = nuovo.tipo === 'cambio' && TEMPORANEI.includes(nuovo.motivo);
  Q.eventi = Q.eventi.filter(x => x.ref !== id || temp);
  for (const x of Q.eventi) if (x.ref === id) x.squadra = nuovo.squadra;
  return { ...r, evento: nuovo };
}

// ---------- stato ricalcolato ----------
// Ricostruisce in ordine chi è in campo, chi è fuori e perché, le temporanee aperte, le sanzioni in corso.
export function stato(Q, now) {
  const S = {};
  for (const q of [1, 2]) {
    const sq = Q.squadre[q];
    S[q] = {
      inCampo: new Set(sq.titolari.map(p => p.n)),
      ruoloInCampo: Object.fromEntries(sq.titolari.filter(p => p.ruoli.length).map(p => [p.n, p.ruoli[0]])),
      fuori: {},          // n -> 'tattico' | 'infortunio' | 'commozione' | 'temporaneo' | 'rosso' | 'giallo'
      temp: [],           // temporanee aperte o scadute
      sanzioni: [],       // gialli e rossi da 20' in corso
      sostUsate: 0,
      entrati: new Set(), // numeri di panchina già entrati almeno una volta
      uscitePrimaLinea: [],
      noContest: false,
    };
  }
  // gialli: allo scadere dei 10' di gioco il giocatore torna in campo (con il suo ruolo di prima linea)
  const scadenze = gt => { for (const T of [S[1], S[2]]) for (const z of T.sanzioni) {
    if (z.fineGt > gt || z.chiusa) continue;
    z.chiusa = true;
    if (z.colore === 'giallo' && T.fuori[z.n] === 'giallo') {
      delete T.fuori[z.n]; T.inCampo.add(z.n);
      if (z.ruolo) T.ruoloInCampo[z.n] = z.ruolo;
    }
  } };
  const ruoliDi = (q, n) => [...Q.squadre[q].titolari, ...Q.squadre[q].panchina].find(p => p.n === n)?.ruoli || [];
  for (const e of Q.eventi) {
    scadenze(e.gt);
    const T = S[e.squadra];
    if (e.tipo === 'nocontest') T.noContest = !T.noContest;
    if (e.tipo === 'cambio' && e.motivo === 'rosso20') { // 3.33f: dopo 20' entra un giocatore al posto dell'espulso
      T.inCampo.add(e.entra); T.entrati.add(e.entra); delete T.fuori[e.entra]; T.sostUsate++;
      const z = T.sanzioni.find(x => x.colore === 'rosso20' && x.n === e.esce); if (z) z.sostituito = true;
      const r = ruoliDi(e.squadra, e.entra); if (r.length) T.ruoloInCampo[e.entra] = r[0];
    } else if (e.tipo === 'cambio') {
      const ruolo = T.ruoloInCampo[e.esce];
      T.inCampo.delete(e.esce); T.inCampo.add(e.entra); T.entrati.add(e.entra);
      delete T.fuori[e.entra];
      delete T.ruoloInCampo[e.esce];
      const r = ruoliDi(e.squadra, e.entra), coperti = Object.values(T.ruoloInCampo);
      // chi entra prende il ruolo di chi esce, se può; altrimenti un ruolo di prima linea rimasto scoperto (3.19-3.20)
      if (r.length) T.ruoloInCampo[e.entra] = r.includes(ruolo) ? ruolo : r.find(x => !coperti.includes(x)) || r[0];
      if (ruolo) {
        if (!r.includes(ruolo)) T.uscitePrimaLinea.push({ id: e.id, causa: e.motivo === 'infortunio' ? (e.giocoSleale ? 'giocoSleale' : 'infortunio') : e.motivo });
      }
      // un sostituto temporaneo che viene a sua volta sostituito (3.28): la temporanea resta collegata
      const madre = T.temp.find(t => t.aperta && t.entra === e.esce);
      if (madre && TEMPORANEI.includes(e.motivo)) madre.entra = e.entra;
      if (TEMPORANEI.includes(e.motivo)) {
        const [mi, ma] = MEDICI[e.motivo];
        T.fuori[e.esce] = 'temporaneo';
        T.temp.push({ id: e.id, motivo: e.motivo, esce: e.esce, entra: e.entra, ts: e.ts, tempo: e.tempo, min: e.min,
          minimo: e.ts + mi * MIN, massimo: e.ts + ma * MIN, aperta: true, ruolo });
      } else {
        T.fuori[e.esce] = e.motivo;
        if (CONTANO.includes(e.motivo)) T.sostUsate++;
      }
    }
    if (e.tipo === 'rientro') {
      const t = T.temp.find(x => x.id === e.ref);
      t.aperta = false; t.rientro = e;
      T.inCampo.delete(t.entra); T.inCampo.add(t.esce); delete T.fuori[t.esce];
      T.fuori[t.entra] = 'temporaneo-finito'; // chi ha sostituito torna in panchina e potrà rientrare
      if (t.ruolo) { delete T.ruoloInCampo[t.entra]; T.ruoloInCampo[t.esce] = t.ruolo; }
    }
    if (e.tipo === 'definitiva') {
      const t = T.temp.find(x => x.id === e.ref);
      t.aperta = false; t.definitiva = true; T.fuori[t.esce] = 'temporaneo-scaduto'; T.sostUsate++;
    }
    if (e.tipo === 'cartellino') {
      const ruolo = T.ruoloInCampo[e.n];
      T.inCampo.delete(e.n); delete T.ruoloInCampo[e.n];
      if (ruolo) T.uscitePrimaLinea.push({ id: e.id, causa: e.colore === 'giallo' ? 'giallo' : 'rosso' });
      T.fuori[e.n] = e.colore === 'giallo' ? 'giallo' : 'rosso';
      const tmp = T.temp.find(t => t.aperta && t.entra === e.n);
      if (tmp && e.colore !== 'giallo') { tmp.aperta = false; tmp.espulso = true; T.fuori[tmp.esce] = 'tattico'; } // 3.30
      if (tmp && e.colore === 'giallo') tmp.gialloSostituto = e.id; // 3.31
      if (SANZIONE[e.colore]) T.sanzioni.push({ id: e.id, colore: e.colore, n: e.n, ruolo, gtInizio: e.gt, fineGt: e.gt + SANZIONE[e.colore] * MIN });
    }
  }
  const gt = giocoTot(Q, now), o = Q.orologio;
  scadenze(gt);
  const out = { inCampo: {}, ruoloInCampo: {}, copre: {}, fuori: {}, temp: {}, sanzioni: {}, sostUsate: {}, entrati: {}, uscitePrimaLinea: {}, noContest: {} };
  for (const q of [1, 2]) {
    const T = S[q];
    for (const z of T.sanzioni) {
      z.restaGioco = Math.max(0, z.fineGt - gt); z.finita = z.restaGioco === 0;
      if (z.finita && z.colore === 'rosso20') z.rossoScaduto = true;
    }
    // temporanee: l'orologio reale non si ferma. Se scade durante un intervallo vale il via del tempo dopo (3.32).
    for (const t of T.temp) {
      t.restaReale = Math.max(0, t.massimo - now);
      t.dalMinimo = now >= t.minimo;
      // intervallo vero: dopo il 1° tempo, tra i supplementari, o prima dei supplementari se sono stati chiesti
      const k = o.fini.findIndex((f, i) => f != null && t.massimo >= f && (o.inizi[i + 1] == null || t.massimo < o.inizi[i + 1]) && (i !== 1 || o.tempo >= 3) && i < 3);
      const inizio2 = k < 0 ? null : o.inizi[k + 1];
      t.scadeIntervallo = k >= 0;
      // Scaduto il massimo non diventa definitiva da sola: chi si è presentato in tempo rientra alla prima occasione
      // (per l'HIA minimo e massimo coincidono). Il quarto uomo conferma: «Rientrato» o «Definitiva».
      t.scaduto = t.aperta && now > t.massimo && !(t.scadeIntervallo && (inizio2 == null || now <= inizio2));
      t.stato = t.rientro ? 'rientrato' : t.espulso ? 'sostituto espulso' : t.definitiva ? 'definitiva' : t.scaduto ? 'scaduto: da confermare'
        : t.scadeIntervallo && now > t.massimo ? 'rientro al via del prossimo tempo' : t.dalMinimo ? 'può rientrare' : 'attesa';
    }
    out.inCampo[q] = [...T.inCampo].sort((a, b) => a - b);
    out.ruoloInCampo[q] = T.ruoloInCampo;
    out.copre[q] = [...new Set(Object.values(T.ruoloInCampo))];
    out.fuori[q] = T.fuori; out.temp[q] = T.temp; out.sanzioni[q] = T.sanzioni;
    out.sostUsate[q] = T.sostUsate; out.entrati[q] = T.entrati; out.uscitePrimaLinea[q] = T.uscitePrimaLinea; out.noContest[q] = T.noContest;
  }
  return out;
}

// ---------- controlli ----------
export function verificaCambio(Q, now, { squadra: q, esce, entra, motivo, giocoSleale, nominato }) {
  const errori = [], avvisi = [], s = stato(Q, now), sq = Q.squadre[q];
  esce = +esce; entra = +entra;
  const rosa = [...sq.titolari, ...sq.panchina], ruoli = n => rosa.find(p => p.n === n)?.ruoli || [];
  if (motivo === 'rosso20') {
    const z = s.sanzioni[q].find(x => x.colore === 'rosso20' && x.n === esce);
    if (!z) errori.push(`Il n° ${esce} non ha un rosso da 20'.`);
    else if (z.sostituito) errori.push(`Il n° ${esce} è già stato sostituito.`);
    else if (!z.finita) errori.push(`Rosso da 20' non ancora scaduto: il sostituto non può ancora entrare (mancano ${Math.ceil(z.restaGioco / MIN)}' di gioco).`);
  } else if (!s.inCampo[q].includes(esce)) errori.push(`Il n° ${esce} non è in campo.`);
  if (s.inCampo[q].includes(entra)) errori.push(`Il n° ${entra} è già in campo.`);
  if (!rosa.some(p => p.n === entra)) errori.push(`Il n° ${entra} non è in distinta.`);
  const statoEntra = s.fuori[q][entra];
  if (['infortunio', 'commozione', 'rosso', 'temporaneo-scaduto'].includes(statoEntra))
    errori.push(`Il n° ${entra} non può rientrare: è uscito per ${statoEntra === 'temporaneo-scaduto' ? 'una temporanea scaduta' : statoEntra} (3.21, 3.24).`);
  if (statoEntra === 'temporaneo') errori.push(`Il n° ${entra} è fuori per una temporanea: usa «Rientrato» sulla sua temporanea.`);
  if (statoEntra === 'giallo') errori.push(`Il n° ${entra} sta scontando un giallo.`);
  // 3.33: un sostituito tattico rientra solo per sangue, HIA, prima linea infortunata, gioco sleale, nomina 3.19-3.20, rosso 20' scaduto
  if (statoEntra === 'tattico') {
    const primaLinea = !!s.ruoloInCampo[q][esce];
    const rosso20 = motivo === 'rosso20';
    const ammesso = TEMPORANEI.includes(motivo) || (motivo === 'infortunio' && (primaLinea || giocoSleale)) || nominato || rosso20;
    if (!ammesso) errori.push(`Il n° ${entra} è già uscito per scelta tecnica: può rientrare solo al posto di chi sanguina, fa l'HIA, di una prima linea infortunata o di un infortunato per gioco sleale (3.33).`);
  }
  if (CONTANO.includes(motivo) && s.sostUsate[q] >= sq.maxSost)
    errori.push(`Sostituzioni finite (${s.sostUsate[q]} di ${sq.maxSost}). Restano possibili solo le temporanee (3.27-3.28).`);
  // prima linea: chi entra deve saper fare il ruolo di chi esce (3.10)
  const ruolo = s.ruoloInCampo[q][esce];
  if (ruolo && !ruoli(entra).includes(ruolo)) {
    const chi = rosa.filter(p => p.ruoli.includes(ruolo) && !s.inCampo[q].includes(p.n) && !['infortunio', 'commozione', 'rosso', 'temporaneo', 'temporaneo-scaduto', 'giallo'].includes(s.fuori[q][p.n])).map(p => p.n);
    avvisi.push(chi.length
      ? `Esce il ${ruolo}: il n° ${entra} non è indicato per quel ruolo (3.10). Possono farlo: ${chi.join(', ')}.`
      : `Esce il ${ruolo} e nessuno in panchina lo copre: mischie no-contest (3.13, 3.16).`);
  }
  if (motivo === 'hia' || motivo === 'sangueHia') avvisi.push('Il gioco non riprende finché il giocatore non è sostituito (3.27).');
  return { errori, avvisi };
}

export function verificaRientro(Q, now, id) {
  const errori = [], avvisi = [], s = stato(Q, now);
  const q = Q.eventi.find(e => e.id === id)?.squadra, t = q && s.temp[q].find(x => x.id === id);
  if (!t) return { errori: ['Temporanea non trovata.'], avvisi };
  if (t.rientro) errori.push('Già rientrato.');
  if (t.definitiva) errori.push(`La sostituzione è già diventata definitiva (3.25, 3.27).`);
  if (t.scaduto) errori.push(`Oltre i ${MEDICI[t.motivo][1]}': rientra solo se si era presentato pronto entro le ${new Date(t.massimo).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })}, altrimenti la sostituzione è definitiva (3.25, 3.27).`);
  if (t.espulso) avvisi.push('Il sostituto temporaneo è stato espulso: il giocatore rientra come sostituito tattico (3.30).');
  if (!t.dalMinimo) errori.push(`Troppo presto: per ${t.motivo === 'hia' ? "l'HIA" : 'sangue + HIA'} servono almeno ${MEDICI[t.motivo][0]}' reali (mancano ${Math.ceil((t.minimo - now) / MIN)}').`);
  if (t.gialloSostituto) {
    const z = s.sanzioni[q].find(x => x.id === t.gialloSostituto);
    if (z && !z.finita) errori.push(`Il sostituto temporaneo è ammonito: il n° ${t.esce} rientra solo a fine sospensione (3.31).`);
  }
  return { errori, avvisi };
}

// 3.8: prime linee minime e copertura in panchina, in base a quanti sono in distinta.
export function controlloDistinta(sq) {
  const errori = [], rosa = [...sq.titolari, ...sq.panchina].filter(p => p.n !== '' && p.n != null);
  const nums = rosa.map(p => +p.n), doppi = nums.filter((n, i) => nums.indexOf(n) !== i);
  if (doppi.length) errori.push(`Numeri ripetuti in distinta: ${[...new Set(doppi)].join(', ')}.`);
  const tot = rosa.length, fr = rosa.filter(p => p.ruoli.length).length;
  const minimo = tot <= 15 ? 3 : tot <= 18 ? 4 : tot <= 22 ? 5 : 6;
  if (fr < minimo) errori.push(`Regola 3.8: con ${tot} giocatori servono ${minimo} prime linee, ne hai ${fr}.`);
  const panca = sq.panchina.filter(p => p.ruoli.length);
  const serve = tot <= 15 ? [] : tot <= 18 ? [['PS', 'T', 'PD']] : tot <= 22 ? [['PS', 'PD'], ['T']] : [['PS'], ['T'], ['PD']];
  if (!assegna(serve, panca)) errori.push(tot >= 23
    ? 'Regola 3.8: con 23 giocatori la panchina deve poter sostituire pilone sx, tallonatore e pilone dx con tre giocatori diversi (altrimenti distinta da 22, 3.9).'
    : tot >= 19 ? 'Regola 3.8: la panchina deve poter sostituire un pilone e il tallonatore con due giocatori diversi.'
      : 'Regola 3.8: in panchina serve almeno una prima linea.');
  return errori;
}
// Ogni richiesta (elenco di ruoli accettati) va coperta da un giocatore diverso.
function assegna(serve, panca, usati = new Set()) {
  if (!serve.length) return true;
  const [r, ...resto] = serve;
  return panca.some((p, i) => !usati.has(i) && p.ruoli.some(x => r.includes(x)) && assegna(resto, panca, new Set([...usati, i])));
}

// Tabella World Rugby "Impact of 20min red card on uncontested scrums": giocatori in campo con mischie no-contest.
const NC_IDX = { giocoSleale: 0, sangue: 1, hia: 2, sangueHia: 2, infortunio: 3, giallo: 4, rosso: 5, rossoScaduto: 6 };
const NC = [
  [15, 15, 15, 15, 13, 13, 14],
  [15, 15, 15, 15, 13, 13, 14],
  [15, 15, 15, 15, 13, 13, 14],
  [15, 15, 15, 14, 13, 13, 14],
  [14, 14, 14, 13, 12, 12, null],
  [14, 14, 14, 13, 12, 12, 13],
  [15, 15, 15, 14, 13, 13, 14],
];
export const giocatoriNoContest = (primo, secondo) => NC[NC_IDX[primo]][NC_IDX[secondo]];

export function avvisiNoContest(Q, now) {
  const s = stato(Q, now), out = {};
  for (const q of [1, 2]) {
    const u = s.uscitePrimaLinea[q];
    if (!s.noContest[q] || u.length < 2) continue;
    const causa = x => (x.causa === 'rosso' && s.sanzioni[q].some(z => z.id === x.id && z.rossoScaduto) ? 'rossoScaduto' : x.causa);
    const [a, b] = u.slice(-2).map(causa);
    const attesi = giocatoriNoContest(a, b), inCampo = s.inCampo[q].length;
    out[q] = { attesi, inCampo, ok: attesi == null || inCampo <= attesi };
  }
  return out;
}

// ---------- passaggio al referto ----------
const ora = ts => (ts == null ? '' : new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }));
// Il referto FIR ha due tempi: quel che succede nei supplementari va nel 2° col suo minuto (81' e oltre).
const t2 = t => Math.min(t, 2);
export function perReferto(Q, now) {
  const s = stato(Q, now), E = Q.eventi, o = Q.orologio;
  const r = {
    tempi: [0, 1].map(i => ({ inizio: ora(o.inizi[i]), fine: ora(o.fini[i]) })),
    // meta tecnica: sul referto una meta e una trasformazione (Riccardo, 20 dic 2026)
    punti: E.filter(e => e.tipo === 'punto').flatMap(e => (e.punto === 'metaTecnica' ? ['meta', 'trasf'] : [e.punto]).map(tipo => ({ squadra: e.squadra, tempo: t2(e.tempo), tipo }))),
    sostTemp: [], sostDef: [], gialli: [], secondiGialli: [], rossi: [],
  };
  for (const q of [1, 2]) for (const t of s.temp[q]) {
    const ri = t.rientro;
    r.sostTemp.push({ squadra: q, tempo: t2(t.tempo), nEsce: String(t.esce), esce: '', nEntra: String(t.entra), entra: '', min: String(t.min),
      tempoRientro: t2(ri ? ri.tempo : t.tempo), minRientro: ri ? String(ri.min) : '' });
  }
  for (const e of E.filter(x => x.tipo === 'cambio' && !TEMPORANEI.includes(x.motivo)))
    r.sostDef.push({ squadra: e.squadra, tempo: t2(e.tempo), al: String(e.min), esce: String(e.esce), entra: String(e.entra), motivo: e.motivo });
  const lista = { giallo: 'gialli', secondoGiallo: 'secondiGialli', rosso: 'rossi', rosso20: 'rossi' };
  for (const e of E.filter(x => x.tipo === 'cartellino'))
    r[lista[e.colore]].push({ squadra: e.squadra, maglia: String(e.n), cognome: '', tessera: '', tempo: String(t2(e.tempo)), minuto: String(e.min), ...(lista[e.colore] === 'rossi' && { motivo: '' }) });
  return r;
}
