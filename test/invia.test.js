import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

// Server SMTP finto: accetta solo arbitro@federugby.it / giusta e ricorda il messaggio ricevuto.
let server, ricevuto, imap, salvato, imapOn = true;
before(async () => {
  server = net.createServer(sock => {
    const say = l => sock.write(l + '\r\n');
    let buf = '', data = false, msg = { rcpt: [] };
    say('220 finto');
    sock.on('data', chunk => {
      buf += chunk;
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === '.') { data = false; ricevuto = msg; say('250 ok'); } else msg.body = (msg.body || '') + line + '\n'; continue; }
        const cmd = line.toUpperCase();
        if (cmd.startsWith('EHLO')) { say('250-finto'); say('250 AUTH PLAIN'); }
        else if (cmd.startsWith('AUTH PLAIN')) {
          const [, u, p] = Buffer.from(line.split(' ')[2], 'base64').toString().split('\0');
          say(u === 'arbitro@federugby.it' && p === 'giusta' ? '235 ok' : '535 no');
        } else if (cmd.startsWith('MAIL FROM')) { msg = { rcpt: [], from: line }; say('250 ok'); }
        else if (cmd.startsWith('RCPT TO')) { msg.rcpt.push(line.match(/<(.+)>/)[1]); say('250 ok'); }
        else if (cmd === 'DATA') { data = true; say('354 vai'); }
        else if (cmd === 'QUIT') { say('221 ciao'); sock.end(); }
        else say('250 ok');
      }
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_PORT = String(server.address().port);

  // IMAP finto: LOGIN, LIST con la cartella Inviata, APPEND con literal. imapOn = false simula il server spento.
  imap = net.createServer(sock => {
    if (!imapOn) return sock.destroy();
    let buf = Buffer.alloc(0), lit = null;
    const say = l => sock.write(l + '\r\n');
    say('* OK finto');
    sock.on('data', chunk => {
      buf = Buffer.concat([buf, chunk]);
      for (;;) {
        if (lit) {
          if (buf.length < lit.n + 2) return;
          salvato = { box: lit.box, msg: buf.subarray(0, lit.n).toString() }; buf = buf.subarray(lit.n + 2); say(`${lit.tag} OK APPEND`); lit = null; continue;
        }
        const i = buf.indexOf('\r\n'); if (i < 0) return;
        const line = buf.subarray(0, i).toString(); buf = buf.subarray(i + 2);
        const [tag, cmd] = line.split(' '), C = (cmd || '').toUpperCase();
        if (C === 'CAPABILITY') { say('* CAPABILITY IMAP4rev1'); say(`${tag} OK`); }
        else if (C === 'LOGIN') say(line.includes('"giusta"') || line.endsWith(' giusta') ? `${tag} OK` : `${tag} NO [AUTHENTICATIONFAILED] no`);
        else if (C === 'LIST' && line.endsWith('"" ""')) { say('* LIST (\\Noselect) "/" ""'); say(`${tag} OK`); }
        else if (C === 'LIST') { say('* LIST (\\HasNoChildren) "/" "INBOX"'); say('* LIST (\\HasNoChildren \\Sent) "/" "Inviata"'); say(`${tag} OK`); }
        else if (C === 'APPEND') { const m = line.match(/^\S+ APPEND "?([^" ]+)"?.*\{(\d+)\}$/i); lit = { tag, box: m[1], n: +m[2] }; say('+ vai'); }
        else if (C === 'LOGOUT') { say('* BYE'); say(`${tag} OK`); sock.end(); }
        else say(`${tag} OK`);
      }
    });
  });
  await new Promise(r => imap.listen(0, '127.0.0.1', r));
  process.env.IMAP_PORT = String(imap.address().port);
});
after(() => { server.close(); imap.close(); });

const { POST, azzeraLimiti } = await import('../api/invia.js');
beforeEach(() => azzeraLimiti());
const invia = (campi, pdf = new File(['%PDF-1.4 prova'], 'referto.pdf', { type: 'application/pdf' }), ip = '1.2.3.4') => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ user: 'arbitro@federugby.it', pass: 'giusta', to: 'gsr@crvenetorugby.it', subject: 'Referto', text: 'In allegato', ...campi })) f.set(k, v);
  if (pdf) f.set('pdf', pdf);
  return POST(new Request('http://x/api/invia', { method: 'POST', body: f, headers: { 'x-real-ip': ip } }));
};

test('invia il PDF al comitato e salva la copia in Posta inviata', async () => {
  salvato = null;
  const r = await invia({ nome: 'Mario Rossi' });
  assert.deepEqual(await r.json(), { ok: true, inviata: true });
  assert.deepEqual(ricevuto.rcpt, ['gsr@crvenetorugby.it']);
  assert.match(ricevuto.body, /filename=referto\.pdf/);
  assert.match(ricevuto.body, /From: Mario Rossi <arbitro@federugby\.it>/);
  assert.equal(salvato.box, 'Inviata');
  assert.match(salvato.msg, /To: gsr@crvenetorugby\.it/);
  assert.match(salvato.msg, /^Date: /m);
});

test('IMAP spento: la copia arriva nella casella dell\'arbitro, come prima', async () => {
  imapOn = false;
  try {
    const r = await invia({});
    assert.deepEqual(await r.json(), { ok: true, inviata: false });
    assert.deepEqual(ricevuto.rcpt, ['arbitro@federugby.it']); // l'ultimo messaggio è la copia
  } finally { imapOn = true; }
});

test('password sbagliata: messaggio chiaro', async () => {
  const r = await invia({ pass: 'sbagliata' });
  assert.equal(r.status, 401);
  assert.match((await r.json()).errore, /password/);
});

test('rifiuta destinatari fuori elenco, mittenti non federali e file non PDF', async () => {
  assert.equal((await invia({ to: 'chiunque@example.com' })).status, 400);
  assert.equal((await invia({ user: 'arbitro@gmail.com' })).status, 400);
  assert.equal((await invia({}, new File(['x'], 'a.txt', { type: 'text/plain' }))).status, 400);
  assert.equal((await invia({}, new File([new Uint8Array(4.5e6)], 'r.pdf', { type: 'application/pdf' }))).status, 413);
});

test('prova verso sé stessi, senza copia doppia', async () => {
  const r = await invia({ to: 'Arbitro@federugby.it' });
  assert.equal(r.status, 200);
  assert.deepEqual(ricevuto.rcpt, ['arbitro@federugby.it']);
});

test('troppe password sbagliate sullo stesso account: blocco prima di contattare il server', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await invia({ pass: 'sbagliata' }, undefined, `9.9.9.${i}`)).status, 401);
  const r = await invia({}, undefined, '9.9.9.99'); // anche con la password giusta e da un altro IP
  assert.equal(r.status, 429);
  assert.match((await r.json()).errore, /Troppi tentativi/);
  assert.equal((await invia({ user: 'altro@federugby.it', pass: 'x' }, undefined, '9.9.9.98')).status, 401); // gli altri account no
});

test('troppe richieste dallo stesso IP: 429', async () => {
  for (let i = 0; i < 10; i++) await invia({ to: 'chiunque@example.com' }, undefined, '5.5.5.5');
  assert.equal((await invia({}, undefined, '5.5.5.5')).status, 429);
  assert.equal((await invia({}, undefined, '5.5.5.6')).status, 200);
});
