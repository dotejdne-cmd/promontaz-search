// Prohlížečové testy našeptávače (Playwright): desktop i mobil, Chromium / Firefox / WebKit.
// Vše lokálně: vlastní server se stránkou napodobující Shoptet a snímkem skutečného indexu; žádný požadavek
// na živý e-shop ani CDN (adresy produktů a obrázků se zachytí). Nic se neodesílá, nic se neobjednává.
// Použití: node tools/e2e.mjs [--browsers chromium,firefox,webkit] [--js search-v3.js] [--only název]
//          node tools/e2e.mjs --dist <výstup release.mjs> [--entry search-v3-next.js|search-v3.js]
//            = testuje skutečně zveřejněné (minifikované) soubory: vstup se podává jako /search-v3.js,
//              modul seznamu podle verze (search-v3-material-<v>.js) přímo z výstupu vydání
// Konec s chybou (exit 1), když některý test selže; nedostupný prohlížeč se vypíše jako „nespuštěno“.
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadCorpus } from '../test/corpus.mjs';
import { readPopData, popularity, applyPop } from '../build-pop.mjs';
const require = createRequire(import.meta.url);
const pw = require('playwright');
const ROOT = path.dirname(new URL(import.meta.url).pathname) + '/..';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const jsFile = path.resolve(arg('--js', ROOT + '/search-v3.js'));
const browsers = arg('--browsers', 'chromium').split(',');
const only = arg('--only', '');
const dist = arg('--dist', '') && path.resolve(arg('--dist', ''));
const entry = arg('--entry', 'search-v3-next.js');
// index jako po nočním sestavení: snímek katalogu + popularita a často hledané z podkladů repa (data/)
const corpus = loadCorpus();
{ const p = popularity(corpus, require('../search-v3.js'), readPopData(ROOT + '/data')); applyPop(corpus.items, p.levels); corpus.popular = p.popular; }
const idx = JSON.stringify(corpus);
const idxGz = zlib.gzipSync(idx);

let indexFail = false;
const PAGE = (body) => `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Test</title><script>window.dataLayer=[];</script><script src="/search-v3.js" defer></script></head><body>
<header><form action="/vyhledavani/" method="get" id="f"><input type="search" name="string" placeholder="Hledat" aria-label="Hledat"><button>Hledat</button></form></header>
<main id="content">${body}</main></body></html>`;
// Napodobenina stránky /nacenit-material/ podle živého webu (12/2026): tlačítka v úvodu (data-pmq-topic),
// sekce #poptavka, formulář pmq – koncept pmq_draft_v1 se obnoví při načtení a uloží 400 ms po psaní (událost
// input), témata přes a[data-pmq-topic]. Odeslání formuláře se jen zaznamená (window.__submitted), nikam nejde.
const QUOTE_PAGE = `<h1>Nacenění</h1><section class="pm-demand__hero"><div class="pm-demand__actions">
<a class="pm-demand__button" href="#poptavka" data-pmq-topic="obecna">Nechat nacenit materiál</a>
<a class="pm-demand__button pm-demand__button--outline" href="#poptavka" data-pmq-topic="priloha">Poslat seznam nebo přílohu</a></div></section>
<div style="height:1400px">obsah stránky</div>
<section id="poptavka" class="pm-demand__form"><div class="pm-demand__form-heading"><h2>Pošlete nám rychlou poptávku</h2><ul class="pm-demand__form-list"><li>Materiál</li></ul></div>
<form id="pmq-form" novalidate><input id="pmq-name" name="name"><input id="pmq-email" name="email" type="email"><input id="pmq-zip" name="zip">
<textarea id="pmq-message" name="message" maxlength="5000"></textarea><input type="file" id="pmq-files" name="files"><button type="submit">Odeslat poptávku</button></form></section>
<script>(function(){var E='pmq_draft_v1',u='obecna',Q=['name','email','zip','message'],f=document.getElementById('pmq-form'),v=function(k){return document.getElementById('pmq-'+k)};
function S(){try{var e={topic:u};Q.forEach(function(k){e[k]=v(k).value});sessionStorage.setItem(E,JSON.stringify(e))}catch(x){}}
try{var d=JSON.parse(sessionStorage.getItem(E)||'null');if(d){Q.forEach(function(k){typeof d[k]==='string'&&(v(k).value=d[k])});if(d.topic)u=d.topic}}catch(x){}
window.__topic=function(){return u};
f.addEventListener('input',function(){clearTimeout(S.t);S.t=setTimeout(S,400)});
document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('a[data-pmq-topic]');if(t){u=t.getAttribute('data-pmq-topic');S()}});
f.addEventListener('submit',function(e){e.preventDefault();window.__submitted=true});})();</script>`;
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
  } else if (u.pathname === '/search-v3.js') { body = fs.readFileSync(dist ? path.join(dist, entry) : jsFile, 'utf8'); type = 'text/javascript'; }
  else if (/^\/search-v3-material(-[\d.]+|-next)?\.js$/.test(u.pathname)) {
    const f = dist ? path.join(dist, path.basename(u.pathname)) : path.join(path.dirname(jsFile), 'search-v3-material.js');
    if (fs.existsSync(f)) { body = fs.readFileSync(f, 'utf8'); type = 'text/javascript'; }
  }
  else if (u.pathname === '/nacenit-material/') body = PAGE(QUOTE_PAGE);
  // Měření jako na živém webu (12/2026): GA4 jen ve skupině „GA4“, Google Ads ve výchozí skupině, nic se neodesílá.
  else if (u.pathname === '/ga4/' || u.pathname === '/ga4-bez-shoptetu/') body = PAGE('<h1>GA4</h1>').replace('<script>window.dataLayer=[];</script>',
    '<script>window.dataLayer=[];function gtag(){dataLayer.push(arguments)}gtag("consent","default",{analytics_storage:"denied"});' +
    'gtag("js",new Date());gtag("config","G-TEST123",{groups:"GA4",send_page_view:false});gtag("config","AW-1",{});' +
    (u.pathname === '/ga4/' ? 'var shoptet={config:{googleAnalytics:{isGa4Enabled:true,route:{ua:"UA",ga4:"GA4"}}}};' : '') + '</script>');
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
  async 'analytika: události jdou do GA4 (send_to jako Shoptet), ne jen do výchozí skupiny Google Ads'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    for (const [url, to] of [['/ga4/', 'GA4'], ['/ga4-bez-shoptetu/', 'G-TEST123']]) {
      await page.goto(BASE + url);
      await typeQuery(page, 'montážní pěna');
      await sleep(1800);
      const ev = await page.evaluate(() => window.dataLayer.map(a => Array.from(a)).filter(a => a[0] === 'event' && /^naseptavac/.test(a[1])));
      ok(ev.length >= 1, url + ': žádná událost našeptávače');
      ok(ev.every(a => a[2] && a[2].send_to === to), url + ': čekáno send_to=' + to + ': ' + JSON.stringify(ev));
      ok(ev.some(a => a[1] === 'naseptavac_hledani' && a[2].search_term === 'montážní pěna'), url + ': chybí hledání: ' + JSON.stringify(ev));
    }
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
    // předání do nacenění z jiné stránky: jen předvyplnění, nic se neodesílá; rozepsaný koncept formuláře
    // (jméno, vlastní text zprávy) zůstane
    await page.evaluate(() => sessionStorage.setItem('pmq_draft_v1', JSON.stringify({ topic: 'obecna', name: 'Jan Zkušební', message: 'Termín do pátku, doprava Brno.' })));
    await Promise.all([page.waitForURL(/nacenit-material\/#poptavka/), page.click('.psm-quote')]);
    const msg = await page.$eval('#pmq-message', x => x.value);
    ok(/Prosím o nacenění materiálu/.test(msg) && /NENALEZENO: xyzzy/.test(msg) && /250 m/.test(msg), 'text poptávky: ' + msg);
    ok(/^Termín do pátku, doprava Brno\.\n\nProsím o nacenění materiálu/.test(msg), 'vlastní text zprávy se ztratil: ' + msg.slice(0, 120));
    ok(await page.$eval('#pmq-name', x => x.value) === 'Jan Zkušební', 'jméno z konceptu se ztratilo');
    ok(await page.evaluate(() => window.__topic()) === 'obecna', 'téma zvolené zákazníkem se změnilo');
    ok(!/Kč/.test(msg), 'do poptávky nepatří ceny');
    ok(!(await page.evaluate(() => window.__submitted)), 'formulář se nesmí odeslat sám');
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
    ok(await page.evaluate(() => location.hash) === '', '#seznam-materialu zůstal v adrese (obnovení stránky by dialog znovu otevřelo)');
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
  async 'nacenění na téže stránce: odkaz, dialog se zavře, seznam ve zprávě, ruční pole zůstanou'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev);
    const reqs = [];
    page.on('request', r => { if (r.method() !== 'GET') reqs.push(r.method() + ' ' + r.url()); });
    await page.goto(BASE + '/nacenit-material/');
    // viditelné vstupy do seznamu; původní tlačítka (témata, přílohy) zůstávají
    await page.waitForSelector('.pm-demand__actions .psearch-matlink', { timeout: 10000 });
    ok(await page.locator('.pm-demand__actions .psearch-matlink').isVisible(), 'odkaz v úvodu není vidět');
    ok(await page.locator('#poptavka .psearch-matlink-note a').isVisible(), 'odkaz u formuláře není vidět');
    ok(await page.locator('.psearch-matlink').count() === 2, 'odkazy vloženy vícekrát');
    ok(await page.locator('a[data-pmq-topic]').count() === 2 && await page.locator('#pmq-files').count() === 1, 'původní tlačítka nebo přílohy chybí');
    // zákazník už něco vyplnil ručně
    await page.fill('#pmq-name', 'Jan Zkušební');
    await page.fill('#pmq-message', 'Termín do pátku, doprava Brno.');
    await page.click('#poptavka .psearch-matlink-note a');
    await page.waitForSelector('#psm-in', { state: 'visible', timeout: 15000 });
    await page.fill('#psm-in', '50 ks vrut 6x120\nCYKY-J 3x2,5 100 m\nxyzzy neexistuje 999');
    await page.click('.psm-go');
    await page.waitForFunction(() => document.querySelectorAll('.psm-item').length === 3 && !document.querySelector('.psm-prog'), null, { timeout: 15000 });
    await page.click('.psm-quote');
    await page.waitForFunction(() => document.querySelector('.psm-back').style.display === 'none', null, { timeout: 5000 }).catch(() => {});
    const st = await page.evaluate(() => ({ dlg: document.querySelector('.psm-back').style.display, hash: location.hash, path: location.pathname, msg: document.getElementById('pmq-message').value,
      name: document.getElementById('pmq-name').value, focus: document.activeElement && document.activeElement.id, top: Math.round(document.getElementById('poptavka').getBoundingClientRect().top),
      bottom: Math.round(document.getElementById('poptavka').getBoundingClientRect().bottom), vh: innerHeight }));
    ok(st.dlg === 'none', 'dialog zůstal otevřený');
    ok(st.path === '/nacenit-material/' && st.hash === '#poptavka', 'adresa: ' + st.path + st.hash);
    ok(/^Termín do pátku, doprava Brno\.\n\nProsím o nacenění materiálu:\n1\. 50 ks/.test(st.msg) && /CYKY-J 3x2,5/.test(st.msg) && /NENALEZENO: xyzzy/.test(st.msg), 'zpráva: ' + st.msg.slice(0, 200));
    ok(!/Kč/.test(st.msg), 'do poptávky nepatří ceny');
    ok(st.name === 'Jan Zkušební', 'ručně vyplněné jméno se změnilo: ' + st.name);
    ok(st.focus === 'pmq-email', 'fokus má být na prvním nevyplněném povinném poli, je: ' + st.focus);
    ok(st.top < st.vh * 0.8 && st.bottom > 0, 'formulář není v zorném poli: top=' + st.top + ' bottom=' + st.bottom + ' vh=' + st.vh);
    // formulář si koncept uloží sám (událost input) – po obnovení stránky se seznam neztratí
    // (formulář ukládá 400 ms po události input; náš zápis konceptu může přijít dřív – čeká se na uložení formulářem)
    await page.waitForFunction(() => { const d = JSON.parse(sessionStorage.getItem('pmq_draft_v1') || '{}'); return /Prosím o nacenění materiálu/.test(d.message || '') && d.name !== undefined; }, null, { timeout: 3000 }).catch(() => {});
    const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('pmq_draft_v1')));
    ok(draft.name === 'Jan Zkušební' && /Termín do pátku/.test(draft.message), 'koncept: ' + JSON.stringify(draft).slice(0, 160));
    // druhé předání (upravený seznam): předchozí vložený seznam se nahradí, vlastní text zůstane jednou
    await page.click('.pm-demand__actions .psearch-matlink');
    await page.waitForFunction(() => document.querySelector('.psm-back').style.display === 'flex', null, { timeout: 10000 });
    ok(/50 ks vrut 6x120/.test(await page.$eval('#psm-in', x => x.value)), 'znovu otevřený dialog nemá poslední seznam');
    await page.fill('#psm-in', '10 ks jistič B16');
    await page.click('.psm-go');
    await page.waitForFunction(() => document.querySelectorAll('.psm-item').length === 1 && !document.querySelector('.psm-prog'), null, { timeout: 15000 });
    await page.click('.psm-quote');
    const msg2 = await page.$eval('#pmq-message', x => x.value);
    ok((msg2.match(/Prosím o nacenění materiálu/g) || []).length === 1 && /jistič/i.test(msg2) && !/CYKY/.test(msg2), 'opakované předání: ' + msg2.slice(0, 200));
    ok((msg2.match(/Termín do pátku/g) || []).length === 1, 'vlastní text zdvojen nebo ztracen');
    ok(!(await page.evaluate(() => window.__submitted)) && !reqs.length, 'nic se nesmí odeslat: ' + reqs.join(', '));
    const dl = await page.evaluate(() => JSON.stringify(window.dataLayer || []));
    ok(!/vrut|cyky|xyzzy|jistič|Zkušební|Brno/i.test(dl), 'obsah seznamu ani údaje z formuláře nesmí do analytiky');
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
  async 'záloha bez workeru (starý prohlížeč, zákaz workerů): vyhledávání v hlavním vlákně'(b, dev) {
    for (const init of ['window.Worker = undefined;', 'window.Worker = function () { throw new Error("worker-src zakázán"); };']) {
      const { ctx, page, errors } = await newPage(b, dev, { init });
      await page.goto(BASE + '/');
      await typeQuery(page, 'jističe');
      ok(await page.evaluate(() => window.__psearch3Engine) === 'main', 'nepoužila se záloha v hlavním vlákně: ' + init);
      const first = await page.locator('#psearch3 .ps-item .ps-name').first().textContent();
      ok(/^Jistič/.test(first) && await page.locator('#psearch3 .ps-item').count() >= 5, 'výsledky bez workeru: ' + first);
      ok(!errors.length, 'chyby: ' + errors.join(' | '));
      await ctx.close();
    }
  },
  async 'prázdné pole: často hledané a seznam materiálu; s historií méně; klik hledá'(b, dev) {
    const { ctx, page, errors } = await newPage(b, dev, { consent: false });
    await page.goto(BASE + '/');
    await page.click('input[name=string]');
    await page.waitForSelector('#psearch3 .ps-pop .ps-cat', { timeout: 30000 });
    const chips = await page.$$eval('#psearch3 .ps-pop .ps-cat', a => a.map(x => x.textContent));
    ok(chips.length === 6, 'často hledané: ' + chips.join(', '));
    ok(await page.locator('#psearch3 .ps-mat').count() === 1, 'chybí nabídka seznamu materiálu');
    const r = await page.$eval('#psearch3', p => { const b = p.getBoundingClientRect(); return [b.left, b.right, document.documentElement.clientWidth, b.height]; });
    ok(r[0] >= 0 && r[1] <= r[2] + 1, 'panel přetéká: ' + r);
    ok(r[3] < 260, 'prázdný panel je příliš vysoký: ' + r[3]);
    if (dev.isMobile) {
      const hs = await page.$$eval('#psearch3 .ps-pop .ps-cat', a => a.map(x => x.getBoundingClientRect().height));
      ok(hs.every(h => h >= 28), 'malé cíle dotyku: ' + hs.join(','));
    }
    // klávesnice: šipka dolů vybere první štítek, Enter ho hledá
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !!document.querySelector('#psearch3 .ps-item'), null, { timeout: 30000 });
    ok(await page.$eval('input[name=string]', i => i.value) === chips[0], 'štítek nevyplnil dotaz');
    const ev = await page.evaluate(() => window.dataLayer.filter(e => e.event === 'naseptavac_historie'));
    ok(ev.length === 1 && ev[0].akce === 'oblibeny' && ev[0].search_term === chips[0], 'analytika: ' + JSON.stringify(ev));
    await ctx.close();
    // s vlastní historií: nejdřív historie, často hledané nejvýš 4 a bez dotazů, které už v historii jsou
    const h = await newPage(b, dev, { consent: true, init: `localStorage.setItem('psearch3.hist',JSON.stringify({v:1,q:[[${JSON.stringify(chips[1])},Date.now()]],p:[]}))` });
    await h.page.goto(BASE + '/');
    await h.page.click('input[name=string]');
    await h.page.waitForSelector('#psearch3 .ps-pop .ps-cat', { timeout: 30000 });
    const txt = await h.page.$eval('#psearch3', p => p.textContent);
    const c2 = await h.page.$$eval('#psearch3 .ps-pop .ps-cat', a => a.map(x => x.textContent));
    ok(txt.indexOf('Nedávná hledání') === 0 && c2.length === 4 && !c2.includes(chips[1]), 'historie + často hledané: ' + c2.join(', ') + ' | ' + txt.slice(0, 120));
    ok(!errors.length && !h.errors.length, 'chyby: ' + errors.concat(h.errors).join(' | '));
    await h.ctx.close();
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
console.log('Testováno: ' + (dist ? path.join(dist, entry) + ' (zveřejněný výstup vydání)' : jsFile));
for (const r of results) console.log(r[0].padEnd(18), r[1].padEnd(62), r[2]);
console.log(failed ? `\n${failed} testů selhalo` : '\nvše v pořádku');
process.exit(failed ? 1 : 0);
