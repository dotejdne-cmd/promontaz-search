// 3.4.3: popularita (build-pop.mjs) a obchodní řazení (search-v3.js): shoda vždy první, popularita jen mezi stejně
// relevantními výsledky, obecný dotaz rozmanitý (různé druhy a kategorie), konkrétní dotaz přesný.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { parseDemand, parseSales, readPopData, popValue, popularity, popularQueries, applyPop, SALES_EQ } from '../build-pop.mjs';
import { loadCorpus } from './corpus.mjs';

const require = createRequire(import.meta.url);
const v3 = require(process.env.PSEARCH_V3 || '../search-v3.js'); // PSEARCH_V3 = zveřejněný (minifikovaný) soubor

// ===== podklady =====
test('poptávka a prodejnost: komentáře, prázdné a neplatné řádky se přeskočí, stupeň 1–3', () => {
  assert.deepEqual(parseDemand('# hlavička\n\n880\tvruty\nx\tšpatně\n0\tnula\n1300\tjistič\n'), [{ q: 'vruty', n: 880 }, { q: 'jistič', n: 1300 }]);
  const s = parseSales('# kód\tstupeň\nVR_1\t1\nVR_2\t3\nVR_3\t7\nVR_4\t0\n\tx\n');
  assert.deepEqual([...s], [['VR_1', 1], ['VR_2', 3], ['VR_3', 3]]);
});

test('readPopData: všechny soubory poptavka*.tsv (příprava na GA4 / Search Console), chybějící složka = nic', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-pop-'));
  fs.writeFileSync(path.join(dir, 'poptavka.tsv'), '880\tvruty\n');
  fs.writeFileSync(path.join(dir, 'poptavka-ga4.tsv'), '# hledání na webu\n40\tosb\n');
  fs.writeFileSync(path.join(dir, 'prodejnost.tsv'), 'VR_1\t2\n');
  const d = readPopData(dir);
  assert.deepEqual(d.demand.map(x => x.q).sort(), ['osb', 'vruty']);
  assert.equal(d.sales.get('VR_1'), 2);
  const none = readPopData(path.join(dir, 'neni'));
  assert.deepEqual([none.demand, [...none.sales]], [[], []]);
});

test('popValue: 0 bez podkladů, roste s poptávkou i prodejností, strop 99', () => {
  assert.equal(popValue(0, 0), 0);
  assert.ok(popValue(10, 0) < popValue(100, 0) && popValue(100, 0) < popValue(1000, 0));
  assert.ok(popValue(0, 1) < popValue(0, 2) && popValue(0, 2) < popValue(0, 3));
  assert.equal(popValue(0, 3), popValue(SALES_EQ[3], 0), 'prodejnost = ekvivalent hledání, ne samostatná váha');
  assert.equal(popValue(1e9, 3), 99);
});

test('applyPop: jen pozice 12, kratší položka se doplní prázdnými 10–11, pozice 0–9 beze změny', () => {
  const a = ['A', 'a/', '', 1, 0, 'K1', 0, 1, 0, ''], b = ['B', 'b/', '', 2, 0, 'K2', 0, 0, 0, '', 'ks', '10 ks'], c = a.slice();
  applyPop([a, b, c], Uint8Array.from([40, 7, 0]));
  assert.deepEqual(a, ['A', 'a/', '', 1, 0, 'K1', 0, 1, 0, '', '', '', 40]);
  assert.deepEqual(b, ['B', 'b/', '', 2, 0, 'K2', 0, 0, 0, '', 'ks', '10 ks', 7]);
  assert.equal(c.length, 10, 'bez popularity se položka neprodlužuje');
});

// ===== malý katalog: kde popularita smí a kde nesmí rozhodnout =====
const mini = (rows, cats = ['Spojovací materiál | Vruty | Konstrukční vruty', 'Spojovací materiál | Vruty | Univerzální vruty']) => ({
  v: 1, base: 'https://x.cz/', imgBase: '', cats, manus: ['HASPL', 'SPAX'],
  items: rows.map(([name, code, cat, pop], i) => {
    const it = [name, 'p' + i + '/', '', 10, 0, code, cat || 0, 1, 0, ''];
    if (pop) it.push('', '', pop);
    return it;
  }),
});
const top = (d, q) => v3.createEngine(d, v3.CONFIG).search(q, 10).items.map(x => x.name);

test('stejná shoda: dřív populárnější; bez popularity původní pořadí', () => {
  const rows = [['Vrut konstrukční 5x60 A', 'K1'], ['Vrut konstrukční 5x60 B', 'K2', 0, 50]];
  assert.deepEqual(top(mini(rows), 'vrut konstrukční 5x60'), ['Vrut konstrukční 5x60 B', 'Vrut konstrukční 5x60 A']);
  rows[1][3] = 0;
  assert.deepEqual(top(mini(rows), 'vrut konstrukční 5x60'), ['Vrut konstrukční 5x60 A', 'Vrut konstrukční 5x60 B']);
});

test('popularita nepředběhne přesnější shodu: druh, rozměr, kód', () => {
  const d = mini([
    ['Vrut univerzální 5x60 ZZ', 'U560', 1, 99],
    ['Vrut konstrukční 5x60 ZZ', 'K560', 0, 0],
    ['Vrut konstrukční 5x80 ZZ', 'K580', 0, 99],
  ]);
  assert.equal(top(d, 'vrut konstrukční 5x60')[0], 'Vrut konstrukční 5x60 ZZ');
  assert.equal(top(d, 'vrut 5x60')[0].includes('5x60'), true);
  assert.ok(!top(d, 'vrut 5x60').includes('Vrut konstrukční 5x80 ZZ'), 'jiný rozměr se nepřidá ani kvůli popularitě');
  assert.equal(top(d, 'K560')[0], 'Vrut konstrukční 5x60 ZZ');
});

test('popularity(): hledanost dostanou jen produkty, které dotaz opravdu najde; překlep, chybějící slovo nic', () => {
  const d = mini([['Vrut konstrukční 5x60', 'K560'], ['Vrut univerzální 4x40', 'U440', 1], ['Hmoždinka 8x40', 'H840']]);
  const lib = v3;
  const r = popularity(d, lib, { demand: parseDemand('1000\tvrut konstrukční\n500\tkotevní šroub\n300\tvrut konstrukční nerez\n'), sales: parseSales('H840\t1\n') });
  assert.ok(r.levels[0] > 0, 'konstrukční vrut: poptávka');
  assert.equal(r.levels[1], 0, 'univerzální vrut dotaz „vrut konstrukční“ nenajde');
  assert.equal(r.levels[2], popValue(0, 1), 'hmoždinka jen z prodejnosti');
  assert.equal(r.stats.sShodou, 1);
  assert.equal(r.stats.bezShody, 2);
});

test('popularQueries: jen ověřené dotazy, každý z jiné skupiny, bez opakování slova a bez zápisu bez diakritiky', () => {
  const d = {
    cats: ['Spojovací materiál | Vruty', 'Spojovací materiál | Hmoždinky', 'Elektro | Vypínače'],
    items: [['Vrut konstrukční 5x60', '', '', 1, 0, '', 0], ['Hmoždinka 8x40', '', '', 1, 0, '', 1], ['Vypínač ABB Tango', '', '', 1, 0, '', 2]],
  };
  const m = [
    { q: 'vruty', n: 900, hit: [0] }, { q: 'vrut', n: 800, hit: [0] }, { q: 'vypinac', n: 2400, hit: [2] },
    { q: 'hmoždinky', n: 100, hit: [1] }, { q: 'vypínač', n: 50, hit: [2] }, { q: 'vruty do dřeva konstrukční', n: 5000, hit: [0] },
  ];
  assert.deepEqual(popularQueries(d, m, Uint8Array.from([0, 3, 0])), ['vruty', 'hmoždinky', 'vypínač']);
  assert.deepEqual(popularQueries(d, [], new Uint8Array(3)), [], 'bez podkladů nic');
});

// ===== sestavení indexu: popularita na konci položky, často hledané v indexu =====
test('build-index s podklady popularity: pozice 12 na konci, 0–9 beze změny, často hledané v indexu', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'psearch-build-pop-'));
  const feed = path.join(dir, 'feed.xml'), pop = path.join(dir, 'pop');
  fs.mkdirSync(pop);
  fs.writeFileSync(path.join(pop, 'poptavka.tsv'), '880\tvruty\n');
  fs.writeFileSync(path.join(pop, 'prodejnost.tsv'), 'VR_10005\t3\n');
  const item = (id, name, url) => `<SHOPITEM><ITEM_ID>${id}</ITEM_ID><PRODUCTNAME>${name}</PRODUCTNAME><URL>${url}</URL>` +
    `<IMGURL>https://cdn.example/x/${id}.png</IMGURL><PRICE_VAT>189,00</PRICE_VAT><MANUFACTURER>HASPL</MANUFACTURER>` +
    `<CATEGORYTEXT>Spojovací materiál | Vruty</CATEGORYTEXT><DELIVERY_DATE>0</DELIVERY_DATE></SHOPITEM>`;
  fs.writeFileSync(feed, '<SHOP>' + item('VR_10005', 'HASPL Vrut konstrukční 3,5x35', 'https://www.promontaz.cz/konstrukcni-vruty/vrut-a/') +
    item('VR_2', 'Vrut univerzální 4x40', 'https://www.promontaz.cz/konstrukcni-vruty/vrut-b/') + '</SHOP>');
  const out = path.join(dir, 'out');
  execFileSync(process.execPath, ['build-index.mjs', out], {
    cwd: new URL('..', import.meta.url).pathname,
    env: { ...process.env, FEED_URL: feed, SITEMAP_URL: '', MENU_URL: '', PREV_INDEX_URL: '', UNIT_PAGES: '0', MIN_ITEMS: '1', POP_DIR: pop },
    stdio: 'pipe',
  });
  const idx = JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8'));
  const [a, b] = idx.items;
  assert.equal(a[0], 'HASPL Vrut konstrukční 3,5x35');
  assert.equal(a[5].split(' ')[0], 'VR_10005');
  assert.equal(idx.cats[a[6]], 'Spojovací materiál | Vruty');
  assert.equal(a.length, 13);
  assert.equal(b.length, 13);
  assert.deepEqual(b.slice(10, 12), ['', '']);
  assert.ok(a[12] > b[12] && b[12] > 0, `prodávaný výš: ${a[12]} > ${b[12]}`);
  assert.deepEqual(idx.popular, ['vruty']);
  assert.deepEqual(v3.createEngine(idx, v3.CONFIG).popular, ['vruty'], 'engine předá často hledané panelu');
});

// ===== celý katalog: obecný dotaz rozmanitý, konkrétní přesný =====
const corpus = loadCorpus();
const eng = v3.createEngine(corpus, v3.CONFIG);
const top8 = q => eng.search(q, 8).items;
const leaf = x => x.category.split('|').pop().trim();

test('obecný dotaz: více druhů a kategorií v prvních 8 (vruty, šrouby), všechno odpovídá dotazu', () => {
  for (const [q, re] of [['vruty', /vrut/i], ['šrouby', /šroub/i]]) {
    const it = top8(q);
    assert.equal(it.length, 8, q);
    assert.ok(it.every(x => re.test(x.name)), `${q}: ${it.map(x => x.name).join(' | ')}`);
    assert.ok(new Set(it.map(leaf)).size >= 4, `${q}: kategorie ${[...new Set(it.map(leaf))].join(', ')}`);
  }
});

test('obecný dotaz: rozmanitost jen mezi podobně relevantními, nikdy na úkor shody', () => {
  // jistič: jen jističe (žádné chrániče ani relé kvůli rozmanitosti)
  assert.ok(top8('jističe').every(x => leaf(x) === 'Jističe'), top8('jističe').map(x => x.name).join(' | '));
  // svorky: WAGO zůstává v čele, ale ne 8× tatáž řada
  const sv = top8('svorky');
  assert.ok(/WAGO/.test(sv[0].name), sv[0].name);
  assert.ok(new Set(sv.map(x => x.name.replace(/\d.*$/, ''))).size >= 2);
});

test('konkrétní dotaz: rozměr, typ a kód beze změny (rozmanitost se nepoužije)', () => {
  assert.ok(top8('vrut 5x60').every(x => /5[,.]0?x60/.test(x.name)), top8('vrut 5x60').map(x => x.name).join(' | '));
  assert.ok(top8('cyky 3x2,5').slice(0, 4).every(x => /CYKY.*3x2,5/i.test(x.name)), top8('cyky 3x2,5').map(x => x.name).join(' | '));
  assert.ok(top8('wago 221-413')[0].name.includes('221-413'));
  assert.ok(top8('jistič b16').every(x => /B ?16|B16/i.test(x.name)), top8('jistič b16').map(x => x.name).join(' | '));
});

test('popularita z podkladů repa: index ji unese a nic přesného nerozbije', () => {
  const d = loadCorpus(), lib = v3;
  const r = popularity(d, lib, readPopData(new URL('../data', import.meta.url).pathname));
  applyPop(d.items, r.levels);
  assert.ok(r.stats.sShodou > 150, `dotazy se shodou: ${r.stats.sShodou}`);
  assert.ok(r.popular.length >= 6, r.popular.join(', '));
  const e = v3.createEngine(d, v3.CONFIG);
  for (const q of ['vrut 5x60', 'cyky 3x2,5', 'wago 221-413', 'osb 18', 'jistič b16', '8590125418801']) {
    const a = e.search(q, 20), b = eng.search(q, 20);
    assert.equal(a.total, b.total, q);
    // popularita jen přeskládá výsledky se stejným skóre: posloupnost skóre zůstává stejná
    assert.deepEqual(a.items.map(x => x.score), b.items.map(x => x.score), q);
  }
});
