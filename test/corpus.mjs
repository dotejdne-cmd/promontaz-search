// Testovací katalog: snímek skutečného indexu (test/data/index-2026-12-16.json.gz, 16 039 produktů)
// + vzorek připravovaného sortimentu (test/data/novinky.json – Shelly, měřicí technika, KNIPEX, Bosch…).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { categoryLinks } from '../build-quality.mjs';
// menu e-shopu (titulní stránka 17. 12. 2026): ověřené adresy kategorií pro odkazy v našeptávači (catUrl/grpUrl)
export function loadMenu() {
  return new Map(JSON.parse(fs.readFileSync(new URL('./data/menu-2026-12-17.json', import.meta.url), 'utf8')));
}
export function loadCorpus({ novinky = true, links = true } = {}) {
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./data/index-2026-12-16.json.gz', import.meta.url))).toString('utf8'));
  if (links) Object.assign(d, categoryLinks(d, loadMenu()));
  if (!novinky) return d;
  const n = JSON.parse(fs.readFileSync(new URL('./data/novinky.json', import.meta.url), 'utf8'));
  const ix = (arr, v) => { let i = arr.indexOf(v); if (i < 0) { i = arr.length; arr.push(v); } return i; };
  for (const it of n.items) {
    const x = it.slice();
    x[4] = ix(d.manus, n.manus[it[4]]);
    x[6] = ix(d.cats, n.cats[it[6]]);
    if (d.catUrl && d.catUrl.length < d.cats.length) d.catUrl.push('');
    d.items.push(x);
  }
  return d;
}
