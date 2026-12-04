// Build size report: raw and gzipped size of every file in dist/. The LittleFS estimate is for
// information only: the web build (one lesson chunk per unit, for phones) is not what goes on the
// core. The core's build (npm run build:esp) is checked against the partition by pack-esp.mjs.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = process.argv[2] ?? 'dist';
const PART = 0xe0000;
const BLOCK = 4096;
const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(p);
  }
};
walk(dir);
let raw = 0,
  gz = 0,
  blocks = 0;
const rows = files
  .map((f) => {
    const b = readFileSync(f);
    const z = gzipSync(b, { level: 9 }).length;
    raw += b.length;
    gz += z;
    // LittleFS: each file takes whole 4 KiB blocks plus one metadata block (conservative)
    blocks += Math.ceil(z / BLOCK) + 1;
    return { file: relative(dir, f), raw: b.length, gz: z };
  })
  .sort((a, b) => b.gz - a.gz);
const lfs = blocks * BLOCK + 2 * BLOCK;
const out = {
  files: rows,
  totalRaw: raw,
  totalGzip: gz,
  littlefsEstimate: lfs,
  partition: PART,
  fits: lfs <= PART,
  headroomPct: Math.round((100 * (PART - lfs)) / PART),
};
writeFileSync(join(dir, '..', 'size-report.json'), JSON.stringify(out, null, 2));
console.log('file'.padEnd(36), 'raw'.padStart(10), 'gzip'.padStart(10));
for (const r of rows) console.log(r.file.padEnd(36), String(r.raw).padStart(10), String(r.gz).padStart(10));
console.log('-'.repeat(58));
console.log('total'.padEnd(36), String(raw).padStart(10), String(gz).padStart(10));
console.log(`LittleFS estimate if this build were flashed: ${lfs} of ${PART} bytes (for information; the core gets the esp build, checked by pack-esp.mjs)`);
