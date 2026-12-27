'use strict';
/* Starfall+ Learning Portal: shell, sign-in, pages, dialogs and start-up. */

// ---------- Router ----------
const route = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
window.addEventListener('hashchange', () => {
  if (CLAIM_LINK.test(location.hash)) { rememberClaimLink(); if (state) void claimPending(); else renderAuth('signup'); return; }
  if (state) render();
});

function render() {
  if (!state) return;
  renderVersion++;
  const [page, id, tab] = route();
  let content;
  if (page === 'settings') content = pageSettings();
  else if (page === 'class') content = pageClass(id, tab || 'overview');
  else if (page === 'student') content = pageStudent(id, tab || 'progress');
  else content = view === 'teacher' ? pageTeacherHome() : pageParentHome();
  $('root').replaceChildren(shell(content));
  window.scrollTo({top: 0});
  if (state.role == null) chooseRole(true);
}

// ---------- Shell ----------
function shell(content) {
  const app = h('div', {class: 'app'});
  const toggleDrawer = open => app.classList.toggle('drawer', open);
  app.append(sidebar(() => toggleDrawer(false)), h('div', {class: 'scrim', on: {click: () => toggleDrawer(false)}}),
    h('div', {class: 'main-wrap'},
      h('header', {class: 'mobilebar stars'},
        h('button', {type: 'button', 'aria-label': t('openMenu'), on: {click: () => toggleDrawer(true)}}, icon('menu')),
        brand(),
        h('button', {type: 'button', 'aria-label': t('refresh'), on: {click: e => busy(e.currentTarget, () => refreshAll(t('refreshed')))}}, icon('refresh'))),
      h('main', {class: 'main', id: 'main'}, content)));
  return app;
}
function brand() {
  return h('a', {class: 'brand', href: '#/home'}, h('img', {class: 'pixel', src: botArt, alt: ''}),
    h('span', null, 'Starfall', h('span', {class: 'plus', text: '+'}), h('small', {text: t('portalName')})));
}
function sidebar(closeDrawer) {
  const [page, id] = route();
  const nav = h('nav', {class: 'nav', 'aria-label': t('mainMenu')});
  const item = (href, iconName, label, active, extra) => h('a', {class: 'nav-item' + (active ? ' active' : ''), href, 'aria-current': active ? 'page' : null, on: {click: closeDrawer}},
    icon(iconName), h('span', {text: label}), extra || null);
  const home = !page || page === 'home';
  if (view === 'teacher') {
    nav.append(item('#/home', 'home', t('navOverview'), home));
    nav.append(h('div', {class: 'nav-label', text: t('navClasses')}));
    for (const c of ownedClasses()) nav.append(item('#/class/' + c.id, 'users', c.name, page === 'class' && id === c.id, h('span', {class: 'nav-count', text: c.size})));
    nav.append(h('button', {type: 'button', class: 'nav-item nav-add', on: {click: () => { closeDrawer(); openCreateClass(); }}}, icon('plus'), h('span', {text: t('newClass')})));
  } else {
    nav.append(item('#/home', 'home', t('navMyChildren'), home));
    nav.append(h('div', {class: 'nav-label', text: t('navChildren')}));
    for (const l of myLearners()) nav.append(item('#/student/' + l.id, 'user', l.nickname, page === 'student' && id === l.id));
    nav.append(h('button', {type: 'button', class: 'nav-item nav-add', on: {click: () => { closeDrawer(); openAddChild(); }}}, icon('plus'), h('span', {text: t('addChild')})));
  }
  const shared = sharedLearners().filter(l => view === 'teacher' || !l.owner);
  if (shared.length) {
    nav.append(h('div', {class: 'nav-label', text: t('navShared')}));
    for (const l of shared) nav.append(item('#/student/' + l.id, 'user', l.nickname, page === 'student' && id === l.id));
  }
  const side = h('aside', {class: 'sidebar stars'}, brand());
  if (state.role === 'both') {
    const switcher = h('div', {class: 'view-switch', role: 'group', 'aria-label': t('viewAs')});
    for (const [value, label] of [['teacher', t('roleTeacher')], ['parent', t('roleParent')]])
      switcher.append(h('button', {type: 'button', 'aria-pressed': String(view === value), text: label, on: {click: () => { view = value; store.set('starfall.view', value); go('#/home'); }}}));
    side.append(switcher);
  }
  side.append(nav, h('div', {class: 'side-bottom'},
    item('#/settings', 'sliders', t('navSettings'), page === 'settings'),
    h('div', {class: 'side-tools'},
      h('button', {type: 'button', title: t('language'), on: {click: () => { setLang(lang === 'tr' ? 'en' : 'tr'); render(); }}}, icon('globe'), lang === 'tr' ? 'EN' : 'TR'),
      h('button', {type: 'button', title: t('theme'), on: {click: () => { setTheme(isDark() ? 'light' : 'dark'); render(); }}}, icon(isDark() ? 'sun' : 'moon'), isDark() ? t('themeLight') : t('themeDark')),
      h('button', {type: 'button', title: t('refresh'), 'aria-label': t('refresh'), on: {click: e => busy(e.currentTarget, () => refreshAll(t('refreshed')))}}, icon('refresh'))),
    h('div', {class: 'side-user'}, avatar(state.username || '?'), h('div', null, h('strong', {text: state.username}), h('small', {text: roleLabel(state.role)})),
      h('button', {type: 'button', title: t('signOut'), 'aria-label': t('signOut'), on: {click: e => busy(e.currentTarget, signOut)}}, icon('logout')))));
  return side;
}
const roleLabel = role => role === 'teacher' ? t('roleTeacher') : role === 'parent' ? t('roleParent') : role === 'both' ? t('roleBoth') : t('roleUnset');
function hero(title, subtitle, extra) {
  return h('section', {class: 'hero stars'}, h('div', null, h('h1', {text: title}), subtitle ? h('p', {text: subtitle}) : null, extra || null), h('img', {class: 'pixel', src: botArt, alt: ''}));
}
function pageHead({back, title, subtitle, lead, actions}) {
  return [back ? h('a', {class: 'back', href: back[0]}, icon('back'), back[1]) : null,
    h('div', {class: 'page-head'}, h('div', {class: 'title'}, lead || null, h('div', null, h('h1', {text: title}), subtitle ? h('p', {text: subtitle}) : null)),
      actions ? h('div', {class: 'row actions'}, actions) : null)];
}
function tabs(base, items, current) {
  return h('nav', {class: 'tabs', 'aria-label': t('sections')}, items.map(([id, label, iconName]) =>
    h('a', {href: base + '/' + id, 'aria-current': id === current ? 'page' : null}, icon(iconName), label)));
}

// ---------- Sign-in ----------
let authMode = 'login', googleAvailable = false, signupRole = 'teacher';
function renderAuth(mode = authMode) {
  authMode = mode;
  const signup = mode === 'signup', recover = mode === 'recover', reset = mode === 'reset';
  const login = h('input', {name: 'login', autocomplete: 'username', required: !reset, maxlength: signup ? 24 : 254,
    pattern: signup ? '[A-Za-z0-9_]{3,24}' : null, title: signup ? t('usernameRule') : null});
  const email = h('input', {name: 'email', type: 'email', autocomplete: 'email', required: signup});
  const password = h('input', {name: 'password', type: 'password', required: !recover, maxlength: 128, minlength: signup || reset ? 12 : 1,
    autocomplete: signup || reset ? 'new-password' : 'current-password'});
  const attest = h('input', {type: 'checkbox', required: signup});
  const roles = h('div', {class: 'choice-cards'});
  const drawRoles = () => roles.replaceChildren(...[['teacher', 'users', t('roleTeacher'), t('roleTeacherHint')], ['parent', 'user', t('roleParent'), t('roleParentHint')], ['both', 'layers', t('roleBoth'), t('roleBothHint')]]
    .map(([value, iconName, label, hint]) => h('button', {type: 'button', class: 'choice', 'aria-pressed': String(signupRole === value), on: {click: () => { signupRole = value; drawRoles(); }}}, icon(iconName), h('strong', {text: label}), h('small', {text: hint}))));
  drawRoles();
  const submit = h('button', {type: 'submit', class: 'btn primary', text: signup ? t('createAccount') : recover ? t('sendResetLink') : reset ? t('savePassword') : t('signIn')});
  // An invited parent may already have an account, so the banner offers the other way in right away.
  const switchMode = signup || mode === 'login' ? h('button', {type: 'button', class: 'linklike', text: signup ? t('haveAccountSignIn') : t('noAccountCreate'),
    on: {click: () => renderAuth(signup ? 'login' : 'signup')}}) : null;
  const invited = pendingClaim() && !reset ? h('div', {class: 'note gold'}, icon('mail'), h('span', null, signup ? t('inviteBannerSignup') : t('inviteBannerLogin'), switchMode ? ' ' : null, switchMode)) : null;
  const form = h('form', {class: 'form', novalidate: false},
    reset ? null : field(signup ? t('username') : t('usernameOrEmail'), login, signup ? t('usernameRule') : null),
    signup ? field(t('adultEmail'), email) : null,
    recover ? null : field(reset ? t('newPassword') : t('password'), password, signup || reset ? t('passwordRule') : null),
    signup ? h('div', {class: 'field'}, h('span', {text: t('iAmA')}), roles) : null,
    signup ? h('label', {class: 'check'}, attest, h('span', {text: t('attest')})) : null,
    submit);
  form.addEventListener('submit', e => { e.preventDefault(); busy(submit, () => authSubmit(mode, login.value.trim(), email.value.trim(), password)); });
  const links = h('div', {class: 'auth-links'},
    reset ? null : h('button', {type: 'button', class: 'btn ghost', text: mode === 'login' ? t('createAccountLink') : signup ? t('haveAccountSignIn') : t('backToSignIn'), on: {click: () => renderAuth(mode === 'login' ? 'signup' : 'login')}}),
    mode === 'login' ? h('button', {type: 'button', class: 'btn ghost', text: t('forgotPassword'), on: {click: () => renderAuth('recover')}}) : null);
  // Google both creates and signs in to an account, so it leads the signup page and follows the sign-in form.
  const googleButton = () => h('button', {type: 'button', class: 'btn secondary', on: {click: e => busy(e.currentTarget, googleSignIn)}}, icon('globe'), t('continueGoogle'));
  const googleFirst = signup && googleAvailable ? [googleButton(), h('div', {class: 'divider', text: t('orWithEmail')})] : null;
  const google = mode === 'login' && googleAvailable ? [h('div', {class: 'divider', text: t('or')}), googleButton()] : null;
  $('root').replaceChildren(h('div', {class: 'auth'}, h('div', {class: 'auth-shell'},
    h('section', {class: 'auth-art stars'}, h('div', {class: 'brand'}, h('img', {class: 'pixel', src: botArt, alt: ''}), h('span', null, 'Starfall', h('span', {class: 'plus', text: '+'}), h('small', {text: t('portalName')}))),
      h('h1', {text: t('authHeadline')}), h('p', {text: t('authLead')}),
      h('ul', null, [t('authPoint1'), t('authPoint2'), t('authPoint3')].map(text => h('li', null, icon('star'), text))),
      h('div', {class: 'orbit'}, h('img', {class: 'pixel', src: botArt, alt: ''}))),
    h('section', {class: 'auth-card'},
      h('div', {class: 'auth-tools'},
        h('button', {type: 'button', class: 'btn ghost sm', on: {click: () => { setLang(lang === 'tr' ? 'en' : 'tr'); renderAuth(); }}}, icon('globe'), lang === 'tr' ? 'English' : 'Türkçe'),
        h('button', {type: 'button', class: 'btn ghost sm icon', 'aria-label': t('theme'), on: {click: () => { setTheme(isDark() ? 'light' : 'dark'); renderAuth(); }}}, icon(isDark() ? 'sun' : 'moon'))),
      h('div', null, h('h2', {text: signup ? t('createYourAccount') : recover ? t('resetYourPassword') : reset ? t('chooseNewPassword') : t('welcomeBack')}),
        h('p', {text: signup ? t('signupLead') : recover ? t('recoverLead') : reset ? t('passwordRule') : t('loginLead')})),
      invited, googleFirst, form, google, links,
      h('a', {class: 'auth-privacy', href: 'privacy.html' + (lang === 'en' ? '#en' : ''), text: t('privacyPolicy')})))));
  (reset ? password : login).focus();
}
async function authSubmit(mode, login, email, passwordInput) {
  const password = passwordInput.value;
  passwordInput.value = '';
  const identity = login.includes('@') ? {email: login} : {username: login};
  if (mode === 'signup') {
    const result = await gateway({action: 'signup', username: login, email, password, parentAccepted: 'yes', portal: true, role: signupRole});
    renderAuth('login'); toast(result.message || t('checkEmail'));
  } else if (mode === 'recover') {
    const result = await gateway({action: 'recover', ...identity});
    renderAuth('login'); toast(result.message || t('resetSent'));
  } else if (mode === 'reset') {
    await request('/auth/v1/user', {password}, {method: 'PUT'});
    signedOut(); toast(t('passwordUpdated'));
  } else {
    const result = await gateway({action: 'login', ...identity, password});
    setSession(result.session);
    await enterPortal();
  }
}
async function enterPortal() {
  try {
    if (await loadState()) {
      if (!location.hash) history.replaceState(null, '', '#/home');
      if (!await claimPending()) render();
    }
  }
  catch (error) { signedOut(); throw error; }
}
// ---------- Parent invitation links ----------
// The email link is #/claim/CODE. The code waits in this browser until the parent signs in or
// creates an account (also across the confirmation email), then the child is linked once.
const CLAIM_LINK = /^#\/claim\/([A-Za-z0-9-]{10,12})$/;
function rememberClaimLink() {
  const m = CLAIM_LINK.exec(location.hash);
  if (!m) return false;
  store.set('starfall.claim', m[1].replace(/-/g, '').toUpperCase());
  history.replaceState(null, '', location.pathname + '#/home');
  return true;
}
const pendingClaim = () => store.get('starfall.claim') || '';
async function claimPending() {
  const code = pendingClaim();
  if (!code) return false;
  store.set('starfall.claim', '');
  try {
    const learner = await rpc('claim_learner', {code});
    invalidate(); await loadState();
    history.replaceState(null, '', '#/student/' + learner);
    render();
    toast(t('inviteClaimed', {name: findLearner(learner)?.nickname || ''}));
  } catch (error) {
    render();
    toast(/already manages/i.test(error.message) ? t('inviteAlreadyYours') : t('inviteClaimFailed'), true);
  }
  return true;
}
const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
async function googleSignIn() {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem('starfall.pkce', verifier);
  const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  location.href = api + '/auth/v1/authorize?' + new URLSearchParams({provider: 'google', redirect_to: location.origin + location.pathname, code_challenge: challenge, code_challenge_method: 's256'});
}
async function signOut() { try { await request('/auth/v1/logout', {}); } catch { /* Signed out locally either way. */ } finally { signedOut(); } }
function signedOut() {
  portalVersion++; renderVersion++;
  session = state = undefined; invalidate();
  try { sessionStorage.removeItem('starfall.refresh'); } catch { /* Nothing stored. */ }
  for (const dialog of document.querySelectorAll('dialog')) dialog.remove();
  history.replaceState(null, '', location.pathname);
  renderAuth('login');
}
function chooseRole(required = false) {
  if (document.querySelector('dialog.role-dialog')) return;
  let choice = state.role || 'teacher';
  const cards = h('div', {class: 'choice-cards'});
  const draw = () => cards.replaceChildren(...[['teacher', 'users', t('roleTeacher'), t('roleTeacherHint')], ['parent', 'user', t('roleParent'), t('roleParentHint')], ['both', 'layers', t('roleBoth'), t('roleBothHint')]]
    .map(([value, iconName, label, hint]) => h('button', {type: 'button', class: 'choice', 'aria-pressed': String(choice === value), on: {click: () => { choice = value; draw(); }}}, icon(iconName), h('strong', {text: label}), h('small', {text: hint}))));
  draw();
  const {dialog} = modal({title: t('roleQuestion'), subtitle: t('roleQuestionHint'), body: cards, dismissable: !required,
    actions: [{label: t('continue'), kind: 'primary', run: async () => { await rpc('set_portal_role', {choice}); state.role = choice; store.set('starfall.view', choice === 'parent' ? 'parent' : 'teacher'); chooseView(); render(); }}]});
  dialog.classList.add('role-dialog');
}

// ---------- Teacher home ----------
function pageTeacherHome() {
  const classes = ownedClasses();
  const head = hero(t('helloName', {name: state.username}), t('teacherHomeLead'));
  if (!classes.length) return [head, emptyState(t('noClassesTitle'), t('noClassesText'), h('button', {type: 'button', class: 'btn primary', on: {click: openCreateClass}}, icon('plus'), t('createFirstClass')))];
  return [head, h('div', {class: 'toolbar'}, h('h2', {text: t('allClasses')}), periodControl()), later(async () => {
    const data = await Promise.all(classes.map(c => getOverview(c.id).then(o => ({c, o}))));
    const students = data.flatMap(({c, o}) => o.students.map(s => ({...s, room: c})));
    const unique = new Map(students.map(s => [s.id, s]));
    const active = [...unique.values()].filter(s => s.last_seen && daysSince(s.last_seen) < 7).length;
    const first = students.reduce((n, s) => n + s.first, 0), correct = students.reduce((n, s) => n + s.first_correct, 0);
    const flagged = students.map(s => ({s, reasons: attentionReasons(s)})).filter(x => x.reasons.length);
    const feed = data.flatMap(({c, o}) => o.feed.map(f => ({...f, room: c, name: o.students.find(s => s.id === f.learner)?.nickname}))).sort((a, b) => new Date(b.seen) - new Date(a.seen)).slice(0, 8);
    return [
      h('div', {class: 'kpis'},
        kpi(t('kpiStudents'), num(unique.size), {tint: 'sky', iconName: 'users', sub: t('inClasses', {n: classes.length})}),
        kpi(t('kpiActiveWeek'), active + ' / ' + unique.size, {tint: 'sky', iconName: 'pulse', sub: t('playedLast7')}),
        kpi(t('kpiFirstTry'), fmtPct(pct(correct, first)), {tint: 'mint', iconName: 'target', toneName: tone(pct(correct, first)), sub: t('firstTrySub')}),
        kpi(t('kpiAttention'), num(new Set(flagged.map(x => x.s.id)).size), {tint: 'peach', iconName: 'alert', toneName: flagged.length ? 'warn' : 'good', sub: t('attentionSub')})),
      h('div', {class: 'section-title'}, h('h2', {text: t('yourClasses')})),
      h('div', {class: 'class-cards'}, data.map(({c, o}) => classCard(c, o)),
        h('button', {type: 'button', class: 'card class-card', style: 'place-content:center;justify-items:center;border-style:dashed;color:var(--muted)', on: {click: openCreateClass}}, icon('plus'), h('strong', {text: t('newClass')}))),
      h('div', {class: 'cols', style: 'margin-top:16px'},
        card(t('needsAttention'), t('needsAttentionLead'), attentionList(flagged.slice(0, 8), true), null, 'peach'),
        card(t('recentActivity'), null, feedList(feed, true), null, 'sky'))];
  })];
}
function classCard(c, o) {
  const first = o.students.reduce((n, s) => n + s.first, 0), correct = o.students.reduce((n, s) => n + s.first_correct, 0);
  const active = o.students.filter(s => s.last_seen && daysSince(s.last_seen) < 7).length;
  const flagged = o.students.filter(s => attentionReasons(s).length).length;
  return h('a', {class: 'card class-card', href: '#/class/' + c.id},
    h('div', {class: 'row between'}, h('h3', {text: c.name}), flagged ? badge(t('nNeedAttention', {n: flagged}), 'warn', 'alert') : badge(t('allGood'), 'good', 'check')),
    meter(pct(correct, first), t('kpiFirstTry')),
    h('div', {class: 'stats'}, h('div', null, h('b', {text: o.students.length}), h('small', {text: t('students')})),
      h('div', null, h('b', {text: active}), h('small', {text: t('activeWeekShort')})),
      h('div', null, h('b', {text: durationShort(o.students.reduce((n, s) => n + Number(s.seconds), 0))}), h('small', {text: t('playTime')}))));
}
function attentionList(items, showClass) {
  if (!items.length) return h('div', {class: 'empty small'}, icon('check'), t('nobodyNeedsAttention'));
  return h('div', {class: 'list'}, items.map(({s, reasons}) => h('div', {class: 'list-row'},
    avatar(s.nickname), h('div', {class: 'grow'}, h('strong', {text: s.nickname}), showClass && s.room ? h('small', {class: 'muted', text: ' · ' + s.room.name}) : null,
      h('div', {class: 'chips', style: 'margin-top:4px'}, reasons.map(r => badge(r.text, r.kind)))),
    h('a', {class: 'btn ghost sm', href: '#/student/' + s.id, text: t('viewReport')}))));
}
function feedList(items, showClass) {
  if (!items.length) return h('div', {class: 'empty small', text: t('noActivityYet')});
  return h('div', {class: 'feed'}, items.map(f => h('div', {class: 'feed-item'},
    h('span', {class: 'dot' + (f.kind === 'activity' ? ' aqua' : '')}, icon(f.kind === 'activity' ? 'book' : 'pulse')),
    h('div', null, h('p', {text: f.kind === 'activity'
      ? t('feedActivity', {name: f.name || '?', title: f.detail, score: f.value, total: f.total})
      : t('feedSession', {name: f.name || '?', mode: modeName(f.detail), time: duration(f.value)})}),
      h('small', {text: relTime(f.seen) + (showClass && f.room ? ' · ' + f.room.name : '')})))));
}
const modeName = mode => t({expedition: 'modeAdventure', endless: 'modeEndless', topic: 'modeTopic', activity: 'modeActivity'}[mode] || 'modeAdventure');

// ---------- Class pages ----------
function pageClass(id, tab) {
  const c = findClass(id);
  if (!c || !c.owner) return notFound();
  const actions = [periodControl(),
    sendButton({room: id})];
  const base = '#/class/' + id;
  return [...pageHead({title: c.name, subtitle: t('classSubtitle', {n: c.size}), actions}),
    tabs(base, [['overview', t('tabOverview'), 'chart'], ['students', t('tabStudents'), 'users'], ['work', t('tabWork'), 'book'], GROUPS_ENABLED ? ['groups', t('tabGroups'), 'layers'] : null, ['settings', t('tabClassSettings'), 'sliders']].filter(Boolean), tab),
    later(async () => {
      const o = await getOverview(id);
      if (tab === 'students') return classStudents(c, o);
      if (tab === 'work') return classWork(c, o);
      if (tab === 'groups' && GROUPS_ENABLED) return classGroups(c, o);
      if (tab === 'settings') return classSettings(c, o);
      return classOverview(c, o);
    })];
}
function classOverview(c, o) {
  if (!o.students.length) return inviteCard(c);
  const s = o.students, first = s.reduce((n, x) => n + x.first, 0), correct = s.reduce((n, x) => n + x.first_correct, 0);
  const flagged = s.map(x => ({s: x, reasons: attentionReasons(x)})).filter(x => x.reasons.length);
  const names = Object.fromEntries(s.map(x => [x.id, x.nickname]));
  return [
    h('div', {class: 'kpis'},
      kpi(t('kpiActiveWeek'), s.filter(x => x.last_seen && daysSince(x.last_seen) < 7).length + ' / ' + s.length, {tint: 'sky', iconName: 'pulse', sub: t('playedLast7')}),
      kpi(t('kpiFirstTry'), fmtPct(pct(correct, first)), {tint: 'mint', iconName: 'target', toneName: tone(pct(correct, first)), sub: t('firstTrySub')}),
      kpi(t('kpiAnswered'), num(s.reduce((n, x) => n + x.answers, 0)), {tint: 'mint', iconName: 'check', sub: periodText()}),
      kpi(t('kpiPlayTime'), duration(s.reduce((n, x) => n + Number(x.seconds), 0)), {tint: 'sky', iconName: 'clock', sub: t('totalForClass')}),
      kpi(t('kpiHelp'), num(s.reduce((n, x) => n + x.help, 0)), {tint: 'peach', iconName: 'help', sub: t('helpSub')})),
    h('div', {class: 'cols'},
      card(t('needsAttention'), t('needsAttentionLead'), attentionList(flagged.slice(0, 8)), null, 'peach'),
      card(t('nextStep'), t('nextStepLead'), classRecoView(c, o, names))),
    h('div', {class: 'cols', style: 'margin-top:16px'},
      card(t('byOperation'), t('byOperationLead'), operationsView(o.operations), null, 'mint'),
      card(t('recentActivity'), null, feedList(o.feed.slice(0, 8).map(f => ({...f, name: names[f.learner]}))), null, 'sky')),
    h('div', {style: 'margin-top:16px'}, card(t('topicMap'), t('topicMapLead'), heatmap(o)))];
}
function inviteCard(c) {
  return emptyState(t('noStudentsTitle'), t('noStudentsTextBoth'), h('div', {class: 'stack', style: 'width:min(460px,100%)'},
    h('button', {type: 'button', class: 'btn primary', on: {click: () => openCreateStudents(c.id)}}, icon('userPlus'), t('createAccounts')),
    h('p', {class: 'small', text: t('orShareCode')}), codeBox(c.id)));
}
function codeBox(code) {
  return h('div', {class: 'code-box'}, h('code', {text: code}), h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => copyText(code, t('codeCopied'))}}, icon('copy'), t('copy')));
}
function classRecoView(c, o, names) {
  const recos = classRecommendations(o);
  if (!recos.length) {
    const ready = readyToLevelUp(o.skills.reduce((acc, s) => { const k = s.topic + ':' + s.difficulty; const e = acc.find(x => x.key === k) || acc[acc.push({key: k, topic: s.topic, difficulty: s.difficulty, first: 0, first_correct: 0}) - 1]; e.first += s.first; e.first_correct += s.first_correct; return acc; }, []));
    if (ready) return h('div', {class: 'reco'}, h('h4', null, icon('sparkle'), t('classReady')), h('p', {text: t('classReadyText', {skill: topicName(ready.topic), from: levelName(ready.difficulty), to: levelName(ready.difficulty + 1)})}),
      h('div', {class: 'row'}, h('button', {type: 'button', class: 'btn primary sm', on: {click: () => openActivityModal({room: c.id, topic: ready.topic, difficulty: ready.difficulty + 1})}}, icon('book'), t('makeQuestionSet'))));
    return h('div', {class: 'empty small', text: o.skills.length ? t('noRecoGood') : t('noRecoYet')});
  }
  return recos.map(r => h('div', {class: 'reco'},
    h('h4', null, icon('sparkle'), skillName(r.topic, r.difficulty)),
    h('p', {text: t('recoClassText', {n: r.struggling.length, p: r.accuracy})}),
    h('div', {class: 'chips'}, r.struggling.map(id => badge(names[id] || '?'))),
    h('div', {class: 'row'},
      sendButton({room: c.id, members: r.struggling, topic: r.topic, difficulty: r.difficulty}, true),
      solvedButton({room: c.id, members: r.struggling, topic: r.topic, difficulty: r.difficulty}),
      GROUPS_ENABLED && h('button', {type: 'button', class: 'btn ghost sm', on: {click: () => openGroupModal({room: c.id, members: r.struggling, name: t('groupNameSuggestion', {skill: topicName(r.topic)})})}}, icon('layers'), t('saveAsGroup')))));
}
function operationsView(rows, plain = false) {
  const totals = {};
  for (const r of rows) { const e = totals[r.op] ||= {first: 0, correct: 0}; e.first += Number(r.first ?? r.questions); e.correct += Number(r.first_correct); }
  const list = ['+', '-', '*', '/'].filter(op => totals[op]?.first);
  if (!list.length) return h('div', {class: 'empty small', text: t('noAnswersYet')});
  return h('div', {class: 'op-list'}, list.map(op => {
    const value = pct(totals[op].correct, totals[op].first);
    return h('div', {class: 'op'}, h('span', {class: 'sym', text: OPS[op]}), h('div', null,
      h('div', {class: 'top'}, h('strong', {text: t('op' + {'+': 'Add', '-': 'Sub', '*': 'Mul', '/': 'Div'}[op])}), h('span', {text: t('correctOf', {c: totals[op].correct, n: totals[op].first})})),
      meter(value)));
  }));
}
function heatmap(o) {
  const topics = [...new Set(o.skills.filter(s => s.first > 0).map(s => s.topic))].sort((a, b) => a - b);
  if (!topics.length) return h('div', {class: 'empty small', text: t('noAnswersYet')});
  const cellData = new Map();
  for (const s of o.skills) { const k = s.learner + ':' + s.topic; const e = cellData.get(k) || {first: 0, correct: 0}; e.first += s.first; e.correct += s.first_correct; cellData.set(k, e); }
  const grid = h('div', {class: 'heat', style: `grid-template-columns:minmax(110px,170px) repeat(${topics.length},minmax(58px,1fr))`});
  grid.append(h('span'), ...topics.map(topic => h('span', {class: 'h-col', text: topicName(topic), title: topicName(topic)})));
  for (const s of o.students) {
    grid.append(h('a', {class: 'h-name', href: '#/student/' + s.id, text: s.nickname}));
    for (const topic of topics) {
      const e = cellData.get(s.id + ':' + topic), value = e?.first ? pct(e.correct, e.first) : null;
      grid.append(h('span', {class: 'cell ' + tone(value), title: s.nickname + ' · ' + topicName(topic) + (e?.first ? ': ' + e.correct + '/' + e.first : ''), text: value == null ? '' : value}));
    }
  }
  return [grid, h('div', {class: 'legend'}, [['bad', '< 50%'], ['warn', '50–69%'], ['ok', '70–84%'], ['good', '85%+'], ['none', t('noData')]].map(([k, label]) => h('span', null, h('i', {class: 'cell ' + k, style: 'height:12px;min-width:12px;width:12px'}), label)))];
}
function classStudents(c, o) {
  if (!o.students.length) return inviteCard(c);
  let sortKey = store.get('starfall.sort') || 'nickname', sortDir = sortKey === 'nickname' ? 1 : -1, query = '';
  const selected = new Set();
  const columns = [['nickname', t('colStudent')], ['last_seen', t('colLastPlayed')], ['accuracy', t('colFirstTry')], ['answers', t('colAnswered'), 'num'],
    ['independent', t('colIndependent'), 'num'], ['seconds', t('colTime'), 'num'], ['help', t('colHelp'), 'num'], ['trend', t('colTrend')], ['status', t('colStatus')]];
  const value = (s, k) => k === 'accuracy' ? (pct(s.first_correct, s.first) ?? -1) : k === 'trend' ? (trend(s) ?? -999) : k === 'last_seen' ? (s.last_seen ? new Date(s.last_seen).getTime() : 0)
    : k === 'status' ? attentionReasons(s).length : k === 'nickname' ? s.nickname.toLocaleLowerCase(locale()) : Number(s[k]);
  const tableBox = h('div', {class: 'table-wrap'}), bar = h('div', {class: 'selection-bar', hidden: true});
  const search = h('input', {type: 'search', placeholder: t('searchStudents'), 'aria-label': t('searchStudents'), style: 'max-width:280px'});
  search.addEventListener('input', () => { query = search.value.trim().toLocaleLowerCase(locale()); draw(); });
  const drawBar = () => {
    bar.hidden = !selected.size;
    const ids = [...selected];
    bar.replaceChildren(h('strong', {text: t('nSelected', {n: selected.size})}),
      sendButton({room: c.id, members: ids}, true),
      GROUPS_ENABLED && h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openGroupModal({room: c.id, members: ids})}}, icon('layers'), t('makeGroup')),
      h('button', {type: 'button', class: 'btn ghost sm', style: 'color:#fff', on: {click: () => { selected.clear(); draw(); }}}, t('clear')));
  };
  const draw = () => {
    const rows = o.students.filter(s => !query || s.nickname.toLocaleLowerCase(locale()).includes(query))
      .sort((a, b) => { const x = value(a, sortKey), y = value(b, sortKey); return (x > y ? 1 : x < y ? -1 : 0) * sortDir; });
    const all = h('input', {type: 'checkbox', 'aria-label': t('selectAll')});
    all.checked = rows.length > 0 && rows.every(s => selected.has(s.id));
    all.addEventListener('change', () => { for (const s of rows) all.checked ? selected.add(s.id) : selected.delete(s.id); draw(); });
    const head = h('tr', null, h('th', null, all), columns.map(([k, label, cls]) => h('th', {class: cls || null, 'aria-sort': sortKey === k ? (sortDir > 0 ? 'ascending' : 'descending') : null},
      h('button', {type: 'button', on: {click: () => { sortDir = sortKey === k ? -sortDir : (k === 'nickname' ? 1 : -1); sortKey = k; store.set('starfall.sort', k); draw(); }}}, label, sortKey === k ? (sortDir > 0 ? ' ↑' : ' ↓') : ''))));
    const body = h('tbody', null, rows.map(s => {
      const box = h('input', {type: 'checkbox', 'aria-label': t('selectStudent', {name: s.nickname})});
      box.checked = selected.has(s.id);
      box.addEventListener('click', e => e.stopPropagation());
      box.addEventListener('change', () => { box.checked ? selected.add(s.id) : selected.delete(s.id); drawBar(); all.checked = rows.every(x => selected.has(x.id)); });
      const reasons = attentionReasons(s);
      return h('tr', {class: 'clickable', on: {click: () => go('#/student/' + s.id)}},
        h('td', null, box),
        h('td', null, h('div', {class: 'who'}, avatar(s.nickname), h('div', null, h('strong', {text: s.nickname}),
          accountBadge(findLearner(s.id))))),
        h('td', {text: relTime(s.last_seen)}),
        h('td', {style: 'min-width:130px'}, meter(pct(s.first_correct, s.first))),
        h('td', {class: 'num', text: num(s.answers)}), h('td', {class: 'num', text: num(s.independent)}),
        h('td', {class: 'num', text: duration(s.seconds)}), h('td', {class: 'num', text: num(s.help)}),
        h('td', null, trendBadge(s)),
        h('td', {class: 'status-cell'}, reasons.length ? h('div', {class: 'chips'}, reasons.slice(0, 2).map(r => badge(r.text, r.kind))) : badge(t('onTrack'), 'good', 'check')));
    }));
    tableBox.replaceChildren(h('table', null, h('caption', {class: 'sr-only', text: t('tabStudents')}), h('thead', null, head), body));
    drawBar();
  };
  draw();
  const managed = membersOf(c.id).map(findLearner).filter(isManaged);
  return [h('div', {class: 'toolbar'}, search, h('div', {class: 'row'},
      managed.length ? h('button', {type: 'button', class: 'btn secondary', on: {click: () => openInviteParents(c.id)}}, icon('mail'), t('emailParents')) : null,
      managed.length ? h('button', {type: 'button', class: 'btn secondary', on: {click: () => showLoginCards(managed.map(l => ({nickname: l.nickname, username: l.login, claim_code: l.claim_code})), c.name, {passwords: false})}}, icon('print'), t('parentSlips')) : null,
      h('button', {type: 'button', class: 'btn primary', on: {click: () => openCreateStudents(c.id)}}, icon('userPlus'), t('createAccounts')))),
    h('p', {class: 'small', style: 'margin:-6px 0 12px', text: t('studentsTableHint')}), tableBox, bar];
}
// Teacher-managed accounts: no game sign-in yet, or still waiting for a parent.
function accountBadge(l) {
  if (!isManaged(l)) return null;
  return [l.login ? badge(t('schoolAccount'), '', 'key') : badge(t('noLoginYet'), 'warn', 'key'),
    l.invite?.status === 'sent' ? badge(t('parentInvited'), 'info', 'mail') : null];
}

function classWork(c, o) {
  const names = Object.fromEntries(o.students.map(s => [s.id, s.nickname]));
  const targetText = learners => learners?.length ? t('nStudents', {n: learners.length}) : t('wholeClass');
  const live = o.activities.filter(a => !a.archived), archived = o.activities.filter(a => a.archived);
  const activityCard = a => {
    const targets = a.learners?.length ? a.learners : o.students.map(s => s.id);
    const done = a.results.filter(r => r.answered >= a.total && targets.includes(r.learner));
    const avg = done.length ? Math.round(done.reduce((n, r) => n + r.correct, 0) / done.length * 10) / 10 : null;
    const results = h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: t('colStudent')}), h('th', {text: t('colBestScore')}), h('th', {class: 'num', text: t('colTries')}), h('th', {text: t('colLastPlayed')}), h('th', {text: ''}))),
      h('tbody', null, targets.map(id => { const r = a.results.find(x => x.learner === id); return h('tr', null, h('td', {text: names[id] || '?'}),
        h('td', null, r ? badge(r.correct + ' / ' + a.total, tone(pct(r.correct, a.total))) : h('span', {class: 'faint', text: t('notStarted')})),
        h('td', {class: 'num', text: r ? r.runs : '—'}), h('td', {text: r ? relTime(r.last_seen) : '—'}),
        h('td', {class: 'num'}, r ? h('button', {type: 'button', class: 'btn ghost sm', on: {click: () => openActivityAnswers(a, names, id)}}, t('seeAnswers')) : null)); })));
    return h('section', {class: 'card tint-aqua'}, h('div', {class: 'card-head'}, h('div', null, h('h3', {text: a.title}),
      h('p', {text: t('activityMeta', {n: a.total, who: targetText(a.learners), date: dateText(a.created_at)})})),
      a.archived ? badge(t('archived')) : h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
        if (!await confirmDialog(t('archiveConfirm'), {confirmLabel: t('archive')})) return;
        await rpc('archive_activity', {activity: a.id}); await refreshAll(t('activityArchived'));
      })}}, t('archive'))),
      h('div', {class: 'row', style: 'gap:18px'}, h('div', {class: 'grow'}, h('div', {class: 'meter'}, h('div', {class: 'bar good'}, h('i', {style: `width:${pct(done.length, targets.length) || 0}%`})), h('b', {text: done.length + '/' + targets.length}))),
        h('small', {class: 'muted', text: avg == null ? t('noFinishersYet') : t('avgScore', {score: avg, total: a.total})})),
      a.results.length ? h('div', {class: 'row', style: 'margin-top:10px'}, h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openActivityAnswers(a, names)}}, icon('search'), t('seeAllAnswers'))) : null,
      h('details', {class: 'fold'}, h('summary', {text: t('resultsAndQuestions')}), results,
        h('div', {class: 'chips', style: 'margin-top:10px'}, a.questions.map((q, i) => badge((i + 1) + '. ' + q.left + ' ' + OPS[q.op] + ' ' + q.right)))));
  };
  const assignmentsCard = card(t('topicAssignments'), t('topicAssignmentsLead'), o.assignments.length ? h('div', {class: 'list'}, o.assignments.map(a => {
    const targets = a.learners?.length ? a.learners : o.students.map(s => s.id);
    const finished = targets.filter(id => (a.progress.find(p => p.learner === id)?.done || 0) >= a.target).length;
    const overdue = a.due_on < isoDay(new Date());
    return h('div', {class: 'list-row', style: 'align-items:flex-start'}, h('div', {class: 'grow'},
      h('strong', {text: skillName(a.topic, a.difficulty)}), h('div', {class: 'small muted', text: t('assignmentMeta', {n: a.target, who: targetText(a.learners), date: dateText(a.due_on)})}),
      h('div', {class: 'meter', style: 'margin-top:6px;max-width:320px'}, h('div', {class: 'bar good'}, h('i', {style: `width:${pct(finished, targets.length) || 0}%`})), h('b', {text: finished + '/' + targets.length})),
      h('details', {class: 'fold'}, h('summary', {text: t('perStudent')}), h('div', {class: 'list'}, targets.map(id => { const p = a.progress.find(x => x.learner === id); return h('div', {class: 'list-row'},
        h('span', {class: 'grow', text: names[id] || '?'}), h('span', {class: 'small muted', text: (p?.done || 0) + ' / ' + a.target}), p?.done ? badge(fmtPct(pct(p.correct, p.done)), tone(pct(p.correct, p.done))) : null,
        p?.mistakes ? badge(t('nMistakes', {n: p.mistakes}), 'bad') : null); })),
        a.progress.some(p => p.mistakes) ? h('button', {type: 'button', class: 'btn secondary sm', style: 'margin-top:8px', on: {click: () => openAssignmentMistakes(a, names)}}, icon('search'), t('seeWrongAnswers')) : null)),
      // An assignment ends when everyone reaches the number of questions, or when the due date passes.
      h('div', {class: 'stack', style: 'gap:6px;justify-items:end'}, finished === targets.length ? badge(t('done'), 'good', 'check') : overdue ? badge(t('dueDone'), '') : badge(t('dueOn', {date: dateText(a.due_on)}), 'info'),
        h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
          if (!await confirmDialog(t('removeAssignmentConfirm'), {confirmLabel: t('remove')})) return;
          await rpc('remove_assignment', {assignment: a.id}); await refreshAll(t('assignmentRemoved'));
        })}}, t('remove'))));
  })) : h('div', {class: 'empty small', text: t('noAssignmentsYet')}), h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openAssignModal({room: c.id})}}, icon('plus'), t('assignTopic')), 'aqua');
  return [
    h('div', {class: 'row', style: 'margin-bottom:16px'},
      sendButton({room: c.id})),
    h('div', {class: 'section-title'}, h('h2', {text: t('questionSets')}), h('span', {class: 'small muted', text: t('questionSetsLead')})),
    live.length ? h('div', {class: 'grid2'}, live.map(activityCard)) : h('div', {class: 'empty small', text: t('noActivitiesYet')}),
    archived.length ? h('details', {class: 'fold', style: 'margin-top:14px'}, h('summary', {text: t('archivedSets', {n: archived.length})}), h('div', {class: 'grid2', style: 'margin-top:12px'}, archived.map(activityCard))) : null,
    h('div', {style: 'margin-top:16px'}, assignmentsCard)];
}
function classSettings(c, o) {
  const board = h('div');
  const topic = topicSelect(0), level = levelSelect(0);
  const show = h('button', {type: 'button', class: 'btn secondary', text: t('viewScores')});
  show.addEventListener('click', () => busy(show, async () => {
    const result = await rpc('class_board', {room: c.id, topic: Number(topic.value), difficulty: Number(level.value)});
    board.replaceChildren(result.rows.length ? h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: '#'}), h('th', {text: t('colStudent')}), h('th', {class: 'num', text: t('points')}))),
      h('tbody', null, result.rows.map((r, i) => h('tr', null, h('td', {text: i + 1}), h('td', {text: r.nickname}), h('td', {class: 'num', text: r.points}))))) : h('div', {class: 'empty small', text: t('noScoresYet')}));
  }));
  return h('div', {class: 'cols'},
    h('div', {class: 'stack'},
      card(t('classCode'), t('classCodeLead'), codeBox(c.id)),
      card(t('roster'), t('rosterLead'), o.students.length ? h('div', {class: 'list'}, o.students.map(s => h('div', {class: 'list-row'}, avatar(s.nickname), h('div', {class: 'grow'}, h('strong', {text: s.nickname}), h('div', {class: 'small muted', text: t('joined', {date: dateText(s.joined_at)})})),
        accountBadge(findLearner(s.id)),
        isManaged(findLearner(s.id)) ? h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, () => deleteManaged(findLearner(s.id), c))}}, t('deleteAccount'))
          : h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, async () => {
          if (!await confirmDialog(t('removeStudentConfirm', {name: s.nickname, room: c.name}), {confirmLabel: t('remove')})) return;
          await rpc('remove_class_member', {room: c.id, learner: s.id}); await refreshAll(t('membershipRemoved'));
        })}}, t('remove'))))) : h('div', {class: 'empty small', text: t('noStudentsText')}))),
    card(t('classBoard'), t('classBoardLead'), h('div', {class: 'stack'}, h('div', {class: 'grid2'}, field(t('topic'), topic), field(t('difficulty'), level)), h('div', null, show), board), null, 'sky'));
}

// ---------- Student page ----------
function pageStudent(id, tab) {
  const l = findLearner(id);
  if (!l) return notFound();
  const room = teacherClassOf(id);
  const classes = classesOf(id);
  const back = view === 'teacher' && room ? ['#/class/' + room.id + '/students', room.name] : ['#/home', view === 'teacher' ? t('navOverview') : t('navMyChildren')];
  const actions = [periodControl(),
    canAssign(l, room) || room ? sendButton({room: room?.id, members: [id], learner: id, modes: [canAssign(l, room) ? 'topic' : null, room ? 'set' : null].filter(Boolean)}) : null];
  const items = [['progress', t('tabProgress'), 'chart'], ['mistakes', t('tabMistakes'), 'x']], managed = isManaged(l);
  if (managed) items.push(['account', t('tabAccount'), 'key']);
  else if (l.owner) items.push(['access', t('tabAccess'), 'key'], ['classes', t('tabChildClasses'), 'users']);
  return [...pageHead({back, title: l.nickname, lead: avatar(l.nickname, 'lg'),
    subtitle: [classes.map(c => c.name).join(', ') || (l.owner ? t('noClassYet') : '')].filter(Boolean).join(' · '), actions}),
    items.length > 1 ? tabs('#/student/' + id, items, tab) : null,
    tab === 'account' && managed ? managedAccount(l) : tab === 'access' && l.owner && !managed ? childAccess(l) : tab === 'classes' && l.owner && !managed ? childClasses(l)
      : tab === 'mistakes' ? studentMistakes(l, room) : later(() => getReport(id).then(r => studentProgress(l, r, room)))];
}

// ---------- Wrong answers ----------
// Where a wrong answer happened. A question set beats an assignment, which beats topic practice and the adventure.
function mistakeContext(m) {
  if (m.kind === 'activity_answer') return {key: 'activity', label: t('ctxActivity'), detail: m.activity_title ? m.activity_title + (m.room ? ' · ' + m.room : '') : t('ctxOtherClass')};
  if (m.assignment) return {key: 'assignment', label: t('ctxAssignment'), detail: skillName(m.topic, m.difficulty) + ' · ' + t('dueOn', {date: dateText(m.assignment_due)})};
  if (m.mode === 'topic') return {key: 'topic', label: t('ctxTopic'), detail: skillName(m.topic, m.difficulty)};
  return {key: 'adventure', label: t('ctxAdventure'), detail: skillName(m.topic, m.difficulty)};
}
const CONTEXT_TONES = {activity: 'aqua', assignment: 'aqua', topic: '', adventure: ''};
// The submitted and the expected answer side by side: the evidence a teacher or parent can check.
function answerPair(fact, value) {
  const parsed = parseFact(fact);
  return [h('td', null, h('code', {text: parsed.text})),
    h('td', {class: 'num'}, value == null ? h('span', {class: 'faint', text: '—'}) : withCause(h('span', {class: 'ans bad', text: String(value)}), mistakeCause(fact, value))),
    h('td', {class: 'num'}, parsed.answer == null ? h('span', {class: 'faint', text: '—'}) : h('span', {class: 'ans good', text: String(parsed.answer)}))];
}
// On phones these tables become cards; each cell carries its column name.
function stackOnPhone(table) {
  table.classList.add('stack-sm');
  const labels = [...table.querySelectorAll('thead th')].map(th => th.textContent);
  const label = () => { for (const tr of table.querySelectorAll('tbody tr')) [...tr.children].forEach((td, i) => { if (labels[i]) td.dataset.label = labels[i]; }); };
  label(); new MutationObserver(label).observe(table.querySelector('tbody'), {childList: true});
  return table;
}
function mistakeNotes(m) {
  return [m.first_try === false ? badge(t('noteRetry')) : null, m.hint ? badge(t('noteHint'), '', 'help') : null, m.model ? badge(t('noteExample'), '', 'book') : null].filter(Boolean);
}
function studentMistakes(l, room) {
  let all = store.get('starfall.mistakesScope') === 'all', filter = 'all', dayLimit = 7;
  const holder = h('div');
  const scope = segmented([['period', periodText()], ['all', t('allHistory')]], all ? 'all' : 'period', value => {
    all = value === 'all'; store.set('starfall.mistakesScope', value); filter = 'all'; dayLimit = 7; load();
  }, t('show'));
  const load = () => holder.replaceChildren(later(() => getMistakes(l.id, all).then(show)));
  function show(log) {
    if (!log.total) return emptyState(t('noMistakesTitle'), all ? t('noMistakesEver') : t('noMistakesPeriod'));
    const items = log.items.map(m => ({...m, context: mistakeContext(m)}));
    const counts = {};
    for (const m of items) counts[m.context.key] = (counts[m.context.key] || 0) + 1;
    const keys = ['activity', 'assignment', 'topic', 'adventure'].filter(k => counts[k]);
    // A tree: each day opens to where the mistakes happened (a question set, an assignment,
    // topic practice or the adventure), and each of those opens to its questions. Newest day first.
    const tree = h('div', {class: 'mtree'}), more = h('div', {class: 'row', style: 'justify-content:center'});
    const today = isoDay(new Date()), yesterday = isoDay(dayDate(today, -1));
    const dayLabel = day => (day === today ? t('today') + ' · ' : day === yesterday ? t('yesterday') + ' · ' : '')
      + dayDate(day).toLocaleDateString(locale(), {weekday: 'long', day: 'numeric', month: 'long', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric'});
    const timeText = value => new Date(value).toLocaleTimeString(locale(), {hour: '2-digit', minute: '2-digit'});
    const groupKey = m => m.context.key + ':' + (m.activity || m.assignment || '');
    const branch = (summary, body, open, extra = {}) => { const d = h('details', extra, h('summary', null, h('span', {class: 'chev'}, icon('right')), summary), body); d.open = open; return d; };
    const questionTable = list => h('div', {class: 'table-scroll'}, stackOnPhone(h('table', {class: 'table-plain answers mistakes'},
      h('thead', null, h('tr', null, h('th', {text: t('timeCol')}), h('th', {text: t('question')}), h('th', {class: 'num', text: t('givenAnswer')}), h('th', {class: 'num', text: t('rightAnswer')}),
        h('th', {text: t('topic')}), h('th', {text: t('notes')}))),
      h('tbody', null, list.map(m => h('tr', null, h('td', {class: 'nowrap', text: timeText(m.seen)}), ...answerPair(m.fact, m.value),
        h('td', {class: 'small', text: m.kind === 'activity_answer' ? topicName(m.topic) : skillName(m.topic, m.difficulty)}),
        h('td', null, h('div', {class: 'chips'}, mistakeNotes(m)))))))));
    const fill = () => {
      const chosen = items.filter(m => filter === 'all' || m.context.key === filter);
      const days = new Map();
      for (const m of chosen) { const day = isoDay(new Date(m.seen)); if (!days.has(day)) days.set(day, []); days.get(day).push(m); }
      const list = [...days].slice(0, dayLimit);
      tree.replaceChildren(...list.map(([day, dayItems], index) => {
        const groups = new Map();
        for (const m of dayItems) { const k = groupKey(m); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
        const kinds = [...new Set(dayItems.map(m => m.context.key))];
        return branch([h('strong', {class: 'grow', text: dayLabel(day)}), h('span', {class: 'chips'}, kinds.map(k => badge(t('ctxPlural_' + k), CONTEXT_TONES[k]))), withCauses(badge(t('nMistakes', {n: dayItems.length}), 'bad'), dayItems)],
          // With one group the day already shows its count, so the group does not repeat it.
          h('div', {class: 'mday-body'}, [...groups.values()].map((group, _, all) => {
            const c = group[0].context, first = timeText(group.at(-1).seen), last = timeText(group[0].seen);
            return branch([badge(c.label, CONTEXT_TONES[c.key]), h('span', {class: 'grow'}, h('strong', {text: c.key === 'activity' || c.key === 'assignment' ? c.detail : ''}),
                h('span', {class: 'small muted', text: (c.key === 'activity' || c.key === 'assignment' ? ' · ' : '') + (first === last ? first : first + '–' + last)})),
              all.length > 1 ? withCauses(badge(t('nMistakes', {n: group.length}), 'bad'), group) : null], questionTable(group), true, {class: 'mctx', 'data-ctx': c.key});
          })), index === 0, {class: 'mday'});
      }));
      const left = days.size - list.length;
      more.replaceChildren(left > 0 ? h('button', {type: 'button', class: 'btn secondary sm', text: t('moreDays', {n: left}), on: {click: () => { dayLimit += 14; fill(); }}}) : '');
    };
    fill();
    const setAll = open => { for (const d of tree.querySelectorAll('details')) d.open = open; };
    const filters = segmented([['all', t('allContexts') + ' (' + items.length + ')'], ...keys.map(k => [k, t('ctxPlural_' + k) + ' (' + counts[k] + ')'])], filter, value => { filter = value; dayLimit = 7; fill(); }, t('filterBy'));
    const facts = [...new Set(items.map(m => m.fact).filter(Boolean))];
    return [h('div', {class: 'kpis four'},
        kpi(t('kpiMistakes'), num(log.total), {tint: 'peach', iconName: 'x', sub: all ? t('allHistory') : periodText()}),
        kpi(t('distinctQuestions'), num(new Set(items.map(m => m.fact)).size), {tint: 'peach', iconName: 'layers'}),
        kpi(t('firstTryMistakes'), num(items.filter(m => m.first_try).length), {tint: 'peach', iconName: 'target', sub: t('firstTryMistakesSub')}),
        kpi(t('mostRecent'), relTime(items[0].seen), {tint: 'sky', iconName: 'clock'})),
      card(t('mistakeLog'), t('mistakeLogLead'), h('div', {class: 'stack'},
        h('div', {class: 'row', style: 'justify-content:space-between'}, filters,
          h('div', {class: 'row'},
            h('button', {type: 'button', class: 'btn ghost sm', text: t('expandAll'), on: {click: () => setAll(true)}}),
            h('button', {type: 'button', class: 'btn ghost sm', text: t('collapseAll'), on: {click: () => setAll(false)}}),
            room ? h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openActivityModal({room: room.id, members: [l.id], topic: items[0].topic ?? 0, difficulty: items[0].difficulty ?? 0, facts})}}, icon('book'), t('makeFromMistakes')) : null)),
        tree, more,
        log.total > log.shown ? h('p', {class: 'small muted', text: t('showingLatest', {n: log.shown, total: log.total})}) : null))];
  }
  load();
  return [h('div', {class: 'toolbar'}, h('h2', {text: t('tabMistakes')}), scope), holder];
}

// Every answer in a question set: each run per student, or each question with who missed it and what they typed.
function openActivityAnswers(a, names, only) {
  const targets = only ? [only] : (a.learners?.length ? a.learners : Object.keys(names));
  let mode = only ? 'students' : 'questions';
  const holder = h('div', {class: 'stack'}, h('div', {class: 'skeleton', 'aria-busy': 'true'}, h('i'), h('i')));
  const question = i => { const q = a.questions[i]; return q ? {text: q.left + ' ' + OPS[q.op] + ' ' + q.right + ' = ?', answer: questionAnswer(q)} : {text: '?', answer: null}; };
  let runs = [];
  const byStudent = () => targets.map(id => {
    const mine = runs.filter(r => r.learner === id);
    if (!mine.length) return h('div', {class: 'sheet'}, h('div', {class: 'sheet-head'}, avatar(names[id] || '?'), h('strong', {text: names[id] || '?'}), h('span', {class: 'faint', text: t('notStarted')})));
    return h('div', {class: 'sheet'}, h('div', {class: 'sheet-head'}, avatar(names[id] || '?'), h('strong', {text: names[id] || '?'}),
      h('span', {class: 'small muted', text: t('nTries', {n: mine.length})})),
      mine.map((r, n) => {
        const right = r.answers.filter(x => x.correct).length;
        return h('div', {class: 'run'}, h('div', {class: 'run-head'}, h('b', {text: t('tryN', {n: n + 1})}), h('span', {class: 'small muted', text: dateTimeText(r.finished)}),
          badge(right + ' / ' + a.total, tone(pct(right, a.total))), r.answers.length < a.total ? h('small', {class: 'muted', text: t('unfinished')}) : null),
          h('table', {class: 'table-plain answers'}, h('thead', null, h('tr', null, h('th', {text: '#'}), h('th', {text: t('question')}), h('th', {class: 'num', text: t('givenAnswer')}), h('th', {class: 'num', text: t('rightAnswer')}), h('th', {text: ''}))),
            h('tbody', null, a.questions.map((_, i) => {
              const x = r.answers.find(y => y.stage === i), q = question(i);
              return h('tr', {class: x && !x.correct ? 'wrong' : ''}, h('td', {text: i + 1}), h('td', null, h('code', {text: q.text})),
                h('td', {class: 'num'}, x ? (x.correct ? h('span', {class: 'ans good', text: String(x.value ?? '—')}) : withCause(h('span', {class: 'ans bad', text: String(x.value ?? '—')}), mistakeCause(questionFact(a.questions[i]), x.value)))
                  : h('span', {class: 'faint', text: t('notAnswered')})),
                h('td', {class: 'num', text: q.answer ?? '—'}), h('td', null, x ? (x.correct ? icon('check') : icon('x')) : null));
            }))));
      }));
  });
  const byQuestion = () => a.questions.map((_, i) => {
    const q = question(i), wrong = [], tried = new Set();
    for (const r of runs) for (const x of r.answers) if (x.stage === i && targets.includes(r.learner)) { tried.add(r.learner); if (!x.correct) wrong.push({learner: r.learner, value: x.value}); }
    const missed = new Set(wrong.map(w => w.learner));
    return h('div', {class: 'sheet'}, h('div', {class: 'sheet-head'}, h('b', {text: (i + 1) + '.'}), h('code', {text: q.text}), h('span', {class: 'small muted', text: t('answerIs', {n: q.answer})}),
      tried.size ? badge(t('missedBy', {n: missed.size, total: tried.size}), missed.size ? 'bad' : 'good') : h('span', {class: 'faint', text: t('notStarted')})),
      wrong.length ? h('div', {class: 'chips'}, wrong.map(w => withCause(h('span', {class: 'badge bad'}, (names[w.learner] || '?') + ': ', h('b', {text: String(w.value ?? '—')})), mistakeCause(questionFact(a.questions[i]), w.value)))) : null);
  });
  const draw = () => holder.replaceChildren(...(mode === 'students' ? byStudent() : byQuestion()));
  modal({title: a.title, subtitle: only ? names[only] : t('answerSheetLead'), wide: true, body: h('div', {class: 'stack'},
    only ? null : segmented([['questions', t('byQuestion')], ['students', t('byStudent')]], mode, value => { mode = value; draw(); }, t('show')), holder)});
  getActivityAnswers(a.id).then(data => { runs = data; draw(); }).catch(error => holder.replaceChildren(h('div', {class: 'empty small', text: error.message})));
}
const questionFact = q => q ? q.left + q.op + q.right : '';
const questionAnswer = q => ({'+': q.left + q.right, '-': q.left - q.right, '*': q.left * q.right, '/': q.right ? q.left / q.right : null}[q.op]);

// Wrong answers on a topic assignment while it was open, grouped by student.
function openAssignmentMistakes(a, names) {
  const holder = h('div', {class: 'stack'}, h('div', {class: 'skeleton', 'aria-busy': 'true'}, h('i'), h('i')));
  modal({title: skillName(a.topic, a.difficulty), subtitle: t('assignmentMistakesLead', {date: dateText(a.due_on)}), wide: true, body: holder});
  getAssignmentMistakes(a.id).then(rows => {
    if (!rows.length) { holder.replaceChildren(h('div', {class: 'empty small', text: t('noAssignmentMistakes')})); return; }
    const groups = new Map();
    for (const m of rows) groups.set(m.learner, [...(groups.get(m.learner) || []), m]);
    holder.replaceChildren(...[...groups].sort((x, y) => y[1].length - x[1].length).map(([id, list]) => h('div', {class: 'sheet'},
      h('div', {class: 'sheet-head'}, avatar(names[id] || '?'), h('strong', {text: names[id] || '?'}), withCauses(badge(t('nMistakes', {n: list.length}), 'bad'), list),
        h('a', {class: 'small', href: '#/student/' + id + '/mistakes', text: t('allMistakesLink')})),
      h('div', {class: 'table-scroll'}, stackOnPhone(h('table', {class: 'table-plain answers'}, h('thead', null, h('tr', null, h('th', {text: t('when')}), h('th', {text: t('question')}), h('th', {class: 'num', text: t('givenAnswer')}), h('th', {class: 'num', text: t('rightAnswer')}), h('th', {text: t('notes')}))),
        h('tbody', null, list.map(m => h('tr', null, h('td', {class: 'nowrap', text: dateTimeText(m.seen)}), ...answerPair(m.fact, m.value),
          h('td', null, h('div', {class: 'chips'}, mistakeNotes(m))))))))))));
  }).catch(error => holder.replaceChildren(h('div', {class: 'empty small', text: error.message})));
}
function studentProgress(l, r, room) {
  const hasPlay = r.answers || r.session_count || r.help || r.examples;
  const top = [];
  const queue = queueCard(l);
  if (!hasPlay) top.push(emptyState(t('noPlayTitle'), t('noPlayText')));
  else top.push(h('div', {class: 'kpis four'},
    kpi(t('kpiCorrect'), r.correct + ' / ' + r.answers, {tint: 'mint', iconName: 'check', toneName: tone(pct(r.correct, r.answers)), sub: fmtPct(pct(r.correct, r.answers))}),
    kpi(t('kpiIndependent'), num(r.independent), {tint: 'mint', iconName: 'star', sub: t('independentSub')}),
    kpi(t('kpiMistakes'), num(r.mistakes), {tint: 'peach', iconName: 'x'}),
    kpi(t('kpiHelp'), num(r.help), {tint: 'peach', iconName: 'help', sub: t('examplesSub', {n: r.examples})}),
    kpi(t('kpiPlayTime'), duration(r.seconds), {tint: 'sky', iconName: 'clock', sub: t('nSessions', {n: r.session_count})}),
    kpi(t('kpiSpeed'), r.median_seconds == null ? '—' : t('unitSec', {n: Math.round(r.median_seconds)}), {tint: 'sky', iconName: 'pulse', sub: t('speedSub')}),
    kpi(t('kpiInput'), r.choices + ' · ' + r.keypad, {tint: 'sky', iconName: 'sliders', sub: t('inputSub')}),
    kpi(t('kpiLastPlayed'), relTime(r.last_seen), {tint: 'sky', iconName: 'clock'})));
  const reco = learnerRecommendation(r);
  const recoView = reco ? h('div', {class: 'reco'}, h('h4', null, icon('sparkle'), skillName(reco.topic, reco.difficulty)),
    h('p', {text: reco.kind === 'weak' ? t('recoLearnerWeak', {p: reco.accuracy, n: reco.questions}) : reco.kind === 'repeat' ? t('recoLearnerRepeat') : t('recoLearnerReady', {from: levelName(reco.from)})}),
    h('div', {class: 'row'},
      canAssign(l, room) ? h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openAssignModal({room: room?.id, members: [l.id], topic: reco.topic, difficulty: reco.difficulty})}}, icon('layers'), t('assignTopic')) : null,
      room ? h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openActivityModal({room: room.id, members: [l.id], topic: reco.topic, difficulty: reco.difficulty, facts: r.repeated.map(x => x.fact)})}}, icon('book'), t('makeFromMistakes')) : null,
      canAssign(l, room) || room ? solvedButton({room: room?.id, members: [l.id], learner: l.id, topic: reco.topic, difficulty: reco.difficulty, modes: [canAssign(l, room) ? 'topic' : null, room ? 'set' : null].filter(Boolean)}) : null))
    : h('div', {class: 'empty small', text: hasPlay ? t('noRecoGood') : t('noRecoYet')});
  if (!hasPlay) return [top, queue, card(t('nextStep'), null, recoView)];
  return [top, queue,
    h('div', {class: 'cols'}, card(t('nextStep'), t('nextStepLearnerLead'), recoView), card(t('dailyActivity'), t('dailyActivityLead'), dayChart(r.daily), null, 'sky')),
    h('div', {class: 'cols', style: 'margin-top:16px'}, card(t('byOperation'), t('byOperationLead'), operationsView(r.operations), null, 'mint'), card(t('byLevel'), t('byLevelLead'), levelsView(r.levels), null, 'mint')),
    h('div', {class: 'cols', style: 'margin-top:16px'},
      card(t('byTopic'), t('firstTrySub'), r.topics.length ? h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: t('topic')}), h('th', {text: t('colFirstTry')}), h('th', {class: 'num', text: t('kpiMistakes')}))),
        h('tbody', null, r.topics.map(x => h('tr', null, h('td', {text: topicName(x.topic)}), h('td', {style: 'min-width:160px'}, meter(pct(x.first_correct, x.questions), x.first_correct + '/' + x.questions)), h('td', {class: 'num', text: x.mistakes}))))) : h('div', {class: 'empty small', text: t('noAnswersYet')}), null, 'mint'),
      card(t('repeatedMistakes'), t('repeatedMistakesLead'), r.repeated.length ? h('div', {class: 'list'}, r.repeated.map(x => h('div', {class: 'list-row'}, h('strong', {class: 'grow', text: displayFact(x.fact)}), badge(t('nTimes', {n: x.mistakes}), 'bad')))) : h('div', {class: 'empty small', text: t('noRepeatedMistakes')}), null, 'peach')),
    h('div', {class: 'cols', style: 'margin-top:16px'},
      card(t('recentSessions'), null, r.sessions.length ? h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: t('mode')}), h('th', {class: 'num', text: t('colTime')}), h('th', {text: t('when')}))),
        h('tbody', null, r.sessions.map(s => h('tr', null, h('td', {text: modeName(s.mode)}), h('td', {class: 'num', text: duration(s.seconds)}), h('td', {text: dateTimeText(s.last_seen)}))))) : h('div', {class: 'empty small', text: t('noSessions')}), null, 'sky'),
      card(t('activityRuns'), null, r.runs.length ? h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: t('activity')}), h('th', {text: t('score')}), h('th', {text: t('when')}))),
        h('tbody', null, r.runs.map(x => h('tr', null, h('td', {text: x.title}), h('td', null, badge(x.correct + ' / ' + x.total, tone(pct(x.correct, x.total))), x.answered < x.total ? h('small', {class: 'muted', text: ' ' + t('unfinished')}) : null), h('td', {text: dateTimeText(x.last_seen)}))))) : h('div', {class: 'empty small', text: t('noRuns')}), null, 'aqua')),
    h('p', {class: 'small', style: 'margin-top:16px', text: t('reportFootnote', {s: r.supported, e: r.examples})})];
}
// ---------- Assignment queue ----------
// Everything a learner still has to play, in the order the game's Play button gives it, from every adult.
const OP_SIGNS = {'+': '+', '-': '−', '*': '×', '/': '÷'};
const queueLeft = item => Math.max(0, item.total - item.done);
const queueQuestions = items => items.reduce((n, x) => n + queueLeft(x), 0);
function queueName(item) {
  if (item.kind === 'set') return item.title + (item.ops?.length ? ' · ' + item.ops.map(o => OP_SIGNS[o] || o).join(' ') : '');
  return skillName(item.topic, item.difficulty);
}
// Days until a number of questions is played, from the learner's first-try answers per day.
function queueEta(questions, pace) {
  if (!questions) return t('queueEtaNow');
  if (!pace) return t('queueNoPace');
  const days = questions / pace;
  return days < 1 ? t('queueEtaToday') : t('queueEtaDays', {d: Math.ceil(days)});
}
// With removable, the adult's own topic work in the list gets a Remove button.
function queueRows(view, limit, removable = false) {
  let ahead = 0;
  const rows = view.items.map((item, i) => {
    const left = queueLeft(item), eta = queueEta(ahead + left, view.pace);
    ahead += left;
    return h('div', {class: 'list-row'},
      h('span', {class: 'dot aqua'}, icon(item.kind === 'set' ? 'book' : 'layers')),
      h('div', {class: 'grow'}, h('strong', {text: (i + 1) + '. ' + queueName(item)}),
        h('div', {class: 'small muted', text: [t('queueKind_' + item.kind), item.mine ? t('queueYou') : item.teacher,
          item.ends_on ? t('queueDue', {date: dateText(item.ends_on)}) : null].filter(Boolean).join(' · ')})),
      h('div', {class: 'small queue-left'}, h('div', {text: t('queueLeft', {n: left})}), h('div', {class: 'muted', text: eta})),
      removable && item.mine && item.kind === 'topic' ? h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
        if (!await confirmDialog(t('removeAssignmentConfirm'), {confirmLabel: t('remove')})) return;
        await rpc('remove_assignment', {assignment: item.id}); await refreshAll(t('assignmentRemoved'));
      })}}, t('remove')) : null);
  });
  if (limit && rows.length > limit) return [...rows.slice(0, limit), h('p', {class: 'small muted', text: t('queueMore', {n: rows.length - limit})})];
  return rows;
}
function queueCard(l) {
  return later(async () => {
    const [view] = await rpc('learner_queues', {members: [l.id]});
    if (!view) return null;
    const total = queueQuestions(view.items);
    return h('div', {style: 'margin-bottom:16px'}, card(t('queueTitle'),
      view.items.length ? t('queueSummary', {n: view.items.length, q: total}) + ' · ' + queueEta(total, view.pace) + '. ' + t('queueLead') : t('queueLead'),
      view.items.length ? h('div', {class: 'list'}, queueRows(view, 12, true)) : h('div', {class: 'empty small', text: t('queueEmpty')}), null, 'aqua'));
  });
}
function dayChart(days) {
  if (!days.length) return h('div', {class: 'empty small', text: t('noAnswersYet')});
  const map = new Map(days.map(d => [d.day, d]));
  let list = periodDays().map(day => ({day, last: day, ...(map.get(day) || {answers: 0, correct: 0})}));
  // Long ranges show one bar per week so every bar stays wide enough to read.
  const weekly = list.length > 92;
  if (weekly) {
    const weeks = [];
    for (let i = 0; i < list.length; i += 7) { const part = list.slice(i, i + 7);
      weeks.push({day: part[0].day, last: part.at(-1).day, answers: part.reduce((n, d) => n + d.answers, 0), correct: part.reduce((n, d) => n + d.correct, 0)}); }
    list = weeks;
  }
  const max = Math.max(1, ...list.map(d => d.answers));
  const gap = list.length > 60 ? 1 : list.length > 31 ? 2 : 3;
  const label = d => (d.day === d.last ? dateText(d.day) : shortDay(d.day) + ' – ' + dateText(d.last)) + ': ' + t('correctOf', {c: d.correct, n: d.answers});
  return [h('div', {class: 'days', role: 'img', 'aria-label': t('dailyActivity'), style: `grid-template-columns:repeat(${list.length},minmax(0,56px));gap:${gap}px`}, list.map(d => h('div', {class: 'd', title: label(d)},
    h('i', {style: `height:${(d.answers - d.correct) / max * 100}%`}), h('i', {class: 'c', style: `height:${d.correct / max * 100}%;border-radius:${d.answers > d.correct ? 0 : 'min(4px,30%) min(4px,30%) 0 0'}`})))),
    h('div', {class: 'days-axis', style: list.length === 1 && list[0].day === list[0].last ? 'justify-content:center' : null},
      h('span', {text: dateText(list[0].day)}), list.length === 1 && list[0].day === list[0].last ? null : h('span', {text: dateText(list.at(-1).last)})),
    h('div', {class: 'legend'}, h('span', null, h('i', {style: 'background:var(--good)'}), t('legendCorrect')), h('span', null, h('i', {style: 'background:var(--bad-bar)'}), t('legendOther')), weekly ? h('span', {class: 'muted', text: t('weeklyBars')}) : null)];
}
function levelsView(levels) {
  if (!levels.length) return h('div', {class: 'empty small', text: t('noAnswersYet')});
  return h('div', {class: 'op-list'}, levels.map(x => h('div', {class: 'op'}, h('span', {class: 'sym', style: 'font-size:1rem', text: '★'.repeat(x.difficulty + 1)}),
    h('div', null, h('div', {class: 'top'}, h('strong', {text: levelName(x.difficulty)}), h('span', {text: t('correctOf', {c: x.first_correct, n: x.questions})})), meter(pct(x.first_correct, x.questions))))));
}

// ---------- Parent pages ----------
function pageParentHome() {
  const learners = myLearners();
  const head = hero(t('helloName', {name: state.username}), t('parentHomeLead'));
  if (!learners.length) return [head, emptyState(t('noChildrenTitle'), t('noChildrenText'), h('div', {class: 'row', style: 'justify-content:center'},
    h('button', {type: 'button', class: 'btn primary', on: {click: () => openAddChild()}}, icon('plus'), t('addChild')),
    h('button', {type: 'button', class: 'btn secondary', on: {click: () => openAddChild('code')}}, icon('key'), t('haveParentCode'))))];
  return [head, h('div', {class: 'toolbar'}, h('h2', {text: t('navMyChildren')}), periodControl()),
    h('div', {class: 'class-cards'}, learners.map(l => {
      return h('a', {class: 'card class-card', href: '#/student/' + l.id},
        h('div', {class: 'who'}, avatar(l.nickname, 'lg'), h('div', null, h('h3', {text: l.nickname}), h('small', {text: classesOf(l.id).map(c => c.name).join(', ') || t('noClassYet')}))),
        later(() => getReport(l.id).then(r => [meter(pct(r.correct, r.answers)),
          h('div', {class: 'stats'}, h('div', null, h('b', {text: num(r.answers)}), h('small', {text: t('answers')})),
            h('div', null, h('b', {text: durationShort(r.seconds)}), h('small', {text: t('playTime')}))),
          h('small', {class: 'muted', text: t('lastPlayedAt', {x: r.last_seen ? relTime(r.last_seen) : t('neverPlayed')})})])),
        h('div', {class: 'chips'}, l.login ? badge(t('hasLogin'), 'ok', 'key') : badge(t('noLoginYet'), 'warn', 'key')));
    }), h('button', {type: 'button', class: 'card class-card', style: 'place-content:center;justify-items:center;border-style:dashed;color:var(--muted)', on: {click: openAddChild}}, icon('plus'), h('strong', {text: t('addChild')}))),
    h('div', {class: 'cols', style: 'margin-top:16px'}, joinClassCard(), card(t('howItWorks'), null, h('div', {class: 'list'}, [t('how1'), t('how2'), t('how3')].map((text, i) => h('div', {class: 'list-row'}, badge(String(i + 1), 'info'), h('p', {class: 'grow', style: 'color:var(--ink)', text})))), null, 'sky'))];
}
function joinClassCard(learner) {
  const learners = myLearners();
  const who = select(learners.map(l => [l.id, l.nickname]), learner?.id);
  const code = h('input', {maxlength: 36, placeholder: t('pasteCode'), required: true, autocomplete: 'off'});
  const submit = h('button', {type: 'submit', class: 'btn primary', disabled: !learners.length, text: t('joinClass')});
  const form = h('form', {class: 'form'}, learner ? null : field(t('child'), who), field(t('classCode'), code), h('div', null, submit));
  form.addEventListener('submit', e => { e.preventDefault(); busy(submit, async () => {
    const value = code.value.trim();
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) throw Error(t('fullCodeNeeded'));
    await rpc('join_class', {learner: learner?.id || who.value, code: value});
    code.value = ''; await refreshAll(t('joinedClass'));
  }); });
  return card(t('joinClassTitle'), t('joinClassLead'), form, null, 'sky');
}
function childAccess(l) {
  const username = h('input', {autocomplete: 'off', pattern: '[A-Za-z0-9_]{3,24}', maxlength: 24, required: !l.login});
  const password = h('input', {type: 'password', autocomplete: 'new-password', minlength: 12, maxlength: 128, required: true});
  const save = h('button', {type: 'submit', class: 'btn primary', text: l.login ? t('resetStudentPassword') : t('createStudentLogin')});
  const loginForm = h('form', {class: 'form'}, h('p', {text: l.login ? t('studentLoginExists', {u: l.login}) : t('studentLoginNew')}),
    l.login ? null : field(t('studentUsername'), username, t('usernameRule')), field(l.login ? t('newPassword') : t('password'), password, t('passwordRule')), h('div', null, save));
  loginForm.addEventListener('submit', e => { e.preventDefault(); busy(save, async () => {
    const value = password.value; password.value = '';
    const result = await gateway({action: 'student_login', learner: l.id, username: username.value.trim(), password: value}, true);
    await refreshAll(result.message + ' · ' + t('usernameIs', {u: result.username}));
  }); });
  const email = h('input', {type: 'email', required: true}), kind = select([['teacher', t('roleTeacher')], ['parent', t('roleParent')]], 'teacher');
  const share = h('button', {type: 'submit', class: 'btn secondary', text: t('shareProgress')});
  const shareForm = h('form', {class: 'form'}, h('div', {class: 'grid2'}, field(t('theirEmail'), email), field(t('theyAre'), kind)), h('div', null, share));
  shareForm.addEventListener('submit', e => { e.preventDefault(); busy(share, async () => { await rpc('link_adult', {learner: l.id, email: email.value.trim(), kind: kind.value}); await refreshAll(t('progressShared')); }); });
  const accesses = state.accesses.filter(a => a.learner === l.id);
  return h('div', {class: 'cols'},
    h('div', {class: 'stack'},
      card(t('studentSignIn'), t('studentSignInLead'), loginForm),
      card(t('shareTitle'), t('shareLead'), h('div', {class: 'stack'}, shareForm, accesses.length ? h('div', {class: 'list'}, accesses.map(a => h('div', {class: 'list-row'}, avatar(a.username), h('div', {class: 'grow'}, h('strong', {text: a.username}), h('div', {class: 'small muted', text: a.kind === 'teacher' ? t('roleTeacher') : t('roleParent')})),
        h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, async () => {
          if (!await confirmDialog(t('removeAccessConfirm', {name: a.username}), {confirmLabel: t('remove')})) return;
          await rpc('revoke_adult', {learner: l.id, adult: a.adult}); await refreshAll(t('accessRemoved'));
        })}}, t('removeAccess'))))) : h('p', {class: 'small', text: t('noSharesYet')})))),
    h('div', {class: 'stack'},
      card(t('privacyTitle'), null, h('div', {class: 'stack'},
        h('div', {class: 'toggle-row'}, h('div', null, h('strong', {text: t('comparisons')}), h('p', {text: t('comparisonsLead')})),
          toggle(l.comparisons, async value => { await rpc('set_comparisons', {learner: l.id, enabled: value}); await refreshAll(t('saved')); }, t('comparisons')))))));
}
function childClasses(l) {
  const classes = classesOf(l.id);
  return h('div', {class: 'cols'},
    h('div', {class: 'stack'}, classes.length ? classes.map(c => classForChild(l, c)) : emptyState(t('noClassYet'), t('joinClassLead'))),
    joinClassCard(l));
}
function classForChild(l, c) {
  const topic = topicSelect(0), level = levelSelect(0), board = h('div'), challengeBox = h('div');
  const show = h('button', {type: 'button', class: 'btn secondary sm', text: t('viewScores')});
  show.addEventListener('click', () => busy(show, async () => {
    const result = await rpc('class_board', {room: c.id, topic: Number(topic.value), difficulty: Number(level.value)});
    board.replaceChildren(result.rows.length ? h('table', {class: 'table-plain'}, h('tbody', null, result.rows.map((r, i) => h('tr', null, h('td', {text: i + 1}), h('td', {text: r.nickname}), h('td', {class: 'num', text: r.points}))))) : h('div', {class: 'empty small', text: t('noScoresYet')}));
  }));
  const tryChallenge = h('button', {type: 'button', class: 'btn secondary sm', text: t('tryChallenge')});
  tryChallenge.addEventListener('click', () => busy(tryChallenge, async () => {
    const challenge = await rpc('new_challenge', {learner: l.id, topic: Number(topic.value), difficulty: Number(level.value)});
    const answer = h('input', {type: 'number', min: 0, max: 9999, step: 1, inputmode: 'numeric', required: true, style: 'max-width:140px'});
    const check = h('button', {type: 'submit', class: 'btn primary sm', text: t('checkAnswer')});
    const form = h('form', {class: 'row'}, h('strong', {text: challenge.prompt}), answer, check);
    form.addEventListener('submit', e => { e.preventDefault(); busy(check, async () => {
      const result = await rpc('answer_challenge', {challenge: challenge.id, value: Number(answer.value), helped: false});
      challengeBox.replaceChildren(badge(result.correct ? t('correctAnswer') : t('answerWas', {n: result.answer}), result.correct ? 'good' : 'warn'));
    }); });
    challengeBox.replaceChildren(form); answer.focus();
  }));
  return card(c.name, t('teacherIs', {name: c.teacher}), h('div', {class: 'stack'},
    h('details', {class: 'fold'}, h('summary', {text: t('classBoard')}), h('p', {class: 'small', text: t('classBoardLead')}),
      h('div', {class: 'grid2', style: 'margin:10px 0'}, field(t('topic'), topic), field(t('difficulty'), level)), h('div', {class: 'row'}, show, tryChallenge), board, challengeBox)),
    h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, async () => {
      if (!await confirmDialog(t('leaveClassConfirm', {name: l.nickname, room: c.name}), {confirmLabel: t('leaveClass')})) return;
      await rpc('leave_class', {room: c.id, learner: l.id}); await refreshAll(t('membershipRemoved'));
    })}}, icon('door'), t('leaveClass')));
}

// ---------- Settings ----------
function pageSettings() {
  return [...pageHead({title: t('navSettings'), subtitle: t('settingsLead')}),
    h('div', {class: 'cols'}, h('div', {class: 'stack'},
      card(t('yourRole'), t('yourRoleLead'), h('div', {class: 'stack'}, h('p', {style: 'color:var(--ink)'}, t('currentRole') + ': ', h('strong', {text: roleLabel(state.role)})),
        h('div', null, h('button', {type: 'button', class: 'btn secondary', on: {click: () => chooseRole(false)}}, icon('edit'), t('changeRole'))))),
      card(t('appearance'), null, h('div', {class: 'stack'},
        field(t('language'), segmented([['tr', 'Türkçe'], ['en', 'English']], lang, value => { setLang(value); render(); })),
        field(t('theme'), segmented([['light', t('themeLight')], ['dark', t('themeDark')], ['system', t('themeSystem')]], themeChoice, value => { setTheme(value); render(); }))))),
    card(t('account'), null, h('div', {class: 'stack'}, h('div', {class: 'who'}, avatar(state.username, 'lg'), h('div', null, h('strong', {text: state.username}), h('small', {text: roleLabel(state.role)}))),
      h('p', {class: 'small', text: t('accountLead')}),
      h('div', {class: 'row'}, h('button', {type: 'button', class: 'btn secondary', on: {click: e => busy(e.currentTarget, () => refreshAll(t('refreshed')))}}, icon('refresh'), t('refresh')),
        h('button', {type: 'button', class: 'btn danger', on: {click: e => busy(e.currentTarget, signOut)}}, icon('logout'), t('signOut'))))))];
}
function notFound() { return emptyState(t('notFoundTitle'), t('notFoundText'), h('a', {class: 'btn primary', href: '#/home', text: t('backHome')})); }

// ---------- Dialogs: classes and learners ----------
function openCreateClass() {
  const name = h('input', {maxlength: 60, placeholder: t('classNamePlaceholder'), required: true});
  modal({title: t('newClass'), subtitle: t('newClassLead'), body: field(t('className'), name), actions: [{label: t('cancel')}, {label: t('createClass'), kind: 'primary', run: async () => {
    if (!name.value.trim()) throw Error(t('nameRequired'));
    const room = await rpc('create_class', {name: name.value.trim()});
    if (state.role === 'parent') { await rpc('set_portal_role', {choice: 'both'}); }
    invalidate(); await loadState(); view = 'teacher'; store.set('starfall.view', 'teacher');
    go('#/class/' + room + '/settings'); toast(t('classCreated'));
  }}]});
  name.focus();
}
function openAddChild(start = 'new') {
  let mode = start === 'code' ? 'code' : 'new';
  const name = h('input', {maxlength: 20, required: true});
  const code = h('input', {maxlength: 16, placeholder: 'ABCDE-FGHJK', autocomplete: 'off', spellcheck: 'false', class: 'mono code-input'});
  const pane = h('div');
  const show = () => { pane.replaceChildren(mode === 'new' ? field(t('nickname'), name, t('addChildLead')) : field(t('parentCode'), code, t('parentCodeHint'))); (mode === 'new' ? name : code).focus(); };
  modal({title: t('addChild'), body: [segmented([['new', t('newChildProfile')], ['code', t('haveParentCode')]], mode, value => { mode = value; show(); }, t('addChild')), pane],
    actions: [{label: t('cancel')}, {label: t('addChild'), kind: 'primary', run: async () => {
      let learner;
      if (mode === 'new') {
        if (!name.value.trim()) throw Error(t('nameRequired'));
        learner = await rpc('add_learner', {nickname: name.value.trim()});
      } else {
        if (code.value.replace(/[^A-Za-z0-9]/g, '').length !== 10) throw Error(t('parentCodeHint'));
        learner = await rpc('claim_learner', {code: code.value});
      }
      if (state.role === 'teacher') await rpc('set_portal_role', {choice: 'both'});
      invalidate(); await loadState(); view = 'parent'; store.set('starfall.view', 'parent');
      go('#/student/' + learner + '/access'); toast(mode === 'new' ? t('childAdded') : t('childClaimed', {name: findLearner(learner)?.nickname || ''}));
    }}]});
  show();
}
function openGroupModal({room, group, members, name}) {
  const learners = membersOf(room).map(findLearner).filter(Boolean);
  const label = h('input', {maxlength: 40, required: true, value: group?.name || name || ''});
  const picker = studentPicker(learners, group?.learners || members || []);
  modal({title: group ? t('editGroup') : t('newGroup'), body: [field(t('groupName'), label), h('div', {class: 'field'}, h('span', {text: t('students')}), picker.el),
    h('div', {class: 'note'}, icon('info'), h('span', {text: t('oneGroupNote')}))],
    actions: [{label: t('cancel')}, {label: t('saveGroup'), kind: 'primary', run: async () => {
      if (!label.value.trim()) { label.focus(); throw Error(t('nameRequired')); }
      const ids = picker.value();
      await rpc('save_group', {room, grp: group?.id || null, label: label.value.trim(), members: ids});
      await refreshAll(t('groupSaved'));
    }}]});
}

// ---------- Dialogs: work ----------
// The question-set form, shown alone or as a mode of the Send assignments dialog. In the "from what
// they solved" mode the questions come only from the auto-fill, whose lists the dialog limits.
function activityPane({room, members, topic = 0, difficulty = 0, facts = [], solved = false, fixed = null, onTarget}) {
  const classes = ownedClasses();
  room ||= classes[0].id;
  const classPick = select(classes.map(c => [c.id, c.name]), room, {disabled: solved});
  const title = h('input', {maxlength: 60, required: true, placeholder: t('activityPlaceholder'), value: facts.length ? t('practiceTitle', {skill: topicName(topic)}) : ''});
  const targetBox = h('div');
  let target = fixed ? fixedTarget(fixed) : targetPicker(room, members, onTarget);
  targetBox.append(target.el);
  classPick.addEventListener('change', () => { target = targetPicker(classPick.value, null, onTarget); targetBox.replaceChildren(target.el); onTarget?.(); });
  const rows = h('div', {class: 'q-rows'});
  const addButton = h('button', {type: 'button', class: 'btn secondary sm'}, icon('plus'), t('addQuestion'));
  const number = () => { [...rows.children].forEach((row, i) => { row.firstChild.textContent = i + 1; row.lastChild.disabled = rows.children.length <= 1; }); addButton.disabled = rows.children.length >= 20; };
  const addRow = (q = {left: '', op: '+', right: ''}) => {
    if (rows.children.length >= 20) return;
    const left = h('input', {type: 'number', min: 0, max: 999, step: 1, inputmode: 'numeric', required: true, readOnly: solved, value: String(q.left), 'aria-label': t('firstNumber')});
    const right = h('input', {type: 'number', min: 0, max: 999, step: 1, inputmode: 'numeric', required: true, readOnly: solved, value: String(q.right), 'aria-label': t('secondNumber')});
    const op = select(Object.entries(OPS).map(([v, s]) => [v, s]), q.op, {'aria-label': t('operation'), disabled: solved});
    const clear = () => { right.removeAttribute('aria-invalid'); right.title = ''; };
    left.addEventListener('input', clear); right.addEventListener('input', clear); op.addEventListener('change', clear);
    const row = h('div', {class: 'q-row'}, h('span'), left, op, right, h('button', {type: 'button', class: 'btn ghost sm icon', 'aria-label': t('removeQuestion'), on: {click: () => { row.remove(); number(); }}}, icon('x')));
    // The operation select is wrapped by the themed dropdown, so keep direct references instead of reading row.children.
    row.fields = {left, op, right};
    rows.append(row); number();
  };
  addButton.addEventListener('click', () => { addRow(); rows.lastChild.children[1].focus(); });
  const fillTopic = topicSelect(topic), fillLevel = levelSelect(difficulty), fillCount = h('input', {type: 'number', min: 1, max: 20, value: '10', style: 'max-width:90px'});
  // filledFrom is the topic and level the current questions were made from; a title the form wrote
  // itself follows a new fill, a title the adult typed stays.
  let filledFrom = null, autoTitle = title.value, pairs = null;
  const fill = () => {
    rows.replaceChildren(); filledFrom = fillTopic.value + ':' + fillLevel.value;
    for (const q of generateQuestions(Number(fillTopic.value), Number(fillLevel.value), Math.min(20, Math.max(1, Number(fillCount.value) || 10)), facts)) addRow(q);
    if (!title.value.trim() || title.value === autoTitle) title.value = autoTitle = t('practiceTitle', {skill: topicName(Number(fillTopic.value))});
  };
  if (!solved) { if (members?.length || facts.length || topic || difficulty) fill(); else addRow(); }
  return {title: t('newActivity'), lead: t('activityLead'), wide: true, label: t('publish'), icon: 'send', body: [
    h('div', {class: 'grid2'}, field(t('class'), classPick), field(t('activityName'), title)), targetBox,
    h('div', {class: 'note'}, icon('sparkle'), h('div', {class: 'stack', style: 'gap:8px;flex:1'}, h('strong', {text: t('autoFill')}), h('div', {class: 'row'}, fillTopic, fillLevel, fillCount,
      h('button', {type: 'button', class: 'btn secondary sm', on: {click: fill}}, icon('refresh'), t('fillQuestions'))), facts.length ? h('small', {text: t('includesMistakes')}) : null)),
    h('div', {class: 'field'}, h('span', {text: t('questionsUpTo20')}), rows), solved ? h('p', {class: 'small', text: t('solvedSetHint')}) : h('div', null, addButton),
    h('p', {class: 'small', text: t('activityFootnote')})],
  members: () => target.members(),
  limit(next) {
    pairs = next; limitSkills(fillTopic, fillLevel, next);
    if (!next.size) { rows.replaceChildren(); filledFrom = null; } else if (!next.has(filledFrom)) fill();
  },
  async submit() {
    if (solved && (!rows.children.length || !pairs?.has(filledFrom))) throw Error(t('solvedOnly'));
    if (!title.value.trim()) { title.focus(); throw Error(t('nameRequired')); }
    const questions = [];
    for (const row of rows.children) {
      const {left, op, right} = row.fields;
      const q = {left: Number(left.value), op: op.value, right: Number(right.value)};
      const problem = left.value === '' || right.value === '' ? t('qWholeNumbers') : questionProblem(q);
      if (problem) { right.setAttribute('aria-invalid', 'true'); right.title = problem; right.focus(); throw Error(t('questionN', {n: questions.length + 1}) + ': ' + problem); }
      questions.push(q);
    }
    await rpc('publish_activity', {room: classPick.value, title: title.value.trim(), questions, members: target.value()});
    await refreshAll(t('activityPublished'));
  }};
}
// The adult's own children, for topic work set without a group.
function ownPicker(members, onChange) {
  const picker = studentPicker(myLearners(), members || [], {onChange});
  return {el: h('div', {class: 'field'}, h('span', {text: t('students')}), picker.el),
    value() { const ids = picker.value(); if (!ids.length) throw Error(t('chooseStudents')); return ids; },
    members: () => picker.value()};
}
// Work for the given learners only, as on a student's page.
function fixedTarget(ids) {
  return {el: h('div', {class: 'field'}, h('span', {text: t('whoGetsIt')}), h('p', {class: 'small', text: ids.map(id => findLearner(id)?.nickname || '').join(', ')})),
    value: () => ids, members: () => ids};
}
// Topic work for a group's students, or without a group for the adult's own children.
function assignPane({room, members, topic: startTopic = 0, difficulty = 0, solved = false, fixed = null, onTarget}) {
  const topic = topicSelect(startTopic), level = levelSelect(difficulty);
  const amount = h('input', {type: 'number', min: 1, max: 100, value: '10', required: true});
  const today = isoDay(new Date());
  const due = datePicker(isoDay(dayDate(today, 7)), {min: today, max: isoDay(dayDate(today, 365)), label: t('dueDate')});
  const target = fixed ? fixedTarget(fixed) : room ? targetPicker(room, members, onTarget) : ownPicker(members, onTarget);
  let pairs = null;
  return {title: t('assignTopic'), lead: t('assignTopicLead'), wide: false, label: t('assign'), icon: null,
    members: () => target.members(),
    limit(next) { pairs = next; limitSkills(topic, level, next); },
    body: [h('div', {class: 'grid2'}, field(t('topic'), topic), field(t('difficulty'), level), field(t('numberOfQuestions'), amount), field(t('dueDate'), due.el)), target.el,
      h('div', {class: 'note'}, icon('info'), h('span', {text: t('assignmentGameNote')}))],
    async submit() {
      if (solved && !pairs?.has(topic.value + ':' + level.value)) throw Error(t('solvedOnly'));
      await rpc('assign_practice', {room: room || null, skill: Number(topic.value), level: Number(level.value), amount: Number(amount.value), due: due.value, members: target.value()});
      await refreshAll(t('assignmentSaved'));
    }};
}
// One dialog for sending work. Its tabs are the kinds of work (topic assignment, and question set
// when the adult owns a group) and "from what they solved", which sends the same kinds limited to
// the topics and levels the learners have answered and shows where they struggle. Each form is built
// once, so switching tabs keeps what was typed. A solved button opens the dialog on that tab alone;
// learner locks the solved tab to one learner, as on a student's page.
function openSendModal({room, members, topic = 0, difficulty = 0, facts = [], modes, mode, solved, only, learner, solvedTab = true} = {}) {
  const kinds = modes || (room && ownedClasses().length ? ['topic', 'set'] : ['topic']);
  if (kinds.includes('set') && !ownedClasses().length) return toast(t('createClassFirst'), true);
  const tabs = only ? [only] : solvedTab ? [...kinds, 'solved'] : kinds;
  mode = tabs.includes(mode) ? mode : tabs[0];
  let kind = kinds.includes(mode) ? mode : kinds[0];
  const fixed = learner ? [learner] : null;
  const panes = {}, limitedPanes = {}, onTarget = () => refresh();
  let data = solved || null, summary = solved ? solvedSummary(solved, onTarget) : null, loading = null, send = null;
  const build = (key, limited) => {
    const options = {room, members: limited && fixed ? fixed : members, topic, difficulty, solved: limited, fixed: limited ? fixed : null, onTarget};
    return key === 'set' ? activityPane({...options, facts: limited ? [] : facts}) : assignPane(options);
  };
  const pane = () => mode === 'solved' ? (limitedPanes[kind] ||= build(kind, true)) : (panes[mode] ||= build(mode, false));
  const tabName = k => k === 'set' ? t('questionSetShort') : k === 'solved' ? t('fromSolved') : t('assignTopic');
  const single = tabs.length === 1, plain = single && mode !== 'solved';
  const holder = h('div', {class: 'stack', style: 'gap:14px'});
  const lead = h('p', {class: 'small send-lead'});
  const kindSeg = kinds.length > 1 ? fillRow(segmented(kinds.map(k => [k, tabName(k)]), kind, value => { kind = value; show(); }, t('sendAssignments'))) : null;
  // The solved tab needs a year of answers, fetched the first time it opens.
  const load = () => loading ||= loadSolved({room, members: fixed || members, learner}).then(d => {
    data = d; summary = solvedSummary(d, onTarget);
    if (mode === 'solved') show();
  }, error => {
    loading = null;
    if (mode === 'solved') holder.replaceChildren(h('p', {class: 'small', text: error.message}));
  });
  function refresh() {
    if (!send) return;
    if (mode !== 'solved') { send.disabled = false; return; }
    if (!data) { send.disabled = true; return; }
    const current = pane(), pairs = summary.update(fixed || current.members());
    current.limit(pairs);
    send.disabled = !pairs.size;
  }
  function show() {
    const current = pane();
    if (send) send.replaceChildren(...[current.icon ? icon(current.icon) : null, current.label].filter(Boolean));
    lead.textContent = current.lead;
    if (mode === 'solved' && !data) {
      holder.replaceChildren(h('p', {class: 'small muted', text: t('loading')}));
      load();
    } else holder.replaceChildren(...[mode === 'solved' ? summary.el : null, mode === 'solved' ? kindSeg : null, plain ? null : lead, current.body].flat().filter(Boolean));
    refresh();
  }
  const first = pane();
  const title = mode === 'solved' && single ? (kinds.length === 1 ? first.title : t('sendAssignments')) + ' · ' + t('fromSolved') : plain ? first.title : t('sendAssignments');
  // With tabs the dialog keeps one size, so switching tabs does not make it jump.
  const {dialog} = modal({title, subtitle: plain ? first.lead : null, wide: first.wide && single,
    body: [single ? null : fillRow(segmented(tabs.map(k => [k, tabName(k)]), mode, value => { mode = value; show(); }, t('sendAssignments'))), holder],
    actions: [{label: t('cancel')}, {label: first.label, kind: 'primary', icon: first.icon, run: () => pane().submit()}]});
  if (!single) dialog.classList.add('tabbed');
  send = dialog.querySelector('.modal-foot .btn.primary');
  show();
}
// A segmented control that spreads over one row on phones.
function fillRow(seg) { seg.classList.add('fill'); return seg; }
// Keeps a topic and a level list to the given "topic:level" pairs; the level list follows the topic.
function limitSkills(topicSel, levelSel, pairs) {
  const topics = [...new Set([...pairs].map(k => Number(k.split(':')[0])))].sort((a, b) => a - b);
  const keepTopic = topics.includes(Number(topicSel.value)) ? Number(topicSel.value) : topics[0];
  topicSel.replaceChildren(...topics.map(i => h('option', {value: String(i), text: topicName(i)})));
  const fillLevels = () => {
    const levels = [0, 1, 2].filter(d => pairs.has(topicSel.value + ':' + d));
    const keep = levels.includes(Number(levelSel.value)) ? Number(levelSel.value) : levels[0];
    levelSel.replaceChildren(...levels.map(d => h('option', {value: String(d), text: levelName(d)})));
    if (levels.length) levelSel.value = String(keep);
  };
  topicSel.disabled = levelSel.disabled = !topics.length;
  if (topics.length) topicSel.value = String(keepTopic);
  fillLevels();
  topicSel.onchange = fillLevels;
  for (const sel of [topicSel, levelSel]) sel.dispatchEvent(new Event('change'));
}
// The compact "where they struggle" panel. update(ids) redraws it for the chosen learners and returns
// the topic:level pairs they may get: those all of them answered, or any of them, as the adult chooses.
function solvedSummary(data, onRule) {
  let rule = 'all';
  const note = h('p', {class: 'small muted'}), body = h('div', {class: 'solved-rows'});
  const ruleSeg = data.multi ? fillRow(segmented([['all', t('solvedByAll')], ['any', t('solvedByAny')]], rule, value => { rule = value; onRule(); }, t('solvedRule'))) : null;
  const el = h('div', {class: 'note solved'}, icon('target'), h('div', {class: 'stack', style: 'gap:8px;flex:1;min-width:0'},
    h('div', {class: 'row', style: 'justify-content:space-between'}, h('strong', {text: data.multi ? t('whereTheyStruggle') : t('whereTheyStruggleOne')}), ruleSeg), note, body));
  const row = (e, many) => h('div', {class: 'solved-row'}, h('span', {text: skillName(e.topic, e.difficulty)}), meter(pct(e.correct, e.first), e.correct + '/' + e.first),
    h('small', {class: 'muted', text: [t('solvedStats', {n: e.first, m: e.mistakes}), many ? t('solvedStudents', {n: e.learners, total: many}) : null].filter(Boolean).join(' · ')}));
  return {el, update(ids) {
    const sets = ids.map(id => new Set((data.byLearner.get(id) || []).map(s => s.topic + ':' + s.difficulty)));
    const pairs = !sets.length ? new Set() : rule === 'any' ? new Set(sets.flatMap(s => [...s])) : new Set([...sets[0]].filter(k => sets.every(s => s.has(k))));
    const agg = new Map();
    for (const id of ids) for (const s of data.byLearner.get(id) || []) {
      const k = s.topic + ':' + s.difficulty;
      if (!pairs.has(k)) continue;
      const e = agg.get(k) || {topic: s.topic, difficulty: s.difficulty, first: 0, correct: 0, mistakes: 0, learners: 0};
      e.first += s.first; e.correct += s.first_correct; e.mistakes += s.mistakes; e.learners++;
      agg.set(k, e);
    }
    const list = [...agg.values()].sort((a, b) => (pct(a.correct, a.first) ?? 101) - (pct(b.correct, b.first) ?? 101) || b.mistakes - a.mistakes);
    note.textContent = !ids.length ? t('chooseStudents') : !pairs.size ? (rule === 'all' && ids.length > 1 ? t('noSharedSolved') : t('noSolvedYet')) : t('solvedLead');
    const many = ids.length > 1 ? ids.length : 0;
    const facts = ids.length === 1 ? (data.repeated.get(ids[0]) || []).slice(0, 6) : [];
    body.replaceChildren(...list.slice(0, 5).map(e => row(e, many)),
      list.length > 5 ? h('details', {class: 'fold'}, h('summary', {text: t('solvedShowAll', {n: list.length})}), ...list.slice(5).map(e => row(e, many))) : '',
      facts.length ? h('div', {class: 'row', style: 'gap:6px'}, h('small', {class: 'muted', text: t('frequentMistakes')}), ...facts.map(f => badge(displayFact(f.fact)))) : '');
    return pairs;
  }};
}
// A year of answers for the "from what they solved" dialog: the group's report, or each of the
// adult's own children without a group. One learner's report also gives their repeated mistakes.
async function loadSolved({room, members, learner}) {
  const today = isoDay(new Date());
  const args = rangeArgs({from: isoDay(dayDate(today, -365)), to: today});
  const byLearner = new Map(), repeated = new Map();
  const norm = s => ({topic: s.topic, difficulty: s.difficulty, first: s.first ?? s.questions ?? 0, first_correct: s.first_correct ?? 0, mistakes: s.mistakes ?? 0});
  const one = async id => {
    const r = await cached(reports, 'year:' + id + ':' + today, () => rpc('learner_report', {learner: id, ...args}));
    byLearner.set(id, (r.skills || []).map(norm)); repeated.set(id, r.repeated || []);
  };
  if (room) {
    const o = await cached(overviews, 'year:' + room + ':' + today, () => rpc('class_report', {room, ...args}));
    for (const s of o.skills || []) { if (!byLearner.has(s.learner)) byLearner.set(s.learner, []); byLearner.get(s.learner).push(norm(s)); }
    if (members?.length === 1) await one(members[0]);
  } else await Promise.all((learner ? [learner] : myLearners().map(l => l.id)).map(one));
  return {byLearner, repeated, multi: !learner && (room ? membersOf(room).length > 1 : myLearners().length > 1)};
}
function solvedButton(options) {
  const button = h('button', {type: 'button', class: 'btn secondary sm', title: t('fromSolvedHint')}, icon('target'), t('fromSolved'));
  button.addEventListener('click', () => busy(button, async () => openSendModal({...options, only: 'solved', solved: await loadSolved(options)})));
  return button;
}
// Single-mode shortcuts for buttons that only make one kind of work.
function openActivityModal(options) { openSendModal({...options, modes: ['set'], solvedTab: false}); }
function openAssignModal(options) { openSendModal({...options, modes: ['topic'], solvedTab: false}); }
// The button that opens the Send assignments dialog.
function sendButton(options, small = false) {
  return h('button', {type: 'button', class: 'btn ' + (small ? 'secondary sm' : 'primary'), on: {click: () => openSendModal(options)}}, icon('send'), t('sendAssignments'));
}

// ---------- Start-up ----------
async function initialize() {
  setLang(lang); applyTheme();
  // A parent arriving from an invitation email starts at sign-up as a parent unless already signed in.
  const invitedNow = rememberClaimLink();
  if (invitedNow) { authMode = 'signup'; signupRole = 'parent'; }
  const code = new URL(location.href).searchParams.get('code');
  const hash = location.hash.startsWith('#/') ? new URLSearchParams() : new URLSearchParams(location.hash.slice(1));
  if (location.search || hash.toString()) history.replaceState(null, '', location.pathname + (location.hash.startsWith('#/') ? location.hash : ''));
  let recovery = false;
  try {
    if (hash.get('error')) throw Error(t('errLinkExpired'));
    if (code) {
      const verifier = sessionStorage.getItem('starfall.pkce');
      sessionStorage.removeItem('starfall.pkce');
      if (!verifier) throw Error(t('errRestartGoogle'));
      setSession(await request('/auth/v1/token?grant_type=pkce', {auth_code: code, code_verifier: verifier}, {authenticated: false}));
    } else if (hash.get('access_token')) {
      setSession({access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token'), expires_in: hash.get('expires_in')});
      recovery = hash.get('type') === 'recovery';
    } else {
      const saved = sessionStorage.getItem('starfall.refresh');
      if (saved) setSession(await request('/auth/v1/token?grant_type=refresh_token', {refresh_token: saved}, {authenticated: false}));
    }
  } catch (error) { session = undefined; try { sessionStorage.removeItem('starfall.refresh'); } catch { /* Nothing stored. */ } toast(error.message, true); }
  try {
    const settings = await request('/auth/v1/settings', undefined, {method: 'GET', authenticated: false});
    googleAvailable = Boolean(settings.external?.google);
  } catch { /* Password sign-in remains available. */ }
  if (recovery) return renderAuth('reset');
  if (session) { try { await enterPortal(); return; } catch (error) { toast(error.message, true); } }
  renderAuth(invitedNow ? 'signup' : 'login');
}
void initialize();
