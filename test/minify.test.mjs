// Minifikované zveřejněné skripty (release.mjs, od psearch.minifyFrom) musí dávat přesně stejné výsledky
// jako čitelný zdroj: celá regresní sada dotazů, filtry, kategorie, nulové výsledky i funkce seznamu materiálu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { writeRelease, releaseConfig, cmpVersion } from '../release.mjs';
import { loadCorpus } from './corpus.mjs';
import { DOTAZY } from './dotazy.mjs';

const require = createRequire(import.meta.url);
const ROOT = new URL('..', import.meta.url).pathname;
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-min-'));
const rel = await writeRelease(out);
const load = (f) => { const m = { exports: {} }; new Function('module', 'exports', fs.readFileSync(f, 'utf8'))(m, m.exports); return m.exports; };
const data = loadCorpus();

const extra = fs.readFileSync(path.join(ROOT, 'tools', 'regress-queries.txt'), 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
const QUERIES = [...new Set([...DOTAZY.map(c => c.q), ...DOTAZY.filter(c => c.same).map(c => c.same), ...extra,
  '8591530100053', 'VR_7114', 'jistič 3f b16', 'xyzzy neexistuje', 'lepidlo xyzzy', 'a', '  ', 'vrut 6x120 '.repeat(30), '<script>alert(1)</script>'])];

function same(readable, minified, label) {
  const A = readable.createEngine(data, readable.CONFIG), B = minified.createEngine(data, minified.CONFIG);
  assert.equal(B.size, A.size, label + ': velikost');
  let n = 0;
  for (const q of QUERIES) {
    for (const [limit, noRest] of [[8, false], [2000, false], [6, true]]) {
      assert.deepEqual(B.search(q, limit, noRest), A.search(q, limit, noRest), `${label}: „${q}“ (${limit}${noRest ? ', bez zbytku' : ''})`);
      n++;
    }
  }
  // filtry stránky výsledků (skladem, výrobce)
  for (const q of ['jističe', 'šrouby', 'vruty', 'zásuvka']) {
    const r = A.search(q, 50);
    const manu = r.facets && r.facets.manus && r.facets.manus[0] && r.facets.manus[0][0];
    for (const f of [{ stock: true }, manu ? { manu } : null].filter(Boolean)) {
      assert.deepEqual(B.search(q, 50, false, f), A.search(q, 50, false, f), `${label}: „${q}“ filtr ${JSON.stringify(f)}`);
      n++;
    }
  }
  return n;
}

test('zkušební verze (search-v3-next.js): minifikovaná = čitelná na celé sadě dotazů', () => {
  const n = same(require('../search-v3.js'), load(path.join(out, 'search-v3-next.js')), 'next');
  assert.ok(n > 1000, 'porovnáno ' + n);
});

test('stabilní verze pro zákazníky (search-v3.js = kanál + stable): stejné výsledky jako její zdroj', () => {
  const { stable } = releaseConfig();
  const n = same(require(`../versions/search-v3-${stable}.js`), load(path.join(out, 'search-v3.js')), 'stable ' + stable);
  assert.ok(n > 1000);
});

test('každá minifikovaná verze z versions/ = její čitelný zdroj', () => {
  const { minifyFrom } = releaseConfig();
  for (const f of rel.versions.filter(f => cmpVersion(/(\d+\.\d+\.\d+)\.js$/.exec(f)[1], minifyFrom) >= 0)) {
    same(require(`../versions/${f}`), load(path.join(out, f)), f);
  }
});

test('seznam materiálu: minifikovaný modul = čitelný (rozbor, přepočet, stavy, text, sloučení zprávy)', () => {
  const A = require('../search-v3-material.js'), B = load(path.join(out, 'search-v3-material-next.js'));
  const v3 = require('../search-v3.js');
  const lists = [
    '50 ks vrut 6x120\nCYKY-J 3x2,5 100 m\nxyzzy neexistuje 999\n8591530100053 2 bal',
    'Položka;Množství;MJ\n1. vrut 6x120;50;ks\n2) jistič B16;10;ks\n- 3x 8591530100053\n5 ks EL_JIS_60998223',
    'VR_7114 50 ks\n\n\n   \n' + 'x'.repeat(500), '1\n2\n3', '',
  ];
  for (const t of lists) assert.deepEqual(B.parseList(t, v3.parseQty), A.parseList(t, v3.parseQty), t.slice(0, 40));
  const it = { name: 'Vrut', unit: 'bal', pack: 'bal. 100 ks', price: 216, code: 'V1' };
  for (const row of [{ qty: 50, unit: 'ks', qtyGiven: true }, { qty: 2, unit: 'bal', qtyGiven: true }, { qty: 3, unit: 'm', qtyGiven: true }, { qty: 1, unit: '', qtyGiven: false }]) {
    assert.deepEqual(B.convert(row, it), A.convert(row, it), JSON.stringify(row));
  }
  const res = { total: 3, items: [{ name: 'a', exact: true, score: 120 }, { name: 'b', score: 50 }, { name: 'c', score: 49 }] };
  assert.deepEqual(B.classify(res), A.classify(res));
  const rows = [{ line: '50 ks vrut', qty: 50, unit: 'ks', qtyGiven: true, state: 'pick', sel: 0, cands: [it] }, { line: 'xyzzy', state: 'none', sel: -1, cands: [] }];
  assert.equal(B.buildText(rows, true), A.buildText(rows, true));
  for (const [cur, last] of [['', ''], ['Text.', ''], ['Text.\n\nProsím o nacenění materiálu:\n1. x', 'Prosím o nacenění materiálu:\n1. x'], ['x'.repeat(4900), '']]) {
    assert.deepEqual(B.mergeMessage(cur, 'Prosím o nacenění materiálu:\n1. y', last, 5000), A.mergeMessage(cur, 'Prosím o nacenění materiálu:\n1. y', last, 5000));
  }
});
