import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { sendSmtp, parseSender, buildMessage } from '../supabase/functions/accounts/smtp-mail.mjs';

// A fake SMTP server: records commands and messages; "reject@" recipients get 550, "drop@" closes the link.
function fakeServer({password = 'app-pass'} = {}) {
  const log = [], messages = [];
  const server = net.createServer(socket => {
    let buffer = '', inData = false, data = '';
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8');
      let i;
      while ((i = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, i); buffer = buffer.slice(i + 2);
        if (inData) {
          if (line === '.') { inData = false; messages.push(data); data = ''; socket.write('250 queued\r\n'); }
          else data += line + '\r\n';
          continue;
        }
        log.push(line);
        if (line.startsWith('EHLO')) socket.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 1000000\r\n');
        else if (line.startsWith('AUTH PLAIN ')) {
          const [, user, pass] = Buffer.from(line.slice(11), 'base64').toString('utf8').split('\0');
          socket.write(user === 'starfall@gmail.com' && pass === password ? '235 ok\r\n' : '535 bad credentials\r\n');
        }
        else if (line.startsWith('MAIL FROM')) socket.write('250 ok\r\n');
        else if (line.startsWith('RCPT TO:<reject@')) socket.write('550 no such user\r\n');
        else if (line.startsWith('RCPT TO:<drop@')) socket.destroy();
        else if (line.startsWith('RCPT TO')) socket.write('250 ok\r\n');
        else if (line === 'DATA') { inData = true; socket.write('354 go\r\n'); }
        else if (line === 'RSET') socket.write('250 reset\r\n');
        else if (line === 'QUIT') { socket.write('221 bye\r\n'); socket.end(); }
        else socket.write('500 what\r\n');
      }
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, log, messages, port: server.address().port})));
}
// Wraps a Node socket in the Deno.Conn shape the sender uses.
const connectPlain = ({hostname, port}) => new Promise((resolve, reject) => {
  const socket = net.connect(port, hostname, () => resolve(conn));
  const queue = [], waiting = [];
  let ended = false;
  socket.on('data', chunk => { const w = waiting.shift(); if (w) w(chunk); else queue.push(chunk); });
  socket.on('close', () => { ended = true; while (waiting.length) waiting.shift()(null); });
  socket.on('error', reject);
  const conn = {
    async read(target) {
      const chunk = queue.shift() ?? (ended ? null : await new Promise(r => waiting.push(r)));
      if (!chunk) return null;
      const n = Math.min(chunk.length, target.length);
      target.set(chunk.subarray(0, n));
      if (n < chunk.length) queue.unshift(chunk.subarray(n));
      return n;
    },
    write: bytes => new Promise(r => socket.write(bytes, () => r(bytes.length))),
    close: () => socket.destroy(),
  };
});
const decodePart = (raw, type) => {
  const part = raw.split('--sf-').find(p => p.includes('Content-Type: ' + type));
  return Buffer.from(part.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8');
};

test('SMTP invitations: sign in, send each message, skip a rejected address', async t => {
  const fake = await fakeServer();
  t.after(() => fake.server.close());
  const results = await sendSmtp({host: '127.0.0.1', port: fake.port, user: 'starfall@gmail.com', pass: 'app-pass',
    from: 'Starfall+ <starfall@gmail.com>', connect: connectPlain, messages: [
      {to: 'veli@example.com', subject: 'Yağmur için Starfall+ veli daveti', text: 'Merhaba,\n.Nokta ile başlayan satır', html: '<p>Merhaba, Öğretmen</p>'},
      {to: 'reject@example.com', subject: 'x', text: 'x', html: 'x'},
      {to: 'bad address\r\nRCPT TO:<evil@example.com>', subject: 'x', text: 'x', html: 'x'},
      {to: 'ikinci@example.com', subject: 'Second', text: 'two', html: '<b>two</b>'}]});
  assert.deepEqual(results, [true, false, false, true]);
  assert.equal(fake.messages.length, 2);
  assert.ok(!fake.log.some(l => l.includes('evil@')));
  assert.ok(fake.log.includes('MAIL FROM:<starfall@gmail.com>'));
  assert.ok(fake.log.includes('RSET'));
  assert.equal(fake.log.at(-1), 'QUIT');
  const first = fake.messages[0];
  assert.match(first, /^From: Starfall\+ <starfall@gmail\.com>\r\n/m);
  assert.match(first, /^To: <veli@example\.com>\r\n/m);
  assert.match(first, /^Subject: =\?UTF-8\?B\?/m);
  const subject = Buffer.from(first.match(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m)[1], 'base64').toString('utf8');
  assert.equal(subject, 'Yağmur için Starfall+ veli daveti');
  assert.equal(decodePart(first, 'text/plain'), 'Merhaba,\n.Nokta ile başlayan satır');
  assert.equal(decodePart(first, 'text/html'), '<p>Merhaba, Öğretmen</p>');
});

test('SMTP invitations: wrong password throws; a dropped link fails only the unsent messages', async t => {
  const fake = await fakeServer();
  t.after(() => fake.server.close());
  await assert.rejects(sendSmtp({host: '127.0.0.1', port: fake.port, user: 'starfall@gmail.com', pass: 'wrong', connect: connectPlain,
    messages: [{to: 'veli@example.com', subject: 's', text: 't', html: 'h'}]}), /SMTP 535/);
  const results = await sendSmtp({host: '127.0.0.1', port: fake.port, user: 'starfall@gmail.com', pass: 'app-pass', connect: connectPlain, messages: [
    {to: 'one@example.com', subject: 's', text: 't', html: 'h'},
    {to: 'drop@example.com', subject: 's', text: 't', html: 'h'},
    {to: 'three@example.com', subject: 's', text: 't', html: 'h'}]});
  assert.deepEqual(results, [true, false, false]);
});

test('SMTP invitations: sender parsing and message headers', () => {
  assert.deepEqual(parseSender('Starfall+ <a@b.co>'), {name: 'Starfall+', address: 'a@b.co'});
  assert.deepEqual(parseSender('"Öğretmen Ali" <a@b.co>'), {name: 'Öğretmen Ali', address: 'a@b.co'});
  assert.deepEqual(parseSender('a@b.co'), {name: '', address: 'a@b.co'});
  assert.equal(parseSender('not an address'), null);
  const raw = buildMessage({from: {name: 'Öğretmen', address: 'a@b.co'}, to: 'c@d.co', subject: 'Plain', text: 't', html: 'h', date: new Date('2026-12-07T10:00:00Z'), id: '11111111-2222-3333-4444-555555555555'});
  assert.match(raw, /^From: =\?UTF-8\?B\?[^?]+\?= <a@b\.co>\r\n/);
  assert.match(raw, /\r\nSubject: Plain\r\n/);
  assert.match(raw, /\r\nDate: Mon, 07 Dec 2026 10:00:00 \+0000\r\n/);
  assert.match(raw, /\r\nMessage-ID: <11111111-2222-3333-4444-555555555555@b\.co>\r\n/);
  assert.ok(raw.endsWith('--sf-11111111222233334444555555555555--\r\n'));
});
