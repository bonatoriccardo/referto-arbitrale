// Storico e PDF nel Google Drive dell'arbitro, cartella "Referti arbitrali". Nessun server: il browser parla con Google.
// Permesso drive.file: l'app vede solo i file che ha creato lei, non il resto del Drive.
import { exportBackup, importBackup } from './store.js';

// ID client OAuth "Applicazione web" da Google Cloud, con l'indirizzo dell'app tra le origini JavaScript autorizzate.
export const CLIENT_ID = '1096200937123-bmunoadrd5rojacfaf4ea5nbiqpsmelp.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3/files', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'Referti arbitrali', FOLDER_MIME = 'application/vnd.google-apps.folder', FLAG = 'drive.collegato';

let token = null, scade = 0;
export const _setToken = t => { token = t; scade = Infinity; }; // per i test

/** Token valido: si può sincronizzare senza aprire la finestra di Google (che fuori da un tocco verrebbe bloccata). */
export const ready = () => !!token && Date.now() < scade;
export const configured = () => !!CLIENT_ID;
export const linked = () => { try { return globalThis.localStorage.getItem(FLAG) === '1'; } catch { return false; } };

function loadGis() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, ko) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', onload: ok,
      onerror: () => ko(new Error('Google non raggiungibile: controlla la connessione.')) });
    document.head.append(s);
  });
}

/** Chiede a Google il permesso (finestra di accesso). Il token dura un'ora; dopo, lo richiede senza riproporre il consenso. */
export async function connect() {
  await loadGis();
  await new Promise((ok, ko) => {
    const client = google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE,
      callback: r => {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return ko(new Error('Accesso a Google Drive non concesso.'));
        token = r.access_token; scade = Date.now() + (r.expires_in - 60) * 1000; ok();
      },
      error_callback: () => ko(new Error('Accesso a Google annullato.')) });
    client.requestAccessToken({ prompt: linked() ? '' : 'consent' });
  });
  try { globalThis.localStorage.setItem(FLAG, '1'); } catch { /* resta collegato solo per questa sessione */ }
}

export function disconnect() {
  if (token && globalThis.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {});
  token = null; scade = 0;
  try { globalThis.localStorage.removeItem(FLAG); } catch { /* niente da togliere */ }
}

const MOTIVI = {
  accessNotConfigured: 'La Google Drive API non è abilitata nel progetto Google Cloud dell\'app: abilitala e riprova tra qualche minuto.',
  insufficientPermissions: 'Manca il permesso di accesso a Google Drive: scollega e ricollega, lasciando la spunta su Drive.',
  storageQuotaExceeded: 'Il tuo Google Drive è pieno.',
};
async function call(url, opt = {}) {
  if (!token || Date.now() > scade) await connect();
  const res = await fetch(url, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${token}` } });
  if (res.status === 401) { token = null; throw new Error('Accesso a Google scaduto: tocca di nuovo "Sincronizza".'); }
  if (!res.ok) {
    const reason = await res.json().then(j => j.error?.errors?.[0]?.reason || j.error?.status || '', () => '');
    throw new Error(MOTIVI[reason] || `Google Drive ha risposto con un errore (${res.status}${reason ? `: ${reason}` : ''}).`);
  }
  return res;
}
const q = s => `${API}?fields=files(id,name)&spaces=drive&q=${encodeURIComponent(s + ' and trashed = false')}`;
const esc = s => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function folder() {
  const { files } = await (await call(q(`name = '${FOLDER}' and mimeType = '${FOLDER_MIME}'`))).json();
  return files[0]?.id ?? (await (await call(API, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER, mimeType: FOLDER_MIME }) })).json()).id;
}

async function find(name) {
  const parent = await folder();
  const { files } = await (await call(q(`name = '${esc(name)}' and '${parent}' in parents`))).json();
  return { parent, id: files[0]?.id };
}

/** Crea il file nella cartella o, se esiste già con lo stesso nome, ne sostituisce il contenuto. */
async function put(name, blob) {
  const { parent, id } = await find(name);
  if (id) return call(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', body: blob });
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({ name, parents: [parent] })], { type: 'application/json' }));
  form.append('file', blob);
  return call(`${UPLOAD}?uploadType=multipart`, { method: 'POST', body: form });
}

/** Unisce lo storico di Drive con quello del dispositivo (vince la modifica più recente) e rimette su Drive il risultato. */
export async function sync() {
  const { id } = await find('referti.json');
  let r = { aggiunti: 0, aggiornati: 0 };
  if (id) r = importBackup(await (await call(`${API}/${id}?alt=media`)).text());
  await put('referti.json', new Blob([exportBackup()], { type: 'application/json' }));
  return r;
}

export const savePdf = (blob, name) => put(name, blob);
