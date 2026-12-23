/* ProMontáž – objednávka krok 1: oprava skryté dopravy dřeva.
   promontaz-ui.js schová „Individuální doprava dřeva“ (id 29), když jde běžná doprava. Když ji ale zákazník měl zvolenou
   z dřívějška (dřevo z košíku mezitím odebral), zůstala skrytá a přitom zaškrtnutá a účtovala se (např. 1 000 Kč u kabelu).
   Tady se v tom případě přepne na první běžnou dopravu a přepočítá souhrn funkcí Shoptetu. Nic jiného nemění. */
(function () {
  if (location.pathname.indexOf('/objednavka/krok-1') !== 0) return;
  function fix() {
    var wood = document.getElementById('shippingId-29'), $ = window.jQuery, shared = window.shoptet && window.shoptet.checkoutShared;
    if (!wood || !wood.checked || !$ || !shared || typeof shared.callShippingBillingRelations !== 'function') return;
    var row = $(wood).closest('.radio-wrapper');
    if (!row.length || row[0].offsetParent) return;                       // je vidět = zákazník ji opravdu chce
    var next = $('input[name="shippingId"]').filter(function () {
      return this !== wood && !this.disabled && !$(this).hasClass('choose-branch') && $(this).closest('.radio-wrapper')[0].offsetParent;
    }).first();
    if (!next.length) return;
    row.removeClass('active');
    next.prop('checked', true).closest('.radio-wrapper').addClass('active');
    shared.callShippingBillingRelations();
  }
  function start() { setTimeout(fix, 0); setTimeout(fix, 800); }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
