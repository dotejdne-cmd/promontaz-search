// Srovnání stabilní verze (versions/search-v3-<stable>.js) × kandidáta (search-v3.js) na stejném katalogu.
// Použití: node tools/porovnani.mjs [--md] [--stable 3.2.0] [--index cesta/index.json]
//   výchozí katalog: test/corpus.mjs (snímek indexu 12/2026 + vzorek novinek)
// Vypíše: úspěšnost regresní sady po skupinách, dotazy, kde se verze liší, a rychlost (sestavení, dotaz).
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
import { DOTAZY, check } from '../test/dotazy.mjs';
const require = createRequire(import.meta.url);
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const md = process.argv.includes('--md');
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const stable = arg('--stable') || pkg.psearch.stable;
const data = arg('--index') ? JSON.parse(fs.readFileSync(arg('--index'), 'utf8')) : loadCorpus();

const A = require(`../versions/search-v3-${stable}.js`), B = require('../search-v3.js');
function timed(lib) {
  const t0 = performance.now(); const e = lib.createEngine(data, lib.CONFIG); const build = performance.now() - t0;
  return { e, build };
}
const a = timed(A), b = timed(B);
const groups = {};
const rows = [];
for (const c of DOTAZY) {
  const ea = check(a.e, c), eb = check(b.e, c);
  const g = groups[c.g] || (groups[c.g] = { n: 0, a: 0, b: 0 });
  g.n++; if (!ea.length) g.a++; if (!eb.length) g.b++;
  if (!!ea.length !== !!eb.length || eb.length) rows.push({ q: c.q, g: c.g, a: ea, b: eb });
}
// rychlost: každý dotaz sady 5× (průměr na dotaz, ms)
function speed(e) {
  const qs = DOTAZY.map(c => c.q); for (const q of qs) e.search(q, 60);
  const t0 = performance.now(); for (let k = 0; k < 5; k++) for (const q of qs) e.search(q, 60);
  return (performance.now() - t0) / (qs.length * 5);
}
const sa = speed(a.e), sb = speed(b.e);
const tot = Object.values(groups).reduce((s, g) => ({ n: s.n + g.n, a: s.a + g.a, b: s.b + g.b }), { n: 0, a: 0, b: 0 });

const L = [];
L.push(md ? `## Regresní sada: ${stable} × ${B.VERSION} (${data.items.length} produktů)\n` : `Regresní sada: ${stable} × ${B.VERSION} (${data.items.length} produktů)`);
if (md) { L.push('| skupina | dotazů | ' + stable + ' | ' + B.VERSION + ' |'); L.push('|---|---:|---:|---:|'); }
for (const [k, g] of Object.entries(groups)) L.push(md ? `| ${k} | ${g.n} | ${g.a} | ${g.b} |` : `  ${k.padEnd(20)} ${String(g.n).padStart(4)}  ${stable}: ${String(g.a).padStart(4)}  ${B.VERSION}: ${String(g.b).padStart(4)}`);
L.push(md ? `| **celkem** | **${tot.n}** | **${tot.a}** | **${tot.b}** |\n` : `  ${'celkem'.padEnd(20)} ${String(tot.n).padStart(4)}  ${stable}: ${String(tot.a).padStart(4)}  ${B.VERSION}: ${String(tot.b).padStart(4)}`);
L.push(md ? `Rychlost (Node, tento počítač): sestavení indexu ${a.build.toFixed(0)} → ${b.build.toFixed(0)} ms, dotaz ${sa.toFixed(2)} → ${sb.toFixed(2)} ms.\n` :
  `Rychlost: sestavení ${a.build.toFixed(0)} → ${b.build.toFixed(0)} ms, dotaz ${sa.toFixed(2)} → ${sb.toFixed(2)} ms`);
const worse = rows.filter(r => !r.a.length && r.b.length), better = rows.filter(r => r.a.length && !r.b.length), both = rows.filter(r => r.a.length && r.b.length);
L.push(`${md ? '### ' : '\n'}Zhoršení (${stable} ✓, ${B.VERSION} ✗): ${worse.length}`);
worse.forEach(r => L.push(`- „${r.q}“ (${r.g}): ${r.b.join('; ')}`));
L.push(`${md ? '\n### ' : '\n'}Chyba v obou verzích: ${both.length}`);
both.forEach(r => L.push(`- „${r.q}“ (${r.g}): ${r.b.join('; ')}`));
L.push(`${md ? '\n### ' : '\n'}Zlepšení (${stable} ✗, ${B.VERSION} ✓): ${better.length}`);
better.forEach(r => L.push(`- „${r.q}“ (${r.g}) – ve ${stable}: ${r.a[0]}`));
console.log(L.join('\n'));
process.exitCode = worse.length ? 1 : 0;
