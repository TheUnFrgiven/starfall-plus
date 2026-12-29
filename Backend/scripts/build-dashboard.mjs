import {Script} from 'node:vm';
import {readFile,mkdir,writeFile} from 'node:fs/promises';

const local = process.argv.includes('--local');
const url = process.env.STARFALL_SUPABASE_URL?.trim();
const key = process.env.STARFALL_PUBLISHABLE_KEY?.trim();
if (!url || !key || !URL.canParse(url))
  throw Error('Set STARFALL_SUPABASE_URL and STARFALL_PUBLISHABLE_KEY to the project URL and public client key.');

const endpoint = new URL(url);
const loopback = ['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname);
const validProtocol = local ? loopback && ['http:','https:'].includes(endpoint.protocol) : endpoint.protocol === 'https:';
if (!validProtocol || endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
  throw Error('Use an HTTPS project URL, or use --local with a loopback URL.');

if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
  const [header, payload, signature, extra] = key.split('.');
  let anon = false;
  if (header && payload && signature && extra === undefined) {
    try { anon = JSON.parse(Buffer.from(payload,'base64url').toString()).role === 'anon'; } catch { /* Invalid JWT payload. */ }
  }
  if (!anon) throw Error('Use a publishable key or legacy anon key. Server secrets are rejected.');
}

const read = (file, encoding) => readFile(new URL(file,import.meta.url),encoding);
// Scripts share one scope and run in this order; views.js starts the portal.
const scripts = ['i18n.js','portal.js','insights.js','accounts.js','views.js'];
const [template, css, script, bot, font, fontLicense] = await Promise.all([
  read('../dashboard/index.template.html','utf8'),read('../dashboard/portal.css','utf8'),
  Promise.all(scripts.map(file => read('../dashboard/'+file,'utf8'))).then(parts => parts.join(';\n')),
  read('../../Assets/Resources/Art/BotGuide.png'),read('../../Assets/Resources/Fonts/NunitoRegular.ttf'),
  read('../../Assets/Resources/Fonts/OFL.txt','utf8')
]);
// Parse the combined browser script without running it. A syntax error in any
// view prevents the whole page, including sign-in, from starting.
new Script(script, {filename: 'dashboard.js'});
const js = value => JSON.stringify(value).replaceAll('<','\\u003c');
const values = {
  API_URL:js(endpoint.href.replace(/\/$/,'')), PUBLIC_KEY:js(key),
  DASHBOARD_JS:script, DASHBOARD_CSS:'/*\n'+fontLicense+'\n*/\n'+css.replace('__NUNITO_FONT__','data:font/ttf;base64,'+font.toString('base64')),
  BOT_ART:'data:image/png;base64,'+bot.toString('base64')
};
// Insert assets first so text inside the scripts is never treated as a placeholder.
const html=template.replace(/__(API_URL|PUBLIC_KEY|DASHBOARD_JS|DASHBOARD_CSS|BOT_ART)__/g, (_, name) => values[name]);
await mkdir(new URL('../dashboard/dist/',import.meta.url),{recursive:true});
// The local fixture writes its own file so a second fixture never replaces another's page.
const outName = process.env.STARFALL_DASHBOARD_FILE?.trim() || 'index.html';
if (!/^[a-z0-9-]+\.html$/.test(outName)) throw Error('STARFALL_DASHBOARD_FILE must be a plain .html file name.');
await writeFile(new URL('../dashboard/dist/'+outName,import.meta.url),html);
// The privacy policy is a plain page that Google's sign-in settings link to.
await writeFile(new URL('../dashboard/dist/privacy.html',import.meta.url),await read('../dashboard/privacy.html'));
console.log(local ? 'Dashboard built for local preview.' : 'Dashboard built in dashboard/dist.');
