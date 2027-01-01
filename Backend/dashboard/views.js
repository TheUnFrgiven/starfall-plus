'use strict';
/* Starfall+ Learning Portal: shell, sign-in, pages, dialogs and start-up. */

// ---------- Router ----------
const route = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
window.addEventListener('hashchange', () => {
  if (CLAIM_LINK.test(location.hash)) { rememberClaimLink(); if (state) void claimPending().then(linked => { if (!linked) render(); }); else renderAuth('signup'); return; }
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

// Refresh only passive reports. Never replace an open form, a filtered list or a reader's place.
let refreshingOnReturn = false;
function passiveReport() {
  if (!session || !state?.role || document.visibilityState !== 'visible' || window.scrollY > 0 ||
      document.activeElement !== document.body ||
      document.querySelector('dialog[open], .drawer, .dd-pop, details[open], [aria-busy="true"]')) return false;
  const [page, id, tab] = route();
  return !page || page === 'home' || (page === 'class' && id && (!tab || tab === 'overview' || tab === 'work')) ||
    (page === 'student' && id && (!tab || tab === 'progress'));
}
async function refreshOnReturn() {
  if (refreshingOnReturn || !passiveReport()) return;
  refreshingOnReturn = true;
  const version = renderVersion, login = portalVersion, hash = location.hash;
  const current = () => version === renderVersion && login === portalVersion && hash === location.hash && passiveReport();
  try {
    const data = await rpc('portal_state');
    if (!current()) return;
    // Stage new results separately. A slow response or lost connection leaves the displayed report intact.
    const [page, id] = route();
    const classes = new Map(), learners = new Map();
    const home = !page || page === 'home';
    const rooms = data.classes.filter(c => c.owner && (home ? view === 'teacher' : page === 'class' && c.id === id));
    const children = data.learners.filter(l => home ? view === 'parent' && l.owner && !l.managed : page === 'student' && l.id === id);
    await Promise.all([...rooms.map(c => getOverview(c.id, classes)), ...children.map(l => getReport(l.id, learners))]);
    if (!current()) return;
    invalidate();
    classes.forEach((value, key) => overviews.set(key, value));
    learners.forEach((value, key) => reports.set(key, value));
    state = data;
    chooseView();
    render();
  } catch { /* The manual refresh control remains available. */ }
  finally { refreshingOnReturn = false; }
}
window.addEventListener('focus', refreshOnReturn);
document.addEventListener('visibilitychange', refreshOnReturn);

// ---------- Shell ----------
function shell(content) {
  const app = h('div', {class: 'app'});
  const menu = h('button', {type: 'button', 'aria-label': t('openMenu'), 'aria-expanded': 'false',
    'aria-controls': 'portal-nav', on: {click: () => toggleDrawer(true)}}, icon('menu'));
  const side = sidebar(() => toggleDrawer(false));
  side.id = 'portal-nav';
  function toggleDrawer(open) {
    app.classList.toggle('drawer', open);
    menu.setAttribute('aria-expanded', String(open));
    if (open) side.querySelector('a,button')?.focus({preventScroll: true});
    else if (menu.offsetWidth) menu.focus({preventScroll: true});
  }
  app.addEventListener('keydown', event => {
    if (event.key === 'Escape' && app.classList.contains('drawer')) toggleDrawer(false);
  });
  app.addEventListener('focusin', event => {
    if (app.classList.contains('drawer') && !side.contains(event.target)) {
      app.classList.remove('drawer');
      menu.setAttribute('aria-expanded', 'false');
    }
  });
  app.append(side, h('div', {class: 'scrim', on: {click: () => toggleDrawer(false)}}),
    h('div', {class: 'main-wrap'},
      h('header', {class: 'mobilebar stars'},
        menu,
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
  } else {
    nav.append(item('#/home', 'home', t('navMyChildren'), home));
    nav.append(h('div', {class: 'nav-label', text: t('navChildren')}));
    for (const l of myLearners()) nav.append(item('#/student/' + l.id, 'user', l.nickname, page === 'student' && id === l.id));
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
    h('button', {type: 'button', class: 'nav-item', on: {click: () => { setTheme(isDark() ? 'light' : 'dark'); render(); }}}, icon(isDark() ? 'sun' : 'moon'), isDark() ? t('themeLight') : t('themeDark')),
    h('button', {type: 'button', class: 'nav-item desktop-refresh', on: {click: e => busy(e.currentTarget, () => refreshAll(t('refreshed')))}}, icon('refresh'), h('span', {text: t('refresh')})),
    h('div', {class: 'side-user'}, avatar(state.username || '?'), h('div', null, h('strong', {text: state.username}), h('small', {text: roleLabel(state.role)})),
      h('button', {type: 'button', title: t('signOut'), 'aria-label': t('signOut'), on: {click: e => busy(e.currentTarget, signOut)}}, icon('logout'), t('signOut')))));
  return side;
}
const roleLabel = role => role === 'teacher' ? t('roleTeacher') : role === 'parent' ? t('roleParent') : role === 'both' ? t('roleBoth') : t('roleUnset');
function disclosure(label, ...content) {
  return h('details', {class: 'more-info'}, h('summary', {text: label}), content);
}
function reportPeriod() {
  const custom = typeof period !== 'number';
  const options = [7, 30, 90].map(n => [String(n), t('lastDays', {n})]);
  if (custom) options.push(['current', rangeText(period)]);
  options.push(['choose', t('chooseDates')]);
  const initial = custom ? 'current' : String(period);
  const control = select(options, initial, {'aria-label': t('period')});
  control.addEventListener('change', () => {
    if (control.value === 'choose') { control.value = initial; openRangePicker(); }
    else if (control.value !== 'current') setPeriod(Number(control.value));
  });
  return h('div', {class: 'report-period'}, control);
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
  const reveal = h('button', {type: 'button', class: 'btn secondary sm', text: t('showPassword')});
  reveal.addEventListener('click', () => {
    password.type = password.type === 'password' ? 'text' : 'password';
    reveal.textContent = t(password.type === 'text' ? 'hidePassword' : 'showPassword');
  });
  const attest = h('input', {type: 'checkbox', required: signup});
  const roles = h('div', {class: 'choice-cards'});
  const drawRoles = () => roles.replaceChildren(...[['teacher', 'users', t('roleTeacher'), t('roleTeacherHint')], ['parent', 'user', t('roleParent'), t('roleParentHint')], ['both', 'layers', t('roleBoth'), t('roleBothHint')]]
    .map(([value, iconName, label, hint]) => h('button', {type: 'button', class: 'choice', 'aria-pressed': String(signupRole === value), on: {click: () => { signupRole = value; drawRoles(); }}}, icon(iconName), h('strong', {text: label}), h('small', {text: hint}))));
  drawRoles();
  const submit = h('button', {type: 'submit', class: 'btn primary', text: signup ? t('createAccount') : recover ? t('sendResetLink') : reset ? t('savePassword') : t('signIn')});
  const invited = pendingClaim() && !reset ? h('div', {class: 'note gold'}, icon('mail'), h('span', null, signup ? t('inviteBannerSignup') : t('inviteBannerLogin'))) : null;
  const form = h('form', {class: 'form', novalidate: false},
    reset ? null : field(signup ? t('username') : t('usernameOrEmail'), login, signup ? t('usernameRule') : null),
    signup ? field(t('adultEmail'), email) : null,
    recover ? null : h('div', {class: 'auth-password'},
      field(reset ? t('newPassword') : t('password'), password, signup || reset ? t('passwordRule') : null), reveal),
    signup && !pendingClaim() ? h('div', {class: 'field'}, h('span', {text: t('iAmA')}), roles) : null,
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
    const result = await gateway({action: 'signup', username: login, email, password, parentAccepted: 'yes', portal: true, role: pendingClaim() ? 'parent' : signupRole});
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
// creates an account. Always check the signed-in identity before transferring ownership.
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
  const account = state;
  if (!await confirmDialog(t('confirmLink', {user: state.username}), {confirmLabel: t('linkChild'), danger: false})) return false;
  if (state !== account) return false;
  try {
    const learner = await rpc('claim_learner', {code});
    // A teacher can also be a parent. Keep their groups available after accepting.
    if (!state.role || state.role === 'teacher') {
      await rpc('set_portal_role', {choice: state.role ? 'both' : 'parent'}).catch(error => toast(error.message, true));
    }
    invalidate(); await loadState();
    view = 'parent'; store.set('starfall.view', view);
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
  const head = pageHead({title: t('yourClasses'), actions: classes.length ? [reportPeriod(),
    h('button', {type: 'button', class: 'btn secondary', on: {click: openCreateClass}}, icon('plus'), t('newClass'))] : null});
  if (!classes.length) return [head, emptyState(t('noClassesTitle'), t('noClassesText'),
    h('button', {type: 'button', class: 'btn primary', on: {click: openCreateClass}}, icon('plus'), t('createFirstClass')))];
  return [head, later(async () => {
    const data = await Promise.all(classes.map(async c => {
      try { return {c, o: await getOverview(c.id)}; }
      catch { return {c, o: null}; }
    }));
    return h('div', {class: 'group-list'}, data.map(({c, o}) => classCard(c, o)));
  })];
}
function classCard(c, o) {
  const link = '#/class/' + c.id;
  const students = o?.students || [];
  const first = students.reduce((n, s) => n + s.first, 0), correct = students.reduce((n, s) => n + s.first_correct, 0);
  const participation = first ? t('answeredCount', {n: students.filter(s => s.first > 0).length, total: students.length}) : t('nStudents', {n: c.size});
  return h('section', {class: 'card group-row'},
    h('a', {class: 'group-title', href: link}, h('span', {class: 'dot aqua'}, icon('users')),
      h('div', null, h('h3', {text: c.name}), h('span', {class: 'small muted', text: participation}))),
    h('div', {class: 'group-result'}, !o ? t('loadGroupFailed') : !students.length ? t('noStudentsTitle') :
      first ? [h('span', {class: 'small muted', text: t('kpiFirstTry') + ' · ' + correct + ' / ' + first}), first < minPractice ? t('earlyTopic') : meter(pct(correct, first))] : t('noAnswersPeriod')),
    h('div', {class: 'row'}, h('a', {class: 'btn secondary', href: link, text: t('openGroup')}),
      students.length ? sendButton({room: c.id}) : null));
}
function attentionList(items, showClass) {
  if (!items.length) return h('div', {class: 'empty small'}, icon('check'), t('nobodyNeedsAttention'));
  const ordered = [...items].sort((a, b) => Number(b.reasons.some(r => r.kind === 'bad')) - Number(a.reasons.some(r => r.kind === 'bad')));
  const list = rows => h('div', {class: 'list follow-up'}, rows.map(({s, reasons}) => h('div', {class: 'list-row'},
    avatar(s.nickname), h('div', {class: 'grow'}, h('strong', {text: s.nickname}), showClass && s.room ? h('small', {class: 'muted', text: ' · ' + s.room.name}) : null,
      h('div', {class: 'chips', style: 'margin-top:4px'}, reasons.slice(0, 1).map(r => badge(r.text, r.kind)))),
    h('a', {class: 'btn ghost sm', href: '#/student/' + s.id, text: t('viewReport')}))));
  return [list(ordered.slice(0, 5)), ordered.length > 5 ?
    disclosure(t('moreStudents', {n: ordered.length - 5}), list(ordered.slice(5))) : null];
}

// ---------- Class pages ----------
function pageClass(id, tab) {
  const c = findClass(id);
  if (!c || !c.owner) return notFound();
  const actions = [tab !== 'settings' && tab !== 'work' ? reportPeriod() : null,
    c.size && (tab === 'overview' || tab === 'work') ? sendButton({room: id}) : null];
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
function practiceBreakdown(total, correct, independent) {
  const split = firstTryBreakdown(total, correct, independent);
  if (!split) return null;
  const counts = [['splitIndependent', split.independent], ['splitOther', split.other], ['splitWrong', split.incorrect]];
  return h('div', {class: 'practice-summary'},
    h('div', {class: 'practice-counts'}, counts.map(([key, n]) =>
      h('span', null, h('strong', {text: num(n)}), ' ', t(key)))),
    h('p', {class: 'small', text: [total < minPractice ? t('shortSample', {n: total}) : t('firstTrySplit', {n: num(total)}),
      split.other ? t('splitNote') : ''].filter(Boolean).join(' · ')}));
}
function classOverview(c, o) {
  if (!o.students.length) return inviteCard(c);
  const students = o.students;
  const first = students.reduce((n, s) => n + s.first, 0);
  const display = count => first && first < minPractice ? scoreText(count, first) : fmtPct(pct(count, first));
  const correct = students.reduce((n, s) => n + s.first_correct, 0);
  const independent = students.reduce((n, s) => n + s.independent, 0);
  const flagged = students.map(s => ({s, reasons: attentionReasons(s)})).filter(x => x.reasons.length);
  const names = Object.fromEntries(students.map(s => [s.id, s.nickname]));
  return [
    h('div', {class: 'report-strip'},
      summaryValue(t('practised'), students.filter(s => s.first > 0).length + ' / ' + students.length),
      summaryValue(t('kpiFirstTry'), display(correct)),
      summaryValue(t('kpiIndependent'), display(independent))),
    practiceBreakdown(first, correct, independent),
    h('div', {class: 'cols'},
      card(t('followUp'), null, attentionList(flagged)),
      card(t('nextStep'), null, classRecoView(c, o, names))),
    first ? disclosure(t('classBreakdown'), card(t('topicMap'), t('topicMapLead'), heatmap(o)),
      card(t('byOperation'), t('byOperationLead'), operationsView(o.operations))) : null,
    weeklyBoard(c)];
}
function weeklyBoard(c) {
  const box = h('div', {'aria-live': 'polite'});
  const section = disclosure(t('classBoard'), h('p', {class: 'small', text: t('classBoardLead')}), box);
  section.addEventListener('toggle', () => {
    if (!section.open) return;
    box.replaceChildren(later(async () => {
      const {rows} = await rpc('class_board', {room: c.id, topic: 0, difficulty: 0});
      if (!rows.length) return h('p', {text: t('noScoresYet')});
      let rank = 0;
      return h('div', {class: 'list'}, rows.map((row, i) => {
        if (!i || row.points !== rows[i - 1].points) rank = i + 1;
        return h('div', {class: 'list-row'}, h('span', {text: rank + '.'}),
          h('strong', {class: 'grow', text: row.nickname}),
          h('span', {text: t('points') + ' ' + num(row.points)}));
      }));
    }));
  });
  return section;
}
function summaryValue(label, value) {
  return h('div', null, h('span', {text: label}), h('strong', {text: value}));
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
    const ready = readyLearners(o.skills);
    if (ready) return h('div', {class: 'reco'}, h('h4', null, t('classReady')),
      h('p', {text: t('classReadyText', {skill: topicName(ready.topic), from: levelName(0), to: levelName(1)})}),
      h('div', {class: 'chips'}, ready.members.map(id => badge(names[id] || '?'))),
      h('div', {class: 'row'}, topicSendButton({room: c.id, members: ready.members, topic: ready.topic, difficulty: 1})));
    return h('div', {class: 'empty small', text: o.skills.some(s => s.first >= minPractice) ? t('noRecoGood') : t('noRecoYet')});
  }
  const suggestions = recos.map(r => h('div', {class: 'reco'},
    h('h4', null, skillName(r.topic, r.difficulty)),
    h('p', {text: t('recoClassText', {n: r.struggling.length, total: r.assessed})}),
    h('p', {class: 'sample-rule', text: t('nextStepLead')}),
    h('div', {class: 'chips'}, r.struggling.map(id => {
      const row = o.skills.find(x => x.learner === id && x.topic === r.topic && x.difficulty === r.difficulty);
      return badge((names[id] || '?') + ' · ' + row.independent_correct + ' / ' + row.first);
    })),
    h('div', {class: 'row'},
      topicSendButton({room: c.id, members: r.struggling, topic: r.topic, difficulty: r.difficulty}),
      GROUPS_ENABLED && h('button', {type: 'button', class: 'btn ghost sm', on: {click: () => openGroupModal({room: c.id, members: r.struggling, name: t('groupNameSuggestion', {skill: topicName(r.topic)})})}}, icon('layers'), t('saveAsGroup')))));
  return [suggestions[0], suggestions.length > 1 ? disclosure(t('moreSuggestions'), suggestions.slice(1)) : null];
}
function operationsView(rows) {
  const totals = {};
  for (const r of rows) { const e = totals[r.op] ||= {first: 0, correct: 0}; e.first += Number(r.first ?? r.questions); e.correct += Number(r.first_correct); }
  const list = ['+', '-', '*', '/'].filter(op => totals[op]?.first);
  if (!list.length) return h('div', {class: 'empty small', text: t('noAnswersYet')});
  return h('div', {class: 'op-list'}, list.map(op => {
    const value = pct(totals[op].correct, totals[op].first);
    return h('div', {class: 'op'}, h('span', {class: 'sym', text: OPS[op]}), h('div', null,
      h('div', {class: 'top'}, h('strong', {text: t('op' + {'+': 'Add', '-': 'Sub', '*': 'Mul', '/': 'Div'}[op])}), h('span', {text: t('correctOf', {c: totals[op].correct, n: totals[op].first})})),
      totals[op].first < minPractice ? h('small', {text: t('earlyTopic')}) : meter(value)));
  }));
}
function heatmap(o) {
  const topics = practiceTopics(o.skills).map(row => row.topic);
  if (!topics.length) return h('div', {class: 'empty small', text: t('noAnswersYet')});
  const cellData = practiceBy(o.skills.map(row => ({...row, cell: row.learner + ':' + row.topic})), 'cell');
  const grid = h('div', {class: 'heat', role: 'region', tabindex: '0', 'aria-label': t('topicMap'),
    style: `grid-template-columns:minmax(90px,130px) repeat(${topics.length},minmax(100px,1fr))`});
  grid.append(h('span', {class: 'h-name', text: t('colStudent')}), ...topics.map(topic => h('span', {class: 'h-col', text: topicName(topic), title: topicName(topic)})));
  for (const s of o.students) {
    grid.append(h('a', {class: 'h-name', href: '#/student/' + s.id, text: s.nickname}));
    for (const topic of topics) {
      const e = cellData.get(s.id + ':' + topic);
      const known = e?.first && e.independent_correct != null;
      const value = known && e.first >= minPractice ? pct(e.independent_correct, e.first) : null;
      const label = !known ? '—' : value == null ? t('earlyTopic') : fmtPct(value);
      grid.append(h('span', {class: 'cell ' + tone(value), title: s.nickname + ' · ' + topicName(topic)},
        h(value == null ? 'small' : 'strong', {text: label}),
        known ? h('small', {text: e.independent_correct + ' / ' + e.first}) : null));
    }
  }
  return [grid, h('div', {class: 'legend'}, [['bad', '< 50%'], ['warn', '50–69%'], ['ok', '70–84%'], ['good', '85%+'], ['none', t('mapFew')]].map(([k, label]) => h('span', null, h('i', {class: 'cell ' + k, style: 'height:12px;min-width:12px;width:12px'}), label)), h('span', {text: '— ' + t('noData')}))];
}
function scoreText(n, total) {
  if (!total || n == null) return '—';
  return n + ' / ' + total + (total < minPractice ? '' : ' · ' + fmtPct(pct(n, total)));
}
function classStudents(c, o) {
  if (!o.students.length) return inviteCard(c);
  let sortKey = store.get('starfall.sort') || 'nickname', sortDir = sortKey === 'nickname' ? 1 : -1, query = '';
  const selected = new Set();
  const columns = [['nickname', t('colStudent')], ['last_seen', t('colLastPlayed')], ['accuracy', t('kpiFirstTry')], ['independent', t('kpiIndependent')], ['status', t('colStatus')]];
  if (!columns.some(([key]) => key === sortKey)) { sortKey = 'nickname'; sortDir = 1; }
  const value = (s, k) => k === 'accuracy' ? (pct(s.first_correct, s.first) ?? -1) :
    k === 'independent' ? (pct(s.independent, s.first) ?? -1) :
    k === 'last_seen' ? (s.last_seen ? new Date(s.last_seen).getTime() : 0) :
    k === 'status' ? attentionReasons(s).length : s.nickname.toLocaleLowerCase(locale());
  const tableBox = h('div', {class: 'table-wrap student-list'}), bar = h('div', {class: 'selection-bar', hidden: true});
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
    all.disabled = !rows.length;
    all.checked = rows.length > 0 && rows.every(s => selected.has(s.id));
    all.indeterminate = !all.checked && rows.some(s => selected.has(s.id));
    all.addEventListener('change', () => { for (const s of rows) all.checked ? selected.add(s.id) : selected.delete(s.id); draw(); });
    const head = h('tr', null, h('th', null, all), columns.map(([k, label, cls]) => h('th', {class: cls || null, 'aria-sort': sortKey === k ? (sortDir > 0 ? 'ascending' : 'descending') : null},
      h('button', {type: 'button', on: {click: () => { sortDir = sortKey === k ? -sortDir : (k === 'nickname' ? 1 : -1); sortKey = k; store.set('starfall.sort', k); draw(); }}}, label, sortKey === k ? (sortDir > 0 ? ' ↑' : ' ↓') : ''))));
    const body = h('tbody', null, rows.map(s => {
      const box = h('input', {type: 'checkbox', 'aria-label': t('selectStudent', {name: s.nickname})});
      box.checked = selected.has(s.id);
      box.addEventListener('click', e => e.stopPropagation());
      box.addEventListener('change', () => { box.checked ? selected.add(s.id) : selected.delete(s.id); drawBar(); all.checked = rows.every(x => selected.has(x.id)); all.indeterminate = !all.checked && rows.some(x => selected.has(x.id)); });
      const reasons = attentionReasons(s);
      return h('tr', {class: 'clickable', on: {click: () => go('#/student/' + s.id)}},
        h('td', null, box),
        h('td', null, h('div', {class: 'who'}, avatar(s.nickname), h('div', null,
          h('a', {class: 'report-link', href: '#/student/' + s.id, on: {click: e => e.stopPropagation()}, text: s.nickname}),
          accountBadge(findLearner(s.id))))),
        h('td', {'data-label': t('colLastPlayed'), text: relTime(s.last_seen)}),
        h('td', {'data-label': t('kpiFirstTry'), text: scoreText(s.first_correct, s.first)}),
        h('td', {'data-label': t('kpiIndependent'), text: scoreText(s.independent, s.first)}),
        h('td', {class: 'status-cell'}, reasons.length ? badge(reasons[0].text, reasons[0].kind) :
          s.first ? badge(t('onTrack')) : t('noAnswersPeriod')));
    }));
    tableBox.replaceChildren(h('table', null, h('caption', {class: 'sr-only', text: t('tabStudents')}), h('thead', null, head), body),
      !rows.length ? h('p', {class: 'empty small', text: t('noSearchResults')}) : '');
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
  return o.students.length ? sentWork(c, o) : inviteCard(c);
}
// ---------- Sent work ----------
// Everything sent to a group in one list, newest first: question sets and topic assignments, each with
// who gets it, progress, a status and its own actions. With learner, only the work that learner gets,
// counted for them alone. A topic assignment that is over shows its result and a next step.
function sentWork(c, o, {learner = null} = {}) {
  const names = Object.fromEntries(o.students.map(s => [s.id, s.nickname]));
  const today = isoDay(new Date());
  const whoText = learners => learners?.length ? t('nStudents', {n: learners.length}) : t('wholeClass');
  const items = [...o.activities.map(a => ({kind: 'set', a})), ...o.assignments.map(a => ({kind: 'topic', a}))]
    .filter(x => !learner || !x.a.learners?.length || x.a.learners.includes(learner))
    .map(x => {
      const targets = learner ? [learner] : x.a.learners?.length ? x.a.learners : o.students.map(s => s.id);
      const finished = x.kind === 'set' ? targets.filter(id => x.a.results.some(r => r.learner === id && r.answered >= x.a.total)).length
        : targets.filter(id => (x.a.progress.find(p => p.learner === id)?.done || 0) >= x.a.target).length;
      const status = x.kind === 'set' && x.a.archived ? 'archived' :
        targets.length && finished === targets.length ? 'done' :
        x.a.due_on && x.a.due_on < today ? 'ended' : 'live';
      const started = x.kind === 'set' ? x.a.results.some(r => targets.includes(r.learner) && r.answered > 0)
        : x.a.progress.some(p => targets.includes(p.learner) && p.done > 0);
      return {...x, targets, finished, started, status};
    })
    .sort((x, y) => String(y.a.created_at).localeCompare(String(x.a.created_at)));
  const filters = [['all', t('filterAll', {n: items.length})]];
  for (const [status, key] of [['live', 'statusOpen'], ['done', 'done'], ['ended', 'dueDone'], ['archived', 'archived']]) {
    const n = items.filter(x => x.status === status).length;
    if (n) filters.push([status, t(key) + ' (' + n + ')']);
  }
  let filter = 'all', shown = 10;
  const listBox = h('div', {class: 'list sent-list'}), more = h('div', {class: 'row', style: 'justify-content:center'});
  const again = x => openSendModal(x.kind === 'set'
    ? {room: c.id, members: learner ? [learner] : x.a.learners, learner, mode: 'set', topic: inferSetTopic(x.a.questions), questions: x.a.questions, title: x.a.title}
    : {room: c.id, members: learner ? [learner] : x.a.learners, learner, mode: 'topic', amount: x.a.target, topic: x.a.topic, difficulty: x.a.difficulty});
  const statusBadge = x => x.status === 'done' ? badge(t('done'), 'good', 'check') : x.status === 'archived' ? badge(t('archived'))
    : x.status === 'ended' ? badge(t('dueDone')) : badge(t(x.started ? 'statusStarted' : 'statusLive'), 'info');
  const row = x => {
    const a = x.a, set = x.kind === 'set';
    const progress = h('div', {class: 'meter', style: 'flex:1;min-width:140px;max-width:320px'}, h('div', {class: 'bar good'}, h('i', {style: `width:${pct(x.finished, x.targets.length) || 0}%`})), h('b', {text: t('finishedCount', {n: x.finished, total: x.targets.length})}));
    const done = set ? a.results.filter(r => r.answered >= a.total && x.targets.includes(r.learner)) : [];
    const avg = done.length ? Math.round(done.reduce((n, r) => n + r.correct, 0) / done.length * 10) / 10 : null;
    const detail = set
      ? [stackOnPhone(h('table', {class: 'table-plain'}, h('thead', null, h('tr', null, h('th', {text: t('colStudent')}), h('th', {text: t('colBestScore')}), h('th', {class: 'num', text: t('colTries')}), h('th', {text: t('colLastPlayed')}), h('th', {text: ''}))),
          h('tbody', null, x.targets.map(id => { const r = a.results.find(y => y.learner === id); return h('tr', null, h('td', {text: names[id] || '?'}),
            h('td', null, r ? r.answered < a.total ? t('setIncomplete', {n: r.answered, total: a.total}) : badge(r.correct + ' / ' + a.total, tone(pct(r.correct, a.total))) : h('span', {class: 'faint', text: t('notStarted')})),
            h('td', {class: 'num', text: r ? r.runs : '—'}), h('td', {text: r ? relTime(r.last_seen) : '—'}),
            h('td', {class: 'num'}, r ? h('button', {type: 'button', class: 'btn ghost sm', on: {click: () => openActivityAnswers(a, names, id)}}, t('seeAnswers')) : null)); })))),
        h('div', {class: 'chips', style: 'margin-top:10px'}, a.questions.map((q, i) => badge((i + 1) + '. ' + q.left + ' ' + OPS[q.op] + ' ' + q.right)))]
      : [stackOnPhone(h('table', {class: 'table-plain'},
          h('thead', null, h('tr', null, ['colStudent', 'colAnswered', 'kpiFirstTry', 'kpiIndependent'].map(key => h('th', {text: t(key)})))),
          h('tbody', null, x.targets.map(id => {
            const p = a.progress.find(y => y.learner === id);
            const score = n => !p?.done || n == null ? '—' : n + ' / ' + p.done;
            return h('tr', null,
              h('td', null, learner || !names[id] ? names[id] || '?' : h('a', {class: 'report-link', href: '#/student/' + id, text: names[id]})),
              h('td', {text: p?.done ? p.done + ' / ' + a.target : t('notStarted')}),
              h('td', {text: score(p?.correct)}), h('td', {text: score(p?.independent)}));
          })))),
        a.progress.some(p => p.mistakes && x.targets.includes(p.learner)) ? h('button', {type: 'button', class: 'btn secondary sm', style: 'margin-top:8px', on: {click: () => openAssignmentMistakes(a, names, learner)}}, icon('search'), t('seeWrongAnswers')) : null];
    const actions = h('div', {class: 'row', style: 'gap:6px'},
      set && a.results.length && !learner ? h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => openActivityAnswers(a, names)}}, icon('search'), t('seeAllAnswers')) : null,
      h('button', {type: 'button', class: 'btn secondary sm', on: {click: () => again(x)}}, icon('refresh'), t('sendAgain')),
      learner ? null : set ? (a.archived ? null : h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
        if (!await confirmDialog(t('archiveConfirm'), {confirmLabel: t('archive')})) return;
        await rpc('archive_activity', {activity: a.id}); await refreshAll(t('activityArchived'));
      })}}, t('archive')))
        : h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
          if (!await confirmDialog(t('removeAssignmentConfirm'), {confirmLabel: t('remove')})) return;
          await rpc('remove_assignment', {assignment: a.id}); await refreshAll(t('assignmentRemoved'));
        })}}, t('remove')));
    const results = h('details', {class: 'fold'}, h('summary', {text: t('workDetails')}), detail, actions);
    return h('div', {class: 'list-row sent-row'},
      h('span', {class: 'dot aqua'}, icon(set ? 'book' : 'layers')),
      h('div', {class: 'grow stack', style: 'gap:6px;min-width:0'},
        h('div', {class: 'row', style: 'justify-content:space-between;gap:8px'}, h('strong', {text: set ? a.title : skillName(a.topic, a.difficulty)}), statusBadge(x)),
        h('div', {class: 'small muted', text: [set ? t('questionSetShort') : t('assignTopic'), set ? t('activityMeta', {n: a.total, who: whoText(a.learners), date: dateText(a.created_at)})
          : t(a.due_on ? 'assignmentMeta' : 'assignmentMetaOpen', {n: a.target, who: whoText(a.learners), date: a.due_on && dateText(a.due_on)}),
          set ? (a.due_on ? t('dueOn', {date: dateText(a.due_on)}) : t('noDueDate')) : null].filter(Boolean).join(' · ')}),
        h('div', {class: 'row', style: 'gap:14px'}, progress, avg != null && done.length > 1 ? h('small', {class: 'muted', text: t('avgScore', {score: avg, total: a.total})}) : null),
        results));
  };
  const seg = filters.length > 2 ? segmented(filters, filter,
    value => { filter = value; shown = 10; draw(); }, t('filterBy')) : null;
  function draw() {
    const list = items.filter(x => filter === 'all' || filter === x.status);
    listBox.replaceChildren(...(list.length ? list.slice(0, shown).map(row) : [h('div', {class: 'empty small', text: items.length ? t('noWorkHere') : t('noSentWork')})]));
    more.replaceChildren(list.length > shown ? h('button', {type: 'button', class: 'btn secondary sm', text: t('showMoreWork', {n: Math.min(10, list.length - shown)}), on: {click: () => { shown += 10; draw(); }}}) : '');
  }
  draw();
  return card(t('sentWork'), learner ? t('sentWorkLeadOne') : t('sentWorkLead'), h('div', {class: 'stack'}, seg, listBox, more), null, 'aqua');
}
function classSettings(c, o) {
  return h('div', {class: 'stack group-settings'},
      card(t('classCode'), t('classCodeLead'), codeBox(c.id)),
      disclosure(t('manageStudents'), card(t('roster'), t('rosterLead'), o.students.length ? h('div', {class: 'list'}, o.students.map(s => h('div', {class: 'list-row'}, avatar(s.nickname), h('div', {class: 'grow'}, h('strong', {text: s.nickname}), h('div', {class: 'small muted', text: t('joined', {date: dateText(s.joined_at)})})),
        accountBadge(findLearner(s.id)),
        isManaged(findLearner(s.id)) ? h('a', {class: 'btn secondary sm', href: '#/student/' + s.id + '/account', text: t('tabAccount')})
          : h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, async () => {
          if (!await confirmDialog(t('removeStudentConfirm', {name: s.nickname, room: c.name}), {confirmLabel: t('remove')})) return;
          await rpc('remove_class_member', {room: c.id, learner: s.id}); await refreshAll(t('membershipRemoved'));
        })}}, t('remove'))))) : h('div', {class: 'empty small', text: t('noStudentsText')}))));
}

// ---------- Student page ----------
function pageStudent(id, tab) {
  const l = findLearner(id);
  if (!l) return notFound();
  const room = view === 'teacher' ? teacherClassOf(id) : null;
  const classes = classesOf(id);
  const back = view === 'teacher' && room ? ['#/class/' + room.id + '/students', room.name] : ['#/home', view === 'teacher' ? t('navOverview') : t('navMyChildren')];
  const learning = tab === 'progress' || tab === 'mistakes';
  const actions = learning ? [reportPeriod(),
    canAssign(l, room) ? sendButton({room: room?.id, members: [id], learner: id, canTopic: canAssign(l, room)}) : null] : null;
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
  if (m.assignment) return {key: 'assignment', label: t('ctxAssignment'), detail: skillName(m.topic, m.difficulty) + ' · ' + (m.assignment_due ? t('dueOn', {date: dateText(m.assignment_due)}) : t('noDueDate'))};
  if (m.mode === 'topic') return {key: 'topic', label: t('ctxTopic'), detail: skillName(m.topic, m.difficulty)};
  return {key: 'adventure', label: t('ctxAdventure'), detail: skillName(m.topic, m.difficulty)};
}
// The submitted and the expected answer side by side: the evidence a teacher or parent can check.
function answerPair(fact, value) {
  const parsed = parseFact(fact);
  return [h('td', null, h('code', {text: parsed.text})),
    h('td', {class: 'num'}, value == null ? h('span', {class: 'faint', text: '—'}) : h('span', {class: 'ans bad', text: answerLabel(Number(String(fact).split(':')[0]), value)})),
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
  return later(async () => {
    const log = await getMistakes(l.id);
    if (!log.items.length) return emptyState(t('noMistakesTitle'), t('noMistakesPeriod'));
    const items = log.items;
    const body = h('tbody'), more = h('button', {type: 'button', class: 'btn secondary sm', text: t('olderAnswers')});
    let shown = 0;
    function nextPage() {
      const next = items.slice(shown, shown + 10);
      for (const m of next) {
        const context = mistakeContext(m);
        body.append(h('tr', null, ...answerPair(m.fact, m.value),
          h('td', null, h('span', {text: context.detail || context.label}),
            m.hint || m.model || m.first_try === false ? h('div', {class: 'chips'}, mistakeNotes(m)) : null),
          h('td', {text: dateTimeText(m.seen)})));
      }
      shown += next.length;
      more.hidden = shown >= items.length;
    }
    more.addEventListener('click', nextPage);
    nextPage();
    const table = stackOnPhone(h('table', {class: 'table-plain answers mistakes'},
      h('thead', null, h('tr', null, h('th', {text: t('question')}), h('th', {class: 'num', text: t('givenAnswer')}),
        h('th', {class: 'num', text: t('rightAnswer')}), h('th', {text: t('practiceSource')}), h('th', {text: t('when')}))), body));
    const practise = room ? h('button', {type: 'button', class: 'btn secondary sm', on: {click: () =>
      openSendModal({room: room.id, members: [l.id], learner: l.id, topic: items[0].topic ?? 0,
        difficulty: items[0].difficulty ?? 0, mode: 'mistakes'})}}, icon('book'), t('makeFromMistakes')) : null;
    return card(t('questionsToReview'), t('wrongCount', {n: log.total}),
      [h('div', {class: 'table-scroll'}, table), more,
        log.total > log.shown ? h('p', {class: 'small muted', text: t('showingLatest', {n: log.shown, total: log.total})}) : null], practise);
  });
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
          badge(right + ' / ' + r.answers.length, tone(pct(right, r.answers.length))), r.answers.length < a.total ? h('small', {class: 'muted', text: t('unfinished')}) : null),
          stackOnPhone(h('table', {class: 'table-plain answers'}, h('thead', null, h('tr', null, h('th', {text: '#'}), h('th', {text: t('question')}), h('th', {class: 'num', text: t('givenAnswer')}), h('th', {class: 'num', text: t('rightAnswer')}), h('th', {text: t('answerHelp')}))),
            h('tbody', null, a.questions.map((_, i) => {
              const x = r.answers.find(y => y.stage === i), q = question(i);
              return h('tr', {class: x && !x.correct ? 'wrong' : ''}, h('td', {text: i + 1}), h('td', null, h('code', {text: q.text})),
                h('td', {class: 'num'}, x ? (x.correct ? h('span', {class: 'ans good', text: String(x.value ?? '—')}) : h('span', {class: 'ans bad', text: String(x.value ?? '—')}))
                  : h('span', {class: 'faint', text: t('notAnswered')})),
                h('td', {class: 'num', text: q.answer ?? '—'}), h('td', {text: x?.used_help === true ? t('answerWithHelp') : x?.used_help === false ? t('answerWithoutHelp') : '—'}));
            })))));
      }));
  });
  const byQuestion = () => a.questions.map((_, i) => {
    const q = question(i), wrong = [], tried = new Set();
    for (const r of runs) for (const x of r.answers) if (x.stage === i && targets.includes(r.learner)) { tried.add(r.learner); if (!x.correct) wrong.push({learner: r.learner, value: x.value}); }
    const missed = new Set(wrong.map(w => w.learner));
    return h('div', {class: 'sheet'}, h('div', {class: 'sheet-head'}, h('b', {text: (i + 1) + '.'}), h('code', {text: q.text}), h('span', {class: 'small muted', text: t('answerIs', {n: q.answer})}),
      tried.size ? badge(t('missedBy', {n: missed.size, total: tried.size}), missed.size ? 'bad' : 'good') : h('span', {class: 'faint', text: t('notStarted')})),
      wrong.length ? h('div', {class: 'chips'}, wrong.map(w => h('span', {class: 'badge bad'}, (names[w.learner] || '?') + ': ', h('b', {text: String(w.value ?? '—')})))) : null);
  });
  const draw = () => holder.replaceChildren(...(mode === 'students' ? byStudent() : byQuestion()));
  modal({title: a.title, subtitle: only ? names[only] : t('answerSheetLead'), wide: true, body: h('div', {class: 'stack'},
    only ? null : segmented([['questions', t('byQuestion')], ['students', t('byStudent')]], mode, value => { mode = value; draw(); }, t('show')), holder)});
  getActivityAnswers(a.id).then(data => { runs = data; draw(); }).catch(error => holder.replaceChildren(h('div', {class: 'empty small', text: error.message})));
}
const questionAnswer = q => ({'+': q.left + q.right, '-': q.left - q.right, '*': q.left * q.right, '/': q.right ? q.left / q.right : null}[q.op]);

// Wrong answers on a topic assignment while it was open, grouped by student.
function openAssignmentMistakes(a, names, only = null) {
  const holder = h('div', {class: 'stack'}, h('div', {class: 'skeleton', 'aria-busy': 'true'}, h('i'), h('i')));
  modal({title: skillName(a.topic, a.difficulty), subtitle: a.due_on ? t('assignmentMistakesLead', {date: dateText(a.due_on)}) : t('assignmentMistakesLeadOpen'), wide: true, body: holder});
  getAssignmentMistakes(a.id).then(rows => {
    const groups = new Map();
    for (const m of rows) if (!only || m.learner === only) groups.set(m.learner, [...(groups.get(m.learner) || []), m]);
    if (!groups.size) { holder.replaceChildren(h('div', {class: 'empty small', text: t('noAssignmentMistakes')})); return; }
    holder.replaceChildren(...[...groups].sort((x, y) => y[1].length - x[1].length).map(([id, list]) => h('div', {class: 'sheet'},
      h('div', {class: 'sheet-head'}, avatar(names[id] || '?'), h('strong', {text: names[id] || '?'}), badge(t('nMistakes', {n: list.length}), 'bad'),
        h('a', {class: 'small', href: '#/student/' + id + '/mistakes', text: t('allMistakesLink')})),
      h('div', {class: 'table-scroll'}, stackOnPhone(h('table', {class: 'table-plain answers'}, h('thead', null, h('tr', null, h('th', {text: t('when')}), h('th', {text: t('question')}), h('th', {class: 'num', text: t('givenAnswer')}), h('th', {class: 'num', text: t('rightAnswer')}), h('th', {text: t('notes')}))),
        h('tbody', null, list.map(m => h('tr', null, h('td', {class: 'nowrap', text: dateTimeText(m.seen)}), ...answerPair(m.fact, m.value),
          h('td', null, h('div', {class: 'chips'}, mistakeNotes(m))))))))))));
  }).catch(error => holder.replaceChildren(h('div', {class: 'empty small', text: error.message})));
}
// Keep the current report readable even if the earlier period cannot be retrieved.
function topicResults(learner, report) {
  const skills = report.skills.filter(row => row.questions > 0).sort((a, b) =>
    practiceOrder.indexOf(a.topic) - practiceOrder.indexOf(b.topic) || a.difficulty - b.difficulty);
  if (!skills.length) return null;
  const selected = period;
  const range = previousPeriod(selected, report.since);
  const detail = h('div', {class: 'topic-progress'});
  const section = disclosure(t('topicDetailsLabel'), detail);
  const renderRows = (previous, note) => {
    const changes = skills.map(row => compareSkill(row,
      previous?.find(x => x.topic === row.topic && x.difficulty === row.difficulty)));
    const hasChanges = changes.some(Boolean);
    const headers = [t('topic'), t('kpiFirstTry'), t('kpiIndependent')];
    if (hasChanges) headers.push(t('compareHeading'));
    const rows = skills.map((row, i) => {
      const result = changes[i];
      const label = !result ? '—' : !result.change ? t('compareSame')
        : t(result.change > 0 ? 'compareUp' : 'compareDown', {p: result.before});
      return h('tr', null,
        h('td', {text: skillName(row.topic, row.difficulty)}),
        h('td', {text: scoreText(row.first_correct, row.questions)}),
        h('td', {text: scoreText(row.independent_correct, row.questions)}),
        hasChanges ? h('td', {text: label}) : null);
    });
    detail.replaceChildren(h('p', {class: 'small', text: previous && !hasChanges ? t('compareNone') : note}),
      h('div', {class: 'table-wrap'}, stackOnPhone(h('table', null,
        h('thead', null, h('tr', null, headers.map(text => h('th', {text})))), h('tbody', null, rows)))));
  };
  if (!skills.some(row => row.questions >= minPractice)) {
    renderRows(null, t('fewTopicTries'));
    return section;
  }
  const version = renderVersion;
  let loaded = false;
  section.addEventListener('toggle', async () => {
    if (!section.open || loaded || version !== renderVersion) return;
    loaded = true;
    renderRows(null, t('loading'));
    try {
      if (!range) throw Error('Missing report dates');
      const previous = await getPreviousReport(learner, range);
      if (version !== renderVersion) return;
      const note = typeof selected === 'number' ? t('compareLead', {n: selected})
        : t('compareDates', {dates: rangeText({from: isoDay(new Date(range.since)), to: isoDay(dayDate(selected.from, -1))})});
      renderRows(previous.skills, note);
    } catch {
      loaded = false;
      if (version === renderVersion) renderRows(null, t('compareUnavailable'));
    }
  });
  return section;
}
function practiceSummary(report) {
  // Both figures use the same set of first attempts in ordinary game practice.
  const total = report.skills.reduce((sum, skill) => sum + skill.questions, 0);
  const correct = report.skills.reduce((sum, skill) => sum + skill.first_correct, 0);
  const display = count => total ? num(count) + ' / ' + num(total) : '—';
  return {independent: display(report.independent), correct: display(correct), total, firstCorrect: correct};
}
function studentProgress(l, r, room) {
  const practice = practiceSummary(r);
  const hasPlay = practice.total > 0;
  const top = hasPlay ? h('div', {class: 'report-strip'},
    summaryValue(t('kpiFirstTry'), practice.correct),
    summaryValue(t('kpiIndependent'), practice.independent),
    summaryValue(t('kpiLastPlayed'), relTime(r.last_seen))) : h('p', {class: 'note', text: t('noPracticePeriod')});
  const queue = queueCard(l);
  const sent = room ? disclosure(t('workHistory'), later(async () => sentWork(room, await getOverview(room.id), {learner: l.id}))) : null;
  const reco = learnerRecommendation(r);
  const recoView = reco ? h('div', {class: 'reco'}, h('h4', null, skillName(reco.topic, reco.difficulty)),
    h('p', {text: reco.kind === 'weak' ? t('recoLearnerWeak', {p: reco.accuracy, n: reco.questions}) : reco.kind === 'repeat' ? t('recoLearnerRepeat') : t('recoLearnerReady', {from: levelName(reco.from)})}),
    h('div', {class: 'row'},
      canAssign(l, room) || room ? topicSendButton({room: room?.id, members: [l.id], learner: l.id, canTopic: canAssign(l, room), topic: reco.topic, difficulty: reco.difficulty}) : null))
    : h('div', {class: 'empty small', text: r.skills.some(s => s.questions >= minPractice) ? t('noRecoGood') : t('noRecoYet')});
  const topics = topicResults(l.id, r);
  const runs = r.runs.length ? disclosure(t('activityRuns'),
    h('div', {class: 'card list'}, r.runs.map(x => h('div', {class: 'list-row'},
      h('span', {class: 'grow'}, h('strong', {text: x.title}), h('div', {class: 'small muted', text: dateTimeText(x.last_seen)})),
      x.answered < x.total ? badge(t('inProgress'), 'warn') : null, h('span', {text: x.correct + ' / ' + x.answered}))))) : null;
  return [top, practiceBreakdown(practice.total, practice.firstCorrect, r.independent),
    h('div', {class: 'cols'}, hasPlay ? card(t('nextStep'), null, recoView) : null, queue),
    topics, sent, runs];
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
// Changes on an individual report must never withdraw work from classmates.
function queueCard(learner) {
  return later(async () => {
    const [view] = await rpc('learner_queues', {members: [learner.id]});
    if (!view) throw Error(t('workLoadError'));
    const items = view.items.filter(queueLeft);
    const row = item => h('div', {class: 'list-row'},
      h('div', {class: 'grow'}, h('strong', {text: queueName(item)}),
        h('div', {class: 'small muted', text: [t('queueLeft', {n: queueLeft(item)}),
          item.ends_on ? t('queueDue', {date: dateText(item.ends_on)}) : null,
          item.mine ? t('queueYou') : item.teacher].filter(Boolean).join(' · ')})),
      item.mine ? h('button', {type: 'button', class: 'btn ghost sm', on: {click: e => busy(e.currentTarget, async () => {
        if (!await confirmDialog(t('removeForOne', {name: learner.nickname, work: queueName(item)}), {confirmLabel: t('remove')})) return;
        await rpc('withdraw_work', {kind: item.kind, work: item.id, members: [learner.id]});
        await refreshAll(t('assignmentRemoved'));
      })}}, t('remove')) : null);
    return card(t('upNext'), null, items.length ? h('div', {class: 'list'}, row(items[0]),
      items.length > 1 ? disclosure(t('remainingWork', {n: items.length - 1}), items.slice(1).map(row)) : null)
      : h('p', {text: t('nothingWaiting')}));
  });
}

// ---------- Parent pages ----------
function pageParentHome() {
  const learners = myLearners();
  const add = h('button', {type: 'button', class: learners.length ? 'btn secondary' : 'btn primary', on: {click: () => openAddChild()}}, icon('plus'), t('addChild'));
  const head = pageHead({title: t('navMyChildren'), actions: learners.length ? [reportPeriod(), add] : null});
  if (!learners.length) return [head, emptyState(t('noChildrenTitle'), t('noChildrenText'), add)];
  const waiting = rpc('learner_queues', {members: learners.map(l => l.id)})
    .then(rows => new Map(rows.map(row => [row.learner, row]))).catch(() => null);
  return [head, h('div', {class: 'child-list'}, learners.map(l => {
    const href = '#/student/' + l.id;
    return h('section', {class: 'card child-card'},
      h('div', {class: 'who'}, avatar(l.nickname, 'lg'), h('div', null, h('h2', {text: l.nickname}),
        h('span', {class: 'small muted', text: classesOf(l.id).map(c => c.name).join(', ') || t('noClassYet')}))),
      later(async () => {
        const r = await getReport(l.id);
        const practice = practiceSummary(r);
        return practice.total ? h('div', {class: 'child-result'}, summaryValue(t('kpiIndependent'), practice.independent),
          summaryValue(t('kpiLastPlayed'), relTime(r.last_seen))) : h('p', {text: t('noPracticePeriod')});
      }),
      later(async () => {
        const queue = (await waiting)?.get(l.id);
        if (!queue) return h('p', {class: 'small', text: t('workLoadError')});
        const item = queue.items.find(queueLeft);
        return item ? h('p', {class: 'practice-line'}, h('strong', {text: t('upNext')}), h('span', {text: [queueName(item), t('queueLeft', {n: queueLeft(item)}), item.ends_on && t('queueDue', {date: dateText(item.ends_on)})].filter(Boolean).join(' · ')})) : h('p', {class: 'small', text: t('nothingWaiting')});
      }),
      h('div', {class: 'row'}, h('a', {class: 'btn primary', href, text: t('seeProgress')}),
        h('a', {class: 'btn secondary', href: href + '/access', text: t(l.login ? 'gameLogin' : 'setUpLogin')}),
        h('a', {class: 'btn ghost', href: href + '/classes', text: t(classesOf(l.id).length ? 'tabChildClasses' : 'joinClassTitle')})));
  }))];
}
function joinClassCard(learner) {
  const code = h('input', {maxlength: 36, placeholder: t('pasteCode'), required: true, autocomplete: 'off'});
  const submit = h('button', {type: 'submit', class: 'btn primary', text: t('joinClass')});
  const form = h('form', {class: 'form'}, field(t('classCode'), code), h('div', null, submit));
  form.addEventListener('submit', e => { e.preventDefault(); busy(submit, async () => {
    const value = code.value.trim();
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) throw Error(t('fullCodeNeeded'));
    await rpc('join_class', {learner: learner.id, code: value});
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
  return h('div', {class: 'stack group-settings'},
    h('div', {class: 'stack'},
      card(t('studentSignIn'), t('studentSignInLead'), loginForm),
      card(t('shareTitle'), t('shareLead'), h('div', {class: 'stack'}, shareForm, accesses.length ? h('div', {class: 'list'}, accesses.map(a => h('div', {class: 'list-row'}, avatar(a.username), h('div', {class: 'grow'}, h('strong', {text: a.username}), h('div', {class: 'small muted', text: a.kind === 'teacher' ? t('roleTeacher') : t('roleParent')})),
        h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, async () => {
          if (!await confirmDialog(t('removeAccessConfirm', {name: a.username}), {confirmLabel: t('remove')})) return;
          await rpc('revoke_adult', {learner: l.id, adult: a.adult}); await refreshAll(t('accessRemoved'));
        })}}, t('removeAccess'))))) : h('p', {class: 'small', text: t('noSharesYet')})))),
    card(t('privacyTitle'), null, h('div', {class: 'stack'},
        h('div', {class: 'toggle-row'}, h('div', null, h('strong', {text: t('comparisons')}), h('p', {text: t('comparisonsLead')})),
          toggle(l.comparisons, async value => { await rpc('set_comparisons', {learner: l.id, enabled: value}); await refreshAll(t('saved')); }, t('comparisons'))))));
}
function childClasses(l) {
  const classes = classesOf(l.id);
  return h('div', {class: 'cols'},
    joinClassCard(l),
    classes.length ? h('div', {class: 'stack'}, classes.map(c => classForChild(l, c))) : null);
}
function classForChild(l, c) {
  return card(c.name, t('teacherIs', {name: c.teacher}), weeklyBoard(c),
    h('button', {type: 'button', class: 'btn danger sm', on: {click: e => busy(e.currentTarget, async () => {
      if (!await confirmDialog(t('leaveClassConfirm', {name: l.nickname, room: c.name}), {confirmLabel: t('leaveClass')})) return;
      await rpc('leave_class', {room: c.id, learner: l.id}); await refreshAll(t('membershipRemoved'));
    })}}, icon('door'), t('leaveClass')));
}

// ---------- Settings ----------
function pageSettings() {
  const setting = (key, options, current, onChange) => h('div', {class: 'field'},
    h('span', {text: t(key)}), segmented(options, current, onChange, t(key)));
  return [...pageHead({title: t('navSettings'), subtitle: t('settingsLead')}),
    h('div', {class: 'cols'}, h('div', {class: 'stack'},
      card(t('yourRole'), t('yourRoleLead'), h('div', {class: 'stack'}, h('p', {style: 'color:var(--ink)'}, t('currentRole') + ': ', h('strong', {text: roleLabel(state.role)})),
        h('div', null, h('button', {type: 'button', class: 'btn secondary', on: {click: () => chooseRole(false)}}, icon('edit'), t('changeRole'))))),
      card(t('appearance'), null, h('div', {class: 'stack'},
        setting('language', [['tr', 'Türkçe'], ['en', 'English']], lang, value => { setLang(value); render(); }),
        setting('theme', [['light', t('themeLight')], ['dark', t('themeDark')], ['system', t('themeSystem')]], themeChoice, value => { setTheme(value); render(); })))),
    card(t('account'), null, h('div', {class: 'stack'}, h('div', {class: 'who'}, avatar(state.username, 'lg'), h('div', null, h('strong', {text: state.username}), h('small', {text: roleLabel(state.role)}))),
      h('p', {class: 'small', text: t('accountLead')}),
      h('div', {class: 'row'},
        h('button', {type: 'button', class: 'btn danger', on: {click: e => busy(e.currentTarget, signOut)}}, icon('logout'), t('signOut'))))))];
}
function notFound() { return emptyState(t('notFoundTitle'), t('notFoundText'), h('a', {class: 'btn primary', href: '#/home', text: t('backHome')})); }

// ---------- Dialogs: classes and learners ----------
function openCreateClass() {
  const name = h('input', {maxlength: 60, placeholder: t('classNamePlaceholder'), required: true});
  const addStudents = h('input', {type: 'checkbox'});
  modal({title: t('newClass'), subtitle: t('newClassLead'), body: [field(t('className'), name),
    h('label', {class: 'check'}, addStudents, t('addAfterCreate'))], actions: [{label: t('cancel')}, {label: t('createClass'), kind: 'primary', run: async () => {
    if (!name.value.trim()) throw Error(t('nameRequired'));
    const room = await rpc('create_class', {name: name.value.trim()});
    if (state.role === 'parent') { await rpc('set_portal_role', {choice: 'both'}); }
    invalidate(); await loadState(); view = 'teacher'; store.set('starfall.view', 'teacher');
    go('#/class/' + room + '/students'); toast(t('classCreated'));
    if (addStudents.checked) openCreateStudents(room);
  }}]});
  name.focus();
}
function openAddChild(start = 'code') {
  let mode = start === 'code' ? 'code' : 'new';
  const name = h('input', {maxlength: 20, required: true});
  const code = h('input', {maxlength: 16, placeholder: 'ABCDE-FGHJK', autocomplete: 'off', spellcheck: 'false', class: 'mono code-input'});
  const pane = h('div');
  const show = () => { pane.replaceChildren(mode === 'new' ? field(t('nickname'), name, t('addChildLead')) : field(t('parentCode'), code, t('parentCodeHint'))); (mode === 'new' ? name : code).focus(); };
  modal({title: t('addChild'), body: [segmented([['code', t('haveParentCode')], ['new', t('newChildProfile')]], mode, value => { mode = value; show(); }, t('addChild')), pane],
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
// The Send assignments dialog. Every send button opens it, filled for where it was pressed. Two
// choices shape the work: the source (a free choice, or their history: only the topics and levels they
// answered, with where they struggle and their mistakes) and the form (a topic assignment the game
// draws questions for, or a question set of exact questions). The sections always come in one order:
// who gets it, where they struggle, topic and level, the due date, the details, then warnings. Who gets
// it, the topic and the due date are shared, so changing the source or the form keeps them; each form
// keeps what was typed. Every form may have a due date, or none.
const SEND_MODES = {topic: ['free', 'topic'], set: ['free', 'set'], mistakes: ['history', 'set'], solved: ['history', 'topic']};
// learner locks the dialog to one learner, as on a student's page; canTopic says whether topic work
// may be set for them; questions and title start a question set, as when one is sent again.
function openSendModal({amount = 10, room = null, members = null, topic = 0, difficulty = 0, mode = 'topic', learner = null, canTopic = true, questions = null, title = ''} = {}) {
  let [source, kind] = SEND_MODES[mode] || SEND_MODES.topic;
  // Mistakes are added to history sets unless unticked; a free set adds them only when ticked, so a set
  // typed or sent again stays as it is.
  const useMistakes = {free: false, history: true};
  let send = null, token = 0, pairs = null, facts = [], summaryFor = null, summary = null;
  const owned = ownedClasses();
  const who = whoPicker({room, members, learner, onChange: () => update()});
  const topicSel = topicSelect(topic), levelSel = levelSelect(difficulty);
  const skills = skillPair(topicSel, levelSel, () => {
    if (kind === 'set') {
      if (source === 'history' && pairs?.size) historySet.ensure();
      else if (source === 'free') freeSet.align();
    }
    warn();
  });
  const topicWork = topicDetails(amount, () => warn());
  const preview = h('div', {class: 'send-preview small', 'aria-live': 'polite'});
  const example = h('p', {class: 'small send-example'});
  const history = h('details', {class: 'send-history'}, h('summary', {text: t('reviewHistory')}));
  history.addEventListener('toggle', () => { if (history.open && source === 'free') update(); });
  let submitting = false;
  // A topic assignment starts with a due date a week ahead and a question set with none, until the adult
  // picks one; then the choice stays for both forms.
  const today = isoDay(new Date()), weekAhead = isoDay(dayDate(today, 7));
  const due = datePicker(kind === 'topic' ? weekAhead : '', {min: today, max: isoDay(dayDate(today, 365)), label: t('dueDate'), optional: true});
  let dueTouched = false;
  due.el.addEventListener('change', () => { dueTouched = true; warn(); });
  const amountSlot = h('div');
  const dueSlot = h('div', {class: 'grid2 send-due'}, amountSlot, field(t('dueDateOptional'), due.el));
  const freeSet = setDetails({skills, onChange: warn, start: questions?.length ? 'given' : (members?.length || topic || difficulty) && SET_TOPICS.includes(topic) ? 'fill' : 'blank', questions, title});
  const historySet = setDetails({skills, onChange: warn, start: 'none', readOnly: true});
  // Why a form cannot be used here, or null when it can.
  const setBlocked = () => !who.room || !owned.some(c => c.id === who.room) ? t(owned.length ? 'setNeedsOwnGroup' : 'setNeedsGroup') : null;
  const kindBlocked = k => k === 'topic' ? (canTopic ? null : t('topicNotAllowed')) : setBlocked();
  const other = k => k === 'topic' ? 'set' : 'topic';
  if (kindBlocked(kind) && !kindBlocked(other(kind))) kind = other(kind);
  const details = () => kind === 'topic' ? topicWork : source === 'free' ? freeSet : historySet;
  // A labelled group of buttons; not a <label>, which would press its first button when clicked.
  const group = (label, control) => h('div', {class: 'field'}, h('span', {text: label}), control);
  const sourceSeg = fillRow(segmented([['free', t('sourceFree')], ['history', t('sourceHistory')]], source, value => { source = value; update(); }, t('sourceLabel')));
  const kindSeg = fillRow(segmented([['topic', t('assignTopic')], ['set', t('questionSetShort')]], kind, value => {
    kind = value;
    if (!dueTouched) due.value = kind === 'topic' ? weekAhead : '';
    update();
  }, t('kindLabel')));
  const head = h('div', {class: 'grid2 send-head'}, group(t('sourceLabel'), sourceSeg), group(t('kindLabel'), kindSeg));
  const lead = h('p', {class: 'small send-lead'});
  const helperSlot = h('div'), mistakesSlot = h('div'), warnSlot = h('div', {class: 'stack', style: 'gap:8px'});
  const detailsSlot = h('div', {class: 'stack', style: 'gap:14px'});
  const skillSlot = h('div', {class: 'grid2 send-skills'}, field(t('topic'), topicSel), field(t('difficulty'), levelSel));
  const mistakesBox = h('input', {type: 'checkbox'});
  mistakesBox.addEventListener('change', () => {
    useMistakes[source] = mistakesBox.checked;
    update();
  });
  const mistakesToggle = h('label', {class: 'check'}, mistakesBox, h('span', {text: t('addMistakes')}));
  // Puts nodes in a slot only when they differ, so a control being clicked keeps its focus.
  const put = (slot, nodes) => { if (nodes.length !== slot.children.length || nodes.some((n, i) => slot.children[i] !== n)) slot.replaceChildren(...nodes); };
  async function update() {
    const my = ++token, reason = kindBlocked(kind);
    [...kindSeg.children].forEach((b, i) => b.classList.toggle('off', Boolean(kindBlocked(['topic', 'set'][i]))));
    options.hidden = !!setBlocked() && source === 'free' && kind === 'topic';
    options.querySelector('summary').textContent = source === 'free' && kind === 'topic' ? t('assignmentOptions') :
      t(source === 'free' ? 'sourceFree' : 'sourceHistory') + ' · ' + t(kind === 'topic' ? 'assignTopic' : 'questionSetShort');
    skillSlot.hidden = dueSlot.hidden = detailsSlot.hidden = Boolean(reason);
    amountSlot.hidden = kind !== 'topic';
    put(amountSlot, kind === 'topic' ? [topicWork.amountField] : []);
    if (send) send.replaceChildren(...(kind === 'topic' ? [t('assign')] : [icon('send'), t('publish')]));
    put(mistakesSlot, kind === 'set' && !reason ? [mistakesToggle] : []);
    mistakesBox.checked = useMistakes[source];
    const needsHistory = source === 'history' || (kind === 'set' && useMistakes.free);
    history.hidden = Boolean(reason) || needsHistory;
    const host = history.hidden ? requiredHistory : history;
    if (helperSlot.parentNode !== host) host.append(helperSlot);
    if (reason) {
      queuesFor = queues = null;
      preview.textContent = example.textContent = '';
      helperSlot.replaceChildren(h('div', {class: 'note'}, icon('info'), h('span', {text: reason})));
      warnSlot.replaceChildren(); if (send) send.disabled = true; return;
    }
    put(detailsSlot, [details().el].flat());
    const ids = who.members();
    if (source === 'free') {
      skills.all(kind === 'set' ? SET_TOPICS : practiceOrder);
      if (kind === 'set') freeSet.align();
      if (kind === 'set' && !needsHistory) { freeSet.setFacts([]); freeSet.refresh(); }
    }
    pairs = null;
    send.disabled = !ids.length || needsHistory;
    warn();
    if (!ids.length || (!needsHistory && !history.open)) {
      helperSlot.replaceChildren();
      return;
    }
    helperSlot.replaceChildren(h('p', {class: 'small muted', text: t('loading')}));
    try {
      const [data, list] = await Promise.all([yearSkills(who.room, learner), yearMistakes(ids)]);
      if (my !== token) return;
      if (summaryFor !== data) { summaryFor = data; summary = solvedSummary(data, () => update()); }
      const found = summary.update(ids, kind === 'set' ? [] : list, source === 'free', kind === 'set');
      // A free set needs only its questions. Keep the full history optional.
      put(helperSlot, source === 'free' && useMistakes.free && kind === 'set'
        ? [h('p', {class: 'small', text: t('matchesOnly')})] : [summary.el]);
      facts = list.map(f => f.fact);
      if (source === 'free') {
        if (needsHistory) { freeSet.setFacts(facts); freeSet.refresh(); }
        send.disabled = false;
        warn();
        return;
      }
      pairs = found;
      skills.limit(pairs);
      historySet.setFacts(useMistakes.history ? facts : []);
      if (kind === 'set') { if (pairs.size) historySet.ensure(); else historySet.clear(); }
      send.disabled = !pairs.size;
      warn();
    } catch (error) {
      if (my === token) helperSlot.replaceChildren(h('p', {class: 'small', text: error.message}),
        h('button', {type: 'button', class: 'btn secondary sm', text: t('retryHistory'), on: {click: update}}));
    }
  }
  // Warnings before sending: the same topic and level already waiting, a queue so long at their recent
  // pace that they may not reach the new work by its due date, and work already waiting from this adult
  // or from another one.
  let queuesFor = null, queues = null;
  async function checkQueues(ids) {
    try {
      const views = await rpc('learner_queues', {members: ids});
      const seen = new Set(views.map(v => v.learner));
      if (views.length === ids.length && ids.every(id => seen.has(id)) && views.every(v => Array.isArray(v.items))) return views;
    } catch { /* Missing queue data must never be treated as an empty queue. */ }
    throw Error(t('queueUnavailable'));
  }
  const examples = new Map();
  function setExample(skill, level) {
    const key = skill + ':' + level;
    if (!examples.has(key)) examples.set(key, makeQuestion(skill, level));
    return examples.get(key);
  }
  async function warn() {
    const ids = !kindBlocked(kind) ? who.members() : [];
    const skill = Number(topicSel.value), level = Number(levelSel.value);
    const topicOnly = kind === 'topic' && !SET_TOPICS.includes(skill);
    kindSeg.children[1].disabled = topicOnly;
    lead.textContent = topicOnly ? t('topicOnly') : t('sendLead_' + source + '_' + kind) + (kind === 'set' ? ' ' + t('setScope') : '');
    const amount = kind === 'topic' ? topicWork.amount() : details().size();
    const available = source !== 'history' || pairs?.size;
    const label = kind === 'topic' ? skillName(skill, level) : t('questionSetShort') + ' · ' + topicName(skill);
    example.hidden = !available || !!kindBlocked(kind);
    const sample = kind === 'set' ? setExample(skill, level) : null;
    example.textContent = example.hidden ? '' : t('sampleQuestion', {q: sample ?
      sample.left + ' ' + OPS[sample.op] + ' ' + sample.right + ' = ?' : puzzleExample(skill, level)});
    preview.textContent = !ids.length ? t('chooseStudents') : !available ? '' :
      kind === 'topic' && !topicWork.valid() ? t('checkAmount') :
      [who.value() === null ? findClass(who.room)?.name + ' · ' + t('targetClass') : nameList(ids.map(id => findLearner(id)?.nickname || '?')), label,
        ids.length === 1 ? t('questionTotal', {n: amount}) : t('sendCounts', {n: ids.length, q: amount}),
        due.value ? t('dueOn', {date: dateText(due.value)}) : t('noDueDate')].filter(Boolean).join(' · ');
    if (!ids.length || !available) { queuesFor = queues = null; warnSlot.replaceChildren(); return; }
    const key = [...ids].sort().join(',');
    if (queuesFor !== key) { queuesFor = key; queues = checkQueues(ids); warnSlot.replaceChildren(); }
    const pending = queues;
    let views;
    try { views = await pending; } catch (error) {
      if (pending === queues) {
        queuesFor = null;
        warnSlot.replaceChildren(h('p', {class: 'note gold', text: error.message}));
      }
      return;
    }
    if (pending !== queues) return;
    const days = due.value ? Math.round((dayDate(due.value) - dayDate(today)) / 86400000) + 1 : 0;
    const same = [], late = [];
    for (const v of views || []) {
      const name = findLearner(v.learner)?.nickname || '?';
      if (kind === 'topic' && v.items.some(i => i.kind === 'topic' && i.topic === skill && i.difficulty === level)) same.push(name);
      if (days && v.pace > 0 && (queueQuestions(v.items) + amount) / v.pace > days) late.push(name);
    }
    const note = text => h('div', {class: 'note gold'}, icon('alert'), h('span', {text}));
    const list = waitingWork(views);
    const waiting = h('details', {class: 'send-history'}, h('summary', {text: t('waitingTitle')}),
      waitingNote(list.filter(e => e.item.mine), true), waitingNote(list.filter(e => !e.item.mine), false));
    warnSlot.replaceChildren(...[
      same.length ? note(t('warnSameTopic', {names: nameList(same)})) : null,
      late.length ? note(t('warnLate', {names: nameList(late)})) : null,
      list.length ? waiting : null].filter(Boolean));
  }
  async function submit() {
    const skill = Number(topicSel.value), level = Number(levelSel.value);
    if (source === 'history' && !pairs?.has(skill + ':' + level)) throw Error(t('solvedOnly'));
    const room = who.room || null, ids = who.members(), members = who.value();
    if (!ids.length) throw Error(t('chooseStudents'));
    const view = room ? '#/class/' + room + '/work' : learner ? '#/student/' + learner : null;
    const [page, currentRoom] = route();
    const switchedGroup = room && page === 'class' && currentRoom !== room;
    const action = view && !switchedGroup && location.hash !== view ? {label: t('seeSentWork'), run: () => { location.hash = view; }} : null;
    if (kind === 'topic' && !topicWork.valid()) { topicWork.focus(); throw Error(t('checkAmount')); }
    if (kind === 'set' && source === 'history' && !details().matches()) throw Error(t('solvedOnly'));
    const work = kind === 'topic' ? {skill, level, amount: topicWork.amount()} :
      {title: details().title(), questions: details().questions()};
    const payload = {room, members, due: due.value || null, ...work};
    const inner = dialog.querySelector('.modal-inner');
    submitting = inner.inert = true;
    try {
      queuesFor = queues = null;
      const views = await checkQueues(ids);
      if (!dialog.open) return false;
      const choice = await confirmWaiting(waitingWork(views), preview.textContent);
      if (!choice) { warn(); return false; }
      payload.first = choice.first;
      try {
        if (choice.remove.length) {
          const removals = choice.remove.map(({item}) => ({kind: item.kind, id: item.id}));
          await rpc('replace_waiting_work', {skill: null, level: null, amount: null, title: null, questions: null,
            ...payload, kind, recipients: ids, removals});
        } else {
          await rpc(kind === 'topic' ? 'assign_practice' : 'publish_activity', payload);
        }
      } catch (error) {
        if (error.message === 'Waiting work changed. Review it and try again.' ||
            error.message === 'The class list changed. Refresh and try again.') throw Error(t('workChanged'));
        if (error.message === t('errOffline') || error.message === t('errUnexpected') || error.status >= 500) {
          throw Error(t('sendUnconfirmed'));
        }
        throw error;
      }
      // A teacher who changed the group in this dialog should see the receiving group's work.
      if (switchedGroup) window.history.replaceState(null, '', view);
      try { await refreshAll(t(kind === 'topic' ? 'assignmentSaved' : 'activityPublished'), action); }
      catch { toast(t('sentRefreshFailed'), true); }
    } finally { submitting = inner.inert = false; }
  }
  const requiredHistory = h('div', {class: 'required-history'});
  const options = disclosure(t('assignmentOptions'), head, lead);
  options.open = source !== 'free' || kind !== 'topic';
  const {dialog} = modal({title: t('sendAssignments'), body: [...[who.el].flat(),
    difficulty === 2 ? h('p', {class: 'note', text: t('oldDifficulty')}) : null, skillSlot, example, dueSlot, options, mistakesSlot, requiredHistory, detailsSlot, warnSlot, history],
    actions: [{label: t('cancel')}, {label: t('assign'), kind: 'primary', run: submit}]});
  dialog.addEventListener('cancel', event => { if (submitting) event.preventDefault(); });
  dialog.querySelector('.modal-foot').prepend(preview);
  dialog.classList.add('tabbed', 'send-dialog');
  send = dialog.querySelector('.modal-foot .btn.primary');
  update();
}
// Work already waiting in the learners' queues, from this adult or from others: for each piece its
// form, topic or title, what is left, its due date and who it waits for, and a question set's questions.
function waitingNote(list, mine) {
  if (!list.length) return null;
  const shown = list.slice(0, 5);
  return h('div', {class: 'note gold'}, icon('alert'), h('div', {class: 'stack', style: 'gap:8px;flex:1;min-width:0'},
    h('strong', {text: t(mine ? 'waitingFromYou' : 'waitingFromOthers')}), ...shown.map(waitingRow),
    list.length > shown.length ? h('small', {class: 'muted', text: t('moreWaiting', {n: list.length - shown.length})}) : null));
}
// The work waiting in the learners' queues. The same work waiting for several learners is one entry,
// with who it waits for and how many of its questions are left in all.
function waitingWork(views) {
  const waiting = new Map();
  for (const v of views || []) for (const i of v.items) if (queueLeft(i)) {
    const e = waiting.get(i.id) || {item: i, names: [], left: 0};
    e.names.push(findLearner(v.learner)?.nickname || '?'); e.left += queueLeft(i);
    waiting.set(i.id, e);
  }
  return [...waiting.values()];
}
// One piece of waiting work: its form, topic or title, what is left, its due date, who it waits for and
// a question set's questions; another adult's work also names that adult.
function remainingLabel(left, students) {
  return t(students > 1 ? 'waitingAcrossStudents' : 'waitingLeft', {n: left, students});
}
function waitingRow({item, names, left}) {
  const meta = [t('queueKind_' + item.kind), item.mine ? null : item.teacher, remainingLabel(left, names.length),
    item.ends_on ? t('dueOn', {date: dateText(item.ends_on)}) : t('noDueDate'), nameList(names)].filter(Boolean).join(' · ');
  return h('div', {class: 'waiting-row'}, h('strong', {text: queueName(item)}), h('div', {class: 'small muted', text: meta}),
    item.kind === 'set' && item.questions?.length ? h('details', {class: 'fold'}, h('summary', {text: t('seeQuestions', {n: item.questions.length})}),
      h('div', {class: 'chips'}, item.questions.map((q, i) => badge((i + 1) + '. ' + q.left + ' ' + OPS[q.op] + ' ' + q.right)))) : null);
}
// Asked before sending when work is already waiting. Each piece is one compact row: an icon for its
// form, its topic or title, and small icon chips for the questions left, the due date and who it waits
// for. The adult's own work has a bin button that marks it to be taken away from these learners; the
// longer explanations sit in the buttons' tooltips. Add to the queue puts the new work at the end, Put
// first in front of this adult's waiting work (other adults' work keeps its place).
// Resolves to {first, remove}, or null when cancelled.
function confirmWaiting(list, summary) {
  if (!list.length) return Promise.resolve({first: false, remove: []});
  const mine = list.filter(e => e.item.mine), others = list.filter(e => !e.item.mine);
  const removing = new Set();
  const notice = h('p', {class: 'removal-notice small', 'aria-live': 'polite'});
  const chip = (name, text, title) => h('span', {class: 'wait-chip', title: title || ''}, icon(name), h('span', {text}));
  const row = e => {
    const {item, names, left} = e, set = item.kind === 'set';
    const questions = set && item.questions?.length ? h('div', {class: 'chips wait-qs', hidden: true},
      item.questions.map((q, i) => badge((i + 1) + '. ' + q.left + ' ' + OPS[q.op] + ' ' + q.right))) : null;
    const count = questions
      ? h('button', {type: 'button', class: 'wait-chip linkchip', 'aria-expanded': 'false', title: t('seeQuestions', {n: item.questions.length}),
          on: {click: ev => { questions.hidden = !questions.hidden; ev.currentTarget.setAttribute('aria-expanded', String(!questions.hidden)); }}},
          icon('search'), h('span', {text: remainingLabel(left, names.length)}))
      : chip('target', remainingLabel(left, names.length));
    const el = h('div', {class: 'wait-item'},
      h('span', {class: 'dot aqua', title: t('queueKind_' + item.kind)}, icon(set ? 'book' : 'layers')),
      h('div', {class: 'wait-main'}, h('strong', {text: queueName(item)}),
        h('div', {class: 'wait-meta'}, count,
          chip('calendar', item.ends_on ? dateText(item.ends_on) : t('noDueDate'), t('dueDate')),
          chip('user', nameList(names), t('whoGetsIt')),
          item.mine ? null : chip('users', item.teacher, t('waitingOthersShort'))),
        questions),
      item.mine ? h('button', {type: 'button', class: 'btn ghost sm icon wait-bin', 'aria-pressed': 'false',
        'aria-label': t('waitingRemove') + ': ' + queueName(item), title: t('waitingRemoveHint'),
        on: {click: ev => {
          const on = !removing.has(e);
          if (on) removing.add(e); else removing.delete(e);
          notice.textContent = removing.size ? t('removalNotice', {n: removing.size}) : '';
          el.classList.toggle('removing', on);
          const button = ev.currentTarget;
          button.setAttribute('aria-pressed', String(on));
          button.setAttribute('aria-label', t(on ? 'undoRemoval' : 'waitingRemove') + ': ' + queueName(item));
          button.title = t(on ? 'undoRemoval' : 'waitingRemoveHint');
          button.classList.toggle('icon', !on);
          button.replaceChildren(on ? t('undoRemoval') : icon('trash'));
        }}}, icon('trash')) : h('span'));
    return el;
  };
  return new Promise(resolve => {
    let answered = false;
    const answer = first => { answered = true; resolve({first, remove: mine.filter(e => removing.has(e))}); };
    const {dialog} = modal({title: t('waitingTitle'), subtitle: summary, onClose: () => { if (!answered) resolve(null); },
      body: h('div', {class: 'wait-list'},
        h('p', {class: 'small', text: t(mine.length ? 'reviewQueue' : 'waitingOthersOnlyHint')}), ...mine.map(row),
        others.length ? h('div', {class: 'wait-divider', text: t('waitingOthersShort')}) : null, ...others.map(row)),
      actions: [{label: t('cancel')},
        {label: t('queueAddLast'), icon: 'down', run: () => answer(false)},
        ...(mine.length ? [{label: t('queuePutFirst'), icon: 'up', kind: 'primary', run: () => answer(true)}] : [])]});
    dialog.classList.add('waiting-dialog');
    const [, last, first] = dialog.querySelectorAll('.modal-foot .btn');
    dialog.querySelector('.modal-foot').prepend(notice);
    last.title = t(mine.length ? 'queueAddLastHint' : 'waitingOthersOnlyHint');
    if (first) first.title = t('queuePutFirstHint');
    else last.classList.replace('secondary', 'primary');
  });
}
// "Ada, Can and 3 more" for a short line about several learners.
function nameList(names) {
  return names.length <= 3 ? names.join(', ') : names.slice(0, 3).join(', ') + ' ' + t('andMore', {n: names.length - 3});
}
// Who gets the work: a fixed learner, a group's students (with a choice of group when the adult owns
// several), or without a group the adult's own children.
function whoPicker({room, members, learner, onChange}) {
  const owned = ownedClasses();
  let current = room || null, target;
  const holder = h('div');
  const build = ids => {
    target = learner ? fixedTarget([learner]) : current ? targetPicker(current, ids, onChange) : ownPicker(ids, onChange);
    holder.replaceChildren(target.el);
  };
  const groupSel = !learner && !members?.length && current && owned.length > 1 && owned.some(c => c.id === current) ? select(owned.map(c => [c.id, c.name]), current) : null;
  groupSel?.addEventListener('change', () => { current = groupSel.value; build(null); onChange(); });
  build(members);
  return {el: [groupSel ? field(t('class'), groupSel) : null, holder].filter(Boolean), get room() { return current; },
    members: () => target.members(), value: () => target.value()};
}
// The adult's own children, for topic work set without a group.
function ownPicker(members, onChange) {
  const picker = studentPicker(myLearners(), members || [], {onChange});
  return {el: h('div', {class: 'field'}, h('span', {text: t('whoGetsIt')}), picker.el),
    value() { const ids = picker.value(); if (!ids.length) throw Error(t('chooseStudents')); return ids; },
    members: () => picker.value()};
}
// Work for the given learners only, as on a student's page.
function fixedTarget(ids) {
  return {el: h('div', {class: 'field'}, h('span', {text: t('whoGetsIt')}), h('p', {class: 'small', text: ids.map(id => findLearner(id)?.nickname || '').join(', ')})),
    value: () => ids, members: () => ids};
}
// The shared topic and level lists. limit(pairs) keeps them to "topic:level" pairs; all() gives every
// topic and level back. onChange runs after the adult picks either.
function skillPair(topicSel, levelSel, onChange) {
  let previousTopics = practiceOrder;
  const changed = () => queueMicrotask(onChange);
  topicSel.addEventListener('change', changed); levelSel.addEventListener('change', changed);
  return {
    get value() { return topicSel.value + ':' + levelSel.value; },
    limit(pairs) { previousTopics = null; limitSkills(topicSel, levelSel, pairs); },
    all(topics) {
      if (previousTopics === topics) return;
      previousTopics = topics;
      const topic = topicSel.value, level = levelSel.value;
      topicSel.onchange = null;
      topicSel.replaceChildren(...topics.map(i => h('option', {value: String(i), text: topicName(i)})));
      levelSel.replaceChildren(...practiceLevels.map(i => h('option', {value: String(i), text: levelName(i)})));
      topicSel.disabled = levelSel.disabled = false;
      topicSel.value = topics.includes(Number(topic)) && topic ? topic : String(topics[0]); levelSel.value = level || '0';
    }
  };
}
// The number of questions of a topic assignment; the due date is shared by every form.
function topicDetails(initial, onChange) {
  const amount = h('input', {type: 'number', min: 1, max: 100, value: String(initial), required: true});
  amount.addEventListener('input', onChange);
  return {amountField: field(t('numberOfQuestions'), amount), el: [],
    valid: () => amount.checkValidity(), focus: () => amount.focus(), amount: () => Number(amount.value)};
}
// The questions of a question set, filled from the shared topic and level. start says what a new form
// holds: questions from the topic ('fill'), the given questions ('given'), one empty row ('blank') or
// nothing until filled ('none'). setFacts gives mistakes that fill up to half of the questions.
// readOnly sets only come from the fill and follow the topic; their questions can still be removed.
function setDetails({skills, onChange, start = 'blank', readOnly = false, questions = null, title: startTitle = ''}) {
  let mistakes = [], filledFrom = null, autoTitle = '', stale = false;
  const title = h('input', {maxlength: 60, required: true, placeholder: t('activityPlaceholder'), value: startTitle});
  const rows = h('div', {class: 'q-rows'});
  let edited = start === 'given';
  const notice = h('p', {class: 'small set-notice', 'aria-live': 'polite'});
  rows.addEventListener('input', () => { edited = true; });
  rows.addEventListener('change', () => { edited = true; });
  new MutationObserver(() => { if (rows.isConnected) onChange(); }).observe(rows, {childList: true});
  const count = h('input', {type: 'number', min: 1, max: 20, required: true, value: String(questions?.length || 10), style: 'max-width:90px', 'aria-label': t('numberOfQuestions')});
  const addButton = h('button', {type: 'button', class: 'btn secondary sm'}, icon('plus'), t('addQuestion'));
  const number = () => { [...rows.children].forEach((row, i) => { row.firstChild.textContent = i + 1; row.lastChild.disabled = rows.children.length <= 1; }); addButton.disabled = rows.children.length >= 20; };
  const addRow = (q = {left: '', op: '+', right: ''}) => {
    if (rows.children.length >= 20) return;
    const left = h('input', {type: 'number', min: 0, max: 999, step: 1, inputmode: 'numeric', required: true, readOnly, value: String(q.left), 'aria-label': t('firstNumber')});
    const right = h('input', {type: 'number', min: 0, max: 999, step: 1, inputmode: 'numeric', required: true, readOnly, value: String(q.right), 'aria-label': t('secondNumber')});
    const allowed = setOperations(Number(skills.value.split(':')[0]));
    const op = select(allowed.map(v => [v, OPS[v]]), q.op, {'aria-label': t('operation'), disabled: readOnly || allowed.length === 1});
    const clear = () => { right.removeAttribute('aria-invalid'); right.title = ''; };
    left.addEventListener('input', clear); right.addEventListener('input', clear); op.addEventListener('change', clear);
    const row = h('div', {class: 'q-row'}, h('span'), left, op, right, h('button', {type: 'button', class: 'btn ghost sm icon', 'aria-label': t('removeQuestion'), on: {click: () => { edited = true; notice.textContent = ''; row.remove(); number(); }}}, icon('x')));
    // The operation select is wrapped by the themed dropdown, so keep direct references instead of reading row.children.
    row.fields = {left, op, right};
    rows.append(row); number();
  };
  addButton.addEventListener('click', () => { edited = true; notice.textContent = ''; addRow(); rows.lastChild.children[1].focus(); });
  // A title the form wrote itself follows a new fill; a title the adult typed stays.
  const fill = () => {
    if (!count.reportValidity()) return;
    edited = false;
    rows.replaceChildren(); filledFrom = skills.value; stale = false;
    const [topic, level] = filledFrom.split(':').map(Number);
    for (const q of generateQuestions(topic, level, Number(count.value), mistakes)) addRow(q);
    notice.textContent = rows.children.length < Number(count.value) ? t('fewerQuestions', {n: rows.children.length}) : '';
    if (!title.value.trim() || title.value === autoTitle) title.value = autoTitle = t('practiceTitle', {skill: topicName(topic)});
  };
  let aligned = skills.value;
  const align = () => {
    if (aligned === skills.value) return;
    aligned = skills.value;
    if (!edited && filledFrom) { fill(); return; }
    const topic = Number(aligned.split(':')[0]), allowed = setOperations(topic);
    for (const {fields: {op}} of rows.children) {
      const old = op.value;
      op.replaceChildren(...allowed.map(v => h('option', {value: v, text: OPS[v]})));
      op.value = allowed.includes(old) ? old : allowed[0];
      op.disabled = readOnly || allowed.length === 1;
    }
    if (title.value === autoTitle) title.value = autoTitle = t('practiceTitle', {skill: topicName(topic)});
    if (edited) notice.textContent = t('checkSetTopic');
  };
  if (start === 'fill') fill(); else if (start === 'given') questions.forEach(q => addRow(q)); else if (start === 'blank') addRow();
  return {
    el: [field(t('activityName'), title),
      h('div', {class: 'row'}, h('span', {class: 'small', text: t('numberOfQuestions')}), count,
        h('button', {type: 'button', class: 'btn secondary sm', on: {click: fill}}, icon('refresh'), t('fillQuestions'))),
      notice, h('div', {class: 'field'}, h('span', {text: t('questionsUpTo20')}), rows), readOnly ? h('p', {class: 'small', text: t('solvedSetHint')}) : h('div', null, addButton),
      h('p', {class: 'small', text: t('activityFootnote')})],
    fill, align,
    // New mistakes make the next ensure() fill again.
    setFacts(list) { if (list.join('|') !== mistakes.join('|')) { mistakes = list; stale = true; } },
    clear() { rows.replaceChildren(); filledFrom = null; },
    ensure() { if (stale || filledFrom !== skills.value) fill(); },
    // Fills again only when the mistakes changed, so typed questions stay otherwise.
    refresh() {
      if (!stale) return;
      if (edited) notice.textContent = t('keepEdits');
      else fill();
    },
    matches: () => rows.children.length > 0 && filledFrom === skills.value,
    size: () => rows.children.length,
    title() { if (!title.value.trim()) { title.focus(); throw Error(t('nameRequired')); } return title.value.trim(); },
    questions() {
      if (!rows.children.length) throw Error(t('addAQuestion'));
      const list = [];
      for (const row of rows.children) {
        const {left, op, right} = row.fields;
        const q = {left: Number(left.value), op: op.value, right: Number(right.value)};
        const topic = Number(skills.value.split(':')[0]);
        const problem = left.value === '' || right.value === '' ? t('qWholeNumbers') :
          questionProblem(q) || (!fitsSetTopic(q, topic) ? t('wrongSetTopic', {topic: topicName(topic)}) : '');
        if (problem) { right.setAttribute('aria-invalid', 'true'); right.title = problem; right.focus(); throw Error(t('questionN', {n: list.length + 1}) + ': ' + problem); }
        list.push(q);
      }
      return list;
    }
  };
}
// A segmented control that spreads over one row on phones.
function fillRow(seg) { seg.classList.add('fill'); return seg; }
// Keeps a topic and a level list to the given "topic:level" pairs; the level list follows the topic.
function limitSkills(topicSel, levelSel, pairs) {
  const topics = practiceOrder.filter(i => practiceLevels.some(d => pairs.has(i + ':' + d)));
  const keepTopic = topics.includes(Number(topicSel.value)) ? Number(topicSel.value) : topics[0];
  topicSel.replaceChildren(...topics.map(i => h('option', {value: String(i), text: topicName(i)})));
  const fillLevels = () => {
    const levels = practiceLevels.filter(d => pairs.has(topicSel.value + ':' + d));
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
  return {el, update(ids, mistakes = [], free = false, arithmeticOnly = false) {
    const sets = ids.map(id => new Set((data.byLearner.get(id) || []).filter(s => practiceLevels.includes(s.difficulty) && (!arithmeticOnly || SET_TOPICS.includes(s.topic))).map(s => s.topic + ':' + s.difficulty)));
    // A free choice limits nothing, so it lists what any of them answered and needs no rule.
    if (ruleSeg) ruleSeg.hidden = free;
    const pairs = !sets.length ? new Set() : free || rule === 'any' ? new Set(sets.flatMap(s => [...s])) : new Set([...sets[0]].filter(k => sets.every(s => s.has(k))));
    const agg = new Map();
    for (const id of ids) for (const s of data.byLearner.get(id) || []) {
      const k = s.topic + ':' + s.difficulty;
      if (!pairs.has(k)) continue;
      const e = agg.get(k) || {topic: s.topic, difficulty: s.difficulty, first: 0, correct: 0, mistakes: 0, learners: 0};
      e.first += s.first; e.correct += s.first_correct; e.mistakes += s.mistakes; e.learners++;
      agg.set(k, e);
    }
    const list = [...agg.values()].sort((a, b) => (pct(a.correct, a.first) ?? 101) - (pct(b.correct, b.first) ?? 101) || b.mistakes - a.mistakes);
    note.textContent = !ids.length ? t('chooseStudents') : !pairs.size ? (free ? t('noAnswersFree') : rule === 'all' && ids.length > 1 ? t('noSharedSolved') : t('noSolvedYet')) : t(free ? 'struggleLeadFree' : 'solvedLead');
    const many = ids.length > 1 ? ids.length : 0;
    const facts = mistakes.slice(0, 5);
    body.replaceChildren(...list.slice(0, 5).map(e => row(e, many)),
      list.length > 5 ? h('details', {class: 'fold'}, h('summary', {text: t('solvedShowAll', {n: list.length})}), ...list.slice(5).map(e => row(e, many))) : '',
      facts.length ? h('div', {class: 'row', style: 'gap:6px'}, h('small', {class: 'muted', text: t('frequentMistakes')}),
        ...facts.map(f => badge(displayFact(f.fact) + (many ? ' · ' + t('mistakesStudents', {n: f.learners}) : f.mistakes > 1 ? ' · ' + t('nTimes', {n: f.mistakes}) : ''), 'bad')),
        mistakes.length > facts.length ? h('small', {class: 'muted', text: t('moreMistakes', {n: mistakes.length - facts.length})}) : null) : '');
    return pairs;
  }};
}
// A year of answers for the send dialog. learnerYear is one learner's report; yearSkills gives each
// learner's answered topics and levels from the group's report, or without a group from each child's
// own report; yearMistakes joins the chosen learners' mistakes.
const yearStart = today => dayDate(today, -365);
function learnerYear(id) {
  const today = isoDay(new Date());
  return cached(reports, 'year:' + id + ':' + today, () => rpc('learner_report', {learner: id, ...rangeArgs({from: isoDay(yearStart(today)), to: today})}));
}
function yearSkills(room, learner) {
  const today = isoDay(new Date());
  const norm = s => ({topic: s.topic, difficulty: s.difficulty, first: s.first ?? s.questions ?? 0, first_correct: s.first_correct ?? 0, mistakes: s.mistakes ?? 0});
  return cached(overviews, 'yearSkills:' + (room || learner || 'own') + ':' + today, async () => {
    const byLearner = new Map();
    if (room) {
      const o = await rpc('class_report', {room, ...rangeArgs({from: isoDay(yearStart(today)), to: today})});
      for (const s of o.skills || []) { if (!byLearner.has(s.learner)) byLearner.set(s.learner, []); byLearner.get(s.learner).push(norm(s)); }
    } else await Promise.all((learner ? [learner] : myLearners().map(l => l.id)).map(async id => byLearner.set(id, ((await learnerYear(id)).skills || []).map(norm))));
    return {byLearner, multi: !learner && (room ? membersOf(room).length > 1 : myLearners().length > 1)};
  });
}
// Runs fn over items, at most size at a time, keeping the order.
async function inBatches(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({length: Math.min(size, items.length)}, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } }));
  return out;
}
// Each mistake that can become a question, with how many of the learners made it and how often:
// the most shared first, then the most frequent.
async function yearMistakes(ids) {
  const today = isoDay(new Date());
  const logs = await inBatches(ids, 6, id => cached(mistakeLogs, id + ':year:' + today, () => rpc('mistake_log', {learner: id, since: yearStart(today).toISOString(), until: null})));
  const byFact = new Map();
  for (const log of logs) {
    const mine = new Map();
    for (const m of log.items || []) if (m.fact && validQuestion(questionFromFact(m.fact))) mine.set(m.fact, (mine.get(m.fact) || 0) + 1);
    for (const [fact, n] of mine) { const e = byFact.get(fact) || {fact, mistakes: 0, learners: 0}; e.mistakes += n; e.learners++; byFact.set(fact, e); }
  }
  return [...byFact.values()].sort((a, b) => b.learners - a.learners || b.mistakes - a.mistakes);
}
// A recommendation already names the exact skill and recipients.
function topicSendButton(options) {
  return h('button', {type: 'button', class: 'btn primary sm', on: {click: () => openSendModal(options)}}, icon('send'), t('sendOnTopic'));
}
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
