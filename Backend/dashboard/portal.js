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
  userPlus:'M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM20 8v6M23 11h-6'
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
  if (vars) text = text.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');
  return text;
}
const topicName = i => (lang === 'tr' ? TOPICS_TR : TOPICS_EN)[i] ?? '?';
const levelName = i => t(['levelEasy', 'levelMedium', 'levelChallenge'][i] ?? 'levelEasy');
const skillName = (topic, level) => topicName(topic) + ' · ' + levelName(level);
const intensityName = i => t(['', 'intensityLight', 'intensityMedium', 'intensityStrong'][i] || 'intensityMedium');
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
const dateText = value => new Date(value).toLocaleDateString(locale(), {day: 'numeric', month: 'short', year: 'numeric'});
const dateTimeText = value => new Date(value).toLocaleString(locale(), {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
const isoDay = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const addDays = (days, from = new Date()) => isoDay(new Date(from.getTime() + days * 86400000));
function displayFact(fact) {
  const expression = String(fact || '').replace(/^\d+:/, '').replaceAll(' ', '');
  const missing = expression.match(/^(\d+)([+*/-])\d+=\?(\d+)$/);
  if (missing) return missing[1] + ' ' + OPS[missing[2]] + ' ? = ' + missing[3];
  const plain = expression.match(/^(\d+)([+*/-])(\d+)$/);
  return plain ? plain[1] + ' ' + OPS[plain[2]] + ' ' + plain[3] + ' = ?' : fact;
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
const gateway = (body, authenticated = false) => request('/functions/v1/accounts', body, {authenticated});
function setSession(result) {
  session = {...result, refreshAt: Date.now() + Math.max(0, Number(result.expires_in || 3600) - 60) * 1000};
  try { sessionStorage.setItem('starfall.refresh', session.refresh_token || ''); } catch { /* Memory session only. */ }
}

// ---------- Portal state and caches ----------
let state, view = 'teacher', renderVersion = 0;
let period = [7, 30, 90].includes(Number(store.get('starfall.period'))) ? Number(store.get('starfall.period')) : 30;
const overviews = new Map(), reports = new Map();
function invalidate() { overviews.clear(); reports.clear(); }
function getOverview(room) {
  const cacheKey = room + ':' + period;
  if (!overviews.has(cacheKey)) overviews.set(cacheKey, rpc('class_overview', {room, days: period}).catch(error => { overviews.delete(cacheKey); throw error; }));
  return overviews.get(cacheKey);
}
function getReport(learner) {
  const cacheKey = learner + ':' + period;
  if (!reports.has(cacheKey)) reports.set(cacheKey, rpc('learning_report', {learner, days: period}).catch(error => { reports.delete(cacheKey); throw error; }));
  return reports.get(cacheKey);
}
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
async function refreshAll(message) {
  invalidate();
  await loadState();
  render();
  if (message) toast(message);
}
const ownedClasses = () => state.classes.filter(c => c.owner);
// A parent's own children. Accounts a teacher created and still manages belong to the class instead.
const myLearners = () => state.learners.filter(l => l.owner && !l.managed);
const isManaged = learner => Boolean(learner?.owner && learner.managed);
const findLearner = id => state.learners.find(l => l.id === id);
const findClass = id => state.classes.find(c => c.id === id);
const membersOf = room => state.members.filter(m => m.class_id === room).map(m => m.learner_id);
const groupsOf = room => (state.groups || []).filter(g => g.class_id === room);
const classesOf = learner => state.classes.filter(c => state.members.some(m => m.class_id === c.id && m.learner_id === learner));
const teacherClassOf = learner => ownedClasses().find(c => membersOf(c.id).includes(learner));
const sharedLearners = () => state.learners.filter(l => !l.owner && !ownedClasses().some(c => membersOf(c.id).includes(l.id)));
const activeFocus = learner => (state.focus || []).find(f => f.learner === learner && (f.status === 'active' || f.status === 'paused'));
const canFocus = learner => learner && (learner.owner || learner.focus_allowed);

// ---------- Feedback ----------
function toast(message, error = false) {
  const item = h('div', {class: 'toast' + (error ? ' error' : ''), role: error ? 'alert' : 'status'},
    icon(error ? 'alert' : 'check'), h('span', {text: message}),
    h('button', {type: 'button', 'aria-label': t('close'), on: {click: () => item.remove()}}, icon('x')));
  $('toasts').append(item);
  setTimeout(() => item.remove(), error ? 8000 : 4500);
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
function modal({title, subtitle, body, actions = [], wide = false, dismissable = true, onClose}) {
  const dialog = h('dialog', {class: 'modal', 'aria-labelledby': 'modal-title'});
  if (wide) dialog.style.width = 'min(780px, calc(100vw - 24px))';
  const close = () => { dialog.close(); };
  dialog.addEventListener('close', () => { dialog.remove(); onClose?.(); });
  if (!dismissable) dialog.addEventListener('cancel', e => e.preventDefault());
  const foot = h('div', {class: 'modal-foot'});
  for (const action of actions) {
    const button = h('button', {type: 'button', class: 'btn ' + (action.kind || 'secondary')}, action.icon ? icon(action.icon) : null, action.label);
    button.addEventListener('click', () => busy(button, async () => { const keep = await action.run?.(button); if (keep !== false) close(); }));
    foot.append(button);
  }
  dialog.append(h('div', {class: 'modal-inner'},
    h('div', {class: 'modal-head'}, h('div', null, h('h2', {id: 'modal-title', text: title}), subtitle ? h('p', {text: subtitle}) : null),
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
const topicSelect = value => select(TOPICS_EN.map((_, i) => [i, topicName(i)]), value ?? 0);
const levelSelect = value => select([0, 1, 2].map(i => [i, levelName(i)]), value ?? 0);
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
function periodControl() {
  return segmented([[7, t('days7')], [30, t('days30')], [90, t('days90')]], period, value => {
    period = value; store.set('starfall.period', String(value)); render();
  }, t('period'));
}
function kpi(label, value, {sub, iconName, toneName} = {}) {
  return h('div', {class: 'kpi' + (toneName && toneName !== 'none' ? ' ' + toneName : '')},
    h('span', {class: 'label'}, iconName ? icon(iconName) : null, label), h('span', {class: 'value', text: value}), sub ? h('span', {class: 'sub', text: sub}) : null);
}
function meter(value, label) {
  return h('div', {class: 'meter', title: label || null}, h('div', {class: 'bar ' + tone(value)}, h('i', {style: `width:${value ?? 0}%`})), h('b', {text: fmtPct(value)}));
}
function badge(text, kind = '', iconName) { return h('span', {class: 'badge ' + kind}, iconName ? icon(iconName) : null, text); }
function emptyState(title, text, action) {
  return h('div', {class: 'empty'}, h('img', {class: 'pixel', src: botArt, alt: ''}), h('h3', {text: title}), text ? h('p', {text}) : null, action || null);
}
function card(title, subtitle, content, actions) {
  return h('section', {class: 'card'}, (title || actions) ? h('div', {class: 'card-head'}, h('div', null, title ? h('h3', {text: title}) : null, subtitle ? h('p', {text: subtitle}) : null), actions || null) : null, content);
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
  try { await navigator.clipboard.writeText(text); toast(message); } catch { toast(t('copyFailed'), true); }
}

// Student checklist used by focus, groups and targeted work.
function studentPicker(learners, selected = [], {disabled = () => null} = {}) {
  const chosen = new Set(selected);
  const list = h('div', {class: 'pick-list'});
  const boxes = [];
  for (const l of learners) {
    const reason = disabled(l);
    const box = h('input', {type: 'checkbox', disabled: Boolean(reason)});
    box.checked = !reason && chosen.has(l.id);
    box.addEventListener('change', () => { box.checked ? chosen.add(l.id) : chosen.delete(l.id); updateAll(); });
    boxes.push([box, l, reason]);
    list.append(h('label', {class: 'pick' + (reason ? ' off' : '')}, box, avatar(l.nickname), h('span', {text: l.nickname}), reason ? h('small', {text: reason}) : null));
  }
  const all = h('input', {type: 'checkbox'});
  const updateAll = () => { const usable = boxes.filter(b => !b[2]); all.checked = usable.length > 0 && usable.every(([b]) => b.checked); };
  all.addEventListener('change', () => { for (const [b, l, reason] of boxes) if (!reason) { b.checked = all.checked; all.checked ? chosen.add(l.id) : chosen.delete(l.id); } });
  updateAll();
  const el = h('div', {class: 'stack', style: 'gap:8px'}, h('label', {class: 'check'}, all, h('span', {text: t('selectAll')})), list);
  return {el, value: () => [...chosen].filter(id => boxes.some(([b, l]) => l.id === id && b.checked))};
}
// Whole class, a saved group or chosen students.
function targetPicker(room, initial = null) {
  const learners = membersOf(room).map(findLearner).filter(Boolean);
  const inClass = new Set(learners.map(l => l.id));
  const groups = groupsOf(room).map(g => ({...g, learners: g.learners.filter(id => inClass.has(id))}));
  let mode = initial?.length ? 'students' : 'class';
  const picker = studentPicker(learners, initial || []);
  const groupSelect = select(groups.map(g => [g.id, g.name + ' (' + g.learners.length + ')']), groups[0]?.id);
  const holder = h('div');
  const show = () => holder.replaceChildren(mode === 'group' ? (groups.length ? groupSelect : h('p', {class: 'small', text: t('noGroupsYet')})) : mode === 'students' ? picker.el : h('p', {class: 'small', text: t('wholeClassHint', {n: learners.length})}));
  const seg = segmented([['class', t('targetClass')], ['group', t('targetGroup')], ['students', t('targetStudents')]], mode, value => { mode = value; show(); }, t('whoGetsIt'));
  show();
  return {
    el: h('div', {class: 'field'}, h('span', {text: t('whoGetsIt')}), seg, holder),
    value() {
      if (mode === 'class') return null;
      if (mode === 'group') {
        const g = groups.find(x => x.id === groupSelect.value);
        if (!g) throw Error(t('chooseGroup'));
        // An empty list would mean the whole class, so an empty group is refused here.
        if (!g.learners.length) throw Error(t('groupIsEmpty'));
        return g.learners;
      }
      const ids = picker.value(); if (!ids.length) throw Error(t('chooseStudents')); return ids;
    }
  };
}
