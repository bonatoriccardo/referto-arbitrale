import { createRemoteJWKSet, jwtVerify } from 'jose';
// Legge l'access token dal cookie di sessione Supabase condiviso (sb-<ref>-auth-token, anche a pezzi .0, .1...).
export function leggiAccessToken(cookieHeader, ref) {
  try {
    const nome = `sb-${ref}-auth-token`;
    const c = {};
    for (const p of (cookieHeader || '').split(';')) {
      const i = p.indexOf('=');
      if (i > 0) c[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
    }
    let v = c[nome];
    if (v === undefined) {
      v = '';
      for (let i = 0; c[`${nome}.${i}`] !== undefined; i++) v += c[`${nome}.${i}`];
    }
    if (!v) return null;
    if (v.startsWith('base64-')) v = Buffer.from(v.slice(7), 'base64url').toString('utf8');
    const t = JSON.parse(v).access_token;
    return typeof t === 'string' && t ? t : null;
  } catch { return null; }
}

// Verifica il pass del sito: undefined se il controllo è spento (variabili mancanti),
// null se manca o non è valido, altrimenti il valore di «accesso» (arbitro, collaboratore, ...).
const jwks = new Map();
export async function leggiAccesso(request) {
  const { SUPABASE_URL } = process.env;
  if (!SUPABASE_URL || !process.env.SITO_URL) return undefined;
  const base = `${SUPABASE_URL.replace(/\/+$/, '')}/auth/v1`;
  const token = leggiAccessToken(request.headers.get('cookie'), new URL(SUPABASE_URL).hostname.split('.')[0]);
  if (!token) return null;
  try {
    if (!jwks.has(base)) jwks.set(base, createRemoteJWKSet(new URL(`${base}/.well-known/jwks.json`)));
    const { payload } = await jwtVerify(token, jwks.get(base), { issuer: base, audience: 'authenticated' });
    return String(payload.accesso ?? ''); // senza «accesso» si tratta come aspirante
  } catch { return null; }
}
// i collaboratori arbitrano ancora (decisione di Riccardo, 2/12/2026)
export const ammesso = accesso => accesso === 'arbitro' || accesso === 'collaboratore';
