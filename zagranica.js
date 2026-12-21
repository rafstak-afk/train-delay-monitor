// ===== 13.12.2026 (prośba autora): pociągi w Czechach i na Słowacji — rozkład (CIS JŘ, GTFS ŽSR) w przeglądarce =====
// Dane: /api/gzm-data/zg/index.json + network/<data>.json (tools/zagranica/build.mjs) — ten sam układ co GZM, liczone GzmRaptor.
//   Zagranica.on()                      → czy włączone (najpierw profil autora)
//   Zagranica.suggest(q, n)             → Promise [{ id: "zg:<kod>", name, cc, flag }] — stacje CZ/SK do list podpowiedzi
//   Zagranica.find(name | "zg:<kod>")   → Promise stacja | null
//   Zagranica.plan(q)                   → Promise odpowiedź w układzie /api/planner (itineraries, counts, query…) — PL ⇄ CZ/SK i wewnątrz
//   Zagranica.details(leg)              → Promise { route: [...] } jak /api/train-details (do „▼ Trasa” w planerze)
//   Zagranica.departures(code, date, fromMin, n) / Zagranica.run(trip, date) → dla strony /zagranica/
// Przesiadka PL ⇄ CZ/SK: na stacji, którą zna i PLK, i rozkład zagraniczny (Zwardoń, Skalité, Bohumín, Český Těšín, Petrovice, Plaveč…).
// Na jedno wyszukiwanie najwyżej 2 zapytania /api/planner (2 najlepiej położone stacje graniczne). Bez opóźnień na żywo.
// 14.12 (TODO 222): drugie źródło — Niemcy (de/, tools/zagranica/build-de.mjs, DELFI). Na razie profil autora.
//   Id stacji: „zg:<kod>” (Czechy/Słowacja) albo „de:<kod>” (Niemcy; kod DELFI sam zaczyna się od „de:…”, np. „de:de:12053:900360000”).
//   Kurs niemiecki ma id „de:<trip>~MMDD”, numer pociągu w trips[i][3], a linia to „RE1”/„S85”/„ICE”.
//   Jedno wyszukiwanie liczy się w jednej sieci (PL ⇄ CZ/SK albo PL ⇄ DE); CZ ⇄ DE — jeszcze nie.
(function () {
  "use strict";
  var GEO = null;
  // gate: stacja z odpowiednikiem PLK jest miejscem przesiadki na pociąg PLK; dla Niemiec tylko ≤ 40 km od Polski (+ sam cel podróży)
  var SRC = { zg: { base: "/api/gzm-data/zg/", idx: null, nets: {}, home: { CZ: 1, SK: 1 }, gateKm: 0 },
    de: { base: "/api/gzm-data/de/", idx: null, nets: {}, home: null, gateKm: 40 } };
  // TODO 299 (notatka xaf7bd): Windows nie ma obrazków flag i zamiast emoji rysuje litery „cz” — flagi jako małe SVG
  function bars(v, c) { return c.map(function (x, i) { var s = (v ? 30 : 20) / c.length; return '<rect ' + (v ? 'x="' + i * s + '" width="' + s + '" height="20"' : 'y="' + i * s + '" width="30" height="' + s + '"') + ' fill="' + x + '"/>'; }).join(""); }
  function cross(bg, c) { return '<rect width="30" height="20" fill="' + bg + '"/><path d="M0 10h30M11 0v20" stroke="' + c + '" stroke-width="4"/>'; }
  function shield(x, c, e) { return '<path d="M' + x + ' 5h8v6q0 4-4 5q-4-1-4-5z" fill="' + c + '" stroke="#fff" stroke-width=".8"/>' + (e || ""); }
  var SVG = {
    CZ: function () { return bars(0, ["#fff", "#d7141a"]) + '<path d="M0 0l15 10L0 20z" fill="#11457e"/>'; },
    SK: function () { return bars(0, ["#fff", "#0b4ea2", "#ee1c25"]) + shield(5, "#ee1c25", '<path d="M9 6.5v7M7 8.5h4M6.6 10.5h4.8" stroke="#fff" stroke-width="1"/>'); },
    PL: function () { return bars(0, ["#fff", "#dc143c"]); }, AT: function () { return bars(0, ["#c8102e", "#fff", "#c8102e"]); },
    DE: function () { return bars(0, ["#000", "#d00", "#ffce00"]); }, HU: function () { return bars(0, ["#ce2939", "#fff", "#477050"]); },
    CH: function () { return '<rect width="30" height="20" fill="#d52b1e"/><path d="M15 4v12M9 10h12" stroke="#fff" stroke-width="4"/>'; },
    NL: function () { return bars(0, ["#ae1c28", "#fff", "#21468b"]); }, LU: function () { return bars(0, ["#ed2939", "#fff", "#00a1de"]); },
    BE: function () { return bars(1, ["#000", "#fae042", "#ed2939"]); }, FR: function () { return bars(1, ["#0055a4", "#fff", "#ef4135"]); }, IT: function () { return bars(1, ["#009246", "#fff", "#ce2b37"]); },
    DK: function () { return cross("#c8102e", "#fff"); }, SE: function () { return cross("#006aa7", "#fecc00"); },
    SI: function () { return bars(0, ["#fff", "#005da4", "#ed1c24"]) + shield(4, "#005da4"); }, HR: function () { return bars(0, ["#f00", "#fff", "#171796"]) + shield(11, "#f00", '<path d="M13 5v9M17 5v9" stroke="#fff" stroke-width="1.6" stroke-dasharray="2 2"/>'); }
  };
  function flagHtml(cc) { return SVG[cc] ? '<svg class="zg-flag" viewBox="0 0 30 20" width="21" height="14" role="img" aria-label="' + cc + '" style="vertical-align:-2px;border-radius:2px;box-shadow:0 0 0 1px rgba(255,255,255,.28);display:inline-block">' + SVG[cc]() + "</svg>" : ""; }
  // emoji flag w gotowym HTML-u (np. nagłówki z tłumaczeń) → obrazki
  function flagify(html) { return String(html).replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, function (e) { var cc = Array.from(e).map(function (c) { return String.fromCharCode(c.codePointAt(0) - 0x1F1E6 + 65); }).join(""); return SVG[cc] ? flagHtml(cc) + " " : e; }); }
  var FLAG = { CZ: "🇨🇿", SK: "🇸🇰", PL: "🇵🇱", AT: "🇦🇹", DE: "🇩🇪", HU: "🇭🇺", CH: "🇨🇭", NL: "🇳🇱", BE: "🇧🇪", FR: "🇫🇷", LU: "🇱🇺", IT: "🇮🇹", DK: "🇩🇰", SE: "🇸🇪", SI: "🇸🇮", HR: "🇭🇷" };
  // 13.12 v10.41: udostępnione wszystkim (wcześniej tylko profil autora: showVersionBadge === "1")
  function on() { return true; }
  // 14.12 (TODO 222): Niemcy — najpierw profil autora (przy udostępnieniu wszystkim: return true; oraz jak-dziala/index.html, #srcAbroad)
  function deOn() { return true; }   // 15.12: dla wszystkich
  function srcs() { return deOn() ? ["zg", "de"] : ["zg"]; }
  function srcOfTrip(t) { return /^de:/.test(String(t || "")) ? "de" : "zg"; }
  // „zg:5400123” / „de:de:12053:9003” / sam kod (dawne odnośniki = Czechy/Słowacja) → { src, code }
  function parseId(x) { var m = /^(zg|de):(.+)$/.exec(String(x || "")); return m ? { src: m[1], code: m[2] } : { src: "zg", code: String(x || "") }; }
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/[^a-z0-9]+/g, " ").trim(); }
  function hm(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function toMin(t) { var m = /(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? +m[1] * 60 + +m[2] : null; }
  function addDay(d, n) { var x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function hav(a, b, c, d) { var t = Math.PI / 180, x = Math.pow(Math.sin((c - a) * t / 2), 2) + Math.cos(a * t) * Math.cos(c * t) * Math.pow(Math.sin((d - b) * t / 2), 2); return 12742 * Math.asin(Math.sqrt(x)); }
  function getJson(u) { return fetch(u, { headers: { "X-Cz-Keep": "1" } }).then(function (r) { if (!r.ok) throw new Error("zg " + r.status); return r.json(); }); }

  function index(src) {
    var S = SRC[src || "zg"]; src = src || "zg";
    if (S.idx) return S.idx;
    S.idx = getJson(S.base + "index.json").then(function (j) {
      var by = {}, byN = {}, byP = {};
      j.src = src;
      j.stations.forEach(function (s) {
        var o = { code: s[0], name: s[1], cc: s[2], lat: s[3], lon: s[4], plk: s[5] || 0, plkName: s[6] || "", src: src, id: src + ":" + s[0] };
        by[o.code] = o; var k = norm(o.name); (byN[k] = byN[k] || []).push(o);
        if (o.plk) (byP[o.plk] = byP[o.plk] || []).push(o);
      });
      // 13.12 (notatka c81afv): nazwa z listy PLK („Olomouc Hlavni Nadrazi”) też trafia w stację CZ/SK („Olomouc hl. n.”)
      j.list0 = Object.keys(by).map(function (k) { return by[k]; });
      j.list0.forEach(function (o) { if (o.cc === "PL" || !o.plkName) return; var k = norm(o.plkName); if (k === norm(o.name)) return; (byN[k] = byN[k] || []).push(o); });
      j.by = by; j.byN = byN; j.byP = byP; j.list = j.list0;
      // stacja w Polsce jako miejsce przesiadki tylko przy granicy (≤ 12 km od stacji CZ/SK) — Pszczyna z Leo Expressem nie
      var abroad = j.list.filter(function (s) { return s.cc !== "PL" && s.lat; }), home = j.list.filter(function (s) { return s.cc === "PL" && s.lat; });
      j.list.forEach(function (s) { s.gate = !!s.plk && !!s.lat && (s.cc !== "PL" ? !S.gateKm || home.some(function (o) { return hav(s.lat, s.lon, o.lat, o.lon) <= S.gateKm; }) : abroad.some(function (o) { return hav(s.lat, s.lon, o.lat, o.lon) <= 12; })); });
      return j;
    });
    S.idx.catch(function () { S.idx = null; });
    return S.idx;
  }
  function geo() {   // położenie stacji PLK (do wyboru stacji granicznej)
    if (GEO) return GEO;
    GEO = fetch("/data/stations-geo.json").then(function (r) { return r.json(); }).then(function (j) { var m = {}, n = {}; j.stations.forEach(function (s) { m[s[0]] = s; n[norm(s[1])] = s; }); return { id: m, name: n }; });
    GEO.catch(function () { GEO = null; });
    return GEO;
  }
  function net(date, chg, src) {
    var S = SRC[src || "zg"], N = S.nets;
    if (!N[date]) { N[date] = getJson(S.base + "network/" + date + ".json").then(function (j) { var n = GzmRaptor.prepare(j); n.src = src || "zg"; n.trip = {}; j.trips.forEach(function (t, i) { n.trip[t[2]] = i; }); n.code = {}; j.stops.forEach(function (s, i) { (n.code[s[3]] = n.code[s[3]] || []).push(i); }); return n; }); N[date].catch(function () { delete N[date]; }); }
    return N[date].then(function (n) { n._chg = chg == null ? 4 : chg; return n; });
  }
  // pociąg kursu: CZ/SK — „Os 1234” w linii; DE — linia „RE1”, numer w kursie
  function trainOf(nt, i) {
    var t = nt.j.trips[i], ln = nt.j.lines[nt.j.pats[t[0]][0]], lab = String(ln[0]).split(" ");
    return t[3] != null ? { category: String(ln[0]), number: String(t[3]).replace(/^0+(?=\d)/, ""), name: ln[5] || "", carrier: ln[4] || "", head: ln[2] }
      : { category: lab[0] || "", number: lab.slice(1).join(" "), name: ln[5] || "", carrier: ln[4] || "", head: ln[2] };
  }

  // ---- podpowiedzi i rozpoznanie stacji ----
  function rank(s) { return /hl\. ?n\.|hl\. ?st\.|hlavn|\bhbf\b/i.test(s.name) ? 0 : s.name.indexOf(" ") < 0 ? 1 : 2; }
  // stacja „u siebie” w danej sieci: CZ/SK w zg/, reszta (DE, AT, CH…) w de/ — Berlin z czeskiego rozkładu ma tylko pociągi przez Czechy
  function isHome(s) { var h = SRC[s.src].home; return h ? !!h[s.cc] : !SRC.zg.home[s.cc]; }
  function suggest(q, n) {
    var k = norm(q); if (k.length < 2) return Promise.resolve([]);
    return Promise.all(srcs().map(function (sr) { return index(sr).catch(function () { return null; }); })).then(function (ixs) {
      var multi = ixs.filter(Boolean).length > 1, out = [];
      ixs.forEach(function (ix) { if (ix) ix.list.forEach(function (s) { if (s.cc === "PL" || (multi && !isHome(s))) return; var x = norm(s.name); if (x.indexOf(k) === 0 || x.indexOf(" " + k) >= 0) out.push(s); }); });
      out.sort(function (a, b) { var pa = norm(a.name).indexOf(k) === 0 ? 0 : 1, pb = norm(b.name).indexOf(k) === 0 ? 0 : 1; return pa - pb || rank(a) - rank(b) || a.name.length - b.name.length; });
      return out.slice(0, n || 8).map(function (s) { return { id: s.id, src: s.src, name: s.name, cc: s.cc, flag: FLAG[s.cc] || "" }; });
    }).catch(function () { return []; });
  }
  // any: także stacje w Polsce, do których dojeżdżają pociągi CZ/SK (Zwardoń, Zebrzydowice, Chałupki…)
  // src: tylko w tej sieci; bez src — we wszystkich włączonych, najpierw stacja „u siebie”
  function find(x, any, src) {
    var m = /^(zg|de):(.+)$/.exec(String(x || ""));
    if (m) return index(m[1]).then(function (ix) { return ix.by[m[2]] || null; }).catch(function () { return null; });
    var list = src ? [src] : srcs();
    return Promise.all(list.map(function (sr) { return index(sr).then(function (ix) { return find1(ix, x, any); }).catch(function () { return null; }); })).then(function (r) {
      r = r.filter(Boolean); return r.filter(isHome)[0] || r[0] || null;
    });
  }
  function find1(ix, x, any) {
    if (/^\d+$/.test(String(x || ""))) return (ix.byP[x] || []).filter(function (s) { return any || s.cc !== "PL"; })[0] || null;   // id stacji PLK
    // 13.12 v10.42: wpisana nazwa bez znaków nie może trafić na czeską wioskę (Rybnik → Rybník) — stacja CZ/SK nieznana PLK tylko przy dokładnej nazwie
    var q = String(x || "").trim().toLowerCase();
    var l = ix.byN[norm(x)]; return l ? l.filter(function (s) { return (any || s.cc !== "PL") && (s.plk || s.cc === "PL" || s.name.toLowerCase() === q); })[0] || null : null;
  }

  // ---- odcinek planera z przejazdu RAPTOR ----
  function legOf(nt, r, date, ix) {
    var tr = trainOf(nt, nt.trip[r.trip]), fc = nt.j.stops[r.from][3], tc = nt.j.stops[r.to][3], p = nt.src + ":";
    var url = "/zagranica/?" + new URLSearchParams({ trip: r.trip, date: date, b: fc, a: tc }).toString();
    return { train: { category: tr.category, number: tr.number, name: tr.name, carrier: tr.carrier }, scheduleId: "", orderId: "", trainOrderId: "",
      zg: { trip: r.trip, date: date, b: fc, a: tc, head: tr.head }, board: { stationId: p + fc, stationName: nt.name[r.from], time: hm(r.dep) },
      alight: { stationId: p + tc, stationName: nt.name[r.to], time: hm(r.arr), nextDay: r.arr >= 1440 }, trainUrl: url, _dep: r.dep, _arr: r.arr };
  }
  function journey(nt, x, date) { return x.legs.filter(function (l) { return l.type === "ride"; }).map(function (r) { return legOf(nt, r, date); }); }
  function itin(legs) {
    // 14.12 (TODO 222): ten sam numer jedzie dalej na granicy (RJ 178 → ICE 178 w Děčínie — DELFI dzieli pociąg na dwa kursy) — jeden odcinek, bez „przesiadki”
    legs = legs.reduce(function (o, l) {
      var p = o[o.length - 1];
      if (p && p.zg && l.zg && l.train.number && p.train.number === l.train.number && p.alight.stationName === l.board.stationName && l._dep - p._arr <= 15) {
        o[o.length - 1] = Object.assign({}, p, { alight: l.alight, _arr: l._arr, zg: Object.assign({}, p.zg, { next: l.zg }) }); return o;
      }
      o.push(l); return o;
    }, []);
    var d = legs[0]._dep, a = legs[legs.length - 1]._arr, tr = [];
    for (var i = 1; i < legs.length; i++) tr.push({ stationId: legs[i].board.stationId, stationName: legs[i].board.stationName, bufferMinutes: legs[i]._dep - legs[i - 1]._arr, ok: true });
    legs.forEach(function (l) { delete l._dep; delete l._arr; });
    return { type: legs.length === 1 ? "direct" : legs.length === 2 ? "transfer" : "multi-transfer", departureTime: hm(d), arrivalTime: hm(a), arrivalNextDay: a >= 1440, durationMinutes: a - d, legs: legs, transfers: tr, transfer: tr[0] || null, zg: true };
  }
  // odcinki PLK z /api/planner → minuty od północy dnia wyszukiwania
  function plkLegs(it) {
    var prev = null, day = 0;
    return it.legs.map(function (l) {
      var d = toMin(l.board.time) + day * 1440; if (prev != null && d < prev) { day++; d += 1440; }
      var a = toMin(l.alight.time) + day * 1440; if (a < d) { day++; a += 1440; } prev = a;
      return Object.assign({}, l, { _dep: d, _arr: a });
    });
  }
  function stopsOf(nt, code) { return nt.code[code] || []; }
  // wszystkie kody jednej stacji (np. Ostrava hl. n. ma w CIS JŘ dwa) — po id PLK albo nazwie
  function stopsAll(nt, ix, st) {
    var l = st.plk ? ix.byP[st.plk] || [st] : (ix.byN[norm(st.name)] || [st]).filter(function (o) { return o.cc === st.cc; }), out = [], seen = {};
    l.forEach(function (o) { stopsOf(nt, o.code).forEach(function (s) { if (!seen[s]) { seen[s] = 1; out.push(s); } }); });
    return out;
  }
  // 13.12 v10.43: 503 = limit procesora Cloudflare (TODO 194) przy długich trasach (Katowice → Praha) — jedna ponowna próba;
  // część rozkładów PLK jest już wtedy w cache, więc druga zwykle się mieści
  function planner(p) {
    var u = "/api/planner?" + new URLSearchParams(p).toString(), h = { headers: { Accept: "application/json" } };
    return fetch(u, h).then(function (r) { return r.status === 503 ? new Promise(function (ok) { setTimeout(ok, 1200); }).then(function () { return fetch(u, h); }) : r; }).then(function (r) { return r.json(); }).then(function (j) { return j && j.ok && !j.noConnectionFound ? j.itineraries || [] : []; }).catch(function () { return []; });
  }
  // stacje graniczne: najmniejsze „nadłożenie drogi” (z → granica → do), po jednej na stację PLK
  // 13.12 (notatka n50q6l): stacja po stronie CZ/SK przed polską tuż przy granicy (Bohumín, nie Chałupki) — pociąg PLK i tak tam dojeżdża,
  // a nie trzeba przesiadki na krótki odcinek. Polska stacja z tego samego przejścia zostaje „w zapasie” (alt) — pytamy o nią tylko,
  // gdy przez stację CZ/SK nic nie wyszło (np. Zwardoń, gdy PLK nie ma pociągów do Skalitégo). → [{ g, alt }]
  // 19.12 (TODO 292, Bytom → Frýdek-Místek przez Český Těšín: 6 przesiadek, 4 h 39 min): 3 przejścia zamiast 2 — najbliższe po odległości
  // bywa martwe (Petrovice u Karviné), a Ostrava hl. n. z większością pociągów była trzecia (92 km objazdu wobec 91)
  var GATES_N = 3;
  function gates(ix, a, b, n) {
    // 14.12 (TODO 222): cel/start za granicą znany PLK (Berlin Hbf, Dresden Hbf) — zawsze kandydat, choć daleko od granicy
    var seen = {}, l = ix.list.filter(function (s) { return s.gate || ((s === a || s === b) && s.plk); }).map(function (s) { return { s: s, d: hav(a.lat, a.lon, s.lat, s.lon) + hav(s.lat, s.lon, b.lat, b.lon) + (s.cc === "PL" ? 20 : 0) }; }).sort(function (x, y) { return x.d - y.d; });
    // druga stacja z innego przejścia granicznego (≥ 15 km od wybranych) — np. Skalité i Český Těšín, nie Skalité i Skalité-Kudlov
    var pick = [];
    l.forEach(function (x) { if (pick.length >= (n || 2) || seen[x.s.plk]) return; if (pick.some(function (p) { return hav(p.lat, p.lon, x.s.lat, x.s.lon) < 15; })) return; seen[x.s.plk] = 1; pick.push(x.s); });
    var used = {}; pick.forEach(function (g) { used[g.plk] = 1; });
    return pick.map(function (g) {
      var alt = null; if (g.cc !== "PL") l.forEach(function (x) { if (!alt && x.s.cc === "PL" && !used[x.s.plk] && hav(g.lat, g.lon, x.s.lat, x.s.lon) < 15) alt = x.s; });
      if (alt) used[alt.plk] = 1;
      return { g: g, alt: alt };
    });
  }

  // 13.12 (TODO 219, notatki zrxyil, 5rnnps, fzj9mi): „przez” — stacja w Polsce idzie do /api/planner (odcinek PLK),
  // stacja CZ/SK dzieli podróż na dwie części (do niej i od niej), łączone z zapasem na przesiadkę.
  // 14.12 (TODO 222): sieć wyszukiwania — z id stacji (zg:/de:) albo z tego, gdzie leży stacja za granicą
  function plan(q) {
    if (q.src) return planS(q);
    var ids = [q.fromId, q.toId].map(function (x) { return /^(zg|de):/.test(String(x || "")) ? parseId(x).src : null; }).filter(Boolean);
    var ends = [find(q.fromId && /^(zg|de):/.test(q.fromId) ? q.fromId : q.from), find(q.toId && /^(zg|de):/.test(q.toId) ? q.toId : q.to)];
    var pick = Promise.all(ends).then(function (r) { return ids.length > 1 ? ids : r.filter(Boolean).map(function (s) { return s.src; }); });
    var chosen = "zg";
    return pick.then(function (l) {
      // Czechy/Słowacja ⇄ Niemcy: liczymy w tej sieci, która ma OBIE stacje (Praha hl. n. jest też w rozkładzie DELFI — EC Berlin–Praha;
      // Dresden Hbf w CIS JŘ); gdy żadna — pusty wynik z cross: true (planer podpowiada podział podróży)
      // stacja z drugiej sieci — po położeniu (≤ 600 m, ten sam kraj), bo nazwy się różnią („Praha hl. n.” / „Praha hl.n.”)
      if (l.length > 1 && l[0] !== l[1]) return Promise.all([ends[0], ends[1], index("de"), index("zg")]).then(function (r) {
        var A = r[0], B = r[1], ix = { de: r[2], zg: r[3] };
        var map = function (st, sr) { if (!st) return null; if (st.src === sr) return st; var best = null, bd = 0.6; ix[sr].list.forEach(function (o) { if (o.cc !== st.cc || !o.lat) return; var d = hav(st.lat, st.lon, o.lat, o.lon); if (d < bd) { bd = d; best = o; } }); return best; };
        var cand = ["de", "zg"].filter(function (sr) { return map(A, sr) && map(B, sr); });
        var x = finish([], q, []); x.cross = true; chosen = "de";
        // pierwsza sieć, która coś znajdzie (Ostrava → Dresden: Ostrava jest w DELFI, ale pociągi do Drezna liczy CIS JŘ)
        var next = function (i) {
          if (i >= cand.length) return x;
          var a = map(A, cand[i]), b = map(B, cand[i]);
          return planS(Object.assign({}, q, { src: cand[i], from: a.name, fromId: a.id, to: b.name, toId: b.id })).then(function (res) {
            if (res.noConnectionFound) return next(i + 1);
            chosen = cand[i]; res.query.from = q.from; res.query.to = q.to; return res;
          });
        };
        return next(0);
      });
      chosen = l[0] || "zg";
      return planS(Object.assign({}, q, { src: chosen }));
    }).then(function (r) { r.src = chosen; return r; });
  }
  function planS(q) {
    var vs = (q.via || []).filter(function (v) { return v && String(v.name || "").trim(); });
    if (!vs.length) return plan1(q);
    var chg = q.transferMinutes != null && q.transferMinutes !== "" ? Math.max(2, +q.transferMinutes) : 4;
    return Promise.all(vs.map(function (v) { return find(v.id && /^(zg|de):/.test(v.id) && parseId(v.id).src === q.src ? v.id : v.name, false, q.src); })).then(function (zs) {
      var k = -1; zs.forEach(function (z, i) { if (k < 0 && z) k = i; });
      var names = vs.map(function (v) { return v.name; });
      if (k < 0) return plan1(Object.assign({}, q, { via: null, plkVia: vs })).then(function (r) { r.query.via = names; return r; });
      var v = vs[k], vz = zs[k].id, vt = v.transferMinutes != null && v.transferMinutes !== "" ? Math.max(0, +v.transferMinutes) : chg;
      return plan(Object.assign({}, q, { to: zs[k].name, toId: vz, via: vs.slice(0, k), arrive: null })).then(function (A) {
        var a = A.itineraries; if (!a.length) return Object.assign(A, { viaFailedAt: zs[k].name, query: Object.assign(A.query, { to: q.to, via: names }) });
        var first = Math.min.apply(null, a.map(endOf));
        if (first + vt >= 1440) return finish([], q, names);
        return plan(Object.assign({}, q, { from: zs[k].name, fromId: vz, time: hm(first + vt), via: vs.slice(k + 1) })).then(function (B) {
          var out = [];
          a.forEach(function (x) {
            var ax = endOf(x), best = null;
            // ten sam pociąg jedzie dalej przez stację „przez” — bez zapasu na przesiadkę (zostajesz w wagonie)
            B.itineraries.forEach(function (y) { var d = toMin(y.departureTime); if (d >= ax + (sameTrain(x, y) ? 0 : vt) && (!best || endOf(y) < endOf(best))) best = y; });
            if (best) out.push(joinIt(x, best, zs[k].name, toMin(best.departureTime) - ax));
          });
          return finish(out, q, names, out.length ? null : zs[k].name);
        });
      });
    });
  }
  function sameTrain(a, b) {
    var l = a.legs[a.legs.length - 1], f = b.legs[0];
    return l.zg && f.zg ? l.zg.trip === f.zg.trip : !!l.train && !!f.train && String(l.train.number) === String(f.train.number) && String(l.train.category) === String(f.train.category);
  }
  function endOf(it) { return toMin(it.departureTime) + it.durationMinutes; }
  function joinIt(a, b, station, buf) {
    var same = sameTrain(a, b), legs, tr;
    if (same) {   // jeden odcinek: wsiadasz jak w części A, wysiadasz jak w części B
      var l = a.legs[a.legs.length - 1], f = b.legs[0], m = Object.assign({}, l, { alight: f.alight });
      if (l.zg && f.zg) { m.zg = Object.assign({}, l.zg, { a: f.zg.a }); m.trainUrl = "/zagranica/?" + new URLSearchParams({ trip: l.zg.trip, date: l.zg.date, b: l.zg.b, a: f.zg.a }).toString(); }
      legs = a.legs.slice(0, -1).concat([m], b.legs.slice(1));
      tr = (a.transfers || []).concat(b.transfers || []);
    } else {
      legs = a.legs.concat(b.legs);
      tr = (a.transfers || []).concat([{ stationId: b.legs[0].board.stationId, stationName: station, bufferMinutes: buf, ok: true }], b.transfers || []);
    }
    var d = toMin(a.departureTime), e = endOf(b) + 0;
    return { type: legs.length === 1 ? "direct" : legs.length === 2 ? "transfer" : "multi-transfer", departureTime: a.departureTime, arrivalTime: hm(e), arrivalNextDay: e >= 1440, durationMinutes: e - d, legs: legs, transfers: tr, transfer: tr[0] || null, zg: true };
  }
  function plan1(q) {
    var date = q.date, t0 = toMin(q.time) || 0, chg = q.transferMinutes != null && q.transferMinutes !== "" ? Math.max(2, +q.transferMinutes) : 4;
    var arriveBy = q.arrive ? toMin(q.arrive) : null;
    var S = q.src || "zg", own = function (id) { return /^(zg|de):/.test(String(id || "")) && parseId(id).src === S; };
    return Promise.all([index(S), find(own(q.toId) ? q.toId : q.to, false, S), find(own(q.fromId) ? q.fromId : q.from, false, S), net(date, chg, S), geo(), find(q.to, true, S), find(q.from, true, S)]).then(function (r) {
      var ix = r[0], toZ = r[1], fromZ = r[2], nt = r[3], G = r[4], toA = r[5], fromA = r[6], res = [];
      // stacja w Polsce, na którą dojeżdża pociąg CZ/SK (np. Zwardoń → Žilina) — też prosto w sieci CZ/SK
      var pv = q.plkVia && q.plkVia.length ? { via: q.plkVia.map(function (v) { return v.name; }).join(","), viaIds: q.plkVia.map(function (v) { return v.id || ""; }).join(","), viaTransferMinutes: q.plkVia.map(function (v) { return v.transferMinutes == null ? "" : v.transferMinutes; }).join(",") } : null;
      var also = pv ? null : toZ && !fromZ && fromA ? fromA : fromZ && !toZ && toA ? toA : null;
      var P = function (o) { return planner(pv ? Object.assign(o, pv) : o); };
      var plkPt = function (id, name) { var g = (id && G.id[id]) || G.name[norm(name)]; return g ? { lat: g[2], lon: g[3] } : null; };
      // stacja z sieci CZ/SK po nazwie z PLK (także polska przy granicy: Zwardoń, Cieszyn)
      var zgSt = function (name) { var l = ix.byN[norm(name)]; return l && l.length ? l[0] : null; };
      var direct = function (a, b, dep) { return GzmRaptor.search(nt, { from: [], fromStops: stopsAll(nt, ix, a).map(function (s) { return { s: s, t: dep }; }), toStops: stopsAll(nt, ix, b), dep: dep, maxTransfers: 3, count: 6 }); };
      var job;
      var viaGates = function (gs, fn) {
        return Promise.all(gs.filter(function (x) { return !also || x.g.plk !== also.plk; }).map(function (x) {
          return Promise.resolve(fn(x.g)).then(function (l) { return l.length || !x.alt || (also && x.alt.plk === also.plk) ? l : fn(x.alt); });
        })).then(function (l) { return [].concat.apply([], l); });
      };
      if (fromZ && toZ) {
        job = Promise.resolve(direct(fromZ, toZ, t0).map(function (x) { return itin(journey(nt, x, date)); }));
      } else if (toZ) {   // Polska → CZ/SK
        var a = plkPt(q.fromId, q.from); if (!a) return { err: "geo" };
        var viaTo = function (g) {
          return P({ from: q.from, fromId: q.fromId || "", to: g.plkName, toId: String(g.plk), date: date, time: q.time, transferMinutes: q.transferMinutes || "" }).then(function (its) {
            // 13.12 (notatka 9kiaj7): cel zna też PLK (Bohumín) — pociągi PLK dojeżdżające wprost, bez dokładania odcinka CZ/SK
            // nazwa jak na miejscu (Praha hl. n., nie „Praha Hlavni Nadrazi” z PLK)
            if (g.plk === toZ.plk) return its.map(function (it) { var L = it.legs.slice(), x = L[L.length - 1]; L[L.length - 1] = Object.assign({}, x, { alight: Object.assign({}, x.alight, { stationName: toZ.name }) }); return Object.assign({}, it, { legs: L }); });
            return its.slice(0, 8).map(function (it) {
              var L = plkLegs(it), arr = L[L.length - 1]._arr; if (arr + chg >= 1440) return null;
              // 13.12 (TODO 219): odcinek PLK przez granicę (Zwardoń → Skalite, Cieszyn → Cesky Tesin) PLK podaje bez numeru i bez znaków,
              // a w rozkładzie CZ/SK to ten sam pociąg jadący dalej — liczymy go stamtąd (numer, nazwy, bez fałszywej „przesiadki 0 min”)
              var lst = L[L.length - 1], bz = g.cc !== "PL" ? zgSt(lst.board.stationName) : null;
              if (bz && bz.code !== g.code) { var z2 = direct(bz, toZ, lst._dep)[0]; if (z2) return itin(L.slice(0, -1).concat(journey(nt, z2, date))); }
              var z = direct(g, toZ, arr + chg)[0]; if (!z) return null;
              return itin(L.concat(journey(nt, z, date)));
            }).filter(Boolean);
          });
        };
        job = viaGates(also && also.gate ? [] : gates(ix, a, toZ, GATES_N), viaTo);
      } else if (fromZ) {   // CZ/SK → Polska
        var b = plkPt(q.toId, q.to); if (!b) return { err: "geo" };
        var viaFrom = function (g) {
          if (g.plk === fromZ.plk) return P({ from: g.plkName, fromId: String(g.plk), to: q.to, toId: q.toId || "", date: date, time: q.time, transferMinutes: q.transferMinutes || "" });
          var zs = direct(fromZ, g, t0); if (!zs.length) return [];
          var first = Math.min.apply(null, zs.map(function (x) { return x.arr; }));
          return P({ from: g.plkName, fromId: String(g.plk), to: q.to, toId: q.toId || "", date: date, time: hm(first + chg), transferMinutes: q.transferMinutes || "" }).then(function (its) {
            return its.slice(0, 8).map(function (it) {
              var L = plkLegs(it), dep = L[0]._dep, pick = null;
              // jw. w drugą stronę: pierwszy odcinek PLK z bramy przez granicę (Skalite → Zwardoń) — z rozkładu CZ/SK aż do stacji w Polsce
              var az = g.cc !== "PL" && L.length > 1 ? zgSt(L[0].alight.stationName) : null;
              if (az && az.code !== g.code) {
                var p2 = null; direct(fromZ, az, t0).forEach(function (x) { if (x.arr + chg <= L[1]._dep && (!p2 || x.dep > p2.dep)) p2 = x; });
                if (p2) return itin(journey(nt, p2, date).concat(L.slice(1)));
              }
              zs.forEach(function (x) { if (x.arr + chg <= dep && (!pick || x.dep > pick.dep)) pick = x; });
              return pick ? itin(journey(nt, pick, date).concat(L)) : null;
            }).filter(Boolean);
          });
        };
        job = viaGates(also && also.gate ? [] : gates(ix, fromZ, b, GATES_N), viaFrom);
      } else return { err: "none" };
      return job.then(function (list) {
        if (also) direct(toZ ? also : fromZ, toZ || also, t0).forEach(function (x) { list.push(itin(journey(nt, x, date))); });
        return list;
      });
    }).then(function (list) { var r = finish(list, q, (q.plkVia || []).map(function (v) { return v.name; })); r.src = S; return r; });
  }
  function finish(list, q, via, failedAt) {
      var date = q.date, arriveBy = q.arrive ? toMin(q.arrive) : null;
      if (!Array.isArray(list)) list = [];
      // bez powtórek i bez podróży „gorszych” (później start i nie wcześniej na miejscu)
      var key = function (it) { return it.legs.map(function (l) { return (l.train.category || "") + l.train.number + "@" + l.board.stationName; }).join(">"); }, seen = {};
      list = list.filter(function (it) { var k = key(it); if (seen[k]) return false; seen[k] = 1; return true; });
      var m = function (it) { return toMin(it.departureTime); }, e = function (it) { return m(it) + it.durationMinutes; };
      // te same godziny i tyle samo przesiadek (np. przez Bytom albo Chorzów Batory) — jedna karta zamiast kilku prawie identycznych
      var same = {}; list = list.filter(function (it) { var k = it.departureTime + "|" + it.arrivalTime + "|" + it.legs.length; if (same[k]) return false; same[k] = 1; return true; });
      // takie same godziny — zostaje wariant z mniejszą liczbą przesiadek (TODO 219: 05:24 → 11:23 z 6 i z 7 przesiadkami)
      list = list.filter(function (x) { return !list.some(function (y) { return y !== x && m(y) >= m(x) && e(y) <= e(x) && (m(y) > m(x) || e(y) < e(x) || y.legs.length < x.legs.length); }); });
      if (arriveBy != null) list = list.filter(function (x) { return e(x) <= arriveBy; });
      list.sort(function (a, b) { return m(a) - m(b) || e(a) - e(b); });
      var counts = { direct: 0, transfer: 0, multiTransfer: 0, via: 0 };
      list.forEach(function (it) { counts[it.type === "direct" ? "direct" : it.type === "transfer" ? "transfer" : "multiTransfer"]++; });
      return { ok: true, zg: true, viaFailedAt: list.length ? null : failedAt || null, query: { from: q.from, to: q.to, via: via || [], date: date, time: q.time, arrive: q.arrive || undefined, transferMinutes: q.transferMinutes, maxTransfers: q.maxTransfers, excludeCarriers: [] },
        resolvedFrom: { name: q.from }, resolvedTo: { name: q.to }, resolvedVia: [], counts: counts, noConnectionFound: !list.length, itineraries: list, generatedAt: new Date().toISOString() };
  }

  // ---- bieg pociągu z rozkładu ----
  function run(trip, date) {
    var sr = srcOfTrip(trip);
    return net(date, null, sr).then(function (nt) {
      var i = nt.trip[trip]; if (i == null) return null;
      var t = nt.j.trips[i], p = nt.j.pats[t[0]], tr = trainOf(nt, i);
      return { trip: trip, date: date, src: sr, category: tr.category, number: tr.number, name: tr.name, carrier: tr.carrier, head: tr.head,
        stops: p[1].map(function (s, k) { return { code: nt.j.stops[s][3], id: sr + ":" + nt.j.stops[s][3], name: nt.name[s], arr: k ? t[1] + p[2][2 * k] : null, dep: k < p[1].length - 1 ? t[1] + p[2][2 * k + 1] : null, fl: +p[3][k] || 0 }; }) };
    });
  }
  function details(leg) {
    var z = leg && leg.zg; if (!z) return Promise.resolve(null);
    // odcinek złożony z dwóch kursów tego samego pociągu (RJ 178 → ICE 178) — trasa obu, bez powtórzonej stacji granicznej
    return Promise.all([run(z.trip, z.date), z.next ? run(z.next.trip, z.next.date) : null]).then(function (rr) {
      var r = rr[0]; if (!r) return null;
      if (rr[1]) { var nx = rr[1].stops.slice(1); r = Object.assign({}, r, { stops: r.stops.slice(0, -1).concat([Object.assign({}, r.stops[r.stops.length - 1], { dep: rr[1].stops[0].dep })], nx) }); }
      return { name: r.name, carrier: r.carrier, zg: true, route: r.stops.filter(function (s) { return true; }).map(function (s) {
        var a = s.arr != null ? hm(s.arr) : "", d = s.dep != null ? hm(s.dep) : "";
        return { stationName: s.name, plannedArrival: a, plannedDeparture: d, plannedTime: d || a, status: "planned", platform: "" };
      }) };
    }).catch(function () { return null; });
  }
  // code: id stacji („zg:…”, „de:…”) albo sam kod (Czechy/Słowacja)
  function departures(code, date, fromMin, n) {
    var P = parseId(code); code = P.code;
    return net(date, null, P.src).then(function (nt) {
      var out = [], ss = stopsOf(nt, code), j = nt.j;
      ss.forEach(function (s) {
        var sp = nt.stopPats[s];
        for (var q = 0; q < sp.length; q += 2) {
          var p = sp[q], k = sp[q + 1], pat = j.pats[p]; if (k >= pat[1].length - 1 || (+pat[3][k] & 1)) continue;
          nt.patTrips[p].forEach(function (ti) {
            var t = j.trips[ti], d = t[1] + pat[2][2 * k + 1]; if (d < fromMin || d >= 1440) return;
            var tr = trainOf(nt, ti);
            var via = []; for (var u = k + 1; u < pat[1].length - 1 && via.length < 4; u++) if (!(+pat[3][u] & 2)) via.push(nt.name[pat[1][u]]);
            out.push({ trip: t[2], dep: d, time: hm(d), category: tr.category, number: tr.number, name: tr.name, carrier: tr.carrier, head: tr.head, via: via });
          });
        }
      });
      out.sort(function (a, b) { return a.dep - b.dep; });
      var seen = {}; out = out.filter(function (x) { if (seen[x.trip]) return false; seen[x.trip] = 1; return true; });
      return out.slice(0, n || 40);
    });
  }

  window.Zagranica = { on: on, deOn: deOn, parseId: parseId, srcOfTrip: srcOfTrip, suggest: suggest, find: find, plan: plan, details: details, run: run, departures: departures, index: index, flag: function (cc) { return FLAG[cc] || ""; }, flagHtml: flagHtml, flagify: flagify, hm: hm };
})();
