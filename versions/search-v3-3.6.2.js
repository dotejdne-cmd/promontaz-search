/* ProMontaz – vlastní našeptávač nad produktovým feedem. Verze 3.
   Oproti v2: normalizace jednotek (mm, mm², ks…), spojená slova (turbošroub → turbo šroub),
   synonyma i pro tvary slov, bezpečnější překlepy (chránička ≠ chránič), žádné domýšlení
   (čísla se nedoplňují, rozměry se nepřehazují, neznámé slovo se nezahazuje – širší hledání
   je jen volba zákazníka), přednost přesných kódů (EAN, kód, 221-413) a vlastní výsledky
   i na stránce /vyhledavani/.
   3.3: překlepy Damerau-Levenshtein (přehozená písmena, mobilní klávesnice, zdvojená písmena, i/y),
   slova spojená i rozdělená mezerou (seh lly → shelly), oborový slovník (víceslovná synonyma, slang),
   opravuje se jen slovo, které v katalogu není (přesná shoda má přednost), čísla a kódy nikdy,
   nadřazené kategorie jen jako záloha (jistič ≠ celá kategorie „Jističe, chrániče a spínací technika“).
   Index se stáhne až po kliknutí do vyhledávání (na stránce výsledků hned), rychlost webu neovlivní.
   3.4: index se zpracovává a prohledává ve Web Workeru (hlavní vlákno volné), výrobek před příslušenstvím,
   účelové dotazy, odkazy na ověřené kategorie, historie (jen se souhlasem), filtry stránky výsledků,
   seznam materiálu pro firmy (search-v3-material.js, načte se až po otevření), ARIA. Viz docs/ROZVOJ-3.4.md.
   3.4.1: otevřený panel i dialog seznamu leží nad cookie lištou Shoptetu (z-index 100000001), na mobilu
   jinak zakrývala spodní položky a tlačítka; po zavření je lišta opět dostupná. Odpověď na dotaz odeslaný
   před zavřením panelu (Escape, Tab, klik mimo) ho už znovu neotevře.
   3.4.2: seznam materiálu otevřený přímo na stránce nacenění vloží seznam do formuláře na téže stránce (dřív se
   jen změnil #hash a zpráva zůstala prázdná); ručně psaný text a vyplněná pole zůstávají; na stránce nacenění
   viditelný odkaz „Vyhledat celý seznam materiálu“. Zveřejněné skripty jsou minifikované (release.mjs).
   Události analytiky jdou se send_to do GA4 jako události Shoptetu (dřív bez send_to jen do Google Ads).
   3.4.3: obchodní řazení – obecný dotaz (vruty, šrouby…) ukáže různé druhy a kategorie mezi podobně relevantními
   výsledky, popularita z indexu (poptávka na trhu + hrubá prodejnost, build-pop.mjs) rozhoduje jen mezi stejně
   relevantními; v prázdném poli „Často hledané“. Přesná shoda má vždy přednost. Viz docs/RAZENI.md.
   3.5.0: u každého výsledku v panelu množství a tlačítko do košíku (jako rychlá objednávka): produkt se přidá nativní funkcí
   Shoptetu (shoptet.cartShared.addToCart), údaje (productId, priceId, min/násobek množství) se čtou z formuláře na stránce produktu.
   Produkty s výběrem (varianty, příplatky), bez ceny nebo mimo web Shoptetu zůstávají odkazem na detail.
   3.5.1: mobil – jen ikona košíku vpravo pod cenou (řádek o ~35 % nižší), po přidání se schová klávesnice.
   3.6.0: seznam materiálu umí přidat jisté položky najednou do košíku (rychlá objednávka bez nové funkce).
   3.6.1: u obecného dotazu (jedno slovo druhu zboží) se drobnosti (levný kus bez silné poptávky: štítky, zátky, dutinky…) řadí až za běžné zboží; konkrétní dotaz beze změny.
   3.6.2: skloňovaná přídavná jména („nerezové matice“, „imbusový šroub“) dřív nenašla nic; slovník z reálných dotazů (venkovní
   krabice a vypínač, 380 V, dvoupólový, internetová zásuvka…); prázdná stránka hledání nabídne poptávku. */
(function () {
  'use strict';

  var script = typeof document !== 'undefined' ? document.currentScript : null;
  var VERSION = '3.6.2';

  // ===== NASTAVENÍ =====
  var CONFIG = {
    // 'test' = jen po otevření webu s ?psearch3=test, 'all' = pro všechny.
    // Lze přepsat atributem ve vkládacím řádku: <script src="…/search-v3.js" data-mode="test" defer>
    mode: 'all',
    testParam: 'psearch3',
    inputSelector: 'input[name="string"]', // vyhledávací pole Shoptetu
    hideSelector: '.search-whisperer, .sai-SearchWidget__dropdown, #psearch', // původní našeptávač Shoptetu, Saimon a panel v2
    searchUrl: '/vyhledavani/?string=',    // záloha, když pole není ve formuláři
    maxResults: 8,
    minChars: 2,
    accent: '#f28c1e',
    expandLimit: 60,                       // kolik výsledků ukázat po „Zobrazit všechny“
    // Stránka /vyhledavani/: 'prepend' = naše výsledky nad výpisem Shoptetu, 'replace' = výpis Shoptetu skrýt, 'off' = nic
    resultsPage: 'prepend',
    pageLimit: 24,
    maxQuery: 100,                         // delší text v poli se hledá jen do této délky
    // Historie hledání a naposledy prohlížené produkty z našeptávače – jen v tomto prohlížeči (localStorage),
    // nikam se neodesílá, bez cen a skladovosti. Ukládá se jen se souhlasem s cookies „personalizace“ (Shoptet);
    // bez souhlasu nebo po jeho odvolání se nic neukládá a uložené se smaže. false = vypnuto.
    history: true,
    historyMax: 6,                         // počet dotazů a produktů
    historyDays: 60,                       // starší záznamy se zahodí
    // Často hledané dotazy po kliknutí do prázdného pole (z indexu: poptávka na trhu + naše prodejnost, build-pop.mjs).
    // Počet nabídnutých dotazů; s vlastní historií méně (popularWithHistory). 0 = vypnuto.
    popular: 6,
    popularWithHistory: 4,
    // Seznam materiálu (B2B): vložení více položek najednou (search-v3-material.js, načte se až po otevření).
    // Otevře ho: vložení víceřádkového textu do pole, odkaz #seznam-materialu, prvek s atributem
    // data-psearch-material, položka v panelu po kliknutí do prázdného pole. false = vypnuto.
    material: true,
    cart: true,                           // množství + tlačítko do košíku u výsledků v panelu (3.5.0); false = jen odkazy
    quoteUrl: '/nacenit-material/',        // formulář nacenění (předvyplní se text, odesílá zákazník)
    quoteLink: true,                       // na stránce nacenění viditelný odkaz „Vyhledat celý seznam materiálu“
    gaSendTo: '',                          // cíl událostí GA4 (send_to); '' = jako Shoptet (route GA4), jinak měřicí ID z gtag config
    // malý náhled 100×100 místo originálu (Shoptet CDN); když neexistuje, použije se původní obrázek
    thumb: function (url) { return url.replace(/\/user\/shop\/(orig|big|detail)\//, '/user/shop/related/'); },
    // Synonyma (od 3.3 i víceslovná). Klíč → alternativy, směrové: slang/zkratka → odborný název.
    // Jen technicky rovnocenné výrazy – nikdy nepárovat odlišné výrobky:
    //   jistič ≠ proudový chránič, chránička ≠ chránič, bezkontaktní ≠ dvoupólová zkoušečka, Shelly 1 ≠ Shelly 1PM,
    //   akumulátor (baterie) ≠ aku nářadí, rozvodnice ⊂ rozvaděč (rozvaděč najde i rozvodnice, ne naopak).
    // Víceslovná alternativa = všechna slova musí být u produktu. „=slovo“ = jen tento tvar (bez kmene).
    // Slova se zapisují s diakritikou nebo bez – porovnává se bez ní. Návrhy z GA4: tools/ga4-navrhy.mjs.
    synonyms: {
      dibl: ['hmozdinka'], dible: ['hmozdinka'], hmozdina: ['hmozdinka'],
      sdk: ['sadrokarton'], sadrokarton: ['sdk'], sadrak: ['sadrokarton'],
      jysty: ['jy st'], vago: ['wago'], vagovka: ['wago'], 'jistic chranic': ['chranic kombi', 'jisticochranic'],
      'zapustna hlava': ['zapust hl', 'zapust hlava', 'zap hlava'], 'pulkulata hlava': ['pulk hl', 'pulk hlava'],
      'talirova hlava': ['talir hl', 'talir hlava'],
      zavitovka: ['zavitova tyc'], zavitovky: ['zavitova tyc'],
      bit: ['hrot'], bity: ['hrot'], 'vrtak betonu': ['vidiovy vrtak'], 'vrtak beton': ['vidiovy vrtak'],
      'pistole silikon': ['davkovaci pistole', 'pistole kartuse'], 'pistole tmel': ['davkovaci pistole', 'pistole kartuse'],
      'pistole kartuse': ['davkovaci pistole'], 'pistole pena': ['penovaci pistole'],
      kvh: ['hranol'], hranol: ['kvh'], hranoly: ['kvh'], hranolek: ['hranol'], tram: ['hranol'],
      prodluzovacka: ['prodluzovaci', 'prodluz'], prodluzovacky: ['prodluzovaci', 'prodluz'], prodluzka: ['prodluzovaci', 'prodluz'], prodluzovak: ['prodluzovaci', 'prodluz'],
      buben: ['bubnu', 'bubny'], bubny: ['buben', 'bubnu'],
      '1nasobny': ['jednonasobny'], '2nasobny': ['dvojnasobny'], '3nasobny': ['trojnasobny'],
      '4nasobny': ['ctyrnasobny'], '5nasobny': ['petinasobny'],
      '1nasobna': ['jednonasobna'], '2nasobna': ['dvojnasobna'], '3nasobna': ['trojnasobna'],
      dvojzasuvka: ['dvojnasobna'], trojzasuvka: ['trojnasobna'],
      // galvanicky pozinkováno: ZB = zinek bílý, ZZ = zinek žlutý (v exportu „zinek bily/zluty/zarovy“)
      pozinkovan: ['zinek', 'zb', 'zz'], pozink: ['zinek', 'zb', 'zz'], zinkovan: ['zinek'],
      // Ytong je obchodní název pórobetonu (plynobetonu)
      ytong: ['porobeton', 'plynobeton'], porobeton: ['ytong', 'plynobeton'], plynobeton: ['porobeton', 'ytong'],
      // ===== spojovací materiál =====
      vrutek: ['vrut'], sroubek: ['sroub'], matka: ['matice'], sajba: ['podlozka'], sajby: ['podlozka'], sajbu: ['podlozka'],
      turbovrut: ['turbo sroub'], hrebicek: ['hrebik'], inbus: ['imbus'], imbusak: ['imbus'],
      inox: ['nerez'], nerezak: ['nerez'],
      // 3.6.2: šroub s čočkovou hlavou = DIN 7985 (v názvech „půlk. hlavou“); hliníkový nýt = AlSt (tělo hliník, trn ocel)
      'cockova hlava': ['din 7985', 'cock hlava'], 'cockovou hlavou': ['din 7985', 'cock hlava'],
      'hlinikovy nyt': ['nyt alst'], 'nyt hlinikovy': ['nyt alst'],
      nerezov: ['nerez'], imbusov: ['imbus'], inbusov: ['imbus'],   // „nerezových“, „imbusovou“ (kmen nerezov, imbusov)
      // ===== elektro: jištění, přístroje =====
      'ficko': ['proudovy chranic'], 'ficka': ['proudovy chranic'], 'proudak': ['proudovy chranic'], rcd: ['proudovy chranic'],
      'fi chranic': ['proudovy chranic'], 'fi rele': ['proudovy chranic'],
      rcbo: ['jisticochranic', 'chranic kombi', 'chranic s nadproudovou ochranou'],
      jisticochranic: ['chranic kombi', 'chranic s nadproudovou ochranou'],
      mcb: ['jistic'], breaker: ['jistic'],
      bleskojistka: ['svodic prepeti'], spd: ['svodic prepeti'], 'prepetova ochrana': ['svodic prepeti'],
      rozvadec: ['rozvodnice'],
      relatko: ['rele'], relay: ['rele'], dimr: ['stmivac'], dimmer: ['stmivac'], stmivac: ['dimmer'],
      lustrak: ['seriovy prepinac', 'lustrovy prepinac'], 'lustrovy vypinac': ['seriovy prepinac'],
      schodistak: ['stridavy prepinac', 'schodistovy prepinac'], 'schodistovy vypinac': ['stridavy prepinac'],
      krizak: ['krizovy prepinac'],
      // 3.6.2: počet pólů slovem; „dvoupólový“ = „dvojpólový“ (spínače ABB)
      dvoupolovy: ['dvojpolovy'], 'jednopolovy jistic': ['jistic 1p'], 'jistic jednopolovy': ['jistic 1p'],
      'dvoupolovy jistic': ['jistic 2p'], 'dvojpolovy jistic': ['jistic 2p'], 'jistic dvoupolovy': ['jistic 2p'],
      'tripolovy jistic': ['jistic 3p'], 'trojpolovy jistic': ['jistic 3p'], 'jistic tripolovy': ['jistic 3p'],
      'trifazovy jistic': ['jistic 3p'], 'trojfazovy jistic': ['jistic 3p'], 'jistic trifazovy': ['jistic 3p'],
      dvojramecek: ['ramecek dvojnasobny'], trojramecek: ['ramecek trojnasobny'], ctyrramecek: ['ramecek ctyrnasobny'],
      // 380 V = starší označení dnešní sítě 400 V; v katalogu jen 400V
      'zasuvka 380': ['zasuvka 400v'], 'zasuvka 380v': ['zasuvka 400v'],
      'vidlice 380': ['vidlice 400v'], 'vidlice 380v': ['vidlice 400v'],
      // síťová zásuvka = v názvech „datová“ / „komunikační“ / „RJ45“
      'internetova zasuvka': ['datova zasuvka', 'zasuvka rj45'], 'zasuvka internet': ['datova zasuvka', 'zasuvka rj45'],
      'zasuvka internetova': ['datova zasuvka', 'zasuvka rj45'], 'ethernet zasuvka': ['datova zasuvka', 'zasuvka rj45'],
      'zasuvka ethernet': ['datova zasuvka', 'zasuvka rj45'], 'sitova zasuvka': ['datova zasuvka', 'zasuvka rj45'],
      'vodic cyky': ['kabel cyky'], 'drat cyky': ['kabel cyky'],
      // ===== elektro: kabely, svorky, instalace =====
      wagovka: ['wago'], wagovky: ['wago'], vagovka: ['wago'], vagovky: ['wago'], wagosvorka: ['wago'],
      lustrsvorka: ['svorkovnice'], lustrovka: ['svorkovnice'], cokolada: ['svorkovnice'],
      stekr: ['vidlice', 'zastrcka'], stekry: ['vidlice', 'zastrcka'], zastrcka: ['vidlice'], vidlice: ['zastrcka'], plug: ['vidlice', 'zastrcka'],
      rozbocka: ['rozbocovac'], rozdvojka: ['rozbocovac'], rozdvojovak: ['rozbocovac'],
      krabicka: ['krabice'], izolacka: ['izolacni paska'], izolak: ['izolacni paska'],
      stahovacka: ['stahovaci pasek', 'vazaci pasek'], stahovacky: ['stahovaci pasek', 'vazaci pasek'], stahovak: ['stahovaci pasek', 'vazaci pasek'],
      'stahovaci pasek': ['vazaci pasek', 'kabelovy pasek'], 'vazaci pasek': ['stahovaci pasek', 'kabelovy pasek'],
      buzirka: ['smrstovaci trubicka'], 'smrstovaci trubicka': ['buzirka'],
      elektrolista: ['kabelova lista', 'elektroinstalacni lista'], 'kabelova lista': ['elektroinstalacni lista', 'elektrolista'],
      socket: ['zasuvka'], cable: ['kabel'],
      // ===== měřicí technika =====
      multak: ['multimetr'], multiak: ['multimetr'], multimeter: ['multimetr'], multimetr: ['multimeter'],
      klestak: ['klestovy multimetr', 'klestovy ampermetr', 'klestovy meric'], klestaky: ['klestovy multimetr', 'klestovy ampermetr', 'klestovy meric'],
      'clamp meter': ['klestovy multimetr', 'klestovy ampermetr'],
      fazovka: ['zkousecka'], vadaska: ['dvoupolova zkousecka', 'zkousecka napeti'], vadacka: ['dvoupolova zkousecka', 'zkousecka napeti'], 'tester napeti': ['zkousecka napeti'], 'voltage tester': ['zkousecka napeti'],
      merak: ['meric'], meraky: ['meric'], 'merak spotreby': ['meric spotreby', 'wattmetr'], wattmetr: ['meric spotreby'],
      'meric spotreby': ['wattmetr'],
      svinak: ['svinovaci metr'], svinovak: ['svinovaci metr'], svinovacak: ['svinovaci metr'],
      suplera: ['posuvne meritko'], suplerka: ['posuvne meritko'], posuvka: ['posuvne meritko'],
      libela: ['vodovaha'], dalkomer: ['laserovy metr'], 'laserovy metr': ['dalkomer'],
      // ===== nářadí =====
      krimpovacky: ['krimpovaci kleste', 'lisovaci kleste'], krimpovacka: ['krimpovaci kleste', 'lisovaci kleste'],
      krimpovac: ['krimpovaci kleste', 'lisovaci kleste'], krimpovadlo: ['krimpovaci kleste', 'lisovaci kleste'], crimper: ['krimpovaci kleste'],
      'krimpovaci kleste': ['lisovaci kleste'], 'lisovaci kleste': ['krimpovaci kleste'],
      lisovacky: ['lisovaci kleste', 'krimpovaci kleste'],
      odizolovacky: ['odizolovaci kleste'], odizolovacka: ['odizolovaci kleste'], odizolovac: ['odizolovaci kleste'],
      stipacky: ['stipaci kleste'], stipaky: ['stipaci kleste'], kombinacky: ['kombinovane kleste'],
      sikovky: ['siko kleste', 'instalaterske kleste'], pliers: ['kleste'],
      sraubovak: ['sroubovak'], screwdriver: ['sroubovak'],
      akucka: ['aku vrtacka', 'aku sroubovak', 'aku vrtaci sroubovak'], akuvrtacka: ['aku vrtacka', 'aku vrtaci sroubovak'],
      akusroubovak: ['aku sroubovak', 'aku vrtaci sroubovak'], aku: ['=akumulatorovy', '=akumulatorova', '=akumulatorove'],
      '=akumulatorovy': ['aku'], '=akumulatorova': ['aku'], '=akumulatorove': ['aku'],
      drill: ['vrtacka'], priklepovka: ['priklepova vrtacka'],
      flexa: ['uhlova bruska'], flexka: ['uhlova bruska'], flexy: ['uhlova bruska'], uhlovka: ['uhlova bruska'],
      'husi krk': ['flexibilni nastavec', 'flexibilni hridel', 'ohebny nastavec'],
      // ===== chytrá domácnost =====
      'smart home': ['chytra domacnost'], smarthome: ['chytra domacnost'], 'chytra domacnost': ['smart home'],
      'inteligentni domacnost': ['chytra domacnost'], 'chytry dum': ['chytra domacnost'],
      smart: ['chytry'], chytry: ['smart'], 'smart plug': ['chytra zasuvka'], 'wifi zasuvka': ['chytra zasuvka'],
      'pohybove cidlo': ['pohybovy senzor', 'detektor pohybu', 'cidlo pohybu'], 'detektor pohybu': ['pohybove cidlo'],
      cidlo: ['senzor', 'snimac'], senzor: ['cidlo', 'snimac'], snimac: ['cidlo', 'senzor'], sensor: ['senzor', 'cidlo'],
      // ===== stavební chemie, dřevo =====
      penetrak: ['penetrace'], perlinka: ['sklotextilni sitka', 'sklotextilni mrizka', 'armovaci tkanina'],
      'pur pena': ['montazni pena'], 'pu pena': ['montazni pena'], akryl: ['akrylat'], akrylat: ['akryl'],
      osbcko: ['osb'], osbecko: ['osb'], terasovka: ['terasove prkno'], terasovky: ['terasove prkno'],
      // ===== účel (3.4): voděodolná = krytí aspoň IPX4 (IP44 a vyšší) – jen u zásuvek a krabic, kde krytí uvádí název =====
      'vodeodolna zasuvka': ['zasuvka ip44', 'zasuvka ip54', 'zasuvka ip55', 'zasuvka ip65', 'zasuvka ip66', 'zasuvka ip67'],
      'zasuvka vodeodolna': ['zasuvka ip44', 'zasuvka ip54', 'zasuvka ip55', 'zasuvka ip65', 'zasuvka ip66', 'zasuvka ip67'],
      'vodotesna zasuvka': ['zasuvka ip44', 'zasuvka ip54', 'zasuvka ip55', 'zasuvka ip65', 'zasuvka ip66', 'zasuvka ip67'],
      'venkovni zasuvka': ['zasuvka ip44', 'zasuvka ip54', 'zasuvka ip55', 'zasuvka ip65', 'zasuvka ip66', 'zasuvka ip67'],
      'zasuvka venkovni': ['zasuvka ip44', 'zasuvka ip54', 'zasuvka ip55', 'zasuvka ip65', 'zasuvka ip66', 'zasuvka ip67'], 'zasuvka vodotesna': ['zasuvka ip44', 'zasuvka ip54', 'zasuvka ip55', 'zasuvka ip65', 'zasuvka ip66', 'zasuvka ip67'],
      // krabice a vypínače do venkovního / vlhkého prostředí (3.6.2, dotazy z GA4 11–12/2026: „krabice venkovní rozvodná“, „vypínač venkovní“)
      'vodeodolna krabice': ['krabice ip54', 'krabice ip55', 'krabice ip65', 'krabice ip66', 'krabice ip67'],
      'vodotesna krabice': ['krabice ip54', 'krabice ip55', 'krabice ip65', 'krabice ip66', 'krabice ip67'],
      'venkovni krabice': ['krabice ip54', 'krabice ip55', 'krabice ip65', 'krabice ip66', 'krabice ip67'],
      'krabice venkovni': ['krabice ip54', 'krabice ip55', 'krabice ip65', 'krabice ip66', 'krabice ip67'],
      'krabice vodotesna': ['krabice ip54', 'krabice ip55', 'krabice ip65', 'krabice ip66', 'krabice ip67'],
      'krabice vodeodolna': ['krabice ip54', 'krabice ip55', 'krabice ip65', 'krabice ip66', 'krabice ip67'],
      'rozvodna krabice': ['krabice odbocna', 'krabice propojovaci', 'krabice rozbocovaci'], 'krabice rozvodna': ['krabice odbocna', 'krabice propojovaci', 'krabice rozbocovaci'],
      'venkovni vypinac': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'vypinac venkovni': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'vodotesny vypinac': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'vypinac vodotesny': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'vodeodolny vypinac': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'vypinac vodeodolny': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'venkovni spinac': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      'spinac venkovni': ['vypinac ip44', 'spinac ip44', 'prepinac ip44', 'vypinac ip54', 'spinac ip54', 'prepinac ip54', 'vypinac ip55', 'vypinac ip65', 'vypinac ip66'],
      // „čokoláda“ = lámací svorkovnice (v názvech „(čokoláda)“); „čokoládová“ (barva) zůstává samostatně
      'elektroinstalacni cokolada': ['svorkovnice lamaci'], '=cokolada': ['svorkovnice lamaci'], '=cokolady': ['svorkovnice lamaci']
    },
    // Účelové dotazy (3.4): CELÝ dotaz (po normalizaci, bez diakritiky) odpovídá vzoru → hledá se cílový dotaz
    // a zákazník vidí poznámku, co zobrazujeme. Jen ověřené vazby z katalogu (název, kategorie, text e-shopu),
    // žádné řetězení. Když cíl nic nenajde, hledá se původní dotaz.
    purpose: [
      // „Konstrukční vruty do dřeva, KVH a pergol“ (titulek kategorie /konstrukcni-vruty/)
      { re: '^(?:vrut|vruty|vrutu|sroub|srouby|sroubu) (?:do|na|pro) pergol[a-z]*$', q: 'konstrukcni vrut', note: 'konstrukční vruty (kategorie „Konstrukční vruty do dřeva, KVH a pergol“)' },
      // sanitární silikon je určený do koupelen, kuchyní a sprch (kategorie Sanitární silikony)
      { re: '^silikon[a-z]* (?:do|na|pro|k) (?:koupeln[a-z]*|sprch[a-z]*|kuchyn[a-z]*|van[auy]|umyvadl[a-z]*|wc|zachod[a-z]*)$', q: 'sanitarni silikon', note: 'sanitární silikony' },
      { re: '^(?:koupelnov[a-z]*|kuchynsk[a-z]*) silikon[a-z]*$', q: 'sanitarni silikon', note: 'sanitární silikony' },
      { re: '^(?:pena|peny|penu) (?:na|pro|do|k) (?:montaz[a-z]* )?(?:oken|okna|okno|okny)$', q: 'montazni pena', note: 'montážní pěny' },
      // stránka CYKY v e-shopu: „podle technického listu konkrétního výrobce také uložení v zemi a v betonu“
      { re: '^(?:kabel|kabely|kabelu) (?:do|v|pro) (?:zem|zeme|zemi)$', q: 'cyky', note: 'kabely CYKY – podle technického listu výrobce je lze uložit i do země; ověřte u konkrétního výrobku' },
      { re: '^(?:montaz|montaze) (?:sadrokarton[a-z]*|sdk)$', q: 'sadrokarton', note: 'materiál pro sádrokarton (vruty, hmoždinky, pásky, tmely)' },
      // 3.6.2 (GA4 11–12/2026): tři slova v libovolném pořadí – „krabice venkovní rozvodná“, i nedopsané „rozvo“
      { re: '^(?=.*krabic)(?=.*venkovn)(?=.*(?:rozvo|instalac|elektro))[a-z]+ [a-z]+ [a-z]+$', q: 'venkovni krabice', note: 'krabice s krytím IP54 a vyšším' },
      { re: '^(?:zasuvk[a-z]* 5 ?kolik[a-z]*|5 ?kolik[a-z]* zasuvk[a-z]*|petikolikov[a-z]* zasuvk[a-z]*)$', q: 'zasuvka 5p', note: 'zásuvky 5pólové (5P)' },
      { re: '^(?:zasuvk[a-z]* 4 ?kolik[a-z]*|4 ?kolik[a-z]* zasuvk[a-z]*|ctyrkolikov[a-z]* zasuvk[a-z]*)$', q: 'zasuvka 4p', note: 'zásuvky 4pólové (4P)' },
      { re: '^(?:izolace|izolaci) (?:strech[a-z]*|strechy)$', q: 'hydroizolace strecha', note: 'hydroizolace pro střechy' }
    ],
    // Skupiny rovnocenných výrazů (každý najde ostatní)
    synGroups: [
      ['imbus', 'inbus'], ['nerez', 'inox'], ['vodovaha', 'libela'], ['senzor', 'sensor']
    ]
  };
  if (typeof window !== 'undefined' && window.PSEARCH_CONFIG) {
    for (var k in window.PSEARCH_CONFIG) CONFIG[k] = window.PSEARCH_CONFIG[k];
  }
  if (script && script.getAttribute('data-mode')) CONFIG.mode = script.getAttribute('data-mode');

  // ===== JÁDRO VYHLEDÁVÁNÍ =====
  var STOP = {
    a: 1, i: 1, s: 1, v: 1, z: 1, k: 1, do: 1, na: 1, pro: 1, se: 1, ve: 1, ze: 1, od: 1, po: 1, x: 1,
    mm: 1, mm2: 1, cm: 1, m: 1, ml: 1, kg: 1, ks: 1, bal: 1,
    cena: 1, levne: 1, levny: 1, levna: 1, nejlevnejsi: 1, koupit: 1, prodej: 1, eshop: 1
  };
  var ENDINGS = ['ami', 'ach', 'ech', 'ich', 'ych', 'ovi', 'ove', 'ova', 'ovy', 'emi', 'ou', 'em', 'ym', 'im', 'y', 'a', 'e', 'i', 'u', 'o'];
  var TOK = /[a-z0-9]+(?:[.\/][a-z0-9]+)*/g;
  var UNIT = /(\d)\s?(?:mm2|mm|cm|ks)(?=\s*[x\/]\s*\d|[^a-z0-9]|$)/g;
  // hmotnost a objem zůstávají u čísla: „25 kg“ a „25 ml“ jsou různé výrobky; holé „25“ najde oboje
  var WEIGHT = /(\d)\s?(kg|ml)(?=\s*[x\/]\s*\d|[^a-z0-9]|$)/g;

  var MODULES = /(\d)\s?(?:modulu|moduly|modul|mod)(?![a-z])/g;
  var DEC_COMMA = /(\d),(\d)/g, TIMES = /[×*]/g, TRAIL0 = /(\d)\.(\d*?)0+(?!\d)/g, DIM_SEP = /(\d)\s*[x\/]\s*(?=\d)/g;
  var DIGIT = /\d/, SLASHDOT = /[.\/]/, PREFIX_DIM = /^[a-z]{1,3}(\d+(?:\.\d+)?x\d[\d.x]*)$/, DIM_CH = /[.x\/]/,
    ZERO_DEC = /\.0+(?=[x\/]|$)/g, DIM_PAIR = /\d[x\/]|[x\/]\d/, XSLASH = /[x\/]/, PLAIN_NUM = /^\d+(\.\d+)?$/, HYPH_CODE = /[a-z0-9]+(?:-[a-z0-9]+)+/g;
  var NON_ASCII = /[^\x00-\x7f]/, HAS_DIGIT = /\d/;
  function norm(s) {
    s = String(s || '').toLowerCase();
    if (NON_ASCII.test(s)) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/²/g, '2'); // mm² → mm2
    if (!HAS_DIGIT.test(s)) return s.indexOf('*') >= 0 || s.indexOf('×') >= 0 ? s.replace(/[×*]/g, 'x') : s;
    return s
      .replace(DEC_COMMA, '$1.$2').replace(TIMES, 'x')
      .replace(TRAIL0, function (m, a, b) { return b ? a + '.' + b : a; }) // 1,50 → 1.5, 1,0 → 1
      .replace(UNIT, '$1')                              // 2,5mm2 / 35 mm / 10ks → jen číslo
      .replace(WEIGHT, '$1$2')                          // 25 kg / 310 ml → 25kg / 310ml (25 kg ≠ 25 ml)
      .replace(MODULES, '$1m')                          // 24 modulů / 24 mod. → 24m (jako „24M“ v názvech rozvodnic)
      .replace(DIM_SEP, '$1x');                         // 120/100/4000, 120 x 100, 120×100 → 120x100x4000
  }
  var CODE_PLAIN = /^(?:[A-Za-z_-]|\d(?![mckMCK]))*$/, NON_ALNUM = /[^a-z0-9]/g;
  function compact(s) { return norm(s).replace(/[^a-z0-9]/g, ''); }
  var isNum = function (t) { return DIGIT.test(t); };

  function tokens(s, expand) { return tokensN(norm(s), expand); }
  function tokensN(n, expand) {
    var out = [], m = n.match(TOK) || [];
    for (var i = 0; i < m.length; i++) {
      var t = m[i];
      out.push(t);
      // slova spojená lomítkem nebo tečkou (vypínač/senzor, zápust.hl.): i jednotlivá slova
      if (!expand) continue;
      var num = DIGIT.test(t);
      if (!num) {
        if (SLASHDOT.test(t)) t.split(SLASHDOT).forEach(function (p) { if (p.length >= 2) out.push(p); });
        continue;
      }
      // rozměr s písmennou předponou (M14x2000, IP66/67/69, AKU16/5): přidat i čistě číselný tvar
      var pre = t.match(PREFIX_DIM);
      if (pre) { m.push(pre[1]); }
      if (DIM_CH.test(t)) {
        var simp = t.replace(ZERO_DEC, '');
        if (simp !== t) out.push(simp);
        if (DIM_PAIR.test(simp)) {
          var parts = simp.split(XSLASH);
          parts.forEach(function (p) { if (p) out.push(p); });
          // dílčí rozměr ve správném pořadí: 2500x1250x18 → 2500x1250, 1250x18 (nikdy přeházeně)
          if (parts.length >= 3 && parts.every(function (p) { return PLAIN_NUM.test(p); })) {
            for (var len = 2; len < parts.length; len++)
              for (var st = 0; st + len <= parts.length; st++) out.push(parts.slice(st, st + len).join('x'));
          }
        }
      }
    }
    // kódy se spojovníkem (221-413, CYKY-J): i spojený tvar, aby šel najít „221413“ / „cykyj“
    if (expand && n.indexOf('-') >= 0) (n.match(HYPH_CODE) || []).forEach(function (c) {
      if (isNum(c) || c.length <= 8) out.push(c.replace(/-/g, ''));
      // i části řetězce (EKC-3-36 → ekc3, 336; DA-275-DF10 → da275, 275df10): dotaz „ekc 3 36“ se při hledání spojí po dvojicích
      var ps = c.split('-');
      for (var len = 2; len < ps.length; len++)
        for (var st = 0; st + len <= ps.length; st++) {
          var sub = ps.slice(st, st + len).join('');
          if (isNum(sub) || sub.length <= 8) out.push(sub);
        }
    });
    return out;
  }
  // ===== MNOŽSTVÍ V DOTAZU =====
  // „250 ks vrut 5x60“, „vrut 5x60 – 200 ks“, „20× OSB 18“, „kabel 3x2,5 50 m“ → {q, unit, query, raw}.
  // Převzato z Jardy (src/qty.js). Rozměry (8x200, 3x2,5) se za množství nikdy nepovažují; kg, l a ml
  // také ne – u stavební chemie jde o velikost balení („lepidlo 25 kg“, „silikon 310 ml“).
  // Množství slouží jen k vyčištění dotazu pro hledání, nikam se neukládá.
  var QTY_UNIT = '(ks|kusu|kusy|kus|bal|baleni|bm|m2|m|metru|metry|metr|role|roli|rol|paru|pary|par|palet|palety|paleta)';
  var QTY_MAP = { ks: 'ks', kus: 'ks', kusy: 'ks', kusu: 'ks', bal: 'bal', baleni: 'bal', m: 'm', bm: 'm', metr: 'm', metru: 'm', metry: 'm', m2: 'm2',
    role: 'role', roli: 'role', rol: 'role', par: 'pár', paru: 'pár', pary: 'pár', paleta: 'paleta', palety: 'paleta', palet: 'paleta' };
  function qflat(s) {
    s = String(s || '').toLowerCase();
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/²/g, '2').replace(/[×✕]/g, 'x');
  }
  function qnum(t) { var n = parseFloat(String(t).replace(',', '.')); return isFinite(n) && n > 0 && n <= 100000 ? Math.round(n * 1000) / 1000 : 0; }
  function qword(s) { return /[a-z]{2,}/.test(qflat(s)); }
  function parseQty(raw) {
    var orig = String(raw || '').replace(/\s+/g, ' ').trim(), s = qflat(orig), m;
    function res(q, unit, from, to) {
      var query = (orig.slice(0, from) + ' ' + orig.slice(to)).replace(/\s+/g, ' ').replace(/^[\s\-–:,;]+|[\s\-–:,;]+$/g, '');
      return { q: q, unit: unit, query: query, raw: orig.slice(from, to).trim() };
    }
    // 1) na začátku s jednotkou: „200 ks vrut…“, „3 bal. hmoždinky“, „50m kabel“
    if ((m = new RegExp('^(\\d+(?:[.,]\\d+)?)\\s*' + QTY_UNIT + '\\.?\\s+(?=\\S)').exec(s)) && qword(s.slice(m[0].length))) return res(qnum(m[1]), QTY_MAP[m[2]], 0, m[0].length);
    // 2) na začátku „20×“ / „20x“ / „20 x“ před slovem (ne před číslem – to je rozměr)
    if ((m = /^(\d+(?:[.,]\d+)?)\s*[x*]\s*(?=[a-z])/.exec(s)) && qword(s.slice(m[0].length))) return res(qnum(m[1]), '', 0, m[0].length);
    // 3) na konci s jednotkou: „vrut 5x60 200 ks“, „… - 20 ks“, „kabel 3x2,5 50m“
    if ((m = new RegExp('(?:^|[\\s\\-–:,;])(\\d+(?:[.,]\\d+)?)\\s*' + QTY_UNIT + '\\.?$').exec(s)) && qword(s.slice(0, m.index))) {
      return res(qnum(m[1]), QTY_MAP[m[2]], m.index + m[0].search(/\d/), s.length);
    }
    // 4) na konci „… 200×“ (jen s mezerou před číslem; „… x 200“ se nedá odlišit od rozměru)
    if ((m = /\s(\d+(?:[.,]\d+)?)\s*x$/.exec(s)) && qword(s.slice(0, m.index))) return res(qnum(m[1]), '', m.index, s.length);
    // 5) na začátku holé číslo před slovem: „200 vrut 5x60“
    if ((m = /^(\d+(?:[.,]\d+)?)\s+(?!(?:mm2?|cm|kg|ml)\b)(?=[a-z]{2,})/.exec(s)) && qword(s.slice(m[0].length))) return res(qnum(m[1]), '', 0, m[0].length);
    return { q: 0, unit: '', query: orig, raw: '' };
  }

  // typ za pomlčkou: „cyky-j“ → cyky + cykyj, „h07v-k“ → h07v + h07vk (jen když spojený tvar v katalogu existuje).
  // Dotaz bez typu („cyky 3x2,5“) najde všechny typy, dotaz s typem jen ten.
  var HYPHEN_TYPE = /([a-z0-9]*[a-z])-([a-z])(?![a-z0-9\/])/g; // ne před „/“ (J-Y/ST/Y, H07V-K/U) – to je část delšího označení

  // Kmen slova: odříznout běžnou českou koncovku. Od 3.3 i u krátkých slov (bílá/bílý/bílé → bil,
  // bity → bit), kmen musí mít aspoň 3 písmena.
  function stem(t) {
    if (t.length < 4 || !/^[a-z]+$/.test(t)) return t;
    for (var i = 0; i < ENDINGS.length; i++) {
      var e = ENDINGS[i];
      if (t.length - e.length >= 3 && t.slice(-e.length) === e) return t.slice(0, -e.length);
    }
    return t;
  }

  // ===== PŘEKLEPY (3.3) =====
  // Damerau-Levenshtein (OSA) s váhami: přehozená sousední písmena 0,6; sousední klávesa (QWERTZ i QWERTY,
  // mobilní klávesnice) 0,6; i/y 0,4; zdvojené písmeno navíc nebo chybějící 0,4; jinak 1.
  var ADJ = (function () {
    var layouts = [['qwertzuiop', 'asdfghjkl', 'yxcvbnm'], ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']], adj = {};
    function link(a, b) { if (a && b && a !== b) adj[a + b] = adj[b + a] = 1; }
    layouts.forEach(function (r) {
      for (var y = 0; y < r.length; y++) for (var x = 0; x < r[y].length; x++) {
        link(r[y][x], r[y][x + 1]);
        if (y + 1 < r.length) { link(r[y][x], r[y + 1][x]); link(r[y][x], r[y + 1][x - 1]); }
      }
    });
    return adj;
  })();
  function subCost(a, b) {
    if (a === b) return 0;
    if ((a === 'i' && b === 'y') || (a === 'y' && b === 'i')) return 0.4;
    return ADJ[a + b] ? 0.6 : 1;
  }
  function gap(s, k) { return s[k] === s[k - 1] || s[k] === s[k + 1] ? 0.4 : 1; }
  function dl(a, b, max) {
    var la = a.length, lb = b.length, i, j;
    if (Math.abs(la - lb) * 0.4 > max + 1e-9) return max + 1;
    var p2 = null, p = [0], c;
    for (j = 1; j <= lb; j++) p[j] = p[j - 1] + gap(b, j - 1);
    for (i = 1; i <= la; i++) {
      c = [p[0] + gap(a, i - 1)];
      var rowMin = c[0];
      for (j = 1; j <= lb; j++) {
        var v = Math.min(p[j] + gap(a, i - 1), c[j - 1] + gap(b, j - 1), p[j - 1] + subCost(a[i - 1], b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && a[i - 1] !== a[i - 2]) v = Math.min(v, p2[j - 2] + 0.6);
        c[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max + 1e-9) return max + 1;
      p2 = p; p = c;
    }
    return Math.round(p[lb] * 100) / 100;
  }
  // povolená „vzdálenost“ podle délky slova; kratší slova než 4 písmena se neopravují
  function typoBudget(len) { return len >= 10 ? 2 : len >= 8 ? 1.5 : len >= 5 ? 1 : len === 4 ? 0.6 : 0; }

  // Číslo smí pokračovat jen jednotkou (16 → 16a, 230 → 230v, 1 → 1p) nebo dalším rozměrem (120x120 → 120x120x5000).
  // Jiné pokračování je jiný model: „shelly 1“ ≠ „shelly 1pm“, „m8“ ≠ „m80“.
  var UNIT_SUFFIX = /^(?:a|ma|ka|v|kv|w|kw|va|kva|ah|mah|hz|mm|mm2|cm|m|ml|l|kg|g|p|lm|k|nm)$/;

  // Synonyma: CONFIG.synonyms (slovo → alternativy, směrové) + CONFIG.synGroups (skupiny rovnocenných výrazů).
  // Klíč i alternativa mohou být víceslovné („husi krk“ → „flexibilni nastavec“: obě slova musí být v produktu).
  // Synonyma se hledají přesně (tvar nebo kmen), nikdy přes překlepy.
  function buildSyn(cfg) {
    var one = {}, phrase = {};
    function key(k) { return k.split(' ').map(stem).join(' '); }
    function put(k, alts) {
      var exactOnly = k.charAt(0) === '=';                 // „=akumulatorovy“: jen tento tvar, ne kmen (akumulátor ≠ aku nářadí)
      k = norm(k.replace(/^=/, '')).trim();
      alts = alts.map(function (a) { return norm(a).trim(); }).filter(function (a) { return a && a !== k; });
      if (!k || !alts.length) return;
      var target = k.indexOf(' ') > 0 ? phrase : one, list = [k.indexOf(' ') > 0 ? key(k) : k];
      if (k.indexOf(' ') < 0 && stem(k) !== k && !exactOnly) list.push(stem(k));
      list.forEach(function (kk) {
        var cur = target[kk] || (target[kk] = []);
        alts.forEach(function (a) { if (cur.indexOf(a) < 0) cur.push(a); });
      });
    }
    var s = cfg.synonyms || {};
    for (var k in s) put(k, s[k]);
    (cfg.synGroups || []).forEach(function (g) { g.forEach(function (w) { put(w, g); }); });
    return { one: one, phrase: phrase };
  }

  // „/ bal (1000 ks)“ – jen když index prodejní jednotku zná (nic se nedomýšlí).
  // Obsah balení se připíše, když je v jiné jednotce než prodej („/ bal (1000 ks)“, „/ ks (25 kg)“),
  // ne u „/ m (100 m)“ nebo „/ ks (1 ks)“, kde by mátl.
  function unitLabel(unit, pack) {
    if (!unit) return '';
    var u = unit === 'm2' ? 'm²' : unit, pm = /^\s*[\d.,]+\s*(\S.*)$/.exec(pack || ''), pu = pm ? pm[1].trim().toLowerCase() : '';
    return '/ ' + u + (pm && pu !== unit.toLowerCase() && pu !== u.toLowerCase() ? ' (' + pack.trim() + ')' : '');
  }

  function createEngine(data, cfg) {
    cfg = cfg || CONFIG;
    var SYN = buildSyn(cfg);
    var items = data.items, N = items.length;
    // posting: slovo → { ids: [...], w: [...] } (ids vzestupně, w = váha × 10 – malá celá čísla šetří paměť). post = název, výrobce, kód, kategorie (list), klíčová slova;
    // weak = nadřazené kategorie – použijí se jen pro slovo, které jinde v katalogu není („elektromaterial“).
    var post = new Map(), weak = new Map(), codes = new Map(), names = new Array(N);
    function add(map, t, id, w) {
      var p = map.get(t);
      if (!p) { p = { ids: [], w: [] }; map.set(t, p); }
      var k = p.ids.length - 1;
      if (k >= 0 && p.ids[k] === id) { if (p.w[k] < w) p.w[k] = w; } else { p.ids.push(id); p.w.push(w); }
    }
    var cache = new Map();
    function toks(s) {
      var r = cache.get(s);
      if (!r) { r = tokens(s, true).filter(function (t, i, a) { return a.indexOf(t) === i; }); cache.set(s, r); }
      return r;
    }
    // Kategorie: list = silné slovo (váha 1). Nadřazená kategorie: úzká (nejvýš 2 % katalogu, min. 150 produktů –
    // „Montážní pěny“, „Sádrokarton“) váha 0,8; široká („Spojovací materiál“, „Jističe, chrániče a spínací technika“)
    // jen záloha (weak) – jistič pak nenajde celou kategorii relé, stykačů a chráničů.
    var catLeaf = [], catMid = [], catParent = [], segs = [], pathCnt = new Map();
    (data.cats || []).forEach(function (c, i) {
      segs[i] = String(c || '').split('|').map(function (x) { return x.trim(); }).filter(function (x) { return x && x !== 'Heureka.cz'; });
    });
    items.forEach(function (it) {
      var sg = segs[it[6]] || [];
      for (var k = 1; k < sg.length; k++) { var pth = sg.slice(0, k).join('|'); pathCnt.set(pth, (pathCnt.get(pth) || 0) + 1); }
    });
    var narrow = Math.max(150, N * 0.02);
    segs.forEach(function (sg, i) {
      var mid = [], wide = [];
      for (var k = 0; k < sg.length - 1; k++) ((pathCnt.get(sg.slice(0, k + 1).join('|')) || 0) <= narrow ? mid : wide).push(sg[k]);
      catLeaf[i] = toks(sg[sg.length - 1] || '');
      catMid[i] = toks(mid.join(' '));
      catParent[i] = toks(wide.join(' '));
    });
    pathCnt = null;
    // Skupina kategorie pro „záměr dotazu“: druhá úroveň stromu (Spojovací materiál › Šrouby, Elektromateriál › Svorky
    // a svorkovnice). Cesty z feedu Heureky (Dílna, stavba… › Spojovací materiál › Šrouby › …) se zarovnají podle
    // posledního kořene obchodu.
    var roots = {}, catGroup = [];
    segs.forEach(function (sg) { if (sg.length > 1) roots[sg[0]] = 1; });
    segs.forEach(function (sg, i) {
      var r = 0;
      for (var k = sg.length - 2; k > 0; k--) if (roots[sg[k]]) { r = k; break; }
      catGroup[i] = sg[r + 1] || sg[r] || '';
    });
    var manuTok = (data.manus || []).map(function (m) { return toks(m || ''); }), manuWord = {}, manuName = {};
    (data.manus || []).forEach(function (m) { if (m) manuName[norm(m).trim()] = 1; });
    manuTok.forEach(function (l) { l.forEach(function (t) { if (/^[a-z]{3,}$/.test(t)) manuWord[t] = 1; }); });
    var capsCnt = new Map();
    var i, j, t, list;
    for (var id = 0; id < N; id++) {
      var it = items[id];
      var nm = names[id] = norm(it[0]);
      list = tokensN(nm, true);
      for (i = 0; i < list.length; i++) add(post, list[i], id, 30);
      // typové označení psané velkými písmeny (CYKY, CYKYLO, H07V): jen u nich smí známé slovo pokračovat (cyky → cykylo)
      var caps = it[0].match(/\b[A-Z][A-Z0-9]{2,7}\b/g);
      if (caps) for (i = 0; i < caps.length; i++) { var ct = caps[i].toLowerCase(); capsCnt.set(ct, (capsCnt.get(ct) || 0) + 1); }
      list = manuTok[it[4]] || [];
      for (i = 0; i < list.length; i++) add(post, list[i], id, 20);
      var cs = (it[5] || '').split(' ');
      for (j = 0; j < cs.length; j++) {
        if (!cs[j]) continue;
        // kód bez číslic s jednotkou a bez oddělovačů (EL_KAB_17022, VKS035035…) stačí převést na malá písmena
        var nc = CODE_PLAIN.test(cs[j]) ? cs[j].toLowerCase() : norm(cs[j]), ck = nc.replace(NON_ALNUM, '');
        if (ck.length >= 3) { var cl = codes.get(ck); if (!cl) codes.set(ck, cl = []); cl.push(id); }
        list = tokensN(nc, true);
        for (i = 0; i < list.length; i++) add(post, list[i], id, 20);
      }
      list = catLeaf[it[6]] || [];
      for (i = 0; i < list.length; i++) add(post, list[i], id, 10);
      list = catMid[it[6]] || [];
      for (i = 0; i < list.length; i++) add(post, list[i], id, 8);
      if (it[9]) { list = toks(it[9]); for (i = 0; i < list.length; i++) add(post, list[i], id, 10); } // řada, typ, barva… (feed + export)
      list = catParent[it[6]] || [];
      for (i = 0; i < list.length; i++) add(weak, list[i], id, 5);
    }
    cache = null;
    var codeLike = {};
    capsCnt.forEach(function (c, t) { var p = post.get(t); if (p && c * 2 >= p.ids.length) codeLike[t] = 1; });
    capsCnt = null;
    // slovník: kmeny, abecední pořadí (doplňování), přihrádky pro překlepy (první písmeno + délka)
    var vocab = Array.from(post.keys());
    weak.forEach(function (v, k) { if (!post.has(k)) vocab.push(k); });
    vocab.sort();
    var stems = new Map(), fz = new Map();
    function bucket(w) {
      if (w.length < 4 || !/^[a-z]+$/.test(w)) return;
      var k = w[0] + w.length, b = fz.get(k);
      if (!b) fz.set(k, b = []);
      if (b[b.length - 1] !== w) b.push(w);
    }
    vocab.forEach(function (w) {
      var s = stem(w), l = stems.get(s);
      if (!l) stems.set(s, l = []);
      l.push(w);
      bucket(w);
    });
    // i slova ze slovníku synonym (multak, krimpovac, zkousecka…) – překlep v nich se opraví a rozvine
    var synWords = {};
    [SYN.one, SYN.phrase].forEach(function (m) {
      for (var k in m) { k.split(' ').concat(m[k].join(' ').replace(/=/g, '').split(' ')).forEach(function (w) { synWords[w] = 1; }); }
    });
    for (var sw in synWords) if (!post.has(sw) && !weak.has(sw)) bucket(sw);
    fz.forEach(function (b) { b.sort(); });

    function exactKnown(w) { return post.has(w) || weak.has(w); }
    function known(w) { return exactKnown(w) || stems.has(stem(w)) || !!SYN.one[w] || !!SYN.one[stem(w)]; }
    function lower(q) { var lo = 0, hi = vocab.length; while (lo < hi) { var m = (lo + hi) >> 1; if (vocab[m] < q) lo = m + 1; else hi = m; } return lo; }

    // Slovo → slova slovníku s násobkem: přesně 1, kmen 0,9, doplnění 0,75–0,5.
    // Doplnit (vrut → vruty… ne, to je kmen; vru → vrut) jen slovo, které v katalogu samo není;
    // číslo jen jednotkou nebo dalším rozměrem. opt.typing = psaní posledního slova (záložní pokus).
    function expandWord(q, opt) {
      var res = new Map();
      function put(t, m) { if ((res.get(t) || 0) < m) res.set(t, m); }
      if (exactKnown(q)) put(q, 1);
      if (!opt.noStem) (stems.get(stem(q)) || []).forEach(function (t) { put(t, 0.9); });
      if (opt.exact || q.length < 2) return res;
      var num = isNum(q), endsNum = /\d$/.test(q), isKnown = res.size > 0;
      if (isKnown && !num && !opt.typing && !opt.wide && !codeLike[q]) return res;
      for (var k = lower(q); k < vocab.length; k++) {
        t = vocab[k];
        if (t.lastIndexOf(q, 0) !== 0) break;
        if (t.length === q.length) continue;
        var rest = t.slice(q.length);
        if (endsNum && /^[\d.,]/.test(rest)) continue;                         // m8 ≠ m80, 18 ≠ 180, 2x1 ≠ 2x1.5
        if (isKnown && num && !opt.typing && !/^x\d/.test(rest) && !UNIT_SUFFIX.test(rest)) continue; // shelly 1 ≠ 1pm
        if (isKnown && !num && !opt.typing && !opt.wide && !codeLike[t]) continue; // chránič ≠ chránička, kabel ≠ kabelový
        put(t, 0.75 - Math.min(0.25, rest.length * 0.02));
      }
      return res;
    }

    // Oprava překlepu: nejbližší slova slovníku (i synonym). Ne čísla, kódy a slova kratší než 4 písmena.
    // Useknutý nebo prodloužený konec není překlep (chránička ≠ chránič).
    function correct(q, prefixToo) {
      if (q.length < 4 || !/^[a-z]+$/.test(q)) return [];
      var B = typoBudget(q.length), out = [], L = q.length, firsts = [q[0]];
      if (q[1] !== q[0]) firsts.push(q[1]);
      for (var f = 0; f < firsts.length; f++) for (var len = L - 3; len <= L + (prefixToo ? 12 : 3); len++) {
        var b = fz.get(firsts[f] + len);
        if (!b) continue;
        for (var k = 0; k < b.length; k++) {
          var w = b[k];
          if (f && !(w[0] === q[1] && w[1] === q[0])) continue;   // přehozená první dvě písmena
          if (w.lastIndexOf(q, 0) === 0 || q.lastIndexOf(w, 0) === 0) continue;
          if (prefixToo) {
            if (w.length <= L) continue;
            var d0 = dl(q, w.slice(0, L), 1);
            if (d0 <= 1) out.push([w, d0 + 0.5]);
          } else if (len <= L + 3) {
            var d = dl(q, w, B);
            if (d <= B) out.push([w, d]);
          }
        }
      }
      if (!out.length) return out;
      out.sort(function (x, y) { return x[1] - y[1] || (x[0] < y[0] ? -1 : 1); });
      var min = out[0][1];
      return out.filter(function (x) { return x[1] <= min + 0.2; }).slice(0, 4);
    }

    // spojené slovo: turbosroub → turbo + sroub (obě části musí v katalogu existovat)
    function splitCompound(q) {
      if (q.length < 7 || isNum(q)) return null;
      for (var k = 3; k <= q.length - 3; k++) {
        var a = q.slice(0, k), b = q.slice(k);
        if (!STOP[a] && !STOP[b] && (exactKnown(a) || stems.has(stem(a))) && (exactKnown(b) || stems.has(stem(b)))) return [a, b];
      }
      return null;
    }

    // přesné kódy: celý dotaz nebo jeho část (EAN, kód produktu, objednací kód)
    function exactCodes(qn) {
      var found = [], seen = {};
      function take(s) {
        var k = s.replace(NON_ALNUM, '');                                 // qn je už normalizované (norm podruhé by měnilo čísla s více tečkami)
        if (k.length < 4 || !isNum(k) || seen[k]) return;
        seen[k] = 1;
        (codes.get(k) || []).forEach(function (id) { if (found.indexOf(id) < 0) found.push(id); });
      }
      take(qn);
      var chunks = qn.split(/\s+/).filter(Boolean);
      chunks.forEach(take);
      for (var k = 0; k + 1 < chunks.length; k++) take(chunks[k] + chunks[k + 1]);
      for (k = 0; k + 2 < chunks.length; k++) take(chunks[k] + chunks[k + 1] + chunks[k + 2]);
      return found;
    }

    // slova slovníku → skóre produktů (nejlepší pole × násobek); weak jen když silná pole nic nenajdou
    function scoreVocab(m, mult) {
      var sc = new Map();
      [post, weak].some(function (map) {
        m.forEach(function (mm, vt) {
          var p = map.get(vt);
          if (!p) return;
          for (var k = 0; k < p.ids.length; k++) {
            var s = p.w[k] * 0.1 * mm * mult, id = p.ids[k];
            if ((sc.get(id) || 0) < s) sc.set(id, s);
          }
        });
        return sc.size > 0;
      });
      return sc;
    }
    // alternativa synonyma: jedno nebo více slov (všechna musí sedět, přesně nebo kmenem)
    function scoreAlt(alt) {
      var ws = alt.split(' '), res = null;
      for (var k = 0; k < ws.length; k++) {
        if (STOP[ws[k]]) continue;
        var eq = ws[k].charAt(0) === '=', s = scoreVocab(expandWord(eq ? ws[k].slice(1) : ws[k], { exact: true, noStem: eq }), 0.9);
        if (!res) { res = s; continue; }
        var nx = new Map();
        res.forEach(function (v, id) { var o = s.get(id); if (o) nx.set(id, v + o); });
        res = nx;
        if (!res.size) break;
      }
      var n = ws.filter(function (w) { return !STOP[w]; }).length;
      if (res && n > 1) res.forEach(function (v, id) { res.set(id, v / n * 1.1); });
      return res || new Map();
    }
    function merge(into, sc) { sc.forEach(function (v, id) { if ((into.get(id) || 0) < v) into.set(id, v); }); return into; }
    function synOf(w) { return SYN.one[w] || SYN.one[stem(w)] || null; }

    var FILTER = null; // filtr stránky výsledků ({stock, manu}); nastaví ho searchFB jen na dobu jednoho dotazu
    function result(scored, limit, terms, extra) {
      var facets = null, cats = extra && extra.cats;
      if (FILTER && scored.length) {
        facets = facetsOf(scored);
        if (!cats) cats = catSummary(scored);
        if (FILTER.stock || FILTER.manu) scored = scored.filter(function (x) {
          var it = items[x.id];
          return (!FILTER.stock || it[7]) && (!FILTER.manu || data.manus[it[4]] === FILTER.manu);
        });
      }
      var r = {
        total: scored.length,
        terms: terms,
        missing: [], rest: '', restTotal: 0, corrected: [],
        items: scored.slice(0, limit || cfg.maxResults).map(function (x) {
          var it = items[x.id], cat = data.cats[it[6]] || '';
          return {
            name: it[0],
            url: data.base + it[1],
            img: it[2] ? (/^https?:/.test(it[2]) ? it[2] : data.imgBase + it[2]) : '',
            price: it[3],
            from: !!it[8],
            manufacturer: data.manus[it[4]] || '',
            code: (it[5] || '').split(' ')[0],
            category: cat.split('|').pop().trim(),
            stock: !!it[7],
            unit: it[10] || '',   // prodejní jednotka ze stránky e-shopu (ks, bal, m…); '' = neznámá
            pack: it[11] || '',   // obsah balení („1000 ks“); '' = neuvedeno
            exact: x.s >= 100,    // přesná shoda kódu / EAN / objednacího kódu
            score: Math.round(x.s * 10) / 10
          };
        })
      };
      for (var k in extra) r[k] = extra[k];
      r.cats = cats || catSummary(scored);
      if (facets) r.facets = facets;
      return r;
    }
    // počty pro filtry stránky výsledků: skladem a výrobci (ze všech nalezených, ne jen zobrazených)
    function facetsOf(scored) {
      var st = 0, mc = new Map(), ms = [];
      scored.forEach(function (x) {
        var it = items[x.id];
        if (it[7]) st++;
        var m = data.manus[it[4]];
        if (m) mc.set(m, (mc.get(m) || 0) + 1);
      });
      mc.forEach(function (n, m) { ms.push([m, n]); });
      ms.sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
      return { total: scored.length, stock: st, manus: ms.slice(0, 30) };
    }
    // Kategorie, do kterých patří většina nejlepších výsledků („jističe“ → Jističe), jen s adresou ověřenou
    // při sestavení indexu (menu e-shopu, catUrl/grpUrl). Doplněk k produktům, ne náhrada: nejvýš 3 odkazy.
    function catSummary(scored) {
      if (!data.catUrl || !scored.length) return [];
      // váha podle pořadí: první výsledky rozhodují víc než konec seznamu („lepidlo“ ≠ bužírky s lepidlem)
      var top = Math.min(scored.length, 200), leaf = new Map(), cnt = new Map(), par = new Map(), list = [], out = [], seen = {}, W = 0;
      for (var k = 0; k < top; k++) {
        var c = items[scored[k].id][6], w = 1 / (1 + k / 50);
        W += w; leaf.set(c, (leaf.get(c) || 0) + w); cnt.set(c, (cnt.get(c) || 0) + 1);
      }
      leaf.forEach(function (n, c) {
        list.push({ c: c, n: n });
        var sg = segs[c] || [];
        for (var d = 2; d <= 3 && sg.length - d > 0; d++) {     // rodič a prarodič, ne kořen (Elektromateriál)
          var p = sg[sg.length - d];
          if (roots[p] || manuName[norm(p).trim()]) continue;    // značka (ABB, WAGO) není druh zboží
          var e = par.get(p) || { n: 0, k: 0, d: d }; e.n += n; e.k++; par.set(p, e);
        }
      });
      list.sort(function (a, b) { return b.n - a.n || a.c - b.c; });
      // nadřazená kategorie (Šrouby, Vruty), když se většina výsledků dělí do více jejích podkategorií; nejužší taková
      var best = null;
      par.forEach(function (e, p) {
        if (e.k >= 2 && e.n >= W * 0.5 && data.grpUrl && data.grpUrl[p] && (!best || e.d < best.d || (e.d === best.d && e.n > best.n))) best = { name: p, d: e.d, n: e.n };
      });
      if (best) out.push({ name: best.name, url: data.base + data.grpUrl[best.name] });
      // podkategorie s výrazným podílem (počítají se i kategorie bez ověřené adresy – ty se jen nezobrazí)
      list.forEach(function (x) {
        if (x.n < W * 0.2 || cnt.get(x.c) < 2 || !data.catUrl[x.c]) return;
        var sg = segs[x.c] || [];
        out.push({ name: sg[sg.length - 1] || '', url: data.base + data.catUrl[x.c] });
      });
      return out.filter(function (x) { if (!x.name || seen[x.url]) return false; seen[x.url] = 1; return true; }).slice(0, 3);
    }

    function search(query, limit, noRest, opt) {
      opt = opt || {};
      var qn = norm(query).trim();
      if (!qn) return result([], limit, []);
      // jednotka oddělená mezerou: „jistič 16 A“ → 16a, „zásuvka 230 V“ → 230v (jen když takový tvar v katalogu je;
      // „kabel 2 a 3 žíly“ se nemění)
      qn = qn.replace(/(^|[^a-z0-9.,])(\d+(?:\.\d+)?)\s+(a|v|w|kw|ka|kv|va)(?=\s|$)(?!\s*\d)/g, function (all, pre, num, u) {
        return exactKnown(num + u) ? pre + num + u : all;
      });
      // typ za pomlčkou: cyky-j → cyky + cykyj (jen když spojený tvar v katalogu je); wi-fi, z-wave → wifi, zwave
      var typed = {};
      var qh = qn.replace(HYPHEN_TYPE, function (all, a, b) {
        if (!post.has(a + b)) return all;
        typed[a + b] = 1;
        return a + ' ' + a + b;
      }).replace(/\b([a-z]{1,3})-([a-z]{2,6})\b/g, function (all, a, b) { return exactKnown(a + b) && !exactKnown(a) ? a + b : all; });
      // qh je už normalizované jednou (stejně jako názvy při indexaci); druhé norm() by z „99.02.0.230.98“ udělalo „99.02.23.98“
      var qts = tokensN(qh, false).filter(function (t, k, a) { return a.indexOf(t) === k; });
      var req = qts.filter(function (t) { return !STOP[t]; });
      if (!req.length) req = qts;
      var exact = exactCodes(qn);
      // původní tvar slov pro hlášky („sanitární“, ne „sanitarni“)
      var origOf = {};
      String(query).trim().split(/\s+/).forEach(function (w) {
        tokens(norm(w).replace(HYPHEN_TYPE, '$1 $1$2'), false).forEach(function (t) { if (!origOf[t]) origOf[t] = w.replace(/^[„“"'(,.;:]+|[„“"'),.;:]+$/g, ''); });
      });
      var label = function (list) {
        return list.map(function (t) { return origOf[t] || t; }).filter(function (w, k, a) { return a.indexOf(w) === k; });
      };

      // 1) spojit slova rozdělená mezerou: „seh lly“ → shelly, „multi metr“ → multimetr, „gen 3“ → gen3
      var words = [], pairAlt = {};
      for (var k = 0; k < req.length; k++) {
        var a = req[k], b = req[k + 1];
        // číslo + písmena modelu: „shelly 1 pm“ → 1pm (jen když spojený tvar v katalogu je; je-li „pm“ i samo, obojí)
        if (b && /^[0-9]+$/.test(a) && /^[a-z]{1,3}$/.test(b) && exactKnown(a + b) && !(typed[a] || typed[b])) {
          if (exactKnown(b)) pairAlt[a + b] = a + ' ' + b;
          words.push(a + b); origOf[a + b] = (origOf[a] || a) + ' ' + (origOf[b] || b); k++; continue;
        }
        if (b && /^[a-z]+$/.test(a) && /^[a-z0-9]+$/.test(b) && !(isNum(a) && isNum(b))) {
          var jn = a + b, alpha = /^[a-z]+$/.test(b);
          var ok = exactKnown(jn) && (alpha || !exactKnown(a) || a.length <= 3) && !(typed[a] || typed[b]);
          if (!ok && alpha && !known(a) && !known(b) && jn.length >= 5 && correct(jn).length) ok = true;
          if (!ok && alpha && (!known(a) || !known(b)) && Math.min(a.length, b.length) <= 3 && correct(jn).length) ok = true;
          if (ok) {
            // obě slova jsou v katalogu i samostatně („sds plus“ × „sdsplus“): spojený tvar jen jako další možnost
            if (exactKnown(a) && exactKnown(b)) pairAlt[jn] = a + " " + b;
            words.push(jn); origOf[jn] = (origOf[a] || a) + ' ' + (origOf[b] || b); k++; continue;
          }
        }
        words.push(a);
      }

      // 2) jednotky dotazu: víceslovné synonymum („husi krk“) nebo jedno slovo
      var units = [], terms = [], corrected = [];
      for (k = 0; k < words.length; k++) {
        var pk = words[k + 1] && SYN.phrase[stem(words[k]) + ' ' + stem(words[k + 1])];
        if (pk) {
          var sc0 = new Map();
          [words[k] + ' ' + words[k + 1]].concat(pk).forEach(function (alt) { merge(sc0, scoreAlt(alt)); terms.push.apply(terms, alt.replace(/=/g, '').split(' ')); });
          units.push({ label: [words[k], words[k + 1]], sc: sc0 });
          k++;
          continue;
        }
        if (pairAlt[words[k]]) {
          var sc1 = scoreAlt(words[k]);
          merge(sc1, scoreAlt(pairAlt[words[k]]));
          terms.push.apply(terms, [words[k]].concat(pairAlt[words[k]].split(' ')));
          units.push({ label: [words[k]], sc: sc1 });
          continue;
        }
        units.push(unitFor(words[k], k === words.length - 1));
      }
      function unitFor(q, isLast) {
        // slangové slovo ze slovníku, které v katalogu doslova není (krimpovač, fíčko): jen jeho synonyma,
        // ne kmen a doplnění (krimpovač ≠ „kontakt krimpovací“)
        // Skloňovaný tvar slova, které v katalogu je („nerezové“ → nerez, „imbusový“ → imbus), slang není (3.6.2) –
        // dřív se u něj hledalo jen synonymum (inox, inbus) a výsledek byl prázdný.
        var slang = !exactKnown(q) && (!!SYN.one[q] || (!!synOf(q) && !exactKnown(stem(q))));
        var o = { label: [q] }, m = expandWord(q, { noStem: !!typed[q] || slang, exact: slang, typing: opt.typing && isLast, wide: opt.wide });
        var sc = scoreVocab(m, 1);
        m.forEach(function (v, t) { terms.push(t); });
        var syn = synOf(q);
        if (syn) syn.forEach(function (alt) { var s = scoreAlt(alt); if (s.size) terms.push.apply(terms, alt.replace(/=/g, '').split(' ')); merge(sc, s); });
        if (!sc.size && !known(q) && !isNum(q)) {
          // spojené slovo (turbošroub), pak překlep (shlelly → shelly), při psaní i začátek slova (zkousce… → zkousecka)
          var parts = splitCompound(q);
          if (parts) {
            var u1 = unitFor(parts[0]), u2 = unitFor(parts[1]);
            u1.sc.forEach(function (v, id) { var w2 = u2.sc.get(id); if (w2) sc.set(id, v + w2); });
            if (sc.size) { o.label = parts; parts.forEach(function (p) { if (!origOf[p]) origOf[p] = origOf[q] || q; }); }
          }
          var cands = sc.size ? [] : correct(q);
          if (!cands.length && !sc.size && isLast && q.length >= 5) cands = correct(q, true);
          cands.forEach(function (c) {
            var cs = synOf(c[0]), mult = Math.max(0.4, 0.62 - 0.08 * c[1]);
            var s = scoreVocab(cs && !exactKnown(c[0]) ? new Map() : expandWord(c[0], { exact: true }), mult);
            if (cs) cs.forEach(function (alt) { scoreAlt(alt).forEach(function (v, id) { v *= mult; if ((s.get(id) || 0) < v) s.set(id, v); }); });
            if (s.size) { merge(sc, s); corrected.push({ from: origOf[q] || q, to: c[0] }); terms.push(c[0]); if (cs) cs.forEach(function (alt) { terms.push.apply(terms, alt.replace(/=/g, '').split(' ')); }); }
          });
        }
        o.sc = sc;
        return o;
      }

      // Nic se nedomýšlí: když některé slovo nebo číslo nic nenajde, nebo žádný produkt nesplní všechna,
      // výsledek je prázdný. Širší hledání (jen slova, která něco najdou) se nabídne jako volba zákazníka.
      function none(missing, keepIdx) {
        var kwIdx = keepIdx.filter(function (x) { return !isNum(units[x].label.join(' ')); });
        var rest = label([].concat.apply([], keepIdx.map(function (x) { return units[x].label; }))).join(' '), restTotal = 0, restCats = [];
        if (rest && kwIdx.length && !noRest) { var rr = search(rest, 1, true); restTotal = rr.total; restCats = rr.cats || []; }
        return result([], limit, [], { missing: label(missing), rest: restTotal ? rest : '', restTotal: restTotal, restCats: restTotal ? restCats : [] });
      }
      var missing = [], keep = [];
      units.forEach(function (u, x) { if (u.sc.size) keep.push(x); else missing.push.apply(missing, u.label); });
      if (!exact.length && missing.length) return none(missing, keep);

      var acc = new Map();
      units.forEach(function (u) {
        u.sc.forEach(function (s, id) {
          var A = acc.get(id);
          if (!A) acc.set(id, A = { s: 0, n: 0, strong: 0 });
          A.s += s; A.n++;
          if (s >= 2.7) A.strong++;
        });
      });
      var need = Math.max(units.length, 1), pool = [];
      acc.forEach(function (A, id) { if (A.n === need) pool.push(id); });
      if (!pool.length && !exact.length) {
        // každé slovo něco najde, ale ne společně: nabídnout dotaz bez čísel/rozměrů (pokud nějaké jsou)
        var nums = [], wordIdx = [];
        units.forEach(function (u, x) { if (isNum(u.label.join(' '))) nums.push.apply(nums, u.label); else wordIdx.push(x); });
        return nums.length && wordIdx.length ? none(nums, wordIdx) : result([], limit, []);
      }
      // přesný kód (EAN, kód, objednací kód) má vždy přednost
      exact.forEach(function (id) { if (pool.indexOf(id) < 0) pool.push(id); if (!acc.has(id)) acc.set(id, { s: 0, n: need, strong: 0 }); });
      var joined = (qn.match(/[a-z0-9]+(?:-[a-z0-9]+)+/g) || []).map(function (c) { return c.replace(/-/g, ''); });
      var numTok = words.filter(function (w) { return isNum(w); });
      // Podstatné jméno výrobku bývá na začátku názvu („Jistič ABB…“, „Kabel CYKY-J…“, „Vrut konstrukční…“); příslušenství
      // a sady ho mají až dál („Kryt jističe“, „Štítek na kabely“, „Čepičky na Turbo šrouby“, „SADA … vruty“).
      // Slovo dotazu v prvních dvou slovech názvu (po výrobci) proto dostane bonus.
      // Shoda = stejné slovo, nebo stejný kmen a koncovka nejvýš 2 písmena (vruty ~ vrut, jističe ~ jističem), ne přídavné jméno
      // (pistole ≁ pistolová, šrouby ≁ šroubové).
      var qset = {}, qstem = {}, qwords = 0, qstemAll = {};
      words.forEach(function (w) {
        if (!/^[a-z]{3,}$/.test(w) || STOP[w] || manuWord[w]) return;      // značka (oez, abb) není název výrobku
        qset[w] = 1; qwords++; qstemAll[stem(w)] = 1;
        if (nounForm(w)) qstem[stem(w)] = 1;
      });
      terms.forEach(function (t) { if (/^[a-z]{3,}$/.test(t) && !qstemAll[stem(t)]) qset[t] = 1; }); // synonyma ano, tvary téhož slova ne (šroubové ≠ šroub)
      qset.__stem = qstem;
      // slova dotazu pro tvarovou shodu fráze (jen písmenná a číselná slova, bez spojek „do“, „na“ uvnitř zůstávají)
      var qww = qn.split(/[^a-z0-9]+/).filter(Boolean);
      if (!qww.length || qww.length > 6) qww = null;
      // Záměr dotazu: u obecného slovního dotazu (bez čísel a kódů) podíl skupin kategorií mezi nalezenými produkty.
      // Jen jemné pořadí mezi stejně relevantními výsledky (CAT_INTENT 1 ≪ rozdíl technické shody).
      var intent = null;
      if (!exact.length && units.length === 1 && words.length === 1 && /^[a-z]{3,}$/.test(words[0]) && !manuWord[words[0]] &&
          (post.has(words[0]) || stems.has(stem(words[0]))) && pool.length >= 4) {
        intent = new Map();
        pool.forEach(function (id) { var g = catGroup[items[id][6]]; intent.set(g, (intent.get(g) || 0) + 1); });
        intent.forEach(function (c, g) { intent.set(g, c / pool.length); });
      }
      var scored = pool.map(function (id) {
        var A = acc.get(id), it = items[id], s = A.s * (A.n / need), nm = names[id];
        // celý dotaz jako slova v názvu („shelly 1“ ≠ „shelly 1pm“); na začátku názvu víc – víceslovný i hned za výrobcem
        // („Den Braven Montážní pěna“ před „Soudal Studnařská montážní pěna“)
        var ph = phraseAt(nm, qn), multi = qww && qww.length > 1;
        if (ph >= 0) s += ph === 0 || (multi && ph === headWords(id).off) ? 2 : 1.5;
        else if (qww) {                                                    // i v jiném tvaru: „vruty do dřeva“ ~ „Vrut do dřeva“, „jističe“ ~ „Jistič…“
          ph = phraseForms(id, qww);
          if (ph >= 0) s += ph === 0 || (multi && ph === headWords(id).woff) ? 2 : 1.5;
        }
        if (intent) s += CAT_INTENT * (intent.get(catGroup[it[6]]) || 0); // obecný dotaz: převažující skupina kategorií (šrouby → Šrouby, ne plombovací šroub)
        if (need > 1 && A.strong === need) s += 1;                        // všechna slova přímo v názvu
        if (exact.indexOf(id) >= 0) s += 100;
        joined.forEach(function (j) { var p = post.get(j); if (p && p.ids.indexOf(id) >= 0) s += 1; }); // GEOS-L, CYKY-J, 221-413
        numTok.forEach(function (w) { var p = post.get(w); if (p && weightOf(p, id) >= 3) s += 0.5; }); // přesný model / rozměr v názvu
        if (qwords) s += (qwords === 1 ? HEAD_BONUS : HEAD_BONUS_MULTI) * headHit(id, qset);
        if (!qset.sada && !qset.sady && !qset.set && /^(sada|sady|set)$/.test(headWords(id).first)) s -= SET_PENALTY; // sada vrutů není vrut
        if (it[7]) s += STOCK_BONUS;                                         // skladem – jen při podobné relevanci
        if (intent && isTrifle(it, id)) s -= TRIFLE_PENALTY;                           // jen obecný dotaz: drobnost (štítek, zátka, dutinka…) až za běžné zboží; konkrétní dotaz (víc slov, rozměr, kód) beze změny
        var r = s;                                                           // shoda bez délky názvu (pro rozmanitost)
        s += 0.3 / (1 + nm.length / 40);
        return { id: id, s: s, r: r };
      }).sort(function (x, y) { return y.s - x.s || popOf(y.id) - popOf(x.id) || x.id - y.id; }); // shoda: dřív populárnější
      // Obecný dotaz (jedno známé slovo bez čísel a kódů – stejně jako záměr výše: „vruty“, „silikony“, „jističe“):
      // místo záplavy variant jednoho druhu různé druhy a kategorie, mezi rovnocennými napřed ty, které trh hledá
      // a zákazníci kupují. Konkrétní dotaz (víc slov, rozměr, kód, EAN, model, značka) zůstává čistě podle relevance.
      if (intent) scored = diversify(scored);
      var seenT = {};
      terms = words.concat(words.map(stem), terms).filter(function (t) { if (seenT[t]) return false; seenT[t] = 1; return true; });
      return result(scored, limit, terms, { corrected: corrected });
    }
    // Drobnost (3.6.1): levný kus (do TRIFLE_PRICE Kč za 1 ks) bez silné poptávky (popularita pod TRIFLE_POP; WAGO svorky, úhelníky mají 54–72), není varianta.
    // Štítky, zátky, dutinky, objímky, pojistky… zákazník většinou nehledá jako první; při podobné relevanci jsou až za běžným zbožím.
    // Postih je malý (menší než „skladem“ + hlava názvu), shoda dotazu, kód, EAN ani rozměr se kvůli němu nepřeskočí;
    // metrové zboží (kabely, 7 Kč/m) a cokoli s poptávkou se netýká.
    var TRIFLE_PRICE = 10, TRIFLE_PENALTY = 0.5, TRIFLE_POP = 50;
    function isTrifle(it, id) { return it[3] > 0 && it[3] < TRIFLE_PRICE && it[10] === 'ks' && !it[8] && popOf(id) < TRIFLE_POP; }
    var HEAD_BONUS = 2.5, HEAD_BONUS_MULTI = 0.5, STOCK_BONUS = 0.6, SET_PENALTY = 1.5, CAT_INTENT = 1, headCache = new Map();
    // Popularita (3.4.3): 0–99 na pozici 12 indexu (build-pop.mjs: poptávka na trhu + vlastní prodejnost, log. stupnice).
    // Konkrétní dotaz: rozhoduje jen při úplně stejném skóre (přesná shoda, rozměr ani kód se nikdy nepřeskočí).
    // Obecný dotaz: POP_DIV (nejvýš 99 × 0,0075 ≈ 0,74) při výběru pořadí v pásmu stejně relevantních (diversify).
    var POP_DIV = 0.0075;
    // Rozmanitost obecného dotazu: přeuspořádají se jen výsledky do DIV_TIER bodů od nejlepšího; každý další produkt
    // téže rodiny −DIV_FAM, téže kategorie jednou −DIV_CAT (hlavní kategorie se tak neodsune pod méně relevantní
    // okrajové – „jističe“ → Jističe, ne staré „SEZ jistic“). Zbytek beze změny.
    var DIV_TIER = 0.45, DIV_FAM = 0.6, DIV_CAT = 0.35, DIV_MAX = 60, famCache = new Map();
    function popOf(id) { var p = +items[id][12]; return p > 0 ? Math.min(p, 99) : 0; }
    // Rodina: stejný druh od stejného výrobce bez rozměrů, barvy a balení („Vrut konstrukční 6,0x80…“ = „… 5,0x70…“,
    // „Sanitární silikon 280 ml … bílá“ = „… šedá“): název do prvního slova s číslicí, bez výrobce a barev, max. 4 slova.
    // Je-li před rozměrem jen jedno slovo („Palubky 19/121/4000 A/B klasik smrk“, „OSB 2500/625/12 PD4“), doplní se slovy za ním.
    var FAM_COLOR = /^(?:bil[aeyi]?|cern[aeyi]?|sed[aeyi]?|hned[aeyi]|bezov|krem|slonov|kost|antracit|stribrn|zlat[aeyi]|cerven|modr[aeyi]|zelen|zlut|oranz|fialov|ruzov|transparent|pruhledn|matn|leskl|ledov|sampan|mechov|grafit|bronz|cihlov|tmav|svetl)/;
    function famOf(id) {
      var f = famCache.get(id);
      if (f !== undefined) return f;
      var it = items[id], mt = {}, out = [], more = [], ws = names[id].split(/[^a-z0-9]+/), cut = false;
      (norm(data.manus ? data.manus[it[4]] || '' : '').match(/[a-z0-9]+/g) || []).forEach(function (w) { mt[w] = 1; });
      for (var k = 0; k < ws.length; k++) {
        var w = ws[k];
        if (HAS_DIGIT.test(w)) { if (out.length) cut = true; continue; }    // rozměr / model: tady končí název druhu
        if (w.length < 2 || mt[w] || FAM_COLOR.test(w)) continue;
        (cut ? more : out).push(w);
      }
      if (out.length < 2) out = out.concat(more);
      f = it[4] + ':' + out.slice(0, 4).join(' ');
      famCache.set(id, f);
      return f;
    }
    // Pásmo = výsledky se stejnou shodou jako nejlepší (r bez délky názvu a popularity; rozdíl < DIV_TIER: slovo
    // na začátku názvu 0,5, skladem 0,6, hlava názvu 2,5 pásmo dělí). Postupný výběr (jako MMR): na každé místo
    // produkt s nejvyšším skóre + popularitou − postih za už vybrané z téže rodiny (za každý) a kategorie (jednou).
    // Prvních DIV_MAX míst (= „Zobrazit všechny“), zbytek pásma podle skóre a popularity, pak ostatní beze změny.
    function diversify(scored) {
      var topR = -Infinity, tier = [], rest = [];
      scored.forEach(function (x) { if (x.r > topR) topR = x.r; });
      scored.forEach(function (x) { (x.r >= topR - DIV_TIER ? tier : rest).push(x); });
      var k = tier.length;
      if (k < 3) return scored;
      tier = tier.map(function (x) { return { id: x.id, s: x.s, b: x.s + POP_DIV * popOf(x.id) }; });
      tier.sort(function (x, y) { return y.b - x.b || x.id - y.id; });
      // skupiny rodina × kategorie, uvnitř podle b; kandidátem je vždy jen první nevybraný ze skupiny
      var groups = [], gix = new Map();
      tier.forEach(function (x) {
        var f = famOf(x.id), c = items[x.id][6], key = f + '|' + c, g = gix.get(key);
        if (!g) { gix.set(key, g = { f: f, c: c, list: [], at: 0 }); groups.push(g); }
        g.list.push(x);
      });
      var nf = new Map(), nc = new Map(), out = [], picked = new Set(), n = Math.min(k, DIV_MAX);
      while (out.length < n) {
        var best = null, bd = -Infinity;
        for (var j = 0; j < groups.length; j++) {
          var g = groups[j];
          if (g.at >= g.list.length) continue;
          var x = g.list[g.at], d = x.b - DIV_FAM * (nf.get(g.f) || 0) - (nc.get(g.c) ? DIV_CAT : 0);
          if (d > bd || (d === bd && (x.b > best.x.b || (x.b === best.x.b && x.id < best.x.id)))) { bd = d; best = { g: g, x: x }; }
        }
        best.g.at++; out.push(best.x); picked.add(best.x.id);
        nf.set(best.g.f, (nf.get(best.g.f) || 0) + 1); nc.set(best.g.c, (nc.get(best.g.c) || 0) + 1);
      }
      tier.forEach(function (x) { if (!picked.has(x.id)) out.push(x); });
      return out.map(function (x) { return { id: x.id, s: x.s }; }).concat(rest);
    }
    // přídavné jméno (podle původního tvaru s diakritikou): Montážní, Sanitární, Natloukací, Vratový, Okenní…
    // ne podstatná jména na -í/-é: těsnění, příslušenství, napětí, relé, kování
    var ADJ = /(?:[ýáé]|í)$/, NOT_ADJ = /(?:[eě]ní|ání|ství|ctví|tí|čí|ří|[ií]sní|íní)$|^rel[eé]$/;
    function isAdj(w) { return ADJ.test(w) && !NOT_ADJ.test(w); }
    // Hlava názvu: první podstatné jméno po výrobci (přídavná jména před ním se přeskočí – „Sanitární silikon“,
    // „Natloukací hmoždinka“, „Okenní šroub“), další slovo za ním („Kryt jističe“) a přídavná jména před ním.
    function headWords(id) {
      var h = headCache.get(id);
      if (h) return h;
      var mn = items[id][4] != null && data.manus ? norm(data.manus[items[id][4]] || '').trim() : '';
      var mt = {};
      (mn.match(/[a-z0-9]+/g) || []).forEach(function (w) { mt[w] = 1; });             // značka v názvu (Jistič OEZ …) není název výrobku
      var ws = [], orig = [], raw = String(items[id][0]).toLowerCase().match(/[a-z\u00e0-\u017e][a-z0-9\u00e0-\u017e]*/g) || [];
      for (var k = 0; k < raw.length && ws.length < 5; k++) {
        var w = norm(raw[k]).replace(NON_ALNUM, '');
        if (w.length < 3 || mt[w] || !/^[a-z]+$/.test(w)) continue;          // řada/model s číslicemi (ACTI9, P6) není název výrobku
        ws.push(w); orig.push(raw[k]);
      }
      // kde v normalizovaném názvu začíná vlastní název (za výrobcem): „Den Braven Montážní pěna“ → „montazni pena“
      var nm = names[id], off = 0;
      while (mn && nm.lastIndexOf(mn, off) === off && !/[a-z0-9]/.test(nm[off + mn.length] || ' ')) {
        off += mn.length;
        while (off < nm.length && !/[a-z0-9]/.test(nm[off])) off++;
      }
      var woff = off ? nm.slice(0, off).split(/[^a-z0-9]+/).filter(Boolean).length : 0;
      var at = 0;
      while (at < ws.length - 1 && at < 2 && isAdj(orig[at])) at++;
      if (isAdj(orig[at])) at = 0;
      h = { first: ws[0] || '', head: ws[at] || '', next: ws[at + 1] || '', nextAdj: !!orig[at + 1] && isAdj(orig[at + 1]), pre: ws.slice(0, at), off: off, woff: woff };
      headCache.set(id, h);
      return h;
    }
    // tvar podstatného jména: kmen + koncovka nejvýš 2 písmena (jistič, jističe, jističem; ne jističový, šroubové, pistolová)
    function nounForm(w) { return w.length - stem(w).length <= 2; }
    function wordHit(w, qset) {
      if (!w) return false;
      if (qset[w]) return true;
      return !!qset.__stem[stem(w)] && nounForm(w);
    }
    // 1 = podstatné jméno názvu nebo jeho přídavné jméno („Chemická kotva“, „Vrut univerzální“ pro „chemické“, „univerzální“),
    // 0,5 = jiné slovo za ním („Kryt jističe“)
    function headHit(id, qset) {
      var h = headWords(id);
      if (wordHit(h.head, qset)) return 1;
      for (var k = 0; k < h.pre.length; k++) if (wordHit(h.pre[k], qset)) return 1;
      if (wordHit(h.next, qset)) return h.nextAdj ? 1 : 0.5;
      return 0;
    }
    // stejné slovo, nebo tvar téhož podstatného jména: vruty ~ vrut, jističe ~ jistič, ne šroubové ~ šroub
    function sameForm(a, b) {
      if (a === b) return true;
      if (a.length < 3 || b.length < 3 || Math.abs(a.length - b.length) > 2 || a.slice(0, 3) !== b.slice(0, 3)) return false;
      if (!/^[a-z]+$/.test(a) || !/^[a-z]+$/.test(b)) return false;
      return stem(a) === stem(b) && nounForm(a) && nounForm(b);
    }
    // fráze v jiném tvaru se počítá, jen když obsahuje podstatné jméno názvu („Vrut do dřeva“, „Jistič…“),
    // ne v přívlastku příslušenství („Pistole na PUR pěny“ ≠ „pur pěna“)
    function phraseForms(id, qw) {
      var nw = names[id].split(/[^a-z0-9]+/), hd = headWords(id).head;
      if (nw[0] === '') nw.shift();
      for (var i = 0; i + qw.length <= nw.length; i++) {
        var ok = true, hasHead = false;
        for (var j = 0; ok && j < qw.length; j++) { ok = sameForm(nw[i + j], qw[j]); if (nw[i + j] === hd) hasHead = true; }
        if (ok && hasHead) return i;
      }
      return -1;
    }
    function phraseAt(nm, q) {
      for (var at = nm.indexOf(q); at >= 0; at = nm.indexOf(q, at + 1)) {
        if ((at === 0 || !/[a-z0-9]/.test(nm[at - 1])) && !/[a-z0-9]/.test(nm[at + q.length] || '')) return at;
      }
      return -1;
    }
    function weightOf(p, id) { var lo = 0, hi = p.ids.length - 1; while (lo <= hi) { var m = (lo + hi) >> 1; if (p.ids[m] === id) return p.w[m] * 0.1; if (p.ids[m] < id) lo = m + 1; else hi = m - 1; } return 0; }

    // v3.1: záložní varianty dotazu, jen když původní dotaz nic nenašel (wago221 → wago 221, vrty → vruty, VR_2425 → VR 2425)
    var TYPO = { vrty: 'vruty', vruti: 'vruty', hmozdinki: 'hmozdinky', silikom: 'silikon' };
    function altQueries(q) {
      var out = [], a;
      a = q.replace(/([a-zA-Z]{2,})(\d)/g, '$1 $2').replace(/(\d)([a-zA-Z]{3,})/g, '$1 $2');
      if (a !== q) out.push(a);
      a = q.replace(/[_]+/g, ' ');
      if (a !== q) out.push(a);
      // značení žil: 4G1,5 ↔ 4Gx1,5 (G = se zeleno-žlutým vodičem); 3Cx2,5 / 3Jx2,5 → 3x2,5 + písmeno (CYKY-J 3x2,5 (C))
      a = q.replace(/(^|[^A-Za-z0-9.,])(\d{1,2}) ?([Gg]) ?(?=\d)/g, '$1$2$3x');
      if (a !== q) out.push(a);
      a = q.replace(/(^|[^A-Za-z0-9.,])(\d{1,2}) ?([Gg]) ?[xX×*] ?(?=\d)/g, '$1$2$3');
      if (a !== q) out.push(a);
      a = q.replace(/(^|[^A-Za-z0-9.,])(\d{1,2}) ?([CcDdJjOo]) ?[xX×*] ?(\d[\d.,+]*)/g, function (all, pre, n, l, d) { return pre + n + 'x' + d + ' ' + l; });
      if (a !== q) out.push(a);
      // počet pólů zapsaný jako fáze: „jistič 3f b16“ → 3p (jen jako záloha, když původní dotaz nic nenajde)
      a = q.replace(/(^|\s)([1-4]) ?[fF](?=\s|$)/g, '$1$2p');
      if (a !== q) out.push(a);
      // J-Y(St)Y → J-Y/St/Y (jen závorka uvnitř označení, ne „kabel … (J)“)
      a = q.replace(/([A-Za-z0-9])\s?\(([A-Za-z]{1,3})\)\s?([A-Za-z0-9])/g, '$1/$2/$3');
      if (a !== q) out.push(a);
      a = q.replace(/[A-Za-z\u00C0-\u017F]+/g, function (w) { var k = norm(w); return TYPO[k] || w; });
      if (a !== q) out.push(a);
      return out;
    }
    var PURPOSE = (cfg.purpose || []).map(function (p) { try { return { re: new RegExp(p.re), q: p.q, note: p.note }; } catch (e) { return null; } }).filter(Boolean);
    var MAX_QUERY = 200; // delší vstup (vložený text) se zkrátí – hledání zůstane rychlé
    function searchFB(query, limit, noRest, filter) {
      FILTER = filter && typeof filter === 'object' ? filter : null;
      try { return searchFB0(String(query == null ? '' : query).slice(0, MAX_QUERY), limit, noRest); } finally { FILTER = null; }
    }
    function searchFB0(query, limit, noRest) {
      var qn = norm(query).replace(/[^a-z0-9.\/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
      for (var p = 0; p < PURPOSE.length; p++) {
        if (!PURPOSE[p].re.test(qn)) continue;
        var rp = search(PURPOSE[p].q, limit, noRest);
        if (rp && rp.total) { rp.purpose = { q: PURPOSE[p].q, note: PURPOSE[p].note }; return rp; }
      }
      var r = search(query, limit, noRest);
      if (r && r.total) return r;
      // poslední slovo se ještě píše: „shelly 1p“ → doplnit i známé slovo (1p → 1pm), jen když jinak nic
      var rt = search(query, limit, noRest, { typing: true });
      if (rt && rt.total) return rt;
      // pořád nic: známá slova i jako začátek delších („flexi nástavec“ → flexibilní), čísla dál přesně
      var rw = search(query, limit, noRest, { typing: true, wide: true });
      if (rw && rw.total) return rw;
      // Množství v dotazu („250 ks vrut 5x60“, „vrut 5x60 200 ks“, „20× osb 18“) se bez úpravy hledá jako
      // rozměr a nic nenajde. Pak se zkusí dotaz bez množství. Jen tehdy: „prodlužovačka 5 m“ nebo
      // „3m páska“ něco najdou a zůstanou beze změny (5 m je tu délka výrobku, 3M značka).
      var qty = parseQty(query);
      if (qty.q && qty.query) {
        var rq = search(qty.query, limit, noRest);
        if (rq && rq.total) return rq;
      }
      var alts = altQueries(query);
      for (var k = 0; k < alts.length; k++) {
        var r2 = search(alts[k], limit, noRest);
        if (r2 && r2.total) return r2;
      }
      return r;
    }
    // často hledané dotazy z indexu (build-pop.mjs) – jen krátké texty, nic jiného se z nich nečte
    var popular = (Array.isArray(data.popular) ? data.popular : []).filter(function (q) { return typeof q === 'string' && q.length > 1 && q.length <= 40; }).slice(0, 8);
    return { search: searchFB, size: items.length, vocabSize: vocab.length, popular: popular };
  }

  if (typeof window === 'undefined') {
    module.exports = { createEngine: createEngine, norm: norm, tokens: tokens, stem: stem, dl: dl, parseQty: parseQty, unitLabel: unitLabel, VERSION: VERSION, CONFIG: CONFIG };
    return;
  }

  // ===== ZAPNUTÍ (testovací režim) =====
  var flag = false, p = new URLSearchParams(location.search).get(CONFIG.testParam);
  try {
    if (p === 'test') localStorage.setItem(CONFIG.testParam, '1');
    if (p === 'off') localStorage.removeItem(CONFIG.testParam);
    flag = localStorage.getItem(CONFIG.testParam) === '1';
  } catch (e) { flag = p === 'test'; }
  if (CONFIG.mode !== 'all' && !flag) return;
  // vloženo dvakrát → nic; výjimka: zkušební verze, kterou zapnul kanál vydání (channel.js, ?psearch3=next)
  var isNext = !!(script && /search-v3-next\.js/.test(script.src || ''));
  if (window.__psearch3 && !(isNext && window.__psearch3 === 'next')) return;
  window.__psearch3 = true;

  var INDEX_URL = CONFIG.indexUrl || (script && script.src ? script.src.replace(/search(-v\d+)?(-next|-\d+\.\d+\.\d+)?\.js(\?.*)?$/, 'index.json') : 'index.json');

  // ===== VZHLED =====
  var A = CONFIG.accent;
  var css = '' +
    'html.psearch-on ' + CONFIG.hideSelector.split(',').join(',html.psearch-on ') + '{display:none!important}' +
    '#psearch3{position:fixed;z-index:100000010;background:#fff;color:#23272b;border:1px solid #d9dce0;border-radius:12px;' +
    'box-shadow:0 14px 28px rgba(31,33,37,.14);overscroll-behavior:contain;overflow-y:auto;font:inherit;font-size:14px;line-height:1.35;display:none}' +
    // 3.4.4: panel pod polem v hlavičce navazuje na pole (oranžový rámeček, dolní rohy 12 px); pole má při otevřeném panelu dolní rohy rovné
    '#psearch3.ps-att{border:1.5px solid #f2800f;border-top-width:0;border-radius:0 0 12px 12px}' +
    '#header #formSearchForm .search-input[aria-expanded=true]{border-bottom-left-radius:0!important;border-bottom-right-radius:0!important}' +
    '@media (max-width:767px){#header #formSearchForm .search-input[aria-expanded=true]~.btn{border-bottom-right-radius:0!important}}' +
    '#psearch3 a{color:inherit;text-decoration:none}' +
    '#psearch3 .ps-item{display:grid;grid-template-columns:48px 1fr auto;gap:12px;align-items:center;padding:8px 12px;border-left:3px solid transparent}' +
    '#psearch3 .ps-item.on,#psearch3 .ps-item:hover{background:#fff6ec;border-left-color:' + A + '}' +
    '#psearch3 .ps-img,#psearch-page .ps-img{width:48px;height:48px;object-fit:contain;background:#f4f5f6;border-radius:4px}' +
    '#psearch3 .ps-name{font-weight:500;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}' +
    '#psearch3 .ps-name b{font-weight:700;box-shadow:inset 0 -2px 0 ' + A + '}' +
    '#psearch3 .ps-meta{color:#6b7177;font-size:12px;margin-top:2px}' +
    '#psearch3 .ps-meta span+span:before{content:", "}' +
    '#psearch3 .ps-price{font-weight:700;white-space:nowrap;text-align:right}' +
    '#psearch3 .ps-ask,#psearch-page .ps-ask{font-weight:500;color:#555}' +
    '#psearch3 .ps-stock,#psearch-page .ps-stock{display:block;color:#2e7d32;font-weight:500;font-size:12px}' +
    '#psearch3 .ps-unit,#psearch-page .ps-unit{display:block;color:#6b7177;font-weight:400;font-size:12px;white-space:nowrap}' +
    '#psearch3 .ps-all{display:block;width:100%;padding:11px 12px;border:0;border-top:1px solid #eceef0;background:#f7f8f9;' +
    'font:inherit;font-weight:600;color:#23272b;text-align:left;cursor:pointer}' +
    '#psearch3 .ps-all.on,#psearch3 .ps-all:hover{background:' + A + ';color:#fff}' +
    '#psearch3 .ps-msg{padding:14px 12px;color:#6b7177}' +
    '#psearch3 .ps-note,#psearch-page .ps-note{padding:8px 12px;background:#fff6ec;color:#5b4a33;font-size:13px;border-bottom:1px solid #f3dcc0}' +
    '#psearch3 .ps-cats,#psearch-page .ps-cats{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;border-top:1px solid #eceef0}' +
    '#psearch-page .ps-cats{padding:0 0 12px;border:0}' +
    '#psearch3 .ps-cl,#psearch-page .ps-cl{color:#6b7177;font-size:12px;margin-right:2px}' +
    '#psearch3 .ps-cat,#psearch-page .ps-cat{display:inline-block;padding:5px 10px;border:1px solid #d9dce0;border-radius:14px;font-size:13px;line-height:1.3;color:#23272b;background:#fff;text-decoration:none}' +
    '#psearch3 .ps-cat.on,#psearch3 .ps-cat:hover,#psearch-page .ps-cat:hover{border-color:' + A + ';background:#fff6ec}' +
    '#psearch3 button.ps-cat{font-family:inherit;cursor:pointer}' +
    '#psearch3 .ps-h{padding:10px 12px 4px;color:#6b7177;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.03em}' +
    '#psearch3 .ps-hrow{display:flex;align-items:stretch}' +
    '#psearch3 .ps-hrow .ps-all{border-top:0;background:#fff;font-weight:400;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:9px 12px}' +
    '#psearch3 .ps-hrow .ps-all.on,#psearch3 .ps-hrow .ps-all:hover{background:#fff6ec;color:#23272b}' +
    '#psearch3 .ps-x{flex:0 0 40px;border:0;background:none;color:#6b7177;font-size:18px;line-height:1;cursor:pointer}' +
    '#psearch3 .ps-x:hover{color:#23272b;background:#f4f5f6}' +
    '#psearch3 .ps-clear{display:block;width:100%;padding:9px 12px;border:0;border-top:1px solid #eceef0;background:#f7f8f9;font:inherit;font-size:13px;color:#6b7177;text-align:left;cursor:pointer}' +
    '#psearch3 .ps-clear.on,#psearch3 .ps-clear:hover{color:#23272b;background:#eceef0}' +
    '.psearch-matlink-note{margin:14px 0 0;padding:12px 16px;background:#fff7ef;border-left:4px solid ' + A + ';border-radius:5px}' +
    '.psearch-matlink-note a{font-weight:700}' +
    '#psearch3 .ps-mat{display:block;width:100%;padding:10px 12px;border:0;border-top:1px solid #eceef0;background:#fff;font:inherit;font-size:13px;color:#23272b;text-align:left;cursor:pointer}' +
    '#psearch3 .ps-mat b{color:' + A + '}' +
    '#psearch3 .ps-mat.on,#psearch3 .ps-mat:hover{background:#fff6ec}' +
    '.ps-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    '#psearch-page .ps-filt{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:0 0 12px;font-size:14px}' +
    '#psearch-page .ps-filt label{display:inline-flex;gap:6px;align-items:center;cursor:pointer}' +
    '#psearch-page .ps-filt select{font:inherit;padding:4px 6px;max-width:260px}' +
    '#psearch-page{margin:0 0 28px}' +
    '#psearch-page h4{margin:0 0 12px}' +
    '#psearch-page .ps-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}' +
    '#psearch-page .ps-card{display:grid;grid-template-columns:48px 1fr;gap:10px;align-items:start;padding:10px;border:1px solid #e3e6e9;border-radius:6px;color:#23272b;text-decoration:none;background:#fff}' +
    '#psearch-page .ps-card:hover{border-color:' + A + '}' +
    '#psearch-page .ps-card .ps-name{font-weight:500;font-size:14px;line-height:1.3}' +
    '#psearch-page .ps-card .ps-price{font-weight:700;margin-top:4px}' +
    '#psearch-page .ps-more{margin-top:12px;padding:10px 16px;border:1px solid ' + A + ';background:#fff;color:#23272b;font:inherit;font-weight:600;border-radius:4px;cursor:pointer}' +
    '#psearch-page .ps-note{margin-bottom:12px;border-radius:4px;border:1px solid #f3dcc0}' +
    '#psearch-page .ps-note a{color:inherit;font-weight:600;text-decoration:underline}' +
    '#psearch-page a.ps-card,#psearch-page a.ps-card *{text-decoration:none!important}' +
    '#psearch-page .ps-card .ps-name,#psearch-page .ps-card .ps-price{display:block}' +
    // 3.5.0: množství + košík u výsledku. Řádek = odkaz na produkt + ovládání vedle něj (ovládání nesmí být uvnitř odkazu)
    '#psearch3 .ps-row{display:flex;flex-wrap:wrap;align-items:center}' +
    '#psearch3 .ps-row .ps-item{flex:1 1 0;min-width:0}' +
    '#psearch3 .ps-row{border-left:3px solid transparent}#psearch3 .ps-row .ps-item,#psearch3 .ps-row .ps-item.on,#psearch3 .ps-row .ps-item:hover{border-left:0;background:none}' +
    '#psearch3 .ps-row:hover,#psearch3 .ps-row.on,#psearch3 .ps-row:focus-within{background:#fff6ec;border-left-color:' + A + '}' +
    '#psearch3 .ps-buy{flex:none;align-self:stretch;display:flex;align-items:center;gap:6px;padding:0 12px 0 4px}' +
    '#psearch3 .ps-q{box-sizing:border-box;width:54px;height:38px;margin:0;padding:0 4px;border:1px solid #cfd3d7;border-radius:8px;background:#fff;color:#23272b;font:inherit;font-size:14px;text-align:center;box-shadow:none}' +
    '#psearch3 .ps-q:focus{outline:0;border-color:' + A + ';box-shadow:0 0 0 3px rgba(242,128,15,.18)}' +
    '#psearch3 .ps-add{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;width:42px;height:38px;margin:0;padding:0;border:0;border-radius:8px;' +
    'background:#f2800f;color:#1a1d20;font:inherit;font-size:14px;font-weight:600;line-height:1;cursor:pointer;white-space:nowrap}' +
    '#psearch3 .ps-add:hover{background:#d96f08}#psearch3 .ps-add:focus-visible{outline:3px solid #1a1d20;outline-offset:1px}' +
    '#psearch3 .ps-add svg{width:20px;height:20px;flex:none}' +
    '#psearch3 .ps-add span{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    '#psearch3 .ps-add:disabled{cursor:default;opacity:.65}' +
    '#psearch3 .ps-add.ok{background:#2e7d32;color:#fff;opacity:1}' +
    '#psearch3 .ps-bmsg{flex:0 0 100%;box-sizing:border-box;padding:0 12px 8px 62px;font-size:12px;line-height:1.35;color:#8a3b00}' +
    '#psearch3 .ps-bmsg:empty{display:none}' +
    '#psearch3 .ps-bmsg a{color:inherit;text-decoration:underline}' +
    '#psearch3 .ps-bmsg.okm{color:#2e7d32}' +
    '@media (max-width:600px){#psearch3 .ps-item{grid-template-columns:44px 1fr auto;gap:10px}#psearch3 .ps-img{width:44px;height:44px}' +
    // mobil: jen ikona košíku (jako Haspl) vpravo pod cenou, hláška vlevo ve stejném řádku; pole 16 px (iOS jinak přiblíží stránku)
    '#psearch3 .ps-row .ps-item{flex:0 0 100%;padding-bottom:2px}' +
    '#psearch3 .ps-buy{order:2;flex:none;margin-left:auto;padding:0 12px 8px 0}' +
    '#psearch3 .ps-bmsg{order:1;flex:1 1 0;min-width:0;padding:0 8px 8px 62px}' +
    '#psearch3 .ps-q{width:56px;height:44px;font-size:16px}#psearch3 .ps-add{width:52px;height:44px}' +
'#psearch3 .ps-cat{padding:7px 12px}#psearch3 .ps-x{flex-basis:48px}' +
    '#psearch-page .ps-grid{grid-template-columns:1fr}}';
  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  var panel = document.createElement('div');
  panel.id = 'psearch3';
  panel.setAttribute('data-version', VERSION);
  panel.setAttribute('role', 'listbox');
  panel.setAttribute('aria-label', 'Návrhy vyhledávání');
  var live = document.createElement('div'); // hlášení pro čtečky obrazovky (počet výsledků)
  live.className = 'ps-sr';
  live.setAttribute('aria-live', 'polite');

  // ===== NAČTENÍ INDEXU =====
  // Od 3.4 se index stáhne, rozparsuje a zaindexuje ve Web Workeru: hlavní vlákno stránky zůstane volné
  // (psaní, posouvání, klikání) i na pomalém mobilu. Worker načte tentýž soubor (z cache prohlížeče) a odpovídá
  // na dotazy. Když worker nejde (CSP, starý prohlížeč, chyba), běží vše jako dřív v hlavním vlákně.
  // Rozhraní pro zbytek kódu je vždy asynchronní: ask(dotaz, limit) → Promise s výsledkem.
  var enginePromise = null, engine = null;
  function engineCfg() {
    var c = {};
    for (var k in CONFIG) if (typeof CONFIG[k] !== 'function') c[k] = CONFIG[k];
    return JSON.parse(JSON.stringify(c));
  }
  function fetchIndex(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }
  function mainEngine() {
    return fetchIndex(INDEX_URL).then(function (d) {
      var e = createEngine(d, CONFIG);
      return { ask: function (q, limit, noRest, filter) { return Promise.resolve(e.search(q, limit, noRest, filter)); }, size: e.size, popular: e.popular, mode: 'main' };
    });
  }
  // kód workeru: stejný soubor jako tento skript + tato funkce (předá se jako text)
  function workerMain(v3) {
    var eng = null;
    self.onmessage = function (ev) {
      var m = ev.data || {};
      if (m.t === 'init') {
        fetch(m.url).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(function (d) {
          eng = v3.createEngine(d, m.cfg);
          self.postMessage({ t: 'ready', size: eng.size, popular: eng.popular });
        }).catch(function (e) { self.postMessage({ t: 'fail', e: String(e && e.message || e) }); });
      } else if (m.t === 'q') {
        var res = null;
        try { res = eng ? eng.search(m.q, m.limit, m.noRest, m.filter) : null; } catch (e) { res = null; }
        self.postMessage({ t: 'r', id: m.id, res: res });
      }
    };
  }
  function workerEngine() {
    return new Promise(function (resolve, reject) {
      var src = 'var module={exports:{}};importScripts(' + JSON.stringify(script.src) + ');(' + workerMain.toString() + ')(module.exports);';
      var blobUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      var w = new Worker(blobUrl), seq = 0, waiting = {}, ready = false;
      function fail(e) {
        if (ready) {
          // worker spadl až za běhu → rozpracované dotazy vrátí chybu, příště se použije hlavní vlákno
          for (var id in waiting) waiting[id][1](e);
          waiting = {};
          enginePromise = null; engine = null; useWorker = false;
        } else reject(e);
        try { w.terminate(); } catch (x) {}
      }
      w.onerror = function (ev) { if (ev && ev.preventDefault) ev.preventDefault(); fail(new Error('worker: ' + (ev && ev.message || 'chyba'))); };
      w.onmessage = function (ev) {
        var m = ev.data || {};
        if (m.t === 'ready') {
          ready = true;
          URL.revokeObjectURL(blobUrl);
          resolve({
            ask: function (q, limit, noRest, filter) {
              return new Promise(function (ok, ko) {
                var id = ++seq;
                waiting[id] = [ok, ko];
                w.postMessage({ t: 'q', id: id, q: q, limit: limit, noRest: noRest, filter: filter || null });
              });
            },
            size: m.size, popular: m.popular || [], mode: 'worker'
          });
        } else if (m.t === 'fail') {
          // index se nestáhl / nezpracoval → stejná chyba by byla i v hlavním vlákně
          URL.revokeObjectURL(blobUrl);
          var e = new Error(m.e); e.index = true; reject(e);
          w.terminate();
        } else if (m.t === 'r') {
          var p = waiting[m.id];
          if (!p) return;
          delete waiting[m.id];
          if (m.res) p[0](m.res); else p[1](new Error('worker: dotaz selhal'));
        }
      };
      w.postMessage({ t: 'init', url: new URL(INDEX_URL, location.href).href, cfg: engineCfg() });
    });
  }
  var useWorker = CONFIG.worker !== false && typeof Worker === 'function' && typeof Blob === 'function' &&
    !!(window.URL && URL.createObjectURL) && !!(script && /^https?:/.test(script.src || ''));
  function load() {
    if (!enginePromise) {
      var p;
      if (useWorker) {
        try { p = workerEngine(); } catch (e) { p = Promise.reject(e); }
        p = p.catch(function (e) {
          if (e && e.index) throw e;
          useWorker = false; // worker nejde spustit → hlavní vlákno (jako do 3.3)
          return mainEngine();
        });
      } else p = mainEngine();
      enginePromise = p.then(function (e) {
        engine = e;
        window.__psearch3Engine = e.mode; // diagnostika: 'worker' / 'main'
        document.documentElement.classList.add('psearch-on');
        return engine;
      }).catch(function (e) {
        enginePromise = null; // při chybě zůstane původní vyhledávání Shoptetu
        if (window.console) console.warn('psearch: index se nenačetl', e);
        throw e;
      });
    }
    return enginePromise;
  }
  function ask(q, limit, noRest, filter) { return load().then(function (e) { return e.ask(q, limit, noRest, filter); }); }

  // ===== MĚŘENÍ (GA4) =====
  // Do analytiky nikdy osobní údaje: e-mail a telefon vložený do vyhledávání se nahradí, text se zkrátí.
  function cleanTerm(v) {
    return String(v == null ? '' : v).slice(0, 100)
      .replace(/[^\s@]+@[^\s@]+/g, '[email]')
      .replace(/\+\d[\d ]{8,15}\d/g, '[tel]')
      .replace(/(^|[^\d])\d{3} \d{3} \d{3}(?![\d])/g, '$1[tel]');
  }
  // Kam událost poslat. Shoptet zapojuje GA4 jako skupinu: gtag('config', 'G-…', {groups: 'GA4'}) a své události
  // posílá se send_to: 'GA4' (shoptet.config.googleAnalytics.route.ga4). Událost bez send_to jde jen do výchozí
  // skupiny (tam je Google Ads), do GA4 nedorazí – ověřeno 17. 12. 2026: za 7 dní 0 událostí naseptavac_* v GA4.
  function gaRoute() {
    if (CONFIG.gaSendTo) return CONFIG.gaSendTo;
    try {
      var ga = window.shoptet && window.shoptet.config && window.shoptet.config.googleAnalytics;
      if (ga && ga.route && typeof ga.route.ga4 === 'string' && ga.route.ga4 && ga.isGa4Enabled !== false) return ga.route.ga4;
      var dl = window.dataLayer || [];
      for (var i = 0; i < dl.length; i++) {
        var c = dl[i];
        if (c && c[0] === 'config' && /^G-[A-Z0-9]+$/.test(c[1])) return c[1];
      }
    } catch (e) {}
    return '';
  }
  function track(name, params) {
    params = params || {};
    for (var k in params) if (typeof params[k] === 'string') params[k] = cleanTerm(params[k]);
    try {
      if (typeof window.gtag === 'function') {
        var to = gaRoute();
        window.gtag('event', name, to ? Object.assign({ send_to: to }, params) : params);
      } else (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name }, params));
    } catch (e) {}
  }

  // ===== UI =====
  var activeInput = null, results = [], cursor = -1, lastQuery = '', shut = 0, idleTimer = null, lastTracked = '', lastTotal = 0, lastMissing = '', lastCorrected = '', lastPurpose = '';
  var lastCats = [], hist = null, pasted = '';
  var fmt = function (n) {
    if (n == null) return '';
    return new Intl.NumberFormat('cs-CZ', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n) + ' Kč';
  };
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // jen http(s) odkazy (index, historie); javascript: a jiné schéma se nevykreslí
  function safeUrl(u) { return typeof u === 'string' && /^https?:\/\/[^\s"'<>]+$/.test(u) && u.length < 600; }

  // ===== HISTORIE (jen v tomto prohlížeči) =====
  var HKEY = 'psearch3.hist';
  function histAllowed() {
    if (!CONFIG.history) return false;
    try {
      var sh = window.shoptet, c = sh && sh.consent;
      if (c && typeof c.isAccepted === 'function') return !!c.isAccepted((sh.config && sh.config.cookiesConsentOptPersonalisation) || 'personalisation');
    } catch (e) {}
    return false; // souhlas nejde ověřit → nic neukládat
  }
  function histEmpty() { return { q: [], p: [] }; }
  function histRead() {
    if (!histAllowed()) { histDrop(); return histEmpty(); }
    var h = null, now = Date.now(), ttl = CONFIG.historyDays * 864e5, max = CONFIG.historyMax;
    try { h = JSON.parse(localStorage.getItem(HKEY) || 'null'); } catch (e) { h = null; } // zablokované úložiště, poškozená data
    if (!h || h.v !== 1) return histEmpty();
    function fresh(list, at) {
      return (Array.isArray(list) ? list : []).filter(function (x) {
        return Array.isArray(x) && typeof x[0] === 'string' && x[0] && typeof x[at] === 'number' && now - x[at] < ttl && x[at] < now + 864e5;
      }).slice(0, max);
    }
    return { q: fresh(h.q, 1), p: fresh(h.p, 2).filter(function (x) { return safeUrl(x[1]); }) };
  }
  function histSave(h) {
    try {
      if (!h.q.length && !h.p.length) localStorage.removeItem(HKEY);
      else localStorage.setItem(HKEY, JSON.stringify({ v: 1, q: h.q, p: h.p }));
    } catch (e) {}
  }
  function histDrop() { try { if (localStorage.getItem(HKEY) != null) localStorage.removeItem(HKEY); } catch (e) {} }
  function histQuery(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (q.length < CONFIG.minChars || /@|\+\d{6}|\d{3} \d{3} \d{3}/.test(q) || !histAllowed()) return; // e-mail, telefon se neukládá
    var h = histRead(), k = norm(q).trim();
    h.q = [[q, Date.now()]].concat(h.q.filter(function (x) { return norm(x[0]).trim() !== k; })).slice(0, CONFIG.historyMax);
    histSave(h);
  }
  function histProduct(it) {
    if (!it || !safeUrl(it.url) || !histAllowed()) return;
    var h = histRead();                       // jen název a adresa – žádná cena ani skladovost
    h.p = [[String(it.name).slice(0, 140), it.url, Date.now()]].concat(h.p.filter(function (x) { return x[1] !== it.url; })).slice(0, CONFIG.historyMax);
    histSave(h);
  }
  function highlight(name, terms) {
    return name.split(/(\s+)/).map(function (w) {
      var n = norm(w).replace(/[^a-z0-9.x\/]/g, '').replace(/\.0+(?=[x\/]|$)/g, '');
      var hit = n && terms.some(function (t) { return t.length >= 2 && (n.lastIndexOf(t, 0) === 0 || stem(n) === t); });
      return hit ? '<b>' + esc(w) + '</b>' : esc(w);
    }).join('');
  }
  function priceHtml(it) {
    if (it.price == null || !(it.price > 0)) return '<span class="ps-ask">Na dotaz</span>'; // cena není veřejná / není u produktu
    var u = unitLabel(it.unit, it.pack); // „/ bal (1000 ks)“ jen když jednotku index zná
    return (it.from ? 'od ' : '') + fmt(it.price) + (u ? '<span class="ps-unit">' + esc(u) + '</span>' : '');
  }

  function place() {
    if (!activeInput) return;
    var r = activeInput.getBoundingClientRect(), vw = document.documentElement.clientWidth || window.innerWidth;
    // pole v hlavičce (#formSearchForm): panel těsně pod ním; na mobilu stejně široký jako pole, jinde min. 380 px
    var att = !!(activeInput.closest && activeInput.closest('#formSearchForm'));
    panel.classList.toggle('ps-att', att);
    var w = Math.min(Math.max(r.width, 380), vw - 16);
    if (att && vw < 768) w = r.width;
    var left = att && vw < 768 ? r.left : Math.min(Math.max(8, r.left), vw - w - 8);
    var top = r.bottom + (att ? 0 : 6);
    // mobil: klávesnice zmenšuje jen vizuální viewport (iOS, Chrome Android 108+), window.innerHeight zůstává plná →
    // panel by končil pod klávesnicí a tlačítko „Zobrazit všechny výsledky“ by nebylo vidět
    var vv = window.visualViewport, bottom = vv && vv.height ? vv.offsetTop + vv.height : window.innerHeight;
    panel.style.width = w + 'px';
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
    panel.style.maxHeight = Math.max(200, bottom - top - 12) + 'px';
  }
  function open() {
    if (!panel.parentNode) { document.body.appendChild(panel); document.body.appendChild(live); }
    panel.style.display = 'block';
    if (activeInput) activeInput.setAttribute('aria-expanded', 'true');
    place();
  }
  function close() {
    shut++;                                            // odpověď na dotaz odeslaný před zavřením se už nevykreslí
    panel.style.display = 'none'; cursor = -1; expanded = false;
    if (activeInput) { activeInput.setAttribute('aria-expanded', 'false'); activeInput.removeAttribute('aria-activedescendant'); }
  }
  function say(t) { live.textContent = t; }
  // odkazy na kategorie (ověřené adresy z indexu); u nulového výsledku jen jako alternativa s jasným popiskem
  function catsHtml(cats, label) {
    cats = (cats || []).filter(function (c) { return c && c.name && safeUrl(c.url); });
    lastCats = cats;
    if (!cats.length) return '';
    return '<div class="ps-cats"><span class="ps-cl">' + label + '</span>' + cats.map(function (c, i) {
      return '<a class="ps-cat" role="option" data-i="c' + i + '" href="' + esc(c.url) + '">' + esc(c.name) + '</a>';
    }).join('') + '</div>';
  }
  var MAT_BTN = '<button type="button" class="ps-mat" role="option" data-i="mat"><b>Seznam materiálu</b> – vložte více položek najednou (z Excelu, e-mailu)</button>';
  // Často hledané (3.4.3): jedna řada štítků jako kategorie; bez dotazů, které už jsou v historii
  var lastPop = [];
  function popularHtml(max) {
    var seen = {};
    hist.q.forEach(function (x) { seen[norm(x[0]).trim()] = 1; });
    lastPop = (engine && engine.popular || []).filter(function (q) { return !seen[norm(q).trim()]; }).slice(0, max || 0);
    return lastPop.length ? '<div class="ps-cats ps-pop"><span class="ps-cl">Často hledané:</span>' + lastPop.map(function (q, i) {
      return '<button type="button" class="ps-cat" role="option" data-i="o' + i + '">' + esc(q) + '</button>';
    }).join('') + '</div>' : '';
  }
  function renderHistory() {
    hist = histRead();
    results = []; cursor = -1; restQuery = ''; lastCats = []; lastPop = [];
    if (!hist.q.length && !hist.p.length) {
      if (!engine) return close();                         // nabídky, jen když je vyhledávání připravené
      var empty = popularHtml(CONFIG.popular) + (CONFIG.material ? MAT_BTN : '');
      if (!empty) return close();
      panel.innerHTML = empty;
      return open();
    }
    var html = '';
    if (hist.q.length) html += '<div class="ps-h">Nedávná hledání</div>' + hist.q.map(function (x, i) {
      return '<div class="ps-hrow"><button type="button" class="ps-all" role="option" data-i="h' + i + '">' + esc(x[0]) + '</button>' +
        '<button type="button" class="ps-x" tabindex="-1" data-x="q' + i + '" aria-label="Odebrat z historie: ' + esc(x[0]) + '">×</button></div>';
    }).join('');
    if (hist.p.length) html += '<div class="ps-h">Naposledy prohlížené</div>' + hist.p.map(function (x, i) {
      return '<div class="ps-hrow"><a class="ps-all" role="option" data-i="v' + i + '" href="' + esc(x[1]) + '">' + esc(x[0]) + '</a>' +
        '<button type="button" class="ps-x" tabindex="-1" data-x="p' + i + '" aria-label="Odebrat z historie: ' + esc(x[0]) + '">×</button></div>';
    }).join('');
    html += '<button type="button" class="ps-clear" data-x="all">Vymazat historii</button>';
    html += popularHtml(CONFIG.popularWithHistory);
    if (CONFIG.material) html += MAT_BTN;
    panel.innerHTML = html;
    open();
  }
  function histRemove(key) {
    var h = histRead();
    if (key === 'all') { h = histEmpty(); track('naseptavac_historie', { akce: 'smazat_vse' }); }
    else if (key.charAt(0) === 'q') h.q.splice(Number(key.slice(1)), 1);
    else if (key.charAt(0) === 'p') h.p.splice(Number(key.slice(1)), 1);
    histSave(h);
    renderHistory();
  }

  // ===== KOŠÍK (3.5.0) =====
  // Přidání dělá nativní funkce Shoptetu (shoptet.cartShared.addToCart): aktualizuje počítadlo v hlavičce, měření i ostatní
  // skripty e-shopu. Údaje o produktu (productId, priceId, min/násobek/max množství) se čtou z formuláře na stránce produktu –
  // index je nemá a odhadovat je z čísel v kódu by bylo nebezpečné. Produkt s výběrem (varianta, příplatek, parametr) se nepřidává
  // naslepo: zákazníka pošleme na jeho stránku.
  var CART_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/></svg>';
  var cartCache = {}, cartChain = Promise.resolve();
  function cartReady() {
    var sh = window.shoptet;
    if (!CONFIG.cart || !(sh && sh.cartShared && typeof sh.cartShared.addToCart === 'function')) return false;
    if (sh.config && sh.config.orderingProcess && sh.config.orderingProcess.active) return false; // košík a pokladna se po přidání nepřekreslí
    return !/(^|\s)(in-kosik|in-krok-\d)(\s|$)/.test(document.body.className);
  }
  function canBuy(it) {
    return it.price > 0 && !it.from && safeUrl(it.url) && it.url.indexOf(location.origin + '/') === 0 && cartReady();
  }
  function buyHtml(it) {
    var nm = esc(it.name);
    return '<div class="ps-buy"><input class="ps-q" type="text" inputmode="numeric" autocomplete="off" value="1" maxlength="7" aria-label="Množství: ' + nm + '">' +
      '<button type="button" class="ps-add" aria-label="Přidat do košíku: ' + nm + '">' + CART_ICON + '<span>Do košíku</span></button></div>';
  }
  function num(v, d) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return n > 0 ? n : d; }
  function cartInfo(it) {
    var u = it.url;
    if (cartCache[u]) return cartCache[u];
    var p = fetch(u, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var f = doc.querySelector('#product-detail-form') || doc.querySelector('form.pr-action');
      if (!f) return null;
      var g = function (n) { var x = f.querySelector('input[name="' + n + '"]'); return x ? x.value : ''; };
      var pid = g('productId'), prid = g('priceId');
      if (!/^\d{1,12}$/.test(pid) || !/^\d{1,12}$/.test(prid)) return null;
      var btn = f.querySelector('button.add-to-cart-button');
      if (!btn || btn.disabled) return null;
      if (f.querySelector('select,input[type=radio],input[type=checkbox],input[type=file],textarea,input[name^="parameterValueId"],input[name^="surcharge"]')) return null;
      var a = f.querySelector('input[name="amount"]');
      var at = function (n) { return a ? a.getAttribute(n) : null; };
      return { pid: pid, prid: prid, lang: g('language') || 'cs', min: num(at('min'), 1), step: num(at('step'), 1), max: num(at('max'), 99999), dec: parseInt(at('data-decimals'), 10) || 0 };
    });
    cartCache[u] = p;
    p.then(function (v) { if (!v) delete cartCache[u]; }, function () { delete cartCache[u]; });
    return p;
  }
  function amtText(v) { return String(Math.round(v * 1000) / 1000).replace('.', ','); }
  // přání zákazníka → platné množství pro daný produkt; reason = proč se změnilo
  function fitAmount(want, inf) {
    var v = want, why = '';
    if (inf.dec === 0 && Math.abs(v - Math.round(v)) > 1e-9) { v = Math.ceil(v); why = 'Prodává se po celých kusech: ' + amtText(v) + '.'; }
    if (v < inf.min) { v = inf.min; why = 'Nejmenší množství je ' + amtText(v) + '.'; }
    var k = v / inf.step;
    if (Math.abs(k - Math.round(k)) > 1e-6) { v = Math.ceil(k - 1e-6) * inf.step; why = 'Prodává se po násobcích ' + amtText(inf.step) + ': ' + amtText(v) + '.'; }
    if (v > inf.max) { v = inf.max; why = 'Největší množství je ' + amtText(v) + '.'; }
    return { v: Math.round(v * 1000) / 1000, why: why };
  }
  function bnote(row, html, ok) {
    var m = row.querySelector('.ps-bmsg');
    if (!m) return;
    m.className = 'ps-bmsg' + (ok ? ' okm' : '');
    m.innerHTML = html || '';
  }
  function detailLink(it, text) { return '<a href="' + esc(it.url) + '">' + text + '</a>'; }
  // jedno přidání = počká na událost Shoptetu ShoptetCartUpdated (nativní funkce nic nevrací); fronta, ať se události nepletou
  function addOne(inf, amount) {
    return new Promise(function (ok, ko) {
      var t = null;
      function fin(res) {
        clearTimeout(t);
        document.removeEventListener('ShoptetCartUpdated', onUp);
        res ? ok() : ko(new Error('cart'));
      }
      function onUp() { fin(true); }
      document.addEventListener('ShoptetCartUpdated', onUp);
      t = setTimeout(function () { fin(false); }, 8000);
      try { window.shoptet.cartShared.addToCart({ productId: inf.pid, priceId: inf.prid, language: inf.lang, amount: String(amount) }, true); }
      catch (e) { fin(false); }
    });
  }
  function buy(row) {
    var it = results[Number(row.getAttribute('data-r'))];
    var q = row.querySelector('.ps-q'), btn = row.querySelector('.ps-add');
    if (!it || !q || !btn || btn.disabled) return;
    var raw = q.value.trim().replace(',', '.');
    var want = /^\d+(\.\d+)?$/.test(raw) ? parseFloat(raw) : NaN;
    if (!(want > 0)) { q.value = '1'; q.select(); return bnote(row, 'Zadejte množství jako číslo, např. 10.'); }
    btn.disabled = true; bnote(row, '');
    var q0 = activeInput ? activeInput.value.trim() : lastQuery;
    cartInfo(it).then(function (inf) {
      if (!inf) { btn.disabled = false; return bnote(row, 'Tento produkt se přidává na jeho stránce (výběr varianty nebo parametrů). ' + detailLink(it, 'Otevřít produkt')); }
      var fit = fitAmount(want, inf);
      if (fit.why) { btn.disabled = false; q.value = amtText(fit.v); q.select(); return bnote(row, fit.why + ' Potvrďte tlačítkem.'); }
      cartChain = cartChain.then(function () { return addOne(inf, fit.v); }).then(function () {
        btn.classList.add('ok'); btn.setAttribute('aria-label', 'V košíku: ' + it.name);
        bnote(row, 'Přidáno do košíku (' + amtText(fit.v) + ').', true);
        say('Přidáno do košíku: ' + it.name);
        try { if (window.matchMedia && matchMedia('(pointer:coarse)').matches) { q.blur(); if (activeInput) activeInput.blur(); } } catch (e) {} // mobil: schovat klávesnici, panel zůstává
        track('naseptavac_kosik', { search_term: q0, pozice: Number(row.getAttribute('data-r')) + 1, produkt: it.name, mnozstvi: fit.v });
        setTimeout(function () { btn.classList.remove('ok'); btn.setAttribute('aria-label', 'Přidat do košíku: ' + it.name); btn.disabled = false; }, 2500);
      }, function () {
        btn.disabled = false;
        bnote(row, 'Přidání do košíku se nepodařilo. ' + detailLink(it, 'Otevřít produkt'));
      });
    }, function () {
      btn.disabled = false;
      bnote(row, 'Údaje o produktu se nepodařilo načíst. ' + detailLink(it, 'Otevřít produkt'));
    });
  }
  // pro seznam materiálu: přidá jeden produkt v prodejním množství; vrací { ok } nebo { ok:false, why } – nikdy nic neodhaduje
  function cartAdd(it, amount) {
    return cartInfo(it).then(function (inf) {
      if (!inf) return { ok: false, why: 'má výběr (varianta, příplatek) – přidejte na stránce produktu' };
      var fit = fitAmount(amount, inf);
      if (fit.why) return { ok: false, why: fit.why.replace(/\.$/, '') };
      var pr = cartChain.then(function () { return addOne(inf, fit.v); });
      cartChain = pr.then(function () {}, function () {});
      return pr.then(function () { return { ok: true, amount: fit.v }; }, function () { return { ok: false, why: 'přidání se nepodařilo' }; });
    }, function () { return { ok: false, why: 'údaje o produktu se nepodařilo načíst' }; });
  }
  // údaje z detailu se načtou předem, jakmile zákazník sáhne na množství nebo tlačítko (kliknutí pak proběhne hned)
  function warmCart(e) {
    var row = e.target.closest && e.target.closest('.ps-row');
    var it = row && results[Number(row.getAttribute('data-r'))];
    if (it && e.target.closest('.ps-buy')) cartInfo(it).catch(function () {});
  }

  var expanded = false, restQuery = '';
  function render(q, res, isExpanded, note) {
    results = res.items; cursor = -1; lastTotal = res.total; expanded = !!isExpanded;
    lastMissing = (res.missing || []).join(' ');
    lastCorrected = corrText(res);
    lastPurpose = res.purpose ? res.purpose.q : '';
    if (!note && res.items.length && res.purpose) note = 'Zobrazujeme ' + esc(res.purpose.note) + '.';
    if (!note && res.items.length && res.corrected && res.corrected.length) {
      note = 'Hledáme i: ' + res.corrected.map(function (c) { return '„' + esc(shownWord(c.to, res.items)) + '“'; })
        .filter(function (x, k, a) { return a.indexOf(x) === k; }).slice(0, 3).join(', ');
    }
    var shopBtn = '<button type="button" class="ps-all ps-shop" role="option" data-i="shop">Hledat „' + esc(activeInput ? activeInput.value.trim() : q) + '“ v celém e-shopu</button>';
    if (!res.items.length) {
      restQuery = res.rest || '';
      var msg = 'Pro tento dotaz jsme nenašli odpovídající produkty.' + (restQuery ? '' : ' Zkuste kratší výraz nebo kód produktu.');
      panel.innerHTML = '<div class="ps-msg">' + msg + '</div>' +
        (restQuery ? '<button type="button" class="ps-all" role="option" data-i="rest">Zobrazit výsledky jen pro „' + esc(restQuery) + '“ (' + res.restTotal + ')</button>' : '') +
        (restQuery ? catsHtml(res.restCats, 'Kategorie pro „' + esc(restQuery) + '“:') : catsHtml([], '')) +
        shopBtn;
      say('Nic nenalezeno');
      return open();
    }
    var top = note ? '<div class="ps-note">' + note + '</div>' : '';
    var html = top + res.items.map(function (it, i) {
      var meta = [];
      if (it.manufacturer) meta.push('<span>' + esc(it.manufacturer) + '</span>');
      if (it.code) meta.push('<span>kód ' + esc(it.code) + '</span>');
      var link = '<a class="ps-item" role="option" data-i="' + i + '" href="' + (safeUrl(it.url) ? esc(it.url) : '#') + '">' +
        (it.img ? '<img class="ps-img" loading="lazy" alt="" data-o="' + esc(it.img) + '" src="' + esc(CONFIG.thumb(it.img)) + '">' : '<span class="ps-img"></span>') +
        '<span><span class="ps-name">' + highlight(it.name, res.terms) + '</span><span class="ps-meta">' + meta.join('') + '</span></span>' +
        '<span class="ps-price">' + priceHtml(it) + (it.stock ? '<span class="ps-stock">Skladem</span>' : '') + '</span></a>';
      return canBuy(it) ? '<div class="ps-row" role="presentation" data-r="' + i + '">' + link + buyHtml(it) + '<div class="ps-bmsg" role="status"></div></div>' : link;
    }).join('');
    html += catsHtml(res.cats, 'Kategorie:');
    if (!expanded && res.total > res.items.length) {
      html += '<button type="button" class="ps-all" role="option" data-i="all">Zobrazit všechny výsledky (' + res.total + ')</button>';
    } else {
      if (res.total > res.items.length) html += '<div class="ps-msg">Zobrazeno ' + res.items.length + ' z ' + res.total + '. Upřesněte hledání.</div>';
      html += shopBtn;
    }
    panel.innerHTML = html;
    open();
    say(res.total === 1 ? '1 výsledek' : res.total + (res.total >= 2 && res.total <= 4 ? ' výsledky' : ' výsledků'));
    if (expanded) panel.scrollTop = 0;
  }

  // opravené slovo v podobě z názvu produktu (zkousecka → zkoušečka), jinak jak je
  function shownWord(w, items) {
    for (var i = 0; i < Math.min(items.length, 8); i++) {
      var ws = items[i].name.split(/[\s,;:()\/–-]+/);
      for (var k = 0; k < ws.length; k++) if (norm(ws[k]).replace(/[^a-z0-9]/g, '') === w) return ws[k].toLowerCase();
    }
    return w;
  }
  function corrText(res) { return (res.corrected || []).map(function (c) { return c.from + '>' + c.to; }).join(' '); }

  function expand() {
    if (!engine || !lastQuery) return;
    var q = lastQuery, g = shut;
    ask(q, CONFIG.expandLimit).then(function (res) {
      if (q !== lastQuery || g !== shut) return;
      render(q, res, true);
      track('naseptavac_vse', { search_term: q, pocet_vysledku: lastTotal });
    }, function () {});
  }

  function showRest() {
    if (!engine || !restQuery) return;
    var missing = lastMissing, rq = restQuery, g = shut;
    lastQuery = rq;
    ask(rq, CONFIG.expandLimit).then(function (res) {
      if (rq !== lastQuery || g !== shut) return;
      render(rq, res, true, 'Na vaše přání zobrazujeme výsledky jen pro „' + esc(rq) + '“ (bez „' + esc(missing) + '“):');
      track('naseptavac_zbytek', { search_term: activeInput ? activeInput.value.trim() : rq, zbytek: rq, chybi: missing });
    }, function () {});
  }

  var NAV = '.ps-item,.ps-all,.ps-cat,.ps-clear,.ps-mat';
  function setCursor(i) {
    var nodes = panel.querySelectorAll(NAV);
    if (!nodes.length) return;
    cursor = (i + nodes.length) % nodes.length;
    nodes.forEach(function (n, j) {
      n.classList.toggle('on', j === cursor); n.id = 'psearch3-o' + j; n.setAttribute('aria-selected', j === cursor ? 'true' : 'false');
      if (n.parentNode && n.parentNode.classList && n.parentNode.classList.contains('ps-row')) n.parentNode.classList.toggle('on', j === cursor);
    });
    if (activeInput) activeInput.setAttribute('aria-activedescendant', nodes[cursor].id);
    nodes[cursor].scrollIntoView({ block: 'nearest' });
  }

  function submitAll() {
    var q = activeInput.value.trim();
    histQuery(q);
    var form = activeInput.form;
    if (form) form.submit();
    else location.href = CONFIG.searchUrl + encodeURIComponent(q);
  }

  function go(i) {
    var it = results[i];
    if (!it) return;
    track('naseptavac_klik', { search_term: activeInput.value.trim(), pozice: i + 1, produkt: it.name });
    histQuery(activeInput.value);
    histProduct(it);
    if (safeUrl(it.url)) location.href = it.url;
  }

  function scheduleTrack(q) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (q.length < 3 || q === lastTracked) return;
      lastTracked = q;
      var ev = { search_term: q, pocet_vysledku: lastTotal };
      if (lastCorrected) ev.oprava = lastCorrected; // opravený překlep (shlelly>shelly) – podklad pro slovník
      if (lastPurpose) ev.ucel = lastPurpose;       // účelový dotaz převedený na cíl (silikon do koupelny → sanitarni silikon)
      track('naseptavac_hledani', ev);
      if (!lastTotal) track('naseptavac_nic', { search_term: q, chybi: lastMissing });
    }, 1500);
  }

  function run(input) {
    activeInput = input;
    var q = input.value.trim().slice(0, CONFIG.maxQuery);
    lastQuery = q;
    if (q.length < CONFIG.minChars) return q ? close() : renderHistory();
    if (!engine) {
      panel.innerHTML = '<div class="ps-msg">Načítám produkty…</div>';
      open();
    }
    var g = shut;
    ask(q).then(function (res) {
      if (q !== lastQuery || g !== shut) return; // mezitím se psalo dál nebo se panel zavřel (Escape, Tab, klik mimo)
      render(q, res);
      scheduleTrack(q);
    }, function () { if (q === lastQuery && g === shut) close(); });
  }

  function attach(input) {
    if (input.__psearch3) return;
    input.__psearch3 = true;
    // Obsadit pole i pro v2 (v2 přeskakuje pole a formuláře s __psearch). Když je v testu řádek v3
    // vložen PŘED řádkem v2, v2 se nepřipojí: jeden našeptávač, jedna obsluha kláves, jedno měření.
    input.__psearch = true;
    if (input.form) input.form.__psearch = true;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'psearch3');
    input.setAttribute('aria-expanded', 'false');
    var t = null, escaped = false;
    input.addEventListener('focus', function () {
      activeInput = input;
      var v = input.value.trim(), wasReady = !!engine;
      if (v.length >= CONFIG.minChars) run(input); else if (!v) renderHistory();
      var g = shut;                                      // až po vykreslení (prázdná nabídka panel sama zavře)
      load().then(function () {
        // první kliknutí do prázdného pole: nabídka (historie, seznam materiálu) až po načtení – ne po Escape
        if (!wasReady && g === shut && document.activeElement === input && !input.value.trim()) renderHistory();
      }, function () {});
    });
    input.addEventListener('input', function () {
      clearTimeout(t);
      // Escape v poli typu search (panel zavřený) pole vymaže → to je zavření, ne žádost o nabídku historie
      if (escaped && !input.value.trim()) { escaped = false; return close(); }
      t = setTimeout(function () { run(input); }, 60);
    });
    // vložený víceřádkový text (seznam z Excelu, e-mailu) → nabídnout seznam materiálu místo jednoho dlouhého dotazu
    input.addEventListener('paste', function (e) {
      if (!CONFIG.material) return;
      var txt = '';
      try { var cd = e.clipboardData || window.clipboardData; txt = cd.getData('text/plain') || cd.getData('text') || ''; } catch (x) { return; }
      var n = txt.split(/\r?\n/).filter(function (l) { return l.trim(); }).length;
      if (n < 2) return;
      e.preventDefault();
      activeInput = input; pasted = txt.slice(0, 30000); results = []; cursor = -1; lastCats = [];
      panel.innerHTML = '<div class="ps-msg">Vložený text má ' + n + ' řádků.</div>' +
        '<button type="button" class="ps-all" role="option" data-i="matpaste">Vyhledat jako seznam materiálu (' + n + ' položek)</button>' +
        '<button type="button" class="ps-all" role="option" data-i="first">Hledat jen první řádek</button>';
      open();
    });
    input.addEventListener('keydown', function (e) {
      escaped = e.key === 'Escape';
      if (e.key === 'Escape' || e.key === 'Tab') { clearTimeout(t); shut++; } // ani rozepsaný dotaz panel znovu neotevře
      if (panel.style.display !== 'block') return;
      if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(cursor + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(cursor - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); } // zavře panel, dotaz v poli zůstane
      else if (e.key === 'Tab') close();                              // Tab odchází z pole → panel se zavře
      else if (e.key === 'Delete' && cursor >= 0) {                   // Delete na položce historie ji odebere
        var di = (panel.querySelectorAll(NAV)[cursor] || { getAttribute: function () { return ''; } }).getAttribute('data-i') || '';
        if (/^[hv]\d+$/.test(di)) { e.preventDefault(); histRemove((di.charAt(0) === 'h' ? 'q' : 'p') + di.slice(1)); }
      }
      else if (e.key === 'Enter' && cursor >= 0) {
        e.preventDefault();
        if (cursor < results.length) go(cursor);
        else act(panel.querySelectorAll(NAV)[cursor]);
      }
    });
    // Enter (bez vybrané položky) a tlačítko Hledat vždy otevřou stránku /vyhledavani/ (jako v2).
    // Na ní se nad výpis Shoptetu doplní výsledky z tohoto vyhledávání (resultsPage).
    if (input.form && !input.form.__psearch3) {
      input.form.__psearch3 = true;
      input.form.addEventListener('submit', function () { histQuery(input.value); close(); });
    }
  }

  function act(el) {
    if (!el) return;
    if (el.getAttribute('data-x')) return histRemove(el.getAttribute('data-x'));
    var i = el.getAttribute('data-i') || '';
    if (i === 'all') expand();
    else if (i === 'mat') { close(); openMaterial(); }
    else if (i === 'matpaste') { close(); openMaterial(pasted); }
    else if (i === 'first') { close(); if (activeInput) { activeInput.value = pasted.split(/\r?\n/).filter(function (l) { return l.trim(); })[0].trim(); run(activeInput); } }
    else if (i === 'rest') showRest();
    else if (i === 'shop') submitAll();
    else if (i.charAt(0) === 'c') {
      var c = lastCats[Number(i.slice(1))];
      if (!c) return;
      track('naseptavac_kategorie', { search_term: activeInput ? activeInput.value.trim() : lastQuery, kategorie: c.name });
      if (activeInput) histQuery(activeInput.value);
      location.href = c.url;
    } else if (i.charAt(0) === 'h') {
      var hq = hist && hist.q[Number(i.slice(1))];
      if (!hq || !activeInput) return;
      track('naseptavac_historie', { akce: 'dotaz' });
      activeInput.value = hq[0];
      run(activeInput);
    } else if (i.charAt(0) === 'o') {
      var pq = lastPop[Number(i.slice(1))];
      if (!pq || !activeInput) return;
      track('naseptavac_historie', { akce: 'oblibeny', search_term: pq });
      activeInput.value = pq;
      run(activeInput);
    } else if (i.charAt(0) === 'v') {
      var hp = hist && hist.p[Number(i.slice(1))];
      if (!hp || !safeUrl(hp[1])) return;
      track('naseptavac_historie', { akce: 'produkt' });
      location.href = hp[1];
    } else go(Number(i));
  }

  // ===== SEZNAM MATERIÁLU (načte se až po otevření) =====
  var matPromise = null;
  function materialUrl() {
    var src = script && script.src || '';
    return /search-v3-next\.js/.test(src) ? src.replace(/search-v3-next\.js(\?.*)?$/, 'search-v3-material-next.js')
      : src.replace(/search(-v\d+)?(-\d+\.\d+\.\d+)?\.js(\?.*)?$/, 'search-v3-material-' + VERSION + '.js');
  }
  function openMaterial(text) {
    if (!CONFIG.material) return;
    load().catch(function () {});
    if (!matPromise) matPromise = new Promise(function (ok, ko) {
      if (window.__psearch3Material) return ok();
      var sc = document.createElement('script');
      sc.src = CONFIG.materialUrl || materialUrl();
      sc.onload = function () { window.__psearch3Material ? ok() : ko(new Error('modul')); };
      sc.onerror = function () { matPromise = null; ko(new Error('modul se nenačetl')); };
      document.head.appendChild(sc);
    });
    matPromise.then(function () {
      window.__psearch3Material.open({
        ask: ask, esc: esc, safeUrl: safeUrl, fmt: fmt, unitLabel: unitLabel, parseQty: parseQty, track: track, CONFIG: CONFIG,
        cart: { can: canBuy, add: cartAdd }
      }, { text: text || '' });
    }).catch(function (e) {
      if (window.console) console.warn('psearch: seznam materiálu', e);
      location.href = CONFIG.quoteUrl; // záloha: formulář nacenění, kam lze seznam vložit ručně
    });
  }
  function materialLinks() {
    if (!CONFIG.material) return;
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('[data-psearch-material],a[href$="#seznam-materialu"]');
      if (!a) return;
      e.preventDefault();
      openMaterial();
    });
    if (location.hash === '#seznam-materialu') openMaterial();
    window.addEventListener('hashchange', function () { if (location.hash === '#seznam-materialu') openMaterial(); });
    quoteLinks();
  }
  // Stránka nacenění: vstup do seznamu materiálu vedle stávajících tlačítek (původní odkazy, témata i přílohy
  // formuláře zůstávají beze změny). Jen když stránka má očekávané části; nic se nepřesouvá ani neskrývá.
  function quoteLinks() {
    if (!CONFIG.quoteLink) return;
    try { if (new URL(CONFIG.quoteUrl, location.href).pathname.replace(/\/+$/, '') !== location.pathname.replace(/\/+$/, '')) return; } catch (e) { return; }
    if (document.querySelector('.psearch-matlink')) return;
    var LABEL = 'Vyhledat celý seznam materiálu';
    var link = function (cls) {
      var a = document.createElement('a');
      a.href = '#seznam-materialu'; a.setAttribute('data-psearch-material', ''); a.className = cls; a.textContent = LABEL;
      return a;
    };
    var acts = document.querySelector('.pm-demand__actions');
    if (acts) acts.appendChild(link('pm-demand__button pm-demand__button--outline psearch-matlink'));
    var head = document.querySelector('#poptavka .pm-demand__form-heading');
    if (head) {
      var p = document.createElement('p');
      p.className = 'psearch-matlink-note';
      var b = document.createElement('strong'); b.textContent = 'Delší seznam položek? ';
      p.appendChild(b);
      p.appendChild(link('psearch-matlink'));
      p.appendChild(document.createTextNode(' – dohledáme produkty v e-shopu, zkontrolujete množství a seznam vložíme do zprávy níže.'));
      head.appendChild(p);
    }
  }

  // ===== STRÁNKA VÝSLEDKŮ /vyhledavani/ =====
  function card(it, i) {
    return '<a class="ps-card" data-i="' + i + '" href="' + (safeUrl(it.url) ? esc(it.url) : '#') + '">' +
      (it.img ? '<img class="ps-img" loading="lazy" alt="" data-o="' + esc(it.img) + '" src="' + esc(CONFIG.thumb(it.img)) + '">' : '<span class="ps-img"></span>') +
      '<span><span class="ps-name">' + esc(it.name) + '</span>' +
      '<span class="ps-price">' + priceHtml(it) + '</span>' + (it.stock ? '<span class="ps-stock">Skladem</span>' : '') + '</span></a>';
  }
  function pageCats(cats, label) {
    cats = (cats || []).filter(function (c) { return c && c.name && safeUrl(c.url); });
    return cats.length ? '<div class="ps-cats"><span class="ps-cl">' + label + '</span>' + cats.map(function (c) {
      return '<a class="ps-cat" href="' + esc(c.url) + '">' + esc(c.name) + '</a>';
    }).join('') + '</div>' : '';
  }
  // Filtry jen z dat, která index spolehlivě má: „Skladem“ (stejný údaj jako štítek u produktu, z posledního
  // sestavení indexu) a výrobce. Filtruje se v jádru ze všech nalezených produktů, ne jen ze zobrazených.
  function filtersHtml(f, sel) {
    if (!f || f.total < 2) return '';
    var out = '';
    if (f.stock > 0 && f.stock < f.total) out += '<label><input type="checkbox" class="ps-fs"' + (sel.stock ? ' checked' : '') + '> Jen skladem (' + f.stock + ')</label>';
    if (f.manus.length >= 2) {
      out += '<label>Výrobce: <select class="ps-fm"><option value="">všichni</option>' + f.manus.map(function (m) {
        return '<option value="' + esc(m[0]) + '"' + (sel.manu === m[0] ? ' selected' : '') + '>' + esc(m[0]) + ' (' + m[1] + ')</option>';
      }).join('') + '</select></label>';
    }
    return out ? '<div class="ps-filt" role="group" aria-label="Filtrovat výsledky">' + out + '</div>' : '';
  }
  function resultsPage() {
    if (CONFIG.resultsPage === 'off' || location.pathname.indexOf('/vyhledavani') !== 0) return;
    var q = (new URLSearchParams(location.search).get('string') || '').trim().slice(0, CONFIG.maxQuery);
    if (q.length < CONFIG.minChars) return;
    var sel = {}, facets = null, box = null, items = [];
    ask(q, CONFIG.expandLimit, false, sel).then(function (res) {
      var ev = { search_term: q, pocet_vysledku: res.total, chybi: (res.missing || []).join(' ') };
      if (corrText(res)) ev.oprava = corrText(res);
      if (res.purpose) ev.ucel = res.purpose.q;
      track('naseptavac_stranka', ev);
      var content = document.getElementById('content');
      if (!content) return;
      var shopList = document.getElementById('products-found');
      // nic a nic širšího k nabídnutí: našel-li něco aspoň Shoptet, stránka zůstane beze změny; jinak nabídka poptávky (3.6.2)
      if (!res.total && !res.rest && (!CONFIG.quoteUrl || (shopList || content).querySelector('.product'))) return;
      box = document.createElement('div');
      box.id = 'psearch-page';
      facets = res.facets || null;
      draw(res);
      box.addEventListener('error', imgFallback, true);
      if (shopList) {
        shopList.parentNode.insertBefore(box, shopList);
        if (CONFIG.resultsPage === 'replace' && res.total) {
          shopList.style.display = 'none';
          var ctl = shopList.parentNode.querySelector('.listingControls');
          if (ctl) ctl.style.display = 'none';
        }
      } else {
        var h = content.querySelector('h1,h2');
        if (h) h.insertAdjacentElement('afterend', box); else content.insertBefore(box, content.firstChild);
      }
      box.addEventListener('click', function (e) {
        var a = e.target.closest('a.ps-card');
        if (a) {
          track('naseptavac_stranka_klik', { search_term: q, produkt: a.textContent.slice(0, 100) });
          histProduct(items[Number(a.getAttribute('data-i'))]);
          return;
        }
        var c = e.target.closest('a.ps-cat');
        if (c) track('naseptavac_kategorie', { search_term: q, kategorie: c.textContent.slice(0, 100), stranka: 1 });
      });
      box.addEventListener('change', function (e) {
        var t = e.target;
        if (t.classList.contains('ps-fs')) sel.stock = t.checked || undefined;
        else if (t.classList.contains('ps-fm')) sel.manu = t.value || undefined;
        else return;
        track('naseptavac_filtr', { search_term: q, filtr: t.classList.contains('ps-fs') ? 'skladem' : 'vyrobce', hodnota: t.classList.contains('ps-fs') ? String(!!t.checked) : (t.value || 'vse') });
        ask(q, CONFIG.expandLimit, false, sel).then(draw).catch(function () {});
      });
    }).catch(function () {});

    function draw(res) {
      items = res.items;
      var html = '';
      if (!res.total && !facets) {
        html = '<div class="ps-note">Pro tento dotaz jsme nenašli odpovídající produkty.' +
          (res.rest ? ' <a href="' + esc(CONFIG.searchUrl + encodeURIComponent(res.rest)) + '">Zobrazit výsledky jen pro „' + esc(res.rest) + '“ (' + res.restTotal + ')</a>' : '') + '</div>' +
          (res.rest ? pageCats(res.restCats, 'Kategorie pro „' + esc(res.rest) + '“:') : '') +
          (CONFIG.quoteUrl ? '<p class="ps-msg">Nenašli jste, co hledáte? <a href="' + esc(CONFIG.quoteUrl) + '">Napište nám, zkusíme to dohledat a nacenit ›</a></p>' : '');
      } else {
        if (res.purpose) html += '<div class="ps-note">Zobrazujeme ' + esc(res.purpose.note) + '.</div>';
        html += '<h4>Nalezené produkty (' + res.total + ')</h4>' + pageCats(res.cats, 'Kategorie:') + filtersHtml(facets, sel) +
          '<div class="ps-grid">' + res.items.slice(0, CONFIG.pageLimit).map(card).join('') + '</div>';
        if (!res.total) html += '<p class="ps-msg">Žádný produkt nesplňuje zvolený filtr.</p>';
        if (res.items.length > CONFIG.pageLimit) html += '<button type="button" class="ps-more">Zobrazit další (' + (res.items.length - CONFIG.pageLimit) + ')</button>';
        if (res.total > res.items.length) html += '<p class="ps-msg">Zobrazeno ' + res.items.length + ' z ' + res.total + '. Upřesněte hledání.</p>';
      }
      box.innerHTML = html;
      var more = box.querySelector('.ps-more');
      if (more) more.addEventListener('click', function () {
        box.querySelector('.ps-grid').insertAdjacentHTML('beforeend', res.items.slice(CONFIG.pageLimit).map(function (it, k) { return card(it, k + CONFIG.pageLimit); }).join(''));
        more.remove();
      });
    }
  }

  // malý náhled neexistuje → původní obrázek, a když ani ten, skrýt
  function imgFallback(e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG') return;
    var o = t.getAttribute('data-o');
    if (o && t.src !== o) { t.removeAttribute('data-o'); t.src = o; } else t.style.visibility = 'hidden';
  }

  // klik do panelu nesmí vzít fokus poli hledání – kromě pole množství (tam se píše)
  panel.addEventListener('mousedown', function (e) { if (!(e.target.closest && e.target.closest('.ps-q'))) e.preventDefault(); });
  panel.addEventListener('mouseover', warmCart);
  panel.addEventListener('focusin', warmCart);
  panel.addEventListener('focusin', function (e) { if (e.target.classList && e.target.classList.contains('ps-q')) e.target.select(); });
  panel.addEventListener('keydown', function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains('ps-q')) return;
    if (e.key === 'Enter') { e.preventDefault(); buy(t.closest('.ps-row')); }
    else if (e.key === 'Escape') { e.preventDefault(); if (activeInput) activeInput.focus({ preventScroll: true }); close(); }
  });
  panel.addEventListener('click', function (e) {
    var add = e.target.closest('.ps-add');
    if (add) { e.preventDefault(); return buy(add.closest('.ps-row')); }
    if (e.target.closest('.ps-buy')) return;                       // klik vedle tlačítka (pole množství) nic neotevírá
    var el = e.target.closest('[data-x],[data-i]');
    if (!el) return;
    e.preventDefault();
    act(el);
  });
  panel.addEventListener('error', imgFallback, true);
  document.addEventListener('mousedown', function (e) {
    if (!panel.contains(e.target) && e.target !== activeInput) close();
  });
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, { passive: true });
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', place); window.visualViewport.addEventListener('scroll', place); }

  function scan() { document.querySelectorAll(CONFIG.inputSelector).forEach(attach); }
  function start() {
    // v2 už je k poli připojená (řádek v3 je za řádkem v2) → v3 se raději nezapne, aby nevznikly
    // dva našeptávače a dvojité měření. Zůstane v2 (nebo původní vyhledávání Shoptetu).
    var first = document.querySelector(CONFIG.inputSelector);
    if (first && first.__psearch && !first.__psearch3) {
      if (window.console) console.warn('psearch3: běží už v2 – vložte řádek search-v3.js před search-v2.js');
      st.remove();
      return;
    }
    scan();
    resultsPage();
    materialLinks();
    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      setTimeout(function () { pending = false; scan(); }, 300);
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
