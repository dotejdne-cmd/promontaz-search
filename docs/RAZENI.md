# Obchodní řazení našeptávače (3.4.3)

Cíl: u obecného dotazu („vruty“, „šrouby“, „hmoždinky“) ukázat **rozmanitý výběr běžně žádaného zboží**, ne osm
téměř stejných položek jednoho druhu; u konkrétního dotazu („vrut 5x50“, „cyky 3x2,5“, EAN, kód) zůstává
**přesnost na prvním místě**. Funguje obecně napříč sortimentem, bez ručních výjimek pro jednotlivá slova.

## Pořadí rozhodování

1. **Shoda s dotazem** (skóre vyhledávače 3.4.2, beze změny): kód/EAN, rozměry, druh, značka, typ, dostupnost.
   Popularita ji nikdy nepřebije: výrobek s horší shodou nepředběhne lepší shodu, jiný rozměr se nepřidá.
2. **Stejné skóre → populárnější dřív** (u všech dotazů). Jen přeskládá výsledky se stejnou shodou;
   posloupnost skóre zůstává stejná (test `test/pop.test.mjs`).
3. **Obecný dotaz → rozmanitost.** Jen když je dotaz jedno známé slovo druhu zboží (bez čísla, kódu a značky,
   stejný „záměr dotazu“ jako u nabídky kategorií od 3.4). Mezi výsledky, které se od nejlepšího liší ve shodě
   nejvýš o 0,45 bodu (bez délky názvu a popularity), se postupně vybírá: shoda + 0,0075 × popularita,
   minus 0,6 za každý už vybraný výrobek téže „rodiny“ (výrobce + název před rozměrem, bez barvy) a 0,35 jednou,
   když už je vybraná stejná kategorie. Pro prvních 60 míst; zbytek beze změny. Výsledky mimo toto pásmo
   (příslušenství, sady, jiný druh) zůstávají za ním jako dřív.

Principy: Algolia – vlastní řazení (popularita, prodeje) jen jako rozhodnutí remízy po textové shodě a se sníženou
přesností, aby remízy vznikaly (proto stupnice 0–99 místo přesných čísel); Baymard – našeptávač má zákazníka
navést k druhům zboží a správným pojmům (proto rozmanitost a odkazy na kategorie u obecných dotazů).

4. **Drobnosti (3.6.1).** Jen u obecného dotazu: levný kus (cena pod `TRIFLE_PRICE` = 10 Kč za 1 ks, jednotka ks, ne
   varianta) s popularitou pod `TRIFLE_POP` = 50 dostane −`TRIFLE_PENALTY` = 0,5 ke skóre (štítky, zátky, dutinky,
   samolepky). Jen mírné posunutí mezi podobně relevantními; konkrétní dotaz, kód, EAN, rozměr, kabely na metry a zboží
   se silnou poptávkou (WAGO svorky, úhelníky) se netýká. Zasahuje ~700 produktů. Ověření: regresní sada 88 dotazů beze
   změn, u „zátka“, „samolepka“, „dutinka“ jsou napřed dražší běžné kusy. Pozor: popularita se dělí mezi produkty, které
   dotaz najde, takže levné drobnosti mají občas 30–48 bez skutečného prodeje (proto práh 50). Další úpravy řazení až
   podle reálných dat zákazníků.

## Zdroje popularity (build-pop.mjs → položka indexu, pozice 12, hodnota 0–99)

| Zdroj | Soubor | Co obsahuje | Stav 12/2026 |
|---|---|---|---|
| Poptávka na trhu – Google Ads Keyword Planner (CZ, čeština) | `data/poptavka.tsv` | průměrná měsíční hledanost dotazů na druhy zboží a běžné rozměry (cyky 3x2,5, osb 18mm, wago 221…) | 409 dotazů, 264 se shodou v katalogu |
| Vlastní prodejnost – objednávky e-shopu | `data/prodejnost.tsv` | jen hrubý stupeň 1–3 na kód produktu (1 = 1 objednávka, 2 = 2–3, 3 = 4 a víc; objednávky s více než 20 položkami váha 0,25; bez storna a dobropisů) | 734 kódů, 18. 6.–16. 12. 2026 |

Výpočet: hledanost dotazu se rozdělí mezi produkty, které na ten dotaz **vyhledávač sám** ukáže mezi hlavními
výsledky (do 2 bodů od nejlepšího); dotaz s opraveným překlepem, chybějícím slovem nebo jedinou náhodnou shodou
z mnoha se nepoužije. Prodejnost se přičte jako ekvivalent hledanosti (stupeň 1 → 16, 2 → 64, 3 → 256
hledání/měsíc). Popularita = `min(99, round(8 × log2(1 + hledanost + ekvivalent prodejnosti)))`.
Oba signály se sčítají a žádný není jediný: produkt, který se u nás zatím neprodal, ale trh ho hledá, není
znevýhodněn; prodávaný bez veřejné poptávky také ne. Bez podkladů má produkt 0 (žádné domýšlení).

Repozitář je veřejný: v datech nejsou počty kusů ani objednávek, ceny, zákazníci ani žádné osobní údaje,
z hodnoty 0–99 nejde zpětně zjistit, kolik se čeho prodalo.

### Nepoužité zdroje (12/2026)
- **Search Console**: přes Porter Metrics nedostupná – tarif Porteru dovoluje 3 připojené účty a dotaz by limit
  překročil (vyžaduje změnu tarifu nebo odpojení jiného účtu; to nebylo v rámci zadání).
- **Google Ads – hledané výrazy** (search terms): za posledních 30 dní 0 řádků.
- **GA4 – hledání na webu**: příliš řídké (nejvýš 2 uživatelé na dotaz), zatím bez statistické výpovědi.
- **Veřejné signály konkurence** (DEK, Hornbach…): stránky nebyly z prostředí sestavení dostupné; jejich
  produkty navíc nejdou bez ručního párování přiřadit k našim kódům. Obecnou poptávku trhu pokrývá Keyword Planner.

## Často hledané v prázdném poli

Po kliknutí do prázdného pole se pod historií (nebo bez ní) ukáže jedna řada štítků „Často hledané:“ ve stylu
odkazů na kategorie: 6 dotazů bez historie, 4 s historií (`CONFIG.popular`, `CONFIG.popularWithHistory`;
0 = vypnuto). Seznam (`popular` v indexu) vybírá build jen z dotazů poptávky, které vyhledávač na náš sortiment
opravdu najde, podle hledanosti + prodejnosti nalezených produktů; každý z jiné skupiny kategorií, bez opakování
slova (osb desky × osb deska), jen 1–2 slova psaná stejně jako v katalogu (vyřadí „vypinac“ bez diakritiky).
Dnes: osb desky, vruty, zásuvka, wago svorky, prodlužovací kabel, palubky (dál chemická kotva, cyky 3x2,5).
Klik vyplní dotaz a hledá; měří se jako `naseptavac_historie` s `akce: oblibeny` a `search_term`.

## Obnova podkladů (doporučeno čtvrtletně)

1. **Poptávka**: Google Ads → Plánovač klíčových slov → Nápady na klíčová slova, Česko, čeština, posledních
   12 měsíců; výchozí slova = druhy zboží z hlavních kategorií a běžné rozměry. Do `data/poptavka.tsv` zapsat
   `hledání/měsíc<TAB>dotaz`; vyřadit dotazy se jménem konkurence a na zboží mimo sortiment, rozměry zapsat jako
   na webu („3x2,5“). Po sestavení zkontrolovat v logu `Popularita: … dotazů poptávky se shodou` a nesedící dotazy
   (míří na jiné zboží) přidat k vyřazeným v hlavičce souboru.
2. **Prodejnost**: objednávky za posledních 6–12 měsíců (bez storna a dobropisů) → na kód produktu jen stupeň
   1–3 podle počtu objednávek (viz výše) → `data/prodejnost.tsv`. Nikdy nezapisovat počty, ceny ani zákazníky.
3. **GA4 / Search Console později**: build čte všechny soubory `data/poptavka*.tsv` ve stejném formátu. Až bude
   hledání na webu dost (desítky uživatelů na dotaz), stačí přidat např. `data/poptavka-ga4.tsv` (událost
   `naseptavac_hledani`, `search_term`, počet uživatelů za měsíc) nebo `data/poptavka-gsc.tsv` (dotazy ze Search
   Console, zobrazení za měsíc) – beze změny kódu. Kliky na štítky „Často hledané“ (`akce: oblibeny`) ukážou,
   jestli seznam pomáhá.

Sestavení indexu (build-index.mjs, krok 4c) popularitu počítá samo (~1 s); když selže nebo soubory chybí,
index se zveřejní bez ní a řadí se jen podle shody. `POP_DIR=''` popularitu vypne (testy s vlastním katalogem).

## Ověření (12/2026, živý index 16 267 produktů)

- 30 obecných dotazů, prvních 8 výsledků: průměrně kategorií 1,8 → 3,6, různých druhů (rodin) 2,6 → 5,8;
  průměrný rozdíl skóre proti nejlepšímu 0,05 → 0,08 (rozmanitost jen mezi podobně relevantními).
- Regresní sada 397 dotazů (`tools/porovnani.mjs`): 0 zhoršení na snímku katalogu i na živém indexu s popularitou.
- Rychlost: dotaz ~0,7–0,8 ms, obecný dotaz ~2–2,5 ms, sestavení jádra ~350 ms (v rámci šumu jako 3.4.2);
  index +22 kB (gzip +6 kB, +0,6 %).
- Známé limity: „vruty“ – zemní vruty jsou v katalogu v kategorii Patky sloupků (skupina Tesařské kování),
  proto nejsou mezi prvními 8 (najde je „zemní vruty“); „nerezové vruty“ nic nenajde, „vruty nerez“ ano
  (přídavné jméno materiálu se v názvech nepíše – samostatný úkol pro slovník, mimo rozsah 3.4.3).
