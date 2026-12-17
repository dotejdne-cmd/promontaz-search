// Seznam materiálu (B2B): rozbor vloženého seznamu, přepočet jednotek, orientační cena, stav řádku.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadCorpus } from './corpus.mjs';
const require = createRequire(import.meta.url);
const v3 = require(process.env.PSEARCH_V3 || '../search-v3.js'); // PSEARCH_V3 = zveřejněný (minifikovaný) soubor
const M = require(process.env.PSEARCH_MAT || '../search-v3-material.js');
const P = (t) => M.parseList(t, v3.parseQty).rows;

test('rozbor: množství a jednotka před i za názvem, „10x“, bez množství = 1', () => {
  const r = P('50 ks vrut 6x120\nCYKY-J 3x2,5 100 m\njistič B16 1P 10x\nsanitární silikon\n3 bal. hmoždinky 8x40\nKVH 60x120 4 ks');
  assert.deepEqual(r.map(x => [x.query, x.qty, x.unit, x.qtyGiven]), [
    ['vrut 6x120', 50, 'ks', true], ['CYKY-J 3x2,5', 100, 'm', true], ['jistič B16 1P', 10, '', true],
    ['sanitární silikon', 1, '', false], ['hmoždinky 8x40', 3, 'bal', true], ['KVH 60x120', 4, 'ks', true]]);
});

test('rozbor: rozměr se nikdy nebere jako množství (6x120, 3x2,5, M8x40, 2,5 mm²)', () => {
  const r = P('vrut 6x120\ncyky 3x2,5\nšroub M8x40\nvodič CY 2,5 mm²\nosb 18');
  assert.deepEqual(r.map(x => [x.query, x.qty, x.qtyGiven]), [
    ['vrut 6x120', 1, false], ['cyky 3x2,5', 1, false], ['šroub M8x40', 1, false], ['vodič CY 2,5 mm²', 1, false], ['osb 18', 1, false]]);
});

test('rozbor: Excel (tabulátor), CSV (středník), hlavička, číslování, EAN zůstane v dotazu', () => {
  const r = P('Název\tMnožství\tMJ\nvrut 6x120\t50\tks\n8591530100053\t2\nkabel CYKY-J 3x1,5;25;m\n1. jistič B16\n- svorka wago 221-413 20 ks');
  assert.deepEqual(r.map(x => [x.query, x.qty, x.unit]), [
    ['vrut 6x120', 50, 'ks'], ['8591530100053', 2, ''], ['kabel CYKY-J 3x1,5', 25, 'm'], ['jistič B16', 1, ''], ['svorka wago 221-413', 20, 'ks']]);
});

test('rozbor: kód nebo EAN s množstvím (bez slov)', () => {
  const r = P('8591530100053 2 bal\nVR_7114 50 ks\n5 ks EL_JIS_99010012\n3x 8591530100053\n8591530100053\n221-413 20');
  assert.deepEqual(r.map(x => [x.query, x.qty, x.unit, x.qtyGiven]), [
    ['8591530100053', 2, 'bal', true], ['VR_7114', 50, 'ks', true], ['EL_JIS_99010012', 5, 'ks', true],
    ['8591530100053', 3, '', true], ['8591530100053', 1, '', false], ['221-413', 20, '', true]]);
});

test('rozbor: limit řádků a délky, prázdné řádky', () => {
  const r = M.parseList(Array.from({ length: 400 }, (_, i) => 'vrut ' + i).join('\n\n'), v3.parseQty);
  assert.equal(r.rows.length, 150);
  assert.ok(r.truncated);
  assert.ok(P('x'.repeat(5000))[0].query.length <= 200);
  assert.deepEqual(P('\n  \n'), []);
});

test('přepočet: kusy na balení jen podle obsahu balení, zaokrouhlení nahoru, cena za balení', () => {
  const it = { unit: 'bal', pack: '100 ks', price: 216, from: false };
  let c = M.convert({ qty: 50, unit: 'ks' }, it);
  assert.equal(c.sell, 1); assert.equal(c.unit, 'bal'); assert.equal(c.price, 216); assert.match(c.note, /zaokrouhleno/);
  c = M.convert({ qty: 300, unit: 'ks' }, it);
  assert.equal(c.sell, 3); assert.equal(c.price, 648); assert.doesNotMatch(c.note, /zaokrouhleno/);
  c = M.convert({ qty: 2, unit: '' }, it);           // bez jednotky = prodejní jednotka
  assert.equal(c.sell, 2); assert.equal(c.price, 432);
  c = M.convert({ qty: 2, unit: 'bal' }, it);
  assert.equal(c.sell, 2); assert.equal(c.price, 432);
});

test('přepočet: cena za kus × kusy; balení u kusového zboží; nikdy cena za kus místo balení', () => {
  assert.equal(M.convert({ qty: 3, unit: 'bal' }, { unit: 'ks', pack: '50 ks', price: 2 }).price, 300);
  // balení „280 ml“ není počet kusů → nepočítat
  const s = M.convert({ qty: 3, unit: 'bal' }, { unit: 'ks', pack: '280 ml', price: 109 });
  assert.equal(s.price, null); assert.ok(s.warn);
  // metry u zboží po balení bez údaje o metrech → nepočítat
  const k = M.convert({ qty: 250, unit: 'm' }, { unit: 'bal', pack: '', price: 1500 });
  assert.equal(k.price, null); assert.ok(k.warn);
  // kabel po metrech
  assert.equal(M.convert({ qty: 100, unit: 'm' }, { unit: 'm', pack: '', price: 37 }).price, 3700);
  // kabel v bubnu 100 m prodávaný po balení: 250 m → 3 bal
  const b = M.convert({ qty: 250, unit: 'm' }, { unit: 'bal', pack: '100 m', price: 3000 });
  assert.equal(b.sell, 3); assert.equal(b.price, 9000);
});

test('cena: na dotaz, varianta „od“ a neznámá jednotka se nesčítají', () => {
  assert.equal(M.convert({ qty: 2, unit: '' }, { unit: 'ks', price: null }).price, null);
  assert.equal(M.convert({ qty: 2, unit: '' }, { unit: 'ks', price: 100, from: true }).price, null);
  const u = M.convert({ qty: 2, unit: '' }, { unit: '', price: 100 });
  assert.equal(u.price, null); assert.ok(u.warn);
  // necelé kusy → nahoru
  const n = M.convert({ qty: 2.5, unit: 'ks' }, { unit: 'ks', price: 10 });
  assert.equal(n.sell, 3); assert.equal(n.price, 30);
});

test('stav řádku na skutečném katalogu: EAN jistý, obecný dotaz k výběru, nesmysl nenalezen', () => {
  const data = loadCorpus({ novinky: false });
  const e = v3.createEngine(data, v3.CONFIG);
  const it = data.items.find(x => /(^| )\d{13}( |$)/.test(x[5]) && !/HASPL/.test(x[0]));
  const ean = it[5].split(' ').find(c => /^\d{13}$/.test(c));
  assert.equal(M.classify(e.search(ean, 6, true)), 'exact');
  assert.equal(M.classify(e.search('vrut 6x120', 6, true)), 'pick');
  assert.equal(M.classify(e.search('xyzzy 999', 6, true)), 'none');
  // duplicitní kód u více produktů (známá chyba dat Hašpl) → zákazník vybere
  const dup = new Map();
  data.items.forEach(x => (x[5] || '').split(' ').filter(Boolean).forEach(c => dup.set(c, (dup.get(c) || 0) + 1)));
  const dc = [...dup].find(([c, n]) => n > 1 && c.length >= 8 && !/^\d+$/.test(c));
  if (dc) assert.equal(M.classify(e.search(dc[0], 6, true)), 'pick', dc[0]);
});

test('text pro nacenění: nejisté a nenalezené položky jsou výrazně označené', () => {
  const rows = [
    { line: '50 ks vrut 6x120', qty: 50, unit: 'ks', state: 'pick', sel: 0, confirmed: false, cands: [{ name: 'Vrut 6x120', code: 'V1', unit: 'bal', pack: '100 ks', price: 216, url: 'https://x/' }] },
    { line: '8591530100053', qty: 2, unit: '', state: 'exact', sel: 0, cands: [{ name: 'Vrut 3,5x35', code: 'K2', unit: 'bal', pack: '1000 ks', price: 189, url: 'https://x/' }] },
    { line: 'xyz', qty: 1, unit: '', state: 'none', sel: -1, cands: [] }];
  const t = M.buildText(rows, false);
  assert.match(t, /1\. 50 ks \(= 1 bal\) – Vrut 6x120 \(kód V1\) \[OVĚŘIT – zadáno: 50 ks vrut 6x120\]/);
  assert.match(t, /2\. 2 bal – Vrut 3,5x35 \(kód K2\)$/m);
  assert.match(t, /3\. NENALEZENO: xyz/);
  assert.doesNotMatch(t, /Kč/, 'bez cen');
});

test('předání do nacenění: seznam do zprávy bez ztráty textu zákazníka', () => {
  const L1 = 'Prosím o nacenění materiálu:\n1. 50 ks – vrut', L2 = 'Prosím o nacenění materiálu:\n1. 10 ks – jistič';
  // prázdná zpráva → jen seznam; vlastní text → seznam se připojí za něj
  assert.equal(M.mergeMessage('', L1, '', 5000).message, L1);
  const a = M.mergeMessage('Termín do pátku.  \n', L1, '', 5000);
  assert.equal(a.message, 'Termín do pátku.\n\n' + L1);
  assert.equal(a.inserted, L1);
  // opakované předání: náš neupravený seznam se nahradí, text kolem zůstane
  assert.equal(M.mergeMessage(a.message + '\nDíky', L2, a.inserted, 5000).message, 'Termín do pátku.\n\n' + L2 + '\nDíky');
  // zákazník seznam upravil (dopsal na řádek) → nic se nemaže, nový seznam se připojí
  const edited = a.message.replace('vrut', 'vrut 6x120 nerez');
  assert.equal(M.mergeMessage(edited, L2, a.inserted, 5000).message, edited + '\n\n' + L2);
  // pole má maxlength 5000: seznam se zkrátí s poznámkou; když se nevejde vůbec, nic se nezmění (null)
  const big = 'Prosím o nacenění materiálu:\n' + Array.from({ length: 400 }, (_, i) => (i + 1) + '. 10 ks – položka ' + i).join('\n');
  const r = M.mergeMessage('Poznámka', big, '', 5000);
  assert.ok(r.message.length <= 5000 && r.message.startsWith('Poznámka\n\nProsím o nacenění materiálu:') && /seznam zkrácen/.test(r.message));
  assert.equal(M.mergeMessage('x'.repeat(4900), L1, '', 5000), null);
});
