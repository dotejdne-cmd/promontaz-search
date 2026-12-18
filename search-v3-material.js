/* ProMontaz – Seznam materiálu (B2B): vložený seznam (Excel, e-mail, výkaz) → dohledané produkty.
   Načítá se až po otevření (search-v3.js → openMaterial), hledá stejným jádrem jako našeptávač (Web Worker),
   nic neodesílá: výsledek si zákazník zkopíruje, vloží do formuláře nacenění (/nacenit-material/), který sám odešle,
   nebo (3.6.0) jisté položky přidá najednou do košíku (api.cart; nejisté, bez ceny, s variantou nebo s nesouhlasnou
   jednotkou se NEPŘIDÁVAJÍ, jen se vypíšou).
   Ceny jsou orientační: veřejná cena e-shopu s DPH za prodejní jednotku; cena za kus a za balení se nikdy
   nezaměňuje – přepočet jen tam, kde to údaje produktu jednoznačně dovolí, jinak se cena nepočítá. */
(function () {
  'use strict';
  var MAX_LINES = 150, MAX_LEN = 200, DRAFT_KEY = 'pmq_draft_v1', MSG_MAX = 4800, FORM_MAX = 5000, LAST_KEY = 'psearch3.matLast';
  var UNIT = {
    ks: 'ks', kus: 'ks', kusy: 'ks', kusu: 'ks', pc: 'ks', pcs: 'ks', bal: 'bal', baleni: 'bal', m: 'm', bm: 'm', metr: 'm', metru: 'm', metry: 'm',
    m2: 'm2', role: 'role', roli: 'role', rol: 'role', par: 'pár', paru: 'pár', pary: 'pár', paleta: 'paleta', palety: 'paleta', palet: 'paleta'
  };
  var UNITS_SHOWN = ['ks', 'bal', 'm', 'm2', 'role', 'pár', 'paleta'];
  function flat(s) {
    s = String(s || '').toLowerCase();
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.replace(/²/g, '2');
  }
  function num(t) { var n = parseFloat(String(t).replace(/\s/g, '').replace(',', '.')); return isFinite(n) && n > 0 && n <= 100000 ? Math.round(n * 1000) / 1000 : 0; }

  // ===== ROZBOR SEZNAMU =====
  // Řádek = jedna položka. Buňky z Excelu (tabulátor) nebo CSV (středník): samostatné číslo = množství,
  // samostatná jednotka = jednotka, EAN/kód zůstane v dotazu. Jinak množství z textu (parseQty jádra).
  function parseList(text, parseQty) {
    var lines = String(text || '').replace(/\r/g, '').split('\n'), out = [];
    for (var i = 0; i < lines.length && out.length < MAX_LINES; i++) {
      var line = lines[i].replace(/\s+$/, '').slice(0, MAX_LEN);
      if (!line.trim()) continue;
      var cells = line.split(/\t|;/).map(function (c) { return c.trim(); }).filter(Boolean);
      // hlavička tabulky (Název, Množství, MJ…) bez čísel
      if (!out.length && !/\d/.test(line) && cells.length > 1 && cells.every(function (c) { return /^(n[aá]zev|polo[zž]ka|mno[zž]stv[ií]|po[cč]et|mj|jednotka|k[oó]d|ean|pozn[aá]mka|cena|popis|materi[aá]l|ks)\.?$/i.test(c); })) continue;
      var qty = 0, unit = '', rest = [];
      cells.forEach(function (c) {
        var f = flat(c).replace(/\.$/, ''), m = /^(\d+(?:[.,]\d+)?)\s*([a-z]+2?)?$/.exec(f);
        if (!qty && m && (!m[2] || UNIT[m[2]]) && !/^\d{6,}$/.test(f)) { qty = num(m[1]); unit = m[2] ? UNIT[m[2]] : ''; return; }
        if (qty && !unit && UNIT[f] && cells.length > 1) { unit = UNIT[f]; return; }
        rest.push(c);
      });
      var q = rest.join(' ').replace(/^\s*(?:\d{1,3}[.)]\s+|[-–•*]\s*)/, '').replace(/\s+/g, ' ').trim();
      if (!qty && q) {
        var p = parseQty ? parseQty(q) : { q: 0 };
        if (p.q && p.query) { qty = p.q; unit = p.unit || ''; q = p.query; }
        else {
          // kód nebo EAN bez slov („8591530100053 2 bal“, „VR_7114 50 ks“, „5 ks EL_JIS_99010012“, „3x 8591530100053“)
          var fq = flat(q), m2;
          if ((m2 = /^([a-z0-9][\w.\/-]*\d[\w.\/-]*)\s+(\d+(?:[.,]\d+)?)\s*([a-z]+2?)?\.?$/.exec(fq)) && (!m2[3] || UNIT[m2[3]] || m2[3] === 'x')) {
            qty = num(m2[2]); unit = m2[3] && UNIT[m2[3]] || ''; q = q.split(/\s+/)[0];
          } else if ((m2 = /^(\d+(?:[.,]\d+)?)\s*(?:([a-z]+2?)\.?|x)\s+([a-z0-9][\w.\/-]*\d[\w.\/-]*)$/.exec(fq)) && (!m2[2] || UNIT[m2[2]] || m2[2] === 'x') && /\d/.test(m2[3]) && m2[3].length >= 5) {
            qty = num(m2[1]); unit = m2[2] && UNIT[m2[2]] || ''; q = q.split(/\s+/).pop();
          }
        }
      }
      if (!q) continue;
      out.push({ line: line.trim(), query: q, qty: qty || 1, qtyGiven: !!qty, unit: unit });
    }
    return { rows: out, truncated: lines.filter(function (l) { return l.trim(); }).length > out.length && out.length >= MAX_LINES };
  }

  // ===== PŘEPOČET JEDNOTEK A ORIENTAČNÍ CENA =====
  // it.unit = prodejní jednotka (cena je za ni), it.pack = obsah balení („100 ks“, „280 ml“, „100 m“).
  function parsePack(pack) {
    var m = /^\s*(\d+(?:[.,]\d+)?)\s*([^\d\s].*)$/.exec(pack || '');
    if (!m) return null;
    var u = UNIT[flat(m[2]).replace(/\.$/, '').trim()];
    return u ? { n: num(m[1]), u: u } : null;
  }
  function convert(row, it) {
    var pu = it.unit ? (UNIT[flat(it.unit)] || it.unit) : '', pk = parsePack(it.pack), q = row.qty, ru = row.unit;
    var r = { sell: null, unit: pu, note: '', warn: false, price: null };
    if (!pu) { r.note = 'Prodejní jednotka není uvedena – množství a cenu ověříme při nacenění.'; r.warn = true; return withPrice(r, it); }
    if (!ru || ru === pu) {
      r.sell = q;
      if ((pu === 'ks' || pu === 'bal' || pu === 'pár' || pu === 'paleta' || pu === 'role') && q !== Math.ceil(q)) { r.sell = Math.ceil(q); r.note = 'Zaokrouhleno na celé ' + pu + '.'; }
    } else if (pu === 'bal' && pk && pk.u === ru && pk.n > 0) {
      // „50 ks“ vrutů prodávaných po balení 100 ks → 1 bal
      r.sell = Math.ceil(q / pk.n - 1e-9);
      r.note = fmtNum(q) + ' ' + ru + ' = ' + r.sell + ' bal (balení ' + fmtNum(pk.n) + ' ' + pk.u + ')' + (r.sell * pk.n !== q ? ', zaokrouhleno nahoru na celá balení' : '') + '.';
    } else if (ru === 'bal' && pk && pk.u === pu && pk.n > 0) {
      // „3 bal“ produktu prodávaného po kusech s balením 50 ks → 150 ks
      r.sell = q * pk.n;
      r.note = fmtNum(q) + ' bal × ' + fmtNum(pk.n) + ' ' + pk.u + ' = ' + fmtNum(r.sell) + ' ' + pu + '.';
    } else {
      r.note = 'Jednotka nesouhlasí: požadujete ' + fmtNum(q) + ' ' + ru + ', prodává se po ' + pu + (it.pack ? ' (' + it.pack + ')' : '') + '. Upravte množství nebo jednotku.';
      r.warn = true;
    }
    return withPrice(r, it);
  }
  function withPrice(r, it) {
    if (r.sell != null && it.price > 0 && !it.from) r.price = Math.round(r.sell * it.price * 100) / 100;
    return r;
  }
  function fmtNum(n) { return String(Math.round(n * 1000) / 1000).replace('.', ','); }

  // stav řádku po hledání: exact (kód/EAN), single (jediná shoda), check (vybrán nejlepší, ověřte), pick (vyberte), none
  function classify(res) {
    var items = (res && res.items) || [];
    if (!items.length) return 'none';
    var ex = items.filter(function (x) { return x.exact; });
    if (ex.length === 1) return 'exact';
    if (ex.length > 1) return 'pick';                 // stejný kód u více produktů
    if (res.total === 1) return 'single';
    if (items.length > 1 && items[0].score - items[1].score >= 3) return 'check';
    return 'pick';
  }

  // text pro schránku a pro nacenění (bez cen – cenu potvrdí nacenění)
  function buildText(rows, withLinks) {
    var out = [];
    rows.forEach(function (r, i) {
      var it = r.cands && r.sel >= 0 ? r.cands[r.sel] : null;
      if (!it) { out.push((i + 1) + '. NENALEZENO: ' + r.line); return; }
      // bez jednotky v seznamu = prodejní jednotka e-shopu; s jinou jednotkou i přepočet („50 ks (= 1 bal)“)
      var c = convert(r, it), qty = fmtNum(r.qty) + ' ' + (r.unit || c.unit || 'MJ');
      var sell = r.unit && c.sell != null && (c.sell !== r.qty || c.unit !== r.unit) ? ' (= ' + fmtNum(c.sell) + ' ' + c.unit + ')' : '';
      var flag = r.state === 'exact' || r.state === 'single' || r.confirmed ? '' : ' [OVĚŘIT – zadáno: ' + r.line + ']';
      out.push((i + 1) + '. ' + qty + sell + ' – ' + it.name + (it.code ? ' (kód ' + it.code + ')' : '') + (withLinks ? ' ' + it.url : '') + flag + (c.warn ? ' [JEDNOTKA]' : ''));
    });
    return out.join('\n');
  }

  // Text poptávky: seznam se vloží do zprávy, ručně psaný text zákazníka zůstane. Předchozí vložený seznam
  // (přesně ten text, který jsme vložili minule) se nahradí novým; když ho zákazník mezitím upravil, nový se
  // připojí – nic, co napsal, se nesmaže. Vrací null, když se do pole (maxlength) seznam nevejde.
  function mergeMessage(cur, list, last, max) {
    cur = typeof cur === 'string' ? cur : '';
    max = max || FORM_MAX;
    var base = cur, at = -1;
    // jen celý, neupravený blok (ohraničený začátkem/koncem řádku); dopsaný text na jeho konci = úprava → připojit
    if (last) for (var k = cur.indexOf(last); k >= 0; k = cur.indexOf(last, k + 1)) {
      var e = k + last.length;
      if ((k === 0 || cur.charAt(k - 1) === '\n') && (e === cur.length || cur.charAt(e) === '\n')) { at = k; break; }
    }
    if (at >= 0) base = cur.slice(0, at) + '\u0000' + cur.slice(at + last.length);
    base = base.replace(/\s+$/, '');
    var room = max - base.replace('\u0000', '').length - (base.indexOf('\u0000') < 0 && base ? 2 : 0);
    if (room < 200) return null;
    var text = list;
    if (text.length > room) text = text.slice(0, room - 90).replace(/\n[^\n]*$/, '') + '\n… (seznam zkrácen – celý seznam vložte jako přílohu nebo do zprávy)';
    var out = base.indexOf('\u0000') >= 0 ? base.replace('\u0000', text) : (base ? base + '\n\n' + text : text);
    return { message: out, inserted: text };
  }

  if (typeof window === 'undefined') {
    module.exports = { parseList: parseList, convert: convert, classify: classify, buildText: buildText, parsePack: parsePack, mergeMessage: mergeMessage };
    return;
  }

  // ===== UI =====
  var api = null, root = null, opener = null, rows = [], runId = 0, lastText = '';
  var A = '#f28c1e';
  var css = '' +
    '.psm-back{position:fixed;inset:0;z-index:100000020;background:rgba(20,24,28,.55);display:flex;align-items:flex-start;justify-content:center;overflow-y:auto;padding:24px 12px}' +
    '.psm:focus{outline:none}' +
    '.psm{background:#fff;color:#23272b;width:100%;max-width:980px;border-radius:8px;box-shadow:0 18px 50px rgba(0,0,0,.3);font:inherit;font-size:14px;line-height:1.4}' +
    '.psm h2{margin:0;font-size:20px}' +
    '.psm-head{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #eceef0}' +
    '.psm-close{border:0;background:none;font-size:28px;line-height:1;cursor:pointer;color:#6b7177;padding:0 6px}' +
    '.psm-body{padding:16px 18px}' +
    '.psm textarea{width:100%;box-sizing:border-box;min-height:180px;font:inherit;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;padding:10px;border:1px solid #c9ced3;border-radius:4px}' +
    '.psm-btn{display:inline-block;padding:10px 16px;border:1px solid ' + A + ';background:' + A + ';color:#fff;font:inherit;font-weight:600;border-radius:4px;cursor:pointer;text-decoration:none}' +
    '.psm-btn.psm-sec{background:#fff;color:#23272b}' +
    '.psm-btn:disabled{opacity:.5;cursor:default}' +
    '.psm-hint{color:#6b7177;font-size:13px}' +
    '.psm-acts{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}' +
    '.psm-sum{position:sticky;bottom:0;padding:12px 18px;border-top:1px solid #d9dce0;background:#f7f8f9;border-radius:0 0 8px 8px;box-shadow:0 -4px 12px rgba(0,0,0,.06)}' +
    '.psm-sum b{font-weight:700}' +
    '.psm-item{display:grid;grid-template-columns:minmax(0,1fr) 210px 190px 32px;gap:12px;align-items:start;padding:10px 0;border-bottom:1px solid #eceef0}' +
    '.psm-src{color:#6b7177;font-size:12px;margin-bottom:4px;word-break:break-word}' +
    '.psm-st{display:inline-block;font-size:12px;font-weight:600;padding:1px 7px;border-radius:10px;margin-right:6px}' +
    '.psm-s-exact .psm-st,.psm-s-single .psm-st,.psm-ok .psm-st{background:#e6f4ea;color:#1e6b34}' +
    '.psm-s-check .psm-st,.psm-s-pick .psm-st{background:#fff1dc;color:#8a4b00}' +
    '.psm-s-none .psm-st{background:#fde8e8;color:#a12222}' +
    '.psm-s-pick select,.psm-s-check select{border-color:' + A + '}' +
    '.psm select,.psm input[type=number],.psm input[type=text]{font:inherit;padding:5px 6px;border:1px solid #c9ced3;border-radius:4px;max-width:100%;box-sizing:border-box}' +
    '.psm select.psm-pick{width:100%}' +
    '.psm-prod{margin-top:4px}' +
    '.psm-prod a{color:#23272b;font-weight:500}' +
    '.psm-meta{color:#6b7177;font-size:12px}' +
    '.psm-qty{display:flex;gap:4px}' +
    '.psm-qty input{width:76px;flex:0 0 76px}.psm-qty select{flex:1;min-width:0}' +
    '.psm-calc{text-align:right}' +
    '.psm-calc .psm-note{display:block;text-align:left;font-size:12px;color:#6b7177;margin-top:4px}' +
    '.psm-calc .psm-warn{color:#a12222}' +
    '.psm-del{border:0;background:none;font-size:20px;color:#6b7177;cursor:pointer;line-height:1;padding:4px}' +
    '.psm-re{display:flex;gap:6px;margin-top:4px}.psm-re input{flex:1;min-width:0}' +
    '.psm-sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}' +
    '@media (max-width:700px){.psm-back{padding:0}.psm{border-radius:0;min-height:100%}' +
    '.psm-item{grid-template-columns:1fr 32px}.psm-item .psm-qty,.psm-item .psm-calc{grid-column:1}.psm-calc{text-align:left}' +
    '.psm-del{grid-row:1;grid-column:2}}';

  function esc(s) { return api.esc(s); }
  function el(sel) { return root && root.querySelector(sel); }
  function money(n) { return api.fmt(n); }

  function open(a, opts) {
    api = a;
    opts = opts || {};
    if (root) { show(opts.text); return; }
    var st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
    root = document.createElement('div');
    root.className = 'psm-back';
    root.innerHTML = '<div class="psm" role="dialog" aria-modal="true" aria-labelledby="psm-t" tabindex="-1">' +
      '<div class="psm-head"><h2 id="psm-t">Seznam materiálu</h2><button type="button" class="psm-close" aria-label="Zavřít">×</button></div>' +
      '<div class="psm-body"></div><div class="psm-sum" hidden></div><div class="psm-sr" aria-live="polite"></div></div>';
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    show(opts.text);
  }
  function show(text) {
    opener = document.activeElement;
    if (!root.parentNode) document.body.appendChild(root);
    root.style.display = 'flex';
    document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey, true);   // i když fokus po překreslení skončí na body
    api.track('seznam_materialu', { akce: 'otevreni' });
    if (text) { lastText = text; return run(text); }
    stepInput();
  }
  function close(target) {
    runId++;
    root.style.display = 'none';
    document.documentElement.style.overflow = '';
    document.removeEventListener('keydown', onKey, true);
    // #seznam-materialu v adrese by dialog po obnovení stránky otevřel znovu
    if (location.hash === '#seznam-materialu') try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
    var f = target && target.focus ? target : opener;
    if (f && f.focus) try { f.focus({ preventScroll: !!target }); } catch (e) { try { f.focus(); } catch (x) {} }
  }
  function say(t) { var s = el('.psm-sr'); if (s) s.textContent = t; }
  // překreslení odstranilo zaměřený prvek (Vyhledat, Odebrat…) → fokus zpět do dialogu, ne na stránku
  function keepFocus() { if (root && !root.contains(document.activeElement)) { var d = el('.psm'); if (d) d.focus(); } }

  function stepInput() {
    el('.psm-sum').hidden = true;
    el('.psm-body').innerHTML =
      '<p style="margin-top:0">Vložte seznam – každá položka na samostatný řádek (z Excelu, e-mailu nebo výkazu). ' +
      'Množství a jednotku můžete napsat před název i za něj, funguje i kód produktu nebo EAN.</p>' +
      '<label class="psm-sr" for="psm-in">Seznam materiálu</label>' +
      '<textarea id="psm-in" spellcheck="false" placeholder="50 ks vrut 6x120&#10;CYKY-J 3x2,5 100 m&#10;jistič B16 1P 10x&#10;8591530100053&#10;sanitární silikon bílý 6 ks"></textarea>' +
      '<div class="psm-acts"><button type="button" class="psm-btn psm-go">Vyhledat položky</button>' +
      '<span class="psm-hint">Nejvýš ' + MAX_LINES + ' řádků. Seznam zůstává ve vašem prohlížeči – nic se neodesílá.</span></div>';
    var ta = el('#psm-in');
    ta.value = lastText;
    ta.focus();
  }

  function run(text) {
    var parsed = parseList(text, api.parseQty), my = ++runId;
    if (!parsed.rows.length) { stepInput(); return; }
    rows = parsed.rows.map(function (r) { r.state = 'wait'; r.cands = null; r.sel = -1; r.confirmed = false; return r; });
    el('.psm-body').innerHTML = '<p class="psm-hint">Hledám položky… <span class="psm-prog">0 / ' + rows.length + '</span></p>' +
      (parsed.truncated ? '<p class="psm-hint">Seznam je delší než ' + MAX_LINES + ' řádků – zpracovává se prvních ' + MAX_LINES + '.</p>' : '');
    keepFocus();
    var k = 0;
    function next() {
      if (my !== runId) return;
      if (k >= rows.length) { render(); api.track('seznam_materialu', counts('hledani')); return; }
      var r = rows[k++];
      api.ask(r.query, 6, true).then(function (res) { setResult(r, res); }, function () { setResult(r, null); }).then(function () {
        var p = el('.psm-prog');
        if (p) p.textContent = k + ' / ' + rows.length;
        next();
      });
    }
    next();
  }
  function setResult(r, res) {
    r.cands = res && res.items ? res.items.slice(0, 6) : [];
    r.total = res ? res.total : 0;
    r.state = classify(res);
    r.sel = r.state === 'none' ? -1 : r.state === 'exact' ? indexOfExact(r.cands) : 0;
  }
  function indexOfExact(c) { for (var i = 0; i < c.length; i++) if (c[i].exact) return i; return 0; }
  var LABEL = { exact: 'Shoda kódu', single: 'Nalezeno', check: 'Ověřte výběr', pick: 'Vyberte produkt', none: 'Nenalezeno' };

  function rowHtml(r, i) {
    var it = r.sel >= 0 && r.cands ? r.cands[r.sel] : null, ok = r.confirmed && r.state !== 'none';
    var cls = 'psm-item psm-s-' + r.state + (ok ? ' psm-ok' : '');
    var html = '<div class="' + cls + '" data-r="' + i + '"><div>' +
      '<div class="psm-src">' + (i + 1) + '. zadáno: „' + esc(r.line) + '“</div>' +
      '<span class="psm-st">' + (ok ? 'Vybráno' : LABEL[r.state] || '') + '</span>';
    if (r.state !== 'none' && r.cands.length > 1 && r.state !== 'exact' && r.state !== 'single') {
      html += '<select class="psm-pick" aria-label="Produkt pro řádek ' + (i + 1) + '">' + r.cands.map(function (c, j) {
        return '<option value="' + j + '"' + (j === r.sel ? ' selected' : '') + '>' + esc(c.name) + (c.price > 0 ? ' – ' + esc((c.from ? 'od ' : '') + money(c.price)) + esc(api.unitLabel(c.unit, c.pack) ? ' ' + api.unitLabel(c.unit, c.pack) : '') : ' – cena na dotaz') + '</option>';
      }).join('') + '<option value="-1"' + (r.sel < 0 ? ' selected' : '') + '>— žádný z nich —</option></select>' +
        (r.total > r.cands.length ? '<div class="psm-meta">Nalezeno ' + r.total + ' produktů – zobrazeno ' + r.cands.length + ' nejlepších. Upřesněte dotaz níže.</div>' : '');
    }
    if (it) {
      html += '<div class="psm-prod"><a href="' + (api.safeUrl(it.url) ? esc(it.url) : '#') + '" target="_blank" rel="noopener">' + esc(it.name) + '</a>' +
        '<div class="psm-meta">' + [it.code ? 'kód ' + esc(it.code) : '', it.manufacturer ? esc(it.manufacturer) : '', it.stock ? 'skladem' : ''].filter(Boolean).join(' · ') + '</div></div>';
    }
    if (r.state === 'none' || r.sel < 0 || (r.state === 'pick' && r.total > r.cands.length)) {
      html += '<div class="psm-re"><input type="text" class="psm-q" value="' + esc(r.query) + '" aria-label="Upravit hledání pro řádek ' + (i + 1) + '"><button type="button" class="psm-btn psm-sec psm-again">Hledat</button></div>';
    }
    html += '</div><div class="psm-qty"><input type="number" class="psm-n" min="0" step="any" value="' + esc(String(r.qty)) + '" aria-label="Množství, řádek ' + (i + 1) + '">' +
      '<select class="psm-u" aria-label="Jednotka, řádek ' + (i + 1) + '"><option value="">' + (it && it.unit ? esc(it.unit) + ' (e-shop)' : 'MJ e-shopu') + '</option>' +
      UNITS_SHOWN.map(function (u) { return '<option value="' + u + '"' + (r.unit === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></div>';
    html += '<div class="psm-calc">';
    if (it) {
      var c = convert(r, it);
      html += c.price != null ? '<b>' + money(c.price) + '</b><span class="psm-meta"> s DPH</span>' : '<span class="psm-meta">' + (it.from ? 'cena podle varianty' : it.price > 0 ? 'cenu nelze spočítat' : 'cena na dotaz') + '</span>';
      if (c.sell != null) html += '<span class="psm-note">' + fmtNum(c.sell) + ' ' + esc(c.unit) + (it.price > 0 ? ' × ' + (it.from ? 'od ' : '') + money(it.price) : '') + '</span>';
      if (c.note) html += '<span class="psm-note' + (c.warn ? ' psm-warn' : '') + '">' + esc(c.note) + '</span>';
      if (r.added === it.url + '|' + c.sell) html += '<span class="psm-note" style="color:#2e7d32;font-weight:600">V košíku ✓</span>';
    }
    html += '</div><button type="button" class="psm-del" aria-label="Odebrat řádek ' + (i + 1) + '">×</button></div>';
    return html;
  }
  function counts(akce) {
    var c = { akce: akce, radku: rows.length, jiste: 0, overit: 0, nenalezeno: 0 };
    rows.forEach(function (r) {
      if (r.state === 'none' || r.sel < 0) c.nenalezeno++;
      else if (r.state === 'exact' || r.state === 'single' || r.confirmed) c.jiste++;
      else c.overit++;
    });
    return c;
  }
  function render() {
    var body = el('.psm-body');
    body.innerHTML = '<div class="psm-list">' + rows.map(rowHtml).join('') + '</div>' +
      '<div class="psm-acts"><button type="button" class="psm-btn psm-sec psm-edit">Upravit seznam</button>' +
      '<span class="psm-hint">Minimální odběr a násobky balení index e-shopu neobsahuje – ověříme je při nacenění.</span></div>';
    summary();
    keepFocus();
  }
  function summary() {
    var c = counts(''), sum = 0, n = 0;
    rows.forEach(function (r) {
      var it = r.sel >= 0 && r.cands ? r.cands[r.sel] : null;
      if (!it) return;
      var cv = convert(r, it);
      if (cv.price != null) { sum += cv.price; n++; }
    });
    var s = el('.psm-sum');
    s.hidden = false;
    s.innerHTML = '<div>Položek: <b>' + rows.length + '</b> · jisté: <b>' + c.jiste + '</b> · k ověření: <b>' + c.overit + '</b> · nenalezeno: <b>' + c.nenalezeno + '</b></div>' +
      (n ? '<div style="margin-top:4px">Orientační součet s DPH: <b>' + money(Math.round(sum * 100) / 100) + '</b> <span class="psm-meta">(' + n + ' z ' + rows.length +
        ' položek s cenou; veřejné ceny e-shopu bez dopravy – konečnou cenu, dostupnost a termín potvrdíme v nacenění)</span></div>' : '') +
      '<div class="psm-acts">' + cartBtn() + '<button type="button" class="psm-btn' + (cartBtn() ? ' psm-sec' : '') + ' psm-quote">Poslat k nacenění</button>' +
      '<button type="button" class="psm-btn psm-sec psm-copy">Kopírovat seznam</button><span class="psm-hint psm-msg" role="status"></span></div>';
    say('Položek ' + rows.length + ', k ověření ' + c.overit + ', nenalezeno ' + c.nenalezeno);
  }
  // ===== KOŠÍK =====
  // Přidají se jen řádky, u kterých je vše jasné: produkt vybrán a potvrzen (shoda kódu / jediná shoda / zákazník vybral),
  // jednotka souhlasí, produkt má cenu a není s variantou. Ostatní se nepřidají a zákazník se dozví proč.
  function cartPlan() {
    var ok = [], skip = [];
    rows.forEach(function (r, i) {
      var it = r.sel >= 0 && r.cands ? r.cands[r.sel] : null;
      if (!it) return skip.push({ i: i, why: 'nenalezeno' });
      if (!(r.state === 'exact' || r.state === 'single' || r.confirmed)) return skip.push({ i: i, why: 'ověřte výběr produktu' });
      var c = convert(r, it);
      if (c.warn || c.sell == null) return skip.push({ i: i, why: 'jednotka nesouhlasí' });
      if (!api.cart.can(it)) return skip.push({ i: i, why: it.from ? 'varianta – vyberte na stránce produktu' : 'bez ceny, jen nacenění' });
      if (r.added === it.url + '|' + c.sell) return;            // už v košíku z tohoto okna
      ok.push({ i: i, r: r, it: it, amt: c.sell });
    });
    return { ok: ok, skip: skip };
  }
  function cartBtn() {
    if (!api || !api.cart) return '';
    var n = cartPlan().ok.length;
    return n ? '<button type="button" class="psm-btn psm-cart">Přidat do košíku (' + n + ')</button>' : '';
  }
  var cartBusy = false;
  function addCart() {
    if (cartBusy) return;
    var plan = cartPlan(), done = 0, fail = [], b = el('.psm-cart');
    if (!plan.ok.length) return;
    cartBusy = true; if (b) b.disabled = true;
    var k = 0;
    (function next() {
      if (k >= plan.ok.length) return fin();
      var x = plan.ok[k++];
      msg('Přidávám ' + k + ' z ' + plan.ok.length + '…');
      api.cart.add(x.it, x.amt).then(function (res) {
        if (res.ok) { done++; x.r.added = x.it.url + '|' + x.amt; } else fail.push({ i: x.i, why: res.why });
        next();
      });
    })();
    function fin() {
      cartBusy = false;
      var left = plan.skip.concat(fail), parts = [];
      api.track('seznam_materialu', { akce: 'kosik', radku: rows.length, pridano: done, nepridano: left.length });
      render();
      var m = el('.psm-msg');
      if (m) {
        m.innerHTML = '<b>Přidáno do košíku: ' + done + ' z ' + rows.length + ' řádků.</b> <a href="/kosik/">Přejít do košíku</a>' +
          (left.length ? '<br>Nepřidáno: ' + left.slice(0, 12).map(function (x) { return (x.i + 1) + '. ' + esc(x.why); }).join('; ') + (left.length > 12 ? '; …' : '') : '');
        m.style.display = 'block';
      }
      say('Přidáno do košíku ' + done + ' řádků' + (left.length ? ', nepřidáno ' + left.length : ''));
    }
  }
  function rowOf(e) { var x = e.target.closest('[data-r]'); return x ? Number(x.getAttribute('data-r')) : -1; }
  // Výměna řádku odebere zaměřené pole → prohlížeč vyvolá blur/change znovu; vnořené překreslení se přeskočí.
  var busy = false;
  function rerenderRow(i) {
    if (busy) return;
    busy = true;
    try {
      var old = root.querySelector('[data-r="' + i + '"]');
      if (old && old.parentNode) {
        var tmp = document.createElement('div');
        tmp.innerHTML = rowHtml(rows[i], i);
        old.parentNode.replaceChild(tmp.firstChild, old);
      }
    } finally { busy = false; }
    summary();
    keepFocus();
  }
  function onClick(e) {
    var t = e.target;
    if (t === root || t.closest('.psm-close')) return close();
    if (t.closest('.psm-go')) { lastText = el('#psm-in').value; return run(lastText); }
    if (t.closest('.psm-edit')) return stepInput();
    if (t.closest('.psm-copy')) return copy();
    if (t.closest('.psm-cart')) return addCart();
    if (t.closest('.psm-quote')) return quote();
    var i = rowOf(e);
    if (i < 0) return;
    if (t.closest('.psm-del')) {
      rows.splice(i, 1);
      if (!rows.length) return stepInput();
      return render();
    }
    if (t.closest('.psm-again')) {
      var r = rows[i], q = root.querySelector('[data-r="' + i + '"] .psm-q').value.trim().slice(0, MAX_LEN);
      if (!q) return;
      r.query = q;
      api.ask(q, 6, true).then(function (res) {
        setResult(r, res); r.confirmed = false; rerenderRow(i);
        var f = root.querySelector('[data-r="' + i + '"] .psm-pick') || root.querySelector('[data-r="' + i + '"] .psm-q');
        if (f) f.focus();
      }, function () {});
    }
  }
  function onChange(e) {
    var i = rowOf(e), t = e.target;
    if (i < 0) return;
    var r = rows[i];
    if (t.classList.contains('psm-pick')) { r.sel = Number(t.value); r.confirmed = r.sel >= 0; }
    else if (t.classList.contains('psm-n')) { var v = num(t.value); if (v) { r.qty = v; r.qtyGiven = true; } }
    else if (t.classList.contains('psm-u')) r.unit = t.value;
    else return;
    rerenderRow(i);
    var f = root.querySelector('[data-r="' + i + '"] ' + (t.classList.contains('psm-pick') ? '.psm-pick' : t.classList.contains('psm-n') ? '.psm-n' : '.psm-u'));
    if (f) f.focus();
  }
  function onKey(e) {
    if (!root || root.style.display === 'none') return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (e.key === 'Enter' && e.target.classList.contains('psm-q')) { e.preventDefault(); var b = e.target.parentNode.querySelector('.psm-again'); if (b) b.click(); }
    if (e.key === 'Tab') {                               // fokus zůstane v dialogu
      var f = root.querySelectorAll('button,select,input,textarea,a[href]');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (!root.contains(a) || a === el('.psm')) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
  }
  function msg(t) { var m = el('.psm-msg'); if (m) m.textContent = t; }
  function copy() {
    var text = 'Seznam materiálu – ProMontaz.cz\n' + buildText(rows, true);
    var done = function () { msg('Seznam je ve schránce.'); api.track('seznam_materialu', counts('kopirovat')); };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      root.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      if (ok) done(); else msg('Kopírování prohlížeč nepovolil – označte seznam ručně.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  // Předání do formuláře nacenění: koncept formuláře (sessionStorage pmq_draft_v1, stejný mechanismus, jaký
  // formulář používá sám) – vyplní se text poptávky, ostatní údaje zůstanou. Odesílá až zákazník.
  function readDraft() {
    var d = null;
    try { d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { d = null; }
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  }
  function lastList() { try { return sessionStorage.getItem(LAST_KEY) || ''; } catch (e) { return ''; } }
  function quoteUrl() { return api.CONFIG.quoteUrl || '/nacenit-material/'; }
  function onQuotePage() {
    try { return new URL(quoteUrl(), location.href).pathname.replace(/\/+$/, '') === location.pathname.replace(/\/+$/, ''); } catch (e) { return false; }
  }
  // pole zprávy formuláře nacenění na této stránce (vlastní formulář pmq, záložní formulář Shoptetu)
  function formMessage() {
    return document.getElementById('pmq-message') || document.querySelector('#poptavka textarea[name="message"]');
  }
  function quote() {
    var list = 'Prosím o nacenění materiálu:\n' + buildText(rows, false);
    if (list.length > MSG_MAX) list = list.slice(0, MSG_MAX - 80).replace(/\n[^\n]*$/, '') + '\n… (seznam zkrácen – celý seznam vložte jako přílohu nebo do zprávy)';
    var ta = onQuotePage() ? formMessage() : null;
    var d = readDraft();
    var m = mergeMessage(ta ? ta.value : d.message, list, lastList(), FORM_MAX);
    if (!m) { msg('Zpráva ve formuláři je už dlouhá – seznam zkopírujte (Kopírovat seznam) a pošlete jako přílohu.'); return; }
    d.message = m.message;
    try { sessionStorage.setItem(LAST_KEY, m.inserted); } catch (e) {}
    if (ta) {
      // formulář je na této stránce: jen změna #hash by stránku nenačetla znovu → vyplnit přímo, nic neodeslat
      try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch (e) {}
      ta.value = m.message;
      var ev;
      try { ev = new Event('input', { bubbles: true }); } catch (e) { ev = document.createEvent('Event'); ev.initEvent('input', true, false); }
      ta.dispatchEvent(ev);                               // formulář si uloží koncept a zruší případné chybové označení
      api.track('seznam_materialu', counts('naceneni'));
      var next = null;
      ['pmq-name', 'pmq-email', 'pmq-zip'].some(function (id) { var x = document.getElementById(id); if (x && !x.value.trim()) { next = x; return true; } return false; });
      close(next || ta);
      try { history.replaceState(history.state, '', location.pathname + location.search + '#poptavka'); } catch (e) {}
      var sec = document.getElementById('poptavka') || ta;
      try { sec.scrollIntoView({ block: 'start' }); } catch (e) { sec.scrollIntoView(); }
      announce('Seznam materiálu je vložený do zprávy formuláře poptávky. Doplňte kontakt a poptávku odešlete.');
      return;
    }
    if (!d.topic) d.topic = 'priloha';
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch (e) {
      msg('Prohlížeč nepovolil předání – použijte Kopírovat seznam a vložte ho do formuláře.');
      return;
    }
    api.track('seznam_materialu', counts('naceneni'));
    location.href = quoteUrl() + '#poptavka';
  }
  // hlášení pro čtečku i po zavření dialogu
  function announce(t) {
    var n = document.getElementById('psm-live');
    if (!n) {
      n = document.createElement('div'); n.id = 'psm-live'; n.setAttribute('aria-live', 'polite');
      n.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
      document.body.appendChild(n);
    }
    n.textContent = ''; setTimeout(function () { n.textContent = t; }, 50);
  }

  window.__psearch3Material = { open: open, close: close };
})();
