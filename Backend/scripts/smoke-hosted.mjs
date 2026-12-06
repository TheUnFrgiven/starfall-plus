import { randomBytes, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const usage = `Usage: npm run test:hosted -- --create-fixtures

Required environment variables:
  STARFALL_SUPABASE_URL   New project's HTTPS API URL
  STARFALL_PUBLISHABLE_KEY   Publishable key (legacy anon key also accepted)
  STARFALL_DASHBOARD_URL  Deployed portal HTTPS URL, for CORS verification
  STARFALL_TEST_EMAIL     Existing, confirmed adult test account
  STARFALL_TEST_PASSWORD  Its password (never printed)

Creates a uniquely named SMOKE class, student account and two-question activity.
Records two runs and leaves these recognizable fixtures for inspection.
Does not send email, create an adult, use an admin key, or delete existing data.
This verifies hosted APIs, not browser rendering, SMTP delivery, or Unity builds.`;

function requireValue(env, name) {
  if (!env[name]) throw Error(`Missing ${name}. Use --help for setup.`);
  return env[name];
}

function httpsUrl(value, name) {
  let url;
  try { url = new URL(value); } catch { throw Error(`${name} must be an HTTPS URL.`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error(`${name} must be an HTTPS URL without credentials, query, or fragment.`);
  return url;
}

export function readConfig(env) {
  const endpoint = httpsUrl(requireValue(env, 'STARFALL_SUPABASE_URL').trim(), 'STARFALL_SUPABASE_URL');
  if (endpoint.pathname !== '/') throw Error('STARFALL_SUPABASE_URL must be the project root URL.');
  const portal = httpsUrl(requireValue(env, 'STARFALL_DASHBOARD_URL').trim(), 'STARFALL_DASHBOARD_URL');
  const key = requireValue(env, 'STARFALL_PUBLISHABLE_KEY').trim();
  let anon = false;
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    const [header, payload, signature, extra] = key.split('.');
    if (header && payload && signature && extra === undefined) {
      try { anon = JSON.parse(Buffer.from(payload, 'base64url').toString()).role === 'anon'; } catch { /* Reject malformed keys. */ }
    }
    if (!anon) throw Error('Use a publishable or legacy anon key. Server keys are rejected.');
  }
  return {
    api: endpoint.origin, origin: portal.origin, key,
    email: requireValue(env, 'STARFALL_TEST_EMAIL').trim(),
    password: requireValue(env, 'STARFALL_TEST_PASSWORD'),
  };
}

const check = (condition, message) => { if (!condition) throw Error(message); };

export async function runSmoke(config, { fetchImpl = fetch, log = console.log } = {}) {
  // Neither server response bodies nor request credentials are included in errors or logs.
  async function request(path, { body, token, method = 'POST', label = path } = {}) {
    let response;
    try {
      response = await fetchImpl(config.api + path, {
        method, signal: AbortSignal.timeout(20000),
        headers: {
          apikey: config.key, 'Content-Type': 'application/json', Origin: config.origin,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch { throw Error(`${label}: network request failed or timed out.`); }
    let data = null;
    try { data = await response.json(); } catch { /* Empty and non-JSON responses handled below. */ }
    return { response, data };
  }
  const statusError = (label, response) => Error(`${label}: unexpected HTTP ${response.status}. Check the deployed service logs.`);
  async function rpc(name, body, token) {
    const result = await request('/rest/v1/rpc/' + name, { body, token, label: name });
    if (!result.response.ok) throw statusError(name, result.response);
    return result.data;
  }
  async function gateway(body, token) {
    const result = await request('/functions/v1/accounts', { body, token, label: `accounts/${body.action}` });
    if (!result.response.ok) throw statusError(`accounts/${body.action}`, result.response);
    check(result.response.headers.get('access-control-allow-origin') === config.origin, 'Account gateway CORS origin does not match the portal.');
    return result.data;
  }
  async function denied(name, body, token) {
    const { response } = await request('/rest/v1/rpc/' + name, { body, token, label: name });
    check([401, 403].includes(response.status), `${name}: expected authorization denial (401/403), received HTTP ${response.status}.`);
  }
  const id = () => randomUUID().replaceAll('-', '');
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const suffix = randomBytes(3).toString('hex');
  const fixture = `SMOKE ${stamp}-${suffix}`;
  log(`Target: ${config.api}; portal origin: ${config.origin}`);
  log(`Fixture: ${fixture}. Test records will remain for inspection.`);

  // Detect wrong project, missing schema, and bad gateway origin before creating any fixtures.
  const preflight = await request('/functions/v1/accounts', { method: 'OPTIONS', label: 'Gateway preflight' });
  check(preflight.response.status === 204, `Gateway preflight: expected 204, received ${preflight.response.status}.`);
  check(preflight.response.headers.get('access-control-allow-origin') === config.origin, 'Gateway preflight rejected the portal origin.');
  await denied('portal_state', {});
  const anonymousTable = await request('/rest/v1/learners?select=id&limit=1', { method: 'GET', label: 'Anonymous learner read' });
  check([401, 403].includes(anonymousTable.response.status), `Anonymous learner read: expected 401/403, received ${anonymousTable.response.status}.`);
  const signedIn = await gateway({ action: 'login', email: config.email, password: config.password });
  const adult = signedIn?.session?.access_token;
  check(typeof adult === 'string' && adult.length > 0, 'Adult login did not return a session.');
  const portal = await rpc('portal_state', {}, adult);
  check(Array.isArray(portal?.classes) && Array.isArray(portal?.learners), 'Adult portal state has an unexpected shape.');
  log('PASS: portal CORS, anonymous access rejection, adult sign-in and portal state.');

  const room = await rpc('create_class', { name: fixture }, adult);
  check(typeof room === 'string', 'Class creation did not return an ID.');
  log(`Created class: ${room}`);
  const created = await rpc('create_class_students', { room, names: [`SMOKE ${suffix}`] }, adult);
  const learner = created?.[0]?.id;
  check(typeof learner === 'string', 'Managed student creation did not return an ID.');
  log(`Created learner: ${learner}`);
  const username = `smoke_${randomBytes(8).toString('hex')}`;
  const studentPassword = randomBytes(24).toString('base64url');
  const provisioned = await gateway({ action: 'student_login', learner, username, password: studentPassword }, adult);
  check(provisioned?.username === username, 'Student provisioning returned an unexpected username.');
  const studentLogin = await gateway({ action: 'login', username, password: studentPassword });
  const student = studentLogin?.session?.access_token;
  check(typeof student === 'string' && student.length > 0, 'Student login did not return a session.');
  const studentState = await rpc('account_state', {}, student);
  check(studentState?.student === true && studentState.learners?.length === 1 && studentState.learners[0].id === learner, 'Student session is not scoped to the new learner.');
  await denied('portal_state', {}, student);
  await denied('create_class', { name: fixture + ' forbidden' }, student);
  await denied('student_activities', { learner: randomUUID() }, student);
  log('PASS: managed student provisioning, student sign-in and restricted permissions.');

  const questions = [{ left: 3, op: '+', right: 4 }, { left: 9, op: '-', right: 4 }];
  const activity = await rpc('publish_activity', { room, title: fixture, questions, members: [learner] }, adult);
  check(typeof activity === 'string', 'Activity publication did not return an ID.');
  log(`Published activity: ${activity}`);
  const assigned = await rpc('student_activities', { learner }, student);
  const found = assigned?.activities?.find(item => item.id === activity);
  check(found?.questions?.length === questions.length && questions.every((question, index) =>
    ['left', 'op', 'right'].every(field => found.questions[index][field] === question[field])),
  'Student did not retrieve the published questions in order.');
  const firstRun = id(), replay = id();
  const event = (session, stage, value) => ({
    Topic: 0, Difficulty: 0, Kind: 'activity_answer', Stage: stage,
    FirstTry: true, Correct: true, Hint: false, Model: false,
    Seconds: 8, Activity: activity, Session: session, Value: value, InputMode: 'keypad',
  });
  const firstId = id();
  await rpc('record_device_attempt', { id: firstId, learner, event: event(firstRun, 0, 7) }, student);
  await rpc('record_device_attempt', { id: firstId, learner, event: event(firstRun, 0, 7) }, student);
  // Deliberately submit a wrong value with Correct=true: the server must grade the authored arithmetic.
  await rpc('record_device_attempt', { id: id(), learner, event: event(firstRun, 1, 6) }, student);
  await rpc('record_device_attempt', { id: id(), learner, event: event(replay, 0, 7) }, student);
  await rpc('record_device_attempt', { id: id(), learner, event: event(replay, 1, 5) }, student);
  const report = await rpc('learning_report', { learner, days: 7 }, adult);
  const run = report?.runs?.find(item => item.session === firstRun && item.activity === activity);
  const replayRun = report?.runs?.find(item => item.session === replay && item.activity === activity);
  check(run?.answered === 2 && run.correct === 1 && run.total === 2, 'Teacher report did not show the first run with server-graded 1/2.');
  check(replayRun?.answered === 2 && replayRun.correct === 2, 'Teacher report did not show the replay with 2/2.');
  check(report.answers === 4 && report.mistakes === 1, 'Teacher report does not match four unique answers and one mistake.');
  const visible = await rpc('portal_state', {}, adult);
  check(visible.learners?.some(item => item.id === learner && item.login === username && item.managed), 'Teacher portal did not show the managed student login.');
  log('PASS: published activity, ordered retrieval, completion, replay, deduplicated upload and teacher report.');
  log('Hosted API smoke check passed. Browser, email delivery and Unity verification are separate checks.');
  return { fixture, room, learner, activity };
}

export async function main(args = process.argv.slice(2), env = process.env) {
  if (args.includes('--help')) { console.log(usage); return; }
  if (args.length !== 1 || args[0] !== '--create-fixtures')
    throw Error('Pass --create-fixtures to create test records. Use --help for setup.');
  await runSmoke(readConfig(env));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
}
