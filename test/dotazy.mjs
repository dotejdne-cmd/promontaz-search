// Regresní sada dotazů pro vyhledávání v3 (spouští test/dotazy.test.mjs a tools/porovnani.mjs).
// Katalog: test/corpus.mjs = snímek skutečného indexu 12/2026 + vzorek připravovaného sortimentu.
//
// Každý dotaz: { q, g (skupina), a očekávání }:
//   top:   regulár, kterému musí odpovídat 1. výsledek
//   top3:  … každý z prvních tří (top5, top10 obdobně)
//   any:   … aspoň jeden z prvních 10
//   all:   … všechny výsledky (nejvýš 2000)
//   none:  … žádný výsledek (nejvýš 2000)
//   min / max: počet výsledků (total)
//   empty: true = nic nenalezeno
//   same:  jiný dotaz, který musí dát stejnou množinu prvních 20 výsledků (nezávislost na pořadí slov)
// Regulární výrazy se testují na názvu produktu.

const D = [];
const add = (g, list) => list.forEach(([q, e]) => D.push(Object.assign({ q, g }, e)));

// ===== Spojovací materiál =====
add('spojovací materiál', [
  ['vrut 4x40', { top3: /^HASPL Vrut .*4,0x40/, all: /4,0x40|4x40/i }],
  ['vrut 5x80 tx25', { top3: /5,0x80 .*TX25/, all: /TX25/ }],
  ['vrut do dřeva', { top3: /Vrut do dřeva/, min: 50 }],
  ['konstrukční vrut 8x200', { top3: /Vrut konstrukční 8,0x200/, max: 10 }],
  ['šroub m8x40', { top3: /Šroub .*M8x40/, all: /M8x40/ }],
  ['šroub m10 din 933', { top3: /Šroub 6hr.hlava M10x\d+ .*933|M10x\d+.*DIN ?933/, all: /M10/ }],
  ['matice m8', { top: /^HASPL Matice M8/, none: /M80/ }],
  ['matice m10 nerez', { top3: /Matice .*M10 .*(A2|nerez)/ }],
  ['podložka m8', { top: /^HASPL Podložka M8/ }],
  ['hmoždinka 8', { top3: /Hmoždinka .*8x/, min: 20 }],
  ['hmoždinka 10x60', { top3: /Hmoždinka .*10x60/, all: /10[x\/]60/ }],
  ['nýt 4x10', { top: /Nýt .*4(,0)? x 10/ }],
  ['závitová tyč m10', { top3: /Závitová tyč M10x/, all: /M10/ }],
  ['závitová tyč m8', { top3: /Závitová tyč M8x/, none: /M80|M10/ }],
  ['hadicová spona', { top3: /Hadicová spona/, min: 20 }],
  ['úhelník', { top3: /Úhelník/, min: 20 }],
  ['trámová botka', { top3: /Trámová botka/ }],
  ['patka kotevní', { top3: /Patka kotevní/ }],
  ['vázací drát', { top3: /Vazací drát/ }],
  ['samovrtný šroub', { top3: /Šroub samovrtný/, min: 100 }],
  ['tex vrut', { top3: /samovrtný TEX/ }],
  ['vrut zápustná hlava', { top3: /Vrut .*zápust\.hl/, min: 60 }],
  ['vrut talířová hlava', { top3: /Vrut .*talíř\.hl/ }],
  ['vrut terasový', { top3: /Vrut terasový/ }],
  ['vrut tx20 4x50', { top3: /4,0x50 .*TX20/ }],
  ['šroub vratový m8', { top3: /Šroub vratový M8x/ }],
  ['matice samojistící m10', { top3: /Matice samojistící.*M10/ }],
  ['imbus m8', { top3: /imbus M8x/i }],
  ['karabina', { top3: /Karabina/ }],
]);

// ===== Stavební chemie =====
add('stavební chemie', [
  ['silikon', { top3: /silikon/i, min: 50 }],
  ['akryl', { top3: /Akryl/, min: 20 }],
  ['montážní pěna', { top3: /montážní pěna/i, min: 50 }],
  ['pistolová pěna', { top3: /Pistolová pěna|pistolová/i }],
  ['penetrace', { top3: /penetrace/i }],
  ['lepidlo na obklady', { top3: /Lepidlo na obklady/ }],
  ['lepidlo na polystyren', { top3: /Lepidlo na polystyren/ }],
  ['perlinka', { top3: /perlinka/i }],
  ['sádrokarton', { any: /sádrokarton/i, min: 30 }],
  ['hydroizolace', { top3: /hydroizolace/i }],
  ['den braven', { top3: /^Den Braven/, min: 1000 }],
  ['chemická kotva', { top3: /Chemická kotva/ }],
  ['mazivo sprej', { top3: /mazivo/i }],
  ['čistič pěny', { top3: /Čistič .*pěn/ }],
  ['butylová páska', { top3: /Butylová páska/ }],
  ['soudal', { top3: /^Soudal/ }],
  ['wolf pěna', { top3: /WOLF/, any: /pěna/ }],
  ['tmel na sádrokarton', { top: /tmel na sádrokarton/i }],
  ['samonivelační hmota', { top3: /Samonivelační hmota/ }],
  ['silikonová omítka', { top3: /silikonová omítka/i }],
  ['protipožární pěna', { top3: /Protipožární pěna/ }],
  ['pur pěna', { top3: /pěna/i }],
  ['tekutá lepenka', { top3: /Tekutá lepenka/ }],
  ['zakrývací fólie', { top3: /Zakrývací fólie/ }],
]);

// ===== Dřevo =====
add('dřevo', [
  ['osb 18', { top3: /^OSB .*\/18 /, all: /\/18 /, max: 5 }],
  ['osb deska 12 mm', { top3: /^OSB .*\/12 /, none: /\/18 /, max: 5 }],
  ['osb', { top3: /^OSB/, min: 10 }],
  ['kvh hranol', { top3: /KVH hranol/ }],
  ['kvh 60x120', { top3: /KVH .*60.*120/, max: 5 }],
  ['palubky', { top3: /Palubky/ }],
  ['terasové prkno', { top3: /Terasové prkno|terasové prkno/ }],
  ['sibiřský modřín', { top3: /sibiřský modřín/ }],
  ['modřín', { top3: /modřín/i }],
  ['překližka', { top3: /Překližka/ }],
  ['řezivo', { min: 30 }],
  ['rhombus', { top3: /rhombus/ }],
  ['durelis', { top3: /Durelis/ }],
  ['plotovky', { top3: /plotovka/i }],
  ['lazura', { top3: /LAZURA/i }],
  ['hoblované prkno', { top3: /Hoblované prkno/ }],
]);

// ===== Elektro: jištění, kabely, přístroje =====
add('elektro', [
  ['jistič 16a', { top3: /jistič/i, all: /16/ }],
  ['jistič b16', { top3: /jistič .*B16|jistič.*16.*B/i, none: /^(?!.*B16).*C16/ }],
  ['jistič c32 3p', { top3: /C32 .*3P|3P .*C32/, all: /32/ }],
  ['jistič 10a', { top3: /jistič/i, all: /10/ }],
  ['jistič', { top10: /jistič/i, min: 300 }],
  ['proudový chránič 30ma', { top3: /Proudový chránič|chránič PROUD/i, min: 30 }],
  ['chránič 40a 4p', { top3: /chránič.*40.*4P|chránič.*4P.*40/i }],
  ['rcbo', { top3: /KOMBI/, min: 10 }],
  ['stykač', { top3: /Stykač/ }],
  ['relé', { top3: /Relé|relé/, min: 100 }],
  ['svorka wago', { top3: /Svorka WAGO/ }],
  ['svorkovnice', { top3: /Svorkovnice|svorkovnice/ }],
  ['cyky 3x2,5', { top: /CYKY-J 3x2,5/, none: /3x1,5/ }],
  ['cyky 3x1,5', { top: /CYKY-J 3x1,5/, none: /3x2,5/ }],
  ['cyky-j 5x2,5', { top: /CYKY-J 5x2,5/ }],
  ['cykylo', { top3: /CYKYLO/ }],
  ['h07v-k', { top3: /H07V-K/ }],
  ['kabel', { top3: /^Kabel/, min: 300 }],
  ['krabice', { top3: /Krabice/ }],
  ['rozvodnice', { top3: /rozvodnice/i, min: 100 }],
  ['rozvaděč', { top3: /Rozvaděč/ }],
  ['vypínač', { top10: /vypínač/i, min: 500 }],
  ['vypínač tango bílý', { any: /Tango/, min: 10 }],
  ['zásuvka', { top3: /Zásuvka/i, min: 500 }],
  ['zásuvka ip44', { top3: /IP44/, top10: /IP[- ]?44/i }],
  ['rámeček', { top3: /Rámeček/ }],
  ['prodlužovací kabel', { top3: /Prodlužovací kabel/ }],
  ['průmyslová zásuvka 32a', { top3: /Průmyslová zásuvka.*32A/ }],
  ['vidlice 16a 5p', { top: /vidlice 16A 5P/ }],
  ['svodič přepětí', { top3: /svodič/i }],
  ['datová zásuvka', { top3: /dat.*zásuv|zásuv.*dat/i }],
  ['utp cat6', { top3: /UTP CAT6|CAT6 UTP/, none: /CAT5E/ }],
  ['konektor rj45', { top3: /RJ45/ }],
  ['dutinky', { any: /dutink/i }],
  ['bužírka', { top3: /bužírka/i }],
  ['pohybové čidlo', { top3: /Pohybové čidlo/ }],
  ['soumrakový spínač', { top3: /Soumrakový spínač/ }],
  ['časový spínač', { any: /časov/i }],
  ['hlavní vypínač', { top3: /Hlavní vypínač/ }],
  ['stmívač', { top3: /stmívač/i }],
  ['abb tango', { top3: /ABB Tango/, min: 300 }],
  ['oez', { top3: /^OEZ/, min: 500 }],
  ['hager', { top3: /HAGER/ }],
  ['eaton', { top3: /EATON/ }],
  ['schneider', { top3: /Schneider|SCHNEIDER/ }],
  ['legrand', { top3: /LEGRAND|Legrand/ }],
  ['weidmuller', { top3: /WEIDMULLER/ }],
  ['emos', { top3: /EMOS/ }],
  ['kanlux', { top3: /KANLUX/ }],
  ['steinel', { top3: /STEINEL/ }],
  ['senzor', { any: /senzor|SENSOR/i, min: 10 }],
  ['lišta nulovací', { top3: /Lišta nulovací/ }],
  ['chránička', { top3: /Trubka ohebná|chránička/i, none: /chránič PROUD|Proudový chránič/i }],
  ['termostat', { top3: /Termostat|TERMOSTAT/ }],
]);

// ===== Měřicí technika a zkoušečky =====
add('měřicí technika', [
  ['multimetr', { top3: /multimetr/i, min: 5 }],
  ['multimetr fluke', { top: /multimetr FLUKE/i, all: /FLUKE/ }],
  ['klešťový multimetr', { top3: /Klešťový multimetr/, all: /Klešťový/ }],
  ['zkoušečka', { top3: /zkoušečka/i, min: 15 }],
  ['zkoušečka napětí', { top3: /zkoušečka napětí/i }],
  ['bezkontaktní zkoušečka', { top: /Bezkontaktní zkoušečka|zkoušečka bezkontaktní/i, none: /Dvoupólová/ }],
  ['dvoupólová zkoušečka', { top: /Dvoupólová zkoušečka/, none: /Bezkontaktní|bezkontaktní/ }],
  ['fázová zkoušečka', { top3: /zkoušečka fázová|fázová/i }],
  ['tester lan', { top: /Lan tester/i }],
  ['měřič spotřeby', { top3: /měřič spotřeby/i }],
  ['dálkoměr', { top: /dálkoměr/ }],
  ['vodováha', { top: /Vodováha/ }],
  ['libela', { top: /Vodováha/ }],
  ['svinovací metr', { top: /Svinovací metr/ }],
  ['revizní přístroj', { top: /izolačního odporu/ }],
  ['fluke', { top3: /FLUKE/ }],
  ['uni-t', { top3: /UNI-T/ }],
  ['měřič izolačního odporu', { top: /Měřič izolačního odporu/ }],
]);

// ===== Chytrá domácnost =====
add('chytrá domácnost', [
  ['shelly', { top10: /^Shelly/i, min: 15 }],
  ['shelly 1', { top3: /^Shelly 1 (Gen|Mini)/ }],
  ['shelly 1pm', { top3: /^Shelly (Plus )?1PM/, all: /1PM/, none: /^Shelly 1 (Gen|Mini)/ }],
  ['shelly 1pm gen3', { top: /^Shelly 1PM Gen3/, none: /Gen4/ }],
  ['shelly plus 1', { top: /^Shelly Plus 1 /, max: 2 }],
  ['shelly plus 1pm', { top: /^Shelly Plus 1PM/ }],
  ['shelly mini', { top3: /Mini/ }],
  ['shelly dimmer', { top: /^Shelly Dimmer/ }],
  ['shelly plug', { top: /^Shelly Plug/ }],
  ['shelly pro 3em', { top: /^Shelly Pro 3EM/ }],
  ['shelly h&t', { top: /^Shelly H&T/ }],
  ['shelly 2pm', { top: /^Shelly 2PM/ }],
  ['shelly gen4', { top3: /Gen4/ }],
  ['shelly blu', { top: /^Shelly BLU/ }],
  ['shelly roleta', { top: /roletový/ }],
  ['chytrá domácnost', { min: 15, any: /Shelly/ }],
  ['wifi relé', { top3: /Wi-Fi relé|relé Wi-Fi/i }],
  ['shelly relé wifi', { top3: /^Shelly/, same: 'wifi relé shelly' }],
  ['chytrá zásuvka', { top3: /[Cc]hytrá zásuvka/ }],
  ['smart zásuvka', { top3: /[Cc]hytrá zásuvka/ }],
  ['stmívač wifi', { top: /Shelly Dimmer/ }],
  ['zigbee brána', { top: /Zigbee brána/ }],
  ['sonoff', { top: /^Sonoff/ }],
  ['netatmo', { top3: /Netatmo/ }],
  ['gosmart', { top3: /GoSmart/ }],
  ['chytrý termostat', { top: /Chytrý termostat/ }],
  ['senzor teploty', { top: /senzor teploty/ }],
]);

// ===== Nářadí =====
add('nářadí', [
  ['knipex', { top3: /KNIPEX/, min: 10 }],
  ['kleště', { top3: /kleště/i, min: 10 }],
  ['kombinované kleště', { top: /kombinované kleště/ }],
  ['krimpovací kleště', { top3: /[Kk]rimpovací kleště|Lisovací kleště/ }],
  ['odizolovací kleště', { top: /odizolovací kleště/ }],
  ['šroubovák', { top3: /[Šš]roubovák/ }],
  ['sada šroubováků', { top: /sada .*šroubováků/ }],
  ['bity', { any: /Hrot|bit/i, min: 20 }],
  ['bit ph2', { any: /Hrot phillips PH2/ }],
  ['bity tx25', { top: /Hrot Torx TX25/ }],
  ['vrták 8', { top3: /Vrták .*8,0x/ }],
  ['sds plus vrták', { top3: /Vrták .*SDS plus/, min: 20 }],
  ['vrták do betonu', { top3: /Vrták vidiový/ }],
  ['řezný kotouč', { top3: /Řezný kotouč/ }],
  ['brusný kotouč 125', { top3: /brusný kotouč.*125|125.*brusný kotouč/i }],
  ['aku vrtačka', { top3: /aku .*vrtačka|Akumulátorová vrtačka/i }],
  ['aku šroubovák', { top: /aku vrtací šroubovák/ }],
  ['bosch', { top3: /^BOSCH/ }],
  ['akumulátor 18v', { top: /akumulátor GBA 18V/, none: /vrtačka|šroubovák|kladivo/ }],
  ['flexibilní nástavec', { top3: /flexibilní nástavec/i }],
  ['pistole na silikon', { top3: /Dávkovací pistole|pistole na kartuše/i }],
  ['pistole na pěnu', { top3: /[Pp]istole na (PU|PUR) pěny/ }],
  ['vrtací kladivo', { top: /vrtací kladivo/ }],
  ['úhlová bruska', { top: /úhlová bruska/ }],
  ['rukavice', { top3: /Rukavice/ }],
  ['stanley', { top3: /STANLEY/ }],
  ['dewalt', { top: /DEWALT/i }],
  ['kabelové nůžky', { top: /kabelové nůžky/ }],
  ['štípací kleště', { top: /štípací kleště/ }],
]);

// ===== Kódy, EAN, modely =====
// ===== 3.3.2: pořadí (název výrobku před příslušenstvím), jednotky, značení žil (audit 12/2026) =====
add('relevance 3.3.2', [
  ['turbošrouby', { top3: /^Den Braven Turbo šroub /, min: 10 }],
  ['kabely', { top3: /^Kabel /, min: 500 }],
  ['vruty do dřeva', { top3: /Vrut do dřeva/ }],
  ['vodiče', { top3: /^Vodič /i }],
  ['jistič 16 A', { top3: /jistič.*16A/i, same: 'jistič 16a' }],
  ['jističe 16a', { top3: /jistič.*16A/i, same: 'jistič 16a' }],
  ['zásuvka ip44', { top3: /^(?!EMOS)/, min: 100 }],
  ['sanitární silikon', { top3: /Sanitární.*silikon/i, min: 10 }],
  ['silikon sanitární', { top3: /Sanitární.*silikon/i, same: 'sanitární silikon' }],
  ['cyky 3cx2,5', { top: /CYKY-J 3x2,5 \(C\)/, none: /CYKY-O/ }],
  ['cyky 3c x 1,5', { top: /CYKY-J 3x1,5 \(C\)/ }],
  ['cyky 3jx2,5', { top: /CYKY-J 3x2,5/ }],
  ['h05vv-f 4g1,5', { top: /H05VV-F 4Gx1,5/, none: /5Gx/ }],
  ['h05vv-f 5gx2,5', { top: /H05VV-F 5Gx2,5/ }],
  ['j-y(st)y', { top: /J-Y\/ST\/Y/, max: 3 }],
  ['jysty', { top: /J-Y\/ST\/Y/, none: /JYTY/ }],
  ['saltek svodic slp-275 v/4, typ2', { top: /SLP-275 V\/4/ }],
  ['kabel 2 a 3 žíly', { none: /^$/ }],
]);

// 3.4: výrobek před příslušenstvím (podstatné jméno názvu, přídavná jména před ním), převažující skupina kategorií
// u obecného slova, značka ≠ název výrobku, účelové dotazy (celý dotaz → ověřený cíl s poznámkou)
add('relevance 3.4', [
  ['jističe', { top5: /^(?!.*[Kk]ryt)(?:Jistič |\S+ jistič )/, min: 300 }],
  ['jistič', { top5: /^(?!.*[Kk]ryt)(?:Jistič |\S+ jistič )/ }],
  ['šrouby', { top5: /^(?!.*PLOMB)HASPL Šroub /, min: 500 }],
  ['šroub', { top5: /^(?!.*PLOMB)HASPL Šroub / }],
  ['svorky', { top5: /^(?!.*(KOMPAKT|Telegrafické))(?:Svorka|\S+ svorka)/ }],
  ['silikon transparentní', { top3: /[Ss]ilikon.* transparentní$/, top: /^(?!.*akryl)/ }],
  ['chemické', { top3: /[Cc]hemick/, top: /[Cc]hemická kotva/ }],
  ['šroubové', { top: /Šroubové hřebíky/ }],
  ['pistole na pěnu', { top3: /[Pp]istole na (PU|PUR) pěny/ }],
  ['montážní pěna', { top: /Montážní pěna/ }],
  ['silikon do koupelny', { all: /Sanitární.*silikon/i, min: 5 }],
  ['silikon do sprchy', { all: /Sanitární.*silikon/i, min: 5 }],
  ['koupelnový silikon', { all: /Sanitární.*silikon/i, min: 5 }],
  ['vruty do pergoly', { top10: /Vrut konstrukční/ }],
  ['pěna na montáž oken', { top5: /[Mm]ontážní pěna/ }],
  ['kabel do země', { all: /CYKY/, min: 5 }],
  ['montáž sádrokartonu', { top10: /s[aá]drokarton|SDK/i }],
  ['izolace střechy', { all: /hydroizolace/i }],
  ['voděodolná zásuvka', { top10: /IP[ -]?(44|54|55|65|66|67)/i, min: 20 }], // krytí může být jen v parametrech (WS 101: ip44)
  ['zásuvka voděodolná', { same: 'voděodolná zásuvka' }],
  ['elektroinstalační čokoláda', { all: /[Ss]vorkovnice lámací/, min: 3 }],
  ['čokoláda', { top3: /[Ss]vorkovnice lámací/ }],
  ['jistic 3f b16', { all: /3P/, min: 1 }],
  ['jistic 1f b16', { all: /1P/, min: 1 }],
  // co se měnit nesmí: přesné kódy, rozměry a značky
  ['oez', { top3: /^OEZ/ }],
  ['vrut 6x120', { all: /6,0x120|6x120/ }],
  ['silikon 310 ml', { all: /310 ?ml/i }],
]);

add('kódy', [
  // označení výrobce s více pomlčkami / tečkami: z názvu produktu zkopírovaný kód musí produkt najít (audit 12/2026)
  ['ekc-3-36', { top: /EKC-3-36/, max: 1 }],
  ['ekc 3 36', { top: /EKC-3-36/, max: 1 }],
  ['oez kryt koncovy ekc-3-36', { top: /EKC-3-36/, max: 1 }],
  ['da-275-df10', { top: /DA-275-DF10/, max: 1 }],
  ['saltek svodic da-275-df10, typ3,', { top: /DA-275-DF10/, max: 1 }],
  ['99.02.0.230.98', { top: /99\.02\.0\.230\.98/, max: 1 }],
  ['finder 99.02.0.230.98', { top: /99\.02\.0\.230\.98/, max: 1 }],
  ['g-3l-1000/16', { top: /G-3L-1000\/16/, max: 1 }],
  ['propojovaci lista eleman g-3l-1000/16', { top: /G-3L-1000\/16/, max: 1 }],
  ['pe 7-f2', { top: /PE 7-F2/, none: /PE 12|PE 15/ }],
  ['kabel 1-cxkh-r (j)', { top: /1-CXKH-R/, none: /1-CXKH-V/ }],
  ['j-y/st/y 1x2x0,8', { top: /J-Y\/ST\/Y 1X2X0,8/ }],
  ['h07v-k/u', { top: /H07V-K\/U/ }],
  ['EL_KAB_17022', { top: /CYKY-J 3x2,5/, max: 1 }],
  ['8595067500652', { top: /CYKY-J 3x2,5/, max: 1 }],
  ['8590125416401', { top: /LTN-16B-1 /, max: 1 }],
  ['LTN-16B-1', { top: /LTN-16B-1 /, none: /LTN-16B-1N/ }],
  ['41640', { top: /41640/ }],
  ['CH_23191', { top: /WOLF PROFI.*pistolová/, max: 1 }],
  ['KCHMWOLFWPU01102AUT', { top: /WOLF PROFI.*pistolová/, max: 1 }],
  ['SOH15A', { top: /Silikonová omítka/, max: 1 }],
  ['3553-05289', { top3: /3553-05289/, max: 3 }],
  ['5011-A3503', { top: /5011-A3503/, max: 1 }],
  ['5011a3503', { top: /5011-A3503/ }],
  ['VKS080050ZHDTXZZ00200', { top: /Vrut konstrukční 5,0x80 zápust.hl. TX25 ZZ/, max: 1 }],
  ['975110', { top: /KNIPEX na konektory RJ45 975110/ }],
  ['S201-B16', { top: /S201-B16/ }],
  ['A9F03110', { top: /A9F03110/ }],
  ['PL6-16/B/1', { top: /PL6-16\/B\/1/ }],
  ['TST_002', { top: /Shelly 1PM Gen3/, max: 1 }],
  ['4003773043171', { top: /975110/, max: 1 }],
]);

// ===== Překlepy, diakritika, mezery, spojená a rozdělená slova =====
add('překlepy', [
  ['shlelly', { top10: /^Shelly/i }],
  ['shely', { top10: /^Shelly/i }],
  ['shellly', { top10: /^Shelly/i }],
  ['seh lly', { top10: /^Shelly/i }],
  ['shelly1pm', { top: /^Shelly (Plus )?1PM/ }],
  ['shelly 1 pm', { top3: /1PM/ }],
  ['shelly gen 3', { top3: /Gen3/ }],
  ['multimter', { top3: /multimetr/i }],
  ['mulitmetr', { top3: /multimetr/i }],
  ['multi metr', { top3: /multimetr/i }],
  ['zkousceka', { top3: /zkoušečka/i }],
  ['zkousecka', { top3: /zkoušečka/i }],
  ['zkoušečak', { top3: /zkoušečka/i }],
  ['krimpovkac', { top3: /kleště/i, none: /kontakt/i }],
  ['jisitc', { top10: /jistič/i }],
  ['jistic', { top10: /jistič/i }],
  ['jistuc', { top10: /jistič/i }],
  ['jisstič', { top10: /jistič/i }],
  ['chranic', { top10: /chránič/i }],
  ['silikom', { top3: /silikon/i }],
  ['silikoon', { top3: /silikon/i }],
  ['hmozdinki', { top3: /Hmoždinka/ }],
  ['hmozdinla', { top3: /Hmoždinka/ }],
  ['vurty', { top3: /[Vv]rut/ }],
  ['vruyt', { top3: /[Vv]rut/ }],
  ['vypinac', { top10: /vypínač/i }],
  ['zasuvka', { top3: /Zásuvka/i }],
  ['zasuvja', { top3: /Zásuvka/i }],
  ['montazni pena', { top3: /montážní pěna/i }],
  ['sroubovak', { top3: /[Šš]roubovák/ }],
  ['odizolovaci klesta', { top: /odizolovací kleště/ }],
  ['kabek', { top3: /^Kabel/ }],
  ['kabrl', { top3: /^Kabel/ }],
  ['kabbel', { top3: /^Kabel/ }],
  ['stmivac', { top3: /stmívač/i }],
  ['rozvodnive', { top3: /rozvodnice/i }],
  ['rozvodnce', { top3: /rozvodnice/i }],
  ['svorkovnce', { top3: /[Ss]vorkovnice/ }],
  ['prodluzovacka', { top3: /PRODLUŽ|Prodlužovací/i }],
  ['termostta', { top3: /termostat/i }],
  ['osb desak', { top3: /^OSB/ }],
  ['cyky3x2,5', { top: /CYKY-J 3x2,5/ }],
  ['JISTIČ', { top10: /jistič/i }],
  ['vypínač   tango', { top3: /Tango/ }],
  ['  zásuvka  ip44 ', { top3: /IP44/ }],
  ['vodovaha', { top: /Vodováha/ }],
  ['klestovy multimetr', { top3: /Klešťový multimetr/ }],
  ['chytra domacnost', { min: 15 }],
  ['zkousecka napeti', { top3: /zkoušečka napětí/i }],
  ['kombinovane kleste', { top: /kombinované kleště/ }],
  ['hmoždinka 10 x 60', { top3: /10x60/ }],
  ['vrut 4 x 40', { top3: /4,0x40/ }],
  ['bezkontaktni zkousecka', { top: /Bezkontaktní zkoušečka|zkoušečka bezkontaktní/i }],
  ['pohybove cidlo', { top3: /Pohybové čidlo/ }],
  ['svorka vago', { top3: /WAGO/ }],
  ['rozvodnice 24 modulu', { top3: /24M/ }],
  ['rozvodnice 12 modulů', { top3: /12M/ }],
]);

// ===== Slang, zkratky, synonyma =====
add('slang a synonyma', [
  ['fíčko', { top10: /chránič/i, none: /^(ABB |EATON |OEZ |ETI )?[Jj]istič /, min: 50 }],
  ['proudák', { top10: /chránič/i }],
  ['klešťák', { top: /Klešťový multimetr/ }],
  ['mulťák', { top3: /multimetr/i }],
  ['vadaska', { top: /dvoupólová zkoušečka/i, min: 10 }],
  ['vadačka', { top: /dvoupólová zkoušečka/i }],
  ['vadaksa', { top: /dvoupólová zkoušečka/i }],
  ['vadaška fluke', { top3: /fluke/i, all: /fluke/i }],
  ['vadaska bezkontaktni', { all: /bezkontaktní/i, max: 5 }],
  ['dvoupólová vadaska', { all: /dvoupólová/i }],
  ['krimpovačky', { top3: /kleště/i, none: /kontakt/i }],
  ['odizolovačky', { top: /odizolovací kleště/ }],
  ['akučka', { top3: /aku|Akumulátorová/i, none: /akumulátor GBA/ }],
  ['smart home', { min: 15, any: /Shelly/ }],
  ['měřák spotřeby', { top3: /měřič spotřeby/i }],
  ['husí krk', { top: /flexibilní nástavec/i }],
  ['závitovka', { top3: /Závitová tyč/ }],
  ['wagovka', { top3: /WAGO/ }],
  ['osbčko', { top3: /^OSB/ }],
  ['penetrák', { top3: /penetrace/i }],
  ['terasovka', { top3: /[Tt]erasové prkno/ }],
  ['imbus', { min: 50 }],
  ['inbus', { min: 50 }],
  ['inox matice', { top3: /Matice .*(A2|nerez)/ }],
  ['rozvaděč', { top3: /Rozvaděč/, min: 300 }],
  ['jistič s chráničem', { any: /KOMBI/ }],
  ['prodlužovačka', { top3: /PRODLUŽ|Prodlužovací/i }],
  ['pur pěna', { top3: /pěna/i }],
  ['perlinka', { top3: /perlinka/i }],
  ['flexi nástavec', { top3: /flexibilní nástavec/i }],
  ['zigbee', { any: /Zigbee/ }],
  ['wi-fi relé', { top3: /Wi-Fi relé|relé Wi-Fi/i }],
  ['multimetr klešťový', { top3: /Klešťový multimetr/, same: 'klešťový multimetr' }],
  ['tango vypínač bílý', { same: 'vypínač tango bílý' }],
]);

// ===== Dotazy zákazníků z GA4 bez výsledku (24. 11. – 22. 12. 2026), opraveno ve 3.6.2 =====
add('GA4 12/2026', [
  ['nerezové matice', { top3: /Matice .*nerez/, all: /Matice/i, min: 20 }],
  ['nerezové matky', { top3: /Matice .*nerez/ }],
  ['nerezový šroub', { top3: /Šroub .*nerez/ }],
  ['vruty nerezové', { top3: /Vrut .*nerez/i }],
  ['nerezových šroubů m8', { all: /M8/, top3: /nerez/ }],
  ['imbusový šroub', { top3: /imbus/ }],
  ['imbusový šroub se zápustnou hlavou', { top3: /zápust.*imbus/ }],
  ['šrouby s čočkovou hlavou', { top3: /DIN 7985/ }],
  ['hliníkové nýty', { top3: /Nýt trhací AlSt/ }],
  ['krabice venkovni', { all: /krabice.*IP(54|55|6\d)/i, min: 5 }],
  ['Krabice venkovni rozvodné', { all: /krabice.*IP(54|55|6\d)/i, min: 5 }],
  ['Krabice venkovni rozvo', { all: /krabice.*IP(54|55|6\d)/i, min: 5 }],
  ['venkovní krabice', { same: 'krabice venkovní' }],
  ['Vypínač venkovní', { top3: /(vypínač|spínač|přepínač).*IP(44|5\d|6\d)/i, none: /IP20/, min: 50 }],
  ['vypinac venkovni', { same: 'venkovní vypínač' }],
  ['zásuvka venkovní', { same: 'venkovní zásuvka' }],
  ['dvoupolovy vypinac', { top3: /dvojpólový/ }],
  ['dvoupólový jistič', { top: /2P/, none: /\b3P\b/ }],
  ['třípólový jistič b16', { all: /3P/, top3: /B16/ }],
  ['trojrámeček abb tango', { all: /Rámeček trojnásobný.*Tango/ }],
  ['zasuvka 380', { top3: /400V/ }],
  ['zasuvka 380 v', { same: 'zásuvka 400v' }],
  ['zasuvka 5 kolik', { top3: /5P|5pól/ }],
  ['abb time zasuvka na internet', { all: /Time/, top3: /komunikační|datov|telefonní/ }],
  ['internetová zásuvka', { top3: /komunikační|datové/ }],
  ['vodič cyky 6', { all: /CYKY.*x6 / }],
  ['krimpovač', { none: /kontakt/i }],
]);

// ===== Technické parametry: přesné hodnoty =====
add('parametry', [
  ['m8', { top3: /M8\b/, none: /M80/ }],
  ['m80', { empty: true }],
  ['25 kg', { top3: /25 kg/, none: /25 ml/ }],
  ['310 ml', { top3: /310 ml/ }],
  ['3x1,5', { top3: /3[xX]1,5/, none: /3x2,5/ }],
  ['30ma', { top3: /30MA|30mA|0,03/i, none: /300mA/ }],
  ['300ma', { top3: /300mA|0[.,]3\b/i }],
  ['ip65', { top3: /IP65/, none: /IP44\b(?!.*IP65)/ }],
  ['tx20', { top3: /TX20/, none: /TX25(?!.*TX20)/ }],
  ['cat5e', { top3: /CAT5E/i }],
  ['400v', { top3: /400V/ }],
  ['c16', { top3: /C16/, none: /B16(?!.*C16)/ }],
  ['b10', { top3: /B10/, none: /C10(?!.*B10)/ }],
  ['6x60', { top3: /6(,0)?x60/ }],
  ['16a', { top3: /16A/i }],
  ['jistič 3p', { top3: /3P/ }],
  ['jistič 3 p', { top3: /3P/ }],
  ['osb 15', { top3: /\/15 /, none: /\/18 |\/12 / }],
  ['vrut 3,5x35', { top3: /3,5x35/ }],
  ['vrut 3.5x35', { top3: /3,5x35/ }],
  ['šroub m6x20', { top3: /M6x20/, none: /M6x200/ }],
  ['kabel 5x2,5', { top3: /5 ?[xX] ?2,5/ }],
  ['10ka', { top3: /10kA/i }],
  ['shelly 16 a', { top3: /16 A/ }],
]);

// ===== Negativní dotazy (sortiment nemá, nesmí nic nesmyslného vrátit) =====
add('negativní', [
  ['xyzqw', { empty: true }],
  ['iphone', { empty: true }],
  ['pizza', { empty: true }],
  ['lednička', { empty: true }],
  ['bezdrátová sluchátka', { empty: true }],
  ['notebook', { empty: true }],
  ['televize', { top3: /televizní/ }],
  ['kolo', { empty: true }],
  ['autobaterie', { empty: true }],
]);

export const DOTAZY = D;

// Vyhodnocení jednoho dotazu nad hotovým enginem → seznam chyb (prázdný = OK)
export function check(engine, c) {
  const err = [];
  const r = engine.search(c.q, 2000);
  const nm = r.items.map(i => i.name);
  const one = (re, n, label) => { for (let k = 0; k < Math.min(n, nm.length); k++) if (!re.test(nm[k])) { err.push(`${label}: ${k + 1}. „${nm[k]}“ ≁ ${re}`); return; } if (!nm.length) err.push(`${label}: žádný výsledek`); };
  if (c.empty && r.total) err.push(`čekáno nic, nalezeno ${r.total}: „${nm[0]}“`);
  if (c.top) one(c.top, 1, 'top');
  if (c.top3) one(c.top3, 3, 'top3');
  if (c.top5) one(c.top5, 5, 'top5');
  if (c.top10) one(c.top10, 10, 'top10');
  if (c.any && !nm.slice(0, 10).some(n => c.any.test(n))) err.push(`any: nic z prvních 10 ≁ ${c.any}`);
  if (c.all) { const b = nm.find(n => !c.all.test(n)); if (b) err.push(`all: „${b}“ ≁ ${c.all}`); }
  if (c.none) { const b = nm.find(n => c.none.test(n)); if (b) err.push(`none: „${b}“ ~ ${c.none}`); }
  if (c.min != null && r.total < c.min) err.push(`min ${c.min}, nalezeno ${r.total}`);
  if (c.max != null && r.total > c.max) err.push(`max ${c.max}, nalezeno ${r.total}`);
  if (c.same) {
    const a = new Set(nm.slice(0, 20)), b = engine.search(c.same, 20).items.map(i => i.name);
    if (!b.length || b.some(n => !a.has(n)) || a.size !== b.length) err.push(`same: jiný výsledek než „${c.same}“`);
  }
  return err;
}
