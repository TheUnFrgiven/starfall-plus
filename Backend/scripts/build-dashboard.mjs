import {readFile,mkdir,writeFile} from 'node:fs/promises';
const url=process.env.STARFALL_SUPABASE_URL,key=process.env.STARFALL_PUBLISHABLE_KEY;
if(!url||!key||!url.startsWith('https://'))throw Error('Set STARFALL_SUPABASE_URL and STARFALL_PUBLISHABLE_KEY. Use only a public key.');
if(key.startsWith('sb_secret_'))throw Error('A server secret cannot be used in the dashboard.');
if(key.split('.').length===3){const claims=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());if(claims.role!=='anon')throw Error('Only the anon/public client key is allowed.');}
const read = (file, encoding) => readFile(new URL(file,import.meta.url),encoding);
const [template, css, script, bot, font, fontLicense] = await Promise.all([
  read('../dashboard/index.template.html','utf8'),read('../dashboard/portal.css','utf8'),read('../dashboard/portal.js','utf8'),
  read('../../Assets/Resources/Art/BotGuide.png'),read('../../Assets/Resources/Fonts/NunitoRegular.ttf'),
  read('../../Assets/Resources/Fonts/OFL.txt','utf8')
]);
const js=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const values = {
  API_URL:js(url.replace(/\/$/,'')), PUBLIC_KEY:js(key),
  DASHBOARD_JS:script, DASHBOARD_CSS:'/*\n'+fontLicense+'\n*/\n'+css.replace('__NUNITO_FONT__','data:font/ttf;base64,'+font.toString('base64')),
  BOT_ART:'data:image/png;base64,'+bot.toString('base64')
};
const html=template.replace(/__(API_URL|PUBLIC_KEY|DASHBOARD_JS|DASHBOARD_CSS|BOT_ART)__/g, (_, name) => values[name]);
await mkdir(new URL('../dashboard/dist/',import.meta.url),{recursive:true});
await writeFile(new URL('../dashboard/dist/index.html',import.meta.url),html);
console.log('Dashboard built. Host dashboard/dist with HTTPS and add its origin and callback URL to Supabase.');
