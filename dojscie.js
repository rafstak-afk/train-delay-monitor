// TODO 277 (22.12.2026, najpierw profil autora): 🗺️ mapka z dojściem z mojego położenia do przystanku (Rozkłady).
// Użycie: Dojscie.open({ name, stands: [{ lat, lon, post, lines: ["6", "T6"] }], pos: { lat, lon, acc } | null })
// Droga: serwer tras OpenStreetMap (FOSSGIS, profil pieszy), kafelki: tile.openstreetmap.org. Położenie wysyłamy dopiero po zgodzie (raz na
// urządzenie). Na mapie niebieska kropka idzie za telefonem; nowa droga tylko po zejściu z trasy (najwyżej co 20 s, do 15 na otwarcie).
// „Mapy Google” dostają tylko cel — położenie bierze sobie sam telefon.
(function (root) {
  "use strict";
  var OK_KEY = "dojscieZgoda", ROUTER = "https://routing.openstreetmap.de/routed-foot/route/v1/driving/", MAX_M = 5000, SPEED = 72;   // 72 m/min — jak w planerze
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var T = function (k, p, fb) { var v = root.I18n && I18n.t ? I18n.t("linie.walk." + k, p) : null; if (v && v !== "linie.walk." + k) return v; return String(fb).replace(/\{(\w+)\}/g, function (_, x) { return p && p[x] != null ? p[x] : ""; }); };

  // ---------- geometria (metry; na krótkich odcinkach wystarcza płaska mapa) ----------
  function dist(a, b) { var r = Math.PI / 180, x = Math.pow(Math.sin((b[0] - a[0]) * r / 2), 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.pow(Math.sin((b[1] - a[1]) * r / 2), 2); return 12742000 * Math.asin(Math.sqrt(x)); }
  // najbliższy punkt drogi: { off: ile metrów od drogi, left: ile metrów drogi zostało }
  function along(pts, p) {
    var best = { off: Infinity, left: 0 }, tail = [0], kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 110540;
    for (var i = pts.length - 2; i >= 0; i--) tail.unshift(tail[0] + dist(pts[i], pts[i + 1]));
    if (pts.length === 1) return { off: dist(pts[0], p), left: 0 };
    for (var k = 0; k + 1 < pts.length; k++) {
      var ax = (pts[k][1] - p[1]) * kx, ay = (pts[k][0] - p[0]) * ky, bx = (pts[k + 1][1] - p[1]) * kx, by = (pts[k + 1][0] - p[0]) * ky;
      var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, off = Math.hypot(ax + t * dx, ay + t * dy);
      if (off < best.off) best = { off: off, left: tail[k + 1] + (1 - t) * Math.sqrt(L) };
    }
    return best;
  }
  function parseRoute(j) {
    var r = j && j.code === "Ok" && j.routes && j.routes[0], c = r && r.geometry && r.geometry.coordinates;
    if (!c || !c.length || !isFinite(r.distance)) return null;
    return { pts: c.map(function (x) { return [x[1], x[0]]; }), m: r.distance };
  }
  function minutes(m) { return Math.max(1, Math.ceil(m / SPEED)); }
  function mTxt(m) { return m < 950 ? Math.max(10, Math.round(m / 10) * 10) + " m" : (Math.round(m / 100) / 10).toString().replace(".", ",") + " km"; }

  // 22.12 (uwaga autora): aplikacja Mapy na Androidzie pomija travelmode=walking z linku https i proponuje samochód.
  // Tam otwieramy ją poleceniem google.navigation z mode=w (od razu nawigacja piesza); bez aplikacji — zwykły link.
  var AND = /Android/i.test(root.navigator && navigator.userAgent || "");
  function googleUrl(p, android) {
    var q = p.lat.toFixed(6) + "," + p.lon.toFixed(6), web = "https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=" + q;
    return android ? "intent:q=" + q + "&mode=w#Intent;scheme=google.navigation;package=com.google.android.apps.maps;S.browser_fallback_url=" + encodeURIComponent(web) + ";end" : web;
  }

  function css() {
    if (document.getElementById("dojscieCss")) return;
    var s = document.createElement("style"); s.id = "dojscieCss";
    s.textContent = ".dj-ov{position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:10px}" +
      ".dj{background:#1c2833;border:1px solid #34495e;border-radius:14px;width:min(560px,100%);max-height:96vh;max-height:96dvh;display:flex;flex-direction:column;overflow:auto;color:#fff;font-family:Arial,sans-serif}" +
      ".dj-t{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 8px 8px 14px}.dj-t b{font-size:16px;line-height:1.25}" +
      ".dj button,.dj a.b{border:0;border-radius:10px;padding:11px 14px;font:800 14.5px Arial,sans-serif;cursor:pointer;background:#3b4a5c;color:#fff;text-decoration:none;display:inline-block}.dj button.pri,.dj a.pri{background:#0b57d0}" +
      ".dj-m{position:relative;height:min(56vh,440px);min-height:220px;flex:none;overflow:hidden;background:#d5dde3;touch-action:none;cursor:grab}.dj-m img{position:absolute;width:256px;height:256px;max-width:none;user-select:none;-webkit-user-drag:none;pointer-events:none}.dj-m svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}" +
      ".dj-z{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:6px}.dj-z button{width:42px;height:42px;padding:0;background:#fff;color:#111;font-size:22px;box-shadow:0 2px 6px rgba(0,0,0,.35)}" +
      ".dj-a{position:absolute;right:4px;bottom:2px;font-size:10.5px;background:rgba(255,255,255,.85);color:#333;padding:1px 4px;border-radius:4px}.dj-a a{color:#0b57d0}" +
      ".dj-s{padding:10px 14px 2px;font-size:18px;font-weight:800;line-height:1.3}.dj-s small{display:block;font-size:13px;font-weight:400;color:#b8c3cf}" +
      ".dj-c{display:flex;gap:7px;overflow-x:auto;padding:8px 14px 2px;flex:none}.dj-c button{flex:none;padding:9px 12px;border:1px solid #48627c;background:#223244}.dj-c .on{background:#ffd400;color:#111;border-color:#ffd400}" +
      ".dj-b{display:flex;gap:8px;flex-wrap:wrap;padding:10px 14px}.dj-n{padding:0 14px 12px;font-size:12px;color:#b8c3cf;line-height:1.4}.dj p{margin:0;padding:4px 14px 8px;font-size:15px;line-height:1.45}";
    document.head.appendChild(s);
  }
  // Regulamin serwera tras: najwyżej 1 zapytanie na sekundę — wspólny licznik dla wszystkich otwarć mapki.
  var GAP = 1100, lastAsk = 0;
  // Wyłącznik bez wydawania wersji (/api/ustawienia); brak odpowiedzi w 2,5 s = mapka działa.
  function mapOn() {
    return new Promise(function (ok) { var t = setTimeout(function () { ok(true); }, 2500);
      fetch("/api/ustawienia").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { clearTimeout(t); ok(!(j && j.mapa === false)); }, function () { clearTimeout(t); ok(true); }); });
  }
  // zgoda „2” (22.12): treść mówi też o dzienniku serwera tras — kto zgodził się na starą („1”), dostaje pytanie jeszcze raz
  function agreed() { try { return localStorage.getItem(OK_KEY) === "2"; } catch (e) { return false; } }

  function open(o) {
    css();
    var stands = (o.stands || []).slice(), pos = o.pos ? { lat: o.pos.lat, lon: o.pos.lon, acc: o.pos.acc } : null, back = document.activeElement;
    if (!stands.length) return;
    var ov = document.createElement("div"); ov.className = "dj-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", T("title", { s: o.name }, "Dojście: {s}"));
    ov.innerHTML = '<div class="dj"><div class="dj-t"><b>🚶 ' + esc(T("title", { s: o.name }, "Dojście: {s}")) + '</b><button type="button" data-x="1" aria-label="' + esc(T("close", null, "Zamknij")) + '">✕</button></div><div class="dj-body"></div></div>';
    document.body.appendChild(ov);
    var body = ov.querySelector(".dj-body"), watch = null, closed = false, ctl = null;
    function close() { if (closed) return; closed = true; if (watch != null) navigator.geolocation.clearWatch(watch); if (ctl) ctl.abort(); clearTimeout(wait); document.removeEventListener("keydown", key); root.removeEventListener("resize", onSize); ov.remove(); if (back && !back.isConnected && back.id) back = document.getElementById(back.id); if (back && back.focus) back.focus(); }
    function key(e) { if (e.key === "Escape") close(); }
    function onSize() { if (view) { fit(); } }
    document.addEventListener("keydown", key); root.addEventListener("resize", onSize);
    ov.addEventListener("click", function (e) { if (e.target === ov || e.target.closest("[data-x]")) close(); });
    ov.querySelector("[data-x]").focus();

    var near = function () { if (pos) stands.sort(function (a, b) { return dist([pos.lat, pos.lon], [a.lat, a.lon]) - dist([pos.lat, pos.lon], [b.lat, b.lon]); }); };
    near();
    var sel = stands[0], picked = false, route = null, state = pos ? "" : "gps", wait = null, asks = 0, seq = 0, view = null, moved = false;
    var gUrl = function () { return googleUrl(sel, AND); };

    var gA = function (c) { return '<a class="' + c + '"' + (AND ? "" : ' target="_blank" rel="noopener"') + ' href="' + esc(gUrl()) + '">' + esc(T("google", null, "Nawiguj w Mapach Google ↗")) + "</a>"; };
    body.innerHTML = "<p>⏳</p>";
    mapOn().then(function (on) {
      if (closed) return;
      if (!on) { body.innerHTML = "<p>" + esc(T("off", null, "Mapka dojścia jest chwilowo wyłączona. Drogę pokażą Mapy Google.")) + '</p><div class="dj-b">' + gA("b pri") + "</div>"; return; }
      if (agreed()) { start(); return; }
      body.innerHTML = "<p>" + esc(T("ask", null, "Mapa i droga pochodzą z serwerów OpenStreetMap. Żeby je pokazać, telefon wyśle tam Twoje położenie i wybrany przystanek. My go nie zapisujemy, ale serwer tras notuje takie zapytania w swoim dzienniku.")) + '</p><div class="dj-b"><button type="button" class="pri" data-ok="1">' + esc(T("yes", null, "Zgoda, pokaż drogę")) + '</button>' + gA("b") + "</div>";
      body.querySelector("[data-ok]").onclick = function () { try { localStorage.setItem(OK_KEY, "2"); } catch (e) {} start(); };
      body.querySelector("[data-ok]").focus();
    });

    function start() {
      body.innerHTML = '<div class="dj-m"><div class="dj-tl"></div><svg aria-hidden="true"></svg><div class="dj-z"><button type="button" data-z="1" aria-label="' + esc(T("in", null, "Przybliż")) + '">+</button><button type="button" data-z="-1" aria-label="' + esc(T("out", null, "Oddal")) + '">−</button><button type="button" data-fit="1" aria-label="' + esc(T("fit", null, "Pokaż całą drogę")) + '">⤢</button></div>' +
        '<div class="dj-a">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener">FOSSGIS</a></div></div>' +
        '<div class="dj-s" role="status"></div><div class="dj-c"></div><div class="dj-b"><a class="b pri"' + (AND ? "" : ' target="_blank" rel="noopener"') + '>' + esc(T("google", null, "Nawiguj w Mapach Google ↗")) + '</a></div><div class="dj-n">' + esc(T("note", null, "Droga z mapy OpenStreetMap — w terenie może się różnić (przejścia, remonty). Kropka idzie za telefonem, póki mapka jest otwarta.")) + ' <a style="color:#8ab4f8" href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">' + esc(T("report", null, "Zgłoś błąd na mapie ↗")) + "</a></div>";
      var m = body.querySelector(".dj-m"), pt = {}, pinch = 0;
      m.addEventListener("pointerdown", function (e) { if (e.target.closest("button,a")) return; pt[e.pointerId] = [e.clientX, e.clientY]; try { m.setPointerCapture(e.pointerId); } catch (x) {} pinch = 0; });
      m.addEventListener("pointermove", function (e) {
        var p = pt[e.pointerId]; if (!p || !view) return; var ids = Object.keys(pt);
        if (ids.length > 1) { pt[e.pointerId] = [e.clientX, e.clientY]; var a = pt[ids[0]], b = pt[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (!pinch) pinch = d; else if (d > pinch * 1.6) { pinch = d; zoom(1); } else if (d < pinch / 1.6) { pinch = d; zoom(-1); } return; }
        view.x -= e.clientX - p[0]; view.y -= e.clientY - p[1]; pt[e.pointerId] = [e.clientX, e.clientY]; moved = true; draw();
      });
      ["pointerup", "pointercancel"].forEach(function (n) { m.addEventListener(n, function (e) { delete pt[e.pointerId]; pinch = 0; }); });
      m.addEventListener("wheel", function (e) { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
      body.addEventListener("click", function (e) {
        var z = e.target.closest("[data-z]"), s = e.target.closest("[data-s]");
        if (z) zoom(+z.dataset.z);
        else if (e.target.closest("[data-fit]")) { moved = false; fit(); }
        else if (e.target.closest("[data-again]")) { asks = 0; ask(true); }
        else if (s) { sel = stands[+s.dataset.s]; picked = true; route = null; moved = false; ask(true); fit(); }
      });
      fit(); info();
      if (pos) ask(true);
      if (navigator.geolocation) watch = navigator.geolocation.watchPosition(onPos, function () { if (!pos) { state = "nogps"; info(); } }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
      else if (!pos) { state = "nogps"; info(); }
    }
    function onPos(g) {
      if (closed) return; var first = !pos;
      pos = { lat: g.coords.latitude, lon: g.coords.longitude, acc: g.coords.accuracy };
      if (first) { near(); if (!picked) sel = stands[0]; }
      if (first || (!route && state === "")) { ask(true); fit(); return; }
      if (route && along(route.pts, [pos.lat, pos.lon]).off > Math.max(40, Math.min(pos.acc || 0, 150)) + route.gap) ask(false);
      draw(); info();
    }
    function ask(force) {
      if (!pos) { info(); return; }
      var here = [pos.lat, pos.lon], end = [sel.lat, sel.lon];
      if (dist(here, end) > MAX_M) { route = null; state = "far"; if (moved) draw(); else fit(); info(); return; }
      if (!force && (Date.now() - lastAsk < 20000 || asks >= 15 || state === "load")) return;
      var my = ++seq, gap = lastAsk + GAP - Date.now(); if (ctl) ctl.abort(); clearTimeout(wait);
      if (gap > 0) { state = "load"; info(); wait = setTimeout(function () { ask(true); }, Math.min(gap, GAP)); return; }   // szybkie stukanie po stanowiskach: pytamy tylko o ostatnie
      lastAsk = Date.now(); asks++; ctl = root.AbortController ? new AbortController() : null;
      var c = ctl, tm = setTimeout(function () { if (c) c.abort(); }, 12000);
      state = "load"; info();
      fetch(ROUTER + [here, end].map(function (p) { return p[1].toFixed(5) + "," + p[0].toFixed(5); }).join(";") + "?overview=full&geometries=geojson", { signal: c ? c.signal : undefined, referrerPolicy: "origin" })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(parseRoute).catch(function () { return null; }).then(function (r) {
          clearTimeout(tm); if (closed || my !== seq) return;
          // droga kończy się na najbliższej ulicy — dokładamy brakujące metry do przystanku i od nas do drogi
          if (r) { r.gap = dist(here, r.pts[0]); r.tail = dist(r.pts[r.pts.length - 1], end); route = r; state = ""; } else state = "err";
          if (!moved) fit(); else draw(); info();
        });
    }
    function left() { var a = along(route.pts, [pos.lat, pos.lon]); return a.left + a.off + route.tail; }
    function info() {
      var el = body.querySelector(".dj-s"); if (!el) return; var h, sub = "", air = pos ? dist([pos.lat, pos.lon], [sel.lat, sel.lon]) : 0;
      if (state === "gps") h = "📍 " + T("wait", null, "Ustalam położenie…");
      else if (state === "nogps") h = "⚠️ " + T("nogps", null, "Telefon nie podał położenia — pokazuję tylko przystanek.");
      else if (state === "far") h = "📏 " + T("far", { d: mTxt(air) }, "{d} w linii prostej — za daleko na mapkę dojścia.");
      else if (route) { var l = left(); h = Math.min(l, air) < 25 ? "✅ " + T("there", null, "Jesteś na miejscu.") : "🚶 " + T("time", { n: minutes(l), d: mTxt(l) }, "ok. {n} min · {d}"); }
      else if (state === "load") h = "⏳ " + T("load", null, "Wytyczam drogę…");
      else h = "⚠️ " + T("err", { d: mTxt(air) }, "Nie udało się wytyczyć drogi. W linii prostej {d}.");
      if (sel.lines && sel.lines.length) sub += (sel.post ? T("post", { n: sel.post }, "st. {n}") + ": " : "") + sel.lines.join(", ");
      if (pos && pos.acc > 60) sub += (sub ? " · " : "") + "📍 " + T("acc", { n: Math.round(pos.acc) }, "położenie z dokładnością ok. {n} m");
      el.innerHTML = esc(h) + (state === "err" ? ' <button type="button" data-again="1">' + esc(T("again", null, "Spróbuj ponownie")) + "</button>" : "") + (sub ? "<small>" + esc(sub) + "</small>" : "");
      var ch = body.querySelector(".dj-c"), many = stands.filter(function (s) { return s.post; }); ch.hidden = many.length < 2; ch.style.display = many.length < 2 ? "none" : "";
      var cur = ch.scrollLeft; ch.innerHTML = many.length < 2 ? "" : stands.map(function (s, i) { return s.post ? '<button type="button" data-s="' + i + '" class="' + (s === sel ? "on" : "") + '" aria-pressed="' + (s === sel) + '">' + esc(T("post", { n: s.post }, "st. {n}")) + "</button>" : ""; }).join(""); ch.scrollLeft = cur;
      body.querySelector(".dj-b a").href = gUrl();
    }
    // ---------- mapa: kafelki + svg ----------
    function X(lon, z) { return (lon + 180) / 360 * 256 * Math.pow(2, z); }
    function Y(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 256 * Math.pow(2, z); }
    function fit() {
      var m = body.querySelector(".dj-m"); if (!m) return;
      var all = [[sel.lat, sel.lon]]; if (pos && state !== "far") all.push([pos.lat, pos.lon]); if (route) all = all.concat(route.pts);
      var w = m.clientWidth, h = m.clientHeight, z = 18, b;
      for (;; z--) { b = all.reduce(function (a, p) { var x = X(p[1], z), y = Y(p[0], z); return [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }, [1e12, 1e12, -1e12, -1e12]); if (z <= 11 || (b[2] - b[0] < w - 110 && b[3] - b[1] < h - 80)) break; }
      view = { z: z, x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }; draw();
    }
    function zoom(d) { if (!view) return; var z = Math.max(11, Math.min(19, view.z + d)), k = Math.pow(2, z - view.z); view = { z: z, x: view.x * k, y: view.y * k }; moved = true; draw(); }
    function draw() {
      var m = body.querySelector(".dj-m"); if (!m || !view) return;
      var w = m.clientWidth, h = m.clientHeight, x0 = view.x - w / 2, y0 = view.y - h / 2, z = view.z, n = Math.pow(2, z), tl = m.querySelector(".dj-tl"), want = {};
      for (var tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + w) / 256); tx++) for (var ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + h) / 256); ty++) if (ty >= 0 && ty < n) want[z + "/" + tx + "/" + ty] = [tx, ty];
      [].slice.call(tl.children).forEach(function (i) { if (!want[i.dataset.k]) i.remove(); });
      Object.keys(want).forEach(function (k) {
        var i = tl.querySelector('[data-k="' + k + '"]'); if (!i) { i = new Image(); i.alt = ""; i.dataset.k = k; i.referrerPolicy = "origin"; i.src = "https://tile.openstreetmap.org/" + k + ".png"; tl.appendChild(i); }
        i.style.left = Math.round(want[k][0] * 256 - x0) + "px"; i.style.top = Math.round(want[k][1] * 256 - y0) + "px";
      });
      var P = function (p) { return [Math.round((X(p[1], z) - x0) * 10) / 10, Math.round((Y(p[0], z) - y0) * 10) / 10]; }, s = "", me = pos && [pos.lat, pos.lon], end = [sel.lat, sel.lon];
      var line = function (a, st) { return '<polyline points="' + a.map(function (p) { return P(p).join(","); }).join(" ") + '" fill="none" stroke-linecap="round" stroke-linejoin="round" ' + st + "/>"; };
      if (route) { s += line(route.pts, 'stroke="#fff" stroke-width="9" opacity=".9"') + line(route.pts, 'stroke="#0b57d0" stroke-width="5"') + line([route.pts[route.pts.length - 1], end], 'stroke="#0b57d0" stroke-width="4" stroke-dasharray="1 8"'); if (me) { var a = along(route.pts, me); if (a.off < 60) s += line([me, route.pts.reduce(function (b, p) { return dist(p, me) < dist(b, me) ? p : b; })], 'stroke="#0b57d0" stroke-width="4" stroke-dasharray="1 8"'); } }
      else if (me && state === "err") s += line([me, end], 'stroke="#b45309" stroke-width="4" stroke-dasharray="8 8"');
      stands.forEach(function (q) { if (q === sel) return; var p = P([q.lat, q.lon]); s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="5" fill="#64748b" stroke="#fff" stroke-width="2"/>'; });
      var e = P(end); s += '<circle cx="' + e[0] + '" cy="' + e[1] + '" r="9" fill="#16a34a" stroke="#fff" stroke-width="3"/><text x="' + (e[0] + 13) + '" y="' + (e[1] + 5) + '" font-size="14" font-weight="700" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">🚏 ' + esc(sel.post ? T("post", { n: sel.post }, "st. {n}") : "") + "</text>";
      if (me) { var q0 = P(me), mpp = 156543.03 * Math.cos(me[0] * Math.PI / 180) / n; s = '<circle cx="' + q0[0] + '" cy="' + q0[1] + '" r="' + Math.min(400, (pos.acc || 0) / mpp).toFixed(1) + '" fill="#2563eb" opacity=".15"/>' + s + '<circle class="dj-me" cx="' + q0[0] + '" cy="' + q0[1] + '" r="8" fill="#2563eb" stroke="#fff" stroke-width="3"/>'; }
      m.querySelector("svg").innerHTML = s;
    }
  }
  var api = { open: open, along: along, dist: dist, parseRoute: parseRoute, minutes: minutes, googleUrl: googleUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Dojscie = api;
})(typeof window !== "undefined" ? window : globalThis);
