// TODO 267 (16.12.2026): kolejne miasta w aplikacji — jeden spis dla planera (gzm-view.js) i Rozkładów. Dane: tools/miasta → /api/gzm-data/<kod>/…
// 22.12: dla wszystkich (decyzja autora) oprócz miast z „au: 1” (profil autora) — Częstochowa czeka na wyjaśnienie licencji. Chrzanów też dla wszystkich od 22.12. Wyłączenie: on() → false.
(function () {
  "use strict";
  // 26.12: „kwadrat dostępu do adresów” — tam, gdzie dojeżdża komunikacja: skrajne przystanki sieci + ok. 3 km na dojście.
  // [zachód, południe, wschód, północ]. Po zmianie zasięgu sieci: node tools/miasta/obszary.mjs. Nowe miasto = nowy wiersz.
  var OBSZARY = {
    gzm: [18.35, 49.98, 19.53, 50.61], krk: [19.15, 49.02, 21.30, 50.36],   // krk = Kraków razem z MLD (Małopolska)
    ryb: [18.35, 49.97, 18.74, 50.23], cze: [18.91, 50.70, 19.34, 50.92], wro: [16.73, 50.95, 17.36, 51.28],
    opo: [17.71, 50.55, 18.06, 50.80], bie: [18.92, 49.72, 19.17, 49.97], chr: [19.18, 50.02, 19.58, 50.24],
    olk: [19.35, 50.17, 19.72, 50.44]
  };
  var L = {
    ryb: { n: "Rybnik", w: "w Rybniku", g: "Rybnika", c: [50.095, 18.545], hub: "Rybnik", box: "18.2,50.75,19.75,49.9", lic: "Komunikacja Miejska Rybnik Sp. z o.o. (CC BY 4.0), dane przetworzone" },
    cze: { au: 1, n: "Częstochowa", w: "w Częstochowie", g: "Częstochowy", c: [50.81, 19.12], hub: "Częstochowa", box: "18.2,51.0,19.75,49.9", lic: "MPK w Częstochowie / Urząd Miasta Częstochowy, dane przetworzone" },
    wro: { n: "Wrocław", w: "we Wrocławiu", g: "Wrocławia", c: [51.105, 17.03], hub: "Wrocław Główny", box: "16.6,51.35,19.75,49.9", lic: "Urząd Miejski Wrocławia – Otwarte Dane (CC0 1.0), dane przetworzone" },
    // warunki MZK Opole (§ 4 regulaminu): dokładnie to zdanie, data wytworzenia i pozyskania, informacja o przetworzeniu i o odpowiedzialności
    opo: { n: "Opole", w: "w Opolu", g: "Opola", c: [50.667, 17.925], hub: "Opole Główne", box: "17.6,50.95,19.75,49.9", lic: "Źródłem pochodzenia danych jest Miejski Zakład Komunikacyjny sp. z o.o. w Opolu", more: "Dane przetworzone; MZK nie odpowiada za skutki korzystania z nich." },
    // TODO 302: rozkład MZK i opóźnienia na żywo (/api/bb-rt)
    bie: { n: "Bielsko-Biała", w: "w Bielsku-Białej", g: "Bielska-Białej", c: [49.822, 19.046], hub: "Bielsko-Biała Główna", box: "18.2,50.75,19.75,49.65", lic: "Miejski Zarząd Dróg w Bielsku-Białej (CC BY 4.0), dane przetworzone" },
    // zgoda ZKG „KM” z 29.12.2026 (e-mail), dostęp imienny; TODO 362/414 — dla wszystkich od 2.01.2027
    olk: { swoje: 1, n: "Olkusz", w: "w Olkuszu", g: "Olkusza", c: [50.281, 19.565], hub: "Olkusz", box: "18.2,50.75,19.75,49.9", lic: "ZKG „KM” w Olkuszu, dane przetworzone" },
    // zgoda ZKKM z 22.12.2026 (e-mail): plik wolno pobierać z ich strony; sam rozkład, bez danych na żywo
    chr: { n: "Chrzanów", w: "w Chrzanowie", g: "Chrzanowa", c: [50.14, 19.40], hub: "Chrzanów", box: "18.2,50.75,19.75,49.9", lic: "Związek Komunalny „Komunikacja Międzygminna” w Chrzanowie, dane przetworzone" }
  };
  function dd(s) { s = String(s || "").slice(0, 10).split("-"); return s.length === 3 ? +s[2] + "." + s[1] + "." + s[0] : "?"; }
  function author() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  // 22.12 (zrzut autora: „wapienica zapora” → „Nie znaleziono stacji”): przystanki nowych miast we wspólnym formularzu planera.
  // names = { kod: [nazwy przystanków] }; wynik: [{ n, city, x: 0 dokładnie / 1 początki słów }]. Nazwa miasta w tekście („Rybnik Plac Wolności”) zawęża do niego.
  function fold(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/[\s\-–.,()]+/g, " ").trim(); }
  function inText(k, q) { var c = fold(L[k].n), t = " " + fold(q) + " ", w = c.split(" ")[0]; return t.indexOf(" " + c + " ") >= 0 ? c : t.indexOf(" " + w + " ") >= 0 ? w : ""; }
  function stopsIn(names, q) {
    var out = [];
    Object.keys(names).forEach(function (k) {
      if (!L[k]) return;
      var c = inText(k, q), f = fold(q), f2 = c ? (" " + f + " ").replace(" " + c + " ", " ").trim() : f;
      names[k].forEach(function (n) {
        var nf = fold(n), ws = nf.split(" "), hit = function (x) { return x && x.split(" ").every(function (w) { return ws.some(function (z) { return z.indexOf(w) === 0; }); }); };
        if (nf === f || (c && nf === f2)) out.push({ n: n, city: k, x: 0 }); else if (hit(f) || (c && hit(f2))) out.push({ n: n, city: k, x: 1 });
      });
    });
    return out.sort(function (a, b) { return a.x - b.x || a.n.length - b.n.length || a.n.localeCompare(b.n, "pl"); });
  }
  // Które miasto dla szukania Skąd/Dokąd. sides = [{ q, pick: kod wybrany z listy, mix: "x" dokładnie w GZM/Krakowie | "m" częściowo | "", rail: stacja PLK }]
  // Wynik: { city, names: [nazwa albo null] } albo null (GZM + Kraków jak dotąd).
  function choose(names, sides) {
    var city = null, m = sides.map(function (s) { return s.rail || !s.q ? [] : stopsIn(names, s.q); });
    sides.forEach(function (s) { if (!city && s.pick && names[s.pick]) city = s.pick; });
    if (!city) city = own(names, sides.map(function (s) { return s.rail ? "" : s.q; }));
    sides.forEach(function (s, i) { if (!city && !s.rail && !s.mix) { if (m[i].length) city = m[i][0].city; else city = Object.keys(names).filter(function (k) { return L[k] && inText(k, s.q); })[0] || null; } });
    sides.forEach(function (s, i) { if (!city && !s.rail && s.mix !== "x" && m[i].length && !m[i][0].x) city = m[i][0].city; });
    return city ? { city: city, names: m.map(function (l) { var h = l.filter(function (y) { return y.city === city && !y.x; })[0]; return h ? h.n : null; }) } : null;
  }
  // 02.01 (TODO 362): Olkusz leży też w MLD („Olkusz Supersam” jest w obu). „swoje: 1” — pełna nazwa przystanku z nazwą miasta
  // w tekście wybiera to miasto, także gdy drugi koniec to adres albo zapisane miejsce. names jak wyżej; texts = [Skąd, Dokąd].
  function own(names, texts) {
    var hit = null;
    texts.forEach(function (q) { if (!hit && q) hit = stopsIn(names, q).filter(function (x) { return !x.x && L[x.city].swoje && inText(x.city, q); })[0] || null; });
    return hit ? hit.city : null;
  }
  var namesP = null;
  function loadNames() {
    return namesP || (namesP = Promise.all(window.Miasta.list().map(function (k) {
      return fetch("/api/gzm-data/" + k + "/stop-names.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (j) { return [k, (j && j.names) || null]; });
    })).then(function (l) { var o = {}; l.forEach(function (x) { if (x[1]) o[x[0]] = Array.isArray(x[1]) ? x[1] : Object.keys(x[1]); }); if (l.some(function (x) { return !x[1]; })) namesP = null; return o; }));
  }
  window.Miasta = {
    // kwadraty sieci dostępnych dla użytkownika: GZM, Kraków i miasta ze spisu
    areas: function () { var o = { gzm: OBSZARY.gzm, krk: OBSZARY.krk }; this.list().forEach(function (k) { o[k] = OBSZARY[k]; }); return o; },
    stopNames: loadNames, stopsIn: stopsIn, choose: choose, own: own,
    on: function () { return true; },
    get: function (k) { return this.on() && Object.prototype.hasOwnProperty.call(L, k) && (!L[k].au || author()) ? L[k] : null; },
    // podpis źródła; f = plik z danymi (made = dzień wytworzenia u źródła, generated = dzień pobrania)
    src: function (k, f) { var m = L[k]; if (!m) return ""; return m.more ? m.lic + (f && f.made ? " (dane z " + dd(f.made) + ", pobrane " + dd(f.generated) + ")" : "") + ". " + m.more : "Źródło rozkładu: " + m.lic + "."; },
    list: function () { return Object.keys(L).filter(function (k) { return !!window.Miasta.get(k); }); },
    ofTrip: function (t) { var m = /^([a-z]{3})\d+:/.exec(t || ""); return m && L[m[1]] ? m[1] : null; },   // „wro0:…”
    ofPole: function (c) { var m = /^([a-z]{3})_/.exec(c || ""); return m && L[m[1]] ? m[1] : null; }       // „wro_11206”
  };
})();
