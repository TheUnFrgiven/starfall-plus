// Student accounts that teachers create, parent codes, printable sign-in cards and the group board.

// ---------- Sign-in details ----------
const PASSWORD_WORDS = ['star', 'moon', 'comet', 'rocket', 'robot', 'orbit', 'planet', 'nova', 'pixel', 'laser', 'meteor', 'galaxy',
  'saturn', 'mars', 'venus', 'luna', 'astro', 'cosmo', 'solar', 'nebula', 'photon', 'zenith', 'aurora', 'quasar', 'jupiter', 'pluto',
  'alien', 'beacon', 'crater', 'eclipse', 'falcon', 'glow', 'halo', 'ion', 'jet', 'kite', 'lunar', 'magnet', 'neon', 'ocean', 'polar',
  'quartz', 'radar', 'shuttle', 'titan', 'vector', 'wave', 'zoom'];
const randomInt = max => crypto.getRandomValues(new Uint32Array(1))[0] % max;
const fourDigits = () => String(randomInt(10000)).padStart(4, '0');
// Easy to read aloud and type: two space words and four digits, e.g. comet-pixel-4821.
const makePassword = () => PASSWORD_WORDS[randomInt(PASSWORD_WORDS.length)] + '-' + PASSWORD_WORDS[randomInt(PASSWORD_WORDS.length)] + '-' + fourDigits();
const TURKISH_LETTERS = {ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u'};
function makeUsername(nickname) {
  const base = nickname.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, ch => TURKISH_LETTERS[ch]).normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 14);
  return (base || 'student') + '_' + fourDigits();
}
const formatCode = code => code ? code.slice(0, 5) + '-' + code.slice(5) : '';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Creates the game sign-in through the account gateway. A generated username that is taken is
// replaced; a username the teacher typed is reported. Rate limits wait and retry.
async function createLogin(learner, nickname, {username = '', password = makePassword()} = {}, onWait) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const typed = attempt === 0 && Boolean(username);
    try {
      const result = await gateway({action: 'student_login', learner, username: typed ? username : makeUsername(nickname), password}, true);
      return {username: result.username, password};
    } catch (error) {
      if (error.status === 429) { onWait?.(); await pause(20000); continue; }
      if (error.status === 400 && !typed) continue;
      throw error;
    }
  }
  throw Error(t('loginNotCreated'));
}
function passwordField(input, label) {
  const again = h('button', {type: 'button', class: 'btn secondary icon', 'aria-label': t('newPasswordIdea'), title: t('newPasswordIdea'), on: {click: () => { input.value = makePassword(); }}}, icon('refresh'));
  return h('label', {class: 'field'}, h('span', {text: label}), h('div', {class: 'row', style: 'flex-wrap:nowrap'}, input, again), h('span', {class: 'hint', text: t('passwordRule')}));
}
const passwordInput = () => h('input', {minlength: 12, maxlength: 128, value: makePassword(), autocomplete: 'off', spellcheck: 'false', class: 'mono'});
const usernameInput = () => h('input', {maxlength: 24, pattern: '[A-Za-z0-9_]{3,24}', placeholder: t('autoUsername'), autocomplete: 'off', spellcheck: 'false'});
function checkTyped(username, password) {
  if (username && !/^[a-z0-9_]{3,24}$/.test(username)) throw Error(t('usernameRule'));
  if (password.length < 12 || password.length > 128) throw Error(t('passwordRule'));
}

// ---------- Parent invitations ----------
// A line of the pasted list may end with the parent's email: "Ece Yıldız ece.veli@example.com".
const EMAIL_AT_END = /^(.*?)[\s,;<(\t-]*([^\s<>(),;]+@[^\s<>(),;]+\.[^\s<>(),;]+)[>)]?\s*$/;
const looksLikeEmail = value => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && value.length <= 254;
function splitNameEmail(line) {
  const m = EMAIL_AT_END.exec(line);
  if (m && m[1].trim()) return {name: m[1].trim().replace(/[\s,;:-]+$/, ''), email: m[2].toLowerCase()};
  // A word with @ that is not a full address is still meant as an email, so it is checked and reported.
  const broken = /^(.*?)[\s,;<(-]+(\S*@\S*)$/.exec(line.trim());
  return broken && broken[1].trim() ? {name: broken[1].trim(), email: broken[2].replace(/[<>()]/g, '').toLowerCase()} : {name: line.trim(), email: ''};
}
// Sends parent emails through the gateway: one request for up to 60 students. Returns learner → status.
async function sendInvites(items, onWait) {
  if (!items.length) return {};
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await gateway({action: 'invite_parents', items, lang}, true);
      return Object.fromEntries(result.results.map(r => [r.learner, r.status]));
    } catch (error) {
      if (error.status === 429 && attempt < 2 && !/daily/i.test(error.message)) { onWait?.(); await pause(20000); continue; }
      const status = error.status === 503 ? 'off' : error.status === 429 ? 'limit' : 'failed';
      return Object.fromEntries(items.map(i => [i.learner, status]));
    }
  }
  return Object.fromEntries(items.map(i => [i.learner, 'failed']));
}
const INVITE_STATUS = {sent: ['inviteSent', 'ok', 'mail'], failed: ['inviteFailed', 'warn', 'alert'], email: ['inviteBadEmail', 'warn', 'alert'],
  limit: ['inviteLimit', 'warn', 'clock'], off: ['inviteOff', '', 'info'], pending: ['invitePending', '', 'clock']};
const inviteBadge = status => { const [key, kind, iconName] = INVITE_STATUS[status] || INVITE_STATUS.failed; return badge(t(key), kind, iconName); };
// The latest invitation of a managed account, for its teacher: masked address, when and how it went.
const inviteLine = invite => invite ? h('div', {class: 'row small', style: 'gap:8px'}, icon('mail'), h('span', {text: t('lastInvite', {email: invite.email, date: dateTimeText(invite.at)})}), inviteBadge(invite.status)) : null;

// Email parents of accounts the teacher already made: one address per student, empty rows are skipped.
function openInviteParents(room) {
  const c = findClass(room);
  const learners = membersOf(room).map(findLearner).filter(isManaged).sort((a, b) => a.nickname.localeCompare(b.nickname, locale()));
  const inputs = new Map(learners.map(l => [l.id, h('input', {type: 'email', maxlength: 254, placeholder: t('parentEmailPlaceholder'), autocomplete: 'off', 'aria-label': t('parentEmailFor', {name: l.nickname})})]));
  const progress = h('p', {class: 'small', role: 'status', 'aria-live': 'polite'});
  modal({title: t('emailParents'), subtitle: t('emailParentsLead', {room: c?.name || ''}), wide: true,
    body: [h('div', {class: 'table-scroll'}, h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: t('colStudent')}), h('th', {text: t('parentEmail')}), h('th', {text: t('lastInviteShort')}))),
      h('tbody', null, learners.map(l => h('tr', null, h('td', null, h('strong', {text: l.nickname})), h('td', {style: 'min-width:240px'}, inputs.get(l.id)),
        h('td', null, l.invite ? h('div', {class: 'stack', style: 'gap:2px'}, inviteBadge(l.invite.status), h('small', {class: 'muted', text: l.invite.email + ' · ' + dateText(l.invite.at)})) : h('span', {class: 'faint', text: '—'}))))))),
      h('div', {class: 'note'}, icon('info'), h('span', {text: t('inviteNote')})), progress],
    actions: [{label: t('cancel')}, {label: t('sendInvites'), kind: 'primary', icon: 'send', run: async () => {
      const items = learners.map(l => ({learner: l.id, email: inputs.get(l.id).value.trim()})).filter(i => i.email);
      if (!items.length) throw Error(t('enterParentEmail'));
      const bad = items.find(i => !looksLikeEmail(i.email));
      if (bad) throw Error(t('checkEmailOf', {name: findLearner(bad.learner).nickname}));
      progress.textContent = t('sendingInvites');
      const results = await sendInvites(items, () => { progress.textContent = t('waitingRateLimit'); });
      const sent = Object.values(results).filter(x => x === 'sent').length;
      await refreshAll();
      if (sent === items.length) toast(t('invitesSent', {n: sent}));
      else toast(Object.values(results).includes('off') ? t('inviteOffLong') : t('invitesPartly', {n: sent, total: items.length}), true);
    }}]});
}

// ---------- Creating accounts ----------
function openCreateStudents(room) {
  const c = findClass(room);
  let mode = 'list';
  const list = h('textarea', {rows: 9, placeholder: t('namesPlaceholder'), spellcheck: 'false'});
  const count = h('span', {class: 'hint'});
  const entries = () => list.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(splitNameEmail);
  const updateCount = () => {
    const rows = entries(), n = rows.length, mails = rows.filter(r => r.email).length;
    count.textContent = n > 60 ? t('tooManyNames') : t('nNamesFound', {n}) + (mails ? ' · ' + t('nParentEmails', {n: mails}) : '');
    count.classList.toggle('bad-text', n > 60);
  };
  list.addEventListener('input', updateCount); updateCount();
  const one = h('input', {maxlength: 20, placeholder: t('nicknamePlaceholder')});
  const user = usernameInput(), pass = passwordInput();
  const parentMail = h('input', {type: 'email', maxlength: 254, placeholder: t('parentEmailPlaceholder'), autocomplete: 'off'});
  const listPane = h('label', {class: 'field'}, h('span', {text: t('studentNames')}), list, count, h('span', {class: 'hint', text: t('namesEmailHint')}));
  const onePane = h('div', {class: 'stack'}, field(t('nickname'), one, t('nicknameHint')),
    h('div', {class: 'grid2'}, field(t('studentUsername'), user, t('usernameAutoHint')), passwordField(pass, t('password'))),
    field(t('parentEmailOptional'), parentMail, t('parentEmailHint')));
  const pane = h('div');
  const show = () => { pane.replaceChildren(mode === 'list' ? listPane : onePane); (mode === 'list' ? list : one).focus(); };
  const progress = h('p', {class: 'small', role: 'status', 'aria-live': 'polite'});
  modal({title: t('createAccounts'), subtitle: t('createAccountsLead', {room: c?.name || ''}), wide: true,
    body: [segmented([['list', t('pasteList')], ['one', t('oneStudent')]], mode, value => { mode = value; show(); }, t('createAccounts')), pane,
      h('div', {class: 'note'}, icon('info'), h('span', {text: t('createAccountsNote')})), progress],
    actions: [{label: t('cancel')}, {label: t('createAccounts'), kind: 'primary', icon: 'userPlus', run: async () => {
      const rows0 = mode === 'list' ? entries() : [{name: one.value.trim(), email: parentMail.value.trim().toLowerCase()}].filter(r => r.name);
      const chosen = rows0.map(r => r.name);
      if (!chosen.length) throw Error(t('nameRequired'));
      const badMail = rows0.find(r => r.email && !looksLikeEmail(r.email));
      if (badMail) throw Error(t('checkEmailOf', {name: badMail.name}));
      if (chosen.length > 60) throw Error(t('tooManyNames'));
      const long = chosen.find(n => n.length > 20);
      if (long) throw Error(t('nameTooLong', {name: long}));
      const typed = mode === 'one' ? {username: user.value.trim().toLowerCase(), password: pass.value} : {};
      if (mode === 'one') checkTyped(typed.username, typed.password);
      progress.textContent = t('creatingProfiles');
      const made = await rpc('create_class_students', {room, names: chosen});
      const rows = [];
      for (const [i, s] of made.entries()) {
        progress.textContent = t('creatingLogins', {n: i + 1, total: made.length});
        try { rows.push({...s, ...await createLogin(s.id, s.nickname, typed, () => { progress.textContent = t('waitingRateLimit'); })}); }
        catch (error) { rows.push({...s, error: error.message}); }
      }
      // Profiles come back in the order of the names, so each keeps the email typed beside it.
      const invites = made.map((s, i) => ({learner: s.id, email: rows0[i]?.email || ''})).filter(i => i.email);
      if (invites.length) {
        progress.textContent = t('sendingInvites');
        const results = await sendInvites(invites, () => { progress.textContent = t('waitingRateLimit'); });
        for (const r of rows) if (results[r.id]) r.invite = results[r.id];
      }
      await refreshAll();
      showLoginCards(rows, c?.name);
    }}]});
  show();
}

// Passwords exist only in this dialog, so closing it without printing or copying asks first.
function showLoginCards(rows, roomName, {passwords = true} = {}) {
  let saved = !passwords;
  const failed = rows.filter(r => r.error);
  const csv = () => [[t('colStudent'), t('studentUsername'), passwords ? t('password') : null, t('parentCode')].filter(x => x !== null),
    ...rows.map(r => [r.nickname, r.username || '', passwords ? r.password || '' : null, formatCode(r.claim_code)].filter(x => x !== null))]
    .map(row => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\n');
  const invited = rows.some(r => r.invite);
  const table = h('table', {class: 'table-plain'},
    h('thead', null, h('tr', null, h('th', {text: t('colStudent')}), h('th', {text: t('studentUsername')}), passwords ? h('th', {text: t('password')}) : null, h('th', {text: t('parentCode')}),
      invited ? h('th', {text: t('parentEmail')}) : null)),
    h('tbody', null, rows.map(r => h('tr', null, h('td', null, h('strong', {text: r.nickname})),
      h('td', null, r.username ? h('code', {text: r.username}) : r.error ? badge(t('noLoginYet'), 'warn', 'alert') : h('span', {class: 'faint', text: '—'})),
      passwords ? h('td', null, r.password && r.username ? h('code', {text: r.password}) : h('span', {class: 'faint', text: '—'})) : null,
      h('td', null, r.claim_code ? h('code', {text: formatCode(r.claim_code)}) : h('span', {class: 'faint', text: '—'})),
      invited ? h('td', null, r.invite ? inviteBadge(r.invite) : h('span', {class: 'faint', text: '—'})) : null))));
  modal({title: passwords ? t('loginCards') : t('parentSlips'), subtitle: passwords ? t('loginCardsLead', {n: rows.length - failed.length}) : t('parentSlipsLead'), wide: true, dismissable: !passwords,
    body: [passwords ? h('div', {class: 'note gold'}, icon('alert'), h('span', {text: t('passwordsOnlyNow')})) : null,
      failed.length ? h('div', {class: 'note'}, icon('info'), h('span', {text: t('someLoginsFailed', {n: failed.length})})) : null,
      rows.some(r => r.invite === 'off') ? h('div', {class: 'note'}, icon('info'), h('span', {text: t('inviteOffLong')})) : null,
      rows.some(r => r.invite === 'sent') ? h('div', {class: 'note'}, icon('mail'), h('span', {text: t('invitesSentNote', {n: rows.filter(r => r.invite === 'sent').length})})) : null,
      h('div', {class: 'table-wrap', style: 'box-shadow:none'}, table)],
    actions: [
      {label: t('copyList'), icon: 'copy', run: async () => { await copyText(csv(), t('listCopied')); saved = true; return false; }},
      {label: t('printCards'), icon: 'print', run: () => { printCards(rows, roomName, passwords); saved = true; return false; }},
      {label: t('done'), kind: 'primary', run: async () => {
        if (!saved && !await confirmDialog(t('cardsNotSavedConfirm'), {confirmLabel: t('closeAnyway')})) return false;
      }}]});
}

function printCards(rows, roomName, passwords = true) {
  document.getElementById('print-sheet')?.remove();
  const sheet = h('div', {id: 'print-sheet'}, rows.map(r => h('div', {class: 'print-card'},
    h('div', {class: 'pc-head'}, h('img', {src: botArt, alt: ''}), h('div', null, h('strong', {text: 'Starfall+'}), h('small', {text: roomName || ''}))),
    h('h3', {text: r.nickname}),
    passwords && r.username ? h('dl', null, h('dt', {text: t('studentUsername')}), h('dd', {text: r.username}), h('dt', {text: t('password')}), h('dd', {text: r.password})) : null,
    passwords && r.username ? h('p', {class: 'pc-hint', text: t('cardGameHint')}) : null,
    r.claim_code ? h('div', {class: 'pc-parent'}, h('strong', {text: t('forParents')}), h('p', {text: t('cardParentHint')}), h('code', {text: formatCode(r.claim_code)})) : null)));
  document.body.append(sheet);
  const cleanup = () => { sheet.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

// ---------- A student account the teacher manages ----------
function managedAccount(l) {
  const room = teacherClassOf(l.id);
  const user = l.login ? null : usernameInput(), pass = passwordInput();
  const save = h('button', {type: 'submit', class: 'btn primary', text: l.login ? t('resetStudentPassword') : t('createStudentLogin')});
  const loginForm = h('form', {class: 'form'}, h('p', {text: l.login ? t('studentLoginExists', {u: l.login}) : t('managedNoLogin')}),
    user ? field(t('studentUsername'), user, t('usernameAutoHint')) : null, passwordField(pass, l.login ? t('newPassword') : t('password')), h('div', null, save));
  loginForm.addEventListener('submit', e => { e.preventDefault(); busy(save, async () => {
    const typed = {username: user ? user.value.trim().toLowerCase() : '', password: pass.value};
    checkTyped(typed.username, typed.password);
    const login = l.login ? {username: (await gateway({action: 'student_login', learner: l.id, password: typed.password}, true)).username, password: typed.password}
      : await createLogin(l.id, l.nickname, typed);
    await refreshAll();
    showLoginCards([{id: l.id, nickname: l.nickname, claim_code: l.claim_code, ...login}], room?.name);
  }); });

  const name = h('input', {maxlength: 20, required: true, value: l.nickname});
  const rename = h('button', {type: 'submit', class: 'btn secondary', text: t('save')});
  const nameForm = h('form', {class: 'row', style: 'flex-wrap:nowrap'}, name, rename);
  nameForm.addEventListener('submit', e => { e.preventDefault(); busy(rename, async () => {
    if (!name.value.trim()) throw Error(t('nameRequired'));
    await rpc('rename_learner', {learner: l.id, nickname: name.value.trim()}); await refreshAll(t('saved'));
  }); });

  const mail = h('input', {type: 'email', maxlength: 254, required: true, placeholder: t('parentEmailPlaceholder'), autocomplete: 'off'});
  const sendMail = h('button', {type: 'submit', class: 'btn primary'}, icon('send'), t('sendInvite'));
  const mailForm = h('form', {class: 'stack', style: 'gap:8px'}, h('label', {class: 'field'}, h('span', {text: t('emailTheParent')}),
    h('div', {class: 'row', style: 'flex-wrap:nowrap'}, mail, sendMail), h('span', {class: 'hint', text: t('parentEmailHint')})), inviteLine(l.invite));
  mailForm.addEventListener('submit', e => { e.preventDefault(); busy(sendMail, async () => {
    const value = mail.value.trim().toLowerCase();
    if (!looksLikeEmail(value)) throw Error(t('checkEmailOf', {name: l.nickname}));
    const status = (await sendInvites([{learner: l.id, email: value}]))[l.id];
    await refreshAll();
    if (status === 'sent') toast(t('invitesSent', {n: 1})); else toast(status === 'off' ? t('inviteOffLong') : t(INVITE_STATUS[status]?.[0] || 'inviteFailed'), true);
  }); });
  const codeCard = card(t('parentCode'), t('parentCodeLead'), h('div', {class: 'stack'}, codeBox(formatCode(l.claim_code)), mailForm,
    h('div', {class: 'row'},
      h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => printCards([{nickname: l.nickname, claim_code: l.claim_code}], room?.name, false)}}, icon('print'), t('printParentSlip')),
      h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
        if (!await confirmDialog(t('renewCodeConfirm'), {confirmLabel: t('newCode'), danger: false})) return;
        await rpc('renew_claim_code', {learner: l.id}); await refreshAll(t('codeRenewed'));
      })}}, icon('refresh'), t('newCode')))));

  const remove = h('button', {type: 'button', class: 'btn danger', on: {click: e => busy(e.currentTarget, async () => {
    if (!await confirmDialog(t('deleteAccountConfirm', {name: l.nickname}), {confirmLabel: t('deleteAccount')})) return;
    await gateway({action: 'remove_student', learner: l.id}, true);
    invalidate(); await loadState(); go(room ? '#/class/' + room.id + '/students' : '#/home'); toast(t('accountDeleted', {name: l.nickname}));
  })}}, icon('trash'), t('deleteAccount'));

  return h('div', {class: 'cols'},
    h('div', {class: 'stack'}, card(t('studentSignIn'), t('managedSignInLead'), loginForm), codeCard),
    h('div', {class: 'stack'},
      card(t('studentName'), t('studentNameLead'), nameForm),
      card(t('privacyTitle'), t('managedPrivacyLead'), h('div', {class: 'stack'},
        h('div', {class: 'toggle-row'}, h('div', null, h('strong', {text: t('focusPermissionTeacher')}), h('p', {text: t('focusPermissionTeacherLead')})),
          toggle(l.focus_allowed, async value => { await rpc('set_focus_allowed', {learner: l.id, enabled: value}); await refreshAll(value ? t('focusAllowedSaved') : t('focusBlockedSaved')); }, t('focusPermissionTeacher'))),
        h('div', {class: 'toggle-row'}, h('div', null, h('strong', {text: t('comparisons')}), h('p', {text: t('comparisonsLead')})),
          toggle(l.comparisons, async value => { await rpc('set_comparisons', {learner: l.id, enabled: value}); await refreshAll(t('saved')); }, t('comparisons'))))),
      card(t('deleteAccount'), t('deleteAccountLead'), h('div', null, remove))));
}
// Deletes a managed account from a list without opening its page.
async function deleteManaged(l, room) {
  if (!await confirmDialog(t('deleteAccountConfirm', {name: l.nickname}), {confirmLabel: t('deleteAccount')})) return;
  await gateway({action: 'remove_student', learner: l.id}, true);
  await refreshAll(t('accountDeleted', {name: l.nickname}));
}

// ---------- Group board ----------
// Each student is in at most one group. Cards drag between columns; the menu on each card does the
// same for touch screens and keyboards.
function classGroups(c, o) {
  const stats = Object.fromEntries(o.students.map(s => [s.id, s]));
  const names = Object.fromEntries(o.students.map(s => [s.id, s.nickname]));
  const box = h('div');
  let dragging = null;
  const move = async (id, target) => {
    const groups = groupsOf(c.id);
    if ((groups.find(g => g.learners.includes(id))?.id || null) === target) return;
    const before = groups.map(g => [g, [...g.learners]]);
    for (const g of groups) g.learners = g.learners.filter(x => x !== id);
    if (target) groups.find(g => g.id === target)?.learners.push(id);
    draw();
    try { await rpc('move_to_group', {room: c.id, learner: id, grp: target}); }
    catch (error) { for (const [g, learners] of before) g.learners = learners; draw(); toast(error.message, true); }
  };
  const draw = () => {
    const members = membersOf(c.id).map(findLearner).filter(Boolean).sort((a, b) => a.nickname.localeCompare(b.nickname, locale()));
    const groups = groupsOf(c.id);
    const placed = new Map(groups.flatMap(g => g.learners.map(id => [id, g.id])));
    const mover = (l, g) => {
      const s = stats[l.id], accuracy = s?.first ? pct(s.first_correct, s.first) : null;
      // The menu always reads "Move to…" and lists only the other places.
      const places = [['none', t('ungrouped')], ...groups.map(x => [x.id, x.name])].filter(([id]) => id !== (g?.id || 'none'));
      const where = select([['', t('moveTo') + '…'], ...places], '', {class: 'move-select', 'aria-label': t('moveStudent', {name: l.nickname})});
      where.options[0].disabled = true;
      where.addEventListener('change', () => move(l.id, where.value === 'none' ? null : where.value));
      const item = h('div', {class: 'mover', draggable: 'true'}, h('span', {class: 'grip'}, icon('grip')), avatar(l.nickname),
        h('div', {class: 'grow'}, h('strong', {text: l.nickname}), accuracy == null ? h('small', {class: 'faint', text: t('noAnswersShort')}) : h('small', {class: 'tone-' + tone(accuracy), text: t('firstTryShort', {p: accuracy})})),
        where);
      item.addEventListener('dragstart', e => { dragging = l.id; e.dataTransfer.setData('text/plain', l.id); e.dataTransfer.effectAllowed = 'move'; requestAnimationFrame(() => item.classList.add('dragging')); });
      item.addEventListener('dragend', () => { dragging = null; item.classList.remove('dragging'); box.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); });
      return item;
    };
    const column = g => {
      const list = members.filter(l => (placed.get(l.id) || null) === (g?.id || null));
      const col = h('section', {class: 'board-col' + (g ? '' : ' ungrouped'), 'aria-label': g ? g.name : t('ungrouped')},
        h('div', {class: 'board-head'}, h('h3', {text: g ? g.name : t('ungrouped'), title: g ? g.name : null}), badge(String(list.length)),
          g ? h('button', {type: 'button', class: 'btn ghost sm icon', 'aria-label': t('editGroupNamed', {name: g.name}), on: {click: () => openGroupModal({room: c.id, group: g})}}, icon('edit')) : null,
          g ? h('button', {type: 'button', class: 'btn ghost sm icon', 'aria-label': t('deleteGroupNamed', {name: g.name}), on: {click: e => busy(e.currentTarget, async () => {
            if (!await confirmDialog(t('deleteGroupConfirm', {name: g.name}), {confirmLabel: t('delete')})) return;
            await rpc('delete_group', {grp: g.id}); await refreshAll(t('groupDeleted'));
          })}}, icon('trash')) : null),
        h('div', {class: 'board-body'}, list.length ? list.map(l => mover(l, g)) : h('div', {class: 'board-empty', text: g ? t('dropHere') : t('everyoneGrouped')})),
        g && list.length ? h('div', {class: 'board-foot'},
          h('button', {type: 'button', class: 'btn focus sm', on: {click: () => openFocusModal({room: c.id, members: list.map(l => l.id)})}}, icon('target'), t('assignFocus')),
          h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openActivityModal({room: c.id, members: list.map(l => l.id)})}}, icon('book'), t('questionSetShort'))) : null);
      col.addEventListener('dragover', e => { if (!dragging) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; col.classList.add('drop'); });
      col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
      col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('drop'); const id = dragging || e.dataTransfer.getData('text/plain'); dragging = null; if (id) move(id, g?.id || null); });
      return col;
    };
    box.replaceChildren(members.length ? h('div', {class: 'board'}, column(null), groups.map(column))
      : emptyState(t('noStudentsTitle'), t('groupsNeedStudents')));
  };
  const groups = groupsOf(c.id);
  const suggestions = classRecommendations(o).filter(r => r.struggling.length >= 2 && !groups.some(g => r.struggling.every(id => g.learners.includes(id)) && g.learners.length === r.struggling.length));
  draw();
  return [
    h('div', {class: 'toolbar'}, h('p', {text: t('boardLead')}), h('button', {type: 'button', class: 'btn primary', on: {click: () => openGroupModal({room: c.id})}}, icon('plus'), t('newGroup'))),
    box,
    suggestions.length ? h('div', {style: 'margin-top:16px'}, card(t('suggestedGroups'), t('suggestedGroupsLead'), h('div', {class: 'list'}, suggestions.map(r => h('div', {class: 'list-row'},
      h('span', {class: 'dot'}, icon('sparkle')),
      h('div', {class: 'grow'}, h('strong', {text: skillName(r.topic, r.difficulty)}), h('div', {class: 'chips', style: 'margin-top:4px'}, r.struggling.map(id => badge(names[id] || '?')))),
      h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openGroupModal({room: c.id, members: r.struggling, name: t('groupNameSuggestion', {skill: topicName(r.topic)})})}}, icon('layers'), t('saveAsGroup'))))), null, 'sun')) : null];
}
