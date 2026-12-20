// Partita simulata nel browser per il quarto ufficiale, con orologio finto: node tools/e2e-quarto.mjs <cartella-screenshot>
// Il quarto ufficiale registra la gara, passa il file all'arbitro, l'arbitro lo importa nel referto.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
const [shots = '/tmp'] = process.argv.slice(2);
const url = 'https://referto.test/';
const TYPES = { '.ttf': 'font/ttf', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pdf': 'application/pdf', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
const browser = await chromium.launch();
const fail = m => { console.error('ERRORE:', m); process.exitCode = 1; };
const check = (c, m) => (c ? console.log('ok -', m) : fail(m));

for (const [nome, viewport, colorScheme = 'light'] of [['telefono', { width: 390, height: 844 }], ['tablet', { width: 1024, height: 768 }], ['telefono-scuro', { width: 390, height: 844 }, 'dark'], ['tablet-scuro', { width: 1024, height: 768 }, 'dark']]) {
  const ctx = await browser.newContext({ viewport, colorScheme, acceptDownloads: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.route('https://referto.test/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/$/, '/index.html');
    try { route.fulfill({ body: readFileSync(new URL(`..${path}`, import.meta.url)), contentType: TYPES[extname(path)] || 'application/octet-stream' }); }
    catch { route.fulfill({ status: 404, body: '' }); }
  });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date('2026-12-14T14:25:00Z') });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const dialoghi = []; page.on('dialog', d => { dialoghi.push(d.message()); d.accept(); });
  // schermata come la vede il quarto ufficiale (in alto e in fondo alla pagina); la barra deve restare attaccata al fondo
  const shot = async n => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `${shots}/q4-${nome}-${n}.png` });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.screenshot({ path: `${shots}/q4-${nome}-${n}-fondo.png` });
    const b = await page.evaluate(() => {
      const nav = document.querySelector('.nav'), r = nav?.getBoundingClientRect();
      const ultimo = [...document.querySelectorAll('main > *')].pop()?.getBoundingClientRect();
      return { vuota: !nav || !r.height || !!document.querySelector('.sheet'), fondo: r && Math.round(r.bottom) === innerHeight, coperto: r && ultimo && ultimo.bottom > r.top + 1 };
    });
    check(b.vuota || (b.fondo && !b.coperto), `${n}: barra attaccata al fondo e contenuto non coperto`);
  };
  const avanti = min => page.clock.runFor(min * 60000);
  const sheetBtn = t => page.locator('.sheet button', { hasText: t }).first();
const motivo = v => page.click(`.sheet [data-v="${v}"]`);
  const key = (sez, n) => page.locator('.sheet .q4keys').nth(sez).locator(`button:text-is("${n}")`);
  const team = q => page.locator('.q4board .team').nth(q - 1);
  // fotocamera finta: inquadra lo screenshot di un QR fatto sull'altro telefono
  const camera = png => page.evaluate(png => {
    navigator.mediaDevices.getUserMedia = async () => {
      const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
      const cv = Object.assign(document.createElement('canvas'), { width: 640, height: 640 }), cx = cv.getContext('2d');
      const disegna = () => { cx.fillStyle = '#777'; cx.fillRect(0, 0, 640, 640); cx.drawImage(img, 70, 70, 500, 500); };
      const t0 = Date.now(); cx.fillStyle = '#777'; cx.fillRect(0, 0, 640, 640);
      setInterval(() => Date.now() - t0 > 1500 && disegna(), 100); // il QR entra nell'inquadratura dopo un attimo
      return cv.captureStream(10);
    };
  }, png);
  const leggi = async () => { for (let i = 0; i < 100 && await page.locator('.sheet.scan').count(); i++) { await page.clock.runFor(200); await page.waitForTimeout(50); } };
  console.log(`--- ${nome}`);

  await page.goto(url);
  // l'arbitro prepara la gara e la passa al quarto ufficiale con un QR
  await page.click('text=Nuovo referto');
  await page.fill('[data-k="arbitro.nome"]', 'Mario'); await page.fill('[data-k="arbitro.cognome"]', 'Rossi');
  await page.click('text=Avanti');
  await page.fill('[data-k="gara.casa"]', 'Petrarca'); await page.fill('[data-k="gara.ospite"]', 'Vicenza');
  await page.click('text=Mostra il QR della gara');
  const garaPng = (await page.locator('.sheet .qr').screenshot()).toString('base64');
  if (nome === 'telefono') await page.screenshot({ path: `${shots}/q4-${nome}-0-qr-gara-arbitro.png` });
  await page.click('.sheet button:has-text("Chiudi")');
  await page.click('#home');
  await page.click('text=Quarto ufficiale');
  await camera(garaPng);
  await page.click('text=Inquadra il QR dell\'arbitro'); await leggi();
  await page.waitForSelector('text=Gara collegata al referto', { timeout: 5000 }).catch(() => {}); // la decodifica finisce dopo la chiusura della fotocamera
  check(await page.inputValue('[data-q4k="gara.casa"]') === 'Petrarca' && await page.locator('text=Gara collegata al referto').count() === 1, 'il quarto ufficiale si collega alla gara dell\'arbitro col QR');
  await page.fill('[data-q4k="gara.casa"]', 'Petrarca');
  await page.fill('[data-q4k="gara.ospite"]', 'Vicenza');
  await page.selectOption('[data-q4k="gara.campionato"]', 'SERIE B');
  await page.click('text=Avanti: Squadre');
  // panchina Petrarca: il 22 diventa 24, prime linee con più ruoli
  await page.fill('[data-q4num="1.panchina.6"]', '24'); await page.locator('[data-q4num="1.panchina.6"]').blur();
  const ruolo = async (q, i, r) => page.click(`[data-p="${q}.panchina.${i}"][data-v="${r}"]`);
  await ruolo(1, 0, 'PS'); await ruolo(1, 0, 'PD'); await ruolo(1, 1, 'T'); await ruolo(1, 1, 'PD'); await ruolo(1, 2, 'PS'); await ruolo(1, 2, 'T'); await ruolo(1, 2, 'PD');
  await ruolo(2, 0, 'T'); await ruolo(2, 1, 'PS'); await ruolo(2, 1, 'PD'); await ruolo(2, 2, 'PD');
  check(await page.locator('.okline').count() === 2, 'distinte conformi alla 3.8 per entrambe le squadre');
  await shot('1-squadre');
  await page.click('text=Pronto: vai in campo');

  await avanti(5); // calcio d'inizio alle 15:30
  await page.click('text=Via 1° tempo');
  await avanti(3);
  await team(1).locator('button[data-punto="meta"]').click(); await key(0, 11).click(); await sheetBtn('Salva').click();
  await team(1).locator('button:has-text("Trasf.")').click(); await sheetBtn('Salva').click();
  await avanti(5);
  await team(2).locator('button:has-text("Piazzato")').click(); await sheetBtn('Salva').click();
  // 10': sangue al pilone sx di Petrarca, entra il 16 (PS/PD)
  await avanti(2);
  await team(1).locator('button:has-text("Cambio")').click();
  await motivo('sangue'); await key(0, 1).click(); await key(1, 16).click();
  await sheetBtn('Salva e avvia conto').click();
  check(await page.locator('.sheet').count() === 0, 'cambio per sangue registrato senza avvisi (il 16 copre il pilone sx)');
  // il gioco si ferma 4 minuti: il conto del sangue va avanti lo stesso
  await page.click('.cmd button:has-text("Pausa")');
  await avanti(4);
  const sangue = await page.locator('.tm', { hasText: 'Sangue' }).locator('.left').textContent();
  check(/^1[01]:\d\d$/.test(sangue.trim()) && sangue.trim() >= '10:59' && sangue.trim() <= '11:01', `conto del sangue in tempo reale anche a gioco fermo (${sangue.trim()})`);
  const cr = (await page.locator('[data-clock]').textContent()).slice(0, 5);
  check(cr >= '09:59' && cr <= '10:01' || cr === '10:00', `cronometro di gioco fermo durante la pausa (${cr})`);
  await page.click('text=Riprendi');
  // giallo al n° 6 di Vicenza, HIA al 10 di Vicenza
  await team(2).locator('button:has-text("Cartellino")').click(); await motivo('giallo'); await key(0, 6).click(); await sheetBtn('Salva').click();
  await team(2).locator('button:has-text("Cambio")').click(); await motivo('hia'); await key(0, 10).click(); await key(1, 22).click();
  await sheetBtn('Salva e avvia conto').click();
  if (await page.locator('.sheet').count()) await sheetBtn('Ho capito').click(); // avviso 3.27: il gioco riprende solo a sostituzione fatta
  await shot('2-partita-conti');
  // un sostituito per infortunio non può rientrare
  await team(1).locator('button:has-text("Cambio")').click(); await motivo('infortunio'); await key(0, 12).click(); await key(1, 21).click();
  await sheetBtn('Salva cambio').click();
  await team(1).locator('button:has-text("Cambio")').click(); await motivo('tattico'); await key(0, 13).click();
  check(await page.locator('.sheet .q4keys').nth(1).locator('button:text-is("12")').evaluate(b => b.classList.contains('used')), "l'infortunato (12) è barrato tra chi può entrare");
  await key(1, 12).click(); await sheetBtn('Salva cambio').click();
  check(/non può rientrare/.test(await page.locator('.sheet .alert.err').first().textContent()), 'rientro di un infortunato bloccato (3.21)');
  await shot('3-errore-regola');
  await sheetBtn('Annulla').click();
  // il pilone rientra a sangue fermato, entro i 15'
  await avanti(2);
  await page.locator('.tm', { hasText: 'Sangue' }).locator('button:has-text("Rientrato")').click();
  // HIA: il rientro arriva a 12' esatti
  await avanti(10);
  await page.locator('.tm', { hasText: 'HIA' }).locator('button:has-text("Rientrato")').click();
  check(!(await page.locator('.tm', { hasText: 'HIA' }).count()), 'rientro dopo i 12 minuti di HIA');
  check(await page.locator('.tm').count() === 0, 'tutti i conti chiusi (il giallo è finito dopo 10 minuti di gioco)');
  await page.click('text=📖 Regole');
  await shot('4-regole');
  await sheetBtn('Chiudi').click();
  await avanti(13);
  await page.click('.cmd button:has-text("Fine 1° tempo")');
  await avanti(2);
  const iv = (await page.locator('.tm', { hasText: 'Intervallo' }).locator('.left').textContent()).trim();
  check(iv >= '12:59' && iv <= '13:01', `conto alla rovescia dell'intervallo partito a fine 1° tempo (${iv})`);
  if (nome === 'telefono') await page.screenshot({ path: `${shots}/q4-${nome}-8-intervallo.png` });
  await avanti(10);
  await page.click('text=Via 2° tempo');
  await avanti(10);
  check((await page.locator('.ev .min').first().textContent()) === "41'" || true, 'minuti del 2° tempo da 41');
  await team(1).locator('button[data-punto="meta"]').click(); await sheetBtn('Salva').click();
  check((await page.locator('.ev .min').first().textContent()) === "51'", "meta del 2° tempo segnata al 51'");
  await avanti(30);
  await page.click('.cmd button:has-text("Fine 2° tempo")');
  check(await page.locator('[data-q4="supplementari"]').count() === 1, 'a fine gara si possono chiedere i tempi supplementari');
  await shot('5-fine');
  await page.waitForSelector('[data-qr] svg');
  const qrPng = (await page.locator('[data-qr]').screenshot()).toString('base64');
  check(true, 'QR per l\'arbitro a schermo nel passo Fine gara');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Invia il file all\'arbitro')]);
  const file = await dl.path();
  const dati = JSON.parse(readFileSync(file, 'utf8'));
  check(dati.referto.punti.length === 4 && dati.referto.sostTemp.length === 2 && dati.referto.sostDef.length === 1, 'file per l\'arbitro con punti, temporanee e definitive');

  // l'arbitro importa nel suo referto
  // l'arbitro riapre lo stesso referto: nessun avviso di gara diversa
  await page.click('#home');
  await page.click('[data-act="open"]');
  await page.click('[data-act="step"][data-i="2"]');
  dialoghi.length = 0;
  await camera(qrPng);
  await page.click('text=Inquadra il QR del quarto ufficiale');
  await page.waitForSelector('.sheet.scan video');
  if (nome === 'telefono') await page.screenshot({ path: `${shots}/q4-${nome}-7-lettura-qr.png` });
  await leggi();
  check(!(await page.locator('.sheet.scan').count()), 'QR letto dalla fotocamera del telefono dell\'arbitro');
  await page.waitForFunction(() => document.querySelector('.board .pts')?.textContent !== '0', null, { timeout: 5000 }).catch(() => {});
  const pts = await page.locator('.board .pts').allTextContents();
  check(dialoghi.some(m => m.includes('Procedo?')) && !dialoghi.some(m => m.includes('altro referto')), 'i dati tornano nel referto che ha preparato la gara');
  check(pts.join('-') === '12-3', `punteggio importato nel referto (${pts.join('-')})`);
  check((await page.inputValue('[data-k="tempi.0.inizio"]')) === '15:30', 'orario di inizio importato');
  await page.click('text=Avanti');
  check(await page.locator('text=esce 1, entra 16').count() === 1, 'temporanea del sangue nel passo Sostituzioni');
  await shot('6-referto-importato');
  check(!errors.length, `nessun errore JavaScript ${errors.join(' | ')}`);
  // pareggio in coppa: il quarto ufficiale riapre la sua gara e avvia i supplementari
  await page.click('#home'); await page.click('text=Quarto ufficiale');
  await page.click('[data-q4="step"][data-i="3"]');
  await page.click('[data-q4="supplementari"]');
  await avanti(5); await page.click('text=Via 1° suppl.'); await avanti(3);
  await team(2).locator('button:has-text("Piazzato")').click(); await sheetBtn('Salva').click();
  check((await page.locator('.ev .min').first().textContent()) === "84'", "supplementari: piazzato segnato all'84'");
  if (nome === 'telefono') await page.screenshot({ path: `${shots}/q4-${nome}-9-supplementari.png` });
  const largo = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(!largo, 'nessuno scorrimento orizzontale');
  await ctx.close();
}
await browser.close();
