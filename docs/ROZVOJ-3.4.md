# Rozvoj vyhledávače 3.4 – průběžný záznam (checkpoint)

Soubor slouží k navázání práce (i po ztrátě kontextu). Rozlišuje **změřeno** / **odhad** / **simulace**.

## Výchozí stav (3.3.2, stabilní od 16. 12. 2026)

Měřeno `node tools/perf-ui.mjs --index <živý index 17. 12. 08:25> --x 1,4,6 --net none,4g,3g --runs 3`
(Chromium headless, lokální server s gzip jako GitHub Pages, emulace CPU a sítě přes CDP; medián ze 3 běhů).
Surová data: `docs/perf/baseline-3.3.2.json`.

| | velikost |
|---|---|
| search-v3.js | 70,4 kB (gzip 23,9 kB) |
| index.json (16 267 produktů) | 4 769 kB (gzip 999 kB) |

| síť | CPU | kliknutí → připraveno | nejdelší úloha hlavního vlákna | psaní p50 / p95 / max | halda |
|---|---|---|---|---|---|
| bez omezení | 1× | 393 ms | ~316 ms * | 64 / 69 / 75 ms | 59 MB |
| bez omezení | 4× | 1 962 ms | 1 436 ms | 75 / 91 / 116 ms | 59 MB |
| bez omezení | 6× | 2 929 ms | 2 414 ms | 83 / 110 / 140 ms | 59 MB |
| 4G | 4× | 2 805 ms | 1 497 ms | 75 / 93 / 137 ms | 59 MB |
| 3G | 4× | 7 233 ms | 1 666 ms | 76 / 96 / 132 ms | 59 MB |
| 3G | 6× | 8 227 ms | 2 451 ms | 84 / 116 / 163 ms | 59 MB |

\* řádek 1× bez omezení měl chybu měření (dlouhé úlohy se četly dřív, než je prohlížeč doručil); hodnota z 4G/1×.
Psaní zahrnuje 60ms prodlevu (debounce). Načtení stránky: 0 ms dlouhých úloh (skript nic nedělá, dokud zákazník neklikne).

**Hlavní problém:** po kliknutí do vyhledávání se index zpracovává v hlavním vlákně – na středním mobilu
(CPU 4×) jedna úloha 1,4–1,7 s, na slabém (6×) 2,4 s. Během ní stránka nereaguje (psaní, posun, klik).

## Plán 3.4 (pořadí)
1. Web Worker: stažení + parse + stavba indexu + hledání mimo hlavní vlákno; záloha = hlavní vlákno (jako 3.3).
2. Relevance: podstatné jméno názvu (přídavná jména před ním), tvarová shoda fráze, záměr kategorie u obecného slova,
   značka ≠ název výrobku; účelové dotazy (koupelna/sprcha → sanitární silikon, čokoláda, voděodolná zásuvka…).
3. Kategorie v panelu (jen ověřené URL z menu e-shopu), historie hledání, filtr „skladem“, a11y.
4. B2B seznam materiálu (samostatný líně načítaný soubor).
5. Analytika (sanitace dotazu), kontrola kvality dat v build-index, odolnost.

## Stav
- [x] baseline 3.3.2
- [ ] worker – implementován, měří se
- [ ] relevance – implementována v search-v3.js (testy 70/70, srovnání 10 368 dotazů: 0 ztrát, 268 změn top1 prohlédnuto)
