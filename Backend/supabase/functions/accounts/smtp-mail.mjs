// A small SMTP sender for parent invitations through a mailbox such as Gmail (implicit TLS on port 465).
// One connection sends every message; a rejected recipient fails only its own message.
// `connect` returns a Deno.Conn-like object ({read, write, close}); tests pass a plain socket.

const encoder = new TextEncoder(), decoder = new TextDecoder();
const CRLF = '\r\n';

function base64(text) {
  const bytes = encoder.encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
const wrap = text => text.replace(/.{1,76}/g, line => line + CRLF);
const encodeWord = text => /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${base64(text)}?=`;
// "Name <a@b.c>" or "a@b.c" → {name, address}
export function parseSender(value) {
  const match = String(value ?? '').match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^<>\s]+@[^<>\s]+)>\s*$/);
  if (match) return {name: match[1]?.trim() || '', address: match[2]};
  const plain = String(value ?? '').trim();
  return /^[^\s@<>]+@[^\s@<>]+$/.test(plain) ? {name: '', address: plain} : null;
}
const cleanAddress = value => /^[^\s@<>\r\n]+@[^\s@<>\r\n]+$/.test(String(value ?? '')) ? String(value) : null;

export function buildMessage({from, to, subject, text, html, date = new Date(), id = crypto.randomUUID()}) {
  const boundary = 'sf-' + id.replaceAll('-', '');
  const domain = from.address.split('@')[1];
  const headers = [
    `From: ${from.name ? encodeWord(from.name) + ' ' : ''}<${from.address}>`,
    `To: <${to}>`,
    `Subject: ${encodeWord(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`];
  const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', wrap(base64(body))].join(CRLF);
  return headers.join(CRLF) + CRLF + CRLF + part('text/plain', text) + part('text/html', html) + `--${boundary}--` + CRLF;
}

function session(conn, timeoutMs) {
  let buffer = '';
  const chunk = new Uint8Array(4096);
  const withTimeout = promise => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SMTP timeout')), timeoutMs);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
  // A reply ends with a line "ddd text"; earlier lines of a multi-line reply use "ddd-text".
  async function reply() {
    for (;;) {
      const lines = buffer.split(CRLF);
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i]) || /^\d{3}$/.test(lines[i])) {
          buffer = lines.slice(i + 1).join(CRLF);
          return {code: Number(lines[i].slice(0, 3)), text: lines.slice(0, i + 1).join('\n')};
        }
      }
      const n = await withTimeout(conn.read(chunk));
      if (n === null || n === 0) throw new Error('SMTP connection closed');
      buffer += decoder.decode(chunk.subarray(0, n), {stream: true});
    }
  }
  async function send(line) {
    const bytes = encoder.encode(line + CRLF);
    for (let written = 0; written < bytes.length;) written += await withTimeout(conn.write(bytes.subarray(written)));
  }
  async function command(line, expected) {
    if (line !== null) await send(line);
    const answer = await reply();
    if (!expected.includes(answer.code)) { const error = new Error('SMTP ' + answer.code); error.code = answer.code; throw error; }
    return answer;
  }
  return {command, send};
}

// Sends each {to, subject, text, html}; returns one boolean per message. Throws only if the server
// cannot be reached or refuses the sign-in, so the caller can report every message as failed.
export async function sendSmtp({host, port = 465, user, pass, from, messages, connect, timeoutMs = 15000}) {
  const sender = parseSender(from) ?? parseSender(user);
  if (!sender) throw new Error('SMTP sender address is missing');
  const conn = await connect({hostname: host, port});
  const results = [];
  try {
    const {command, send} = session(conn, timeoutMs);
    await command(null, [220]);
    await command('EHLO starfall-plus', [250]);
    await command('AUTH PLAIN ' + base64('\0' + user + '\0' + pass), [235]);
    for (const message of messages) {
      const to = cleanAddress(message.to);
      if (!to) { results.push(false); continue; }
      try {
        await command(`MAIL FROM:<${sender.address}>`, [250]);
        await command(`RCPT TO:<${to}>`, [250, 251]);
        await command('DATA', [354]);
        const body = buildMessage({from: sender, to, subject: message.subject, text: message.text, html: message.html});
        // Base64 bodies never start a line with a dot, but stuff dots anyway as SMTP requires.
        await send(body.replace(/\r\n\./g, '\r\n..') + '.');
        await command(null, [250]);
        results.push(true);
      } catch (error) {
        results.push(false);
        // A lost connection fails the rest; messages already accepted stay counted as sent.
        if (!error.code) { while (results.length < messages.length) results.push(false); return results; }
        await command('RSET', [250]).catch(() => {});
      }
    }
    await command('QUIT', [221]).catch(() => {});
  } finally {
    try { conn.close(); } catch { /* already closed */ }
  }
  return results;
}
