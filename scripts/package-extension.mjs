import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.join(root, 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'manifest.json'), 'utf8'));
const output = path.join(root, '.artifacts', `release-${manifest.version}`);
const staging = path.join(output, 'extension');
const files = new Set([
  'manifest.json', 'background.js', 'theme.js', 'redact.js', 'sourcemap.js',
  manifest.action.default_popup,
  ...Object.values(manifest.icons),
  ...manifest.content_scripts.flatMap(script => [...(script.js || []), ...(script.css || [])]),
  ...fs.readdirSync(path.join(source, 'popup-assets'))
    .filter(name => !name.endsWith('.map'))
    .map(name => `popup-assets/${name}`),
]);

fs.rmSync(staging, { recursive: true, force: true });
fs.mkdirSync(staging, { recursive: true });
for (const name of files) {
  const destination = path.join(staging, name);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(source, name), destination);
}
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(staging, 'LICENSE'));

const archive = path.join(output, `page-note-agent-${manifest.version}.zip`);
fs.rmSync(archive, { force: true });
execFileSync('zip', ['-q', '-X', '-r', archive, '.'], { cwd: staging });
console.log(JSON.stringify({ version: manifest.version, archive, files: files.size + 1, bytes: fs.statSync(archive).size }, null, 2));
