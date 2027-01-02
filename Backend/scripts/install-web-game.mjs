// Production hosts Unity on the portal origin so sign-in uses the existing allowed origin.
// Only install the specific archive verified for this release.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const version = '0.2.4';
const checksum = '9ffb52d5d3422ba14f504158de7ce057461ceee5aaa6cbff01952ba248fba99a';
const url = `https://github.com/TheUnFrgiven/starfall-plus/releases/download/classroom-${version}/StarfallPlus-Web-${version}.zip`;
const response = await fetch(url, {signal: AbortSignal.timeout(90000)});
if (!response.ok) throw Error(`Web release download failed (HTTP ${response.status})`);
const bytes = Buffer.from(await response.arrayBuffer());
if (createHash('sha256').update(bytes).digest('hex') !== checksum) throw Error('Web release checksum mismatch');

const temp = await mkdtemp(join(tmpdir(), 'starfall-web-'));
const destination = fileURLToPath(new URL('../dashboard/dist/play/', import.meta.url));
try {
  const zip = join(temp, 'game.zip');
  await writeFile(zip, bytes);
  await rm(destination, {recursive: true, force: true});
  execFileSync('unzip', ['-q', zip, '-d', destination]);
  // Both /play and /play/ must resolve the same files.
  const index = join(destination, 'index.html');
  const html = await readFile(index, 'utf8');
  const head = `<head>
  <base href="/play/">
  <link rel="icon" href="data:,">
  <style>
    aside { display: none; }
    @media (orientation: portrait) and (max-width: 700px) {
      aside { display: block; position: fixed; top: 6vh; left: 5%; right: 5%; padding: 0.6em;
              border-radius: 0.5em; text-align: center; background: #193550; color: white; pointer-events: none; }
    }
  </style>`;
  const tip = '<aside>Turn your phone sideways for larger controls.</aside>';
  await writeFile(index, html.replace('<head>', head).replace('</canvas>', '</canvas>' + tip));
  console.log(`Installed verified Starfall+ ${version} browser game.`);
} finally {
  await rm(temp, {recursive: true, force: true});
}
