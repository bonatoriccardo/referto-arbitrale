// Prova nel browser del triangolare: node tools/e2e-multi.mjs <cartella-screenshot>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
const [shots] = process.argv.slice(2);
const TYPES = { '.ttf': 'font/ttf', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pdf': 'application/pdf', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true });
await ctx.route('https://referto.test/**', route => {
  const path = new URL(route.request().url()).pathname.replace(/^\/$/, '/index.html');
  try { route.fulfill({ body: readFileSync(new URL(`..${path}`, import.meta.url)), contentType: TYPES[extname(path)] || 'application/octet-stream' }); }
  catch { route.fulfill({ status: 404, body: '' }); }
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const shot = n => page.screenshot({ path: `${shots}/${n}.png`, fullPage: true });
await page.goto('https://referto.test/');
await page.click('text=Nuovo referto');
await page.fill('[data-k="arbitro.cognome"]', 'Rossi');
await page.selectOption('[data-k="arbitro.comitato"]', 'Comitato Regionale Veneto');
await page.click('text=Avanti');
await page.fill('[data-k="gara.data"]', '2026-12-06');
await page.fill('[data-k="gara.casa"]', 'Rugby Paese');
await page.fill('[data-k="gara.ospite"]', 'Rugby Monti');
await page.click('[data-act="multi"][data-v="1"]');
await page.click('[data-act="sq-add"]');
await page.fill('[data-k="squadre.2"]', 'Rugby Lago');
await page.selectOption('[data-k="gara.campionato"]', 'U14');
await shot('1-gara');
await page.click('text=Avanti: Incontri');
await shot('2-incontri');
await page.click('[data-act="apri-inc"][data-i="1"]');
for (const t of ['meta', 'trasf']) await page.click(`[data-act="punto"][data-q="2"][data-tipo="${t}"]`);
await page.click('[data-act="punto"][data-q="1"][data-tipo="meta"]');
await page.fill('[data-k="tempi.1.fine"]', '11:30');
await shot('3-partita');
await page.click('[data-act="match"][data-i="0"]');
await page.click('[data-act="punto"][data-q="1"][data-tipo="drop"]');
await page.click('text=Avanti: Sostituzioni');
await page.click('[data-act="match"][data-i="1"]');
await shot('4-sostituzioni');
await page.click('[data-act="step"][data-i="8"]');
await page.waitForSelector('[data-act="pdf"]');
await page.click('[data-act="pdf"]');
await page.waitForSelector('a[download]');
await shot('5-invio');
const dl = page.waitForEvent('download');
await page.click('a[download]');
await (await dl).saveAs(`${shots}/triangolare.pdf`);
// tasto Indietro del telefono: passo precedente, poi storico, senza uscire dall'app
const passo = () => page.textContent('[aria-current="step"]');
const prima = await passo();
await page.goBack(); await page.waitForTimeout(200);
if ((await passo()) === prima) throw new Error('Indietro non torna al passo precedente');
for (let i = 0; i < 12 && await page.$('[aria-current="step"]'); i++) { await page.goBack(); await page.waitForTimeout(150); }
if (!await page.$('text=I tuoi referti')) throw new Error('Indietro non torna allo storico');
await page.click('[data-act="open"]'); await page.click('#home');
if (!await page.$('text=I tuoi referti')) throw new Error('Il logo non torna allo storico');
await shot('6-storico');
await browser.close();
if (errors.length) { console.error(errors); process.exit(1); }
console.log('ok');
