// Wspólne menu "burger" — dotąd istniało tylko na index.html (ręcznie
// wpisany HTML+CSS+JS w tamtym pliku). Wydzielone tutaj, żeby KAŻDA strona,
// która dołączy ten jeden <script>, dostała identyczny burger automatycznie,
// bez kopiowania znaczników do każdego pliku z osobna — ten sam wzorzec co
// profile-sync.js/tutorial.js (jeden plik, dołączany wszędzie).
//
// Pozycje "🩺 API"/"📊 Limit" (sprawdzenie stanu API PLK) mają sens TYLKO
// na stronach z panelem #healthBox (dziś: wyłącznie index.html) — na
// pozostałych stronach po prostu ich nie pokazujemy, zamiast renderować
// przycisk, który i tak nic by nie zrobił (checkPlkHealth/checkApiLimit
// tam nie istnieją).
(function () {
  "use strict";

  if (document.getElementById("burgerMenu")) return; // już wstrzyknięte (np. podwójne dołączenie skryptu)

  // TODO 204: wygląd ekranów (na razie profil autora — sam sprawdza bramkę); Tablica ładuje go sama z index.html
  if (!window.BoardView && location.pathname !== "/" && location.pathname !== "/index.html" && !document.querySelector('script[src^="/board-view.js"]')) { var bv = document.createElement("script"); bv.src = "/board-view.js?v=4"; bv.defer = true; document.head.appendChild(bv); }
  // TODO 107: anonimowe liczniki użycia — usage.js ładowany razem z menu (menu jest na każdej stronie)
  if (!window.Usage && !document.querySelector('script[src^="/usage.js"]')) { var us = document.createElement("script"); us.src = "/usage.js"; us.defer = true; document.head.appendChild(us); }

  var CSS =
    ".news-new::after{content:\"\";display:inline-block;width:8px;height:8px;border-radius:50%;background:#ffcc00;margin-left:7px;vertical-align:middle}button.news-new{position:relative}button.news-new::after{position:absolute;top:5px;right:6px;margin:0}.cz-nav button.news-new::after{right:calc(50% - 18px)}" +
    ".burger-wrap{position:fixed!important;left:8px!important;right:8px!important;bottom:62px!important;top:auto!important;z-index:9999!important;pointer-events:none!important}" +
    ".burger-btn{display:none!important}" +
    ".burger-menu{display:none;pointer-events:auto!important;margin:0 auto!important;max-width:420px!important;min-width:0!important;width:min(420px,calc(100vw - 16px))!important;background:#1c2833!important;border:1px solid #34495e!important;border-radius:14px!important;box-shadow:0 12px 32px rgba(0,0,0,.5)!important;overflow:hidden!important;text-align:left!important;font-family:Arial,sans-serif!important}" +
    ".burger-menu.open{display:block!important}" +
    ".burger-menu a{display:block;width:100%;box-sizing:border-box;padding:14px 16px;color:#fff;text-decoration:none;border:0;border-top:1px solid #2e4155;font-size:15px;background:transparent;text-align:left;cursor:pointer;font-family:inherit}" +
    ".burger-menu a:first-child{border-top:0}" +
    ".burger-menu a:hover{background:#253445}" +
    ".burger-sec{padding:9px 16px 5px;background:#16212c;color:#9fb6cc;font:800 12px/1.2 system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;border-top:1px solid #34495e}.burger-sec:first-child{border-top:0}.burger-menu.sec.open{max-height:calc(100vh - 92px)!important;max-height:calc(100dvh - 92px)!important;overflow-y:auto!important;overscroll-behavior:contain}.burger-menu.sec a{padding:11px 16px}.burger-menu.sec .burger-sec{padding:7px 16px 4px}" +
    "@media(max-width:700px){.burger-wrap{left:5px!important;right:5px!important;bottom:53px!important}.burger-menu{width:calc(100vw - 10px)!important;max-width:none!important}}";

  // N1 (audyt UX 2.12, profil autora): jeden dolny pasek na każdej stronie — Tablica · Moje · Planer · Dziennik · Menu.
  // Profil i KŚ (były na pasku Tablicy) przechodzą do menu ☰.
  function navOn() { return true; }   // dla wszystkich od 2.12 ok. 21:40 (decyzja autora po testach)
  var NAV = [
    { href: "/", ic: "🚉", key: "common.bottomNav.board", fallback: "Tablica", m: function (p) { return p === "/" || p === "/index.html" || p.indexOf("/train") === 0; } },
    { href: "/moje-pociagi/", ic: "🚆", key: "common.bottomNav.myTrains", fallback: "Moje", m: function (p) { return p.indexOf("/moje-pociagi") === 0; } },
    { href: "/planer/", ic: "🧭", key: "common.bottomNav.planner", fallback: "Planer", m: function (p) { return p.indexOf("/planer") === 0; } },
    { href: "/dziennik/", ic: "📓", key: "common.bottomNav.journalShort", fallback: "Dziennik", m: function (p) { return p.indexOf("/dziennik") === 0; } }
  ];
  // TODO 149 (decyzja autora 3.12): w pasku „Pilnowane” zamiast „Dziennik”, Dziennik przechodzi do menu ☰. Dla wszystkich od 7.12 17:00.
  function t149On() { if (Date.now() >= Date.parse('2026-12-07T17:00:00+01:00')) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  // TODO 234 (14.12, autor i testerzy): „Moje” = trzy zakładki — Pociągi · Połączenia · Komunikacja miejska
  function mojeOn() { return true; }   // 15.12: dla wszystkich
  var MOJE_CSS = ".moje-tabs{display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:4px;background:#1c2833;border:1px solid #34495e;border-radius:14px;padding:4px;margin:8px 0 12px}" +
    ".moje-tabs a{display:flex;align-items:center;justify-content:center;text-align:center;min-height:44px;border-radius:10px;color:#d8e2ee;font:700 13.5px Arial,sans-serif;text-decoration:none;line-height:1.15;padding:4px 6px}" +
    ".moje-tabs a[aria-current]{background:#ffcc00;color:#101820;font-weight:800}";
  function mt(k, fb) { try { var v = window.I18n && I18n.t ? I18n.t("common.moje." + k) : null; if (v && v !== "common.moje." + k) return v; } catch (e) {} return fb; }
  window.MojeTabs = {
    on: mojeOn,
    mount: function (before, cur) {
      if (!mojeOn() || !before || !before.parentNode) return null;
      var n = document.getElementById("mojeTabs");
      if (!n) {
        if (!document.getElementById("mojeTabsCss")) { var s = document.createElement("style"); s.id = "mojeTabsCss"; s.textContent = MOJE_CSS; document.head.appendChild(s); }
        n = document.createElement("nav"); n.id = "mojeTabs"; n.className = "moje-tabs"; n.setAttribute("aria-label", mt("label", "Moje"));
      }
      var tabs = [["trains", "/moje-pociagi/", "Pociągi"], ["conns", "/planer/#polaczenia", "Połączenia"], ["city", "/rozklady/?moje=1", "Komunikacja miejska"]];
      if (n329()) tabs = [["trips", "/planer/#polaczenia", "Podróże", "🛡️ ", "conns"], ["trains", "/moje-pociagi/", "Pociągi", "🚆 "], ["stops", "/rozklady/?moje=1", "Przystanki", "🚏 ", "city"]];
      n.innerHTML = tabs.map(function (x) {
        return '<a href="' + x[1] + '"' + ((x[4] || x[0]) === cur ? ' aria-current="page"' : "") + ">" + (x[3] || "") + mt(x[0], x[2]) + "</a>";
      }).join("");
      before.parentNode.insertBefore(n, before);
      if (n329()) {
        n.style.gridTemplateColumns = "1fr 1fr 1fr";
        var sub = document.getElementById("mojeSub");
        if (!sub) { sub = document.createElement("div"); sub.id = "mojeSub"; sub.style.cssText = "text-align:center;color:#9fb3c8;font:13px/1.4 Arial,sans-serif;margin:4px 0 0"; }
        sub.textContent = mt("sub329", "pilnowane i zapisane podróże, Twoje pociągi i przystanki");
        n.parentNode.insertBefore(sub, n);
      }
      hdr250();
      // TODO 406 (profil autora): „Twoje połączenie” tylko w Podróżach
      var aut = false; try { aut = localStorage.getItem("showVersionBadge") === "1"; } catch (e) {}
      tpNoCard = aut && cur !== "conns";
      tp202(n);
      return n;
    },
    title: function () { return (n329() ? "🛡️ " : "") + mt("title", "Moje"); }
  };
  // 20.12 TODO 202 (203 krok 2; 22.12 dla wszystkich): „⭐ Twoje połączenie” pod zakładkami Moje (twoje-polaczenie.js)
  var tpLoad = null, tpNoCard = false;
  function tp202(nav) {
    if (window.TwojePolaczenie) { TwojePolaczenie.mount(nav, tpNoCard); return; }
    if (!tpLoad) tpLoad = new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "/twoje-polaczenie.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
    tpLoad.then(function () { var cur = document.getElementById("mojeTabs"); if (cur && window.TwojePolaczenie) TwojePolaczenie.mount(cur, tpNoCard); }, function () { tpLoad = null; });
  }
  // 16.12 TODO 250 (najpierw profil autora): na zakładkach Moje przyciski 🌐 i 🎓 mniejsze, w jednej linii z tytułem, maksymalnie z prawej
  function hdr250() {
    // 16.12 TODO 266: wydane wszystkim
    if (!document.getElementById("hdr250css")) { var st = document.createElement("style"); st.id = "hdr250css"; st.textContent = "html.hdr250 .lang-switch-btn,html.hdr250 .tutorial-demo-btn{width:32px!important;height:32px!important;min-width:32px!important;min-height:32px!important;font-size:15px!important;padding:0!important}"; document.head.appendChild(st); }
    document.documentElement.classList.add("hdr250");
    var place = function () {
      var h = document.getElementById("mojeH1") || [].filter.call(document.querySelectorAll("h1"), function (x) { return x.getClientRects().length; })[0];
      if (!h) return;
      var r = h.getBoundingClientRect(), mid = r.top + window.scrollY + r.height / 2;
      var bs = [document.querySelector(".tutorial-demo-btn"), document.querySelector(".lang-switch-btn")].filter(function (x) { return x && x.getClientRects().length; });
      bs.forEach(function (b, i) { b.style.setProperty("top", Math.round(mid - 16) + "px", "important"); b.style.setProperty("right", (8 + i * 38) + "px", "important"); b.style.setProperty("left", "auto", "important"); });
    };
    [0, 300, 1000, 2500].forEach(function (t) { setTimeout(place, t); });
    window.addEventListener("resize", place);
  }
  function moje203() { return true; } // 16.12 TODO 266: wydane wszystkim
  // TODO 329 wariant A (27.12, profil autora): Tablica · Planer · 🛡️ Moje (z licznikiem) · Menu
  function n329() { return true; }   // 29.12 v10.264: wydane dla wszystkich
  window.N329 = n329;
  if (n329()) document.documentElement.classList.add("n329");
  // TODO 114 (27.12, profil autora): wspólne style ekranów + „Większy tekst” (D13, przełącznik w Profilu)
  function n114() { return true; }   // 29.12 v10.264: wydane dla wszystkich
  window.N114 = n114;
  if (n114()) {
    document.documentElement.classList.add("n114");
    try { if (localStorage.getItem("bigText") === "1") document.documentElement.classList.add("bigtext"); } catch (e) {}
    var s114 = document.createElement("style"); s114.id = "n114css";
    s114.textContent = "html.n114 a.back,html.n114 .top-links{display:none!important}" +
      "@media(max-width:700px){html.n114 .site-foot{display:none!important}}" +
      "html.n114 .h114{text-align:center;margin:30px 0 14px}html.n114 .h114 h1,html.n114 h1.h114t{font-size:20px!important;line-height:1.3;margin:30px 0 4px!important;padding:0!important;text-align:center}html.n114 .h114 h1{margin:0 0 4px!important}" +
      "html.n114 .h114s{color:#9fb3c8;font-size:13.5px;line-height:1.4;text-align:center;margin:0 0 14px}" +
      "html.n114 .btn,html.n114 .btn-sm{border-radius:10px}" +
      "html.n114 .btn.secondary,html.n114 .btn-sm.secondary{background:transparent!important;border:1px solid #4a6078!important;color:#fff}" +
      "html.bigtext body>*:not(.cz-nav):not(.burger-wrap):not(script):not(style){zoom:1.15}";
    document.head.appendChild(s114);
  }
  function guardN() {
    try {
      if (window.GuardStore && window.GuardCore) return GuardStore.all().length;
      var today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
      return (JSON.parse(localStorage.getItem("guardedConnectionsV1")) || []).filter(function (c) { return c && c.date >= today; }).length;
    } catch (e) { return 0; }
  }
  function navItems() {
    if (!t149On()) return NAV;
    var guardHash = function () { var h = location.hash || ""; return h === "#pilnowane" || (mojeOn() && h === "#polaczenia"); };
    var cityMine = function (p) { return p.indexOf("/rozklady") === 0 && /[?&](moje|jade)=1/.test(location.search); };
    if (n329()) return [NAV[0],
      { href: "/planer/", ic: "🧭", key: "common.bottomNav.planner", fallback: "Planer", m: function (p) { return (p.indexOf("/planer") === 0 && !guardHash()) || (p.indexOf("/rozklady") === 0 && !cityMine(p)) || p.indexOf("/przejazdzka") === 0; } },
      { href: "/planer/#polaczenia", ik: "-", ic: "🛡️", key: "common.bottomNav.myTrains", fallback: "Moje", badge: guardN(), m: function (p) { return p.indexOf("/moje-pociagi") === 0 || cityMine(p) || (p.indexOf("/planer") === 0 && guardHash()); } }];
    if (mojeOn()) return [NAV[0],
      // 16.12 (najpierw profil autora): „Moje” otwiera domyślnie zakładkę Połączenia
      { href: moje203() ? "/planer/#polaczenia" : "/moje-pociagi/", ik: "/moje-pociagi/", ic: "🚆", key: "common.bottomNav.myTrains", fallback: "Moje", m: function (p) { return p.indexOf("/moje-pociagi") === 0 || (p.indexOf("/rozklady") === 0 && /[?&](moje|jade)=1/.test(location.search)) || (moje203() && p.indexOf("/planer") === 0 && guardHash()); } },
      { href: "/planer/", ic: "🧭", key: "common.bottomNav.planner", fallback: "Planer", m: function (p) { return (p.indexOf("/planer") === 0 && !guardHash()) || (p.indexOf("/rozklady") === 0 && !/[?&](moje|jade)=1/.test(location.search)); } },
      { href: "/planer/#polaczenia", ic: "🛡️", key: "planer.tabGuard", fallback: "Pilnowane", m: function (p) { return !moje203() && p.indexOf("/planer") === 0 && guardHash(); } }];
    return [NAV[0], NAV[1],
      { href: "/planer/", ic: "🧭", key: "common.bottomNav.planner", fallback: "Planer", m: function (p) { return (p.indexOf("/planer") === 0 && !guardHash()) || (p.indexOf("/rozklady") === 0 && !/[?&](moje|jade)=1/.test(location.search)); } },
      { href: "/planer/#pilnowane", ic: "🛡️", key: "planer.tabGuard", fallback: "Pilnowane", m: function (p) { return p.indexOf("/planer") === 0 && guardHash(); } }];
  }
  var NAV_CSS =
    "html.cz-nav-on .lang-switch-btn,html.cz-nav-on .tutorial-demo-btn{position:absolute!important}html.cz-nav-on .lang-switch-menu{position:absolute!important}html.cz-nav-on .bottom-nav{display:none!important}html.cz-nav-on .burger-wrap{bottom:74px!important}html.cz-nav-on .burger-menu{max-height:calc(100vh - 100px);overflow:auto}html.cz-nav-on body{padding-bottom:84px!important}" +
    ".cz-nav{position:fixed;left:50%;transform:translateX(-50%);bottom:8px;z-index:9998;display:flex;gap:5px;background:rgba(22,36,51,.97);border:1px solid #34495e;border-radius:14px;padding:6px;box-shadow:0 10px 30px rgba(0,0,0,.45);width:min(440px,calc(100vw - 16px));box-sizing:border-box;font-family:system-ui,Arial,sans-serif}" +
    ".cz-nav a,.cz-nav button{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;height:46px;border:0;border-radius:10px;background:transparent;color:#dbeafe;text-decoration:none;font:800 11px/1.1 system-ui,Arial,sans-serif;cursor:pointer;padding:0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".cz-nav .i{font-size:18px;line-height:1}.cz-nav .t{max-width:100%;overflow:hidden;text-overflow:ellipsis}" +
    ".cz-nav a{position:relative}.cz-nav .nb{position:absolute;top:22px;left:calc(50% + 17px);min-width:15px;box-sizing:border-box;border-radius:8px;background:#e53935;color:#fff;font:800 10px/15px system-ui,Arial,sans-serif;text-align:center;padding:0 4px}" +
    ".cz-nav a:active,.cz-nav button:active{background:#223244}.cz-nav a[aria-current=page]{background:#ffd400;color:#111827}";
  // TODO 188 (9.12, profil autora): ikony liniowe zamiast emoji (kolory menu oryginalne)
  var v188 = true;   /* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ 
  var LINE = { "/": '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M7 9h6M7 13h4M17 9h.01M17 13h.01M9 21h6"/>',
    "/moje-pociagi/": '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4"/>',
    "/planer/": '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>',
    "/planer/#pilnowane": '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>' };
  function icon(k, emoji) { return v188 && LINE[k] ? '<svg viewBox="0 0 24 24" width="21" height="21" style="display:block" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + LINE[k] + "</svg>" : emoji; }
  function navHtml() {
    var p = location.pathname;
    return navItems().map(function (n) { var cur = n.m(p); return '<a href="' + n.href + '"' + (cur ? ' aria-current="page"' : "") + '><span class="i" aria-hidden="true">' + icon(n.ik || n.href, n.ic) + '</span><span class="t" data-i18n="' + n.key + '">' + n.fallback + "</span>" + (n.badge ? '<b class="nb">' + n.badge + "</b>" : "") + "</a>"; }).join("") +
      '<button type="button"' + (newsUnseen() ? ' class="news-new"' : "") + ' onclick="toggleBurgerMenu()"><span class="i" aria-hidden="true">' + icon("menu", "☰") + '</span><span class="t" data-i18n="common.bottomNav.menuShort">Menu</span></button>';
  }

  var LINKS = [
    { href: "/profil/", key: "common.bottomNav.profile", fallback: "👤 Profil", navOnly: true },
    { action: "view", key: "common.burger.boardView", fallback: "🎨 Wygląd aplikacji" },   // TODO 204
    { href: "/dziennik/", key: "common.bottomNav.journal", fallback: "📓 Dziennik", only149: true },
    { href: "/komunikaty/", key: "common.burger.carrierNotices", fallback: "🚧 Utrudnienia u przewoźników" },   // TODO 336
    { href: "/opoznienia/tgzm.html", key: "common.burger.tgzm", fallback: "🚋 TGZM" },
    { href: "https://l.plk-sa.pl/#qr-generator", external: true, key: "common.burger.qr", fallback: "▣ Generator QR PLK" },
    { href: "/bilety/", key: "common.burger.tickets", fallback: "🎫 Dobierz bilet" },
    { href: "/rozklady/", key: "common.burger.lines", fallback: "🕒 Odjazdy i rozkłady" },   // TODO 225 — na razie profil autora
    { href: "/mapa/", key: "common.burger.map", fallback: "🗺️ Mapa przystanków" },   // TODO 196 etap 1 — profil autora
    { action: "health", key: "common.burger.apiHealth", fallback: "🩺 API", requiresHealthBox: true },
    { action: "limit", key: "common.burger.apiLimit", fallback: "📊 Limit", requiresHealthBox: true },
    { href: "/planer/#pilnowane", key: "common.burger.guard", fallback: "🛡️ Pilnowane połączenia", not149: true },
    { href: "/nowosci/", key: "common.burger.news", fallback: "✨ Nowości", news: true },   // 14.12: strona Nowości — na razie autor i testerzy (wspólne wydanie)
    { href: "/jak-dziala/", key: "common.burger.howItWorks", fallback: "📖 Jak działa aplikacja" },
    { action: "install", key: "common.burger.install", fallback: "📲 Jak zainstalować" },
    { href: "/kontakt/", key: "common.burger.contact", fallback: "💬 Uwagi i kontakt" },
    { href: "/zaproponuj/", key: "common.burger.suggest", fallback: "💡 Zaproponuj funkcję" },   // TODO 389 — dla wszystkich od v10.304
    { href: "/kontakt/#rodo", key: "common.burger.rodo", fallback: "🔒 RODO i prywatność" },
    { action: "usage", key: "common.burger.usageOn", keyOff: "common.burger.usageOff", fallback: "📊 Anonimowe statystyki: włączone", fallbackOff: "📊 Anonimowe statystyki: wyłączone" },
    { href: "/notatka/", key: "common.burger.authorNote", fallback: "📝 Notatka dla Claude", requiresBeta: true },
    { href: "/lista/", key: "common.burger.todoList", fallback: "📋 Moja lista TO DO", requiresBeta: true },
    { href: "/uzycie/", key: "common.burger.usageReport", fallback: "📊 Raport użycia", requiresBeta: true }
  ];

  // TODO 120 (decyzja autora 7.12): menu w sekcjach. Profil autora od razu, dla wszystkich od 7.12 17:00.
  // Pozycja spoza listy (np. dodana później) trafia na koniec — nic nie znika. Sekcja bez widocznych pozycji nie ma nagłówka.
  function t120On() { if (Date.now() >= Date.parse('2026-12-07T17:00:00+01:00')) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  // ✨ Nowości: kropka na ☰, dopóki najnowszy wpis nie był oglądany (id najnowszego wpisu z /nowosci/ — zmieniać razem z listą tam)
  var NEWS_LATEST = "n13";
  function newsUnseen() {
    try {
      if (location.pathname.indexOf("/nowosci") === 0) return false;
      return localStorage.getItem("newsSeen") !== NEWS_LATEST;
    } catch (e) { return false; }
  }
  var SECTIONS = [
    { key: "common.burger.secMine", fallback: "Moje", k: ["bottomNav.profile", "bottomNav.journal", "burger.guard", "burger.boardView"] },
    { key: "common.burger.secTrip", fallback: "Podróż", k: ["burger.tickets", "burger.qr", "burger.lines", "burger.map", "bottomNav.ks", "burger.carrierNotices", "burger.tgzm"] },
    { key: "common.burger.secInfo", fallback: "Informacje", k: ["burger.news", "burger.howItWorks", "burger.install", "burger.suggest", "burger.contact", "burger.rodo", "burger.usageOn", "burger.apiHealth", "burger.apiLimit"] },
    { key: "common.burger.secAuthor", fallback: "Autor", k: ["burger.authorNote", "burger.todoList", "burger.usageReport"] }
  ];
  function menuHtml() {
    if (!t120On()) return LINKS.map(linkHtml).join("");
    var used = [];
    var out = SECTIONS.map(function (s) {
      var h = s.k.map(function (k) {
        var l = LINKS.filter(function (x) { return x.key === "common." + k; })[0]; if (!l) return "";
        used.push(l);
        return linkHtml(k === "bottomNav.ks" ? Object.assign({}, l, { key: "common.burger.ksDisruptions", fallback: "🚧 Utrudnienia KŚ" }) : l);
      }).join("");
      return h ? '<div class="burger-sec" data-i18n="' + s.key + '">' + s.fallback + "</div>" + h : "";
    }).join("");
    return out + LINKS.filter(function (l) { return used.indexOf(l) < 0; }).map(linkHtml).join("");
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  }

  function linkHtml(l) {
    // Funkcje w becie — tylko w profilu autora (?wersja=1).
    if (l.navOnly && !navOn()) return "";
    if (l.notAuthor) { try { if (localStorage.getItem("showVersionBadge") === "1") return ""; } catch (e) {} }
    if (l.only149 && !t149On()) return "";
    if (l.not149 && t149On()) return "";
    if (l.requiresTester) { try { if (!(localStorage.getItem("showVersionBadge")==="1"||localStorage.getItem("earlyTester")==="1")) return ""; } catch (e) { return ""; } }
    if (l.requiresBeta) { try { if (localStorage.getItem("showVersionBadge") !== "1") return ""; } catch (e) { return ""; } }
    if (l.key === "common.bottomNav.journal" && n329()) l = { href: l.href, key: "common.burger.journal329", fallback: "📓 Dzienniczek" };
    if (l.action === "usage") {   // TODO 107: wyłącznik anonimowych liczników (usage.js)
      var isOff = false; try { isOff = localStorage.getItem("usageOff") === "1"; } catch (e) {}
      return '<a href="#" id="usageToggle" data-i18n="' + (isOff ? l.keyOff : l.key) + '" onclick="event.preventDefault();toggleUsageStats()">' + (isOff ? l.fallbackOff : l.fallback) + "</a>";
    }
    if (l.action === "view") {   // TODO 204: board-view.js na Tablicy; z innych stron przez /?widok=1
      return '<a href="/?widok=1" data-i18n="' + l.key + '" onclick="closeBurgerMenu();if(window.BoardView){event.preventDefault();event.stopPropagation();BoardView.open()}">' + l.fallback + "</a>";
    }
    if (l.action === "install") {   // TODO 189: okno „Jak zainstalować” (pwa-install.js)
      return '<a href="#" data-i18n="' + l.key + '" onclick="event.preventDefault();closeBurgerMenu();if(window.PWA)PWA.help()">' + l.fallback + "</a>";
    }
    if (l.action) {
      if (l.requiresHealthBox && !document.getElementById("healthBox")) return "";
      var call = l.action === "health" ? "checkPlkHealth(true)" : "checkApiLimit(true)";
      return '<a href="#" data-i18n="' + l.key + '" onclick="event.preventDefault();closeBurgerMenu();if(typeof ' + call.split("(")[0] + '===\'function\')' + call + '">' + l.fallback + "</a>";
    }
    var attrs = (l.external ? ' target="_blank" rel="noopener"' : "") + (l.news && newsUnseen() ? ' class="news-new"' : "");
    return '<a href="' + escapeAttr(l.href) + '"' + attrs + ' data-i18n="' + l.key + '" onclick="closeBurgerMenu()">' + l.fallback + "</a>";
  }

  // ⏰ Przypomnienia dla autora (tylko profil autora: showVersionBadge) — pasek na górze strony od podanego dnia,
  // „✅ Zrobione” chowa na stałe, „⏰ <data> Przypomnij wtedy” do wybranego dnia (domyślnie jutro). Zapis tylko w tym telefonie (localStorage).
  var AUTHOR_REMINDERS = [
    { id: "domena", from: "2026-11-22", html: "🌐 <b>Domena (TODO 79):</b> wykup domenę .pl (pamiętaj: odnowienie co rok drożej niż pierwszy rok). Potem napisz Claude — podłączy ją do Cloudflare Pages i przeniesie użytkowników." },
    { id: "google-widocznosc", from: "2026-11-22", html: "🔎 <b>Google:</b> wpisz w Google <b>site:train-delay-monitor1.pages.dev</b> i sprawdź, które strony „Czy zdążę?” są już w wynikach (planer, Moje pociągi, kontakt…). Wynik napisz Claude." },
    { id: "rozklad-przygotowanie", from: "2026-12-07", html: "🗓️ <b>Nowy rozkład 13.12:</b> napisz Claude „sprawdź rozkład” — ponowna próba na danych PLK, odświeżenie listy stacji, zmiany na Twoich trasach (poranny S1 40658 → S1 JURA 40116 6:09, popołudniowy 40126 → S1 KŁODNICA 40128 18:16) i podmiana w Moich pociągach." },
    { id: "rozklad-pierwszy-dzien", from: "2026-12-14", html: "🗓️ <b>Pierwszy dzień roboczy nowego rozkładu:</b> sprawdź Moje pociągi, pilnowane i czy przyszły powiadomienia (także „pociąg nie jeździ w nowym rozkładzie”). Uwagi napisz Claude." },
    { id: "stary-adres", from: "2026-12-15", html: "🌐 <b>Stary adres:</b> czas na przekierowanie train-delay-monitor1.pages.dev → czyzdaze.pl i „zmianę adresu” w Google Search Console (A54 też przenieś). Napisz Claude." },
    { id: "pomiar-bytom", from: "2026-11-21", html: "⏱️ <b>Pomiar w Bytomiu:</b> zmierz stoperem dojście z peronu (zapisz numer peronu) na <b>Bytom Zamłynie</b> i na <b>Bytom Dworzec</b> (zapisz numer stanowiska). Mapa nie zna przejścia pod torami, więc aplikacja liczy teraz tylko 2–4 min. Stoper: Planer → 🚆🚌 Pociąg + GZM → Pomiar dojścia." },
    { id: "pomiar-wieczorka-szkola", from: "2026-11-18", html: "⏱️ <b>Pomiar (TODO 71):</b> na przystanku <b>Osiedle Wieczorka Szkoła</b> zmierz stoperem przejście <b>stanowisko 01 → 02</b> (przez światła przy skrzyżowaniu z Ziętka / Armii Krajowej). Stoper: Planer → 🚆🚌 Pociąg + GZM → Pomiar dojścia → ✏️ inne." }
  ];
  function authorReminders() {
    return; // 28.11 (notatka autora): przypomnienia tylko w rozmowie z Claude przy komputerze — w aplikacji wyłączone (lista w pamięci Claude)
    try { if (localStorage.getItem("showVersionBadge") !== "1") return; } catch (e) { return; }
    var today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
    var st = {}; try { st = JSON.parse(localStorage.getItem("authorRemindersV1") || "{}") || {}; } catch (e) {}
    // 18.11 (notatka autora): odkliknięte na jednym urządzeniu nie znikało na drugim — stan także w profilu,
    // klucz authorRem_<id> (jeden zapis na kliknięcie; odczyt profilu tylko gdy jest coś do pokazania)
    function hidden(v) { return v === "done" || (!!v && v > today); }
    function prof() { return window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken() ? ProfileSync : null; }
    var bars = {};
    AUTHOR_REMINDERS.forEach(function (r) {
      var v = st[r.id];
      if (today < r.from || hidden(v)) return;
      var td = new Date(today + "T12:00:00Z"); td.setUTCDate(td.getUTCDate() + 1); var tomorrow = td.toISOString().slice(0, 10);
      var bar = document.createElement("div");
      bar.setAttribute("role", "status");
      bar.style.cssText = "position:sticky;top:0;z-index:9999;background:#3a2f00;color:#fff;border-bottom:2px solid #ffd400;padding:10px 12px;font:14px/1.45 system-ui,sans-serif";
      bar.innerHTML = '<div style="max-width:900px;margin:0 auto">' + r.html +
        '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" data-ar="done" style="padding:6px 12px;border-radius:8px;border:0;background:#2e7d4f;color:#fff;font-weight:700">✅ Zrobione</button>' +
        '<span style="display:inline-flex;align-items:center;gap:6px">⏰ <input type="date" data-ar-date min="' + tomorrow + '" value="' + tomorrow + '" style="padding:5px 6px;border-radius:8px;border:1px solid #6b5a10;background:#1f1a00;color:#fff;color-scheme:dark">' +
        '<button type="button" data-ar="later" style="padding:6px 12px;border-radius:8px;border:0;background:#4a5563;color:#fff;font-weight:700">Przypomnij wtedy</button></span></div></div>';
      bar.addEventListener("click", function (e) {
        var b = e.target.closest("[data-ar]"); if (!b) return;
        if (b.dataset.ar === "done") st[r.id] = "done";
        else { var di = bar.querySelector("[data-ar-date]"), v = di && di.value; st[r.id] = v && v > today ? v : tomorrow; }   // 20.11: dzień z kalendarza zamiast stałego „jutro”
        try { localStorage.setItem("authorRemindersV1", JSON.stringify(st)); } catch (e2) {}
        var P = prof(); if (P && P.push) { var patch = {}; patch["authorRem_" + r.id] = st[r.id]; try { P.push(patch); } catch (e3) {} }
        bar.remove();
      });
      document.body.insertBefore(bar, document.body.firstChild);
      bars[r.id] = bar;
    });
    var P = prof(); if (!P || !P.pull || !Object.keys(bars).length) return;
    P.pull().then(function (d) {
      if (!d) return; var ch = false;
      Object.keys(bars).forEach(function (id) { var v = d["authorRem_" + id]; if (hidden(v)) { st[id] = v; ch = true; bars[id].remove(); } });
      if (ch) try { localStorage.setItem("authorRemindersV1", JSON.stringify(st)); } catch (e) {}
    }).catch(function () {});
  }
  function ensureDom() {
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);
    try { authorReminders(); } catch (e) {}

    var wrap = document.createElement("div");
    wrap.className = "burger-wrap";
    wrap.innerHTML =
      '<button class="burger-btn' + (newsUnseen() ? " news-new" : "") + '" onclick="toggleBurgerMenu()">☰</button>' +
      '<div id="burgerMenu" class="burger-menu' + (t120On() ? " sec" : "") + '">' +
      menuHtml() +
      "</div>";
    document.body.appendChild(wrap);
    if (navOn() && !document.querySelector(".cz-nav")) {
      var st2 = document.createElement("style"); st2.textContent = NAV_CSS; document.head.appendChild(st2);
      var nav = document.createElement("nav"); nav.className = "cz-nav"; nav.setAttribute("aria-label", "Menu"); nav.innerHTML = navHtml();
      document.body.appendChild(nav); document.documentElement.classList.add("cz-nav-on");
      if (window.I18n && I18n.ready && I18n.applyDom) I18n.ready.then(function () { try { I18n.applyDom(nav); I18n.applyDom(wrap); } catch (e) {} });
      // TODO 149: w planerze przełączanie zakładek zmienia #pilnowane — podświetlenie w pasku idzie za nim
      if (t149On()) { var navRe = function () { nav.innerHTML = navHtml(); try { if (window.I18n && I18n.applyDom) I18n.applyDom(nav); } catch (e) {} }; window.addEventListener("hashchange", navRe); window.addEventListener("cz-nav-refresh", navRe); if (n329()) window.addEventListener("storage", navRe); }
    }
  }

  window.toggleBurgerMenu = function () {
    var m = document.getElementById("burgerMenu");
    if (m) { m.classList.toggle("open"); if (m.classList.contains("open")) m.scrollTop = 0; if (m.classList.contains("open") && window.Usage) Usage.hit("view.menu"); }
  };
  window.toggleUsageStats = function () {
    if (!window.Usage) return;
    var nowOff = !Usage.isOff();
    Usage.setOff(nowOff);
    var a = document.getElementById("usageToggle");
    if (a) {
      var k = nowOff ? "common.burger.usageOff" : "common.burger.usageOn", fb = nowOff ? "📊 Anonimowe statystyki: wyłączone" : "📊 Anonimowe statystyki: włączone";
      a.setAttribute("data-i18n", k);
      a.textContent = window.I18n && I18n.t(k) !== k ? I18n.t(k) : fb;
    }
  };
  window.closeBurgerMenu = function () {
    var m = document.getElementById("burgerMenu");
    if (m) m.classList.remove("open");
  };
  window.addEventListener("click", function (e) {
    var m = document.getElementById("burgerMenu");
    var nav = document.querySelector(".bottom-nav"), nav2 = document.querySelector(".cz-nav");
    if (m && !m.contains(e.target) && !(nav && nav.contains(e.target)) && !(nav2 && nav2.contains(e.target)) && !e.target.closest(".burger-btn")) {
      m.classList.remove("open");
    }
  });

  // UWAGA: samo "document.body istnieje" NIE znaczy, że cała strona jest
  // już sparsowana — ten skrypt jest dołączony blisko początku <body>,
  // więc w momencie jego wykonania elementy zdefiniowane NIŻEJ w HTML
  // (np. #healthBox na index.html) jeszcze nie istnieją. Bez czekania na
  // DOMContentLoaded sprawdzenie requiresHealthBox zawsze wypadało
  // negatywnie, po cichu chowając "🩺 API"/"📊 Limit" nawet na stronie,
  // która je ma.
  // TODO 312 (23.12, dla wszystkich): brak danych na żywo — ostrzeżenie (.nl312) świeci i pulsuje.
  try {
    {
      var s312 = document.createElement("style");
      s312.textContent = ".nl312{color:#fbbf24!important;font-weight:700;border:1px solid #fbbf24;border-radius:8px;padding:5px 8px;animation:nl312 1.6s ease-in-out infinite}" +
        "@keyframes nl312{0%,100%{box-shadow:0 0 0 0 rgba(251,191,36,0)}50%{box-shadow:0 0 10px 3px rgba(251,191,36,.75)}}" +
        "@media(prefers-reduced-motion:reduce){.nl312{animation:none}}";
      document.head.appendChild(s312);
    }
  } catch (e) {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensureDom);
  else ensureDom();
})();
