'use strict';
/* Starfall+ Learning Portal: core helpers, API, session, shell, dialogs and shared widgets. */

const $ = id => document.getElementById(id);
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* Private mode keeps defaults. */ } }
};

// ---------- DOM ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'on') for (const [event, fn] of Object.entries(v)) el.addEventListener(event, fn);
    else if (k === 'value') el.value = v;
    else if (v === true) { if (k in el) el[k] = true; else el.setAttribute(k, ''); }
    else el.setAttribute(k, v);
  }
  return append(el, kids);
}
function append(el, kids) {
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
const ICONS = {
  home:'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10',
  users:'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  user:'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8z',
  sliders:'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  logout:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  sun:'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42',
  moon:'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  globe:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z',
  plus:'M12 5v14M5 12h14', copy:'M9 9h11v11H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  refresh:'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
  target:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM12 6a6 6 0 1 0 0 12 6 6 0 1 0 0-12zM12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4z',
  menu:'M3 12h18M3 6h18M3 18h18', x:'M18 6L6 18M6 6l12 12', check:'M20 6L9 17l-5-5',
  alert:'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01',
  clock:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM12 6v6l4 2',
  book:'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  chart:'M18 20V10M12 20V4M6 20v-6', key:'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
  star:'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
  back:'M19 12H5M12 19l-7-7 7-7', trash:'M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4h6v2',
  edit:'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z', layers:'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  pulse:'M22 12h-4l-3 9L9 3l-3 9H2', search:'M11 3a8 8 0 1 0 0 16 8 8 0 1 0 0-16zM21 21l-4.35-4.35', send:'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z',
  info:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM12 16v-4M12 8h.01', help:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  up:'M12 19V5M5 12l7-7 7 7', down:'M12 5v14M19 12l-7 7-7-7', sparkle:'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z',
  door:'M13 4h3a2 2 0 0 1 2 2v14M2 20h3M13 20h9M10 12v.01M13 4.56v16.88a.5.5 0 0 1-.66.47L5 19.5V5.17a1 1 0 0 1 .66-.94l6.68-2.35a.5.5 0 0 1 .66.47z',
  trophy:'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3',
  print:'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
  grip:'M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01',
  userPlus:'M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM20 8v6M23 11h-6',
  calendar:'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM16 2v4M8 2v4M3 10h18',
  mail:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  left:'M15 18l-6-6 6-6', right:'M9 18l6-6-6-6', chevron:'M6 9l6 6 6-6'
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'i'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name] || ICONS.info); svg.append(path);
  return svg;
}

// ---------- Language and theme ----------
let lang = store.get('starfall.lang') || ((navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en');
function t(key, vars) {
  const entry = STRINGS[key];
  if (!entry) { console.warn('Missing text: ' + key); return key; }
  let text = entry[lang === 'tr' ? 1 : 0];
  // English counts of one: "1 students are" reads "1 student is", "1 tries" reads "1 try".
  if (vars && lang !== 'tr') for (const [name, value] of Object.entries(vars)) if (Number(value) === 1)
    text = text.replace(new RegExp('\\{' + name + '\\} (\\w{2,}?)(ies|s)\\b( are| were)?', 'g'), (_, stem, end, verb) => '{' + name + '} ' + stem + (end === 'ies' ? 'y' : '') + (verb === ' are' ? ' is' : verb === ' were' ? ' was' : ''));
  if (vars) text = text.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');
  return text;
}
const topicName = i => (lang === 'tr' ? TOPICS_TR : TOPICS_EN)[i] ?? '?';
const levelName = i => t(['levelEasy', 'levelMedium', 'levelChallenge'][i] ?? 'levelEasy');
const skillName = (topic, level) => topicName(topic) + ' · ' + levelName(level);
const OPS = {'+': '+', '-': '−', '*': '×', '/': '÷'};
const locale = () => lang === 'tr' ? 'tr-TR' : 'en-GB';
function setLang(next) {
  lang = next; store.set('starfall.lang', next); document.documentElement.lang = next;
  document.title = t('docTitle');
}
let themeChoice = store.get('starfall.theme') || 'system';
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const dark = themeChoice === 'dark' || (themeChoice === 'system' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
function setTheme(choice) { themeChoice = choice; store.set('starfall.theme', choice); applyTheme(); }
darkQuery.addEventListener?.('change', applyTheme);
const isDark = () => document.documentElement.dataset.theme === 'dark';

// ---------- Formatting ----------
const pct = (part, whole) => whole ? Math.round(100 * part / whole) : null;
const fmtPct = value => value == null ? '—' : value + '%';
const tone = value => value == null ? 'none' : value < 50 ? 'bad' : value < 70 ? 'warn' : value < 85 ? 'ok' : 'good';
const num = value => Number(value || 0).toLocaleString(locale());
function duration(seconds) {
  seconds = Math.round(Number(seconds) || 0);
  if (seconds < 60) return t('unitSec', {n: seconds});
  if (seconds < 3600) return t('unitMin', {n: Math.floor(seconds / 60)});
  return t('unitHourMin', {h: Math.floor(seconds / 3600), m: Math.floor(seconds % 3600 / 60)});
}
// Whole hours only once play time reaches an hour, for tight tiles.
const durationShort = seconds => Number(seconds) >= 3600 ? t('unitHour', {n: Math.round(Number(seconds) / 3600)}) : duration(seconds);
const daysSince = value => Math.floor((Date.now() - new Date(value).getTime()) / 86400000);
function relTime(value) {
  if (!value) return t('neverPlayed');
  const days = daysSince(value);
  const format = new Intl.RelativeTimeFormat(lang, {numeric: 'auto'});
  if (days < 1) {
    const hours = Math.floor((Date.now() - new Date(value).getTime()) / 3600000);
    return hours < 1 ? t('justNow') : format.format(-hours, 'hour');
  }
  if (days < 30) return format.format(-days, 'day');
  return dateText(value);
}
// Calendar deadlines are local dates. Only timestamps should be converted between time zones.
const dateText = value => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? dayDate(value) : new Date(value)).toLocaleDateString(locale(), {day: 'numeric', month: 'short', year: 'numeric'});
const dateTimeText = value => new Date(value).toLocaleString(locale(), {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
const isoDay = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (days, from = new Date()) => isoDay(new Date(from.getTime() + days * 86400000));
// Fact keys come from the game ("lesson:a+b", "lesson:a+b=?result" for a missing number) or from
// class question sets ("a + b"). Both give the question as the child saw it and its answer.
function answerLabel(lesson, value) {
  if (lesson === 17) return t(Number(value) ? 'oddAnswer' : 'evenAnswer');
  if (lesson === 23) return ['+', '−', '×', '÷'][value] ?? '—';
  if (lesson === 24) return t(Number(value) ? 'trueAnswer' : 'falseAnswer');
  return String(value);
}
function parseFact(fact) {
  const raw = String(fact || ''), lesson = Number((raw.match(/^(\d+):/) || [])[1] ?? -1);
  const expression = raw.replaceAll('−', '-').replaceAll('×', '*').replaceAll('÷', '/').replace(/^\d+:/, '').replaceAll(' ', '');
  const prompt = raw.slice(raw.indexOf(':') + 1);
  const numbers = (prompt.match(/\d+/g) || []).map(Number);
  const [x, y, z] = numbers;
  if (lesson === 15 && numbers.length === 2) {
    const bigger = prompt.startsWith('Bigger');
    return {text: t(bigger ? 'pickLarger' : 'pickSmaller', {a: x, b: y}) + ' = ?', answer: bigger ? Math.max(x, y) : Math.min(x, y)};
  }
  if (lesson === 17 && numbers.length === 1) return {text: t('oddEven', {n: x}), answer: answerLabel(17, x % 2)};
  if (lesson === 23 && numbers.length === 3) return {text: prompt, answer: answerLabel(23, [x + y, x - y, x * y, x / y].indexOf(z))};
  if (lesson === 24 && numbers.length === 3) return {text: prompt, answer: answerLabel(24, (prompt.includes('+') ? x + y : x - y) === z)};
  const missing = expression.match(/^(\d+)([+*/-])(\d+)=\?(\d+)$/);
  if (missing) return {text: missing[1] + ' ' + OPS[missing[2]] + ' ? = ' + missing[4], answer: Number(missing[3])};
  const plain = expression.match(/^(\d+)([+*/-])(\d+)$/);
  if (!plain) return {text: raw, answer: null};
  const a = Number(plain[1]), b = Number(plain[3]);
  const answer = {'+': a + b, '-': a - b, '*': a * b, '/': b ? a / b : null}[plain[2]];
  if (lesson === 14) return {text: [a - 1, a, '?', a + 2].join(', '), answer};
  if (lesson === 16) return {text: [a + 1, a, '?', a - 2].join(', '), answer};
  if (lesson === 18 && a <= 4) return {text: Array(a).fill(b).join(' + ') + ' = ?', answer};
  if (lesson === 19) return {text: t('halfOf', {n: a}) + ' = ?', answer};
  // Counting-on topics show a number pattern: (a-b), a, ?
  if (lesson >= 10 && lesson <= 12 && plain[2] === '+') return {text: (a - b) + ', ' + a + ', ?', answer};
  return {text: a + ' ' + OPS[plain[2]] + ' ' + b + ' = ?', answer};
}
const displayFact = fact => parseFact(fact).text;
// A likely reason for a wrong answer, guessed only from the number the child typed: a hint for the adult,
// never a diagnosis. Returns null when no simple pattern fits, so nothing is shown.
function mistakeCause(fact, value) {
  const v = Number(value);
  if (value == null || value === '' || !Number.isFinite(v)) return null;
  const raw = String(fact || ''), lesson = Number((raw.match(/^(\d+):/) || [])[1] ?? -1);
  const parts = raw.replace(/^\d+:/, '').replaceAll(' ', '').match(/^(\d+)([+*/-])(\d+)(?:=\?(\d+))?$/);
  if (!parts) return null;
  const a = Number(parts[1]), op = parts[2], b = Number(parts[3]), missing = parts[4] != null, r = missing ? Number(parts[4]) : null;
  const c = missing ? b : {'+': a + b, '-': a - b, '*': a * b, '/': b ? a / b : NaN}[op];
  if (!Number.isFinite(c) || v === c) return null;
  const found = (key, group, extra) => ({key, group, text: t('cause_' + key, {a, b, v, c, r, ...extra})});
  if (missing) {
    if (v === r) return found('wroteResult', 'missing');
    if (v === a) return found('wroteGiven', 'missing');
    if ([a + r, a * r, Math.abs(a - r)].includes(v)) return found('missingOp', 'missing');
  } else if (lesson >= 10 && lesson <= 12 && op === '+') {
    if (v === a + 1 && b > 1) return found('patternOne', 'pattern');
    if (v === a) return found('patternRepeat', 'pattern');
  } else {
    if (op === '-' && v === a + b) return found('opAdd', 'op');
    if (op === '+' && v === Math.abs(a - b)) return found('opSub', 'op', {x: Math.max(a, b), y: Math.min(a, b)});
    if (op === '*' && v === a + b) return found('opAddMul', 'op');
    if (op === '/' && v === a * b) return found('opMulDiv', 'op');
    if (op === '/' && v === a - b) return found('opSubDiv', 'op');
    const small = a < 100 && b < 100;
    if (op === '+' && a % 10 + b % 10 >= 10) {
      if (v === c - 10) return found('noCarry', 'carry');
      const tens = Math.floor(a / 10) + Math.floor(b / 10), units = a % 10 + b % 10;
      if (small && tens && v === Number(String(tens) + units)) return found('carryWrote', 'carry', {u: units});
    }
    if (op === '-' && a >= b && a % 10 < b % 10) {
      if (small && v === (Math.floor(a / 10) - Math.floor(b / 10)) * 10 + (b % 10 - a % 10)) return found('borrowSwap', 'borrow');
      if (v === c + 10) return found('noBorrow', 'borrow');
    }
    if (op === '*' && a <= 12 && b <= 12) {
      for (const [x, y] of [[a, b + 1], [a, b - 1], [a + 1, b], [a - 1, b]])
        if (x > 0 && y > 0 && v === x * y) return found('tableNeighbor', 'table', {x: x + ' × ' + y});
    }
  }
  if (c >= 10 && v >= 10 && String(v) === [...String(c)].reverse().join('')) return found('reversed', 'place');
  if (v === c + 1) return found('oneMore', 'count');
  if (v === c - 1) return found('oneLess', 'count');
  if (Math.abs(v - c) === 10) return found('tens', 'place');
  if (c >= 5 && Math.abs(v - c) <= 2) return found('close', 'count');
  return null;
}
// Mark a wrong answer with its likely reason, shown only on hover, focus or tap.
function withCause(el, cause) {
  if (!cause) return el;
  el.classList.add('has-tip');
  el.tabIndex = 0;
  Object.assign(el.dataset, {tip: cause.text, tipTitle: t('causeTitle'), tipNote: t('causeNote')});
  return el;
}
// A count of likely reasons for a group of wrong answers ({fact, value}), on the badge that counts them.
function withCauses(el, list) {
  const counts = new Map();
  let other = 0;
  for (const m of list) {
    const cause = mistakeCause(m.fact, m.value);
    if (cause) counts.set(cause.group, (counts.get(cause.group) || 0) + 1); else other++;
  }
  if (!counts.size) return el;
  const lines = [...counts].sort((x, y) => y[1] - x[1]).map(([group, n]) => t('causeGroup_' + group) + ' · ' + n);
  if (other) lines.push(t('causeOther') + ' · ' + other);
  el.classList.add('has-tip');
  Object.assign(el.dataset, {tip: lines.join('\n'), tipTitle: t('causesTitle'), tipNote: t('causeNote')});
  return el;
}
function avatar(name, size = '') {
  let hash = 0;
  for (const ch of String(name)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  const hue = hash % 360;
  return h('span', {class: 'avatar ' + size, style: `background:hsl(${hue} 55% ${isDark() ? 42 : 46}%)`, 'aria-hidden': 'true', text: String(name).trim().charAt(0).toUpperCase() || '?'});
}

// ---------- API ----------
let session, refreshPending, portalVersion = 0;
async function request(path, body, {method = 'POST', authenticated = true} = {}) {
  const options = {method, headers: {apikey: key}, cache: 'no-store'};
  if (body !== undefined) { options.headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(body); }
  if (authenticated && session) {
    if (session.refresh_token && Date.now() >= session.refreshAt) {
      const version = portalVersion;
      refreshPending ??= request('/auth/v1/token?grant_type=refresh_token', {refresh_token: session.refresh_token}, {authenticated: false})
        .then(result => { if (portalVersion === version) setSession(result); })
        .catch(() => { if (portalVersion === version) signedOut(); throw Error(t('errSessionExpired')); })
        .finally(() => { refreshPending = undefined; });
      await refreshPending;
    }
    if (!session) throw Error(t('errSignInAgain'));
    options.headers.Authorization = 'Bearer ' + session.access_token;
  }
  let response;
  try { response = await fetch(api + path, options); }
  catch { throw Error(t('errOffline')); }
  const text = await response.text();
  let payload;
  if (text) { try { payload = JSON.parse(text); } catch { throw Error(t('errUnexpected')); } }
  if (!response.ok) {
    const error = Error(payload?.message || payload?.error_description || payload?.msg || payload?.error || t('errGeneric'));
    error.status = response.status;
    throw error;
  }
  return payload;
}
const rpc = (name, body = {}) => request('/rest/v1/rpc/' + name, body);
// The account gateway answers in English for the game too; the portal shows those messages in its own language.
const GATEWAY_TEXT = {
  "Could not sign in. Check the details and confirmation email.": 'gwSignInFailed', 'Username is unavailable': 'gwUsernameTaken',
  'Use a parent email, a 3–24 character username and a password of at least 12 characters': 'gwSignupDetails',
  'Please wait a minute and try again': 'gwWaitMinute', 'Please try again later': 'gwTryLater',
  "We could not send the confirmation email. The game's email service needs attention. Please try again after it is fixed.": 'gwEmailFailed',
  'Too many account or email requests. Please wait a few minutes before trying again.': 'gwTooMany',
  'The account service is temporarily unavailable. Please try again later.': 'gwUnavailable',
  'Account could not be created. Check the details or sign in instead.': 'gwSignupFailed',
  'Could not create the login. Try a different username or password.': 'gwLoginCreateFailed',
  'Use 3 to 24 letters, numbers or underscores for the username': 'gwUsernameRule', 'Use a password of 12 to 128 characters': 'gwPasswordRule',
  'Could not reset the password. Choose a different password and try again.': 'gwResetFailed',
  'Current password required. Google-only accounts can use password recovery.': 'gwCurrentPassword',
  'Username saved. Email or password could not be changed; try again.': 'gwPartlySaved',
  'The student was removed, but their game sign-in could not be deleted. Try again later.': 'gwStudentRemovedLoginLeft',
  'Parent emails are not set up yet. Print or copy the parent codes instead.': 'gwInvitesOff',
  'Only the adult who manages this profile can change its student login': 'gwNotManager',
  'Student sign-in setup is unavailable. Try again later.': 'gwStudentSetupDown',
  'Sign in first': 'errSignInAgain', 'Sign in to the portal first': 'errSignInAgain', 'Could not complete this request': 'errGeneric',
  'Student password updated': 'gwStudentPasswordUpdated', 'Student login created': 'gwStudentLoginCreated', 'Student account deleted': 'gwStudentDeleted',
  'Account updated. Confirm any email change in the confirmation emails.': 'gwAccountUpdated',
  "Check the parent's email to confirm the account, then sign in.": 'checkEmail', 'If this account exists, a recovery email has been sent.': 'resetSent'};
const gatewayText = message => GATEWAY_TEXT[message] ? t(GATEWAY_TEXT[message]) : message;
const gateway = (body, authenticated = false) => request('/functions/v1/accounts', body, {authenticated}).then(
  result => (typeof result?.message === 'string' ? {...result, message: gatewayText(result.message)} : result),
  error => { const local = Error(gatewayText(error.message)); local.status = error.status; throw local; });
function setSession(result) {
  session = {...result, refreshAt: Date.now() + Math.max(0, Number(result.expires_in || 3600) - 60) * 1000};
  try { sessionStorage.setItem('starfall.refresh', session.refresh_token || ''); } catch { /* Memory session only. */ }
}

// ---------- Portal state and caches ----------
let state, view = 'teacher', renderVersion = 0;
// The report period is 7, 30 or 90 days, or a chosen range of local calendar days {from, to}.
// The same start and end day gives a single-day report.
function readPeriod(value) {
  if ([7, 30, 90].includes(Number(value))) return Number(value);
  const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(value || '');
  return m && m[1] <= m[2] ? {from: m[1], to: m[2]} : 30;
}
let period = readPeriod(store.get('starfall.period'));
const periodKey = () => typeof period === 'number' ? String(period) : period.from + '..' + period.to;
function setPeriod(value) { period = value; store.set('starfall.period', periodKey()); render(); }
const dayDate = (day, offset = 0) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d + offset); };
const timeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
const rangeArgs = range => ({since: dayDate(range.from).toISOString(), until: dayDate(range.to, 1).toISOString(), zone: timeZone()});
// Calendar days covered by the current period, oldest first.
const shortDay = day => dayDate(day).toLocaleDateString(locale(), {day: 'numeric', month: 'short'});
function rangeText(range) {
  if (range.from === range.to) return dayDate(range.from).toLocaleDateString(locale(), {day: 'numeric', month: 'short', year: 'numeric'});
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return (sameYear ? shortDay(range.from) : dateText(dayDate(range.from))) + ' – ' + dateText(dayDate(range.to));
}
const periodText = () => typeof period === 'number' ? t('inPeriod', {n: period}) : rangeText(period);
const overviews = new Map(), reports = new Map(), mistakeLogs = new Map(), answerSheets = new Map();
function invalidate() { overviews.clear(); reports.clear(); mistakeLogs.clear(); answerSheets.clear(); }
function cached(map, cacheKey, load) {
  if (!map.has(cacheKey)) map.set(cacheKey, load().catch(error => { map.delete(cacheKey); throw error; }));
  return map.get(cacheKey);
}
const getOverview = room => cached(overviews, room + ':' + periodKey(), () => (typeof period === 'number'
  ? rpc('class_overview', {room, days: period}) : rpc('class_report', {room, ...rangeArgs(period)})).then(practiceOverview));
const getReport = learner => cached(reports, learner + ':' + periodKey(), () => typeof period === 'number'
  ? rpc('learning_report', {learner, days: period}) : rpc('learner_report', {learner, ...rangeArgs(period)}));
// The report and its wrong answers always use the same dates.
function getMistakes(learner) {
  return cached(mistakeLogs, learner + ':' + periodKey(), () => {
    if (typeof period !== 'number') { const {since, until} = rangeArgs(period); return rpc('mistake_log', {learner, since, until}); }
    return rpc('mistake_log', {learner, since: new Date(Date.now() - period * 86400000).toISOString(), until: null});
  });
}
const getActivityAnswers = activity => cached(answerSheets, 'activity:' + activity, () => rpc('activity_answers', {activity}));
const getAssignmentMistakes = assignment => cached(answerSheets, 'assignment:' + assignment, () => rpc('assignment_mistakes', {assignment}));
async function loadState() {
  const version = portalVersion;
  const data = await rpc('portal_state');
  if (version !== portalVersion) return false;
  state = data;
  chooseView();
  return true;
}
function chooseView() {
  const role = state.role;
  if (role === 'teacher') view = 'teacher';
  else if (role === 'parent') view = 'parent';
  else view = store.get('starfall.view') === 'parent' ? 'parent' : 'teacher';
}
async function refreshAll(message, action = null) {
  invalidate();
  await loadState();
  render();
  if (message) toast(message, false, action);
}
const ownedClasses = () => state.classes.filter(c => c.owner);
// A parent's own children. Accounts a teacher created and still manages belong to the class instead.
const myLearners = () => state.learners.filter(l => l.owner && !l.managed);
const isManaged = learner => Boolean(learner?.owner && learner.managed);
const findLearner = id => state.learners.find(l => l.id === id);
const findClass = id => state.classes.find(c => c.id === id);
const membersOf = room => state.members.filter(m => m.class_id === room).map(m => m.learner_id);
// Saved groups inside a class are switched off for now: the class itself is shown to teachers as a group.
// The board, the 'save as group' buttons and the group target stay in the code; set this to true to bring them back.
const GROUPS_ENABLED = false;
const groupsOf = room => (state.groups || []).filter(g => g.class_id === room);
const classesOf = learner => state.classes.filter(c => state.members.some(m => m.class_id === c.id && m.learner_id === learner));
const teacherClassOf = learner => ownedClasses().find(c => membersOf(c.id).includes(learner));
const sharedLearners = () => state.learners.filter(l => !l.owner && !ownedClasses().some(c => membersOf(c.id).includes(l.id)));
// Topic work goes through a group the adult teaches, or without a group to the adult's own child.
const canAssign = (learner, room) => Boolean(room) || Boolean(learner?.owner && !learner?.managed);

// ---------- Feedback ----------
// action {label, run} adds a button to the message, such as a link to what was just sent.
function toast(message, error = false, action = null) {
  const item = h('div', {class: 'toast' + (error ? ' error' : ''), role: error ? 'alert' : 'status'},
    icon(error ? 'alert' : 'check'), h('span', {text: message}),
    action ? h('button', {type: 'button', class: 'toast-action', text: action.label, on: {click: () => { item.remove(); action.run(); }}}) : null,
    h('button', {type: 'button', 'aria-label': t('close'), on: {click: () => item.remove()}}, icon('x')));
  const box = $('toasts');
  box.append(item);
  // Messages live inside the open dialog, if any, so they stay visible and clickable above it.
  placeToasts([...document.querySelectorAll('dialog[open]')].pop() || document.body);
  setTimeout(() => item.remove(), error ? 8000 : action ? 8000 : 4500);
}
function placeToasts(host) {
  const box = $('toasts');
  if (box.parentNode !== host) host.append(box);
  // A popover reopened last sits on top of everything, including a modal dialog.
  if (box.showPopover) { box.popover = 'manual'; if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); }
}
// Runs an action with a busy button and reports errors as a toast.
async function busy(button, action) {
  if (button?.dataset.busy) return;
  if (button) { button.dataset.busy = '1'; button.disabled = true; }
  try { return await action(); }
  catch (error) { toast(error.message, true); }
  finally { if (button) { delete button.dataset.busy; button.disabled = false; } }
}

// ---------- Dialogs ----------
let dialogSerial = 0;
function modal({title, subtitle, body, actions = [], wide = false, dismissable = true, onClose}) {
  const titleId = 'modal-title-' + ++dialogSerial;
  const dialog = h('dialog', {class: 'modal', 'aria-labelledby': titleId});
  if (wide) dialog.style.width = 'min(780px, calc(100vw - 24px))';
  const close = () => { dialog.close(); };
  dialog.addEventListener('close', () => { if (dialog.contains($('toasts'))) placeToasts(document.body); dialog.remove(); onClose?.(); });
  if (!dismissable) dialog.addEventListener('cancel', e => e.preventDefault());
  const foot = h('div', {class: 'modal-foot'});
  for (const action of actions) {
    const button = h('button', {type: 'button', class: 'btn ' + (action.kind || 'secondary')}, action.icon ? icon(action.icon) : null, action.label);
    button.addEventListener('click', () => busy(button, async () => { const keep = await action.run?.(button); if (keep !== false) close(); }));
    foot.append(button);
  }
  dialog.append(h('div', {class: 'modal-inner'},
    h('div', {class: 'modal-head'}, h('div', null, h('h2', {id: titleId, text: title}), subtitle ? h('p', {text: subtitle}) : null),
      dismissable ? h('button', {type: 'button', class: 'btn ghost icon', 'aria-label': t('close'), on: {click: close}}, icon('x')) : null),
    h('div', {class: 'modal-body'}, body), actions.length ? foot : null));
  document.body.append(dialog);
  dialog.showModal();
  return {dialog, close};
}
function confirmDialog(message, {confirmLabel = t('confirm'), danger = true} = {}) {
  return new Promise(resolve => {
    let answered = false;
    modal({title: t('areYouSure'), body: h('p', {text: message}), onClose: () => { if (!answered) resolve(false); },
      actions: [{label: t('cancel')}, {label: confirmLabel, kind: danger ? 'danger' : 'primary', run: () => { answered = true; resolve(true); }}]});
  });
}

// ---------- Shared widgets ----------
function field(label, control, hint) { return h('label', {class: 'field'}, h('span', {text: label}), control, hint ? h('span', {class: 'hint', text: hint}) : null); }
function select(options, value, props = {}) {
  const el = h('select', props, options.map(([v, label]) => h('option', {value: String(v), text: label})));
  if (value != null && options.some(([v]) => String(v) === String(value))) el.value = String(value);
  return el;
}

// ---------- Themed drop-down lists ----------
// A native <select> pop-up cannot be styled, so every select gets a button and a list drawn in the
// portal's theme. The select stays in place, hidden, and keeps its value and change events, so the
// code that reads .value or listens for 'change' works unchanged.
const nativeSelectValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
let openDropdown = null, dropdownCount = 0;
function enhanceSelect(sel) {
  if (sel.dataset.dd || !sel.parentNode) return;
  sel.dataset.dd = '1';
  const label = h('span', {class: 'dd-label'});
  const btn = h('button', {type: 'button', class: 'dd-btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false'}, label, h('span', {class: 'dd-chev'}, icon('chevron')));
  const wrap = h('div', {class: ('dd ' + sel.className).trim()});
  sel.replaceWith(wrap);
  wrap.append(btn, sel);
  sel.tabIndex = -1;
  sel.setAttribute('aria-hidden', 'true');
  const name = () => sel.getAttribute('aria-label') || wrap.closest('label')?.querySelector(':scope > span')?.textContent || '';
  const sync = () => {
    const option = sel.options[sel.selectedIndex];
    label.textContent = option ? option.textContent : '';
    btn.classList.toggle('placeholder', !option || option.disabled);
    btn.disabled = sel.disabled;
    btn.setAttribute('aria-label', [name(), label.textContent].filter(Boolean).join(': '));
  };
  Object.defineProperty(sel, 'value', {configurable: true, get() { return nativeSelectValue.get.call(sel); }, set(v) { nativeSelectValue.set.call(sel, v); sync(); }});
  sel.addEventListener('change', sync);
  btn.addEventListener('click', () => { if (openDropdown?.sel === sel) closeDropdown(); else openList(sel, btn, sync); });
  btn.addEventListener('keydown', e => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(sel, btn, sync); }
  });
  sync();
}
function closeDropdown(focusButton = false) {
  const current = openDropdown;
  if (!current) return;
  openDropdown = null;
  current.btn.setAttribute('aria-expanded', 'false');
  current.btn.removeAttribute('aria-controls');
  current.cleanup();
  current.list.remove();
  if (focusButton) current.btn.focus();
}
// A date field that opens a month calendar under it, in the look of the report range picker but for
// a single day from min to max. Shortcuts offer common due dates. value is the chosen "YYYY-MM-DD".
// optional adds a "no due date" choice, whose value is ''.
function datePicker(value, {min, max, label, optional = false}) {
  let current = value || '';
  const text = h('span', {class: 'dd-label'});
  const btn = h('button', {type: 'button', class: 'dd-btn date-btn', 'aria-haspopup': 'dialog', 'aria-expanded': 'false'}, icon('calendar'), text, h('span', {class: 'dd-chev'}, icon('chevron')));
  const sync = () => {
    text.textContent = current ? dayDate(current).toLocaleDateString(locale(), {weekday: 'short', day: 'numeric', month: 'long', year: 'numeric'}) : t('noDueDate');
    btn.setAttribute('aria-label', [label, text.textContent].filter(Boolean).join(': '));
  };
  const picker = {el: h('div', {class: 'dd'}, btn), get value() { return current; }, set value(day) { current = day || ''; sync(); }};
  const daysFrom = day => Math.round((dayDate(day) - dayDate(isoDay(new Date()))) / 86400000);
  const choose = day => { current = day; sync(); closeDropdown(true); btn.dispatchEvent(new Event('change', {bubbles: true})); };
  function open() {
    closeDropdown();
    const today = isoDay(new Date());
    let month = (current || today).slice(0, 7);
    const pop = h('div', {class: 'dd-pop date-pop', role: 'dialog', tabindex: '-1', 'aria-label': label || t('dueDate')});
    const grid = h('div', {class: 'cal', role: 'grid'});
    const summary = h('p', {class: 'cal-summary small'});
    const endOfMonth = isoDay(new Date(dayDate(today).getFullYear(), dayDate(today).getMonth() + 1, 0));
    const shortcuts = [[t('dueTomorrow'), isoDay(dayDate(today, 1))], [t('dueInDays', {n: 3}), isoDay(dayDate(today, 3))],
      [t('dueInWeek'), isoDay(dayDate(today, 7))], [t('dueInTwoWeeks'), isoDay(dayDate(today, 14))], [t('dueEndOfMonth'), endOfMonth]]
      .filter(([, day], i, all) => day >= min && day <= max && all.findIndex(x => x[1] === day) === i);
    if (optional) shortcuts.unshift([t('noDueDate'), '']);
    const chips = h('div', {class: 'chips cal-shortcuts'}, shortcuts.map(([name, day]) => h('button', {type: 'button', class: 'btn secondary sm', 'aria-pressed': String(day === current), text: name, on: {click: () => choose(day)}})));
    const draw = () => {
      // The days the learners have, from today to the due day, are shaded like a report range.
      grid.replaceChildren(...monthCalendar({month, earliest: min, latest: max, pressed: day => day === current,
        dayClass: day => [day >= today && day <= current ? 'in' : '', day === today ? 'start' : '', day === current ? 'edge end' : ''],
        onDay: choose, onMonth: m => { month = m; draw(); place(); }}));
      const n = daysFrom(current);
      if (!current) { summary.textContent = t('noDueSummary'); return; }
      summary.textContent = t('dueSummary', {date: dayDate(current).toLocaleDateString(locale(), {dateStyle: 'full'})}) + ' · ' + (n === 0 ? t('dueTodayShort') : n === 1 ? t('dueTomorrow') : t('dueInDays', {n}));
    };
    draw();
    pop.append(chips, grid, summary);
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDropdown(true); } });
    pop.addEventListener('focusout', e => { if (e.relatedTarget && !pop.contains(e.relatedTarget) && e.relatedTarget !== btn) closeDropdown(); });
    // Shown in the top layer like the themed dropdowns, so a dialog's scrolling body never clips it.
    (btn.closest('dialog') || document.body).append(pop);
    if (pop.showPopover) { pop.popover = 'manual'; pop.showPopover(); }
    function place() {
      const r = btn.getBoundingClientRect(), width = Math.min(340, innerWidth - 16);
      pop.style.width = width + 'px';
      pop.style.maxHeight = (innerHeight - 16) + 'px';
      const height = pop.offsetHeight, below = innerHeight - r.bottom - 8, above = r.top - 8;
      const top = height <= below ? r.bottom + 4 : height <= above ? r.top - 4 - height : Math.max(8, innerHeight - 8 - height);
      pop.style.left = Math.max(8, Math.min(r.right - width, innerWidth - width - 8)) + 'px';
      pop.style.top = top + 'px';
    }
    place();
    const outside = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) closeDropdown(); };
    const scrolled = e => { if (e.target !== pop && !pop.contains(e.target)) closeDropdown(); };
    document.addEventListener('pointerdown', outside, true);
    addEventListener('scroll', scrolled, true);
    addEventListener('resize', closeDropdown);
    const cleanup = () => { document.removeEventListener('pointerdown', outside, true); removeEventListener('scroll', scrolled, true); removeEventListener('resize', closeDropdown); };
    openDropdown = {sel: picker, btn, list: pop, cleanup};
    btn.setAttribute('aria-expanded', 'true');
    (pop.querySelector('.day[aria-pressed=true]') || pop).focus({preventScroll: true});
  }
  btn.addEventListener('click', () => { if (openDropdown?.sel === picker) closeDropdown(); else open(); });
  sync();
  return picker;
}
function openList(sel, btn, sync) {
  closeDropdown();
  const options = [...sel.options];
  const usable = i => options[i] && !options[i].disabled;
  let active = usable(sel.selectedIndex) ? sel.selectedIndex : options.findIndex((_, i) => usable(i));
  const id = 'dd-' + (++dropdownCount);
  const list = h('ul', {class: 'dd-pop', role: 'listbox', id, tabindex: '-1', 'aria-label': btn.getAttribute('aria-label') || null});
  const rows = options.map((option, i) => option.disabled ? null : h('li', {role: 'option', id: id + '-' + i, class: 'dd-opt', 'aria-selected': String(i === sel.selectedIndex)},
    h('span', {text: option.textContent}), i === sel.selectedIndex ? icon('check') : null));
  let lastStage = -1;
  rows.forEach((row, i) => {
    if (!row) return;
    if (sel.dataset.topics && options.length === practiceOrder.length) {
      const stage = LESSON_STAGES.findIndex(ids => ids.includes(Number(options[i].value)));
      if (stage !== lastStage) list.append(h('li', {class: 'dd-stage', role: 'presentation', text: (stage + 1) + '. ' + t('stage' + stage)}));
      lastStage = stage;
    }
    list.append(row);
  });
  const highlight = (i, scroll = true) => {
    if (!usable(i)) return;
    rows[active]?.classList.remove('active');
    active = i;
    rows[i].classList.add('active');
    list.setAttribute('aria-activedescendant', rows[i].id);
    if (scroll) rows[i].scrollIntoView({block: 'nearest'});
  };
  const choose = i => {
    if (!usable(i)) return;
    const changed = i !== sel.selectedIndex;
    closeDropdown(true);
    if (changed) { sel.selectedIndex = i; sync(); sel.dispatchEvent(new Event('input', {bubbles: true})); sel.dispatchEvent(new Event('change', {bubbles: true})); }
  };
  const step = (from, direction) => { for (let i = from + direction; i >= 0 && i < options.length; i += direction) if (usable(i)) return i; return from; };
  let typed = '', typedAt = 0;
  list.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); highlight(step(active, 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(step(active, -1)); }
    else if (e.key === 'Home') { e.preventDefault(); highlight(step(-1, 1)); }
    else if (e.key === 'End') { e.preventDefault(); highlight(step(options.length, -1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDropdown(true); }
    else if (e.key === 'Tab') closeDropdown();
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      typed = (Date.now() - typedAt > 700 ? '' : typed) + e.key.toLocaleLowerCase(locale()); typedAt = Date.now();
      const match = options.findIndex((o, i) => usable(i) && o.textContent.toLocaleLowerCase(locale()).startsWith(typed));
      if (match >= 0) highlight(match);
    }
  });
  list.addEventListener('pointerdown', e => e.preventDefault());
  list.addEventListener('pointermove', e => { const row = e.target.closest('.dd-opt'); if (row) highlight(rows.indexOf(row), false); });
  list.addEventListener('click', e => { const row = e.target.closest('.dd-opt'); if (row) choose(rows.indexOf(row)); });
  // Shown in the top layer, inside an open dialog when there is one, so it is never clipped or blocked.
  (btn.closest('dialog') || document.body).append(list);
  if (list.showPopover) { list.popover = 'manual'; list.showPopover(); }
  const place = () => {
    const r = btn.getBoundingClientRect(), below = innerHeight - r.bottom - 8, above = r.top - 8;
    const width = Math.max(r.width, 170);
    list.style.minWidth = width + 'px';
    list.style.maxWidth = Math.max(width, Math.min(360, innerWidth - 16)) + 'px';
    const up = below < Math.min(list.scrollHeight, 240) && above > below;
    list.style.maxHeight = Math.max(120, Math.min(320, up ? above : below)) + 'px';
    list.style.left = Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8)) + 'px';
    list.style.top = (up ? r.top - 4 - list.offsetHeight : r.bottom + 4) + 'px';
  };
  place();
  const outside = e => { if (!list.contains(e.target) && !btn.contains(e.target)) closeDropdown(); };
  const scrolled = e => { if (e.target !== list && !list.contains(e.target)) closeDropdown(); };
  document.addEventListener('pointerdown', outside, true);
  addEventListener('scroll', scrolled, true);
  addEventListener('resize', closeDropdown);
  const cleanup = () => { document.removeEventListener('pointerdown', outside, true); removeEventListener('scroll', scrolled, true); removeEventListener('resize', closeDropdown); };
  openDropdown = {sel, btn, list, cleanup};
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-controls', id);
  highlight(active);
  list.focus({preventScroll: true});
}
// Every select that appears on the page is enhanced, whoever created it.
new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) {
    if (node.nodeType !== 1) continue;
    if (node.matches('select')) enhanceSelect(node);
    else for (const sel of node.querySelectorAll('select')) enhanceSelect(sel);
  }
}).observe(document.documentElement, {childList: true, subtree: true});
// ---------- Hover tips ----------
// One small popover for any element with data-tip, opened by hover, keyboard focus or a tap.
let tipBox = null, tipFor = null;
function hideTip() {
  tipFor?.removeAttribute('aria-describedby');
  tipBox?.remove();
  tipBox = tipFor = null;
}
function showTip(el) {
  if (tipFor === el && tipBox?.isConnected) return;
  hideTip();
  const {tip, tipTitle, tipNote} = el.dataset;
  tipBox = h('div', {class: 'tip', role: 'tooltip', id: 'tip'}, tipTitle ? h('b', {text: tipTitle}) : null,
    ...tip.split('\n').map(line => h('span', {text: line})), tipNote ? h('small', {text: tipNote}) : null);
  (el.closest('dialog') || document.body).append(tipBox);
  if (tipBox.showPopover) { tipBox.popover = 'manual'; tipBox.showPopover(); }
  tipFor = el;
  el.setAttribute('aria-describedby', 'tip');
  const r = el.getBoundingClientRect(), up = r.top > tipBox.offsetHeight + 14;
  tipBox.classList.toggle('below', !up);
  tipBox.style.left = Math.max(8, Math.min(r.left + r.width / 2 - tipBox.offsetWidth / 2, innerWidth - tipBox.offsetWidth - 8)) + 'px';
  tipBox.style.top = (up ? r.top - tipBox.offsetHeight - 8 : r.bottom + 8) + 'px';
}
document.addEventListener('pointerover', e => {
  const el = e.target.closest?.('[data-tip]');
  if (el) showTip(el); else if (tipFor) hideTip();
});
document.addEventListener('pointerout', e => { if (!e.relatedTarget && tipFor) hideTip(); });
document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (el) showTip(el); else if (tipFor) hideTip(); });
document.addEventListener('focusout', e => { if (e.target === tipFor) hideTip(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && tipFor) hideTip(); }, true);
addEventListener('scroll', () => { if (tipFor) hideTip(); }, true);
addEventListener('hashchange', hideTip);
// Keep report IDs stable while showing the five stages in game order.
const practiceOrder = LESSON_STAGES.flat();
const practiceLevels = [0, 1];
const topicSelect = (value, topics = practiceOrder) => {
  const field = select(topics.map(i => [i, topicName(i)]), value ?? 0);
  field.dataset.topics = 'true';
  return field;
};
const levelSelect = value => select(practiceLevels.map(i => [i, levelName(i)]), value === 0 ? 0 : 1);
function segmented(options, value, onChange, label) {
  const group = h('div', {class: 'seg', role: 'group', 'aria-label': label || null});
  for (const [v, text] of options) {
    group.append(h('button', {type: 'button', 'aria-pressed': String(String(v) === String(value)), text, on: {click: () => {
      for (const b of group.children) b.setAttribute('aria-pressed', 'false');
      group.children[options.findIndex(o => o[0] === v)].setAttribute('aria-pressed', 'true');
      onChange(v);
    }}}));
  }
  return group;
}
const shiftMonth = (ym, n) => { const d = dayDate(ym + '-01'); d.setMonth(d.getMonth() + n); return isoDay(d).slice(0, 7); };
function monthCalendar({month, earliest, latest, dayClass = () => [], pressed = () => false, onDay, onMonth}) {
  const today = isoDay(new Date());
  const first = dayDate(month + '-01'), offset = (first.getDay() + 6) % 7, length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weekdays = Array.from({length: 7}, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), {weekday: 'short'}));
  const prev = h('button', {type: 'button', class: 'btn ghost icon sm', 'aria-label': t('prevMonth'), disabled: month <= earliest.slice(0, 7), on: {click: () => onMonth(shiftMonth(month, -1))}}, icon('left'));
  const next = h('button', {type: 'button', class: 'btn ghost icon sm', 'aria-label': t('nextMonth'), disabled: month >= latest.slice(0, 7), on: {click: () => onMonth(shiftMonth(month, 1))}}, icon('right'));
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(h('span'));
  for (let d = 1; d <= length; d++) {
    const day = month + '-' + String(d).padStart(2, '0');
    cells.push(h('button', {type: 'button', class: ['day', ...dayClass(day), day === today ? 'today' : ''].filter(Boolean).join(' '),
      disabled: day > latest || day < earliest, 'aria-pressed': String(pressed(day)), 'aria-label': dayDate(day).toLocaleDateString(locale(), {dateStyle: 'full'}), text: d,
      on: {click: () => onDay(day)}}));
  }
  return [h('div', {class: 'cal-head'}, prev, h('strong', {text: first.toLocaleDateString(locale(), {month: 'long', year: 'numeric'})}), next),
    h('div', {class: 'cal-grid'}, weekdays.map(w => h('span', {class: 'wd', text: w})), cells)];
}
// A month calendar: the first click picks the start day, the second the end day. Shortcuts fill common ranges.
function openRangePicker() {
  const today = isoDay(new Date()), earliest = isoDay(dayDate(today, -730));
  let range = typeof period === 'number' ? {from: isoDay(dayDate(today, 1 - period)), to: today} : {...period};
  let picking = false, month = range.to.slice(0, 7);
  const summary = h('p', {class: 'cal-summary', 'aria-live': 'polite'});
  const grid = h('div', {class: 'cal', role: 'grid'});
  const spanDays = r => Math.round((dayDate(r.to) - dayDate(r.from)) / 86400000) + 1;
  function draw() {
    grid.replaceChildren(...monthCalendar({month, earliest, latest: today,
      dayClass: day => {
        const inRange = day >= range.from && day <= range.to;
        return [inRange ? 'in' : '', day === range.from || day === range.to ? 'edge' : '', day === range.from ? 'start' : '', day === range.to ? 'end' : ''];
      },
      pressed: day => day >= range.from && day <= range.to,
      onDay: day => {
        if (!picking) { range = {from: day, to: day}; picking = true; }
        else { range = day < range.from ? {from: day, to: range.from} : {from: range.from, to: day}; picking = false; }
        draw();
      },
      onMonth: m => { month = m; draw(); }}));
    summary.textContent = (range.from === range.to ? t('singleDay') : t('nDays', {n: spanDays(range)})) + ': ' + rangeText(range) + (picking ? ' · ' + t('pickEndDay') : '');
  }
  const monday = isoDay(dayDate(today, -((new Date().getDay() + 6) % 7)));
  const shortcuts = [
    [t('today'), {from: today, to: today}], [t('yesterday'), {from: isoDay(dayDate(today, -1)), to: isoDay(dayDate(today, -1))}],
    [t('thisWeek'), {from: monday, to: today}], [t('lastWeek'), {from: isoDay(dayDate(monday, -7)), to: isoDay(dayDate(monday, -1))}],
    [t('thisMonth'), {from: today.slice(0, 8) + '01', to: today}],
    [t('lastMonth'), {from: shiftMonth(today.slice(0, 7), -1) + '-01', to: isoDay(dayDate(today.slice(0, 8) + '01', -1))}]];
  const chips = h('div', {class: 'chips cal-shortcuts'}, shortcuts.map(([label, r]) => h('button', {type: 'button', class: 'btn secondary sm', text: label,
    on: {click: () => { range = r; picking = false; month = r.to.slice(0, 7); draw(); }}})));
  draw();
  modal({title: t('chooseDates'), subtitle: t('chooseDatesLead'), body: h('div', {class: 'stack'}, chips, grid, summary),
    actions: [{label: t('cancel')}, {label: t('showReport'), kind: 'primary', icon: 'check', run: () => {
      if (spanDays(range) > 366) throw Error(t('rangeTooLong'));
      setPeriod({...range});
    }}]});
}
// tint follows the colour rule in portal.css (sky activity/time, mint progress, peach attention/mistakes).
function meter(value, label) {
  return h('div', {class: 'meter', title: label || null}, h('div', {class: 'bar ' + tone(value)}, h('i', {style: `width:${value ?? 0}%`})), h('b', {text: fmtPct(value)}));
}
function badge(text, kind = '', iconName) { return h('span', {class: 'badge ' + kind}, iconName ? icon(iconName) : null, text); }
function emptyState(title, text, action) {
  return h('div', {class: 'empty'}, h('img', {class: 'pixel', src: botArt, alt: ''}), h('h3', {text: title}), text ? h('p', {text}) : null, action || null);
}
// tone picks one of the soft panel colours (sky, mint, sun, peach, aqua) defined in portal.css.
function card(title, subtitle, content, actions, tone) {
  return h('section', {class: 'card' + (tone ? ' tint-' + tone : '')}, (title || actions) ? h('div', {class: 'card-head'}, h('div', null, title ? h('h3', {text: title}) : null, subtitle ? h('p', {text: subtitle}) : null), actions || null) : null, content);
}
function later(build) {
  const box = h('div', {class: 'later'}, h('div', {class: 'skeleton', 'aria-busy': 'true', 'aria-label': t('loading')}, h('i'), h('i')));
  const version = renderVersion;
  Promise.resolve().then(build).then(node => { if (version === renderVersion) box.replaceChildren(...[node].flat(Infinity).filter(Boolean)); })
    .catch(error => { if (version === renderVersion) box.replaceChildren(h('div', {class: 'empty small', text: error.message})); });
  return box;
}
function toggle(checked, onChange, label) {
  const input = h('input', {type: 'checkbox', role: 'switch', 'aria-label': label});
  input.checked = Boolean(checked);
  input.addEventListener('change', async () => {
    const value = input.checked;
    input.disabled = true;
    try { await onChange(value); } catch (error) { input.checked = !value; toast(error.message, true); }
    finally { input.disabled = false; }
  });
  return h('span', {class: 'switch'}, input, h('span'));
}
async function copyText(text, message) {
  try { await navigator.clipboard.writeText(text); toast(message); return true; } catch { toast(t('copyFailed'), true); return false; }
}

// Student checklist used by topic work, groups and targeted work.
function studentPicker(learners, selected = [], {disabled = () => null, onChange} = {}) {
  const chosen = new Set(selected);
  const list = h('div', {class: 'pick-list'});
  const boxes = [];
  // The students chosen when the picker opens come first; the order then stays put while boxes change.
  for (const l of [...learners].sort((a, b) => chosen.has(b.id) - chosen.has(a.id))) {
    const reason = disabled(l);
    const box = h('input', {type: 'checkbox', disabled: Boolean(reason)});
    box.checked = !reason && chosen.has(l.id);
    box.addEventListener('change', () => { box.checked ? chosen.add(l.id) : chosen.delete(l.id); updateAll(); onChange?.(); });
    boxes.push([box, l, reason]);
    list.append(h('label', {class: 'pick' + (reason ? ' off' : '')}, box, avatar(l.nickname), h('span', {text: l.nickname}), reason ? h('small', {text: reason}) : null));
  }
  const all = h('input', {type: 'checkbox'});
  const updateAll = () => { const usable = boxes.filter(b => !b[2]); all.checked = usable.length > 0 && usable.every(([b]) => b.checked); };
  all.addEventListener('change', () => { for (const [b, l, reason] of boxes) if (!reason) { b.checked = all.checked; all.checked ? chosen.add(l.id) : chosen.delete(l.id); } onChange?.(); });
  updateAll();
  const el = h('div', {class: 'stack', style: 'gap:8px'}, h('label', {class: 'check'}, all, h('span', {text: t('selectAll')})), list);
  return {el, value: () => [...chosen].filter(id => boxes.some(([b, l]) => l.id === id && b.checked))};
}
// Whole class, a saved group or chosen students. onChange runs whenever the choice changes.
function targetPicker(room, initial = null, onChange) {
  const learners = membersOf(room).map(findLearner).filter(Boolean);
  const inClass = new Set(learners.map(l => l.id));
  const groups = groupsOf(room).map(g => ({...g, learners: g.learners.filter(id => inClass.has(id))}));
  let mode = initial?.length ? 'students' : '';
  const picker = studentPicker(learners, initial || [], {onChange});
  const groupSelect = select(groups.map(g => [g.id, g.name + ' (' + g.learners.length + ')']), groups[0]?.id);
  groupSelect.addEventListener('change', () => onChange?.());
  const holder = h('div');
  const show = () => holder.replaceChildren(!mode ? '' : mode === 'group' ? (groups.length ? groupSelect : h('p', {class: 'small', text: t('noGroupsYet')})) : mode === 'students' ? picker.el : h('p', {class: 'small', text: t('wholeClassHint', {n: learners.length})}));
  const seg = segmented([['class', t('targetClass')], GROUPS_ENABLED ? ['group', t('targetGroup')] : null, ['students', t('targetStudents')]].filter(Boolean), mode, value => { mode = value; show(); onChange?.(); }, t('whoGetsIt'));
  show();
  return {
    el: h('div', {class: 'field'}, h('span', {text: t('whoGetsIt')}), seg, holder),
    value() {
      if (!mode) throw Error(t('chooseStudents'));
      if (mode === 'class') return null;
      if (mode === 'group') {
        const g = groups.find(x => x.id === groupSelect.value);
        if (!g) throw Error(t('chooseGroup'));
        // An empty list would mean the whole class, so an empty group is refused here.
        if (!g.learners.length) throw Error(t('groupIsEmpty'));
        return g.learners;
      }
      const ids = picker.value(); if (!ids.length) throw Error(t('chooseStudents')); return ids;
    },
    // The learners chosen right now, without complaining about an empty choice.
    members() {
      if (!mode) return [];
      if (mode === 'class') return learners.map(l => l.id);
      if (mode === 'group') return groups.find(x => x.id === groupSelect.value)?.learners || [];
      return picker.value();
    }
  };
}
