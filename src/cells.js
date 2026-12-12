// Replica delle formule del referto Excel: stato del modulo -> testo di ogni cella stampata.
import { COMITATI, UGS } from './data.js';

export const emptyState = () => ({
  arbitro: { nome: '', cognome: '', telefono: '', email: '', tessera: '', comitato: '' },
  gara: { data: '', ora: '', campo: '', localita: '', campionato: '', casa: '', ospite: '' },
  team: { gdl1: { nome: '', tessera: '' }, gdl2: { nome: '', tessera: '' } },
  tempi: [{ inizio: '', fine: '' }, { inizio: '', fine: '' }],
  uscitaCampo: '',
  punti: [],          // {squadra:1|2, tempo:1|2, tipo:'meta'|'trasf'|'puniz'|'drop'}
  sostTemp: [],       // {squadra, tempo, nEsce, esce, nEntra, entra, min, tempoRientro, minRientro}
  sostDef: [],        // {squadra, tempo, al, esce, entra}
  gialli: [],         // {squadra, cognome, maglia, tessera, tempo, minuto}
  secondiGialli: [],
  rossi: [],          // + motivo
  tesseratiEspulsi: [], // {squadra, nome, tessera, tempo, minuto, motivo}
  modD: { medico: '', accompagnatori: '', dirigente: '', pubblico: '', ordine: '', rilievi: '', infortuni: '', incidenti: [], descrizione: '' },
  mail: { concussion: false, note: '', fogli: { B: 0, DAA: 0, DAE: 0, DOC: 0 } },
  multi: false,       // triangolare/concentramento: le voci di MATCH_KEYS stanno in ogni incontro
  squadre: [],        // nomi, inseriti una volta
  incontri: [],       // {casa, ospite: indici in squadre, + MATCH_KEYS}
});

// Dati legati al singolo incontro: finiscono nel suo MOD A, nel suo cartellino e nel suo MOD C / C1.
export const MATCH_KEYS = ['tempi', 'uscitaCampo', 'punti', 'sostTemp', 'sostDef', 'gialli', 'secondiGialli', 'rossi', 'tesseratiEspulsi'];
export function newMatch(casa, ospite) {
  const e = emptyState();
  return { casa, ospite, ...Object.fromEntries(MATCH_KEYS.map(k => [k, e[k]])) };
}
export const LETTERE = 'ABCDEFGHIJKLMNOP';
export const nomeSquadra = (s, i) => s.squadre[i] || `Squadra ${LETTERE[i]}`;
/** Lo stato di un incontro come se fosse una partita singola. */
export function matchState(s, i) {
  const m = s.incontri[i];
  return { ...s, ...m, multi: false, gara: { ...s.gara, casa: nomeSquadra(s, m.casa), ospite: nomeSquadra(s, m.ospite) } };
}
/** Abbinamenti della nuova squadra k con le precedenti, dalla più vicina: con 3 squadre A–B, B–C, A–C. */
export const pairsFor = k => Array.from({ length: k }, (_, j) => [k - 1 - j, k]);

export const TIPI = { meta: ['mete', 5], trasf: ['trasf.', 2], puniz: ['puniz.', 3], drop: ['drop', 3] };
// In U14 una trasformazione può valere 3 punti: resta una trasformazione (X sul cartellino), cambia solo il valore.
export const TRASF3 = 'U14';
export const valore = p => p.valore ?? TIPI[p.tipo][1];
// Caselle del cartellino per squadra e tempo: righe (1° tempo) e colonne squadra 1 / 2. Il 2° tempo è 23 righe sotto.
const GRIGLIA = { meta: [9, 10, 11], trasf: [12, 13, 14], puniz: [15, 16], drop: [17, 18] };
const COLS = { 1: ['A', 'B', 'C', 'D', 'E'], 2: ['H', 'I', 'J', 'K', 'L'] };
const NOMI = { meta: 'mete', trasf: 'trasformazioni', puniz: 'punizioni', drop: 'drop' };
const ORDER = ['Mail', 'MOD A', 'allegati:B', 'MOD C', 'MOD C1', 'MOD D', 'allegati:DAA', 'CARTELLINO', 'allegati:DAE', 'allegati:DOC'];

const t = v => (v === undefined || v === null ? '' : String(v));
const data = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : '');
const nomeTeam = (s, q) => (q == 2 ? s.gara.ospite : s.gara.casa) || `Squadra ${q}`;
const tempoDi = e => (String(e.tempo) === '2' ? 2 : 1);
const per = (list, q, tempo) => list.filter(e => e.squadra == q && tempoDi(e) === tempo);
// Sul cartellino ogni sostituzione temporanea occupa una riga all'uscita e una al rientro (nel tempo del rientro, a numeri invertiti).
const righeTemp = (s, q, tempo) => [
  ...per(s.sostTemp, q, tempo).map(e => ({ al: e.min, esce: e.nEsce, entra: e.nEntra })),
  ...s.sostTemp.filter(e => e.squadra == q && t(e.minRientro).trim() && tempoDi({ tempo: e.tempoRientro ?? e.tempo }) === tempo)
    .map(e => ({ al: e.minRientro, esce: e.nEntra, entra: e.nEsce })),
].sort((a, b) => (+a.al || 0) - (+b.al || 0));

export function score(s) {
  const out = {};
  for (const q of [1, 2]) {
    const r = { tot: 0, pt: {} };
    for (const tipo of Object.keys(TIPI)) {
      const mie = s.punti.filter(p => p.squadra == q && p.tipo === tipo);
      r[tipo] = [1, 2].map(tm => mie.filter(p => p.tempo == tm).length);
      r.pt[tipo] = mie.reduce((x, p) => x + valore(p), 0);
      r.tot += r.pt[tipo];
    }
    out[q] = r;
  }
  return out;
}

const hasC = s => s.gialli.length + s.secondiGialli.length + s.rossi.length > 0;
const hasC1 = s => s.tesseratiEspulsi.length > 0;

export function sheetsToPrint(s) {
  return ORDER.filter(x => (x !== 'MOD C' || hasC(s)) && (x !== 'MOD C1' || hasC1(s)));
}

export function validate(s) {
  if (s.multi) {
    const err = [];
    if (s.squadre.length < 2) err.push('Servono almeno 2 squadre');
    if (!s.incontri.length) err.push('Aggiungi almeno un incontro');
    s.incontri.forEach((_, i) => {
      const m = matchState(s, i);
      for (const x of validate(m)) err.push(`Incontro ${i + 1} (${m.gara.casa}–${m.gara.ospite}): ${x}`);
    });
    return err;
  }
  const err = [];
  for (const q of [1, 2]) for (const tm of [1, 2]) for (const tipo of Object.keys(GRIGLIA)) {
    const max = GRIGLIA[tipo].length * 5;
    if (s.punti.filter(p => p.squadra == q && p.tempo == tm && p.tipo === tipo).length > max)
      err.push(`Troppe ${NOMI[tipo]} per ${nomeTeam(s, q)} nel ${tm}° tempo (max ${max})`);
  }
  const lim = [['gialli', 8, 'Troppi cartellini gialli'], ['secondiGialli', 4, 'Troppi secondi gialli'],
    ['rossi', 5, 'Troppi cartellini rossi'], ['tesseratiEspulsi', 8, 'Troppi tesserati espulsi']];
  for (const [k, max, msg] of lim) if (s[k].length > max) err.push(`${msg} (max ${max})`);
  for (const q of [1, 2]) {
    if (s.sostTemp.filter(e => e.squadra == q).length > 6) err.push(`Troppe sostituzioni temporanee per ${nomeTeam(s, q)} (max 6)`);
    for (const tm of [1, 2]) {
      if (righeTemp(s, q, tm).length > 5) err.push(`Troppe sostituzioni temporanee per ${nomeTeam(s, q)} nel ${tm}° tempo sul cartellino (max 5)`);
      if (per(s.gialli, q, tm).length > 4) err.push(`Troppi ammoniti per ${nomeTeam(s, q)} nel ${tm}° tempo sul cartellino (max 4)`);
      if (per([...s.secondiGialli, ...s.rossi], q, tm).length > 4) err.push(`Troppi espulsi per ${nomeTeam(s, q)} nel ${tm}° tempo sul cartellino (max 4)`);
      const maxDef = tm === 1 ? 7 : 8;
      if (per(s.sostDef, q, tm).length > maxDef) err.push(`Troppe sostituzioni definitive per ${nomeTeam(s, q)} nel ${tm}° tempo (max ${maxDef})`);
    }
  }
  return err;
}

/** ctx (solo più squadre): conteggio fogli f di tutto il referto, posizione off di questa copia nel suo gruppo, descrizione gara. */
export function toCells(s, ctx = {}) {
  const c = {};
  const set = (sheet, cell, v) => { c[`${sheet}!${cell}`] = t(v); };
  const a = s.arbitro, g = s.gara;
  const nomeCognome = `${a.nome} ${a.cognome}`.trim();
  const cognomeNome = `${a.cognome} ${a.nome}`.trim();
  const com = COMITATI.find(x => x.nome === a.comitato);
  const dt = data(g.data);
  const gara = ctx.gara ?? (g.campionato || g.casa || g.ospite ? `${g.campionato}: ${g.casa}   -   ${g.ospite}` : '');
  const sc = score(s);
  const X = b => (b ? 'X' : '');

  // Conteggio fogli (foglio Mail riga 25) e numerazione.
  const f = ctx.f || { A: 1, B: +s.mail.fogli.B || 0, C: hasC(s) ? 1 : 0, C1: hasC1(s) ? 1 : 0, D: 1, DAA: +s.mail.fogli.DAA || 0, F: 1, DAE: +s.mail.fogli.DAE || 0, DOC: +s.mail.fogli.DOC || 0 };
  const totale = Object.values(f).reduce((x, y) => x + y, 0) + 1;
  // numero di pagina del foglio k.at(-1): fogli prima + posizione nel suo gruppo (+1 per la Mail)
  const off = ctx.off || {};
  const n = (...k) => String(k.slice(0, -1).reduce((x, y) => x + f[y], 0) + (off[k.at(-1)] ?? f[k.at(-1)] - 1) + 2);

  // --- Mail
  set('Mail', 'B3', nomeCognome); set('Mail', 'B4', a.email); set('Mail', 'B5', a.telefono); set('Mail', 'B7', a.tessera);
  set('Mail', 'H3', a.comitato);
  set('Mail', 'H4', com?.via); set('Mail', 'H5', com?.cap); set('Mail', 'J5', com?.comune); set('Mail', 'H6', com?.tel1); set('Mail', 'H7', com?.email);
  set('Mail', 'H12', a.comitato ? `${a.comitato.toUpperCase()}${a.comitato === UGS ? '' : ' Ufficio del Giudice Sportivo'}` : '');
  set('Mail', 'J13', totale); set('Mail', 'D15', a.telefono); set('Mail', 'J15', dt); set('Mail', 'C17', gara);
  set('Mail', 'A20', X(s.mail.concussion));
  [['C25', 'A'], ['D25', 'B'], ['E25', 'C'], ['F25', 'C1'], ['G25', 'D'], ['H25', 'DAA'], ['J25', 'F'], ['K25', 'DAE'], ['L25', 'DOC']]
    .forEach(([cell, k]) => set('Mail', cell, f[k]));
  set('Mail', 'B38', s.mail.note);

  // --- CARTELLINO (MOD F): due metà identiche, la seconda 23 righe sotto
  for (const tm of [1, 2]) {
    const o = tm === 1 ? 0 : 23;
    set('CARTELLINO', `P${1 + o}`, g.casa); set('CARTELLINO', `AD${1 + o}`, g.ospite);
    set('CARTELLINO', `G${3 + o}`, g.campionato); set('CARTELLINO', `C${5 + o}`, dt);
    set('CARTELLINO', `G${5 + o}`, s.tempi[tm - 1].inizio); set('CARTELLINO', `J${5 + o}`, s.tempi[tm - 1].fine);
    set('CARTELLINO', `A${7 + o}`, g.casa); set('CARTELLINO', `G${7 + o}`, g.ospite);
    for (const q of [1, 2]) {
      for (const [tipo, righe] of Object.entries(GRIGLIA)) {
        const boxes = righe.flatMap(r => COLS[q].map(col => `${col}${r + o}`));
        s.punti.filter(p => p.squadra == q && p.tempo == tm && p.tipo === tipo).slice(0, boxes.length)
          .forEach((p, i) => set('CARTELLINO', boxes[i], 'X'));
      }
      const [cAl, cEsce, cEntra] = q === 1 ? ['N', 'S', 'X'] : ['AB', 'AG', 'AL'];
      righeTemp(s, q, tm).slice(0, 5).forEach((e, i) => {
        set('CARTELLINO', `${cAl}${4 + o + i}`, e.al); set('CARTELLINO', `${cEsce}${4 + o + i}`, e.esce); set('CARTELLINO', `${cEntra}${4 + o + i}`, e.entra);
      });
      per(s.sostDef, q, tm).slice(0, tm === 1 ? 7 : 8).forEach((e, i) => {
        set('CARTELLINO', `${cAl}${16 + o + i}`, e.al); set('CARTELLINO', `${cEsce}${16 + o + i}`, e.esce); set('CARTELLINO', `${cEntra}${16 + o + i}`, e.entra);
      });
      // Ammoniti = gialli; espulsi = secondi gialli + rossi (dal MOD C, per non scriverli due volte).
      const [amAl, amN, esAl, esN] = q === 1 ? ['N', 'Q', 'U', 'X'] : ['AB', 'AE', 'AI', 'AL'];
      per(s.gialli, q, tm).slice(0, 4).forEach((e, i) => { set('CARTELLINO', `${amAl}${11 + o + i}`, e.minuto); set('CARTELLINO', `${amN}${11 + o + i}`, e.maglia); });
      per([...s.secondiGialli, ...s.rossi], q, tm).slice(0, 4).forEach((e, i) => { set('CARTELLINO', `${esAl}${11 + o + i}`, e.minuto); set('CARTELLINO', `${esN}${11 + o + i}`, e.maglia); });
    }
  }
  set('CARTELLINO', 'A19', s.team.gdl1.nome); set('CARTELLINO', 'I19', s.team.gdl2.nome);
  set('CARTELLINO', 'A22', s.team.gdl1.tessera); set('CARTELLINO', 'I22', s.team.gdl2.tessera);
  set('CARTELLINO', 'F43', nomeCognome); set('CARTELLINO', 'F45', a.tessera); set('CARTELLINO', 'M48', cognomeNome);
  set('CARTELLINO', 'AK49', n('A', 'B', 'C', 'C1', 'D', 'DAA', 'F')); set('CARTELLINO', 'AM49', totale);

  // --- MOD A
  set('MOD A', 'V1', dt); set('MOD A', 'V3', g.ora); set('MOD A', 'D5', g.campionato); set('MOD A', 'L5', g.localita); set('MOD A', 'V5', g.campo);
  set('MOD A', 'D7', nomeCognome); set('MOD A', 'Y7', a.tessera);
  set('MOD A', 'D8', s.team.gdl1.nome); set('MOD A', 'Y8', s.team.gdl1.tessera); set('MOD A', 'D9', s.team.gdl2.nome); set('MOD A', 'Y9', s.team.gdl2.tessera);
  set('MOD A', 'D11', s.tempi[0].inizio); set('MOD A', 'G11', s.tempi[0].fine); set('MOD A', 'N11', s.tempi[1].inizio); set('MOD A', 'Q11', s.tempi[1].fine);
  set('MOD A', 'T11', s.uscitaCampo);
  set('MOD A', 'C12', g.casa); set('MOD A', 'Q12', g.ospite); set('MOD A', 'L12', sc[1].tot); set('MOD A', 'Z12', sc[2].tot);
  set('MOD A', 'E22', g.casa); set('MOD A', 'S22', g.ospite);
  const colsA = { 1: { meta: 'G', trasf: 'I', puniz: 'K', drop: 'M' }, 2: { meta: 'U', trasf: 'W', puniz: 'Y', drop: 'AA' } };
  for (const q of [1, 2]) for (const [tipo, col] of Object.entries(colsA[q])) {
    const [t1, t2] = sc[q][tipo];
    set('MOD A', `${col}15`, t1); set('MOD A', `${col}16`, t2); set('MOD A', `${col}17`, t1 + t2); set('MOD A', `${col}19`, sc[q].pt[tipo]);
  }
  // colonna "t/min": tempo e minuto, es. 1°/23; il rientro può cadere nell'altro tempo
  const tMin = (tempo, min) => (String(min ?? '').trim() ? `${tempo}°/${String(min).trim()}` : '');
  for (const q of [1, 2]) {
    const [cN1, cG1, cN2, cG2, cMin] = q === 1 ? ['A', 'B', 'G', 'H', 'M'] : ['O', 'P', 'U', 'V', 'AA'];
    s.sostTemp.filter(e => e.squadra == q).slice(0, 6).forEach((e, i) => {
      const r = 24 + 2 * i;
      set('MOD A', `${cN1}${r}`, e.nEsce); set('MOD A', `${cG1}${r}`, e.esce); set('MOD A', `${cN2}${r}`, e.nEntra); set('MOD A', `${cG2}${r}`, e.entra); set('MOD A', `${cMin}${r}`, tMin(e.tempo, e.min));
      set('MOD A', `${cN1}${r + 1}`, e.nEntra); set('MOD A', `${cG1}${r + 1}`, e.entra); set('MOD A', `${cN2}${r + 1}`, e.nEsce); set('MOD A', `${cG2}${r + 1}`, e.esce); set('MOD A', `${cMin}${r + 1}`, tMin(e.tempoRientro || e.tempo, e.minRientro));
    });
  }
  const d = s.modD;
  set('MOD A', 'J36', s.gialli.length ? 'X' : ' ');
  set('MOD A', 'T36', s.secondiGialli.length + s.rossi.length ? 'X' : ' ');
  set('MOD A', 'AB37', f.DOC > 0 ? 'X' : ' ');
  set('MOD A', 'J37', X(d.medico === 'NO' || d.accompagnatori === 'NO'));
  set('MOD A', 'T37', X(d.dirigente === 'Censurabile' || d.pubblico === 'Scorretto'));
  set('MOD A', 'J38', X(d.rilievi === 'SI'));
  set('MOD A', 'T38', X((d.incidenti || []).length > 0));
  set('MOD A', 'S43', cognomeNome);
  set('MOD A', 'B45', f.B); set('MOD A', 'F45', f.C + f.C1); set('MOD A', 'L45', f.D); set('MOD A', 'P45', f.DAA);

  // --- MOD C
  const rigaC = (r, e) => {
    set('MOD C', `A${r}`, X(e.squadra == 1)); set('MOD C', `B${r}`, X(e.squadra == 2)); set('MOD C', `C${r}`, e.cognome);
    set('MOD C', `N${r}`, e.maglia); set('MOD C', `P${r}`, e.tessera); set('MOD C', `S${r}`, e.tempo); set('MOD C', `V${r}`, e.minuto);
  };
  s.gialli.slice(0, 8).forEach((e, i) => rigaC(4 + i, e));
  s.secondiGialli.slice(0, 4).forEach((e, i) => rigaC(15 + i, e));
  s.rossi.slice(0, 5).forEach((e, i) => { rigaC(22 + 6 * i, e); set('MOD C', `A${23 + 6 * i}`, e.motivo ? `Motivo: ${e.motivo}` : 'Motivo:'); });
  for (let i = s.rossi.length; i < 5; i++) set('MOD C', `A${23 + 6 * i}`, i === 0 ? '' : 'Motivo:');
  set('MOD C', 'G52', dt); set('MOD C', 'B53', n('A', 'B', 'C')); set('MOD C', 'D53', totale); set('MOD C', 'P53', cognomeNome);
  set('MOD C', 'E55', g.casa); set('MOD C', 'J55', g.ospite);

  // --- MOD C1
  for (let i = 0; i < 8; i++) {
    const e = s.tesseratiEspulsi[i], r = 4 + 6 * i;
    set('MOD C1', `A${r + 1}`, e?.motivo ? `Motivo: ${e.motivo}` : 'Motivo:');
    if (!e) continue;
    set('MOD C1', `A${r}`, e.squadra); set('MOD C1', `C${r}`, e.nome); set('MOD C1', `P${r}`, e.tessera); set('MOD C1', `S${r}`, e.tempo); set('MOD C1', `V${r}`, e.minuto);
  }
  set('MOD C1', 'G52', dt); set('MOD C1', 'B53', n('A', 'B', 'C', 'C1')); set('MOD C1', 'D53', totale); set('MOD C1', 'P53', cognomeNome);
  set('MOD C1', 'E55', g.casa); set('MOD C1', 'J55', g.ospite);

  // --- MOD D
  set('MOD D', 'E1', gara); set('MOD D', 'T1', dt);
  const coppia = (r, v, si, no) => { set('MOD D', `Q${r}`, X(v === si)); set('MOD D', `V${r}`, X(v === no)); };
  coppia(3, d.medico, 'SI', 'NO'); coppia(4, d.accompagnatori, 'SI', 'NO');
  coppia(5, d.dirigente, 'Normale', 'Censurabile'); coppia(6, d.pubblico, 'Corretto', 'Scorretto');
  set('MOD D', 'Q7', X(d.ordine === 'forze')); set('MOD D', 'Q8', X(d.ordine === 'richieste')); set('MOD D', 'Q9', X(d.ordine === 'non'));
  coppia(10, d.rilievi, 'NO', 'SI'); coppia(11, d.infortuni, 'NO', 'SI');
  const inc = d.incidenti || [];
  set('MOD D', 'J12', X(inc.includes('prima'))); set('MOD D', 'N12', X(inc.includes('durante'))); set('MOD D', 'T12', X(inc.includes('dopo')));
  set('MOD D', 'A14', d.descrizione);
  set('MOD D', 'L44', cognomeNome); set('MOD D', 'C47', n('A', 'B', 'C', 'C1', 'D')); set('MOD D', 'E47', totale);

  return c;
}

/** Pagine del PDF: 'allegati:<cat>' oppure [foglio, celle]. Con più squadre MOD A, cartellino e MOD C / C1 si ripetono per incontro. */
export function pagesToPrint(s) {
  if (!s.multi) { const c = toCells(s); return sheetsToPrint(s).map(x => (x.startsWith('allegati:') ? x : [x, c])); }
  const ms = s.incontri.map((_, i) => matchState(s, i));
  const conC = ms.filter(hasC), conC1 = ms.filter(hasC1), fo = s.mail.fogli;
  const f = { A: ms.length, B: +fo.B || 0, C: conC.length, C1: conC1.length, D: 1, DAA: +fo.DAA || 0, F: ms.length, DAE: +fo.DAE || 0, DOC: +fo.DOC || 0 };
  const gara = `${s.gara.campionato}: ${s.squadre.map((_, i) => nomeSquadra(s, i)).join('   -   ')}`;
  const cells = ms.map((m, i) => toCells(m, { f, gara, off: { A: i, F: i, C: conC.indexOf(m), C1: conC1.indexOf(m) } }));
  const base = cells[0] || toCells({ ...s, multi: false }, { f, gara });
  return ORDER.flatMap(x => (x.startsWith('allegati:') ? [x] : x === 'Mail' || x === 'MOD D' ? [[x, base]]
    : ms.flatMap((m, i) => ((x !== 'MOD C' || hasC(m)) && (x !== 'MOD C1' || hasC1(m)) ? [[x, cells[i]]] : []))));
}

/** Oggetto e testo della mail di invio. La data va in testa all'oggetto: in fondo spariva nelle anteprime tagliate. */
export function mailInvio(s) {
  const c = pagesToPrint(s)[0][1], g = s.gara, a = s.arbitro;
  const gara = c['Mail!C17'].replace(/\s+/g, ' ').trim(), dt = c['Mail!J15'];
  const quando = [dt, g.ora && `ore ${g.ora}`].filter(Boolean).join(', ');
  const dove = [g.campo, g.localita].filter(Boolean).join(', ');
  const firma = [`${a.nome} ${a.cognome}`.trim(), a.tessera && `Arbitro FIR, tessera ${a.tessera}`, a.telefono && `Tel. ${a.telefono}`].filter(Boolean);
  return {
    oggetto: ['Referto', [dt, gara].filter(Boolean).join(' - ')].join(' ').trim(),
    // righe facoltative a null quando il dato manca; le stringhe vuote sono le righe bianche
    corpo: ['Gentile Giudice Sportivo,', '', 'in allegato trasmetto il referto arbitrale della gara:', '',
      gara ? `Gara: ${gara}` : null, quando ? `Data: ${quando}` : null, dove ? `Campo: ${dove}` : null, '',
      'Resto a disposizione per eventuali chiarimenti.', '', 'Cordiali saluti,', ...firma]
      .filter(r => r !== null).join('\n'),
  };
}
