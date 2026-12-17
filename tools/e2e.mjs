// Prohlížečové testy našeptávače (Playwright): desktop i mobil, Chromium / Firefox / WebKit.
// Vše lokálně: vlastní server se stránkou napodobující Shoptet a snímkem skutečného indexu; žádný požadavek
// na živý e-shop ani CDN (adresy produktů a obrázků se zachytí). Nic se neodesílá, nic se neobjednává.
// Použití: node tools/e2e.mjs [--browsers chromium,firefox,webkit] [--js search-v3.js] [--only název]
// Konec s chybou (exit 1), když některý test selže; nedostupný prohlížeč se vypíše jako „nespuštěno“.
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
const require = createRequire(import.meta.url);
const pw = require('playwright');
const ROOT = path.dirname(new URL(import.meta.url).pathname) + '/..';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const jsFile = path.resolve(arg('--js', ROOT + '/search-v3.js'));
const browsers = arg('--browsers', 'chromium').split(',');
const only = arg('--only', '');
const idx = JSON.stringify(loadCorpus());
const idxGz = zlib.gzipSync(idx);

let indexFail = false;
const PAGE = (body) => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Test</title><script>window.dataLayer=[];</script><script src="/search-v3.js" defer></script></head><body>
<header><form action="/vyhledavani/" method="get" id="f"><input type="search" name="string" placeholder="Hledat" aria-label="Hledat"><button>Hledat</button></form></header>
<main id="content">${body}</main></body></html>`;
function serve(req, res) {
  const u = new URL(req.url, 'http://x');
  let body = null, type = 'text/html; charset=utf-8';
  if (u.pathname === '/') body = PAGE('<h1>Test</h1>' + '<p>Obsah stránky</p>'.repeat(30));
  else if (u.pathname === '/dvakrat/') body = PAGE('<h1>Dvakrát</h1>').replace('</head>', '<script src="/search-v3.js" defer></script></head>');
  else if (u.pathname.indexOf('/vyhledavani') === 0) body = PAGE('<h1>Vyhledávání</h1><div class="listingControls">řazení</div><div id="products-found"><p>výpis Shoptetu</p></div>');
  else if (u.pathname === '/index.json') {
    if (indexFail) { res.writeHead(500); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', 'access-control-allow-origin': '*' });
    return res.end(idxGz);
  } else if (u.pathname === '/search-v3.js') { body = fs.readFileSync(jsFile, 'utf8'); type = 'text/javascript'; }
  else if (/^\/search-v3-material(-[\d.]+|-next)?\.js$/.test(u.pathname)) { body = fs.readFileSync(path.join(path.dirname(jsFile), 'search-v3-material.js'), 'utf8'); type = 'text/javascript'; }
  else if (u.pathname === '/nacenit-material/') body = PAGE('<h1>Nacenění</h1><form id="pmq"><textarea id="pmq-message" name="message"></textarea></form><script>try{var d=JSON.parse(sessionStorage.getItem("pmq_draft_v1")||"null");if(d&&typeof d.message==="string")document.getElementById("pmq-message").value=d.message;window.__draft=d;}catch(e){}</script>');
  if (body == null) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': type });
  res.end(body);
}
const srv = http.createServer(serve).listen(0);
const BASE = 'http://127.0.0.1:' + srv.address().port;

// souhlas s cookies (Shoptet): personalizace ano/ne
const consentScript = (ok) => `window.shoptet={config:{cookiesConsentOptPersonalisation:'personalisation'},consent:{isAccepted:function(k){return ${ok ? 'true' : 'false'}&&k==='personalisation';}}};`;

async function newPage(browser, dev, { consent = true, init = '' } = {}) {
  const ctx = await browser.newContext(dev);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  // nic mimo lokální server: produkty a kategorie e-shopu → prázdná stránka, obrázky CDN → zrušit
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) || u.startsWith('blob:') || u.startsWith('data:')) return route.continue();
    if (/^https:\/\/www\.promontaz\.cz\//.test(u) && route.request().resourceType() === 'document') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><head><meta charset="utf-8"></head><body>stránka e-shopu</body></html>' });
    return route.abort();
  });
  await page.addInitScript(consentScript(consent) + init);
  return { ctx, page, errors };
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function typeQuery(page, q) {
  await page.click('input[name=string]');
  await page.fill('input[name=string]', '');
  await page.type('input[name=string]', q, { delay: 20 });
  await page.waitForFunction(() => {
    const p = document.getElementById('psearch3');
    return p && p.style.display === 'block' && !/Načítám/.test(p.textContent) && !!p.querySelector('.ps-item,.ps-msg');
  }, null, { timeout: 30000 });
  await sleep(300); // poslední stisk: prodleva 60 ms + odpověď workeru
}
function ok(c, msg) { if (!c) throw new Error(msg); }

const TESTS = {
  async 'panel: výsledky, kategorie, worker, ARIA'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/');
    await typeQuery(page, 'jističe');
    const n = await page.locator('#psearch3 .ps-item').count();
    ok(n >= 5, 'málo výsledků: ' + n);
    const cats = await page.$$eval('#psearch3 .ps-cat', a => a.map(x => [x.textContent, x.getAttribute('href')]));
    ok(cats.length && cats[0][0] === 'Jističe' && cats[0][1] === 'https://www.promontaz.cz/jistice-2/', 'kategorie: ' + JSON.stringify(cats));
    const mode = await page.evaluate(() => window.__psearch3Engine);
    ok(mode === 'worker', 'jádro neběží ve workeru: ' + mode);
    const aria = await page.$eval('input[name=string]', i => [i.getAttribute('role'), i.getAttribute('aria-expanded'), i.getAttribute('aria-controls')]);
    ok(aria.join() === 'combobox,true,psearch3', 'ARIA: ' + aria);
    const live = await page.evaluate(() => document.querySelector('.ps-sr') && document.querySelector('.ps-sr').textContent);
    ok(/výsled/.test(live || ''), 'hlášení pro čtečku: ' + live);
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'klávesnice: šipky, kategorie, Escape, Tab'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/');
    await typeQuery(page, 'vruty');
    const items = await page.locator('#psearch3 .ps-item').count();
    for (let k = 0; k <= items; k++) await page.keyboard.press('ArrowDown');
    const on = await page.evaluate(() => { const i = document.querySelector('input[name=string]'); const el = document.getElementById(i.getAttribute('aria-activedescendant')); return el && el.className; });
    ok(/ps-cat/.test(on || ''), 'za produkty má být kategorie, je: ' + on);
    await page.keyboard.press('Escape');
    ok(await page.$eval('#psearch3', p => p.style.display) === 'none', 'Escape nezavřel panel');
    ok(await page.$eval('input[name=string]', i => i.value) === 'vruty', 'Escape smazal dotaz');
    // druhý Escape: pole typu search ho prohlížeč může vymazat – to je zavření, nabídka historie se nesmí otevřít
    await page.keyboard.press('Escape');
    await sleep(500);
    ok(await page.$eval('#psearch3', p => p.style.display) === 'none', 'druhý Escape otevřel panel');
    await typeQuery(page, 'vruty');
    await page.keyboard.press('Tab');
    ok(await page.$eval('#psearch3', p => p.style.display) === 'none', 'Tab nezavřel panel');
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'historie se souhlasem: uloží, zobrazí, odebere, smaže; bez cen'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev, { consent: true });
    await page.goto(BASE + '/');
    await typeQuery(page, 'vruty 6x120');
    const name = await page.locator('#psearch3 .ps-item .ps-name').first().textContent();
    await Promise.all([page.waitForURL(/promontaz\.cz/), page.locator('#psearch3 .ps-item').first().click()]);
    await page.goto(BASE + '/');
    const raw = await page.evaluate(() => localStorage.getItem('psearch3.hist'));
    ok(raw && /vruty 6x120/.test(raw), 'dotaz neuložen: ' + raw);
    const hj = JSON.parse(raw);   // jen [dotaz, čas] a [název, adresa, čas] – žádná cena ani skladovost
    ok(hj.q.every(x => x.length === 2) && hj.p.every(x => x.length === 3 && /^https:/.test(x[1])) && !/\d\s*Kč|"price"|"stock"|Skladem/.test(raw), 'v historii nesmí být cena ani sklad: ' + raw);
    await page.click('input[name=string]');
    await page.waitForSelector('#psearch3 .ps-h', { timeout: 10000 });
    const txt = await page.$eval('#psearch3', p => p.textContent);
    ok(/Nedávná hledání/.test(txt) && /vruty 6x120/.test(txt), 'historie dotazů: ' + txt.slice(0, 200));
    ok(txt.indexOf(name.trim().slice(0, 30)) >= 0, 'naposledy prohlížené: ' + txt.slice(0, 300));
    // odebrat jeden dotaz
    await page.locator('#psearch3 .ps-x[data-x="q0"]').click();
    const t2 = await page.$eval('#psearch3', p => p.textContent);
    ok(!/vruty 6x120/.test(t2.split('Naposledy')[0]), 'dotaz se neodebral');
    // vymazat vše
    await page.locator('#psearch3 .ps-clear').click();
    ok(await page.evaluate(() => localStorage.getItem('psearch3.hist')) === null, 'historie se nesmazala');
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'historie bez souhlasu: nic se neukládá, staré se smaže'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev, { consent: false, init: `try{localStorage.setItem('psearch3.hist',JSON.stringify({v:1,q:[['stary',Date.now()]],p:[]}))}catch(e){}` });
    await page.goto(BASE + '/');
    await typeQuery(page, 'vruty');
    await page.locator('#psearch3 .ps-item').first().click();
    await page.goto(BASE + '/');
    await page.evaluate(() => localStorage.removeItem('__x'));
    await page.click('input[name=string]');
    await sleep(400);
    const raw = await page.evaluate(() => localStorage.getItem('psearch3.hist'));
    ok(raw === null, 'bez souhlasu nesmí nic zůstat: ' + raw);
    const shown = await page.evaluate(() => { const p = document.getElementById('psearch3'); return p && p.style.display === 'block' ? p.textContent : ''; });
    ok(!/Nedávná|Naposledy|stary/.test(shown) && !(await page.locator('#psearch3 .ps-h').count()), 'bez souhlasu se historie nezobrazí: ' + shown);
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'poškozená a zablokovaná paměť prohlížeče'(b, dev) {
    for (const init of [
      `localStorage.setItem('psearch3.hist','{rozbité')`,
      `localStorage.setItem('psearch3.hist',JSON.stringify({v:1,q:[[123,'x'],null,['ok',Date.now()+9e12]],p:[['<img src=x onerror="window.__xss=1">','javascript:window.__xss=2',Date.now()],['Produkt','https://www.promontaz.cz/x/',Date.now()]]}))`,
      `Object.defineProperty(window,'localStorage',{get:function(){throw new Error('blocked')}})`
    ]) {
      const { ctx, page, errors } = await newPage(b, dev, { consent: true, init });
      await page.goto(BASE + '/');
      await page.click('input[name=string]');
      await sleep(300);
      const hrefs = await page.$$eval('#psearch3 a', a => a.map(x => x.getAttribute('href')));
      ok(!hrefs.some(h => /^javascript:/i.test(h || '')), 'javascript: odkaz: ' + hrefs);
      await typeQuery(page, 'hmoždinky');
      ok(await page.locator('#psearch3 .ps-item').count() > 0, 'vyhledávání nefunguje (' + init.slice(0, 40) + ')');
      ok(await page.evaluate(() => window.__xss) === undefined, 'XSS z historie');
      ok(!errors.length, 'chyby: ' + errors.join(' | '));
      await ctx.close();
    }
  },
  async 'nulový výsledek: širší dotaz a kategorie jako alternativa'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/');
    await typeQuery(page, 'lepidlo na zrcadla');
    const txt = await page.$eval('#psearch3', p => p.textContent);
    ok(/nenašli/.test(txt) && /jen pro „lepidlo“/.test(txt) && /Kategorie pro „lepidlo“/.test(txt), txt);
    ok(!/skladem/i.test(txt), 'u nulového výsledku se nesmí slibovat dostupnost');
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'stránka výsledků: kategorie, filtr skladem a výrobce'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/vyhledavani/?string=' + encodeURIComponent('jistič b16'));
    await page.waitForSelector('#psearch-page .ps-card', { timeout: 30000 });
    const h = await page.$eval('#psearch-page h4', x => x.textContent);
    const total = Number((h.match(/\((\d+)\)/) || [])[1]);
    ok(total > 0, h);
    ok(await page.locator('#psearch-page .ps-cat').count() >= 1, 'chybí kategorie');
    ok(await page.locator('#products-found').isVisible(), 'výpis Shoptetu musí zůstat');
    const sel = page.locator('#psearch-page select.ps-fm');
    if (await sel.count()) {
      const opt = await sel.locator('option').nth(1).getAttribute('value');
      const n = Number((await sel.locator('option').nth(1).textContent()).match(/\((\d+)\)/)[1]);
      await sel.selectOption(opt);
      await page.waitForFunction((n) => /\((\d+)\)/.test(document.querySelector('#psearch-page h4').textContent) && Number(document.querySelector('#psearch-page h4').textContent.match(/\((\d+)\)/)[1]) === n, n, { timeout: 10000 });
    }
    const fs1 = page.locator('#psearch-page input.ps-fs');
    if (await fs1.count()) {
      await fs1.check();
      await sleep(400);
      const cards = await page.$$eval('#psearch-page .ps-card', c => c.map(x => /Skladem/.test(x.textContent)));
      ok(cards.every(Boolean), 'filtr skladem pustil produkt, který skladem není');
    }
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'analytika: jedna událost na dotaz, bez e-mailu a telefonu'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/');
    await typeQuery(page, 'montážní pěna');
    await sleep(1800);
    await typeQuery(page, 'jan.novak@example.com +420 777 123 456');
    await sleep(1800);
    const dl = await page.evaluate(() => window.dataLayer.filter(e => /^naseptavac/.test(e.event)));
    const hl = dl.filter(e => e.event === 'naseptavac_hledani');
    ok(hl.length === 2, 'čekány 2 události hledání (ne za každý znak): ' + JSON.stringify(hl));
    ok(!JSON.stringify(dl).match(/example\.com|777 123 456|novak/), 'osobní údaj v analytice: ' + JSON.stringify(dl));
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'dlouhý vložený text a dvojí vložení skriptu'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/dvakrat/');
    await page.click('input[name=string]');
    const t = Date.now();
    await page.fill('input[name=string]', 'vrut 6x120 '.repeat(500));
    await page.waitForFunction(() => { const p = document.getElementById('psearch3'); return p && p.style.display === 'block' && !/Načítám/.test(p.textContent); }, null, { timeout: 30000 });
    ok(Date.now() - t < 15000, 'dlouhý dotaz trvá ' + (Date.now() - t) + ' ms');
    ok(await page.locator('#psearch3').count() === 1, 'dvojí vložení → dva panely');
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'výpadek indexu: zůstane původní vyhledávání Shoptetu'(b, dev) {
    indexFail = true;
    try {
      const { ctx, page } = await newPage(b, dev);
      await page.goto(BASE + '/');
      await page.click('input[name=string]');
      await page.type('input[name=string]', 'vruty', { delay: 20 });
      await sleep(800);
      ok(!(await page.evaluate(() => document.documentElement.classList.contains('psearch-on'))), 'při výpadku nesmí skrýt původní našeptávač');
      await Promise.all([page.waitForURL(/vyhledavani\/\?string=vruty/), page.keyboard.press('Enter')]);
      await ctx.close();
    } finally { indexFail = false; }
  },
  async 'seznam materiálu: vložení, výběr, množství, kopírování, předání do nacenění'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    const reqs = [];
    page.on('request', r => { if (r.method() !== 'GET') reqs.push(r.method() + ' ' + r.url()); });
    await page.goto(BASE + '/');
    await page.click('input[name=string]');
    await page.waitForFunction(() => window.__psearch3Engine, null, { timeout: 30000 });
    const list = '50 ks vrut 6x120\nCYKY-J 3x2,5 100 m\nxyzzy neexistuje 999\n8591530100053 2 bal';
    const pasted = await page.evaluate((list) => {
      try {
        const dt = new DataTransfer(); dt.setData('text/plain', list);
        const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
        // Firefox u událostí vyvolaných skriptem obsah schránky nevydá → tam jen cesta přes #seznam-materialu
        if (!ev.clipboardData || ev.clipboardData.getData('text/plain') !== list) return false;
        document.querySelector('input[name=string]').dispatchEvent(ev);
        return true;
      } catch (e) { return false; }
    }, list);
    if (pasted) {
      await page.waitForSelector('#psearch3 [data-i="matpaste"]', { timeout: 5000 });
      await page.click('#psearch3 [data-i="matpaste"]');
    } else {
      await page.evaluate(() => { location.hash = 'seznam-materialu'; });
      await page.waitForSelector('#psm-in', { timeout: 10000 });
      await page.fill('#psm-in', list);
      await page.click('.psm-go');
    }
    await page.waitForSelector('.psm-item', { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('.psm-item').length === 4 && !document.querySelector('.psm-prog'), null, { timeout: 15000 });
    const st = await page.$$eval('.psm-item', a => a.map(x => x.className.match(/psm-s-(\w+)/)[1]));
    ok(st[0] === 'pick' && st[2] === 'none' && st[3] === 'exact', 'stavy: ' + st);
    ok(/Nenalezeno/.test(await page.$eval('.psm-item:nth-child(3)', x => x.textContent)), 'nenalezená položka není označená');
    // 50 ks vrutů po balení 100 ks → 1 bal
    ok(/1 bal/.test(await page.$eval('.psm-item:nth-child(1) .psm-calc', x => x.textContent)), 'přepočet ks → bal');
    // zákazník vybere jinou možnost
    await page.selectOption('.psm-item:nth-child(1) select.psm-pick', '1');
    ok(/Vybráno/.test(await page.$eval('.psm-item:nth-child(1)', x => x.textContent)), 'výběr se neoznačil');
    // změna množství
    await page.fill('.psm-item:nth-child(2) input.psm-n', '250');
    await page.dispatchEvent('.psm-item:nth-child(2) input.psm-n', 'change');
    ok(/250 m/.test(await page.$eval('.psm-item:nth-child(2) .psm-calc', x => x.textContent)), 'množství se nepřepočítalo');
    ok(/Orientační součet s DPH/.test(await page.$eval('.psm-sum', x => x.textContent)), 'chybí orientační součet');
    await page.click('.psm-copy');
    await page.waitForFunction(() => /schránce|nepovolil/.test((document.querySelector('.psm-msg') || {}).textContent || ''), null, { timeout: 5000 });
    // předání do nacenění: jen předvyplnění, nic se neodesílá
    await Promise.all([page.waitForURL(/nacenit-material/), page.click('.psm-quote')]);
    const msg = await page.$eval('#pmq-message', x => x.value);
    ok(/Prosím o nacenění materiálu/.test(msg) && /NENALEZENO: xyzzy/.test(msg) && /250 m/.test(msg), 'text poptávky: ' + msg);
    ok(!/Kč/.test(msg), 'do poptávky nepatří ceny');
    ok(!reqs.length, 'odeslán požadavek: ' + reqs.join(', '));
    const dl = await page.evaluate(() => JSON.stringify(window.dataLayer || []));
    ok(!/vrut|cyky|xyzzy/i.test(dl), 'obsah seznamu nesmí do analytiky');
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'seznam materiálu: odkaz #seznam-materialu, Escape, fokus'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/#seznam-materialu');
    await page.waitForSelector('#psm-in', { timeout: 15000 });
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'psm-in', 'fokus není v poli seznamu');
    ok(await page.$eval('.psm', x => x.getAttribute('role') + x.getAttribute('aria-modal')) === 'dialogtrue', 'dialog ARIA');
    await page.keyboard.press('Escape');
    ok(await page.$eval('.psm-back', x => x.style.display) === 'none', 'Escape nezavřel');
    // po vyhledání zmizí tlačítko „Vyhledat položky“ – fokus musí zůstat v dialogu a Escape fungovat dál
    await page.evaluate(() => { location.hash = ''; location.hash = 'seznam-materialu'; });
    await page.waitForFunction(() => document.querySelector('.psm-back').style.display === 'flex', null, { timeout: 10000 });
    await page.fill('#psm-in', 'vrut 6x120\nxyzzy neexistuje');
    await page.click('.psm-go');
    await page.waitForFunction(() => document.querySelectorAll('.psm-item').length === 2 && !document.querySelector('.psm-prog'), null, { timeout: 15000 });
    const inDlg = () => page.evaluate(() => document.querySelector('.psm-back').contains(document.activeElement));
    ok(await inDlg(), 'po vyhledání fokus opustil dialog');
    await page.keyboard.press('Tab');
    ok(await inDlg(), 'Tab po vyhledání vede mimo dialog');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab');
    ok(await inDlg(), 'Shift+Tab vede mimo dialog');
    await page.keyboard.press('Escape');
    ok(await page.$eval('.psm-back', x => x.style.display) === 'none', 'Escape po vyhledání nezavřel');
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'cookie lišta Shoptetu nepřekryje panel ani dialog seznamu'(b, dev) {
    // Shoptet: .siteCookies--bottom, position:fixed, z-index 100000001, do udělení souhlasu přes spodek obrazovky
    const bar = `document.addEventListener('DOMContentLoaded',function(){var d=document.createElement('div');d.className='siteCookies siteCookies--bottom';d.style.cssText='position:fixed;left:0;right:0;bottom:0;height:45vh;z-index:100000001;background:#1c1f3a;color:#fff';d.textContent='Používáme soubory cookies';document.body.appendChild(d);});`;
    const { ctx, page, errors } = await newPage(b, dev, { init: bar });
    await page.goto(BASE + '/');
    await typeQuery(page, 'jističe');
    const hitPanel = await page.evaluate(() => {
      const p = document.getElementById('psearch3');
      return [...p.querySelectorAll('.ps-item,.ps-cat,.ps-all')].filter(x => { const r = x.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }).map(x => { const r = x.getBoundingClientRect(); const h = document.elementFromPoint(r.left + 8, Math.min(r.top + r.height / 2, innerHeight - 2)); return p.contains(h); });
    });
    ok(hitPanel.length && hitPanel.every(Boolean), 'cookie lišta překrývá položky panelu: ' + hitPanel);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { location.hash = 'seznam-materialu'; });
    await page.waitForSelector('#psm-in', { timeout: 15000 });
    await page.fill('#psm-in', 'vrut 6x120\nxyzzy neexistuje');
    await page.click('.psm-go');
    await page.waitForFunction(() => document.querySelectorAll('.psm-item').length === 2 && !document.querySelector('.psm-prog'), null, { timeout: 15000 });
    const hitBtn = await page.evaluate(() => [...document.querySelectorAll('.psm-quote,.psm-copy')].map(x => { const r = x.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return x === h || x.contains(h); }));
    ok(hitBtn.length === 2 && hitBtn.every(Boolean), 'cookie lišta překrývá tlačítka dialogu: ' + hitBtn);
    await page.keyboard.press('Escape');
    // fokus se vrací do pole hledání (to může panel znovu otevřít – v pořádku, je to otevřená vrstva); po zavření
    // panelu i dialogu musí být lišta opět nahoře (souhlas zůstává dosažitelný)
    ok(await page.evaluate(() => document.activeElement && document.activeElement.name) === 'string', 'fokus se po zavření dialogu nevrátil do pole hledání');
    // vrácený fokus spustí dotaz „jističe“; Escape panel zavře a pozdější odpověď workeru ho znovu neotevře
    await page.keyboard.press('Escape');
    await sleep(800);
    ok(await page.evaluate(() => document.getElementById('psearch3').style.display !== 'block'), 'panel se po Escape znovu otevřel');
    // deterministicky: Escape ve stejném okamžiku jako fokus (odpověď ještě nedorazila)
    await page.evaluate(() => { const i = document.querySelector('input[name=string]'); i.blur(); i.focus(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
    await sleep(800);
    ok(await page.evaluate(() => document.getElementById('psearch3').style.display !== 'block'), 'opožděná odpověď otevřela zavřený panel');
    const barTop = await page.evaluate(() => { const r = document.querySelector('.siteCookies').getBoundingClientRect(); const h = document.elementFromPoint(r.left + 20, r.top + 10); return (h && h.closest('.siteCookies')) ? true : (h && (h.id + '.' + h.className + ' ' + (document.getElementById('psearch3') || {}).style.display + ' ' + (document.activeElement || {}).tagName)); });
    ok(barTop === true, 'cookie lišta po zavření panelu i dialogu není nahoře: ' + barTop);
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  },
  async 'mobil: panel v šířce obrazovky, dost velké cíle dotyku'(b, dev) {
    if (!dev.isMobile && !(dev.viewport && dev.viewport.width < 500)) return 'jen mobil';
    const { ctx, page, errors } = await newPage(b, dev);
    await page.goto(BASE + '/');
    await typeQuery(page, 'jističe');
    const r = await page.$eval('#psearch3', p => { const b = p.getBoundingClientRect(); return [b.left, b.right, document.documentElement.clientWidth]; });
    ok(r[0] >= 0 && r[1] <= r[2] + 1, 'panel přetéká: ' + r);
    const hs = await page.$$eval('#psearch3 .ps-item, #psearch3 .ps-cat, #psearch3 .ps-all', a => a.map(x => x.getBoundingClientRect().height));
    ok(hs.every(h => h >= 28), 'malé cíle dotyku: ' + hs.join(','));
    ok(!errors.length, 'chyby: ' + errors.join(' | '));
    await ctx.close();
  }
};

const results = [];
let failed = 0;
for (const name of browsers) {
  let browser;
  try { browser = await pw[name].launch(); } catch (e) { results.push([name, '-', 'nespuštěno: ' + String(e.message).split('\n')[0]]); continue; }
  const devices = { desktop: { viewport: { width: 1280, height: 800 } }, mobil: Object.assign({}, pw.devices[name === 'webkit' ? 'iPhone 13' : 'Pixel 7']) };
  if (name === 'firefox') { delete devices.mobil.isMobile; delete devices.mobil.hasTouch; } // Firefox v Playwrightu mobilní režim nemá
  for (const [dn, dev] of Object.entries(devices)) {
    for (const [tn, fn] of Object.entries(TESTS)) {
      if (only && tn.indexOf(only) < 0) continue;
      const t = Date.now();
      try {
        const skip = await fn(browser, dev);
        results.push([name + ' ' + dn, tn, skip ? 'přeskočeno (' + skip + ')' : 'OK ' + (Date.now() - t) + ' ms']);
      } catch (e) {
        failed++;
        results.push([name + ' ' + dn, tn, 'CHYBA: ' + String(e.message).split('\n')[0].slice(0, 300)]);
      }
    }
  }
  await browser.close();
}
srv.close();
for (const r of results) console.log(r[0].padEnd(18), r[1].padEnd(62), r[2]);
console.log(failed ? `\n${failed} testů selhalo` : '\nvše v pořádku');
process.exit(failed ? 1 : 0);
