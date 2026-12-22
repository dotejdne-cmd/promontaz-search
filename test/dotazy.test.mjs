// Regresní sada (test/dotazy.mjs, 300+ dotazů) nad celým katalogem: snímek indexu 12/2026 + vzorek novinek.
// Spuštění: node --test test/   ·   srovnání se stabilní verzí: node tools/porovnani.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadCorpus } from './corpus.mjs';
import { DOTAZY, check } from './dotazy.mjs';

const require = createRequire(import.meta.url);
const v3 = require(process.env.PSEARCH_V3 || '../search-v3.js'); // PSEARCH_V3 = zveřejněný (minifikovaný) soubor
const engine = v3.createEngine(loadCorpus(), v3.CONFIG);

test('sada má aspoň 200 dotazů a pokrývá všechny skupiny', () => {
  assert.ok(DOTAZY.length >= 200, String(DOTAZY.length));
  const g = new Set(DOTAZY.map(c => c.g));
  for (const x of ['spojovací materiál', 'stavební chemie', 'dřevo', 'elektro', 'měřicí technika', 'chytrá domácnost',
    'nářadí', 'kódy', 'překlepy', 'slang a synonyma', 'GA4 12/2026', 'parametry', 'negativní']) assert.ok(g.has(x), x);
});

for (const g of [...new Set(DOTAZY.map(c => c.g))]) {
  test(`dotazy: ${g}`, () => {
    const bad = [];
    for (const c of DOTAZY.filter(c => c.g === g)) { const e = check(engine, c); if (e.length) bad.push(`„${c.q}“: ${e.join('; ')}`); }
    assert.deepEqual(bad, []);
  });
}
