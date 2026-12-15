// Controllo a larghezza telefono: ogni passo, con dati lunghi e moduli aperti, cerca scorrimento orizzontale,
// campi che escono dal loro riquadro e controlli che si sovrappongono. node tools/audit-mobile.mjs <cartella-screenshot>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
const [shots] = process.argv.slice(2);
const TYPES = { '.ttf': 'font/ttf', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pdf': 'application/pdf', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const browser = await chromium.launch();
const problemi = [];
for (const width of [320, 360, 390]) for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: scheme });
  await ctx.route('https://referto.test/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/$/, '/index.html');
    try { route.fulfill({ body: readFileSync(new URL(`..${path}`, import.meta.url)), contentType: TYPES[extname(path)] || 'application/octet-stream' }); }
    catch { route.fulfill({ status: 404, body: '' }); }
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => problemi.push(`${width}: errore JS ${e.message}`));
  await page.goto('https://referto.test/');
  const check = async nome => {
    const r = await page.evaluate(() => {
      const out = [], W = innerWidth;
      if (document.documentElement.scrollWidth > W + 1) out.push(`scorrimento orizzontale (${document.documentElement.scrollWidth}px)`);
      const els = [...document.querySelectorAll('main input, main select, main textarea, main button, main label.btn, .nav .btn, .bar *')].filter(e => e.offsetParent && e.getClientRects().length);
      const desc = e => `${e.tagName.toLowerCase()}${e.dataset.k ? `[${e.dataset.k}]` : ''}${e.dataset.act ? `{${e.dataset.act}}` : ''} "${(e.textContent || e.value || '').trim().slice(0, 25)}"`;
      for (const e of els) {
        const b = e.getBoundingClientRect();
        if (b.right > W + 1 || b.left < -1) if (!e.closest('.steps, .inc')) out.push(`fuori schermo: ${desc(e)} ${Math.round(b.left)}–${Math.round(b.right)}`);
        if (e.scrollWidth > e.clientWidth + 2 && /^(BUTTON|A|LABEL)$/.test(e.tagName) && getComputedStyle(e).overflow !== 'visible') out.push(`testo tagliato: ${desc(e)}`);
      }
      const ctl = els.filter(e => /INPUT|SELECT|TEXTAREA/.test(e.tagName) || e.closest('main'));
      for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) {
        const a = ctl[i], b = ctl[j];
        if (a.contains(b) || b.contains(a)) continue;
        const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
        const ox = Math.min(p.right, q.right) - Math.max(p.left, q.left), oy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (ox > 2 && oy > 2) out.push(`sovrapposti: ${desc(a)} / ${desc(b)}`);
      }
      // controlli piccoli da toccare
      for (const e of els) { const b = e.getBoundingClientRect(); if (e.closest('main, .nav') && /BUTTON|SELECT|INPUT/.test(e.tagName) && e.type !== 'checkbox' && b.height < 40) out.push(`troppo basso da toccare (${Math.round(b.height)}px): ${desc(e)}`); }
      return out;
    });
    for (const x of new Set(r)) problemi.push(`${width}px ${scheme} · ${nome}: ${x}`);
    if (scheme === 'light' && width === 360) await page.screenshot({ path: `${shots}/${nome}.png`, fullPage: true });
  };
  const LUNGO = 'Associazione Sportiva Dilettantistica Rugby Valpolicella';
  await check('storico-vuoto');
  await page.click('text=Nuovo referto');
  await page.fill('[data-k="arbitro.nome"]', 'Massimiliano');
  await page.fill('[data-k="arbitro.cognome"]', 'Dell\'Acqua Bellavista');
  await page.selectOption('[data-k="arbitro.comitato"]', 'Comitato Regionale Veneto');
  await check('arbitro');
  await page.click('text=Avanti');
  await page.fill('[data-k="gara.casa"]', LUNGO); await page.fill('[data-k="gara.ospite"]', 'CUS Padova Rugby');
  await page.fill('[data-k="gara.data"]', '2026-12-06'); await page.fill('[data-k="gara.ora"]', '14:30');
  await page.selectOption('[data-k="gara.campionato"]', 'SERIE A ELITE MASCHILE');
  await page.click('[data-act="multi"][data-v="0"]').catch(() => {});
  await check('gara-singola');
  for (const [i, nome] of [[2, 'partita'], [3, 'sostituzioni'], [4, 'provvedimenti'], [5, 'modd'], [6, 'allegati'], [7, 'invio']]) {
    await page.click(`[data-act="step"][data-i="${i}"]`);
    await page.waitForTimeout(150);
    if (nome === 'partita') { for (const t of ['meta', 'trasf', 'puniz', 'drop']) await page.click(`[data-act="punto"][data-q="1"][data-tipo="${t}"]`); }
    if (nome === 'sostituzioni') { await page.click('[data-act="add"][data-list="sostTemp"]'); }
    if (nome === 'provvedimenti') { await page.click('[data-act="add"][data-list="gialli"]'); await page.click('[data-act="add"][data-list="rossi"]'); }
    await page.waitForTimeout(150);
    await check(nome);
  }
  await page.click('[data-act="step"][data-i="1"]');
  await page.click('[data-act="multi"][data-v="1"]');
  await page.click('[data-act="sq-add"]'); await page.fill('[data-k="squadre.2"]', 'Rugby Lago di Garda Femminile');
  await check('gara-multi');
  await page.click('[data-act="step"][data-i="2"]'); await check('incontri');
  await page.click('[data-act="step"][data-i="3"]'); await check('partita-multi');
  await page.click('[data-act="step"][data-i="4"]'); await page.click('[data-act="add"][data-list="sostDef"]').catch(() => {}); await check('sost-multi');
  await page.click('#home'); await check('storico');
  await ctx.close();
}
await browser.close();
console.log([...new Set(problemi)].join('\n') || 'nessun problema');
