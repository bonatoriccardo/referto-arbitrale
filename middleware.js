import { leggiAccesso, ammesso } from './tools/pass.js';

export const config = { matcher: ['/', '/index.html'] };

const nostore = { 'cache-control': 'no-store' };

export default async function middleware(request) {
  const accesso = await leggiAccesso(request);
  // Spento finché mancano le variabili: l'app resta com'è oggi (come Risultati e Quiz).
  if (accesso === undefined || ammesso(accesso)) return;
  const sito = process.env.SITO_URL.replace(/\/+$/, '');
  if (accesso === null) return new Response(null, { status: 302, headers: { ...nostore, location: `${sito}/accedi?ritorno=${encodeURIComponent(request.url)}` } });
  if (accesso === 'non_attivo') {
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Referto</title>
<body style="font-family:sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem"><h1>Referto riservato</h1>
<p>Il Referto è riservato agli arbitri in attività.</p><p><a href="${sito}/area">Torna al sito del Comitato</a></p></body>`,
      { status: 403, headers: { ...nostore, 'content-type': 'text/html; charset=utf-8' } });
  }
  // aspirante: non è un'app per loro, si rimandano alle loro app
  return new Response(null, { status: 302, headers: { ...nostore, location: `${sito}/area` } });
}
