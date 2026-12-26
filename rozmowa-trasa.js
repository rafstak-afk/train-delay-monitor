// TODO 325 (26.12): „planer bez ekranu” dla rozmówcy — ta sama sieć i ten sam silnik co planer (gzm-raptor.js, z dojściem
// pieszo z TODO 324), wynik jako krótki tekst z godzinami. Liczy się w telefonie, bez PLK i bez kosztu na serwerze.
//   RozmowaTrasa.policz({ skad, dokad, obszar: "gzm"|"krk", data, odjazd, przyjazd })
//     → { text, from, to }   (from/to tylko, gdy miejsca rozpoznane)
// Ten sam plik w Node (testy: scripts/rozmowa-trasa-test.mjs).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory;
  else root.RozmowaTrasa = factory({
    raptor: function () { return root.GzmRaptor; },
    fetch: function (u, o) { return root.fetch(u, o); },
    warsaw: function () {
      var p = {}; new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return { date: p.year + "-" + p.month + "-" + p.day, min: +p.hour * 60 + +p.minute };
    }
  });
})(typeof self !== "undefined" ? self : this, function (env) {
  "use strict";
  var NEAR_M = 700, ARRIVE_BACK = 180;
  function norm(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/[„”"'.]/g, "").replace(/\s+/g, " ").trim(); }
  function fmt(m) { m = ((Math.round(m) % 1440) + 1440) % 1440; return (m < 600 ? "0" : "") + Math.floor(m / 60) + ":" + (m % 60 < 10 ? "0" : "") + (m % 60); }
  function hm(s) { var x = /^(\d{1,2}):(\d{2})$/.exec(s || ""); return x && +x[1] < 24 && +x[2] < 60 ? +x[1] * 60 + +x[2] : null; }
  function hav(a, b, c, d) { var R = 6371000, t = Math.PI / 180, x = Math.pow(Math.sin((c - a) * t / 2), 2) + Math.cos(a * t) * Math.cos(c * t) * Math.pow(Math.sin((d - b) * t / 2), 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function walkMin(m) { return Math.max(1, Math.ceil(m * 1.4 / 1.2 / 60)); }   // jak w silniku: linia prosta × 1,4, 1,2 m/s

  var netCache = {};
  function getJson(u) { return env.fetch(u).then(function (r) { if (!r.ok) { var e = new Error("http " + r.status); e.status = r.status; throw e; } return r.json(); }); }
  function getNet(area, date) {
    var k = area + date; if (netCache[k]) return netCache[k];
    var p = area === "krk"
      ? getJson("/api/gzm-data/mlp/network/" + date + ".json").catch(function () { return getJson("/api/gzm-data/krk/network/" + date + ".json"); })
      : getJson("/api/gzm-data/network/" + date + ".json");
    netCache[k] = p.then(function (j) { return env.raptor().prepare(j); });
    netCache[k].catch(function () { delete netCache[k]; });
    return netCache[k];
  }
  function getRt(area) {
    var g = function (u) { return env.fetch(u, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { return j && j.ok ? j.trips || {} : {}; }).catch(function () { return {}; }); };
    var p = area !== "krk" ? g("/api/gzm-rt?fc=1") : Promise.all([g("/api/krk-rt?f=A"), g("/api/krk-rt?f=T"), g("/api/krk-rt?f=M")]).then(function (v) { return Object.assign({}, v[0], v[1], v[2]); });
    return p.then(function (trips) { return { trips: trips }; });
  }

  // ---------- miejsce słowami: nazwa przystanku → te same słowa → adres / obiekt z mapy (OSM) ----------
  function stopsNear(net, lat, lon) {
    var list = [];
    for (var i = 0; i < net.n; i++) {
      if (!net.stopPats[i].length) continue;
      var d = hav(lat, lon, net.lat[i], net.lon[i]); if (d <= NEAR_M * 2) list.push({ s: i, d: d });
    }
    list.sort(function (a, b) { return a.d - b.d; });
    var near = list.filter(function (x) { return x.d <= NEAR_M; });
    return (near.length ? near : list.slice(0, 3)).slice(0, 14).map(function (x) { return { s: x.s, walk: walkMin(x.d) }; });
  }
  function byName(net, name, label) { return { label: label || name, stops: net.byName[name].map(function (s) { return { s: s, walk: 0 }; }) }; }
  function matchNames(net, txt) {
    var n = norm(txt), keys = Object.keys(net.byName), words = n.split(/[ ,]+/).filter(Boolean);
    var ex = keys.filter(function (k) { return norm(k) === n; });
    if (ex.length) return { exact: ex };
    var all = keys.filter(function (k) { var kw = norm(k).split(/[ ,]+/); return words.every(function (w) { return kw.some(function (x) { return x === w || (w.length >= 4 && x.indexOf(w) === 0); }); }); });
    return { part: all };
  }
  var geoCache = {};
  function geocode(txt, area) {
    var k = area + "|" + norm(txt); if (geoCache[k] !== undefined) return Promise.resolve(geoCache[k]);
    var p = new URLSearchParams({ format: "jsonv2", q: txt, addressdetails: "1", countrycodes: "pl", viewbox: area === "krk" ? "18.95,50.6,21.5,49.02" : "18.2,50.75,19.75,49.9", bounded: "1", limit: "1", "accept-language": "pl" });
    return getJson("https://nominatim.openstreetmap.org/search?" + p).then(function (j) {
      var g = null;
      if (j && j[0]) {
        var a = j[0].address || {}, street = [a.road || a.pedestrian || a.square || j[0].name || "", a.house_number || ""].join(" ").trim(), town = a.city || a.town || a.village || a.suburb || "";
        g = { lat: +j[0].lat, lon: +j[0].lon, label: [j[0].name && j[0].name !== a.road ? j[0].name : "", street !== j[0].name ? street : "", town].filter(Boolean).join(", ") || txt };
      }
      geoCache[k] = g; return g;
    }, function () { return null; });
  }
  // → { place } albo { ask: [nazwy] } albo { none: true }
  function findPlace(net, txt, area) {
    var m = matchNames(net, txt);
    if (m.exact) return Promise.resolve({ place: byName(net, m.exact[0]) });
    // sama nazwa miejscowości („Tarnowskie Góry”) → dworzec, nie środek miasta z mapy
    var dw = Object.keys(net.byName).filter(function (k) { return norm(k) === norm(txt) + " dworzec"; })[0];
    if (dw) return Promise.resolve({ place: byName(net, dw) });
    if (m.part.length === 1) return Promise.resolve({ place: byName(net, m.part[0]) });
    // kilka przystanków z tymi słowami (np. „Siemianowice urząd”) — dopytać; same miejscowości dają ich dziesiątki
    var words = norm(txt).split(/[ ,]+/).filter(Boolean);
    if (m.part.length > 1 && m.part.length <= 6 && words.length > 1 && !/\d/.test(txt)) return Promise.resolve({ ask: m.part.slice().sort() });
    return geocode(txt, area).then(function (g) {
      if (g) {
        var st = stopsNear(net, g.lat, g.lon);
        if (st.length) return { place: { label: g.label, stops: st, pt: g } };
      }
      return m.part.length ? { ask: m.part.slice().sort().slice(0, 8) } : { none: true };
    });
  }

  // ---------- wynik jako tekst ----------
  var KIND = { bus: "autobus", tram: "tramwaj", trolley: "trolejbus" };
  function leaveOf(x, startAt) { var i = 0, w = 0; while (x.legs[i] && x.legs[i].type === "walk") w += x.legs[i++].min; var f = x.legs[0]; return x.legs[i].dep - w - (startAt[f.from] || 0); }
  function describe(x, n, from, to, startAt, dest) {
    var rides = x.legs.filter(function (l) { return l.type === "ride"; }), last = x.legs[x.legs.length - 1];
    var leave = leaveOf(x, startAt), arr = x.arrTotal, lines = ["Opcja " + n + ": wyjście " + fmt(leave) + ", na miejscu " + fmt(arr) + " (" + (arr - leave) + " min, przesiadki: " + x.transfers + ")"];
    var prev = null, walked = 0;
    x.legs.forEach(function (l, i) {
      if (l.type === "walk") {
        walked += l.min;
        if (l.fromName !== l.toName) lines.push("  • pieszo " + l.min + " min: " + l.fromName + " → " + l.toName);
        return;
      }
      if (i === 0 && startAt[l.from]) lines.push("  • pieszo " + startAt[l.from] + " min na przystanek " + l.fromName);
      else if (i === 1 && x.legs[0].from === x.legs[0].to && x.legs[0].min) lines.push("  • pieszo " + x.legs[0].min + " min na przystanek " + l.fromName);
      if (prev) {
        var spare = l.dep - prev.arr - walked;
        lines.push("  • przesiadka, zapas " + spare + " min" + (spare <= 2 ? " (NA STYK)" : ""));
      }
      lines.push("  • " + (KIND[l.kind] || "linia") + " " + l.line + " (kier. " + l.head + "): " + l.fromName + " " + fmt(l.dep) + " → " + l.toName + " " + fmt(l.arr) + (l.live ? (l.delay ? ", na żywo " + (l.delay > 0 ? "+" : "") + l.delay + " min" : ", na żywo o czasie") : ""));
      prev = l; walked = 0;
    });
    if (last.type === "ride" && dest[last.to]) lines.push("  • pieszo " + dest[last.to] + " min do celu: " + to.label);
    return lines.join("\n");
  }

  function policz(q) {
    var area = q.obszar === "krk" ? "krk" : "gzm", now = env.warsaw();
    var date = /^\d{4}-\d{2}-\d{2}$/.test(q.data || "") ? q.data : now.date;
    var by = hm(q.przyjazd), at = hm(q.odjazd), today = date === now.date;
    if (by == null && at == null) at = today ? now.min : 6 * 60;
    if (date < now.date) return Promise.resolve({ text: "Data " + date + " już minęła — zapytaj pasażera o właściwy dzień." });
    if (!String(q.skad || "").trim() || !String(q.dokad || "").trim()) return Promise.resolve({ text: "Brakuje startu albo celu — zapytaj pasażera." });
    return getNet(area, date).then(function (net) {
      return findPlace(net, q.skad, area).then(function (a) {
        return (a.place ? findPlace(net, q.dokad, area) : Promise.resolve(null)).then(function (b) {
          var bad = !a.place ? [a, q.skad] : !b.place ? [b, q.dokad] : null;
          if (bad) return { text: bad[0].ask ? "NIEJEDNOZNACZNE — „" + bad[1] + "” to może być: " + bad[0].ask.join("; ") + ". Zapytaj pasażera, o który przystanek chodzi (nie zgaduj)." : "Nie znalazłem miejsca „" + bad[1] + "”. Poproś o nazwę przystanku albo adres z miejscowością." };
          var from = a.place, to = b.place;
          var go = function (rt) {
            var R = env.raptor(), startAt = {}, dest = {};
            from.stops.forEach(function (x) { startAt[x.s] = x.walk; });
            to.stops.forEach(function (x) { dest[x.s] = x.walk; });
            var mk = function (t) { return { fromStops: from.stops.map(function (x) { return { s: x.s, t: t + x.walk }; }), dep: t }; };
            var o = { toStops: to.stops.map(function (x) { return { s: x.s, walk: x.walk }; }), maxTransfers: 2, count: 3, rt: rt };
            var list, t0;
            if (by != null) {
              t0 = Math.max(today ? now.min : 0, by - ARRIVE_BACK);
              list = R.searchBy(net, Object.assign(mk(t0), o), mk, by, 0, 60).filter(function (x) { return x.arrTotal <= by; }).slice(-3);
            } else {
              t0 = at; list = R.search(net, Object.assign(mk(t0), o));
            }
            // dojścia liczone od chwili t0 → z godzin w legs wynika wyjście; warianty pieszo zamiast przesiadki (TODO 324)
            var sa = {}; from.stops.forEach(function (x) { sa[x.s] = t0 + x.walk; });
            var walks = R.walkVariants && q.maxWalk !== 0 ? R.walkVariants(net, list, { startAt: sa, dep: t0, dest: dest, maxWalk: q.maxWalk != null ? q.maxWalk : 15, pace: q.pace || 1 }) : [];
            walks.forEach(function (v) {
              var p = v.legs[v.legs.length - 1]; v.legs.forEach(function (l) { if (typeof l.from === "number") { l.fromName = l.fromName || net.name[l.from]; l.toName = l.toName || net.name[l.to]; } });
              if (p.type === "walk") p.toName = p.toName || net.name[p.to];
            });
            var all = list.concat(walks.filter(function (v) { return by == null || v.arrTotal <= by; }));
            all.sort(by != null ? function (x, y) { return leaveOf(x, startAt) - leaveOf(y, startAt); } : function (x, y) { return x.arrTotal - y.arrTotal || leaveOf(y, startAt) - leaveOf(x, startAt); });
            var head = "Trasa " + from.label + " → " + to.label + ", " + date + (by != null ? ", przyjazd najpóźniej " + fmt(by) : ", od " + fmt(at)) + " (komunikacja miejska " + (area === "krk" ? "Kraków i okolice" : "GZM") + ", bez pociągów).";
            if (!all.length) return { from: from.label, to: to.label, text: head + "\nNie znalazłem połączenia (do 2 przesiadek)" + (by != null ? " z przyjazdem na czas" : " od tej godziny") + ". Zaproponuj inną godzinę albo sprawdzenie pociągu." };
            var shown = by != null ? all.slice(-3) : all.slice(0, 3);
            return { from: from.label, to: to.label, text: head + "\n" + shown.map(function (x, i) { return describe(x, i + 1, from, to, startAt, dest); }).join("\n") + "\n" + (today ? "Opóźnienia „na żywo” tylko tam, gdzie jest to napisane." : "Godziny z rozkładu.") };
          };
          return today ? getRt(area).then(go) : go(null);
        });
      });
    }).catch(function (e) {
      if (e && e.status === 404) return { text: "Nie mam jeszcze rozkładu komunikacji na " + date + " (tylko kilka najbliższych dni). Powiedz to pasażerowi." };
      return { text: "Nie udało się pobrać rozkładu komunikacji — spróbuj ponownie za chwilę." };
    });
  }
  return { policz: policz, findPlace: findPlace };
});
