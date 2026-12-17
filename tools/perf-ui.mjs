// Výkon našeptávače v reálném prohlížeči (Chromium/Playwright), reprodukovatelně a bez živého webu.
// Lokální server (gzip jako GitHub Pages) + stránka napodobující Shoptet; měří celý tok:
//   kliknutí do pole → stažení indexu → zpracování → připravenost, dlouhé úlohy hlavního vlákna,
//   odezvu při psaní (stisk → vykreslený panel), haldu JS; studená i zahřátá cache.
// Použití: node tools/perf-ui.mjs [--js search-v3.js] [--index cesta/index.json] [--x 1,4] [--net none,4g,3g] [--runs 3]
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.dirname(new URL(import.meta.url).pathname) + '/..';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const jsFile = path.resolve(arg('--js', ROOT + '/search-v3.js'));
const idx = arg('--index') ? fs.readFileSync(arg('--index'), 'utf8') : JSON.stringify(loadCorpus({ novinky: false }));
const rates = arg('--x', '1,4').split(',').map(Number);
const nets = arg('--net', 'none').split(',');
const runs = Number(arg('--runs', 3));
const NET = { none: null, '4g': { latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 }, '3g': { latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 } };
const QUERIES = ['vrut 8x200', 'jistič 16a', 'cyky 3x2,5', 'sanitární silikon', 'natloukací hmoždinka', 'kabely', 'wago 221', 'osb 18'];

// soubory vedle skriptu (lazy moduly, worker) se servírují ze stejné složky
const files = new Map();
function serve(req, res) {
  const u = new URL(req.url, 'http://x');
  let body, type = 'text/plain';
  if (u.pathname === '/' ) { body = PAGE; type = 'text/html; charset=utf-8'; }
  else if (u.pathname === '/index.json') { body = idx; type = 'application/json'; }
  else if (u.pathname === '/search-v3.js') { body = fs.readFileSync(jsFile, 'utf8'); type = 'text/javascript'; }
  else { const f = path.join(path.dirname(jsFile), path.basename(u.pathname)); if (fs.existsSync(f)) { body = fs.readFileSync(f); type = /\.js$/.test(f) ? 'text/javascript' : 'application/octet-stream'; } }
  if (body == null) { res.writeHead(404); return res.end(); }
  const gz = files.get(u.pathname + ':' + body.length) || zlib.gzipSync(body);
  files.set(u.pathname + ':' + body.length, gz);
  res.writeHead(200, { 'content-type': type, 'content-encoding': 'gzip', 'cache-control': 'max-age=600', etag: '"' + gz.length + '"', 'access-control-allow-origin': '*' });
  res.end(gz);
}
const PAGE = `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="/search-v3.js" defer></script></head><body><header><form action="/vyhledavani/" method="get"><input type="search" name="string" placeholder="Hledat"><button>Hledat</button></form></header>
<main id="content"><h1>Test</h1>${'<p>Obsah stránky</p>'.repeat(50)}</main></body></html>`;

const srv = http.createServer(serve).listen(0);
const port = srv.address().port;
const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
const sizes = { js: fs.statSync(jsFile).size, jsGz: zlib.gzipSync(fs.readFileSync(jsFile)).length, idx: Buffer.byteLength(idx), idxGz: zlib.gzipSync(idx).length };
console.log(`JS ${(sizes.js / 1024).toFixed(1)} kB (gzip ${(sizes.jsGz / 1024).toFixed(1)} kB) · index ${(sizes.idx / 1024).toFixed(0)} kB (gzip ${(sizes.idxGz / 1024).toFixed(0)} kB) · ${path.basename(jsFile)}`);
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const out = [];
for (const net of nets) for (const rate of rates) {
  const agg = { ready: [], ready2: [], lt: [], ltMax: [], key: [], heap: [], loadLT: [] };
  for (let r = 0; r < runs; r++) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    if (NET[net]) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', Object.assign({ offline: false }, NET[net])); }
    await page.addInitScript(() => {
      window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([e.startTime, e.duration]))).observe({ type: 'longtask', buffered: true });
    });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const loadLT = await page.evaluate(() => window.__lt.reduce((s, x) => s + x[1], 0));
    // studená cache: kliknutí → připraveno
    const m = await page.evaluate(async () => {
      const inp = document.querySelector('input[name=string]');
      const t0 = performance.now(); window.__lt.length = 0;
      inp.focus(); inp.dispatchEvent(new Event('focus'));
      const ready = () => document.documentElement.classList.contains('psearch-on') || (window.__psearchReady === true);
      while (!ready()) { await new Promise(r => setTimeout(r, 5)); if (performance.now() - t0 > 60000) break; }
      const tReady = performance.now() - t0;
      await new Promise(r => setTimeout(r, 150)); // PerformanceObserver doručuje dlouhé úlohy asynchronně
      const lt = window.__lt.filter(x => x[0] >= t0);
      return { ready: tReady, lt: lt.reduce((s, x) => s + x[1], 0), ltMax: lt.reduce((s, x) => Math.max(s, x[1]), 0), heap: performance.memory.usedJSHeapSize / 1048576, mode: window.__psearch3Engine || 'main' };
    });
    // psaní: každý znak = input událost, měří se do vykreslení panelu (MutationObserver)
    const keys = await page.evaluate(async (QUERIES) => {
      const inp = document.querySelector('input[name=string]'); const lat = [];
      for (const q of QUERIES) {
        inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 120));
        for (let k = 1; k <= q.length; k++) {
          inp.value = q.slice(0, k);
          const panel = document.getElementById('psearch3');
          const t = performance.now();
          const done = new Promise(res => { const mo = new MutationObserver(() => { mo.disconnect(); res(performance.now() - t); }); if (panel) mo.observe(panel, { childList: true, subtree: true, attributes: true }); setTimeout(() => { mo.disconnect(); res(null); }, 1500); });
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          const v = await done; if (v != null && k >= 2) lat.push(v);
        }
      }
      return lat;
    }, QUERIES);
    // zahřátá cache: nová stránka ve stejném kontextu (HTTP cache)
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(200);
    const m2 = await page.evaluate(async () => {
      const inp = document.querySelector('input[name=string]'); const t0 = performance.now();
      inp.focus(); inp.dispatchEvent(new Event('focus'));
      while (!(document.documentElement.classList.contains('psearch-on') || window.__psearchReady === true)) { await new Promise(r => setTimeout(r, 5)); if (performance.now() - t0 > 60000) break; }
      return performance.now() - t0;
    });
    agg.mode = m.mode; agg.ready.push(m.ready); agg.ready2.push(m2); agg.lt.push(m.lt); agg.ltMax.push(m.ltMax); agg.heap.push(m.heap); agg.key.push(...keys); agg.loadLT.push(loadLT);
    await ctx.close();
  }
  const med = a => pct(a, 0.5);
  const row = { net, cpu: rate + '×', engine: agg.mode, pripraveno_ms: Math.round(med(agg.ready)), pripraveno_cache_ms: Math.round(med(agg.ready2)), longtask_ms: Math.round(med(agg.lt)), nejdelsi_uloha_ms: Math.round(med(agg.ltMax)),
    psani_p50_ms: +pct(agg.key, 0.5).toFixed(1), psani_p95_ms: +pct(agg.key, 0.95).toFixed(1), psani_max_ms: +Math.max(...agg.key).toFixed(1), halda_MB: +med(agg.heap).toFixed(1), nacteni_stranky_longtask_ms: Math.round(med(agg.loadLT)) };
  out.push(row); console.log(JSON.stringify(row));
}
await browser.close(); srv.close();
if (process.argv.includes('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ sizes, rows: out }, null, 1));
