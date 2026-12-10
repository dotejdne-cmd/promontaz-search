// Testy zdrojů a pojistek sestavení (build-feed.mjs, build-index.mjs). Spuštění: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { paramWords, orderCode, mergeKw, parseFeed, pageParams, fetchText, feedComplete, checkIndex, BlockedError } from '../build-feed.mjs';

const require = createRequire(import.meta.url);
const ROOT = new URL('..', import.meta.url).pathname;
const page = f => zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/' + f + '.html.gz', import.meta.url))).toString('utf8');

test('paramWords: textové parametry, elektrické hodnoty s jednotkou, póly; čísla rozměrů ne', () => {
  const w = paramWords([
    ['Typ produktu', 'Jističe'], ['Jmenovitý proud', '16 A'], ['Počet pólů', '1'], ['Reziduální proud', '30 mA'],
    ['Jmenovité napětí', '230 V'], ['Vypínací schopnost', '10 kA'], ['Krytí (IP)', 'IP44'], ['Barva', 'Ledová bílá'],
    ['Délka', '35'], ['Průměr', '3.5'], ['Počet ks v balení', '1000'], ['Váha balení', '1.41 kg'], ['Materiál', 'Nerez AISI 304'],
    ['Kategorie datového kabelu', 'CAT 5E'], ['Bezhalogenové', 'Ano'], ['Jmenovité napětí', '17 - 230 V'], ['Závit', 'Částečný'],
  ]);
  for (const x of ['jistice', '16a', '1p', '30ma', '230v', '10ka', 'ip44', 'ledova', 'bila', 'nerez', 'aisi', '304', 'cat', 'cat5e', 'bezhalogenovy', 'castecny']) {
    assert.ok(w.includes(x), x + ' v ' + w.join(' '));
  }
  for (const x of ['35', '3.5', '1000', '1.41', 'kg', '17']) assert.ok(!w.includes(x), x + ' nemá být ve slovech');
});

test('orderCode: objednací kód (ISBN ve feedu) → spojený kód + části', () => {
  assert.deepEqual(orderCode('VKS 035035 ZHDTXZZ0 1000'), { code: 'VKS035035ZHDTXZZ01000', words: ['vks', '035035', 'zhdtxzz0', '1000'] });
  assert.equal(orderCode('bez čísla'), null);
  assert.equal(orderCode(''), null);
});

test('mergeKw: bez slov z názvu, bez duplicit, export i feed', () => {
  assert.equal(mergeKw('ABB jistič S201-B16 1P 16A', ['jistice', '16a', '1p'], 'jistice 125'), 'jistice 125');
  assert.equal(mergeKw('Spínač ABB Tango bílá', ['vypinace', 'ovladace', 'bila'], ''), 'vypinace ovladace');
});

const ITEM = (id, name, url, extra = '') => `<SHOPITEM><ITEM_ID>${id}</ITEM_ID><PRODUCTNAME>${name}</PRODUCTNAME><URL>${url}</URL>` +
  `<IMGURL>https://cdn.example/x/${id}.png</IMGURL><PRICE_VAT>189,00</PRICE_VAT><MANUFACTURER>HASPL</MANUFACTURER>` +
  `<CATEGORYTEXT>Spojovací materiál | Vruty</CATEGORYTEXT><DELIVERY_DATE>0</DELIVERY_DATE><EAN>8591530100053</EAN>${extra}</SHOPITEM>`;

test('parseFeed: parametry a objednací kód do slov a kódů, varianty sloučené', () => {
  const xml = '<SHOP>' +
    ITEM('VR_1', 'Vrut A', 'https://x.cz/k/a/', '<ISBN>VKS 035035 ZHDTXZZ0 1000</ISBN><PARAM><PARAM_NAME>Povrchová úprava</PARAM_NAME><VAL>Zinek žlutý</VAL></PARAM>') +
    ITEM('VR_1b', 'Vrut A', 'https://x.cz/k/a/', '<PARAM><PARAM_NAME>Typ produktu</PARAM_NAME><VAL>Konstrukční vruty</VAL></PARAM>') +
    '</SHOP>';
  const { byUrl, count } = parseFeed(xml);
  assert.equal(count, 2);
  const p = byUrl.get('https://x.cz/k/a/');
  assert.equal(p.variants, 2);
  assert.ok(p.codes.has('VKS035035ZHDTXZZ01000') && p.codes.has('VR_1b'));
  for (const w of ['zinek', 'zluty', 'vks', '035035', 'konstrukcni', 'vruty']) assert.ok(p.words.has(w), w);
});

test('pageParams: tabulka parametrů ze stránky produktu (produkty mimo feed)', () => {
  const p = pageParams(page('vrut-bal'));
  const m = Object.fromEntries(p);
  assert.equal(m['Obsah balení'], '1000 ks');
  assert.equal(m['Povrchová úprava'], 'Zinek žlutý');
  assert.equal(m['Drážka'], 'TX15');
});

test('feedComplete: useknutý nebo cizí obsah se nezveřejní', () => {
  assert.ok(feedComplete('<?xml version="1.0"?>\n<SHOP>\n<SHOPITEM><ITEM_ID>1</ITEM_ID></SHOPITEM>\n</SHOP>\n'));
  assert.ok(!feedComplete('<SHOP><SHOPITEM><ITEM_ID>1</ITEM_ID></SHOPITEM>'), 'useknutý');
  assert.ok(!feedComplete('<!DOCTYPE html><title>Access temporarily blocked</title>'));
});

test('fetchText: blokace IP (403 „Access temporarily blocked“) se pozná a opakuje; trvalá chyba hned', async () => {
  const blocked = { ok: false, status: 403, arrayBuffer: async () => Buffer.from('<html><title>Access temporarily blocked</title></html>') };
  const good = { ok: true, status: 200, arrayBuffer: async () => Buffer.from('<SHOP></SHOP>') };
  let n = 0;
  assert.equal(await fetchText('u', { delay: 1, fetchImpl: async () => (n++ ? good : blocked) }), '<SHOP></SHOP>');
  assert.equal(n, 2);
  await assert.rejects(fetchText('u', { tries: 2, delay: 1, fetchImpl: async () => blocked }), BlockedError);
  n = 0;
  await assert.rejects(fetchText('u', { tries: 3, delay: 1, fetchImpl: async () => { n++; return { ok: false, status: 404, arrayBuffer: async () => Buffer.from('x') }; } }), /HTTP 404/);
  assert.equal(n, 1, '404 se neopakuje');
});

test('checkIndex: pokles počtu, chybějící ceny, kontrolní dotaz bez výsledku', () => {
  const v3 = require('../search-v3.js');
  const mk = (names) => ({ base: '', imgBase: '', cats: ['Vruty'], manus: [''], items: names.map((n, i) => [n, 'p' + i + '/', '', 10, 0, 'C' + i, 0, 1, 0, '']) });
  const prev = mk(['Vrut 5x60', 'Kabel CYKY-J 3x2,5', ...Array.from({ length: 98 }, (_, i) => 'Hmoždinka ' + i)]);
  assert.deepEqual(checkIndex(prev, prev, { minItems: 10, engines: [{ name: 'v3', ...v3 }] }), []);
  const small = mk(['Vrut 5x60', ...Array.from({ length: 80 }, (_, i) => 'Hmoždinka ' + i)]);
  const bad = checkIndex(small, prev, { minItems: 10, engines: [{ name: 'v3', ...v3 }] });
  assert.ok(bad.some(b => /pokles ze? 100 na 81/.test(b)), bad.join('; '));
  assert.ok(bad.some(b => /„kabel“ nic nenajde/.test(b)), bad.join('; '));
  const noPrice = mk(Array.from({ length: 50 }, (_, i) => 'Vrut ' + i));
  noPrice.items.forEach(it => { it[3] = null; });
  assert.ok(checkIndex(noPrice, null, { minItems: 10 }).some(b => /bez ceny/.test(b)));
});

// ===== build-index.mjs: záloha při výpadku =====
function runBuild(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-fb-'));
  const out = path.join(dir, 'out');
  const res = execFileSync(process.execPath, ['build-index.mjs', out], {
    cwd: ROOT, env: { ...process.env, SITEMAP_URL: '', UNIT_PAGES: '0', MIN_ITEMS: '1', RETRY_DELAY_MS: '1', ...env(dir) }, stdio: 'pipe',
  }).toString();
  return { out, log: res, status: JSON.parse(fs.readFileSync(path.join(out, 'status.json'), 'utf8')), index: JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8')) };
}
const prevIndexFile = (dir, n = 20) => {
  const f = path.join(dir, 'prev.json');
  fs.writeFileSync(f, JSON.stringify({ v: 1, built: '2026-12-08T19:47:25.618Z', base: 'https://www.promontaz.cz/', imgBase: '', cats: ['Vruty'], manus: ['HASPL'],
    items: Array.from({ length: n }, (_, i) => [`Vrut ${i}`, `vruty/v${i}/`, '', 10, 0, `VR_${i}`, 0, 1, 0, '']) }));
  return f;
};

test('build-index: feed nedostupný → zveřejní se beze změny minulý index, status „zaloha“', () => {
  const r = runBuild(dir => ({ FEED_URL: path.join(dir, 'neexistuje.xml'), PREV_INDEX_URL: prevIndexFile(dir) }));
  assert.equal(r.status.stav, 'zaloha');
  assert.match(r.status.duvod, /feed nejde stáhnout/);
  assert.equal(r.index.items.length, 20);
  assert.equal(r.index.built, '2026-12-08T19:47:25.618Z', 'minulý index beze změny');
  assert.ok(fs.existsSync(path.join(r.out, 'search-v3.js')), 'skripty se zveřejní i tak');
  assert.match(r.log, /::warning::Index NEaktualizován/);
});

test('build-index: useknutý feed nebo velký pokles produktů → minulý index', () => {
  let r = runBuild(dir => { const f = path.join(dir, 'f.xml'); fs.writeFileSync(f, '<SHOP>' + ITEM('VR_1', 'Vrut 1', 'https://www.promontaz.cz/vruty/v1/')); return { FEED_URL: f, PREV_INDEX_URL: prevIndexFile(dir) }; });
  assert.equal(r.status.stav, 'zaloha');
  assert.match(r.status.duvod, /neúplný/);
  r = runBuild(dir => { const f = path.join(dir, 'f.xml'); fs.writeFileSync(f, '<SHOP>' + ITEM('VR_1', 'Vrut 1', 'https://www.promontaz.cz/vruty/v1/') + '</SHOP>'); return { FEED_URL: f, PREV_INDEX_URL: prevIndexFile(dir) }; });
  assert.equal(r.status.stav, 'zaloha');
  assert.match(r.status.duvod, /pokles z 20 na 1/);
  assert.equal(r.index.items.length, 20);
});

test('build-index: v pořádku → nový index, status „ok“, slova z parametrů feedu', () => {
  const r = runBuild(dir => {
    const f = path.join(dir, 'f.xml');
    fs.writeFileSync(f, '<SHOP>' + Array.from({ length: 20 }, (_, i) => ITEM(`VR_${i}`, `Vrut ${i}`, `https://www.promontaz.cz/vruty/v${i}/`,
      '<PARAM><PARAM_NAME>Povrchová úprava</PARAM_NAME><VAL>Zinek bílý</VAL></PARAM>')).join('') + '</SHOP>');
    return { FEED_URL: f, PREV_INDEX_URL: prevIndexFile(dir) };
  });
  assert.equal(r.status.stav, 'ok');
  assert.equal(r.index.items.length, 20);
  assert.match(r.index.items[0][9], /zinek bily/);
});

test('build-index: cena 0 / chybí = null („Na dotaz“), ne 0 Kč', () => {
  const r = runBuild(dir => {
    const f = path.join(dir, 'f.xml');
    fs.writeFileSync(f, '<SHOP>' + Array.from({ length: 20 }, (_, i) => ITEM(`VR_${i}`, `Vrut ${i}`, `https://www.promontaz.cz/vruty/v${i}/`).replace('189,00', i === 3 ? '0' : '189,00')).join('') + '</SHOP>');
    return { FEED_URL: f, PREV_INDEX_URL: prevIndexFile(dir) };
  });
  assert.equal(r.index.items.find(it => it[0] === 'Vrut 3')[3], null);
  assert.equal(r.index.items.find(it => it[0] === 'Vrut 4')[3], 189);
});

test('build-index: produkt převzatý z minulého indexu po CARRY_MAX_AGE dnech vypadne, nový se eviduje', () => {
  const today = Math.floor(Date.now() / 864e5);
  const r = runBuild(dir => {
    const f = path.join(dir, 'f.xml');
    fs.writeFileSync(f, '<SHOP>' + Array.from({ length: 20 }, (_, i) => ITEM(`N_${i}`, `Nový ${i}`, `https://www.promontaz.cz/vruty/n${i}/`)).join('') + '</SHOP>');
    const pf = prevIndexFile(dir, 3);
    const p = JSON.parse(fs.readFileSync(pf, 'utf8'));
    // v0 převzat před 10 dny (vyprší), v1 před 2 dny (zůstane), v2 poprvé
    p.carry = { 'https://www.promontaz.cz/vruty/v0/': today - 10, 'https://www.promontaz.cz/vruty/v1/': today - 2 };
    fs.writeFileSync(pf, JSON.stringify(p));
    return { FEED_URL: f, PREV_INDEX_URL: pf, CARRY_MISSING: '1', CARRY_MAX_AGE: '7', MAX_DROP: '1' };
  });
  const names = r.index.items.map(it => it[0]);
  assert.ok(!names.includes('Vrut 0'), 'starší než týden vypadl');
  assert.ok(names.includes('Vrut 1') && names.includes('Vrut 2'));
  assert.equal(r.index.carry['https://www.promontaz.cz/vruty/v1/'], today - 2);
  assert.equal(r.index.carry['https://www.promontaz.cz/vruty/v2/'], today);
  assert.equal(r.status.prevzatoVyprselo, 1);
});
