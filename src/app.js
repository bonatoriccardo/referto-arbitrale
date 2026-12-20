import { emptyState, pagesToPrint, score, validate, TIPI, TRASF3, valore, MATCH_KEYS, newMatch, matchState, pairsFor, nomeSquadra, LETTERE, mailInvio } from './cells.js';
import { COMITATI, CAMPIONATI } from './data.js';
import { renderPdf, countPages, fileName, overflowFields, useFonts } from './pdf.js';
import * as store from './store.js';
import * as att from './allegati.js';
import * as drive from './drive.js';
import * as q4ui from './quarto-ui.js';
import { scansiona, decodifica, codifica, mostraQr } from './passaggio.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
function set(o, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v; }

const NOME_BTN = { meta: 'Meta', trasf: 'Trasf.', puniz: 'Punizione', drop: 'Drop' };
const PASSI = [['io', 'Arbitro'], ['gara', 'Gara'], ['incontri', 'Incontri'], ['partita', 'Partita'], ['sost', 'Sostituzioni'], ['provv', 'Provvedimenti'], ['modd', 'MOD D'], ['allegati', 'Allegati'], ['invio', 'Invio']];
const steps = () => PASSI.filter(([k]) => k !== 'incontri' || S?.multi);
const ui = { view: 'home', step: 0, half: 1, scan: true, pdf: null, msg: '', inc: 0, nuovo: [0, 1] };
let S = null;
// Con più squadre i dati della partita (punti, sostituzioni, provvedimenti, orari) stanno nell'incontro scelto.
const M = () => (S.multi ? S.incontri[ui.inc] ?? newMatch(0, 1) : S);
const root = path => (S.multi && MATCH_KEYS.includes(path.split('.')[0]) ? M() : S);
const cur = () => (S.multi && S.incontri[ui.inc] ? matchState(S, ui.inc) : S); // incontro scelto come partita singola

// ---------- salvataggio
let timer, profileDirty = false;
function flush() {
  if (!timer) return;
  clearTimeout(timer); timer = null;
  S.id = store.saveReport(S);
  if (profileDirty) { store.saveProfile(S.arbitro); profileDirty = false; }
  $('#saved').textContent = store.available() ? 'Salvato' : 'Storico non disponibile su questo browser';
}
function changed(rerender = false) {
  if (ui.pdf) { URL.revokeObjectURL(ui.pdf.url); ui.pdf = null; }
  clearTimeout(timer);
  timer = setTimeout(flush, 300);
  if (rerender) render();
}
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

// ---------- componenti
const nomeTeam = q => (q == 2 ? cur().gara.ospite : cur().gara.casa) || (q == 2 ? 'Ospite' : 'Casa');
const team = q => esc(nomeTeam(q));
function field(label, path, o = {}) {
  const v = esc(get(root(path), path));
  const attrs = `data-k="${path}" ${o.mode ? `inputmode="${o.mode}"` : ''} ${o.list ? `list="${o.list}"` : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} autocomplete="${o.ac || 'off'}"`;
  const input = o.type === 'area' ? `<textarea ${attrs}>${v}</textarea>`
    : o.type === 'select' ? `<select ${attrs}><option value=""></option>${o.opts.map(x => `<option ${x === get(root(path), path) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`
    : `<input type="${o.type || 'text'}" value="${v}" ${attrs}>`;
  return `<label class="f ${o.wide ? 'wide' : ''}">${esc(label)}${input}</label>`;
}
function seg(path, options, aria) {
  const val = String(get(root(path), path) ?? '');
  return `<div class="seg" role="group" aria-label="${esc(aria)}">${options.map(([v, l]) =>
    `<button type="button" data-act="setv" data-k="${path}" data-v="${esc(v)}" aria-pressed="${val === String(v)}">${l}</button>`).join('')}</div>`;
}
const teamSeg = path => seg(path, [[1, team(1)], [2, team(2)]], 'Squadra');
const halfSeg = (path, label = 'Tempo') => seg(path, [[1, '1° tempo'], [2, '2° tempo']], label);

// Provvedimenti: scheda aperta con i campi, chiusa una riga di riepilogo come le sostituzioni.
const provv = (campi, chi) => ({ campi, nuovo: () => ({ squadra: 1, tempo: ui.half }),
  form: p => `<div class="grid">${teamSeg(`${p}.squadra`)}${halfSeg(`${p}.tempo`)}</div>
    <div class="grid">${campi.map(([k, l, m]) => field(l, `${p}.${k}`, m === 'area' ? { type: 'area', wide: true } : { mode: m })).join('')}</div>`,
  riga: e => [chi(e) || '?', `${nomeTeam(e.squadra)} · ${e.tempo}°/${e.minuto || '?'}${e.tessera ? ` · tessera ${e.tessera}` : ''}`],
  manca: e => !e.minuto || !chi(e) });
const giocatore = e => [e.maglia && `n° ${e.maglia}`, e.cognome].filter(Boolean).join(' ');
const GIOCATORE = [['minuto', 'Minuto', 'numeric'], ['maglia', 'N° maglia', 'numeric'], ['cognome', 'Cognome'], ['tessera', 'N° tessera', 'numeric']];

const LISTS = {
  sostTemp: { titolo: 'Sostituzioni temporanee', breve: 'Temporanee', add: 'Aggiungi sostituzione temporanea', nuovo: () => ({ squadra: 1, tempo: ui.half, tempoRientro: ui.half }),
    form: p => `<div class="who"><span class="lab">Esce</span>${field('N°', `${p}.nEsce`, { mode: 'numeric' })}${field('Cognome', `${p}.esce`)}</div>
      <div class="who"><span class="lab">Entra</span>${field('N°', `${p}.nEntra`, { mode: 'numeric' })}${field('Cognome', `${p}.entra`)}</div>
      <div class="when"><span class="lab">Uscita</span>${halfSeg(`${p}.tempo`, 'Tempo uscita')}${field('Minuto', `${p}.min`, { mode: 'numeric' })}</div>
      <div class="when"><span class="lab">Rientro</span>${halfSeg(`${p}.tempoRientro`, 'Tempo rientro')}${field('Minuto', `${p}.minRientro`, { mode: 'numeric', ph: 'non rientrato' })}</div>`,
    riga: e => [`esce ${[e.nEsce || '?', e.esce].filter(Boolean).join(' ')}, entra ${[e.nEntra || '?', e.entra].filter(Boolean).join(' ')}`,
      `uscita ${e.tempo}°/${e.min || '?'} · ${e.minRientro ? `rientro ${e.tempoRientro ?? e.tempo}°/${e.minRientro}` : 'non rientrato'}`],
    manca: e => !e.nEsce || !e.nEntra || !e.min },
  sostDef: { titolo: 'Sostituzioni definitive', breve: 'Definitive', add: 'Aggiungi sostituzione definitiva', nuovo: () => ({ squadra: 1, tempo: ui.half }),
    form: p => `<div class="when"><span class="lab">Quando</span>${halfSeg(`${p}.tempo`)}${field('Minuto', `${p}.al`, { mode: 'numeric' })}</div>
      <div class="who2"><span class="lab">Esce</span><span class="lab">Entra</span>
      ${field('N° maglia', `${p}.esce`, { mode: 'numeric' })}${field('N° maglia', `${p}.entra`, { mode: 'numeric' })}</div>`,
    riga: e => [`esce ${e.esce || '?'}, entra ${e.entra || '?'}`, `${e.tempo}°/${e.al || '?'}`],
    manca: e => !e.esce || !e.entra || !e.al },
  gialli: { titolo: 'Cartellini gialli', add: 'Aggiungi giallo', css: 'yellow', ...provv(GIOCATORE, giocatore) },
  secondiGialli: { titolo: 'Espulsi per 2° giallo', add: 'Aggiungi 2° giallo', chip: 'yellow2', css: 'yellow', ...provv(GIOCATORE, giocatore) },
  rossi: { titolo: 'Cartellini rossi', add: 'Aggiungi rosso', css: 'red', ...provv([...GIOCATORE, ['motivo', 'Motivo', 'area']], giocatore) },
  tesseratiEspulsi: { titolo: 'Tesserati espulsi (non giocatori)', add: 'Aggiungi tesserato espulso', css: 'red',
    ...provv([['minuto', 'Minuto', 'numeric'], ['nome', 'Cognome e nome'], ['tessera', 'N° tessera', 'numeric'], ['motivo', 'Motivo', 'area']], e => e.nome) },
};
function list(key, q) {
  const L = LISTS[key];
  if (key === 'sostTemp') M()[key].forEach(e => { e.tempoRientro ??= e.tempo; }); // referti salvati prima del campo
  const aperto = i => ui.aperto?.list === key && ui.aperto.i === i;
  const mie = M()[key].map((e, i) => [e, i]).filter(([e]) => !q || e.squadra == q);
  const items = mie.map(([e, i], n) => !aperto(i)
    ? `<div class="item riga ${L.css || ''}"><button type="button" class="sum" data-act="apri" data-list="${key}" data-i="${i}"><span class="n">${n + 1}</span>
        <span><b>${esc(L.riga(e)[0])}</b><small>${esc(L.riga(e)[1])}</small></span>${L.manca(e) ? '<span class="tag manca">Da completare</span>' : ''}</button></div>`
    : `<div class="item ${L.css || ''} aperto">
      <div class="head"><span>N. ${n + 1}</span><button type="button" class="link danger" data-act="del" data-list="${key}" data-i="${i}">Elimina</button></div>
      ${L.form(`${key}.${i}`)}<button type="button" class="btn primary" data-act="chiudi">Fatto</button>
    </div>`).join('');
  const chip = L.css ? `<span class="chip ${L.chip || L.css}" aria-hidden="true"></span>` : '';
  return `<section class="panel"><h2>${chip}${q ? L.breve : L.titolo}${mie.length ? ` <span class="count">${mie.length}</span>` : ''}</h2>
    <div class="list">${items}</div>
    <button type="button" class="btn add" data-act="add" data-list="${key}" ${q ? `data-q="${q}"` : ''}>+ ${L.add}</button></section>`;
}

// ---------- più squadre
// Selettore dell'incontro nei passi Partita, Sostituzioni e Provvedimenti.
function scelta() {
  if (!S.multi) return '';
  if (!S.incontri.length) return '<div class="alert">Nessun incontro: aggiungi le squadre nel passo Gara.</div>';
  return `<div class="inc" role="group" aria-label="Incontro">${S.incontri.map((m, i) => {
    const sc = score(m), nome = j => esc(nomeSquadra(S, j));
    return `<button type="button" data-act="match" data-i="${i}" aria-pressed="${i === ui.inc}">${i + 1}. ${nome(m.casa)}–${nome(m.ospite)}<small>${sc[1].tot}–${sc[2].tot}${m.tempi[1].fine ? ' <span class="ok">✓</span>' : ''}</small></button>`;
  }).join('')}</div>`;
}
function setMulti(on) {
  if (on === !!S.multi) return;
  if (on) { // la partita già compilata diventa il primo incontro
    S.squadre = [S.gara.casa, S.gara.ospite];
    S.incontri = [{ casa: 0, ospite: 1, ...Object.fromEntries(MATCH_KEYS.map(k => [k, S[k]])) }];
    Object.assign(S, Object.fromEntries(MATCH_KEYS.map(k => [k, emptyState()[k]])));
  } else {
    if (S.incontri.length > 1 && !confirm('Tornando a partita singola resta solo il primo incontro. Continuare?')) return;
    const m = S.incontri[0] || newMatch(0, 1);
    Object.assign(S, Object.fromEntries(MATCH_KEYS.map(k => [k, m[k]])));
    S.gara.casa = S.squadre[m.casa] || ''; S.gara.ospite = S.squadre[m.ospite] || '';
    S.squadre = []; S.incontri = [];
  }
  S.multi = on; ui.inc = 0; ui.nuovo = [0, 1];
  changed(true);
}

// ---------- passi
const VIEWS = {
  io: () => `<h1>I tuoi dati</h1><p class="hint">Li inserisci una volta: restano su questo dispositivo per i prossimi referti.</p>
    <section class="panel"><div class="grid">${field('Nome', 'arbitro.nome', { ac: 'given-name' })}${field('Cognome', 'arbitro.cognome', { ac: 'family-name' })}
    ${field('Telefono', 'arbitro.telefono', { type: 'tel', ac: 'tel' })}${field('E-mail', 'arbitro.email', { type: 'email', ac: 'email' })}
    ${field('N° tessera FIR', 'arbitro.tessera', { mode: 'numeric' })}
    ${field('Comitato', 'arbitro.comitato', { type: 'select', opts: COMITATI.map(c => c.nome), wide: true })}</div></section>
    <section class="panel"><h2>Firma</h2><p class="hint">Firma con una penna scura su un foglio bianco e fotografala: la mettiamo nel riquadro della firma di MOD A, MOD C, MOD D e cartellino. Resta solo su questo dispositivo.</p>
    ${firma() ? `<div class="firma"><img src="${firma()}" alt="La tua firma"></div>` : ''}
    <div class="row"><label class="btn primary">${firma() ? 'Rifai la foto' : 'Fotografa la firma'}<input type="file" accept="image/*" capture="environment" data-firma hidden></label>
      <label class="btn">Carica file<input type="file" accept="image/*" data-firma hidden></label>
      ${firma() ? '<button type="button" class="link danger" data-act="firma-del">Elimina</button>' : ''}</div>
    ${ui.msg ? `<div class="alert ${ui.msgErr ? 'err' : ''}">${esc(ui.msg)}</div>` : ''}</section>`,

  gara: () => `<h1>Gara</h1>
    <section class="panel"><h2>Tipo di gara</h2><div class="seg" role="group" aria-label="Tipo di gara">
      <button type="button" data-act="multi" data-v="0" aria-pressed="${!S.multi}">Partita singola</button><button type="button" data-act="multi" data-v="1" aria-pressed="${!!S.multi}">Più squadre</button></div>
      ${S.multi ? '<p class="hint" style="margin:10px 0 0">Triangolare o concentramento: inserisci le squadre, gli incontri tutti contro tutti li crea l\'app.</p>' : ''}</section>
    <section class="panel"><div class="grid">
    ${field('Data', 'gara.data', { type: 'date' })}${field('Ora', 'gara.ora', { type: 'time' })}
    ${field('Campionato', 'gara.campionato', { type: 'select', opts: [...new Set([...CAMPIONATI, S.gara.campionato].filter(Boolean))], wide: true })}
    ${S.multi ? '' : `${field('Squadra di casa', 'gara.casa')}${field('Squadra ospite', 'gara.ospite')}`}
    ${field('Località', 'gara.localita')}${field('Campo', 'gara.campo')}</div></section>
    ${S.multi ? '' : `<section class="panel"><h2>Quarto ufficiale</h2><p class="hint">Fai inquadrare il QR al quarto ufficiale: la sua app prende squadre e campionato, e a fine gara ti ripassa i dati di questa partita.</p>
      <button type="button" class="btn" data-act="qr-gara" style="width:100%">Mostra il QR della gara</button></section>`}
    ${S.multi ? `<section class="panel"><h2>Squadre <span class="count">${S.squadre.length}</span></h2><div class="list">
      ${S.squadre.map((_, i) => `<div class="squadrarow"><span class="lettera">${LETTERE[i]}</span>${field(`Squadra ${LETTERE[i]}`, `squadre.${i}`)}
        ${S.squadre.length > 2 ? `<button type="button" class="link danger" data-act="sq-del" data-i="${i}">Elimina</button>` : ''}</div>`).join('')}</div>
      ${S.squadre.length < LETTERE.length ? '<button type="button" class="btn add" data-act="sq-add">+ Aggiungi squadra</button>' : ''}</section>` : ''}
    <section class="panel"><h2>Giudici di linea</h2><div class="grid">
    ${field('1° giudice di linea', 'team.gdl1.nome')}${field('Tessera', 'team.gdl1.tessera', { mode: 'numeric' })}
    ${field('2° giudice di linea', 'team.gdl2.nome')}${field('Tessera', 'team.gdl2.tessera', { mode: 'numeric' })}</div></section>`,

  incontri: () => {
    const n = S.squadre.length, [c, o] = ui.nuovo;
    const pick = (k, sel) => `<div class="seg" role="group" aria-label="${k ? 'Ospite' : 'Casa'}">${S.squadre.map((_, i) =>
      `<button type="button" data-act="nuovo" data-k="${k}" data-v="${i}" aria-pressed="${sel === i}">${esc(nomeSquadra(S, i))}</button>`).join('')}</div>`;
    return `<h1>Incontri</h1><p class="hint">Ogni incontro ha il suo MOD A e il suo cartellino, con il proprio punteggio.</p>
    <div class="cards">${S.incontri.map((_, i) => {
      const m = matchState(S, i), sc = score(m), fatto = m.tempi[1].fine;
      return `<article class="card"><button type="button" class="open" data-act="apri-inc" data-i="${i}">
        <span class="teams"><span>${i + 1}. ${esc(m.gara.casa)}</span><span>${esc(m.gara.ospite)}</span></span>
        <span class="score">${sc[1].tot}<i>–</i>${sc[2].tot}</span>
        <span class="tag ${fatto ? 'sent' : ''}">${fatto ? 'Finito' : m.punti.length || m.tempi[0].inizio ? 'In corso' : 'Da giocare'}</span></button>
        <div class="acts">${i ? `<button type="button" class="link" data-act="inc-up" data-i="${i}">Sposta prima</button>` : ''}
          <button type="button" class="link" data-act="inc-swap" data-i="${i}">Inverti casa e ospite</button>
          <button type="button" class="link danger" data-act="inc-del" data-i="${i}">Elimina</button></div></article>`;
    }).join('') || '<div class="empty">Nessun incontro: aggiungi le squadre nel passo Gara.</div>'}</div>
    ${n >= 2 ? `<section class="panel quiet"><h2>Aggiungi un incontro</h2>
      <div class="q"><span class="t">Casa</span>${pick(0, c)}</div><div class="q"><span class="t">Ospite</span>${pick(1, o)}</div>
      <button type="button" class="btn" data-act="inc-add" ${c === o || c >= n || o >= n ? 'disabled' : ''}>+ Aggiungi incontro</button></section>` : ''}`;
  },

  partita: () => {
    const sc = score(cur()), h = ui.half;
    const add = q => Object.entries(TIPI).map(([tipo, [l, p]]) =>
      `<button type="button" data-act="punto" data-q="${q}" data-tipo="${tipo}" aria-label="Aggiungi ${NOME_BTN[tipo]} a ${team(q)}">${NOME_BTN[tipo]}<small>+${p}</small></button>`).join('')
      + (cur().gara.campionato === TRASF3 ? `<button type="button" data-act="punto" data-q="${q}" data-tipo="trasf" data-valore="3" aria-label="Aggiungi Trasf. da 3 punti a ${team(q)}">Trasf.<small>+3</small></button>` : '');
    const ev = M().punti.map((p, i) => [p, i]).filter(([p]) => p.tempo == h).map(([p, i]) => `<div class="event">
      <span><b>${NOME_BTN[p.tipo]}${valore(p) !== TIPI[p.tipo][1] ? ` (${valore(p)} punti)` : ''}</b> ${team(p.squadra)}</span>
      <button type="button" class="link danger" data-act="del" data-list="punti" data-i="${i}">Elimina</button></div>`).join('');
    return `<h1>Partita</h1>${scelta()}
    <div class="board"><div class="half"><div class="seg" role="group" aria-label="Tempo">
      ${[1, 2].map(t => `<button type="button" data-act="half" data-v="${t}" aria-pressed="${h === t}">${t}° tempo</button>`).join('')}</div></div>
      <div class="teams">${[1, 2].map(q => `<div class="team"><div class="name">${team(q)}</div><div class="pts" aria-live="polite">${sc[q].tot}</div><div class="add">${add(q)}</div></div>`).join('')}</div></div>
    <div class="q4in"><button type="button" class="btn primary" data-act="scan-q4">Inquadra il QR del quarto ufficiale</button>
      <label class="btn">Apri il file<input type="file" accept="application/json,.json" data-act="import-q4" hidden></label></div>
    ${ui.msg ? `<div class="alert ${ui.msgErr ? 'err' : ''}">${esc(ui.msg)}</div>` : ''}
    <section class="panel"><h2>Punti del ${h}° tempo</h2>
    <p class="hint">Ogni segnatura viene stampata con una X nel cartellino.</p>
    <div class="events">${ev || '<div class="empty">Tocca Meta, Trasf., Punizione o Drop sul tabellone.</div>'}</div></section>
    <section class="panel"><h2>Orari</h2>
    <div class="grid">${field('Inizio 1° tempo', 'tempi.0.inizio', { type: 'time' })}${field('Fine 1° tempo', 'tempi.0.fine', { type: 'time' })}
    ${field('Inizio 2° tempo', 'tempi.1.inizio', { type: 'time' })}${field('Fine 2° tempo', 'tempi.1.fine', { type: 'time' })}
    ${field('Ho lasciato il campo alle ore', 'uscitaCampo', { type: 'time', wide: true })}</div></section>`;
  },

  sost: () => `<h1>Sostituzioni</h1>${scelta()}<p class="hint">Le temporanee finiscono nel MOD A e nel cartellino (uscita e rientro); le definitive nel cartellino.</p>
    ${[1, 2].map(q => `<div class="squadra"><div class="sqhead">${team(q)}</div>${list('sostTemp', q)}${list('sostDef', q)}</div>`).join('')}`,

  provv: () => `<h1>Provvedimenti</h1>${scelta()}<p class="hint">Finiscono nel MOD C / C1 e, gialli e rossi, anche nel cartellino.</p>
    ${list('gialli')}${list('secondiGialli')}${list('rossi')}${list('tesseratiEspulsi')}`,

  modd: () => {
    const q = (t, path, opts) => `<div class="q"><span class="t">${t}</span>${seg(path, opts.map(o => (Array.isArray(o) ? o : [o, o])), t)}</div>`;
    const inc = S.modD.incidenti || [];
    return `<h1>MOD D</h1><section class="panel">
    ${q('Il medico era presente al campo?', 'modD.medico', ['SI', 'NO'])}
    ${q('Gli accompagnatori erano entrambi presenti?', 'modD.accompagnatori', ['SI', 'NO'])}
    ${q('Comportamento del dirigente addetto all\'arbitro', 'modD.dirigente', ['Normale', 'Censurabile'])}
    ${q('Comportamento del pubblico', 'modD.pubblico', ['Corretto', 'Scorretto'])}
    ${q('Misure d\'ordine prese dall\'ente ospitante', 'modD.ordine', [['forze', 'Forze dell\'ordine'], ['richieste', 'Richieste ma assenti'], ['non', 'Non richieste']])}
    ${q('Rilievi su terreno e spogliatoi?', 'modD.rilievi', ['NO', 'SI'])}
    ${q('Infortuni?', 'modD.infortuni', ['NO', 'SI'])}
    <div class="q"><span class="t">Incidenti avvenuti</span><div class="seg" role="group" aria-label="Incidenti">${[['prima', 'Prima'], ['durante', 'Durante'], ['dopo', 'Dopo']].map(([v, l]) =>
      `<button type="button" data-act="inc" data-v="${v}" aria-pressed="${inc.includes(v)}">${l}</button>`).join('')}</div></div></section>
    <section class="panel"><h2>Descrizione</h2><p class="hint">Descrivi nell'ordine quanto segnalato sopra.</p>
    <textarea data-k="modD.descrizione" aria-label="Descrizione" rows="8">${esc(S.modD.descrizione)}</textarea></section>`;
  },

  allegati: async () => {
    const all = await att.listAttachments(S.id);
    ui.nAtt = all.length;
    const by = att.byCategory(all);
    const thumb = a => {
      const img = a.tipo === 'application/pdf' ? '<span class="pdf">PDF</span>' : `<img alt="" src="${URL.createObjectURL(new Blob([a.bytes], { type: a.tipo }))}">`;
      return `<div class="thumb">${img}<span class="n">${esc(a.nome)}</span>
        <button type="button" class="link" data-act="att-up" data-id="${a.id}" aria-label="Sposta prima">Su</button>
        <button type="button" class="link danger" data-act="att-del" data-id="${a.id}">Elimina</button></div>`;
    };
    return `<h1>Allegati</h1><p class="hint">Fotografa i documenti cartacei: finiscono nello stesso PDF del referto, nell'ordine dei fogli.</p>
    <label class="check"><input type="checkbox" data-act="scan" ${ui.scan ? 'checked' : ''}> Effetto scansione: bianco e nero, più leggibile</label>
    ${Object.entries(att.CATEGORIE).map(([k, l]) => `<section class="panel"><h2>${l}${by[k].length ? ` <span class="count">${by[k].length}</span>` : ''}</h2>
      <div class="thumbs">${by[k].map(thumb).join('')}</div>
      <div class="row"><label class="btn primary">Scatta foto<input type="file" accept="image/*" capture="environment" data-att="${k}" hidden></label>
      <label class="btn">Carica file<input type="file" accept="image/*,application/pdf" multiple data-att="${k}" hidden></label></div></section>`).join('')}`;
  },

  invio: async () => {
    await syncFogli();
    const err = validate(S);
    assets ??= await loadAssets();
    const pagine = pagesToPrint(S), mail = pagine[0][1];
    const lunghi = [...new Set(pagine.flatMap(p => (Array.isArray(p) ? overflowFields(p[1], assets[1]) : [])))];
    const pdf = ui.pdf;
    const com = COMITATI.find(c => c.nome === S.arbitro.comitato);
    return `<h1>Invio</h1>
    ${err.length ? `<div class="alert err">Da correggere prima di creare il PDF:<ul>${err.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${lunghi.length ? `<div class="alert">Testo troppo lungo per il modulo, verrà tagliato in: ${esc(lunghi.map(k => k.replace('!', ' cella ')).join(', '))}. Accorcialo (es. nomi squadra abbreviati).</div>` : ''}
    <section class="panel"><div class="q"><span class="t">Presenza di modello "concussion"</span>${seg('mail.concussion', [[false, 'No'], [true, 'Sì']], 'Concussion')}</div>
    <div class="grid">${field('Note per la federazione', 'mail.note', { type: 'area', wide: true })}</div></section>
    <section class="panel"><h2>Fogli consegnati a parte</h2><p class="hint">Solo se non li hai allegati qui: vengono contati nel numero di fogli.</p>
    <div class="grid">${[['B', 'MOD B'], ['DAA', 'D integrativo'], ['DAE', 'DAE'], ['DOC', 'Altri doc.']].map(([k, l]) => field(l, `mail.extra.${k}`, { type: 'number', mode: 'numeric' })).join('')}</div>
    </section>
    <div class="final"><div><span class="big">${mail['Mail!J13']}</span> fogli nel referto</div>
    <button type="button" class="btn primary" data-act="pdf" ${err.length ? 'disabled' : ''}>Crea PDF</button></div>
    ${ui.msg ? `<div class="alert ${ui.msgErr ? 'err' : ''}">${esc(ui.msg)}</div>` : ''}
    ${pdf ? `<div class="row" style="margin-top:12px">
      <a class="btn" href="${pdf.url}" target="_blank" rel="noopener">Anteprima</a>
      <a class="btn" href="${pdf.url}" download="${esc(pdf.name)}">Scarica</a>
      ${navigator.canShare?.({ files: [pdf.file] }) ? '<button type="button" class="btn primary" data-act="share">Condividi</button>' : ''}
      ${drive.linked() ? '<button type="button" class="btn" data-act="drive-pdf">Salva su Google Drive</button>' : ''}
      </div>
      ${com ? `<section class="panel" style="margin-top:12px"><h2>Invia dalla tua mail federale</h2>
      <p class="hint">Va a ${esc(com.gs || com.email)}; la copia resta nella tua Posta inviata. La password serve solo a spedire: non resta sul telefono, a meno che tu scelga di ricordarla.</p>
      <div class="grid" style="grid-template-columns:1fr"><label class="f">E-mail federale<input type="email" data-posta="user" value="${esc(posta().user ?? (/@federugby\.it$/i.test(S.arbitro.email || '') ? S.arbitro.email : ''))}" placeholder="nome.cognome@federugby.it" autocomplete="username"></label>
      <label class="f">Password<input type="password" data-posta="pass" value="${esc(posta().pass || '')}" autocomplete="current-password"></label></div>
      <label class="check"><input type="checkbox" data-posta="ricorda" ${ricorda(posta()) ? 'checked' : ''}> Ricorda la password su questo telefono</label>
      ${pdf.file.size > MAX_INVIO ? `<p class="hint">Il PDF pesa ${(pdf.file.size / 1e6).toFixed(1)} MB: l'invio diretto arriva a ${MAX_INVIO / 1e6} MB. Usa meno foto oppure Scarica e invialo a mano.</p>`
        : '<div class="row" style="margin-top:12px"><button type="button" class="btn primary" data-act="invia">Invia al giudice sportivo</button><button type="button" class="btn" data-act="invia-prova">Prova: invialo a me</button></div>'}</section>` : ''}
      <div class="row" style="margin-top:12px">${S.inviato ? '<span class="tag sent">Inviato</span> <button type="button" class="btn small danger" data-act="free">Elimina gli allegati per liberare spazio</button>'
        : '<button type="button" class="btn" data-act="sent">Segna come inviato</button>'}</div>` : ''}
    <section class="panel" style="margin-top:12px"><h2>Da copiare sul portale FIR</h2>
    <p class="hint">Risultati → In attesa → tocca la gara: i campi sono in questo ordine. Si scrivono i conteggi, non i punti.</p>
    ${S.multi ? S.incontri.map((_, i) => portale(matchState(S, i), `${i + 1}. ${matchState(S, i).gara.casa} – ${matchState(S, i).gara.ospite}`)).join('') : portale(S)}
    <div class="row" style="margin-top:12px"><a class="btn" href="${PORTALE}" target="_blank" rel="noopener">Apri portale FIR</a></div></section>`;
  },
};

// Riepilogo per il popup "Referto arbitrale" del portale FIR (fir.gisa.net), nello stesso ordine: tempi, poi conteggi per tempo.
const PORTALE = 'https://fir.gisa.net/index.php';
function portale(m, titolo = '') {
  const sc = score(m), ora = v => esc(v) || '—', tempo = t => (t.inizio || t.fine ? `${ora(t.inizio)} – ${ora(t.fine)}` : '—');
  const sq = (q, ruolo) => `<p class="hint" style="margin:8px 0 0"><b>${ruolo}</b> · ${esc(q == 2 ? m.gara.ospite || 'Ospite' : m.gara.casa || 'Casa')}</p>
    <table class="nc"><tr><th class="r"></th><th>Mete</th><th>Trasf.</th><th>Puniz.</th><th>Drop</th></tr>
    ${[0, 1].map(i => `<tr><th class="r">${i + 1}°T</th>${Object.keys(TIPI).map(k => `<td>${sc[q][k][i]}</td>`).join('')}</tr>`).join('')}</table>`;
  return `${titolo ? `<h3>${esc(titolo)}</h3>` : ''}
    <table class="tabella"><tr><th>1° tempo</th><td>${tempo(m.tempi[0])}</td></tr>
    <tr><th>2° tempo</th><td>${tempo(m.tempi[1])}</td></tr>
    <tr><th>Ho lasciato il campo alle ore</th><td>${ora(m.uscitaCampo)}</td></tr>
    <tr><th>Risultato</th><td><b>${sc[1].tot} – ${sc[2].tot}</b> · disputata</td></tr></table>
    <div class="scroll">${sq(1, 'S. Ospitante')}${sq(2, 'S. Ospitata')}</div>`;
}

// Credenziali della mail federale: chiave a parte, così non finiscono nel backup né su Google Drive.
// Firma: anche lei a parte (immagine PNG come data URL), uguale per tutti i referti.
const FIRMA = 'firma.v1';
const firma = () => { try { return localStorage.getItem(FIRMA); } catch { return null; } };
const POSTA = 'posta.v1', MAX_INVIO = 4.4e6; // limite di Vercel per richiesta
// la password resta com'è: uno spazio all'inizio o alla fine può farne parte
const valorePosta = i => (i.type === 'checkbox' ? i.checked : i.dataset.posta === 'pass' ? i.value : i.value.trim());
// Password non ricordata (scelta di base, dicembre 2026): vive solo finché l'app resta aperta.
// Chi l'aveva già salvata prima della scelta la ritrova, finché non toglie la spunta.
let passMemoria = '';
const ricorda = p => p.ricorda ?? Boolean(p.pass);
function posta() {
  let p; try { p = JSON.parse(localStorage.getItem(POSTA)) || {}; } catch { p = {}; }
  return ricorda(p) ? p : { ...p, pass: passMemoria };
}
function salvaPosta(p) {
  const { pass = '', ...resto } = p;
  const r = ricorda(p);
  passMemoria = r ? '' : pass;
  try { localStorage.setItem(POSTA, JSON.stringify(r ? { ...resto, pass, ricorda: true } : { ...resto, ricorda: false })); } catch { /* spazio pieno: si reinseriscono */ }
}
async function inviaReferto(to) {
  // valori presi dai campi: l'e-mail precompilata e il riempimento automatico del telefono non sempre generano l'evento input
  const p = { ...posta() };
  document.querySelectorAll('[data-posta]').forEach(i => { p[i.dataset.posta] = valorePosta(i); });
  salvaPosta(p);
  const f = new FormData();
  if (!p.user || !p.pass) throw new Error('Inserisci la tua e-mail federale e la password.');
  const m = mailInvio(S);
  Object.entries({ user: p.user, pass: p.pass, nome: `${S.arbitro.nome} ${S.arbitro.cognome}`.trim(), to: to || p.user, subject: (to ? '' : 'PROVA - ') + m.oggetto, text: m.corpo }).forEach(([k, v]) => f.set(k, v));
  f.set('pdf', ui.pdf.file, ui.pdf.name);
  let r;
  try { r = await fetch('api/invia', { method: 'POST', body: f }); } catch { throw new Error('Nessuna connessione: riprova quando hai rete.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.errore || `Invio non riuscito (errore ${r.status}).`);
  return j.inviata ? ' La copia è nella cartella Posta inviata della tua casella federale.' : ' Non è stato possibile salvarla in Posta inviata: trovi una copia nella posta in arrivo della tua casella federale.';
}

async function syncFogli() {
  const pages = await countPages(att.byCategory(await att.listAttachments(S.id)));
  const e = S.mail.extra || {};
  for (const k of ['B', 'DAA', 'DAE', 'DOC']) S.mail.fogli[k] = (pages[k] || 0) + (+e[k] || 0);
}

let assets;
const bin = u => fetch(u).then(r => r.arrayBuffer());
async function loadAssets() {
  const [tpl, fields, reg, bold] = await Promise.all([bin('template/referto-vuoto.pdf'), fetch('src/fields.json').then(r => r.json()), bin('fonts/tahoma.ttf'), bin('fonts/tahomabd.ttf')]);
  useFonts(globalThis.fontkit, new Uint8Array(reg), new Uint8Array(bold));
  return [tpl, fields];
}
async function buildPdf() {
  assets ??= await loadAssets();
  await syncFogli();
  const by = att.byCategory(await att.listAttachments(S.id));
  const f = firma();
  const bytes = await renderPdf(null, assets[1], assets[0], pagesToPrint(S), by, f && Uint8Array.from(atob(f.split(',')[1]), ch => ch.charCodeAt(0)));
  const name = fileName(S);
  const file = new File([bytes], name, { type: 'application/pdf' });
  ui.pdf = { url: URL.createObjectURL(file), file, name };
  ui.msg = file.size > 15e6 ? `Il PDF pesa ${(file.size / 1e6).toFixed(1)} MB: potrebbe non passare via e-mail. Prova con meno foto.` : `PDF pronto: ${name}`;
  ui.msgErr = file.size > 15e6;
}

const PITCH = '<img src="brand/fir-logo-colore.png" alt="" width="88" height="101">';

const partite = () => (S.multi ? S.incontri : [S]);
const DONE = {
  io: () => S.arbitro.cognome && S.arbitro.comitato,
  gara: () => (S.multi ? S.squadre.filter(Boolean).length >= 2 : S.gara.casa && S.gara.ospite) && S.gara.data,
  incontri: () => S.incontri.length > 0,
  partita: () => partite().length && partite().every(m => m.tempi[1].fine),
  sost: () => partite().some(m => m.sostTemp.length + m.sostDef.length > 0),
  provv: () => partite().some(m => ['gialli', 'secondiGialli', 'rossi', 'tesseratiEspulsi'].some(k => m[k].length)),
  modd: () => ['medico', 'accompagnatori', 'dirigente', 'pubblico', 'ordine', 'rilievi', 'infortuni'].every(k => S.modD[k]),
  allegati: () => ui.nAtt > 0 || Object.values(S.mail.extra || {}).some(v => +v > 0), // foto/PDF caricati o fogli consegnati a parte
  invio: () => S.inviato,
};

// ---------- home
// ---------- installazione sulla schermata Home
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.view === 'home') render(); });
addEventListener('appinstalled', () => { installEvt = null; render(); });
function installa() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return ''; // già aperta come app
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!installEvt && !ios) return '';
  return `<section class="panel"><h2>Installa l'app</h2><p class="hint">Aprila dalla schermata Home come un'app: a tutto schermo e anche senza rete.</p>
    ${installEvt ? '<button type="button" class="btn primary" data-act="install">Installa</button>'
      : '<p>Su iPhone e iPad: in Safari tocca <b>Condividi</b> (il quadrato con la freccia), poi <b>Aggiungi alla schermata Home</b>.</p>'}</section>`;
}

function home() {
  const items = store.listReports();
  const fmt = d => (d ? d.split('-').reverse().join('/') : 'senza data');
  return `<div class="homehead"><h1>I tuoi referti</h1><div class="row"><button type="button" class="btn" data-act="quarto">Quarto ufficiale</button><button type="button" class="btn primary" data-act="new">+ Nuovo referto</button></div></div>
    ${store.available() ? '' : '<div class="alert err">Questo browser non permette di salvare: lo storico non verrà conservato.</div>'}
    <div class="cards">${items.map(r => `<article class="card">
      <button type="button" class="open" data-act="open" data-id="${esc(r.id)}">
        <span class="teams">${r.incontri !== undefined ? `<span class="tipo">Più squadre</span><b class="tutte">${esc(r.squadre || 'Squadre')}</b>`
          : `<span>${esc(r.casa || 'Casa')}</span><span>${esc(r.ospite || 'Ospite')}</span>`}</span>
        <span class="score">${esc(r.punteggio).replace(' - ', '<i>–</i>')}</span>
        <span class="s">${esc(fmt(r.data))}${r.campionato ? ` · ${esc(r.campionato)}` : ''}</span>
        <span class="tag ${r.stato === 'inviato' ? 'sent' : ''}">${r.stato === 'inviato' ? 'Inviato' : 'Bozza'}</span>
      </button>
      <div class="acts"><button type="button" class="link danger" data-act="rm" data-id="${esc(r.id)}">Elimina</button></div></article>`).join('')
      || `<div class="emptyhome">${PITCH}<p><b>Nessun referto ancora.</b><br>Tocca "Nuovo referto": i tuoi dati di arbitro li inserisci una volta sola.</p></div>`}</div>
    <div class="tools">${installa()}
    ${drive.configured() ? `<section class="panel"><h2>Google Drive</h2>${drive.linked()
      ? `<p class="hint">Storico e PDF nella cartella «Referti arbitrali» del tuo Drive. Su un altro telefono o PC collega lo stesso account e tocca Sincronizza.</p>
        <div class="row"><button type="button" class="btn primary" data-act="drive-sync">Sincronizza</button><button type="button" class="link" data-act="drive-off">Scollega</button></div>`
      : `<p class="hint">Salva lo storico e i PDF nel tuo Google Drive e ritrovali su ogni telefono o PC. L'app vede solo i file che crea lei.</p>
        <button type="button" class="btn" data-act="drive-on">Collega Google Drive</button>`}</section>` : ''}
    <section class="panel quiet"><h2>Backup</h2><p class="hint">Per passare i referti su un altro telefono o PC (gli allegati non sono inclusi).</p>
    <div class="row"><button type="button" class="btn" data-act="export">Esporta backup</button>
      <label class="btn">Importa backup<input type="file" accept="application/json,.json" data-act="import" hidden></label></div></section></div>
    ${ui.msg ? `<div class="alert ${ui.msgErr ? 'err' : ''}">${esc(ui.msg)}</div>` : ''}
    <p class="hint" style="margin:8px 0 0"><a href="privacy.html">Privacy</a></p>`;
}

// ---------- render
let seq = 0;
async function render() {
  const my = ++seq;
  if (ui.view === 'quarto') return q4ui.render();
  const html = ui.view === 'home' ? home() : await VIEWS[steps()[ui.step][0]]();
  if (my !== seq) return;
  $('#main').innerHTML = html;
  const edit = ui.view !== 'home';
  const sc = edit && score(cur());
  $('#ctx').innerHTML = !edit ? '' : S.multi && !S.incontri.length ? `<span class="m">${S.squadre.length} squadre</span>`
    : `<span class="m"><span class="t">${team(1)}</span><b>${sc[1].tot}–${sc[2].tot}</b><span class="t">${team(2)}</span></span>`;
  $('#steps').innerHTML = edit ? steps().map(([k, l], i) => `<button type="button" data-act="step" data-i="${i}" ${i === ui.step ? 'aria-current="step"' : ''} class="${DONE[k]() ? 'done' : ''}"><span class="n">${DONE[k]() ? '✓' : i + 1}</span>${l}</button>`).join('') : '';
  $('#nav').innerHTML = edit ? `<button type="button" class="btn" data-act="prev">${ui.step ? 'Indietro' : 'Storico'}</button>
    ${ui.step < steps().length - 1 ? `<button type="button" class="btn primary" data-act="next">Avanti: ${steps()[ui.step + 1][1]}</button>` : ''}` : '';
  $('#steps [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
const go = step => { ui.step = step; ui.msg = ''; render(); scrollTo(0, 0); };

// Tasto Indietro del telefono (Android) e gesto indietro: chiude il modulo aperto o torna al passo precedente, invece di uscire dall'app.
const trap = () => history.state?.referto || history.pushState({ referto: 1 }, '');
const untrap = () => history.state?.referto && history.back();
function toHome() { flush(); ui.view = 'home'; ui.msg = ''; untrap(); render(); syncSilently(); }
addEventListener('popstate', () => {
  if (ui.view !== 'edit') return;
  if (ui.aperto) { ui.aperto = null; render(); } else if (ui.step) go(ui.step - 1); else { toHome(); return; }
  trap();
});

function openReport(s, step) {
  if (S) flush();
  S = s; ui.view = 'edit'; ui.half = 1; ui.pdf = null; ui.msg = ''; ui.inc = 0; ui.nuovo = [0, 1];
  for (const [k, v] of Object.entries(emptyState())) S[k] ??= v; // referti salvati da versioni precedenti
  ui.nAtt = 0;
  trap();
  if (S.id) att.listAttachments(S.id).then(l => { if (l.length && S.id === s.id) { ui.nAtt = l.length; render(); } }).catch(() => {}); // la spunta degli allegati anche prima di aprire il passo
  go(step);
}

// ---------- eventi
document.addEventListener('input', e => {
  const pk = e.target.dataset?.posta;
  if (pk) { salvaPosta({ ...posta(), [pk]: valorePosta(e.target) }); return; }
  const k = e.target.dataset?.k;
  if (!k || !S) return;
  set(root(k), k, e.target.value);
  if (k.startsWith('arbitro.')) profileDirty = true;
  changed(e.target.tagName === 'SELECT');
});

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.k?.startsWith('mail.extra')) render(); // ricalcola il totale fogli solo a campo confermato, per non perdere il focus
  else if ('firma' in t.dataset && t.files[0]) {
    try { localStorage.setItem(FIRMA, await att.processFirma(t.files[0])); ui.msg = ''; } catch (err) { alertMsg(err.name === 'QuotaExceededError' ? 'Spazio pieno: non riesco a salvare la firma.' : err.message); }
    changed(true);
  } else if (t.dataset.att && t.files.length) {
    if (!S.id) S.id = store.saveReport(S);
    for (const f of t.files) {
      try { await att.addAttachment(S.id, t.dataset.att, f, ui.scan); } catch (err) { console.error(err); alertMsg(`Allegato non leggibile: ${f.name}`); }
    }
    changed(true);
  } else if (t.dataset.act === 'scan') ui.scan = t.checked;
  else if (t.dataset.act === 'import-q4' && t.files[0]) {
    try { if (importaQuarto(JSON.parse(await t.files[0].text()))) changed(); } catch (err) { alertMsg(err instanceof SyntaxError ? 'File non valido.' : err.message); }
    t.value = ''; render();
  } else if (t.dataset.act === 'import' && t.files[0]) {
    try { const r = store.importBackup(await t.files[0].text()); ui.msg = `Backup importato: ${r.aggiunti} nuovi referti, ${r.aggiornati} aggiornati.`; }
    catch (err) { ui.msg = err.message; }
    render();
  }
});
// Dati del quarto ufficiale nell'incontro aperto: si controlla un riepilogo e si conferma; poi si corregge nei singoli passi.
function importaQuarto(f) {
  if (f?.tipo !== 'quarto-ufficiale' || !f.referto) throw new Error('Questo non è un file del quarto ufficiale.');
  const r = f.referto, n = (k, q) => r[k].filter(e => e.squadra === q).length;
  const pt = q => r.punti.filter(p => p.squadra === q).reduce((x, p) => x + (TIPI[p.tipo]?.[1] || 0), 0);
  const altra = f.gara?.rif && S.id && f.gara.rif !== S.id ? '⚠ Questi dati sono di una gara preparata da un altro referto.\n\n' : '';
  const testo = altra + `Gara del quarto ufficiale: ${f.gara.casa || 'Casa'} ${pt(1)} – ${pt(2)} ${f.gara.ospite || 'Ospite'}\n`
    + `Nel referto (${nomeTeam(1)} – ${nomeTeam(2)}) sostituisco:\n• punteggio: ${r.punti.length} segnature\n• orari dei tempi\n`
    + `• sostituzioni definitive: ${n('sostDef', 1)} + ${n('sostDef', 2)}\n• temporanee: ${n('sostTemp', 1)} + ${n('sostTemp', 2)}\n`
    + `• gialli/rossi: ${r.gialli.length + r.secondiGialli.length + r.rossi.length} (poi aggiungi cognome e tessera)\n\nProcedo?`;
  if (!confirm(testo)) return false;
  const m = M();
  // squadre vuote nel referto: le prende dal quarto ufficiale (non nei triangolari, dove sono scelte da elenco)
  if (!S.multi) for (const k of ['casa', 'ospite']) if (!S.gara[k] && f.gara?.[k]) S.gara[k] = f.gara[k];
  m.tempi = r.tempi.map((x, i) => ({ inizio: x.inizio || m.tempi[i]?.inizio || '', fine: x.fine || m.tempi[i]?.fine || '' }));
  for (const k of ['punti', 'sostTemp', 'sostDef', 'gialli', 'secondiGialli', 'rossi']) m[k] = r[k];
  ui.msg = 'Dati del quarto ufficiale importati: controlla i passi Sostituzioni e Provvedimenti.'; ui.msgErr = false;
  return true;
}
const alertMsg = m => { ui.msg = m; ui.msgErr = true; };

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b || b.tagName === 'INPUT') return;
  const d = b.dataset;
  switch (d.act) {
    case 'qr-gara': {
      const g = S.gara;
      if (!g.casa || !g.ospite) { alertMsg('Prima scrivi le due squadre.'); render(); break; }
      flush(); // serve l'id del referto: i dati del quarto ufficiale torneranno qui
      mostraQr(await codifica({ tipo: 'gara-arbitro', v: 1, gara: { casa: g.casa, ospite: g.ospite, campionato: g.campionato, rif: S.id || '' } }),
        'QR della gara', `${esc(g.casa)} – ${esc(g.ospite)}. Il quarto ufficiale tocca «Inquadra il QR dell'arbitro» nel passo Gara della sua app.`);
      break;
    }
    case 'scan-q4': try {
      const t = await scansiona();
      if (t && importaQuarto(await decodifica(t))) changed();
    } catch (err) { alertMsg(err.message); } render(); break;
    case 'quarto': ui.view = 'quarto'; ui.msg = ''; $('#saved').textContent = ''; q4ui.apri(() => { q4ui.chiudi(); ui.view = 'home'; render(); scrollTo(0, 0); }); scrollTo(0, 0); break;
    case 'new': { const s = emptyState(); const p = store.loadProfile(); if (p) s.arbitro = p; openReport(s, p?.cognome ? 1 : 0); break; }
    case 'open': openReport(store.getReport(d.id), 1); break;
    case 'rm': if (confirm('Eliminare questo referto e i suoi allegati?')) { store.deleteReport(d.id); await att.removeAll(d.id).catch(() => {}); render(); } break;
    case 'export': {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([store.exportBackup()], { type: 'application/json' })), download: `referti-backup-${new Date().toISOString().slice(0, 10)}.json` });
      a.click(); break;
    }
    case 'step': go(+d.i); break;
    case 'prev': ui.step ? go(ui.step - 1) : toHome(); break;
    case 'next': go(ui.step + 1); break;
    case 'half': ui.half = +d.v; render(); break;
    case 'punto': M().punti.push({ squadra: +d.q, tempo: ui.half, tipo: d.tipo, ...(d.valore && { valore: +d.valore }) }); changed(true); break;
    case 'setv': {
      const o = root(d.k), cur = get(o, d.k);
      const v = typeof cur === 'number' || /\.(squadra|tempo|tempoRientro)$/.test(d.k) ? +d.v : d.v === 'true' ? true : d.v === 'false' ? false : d.v;
      set(o, d.k, String(cur) === String(v) && !/\.(squadra|tempo|tempoRientro)$|concussion/.test(d.k) ? '' : v); // un secondo tocco toglie la scelta
      changed(true); break;
    }
    case 'inc': { const l = S.modD.incidenti ||= []; l.includes(d.v) ? l.splice(l.indexOf(d.v), 1) : l.push(d.v); changed(true); break; }
    case 'add': M()[d.list].push({ ...LISTS[d.list].nuovo(), ...(d.q && { squadra: +d.q }) }); ui.aperto = { list: d.list, i: M()[d.list].length - 1 }; changed(true); break;
    case 'del': M()[d.list].splice(+d.i, 1); ui.aperto = null; changed(true); break;
    case 'multi': setMulti(d.v === '1'); break;
    case 'sq-add': S.squadre.push(''); S.incontri.push(...pairsFor(S.squadre.length - 1).map(([a, b]) => newMatch(a, b))); changed(true); break;
    case 'sq-del': {
      const k = +d.i, giocati = S.incontri.filter(m => (m.casa === k || m.ospite === k) && m.punti.length).length;
      if (giocati && !confirm(`Eliminare ${nomeSquadra(S, k)} e i suoi incontri già compilati?`)) break;
      S.squadre.splice(k, 1);
      S.incontri = S.incontri.filter(m => m.casa !== k && m.ospite !== k);
      for (const m of S.incontri) { if (m.casa > k) m.casa--; if (m.ospite > k) m.ospite--; }
      ui.inc = 0; ui.nuovo = [0, 1]; changed(true); break;
    }
    case 'match': ui.inc = +d.i; ui.aperto = null; render(); break;
    case 'apri-inc': ui.inc = +d.i; go(ui.step + 1); break;
    case 'inc-up': { const i = +d.i; [S.incontri[i - 1], S.incontri[i]] = [S.incontri[i], S.incontri[i - 1]]; ui.inc = 0; changed(true); break; }
    case 'inc-swap': { const m = S.incontri[+d.i]; [m.casa, m.ospite] = [m.ospite, m.casa]; changed(true); break; }
    case 'inc-del': {
      const m = S.incontri[+d.i];
      if (m.punti.length && !confirm('Eliminare questo incontro già compilato?')) break;
      S.incontri.splice(+d.i, 1); ui.inc = 0; changed(true); break;
    }
    case 'nuovo': ui.nuovo[+d.k] = +d.v; render(); break;
    case 'inc-add': S.incontri.push(newMatch(...ui.nuovo)); changed(true); break;
    case 'apri': ui.aperto = { list: d.list, i: +d.i }; render(); break;
    case 'chiudi': ui.aperto = null; render(); break;
    case 'att-del': await att.removeAttachment(d.id); changed(true); break;
    case 'att-up': await att.moveUp(S.id, d.id); render(); break;
    case 'pdf':
      b.disabled = true; b.textContent = 'Creo il PDF…';
      try { await buildPdf(); } catch (err) { alertMsg(err.message); }
      render(); break;
    case 'share': try { await navigator.share({ files: [ui.pdf.file], title: ui.pdf.name }); } catch { /* annullato */ } break;
    case 'sent': store.markSent(S.id); S.inviato = true; render(); break;
    case 'invia-prova':
      b.disabled = true; b.textContent = 'Invio in corso…';
      try { const copia = await inviaReferto(); ui.msg = `Prova riuscita: il referto è partito dalla tua casella verso ${posta().user}. Controlla che sia arrivato.${copia}`; ui.msgErr = false; } catch (err) { alertMsg(err.message); }
      render(); break;
    case 'invia': {
      const com = COMITATI.find(c => c.nome === S.arbitro.comitato);
      if (!com || !confirm(`${S.inviato ? 'Questo referto risulta già inviato. Inviarlo di nuovo' : 'Inviare il referto'} a ${com.gs || com.email}?`)) break;
      b.disabled = true; b.textContent = 'Invio in corso…';
      try { const copia = await inviaReferto(com.gs || com.email); store.markSent(S.id); S.inviato = true; ui.msg = `Referto inviato a ${com.gs || com.email}.${copia}`; ui.msgErr = false; } catch (err) { alertMsg(err.message); }
      render(); break;
    }
    case 'drive-on': case 'drive-sync': case 'drive-pdf': {
      b.disabled = true;
      try {
        if (d.act === 'drive-on') await drive.connect();
        if (d.act === 'drive-pdf') { await drive.savePdf(ui.pdf.file, ui.pdf.name); ui.msg = `PDF salvato su Google Drive: ${ui.pdf.name}`; }
        const r = await drive.sync();
        if (d.act !== 'drive-pdf') ui.msg = `Sincronizzato con Google Drive${r.aggiunti + r.aggiornati ? `: ${r.aggiunti} nuovi referti, ${r.aggiornati} aggiornati` : ''}.`;
        ui.msgErr = false;
      } catch (err) { alertMsg(err.message); }
      render(); break;
    }
    case 'drive-off': drive.disconnect(); ui.msg = 'Google Drive scollegato. I referti restano su questo dispositivo e nel tuo Drive.'; ui.msgErr = false; render(); break;
    case 'install': installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; render(); }); break;
    case 'firma-del': if (confirm('Eliminare la firma?')) { localStorage.removeItem(FIRMA); changed(true); } break;
    case 'free': await att.removeAll(S.id); ui.msg = 'Allegati eliminati da questo dispositivo.'; ui.msgErr = false; render(); break;
  }
});

const syncSilently = () => drive.ready() && drive.sync().then(() => ui.view === 'home' && render()).catch(() => { /* riproverà col tasto Sincronizza */ });
$('#home').addEventListener('click', () => { if (ui.view === 'quarto') { q4ui.chiudi(); ui.view = 'home'; } return S && ui.view !== 'home' ? toHome() : render(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const primaVolta = !navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  // nuova versione installata: si ricarica da sola (salvando prima il referto aperto), così l'arbitro non resta sulla vecchia
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (primaVolta) return; if (S) flush(); location.reload(); });
  // l'app installata sul telefono resta aperta in sottofondo per giorni: controlla gli aggiornamenti anche quando torna in primo piano
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {}));
}
render();
