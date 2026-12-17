// Popularita produktů pro jemné řazení našeptávače (3.4.3; používá build-index.mjs, testuje test/pop.test.mjs).
//
// Dva nezávislé signály, žádný se nedomýšlí:
//  - poptávka na trhu (data/poptavka.tsv): hledanost dotazů v Google (Keyword Planner). Hledanost dotazu se rozdělí
//    mezi produkty, které na ten dotaz vyhledávač sám ukáže mezi hlavními výsledky (stejný engine jako na webu),
//    takže „cyky 3x2,5“ zvedne právě ty kabely a „zemní vruty“ zemní vruty – bez ručních výjimek;
//  - vlastní prodejnost (data/prodejnost.tsv): hrubý stupeň 1–3 podle počtu objednávek s produktem.
// Výsledek je číslo 0–99 na pozici 12 položky indexu (logaritmická stupnice; 0 = nic se neví → nezapisuje se):
// 8 × log2(1 + hledání/měsíc připadající na produkt + ekvivalent prodejnosti). Prodejnost se počítá jako ekvivalent
// poptávky (stupeň 1 → 16, 2 → 64, 3 → 256 hledání/měsíc), takže oba signály se sčítají a ani jeden není jediný zdroj:
// produkt, který se u nás zatím neprodal, ale trh ho hledá, není znevýhodněn; prodávaný bez veřejné poptávky také ne.
// Z čísla nejde zpětně zjistit, kolik se čeho prodalo. Ve vyhledávání je to jen jemné pořadí mezi podobně
// relevantními výsledky (search-v3.js: stejné skóre → populárnější; POP_DIV u obecného dotazu).
import fs from 'node:fs';
import path from 'node:path';

// řádky „hodnota <TAB> hodnota“; # komentář a prázdné řádky se přeskočí
export function parseTsv(text) {
  return String(text || '').split(/\r?\n/).filter(l => l.trim() && !/^\s*#/.test(l)).map(l => l.split('\t').map(s => s.trim()));
}
// poptávka: „hledání/měsíc <TAB> dotaz“ → [{ q, n }]
export function parseDemand(text) {
  return parseTsv(text).map(([n, q]) => ({ q, n: Number(n) })).filter(x => x.q && Number.isFinite(x.n) && x.n > 0);
}
// prodejnost: „kód <TAB> stupeň 1–3“ → Map(kód → stupeň)
export function parseSales(text) {
  const m = new Map();
  for (const [code, t] of parseTsv(text)) { const v = Math.max(0, Math.min(3, Math.round(Number(t)))); if (code && v) m.set(code, v); }
  return m;
}
// Poptávka = všechny soubory poptavka*.tsv ve složce (dnes poptavka.tsv z Keyword Planneru; později lze přidat
// např. poptavka-ga4.tsv z hledání na webu nebo poptavka-gsc.tsv ze Search Console ve stejném formátu – bez změny kódu).
export function readPopData(dir = 'data') {
  const rd = f => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /^poptavka[\w-]*\.tsv$/.test(f)).sort(); } catch {}
  return { demand: files.flatMap(f => parseDemand(rd(f))), sales: parseSales(rd('prodejnost.tsv')), files };
}

// prodejnost (stupeň 1–3) jako ekvivalent hledání/měsíc; výsledná popularita 0–99
export const SALES_EQ = [0, 16, 64, 256];
export const popValue = (dem, tier) => Math.min(99, Math.round(8 * Math.log2(1 + dem + SALES_EQ[tier || 0])));

// data = index (bez pozice 12), lib = search-v3.js (createEngine, CONFIG) → { levels: Uint8Array (0–99), stats }
export function popularity(data, lib, { demand = [], sales = new Map() } = {}) {
  const items = data.items, n = items.length, dem = new Float64Array(n), levels = new Uint8Array(n), tiers = new Uint8Array(n);
  const stats = { dotazu: demand.length, sShodou: 0, bezShody: 0, prodejnost: 0, rozlozeni: { '0': 0, '1-39': 0, '40-59': 0, '60-79': 0, '80-99': 0 } };
  const matched = [];                        // dotazy s ověřenou shodou: { q, n, hit: [index položky] } (pro popularQueries)
  if (demand.length) {
    const e = lib.createEngine(data, lib.CONFIG), byUrl = new Map();
    items.forEach((it, i) => byUrl.set(data.base + it[1], i));
    for (const { q, n: vol } of demand) {
      const r = e.search(q, n, true);
      // opravený překlep nebo chybějící slovo: dotaz nemíří na náš sortiment → nic
      if (!r.items.length || (r.corrected && r.corrected.length) || (r.missing && r.missing.length)) { stats.bezShody++; continue; }
      // hlavní výsledky: do 2 bodů od nejlepšího (příslušenství a sady mají ≥ 2,5 méně – HEAD_BONUS)
      const top = Math.max(...r.items.map(x => x.score)), hit = r.items.filter(x => x.score >= top - 2);
      // jediný produkt z mnoha nalezených = jen náhodná shoda fráze v názvu („abb zásuvky“ → jedna DIN zásuvka), ne poptávka po něm
      if (hit.length === 1 && r.total > 10) { stats.bezShody++; continue; }
      const ids = hit.map(x => byUrl.get(x.url)).filter(i => i !== undefined);
      for (const i of ids) dem[i] += vol / hit.length;
      matched.push({ q, n: vol, hit: ids });
      stats.sShodou++;
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const c of String(items[i][5] || '').split(' ')) if (c && sales.has(c)) s = Math.max(s, sales.get(c));
    if (s) stats.prodejnost++;
    tiers[i] = s;
    const v = levels[i] = popValue(dem[i], s);
    stats.rozlozeni[v === 0 ? '0' : v < 40 ? '1-39' : v < 60 ? '40-59' : v < 80 ? '60-79' : '80-99']++;
  }
  return { levels, stats, popular: popularQueries(data, matched, tiers) };
}

// Často hledané dotazy pro prázdné pole (3.4.3): jen dotazy z poptávky, které vyhledávač na náš sortiment opravdu
// najde (matched), seřazené podle hledanosti + ekvivalentu naší prodejnosti nalezených produktů. Každý z jiné skupiny
// kategorií a bez společného slova s už vybraným (osb desky / osb deska), jen 1–2 slova, která se v katalogu píšou
// přesně tak (vyřadí zápis bez diakritiky „vypinac“). Nic se nedomýšlí: bez podkladů je seznam prázdný.
export function popularQueries(data, matched, tiers, max = 8) {
  const segs = (data.cats || []).map(c => String(c || '').split('|').map(x => x.trim()).filter(x => x && x !== 'Heureka.cz'));
  const roots = new Set(segs.filter(sg => sg.length > 1).map(sg => sg[0]));
  const group = segs.map(sg => { let r = 0; for (let k = sg.length - 2; k > 0; k--) if (roots.has(sg[k])) { r = k; break; } return sg[r + 1] || sg[r] || ''; });
  const words = new Set(), lw = s => String(s || '').toLowerCase().split(/[^0-9a-zá-žäöüß,.]+/i).filter(Boolean);
  for (const it of data.items) for (const w of lw(it[0])) words.add(w);
  for (const c of data.cats || []) for (const w of lw(c)) words.add(w);
  const stem = w => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 4);
  const cand = matched.map(m => {
    const cnt = new Map();
    for (const i of m.hit) { const g = group[data.items[i][6]]; cnt.set(g, (cnt.get(g) || 0) + 1); }
    const g = [...cnt].sort((a, b) => b[1] - a[1])[0];
    return { q: m.q, w: lw(m.q), g: g ? g[0] : '', score: m.n + m.hit.reduce((s, i) => s + SALES_EQ[tiers[i] || 0], 0) };
  }).filter(c => c.w.length && c.w.length <= 2 && c.q.length <= 30 && c.w.every(w => words.has(w)))
    .sort((a, b) => b.score - a.score || a.q.localeCompare(b.q, 'cs'));
  const out = [], usedG = new Set(), usedW = new Set();
  for (const c of cand) {
    if (out.length >= max) break;
    if (usedG.has(c.g) || c.w.some(w => usedW.has(stem(w)))) continue;
    out.push(c.q); usedG.add(c.g); for (const w of c.w) usedW.add(stem(w));
  }
  return out;
}

// zapíše popularitu na pozici 12 (pozice 10–11 doplní prázdné; 0–9 beze změny – čte je Jarda)
export function applyPop(items, levels) {
  items.forEach((it, i) => {
    if (it.length > 12) it.length = 12;
    if (!levels[i]) return;
    while (it.length < 12) it.push('');
    it[12] = levels[i];
  });
}
