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
  // ----- TODO 243 etap 1 (15.12, uwagi PZN po teście NVDA) — najpierw profil autora -----
  //  1  znaczki (emoji, strzałki, gwiazdki) w przyciskach, linkach i nagłówkach nie są czytane — w osobnym <span aria-hidden>;
  //     przycisk z samym znakiem dostaje nazwę z title; aria-label bez emoji
  function a11yOn() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  var EMO = /(?:\p{Extended_Pictographic}|[←-⇿■-◿☀-➿⬀-⯿×⋮])(?:️|‍(?:\p{Extended_Pictographic}|[☀-➿]))*|\p{Regional_Indicator}{2}/gu;
  var EMO1 = new RegExp(EMO.source, "u");
  var CLICK = "button,a[href],summary,[role=button],[role=link],[role=tab],label,h1,h2,h3,h4,th";
  function bare(s) { return String(s || "").replace(EMO, "").replace(/[️‍]/g, "").replace(/\s+/g, " ").trim(); }
  function fixEl(el) {
    if (!el || el.nodeType !== 1 || el.closest("[aria-hidden=true],svg,select,option,textarea")) return;
    var al = el.getAttribute("aria-label");
    if (al && EMO1.test(al)) { var c = bare(al); if (c) el.setAttribute("aria-label", c); }
    var txt = el.textContent || "";
    if (!EMO1.test(txt)) return;
    if (!bare(txt) && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby")) {
      var ti = bare(el.getAttribute("title"));
      if (!ti) return;              // sam znak bez opisu — zostawiamy (lepiej „gwiazdka” niż nic)
      el.setAttribute("aria-label", ti);
    }
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = w.nextNode())) {
      var p = n.parentNode;
      if (p && p.classList && p.classList.contains("cz-emo")) continue;
      if (p && p.closest && p.closest("[aria-hidden=true],svg,.cz-sr")) continue;
      if (EMO1.test(n.nodeValue)) nodes.push(n);
    }
    nodes.forEach(function (tn) {
      var s = tn.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
      EMO.lastIndex = 0;
      while ((m = EMO.exec(s))) {
        if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
        var sp = document.createElement("span"); sp.className = "cz-emo"; sp.setAttribute("aria-hidden", "true"); sp.textContent = m[0];
        frag.appendChild(sp); last = m.index + m[0].length;
      }
      if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last)));
      tn.parentNode.replaceChild(frag, tn);
    });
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
    say: function (t) { if (a11yOn()) say(String(t || "")); },
    // tekst tylko dla czytnika (wizualnie ukryty)
    sr: function (t) { return '<span class="cz-sr">' + String(t || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }) + "</span>"; }
  };

  ready(function () {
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
