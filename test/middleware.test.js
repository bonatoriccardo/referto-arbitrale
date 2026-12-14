import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import middleware from '../middleware.js';

let server, url, privateKey;
const SITO = 'https://sito.example';

before(async () => {
  let publicKey;
  ({ publicKey, privateKey } = await generateKeyPair('ES256'));
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
  server = http.createServer((_, res) => res.end(JSON.stringify({ keys: [jwk] })));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
  // il ref è il primo pezzo del nome host: qui "127"
  process.env.SUPABASE_URL = url; process.env.SITO_URL = SITO;
});
after(() => server.close());

const pass = accesso => new SignJWT({ accesso }).setProtectedHeader({ alg: 'ES256', kid: 'k1' })
  .setIssuer(`${url}/auth/v1`).setAudience('authenticated').setExpirationTime('1h').sign(privateKey);
const req = async accesso => new Request('https://referto.example/', accesso === undefined ? {} :
  { headers: { cookie: `sb-127-auth-token=${encodeURIComponent(JSON.stringify({ access_token: await pass(accesso) }))}` } });

test('nessun cookie -> redirect al sito con ritorno', async () => {
  const r = await middleware(await req());
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), `${SITO}/accedi?ritorno=${encodeURIComponent('https://referto.example/')}`);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('arbitro -> passa', async () => assert.equal(await middleware(await req('arbitro')), undefined));
test('collaboratore -> passa', async () => assert.equal(await middleware(await req('collaboratore')), undefined));
test('non_attivo -> 403', async () => {
  const r = await middleware(await req('non_attivo'));
  assert.equal(r.status, 403);
  assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('aspirante -> /area', async () => assert.equal((await middleware(await req('aspirante'))).headers.get('location'), `${SITO}/area`));
test('pass non valido -> redirect', async () => {
  const r = await middleware(new Request('https://referto.example/', { headers: { cookie: `sb-127-auth-token=${encodeURIComponent('{"access_token":"x.y.z"}')}` } }));
  assert.equal(r.status, 302);
});
test('variabili mancanti -> passa', async () => {
  const s = process.env.SITO_URL; delete process.env.SITO_URL;
  try { assert.equal(await middleware(await req()), undefined); } finally { process.env.SITO_URL = s; }
});

// La funzione di invio usa lo stesso pass della pagina.
const { POST } = await import('../api/invia.js');
const invio = async accesso => POST(new Request('https://referto.example/api/invia', { method: 'POST', body: new FormData(),
  headers: { 'x-real-ip': `7.7.7.${String(accesso).length}`, ...(accesso === undefined ? {} : { cookie: (await req(accesso)).headers.get('cookie') }) } }));
test('invio senza pass, aspirante o non attivo -> 401', async () => {
  for (const a of [undefined, 'aspirante', 'non_attivo']) assert.equal((await invio(a)).status, 401, String(a));
});
test('invio di arbitro e collaboratore -> supera il controllo (qui 400: modulo vuoto)', async () => {
  for (const a of ['arbitro', 'collaboratore']) assert.equal((await invio(a)).status, 400, a);
});
