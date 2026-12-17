// Stáhne produktový feed (formát Heureka) a postaví z něj kompaktní vyhledávací index.
// Produkty, které ve feedu chybí (např. vyřazené z Heureky), doplní z mapy webu (sitemap) a jejich stránek.
// Použití: node build-index.mjs [výstupní složka]
// Proměnné: FEED_URL (URL nebo cesta k souboru), MIN_ITEMS (pojistka proti prázdnému feedu),
//           SITEMAP_URL (prázdná hodnota = nedoplňovat z webu), EXTRA_MAX (max. počet stránek k doplnění),
//           PREV_INDEX_URL (minulý index, URL nebo soubor – zdroj už zjištěných jednotek a záloha; prázdná hodnota = nepoužít),
//           UNIT_PAGES (max. počet stránek výpisu kategorií za jeden build; 0 = jednotky nezjišťovat),
//           MAX_DROP (největší povolený pokles počtu produktů proti minulému indexu, výchozí 0.1 = 10 %),
//           RETRY_DELAY_MS (pauza mezi pokusy o stažení feedu, výchozí 20 s),
//           CARRY_MISSING=1 (jen se SITEMAP_URL='': produkty mimo feed převzít z minulého indexu – zkouška offline),
//           MENU_URL (stránka s menu kategorií pro ověřené odkazy kategorií, výchozí titulní stránka; '' = nenačítat)
//
// Bezpečné zveřejnění (12/2026): když feed nejde stáhnout (Shoptet dočasně blokuje IP adresu běhu – HTTP 403
// „Access temporarily blocked“), je neúplný, nebo nový index neprojde kontrolou (checkIndex: počet, pokles,
// ceny, kontrolní dotazy ve stabilní i zkušební verzi), zveřejní se beze změny MINULÝ index a status.json
// řekne proč. Skripty (search-v3.js…) se zveřejní vždy. Produkt ze sitemap, jehož stránku se dnes nepodařilo
// načíst, se převezme z minulého indexu – výpadek webu z indexu nic nevymaže.
//
// Vyhledávací slova (pozice 9) = veřejné parametry z feedu (typ, řada, barva, materiál, proud, napětí, krytí…)
// + objednací kód + keywords.json (nepovinný ruční export, když existuje). Nové produkty, značky a parametry
// se tak do vyhledávání dostanou bez ručního exportu.
//
// Prodejní jednotka (ks / bal / m …) v Heureka feedu není, je jen na webu („189 Kč / bal“). Build ji čte
// z výpisů kategorií (20 produktů na stránku) – každou noc nejvýš UNIT_PAGES stránek, po dvou souběžně
// s pauzou, od nejdéle nekontrolované kategorie. Už zjištěné jednotky přebírá z minulého indexu (jen z kategorií
// zkontrolovaných před nejvýš UNIT_MAX_AGE dny), takže se e-shop prochází postupně a nezatěžuje; změněná jednotka
// se přepíše při další kontrole kategorie (cyklus ≈ 5 nocí), produkt zmizelý z výpisu jednotku ztratí. Obsah balení („1000 ks“) je parametr „Obsah balení“ přímo ve feedu.
// Údaj, který se nepodaří zjistit, zůstane prázdný – nic se nedomýšlí.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { normPack, pageUnit, refreshUnits } from './build-units.mjs';
import { parseFeed, pageParams, paramWords, orderCode, mergeKw, fetchText, feedComplete, checkIndex, decode, BlockedError } from './build-feed.mjs';
import { writeRelease, releaseConfig } from './release.mjs';
import { parseMenu, categoryLinks, carryLinks, qualityReport } from './build-quality.mjs';
import { readPopData, popularity, applyPop } from './build-pop.mjs';

const require = createRequire(import.meta.url);
const FEED = process.env.FEED_URL || 'https://www.promontaz.cz/heureka/export/products.xml';
const SITEMAP = process.env.SITEMAP_URL ?? 'https://www.promontaz.cz/sitemap.xml';
const EXTRA_MAX = Number(process.env.EXTRA_MAX || 3000);
const OUT = process.argv[2] || 'public';
const MIN_ITEMS = Number(process.env.MIN_ITEMS || 1000);
const MAX_DROP = Number(process.env.MAX_DROP ?? 0.1);
const PREV_INDEX = process.env.PREV_INDEX_URL ?? 'https://dotejdne-cmd.github.io/promontaz-search/index.json';
const UNIT_PAGES = Number(process.env.UNIT_PAGES ?? 200);
const UNIT_MAX_AGE = Number(process.env.UNIT_MAX_AGE ?? 14);   // dní; starší jednotka se zahodí (nic nezůstane zastaralé)
const RETRY_DELAY = Number(process.env.RETRY_DELAY_MS ?? 20000);
const CARRY_MAX_AGE = Number(process.env.CARRY_MAX_AGE ?? 7);   // dní: produkt převzatý z minulého indexu (stránka/sitemap nedostupná) po týdnu vypadne
const MENU = process.env.MENU_URL ?? 'https://www.promontaz.cz/';   // titulní stránka s menu kategorií ('' = nenačítat)
const POP_DIR = process.env.POP_DIR ?? 'data';   // podklady popularity: poptavka.tsv, prodejnost.tsv ('' = bez popularity)
const TODAY = Math.floor(Date.now() / 864e5);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const log = (m) => console.warn(`  ${m}`);
const warn = (m) => console.log(`::warning::${m}`);
const getText = (url, o = {}) => fetchText(url, { tries: 2, delay: 3000, timeout: 30000, log, ...o });

// ===== minulý index (jednotky, převzetí produktů, záloha) =====
let prev = null;
if (PREV_INDEX) {
  try {
    prev = JSON.parse(/^https?:/i.test(PREV_INDEX) ? await fetchText(PREV_INDEX, { tries: 3, delay: 5000, log }) : fs.readFileSync(PREV_INDEX, 'utf8'));
    if (!Array.isArray(prev.items)) prev = null;
    else console.log(`Minulý index: ${prev.items.length} produktů (build ${prev.built})`);
  } catch (e) {
    console.warn(`Minulý index nenačten (${e.message}) – bez zálohy a bez převzatých jednotek`);
  }
}
const prevByUrl = new Map();
if (prev) prev.items.forEach(it => prevByUrl.set((prev.base || '') + it[1], it));
const carryDay = {};   // adresa → den, kdy byl produkt poprvé převzat z minulého indexu (zapisuje se do indexu: carry)
let carryExpired = 0;
function fromPrev(url) {
  const it = prevByUrl.get(url);
  if (!it) return null;
  const first = (prev.carry && prev.carry[url]) ?? TODAY;
  if (TODAY - first > CARRY_MAX_AGE) { carryExpired++; return null; }   // nepotvrzený produkt nezůstává navždy
  carryDay[url] = first;
  const img = it[2] ? (/^https?:/.test(it[2]) ? it[2] : (prev.imgBase || '') + it[2]) : '';
  return {
    name: it[0], url, img, price: it[3] == null ? NaN : it[3], manu: prev.manus[it[4]] || '', cat: prev.cats[it[6]] || '',
    codes: new Set(String(it[5] || '').split(' ').filter(Boolean)), stock: it[7] ? 1 : 0, variants: it[8] ? 2 : 1,
    unit: '', pack: it[11] || '', words: new Set(String(it[9] || '').split(' ').filter(Boolean)), carried: true,
  };
}

// ===== záloha: zveřejnit minulý index beze změny =====
async function publishPrevious(reason) {
  if (!prev) throw new Error(`${reason}. Minulý index není k dispozici – nic nezveřejňuji, na webu zůstává stávající stav.`);
  warn(`Index NEaktualizován: ${reason}. Zveřejňuji minulý index (${prev.items.length} produktů, build ${prev.built}).`);
  // Záloha nesmí držet odstraněné produkty: je-li dostupná mapa webu (jiná adresa než feed), vyřadí se z ní produkty,
  // které už na webu nejsou. Nedostupná/nepřesvědčivá mapa → beze změny. Stáří zálohy hlídá check-status (chyba po 3 dnech).
  let removed = 0;
  if (SITEMAP) {
    try {
      const live = new Set((await sitemapUrls()).map(u => u.split('?')[0].split('#')[0]));
      const keep = prev.items.filter(it => live.has((prev.base || '') + it[1]));
      const drop = prev.items.length - keep.length;
      if (live.size >= 1000 && keep.length >= prev.items.length * (1 - MAX_DROP)) { removed = drop; prev.items = keep; }
      else console.warn(`Záloha: mapa webu nevypadá úplně (${live.size} adres, vyřadilo by se ${drop}) – beze změny`);
    } catch (e) { console.warn(`Záloha: mapa webu nedostupná (${e.message}) – produkty se nefiltrují`); }
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(prev));
  const rel = await writeRelease(OUT);
  writeStatus({ stav: 'zaloha', duvod: reason, produktu: prev.items.length, vyrazeno: removed, indexBuilt: prev.built });
  console.log(`Vydání: search-v3.js = ${rel.stable}, search-v3-next.js = repo; index = minulý (${prev.built}), vyřazeno z mapy webu: ${removed}`);
}
function writeStatus(s) {
  const st = { ...s, kontrola: new Date().toISOString(), stable: releaseConfig().stable };
  fs.writeFileSync(path.join(OUT, 'status.json'), JSON.stringify(st, null, 1));
}

async function loadFeed() {
  if (!/^https?:/i.test(FEED)) return fs.readFileSync(FEED, 'utf8');
  // 3 pokusy s rostoucí pauzou; blokace IP trvá hodiny → pak záloha a další plánovaný běh
  return fetchText(FEED, { tries: 3, delay: RETRY_DELAY, timeout: 120000, log });
}

async function sitemapUrls() {
  const locsOf = (xml) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => decode(m[1]));
  const root = locsOf(await getText(SITEMAP));
  const subs = root.filter(u => /\.xml(\.gz)?$/i.test(u));
  const out = root.filter(u => !subs.includes(u));
  for (const s of subs) out.push(...locsOf(await getText(s)));
  return out;
}

// Najde v HTML objekt "product": {...} (datová vrstva Shoptetu) a vrátí ho jako JSON.
function extractProduct(html) {
  const key = '"product":';
  let from = 0;
  while ((from = html.indexOf(key, from)) >= 0) {
    const start = html.indexOf('{', from + key.length);
    if (start < 0) return null;
    from += key.length;
    if (!/^\s*$/.test(html.slice(from, start))) continue;
    let depth = 0, inStr = false, esc = false, i = start;
    for (; i < html.length; i++) {
      const ch = html[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) break;
    }
    try {
      const o = JSON.parse(html.slice(start, i + 1));
      if (o && typeof o.name === 'string' && (o.code || o.id)) return o;
    } catch {}
  }
  return null;
}

async function pageProduct(url) {
  const html = await getText(url);
  const o = extractProduct(html);
  if (!o) return null;
  const img = (html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) || [])[1] || '';
  const avail = (html.match(/class="availability-label"[^>]*>([^<]*)</i) || [])[1] || '';
  const codes = [o.code, ...(Array.isArray(o.codes) ? o.codes.map(c => c && c.code) : [])].filter(Boolean).map(String);
  const params = pageParams(html);
  const pk = params.find(p => p[0] === 'Obsah balení');
  const oc = params.filter(p => p[0] === 'Objednací kód' || p[0] === 'EAN').map(p => p[0] === 'EAN' ? { code: p[1].trim(), words: [] } : orderCode(p[1])).filter(Boolean);
  for (const c of oc) codes.push(c.code);
  return {
    name: o.name.trim(),
    url,
    img: decode(img),
    price: Number(o.priceWithVat) > 0 ? Number(o.priceWithVat) : NaN,   // 0 / chybí = „Na dotaz“ (index má null, ne 0 Kč)
    manu: o.manufacturer || '',
    cat: o.defaultCategory || o.currentCategory || '',
    codes: new Set(codes),
    stock: /skladem/i.test(avail) ? 1 : 0,
    variants: o.hasVariants ? 2 : 1,
    unit: pageUnit(html),
    unitFresh: true,   // přečteno dnes přímo ze stránky produktu
    pack: pk ? normPack(pk[1]) : '',
    words: new Set(paramWords(params).concat(...oc.map(c => c.words))),
  };
}

async function runPool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); }));
}

function commonPrefix(list) {
  if (!list.length) return '';
  let p = list[0];
  for (const s of list) {
    let i = 0;
    while (i < p.length && i < s.length && p[i] === s[i]) i++;
    p = p.slice(0, i);
    if (!p) break;
  }
  return p.slice(0, p.lastIndexOf('/') + 1);
}

async function build() {
  // ===== 1) feed =====
  let xml;
  try {
    xml = await loadFeed();
  } catch (e) {
    return await publishPrevious(`feed nejde stáhnout (${e instanceof BlockedError ? 'Shoptet dočasně blokuje IP adresu běhu' : e.message})`);
  }
  if (!feedComplete(xml)) return await publishPrevious(`feed je neúplný (${xml.length} B, chybí <SHOP>…</SHOP>)`);
  const { byUrl, count } = parseFeed(xml);
  xml = null;
  console.log(`Feed: ${count} položek, ${byUrl.size} produktů`);
  const fromFeed = byUrl.size;

  // ===== 2) produkty mimo feed ze sitemap; co dnes nejde načíst, převzít z minulého indexu =====
  let carried = 0;
  if (SITEMAP) {
    try {
      const locs = await sitemapUrls();
      const todo = [...new Set(locs.map(u => u.split('?')[0].split('#')[0]))]
        .filter(u => /^https?:\/\/[^/]+\/[^/]+\/[^/]+\/$/.test(u) && !byUrl.has(u))
        .slice(0, EXTRA_MAX);
      console.log(`Sitemap: ${locs.length} adres, mimo feed ${todo.length} ke kontrole`);
      let added = 0, notProduct = 0, failed = 0, blocked = false;
      await runPool(todo, 3, async (u) => {
        if (blocked) { const p = fromPrev(u); if (p) { byUrl.set(u, p); carried++; } return; }
        try {
          const p = await pageProduct(u);
          if (p) { byUrl.set(u, p); added++; } else notProduct++;
          await sleep(100);
        } catch (e) {
          failed++;
          if (e instanceof BlockedError) blocked = true;
          if (failed <= 5) console.warn(`  chyba: ${e.message}`);
          const p = fromPrev(u);
          if (p) { byUrl.set(u, p); carried++; }
        }
      });
      console.log(`Doplněno z webu: ${added} produktů (stránky bez produktu: ${notProduct}, chyby: ${failed}, převzato z minulého indexu: ${carried}${blocked ? ', zbytek přeskočen – blokace IP' : ''})`);
      if (blocked) warn(`Shoptet během doplňování ze sitemap zablokoval IP běhu; ${carried} produktů převzato z minulého indexu`);
    } catch (e) {
      // sitemap nedostupná: produkty mimo feed převzít z minulého indexu (nic nemizí)
      for (const [u] of prevByUrl) if (!byUrl.has(u)) { const p = fromPrev(u); if (p) { byUrl.set(u, p); carried++; } }
      console.warn(`Doplnění ze sitemap přeskočeno: ${e.message}; převzato z minulého indexu ${carried} produktů`);
    }
  }

  // offline/zkouška (CARRY_MISSING=1, bez sitemap): produkty mimo feed převzít z minulého indexu
  if (!SITEMAP && process.env.CARRY_MISSING === '1') {
    for (const [u] of prevByUrl) if (!byUrl.has(u)) { const p = fromPrev(u); if (p) { byUrl.set(u, p); carried++; } }
    console.log(`Převzato z minulého indexu (CARRY_MISSING): ${carried} produktů`);
  }

  // ===== 3) prodejní jednotky =====
  // Z minulého indexu (jen z kategorií zkontrolovaných před nejvýš UNIT_MAX_AGE dny) a z výpisů kategorií:
  // každou noc nejvýš UNIT_PAGES stránek, od nejdéle nekontrolované kategorie (build-units.mjs → refreshUnits).
  let unitChecked = {}, unitPages = {};
  if (UNIT_PAGES > 0) {
    const origin = (() => { try { return new URL(FEED).origin; } catch { return 'https://www.promontaz.cz'; } })();
    let stop = false;
    const fetchPage = async (url) => {
      if (stop) return '';
      try { const h = await getText(url, { tries: 1 }); await sleep(300); return h; }   // pauza 300 ms po každé stránce
      catch (e) { if (e instanceof BlockedError) stop = true; console.warn(`  jednotky: ${e.message}`); return ''; }
    };
    const r = await refreshUnits({ products: byUrl, prev, origin, today: Math.floor(Date.now() / 864e5), pages: UNIT_PAGES, maxAge: UNIT_MAX_AGE, fetchText: fetchPage });
    unitChecked = r.checked; unitPages = r.unitPages;
    const st = r.stats, known = [...byUrl.values()].filter(p => p.unit).length;
    console.log(`Jednotky: ${known}/${byUrl.size} produktů (z minulého indexu ${st.fromPrev}, zastaralé zahozeny ${st.expired}, ` +
      `dnes nově ${st.found}, změněno ${st.changed}, zmizelo z výpisu ${st.cleared}; ${st.pages} stránek, ` +
      `${st.complete}/${st.cats} kategorií celých, ${st.skipped} odloženo (nevejdou se), chyby ${st.failed}; zkontrolováno ${Object.keys(unitChecked).length} kategorií)`);
  }

  const products = [...byUrl.values()];
  console.log(`Celkem: ${products.length} produktů (z feedu ${fromFeed}, převzato ${carried}); obsah balení u ${products.filter(p => p.pack).length}`);

  // ===== 4) vyhledávací slova: parametry z feedu + objednací kód + keywords.json (nepovinný ruční export) =====
  let kwMap = {};
  if (fs.existsSync('keywords.json')) kwMap = JSON.parse(fs.readFileSync('keywords.json', 'utf8'));
  let withKw = 0, withParam = 0, onlyExport = 0;
  const seen = new Set();
  for (const p of products) {
    const ex = [];
    for (const c of p.codes) if (c in kwMap) { seen.add(c); if (kwMap[c]) ex.push(kwMap[c]); }
    const fromFeedWords = [...(p.words || [])];
    p.kw = mergeKw(p.name, fromFeedWords, ex.join(' '));
    if (p.kw) withKw++;
    if (fromFeedWords.length) withParam++;
    if (!p.carried) {
      const feedOnly = mergeKw(p.name, fromFeedWords);
      const exOnly = ex.join(' ').split(' ').filter(w => w && !feedOnly.split(' ').includes(w) && !p.name.toLowerCase().includes(w));
      if (exOnly.length) onlyExport++;
    }
  }
  const missing = Object.keys(kwMap).filter(c => !seen.has(c));
  console.log(`Vyhledávací slova: ${withKw} produktů (z parametrů feedu ${withParam}; keywords.json ještě něco přidává u ${onlyExport}); ` +
    `kódy z keywords.json mimo web a feed: ${missing.length}`);

  const base = commonPrefix(products.map(p => p.url));
  const imgBase = commonPrefix(products.map(p => p.img).filter(Boolean));
  const cats = [], catIdx = new Map();
  const manus = [], manuIdx = new Map();
  const idx = (arr, map, v) => { if (!map.has(v)) { map.set(v, arr.length); arr.push(v); } return map.get(v); };

  const items = products.map(p => [
    p.name,
    p.url.slice(base.length),
    p.img && p.img.startsWith(imgBase) ? p.img.slice(imgBase.length) : p.img,
    Number.isFinite(p.price) ? Math.round(p.price * 100) / 100 : null,
    idx(manus, manuIdx, p.manu),
    [...p.codes].join(' '),
    idx(cats, catIdx, p.cat),
    p.stock,
    p.variants > 1 ? 1 : 0,
    p.kw || '',
    // nové údaje jen na konec položky (Jarda 3.0.7 / 3.1.1 čte pozice 0–9): prodejní jednotka, obsah balení
    // U produktu s variantami se jednotka nezapisuje: varianty mohou mít různou (pytel × paleta).
    ...((p.variants > 1 ? '' : p.unit) || p.pack ? [p.variants > 1 ? '' : p.unit || '', p.pack || ''] : []),
  ]);
  const data = { v: 1, built: new Date().toISOString(), base, imgBase, cats, manus, items, unitChecked, unitPages, carry: carryDay };

  // ===== 4b) odkazy na kategorie (3.4): jen adresy z menu e-shopu (1 stránka); výpadek → z minulého indexu =====
  try {
    if (!MENU) throw new Error('MENU_URL je prázdné');
    const menu = parseMenu(await getText(MENU, { tries: 2 }));
    if (menu.size < 50) throw new Error(`menu má jen ${menu.size} odkazů`);
    Object.assign(data, categoryLinks(data, menu));
    console.log(`Kategorie: ${data.catUrl.filter(Boolean).length}/${cats.length} s ověřenou adresou (menu ${menu.size} odkazů)`);
  } catch (e) {
    Object.assign(data, carryLinks(data, prev));
    console.warn(`Odkazy kategorií z menu nenačteny (${e.message}); z minulého indexu ${data.catUrl.filter(Boolean).length}`);
  }

  // ===== 4c) popularita pro řazení (3.4.3): poptávka na trhu + hrubá prodejnost (data/*.tsv) → pozice 12, často hledané =====
  // Výpadek (chybí soubory, chyba) zveřejnění neblokuje: index bude bez popularity a řadí se jen podle shody.
  if (POP_DIR) try {
    const t0 = Date.now();
    const pop = popularity(data, require('./search-v3.js'), readPopData(POP_DIR));
    applyPop(data.items, pop.levels);
    if (pop.popular.length) data.popular = pop.popular;
    const st = pop.stats;
    console.log(`Popularita: ${st.sShodou}/${st.dotazu} dotazů poptávky se shodou, prodejnost u ${st.prodejnost} produktů, ` +
      `rozložení ${JSON.stringify(st.rozlozeni)}; často hledané: ${pop.popular.join(', ') || '–'} (${Date.now() - t0} ms)`);
  } catch (e) { console.warn(`Popularita nevypočtena (${e.message}); index bez ní`); }

  // ===== 5) pojistka: nový index musí projít kontrolou ve stabilní i zkušební verzi =====
  const { stable } = releaseConfig();
  const engines = [
    { name: `stabilní ${stable}`, ...require(`./versions/search-v3-${stable}.js`) },
    { name: 'zkušební (repo)', ...require('./search-v3.js') },
  ];
  const bad = checkIndex(data, prev, { minItems: MIN_ITEMS, maxDrop: MAX_DROP, engines });
  if (bad.length) {
    if (!prev) throw new Error(`Index nezveřejňuji: ${bad.join('; ')}`);
    return await publishPrevious(`nový index neprošel kontrolou: ${bad.join('; ')}`);
  }

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(data));
  // ===== 6) kvalita dat (3.4): jen diagnostika do quality.json a status.json, zveřejnění neblokuje =====
  let kvalita = null;
  try {
    const qr = qualityReport(data, prev);
    qr.souhrn.kB = Math.round(fs.statSync(path.join(OUT, 'index.json')).size / 1024);
    if (prev) qr.souhrn.kBPredtim = Math.round(JSON.stringify(prev).length / 1024);
    if (qr.souhrn.kBPredtim && Math.abs(qr.souhrn.kB - qr.souhrn.kBPredtim) > qr.souhrn.kBPredtim * 0.2) qr.upozorneni.push(`velikost indexu ${qr.souhrn.kBPredtim} → ${qr.souhrn.kB} kB`);
    qr.vytvoreno = data.built;
    fs.writeFileSync(path.join(OUT, 'quality.json'), JSON.stringify(qr, null, 1));
    kvalita = qr.souhrn;
    for (const w of qr.upozorneni) warn(`Kvalita dat: ${w}`);
  } catch (e) { console.warn(`Kontrola kvality selhala: ${e.message}`); }
  const rel = await writeRelease(OUT);   // search-v3.js = stabilní verze (package.json), search-v3-next.js = repo
  console.log(`Vydání: search-v3.js = ${rel.stable}, search-v3-next.js = repo`);
  const kb = Math.round(fs.statSync(path.join(OUT, 'index.json')).size / 1024);
  writeStatus({ stav: 'ok', produktu: items.length, zFeedu: fromFeed, prevzato: carried, prevzatoVyprselo: carryExpired, indexBuilt: data.built, kB: kb, kvalita });
  console.log(`Index: ${items.length} produktů, ${kb} kB → ${OUT}/index.json`);
}

await build();
