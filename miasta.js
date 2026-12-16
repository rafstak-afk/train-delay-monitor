// TODO 267 (16.12.2026): kolejne miasta w aplikacji — jeden spis dla planera (gzm-view.js) i Rozkładów. Dane: tools/miasta → /api/gzm-data/<kod>/…
// Na razie profil autora i tylko rozkład (żadne z tych miast nie udostępnia otwartych danych na żywo). Wyłączenie: on() → false.
(function () {
  "use strict";
  var L = {
    ryb: { n: "Rybnik", w: "w Rybniku", g: "Rybnika", c: [50.095, 18.545], hub: "Rybnik", box: "18.2,50.75,19.75,49.9", lic: "Komunikacja Miejska Rybnik Sp. z o.o. (CC BY 4.0), dane przetworzone" },
    cze: { n: "Częstochowa", w: "w Częstochowie", g: "Częstochowy", c: [50.81, 19.12], hub: "Częstochowa", box: "18.2,51.0,19.75,49.9", lic: "MPK w Częstochowie / Urząd Miasta Częstochowy, dane przetworzone" },
    wro: { n: "Wrocław", w: "we Wrocławiu", g: "Wrocławia", c: [51.105, 17.03], hub: "Wrocław Główny", box: "16.6,51.35,19.75,49.9", lic: "Urząd Miejski Wrocławia – Otwarte Dane (CC0 1.0), dane przetworzone" },
    // warunki MZK Opole (§ 4 regulaminu): dokładnie to zdanie, data wytworzenia i pozyskania, informacja o przetworzeniu i o odpowiedzialności
    opo: { n: "Opole", w: "w Opolu", g: "Opola", c: [50.667, 17.925], hub: "Opole Główne", box: "17.6,50.95,19.75,49.9", lic: "Źródłem pochodzenia danych jest Miejski Zakład Komunikacyjny sp. z o.o. w Opolu", more: "Dane przetworzone; MZK nie odpowiada za skutki korzystania z nich." }
  };
  function dd(s) { s = String(s || "").slice(0, 10).split("-"); return s.length === 3 ? +s[2] + "." + s[1] + "." + s[0] : "?"; }
  window.Miasta = {
    on: function () { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } },
    get: function (k) { return this.on() && Object.prototype.hasOwnProperty.call(L, k) ? L[k] : null; },
    // podpis źródła; f = plik z danymi (made = dzień wytworzenia u źródła, generated = dzień pobrania)
    src: function (k, f) { var m = L[k]; if (!m) return ""; return m.more ? m.lic + (f && f.made ? " (dane z " + dd(f.made) + ", pobrane " + dd(f.generated) + ")" : "") + ". " + m.more : "Źródło rozkładu: " + m.lic + "."; },
    list: function () { return this.on() ? Object.keys(L) : []; },
    ofTrip: function (t) { var m = /^([a-z]{3})\d+:/.exec(t || ""); return m && L[m[1]] ? m[1] : null; },   // „wro0:…”
    ofPole: function (c) { var m = /^([a-z]{3})_/.exec(c || ""); return m && L[m[1]] ? m[1] : null; }       // „wro_11206”
  };
})();
