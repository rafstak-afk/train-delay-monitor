// Asystent wyszukiwania połączeń („💬 Zapytaj”) — wariant bez AI: reguły
// języka polskiego w przeglądarce. Rozumie zdania typu „z Tarnowskich Gór do
// Krakowa jutro o 7 bez Intercity, przez Bytom, 10 minut na przesiadkę”,
// sprawdza stacje w słowniku PLK (data/stations-pl.json, ładowany dopiero po
// otwarciu rozmowy) i — gdy czegoś nie jest pewien — DOPYTUJE zamiast
// zgadywać. Na końcu otwiera planer z wypełnionym formularzem i wynikami.
//
// Rozmowa jest na razie tylko po polsku; elementy okna (przyciski, podpowiedzi)
// tłumaczy i18n.js, a na tekst w innym języku odpowiadamy „Nie rozumiem w
// Twoim języku.” w języku interfejsu.
(function () {
  "use strict";

  function T(k, p) { return window.I18n ? I18n.t(k, p) : k; }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]; }); }

  // ---------- normalizacja i odmiana ----------
  function fold(s) {
    return String(s || "").toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  // Prymitywne „odcięcie końcówki” — wystarcza, by „Tarnowskich Gór” i
  // „Tarnowskie Góry” miały wspólne rdzenie (tarnowsk, gor).
  // Bez „-ów/-owie”: w nazwach miast to zwykle część mianownika (Chorzów,
  // Kraków, Tarnów), a nie końcówka do odcięcia.
  var ENDINGS = ["ami", "ach", "ego", "emu", "iej", "ich", "ych", "ymi", "imi", "om", "ie", "ia", "iu", "ej", "ym", "im", "a", "e", "i", "o", "u", "y"];
  // Nazwy stacji w słowniku są w mianowniku — dla nich obcinamy tylko
  // końcówki mianownika (inaczej „Bytom” tracił „-om” i robił się „byt”).
  var ENDINGS_NOM = ["ie", "ia", "a", "e", "i", "o", "u", "y"];
  function stemWith(w, list) {
    w = fold(w);
    if (/^\d+$/.test(w)) return w;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (w.length - e.length >= 3 && w.slice(-e.length) === e) return w.slice(0, -e.length);
    }
    return w;
  }
  function stem(w) { return stemWith(w, ENDINGS); }
  // Słowo wpisane przez użytkownika może być w dowolnym przypadku (albo w
  // mianowniku) — porównujemy oba warianty rdzenia.
  function queryForms(w) { var a = stemWith(w, ENDINGS), b = stemWith(w, ENDINGS_NOM); return a === b ? [a] : [a, b]; }
  // Rdzenie pasują, gdy są równe albo jeden jest początkiem drugiego, ale
  // różnią się najwyżej o 3 litery — bez tego „Tarnogór” (tarnogor)
  // dopasowywało się „na siłę” do „Tarnów” (tarn).
  function stemsMatch(a, b) {
    if (a === b) return true;
    var n = Math.min(a.length, b.length);
    if (n < 3 || Math.abs(a.length - b.length) > 3) return false;
    return a.indexOf(b) === 0 || b.indexOf(a) === 0;
  }

  // ---------- słownik stacji ----------
  var stations = null, stationsPromise = null;
  function loadStations() {
    if (stations) return Promise.resolve(stations);
    if (!stationsPromise) {
      stationsPromise = fetch("/data/stations-pl.json").then(function (r) { return r.json(); }).then(function (d) {
        stations = (d.stations || []).map(function (s) {
          var words = fold(s[1]).split(" ").filter(Boolean);
          // Drugi wariant rdzenia dla „-iec” (Lubliniec → Lublińca: lublinc).
          var forms = words.map(function (w) { var st = [stemWith(w, ENDINGS_NOM)]; if (/iec$/.test(w)) st.push(w.slice(0, -3) + "c"); return st; });
          return { id: s[0], name: s[1], words: words, stems: forms.map(function (f) { return f[0]; }), forms: forms };
        });
        return stations;
      });
    }
    return stationsPromise;
  }

  // ---------- przystanki ZTM GZM, moje miejsca, adresy (planer 🚆🚌) ----------
  // Dla wszystkich od v5.48. Lista nazw przystanków (ok. 80 KB, /api/gzm-data/stop-names.json)
  // ładuje się dopiero po pytaniu; gdy jej jeszcze nie ma — nazwy z dzisiejszego pliku sieci.
  function gzChatOn() { return true; }
  // TEST: „w Tarnowskich Górach” po adresie — tylko profil autora, dla wszystkich od 3.11.2026 14:30
  function cityFixOn() { return true; }   // dla wszystkich od v5.56 (3.11.2026)

  var gzStops = null, gzStopsP = null, krkNames = {};
  function by184() { /* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ return true; }
  // widok miasta dla wyszukiwania: przystanek krakowski/MLD z obu stron albo ze stacją → Kraków; z przystankiem GZM, adresem, domem → oba miasta
  function cityOf184(a, b) {
    var cx = cityList().filter(function (c) { return areaOf(a) === c || areaOf(b) === c; })[0];
    if (cx) return cx;   // miejsce u innego organizatora → planer ładuje widok „GZM + miasto”
    var k = function (x) { return areaOf(x) === "krk"; };
    if (!k(a) && !k(b)) return null;
    var o = k(a) ? b : a; return k(o) || !o.gzm ? "krk" : "mix";
  }
  // „z przystanku do przystanku” — model AI zna tylko stacje, więc takie zdanie od razu do reguł
  function stops184(text) {
    var p = parse(text); if (!p.from || !p.to) return false;
    var kind = function (x) { var m = matchStation(x); if (m.exact) return 1; var s = matchStop(x); return s.exact ? 2 : m.options ? 1 : s.options ? 2 : 0; };
    var a = kind(p.from), b = kind(p.to); return !!(a && b && (a === 2 || b === 2));
  }
  function loadStops() {
    if (!gzChatOn()) return Promise.resolve(null);
    var j1 = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    if (!gzStopsP) gzStopsP = j1("/api/gzm-data/stop-names.json").then(function (d) {
      if (d && d.names) return d;
      return j1("/api/gzm-data/network/" + iso(today()) + ".json").then(function (n) { return n && n.names ? { names: n.names.filter(function (x, i, a) { return a.indexOf(x) === i; }) } : null; });
    }).then(function (d) {
      // TODO 184 (9.12, profil autora): także przystanki Krakowa i MLD (city: "krk"); nazwa znana z GZM zostaje przy GZM
      if (!by184()) return d;
      return j1("/api/gzm-data/mlp/stop-names.json").then(function (m) { return m && m.names ? m : j1("/api/gzm-data/krk/stop-names.json"); }).then(function (m) {
        var g = (d && d.names) || [], has = {}; g.forEach(function (n) { has[n] = 1; });
        krkNames = {}; var add = ((m && m.names) || []).filter(function (n) { return !has[n]; }); add.forEach(function (n) { krkNames[n] = 1; });
        return { names: g.concat(add) };
      });
    }).then(function (d) {
      gzStops = ((d && d.names) || []).map(function (n) {
        var words = fold(n).split(" ").filter(Boolean);
        // ruchome „e”: Dworzec → Dworca, Kościelec → Kościelca, Wieniec → Wieńca
        return { name: n, forms: words.map(function (w) { var v = [stemWith(w, ENDINGS_NOM)]; if (/rzec$/.test(w)) v.push(w.slice(0, -4) + "rc"); else if (/iec$/.test(w)) v.push(w.slice(0, -3) + "c"); else if (/ec$/.test(w)) v.push(w.slice(0, -2) + "c"); if (/ek$/.test(w)) v.push(w.slice(0, -2) + "k"); return v; }) };
      });
      return gzStops;
    }).catch(function () { gzStops = []; return gzStops; });
    return gzStopsP;
  }
  function matchStop(phrase) {
    if (!gzStops || !gzStops.length) return { none: true };
    var q = fold(phrase).split(" ").filter(Boolean).map(queryForms);
    if (!q.length) return { none: true };
    var hits = [], kq = /^krak[a-z]+ ./.test(fold(phrase)) ? q.slice(1) : null, q0 = q;   // „Kraków Rondo Mogilskie” → przystanek „Rondo Mogilskie” w Krakowie
    gzStops.forEach(function (s) {
      q = kq && krkNames[s.name] && !/^krak/i.test(s.name) ? kq : q0;
      if (!q.every(function (qs) { return s.forms.some(function (fs) { return fs.some(function (x) { return qs.some(function (a) { return stemsMatch(a, x); }); }); }); })) return;
      var eq = s.forms.filter(function (fs) { return q.some(function (qs) { return fs.some(function (x) { return qs.indexOf(x) >= 0; }); }); }).length;
      hits.push({ s: s, full: eq === s.forms.length && q.length === s.forms.length, eq: eq, extra: s.forms.length - q.length });
    });
    if (!hits.length) return { none: true };
    var full = hits.filter(function (h) { return h.full; });
    if (full.length === 1) return { exact: full[0].s };
    if (hits.length === 1) return { exact: hits[0].s };
    hits.sort(function (a, b) { return (b.full - a.full) || (b.eq - a.eq) || (a.extra - b.extra) || a.s.name.localeCompare(b.s.name, "pl"); });
    return { options: hits.slice(0, 6).map(function (h) { return h.s; }), full: full.map(function (h) { return h.s; }), more: hits.length > 6 };
  }
  var PLACE_LABEL = { dom: "🏠 Dom", praca: "🏢 Praca", gps: "📍 Moja lokalizacja" };
  function myPlaces() { try { return JSON.parse(localStorage.getItem("gzmPlacesV1") || "{}") || {}; } catch (e) { return {}; } }
  function placeOf(phrase) {
    var x = fold(phrase).replace(/^(moj\w*|naszego|nasz\w*) /, "");
    var k = /^(dom|domu|domem|chaty|chata)$/.test(x) ? "dom" : /^(praca|pracy|prace|robota|roboty|roboty|biuro|biura)$/.test(x) ? "praca" :
      /^(lokalizacja|lokalizacji|stad|tu|tutaj|tu jestem|miejsca w ktorym jestem)$/.test(x) ? "gps" : null;
    if (!k) return null;
    return { gzm: true, place: k, name: PLACE_LABEL[k], unset: k !== "gps" && !myPlaces()[k] };
  }
  // Wyraźny adres w odpowiedzi: kod pocztowy, „ul.”, przecinek z numerem albo „Słowo 12a”
  function addrLike(t) {
    return /\b\d{2}-\d{3}\b/.test(t) || /(^|\s)(ul|al|pl|os)\./i.test(t) || (/,/.test(t) && /\d/.test(t)) ||
      /[A-Za-zżźćńółęąśŻŹĆŃÓŁĘĄŚ]{3,}\s+\d{1,3}[a-zA-Z]?(\s|,|$)/.test(t);
  }
  function cleanAddr(t) { return String(t).replace(/\b\d{2}-\d{3}\b/g, " ").replace(/\s+,/g, ",").replace(/(,\s*)+/g, ", ").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, ""); }
  var ADDR_HELP = "📍 Adres wpisz tak: ulica, numer domu i miasto — np. „Opolska 5, Tarnowskie Góry”, a w zdaniu: „z Opolskiej 5 w Tarnowskich Górach do Hercena 1 w Katowicach”. Kod pocztowy możesz pominąć. Gdy adresu nie znajdę, w planerze 🚆🚌 → „Moje miejsca” ustaw punkt 🗺️ na mapie i zapisz go jako 🏠 Dom albo 🏢 Pracę.";
  // ---------- kompletność adresu: ulica + numer + miejscowość ----------
  var townSet = null;
  function towns() {
    if (townSet) return townSet;
    townSet = {};
    var add = function (n) { var w = fold(n).split(" ").filter(Boolean); if (w[0] && w[0].length >= 3) townSet[w[0]] = 1; if (w.length >= 2) townSet[w[0] + " " + w[1]] = 1; };
    (stations || []).forEach(function (x) { add(x.name); });
    (gzStops || []).forEach(function (x) { add(x.name); });
    return townSet;
  }
  // { street, num, town } — części rozpoznane w tekście adresu
  function addrParts(t) {
    var raw = String(t).replace(/(^|\s)(ul|al|pl|os)\.\s*/gi, " ").trim();
    var parts = raw.split(",").map(function (x) { return x.trim(); }).filter(Boolean);
    var words = parts.join(" ").split(/\s+/).filter(Boolean);
    // numer domu: liczba (z literą) NIE przed słowem z wielkiej litery („1 Maja”, „3 Maja”, „11 Listopada” to ulice)
    var num = null;
    words.forEach(function (w, i) { if (/^\d{1,3}[a-zA-Z]?(\/\d{1,3})?$/.test(w) && !(i + 1 < words.length && /^[A-ZŁŚŻŹĆŃÓĘĄ]/.test(words[i + 1]) && i === 0)) num = w; });
    if (num == null && /^\d{1,3}[a-zA-Z]?$/.test(words[words.length - 1] || "")) num = words[words.length - 1];
    // miejscowość: część po przecinku albo znana nazwa miejscowości na początku / końcu
    var town = null, T = towns(), fw = words.map(function (w) { return fold(w); });
    if (parts.length >= 2) town = parts[parts.length - 1];
    else {
      for (var n = 2; n >= 1 && !town; n--) {
        if (fw.length > n && T[fw.slice(-n).join(" ")]) town = words.slice(-n).join(" ");
        else if (fw.length > n && T[fw.slice(0, n).join(" ")]) town = words.slice(0, n).join(" ");
      }
    }
    var street = words.filter(function (w) { return w !== num && !(town && town.split(/\s+/).indexOf(w) >= 0); }).join(" ").replace(/,/g, "").trim();
    return { street: street, num: num, town: town };
  }
  // ===== TODO 98 (27.11, profil autora): miejsca po NAZWIE — „Castorama Tychy”, „Galeria Katowicka”, „szpital w Bytomiu”.
  // Wyszukiwarka OpenStreetMap (Nominatim, ta sama co dla adresów; obszar wszystkich organizatorów), najwyżej kilka zapytań na rozmowę.
  // Znalezione miejsce staje się adresem (ulica + numer + miasto), więc dalej liczy się jak każdy adres.
  var poiCache = {}, lastUserText = "";
  // miasto podane przy nazwie miejsca: „Castoramy w Tychach” albo — gdy zdanie ucięło — „w Tychach” zaraz po nazwie w całej wypowiedzi
  function townAfter(phrase) {
    var t = String(phrase).replace(/[?!.]/g, " ").replace(/\s+/g, " ").trim();
    var m = t.match(/^(.+?)\s+(?:w|we|na|przy)\s+(.+)$/i), townPh = m ? m[2] : null;
    if (!townPh && lastUserText) {
      var low = fold(lastUserText), at = low.indexOf(fold(t));
      if (at >= 0) { var mm = low.slice(at + fold(t).length).match(/^\s+(?:w|we)\s+([a-z ]+?)(?=\s+(?:o|jutro|dzis|teraz|przez|na|z|do)\b|$)/); if (mm) townPh = mm[1]; }
    }
    if (!townPh || !stations) return null;
    var ms = matchStation(townPh);
    return ms && ms.exact ? ms.exact.name.split(" ").slice(0, /Góry|Śląsk|Górnicza|Wielkie|Mazowiecki/.test(ms.exact.name) ? 2 : 1).join(" ") : null;
  }
  // 2.12 (test autora: „Mc'Donalds w Szarleju”): nazwy sieci w zapisie z mapy + miejscownik → mianownik dla dowolnej
  // miejscowości/dzielnicy (nie tylko stacji): Szarleju → Szarlej, Bytomiu → Bytom, Tychach → Tychy, Krakowie → Kraków.
  var BRANDS = [[/\bm[ac]*'?\s*donald'?s?\b/gi, "McDonald's"], [/\bk\.?\s?f\.?\s?c\b/gi, "KFC"], [/\bleroy\s*merlin\w*/gi, "Leroy Merlin"], [/\bburger\s*king\w*/gi, "Burger King"]];
  function brandFix(x) { BRANDS.forEach(function (b) { x = x.replace(b[0], b[1]); }); return x; }
  function placeNom(w) {
    return String(w).trim().split(/\s+/).map(function (x) {
      return x.replace(/owie$/i, "ów").replace(/icach$/i, "ice").replace(/ach$/i, "y").replace(/([^aeiouyąęó])iu$/i, "$1").replace(/([^aeiouyąęó])u$/i, "$1").replace(/ie$/i, "a");
    }).join(" ");
  }
  // „… do Mc'Donalds w Szarleju” — rozbiór zdania ucina „w Szarleju”; odzyskujemy miejscowość z całej wypowiedzi (dowolną, nie tylko stację)
  function placeAfter(raw) {
    if (!lastUserText) return null;
    // model AI podaje nazwę już poprawioną („McDonald's”), a pasażer pisał „Mc'Donalds” — porównujemy po brandFix
    var L = brandFix(lastUserText), r2 = brandFix(raw);
    // fold() usuwa apostrofy i spacje (zmienia długość) — tu potrzebne pozycje w oryginale, więc prostsze ujednolicenie
    var lf = function (x) { return String(x).toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, ""); };
    var at = lf(L).indexOf(lf(r2)); if (at < 0) return null;
    var rest = L.slice(at + r2.length), fr = lf(rest);
    var mm = fr.match(/^\s+(?:w|we)\s+([a-z -]+?)(?=\s+(?:o|jutro|dzis|teraz|przez|na|z|do|od|po|okolo)\b|[,.?!]|$)/);
    if (!mm) return null;
    var st0 = fr.indexOf(mm[1], 1);
    return placeNom(rest.slice(st0, st0 + mm[1].length));
  }
  function poiVariants(phrase) {
    var raw = String(phrase).replace(/[?!.]/g, " ").replace(/\s+/g, " ").trim(), t = brandFix(raw), out = [t];
    // „Castoramy w Tychach” → miasto z listy stacji w mianowniku („Tychy”), nazwa miejsca w mianowniku („Castorama”)
    var m = t.match(/^(.+?)\s+(?:w|we|na|przy)\s+(.+)$/i), poi = m ? m[1] : t, town = townAfter(raw);
    var nom = poi.replace(/([A-Za-zżźćńółęąśŻŹĆŃÓŁĘĄŚ]{3,}?)(owej|skiej|ckiej|nej|iej|ii|y)(?=\s|$)/g, function (m0, a, e) { return a + ({ owej: "owa", skiej: "ska", ckiej: "cka", nej: "na", iej: "a", ii: "ia", y: "a" })[e]; });
    var guess = m ? placeNom(m[2]) : placeAfter(raw), first = [];
    if (town) { first.push(nom + " " + town); first.push(poi + " " + town); }
    if (guess && (!town || fold(guess) !== fold(town))) first.push(nom + " " + guess);
    // forma z „w …” (miejscownik) w Nominatim nic nie znajduje — warianty z mianownikiem najpierw, surowa fraza na końcu
    out = first.concat(out);
    if (nom !== poi) out.push(nom);
    return out.filter(function (x, i) { return x && out.indexOf(x) === i; }).slice(0, 3);
  }
  // 26.12: miejsca po nazwie u WSZYSTKICH organizatorów — GZM, Kraków z Małopolską i spis miasta.js (nowe miasto wchodzi samo).
  // Kod obszaru: "gzm" | "krk" | kod z miasta.js | null (poza obsługą).
  function cityList() { return window.Miasta ? Miasta.list() : []; }
  // kwadraty dostępu do adresów (miasta.js): [zachód, południe, wschód, północ]; Nominatim chce „lewo,góra,prawo,dół”
  function squares() { return window.Miasta ? Miasta.areas() : { gzm: [18.35, 49.98, 19.53, 50.61] }; }
  function viewbox(q) { return [q[0], q[3], q[2], q[1]].join(","); }
  function searchBox() {
    var A = squares(), l = Object.keys(A).map(function (k) { return A[k]; }), m = function (f, i) { return f.apply(null, l.map(function (q) { return q[i]; })); };
    return viewbox([m(Math.min, 0), m(Math.min, 1), m(Math.max, 2), m(Math.max, 3)]);
  }
  function areaBox(k) { return viewbox(squares()[k] || squares().gzm); }
  // w którym kwadracie leży punkt (null = komunikacja tam nie dojeżdża); przy nakładaniu wygrywa mniejszy (miasto przed regionem)
  function areaAt(lat, lon) {
    var A = squares(), size = function (k) { return (A[k][2] - A[k][0]) * (A[k][3] - A[k][1]); };
    return Object.keys(A).filter(function (k) { return lon >= A[k][0] && lon <= A[k][2] && lat >= A[k][1] && lat <= A[k][3]; })
      .sort(function (a, b) { return size(a) - size(b); })[0] || null;
  }
  // obszar strony podróży: z mapy, z przystanku krakowskiego albo z miasta wpisanego w adresie („…, Wrocław”)
  function areaOf(x) {
    if (!x || !x.gzm) return null;
    if (x.area) return x.area;
    if (!x.addr && !x.place && krkNames[x.name]) return "krk";
    if (!x.addr) return null;
    var town = fold(x.name.split(",").pop()).trim();
    return /^krakow$/.test(town) ? "krk" : cityList().filter(function (k) { return fold(Miasta.get(k).n) === town; })[0] || null;
  }
  // kolejność wyników: miasto z wypowiedzi, obszar drugiej strony podróży, GZM, Kraków, reszta
  function areaPref(kind) {
    var said = " " + fold(lastUserText) + " ", pref = [];
    cityList().forEach(function (k) { var n = fold(Miasta.get(k).n); if (said.indexOf(" " + n.slice(0, Math.min(5, n.length - 1))) >= 0) pref.push(k); });   // „w Opolu” → „opol”
    if (/ krakow/.test(said)) pref.push("krk");
    var other = areaOf(st[kind === "from" ? "to" : "from"]);
    if (other) pref.push(other);
    return pref.concat(["gzm", "krk"]);
  }
  function byArea(list, kind) {
    var pref = areaPref(kind), rank = function (x) { var i = pref.indexOf(x.area); return i < 0 ? pref.length : i; };
    return list.slice().sort(function (a, b) { return rank(a) - rank(b); });
  }
  function poiSearch(phrase, near) {
    var key = near + "|" + fold(phrase); if (poiCache[key]) return Promise.resolve(poiCache[key]);
    var vars = poiVariants(phrase), i = 0;
    var one = function (q, box) {
      var p = new URLSearchParams({ format: "jsonv2", q: q, addressdetails: "1", countrycodes: "pl", viewbox: box || searchBox(), bounded: "1", limit: "40", "accept-language": "pl" });
      return fetch("https://nominatim.openstreetmap.org/search?" + p.toString(), { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    };
    var step = function () {
      if (i >= vars.length) return Promise.resolve([]);
      var q = vars[i++];
      return one(q).then(function (all) {
        // pełny limit („Castorama” bez miasta) — część sklepów z okolicy mogła wypaść, więc jeszcze raz sam najbliższy obszar (≤1 zapytanie/s)
        if (!Array.isArray(all) || all.length < 40) return all;
        return new Promise(function (r) { setTimeout(r, 1100); }).then(function () { return one(q, areaBox(near)); }).then(function (n) { return (Array.isArray(n) ? n : []).concat(all); });
      }).then(function (list) {
        list = (Array.isArray(list) ? list : []).map(function (x) {
          var a = x.address || {}, town = a.city || a.town || a.village || a.municipality || "", road = a.road || a.pedestrian || a.square || "";
          var area = areaAt(+x.lat, +x.lon);
          if (!town || !road || !area) return null;
          var poiName = x.name || (x.display_name || "").split(",")[0] || "";
          return { poi: poiName, addr: road + (a.house_number ? " " + a.house_number : "") + ", " + town, hasNum: !!a.house_number, area: area };
        }).filter(Boolean);
        var seen = {}; list = list.filter(function (x) { var k = fold(x.addr); if (seen[k]) return false; seen[k] = 1; return true; });
        return list.length ? list : step();
      });
    };
    return step().then(function (l) { poiCache[key] = l; return l; });
  }
  function poiLooks(phrase) { return /* TODO 98: dla wszystkich od 2.12 (decyzja autora po teście) */ !/\b\d{1,3}[a-zA-Z]?\b/.test(phrase) && !/\b\d{2}-\d{3}\b/.test(phrase) && fold(phrase).length >= 3; }
  // Szuka miejsca; gdy są wyniki — przyciski „📍 Castorama — Towarowa 2, Tychy”; gdy nie — fallback() (dotychczasowe zachowanie).
  function poiOffer(kind, phrase, fallback) {
    var w = addMsg("🔎 Szukam „" + phrase + "” na mapie…", "bot", true); w.classList.add("ca-wait");
    poiSearch(phrase, areaPref(kind)[0]).then(function (list) {
      w.remove();
      if (!list.length) return fallback();
      st.pending = { kind: kind };
      addMsg(list.length === 1 ? "📍 Znalazłem na mapie — o to miejsce chodzi" + (kind === "from" ? " (skąd)" : " (dokąd)") + "?" : "📍 Znalazłem na mapie kilka miejsc — które" + (kind === "from" ? " (skąd)" : " (dokąd)") + "?", "bot");
      var o = byArea(list, kind).slice(0, 5).map(function (x) { return { label: "📍 " + (x.poi && fold(x.addr).indexOf(fold(x.poi)) < 0 ? x.poi + " — " : "") + x.addr, primary: list.length === 1, onClick: function () {
        addMsg((x.poi ? x.poi + " — " : "") + x.addr, "user");
        st[kind] = { gzm: true, addr: true, name: x.addr, poi: x.poi || null, area: x.area }; st.pending = null;
        addMsg("📍 Cel ustalony: " + (x.poi ? x.poi + ", " : "") + x.addr + " — liczę dojazd do tego adresu.", "bot");
        next();
      } }; });
      o.push({ label: "✏️ Nie to — wpiszę adres", onClick: function () { addMsg("Nie to — wpiszę adres", "user"); st.pending = { kind: kind }; addMsg(ADDR_HELP, "bot"); if (inputEl) inputEl.focus(); } });
      addOptions(o);
    }).catch(function () { w.remove(); fallback(); });
  }
  // Ustawia adres jako początek/cel albo — gdy czegoś brakuje — dopytuje. true = gotowe.
  function setAddr(kind, phrase) {
    // TODO 98: „adres” bez numeru domu to często nazwa miejsca („Castorama Tychy”) — najpierw mapa, potem dopytanie o ulicę/numer
    if (poiLooks(phrase) && !/bez numeru/i.test(phrase) && !(st.pending && st.pending.kind === "addrfix")) {
      poiOffer(kind, cleanAddr(phrase), function () { if (setAddrCore(kind, phrase)) next(); });
      return false;
    }
    return setAddrCore(kind, phrase);
  }
  function setAddrCore(kind, phrase) {
    var name = cleanAddr(phrase), p = addrParts(name);
    // „Kopienica 5” (wieś bez ulic) też jest kompletnym adresem
    if (!cityFixOn() || (p.num && p.town) || /bez numeru/i.test(name) && p.town) {
      st[kind] = { gzm: true, addr: true, name: name.replace(/\s*\(?bez numeru\)?/i, "") }; st.pending = null;
      addMsg("📍 „" + st[kind].name + "” traktuję jako adres — przy wyszukiwaniu znajdę go na mapie.", "bot");
      return true;
    }
    var side = kind === "from" ? " (skąd)" : " (dokąd)";
    if (!p.street && !p.num) {
      st.pending = { kind: "addrfix", side: kind, base: name, need: "street" };
      addMsg("📍 Brakuje mi nazwy ulicy w adresie „" + name + "”" + side + ". Napisz ulicę z numerem, np. „Opolska 5”.", "bot");
      return false;
    }
    if (!p.town) {
      st.pending = { kind: "addrfix", side: kind, base: name, need: "town" };
      addMsg("📍 W jakiej miejscowości jest „" + name + "”" + side + "? Kliknij albo wpisz.", "bot");
      var other = st[kind === "from" ? "to" : "from"], seen = {}, chips = [];
      var addChip = function (tn) { if (!tn || seen[fold(tn)] || chips.length >= 5) return; seen[fold(tn)] = 1; chips.push(tn); };
      if (other && other.name && !other.place) { var op = other.addr ? addrParts(other.name).town : other.name.split(" ").slice(0, other.name.indexOf("Góry") > 0 || other.name.indexOf("Śląsk") > 0 ? 2 : 1).join(" "); addChip(op); }
      myStations().forEach(function (x) { addChip(x.name.split(" ").slice(0, /Góry|Śląsk|Górnicza|Wielkie|Mazowiecki/.test(x.name) ? 2 : 1).join(" ")); });
      addOptions(chips.map(function (tn) { return { label: tn, onClick: function () { addMsg(tn, "user"); fixAddr(tn); } }; }));
      return false;
    }
    st.pending = { kind: "addrfix", side: kind, base: name, need: "num", parts: p };
    addMsg("📍 Jaki numer domu przy „" + p.street + "” (" + p.town + ")" + side + "? Wpisz numer albo kliknij „Bez numeru” — wtedy szukam samej ulicy.", "bot");
    addOptions([{ label: "Bez numeru", onClick: function () { addMsg("Bez numeru", "user"); fixAddr("bez numeru"); } }]);
    return false;
  }
  // odpowiedź na dopytanie o brakującą część adresu
  function fixAddr(text) {
    var pd = st.pending; if (!pd || pd.kind !== "addrfix") return;
    var t = String(text).trim(), nm;
    if (pd.need === "town") {
      var mt = stations ? matchStation(t) : { none: true };
      var town = mt.exact ? mt.exact.name.split(" ").slice(0, /Góry|Śląsk|Górnicza|Wielkie|Mazowiecki/.test(mt.exact.name) ? 2 : 1).join(" ") : t.replace(/^(w|we)\s+/i, "");
      nm = pd.base + ", " + town;
    } else if (pd.need === "num") {
      if (/bez numeru/i.test(t)) nm = pd.base + " (bez numeru)";
      else { var mnum = t.match(/\d{1,3}[a-zA-Z]?(\/\d{1,3})?/); if (!mnum) { addMsg("Nie widzę numeru. Wpisz np. „5” albo „12a” — albo kliknij „Bez numeru”.", "bot"); return; } nm = pd.parts.street + " " + mnum[0] + ", " + pd.parts.town; }
    } else nm = t + (addrParts(pd.base).town ? ", " + addrParts(pd.base).town : "");
    if (setAddr(pd.side, nm)) next();
  }
  function looksAddr(phrase) { return /(^|\s)(ul|al|pl|os)\.|(^|\s)(ulica|ulicy|ulice|aleja|alei|plac|placu|osiedle)(\s|$)|\d/i.test(phrase); }
  function same(a, b) { return !!(a && b) && (a.id && b.id ? a.id === b.id : fold(a.name) === fold(b.name)); }
  function gzMode() { return !!((st.from && st.from.gzm) || (st.to && st.to.gzm)); }

  // Dopasowanie frazy (w dowolnej odmianie) do stacji. Zwraca:
  // {exact: stacja} — jedna pewna; {options: [..]} — kilka, trzeba dopytać;
  // {none: true} — nic.
  // Dopasowanie frazy (w dowolnej odmianie) do stacji. Pewna („exact”) jest
  // tylko stacja, której KAŻDE słowo nazwy ma w frazie dokładnie ten sam
  // rdzeń — dopasowanie „po początku słowa” wystarcza jedynie do pokazania
  // stacji na liście do wyboru. Zwraca {exact} | {options, more} | {none}.
  function matchStation(phrase) {
    var q = fold(phrase).split(" ").filter(Boolean).map(queryForms);
    if (!q.length || !stations) return { none: true };
    function pre(qf, x) { return qf.some(function (a) { return stemsMatch(a, x); }); }
    function eq(qf, x) { return qf.indexOf(x) >= 0; }
    var hits = [];
    stations.forEach(function (s) {
      var ok = q.every(function (qs) {
        return s.forms.some(function (fs) { return fs.some(function (x) { return pre(qs, x); }); });
      });
      if (!ok) return;
      var eqCovered = s.forms.filter(function (fs) { return q.some(function (qs) { return fs.some(function (x) { return eq(qs, x); }); }); }).length;
      var anyCovered = s.forms.filter(function (fs) { return q.some(function (qs) { return fs.some(function (x) { return pre(qs, x); }); }); }).length;
      var first = q.some(function (qs) { return s.forms[0].some(function (x) { return pre(qs, x); }); });
      // Dzielnica bez miasta („Załęże”, „Płaszowa”): fraza pokrywa DOKŁADNIE
      // wszystkie człony nazwy poza pierwszym (miastem) i nie dotyka miasta.
      // (Miasto może mieć kilka członów: „Dąbrowa Górnicza Gołonóg”.)
      var district = false;
      for (var dk = 1; dk < s.forms.length && !district; dk++) {
        var rest = s.forms.slice(dk), head = s.forms.slice(0, dk);
        district = q.length === rest.length &&
          rest.every(function (fs) { return q.some(function (qs) { return fs.some(function (x) { return eq(qs, x); }); }); }) &&
          !head.some(function (fs) { return q.some(function (qs) { return fs.some(function (x) { return pre(qs, x); }); }); });
      }
      hits.push({ s: s, fullEq: eqCovered === s.forms.length, eq: eqCovered, extra: s.forms.length - anyCovered, first: first, district: district });
    });
    if (!hits.length) return { none: true };
    var exact = hits.filter(function (h) { return h.fullEq; });
    if (exact.length === 1) return { exact: exact[0].s };
    // Jedna jedyna stacja z tą dzielnicą i żadna stacja nie zaczyna się tym
    // słowem („Płaszów” → Kraków Płaszów) — to jest pewne.
    var districts = hits.filter(function (h) { return h.district; });
    if (!exact.length && districts.length === 1 && !hits.some(function (h) { return h.first; })) return { exact: districts[0].s };
    var pool = hits.slice();
    // Nazwa miasta na początku nazwy stacji („Warszawa Centralna”) ma
    // pierwszeństwo — przymiotnikowe odmiany („Łódź Warszawska”) odpadają,
    // jeśli są takie stacje.
    // Dzielnice zostają obok (np. „Ligoty” → Ligota Toszecka i Katowice Ligota).
    if (pool.some(function (h) { return h.first; })) pool = pool.filter(function (h) { return h.first || h.district; });
    var mineRank = stationRank();
    pool.sort(function (a, b) {
      var ma = /glown|centraln/.test(a.s.words.join(" ")) ? 0 : 1, mb = /glown|centraln/.test(b.s.words.join(" ")) ? 0 : 1;
      return (b.fullEq - a.fullEq) || (b.district - a.district) || (b.eq - a.eq) || ma - mb || mineRank(a.s) - mineRank(b.s) || cityN(b.s) - cityN(a.s) || a.extra - b.extra || a.s.name.localeCompare(b.s.name, "pl");
    });
    return { options: pool.slice(0, 6).map(function (h) { return h.s; }), more: pool.length > 6 };
  }

  // Podobne nazwy przy literówce („Tarnogór”) — podobieństwo par liter
  // (Dice). Tylko PODPOWIEDŹ do kliknięcia, nigdy automatyczne dopasowanie.
  function bigrams(x) { var out = {}; for (var i = 0; i < x.length - 1; i++) { var b = x.slice(i, i + 2); out[b] = (out[b] || 0) + 1; } return out; }
  function dice(a, b) {
    var A = bigrams(a), B = bigrams(b), inter = 0, na = 0, nb = 0, k;
    for (k in A) { na += A[k]; if (B[k]) inter += Math.min(A[k], B[k]); }
    for (k in B) nb += B[k];
    return na + nb ? (2 * inter) / (na + nb) : 0;
  }
  function similarStations(phrase, limit) {
    var q = fold(phrase).replace(/ /g, "");
    if (q.length < 3 || !stations) return [];
    return stations.map(function (s) {
      var n = s.words.join("");
      return { s: s, score: Math.max(dice(q, n), dice(q, s.words[0] || "")) };
    }).filter(function (x) { return x.score >= 0.45; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, limit || 6).map(function (x) { return x.s; });
  }
  // Stacje użytkownika (ulubione + ostatnio szukane z tablicy) — do szybkiego wyboru.
  function myStations() {
    var names = [];
    ["plkFavoriteStations", "plkStationHistory"].forEach(function (k) {
      try { var v = JSON.parse(localStorage.getItem(k)); if (Array.isArray(v)) v.forEach(function (n) { if (typeof n === "string" && names.indexOf(n) < 0) names.push(n); }); } catch (e) {}
    });
    if (!stations) return [];
    var byName = {};
    stations.forEach(function (s) { byName[fold(s.name)] = s; });
    return names.map(function (n) { return byName[fold(n)]; }).filter(Boolean).slice(0, 6);
  }
  function stationChips(kind, list, extraLabel) {
    var opts = list.map(function (s) { return { label: s.name, onClick: function () { addMsg(s.name, "user"); st[kind] = s; st.pending = null; next(); } }; });
    opts.push({ label: extraLabel || "✏️ Wpiszę sam", onClick: function () { addMsg(extraLabel || "Wpiszę sam", "user"); st.pending = { kind: kind }; addMsg("Wpisz nazwę stacji.", "bot"); if (inputEl) inputEl.focus(); } });
    addOptions(opts);
  }
  function askStation(kind, question) {
    st.pending = { kind: kind };
    addMsg(question, "bot");
    var mine = myStations().filter(function (s) { return !(st.from && kind === "to" && same(s, st.from)); });
    if (kind === "from" && st.prevFrom) mine = [st.prevFrom].concat(mine.filter(function (s) { return !same(s, st.prevFrom); })).slice(0, 6);
    if (gzChatOn() && kind !== "via") {
      var pl = myPlaces(), pk = ["dom", "praca"].filter(function (k) { return pl[k]; }).concat(kind === "from" ? ["gps"] : []);
      mine = pk.map(function (k) { return { gzm: true, place: k, name: PLACE_LABEL[k] }; }).filter(function (p) { return !(kind === "to" && same(p, st.from)); }).concat(mine);
    }
    if (mine.length) stationChips(kind, mine);
  }
  function askTime(question, withTomorrow) {
    st.pending = { kind: "time" };
    addMsg(question, "bot");
    var opts = [{ label: "Teraz", onClick: function () { addMsg("Teraz", "user"); st.time = null; if (!withTomorrow) st.date = null; st.pending = null; next(); } }];
    ["06:00", "07:00", "08:00", "12:00", "15:00", "16:00", "17:00", "18:00"].forEach(function (t) {
      opts.push({ label: t, onClick: function () { addMsg(t, "user"); st.time = t; st.pending = null; next(); } });
    });
    if (withTomorrow) ["07:00", "16:00"].forEach(function (t) {
      opts.push({ label: "Jutro " + t, onClick: function () { var d = today(); d.setDate(d.getDate() + 1); addMsg("Jutro " + t, "user"); st.date = iso(d); st.time = t; st.pending = null; next(); } });
    });
    opts.push({ label: "✏️ Inna godzina", onClick: function () { addMsg("Inna godzina", "user"); addMsg("Wpisz godzinę, np. „7:45”.", "bot"); if (inputEl) inputEl.focus(); } });
    addOptions(opts);
  }
  function askTransfer(question) {
    st.pending = { kind: "transfer" };
    addMsg(question, "bot");
    addOptions(TRANSFER_OPTIONS.map(function (n) { return { label: n + " min", onClick: function () { addMsg(n + " min", "user"); st.transfer = n; st.pending = null; next(); } }; }));
  }

  // ---------- przewoźnicy ----------
  var CARRIER_ALIASES = [
    [/\b(pkp\s+)?inter\s?city\b|\bic\b|\bintercity\w*/, "IC", "PKP Intercity"],
    [/\bkolej\w*\s+slask\w*|\bks\b/, "KS", "Koleje Śląskie"],
    [/\bpolregio\w*|\bprzewoz\w*\s+regional\w*|\bregio\b/, "PR", "POLREGIO"],
    [/\bregiojet\w*|\brj\b/, "RJ", "RegioJet"],
    [/\bleo\s*express\w*/, "LEO", "LEO Express"],
    [/\bkolej\w*\s+malopolsk\w*|\bkml\b/, "KMŁ", "Koleje Małopolskie"],
    [/\bkolej\w*\s+mazowieck\w*|\bkm\b/, "KM", "Koleje Mazowieckie"],
    [/\bkolej\w*\s+dolnoslask\w*|\bkd\b/, "KD", "Koleje Dolnośląskie"],
    [/\bkolej\w*\s+wielkopolsk\w*|\bkw\b/, "KW", "Koleje Wielkopolskie"],
    [/\blodzk\w*\s+kolej\w*|\blka\b/, "ŁKA", "Łódzka Kolej Aglomeracyjna"],
    [/\barriv\w*/, "AR", "Arriva"],
    [/\bskm\w*\s+trojmiast\w*|\bskmt\b/, "SKMT", "SKM Trójmiasto"],
    [/\bskm\b|\bszybk\w*\s+kolej\w*\s+miejsk\w*/, "SKM", "Szybka Kolej Miejska"],
    [/\bwkd\b|\bwarszawsk\w*\s+kolej\w*\s+dojazdow\w*/, "WKD", "WKD"]
  ];
  function matchCarrier(text) {
    var f = fold(text);
    for (var i = 0; i < CARRIER_ALIASES.length; i++) if (CARRIER_ALIASES[i][0].test(f)) return { code: CARRIER_ALIASES[i][1], name: CARRIER_ALIASES[i][2] };
    return null;
  }

  // ---------- daty i godziny ----------
  var TRANSFER_OPTIONS = [0, 3, 5, 10, 15, 20, 25, 30, 60, 90, 120];
  var WEEKDAYS = [["niedziel"], ["poniedzial"], ["wtor", "wtorek"], ["srod"], ["czwart"], ["piat"], ["sobot"]];
  var MONTHS = ["stycz", "lut", "marc", "kwie", "maj", "czerw", "lip", "sierp", "wrzes", "pazdziernik", "listopad", "grud"];
  function pad(n) { return String(n).padStart(2, "0"); }
  function iso(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function today() { var d = new Date(); d.setHours(12, 0, 0, 0); return d; }
  function plDate(isoStr) {
    var p = isoStr.split("-"); var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
  }

  // ---------- parser jednej wypowiedzi ----------
  // Zwraca {from, to, via, date, time, transfer, direct, exclude[], vague[]}
  // — tylko to, co faktycznie padło. Frazy stacji jako surowy tekst (do dopasowania).
  var MARKERS = /^(z|ze|od|do|przez|bez|o|około|okolo|ok|po|w|we|jutro|dzis|dzisiaj|pojutrze|rano|wieczorem|wieczor|poludniu|popoludniu|i|oraz|a|tylko|minut|minuty|min|przesiadk\w*|na|jak|chce|chcialbym|chcialabym|jechac|pojechac|dojechac|dojsc|dojde|dotrzec|isc|pojsc|dostac|sie|pociagiem|prosze|szukam|polaczenia|polaczenie|teraz|zaraz|najblizszym|najblizszy|pierwsz\w*|ostatni\w*|wpol|pol|polnocy|jade|jedziemy|jedzie|jedziesz|wracam|wracamy|kolacji|obiedzie|sniadaniu|pracy|szkole|najwczesniej\w*|najpozniej\w*|polaczen\w*|bezposredn\w*|kurs\w*|pociag\w*|godz\w*|potem|jakie|jaki|mam|mozna|czy)$/;
  // Godzina słowami (forma po „o/po/od/około”): „siedemnastej”, „wpół do
  // ósmej”, „dwudziestej pierwszej trzydzieści”, „północy”. Bez znacznika
  // („pierwsze połączenie”) to NIE jest godzina.
  var HOUR_WORDS = [
    ["dwudziest\\w* pierwsz", 21], ["dwudziest\\w* drug", 22], ["dwudziest\\w* trzec", 23], ["dwudziest\\w* czwart", 0],
    ["dwudziest", 20], ["dziewietnast", 19], ["osiemnast", 18], ["siedemnast", 17], ["szesnast", 16], ["pietnast", 15],
    ["czternast", 14], ["trzynast", 13], ["dwunast", 12], ["jedenast", 11], ["dziesiat", 10], ["dziewiat", 9],
    ["osm", 8], ["siodm", 7], ["szost", 6], ["piat", 5], ["czwart", 4], ["trzec", 3], ["drug", 2], ["pierwsz", 1],
    ["polnoc", 0], ["zerow", 0]
  ];
  var MIN_WORDS = [["czterdziesci piec", 45], ["piecdziesiat", 50], ["czterdziesci", 40], ["trzydziesci", 30],
    ["dwadziescia", 20], ["pietnascie", 15], ["dziesiec", 10], ["piec", 5], ["zero zero", 0]];
  function wordTime(f) {
    var MARK = " (?:o|po|od|okolo|ok|kolo)(?: godz\\w*)? ";
    var half = f.match(new RegExp(MARK + "w ?pol do (\\w+)"));
    if (half) {
      for (var j = 0; j < HOUR_WORDS.length; j++) {
        if (new RegExp("^" + HOUR_WORDS[j][0]).test(half[1])) return pad((HOUR_WORDS[j][1] + 23) % 24) + ":30";
      }
    }
    for (var i = 0; i < HOUR_WORDS.length; i++) {
      var m = f.match(new RegExp(MARK + HOUR_WORDS[i][0] + "\\w*(?: (\\w+(?: \\w+)?))?"));
      if (!m) continue;
      var min = 0, rest = (m[1] || "") + " ";
      for (var k = 0; k < MIN_WORDS.length; k++) {
        if (rest.indexOf(MIN_WORDS[k][0] + " ") === 0) { min = MIN_WORDS[k][1]; break; }
      }
      if (/^\d{2} /.test(rest) && +rest.slice(0, 2) <= 59) min = +rest.slice(0, 2);
      return pad(HOUR_WORDS[i][1]) + ":" + pad(min);
    }
    return null;
  }
  function parse(raw) {
    var r = { exclude: [], vague: [] };
    var text = " " + raw.replace(/[→–—]/g, " - ") + " ";
    var f = " " + fold(raw) + " ";

    // bez przesiadek / tylko bezpośrednie
    if (/ bez przesiad| bezposredni| tylko bezposredn/.test(f)) r.direct = true;
    // czas na przesiadkę
    var tm = f.match(/ (\d{1,3}) ?min\w*(?: na)? przesiad/) || f.match(/ przesiad\w*(?: \w+)?(?: co najmniej| minimum| min)? (\d{1,3}) ?min/);
    if (tm) r.transfer = Number(tm[1]);
    // wykluczeni przewoźnicy: „bez X” (poza „bez przesiadek”)
    var bez = f.split(/ bez /).slice(1);
    bez.forEach(function (chunk) {
      if (/^przesiad/.test(chunk)) return;
      var c = matchCarrier(chunk.split(/ (?:przez|do|z|ze|o|i|oraz|jutro|dzis|dzisiaj)( |$)/)[0]);
      if (c) r.exclude.push(c);
      else r.vague.push({ kind: "carrier", text: chunk.trim().split(" ").slice(0, 3).join(" ") });
    });
    // data
    if (/ (dzis|dzisiaj|teraz|zaraz) /.test(f)) r.date = iso(today());
    if (/ jutro /.test(f)) { var d1 = today(); d1.setDate(d1.getDate() + 1); r.date = iso(d1); }
    if (/ pojutrze /.test(f)) { var d2 = today(); d2.setDate(d2.getDate() + 2); r.date = iso(d2); }
    var wd = f.match(/ we? (niedziel\w*|poniedzial\w*|wtor\w*|srod\w*|czwart\w*|piat\w*|sobot\w*)/);
    if (wd) {
      var idx = WEEKDAYS.findIndex(function (arr) { return arr.some(function (p) { return wd[1].indexOf(p) === 0; }); });
      var d3 = today(); var delta = (idx - d3.getDay() + 7) % 7; d3.setDate(d3.getDate() + delta); r.date = iso(d3);
    }
    // „28.10” / „28.10.2026” — tylko z kropką (dwukropek to godzina) i z sensownym miesiącem
    var dm = raw.match(/\b(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\b/);
    if (dm && (+dm[2] < 1 || +dm[2] > 12 || +dm[1] < 1 || +dm[1] > 31)) dm = null;
    if (dm) {
      var y = dm[3] ? +dm[3] : today().getFullYear();
      var dd = new Date(y, +dm[2] - 1, +dm[1], 12);
      if (!dm[3] && dd < today()) dd.setFullYear(y + 1);
      if (dd.getDate() === +dm[1]) r.date = iso(dd);
    }
    var mn = f.match(/ (\d{1,2}) (stycz\w*|lut\w*|marc\w*|kwie\w*|maj\w*|czerw\w*|lip\w*|sierp\w*|wrzes\w*|pazdziernik\w*|listopad\w*|grud\w*)/);
    if (mn && cityFixOn()) {
      var aft = f.slice(mn.index + mn[0].length), bef = f.slice(0, mn.index + 1);
      if (/^ \d{1,3}[a-z]?( |$)/.test(aft) || /(^| )(z|ze|do|ul|al|pl|ulica|ulicy)\s*$/.test(bef)) mn = null;
    }
    if (mn) {
      var mi = MONTHS.findIndex(function (p) { return mn[2].indexOf(p) === 0; });
      var y2 = today().getFullYear(); var dd2 = new Date(y2, mi, +mn[1], 12);
      if (dd2 < today()) dd2.setFullYear(y2 + 1);
      r.date = iso(dd2);
    }
    // godzina: „o 7”, „o 7:30”, „od 16”, „po 16”, „7:30”
    var t1 = f.match(/ (?:o|od|po|okolo|ok) (?:godz\w* )?(\d{1,2})(?: (\d{2}))? /) || raw.match(/\b(\d{1,2}):(\d{2})\b/);
    var tw = wordTime(f);
    // TODO 184 (profil autora): „na 12:00”, „przyjazd na 12”, „muszę być o 8” — godzina przyjazdu
    if (by184()) {
      var END = "(?! ?(?:min|stycz|lut|marc|kwie|maj|czerw|lip|sierp|wrzes|pazdz|listop|grud))";
      var ta = f.match(new RegExp(" (?:przyjazd[a-z]*|byc|dotrzec|dojechac|zdazyc)(?: [a-z]+){0,5}? (?:na|o|do|przed)(?: godz[a-z]*)? ([0-9]{1,2})(?: ([0-9]{2}))?(?= )" + END)) ||
        f.match(new RegExp(" (?:na|przed) godz[a-z]* ([0-9]{1,2})(?: ([0-9]{2}))?(?= )")) || f.match(/ (?:na|przed) ([0-9]{1,2}) ([0-9]{2})(?= )/);
      if (ta && +ta[1] <= 23 && (!ta[2] || +ta[2] <= 59)) { t1 = ta; r.by = true; }
    }
    if (t1 && +t1[1] <= 23 && (!t1[2] || +t1[2] <= 59)) r.time = pad(+t1[1]) + ":" + pad(t1[2] ? +t1[2] : 0);
    else if (tw) r.time = tw;
    else if (/ (pierwsz\w*|najwczesniej\w*) /.test(f)) r.time = "00:00";
    // „po kolacji”, „o jakiejś” — wygląda na porę, ale jej nie rozumiemy: pytamy.
    else if (/ (?:o|po|okolo|ok|przed) (?!poludniu)[a-z]+(?:ej|ji|u) /.test(f) && !/ (?:o|po|od) (?:przesiad|bezposredn|tylko|jutr|dzis|pojutrz)/.test(f)) r.vague.push({ kind: "time" });
    else if (/ (rano|wieczorem|wieczor|po poludniu|popoludniu|w nocy|przed poludniem|ostatni\w*|najpozniej\w*) /.test(f)) r.vague.push({ kind: "time" });

    // stacje — frazy po „z/ze/od”, „do”, „przez”
    var tokens = text.replace(/[,;!?]/g, " ").split(/\s+/).filter(Boolean);
    // po którym słowie stał przecinek („Hercena 1, Katowice”) — żeby adres zachował zapis
    var commaAfter = {};
    (function () { var k = -1; text.replace(/[;!?]/g, " ").replace(/,/g, " , ").split(/\s+/).filter(Boolean).forEach(function (t) { if (t === ",") { if (k >= 0) commaAfter[k] = 1; } else k++; }); })();
    function phraseAfter(markerTest) {
      for (var i = 0; i < tokens.length; i++) {
        if (markerTest(fold(tokens[i]))) {
          var words = [];
          for (var j = i + 1; j < tokens.length && words.length < (gzChatOn() ? 7 : 5); j++) {
            var w = fold(tokens[j]);
            // numer domu / „3 Maja” — tylko w trybie przystanków i adresów, gdy dalej stoi słowo albo to adres
            // „do pracy”, „z domu” — moje miejsce (samo „pracy” jest na liście słów pomijanych: „po pracy”)
            if (gzChatOn() && !words.length && /^(pracy|domu|prace|praca|dom)$/.test(w) && !/^po$/.test(fold(tokens[i]))) { words.push(tokens[j]); break; }
            if (cityFixOn() && /^\d{2}-\d{3}$/.test(tokens[j])) { if (words.length && !/,$/.test(words[words.length - 1])) words[words.length - 1] += ","; continue; }
            var leadNum = cityFixOn() && !words.length && /^\d{1,2}$/.test(w) && tokens[j + 1] && /^[A-ZŁŚŻŹĆŃÓĘĄ]/.test(tokens[j + 1]) && !MARKERS.test(fold(tokens[j + 1]));
            var numOk = leadNum || gzChatOn() && /^\d{1,3}[a-z]?$/.test(w) && words.length && !/:/.test(tokens[j]) &&
              (words.some(function (x) { return /^(ul|al|pl|os|ulica|aleja)\.?$/i.test(x); }) || (tokens[j + 1] && /^[A-ZŁŚŻŹĆŃÓĘĄ]/.test(tokens[j + 1]) && !MARKERS.test(fold(tokens[j + 1]))) ||
              (cityFixOn() && ((tokens[j + 1] && /^(w|we)$/.test(fold(tokens[j + 1])) && tokens[j + 2] && /^[A-ZŁŚŻŹĆŃÓĘĄ]/.test(tokens[j + 2])) || !tokens[j + 1] || /^\d{2}-\d{3}$/.test(tokens[j + 1]))));
            if (!w || MARKERS.test(w) || (/^\d/.test(w) && !numOk) || /^(poniedzial|wtor|srod|czwart|piat|sobot|niedziel)/.test(w)) break;
            words.push(tokens[j] + (cityFixOn() && commaAfter[j] ? "," : ""));
          }
          if (cityFixOn() && words.length) words[words.length - 1] = words[words.length - 1].replace(/,$/, "");
          // adres + „w Tarnowskich Górach” / „we Wrocławiu” → „ul. Kościuszki 5, Tarnowskie Góry” (miasto w mianowniku ze słownika stacji)
          if (cityFixOn() && words.length && looksAddr(words.join(" ")) && tokens[j] && /^(w|we)$/.test(fold(tokens[j]))) {
            var cw = [];
            for (var k = j + 1; k < tokens.length && cw.length < 3; k++) {
              var x = fold(tokens[k]);
              if (!x || MARKERS.test(x) || /^d/.test(x) || /^(poniedzial|wtor|srod|czwart|piat|sobot|niedziel)/.test(x)) break;
              cw.push(tokens[k]);
            }
            if (cw.length) {
              var cm = stations ? matchStation(cw.join(" ")) : { none: true }, city = cm.exact ? cm.exact.name : cm.options ? cm.options[0].name : cw.join(" ");
              return words.join(" ") + ", " + city;
            }
          }
          if (words.length) return words.join(" ");
        }
      }
      return null;
    }
    r.from = phraseAfter(function (w) { return w === "z" || w === "ze" || w === "od"; });
    r.to = phraseAfter(function (w) { return w === "do"; });
    r.via = phraseAfter(function (w) { return w === "przez"; });
    if (gzChatOn() && !r.from && / (stad|z tad|tu jestem|z mojej lokalizacji) /.test(f)) r.from = "moja lokalizacja";
    // „jadę na Zawodzie / na Szombierki” — potocznie cel podróży. Tylko gdy
    // dalej stoi stacja (nie „na przesiadkę”, „na 8”).
    if (!r.to && stations) {
      var naPh = phraseAfter(function (w) { return w === "na"; });
      if (naPh && !/^przesiad/.test(fold(naPh)) && !matchStation(naPh).none) r.to = naPh;
    }
    if (!r.from && r.to) {
      for (var di = 0; di < tokens.length; di++) if (fold(tokens[di]) === "do") break;
      var before = [];
      for (var bk = di - 1; bk >= 0 && before.length < 5; bk--) {
        var bw = fold(tokens[bk]);
        if (!bw || MARKERS.test(bw) || /^\d/.test(bw) || /^(poniedzial|wtor|srod|czwart|piat|sobot|niedziel)/.test(bw)) break;
        before.unshift(tokens[bk]);
      }
      if (before.length) r.from = before.join(" ");
    }
    // „Bytom Szklarska Poręba Górna jutro …” — same nazwy, bez „z/do”:
    // zwracamy ten ciąg jako „bare”, a podział na dwie stacje robi handle().
    var bare = [];
    for (var bi2 = 0; bi2 < tokens.length && bare.length < 8; bi2++) {
      var w2 = fold(tokens[bi2]);
      if (!w2 || w2 === "-" || MARKERS.test(w2) || /^\d/.test(w2) || /^(poniedzial|wtor|srod|czwart|piat|sobot|niedziel)/.test(w2)) { if (bare.length) break; else continue; }
      bare.push(tokens[bi2]);
    }
    // „lead” — nazwy na początku wiadomości, zanim padło „przez/jutro/o…”;
    // przydaje się, gdy to odpowiedź na pytanie „Skąd/Dokąd jedziesz?”.
    if (bare.length && fold(tokens[0]) === fold(bare[0])) r.lead = bare.join(" ");
    if (!r.from && !r.to && !r.via && bare.length) r.bare = bare.join(" ");
    // „Tarnowskie Góry - Katowice” bez przyimków
    if (!r.from && !r.to) {
      var m = raw.split(/\s+-\s+|\s*->\s*/);
      if (m.length === 2 && m[0].trim() && m[1].trim()) { r.from = m[0].trim(); r.to = m[1].trim(); delete r.bare; }
    }
    return r;
  }

  // Czy to w ogóle polski? Cyrylica albo znaki obce dla polszczyzny, albo
  // typowe słowa innych języków — wtedy odpowiadamy „Nie rozumiem…”.
  function looksForeign(raw) {
    if (/[Ѐ-ӿ]/.test(raw)) return true;
    if (/[řěůťďňäöüßñ¿¡áéíú]/i.test(raw)) return true;
    var f = " " + fold(raw) + " ";
    return / (from|the|please|train|trains|when|to go|von|nach|bitte|zug|und|desde|hasta|para|quiero|tren|vlak|chci|odkud|kam) /.test(f);
  }

  // ---------- stan rozmowy ----------
  var st = null;
  function resetState() {
    st = { from: null, to: null, via: null, date: null, time: null, transfer: null, direct: false, exclude: [],
      pending: null, wizard: false, wdone: {} }; // pending: {kind:'from'|'to'|'via', options:[stations]} | {kind:'time'} | {kind:'transfer'} | {kind:'carrier'} | {kind:'viaAsk'}
  }

  // ---------- pamięć rozmowy (to urządzenie + profil) ----------
  // Ustalona trasa/ustawienia i ostatnie wiadomości — po otwarciu asystenta
  // na dowolnym urządzeniu z tym samym profilem rozmowa toczy się dalej
  // (np. „powrót” po wyszukaniu trasy w tamtą stronę).
  var CTX_KEY = "chatContextV1", LOG_MAX = 40, memLog = [], saveTimer = null;
  function slim(stn) { return stn ? (stn.gzm ? { gzm: true, name: stn.name, place: stn.place } : { id: stn.id, name: stn.name }) : null; }
  function ctxNow() {
    return { savedAt: new Date().toISOString(), log: memLog.slice(-LOG_MAX),
      st: { from: slim(st.from), to: slim(st.to), via: slim(st.via), date: st.date, time: st.time, transfer: st.transfer, direct: st.direct, exclude: st.exclude } };
  }
  // Lokalnie zapisujemy od razu (po krótkiej przerwie), ale do PROFILU (KV —
  // dzienny limit zapisów!) tylko przy zamknięciu czatu, przejściu do planera
  // lub tablicy i przy wyjściu ze strony — 1–2 zapisy na rozmowę zamiast
  // jednego po każdej wiadomości.
  var ctxDirty = false;
  function saveCtxSoon() {
    clearTimeout(saveTimer);
    ctxDirty = true;
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(CTX_KEY, JSON.stringify(ctxNow())); } catch (e) {}
    }, 700);
  }
  function flushCtxToProfile(beacon) {
    if (!ctxDirty || !st) return;
    var c = ctxNow();
    try { localStorage.setItem(CTX_KEY, JSON.stringify(c)); } catch (e) {}
    ctxDirty = false;
    if (!(window.ProfileSync && ProfileSync.getToken())) return;
    if (beacon && ProfileSync.pushBeacon) ProfileSync.pushBeacon({ chatContext: c });
    else ProfileSync.push({ chatContext: c });
  }
  window.addEventListener("pagehide", function () { flushCtxToProfile(true); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flushCtxToProfile(true); });
  function readLocalCtx() { try { return JSON.parse(localStorage.getItem(CTX_KEY)); } catch (e) { return null; } }
  // Nowszy z dwóch: lokalny albo z profilu (inne urządzenie).
  function loadCtx() {
    var local = readLocalCtx();
    if (!(window.ProfileSync && ProfileSync.getToken())) return Promise.resolve(local);
    return ProfileSync.pull().then(function (p) {
      var remote = p && p.chatContext;
      if (!remote) return local;
      if (!local) return remote;
      return (Date.parse(remote.savedAt) || 0) > (Date.parse(local.savedAt) || 0) ? remote : local;
    }).catch(function () { return local; });
  }

  // ---------- UI ----------
  var panel, logEl, inputEl, micBtn, recog = null;
  function injectStyles() {
    if (document.getElementById("chatAssistantStyle")) return;
    var s = document.createElement("style");
    s.id = "chatAssistantStyle";
    s.textContent =
      ".ca-fab{position:fixed;right:14px;bottom:84px;z-index:9990;width:54px;height:54px;border-radius:50%;border:0;background:#0b57d0;color:#fff;font-size:24px;cursor:pointer;box-shadow:0 8px 22px rgba(0,0,0,.45)}" +
      ".ca-fab:hover{background:#084298}" +
      // Wyróżnienie przy wejściu: szeroka, pulsująca chmurka z zachętą.
      ".ca-fab.cta{width:auto;height:auto;padding:12px 18px 12px 14px;border-radius:999px;font-size:15px;font-weight:800;display:flex;align-items:center;gap:8px;background:linear-gradient(135deg,#0b57d0,#0ea5e9);animation:caPulse 1.8s ease-in-out infinite}" +
      ".ca-fab.cta .ca-fab-ico{font-size:22px;line-height:1}" +
      ".ca-fab .ca-fab-txt{display:none}.ca-fab.cta .ca-fab-txt{display:inline}" +
      // BETA (świeża funkcja) — jak plakietka przy „Planer podróży”: w chmurce obok napisu, na zwiniętej ikonie w rogu.
      ".ca-beta{background:#d02828;color:#fff;font-size:10px;font-weight:900;letter-spacing:.03em;padding:2px 6px;border-radius:999px;line-height:1.4}" +
      ".ca-fab{overflow:visible}.ca-fab:not(.cta) .ca-beta{position:absolute;top:-6px;right:-8px;font-size:9px;padding:1px 5px;box-shadow:0 2px 6px rgba(0,0,0,.4)}" +
      ".ca-head .ca-beta{margin-left:2px;flex:none}" +
      ".ca-head>span:first-of-type{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.ca-head .ca-clear{white-space:nowrap;flex:none}" +
      "@media(max-width:480px){.ca-clear-txt{display:none}}" +
      "@keyframes caPulse{0%,100%{box-shadow:0 8px 22px rgba(0,0,0,.45),0 0 0 0 rgba(34,211,238,.55)}50%{box-shadow:0 8px 22px rgba(0,0,0,.45),0 0 0 10px rgba(34,211,238,0)}}" +
      "@media(prefers-reduced-motion:reduce){.ca-fab.cta{animation:none}}" +
      ".ca-panel{position:fixed;right:12px;bottom:12px;z-index:100001;width:min(420px,calc(100vw - 24px));height:min(600px,calc(100vh - 24px));background:#1c2833;color:#fff;border:1px solid #0b57d0;border-radius:16px;box-shadow:0 20px 50px rgba(0,0,0,.6);display:none;flex-direction:column;font-family:Arial,sans-serif;overflow:hidden}" +
      ".ca-panel.open{display:flex}" +
      ".ca-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #34495e;font-weight:800}" +
      ".ca-head .ca-voice{background:transparent;border:1px solid #48627c;border-radius:999px;font-size:14px;padding:3px 8px;cursor:pointer;flex:none}" +
      ".ca-dz-av{display:inline-block;font-size:20px;flex:none}.ca-dz-av.talk{animation:caTalk .5s ease-in-out infinite alternate}@keyframes caTalk{from{transform:scale(1) rotate(-4deg)}to{transform:scale(1.18) rotate(4deg)}}" +
      ".ca-bot.ca-dz{position:relative;margin-left:34px}.ca-bot.ca-dz::before{content:'🧑‍✈️';position:absolute;left:-32px;top:0;font-size:22px;line-height:1}" +
      ".ca-head .ca-x{background:transparent;border:0;color:#b8c3cf;font-size:18px;cursor:pointer}" +
      ".ca-head .ca-clear{margin-left:auto;background:transparent;border:1px solid #48627c;border-radius:999px;color:#b8c3cf;font-size:12px;padding:4px 10px;cursor:pointer}" +
      ".ca-head .ca-clear:hover{color:#fff;border-color:#ff4d4d}" +
      ".ca-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}" +
      ".ca-msg{max-width:88%;padding:9px 12px;border-radius:12px;font-size:14px;line-height:1.45;white-space:pre-wrap}" +
      ".ca-bot{background:#223244;align-self:flex-start;border-top-left-radius:4px}" +
      ".ca-bot.ca-wait{color:#ffd400;font-weight:700;animation:caWaitBlink 1s ease-in-out infinite}@keyframes caWaitBlink{50%{opacity:.35}}" +
      "@media(prefers-reduced-motion:reduce){.ca-bot.ca-wait{animation:none}}" +
      ".ca-user{background:#0b57d0;align-self:flex-end;border-top-right-radius:4px}" +
      ".ca-opts{display:flex;flex-wrap:wrap;gap:6px;align-self:flex-start;max-width:100%}" +
      ".ca-opt{border:1px solid #48627c;background:#172433;color:#fff;border-radius:999px;padding:7px 12px;font-size:13px;cursor:pointer}" +
      ".ca-opt:hover{border-color:#22d3ee}.ca-opt.primary{background:#0b57d0;border-color:#0b57d0;font-weight:800}" +
      ".ca-suggest{display:none;flex-direction:column;border-top:1px solid #34495e;background:#172433;max-height:40vh;overflow-y:auto}.ca-suggest.open{display:flex}" +
      ".ca-sug{border:0;border-bottom:1px solid #22303f;background:transparent;color:#fff;text-align:left;padding:10px 14px;font-size:14px;cursor:pointer}" +
      ".ca-sug:hover,.ca-sug.active{background:#0b57d0}" +
      ".ca-form{display:flex;gap:6px;padding:10px;border-top:1px solid #34495e;align-items:stretch}" +
      ".ca-form input{flex:1;min-width:0;padding:10px 12px;border-radius:10px;border:1px solid #48627c;background:#223244;color:#fff;font-size:15px}" +
      ".ca-form button{border:0;border-radius:10px;padding:0 12px;background:#0b57d0;color:#fff;font-size:16px;cursor:pointer}" +
      ".ca-form button.ca-mic{background:#374151}.ca-form button.ca-mic.on{background:#dc3545}" +
      "@media(max-width:700px){.ca-panel{right:0;bottom:0;width:100vw;height:100dvh;border-radius:0;border:0}}";
    document.head.appendChild(s);
  }

  // TODO 231 (b), autor i testerzy: odpowiedzi czytane na głos — darmowa synteza mowy w przeglądarce (bez serwera)
  function voiceOn() { try { return betaChat() && !!window.speechSynthesis && localStorage.getItem("chatVoice") === "1"; } catch (e) { return false; } }
  function speak(text) {
    try {
      var lang = (window.I18n && I18n.getLang && I18n.getLang()) || "pl", tag = { pl: "pl-PL", en: "en-GB", de: "de-DE", cs: "cs-CZ", es: "es-ES", uk: "uk-UA" }[lang] || "pl-PL";
      var t = String(text || "").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "").replace(/→/g, ", ").replace(/›/g, ", ").replace(/\s*\n\s*/g, ". ").replace(/\s{2,}/g, " ").trim();
      if (!t) return;
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(t.slice(0, 900)); u.lang = tag;
      var av = panel && panel.querySelector(".ca-dz-av");   // dyżurny „mówi”, gdy czyta odpowiedź
      if (av) { u.onstart = function () { av.classList.add("talk"); }; u.onend = u.onerror = function () { av.classList.remove("talk"); }; }
      var v = (speechSynthesis.getVoices() || []).filter(function (x) { return x.lang && x.lang.replace("_", "-").indexOf(tag.slice(0, 2)) === 0; });
      if (v.length) u.voice = v.filter(function (x) { return x.lang.replace("_", "-") === tag; })[0] || v[0];
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function addMsg(text, who, noSave) {
    if (!noSave) { memLog.push({ w: who === "user" ? "u" : "b", t: text }); saveCtxSoon(); }
    if (!noSave && who !== "user" && voiceOn()) speak(text);
    var d = document.createElement("div");
    d.className = "ca-msg " + (who === "user" ? "ca-user" : "ca-bot" + (betaChat() ? " ca-dz" : ""));   // TODO 231: postać dyżurnego (autor i testerzy)
    d.textContent = text;
    logEl.appendChild(d);
    logEl.scrollTop = logEl.scrollHeight;
    return d;
  }
  function addOptions(list) {
    var box = document.createElement("div");
    box.className = "ca-opts";
    list.forEach(function (o) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "ca-opt" + (o.primary ? " primary" : "");
      b.textContent = o.label;
      b.addEventListener("click", function () { box.remove(); o.onClick(); });
      box.appendChild(b);
    });
    logEl.appendChild(box);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function openPanel() {
    if (window.Usage) Usage.hit("view.chat");   // TODO 107
    injectStyles();
    var fab = document.getElementById("chatAssistantFab"); if (fab) fab.className = "ca-fab";
    if (!panel) buildPanel();
    panel.classList.add("open");
    if (!logEl.childNodes.length) restoreOrGreet();
    setTimeout(function () { inputEl.focus(); }, 50);
    loadStations().catch(function () {});
  }
  function closePanel() { if (panel) panel.classList.remove("open"); stopMic(); flushCtxToProfile(false); maybeAskProfile(); }

  // Czyszczenie historii — zawsze z potwierdzeniem. Kasuje rozmowę na tym
  // urządzeniu i w profilu.
  function askClear() {
    logEl.querySelectorAll(".ca-opts").forEach(function (b) { b.remove(); });
    addMsg(T("chat.clearConfirm"), "bot", true);
    addOptions([
      { label: "🗑️ " + T("chat.clearYes"), primary: true, onClick: clearHistory },
      { label: T("chat.clearNo"), onClick: function () { addMsg(T("chat.clearKept"), "bot", true); } }
    ]);
  }
  function clearHistory() {
    clearTimeout(saveTimer);
    memLog = [];
    try { localStorage.removeItem(CTX_KEY); localStorage.removeItem(RZ_KEY); } catch (e) {}
    ctxDirty = false;
    if (window.ProfileSync && ProfileSync.getToken()) ProfileSync.push({ chatContext: null });
    logEl.innerHTML = "";
    resetState();
    addMsg(T("chat.cleared"), "bot", true);
    addMsg(T("chat.greeting"), "bot", true);
    offerWizard();
  }

  // Zachęta do założenia profilu po skorzystaniu z czatu (rozmowa jest wtedy
  // tylko w tej przeglądarce). Same zasady co reszta zachęt (profile-prompt.js:
  // „Nie teraz” = 30 dni przerwy, po 2 odmowach koniec). Przy przejściu do
  // planera prosimy o nią na kolejnej stronie (sessionStorage).
  var ASK_FLAG = "chatAskProfile";
  function chatUsed() { return memLog.some(function (m) { return m.w === "u"; }); }
  function maybeAskProfile() {
    if (!chatUsed()) return;
    if (window.ProfileSync && ProfileSync.getToken()) return;
    if (window.ProfilePrompt) ProfilePrompt.ask("chat");
  }

  function buildPanel() {
    panel = document.createElement("div");
    panel.className = "ca-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", T("chat.title"));
    panel.innerHTML =
      '<div class="ca-head">' + (betaChat() ? '<span class="ca-dz-av" aria-hidden="true">🧑‍✈️</span> <span>' + esc(T("chat.dyzurny", null, "Dyżurny")) + '</span>' : '💬 <span>' + esc(T("chat.title")) + '</span>') + '<button type="button" class="ca-clear" title="' + esc(T("chat.clear")) + '" aria-label="' + esc(T("chat.clear")) + '">🗑️<span class="ca-clear-txt"> ' + esc(T("chat.clear")) + '</span></button>' + (betaChat() && window.speechSynthesis ? '<button type="button" class="ca-voice" title="' + esc(T("chat.voice", null, "Czytaj odpowiedzi na głos")) + '" aria-label="' + esc(T("chat.voice", null, "Czytaj odpowiedzi na głos")) + '" aria-pressed="' + (voiceOn() ? "true" : "false") + '">' + (voiceOn() ? "🔊" : "🔇") + '</button>' : '') + '<button type="button" class="ca-x" aria-label="' + esc(T("chat.close")) + '">✕</button></div>' +
      '<div class="ca-log" aria-live="polite"></div>' +
      '<div class="ca-suggest" role="listbox"></div>' +
      '<form class="ca-form"><input type="text" autocomplete="off" placeholder="' + esc(T("chat.placeholder")) + '">' +
      '<button type="button" class="ca-mic" title="' + esc(T("chat.mic")) + '" aria-label="' + esc(T("chat.mic")) + '">🎤</button>' +
      '<button type="submit" title="' + esc(T("chat.send")) + '" aria-label="' + esc(T("chat.send")) + '">➤</button></form>';
    document.body.appendChild(panel);
    logEl = panel.querySelector(".ca-log");
    inputEl = panel.querySelector("input");
    micBtn = panel.querySelector(".ca-mic");
    panel.querySelector(".ca-x").addEventListener("click", closePanel);
    var vb = panel.querySelector(".ca-voice");
    if (vb) vb.addEventListener("click", function () {
      var on = !voiceOn(); try { localStorage.setItem("chatVoice", on ? "1" : "0"); } catch (e) {}
      vb.textContent = on ? "🔊" : "🔇"; vb.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) speak(T("chat.voiceOn", null, "Dobrze, będę czytać odpowiedzi na głos.")); else try { speechSynthesis.cancel(); } catch (e) {}
    });
    panel.querySelector(".ca-clear").addEventListener("click", askClear);
    panel.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = inputEl.value.trim();
      if (!v) return;
      inputEl.value = "";
      closeSuggest();
      onUser(v);
    });
    sugEl = panel.querySelector(".ca-suggest");
    inputEl.addEventListener("input", function () { loadStations().then(renderSuggest).catch(function () {}); renderSuggest(); });
    inputEl.addEventListener("keydown", function (e) {
      var items = sugEl.children || sugEl.childNodes;
      if (!sugList.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (e.preventDefault) e.preventDefault();
        sugIdx = e.key === "ArrowDown" ? (sugIdx + 1) % sugList.length : (sugIdx <= 0 ? sugList.length - 1 : sugIdx - 1);
        for (var i = 0; i < items.length; i++) items[i].classList[i === sugIdx ? "add" : "remove"]("active");
      } else if (e.key === "Enter" && sugIdx >= 0) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
        pickSuggest(sugList[sugIdx]);
      } else if (e.key === "Escape") {
        if (e.stopPropagation) e.stopPropagation();
        closeSuggest();
      }
    });
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) micBtn.style.display = "none";
    else micBtn.addEventListener("click", function () { recog ? stopMic() : startMic(SR); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && panel.classList.contains("open")) closePanel(); });
  }

  // ---------- podpowiedzi stacji przy pisaniu ----------
  // Jak pole „Skąd” w planerze: piszesz „z Tarnowsk…” → lista stacji, główna
  // pierwsza; klik albo ↑/↓ + Enter wstawia pełną nazwę. Lista jest lokalna
  // (data/stations-pl.json), bez zapytań do PLK.
  var sugEl = null, sugList = [], sugIdx = -1, sugFrag = null;
  var SUG_MARK = /^(z|ze|od|do|przez|na)$/;
  // Przybliżenie wielkości miasta: ile stacji ma tę samą pierwszą część nazwy
  // (Chorzów: Batory/Miasto/Stary → 3, Chorzele → 1). Liczone raz.
  var cityCount = null;
  function cityN(s) {
    if (!cityCount) { cityCount = {}; stations.forEach(function (x) { var k = x.words[0] || ""; cityCount[k] = (cityCount[k] || 0) + 1; }); }
    return cityCount[s.words[0] || ""] || 0;
  }
  // 0 — Twoja stacja (ulubiona/ostatnio szukana), 1 — stacja w mieście, w
  // którym masz swoje stacje (Załęże → Katowice, gdy jeździsz po Katowicach),
  // 2 — pozostałe.
  function stationRank() {
    var mine = {}, cities = {};
    myStations().forEach(function (m) { mine[m.id] = true; cities[m.words[0]] = true; });
    return function (x) { return mine[x.id] ? 0 : cities[x.words[0]] ? 1 : 2; };
  }
  function sugTier(s) { var n = fold(s.name); return /(^| )(glown\w*|centraln\w*)( |$)/.test(n) ? 0 : (s.words.length === 1 ? 1 : 2); }
  // plain = samo pole stacji (tablica, planer): cały tekst to nazwa, bez
  // szukania „z/do/przez” i słów pomocniczych.
  function suggestFor(text, plain, limit) {
    if (!stations) return null;
    var raw = String(text || "");
    var toks = raw.trim().split(/\s+/).filter(Boolean);
    if (!toks.length) return null;
    var last = -1;
    if (!plain) for (var i = 0; i < toks.length; i++) if (SUG_MARK.test(fold(toks[i]))) last = i;
    var frag = toks.slice(last + 1);
    if (!frag.length || frag.length > 4) return null;
    var fw = frag.map(fold).join(" ").split(" ").filter(Boolean);
    if (last >= 0 && fold(toks[last]) === "na" && fw.length && /^prze/.test(fw[0])) return null;
    if (!fw.length || fw.join("").length < 2) return null;
    // w końcówce są słowa pomocnicze/godziny/daty — to już nie nazwa stacji
    if (!plain && fw.some(function (w) { return MARKERS.test(w) || /^\d/.test(w) || /^(tak|nie|teraz)$/.test(w); })) return null;
    var pre = function (q, w) { if (w.indexOf(q) === 0) return true; var sq = stem(q); return q.length >= 5 && sq.length >= 3 && sq !== q && w.indexOf(sq) === 0; };
    var list = stations.filter(function (s) {
      for (var k = 0; k < s.words.length; k++) {
        if (!pre(fw[0], s.words[k])) continue;
        var after = s.words.slice(k + 1);
        if (fw.slice(1).every(function (q) { return after.some(function (w) { return pre(q, w); }); })) return true;
      }
      return false;
    });
    var fragFold = fw.join(" ");
    // nazwa już kompletna (np. po wybraniu podpowiedzi i spacji) — nic nie pokazujemy
    if (/\s$/.test(raw) && (list.some(function (s) { return fold(s.name) === fragFold; }) || matchStation(frag.join(" ")).exact)) return null;
    // Twoje stacje i stacje w Twoich miastach zaraz po głównych.
    var own = stationRank();
    list.sort(function (a, b) {
      return (sugTier(a) === 0 ? 0 : 1) - (sugTier(b) === 0 ? 0 : 1) || own(a) - own(b) || cityN(b) - cityN(a) || (a.words[0] < b.words[0] ? -1 : a.words[0] > b.words[0] ? 1 : 0) || sugTier(a) - sugTier(b) || (fold(a.name).indexOf(fragFold) === 0 ? 0 : 1) - (fold(b.name).indexOf(fragFold) === 0 ? 0 : 1) || a.name.length - b.name.length || (a.name < b.name ? -1 : 1);
    });
    return { list: list.slice(0, limit || 6), start: raw.length - raw.replace(/^\s+/, "").length, keep: toks.slice(0, last + 1).join(" ") };
  }
  function renderSuggest() {
    if (!sugEl) return;
    var r = suggestFor(inputEl.value);
    sugEl.innerHTML = "";
    sugList = r ? r.list : []; sugIdx = -1; sugFrag = r;
    if (!sugList.length) { sugEl.classList.remove("open"); return; }
    sugList.forEach(function (st0) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "ca-sug"; b.textContent = st0.name;
      b.setAttribute("role", "option");
      // mousedown: nie zabieramy fokusu polu (klawiatura na telefonie zostaje)
      b.addEventListener("mousedown", function (e) { if (e.preventDefault) e.preventDefault(); });
      b.addEventListener("click", function () { pickSuggest(st0); });
      sugEl.appendChild(b);
    });
    sugEl.classList.add("open");
  }
  function pickSuggest(st0) {
    var keep = sugFrag && sugFrag.keep ? sugFrag.keep + " " : "";
    inputEl.value = keep + st0.name + " ";
    closeSuggest();
    if (inputEl.focus) inputEl.focus();
  }
  function closeSuggest() { sugList = []; sugIdx = -1; if (sugEl) { sugEl.innerHTML = ""; sugEl.classList.remove("open"); } }

  function startMic(SR) {
    try {
      recog = new SR();
      recog.lang = authorChat() && window.I18n && I18n.getLang && I18n.getLang() === "en" ? "en-GB" : "pl-PL";   // TODO 125 (c)
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      recog.onresult = function (ev) { var t = ev.results[0][0].transcript; stopMic(); if (t) onUser(t); };
      recog.onerror = function () { stopMic(); };
      recog.onend = function () { stopMic(); };
      micBtn.classList.add("on");
      recog.start();
    } catch (e) { stopMic(); }
  }
  function stopMic() { if (recog) { try { recog.stop(); } catch (e) {} } recog = null; if (micBtn) micBtn.classList.remove("on"); }

  // TODO 125 (b): angielski — gdy strona po angielsku albo zdanie po angielsku (profil autora)
  var EN_RE = / (from|to|the|please|train|trains|when|tomorrow|today|where|is|at|how|get|need|go) /;
  function chatLang(text) {
    if (!authorChat()) return "pl";
    if (window.I18n && I18n.getLang && I18n.getLang() === "en") return "en";
    return EN_RE.test(" " + fold(text || "") + " ") && !/[ąćęłńóśźż]/i.test(text || "") ? "en" : "pl";
  }
  function greet() {
    resetState();
    memLog = [];
    if (authorChat() && window.I18n && I18n.getLang && I18n.getLang() === "en") { addMsg("Hi! Write or say (🎤) where you want to go, e.g. „from Tarnowskie Góry to Katowice tomorrow at 7”, or ask about a train: „where is 40450?”.", "bot"); offerWizard(); return; }
    addMsg(T("chat.greeting") + (cityFixOn() ? "\n\n" + T("chat.greetingAddr") : ""), "bot");
    offerWizard();
  }
  // Kreator od zera — dla tych, którzy wolą klikać niż pisać zdania.
  function offerWizard() {
    var o = [{ label: "🧭 Krok po kroku", onClick: function () {
      addMsg("Krok po kroku", "user");
      startNewRoute(); st.wizard = true; next();
    } }];
    if (howtoOn()) o.push({ label: "❓ Jak to zrobić?", onClick: function () { addMsg("Jak to zrobić?", "user"); addMsg("Mogę pokazać na stronie, co kliknąć:", "bot"); howtoOffer(null); } });
    if (authorChat()) o.push({ label: "✍️ Jak pisać do asystenta", onClick: function () { addMsg("Jak pisać do asystenta", "user"); var h = FAQ.filter(function (x) { return x.id === "howto"; })[0]; if (h) faqAnswer(h); } });
    if (faqOn()) o.push({ label: "💡 Jak to działa?", onClick: function () { addMsg("Jak to działa?", "user"); faqMenu("Chętnie wyjaśnię, jak liczę i szukam. Wybierz temat albo zapytaj własnymi słowami:"); } });
    addOptions(o);
  }
  function restoreOrGreet() {
    resetState();
    loadCtx().then(function (c) {
      if (!c || !c.st || !Array.isArray(c.log) || !c.log.length) return greet();
      memLog = c.log.slice(-LOG_MAX);
      memLog.forEach(function (m) { addMsg(m.t, m.w === "u" ? "user" : "bot", true); });
      var cs = c.st;
      st.from = cs.from; st.to = cs.to; st.via = cs.via; st.time = cs.time; st.transfer = cs.transfer;
      st.direct = !!cs.direct; st.exclude = Array.isArray(cs.exclude) ? cs.exclude : [];
      st.date = cs.date && cs.date >= iso(today()) ? cs.date : null; // przeszła data nie ma sensu
      if (st.from && st.to) {
        addMsg("Kontynuujemy. Ostatnia trasa: " + st.from.name + " → " + st.to.name + ".", "bot", true);
        addOptions([
          { label: "🔁 Podróż powrotna", primary: true, onClick: function () { addMsg("Podróż powrotna", "user"); returnTrip(null); } },
          { label: "🔎 Szukaj ponownie", onClick: function () { addMsg("Szukaj ponownie", "user"); summary(); } },
          { label: "↺ Nowe wyszukiwanie", onClick: function () { logEl.innerHTML = ""; greet(); } }
        ]);
      }
    });
  }

  // ---------- logika rozmowy ----------
  // ===== TODO 233 (14.12.2026, decyzja autora): 💬 rozmówca — darmowy model Workers AI prowadzi rozmowę i dopytuje, liczą nasze narzędzia
  // (/api/rozmowa). Tylko autor i testerzy. Bez klucza API na serwerze (reason no_key) — dotychczasowy asystent.
  var RZ_KEY = "rzHistV2", rzNoKey = false, rzBusy = false, rzLimitTold = false;
  function rzOn() { return betaChat() && !rzNoKey; }
  function rzLoad() { try { return JSON.parse(localStorage.getItem(RZ_KEY) || "[]") || []; } catch (e) { return []; } }
  function rzSave(h) { try { localStorage.setItem(RZ_KEY, JSON.stringify(h)); } catch (e) { try { localStorage.removeItem(RZ_KEY); } catch (e2) {} } }
  function rzClientTool(u) {
    var i = u.input || {};
    if (u.name === "pokaz_przycisk") {
      var href = String(i.adres || "/"); if (href.charAt(0) !== "/" || href.charAt(1) === "/") return Promise.resolve("Odrzucono adres.");
      // TODO 242 (15.12): przycisk do rozkładu konkretnej linii / przystanku i dnia (np. /rozklady/?linia=6&obszar=gzm&dzien=1)
      if (href === "/rozklady/" && (i.linia || i.przystanek)) {
        var rq = new URLSearchParams();
        if (i.przystanek) rq.set("przystanek", String(i.przystanek).slice(0, 80)); else rq.set("linia", String(i.linia).toUpperCase().replace(/\s/g, "").slice(0, 12));
        rq.set("obszar", i.obszar === "krk" ? "krk" : "gzm"); if (i.dzien === "jutro") rq.set("dzien", "1");
        href = "/rozklady/?" + rq.toString();
      }
      // 15.12: przycisk do planera z trasą (z modelu albo z ostatniego wyszukiwania pociągów) — od razu szuka, nie pusty formularz
      if (href === "/planer/" && i.skad && i.dokad) {
        var pq = new URLSearchParams(); pq.set("from", String(i.skad).slice(0, 80)); pq.set("to", String(i.dokad).slice(0, 80));
        if (/^\d{4}-\d{2}-\d{2}$/.test(i.data || "")) pq.set("date", i.data);
        var hh = /^\d{1,2}:\d{2}$/.test(i.przyjazd_na || "") ? i.przyjazd_na : /^\d{1,2}:\d{2}$/.test(i.godzina || "") ? i.godzina : null;
        if (hh) { pq.set("time", hh.length === 4 ? "0" + hh : hh); if (hh === i.przyjazd_na) pq.set("by", "1"); }
        if (Array.isArray(i.bez_przewoznikow) && i.bez_przewoznikow.length) pq.set("exclude", i.bez_przewoznikow.join(","));
        pq.set("auto", "1");
        href = "/planer/?" + pq.toString();
      }
      addOptions([{ label: String(i.etykieta || "Otwórz").slice(0, 60), primary: true, onClick: function () { closePanel(); location.href = href; } }]);
      return Promise.resolve("Przycisk pokazany.");
    }
    if (u.name === "policz_trase" || u.name === "planer_komunikacja") {   // TODO 325: trasa liczona w telefonie, z godzinami
      var url = "/planer/?" + new URLSearchParams({ gzFrom: String(i.skad || ""), gzTo: String(i.dokad || ""), city: i.obszar === "krk" ? "krk" : "gzm" }).toString() + "#gzm";
      addOptions([{ label: "🧭 Pokaż połączenia: " + String(i.skad || "").slice(0, 25) + " → " + String(i.dokad || "").slice(0, 25), primary: true, onClick: function () { closePanel(); location.href = url; } }]);
      return rzTrasa().then(function (R) {
        var w = {}; try { w = JSON.parse(localStorage.getItem("gzmWalkPrefsV1") || "{}") || {}; } catch (e) {}
        return R.policz({ skad: i.skad, dokad: i.dokad, obszar: i.obszar, data: i.data, odjazd: i.odjazd, przyjazd: i.przyjazd_na, maxWalk: w.walkMax, pace: { fast: 0.8, slow: 1.3 }[w.pace] || 1 });
      }).then(function (r) { return r.text; }).catch(function () { return "Nie udało się policzyć trasy — pasażer ma przycisk do planera. Godzin nie znasz."; });
    }
    if (u.name === "opoznienia_linii_miejskiej") {
      var q = { line: String(i.linia || "").toUpperCase().replace(/\s/g, ""), tram: i.rodzaj === "tramwaj", bus: i.rodzaj === "autobus", trolley: i.rodzaj === "trolejbus" };
      // 14.12 (decyzja autora): nie zgadujemy rodzaju — gdy pasażer nie napisał tramwaj/autobus/trolejbus, a linia to same cyfry, rodzaj modelu ignorujemy
      var said = fold(rzSaid);
      if (/^T\d+$/.test(q.line) && !new RegExp("\\bt ?" + q.line.slice(1) + "\\b").test(said) && !/tram/.test(said)) q.line = q.line.slice(1);   // „T6” dopisane przez model
      if (/^\d+$/.test(q.line) && !/tram|autob|bus\b|trolej/.test(said)) { q.tram = q.bus = q.trolley = false; }
      return cityLineText(q, i.kierunek || null, i.obszar === "krk" ? "krk" : "gzm").then(function (t) { return t && t.ask ? "NIEJEDNOZNACZNE — nie zgaduj: linia " + q.line + " " + t.where + " to " + t.ask.map(function (a) { return a.kind + " " + a.label; }).join(" albo ") + ". Zapytaj pasażera, o którą chodzi, i dopiero wtedy sprawdź." : t; }).catch(function () { return "Nie udało się pobrać danych na żywo."; });
    }
    return Promise.resolve("Nieznane narzędzie.");
  }
  var rzScripts = {};
  function rzScript(src) {
    if (!rzScripts[src]) rzScripts[src] = new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { delete rzScripts[src]; s.remove(); no(); }; document.head.appendChild(s); });
    return rzScripts[src];
  }
  function rzTrasa() {
    return (window.GzmRaptor ? Promise.resolve() : rzScript("/gzm-raptor.js")).then(function () { return window.RozmowaTrasa || rzScript("/rozmowa-trasa.js?v=1"); }).then(function () { return window.RozmowaTrasa; });
  }
  // tabela Markdown (czat jej nie pokazuje) → zwykła lista: „• 17:58 · Os 40682 · S1”
  function rzNoTable(t) {
    var out = [], head = false;
    String(t || "").split("\n").forEach(function (l) {
      var m = /^\s*\|(.*)\|\s*$/.exec(l);
      if (!m) { head = false; out.push(l); return; }
      if (/^[\s|:-]+$/.test(m[1])) { if (head) out.pop(); head = false; return; }   // linia „|---|” — usuwamy też nagłówek nad nią
      head = true; out.push("• " + m[1].split("|").map(function (c) { return c.trim(); }).filter(Boolean).join(" · "));
    });
    return out.join("\n");
  }
  var rzSaid = "";   // ostatnie słowa pasażera — rodzaj pojazdu bierzemy tylko stąd, nie z domysłu modelu
  function rozmowa(text, fallback) {
    var hist = rzLoad(); if (hist.length > 100) { hist = []; addMsg("(Rozmowa była bardzo długa — zaczynam nową.)", "bot", true); }
    hist.push({ role: "user", content: text });
    rzSaid = hist.filter(function (m) { return m.role === "user" && typeof m.content === "string"; }).slice(-2).map(function (m) { return m.content; }).join(" ");
    var w = addMsg(T("chat.dzThinking", null, "Dyżurny sprawdza…"), "bot", true); w.classList.add("ca-wait"); rzBusy = true;
    var token = (window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()) || "";
    var done = function () { w.remove(); rzBusy = false; };
    // TODO 328 (26.12): jeden nieudany strzał nie przełącza po cichu na starego asystenta — mówimy, co się stało, i dajemy „ponów”
    var failed = function (why, code) {
      done();
      try { fetch("/api/err-log", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ where: "rozmowa", code: code }), keepalive: true }).catch(function () {}); } catch (e) {}
      addMsg("💬 Dyżurny nie odpowiedział (" + why + "). Spróbuj ponownie.", "bot", true);
      addOptions([{ label: "🔁 Spróbuj ponownie", primary: true, onClick: function () { if (!rzBusy) rozmowa(text, fallback); } }]);
    };
    var call = function (msgs) {
      return fetch("/api/rozmowa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token, messages: msgs }) })
        .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { return { status: r.status, j: j }; }); })
        .then(function (res) {
          var j = res.j;
          // stary asystent tylko, gdy rozmówcy naprawdę nie ma: brak serwera (404/405), klucza albo uprawnień
          // poprawna odpowiedź bez znacznika rz (2xx) = to nie serwer rozmówcy
          if (res.status === 404 || res.status === 405 || (j && !j.rz && !(res.status >= 300)) || (j && j.rz && !j.ok && (j.reason === "no_key" || j.reason === "not_beta"))) { rzNoKey = true; done(); fallback(); return; }
          if (j && j.rz && j.reason === "no_quota") { rzNoKey = true; done(); addMsg("💬 Darmowa pula AI na dziś jest wyczerpana — dalej odpowiada zwykły asystent.", "bot"); fallback(); return; }
          // po limicie dziennym odpowiada zwykły asystent; bez rzNoKey — po północy rozmówca wraca bez przeładowania strony
          if (j && j.rz && j.reason === "limit") { done(); if (!rzLimitTold) { rzLimitTold = true; addMsg("💬 " + j.error + " Dalej odpowiada zwykły asystent.", "bot"); } fallback(); return; }
          if (!j || !j.rz) { failed("błąd serwera " + res.status, String(res.status)); return; }
          if (!j.ok) { done(); addMsg("💬 " + ((j && j.error) || "Coś poszło nie tak — spróbuj ponownie."), "bot"); return; }
          if (j.pending && j.pending.length) {
            return Promise.all(j.pending.map(function (u) { return rzClientTool(u).then(function (res) { return { role: "tool", tool_call_id: u.id, name: u.name, content: String(res) }; }); }))
              .then(function (rs) { return call(j.messages.concat(j.partial || [], rs)); });
          }
          done(); rzSave(j.messages);
          // notatka 15.12 b09b0g: link Markdown [tekst](/strona) był nieklikalnym tekstem — tekst zostaje, adres → przycisk (tylko strony aplikacji)
          var rzLinks = [];
          j.text = String(j.text || "").replace(/\[([^\]\n]{1,80})\]\(([^)\s]+)\)/g, function (m, t, u) { if (u.charAt(0) === "/" && u.charAt(1) !== "/") rzLinks.push({ t: t, u: u }); return t; });
          if (rzLinks.length) setTimeout(function () { addOptions(rzLinks.slice(0, 3).map(function (x, k) { return { label: x.t.slice(0, 60), primary: !k, onClick: function () { closePanel(); location.href = x.u; } }; })); }, 0);
          addMsg(rzNoTable(j.text).replace(/\*\*|__/g, "").replace(/^#{1,6}\s*/gm, "").replace(/^\s*[-*]\s+/gm, "• "), "bot");   // bez Markdown
          if (j.planer) rzClientTool({ name: "pokaz_przycisk", input: j.planer });   // 26.12: przycisk zamiast „[🔎 Planer …]” w tekście
        });
    };
    call(hist).catch(function (e) {
      var net = e && e.name === "TypeError" && /fetch|network|load failed/i.test(e.message || "");
      failed(net ? "brak połączenia" : "błąd w aplikacji: " + String((e && e.message) || e).slice(0, 80), net ? "net" : "js");
    });
  }
  function onUser(text) {
    // Stare przyciski wyboru (z poprzednich pytań) przestają obowiązywać.
    logEl.querySelectorAll(".ca-opts").forEach(function (b) { b.remove(); });
    addMsg(text, "user"); lastUserText = text;
    if (rzOn()) { if (rzBusy) return; rozmowa(text, function () { onUserOld(text); }); return; }
    onUserOld(text);
  }
  function onUserOld(text) {
    var rules = function () { Promise.all([loadStations(), loadStops()]).then(function () { handle(text); }).catch(function () { addMsg("Nie udało się wczytać listy stacji. Spróbuj ponownie za chwilę.", "bot"); }); };
    if (trainQ(text) || (st && st.pending && st.pending.kind === "trainStation")) { rules(); return; }   // TODO 125 (d): bez modelu AI
    if (navHit(fold(text)) || lineDelayQ(text) || (st && st.pending && st.pending.kind === "lineStation")) { rules(); return; }   // TODO 228: „gdzie co jest” — od razu, bez modelu AI (nie zużywa limitu)
    if (aiOn() && by184()) { Promise.all([loadStations(), loadStops()]).then(function () { if (stops184(text)) handle(text); else askAi(text, rules); }).catch(function () { askAi(text, rules); }); return; }
    if (aiOn()) { askAi(text, rules); return; }
    rules();
  }
  // 🧠 TODO 82 (wariant B, profil autora): swobodne prośby o połączenia → /api/asystent (model rozumie, liczą nasze algorytmy);
  // gdy to nie prośba o połączenie (np. „jak to działa”) albo błąd — dotychczasowe reguły
  function aiOn() { return true; }   // 24.11 (v6.88): dla wszystkich, także bez profilu (limity po stronie serwera)
  function askAi(text, fallback) {
    var w = addMsg("🧠 Sprawdzam połączenia, objazdy i rozkład…", "bot", true); w.classList.add("ca-wait");
    var ctl = typeof AbortController === "function" ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, 90000) : null;
    fetch("/api/asystent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: (window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()) || "", text: text, lang: chatLang(text), chat: betaChat() ? 1 : 0, hist: betaChat() ? memLog.slice(-7, -1).map(function (m) { return { w: m.w, t: String(m.t || "").slice(0, 300) }; }) : undefined }), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json().catch(function () { return null; }); })
      .then(function (j) {
        if (tm) clearTimeout(tm); w.remove();
        if (j && j.ok && j.text) {
          addMsg(j.text, "bot");
          if (j.chat) return;   // TODO 231 (a): odpowiedź rozmowy — bez dalszych kroków
          // 12.12: trasa z odpowiedzi serwera → stan rozmowy („a teraz sprawdź powrót”)
          if (j.q && j.q.from && j.q.to && st) { st.from = j.q.from; st.to = j.q.to; st.via = null; if (j.q.date) st.date = j.q.date; st.time = null; st.pending = null; saveCtxSoon(); }
          // 16.12 (czat autora: „nie wyświetlamy już wyników w planerze? nie pojawia się przycisk planera”): pod wynikiem
          // przyciski — ten sam wynik w planerze oraz wariant z komunikacją miejską (pociąg + autobus/tramwaj, sama dobiera sieć)
          if (j.q && j.q.from && j.q.to) {
            var hh = /^\d{1,2}:\d{2}$/.test(j.q.arrive || "") ? j.q.arrive : /^\d{1,2}:\d{2}$/.test(j.q.time || "") ? j.q.time : null, by = !!(hh && hh === j.q.arrive);
            if (hh && hh.length === 4) hh = "0" + hh;
            var pq = new URLSearchParams(); pq.set("from", j.q.from.name); if (j.q.from.id) pq.set("fromId", j.q.from.id); pq.set("to", j.q.to.name); if (j.q.to.id) pq.set("toId", j.q.to.id);
            var gq = new URLSearchParams(); gq.set("gzFrom", j.q.from.name); gq.set("gzTo", j.q.to.name);
            if (j.q.exclude && j.q.exclude.length) pq.set("exclude", j.q.exclude.join(","));
            [pq, gq].forEach(function (u) { if (j.q.date) u.set("date", j.q.date); if (hh) { u.set("time", hh); if (by) u.set("by", "1"); } });
            pq.set("auto", "1");
            addOptions([
              { label: "🔎 Pokaż w planerze", primary: true, onClick: function () { closePanel(); location.href = "/planer/?" + pq.toString(); } },
              { label: "🚆🚌 Z komunikacją miejską", onClick: function () { closePanel(); location.href = "/planer/?" + gq.toString() + "#gzm"; } }
            ]);
          }
          return;
        }
        if (j && j.error && !j.reason) { addMsg("🧠 " + j.error, "bot"); }
        fallback();
      })
      .catch(function () { if (tm) clearTimeout(tm); w.remove(); fallback(); });
  }

  // „Powrót” — ta sama trasa w drugą stronę; termin z wypowiedzi albo pytamy.
  var RETURN_RE = / (powrot\w*|z powrotem|wracam|wracamy|wrocic|wroce|wrocimy|droga powrotna) /;
  function returnTrip(text) {
    if (!st.from || !st.to) { addMsg("Najpierw napisz, skąd i dokąd jedziesz — wtedy znajdę też powrót.", "bot"); return; }
    var a = st.from; st.from = st.to; st.to = a;
    var p = text ? parse(text) : { exclude: [], vague: [] };
    if (p.date) st.date = p.date;
    st.time = p.time || null; st.by = !!p.by;
    addMsg("Podróż powrotna: " + st.from.name + " → " + st.to.name + ".", "bot");
    if (!st.time) { askTime("Kiedy wracasz? Kliknij albo napisz np. „dziś o 16”, „jutro o 8”.", true); return; }
    next();
  }

  // „Jak dodać do ulubionych / jak pilnować połączenia?” — klikalny samouczek
  // na właściwej stronie (tutorial.js → showHowTo). TEST: tylko profil autora.
  function howtoOn() { return true; }   // dla wszystkich od v5.25
  var HOWTO_FAV_RE = / (ulubion\w*|gwiazdk\w*|moich pociagow|moje pociagi|zapamietac (stacje|pociag)) /;
  var HOWTO_GUARD_RE = / (pilnow\w*|pilnuj\w*|strazni\w*|obserwowan\w*|przesiadk\w* zagrozon\w*) /;
  var HOWTO_ASK_RE = / (jak|gdzie|co zrobic|pomoc|pomocy|samouczek|instrukcj\w*) /;
  function howtoOffer(only) {
    var opts = [];
    if (!only || only === "ulubione") opts.push({ label: "⭐ " + "Pokaż, jak dodać stację lub pociąg do ulubionych", primary: only === "ulubione", onClick: function () { addMsg("Pokaż: ulubione", "user"); runHowTo("ulubione"); } });
    if (!only || only === "pilnuj") opts.push({ label: "🛡️ " + "Pokaż, jak pilnować połączenia", primary: only === "pilnuj", onClick: function () { addMsg("Pokaż: pilnowanie połączenia", "user"); runHowTo("pilnuj"); } });
    addOptions(opts);
  }
  function runHowTo(topic) {
    addMsg("Już pokazuję — podświetlę po kolei, co kliknąć.", "bot");
    closePanel();
    if (window.showHowTo) window.showHowTo(topic);
    else location.href = (topic === "pilnuj" ? "/planer/" : "/") + "?jak=" + topic;
  }
  // ---------- 🧭 TODO 228 (notatka 14.12 tnwsmf): „gdzie kliknąć, żeby wejść w profil?” — pytania o to, gdzie co jest
  // w aplikacji, zamiast szukania stacji. Odpowiedź + przycisk „Otwórz”. Autor i testerzy (wczesne funkcje).
  function betaChat() { try { return localStorage.getItem("showVersionBadge") === "1" || localStorage.getItem("earlyTester") === "1"; } catch (e) { return false; } }
  var NAV_ASK_RE = / (jak|gdzie|gdzies|co (kliknac|klikn\w*|nacisn\w*)|klik\w*|wejsc|wejde|wchodz\w*|otworz\w*|znajd\w*|znalezc|przejsc|przejde|jest|ustawic|ustawi\w*|zmienic|zmieni\w*|wlaczyc|wlacz\w*|wylacz\w*|dodac|pokaz\w*) /;
  var NAV = [
    { re: / (profil\w*|token\w*|konto|konta|koncie|zaloguj\w*|logowan\w*|ustawien\w*) /, a: "👤 Profil: stuknij Menu ☰ (prawy dolny róg ekranu) → 👤 Profil. Tam jest Twój token (ten sam na każdym urządzeniu), ustawienia i ekran startowy.", href: "/profil/", lbl: "👤 Otwórz Profil" },
    { re: / (startow\w*|na start\w*|pierwsz\w* (zakladk\w*|ekran\w*|stron\w*)|otwiera\w* (sie )?(na|jako)) /, a: "🏁 Ekran startowy wybierasz w Profilu: Menu ☰ → 👤 Profil → „Ekran startowy”.", href: "/profil/", lbl: "👤 Otwórz Profil" },
    { re: / (jezyk\w*|language|angielsk\w*|niemieck\w*|czesk\w*|ukrainsk\w*|hiszpansk\w*) /, a: "🌐 Język zmieniasz przyciskiem 🌐 w prawym górnym rogu ekranu.", href: null },
    { re: / (dziennik\w*|historia podrozy|moje podroze) /, a: "📓 Dziennik podróży: dolny pasek → 📓 Dziennik (albo Menu ☰ → 📓 Dziennik).", href: "/dziennik/", lbl: "📓 Otwórz Dziennik" },
    { re: / (planer\w*|wyszukiwark\w*|zaplanowac|zaplanuj\w*) /, a: "🧭 Planer: dolny pasek → 🧭 Planer. Wpisujesz skąd i dokąd — pociągi, autobusy i tramwaje dobieram sam.", href: "/planer/", lbl: "🧭 Otwórz Planer" },
    { re: / (rozklad\w*|odjazd\w* z przystank\w*|lini\w* (autobus|tramwaj)\w*|numer\w* lini\w*|przystank\w*) /, a: "🕒 Odjazdy i rozkłady: Menu ☰ → 🕒 Odjazdy i rozkłady (albo w Planerze przycisk 🕒 Rozkłady). Jedno pole: wpisz stację, przystanek albo numer linii.", href: "/rozklady/", lbl: "🕒 Otwórz Rozkłady", beta: true },
    { re: / (tablic\w*|odjazd\w* ze stacji) /, a: "🚉 Tablica odjazdów: dolny pasek → 🚉 Tablica, potem wpisz stację.", href: "/", lbl: "🚉 Otwórz Tablicę" },
    { re: / (powiadomien\w*|notyfikac\w*|alarm\w*) /, a: "🔔 Powiadomienia włączasz w 🛡️ Pilnowane (Planer → zakładka Pilnowane) — przycisk nad listą pilnowanych połączeń. Telefon zapyta o zgodę.", href: "/planer/#pilnowane", lbl: "🛡️ Otwórz Pilnowane" },
    { re: / (zainstal\w*|instalac\w*|ekran\w* (glown\w*|poczatkow\w*)|ikon\w* (na|aplikac)\w*|jako aplikac\w*) /, a: "📲 Instalacja: Android (Chrome) — menu ⋮ → „Zainstaluj aplikację”. iPhone (Safari) — Udostępnij ⬆️ → „Do ekranu początkowego”, potem otwieraj z ikony.", href: null },
    { re: / (kontakt\w*|zglos\w*|uwag\w*|napisac do (was|autora|tworcy)|blad\w* w aplikac\w*) /, a: "💬 Uwagi i kontakt: Menu ☰ → 💬 Uwagi i kontakt.", href: "/kontakt/", lbl: "💬 Otwórz Kontakt" },
    { re: / (moje pociagi|moich pociag\w*|moje stacje) /, a: "🚆 Moje pociągi i stacje: dolny pasek → 🚆 Moje.", href: "/moje-pociagi/", lbl: "🚆 Otwórz Moje" },
    { re: / (rodo|prywatnos\w*|usunac (dane|profil)) /, a: "🔒 RODO i prywatność: Menu ☰ → 🔒 RODO i prywatność.", href: "/kontakt/#rodo", lbl: "🔒 Otwórz" }
  ];
  function navHit(f) {
    var s = " " + f + " ";
    if (!betaChat() || !NAV_ASK_RE.test(s)) return null;
    for (var i = 0; i < NAV.length; i++) if (NAV[i].re.test(s)) return NAV[i];
    return null;
  }
  function navAnswer(text, f) {
    var n = navHit(f); if (!n) return false;
    var p = parse(text), known = function (x) { return x && (matchStation(x).exact || matchStop(x).exact); };
    if ((p.from && p.to) || known(p.to) || known(p.from)) return false;   // to jednak trasa („jak dojść do przystanku Rynek”)
    addMsg(n.a, "bot");
    if (n.href && location.pathname + location.hash !== n.href) addOptions([{ label: n.lbl, primary: true, onClick: function () { closePanel(); location.href = n.href; } }]);
    return true;
  }
  // ---------- 💡 Jak to działa? — pytania o serwis (dla wszystkich od v5.65) ----------
  function faqOn() { return true; }
  var FAQ = [
    { id: "best", label: "💡 Najlepsze połączenie dla mnie",
      re: / (najlepsz\w*|lepsz\w* polaczen\w*|porad\w*|wskazowk\w*|co (moge|mam|powinienem|powinnam) (zrobic|ustawic)|podzialac|optymal\w*|dopasowac|trafn\w*) /,
      a: "💡 Jak dostać najlepsze połączenie dla siebie:\n1. Ustaw 🏠 Dom i 🏢 Pracę (planer 🚆🚌 → 🎛️ Moje preferencje → Moje miejsca) — liczę wtedy od Twoich drzwi.\n2. Zmierz raz swoje dojście (⚙️ Więcej opcji → zmierz dojście) albo wpisz czas „na sztywno” przy miejscu — to najbardziej poprawia trafność.\n3. Ustaw tempo chodzenia (🏃 szybkie / 🚶 zwykłe / 🐢 spokojne) i ♿ „Unikaj schodów”, jeśli trzeba.\n4. Odznacz środki transportu, których nie chcesz (np. bez tramwajów).\n5. ☆ przy odjeździe = ulubiona linia w tym kierunku — propozycje pokażą tylko ją.\n6. ⏮ / ⏭ — wcześniejsze i późniejsze połączenia; w planerze pociągów ⚡ i 🔁 pokazują szybszą alternatywę.\n7. Wybrane połączenie: 🛡️ Pilnuj + ⏰ przypomnienie — powiem, kiedy wyjść i czy przesiadka jest zagrożona." },
    { id: "walk", label: "🚶 Jak liczysz dojście",
      re: / (dojsc\w*|dojdz\w*|dojscie|pieszo|chodzen\w*|chodzi\w*|marsz\w*|z peronu|od peronu|tempo|schod\w*|swiatl\w*) /,
      a: "🚶 Dojście liczę po prawdziwej sieci chodników z mapy OpenStreetMap — od peronu (albo Twojego adresu / Domu) do słupka przystanku.\n• tempo 1,2 m/s (ok. 4,3 km/h); 🏃 szybkie −20%, 🐢 spokojne +30% (🎛️ Moje preferencje),\n• +1 min za schody, przejście podziemne albo kładkę,\n• +30 s za każde przejście ze światłami 🚦,\n• przy stacji zakres „od–do”, bo zależy od peronu,\n• ♿ „Unikaj schodów” wybiera drogę przez windę lub pochylnię, a ⚠️ ostrzega, gdy jej nie ma.\nTwoje pomiary i czasy wpisane „na sztywno” mają pierwszeństwo przed wyliczeniem. Litera „B” = mapa nie zna drogi, czas jest szacunkowy." },
    { id: "search", label: "🔎 Jak wyszukuję połączenia",
      re: / (wyszuk\w*|szukasz|szuka|algorytm\w*|ukladasz|liczysz polaczen\w*|kolejnosc\w*|propozycj\w*|dlaczego (ta|ten|taka|takie|to) (trasa|polaczeni\w*|wynik\w*)|najmniej chodzenia|raptor) /,
      a: "🔎 Jak szukam:\n• Pociągi — z planera PKP PLK (rozkład i opóźnienia), autobusy, tramwaje i trolejbusy — z rozkładu ZTM GZM.\n• W 🚆🚌 Pociąg + komunikacja miejska: liczę dojazd do kilku najbliższych stacji, pytam PLK o pociągi między nimi i dokładam dalszą drogę komunikacją albo pieszo. Równolegle szukam trasy samą komunikacją (do 2 przesiadek).\n• Odrzucam trasy bez sensu (cofanie się, wielkie objazdy) i gorsze od innych (wcześniejsze wyjście, a nie wcześniej na miejscu).\n• Pociąg idzie na górę, gdy jest najwyżej ok. 10 min / 15% wolniejszy — linijka przy wyniku mówi, co zdecydowało.\n• Do pierwszego autobusu czy tramwaju wsiadasz tam, skąd wychodzisz najpóźniej i najmniej chodzisz.\n• Gdy celem jest adres, pokazuję też „🚶 Najmniej chodzenia”." },
    { id: "data", label: "📂 Skąd mam dane",
      re: / (dane|danych|skad (wiesz|bierzesz|masz|sa)|aktualiz\w*|zrodl\w*|licencj\w*|gtfs|openstreetmap|osm|plk) /,
      a: "📂 Skąd dane:\n• pociągi — PKP Polskie Linie Kolejowe (rozkład i prognozy opóźnień),\n• autobusy, tramwaje, trolejbusy — otwarte dane ZTM GZM (GTFS, licencja CC BY 4.0); nowy rozkład co dzień o 6:00, zawsze z najbliższym weekendem,\n• pozycje pojazdów na żywo — strumień GTFS-RT ZTM,\n• dojścia, schody, światła — mapa OpenStreetMap,\n• adresy — wyszukiwarka Nominatim (OpenStreetMap),\n• dostępność stacji — link do Katalogu Stacji PKP PLK." },
    { id: "live", label: "● Na żywo i opóźnienia",
      re: / (na zywo|opozni\w*|prognoz\w*|spozni\w*|gdzie jest (autobus|tramwaj|pociag|pojazd)|wg rozkladu|przekreslon\w*) /,
      a: "● na żywo — ZTM podaje, gdzie jest pojazd i ile ma opóźnienia; przenoszę to na kolejne przystanki. Pociągi: prognoza PLK.\n„wg rozkładu” — dla tego kursu nie ma teraz danych na żywo.\nPrzekreślona godzina to planowa, obok — rzeczywista. Wyniki odświeżam same co kilka sekund." },
    { id: "status", label: "🟢🟡🔴 Co znaczą kolory",
      re: / (zdazysz|na styk|zagrozon\w*|kolor\w*|zielon\w*|zolt\w*|czerwon\w*|status\w*|zerwan\w*) /,
      a: "🟢 zdążysz — zapas większy niż potrzebny czas,\n🟡 na styk / zagrożona — zapas ledwo wystarcza albo pociąg już się spóźnia i może zjeść resztę,\n🔴 nie zdążysz / zerwana — po opóźnieniu zabraknie czasu.\nNa przesiadkę liczę 3 min (+2 przy zmianie peronu, więcej przy zmianie stacji), a z autobusem czy tramwajem — Twój czas dojścia. Bez opóźnień przesiadka z wystarczającym zapasem jest 🟢." },
    { id: "remind", label: "⏰ Przypomnienia",
      re: / (przypomn\w*|wyjsc\w* z domu|kiedy wyjsc|budzik\w*|powiadom\w*|push) /,
      a: "⏰ Przypomnienie o wyjściu: 30 i 15 min przed WYJŚCIEM (odjazd minus Twoje dojście). Gdy pociąg się spóźnia, przypomnienie przychodzi później; przy odwołaniu — od razu. Włączasz je przy połączeniu w 🛡️ Pilnowane (⏰). Powiadomienia o zagrożonej przesiadce przychodzą tylko przy zmianie sytuacji." },
    { id: "symbols", label: "🔤 Co znaczą oznaczenia",
      re: / (liter\w*|oznacz\w*|ikon\w*|symbol\w*|co znaczy|co oznacza|kropk\w*) /,
      a: "🔤 Oznaczenia:\n• D (fioletowe) — przystanek dalej niż zwykle od stacji,\n• B (pomarańczowe) — brak danych o drodze z peronu, czas szacunkowy; stuknij, żeby nam pomóc,\n• 🪜 schody, ⚠️♿ — z części peronów tylko po schodach,\n• 🚦 przejście ze światłami, 🚸 bez świateł, 🛤️ przez tory,\n• ★ / ☆ — ulubiona linia,\n• ● na żywo / ○ wg rozkładu,\n• 🔴 kropka przy „Moje preferencje” — ustawienia inne niż domyślne." },
    { id: "privacy", label: "👤 Profil i prywatność",
      re: / (profil\w*|token\w*|prywatn\w*|osobow\w*|rodo|zapisujesz|przechowujesz|urzadzen\w*) /,
      a: "👤 Bez profilu wszystko zostaje tylko w tej przeglądarce. Z profilem (anonimowy token, bez imienia i e-maila) ulubione, miejsca, pilnowane połączenia i ustawienia inne niż domyślne są na każdym Twoim urządzeniu. Szczegóły — w zakładce 🔒 RODO na stronie kontaktu." }
  ];
  // ===== TODO 125 (27.11, profil autora): pomysły z „Asystenta KD” — (a) zasady przewoźników z linkami, (e) jak pisać do asystenta,
  // (d) pytania o konkretny pociąg, (b) angielski, (c) mówienie po angielsku
  function authorChat() { return true; }   // TODO 98 + 125: dla wszystkich od 2.12 ok. 21:55 (decyzja autora po testach)
  var CARRIER_LINKS = [
    { label: "Koleje Śląskie ↗", url: "https://www.kolejeslaskie.pl" },
    { label: "POLREGIO ↗", url: "https://polregio.pl" },
    { label: "PKP Intercity ↗", url: "https://www.intercity.pl" }
  ];
  if (authorChat()) FAQ.push(
    { id: "rules", label: "🚲 Rowery, zwierzęta, bagaż", links: CARRIER_LINKS,
      re: / (rower\w*|zwierz\w*|pies|psa|psem|kot|kota|kotem|bagaz\w*|walizk\w*|hulajnog\w*|wozk\w*|narty|nart) /,
      a: "🚲 Rower, zwierzę, duży bagaż — zasady (czy potrzebny bilet, ile miejsc, kaganiec, transporter) ustala PRZEWOŹNIK, którym jedziesz, i różnią się między nimi. Nie zgaduję ich za Ciebie — sprawdź na stronie przewoźnika (przyciski niżej). Którym przewoźnikiem jedziesz, zobaczysz w wyniku wyszukiwania albo napisz numer pociągu, np. „gdzie jest 40450”." },
    { id: "lost", label: "🧳 Zgubiłem coś w pociągu", links: CARRIER_LINKS,
      re: / (zgubi\w*|zostawi\w*|zapomni\w*|zguba|znalezion\w*|biuro rzeczy) /,
      a: "🧳 Rzecz zostawiona w pociągu — zgłoś ją od razu PRZEWOŹNIKOWI tego pociągu (formularz albo infolinia na jego stronie, przyciski niżej). Przygotuj: numer pociągu, datę i godzinę, stację wsiadania i wysiadania, wagon i miejsce, opis rzeczy. Numer pociągu znajdziesz w 📓 Dzienniczku albo w 🕘 Ostatnich — albo napisz „gdzie jest 40450”, sprawdzę ten pociąg." },
    { id: "tickets", label: "🎫 Bilety i ulgi",  links: CARRIER_LINKS,
      re: / (bilet\w*|ulg\w*|cena|ceny|cennik\w*|kosztuj\w*|taryf\w*|miesieczn\w*) /,
      a: "🎫 Biletów nie sprzedaję. W menu ☰ „🎫 Dobierz bilet” podpowiem, jaki bilet pasuje do trasy. Ceny, ulgi i bilety okresowe — na stronach przewoźników (przyciski niżej)." },
    { id: "howto", label: "✍️ Jak pisać do asystenta",
      re: / (jak (pisac|pytac|rozmawiac|zapytac)|co (umiesz|potrafisz)|przyklad\w*|poradnik\w*) /,
      a: "✍️ Pisz albo mów (🎤) tak, jak do człowieka. Przykłady:\n• „z Tarnowskich Gór do Katowic jutro o 7”\n• „muszę być w Gliwicach na 8:00, jadę z Bytomia”\n• „z Zawiercia do Tarnowskich Gór, mam czas, mogę przez Częstochowę”\n• „gdzie jest 40450?”, „czy S1 o 6:07 z Chorzowa Batorego jedzie?”\n• „powrót jutro o 16”\n• „z domu do pracy” (gdy masz ustawione 🏠 i 🏢)\n• „z Katowic do Castoramy w Tychach” — miejsce po nazwie znajdę na mapie\n• „jak liczysz dojście?”, „co znaczą kolory?”\nGdy czegoś nie zrozumiem — dopytam i dam przyciski do wyboru. English works too: „from Katowice to Gliwice tomorrow at 8”." }
  );
  var FAQ_Q = / (jak|jakie|jaki|dlaczego|czemu|skad|co|czy|ile|po co|kiedy|w jaki sposob|wyjasnij|opowiedz|powiedz) /;
  function faqTopics(f) { return FAQ.filter(function (t) { return t.re.test(" " + f + " "); }); }
  function faqMenu(title) {
    addMsg(title || "O co chcesz zapytać? Możesz też napisać własnymi słowami, np. „jak liczysz dojście?”.", "bot");
    addOptions(FAQ.map(function (t) { return { label: t.label, onClick: function () { addMsg(t.label, "user"); faqAnswer(t); } }; }));
  }
  function faqAnswer(t) {
    addMsg(t.a, "bot");
    if (t.links) addOptions(t.links.map(function (l) { return { label: l.label, onClick: function () { try { window.open(l.url, "_blank", "noopener"); } catch (e) { location.href = l.url; } } }; }));
    var more = FAQ.filter(function (x) { return x !== t; }).slice(0, 3);
    addOptions(more.map(function (x) { return { label: x.label, onClick: function () { addMsg(x.label, "user"); faqAnswer(x); } }; })
      .concat([{ label: "💡 Inne pytanie", onClick: function () { addMsg("Inne pytanie", "user"); faqMenu(); } }, { label: "🚆 Szukam połączenia", onClick: function () { addMsg("Szukam połączenia", "user"); logEl.innerHTML = ""; greet(); } }]));
  }
  // pytanie o serwis (a nie trasa „z X do Y”)
  function faq(text, f) {
    if (!faqOn()) return false;
    var ask = /\?/.test(text) || FAQ_Q.test(" " + f + " ") || / (jak to dziala|co umiesz|wyjasnij) /.test(" " + f + " ");
    if (!ask) return false;
    // to jednak trasa: „z X do Y” albo „do <stacja/przystanek>” („jak dojść do Rynku”)
    var p = parse(text), known = function (x) { return x && (matchStation(x).exact || matchStop(x).exact); };
    if ((p.from && p.to) || known(p.to) || known(p.from)) return false;
    if (/ (jak to dziala|co umiesz|jak dziala serwis|jak dziala aplikacj\w*) /.test(" " + f + " ")) { faqMenu("Chętnie wyjaśnię. Wybierz temat albo zapytaj własnymi słowami:"); return true; }
    var hits = faqTopics(f); if (!hits.length) return false;
    faqAnswer(hits[0]);
    if (hits.length > 1) addOptions(hits.slice(1, 3).map(function (x) { return { label: "Także: " + x.label, onClick: function () { addMsg(x.label, "user"); faqAnswer(x); } }; }));
    return true;
  }
  function howto(f) {
    if (!howtoOn() || !HOWTO_ASK_RE.test(" " + f + " ")) return false;
    var fav = HOWTO_FAV_RE.test(" " + f + " "), grd = HOWTO_GUARD_RE.test(" " + f + " ");
    if (cityFixOn() && / adres\w* /.test(" " + f + " ")) { addMsg(ADDR_HELP, "bot"); return true; }
    if (fav && !grd) { addMsg("Ulubione stacje dodajesz gwiazdką ☆ nad tablicą odjazdów, a ulubione pociągi — gwiazdką ★ przy odjeździe. Pokazać krok po kroku?", "bot"); howtoOffer("ulubione"); return true; }
    if (grd && !fav) { addMsg("Połączenie pilnujesz z planera: wyszukaj je i przy wyniku kliknij 🛡️ Pilnuj. Pokazać krok po kroku?", "bot"); howtoOffer("pilnuj"); return true; }
    if (/ (pomoc|pomocy|samouczek|instrukcj\w*|co umiesz) /.test(" " + f + " ") || (fav && grd)) { addMsg("W czym pomóc? Mogę pokazać na stronie, co kliknąć:", "bot"); howtoOffer(null); return true; }
    return false;
  }
  // Licznik użyć (TODO 9): lokalnie, jeden zbiorczy wpis dziennie wysyłany następnego dnia (bez danych osobowych).
  function chatStatToday() { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date()); }
  function chatStatFlush() {
    try {
      var s = JSON.parse(localStorage.getItem("chatStat") || "null"), d = chatStatToday();
      if (s && s.date && s.date < d && s.n > 0) {
        localStorage.removeItem("chatStat");
        fetch("/api/chat-stat", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: s.date, n: s.n }) }).catch(function () {});
      } else if (s && s.date && s.date < d) localStorage.removeItem("chatStat");
    } catch (e) {}
  }
  function chatStatCount() {
    try {
      chatStatFlush();
      var d = chatStatToday(), s = JSON.parse(localStorage.getItem("chatStat") || "null");
      if (!s || s.date !== d) s = { date: d, n: 0 };
      s.n++; localStorage.setItem("chatStat", JSON.stringify(s));
    } catch (e) {}
  }
  try { setTimeout(chatStatFlush, 4000); } catch (e) {}
  // ===== TODO 125 (d): „gdzie jest 40450?”, „czy S1 o 6:07 z Chorzowa Batorego jedzie?”, „co z pociągiem 40450”
  var TRAINQ_WORDS = / (gdzie|czy|jedzie|jest|jada|opozn\w*|spozn\w*|pociag\w*|co z|status\w*|odwolan\w*|kursuje|bedzie|where|is|late|delay\w*|running) /;
  function trainQ(text) {
    if (!authorChat()) return null;
    var f = " " + fold(text) + " ";
    if (!TRAINQ_WORDS.test(f)) return null;
    var num = (String(text).match(/(?:^|[^\d:.])(\d{3,6})(?![\d:.])/) || [])[1];
    var line = (String(text).match(/\b(S ?\d{1,2})\b/i) || [])[1];
    var tm = (String(text).match(/\b(\d{1,2})[:.](\d{2})\b/) || []);
    if (num) return { num: num };
    if (line && tm[1]) return { line: line.replace(/\s/g, "").toUpperCase(), time: pad(+tm[1]) + ":" + tm[2] };
    return null;
  }
  function myTrainStation(num) {
    try {
      var list = JSON.parse(localStorage.getItem("rafstakMojePociagiV4") || "[]") || [];
      var hit = list.filter(function (x) { return String(x.trainNum || "").replace(/\D/g, "") === String(num); })[0];
      if (hit && hit.station) return hit.station;
    } catch (e) {}
    try {
      var g = window.GuardStore && GuardStore.all ? GuardStore.all() : [];
      for (var i = 0; i < g.length; i++) for (var j = 0; j < (g[i].legs || []).length; j++) { var l = g[i].legs[j]; if (l.train && String(l.train.number) === String(num) && l.board) return l.board.stationName; }
    } catch (e) {}
    return null;
  }
  function stationFromText(text) {
    var p = parse(text), cand = [p.from, p.to].concat((String(text).match(/(?:\bz|\bze|\bw|\bna|\bod)\s+(.+?)(?:\?|$| jedzie| o \d)/i) || []).slice(1));
    for (var i = 0; i < cand.length; i++) { if (!cand[i]) continue; var m = matchStation(cand[i]); if (m && m.exact) return m.exact.name || m.exact; }
    return null;
  }
  function trainAnswer(q, station) {
    var w = addMsg("🚆 Sprawdzam pociąg…", "bot", true); w.classList.add("ca-wait");
    var date = iso(today());
    var getNum = q.num ? Promise.resolve({ num: q.num }) :
      fetch("/api/departures?" + new URLSearchParams({ station: station, date: date, time: (function () { var m = +q.time.slice(0, 2) * 60 + +q.time.slice(3) - 6; m = (m + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); })(), limit: "20" }).toString())
        .then(function (r) { return r.json(); }).then(function (j) {
          // 30.11 (TODO 39): ±5 min — po zmianie rozkładu 13.12 godziny przesuwają się o kilka minut (S1 6:07 → 6:09), a ludzie pytają o stare
          var want = +q.time.slice(0, 2) * 60 + +q.time.slice(3), d = null, best = 99;
          (j && j.departures || []).forEach(function (x) {
            var t = (x.plannedTime || "").slice(0, 5); if (String(x.name || "").toUpperCase().indexOf(q.line) !== 0 || !/^\d\d:\d\d$/.test(t)) return;
            var diff = Math.abs(((+t.slice(0, 2) * 60 + +t.slice(3)) - want + 720 + 1440) % 1440 - 720);
            if (diff <= 5 && diff < best) { best = diff; d = x; }
          });
          return d ? { num: String(d.train), scheduleId: d.scheduleId, orderId: d.orderId, at: (d.plannedTime || "").slice(0, 5) } : null;
        });
    getNum.then(function (n) {
      if (!n) { w.remove(); addMsg("Nie znalazłem " + q.line + " o " + q.time + " na stacji " + station + " (dziś). Sprawdź godzinę albo napisz numer pociągu.", "bot"); return null; }
      var ids = n.orderId ? Promise.resolve({ ok: true, scheduleId: n.scheduleId, orderId: n.orderId }) :
        fetch("/api/v2/smart-lookup?" + new URLSearchParams({ train: n.num, station: station, date: date }).toString()).then(function (r) { return r.json(); });
      return ids.then(function (L) {
        if (!L || !L.ok) { w.remove(); addMsg("Nie znalazłem dziś pociągu " + n.num + " na stacji " + station + ". Sprawdź numer albo stację.", "bot"); return; }
        return fetch("/api/train-details?" + new URLSearchParams({ scheduleId: L.scheduleId || "", orderId: L.orderId, operatingDate: date, train: n.num }).toString()).then(function (r) { return r.json(); }).then(function (d) {
          w.remove();
          var route = (d && d.route) || [], me = route.filter(function (x) { return fold(x.stationName) === fold(station); })[0], o0 = route[0];
          var name = ((d && (d.category || "")) + " " + n.num + (d && d.name ? " " + d.name : "")).trim(), lines = ["🚆 " + name + (o0 && route.length ? " (" + o0.stationName + " → " + route[route.length - 1].stationName + ")" : "")];
          if (!d || d.error || !route.length) lines.push("PLK nie ma teraz danych o tym kursie.");
          else if (String(d.status || "").toUpperCase() === "X") lines.push("⚫ Odwołany (wg PLK).");
          else if (d.isFinished) lines.push("🏁 Zakończył bieg: " + (d.lastConfirmedStation || "") + " " + (d.lastConfirmedTime || ""));
          else if (!d.lastConfirmedStation) lines.push("⏳ Jeszcze nie wyruszył (start: " + (o0 ? o0.stationName + " " + (o0.plannedDeparture || o0.plannedTime || "") : "?") + ").");
          else lines.push("📍 Ostatnio: " + d.lastConfirmedStation + " " + (d.lastConfirmedTime || "") + (d.delay ? " · opóźnienie +" + d.delay + " min" : " · punktualnie"));
          if (me) {
            var pdp = me.plannedDeparture || me.plannedTime || "", dl = me.status === "confirmed" ? (me.departureDelay || 0) : (me.forecastDepartureDelay != null ? me.forecastDepartureDelay : (d.delay || 0));
            lines.push((me.status === "confirmed" ? "✔️ Odjechał ze stacji " : "🕒 Odjazd ze stacji ") + station + ": " + pdp + (dl ? " → ok. +" + dl + " min" : "") + (me.platform && me.platform !== "-" ? (/^BUS/i.test(me.platform) ? ", 🚌 autobus zastępczy" : ", peron " + me.platform) : ""));
          }
          (d && d.disruptions || []).slice(0, 2).forEach(function (x) { lines.push("⚠️ " + x.message); });
          if (n.at && q.time && n.at !== q.time) lines.splice(1, 0, "ℹ️ Nie ma " + q.line + " dokładnie o " + q.time + " — najbliższy odjeżdża o " + n.at + ".");
          lines.push("Dane: PKP PLK.");
          addMsg(lines.join("\n"), "bot");
          addOptions([{ label: "🚆 Cały bieg pociągu", primary: true, onClick: function () { location.href = "/train?" + new URLSearchParams({ train: n.num, station: station, date: date }).toString(); } }]);
        });
      });
    }).catch(function () { w.remove(); addMsg("Nie udało się sprawdzić pociągu — spróbuj za chwilę.", "bot"); });
  }
  // ===== TODO 232 (14.12, prośba autora): „ile spóźnia się dziś S1 do Gliwic?”, „jak jeździ tramwaj 6?” — opóźnienia LINII po nazwie.
  // Pociągi: jedna tablica odjazdów stacji (PLK) → najbliższe kursy linii w danym kierunku. Komunikacja GZM: dane ZTM na żywo
  // (bez PLK) → wszystkie kursy linii teraz na trasie. Autor i testerzy.
  var LD_WORDS = / (opozn\w*|spozn\w*|spoznia\w*|punktual\w*|jak jezdzi|jak jedzie|jak jada|jakie opozn\w*|ile ma|delay\w*|late) /;
  function lineDelayQ(text) {
    if (!betaChat()) return null;
    var f = " " + fold(text) + " ";
    if (!LD_WORDS.test(f) || /\b\d{1,2}[:.]\d{2}\b/.test(text) || /(?:^|[^\d:.])\d{4,6}(?![\d:.])/.test(text)) return null;   // godzina albo numer pociągu → stara ścieżka
    var tl = (String(text).match(/\b(SKA ?\d|K ?\d{1,2}P?|S ?\d{1,2}|RE ?\d{1,3}|KS ?\d{1,3})\b/i) || [])[1];
    if (tl) return { kind: "train", line: tl.replace(/\s/g, "").toUpperCase() };
    var m = / (tramwaj\w*|autobus\w*|trolejbus\w*|lini\w*|bus\w*) (nr |numer )?([a-z]{0,2}\d{1,3}[a-z]?) /.exec(f) || / (t\d{1,2}|m\d{1,2}|[a-z]{1,2}\d{1,3}|\d{1,3}) (tramwaj\w*|autobus\w*) /.exec(f);
    if (!m) return null;
    var kindW = m[1] && /^(t\d|m\d|[a-z]{1,2}\d|\d)/.test(m[1]) ? m[2] : m[1], lab = (m[1] && /^(t\d|m\d|[a-z]{1,2}\d|\d)/.test(m[1]) ? m[1] : m[3]).toUpperCase();
    return { kind: "city", line: lab, tram: /^tramwaj/.test(kindW), bus: /^(autobus|bus)/.test(kindW), trolley: /^trolejbus/.test(kindW) };
  }
  // rdzeń pierwszego słowa kierunku: „Wieliczki” → „wielic”, „Gliwic” → „gliw” (odmiana)
  function ldStem(s) { var w = fold(s).split(" ")[0] || ""; return w.length > 5 ? w.slice(0, Math.max(4, w.length - 3)) : w.slice(0, Math.max(4, w.length - 1)); }
  function ldDir(text) { var p = parse(text), d = p.to ? matchStation(p.to) : null; return { dir: d && d.exact ? (d.exact.name || d.exact) : (p.to || null), from: p.from || null }; }
  function lineDelayFlow(q, text) {
    var d = ldDir(text);
    if (q.kind === "city") return cityLineDelay(q, d, text);
    var sm = d.from ? matchStation(d.from) : null, station = sm && sm.exact ? (sm.exact.name || sm.exact) : null;
    if (!station) { var m2 = String(text).match(/(?:\bw|\bna|\bze|\bz)\s+(.+?)(?:\?|$| do | w stron)/i); if (m2) { var s2 = matchStation(m2[1]); if (s2 && s2.exact) station = s2.exact.name || s2.exact; } }
    if (station) { trainLineDelay(q, station, d.dir); return true; }
    st.pending = { kind: "lineStation", q: q, dir: d.dir };
    var mine = myStations().slice(0, 5);
    addMsg("Z której stacji sprawdzić " + q.line + (d.dir ? " w stronę: " + d.dir : "") + "? Napisz nazwę stacji.", "bot");
    if (mine.length) addOptions(mine.map(function (x) { return { label: x.name || x, onClick: function () { addMsg(x.name || x, "user"); st.pending = null; trainLineDelay(q, x.name || x, d.dir); } }; }));
    return true;
  }
  // linia kolejowa z tablicy: w nazwie („S1”, „S34 BIEGAŃSKI”) albo w kategorii (KMŁ „SKA1”, Polregio „K3”)
  function lineOf(x) { var c = String(x.category || "").toUpperCase(), n = String(x.name || "").toUpperCase().split(/\s+/)[0]; return /^(SKA\d|K\d{1,2}P?|S\d{1,2}|RE\d{1,3}|KS\d{1,3})$/.test(n) ? n : /^(SKA\d|K\d{1,2}P?)$/.test(c) ? c : n; }
  function trainLineDelay(q, station, dir) {
    var w = addMsg("🚆 Sprawdzam " + q.line + "…", "bot", true); w.classList.add("ca-wait");
    var now = new Date(), nm = (+now.toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit" })) * 60 + (+now.toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", minute: "2-digit" }).slice(-2)), t0 = Math.max(0, nm - 20);
    fetch("/api/departures?" + new URLSearchParams({ station: station, date: iso(today()), time: pad(Math.floor(t0 / 60)) + ":" + pad(t0 % 60), limit: "40" }).toString()).then(function (r) { return r.json(); }).then(function (j) {
      w.remove();
      var fd = dir ? ldStem(dir) : null;
      var all = (j && j.departures || []).filter(function (x) { return lineOf(x) === q.line && !x.terminates; });
      var list = fd ? all.filter(function (x) { return fold((x.destination || "") + " " + (x.via || "")).indexOf(fd) >= 0; }) : all;
      if (!list.length) { addMsg("Nie widzę teraz kursów " + q.line + " ze stacji " + station + (dir ? " w stronę: " + dir : "") + " (dziś, od " + pad(Math.floor(t0 / 60)) + ":" + pad(t0 % 60) + ")." + (fd && all.length ? " Są kursy " + q.line + " w inne strony — napisz kierunek inaczej albo bez kierunku." : " Sprawdź nazwę linii albo stację."), "bot"); return; }
      var lines = ["🚆 " + q.line + " — stacja " + station + (dir ? ", w stronę: " + dir : "") + " (wg PKP PLK):"];
      list.slice(0, 5).forEach(function (x) {
        var dl = +x.delay || 0, cx = String(x.status || "").toUpperCase() === "X";
        lines.push("• " + x.plannedTime + " → " + (x.destination || "?") + " (" + ((x.category || "") + " " + (x.train || "")).trim() + "): " + (cx ? "⚫ odwołany" : dl > 0 ? "🟡 +" + dl + " min" + (x.departureSource === "forecast" ? " (prognoza)" : "") : dl < 0 ? dl + " min" : "punktualnie") + (x.lastConfirmedStation ? " · ostatnio: " + x.lastConfirmedStation + " " + (x.lastConfirmedTime || "") : ""));
      });
      var ds = list.slice(0, 5).map(function (x) { return +x.delay || 0; }), mx = Math.max.apply(null, ds);
      lines.push(mx > 0 ? "Najwięcej teraz: +" + mx + " min." : "Na razie bez opóźnień.");
      addMsg(lines.join("\n"), "bot");
      addOptions([{ label: "🚉 Tablica: " + station, primary: true, onClick: function () { closePanel(); location.href = "/?station=" + encodeURIComponent(station); } }]);
    }).catch(function () { w.remove(); addMsg("Nie udało się pobrać odjazdów — spróbuj za chwilę.", "bot"); });
  }
  var ldNetP = {};
  function ldArea(text) { try { if (/ (krakow\w*|mpk|nowa huta|nowej hucie|bronowic\w*|wieliczk\w*|skawin\w*) /.test(" " + fold(text) + " ")) return "krk"; if (/ (katowic\w*|gzm|ztm|sosnowc\w*|gliwic\w*|bytom\w*|chorzow\w*|zabrz\w*|tych\w*) /.test(" " + fold(text) + " ")) return "gzm"; return localStorage.getItem("linieObszar") === "krk" ? "krk" : "gzm"; } catch (e) { return "gzm"; } }
  function ldNet(area) {
    var k = area + iso(today()); if (ldNetP[k]) return ldNetP[k];
    var j1 = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw 0; return r.json(); }); };
    ldNetP[k] = area === "krk" ? j1("/api/gzm-data/mlp/network/" + iso(today()) + ".json").catch(function () { return j1("/api/gzm-data/krk/network/" + iso(today()) + ".json"); }) : j1("/api/gzm-data/network/" + iso(today()) + ".json");
    ldNetP[k].catch(function () { delete ldNetP[k]; });
    return ldNetP[k];
  }
  function ldRt(area) {
    var g = function (u) { return fetch(u, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { return j && j.ok ? j.trips || {} : {}; }).catch(function () { return {}; }); };
    if (area !== "krk") return g("/api/gzm-rt?fc=1");
    return Promise.all([g("/api/krk-rt?f=A"), g("/api/krk-rt?f=T"), g("/api/krk-rt?f=M")]).then(function (v) { return Object.assign({}, v[0], v[1], v[2]); });
  }
  // TODO 232: tekst o opóźnieniach linii miejskiej (GZM albo Kraków + Małopolska); używa go zwykły czat i rozmówca (TODO 233)
  function cityLineText(q, dirName, area) {
    return Promise.all([ldNet(area), ldRt(area)]).then(function (v) {
      var j = v[0], rt = v[1], L = j.lines, want = {}, ql = String(q.line).toUpperCase();
      L.forEach(function (l, i) {
        var lab = String(l[0]).toUpperCase(), ty = +l[1];
        var ok = lab === ql || (area === "gzm" && (q.tram || (!q.bus && !q.trolley)) && /^\d+$/.test(ql) && lab === "T" + ql);
        if (ok && (!q.tram || ty === 0) && (!q.bus || ty === 3) && (!q.trolley || ty === 11)) want[i] = 1;
      });
      var where = area === "krk" ? "w Krakowie i Małopolsce" : "w komunikacji GZM (Śląsk)";
      // 14.12 (decyzja autora): nie zgadujemy — samo „6”, a jest i autobus 6, i tramwaj T6 → dopytać
      var kinds = {}; Object.keys(want).forEach(function (i) { kinds[+L[i][1]] = String(L[i][0]); });
      if (!q.tram && !q.bus && !q.trolley && Object.keys(kinds).length > 1) {
        var KN = { 0: "tramwaj", 3: "autobus", 11: "trolejbus" };
        return { ask: Object.keys(kinds).map(function (k) { return { kind: KN[k] || "autobus", label: kinds[k] }; }), where: where };
      }
      if (!Object.keys(want).length) return "Nie znam linii " + q.line + " " + where + "." + (area === "gzm" ? " Tramwaje mają w GZM literę T (np. T6)." : "");
      var byLine = {}, fd = dirName ? ldStem(dirName) : null, n0 = 0, bad = 0, noLive = 0;
      j.trips.forEach(function (tr) {
        var pat = j.pats[tr[0]], li = pat[0]; if (!want[li]) return;
        var x = rt[tr[2]];
        if (!x) { if (/^krkL:/.test(tr[2] || "")) noLive++; return; }
        var head = L[li][2] || "", key = String(L[li][0]) + "|" + head;
        if (fd && fold(head).indexOf(fd) < 0) { n0++; return; }
        var g = byLine[key] || (byLine[key] = { lab: L[li][0], head: head, d: [], x: 0 });
        if (x[1] === "X") { g.x++; return; }
        var m = Math.round((x[1] || 0) / 60);
        if (Math.abs(m) > 45) { bad++; return; }   // niewiarygodne (np. tramwaje krakowskie wieczorem: ±60–100 min)
        g.d.push(m);
      });
      var keys = Object.keys(byLine).filter(function (k) { return byLine[k].d.length || byLine[k].x; });
      if (!keys.length) return "Linia " + q.line + ": teraz nie widzę kursów na trasie z danymi na żywo" + (fd && n0 ? " w stronę: " + dirName + " (są w inne strony)" : "") + (noLive ? " — dla tej linii mamy tylko rozkład (bez danych na żywo)" : "") + (bad ? " (" + bad + " z niewiarygodnymi danymi pominąłem)" : "") + ".";
      var out = ["Linia " + keys.map(function (k) { return byLine[k].lab; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join(", ") + " " + where + " — teraz na trasie (na żywo):"];
      keys.sort().forEach(function (k) {
        var g = byLine[k], n = g.d.length, avg = n ? Math.round(g.d.reduce(function (a, b) { return a + b; }, 0) / n) : 0, mx = n ? Math.max.apply(null, g.d) : 0;
        out.push("• → " + g.head + ": " + n + " kurs" + (n === 1 ? "" : n < 5 ? "y" : "ów") + (n ? ", średnio " + (avg > 0 ? "+" + avg : avg) + " min, najwięcej " + (mx > 0 ? "+" + mx : mx) + " min" : "") + (g.x ? " · ⚫ odwołane: " + g.x : ""));
      });
      if (bad) out.push("Pominąłem " + bad + " kurs" + (bad === 1 ? "" : bad < 5 ? "y" : "ów") + " z niewiarygodnymi danymi.");
      out.push("Opóźnienie liczę z pozycji pojazdów; kursy bez danych na żywo pomijam.");
      return out.join("\n");
    });
  }
  function cityLineDelay(q, d, text) {
    var area = ldArea(text || ""), w = addMsg("🚋 Sprawdzam linię " + q.line + "…", "bot", true); w.classList.add("ca-wait");
    cityLineText(q, d.dir, area).then(function (t) {
      w.remove();
      if (t && t.ask) {
        addMsg("Linia " + q.line + " " + t.where + " to " + t.ask.map(function (a) { return a.kind + " " + a.label; }).join(" albo ") + ". Którą sprawdzić?", "bot");
        addOptions(t.ask.map(function (a) { return { label: (a.kind === "tramwaj" ? "🚋 " : a.kind === "trolejbus" ? "🚎 " : "🚌 ") + a.kind + " " + a.label, onClick: function () { addMsg(a.kind + " " + a.label, "user"); cityLineDelay({ kind: "city", line: a.label, tram: a.kind === "tramwaj", bus: a.kind === "autobus", trolley: a.kind === "trolejbus" }, d, text); } }; }));
        return;
      }
      addMsg("🚋 " + t, "bot");
      if (!/^Nie znam/.test(t)) addOptions([{ label: "🕒 Rozkład linii " + q.line, primary: true, onClick: function () { closePanel(); location.href = "/rozklady/?linia=" + encodeURIComponent(area === "gzm" && q.tram && /^\d+$/.test(q.line) ? "T" + q.line : q.line) + "&obszar=" + area; } }]);
    }).catch(function () { w.remove(); addMsg("Nie udało się pobrać danych na żywo — spróbuj za chwilę.", "bot"); });
    return true;
  }
  function trainFlow(q, text) {
    var station = stationFromText(text) || (q.num ? myTrainStation(q.num) : null);
    if (station) { trainAnswer(q, station); return true; }
    st.pending = { kind: "trainStation", q: q };
    var mine = myStations().slice(0, 5);
    addMsg("Z której stacji odjeżdża " + (q.num || q.line + " o " + q.time) + "? Napisz nazwę stacji.", "bot");
    if (mine.length) addOptions(mine.map(function (m) { return { label: m.name || m, onClick: function () { addMsg(m.name || m, "user"); st.pending = null; trainAnswer(q, m.name || m); } }; }));
    return true;
  }
  function handle(text) {
    chatStatCount();
    var f = fold(text);
    if (st.pending && st.pending.kind === "trainStation") {
      var tq = st.pending.q, sm = matchStation(text); st.pending = null;
      var sn = sm && sm.exact ? (sm.exact.name || sm.exact) : null;
      if (sn) return trainAnswer(tq, sn);
      addMsg("Nie rozpoznałem stacji „" + text + "”. Napisz pełną nazwę, np. „Chorzów Batory”.", "bot"); st.pending = { kind: "trainStation", q: tq }; return;
    }
    if (st.pending && st.pending.kind === "lineStation") {   // TODO 232
      var lq = st.pending, lsm = matchStation(text); st.pending = null;
      if (lsm && lsm.exact) return trainLineDelay(lq.q, lsm.exact.name || lsm.exact, lq.dir);
    }
    var ldq = !st.pending && lineDelayQ(text);
    if (ldq) return lineDelayFlow(ldq, text);
    var tqq = !st.pending && trainQ(text);
    if (tqq) { var pp = parse(text); if (!(pp.from && pp.to)) return trainFlow(tqq, text); }
    if (!st.pending && navAnswer(text, f)) return;   // TODO 228
    if (!st.pending && !/ (ulubion\w*|gwiazdk\w*|pilnow\w*|pilnuj\w*|adres\w*) /.test(" " + f + " ") && faq(text, f)) return;
    if (!st.pending && howto(f)) return;
    // 26.12: „wyjazd z … do … i powrót na 19:30” to nowa podróż, nie sam powrót
    // 27.12: „o 12 ruszam z TG … Bytomiu, o 16 chcę być z powrotem” (po innym wyszukiwaniu) to też nowa podróż —
    // sam powrót tylko wtedy, gdy wiadomość nie wymienia miejsca spoza ostatniej trasy
    if (RETURN_RE.test(" " + f + " ") && !/ (z|ze) .+ do /.test(" " + f + " ")) {
      var rw = /(powr[oó]t|z powrotem|wracam|wr[oó]ci[cć]|wr[oó]c[eę]|wr[oó]cimy|droga powrotna)/i.exec(text);
      var cut = rw ? Math.max.apply(null, [",", ";", ". ", " i ", " a "].map(function (x) { return text.lastIndexOf(x, rw.index); })) : -1;
      var rp = cut > 0 ? parse(text.slice(0, cut)) : null;   // przed powrotem jest własny początek drogi („ruszam z …”)
      if (!rp || !(rp.from || rp.to) || !/ (z|ze) /.test(" " + fold(text.slice(0, cut)) + " ")) return returnTrip(text);
      addMsg("Najpierw droga tam. O powrót zapytaj po wyszukaniu: „" + text.slice(cut).replace(/^[,;.\s]*(?:(?:i|a)\s+)?/i, "").replace(/\.$/, "") + "”.", "bot");
      st.from = st.to = null; text = text.slice(0, cut); f = fold(text);
    } else if (RETURN_RE.test(" " + f + " ")) {
      // godzina powrotu nie może trafić do podróży tam — odcinamy ją i mówimy, jak zapytać o powrót
      var back = /[,;.]?\s*(?:(?:i|a|oraz)\s+)?(?:powr[oó]t\w*|z powrotem|wracam\w*|wr[oó]ci[cć]|wr[oó]c[eę]|wr[oó]cimy|droga powrotna)[\s\S]*$/i.exec(text);
      if (back && / (z|ze) .+ do /.test(" " + fold(text.slice(0, back.index)) + " ")) {
        addMsg("Najpierw droga tam. O powrót zapytaj po wyszukaniu: „" + back[0].replace(/^[,;.\s]*(?:(?:i|a|oraz)\s+)?/i, "") + "”.", "bot");
        text = text.slice(0, back.index); f = fold(text);
      }
    }
    // odpowiedź pisana na pytanie z przyciskami („tak”, „nie, to mój cel”…)
    if (st.pending && st.pending.kind === "choice") {
      var cw = fold(text);
      var ch = st.pending.opts.filter(function (o) { return (o.words || []).some(function (x) { return cw === x || cw.indexOf(x + " ") === 0; }); })[0];
      st.pending = null;
      if (ch) return ch.onClick();
      // inna odpowiedź — traktujemy jak zwykłą wiadomość (poniżej)
    }
    if (st.pending && st.pending.kind === "date") {
      var pd = parse(text);
      if (pd.date) {
        st.date = pd.date; st.wdone.date = true; st.pending = null;
        if (pd.time) { st.time = pd.time; st.wdone.time = true; }
        return next();
      }
    }
    // odpowiedź na pytanie o godzinę
    if (st.pending && st.pending.kind === "time") {
      if (st.wizard && / (teraz|zaraz|juz) /.test(" " + f + " ")) { st.time = null; st.wdone.time = true; st.pending = null; return next(); }
      var pt = parse(" o " + text);
      if (pt.date) st.date = pt.date;
      if (pt.time) { st.time = pt.time; st.pending = null; return next(); }
      var tt = text.match(/(\d{1,2})(?:[:. ](\d{2}))?/);
      if (tt && +tt[1] <= 23) { st.time = pad(+tt[1]) + ":" + pad(tt[2] ? +tt[2] : 0); st.pending = null; return next(); }
    }
    if (st.pending && st.pending.kind === "transfer") {
      var tn = text.match(/(\d{1,3})/);
      if (tn) { return applyTransfer(+tn[1]) && next(); }
    }
    if (st.pending && (st.pending.kind === "from" || st.pending.kind === "to" || st.pending.kind === "via") && !/ (z|ze|od|do|przez) /.test(" " + f + " ")) {
      // Odpowiedź na pytanie o stację. Sama nazwa → tam, o co pytaliśmy.
      // Dwie stacje („tarnowskie góry lublin główny”) → cała trasa.
      // Nazwa z dodatkami („Bytom jutro o 7”) → niżej, przez parse (answerKind).
      if (cityFixOn() && st.pending.kind !== "via" && addrLike(text)) return resolveStation(st.pending.kind, cleanAddr(text), true) && next();
      var pa = parse(text);
      var extras = pa.date || pa.time || pa.direct || pa.transfer != null || pa.exclude.length || pa.vague.length;
      if (!extras) {
        var pickedOption = st.pending.options && st.pending.options.some(function (o) { return fold(o.name) === fold(text); });
        if (!pickedOption && st.pending.kind !== "via" && !matchStation(text).exact) {
          var sp2 = splitTwoStations(text);
          if (sp2 && sp2.score === 4) {
            startNewRoute();
            if (!resolveStation("from", sp2.from)) return;
            if (!resolveStation("to", sp2.to)) return;
            return next();
          }
        }
        return resolveStation(st.pending.kind, text, true) && next();
      }
    }
    if (st.pending && st.pending.kind === "addrfix") { fixAddr(text); return; }
    if (st.pending && st.pending.kind === "carrier") {
      var c0 = matchCarrier(text);
      if (c0) { addExclude(c0); st.pending = null; return next(); }
      askCarrier("Nie rozpoznałem przewoźnika „" + text + "”. Wybierz z listy albo wpisz inaczej.");
      return;
    }

    var p = parse(text);
    // Obcy język sprawdzamy, zanim spróbujemy czytać same nazwy stacji
    // („from Katowice to Gliwice” to nie jest trasa z polskiego zdania).
    if (looksForeign(text) && !p.from && !p.to) { addMsg(T("chat.notUnderstood"), "bot"); return; }
    // Odpowiedź na „Skąd/Dokąd jedziesz?” z dodatkami („Lublin Główny przez
    // Kielce”, „Bytom jutro o 7”) — to uzupełnienie bieżącej trasy, a nie
    // nowe wyszukiwanie: nazwa z początku trafia tam, o co pytaliśmy.
    var answerKind = null;
    if (st.pending && (st.pending.kind === "from" || st.pending.kind === "to") && !p.from && !p.to && p.lead) {
      answerKind = st.pending.kind;
      delete p.bare;
    }
    if (p.bare && !p.from && !p.to) {
      // Najpierw: czy cała fraza to JEDNA stacja („Tarnowskie Góry”)?
      var whole1 = matchStation(p.bare);
      var sp = whole1.exact ? null : splitTwoStations(p.bare);
      if (sp && sp.score >= 3) { p.from = sp.from; p.to = sp.to; }
      else {
        var one = matchStation(p.bare);
        if (one.exact || one.options) return askDirection(p, p.bare);
        // nie wiemy, co to jest — nie zmieniamy niczego po cichu
        startNewRoute();
        st.date = p.date || null; st.time = p.time || null; st.by = !!p.by;
        addMsg("Nie rozpoznałem stacji w „" + p.bare + "”.", "bot");
        askStation("from", "Skąd jedziesz? Kliknij albo wpisz nazwę stacji, np. „z Bytomia do Gliwic”.");
        return;
      }
    }
    var any = p.from || p.to || p.via || p.date || p.time || p.transfer != null || p.direct || p.exclude.length || p.vague.length;
    if (!any) {
      if (looksForeign(text) || (window.I18n && I18n.getLang() !== "pl")) { addMsg(T("chat.notUnderstood"), "bot"); return; }
      addMsg("Nie zrozumiałem. Napisz np. „z Tarnowskich Gór do Katowic jutro o 7” albo — po wyszukaniu — „powrót o 16”.", "bot");
      if (!st.from) askStation("from", "Albo zacznijmy po kolei: skąd jedziesz?");
      return;
    }
    if (p.from || p.to) startNewRoute();
    if (p.date) st.date = p.date;
    if (p.time) { st.time = p.time; st.by = !!p.by; }
    if (p.direct) st.direct = true;
    p.exclude.forEach(addExclude);
    // Wszystko, co padło w wiadomości, idzie do KOLEJKI rozpatrywanej po
    // kolei w next(): stacje (z ewentualnym dopytaniem), potem przewoźnik,
    // przesiadka i pora. Wcześniej pytanie o porę („ostatnie połączenie”)
    // albo o jedną ze stacji kończyło obsługę i reszta wiadomości przepadała.
    st.queue = [];
    if (answerKind) st.queue.push({ kind: answerKind, phrase: p.lead });
    if (p.from) st.queue.push({ kind: "from", phrase: p.from });
    if (p.to) st.queue.push({ kind: "to", phrase: p.to });
    if (p.via) st.queue.push({ kind: "via", phrase: p.via });
    var vagueCarrier = p.vague.filter(function (v) { return v.kind === "carrier"; })[0];
    if (vagueCarrier) st.askCarrierText = vagueCarrier.text;
    if (p.transfer != null) { if (TRANSFER_OPTIONS.indexOf(p.transfer) >= 0) st.transfer = p.transfer; else st.badTransfer = true; }
    if (p.vague.some(function (v) { return v.kind === "time"; }) && !p.time) { st.time = null; st.needTime = true; }
    next();
  }

  // „bytom szklarska poręba górna” → szukamy podziału, w którym OBIE części
  // są stacjami (najlepiej dokładnie). Brak pewnego podziału = null (pytamy).
  function splitTwoStations(phrase) {
    var w = phrase.split(/\s+/).filter(Boolean);
    var best = null;
    for (var k = 1; k < w.length; k++) {
      var a = matchStation(w.slice(0, k).join(" ")), b = matchStation(w.slice(k).join(" "));
      var sa = a.exact ? 2 : a.options ? 1 : 0, sb = b.exact ? 2 : b.options ? 1 : 0;
      if (!sa || !sb) continue;
      if (!best || sa + sb > best.score) best = { score: sa + sb, from: w.slice(0, k).join(" "), to: w.slice(k).join(" ") };
    }
    return best;
  }
  // Nowa trasa = nowe wyszukiwanie od zera: nic z poprzedniej rozmowy (stacje,
  // termin, „tylko bezpośrednie”, wykluczeni przewoźnicy, czas przesiadki) nie
  // przechodzi po cichu. Poprzednia stacja początkowa jest tylko PROPOZYCJĄ
  // do kliknięcia, gdy trzeba o nią zapytać.
  function startNewRoute() {
    st.prevFrom = st.from || st.prevFrom || null;
    st.from = null; st.to = null; st.via = null; st.date = null; st.time = null; st.by = false;
    st.direct = false; st.exclude = []; st.transfer = null;
    st.wizard = false; st.wdone = {};
    st.queue = []; st.askCarrierText = null; st.badTransfer = false; st.needTime = false;
  }
  // Jedna stacja bez „z/do” — nie zgadujemy kierunku.
  function askDirection(p, phrase) {
    startNewRoute();
    st.direct = !!p.direct; st.date = p.date || null; st.time = p.time || null; st.by = !!p.by;
    p.exclude.forEach(addExclude);
    if (p.transfer != null && TRANSFER_OPTIONS.indexOf(p.transfer) >= 0) st.transfer = p.transfer;
    // Od samej stacji prowadzimy krok po kroku (kreator) — o to, co już
    // padło w wiadomości (np. „jutro o 7”), nie pytamy drugi raz.
    st.wizard = true;
    if (st.exclude.length) st.wdone.carrier = true;
    askChoice("„" + phrase + "” — czy stąd jedziesz?", [
      { label: "✅ Tak, stąd jadę", primary: true, words: ["tak", "stad", "z tad"], onClick: function () { if (resolveStation("from", phrase)) next(); } },
      { label: "🏁 Nie, to mój cel podróży", words: ["nie", "cel", "tam"], onClick: function () { if (resolveStation("to", phrase)) next(); } },
      { label: "🚉 Pokaż tablicę odjazdów", words: ["tablica", "tablice", "tablicy", "odjazdy", "pokaz tablice"], onClick: function () { openBoard(phrase); } },
      { label: "✏️ Wpiszę jeszcze raz", words: [], onClick: function () { st.wizard = false; addMsg("Napisz np. „z Bytomia do Gliwic jutro o 7”.", "bot"); if (inputEl) inputEl.focus(); } }
    ]);
  }

  // Pytanie z przyciskami, na które można też ODPISAĆ („tak”, „nie”…) —
  // words: początki odpowiedzi pasujące do danej opcji.
  function askChoice(question, opts) {
    addMsg(question, "bot");
    st.pending = { kind: "choice", opts: opts };
    addOptions(opts.map(function (o) {
      return { label: o.label, primary: o.primary, onClick: function () {
        addMsg(o.label.replace(/^[^\s\wąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+\s*/, ""), "user");
        st.pending = null; o.onClick();
      } };
    }));
  }

  // Tablica odjazdów stacji (tablica wczytuje ?station= przy starcie).
  function openBoard(phrase) {
    var goBoard = function (s) {
      addMsg("Otwieram tablicę odjazdów: " + s.name + "…", "bot");
      flushCtxToProfile(true);
      location.href = "/?station=" + encodeURIComponent(s.name);
    };
    var m = matchStation(phrase);
    if (m.exact) return goBoard(m.exact);
    if (m.options) {
      addMsg("Którą stację pokazać?", "bot");
      addOptions(m.options.map(function (s) { return { label: s.name, onClick: function () { addMsg(s.name, "user"); goBoard(s); } }; }));
      return;
    }
    addMsg("Nie znalazłem stacji „" + phrase + "”.", "bot");
  }

  // ---------- kreator krok po kroku ----------
  // Po ustaleniu skąd/dokąd pytamy po kolei o resztę formularza planera:
  // data → godzina → przez → przewoźnicy → tylko bezpośrednie → przesiadka.
  // Zwraca true, gdy zadał pytanie (czekamy na odpowiedź).
  function wizardStep() {
    var d = st.wdone;
    if (!d.date) { if (st.date) d.date = true; else { askDate(); return true; } }
    if (!d.time) { if (st.time) d.time = true; else { askWizardTime(); return true; } }
    if (!d.via) {
      if (st.via) d.via = true;
      else {
        askChoice("Czy jedziesz przez konkretną stację?", [
          { label: "Nie, bez stacji pośredniej", words: ["nie", "bez"], onClick: function () { d.via = true; next(); } },
          { label: "Tak, wybiorę stację", words: ["tak"], onClick: function () { d.via = true; askStation("via", "Przez którą stację? Kliknij albo wpisz nazwę."); } }
        ]);
        return true;
      }
    }
    if (!d.carrier) {
      if (st.exclude.length) d.carrier = true;
      else {
        askChoice("Czy wykluczyć jakiegoś przewoźnika?", [
          { label: "Nie, wszyscy przewoźnicy", words: ["nie", "wszyscy"], onClick: function () { d.carrier = true; next(); } },
          { label: "Tak, wybiorę", words: ["tak"], onClick: function () { d.carrier = true; askCarrier(); } }
        ]);
        return true;
      }
    }
    if (!d.direct) {
      if (st.direct) { d.direct = true; d.transfer = true; }
      else {
        askChoice("Tylko połączenia bezpośrednie (bez przesiadek)?", [
          { label: "Nie, mogą być przesiadki", words: ["nie", "moga"], onClick: function () { d.direct = true; next(); } },
          { label: "Tak, tylko bezpośrednie", words: ["tak", "tylko"], onClick: function () { st.direct = true; d.direct = true; d.transfer = true; next(); } }
        ]);
        return true;
      }
    }
    if (!d.transfer) {
      if (st.transfer != null) d.transfer = true;
      else {
        st.pending = { kind: "transfer" };
        addMsg("Ile minut potrzebujesz na przesiadkę?", "bot");
        var opts = [{ label: "Jak w planerze (domyślnie)", onClick: function () { addMsg("Jak w planerze", "user"); d.transfer = true; st.pending = null; next(); } }];
        TRANSFER_OPTIONS.filter(function (n) { return n > 0 && n <= 30; }).forEach(function (n) {
          opts.push({ label: n + " min", onClick: function () { addMsg(n + " min", "user"); st.transfer = n; d.transfer = true; st.pending = null; next(); } });
        });
        addOptions(opts);
        return true;
      }
    }
    st.wizard = false;
    return false;
  }
  function askDate() {
    st.pending = { kind: "date" };
    addMsg("Kiedy jedziesz? Kliknij albo napisz, np. „15.11”, „w piątek”.", "bot");
    var names = ["Dziś", "Jutro", "Pojutrze"], opts = [];
    for (var i = 0; i < 7; i++) {
      (function (i) {
        var d = today(); d.setDate(d.getDate() + i);
        var label = i < 3 ? names[i] : plDate(iso(d));
        opts.push({ label: label, onClick: function () { addMsg(label, "user"); st.date = iso(d); st.wdone.date = true; st.pending = null; next(); } });
      })(i);
    }
    opts.push({ label: "✏️ Inna data", onClick: function () { addMsg("Inna data", "user"); addMsg("Napisz datę, np. „15.11” albo „15 listopada”.", "bot"); if (inputEl) inputEl.focus(); } });
    addOptions(opts);
  }
  function askWizardTime() {
    st.pending = { kind: "time" };
    addMsg("Od której godziny szukać? Kliknij albo napisz, np. „7:45”, „po siedemnastej”.", "bot");
    var opts = [];
    var setT = function (label, t) { return { label: label, onClick: function () { addMsg(label, "user"); st.time = t; st.wdone.time = true; st.pending = null; next(); } }; };
    if (!st.date || st.date === iso(today())) opts.push(setT("Teraz", null));
    opts.push(setT("Od pierwszego pociągu", "00:00"));
    ["05:00", "06:00", "07:00", "08:00", "10:00", "12:00", "14:00", "15:00", "16:00", "17:00", "18:00", "20:00"].forEach(function (t) { opts.push(setT(t, t)); });
    opts.push({ label: "✏️ Inna godzina", onClick: function () { addMsg("Inna godzina", "user"); addMsg("Wpisz godzinę, np. „7:45”.", "bot"); if (inputEl) inputEl.focus(); } });
    addOptions(opts);
  }

  // Przewoźnicy do kliknięcia (zamiast wpisywania nazwy).
  function askCarrier(msg) {
    st.pending = { kind: "carrier" };
    addMsg(msg || "Którego przewoźnika wykluczyć? Kliknij albo wpisz nazwę.", "bot");
    var seen = {};
    var opts = CARRIER_ALIASES.filter(function (a) {
      if (seen[a[1]] || st.exclude.some(function (x) { return x.code === a[1]; })) return false;
      seen[a[1]] = true; return true;
    }).map(function (a) {
      var c = { code: a[1], name: a[2] };
      return { label: c.name, onClick: function () { addMsg(c.name, "user"); addExclude(c); st.pending = null; next(); } };
    });
    opts.push({ label: "✏️ Inny — wpiszę", onClick: function () { addMsg("Inny", "user"); addMsg("Wpisz nazwę przewoźnika.", "bot"); if (inputEl) inputEl.focus(); } });
    addOptions(opts);
  }

  function applyTransfer(n) {
    if (TRANSFER_OPTIONS.indexOf(n) < 0) {
      askTransfer("Czas na przesiadkę mogę ustawić tylko na jedną z tych wartości — wybierz:");
      return false;
    }
    st.transfer = n; st.pending = null; return true;
  }
  function addExclude(c) { if (!st.exclude.some(function (x) { return x.code === c.code; })) st.exclude.push(c); }

  var KIND_LABEL = { from: "skąd jedziesz", to: "dokąd jedziesz", via: "przez którą stację" };
  // Zwraca true, gdy stacja ustalona; false, gdy trzeba dopytać (pytanie już zadane).
  function resolveStation(kind, phrase, fromAnswer) {
    // odpowiedź może być numerem opcji albo dokładną nazwą z listy
    if (fromAnswer && st.pending && st.pending.options) {
      var pick = st.pending.options.filter(function (o) { return fold(o.name) === fold(phrase); })[0];
      if (pick) { st[kind] = pick; st.pending = null; return true; }
    }
    var gzOk = gzChatOn() && kind !== "via";
    if (gzOk) {
      var pk = placeOf(phrase);
      if (pk && pk.unset) {
        st.pending = { kind: kind };
        addMsg("Nie masz jeszcze ustawionego miejsca „" + pk.name + "”. Ustaw je w planerze → 🚆🚌 Pociąg + komunikacja miejska → „Moje miejsca” albo napisz adres lub przystanek.", "bot");
        return false;
      }
      if (pk) { st[kind] = { gzm: true, place: pk.place, name: pk.name }; st.pending = null; return true; }
      if (st.pending && st.pending.options && fromAnswer) {
        var pk2 = st.pending.options.filter(function (o) { return fold(o.name) === fold(phrase); })[0];
        if (pk2) { st[kind] = pk2; st.pending = null; return true; }
      }
    }
    var m = matchStation(phrase);
    if (m.exact) { st[kind] = m.exact; st.pending = null; return true; }
    if (gzOk) {
      var ms = matchStop(phrase), adr = looksAddr(phrase);
      // TODO 98 (27.11, na żywo): „do Castoramy w Tychach” trafiało w przystanek „Tarnowskie Góry Castorama” — gdy w zdaniu jest
      // miasto, a przystanek leży w innym, szukamy miejsca na mapie w tym mieście
      var utown = poiLooks(phrase) ? townAfter(phrase) : null;
      if (ms.exact && !adr && utown && fold(ms.exact.name).indexOf(fold(utown)) !== 0) {
        var stopX = ms.exact, kd2 = kind, ph2 = phrase;
        poiOffer(kd2, ph2, function () {
          st.pending = { kind: kd2 };
          addMsg("Nie znalazłem „" + ph2 + "” w miejscowości " + utown + ". Jest przystanek „" + stopX.name + "” — o niego chodzi?", "bot");
          addOptions([{ label: "🚏 " + stopX.name, onClick: function () { addMsg(stopX.name, "user"); st[kd2] = { gzm: true, name: stopX.name }; st.pending = null; next(); } },
            { label: "📍 To adres", onClick: function () { addMsg("To adres", "user"); if (setAddrCore(kd2, ph2)) next(); } }]);
        });
        return false;
      }
      if (ms.exact && !adr) { st[kind] = { gzm: true, name: ms.exact.name }; st.pending = null; return true; }
      if (adr && !ms.exact && !m.options) {
        return setAddr(kind, phrase);
      }
      if (m.options && !adr) ms = { options: ms.full || [] };
      if (ms.exact || (ms.options && ms.options.length) || (m.options && adr)) {
        var list = [];
        if (ms.exact) list.push({ gzm: true, name: ms.exact.name, ico: "🚏" });
        (m.options || []).slice(0, 4).forEach(function (x) { list.push({ id: x.id, name: x.name, words: x.words, ico: "🚆" }); });
        (ms.options || []).forEach(function (x) { if (list.length < 8) list.push({ gzm: true, name: x.name, ico: "🚏" }); });
        if (adr) list.unshift({ gzm: true, addr: true, name: phrase.trim(), ico: "📍" });
        st.pending = { kind: kind, options: list };
        addMsg("„" + phrase + "” — chodzi o stację 🚆, przystanek 🚏 czy adres 📍" + (kind === "from" ? " (skąd)" : " (dokąd)") + "?", "bot");
        var o2 = list.map(function (x) { return { label: x.ico + " " + x.name, onClick: function () { addMsg(x.name, "user"); var v = Object.assign({}, x); delete v.ico; if (v.addr) { if (setAddr(kind, v.name)) next(); return; } st[kind] = v; st.pending = null; next(); } }; });
        if (!adr) o2.push({ label: "📍 To adres", onClick: function () { addMsg("To adres", "user"); if (setAddr(kind, phrase)) next(); } });
        o2.push({ label: "✏️ Żadne z powyższych — wpiszę jeszcze raz", onClick: function () { addMsg("Żadne z powyższych", "user"); st.pending = { kind: kind }; addMsg("Wpisz jeszcze raz, " + KIND_LABEL[kind] + " — stację, przystanek (np. „Bytom Dworzec”) albo adres (np. „Opolska 5, Tarnowskie Góry”).", "bot"); if (inputEl) inputEl.focus(); } });
        addOptions(o2);
        return false;
      }
    }
    if (m.options) {
      st.pending = { kind: kind, options: m.options };
      addMsg("„" + phrase + "” — którą stację masz na myśli" + (kind === "via" ? " (przez)" : kind === "from" ? " (skąd)" : " (dokąd)") + "?" + (m.more ? " Jeśli nie ma jej na liście, wpisz pełniejszą nazwę." : ""), "bot");
      var opts = m.options.map(function (s) { return { label: s.name, onClick: function () { addMsg(s.name, "user"); st[kind] = s; st.pending = null; next(); } }; });
      opts.push({ label: "✏️ Żadne z powyższych — wpiszę jeszcze raz", onClick: function () {
        addMsg("Żadne z powyższych", "user");
        st.pending = { kind: kind };
        addMsg("Wpisz jeszcze raz, " + KIND_LABEL[kind] + " — możliwie pełną nazwą stacji, np. „Kraków Płaszów”.", "bot");
        if (inputEl) inputEl.focus();
      } });
      addOptions(opts);
      return false;
    }
    st.pending = { kind: kind };
    var sim = similarStations(phrase, 6);
    if (gzOk && poiLooks(phrase) && !addrLike(phrase)) {
      // TODO 98: nazwa miejsca („Castorama Tychy”) — mapa; gdy nic — dotychczasowe pytanie
      var phr = phrase, kd = kind, sim2 = sim;
      poiOffer(kd, phr, function () {
        st.pending = { kind: kd };
        addMsg("Nie znalazłem stacji, przystanku ani miejsca „" + phr + "”. Może to adres? Albo chodziło o którąś z tych stacji?" + (cityFixOn() ? "\n\n" + ADDR_HELP : ""), "bot");
        var o4 = [{ label: "📍 Szukaj jako adres", onClick: function () { addMsg("To adres", "user"); if (setAddrCore(kd, phr)) next(); } }];
        sim2.forEach(function (x) { o4.push({ label: x.name, onClick: function () { addMsg(x.name, "user"); st[kd] = x; st.pending = null; next(); } }); });
        o4.push({ label: "✏️ Wpiszę jeszcze raz", onClick: function () { addMsg("Wpiszę jeszcze raz", "user"); st.pending = { kind: kd }; if (inputEl) inputEl.focus(); } });
        addOptions(o4);
      });
    } else if (gzOk) {
      addMsg("Nie znalazłem stacji ani przystanku „" + phrase + "”. Może to adres? Albo chodziło o którąś z tych stacji?" + (cityFixOn() ? "\n\n" + ADDR_HELP : ""), "bot");
      var o3 = [{ label: "📍 Szukaj jako adres", onClick: function () { addMsg("To adres", "user"); if (setAddr(kind, phrase)) next(); } }];
      sim.forEach(function (x) { o3.push({ label: x.name, onClick: function () { addMsg(x.name, "user"); st[kind] = x; st.pending = null; next(); } }); });
      o3.push({ label: "✏️ Wpiszę jeszcze raz", onClick: function () { addMsg("Wpiszę jeszcze raz", "user"); st.pending = { kind: kind }; if (inputEl) inputEl.focus(); } });
      addOptions(o3);
    } else if (sim.length) {
      addMsg("Nie znalazłem stacji „" + phrase + "”. Czy chodziło o którąś z tych?", "bot");
      stationChips(kind, sim, "✏️ Żadna — wpiszę jeszcze raz");
    } else {
      addMsg("Nie znalazłem stacji „" + phrase + "”. Napisz, " + KIND_LABEL[kind] + " — pełną nazwą stacji, np. „Tarnowskie Góry”.", "bot");
    }
    return false;
  }

  function next() {
    while (st.queue && st.queue.length) {
      var q = st.queue.shift();
      if (!resolveStation(q.kind, q.phrase)) return; // dopytanie — po wyborze next() wraca tutaj
    }
    if (!st.from) { askStation("from", cityFixOn() ? "Skąd jedziesz? Kliknij albo wpisz stację, przystanek albo adres (ulica, numer, miasto)." : "Skąd jedziesz? Kliknij albo wpisz nazwę stacji."); return; }
    if (!st.to) { askStation("to", cityFixOn() ? "Dokąd jedziesz? Kliknij albo wpisz stację, przystanek albo adres (ulica, numer, miasto — np. „Hercena 1, Katowice”)." : "Dokąd jedziesz? Kliknij albo wpisz nazwę stacji."); return; }
    if (same(st.from, st.to)) { st.to = null; askStation("to", "Cel jest taki sam jak początek. Dokąd jedziesz?"); return; }
    if (st.askCarrierText) { var ct = st.askCarrierText; st.askCarrierText = null; askCarrier("Nie rozpoznałem przewoźnika „" + ct + "”. Którego wykluczyć?"); return; }
    if (st.badTransfer) { st.badTransfer = false; askTransfer("Czas na przesiadkę mogę ustawić tylko na jedną z tych wartości — wybierz:"); return; }
    if (st.needTime) { st.needTime = false; if (!st.time) { askTime("O której godzinie mniej więcej? Kliknij albo napisz np. „7:30”."); return; } }
    if (st.wizard && wizardStep()) return;
    summary();
  }

  function summaryGzm() {
    st.pending = null;
    var date = st.date || iso(today());
    var when = (st.date ? plDate(date) : "dziś") + ", " + (st.time ? (st.by ? "na miejscu najpóźniej o " : "od ") + st.time : "od teraz");
    var lines = ["🚆🚌 " + st.from.name + " → " + st.to.name, "📅 " + when, "Pociąg + autobus, tramwaj, trolejbus i dojście pieszo — od drzwi do drzwi."];
    if (st.via || st.exclude.length || st.transfer != null || st.direct) lines.push("ℹ️ „przez”, przewoźnicy i czas przesiadki działają tylko dla samych stacji — tutaj ich nie użyję.");
    addMsg(lines.join("\n") + "\n\nSzukać?", "bot");
    addOptions([
      { label: "🔎 Szukaj", primary: true, onClick: goGzm },
      { label: "🔁 Podróż powrotna", onClick: function () { addMsg("Podróż powrotna", "user"); returnTrip(null); } },
      { label: "↺ Od nowa", onClick: function () { logEl.innerHTML = ""; greet(); } }
    ]);
  }
  function goGzm() {
    var q = new URLSearchParams();
    q.set("gzFrom", st.from.name); q.set("gzTo", st.to.name);
    var c184 = cityOf184(st.from, st.to); if (c184) q.set("city", c184);
    if (st.date) q.set("date", st.date);
    if (st.time) { q.set("time", st.time); if (st.by) q.set("by", "1"); }
    var opening = addMsg("Otwieram planer 🚆🚌 Pociąg + komunikacja miejska…", "bot");
    setTimeout(function () { if (opening && opening.classList) opening.classList.add("ca-wait"); }, 1500);
    if (!(window.ProfileSync && ProfileSync.getToken())) { try { sessionStorage.setItem(ASK_FLAG, "1"); } catch (e) {} }
    flushCtxToProfile(true);
    var url = "/planer/?" + q.toString() + "#gzm";
    location.href = url;
  }

  function summary() {
    if (gzMode()) { summaryGzm(); return; }
    st.pending = null;
    var date = st.date || iso(today());
    var when = (st.date ? plDate(date) : "dziś") + ", " + (st.time ? (st.by ? "na miejscu najpóźniej o " : "od ") + st.time : "od teraz");
    var lines = ["🚆 " + st.from.name + " → " + st.to.name, "📅 " + when];
    if (st.via) lines.push("🔀 przez " + st.via.name);
    if (st.direct) lines.push("🚫 tylko bezpośrednie");
    if (st.exclude.length) lines.push("🚫 bez: " + st.exclude.map(function (c) { return c.name; }).join(", "));
    if (st.transfer != null) lines.push("⏱️ " + st.transfer + " min na przesiadkę");
    addMsg(lines.join("\n") + "\n\nSzukać? Możesz też coś dodać, np. „przez Bytom”, „10 minut na przesiadkę”, „o 8” albo kliknąć poniżej.", "bot");
    addOptions([
      { label: "🔎 Szukaj", primary: true, onClick: go },
      { label: "🔀 Przez stację", onClick: function () { askStation("via", "Przez którą stację? Kliknij albo wpisz nazwę."); } },
      { label: "🚫 Wyklucz przewoźnika", onClick: function () { askCarrier(); } },
      { label: "⏱️ Czas na przesiadkę", onClick: function () { askTransfer("Ile minut na przesiadkę?"); } },
      { label: "🔁 Podróż powrotna", onClick: function () { addMsg("Podróż powrotna", "user"); returnTrip(null); } },
      { label: "↺ Od nowa", onClick: function () { logEl.innerHTML = ""; greet(); } }
    ]);
  }

  function go() {
    var q = new URLSearchParams();
    q.set("from", st.from.name); q.set("fromId", st.from.id);
    q.set("to", st.to.name); q.set("toId", st.to.id);
    if (st.date) q.set("date", st.date);
    if (st.time) { q.set("time", st.time); if (st.by) q.set("by", "1"); }
    if (st.via) { q.set("via", st.via.name); q.set("viaId", st.via.id); }
    if (st.exclude.length) q.set("exclude", st.exclude.map(function (c) { return c.code; }).join(","));
    if (st.transfer != null) q.set("transfer", String(st.transfer));
    if (st.direct) q.set("direct", "1");
    q.set("auto", "1");
    var opening = addMsg("Otwieram planer z wynikami…", "bot");
    // Zwykle planer otwiera się od razu; gdy trwa to dłużej (wolna sieć),
    // komunikat zaczyna migać — jak „Szukam połączeń…” w planerze.
    setTimeout(function () { if (opening && opening.classList) opening.classList.add("ca-wait"); }, 1500);
    if (!(window.ProfileSync && ProfileSync.getToken())) { try { sessionStorage.setItem(ASK_FLAG, "1"); } catch (e) {} }
    flushCtxToProfile(true);
    location.href = "/planer/?" + q.toString();
  }

  // ---------- przycisk ----------
  function injectButton() {
    if (document.getElementById("chatAssistantFab")) return;
    injectStyles();
    var b = document.createElement("button");
    b.type = "button";
    b.id = "chatAssistantFab";
    var label = function () { return T("chat.open"); };
    // Na wejściu wyróżniona chmurka z zachętą; gdy pasażer sam zacznie
    // klikać po stronie — zwijamy do zwykłej ikony (do przejścia na inną stronę).
    // Wyróżnienie wraca przy każdym wejściu na stronę (bez zapamiętywania w sesji).
    var quiet = false;
    // 16.12 TODO 256 (najpierw profil autora): od drugiej wizyty (nowa sesja przeglądarki/aplikacji) od razu sama ikona.
    // Bez profilu też działa — znacznik tylko w tym urządzeniu (localStorage), bez zapisu na serwerze.
    try {
      var au = localStorage.getItem("showVersionBadge") === "1";
      if (!sessionStorage.getItem("caSess")) { sessionStorage.setItem("caSess", "1"); var nv = +(localStorage.getItem("caVisits") || 0) + 1; localStorage.setItem("caVisits", String(nv)); }
      if (+(localStorage.getItem("caVisits") || 0) >= 2) quiet = true; // 16.12 TODO 266: wszyscy
    } catch (e) {}

    // Zawartość budujemy raz, a wygaszenie to tylko zmiana klasy — podmiana
    // innerHTML w trakcie kliknięcia gubiła cel i czat się nie otwierał.
    b.innerHTML = '<span class="ca-fab-ico">💬</span><span class="ca-fab-txt"></span>';
    function render() {
      b.className = quiet ? "ca-fab" : "ca-fab cta";
      b.querySelector(".ca-fab-txt").textContent = T("chat.cta");
      b.title = label(); b.setAttribute("aria-label", T("chat.cta"));
    }
    function goQuiet(e) {
      if (quiet) return;
      // Kliknięcie w samą chmurkę otwiera czat — to nie jest „samodzielne klikanie po serwisie”.
      if (e && e.target && b.contains(e.target)) return;
      // Samouczek (spot-*) i pomocnicze klawisze (Tab, Shift…) to jeszcze nie „samodzielne klikanie”.
      if (e && e.target && e.target.closest && e.target.closest(".spot-tooltip,.spot-highlight")) return;
      if (e && e.type === "keydown" && (e.key === "Tab" || e.key === "Shift" || e.key === "Escape")) return;
      quiet = true;

      render();
      document.removeEventListener("click", goQuiet, true);
      document.removeEventListener("keydown", goQuiet, true);
    }
    if (!quiet) {
      document.addEventListener("click", goQuiet, true);
      document.addEventListener("keydown", goQuiet, true);
    }
    render();
    b.addEventListener("click", openPanel);
    window.addEventListener("langchange", function () { render(); if (panel) { panel.remove(); panel = null; } });
    document.body.appendChild(b);
  }
  function start() {
    (window.I18n ? I18n.ready : Promise.resolve()).then(function () {
      injectButton();
      var pending = false;
      try { pending = sessionStorage.getItem(ASK_FLAG) === "1"; sessionStorage.removeItem(ASK_FLAG); } catch (e) {}
      if (pending && window.ProfilePrompt && !(window.ProfileSync && ProfileSync.getToken())) setTimeout(function () { ProfilePrompt.ask("chat"); }, 1500);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  // Ta sama wyszukiwarka stacji dla pól stacji na tablicy i w planerze —
  // dzielnice („Załęże” → Katowice Załęże), odmiana, główna i Twoje miasta
  // na początku. Lokalnie (data/stations-pl.json), bez zapytań do PLK.
  window.StationSuggest = {
    ready: loadStations,
    loaded: function () { return !!stations; },
    suggest: function (q, limit) {
      var r = suggestFor(q, true, limit || 12);
      return r ? r.list.map(function (s) { return { id: s.id, name: s.name }; }) : [];
    }
  };
  window.ChatAssistant = { open: openPanel, _suggest: suggestFor, _state: function () { return st; }, _parse: parse, _matchStation: matchStation, _loadStations: loadStations };
})();
