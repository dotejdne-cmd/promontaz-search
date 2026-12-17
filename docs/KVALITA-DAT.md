# Kvalita produktových dat – nálezy k opravě v Shoptetu (17. 12. 2026)

**V Shoptetu ani v dodavatelských cenících se nic neměnilo.** Tento soupis je podklad pro majitele: co je
chybně, odkud to víme a co ověřit před opravou (dopad na import dodavatelských ceníků, objednávky u
dodavatele, feedy a hledání podle kódu).

Zdroje (vše jen čtení):
- živý vyhledávací index z 17. 12. 2026 12:37 (16 267 produktů) a jeho `quality.json`,
- Shoptet API (detail produktu, varianty),
- nákupní ceníky v účetnictví: HASPL `haspl_2026-11-25.csv` (4 461 řádků), Den Braven
  `denbraven_2026-11-27.csv` (1 400 řádků).

## 1. HASPL – 12 vrutů pro nadkrokevní izolaci se zkopírovanými údaji z jiného produktu

Všech 12 produktů H_27111–H_27122 má ve variantě v poli **ISBN** hodnotu `VKS 035035 ZHDTXZZ0 1000`. To je
kód výrobce produktu **VR_10005** „Vrut konstrukční 3,5x35 zápust.hl. TX15 ZZ“
([odkaz](https://www.promontaz.cz/konstrukcni-vruty/vrut-konstrukcni-3-5x35-zapust-hl--tx15-zz/), EAN
8591530100053, HASPL 10005), kde je správně. Ze stejného produktu je zkopírovaný i **meta popis**
(„Kupte Vrut konstrukční 3,5x35 zápust.hl. TX15 ZZ — skladem…“, ověřeno u H_27111 a H_27122) a nejspíš
i **hmotnost 1,410 kg** (stejná jako u balení 1000 ks vrutů 3,5x35; 50 ks vrutů 8×165–472 mm váží víc). Hmotnost
ovlivňuje výpočet dopravy.

Správný kód je jednoznačně doložen ceníkem HASPL: číslo dodavatele = číslo v kódu e-shopu (H_271xx → 271xx)
a **EAN v Shoptetu se shoduje s EAN v ceníku u všech 12 položek**.

| kód e-shopu | rozměr | EAN (Shoptet = ceník) | kód HASPL | kód výrobce podle ceníku (návrh do pole ISBN) | produkt |
|---|---|---|---|---|---|
| H_27111 | 8x165 | 5410439476881 ✓ | 27111 | `VNI 165080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x165-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27112 | 8x195 | 5410439476898 ✓ | 27112 | `VNI 195080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x195-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27113 | 8x225 | 5410439321112 ✓ | 27113 | `VNI 225080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x225-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27114 | 8x235 | 5410439321129 ✓ | 27114 | `VNI 235080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x235-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27115 | 8x255 | 5410439321310 ✓ | 27115 | `VNI 255080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x255-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27116 | 8x275 | 5410439321327 ✓ | 27116 | `VNI 275080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x275-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27117 | 8x300 | 5410439323116 ✓ | 27117 | `VNI 300080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x300-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27118 | 8x335 | 5410439323123 ✓ | 27118 | `VNI 335080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x335-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27119 | 8x365 | 5410439323130 ✓ | 27119 | `VNI 365080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x365-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27120 | 8x395 | 5410439323147 ✓ | 27120 | `VNI 395080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x395-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27121 | 8x435 | 5410439323178 ✓ | 27121 | `VNI 435080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x435-valc-hl--tx40-zb-cr3-zavit-dvojity/) |
| H_27122 | 8x472 | 5410439476904 ✓ | 27122 | `VNI 472080 VHHTXZB2 0050` | [odkaz](https://www.promontaz.cz/vruty-pro-nadkrokevni-izolaci/vrut-pro-nadkrokevni-izolaci-8x472-valc-hl--tx40-zb-cr3-zavit-dvojity/) |

Před opravou ověřit:
- **Párování importu HASPL.** Páruje se podle kódu, EAN, nebo podle pole ISBN? Kdyby podle ISBN, pak dnes
  všech 12 produktů ukazuje na VR_10005 a import jim mohl přepsat cenu či sklad cenou vrutu 3,5x35. Po
  opravě se musí párovat na své řádky 271xx.
- **Jednotka.** Ceník HASPL uvádí nákupní cenu **za 100 ks**, e-shop prodává **balení 50 ks** (jednotka
  „bal“, popis „Balení 50 ks“, konec kódu výrobce `0050`). Přepočet ceny za kus a za balení se nesmí zaměnit.
- Meta popis a hmotnost: doplnit podle skutečného výrobku (hmotnost z technického listu HASPL, nebo zvážit).

Vyhledávání si s chybou poradí už dnes: hledání podle `VKS035035…` nabídne výběr (13 produktů) a seznam
materiálu ukáže „Vyberte produkt“. Po opravě v Shoptetu se při dalším sestavení indexu (každou noc)
duplicita sama ztratí.

## 2. Den Braven – EAN

| problém | produkt | co říká ceník Den Braven | návrh |
|---|---|---|---|
| EAN 8595100118929 u dvou produktů | B8972FOL PE fólie stavební polorukáv 1–2 m, 100 m ([odkaz](https://www.promontaz.cz/kryci-a-maskovaci-materialy/pe-folie-stavebni-polorukav-1-2-m--delka-100-m-100-m-transparentni/)) | B8972FOL má EAN **8595100129918** („Polorukáv LDPE 2x100m 100µ, transparent“); 8595100118929 patří B896FOL | u B8972FOL opravit EAN na 8595100129918 (kontrolní číslice platná) |
|  | B896FOL Kontaktní membrána 135 g/m², 1,5 × 50 m ([odkaz](https://www.promontaz.cz/hydroizolace-a-prisady/kontaktni-membrana-135-g-m2--1-5-m--50-m--75-m2-premium-50-m-seda/)) | B896FOL = 8595100118929 ✓ | beze změny |
| EAN 8595100106827 u dvou produktů | B0001BDE Podložná PE páska pro zasklívání 9 × 2 mm, 20 m ([odkaz](https://www.promontaz.cz/lepici-a-tesnici-pasky/podlozna-pe-paska-pro-zasklivani-9-mm--2-mm--delka-20-m-20-m-bila/)) a B0001RL Samolepicí těsnicí páska do oken a dveří 9 × 2 mm, 20 m ([odkaz](https://www.promontaz.cz/lepici-a-tesnici-pasky/samolepici-tesnici-paska-do-oken-a-dveri-9-mm--2-mm--delka-20-m-20-m-bila/)) | ani jeden kód ani EAN v ceníku nejsou | **blokováno** – ověřit na etiketě / v katalogu Den Braven (může jít o tentýž výrobek pod dvěma názvy) |
| neplatný EAN (12 číslic) 859510010996 | 40324SL Zimní pěna do −12 °C Silver Line 750 ml ([odkaz](https://www.promontaz.cz/trubickove-peny/zimni-pena-do-12-c-silver-line-750-ml-trubickova-doza-zelena/)) | kód v ceníku není | **blokováno** – chybí jedna číslice, platné doplnění jsou 4 možnosti (8595100109965, 8595100109996, 8595100170996, 8595100310996), nelze hádat; ověřit na etiketě |
| EAN „-“ | Z00050 Mozaiková omítka SILDEKOR 20 kg ([odkaz](https://www.promontaz.cz/omitkoviny-a-barvy/mozaikova-omitka-sildekor-20-kg-kbelik/)) | Z00050 „Mozaiková omítka 20kg DEBBEX“, **bez EAN** (EAN mají až jednotlivé odstíny OSM…) | pole EAN vyprázdnit místo „-“ |

Před opravou EAN ověřit, zda podle EAN nepáruje import Den Braven, Heureka/Google feed nebo sklad.

## 3. „Bez jednotky“ – nejde o chybu dat

9 lepidel Den Braven (57103QS2, 57100Q, 57104Q, 57103Q, 571044RL, 57103GS1, 57103QS1, 57103DISTYK, 57113Q)
má dvě varianty: pytel (jednotka „ks“, např. 619 Kč) a paletu (`…_PAL`, jednotka „paleta“, např. 22 199 Kč).
Index u produktů s variantami jednotku záměrně nezapisuje a cenu ukazuje jako „od …“, takže se cena za
pytel a za paletu nezamění. Kontrola kvality je proto od 3.4.2 počítá zvlášť (`variantyBezJednotky`)
a mezi chyby („bezJednotky“) nepatří.

Doporučení: název produktu v Shoptetu obsahuje „— 1 paleta (42 ks, 840 kg)“, ale výchozí varianta je pytel.
V našeptávači pak vedle názvu s paletou stojí „od 619 Kč“. Přesnější by byl název bez údaje o paletě (paleta
je varianta).

## 4. Bez obrázku (18)

| kód | produkt |
|---|---|
| CH_23999 | [HASPL Montážní lepidlo GORILLA High Tack 290 ml](https://www.promontaz.cz/montazni-lepidla/montazni-lepidlo-gorilla-high-tack-290ml/) |
| EL_ROZ_81595606 | [BIMED zátka BDP-22-22/BPT-26/BPM-23 PG 21/M25 černá](https://www.promontaz.cz/prislusenstvi-rozvodnic-a-skrini/bimed-zatka-bdp-22-22-bpt-26-bpm-23-pg-21-m25-cerna/) |
| EL_ROZ_81193220 | [BIMED zátka BDP-29-22/BPT-27/BPM-24 PG 29/M32 černá](https://www.promontaz.cz/prislusenstvi-rozvodnic-a-skrini/bimed-zatka-bdp-29-22-bpt-27-bpm-24-pg-29-m32-cerna/) |
| EL_ULO_34988914 | [Trubka ohebná KOPOS MONOFLEX 1425 K50 25 mm 50 m](https://www.promontaz.cz/kabelove-prislusenstvi/trubka-ohebna-kopos-monoflex-1425-k50-25mm-320n-svetle-seda-50m/) |
| EL_ABB_83496736 | [ABB free@home 2CKA006710A0034 spínací aktor](https://www.promontaz.cz/spinaci-moduly/abb-free-home-2cka006710a0034-spinaci-aktor-1nasobny-230-v-ac--bluetooth-a-free-home-wireless--vestavny--62811-u-wl-500/) |
| EL_ABB_83492564 | [ABB free@home 2CKA006710A0041 žaluziový aktor](https://www.promontaz.cz/spinaci-moduly/abb-free-home-2cka006710a0041-zaluziovy-aktor-1nasobny-230-v-ac--bluetooth-a-free-home-wireless--vestavny--62831-u-wl-500/) |
| EL_STA_83464408 | [Stäubli konektor MC4 (−) samec PV-KST4/6X-UR](https://www.promontaz.cz/solarni-kabely-a-konektory/staubli-konektor-mc4---samec-pro-kabel-4-6-mm--39-a--1-kv--pv-kst4-6x-ur/) |
| EL_STA_83464407 | [Stäubli konektor MC4 (+) samice PV-KBT4/6X-UR](https://www.promontaz.cz/solarni-kabely-a-konektory/staubli-konektor-mc4---samice-pro-kabel-4-6-mm--39-a--1-kv--pv-kbt4-6x-ur/) |
| EL_EBE_83499407 | [Elektro Bečov sada solárních konektorů TSC4/MH MC4, J515000](https://www.promontaz.cz/solarni-kabely-a-konektory/elektro-becov-sada-solarnich-konektoru-tsc4-mh-mc4--samice-samec-j515000/) |
| EL_EBE_83194128 | [Elektro Bečov solární zásuvka MPV10MN, J515041](https://www.promontaz.cz/solarni-kabely-a-konektory/elektro-becov-solarni-zasuvka-mpv10mn-pro-fve--j515041/) |
| EL_EBE_83194129 | [Elektro Bečov solární zástrčka MPV10FN, J515040](https://www.promontaz.cz/solarni-kabely-a-konektory/elektro-becov-solarni-zastrcka-mpv10fn-pro-fve--j515040/) |
| EL_MOR_83737828 | [Solární konektor QUICK samice MAP2006Q40](https://www.promontaz.cz/solarni-kabely-a-konektory/solarni-konektor-quick-4-6-mm-samice--ip68--1500-v-dc--map2006q40/) |
| EL_MOR_83737829 | [Solární konektor QUICK samec MAP1006Q40](https://www.promontaz.cz/solarni-kabely-a-konektory/solarni-konektor-quick-4-6-mm-samec--ip68--1500-v-dc--map1006q40/) |
| EL_VIC_83477720 | [Victron pojistka MEGA 125 A / 80 V](https://www.promontaz.cz/dc-jisteni-fve/victron-pojistka-mega-125-a-80-v--cip138125020/) |
| EL_VIC_83492346 | [Victron pojistka MEGA 200 A / 80 V](https://www.promontaz.cz/dc-jisteni-fve/victron-pojistka-mega-200-a-80-v--cip138200020/) |
| EL_VIC_83497129 | [Victron pojistka MEGA 225 A / 80 V](https://www.promontaz.cz/dc-jisteni-fve/victron-pojistka-mega-225-a-80-v--cip138225020/) |
| EL_SFR_83191914 | [Sofar měřič DTSU666 (Chint)](https://www.promontaz.cz/optimizery-monitoring-fve/sofar-meric-dtsu666--chint--pro-neprime-mereni--3fazovy/) |
| EL_GDW_82792400 | [GoodWe LAN modul USB 750022](https://www.promontaz.cz/optimizery-monitoring-fve/goodwe-lan-modul-usb-750022/) |

U 8 z nich (Stäubli, Elektro Bečov, solární konektory QUICK, GoodWe) chybí v indexu i výrobce (značka).

## Stav

| nález | stav |
|---|---|
| HASPL H_27111–H_27122: kód výrobce, meta popis, hmotnost | správné kódy doloženy ceníkem; oprava čeká na ověření párování importu HASPL a jednotky 100 ks × 50 ks |
| B8972FOL EAN | správný EAN doložen ceníkem; oprava čeká na ověření dopadu na feedy/import |
| B0001BDE / B0001RL EAN, 40324SL EAN | **blokováno** – chybí autoritativní zdroj (etiketa / katalog Den Braven) |
| Z00050 EAN „-“ | doporučeno vyprázdnit |
| 9 palet „bez jednotky“ | není chyba; kontrola kvality opravena (3.4.2) |
| 18 bez obrázku | doplnit obrázky (a u 8 výrobce) |
