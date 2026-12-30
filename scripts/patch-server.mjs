import fs from 'node:fs';
const f = 'server.mjs';
let s = fs.readFileSync(f, 'utf8');
const old = "    if (ext === '.html') {\n      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';\n    }";
const neu = "    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';";
if (!s.includes(old)) {
  console.log('pattern not found');
  process.exit(1);
}
s = s.replace(old, neu);
fs.writeFileSync(f, s);
console.log('done');
