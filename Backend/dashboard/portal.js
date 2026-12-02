'use strict';

const $ = id => document.getElementById(id);
const names = ['Addition','Subtraction','Make ten','Multiplication','Division','Mixed maths','Make twenty','Make zero','Doubles','Near doubles','Count by twos','Count by fives','Count by tens','Missing number'];
const modeNames = {expedition:'Adventure',endless:'Endless practice',topic:'Topic practice',activity:'Class activity'};
const operators = {'+':'+','-':'−','*':'×','/':'÷'};
let session, refreshPending, state, challenge, reportVersion = 0, authMode = 'login', portalVersion = 0;

function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value !== undefined) item.textContent = value;
  if (className) item.className = className;
  return item;
}

function notice(message = '', error = false) {
  $('notice').textContent = message;
  $('notice').hidden = !message;
  $('notice').classList.toggle('error', error);
  if (error) $('notice').scrollIntoView({block:'nearest'});
}

async function request(path, body, { method = 'POST', authenticated = true } = {}) {
  const options = { method, headers:{apikey:key}, cache:'no-store' };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (authenticated && session) {
    if (session.refresh_token && Date.now() >= session.refreshAt) {
      const currentVersion = portalVersion;
      refreshPending ??= request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token},{authenticated:false})
        .then(result => { if (portalVersion === currentVersion) setSession(result); })
        .catch(() => { if (portalVersion === currentVersion) signedOut(); throw Error('Your session expired. Sign in again.'); })
        .finally(() => { refreshPending = undefined; });
      await refreshPending;
    }
    if (!session) throw Error('Sign in again to continue.');
    options.headers.Authorization = 'Bearer ' + session.access_token;
  }
  let response;
  try { response = await fetch(api + path,options); }
  catch { throw Error('Could not connect. Check your internet connection and try again.'); }
  const result = await response.text();
  let payload;
  if (result) {
    try { payload = JSON.parse(result); } catch { throw Error('The service sent an unexpected reply. Try again shortly.'); }
  }
  if (!response.ok) throw Error(payload?.message || payload?.error_description || payload?.msg || payload?.error || 'That request could not be completed.');
  return payload;
}

const rpc = (name, body = {}) => request('/rest/v1/rpc/' + name, body);
const gateway = (body, authenticated = false) => request('/functions/v1/accounts', body, {authenticated});

function handle(target, event, action) {
  target.addEventListener(event, async e => {
    e.preventDefault();
    if (target.dataset.busy) return;
    target.dataset.busy = 'true';
    const button = e.submitter || (target.tagName === 'BUTTON' ? target : null);
    if (button) button.disabled = true;
    notice();
    try { await action(e); }
    catch (error) { notice(error.message,true); }
    finally {
      delete target.dataset.busy;
      if (button) button.disabled = false;
    }
  });
}

function setSession(result) {
  session = {...result,refreshAt:Date.now() + Math.max(0,Number(result.expires_in || 3600) - 60) * 1000};
}

function signedOut() {
  portalVersion++;
  reportVersion++;
  session = state = undefined;
  $('portal').hidden = $('logout').hidden = true;
  $('welcome').hidden = false;
  for (const id of ['report','roster','access-list','published','board-rows','student-login-hint',
    'progress-room','progress-learner','class-room','activity-room','join-learner','access-learner','challenge-learner'])
    $(id).replaceChildren();
  clearChallenge();
  $('auth-form').reset();
  $('student-login').reset();
  $('share').reset();
  $('question-rows').replaceChildren();
  addQuestion();
  showAuth('login');
  for (const id of ['create-class','join-class','activity-form','add-learner']) $(id).reset();
}

function showAuth(mode) {
  authMode = mode;
  const signup = mode === 'signup', recover = mode === 'recover', reset = mode === 'reset';
  $('auth-title').textContent = signup ? 'Create your account' : recover ? 'Reset your password' : reset ? 'Choose a new password' : 'Welcome back';
  $('auth-copy').textContent = signup ? 'Use your own email. You can set up student sign-ins after you confirm your account.' :
    recover ? 'Enter the username or email on your adult account.' :
    reset ? 'Use at least 12 characters.' : 'Sign in with your parent or teacher account.';
  const edit = $('auth-form').elements;
  $('login-label').hidden = reset;
  $('login-label').firstChild.textContent = signup ? 'Username ' : 'Username or email ';
  edit.login.required = !reset;
  edit.login.pattern = signup ? '[A-Za-z0-9_]{3,24}' : '.*';
  edit.login.title = signup ? '3 to 24 letters, numbers or underscores' : '';
  $('signup-email').hidden = $('attest').hidden = !signup;
  edit.email.required = edit.attest.required = signup;
  $('password-label').hidden = recover;
  edit.password.required = !recover;
  edit.password.minLength = reset || signup ? 12 : 1;
  edit.password.autocomplete = reset || signup ? 'new-password' : 'current-password';
  edit.password.value = '';
  $('auth-submit').textContent = signup ? 'Create account' : recover ? 'Send reset link' : reset ? 'Save password' : 'Sign in';
  $('switch-auth').hidden = reset;
  $('switch-auth').textContent = mode === 'login' ? 'Create an account' : 'Back to sign in';
  $('recover').hidden = mode !== 'login';
  $('google').hidden = mode !== 'login' || $('google').dataset.available !== 'yes';
}

function options(id, list, empty, preferred) {
  const select = $(id);
  const old = preferred ?? select.value;
  select.replaceChildren();
  if (empty !== null || !list.length) {
    const option = element('option',empty || 'None available');
    option.value = '';
    option.disabled = empty === null;
    select.append(option);
  }
  for (const [value,label] of list) {
    const option = element('option',label);
    option.value = value;
    select.append(option);
  }
  if ([...select.options].some(o => o.value === old && !o.disabled)) select.value = old;
  if (!list.length) select.disabled = true;
  else select.disabled = false;
}

function showPage(name) {
  for (const tab of document.querySelectorAll('[data-page]')) {
    const active = tab.dataset.page === name;
    $(tab.dataset.page).hidden = !active;
    if (active) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  if (name === 'progress') void loadReport();
}

async function refresh(preferred = {}) {
  const version = portalVersion;
  const data = await rpc('portal_state');
  if (version !== portalVersion) return;
  state = data;
  $('welcome').hidden = true;
  $('portal').hidden = $('logout').hidden = false;
  const classes = state.classes.map(c => [c.id,c.name]);
  const owned = state.learners.filter(l => l.owner).map(l => [l.id,l.nickname]);
  options('progress-room',classes,'All students');
  options('class-room',classes,null,preferred.room);
  options('activity-room',state.classes.filter(c => c.owner).map(c => [c.id,c.name]),null,preferred.room);
  options('join-learner',owned,null);
  $('join-class').querySelector('button').disabled = !owned.length;
  options('access-learner',owned,null,preferred.learner);
  renderLearnerPicker();
  renderClass();
  renderAccess();
  renderActivities();
  if (!$('progress').hidden) await loadReport();
}

function renderLearnerPicker() {
  const room = $('progress-room').value;
  const ids = new Set(state.members.filter(m => m.class_id === room).map(m => m.learner_id));
  options('progress-learner',state.learners.filter(l => !room || ids.has(l.id)).map(l => [l.id,l.nickname]),null);
}

function actionButton(label, action, className = 'secondary') {
  const button = element('button',label,className);
  button.type = 'button';
  handle(button,'click',action);
  return button;
}

function renderClass() {
  const area = $('roster');
  const room = state.classes.find(c => c.id === $('class-room').value);
  area.replaceChildren();
  $('class-tools').hidden = !room;
  $('board-rows').replaceChildren();
  clearChallenge();
  if (!room) {
    area.append(element('p','Create a class or join one to see it here.','empty'));
    return;
  }
  const code = element('code',room.id,'code');
  area.append(element('h3',room.name),element('p','Teacher: '+room.teacher),element('small','Class code'),code);
  if (navigator.clipboard) area.append(actionButton('Copy class code',async () => {
    await navigator.clipboard.writeText(room.id);
    notice('Class code copied.');
  }));
  const members = state.members.filter(m => m.class_id === room.id);
  const memberIds = new Set(members.map(m => m.learner_id));
  const ownStudents = state.learners.filter(l => l.owner && memberIds.has(l.id));
  options('challenge-learner',ownStudents.map(l => [l.id,l.nickname]),null);
  $('challenge-tools').hidden = !ownStudents.length;
  if (!members.length) area.append(element('p','Share the class code with parents so they can add their students.','empty'));
  for (const membership of members) {
    const learner = state.learners.find(l => l.id === membership.learner_id);
    if (!learner) continue;
    const row = element('div',undefined,'list-row');
    const label = element('div',learner.nickname);
    const buttons = element('div',undefined,'button-row');
    buttons.append(actionButton('View progress',async () => {
      $('progress-room').value = room.id;
      renderLearnerPicker();
      $('progress-learner').value = learner.id;
      showPage('progress');
    },'quiet'));
    if (learner.owner || room.owner) buttons.append(actionButton(learner.owner ? 'Leave class' : 'Remove',async () => {
      if (!confirm('Remove ' + learner.nickname + ' from ' + room.name + '? Their parent can use a class code to join again.')) return;
      await rpc(learner.owner ? 'leave_class' : 'remove_class_member',{room:room.id,learner:learner.id});
      await refresh();
      notice('Class membership removed.');
    },'quiet danger'));
    row.append(label,buttons);
    area.append(row);
  }
}

function renderAccess() {
  const learner = state.learners.find(l => l.id === $('access-learner').value);
  $('login-card').hidden = !learner;
  $('student-login').reset();
  if (!learner) return;
  const edit = $('student-login').elements;
  $('student-username-label').hidden = Boolean(learner.login);
  edit.username.required = !learner.login;
  $('student-password-label').firstChild.textContent = learner.login ? 'New password ' : 'Password ';
  $('student-login').querySelector('button').textContent = learner.login ? 'Reset student password' : 'Create student login';
  $('student-login-hint').textContent = learner.login ?
    'In the game, choose Sign in and enter the username ' + learner.login + '. You can reset their password here.' :
    'Choose a username and a password of at least 12 characters. Give both to the student privately. They can sign in to the game without an email address.';
  $('comparisons').checked = learner.comparisons;
  $('access-list').replaceChildren(...state.accesses.filter(a => a.learner === learner.id).map(a => {
    const row = element('div',undefined,'list-row');
    row.append(element('div',a.username + ' · ' + a.kind), actionButton('Remove access',async () => {
      await rpc('revoke_adult',{learner:learner.id,adult:a.adult});
      await refresh();
      notice('Direct access removed.');
    },'quiet danger'));
    return row;
  }));
}

function addQuestion(question = {left:'',op:'+',right:''}) {
  if ($('question-rows').children.length >= 20) return;
  const row = element('div',undefined,'question-row');
  const number = element('span');
  number.setAttribute('aria-hidden','true');
  const left = element('input'), right = element('input'), op = element('select');
  for (const [input,value] of [[left,question.left],[right,question.right]]) {
    input.type = 'number';
    input.min = 0;
    input.max = 999;
    input.step = 1;
    input.inputMode = 'numeric';
    input.required = true;
    input.value = value;
    input.addEventListener('input',() => {
      right.setCustomValidity('');
      right.removeAttribute('aria-invalid');
    });
  }
  const operationNames = {'+':'Add (+)','-':'Subtract (−)','*':'Multiply (×)','/':'Divide (÷)'};
  for (const value of Object.keys(operators)) {
    const item = element('option',operators[value]);
    item.value = value;
    item.setAttribute('aria-label',operationNames[value]);
    op.append(item);
  }
  op.value = question.op;
  op.addEventListener('change',() => {
    right.setCustomValidity('');
    right.removeAttribute('aria-invalid');
  });
  const remove = actionButton('×',async () => {
    row.remove();
    numberQuestions();
    $('add-question').focus();
  });
  row.append(number,left,op,right,remove);
  $('question-rows').append(row);
  numberQuestions();
  return left;
}

function numberQuestions() {
  const rows = [...$('question-rows').children];
  rows.forEach((row,i) => {
    const stage = 'Question ' + (i+1);
    row.children[0].textContent = i+1;
    ['first number','operation','second number'].forEach((label,index) => row.children[index+1].setAttribute('aria-label',stage+' '+label));
    row.children[4].setAttribute('aria-label','Remove '+stage.toLowerCase());
    row.children[4].disabled = rows.length <= 1;
  });
  $('add-question').disabled = rows.length >= 20;
}

function renderActivities() {
  $('activity-form').querySelector('[type=submit]').disabled = !$('activity-room').value;
  $('topic-tools').hidden = !$('activity-room').value;
  const entries = state.activities;
  const list = $('published');
  list.replaceChildren();
  if (!entries.length) list.append(element('p','Published activities appear here and in the class’s game menu.','empty'));
  for (const activity of entries) {
    const details = element('details');
    details.append(element('summary',activity.title + ' · ' + activity.room + (activity.archived ? ' (archived)' : '')));
    const questions = element('ol');
    for (const q of activity.questions) questions.append(element('li',q.left+' '+operators[q.op]+' '+q.right+' = ?'));
    details.append(questions);
    if (!activity.archived && state.classes.some(c => c.owner && c.id === activity.class_id)) {
      details.append(actionButton('Archive',async () => {
        if (!confirm('Archive this activity? It will disappear from students’ activity lists. Previous runs will remain in Progress.')) return;
        await rpc('archive_activity',{activity:activity.id});
        await refresh();
        notice('Activity archived.');
      }));
    }
    list.append(details);
  }
  if (state.assignments.length) list.append(table('Topic assignments',['Class','Topic','Questions','Due'],state.assignments.map(a => [
    state.classes.find(c => c.id === a.class_id)?.name ?? '',names[a.topic],a.target,a.due_on
  ])));
}

function duration(seconds) {
  if (seconds < 60) return seconds + ' sec';
  if (seconds < 3600) return Math.floor(seconds/60) + ' min';
  return Math.floor(seconds/3600) + ' hr ' + Math.floor(seconds%3600/60) + ' min';
}

function table(title, columns, rows) {
  const wrapper = element('div',undefined,'table-scroll');
  const body = element('table'), head = element('thead'), line = element('tr'), content = element('tbody');
  for (const column of columns) {
    const th = element('th',column);
    th.scope = 'col';
    line.append(th);
  }
  head.append(line);
  for (const row of rows) {
    const tr = element('tr');
    for (const value of row) tr.append(element('td',value));
    content.append(tr);
  }
  body.append(element('caption',title),head,content);
  wrapper.append(body);
  return wrapper;
}

function disclosure(title, content) {
  const details = element('details');
  details.append(element('summary',title),content);
  return details;
}

function displayFact(fact) {
  const expression = fact.replace(/^\d+:/,'').replaceAll(' ','');
  const missing = expression.match(/^(\d+)([+*/-])\d+=\?(\d+)$/);
  if (missing) return missing[1] + ' ' + operators[missing[2]] + ' ? = ' + missing[3];
  const equation = expression.match(/^(\d+)([+*/-])(\d+)$/);
  return equation ? equation[1] + ' ' + operators[equation[2]] + ' ' + equation[3] + ' = ?' : fact;
}

async function loadReport() {
  const version = ++reportVersion;
  const learner = $('progress-learner').value, panel = $('report');
  panel.replaceChildren();
  if (!learner) {
    panel.append(element('p','There are no students in this view yet. Join a class or add a student under Student access.','empty'));
    return;
  }
  panel.append(element('p','Loading progress…','empty'));
  let report;
  try { report = await rpc('learning_report',{learner,days:Number($('period').value)}); }
  catch(error) {
    if (version === reportVersion) panel.replaceChildren(element('p',error.message,'empty'));
    return;
  }
  if (version !== reportVersion) return;
  panel.replaceChildren();
  if (!report.answers && !report.session_count && !report.help && !report.examples) {
    panel.append(element('p','No play has been recorded in this period. Ask the student to sign in to the game before playing.','empty'));
    return;
  }
  const metrics = element('div',undefined,'metric-grid');
  for (const [label,value] of [
    ['Correct answers',report.correct + ' / ' + report.answers],
    ['Independent first checks',report.independent],
    ['Mistakes',report.mistakes],
    ['Help requests',report.help],
    ['Multiple choice',report.choices],
    ['Number pad',report.keypad],
    ['Active play',duration(report.seconds)],
    ['Sessions',report.session_count]
  ]) {
    const metric = element('div',undefined,'metric');
    metric.append(element('strong',value),element('span',label));
    metrics.append(metric);
  }
  panel.append(metrics,element('p','Play time and input methods are available from updated games. Independent checks count first answers in regular play without help.','small'));
  if (report.supported || report.examples) panel.append(element('p',report.supported + ' first answers used help · ' + report.examples + ' worked examples completed','small'));
  if (report.topics.length) panel.append(table('By topic',['Topic','First checks correct','Mistakes'],report.topics.map(t => [names[t.topic],t.first_correct+' / '+t.questions,t.mistakes])));
  if (report.repeated.length) panel.append(disclosure('Repeated mistakes',table('Questions missed more than once',['Question','Mistakes'],report.repeated.map(r => [displayFact(r.fact),r.mistakes]))));
  const date = value => new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  if (report.sessions.length) panel.append(disclosure('Recent sessions',table('Last 10 sessions',['Mode','Active play','Last activity'],report.sessions.map(s => [modeNames[s.mode],duration(s.seconds),date(s.last_seen)]))));
  if (report.runs.length) panel.append(disclosure('Class activity runs',table('Recent activity runs',['Activity','Stages answered','Correct','Last activity'],report.runs.map(r => [r.title,r.answered+' / '+r.total,r.correct,date(r.last_seen)]))));
}

handle($('auth-form'),'submit',async () => {
  const form = $('auth-form').elements, login = form.login.value.trim();
  const identity = login.includes('@') ? {email:login} : {username:login};
  const password = form.password.value;
  form.password.value = '';
  if (authMode === 'signup') {
    const result = await gateway({action:'signup',username:login,email:form.email.value.trim(),password,parentAccepted:'yes',portal:true});
    showAuth('login');
    notice(result.message);
  } else if (authMode === 'recover') {
    const result = await gateway({action:'recover',...identity});
    showAuth('login');
    notice(result.message);
  } else if (authMode === 'reset') {
    await request('/auth/v1/user',{password},{method:'PUT'});
    signedOut();
    notice('Password updated. Sign in again with your new password.');
  } else {
    const result = await gateway({action:'login',...identity,password});
    setSession(result.session);
    try { await refresh(); } catch(error) { signedOut(); throw error; }
    showPage('progress');
  }
});
$('switch-auth').onclick = () => { notice(); showAuth(authMode === 'login' ? 'signup' : 'login'); };
$('recover').onclick = () => { notice(); showAuth('recover'); };
handle($('logout'),'click',async () => {
  try { await request('/auth/v1/logout',{}); } finally { signedOut(); }
});
handle($('refresh'),'click',refresh);
for (const tab of document.querySelectorAll('[data-page]')) tab.onclick = () => showPage(tab.dataset.page);
$('progress-room').onchange = () => { renderLearnerPicker(); void loadReport(); };
$('progress-learner').onchange = $('period').onchange = loadReport;
$('class-room').onchange = renderClass;
$('access-learner').onchange = renderAccess;

function clearChallenge() {
  challenge = undefined;
  $('challenge-question').hidden = true;
  $('challenge-answer').value = '';
  $('challenge-feedback').textContent = '';
}

$('challenge-learner').onchange = clearChallenge;
for (const id of ['board-topic','board-level']) $(id).onchange = () => {
  clearChallenge();
  $('board-rows').replaceChildren();
};
handle($('show-board'),'click',async () => {
  const room = $('class-room').value, topic = Number($('board-topic').value), difficulty = Number($('board-level').value);
  const result = await rpc('class_board',{room,topic,difficulty});
  if ($('class-room').value !== room || Number($('board-topic').value) !== topic || Number($('board-level').value) !== difficulty) return;
  $('board-rows').replaceChildren(result.rows.length ?
    table('This week’s class scores',['Student','Points'],result.rows.map(row => [row.nickname,row.points])) :
    element('p','There are no opted-in scores for this topic yet.','empty'));
});
handle($('new-challenge'),'click',async () => {
  clearChallenge();
  const room = $('class-room').value, learner = $('challenge-learner').value;
  const result = await rpc('new_challenge',{learner,topic:Number($('board-topic').value),difficulty:Number($('board-level').value)});
  if ($('class-room').value !== room || $('challenge-learner').value !== learner) return;
  challenge = result;
  $('challenge-prompt').textContent = result.prompt;
  $('challenge-question').hidden = false;
  $('challenge-answer').focus();
});
handle($('challenge-tools'),'submit',async () => {
  if (!challenge) return;
  const id = challenge.id;
  const result = await rpc('answer_challenge',{challenge:id,value:Number($('challenge-answer').value),helped:false});
  if (challenge?.id !== id) return;
  clearChallenge();
  $('challenge-feedback').textContent = result.correct ? 'Correct!' : 'The answer was ' + result.answer + '.';
});
handle($('assign-topic'),'submit',async () => {
  const form = $('assign-topic'), room = $('activity-room').value;
  await request('/rest/v1/assignments',{
    class_id:room,topic:Number($('assign-topic-name').value),difficulty:Number(form.elements.difficulty.value),
    target:Number(form.elements.target.value),due_on:form.elements.due.value
  });
  form.reset();
  await refresh({room});
  notice('Topic practice assigned.');
});

handle($('create-class'),'submit',async () => {
  const form = $('create-class');
  const room = await rpc('create_class',{name:form.elements.name.value.trim()});
  form.reset();
  await refresh({room});
  notice('Class created. Share its code with parents.');
});
handle($('join-class'),'submit',async () => {
  const code = $('join-class').elements.code.value.trim();
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(code)) throw Error('Paste the full class code from the teacher.');
  const room = await rpc('join_class',{learner:$('join-learner').value,code});
  $('join-class').elements.code.value = '';
  await refresh({room});
  notice('Student joined the class.');
});
handle($('add-learner'),'submit',async () => {
  const form = $('add-learner');
  const learner = await rpc('add_learner',{nickname:form.elements.nickname.value.trim()});
  form.reset();
  await refresh({learner});
  notice('Student profile added. You can set up their sign-in here.');
});
handle($('student-login'),'submit',async () => {
  const form = $('student-login').elements;
  const password = form.password.value;
  form.password.value = '';
  const result = await gateway({action:'student_login',learner:$('access-learner').value,username:form.username.value.trim(),password},true);
  await refresh();
  notice(result.message + '. Username: ' + result.username);
});
handle($('share'),'submit',async () => {
  const form = $('share');
  await rpc('link_adult',{learner:$('access-learner').value,email:form.elements.email.value.trim(),kind:form.elements.role.value});
  form.reset();
  await refresh();
  notice('Progress shared.');
});
handle($('comparisons'),'change',async () => {
  const enabled = $('comparisons').checked;
  try { await rpc('set_comparisons',{learner:$('access-learner').value,enabled}); await refresh(); }
  catch (error) { $('comparisons').checked = !enabled; throw error; }
});
$('add-question').onclick = () => addQuestion()?.focus();
handle($('activity-form'),'submit',async () => {
  const questions = [];
  for (const row of $('question-rows').children) {
    const [,left,op,right] = row.children;
    const a = Number(left.value), b = Number(right.value);
    const invalid = op.value === '+' && a+b>999 || op.value === '*' && a*b>999 ? 'Use numbers with an answer no higher than 999.' :
      op.value === '-' && a<b ? 'The first number must be at least as large as the second.' :
      op.value === '/' && (b===0 || a%b!==0) ? 'Use a nonzero divisor and a whole-number answer.' : '';
    if (invalid) {
      right.setCustomValidity(invalid);
      right.setAttribute('aria-invalid','true');
      right.reportValidity();
      return;
    }
    questions.push({left:a,op:op.value,right:b});
  }
  const room = $('activity-room').value;
  await rpc('publish_activity',{room,title:$('activity-form').elements.title.value.trim(),questions});
  $('activity-form').elements.title.value = '';
  $('question-rows').replaceChildren();
  addQuestion();
  await refresh({room});
  notice('Activity published. Students can open it in Learn maths → Class activities.');
});

const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
handle($('google'),'click',async () => {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem('starfall.pkce',verifier);
  const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  location.href = api + '/auth/v1/authorize?' + new URLSearchParams({provider:'google',redirect_to:location.origin+location.pathname,code_challenge:challenge,code_challenge_method:'s256'});
});

async function initialize() {
  addQuestion();
  for (const id of ['board-topic','assign-topic-name']) options(id,names.map((name,i) => [String(i),name]),null);
  showAuth('login');
  const code = new URL(location.href).searchParams.get('code');
  const hash = new URLSearchParams(location.hash.slice(1));
  if (location.search || location.hash) history.replaceState(null,'',location.pathname);
  try {
    if (hash.get('error')) throw Error('This sign-in link has expired or could not be used. Sign in or request a new link.');
    if (code) {
      const verifier = sessionStorage.getItem('starfall.pkce');
      sessionStorage.removeItem('starfall.pkce');
      if (!verifier) throw Error('Restart Google sign-in in this browser.');
      setSession(await request('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:verifier},{authenticated:false}));
      await refresh();
    } else if (hash.get('access_token')) {
      setSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token'),expires_in:hash.get('expires_in')});
      if (hash.get('type') === 'recovery') showAuth('reset');
      else await refresh();
    }
  } catch (error) { signedOut(); notice(error.message,true); }
  try {
    const settings = await request('/auth/v1/settings',undefined,{method:'GET',authenticated:false});
    if (settings.external?.google) {
      $('google').dataset.available = 'yes';
      $('google').hidden = authMode !== 'login';
    }
  } catch { /* Password sign-in remains available. */ }
}

void initialize();
