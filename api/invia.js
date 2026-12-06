// Invio del referto dalla casella federale dell'arbitro.
// Utente e password arrivano a ogni invio dal dispositivo dell'arbitro e non vengono né salvati né registrati qui.
import nodemailer from 'nodemailer';
import { COMITATI } from '../src/data.js';

const DESTINATARI = new Set(COMITATI.flatMap(c => [c.email, c.gs]).filter(Boolean).map(e => e.toLowerCase()));
const MAX_PDF = 4.4e6; // Vercel rifiuta richieste sopra 4,5 MB
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

// Server della posta federale (istruzioni FIR: relay.federugby.it, 465 con SSL, autenticazione obbligatoria). Le variabili servono ai test.
const smtp = () => ({ host: process.env.SMTP_HOST || 'relay.federugby.it', port: +process.env.SMTP_PORT || 465 });

export async function POST(request) {
  const cfg = smtp();
  let form;
  try { form = await request.formData(); } catch { return json({ errore: 'Richiesta non valida.' }, 400); }
  const user = String(form.get('user') || '').trim(), pass = String(form.get('pass') || '');
  const to = String(form.get('to') || '').trim().toLowerCase();
  const subject = String(form.get('subject') || '').slice(0, 200), text = String(form.get('text') || '').slice(0, 5000);
  const pdf = form.get('pdf');
  if (!/^[^@\s]+@federugby\.it$/i.test(user) || !pass) return json({ errore: 'Inserisci la tua e-mail @federugby.it e la password.' }, 400);
  // solo verso gli uffici federali: la funzione non diventa un servizio di invio libero
  // a sé stessi è ammesso: serve per provare la propria casella
  if (!DESTINATARI.has(to) && to !== user.toLowerCase()) return json({ errore: 'Destinatario non ammesso.' }, 400);
  if (!pdf || typeof pdf === 'string' || pdf.type !== 'application/pdf') return json({ errore: 'Manca il PDF del referto.' }, 400);
  if (pdf.size > MAX_PDF) return json({ errore: 'PDF troppo grande per l\'invio diretto.' }, 413);

  const transport = nodemailer.createTransport({ ...cfg, secure: cfg.port === 465, auth: { user, pass },
    connectionTimeout: 10e3, greetingTimeout: 10e3, socketTimeout: 30e3 });
  try {
    await transport.sendMail({ from: user, to, ...(to !== user.toLowerCase() && { bcc: user }), subject, text,
      attachments: [{ filename: pdf.name || 'referto.pdf', content: Buffer.from(await pdf.arrayBuffer()), contentType: 'application/pdf' }] });
    return json({ ok: true });
  } catch (err) {
    if (err.code === 'EAUTH') return json({ errore: 'E-mail o password non accettate dalla casella federale.' }, 401);
    console.error('invio fallito', err.code, err.responseCode); // mai le credenziali
    return json({ errore: 'La casella federale non ha accettato l\'invio. Riprova o invia a mano.' }, 502);
  } finally { transport.close(); }
}
