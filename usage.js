// TODO 107 (3.12, decyzja autora: dla wszystkich + dopisek RODO + wyłącznik w Menu): anonimowe, zbiorcze liczniki użycia.
// Telefon sumuje w localStorage, ile razy dziś otwarto widoki i użyto kluczowych akcji, i wysyła same liczby do /api/usage
// → Analytics Engine. Od 7.12 (decyzja autora): tego samego dnia, przy wyjściu ze strony, najwyżej co 10 min — tylko to, czego
// jeszcze nie wysłał (s = wysłane, dev = telefon policzony tego dnia); reszta przy następnym wejściu. Wcześniej: dopiero następnego
// dnia, więc jednorazowi goście nie byli liczeni. Godziny nie wysyłamy (serwer zna tylko chwilę odebrania). Bez profilu/tokenu, bez stacji i tras; tylko: dzień, nazwy liczników, język, PWA tak/nie, profil tak/nie,
// powiadomienia (zgoda tak/nie). Wyłącznik: localStorage usageOff = "1" (Menu ☰ → 📊 Anonimowe statystyki).
(function () {
  "use strict";
  if (window.Usage) return;
  var K = "czUsageV1", OFF = "usageOff";
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  // TODO 365: testy nie liczą się w raporcie — komputer lokalny albo karta otwarta z ?test=1 (pamiętane tylko w tej karcie)
  var TEST = /^(localhost|127[.]0[.]0[.]1)$/.test(location.hostname || "");
  try { if (/[?&]test=1\b/.test(location.search || "")) sessionStorage.setItem("czTest", "1"); TEST = TEST || sessionStorage.getItem("czTest") === "1"; } catch (e) {}
  function off() { return TEST || ls(OFF) === "1"; }
  function day() { try { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); } }
  function load() { try { var o = JSON.parse(ls(K) || "null"); return o && o.d && o.c ? o : null; } catch (e) { return null; } }
  function store(o) { try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) {} }
  function meta() {
    var pwa = false;
    try { pwa = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; } catch (e) {}
    var n = "na"; try { if ("Notification" in window) n = Notification.permission === "granted" ? "tak" : "nie"; } catch (e) {}
    return { lang: String(ls("lang") || (document.documentElement.lang || "pl")).slice(0, 5), pwa: pwa ? "tak" : "nie", prof: ls("profileToken") ? "tak" : "nie", notif: n, a: ls("showVersionBadge") === "1" ? "1" : "" };
  }
  function send(o) {
    var s = o.s || {}, left = {};
    Object.keys(o.c).forEach(function (k) { var n = o.c[k] - (s[k] || 0); if (n > 0) left[k] = n; });
    var keys = Object.keys(left), m = meta();
    if (!keys.length) return;
    for (var i = 0; i < keys.length; i += 20) {
      var c = {}; keys.slice(i, i + 20).forEach(function (k) { c[k] = left[k]; });
      var body = JSON.stringify({ d: o.d, m: m, c: c, dev: i === 0 && !o.dev });
      try {
        if (navigator.sendBeacon && navigator.sendBeacon("/api/usage", new Blob([body], { type: "application/json" }))) continue;
        fetch("/api/usage", { method: "POST", headers: { "Content-Type": "application/json" }, body: body, keepalive: true }).catch(function () {});
      } catch (e) {}
    }
  }
  // wyjście ze strony: wyślij dzisiejsze, najwyżej co 10 min; zapis „wysłane” przed wysyłką — nic nie policzy się dwa razy
  function leave() {
    try {
      var o = load(); if (!o || off() || o.d !== day() || (o.at && Date.now() - o.at < 600000 && Date.now() >= o.at)) return;
      var n = { d: o.d, c: o.c, s: Object.assign({}, o.c), dev: 1, at: Date.now() };
      if (!Object.keys(o.c).some(function (k) { return o.c[k] > ((o.s || {})[k] || 0); })) return;
      store(n); send(o);
    } catch (e) {}
  }
  function flush() {
    var o = load(), d = day();
    if (o && o.d < d) { if (!off() && Object.keys(o.c).length) send(o); o = null; }
    if (!o || o.d !== d) { o = { d: d, c: {} }; store(o); }
    return o;
  }
  function hit(name) {
    if (off() || !name) return;
    try {
      var o = flush(), k = String(name).slice(0, 40);
      o.c[k] = Math.min(9999, (o.c[k] || 0) + 1);
      store(o);
    } catch (e) {}
  }
  function setOff(v) {
    try { if (v) { localStorage.setItem(OFF, "1"); localStorage.removeItem(K); } else localStorage.removeItem(OFF); } catch (e) {}
  }
  // Widok strony z adresu (podstrony planera liczy planer sam — zakładki)
  function pageView() {
    var p = location.pathname;
    var v = p === "/" || p === "/index.html" ? "board" : p.indexOf("/train") === 0 ? "trainRun" : p.indexOf("/moje-pociagi") === 0 ? "myTrains" :
      p.indexOf("/planer") === 0 ? "planner" : p.indexOf("/dziennik") === 0 ? "journal" : p.indexOf("/profil") === 0 ? "profile" :
      p.indexOf("/kontakt") === 0 ? "contact" : p.indexOf("/jak-dziala") === 0 ? "howItWorks" : p.indexOf("/opoznienia") === 0 ? "tgzm" :
      p.indexOf("/bilety") === 0 ? "tickets" : p.indexOf("/mapa") === 0 ? "mapa" : "";   // TODO 364: widok „Mapa”
    if (v) hit("view." + v);
  }
  // isOff dla przełącznika w Menu pokazuje tylko wybór użytkownika, nie tryb testowy
  window.Usage = { hit: hit, isOff: function () { return ls(OFF) === "1"; }, setOff: setOff };
  // TODO 204 (29.12): stuknięcia w elementy Tablicy — tylko nazwa elementu (bez stacji i pociągów); act.tbT_ = wąski ekran, act.tbK_ = szeroki.
  // Faza przechwytywania, bo przyciski przy pociągu zatrzymują zdarzenie. Kolejność: element wewnętrzny przed tym, który go otacza.
  var TB = [["#stationInput,.station-toggle", "search"], [".near-opt,.v4-near", "near"], [".suggestion-chip,.v4-last", "recent"], [".station-dd-item", "ddItem"],
    ["#v2Stations", "favRow"], ["#favStar", "favStar"], ["#watchStationBtn", "watch"], [".v2-cal", "when"], ["#v3MoreBtn", "more"], [".v2-plk", "plkBoard"],
    [".btn-api", "refresh"], [".btn-official", "official"], ["#alertButton,#v4Bell", "bell"], ["#langSwitchBtn", "lang"], [".tutorial-demo-btn", "tour"],
    ["#chatAssistantFab", "chat"], ["#bikesNear", "bikes"], [".alert-reason-toggle", "reason"], [".alert-row", "alarmRow"], [".mt-star", "cardStar"],
    [".btn-cal", "cardCal"], [".train-name", "trainName"], ["tr.row-clickable", "trainRow"], [".cz-nav a:nth-of-type(1)", "navBoard"],
    [".cz-nav a:nth-of-type(2)", "navPlanner"], [".cz-nav a:nth-of-type(3)", "navMine"], [".cz-nav", "navMenu"]];
  if (location.pathname === "/" || location.pathname === "/index.html") document.addEventListener("click", function (e) {
    try {
      if (!e.isTrusted || !e.target || !e.target.closest || document.documentElement.classList.contains("bv-edit") || e.target.closest("#bvCard,#bvBar,#bvEyes,#bvFoot")) return;
      for (var i = 0; i < TB.length; i++) if (e.target.closest(TB[i][0])) {
        hit((window.matchMedia && matchMedia("(max-width: 700px)").matches ? "act.tbT_" : "act.tbK_") + TB[i][1]); return;
      }
    } catch (er) {}
  }, true);
  pageView();
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") leave(); });
  window.addEventListener("pagehide", leave);
})();
