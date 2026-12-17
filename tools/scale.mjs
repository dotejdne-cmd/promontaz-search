// Škálování katalogu (syntetický test, jen lokálně): 25 / 50 / 100 tisíc produktů vytvořených ze snímku
// skutečného indexu (kopie s pozměněným názvem a kódy). Měří velikost indexu (surově i gzip), JSON.parse,
// sestavení jádra, paměť a dobu dotazu na regresní sadě. Node na tomto počítači ≈ rychlý desktop; slabý
// mobil je podle měření v prohlížeči (tools/perf-ui.mjs) zhruba 4–6× pomalejší.
// Použití: node --expose-gc tools/scale.mjs [--n 16000,25000,50000,100000] [--js search-v3.js]
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
import { DOTAZY } from '../test/dotazy.mjs';
const require = createRequire(import.meta.url);
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const v3 = require(path.resolve(arg('--js', new URL('../search-v3.js', import.meta.url).pathname)));
const sizes = arg('--n', '16000,25000,50000,100000').split(',').map(Number);
const base = loadCorpus({ novinky: false });
const queries = DOTAZY.map(c => c.q);
const gc = () => { if (global.gc) global.gc(); };
console.log('produktů  index MB  gzip MB  parse ms  sestavení ms  halda MB  dotaz ms průměr / p95 / max');
const out = [];
for (const n of sizes) {
  const d = JSON.parse(JSON.stringify(base));
  const src = base.items;
  for (let k = 0; d.items.length < n; k++) {
    const it = src[k % src.length].slice(), s = 1 + Math.floor(k / src.length);
    it[0] = it[0] + ' V' + s; it[1] = it[1] + 'v' + s; it[5] = String(it[5] || '').split(' ').map(c => c && c + 'V' + s).join(' ');
    d.items.push(it);
  }
  d.items.length = Math.min(d.items.length, n);
  const json = JSON.stringify(d), gz = zlib.gzipSync(json).length;
  gc(); const h0 = process.memoryUsage().heapUsed;
  let t = performance.now(); const parsed = JSON.parse(json); const tParse = performance.now() - t;
  t = performance.now(); const e = v3.createEngine(parsed, v3.CONFIG); const tBuild = performance.now() - t;
  gc(); const heap = (process.memoryUsage().heapUsed - h0) / 1048576;
  const qt = [];
  for (const q of queries) { const t1 = performance.now(); e.search(q, 8); qt.push(performance.now() - t1); }
  qt.sort((a, b) => a - b);
  const avg = qt.reduce((a, b) => a + b, 0) / qt.length, p95 = qt[Math.floor(qt.length * 0.95)], max = qt[qt.length - 1];
  const row = { produktu: d.items.length, indexMB: +(json.length / 1048576).toFixed(1), gzipMB: +(gz / 1048576).toFixed(2), parse_ms: Math.round(tParse), sestaveni_ms: Math.round(tBuild), halda_MB: Math.round(heap), dotaz_prumer_ms: +avg.toFixed(2), dotaz_p95_ms: +p95.toFixed(1), dotaz_max_ms: +max.toFixed(1) };
  out.push(row);
  console.log(String(row.produktu).padStart(8), String(row.indexMB).padStart(9), String(row.gzipMB).padStart(8), String(row.parse_ms).padStart(9), String(row.sestaveni_ms).padStart(13), String(row.halda_MB).padStart(9), `   ${row.dotaz_prumer_ms} / ${row.dotaz_p95_ms} / ${row.dotaz_max_ms}`);
}
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
