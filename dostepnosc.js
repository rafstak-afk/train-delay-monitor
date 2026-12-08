// TODO 169 (8.12): dostępność (WCAG 2.2) wspólna dla wszystkich stron — bez zmian w wyglądzie.
//  D3  po odświeżeniu listy klawiatura / czytnik wraca na ten sam przycisk lub link (listy budują się od nowa co minutę)
//  D4  krótkie komunikaty („Znaleziono: …”, błędy, dymki) są czytane przez czytnik ekranu; same zmiany godziny — nie
//  D8  „ogranicz animacje” w telefonie zatrzymuje miganie
//  D11 główny obszar strony (main)
(function () {
  "use strict";
  var ROW = "tr,.rrow,.entry,.leg-row,.card,li";
  function ready(f) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", f); else f(); }
  var st = document.createElement("style");
  st.textContent = "@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-iteration-count:1!important}}" +
    ".cz-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}" +
    ".cz-kb:focus{position:static;width:auto;height:auto;margin:2px 0;padding:4px 8px;clip-path:none;overflow:visible;white-space:normal;font-size:13px}";
  document.head.appendChild(st);

  // ----- D3 -----
  function sig(el) { return [el.tagName, el.id, el.getAttribute("href") || el.getAttribute("data-train-url") || "", el.getAttribute("title") || "", el.getAttribute("role") || "", el.className && String(el.className).split(" ")[0]].join("|"); }
  function rowKey(el) { var r = el.parentElement && el.parentElement.closest(ROW); if (!r) return ""; var a = r.querySelector("a[href]"); return r.id || (a ? a.getAttribute("href") : "") || r.getAttribute("data-train-url") || ""; }
  var last = null;
  document.addEventListener("focusin", function (e) {
    var el = e.target;
    // pola tekstowe pomijamy — samo wraca klawiatura ekranowa
    if (!el.matches || !el.matches("a[href],button,summary,[role=button],[role=link]")) { last = null; return; }
    last = { el: el, sig: sig(el), row: rowKey(el) };
  });
  document.addEventListener("focusout", function (e) { var l = last; setTimeout(function () { if (l && l === last && e.target === l.el && l.el.isConnected) last = null; }, 0); });
  function restore() {
    if (!last || last.el.isConnected) return;
    var l = last, a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement) { last = null; return; }
    var same = [].filter.call(document.querySelectorAll(l.el.tagName), function (x) { return x.offsetParent !== null && sig(x) === l.sig; });
    var hit = l.row ? same.filter(function (x) { return rowKey(x) === l.row; })[0] : same.length === 1 ? same[0] : null;
    if (hit) hit.focus({ preventScroll: true });
  }

  // element z role=button / link, który nie jest przyciskiem: Enter i spacja działają jak stuknięcie
  document.addEventListener("keydown", function (e) {
    var t = e.target; if (e.defaultPrevented || (e.key !== "Enter" && e.key !== " ") || !t.matches || !t.matches("[role=button]:not(button):not(a):not(summary)")) return;
    e.preventDefault(); t.click();
  });

  // ----- D4 -----
  var live, saidKey = {}, timer = {};
  function say(t) { if (!live || !t) return; live.textContent = ""; setTimeout(function () { live.textContent = t; }, 60); }
  function watch(el) {
    if (!el || el._czLive) return; el._czLive = 1;
    var k = el.id, toast = k === "toast";
    var f = function () {
      clearTimeout(timer[k]);
      timer[k] = setTimeout(function () {
        var t = el.offsetParent === null && !toast ? "" : String(el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 200), key = toast ? t : t.replace(/\d{1,2}:\d{2}(:\d{2})?/g, "");
        // ten sam komunikat (poza godzinami) najwyżej raz na 10 min — odświeżanie w tle nie gada
        if (!t || (!toast && Date.now() - (saidKey[k + key] || 0) < 600000)) return;
        saidKey[k + key] = Date.now(); say(t);
      }, toast ? 50 : 500);
    };
    new MutationObserver(f).observe(el, { childList: true, characterData: true, subtree: true });
    if (toast) f();
  }
  ready(function () {
    live = document.createElement("div"); live.className = "cz-sr"; live.setAttribute("role", "status"); live.setAttribute("aria-live", "polite"); document.body.appendChild(live);
    var main = document.querySelector("main,[role=main]") || document.querySelector(".container,.wrap,.app");
    if (main && main.tagName !== "MAIN") main.setAttribute("role", "main");
    ["status", "resultsStatus", "toast"].forEach(function (id) { watch(document.getElementById(id)); });
    new MutationObserver(function () { restore(); var t = document.getElementById("toast"); if (t && !t._czLive) watch(t); }).observe(document.body, { childList: true, subtree: true });
  });
})();
