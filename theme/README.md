# ProMontaz.cz – hlavička v2 (`pm-header-v2.css`)

Čisté CSS, žádný skript, žádný nový síťový požadavek. Velikost **3623 bajtů** (minimalizováno, mobile first, `!important` jen tam, kde stávající pravidla `ux.css` / vlastní inline CSS samy používají `!important`).

**Stav nasazení: NENASAZENO.** Připojení k Shoptetu v této relaci umí jen produkty, kategorie, sklad a blog (ověřeno `connection_info`); pole pro HTML kódy v administraci není dostupné. Podle zadání („bez přístupu nic nenasazuj“) je připraven hotový kód a návod níže.

## Co se mění (každá sekce jde smazat samostatně: od `START` po `END`)
| Sekce | Obsah |
|---|---|
| PM-V2-1 | Pole hledání: radius 12 px, rámeček 1,5 px `#e4e4e4`, při `:focus-within` oranžový rámeček + stín `0 0 0 3px rgba(242,128,15,.15)`. Desktop: oranžové tlačítko `#f2800f`, tmavý text `#1a1d20`, bez rámečku, radius 8 px, odsazení 6 px, hover `#d96f08`, lupa vlevo pryč. Mobil: tlačítko je už dnes plně oranžové (v `ux.css`), jen tmavá lupa (kontrast), radius 12 px, 46×44 px beze změny. |
| PM-V2-2 | Přihlášení a Košík: bez rámečků a svislých oddělovačů (od 768 px), hover ikony oranžový, viditelný focus u Košíku. Odznak počtu: viz poznámka níže. Mobil: větší dotyková plocha ikon telefon a přihlášení (neviditelná, bez posunu). |
| PM-V2-3 | Panel našeptávače `#psearch3` (jen vzhled): navazuje na pole, oranžový rámeček, dolní rohy 12 px, stín. Mobil: stejná šířka jako pole. Polohu a výšku dál počítá skript vyhledávače. |
| PM-V2-4 | Detail produktu: H1 `clamp(22px, 17.6px + 1vw, 26px)` (kvůli `html{font-size:10px}` v šabloně jsou hodnoty v px, ne v rem). |
| PM-V2-5 | Cena bez DPH stejně výrazná (24 px tučně v detailu, 17 px tučně na kartě). HTML, pořadí ani obsah cen se nemění. |
| PM-V2-6 | Patička: radius 12 px u oranžového newsletterového bloku (od 768 px; na mobilu je blok přes celou šířku, tam zůstává rovný) a u bílé kontaktní karty (`.contact-box`). |

## Návod pro Honzu
1. Administrace Shoptetu → vlož celý blok z `pm-header-v2.css` (od `/* PM-HEADER-V2 START */` po `/* PM-HEADER-V2 END */`) tam, kde už dřív bylo vlastní CSS. Pozor: dřívější práce s fonty byla v poli **Zápatí**; limit pole zápatí jsem neověřil (limit záhlaví je dle zadání 8192 znaků, blok má 3623). V záhlaví se CSS načte před prvním vykreslením; ve zdroji zápatí jsem ověřil, že CLS ani počet požadavků se nezhorší (tabulka níže), ale záhlaví je čistší.
2. Uložit a zkontrolovat (viz seznam dole).
3. Návrat zpět: smaž blok mezi `PM-HEADER-V2 START` a `END`. Jednu úpravu vrátíš smazáním její sekce (`PM-V2-n START` … `PM-V2-n END`).

Kontrola na mobilu a desktopu: MENU → kategorie → podkategorie → zavřít; pole hledání → „vrut 6x100“ → našeptávač a oranžové tlačítko → odeslat; účet a košík (klepnutelnost, překrytí chatem Jarda); na desktopu detail produktu: cena a Vložit do košíku bez rolování.

## Naměřeno (lab, Chromium 4× CPU throttling u mobilu, medián z 5 běhů, 3 běhy u zápatí)
Hodnoty: LCP ms / CLS / TBT ms. Poslední sloupec: počet požadavků (základ / CSS v záhlaví / CSS v zápatí).

| Stránka | Bez CSS | CSS v `<head>` | CSS na konci `<body>` | Požadavky |
|---|---|---|---|---|
| mobile/home | 1644 / 0.1414 / 2244 | 1664 / 0.1425 / 1943 | 1656 / 0.1413 / 2059 | 88 / 88 / 88 |
| mobile/category | 1592 / 0.1374 / 1496 | 1576 / 0.1375 / 1332 | 1560 / 0.1374 / 1319 | 55 / 55 / 55 |
| mobile/detail | 2000 / 0.1909 / 2210 | 1988 / 0.191 / 2207 | 1872 / 0.1925 / 2082 | 56 / 56 / 56 |
| desktop/home | 1504 / 0.0101 / 299 | 1556 / 0.0101 / 285 | 1508 / 0.0107 / 271 | 88 / 88 / 88 |
| desktop/category | 1592 / 0.0424 / 250 | 1524 / 0.0424 / 237 | 1616 / 0.0428 / 236 | 58 / 58 / 58 |
| desktop/detail | 1620 / 0.014 / 360 | 1620 / 0.0125 / 333 | 1612 / 0.0129 / 315 | 56 / 56 / 56 |

Výsledek: žádné zhoršení mimo šum měření, počet požadavků beze změny. Mobilní CLS ~0,14 je **stávající** stav webu (nezměněný mým CSS), stojí za samostatné šetření. **Oficiální PageSpeed Insights se nepodařilo získat** (API bez klíče vrací 429, kvóta vyčerpána), uvedená čísla jsou vlastní laboratorní měření, ne PSI. INP: měřena nejdelší událost interakce při psaní do hledání (~80 ms mobil při 4× throttlingu, 24 ms desktop), beze změny.

Geometrie před/po (375, 390, 768, 1024, 1440 px): výška hlavičky shodná (56 / 170 px), horizontální scroll beze změny (na 1440 px stávající 1 px), Enter i tlačítko Hledat odešlou hledání, mobilní menu (včetně podkategorií) se otevírá a zavírá, pixelově shodné mimo pozadí. Na 1440×900 je tlačítko Vložit do košíku výš: spodní okraj 826 → 748 px, u názvu o 77 znacích 877 → 781 px. Snímky před/po: `theme/header-v2-snimky/`.

## Co jsem neověřil / omezení (otevřeně)
- **Nasazení do administrace neproběhlo** a po něm tedy neproběhla kontrola živého webu ani případný rollback.
- Odznak počtu v košíku: při prázdném košíku v DOM není. Podle JS Shoptetu (`updateCartButton`) se při neprázdném košíku přidá `<i data-testid="headerCartCount">N</i>`; sekce ho stylizuje. Ověřeno jen na lokální simulaci téhož markupu (košík na živém webu se nesmí plnit), ne s reálnou položkou.
- Dotykové plochy ikon telefon a přihlášení na mobilu: **36×45 px**, ne 44×44 (sousední ikony jsou blízko; širší plocha by vyžadovala jejich přerozmístění). Ostatní prvky (MENU 53×53, Košík 48×52, Hledat 46×44) 44 px splňují.
- Mobilní našeptávač: šířku a výšku panelu s ohledem na klávesnici řeší stávající skript přes `visualViewport`; skutečná klávesnice na telefonu otestována nebyla (headless Chromium ji nemá). Mobilní panel není „přes celou obrazovku“, ale stejně široký jako pole (okraj 12 px), aby navazoval.
- Testováno proti aktuální produkční verzi našeptávače (stable 3.4.3, načítaná živým webem); zkušební kanál `?psearch3=next` netestován.
- Testy běžely v sandboxu bez GA, Clarity, Seznam a Heureka skriptů a bez cookie souhlasu; Inter z lokálního fontu.
- Pod zaobleným oranžovým blokem v patičce zůstává stávající tenká vodorovná linka (1 px), neřešeno.
- Cena bez DPH: text „130 Kč bez DPH“ je jeden textový uzel, nelze stylovat „bez DPH“ menší než částku bez zásahu do HTML.
- Požadovaná větev `header-v2` nevznikla: práce je na přidělené větvi `claude/jolly-volta-inhfdm`. GitHub Pages publikuje jen z `main` (workflow `build.yml`), složka `theme/` se nezveřejňuje.
