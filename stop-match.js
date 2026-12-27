// TODO 330 (27.12, uwaga użytkownika: Kraków „Plac Centralny im. R.Reagana” → „Nie ma linii”): jedno dopasowanie nazw przystanków
// dla Rozkładów i Planera. Wpisany tekst i nazwy MUSZĄ być dzielone na słowa tak samo (kropka, myślnik, ukośnik, nawias).
(function (root) {
  "use strict";
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").trim(); }
  function words(s) { return norm(s).split(/[\s\-–\/.,()]+/).filter(Boolean); }
  // każde wpisane słowo = początek któregoś słowa nazwy
  function match(name, query) {
    var q = words(query), w = words(name);
    return q.length > 0 && q.every(function (a) { return w.some(function (b) { return b.indexOf(a) === 0; }); });
  }
  // „ten sam przystanek, inaczej zapisany”: różnica tylko w kropkach, spacjach i wielkości liter (polskie znaki zostają)
  function key(s) { return String(s || "").toLowerCase().replace(/[\s.]+/g, ""); }
  // sieć {names, stops:[[nazwa, lat, lon, kod]]}: przystanki o tym samym kluczu i obok siebie dostają jedną nazwę
  // (ZTP przed MLD — kody MLD zaczynają się od „L”). n.canon: dawna albo dowolna pisownia → nazwa obowiązująca.
  function merge(n) {
    var main = {}, ztp = {};
    n.stops.forEach(function (s) {
      var k = key(n.names[s[0]]), mld = /^L/.test(String(s[3] || ""));
      if (!main[k] || (!mld && !ztp[k])) main[k] = s;
      if (!mld) ztp[k] = 1;
    });
    n.canon = {};
    n.stops.forEach(function (s) {
      var old = n.names[s[0]], m = main[key(old)];
      if (m[0] !== s[0] && Math.abs(m[1] - s[1]) < 0.009 && Math.abs(m[2] - s[2]) < 0.014) { n.canon[old] = n.names[m[0]]; s[0] = m[0]; }   // ok. 1 km
    });
    return n;
  }
  // nazwa z linku, ulubionych albo pola → nazwa z sieci (albo null)
  function find(n, name) {
    if (n.canon && Object.prototype.hasOwnProperty.call(n.canon, name)) return n.canon[name];
    if (!n.byKey) { n.byKey = Object.create(null); n.stops.forEach(function (s) { n.byKey[key(n.names[s[0]])] = n.names[s[0]]; }); }
    return n.byKey[key(name)] || null;
  }
  var api = { norm: norm, words: words, match: match, key: key, merge: merge, find: find };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.StopMatch = api;
})(typeof window !== "undefined" ? window : this);
