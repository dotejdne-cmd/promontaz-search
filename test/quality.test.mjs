// Kontrola kvality dat a ověřené odkazy kategorií (build-quality.mjs, 3.4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMenu, categoryLinks, carryLinks, qualityReport, eanValid } from '../build-quality.mjs';

const MENU = '<ul><li><a href="/srouby/" data-testid="headerMenuItem" role="menuitem"><b>Šrouby</b></a></li>' +
  '<li><a href="/sroub-vratovy/" data-testid="headerMenuItem" role="menuitem">Šroub vratový</a></li>' +
  '<li><a href="/prislusenstvi-2/" data-testid="headerMenuItem" role="menuitem">Příslušenství</a></li>' +
  '<li><a href="/prislusenstvi-3/" data-testid="headerMenuItem" role="menuitem">Příslušenství</a></li>' +
  '<li><a href="/x/" class="menu-image" data-testid="headerMenuItem" tabindex="-1">obrázek</a></li></ul>';

test('menu: odkazy a názvy kategorií, obrázkové odkazy a duplicity se nepočítají', () => {
  const m = parseMenu(MENU);
  assert.equal(m.get('/srouby/'), 'Šrouby');
  assert.equal(m.get('/sroub-vratovy/'), 'Šroub vratový');
  assert.ok(!m.has('/x/'));
});

test('odkazy kategorií: jen adresy z menu, nejednoznačné názvy bez odkazu', () => {
  const data = { cats: ['Spojovací materiál | Šrouby | Šroub vratový', 'Stavební chemie | Příslušenství', 'Elektro | Bez menu'],
    items: [['a', 'sroub-vratovy/a/', '', 1, 0, '', 0], ['b', 'sroub-vratovy/b/', '', 1, 0, '', 0], ['c', 'prislusenstvi-2/c/', '', 1, 0, '', 1], ['d', 'tajna/d/', '', 1, 0, '', 2]] };
  const { catUrl, grpUrl } = categoryLinks(data, parseMenu(MENU));
  assert.deepEqual(catUrl, ['sroub-vratovy/', 'prislusenstvi-2/', '']);
  assert.equal(grpUrl['Šrouby'], 'srouby/');
  assert.ok(!('Příslušenství' in grpUrl), 'dvě kategorie stejného jména → bez odkazu');
  const carried = carryLinks({ cats: ['Elektro | Bez menu', 'Spojovací materiál | Šrouby | Šroub vratový'] }, { cats: data.cats, catUrl, grpUrl });
  assert.deepEqual(carried.catUrl, ['', 'sroub-vratovy/']);
});

test('EAN: kontrolní číslice', () => {
  assert.ok(eanValid('8591530100053'));
  assert.ok(eanValid('8595100118929'));
  assert.ok(!eanValid('8591530100054'));
  assert.ok(!eanValid('12345'));
});

test('kvalita dat: duplicitní kódy, neplatné EAN a ceny, vypadlé kategorie – jen hlášení', () => {
  const prev = { cats: ['A', 'B'], items: [...Array(5)].map((_, i) => ['p' + i, 'b/' + i + '/', '', 1, 0, '', 1]).concat([['x', 'a/x/', '', 1, 0, '', 0]]) };
  const data = { base: 'https://e/', cats: ['A'], items: [
    ['Vrut 1', 'a/1/', 'i.png', 10, 0, 'K1 8591530100053 VKS035', 0],
    ['Vrut 2', 'a/2/', '', 0, 0, 'K2 8591530100054 VKS035', 0],
    ['Vrut 3', 'a/3/', 'i.png', null, 0, 'K3 -', 0],
    ['Lepidlo – pytel / paleta', 'a/4/', 'i.png', 619, 0, 'L1 L1_PAL', 0, 1, 1, ''],
    ['Vrut 5', 'a/5/', 'i.png', 10, 0, 'K5', 0, 1, 0, '', 'bal', '100 ks'],
  ] };
  const q = qualityReport(data, prev);
  assert.equal(q.souhrn.duplicitniKody, 1);
  assert.match(q.priklady.duplicitniKody[0], /^VKS035: Vrut 1 \| Vrut 2/);
  assert.equal(q.souhrn.neplatneEAN, 1);
  assert.equal(q.souhrn.neplatnaCena, 1);
  assert.equal(q.souhrn.bezCeny, 1);
  assert.equal(q.souhrn.kodPomlcka, 1);
  assert.equal(q.souhrn.bezObrazku, 1);
  assert.equal(q.souhrn.bezJednotky, 3, 'Vrut 1–3 bez jednotky');
  assert.equal(q.souhrn.variantyBezJednotky, 1, 'varianty pytel × paleta nejsou chyba jednotky');
  assert.deepEqual(q.priklady.vypadleKategorie, ['B (5)']);
  assert.ok(q.upozorneni.length >= 4);
  assert.deepEqual(data.items[1], ['Vrut 2', 'a/2/', '', 0, 0, 'K2 8591530100054 VKS035', 0], 'data se nemění');
});
