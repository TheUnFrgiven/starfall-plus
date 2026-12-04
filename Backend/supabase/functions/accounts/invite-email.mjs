// Parent invitation email for a teacher-made student account. Plain and short, in Turkish or English.
// The link carries only the parent code; no password, child email or report data is sent.

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const formatCode = code => String(code).replace(/^(.{5})(.{5})$/, '$1-$2');

const copy = {
  tr: {
    subject: n => `${n} için Starfall+ veli daveti`,
    hello: 'Merhaba,',
    intro: (teacher, n, room) => `Öğretmen ${teacher}, ${room ? room + ' sınıfı için ' : ''}${n} adına bir Starfall+ öğrenci hesabı açtı.`,
    why: 'Çocuğunuzun matematik ilerlemesini görmek, oyun girişini ve izinleri yönetmek için hesabı veli hesabınıza bağlayın.',
    button: 'Hesabı bağla',
    steps: 'Bağlantı Starfall+ panelini açar. Veli hesabınızla giriş yapın ya da yeni bir hesap oluşturun; çocuk hesabı otomatik olarak sizinle bağlanır.',
    code: 'Bağlantı açılmazsa panelde “Veli kodum var” seçeneğine bu kodu girin:',
    ignore: 'Bu daveti beklemiyorsanız e-postayı yok sayabilirsiniz. Kod yalnızca bir kez kullanılabilir ve öğretmen yenisini oluşturursa geçersiz olur.',
  },
  en: {
    subject: n => `Starfall+ parent invitation for ${n}`,
    hello: 'Hello,',
    intro: (teacher, n, room) => `${teacher} has made a Starfall+ student account for ${n}${room ? ' in the class ' + room : ''}.`,
    why: "Link the account to your parent account to follow your child's maths progress and manage their game sign-in and permissions.",
    button: 'Link the account',
    steps: 'The link opens the Starfall+ portal. Sign in with your parent account or create one; the child account is linked to you automatically.',
    code: 'If the link does not open, choose “I have a parent code” in the portal and enter:',
    ignore: 'If you were not expecting this, you can ignore this email. The code works once and stops working if the teacher makes a new one.',
  },
};

export function inviteEmail({nickname, teacher, room, code, portal, lang}) {
  const c = copy[lang === 'en' ? 'en' : 'tr'];
  const base = String(portal || '').replace(/#.*$/, '');
  const link = `${base}${base.endsWith('/') ? '' : '/'}#/claim/${encodeURIComponent(code)}`;
  const intro = c.intro(teacher || 'Starfall+', nickname, room);
  const text = [c.hello, '', intro, c.why, '', `${c.button}: ${link}`, '', c.steps, '', `${c.code} ${formatCode(code)}`, '', c.ignore].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#1d2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:12px;border:1px solid #e3e7f0" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 28px 8px;font-size:20px;font-weight:bold;color:#3b3f9e">Starfall+</td></tr>
<tr><td style="padding:8px 28px;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px">${escape(c.hello)}</p>
<p style="margin:0 0 12px">${escape(intro)}</p>
<p style="margin:0 0 20px">${escape(c.why)}</p>
<p style="margin:0 0 20px"><a href="${escape(link)}" style="display:inline-block;background:#4f55d6;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px">${escape(c.button)}</a></p>
<p style="margin:0 0 12px;color:#4a5368">${escape(c.steps)}</p>
<p style="margin:0 0 4px;color:#4a5368">${escape(c.code)}</p>
<p style="margin:0 0 20px;font-family:Consolas,Menlo,monospace;font-size:20px;letter-spacing:2px;font-weight:bold">${escape(formatCode(code))}</p>
<p style="margin:0 0 8px;font-size:13px;color:#6b7387">${escape(c.ignore)}</p>
</td></tr><tr><td style="padding:0 28px 24px"></td></tr></table></td></tr></table></body></html>`;
  return {subject: c.subject(nickname), text, html, link};
}
