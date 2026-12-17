// 3.4: kategorie k výsledkům, filtry stránky výsledků, délka dotazu. Data: snímek skutečného indexu + menu e-shopu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadCorpus } from './corpus.mjs';
const require = createRequire(import.meta.url);
const v3 = require(process.env.PSEARCH_V3 || '../search-v3.js'); // PSEARCH_V3 = zveřejněný (minifikovaný) soubor
const data = loadCorpus();
const engine = v3.createEngine(data, v3.CONFIG);
const catNames = (q) => (engine.search(q, 8).cats || []).map(c => c.name);
const menuUrls = new Set(require('./data/menu-2026-12-17.json').map(x => data.base + x[0].slice(1)));

test('kategorie: obecný dotaz nabídne odpovídající kategorii', () => {
  assert.equal(catNames('jističe')[0], 'Jističe');
  assert.equal(catNames('šrouby')[0], 'Šrouby');
  assert.equal(catNames('vruty')[0], 'Vruty');
  assert.ok(catNames('hmoždinky').includes('Hmoždinky'));
  assert.ok(catNames('montážní pěna').includes('Montážní pěny'));
  assert.ok(catNames('silikon do koupelny').includes('Sanitární silikony'), 'účelový dotaz → kategorie cíle');
});

test('kategorie: značka (ABB, WAGO) se nenabízí jako druh zboží, kořen (Elektromateriál) také ne', () => {
  for (const q of ['zásuvka', 'wago', 'abb', 'svorky', 'jističe', 'oez']) {
    const c = catNames(q);
    assert.ok(!c.includes('ABB') && !c.includes('WAGO') && !c.includes('Elektromateriál') && !c.includes('Spojovací materiál'), q + ': ' + c);
  }
  assert.equal(catNames('zásuvka')[0], 'Vypínače a zásuvky');
});

test('kategorie: jen ověřené adresy z menu e-shopu, nejvýš 3, bez duplicit', () => {
  for (const q of ['jističe', 'vruty', 'šrouby', 'silikon', 'kabel', 'rozvaděč', 'svorky', 'lepidlo', 'oez', 'chránič']) {
    const c = engine.search(q, 8).cats;
    assert.ok(c.length <= 3, q);
    assert.equal(new Set(c.map(x => x.url)).size, c.length, q);
    for (const x of c) assert.ok(menuUrls.has(x.url), q + ' → ' + x.url);
  }
});

test('kategorie: bez ověřených adres (starý index) žádné odkazy', () => {
  const old = loadCorpus({ links: false, novinky: false });
  const e = v3.createEngine(old, v3.CONFIG);
  assert.deepEqual(e.search('jističe', 8).cats, []);
});

test('kategorie: nulový výsledek nabídne kategorie jen pro širší dotaz, který zákazník uvidí', () => {
  const r = engine.search('lepidlo na zrcadla', 8);
  assert.equal(r.total, 0);
  assert.equal(r.rest, 'lepidlo');
  assert.ok(r.restCats.length >= 1 && r.restCats[0].name === 'Montážní lepidla', JSON.stringify(r.restCats));
  assert.deepEqual(r.cats, []);
});

test('filtry: skladem a výrobce ze všech nalezených, počty souhlasí', () => {
  const all = engine.search('jistič b16', 200, false, {});
  assert.ok(all.facets && all.facets.total === all.total);
  const st = engine.search('jistič b16', 200, false, { stock: true });
  assert.equal(st.total, all.facets.stock);
  assert.ok(st.items.every(i => i.stock));
  const m = all.facets.manus[0];
  const bm = engine.search('jistič b16', 200, false, { manu: m[0] });
  assert.equal(bm.total, m[1]);
  assert.ok(bm.items.every(i => i.manufacturer === m[0]));
  assert.deepEqual(bm.cats, all.cats, 'kategorie z nefiltrovaného výsledku');
  // filtr se nepřenese do dalšího dotazu
  assert.equal(engine.search('jistič b16', 200).total, all.total);
  assert.equal(engine.search('jistič b16', 200).facets, undefined);
});

test('dlouhý vstup: zkrátí se, nespadne a je rychlý', () => {
  const t = Date.now();
  const r = engine.search('vrut '.repeat(2000), 8);
  assert.ok(Date.now() - t < 2000);
  assert.ok(r && typeof r.total === 'number');
  assert.equal(engine.search('<img src=x onerror=alert(1)>', 8).total, 0);
});
