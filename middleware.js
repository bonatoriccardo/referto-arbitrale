import { createRemoteJWKSet, jwtVerify } from 'jose';
import { leggiAccessToken } from './tools/pass.js';

export const config = { matcher: ['/', '/index.html'] };

const jwks = new Map();
const nostore = { 'cache-control': 'no-store' };

export default async function middleware(request) {
  const { SUPABASE_URL, SITO_URL } = process.env;
  // Spento finché mancano le variabili: l'app resta com'è oggi (come Risultati e Quiz).
  if (!SUPABASE_URL || !SITO_URL) return;
  const sito = SITO_URL.replace(/\/+$/, '');
  const base = `${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1`;
  const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
  const accedi = () => new Response(null, { status: 302, headers: { ...nostore, location: `${sito}/accedi?ritorno=${encodeURIComponent(request.url)}` } });

  const token = leggiAccessToken(request.headers.get('cookie'), ref);
  if (!token) return accedi();
  let accesso;
  try {
    if (!jwks.has(base)) jwks.set(base, createRemoteJWKSet(new URL(`${base}/.well-known/jwks.json`)));
    ({ payload: { accesso } } = await jwtVerify(token, jwks.get(base), { issuer: base, audience: 'authenticated' }));
  } catch { return accedi(); }

  // i collaboratori arbitrano ancora (decisione di Riccardo, 2/12/2026)
  if (accesso === 'arbitro' || accesso === 'collaboratore') return;
  if (accesso === 'non_attivo') {
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Referto</title>
<body style="font-family:sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem"><h1>Referto riservato</h1>
<p>Il Referto è riservato agli arbitri in attività.</p><p><a href="${sito}/area">Torna al sito del Comitato</a></p></body>`,
      { status: 403, headers: { ...nostore, 'content-type': 'text/html; charset=utf-8' } });
  }
  // aspirante: non è un'app per loro, si rimandano alle loro app
  return new Response(null, { status: 302, headers: { ...nostore, location: `${sito}/area` } });
}
