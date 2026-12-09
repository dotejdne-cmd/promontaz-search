// Návrhy do slovníku z reálných dotazů zákazníků (GA4). NIC NEMĚNÍ – jen vypíše přehled k ruční kontrole.
//
// Použití: node tools/ga4-navrhy.mjs export.csv [index.json] > navrhy.md
//   export.csv: GA4 → Prozkoumat → volný formát, dimenze „Název události“ + vlastní dimenze search_term
//               (volitelně chybi, oprava), metrika „Počet událostí“; Sdílet → Stáhnout CSV.
//               Sloupce se poznají podle názvu (event / událost, search_term / hledan, chybi, oprava, count / počet).
//   index.json: výchozí snímek test/data (pro kontrolu, co dnešní verze najde).
//
// Výstup (Markdown), seřazeno podle počtu:
//   1. Dotazy bez výsledku (naseptavac_nic / naseptavac_stranka s 0), které dnešní verze pořád nenajde,
//      a nejbližší slova z katalogu – kandidáti na synonymum nebo překlep.
//   2. Dotazy bez výsledku, které dnešní verze už najde (ověřit, že správně).
//   3. Opravy překlepů, které vyhledávač dělá nejčastěji (parametr oprava) – zkontrolovat, že jsou správné.
//   4. Hledané výrazy s výsledky, ale bez kliknutí – možná špatné pořadí nebo chybějící synonymum.
//
// Pravidla pro přidání synonyma (README, „Slovník“): jen technicky rovnocenné výrazy; nikdy nepárovat
// odlišné výrobky (jistič ≠ chránič, Shelly 1 ≠ 1PM…); čísla, kódy a normy se nikdy neopravují.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
const require = createRequire(import.meta.url);
const v3 = require('../search-v3.js');

const [csvPath, indexPath] = process.argv.slice(2);
if (!csvPath) { console.error('Použití: node tools/ga4-navrhy.mjs export.csv [index.json]'); process.exit(2); }

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.length > 1 && !String(r[0]).startsWith('#'));
}

const rows = parseCsv(fs.readFileSync(csvPath, 'utf8'));
const head = rows.shift().map(h => h.toLowerCase());
const col = re => head.findIndex(h => re.test(h));
const cEv = col(/event|událost|udalost/), cQ = col(/search_term|hledan|výraz|vyraz/), cMiss = col(/chybi/), cFix = col(/oprava/), cN = col(/count|počet|pocet/);
if (cQ < 0) { console.error('V CSV chybí sloupec search_term. Hlavička: ' + head.join(', ')); process.exit(2); }
const num = s => Number(String(s || '1').replace(/[\s ]/g, '').replace(',', '.')) || 0;

const data = indexPath ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : loadCorpus({ novinky: false });
const engine = v3.createEngine(data, v3.CONFIG);
// slovník katalogu pro „nejbližší slova“
const vocab = new Map();
for (const it of data.items) for (const t of v3.tokens(it[0])) if (/^[a-z]{4,}$/.test(t)) vocab.set(t, (vocab.get(t) || 0) + 1);
const words = [...vocab.keys()];
function nearest(w) {
  if (!/^[a-z]{4,}$/.test(w)) return [];
  const out = [];
  for (const v of words) { if (Math.abs(v.length - w.length) > 3 || v === w) continue; const d = v3.dl(w, v, 2.5); if (d <= 2.5) out.push([v, d]); }
  return out.sort((a, b) => a[1] - b[1] || vocab.get(b[0]) - vocab.get(a[0])).slice(0, 4).map(([v, d]) => `${v} (${d.toFixed(1)})`);
}

const agg = new Map(); // dotaz → {nic, hledani, klik, opravy:Map}
const fixes = new Map();
for (const r of rows) {
  const ev = cEv >= 0 ? r[cEv] : 'naseptavac_nic';
  const q = String(r[cQ] || '').trim().toLowerCase();
  if (!q || q === '(not set)') continue;
  const n = cN >= 0 ? num(r[cN]) : 1;
  const a = agg.get(q) || { nic: 0, hledani: 0, klik: 0 }; agg.set(q, a);
  if (ev === 'naseptavac_nic') a.nic += n;
  else if (ev === 'naseptavac_hledani' || ev === 'naseptavac_stranka') a.hledani += n;
  else if (ev === 'naseptavac_klik' || ev === 'naseptavac_stranka_klik') a.klik += n;
  if (cFix >= 0 && r[cFix] && r[cFix] !== '(not set)') for (const p of r[cFix].split(' ')) fixes.set(p, (fixes.get(p) || 0) + n);
}

const L = ['# Návrhy do slovníku z GA4', '', `Zdroj: ${csvPath} · katalog ${data.items.length} produktů · vyhledávač ${v3.VERSION}`, '',
  '> Jen návrhy. Každé synonymum ověřit: musí jít o technicky stejný výrobek. Nic se nepřidává automaticky.', ''];
const nic = [...agg].filter(([, a]) => a.nic > 0).sort((x, y) => y[1].nic - x[1].nic);
const still = [], solved = [];
for (const [q, a] of nic) { const r = engine.search(q, 3); (r.total ? solved : still).push([q, a, r]); }
L.push(`## 1. Pořád bez výsledku (${still.length})`, '', '| dotaz | počet | chybí slovo | nejbližší slova v katalogu |', '|---|---:|---|---|');
for (const [q, a, r] of still.slice(0, 150)) {
  const miss = (r.missing || []).join(' ') || q;
  L.push(`| ${q} | ${a.nic} | ${miss} | ${miss.split(' ').flatMap(w => nearest(v3.norm(w))).slice(0, 4).join(', ') || '—'} |`);
}
L.push('', `## 2. Dříve bez výsledku, dnes nalezeno (${solved.length}) – ověřit správnost`, '', '| dotaz | počet | nalezeno | 1. výsledek | oprava |', '|---|---:|---:|---|---|');
for (const [q, a, r] of solved.slice(0, 150)) L.push(`| ${q} | ${a.nic} | ${r.total} | ${r.items[0].name} | ${(r.corrected || []).map(c => c.from + '→' + c.to).join(', ')} |`);
L.push('', `## 3. Nejčastější opravy překlepů (${fixes.size})`, '', '| oprava | počet |', '|---|---:|');
for (const [p, n] of [...fixes].sort((x, y) => y[1] - x[1]).slice(0, 100)) L.push(`| ${p.replace('>', ' → ')} | ${n} |`);
const noClick = [...agg].filter(([, a]) => a.hledani >= 5 && a.klik === 0).sort((x, y) => y[1].hledani - x[1].hledani);
L.push('', `## 4. Hledáno aspoň 5×, ale bez kliknutí (${noClick.length})`, '', '| dotaz | hledání | 1. výsledek dnes |', '|---|---:|---|');
for (const [q, a] of noClick.slice(0, 100)) { const r = engine.search(q, 1); L.push(`| ${q} | ${a.hledani} | ${r.items[0] ? r.items[0].name : '— nic —'} |`); }
console.log(L.join('\n'));
