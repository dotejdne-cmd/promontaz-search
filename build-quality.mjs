// Kontrola kvality dat indexu a odkazy na kategorie (3.4).
// Jen diagnostika: nic se nemění v Shoptetu ani v produktových datech. Výsledek jde do public/quality.json
// (podrobnosti, veřejná data katalogu – žádné osobní údaje) a souhrn do status.json. Zveřejnění neblokuje
// (vážné chyby hlídá checkIndex v build-feed.mjs: počet, pokles, ceny, kontrolní dotazy).

// ===== odkazy na kategorie =====
// Menu e-shopu (titulní stránka) = jediný zdroj ověřených adres kategorií. Kategorie produktu se pozná
// z první části jeho adresy (konstrukcni-vruty/vrut-…/ → /konstrukcni-vruty/); použije se, jen když je v menu.
export function parseMenu(html) {
  const out = new Map();
  const re = /<a href="(\/[a-z0-9-]+\/)"[^>]*data-testid="headerMenuItem"[^>]*role="menuitem"[^>]*>\s*(?:<[^>]+>\s*)*([^<]+)/g;
  for (const m of String(html || '').matchAll(re)) {
    const name = decodeEntities(m[2]).replace(/\s+/g, ' ').trim();
    if (name && !out.has(m[1])) out.set(m[1], name);
  }
  return out;
}
function decodeEntities(s) {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)));
}
const segsOf = (c) => String(c || '').split('|').map(x => x.trim()).filter(x => x && x !== 'Heureka.cz');

// catUrl[i] = adresa kategorie (relativně k data.base, „konstrukcni-vruty/“) nebo '' (neověřeno);
// grpUrl = název → adresa pro názvy, které jsou v menu jednoznačné („Šrouby“ → „srouby/“, ne „Příslušenství“).
export function categoryLinks(data, menu) {
  const cats = data.cats || [], items = data.items || [];
  const seg = cats.map(() => new Map());
  for (const it of items) {
    const s = String(it[1] || '').split('/')[0];
    if (s && seg[it[6]]) seg[it[6]].set(s, (seg[it[6]].get(s) || 0) + 1);
  }
  const catUrl = seg.map(m => {
    let best = '', n = 0;
    m.forEach((c, s) => { if (c > n) { best = s; n = c; } });
    return best && menu.has('/' + best + '/') ? best + '/' : '';
  });
  const byName = new Map();
  menu.forEach((name, url) => { const l = byName.get(name) || []; l.push(url); byName.set(name, l); });
  const used = new Set();
  cats.forEach(c => segsOf(c).forEach(s => used.add(s)));
  const grpUrl = {};
  byName.forEach((urls, name) => { if (urls.length === 1 && used.has(name)) grpUrl[name] = urls[0].slice(1); });
  return { catUrl, grpUrl };
}
// menu nejde stáhnout → odkazy z minulého indexu (podle názvu kategorie), nic se nedomýšlí
export function carryLinks(data, prev) {
  if (!prev || !Array.isArray(prev.catUrl)) return { catUrl: (data.cats || []).map(() => ''), grpUrl: {} };
  const old = new Map();
  (prev.cats || []).forEach((c, i) => { if (prev.catUrl[i]) old.set(c, prev.catUrl[i]); });
  return { catUrl: (data.cats || []).map(c => old.get(c) || ''), grpUrl: prev.grpUrl || {} };
}

// ===== kontrola kvality =====
export function eanValid(s) {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(s)) return false;
  const d = s.split('').map(Number), check = d.pop();
  let sum = 0;
  for (let i = d.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += d[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}
// jen GTIN-12/13/14: osmimístná čísla jsou v tomto katalogu často interní kódy dodavatele, ne EAN-8
const looksEan = (s) => /^\d{12,14}$/.test(s);

export function qualityReport(data, prev, { examples = 15 } = {}) {
  const items = data.items || [], base = data.base || '';
  const q = { produktu: items.length, predtim: prev && prev.items ? prev.items.length : null };
  const name = (it) => String(it[0] || '').slice(0, 120);
  const ex = (list) => list.slice(0, examples);
  const noName = [], noUrl = [], badPrice = [], noCat = [], noImg = [], urls = new Map();
  const code = new Map();
  const badEan = [];
  items.forEach((it, id) => {
    if (!it[0] || !String(it[0]).trim()) noName.push(id);
    if (!it[1]) noUrl.push(name(it) || '#' + id);
    else { const u = base + it[1]; urls.set(u, (urls.get(u) || 0) + 1); }
    if (it[3] != null && !(Number.isFinite(it[3]) && it[3] > 0)) badPrice.push(`${name(it)} (${it[3]})`);
    if (!data.cats || !data.cats[it[6]]) noCat.push(name(it));
    if (!it[2]) noImg.push(name(it));
    for (const c of String(it[5] || '').split(' ').filter(Boolean)) {
      if (c === '-' ) continue;
      const l = code.get(c) || []; if (!l.includes(id)) l.push(id); code.set(c, l);
      if (looksEan(c) && !eanValid(c)) badEan.push(`${c} – ${name(it)}`);
    }
  });
  const dups = [...code].filter(([, l]) => l.length > 1);
  const dupEan = dups.filter(([c]) => looksEan(c)), dupOther = dups.filter(([c]) => !looksEan(c));
  const fmtDup = ([c, l]) => `${c}: ${l.slice(0, 4).map(id => name(items[id])).join(' | ')}${l.length > 4 ? ` (+${l.length - 4})` : ''}`;
  q.bezNazvu = noName.length;
  q.bezAdresy = noUrl.length;
  q.duplicitniAdresy = [...urls.values()].filter(n => n > 1).length;
  q.bezCeny = items.filter(it => it[3] == null).length;
  q.neplatnaCena = badPrice.length;
  q.bezKategorie = noCat.length;
  q.bezObrazku = noImg.length;
  // U produktu s variantami (it[8]) index jednotku záměrně nezapisuje (pytel × paleta mají různou), nejde o chybu dat.
  q.bezJednotky = items.filter(it => !it[10] && !it[8]).length;
  q.variantyBezJednotky = items.filter(it => !it[10] && it[8]).length;
  q.duplicitniEAN = dupEan.length;
  q.duplicitniKody = dupOther.length;
  q.neplatneEAN = badEan.length;
  q.kodPomlcka = items.filter(it => String(it[5] || '').split(' ').includes('-')).length;
  // kategorie, které měly v minulém indexu aspoň 5 produktů a teď nemají žádný
  const lost = [];
  if (prev && prev.items && prev.cats) {
    const now = new Set(items.map(it => (data.cats || [])[it[6]]));
    const cnt = new Map();
    prev.items.forEach(it => { const c = prev.cats[it[6]]; cnt.set(c, (cnt.get(c) || 0) + 1); });
    cnt.forEach((n, c) => { if (n >= 5 && !now.has(c)) lost.push(`${c} (${n})`); });
  }
  q.vypadleKategorie = lost.length;
  if (q.predtim) q.zmenaPoctu = Math.round((items.length - q.predtim) / q.predtim * 1000) / 10;
  const detail = {
    priklady: {
      neplatnaCena: ex(badPrice), bezAdresy: ex(noUrl), bezKategorie: ex(noCat), bezObrazku: ex(noImg),
      duplicitniEAN: ex(dupEan.map(fmtDup)), duplicitniKody: ex(dupOther.map(fmtDup)), neplatneEAN: ex(badEan),
      vypadleKategorie: ex(lost),
    },
  };
  // upozornění (jen do logu Actions): co by měl někdo zkontrolovat v Shoptetu
  const warn = [];
  if (q.bezNazvu || q.bezAdresy) warn.push(`${q.bezNazvu + q.bezAdresy} produktů bez názvu/adresy`);
  if (q.neplatnaCena) warn.push(`${q.neplatnaCena} produktů s nulovou/zápornou cenou`);
  if (q.duplicitniKody) warn.push(`${q.duplicitniKody} kódů u více produktů (např. ${detail.priklady.duplicitniKody[0]})`);
  if (q.duplicitniEAN) warn.push(`${q.duplicitniEAN} EAN u více produktů`);
  if (q.neplatneEAN) warn.push(`${q.neplatneEAN} EAN s chybnou kontrolní číslicí`);
  if (q.vypadleKategorie) warn.push(`vypadlé kategorie: ${detail.priklady.vypadleKategorie.join(', ')}`);
  if (q.zmenaPoctu != null && Math.abs(q.zmenaPoctu) >= 5) warn.push(`počet produktů ${q.zmenaPoctu > 0 ? '+' : ''}${q.zmenaPoctu} %`);
  return { souhrn: q, ...detail, upozorneni: warn };
}
