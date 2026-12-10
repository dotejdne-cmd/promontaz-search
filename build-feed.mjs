// Zdroje a kontroly pro build-index.mjs (testuje test/build.test.mjs a test/build-feed.test.mjs).
// - parseFeed: Heureka feed → produkty, včetně veřejných technických parametrů a objednacího kódu
// - paramWords: parametry → vyhledávací slova (náhrada ručního exportu keywords.json)
// - pageParams: tabulka parametrů ze stránky produktu (produkty, které ve feedu chybí)
// - fetchText: stažení s opakováním; pozná dočasnou blokaci IP Shoptetem („Access temporarily blocked“)
// - checkIndex: pojistka před zveřejněním (počet, pokles proti minulému indexu, ceny, kontrolní dotazy)
// Jen veřejné údaje z veřejného feedu a webu: žádné nákupní ceny, marže, sklad ani dodavatelé.
import zlib from 'node:zlib';
import { normPack } from './build-units.mjs';

export function decode(s) {
  return String(s || '')
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .trim();
}
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) : '';
}
const flat = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/µ/g, 'u');

// ===== parametry → slova =====
// Textové parametry (typ, řada, barva, materiál…): slova bez diakritiky, bez čistých čísel.
const TEXT_PARAMS = new Set(['Typ produktu', 'Produktová řada', 'Provedení', 'Typ kabelu', 'Způsob balení', 'Barva', 'Odstín',
  'Barva pláště', 'Způsob montáže', 'Materiál', 'Povrchová úprava', 'Drážka', 'Tvar hlavy', 'Krytí (IP)', 'Průměr závitu',
  'Kategorie datového kabelu', 'Stínění', 'Materiál vodiče', 'Flexibilita', 'Třída lepidla', 'Dřevina', 'Typ hrany',
  'Druh připojení', 'Typ svodového proudu', 'Použití', 'Typ obalu', 'Zakončení', 'Řada', 'Typ', 'Technologie', 'Komunikace',
  'Protokol', 'Napájení', 'Kategorie měření', 'Funkce', 'Závit', 'DIN']);
// u těchto i čísla (DIN 933, nerez AISI 304)
const NUM_OK = new Set(['DIN', 'Materiál']);
// Elektrické hodnoty s jednotkou: „16 A“ → 16a, „230 V“ → 230v, „30 mA“ → 30ma, „10 kA“ → 10ka (jako v názvech „16A“)
const UNIT_PARAMS = new Set(['Jmenovitý proud', 'Jmenovité napětí', 'Reziduální proud', 'Vypínací schopnost', 'Velikost proudu IEC',
  'Výkon', 'Maximální zatížení', 'Měřicí rozsah napětí', 'Napětí akumulátoru', 'Kapacita akumulátoru']);
const ELEC_UNIT = /^(\d+(?:[.,]\d+)?)\s*(a|ma|ka|v|kv|w|kw|va|kva|ah|mah|hz)$/;

export function paramWords(params) {
  const out = [];
  for (const [rawName, rawVal] of params) {
    const name = String(rawName || '').replace(/\s*:\s*$/, '').trim(), val = decode(rawVal);
    if (!val) continue;
    if (TEXT_PARAMS.has(name)) {
      for (const w of flat(val).split(/[^a-z0-9]+/)) if (w.length >= 2 && (NUM_OK.has(name) || !/^\d+$/.test(w))) out.push(w);
      const joined = flat(val).replace(/[^a-z0-9]/g, '');            // CAT 5E → cat5e, IP 44 → ip44
      if (/\d/.test(joined) && /[a-z]/.test(joined) && joined.length <= 8 && !out.includes(joined)) out.push(joined);
    } else if (UNIT_PARAMS.has(name)) {
      const m = ELEC_UNIT.exec(flat(val).trim());
      if (m) out.push(m[1].replace(',', '.').replace(/\.0+$/, '') + m[2]);
    } else if (name === 'Počet pólů' && /^\d$/.test(val.trim())) {
      out.push(val.trim() + 'p');                                       // 3 → 3p (jako „3P“ v názvech jističů)
    } else if (name === 'Bezhalogenové' && /^ano$/i.test(val.trim())) {
      out.push('bezhalogenovy');
    }
  }
  return out;
}

// Objednací kód (ISBN ve feedu Shoptetu, parametr „Objednací kód“): části do slov, spojený tvar do kódů
export function orderCode(v) {
  const s = decode(v).replace(/\s+/g, ' ').trim();
  if (!s || !/\d/.test(s) || s.length > 40) return null;
  return { code: s.replace(/\s+/g, ''), words: flat(s).split(/[^a-z0-9.]+/).filter(Boolean) };
}

// Slova pro index (pozice 9): parametry + objednací kód + keywords.json, bez slov, která už jsou v názvu
export function mergeKw(name, ...lists) {
  const inName = new Set(flat(name).split(/[^a-z0-9]+/));
  const out = [];
  for (const l of lists) for (const w of (Array.isArray(l) ? l : String(l || '').split(' '))) {
    if (w && !inName.has(w) && !out.includes(w)) out.push(w);
  }
  return out.join(' ');
}

// ===== Heureka feed =====
export function parseFeed(xml) {
  const blocks = String(xml).split(/<SHOPITEM>/i).slice(1);
  const byUrl = new Map();
  for (const b of blocks) {
    const name = tag(b, 'PRODUCTNAME') || tag(b, 'PRODUCT');
    const url = tag(b, 'URL');
    if (!name || !url) continue;
    const key = url.split('?')[0].split('#')[0];
    const price0 = parseFloat(tag(b, 'PRICE_VAT').replace(/\s/g, '').replace(',', '.'));
    const price = price0 > 0 ? price0 : NaN;   // 0 / chybí = „Na dotaz“
    const codes = [tag(b, 'ITEM_ID'), tag(b, 'PRODUCTNO'), tag(b, 'EAN')].filter(Boolean);
    const stock = tag(b, 'DELIVERY_DATE') === '0' ? 1 : 0;
    const params = [...b.matchAll(/<PARAM_NAME>([\s\S]*?)<\/PARAM_NAME>\s*<VAL>([\s\S]*?)<\/VAL>/gi)].map(m => [decode(m[1]), decode(m[2])]);
    const pm = params.find(p => p[0] === 'Obsah balení');
    const pack = pm ? normPack(pm[1]) : '';
    const oc = [orderCode(tag(b, 'ISBN')), ...params.filter(p => p[0] === 'Objednací kód').map(p => orderCode(p[1]))].filter(Boolean);
    const words = paramWords(params).concat(...oc.map(o => o.words));
    for (const o of oc) codes.push(o.code);
    const prev = byUrl.get(key);
    if (prev) {
      // varianta stejného produktu: sloučit kódy a slova, nejnižší cena, skladem pokud je skladem kterákoli
      prev.variants++;
      for (const c of codes) prev.codes.add(c);
      for (const w of words) prev.words.add(w);
      if (Number.isFinite(price) && (!Number.isFinite(prev.price) || price < prev.price)) prev.price = price;
      prev.stock = Math.max(prev.stock, stock);
      if ((tag(b, 'PRODUCT') || name).length < prev.name.length) prev.name = tag(b, 'PRODUCT') || name;
      if (prev.pack !== pack) prev.pack = ''; // varianty s různým balením → údaj nechat prázdný
      continue;
    }
    byUrl.set(key, {
      name, url: key, img: tag(b, 'IMGURL'), price, manu: tag(b, 'MANUFACTURER'), cat: tag(b, 'CATEGORYTEXT'),
      codes: new Set(codes), stock, variants: 1, unit: '', pack, words: new Set(words),
    });
  }
  return { byUrl, count: blocks.length };
}

// ===== stránka produktu: tabulka parametrů =====
export function pageParams(html) {
  const out = [];
  const t = /<table class="detail-parameters">([\s\S]*?)<\/table>/g;
  let m;
  while ((m = t.exec(html))) {
    for (const r of m[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
      const k = decode(r[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').replace(/\s*:\s*$/, '').trim();
      const v = decode(r[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
      if (k && v) out.push([k, v]);
    }
  }
  return out;
}

// ===== stahování =====
// Shoptet při podezřelém provozu dočasně blokuje IP adresu (HTTP 403, stránka „Access temporarily blocked“,
// zruší se sama „během několika hodin“). Opakovat má smysl jen u přechodných chyb; blokace celého běhu
// řeší záloha (poslední funkční index) a další plánovaný běh.
export class BlockedError extends Error {}
const BLOCK_RE = /Access temporarily blocked|Přístup dočasně zablokován/i;
export async function fetchText(url, { tries = 3, delay = 15000, timeout = 60000, ua = 'promontaz-search-builder', fetchImpl = fetch, log = () => {} } = {}) {
  let last;
  for (let a = 0; a < tries; a++) {
    if (a) await new Promise(r => setTimeout(r, delay * a));
    try {
      const res = await fetchImpl(url, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(timeout) });
      const buf = Buffer.from(await res.arrayBuffer());
      const txt = (buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf).toString('utf8');
      if (BLOCK_RE.test(txt.slice(0, 4000))) { last = new BlockedError(`IP dočasně blokována Shoptetem (HTTP ${res.status}) ${url}`); log(last.message); continue; }
      if (res.ok) return txt;
      last = new Error(`HTTP ${res.status} ${url}`);
      if (![408, 425, 429, 500, 502, 503, 504].includes(res.status)) throw last;
      log(last.message);
    } catch (e) {
      if (e === last && !(e instanceof BlockedError)) throw e;
      last = e;
      log(`${url}: ${e.message}`);
    }
  }
  throw last;
}

// Úplný feed: začíná <SHOP>, končí </SHOP> a má položky (useknuté stažení se nezveřejní)
export function feedComplete(xml) {
  const s = String(xml || '');
  return /<SHOP[\s>]/i.test(s.slice(0, 2000)) && /<\/SHOP>\s*$/i.test(s.slice(-200)) && /<SHOPITEM>/i.test(s);
}

// ===== pojistka před zveřejněním =====
// Vrací seznam důvodů, proč index NEzveřejnit (prázdný = v pořádku). engines: [{ name, createEngine, CONFIG }].
export const CANARY = ['vrut', 'kabel', 'hmoždinka', 'jistič', 'zásuvka', 'svorka', 'šroub m8', 'cyky 3x2,5', 'osb', 'silikon'];
export function checkIndex(data, prev, { minItems = 1000, maxDrop = 0.1, engines = [] } = {}) {
  const bad = [];
  const items = data && Array.isArray(data.items) ? data.items : [];
  if (items.length < minItems) bad.push(`jen ${items.length} produktů (minimum ${minItems})`);
  const pi = prev && Array.isArray(prev.items) ? prev.items.length : 0;
  if (pi && items.length < pi * (1 - maxDrop)) bad.push(`pokles z ${pi} na ${items.length} produktů (víc než ${Math.round(maxDrop * 100)} %)`);
  const broken = items.filter(it => !Array.isArray(it) || !it[0] || typeof it[1] !== 'string').length;
  if (broken) bad.push(`${broken} položek bez názvu nebo adresy`);
  const noPrice = items.filter(it => it[3] == null).length;
  if (items.length && noPrice > items.length * 0.05) bad.push(`${noPrice} produktů bez ceny`);
  for (const e of engines) {
    let eng, ref = null;
    try { eng = e.createEngine(data, e.CONFIG); } catch (err) { bad.push(`${e.name}: index nejde načíst (${err.message})`); continue; }
    try { if (prev && pi) ref = e.createEngine(prev, e.CONFIG); } catch {}
    for (const q of CANARY) {
      const now = eng.search(q, 1).total, before = ref ? ref.search(q, 1).total : 0;   // bez minulého indexu nelze srovnat
      if (before > 0 && now === 0) bad.push(`${e.name}: „${q}“ nic nenajde (minulý index: ${ref ? before : '?'})`);
    }
  }
  return bad;
}
