// Schermate del quarto ufficiale. Le regole stanno in quarto.js: qui solo disegno e tocchi.
import * as Q4 from './quarto.js';
import { CAMPIONATI } from './data.js';
import { codifica, decodifica, qrSvg, scansiona } from './passaggio.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'quarto.v1';
const PASSI = [['gara', 'Gara'], ['squadre', 'Squadre'], ['partita', 'Partita'], ['fine', 'Fine gara']];
const PUNTI = { meta: ['Meta', 5], trasf: ['Trasf.', 2], puniz: ['Piazzato', 3], drop: ['Drop', 3], metaTecnica: ['Meta tecnica', 7] };
// Come si conta per il referto e il portale: la meta tecnica vale una meta e una trasformazione.
const VALE = { meta: ['meta', 'metaTecnica'], trasf: ['trasf', 'metaTecnica'], puniz: ['puniz'], drop: ['drop'] };
const MOTIVI = [['tattico', 'Tattico'], ['infortunio', 'Infortunio'], ['sangue', "Sangue · max 15'"], ['hia', "HIA · 12'"], ['sangueHia', "Sangue + HIA · 12'–17'"], ['commozione', 'Commozione · fuori']];
const COLORI = [['giallo', "Giallo · 10'"], ['rosso', 'Rosso'], ['secondoGiallo', '2° giallo'], ['rosso20', "Rosso · 20'"]];
const NOME_MOTIVO = Object.fromEntries([...MOTIVI.map(([k, l]) => [k, l.split(' · ')[0]]), ['rosso20', "Sostituto rosso 20'"]]);
// infortunio e commozione con un colore loro: si distinguono a colpo d'occhio dai cambi tattici
const pillMotivo = m => (Q4.TEMPORANEI.includes(m) ? 'h' : ['infortunio', 'commozione'].includes(m) ? 'inf' : '');
const NOME_COLORE = { giallo: 'Giallo', rosso: 'Rosso', secondoGiallo: '2° giallo', rosso20: "Rosso 20'" };

let Q = null, step = 0, sheet = null, home = () => {}, tick = null, lock = null, avvisati = new Set();
const now = () => Date.now();
const nome = q => esc((q == 2 ? Q.gara.ospite : Q.gara.casa) || (q == 2 ? 'Ospite' : 'Casa'));
function load() {
  try { const q = JSON.parse(localStorage.getItem(KEY)); if (q) q.gara = { intervallo: 15, durataSupp: 10, ...q.gara }; return q; } catch { return null; }
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(Q)); } catch { /* spazio pieno: resta in memoria */ } }
const mmss = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const ora = ts => new Date(ts).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

export function apri(tornaHome) {
  home = tornaHome; Q = load() || Q4.nuovoQuarto(); step = Q.orologio.inizi.length ? 2 : 0; sheet = null; render();
}
export const attivo = () => !!Q;
export function chiudi() { Q = null; sheet = null; clearInterval(tick); tick = null; lock?.release().catch(() => {}); lock = null; }

function punteggio() {
  const t = { 1: 0, 2: 0 };
  for (const e of Q.eventi) if (e.tipo === 'punto') t[e.squadra] += PUNTI[e.punto][1];
  return t;
}

// ---------- passi
const keys = (nums, { sel, off = [], act, extra = '' }) => `<div class="q4keys">${nums.map(n =>
  `<button type="button" data-q4="${act}" data-v="${n}" aria-pressed="${sel === n}" class="${off.includes(n) ? 'used' : ''}" ${extra}>${n}</button>`).join('')}</div>`;
const segQ = (act, opts, sel) => `<div class="seg q4seg">${opts.map(([v, l]) => `<button type="button" data-q4="${act}" data-v="${v}" aria-pressed="${sel === v}">${l}</button>`).join('')}</div>`;

function vGara() {
  const g = Q.gara;
  const f = (l, k, o = '') => `<label class="f">${l}<input data-q4k="${k}" value="${esc(g[k.split('.')[1]])}" ${o} autocomplete="off"></label>`;
  return `<h1>Gara</h1><p class="hint">Prepara tutto prima del calcio d'inizio: in partita tocchi solo i pulsanti. Resta su questo dispositivo, anche senza rete.</p>
  <section class="panel"><h2>Dall'arbitro</h2><p class="hint">L'arbitro mostra il QR della gara dal suo referto (passo Gara): inquadralo e squadre e campionato si compilano da soli.</p>
  <button type="button" class="btn primary" data-q4="scan-gara" style="width:100%">Inquadra il QR dell'arbitro</button>${'rif' in g ? '<p class="okline">✓ Gara collegata al referto dell\'arbitro</p>' : ''}</section>
  <section class="panel"><div class="grid">${f('Squadra 1 (casa)', 'gara.casa')}${f('Squadra 2 (ospite)', 'gara.ospite')}
  <label class="f">Campionato<select data-q4k="gara.campionato"><option value=""></option>${CAMPIONATI.map(c => `<option ${c === g.campionato ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
  ${f('Durata di un tempo (minuti)', 'gara.durata', 'inputmode="numeric"')}${f('Intervallo (minuti, max 15)', 'gara.intervallo', 'inputmode="numeric"')}
  ${f('Tempo supplementare (minuti)', 'gara.durataSupp', 'inputmode="numeric"')}</div>
  <p class="hint">Intervallo e supplementari li fissa il regolamento del campionato (Legge 5). I supplementari si avviano a fine gara, solo se servono.</p></section>
  <section class="panel quiet"><h2>Nuova gara</h2><p class="hint">Cancella la gara su questo dispositivo e ne inizia una vuota.</p>
  <button type="button" class="btn danger" data-q4="reset">Inizia una nuova gara</button></section>`;
}

function vSquadre() {
  const cell = (q, lista, i, p) => `<label><input class="${p.ruoli.length ? 'fr' : ''}" data-q4num="${q}.${lista}.${i}" value="${esc(p.n)}" inputmode="numeric" aria-label="Numero">
    <span class="roles">${Q4.RUOLI.map(r => `<button type="button" data-q4="ruolo" data-p="${q}.${lista}.${i}" data-v="${r}" aria-pressed="${p.ruoli.includes(r)}">${r}</button>`).join('')}</span></label>`;
  return `<h1>Squadre</h1><p class="hint">Numeri della panchina modificabili. Sotto ogni numero tocca i ruoli di prima linea che può fare, anche più di uno (PS pilone sx, T tallonatore, PD pilone dx).</p>
  ${[1, 2].map(q => {
    const sq = Q.squadre[q], err = Q4.controlloDistinta(sq);
    const n = (l, k) => `<label class="f">${l}<input data-q4k="squadre.${q}.${k}" value="${esc(sq[k])}" inputmode="numeric"></label>`;
    return `<div class="squadra"><div class="sqhead">${nome(q)}</div><section class="panel">
    <div class="grid">${n('Capitano n°', 'cap')}${n('Vice n°', 'vice')}${n('Sostituzioni ammesse', 'maxSost')}</div>
    <p class="lbl">Prima linea titolare</p><div class="rose">${sq.titolari.slice(0, 3).map((p, i) => cell(q, 'titolari', i, p)).join('')}</div>
    <p class="lbl">Panchina</p><div class="rose">${sq.panchina.map((p, i) => cell(q, 'panchina', i, p)).join('')}</div>
    <div class="row"><button type="button" class="btn small" data-q4="panca-add" data-q="${q}">+ Giocatore</button>${sq.panchina.length ? `<button type="button" class="btn small" data-q4="panca-del" data-q="${q}">− Ultimo</button>` : ''}</div>
    ${err.length ? `<div class="alert err">${err.map(esc).join('<br>')}</div>` : '<p class="okline">✓ Regola 3.8 rispettata</p>'}</section></div>`;
  }).join('')}`;
}

function timers(s) {
  const t = now(), out = [], iv = Q4.intervallo(Q);
  // intervallo: conto alla rovescia dopo il 1° tempo; prima e tra i supplementari conta solo il tempo passato
  if (iv) {
    const max = iv.prossimo === 2 ? iv.da + Q.gara.intervallo * 60000 : null;
    out.push(`<div class="tm ${max && t > max ? 'late' : ''}"><span class="c i"></span><span><b>Intervallo</b> · poi ${Q4.nomeTempo(iv.prossimo)}
      <small>dalle ${ora(iv.da)}${max ? ` · ripresa entro le ${ora(max)}` : ''}</small></span><span class="left" data-k="int">${mmss(max ? Math.max(0, max - t) : t - iv.da)}</span></div>`);
  }
  for (const q of [1, 2]) {
    for (const x of s.temp[q].filter(x => x.aperta || x.stato === 'rientro al via del prossimo tempo')) {
      const [mi] = Q4.MEDICI[x.motivo];
      out.push(`<div class="tm ${x.scaduto ? 'late' : x.dalMinimo ? 'ok' : ''}"><span class="c ${x.motivo === 'sangue' ? 'b' : 'h'}"></span>
        <span><b>${NOME_MOTIVO[x.motivo]} · ${nome(q)} n° ${x.esce} ↔ ${x.entra}</b>
        <small>uscito alle ${ora(x.ts)} · ${x.minimo === x.massimo ? `rientro alle ${ora(x.massimo)}` : `${mi ? `rientro dalle ${ora(x.minimo)} ` : ''}entro le ${ora(x.massimo)}`}${x.stato === 'rientro al via del prossimo tempo' ? ` · rientra al via del ${Q4.nomeTempo(Q.orologio.tempo)}` : ''}${x.scaduto ? ' · <b>tempo scaduto: si era presentato?</b>' : ''}</small></span>
        <span class="left" data-k="t${x.id}">${mmss(x.restaReale)}</span>
        <span class="tmb"><button type="button" class="tmbtn" data-q4="rientro" data-id="${x.id}">Rientrato</button>
        ${x.scaduto ? `<button type="button" class="tmbtn no" data-q4="definitiva" data-id="${x.id}">Definitiva</button>` : ''}</span></div>`);
    }
    for (const z of s.sanzioni[q].filter(z => !z.finita || (z.colore === 'rosso20' && !z.sostituito))) {
      out.push(`<div class="tm ${z.finita ? 'ok' : ''}"><span class="c ${z.colore === 'giallo' ? 'y' : 'r'}"></span>
        <span><b>${NOME_COLORE[z.colore]} · ${nome(q)} n° ${z.n}</b><small>${z.colore === 'giallo' ? "10' di gioco, poi rientra" : "20' di gioco, poi entra un sostituto"}</small></span>
        <span class="left" data-k="z${z.id}">${z.finita ? 'fatto' : mmss(z.restaGioco)}</span>
        ${z.finita && z.colore === 'rosso20' ? `<button type="button" class="tmbtn" data-q4="apri" data-tipo="cambio" data-q="${q}" data-esce="${z.n}" data-motivo="rosso20">Sostituto</button>` : ''}</div>`);
    }
  }
  return out.length ? `<div class="timers">${out.join('')}</div>` : '';
}

function vPartita() {
  const s = Q4.stato(Q, now()), o = Q.orologio, sc = punteggio(), nc = Q4.avvisiNoContest(Q, now());
  const nt = Q4.nomeTempo(o.tempo);
  const nb = nt.replace('supplementare', 'suppl.'); // sui pulsanti, così stanno su una riga
  const comandi = Q4.finita(Q) ? `<span class="fin">Gara finita</span>${o.tempo === 2 ? '<button type="button" data-q4="supplementari">Tempi supplementari</button>' : ''}`
    : o.corre ? `<button type="button" data-q4="pausa">Pausa</button><button type="button" data-q4="fine-tempo">Fine ${nb}</button>`
      : `<button type="button" class="go" data-q4="avvia">${o.inizi.length < o.tempo ? `Via ${nb}` : 'Riprendi'}</button>${o.inizi.length >= o.tempo ? `<button type="button" data-q4="fine-tempo">Fine ${nb}</button>` : ''}`;
  const btn = (q, act, l, small, extra = '') => `<button type="button" data-q4="${act}" data-q="${q}" ${extra}>${l}<small>${small}</small></button>`;
  const ev = Q.eventi.slice().reverse().map(e => {
    const what = e.tipo === 'punto' ? `<b>${PUNTI[e.punto][0]}</b> · ${nome(e.squadra)} ${e.n ? `<small>n° ${esc(e.n)}</small>` : ''}`
      : e.tipo === 'cambio' ? `<span class="pill ${pillMotivo(e.motivo)}">${NOME_MOTIVO[e.motivo]}</span> ${nome(e.squadra)} <small>esce ${e.esce}, entra ${e.entra}${e.giocoSleale ? ' · gioco sleale' : ''}</small>`
      : e.tipo === 'rientro' ? `<b>Rientro</b> · ${nome(e.squadra)} <small>${(() => { const c = Q.eventi.find(x => x.id === e.ref); return `rientra ${c.esce}, esce ${s.temp[e.squadra].find(t => t.id === e.ref)?.entra ?? c.entra}`; })()}</small>`
      : e.tipo === 'cartellino' ? `<span class="pill ${e.colore === 'giallo' ? 'y' : 'r'}">${NOME_COLORE[e.colore]}</span> ${nome(e.squadra)} <small>n° ${e.n}</small>`
      : `<b>Mischie no-contest</b> · ${nome(e.squadra)}`;
    return `<div class="ev"><span class="min">${e.min}'</span><span>${what}</span><span class="evb">${['punto', 'cambio', 'cartellino'].includes(e.tipo) ? `<button type="button" class="link" data-q4="mod" data-id="${e.id}">Modifica</button>` : ''}<button type="button" class="link danger" data-q4="del" data-id="${e.id}">Annulla</button></span></div>`;
  }).join('');
  return `<div class="board q4board">
    <div class="clock"><div class="t" data-clock>${mmss(Q4.gioco(Q, now()))}<small>${nt}</small></div><div class="cmd">${comandi}<button type="button" class="ref" data-q4="apri" data-tipo="regole">📖 Regole</button></div></div>
    ${timers(s)}
    <div class="teams">${[1, 2].map(q => `<div class="team"><div class="name">${nome(q)}</div><div class="pts">${sc[q]}</div>
      <div class="add">${Object.entries(PUNTI).map(([k, [l, p]]) => btn(q, 'apri', l, k === 'metaTecnica' ? `+${p} · 5 + 2` : `+${p}`, `data-tipo="punto" data-punto="${k}"${k === 'metaTecnica' ? ' class="wide"' : ''}`)).join('')}
      ${btn(q, 'apri', 'Cambio', 'sost. / medici', 'data-tipo="cambio" class="alt"')}${btn(q, 'apri', 'Cartellino', 'giallo / rosso', 'data-tipo="cartellino" class="alt"')}</div>
      <p class="mini">In campo ${s.inCampo[q].length} · sostituzioni ${s.sostUsate[q]}/${Q.squadre[q].maxSost}
      <button type="button" class="link" data-q4="nocontest" data-q="${q}">${s.noContest[q] ? 'No-contest: sì' : 'Mischie contese'}</button></p></div>`).join('')}</div></div>
  ${Object.entries(nc).filter(([, v]) => !v.ok).map(([q, v]) => `<div class="alert err">Mischie no-contest: ${nome(q)} deve avere ${v.attesi} giocatori in campo, ne risultano ${v.inCampo} (tabella World Rugby).</div>`).join('')}
  <section class="panel"><h2>Cronologia</h2>${ev || '<div class="empty">Avvia il cronometro e tocca i pulsanti del tabellone.</div>'}</section>`;
}

function vFine() {
  const s = Q4.stato(Q, now()), sc = punteggio(), conta = (q, f) => Q.eventi.filter(e => e.squadra === q && f(e)).length;
  const riga = (l, f) => `<tr><td>${l}</td><td>${conta(1, f)}</td><td>${conta(2, f)}</td></tr>`;
  const aperte = [1, 2].flatMap(q => s.temp[q].filter(t => t.aperta));
  return `<h1>Fine gara</h1>
  <section class="panel"><h2>${nome(1)} ${sc[1]} – ${sc[2]} ${nome(2)}</h2><table class="tabella"><tr><th></th><th>${nome(1)}</th><th>${nome(2)}</th></tr>
  ${riga('Mete', e => VALE.meta.includes(e.punto))}${riga('Trasformazioni', e => VALE.trasf.includes(e.punto))}${riga('Piazzati / drop', e => e.punto === 'puniz' || e.punto === 'drop')}
  ${riga('Sostituzioni tattiche', e => e.tipo === 'cambio' && ['tattico', 'rosso20'].includes(e.motivo))}${riga('Sostituzioni per infortunio', e => e.tipo === 'cambio' && ['infortunio', 'commozione'].includes(e.motivo))}${riga('Temporanee', e => e.tipo === 'cambio' && Q4.TEMPORANEI.includes(e.motivo))}
  ${riga('Cartellini', e => e.tipo === 'cartellino')}</table></section>
  ${prospetto()}${elencoCambi(s)}
  ${Q4.finita(Q) && Q.orologio.tempo === 2 ? `<div class="alert">Pareggio in una gara a eliminazione? <button type="button" class="link" data-q4="supplementari">Gioca i tempi supplementari</button></div>` : ''}
  ${aperte.length ? `<div class="alert">Ci sono ${aperte.length} temporanee ancora aperte: segna il rientro oppure «Definitiva» nel passo Partita.</div>` : ''}
  <section class="panel"><h2>Passa i dati all'arbitro</h2>
  <p class="hint">L'arbitro apre il suo referto, passo Partita, tocca «Inquadra il QR del quarto ufficiale» e punta questo schermo. Funziona senza rete; si può rifare (anche all'intervallo): i nuovi dati sostituiscono i vecchi.</p>
  <div class="qr" data-qr><p class="hint">Preparo il QR…</p></div>
  <p class="hint">Se il QR non si legge, manda il file (WhatsApp, mail, AirDrop…): l'arbitro lo apre con «Apri il file».</p>
  <button type="button" class="btn" data-q4="condividi" style="width:100%">Invia il file all'arbitro</button></section>`;
}

// Punti per squadra e per tempo: segnature andate a buon fine (solo quelle registrate).
function prospetto() {
  const tempi = [...new Set([1, 2, ...Q.eventi.filter(e => e.tipo === 'punto').map(e => e.tempo)])].sort();
  const conta = (q, t, k) => Q.eventi.filter(e => e.tipo === 'punto' && e.squadra === q && (t == null || e.tempo === t) && (k == null || VALE[k].includes(e.punto)));
  const cella = (q, t) => `${Object.keys(VALE).map(k => `<td>${conta(q, t, k).length}</td>`).join('')}<td><b>${conta(q, t).reduce((x, e) => x + PUNTI[e.punto][1], 0)}</b></td>`;
  return `<section class="panel"><h2>Prospetto punti</h2>${[1, 2].map(q => `<p class="lbl">${nome(q)}</p>
    <div class="scroll"><table class="tabella prosp"><tr><th></th><th>Mete</th><th>Trasf.</th><th>Punizioni</th><th>Drop</th><th>Punti</th></tr>
    ${tempi.map(t => `<tr><td>${Q4.nomeTempo(t)}</td>${cella(q, t)}</tr>`).join('')}<tr class="tot"><td>Totale</td>${cella(q)}</tr></table></div>`).join('')}</section>`;
}
// Sostituzioni una per una, con il motivo ben visibile.
function elencoCambi(s) {
  const riga = e => `<div class="ev"><span class="min">${e.min}'</span><span><span class="pill ${pillMotivo(e.motivo)}">${NOME_MOTIVO[e.motivo]}</span>
    <small>esce ${e.esce}, entra ${e.entra}${e.giocoSleale ? ' · gioco sleale' : ''}${Q4.TEMPORANEI.includes(e.motivo) ? ` · ${s.temp[e.squadra].find(t => t.id === e.id)?.stato || ''}` : ''}</small></span></div>`;
  const cambi = q => Q.eventi.filter(e => e.tipo === 'cambio' && e.squadra === q);
  return `<section class="panel"><h2>Sostituzioni</h2>${[1, 2].map(q => `<p class="lbl">${nome(q)}</p>${cambi(q).map(riga).join('') || '<div class="empty">Nessuna</div>'}`).join('')}</section>`;
}

function vSheet() {
  if (sheet.tipo === 'avviso') return `<h2>Registrato. Attenzione:</h2>${sheet.avvisi.map(a => `<div class="alert">${esc(a)}</div>`).join('')}
    <div class="row"><button type="button" class="btn primary" style="flex:1" data-q4="chiudi">Ho capito</button></div>`;
  const mod = !!sheet.id, s = Q4.stato(mod ? Q4.prima(Q, sheet.id) : Q, now()), q = sheet.q, sq = Q.squadre[q];
  const rosa = [...sq.titolari, ...sq.panchina].map(p => +p.n).filter(Boolean);
  const msg = (sheet.errori || []).map(e => `<div class="alert err">${esc(e)}</div>`).join('') + (sheet.avvisi || []).map(e => `<div class="alert">${esc(e)}</div>`).join('');
  const piede = (l, dis) => `<div class="row"><button type="button" class="btn" data-q4="chiudi">Annulla</button>
    ${sheet.errori?.length ? '<button type="button" class="btn danger" data-q4="salva" data-forza="1">Registra comunque</button>' : ''}
    <button type="button" class="btn primary" style="flex:1" data-q4="salva" ${dis ? 'disabled' : ''}>${mod ? 'Salva modifica' : l}</button></div>`;
  // in modifica: squadra e minuto correggibili; errori in alto, si vedono senza scorrere
  const minuto = (mod ? `<div class="q4min">Minuto <button type="button" data-q4="min" data-v="-1" aria-label="Un minuto prima">−</button><b>${sheet.min}'</b><button type="button" data-q4="min" data-v="1" aria-label="Un minuto dopo">+</button></div>
    ${segQ('squadra', [[1, nome(1)], [2, nome(2)]], q)}` : `<p class="hint" style="margin:0">Minuto <b>${Q4.minuto(Q, now())}'</b> dal cronometro</p>`) + msg;
  const titolo = t => (mod ? `Modifica · ${t}` : `${t} · ${nome(q)}`);
  if (sheet.tipo === 'punto') return `<h2>${titolo(PUNTI[sheet.punto][0])}</h2>${minuto}
    ${mod ? segQ('punto', Object.entries(PUNTI).map(([k, [l]]) => [k, l]), sheet.punto) : ''}
    <p class="lbl">Chi ha segnato? <span>facoltativo</span></p>${keys(s.inCampo[q], { sel: sheet.n, act: 'n' })}${piede('Salva')}`;
  if (sheet.tipo === 'cartellino') return `<h2>${titolo('Cartellino')}</h2>${minuto}
    <p class="lbl">Tipo</p>${segQ('colore', COLORI.filter(([c]) => c !== 'rosso20' || Q.gara.campionato === Q4.ELITE_20), sheet.colore)}
    <p class="lbl">Giocatore</p>${keys(s.inCampo[q], { sel: sheet.n, act: 'n' })}${piede('Salva', !sheet.colore || !sheet.n)}`;
  if (sheet.tipo === 'cambio') {
    const vietati = Object.entries(s.fuori[q]).filter(([, v]) => ['infortunio', 'commozione', 'rosso', 'temporaneo', 'temporaneo-scaduto', 'giallo'].includes(v)).map(([n]) => +n);
    const fuori = rosa.filter(n => !s.inCampo[q].includes(n)).sort((a, c) => a - c), r20 = sheet.motivo === 'rosso20';
    return `<h2>${titolo(r20 ? "Sostituto del rosso 20'" : 'Cambio')}</h2>${minuto}
    ${r20 ? `<p class="hint">Entra al posto del n° ${sheet.esce}, espulso.</p>` : `<p class="lbl">Motivo</p>${segQ('motivo', MOTIVI, sheet.motivo)}
    ${Q4.TEMPORANEI.includes(sheet.motivo) ? '<p class="hint" style="margin:8px 0 0">Le temporanee contano in tempo reale: il conto non si ferma con il cronometro di gioco.</p>' : ''}
    ${sheet.motivo === 'infortunio' ? `<label class="chk"><input type="checkbox" data-q4="sleale" ${sheet.giocoSleale ? 'checked' : ''}> Infortunio per gioco sleale (3.33d)</label>` : ''}
    <label class="chk"><input type="checkbox" data-q4="nominato" ${sheet.nominato ? 'checked' : ''}> Esce per far entrare una prima linea (3.19-3.20)</label>
    <p class="lbl">Esce <span>in campo ora</span></p>${keys(s.inCampo[q], { sel: sheet.esce, act: 'esce' })}`}
    <p class="lbl">Entra <span>barrati: non possono rientrare</span></p>${keys(fuori, { sel: sheet.entra, off: vietati, act: 'entra' })}
    ${piede(Q4.TEMPORANEI.includes(sheet.motivo) ? 'Salva e avvia conto' : 'Salva cambio', !sheet.motivo || !sheet.esce || !sheet.entra)}`;
  }
  // regole a portata di mano
  const tab = sheet.tab || 'nocontest';
  const H = ['Gioco sleale', 'Sangue', 'HIA', 'Infort.', 'Giallo', 'Rosso', "Rosso 20' scaduto"];
  const K = ['giocoSleale', 'sangue', 'hia', 'infortunio', 'giallo', 'rosso', 'rossoScaduto'];
  return `<h2>Regole a portata di mano</h2>${segQ('tab', [['medici', 'Tempi medici'], ['nocontest', 'No-contest'], ['primalinea', 'Prima linea']], tab)}
  ${tab === 'nocontest' ? `<p class="hint">Giocatori in campo con mischie no-contest. Riga: 1° evento · colonna: 2° evento.</p>
    <div class="scroll"><table class="nc"><tr><th class="r"></th>${H.map((h, j) => `<th class="${j === 6 ? 'el' : ''}">${h}</th>`).join('')}</tr>
    ${K.map((a, i) => `<tr><th class="r ${i === 6 ? 'el' : ''}">${H[i]}</th>${K.map(b => { const v = Q4.giocatoriNoContest(a, b); return `<td class="l${v}">${v ?? '–'}</td>`; }).join('')}</tr>`).join('')}</table></div>
    <p class="hint">In rosso: solo Serie A Elite maschile. Fonte: World Rugby, «20 min red card replacement».</p>`
  : tab === 'medici' ? `<table class="tabella"><tr><th>Motivo</th><th>Minimo</th><th>Massimo</th></tr>
    <tr><td>Sangue</td><td>—</td><td>15'</td></tr><tr><td>HIA</td><td>12'</td><td>12'</td></tr><tr><td>Sangue + HIA</td><td>12'</td><td>17'</td></tr>
    <tr><td>Commozione (riconosci e rimuovi)</td><td colspan="2">non rientra</td></tr></table>
    <p class="hint">Tempo reale, anche durante l'intervallo: se scade nell'intervallo il giocatore rientra al via del 2° tempo, altrimenti la sostituzione è definitiva (3.32). Le temporanee non contano tra le sostituzioni; l'HIA è ammesso anche a sostituzioni finite.</p>`
  : `<table class="tabella"><tr><th>In distinta</th><th>Prime linee</th><th>In panchina devono coprire</th></tr>
    <tr><td>fino a 15</td><td>3</td><td>—</td></tr><tr><td>16-18</td><td>4</td><td>un pilone o il tallonatore</td></tr>
    <tr><td>19-22</td><td>5</td><td>un pilone e il tallonatore</td></tr><tr><td>23</td><td>6</td><td>PS, T e PD</td></tr></table>
    <p class="hint">3.10: le prime linee giocano solo nei ruoli dichiarati. 3.19-3.20: giallo o rosso a una prima linea senza ricambi in campo, la squadra fa uscire un altro giocatore per far entrare una prima linea.</p>`}
  <div class="row"><button type="button" class="btn primary" style="flex:1" data-q4="chiudi">Chiudi</button></div>`;
}

// ---------- disegno
export function render() {
  if (!Q) return;
  const V = { gara: vGara, squadre: vSquadre, partita: vPartita, fine: vFine };
  const sc = punteggio();
  $('#main').innerHTML = V[PASSI[step][0]]() + (sheet ? `<div class="dim" data-q4="chiudi"></div><div class="sheet" role="dialog" aria-modal="true">${vSheet()}</div>` : '');
  $('#ctx').innerHTML = `<span class="m"><span class="t">${nome(1)}</span><b>${sc[1]}–${sc[2]}</b><span class="t">${nome(2)}</span></span>`;
  $('#steps').innerHTML = PASSI.map(([, l], i) => `<button type="button" data-q4="step" data-i="${i}" ${i === step ? 'aria-current="step"' : ''}><span class="n">${i + 1}</span>${l}</button>`).join('');
  $('#nav').innerHTML = `<button type="button" class="btn" data-q4="prev">${step ? 'Indietro' : 'Esci'}</button>
    ${step < 3 ? `<button type="button" class="btn primary" data-q4="next">${step === 1 ? 'Pronto: vai in campo' : `Avanti: ${PASSI[step + 1][1]}`}</button>` : ''}`;
  document.body.classList.toggle('q4-aperto', !!sheet);
  orologio();
  const qr = $('[data-qr]');
  if (qr) codifica(esporta()).then(t => { qr.innerHTML = qrSvg(t); }).catch(() => { qr.innerHTML = '<p class="hint">QR non disponibile su questo browser: usa «Invia il file».</p>'; });
}

// Ogni secondo aggiorna solo i numeri (non ridisegna: i tocchi restano fluidi); ridisegna quando cambia uno stato.
let ultimo = '';
function orologio() {
  const serve = step === 2;
  if (serve && !tick) tick = setInterval(secondo, 1000);
  if (!serve && tick) { clearInterval(tick); tick = null; }
  // schermo sempre acceso durante la partita, così gli avvisi arrivano
  if (serve && !lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }).catch(() => {});
}
function secondo() {
  if (!Q || step !== 2) return;
  const s = Q4.stato(Q, now());
  const iv = Q4.intervallo(Q), maxIv = iv?.prossimo === 2 ? iv.da + Q.gara.intervallo * 60000 : null, t0 = now();
  const firma = JSON.stringify([!!iv, maxIv && t0 > maxIv, [1, 2].map(q => [s.temp[q].map(t => t.stato), s.sanzioni[q].map(z => z.finita), s.inCampo[q]])]);
  if (maxIv && t0 > maxIv && !avvisati.has(`int${iv.da}`)) { avvisati.add(`int${iv.da}`); if (ultimo) suona(); }
  // allo scadere di un conto: vibrazione e suono
  for (const q of [1, 2]) for (const x of [...s.temp[q].filter(t => t.dalMinimo && t.motivo !== 'sangue').map(t => `t${t.id}min`), ...s.temp[q].filter(t => t.scaduto).map(t => `t${t.id}`), ...s.sanzioni[q].filter(z => z.finita).map(z => `z${z.id}`)])
    if (!avvisati.has(x)) { avvisati.add(x); if (ultimo) suona(); }
  if (firma !== ultimo) { const primo = !ultimo; ultimo = firma; if (!primo && !sheet) return render(); }
  const c = $('[data-clock]'); if (c) c.firstChild.nodeValue = mmss(Q4.gioco(Q, now()));
  // solo i numeri: i pulsanti restano al loro posto e il tocco non si perde
  const resta = { int: iv ? mmss(maxIv ? Math.max(0, maxIv - t0) : t0 - iv.da) : '' };
  for (const q of [1, 2]) { for (const t of s.temp[q]) resta[`t${t.id}`] = mmss(t.restaReale); for (const z of s.sanzioni[q]) resta[`z${z.id}`] = z.finita ? 'fatto' : mmss(z.restaGioco); }
  for (const el of document.querySelectorAll('.tm .left[data-k]')) el.textContent = resta[el.dataset.k] ?? el.textContent;
}
function suona() {
  navigator.vibrate?.([300, 150, 300]);
  try {
    const a = new AudioContext(), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.value = 0.2;
    o.start(); o.stop(a.currentTime + 0.6);
  } catch { /* niente audio */ }
}

// ---------- tocchi
const set = (path, v) => { const ks = path.split('.'), last = ks.pop(); ks.reduce((x, k) => x[k], Q)[last] = v; };
document.addEventListener('input', e => {
  if (!Q) return;
  const k = e.target.dataset?.q4k, num = e.target.dataset?.q4num;
  if (k) { set(k, /durata|intervallo|maxSost/.test(k) ? +e.target.value || 0 : e.target.value); save(); if (e.target.tagName === 'SELECT') render(); }
  if (num) { const [q, l, i] = num.split('.'); Q.squadre[q][l][i].n = e.target.value === '' ? '' : +e.target.value; save(); }
});
document.addEventListener('change', e => {
  if (!Q) return;
  if (e.target.dataset?.q4num) render(); // controllo della distinta a numero confermato
  const a = e.target.dataset?.q4;
  if (a === 'sleale') sheet.giocoSleale = e.target.checked;
  if (a === 'nominato') sheet.nominato = e.target.checked;
});
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-q4]');
  if (!b || !Q || b.tagName === 'INPUT') return;
  const d = b.dataset, t = now();
  switch (d.q4) {
    case 'step': step = +d.i; sheet = null; break;
    case 'prev': if (!step) { home(); return; } step--; break;
    case 'next': step++; break;
    case 'reset': if (!confirm('Cancellare la gara e iniziarne una nuova?')) return; Q = Q4.nuovoQuarto(); avvisati = new Set(); step = 0; break;
    case 'ruolo': { const [q, l, i] = d.p.split('.'), r = Q.squadre[q][l][i].ruoli; r.includes(d.v) ? r.splice(r.indexOf(d.v), 1) : r.push(d.v); r.sort((a, c) => Q4.RUOLI.indexOf(a) - Q4.RUOLI.indexOf(c)); break; }
    case 'panca-add': { const p = Q.squadre[d.q].panchina, n = Math.max(15, ...p.map(x => +x.n || 0)) + 1; p.push({ n, ruoli: [] }); break; }
    case 'panca-del': Q.squadre[d.q].panchina.pop(); break;
    case 'avvia': Q4.avvia(Q, t); break;
    case 'pausa': Q4.pausa(Q, t); break;
    case 'fine-tempo': if (!confirm(`Chiudere il ${Q4.nomeTempo(Q.orologio.tempo)}?`)) return; Q4.fineTempo(Q, t); if (Q4.finita(Q)) step = 3; break;
    case 'supplementari': if (!confirm(`Si giocano i tempi supplementari (2 × ${Q.gara.durataSupp}')?`)) return; Q4.supplementari(Q); step = 2; break;
    case 'nocontest': Q4.noContest(Q, t, +d.q); break;
    case 'apri': sheet = { tipo: d.tipo, q: +d.q || 1, punto: d.punto, ...(d.esce && { esce: +d.esce }), ...(d.motivo && { motivo: d.motivo }) }; break;
    case 'chiudi': sheet = null; break;
    case 'tab': sheet.tab = d.v; break;
    case 'n': sheet.n = sheet.n === +d.v ? null : +d.v; break;
    case 'esce': case 'entra': sheet[d.q4] = +d.v; sheet.errori = sheet.avvisi = null; break;
    case 'motivo': case 'colore': case 'punto': sheet[d.q4] = d.v; sheet.errori = sheet.avvisi = null; break;
    case 'squadra': if (sheet.q !== +d.v) Object.assign(sheet, { q: +d.v, n: null, esce: sheet.motivo === 'rosso20' ? sheet.esce : null, entra: null, errori: null, avvisi: null }); break;
    case 'min': sheet.min = Math.max(1, sheet.min + +d.v); break;
    case 'mod': {
      const e = Q.eventi.find(x => x.id === +d.id);
      sheet = { tipo: e.tipo, id: e.id, q: e.squadra, min: e.min, punto: e.punto, colore: e.colore, esce: e.esce, entra: e.entra,
        motivo: e.motivo, giocoSleale: e.giocoSleale, nominato: e.nominato, n: e.n === '' || e.n == null ? null : +e.n };
      break;
    }
    case 'salva': {
      const forza = !!d.forza, s = sheet;
      const dati = s.tipo === 'punto' ? { squadra: s.q, punto: s.punto, n: s.n || '' }
        : s.tipo === 'cartellino' ? { squadra: s.q, n: s.n, colore: s.colore }
          : { squadra: s.q, esce: s.esce, entra: s.entra, motivo: s.motivo, giocoSleale: !!s.giocoSleale, nominato: !!s.nominato };
      let r;
      if (s.id) r = Q4.modifica(Q, t, s.id, { ...dati, min: s.min }, { forza });
      else if (s.tipo === 'punto') { Q4.punto(Q, t, s.q, s.punto, s.n || ''); r = { ok: true, avvisi: [] }; }
      else if (s.tipo === 'cartellino') r = Q4.cartellino(Q, t, dati, { forza });
      else r = Q4.cambio(Q, t, dati, { forza });
      if (!r.ok) Object.assign(s, { errori: r.errori, avvisi: r.avvisi }); // resta aperta: si corregge o si registra comunque
      else sheet = r.avvisi.length ? { tipo: 'avviso', avvisi: r.avvisi } : null; // registrato: gli avvisi restano a schermo finché non si chiudono
      break;
    }
    case 'rientro': {
      const r = Q4.rientro(Q, t, +d.id);
      if (!r.ok && confirm(`${r.errori.join('\n')}\n\nRegistrare comunque il rientro? Decide l'arbitro.`)) Q4.rientro(Q, t, +d.id, { forza: true });
      else if (r.avvisi.length) alert(r.avvisi.join('\n'));
      break;
    }
    case 'definitiva': if (!confirm('Il giocatore non è rientrato in tempo: la sostituzione diventa definitiva. Confermi?')) return; Q4.definitiva(Q, t, +d.id); break;
    case 'del': if (!confirm('Annullare questo evento?')) return; Q.eventi = Q.eventi.filter(x => x.id !== +d.id && x.ref !== +d.id); break;
    case 'scan-gara': try {
      const testo = await scansiona(); if (!testo) return;
      const f = await decodifica(testo);
      if (f.tipo !== 'gara-arbitro') throw new Error('Questo non è il QR della gara: l\'arbitro lo trova nel passo Gara del referto.');
      Object.assign(Q.gara, { casa: f.gara.casa, ospite: f.gara.ospite, campionato: f.gara.campionato, rif: f.gara.rif });
    } catch (err) { alert(err.message); return; } break;
    case 'condividi': {
      const file = new File([JSON.stringify(esporta())], `quarto-ufficiale-${(Q.gara.casa || 'casa').replace(/\W+/g, '')}-${(Q.gara.ospite || 'ospite').replace(/\W+/g, '')}.json`, { type: 'application/json' });
      try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Dati del quarto ufficiale' }); return; } } catch { return; /* annullato */ }
      Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }).click(); return;
    }
    default: return;
  }
  save(); render();
  if (['step', 'prev', 'next'].includes(d.q4)) scrollTo(0, 0);
});

// Il file per l'arbitro: solo ciò che va nel referto, più le squadre per controllo.
export const esporta = () => ({ tipo: 'quarto-ufficiale', v: 1, gara: { casa: Q.gara.casa, ospite: Q.gara.ospite, rif: Q.gara.rif || '' }, referto: Q4.perReferto(Q, now()) });
