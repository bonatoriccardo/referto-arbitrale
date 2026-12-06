import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

// Server SMTP finto: accetta solo arbitro@federugby.it / giusta e ricorda il messaggio ricevuto.
let server, ricevuto;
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
});
after(() => server.close());

const { POST } = await import('../api/invia.js');
const invia = (campi, pdf = new File(['%PDF-1.4 prova'], 'referto.pdf', { type: 'application/pdf' })) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ user: 'arbitro@federugby.it', pass: 'giusta', to: 'crveneto@federugby.it', subject: 'Referto', text: 'In allegato', ...campi })) f.set(k, v);
  if (pdf) f.set('pdf', pdf);
  return POST(new Request('http://x/api/invia', { method: 'POST', body: f }));
};

test('invia il PDF al comitato con copia all\'arbitro', async () => {
  const r = await invia({});
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  assert.deepEqual(ricevuto.rcpt.sort(), ['arbitro@federugby.it', 'crveneto@federugby.it']);
  assert.match(ricevuto.body, /filename=referto\.pdf/);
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
