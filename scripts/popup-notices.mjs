import fs from 'node:fs';
import path from 'node:path';
const seen = new Set(), notices = [fs.readFileSync('popup/SHADCN-LICENSE','utf8')];
function collect(name) {
  if (seen.has(name)) return;
  seen.add(name);
  const directory=path.join('node_modules',name), file=path.join(directory,'package.json');
  if (!fs.existsSync(file)) return;
  const info=JSON.parse(fs.readFileSync(file,'utf8'));
  const license=fs.readdirSync(directory).find(n=>/^licen[cs]e(?:\.|$)/i.test(n));
  if (license) notices.push(`${name}@${info.version}\n${fs.readFileSync(path.join(directory,license),'utf8')}`);
  for(const dependency of Object.keys(info.dependencies||{})) collect(dependency);
}
for(const name of ['drauu','react','react-dom','radix-ui','lucide-react','class-variance-authority','clsx','tailwind-merge'])collect(name);
fs.writeFileSync('extension/popup-assets/THIRD-PARTY-NOTICES.txt',notices.join('\n\n--------------------\n\n'));
