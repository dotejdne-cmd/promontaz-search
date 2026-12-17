// Sestavení vydání pro GitHub Pages (volá build-index.mjs; samostatně: node release.mjs <výstup> [--index-from URL]).
//   search-v3.js       = channel.js + versions/search-v3-<psearch.stable>.js   ← to vkládá Shoptet (zákazníci)
//   search-v3-next.js  = search-v3.js z repa (nejnovější, otestovaná verze)    ← jen s ?psearch3=next
//   search-v3-<v>.js   = každá verze z versions/ (neměnné, pro rollback a srovnání)
// Rollback: v package.json změnit psearch.stable na předchozí verzi a zveřejnit (push do main,
// nebo Actions → „Vyhledávací index“ → Run workflow → „rychle“ = jen přepnout, index se převezme z webu).
//
// Minifikace (od psearch.minifyFrom, tj. 3.4.2): zveřejněné skripty dané a novější verze se zmenší nástrojem
// terser v přesně připnuté verzi (package.json + package-lock.json, npm ci) s pevným nastavením MINIFY →
// stejný vstup = bajtově stejný výstup. Čitelné zdroje zůstávají v repozitáři (versions/, search-v3.js)
// a jako zdrojové mapy (*.js.map, načte je jen vývojářský nástroj prohlížeče). Starší verze (3.4.1 a dříve)
// se zveřejňují beze změny, takže rollback vrátí přesně dříve otestovaný soubor.
// Vypnutí bez změny verze: psearch.minify = false → všechny skripty čitelné.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const REPO = 'https://github.com/dotejdne-cmd/promontaz-search';

// Nastavení terseru – měnit jen s novým vydáním (mění výstup). ecma 5: kód se nepřepíše do novější syntaxe,
// safari10: obchází chyby starých Safari; komentáře pryč kromě hlavičky (preamble).
export const MINIFY = Object.freeze({ ecma: 5, safari10: true, compress: { passes: 2 }, mangle: true, format: { comments: false } });

export function cmpVersion(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

export function releaseConfig(root = ROOT) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const ps = pkg.psearch || {};
  const stable = ps.stable;
  if (!stable || !fs.existsSync(path.join(root, 'versions', `search-v3-${stable}.js`))) {
    throw new Error(`psearch.stable = ${stable}: chybí versions/search-v3-${stable}.js – nic nezveřejňuji`);
  }
  // od 3.4 stabilní verze načítá modul seznamu materiálu stejné verze
  const src = fs.readFileSync(path.join(root, 'versions', `search-v3-${stable}.js`), 'utf8');
  if (/search-v3-material-/.test(src) && !fs.existsSync(path.join(root, 'versions', `search-v3-material-${stable}.js`))) {
    throw new Error(`psearch.stable = ${stable}: chybí versions/search-v3-material-${stable}.js – nic nezveřejňuji`);
  }
  const minifyFrom = ps.minify === false ? null : (ps.minifyFrom || null);
  return { stable, minifyFrom };
}

// verze v kódu (var VERSION = '…') – pro search-v3-next.js a jeho modul
export function sourceVersion(code) {
  const m = /var VERSION = '(\d+\.\d+\.\d+)'/.exec(code);
  return m ? m[1] : null;
}

const terserCache = new Map();   // podle kořene repozitáře (každý má svůj package.json a node_modules)
function loadTerser(root) {
  if (terserCache.has(root)) return terserCache.get(root);
  const req = createRequire(path.join(root, 'package.json'));
  let mod, version;
  try {
    mod = req('terser');
    version = JSON.parse(fs.readFileSync(req.resolve('terser/package.json'), 'utf8')).version;
  } catch (e) {
    throw new Error('minifikace: chybí terser (spusťte npm ci) – nic nezveřejňuji');
  }
  const want = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).devDependencies.terser;
  if (version !== want) throw new Error(`minifikace: terser ${version} ≠ připnutá ${want} (spusťte npm ci) – nic nezveřejňuji`);
  const t = { minify: mod.minify, version };
  terserCache.set(root, t);
  return t;
}

// Zmenší skript (jeden nebo více zdrojů spojených za sebou, jako dosud channel.js + verze) a zapíše ho
// spolu se zdrojovou mapou. Vrací velikosti pro release.json.
export async function minifyTo(out, name, parts, version, root = ROOT) {
  const t = loadTerser(root);
  const input = {};
  for (const [src, code] of parts) input[src] = code;
  const preamble = `/*! ProMontaz vyhledávání ${version} | minifikováno: terser ${t.version} | čitelný zdroj: ${REPO} (${parts.map(p => p[0]).join(' + ')}) */`;
  const r = await t.minify(input, {
    ...MINIFY,
    format: { ...MINIFY.format, preamble },
    sourceMap: { filename: name, url: name + '.map', includeSources: true },
  });
  if (!r.code) throw new Error(`minifikace ${name}: prázdný výstup`);
  fs.writeFileSync(path.join(out, name), r.code);
  fs.writeFileSync(path.join(out, name + '.map'), typeof r.map === 'string' ? r.map : JSON.stringify(r.map));
  const raw = parts.reduce((n, p) => n + Buffer.byteLength(p[1]), 0) + (parts.length - 1);
  return { soubor: name, zdroj: raw, min: Buffer.byteLength(r.code) };
}

export async function writeRelease(out, root = ROOT) {
  const { stable, minifyFrom } = releaseConfig(root);
  const shouldMin = (v) => !!(minifyFrom && v && cmpVersion(v, minifyFrom) >= 0);
  const minified = [];
  // zapíše skript: od minifyFrom zmenšený (+ mapa), jinak bajtově beze změny jako dřív
  const emit = async (name, parts, version) => {
    if (shouldMin(version)) minified.push(await minifyTo(out, name, parts, version, root));
    else fs.writeFileSync(path.join(out, name), parts.map(p => p[1]).join('\n'));
  };
  const rd = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

  fs.mkdirSync(out, { recursive: true });
  for (const f of ['search.js', 'search-v2.js', 'ux.css', 'demo.html']) {
    if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(out, f));
  }
  // obrázky (vizuály kalkulaček aj.) – zveřejní se jako /assets/… beze změny
  if (fs.existsSync(path.join(root, 'assets'))) fs.cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });
  const verOf = (f) => /(\d+\.\d+\.\d+)\.js$/.exec(f)[1];
  const versions = fs.readdirSync(path.join(root, 'versions')).filter(f => /^search-v3-\d+\.\d+\.\d+\.js$/.test(f));
  for (const f of versions) await emit(f, [[`versions/${f}`, rd('versions', f)]], verOf(f));
  // modul seznamu materiálu: každá verze z versions/ + zkušební z repa (k search-v3-next.js)
  for (const f of fs.readdirSync(path.join(root, 'versions')).filter(f => /^search-v3-material-\d+\.\d+\.\d+\.js$/.test(f))) {
    await emit(f, [[`versions/${f}`, rd('versions', f)]], verOf(f));
  }
  const nextSrc = rd('search-v3.js'), nextVer = sourceVersion(nextSrc);
  if (fs.existsSync(path.join(root, 'search-v3-material.js'))) await emit('search-v3-material-next.js', [['search-v3-material.js', rd('search-v3-material.js')]], nextVer);
  await emit('search-v3.js', [['channel.js', rd('channel.js')], [`versions/search-v3-${stable}.js`, rd('versions', `search-v3-${stable}.js`)]], stable);
  await emit('search-v3-next.js', [['search-v3.js', nextSrc]], nextVer);
  const info = { stable, next: 'search-v3-next.js', versions, built: new Date().toISOString() };
  if (minified.length) info.minifikace = { nastroj: 'terser ' + loadTerser(root).version, od: minifyFrom, soubory: minified };
  fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify(info, null, 1));
  return { stable, versions, minified };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] || 'public';
  const i = process.argv.indexOf('--index-from');
  if (i > 0) {
    const res = await fetch(process.argv[i + 1], { signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`index HTTP ${res.status}`);
    const txt = await res.text();
    const d = JSON.parse(txt);
    if (!Array.isArray(d.items) || d.items.length < 1000) throw new Error(`index má jen ${d.items && d.items.length} položek – nic nezveřejňuji`);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'index.json'), txt);
    console.log(`Index převzat: ${d.items.length} položek (build ${d.built})`);
  }
  const r = await writeRelease(out);
  console.log(`Vydání: search-v3.js = stabilní ${r.stable}; search-v3-next.js = repo; verze: ${r.versions.join(', ')}`);
  if (r.minified.length) console.log('Minifikováno: ' + r.minified.map(m => `${m.soubor} ${m.zdroj} → ${m.min} B`).join(', '));
}
