import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteEmail } from '../supabase/functions/accounts/invite-email.mjs';

test('parent invitation email links the parent code and escapes names', () => {
  const mail = inviteEmail({nickname: 'Ada <b>', teacher: 'ms_kaya', room: '4-A & B', code: 'ABCDEFGHJK', portal: 'https://portal.example/#/home', lang: 'tr'});
  assert.equal(mail.link, 'https://portal.example/#/claim/ABCDEFGHJK');
  assert.equal(mail.subject, 'Ada <b> için Starfall+ veli daveti');
  assert.ok(mail.html.includes('Ada &lt;b&gt;') && !mail.html.includes('Ada <b>'));
  assert.ok(mail.html.includes('4-A &amp; B'));
  assert.ok(mail.text.includes('ABCDE-FGHJK') && mail.text.includes(mail.link));
  assert.ok(!/password|şifre/i.test(mail.text));
  const english = inviteEmail({nickname: 'Ada', teacher: 'ms_kaya', room: null, code: 'ABCDEFGHJK', portal: 'https://portal.example', lang: 'en'});
  assert.equal(english.link, 'https://portal.example/#/claim/ABCDEFGHJK');
  assert.match(english.text, /^Hello,/);
  assert.match(english.text, /Check your username, then choose Link my child/);
  assert.match(mail.text, /Çocuğumu bağla/);
  assert.ok(!english.text.includes('class'));
});
