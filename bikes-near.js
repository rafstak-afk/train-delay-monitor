// 🚲 Metrorower w pobliżu (TODO 72 etap 1, 2.12.2026 — profil autora): pod tablicą odjazdów najbliższe stacje
// roweru miejskiego GZM (do 800 m) z liczbą rowerów na żywo i linkiem do wypożyczenia w aplikacji nextbike.
// Dane: /api/bikes (otwarty kanał GBFS Metrorower, CC0). Poza obszarem GZM nic się nie pokazuje.
(function () {
  "use strict";
  // dla wszystkich od 2.12 ok. 21:40 (decyzja autora po testach)
  function T(k, p, d) { try { if (window.I18n) { var v = I18n.t("bikes." + k, p); if (v && v !== "bikes." + k) return v; } } catch (e) {} var s = d; for (var x in (p || {})) s = s.split("{" + x + "}").join(p[x]); return s; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var CSS = "#bikesNear{margin:8px 0 4px;padding:8px 10px;border:1px solid #2b4a3a;border-radius:10px;background:rgba(22,101,52,.12);font-size:13px;line-height:1.45;color:#dcfce7}" +
    "#bikesNear .bh{font-weight:800;margin-bottom:2px}#bikesNear .bh small{font-weight:400;opacity:.7;margin-left:6px}" +
    "#bikesNear .br{display:flex;align-items:center;gap:8px;flex-wrap:wrap}#bikesNear .bn{font-weight:800;color:#4ade80}#bikesNear .bn.zero{color:#fca5a5}" +
    "#bikesNear a{color:#86efac;font-weight:700;text-decoration:none;margin-left:auto;padding:4px 0}#bikesNear a:hover{text-decoration:underline}";
  var shown = null, seq = 0;
  // TODO 72 etap 2 (notatka 3.12 uw8rsw): rower w innych widokach (Pilnowane, Bieg pociągu) + link do aplikacji na stacji.
  // Tylko profil autora do czasu wydania.
  // TODO 175 (8.12): rower SAM odznaczony w „Moich preferencjach” → znika wszędzie (tablica, przystanki, bieg pociągu, Pilnowane, połączenia).
  // Domyślne zimowe wyłączenie (bez wyboru) ukrywa tylko połączenia z rowerem, liczby rowerów zostają.
  function hid() { var v = modeGet(); return !!(v && v.bike === false); }
  function t72On() { return !hid(); }   // TODO 72 etap 2: dla wszystkich od 3.12 ok. 22:15 (decyzja autora)
  // 3.12 (autor): Metrorower ma własną aplikację (Android: com.nextbike.gzm — potwierdzone 4.12 na metrorower.transportgzm.pl).
  // TODO 151 (notatki 0p10al, hm2eki): ta aplikacja NIE obsługuje adresów app.nextbike.net/station (GBFS przypisuje je ogólnej
  // aplikacji de.nextbike), więc intent z adresem stacji zawsze spadał na stronę nextbike. Teraz intent uruchamia samą aplikację
  // Metrorower (ekran główny z mapą wokół Ciebie); bez niej Chrome otwiera stronę stacji jak dotąd. Bez target=_blank — w karcie
  // przeglądarki (PWA) nowe okno przechwytywało intent i pokazywało stronę zapasową.
  var ANDROID = /Android/i.test(navigator.userAgent || "");
  function linkOf(s) {
    if (!s.app) return s.url;
    // 4.12 (notatka 2do036): uruchamianie przez MAIN/LAUNCHER Chrome blokuje (z przeglądarki wolno otworzyć tylko ekrany „BROWSABLE”).
    // Aplikacja Metrorower jest zweryfikowaną aplikacją domeny metrorower.transportgzm.pl (assetlinks.json; iOS: wszystkie ścieżki),
    // więc celujemy w tę domenę w tej aplikacji; bez aplikacji — strona stacji nextbike jak dotąd.
    // 4.12 13:18 (notatka l71crf): link do domeny Metroroweru też spadał na stronę nextbike — aplikacja nie przyjmuje żadnego
    // znanego nam adresu. Pewna droga: karta aplikacji Metrorower w Sklepie Play (przycisk „Otwórz”, a bez aplikacji — „Zainstaluj”).
    // 4.12 (decyzja autora, „furtka awaryjna”): ogólna aplikacja nextbike (de.nextbike) obsługuje Metrorower i otwiera STACJĘ
    // z adresu app.nextbike.net/station?id=… (GBFS); bez niej — karta Metroroweru w Sklepie Play („Otwórz” / „Zainstaluj”).
    // Link prosto do stacji w aplikacji Metrorower: do ustalenia później (test wariantów / pytanie do Nextbike — TODO 151).
    if (ANDROID) { var m = /[?&]id=(\d+)/.exec(s.app || ""); if (m) return "intent://app.nextbike.net/station?id=" + m[1] + "#Intent;scheme=https;package=de.nextbike;S.browser_fallback_url=" + encodeURIComponent("https://play.google.com/store/apps/details?id=com.nextbike.gzm") + ";end"; }
    return s.url || s.app;
  }
  function tgt(s) { return /^intent:/.test(linkOf(s) || "") ? "" : ' target="_blank" rel="noopener"';
  }
  var cache = {};
  function get(station) {
    var c = cache[station];
    if (c && Date.now() - c.at < 90000) return c.p;
    var p = fetch("/api/bikes?station=" + encodeURIComponent(station)).then(function (r) { return r.json(); }).catch(function () { return null; });
    cache[station] = { at: Date.now(), p: p };
    return p;
  }
  // jedna linijka: najbliższa stacja z wolnymi rowerami (do 800 m) albo nic
  function lineHtml(d, station) {
    if (!d || !d.ok || !d.near || !d.near.length) return "";
    var s = d.near.find(function (x) { return x.renting && x.bikes > 0; });
    if (!s) return '<span style="color:#fca5a5">🚲 ' + esc(T("emptyAt", { s: station }, "Metrorower przy stacji {s}: brak wolnych rowerów")) + "</span>";
    var walk = Math.max(1, Math.round(s.m * 1.3 / 80));
    return "🚲 " + esc(T("lineAt", { s: station, m: s.m, w: walk, n: s.bikes }, "Metrorower przy stacji {s}: {m} m (ok. {w} min), rowery: {n}")) +
      (linkOf(s) ? ' <a href="' + esc(linkOf(s)) + '"' + tgt(s) + ' onclick="window.Usage&&Usage.hit(&quot;act.bikeRent&quot;)" style="color:#86efac;font-weight:700">' + esc(T("rent", null, "Wypożycz ↗")) + "</a>" : "");
  }
  // ===== TODO 158 etap A (7.12, profil autora): „🚲 4” przy przystanku / stacji, gdzie wsiadasz albo wysiadasz, i na liście odjazdów
  // z przystanku. Liczba = wolne rowery na najbliższej stacji Metroroweru, która je ma (do 800 m, a gdy w 800 m nie ma żadnej stacji —
  // do 1,5 km); stacje są, ale puste → „🚲 0”. Stuknięcie: odległość, dojście, „Wypożycz”. Jedno zapytanie na całą stronę.
  function chipOn() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  var ALL = null, allAt = 0, allP = null, openB = {};
  function dist(a, b, c, d) { var r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.round(6371000 * Math.sqrt(x * x + y * y)); }
  function near158(q) {
    var p = q.lat != null ? [q.lat, q.lon] : ALL.pl[String(q.name || "").trim().toLowerCase()];
    if (!p) return null;
    var l = ALL.st.map(function (s) { return { m: dist(p[0], p[1], s[0], s[1]), n: s[2], id: s[3] }; }).filter(function (s) { return s.m <= 1500; }).sort(function (a, b) { return a.m - b.m; });
    if (l.length && l[0].m <= 800) l = l.filter(function (s) { return s.m <= 800; });
    return l.length ? (l.filter(function (s) { return s.n > 0; })[0] || l[0]) : null;
  }
  function inner158(key) {
    var v = key.split("|"), s = ALL && near158(v[0] ? { lat: +v[0], lon: +v[1] } : { name: v[2] });
    if (!s) return "";
    var w = Math.max(1, Math.round(s.m * 1.3 / 80)), none = !s.n, op = !!openB[key], o = { app: s.id ? "https://app.nextbike.net/station?id=" + s.id : null, url: s.id ? "https://nxtb.it/p/" + s.id : null };
    return '<button type="button" class="bkb" aria-expanded="' + op + '" aria-label="' + esc("Metrorower: " + (none ? T("empty", null, "brak wolnych rowerów") : T("count", { n: s.n }, "rowery: {n}"))) + '" style="border:1px solid ' + (none ? "#7f1d1d" : "#2b6a45") + ";background:" + (none ? "rgba(127,29,29,.2)" : "rgba(22,101,52,.25)") + ";color:" + (none ? "#fca5a5" : "#86efac") + ';border-radius:10px;padding:2px 8px;margin:0 0 0 6px;font:700 12.5px/1.3 system-ui,sans-serif;cursor:pointer;vertical-align:middle;width:auto;min-height:0">🚲 ' + s.n + "</button>" +
      (op ? '<span class="bkp" style="display:block;font-weight:400;font-size:12.5px;line-height:1.5;color:#dcfce7;margin:3px 0 2px">Metrorower: ' + esc(T("dist", { m: s.m, w: w }, "{m} m · ok. {w} min pieszo")) + " · " + esc(none ? T("empty", null, "brak wolnych rowerów") : T("count", { n: s.n }, "rowery: {n}")) + " · " + esc(T("at", { t: ALL.at || "" }, "stan z {t}")) +
        (!none && linkOf(o) ? ' · <a href="' + esc(linkOf(o)) + '"' + tgt(o) + ' style="color:#86efac;font-weight:700">' + esc(T("rent", null, "Wypożycz ↗")) + "</a>" : "") + "</span>" : "");
  }
  function fill158() { [].forEach.call(document.querySelectorAll(".bkc"), function (e) { var h = inner158(e.getAttribute("data-bk")); if (e.innerHTML !== h) e.innerHTML = h; }); }
  function load158() {
    if (allP || (ALL && Date.now() - allAt < 90000)) return;
    allP = fetch("/api/bikes?all=1").then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok) ALL = j; }).catch(function () {}).then(function () { allAt = Date.now(); allP = null; if (ALL) { var first = !everAll; everAll = true; fill158(); if (first) fire158(); } else allAt = 0; });
  }
  // q: { name } (stacja PLK) albo { lat, lon } (przystanek GZM)
  function chip(q) {
    if (!chipOn() || hid() || !q || (q.lat == null && !q.name)) return "";
    load158();
    var key = (q.lat != null ? (+q.lat).toFixed(5) + "|" + (+q.lon).toFixed(5) : "|") + "|" + (q.lat != null ? "" : q.name);
    return '<span class="bkc" data-bk="' + esc(key) + '">' + (ALL ? inner158(key) : "") + "</span>";
  }
  // faza przechwytywania: stuknięcie w 🚲 nie rozwija karty ani kursu pod spodem
  document.addEventListener("click", function (e) {
    var c = e.target.closest && e.target.closest(".bkc"); if (!c) return;
    e.stopPropagation();
    if (e.target.closest("a")) { if (window.Usage) Usage.hit("act.bikeRent"); return; }
    e.preventDefault();
    if (e.target.closest(".bkb")) { var k = c.getAttribute("data-bk"); if (openB[k]) delete openB[k]; else openB[k] = 1; load158(); fill158(); }
  }, true);
  setInterval(function () { if (ALL && document.visibilityState === "visible" && document.querySelector(".bkc")) load158(); }, 120000);
  // ===== TODO 158 etap B (7.12, profil autora): rower jako opcjonalny środek transportu („Moje preferencje” → 🚲 Rower).
  // Wybór w gzmModesV1.bike (true/false, także w profilu). Bez wyboru: od listopada do marca wyłączony, poza tym włączony.
  // Zimą wolniejsza jazda (12 zamiast 15 km/h). Droga = linia prosta × 1,35; + 3 min na wypożyczenie i zwrot; jazda najwyżej 30 min.
  var everAll = false;
  function fire158() { try { document.dispatchEvent(new Event("bikemode")); } catch (e) {} }
  function winter() { var m = new Date().getMonth() + 1; return m >= 11 || m <= 3; }
  function modeGet() { try { return JSON.parse(localStorage.getItem("gzmModesV1") || "null"); } catch (e) { return null; } }
  function modeOn() { if (!chipOn()) return false; var v = modeGet(); return v && typeof v.bike === "boolean" ? v.bike : !winter(); }
  function setMode(on) {
    var v = modeGet() || { train: true, bus: true, tram: true, trolley: true }; v.bike = !!on;
    try { localStorage.setItem("gzmModesV1", JSON.stringify(v)); } catch (e) {}
    try { if (window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()) ProfileSync.push({ gzmModes: v }); } catch (e) {}
    fire158();
  }
  function pt(q) { return !q ? null : q.lat != null ? [+q.lat, +q.lon] : ALL.pl[String(q.name || "").trim().toLowerCase()] || null; }
  function around(p) { return ALL.st.map(function (s) { return { s: s, m: dist(p[0], p[1], s[0], s[1]) }; }).filter(function (x) { return x.m <= 800; }).sort(function (a, b) { return a.m - b.m; }); }
  // a, b: { lat, lon } albo { name } (stacja PLK) → { min, wa, ride, wb, n, id } albo null
  function route(a, b) {
    load158(); if (!ALL) return null;
    var A = pt(a), B = pt(b), best = null; if (!A || !B || dist(A[0], A[1], B[0], B[1]) < 700) return null;
    var w = function (m) { return Math.max(1, Math.ceil(m * 1.3 / 80)); }, e = around(B).slice(0, 4);
    around(A).filter(function (x) { return x.s[2] > 0; }).slice(0, 4).forEach(function (x) {
      e.forEach(function (y) {
        var r = Math.ceil(dist(x.s[0], x.s[1], y.s[0], y.s[1]) * 1.35 / (winter() ? 200 : 250)), t = w(x.m) + r + w(y.m) + 3;
        if (r <= 30 && (!best || t < best.min)) best = { min: t, wa: w(x.m), ride: r, wb: w(y.m), n: x.s[2], id: x.s[3] };
      });
    });
    return best;
  }
  // o: { r: wynik route, line: „🚌 671” albo "" (cała trasa), to: nazwa, at: "HH:MM", gain: minuty albo 0 }
  function offerHtml(o) {
    var r = o.r, k = { app: r.id ? "https://app.nextbike.net/station?id=" + r.id : null, url: r.id ? "https://nxtb.it/p/" + r.id : null };
    return '<div class="bko" style="flex-basis:100%;margin:6px 0;padding:7px 10px;border:1px solid #2b6a45;border-radius:10px;background:rgba(22,101,52,.18);color:#dcfce7;font-size:13px;font-weight:400;line-height:1.5">' +
      "<b>🚲 " + esc(o.line ? T("offer", { l: o.line, n: r.min }, "Zamiast {l} rower: ok. {n} min") : T("whole", { n: r.min }, "Cała trasa rowerem: ok. {n} min")) + "</b> · " + esc(T("there", { s: o.to, t: o.at }, "{s} ok. {t}")) +
      (o.gain > 0 ? ' · <b style="color:#4ade80">' + esc(T("gain", { n: o.gain }, "{n} min wcześniej")) + "</b>" : "") +
      '<br><span style="color:#b6cfc0">' + esc(T("parts", { a: r.wa, r: r.ride, b: r.wb, n: r.n }, "dojście {a} min, jazda {r} min, dojście {b} min, wypożyczenie i zwrot 3 min · rowery teraz: {n}")) + "</span>" +
      (winter() ? '<br><span style="color:#bae6fd">' + esc(T("winter", null, "❄️ Zimą bywa ślisko — czas liczę z wolniejszą jazdą.")) + "</span>" : "") +
      '<br>' + (linkOf(k) ? '<a href="' + esc(linkOf(k)) + '"' + tgt(k) + ' data-bkrent="1" style="color:#86efac;font-weight:700">' + esc(T("rent", null, "Wypożycz ↗")) + "</a> · " : "") +
      '<button type="button" data-bkoff="1" style="border:0;background:none;color:#9fb0c2;padding:4px 0;font:inherit;text-decoration:underline;cursor:pointer;width:auto;min-height:0">' + esc(T("off", null, "Wyłącz rower")) + "</button></div>";
  }
  document.addEventListener("click", function (e) {
    var c = e.target.closest && e.target.closest(".bko"); if (!c) return;
    e.stopPropagation();
    if (e.target.closest("[data-bkrent]")) { if (window.Usage) Usage.hit("act.bikeRent"); return; }
    e.preventDefault();
    if (e.target.closest("[data-bkoff]")) setMode(false);
  }, true);
  window.BikesNear = { on: t72On, get: get, lineHtml: lineHtml, linkOf: linkOf, chip: chip, avail: chipOn, modeOn: modeOn, setMode: setMode, route: route, offerHtml: offerHtml, partsTxt: function (r) { return T("parts", { a: r.wa, r: r.ride, b: r.wb, n: r.n }, "dojście {a} min, jazda {r} min, dojście {b} min, wypożyczenie i zwrot 3 min · rowery teraz: {n}"); }, ready: function () { load158(); return allP || Promise.resolve(); } };
  function box() {
    var b = document.getElementById("bikesNear");
    if (b) return b;
    var meta = document.getElementById("apiMeta");
    if (!meta || !meta.parentNode) return null;
    if (!document.getElementById("bikesNearCss")) { var st = document.createElement("style"); st.id = "bikesNearCss"; st.textContent = CSS; document.head.appendChild(st); }
    b = document.createElement("div"); b.id = "bikesNear"; b.style.display = "none";
    meta.parentNode.insertBefore(b, meta.nextSibling);
    return b;
  }
  function show(station) {
    if (hid()) { var bh = document.getElementById("bikesNear"); if (bh) bh.style.display = "none"; return; }
    var b = box(); if (!b) return;
    if (!station) { b.style.display = "none"; return; }
    var my = ++seq;
    fetch("/api/bikes?station=" + encodeURIComponent(station)).then(function (r) { return r.json(); }).then(function (d) {
      if (my !== seq) return;
      if (!d || !d.ok || !d.near || !d.near.length) { b.style.display = "none"; return; }
      var rows = d.near.slice(0, 2).map(function (s) {
        var walk = Math.max(1, Math.round(s.m * 1.3 / 80));
        var n = s.renting ? (s.bikes || 0) : 0;
        var cnt = n > 0 ? '<span class="bn">' + esc(T("count", { n: n }, "rowery: {n}")) + "</span>" : '<span class="bn zero">' + esc(T("empty", null, "brak wolnych rowerów")) + "</span>";
        return '<div class="br"><span>' + esc(T("dist", { m: s.m, w: walk }, "{m} m · ok. {w} min pieszo")) + "</span>" + cnt +
          (linkOf(s) && n > 0 ? '<a href="' + esc(linkOf(s)) + '"' + tgt(s) + ' onclick="window.Usage&&Usage.hit(&quot;act.bikeRent&quot;)">' + esc(T("rent", null, "Wypożycz ↗")) + "</a>" : "") + "</div>";
      }).join("");
      b.innerHTML = '<div class="bh">' + esc(T("title", null, "🚲 Metrorower w pobliżu")) + "<small>" + esc(T("at", { t: d.at || "" }, "stan z {t}")) + "</small></div>" + rows;
      b.style.display = "block";
      shown = station;
    }).catch(function () { if (my === seq) b.style.display = "none"; });
  }
  function hook() {
    var orig = window.renderDepartures;
    if (typeof orig !== "function" || orig.__bikes) return false;
    var w = function () {
      var r = orig.apply(this, arguments);
      try { var s = typeof lastLoadedStation !== "undefined" ? lastLoadedStation : null; if (s !== shown || !document.getElementById("bikesNear") || document.getElementById("bikesNear").style.display === "none") show(s); } catch (e) {}
      return r;
    };
    w.__bikes = true; window.renderDepartures = w;
    return true;
  }
  if (!hook()) document.addEventListener("DOMContentLoaded", hook);
  // co 2 minuty świeży stan rowerów dla pokazanej stacji (dane z pamięci Cloudflare, 60 s)
  setInterval(function () { if (shown && document.visibilityState === "visible") show(shown); }, 120000);
})();
