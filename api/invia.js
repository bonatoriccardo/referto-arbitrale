// Invio del referto dalla casella federale dell'arbitro.
// Utente e password arrivano a ogni invio dal dispositivo dell'arbitro e non vengono né salvati né registrati qui.
import nodemailer from 'nodemailer';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { ImapFlow } from 'imapflow';
import { COMITATI } from '../src/data.js';
import { leggiAccesso, ammesso } from '../tools/pass.js';

const DESTINATARI = new Set(COMITATI.flatMap(c => [c.email, c.gs]).filter(Boolean).map(e => e.toLowerCase()));
const MAX_PDF = 4.4e6; // Vercel rifiuta richieste sopra 4,5 MB
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
// Ogni rifiuto lascia una riga nei log di Vercel (solo il motivo, mai indirizzi o credenziali): senza, un invio non riuscito non si vede.
const rifiuta = (motivo, errore, status) => { console.warn('invio rifiutato', status, motivo); return json({ errore }, status); };

// Server della posta federale (istruzioni FIR: relay.federugby.it, 465 con SSL, autenticazione obbligatoria). Le variabili servono ai test.
const smtp = () => ({ host: process.env.SMTP_HOST || 'relay.federugby.it', port: +process.env.SMTP_PORT || 465 });
// IMAP sullo stesso server (istruzioni FIR: porta 143). Prima 993 cifrata, poi 143 solo con STARTTLS: la password non viaggia mai in chiaro.
// IMAP_PORT serve ai test: server finto locale, senza cifratura.
const imap = () => (process.env.IMAP_PORT ? [{ port: +process.env.IMAP_PORT, secure: false, doSTARTTLS: false }]
  : [{ port: 993, secure: true }, { port: 143, secure: false, doSTARTTLS: true }]);

/** Salva il messaggio già inviato nella cartella Posta inviata. true se riuscito. */
async function salvaInInviata(raw, auth) {
  for (const opt of imap()) {
    const client = new ImapFlow({ host: smtp().host, ...opt, auth, logger: false, connectionTimeout: 6e3, greetingTimeout: 6e3, socketTimeout: 20e3 });
    try { await client.connect(); } catch (err) {
      console.error('imap non raggiungibile', opt.port, err.code || err.message);
      client.close();
      if (err.authenticationFailed) return false;
      continue; // porta chiusa o senza cifratura: si prova la successiva
    }
    try {
      const caselle = await client.list();
      const inviata = caselle.find(c => c.specialUse === '\\Sent') || caselle.find(c => /^(sent|inviat[ae]|posta inviata|sent items|elementi inviati)$/i.test(c.name));
      await client.append(inviata?.path || 'Sent', raw, ['\\Seen']);
      return true;
    } catch (err) {
      console.error('copia in inviata non salvata', err.code || err.message);
      return false;
    } finally { await client.logout().catch(() => client.close()); }
  }
  return false;
}

/** Quando l'SMTP rifiuta la password: la stessa casella accetta l'accesso IMAP (quello della webmail)? Solo per capire il guasto nei log. */
async function provaImap(auth) {
  for (const opt of imap()) {
    const client = new ImapFlow({ host: smtp().host, ...opt, auth, logger: false, connectionTimeout: 6e3, greetingTimeout: 6e3, socketTimeout: 10e3 });
    try { await client.connect(); await client.logout().catch(() => client.close()); return 'accetta'; } catch (err) {
      client.close();
      if (err.authenticationFailed) return 'rifiuta';
    }
  }
  return 'irraggiungibile';
}

// Freno ai tentativi: senza, questa funzione permetterebbe di provare password federali a ripetizione
// (e il server FIR potrebbe bloccare l'IP di Vercel per tutti gli arbitri).
// shortcut: contatori in memoria della singola istanza Vercel; se arrivano abusi veri, regola di rate limit nel Firewall Vercel.
const FINESTRA = 15 * 60e3, MAX_IP = 10, MAX_ERRORI = 5;
const conti = new Map();
function conta(chiave, ora = Date.now()) {
  const c = conti.get(chiave);
  if (conti.size > 1e4) for (const [k, v] of conti) if (ora - v.da > FINESTRA) conti.delete(k); // memoria limitata sotto attacco
  if (!c || ora - c.da > FINESTRA) { conti.set(chiave, { da: ora, n: 1 }); return 1; }
  return ++c.n;
}
const errori = chiave => { const c = conti.get(chiave); return c && Date.now() - c.da <= FINESTRA ? c.n : 0; };
export const azzeraLimiti = () => conti.clear(); // per i test
const troppi = motivo => rifiuta(motivo, 'Troppi tentativi: riprova tra un quarto d\'ora.', 429);

export async function POST(request) {
  const ip = request.headers.get('x-real-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '?';
  if (conta(`ip:${ip}`) > MAX_IP) return troppi('troppi-ip');
  // Stesso controllo della pagina: senza, chiunque su internet potrebbe usare questa funzione per provare password federali.
  const accesso = await leggiAccesso(request);
  if (accesso !== undefined && !ammesso(accesso)) return rifiuta(`accesso-${accesso ?? 'assente'}`, 'Accesso scaduto o non valido: ricarica la pagina, rientra dal sito e riprova. Il referto resta salvato.', 401);
  const cfg = smtp();
  let form;
  try { form = await request.formData(); } catch { return rifiuta('modulo', 'Richiesta non valida.', 400); }
  const user = String(form.get('user') || '').trim(), pass = String(form.get('pass') || '');
  const to = String(form.get('to') || '').trim().toLowerCase();
  const subject = String(form.get('subject') || '').slice(0, 200), text = String(form.get('text') || '').slice(0, 5000);
  const pdf = form.get('pdf');
  if (!/^[^@\s]+@federugby\.it$/i.test(user) || !pass) return rifiuta(pass ? 'mittente-non-federale' : 'manca-password', 'Inserisci la tua e-mail @federugby.it e la password.', 400);
  // solo verso gli uffici federali: la funzione non diventa un servizio di invio libero
  // a sé stessi è ammesso: serve per provare la propria casella
  if (!DESTINATARI.has(to) && to !== user.toLowerCase()) return rifiuta('destinatario', 'Destinatario non ammesso.', 400);
  if (!pdf || typeof pdf === 'string' || pdf.type !== 'application/pdf') return rifiuta('pdf-mancante', 'Manca il PDF del referto.', 400);
  if (pdf.size > MAX_PDF) return rifiuta('pdf-grande', 'PDF troppo grande per l\'invio diretto.', 413);
  const account = `errori:${user.toLowerCase()}`;
  if (errori(account) >= MAX_ERRORI) return troppi('troppe-password-errate');

  const transport = nodemailer.createTransport({ ...cfg, secure: cfg.port === 465, auth: { user, pass },
    connectionTimeout: 10e3, greetingTimeout: 10e3, socketTimeout: 30e3 });
  try {
    const nome = String(form.get('nome') || '').replace(/[\r\n<>"]/g, '').trim().slice(0, 80);
    const raw = await new MailComposer({ from: nome ? { name: nome, address: user } : user, to, subject, text,
      attachments: [{ filename: pdf.name || 'referto.pdf', content: Buffer.from(await pdf.arrayBuffer()), contentType: 'application/pdf' }] }).compile().build();
    await transport.sendMail({ envelope: { from: user, to }, raw });
    // Copia per l'arbitro: in Posta inviata; se l'IMAP non risponde, come prima una copia nella sua casella.
    const inviata = await salvaInInviata(raw, { user, pass });
    if (!inviata && to !== user.toLowerCase()) await transport.sendMail({ envelope: { from: user, to: user }, raw }).catch(() => {});
    console.log('invio riuscito', to === user.toLowerCase() ? 'prova' : 'giudice', inviata ? 'copia-in-inviata' : 'copia-in-arrivo');
    return json({ ok: true, inviata });
  } catch (err) {
    if (err.code === 'EAUTH') {
      conta(account);
      // risposta del server (es. «535 Incorrect authentication data»): non contiene credenziali
      console.warn('smtp rifiuta', String(err.response || '').slice(0, 120), 'imap', await provaImap({ user, pass }));
      return rifiuta('password-errata', 'E-mail o password non accettate dalla casella federale.', 401); }
    console.error('invio fallito', err.code, err.responseCode); // mai le credenziali
    return json({ errore: 'La casella federale non ha accettato l\'invio. Riprova o invia a mano.' }, 502);
  } finally { transport.close(); }
}
