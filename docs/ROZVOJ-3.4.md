# Vyhledávání 3.4 – co je nové, jak to měřit a jak se vrátit

Rozlišuje se **změřeno** (konkrétní příkaz, data v `docs/perf/`), **simulace** (emulace CPU/sítě v Chromiu,
syntetický katalog), **odhad** (výpočet z měření) a **předpoklad** (bez dat).

## 1. Přehled změn proti 3.3.2

| oblast | změna | kde |
|---|---|---|
| výkon | index se stahuje, zpracovává a prohledává ve **Web Workeru** – hlavní vlákno stránky zůstává volné; když worker nejde (CSP, starý prohlížeč), běží vše jako dřív | `search-v3.js` → `workerEngine` |
| relevance | výrobek před příslušenstvím (hlava názvu, přídavná jména), tvarová shoda fráze, záměr kategorie u obecného slova, značka ≠ název výrobku | `createEngine` |
| účelové dotazy | silikon do koupelny/sprchy → sanitární silikon, pěna na okna → montážní pěna, kabel do země → CYKY (s poznámkou o technickém listu), vruty do pergoly → konstrukční vruty, voděodolná zásuvka → IP44+, elektroinstalační čokoláda → lámací svorkovnice, montáž sádrokartonu, izolace střechy → hydroizolace; zákazník vidí „Zobrazujeme …“ | `CONFIG.purpose`, `CONFIG.synonyms` |
| kategorie | k výsledkům nejvýš 3 odkazy na kategorie (jističe → Jističe, šrouby → Šrouby, zásuvka → Vypínače a zásuvky); **jen adresy ověřené v menu e-shopu** při sestavení indexu; značka (ABB, WAGO) ani kořen (Elektromateriál) se nenabízí; u nulového výsledku jen pro širší dotaz s popiskem „Kategorie pro „lepidlo““ | `catSummary`, `build-quality.mjs` |
| stránka výsledků | kategorie, filtr **Jen skladem** a **Výrobce** (počítá se ze všech nalezených v jádru, ne jen ze zobrazených) | `resultsPage` |
| historie | nedávná hledání a naposledy prohlížené produkty (z našeptávače) – viz kap. 4 | `hist*` |
| seznam materiálu (B2B) | vložený seznam → dohledané produkty – viz kap. 5 | `search-v3-material.js` |
| přístupnost | combobox ARIA (`role=combobox`, `aria-expanded`, `aria-activedescendant`), hlášení počtu výsledků pro čtečky, Tab zavře panel, Delete odebere položku historie, dialog seznamu s `aria-modal` a fokusem uvnitř | |
| bezpečnost | jen `http(s)` odkazy (index, historie), vše escapované, dotaz omezen na 100 znaků (jádro 200), vložený text 30 000 znaků / 150 řádků, poškozená nebo zablokovaná paměť prohlížeče nic nerozbije, dvojí vložení skriptu = jeden panel, výpadek indexu = původní vyhledávání Shoptetu | |
| analytika | bez e-mailů a telefonů (nahrazeno `[email]`, `[tel]`), max 100 znaků, nové události – kap. 6 | `cleanTerm`, `track` |
| kvalita dat | `quality.json` + souhrn ve `status.json` – kap. 7 | `build-quality.mjs` |
| testy | jednotkové (`test/ux.test.mjs`, `test/material.test.mjs`, `test/quality.test.mjs`), prohlížečové `tools/e2e.mjs` (Chromium, Firefox, WebKit; desktop i mobilní emulace) v GitHub Actions | |

Nic z toho nemění ceny, sklad, kódy ani jiná data v Shoptetu; košík, pokladna, přihlášení, doprava a platby
se nevolají ani neupravují.

## 2. Výkon – změřeno

Příkaz: `node tools/perf-ui.mjs --index <živý index> --x 1,4,6 --net none,4g,3g --runs 3 --json …`
(Chromium headless, lokální server s gzip jako GitHub Pages, emulace CPU a sítě přes CDP, medián ze 3 běhů).
Data: `docs/perf/baseline-3.3.2.json` (3.3.2) a `docs/perf/dev-3.4.json` (3.4). Stejný živý index (16 267 produktů).

| síť | CPU | připraveno 3.3.2 → 3.4 | nejdelší úloha hlavního vlákna 3.3.2 → 3.4 | psaní p50 / p95 3.3.2 → 3.4 | halda hlavního vlákna |
|---|---|---|---|---|---|
| bez omezení | 1× | 393 → 460 ms | ~316 → **0** ms | 64 / 69 → 65 / 76 ms | 59 → 1,4 MB |
| bez omezení | 4× | 1 962 → 483 ms | 1 436 → **0** ms | 75 / 91 → 77 / 95 ms | 59 → 1,4 MB |
| bez omezení | 6× | 2 929 → 475 ms | 2 414 → **0** ms | 83 / 110 → 83 / 99 ms | 59 → 1,4 MB |
| 4G | 1× | 1 378 → 1 434 ms | 316 → **0** ms | 64 / 69 → 65 / 75 ms | 59 → 1,4 MB |
| 4G | 4× | 2 805 → 1 506 ms | 1 497 → **0** ms | 75 / 93 → 78 / 95 ms | 59 → 1,4 MB |
| 4G | 6× | 3 996 → 1 534 ms | 2 476 → **0** ms | 85 / 121 → 87 / 113 ms | 59 → 1,4 MB |
| 3G | 1× | 5 668 → 5 760 ms | 329 → **0** ms | 64 / 68 → 64 / 76 ms | 59 → 1,6 MB |
| 3G | 4× | 7 233 → 5 782 ms | 1 666 → **0** ms | 76 / 96 → 79 / 95 ms | 59 → 1,5 MB |
| 3G | 6× | 8 227 → 5 768 ms | 2 451 → **0** ms | 84 / 116 → 85 / 104 ms | 59 → 1,5 MB |

Velikost: search-v3.js 72,1 → 108,7 kB (gzip 24,5 → 35,4 kB); index 4,9 MB (gzip 1,0 MB) beze změny formátu (+16 kB odkazy na kategorie).

**Výklad:**
- Nejdůležitější změna: **dlouhé úlohy hlavního vlákna po kliknutí do vyhledávání 1,4–2,5 s → 0 ms** (změřeno).
  Stránka během načítání indexu reaguje (psaní, posun, klikání).
- „Připraveno“ u workeru na zpomaleném CPU je **podhodnocené**: emulace CPU v Chromiu (CDP) zpomaluje jen hlavní
  vlákno, ne worker. **Odhad** pro skutečný slabý telefon: zpracování ve workeru trvá zhruba jako dřív v hlavním
  vlákně (1,5–3 s), jen už neblokuje stránku. Dotazy napsané během načítání se vyhodnotí hned po připravení.
- Halda hlavního vlákna 59 MB → 1,4 MB (změřeno); jádro ve workeru drží odhadem ~60 MB (stejná data jako dřív).
- Psaní (stisk → vykreslený panel, včetně 60ms prodlevy): p50 a p95 prakticky beze změny; maximum občas vyšší
  (předání výsledku z workeru + vykreslení kategorií), pod 300 ms i při 6× zpomalení.
- Načtení stránky: 0 ms dlouhých úloh (skript nic nedělá, dokud zákazník neklikne do vyhledávání). Skript
  `search-v3.js` 72 → 109 kB (gzip 24 → 35 kB); modul seznamu materiálu 26 kB (gzip 9 kB) se stahuje jen po otevření.

## 3. Škálování – simulace a odhad

`node --expose-gc tools/scale.mjs --n <počet>` (každá velikost v samostatném procesu; katalog uměle zvětšený
kopiemi skutečných produktů; Node na tomto stroji ≈ rychlý desktop, slabý mobil ≈ 4–6× pomalejší):

| produktů | sestavení jádra | paměť jádra | dotaz průměr / p95 / max |
|---|---|---|---|
| 16 000 | 0,55 s | 66 MB | 1,5 / 6 / 21 ms |
| 25 000 | 0,6 s | 97 MB | 1,8 / 8 / 31 ms |
| 50 000 | 1,3 s | 176 MB | 3,0 / 14 / 49 ms |
| 100 000 | 2,8 s | 324 MB | 5,7 / 30 / 133 ms |

Velikost indexu (odhad lineárně ze živého indexu, 16 267 produktů = 4,8 MB, gzip 1,0 MB):
25 tis. ≈ 7,3 MB (gzip ~1,5 MB), 50 tis. ≈ 15 MB (gzip ~3 MB), 100 tis. ≈ 29 MB (gzip ~6 MB).

**Závěr:** do ~25–30 tis. produktů současná architektura stačí. Kolem 50 tis. je na slabém mobilu příprava
odhadem 5–8 s a paměť workeru ~180 MB – je potřeba index rozdělit (např. názvy + kódy zvlášť, obrázky a ceny
dotahovat jen pro zobrazené výsledky). 100 tis. produktů v prohlížeči celé **nedoporučuji** (paměť ~320 MB).

### Přenosy a limity GitHub Pages (odhad)

Index se stahuje jen po kliknutí do vyhledávání (nebo na stránce /vyhledavani/), z cache prohlížeče 10 min,
po každém sestavení (2× denně) znovu. **Předpoklad:** vyhledávání použije 40 % návštěvníků, každý stáhne index
v průměru 1,3× denně.

| návštěvníků/den | stažení indexu/den | přenos/měsíc (1,0 MB gzip) | doporučený limit Pages 100 GB/měsíc |
|---|---|---|---|
| 1 000 | ~520 | ~16 GB | v pořádku |
| 5 000 | ~2 600 | ~80 GB | blízko limitu |
| 10 000 | ~5 200 | ~160 GB | **nad doporučeným limitem** |

Jiné limity: web Pages max 1 GB (vydání má ~10 MB), sestavení ~10/h (používají se 2/den + push), Actions u
veřejného repozitáře zdarma. Nic z toho nezatěžuje Shoptet API, databázi ani Cloudflare (D1/Workers) a nevyužívá
infrastrukturu Sales Bota Jardy. Nad ~5 000 návštěvníků denně doporučuji zmenšit index (sloupcový formát −15 %,
obrázky zvlášť −28 %) nebo přesunout statické soubory na CDN bez limitu přenosu – rozhodnutí majitele.

## 4. Historie hledání a prohlížení

- Ukládá se **jen v prohlížeči zákazníka** (`localStorage`, klíč `psearch3.hist`), nikam se neodesílá.
- **Jen se souhlasem s cookies „personalizace“** (Shoptet `shoptet.consent.isAccepted('personalisation')`).
  Bez souhlasu se nic neuloží; po odvolání souhlasu se uložená historie při dalším použití smaže.
  Když souhlas nejde ověřit (stránka bez Shoptet API), neukládá se nic.
- Obsah: dotaz + čas; název a adresa produktu + čas. **Žádné ceny, sklad ani osobní údaje** (dotaz s e-mailem
  nebo telefonem se neuloží). Nejvýš 6 + 6 položek, starší 60 dnů se zahodí (`CONFIG.historyMax`, `historyDays`).
- Zobrazí se po kliknutí do prázdného pole; křížek odebere položku, „Vymazat historii“ vše; klávesnicí šipky + Delete.
- Oblíbené produkty bez registrace se nedělaly: Shoptet má vlastní seznam přání pro přihlášené a druhý,
  nezávislý seznam by zákazníky mátl.

## 5. Seznam materiálu (B2B)

Otevření: vložení víceřádkového textu do vyhledávání (nabídne „Vyhledat jako seznam materiálu“), odkaz
`#seznam-materialu` kdekoli na webu (např. v menu nebo na stránce /nacenit-material/), prvek s atributem
`data-psearch-material`, nebo položka v panelu po kliknutí do prázdného pole.

- Řádek = položka. Množství a jednotka před i za názvem (`50 ks vrut 6x120`, `CYKY-J 3x2,5 100 m`, `jistič B16 10x`),
  Excel (tabulátory), CSV (středníky), kód nebo EAN s množstvím (`8591530100053 2 bal`). Rozměry (6x120, 3x2,5,
  M8x40, 2,5 mm²) se nikdy neberou jako množství. Nejvýš 150 řádků.
- Stav každého řádku: **Shoda kódu** (jistá), **Nalezeno** (jediný výsledek), **Vyberte produkt** / **Ověřte výběr**
  (víc možností – výběr z 6 nejlepších, nebo upřesnění dotazu), **Nenalezeno** (úprava dotazu). Stejný kód u více
  produktů (známá chyba dat Hašpl) → výběr.
- Jednotky: cena v indexu je **veřejná cena s DPH za prodejní jednotku** e-shopu. Přepočet jen tam, kde to údaje
  produktu dovolí: kusy → balení podle obsahu balení (zaokrouhleno nahoru, s upozorněním), balení → kusy u kusového
  zboží s uvedeným balením, metry v bubnu. Jinak „Jednotka nesouhlasí“ a cena se nepočítá. Cena za kus a za balení
  se nikdy nezaměňuje. Varianta „od“, „Na dotaz“ a neznámá jednotka se do součtu nezapočítají.
- Minimální odběr a násobky index neobsahuje → nezobrazují se, ověří je nacenění (uvedeno v dialogu).
- **Kopírovat seznam** (schránka) a **Poslat k nacenění**: text se vloží do konceptu formuláře /nacenit-material/
  (`sessionStorage pmq_draft_v1` – stejný mechanismus, jaký formulář používá sám; jméno a e-mail zůstanou),
  odesílá až zákazník. Ceny se do poptávky nevkládají.
- **3.4.2 – nacenění na téže stránce.** Na /nacenit-material/ (odkaz „Vyhledat celý seznam materiálu“ v úvodu i
  nad formulářem) se dřív po „Poslat k nacenění“ jen změnil `#poptavka`, dialog zůstal otevřený a „Text poptávky“
  prázdný (reprodukováno na živém webu 3.4.1, desktop i Pixel 7). Teď: dialog se zavře, seznam se vloží do
  `#pmq-message` (+ událost `input`, takže ho formulář sám uloží do konceptu), ručně psaný text zůstane a seznam
  se připojí pod něj; opakované předání nahradí jen dříve vložený blok, ne text zákazníka. Vyplněná pole (jméno,
  e-mail, téma, přílohy) se nemění, fokus jde do prvního prázdného z jméno / e-mail / PSČ. Zpráva se drží pod
  limitem formuláře 5000 znaků (dlouhý seznam se zkrátí s poznámkou). **Nic se neodesílá** – odesílá zákazník.
  Z jiné stránky beze změny: koncept + přechod na /nacenit-material/#poptavka. Původní tlačítka „Poptat
  materiál“, témata a přílohy zůstávají. Vypnutí odkazů: `CONFIG.quoteLink = false`.
- **Košík (od 3.5.0 a 3.6.0):** nativní `shoptet.cartShared.addToCart` se ověřila na živém webu (údaje productId/priceId/minimum/násobek se čtou z formuláře na stránce produktu). Množství + ikona u výsledku v panelu (3.5.x) a „Přidat do košíku“ v seznamu materiálu pro jisté řádky (3.6.0); nejisté, bez ceny a s variantou se nepřidávají. Viz README.
- Obsah seznamu nejde do analytiky (jen počty řádků a stavů).

## 6. Analytika (GA4 / dataLayer)

Události se posílají `gtag('event', …)`, jinak do `dataLayer`. Žádná událost za stisk klávesy: hledání se
zaznamená po 1,5 s bez psaní, jednou za dotaz. Hodnoty: max 100 znaků, e-mail → `[email]`, telefon → `[tel]`.

| událost | parametry | k čemu |
|---|---|---|
| `naseptavac_hledani` | search_term, pocet_vysledku, oprava, ucel | co lidé hledají, opravy překlepů, účelové dotazy |
| `naseptavac_nic` | search_term, chybi | dotazy bez výsledku → slovník (`tools/ga4-navrhy.mjs`) |
| `naseptavac_klik` | search_term, pozice, produkt | kvalita pořadí (pozice kliknutí) |
| `naseptavac_vse`, `naseptavac_zbytek` | search_term, pocet_vysledku / zbytek, chybi | rozbalení, širší hledání |
| `naseptavac_kategorie` (nové) | search_term, kategorie, stranka | využití odkazů na kategorie |
| `naseptavac_historie` (nové) | akce: dotaz / produkt / smazat_vse; od 3.4.3 oblibeny + search_term (štítek „Často hledané“) | využití historie a často hledaných |
| `naseptavac_stranka`, `naseptavac_stranka_klik` | search_term, pocet_vysledku, chybi, oprava, ucel / produkt | stránka /vyhledavani/ |
| `naseptavac_filtr` (nové) | search_term, filtr (skladem/vyrobce), hodnota | využití filtrů |
| `seznam_materialu` (nové) | akce (otevreni, hledani, kopirovat, naceneni), radku, jiste, overit, nenalezeno | B2B: kolik seznamů, úspěšnost dohledání, kolik jde do nacenění |

**Ověření 17. 12. 2026 (3.4.2).** Živý web má tag `gtag.js` (bez GTM): `gtag('config', 'G-3KY8CWHMHY',
{groups: 'GA4'})` + Google Ads `AW-18229672463`; Shoptet své události posílá se `send_to: 'GA4'`. G-3KY8CWHMHY je
jediný web stream property **541220075** („promontaz – Promontaz.cz“, ověřeno přes Admin API); property 541282741
vrací 403 a živý tag do ní neposílá. **Do 3.4.1 v GA4 nebyla žádná událost `naseptavac_*` ani `seznam_materialu`**
(10.–16. 12.: 0; události Shoptetu a Jardy ano): naše `gtag('event', …)` bez `send_to` šly jen do výchozí skupiny,
tj. do Google Ads. Od 3.4.2 jde událost se `send_to` podle Shoptetu (`shoptet.config.googleAnalytics.route.ga4`,
jinak měřicí ID z `gtag('config', 'G-…')`; ruční přepis `CONFIG.gaSendTo`). Test `tools/e2e.mjs` „události jdou
do GA4“ (na 3.4.1 selže).

**Zaregistrováno v 541220075** (žádné dřív neexistovaly; názvy událostí se neregistrují; `search_term` pokrývá
vestavěná dimenze *Hledaný výraz* / Search term):
- vlastní dimenze (událost): `chybi`, `oprava`, `ucel`, `kategorie`, `filtr`, `hodnota`, `akce`, `produkt`
  (zobrazované názvy „Vyhledavani …“, bez diakritiky – Admin API ji v názvu nepřijímá);
- vlastní metriky (standardní): `pozice`, `pocet_vysledku`, `radku`, `jiste`, `overit`, `nenalezeno`.
Neregistrováno (malý užitek): `stranka`, `zbytek`. Data se v přehledech objeví až pro události po registraci.

Jak použít: GA4 → Prozkoumat → volný formát, dimenze *Název události* × parametr (vlastní dimenze je třeba
jednou zaregistrovat v Administrace → Vlastní definice). Týdně: `naseptavac_nic` (nejčastější → synonymum nebo
chybějící sortiment), podíl `naseptavac_klik` na pozici 1–3, `seznam_materialu` hledani → naceneni (konverze B2B)
a `nenalezeno / radku` (kvalita dohledání seznamů).

## 7. Kontrola kvality dat (při každém sestavení indexu)

Jen diagnostika – nic se v Shoptetu ani v datech nemění a zveřejnění se kvůli tomu neblokuje (vážné chyby dál
hlídá `checkIndex`: počet, úbytek, ceny, kontrolní dotazy → jinak se ponechá poslední dobrý index).
`quality.json` (podrobnosti a příklady) a `status.json → kvalita` (souhrn): produkty bez názvu / adresy / ceny /
kategorie / obrázku / jednotky, duplicitní adresy, duplicitní kódy a EAN, neplatné EAN (kontrolní číslice GTIN),
kód „-“, vypadlé kategorie, změna počtu produktů a velikosti indexu (> 20 % = upozornění).
Stav 17. 12. 2026 (změřeno na živém indexu): 1 kód sdílený 13 produkty HASPL (VKS035035ZHDTXZZ01000),
2 duplicitní EAN (Den Braven), neplatné EAN, 18 produktů bez obrázku, 1 kód „-“. Podrobný soupis s adresami,
správnými kódy z dodavatelských ceníků a tím, co je blokované: **`docs/KVALITA-DAT.md`**. „9 bez jednotky“ byly
produkty s variantami pytel × paleta (jednotku index u variant záměrně nezapisuje) – od 3.4.2 se počítají zvlášť
(`variantyBezJednotky`).

## 8. Vydání a rollback

- Stabilní verze: `versions/search-v3-3.4.3.js` + `versions/search-v3-material-3.4.3.js` (zveřejněné minifikované),
  `package.json → psearch.stable = 3.4.3` (obchodní řazení, viz `docs/RAZENI.md`). Zkušební: `?psearch3=next`.
  Rollback na 3.4.2: `psearch.stable = 3.4.2` (index s popularitou 3.4.2 nevadí – pozici 12 a `popular` ignoruje).
- 3.4.1 (oprava po ověření 3.4.0 na živém webu): cookie lišta Shoptetu (`.siteCookies--bottom`, z-index 100000001)
  na mobilu zakrývala spodek panelu a tlačítka dialogu seznamu → panel 100000010, dialog 100000020 (jen když
  jsou otevřené); fokus v dialogu po vyhledání; zastaralá odpověď po zavření panelu (Escape/Tab) ho znovu
  neotevře; Escape mazající pole typu search neotevře historii. Testy `tools/e2e.mjs` „cookie lišta Shoptetu…“,
  „klávesnice…“, „#seznam-materialu, Escape, fokus“ (na 3.4.0 selžou).
- **Rollback** (do ~1–10 min): `psearch.stable` = `3.4.0` (jen oprava 3.4.1) nebo `3.3.2` (celé 3.4) a push do
  `main`, nebo Actions → „Vyhledávací index“
  → Run workflow → „rychle“. Index 3.4 je zpětně kompatibilní (3.3.2 nová pole `catUrl`, `grpUrl` ignoruje;
  pozice 0–9 položek pro Jardu beze změny).
- Vypnutí jednotlivých částí bez rollbacku (v `CONFIG` nové verze): `worker: false`, `history: false`,
  `material: false`, `resultsPage: 'off'`.

### 3.4.2 – nacenění na téže stránce, GA4, minifikace

- Oprava předvyplnění na /nacenit-material/ (viz kap. 5) a směrování událostí do GA4 (kap. 6).
- **Minifikace** (`release.mjs`): od verze `psearch.minifyFrom` (3.4.2) se zveřejněné skripty minifikují
  nástrojem **terser 5.51.4** (přesná verze v `package.json`, `package-lock.json` s kontrolním součtem; instalace
  `npm ci --ignore-scripts`). Nastavení `ecma: 5, safari10`, 2 průchody komprese, zkrácení názvů, bez komentářů;
  hlavička `/*! ProMontaz vyhledávání <verze> | minifikováno: terser 5.51.4 | čitelný zdroj: … */` a mapa zdroje
  `*.js.map` (s čitelnými zdroji, načte ji jen otevřený DevTools). Čitelné zdroje zůstávají v repu
  (`search-v3.js`, `search-v3-material.js`, `versions/*`). Starší verze (3.1.0–3.4.1) se zveřejňují beze změny,
  bajt po bajtu jako dřív. Sestavení je reprodukovatelné (test: dvě sestavení = stejné bajty).
- Testy nad **zveřejněnými** soubory: jednotkové testy proti `search-v3-next.js` / `search-v3.js` z výstupu
  `release.mjs`, `test/minify.test.mjs` (stejné výsledky čitelné × minifikované verze pro celou regresní sadu
  a funkce seznamu materiálu), e2e `tools/e2e.mjs --dist DIR --entry search-v3-next.js` (Chromium, Firefox,
  WebKit; worker i záloha bez workeru, mobil, cookie lišta, historie, #hash, seznam, nacenění).
- Velikosti (bajty, gzip = přenos z GitHub Pages; brotli Pages neposílá):

| soubor | 3.4.1 (čitelný) | 3.4.2 minifikovaný | gzip 3.4.1 → 3.4.2 |
|---|---|---|---|
| `search-v3.js` / `search-v3-next.js` | 111 298 / 110 119 | 58 489 | 36 512 → ≈ 20 500 (−44 %) |
| `search-v3-material-*.js` | 26 600 | 20 293 | 9 508 → ≈ 8 220 (−14 %; 3.4.2 má víc kódu, proti čitelné 3.4.2 −26 %) |

  (3.4.1 = změřeno na webu 17. 12. před nasazením; 3.4.2 = místní sestavení, po nasazení přeměřeno – viz report.)
- **Rollback minifikace bez změny verze:** `psearch.minify: false` v `package.json` → všechno se zveřejní čitelně
  (terser pak není potřeba). Rollback verze: `psearch.stable` = `3.4.1` a push do `main`, nebo Actions →
  „Vyhledávací index“ → Run workflow → „rychle“.
- **Položka v horním menu (Shoptet admin, ruční krok):** v administraci Shoptetu u horního menu (tam, kde je
  položka „Poptat materiál“) přidat odkaz „Seznam materiálu“ s adresou `https://www.promontaz.cz/nacenit-material/#seznam-materialu`, vedle stávající
  „Poptat materiál“ (ta zůstává). Skript odkaz s `#seznam-materialu` zachytí a otevře dialog; bez skriptu vede na
  stránku nacenění. Skriptem se do menu nic nevkládá.
