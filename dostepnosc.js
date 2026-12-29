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
    // TODO 357 (profil autora): znaczniki na mapie pomijamy — po przybliżeniu znikają, a przywrócenie zaznaczenia na „takim samym” gdzie indziej przesuwało tam mapę
    var author = false; try { author = localStorage.getItem("showVersionBadge") === "1"; } catch (x) {}
    if (author && el.closest(".leaflet-marker-pane")) { last = null; return; }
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
  // ----- TODO 243 etap 1 (15.12, uwagi PZN po teście NVDA) — najpierw profil autora -----
  //  1  znaczki (emoji, strzałki, gwiazdki) w przyciskach, linkach i nagłówkach nie są czytane — w osobnym <span aria-hidden>;
  //     przycisk z samym znakiem dostaje nazwę z title; aria-label bez emoji
  function a11yOn() { return true; }   // etap 1: dla wszystkich od 15.12 (v10.105)
  function a11yBeta() { return true; }   // etapy 2–3 + pkt 6: dla wszystkich od 15.12 (v10.109)
  var EMO = /(?:\p{Extended_Pictographic}|[←-⇿■-◿☀-➿⬀-⯿×⋮])(?:️|‍(?:\p{Extended_Pictographic}|[☀-➿]))*|\p{Regional_Indicator}{2}/gu;
  var EMO1 = new RegExp(EMO.source, "u");
  var CLICK = "button,a[href],summary,[role=button],[role=link],[role=tab],label,h1,h2,h3,h4,th";
  function bare(s) { return String(s || "").replace(EMO, "").replace(/[️‍]/g, "").replace(/\s+/g, " ").trim(); }
  // 15.12 v10.112: BEZ zmiany budowy strony (wcześniej emoji szły do osobnego <span> — kod stron, który wpisuje tekst
  // do „pierwszego spana”, nadpisywał wtedy ikonę: „Dziś Dziś” w Komunikacji). Teraz nazwa dla czytnika = aria-label
  // z tekstu bez znaków; ustawiona przez nas (data-czal) jest odświeżana, gdy tekst się zmieni, i zdejmowana, gdy znaków już nie ma.
  function visText(el) {
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), out = "", n;
    while ((n = w.nextNode())) { var p = n.parentNode; if (p && p.closest && p.closest("[aria-hidden=true],svg,style,script")) continue; out += n.nodeValue; }
    return out;
  }
  function setAl(el, v) { el.setAttribute("data-czal", v); if (el.getAttribute("aria-label") !== v) el.setAttribute("aria-label", v); }
  function fixEl(el) {
    if (!el || el.nodeType !== 1 || el.closest("[aria-hidden=true],svg,select,option,textarea")) return;
    if (el.getAttribute("aria-labelledby")) return;
    var al = el.getAttribute("aria-label"), ours = al != null && el.getAttribute("data-czal") === al;   // strona zmieniła opis → już nie nasz
    if (al && !ours) { if (EMO1.test(al)) { var c = bare(al); if (c) el.setAttribute("aria-label", c); } return; }   // opis strony — tylko bez znaków
    if (el.matches("label") || el.querySelector("input,select,textarea")) return;   // etykieta pola: nazwa idzie z pola
    var txt = visText(el);
    if (!EMO1.test(txt)) { if (ours) { el.removeAttribute("aria-label"); el.removeAttribute("data-czal"); } return; }
    var name = bare(txt) || bare(el.getAttribute("title"));
    if (name) setAl(el, name);
  }
  var pend = [], raf = 0;
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 3) root = root.parentNode;
    if (!root || root.nodeType !== 1) return;
    var up = root.closest && root.closest(CLICK); if (up) fixEl(up);
    if (root.querySelectorAll) [].forEach.call(root.querySelectorAll(CLICK), fixEl);
  }
  function queue(nodes) {
    pend.push.apply(pend, nodes);
    if (raf) return;
    raf = setTimeout(function () { raf = 0; var l = pend; pend = []; l.forEach(scan); }, 120);
  }
  window.CzA11y = {
    on: a11yOn,
    beta: a11yBeta,
    say: function (t) { if (a11yOn()) say(String(t || "")); },
    // tekst tylko dla czytnika (wizualnie ukryty)
    sr: function (t) { return '<span class="cz-sr">' + String(t || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }) + "</span>"; }
  };

  // ----- TODO 243 etap 2 (3): podpowiedzi stacji jako combobox (tablica, planer, Rozkłady) — najpierw profil autora -----
  // pole: role=combobox, aria-expanded, aria-controls, aria-activedescendant; lista: role=listbox, pozycje role=option;
  // ↓/↑ przesuwa zaznaczenie (tam, gdzie strona sama tego nie robi), Enter wybiera zaznaczoną; czytnik słyszy „8 podpowiedzi”.
  var COMBO_LIST = ".station-dropdown,.dd[id]", COMBO_ITEM = ".station-dd-item,[role=option]", comboN = 0;
  function comboTr(k, n, fb) { try { if (window.I18n && I18n.tp) { var v = I18n.tp(k, n); if (v && v !== k) return v; } } catch (e) {} return fb; }
  function comboWire(list) {
    if (list._czCombo) return;
    var inp = list.parentElement && list.parentElement.querySelector("input[type=text],input:not([type]),input[type=search]");
    if (!inp) return;
    list._czCombo = 1;
    var ownKeys = /^\/planer/.test(location.pathname);   // planer ma już ↓/↑/Enter (klasa .active) — tylko opisujemy
    if (!list.id) list.id = "czList" + (++comboN);
    var lastCount = -1;
    function items() { return [].slice.call(list.querySelectorAll(COMBO_ITEM)); }
    function open() { return !list.hidden && list.getClientRects().length > 0 && (list.classList.contains("open") || list.classList.contains("dd")) && items().length > 0; }
    function sync() {
      inp.setAttribute("role", "combobox"); inp.setAttribute("aria-autocomplete", "list"); inp.setAttribute("aria-controls", list.id);
      list.setAttribute("role", "listbox");
      var it = items(), act = null;
      it.forEach(function (b, i) {
        if (b.getAttribute("role") !== "option") b.setAttribute("role", "option");
        if (!b.id) b.id = list.id + "-o" + i;
        var on = b.classList.contains("active"); b.setAttribute("aria-selected", on ? "true" : "false"); if (on) act = b;
        if (b.tabIndex !== -1) b.tabIndex = -1;
      });
      [].forEach.call(list.children, function (c) { if (!c.matches(COMBO_ITEM) && !c.querySelector(COMBO_ITEM)) c.setAttribute("role", "presentation"); });
      var o = open();
      inp.setAttribute("aria-expanded", o ? "true" : "false");
      if (act && o) inp.setAttribute("aria-activedescendant", act.id); else inp.removeAttribute("aria-activedescendant");
      var n = o ? it.length : 0;
      if (n !== lastCount) { lastCount = n; if (n && document.activeElement === inp) say(comboTr("a11y.suggestions", n, n + " podpowiedzi")); }
    }
    var t = 0;
    new MutationObserver(function () { clearTimeout(t); t = setTimeout(sync, 80); }).observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
    inp.addEventListener("blur", function () { lastCount = -1; });
    if (!ownKeys) inp.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter" && e.key !== "Escape") return;
      if (!open()) return;
      var it = items(), cur = it.findIndex(function (b) { return b.classList.contains("active"); });
      if (e.key === "Enter") { if (cur < 0) return; e.preventDefault(); e.stopImmediatePropagation(); it[cur].click(); return; }
      if (e.key === "Escape") { it.forEach(function (b) { b.classList.remove("active"); }); list.hidden = list.classList.contains("dd") ? true : list.hidden; list.classList.remove("open"); sync(); return; }
      e.preventDefault(); e.stopImmediatePropagation();
      var nx = e.key === "ArrowDown" ? Math.min(cur + 1, it.length - 1) : Math.max(cur - 1, 0);
      it.forEach(function (b, i) { b.classList.toggle("active", i === nx); });
      it[nx].scrollIntoView({ block: "nearest" }); sync();
    }, true);
    sync();
  }
  function comboScan() { if (a11yBeta()) [].forEach.call(document.querySelectorAll(COMBO_LIST), comboWire); }

  ready(function () {
    if (a11yBeta()) {
      var cs = document.createElement("style");
      cs.textContent = ".station-dd-item.active,.dd [role=option].active{outline:2px solid #ffd400;outline-offset:-2px}";
      document.head.appendChild(cs);
      comboScan();
      var ct = 0;
      new MutationObserver(function () { clearTimeout(ct); ct = setTimeout(comboScan, 300); }).observe(document.body, { childList: true, subtree: true });
    }
    if (a11yOn()) {
      scan(document.body);
      new MutationObserver(function (ms) {
        var l = [];
        ms.forEach(function (m) {
          if (m.type === "characterData") l.push(m.target);
          else if (m.type === "attributes") l.push(m.target);
          else [].forEach.call(m.addedNodes, function (x) { if (!(x.classList && x.classList.contains("cz-emo"))) l.push(x); });
        });
        if (l.length) queue(l);
      }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-label"] });
    }
    live = document.createElement("div"); live.className = "cz-sr"; live.setAttribute("role", "status"); live.setAttribute("aria-live", "polite"); document.body.appendChild(live);
    var main = document.querySelector("main,[role=main]") || document.querySelector(".container,.wrap,.app");
    if (main && main.tagName !== "MAIN") main.setAttribute("role", "main");
    ["status", "resultsStatus", "toast"].forEach(function (id) { watch(document.getElementById(id)); });
    new MutationObserver(function () { restore(); var t = document.getElementById("toast"); if (t && !t._czLive) watch(t); }).observe(document.body, { childList: true, subtree: true });
  });
})();
