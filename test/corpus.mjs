// Testovací katalog: snímek skutečného indexu (test/data/index-2026-12-09.json.gz, 16 039 produktů)
// + vzorek připravovaného sortimentu (test/data/novinky.json – Shelly, měřicí technika, KNIPEX, Bosch…).
import fs from 'node:fs';
import zlib from 'node:zlib';
export function loadCorpus({ novinky = true } = {}) {
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./data/index-2026-12-09.json.gz', import.meta.url))).toString('utf8'));
  if (!novinky) return d;
  const n = JSON.parse(fs.readFileSync(new URL('./data/novinky.json', import.meta.url), 'utf8'));
  const ix = (arr, v) => { let i = arr.indexOf(v); if (i < 0) { i = arr.length; arr.push(v); } return i; };
  for (const it of n.items) {
    const x = it.slice();
    x[4] = ix(d.manus, n.manus[it[4]]);
    x[6] = ix(d.cats, n.cats[it[6]]);
    d.items.push(x);
  }
  return d;
}
