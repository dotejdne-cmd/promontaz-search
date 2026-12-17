// Kanál vydání: search-v3.js = channel.js + stabilní verze z versions/, search-v3-next.js = repo.
// Od psearch.minifyFrom (3.4.2) se zveřejněné skripty minifikují; starší verze jdou ven bajtově beze změny.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { writeRelease, releaseConfig, cmpVersion, sourceVersion } from '../release.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-rel-'));
const rel = await writeRelease(out);
const read = f => fs.readFileSync(path.join(out, f), 'utf8');
const { minifyFrom } = releaseConfig();
const isMin = v => !!minifyFrom && cmpVersion(v, minifyFrom) >= 0;
const repoSrc = fs.readFileSync(path.join(ROOT, 'search-v3.js'), 'utf8');
// minifikovaný soubor: hlavička s verzí, odkaz na mapu, mapa nese bajtově přesný čitelný zdroj
function assertMinified(file, version, sources) {
  const code = read(file);
  assert.ok(code.startsWith(`/*! ProMontaz vyhledávání ${version} | minifikováno: terser `), file + ': hlavička');
  assert.ok(code.endsWith(`\n//# sourceMappingURL=${file}.map`), file + ': mapa');
  const map = JSON.parse(read(file + '.map'));
  assert.deepEqual(map.sourcesContent, sources, file + ': čitelný zdroj v mapě');
  assert.ok(Buffer.byteLength(code) < sources.reduce((n, s) => n + Buffer.byteLength(s), 0) * 0.75, file + ': není menší');
}

test('stabilní verze je beze změny zálohovaná a zákazníkům jde přesně ona', () => {
  const { stable } = releaseConfig();
  const src = fs.readFileSync(path.join(ROOT, 'versions', `search-v3-${stable}.js`), 'utf8');
  const channel = fs.readFileSync(path.join(ROOT, 'channel.js'), 'utf8');
  if (!isMin(stable)) {
    assert.ok(read('search-v3.js').endsWith(src), 'search-v3.js končí bajtově shodnou stabilní verzí');
    assert.ok(read('search-v3.js').startsWith(channel));
    assert.equal(read(`search-v3-${stable}.js`), src);
  } else {
    assertMinified('search-v3.js', stable, [channel, src]);
    assertMinified(`search-v3-${stable}.js`, stable, [src]);
  }
  if (!isMin(sourceVersion(repoSrc))) assert.equal(read('search-v3-next.js'), repoSrc);
  else assertMinified('search-v3-next.js', sourceVersion(repoSrc), [repoSrc]);
  assert.ok(rel.versions.includes('search-v3-3.1.0.js'), 'záloha 3.1.0 se zveřejňuje vždy');
  for (const f of ['search.js', 'search-v2.js', 'ux.css', 'demo.html', 'release.json', 'assets/kalkulacky/kalk-osb-800.webp']) assert.ok(fs.existsSync(path.join(out, f)), f);
});

test('záloha 3.1.0 = verze, která běžela na promontaz.cz do 11/2026 (otisk)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'versions', 'search-v3-3.1.0.js'));
  assert.equal(src.length, 35190);
  assert.match(src.toString(), /v3\.1: záložní varianty dotazu/);
});

// prohlížeč naoko: jen to, co channel.js a začátek stabilní verze potřebují
function browser(search, stored) {
  const store = new Map(Object.entries(stored || {})), added = [];
  const el = (tag) => ({ tagName: tag, attrs: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, style: {} });
  const document = {
    currentScript: { src: 'https://dotejdne-cmd.github.io/promontaz-search/search-v3.js', getAttribute: () => null },
    head: { appendChild: (n) => added.push(n) },
    createElement: el,
    documentElement: { classList: { add() {} } },
    readyState: 'complete', querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, body: {},
  };
  const window = { addEventListener() {} };
  const ctx = vm.createContext({
    window, document, location: { search, pathname: '/' }, URLSearchParams,
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    MutationObserver: function () { this.observe = () => {}; }, setTimeout, console,
  });
  ctx.window.document = document;
  return { ctx, window, added, store };
}
const runChannel = (b) => vm.runInContext(fs.readFileSync(path.join(ROOT, 'channel.js'), 'utf8'), b.ctx);

test('kanál: bez parametru nic nemění (zákazníci dostanou stabilní verzi)', () => {
  const b = browser('');
  runChannel(b);
  assert.equal(b.window.__psearch3, undefined);
  assert.equal(b.added.length, 0);
});

test('kanál: ?psearch3=next zapne zkušební verzi a zapamatuje si to; ?psearch3=stable vrátí', () => {
  const b = browser('?psearch3=next');
  runChannel(b);
  assert.equal(b.window.__psearch3, 'next', 'stabilní verze za kanálem se nezapne');
  assert.equal(b.added[0].src, 'https://dotejdne-cmd.github.io/promontaz-search/search-v3-next.js');
  assert.equal(b.store.get('psearch3_next'), '1');
  const b2 = browser('', { psearch3_next: '1' });
  runChannel(b2);
  assert.equal(b2.added.length, 1, 'zapamatováno i bez parametru');
  const b3 = browser('?psearch3=stable', { psearch3_next: '1' });
  runChannel(b3);
  assert.equal(b3.added.length, 0);
  assert.equal(b3.store.has('psearch3_next'), false);
});

test('kanál + stabilní 3.1.0 v jednom souboru: při ?psearch3=next se 3.1.0 nezapne', () => {
  const b = browser('?psearch3=next');
  vm.runInContext(read('search-v3.js'), b.ctx);
  assert.equal(b.window.__psearch3, 'next', '3.1.0 skončila na kontrole window.__psearch3');
  assert.equal(b.added.length, 1, 'žádný styl ani panel 3.1.0, jen načtení zkušební verze');
});

test('zkušební verze: najde index.json i z názvu search-v3-next.js', () => {
  const src = read('search-v3-next.js');
  assert.match(src, /\(-next\|-\\d\+\\\.\\d\+\\\.\\d\+\)\?\\\.js/);
  const re = /search(-v\d+)?(-next|-\d+\.\d+\.\d+)?\.js(\?.*)?$/;
  for (const f of ['search-v3.js', 'search-v3-next.js', 'search-v3-3.1.0.js', 'search-v3.js?x=1']) {
    assert.equal(('https://x/promontaz-search/' + f).replace(re, 'index.json'), 'https://x/promontaz-search/index.json', f);
  }
});

test('seznam materiálu (3.4+): modul stejné verze se zveřejní vedle stabilní i zkušební verze', () => {
  const { stable } = releaseConfig();
  const matRepo = fs.readFileSync(path.join(ROOT, 'search-v3-material.js'), 'utf8');
  if (!isMin(sourceVersion(repoSrc))) assert.equal(read('search-v3-material-next.js'), matRepo);
  else assertMinified('search-v3-material-next.js', sourceVersion(repoSrc), [matRepo]);
  const src = fs.readFileSync(path.join(ROOT, 'versions', `search-v3-${stable}.js`), 'utf8');
  if (/search-v3-material-/.test(src)) {
    const mat = fs.readFileSync(path.join(ROOT, 'versions', `search-v3-material-${stable}.js`), 'utf8');
    if (!isMin(stable)) assert.equal(read(`search-v3-material-${stable}.js`), mat);
    else assertMinified(`search-v3-material-${stable}.js`, stable, [mat]);
    // verze v kódu stabilní verze = verze v názvu souboru (modul se načítá podle VERSION)
    assert.match(src, new RegExp(`var VERSION = '${stable.replace(/\./g, '\\.')}'`));
  }
  // každá zveřejněná verze modulu má svou hlavní verzi
  for (const f of fs.readdirSync(path.join(ROOT, 'versions')).filter(f => /^search-v3-material-/.test(f))) {
    assert.ok(fs.existsSync(path.join(ROOT, 'versions', f.replace('-material', ''))), f);
  }
});

test('minifikace: starší verze bajtově beze změny (rollback vrátí přesně otestovaný soubor), novější zmenšené', () => {
  assert.ok(minifyFrom, 'psearch.minifyFrom');
  for (const f of fs.readdirSync(path.join(ROOT, 'versions')).filter(f => /^search-v3-(material-)?\d+\.\d+\.\d+\.js$/.test(f))) {
    const v = /(\d+\.\d+\.\d+)\.js$/.exec(f)[1], src = fs.readFileSync(path.join(ROOT, 'versions', f), 'utf8');
    if (isMin(v)) assertMinified(f, v, [src]);
    else { assert.equal(read(f), src, f + ' musí zůstat bajtově stejný'); assert.ok(!fs.existsSync(path.join(out, f + '.map')), f + ': mapa navíc'); }
  }
  const info = JSON.parse(read('release.json'));
  assert.match(info.minifikace.nastroj, /^terser 5\.51\.4$/);
  assert.ok(info.minifikace.soubory.every(m => m.min < m.zdroj));
});

test('minifikace je reprodukovatelná: druhé sestavení = bajtově stejné soubory', async () => {
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-rel2-'));
  await writeRelease(out2);
  for (const f of fs.readdirSync(out).filter(f => /\.js(\.map)?$/.test(f))) {
    assert.equal(fs.readFileSync(path.join(out2, f), 'utf8'), read(f), f);
  }
});

test('minifikované skripty jdou načíst a dávají stejné jádro (VERSION, rozhraní pro Jardu i worker)', () => {
  const req = createRequire(import.meta.url);
  for (const f of ['search-v3-next.js', 'search-v3.js']) {
    const m = { exports: {} };
    new Function('module', 'exports', read(f))(m, m.exports);
    const v = sourceVersion(f === 'search-v3.js' ? fs.readFileSync(path.join(ROOT, 'versions', `search-v3-${releaseConfig().stable}.js`), 'utf8') : repoSrc);
    assert.equal(m.exports.VERSION, v, f);
    assert.equal(typeof m.exports.createEngine, 'function', f);
  }
  const mm = { exports: {} };
  new Function('module', 'exports', read('search-v3-material-next.js'))(mm, mm.exports);
  assert.deepEqual(Object.keys(mm.exports).sort(), Object.keys(req('../search-v3-material.js')).sort());
});

// kopie repozitáře do dočasné složky s upraveným package.json (bez node_modules)
function tmpRoot(psearch) {
  const r = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-root-'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  pkg.psearch = Object.assign({}, pkg.psearch, psearch);
  fs.writeFileSync(path.join(r, 'package.json'), JSON.stringify(pkg));
  for (const f of ['channel.js', 'search-v3.js', 'search-v3-material.js']) fs.copyFileSync(path.join(ROOT, f), path.join(r, f));
  fs.cpSync(path.join(ROOT, 'versions'), path.join(r, 'versions'), { recursive: true });
  return r;
}

test('minify: false → vše čitelné bez terseru (vypnutí bez nové verze)', async () => {
  const r = tmpRoot({ minify: false }), o = path.join(r, 'out');
  const res = await writeRelease(o, r);
  assert.equal(res.minified.length, 0);
  assert.equal(fs.readFileSync(path.join(o, 'search-v3-next.js'), 'utf8'), repoSrc);
  assert.ok(!fs.readdirSync(o).some(f => f.endsWith('.map')));
});

test('bez připnutého terseru se nic nezveřejní (žádné tiché čitelné náhrady)', async () => {
  const r = tmpRoot({});
  await assert.rejects(writeRelease(path.join(r, 'out'), r), /chybí terser/);
});
