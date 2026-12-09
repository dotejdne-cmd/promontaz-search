// Kontrola po zveřejnění (build.yml): status.json z build-index.mjs.
// stav 'ok' → nic; 'zaloha' (zveřejněn minulý index) → upozornění v Actions; index starší než STALE_DAYS → chyba
// (GitHub pošle majiteli e-mail o neúspěšném běhu, i když web dál funguje s posledním funkčním indexem).
import fs from 'node:fs';
const file = process.argv[2] || 'public/status.json';
const STALE_DAYS = Number(process.env.STALE_DAYS || 3);
if (!fs.existsSync(file)) { console.log(`${file} chybí (rychlé přepnutí verze) – bez kontroly`); process.exit(0); }
const s = JSON.parse(fs.readFileSync(file, 'utf8'));
const age = (Date.now() - Date.parse(s.indexBuilt)) / 864e5;
console.log(`Stav indexu: ${s.stav}, ${s.produktu} produktů, sestaven ${s.indexBuilt} (stáří ${age.toFixed(1)} dne)`);
if (s.stav !== 'ok') console.log(`::warning::Index nebyl dnes aktualizován: ${s.duvod}`);
if (!(age <= STALE_DAYS)) {
  console.log(`::error::Vyhledávací index je starý ${age.toFixed(1)} dne (limit ${STALE_DAYS}). Web dál používá poslední funkční index; zkontrolujte feed (${s.duvod || ''}).`);
  process.exit(1);
}
