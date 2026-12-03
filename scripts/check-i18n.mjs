// Checks that every literal t('key') in src exists in en.json, and reports translation coverage.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const en = JSON.parse(readFileSync('src/i18n/locales/en.json', 'utf8')).strings;
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : /\.(tsx?|mjs)$/.test(f) && files.push(join(d, f))));
walk('src');
const missing = new Set();
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\('([a-zA-Z0-9_.-]+)'/g)) if (!m[1].endsWith('.') && !(m[1] in en)) missing.add(`${m[1]}  (${f})`);
}
for (const l of ['sw', 'fr', 'ar', 'tuv']) {
  const loc = JSON.parse(readFileSync(`src/i18n/locales/${l}.json`, 'utf8'));
  const n = Object.keys(loc.strings).filter((k) => k in en).length;
  const extra = Object.keys(loc.strings).filter((k) => !(k in en));
  console.log(`${l}: ${n}/${Object.keys(en).length} translated, needs_review=${loc._meta.needs_review}${extra.length ? `, ${extra.length} unknown keys` : ''}`);
}
if (missing.size) {
  console.log('Missing English keys:\n' + [...missing].join('\n'));
  process.exit(1);
}
console.log(`en: ${Object.keys(en).length} keys, all literal keys present`);
