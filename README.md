# ProMontaz vyhledávání

Vlastní našeptávač a fulltext pro promontaz.cz. Provoz zdarma na GitHub Pages.

- `build-index.mjs` – každou noc stáhne Heureka feed, doplní produkty, které ve feedu chybí (ze sitemap a stránek produktů), a postaví `index.json`; při jakékoli chybě zveřejní poslední funkční index (viz „Indexace“)
- `build-feed.mjs` – čtení feedu (parametry, objednací kód), stahování s opakováním a kontrola hotového indexu
- `keywords.json` – doplňková slova z exportu produktů (vedlejší kategorie aj.). **Od 12/2026 nepovinné**: parametry a objednací kódy se berou automaticky z feedu. Jen veřejné údaje – žádné nákupní ceny, marže ani sklad.
- `search.js` – našeptávač, vkládá se do Shoptetu jedním řádkem
- `demo.html` – testovací stránka mimo e-shop
- `.github/workflows/build.yml` – noční automatické sestavení a zveřejnění

## Vložení do Shoptetu
```html
<script src="https://dotejdne-cmd.github.io/promontaz-search/search.js" defer></script>
```

## Chování
- Psaní: 8 nejlepších výsledků.
- Enter / tlačítko Hledat / „Zobrazit všechny výsledky“: až 60 výsledků přímo v panelu.
- Druhý Enter nebo „Hledat v celém e-shopu“: klasické vyhledávání Shoptetu.

## Přepnutí režimu
V `search.js` je `mode: 'all'` (pro všechny). Pro testování jen u sebe změň na `mode: 'test'` a otevři https://www.promontaz.cz/?psearch=test (vypnutí: ?psearch=off).

## Vypnutí
V Shoptetu smaž řádek se skriptem. Vrátí se původní vyhledávání.

## Aktualizace klíčových slov
Není nutná. Nové produkty, značky, kategorie, EAN, objednací kódy a veřejné technické parametry (řada, typ, barva, proud, napětí, počet pólů, krytí, závit, DIN…) se každou noc načtou z Heureka feedu. `keywords.json` (export xlsx → jen veřejné sloupce) jen doplňuje vedlejší kategorie; kdo ho nenahraje, o nic podstatného nepřijde.

## Indexace (od 12/2026)
Zdroje: **Heureka feed** (`/heureka/export/products.xml`: název, URL, obrázek, cena, výrobce, EAN, kód, objednací kód, kategorie, sklad, varianty, `PARAM`) + **sitemap a stránky produktů** pro to, co ve feedu chybí (OSB, hranoly…). Google feed (`/google/export/products.xml`) se nepoužívá: v 12/2026 ho nešlo ověřit (blokace IP), a Heureka feed už má vše potřebné včetně parametrů a objednacího kódu.

Chyby v 11–12/2026 (Actions): feed vracel **HTTP 403 „Access temporarily blocked“** – ochrana Shoptetu dočasně blokuje IP adresu, ze které přišlo mnoho požadavků (sdílené adresy GitHub Actions). Nejde o špatnou adresu feedu ani o chybějící přihlášení. Proto:
- stahování feedu: 3 pokusy s rostoucí pauzou; stránka blokace se pozná a neopakuje se zbytečně; `FEED_URL` (secret) jen přepíše adresu
- **když feed nejde, je neúplný (chybí `</SHOP>`) nebo hotový index neprojde kontrolou, zveřejní se beze změny poslední funkční index** z webu a `status.json` = `{"stav":"zaloha","duvod":…}`; workflow skončí varováním, ne chybou
- kontrola indexu před zveřejněním: aspoň 1000 produktů, úbytek proti minulému nejvýš `MAX_DROP` (10 %), u ≥ 95 % cena, žádná položka bez názvu a URL, a „kanárkové“ dotazy (jistič, cyky 3x2,5, osb 18, vrut 5x80, silikon…) musí najít aspoň tolik co minule – stabilní i nová verze vyhledávání
- stránky produktů: nejvýš 3 současně s pauzou; při blokaci se zbytek přeskočí a produkty se převezmou z minulého indexu
- druhý noční běh (14:40 UTC) a druhý pokus o nasazení Pages (chyby „Multiple artifacts“ / „Fetching artifact metadata failed“ z 8.–9. 12.)
- `status.json` na webu: stav, počet produktů (z feedu / převzatých), čas sestavení. Poslední krok workflow selže, je-li index starší než 3 dny (`tools/check-status.mjs`) – GitHub pošle e-mail.

## Měření v GA4
Události `naseptavac_hledani` (search_term, pocet_vysledku; od 3.3 i `oprava` = opravený překlep `shlelly>shelly`), `naseptavac_klik` (search_term, pozice, produkt), `naseptavac_vse` (rozbalení všech výsledků) a `naseptavac_nic` (dotazy bez výsledku). Od 3.4 i `naseptavac_kategorie`, `naseptavac_historie`, `naseptavac_filtr`, `seznam_materialu` a parametr `ucel`; e-mail a telefon v dotazu se nahradí (`[email]`, `[tel]`). Přehled a návod: `docs/ROZVOJ-3.4.md`, kap. 6.

### Slovník z reálných dotazů
`node tools/ga4-navrhy.mjs export.csv > navrhy.md` – export z GA4 (Prozkoumat → volný formát: Název události × search_term, příp. chybi, oprava; Počet událostí). Vypíše dotazy, které pořád nic nenajdou, s nejbližšími slovy katalogu; dotazy, které dnes už něco najdou (ověřit); nejčastější opravy překlepů; časté dotazy bez kliknutí. **Nic nemění** – synonymum přidá člověk do `CONFIG.synonyms` v `search-v3.js` a do `test/dotazy.mjs` přidá dotaz s očekáváním. Pravidla: jen technicky rovnocenné výrazy (slang → odborný název); nikdy nepárovat odlišné výrobky (jistič ≠ proudový chránič, chránička ≠ chránič, bezkontaktní ≠ dvoupólová zkoušečka, Shelly 1 ≠ Shelly 1PM, akumulátor ≠ aku nářadí); čísla, kódy, normy a modely se nikdy neopravují ani nedoplňují. Výraz, jehož význam není jistý (např. „vadaska“), se nepřidává.

## Verze 3 (`search-v3.js`)
Změny proti v2 (v2 zůstává beze změny jako záloha):
- normalizace: `×`/`*`/`x`, desetinná čárka i tečka, mezery kolem `x`, jednotky (`mm`, `mm2`, `mm²`, `cm`, `ml`, `kg`, `ks`), diakritika
- spojená slova: `turbošroub` → `turbo šroub` (jen když obě části v katalogu existují)
- synonyma i pro tvary slov (`pozinkovaný/é/ých` → ZB, ZZ, zinek; `ytong` ↔ `pórobeton`) – nikdy nepárovat technicky odlišné výrobky
- překlepy bezpečněji: 1 znak od 5 písmen, 2 znaky od 10; useknutý konec se nebere (`chránička` ≠ `chránič`)
- čísla se nikdy nedoplňují (`m8` ≠ `m80`, `18` ≠ `180`, `2x1` ≠ `2x1,5`) a rozměry se nepřehazují (`4000x100` ≠ `100/100/4000`); stejná hodnota v jiném zápisu se najde (`3x1,50` = `3x1.5`, `3 x 2,5 mm²` = `3x2,5`)
- dílčí rozměr jen ve správném pořadí polí: `120x120` i `120x5000` najdou `KVH 120/120/5000`, `1250x18` najde `OSB 2500/1250/18`
- když některé slovo nebo číslo nic nenajde, výsledek je prázdný („Pro tento dotaz jsme nenašli odpovídající produkty.“) – nic se nedomýšlí; tlačítko „Zobrazit výsledky jen pro …“ nabídne širší hledání jako volbu zákazníka. Index nemá popisy produktů, proto hláška netvrdí, že zboží v sortimentu není.
- přesné kódy (EAN, kód, objednací kód, `221-413`, `221413`) mají vždy přednost
- stránka `/vyhledavani/`: nad výpis Shoptetu se vloží „Nalezené produkty“ z tohoto vyhledávání (`resultsPage: 'prepend'`; `'replace'` výpis Shoptetu skryje; `'off'` vypne)
- GA4 navíc: `naseptavac_stranka`, `naseptavac_stranka_klik`, `naseptavac_zbytek`; `naseptavac_nic` má parametr `chybi`

Testovací režim bez úpravy souboru: `<script src="https://dotejdne-cmd.github.io/promontaz-search/search-v3.js" data-mode="test" defer></script>`
a otevřít https://www.promontaz.cz/?psearch3=test (vypnutí `?psearch3=off`). Řádek v3 vložte **před** řádek v2: aktivní v3 pak v2 k poli nepustí (jeden našeptávač, jedna obsluha kláves, jedno měření); bez testovacího parametru se v3 nezapne a běží jen v2. Je-li řádek v3 až za v2, v3 se pro jistotu nezapne vůbec.

Testy: `npm test`; v GitHub Actions běží pro každý pull request a vedlejší větev (`test.yml`) a před každým zveřejněním z main (`build.yml`). Porovnání v2 × v3: `npm run compare` nebo `node tools/compare.mjs cesta/k/index.json "dotaz1|dotaz2"`.

### v3 – 11/2026: množství v dotazu, typ za pomlčkou, prodejní jednotka
- **množství v dotazu**: `250 ks vrut 5x60`, `vrut 5x60 200 ks`, `20× osb 18`, `cyky 3x2,5 50 m` najdou totéž co dotaz bez množství. Množství se odebere jen tehdy, když původní dotaz nic nenajde (`prodlužovačka 5 m` – délka výrobku – i `3m páska` zůstávají beze změny). Rozměry (`8x200`) a velikost balení (`25 kg`, `310 ml`) se za množství nepovažují. Množství se nikam neukládá. Pravidla převzata z Jardy (`src/qty.js`).
- **typ za pomlčkou**: `h07v-k 4` najde jen ohebný H07V-K (ne pevný H07V-U), `cyky-j` jen CYKY-J, `cyky-o` jen CYKY-O; bez typu (`h07v 4`, `cyky 3x2,5`) se najdou všechny typy. Platí jen tehdy, když spojený tvar (`h07vk`, `cykyj`) v katalogu existuje.
- **prodejní jednotka a obsah balení**: u ceny „189 Kč / bal (1000 ks)“, „37 Kč / m“, „179 Kč / ks (25 kg)“ – jen když údaj v indexu je.

Index – položka `[název, url, obrázek, cena, výrobce, kódy, kategorie, skladem, varianty, klíčová slova, jednotka, obsah balení]`. Pozice 0–9 se nemění (čte je Jarda 3.0.7 i 3.1.1); jednotka a balení jsou na konci a u položky bez obou údajů chybí.
- **obsah balení** = parametr „Obsah balení“ z Heureka feedu (`1000 ks`, `25 kg`; u variant s různým balením prázdné)
- **jednotka** = „/ bal“, „/ m“, „/ ks“ z výpisů kategorií e-shopu (ve feedu není). Každou noc nejvýš `UNIT_PAGES` (200) stránek po dvou s pauzou 300 ms, vždy celé kategorie od nejdéle nekontrolované (celý e-shop ≈ 930 stránek ≈ 5 nocí). Index si pamatuje den kontroly (`unitChecked`) a počet stránek výpisu (`unitPages`) každé kategorie. Změna na webu se přepíše při další kontrole, produkt chybějící v úplném výpisu jednotku ztratí, jednotka z kategorie nekontrolované déle než `UNIT_MAX_AGE` (14) dní se zahodí. U nadřazených kategorií s dlouhým výpisem se čtou rovnou stránky jejich produktů. U produktů s variantami se jednotka nezapisuje. Co se nezjistí, zůstane prázdné.
- `unitChecked`, `unitPages` = nové klíče indexu (Jarda je nečte)

Regrese starý × nový v3: `npm run regress -- cesta/k/index.json main` (dotazy v `tools/regress-queries.txt`, `--md` = tabulka).

### v3.3 – 12/2026: překlepy, oborový slovník, relevance, rychlost
- **překlepy**: vážená Damerau-Levenshteinova vzdálenost – přehozená sousední písmena (`shlelly`, `jisitc`), chybějící a zdvojená písmena (`multimter`, `shellly`), sousední klávesy QWERTZ/QWERTY (`kabrl`, `zasuvja`), i/y; spojená i rozdělená slova (`seh lly`, `multi metr`, `shelly 1 pm`, `shelly gen 3`), chybějící diakritika, mezery navíc. Přesná shoda vždy vyhrává; čísla, EAN, kódy, normy a modely se nikdy neopravují. Opravené slovo se ukáže nad výsledky („Hledáme i: „zkoušečka““).
- **oborový slovník** (`CONFIG.synonyms`, i víceslovný): fíčko/proudák/RCD → proudový chránič, RCBO, mulťák, klešťák, krimpovačky, odizolovačky, akučka, smart home ↔ chytrá domácnost, měřák spotřeby, husí krk, závitovka, wagovka, osbčko, penetrák, perlinka, terasovka, imbus ↔ inbus, inox ↔ nerez, libela ↔ vodováha, bit → hrot, vrták do betonu, pistole na silikon… Slangové slovo, které v katalogu není, hledá jen přes svá synonyma (`krimpovač` nenajde „kontakt krimpovací“).
- **relevance**: název 3 × výrobce a kódy 2 × kategorie a parametry 1; široké nadřazené kategorie („Jističe, chrániče a spínací technika“) jen jako záloha – `jistič` už nevrací stovky relé a stykačů. Shoda celé fráze na hranici slova (`shelly 1` ≠ `shelly 1PM`), číslo z dotazu v názvu, sklad jen při podobné relevanci. Pořadí slov nehraje roli.
- **parametry z feedu**: `jistič 16a`, `chránič 30ma 4p`, `zásuvka ip44`, `bezhalogenový`, objednací kód HASPL (`VKS080050ZHDTXZZ00200`).
- **rychlost**: dotaz 7–8× rychlejší, sestavení indexu o 15–40 % rychlejší (podrobně `tools/porovnani.mjs`, `tools/perf-browser.mjs`).

### Testy a srovnání
- `npm test` – všechny testy; `test/dotazy.mjs` = **regresní sada 330+ dotazů** (spojovací materiál, chemie, dřevo, elektro, měřicí technika, chytrá domácnost, nářadí, kódy a EAN, překlepy, slang, technické parametry, negativní dotazy) nad snímkem skutečného indexu 12/2026 (`test/data/index-2026-12-16.json.gz`, bez obrázků) + vzorkem připravovaného sortimentu (`test/data/novinky.json`: Shelly, Sonoff, měřicí technika, KNIPEX, Bosch… – smyšlené kódy `TST_*`, generuje `tools/mk-novinky.mjs`).
- `node tools/porovnani.mjs [--md]` – stabilní verze × kandidát: úspěšnost sady po skupinách, zhoršení/zlepšení, rychlost.
- `node tools/perf-browser.mjs [--x 1,4,6] [--scale 2]` – Chromium se zpomaleným CPU (4× ≈ střední mobil, 6× ≈ slabý), `--scale 2` = 32 000 produktů.


## Vydání a rollback (od 11/2026)
Shoptet vkládá `search-v3.js` **pro všechny** (bez `data-mode`). Proto se verze nepřepisují, ale přepínají:
- `versions/search-v3-<verze>.js` – neměnné verze; `3.1.0` = přesně to, co běželo do 11/2026
- `package.json → psearch.stable` – verze pro zákazníky. Zveřejní se jako `search-v3.js` = `channel.js` + tato verze (`release.mjs`)
- `search-v3.js` v repu = nejnovější verze, zveřejní se jako `search-v3-next.js`
- vyzkoušet novou verzi jen ve svém prohlížeči: https://www.promontaz.cz/?psearch3=next (pamatuje si to), zpět: `?psearch3=stable`. Panel nové verze má `data-version`.
- vydání: zkopírovat `search-v3.js` → `versions/search-v3-<nová>.js`, `psearch.stable` = nová, push do `main`
- **kandidát 3.3.0** (12/2026): po sloučení do `main` je na `?psearch3=next`; stabilní zůstává 3.2.0. Přepnutí až po ověření: `cp search-v3.js versions/search-v3-3.3.0.js`, `psearch.stable` = `3.3.0`. Nový index je kompatibilní i se 3.2.0 a Jardou (pozice 0–9 beze změny, jen bohatší klíčová slova).
- **rollback**: `psearch.stable` = předchozí verze, commit do `main`; nejrychleji Actions → „Vyhledávací index“ → Run workflow → zaškrtnout „rychle“ (index se převezme z webu, ~1 min). Prohlížeče a CDN drží soubor nejvýš 10 min (`max-age=600`).

## Doplněno před nasazením 3.3.0 (12/2026)

- **Slang:** „vadaska“ / „vadačka“ = dvoupólová zkoušečka napětí (dvoupólové jsou první, ostatní zkoušečky napětí následují; bezkontaktní se nemíchají do „vadaska bezkontaktni“). Překlepy (vadaksa, vadska) opraví engine.
- **Záloha indexu:** při výpadku feedu se zveřejní minulý index, ale (a) produkty, které už nejsou v mapě webu, se z něj vyřadí (je-li mapa dostupná), (b) produkt převzatý z minulého indexu po `CARRY_MAX_AGE` (7) dnech vypadne (evidence v `index.json → carry`), (c) po 3 dnech bez nového indexu běh selže a přijde e-mail.
- **„Na dotaz“:** cena 0 / chybějící cena se v indexu uloží jako `null` (ne 0 Kč) a našeptávač v 3.3.0 zobrazí „Na dotaz“.

## 3.3.1 (kandidát, 12/2026) – audit vyhledávání
Opravy ověřené nad živým indexem z 16. 12. 2026 (16 252 produktů) a regresní sadou (352 dotazů, z toho 13 nových):
- **označení výrobce s více pomlčkami nebo tečkami** (`EKC-3-36`, `DA-275-DF10`, `G-3L-1000/16`, `99.02.0.230.98`, `PE 7-F2`) se z názvu zkopírované nenašlo (0 výsledků). Příčiny: (1) dotaz se normalizoval dvakrát, takže `99.02.0.230.98` → `99.02.23.98`, zatímco název jen jednou; (2) spojení sousedních slov dotazu (`ekc`+`3` → `ekc3`) nemělo v indexu protějšek – index nyní u řetězců s pomlčkou ukládá i jejich části; (3) „typ za pomlčkou“ trhal `J-Y/ST/Y` a `H07V-K/U`.
- **přesnější typové označení**: `kabel 1-cxkh-r (j)` už nevrací i `1-CXKH-V` (dřív kvůli `-R` v `FE180/P60-R`), `OEZ svodič SJB-25E-3-MZS` už nevrací `SJBC…`.
- **mobil**: panel našeptávače respektuje vizuální viewport (`visualViewport`) – po otevření klávesnice (iOS, Chrome Android 108+) nekončí pod klávesnicí a tlačítko „Zobrazit všechny výsledky“ je vidět.
Stabilní zůstává 3.3.0. Vyzkoušení: `?psearch3=next`. Vydání: `cp search-v3.js versions/search-v3-3.3.1.js`, `psearch.stable` = `3.3.1`.

## 3.3.2 (12/2026) – pořadí, jednotky, značení žil
Ověřeno nad živým indexem z 16. 12. 2026 (po opravách sanitárních silikonů, FVE, chytré domácnosti, ELKOV) a regresní sadou (370 dotazů; snímek `test/data/index-2026-12-16.json.gz`).
- **výrobek před příslušenstvím**: slovo dotazu v prvních dvou slovech názvu (po značce) dostane bonus; jedno slovo +2,5, více slov +0,5 (druhé slovo vždy poloviční). `turbošrouby` → Turbo šroub (ne krycí čepičky), `kabely` → Kabel…, `vruty do dřeva` → Vrut do dřeva (ne sada), `jističe 16a` = `jistič 16a`. Shoda tvaru = stejné slovo, nebo stejný kmen a délka nejvýš o 1 jiná (`pistole` ≠ `pistolová`, `šrouby` ≠ `šroubové`). Sady („SADA …“, „SET …“) mají při dotazu bez slova sada/set malou penalizaci (−1,5).
- **dostupnost**: bonus za sklad 0,25 → 0,6 (jen při srovnatelné relevanci; přesná shoda EAN/kódu má +100 a vždy vede). `zásuvka ip44` už nezačíná nedostupnou chytrou zásuvkou.
- **jednotka oddělená mezerou**: `jistič 16 A` = `jistič 16a`, `230 V` – jen když takový tvar v katalogu je (`kabel 2 a 3 žíly` beze změny).
- **značení žil** (jen když původní dotaz nic nenajde): `4G1,5` ↔ `4Gx1,5`; `3Cx2,5`/`3Jx2,5`/`3Dx2,5` → `3x2,5` + písmeno (CYKY-J 3x2,5 (C)); `J-Y(ST)Y` → `J-Y/ST/Y`; slang `jysty` (nebylo opravováno na JYTY).
- opravená chyba 3.3.1: `slp-275 v/4` (jednotka „v“ před lomítkem) nic nenašlo.
- Rollback: `psearch.stable` = `3.3.1` (nebo `3.3.0`) a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.

## 3.4.0 (12/2026) – worker, relevance, kategorie, historie, seznam materiálu
Podrobně (měření, škálování, náklady, analytika, rollback): **`docs/ROZVOJ-3.4.md`**.
- **výkon**: index se zpracovává a prohledává ve Web Workeru – dlouhé úlohy hlavního vlákna po kliknutí do vyhledávání 1,4–2,5 s → 0 ms (změřeno, `tools/perf-ui.mjs`); záloha bez workeru jako dřív.
- **relevance**: výrobek před příslušenstvím (jističe → Jistič…, šrouby → Šroub…), účelové dotazy (silikon do koupelny, kabel do země, vruty do pergoly, voděodolná zásuvka, čokoláda…), `jistič 3f b16` → 3p.
- **kategorie** k výsledkům jen z adres ověřených v menu e-shopu (`MENU_URL`, výchozí titulní stránka; `index.json → catUrl, grpUrl`).
- **historie** hledání a prohlížených produktů jen v prohlížeči a jen se souhlasem „personalizace“; **filtry** Skladem / Výrobce na /vyhledavani/; **ARIA** combobox.
- **seznam materiálu** (`search-v3-material.js`, načte se až po otevření; `#seznam-materialu`, vložení víceřádkového textu): dohledání položek, výběr, jednotky, kopírování, předání do formuláře nacenění a (od 3.6.0) přidání jistých řádků najednou do košíku.
- **kvalita dat**: `quality.json` a `status.json → kvalita` (diagnostika, zveřejnění neblokuje).
- **testy**: `node --test test/*.test.mjs`; prohlížečové `node tools/e2e.mjs --browsers chromium,firefox,webkit` (v Actions); škálování `node --expose-gc tools/scale.mjs`.
- Rollback: `psearch.stable` = `3.3.2` a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.

## 3.4.1 (12/2026) – mobil: cookie lišta, fokus v dialogu
- otevřený panel našeptávače a dialog seznamu materiálu leží nad cookie lištou Shoptetu (z-index 100000001);
  na živém mobilu (Pixel 7) zakrývala spodní položky panelu (kategorie, „Zobrazit vše“) a tlačítka
  „Poslat k nacenění“ / „Kopírovat seznam“, dokud zákazník neodklikl souhlas. Po zavření je lišta opět nahoře.
- dialog seznamu: po vyhledání (zmizí tlačítko „Vyhledat položky“) zůstane fokus v dialogu, Escape i Tab fungují.
- panel: odpověď na dotaz odeslaný před zavřením (Escape, Tab, klik mimo) panel znovu neotevře; Escape, kterým
  prohlížeč vymaže pole typu search, neotevře nabídku historie (regrese 3.4.0).
- Rollback: `psearch.stable` = `3.4.0` (nebo `3.3.2`) a push do `main`.

## 3.4.2 (12/2026) – nacenění na téže stránce, GA4, minifikace
Podrobně: `docs/ROZVOJ-3.4.md` (kap. 5, 6, 8) a `docs/KVALITA-DAT.md` (soupis chyb dat k opravě v Shoptetu).
- **seznam materiálu na /nacenit-material/**: „Poslat k nacenění“ zavře dialog a vloží seznam do „Text poptávky“
  na téže stránce (dřív jen `#poptavka` a prázdná zpráva); ruční text a vyplněná pole zůstanou, nic se neodesílá.
  Na stránce nacenění je viditelný odkaz „Vyhledat celý seznam materiálu“ (`CONFIG.quoteLink`).
- **GA4**: události jdou se `send_to` do GA4 jako události Shoptetu (dřív jen do výchozí skupiny = Google Ads,
  v GA4 jich bylo 0); vlastní dimenze a metriky zaregistrované v property 541220075 (G-3KY8CWHMHY).
- **minifikace** zveřejněných skriptů (terser 5.51.4, přesná verze + `package-lock.json`, mapy zdroje): hlavní
  skript ~36,5 → ~20,5 kB gzip. Čitelné zdroje v repu, starší verze se zveřejňují beze změny.
  Vypnutí: `psearch.minify: false`. Před `release.mjs` / testy: `npm ci --ignore-scripts`.
- kontrola kvality: produkty s variantami pytel × paleta už nejsou „bez jednotky“ (`variantyBezJednotky`).
- Rollback: `psearch.stable` = `3.4.1` a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.

## 3.4.4 (stabilní, 12/2026) – vzhled hlavičky v2

Jen vzhled, žádná změna vyhledávání ani indexu. Panel `#psearch3` pod polem v hlavičce navazuje na pole (oranžový rámeček, dolní rohy 12 px, stín), pole má při otevřeném panelu dolní rohy rovné; na mobilu je panel stejně široký jako pole. Ostatní pole `input[name="string"]` mají panel jako dřív. Doprovodné změny: `ux.css` v18 (pole a tlačítko Hledat, přihlášení a košík, zaoblení patičky; mobilní pravidla v5 upravena na místě) a nové Záhlaví Shoptetu (`theme/shoptet-zahlavi-v2.html`, odkaz `ux.css?v=15`). Návod, měření a snímky: `theme/README.md`.

Stabilní zůstává 3.4.3. Vyzkoušení: `?psearch3=next`. Vydání: `psearch.stable` = `3.4.4` (soubory `versions/search-v3-3.4.4.js` a `search-v3-material-3.4.4.js` jsou hotové).
- Rollback panelu: `psearch.stable` = `3.4.3` a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.
- Rollback `ux.css`: revert změny `ux.css` v `main` (soubor se zveřejní beze změny názvu; prohlížeče drží nejvýš ~10 min). Záhlaví Shoptetu: vložit `theme/shoptet-zahlavi-puvodni.html`.

## 3.4.3 (12/2026) – obchodní řazení: rozmanitost obecných dotazů, popularita, často hledané
Podrobně: `docs/RAZENI.md` (zdroje, výpočet, obnova podkladů, příprava na GA4 a Search Console).
- **obecný dotaz** (jedno slovo druhu zboží: vruty, šrouby, hmoždinky, lepidla…): mezi podobně relevantními
  výsledky různé druhy a kategorie místo 8× téhož (vruty: dřív 8× sádrokartonové, nyní terasové, konstrukční,
  univerzální, sádrokartonové, tesařské…). Konkrétní dotaz (rozměr, typ, kód, EAN, značka) beze změny.
- **popularita 0–99** (pozice 12 položky indexu; 0–9 beze změny pro Jardu) z poptávky na trhu (Google Ads
  Keyword Planner, `data/poptavka.tsv`) a hrubé vlastní prodejnosti (stupeň 1–3, `data/prodejnost.tsv`);
  rozhoduje jen mezi stejně relevantními výsledky, nikdy proti přesné shodě.
- **prázdné pole**: řada štítků „Často hledané:“ (6, s historií 4; `CONFIG.popular`, `popularWithHistory`).
- Rollback: `psearch.stable` = `3.4.2` a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.
  Index s popularitou je zpětně kompatibilní (3.4.2 pozici 12 i `popular` ignoruje).

## 3.5.0 – košík v našeptávači (kandidát, 12/2026) a oprava ceny na mobilním detailu
**Stabilní = 3.5.0** (povýšeno po ověření na živém webu). Rollback: `psearch.stable` = `3.4.4` a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.
- **Množství + tlačítko do košíku u každého výsledku** (desktop: pole a ikona vpravo od ceny; mobil: pod názvem, tlačítko „Do košíku“). Přidává nativní `shoptet.cartShared.addToCart` (tichý režim): počítadlo v hlavičce, měření Shoptetu i ostatní skripty fungují jako u tlačítka na kartě. Panel zůstává otevřený, takže lze přidat víc položek po sobě; zelené „Přidáno do košíku“.
- `productId`/`priceId` a minimum, násobek a maximum množství se při najetí/kliknutí načtou z formuláře na stránce produktu (index je nemá). **Bez ovládání zůstávají** produkty „od“ (varianty), bez ceny, s výběrem/příplatkem (ukáže odkaz na produkt) a vše na stránkách košíku a pokladny. Neplatné množství (pod minimem, mimo násobek, desetinné u celých kusů) se opraví a čeká na potvrzení; neúspěch → odkaz na produkt.
- Událost GA4 `naseptavac_kosik` (search_term, pozice, produkt, mnozstvi). Vypnutí: `CONFIG.cart = false`.
- Ověřeno na živém webu (Chromium, desktop 1280 a Pixel 7, lokálně podepsaný skript): přidání 3 ks → počítadlo 0 → 3. V testu se do košíku přidala položka jen v anonymní relaci testovacího prohlížeče.
- `ux.css` v19: na detailu produktu do 479 px se „bez DPH“ překrývalo s polem množství (reprodukováno 320–411 px); množství má vlastní řádek. Rollback: revert `ux.css`.
- Neověřeno: skutečná dotyková klávesnice, produkty s násobky/desetinným množstvím (na živém webu nenalezeny), klávesnicové ovládání košíku (Tab z pole hledání panel zavírá – pole množství jde jen myší/dotykem).

## 3.5.1 (stabilní)
Mobilní našeptávač: u výsledku jen ikona košíku (jako Haspl) s polem množství vpravo pod cenou, hláška „Přidáno do košíku“ vlevo ve stejném řádku (řádek ~35 % nižší, fotka 44 px), po přidání se na dotykovém zařízení schová klávesnice (panel zůstává). Desktop beze změny. Rollback: `psearch.stable` = `3.5.0`.

## 3.6.0 (kandidát) – seznam materiálu → košík
**Stabilní = 3.6.0.** Rollback: `psearch.stable` = `3.5.1` a push do `main`.
- V dialogu seznamu materiálu je tlačítko **„Přidat do košíku (N)“**, které přidá najednou jen **jisté** řádky: produkt je shoda kódu / jediná shoda / zákazníkem vybraný, jednotka souhlasí (přepočet na prodejní jednotku jako v nacenění, např. 50 ks → 1 bal), produkt má cenu a není s variantou, množství vyhovuje minimu a násobku ze stránky produktu. Nic se nehádá: ostatní řádky se nepřidají a dialog vypíše proč („2. ověřte výběr produktu; 4. nenalezeno“).
- Řádek přidaný z okna dostane „V košíku ✓“ a podruhé se nepřidá (ochrana proti dvojímu kliknutí). „Poslat k nacenění“ zůstává (když je co přidat, je jako druhé, bílé tlačítko – návrat jednoho řádku v `summary()`).
- Měření: `seznam_materialu` s `akce: kosik`, `radku`, `pridano`, `nepridano`. Žádná nová stránka ani „rychlá objednávka“ navíc.
- Ověřeno na živém webu (desktop a Pixel 7): seznam o 4 řádcích → přidány 2 jisté (12 ks v košíku), nejistý a nenalezený vypsány.

## 3.6.1 – drobnosti až za běžné zboží
Rollback: `psearch.stable` = `3.6.0` a push do `main`.
U **obecného dotazu** (jedno slovo druhu zboží: „zátka“, „samolepka“, „dutinka“, „roz“) se levný kus bez silné poptávky (cena pod 10 Kč za 1 ks, jednotka ks, ne varianta, popularita pod 50) řadí o 0,5 bodu níž, takže mezi stejně relevantními jsou napřed běžnější produkty. Konkrétní dotazy (víc slov, rozměr, kód, EAN) beze změny; kabely (m) a zboží se silnou poptávkou (WAGO svorky, úhelníky) se netýká. Zasáhne ~700 z 16 265 produktů; regresní sada 88 dotazů: 0 změn v prvních 60 výsledcích (`tools/regress.mjs`, živý index). Ladění: `TRIFLE_PRICE`, `TRIFLE_PENALTY`, `TRIFLE_POP`.
Poznámka k datům: popularita se v `build-pop.mjs` dělí mezi produkty, které dotaz najde, proto mají i levné drobnosti (zátky BIMED, samolepky CUPRO) 30–48 bez skutečného prodeje; práh 50 to pokrývá.

### Ověření stabilní 3.6.1 na živém webu (18. 12. 2026)
Chromium, desktop 1280 px a Pixel 7, bez podstrčeného skriptu (panel `data-version` = 3.6.1), analytika zablokována:
- **Obecné dotazy:** zátka, samolepka, vruty, kabel, jistič 16a – výsledky smysluplné; u „zátka“ a „samolepka“ jsou napřed dražší běžné kusy, u „vruty“, „kabel“ a „jistič“ beze změny.
- **Přesné vyhledávání:** `cyky 3x2,5` (3 výsledky), kód `EL_KAB_17022` (1), EAN `8591530100053` (1), „izolační páska“ (izolepy EMOS dál v prvních výsledcích), nesmysl → prázdný výsledek.
- **Košík z panelu:** množství 2 → počítadlo v hlavičce 2, „Přidáno do košíku (2)“; **seznam materiálu:** jistý řádek přidán (počítadlo 5), nenalezený vypsán jako „nepřidáno“. Bez chyb JS na obou zařízeních.
- Neověřeno: skutečná dotyková klávesnice a produkty s násobky/desetinným množstvím (na webu nenalezeny). Test do košíku přidával jen v anonymní relaci testovacího prohlížeče.
- **Další změny řazení se zatím nedělají** – čeká se na reálná zákaznická data (GA4 `naseptavac_hledani`, `naseptavac_klik`, `naseptavac_kosik`).

## 3.6.2 (stabilní) – dotazy zákazníků, které nic nenašly
**Stabilní = 3.6.2.** Rollback: `psearch.stable` = `3.6.1` a push do `main`, nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“.
Podklad: všech 264 hledaných výrazů z GA4 za 24. 11. – 22. 12. 2026 proti snímku indexu z 16. 12. 2026.
- **skloňovaná slova, jejichž kmen má synonymum** („nerezové matice“, „nerezový šroub“, „imbusový šroub“) nenašla nic: brala se jako slang a hledalo se jen synonymum (inox, inbus). Slang je nyní jen slovo, jehož kmen v katalogu není (krimpovač, fíčko beze změny).
- **slovník**: venkovní / vodotěsná krabice → krytí IP54 a vyšší, venkovní / vodotěsný vypínač → IP44 a vyšší, dvoupólový = dvojpólový, jistič dvoupólový / třípólový → 2P / 3P, zásuvka a vidlice 380 → 400V, zásuvka 4 / 5 kolík → 4P / 5P, internetová / ethernet zásuvka → datová, RJ45, čočková hlava → DIN 7985, hliníkový nýt → AlSt, trojrámeček, vodič CYKY → kabel CYKY, rozvodná krabice → odbočná / propojovací / rozbočovací.
- Víceslovný klíč v `synonyms` může mít nejvýš **dvě** slova; delší dotazy patří do `purpose`.
- **prázdná stránka /vyhledavani/** (nic nenašlo toto vyhledávání ani Shoptet) nabídne odkaz na poptávku.
- Vědomě nepřidáno: „eurovrut“ (nejistý význam), stahovací pásky, stretch fólie a svítidla (v indexu nejsou).
- Regresní sada: 0 zhoršení proti 3.6.1, nová skupina „GA4 12/2026“ (27 dotazů).
