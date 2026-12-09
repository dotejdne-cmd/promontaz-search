// Výkon v prohlížeči (Chromium přes Playwright) se zpomaleným CPU – simulace slabšího mobilu.
// Použití: node tools/perf-browser.mjs [index.json] [--stable 3.2.0] [--x 1,4,6]
//   index: výchozí snímek test/data (16 039 položek); --x = násobky zpomalení CPU (CDP Emulation.setCPUThrottlingRate)
//   --scale 2 = katalog uměle zvětšený (kopie položek s pozměněnými kódy) – test pro 30 000+ produktů
// Měří: JSON.parse indexu, sestavení vyhledávače, průměr a maximum na dotaz (regresní sada), JS heap.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
import { DOTAZY } from '../test/dotazy.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const stable = arg('--stable') || pkg.psearch.stable;
const rates = (arg('--x') || '1,4,6').split(',').map(Number);
const scale = Number(arg('--scale') || 1);
const file = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null;
const data = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : loadCorpus();
if (scale > 1) {
  const base = data.items.slice();
  for (let s = 1; s < scale; s++) for (const it of base) { const x = it.slice(); x[0] = x[0] + ' V' + s; x[5] = String(x[5] || '').split(' ').map(c => c && c + 'V' + s).join(' '); data.items.push(x); }
}
const json = JSON.stringify(data);
const queries = DOTAZY.map(c => c.q);
const src = { [stable]: fs.readFileSync(new URL(`../versions/search-v3-${stable}.js`, import.meta.url), 'utf8'), cand: fs.readFileSync(new URL('../search-v3.js', import.meta.url), 'utf8') };

const browser = await chromium.launch();
console.log(`Index: ${data.items.length} položek, ${(json.length / 1024).toFixed(0)} kB JSON; ${queries.length} dotazů\n`);
console.log('verze   CPU   parse ms  sestavení ms  dotaz ms (průměr / max)  heap MB');
for (const rate of rates) {
  for (const [name, code] of Object.entries(src)) {
    const page = await browser.newPage();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const r = await page.evaluate(({ code, json, queries }) => {
      const m = { exports: {} };
      new Function('window', 'module', code)(undefined, m);
      const lib = m.exports;
      let t = performance.now(); const d = JSON.parse(json); const parse = performance.now() - t;
      t = performance.now(); const e = lib.createEngine(d, lib.CONFIG); const build = performance.now() - t;
      // napodobení psaní: každý dotaz po písmenech od 2. znaku (jako našeptávač)
      let n = 0, max = 0; t = performance.now();
      for (const q of queries) for (let k = 2; k <= q.length; k++) { const s = performance.now(); e.search(q.slice(0, k), 8); const x = performance.now() - s; if (x > max) max = x; n++; }
      const avg = (performance.now() - t) / n;
      return { v: lib.VERSION, parse, build, avg, max, n, heap: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0 };
    }, { code, json, queries });
    console.log(`${r.v.padEnd(7)} ${String(rate + '×').padEnd(5)} ${r.parse.toFixed(0).padStart(8)} ${r.build.toFixed(0).padStart(13)} ${(r.avg.toFixed(2) + ' / ' + r.max.toFixed(0)).padStart(24)} ${r.heap.toFixed(0).padStart(8)}`);
    await page.close();
  }
}
await browser.close();
