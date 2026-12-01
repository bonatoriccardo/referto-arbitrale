// Prova nel browser della sincronizzazione con Google Drive, con un Google finto (accesso e API Drive in memoria).
// Due "telefoni" (contesti separati) collegati allo stesso Drive: il referto del primo deve comparire sul secondo.
// node tools/e2e-drive.mjs <cartella-screenshot>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
const [shots] = process.argv.slice(2);
const TYPES = { '.ttf': 'font/ttf', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pdf': 'application/pdf', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const files = new Map(); let n = 0;
const GIS = `window.google = { accounts: { oauth2: {
  initTokenClient: o => ({ requestAccessToken: () => setTimeout(() => o.callback({ access_token: 'T', expires_in: 3600, scope: o.scope })) }),
  hasGrantedAllScopes: () => true, revoke: (t, cb) => cb() } } };`;

function drive(route) {
  const req = route.request(), u = new URL(req.url()), m = req.method();
  const json = b => route.fulfill({ contentType: 'application/json', body: JSON.stringify(b) });
  if (req.headers().authorization !== 'Bearer T') return route.fulfill({ status: 401, body: '' });
  if (u.pathname === '/drive/v3/files' && m === 'GET') {
    const q = u.searchParams.get('q');
    const name = q.match(/name = '([^']+)'/)?.[1], parent = q.match(/'([^']+)' in parents/)?.[1];
    return json({ files: [...files.values()].filter(f => f.name === name && (!parent || f.parents?.includes(parent))).map(({ id, name }) => ({ id, name })) });
  }
  if (u.pathname === '/drive/v3/files' && m === 'POST') { const f = { id: 'f' + ++n, ...req.postDataJSON() }; files.set(f.id, f); return json({ id: f.id }); }
  if (u.pathname === '/upload/drive/v3/files' && m === 'POST') {
    const boundary = req.headers()['content-type'].split('boundary=')[1];
    const [meta, body] = req.postDataBuffer().toString('latin1').split('--' + boundary).slice(1, 3).map(p => p.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''));
    const f = { id: 'f' + ++n, ...JSON.parse(meta), body: Buffer.from(body, 'latin1') }; files.set(f.id, f); return json({ id: f.id });
  }
  const up = u.pathname.match(/^\/upload\/drive\/v3\/files\/(\w+)$/);
  if (up && m === 'PATCH') { files.get(up[1]).body = req.postDataBuffer(); return json({ id: up[1] }); }
  const get = u.pathname.match(/^\/drive\/v3\/files\/(\w+)$/);
  if (get) return route.fulfill({ body: files.get(get[1]).body });
  return route.fulfill({ status: 400, body: `inatteso ${m} ${u}` });
}

const browser = await chromium.launch();
const errors = [];
async function phone() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://referto.test/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/$/, '/index.html');
    try {
      let body = readFileSync(new URL(`..${path}`, import.meta.url));
      if (path === '/src/drive.js') body = String(body).replace("CLIENT_ID = ''", "CLIENT_ID = 'prova'");
      route.fulfill({ body, contentType: TYPES[extname(path)] || 'application/octet-stream' });
    } catch { route.fulfill({ status: 404, body: '' }); }
  });
  await ctx.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: GIS }));
  await ctx.route('https://www.googleapis.com/**', drive);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('https://referto.test/');
  return page;
}
const fail = m => { console.error(m); process.exit(1); };

// Telefono 1: un referto, collega Drive.
const a = await phone();
await a.evaluate(() => localStorage.setItem('referti.v1', JSON.stringify({ profilo: null, referti: {
  r1: { id: 'r1', aggiornato: '2026-11-30T10:00:00.000Z', gara: { data: '2026-11-29', casa: 'Rugby Casa', ospite: 'Rugby Ospite' }, punti: [], cartellino: {} } } })));
await a.reload();
await a.click('text=Collega Google Drive');
await a.waitForSelector('text=Sincronizzato con Google Drive');
await a.screenshot({ path: `${shots}/drive-1-collegato.png`, fullPage: true });
const folder = [...files.values()].find(f => f.mimeType === 'application/vnd.google-apps.folder');
const json = [...files.values()].find(f => f.name === 'referti.json');
if (folder?.name !== 'Referti arbitrali' || !json?.parents.includes(folder.id)) fail('Cartella o referti.json mancanti su Drive');

// Telefono 2: vuoto, collega lo stesso Drive e ritrova il referto.
const b = await phone();
await b.click('text=Collega Google Drive');
await b.waitForSelector('text=1 nuovi referti');
await b.waitForSelector('.card:has-text("Rugby Casa")');
await b.screenshot({ path: `${shots}/drive-2-altro-telefono.png`, fullPage: true });

// Eliminato sul telefono 2: dopo la sincronizzazione sparisce anche dal telefono 1.
b.on('dialog', d => d.accept());
await b.click('text=Elimina');
const caricato = p => p.waitForResponse(r => r.url().includes('/upload/') && r.request().method() === 'PATCH');
await Promise.all([caricato(b), b.click('button[data-act=drive-sync]')]);
await Promise.all([caricato(a), a.click('button[data-act=drive-sync]')]);
await a.waitForFunction(() => !document.querySelector('.card'), null, { timeout: 5000 }).catch(() => fail('Il referto eliminato è ricomparso sul telefono 1'));

await browser.close();
if (errors.length) fail('Errori JS: ' + errors.join('\n'));
if ([...files.values()].filter(f => f.name === 'referti.json').length !== 1) fail('referti.json duplicato');
console.log('E2E DRIVE OK');
