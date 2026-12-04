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
    "#bikesNear a{color:#86efac;font-weight:700;text-decoration:none;margin-left:auto}#bikesNear a:hover{text-decoration:underline}";
  var shown = null, seq = 0;
  // TODO 72 etap 2 (notatka 3.12 uw8rsw): rower w innych widokach (Pilnowane, Bieg pociągu) + link do aplikacji na stacji.
  // Tylko profil autora do czasu wydania.
  function t72On() { return true; }   // TODO 72 etap 2: dla wszystkich od 3.12 ok. 22:15 (decyzja autora)
  // 3.12 (autor): Metrorower ma własną aplikację (Android: com.nextbike.gzm — potwierdzone 4.12 na metrorower.transportgzm.pl).
  // TODO 151 (notatki 0p10al, hm2eki): ta aplikacja NIE obsługuje adresów app.nextbike.net/station (GBFS przypisuje je ogólnej
  // aplikacji de.nextbike), więc intent z adresem stacji zawsze spadał na stronę nextbike. Teraz intent uruchamia samą aplikację
  // Metrorower (ekran główny z mapą wokół Ciebie); bez niej Chrome otwiera stronę stacji jak dotąd. Bez target=_blank — w karcie
  // przeglądarki (PWA) nowe okno przechwytywało intent i pokazywało stronę zapasową.
  var ANDROID = /Android/i.test(navigator.userAgent || "");
  function linkOf(s) {
    if (!t72On() || !s.app) return s.url;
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
  window.BikesNear = { on: t72On, get: get, lineHtml: lineHtml, linkOf: linkOf };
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
