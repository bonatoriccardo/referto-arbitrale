// Prova completa nel browser: node test/e2e.mjs <cartella-screenshot>
// I file dell'app sono serviti da disco tramite page.route, senza avviare un server.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
const [shots] = process.argv.slice(2);
const url = 'https://referto.test/';
const TYPES = { '.ttf': 'font/ttf', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
await ctx.route('https://referto.test/**', route => {
  const path = new URL(route.request().url()).pathname.replace(/^\/$/, '/index.html');
  try { route.fulfill({ body: readFileSync(new URL(`..${path}`, import.meta.url)), contentType: TYPES[extname(path)] || 'application/octet-stream' }); }
  catch { route.fulfill({ status: 404, body: '' }); }
});
await ctx.route('https://fonts.googleapis.com/**', r => r.abort());
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const shot = n => page.screenshot({ path: `${shots}/${n}.png`, fullPage: true });
await page.goto(url);
await shot('0-storico-vuoto');
await page.click('text=Nuovo referto');
await page.fill('[data-k="arbitro.nome"]', 'Mario');
await page.fill('[data-k="arbitro.cognome"]', 'Rossi');
await page.fill('[data-k="arbitro.tessera"]', '123456');
await page.selectOption('[data-k="arbitro.comitato"]', 'Comitato Regionale Veneto');
await page.click('text=Avanti');
await page.fill('[data-k="gara.data"]', '2026-11-29');
await page.selectOption('[data-k="gara.campionato"]', 'SERIE B');
await page.fill('[data-k="gara.casa"]', 'Rugby Casa');
await page.fill('[data-k="gara.ospite"]', 'Rugby Ospite');
await page.click('text=Avanti');
const b = (q, t) => page.locator('.board .team').nth(q - 1).locator(`button:has-text("${t}")`);
await b(1, 'Meta').click(); await b(1, 'Trasf.').click(); await b(2, 'Punizione').click();
if (await page.locator('[data-k^="punti."]').count()) { console.error('Campo minuto delle segnature ancora presente'); process.exit(1); }
await shot('2-partita');
await page.click('text=Avanti');
await page.click('text=Avanti'); // sostituzioni
await page.locator('[data-list="gialli"][data-act="add"]').click();
await page.fill('[data-k="gialli.0.cognome"]', 'Neri');
await page.fill('[data-k="gialli.0.maglia"]', '7');
await page.fill('[data-k="gialli.0.minuto"]', '12');
await page.locator('[data-list="rossi"][data-act="add"]').click(); // chiude il giallo nella riga di riepilogo
if (!(await page.locator('[data-act="apri"][data-list="gialli"]').innerText()).includes('n° 7 Neri')) { console.error('Manca il riepilogo del giallo'); process.exit(1); }
await page.click('[data-act="del"][data-list="rossi"]');
await shot('4-provvedimenti');
await page.click('text=Avanti');
await page.click('[data-k="modD.medico"][data-v="SI"]');
await page.click('text=Avanti');
await page.locator('input[data-att="B"]').first().setInputFiles('test/fixtures/orizzontale.jpg');
await page.waitForSelector('.thumb', { timeout: 10000 }).catch(async e => { console.log('MAIN:', (await page.locator('main').innerText()).slice(0, 600)); throw e; });
await shot('5-allegati');
for (const [i, n] of [[4, 'Provvedimenti'], [6, 'Allegati']])
  if (!(await page.getAttribute(`[data-act=step][data-i="${i}"]`, 'class'))?.includes('done')) { console.error(`Manca la spunta su ${n}`); process.exit(1); }
await page.click('text=Avanti');
await page.locator('[data-k="mail.extra.DAE"]').pressSequentially('12', { delay: 400 });
if (await page.inputValue('[data-k="mail.extra.DAE"]') !== '12') { console.error('Il campo fogli perde il focus'); process.exit(1); }
await page.locator('[data-k="mail.extra.DAE"]').fill('');
await page.locator('[data-k="mail.extra.DAE"]').blur();
await page.click('text=Crea PDF');
await page.waitForSelector('text=PDF pronto');
await shot('6-invio');
if (!(await page.locator('main').innerText()).includes('Da copiare sul portale FIR')) { console.error('Manca il riepilogo per il portale FIR'); process.exit(1); }
// invio diretto dalla mail federale (funzione Vercel finta)
let inviato;
await page.route('**/api/invia', r => { inviato = r.request().postDataBuffer().toString('latin1'); r.fulfill({ json: { ok: true } }); });
// e-mail precompilata dai dati dell'arbitro, senza toccarla: deve partire lo stesso
await page.evaluate(() => { document.querySelector('[data-posta="user"]').value = 'mario.rossi@federugby.it'; });
await page.fill('[data-posta="pass"]', 'segreta');
await page.click('text=Prova: invialo a me');
await page.waitForSelector('text=Prova riuscita');
if (!/mario\.rossi@federugby\.it\r\n[^]*PROVA - Referto/.test(inviato)) { console.error('Prova: destinatario o oggetto sbagliati'); process.exit(1); }
page.once('dialog', d => d.accept());
await page.click('text=Invia al giudice sportivo');
await page.waitForSelector('text=Referto inviato a gsr@crvenetorugby.it');
if (!/mario\.rossi@federugby\.it/.test(inviato) || !/%PDF/.test(inviato)) { console.error('Invio diretto: dati mancanti'); process.exit(1); }
if (/segreta/.test(await page.evaluate(() => localStorage.getItem('referti.v1')))) { console.error('Password finita nello storico'); process.exit(1); }
// di base la password non resta sul telefono; con la spunta sì
if (/segreta/.test(await page.evaluate(() => localStorage.getItem('posta.v1')))) { console.error('Password salvata senza la spunta'); process.exit(1); }
await page.check('[data-posta="ricorda"]');
if (!/segreta/.test(await page.evaluate(() => localStorage.getItem('posta.v1')))) { console.error('Password non ricordata con la spunta'); process.exit(1); }
await shot('6b-inviato');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Scarica')]);
await dl.saveAs(`${shots}/referto.pdf`);
// ricarica: il referto deve essere nello storico
await page.reload();
await page.waitForSelector('.card');
const card = await page.textContent('.card');
await shot('7-storico');
await browser.close();
if (errors.length) { console.error('Errori JS:', errors); process.exit(1); }
if (!/Rugby Casa/.test(card) || !/7\s*[–-]\s*3/.test(card)) { console.error('Storico errato:', card); process.exit(1); }
console.log('E2E OK');
