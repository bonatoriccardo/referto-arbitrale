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
