// Wyszukiwarka połączeń w całej sieci GZM (autobusy, tramwaje, trolejbusy) —
// algorytm RAPTOR (Round-Based Public Transit Routing), w przeglądarce, na
// pliku dnia /api/gzm-data/network/<data>.json (tools/gzm/build.mjs).
//   var net = GzmRaptor.prepare(json);
//   var list = GzmRaptor.search(net, { from: ["Katowice AWF"], to: ["Krupski Młyn Słoneczna"], dep: 7*60, rt, maxTransfers: 2, count: 5 });
// Przesiadki: ten sam słupek (+1 min), inne słupki do 300 m pieszo (linia prosta
// × 1,4 / 1,2 m/s, min. 1 min). Wynik: podróże bez „gorszych” (później start
// i później meta), od najwcześniejszego odjazdu. Ten sam plik w Node (testy).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GzmRaptor = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var INF = 1e9, TYPE = { 0: "tram", 3: "bus", 11: "trolley" };
  var WALK_M = 300, CHANGE = 1;   // 17.11: zapas po przejściu pieszo 1 min (przejście liczone ostrożnie: 1,2 m/s, w górę, +30 s na światłach)
  // 17.11 (uwaga autora): przesiadka na TYM SAMYM stanowisku albo na zintegrowanym przystanku autobusowo-tramwajowym
  // (ten sam numer stanowiska, tramwajowe z dopiskiem „t”, np. 28501 / 28501t) — dozwolony zapas 0–1 min (w widoku miga na czerwono)
  function sameNo(j, a, b) { var ca = String(j.stops[a][3] || "").replace(/t$/i, ""), cb = String(j.stops[b][3] || "").replace(/t$/i, ""); return !!ca && ca === cb; }
  // TODO 69: minimalny zapas przesiadki w komunikacji — 2 min (wcześniej 1 min na tym samym przystanku i 0 min po przejściu pieszo)
  // WALK_W: minuta chodzenia „kosztuje” pół minuty późniejszego wyjścia — dłuższy marsz tylko wtedy, gdy realnie pozwala wyjść później
  var WALK_W = 0.5;

  function hav(a, b, c, d) { var R = 6371000, t = Math.PI / 180, x = Math.pow(Math.sin((c - a) * t / 2), 2) + Math.cos(a * t) * Math.cos(c * t) * Math.pow(Math.sin((d - b) * t / 2), 2); return 2 * R * Math.asin(Math.sqrt(x)); }

  function prepare(j) {
    var n = j.stops.length, P = j.pats.length;
    var net = { j: j, n: n, name: new Array(n), lat: new Float64Array(n), lon: new Float64Array(n), stopPats: [], foot: [], patTrips: new Array(P), byName: {} };
    for (var i = 0; i < n; i++) {
      var s = j.stops[i]; net.name[i] = j.names[s[0]]; net.lat[i] = s[1]; net.lon[i] = s[2];
      net.stopPats.push([]); net.foot.push([]);
      (net.byName[net.name[i]] = net.byName[net.name[i]] || []).push(i);
    }
    for (var p = 0; p < P; p++) { var seq = j.pats[p][1]; for (var k = 0; k < seq.length; k++) net.stopPats[seq[k]].push(p, k); net.patTrips[p] = []; }
    for (var t = 0; t < j.trips.length; t++) net.patTrips[j.trips[t][0]].push(t);   // kursy już posortowane po starcie
    // przejścia piesze: siatka ~300 m
    var cell = 0.003, grid = {};
    for (i = 0; i < n; i++) { if (!net.lat[i] && !net.lon[i]) continue; var key = Math.floor(net.lat[i] / cell) + "," + Math.floor(net.lon[i] / (cell * 1.6)); (grid[key] = grid[key] || []).push(i); }
    for (i = 0; i < n; i++) {
      if (!net.lat[i] && !net.lon[i]) continue; var gy = Math.floor(net.lat[i] / cell), gx = Math.floor(net.lon[i] / (cell * 1.6));
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        var c = grid[(gy + dy) + "," + (gx + dx)]; if (!c) continue;
        for (var q = 0; q < c.length; q++) {
          var o = c[q]; if (o === i) continue;
          var d = hav(net.lat[i], net.lon[i], net.lat[o], net.lon[o]);
          if (d <= WALK_M) net.foot[i].push(o, Math.max(1, Math.ceil(d * 1.4 / 1.2 / 60)));
        }
      }
    }
    // TODO 71: czasy przejść między przystankami po drogach z OSM (przez jezdnię tylko na przejściach) zamiast linii prostej
    net.fk = {};   // 21.11: rodzaj czasu przejścia między przystankami — do oznaczeń w kartach
    if (j.fw) for (var w0 = 0; w0 + 2 < j.fw.length; w0 += 3) { net.fk[j.fw[w0] + "|" + j.fw[w0 + 1]] = "o"; net.fk[j.fw[w0 + 1] + "|" + j.fw[w0]] = "o"; }
    if (j.fwr) for (var w1 = 0; w1 + 1 < j.fwr.length; w1 += 2) { net.fk[j.fwr[w1] + "|" + j.fwr[w1 + 1]] = "r"; net.fk[j.fwr[w1 + 1] + "|" + j.fwr[w1]] = "r"; }
    if (j.fw) for (var w = 0; w + 2 < j.fw.length; w += 3) {
      var fa = j.fw[w], fb = j.fw[w + 1], fm = j.fw[w + 2], fa2 = net.foot[fa], fb2 = net.foot[fb];
      if (!fa2 || !fb2) continue;
      for (var u = 0; u < fa2.length; u += 2) if (fa2[u] === fb) fa2[u + 1] = fm;
      for (u = 0; u < fb2.length; u += 2) if (fb2[u] === fa) fb2[u + 1] = fm;
    }
    return net;
  }

  function delayOf(net, t, rt) {
    var x = rt && rt.trips && rt.trips[net.j.trips[t][2]];
    if (!x) return 0;
    if (x[1] === "X") return null;   // odwołany
    return Math.round((x[1] || 0) / 60);
  }

  // Pojedynczy przebieg RAPTOR od godziny `dep` (minuty). Zwraca podróże Pareto (czas, przesiadki).
  // startAt (opcjonalnie): przystanek → własna godzina startu (np. słupki przy stacji: przyjazd pociągu + dojście z peronu)
  function raptor(net, origin, destSet, dep, K, rt, startAt, keep, inTime) {
    var j = net.j, n = net.n;
    var tau = [], walkL = [], par = [], star = new Float64Array(n).fill(INF), marked = new Set();
    for (var k = 0; k <= K; k++) { tau.push(new Float64Array(n).fill(INF)); walkL.push(new Uint8Array(n)); par.push(new Array(n)); }
    origin.forEach(function (s) { var t0s = startAt && startAt[s] != null ? Math.max(startAt[s], dep) : dep; tau[0][s] = t0s; star[s] = t0s; marked.add(s); });
    // dojście z przystanku startowego do pobliskich słupków
    var PC = net._pace || 1, FW = function (x) { return PC === 1 ? x : Math.max(1, Math.round(x * PC)); };
    Array.from(marked).forEach(function (s) { var f = net.foot[s]; for (var q = 0; q < f.length; q += 2) { var o = f[q], tt = tau[0][s] + FW(f[q + 1]); if (tt < tau[0][o]) { tau[0][o] = tt; star[o] = tt; walkL[0][o] = 1; par[0][o] = { walk: s, w: f[q + 1] }; marked.add(o); } } });
    var bestDest = INF;
    for (k = 1; k <= K; k++) {
      var Q = new Map();
      marked.forEach(function (s) { var sp = net.stopPats[s]; for (var q = 0; q < sp.length; q += 2) { var p = sp[q], pos = sp[q + 1]; if (!Q.has(p) || pos < Q.get(p)) Q.set(p, pos); } });
      marked = new Set();
      Q.forEach(function (pos0, p) {
        var pat = j.pats[p], seq = pat[1], off = pat[2], fl = pat[3], trips = net.patTrips[p];
        if (net._excl && net._excl[TYPE[j.lines[pat[0]][1]] || "bus"]) return;   // odznaczony środek transportu
        if (net._hide && !j.lines[pat[0]][3] && net._hide[String(j.lines[pat[0]][0]).toUpperCase()]) return;   // ukryta linia (Moje preferencje)
        var trip = -1, t0 = 0, dl = 0, bPos = -1;
        for (var i = pos0; i < seq.length; i++) {
          var s = seq[i];
          if (trip >= 0 && !(+fl[i] & 2)) {
            var arr = t0 + dl + off[2 * i];
            if (arr < star[s] && arr < bestDest) {
              tau[k][s] = arr; star[s] = arr; walkL[k][s] = 0; par[k][s] = { p: p, trip: trip, b: bPos, a: i };
              marked.add(s); if (destSet[s] != null && arr + destSet[s] < bestDest) bestDest = arr + destSet[s];
            }
          }
          var prev = tau[k - 1][s];
          if (prev < INF && i < seq.length - 1 && !(+fl[i] & 1)) {
            var pw = walkL[k - 1][s] && par[k - 1][s], same = !walkL[k - 1][s] || (pw && pw.walk != null && sameNo(j, pw.walk, s));
            var wMin = net._min && walkL[k - 1][s] && par[k - 1][s] ? par[k - 1][s].w || 0 : 0;
            var need = prev + (k > 1 ? Math.max(net._chg != null ? net._chg : !same ? CHANGE : 0, net._min ? net._min - wMin : 0) : 0);   // 13.12: net._chg — stały czas przesiadki (pociągi CZ/SK)   // TODO 69: zapas także po przejściu pieszo (1 min); to samo stanowisko / zintegrowany przystanek — 0 min
            if (trip < 0 || need <= t0 + dl + off[2 * i + 1]) {
              // najwcześniejszy kurs tego wzoru odjeżdżający z i-tego przystanku nie wcześniej niż `need`
              var lo = 0, hi = trips.length, target = need - off[2 * i + 1] - 30;
              while (lo < hi) { var m = (lo + hi) >> 1; if (j.trips[trips[m]][1] < target) lo = m + 1; else hi = m; }
              for (var x = lo; x < trips.length && x < lo + 200; x++) {
                var tt2 = trips[x], d2 = delayOf(net, tt2, rt); if (d2 === null) continue;
                var depT = j.trips[tt2][1] + d2 + off[2 * i + 1];
                if (depT >= need) { if (trip < 0 || depT < t0 + dl + off[2 * i + 1]) { trip = tt2; t0 = j.trips[tt2][1]; dl = d2; bPos = i; } break; }
              }
            }
          }
        }
      });
      // przejścia piesze po tej rundzie
      Array.from(marked).forEach(function (s) {
        if (walkL[k][s]) return;
        var f = net.foot[s];
        for (var q = 0; q < f.length; q += 2) {
          var o = f[q], tt = tau[k][s] + FW(f[q + 1]);
          if (tt < star[o] && tt < bestDest) { tau[k][o] = tt; star[o] = tt; walkL[k][o] = 1; par[k][o] = { walk: s, w: FW(f[q + 1]) }; marked.add(o); if (destSet[o] != null) bestDest = Math.min(bestDest, tt + destSet[o]); }
        }
      });
      if (!marked.size) break;
    }
    if (keep) keep.star = star;
    // odtworzenie podróży (Pareto po liczbie przejazdów)
    var out = [], best = INF;
    for (k = 1; k <= K; k++) {
      var bs = -1, bt = INF;
      Object.keys(destSet).forEach(function (s) { s = +s; if (tau[k][s] + destSet[s] < bt) { bt = tau[k][s] + destSet[s]; bs = s; } });
      if (bs < 0 || bt >= best) continue;
      best = bt;
      var legs = [], s = bs, kk = k, guard = 0;
      while (kk > 0 && guard++ < 20) {
        var pr = par[kk][s]; if (!pr) break;
        if (pr.walk != null) { legs.unshift({ type: "walk", from: pr.walk, to: s, min: pr.w }); s = pr.walk; continue; }
        var pat = j.pats[pr.p], tr = j.trips[pr.trip], d = delayOf(net, pr.trip, rt) || 0, ln = j.lines[pat[0]];
        legs.unshift({ type: "ride", line: ln[0], kind: TYPE[ln[1]] || "bus", head: ln[2], trip: tr[2], from: pat[1][pr.b], to: pat[1][pr.a], dep: tr[1] + d + pat[2][2 * pr.b + 1], arr: tr[1] + d + pat[2][2 * pr.a], depPlan: tr[1] + pat[2][2 * pr.b + 1], delay: d, live: !!(rt && rt.trips && rt.trips[tr[2]]), stops: pr.a - pr.b, _p: pr.p, _t: pr.trip, _b: pr.b, _a: pr.a });
        s = pat[1][pr.b]; kk--;
      }
      if (kk > 0) continue;
      // dojście z przystanku startowego (runda 0)
      var p0 = par[0][s]; if (p0 && p0.walk != null) legs.unshift({ type: "walk", from: p0.walk, to: s, min: p0.w });
      betterBoard(legs, origin, startAt, dep, j);
      bestTransfers(legs, net);
      var arrK = tau[k][bs];
      if (net._stay) { var so = stayOn(legs, net, destSet, bt, inTime); if (so) { if (so.total != null) { arrK = so.arr; bt = so.total; } bestTransfers(legs, net); } }
      legs.forEach(function (l) { delete l._p; delete l._t; delete l._b; delete l._a; });
      var rides = legs.filter(function (l) { return l.type === "ride"; });
      if (!rides.length) continue;
      // godzina wyjścia (odjazd − dojście, także z miejsca startowego) — do wyboru między podróżami (TODO 69)
      var o0 = legs[0].from, d0 = startAt && startAt.dep0 != null ? startAt.dep0 : dep, w0 = startAt && startAt[o0] != null ? Math.max(0, startAt[o0] - d0) : 0;
      var wk0 = (legs[0].type === "walk" ? legs[0].min : 0) + w0;
      out.push({ dep: rides[0].dep, arr: arrK, arrTotal: bt, transfers: rides.length - 1, legs: legs, _lv: rides[0].dep - wk0, _wk: wk0 });
    }
    return out;
  }

  // TODO 67 (20.11, reguła autora): gdy dwa kursy jadą wspólnym odcinkiem, przesiadka JAK NAJWCZEŚNIEJ (pierwszy
  // wspólny / sąsiedni przystanek, na którym zdążysz), chyba że dalej zapas jest wyraźnie lepszy — np. 192 / M28:
  // Osiedle Wieczorka Szkoła (przez jezdnię), a gdy tam na styk — Osiedle Wieczorka Dworzec (jeden chodnik).
  // Ten sam kurs dowożący i odjeżdżający — godzina dotarcia do celu się nie zmienia, zmienia się tylko miejsce przesiadki.
  var COMFY = 3;   // zapas od 3 min = „spokojnie” (🟢)
  function bestTransfers(legs, net) {
    var j = net.j;
    for (var i = 0; i < legs.length; i++) {
      var A = legs[i]; if (A.type !== "ride" || A._p == null) continue;
      var k = i + 1, W = null; if (legs[k] && legs[k].type === "walk") { W = legs[k]; k++; }
      var B = legs[k]; if (!B || B.type !== "ride" || B._p == null) continue;
      var pA = j.pats[A._p], pB = j.pats[B._p], sA = pA[1], sB = pB[1], oA = pA[2], oB = pB[2], fA = pA[3], fB = pB[3];
      var tA = j.trips[A._t][1] + (A.delay || 0), tB = j.trips[B._t][1] + (B.delay || 0);
      var cands = [], maxW = Math.max(W ? W.min : 0, 2);   // nie dłuższe przejście niż dotychczasowe (albo 2 min)
      for (var u = A._b + 1; u < sA.length; u++) {
        if (+fA[u] & 2) continue;                          // tu nie wolno wysiąść
        var su = sA[u], arr = tA + oA[2 * u];
        for (var v = 0; v < B._a; v++) {
          if (+fB[v] & 1) continue;                        // tu nie wolno wsiąść
          var sv = sB[v], w = -1;
          if (sv === su) w = 0;
          else { var f = net.foot[su]; for (var q = 0; q < f.length; q += 2) if (f[q] === sv) { w = f[q + 1]; break; } }
          if (w < 0 || w > maxW) continue;
          var need = Math.max(net._chg != null ? net._chg : sv === su || sameNo(j, su, sv) ? 0 : CHANGE, net._min ? net._min - w : 0), depB = tB + oB[2 * v + 1], slack = depB - arr - w;
          if (slack < need) continue;
          cands.push({ u: u, v: v, w: w, arr: arr, dep: depB, slack: slack });
        }
      }
      if (cands.length < 2) continue;
      cands.sort(function (a, b) { return a.arr - b.arr || a.w - b.w; });
      // najwcześniejsza „spokojna” (zapas ≥ 3 min); gdy żadna — ta z największym zapasem (przy remisie wcześniejsza)
      var pick = cands.find(function (c) { return c.slack >= COMFY; });
      if (!pick) pick = cands.reduce(function (a, b) { return b.slack > a.slack ? b : a; });
      if (pick.u === A._a && pick.v === B._b) continue;
      A._a = pick.u; A.to = sA[pick.u]; A.arr = pick.arr; A.stops = pick.u - A._b;
      B._b = pick.v; B.from = sB[pick.v]; B.dep = pick.dep; B.depPlan = j.trips[B._t][1] + oB[2 * pick.v + 1]; B.stops = B._a - pick.v;
      if (pick.w > 0 || sA[pick.u] !== sB[pick.v]) {
        var nw = { type: "walk", from: sA[pick.u], to: sB[pick.v], min: pick.w };
        if (W) legs[i + 1] = nw; else legs.splice(i + 1, 0, nw);
      } else if (W) legs.splice(i + 1, 1);
    }
  }

  // TODO 164 (7.12, reguła autora): bez przesiadki na linię współbieżną, gdy pojazd, którym już jedziesz, sam dowozi do celu, a zmiana
  // daje mniej niż STAY_MIN minut (przy przesiadce „na styk” — mniej niż STAY_TIGHT). Np. 114 → M28 w Piekarach Bazylice: zysk 1 min.
  // Tak samo, gdy ten sam pojazd dowozi do kolejnej przesiadki (A → B → C, a na C zdążę prosto z A): odcinek B znika, meta bez zmian.
  // inTime(przystanek, przyjazd): dojazd na pociąg — zostajemy tylko wtedy, gdy na peron nadal jest spokojny zapas.
  var STAY_MIN = 5, STAY_TIGHT = 10;
  function stayOn(legs, net, destSet, total, inTime) {
    var j = net.j, res = null;
    // zapas przesiadki na przejazd o indeksie y
    function slackAt(y) { var w = 0, x = y - 1; if (legs[x] && legs[x].type === "walk") { w = legs[x].min; x--; } return legs[y].dep - legs[x].arr - w; }
    function cutAt(A, pos, arr) { A._a = pos; A.to = j.pats[A._p][1][pos]; A.arr = arr; A.stops = pos - A._b; }
    for (var i = 0; i < legs.length; i++) {
      var A = legs[i]; if (A.type !== "ride" || A._p == null) continue;
      var later = []; for (var y = i + 1; y < legs.length; y++) if (legs[y].type === "ride") later.push(y);
      if (!later.length) break;
      var pat = j.pats[A._p], seq = pat[1], off = pat[2], fl = pat[3], t0 = j.trips[A._t][1] + (A.delay || 0);
      // 1) prosto do celu
      var best = null;
      for (var u = A._b + 1; u < seq.length; u++) {
        if (destSet[seq[u]] == null || (+fl[u] & 2)) continue;
        var ar = t0 + off[2 * u], tot = ar + destSet[seq[u]];
        if (inTime && !inTime(seq[u], ar)) continue;
        if (!best || tot < best.total) best = { u: u, arr: ar, total: tot };
      }
      var tight = later.some(function (y) { return slackAt(y) < COMFY; });
      if (best && best.total - total < (tight ? STAY_TIGHT : STAY_MIN)) {
        cutAt(A, best.u, best.arr); legs.splice(i + 1);
        return { arr: best.arr, total: best.total };
      }
      // 2) do dalszej przesiadki — od najdalszego przejazdu
      for (var q = later.length - 1; q >= 1; q--) {
        var C = legs[later[q]], pC = j.pats[C._p], old = slackAt(later[q]), prevW = legs[later[q] - 1], maxW = Math.max(prevW.type === "walk" ? prevW.min : 0, 2), pick = null;
        for (u = A._b + 1; u < seq.length; u++) {
          if (+fl[u] & 2) continue;
          var w = -1, sv = C.from; if (seq[u] === sv) w = 0; else { var f = net.foot[seq[u]]; for (var z = 0; z < f.length; z += 2) if (f[z] === sv) { w = f[z + 1]; break; } }
          if (w < 0 || w > maxW) continue;
          var sl = C.dep - (t0 + off[2 * u]) - w, need = seq[u] === sv || sameNo(j, seq[u], sv) ? 0 : CHANGE;
          if (sl < need || (sl < COMFY && sl < old)) continue;   // nie gorzej niż dotychczasowa przesiadka na C
          if (!pick || sl > pick.sl) pick = { u: u, w: w, sl: sl, arr: t0 + off[2 * u] };
        }
        if (!pick) continue;
        cutAt(A, pick.u, pick.arr);
        var mid = A.to === C.from ? [] : [{ type: "walk", from: A.to, to: C.from, min: pick.w }];
        legs.splice.apply(legs, [i + 1, later[q] - i - 1].concat(mid));
        res = res || {}; break;
      }
    }
    return res;
  }

  // Pierwszy przejazd: spośród przystanków startowych leżących na trasie tego samego kursu (przed miejscem wysiadki)
  // wybierz ten, z którego wychodzi się najpóźniej (godzina odjazdu − dojście); remis → krótsze dojście.
  function betterBoard(legs, origin, startAt, dep, j) {
    var ri = legs[0] && legs[0].type === "ride" ? 0 : legs[1] && legs[1].type === "ride" && legs[0].type === "walk" ? 1 : -1;
    if (ri < 0) return;
    var L = legs[ri]; if (L._p == null) return;
    // dojście liczone od godziny wyjścia z wyszukiwania (dep0), nie od startu bieżącego przebiegu
    var base = startAt && startAt.dep0 != null ? startAt.dep0 : dep;
    var acc = {}; origin.forEach(function (o) { acc[o] = startAt && startAt[o] != null ? startAt[o] : dep; });
    dep = base;
    var pat = j.pats[L._p], seq = pat[1], off = pat[2], fl = pat[3], t0 = j.trips[L._t][1];
    var curS = ri === 1 ? legs[0].from : seq[L._b];
    var curAcc = acc[curS] != null ? acc[curS] : dep, curWalk = (curAcc - dep) + (ri === 1 ? legs[0].min : 0);
    var best = { b: -1, leave: L.dep - curWalk, walk: curWalk, sc: L.dep - curWalk - WALK_W * curWalk };
    for (var b = 0; b < L._a; b++) {
      var sb = seq[b]; if (acc[sb] == null || (+fl[b] & 1)) continue;
      var depB = t0 + L.delay + off[2 * b + 1], w = acc[sb] - dep;
      if (depB < acc[sb]) continue;                       // nie zdążę na ten przystanek
      var leave = depB - w;
      var sc = leave - WALK_W * w;   // TODO 69: nie 15 min marszu dla 3 min późniejszego wyjścia
      if (sc > best.sc || (sc === best.sc && w < best.walk)) best = { b: b, leave: leave, walk: w, sc: sc };
    }
    if (best.b < 0 || (best.b === L._b && ri === 0)) return;
    L.from = seq[best.b]; L.dep = t0 + L.delay + off[2 * best.b + 1]; L.depPlan = t0 + off[2 * best.b + 1]; L.stops = L._a - best.b; L._b = best.b;
    if (ri === 1) legs.shift();
  }

  // Kilka kolejnych podróży (jak „5 propozycji”): przebiegi od coraz późniejszej godziny.
  // Najwcześniejszy dojazd do KAŻDEGO przystanku sieci (jeden przebieg) — np. żeby
  // wybrać stację przesiadkową: najwcześniej na którym peronie zdążę.
  function reachAll(net, o) {
    var origin = [], startAt = null;
    if (o.fromStops) { startAt = {}; o.fromStops.forEach(function (x) { origin.push(x.s); startAt[x.s] = x.t; }); }
    (o.from || []).forEach(function (nm) { (net.byName[nm] || []).forEach(function (s) { origin.push(s); }); });
    var keep = {};
    if (!origin.length) return null;
    raptor(net, origin, {}, o.dep, (o.maxTransfers == null ? 1 : o.maxTransfers) + 1, o.rt, startAt, keep);
    return keep.star;
  }
  // indeks przystanku po kodzie słupka (kody z plików stacji)
  function byCode(net) {
    if (!net._code) { net._code = {}; net.j.stops.forEach(function (x, i) { if (x[3]) net._code[x[3]] = i; }); }
    return net._code;
  }

  // Dojazd NA godzinę (pociąg): ostatnie podróże, którymi zdążę być na peronie do `by` — nie pierwsze od chwili wyjścia.
  // o.toStops = [{ s, walk }] z dojściem przystanek → peron; o.dep = najwcześniejsze wyjście; mk(t) = opcje startu od godziny t.
  // Okno: najkrótszy czas dojazdu + 20 min przed `by`; gdy w nim brak spokojnego dojazdu (zapas ≥ ok) — szersze, na końcu od o.dep.
  function searchBy(net, o, mk, by, ok, minWin) {
    var base = o.dep, run = function (t, one) { return search(net, Object.assign({}, o, mk(t), { arriveBy: by, maxRuns: one ? 1 : 240 })); };
    var f = run(base, true); if (!f.length) return [];
    var fs = mk(base).fromStops || [], ride = Math.min.apply(null, f.map(function (x) {
      var l0 = x.legs[0], st = fs.filter(function (q) { return q.s === l0.from; })[0];
      return x.arrTotal - x.dep + (l0.type === "walk" ? l0.min : 0) + (st ? st.t - base : 0);
    })), wins = minWin ? [minWin, Infinity] : [20, 60, Infinity], res = [];   // minWin: TODO 322 — lista wyników potrzebuje też wcześniejszych kursów, nie tylko tego „na styk”
    for (var i = 0; i < wins.length; i++) {
      var t = Math.max(base, Math.floor(by - ride - wins[i]));
      res = run(t);
      if (t === base || res.some(function (x) { return by - x.arrTotal >= ok; })) break;
    }
    return res;
  }

  // TODO 339: czy każda przesiadka (od wysiadki do odjazdu, z dojściem) ma co najmniej `min` minut
  function minOk(legs, min) {
    var prev = null;
    return legs.every(function (l) { if (l.type !== "ride") return true; var ok = !prev || l.dep - prev.arr >= min; prev = l; return ok; });
  }

  function search(net, o) {
    var origin = [], destSet = {}, startAt = null;
    if (o.fromStops) { startAt = {}; o.fromStops.forEach(function (x) { origin.push(x.s); startAt[x.s] = x.t; }); }
    (o.from || []).forEach(function (nm) { (net.byName[nm] || []).forEach(function (s) { origin.push(s); }); });
    (o.to || []).forEach(function (nm) { (net.byName[nm] || []).forEach(function (s) { destSet[s] = 0; }); });
    // toStops: indeks przystanku albo { s, walk } (dojście od przystanku do celu, np. do domu)
    (o.toStops || []).forEach(function (x) { if (typeof x === "number") destSet[x] = 0; else destSet[x.s] = x.walk || 0; });
    if (!origin.length || !Object.keys(destSet).length) return [];
    var K = net._direct ? 1 : (o.maxTransfers == null ? 2 : o.maxTransfers) + 1, dep = o.dep != null ? o.dep : Math.min.apply(null, (o.fromStops || []).map(function (x) { return x.t; })), all = [], count = o.count || 5;
    if (startAt) startAt.dep0 = dep;
    for (var r = 0; o.arriveBy != null ? r < o.maxRuns : r < count * 3 && all.length < count * 2; r++) {
      var res = raptor(net, origin, destSet, dep, K, o.rt, startAt, null, o.inTime);
      if (!res.length) break;
      if (o.arriveBy != null) {   // późniejsze wyjście nie dowiezie wcześniej — koniec, gdy nawet najszybszy dojazd za późno
        var inT = res.filter(function (x) { return x.arrTotal <= o.arriveBy; });
        if (!inT.length) break;
        inT.forEach(function (x) { all.push(x); });
      } else res.forEach(function (x) { all.push(x); });
      var first = Math.min.apply(null, res.map(function (x) { return x.dep; }));
      dep = Math.max(dep, first) + 1;
      if (o.maxDep && dep > o.maxDep) break;
    }
    // bez duplikatów i bez podróży zdominowanych (później start i nie wcześniejsza meta przy ≥ przesiadkach)
    var key = function (x) { return x.legs.filter(function (l) { return l.type === "ride"; }).map(function (l) { return l.trip + "@" + l.from; }).join(">"); };
    var seen = {}; all = all.filter(function (x) { var kx = key(x); if (seen[kx]) return false; seen[kx] = 1; return true; });
    if (net._min) all = all.filter(function (x) { return minOk(x.legs, net._min); });
    // TODO 69: porównanie po „wartości wyjścia” (wyjście − pół minuty za każdą minutę chodzenia), nie po odjeździe pierwszego kursu —
    // wcześniej późniejszy tramwaj z dalekiego przystanku (15 min pieszo) wypierał bliższy przystanek z wcześniejszym wyjściem
    var sv = function (x) { return x._lv - WALK_W * x._wk; };
    all = all.filter(function (x) { return !all.some(function (y) { return y !== x && sv(y) >= sv(x) && y.arrTotal <= x.arrTotal && y.transfers <= x.transfers && (sv(y) > sv(x) || y.arrTotal < x.arrTotal || y.transfers < x.transfers); }); });
    all.sort(function (a, b) { return a.dep - b.dep || a.arrTotal - b.arrTotal; });
    all = o.arriveBy != null ? all.slice(-count) : all.slice(0, count);
    // TODO 109 (26.11): bezpośrednie kursy (bez przesiadki) między tymi samymi przystankami, które ruszają w oknie wyników,
    // ale dowiozą później niż inne (np. 48 o 6:21 → 6:30, gdy 297 o 6:23 → 6:29) — pokazujemy je z oznaczeniem „później na miejscu”
    if (o.withSlower && all.length) {
      var j0 = net.j, lo = Math.min.apply(null, all.map(function (x) { return x.dep; })), hi = Math.max.apply(null, all.map(function (x) { return x.dep; }));
      var have = {}; all.forEach(function (x) { x.legs.forEach(function (l) { if (l.type === "ride") have[l.trip] = 1; }); });
      var extra = [], seenT = {};
      origin.forEach(function (s0) {
        var sp = net.stopPats[s0], w0 = startAt && startAt[s0] != null ? Math.max(0, startAt[s0] - startAt.dep0) : 0;
        for (var q = 0; q + 1 < sp.length; q += 2) {
          var p = sp[q], kb = sp[q + 1], pat = j0.pats[p], seq = pat[1], off = pat[2], fl = pat[3] || "";
          if (+fl[kb] & 1) continue;   // tu nie wolno wsiąść
          var ka = -1; for (var u = kb + 1; u < seq.length; u++) if (destSet[seq[u]] != null && !(+fl[u] & 2)) { ka = u; break; }
          if (ka < 0) continue;
          var ln = j0.lines[pat[0]], trs = net.patTrips[p];
          for (var t = 0; t < trs.length; t++) {
            var tr = j0.trips[trs[t]], tid = tr[2]; if (have[tid] || seenT[tid]) continue;
            var dd = delayOf(net, trs[t], o.rt); if (dd === null) continue;
            var dep1 = tr[1] + dd + off[2 * kb + 1]; if (dep1 < lo || dep1 > hi) continue;
            var arr1 = tr[1] + dd + off[2 * ka], tot = arr1 + (destSet[seq[ka]] || 0);
            var fast = all.filter(function (x) { return x.dep >= dep1 && x.arrTotal < tot; }).sort(function (a, b) { return a.arrTotal - b.arrTotal; })[0];
            if (!fast) continue;
            seenT[tid] = 1;
            var fr = fast.legs.filter(function (l) { return l.type === "ride"; })[0];
            var legs1 = [];
            if (w0) legs1.push({ type: "walk", from: s0, to: s0, min: w0 });
            legs1.push({ type: "ride", line: ln[0], kind: TYPE[ln[1]] || "bus", head: ln[2], trip: tid, from: seq[kb], to: seq[ka], dep: dep1, arr: arr1, depPlan: tr[1] + off[2 * kb + 1], delay: dd, live: !!(o.rt && o.rt.trips && o.rt.trips[tid]), stops: ka - kb });
            extra.push({ dep: dep1, arr: arr1, arrTotal: tot, transfers: 0, legs: legs1, _lv: dep1 - w0, _wk: w0, slower: { line: fr ? fr.line : "", dep: fr ? fr.dep : fast.dep, arr: fast.arrTotal } });
          }
        }
      });
      all = all.concat(extra.slice(0, 4)).sort(function (a, b) { return a.dep - b.dep || a.arrTotal - b.arrTotal; });
    }
    return all.map(function (x) {
      delete x._lv; delete x._wk;
      x.legs.forEach(function (l) { l.fromName = net.name[l.from]; l.toName = net.name[l.to]; l.fromCode = net.j.stops[l.from][3]; l.toCode = net.j.stops[l.to][3]; });
      return x;
    });
  }

  // TODO 324 (25.12): dojście pieszo zamiast przesiadki. Z gotowych podróży z przesiadkami robi warianty:
  // na końcu — wysiadasz wcześniej i idziesz do celu (gdy jesteś wcześniej na miejscu);
  // na początku — idziesz do dalszego przystanku i wsiadasz od razu w drugi kurs (gdy możesz wyjść później).
  // o.startAt = { przystanek: od kiedy tam jesteś }, o.dest = { przystanek: dojście z niego do celu },
  // o.fromPt / o.toPt = { lat, lon, label } (adres, GPS — dojście w linii prostej), o.maxWalk (min),
  // o.min(a, b) = minuty między przystankami z drogi po OSM albo null (wtedy liczę z linii prostej), o.pace.
  function walkVariants(net, list, o) {
    var out = [], seen = {}, pace = o.pace || 1;
    var rideKey = function (legs) { return legs.filter(function (l) { return l.type === "ride"; }).map(function (l) { return l.trip + "@" + l.from; }).join(">"); };
    list.forEach(function (x) { seen[rideKey(x.legs)] = 1; });
    var mins = function (m) { return Math.max(1, Math.ceil(m * 1.4 / 1.2 / 60 * pace)); };
    var between = function (a, b) {
      var road = o.min ? o.min(a, b) : null;
      if (road != null) return { min: road, road: true };
      return { min: mins(hav(net.lat[a], net.lon[a], net.lat[b], net.lon[b])), road: false };
    };
    var toPoint = function (s, p) { return mins(hav(net.lat[s], net.lon[s], p.lat, p.lon)); };
    var named = function (l) {
      if (typeof l.from === "number") { l.fromName = net.name[l.from]; l.fromCode = net.j.stops[l.from][3]; }
      if (typeof l.to === "number") { l.toName = net.name[l.to]; l.toCode = net.j.stops[l.to][3]; }
      return l;
    };
    var add = function (legs, arr, arrTotal) {
      var rides = legs.filter(function (l) { return l.type === "ride"; }), k = rideKey(legs);
      var v = { dep: rides[0].dep, arr: arr, arrTotal: arrTotal, transfers: rides.length - 1, legs: legs, walkInstead: true, _k: k };
      out.push(v);
    };
    list.forEach(function (x) {
      var at = []; x.legs.forEach(function (l, i) { if (l.type === "ride") at.push(i); });
      if (at.length < 2) return;
      // koniec: po którymś kursie idę pieszo prosto do celu
      for (var r = 0; r < at.length - 1; r++) {
        var ride = x.legs[at[r]], best = null;
        Object.keys(o.dest || {}).forEach(function (d) {
          d = +d; if (d === ride.to) return;
          var w = between(ride.to, d); if (w.min > o.maxWalk) return;
          var t = ride.arr + w.min + o.dest[d];
          if (!best || t < best.t) best = { t: t, a: ride.arr + w.min, leg: named({ type: "walk", from: ride.to, to: d, min: w.min, road: w.road }) };
        });
        if (o.toPt) {
          var wp = toPoint(ride.to, o.toPt);
          if (wp <= o.maxWalk && (!best || ride.arr + wp < best.t)) best = { t: ride.arr + wp, a: ride.arr + wp, leg: { type: "walk", min: wp, fromName: net.name[ride.to], toName: o.toPt.label, toPlace: true } };
        }
        if (best && best.t < x.arrTotal) add(x.legs.slice(0, at[r] + 1).concat([best.leg]), best.a, best.t);
      }
      // początek: idę pieszo do przystanku drugiego (albo dalszego) kursu — wychodzę później, na miejscu o tej samej godzinie
      var first = x.legs[at[0]], walk0 = at[0] > 0 ? x.legs[at[0] - 1].min : 0;
      var leave0 = first.dep - walk0;
      for (var k = 1; k < at.length; k++) {
        var next = x.legs[at[k]], bs = null;
        Object.keys(o.startAt || {}).forEach(function (s) {
          s = +s; if (s === next.from) return;
          var w = between(s, next.from); if (w.min > o.maxWalk) return;
          var leave = next.dep - w.min - CHANGE;
          if (leave < o.startAt[s]) return;
          if (!bs || leave > bs.leave) bs = { leave: leave, leg: named({ type: "walk", from: s, to: next.from, min: w.min, road: w.road }) };
        });
        if (bs && bs.leave > leave0) add([bs.leg].concat(x.legs.slice(at[k])), x.arr, x.arrTotal);
      }
    });
    // bez wariantów gorszych od innej podróży (wychodzisz nie później, jesteś nie wcześniej, przesiadek nie mniej)
    var leaveOf = function (v) { var i = 0, w = 0; while (v.legs[i].type === "walk") w += v.legs[i++].min; var s = v.legs[0].type === "walk" ? v.legs[0].from : v.legs[i].from; return v.legs[i].dep - w - Math.max(0, ((o.startAt || {})[s] || 0) - (o.dep || (o.startAt || {})[s] || 0)); };
    var all = list.concat(out);
    out = out.filter(function (v) { return !all.some(function (y) { var ly = leaveOf(y), lv = leaveOf(v); return y !== v && ly >= lv && y.arrTotal <= v.arrTotal && y.transfers <= v.transfers && (ly > lv || y.arrTotal < v.arrTotal || y.transfers < v.transfers); }); });
    out.sort(function (a, b) { return a.arrTotal - b.arrTotal || b.dep - a.dep; });
    return out.filter(function (v) { if (seen[v._k]) return false; seen[v._k] = 1; delete v._k; return true; }).slice(0, 2);
  }

  return { minOk: minOk, walkVariants: walkVariants, prepare: prepare, search: search, searchBy: searchBy, reachAll: reachAll, byCode: byCode };
});
