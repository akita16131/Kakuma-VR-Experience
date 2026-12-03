// Gzips the ESP32 build (dist-esp/) into firmware/KakumaTrainerCore/data/ for the core's LittleFS
// partition. Files are stored as <name>.gz; the core serves them with Content-Encoding: gzip.
// The service worker is left out: http://192.168.4.1 is not a secure context, so it cannot run.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const SRC = 'dist-esp';
const DST = 'firmware/KakumaTrainerCore/data';
const PART = 0xe0000; // huge_app.csv "spiffs" partition used by LittleFS
rmSync(DST, { recursive: true, force: true });
let total = 0;
let blocks = 2;
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const rel = relative(SRC, p);
      if (rel === 'sw.js') continue;
      const out = join(DST, rel + '.gz');
      if (rel.split('/').some((part) => part.length + 3 > 31)) throw new Error('LittleFS name too long: ' + rel);
      mkdirSync(dirname(out), { recursive: true });
      const z = gzipSync(readFileSync(p), { level: 9 });
      writeFileSync(out, z);
      total += z.length;
      blocks += Math.ceil(z.length / 4096) + 1;
      console.log(`${rel.padEnd(34)} ${String(z.length).padStart(8)}`);
    }
  }
};
walk(SRC);
console.log(`total gzipped ${total} bytes; LittleFS estimate ${blocks * 4096} of ${PART} bytes (${Math.round((100 * blocks * 4096) / PART)} % used)`);
if (blocks * 4096 > PART) {
  console.error('DOES NOT FIT the LittleFS partition');
  process.exit(1);
}
