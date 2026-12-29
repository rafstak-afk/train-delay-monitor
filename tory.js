// TODO 349: droga po torach między kolejnymi stacjami (mapa). Dane: /data/tory.json (tools/tory/build.mjs).
// Tory.build(json) → sieć; net.path([lat,lon], [lat,lon]) → łamana po torach albo null (wtedy rysujemy prostą);
// Tory.along(łamana, 0..1) → punkt w tej części długości.
(function (root) {
  "use strict";
  var CELL = 0.02, SNAP = 450;   // komórka indeksu ok. 2 km; stacja może leżeć do 450 m od toru
  function dist(a, b) { var x = (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180), y = (a[0] - b[0]) * 110540; return Math.sqrt(x * x + y * y); }
  function decode(s) {
    var out = [], i = 0, la = 0, lo = 0;
    function num() { var r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }
    while (i < s.length) { la += num(); lo += num(); out.push([la / 1e5, lo / 1e5]); }
    return out;
  }
  function build(json) {
    var pts = [], adj = [], ids = {}, grid = {}, segs = [];
    function node(p) { var k = p[0] + "," + p[1], i = ids[k]; if (i === undefined) { i = ids[k] = pts.length; pts.push(p); adj.push([]); } return i; }
    json.e.forEach(function (s) {
      var prev = null;
      decode(s).forEach(function (p) {
        var i = node(p);
        if (prev !== null && prev !== i) {
          var a = pts[prev], d = dist(a, p), n = segs.push([prev, i]) - 1;
          adj[prev].push([i, d]); adj[i].push([prev, d]);
          for (var y = Math.floor(Math.min(a[0], p[0]) / CELL); y <= Math.floor(Math.max(a[0], p[0]) / CELL); y++)
            for (var x = Math.floor(Math.min(a[1], p[1]) / CELL); x <= Math.floor(Math.max(a[1], p[1]) / CELL); x++) (grid[y + "|" + x] = grid[y + "|" + x] || []).push(n);
        }
        prev = i;
      });
    });
    // luki w danych (przebudowy): koniec toru łączymy z najbliższym torem do 250 m, z karą za długość
    pts.map(function (p, i) { return adj[i].length === 1 ? i : -1; }).filter(function (i) { return i >= 0; }).forEach(function (i) {
      var p = pts[i], near = adj[i][0][0], cy = Math.floor(p[0] / CELL), cx = Math.floor(p[1] / CELL), best = null;
      for (var y = cy - 1; y <= cy + 1; y++) for (var x = cx - 1; x <= cx + 1; x++) (grid[y + "|" + x] || []).forEach(function (n) {
        segs[n].forEach(function (j) { if (j === i || j === near) return; var d = dist(p, pts[j]); if (d <= 250 && (!best || d < best[1])) best = [j, d]; });
      });
      if (best) { adj[i].push([best[0], best[1] * 2]); adj[best[0]].push([i, best[1] * 2]); }
    });
    // rzuty stacji na pobliskie tory: [węzeł, koszt, punkt na torze]
    function snap(ll) {
      var cy = Math.floor(ll[0] / CELL), cx = Math.floor(ll[1] / CELL), out = [], seen = {};
      for (var y = cy - 1; y <= cy + 1; y++) for (var x = cx - 1; x <= cx + 1; x++) (grid[y + "|" + x] || []).forEach(function (n) {
        if (seen[n]) return; seen[n] = 1;
        var a = pts[segs[n][0]], b = pts[segs[n][1]], kx = 111320 * Math.cos(ll[0] * Math.PI / 180), ky = 110540;
        var dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, px = (ll[1] - a[1]) * kx, py = (ll[0] - a[0]) * ky, l2 = dx * dx + dy * dy;
        var t = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], off = dist(ll, q);
        if (off > SNAP) return;
        // odległość od toru liczy się mocniej niż metry po torze, żeby nie łapać sąsiedniej linii
        out.push([segs[n][0], off * 3 + dist(q, a), q], [segs[n][1], off * 3 + dist(q, b), q]);
      });
      return out;
    }
    var memo = {};
    function find(from, to) {
      var A = snap(from), B = snap(to);
      if (!A.length || !B.length) return null;
      var straight = dist(from, to), max = straight * 1.8 + 3000;
      var best = {}, prev = {}, start = {}, goal = {}, heap = [];
      function push(d, i) { var k = heap.length; heap.push([d, i]); while (k) { var p = (k - 1) >> 1; if (heap[p][0] <= d) break; heap[k] = heap[p]; k = p; } heap[k] = [d, i]; }
      function pop() {
        var top = heap[0], last = heap.pop(), n = heap.length;
        if (n) { var k = 0; for (;;) { var c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[k] = heap[c]; k = c; } heap[k] = last; }
        return top;
      }
      B.forEach(function (b) { if (!goal[b[0]] || b[1] < goal[b[0]][0]) goal[b[0]] = [b[1], b[2]]; });
      A.forEach(function (a) { if (best[a[0]] === undefined || a[1] < best[a[0]]) { best[a[0]] = a[1]; start[a[0]] = a[2]; push(a[1], a[0]); } });
      var end = -1, total = Infinity;
      while (heap.length) {
        var cur = pop(), d = cur[0], i = cur[1];
        if (d >= total || d > max + 2 * SNAP * 3) break;
        if (d > best[i]) continue;
        if (goal[i] && d + goal[i][0] < total) { total = d + goal[i][0]; end = i; }
        adj[i].forEach(function (e) { var nd = d + e[1]; if (best[e[0]] === undefined || nd < best[e[0]]) { best[e[0]] = nd; prev[e[0]] = i; push(nd, e[0]); } });
      }
      if (end < 0) return null;
      var line = [goal[end][1]], at = end;
      for (;;) { line.push(pts[at]); if (prev[at] === undefined) break; at = prev[at]; }
      line.push(start[at]); line.reverse();
      return length(line) > max ? null : line;
    }
    return { path: function (a, b) { var k = a + ">" + b; return k in memo ? memo[k] : (memo[k] = find(a, b)); } };
  }
  function length(line) { var s = 0; for (var i = 1; i < line.length; i++) s += dist(line[i - 1], line[i]); return s; }
  function along(line, f) {
    var left = length(line) * Math.max(0, Math.min(1, f));
    for (var i = 1; i < line.length; i++) {
      var d = dist(line[i - 1], line[i]);
      if (left <= d && d) { var t = left / d; return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; }
      left -= d;
    }
    return line[line.length - 1];
  }
  var api = { build: build, along: along, length: length };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Tory = api;
})(this);
