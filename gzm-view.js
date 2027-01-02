// Widok „🚌 Przesiadki GZM” (zakładka w planerze). Wymaga gzm-core.js.
//   var v = GzmView.mount(element, { stationId, arr: "HH:MM", date, train: {number, scheduleId, orderId, station} });
//   v.start() — pokazany: odświeżanie na żywo co 25 s, licznik co 5 s
//   v.stop()  — ukryty: bez odpytywania
//   v.open({ stationId, arr, date, train }) — nowa przesiadka (np. z karty pociągu)
// Dane: /api/gzm-data/index.json + stations/<id>.json (raz na godzinę),
// opóźnienia GZM: /api/gzm-rt, pociąg: /api/train-details (co 60 s).
(function () {
  "use strict";
  var C = window.GzmCore;
  var CSS =
    '.gz .gz-dt{display:flex;gap:10px;width:100%}.gz .gz-dt input{flex:1 1 0;min-width:0;padding:14px!important;border-radius:10px!important;border:0!important;font-size:16px!important;background:#fff!important;color:#102027!important;color-scheme:light}' +
    '.gz .gz-ddw{position:relative}' +
    '.gzmap-ov{position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:10px}' +
    '.gzmap-box{background:#1c2833;border:1px solid #34495e;border-radius:14px;width:min(560px,100%);max-height:96vh;display:flex;flex-direction:column;overflow:hidden;color:#fff;font-family:Arial,sans-serif}' +
    '.gzmap-top{display:flex;gap:6px;padding:10px;align-items:center}.gzmap-top input{flex:1;min-width:0;padding:9px;border-radius:9px;border:1px solid #48627c;background:#223244;color:#fff;font-size:15px}' +
    '.gzmap-btn{border:0;border-radius:9px;padding:9px 12px;font-weight:800;cursor:pointer;background:#374151;color:#fff;font-size:14px}.gzmap-btn.ok{background:#15803d}.gzmap-btn.pri{background:#0b57d0}' +
    '.gzmap{position:relative;height:min(60vh,460px);overflow:hidden;background:#aad3df;touch-action:none;cursor:grab}.gzmap img{position:absolute;width:256px;height:256px;user-select:none;-webkit-user-drag:none;pointer-events:none}' +
    '.gzmap-x{position:absolute;left:50%;top:50%;width:34px;height:34px;margin:-34px 0 0 -17px;font-size:32px;line-height:34px;text-align:center;pointer-events:none;filter:drop-shadow(0 2px 2px rgba(0,0,0,.6))}' +
    '.gzmap-z{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:6px}.gzmap-z button{width:38px;height:38px;border-radius:9px;border:0;background:#fff;color:#111;font-size:22px;font-weight:900;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.35)}' +
    '.gzmap-attr{position:absolute;right:4px;bottom:2px;font-size:10.5px;background:rgba(255,255,255,.8);color:#333;padding:1px 4px;border-radius:4px}' +
    '.gzmap-bot{display:flex;gap:8px;justify-content:space-between;align-items:center;padding:10px;flex-wrap:wrap}.gzmap-bot small{color:#b8c3cf}' +
    '.gz .gz-fardeps{margin:4px 0 2px 26px}.gz .gz-fardep{padding:6px 8px;border-radius:8px;cursor:pointer;font-size:13.5px}.gz .gz-fardep:hover{background:rgba(255,255,255,.05)}' +
    '.gz .gv .v2-tap{cursor:pointer}' +
    '.gz .gv .card{margin:10px 0}.gz .gv .c-route{font-size:15px}.gz .gv .c-sub{font-size:13px;margin-top:3px;color:#fff}.gz .gv .c-sub b{color:var(--yellow)}' +
    '.gz .gv .leg.v2-walk{padding:5px 0}.gz .gv .leg.v2-walk .leg-t{font-weight:400;color:var(--muted);font-size:12.5px}.gz .gv .leg.v2-walk .leg-st{font-size:12.5px}' +
    '.gz .gv .chip .ct{display:block;font-size:17px;font-weight:900;color:#fff}' +
    '.gz .gv details.v2-more{margin-top:8px;border-top:1px dashed var(--line);padding-top:6px}.gz .gv details.v2-more summary{cursor:pointer;font-size:13px;font-weight:800;color:var(--cyan)}' +
    '.gz .gv .c-actions .btn-sm{font-size:12.5px}' +
    '.gz .gv .v2-gtimes{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.gz .gv .v2-gtimes .chip{cursor:pointer;font-size:11.5px;text-align:center;min-width:72px}.gz .gv .v2-gtimes .chip .ct{font-size:15px}.gz .gv .v2-gtimes .chip.on{outline:2px solid var(--cyan)}' +
    '.gz .gv .v2c{cursor:pointer;padding:10px 14px}.gz .gv .v2c-r1{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:18px}.gz .gv .v2c-r1 b{font-size:19px}.gz .gv .v2c-dur{font-size:14px;color:#cfe0f5;white-space:nowrap}' +
    '.gz .gv .v2c-r2{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:6px;font-size:14px}.gz .gv .v2c-l{background:#22344a;border-radius:7px;padding:2px 7px;font-weight:700}.gz .gv .v2c-t{background:#1d3a66}.gz .gv .v2c-w{color:#9fb0c2}.gz .gv .v2c-sep{color:#6b7c90}' +
    '.gz .gv .v2c-r3{margin-top:5px;font-size:12.5px;color:#9fb0c2}.gz .gv .v2c-hide{background:#22344a;border:1px solid #34495e;border-radius:8px;color:#cfe0f5;cursor:pointer;font-size:14px;font-weight:700;padding:6px 12px;margin-top:4px}.gz .gv .v2c-open .c-head{cursor:pointer}.gz .gv .v2c-open{margin:10px 0}' +
    '.gz .gv .v2-dep{cursor:pointer;padding:10px 12px}.gz .gv .v2-dep .c-route{font-size:14.5px}' +
    '.gz .gv .gz-fav{background:none;border:0;color:var(--yellow);font-size:16px;cursor:pointer;padding:0 2px;vertical-align:middle}' +
    '.gz .gz-plk{font-size:12.5px;font-weight:700;color:var(--cyan,#5dade2);text-decoration:none;white-space:nowrap}.gz .gz-plk:hover{text-decoration:underline}' +
    '.gz .gz-nod{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:#f39c12;color:#111;font-weight:900;font-size:11px;margin-left:5px;cursor:pointer;vertical-align:middle}' +
    '.gz .gz-nodbox{margin:6px 0;padding:10px 12px;border:1px solid #f39c12;border-radius:10px;background:rgba(243,156,18,.1);font-size:13px;line-height:1.45}.gz .gz-nodbox a{display:inline-block;margin-top:6px;font-weight:700;color:#ffd400}' +
    '.gz .gz-far{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#a855f7;color:#fff;font-weight:900;font-size:12px;margin-right:5px;vertical-align:middle;flex:0 0 auto}' +
    '.gz .gz-farbox{margin:10px 0;padding:12px;border:1px solid #a855f7;border-radius:12px;background:rgba(168,85,247,.1);font-size:13.5px;line-height:1.45}' +
    '.gz .gz-farrow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px}' +
    '.gz .gz-searching{margin:10px 0;padding:16px 14px;border-radius:12px;border:2px solid #ffd400;background:rgba(255,212,0,.1);color:#ffe8a3;font-size:17px;font-weight:900;text-align:center;animation:gzPulse 1.1s ease-in-out infinite}' +
    '@keyframes gzPulse{0%,100%{transform:scale(1);box-shadow:0 0 0 0 rgba(255,212,0,.45)}50%{transform:scale(1.035);box-shadow:0 0 22px 4px rgba(255,212,0,.35)}}' +
    '@media (prefers-reduced-motion:reduce){.gz .gz-searching{animation:none}}' +
    '.gz .gz-stack{position:relative;width:100%;display:flex;flex-direction:column;gap:8px}.gz .gz-stack>.gz-st{width:100%;flex:0 0 auto!important;min-width:0}.gz .gz-stack #gzCFrom,.gz .gz-stack #gzCTo{padding-right:54px}' +
    '.gz .gz-swap{position:absolute;right:10px;top:50%;transform:translateY(-50%);z-index:6;border:1px solid var(--line);background:var(--panel);color:#fff;border-radius:50%;width:38px;height:38px;font-size:16px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.35)}.gz .gz-swap:hover{background:#2a3b4d}' +
    '.gz .gz-dd{display:none;position:absolute;z-index:10000;top:calc(100% + 4px);left:0;right:0;background:#172433;border:1px solid #48627c;border-radius:12px;box-shadow:0 14px 35px rgba(0,0,0,.45);max-height:280px;overflow:auto;text-align:left}' +
    '.gz .gz-dd.open{display:block}' +
    '.gz .gz-dd-item{display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;width:100%;border:0;border-bottom:1px solid rgba(255,255,255,.07);background:transparent;color:#fff;padding:10px 12px;text-align:left;cursor:pointer;font-family:inherit;font-size:14px}' +
    '.gz .gz-dd-item:hover,.gz .gz-dd-item.active{background:#223244}' +
    '.gz .gz-dd-name{font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gz .gz-dd-kind{opacity:.65;font-size:12px}' +
    '.gz .gz-dd-net{display:inline-block;opacity:1;font-size:11px;font-weight:800;border-radius:8px;padding:2px 7px;margin-left:8px;white-space:nowrap;background:#12352b;color:#34d399}.gz .gz-dd-net.k{background:#3b2a12;color:#fbbf24}' +
    '.gz .gz-dd-none{padding:10px 12px;font-size:13.5px;color:#fde68a;background:#2a2412}.gz-auto{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;color:#b8c6d6;background:#14202b;border:1px dashed #34495e;border-radius:12px;padding:8px 11px;margin:4px 2px 8px}' +
    '.gz-auto.gz-auto-d{background:none;border:0;padding:0 2px;margin:0 2px 6px;gap:6px;font-size:12.5px;color:var(--muted,#9fb0cf)}.gz-auto-d b{color:#c9d6e3;font-weight:700}.gz-auto-d small{display:none}.gz-auto-d button{margin-left:0;min-height:28px;padding:0 10px;border:1px solid #34495e;border-radius:14px;font-size:12px;font-weight:700}' +
    '.gz-auto b{color:#fff}.gz-auto button{margin-left:auto;background:none;border:0;color:#8fb8f5;font-weight:800;font-size:13.5px;cursor:pointer;min-height:32px}' +
    '.gz .gz-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin:8px 0}' +
    '.gz .gz-bar label{font-size:12px;color:var(--muted);display:block;margin-bottom:3px}' +
    '.gz .gz-bar select,.gz .gz-bar input{width:auto;min-width:0;padding:9px;border-radius:9px;border:1px solid var(--line);background:var(--card);color:#fff;font-size:15px;font-family:inherit}' +
    '.gz .gz-st{flex:1 1 180px}.gz .gz-st select{width:100%}' +
    '.gz .gz-head{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px;margin:10px 0}' +
    '.gz .gz-head b{font-size:15px}.gz .gz-sub{color:var(--muted);font-size:12.5px;margin-top:3px;line-height:1.45}' +
    '.gz .gz-live{font-size:12px;margin-top:4px}.gz .gz-live.on{color:var(--green)}.gz .gz-live.off{color:var(--yellow)}' +
    '.gz .gz-btn{border:0;border-radius:10px;background:var(--blue);color:#fff;font-weight:800;cursor:pointer;font-family:inherit;padding:8px 12px;font-size:13px}' +
    '.gz .gz-btn.sec{background:var(--grey)}' +
    '.gz h3{font-size:14px;margin:14px 2px 6px;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}' +
    '.gz .gz-dep{display:grid;grid-template-columns:54px minmax(0,1fr) auto;gap:4px 10px;align-items:center;background:var(--panel);border:1px solid var(--line);border-left:5px solid var(--grey);border-radius:12px;padding:9px 11px;margin:6px 0;transition:transform .25s,opacity .25s}' +
    '.gz .gz-dep.ok{border-left-color:var(--green)}.gz .gz-dep.tight{border-left-color:var(--yellow);box-shadow:0 0 0 1px rgba(255,204,0,.35)}' +
    '.gz .gz-dep.missed{opacity:.5}.gz .gz-dep.cancelled{opacity:.6}.gz .gz-dep.cancelled .gz-t{text-decoration:line-through}' +
    '@keyframes gzEdgeB{50%{background:rgba(255,77,77,.45)}}.gz .gv .ce-mu{color:#93a4b8;font-size:13px}' +
    '.gz .gv .ce-ok{color:#5dd39e;font-weight:800}.gz .gv .ce-tight{color:#ffcc00;font-weight:800}.gz .gv .ce-missed,.gz .gv .ce-edge{color:#ff6b6b;font-weight:800}' +
    '.gz .gv .f-r1{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.gz .gv .f-r1 b{font-size:21px}.gz .gv .f-st{font-weight:800;font-size:15px;white-space:nowrap}' +
    '.gz .gv .f-how{margin-top:6px;font-size:15.5px;line-height:1.4}.gz .gv .f-how b{font-weight:800}.gz .gv .f-meta{margin-top:4px;font-size:13.5px;color:#9fb0c2;line-height:1.4}' +
    '.gz .gv .f-tt{width:100%;border-collapse:collapse;margin-top:8px}.gz .gv .f-tt td{padding:9px 0;vertical-align:top;border-top:1px solid #2a3a4c}.gz .gv .f-tt tr:first-child td{border-top:0}' +
    '.gz .gv .f-tt .h{width:60px;font-weight:800;font-size:17px;white-space:nowrap}.gz .gv .f-tt .w{font-size:16px;line-height:1.4;overflow-wrap:anywhere}.gz .gv .f-tt .w b{font-weight:800}.gz .gv .f-sm{display:block;font-size:13.5px;color:#9fb0c2;margin-top:1px}' +
    '.gz .gv .f-tt tr.x-ok td{background:rgba(93,211,158,.08)}.gz .gv .f-tt tr.x-tight td{background:rgba(255,204,0,.10)}.gz .gv .f-tt tr.x-missed td,.gz .gv .f-tt tr.x-edge td{background:rgba(255,77,77,.14)}.gz .gv .f-tt tr.x-edge td{animation:gzEdgeB 1s steps(2) infinite}' +
    '.gz .gv .f-tt tr[class^="x-"] .h{padding-left:6px;border-radius:10px 0 0 10px}.gz .gv .f-tt tr[class^="x-"] .w{padding-right:6px;border-radius:0 10px 10px 0}' +
    '.xfer.edge{border:1px solid rgba(255,77,77,.8)!important;animation:gzEdge 1s ease-in-out infinite}@keyframes gzEdge{50%{background:rgba(255,77,77,.35)}}@media(prefers-reduced-motion:reduce){.xfer.edge{animation:none;background:rgba(255,77,77,.25)}}' +
    '.gz-rt-more{margin:2px 0}.gz-rt-more>summary{cursor:pointer;color:var(--muted,#9fb0c2);font-size:13px;padding:6px 2px;list-style:none}.gz-rt-more>summary::-webkit-details-marker{display:none}.gz-rt-more[open]>summary{color:#cfe0f5}' +
    '.gz .gz-dep.flash{animation:gzFlash 1.4s ease-out}@keyframes gzFlash{0%{box-shadow:0 0 0 3px #ffd400}100%{box-shadow:none}}' +
    '.gz .gz-line{font-weight:900;font-size:16px;text-align:center;border-radius:8px;padding:5px 2px;background:#2b3e52}' +
    '.gz .gz-line.tram{background:#7a1f2b}.gz .gz-line.trolley{background:#1f5a3a}.gz .gz-line small{display:block;font-size:10px;font-weight:700;opacity:.85}' +
    '.gz .gz-main{min-width:0}.gz .gz-dir{font-weight:800;font-size:14px;overflow-wrap:anywhere;line-height:1.3}' +
    '.gz .gz-stop{color:var(--muted);font-size:12.5px;overflow-wrap:anywhere;line-height:1.35}' +
    '.gz .gz-dep[data-tripx]{cursor:pointer}' +
    '.gz .gz-trip{background:#141f2b;border:1px solid var(--line);border-top:0;border-radius:0 0 12px 12px;margin:-8px 0 8px;padding:8px 11px 10px;font-size:13px}' +
    '.gz .gz-trip-pos{color:var(--cyan);font-weight:700;margin:2px 0 6px}.gz .gz-trip-pos a{color:var(--cyan)}' +
    '.gz .gz-tr{display:grid;grid-template-columns:56px 1fr;gap:6px;padding:3px 0;border-left:3px solid var(--line);padding-left:8px}' +
    '.gz .gz-tr.past{opacity:.45}.gz .gz-tr.me{border-left-color:var(--yellow);font-weight:800}.gz .gz-tr.here{border-left-color:var(--cyan)}' +
    '.gz .gz-legs{display:flex;flex-direction:column;gap:5px}' +
    '.gz .gz-leg{display:grid;grid-template-columns:auto 1fr;gap:2px 8px;align-items:baseline;font-size:13.5px;color:#fff}' +
    '.gz .gz-leg .ln{font-weight:900;min-width:34px;text-align:center;background:#24384c;border-radius:6px;padding:1px 5px;font-size:12.5px}' +
    '.gz .gz-leg .tm{font-weight:800}.gz .gz-leg .to{grid-column:2;color:var(--muted)}' +
    '.gz .gz-walk{font-size:12.5px;color:var(--muted);padding-left:4px}' +
    '.gz .gz-fin{font-size:13px;color:#fff;font-weight:700;margin-top:3px}' +
    '.gz .gz-tap{font-size:11.5px;color:var(--cyan);margin-top:3px}' +
    '.gz .gz-trip h5{margin:8px 0 4px;font-size:13px;color:#fff}' +
    '.gz .gz-total{font-size:12px;color:var(--cyan);font-weight:700;margin-top:2px}' +
    '.gz .gz-right{text-align:right;white-space:nowrap}.gz .gz-t{font-weight:900;font-size:16px}.gz .gz-in{font-size:12px;color:var(--muted)}' +
    '.gz .gz-st-ok{color:var(--green)}.gz .gz-st-tight{color:var(--yellow)}.gz .gz-st-missed{color:var(--red)}' +
    '.gz .plan-strike{text-decoration:line-through;color:var(--muted);font-weight:400;font-size:13px}' +
    '.gz .gz-fav{border:0;background:none;color:#ffd400;font-size:18px;cursor:pointer;padding:0 2px}' +
    '.gz .gz-chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}' +
    '.gz .gz-chip{border:1px solid var(--line);background:var(--card);color:#fff;border-radius:16px;padding:6px 10px;font-size:12.5px;cursor:pointer}' +
    '.gz .gz-chip.on{border-color:var(--blue);background:#173055}' +
    '.gz .gz-warn{background:rgba(255,204,0,.08);border:1px solid rgba(255,204,0,.5);color:#ffe27a;border-radius:12px;padding:9px 12px;font-size:13px;margin:8px 0}' +
    '.gz .gz-empty{color:var(--muted);text-align:center;padding:18px 8px;font-size:14px;line-height:1.5}' +
    '.gz .gz-lic{color:var(--muted);font-size:11.5px;margin:16px 2px 4px;line-height:1.5}.gz .gz-lic a{color:var(--cyan)}' +
    '@media (prefers-reduced-motion:reduce){.gz .gz-dep{transition:none}.gz .gz-dep.flash{animation:none}}';

  var LS = "gzmViewV1", FAV = "gzmFavLinesV1", DEST = "gzmDestV1";
  function normName(x) { return String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").trim(); }
  // TODO 171 (8.12): autobus zastępczy z rozkładu PLK (peron „BUS”)
  function platBus(p) { return window.GuardCore && GuardCore.isBus(p) ? "BUS" : ""; }
  function legBus(leg) { return leg && leg.bus && window.GuardCore ? GuardCore.busText(leg.bus, window.I18n && I18n.getLang ? I18n.getLang() : "pl") : ""; }
  function T(k, p, fb) { if (window.I18n) { var v = I18n.t(k, p); if (v !== k) return v; } return fb != null ? fb.replace(/\{(\w+)\}/g, function (_, n) { return p && p[n] != null ? p[n] : ""; }) : k; }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  // /api/planner z ponowieniem: pierwsze zapytanie na „zimnym” serwerze potrafi przekroczyć limit procesora Cloudflare
  // (błąd 1102 → HTTP 503, odpowiedź nie-JSON). Bez ponowienia trasa przepadała po cichu (TODO 64: „cofanie się”).
  // TODO 183 (9.12, profil autora): wykluczeni przewoźnicy w „Pociąg + miasto” — osobno od zakładki „Pociąg”
  var NC_LS = "gzmNoCarriersV1", ncList = null;
  function noCarr() { var l = mldOn() ? load(NC_LS, []) : []; return Array.isArray(l) ? l : []; }
  function ncHtml() {
    if (!mldOn()) return "";
    var l = noCarr();
    return '<div class="gz-nc" style="margin-top:8px;width:100%"><span class="gz-modes-l">' + esc(T("planer.carriers", null, "Wyklucz przewoźników")) + "</span> " + (ncList ? ncList.map(function (c) {
      return '<label class="gz-mode"><input type="checkbox" data-nocarr="' + esc(c.code) + '"' + (l.indexOf(c.code) >= 0 ? " checked" : "") + "> " + esc(c.name.replace(/(^| )(sp[.] z o[.]o[.]|S[.]A[.]|Spółka Akcyjna)/g, "").replace(/[„”"]/g, "").trim()) + "</label>";
    }).join("") : '<span class="gz-sub">' + esc(T("planer.carriersLoading", null, "Ładowanie listy przewoźników...")) + "</span>") + "</div>";
  }
  function ncLoad(done) {
    if (ncList || !mldOn()) return;
    fetch("/api/carriers").then(function (r) { return r.json(); }).then(function (j) { if (j && j.ok && Array.isArray(j.carriers)) { ncList = j.carriers; done(); } }).catch(function () {});
  }
  var plFailAt = 0;   // ostatnia nieudana odpowiedź wyszukiwarki: pusty wynik mówi wtedy „nie udało się pobrać danych”, a nie „brak podróży”
  function plannerFetch(q, n) {
    n = n || 0;
    var lite = Date.now() >= Date.parse("2026-12-07T17:00:00+01:00"); try { lite = lite || localStorage.getItem("showVersionBadge") === "1"; } catch (e) {}
    var ps = window.PlanerSet ? window.PlanerSet() : null, nc = noCarr().concat((ps && ps.exclude) || []).filter(function (c, i, a) { return a.indexOf(c) === i; }); return fetch("/api/planner?" + q + (nc.length ? "&excludeCarriers=" + encodeURIComponent(nc.join(",")) : "") + (lite ? "&live=0" : ""), { headers: { Accept: "application/json" } }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if ((!r.ok || !j) && !(j && j.error) && n < 2) return new Promise(function (ok) { setTimeout(ok, n ? 3000 : 1200); }).then(function () { return plannerFetch(q, n + 1); });
        if (!r.ok || !j) plFailAt = Date.now();
        if (!j) throw new Error("planner " + r.status);
        return j;
      });
    }, function (e) { plFailAt = Date.now(); throw e; });
  }
  function noTripTxt() { return Date.now() - plFailAt < 60000 ? "⚠️ " + T("index.fetchFailedSimple", null, "Nie udało się pobrać danych. Spróbuj ponownie.") : T("gzm.cNone", null, "Nie udało się ułożyć podróży w ciągu 2 godzin od wyjścia."); }
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function warsawNow() {
    var p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date());
    var g = function (t) { return (p.find(function (x) { return x.type === t; }) || {}).value; };
    return { date: g("year") + "-" + g("month") + "-" + g("day"), min: (+g("hour") % 24) * 60 + +g("minute") + (+g("second")) / 60 };
  }
  // TODO 161 (dla wszystkich od 5.12.2026, v8.59): prognoza startu kursu, gdy autobus tej brygady jeszcze kończy poprzedni kurs (/api/gzm-rt?fc=1).
  // Prognoza trafia do rt.trips jako [null, opóźnienie s, null, null, null, "fc", kurs, którym autobus jedzie teraz, ile kursów wstecz]
  // — liczy się w czasach jak dane na żywo, ale bez pozycji pojazdu i z podpisem „prognoza”.
  function fc161On() { return true; }
  function fcMerge(j) {
    if (j && j.fc && j.trips) Object.keys(j.fc).forEach(function (k) { if (!j.trips[k]) { var x = j.fc[k]; j.trips[k] = [null, x[0], null, null, null, "fc", x[1], x[2]]; } });
    return j;
  }
  function isFc(t) { return !!(t && t[5] === "fc"); }
  function isSt(t) { return !!(t && t[5] === "st"); }   // 22.12: stoi na pierwszym przystanku po planowej godzinie (/api/gzm-rt)
  function stTxt(n) { return T0("linie.rtStand", { n: n }, "jeszcze nie odjechał z pierwszego przystanku, +{n} min").replace("{n}", n); }
  function nowOn(date) { var n = warsawNow(); var dd = Math.round((Date.parse(n.date) - Date.parse(date)) / 86400000); return n.min + dd * 1440; }
  var TYPE_ICON = { bus: "🚌", tram: "🚋", trolley: "🚎" };

  // TODO 56 (7.12, profil autora): druga komunikacja miejska w tej samej zakładce — Kraków (dane krk/ w tym samym układzie plików co GZM).
  // Na żywo z /api/krk-rt (format jak gzm-rt). Kursy Krakowa poznajemy po numerze „krkA:…”. Teksty krakowskie: i18n gzm.krk.* i gzm.mix.*.
  var T0 = T, KRK_T = {
    "gzm.license": "Źródło danych rozkładowych: ZTP w Krakowie – www.ztp.krakow.pl (CC BY 4.0)",
    "gzm.uNoAddr": "Nie znalazłem adresu „{a}” (szukam w Krakowie i okolicy). Dopisz miasto, np. „Długa 5, Kraków”.",
    "gzm.mmNote": "Jedno wyszukiwanie: pociągi z planera PLK i dalsza podróż autobusem lub tramwajem w Krakowie (do 1 przesiadki). „Pilnuj” — strażnik pilnuje też autobusów i tramwajów.",
    "gzm.walkNote": "Czas dojścia z peronu liczony po drogach z mapy OpenStreetMap (© OpenStreetMap contributors); na Krakowie Głównym z 2-minutowym zapasem.",
    "gzm.aliasStop": "„{a}” to w rozkładzie ZTP przystanek „{b}”."
  };
  function krkT(k, p, fb) {
    if (KRK_T[k]) return T0(k.replace("gzm.", "gzm.krk."), p, KRK_T[k]);
    return String(T0(k, p, fb)).replace(/ZTM GZM|ZTM/g, "ZTP").replace(/przystank(i|ów|u) GZM/g, "przystank$1 w Krakowie").replace(/GZM/g, "Kraków");
  }
  // Etap 3: „GZM + Kraków” (city „mix”) — obie sieci złożone w jedną w przeglądarce, łączy je pociąg. Kody słupków, stacje i numery
  // kursów się nie powtarzają; GZM kończy się przed 19,5° E, a Kraków zaczyna za nim.
  var MIX_LON = 19.5, MIX_T = {
    "gzm.license": "Źródło danych rozkładowych: ZTM GZM (CC BY 4.0) i ZTP w Krakowie – www.ztp.krakow.pl (CC BY 4.0)",
    "gzm.uNoAddr": "Nie znalazłem adresu „{a}” (szukam na Śląsku i w okolicy Krakowa). Dopisz miasto, np. „Długa 5, Kraków”.",
    "gzm.mmNote": "Jedno wyszukiwanie: autobus lub tramwaj w GZM, pociąg z planera PLK i autobus lub tramwaj w Krakowie (w każdym mieście do 1 przesiadki).",
    "gzm.walkNote": "Czas dojścia z peronu liczony po drogach z mapy OpenStreetMap (© OpenStreetMap contributors).",
    "gzm.uDateRange": "Rozkłady GZM i Krakowa mam na dni {a} – {b}.",
    "gzm.aliasStop": "„{a}” to w rozkładzie przystanek „{b}”."
  };
  function mixT(k, p, fb) { return MIX_T[k] ? T0(k.replace("gzm.", "gzm.mix."), p, MIX_T[k]) : T0(k, p, fb); }
  // TODO 267: „GZM + <miasto>” — to samo co „GZM + Kraków”, tylko drugą siecią jest miasto z miasta.js (kod = city)
  function miasto(c) { return window.Miasta ? Miasta.get(c) : null; }
  function cxT(m) { return function (k, p, fb) {
    if (k === "gzm.license") return "Źródło danych rozkładowych: ZTM GZM (CC BY 4.0) i " + m.lic;
    return String(mixT(k, p, fb)).replace(/w okolicy Krakowa/g, "w okolicy " + m.g).replace(/w Krakowie/g, m.w).replace(/Krakowa/g, m.g).replace(/Kraków|Krakov[aě]|Cracovia|Краков[аі]|Краків|Кракові/g, m.n);
  }; }
  function mixNet(a, b, name) {   // sieć Krakowa dopisana za siecią GZM; powtórzona nazwa przystanku dostaje dopisek „(Kraków)”
    var has = {}, N = a.names.length, S = a.stops.length, L = a.lines.length, P = a.pats.length; a.names.forEach(function (n) { has[n] = 1; });
    var sh = function (x) { return x + S; }, mld = {}; b.stops.forEach(function (s) { if (/^L[0-9]/.test(s[3] || "")) mld[s[0]] = 1; });
    return Object.assign({}, a, {
      kS: S,   // od tego numeru przystanki Krakowa i MLD
      fw: (a.fw || []).concat((b.fw || []).map(function (x, i) { return i % 3 < 2 ? x + S : x; })), fwr: (a.fwr || []).concat((b.fwr || []).map(sh)),   // czasy przejść między przystankami
      names: a.names.concat(b.names.map(function (n, i) { return has[n] ? n + (mld[i] ? " (MLD)" : " (" + (name || "Kraków") + ")") : n; })),
      stops: a.stops.concat(b.stops.map(function (s) { return [s[0] + N].concat(s.slice(1)); })),
      lines: a.lines.concat(b.lines.map(function (l) { return [l[0], l[1], l[2], 1]; })),   // 1 = Kraków: ukryte linie GZM jej nie dotyczą
      pats: a.pats.concat(b.pats.map(function (p) { return [p[0] + L, p[1].map(function (s) { return s + S; }), p[2], p[3]]; })),
      trips: a.trips.concat(b.trips.map(function (t) { return [t[0] + P].concat(t.slice(1)); }))
    });
  }
  // TODO 178 (8.12, profil autora): widok „Kraków” razem z autobusami MLD — zestaw mlp/ zamiast krk/ (kursy „krkL:…”, słupki „L…”, sam rozkład)
  function authorFlag() { return true; }   // 15.12: dla wszystkich (TODO 238)   // TODO 199: najpierw profil autora
  function mldOn() { /* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ return true; }
  function mount(root, opts) {
    opts = opts || {};
    var CX = miasto(opts.city), krk = opts.city === "krk", mix = opts.city === "mix" || !!CX, gzm = !krk && !mix, sfx = krk ? "_krk" : CX ? "_" + opts.city : mix ? "_mix" : "", HUB = CX ? CX.hub : "Kraków Główny";
    var farK = function (p) { if (!CX) return p.lon >= MIX_LON; var dx = (p.lon - CX.c[1]) * 70, dy = (p.lat - CX.c[0]) * 111; return dx * dx + dy * dy < 900; };   // punkt po stronie drugiego miasta (do 30 km od centrum)
    var LS = "gzmViewV1" + sfx, FAV = "gzmFavLinesV1" + sfx, DEST = "gzmDestV1" + sfx;
    var T = function (k, p, fb) { return opts.multi && k === "gzm.uTitle" ? "🚆🚌 " + (mldOn() ? T0("planer.pv2.tabTrainCity", null, "Pociąg + komunikacja miejska") : T0("planer.tabTrainCity", null, "Pociąg + miasto")) : (krk ? krkT : CX ? cxT(CX) : mix ? mixT : T0)(k, p, fb); };
    if (!document.getElementById("gzm-view-css")) { var s = document.createElement("style"); s.id = "gzm-view-css"; s.textContent = CSS; document.head.appendChild(s); }
    root.classList.add("gz");
    var st = load(LS, { windowMin: 60, mode: "line", types: [], onlyFavs: true });
    var favs = load(FAV, {});
    var dests = load(DEST, {});   // stacja → wpisany cel (nazwa albo fragment, np. „AWF”)
    var index = null, file = null, rt = null, rtAt = 0, rtOk = false, train = null, trainInfo = null;
    var cfg = { stationId: opts.stationId || st.stationId || null, arr: opts.arr || null, date: opts.date || null, train: opts.train || null, alighted: false };
    var shown = false, tRt = null, tTick = null, tTrain = null, showMore = 0, lastOrder = "";

    var krkIds = {};   // „GZM + Kraków”: numery stacji krakowskich
    var KD = CX ? opts.city + "/" : !gzm && mldOn() ? "mlp/" : "krk/";   // TODO 182: „GZM + Kraków” na profilu autora też z MLD
    function dataUrl(p) { var m = mix && /^stations[/](\d+)/.exec(p); return "/api/gzm-data/" + (krk || (m && krkIds[m[1]]) || p === "stopwalk/krk.json" || (CX && p === "stopwalk/" + opts.city + ".json") ? KD : "") + p; }
    function swGroup(key) { return window.Miasta && Miasta.ofPole(key) || /^([0-9]{1,4}-|L[0-9])/.test(key) ? "krk" : key.slice(0, 7); }   // plik przebiegów przejść: Kraków — jeden, GZM — wg gminy
    var memAt = "";
    function dfetch(u) { return fetch(u, keepData() ? { headers: { "X-Cz-Keep": "1" } } : undefined); }
    function keepData() { return true; }   // TODO 200 etap 2: 11.12 (v10.15) dla wszystkich
    function memNote() {
      // bez sieci, a rozkład był już wczytany w tej karcie (bez nowego pobrania) — też mówimy, skąd wyniki
      if (!memAt && keepData() && navigator.onLine === false) return '<div class="gz-warn" style="margin:4px 2px">📵 ' + esc("Brak internetu — rozkład wczytany wcześniej, bez opóźnień na żywo.") + "</div>";
      if (!memAt) return ""; var d = ""; try { d = new Date(memAt).toLocaleString("pl-PL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }); } catch (e) {}
      return '<div class="gz-warn" style="margin:4px 2px">📵 ' + esc("Rozkład z pamięci telefonu" + (d ? " (zapisany " + d + ")" : "") + " — bez opóźnień na żywo.") + "</div>"; }
    function getJson(p, err, join) {
      // TODO 200 etap 2 (11.12, najpierw profil autora): rozkład do pamięci telefonu — nagłówek prosi Service Worker o zapis (dziś/jutro, max 10 MB),
      // a bez sieci SW oddaje kopię z nagłówkiem X-Cz-From-Cache (data zapisu) → pod wynikami dopisek „rozkład z pamięci telefonu”.
      var one = function (u) { return fetch(u, keepData() ? { headers: { "X-Cz-Keep": "1" } } : undefined).then(function (r) { if (!r.ok) throw new Error(err + " " + r.status);
        var fc = r.headers.get("X-Cz-From-Cache"); if (fc) memAt = fc; else if (/network[/]/.test(u)) memAt = ""; return r.json(); }); };
      return mix ? Promise.all([one("/api/gzm-data/" + p), one("/api/gzm-data/" + KD + p)]).then(function (r) { return join(r[0], r[1]); }) : one(dataUrl(p));
    }
    function joinStops(a, b) { return { stops: Object.assign({}, b.stops, a.stops) }; }
    function getIndex() {
      if (index) return Promise.resolve(index);
      return getJson("index.json", "index", function (a, b) {
        // ta sama stacja w obu zestawach (Oświęcim, Chrzanów Śródmieście, Zator) — jedna pozycja z przystankami z obu
        var A = {}, add = {}; a.stations.forEach(function (x) { A[x.id] = x; });
        b.stations.forEach(function (x) { var g = A[x.id]; if (g) add[x.id] = (g.s || []).concat(x.s || []); if (!g || !(g.s || []).length) krkIds[x.id] = 1; });
        return Object.assign({}, a, { mld: b.mld, mia: b.city && miasto(b.city) ? { k: b.city, made: b.made, generated: b.generated } : null, stations: a.stations.map(function (x) { return add[x.id] ? Object.assign({}, x, { s: add[x.id] }) : x; }).concat(b.stations.filter(function (x) { return !A[x.id]; })), range: [a.range[0] > b.range[0] ? a.range[0] : b.range[0], a.range[1] < b.range[1] ? a.range[1] : b.range[1]] });
      }).then(function (j) { index = j; return j; }, function (e) { if (KD !== "mlp/" || e instanceof TypeError) throw e; KD = "krk/"; return getIndex(); });   // brak zestawu z MLD → sam Kraków (11.12: brak internetu to nie brak zestawu — MLD zostaje)
    }
    function getStation(id) {
      if (file && file.id === +id) return Promise.resolve(file);
      return dfetch(dataUrl("stations/" + id + ".json")).then(function (r) { if (!r.ok) throw new Error("brak danych stacji"); return r.json(); }).then(function (j) { file = j; return j; });
    }
    var krkLast = {};
    function rtKrk() {
      return Promise.all(["A", "M", "T", "L"].map(function (f) { return fetch("/api/krk-rt?f=" + f).then(function (r) { return r.json(); }).catch(function () { return null; }).then(function (j) {
        if (j && j.ok && j.age != null && j.age < 180) { krkLast[f] = { at: Date.now(), j: j }; return j; }
        return krkLast[f] && Date.now() - krkLast[f].at < 120000 ? krkLast[f].j : null;   // chwilowa przerwa — ostatnie dane, do 2 min
      }); })).then(function (l) { return l.filter(Boolean); });
    }
    // notatka 15.12 bxxv5j (632 bez danych na żywo przy pierwszym szukaniu): jedno ponowienie po 2 s, a przy chwilowej
    // przerwie ostatnie dobre dane GZM do 2 min (jak Kraków) — wcześniej nieudane pierwsze pobranie = rozkład aż do kolejnej próby po 25 s
    var gzLast = null;
    function gzRtOnce(q) { return fetch("/api/gzm-rt" + q, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { return j && j.ok && j.age != null && j.age < 120 ? j : null; }).catch(function () { return null; }); }
    function gzRt(q) {
      return gzRtOnce(q).then(function (j) { return j || new Promise(function (res) { setTimeout(res, 2000); }).then(function () { return gzRtOnce(q); }); }).then(function (j) {
        if (j) { gzLast = { at: Date.now(), j: j }; return j; }
        return gzLast && Date.now() - gzLast.at < 120000 ? gzLast.j : null;
      });
    }
    // TODO 302 / 362: Bielsko-Biała (/api/bb-rt) i Olkusz (/api/olk-rt) mają dane na żywo; pozostałe nowe miasta — sam rozkład
    function cxRt() { var u = { bie: "/api/bb-rt", olk: "/api/olk-rt" }[opts.city]; return !u ? [] : fetch(u).then(function (r) { return r.json(); }).then(function (j) { return j && j.ok && j.age != null && j.age < 180 ? [j] : []; }).catch(function () { return []; }); }
    function getRt() {
      if (!gzm) return Promise.all([CX ? cxRt() : rtKrk(), mix ? gzRt("?fc=1").then(function (j) { return j ? fcMerge(j) : null; }) : null]).then(function (r) {
        var l = r[0].concat(r[1] || []);
        rtOk = l.length > 0; rt = rtOk ? { ok: true, trips: Object.assign.apply(null, [{}].concat(l.map(function (j) { return j.trips; }))) } : null; rtAt = Date.now();
      });
      return gzRt(fc161On() ? "?fc=1" : "").then(function (j) {
        rtOk = !!j; rt = rtOk ? fcMerge(j) : null; rtAt = Date.now();
      });
    }
    // Pociąg: planowy przyjazd + opóźnienie na stacji wysiadki, peron.
    function getTrain() {
      var t = cfg.train; if (!t || !t.orderId) return Promise.resolve();
      var q = new URLSearchParams({ scheduleId: t.scheduleId || "", orderId: t.orderId, operatingDate: cfg.date || warsawNow().date, train: t.number || "" });
      return fetch("/api/train-details?" + q, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (!d || !file || !window.GuardCore) return;
        // ta sama logika co strażnik przesiadek: potwierdzone → prognoza PLK → bieżące opóźnienie
        var r = GuardCore.readLeg({ board: { stationName: t.from || file.name, time: "" }, alight: { stationName: file.name, time: cfg.arr || "" } }, d);
        if (r.noData) return;
        trainInfo = { plan: C.hm(r.plannedArr), delay: Number(r.delayArr) || 0, platform: r.platformArr && !GuardCore.isBus(r.platformArr) ? r.platformArr : null, arrived: r.arrived, source: r.arrSource };
      }).catch(function () {});
    }

    function arrMin() {
      if (trainInfo && trainInfo.plan != null) return trainInfo.plan + trainInfo.delay;
      return cfg.arr ? C.hm(cfg.arr) : nowOn(cfg.date || warsawNow().date);
    }

    function stationOptions() {
      var list = (index.stations || []).filter(function (s) { return s.s && s.s.length; }).sort(function (a, b) { return a.n.localeCompare(b.n, "pl"); });
      return '<option value="">' + esc(T("gzm.pickStation", null, "Wybierz stację…")) + "</option>" + list.map(function (s) { return '<option value="' + s.id + '"' + (+cfg.stationId === s.id ? " selected" : "") + ">" + esc(s.n) + "</option>"; }).join("");
    }

    function shell() {
      var n = warsawNow();
      root.innerHTML =
        '<div class="gz-bar">' +
        '<div class="gz-st"><label for="gzSt">' + esc(T("gzm.station", null, "Stacja wysiadki")) + '</label><select id="gzSt">' + stationOptions() + "</select></div>" +
        '<div><label for="gzArr">' + esc(T("gzm.arrival", null, "Przyjazd")) + '</label><input id="gzArr" type="time" value="' + esc(cfg.arr || C.fmt(n.min)) + '"></div>' +
        '<div class="gz-st"><label for="gzDest">' + esc(T("gzm.dest", null, "Dokąd (przystanek GZM, opcjonalnie)")) + '</label><input id="gzDest" list="gzDestList" autocomplete="off" placeholder="' + esc(T("gzm.destPh", null, "np. AWF")) + '" style="width:100%"><datalist id="gzDestList"></datalist></div>' +
        '<div><label for="gzWin">' + esc(T("gzm.window", null, "Pokaż")) + '</label><select id="gzWin"><option value="30">30 min</option><option value="60">60 min</option><option value="120">120 min</option></select></div>' +
        "</div>" +
        '<div id="gzBody"></div>' +
        '<div class="gz-lic">' + esc(T("gzm.license", null, "Źródło danych rozkładowych: ZTM GZM (CC BY 4.0)") + (index.mld ? " · MLD: Koleje Małopolskie / Województwo Małopolskie (CC BY 4.0), " + index.mld.slice(0, 10) : "")) + (index.mia && index.mia.made ? esc(" — " + Miasta.src(index.mia.k, index.mia)) : "") + ' — <a href="' + esc(index.dataset || "#") + '" target="_blank" rel="noopener">' + esc(T("gzm.dataset", null, "zbiór danych")) + "</a>. " + esc(T("gzm.walkNote", null, "Czas dojścia z peronu wg mapy OpenStreetMap (© OpenStreetMap contributors).")) + "</div>";
      root.querySelector("#gzWin").value = String(st.windowMin);
      root.querySelector("#gzSt").addEventListener("change", function () { cfg.stationId = this.value; cfg.train = null; trainInfo = null; st.stationId = this.value; save(LS, st); showMore = 0; load1(); });
      root.querySelector("#gzArr").addEventListener("change", function () { cfg.arr = this.value; cfg.train = null; trainInfo = null; cfg.alighted = false; render(); });
      root.querySelector("#gzWin").addEventListener("change", function () { st.windowMin = +this.value; save(LS, st); render(); });
      root.querySelector("#gzDest").addEventListener("change", function () { dests[cfg.stationId] = this.value.trim(); save(DEST, dests); showMore = 0; render(); });
      root.addEventListener("click", onClick);
      root.addEventListener("input", function (e) { if (e.target.id === "gzQ") { st.q = e.target.value; render(true); } });
    }

    function load1() {
      var body = root.querySelector("#gzBody");
      if (!cfg.stationId) { body.innerHTML = '<div class="gz-empty">' + esc(T("gzm.intro", null, "Wybierz stację, na której wysiadasz, i godzinę przyjazdu — pokażę autobusy i tramwaje GZM, na które zdążysz dojść z peronu.")) + "</div>"; return; }
      var meta = (index.stations || []).find(function (s) { return s.id === +cfg.stationId; });
      if (meta && !meta.s.length) {
        if (!uniOn()) { body.innerHTML = '<div class="gz-empty">' + esc(T("gzm.noStops", null, "Brak przystanków GZM w pobliżu tej stacji.")) + "</div>"; return; }
        body.innerHTML = '<div class="gz-empty">' + esc(T("gzm.loading", null, "Wczytuję rozkład…")) + "</div>";
        getNet(cfg.date || warsawNow().date).then(function (net) {
          if (netP[cfg.date || warsawNow().date]) netP[cfg.date || warsawNow().date]._net = net;   // dla rozwijanych kursów (tripHtml)
          var r = farStops(net, meta), h = '<div class="gz-farbox"><b>' + esc(T("gzm.farHead", { st: meta.n, n: index.maxWalkMin || 8 }, "Przy stacji {st} nie ma przystanku ZTM w zwykłym zasięgu pieszym (do {n} min).")) + "</b>";
          if (r.list.length) {
            h += "<div>" + esc(T("gzm.farNear", null, "Najbliższe przystanki — dalej niż zwykle:")) + "</div>" + r.list.map(function (o) {
              return '<div class="gz-farrow">' + farBadge() + "<b>" + esc(o.name) + "</b> · " + esc(T("gzm.farRow", { d: kmTxt(o.d), n: o.walk }, "{d}, ok. {n} min pieszo")) +
                ' <button type="button" class="gz-chip" data-fardeps="' + esc(o.name) + '">🕒 ' + esc(T("gzm.farDeps", null, "Odjazdy")) + "</button>" +
                ' <button type="button" class="gz-chip" data-farfrom="' + esc(o.name) + '">' + esc(T("gzm.farUse", null, "Skąd: ten przystanek")) + '</button></div><div class="gz-fardeps" data-for="' + esc(o.name) + '" hidden></div>';
            }).join("") + '<div class="gz-sub" style="margin-top:8px">' + esc(T("gzm.farHint", null, "Wpisz też „Dokąd”, a ułożę podróż z dojściem do tego przystanku.")) + "</div>";
          } else if (r.nearest) {
            h += "<div>" + esc(T("gzm.farNone", { s: r.nearest.name, d: kmTxt(r.nearest.d) }, "ZTM tu nie dojeżdża — najbliższy przystanek: {s}, {d} od stacji.")) + "</div>";
          }
          body.innerHTML = h + "</div>";
          var depDate = cfg.date || warsawNow().date, depFrom = cfg.arr ? C.hm(cfg.arr) : nowOn(depDate);
          body.querySelectorAll("[data-fardeps]").forEach(function (b) {
            b.addEventListener("click", function () {
              var row = b.closest(".gz-farrow"), box = row && row.nextElementSibling; if (!box || !box.classList.contains("gz-fardeps")) return;   // (bez CSS.escape — w tym pliku „CSS” to zmienna ze stylami)
              if (!box.hidden) { box.hidden = true; return; }
              getRt().catch(function () {}).then(function () { box.innerHTML = stopDepsHtml(stopDeps(net, b.dataset.fardeps, depFrom, 8), depDate); box.hidden = false; });
            });
          });
          body.querySelectorAll("[data-farfrom]").forEach(function (b) { b.addEventListener("click", function () { var fi = root.querySelector("#gzCFrom"), ti = root.querySelector("#gzCTo"); if (fi) fi.value = b.dataset.farfrom; if (ti) { ti.focus(); ti.scrollIntoView({ block: "center" }); } }); });
        }).catch(function () { body.innerHTML = '<div class="gz-empty">' + esc(T("gzm.noStops", null, "Brak przystanków GZM w pobliżu tej stacji.")) + "</div>"; });
        return;
      }
      body.innerHTML = '<div class="gz-empty">' + esc(T("gzm.loading", null, "Wczytuję rozkład…")) + "</div>";
      getStation(cfg.stationId).then(function () {
        var dl = root.querySelector("#gzDestList"), di = root.querySelector("#gzDest");
        if (dl) dl.innerHTML = C.destinations(file).map(function (n) { return '<option value="' + esc(n) + '">'; }).join("");
        if (di) di.value = dests[cfg.stationId] || "";
        return Promise.all([getRt(), getTrain()]);
      }).then(function () { render(); }).catch(function (e) {
        body.innerHTML = '<div class="gz-empty">' + esc(T("gzm.noData", null, "Nie udało się wczytać rozkładu GZM dla tej stacji.")) + "</div>";
      });
    }

    // ===== Rozwinięcie odjazdu: cały bieg kursu i gdzie jest teraz pojazd (TEST — tylko profil autora) =====
    var tripOpen = {};
    function tripExpandOn() { return true; }   // dla wszystkich od v5.25
    function tripIndex(net, tid) {
      if (!net._tripIx) { net._tripIx = {}; net.j.trips.forEach(function (t, i) { net._tripIx[t[2]] = i; }); }
      var i = net._tripIx[tid]; return i == null ? -1 : i;
    }
    // TODO 318: rozwinięty odjazd z przystanku — ta sama oś co w planerze i Pilnowanych, do końca linii
    function tripHtml(tid, date, boardName, alightName, inner) {
      if (!inner && !alightName) { var v318 = v3RideBox(tid, date, boardName, null); if (v318 != null) return '<div class="gz">' + v318 + "</div>"; }
      var p = netP[date], net = null;
      if (!p) { getNet(date).then(function () { rerender(); }).catch(function () {}); return '<div class="gz-trip">' + esc(T("gzm.tLoading", null, "Wczytuję bieg kursu…")) + "</div>"; }
      p.then(function (n) { net = n; });
      if (!p._net) { p.then(function (n) { p._net = n; rerender(); }); return '<div class="gz-trip">' + esc(T("gzm.tLoading", null, "Wczytuję bieg kursu…")) + "</div>"; }
      net = p._net;
      var ti = tripIndex(net, tid);
      if (ti < 0) return '<div class="gz-trip">' + esc(T("gzm.tNone", null, "Brak danych o biegu tego kursu.")) + "</div>";
      var tr = net.j.trips[ti], pat = net.j.pats[tr[0]], seq = pat[1], off = pat[2];
      var rtT = rt && rt.trips && rt.trips[tid], dl = rtT && rtT[1] !== "X" ? Math.round((rtT[1] || 0) / 60) : 0, curSeq = rtT ? rtT[0] : null;
      var nearIdx = -1;
      if (rtT && rtT[2] != null) {
        var bd = 1e9; seq.forEach(function (sx, i) { var d2 = Math.pow(net.lat[sx] - rtT[2], 2) + Math.pow((net.lon[sx] - rtT[3]) * 0.64, 2); if (d2 < bd) { bd = d2; nearIdx = i; } });
      }
      var pos = "";
      if (isFc(rtT)) {
        pos = '<div class="gz-trip-pos" style="color:#ffd400">⏳ ' + esc(T("gzm.tFc", { n: dl, t: C.fmt(tr[1] + dl) }, "pojazd kończy poprzedni kurs — start ok. {t} (prognoza +{n} min)").replace("{n}", dl).replace("{t}", C.fmt(tr[1] + dl))) + "</div>";
      } else if (isSt(rtT)) {
        pos = '<div class="gz-trip-pos" style="color:#ffd400">⏳ ' + esc(stTxt(dl)) + "</div>";
      } else if (rtT && rtT[2] != null) {
        var ago = rtT[4] ? Math.max(0, Math.round((Date.now() / 1000 - rtT[4]) / 60)) : null;
        pos = '<div class="gz-trip-pos">📍 ' + esc(T("gzm.tPos", { s: net.name[seq[nearIdx]] }, "pojazd teraz w pobliżu: {s}")) + (ago != null ? " · " + esc(T("gzm.tAgo", { n: ago }, "{n} min temu")) : "") +
          ' · <a href="https://www.openstreetmap.org/?mlat=' + rtT[2] + "&mlon=" + rtT[3] + "#map=17/" + rtT[2] + "/" + rtT[3] + '" target="_blank" rel="noopener">' + esc(T("gzm.tMap", null, "mapa")) + "</a></div>";
      } else {
        // bez pozycji na żywo: gdzie POWINIEN być wg rozkładu (dziś, w trakcie kursu)
        var schedIdx = -1, nowT = nowOn(date);
        if (date === warsawNow().date) seq.forEach(function (sx, i) { if (tr[1] + off[2 * i + 1] <= nowT) schedIdx = i; });
        var inRun = schedIdx >= 0 && schedIdx < seq.length - 1 && tr[1] <= nowT;
        if (inRun) { curSeq = schedIdx + 1; nearIdx = -2; }
        pos = '<div class="gz-trip-pos nl312" style="color:var(--muted)">' + esc(T("gzm.tNoPos", null, "brak pozycji na żywo — nie wiadomo, czy jest opóźniony")) +
          (inRun ? '<br><span style="color:#ffd400">🕒 ' + esc(T("gzm.tSched", { a: net.name[seq[schedIdx]], b: net.name[seq[schedIdx + 1]] }, "wg rozkładu teraz między: {a} → {b}")) + "</span>" : "") + "</div>";
        var schedBetween = inRun ? schedIdx : -1;
      }
      if (rtT && !isFc(rtT)) curSeq = pastBound(curSeq, nearIdx, rtT[4]);
      var rows = seq.map(function (sx, i) {
        var plan = tr[1] + off[2 * i + 1], nm = net.name[sx];
        var cls = (curSeq != null && i < curSeq ? " past" : "") + (nm === boardName || (alightName && nm === alightName) ? " me" : "") + (i === nearIdx || (schedBetween != null && schedBetween >= 0 && i === schedBetween) ? " here" : "");
        var t = dl ? '<span class="plan-strike">' + C.fmt(plan) + "</span> " + C.fmt(plan + dl) : C.fmt(plan);
        return '<div class="gz-tr' + cls + '"><div>' + t + "</div><div>" + (i === nearIdx ? "📍 " : "") + esc(nm + stTag(net.j.stops[sx][3])) + "</div></div>";
      });
      // TODO 60 (dla wszystkich od v6.32): także kursy GZM — przystanki przed wsiadaniem i po wysiadce schowane
      var ib = -1, ia = -1;
      if (alightName) seq.forEach(function (sx, i) { var nm = net.name[sx]; if (ib < 0 && nm === boardName) ib = i; else if (ib >= 0 && ia < 0 && nm === alightName) ia = i; });
      rows = ib >= 0 && ia > ib ? foldRoute(rows, ib, ia, "g|" + tid, "stop") : rows.join("");
      rows += lineLink(net, pat, tr, date, boardName);
      return inner ? pos + rows : '<div class="gz-trip">' + pos + rows + "</div>";
    }
    // TODO 225 (profil autora): z biegu kursu do rozkładu całej linii (/linie/) — ten sam kierunek, kurs i przystanek
    function lineLink(net, pat, tr, date, boardName) {
      var ln = net.j.lines[pat[0]]; if (!ln) return "";
      var area = krk || ln[3] === 1 ? (CX ? opts.city : "krk") : "gzm", clean = function (s) { s = String(s || ""); return CX ? s.replace(" (" + CX.n + ")", "") : s.replace(/ \((Kraków|MLD)\)$/, ""); };
      var q = "?linia=" + encodeURIComponent(ln[0]) + "&obszar=" + area + "&kier=" + encodeURIComponent(ln[2]) + "&t=" + tr[1] + (boardName ? "&przyst=" + encodeURIComponent(clean(boardName)) : "") + (date !== warsawNow().date ? "&data=" + date : "");
      return '<div style="margin:8px 0 2px"><a href="/rozklady/' + q + '" style="font-weight:700">🚋 ' + esc(T("gzm.lineAll", { l: ln[0] }, "Rozkład linii {l}").replace("{l}", ln[0])) + " →</a></div>";
    }
    // TODO 60: odcinek od wsiadania do wysiadki widoczny, reszta trasy pod „▸ …” (stan rozwinięcia przeżywa odświeżanie)
    function foldRoute(rows, ib, ia, key, kind) {
      if (ib <= 0 && ia >= rows.length - 1) return rows.join("");
      var fold = function (part, side, n) {
        if (!part.length) return "";
        var mk = "rt|" + side + "|" + key, txt = kind === "stop" ?
          (side === "b" ? T("gzm.tBeforeStop", { n: n }, "▸ wcześniejsze przystanki ({n})") : T("gzm.tAfterStop", { n: n }, "▸ dalsze przystanki ({n})")) :
          (side === "b" ? T("gzm.tBefore", { n: n }, "▸ wcześniejsze stacje pociągu ({n})") : T("gzm.tAfter", { n: n }, "▸ dalsze stacje pociągu ({n})"));
        return '<details class="gz-rt-more" data-mk="' + esc(mk) + '"' + (moreOpen[mk] ? " open" : "") + "><summary>" + esc(txt) + "</summary>" + part.join("") + "</details>";
      };
      return fold(rows.slice(0, ib), "b", ib) + rows.slice(ib, ia + 1).join("") + fold(rows.slice(ia + 1), "a", rows.length - 1 - ia);
    }
    // bieg wszystkich kursów podróży (po kolei), pod kartą
    function tripsOfJourney(jn) {
      var rides = jn.legs.filter(function (l) { return l.type === "ride" && l.trip; });
      var date = (cState && cState.date) || warsawNow().date;
      if (!netP[date] || !netP[date]._net) return tripHtml(rides[0].trip, date, rides[0].fromName, rides[0].toName);
      return '<div class="gz-trip">' + rides.map(function (l) {
        return "<h5>" + esc(l.line) + " → " + esc(l.head || l.toName) + "</h5>" + tripHtml(l.trip, date, l.fromName, l.toName, true);
      }).join("") + "</div>";
    }
    function jKey(jn) { return "j|" + jn.legs.map(function (l) { return l.trip || ("w" + l.min); }).join(">"); }
    // odcinki podróży: każdy kurs w osobnym wierszu, przejście słowami
    function legsHtml(jn) {
      return '<div class="gz-legs">' + jn.legs.map(function (l) {
        if (l.type === "walk") return '<div class="gz-walk">' + (l.far ? farBadge() : "") + esc(T("gzm.jWalk", { n: l.min }, "przejście pieszo {n} min")) + (l.far ? " · " + esc(T("gzm.farDist", { d: kmTxt(l.dist || 0) }, "{d} — dalej niż zwykle")) : "") + (l.fixed ? " · " + esc(T("gzm.jFixed", null, "Twój czas")) : l.measured ? " · " + esc(T("gzm.jMeasured", null, "zmierzone")) : "") + (l.toName && l.fromName && l.fromName.charAt(0) > "~" ? " · " + esc(l.fromName) + " → " + esc(l.toName) : "") + "</div>";
        var dep = (l.live && l.delay ? '<span class="plan-strike">' + C.fmt(l.depPlan) + "</span> " : "") + C.fmt(l.dep);
        return '<div class="gz-leg"><span class="ln">' + esc(l.line) + '</span><span><span class="tm">' + dep + "</span> " + esc(l.fromName + stTag(l.fromCode)) + "</span>" +
          '<span class="to">→ <b>' + C.fmt(l.arr) + "</b> " + esc(l.toName + stTag(l.toCode)) + (l.live && l.delay ? " (+" + l.delay + " min)" : "") + "</span></div>";
      }).join("") + "</div>";
    }
    function rerender() { if (st.dir === "C" && cState) renderC(); else render(); }
    root.addEventListener("click", function (e) { var wm = e.target.closest("[data-wmap]"); if (wm) { e.stopPropagation(); openWalkMap(wm.getAttribute("data-wmap")); } });   // 🗺️ TODO 20
    root.addEventListener("click", function (e) {
      if (!tripExpandOn()) return;
      // karta podróży (v2): stuknięcie w kartę — poza przyciskami, sekcjami „Inne…” i rozwiniętą trasą — jak „▼ Trasa”
      var cxe = e.target.closest("[data-cx]");
      if (cxe && !e.target.closest("button,a,summary,details,.gz-trip,input")) { var ck = cxe.getAttribute("data-cx"); if (tripOpen[ck]) delete tripOpen[ck]; else tripOpen[ck] = true; rerender(); return; }
      var tx = e.target.closest("[data-tx]");
      if (tx) { var kk = tx.getAttribute("data-tx"); if (tripOpen[kk]) delete tripOpen[kk]; else tripOpen[kk] = true; rerender(); return; }
      var card = e.target.closest(".gz-dep[data-tripx], .v2-dep[data-tripx]");
      if (!card || e.target.closest("button,a")) return;
      var k = card.getAttribute("data-tripx");
      if (tripOpen[k]) delete tripOpen[k]; else tripOpen[k] = true;
      rerender();
    });

    function depHtml(x, cls, noFav) {
      return depHtmlV2(x, cls, noFav);
    }

    // 🗺️ Droga peron → przystanek na mapce (TODO 20) — na razie profil autora; dane: stations/<id>-walk.json
    var walkFiles = {};
    function walkMapBtn(stop) {
      if (!rel27() || !stop || !stop.c) return "";   // mapki: dla wszystkich od 27.11 16:00
      return ' <button type="button" class="gz-wmap" data-wmap="' + esc(stop.c) + '" title="' + esc(T("gzm.wmapTitle", null, "Droga z peronu na mapie")) + '" style="border:0;background:none;cursor:pointer;font-size:1em;padding:0 2px">🗺️</button>';
    }
    function openWalkMap(code) {
      var sid = cfg.stationId, f0 = file, stop = f0 && (f0.stops || []).find(function (s) { return s.c === code; });
      if (!stop) return;
      var get = walkFiles[sid] || (walkFiles[sid] = dfetch(dataUrl("stations/" + sid + "-walk.json")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
      get.then(function (wj) {
        var pts = wj && wj.stops && wj.stops[code];
        drawWalkMap((f0.name || "") + " → " + stop.n + stTag(stop.c), pts, { lat: stop.lat, lon: stop.lon }, "🚆", "🚏",
          pts ? T("gzm.wmapNote", null, "Droga policzona z mapy OpenStreetMap z najbliższego peronu — w terenie może się różnić.") : T("gzm.wmapNone", null, "Dla tego przystanku nie mam przebiegu drogi — pokazuję tylko przystanek."));
      });
    }
    // TODO 20: mapka przejścia — przebieg z mapy OSM (pts od startu do celu), koniec = przystanek docelowy
    function drawWalkMap(title, pts, stop, iconA, iconB, note) {
      {
        var ov = document.createElement("div"); ov.className = "gzmap-ov";
        ov.innerHTML = '<div class="gzmap-box"><div class="gzmap-top" style="justify-content:space-between"><b style="padding:6px">🚶 ' + esc(title) + '</b><button type="button" class="gzmap-btn" data-x="1">✕</button></div>' +
          '<div class="gzmap" style="cursor:default"><div class="gzmap-tiles"></div><svg class="gzw-svg" style="position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none"></svg></div>' +
          '<div class="gzmap-bot"><small>' + esc(note) +
          ' · <a href="https://www.openstreetmap.org/?mlat=' + stop.lat + "&mlon=" + stop.lon + "#map=18/" + stop.lat + "/" + stop.lon + '" target="_blank" rel="noopener">OpenStreetMap ↗</a> · © OpenStreetMap contributors</small></div></div>';
        document.body.appendChild(ov);
        ov.addEventListener("click", function (e) { if (e.target === ov || e.target.closest("[data-x]")) ov.remove(); });
        var mapEl = ov.querySelector(".gzmap"), tiles = ov.querySelector(".gzmap-tiles"), svg = ov.querySelector(".gzw-svg"), T2 = 256;
        var lx = function (lon, z) { return (lon + 180) / 360 * T2 * Math.pow(2, z); };
        var ly = function (lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * T2 * Math.pow(2, z); };
        var all = (pts || []).concat([[stop.lat, stop.lon]]);
        var w = mapEl.clientWidth || 320, h = mapEl.clientHeight || 320, z = 19;
        for (; z > 13; z--) { var xs = all.map(function (p) { return lx(p[1], z); }), ys = all.map(function (p) { return ly(p[0], z); }); if (Math.max.apply(null, xs) - Math.min.apply(null, xs) < w - 60 && Math.max.apply(null, ys) - Math.min.apply(null, ys) < h - 60) break; }
        var xs2 = all.map(function (p) { return lx(p[1], z); }), ys2 = all.map(function (p) { return ly(p[0], z); });
        var cx = (Math.max.apply(null, xs2) + Math.min.apply(null, xs2)) / 2, cy = (Math.max.apply(null, ys2) + Math.min.apply(null, ys2)) / 2, x0 = cx - w / 2, y0 = cy - h / 2, n = Math.pow(2, z), html = "";
        for (var tx = Math.floor(x0 / T2); tx <= Math.floor((x0 + w) / T2); tx++) for (var ty = Math.floor(y0 / T2); ty <= Math.floor((y0 + h) / T2); ty++) {
          if (ty < 0 || ty >= n) continue;
          html += '<img alt="" src="https://tile.openstreetmap.org/' + z + "/" + (((tx % n) + n) % n) + "/" + ty + '.png" style="left:' + Math.round(tx * T2 - x0) + "px;top:" + Math.round(ty * T2 - y0) + 'px">';
        }
        tiles.innerHTML = html;
        var P = function (p) { return Math.round(lx(p[1], z) - x0) + "," + Math.round(ly(p[0], z) - y0); };
        var s = "";
        if (pts) {
          s += '<polyline points="' + pts.map(P).join(" ") + '" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>';
          s += '<polyline points="' + pts.map(P).join(" ") + '" fill="none" stroke="#0b57d0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
          var a = P(pts[0]).split(","); s += '<circle cx="' + a[0] + '" cy="' + a[1] + '" r="8" fill="#f59e0b" stroke="#fff" stroke-width="3"/><text x="' + (+a[0] + 11) + '" y="' + (+a[1] + 5) + '" font-size="14" font-weight="700" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">' + iconA + '</text>';
        }
        var b = P([stop.lat, stop.lon]).split(","); s += '<circle cx="' + b[0] + '" cy="' + b[1] + '" r="8" fill="#16a34a" stroke="#fff" stroke-width="3"/><text x="' + (+b[0] + 11) + '" y="' + (+b[1] + 5) + '" font-size="14" font-weight="700" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">' + iconB + '</text>';
        svg.innerHTML = s;
      }
    }
    // TODO 20 (profil autora): mapki w kartach połączeń — przejście między przystankami (przebieg z OSM)
    var swFiles = {};
    function openStopMap(ia, ib) {
      var net = cState && cState.net; if (!net) return;
      var ca = String(net.j.stops[ia][3] || ""), cb = String(net.j.stops[ib][3] || ""), key = ca < cb ? ca + "|" + cb : cb + "|" + ca, g = swGroup(key);
      var get = swFiles[g] || (swFiles[g] = dfetch(dataUrl("stopwalk/" + g + ".json")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
      get.then(function (wj) {
        var p = wj && wj.w && wj.w[key], pts = p ? (ca < cb ? p : p.slice().reverse()) : [[net.lat[ia], net.lon[ia]], [net.lat[ib], net.lon[ib]]];
        drawWalkMap(net.name[ia] + stTag(ca) + " → " + net.name[ib] + stTag(cb), pts, { lat: net.lat[ib], lon: net.lon[ib] }, "🚏", "🚏",
          p ? T("gzm.wmapStops", null, "Droga policzona z mapy OpenStreetMap (przez jezdnię tylko na przejściach) — w terenie może się różnić.") : T("gzm.wmapStraight", null, "Dla tego przejścia nie mam drogi z mapy — linia prosta między przystankami."));
      });
    }
    // … i z peronu na przystanek (oraz z przystanku na peron) przy pociągu
    // droga między dwoma przystankami (z mapy albo linia prosta) — do sklejania z dojściem z peronu
    function stopPath(ia, ib) {
      var net = cState.net, ca = String(net.j.stops[ia][3] || ""), cb = String(net.j.stops[ib][3] || ""), key = ca < cb ? ca + "|" + cb : cb + "|" + ca, g = swGroup(key);
      var get = swFiles[g] || (swFiles[g] = dfetch(dataUrl("stopwalk/" + g + ".json")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
      return get.then(function (wj) { var p = wj && wj.w && wj.w[key]; return p ? (ca < cb ? p : p.slice().reverse()) : [[net.lat[ia], net.lon[ia]], [net.lat[ib], net.lon[ib]]]; });
    }
    function openPlatMap(sid, sName, si, toStation, chain) {
      var net = cState && cState.net; if (!net) return;
      var code = String(net.j.stops[si][3] || ""), nm = net.name[si];
      // TODO 66: scalony krok — jedna mapka: peron → przystanek przy stacji → kolejne przejścia
      if (chain && !toStation) {
        var segs = chain.split(",").map(function (q) { return q.split(">").map(Number); });
        var gw = walkFiles[sid] || (walkFiles[sid] = dfetch(dataUrl("stations/" + sid + "-walk.json")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
        Promise.all([gw].concat(segs.map(function (q) { return stopPath(q[0], q[1]); }))).then(function (all) {
          var wj = all[0], p0 = wj && wj.stops && wj.stops[code], pts = (p0 || [[net.lat[si], net.lon[si]]]).slice();
          all.slice(1).forEach(function (p) { pts = pts.concat(p); });
          var last = segs[segs.length - 1][1], lc = String(net.j.stops[last][3] || "");
          drawWalkMap(sName + " → " + net.name[last] + stTag(lc), pts, { lat: net.lat[last], lon: net.lon[last] }, "🚆", "🚏",
            T("gzm.wmapNote", null, "Droga policzona z mapy OpenStreetMap z najbliższego peronu — w terenie może się różnić."));
        });
        return;
      }
      var get = walkFiles[sid] || (walkFiles[sid] = dfetch(dataUrl("stations/" + sid + "-walk.json")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
      get.then(function (wj) {
        var pts = wj && wj.stops && wj.stops[code], end = { lat: net.lat[si], lon: net.lon[si] };
        if (pts && toStation) { pts = pts.slice().reverse(); end = { lat: pts[pts.length - 1][0], lon: pts[pts.length - 1][1] }; }
        drawWalkMap(toStation ? nm + stTag(code) + " → " + sName : sName + " → " + nm + stTag(code), pts || null, end, toStation ? "🚏" : "🚆", toStation && pts ? "🚆" : "🚏",
          pts ? T("gzm.wmapNote", null, "Droga policzona z mapy OpenStreetMap z najbliższego peronu — w terenie może się różnić.") : T("gzm.wmapNone", null, "Dla tego przystanku nie mam przebiegu drogi — pokazuję tylko przystanek."));
      });
    }
    var platMap = function (stName, stopName, code, toStation) {
      getIndex().then(function (idx) {
        var st = (idx.stations || []).find(function (y) { return y.n === stName; }); if (!st) return;
        var cand = (st.s || []).filter(function (p) { return code ? p[0] === code : p[1] === stopName; }).sort(function (a, b) { return a[2] - b[2]; })[0]; if (!cand) return;
        var c = cand[0], sid = st.id;
        var get = walkFiles[sid] || (walkFiles[sid] = dfetch(dataUrl("stations/" + sid + "-walk.json")).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
        get.then(function (wj) {
          var pts = wj && wj.stops && wj.stops[c];
          var end = pts ? { lat: pts[pts.length - 1][0], lon: pts[pts.length - 1][1] } : { lat: st.lat, lon: st.lon };
          if (pts && toStation) { pts = pts.slice().reverse(); end = { lat: pts[pts.length - 1][0], lon: pts[pts.length - 1][1] }; }
          drawWalkMap(toStation ? stopName + stTag(c) + " → " + stName : stName + " → " + stopName + stTag(c), pts || null, end, toStation ? "🚏" : "🚆", toStation && pts ? "🚆" : "🚏",
            pts ? T("gzm.wmapNote", null, "Droga policzona z mapy OpenStreetMap z najbliższego peronu — w terenie może się różnić.") : T("gzm.wmapNone", null, "Dla tego przystanku nie mam przebiegu drogi — pokazuję tylko przystanek."));
        });
      }).catch(function () {});
    };
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-swmap],[data-pwmap]"); if (!b) return;
      e.stopPropagation();
      if (b.dataset.swmap) { var q = b.dataset.swmap.split("|"); openStopMap(+q[0], +q[1]); }
      else { var r = b.dataset.pwmap.split("|"); openPlatMap(r[0], r[1], +r[2], r[3] === "1", r[4] || ""); }
    }, true);
    // TODO 111 (26.11, profil autora): 🗺️ także przy dojściu od/do miejsca (adres, 🏠 Dom, 💼 Praca, 📍 GPS) — do przystanku albo stacji.
    // Przebiegu drogi z mapy dla miejsc nie mamy (czas liczony z odległości) — mapka pokazuje oba punkty i linię prostą.
    var ptReg = {};
    function ptMapBtn(a, b) {
      if (!a || !b || a.lat == null || b.lat == null || a.lon == null || b.lon == null) return "";
      var k = [a.lat, a.lon, b.lat, b.lon].map(function (v) { return (+v).toFixed(5); }).join(",");
      ptReg[k] = { a: a, b: b };
      return mapBtn("data-ptmap", k);
    }
    function placePt(pl) { return pl ? { lat: pl.lat, lon: pl.lon, name: pl.label || "", icon: "📍" } : null; }
    function stopPt(i) { var net = cState && cState.net; return net && net.lat[i] != null ? { lat: net.lat[i], lon: net.lon[i], name: net.name[i] + stTag(String(net.j.stops[i][3] || "")), icon: "🚏" } : null; }
    function stationPt(st) { return st && st.lat != null ? { lat: st.lat, lon: st.lon, name: st.n || "", icon: "🚆" } : null; }
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ptmap]"); if (!b) return;
      e.stopPropagation();
      var r = ptReg[b.getAttribute("data-ptmap")]; if (!r) return;
      drawWalkMap(r.a.name + " → " + r.b.name, [[r.a.lat, r.a.lon], [r.b.lat, r.b.lon]], { lat: r.b.lat, lon: r.b.lon }, r.a.icon, r.b.icon,
        T("gzm.wmapPlace", null, "Dla tego dojścia nie mam drogi z mapy — linia prosta, czas wg odległości. W terenie droga może być dłuższa."));
    }, true);
    function mapBtn(attr, val) { return rel27() ? ' <button type="button" ' + attr + '="' + esc(val) + '" title="' + esc(T("gzm.wmapTitle2", null, "Droga na mapie")) + '" style="border:0;background:none;cursor:pointer;font-size:1em;padding:0 2px">🗺️</button>' : ""; }
    function depHtmlV2(x, cls, noFav) {
      var d = x.dep, inMin = Math.round(x.real - nowOn(cfg.date || warsawNow().date));
      var tTxt = (x.live && x.delay) ? '<span class="plan-strike">' + C.fmt(d.min) + "</span> " + C.fmt(x.real) : C.fmt(x.real);
      var key = C.favKey(d), isF = (favs[cfg.stationId] || []).indexOf(key) >= 0;
      var tk = d.trip + "|" + d.date + "|" + d.stop.n, open = !!tripOpen[tk];
      var walk = x.walk.exact ? x.walk.min : (d.stop.w[0] === d.stop.w[1] ? d.stop.w[1] : d.stop.w[0] + "–" + d.stop.w[1]);
      var inTxt = inMin > 180 || inMin < -1 ? "" : inMin <= 0 ? T("gzm.now", null, "teraz") : T("gzm.inMin", { n: inMin }, "za {n} min");
      return '<div class="card v2-dep ' + (V2ST[x.status] || "s-ok") + (cls || "") + '" data-k="' + esc(d.trip + "|" + d.stopIdx) + '" data-tripx="' + esc(tk) + '" title="' + esc(T("gzm.tTap", null, "Stuknij — cały bieg kursu")) + '">' +
        '<div class="c-head"><div><div class="c-route">' + (TYPE_ICON[d.type] || "🚌") + " " + esc(d.line) + " → " + esc(d.head) +
        (noFav ? "" : ' <button type="button" class="gz-fav" data-fav="' + esc(key) + '" title="' + esc(T("gzm.favTitle", null, "Ulubiona linia w tym kierunku na tej stacji")) + '">' + (isF ? "★" : "☆") + "</button>") + "</div>" +
        '<div class="c-date">' + esc(d.stop.n + stTag(d.stop.c)) + " · 🚶 " + esc(walk) + " min" + (d.stop.stairs ? " 🪜" : "") + walkMapBtn(d.stop) + (modesOn() ? crossIcons(d.stop) : "") + (nodOn() ? nodBadge(d.stop) : "") + (x.walk.warn ? ' <span title="' + esc(T("gzm.stairsWarn", null, "Z części peronów albo w ogóle tylko po schodach")) + '">⚠️♿</span>' : "") + v2Dl(x.live, x.delay) + "</div>" +
        (x.arrDest != null ? '<div class="c-sub">🏁 ' + esc(T("gzm.arrDest", { t: C.fmt(x.arrDest), n: x.destName, m: x.travel }, "{t} {n} (jazda {m} min)")) + "</div>" : "") + "</div>" +
        '<span class="chip ' + (V2ST[x.status] || "s-ok") + '"><span class="ct">' + tTxt + "</span>" + esc(inTxt ? inTxt + " · " : "") + esc(v2StTxt(x.status)) + "</span></div>" +
        (open ? tripHtml(d.trip, d.date, d.stop.n) : "") + "</div>";
    }
    function render(keepFocus) {
      var body = root.querySelector("#gzBody"); if (!body || !file) return;
      var date = cfg.date || warsawNow().date, now = nowOn(date);
      if (cfg.alighted && cfg._alightedAt == null) cfg._alightedAt = now;
      var arr = cfg.alighted ? cfg._alightedAt : arrMin();
      var myFavs = favs[cfg.stationId] || [];
      var types = new Set(st.types || []);
      var destTxt = dests[cfg.stationId] || "", destNames = null;
      if (destTxt) {
        var exact = (file.ds || []).filter(function (n) { return normName(n) === normName(destTxt); });
        destNames = exact.length ? exact : (file.ds || []).filter(function (n) { return normName(n).indexOf(normName(destTxt)) >= 0; });
      }
      var r = C.compute({ dest: destNames && destNames.length ? destNames : (destTxt ? ["\u0000brak"] : null), file: file, date: date, arrMin: arr, nowMin: now, platform: trainInfo && trainInfo.platform, rt: rt, favs: myFavs, onlyFavs: st.onlyFavs && myFavs.length > 0, windowMin: st.windowMin, types: types, q: st.q });
      var age = (Date.now() - Date.parse(file.generated)) / 86400000;
      var warn = "";
      if (destTxt && (!destNames || !destNames.length)) warn += '<div class="gz-warn">' + esc(T("gzm.destNone", { d: destTxt }, "Z tej stacji nic nie dojeżdża bez przesiadki do „{d}”.")) + "</div>";
      if (age > 3) warn += '<div class="gz-warn">⚠️ ' + esc(T("gzm.stale", { d: Math.floor(age) }, "Rozkład GZM ma {d} dni — może być nieaktualny.")) + "</div>";
      if (!file.days[date]) warn += '<div class="gz-warn">⚠️ ' + esc(T("gzm.outOfRange", null, "Ten dzień jest poza zakresem pobranego rozkładu GZM.")) + "</div>";
      var head = '<div class="gz-head"><b>🚉 ' + esc(file.name) + "</b> " + plkLink(file.name) +
        '<div class="gz-sub">' + (trainInfo ? esc(T("gzm.trainArr", { plan: C.fmt(trainInfo.plan), real: C.fmt(trainInfo.plan + trainInfo.delay), d: trainInfo.delay }, "Pociąg: przyjazd {plan}" + (trainInfo.delay ? " → {real} (+{d} min)" : ""))) + (trainInfo.platform ? " · " + esc(T("gzm.platform", { p: trainInfo.platform }, "peron {p}")) : "") + " · " : "") +
        esc(cfg.alighted || arr <= now ? T("gzm.fromNow", null, "liczę od teraz + dojście z peronu") : T("gzm.fromArr", { t: C.fmt(arr) }, "liczę od przyjazdu {t} + dojście z peronu")) + "</div>" +
        '<div class="gz-live ' + (rtOk ? "on" : "off nl312") + '">' + (rtOk ? "● " + esc(T("gzm.liveOn", null, "na żywo")) : "○ " + esc(T("gzm.liveOff", null, "dane na żywo niedostępne — pokazuję rozkład, opóźnienia nieznane"))) + "</div>" +
        (!cfg.alighted && arr > now - 1 && arr - now < 120 ? '<div style="margin-top:8px"><button type="button" class="gz-btn" data-act="alight">🚶 ' + esc(T("gzm.alighted", null, "Już wysiadłem")) + "</button></div>" : "") +
        "</div>";
      // 5 propozycji (+ „pokaż kolejne 5”)
      var n = 5 + showMore * 5, top = r.catchable.slice(0, n);
      var order = top.map(function (x) { return x.dep.trip + "|" + x.dep.stopIdx; }).join(",");
      var flashKey = lastOrder && top[0] && lastOrder.split(",")[0] !== order.split(",")[0] ? order.split(",")[0] : null;
      lastOrder = order;
      var favNote = destNames && destNames.length ? '<div class="gz-sub" style="margin:4px 2px">🏁 ' + esc(T("gzm.destOn", { d: destNames.join(", ") }, "Kursy, które dowiozą do: {d} — według godziny dojazdu.")) + "</div>" : myFavs.length ? '<div class="gz-chips"><button type="button" class="gz-chip' + (st.onlyFavs ? " on" : "") + '" data-act="onlyFavs">★ ' + esc(T("gzm.onlyFavs", { n: myFavs.length }, "tylko ulubione ({n})")) + '</button><button type="button" class="gz-chip' + (!st.onlyFavs ? " on" : "") + '" data-act="allDeps">' + esc(T("gzm.allDeps", null, "wszystkie odjazdy")) + "</button></div>" : '<div class="gz-sub" style="margin:4px 2px">' + esc(T("gzm.favHint", null, "☆ przy odjeździe oznacza ulubioną linię w danym kierunku — wtedy propozycje pokażą tylko je.")) + "</div>";
      var props = "<h3>" + esc(T("gzm.proposals", null, "Zdążysz na")) + "</h3>" + favNote +
        (top.length ? top.map(function (x) { return depHtml(x, x.dep.trip + "|" + x.dep.stopIdx === flashKey ? " flash" : ""); }).join("") : '<div class="gz-empty">' + esc(T("gzm.none", null, "Brak odjazdów, na które zdążysz w tym oknie.")) + "</div>") +
        (r.catchable.length > n ? '<button type="button" class="gz-btn sec" data-act="more">' + esc(T("gzm.more", null, "Pokaż kolejne 5")) + "</button>" : "") +
        (r.missed.length ? "<h3>" + esc(T("gzm.missed", null, "Uciekły")) + "</h3>" + r.missed.map(function (x) { return depHtml(x); }).join("") : "");
      // pełna lista: filtry + grupowanie
      var typesHtml = ["bus", "tram", "trolley"].map(function (t) { return '<button type="button" class="gz-chip' + (types.has(t) ? " on" : "") + '" data-type="' + t + '">' + TYPE_ICON[t] + " " + esc(T("gzm.type." + t, null, { bus: "autobus", tram: "tramwaj", trolley: "trolejbus" }[t])) + "</button>"; }).join("");
      var all;
      if (st.mode === "line") {
        all = C.groupByLine(r.items, 3).map(function (g) {
          // v2: linia jako karta (jak „Zdążysz na”), godziny jako stukane plakietki
          return '<div class="card s-ok" style="padding:10px 12px"><div class="c-route">' + (TYPE_ICON[g.type] || "🚌") + " " + esc(g.line) + " → " + esc(g.head) + '</div><div class="v2-gtimes">' +
            g.items.map(function (x) {
              var tk = x.dep.trip + "|" + x.dep.date + "|" + x.dep.stop.n;
              return '<span class="chip ' + (V2ST[x.status] || "s-ok") + (tripOpen[tk] ? " on" : "") + '" data-tx="' + esc(tk) + '" role="button" tabindex="0" title="' + esc(T("gzm.tTap", null, "Stuknij — cały bieg kursu")) + '"><span class="ct">' + C.fmt(x.real) + "</span>" + esc(x.dep.stop.n.replace(file.name.split(" ")[0] + " ", "") + stTag(x.dep.stop.c)) + (x.live && x.delay ? " · " + (x.delay > 0 ? "+" : "") + x.delay : "") + "</span>";
            }).join("") + "</div>" +
            g.items.map(function (x) { var tk = x.dep.trip + "|" + x.dep.date + "|" + x.dep.stop.n; return tripOpen[tk] ? tripHtml(x.dep.trip, x.dep.date, x.dep.stop.n) : ""; }).join("") + "</div>";
        }).join("");
      } else {
        all = r.items.filter(function (x) { return x.status !== "missed"; }).map(function (x) { return depHtml(x); }).join("");
      }
      var full = "<h3>" + esc(T("gzm.allTitle", { m: st.windowMin }, "Wszystkie odjazdy ({m} min)")) + "</h3>" +
        '<div class="gz-chips">' + typesHtml + '<button type="button" class="gz-chip' + (st.mode === "line" ? " on" : "") + '" data-act="modeLine">' + esc(T("gzm.byLine", null, "po liniach")) + '</button><button type="button" class="gz-chip' + (st.mode === "time" ? " on" : "") + '" data-act="modeTime">' + esc(T("gzm.byTime", null, "chronologicznie")) + "</button></div>" +
        '<input id="gzQ" class="gz-q" placeholder="' + esc(T("gzm.search", null, "Szukaj linii albo kierunku…")) + '" value="' + esc(st.q || "") + '" style="width:100%;padding:9px;border-radius:9px;border:1px solid var(--line);background:var(--card);color:#fff;font-size:15px;margin:4px 0 6px">' +
        (all || '<div class="gz-empty">' + esc(T("gzm.noneAll", null, "Brak odjazdów w tym oknie.")) + "</div>");
      var scrollY = window.scrollY;
      body.innerHTML = warn + head + props + full;
      if (keepFocus) { var q = root.querySelector("#gzQ"); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
      if (Math.abs(window.scrollY - scrollY) > 2) window.scrollTo(0, scrollY);
    }

    function onClick(e) {
      var b = e.target.closest("button"); if (!b || !root.contains(b)) return;
      if (b.dataset.fav) {
        var list = favs[cfg.stationId] = favs[cfg.stationId] || [], i = list.indexOf(b.dataset.fav);
        if (i >= 0) list.splice(i, 1); else list.push(b.dataset.fav);
        save(FAV, favs); render(); return;
      }
      if (b.dataset.type) { var ts = st.types || []; var j = ts.indexOf(b.dataset.type); if (j >= 0) ts.splice(j, 1); else ts.push(b.dataset.type); st.types = ts; save(LS, st); render(); return; }
      var a = b.dataset.act;
      if (a === "alight") { cfg.alighted = true; cfg._alightedAt = null; render(); }
      else if (a === "more") { showMore++; render(); }
      else if (a === "onlyFavs") { st.onlyFavs = true; save(LS, st); render(); }
      else if (a === "allDeps") { st.onlyFavs = false; save(LS, st); render(); }
      else if (a === "modeLine") { st.mode = "line"; save(LS, st); render(); }
      else if (a === "modeTime") { st.mode = "time"; save(LS, st); render(); }
    }

    function schedule() {
      clearTimeout(tRt); clearInterval(tTick); clearTimeout(tTrain);
      if (!shown || document.visibilityState !== "visible") return;
      tTick = setInterval(function () { if (st.dir === "B") renderB(); else if (st.dir === "C") renderC(); else render(); }, 5000);
      (function rtLoop() { tRt = setTimeout(function () { getRt().then(function () { render(); rtLoop(); }); }, 25000); })();
      if (st.dir === "C") (function tcLoop() { tTrain = setTimeout(function () { trainLiveC().then(tcLoop); }, 60000); })();
      else if (cfg.train) (function trLoop() { tTrain = setTimeout(function () { getTrain().then(function () { render(); trLoop(); }); }, 60000); })();
    }
    document.addEventListener("visibilitychange", function () { if (shown && document.visibilityState === "visible" && file) { getRt().then(function () { render(); }); } schedule(); });

    // ===== Tryb B: przystanek GZM → pociąg =====
    var feeders = null, bState = null;
    function getFeeders() {
      if (feeders) return Promise.resolve(feeders);
      return getJson("feeders.json", "feeders", joinStops).then(function (j) { feeders = j.stops || {}; return feeders; });
    }
    var arrFiles = {};
    function getArr(id) {
      if (arrFiles[id]) return Promise.resolve(arrFiles[id]);
      return dfetch(dataUrl("stations/" + id + "-arr.json")).then(function (r) { if (!r.ok) throw new Error("arr"); return r.json(); }).then(function (j) { arrFiles[id] = j; return j; });
    }
    function initModes() {
      var tg = document.createElement("div"); tg.className = "gz-chips"; tg.id = "gzModes";
      tg.innerHTML = '<button type="button" class="gz-chip" data-mode="A">🚆 → 🚌 ' + esc(T("gzm.modeA", null, "Wysiadam z pociągu")) + '</button><button type="button" class="gz-chip" data-mode="B">🚌 → 🚆 ' + esc(T("gzm.modeB", null, "Jadę na pociąg")) + "</button>" +
        '<button type="button" class="gz-chip" data-mode="C">🧭 ' + esc(T("gzm.modeC", null, "Cała podróż")) + "</button>";
      var a = document.createElement("div"); a.id = "gzA";
      var lic = root.querySelector(".gz-lic");
      while (root.firstChild && root.firstChild !== lic) a.appendChild(root.firstChild);
      var b = document.createElement("div"); b.id = "gzB"; b.hidden = true;
      var n = warsawNow();
      b.innerHTML = '<div class="gz-bar">' +
        '<div class="gz-st"><label for="gzFrom">' + esc(T("gzm.bFrom", null, "Skąd (przystanek GZM)")) + '</label><input id="gzFrom" list="gzFromList" autocomplete="off" placeholder="' + esc(T("gzm.bFromPh", null, "np. AWF")) + '" style="width:100%"><datalist id="gzFromList"></datalist></div>' +
        '<div class="gz-st"><label for="gzTo">' + esc(T("gzm.bTo", null, "Dokąd (stacja kolejowa)")) + '</label><input id="gzTo" list="gzToList" autocomplete="off" placeholder="' + esc(T("gzm.bToPh", null, "np. Tarnowskie Góry")) + '" style="width:100%"><datalist id="gzToList"></datalist></div>' +
        '<div><label for="gzFromT">' + esc(T("gzm.bTime", null, "Wyjście")) + '</label><input id="gzFromT" type="time" value="' + C.fmt(n.min) + '"></div>' +
        '<div><button type="button" class="gz-btn" id="gzGo" style="padding:10px 14px">🔎 ' + esc(T("gzm.bGo", null, "Szukaj")) + "</button></div></div>" +
        '<div id="gzBRes"></div>';
      var c = document.createElement("div"); c.id = "gzC"; c.hidden = true;
      c.innerHTML = '<div class="gz-bar">' +
        '<div class="gz-st"><label for="gzCFrom">' + esc(T("gzm.cFrom", null, "Skąd (przystanek GZM albo stacja)")) + '</label><input id="gzCFrom" list="gzCList" autocomplete="off" placeholder="' + esc(T("gzm.cFromPh", null, "np. AWF")) + '" style="width:100%"></div>' +
        '<div class="gz-st"><label for="gzCTo">' + esc(T("gzm.cTo", null, "Dokąd (przystanek GZM albo stacja)")) + '</label><input id="gzCTo" list="gzCList" autocomplete="off" placeholder="' + esc(T("gzm.cToPh", null, "np. Tarnowskie Góry Plac Zembali")) + '" style="width:100%"></div>' +
        '<datalist id="gzCList"></datalist>' +
        '<div><label for="gzCTime">' + esc(T("gzm.bTime", null, "Wyjście")) + '</label><input id="gzCTime" type="time" value="' + C.fmt(n.min) + '"></div>' +
        '<div><button type="button" class="gz-btn" id="gzCGo" style="padding:10px 14px">🔎 ' + esc(T("gzm.bGo", null, "Szukaj")) + "</button></div></div>" +
        '<div id="gzCRes"></div>';
      root.insertBefore(tg, lic); root.insertBefore(a, lic); root.insertBefore(b, lic); root.insertBefore(c, lic);
      if (!uniOn()) { c.querySelector("#gzCFrom").value = st.cFrom || ""; c.querySelector("#gzCTo").value = st.cTo || ""; }
      if (placesOn()) {
        var pb = document.createElement("div"); pb.id = "gzPlaces"; c.insertBefore(pb, c.querySelector("#gzCRes"));
        // gdzie jest zapisane miejsce: link do mapy + najbliższa stacja (do sprawdzenia, czy punkt jest dobry)
        var placeWhere = function (pl) {
          if (!pl || typeof pl.lat !== "number") return "";
          var best = null; (index.stations || []).forEach(function (x) { var d = havM(pl.lat, pl.lon, x.lat, x.lon); if (!best || d < best.d) best = { n: x.n, d: d }; });
          return ' · <a href="https://www.openstreetmap.org/?mlat=' + pl.lat + "&mlon=" + pl.lon + "#map=17/" + pl.lat + "/" + pl.lon + '" target="_blank" rel="noopener" style="color:var(--cyan)">📍 ' + esc(T("gzm.pOnMap", null, "na mapie")) + "</a>" +
            (best ? " · " + esc(T("gzm.pNearest", { s: best.n, d: kmTxt(best.d) }, "najbliższa stacja: {s}, {d}")) : "");
        };
        // 🗺️ wybór punktu na mapie (kafelki OSM, bez bibliotek)
        var mapPick = function (k) {
          var P0 = load(PLACES, {}), cur = P0[k] || P0.dom || { lat: 50.4449, lon: 18.8615 };
          var z = 16, T2 = 256;
          var lx = function (lon, zz) { return (lon + 180) / 360 * T2 * Math.pow(2, zz); };
          var ly = function (lat, zz) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * T2 * Math.pow(2, zz); };
          var ilon = function (x, zz) { return x / (T2 * Math.pow(2, zz)) * 360 - 180; };
          var ilat = function (y, zz) { var n = Math.PI - 2 * Math.PI * y / (T2 * Math.pow(2, zz)); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
          var cx = lx(cur.lon, z), cy = ly(cur.lat, z);
          var ov = document.createElement("div"); ov.className = "gzmap-ov";
          ov.innerHTML = '<div class="gzmap-box"><div class="gzmap-top"><input placeholder="' + esc(T("gzm.mapSearch", null, "Szukaj adresu, np. Opolska 5, Tarnowskie Góry")) + '"><button type="button" class="gzmap-btn pri" data-m="find">🔎</button></div>' +
            '<div class="gzmap"><div class="gzmap-tiles"></div><div class="gzmap-x">📍</div><div class="gzmap-z"><button type="button" data-m="in">+</button><button type="button" data-m="out">−</button></div><div class="gzmap-attr">© OpenStreetMap contributors</div></div>' +
            '<div class="gzmap-bot"><small>' + esc(T("gzm.mapHint", { p: PL_TOK[k] }, "Przesuń mapę tak, żeby 📍 stała na miejscu: {p}")) + '</small><span style="display:flex;gap:8px"><button type="button" class="gzmap-btn" data-m="cancel">' + esc(T("gzm.mapCancel", null, "Anuluj")) + '</button><button type="button" class="gzmap-btn ok" data-m="save">✔ ' + esc(T("gzm.mapSave", null, "Zapisz tutaj")) + "</button></span></div></div>";
          document.body.appendChild(ov);
          var mapEl = ov.querySelector(".gzmap"), tiles = ov.querySelector(".gzmap-tiles");
          var draw = function () {
            var w = mapEl.clientWidth, h = mapEl.clientHeight, x0 = cx - w / 2, y0 = cy - h / 2, n = Math.pow(2, z), html = "";
            for (var tx = Math.floor(x0 / T2); tx <= Math.floor((x0 + w) / T2); tx++) for (var ty = Math.floor(y0 / T2); ty <= Math.floor((y0 + h) / T2); ty++) {
              if (ty < 0 || ty >= n) continue; var wx = ((tx % n) + n) % n;
              html += '<img alt="" src="https://tile.openstreetmap.org/' + z + "/" + wx + "/" + ty + '.png" style="left:' + Math.round(tx * T2 - x0) + "px;top:" + Math.round(ty * T2 - y0) + 'px">';
            }
            tiles.innerHTML = html;
          };
          var zoom = function (dz) { var nz = Math.max(5, Math.min(19, z + dz)); if (nz === z) return; var lat = ilat(cy, z), lon = ilon(cx, z); z = nz; cx = lx(lon, z); cy = ly(lat, z); draw(); };
          var drag = null;
          mapEl.addEventListener("pointerdown", function (e) { if (e.target.closest("button")) return; drag = { x: e.clientX, y: e.clientY }; mapEl.setPointerCapture(e.pointerId); mapEl.style.cursor = "grabbing"; });
          mapEl.addEventListener("pointermove", function (e) { if (!drag) return; cx -= e.clientX - drag.x; cy -= e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY }; draw(); });
          mapEl.addEventListener("pointerup", function () { drag = null; mapEl.style.cursor = "grab"; });
          mapEl.addEventListener("wheel", function (e) { e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
          var close = function () { ov.remove(); };
          var find = function () {
            var q = ov.querySelector("input").value.trim(); if (!q) return;
            geocode(q).then(function (g) { if (!g) { ov.querySelector("small").textContent = T("gzm.uNoAddr", { a: q }, "Nie znalazłem adresu „{a}”."); return; } z = 17; cx = lx(g.lon, z); cy = ly(g.lat, z); draw(); });
          };
          ov.addEventListener("click", function (e) {
            if (e.target === ov) return close();
            var b = e.target.closest("[data-m]"); if (!b) return;
            var m = b.dataset.m;
            if (m === "in") zoom(1); else if (m === "out") zoom(-1); else if (m === "cancel") close(); else if (m === "find") find();
            else if (m === "save") {
              var old = load(PLACES, {})[k] || {};
              putPlace(k, Object.assign({}, old, { lat: +ilat(cy, z).toFixed(6), lon: +ilon(cx, z).toFixed(6) }));
              close(); drawPlaces();
            }
          });
          ov.querySelector("input").addEventListener("keydown", function (e) { if (e.key === "Enter") find(); });
          requestAnimationFrame(draw);
        };
        var drawPlaces = function () {
          var P = load(PLACES, {});
          var chip = function (k, side) { return '<button type="button" class="gz-chip" data-pl="' + k + '" data-side="' + side + '">' + esc(PL_TOK[k]) + "</button>"; };
          // przyciski 🏠/🏢/📍 pokazujemy dopiero po kliknięciu w pole Skąd / Dokąd (plRow)
          pb.innerHTML = '<details class="gz-sub" style="margin:2px 2px 8px"><summary>' + esc(T("gzm.pMine", null, "Moje miejsca")) + "</summary>" +
            ["dom", "praca"].map(function (k) { return '<div style="margin:6px 0' + (P[k] ? ';padding-bottom:6px;border-bottom:1px solid var(--line)' : '') + '">' + esc(PL_TOK[k]) + ": " + (P[k] ? "✔ " + esc(T("gzm.pSet", null, "ustawione")) + placeWhere(P[k]) + " " : "— ") + '<button type="button" class="gz-chip" data-plset="' + k + '">📍 ' + esc(T("gzm.pSetHere", null, "ustaw tu, gdzie jestem")) + "</button>" + ' <button type="button" class="gz-chip" data-plmap="' + k + '">🗺️ ' + esc(T("gzm.pSetMap", null, "ustaw na mapie")) + "</button>" + (P[k] ? ' <button type="button" class="gz-chip" data-plclr="' + k + '">✕</button><div data-wbox="' + k + '"></div>' : "") + "</div>"; }).join("") +
            '<div style="font-size:11.5px">' + esc(profOn() ? T("gzm.pNoteProf", null, "Miejsca zapisuję w Twoim profilu — są na każdym urządzeniu z Twoim tokenem. Dojście pieszo liczę do przystanków w promieniu ok. 900 m (i na stację, gdy jest blisko).") : T("gzm.pNote", null, "Miejsca zapisuję tylko na tym urządzeniu (z profilem — na wszystkich). Dojście pieszo liczę do przystanków w promieniu ok. 900 m (i na stację, gdy jest blisko).")) + "</div></details>";
        };
        // ⏱ czasy dojścia „na sztywno” — lista najbliższych stacji i przystanków miejsca
        var drawWalks = function (k, box) {
          var P = load(PLACES, {}), pl = P[k]; if (!pl) { box.innerHTML = ""; return; }
          box.innerHTML = '<div style="font-size:12px;margin:4px 0">' + esc(T("gzm.wLoading", null, "Szukam stacji i przystanków w pobliżu…")) + "</div>";
          getNet(warsawNow().date).then(function (net) {
            var fw = pl.walks || { st: {}, stop: {} }, rows = [];
            (index.stations || []).map(function (x) { return { x: x, d: havM(pl.lat, pl.lon, x.lat, x.lon) }; }).filter(function (o) { return o.d <= 2000; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 2)
              .forEach(function (o) { rows.push({ t: "st", n: o.x.n, est: walkMin(o.d) + 2, ic: "🚉 " }); });
            var seenN = {};
            var near = []; for (var i = 0; i < net.n; i++) { var d = havM(pl.lat, pl.lon, net.lat[i], net.lon[i]); if (d <= 900) near.push({ n: net.name[i], d: d }); }
            near.sort(function (a, b) { return a.d - b.d; }).forEach(function (o) { if (seenN[o.n] || Object.keys(seenN).length >= 5) return; seenN[o.n] = 1; rows.push({ t: "stop", n: o.n, est: walkMin(o.d), ic: "🚏 " }); });
            box.innerHTML = '<div style="font-size:12px;margin:6px 0 2px">' + esc(T("gzm.wHead", null, "Czas dojścia — wpisz swój, jeśli szacunek się nie zgadza (puste = szacunek):")) + "</div>" +
              rows.map(function (r) {
                var v = (fw[r.t] || {})[r.n];
                return '<div style="display:flex;align-items:center;gap:6px;margin:3px 0"><span style="flex:1;min-width:0">' + r.ic + esc(r.n) + (r.t === "st" ? " (" + esc(T("gzm.wPlatform", null, "peron")) + ")" : "") + '</span>' +
                  '<input type="number" min="1" max="60" inputmode="numeric" data-wk="' + k + '" data-wt="' + r.t + '" data-wn="' + esc(r.n) + '" value="' + (v != null ? v : "") + '" placeholder="~' + r.est + '" style="width:62px;padding:5px;border-radius:7px;border:1px solid var(--line);background:#223244;color:#fff"> min</div>';
              }).join("");
          }).catch(function () { box.innerHTML = ""; });
        };
        pb.addEventListener("toggle", function (e) { if (e.target.tagName === "DETAILS" && e.target.open) pb.querySelectorAll("[data-wbox]").forEach(function (bx) { drawWalks(bx.dataset.wbox, bx); }); }, true);
        pb.addEventListener("change", function (e) {
          var inp = e.target.closest("input[data-wk]"); if (!inp) return;
          var k = inp.dataset.wk, P = load(PLACES, {}), pl = P[k]; if (!pl) return;
          var w = pl.walks ? JSON.parse(JSON.stringify(pl.walks)) : { st: {}, stop: {} }; w[inp.dataset.wt] = w[inp.dataset.wt] || {};
          var val = Math.round(+inp.value);
          if (inp.value === "" || !(val >= 1 && val <= 60)) delete w[inp.dataset.wt][inp.dataset.wn]; else w[inp.dataset.wt][inp.dataset.wn] = val;
          putPlace(k, Object.assign({}, pl, { walks: w }));
          inp.style.borderColor = "#22c55e";
        });
        drawPlaces();
        // wiersz 🏠 Dom / 🏢 Praca / 📍 Moja lokalizacja pod polami — tylko dla aktywnego pola
        var plRow = function (side) {
          var r = root.querySelector("#gzPlRow");
          if (!r) {
            r = document.createElement("div"); r.id = "gzPlRow"; r.className = "gz-chips"; r.style.cssText = "align-items:center;margin:0 2px 8px";
            var anchor = root.querySelector(".gz-dt"), host = anchor ? anchor.parentNode : root.querySelector("#gzCTo").closest(".gz-st").parentNode;
            host.insertBefore(r, anchor || null);
            r.addEventListener("mousedown", function (e) { e.preventDefault(); });   // nie zabieraj fokusu polu
            r.addEventListener("click", function (e) {
              var b = e.target.closest("button[data-pl]"); if (!b) return;
              var fIn = root.querySelector("#gzCFrom"), tIn2 = root.querySelector("#gzCTo"), me = b.dataset.side === "f" ? fIn : tIn2, other = me === fIn ? tIn2 : fIn;
              // notatka 20.11: po wyborze 🏠/🏢/📍 lista podpowiedzi pola zostawała rozwinięta
              if (me._ddPick) me._ddPick(PL_TOK[b.dataset.pl]); else me.value = PL_TOK[b.dataset.pl];
              r.style.display = "none";
              me.style.boxShadow = "0 0 0 2px #22c55e"; setTimeout(function () { me.style.boxShadow = ""; }, 900);
              if (other.value.trim()) { try { me.blur(); } catch (er) {} searchC(); } else other.focus();
            });
          }
          var chip = function (k) { return '<button type="button" class="gz-chip" data-pl="' + k + '" data-side="' + side + '">' + esc(PL_TOK[k]) + "</button>"; };
          r.innerHTML = '<span class="gz-sub">' + esc(side === "f" ? T("gzm.pFrom", null, "Skąd:") : T("gzm.pTo", null, "Dokąd:")) + "</span>" + chip("dom") + chip("praca") + (side === "f" ? chip("gps") : "");
          r.style.display = "";
        };
        root.addEventListener("focusin", function (e) { if (e.target.id === "gzCFrom") plRow("f"); else if (e.target.id === "gzCTo") plRow("t"); });
        document.addEventListener("click", function (e) {
          var r = root.querySelector("#gzPlRow"); if (!r || r.style.display === "none") return;
          if (r.contains(e.target) || e.target.id === "gzCFrom" || e.target.id === "gzCTo") return;
          r.style.display = "none";
        });
        syncPlaces().then(function (ch) { if (ch) drawPlaces(); });
        document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") syncPlaces().then(function (ch) { if (ch) drawPlaces(); }); });
        pb.addEventListener("click", function (e) {
          var b = e.target.closest("button"); if (!b) return;
          if (b.dataset.pl) {
            // pola formularza mogą być już przeniesione na górę (jeden formularz) — szukamy w całym widoku
            var fIn = root.querySelector("#gzCFrom"), tIn2 = root.querySelector("#gzCTo"), me = b.dataset.side === "f" ? fIn : tIn2, other = me === fIn ? tIn2 : fIn;
            me.value = PL_TOK[b.dataset.pl];
            me.style.boxShadow = "0 0 0 2px #22c55e"; setTimeout(function () { me.style.boxShadow = ""; }, 900);
            if (other.value.trim()) searchC(); else other.focus();
            return;
          }
          if (b.dataset.plclr) { putPlace(b.dataset.plclr, null); drawPlaces(); return; }
          if (b.dataset.plmap) { mapPick(b.dataset.plmap); return; }
          if (b.dataset.plset) { b.disabled = true; b.textContent = "⏳"; gpsNow().then(function (g) { var old = load(PLACES, {})[b.dataset.plset] || {}; putPlace(b.dataset.plset, Object.assign({}, old, { lat: +g.lat.toFixed(6), lon: +g.lon.toFixed(6) })); drawPlaces(); }, function () { b.textContent = "⚠ GPS"; }); }
        });
      }
      c.querySelector("#gzCGo").addEventListener("click", searchC);
      ["#gzCFrom", "#gzCTo"].forEach(function (q) { c.querySelector(q).addEventListener("keydown", function (e) { if (e.key === "Enter") searchC(); }); });
      c.addEventListener("click", function (e) {
        var g = e.target.closest("[data-guard]"); if (g) { guardTrip(g); return; }
        var rb = e.target.closest("[data-remind]"); if (rb) { remindTrip(rb); return; }
        var bn = e.target.closest("[data-bynow],[data-bytom]");
        if (bn) {   // TODO 193: z komunikatu „godzina przyjazdu już minęła”
          var fire = function (el) { if (el) { el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); } };
          if (bn.dataset.bynow) { var bs = root.querySelector("#gzCBy"), tn = root.querySelector("#gzCTime"); if (bs) { bs.value = ""; fire(bs); } if (tn) { tn.value = C.fmt(Math.floor(warsawNow().min)); fire(tn); } }
          else { var dn = root.querySelector("#gzCDate"); if (dn) { var dd = new Date(warsawNow().date + "T12:00:00"); dd.setDate(dd.getDate() + 1); dn.value = dd.toLocaleDateString("sv-SE"); fire(dn); } }
          searchC(); return;
        }
        var sh = e.target.closest("[data-shift]");
        if (sh) { var tm = +sh.dataset.shift; tm = Math.max(0, Math.min(1439, tm)); var ti = root.querySelector("#gzCTime"); if (ti) ti.value = C.fmt(tm); searchC(); return; }
        var mo = e.target.closest("[data-cmore]"); if (mo && cState) { cState.more[mo.dataset.cmore] = (cState.more[mo.dataset.cmore] || 0) + 1; renderC(); return; }
        var fv = e.target.closest("[data-fav]"); if (fv) e.stopPropagation();
      });
      var fi = b.querySelector("#gzFrom"), ti = b.querySelector("#gzTo");
      fi.value = st.bFrom || ""; ti.value = st.bTo || "";
      b.querySelector("#gzToList").innerHTML = (index.stations || []).map(function (x) { return '<option value="' + esc(x.n) + '">'; }).join("");
      tg.addEventListener("click", function (e) { var m = e.target.closest("[data-mode]"); if (m) setMode(m.dataset.mode); });
      b.querySelector("#gzGo").addEventListener("click", searchB);
      [fi, ti].forEach(function (el) { el.addEventListener("keydown", function (e) { if (e.key === "Enter") searchB(); }); });
      if (uniOn()) initUni(tg, a, b, c);
      // wejście z 🚌 (strona pociągu / dzienniczek): po wczytaniu przewiń do pierwszego odjazdu, na który zdążysz
      if (uniOn() && opts.stationId) scrollToFirst(root.querySelector("#gzBody"), ".gz-dep.ok, .gz-dep.tight, .gz-warn, .gz-farbox");
      // wejście z przycisku 🚌 (pociąg / dzienniczek) — zawsze „Wysiadam z pociągu”
      setMode(opts.stationId ? "A" : uniOn() ? (st.dir === "A" && cfg.stationId ? "A" : "C") : (st.dir || "A"));
    }
    // ===== Jeden formularz (all in one) — TEST, tylko profil autora =====
    function uniOn() { return true; }   // jeden formularz — dla wszystkich od v5.25
    function initUni(tg, a, b, c) {
      tg.style.display = "none"; b.hidden = true; b.style.display = "none";
      var ph = root.parentNode && root.parentNode.querySelector(".pview-head");
      // TODO 199 (11.12, decyzja autora): bez linijki „🚆🚌 Pociąg + komunikacja miejska · od drzwi do drzwi…” — powtarzała nazwę zakładki
      if (ph) { ph.innerHTML = ""; ph.hidden = true; ph.style.display = "none"; }
      var u = document.createElement("div"); u.id = "gzU";
      var form = c.querySelector(".gz-bar"), pl = c.querySelector("#gzPlaces");
      u.appendChild(form); if (pl) u.appendChild(pl);
      // „Więcej opcji”: okno czasu z dawnego „Wysiadam” (ulubione linie ★ są przy wynikach)
      var more = document.createElement("details"); more.className = "gz-sub"; more.style.margin = "0 2px 8px";
      more.innerHTML = "<summary>" + esc(T("gzm.uMore", null, "Więcej opcji")) + '</summary><div style="display:flex;gap:10px;align-items:end;margin-top:6px"></div>' +
        '<div style="font-size:11.5px;margin-top:4px">' + esc(T("gzm.uMoreNote", null, "Okno czasu dotyczy listy odjazdów ze stacji (gdy „Dokąd” jest puste). Gwiazdka ☆ przy odjeździe zapamiętuje ulubioną linię.")) + "</div>";
      var win = a.querySelector("#gzWin"); if (win) more.querySelector("div").appendChild(win.parentNode);
      u.appendChild(more);
      var wm = !gzm ? null : document.getElementById("walkMeasure");
      if (wm) more.appendChild(wm); // pomiar dojścia — w „⚙️ Więcej opcji”
      more.querySelector("summary").textContent = "⚙️ " + T("gzm.uMore", null, "Więcej opcji");
      root.insertBefore(u, a);
      var aBar = a.querySelector(".gz-bar"); if (aBar) aBar.style.display = "none";
      var lbl = function (id, txt) { var l = u.querySelector('label[for="' + id + '"]'); if (l) l.textContent = txt; };
      var today = warsawNow().date, rg = index.range || [today, today];
      // data i godzina jak na tablicy głównej: dwa pola obok siebie, bez etykiet
      var tIn = u.querySelector("#gzCTime"), tDiv = tIn.parentNode, dWrap = document.createElement("div");
      dWrap.className = "gz-dt";
      if (!document.getElementById("gzModesCss")) { var mcss = document.createElement("style"); mcss.id = "gzModesCss"; mcss.textContent = ".gz-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#e74c3c;vertical-align:middle;margin-left:4px;box-shadow:0 0 0 2px rgba(231,76,60,.25)}.gz-prefs > summary{cursor:pointer}.gz-modes{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:2px 2px 10px;font-size:13.5px}.gz-modes-l{color:var(--muted,#9fb0cf);font-size:12.5px;width:100%}.gz-mode{display:inline-flex;align-items:center;gap:5px;cursor:pointer;padding:6px 10px;border:1px solid var(--line,#34495e);border-radius:10px;background:var(--panel,#1c2833)}.gz-mode input{width:18px;height:18px;margin:0;accent-color:#2ecc71}"; document.head.appendChild(mcss); }
      dWrap.innerHTML = '<input id="gzCDate" type="date" autocomplete="off" aria-label="' + esc(T("gzm.uDate", null, "Data")) + '" title="' + esc(T("gzm.uDate", null, "Data")) + '">';
      tIn.setAttribute("aria-label", T("gzm.uWhen", null, "Kiedy")); tIn.title = T("gzm.uWhen", null, "Kiedy");
      dWrap.appendChild(tIn);
      if (mldOn()) {   // TODO 184 (9.12, profil autora): „Odjazd od” / „Przyjazd do”
        var bySel = document.createElement("select"); bySel.id = "gzCBy"; bySel.setAttribute("aria-label", T("gzm.uWhen", null, "Kiedy"));
        bySel.style.cssText = "width:100%;margin:0 0 8px;padding:11px 12px;border-radius:10px;border:0;font-size:16px;background:#fff;color:#102027";
        bySel.innerHTML = '<option value="">' + esc(T("gzm.byDep", null, "Odjazd od")) + '</option><option value="1">' + esc(T("gzm.byArr", null, "Przyjazd najpóźniej o")) + "</option>";
        tDiv.parentNode.insertBefore(bySel, tDiv);
      }
      tDiv.parentNode.insertBefore(dWrap, tDiv); tDiv.remove();
      if (modesOn()) {
        var pBox = document.createElement("details"); pBox.className = "gz-prefs gz-sub"; pBox.style.margin = "0 2px 8px";
        pBox.innerHTML = "<summary>" + prefsHead() + "</summary>";
        var mWrap = document.createElement("div"); mWrap.className = "gz-modes"; mWrap.style.marginTop = "8px"; mWrap.innerHTML = modesHtml();
        pBox.appendChild(mWrap);
        if (more && more.parentNode) more.parentNode.insertBefore(pBox, more); else dWrap.parentNode.insertBefore(pBox, dWrap.nextSibling);
        // w środku: środki transportu i tempo, potem „Moje miejsca” i „⚙️ Więcej opcji” (okno czasu, pomiar dojścia)
        var pbEl = root.querySelector("#gzPlaces"); if (pbEl) { pbEl.style.marginTop = "6px"; pBox.appendChild(pbEl); }
        if (more) pBox.appendChild(more);
        var refreshHead = function () { pBox.querySelector("summary").innerHTML = prefsHead(); };
        var hideRedo = function () {
          mWrap.innerHTML = modesHtml(); refreshHead();
          var fH = root.querySelector("#gzCFrom"), rH = root.querySelector("#gzCRes");
          if (fH && fH.value.trim() && rH && rH.innerHTML.trim()) searchC();
        };
        mWrap.addEventListener("click", function (ev) {
          var rtb = ev.target.closest("[data-rtmode]");
          if (rtb) { setRealTimes(rtb.getAttribute("data-rtmode") === "1"); hideRedo(); return; }
          var pd = ev.target.closest("[data-pwdel]");
          if (pd) { setPlatWalk(pd.getAttribute("data-pwdel"), null); if (cState) { cState.cache = {}; cState.netRes = null; } hideRedo(); return; }
          if (ev.target.closest("[data-pwadd]")) {
            var sel = mWrap.querySelector("#gzPwStop"), mi = +((mWrap.querySelector("#gzPwMin") || {}).value || 0);
            if (sel && sel.value && sel.dataset.st && mi >= 1 && mi <= 20) { setPlatWalk(sel.dataset.st + "|" + sel.value, Math.round(mi)); if (cState) { cState.cache = {}; cState.netRes = null; } hideRedo(); }
            return;
          }
          var un = ev.target.closest("[data-unhide]");
          if (un) { setHidden(hiddenLines().filter(function (x) { return x !== un.getAttribute("data-unhide"); })); hideRedo(); return; }
          if (ev.target.closest("[data-hideadd]")) { var inp = mWrap.querySelector("#gzHideIn"); if (inp && inp.value.trim()) { setHidden(hiddenLines().concat(inp.value.split(/[ ,;]+/))); hideRedo(); } }
        });
        pBox.addEventListener("toggle", function () { if (pBox.open) ncLoad(function () { mWrap.innerHTML = modesHtml(); }); });
        mWrap.addEventListener("focusin", function (ev) { if (ev.target.id === "gzPwSt") pwFillStops(mWrap); });
        mWrap.addEventListener("input", function (ev) { if (ev.target.id === "gzPwSt") pwFillStops(mWrap); });
        mWrap.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && ev.target.id === "gzHideIn") { ev.preventDefault(); var b = mWrap.querySelector("[data-hideadd]"); if (b) b.click(); } });
        mWrap.addEventListener("change", function (ev) {
          var pc = ev.target.closest("input[data-pace], input[data-nostairs], input[data-walkmax]");
          if (pc) {
            var wp = walkPrefs();
            if (pc.dataset.pace) wp.pace = pc.dataset.pace; else if (pc.dataset.walkmax) wp.walkMax = +pc.dataset.walkmax; else wp.noStairs = pc.checked;
            if (defWalk(wp)) { try { localStorage.removeItem(WP_LS); } catch (e) {} } else save(WP_LS, wp);
            if (profOn()) ProfileSync.push({ gzmWalkPrefs: defWalk(wp) ? null : wp });   // do profilu tylko inne niż domyślne
            mWrap.innerHTML = modesHtml(); refreshHead();
            var fA = root.querySelector("#gzCFrom"), rA = root.querySelector("#gzCRes");
            if (fA && fA.value.trim() && rA && rA.innerHTML.trim()) searchC();
            return;
          }
          var nc = ev.target.closest("input[data-nocarr]");
          if (nc) {
            var nl = noCarr().filter(function (x) { return x !== nc.dataset.nocarr; }); if (nc.checked) nl.push(nc.dataset.nocarr);
            if (nl.length) save(NC_LS, nl); else { try { localStorage.removeItem(NC_LS); } catch (e) {} }
            if (profOn()) ProfileSync.push({ gzmNoCarriers: nl.length ? nl : null });
            hideRedo(); return;
          }
          var bm = ev.target.closest("input[data-bikemode]"); if (bm) { BikesNear.setMode(bm.checked); return; }   // bez ponownego szukania (zero zapytań do PLK)
          var cb = ev.target.closest("input[data-mode]"); if (!cb) return;
          var m = modes(); m[cb.dataset.mode] = cb.checked;
          if (!m.train && !m.bus && !m.tram && !m.trolley) { cb.checked = true; m[cb.dataset.mode] = true; var r0 = root.querySelector("#gzCRes"); if (r0) r0.innerHTML = '<div class="gz-warn">' + esc(T("gzm.modesMin", null, "Zostaw zaznaczony co najmniej jeden środek transportu.")) + "</div>"; return; }
          if (defModes(m) && m.bike == null) { try { localStorage.removeItem(MODES_LS); } catch (e) {} } else save(MODES_LS, m);
          if (profOn()) ProfileSync.push({ gzmModes: defModes(m) && m.bike == null ? null : m });   // do profilu tylko inne niż domyślne
          refreshHead();
          // są wyniki → od razu przelicz z nowym filtrem
          var f0 = root.querySelector("#gzCFrom"), r1 = root.querySelector("#gzCRes");
          if (f0 && f0.value.trim() && r1 && r1.innerHTML.trim()) searchC();
        });
      }
      var dIn = dWrap.querySelector("#gzCDate"); dIn.min = rg[0] > today ? rg[0] : today; var farD = new Date(today + "T12:00:00"); farD.setDate(farD.getDate() + 60); dIn.max = farD.toLocaleDateString("sv-SE"); dIn.value = today;   // TODO 320: dalsze dni — same pociągi (planer)
      tIn.setAttribute("autocomplete", "off"); tIn.value = C.fmt(warsawNow().min);
      if (chipFormOn()) chipForm(u, dWrap, dIn, tIn);
      lbl("gzCFrom", T("gzm.uFrom", null, "Skąd")); lbl("gzCTo", T("gzm.uTo", null, "Dokąd (puste = odjazdy ze stacji)")); lbl("gzCTime", T("gzm.uWhen", null, "Kiedy"));
      u.querySelector("#gzCFrom").placeholder = T("gzm.uFromPh", null, "stacja, przystanek, adres, 🏠 Dom…");
      u.querySelector("#gzCTo").placeholder = T("gzm.uToPh", null, "przystanek, stacja albo adres");
      if (cfg.stationId) {
        var sm = (index.stations || []).find(function (x) { return x.id === +cfg.stationId; });
        if (sm && opts.stationId) { u.querySelector("#gzCFrom").value = sm.n; u.querySelector("#gzCTo").value = ""; if (cfg.arr) u.querySelector("#gzCTime").value = cfg.arr; if (cfg.date && cfg.date >= dIn.min && cfg.date <= dIn.max) dIn.value = cfg.date; }
      }
      ["#gzCFrom", "#gzCTo"].forEach(function (q) { initDd(u.querySelector(q)); });
      ["#gzCRes", "#gzBody"].forEach(function (q) { var el = root.querySelector(q); if (el) el.classList.add("gv"); });
      // ⇅ zamiana Skąd ↔ Dokąd (podróż powrotna); gdy oba pola wypełnione — od razu szuka
      var fDiv = u.querySelector("#gzCFrom").closest(".gz-st"), tDiv2 = u.querySelector("#gzCTo").closest(".gz-st"), stack = document.createElement("div");
      stack.className = "gz-stack"; fDiv.parentNode.insertBefore(stack, fDiv); stack.appendChild(fDiv); stack.appendChild(tDiv2);
      var sw = document.createElement("button"); sw.type = "button"; sw.className = "gz-swap"; sw.textContent = "⇅";
      sw.title = T("gzm.uSwap", null, "Zamień miejscami (podróż powrotna)"); sw.setAttribute("aria-label", sw.title); stack.appendChild(sw);
      sw.addEventListener("click", function () {
        var a1 = u.querySelector("#gzCFrom"), b1 = u.querySelector("#gzCTo"), t = a1.value, tt = a1._typed; a1.value = b1.value; b1.value = t; a1._typed = b1._typed; b1._typed = tt;
        if (a1.value.trim() && b1.value.trim()) searchC();
      });
      var lic = root.querySelector(".gz-lic");
      if (lic) lic.insertAdjacentHTML("beforeend", " " + esc(T("gzm.uGeoLic", null, "Adresy: wyszukiwarka Nominatim, © OpenStreetMap contributors.")));
    }
    // Lista podpowiedzi (jak w planerze kolejowym): moje miejsca, stacje, przystanki GZM (cała sieć).
    var ddNames = null;
    function ddList() {
      if (ddNames) return Promise.resolve(ddNames);
      var netK = null;
      // 11.12 (v10.04): najpierw spis stacji — przy pierwszym otwarciu zakładki index bywał jeszcze null (TypeError w konsoli)
      return getIndex().then(null, function () { return null; }).then(function () { return getNet(warsawNow().date); }).then(function (net) { netK = net; return Object.keys(net.byName); }, function () { return []; }).then(function (stops) {
        var stN = {}; ((index && index.stations) || []).forEach(function (x) { stN[x.n] = 1; });
        ddNames = Object.keys(stN).map(function (n) { return { n: n, k: "st" }; })
          .concat(stops.filter(function (n) { return !stN[n]; }).map(function (n) { return { n: n, k: "stop" }; }))
          .map(function (x) { x.f = normName(x.n); return x; });
        // 10.12 (TODO 114, profil autora; makieta zatwierdzona 10.12): plakietka sieci przy podpowiedzi + przystanek ZTP i MLD o tej samej nazwie = jedna pozycja
        if (mix && netK && netK.j && netK.j.kS != null) {
          var kS = netK.j.kS, jst = netK.j.stops || [];
          var isK = function (n) { var ii = netK.byName[n]; return !!(ii && ii.length && ii[0] >= kS); };
          var isMld = function (n) { var ii = netK.byName[n] || []; return ii.length && ii.every(function (i) { return /^L[0-9]/.test((jst[i] || [])[3] || ""); }); };
          var key = function (n) { return normName(n).replace(/ [(](mld|krakow)[)]$/, "").replace(/^krakow /, "").replace(/[\s.]+/g, ""); }, seen = {};
          ddNames.forEach(function (x) { x.net = x.k === "st" ? (krkIds[(stationByName(x.n) || {}).id] ? "k" : "g") : isK(x.n) ? "k" : "g"; if (x.k === "stop" && x.net === "k" && !isMld(x.n)) seen[key(x.n)] = x; });
          ddNames = ddNames.filter(function (x) { if (x.k !== "stop" || x.net !== "k" || !isMld(x.n)) return true; var z = seen[key(x.n)]; if (z) { z.mld = 1; return false; } return true; });
        }
        return ddNames;
      });
    }
    function ddMatch(q) {
      var f0 = normName(q), words = StopMatch.words(q), out = [];
      if (!words.length) return out;
      Object.keys(PL_TOK).forEach(function (k) {
        var lab = normName(PL_TOK[k]).replace(/^[^a-z0-9]+/, "");
        if (lab.indexOf(f0) === 0 && (k === "gps" || load(PLACES, {})[k])) out.push({ n: PL_TOK[k], k: "pl", r: -1 });
      });
      (ddNames || []).forEach(function (x) {
        if (!StopMatch.match(x.n, q)) return;
        var r = (x.f.indexOf(f0) === 0 ? 0 : 2) + (x.k === "st" ? 0 : 1);
        out.push({ n: x.n, k: x.k, r: r, net: x.net, mld: x.mld });
      });
      return out.sort(function (a, b) { return a.r - b.r || a.n.length - b.n.length || a.n.localeCompare(b.n, "pl"); }).slice(0, 12);
    }
    function initDd(inp) {
      if (!inp) return;
      inp.removeAttribute("list");
      var w = document.createElement("div"); w.className = "gz-ddw"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
      var dd = document.createElement("div"); dd.className = "gz-dd"; w.appendChild(dd);
      var KIND = { st: T("gzm.ddSt", null, "stacja"), stop: T("gzm.ddStop", null, "przystanek"), pl: T("gzm.ddPl", null, "moje miejsce") };
      var timer = null, nearBusy = false, picked = false;   // picked: po wyborze z listy nie otwieraj jej od nowa (notatka 20.11)
      function close() { if (nearBusy) return; dd.classList.remove("open"); dd.innerHTML = ""; }
      var nearOpt = function () { return window.NearestStations ? NearestStations.optionHtml("gz-dd-item") : ""; };
      function show() {
        if (picked) return;
        var q = inp.value.trim();
        if (q.length < 2) { if (nearOpt() && document.activeElement === inp) { dd.innerHTML = nearOpt(); dd.classList.add("open"); } else close(); return; }
        ddList().then(function () {
          if (inp.value.trim() !== q || picked || document.activeElement !== inp) return;   // TODO 181: spóźniona lista nie otwiera się poza polem; notatka 24.11: w międzyczasie wybór z listy — lista ma zostać zwinięta
          var m = ddMatch(q);
          if (!m.length || (m.length === 1 && m[0].n === q)) {
            close();
            // TODO 81: brak w GZM — może to stacja PLK spoza GZM (np. Lubliniec)
            if (!(m.length === 1 && m[0].n === q)) plkStations(q).then(function () {
              if (inp.value.trim() !== q || picked || document.activeElement !== inp) return;
              var ext = Object.keys(extSt).map(function (k) { return extSt[k]; }).filter(function (x) { return normName(x.n).indexOf(normName(q)) === 0; }).slice(0, 8);
              if (!ext.length && mldOn() && !(m.length === 1 && m[0].n === q) && q.length >= 3) { dd.innerHTML = noneHtml(q); dd.classList.add("open"); return; }
              if (!ext.length || (ext.length === 1 && ext[0].n === q)) return;
              dd.innerHTML = nearOpt() + ext.map(function (x) { return '<button type="button" class="gz-dd-item" data-n="' + esc(x.n) + '"><span class="gz-dd-name">' + (x.flag ? x.flag + " " : "") + esc(x.n) + '</span><span class="gz-dd-kind">' + esc(KIND.st) + "</span></button>"; }).join("");
              dd.classList.add("open");
            });
            return;
          }
          if (!m.some(function (x) { return x.k === "st" && normName(x.n) === normName(q); })) plkStations(q).then(function () {
            if (inp.value.trim() !== q || picked || document.activeElement !== inp) return;
            var ext = Object.keys(extSt).map(function (k) { return extSt[k]; }).filter(function (x) { return normName(x.n).indexOf(normName(q)) === 0 && !m.some(function (y) { return y.n === x.n; }); }).slice(0, 6);
            if (!ext.length) return;
            var m2 = m.concat(ext.map(function (x) { return { n: x.n, k: "st", r: 1, f: x.flag }; }));
            dd.innerHTML = nearOpt() + m2.map(function (x) { return '<button type="button" class="gz-dd-item" data-n="' + esc(x.n) + '"><span class="gz-dd-name">' + (x.f ? x.f + " " : "") + esc(x.n) + '</span><span class="gz-dd-kind">' + esc(KIND[x.k] || "") + "</span></button>"; }).join("");
            dd.classList.add("open");
          });
          dd.innerHTML = nearOpt() + m.map(function (x) { return '<button type="button" class="gz-dd-item" data-n="' + esc(x.n) + '"><span class="gz-dd-name">' + esc(x.n) + '</span><span class="gz-dd-kind">' + esc(KIND[x.k]) + (x.net ? '<span class="gz-dd-net ' + x.net + '">' + esc(x.net === "k" ? (CX ? CX.n : "Kraków") : "GZM") + "</span>" : "") + "</span></button>"; }).join("");
          dd.classList.add("open");
        });
      }
      var pickedVal = null, pickedAt = 0;
      // 10.12: zamiast pustej listy — wyjaśnienie; w GZM / Krakowie wybranym ręcznie — przejście do wszystkich sieci
      function noneHtml(q) {
        var h = '<div class="gz-dd-none">' + esc(CX ? "Nie znam przystanku „" + q + "” w GZM ani " + CX.w + ". Sprawdź pisownię albo wpisz adres." : mix ? T0("gzm.auto.none", { q: q }, "Nie znam przystanku „{q}” w GZM ani w Krakowie (ZTP, MLD). Sprawdź pisownię albo wpisz adres — szukam też adresów.").replace("{q}", q)
          : T0("gzm.auto.noneHere", { q: q, c: krk ? "Krakowie" : "GZM" }, "Nie znam przystanku „{q}” w {c}.").replace("{q}", q).replace("{c}", krk ? "Krakowie" : "GZM")) + "</div>";
        if (!mix && opts.toAll) h += '<button type="button" class="gz-dd-item gz-dd-all" data-all="' + esc(q) + '"><span class="gz-dd-name">🧭 ' + esc(T0("gzm.auto.toAll", null, "Szukaj we wszystkich sieciach (GZM + Kraków)")) + "</span></button>";
        return h;
      }
      dd.addEventListener("click", function (e) { var a = e.target.closest("[data-all]"); if (!a || !opts.toAll) return; e.preventDefault(); close(); opts.toAll(inp.id, a.getAttribute("data-all")); }, true);
      function pick(n) { clearTimeout(timer); inp._typed = null; inp.value = n; picked = true; pickedVal = n; pickedAt = Date.now(); close(); }
      inp.addEventListener("input", function (e) { if (e.isTrusted && !(picked && (inp.value === pickedVal || Date.now() - pickedAt < 800))) inp._typed = inp.value.trim(); });   // TODO 274: wpisane ręcznie, jeszcze nie wybrane z listy
      inp._ddPick = pick;   // wybór z zewnątrz (🏠/🏢/📍 pod polami) — też zwija listę
      // notatka 20.11: klawiatura Androida po stuknięciu w podpowiedź zatwierdza jeszcze wpisywany tekst (zdarzenie „input”) — to nie jest nowe wpisywanie
      inp.addEventListener("input", function () { if (nearBusy && document.activeElement !== inp) return; if (picked && (inp.value === pickedVal || Date.now() - pickedAt < 800)) { if (inp.value !== pickedVal) inp.value = pickedVal; return; } picked = false; nearBusy = false; clearTimeout(timer); timer = setTimeout(show, 150); });
      // notatka 25.11 (14:10, „nie zwija się lista w polu dokąd”): zwijamy też po stuknięciu poza listą i po schowaniu klawiatury
      // (Android: wstecz / „Gotowe” chowa klawiaturę, ale pole zostaje aktywne, więc „blur” nie przychodzi)
      document.addEventListener("pointerdown", function (e) { if (dd.classList.contains("open") && !w.contains(e.target)) { nearBusy = false; close(); } }, true);
      if (window.visualViewport) { var vvH = visualViewport.height; visualViewport.addEventListener("resize", function () { var h = visualViewport.height; if (h > vvH + 120 && dd.classList.contains("open") && !nearBusy) close(); vvH = h; }); }
      // TODO 311 (23.12, dla wszystkich): ✕ i ◎ także w polach, które zostają nad wynikami („nie mają znikać w żadnym przypadku”)
      if (inp.id === "gzCFrom" || inp.id === "gzCTo") {
        w.style.position = "relative"; inp.style.setProperty("padding-right", "116px", "important");   // po prawej zostaje miejsce na ⇅
        var mk = function (txt, right, color, title, fn) {
          var b = document.createElement("button"); b.type = "button"; b.textContent = txt; b.title = title; b.setAttribute("aria-label", title); b.className = "gz-f311";
          b.style.cssText = "position:absolute;top:50%;transform:translateY(-50%);right:" + right + "px;width:30px;height:30px;border:0;border-radius:50%;background:transparent;font-size:17px;cursor:pointer;padding:0;color:" + color;
          b.addEventListener("mousedown", function (e) { e.preventDefault(); }); b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(); }); w.appendChild(b);
        };
        mk("✕", 82, "#e5484d", T0("planer.clear", null, "Wyczyść"), function () { clearTimeout(timer); picked = false; nearBusy = false; inp._typed = null; inp.value = ""; inp.dispatchEvent(new Event("input", { bubbles: true })); inp.focus(); });
        mk("◎", 50, "#7c93ab", T0("planer.locField", null, "Wpisz z mojego położenia"), function () {
          if (!window.NearestStations) return; clearTimeout(timer); dd.innerHTML = nearOpt(); dd.classList.add("open"); var o = dd.querySelector("[data-near-open]"); if (o) o.click();
        });
      }
      inp.addEventListener("focus", function () { show(); });
      inp.addEventListener("blur", function () { setTimeout(close, 180); });
      // ↓/↑ zaznaczenie, Enter wybiera (wyszukiwanie uruchamia dotychczasowy Enter), Esc zamyka
      inp.addEventListener("keydown", function (e) {
        var items = dd.classList.contains("open") ? [].slice.call(dd.querySelectorAll(".gz-dd-item")) : [];
        var cur = items.findIndex(function (b) { return b.classList.contains("active"); });
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          if (!items.length) return; e.preventDefault();
          var nx = e.key === "ArrowDown" ? Math.min(cur + 1, items.length - 1) : Math.max(cur - 1, 0);
          items.forEach(function (b, i) { b.classList.toggle("active", i === nx); }); items[nx].scrollIntoView({ block: "nearest" });
        } else if (e.key === "Enter" && items.length && cur >= 0) { pick(items[cur].dataset.n); }
        else if (e.key === "Enter") { var ex = items.filter(function (b) { return normName(b.dataset.n || "") === normName(inp.value); })[0]; if (ex) { pick(ex.dataset.n); inp._typed = inp.value.trim(); } else { nearBusy = false; close(); } }
        else if (e.key === "Escape") close();
      }, true);
      dd.addEventListener("mousedown", function (e) { e.preventDefault(); });
      dd.addEventListener("click", function (e) {
        // 📍 Najbliższe stacje — lista w tym samym okienku; po wyborze „Skąd” przejście do pustego „Dokąd”
        if (e.target.closest("[data-near-open]")) {
          e.stopPropagation(); nearBusy = true;
          try { inp.blur(); } catch (er) {}   // 30.11 (prośba): po „Najbliższe stacje” chowamy klawiaturę
          var otherInp = root.querySelector(inp.id === "gzCFrom" ? "#gzCTo" : "#gzCFrom");
          NearestStations.openIn(dd, function (s) {
            nearBusy = false; pick(s.name);
            try { inp.dispatchEvent(new Event("input", { bubbles: true })); } catch (er) {}
            // notatka 20.11: zdarzenie „input” otwierało listę od nowa i zasłaniało „Dokąd” — po wyborze lista zostaje zwinięta
            clearTimeout(timer); picked = true; close();
            var to = root.querySelector("#gzCTo"); if (inp.id === "gzCFrom" && to && !to.value.trim()) to.focus(); else { try { inp.blur(); } catch (er) {} }
          }, null, otherInp ? otherInp.value : "", function (pos) {   // dla wszystkich od 24.11 (v6.84)
            // TODO 62: do najbliższych stacji także najbliższe przystanki GZM (do 4, w promieniu 2 km, bez powtórzeń nazw)
            return getNet(warsawNow().date).then(function (net) {
              var best = {};
              for (var i = 0; i < net.n; i++) { var d = NearestStations.km(pos.lat, pos.lon, net.lat[i], net.lon[i]); if (d <= 2 && (!best[net.name[i]] || d < best[net.name[i]])) best[net.name[i]] = d; }
              return Object.keys(best).map(function (nm) { return { name: nm, km: best[nm], kind: "stop" }; }).sort(function (a, b) { return a.km - b.km; }).slice(0, 4);
            });
          });
          return;
        }
        // wybór z listy: lista się zwija; ze „Skąd” przejście do pustego „Dokąd”, inaczej chowamy klawiaturę
        var b = e.target.closest(".gz-dd-item");
        if (b) { try { inp.blur(); } catch (er) {} pick(b.dataset.n); var to2 = root.querySelector("#gzCTo"); if (inp.id === "gzCFrom" && to2 && !to2.value.trim()) to2.focus(); else inp.blur(); }
      });
    }
    // przewinięcie do pierwszego wyniku (pod przyklejonym paskiem zakładek)
    function scrollToFirst(box, sel) {
      var t0 = Date.now();
      (function poll() {
        var el = box && box.querySelector(sel || ".card, .gz-dep, .gz-warn, .gz-empty:not(.gz-searching)");
        if (!el || box.querySelector(".gz-searching")) { if (Date.now() - t0 < 15000) setTimeout(poll, 200); return; }
        var go = function (beh) { var y = el.getBoundingClientRect().top + window.pageYOffset - 90; window.scrollTo({ top: Math.max(0, y), behavior: beh }); };
        go("smooth");
        // płynne przewijanie bywa przerwane (np. doładowanie wyników) — po chwili korekta
        setTimeout(function () { if (Math.abs(el.getBoundingClientRect().top - 90) > 30) go("auto"); }, 900);
      })();
    }
    function announce(from, to) {
      try {
        var d = root.querySelector("#gzCDate"), t = root.querySelector("#gzCTime");
        window.dispatchEvent(new CustomEvent("gzmsearch", { detail: { by: !!(to && (root.querySelector("#gzCBy") || {}).value), city: opts.city, from: from, to: to || "", date: (d && d.value) || warsawNow().date, time: (t && t.value) || C.fmt(warsawNow().min) } }));
      } catch (e) {}
    }
    // TODO 199 (notatka 6lqd6n, 11.12, profil autora): pola jak w zakładce Pociąg — jeden rząd pigułek
    // (📅 Dziś ▾ · Odjazd od ▾ 10:06), białe Skąd/Dokąd i szeroki „🔎 Szukaj połączeń”. Pola i ich id bez zmian.
    function chipFormOn() { return true; }   // TODO 199: 11.12 (v10.11): dla wszystkich
    function chipForm(u, dWrap, dIn, tIn) {
      if (!document.getElementById("gzChipCss")) {
        var s = document.createElement("style"); s.id = "gzChipCss";
        s.textContent =
          '.gz .gzc-on .gz-stack #gzCFrom,.gz .gzc-on .gz-stack #gzCTo{padding:14px 54px 14px 14px;border-radius:10px;border:0;background:#fff;color:#102027;font-size:16px}' +
          '.gz .gz-dt.gzc-row{display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 4px}' +
          '.gz .gz-bar label.gzc-chip{display:inline-flex;margin:0;font-size:14px;color:#fff}' +
          '.gz .gzc-chip{position:relative;display:inline-flex;align-items:center;gap:5px;min-height:44px;padding:0 14px;border-radius:22px;border:1px solid var(--line);background:var(--card);color:#fff;font:inherit;font-weight:700;font-size:14px;cursor:pointer;margin:0;white-space:nowrap}' +
          '.gz .gz-dt.gzc-row #gzcDate input{position:absolute!important;inset:0;opacity:0;width:100%!important;height:100%;cursor:pointer;border:0!important;padding:0!important;flex:none;min-width:0}' +
          '.gz #gzcTime{padding:0 6px 0 12px;gap:2px}' +
          '.gz #gzcTime .gzc-by{position:relative;display:inline-flex;align-items:center;gap:4px;padding:0 4px;color:var(--muted)}' +
          '.gz #gzcTime .gzc-by select{position:absolute!important;inset:0;opacity:0;width:100%!important;height:100%;margin:0!important;padding:0!important;cursor:pointer}' +
          '.gz .gz-dt.gzc-row #gzcTime .gzc-t input{background:transparent!important;border:0!important;color:#fff!important;font:inherit;font-weight:800;font-size:15px!important;padding:6px 4px!important;width:auto;min-width:84px;flex:none;color-scheme:dark;cursor:pointer}' +
          '.gz .gzc-on .gzc-gow{flex:1 1 100%;width:100%}' +
          '.gz .gzc-on #gzCGo{width:100%;border:0;border-radius:10px;padding:13px 16px!important;background:var(--blue,#1565c0);color:#fff;font-weight:800;font-size:15px;cursor:pointer}';
        document.head.appendChild(s);
      }
      u.classList.add("gzc-on");
      dWrap.classList.add("gzc-row");
      var dc = document.createElement("label"); dc.className = "gzc-chip"; dc.id = "gzcDate"; dc.innerHTML = "📅 <span></span> ▾";
      dc.appendChild(dIn);
      var tc = document.createElement("span"); tc.className = "gzc-chip"; tc.id = "gzcTime";
      tc.innerHTML = '<span class="gzc-by"><span></span> ▾</span> <span class="gzc-t"></span>';
      var by = u.querySelector("#gzCBy");
      if (by) tc.querySelector(".gzc-by").appendChild(by); else tc.querySelector(".gzc-by").hidden = true;
      tc.querySelector(".gzc-t").appendChild(tIn);
      dWrap.appendChild(dc); dWrap.appendChild(tc);
      var go = u.querySelector("#gzCGo");
      if (go) { go.parentNode.classList.add("gzc-gow"); go.textContent = T("planer.searchBtn", null, "🔎 Szukaj połączeń"); }
      var loc = function () { var l = window.I18n && I18n.getLang ? I18n.getLang() : "pl"; return { pl: "pl-PL", en: "en-GB", de: "de-DE", cs: "cs-CZ", es: "es-ES", uk: "uk-UA" }[l] || "pl-PL"; };
      var refresh = function () {
        var d = dIn.value, t = warsawNow().date, txt;
        if (!d || d === t) txt = T("planer.pv2.today", null, "Dziś");
        else {
          var n = new Date(t + "T12:00:00"); n.setDate(n.getDate() + 1);
          if (d === n.toLocaleDateString("sv-SE")) txt = T("planer.pv2.tomorrow", null, "Jutro");
          else { try { txt = new Date(d + "T12:00:00").toLocaleDateString(loc(), { weekday: "short", day: "numeric", month: "numeric" }); } catch (e) { txt = d; } }
        }
        dc.querySelector("span").textContent = txt;
        if (by) tc.querySelector(".gzc-by>span").textContent = (by.options[by.selectedIndex] || {}).text || "";
      };
      [dIn, tIn].forEach(function (i) {
        if (i === dIn) i.addEventListener("click", function () { if (i.showPicker) { try { i.showPicker(); } catch (e) {} } });   // 15.12: godzinę się wpisuje (jak na tablicy)
        i.addEventListener("change", refresh); i.addEventListener("input", refresh);
      });
      if (by) by.addEventListener("change", refresh);
      refresh(); setInterval(refresh, 2000);   // wartości ustawiane z kodu (Częste, Zapisane) bez zdarzeń
    }
    function clearAll() {
      cState = null; tripOpen = {};
      var r1 = root.querySelector("#gzCRes"), r2 = root.querySelector("#gzBody");
      if (r1) r1.innerHTML = ""; if (r2) r2.innerHTML = "";
    }
    function searchBusy(on) {
      var b = root.querySelector("#gzCGo"); if (!b) return;
      if (on) { b.dataset.lbl = b.dataset.lbl || b.innerHTML; b.innerHTML = "⏳ " + esc(T("gzm.uBusy", null, "Szukam…")); b.disabled = true; }
      else if (b.dataset.lbl) { b.innerHTML = b.dataset.lbl; b.disabled = false; }
    }
    // stacja + puste „Dokąd” → lista odjazdów ze stacji (dawne „Wysiadam z pociągu”)
    function goA(stn, tmin) {
      cfg.stationId = String(stn.id); st.stationId = cfg.stationId; cfg.arr = C.fmt(tmin); cfg.train = null; trainInfo = null; cfg.alighted = false;
      dests[cfg.stationId] = ""; save(DEST, dests); save(LS, st);
      clearAll();
      var sel = root.querySelector("#gzSt"); if (sel) sel.value = cfg.stationId;
      var ar = root.querySelector("#gzArr"); if (ar) ar.value = cfg.arr;
      var di = root.querySelector("#gzDest"); if (di) di.value = "";
      showMore = 0; setMode("A"); load1();
      scrollToFirst(root.querySelector("#gzBody"), ".gz-dep.ok, .gz-dep.tight, .gz-warn, .gz-farbox");
    }
    // ===== Adres → współrzędne (OSM Nominatim, tylko po kliknięciu Szukaj; wyniki zapamiętane na urządzeniu) =====
    var GEO = "gzmGeoCacheV2";
    function looksAddress(txt) { return /\d|,|(^|\s)(ul|al|pl|os)\.|(^|\s)(ulica|ulicy|aleja|alei|plac|osiedle)(\s|$)/i.test(txt); }
    // Nominatim bywa wybredny („ul. Księdza …”, miasto na początku) — próbujemy kilku zapisów, po kolei (max 1 zapytanie/s).
    function geoVariants(txt) {
      var t = String(txt).trim(), out = [t];
      var clean = t.replace(/(^|\s)(ul|al|pl|os)\.\s*/gi, " ").replace(/(^|\s)(ulica|ulicy)\s+/gi, " ")
        .replace(/(^|\s)(księdza|ks\.|świętego|św\.|generała|gen\.|biskupa|bpa|doktora|dr\.?|profesora|prof\.|marszałka|marsz\.|kardynała|kard\.|króla|majora|mjr\.?|pułkownika|płk\.?)\s+/gi, " ")
        .replace(/\s+/g, " ").trim();
      if (clean && clean !== t) out.push(clean);
      var w = clean.replace(/,/g, " ").split(" ").filter(Boolean);
      if (clean.indexOf(",") < 0 && w.length >= 3) {
        out.push(w.slice(2).join(" ") + ", " + w.slice(0, 2).join(" "));   // „Piekary Śląskie Piotra Skargi” → „Piotra Skargi, Piekary Śląskie”
        out.push(w.slice(1).join(" ") + ", " + w[0]);                      // „Bytom Piłsudskiego 5” → „Piłsudskiego 5, Bytom”
      }
      // ulica w dopełniaczu („Dworcowej 3”, „Wolności”) → mianownik („Dworcowa 3”)
      var nom = clean.replace(/([A-Za-zżźćńółęąśŻŹĆŃÓŁĘĄŚ]{3,}?)(owej|skiej|ckiej|nej|iej)(?=[\s,]|$)/g, function (m0, st, en) { return st + ({ owej: "owa", skiej: "ska", ckiej: "cka", nej: "na", iej: "ia" })[en]; });
      var cfOn = true;   // dla wszystkich od v5.56
      if (cfOn && nom !== clean) out.splice(2, 0, nom);
      return out.filter(function (x, i) { return out.indexOf(x) === i; }).slice(0, 5);
    }
    function geoOnce(q) {
      var p = new URLSearchParams({ format: "jsonv2", q: q, addressdetails: "1", countrycodes: "pl", viewbox: CX ? CX.box : mix ? (KD === "mlp/" ? "18.2,50.75,21.5,49.02" : "18.2,50.75,20.6,49.75") : krk ? (KD === "mlp/" ? "18.95,50.6,21.5,49.02" : "19.4,50.4,20.6,49.75") : "18.2,50.75,19.75,49.9", bounded: "1", limit: "1", "accept-language": "pl" });
      return fetch("https://nominatim.openstreetmap.org/search?" + p, { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
    }
    // 8.12: znane miejsca w Krakowie, których nie ma wśród przystanków ZTP („Wawel” trafiał na Os. Podwawelskie). „Rynek” i „Kazimierz” tylko w widoku Kraków.
    var WAW = [50.0540, 19.9354, "Wawel"], RYN = [50.0617, 19.9373, "Rynek Główny"], KAZ = [50.0516, 19.9449, "Kazimierz, Plac Nowy"];
    var POI = gzm || CX ? {} : Object.assign({ "wawel": WAW, "zamek na wawelu": WAW, "rynek glowny": RYN, "sukiennice": RYN, "plac nowy": KAZ }, krk ? { "rynek": RYN, "stare miasto": RYN, "kazimierz": KAZ } : {});
    function poiOf(txt) { var n = normName(txt).replace(/,? *krakow$/, ""); return Object.prototype.hasOwnProperty.call(POI, n) ? POI[n] : null; }
    function geocode(txt) {
      var poi = poiOf(txt); if (poi) return Promise.resolve({ lat: poi[0], lon: poi[1], label: "📍 " + poi[2] + ", Kraków", o: "place/poi" });
      var key = (gzm ? "" : opts.city + "|") + normName(txt), cache = load(GEO, {});
      if (cache[key] && (cache[key].o || looksAddress(txt) || !testOn())) return Promise.resolve(cache[key]);   // 7.12: bez adresu potrzebny rodzaj miejsca
      var vars = geoVariants(txt), i = 0;
      var next = function () {
        if (i >= vars.length) return Promise.resolve(null);
        var q = vars[i++];
        return geoOnce(q).then(function (j) {
          if (!j || !j[0]) return i < vars.length ? new Promise(function (r) { setTimeout(r, 1100); }).then(next) : null;
          var ad = j[0].address || {}, street = [ad.road || ad.pedestrian || ad.square || j[0].name || "", ad.house_number || ""].join(" ").trim(), town = ad.city || ad.town || ad.village || ad.suburb || "";
          var lab = [street, town].filter(Boolean).join(", ") || String(j[0].display_name || txt).split(",").slice(0, 2).join(",");
          var v = { lat: +(+j[0].lat).toFixed(6), lon: +(+j[0].lon).toFixed(6), label: "📍 " + lab, o: (j[0].category || "") + "/" + (j[0].type || "") };
          cache[key] = v; var ks = Object.keys(cache); if (ks.length > 40) delete cache[ks[0]]; save(GEO, cache);
          return v;
        });
      };
      return next();
    }
    function setMode(m) {
      st.dir = m; save(LS, st);
      root.querySelectorAll("#gzModes [data-mode]").forEach(function (x) { x.classList.toggle("on", x.dataset.mode === m); });
      var A = root.querySelector("#gzA"), B = root.querySelector("#gzB"), Cc = root.querySelector("#gzC"); if (A) A.hidden = m !== "A"; if (B) B.hidden = m !== "B"; if (Cc) Cc.hidden = m !== "C";
      if (m === "C") Promise.all([getFeeders(), getEgress()]).then(function (r) {
        var dl = root.querySelector("#gzCList"); if (!dl || dl.childElementCount) return;
        var all = new Set(Object.keys(r[0]).concat(Object.keys(r[1])));
        (index.stations || []).forEach(function (x) { all.add(x.n); });
        dl.innerHTML = Array.from(all).sort(function (x, y) { return x.localeCompare(y, "pl"); }).map(function (k) { return '<option value="' + esc(k) + '">'; }).join("");
      }).catch(function () {});
      if (m === "B") getFeeders().then(function (fz) {
        var dl = root.querySelector("#gzFromList");
        if (dl && !dl.childElementCount) dl.innerHTML = Object.keys(fz).sort(function (x, y) { return x.localeCompare(y, "pl"); }).map(function (k) { return '<option value="' + esc(k) + '">'; }).join("");
      }).catch(function () {});
    }
    function searchB() {
      var res = root.querySelector("#gzBRes"), from = root.querySelector("#gzFrom").value.trim(), to = root.querySelector("#gzTo").value.trim();
      var tmin = C.hm(root.querySelector("#gzFromT").value) || Math.floor(warsawNow().min);
      st.bFrom = from; st.bTo = to; save(LS, st);
      if (!from || !to) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.bNeed", null, "Wpisz przystanek startowy i stację docelową.")) + "</div>"; return; }
      res.innerHTML = '<div class="gz-empty">' + esc(T("gzm.bSearching", null, "Szukam przejazdu i pociągów…")) + "</div>";
      getFeeders().then(function (fz) {
        var names = Object.keys(fz).filter(function (k) { return normName(k) === normName(from); });
        if (!names.length) names = Object.keys(fz).filter(function (k) { return normName(k).indexOf(normName(from)) >= 0; });
        if (!names.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.bNoFrom", { d: from }, "Nie znam przystanku „{d}” albo z niego nic nie dojeżdża pod stację kolejową.")) + "</div>"; return; }
        // stacje przesiadkowe: najkrótsza jazda z przystanku, najwyżej 2 (= najwyżej 2 zapytania do PLK)
        var cand = new Map();
        names.forEach(function (n) { (fz[n] || []).forEach(function (e) { if (!cand.has(e[0]) || cand.get(e[0]) > e[1]) cand.set(e[0], e[1]); }); });
        var toN = normName(to);
        var ids = Array.from(cand.entries()).sort(function (x, y) { return x[1] - y[1]; }).map(function (e) { return e[0]; })
          .filter(function (id) { var sx = index.stations.find(function (x) { return x.id === id; }); return sx && normName(sx.n) !== toN; }).slice(0, 2);
        if (!ids.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.bNoStation", null, "Z tego przystanku nie dojedziesz bez przesiadki pod żadną stację kolejową.")) + "</div>"; return; }
        var date = warsawNow().date;
        return getRt().then(function () {
          return Promise.all(ids.map(function (id) {
            var sx = index.stations.find(function (x) { return x.id === id; });
            return getArr(id).then(function (af) {
              var rides = C.ridesToStation({ arrFile: af, origin: names, date: date, fromMin: tmin, maxMin: 120, rt: rt });
              if (!rides.length) return null;
              var q = new URLSearchParams({ from: sx.n, to: to, date: date, time: C.fmt(rides[0].platform), transferMinutes: "3" });
              return plannerFetch(q).then(function (pl) {
                var its = (pl && pl.itineraries) || [];
                var trains = its.map(function (it) {
                  var dep = C.hm(it.departureTime), arr = C.hm(it.arrivalTime);
                  if (dep < tmin - 60) dep += 1440;
                  if (arr < dep % 1440 || it.arrivalNextDay) arr += 1440;
                  return { dep: dep, arr: arr, it: it, station: sx };
                });
                return { station: sx, rides: rides, trains: trains, dest: (pl && pl.resolvedTo && pl.resolvedTo.name) || to };
              });
            }).catch(function () { return null; });
          }));
        }).then(function (parts) {
          bState = { parts: parts.filter(Boolean), names: names, tmin: tmin, date: date };
          renderB();
        });
      }).catch(function () { res.innerHTML = '<div class="gz-warn">' + esc(noDataTxt()) + "</div>"; });
    }
    function renderB() {
      var res = root.querySelector("#gzBRes"); if (!res || !bState) return;
      var all = [];
      bState.parts.forEach(function (p) {
        // na żywo: przelicz przejazdy GZM bez ponownego pytania PLK
        var rides = C.ridesToStation({ arrFile: arrFiles[p.station.id], origin: bState.names, date: bState.date, fromMin: bState.tmin, maxMin: 120, rt: rt });
        C.matchTrains(rides, p.trains, 3).forEach(function (m) { all.push(Object.assign(m, { part: p })); });
      });
      all.sort(function (a, b) { return a.train.arr - b.train.arr || a.train.dep - b.train.dep; });
      var seen = new Set();
      all = all.filter(function (m) { var k = m.train.it.departureTime + "|" + m.train.it.arrivalTime + "|" + m.part.station.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
      if (!all.length) { res.innerHTML = '<div class="gz-empty">' + esc(T("gzm.bNone", null, "Nie znalazłem pociągu, na który zdążysz z tego przystanku w ciągu 2 godzin.")) + "</div>"; return; }
      var liveTxt = '<div class="gz-live ' + (rtOk ? "on" : "off nl312") + '" style="margin:4px 2px">' + (rtOk ? "● " + esc(T("gzm.liveOn", null, "na żywo")) : "○ " + esc(T("gzm.liveOff", null, "dane na żywo niedostępne — pokazuję rozkład, opóźnienia nieznane"))) + "</div>";
      res.innerHTML = liveTxt + all.map(function (m) {
        var it = m.train.it, L = m.latest;
        var legs = (it.legs || []).map(function (l) { return esc(((l.train && l.train.category) || "") + " " + ((l.train && l.train.number) || "")); }).join(" + ");
        var via = (it.legs || []).length > 1 ? " · " + esc(T("gzm.bVia", { s: it.legs.slice(0, -1).map(function (l) { return l.alight.stationName; }).join(", ") }, "przez {s}")) : "";
        var rideRow = function (r) {
          return '<div class="gz-stop" style="white-space:normal;margin-top:3px">' + (r.status === "ok" ? "🟢" : "🟡") + " <b>" + C.fmt(r.dep) + "</b> " + TYPE_ICON[r.type] + " <b>" + esc(r.line) + "</b> " + esc(r.from) + " → " + esc(r.stop.n) + " " + C.fmt(r.arrStop) + " · 🚶 " + r.walk + " min · " + esc(T("gzm.bSlack", { n: r.slack }, "zapas {n} min")) + (r.live ? (r.delay ? " · " + (r.delay > 0 ? "+" : "") + r.delay + " min" : " · " + esc(T("gzm.live", null, "na żywo"))) : "") + "</div>";
        };
        return '<div class="gz-dep ' + (L && L.status === "ok" ? "ok" : "tight") + '" style="grid-template-columns:minmax(0,1fr) auto">' +
          '<div class="gz-main"><div class="gz-dir" style="white-space:normal">🚆 ' + esc(it.departureTime) + " " + esc((it.legs && it.legs[0] && it.legs[0].board && it.legs[0].board.stationName) || m.part.station.n) + " → " + esc(it.arrivalTime) + " " + esc(m.part.dest) + "</div>" +
          '<div class="gz-stop" style="white-space:normal">' + legs + via + "</div>" +
          (L ? '<div class="gz-stop" style="white-space:normal;color:#fff;margin-top:5px">⏰ ' + esc(T("gzm.bLatest", { t: C.fmt(L.dep), l: L.line, s: L.from }, "najpóźniej wyjdź: {t} — {l} z {s}")) + "</div>" : "") +
          m.rides.map(rideRow).join("") + "</div>" +
          '<div class="gz-right"><div class="gz-t">' + esc(it.arrivalTime) + '</div><div class="gz-in">' + esc(T("gzm.bArrive", null, "na miejscu")) + "</div></div></div>";
      }).join("") + '<div class="gz-sub" style="margin:6px 2px">' + esc(T("gzm.bNote", null, "Pociągi z planera PLK. Dojście z przystanku na peron wg mapy, liczone ostrożnie (najdalszy peron).")) + "</div>";
    }

    // ===== Tryb C: cała podróż (przystanek/stacja → przystanek/stacja) =====
    var egressIx = null, depFiles = {}, cState = null, netP = {};
    // cała sieć GZM na dzień (≈ 300 KB po kompresji) — raz na dzień, przygotowana do wyszukiwania
    function getNet(date) {
      if (!window.GzmRaptor) return Promise.reject(new Error("raptor"));
      if (!netP[date]) netP[date] = getJson("network/" + date + ".json", "net", function (a, b) { return mixNet(a, b, CX && CX.n); }).then(function (j) { var pn = GzmRaptor.prepare(j); pn._stay = testOn(); /* TODO 164 */ return pn; });
      return netP[date];
    }
    // 7.12 (zgłoszenie „Pętla Brynowska”): potoczna nazwa przystanku, której nie ma w rozkładzie ZTM. Mapa zna takie miejsce jako przystanek,
    // pętlę albo dworzec → bierzemy najbliższy przystanek GZM (do 300 m) zamiast punktu na mapie. Adresy i inne miejsca bez zmian.
    var stopAlias = {};
    function aliasStop(net, txt, g) {
      if (!testOn() || !(/^(public_transport|railway)[/]|[/](bus_stop|bus_station|tram_stop|platform)$/.test(g.o || "") || /(^| )(petla|przystanek|dworzec|centrum przesiadkowe)( |$)/.test(normName(txt)))) return false;
      var b = -1, bd = 300;
      for (var i = 0; i < net.n; i++) { var d = havM(g.lat, g.lon, net.lat[i], net.lon[i]); if (d <= bd) { bd = d; b = i; } }
      if (b < 0) return false;
      stopAlias[normName(txt)] = net.name[b]; return true;
    }
    function aliasNote(S) {
      return ["#gzCFrom", "#gzCTo"].map(function (q) { var e = root.querySelector(q), v = e ? e.value.trim() : "", a = stopAlias[normName(v)]; return a && ((q === "#gzCFrom" ? S.fN : S.tN) || [])[0] === a ? '<div class="gz-sub" style="margin:4px 2px">🚏 ' + esc(T("gzm.aliasStop", { a: v, b: a }, "„{a}” to w rozkładzie ZTM przystanek „{b}”.")) + "</div>" : ""; }).join("");
    }
    function netNames(net, txt) {
      var n = normName(txt), keys = Object.keys(net.byName);
      var ex = keys.filter(function (k) { return normName(k) === n; });
      if (!ex.length && poiOf(txt)) return ex;
      if (!ex.length) ex = keys.filter(function (k) { return normName(k).indexOf(n) >= 0; });
      if (ex.length || !testOn()) return ex;
      if (stopAlias[n] && net.byName[stopAlias[n]]) return [stopAlias[n]];
      // 7.12: te same słowa w innej kolejności („Centrum Przesiadkowe Brynów”)
      var w = n.split(/[ ,]+/).filter(Boolean);
      return w.length < 2 ? [] : keys.filter(function (k) { var kw = normName(k).split(/[ ,]+/); return w.every(function (x) { return kw.indexOf(x) >= 0; }); });
    }
    function getEgress() {
      if (egressIx) return Promise.resolve(egressIx);
      return getJson("egress.json", "egress", joinStops).then(function (j) { egressIx = j.stops || {}; return egressIx; });
    }
    function getDep(id) {
      if (depFiles[id]) return Promise.resolve(depFiles[id]);
      return dfetch(dataUrl("stations/" + id + ".json")).then(function (r) { if (!r.ok) throw new Error("dep"); return r.json(); }).then(function (j) { depFiles[id] = j; return j; });
    }
    function stationByName(name) { var n = normName(name); return (index.stations || []).find(function (x) { return normName(x.n) === n; }) || extSt[n] || null; }
    // TODO 81 (profil autora): każda stacja PKP PLK — spoza GZM bez przystanków komunikacji (s: []), tylko pociąg na tym końcu
    var extSt = {}, extQ = {};
    function plkStations(q) {
      q = String(q || "").trim(); if (q.length < 2) return Promise.resolve([]);
      var k = normName(q);
      if (!extQ[k]) extQ[k] = fetch("/api/dictionaries/stations?search=" + encodeURIComponent(q) + "&pageSize=12", { headers: { Accept: "application/json" } })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          var a = (j && (j.stations || j.data || j.items)) || (Array.isArray(j) ? j : []);
          var b = a.map(function (x) { return { id: x.id || x.stationId, n: x.name || x.stationName, lat: +x.latitude || +x.lat || null, lon: +x.longitude || +x.lon || null }; });
          // TODO 292 (19.12): stacje za granicą (Ostrava Hlavni Nadrazi, Olomouc Hlavni Nadrazi…) PLK podaje bez współrzędnych —
          // bierzemy je z rozkładu CZ/SK/DE (zagranica.js, stacje powiązane z numerem PLK)
          var Z = window.Zagranica, miss = b.filter(function (x) { return x.n && x.id && !(x.lat && x.lon); });
          return (Z && Z.find && miss.length ? Promise.all(miss.map(function (x) { return Z.find(String(x.id), true).then(function (z) { if (z && z.lat && z.lon) { x.lat = z.lat; x.lon = z.lon; } }, function () {}); })) : Promise.resolve()).then(function () { return b; });
        }).then(function (b) {
          var out = b.filter(function (x) { return x.n && x.lat && x.lon; })
            .map(function (x) { var nn = normName(x.n); if (!(index.stations || []).some(function (y) { return normName(y.n) === nn; })) extSt[nn] = { id: "plk" + x.id, plkId: x.id, n: x.n, lat: x.lat, lon: x.lon, s: [], ext: true }; return x; });
          return zgStations(q, b).then(function () { return out; });
        }).catch(function () { delete extQ[k]; return []; });
      return extQ[k];
    }
    // TODO 292 B (19.12): stacje z rozkładu CZ/SK/DE, których PLK nie zna (Frýdek-Místek, Opava východ…) — koniec podróży „tylko pociąg”,
    // część kolejową liczy zagranica.js (stacja graniczna + rozkład CZ/SK). Stacje znane PLK idą jak dotąd przez słownik PLK.
    // Bez nadpisywania: nazwa z PLK / GZM ma pierwszeństwo (Rybnik ≠ Rybník).
    function zgStations(q, plk) {
      var Z = window.Zagranica; if (!Z || !Z.suggest || !Z.on || !Z.on()) return Promise.resolve();
      var taken = {}; (plk || []).forEach(function (x) { if (x.n) taken[normName(x.n)] = 1; });
      return Z.suggest(q, 6).then(function (z) {
        return Promise.all(z.map(function (x) { return Z.find(x.id).then(function (o) {
          if (!o || !o.lat || !o.lon) return;
          var nn = normName(o.name); if (taken[nn] || extSt[nn] || (index.stations || []).some(function (y) { return normName(y.n) === nn; })) return;
          // 19.12 (zgłoszenie 20:02, „Přerov”): stacja znana PLK pod nazwą bez znaków („Prerov”) — wyszukiwarka PLK nie znajduje „Přerov”.
          // Wpisaną po czesku bierzemy jako stację PLK (pociągi z planera PLK), pod nazwą z PLK.
          if (o.plk) { if (!taken[normName(o.plkName)]) extSt[nn] = { id: "plk" + o.plk, plkId: o.plk, flag: x.flag || "", n: o.plkName || o.name, lat: o.lat, lon: o.lon, s: [], ext: true }; return; }
          extSt[nn] = { id: o.id, zgId: o.id, zg: true, flag: x.flag || "", n: o.name, lat: o.lat, lon: o.lon, s: [], ext: true };
        }, function () {}); }));
      }, function () {});
    }
    // część kolejowa podróży: wyszukiwarka PLK, a gdy jeden koniec to stacja z rozkładu CZ/SK/DE — zagranica.js
    function railFetch(q, a, e) {
      if (!(a && a.zg) && !(e && e.zg)) return plannerFetch(q);
      var o = { from: a.n, fromId: a.zg ? a.zgId : (a.plkId ? String(a.plkId) : ""), to: e.n, toId: e.zg ? e.zgId : (e.plkId ? String(e.plkId) : ""), date: q.get("date"), time: q.get("time"), transferMinutes: q.get("transferMinutes") || "3" };
      if (q.get("arrive")) o.arrive = q.get("arrive");
      return window.Zagranica.plan(o);
    }
    // 19.12 (zgłoszenie Štramberk → Pniowiec Gospoda): ostatni pociąg jedzie dalej do innej stacji, z której też liczymy dojazd
    // (S9 z Miasteczka Śląskiego Centrum dalej do Tarnowskich Gór) — dokładamy wariant „zostań w pociągu” do tamtej stacji.
    // Gorszy wariant (wysiadka wcześniej + autobus na tę samą stację) odpada potem przy dominacji (więcej przejazdów).
    function stayOn(parts) {
      parts.forEach(function (p) {
        (p.its || []).forEach(function (it) {
          var L = it.legs && it.legs[it.legs.length - 1]; if (!L || !Array.isArray(L.after)) return;
          parts.forEach(function (q) {
            if (q === p || q.cb.a.st.id !== p.cb.a.st.id || q.cb.e.st.id === p.cb.e.st.id) return;
            var en = normName(q.cb.e.st.n), hit = null;
            L.after.forEach(function (a) { if (!hit && normName(a[1]) === en) hit = a; });
            if (!hit) return;
            var nums = it.legs.map(function (l) { return l.train && l.train.number; }).join(">");
            if ((q.its || []).some(function (x) { return x.legs.map(function (l) { return l.train && l.train.number; }).join(">") === nums; })) return;
            var c = JSON.parse(JSON.stringify(it)), cl = c.legs[c.legs.length - 1];
            cl.alight = { stationId: hit[0], stationName: hit[1], time: hit[2], nextDay: !!(L.alight && L.alight.nextDay) || C.hm(hit[2]) < C.hm(L.alight.time) };
            cl.after = null; cl.stayOn = true;
            c.arrivalTime = hit[2]; c.arrivalNextDay = cl.alight.nextDay || !!it.arrivalNextDay;
            var d0 = C.hm(c.departureTime), a0 = C.hm(hit[2]) + (c.arrivalNextDay ? 1440 : 0); if (d0 != null && a0 != null) c.durationMinutes = a0 - d0;
            q.its = (q.its || []).concat([c]).sort(function (x, y) { return C.hm(x.departureTime) - C.hm(y.departureTime) || C.hm(x.arrivalTime) - C.hm(y.arrivalTime); });
          });
        });
      });
    }
    // przed wyszukiwaniem: nazwy wpisane ręcznie (bez wyboru z listy) — sprawdzić w słowniku PLK
    function ensureExt(names) {
      if (!authorOn()) return Promise.resolve();
      return Promise.all(names.filter(function (t) { return t && !placeKey(t) && !stationByName(t); }).map(plkStations)).then(function () {}, function () {});
    }
    // przystanek (dokładna nazwa albo fragment) → lista nazw ze słownika
    function stopNames(dict, txt) {
      var keys = Object.keys(dict), n = normName(txt);
      var ex = keys.filter(function (k) { return normName(k) === n; });
      return ex.length ? ex : keys.filter(function (k) { return normName(k).indexOf(n) >= 0; });
    }
    function topStations(dict, names, k) {
      var m = new Map();
      names.forEach(function (nm) { (dict[nm] || []).forEach(function (e) { if (!m.has(e[0]) || m.get(e[0]) > e[1]) m.set(e[0], e[1]); }); });
      return Array.from(m.entries()).sort(function (a, b) { return a[1] - b[1]; }).slice(0, k).map(function (e) { return { st: (index.stations || []).find(function (x) { return x.id === e[0]; }), ride: e[1] }; }).filter(function (x) { return x.st; });
    }
    // ===== Jedno wyszukiwanie pociąg + GZM (cała sieć) =====
    // ===== Moje miejsca: 🏠 Dom, 🏢 Praca, 📍 Moja lokalizacja (TEST — tylko profil autora) =====
    var PLACES = "gzmPlacesV1";
    function placesOn() { return true; }   // 🏠 Dom / 🏢 Praca / 📍 — dla wszystkich od v5.25
    var PL_TOK = { dom: "🏠 " + T("gzm.pDom", null, "Dom"), praca: "🏢 " + T("gzm.pPraca", null, "Praca"), gps: "📍 " + T("gzm.pGps", null, "Moja lokalizacja") };
    function placeKey(txt) {
      if (!placesOn()) return null;
      var n = normName(txt).replace(/^[^a-z0-9]+/, "");
      if (n === normName(T("gzm.pDom", null, "Dom")) || n === "dom") return "dom";
      if (n === normName(T("gzm.pPraca", null, "Praca")) || n === "praca") return "praca";
      if (n === normName(T("gzm.pGps", null, "Moja lokalizacja")) || n === "moja lokalizacja" || n === "tu jestem") return "gps";
      return null;
    }
    // Najpierw dokładny GPS (10 s), a gdy nie zdąży lub nie ma sygnału — lokalizacja przybliżona z sieci/Wi-Fi (8 s).
    // Błąd niesie przyczynę: gps:none / gps:denied / gps:unavail / gps:timeout (komunikat w gpsErrHtml).
    function gpsTry(high, ms, maxAge) {
      return new Promise(function (res, rej) {
        navigator.geolocation.getCurrentPosition(function (p) { res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, approx: !high }); }, rej, { enableHighAccuracy: high, timeout: ms, maximumAge: maxAge });
      });
    }
    function gpsNow() {
      if (!navigator.geolocation) return Promise.reject(new Error("gps:none"));
      var fail = function (e) { return new Error(e && e.code === 1 ? "gps:denied" : e && e.code === 3 ? "gps:timeout" : "gps:unavail"); };
      return gpsTry(true, 10000, 30000).catch(function (e) {
        if (e && e.code === 1) throw fail(e);
        return gpsTry(false, 8000, 120000).catch(function (e2) { throw fail(e2); });
      });
    }
    function gpsErrHtml(m) {
      var why = String(m || "").split(":")[1];
      var txt = why === "denied" ? T("gzm.pGpsDenied", null, "Przeglądarka nie ma zgody na lokalizację. Włącz ją w ustawieniach tej strony i spróbuj ponownie.") :
        why === "timeout" ? T("gzm.pGpsTimeout", null, "Telefon nie zdążył ustalić położenia. Spróbuj ponownie albo wpisz przystanek.") :
        why === "none" ? T("gzm.pGpsNone", null, "Ta przeglądarka nie udostępnia lokalizacji. Wpisz przystanek albo adres.") :
        why === "unavail" ? T("gzm.pGpsUnavail", null, "Telefon nie podał położenia. Sprawdź, czy lokalizacja jest włączona, albo wpisz przystanek.") :
        T("gzm.pGpsErr", null, "Nie udało się odczytać lokalizacji GPS (zgoda w przeglądarce?).");
      return '<div class="gz-warn">' + esc(txt) + (why === "none" ? "" : '<div style="margin-top:8px"><button type="button" class="gz-btn" data-gpsretry="1">' + esc(T("gzm.pGpsRetry", null, "🔄 Spróbuj ponownie")) + "</button></div>") + "</div>";
    }
    root.addEventListener("click", function (ev) {
      if (!ev.target.closest("[data-gpsretry]")) return;
      var go = root.querySelector("#gzCGo"); if (go) go.click();
    });
    // Miejsce dalej niż 900 m od przystanku i stacji (TODO 51): zamiast ślepej uliczki — najbliższe stacje PLK i przystanki GZM
    // z odległością w linii prostej; wybór wpisuje je w pole i od razu szuka.
    function farPlace(res, net, pl, sel) {
      var isFrom = sel === "#gzCFrom";
      res.innerHTML = '<div class="gz-sub" style="margin:6px 2px">' + esc(T(isFrom ? "near.farFrom" : "near.farTo", null, isFrom ? "Najbliższa stacja albo przystanek jest dalej niż ok. 900 m pieszo. Wybierz, skąd jedziesz:" : "Najbliższa stacja albo przystanek jest dalej niż ok. 900 m pieszo. Wybierz, dokąd jedziesz:")) + '</div><div class="gz-near"></div>';
      if (!window.NearestStations || pl.lat == null) return;
      var best = {};
      for (var i = 0; i < net.n; i++) { var d = NearestStations.km(pl.lat, pl.lon, net.lat[i], net.lon[i]); if (d <= 5 && (!best[net.name[i]] || d < best[net.name[i]])) best[net.name[i]] = d; }
      var extra = Object.keys(best).map(function (n) { return { name: n, km: best[n], kind: "stop" }; }).sort(function (a, b) { return a.km - b.km; }).slice(0, 3);
      // jak w planerze: po wyborze tej strony, gdy druga („Dokąd”/„Skąd”) jest pusta albo to też „Moja lokalizacja”, pytamy i o nią
      var box = res.querySelector(".gz-near"), asked = false;
      function set(q, name) { var inp = root.querySelector(q); if (!inp) return; inp.value = name; try { inp.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {} }
      function step(q, title) {
        NearestStations.render(box, { lat: pl.lat, lon: pl.lon, extra: extra, title: title, onPick: function (s) {
          set(q, s.name);
          var otherQ = q === "#gzCFrom" ? "#gzCTo" : "#gzCFrom", other = root.querySelector(otherQ), ov = other ? other.value.trim() : "";
          if (!asked && (!ov || placeKey(ov) === "gps")) { asked = true; step(otherQ, T(otherQ === "#gzCTo" ? "near.pickTo" : "near.pickFrom", null, otherQ === "#gzCTo" ? "Teraz wybierz stację „Dokąd” (albo wpisz ją sam)" : "Wybierz stację „Skąd”")); return; }
          var go = root.querySelector("#gzCGo"); if (go) go.click();
        } });
      }
      step(sel, " ");
    }
    // 7.12 (TODO 160, 162, 164) — profil autora, dla wszystkich od 7.12 17:00 (decyzja autora)
    function testOn() { if (Date.now()>=Date.parse('2026-12-07T17:00:00+01:00')) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
    // TODO 160: „Osiedle Wieczorka Szkoła”, „… Plac Wolności”, „… 3 Maja” wyglądają jak adres, a to nazwy przystanków — dokładna nazwa
    // przystanku ma pierwszeństwo przed wyszukiwarką adresów (inaczej celem była najbliższa ulica, np. „Jana Pawła II”).
    function resolvePlace(txt) {
      if (!testOn() || placeKey(txt) || stationByName(txt) || !looksAddress(txt)) return resolvePlace0(txt);
      var n = normName(txt);
      return getNet(warsawNow().date).then(function (net) { return Object.keys(net.byName).some(function (x) { return normName(x) === n; }); }, function () { return false; })
        .then(function (isStop) { return isStop ? null : resolvePlace0(txt); });
    }
    // TODO 162: przygaszone tylko przystanki już obsłużone. Numer przystanku z ZTM (cur) bywa kilka przystanków przed pojazdem, więc
    // przy świeżej pozycji GPS (do 3 min) granicą jest przystanek przy pojeździe; stara albo odległa (> 8 przystanków) pozycja — jak dotąd.
    function pastBound(cur, near, at) {
      if (!testOn() || cur == null || !(near >= 0) || !at || Date.now() / 1000 - at > 180 || Math.abs(near - cur) > 8) return cur;
      return near;
    }
    function resolvePlace0(txt) {
      var k = placeKey(txt);
      if (!k && uniOn() && !stationByName(txt) && looksAddress(txt)) return geocode(txt).then(function (g) {
        if (!g) throw new Error("addr:" + txt);
        return { key: "addr", label: g.label, lat: g.lat, lon: g.lon, far: true };
      });
      // nie stacja, nie przystanek, nie moje miejsce → spróbuj jeszcze jako adres (zanim powiemy „nie znam”)
      if (!k && uniOn() && !stationByName(txt)) return getNet(warsawNow().date).then(function (net) {
        if (netNames(net, txt).length) return null;
        return geocode(txt).then(function (g) { return g && !aliasStop(net, txt, g) ? { key: "addr", label: g.label, lat: g.lat, lon: g.lon, far: true } : null; });
      }, function () { return null; });
      if (!k) return Promise.resolve(null);
      if (k === "gps") return gpsNow().then(function (g) {
        var o = { key: k, label: PL_TOK.gps + (g.approx ? " (" + T("gzm.pGpsApprox", null, "przybliżona") + ")" : ""), lat: g.lat, lon: g.lon, acc: g.acc != null ? Math.round(g.acc) : null };
        // TODO 73 (profil autora): jesteś przy 🏠 Domu / 🏢 Pracy — liczymy z Twoich czasów dojścia zapisanych przy tym miejscu
        if (authorOn() && !(o.acc > 150)) { var P = load(PLACES, {}); ["praca", "dom"].some(function (pk) { var x = P[pk]; if (x && x.walks && havM(o.lat, o.lon, x.lat, x.lon) <= 150) { o.walks = x.walks; o.nearPlace = pk; return true; } return false; }); }
        return o;
      });
      var pl = load(PLACES, {})[k];
      if (!pl) return Promise.reject(new Error("unset:" + k));
      return Promise.resolve({ key: k, label: PL_TOK[k], lat: pl.lat, lon: pl.lon, walks: pl.walks || null });
    }
    // Profil: każde miejsce to osobny klucz (zmiana jednego nie nadpisuje drugiego); null = usunięte.
    var PL_PROF = { dom: "gzmPlaceDom", praca: "gzmPlacePraca" };
    function profOn() { return !!(window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()); }
    function putPlace(k, v) {
      var P = load(PLACES, {}); if (v) P[k] = v; else delete P[k]; save(PLACES, P);
      if (profOn()) { var patch = {}; patch[PL_PROF[k]] = v || null; ProfileSync.push(patch); }
    }
    // Odczyt z profilu → to urządzenie. Miejsca ustawione tu przed zapisem w profilu
    // (klucza jeszcze nie ma) wysyłamy raz, żeby nie przepadły.
    function syncPlaces() {
      if (!profOn() || !ProfileSync.pull) return Promise.resolve(false);
      return ProfileSync.pull().then(function (d) {
        if (!d) return false;
        applyProfileModes(d);
        var P = load(PLACES, {}), up = {}, ch = false;
        Object.keys(PL_PROF).forEach(function (k) {
          var v = d[PL_PROF[k]];
          if (v === undefined) { if (P[k]) up[PL_PROF[k]] = P[k]; }
          else if (!v || typeof v.lat !== "number" || typeof v.lon !== "number") { if (P[k]) { delete P[k]; ch = true; } }
          else if (JSON.stringify(P[k] || null) !== JSON.stringify(v)) { P[k] = v; ch = true; }
        });
        if (ch) save(PLACES, P);
        if (Object.keys(up).length) ProfileSync.push(up);
        return ch;
      }).catch(function () { return false; });
    }
    // ---------- środki transportu (filtr wyszukiwania) — TEST: tylko profil autora ----------
    var MODES_LS = "gzmModesV1", MODE_KIND = { 0: "tram", 3: "bus", 11: "trolley" };
    function modesOn() { return true; }   // filtry, tempo, bez schodów, przejścia — dla wszystkich od v5.56
    function modes() { var m = { train: true, bus: true, tram: true, trolley: true }; if (!modesOn()) return m; var v = load(MODES_LS, null); if (v && typeof v === "object") Object.keys(m).forEach(function (k) { if (v[k] === false) m[k] = false; }); if (v && typeof v.bike === "boolean") m.bike = v.bike; /* TODO 158 B: tylko jawny wybór */ return m; }
    var WP_LS = "gzmWalkPrefsV1", PACE = { fast: 0.8, normal: 1, slow: 1.3 };
    function walkPrefs() { var d = { pace: "normal", noStairs: false, walkMax: WALK_MAX }; if (!modesOn()) return d; var v = load(WP_LS, null); if (v && typeof v === "object") { if (PACE[v.pace]) d.pace = v.pace; d.noStairs = !!v.noStairs; if (WALK_OPTS.indexOf(v.walkMax) >= 0) d.walkMax = v.walkMax; } return d; }
    // TODO 324 (25.12, najpierw profil autora): dojście pieszo zamiast przesiadki; najdłuższe dojście w Moich preferencjach (0 = wyłączone)
    var WALK_MAX = 15, WALK_OPTS = [0, 10, 15, 20, 30], ROAD_LS = "gzWalkRoad", roadBusy = false, roadAt = 0, roadBad = {};
    function walkShortOn() { return true; }   // TODO 324: od 25.12 dla wszystkich
    // droga po OpenStreetMap między dwoma przystankami (ten sam serwer co mapka dojścia) — wysyłamy tylko położenie przystanków
    function roadKey(net, a, b) { var f = function (s) { return net.lon[s].toFixed(5) + "," + net.lat[s].toFixed(5); }; return f(a) + ";" + f(b); }
    // warianty dla jednej listy podróży (surowych, bez dojść z adresu); drogę po OSM dociągam tylko dla pokazanych wariantów
    function walkVars(S, raw, q) {
      var max = walkPrefs().walkMax;
      if (!walkShortOn() || !max || !raw || !raw.length) return [];
      var net = S.net, cache = load(ROAD_LS, {}) || {}, need = {}, ask = [];
      var pt = function (p) { var w = p && placePt(p); return w && isFinite(w.lat) && isFinite(w.lon) ? { lat: w.lat, lon: w.lon, label: p.label } : null; };
      var list = GzmRaptor.walkVariants(net, raw, { startAt: q.startAt, dep: q.dep, dest: q.dest, toPt: pt(q.toPlace), maxWalk: max, pace: paceF(),
        min: function (a, b) { var k = roadKey(net, a, b), m = cache[k]; if (m != null) return Math.max(1, Math.ceil(m * paceF() / 72)); need[k] = 1; return null; } });
      list.forEach(function (v) { v.legs.forEach(function (l) { if (l.type === "walk" && l.road === false && typeof l.from === "number" && need[roadKey(net, l.from, l.to)]) ask.push(roadKey(net, l.from, l.to)); }); });
      if (ask.length) roadFetch(S, ask[0]);
      return list;
    }
    function roadFetch(S, key) {
      if (roadBusy || roadBad[key]) return;
      roadBusy = true;
      setTimeout(function () {
        roadAt = Date.now();
        var fail = function () { roadBusy = false; roadBad[key] = 1; };   // serwer tras nie odpowiada — zostaje szacunek
        fetch("https://routing.openstreetmap.de/routed-foot/route/v1/driving/" + key + "?overview=false").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          var m = j && j.code === "Ok" && j.routes && j.routes[0] && j.routes[0].distance;
          if (!isFinite(m)) return fail();
          roadBusy = false;
          var c = load(ROAD_LS, {}) || {}; if (Object.keys(c).length > 200) c = {}; c[key] = Math.round(m); save(ROAD_LS, c);
          if (cState === S) { S.roadV = (S.roadV || 0) + 1; rerender(); }
        }).catch(fail);
      }, Math.max(0, 1100 - (Date.now() - roadAt)));
    }
    var walkWhy = function () { return T("gzm.vWalkWhy", null, "Pieszo zamiast przesiadki"); };
    var rawCopy = function (jn) { return Object.assign({}, jn, { legs: jn.legs.slice() }); };
    function walkInstead(S) {
      if (!S.netRaw || !S.netO) return [];
      var o = S.netO, net = S.net, fP = S.netFP, tP = S.netTP, startAt = {}, dest = {};
      if (o.fromStops) o.fromStops.forEach(function (x) { startAt[x.s] = x.t; });
      else (o.from || []).forEach(function (nm) { (net.byName[nm] || []).forEach(function (s) { startAt[s] = o.dep; }); });
      if (o.toStops) o.toStops.forEach(function (x) { dest[x.s] = x.walk || 0; });
      else (o.to || []).forEach(function (nm) { (net.byName[nm] || []).forEach(function (s) { dest[s] = 0; }); });
      var list = walkVars(S, S.netRaw, { startAt: startAt, dep: o.dep, dest: dest, toPlace: S.toPlace ? tP : null });
      if (S.by != null) list = list.filter(function (v) { return v.arrTotal <= S.by; });
      return list.map(function (v) { var jn = withPlaceWalks(v, fP, tP); jn._why = walkWhy(); return jn; });
    }
    // TODO 324: to samo w wynikach „pociąg + komunikacja” — dojazd na peron (c.acc) i dalej ze stacji (c.egr)
    function walkAcc(S, c, dep) {
      var w = c.accW; if (!w) return;
      var add = walkVars(S, w.raw, { startAt: w.startAt, dep: w.dep, dest: w.dest }).filter(function (v) { return v.arrTotal + C.OK_SLACK <= dep; })
        .map(function (v) { var jn = withPlaceWalks(v, S.fromPlace, null); jn._why = walkWhy(); var last = jn.legs[jn.legs.length - 1], plat = jn.arr + (w.dest[last.to] != null ? w.dest[last.to] : 3); return { jn: jn, plat: plat, slack: dep - plat, status: "ok" }; });
      var lv = function (x) { var l = x.jn.legs; return x.jn.leave != null ? x.jn.leave : l[0].type === "walk" ? x.jn.dep - l[0].min : x.jn.dep; };
      c.acc = add.length ? w.base.concat(add).sort(function (a, b) { return lv(a) - lv(b) || b.plat - a.plat; }) : w.base;
      var okA = c.acc.filter(function (x) { return x.status !== "missed"; }), safe = okA.filter(function (x) { return x.status === "ok"; });
      c.latest = (safe.length ? safe : okA)[(safe.length ? safe : okA).length - 1];
    }
    function walkEgr(S, c, arr) {
      var w = c.egrW; if (!w) return;
      var add = walkVars(S, w.raw, { startAt: w.startAt, dep: arr, dest: w.dest, toPlace: S.toPlace })
        .map(function (v) { var jn = withPlaceWalks(v, null, S.toPlace); jn._why = walkWhy(); return jn; });
      var list = add.length ? w.base.concat(add).sort(function (a, b) { return a.arr - b.arr || a.transfers - b.transfers; }) : w.base.slice();
      c.egr = saferEgr(list, w.poles, arr);
    }
    function paceF() { return PACE[walkPrefs().pace]; }
    // min = dojście z mapy; ns = bez schodów ([min,max] | liczba | null/-1 = tylko po schodach | -2/undefined = nie wiadomo)
    window.GzmWalkAdj = function (min, ns, part) {
      var p = walkPrefs(), m = min, warn = "";
      if (p.noStairs) {
        if (ns === null || ns === -1) warn = "stairs";
        else if (Array.isArray(ns)) { m = Math.max(m, ns[1]); if (part) warn = "part"; }
        else if (typeof ns === "number" && ns >= 0) { m = Math.max(m, ns); if (part) warn = "part"; }
      }
      return { min: PACE[p.pace] === 1 ? m : Math.max(1, Math.round(m * PACE[p.pace])), warn: warn };
    };
    // Katalog Stacji PKP PLK (Portal Pasażera): dostępność, windy, pochylnie
    function plkLink(name) { return name ? '<a class="gz-plk" href="https://portalpasazera.pl/KatalogStacji/Index?stacja=' + encodeURIComponent(name) + '" target="_blank" rel="noopener">' + esc(T("gzm.plkCatalog", null, "ℹ️ Dostępność stacji (PKP PLK)")) + "</a>" : ""; }
    // „B” — brak danych o drodze z peronu (TEST: profil autora)
    function nodOn() { return true; }   // dla wszystkich od v5.58
    function nodBadge(s) {
      if (s.ns !== undefined && s.src !== "fallback" && s.src !== "osm-stacja") return "";   // brak danych albo perony nieznane (liczone od punktu stacji)
      var st = (index.stations || []).find(function (x) { return x.id === +cfg.stationId; }) || {};
      return ' <span class="gz-nod" role="button" tabindex="0" data-nod="' + esc((st.n || "") + "|" + s.n) + '" title="' + esc(T("gzm.nodTitle", null, "Brak danych o drodze z peronu na ten przystanek — czas jest szacunkowy. Stuknij, żeby dowiedzieć się więcej.")) + '">' + esc(T("gzm.nodLetter", null, "B")) + "</span>";
    }
    root.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-nod]"); if (!b) return;
      ev.stopPropagation(); ev.preventDefault();
      var host = b.closest(".card, .gz-dep, div"), nx = host && host.nextElementSibling;
      if (nx && nx.classList.contains("gz-nodbox")) { nx.remove(); return; }
      var p = b.dataset.nod.split("|"), q = new URLSearchParams({ kind: "place", station: p[0], stop: p.slice(1).join("|") });
      host.insertAdjacentHTML("afterend", '<div class="gz-nodbox">' + esc(T("gzm.nodBody", null, "Mapa OpenStreetMap nie zna drogi z peronu na ten przystanek (brak narysowanych peronów albo przejścia). Czas dojścia szacujemy w linii prostej, a o schodach, windach i światłach nic nie wiemy.")) +
        '<br>' + plkLink(p[0]) + '<br><a href="/kontakt/?' + esc(q.toString()) + '">' + esc(T("gzm.nodAsk", null, "✉️ Znasz to miejsce? Napisz, ile minut się idzie i czy są schody")) + "</a></div>");
    }, true);
    // 🚦 przejścia ze światłami, 🚸 bez świateł, 🛤️ przez tory — na trasie peron → przystanek
    function crossIcons(s) {
      var z = (s.cx || 0) - (s.sig || 0), out = "";
      if (s.sig) out += " 🚦" + (s.sig > 1 ? s.sig : "");
      if (z > 0) out += " 🚸" + (z > 1 ? z : "");
      if (s.rx) out += " 🛤️";
      return out ? '<span title="' + esc(T("gzm.crossTitle", { s: s.sig || 0, z: Math.max(0, z), r: s.rx || 0 }, "Na trasie: przejścia ze światłami {s}, bez świateł {z}, przez tory {r} (czekanie na światłach wliczone)")) + '">' + out + "</span>" : "";
    }
    // „tylko pociągi”: do stacji i od stacji wyłącznie pieszo — wtedy dalej: 3 km w linii prostej (ok. 3,5 km drogą, ~45 min).
    // dla wszystkich od v5.68
    var TRAIN_ONLY_M = 3000;
    function trainOnlyFar() { var m = modes(); return !!(m.train && !m.bus && !m.tram && !m.trolley); }
    function exclOf() { var m = modes(), e = null; ["bus", "tram", "trolley"].forEach(function (k) { if (!m[k]) { e = e || {}; e[k] = 1; } }); return e; }
    function modesHtml() {
      var m = modes(), L = { train: T("gzm.mTrain", null, "🚆 Pociąg"), bus: T("gzm.mBus", null, "🚌 Autobus"), tram: T("gzm.mTram", null, "🚋 Tramwaj"), trolley: T("gzm.mTrolley", null, "🚎 Trolejbus") };
      return '<span class="gz-modes-l">' + esc(T("gzm.modesLbl", null, "Środki transportu:")) + "</span>" + ["train", "bus", "tram", "trolley"].map(function (k) {
        return '<label class="gz-mode"><input type="checkbox" data-mode="' + k + '"' + (m[k] ? " checked" : "") + "> " + esc(L[k]) + "</label>";
      }).join("") + (gzm && window.BikesNear && BikesNear.avail && BikesNear.avail() ? '<label class="gz-mode"><input type="checkbox" data-bikemode="1"' + (BikesNear.modeOn() ? " checked" : "") + "> " + esc(T("bikes.mode", null, "🚲 Rower (Metrorower)")) + '</label><span class="gz-modes-l">' + esc(T("bikes.modeNote", null, "Odznacz rower, gdy jest zimno, pada albo jedziesz w garniturze. Od listopada do marca jest wyłączony, dopóki go nie zaznaczysz.")) + "</span>" : "") + walkPrefsHtml() + hideHtml() + ncHtml() + pwPrefsHtml() + rtPrefsHtml();
    }
    // 30.11 (autor): Twoje czasy peron → przystanek także z preferencji — przystanek, którego wyszukiwarka nie wybiera
    // (np. Kopernika Dworzec liczony 9 min), inaczej nie miałby gdzie dostać przycisku „mój czas”
    function pwPrefsHtml() {
      if (!v3On()) return "";
      var o = platWalks(), ks = Object.keys(o), inS = "margin:2px 4px;padding:5px 7px;border-radius:7px;border:1px solid #34495e;background:#16212c;color:#fff";
      var stName = function (id) { var x = index && (index.stations || []).find(function (y) { return String(y.id) === String(id); }); return x ? x.n : id; };
      return '<div class="gz-pw" style="margin-top:8px"><span class="gz-modes-l">' + esc(T("gzm.pwLbl", null, "⏱️ Mój czas z peronu do przystanku:")) + "</span> " +
        ks.map(function (k) { var a = k.split("|"); return '<button type="button" class="gz-btn sec" data-pwdel="' + esc(k) + '" style="padding:4px 9px;margin:2px">' + esc(stName(a[0]) + " → " + a.slice(1).join("|") + ": " + o[k] + " min") + " ✕</button>"; }).join("") +
        '<div style="margin-top:4px"><input type="text" id="gzPwSt" list="gzPwStL" placeholder="' + esc(T("gzm.pwSt", null, "stacja, np. Katowice")) + '" style="width:150px;' + inS + '"><datalist id="gzPwStL"></datalist>' +
        '<select id="gzPwStop" style="max-width:220px;' + inS + '"><option value="">' + esc(T("gzm.pwStop", null, "— przystanek —")) + "</option></select>" +
        '<input type="number" id="gzPwMin" min="1" max="20" placeholder="min" style="width:60px;' + inS + '">' +
        '<button type="button" class="gz-btn" data-pwadd="1" style="padding:4px 10px">' + esc(T("gzm.hideAdd", null, "Dodaj")) + "</button></div></div>";
    }
    function pwFillStops(box) {
      var si = box.querySelector("#gzPwSt"), sel = box.querySelector("#gzPwStop"); if (!si || !sel) return;
      getIndex().then(function () {
        var dl = box.querySelector("#gzPwStL"); if (dl && !dl.options.length) dl.innerHTML = (index.stations || []).filter(function (x) { return (x.s || []).length; }).map(function (x) { return '<option value="' + esc(x.n) + '">'; }).join("");
        var st = stationByName(si.value.trim()), seen = {}, opts = [];
        if (st) (st.s || []).forEach(function (q) { if (seen[q[1]]) return; seen[q[1]] = 1; opts.push('<option value="' + esc(q[1]) + '">' + esc(q[1] + " (" + T("gzm.pwMap", { n: q[3] }, "mapa: {n} min").replace("{n}", q[3]) + ")") + "</option>"); });
        if (sel.dataset.st === (st ? String(st.id) : "")) return;
        sel.innerHTML = '<option value="">' + esc(T("gzm.pwStop", null, "— przystanek —")) + "</option>" + opts.join("");
        sel.dataset.st = st ? String(st.id) : "";
      });
    }
    function defModes(m) { return m.train && m.bus && m.tram && m.trolley; }
    // Ukryte linie (TODO 16): lista nazw linii, np. ["M3","6"]; dla wszystkich od v6.17
    var HIDE_LS = "gzmHideLinesV1";
    function hiddenLines() { if (!modesOn()) return []; var v = load(HIDE_LS, null); return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string" && x; }).slice(0, 30) : []; }
    function hideOf() { if (krk) return null; var h = hiddenLines(), o = null; h.forEach(function (x) { o = o || {}; o[x.toUpperCase()] = 1; }); return o; }
    function setHidden(list) {
      var seen = {}, l = list.map(function (x) { return String(x).trim().toUpperCase().replace(/\s+/g, ""); }).filter(function (x) { if (!x || x.length > 8 || seen[x]) return false; seen[x] = 1; return true; }).slice(0, 30);
      if (l.length) save(HIDE_LS, l); else { try { localStorage.removeItem(HIDE_LS); } catch (e) {} }
      if (profOn()) ProfileSync.push({ gzmHideLines: l.length ? l : null });
      return l;
    }
    function hideHtml() {
      if (krk) return "";   // ukryte linie w profilu są numerami linii GZM
      if (!modesOn()) return "";
      var h = hiddenLines();
      return '<div class="gz-hide" style="margin-top:8px"><span class="gz-modes-l">' + esc(T("gzm.hideLbl", null, "🚫 Nie pokazuj linii:")) + "</span> " +
        h.map(function (x) { return '<button type="button" class="gz-btn sec" data-unhide="' + esc(x) + '" style="padding:4px 9px;margin:2px">' + esc(x) + " ✕</button>"; }).join("") +
        '<input type="text" id="gzHideIn" maxlength="8" placeholder="' + esc(T("gzm.hidePh", null, "np. M3")) + '" style="width:80px;margin:2px 4px;padding:5px 7px;border-radius:7px;border:1px solid #34495e;background:#16212c;color:#fff">' +
        '<button type="button" class="gz-btn" data-hideadd="1" style="padding:4px 10px">' + esc(T("gzm.hideAdd", null, "Dodaj")) + "</button></div>";
    }
    function defWalk(p) { return p.pace === "normal" && !p.noStairs && p.walkMax === WALK_MAX; }
    function prefsSummary() {
      var m = modes(), p = walkPrefs(), bits = [], L = { train: T("gzm.mTrain", null, "🚆 Pociąg"), bus: T("gzm.mBus", null, "🚌 Autobus"), tram: T("gzm.mTram", null, "🚋 Tramwaj"), trolley: T("gzm.mTrolley", null, "🚎 Trolejbus") };
      var off = ["train", "bus", "tram", "trolley"].filter(function (k) { return !m[k]; });
      if (off.length) bits.push(T("gzm.prefsWithout", null, "bez") + ": " + off.map(function (k) { return L[k]; }).join(", "));
      if (p.pace !== "normal") bits.push(T(p.pace === "fast" ? "gzm.paceFast" : "gzm.paceSlow", null, p.pace === "fast" ? "🏃 szybkie" : "🐢 spokojne"));
      if (p.noStairs) bits.push("♿");
      if (walkShortOn() && p.walkMax !== WALK_MAX) bits.push("🚶 " + (p.walkMax ? p.walkMax + " min" : T("gzm.walkMaxOff", null, "nie proponuj")));
      var hl = hiddenLines(); if (hl.length) bits.push("🚫 " + hl.join(", "));
      if (noCarr().length) bits.push("🚫 " + noCarr().join(", "));
      return bits;
    }
    function prefsHead() {
      var bits = prefsSummary();
      return "🎛️ " + esc(T("gzm.prefs", null, "Moje preferencje")) + (bits.length ? ' <span class="gz-dot" title="' + esc(T("gzm.prefsChanged", null, "Ustawienia inne niż domyślne") + ": " + bits.join(" · ")) + '"></span>' : "");
    }
    // odjazdy z przystanku przy odznaczonych środkach transportu: co jest ukryte + „pokaż wszystkie”
    function depsModesNote(anyDep) {
      var m = modes(); if (defModes(m)) return "";
      var L = { bus: T("gzm.mBus", null, "🚌 Autobus"), tram: T("gzm.mTram", null, "🚋 Tramwaj"), trolley: T("gzm.mTrolley", null, "🚎 Trolejbus") };
      var off = ["bus", "tram", "trolley"].filter(function (k) { return !m[k]; }).map(function (k) { return L[k]; }).join(", ");
      if (!off) return "";
      return '<div class="' + (anyDep ? "gz-sub" : "gz-warn") + '" style="margin:8px 2px">🎛️ ' + esc(T("gzm.depsModesOff", { m: off }, "Nie pokazuję: {m} — tak masz ustawione w Moich preferencjach.")) +
        ' <button type="button" class="gz-btn' + (anyDep ? " sec" : "") + '" data-modesall="1" style="margin-top:6px">' + esc(T("gzm.depsModesAll", null, "Pokaż wszystkie środki transportu")) + "</button></div>";
    }
    // brak wyników przy odznaczonych środkach transportu — wyjaśnienie + przycisk „włącz wszystkie”
    function noResModes() {
      var m = modes(); if (defModes(m)) return "";
      var L = { train: T("gzm.mTrain", null, "🚆 Pociąg"), bus: T("gzm.mBus", null, "🚌 Autobus"), tram: T("gzm.mTram", null, "🚋 Tramwaj"), trolley: T("gzm.mTrolley", null, "🚎 Trolejbus") };
      var off = ["train", "bus", "tram", "trolley"].filter(function (k) { return !m[k]; }).map(function (k) { return L[k]; }).join(", ");
      var txt = m.train && !m.bus && !m.tram && !m.trolley ? T("gzm.noResTrainOnly", { km: trainOnlyFar() ? "3,5" : "2" }, "Szukasz tylko pociągów — do stacji i od stacji liczę wtedy wyłącznie dojście pieszo (najwyżej ok. {km} km). Start albo cel jest dalej od stacji, więc bez autobusu lub tramwaju nie da się tam dotrzeć.") : T("gzm.noResModes", { m: off }, "Wyłączone w preferencjach: {m}. Bez nich nie znalazłem trasy.");
      return '<div class="gz-warn" style="margin-top:8px">🎛️ ' + esc(txt) + '<div style="margin-top:8px"><button type="button" class="gz-btn" data-modesall="1">' + esc(T("gzm.modesAllBtn", null, "🚆🚌 Włącz wszystkie środki transportu i szukaj")) + "</button></div></div>";
    }
    root.addEventListener("click", function (ev) {
      if (!ev.target.closest("[data-modesall]")) return;
      var bk0 = modes().bike, all0 = bk0 == null ? null : { train: true, bus: true, tram: true, trolley: true, bike: bk0 };   // wybór roweru zostaje
      if (all0) save(MODES_LS, all0); else try { localStorage.removeItem(MODES_LS); } catch (e) {}
      if (profOn()) ProfileSync.push({ gzmModes: all0 });
      var box = root.querySelector(".gz-modes"); if (box) box.innerHTML = modesHtml();
      var sm = root.querySelector(".gz-prefs > summary"); if (sm) sm.innerHTML = prefsHead();
      searchC();
    });
    function walkPrefsHtml() {
      var p = walkPrefs(), L = { fast: T("gzm.paceFast", null, "🏃 szybkie"), normal: T("gzm.paceNormal", null, "🚶 zwykłe"), slow: T("gzm.paceSlow", null, "🐢 spokojne") };
      return '<span class="gz-modes-l">' + esc(T("gzm.paceLbl", null, "Tempo chodzenia:")) + "</span>" + ["fast", "normal", "slow"].map(function (k) {
        return '<label class="gz-mode"><input type="radio" name="gzPace" data-pace="' + k + '"' + (p.pace === k ? " checked" : "") + "> " + esc(L[k]) + "</label>";
      }).join("") + '<label class="gz-mode"><input type="checkbox" data-nostairs="1"' + (p.noStairs ? " checked" : "") + "> " + esc(T("gzm.noStairs", null, "♿ Unikaj schodów (wózek, wózek dziecięcy)")) + "</label>" +
        (walkShortOn() ? '<span class="gz-modes-l">' + esc(T("gzm.walkMaxLbl", null, "Dojście pieszo zamiast przesiadki, najwyżej:")) + "</span>" + WALK_OPTS.map(function (n) {
          return '<label class="gz-mode"><input type="radio" name="gzWalkMax" data-walkmax="' + n + '"' + (p.walkMax === n ? " checked" : "") + "> " + (n ? n + " min" : esc(T("gzm.walkMaxOff", null, "nie proponuj"))) + "</label>";
        }).join("") : "") +
        (p.noStairs ? '<span class="gz-modes-l">' + esc(T("gzm.noStairsNote", null, "Wybieram drogę bez schodów, gdy mapa ją zna (windy, pochylnie). ⚠️ przy przystanku = z części peronów tylko po schodach.")) + "</span>" : "");
    }
    // TODO 271 (17.12): te same środki transportu ustawia też formularz „Połączenia” w planerze — odśwież pola tutaj
    window.addEventListener("gzmmodes", function () { var bx = root.querySelector(".gz-modes"); if (bx) bx.innerHTML = modesHtml(); var sm = root.querySelector(".gz-prefs > summary"); if (sm) sm.innerHTML = prefsHead(); });
    function applyProfileModes(d) {
      if (!modesOn() || !d) return false;
      var chg = false;
      if (d.gzmWalkPrefs && typeof d.gzmWalkPrefs === "object" && JSON.stringify(load(WP_LS, null)) !== JSON.stringify(d.gzmWalkPrefs)) { save(WP_LS, d.gzmWalkPrefs); chg = true; }
      else if (d.gzmWalkPrefs === null && load(WP_LS, null)) { try { localStorage.removeItem(WP_LS); } catch (e) {} chg = true; }
      if (Array.isArray(d.gzmNoCarriers) && JSON.stringify(load(NC_LS, null)) !== JSON.stringify(d.gzmNoCarriers)) { save(NC_LS, d.gzmNoCarriers); chg = true; }
      else if (d.gzmNoCarriers === null && load(NC_LS, null)) { try { localStorage.removeItem(NC_LS); } catch (e) {} chg = true; }
      if (Array.isArray(d.gzmHideLines) && JSON.stringify(load(HIDE_LS, null)) !== JSON.stringify(d.gzmHideLines)) { save(HIDE_LS, d.gzmHideLines); chg = true; }
      else if (d.gzmHideLines === null && load(HIDE_LS, null)) { try { localStorage.removeItem(HIDE_LS); } catch (e) {} chg = true; }
      if (d.gzmPlatWalks && typeof d.gzmPlatWalks === "object" && JSON.stringify(load(PW_LS, null)) !== JSON.stringify(d.gzmPlatWalks)) { save(PW_LS, d.gzmPlatWalks); chg = true; }
      else if (d.gzmPlatWalks === null && load(PW_LS, null)) { try { localStorage.removeItem(PW_LS); } catch (e) {} chg = true; }
      if (typeof d.gzmRealTimes === "boolean" && d.gzmRealTimes !== realTimes()) { save(RT_LS, d.gzmRealTimes); chg = true; }
      else if (d.gzmRealTimes === null && realTimes()) { save(RT_LS, false); chg = true; }
      if (d.gzmModes && typeof d.gzmModes === "object" && JSON.stringify(load(MODES_LS, null)) !== JSON.stringify(d.gzmModes)) { save(MODES_LS, d.gzmModes); chg = true; }
      else if (d.gzmModes === null && load(MODES_LS, null)) { try { localStorage.removeItem(MODES_LS); } catch (e) {} chg = true; }
      if (!chg) return false;
      var box = root.querySelector(".gz-modes"); if (box) box.innerHTML = modesHtml();
      var sm = root.querySelector(".gz-prefs > summary"); if (sm) sm.innerHTML = prefsHead();
      return true;
    }
    var FAR_MAX = 2500;
    function farStops(net, x) {
      var by = {}, best = null;
      for (var i = 0; i < net.n; i++) {
        var d = havM(x.lat, x.lon, net.lat[i], net.lon[i]), nm = net.name[i];
        if (!best || d < best.d) best = { name: nm, d: d };
        if (d > FAR_MAX) continue;
        if (!by[nm]) by[nm] = { name: nm, d: d, idx: [] };
        by[nm].idx.push(i); if (d < by[nm].d) by[nm].d = d;
      }
      var list = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
      list.forEach(function (o) { o.walk = walkMin(o.d); });
      return { list: list, nearest: best };
    }
    var NET_KIND = { 0: "tram", 3: "bus", 11: "trolley", 800: "trolley" };
    // Numer stanowiska (słupka) z kodu ZTM: 2469011-00105 → „05”, 2466011-07601t → „01t”. TEST: profil autora.
    function standOn() { return true; }   // dla wszystkich od v5.79
    // 24.11 (v6.85): wszystkie funkcje testowane dotąd na profilu autora — dla wszystkich (karty F, mapki dojść, oznaczenia
    // przybliżonych przejść, stacje wysiadania, stacje spoza GZM, czasy dojścia z Dom/Praca). Nowe testy: wrócić do warunku showVersionBadge.
    function authorOn() { return true; }
    // 19.12 (ujednolicenie z Rozkładami i Pilnowanymi): „st. 1” zamiast „stan. 01” — numer bez zera z przodu
    function standOf(code) { var m = String(code || "").split("-")[1], r = krk || (mix && /^\d{1,4}-/.test(code || "")) ? (m ? m.replace(/[a-z]$/, "") : "") : m && m.length >= 5 ? m.slice(3) : ""; var x = /^(\d+)([a-z]*)$/i.exec(r); return x && +x[1] ? String(+x[1]) + x[2] : ""; }   // bez zer z przodu; litera zostaje: „t” = przystanek tramwajowy, A/B = słupki
    function stTag(code) { if (!standOn()) return ""; var s = standOf(code); return s ? " · " + T("gzm.stand", { n: s }, "st. {n}") : ""; }
    function stopDeps(net, name, fromMin, limit) {
      return stopDepsWin(net, name, fromMin - 1, fromMin + 120, true).slice(0, limit || 8);
    }
    // wszystkie odjazdy z przystanku w oknie [lo, hi] (godzina rzeczywista; planF — górna granica wg planu)
    function stopDepsWin(net, name, lo, hi, planHi) {
      if (!net._patTrips) { net._patTrips = {}; net.j.trips.forEach(function (t) { (net._patTrips[t[0]] = net._patTrips[t[0]] || []).push(t); }); }
      var idx = {}; (net.byName[name] || []).forEach(function (si) { idx[si] = 1; });
      var out = [];
      net.j.pats.forEach(function (pat, pi) {
        var seq = pat[1], off = pat[2], flags = String(pat[3] || "");
        for (var i = 0; i < seq.length - 1; i++) {
          if (!idx[seq[i]]) continue;
          if ((+flags.charAt(i) || 0) & 1) continue;   // tu nie wsiada się
          var ln = net.j.lines[pat[0]] || ["?", 3, ""];
          if (net._excl && net._excl[MODE_KIND[ln[1]] || "bus"]) continue;
          (net._patTrips[pi] || []).forEach(function (tr) {
            var plan = tr[1] + off[2 * i + 1], rtT = rt && rt.trips && rt.trips[tr[2]], dl = rtT && rtT[1] !== "X" ? Math.round((rtT[1] || 0) / 60) : 0;
            if (plan + dl < lo || (planHi ? plan : plan + dl) > hi) return;
            out.push({ trip: tr[2], line: ln[0], kind: NET_KIND[ln[1]] || "bus", head: ln[2], plan: plan, real: plan + dl, live: !!rtT, fc: isFc(rtT), delay: dl, stop: net.name[seq[i]], code: net.j.stops[seq[i]][3] });
          });
        }
      });
      out.sort(function (a, b) { return a.real - b.real; });
      return out;
    }
    function stopDepsHtml(list, date) {
      if (!list.length) return '<div class="gz-sub" style="margin:6px 0">' + esc(T("gzm.farNoDeps", null, "Brak odjazdów w najbliższych 2 godzinach.")) + "</div>";
      var now = nowOn(date);
      if (standOn()) return list.map(function (x) {
        var tk = x.trip + "|" + date + "|" + x.stop, inMin = Math.round(x.real - now);
        var tTxt = (x.live && x.delay ? '<span class="plan-strike">' + C.fmt(x.plan) + "</span> " : "") + C.fmt(x.real);
        var inTxt = inMin > 180 || inMin < -1 ? "" : inMin <= 0 ? T("gzm.now", null, "teraz") : T("gzm.inMin", { n: inMin }, "za {n} min");
        return '<div class="card v2-dep s-ok" data-fx="' + esc(tk) + '" role="button" tabindex="0" title="' + esc(T("gzm.tTap", null, "Stuknij — cały bieg kursu")) + '">' +
          '<div class="c-head"><div><div class="c-route">' + (TYPE_ICON[x.kind] || "🚌") + " " + esc(x.line) + " → " + esc(x.head) + "</div>" +
          '<div class="c-date">' + esc(x.stop + stTag(x.code)) + v2Dl(x.live, x.delay) + (x.fc ? ' <span class="src">' + esc(T("gzm.fcShort", null, "prognoza — pojazd kończy poprzedni kurs")) + "</span>" : "") + "</div></div>" +
          '<span class="chip s-ok"><span class="ct">' + tTxt + "</span>" + esc(inTxt) + "</span></div></div>";
      }).join("");
      return list.map(function (x) {
        var tk = x.trip + "|" + date + "|" + x.stop, inMin = Math.round(x.real - now);
        return '<div class="gz-fardep" data-fx="' + esc(tk) + '" role="button" tabindex="0"><b>' + (x.live && x.delay ? '<span class="plan-strike">' + C.fmt(x.plan) + "</span> " : "") + C.fmt(x.real) + "</b> " +
          (TYPE_ICON[x.kind] || "🚌") + " <b>" + esc(x.line) + "</b> → " + esc(x.head) + ' <span class="gz-sub">' + esc(inMin <= 0 ? T("gzm.now", null, "teraz") : T("gzm.inMin", { n: inMin }, "za {n} min")) + (x.live ? " · " + esc(x.fc ? T("gzm.fcShort", null, "prognoza — pojazd kończy poprzedni kurs") : T("gzm.liveOn", null, "na żywo")) : "") + "</span></div>";
      }).join("");
    }
    // rozwijanie odjazdu z listy przystanku ([data-fx] = kurs|data|przystanek)
    root.addEventListener("click", function (ev) {
      var row = ev.target.closest("[data-fx]"); if (!row) return;
      var nx = row.nextElementSibling;
      if (nx && nx.classList.contains("gz-trip")) { nx.remove(); return; }
      var p = row.dataset.fx.split("|");
      if (netP[p[1]] && !netP[p[1]]._net) netP[p[1]].then(function (n) { netP[p[1]]._net = n; });
      row.insertAdjacentHTML("afterend", tripHtml(p[0], p[1], p.slice(2).join("|")));
    });
    // „Skąd” bez „Dokąd”: przystanek, miejsce (🏠/🏢/📍) albo adres → najbliższe odjazdy z przystanków
    function fromOnlyDeps(fromTxt, tmin, date) {
      var res = root.querySelector("#gzCRes");
      res.innerHTML = '<div class="gz-empty gz-searching">🔎 ' + esc(T("gzm.loading", null, "Wczytuję rozkład…")) + "</div>";
      Promise.all([getNet(date), getRt(), resolvePlace(fromTxt).catch(function (e) { if (/^gps/.test(String(e && e.message))) throw e; return null; })]).then(function (r) {
        var net = r[0], pl = r[2]; if (netP[date]) netP[date]._net = net;
        net._excl = exclOf(); net._hide = hideOf(); net._min = 0; net._direct = false;
        var groups = [];
        if (pl) {
          placeReach(net, pl);
          var seenN = {};
          pl.stops.slice().sort(function (a, b) { return a.walk - b.walk; }).forEach(function (x) { var nm = net.name[x.s]; if (seenN[nm] || groups.length >= 3) return; seenN[nm] = 1; groups.push({ name: nm, walk: x.walk, mark: x.fixed ? T("gzm.jFixed", null, "Twój czas") : x.measured ? T("gzm.jMeasured", null, "zmierzone") : "" }); });
        } else netNames(net, fromTxt).slice(0, 3).forEach(function (nm) { groups.push({ name: nm, walk: 0 }); });
        if (!groups.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNoTo", { d: fromTxt }, "Nie znam przystanku „{d}”.")) + "</div>"; return; }
        var anyDep = false;
        depBoxes = groups.map(function (g) {
          var t0 = tmin + (g.walk || 0), all = stopDepsWin(net, g.name, t0 - 360, t0 + 480);
          var a = 0; while (a < all.length && all[a].real < t0 - 1) a++;
          // TODO 198 (11.12): rzadkie linie (np. A53 z Suchej co 2–4 h) — zawsze co najmniej 3 najbliższe odjazdy, nie tylko z 2 h
          var b = a; while (b < all.length && b - a < 8 && (all[b].plan <= t0 + 120 || b - a < 3)) b++;
          if (b > a) anyDep = true;
          return { g: g, all: all, a: a, b: b, date: date };
        });
        res.innerHTML = depBoxes.map(function (bx, i) {
          var g = bx.g;
          return '<div class="gz-farbox" data-depbox="' + i + '" style="border-color:var(--line);background:var(--panel)"><b>🚏 ' + esc(g.name) + "</b>" + bk158(g.name, false, net) + (g.walk ? ' <span class="gz-sub">· 🚶 ' + g.walk + " min" + (g.mark ? " · " + esc(g.mark) : "") + "</span>" : "") +
            '<div class="gz-fardeps" style="margin-left:0">' + depBoxInner(bx) + "</div></div>";
        }).join("") + (standOn() ? depsModesNote(anyDep) : "") + '<div class="gz-sub" style="margin:6px 2px">' + esc(T("gzm.fromOnlyHint", null, "Wpisz też „Dokąd”, żeby ułożyć całą podróż.")) + "</div>";
        scrollToFirst(res, ".gz-farbox");
      }).catch(function (e) { res.innerHTML = /^gps/.test(String(e && e.message)) ? gpsErrHtml(e.message) : '<div class="gz-warn">' + esc(noDataTxt()) + "</div>"; });
    }
    var depBoxes = [];
    function depBoxInner(bx) {
      var btn = function (dir, key, def) { return '<button type="button" class="gz-btn sec" data-depmore="' + dir + '" style="margin:6px 0;width:100%">' + esc(T(key, null, def)) + "</button>"; };
      return (bx.a > 0 ? btn("up", "gzm.depsEarlier", "⬆ Wcześniejsze odjazdy") : "") +
        stopDepsHtml(bx.all.slice(bx.a, bx.b), bx.date) +
        (bx.b < bx.all.length ? btn("down", "gzm.depsLater", "⬇ Późniejsze odjazdy") : "");
    }
    root.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-depmore]"); if (!b) return;
      var box = b.closest("[data-depbox]"), bx = box && depBoxes[+box.getAttribute("data-depbox")]; if (!bx) return;
      ev.preventDefault();
      if (b.getAttribute("data-depmore") === "up") bx.a = Math.max(0, bx.a - 8); else bx.b = Math.min(bx.all.length, bx.b + 8);
      var inner = box.querySelector(".gz-fardeps"); inner.innerHTML = depBoxInner(bx);
      if (window.I18n && I18n.apply) try { I18n.apply(inner); } catch (e) {}
    });
    // dla 🛡️ Pilnowanych i innych widoków: trasa kursu GZM (HTML w opakowaniu .gz)
    if (gzm) window.GzmPlatMap = platMap;
    // TODO 307: dane na żywo sprzed najwyżej 25 s (z Pilnowanych albo własne) wystarczą — bez ponownego pobierania przy każdym otwarciu i odświeżeniu
    function tripRt() {
      var g = gzm && window.GzmRtLast;
      if (g && Date.now() - g.at < 25000 && g.at > rtAt) { rtOk = true; rt = g.j; rtAt = g.at; }
      return rtOk && Date.now() - rtAt < 25000 ? Promise.resolve() : getRt().catch(function () {});
    }
    var tripBox = function (tid, date, board, alight) {
      return Promise.all([getNet(date), tripRt()]).then(function (r) { netP[date]._net = r[0]; var v3 = v3RideBox(tid, date, board, alight); return '<div class="gz">' + (v3 != null ? v3 : tripHtml(tid, date, board, alight)) + "</div>"; });   // TODO 286: jak w planerze
    };
    // TODO 301: przystanki kursu (do wyboru odcinka w Pilnowanych i przy zapisie do dzienniczka)
    var tripStops = function (tid, date) {
      return getNet(date).then(function (net) {
        var ti = tripIndex(net, tid); if (ti < 0) return [];
        var tr = net.j.trips[ti], pat = net.j.pats[tr[0]], off = pat[2];
        return pat[1].map(function (sx, i) { return { name: net.name[sx], code: String(net.j.stops[sx][3] || ""), lat: net.lat[sx], lon: net.lon[sx], arr: C.fmt(tr[1] + off[2 * i]), dep: C.fmt(tr[1] + off[2 * i + 1]) }; });
      });
    };
    if (gzm) { window.GzmTripHtml = tripBox; window.GzmTripStops = tripStops; }
    function kmTxt(m) { return m < 950 ? Math.round(m / 10) * 10 + " m" : (Math.round(m / 100) / 10).toString().replace(".", ",") + " km"; }
    function farBadge() { return '<span class="gz-far" title="' + esc(T("gzm.farTitle", null, "Dalej niż zwykle — przystanek ZTM poza typowym dojściem od stacji")) + '">' + esc(T("gzm.farLetter", null, "D")) + "</span>"; }
    // stacja jako punkt startu/celu: słupki w zasięgu albo (gdy brak) najbliższe przystanki „D”
    function stationNet(net, stn) {
      var p = polesOf(stn);
      if (p.length) return { label: stn.n, stops: p };
      var fs2 = farStops(net, stn), stops = [];
      fs2.list.forEach(function (o) { o.idx.forEach(function (i) { stops.push({ s: i, walk: walkMin(havM(stn.lat, stn.lon, net.lat[i], net.lon[i])) + 2, d: havM(stn.lat, stn.lon, net.lat[i], net.lon[i]), far: true }); }); });
      return { label: stn.n, stops: stops };
    }
    function havM(a, b, c, d) { var R = 6371000, t = Math.PI / 180, x = Math.pow(Math.sin((c - a) * t / 2), 2) + Math.cos(a * t) * Math.cos(c * t) * Math.pow(Math.sin((d - b) * t / 2), 2); return 2 * R * Math.asin(Math.sqrt(x)); }
    // ×1,15 na kluczenie ulicami, 1,2 m/s (pomiary autora 31.10: dom → stanowisko 432 m w 5:49, peron → dom 572 m w 10:08)
    function walkMin(m) { return Math.max(1, Math.ceil(m * 1.15 / 1.2 / 60 * paceF())); }
    // Zmierzone dojścia (pomiar w planerze, walkMeasureV1): jeden koniec ≤ 150 m od miejsca, drugi przy przystanku
    // (ten sam przystanek — wszystkie stanowiska tej nazwy w pobliżu) albo przy stacji (pomiar „peron”).
    function measuredFor(net, pl) {
      var res = (load("walkMeasureV1", {}).results || []), stops = {}, sts = {};
      res.forEach(function (r) {
        if (!r.from || !r.to || !(r.ms > 0)) return;
        var min = Math.max(1, Math.ceil(r.ms / 60000));
        [[r.from, r.to], [r.to, r.from]].forEach(function (pq) {
          var p = pq[0], q = pq[1];
          if (havM(pl.lat, pl.lon, p.lat, p.lon) > 150) return;
          var lim = Math.max(60, Math.min(q.acc || 60, 100)), bi = -1, bd = 1e9;
          for (var i = 0; i < net.n; i++) { var d = havM(q.lat, q.lon, net.lat[i], net.lon[i]); if (d < bd) { bd = d; bi = i; } }
          // GPS tuż przy przystanku (≤ 35 m) — to przystanek, nawet gdy pomiar opisano jako „peron”
          var stopEnd = bi >= 0 && (bd <= 35 || (bd <= lim && !(/peron/.test(r.kind || "") && !/stanowisk|przystan/i.test(r.name || ""))));
          if (stopEnd) {
            for (var j = 0; j < net.n; j++) if (net.name[j] === net.name[bi] && havM(q.lat, q.lon, net.lat[j], net.lon[j]) <= 200) stops[j] = Math.min(stops[j] || 1e9, min);
          } else if (/peron/.test(r.kind || "")) {
            (index.stations || []).forEach(function (x) { if (havM(q.lat, q.lon, x.lat, x.lon) <= 300) sts[x.id] = Math.min(sts[x.id] || 1e9, min); });
          }
        });
      });
      return { stops: stops, sts: sts };
    }
    // przystanki w zasięgu pieszym miejsca (≤ 900 m) + stacje w zasięgu (≤ 1,5 km, + 2 min na peron)
    function placeReach(net, pl) {
      var out = [];
      var rS = pl.far ? 1500 : 900, rT = trainOnlyFar() ? TRAIN_ONLY_M : 2000;
      for (var i = 0; i < net.n; i++) { var d = havM(pl.lat, pl.lon, net.lat[i], net.lon[i]); if (d <= rS) out.push({ s: i, walk: walkMin(d), d: d }); }
      var ms = measuredFor(net, pl);
      Object.keys(ms.stops).forEach(function (k) {
        k = +k; var o = out.find(function (x) { return x.s === k; });
        if (o) { o.walk = ms.stops[k]; o.measured = true; } else out.push({ s: k, walk: ms.stops[k], d: 0, measured: true });
      });
      out.sort(function (a, b) { return a.d - b.d; });
      pl.stops = out.slice(0, 30); pl.walkSt = {};
      (index.stations || []).forEach(function (x) { var d = havM(pl.lat, pl.lon, x.lat, x.lon); if (d <= rT) pl.walkSt[x.id] = walkMin(d) + 2; });
      Object.keys(ms.sts).forEach(function (k) { pl.walkSt[k] = ms.sts[k]; });
      var fw = pl.walks || {};
      Object.keys(fw.st || {}).forEach(function (nm) { var x = stationByName(nm); if (x) pl.walkSt[x.id] = +fw.st[nm]; });
      Object.keys(fw.stop || {}).forEach(function (nm) {
        (net.byName[nm] || []).forEach(function (si) {
          var o = pl.stops.find(function (x) { return x.s === si; });
          if (o) { o.walk = +fw.stop[nm]; o.fixed = true; o.measured = false; } else pl.stops.push({ s: si, walk: +fw.stop[nm], d: 0, fixed: true });
        });
      });
      // TODO 73 (profil autora): przystanek ZA stacją, do której znamy czas (zmierzony / „Twój czas”) — dojście nie krótsze niż do stacji − 2 min
      // (linia prosta nie widzi torów: np. Piotra Skargi wychodziło 9 min, a na perony jest 15 min)
      if (authorOn()) {
        var known = {}; Object.keys(ms.sts).forEach(function (k) { known[k] = ms.sts[k]; });
        Object.keys(fw.st || {}).forEach(function (nm) { var x = stationByName(nm); if (x) known[x.id] = +fw.st[nm]; });
        Object.keys(known).forEach(function (id) {
          var x = (index.stations || []).find(function (y) { return String(y.id) === String(id); }); if (!x) return;
          var dS = havM(pl.lat, pl.lon, x.lat, x.lon);
          pl.stops.forEach(function (o) {
            if (o.fixed || o.measured) return;
            var la = net.lat[o.s], lo = net.lon[o.s];
            if (havM(pl.lat, pl.lon, la, lo) > dS && havM(x.lat, x.lon, la, lo) <= 500 && o.walk < known[id] - 2) { o.walk = known[id] - 2; o.lb = true; }
          });
        });
      }
      return pl;
    }
    // TODO 274 (decyzja autora 17.12; na razie autor i testerzy): sama nazwa miasta nie jest przystankiem. Gdy ktoś wpisał tekst
    // i nie wybrał nic z listy, a pasuje kilka przystanków — pokazujemy je do wyboru zamiast zgadywać.
    function pickOn() { return true; }   // 18.12: dla wszystkich (decyzja autora)
    function askStop() {
      if (!pickOn() || !uniOn()) return Promise.resolve(false);
      var amb = ["#gzCFrom", "#gzCTo"].map(function (s) { return root.querySelector(s); }).filter(function (i) { var v = i && i.value.trim(); return v && i._typed === v && !placeKey(v); });
      if (!amb.length) return Promise.resolve(false);
      return ddList().then(function () {
        for (var i = 0; i < amb.length; i++) {
          var v = amb[i].value.trim(), n = normName(v), m = ddMatch(v).filter(function (x) { return x.k !== "pl"; });
          var same = m.filter(function (x) { return normName(x.n) === n; }), stop = same.some(function (x) { return x.k === "stop"; });
          if (stop || m.length < 2 || (!same.length && looksAddress(v))) continue;   // dokładna nazwa przystanku, jedyna możliwość albo adres
          showPick(amb[i], v, m); return true;
        }
        return false;
      }, function () { return false; });
    }
    function showPick(inp, v, m) {
      var res = root.querySelector("#gzCRes"); clearAll();
      res.innerHTML = '<div class="gz-warn" role="status">' + esc(T("gzm.pickStop", { q: v }, "„{q}” to za mało — wybierz konkretny przystanek albo stację:")) + '</div><div style="display:flex;flex-direction:column;gap:6px;margin:8px 0">' +
        m.map(function (x) { return '<button type="button" class="btn-sm secondary" data-pick274="' + esc(x.n) + '" style="text-align:left;min-height:44px">' + esc(x.n) + ' <span style="opacity:.7;font-weight:400">· ' + esc(x.k === "st" ? T("gzm.ddSt", null, "stacja") : T("gzm.ddStop", null, "przystanek")) + (x.net ? " · " + (x.net === "k" ? (CX ? CX.n : "Kraków") : "GZM") : "") + "</span></button>"; }).join("") + "</div>";
      res.querySelectorAll("[data-pick274]").forEach(function (b) { b.addEventListener("click", function (e) { e.stopPropagation(); if (inp._ddPick) inp._ddPick(b.getAttribute("data-pick274")); else inp.value = b.getAttribute("data-pick274"); inp._typed = null; searchC(); }); });
      scrollToFirst(res);
    }
    // TODO 338 (28.12, profil autora): „Przez stację” z formularza planera także w wyszukiwaniu z komunikacją
    var viaQ = null;
    // TODO 339: gdy planer udostępnia ustawienia (profil autora), liczy się to, co jest w nich teraz
    function planSet() { return window.PlanerSet ? window.PlanerSet() : null; }
    function viaFor(from, to) { var s = planSet(); return s ? s.via : viaQ && viaQ.from === from && viaQ.to === to ? viaQ.names : []; }
    function viaNote(res, txt) {
      var el = root.querySelector("#gzViaNote");
      if (!el) { if (!txt || !res) return; el = document.createElement("div"); el.id = "gzViaNote"; el.className = "gz-sub"; el.style.margin = "6px 2px"; res.parentNode.insertBefore(el, res); }
      el.textContent = txt || ""; el.hidden = !txt;
    }
    function searchC() { askStop().then(function (asked) { if (!asked) searchC1(); }); }
    function searchC1() {
      var f0 = root.querySelector("#gzCFrom").value.trim(), t0 = root.querySelector("#gzCTo").value.trim();
      if (opts.own && f0 && t0) { var val = function (id) { var e = root.querySelector(id); return e ? e.value : ""; };
        opts.own({ from: f0, to: t0, date: val("#gzCDate") || null, time: val("#gzCTime") || null, by: !!val("#gzCBy") }).then(function (moved) { if (!moved) searchC2(f0, t0); }); return; }
      searchC2(f0, t0);
    }
    function searchC2(f0, t0) {
      if (((f0 && !stationByName(f0) && !placeKey(f0)) || (t0 && !stationByName(t0) && !placeKey(t0)))) { ensureExt([f0, t0]).then(searchCGo); return; }
      searchCGo();
    }
    function searchCGo() {
      var fromTxt = root.querySelector("#gzCFrom").value.trim(), toTxt = root.querySelector("#gzCTo").value.trim();
      if (fromTxt && toTxt && fromTxt.toLowerCase() === toTxt.toLowerCase() && placeKey(fromTxt) !== "gps") {
        root.querySelector("#gzCRes").innerHTML = '<div class="gz-warn">' + esc(T("near.samePlace", null, "Skąd i Dokąd to to samo miejsce — wybierz inny cel.")) + "</div>"; return;
      }
      var tmin = C.hm(root.querySelector("#gzCTime").value) || Math.floor(warsawNow().min);
      var bySel = root.querySelector("#gzCBy"), arrBy = bySel && bySel.value && toTxt ? tmin : null;
      st.cFrom = fromTxt; st.cTo = toTxt; save(LS, st);
      if (uniOn()) {
        clearAll();
        if (fromTxt) announce(fromTxt, toTxt);
        // TODO 320: dzień spoza rozkładu komunikacji miejskiej — planer szuka samymi pociągami
        var dFar = root.querySelector("#gzCDate"), rgF = index.range || [];
        if (fromTxt && dFar && dFar.value && rgF[1] && dFar.value > rgF[1]) {
          root.querySelector("#gzCRes").innerHTML = '<div class="gz-warn">' + esc(T("gzm.uDateRange", { a: rgF[0], b: rgF[1] }, "Rozkład GZM mam na dni {a} – {b}.")) + "</div>";
          window.dispatchEvent(new CustomEvent("gzmfar", { detail: { from: fromTxt, to: toTxt, date: dFar.value, time: C.fmt(tmin), by: arrBy != null, last: rgF[1] } }));
          return;
        }
        var fsU = stationByName(fromTxt);
        if (fsU && !toTxt) { var dU = root.querySelector("#gzCDate"); cfg.date = dU && dU.value && dU.value !== warsawNow().date ? dU.value : null; goA(fsU, tmin); return; }
        setMode("C");
        if (fromTxt && !toTxt) { fromOnlyDeps(fromTxt, tmin, (root.querySelector("#gzCDate") || {}).value || warsawNow().date); return; }
        if (!fromTxt || !toTxt) { root.querySelector("#gzCRes").innerHTML = '<div class="gz-warn">' + esc(T("gzm.uNeed", null, "Wpisz, skąd i dokąd jedziesz. Samą stację w „Skąd” (puste „Dokąd”) — pokażę odjazdy autobusów i tramwajów spod niej.")) + "</div>"; return; }
      }
      if (!fromTxt || !toTxt || !window.GzmRaptor) return searchCOld();
      var res = root.querySelector("#gzCRes"), date = warsawNow().date;
      viaNote(res, "");
      var dSel = uniOn() && root.querySelector("#gzCDate");
      if (dSel && dSel.value) {
        if ((dSel.max && dSel.value > dSel.max) || dSel.value < date) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.uDateRange", { a: dSel.min, b: dSel.max }, "Rozkład GZM mam na dni {a} – {b}.")) + "</div>"; return; }
        date = dSel.value;
      }
      var uniS = uniOn();
      // każde „Szukaj” zaczyna od zera: bez starych wyników (odświeżanie co 5 s nie może ich wstawić z powrotem)
      if (uniS) { clearAll(); }
      res.innerHTML = '<div class="gz-empty' + (uniS ? " gz-searching" : "") + '">' + (uniS ? "🔎 " : "") + esc(T("gzm.cSearching", null, "Układam podróż: dojazd, pociąg, dojazd do celu…")) + "</div>";
      if (uniS) {
        searchBusy(true);
        var sr = res.querySelector(".gz-searching"), ry = sr.getBoundingClientRect();
        if (ry.top < 80 || ry.bottom > window.innerHeight) window.scrollTo({ top: Math.max(0, ry.top + window.pageYOffset - window.innerHeight / 3), behavior: "smooth" });
        scrollToFirst(res);
        // TODO 321: przycisk czeka tak długo, jak trwa szukanie; po 45 s zamiast kręcącego się napisu — komunikat i „Spróbuj ponownie”
        var stopBusy = setInterval(function () { if (!res.querySelector(".gz-searching")) { clearInterval(stopBusy); clearTimeout(slowT); searchBusy(false); } }, 200);
        var slowT = setTimeout(function () {
          if (!sr.isConnected) return;   // to szukanie już się skończyło albo zaczęło się nowe
          clearInterval(stopBusy); searchBusy(false);
          res.innerHTML = '<div class="gz-empty">⚠️ ' + esc(T("gzm.uSlow", null, "Szukanie trwa za długo. Spróbuj ponownie.")) +
            '<div style="margin-top:10px"><button type="button" class="gz-btn" data-retry="1">🔄 ' + esc(T("gzm.uRetry", null, "Spróbuj ponownie")) + "</button></div></div>";
          res.querySelector("[data-retry]").addEventListener("click", function () { searchCGo(); });
        }, 45000);
      }
      var fromPlace = null, toPlace = null;
      Promise.all([resolvePlace(fromTxt), resolvePlace(toTxt)]).then(function (pp) { fromPlace = pp[0]; toPlace = pp[1]; return Promise.all([getNet(date), getRt(), authorOn() ? getEgress().catch(function () { return null; }) : null, bkModeC(date) ? BikesNear.ready() : null]); }, function (e) {
        var m = String(e && e.message || "");
        if (m.indexOf("addr:") === 0) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.uNoAddr", { a: m.slice(5) }, "Nie znalazłem adresu „{a}” (szukam na Śląsku). Dopisz miasto, np. „Opolska 5, Tarnowskie Góry”.")) + "</div>"; throw "handled"; }
        res.innerHTML = m.indexOf("unset:") === 0 ? '<div class="gz-warn">' + esc(T("gzm.pUnset", { p: PL_TOK[m.slice(6)] }, "Najpierw ustaw miejsce {p} — poniżej, w „Moje miejsca”.")) + "</div>" : gpsErrHtml(m);
        throw "handled";
      }).then(function (r) {
        var net = r[0], code = GzmRaptor.byCode(net);
        net._excl = exclOf(); net._hide = hideOf(); net._pace = paceF();
        var ps = planSet() || {}, minT = +ps.transfer > 3 ? +ps.transfer : 0, direct = !!ps.direct;   // TODO 339 (3 min = jak dotąd)
        net._min = minT; net._direct = direct;
        if (fromPlace) placeReach(net, fromPlace);
        if (toPlace) placeReach(net, toPlace);
        var fromSt = fromPlace ? null : stationByName(fromTxt), toSt = toPlace ? null : stationByName(toTxt);
        var fN = fromSt || fromPlace ? (fromPlace ? [] : null) : netNames(net, fromTxt), tN = toSt || toPlace ? (toPlace ? [] : null) : netNames(net, toTxt);
        // „GZM + Kraków”: fragment nazwy pasuje w obu miastach → bierzemy miasto po drugiej stronie podróży niż drugi koniec
        var cross = false, stopK = function (s) { return s >= net.j.kS; }, inK = function (pl, st2, nn) {   // TODO 182: po sieci przystanku, nie po długości geograficznej (MLD sięga Oświęcimia i Kęt)
          if (pl) { var ns = (pl.stops || []).slice().sort(function (a, b) { return a.walk - b.walk; })[0]; return ns ? stopK(ns.s) : farK(pl); }
          if (st2) return !!krkIds[st2.id] || (!(st2.s || []).length && farK(st2));
          return nn.length ? stopK(net.byName[nn[0]][0]) : null;
        };
        if (mix) {
          var nameK = function (n) { return stopK(net.byName[n][0]); }, both = function (nn) { return !!nn && nn.some(nameK) && !nn.every(nameK); };
          if (both(fN) && !both(tN)) { var tk = inK(toPlace, toSt, tN || []); fN = fN.filter(function (n) { return nameK(n) !== tk; }); }
          if (both(fN)) { var f1 = nameK(fN[0]); fN = fN.filter(function (n) { return nameK(n) === f1; }); }
          if (both(tN)) { var fk1 = inK(fromPlace, fromSt, fN || []); tN = tN.filter(function (n) { return nameK(n) !== fk1; }); }
          cross = inK(fromPlace, fromSt, fN || []) !== inK(toPlace, toSt, tN || []);
        }
        if (fromPlace && !fromPlace.stops.length && !Object.keys(fromPlace.walkSt).length) { farPlace(res, net, fromPlace, "#gzCFrom"); return; }
        if (toPlace && !toPlace.stops.length && !Object.keys(toPlace.walkSt).length) { farPlace(res, net, toPlace, "#gzCTo"); return; }
        if (!fromSt && !fromPlace && !fN.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNoTo", { d: fromTxt }, "Nie znam przystanku „{d}”.")) + "</div>"; return; }
        if (!toSt && !toPlace && !tN.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNoTo", { d: toTxt }, "Nie znam przystanku „{d}”.")) + "</div>"; return; }
        if (arrBy != null) {   // „Przyjazd do”: zaczynamy szukać odpowiednio wcześniej (zależnie od odległości)
          var endPt = function (pl, s2, nn) { if (pl || s2) return pl || s2; var i0 = net.byName[nn[0]][0]; return { lat: net.lat[i0], lon: net.lon[i0] }; };
          var e1 = endPt(fromPlace, fromSt, fN), e2 = endPt(toPlace, toSt, tN), km = havM(e1.lat, e1.lon, e2.lat, e2.lon) / 1000;
          tmin = Math.max(0, arrBy - Math.round(Math.min(600, 100 + 1.7 * (isFinite(km) ? km : 250))));
          if (date === warsawNow().date) tmin = Math.max(tmin, Math.floor(warsawNow().min));
        }
        var withStops = (index.stations || []).filter(function (x) { return x.s && x.s.length; });
        // stacje przy starcie: gdzie najwcześniej będę na peronie (cała sieć, do 1 przesiadki)
        var accSt, platAt = {};
        if (fromSt) accSt = [fromSt];
        else {
          var star = GzmRaptor.reachAll(net, fromPlace ? { fromStops: fromPlace.stops.map(function (x) { return { s: x.s, t: tmin + x.walk }; }), dep: tmin, rt: rt, maxTransfers: 1 } : { from: fN, dep: tmin, rt: rt, maxTransfers: 1 }) || [];
          accSt = (index.stations || []).filter(function (x) { return (x.s && x.s.length) || (fromPlace && fromPlace.walkSt[x.id] != null); }).map(function (x) {
            var best = 1e9; (x.s || []).forEach(function (p) { var i = code[p[0]], pw = poleWalk(p).min; if (i != null && star[i] + pw < best) best = star[i] + pw; });
            if (fromPlace && fromPlace.walkSt[x.id] != null) best = Math.min(best, tmin + fromPlace.walkSt[x.id]);
            platAt[x.id] = best; return { st: x, plat: best };
          }).filter(function (x) { return x.plat < 1e8 && (!toSt || x.st.id !== toSt.id); }).sort(function (a, b) { return a.plat - b.plat; }).slice(0, 3).map(function (x) { return x.st; });
        }
        // stacje przy celu: najbliższe celowi (w linii prostej) stacje z przystankami GZM
        var egrSt;
        if (toSt) egrSt = [toSt];
        else {
          var d0 = toPlace ? -1 : net.byName[tN[0]][0], la = toPlace ? toPlace.lat : net.lat[d0], lo = toPlace ? toPlace.lon : net.lon[d0];
          egrSt = (index.stations || []).filter(function (x) { return (x.s && x.s.length) || (toPlace && toPlace.walkSt[x.id] != null); }).map(function (x) { return { st: x, d: Math.pow(x.lat - la, 2) + Math.pow((x.lon - lo) * 0.64, 2) }; })
            .filter(function (x) { return !fromSt || x.st.id !== fromSt.id; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 2).map(function (x) { return x.st; });
          // notatka 21.11 (profil autora): także stacje, z których komunikacją najkrócej do celu (egress.json) — np. Bytom
          // (623 spod Dworca, 3 min z peronu) zamiast tylko najbliższych w linii prostej (Bytom Karb, 12 min pieszo z przesiadką)
          if (authorOn() && egressIx) {
            var names = toPlace ? toPlace.stops.slice(0, 12).map(function (q) { return net.name[q.s]; }) : tN, best2 = {};
            names.forEach(function (nm) { (egressIx[nm] || []).forEach(function (e) { var w = toPlace ? ((toPlace.stops.find(function (q) { return net.name[q.s] === nm; }) || {}).walk || 0) : 0; if (best2[e[0]] == null || e[1] + w < best2[e[0]]) best2[e[0]] = e[1] + w; }); });
            Object.keys(best2).sort(function (a, b) { return best2[a] - best2[b]; }).forEach(function (id) {
              if (egrSt.length >= 3) return;
              var x = (index.stations || []).find(function (y) { return String(y.id) === String(id); });
              if (x && x.s && x.s.length && !egrSt.some(function (y) { return y.id === x.id; }) && (!fromSt || x.id !== fromSt.id)) egrSt.push(x);
            });
          }
        }
        // Kraków: Kraków Główny zawsze wśród stacji — tam staje większość pociągów, a do dalszych osiedli bywa szybciej komunikacją
        // z przesiadką niż pociągiem do stacji najbliższej celu (7.12, Tarnowskie Góry → Tyniec: 9:19 zamiast 9:36 przez Skawinę)
        if (krk || (mix && !cross)) {
          var kg = krk || inK(fromPlace, fromSt, fN || []) ? stationByName(HUB) : null;
          if (kg && !toSt && (!fromSt || fromSt.id !== kg.id)) egrSt = [kg].concat(egrSt.filter(function (x) { return x.id !== kg.id; }));
          if (kg && !fromSt && (!toSt || toSt.id !== kg.id)) accSt = [kg].concat(accSt.filter(function (x) { return x.id !== kg.id; }));
        }
        // TODO 338: cel to nie stacja → z pociągu wysiadasz na stacji „przez” i dalej jedziesz komunikacją; cel to stacja → „przez” dostaje wyszukiwarka pociągów
        var via = viaFor(fromTxt, toTxt), viaOn = false, viaRail = null;
        if (via.length) {
          var vs = stationByName(via[0]);
          if (!modes().train) viaNote(res, "🔀 Przez " + via[0] + ": pociąg jest odznaczony, więc stacja „przez” nie jest uwzględniona.");
          else if (toSt) { viaOn = true; viaRail = via.join(","); viaNote(res, "🔀 Przez: " + via.join(", ")); }
          else if (vs && (!fromSt || fromSt.id !== vs.id) && ((vs.s && vs.s.length) || (toPlace && toPlace.walkSt[vs.id] != null))) {
            viaOn = true; egrSt = [vs]; viaNote(res, "🔀 Przez " + vs.n + ": pociągiem do tej stacji, dalej komunikacją albo pieszo." + (via.length > 1 ? " Uwzględniam tylko pierwszą stację „przez”." : ""));
          } else viaNote(res, "🔀 Przez " + via[0] + ": tej stacji nie umiem tu uwzględnić (nie mam przy niej przystanków) — pokazuję wyniki bez niej.");
        }
        var combos = [];
        accSt.forEach(function (a) { egrSt.forEach(function (e) { if (a.id !== e.id) combos.push({ a: { st: a }, e: { st: e } }); }); });
        // każda stacja wysiadki choć raz (z najlepszą stacją wsiadania), potem reszta — przy limicie zapytań do PLK
        if (authorOn() && egrSt.length > 2) { var first = egrSt.map(function (e) { return combos.find(function (c) { return c.e.st.id === e.id; }); }).filter(Boolean); combos = first.concat(combos.filter(function (c) { return first.indexOf(c) < 0; })); }
        if (cross) {
          // między miastami: Kraków Główny zawsze, a w GZM także Katowice (stąd jedzie najwięcej pociągów), o ile to nie za daleko
          var fK = inK(fromPlace, fromSt, fN || []), kM = stationByName(HUB), kt = stationByName("Katowice");
          var lead = function (l, h) { return h ? [h].concat(l.filter(function (x) { return x.id !== h.id; })).slice(0, 3) : l; }, tail = function (l, h) { return h && !l.some(function (x) { return x.id === h.id; }) ? l.slice(0, 2).concat([h]) : l; };
          if (!fromSt) { if (fK) accSt = lead(accSt, kM); else if (kt && accSt[0] && platAt[kt.id] <= platAt[accSt[0].id] + 45) accSt = tail(accSt, kt); }
          if (!toSt) {
            if (!fK) egrSt = lead(egrSt, kM);
            else { var tp = toPlace || { lat: net.lat[net.byName[tN[0]][0]], lon: net.lon[net.byName[tN[0]][0]] }; if (kt && havM(tp.lat, tp.lon, kt.lat, kt.lon) <= 20000) egrSt = tail(egrSt, kt); }
          }
          // najpierw wszystkie stacje w GZM z główną stacją w Krakowie, potem dalsze stacje krakowskie
          combos = []; var gS = fK ? egrSt : accSt, kS = fK ? accSt : egrSt, hub = gS.find(function (x) { return kt && x.id === kt.id; }) || gS[0];
          var pair = function (g, k) { if (g && k) combos.push(fK ? { a: { st: k }, e: { st: g } } : { a: { st: g }, e: { st: k } }); };
          gS.forEach(function (g) { pair(g, kS[0]); }); kS.slice(1).forEach(function (k) { pair(hub, k); });
        }
        combos = combos.slice(0, authorOn() && egrSt.length > 2 || cross ? 5 : 4);
        if (bkModeC(date)) combos = combos.concat(bkCombos(net, { fromSt: fromSt, toSt: toSt, fromPlace: fromPlace, toPlace: toPlace, fN: fN, tN: tN }, accSt, egrSt));
        if (!modes().train) combos = [];   // pociąg odznaczony — bez zapytań do PLK
        var date2 = date;
        return Promise.all(combos.map(function (cb) {
          var q = new URLSearchParams({ from: cb.a.st.n, to: cb.e.st.n, date: date2, time: C.fmt(cross && platAt[cb.a.st.id] < 1430 ? Math.max(tmin, Math.floor(platAt[cb.a.st.id]) - 10) : tmin), transferMinutes: (planSet() || {}).transfer || "3" });
          if (arrBy != null) q.set("arrive", C.fmt(arrBy));
          if (viaRail) q.set("via", viaRail);
          if (direct) q.set("maxTransfers", "0");
          return railFetch(q, cb.a.st, cb.e.st).then(function (pl) {
            return { cb: cb, its: (pl && pl.itineraries) || [], query: pl && pl.query };
          }).catch(function () { return null; });
        })).then(function (parts) {
          stayOn(parts.filter(Boolean));
          cState = { mm: true, via: viaOn, minT: minT, direct: direct, by: arrBy, cross: cross, net: net, code: code, fN: fN, tN: tN, fromSt: fromSt, toSt: toSt, fromPlace: fromPlace, toPlace: toPlace, uni: uniOn(), parts: parts.filter(Boolean), tmin: tmin, date: date, more: {}, tDelay: {}, cache: {},
            live: date === warsawNow().date && tmin >= Math.floor(warsawNow().min) - 5, netFrom: (!fromSt && !toSt) ? fN : null, netTo: (!fromSt && !toSt) ? tN : null };
          renderC(); trainLiveC();
        });
      }).catch(function (e) { if (e !== "handled") searchCOld(); });
    }
    // ===== 30.11 (prośba, NA RAZIE PROFIL AUTORA): Twój czas dojścia peron ↔ przystanek przy stacji (np. Katowice → Kopernika Dworzec 3 min)
    // localStorage gzmPlatWalksV1 + profil gzmPlatWalks { "idStacji|nazwa przystanku": minuty }; zapis: pobierz profil → zmień jeden wpis → wyślij
    var PW_LS = "gzmPlatWalksV1", myWalkEdit = null;
    // ===== TODO 142 (1.12, prośba autora, notatka m7p4im): każdy wybiera wygląd godzin — planowa z odchyleniem (09:59⁺³, jak dotąd)
    // albo godzina z uwzględnieniem opóźnienia w kolorze opóźnienia (zielony do +2, żółty od +3, czerwony od +10, niebieski przed czasem),
    // z małą przekreśloną planową. Zapis lokalnie + w profilu (gzmRealTimes), więc ten sam wybór na każdym urządzeniu.
    var RT_LS = "gzmRealTimesV1";
    function realTimes() { return load(RT_LS, false) === true; }
    function setRealTimes(on) {
      save(RT_LS, !!on);
      if (profOn() && ProfileSync.push) ProfileSync.push({ gzmRealTimes: on ? true : null });
    }
    // axis = oś czasu (wąska kolumna): planowa przekreślona + wartość opóźnienia w małej linii NAD godziną rzeczywistą
    function v3Time(plan, d, axis) {
      if (plan == null) return "";
      if (!realTimes() || d == null || !isFinite(d)) return C.fmt(plan) + v3Sup(d);
      var c = d < 0 ? "#7cc4ff" : d >= 10 ? "#ff8080" : d >= 3 ? "#fbbf24" : "#4ade80";
      var real = '<span class="v3-rt" style="color:' + c + '" title="' + esc(d > 0 ? T("gzm.v3Late", { n: d }, "opóźnienie {n} min").replace("{n}", d) : d < 0 ? T("gzm.v3Early", { n: -d }, "przed czasem {n} min").replace("{n}", -d) : T("gzm.v3OnTime", null, "punktualnie (na żywo)")) + '">' + C.fmt(plan + d) + "</span>";
      if (!d) return real;
      var dv = '<b class="v3-rd" style="color:' + c + ';font-size:.8em">' + (d > 0 ? "+" + d : "−" + (-d)) + "</b>";   // prośba 1.12: wartość opóźnienia też widoczna
      return axis ? '<span class="v3-pl"><s>' + C.fmt(plan) + "</s> " + dv + "</span>" + real : '<s class="v3-pl">' + C.fmt(plan) + "</s> " + real + " " + dv;
    }
    function rtPrefsHtml() {
      if (!v3On()) return "";
      var on = realTimes(), b = function (v, lbl) { return '<button type="button" class="gz-btn' + (on === v ? "" : " sec") + '" data-rtmode="' + (v ? 1 : 0) + '" style="padding:4px 10px;margin:2px">' + (on === v ? "✓ " : "") + esc(lbl) + "</button>"; };
      return '<div class="gz-rt" style="margin-top:8px"><span class="gz-modes-l">' + esc(T("gzm.rtLbl", null, "🕒 Godziny w wynikach:")) + "</span> " +
        b(false, T("gzm.rtPlan", null, "planowa z odchyleniem (09:59⁺³)")) + b(true, T("gzm.rtReal", null, "z uwzględnieniem opóźnienia (10:02)")) + "</div>";
    }
    function platWalks() { return v3On() ? load(PW_LS, {}) || {} : {}; }
    function setPlatWalk(k, v) {
      var o = load(PW_LS, {}) || {}; if (v == null) delete o[k]; else o[k] = v; save(PW_LS, o);
      if (profOn() && ProfileSync.pull) ProfileSync.pull().then(function (d) {
        var cur = d && d.gzmPlatWalks && typeof d.gzmPlatWalks === "object" ? d.gzmPlatWalks : {};
        if (v == null) delete cur[k]; else cur[k] = v;
        ProfileSync.push({ gzmPlatWalks: Object.keys(cur).length ? cur : null });
      }).catch(function () {});
    }
    function myWalkHtml(pw) {
      if (!v3On()) return "";
      if (myWalkEdit !== pw.k) return ' <button type="button" class="btn-sm secondary" data-mywalk="' + esc(pw.k) + '" style="padding:2px 8px;font-size:12px">⏱️ ' + esc(T("gzm.myWalkBtn", null, "mój czas")) + "</button>";
      var cur = platWalks()[pw.k], b = [];
      for (var m = 1; m <= 8; m++) b.push('<button type="button" class="btn-sm ' + (cur === m ? "" : "secondary") + '" data-mywset="' + m + '" style="padding:3px 9px;min-width:34px">' + m + "</button>");
      return '<div data-mywbox="' + esc(pw.k) + '" style="margin:6px 0 2px;display:flex;flex-wrap:wrap;gap:5px;align-items:center"><span style="color:#cfe0f5">' + esc(T("gzm.myWalkQ", null, "Ile idziesz (min)?")) + "</span>" + b.join("") +
        (cur != null ? '<button type="button" class="btn-sm secondary" data-mywset="x" style="padding:3px 9px">↺ ' + esc(T("gzm.myWalkReset", null, "wg mapy")) + "</button>" : "") +
        '<button type="button" class="btn-sm secondary" data-mywset="c" style="padding:3px 9px">✕</button></div>';
    }
    root.addEventListener("click", function (e) {
      var o = e.target.closest("[data-mywalk]");
      if (o) { e.stopPropagation(); e.preventDefault(); myWalkEdit = o.getAttribute("data-mywalk"); rerender(); return; }
      var sb = e.target.closest("[data-mywset]"); if (!sb) return;
      e.stopPropagation(); e.preventDefault();
      var box = sb.closest("[data-mywbox]"), k = box && box.getAttribute("data-mywbox"), v = sb.getAttribute("data-mywset");
      myWalkEdit = null;
      if (!k || v === "c") { rerender(); return; }
      setPlatWalk(k, v === "x" ? null : +v);
      if (cState) { cState.cache = {}; cState.netRes = null; }
      rerender();
    }, true);
    // słupki stacji: indeks w sieci + dojście peron ↔ słupek (górna granica)
    function poleWalk(p) { return window.GzmWalkAdj(p[3], p[4] == null || p[4] === -2 ? undefined : p[4], p[5]); }
    function polesOf(stn) { var out = [], pwMine = platWalks(); (stn.s || []).forEach(function (p) { var i = cState.code[p[0]]; if (i == null) return; var a = poleWalk(p), ov = pwMine[stn.id + "|" + cState.net.name[i]]; out.push(ov != null ? { s: i, walk: ov, mine: true, chk: false } : { s: i, walk: a.min, warn: a.warn, chk: p[6] === 1 }); });
      if (walkPrefs().noStairs && out.some(function (x) { return x.warn !== "stairs"; })) out = out.filter(function (x) { return x.warn !== "stairs"; });
      return out; }
    // wiersz podróży GZM (może mieć przesiadki), z dopiskiem i statusem
    function jRow(jn, extra, status) {
      if (tripExpandOn()) return jRow2(jn, extra, status);
      var rides = jn.legs.filter(function (l) { return l.type === "ride"; }), r0 = rides[0];
      var inMin = Math.round(r0.dep - nowOn(cState.date));
      var legs = jn.legs.map(function (l) {
        if (l.type === "walk") return "🚶 " + l.min + (l.fromName && !l.from && l.from !== 0 ? " " + esc(l.toName && l.fromName.charAt(0) > "~" ? "→ " + l.toName : "") : "");
        return "<b>" + esc(l.line) + "</b> " + C.fmt(l.dep) + " " + esc(l.fromName) + " → " + esc(l.toName) + " " + C.fmt(l.arr) + (l.live && l.delay ? " (+" + l.delay + ")" : "");
      }).join(" · ");
      var stTxt = status === "ok" ? "🟢 " + T("gzm.st.ok", null, "zdążysz") : status === "tight" ? "🟡 " + T("gzm.st.tight", null, "na styk") : status === "missed" ? "🔴 " + T("gzm.cTooLate", null, "za późno na ten pociąg") : "";
      return '<div class="gz-dep ' + (status || "ok") + '">' +
        '<div class="gz-line ' + r0.kind + '">' + esc(r0.line) + "<small>" + TYPE_ICON[r0.kind] + (rides.length > 1 ? " +" + (rides.length - 1) : "") + "</small></div>" +
        '<div class="gz-main"><div class="gz-stop" style="white-space:normal;color:#fff">' + legs + "</div>" + (extra ? '<div class="gz-stop" style="white-space:normal">' + extra + "</div>" : "") + "</div>" +
        '<div class="gz-right"><div class="gz-t">' + ((r0.live && r0.delay) ? '<span class="plan-strike">' + C.fmt(r0.depPlan) + "</span> " : "") + C.fmt(r0.dep) + '</div><div class="gz-in">' + (inMin > 180 || inMin < -1 ? "" : inMin <= 0 ? esc(T("gzm.now", null, "teraz")) : esc(T("gzm.inMin", { n: inMin }, "za {n} min"))) + "</div>" + (stTxt ? '<div class="gz-in gz-st-' + status + '">' + esc(stTxt) + "</div>" : "") + "</div></div>";
    }
    // podróż RAPTOR-a z miejsca/do miejsca: dopisz dojście pieszo na początku/końcu (i przesuń przyjazd)
    function withPlaceWalks(jn, fromPl, toPl) {
      if (fromPl) {
        var r0 = jn.legs.find(function (l) { return l.type === "ride"; }), w0 = fromPl.stops.find(function (x) { return x.s === (jn.legs[0].type === "walk" ? jn.legs[0].from : r0.from); });
        if (w0) { jn.legs.unshift({ type: "walk", min: w0.walk, measured: !!w0.measured, fixed: !!w0.fixed, far: !!w0.far, dist: w0.d, fromName: fromPl.label, toName: S_name(jn.legs[0].type === "walk" ? jn.legs[0].from : r0.from), pa: placePt(fromPl), pb: stopPt(jn.legs[0].type === "walk" ? jn.legs[0].from : r0.from) }); jn.leave = (jn.legs[1].type === "walk" ? r0.dep - jn.legs[1].min : r0.dep) - w0.walk; }
      }
      if (toPl) {
        var last = jn.legs[jn.legs.length - 1], w1 = toPl.stops.find(function (x) { return x.s === last.to; });
        if (w1) { jn.legs.push({ type: "walk", min: w1.walk, measured: !!w1.measured, fixed: !!w1.fixed, far: !!w1.far, dist: w1.d, fromName: S_name(last.to), toName: toPl.label, pa: stopPt(last.to), pb: placePt(toPl) }); jn.arr += w1.walk; }
      }
      return jn;
    }
    function S_name(i) { return cState.net.name[i]; }
    function fromOpts(S, t) { return S.fromPlace ? { fromStops: S.fromPlace.stops.map(function (x) { return { s: x.s, t: t + x.walk }; }), dep: t } : { from: S.fN, dep: t }; }
    function jRow2(jn, extra, status) {
      var rides = jn.legs.filter(function (l) { return l.type === "ride"; }), r0 = rides[0], k = jKey(jn);
      var inMin = Math.round(r0.dep - nowOn(cState.date));
      var fin = String(extra || "").replace(/^🚉 /, "").replace(/^🏁 /, esc(T("gzm.bArrive", null, "na miejscu")) + " ");
      var stTxt = status === "ok" ? "🟢 " + T("gzm.st.ok", null, "zdążysz") : status === "tight" ? "🟡 " + T("gzm.st.tight", null, "na styk") : status === "missed" ? "🔴 " + T("gzm.cTooLate", null, "za późno na ten pociąg") : "";
      return '<div class="gz-dep ' + (status || "ok") + '" data-tripx="' + esc(k) + '" style="grid-template-columns:minmax(0,1fr) auto">' +
        '<div class="gz-main">' + legsHtml(jn) + (fin ? '<div class="gz-fin">' + fin + "</div>" : "") +
        '<div class="gz-tap">' + esc(tripOpen[k] ? T("gzm.tHide", null, "▲ zwiń trasę") : T("gzm.tShow", null, "▼ trasa kursu i gdzie jest teraz")) + "</div></div>" +
        '<div class="gz-right"><div class="gz-t">' + ((r0.live && r0.delay) ? '<span class="plan-strike">' + C.fmt(r0.depPlan) + "</span> " : "") + C.fmt(r0.dep) + '</div><div class="gz-in">' + (inMin > 180 || inMin < -1 ? "" : inMin <= 0 ? esc(T("gzm.now", null, "teraz")) : esc(T("gzm.inMin", { n: inMin }, "za {n} min"))) + "</div>" + (stTxt ? '<div class="gz-in gz-st-' + status + '">' + esc(stTxt) + "</div>" : "") + "</div></div>" +
        (tripOpen[k] ? tripsOfJourney(jn) : "");
    }
    // ===== Pociągi w karcie podróży (TEST — tylko profil autora) =====
    var trainRun = {};
    function trainRunsHtml(it, date) {
      var html = (it.legs || []).map(function (l, i) {
        var k = date + "|" + (l.scheduleId || "") + "|" + l.orderId, c = trainRun[k];
        var head = "<h5>🚆 " + esc((((l.train && l.train.category) || "") + " " + ((l.train && l.train.number) || "")).trim()) + " · " + esc(l.board.stationName) + " → " + esc(l.alight.stationName) + "</h5>";
        if (!l.orderId) return head + '<div class="gz-sub">' + esc(T("gzm.tNone", null, "Brak danych o biegu tego kursu.")) + "</div>";
        if (!c || (Date.now() - c.at > 120000 && !c.loading)) {
          trainRun[k] = { at: Date.now(), loading: true };
          var q = new URLSearchParams({ scheduleId: l.scheduleId || "", orderId: l.orderId, operatingDate: date, train: (l.train && l.train.number) || "" });
          fetch("/api/train-details?" + q, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { trainRun[k] = { at: Date.now(), d: d }; rerender(); })
            .catch(function () { trainRun[k] = { at: Date.now(), d: null }; rerender(); });
          return head + '<div class="gz-sub">' + esc(T("gzm.tLoading", null, "Wczytuję bieg kursu…")) + "</div>";
        }
        if (c.loading) return head + '<div class="gz-sub">' + esc(T("gzm.tLoading", null, "Wczytuję bieg kursu…")) + "</div>";
        var route = c.d && Array.isArray(c.d.route) ? c.d.route : null;
        if (!route || !route.length) return head + '<div class="gz-sub">' + esc(T("gzm.tNone", null, "Brak danych o biegu tego kursu.")) + "</div>";
        var nb = normName(l.board.stationName), na = normName(l.alight.stationName), lastC = -1;
        route.forEach(function (r, j) { if (r.status === "confirmed") lastC = j; });
        var pos = c.d.lastConfirmedStation ? '<div class="gz-trip-pos">📍 ' + esc(T("gzm.tTrainPos", { s: c.d.lastConfirmedStation.station || c.d.lastConfirmedStation, n: c.d.delay || 0 }, "ostatnio potwierdzony: {s} · opóźnienie {n} min")) + "</div>" : '<div class="gz-trip-pos nl312" style="color:var(--muted)">' + esc(T("gzm.tNoPos", null, "brak pozycji na żywo — nie wiadomo, czy jest opóźniony")) + "</div>";
        var rows = route.map(function (r, j) {
          var nm = normName(r.stationName), me = nm === nb || nm === na;
          // na stacji wysiadki — przyjazd, w pozostałych — odjazd
          var useArr = nm === na && !!r.plannedArrival;
          var plan = useArr ? r.plannedArrival : (r.plannedDeparture || r.plannedArrival || r.plannedTime || "");
          var real = r.status === "confirmed" ? (useArr ? r.actualArrival : (r.actualDeparture || r.actualArrival || r.actualTime)) : (useArr ? r.forecastArrival : (r.forecastDeparture || r.forecastArrival || ""));
          var t = real && real !== plan ? '<span class="plan-strike">' + esc(plan) + "</span> " + esc(real) : esc(plan);
          return '<div class="gz-tr' + (j <= lastC ? " past" : "") + (me ? " me" : "") + (j === lastC ? " here" : "") + '"><div>' + t + "</div><div>" + (j === lastC ? "📍 " : "") + esc(r.stationName) + (r.platform && r.platform !== "-" ? ' <span style="color:var(--muted);font-weight:400">· ' + esc(platBus(r.platform) || T("gzm.tPlat", { p: r.platform }, "peron {p}")) + "</span>" : "") + "</div></div>";
        });
        // TODO 60 (dla wszystkich od v6.32): stacje przed wsiadaniem i po wysiadce schowane — rozwinięcie jednym stuknięciem
        var ib = -1, ia = -1;
        route.forEach(function (r, j) { var nm = normName(r.stationName); if (ib < 0 && nm === nb) ib = j; else if (ib >= 0 && ia < 0 && nm === na) ia = j; });
        if (ib >= 0 && ia > ib && (ib > 0 || ia < route.length - 1)) {
          var fold = function (part, side, n) {
            if (!part.length) return "";
            var mk = "rt|" + side + "|" + k;
            return '<details class="gz-rt-more" data-mk="' + esc(mk) + '"' + (moreOpen[mk] ? " open" : "") + '><summary>' +
              esc(side === "b" ? T("gzm.tBefore", { n: n }, "▸ wcześniejsze stacje pociągu ({n})") : T("gzm.tAfter", { n: n }, "▸ dalsze stacje pociągu ({n})")) + "</summary>" + part.join("") + "</details>";
          };
          return head + pos + fold(rows.slice(0, ib), "b", ib) + rows.slice(ib, ia + 1).join("") + fold(rows.slice(ia + 1), "a", route.length - 1 - ia);
        }
        return head + pos + rows.join("");
      }).join("");
      return '<div class="gz-trip">' + html + "</div>";
    }
    // ===== Wygląd v2: karty jak w „Pilnowanych” (dla wszystkich od 2.11.2026; stary wygląd usunięty — TODO 10) =====
    var V2ST = { ok: "s-ok", tight: "s-risk", missed: "s-broken", cancelled: "s-cancelled" };
    function v2StTxt(st) { return st === "ok" ? "🟢 " + T("gzm.st.ok", null, "zdążysz") : st === "tight" ? "🟡 " + T("gzm.st.tight", null, "na styk") : st === "cancelled" ? "⚫ " + T("gzm.st.cancelled", null, "odwołany") : "🔴 " + T("gzm.st.missed", null, "nie zdążysz"); }
    function v2Dl(live, delay) {
      if (!live) return ' <span class="src">' + esc(T("gzm.sched", null, "wg rozkładu")) + "</span>";
      return ' <span class="dl ' + (delay > 5 ? "vlate" : delay > 0 ? "late" : "ontime") + '">' + esc(delay ? (delay > 0 ? "+" : "") + delay + " min" : T("gzm.v2OnTime", null, "punktualnie")) + "</span>";
    }
    function v2Walk(l) {
      var marks = (l.far ? " " + farBadge() + esc(T("gzm.farDist", { d: kmTxt(l.dist || 0) }, "{d} — dalej niż zwykle")) : "") + (l.fixed ? " · " + esc(T("gzm.jFixed", null, "Twój czas")) : l.measured ? " · " + esc(T("gzm.jMeasured", null, "zmierzone")) : "");
      var path = l.fromName && l.toName ? esc(l.fromName) + " → " + esc(l.toName) : l.toName ? "→ " + esc(l.toName) : "";
      // mapka i oznaczenie: dla ostatniego odcinka między przystankami (po scaleniu — z części)
      var segs = (l.parts || [l]).filter(function (q) { return typeof q.from === "number" && typeof q.to === "number" && q.from !== q.to; }), sg = segs[segs.length - 1];
      var mb = sg ? mapBtn("data-swmap", sg.from + "|" + sg.to) : ptMapBtn(l.pa, l.pb);
      var fk = cState && cState.net && cState.net.fk, kinds = segs.map(function (q) { return q.road ? "o" : fk ? fk[q.from + "|" + q.to] : "o"; });
      if (authorOn() && segs.length && !l.measured && !l.fixed) {
        if (kinds.some(function (k) { return !k; })) marks += ' · <span title="' + esc(T("gzm.wEstT", null, "Mapa nie zna tu drogi — czas z odległości w linii prostej")) + '">≈ ' + esc(T("gzm.wEst", null, "szacunek")) + "</span>";
        else if (kinds.some(function (k) { return k === "r"; })) marks += ' · <span title="' + esc(T("gzm.wApxT", null, "Droga wzdłuż jezdni — mapa nie ma tu chodników ani przejść")) + '">≈ ' + esc(T("gzm.wApx", null, "przybliżone")) + "</span>";
      }
      return '<div class="leg v2-walk"><div class="leg-t">🚶 ' + l.min + ' min</div><div class="leg-st">' + esc(T("gzm.v2Walk", null, "pieszo")) + (path ? " · " + path : "") + marks + mb + "</div></div>";
    }
    function platWalk(min, from, to, mapVal, chk, extraBtn, via) {
      var mk = chk && authorOn() ? ' · <span title="' + esc(T("gzm.wChkT", null, "Na mapie brak schodów i przejścia podziemnego — czas może być zaniżony; pomiar stoperem pomoże")) + '">⚠️ ' + esc(T("gzm.wChk", null, "sprawdź")) + "</span>" : "";
      return '<div class="leg v2-walk"><div class="leg-t">🚶 ' + min + ' min</div><div class="leg-st">' + esc(T("gzm.v2Walk", null, "pieszo")) + " · " + esc(from) + " → " + esc(to) + (via ? ' <span style="color:var(--muted)">(' + esc(T("gzm.v2Via", { s: via }, "przez {s}")) + ")</span>" : "") + mk + mapBtn("data-pwmap", mapVal) + (extraBtn || "") + "</div></div>";
    }
    function v2Ride(l) {
      var dep = l.live && l.delay ? '<span class="plan-strike">' + C.fmt(l.depPlan) + "</span> " + C.fmt(l.dep) : C.fmt(l.dep);
      return '<div class="leg"><div class="leg-t">' + dep + "<small>" + C.fmt(l.arr) + "</small></div><div>" +
        '<div class="leg-train">' + (TYPE_ICON[l.kind] || "🚌") + " " + esc(l.line) + (l.head ? " → " + esc(l.head) : "") + "</div>" +
        '<div class="leg-st">' + esc(l.fromName + stTag(l.fromCode)) + " → " + esc(l.toName + stTag(l.toCode)) + v2Dl(l.live, l.delay) + "</div></div></div>";
    }
    function v2Train(l, arrReal) {
      var lab = ((l.train && l.train.category) || "") + " " + ((l.train && l.train.number) || "") + (l.train && l.train.name ? " " + l.train.name : "");
      var arr = arrReal != null && C.fmt(arrReal) !== l.alight.time ? '<span class="plan-strike">' + esc(l.alight.time) + "</span> " + C.fmt(arrReal) : esc(l.alight.time);
      return '<div class="leg"><div class="leg-t">' + esc(l.board.time) + "<small>" + arr + "</small></div><div>" +
        '<div class="leg-train">🚆 ' + esc(lab.trim()) + "</div>" + '<div class="leg-st">' + esc(l.board.stationName) + " → " + esc(l.alight.stationName) + "</div></div></div>";
    }
    function v2Xfer(st, txt) { return '<div class="xfer ' + (V2ST[st] || "s-ok") + '">' + (st === "tight" ? "🟡 " : st === "missed" ? "🔴 " : "🟢 ") + txt + "</div>"; }
    // odcinki podróży GZM (z przesiadkami między kursami)
    // TODO 66 (21.11): kolejne odcinki pieszo — jeden krok („pieszo 9 min · A → C”), mapka dla ostatniego odcinka między przystankami
    function mergeWalks(legs) {
      var out = [];
      legs.forEach(function (l) {
        var p = out[out.length - 1];
        if (l.type === "walk" && p && p.type === "walk") { out[out.length - 1] = Object.assign({}, p, { min: p.min + l.min, toName: l.toName, to: l.to, parts: (p.parts || [p]).concat([l]), measured: p.measured && l.measured, fixed: p.fixed && l.fixed }); }
        else out.push(l);
      });
      return out;
    }
    function v2Journey(jn) {
      var out = [], prevRide = null, walkBetween = 0;
      mergeWalks(jn.legs).forEach(function (l) {
        if (l.type === "walk") { if (prevRide) walkBetween += l.min; out.push(v2Walk(l)); return; }
        if (prevRide) {
          var slack = l.dep - prevRide.arr - walkBetween, st = slack >= 3 ? "ok" : slack >= 0 ? "tight" : "missed";
          // 0–1 min (dozwolone tylko na tym samym stanowisku / zintegrowanym przystanku) — graniczny czas: miga na czerwono
          var xh = v2Xfer(slack >= 0 && slack <= 1 ? "missed" : st, esc(T("gzm.v2XferBus", { s: l.fromName, n: slack }, "Przesiadka: {s}, zapas {n} min")));
          out.push(slack >= 0 && slack <= 1 ? xh.replace('class="xfer ', 'class="xfer edge ') : xh);
        }
        out.push(v2Ride(l)); prevRide = l; walkBetween = 0;
      });
      return out.join("");
    }
    function v2Btn(html) { return html.replace(/class="gz-btn sec"/g, 'class="btn-sm secondary"'); }
    function v2Foot(i, tKey, open, meta) {
      return '<div class="c-foot"><span class="c-meta">' + (meta || "") + '</span><span class="c-actions">' + gSaveBtn() +
        (i != null ? '<button type="button" class="btn-sm secondary" data-guard="' + i + '">🛡️ ' + esc(T("gzm.v2Guard", null, "Pilnuj")) + "</button>" : "") +
        (i != null ? v2Btn(remBtnHtml(v2Cur[i], i)) : "") +
        (v3On() ? "" : '<button type="button" class="btn-sm secondary" data-tx="' + esc(tKey) + '">' + esc(open ? T("gzm.v2Hide", null, "▲ Zwiń trasę") : T("gzm.v2Route", null, "▼ Trasa")) + "</button>") + "</span></div>";
    }
    var v2Cur = [], v2FootIdx = null;
    // ===== 30.11 (prośba, NA RAZIE PROFIL AUTORA): „📌 Zapisz” także w Pociąg + GZM — do tej samej listy 📌 Zapisane co pociągi
    // (planer/index.html słucha zdarzenia „gzmsave”; wpis: query {gzm:true…}, gzm = podsumowanie do wyświetlenia, conn = do „Pilnuj”, rail = pociągi do dzienniczka)
    var gSavedKeys = {};
    function gSaveBtn() {
      if (!v3On() || v2FootIdx == null || !v2Cur[v2FootIdx]) return "";
      var k = gSaveKey(v2Cur[v2FootIdx]), done = gSavedKeys[k] || (window.PlanerSaved && PlanerSaved.has(k));
      return '<button type="button" class="btn-sm secondary" data-gsave="' + v2FootIdx + '"' + (done ? " disabled" : "") + ">" + esc(done ? T("gzm.savedOk", null, "📌 Zapisane ✓") : T("gzm.saveBtn", null, "📌 Zapisz")) + "</button>";
    }
    function gTrainName(l) { var t = (l && l.train) || {}, sm = /^S\d+/.exec(t.name || ""); return ((sm ? sm[0] : t.category || "") + " " + (t.number || "")).trim(); }
    function gSaveKey(x) {
      var st = ceSteps(x, cState);
      return "gzm|" + cState.date + "|" + C.fmt(ceLeave(x)) + "|" + st.filter(function (q) { return q.k === "ride"; }).map(function (q) { return q.train ? gTrainName(q.leg) : q.line + "@" + C.fmt(q.depPlan); }).join(">");
    }
    function gSnap(x) {
      var S = cState, leave = ceLeave(x);
      return { leave: C.fmt(leave), arr: C.fmt(x.final), total: Math.round(x.final - leave), why: x.why || "",
        steps: ceSteps(x, S).filter(function (q) { return q.k === "walk" || q.k === "ride"; }).map(function (q) {
          if (q.k === "walk") return { k: "walk", min: q.min, to: String(q.to || ""), bike: q.bike ? true : undefined };
          return { k: "ride", train: !!q.train, icon: q.icon, line: q.train ? gTrainName(q.leg) || q.line : q.line, head: q.head || "", from: q.from, to: q.to,
            dep: C.fmt(q.depPlan), arr: C.fmt(q.arrPlan != null ? q.arrPlan : q.arr - (q.live ? (q.delay || 0) : 0)) };
        }) };
    }
    root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-gsave]"); if (!b) return;
      e.stopPropagation(); e.preventDefault();
      var x = v2Cur[+b.getAttribute("data-gsave")]; if (!x || !cState) return;
      var conn = null; try { conn = connOf(x); } catch (er) {}
      var f = root.querySelector("#gzCFrom"), t = root.querySelector("#gzCTo"), k = gSaveKey(x);
      window.dispatchEvent(new CustomEvent("gzmsave", { detail: { key: k,
        query: { gzm: true, city: opts.city, from: f ? f.value.trim() : "", to: t ? t.value.trim() : "", date: cState.date, time: C.fmt(Math.max(0, ceLeave(x) - 5)) },   // 5 min wcześniej — sam zapisany kurs ma się zmieścić w wynikach
        gzm: gSnap(x), conn: conn, rail: x.it && x.it.legs && x.it.legs.length ? x.it : null } }));
      gSavedKeys[k] = 1; b.disabled = true; b.textContent = T("gzm.savedOk", null, "📌 Zapisane ✓");
    }, true);
    // rozwinięte sekcje „Inne dojazdy…” — przetrwają odświeżanie wyników (co kilka sekund)
    var moreOpen = {};
    root.addEventListener("toggle", function (e) { var d = e.target; if (d && d.dataset && d.dataset.mk) { if (d.open) moreOpen[d.dataset.mk] = 1; else delete moreOpen[d.dataset.mk]; } }, true);
    function v2Head(route, sub, st, chip) {
      return '<div class="c-head"><div><div class="c-route">' + route + '</div><div class="c-sub">' + sub + "</div></div>" +
        '<span class="chip ' + (V2ST[st] || "s-ok") + '">' + chip + "</span></div>";
    }
    function v2Total(min) { if (!(min > 0)) return ""; var h = Math.floor(min / 60), m = min % 60; return (h ? h + " h " : "") + m + " min"; }
    function v2NetCard(jn, i, xx) {
      var f0 = jn.legs.find(function (l) { return l.type === "ride"; }), lv = jn.leave != null ? jn.leave : jn.legs[0].type === "walk" ? f0.dep - jn.legs[0].min : jn.dep;
      var k = jKey(jn), open = !!tripOpen[k];
      var route = esc(jn.legs[0].fromName) + " → " + esc(jn.legs[jn.legs.length - 1].toName);
      var sub = esc(T("gzm.v2Sub", { a: C.fmt(lv), b: C.fmt(jn.arr), t: v2Total(jn.arr - lv) }, "wyjdź {a} · na miejscu {b} · w drodze {t}"));
      var chip = '<span class="ct">' + C.fmt(jn.arr) + "</span>" + esc(jn.transfers ? T("gzm.v2Changes", { n: jn.transfers }, "przesiadki: {n}") : T("gzm.v2Direct", null, "bez przesiadek"));
      var xw = v2Cur[i] && v2Cur[i].why; if (xw) sub += '<br><b>' + esc(xw) + "</b>";
      var ceX = ceOn() && xx ? xx : null, ceStn = ceX ? ceWorst(ceSteps(ceX, cState)) : null;
      return '<div class="card ' + (ceStn ? CE_ST[ceStn] : "s-ok") + ' v2-tap" data-cx="' + esc(k) + '">' + (ceX ? (v3On() ? v3Full(ceX, cState) : ceFull(ceX, cState)) : v2Head(route, sub, "ok", chip) + v2Journey(jn)) + v2Foot(i, k, open, esc(rtOk && cState.date === warsawNow().date ? "● " + T("gzm.liveOn", null, "na żywo") : T("gzm.sched", null, "wg rozkładu"))) + (open && !fInline() ? tripsOfJourney(jn) : "") + "</div>";
    }
    // TODO 68: „albo” — inny dojazd na ten sam pociąg z innej stacji (np. 🚌 900 do Załęża zamiast pieszo na Katowice)
    function altHtml(y) {
      var c = y.c || {}, L = c.latest, lv = y.start, parts = [];
      if (c.walkA) parts.push("🚶 " + c.walkA.min + " min → " + esc(y.p.cb.a.st.n));
      else if (L) L.jn.legs.forEach(function (l) { parts.push(l.type === "walk" ? "🚶 " + l.min + " min" : (TYPE_ICON[l.type] || "🚌") + " <b>" + esc(l.line) + "</b> " + C.fmt(l.dep) + " " + esc(l.fromName) + " → " + esc(l.toName)); });
      var st0 = (y.it.legs && y.it.legs[0] && y.it.legs[0].board.stationName) || y.p.cb.a.st.n;
      return '<div class="c-date" style="margin:8px 0 2px;white-space:normal">🔀 ' + esc(T("gzm.v2Alt", { a: C.fmt(lv), s: st0, t: y.it.departureTime }, "Albo: wyjdź {a} i wsiądź do pociągu w {s} o {t}")) + (L && L.status === "tight" ? " 🟡" : "") + "<br>" + parts.join(" · ") + "</div>";
    }
    // ===== TODO 76: zwarta karta połączenia =====
    var detOpen = {};
    function detKey(x) { return x.net ? jKey(x.net) : "t|" + cKey(x.p, x.it) + (x.bk ? "|b" + x.bk : ""); }
    root.addEventListener("click", function (e) {
      // notatka 20.11: rozwiniętą kartę zwija też stuknięcie w jej nagłówek (godziny, trasa) — nie tylko mały przycisk
      var tb = e.target.closest("[data-trasa]");   // „▼ Trasa” na zwiniętej karcie: rozwiń i pokaż przystanki
      if (tb) { var tk = tb.getAttribute("data-trasa"); e.stopPropagation(); detOpen[tk] = true; tripOpen[tk] = true; rerender(); toFirstRide(tk); return; }
      var d = e.target.closest("[data-det]"), k;
      if (d) k = d.getAttribute("data-det");
      else { var h = e.target.closest(".v2c-open .c-head"); if (!h || e.target.closest("button,a")) return; k = h.closest(".v2c-open").getAttribute("data-detk"); }
      e.stopPropagation();
      if (detOpen[k]) delete detOpen[k]; else detOpen[k] = true;
      rerender();
      if (detOpen[k]) toFirstRide(k);
    }, true);
    // prośba 25.11: po rozwinięciu karty ekran staje na jej nagłówku (godziny, „zdążysz”), pod nim pierwszy pojazd
    function toFirstRide(k) {
      setTimeout(function () {
        var box = [].slice.call(root.querySelectorAll(".v2c-open")).filter(function (b) { return b.getAttribute("data-detk") === k; })[0];
        var el = box && (box.querySelector(".c-head") || box);   // notatka 25.11: od nagłówka karty — godziny podróży i „zdążysz / na styk”
        if (el && window.StopsView) StopsView.scrollTo(el);
      }, 60);
    }
    function chipOf(l) {
      if (l.type === "walk") return '<span class="v2c-w">🚶' + l.min + "</span>";
      return '<span class="v2c-l">' + (TYPE_ICON[l.kind] || "🚌") + esc(l.line) + "</span>";
    }
    function trainChip(l) {
      var t = l.train || {}, nm = t.name && /^S\d/.test(t.name) ? t.name : ((t.category || "") + " " + (t.number || "")).trim();
      return '<span class="v2c-l v2c-t">🚆' + esc(nm) + "</span>";
    }
    function v2Compact(x, S, dk) {
      var chips = [], leave, arr = x.final, st = "ok", rides = 0, why = x.why || "";
      if (x.net) {
        var jn = x.net, f0 = jn.legs.find(function (l) { return l.type === "ride"; });
        leave = jn.leave != null ? jn.leave : jn.legs[0].type === "walk" ? f0.dep - jn.legs[0].min : jn.dep;
        jn.legs.forEach(function (l) { chips.push(chipOf(l)); if (l.type === "ride") rides++; });
      } else {
        var c = x.c || {}, L = c.latest, it = x.it, L0 = it.legs || [];
        leave = c.walkA ? c.walkA.leave : L ? (L.jn.leave != null ? L.jn.leave : L.jn.legs[0].type === "walk" ? L.jn.dep - L.jn.legs[0].min : L.jn.dep) : x.dep;
        st = L && L.status === "tight" ? "tight" : "ok";
        if (c.walkA) chips.push('<span class="v2c-w">🚶' + c.walkA.min + "</span>");
        if (L) L.jn.legs.forEach(function (l) { chips.push(chipOf(l)); if (l.type === "ride") rides++; });
        L0.forEach(function (l) { chips.push(trainChip(l)); rides++; });
        var e0 = c.egr && c.egr[0];
        if (c.walkE) chips.push('<span class="v2c-w">🚶' + c.walkE.min + "</span>");
        else if (e0) e0.legs.forEach(function (l) { chips.push(chipOf(l)); if (l.type === "ride") rides++; });
      }
      var tr = Math.max(0, rides - 1);
      var trTxt = tr ? T(tr === 1 ? "gzm.v2cX1" : "gzm.v2cXn", { n: tr }, tr === 1 ? "1 przesiadka" : "{n} przesiadki") : T("gzm.v2Direct", null, "bez przesiadek");
      var dot = st === "tight" ? "🟡" : "🟢";
      return '<div class="card v2c ' + (V2ST[st] || "s-ok") + '" data-det="' + esc(dk) + '" role="button" tabindex="0">' +
        '<div class="v2c-r1"><b>' + C.fmt(leave) + " → " + C.fmt(arr) + '</b><span class="v2c-dur">' + esc(v2Total(arr - leave)) + " " + dot + "</span></div>" +
        '<div class="v2c-r2">' + chips.join('<span class="v2c-sep">›</span>') + "</div>" +
        '<div class="v2c-r3">' + esc(trTxt) + (why ? " · " + esc(why) : "") + (x.tDelay ? " · " + esc(T("gzm.v2TrainLive", { n: x.tDelay }, "pociąg +{n} min (na żywo)")) : "") + "</div></div>";
    }
    function v2TrainCard(x, i, S) {
      var it = x.it, c = x.c, key = cKey(x.p, it), L = c.latest, tKey = "t|" + key, open = !!tripOpen[tKey];
      var leave = c.walkA ? c.walkA.leave : L ? (L.jn.leave != null ? L.jn.leave : L.jn.legs[0].type === "walk" ? L.jn.dep - L.jn.legs[0].min : L.jn.dep) : x.dep;
      var L0 = it.legs || [], st = L && L.status === "tight" ? "tight" : "ok";
      var fromName = c.walkA ? c.walkA.name : L ? L.jn.legs[0].fromName : (L0[0] && L0[0].board.stationName) || x.p.cb.a.st.n;
      var e0 = c.egr && c.egr[0], toName = c.walkE ? c.walkE.name : e0 ? e0.legs[e0.legs.length - 1].toName : (L0.length ? L0[L0.length - 1].alight.stationName : x.p.cb.e.st.n);
      var html = [];
      if (c.walkA) html.push(v2Walk({ min: c.walkA.min, fromName: c.walkA.name, toName: x.p.cb.a.st.n, pa: placePt(S.fromPlace), pb: stationPt(x.p.cb.a.st) }));
      if (L) {
        html.push(v2Journey(L.jn));
        // notatka 21.11: przejście przystanek → peron jako osobny krok (wcześniej niewidoczne), z mapką drogi
        var lastL = L.jn.legs[L.jn.legs.length - 1], poleA = lastL && lastL.to, pA = poleA != null ? (polesOf(x.p.cb.a.st).find(function (q) { return q.s === poleA; }) || {}) : {}, pwA = pA.walk;
        if (pwA != null) html.push(platWalk(pwA, S.net.name[poleA], T("gzm.v2Plat", { s: x.p.cb.a.st.n }, "peron · {s}"), x.p.cb.a.st.id + "|" + x.p.cb.a.st.n + "|" + poleA + "|1", pA.chk));
        html.push(v2Xfer(L.status, esc(T("gzm.v2XferPlat", { s: x.p.cb.a.st.n, t: C.fmt(L.plat), n: L.slack }, "Na peronie ({s}) {t} · zapas {n} min do pociągu"))));
        html.push(measHintJ(L, L.plat + L.slack, S.net));   // TODO 236
      }
      L0.forEach(function (l, j) {
        if (j > 0) { var p = L0[j - 1], ch = C.hm(l.board.time) - C.hm(p.alight.time); if (ch < 0) ch += 1440; html.push(v2Xfer(ch >= 3 ? "ok" : "tight", esc(T("gzm.tChange", { s: l.board.stationName, n: ch }, "przesiadka: {s}, {n} min")))); }
        html.push(v2Train(l, j === L0.length - 1 && x.tDelay ? x.arr : null));
      });
      if (c.walkE) html.push(v2Walk({ min: c.walkE.min, fromName: L0.length ? L0[L0.length - 1].alight.stationName : "", toName: c.walkE.name, pa: stationPt(x.p.cb.e.st), pb: placePt(S.toPlace) }));
      else if (e0) {
        var r0 = e0.legs.find(function (l) { return l.type === "ride"; }), wk = 0;
        e0.legs.some(function (l) { if (l.type === "walk") { wk += l.min; return false; } return true; });
        // notatka 21.11: przejście peron → pierwszy przystanek jako osobny krok, z mapką; zapas liczony także z tym przejściem
        var poleE = e0.legs[0] && e0.legs[0].type === "walk" ? e0.legs[0].from : r0 ? r0.from : null;
        var pE = poleE != null ? (polesOf(x.p.cb.e.st).find(function (q) { return q.s === poleE; }) || {}) : {}, pwE = pE.walk;
        // TODO 66: peron → przystanek przy stacji → dalsze przejście pieszo = jeden krok (np. „15 min · peron Bytom Karb → Bytom Łużycka”)
        var lead = []; for (var li = 0; li < e0.legs.length && e0.legs[li].type === "walk"; li++) lead.push(e0.legs[li]);
        var e0v = lead.length ? Object.assign({}, e0, { legs: e0.legs.slice(lead.length) }) : e0;
        if (pwE != null) {
          var lastW = lead[lead.length - 1], toNm = lastW ? lastW.toName : S.net.name[poleE];
          var chain = lead.filter(function (q) { return typeof q.from === "number" && typeof q.to === "number" && q.from !== q.to; }).map(function (q) { return q.from + ">" + q.to; }).join(",");
          html.push(platWalk(pwE + wk, T("gzm.v2Plat", { s: x.p.cb.e.st.n }, "peron · {s}"), toNm, x.p.cb.e.st.id + "|" + x.p.cb.e.st.n + "|" + poleE + "|0" + (chain ? "|" + chain : ""), pE.chk, "", lead.length ? S.net.name[poleE] : null));
        }
        var sl = r0 ? r0.dep - x.arr - wk - (pwE || 0) : 0;
        html.push(v2Xfer(sl >= 3 ? "ok" : sl >= 0 ? "tight" : "missed", esc(T("gzm.v2XferEgr", { s: r0 ? r0.fromName : "", n: sl }, "Po pociągu: {s}, zapas {n} min"))));
        html.push(v2Journey(pwE != null ? e0v : e0));
      }
      // inne możliwości — schowane
      var more = "";
      if (c.acc) {
        var okA = c.acc.filter(function (y) { return y.status !== "missed"; });
        if (okA.length > 1) more += '<details class="v2-more" data-mk="a|' + esc(key) + '"' + (moreOpen["a|" + key] ? " open" : "") + "><summary>" + esc(T("gzm.v2MoreAcc", { n: okA.length - 1 }, "Inne dojazdy na pociąg ({n})")) + "</summary>" +
          okA.filter(function (y) { return y !== L; }).slice(-5).map(function (y) { return jRow(y.jn, "🚉 " + esc(T("gzm.cOnPlatform", { t: C.fmt(y.plat), n: y.slack }, "na peronie {t} · zapas {n} min")), y.status); }).join("") + "</details>";
      }
      if (c.egr && c.egr.length > 1) more += '<details class="v2-more" data-mk="e|' + esc(key) + '"' + (moreOpen["e|" + key] ? " open" : "") + "><summary>" + esc(T("gzm.v2MoreEgr", { n: c.egr.length - 1 }, "Inne możliwości po pociągu ({n})")) + "</summary>" +
        c.egr.slice(1).map(function (y) { return jRow(y, "🏁 " + C.fmt(y.arr) + " " + esc(y.legs[y.legs.length - 1].toName), "ok"); }).join("") +
        (c.egr.length >= 5 + 5 * ((S.more && S.more[key]) || 0) ? '<button type="button" class="btn-sm secondary" data-cmore="' + esc(key) + '">' + esc(T("gzm.more", null, "Pokaż kolejne 5")) + "</button>" : "") + "</details>";
      if (x.alt) more = altHtml(x.alt) + more;
      var route = esc(fromName) + " → " + esc(toName);
      var sub = esc(T("gzm.v2Sub", { a: C.fmt(leave), b: C.fmt(x.final), t: v2Total(x.final - leave) }, "wyjdź {a} · na miejscu {b} · w drodze {t}"));
      var chip = '<span class="ct">' + C.fmt(x.final) + "</span>" + esc(v2StTxt(st));
      if (x.why) sub += '<br><b>' + esc(x.why) + "</b>";
      var meta = x.tDelay ? esc(T("gzm.v2TrainLive", { n: x.tDelay }, "pociąg +{n} min (na żywo)")) : esc(T("gzm.v2TrainPlan", null, "pociąg wg rozkładu PLK"));
      var ceStp = ceOn() ? ceWorst(ceSteps(x, S)) : null;
      return '<div class="card ' + (ceStp ? CE_ST[ceStp] : V2ST[st]) + ' v2-tap" data-cx="' + esc(tKey) + '">' + (ceStp ? (v3On() ? v3Full(x, S) : ceFull(x, S)) : v2Head(route, sub, st, chip) + html.join("")) + more + v2Foot(i, tKey, open, meta) + (open && !fInline() ? (L ? tripsOfJourney(L.jn) : "") + trainRunsHtml(it, S.date) + (e0 && !c.walkE ? tripsOfJourney(e0) : "") : "")   /* wszystkie kursy: dojazd, pociąg(i), dalej */ + "</div>";
    }
    // ===== TODO 85 (21.11, profil autora): karty w wersji F „rozkład godzinowy” (klocki z v6.62 usunięte — TODO 10) =====
    function ceOn() { return authorOn(); }
    function ceXst(sl) { var u = window.GuardCore && GuardCore.unifyOn && GuardCore.unifyOn(); return sl < 0 ? "missed" : sl <= 1 ? "edge" : sl < (u ? 5 : 3) ? "tight" : "ok"; }   // 26.11 15:00: wspólna zasada (2–4 min = na styk)
    function ceWalkStep(l) {
      var segs = (l.parts || [l]).filter(function (q) { return typeof q.from === "number" && typeof q.to === "number" && q.from !== q.to; }), sg = segs[segs.length - 1];
      var fk = cState && cState.net && cState.net.fk, kinds = segs.map(function (q) { return fk ? fk[q.from + "|" + q.to] : "o"; }), mk = "";
      if (l.fixed) mk = T("gzm.jFixed", null, "Twój czas"); else if (l.measured) mk = T("gzm.jMeasured", null, "zmierzone");
      else if (segs.length && kinds.some(function (k) { return !k; })) mk = "≈ " + T("gzm.wEst", null, "szacunek");
      else if (segs.length && kinds.some(function (k) { return k === "r"; })) mk = "≈ " + T("gzm.wApx", null, "przybliżone");
      return { k: "walk", min: l.min, from: l.fromName || "", to: l.toName || "", mk: mk, mb: sg ? mapBtn("data-swmap", sg.from + "|" + sg.to) : ptMapBtn(l.pa, l.pb) };
    }
    function ceRideStep(l) {
      return { k: "ride", icon: TYPE_ICON[l.kind] || "🚌", line: l.line, head: l.head || "", dep: l.dep, depPlan: l.depPlan, arr: l.arr, delay: l.live ? (l.delay || 0) : 0, live: !!l.live,
        from: l.fromName, fromSt: standOf(l.fromCode), to: l.toName, toSt: standOf(l.toCode), trip: l.trip };
    }
    function ceJourney(jn, out) {
      var prev = null, wb = 0;
      mergeWalks(jn.legs).forEach(function (l) {
        if (l.type === "walk") { if (prev) wb += l.min; out.push(ceWalkStep(l)); return; }
        if (prev) { var sl = l.dep - prev.arr - wb; out.push({ k: "xfer", slack: sl, st: ceXst(sl), at: l.fromName, walk: wb }); }
        out.push(ceRideStep(l)); prev = l; wb = 0;
      });
    }
    function ceSteps(x, S) {
      var out = [];
      if (x.net) { ceJourney(x.net, out); return out; }
      var c = x.c || {}, L = c.latest, L0 = x.it.legs || [], e0 = c.egr && c.egr[0];
      if (c.walkA) out.push({ k: "walk", bike: c.walkA.bike, min: c.walkA.min, from: c.walkA.name, to: x.p.cb.a.st.n, mk: "", mb: ptMapBtn(placePt(S.fromPlace), stationPt(x.p.cb.a.st)) });
      if (L) {
        ceJourney(L.jn, out);
        var lastL = L.jn.legs[L.jn.legs.length - 1], poleA = lastL && lastL.to, pA = poleA != null ? (polesOf(x.p.cb.a.st).find(function (q) { return q.s === poleA; }) || {}) : {};
        if (pA.walk != null) out.push({ k: "walk", min: pA.walk, from: S.net.name[poleA], to: T("gzm.v2Plat", { s: x.p.cb.a.st.n }, "peron · {s}"), pw: { k: x.p.cb.a.st.id + "|" + S.net.name[poleA], mine: !!pA.mine }, mk: pA.mine ? T("gzm.jFixed", null, "Twój czas") : pA.chk ? "⚠️ " + T("gzm.wChk", null, "sprawdź") : "", mb: mapBtn("data-pwmap", x.p.cb.a.st.id + "|" + x.p.cb.a.st.n + "|" + poleA + "|1") });
        out.push({ k: "xfer", slack: L.slack, st: L.status === "missed" ? "missed" : ceXst(L.slack), at: x.p.cb.a.st.n, walk: pA.walk || 0, plat: true });
      }
      L0.forEach(function (l, j) {
        if (j > 0) { var ch = C.hm(l.board.time) - C.hm(L0[j - 1].alight.time); if (ch < 0) ch += 1440; out.push({ k: "xfer", slack: ch, st: ceXst(ch), at: l.board.stationName, walk: 0 }); }
        var t = l.train || {}, nm = t.name && /^S\d/.test(t.name) ? t.name + " " + (t.number || "") : ((t.category || "") + " " + (t.number || "")).trim();
        var last = j === L0.length - 1, ap = C.hm(l.alight.time);
        out.push({ k: "ride", train: true, icon: "🚆", line: nm.trim(), short: t.name && /^S\d/.test(t.name) ? t.name : (t.category || "") + " " + (t.number || ""), head: "", dep: C.hm(l.board.time), depPlan: C.hm(l.board.time),
          arr: last && x.tDelay ? x.arr : ap, arrPlan: ap, delay: 0, arrDelay: last ? (x.tDelay || 0) : 0, from: l.board.stationName, to: l.alight.stationName, leg: l });
      });
      if (c.walkE) out.push({ k: "walk", bike: c.walkE.bike, min: c.walkE.min, from: L0.length ? L0[L0.length - 1].alight.stationName : "", to: c.walkE.name, mk: "", mb: ptMapBtn(stationPt(x.p.cb.e.st), placePt(S.toPlace)) });
      else if (e0) {
        var r0 = e0.legs.find(function (l) { return l.type === "ride"; }), wk = 0;
        e0.legs.some(function (l) { if (l.type === "walk") { wk += l.min; return false; } return true; });
        var poleE = e0.legs[0] && e0.legs[0].type === "walk" ? e0.legs[0].from : r0 ? r0.from : null;
        var pE = poleE != null ? (polesOf(x.p.cb.e.st).find(function (q) { return q.s === poleE; }) || {}) : {};
        var lead = []; for (var li = 0; li < e0.legs.length && e0.legs[li].type === "walk"; li++) lead.push(e0.legs[li]);
        var rest = e0;
        if (pE.walk != null) {
          var lastW = lead[lead.length - 1], chain = lead.filter(function (q) { return typeof q.from === "number" && typeof q.to === "number" && q.from !== q.to; }).map(function (q) { return q.from + ">" + q.to; }).join(",");
          out.push({ k: "walk", min: pE.walk + wk, from: T("gzm.v2Plat", { s: x.p.cb.e.st.n }, "peron · {s}"), to: lastW ? lastW.toName : S.net.name[poleE], pw: { k: x.p.cb.e.st.id + "|" + S.net.name[poleE], mine: !!pE.mine }, mk: pE.mine ? T("gzm.jFixed", null, "Twój czas") : pE.chk ? "⚠️ " + T("gzm.wChk", null, "sprawdź") : "",
            mb: mapBtn("data-pwmap", x.p.cb.e.st.id + "|" + x.p.cb.e.st.n + "|" + poleE + "|0" + (chain ? "|" + chain : "")) });
          rest = Object.assign({}, e0, { legs: e0.legs.slice(lead.length) });
        }
        var sl = r0 ? r0.dep - x.arr - wk - (pE.walk || 0) : 0;
        out.push({ k: "xfer", slack: sl, st: ceXst(sl), at: r0 ? r0.fromName : "", walk: (pE.walk || 0) + wk });
        ceJourney(rest, out);
      }
      return out;
    }
    function ceLeave(x) {
      if (x.net) { var jn = x.net, f0 = jn.legs.find(function (l) { return l.type === "ride"; }); return jn.leave != null ? jn.leave : jn.legs[0].type === "walk" ? f0.dep - jn.legs[0].min : jn.dep; }
      var c = x.c || {}, L = c.latest;
      return c.walkA ? c.walkA.leave : L ? (L.jn.leave != null ? L.jn.leave : L.jn.legs[0].type === "walk" ? L.jn.dep - L.jn.legs[0].min : L.jn.dep) : x.dep;
    }
    function ceWorst(steps) {
      var rank = { ok: 0, tight: 1, edge: 2, missed: 3 }, w = "ok";
      steps.forEach(function (q) { if (q.k === "xfer" && rank[q.st] > rank[w]) w = q.st; });
      return w;
    }
    function ceTime(plan, real) { return real != null && real !== plan ? '<s style="opacity:.7">' + C.fmt(plan) + "</s> " + C.fmt(real) : C.fmt(plan); }
    function ceSt(q, sep) { return q ? (sep || " ") + '<span class="ce-mu">(' + esc(T("gzm.stand", { n: q }, "st. {n}")) + ")</span>" : ""; }
    var CE_ST = { ok: "s-ok", tight: "s-risk", edge: "s-broken", missed: "s-broken" };
    // ===== TODO 85 — wersja F (22.11): „rozkład godzinowy” =====
    var F_CLS = { ok: "ce-ok", tight: "ce-tight", edge: "ce-edge", missed: "ce-missed" };
    function fStTxt(st) { return st === "edge" ? "🔴 " + T("gzm.ceStEdge", null, "na granicy") : v2StTxt(st === "missed" ? "missed" : st); }
    function fR1(x, steps, leave) { var st = ceWorst(steps); return '<div class="f-r1"><b>' + C.fmt(leave) + " → " + C.fmt(x.final) + '</b><span class="f-st ' + F_CLS[st] + '">' + esc(fStTxt(st)) + "</span></div>"; }
    function fRideName(q) { return q.icon + " <b>" + esc(q.train ? q.short || q.line : q.line) + "</b>"; }
    function ceCompact(x, S, dk) {
      var steps = ceSteps(x, S), leave = ceLeave(x), st = ceWorst(steps);
      var rides = steps.filter(function (q) { return q.k === "ride"; }), xs = steps.filter(function (q) { return q.k === "xfer"; });
      var how = rides.map(function (q, i) { return fRideName(q) + (i < rides.length - 1 ? " → " + esc(q.to) : ""); }).join(", " + esc(T("gzm.fThen", null, "potem")) + " ");
      var walk = steps.reduce(function (a, q) { return a + (q.k === "walk" ? q.min : 0); }, 0), meta = [esc(v2Total(x.final - leave))];
      // notatka 26.11 11:30 (telefon): przy 2+ pojazdach jeden pojazd w jednej linii, pod nim krótko przesiadka
      var oneLine = rides.length >= 2 && xAuthor();
      if (oneLine) {
        var rowsC = [];
        steps.forEach(function (q, i) {
          if (q.k !== "ride") return;
          var nm = q.train ? (q.short || q.line) : q.line;
          rowsC.push('<div style="display:grid;grid-template-columns:44px 22px minmax(0,1fr);gap:6px;align-items:baseline;padding:2px 0"><b>' + C.fmt(q.delay ? q.dep : q.depPlan) + "</b><span>" + q.icon + '</span><span><b>' + esc(nm) + '</b> <span style="color:var(--muted)">→ ' + esc(q.to) + "</span></span></div>");
          var j = i + 1, w = null; if (steps[j] && steps[j].k === "walk") { w = steps[j]; j++; }
          var xq = steps[j] && steps[j].k === "xfer" ? steps[j] : null;
          if (xq) {
            var lab = xq.st === "missed" ? T("gzm.cxMiss", { n: -xq.slack }, "przesiadka: brakuje {n} min").replace("{n}", -xq.slack) : T("gzm.cxLine", { n: xq.slack }, "przesiadka {n} min").replace("{n}", xq.slack) + (xq.st === "tight" ? T("gzm.cxTight", null, " — na styk") : xq.st === "edge" ? T("gzm.cxEdge", null, " — na granicy") : "");
            rowsC.push('<div style="padding:0 0 2px 72px;font-size:12.5px"><span class="' + (xq.st === "ok" ? "" : F_CLS[xq.st]) + '" style="' + (xq.st === "ok" ? "color:var(--muted)" : "font-weight:700") + '">' + esc(lab) + "</span>" + (w ? ' <span style="color:var(--muted)">· 🚶 ' + w.min + " min</span>" : "") + "</div>");
          }
        });
        how = rowsC.join("");
      }
      if (oneLine) meta.push(esc(T("gzm.fXn", { n: xs.length }, "przesiadki: {n}")));
      else if (xs.length === 1) meta.push(esc(T("gzm.fX1", { s: xs[0].at }, "przesiadka: {s}")) + ', <span class="' + F_CLS[xs[0].st] + '">' + esc(T("gzm.fSlack", { n: xs[0].slack }, "zapas {n} min")) + "</span>");
      else if (xs.length > 1) { var mn = xs.reduce(function (a, q) { return q.slack < a.slack ? q : a; }); meta.push(esc(T("gzm.fXn", { n: xs.length }, "przesiadki: {n}")) + ', <span class="' + F_CLS[mn.st] + '">' + esc(T("gzm.fSlackMin", { n: mn.slack }, "najmniej zapasu {n} min")) + "</span>"); }
      else meta.push(esc(T("gzm.v2Direct", null, "bez przesiadek")));
      if (walk) meta.push(esc(T("gzm.fWalk", { n: walk }, "pieszo {n} min")));
      if (x.why) meta.push(esc(x.why));
      if (x.tDelay) meta.push('<span class="ce-tight">' + esc(T("gzm.v2TrainLive", { n: x.tDelay }, "pociąg +{n} min (na żywo)")) + "</span>");
      // TODO 109: wolniejszy kurs — szara plakietka „⏬ później na miejscu” zamiast oceny i podpowiedź, czym szybciej
      var slw = x.net && x.net.slower, head1 = fR1(x, steps, leave);
      if (slw) {
        head1 = '<div class="f-r1"><b>' + C.fmt(leave) + " → " + C.fmt(x.final) + '</b><span class="f-st" style="color:var(--muted);background:rgba(148,163,184,.14);border-radius:999px;padding:2px 9px">⏬ ' + esc(T("gzm.slowerBadge", null, "później na miejscu")) + "</span></div>";
        meta.unshift('<span style="color:var(--muted)">' + esc(T("gzm.slowerHint", { l: slw.line, d: C.fmt(slw.dep), a: C.fmt(slw.arr) }, "szybciej: {l} o {d} → {a}").replace("{l}", slw.line).replace("{d}", C.fmt(slw.dep)).replace("{a}", C.fmt(slw.arr))) + "</span>");
      }
      return '<div class="card v2c ' + (slw ? "" : CE_ST[st]) + '" data-det="' + esc(dk) + '" role="button" tabindex="0"' + (slw ? ' style="border-left-color:#64748b"' : "") + '><div class="c-head" style="display:block">' + head1 + "</div>" +
        '<div class="f-how"' + (oneLine ? ' style="margin-top:6px"' : "") + ">" + how + '</div><div class="f-meta">' + (oneLine ? "⏱️ " : "") + meta.join(" · ") + "</div>" +
        (fInline() ? '<div style="text-align:right;margin-top:6px"><button type="button" class="btn-sm secondary" data-trasa="' + esc(dk) + '">' + esc(T("gzm.v2Route", null, "▼ Trasa")) + "</button></div>" : "") + "</div>";
    }
    // ===== TODO 138 etap 1 (30.11, NA RAZIE PROFIL AUTORA): karta „jak w aplikacji” — duże odliczanie, łańcuch podróży
    // w kolorach, opóźnienie jako indeks przy godzinie (⁺5 czerwony, ⁻2 niebieski, OK zielony; bez indeksu = brak danych
    // na żywo), zagrożona przesiadka „(!)” i „---” zamiast czasu podróży, odjechane wyszarzone u góry.
    // TODO 138: nowe karty, oś czasu, mój czas dojścia, Zapisz, przełącznik godzin — dla wszystkich od 2.12 22:00 (decyzja autora 2.12)
    function v3On() { if (Date.now() >= Date.parse("2026-12-02T22:00:00+01:00")) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
    var V3_LIVE_MIN = 180;   // dane na żywo tylko dla odjazdów w ciągu 3 h
    function v3Css() {
      if (document.getElementById("v3-css")) return;
      var s = document.createElement("style"); s.id = "v3-css";
      s.textContent = ".gz .gv .v3{padding:10px 12px}.v3-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}" +
        ".v3-cd{font-size:13px;color:#9fb0c2;line-height:1.15}.v3-cd b{display:inline;font-size:17px;color:#fff}.v3-cd b.v3-now{color:#ffd400}.v3-cd b.v3-far{font-size:16px}" +
        ".v3-tt{text-align:right;white-space:nowrap;font-size:16px}.v3-tt b{font-size:17px}.v3-dur{font-size:13px;color:#cfe0f5;margin-top:2px}.v3-dur.v3-bad{color:#ff6b6b;font-weight:800;letter-spacing:2px}" +
        ".v3-ends{font-size:12.5px;color:#9fb0c2;margin-top:3px}.v3-leave{font-size:13px;color:#e2e8f0;margin-top:4px}" +
        ".v3-chain{display:flex;flex-wrap:wrap;align-items:stretch;gap:4px;margin-top:8px}" +
        ".v3-s{border-radius:8px;padding:3px 8px;font-size:13.5px;line-height:1.25;display:flex;flex-direction:column;justify-content:center}" +
        ".v3-s .v3-n{font-weight:800;white-space:nowrap}.v3-s .v3-t{font-size:12px;opacity:.95;white-space:nowrap}" +
        ".v3-train{background:#1e3a8a;color:#dbeafe}.v3-bus{background:#14532d;color:#dcfce7}.v3-tram{background:#581c87;color:#f3e8ff}.v3-trolley{background:#134e4a;color:#ccfbf1}" +
        ".v3-walk{border:1px dashed #64748b;color:#cbd5e1;background:transparent}" +
        ".v3-x{align-self:center;color:#6b7c90;font-weight:700}.v3-x.v3-bad{color:#ff6b6b;font-weight:900;font-size:15px}" +
        "sup.v3-d{font-size:10.5px;font-weight:800;margin-left:1px;vertical-align:super;line-height:0}sup.v3-late{color:#ff8080}sup.v3-early{color:#7cc4ff}sup.v3-ok{color:#4ade80}sup.v3-plan{color:#94a3b8;font-weight:600}.v3-s sup.v3-plan{color:#cbd5e1;opacity:.8}" +
        ".v3-s sup.v3-late{color:#ffb4b4}.v3-s sup.v3-ok{color:#86efac}.v3-s sup.v3-early{color:#bae6fd}" +
        ".v3-gone{opacity:.5;filter:grayscale(.8)}.v3-gone .v3-cd b{font-size:16px;color:#cbd5e1}";
      document.head.appendChild(s);
    }
    // indeks przy godzinie: d = opóźnienie w min (null = brak danych na żywo → bez indeksu); znak niesie stan, nie tylko kolor
    function v3Sup(d) {
      // brak danych na żywo → szary dopisek „rozkł.” (prośba 30.11: sama godzina bez znaku była niejasna)
      if (d == null || !isFinite(d)) return "";   // 30.11 (prośba): „rozkł.” przy każdej godzinie irytuje — jeden dopisek na kartę
      if (d > 0) return '<sup class="v3-d v3-late" title="' + esc(T("gzm.v3Late", { n: d }, "opóźnienie {n} min").replace("{n}", d)) + '">+' + d + "</sup>";
      if (d < 0) return '<sup class="v3-d v3-early" title="' + esc(T("gzm.v3Early", { n: -d }, "przed czasem {n} min").replace("{n}", -d)) + '">−' + (-d) + "</sup>";
      return '<sup class="v3-d v3-ok" title="' + esc(T("gzm.v3OnTime", null, "punktualnie (na żywo)")) + '">OK</sup>';
    }
    // stan na żywo w nagłówku odcinka (rozwinięta karta): po prawej, ten sam kod znaków co na liście
    function v3Tag(d) {
      v3Css();
      var t, c;
      if (d == null || !isFinite(d)) return "";
      else if (d > 0) { t = "+" + d + " min"; c = "#ff8080"; }
      else if (d < 0) { t = "−" + (-d) + " min"; c = "#7cc4ff"; }
      else { t = "OK " + T("gzm.v3TagOk", null, "punktualnie"); c = "#4ade80"; }
      return '<span class="v3-tag" style="margin-left:auto;font-size:13px;font-weight:800;color:' + c + ';white-space:nowrap">' + esc(t) + "</span>";
    }
    // opóźnienia pociągu na stacji wsiadania i wysiadania (null = PLK jeszcze nic nie wie — pociąg nie ruszył)
    function v3TrainLive(leg) {
      var num = leg && leg.train && leg.train.number, d = num && cState && cState.tDet && cState.tDet[num];
      // 2.12: te same dane co oś czasu — gdy bieg pociągu wczytany przy szczegółach jest świeższy albo pobranie listy nie zdążyło,
      // karta i nagłówek biorą go stąd (wcześniej nagłówek „wg rozkładu”, a niżej „+7” i „jedzie”)
      var fc = leg && leg.orderId && cState && fTrainCache[leg.scheduleId + "|" + leg.orderId + "|" + cState.date];
      if (fc && fc.d && (!d || (fc.at || 0) > ((cState.tChk && cState.tChk[num]) || 0))) d = fc.d;
      if (!d || !window.GuardCore) return null;
      var r; try { r = GuardCore.readLeg({ board: { stationName: leg.board.stationName, time: leg.board.time }, alight: { stationName: leg.alight.stationName, time: leg.alight.time } }, d); } catch (e) { return null; }
      if (!r || r.noData) return null;
      return { dep: r.depSource === "notStarted" ? null : (Number(r.delayDep) || 0), arr: r.arrSource === "notStarted" ? null : (Number(r.delayArr) || 0) };
    }
    function v3Info(x, S) {
      var steps = ceSteps(x, S), leave = ceLeave(x), rides = steps.filter(function (q) { return q.k === "ride"; });
      rides.forEach(function (q) {
        if (q.train) { var lv = v3TrainLive(q.leg); q.dDep = lv ? lv.dep : null; q.dArr = lv ? lv.arr : null; q.depReal = q.depPlan + (q.dDep || 0); }
        else { q.dDep = q.live ? (q.delay || 0) : null; q.dArr = q.dDep; q.depReal = q.dep; }
      });
      var r0 = rides[0], rN = rides[rides.length - 1];
      return { steps: steps, rides: rides, leave: leave, dep0: r0 ? r0.depReal : leave, r0: r0, rN: rN };
    }
    // przesiadki zagrożone: zapas < dojście (także pociąg–pociąg na żywo z GuardCore.evaluate)
    function v3BadXfers(x, info) {
      var bad = [], live = x.it && cState && cState.tLive && cState.tLive[itKeyC(x)], ts = (live && live.transfers) || [], k = 0, prev = null;
      info.steps.forEach(function (q, i) {
        if (q.k === "ride") { prev = q; return; }
        if (q.k !== "xfer") return;
        var next = null; for (var j = i + 1; j < info.steps.length; j++) if (info.steps[j].k === "ride") { next = info.steps[j]; break; }
        var b = q.st === "missed" || q.st === "edge";
        if (prev && next && prev.train && next.train) { var t = ts[k++]; if (t && t.status === "broken" && t.phase !== "held" && t.phase !== "heldTight") b = true; }
        if (b) bad.push(i);
      });
      return bad;
    }
    function v3Chain(info, bad) {
      var segs = [], wk = 0;
      var flushW = function () { if (wk) segs.push('<span class="v3-s v3-walk"><span class="v3-n">🚶 ' + wk + " min</span></span>"); wk = 0; };
      info.steps.forEach(function (q, i) {
        if (q.k === "walk" && q.bike) { flushW(); segs.push('<span class="v3-s v3-walk" style="border-color:#2b6a45;color:#86efac"><span class="v3-n">🚲 ' + q.min + " min</span></span>"); return; }
        if (q.k === "walk") { wk += q.min || 0; return; }
        if (q.k === "xfer") { if (bad.indexOf(i) >= 0) { flushW(); segs.push('<span class="v3-x v3-bad" title="' + esc(T("gzm.v3XferBad", { s: q.at }, "przesiadka zagrożona: {s}").replace("{s}", q.at || "")) + '">(!)</span>'); } return; }
        flushW();
        var cls = q.train ? "v3-train" : q.icon === "🚋" ? "v3-tram" : q.icon === "🚎" ? "v3-trolley" : "v3-bus";
        var tt0 = (q.train && q.leg && q.leg.train) || {}, sm = /^S\d+/.exec(tt0.name || "");
        var nm = q.train ? ((sm ? sm[0] : tt0.category || "") + " " + (tt0.number || "")).trim() || q.short || q.line : q.line;
        segs.push('<span class="v3-s ' + cls + '"><span class="v3-n">' + q.icon + " " + esc(String(nm).trim()) + '</span><span class="v3-t">' + v3Time(q.depPlan, q.dDep) + "</span></span>");
      });
      flushW();
      return '<div class="v3-chain">' + segs.join('<span class="v3-x">›</span>').replace(/<span class="v3-x">›<\/span>(<span class="v3-x v3-bad")/g, "$1").replace(/(\(!\)<\/span>)<span class="v3-x">›<\/span>/g, "$1") + "</div>";
    }
    function v3Cd(mins, label, far, depReal) {
      if (far) return '<div class="v3-cd">' + esc(String(label).trim()) + ' <b class="v3-far">' + esc(T("gzm.v3At", { t: C.fmt(depReal) }, "o {t}").replace("{t}", C.fmt(depReal))) + "</b></div>";
      if (mins < -1) { var ag = -mins, at = ag >= 60 ? Math.floor(ag / 60) + " h " + (ag % 60) : String(ag); return '<div class="v3-cd"><b class="v3-far">' + esc(T("gzm.v3Gone", { n: at }, "odjechał {n} min temu").replace("{n}", at)) + "</b></div>"; }   // zrzut 1.12 j41iup: 11:09 o 14:11 pokazywało „teraz”
      if (mins <= 0) return '<div class="v3-cd">' + esc(String(label).trim()) + ' <b class="v3-now">' + esc(T("gzm.v3Now", null, "teraz")) + "</b></div>";
      var h = Math.floor(mins / 60), m = mins % 60, t = h ? h + " h " + m + " min" : mins + " min";
      return '<div class="v3-cd">' + esc(String(label).trim()) + " <b>" + esc(T("gzm.v3In", { t: t }, "za {t}").replace("{t}", t)) + "</b></div>";
    }
    // TODO 179 (8.12, profil autora): przesiadka z pociągu na tramwaj/autobus zagrożona → pod kartą następny pewniejszy kurs (ten sam pociąg).
    // Najpierw z już policzonych dalszych podróży, potem jedno szukanie o 4 min później. Bez zapytań do serwera.
    function saferOn() { /* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ return true; }
    function v3Safer(x, S) {
      var c = x.c; if (!saferOn() || !x.it || !c || c.walkE || !c.egr || !c.egr.length) return "";
      var pick = function (list) {
        var best = null;
        list.forEach(function (e) {
          var y = Object.assign({}, x, { c: Object.assign({}, c, { egr: [e] }), final: e.arr }), inf = v3Info(y, S); if (v3BadXfers(y, inf).length) return;
          var r = { e: e, ok: ceWorst(inf.steps) === "ok" }; if (!best || (r.ok && !best.ok) || (r.ok === best.ok && e.arr < best.e.arr)) best = r;
        });
        return best;
      };
      if (c.safer === undefined) {
        var b = pick(c.egr.slice(1));
        if (!(b && b.ok) && c.eo) b = pick(GzmRaptor.search(S.net, Object.assign({}, c.eo, { count: 8, fromStops: c.eo.fromStops.map(function (p) { return { s: p.s, t: p.t + 4 }; }) })).map(function (jn) { return withPlaceWalks(jn, null, S.toPlace); })) || b;
        c.safer = b ? b.e : null;
      }
      if (!c.safer || c.safer.arr - x.final > 45) return "";
      var rd = c.safer.legs.filter(function (l) { return l.type === "ride"; }); if (!rd.length) return "";
      var p = { l: rd.map(function (l) { return TYPE_ICON[l.kind] + " " + l.line; }).join(" › "), t: C.fmt(rd[0].dep), a: C.fmt(c.safer.arr) };
      return '<div class="v3-safer" style="margin-top:5px;color:#86efac;font-weight:700;font-size:14px">🟢 ' + esc(T("gzm.v3Safer", p, "Pewniej: {l} o {t} → na miejscu {a}")) + "</div>";
    }
    function v3Card(x, S, dk, gone) {
      v3Css();
      var info = v3Info(x, S), now = nowOn(S.date), today = S.date === warsawNow().date;
      var inLive = today && info.dep0 - now <= V3_LIVE_MIN;
      if (!inLive) info.rides.forEach(function (q) { q.dDep = null; q.dArr = null; });   // dalsze — rozkładowo
      var bad = gone ? [] : v3BadXfers(x, info), lst = x.it ? liveStateC(x) : null, isBad = bad.length > 0 || lst === "broken";
      var r0 = info.r0, rN = info.rN, st = ceWorst(info.steps);
      var lastD = rN ? (rN.train ? (rN.dArr != null ? (x.tDelay || 0) : null) : rN.dArr) : null;
      var finPlan = x.final - (lastD || 0);
      var label = r0 ? T(r0.train ? "gzm.v3DepTrain" : "gzm.v3Dep", null, "odjazd") : T("gzm.v3Leave", null, "wyjście");
      var mins = Math.ceil(info.dep0 - now - 1e-9), top;
      if (gone) {
        var ago = Math.max(0, Math.round(now - info.dep0));
        top = '<div class="v3-cd"><b>' + esc(info.dep0 <= now ? T("gzm.v3Gone", { n: ago }, "odjechał {n} min temu").replace("{n}", ago) : T("gzm.v3Missed", { t: C.fmt(info.leave) }, "nie zdążysz — wyjście było o {t}").replace("{t}", C.fmt(info.leave))) + "</b></div>";
      } else top = today ? v3Cd(mins, label, mins > V3_LIVE_MIN, info.dep0) : '<div class="v3-cd">📅 ' + esc(String(S.date || "").replace(/^\d{4}-(\d\d)-(\d\d)$/, "$2.$1")) + ' <b class="v3-far">' + esc(T("gzm.v3At", { t: C.fmt(info.dep0) }, "o {t}").replace("{t}", C.fmt(info.dep0))) + "</b></div>"; // 10.12: data była sklejona z godziną („2026-12-1107:46”)
      var depTxt = r0 ? v3Time(r0.depPlan, r0.dDep) : C.fmt(info.leave);
      var dur = isBad ? '<div class="v3-dur v3-bad" title="' + esc(T("gzm.v3BadHint", null, "przesiadka zagrożona — czas podróży niepewny")) + '">' + esc(v2Total(x.final - info.leave)) + "<small style=\"display:block;font-size:11.5px;font-weight:700\">" + esc(T("gzm.v3IfMake", null, "jeśli zdążysz")) + "</small></div>" : '<div class="v3-dur">' + esc(v2Total(x.final - info.leave)) + "</div>";
      var tt = '<div class="v3-tt"><b>' + depTxt + "</b> → <b>" + v3Time(finPlan, lastD) + "</b>" + dur + "</div>";
      var s0 = info.steps[0], sl = info.steps[info.steps.length - 1];
      var fromN = s0 ? (s0.k === "walk" ? s0.from : s0.from) : "", toN = sl ? sl.to : "";
      var ends = fromN || toN ? '<div class="v3-ends">' + esc(fromN) + " → " + esc(toN) + "</div>" : "";
      var leaveL = "";
      if (!gone && today && r0 && info.leave < r0.depPlan - 0.5 && mins <= V3_LIVE_MIN) {
        var lm = Math.ceil(info.leave - now - 1e-9);
        leaveL = '<div class="v3-leave">🚶 ' + esc(lm <= 0 ? T("gzm.v3LeaveNow", { t: C.fmt(info.leave) }, "wyjdź teraz (plan {t})").replace("{t}", C.fmt(info.leave)) : T("gzm.v3LeaveIn", { t: C.fmt(info.leave), n: lm }, "wyjdź o {t} — za {n} min").replace("{t}", C.fmt(info.leave)).replace("{n}", lm)) + "</div>";
      }
      var xs = info.steps.filter(function (q) { return q.k === "xfer"; }).length, walk = info.steps.reduce(function (a, q) { return a + (q.k === "walk" && !q.bike ? q.min : 0); }, 0), meta = [];
      if (st !== "ok" && !isBad) meta.push('<span class="' + F_CLS[st] + '">' + esc(fStTxt(st)) + "</span>");
      if (isBad) meta.push('<span class="ce-missed" style="font-weight:800">(!) ' + esc(T("gzm.v3BadHint", null, "przesiadka zagrożona — czas podróży niepewny")) + "</span>");
      var bx = info.rides.filter(function (q) { return q.train && legBus(q.leg); });
      bx.forEach(function (q) { meta.push('<span style="color:#fbbf24;font-weight:700">' + esc(legBus(q.leg)) + "</span>"); });
      if (xs || !bx.length) meta.push(esc(xs ? T(xs === 1 ? "gzm.v2cX1" : "gzm.v2cXn", { n: xs }, xs === 1 ? "1 przesiadka" : "{n} przesiadki").replace("{n}", xs) : T("gzm.v2Direct", null, "bez przesiadek")));
      if (walk) meta.push(esc(T("gzm.fWalk", { n: walk }, "pieszo {n} min").replace("{n}", walk)));
      var slw = x.net && x.net.slower;
      if (slw) meta.unshift('<span style="color:var(--muted)">⏬ ' + esc(T("gzm.slowerBadge", null, "później na miejscu")) + " · " + esc(T("gzm.slowerHint", { l: slw.line, d: C.fmt(slw.dep), a: C.fmt(slw.arr) }, "szybciej: {l} o {d} → {a}").replace("{l}", slw.line).replace("{d}", C.fmt(slw.dep)).replace("{a}", C.fmt(slw.arr))) + "</span>");
      if (x.why) meta.push(esc(x.why));
      if (!gone && today && inLive && !info.rides.some(function (q) { return q.dDep != null; })) meta.push('<span style="color:#94a3b8">' + esc(T("gzm.v3SchedAll", null, "wg rozkładu")) + "</span>");
      if (!gone && today && !inLive) meta.push('<span style="color:var(--muted)">' + esc(T("gzm.v3Sched", null, "wg rozkładu (na żywo od 3 h przed odjazdem)")) + "</span>");
      var cls = gone ? "v3-gone" : slw ? "" : isBad ? CE_ST.missed : CE_ST[st];
      return '<div class="card v2c v3 ' + cls + '"' + ' data-det="' + esc(dk) + '"' + (slw ? ' style="border-left-color:#64748b"' : "") + ">" +
        '<div class="v3-top">' + top + tt + "</div>" + ends + leaveL + v3Chain(info, bad) +
        '<div class="f-meta">' + meta.join(" · ") + "</div>" + (gone || !isBad ? "" : v3Safer(x, S)) + (gone || typeof bkOffers !== "function" ? "" : bkOffers(info, S, bad).map(function (o) { return o.html; }).join("")) +
        (!gone && fInline() ? '<div style="text-align:right;margin-top:6px"><button type="button" class="btn-sm secondary" data-trasa="' + esc(dk) + '">' + esc(T("gzm.v2Route", null, "▼ Trasa")) + "</button></div>" : "") + "</div>";
    }
    // odjechane (albo już nie do złapania) z poprzednich odświeżeń — wyszarzone u góry, najwyżej 2, do 30 min po odjeździe
    function v3Gone(S, out, now) {
      var keyNow = {}; out.forEach(function (x) { keyNow[detKey(x)] = 1; });
      var seenG = {}, gone = [];
      (S.v3gone || []).concat(S.v3prev || []).forEach(function (x) {
        var k = detKey(x); if (keyNow[k] || seenG[k]) return; seenG[k] = 1;
        if (!(x.start < now)) return;   // wypadła z listy z innego powodu (np. limit kart) — nie „odjechała”
        var d0; try { d0 = v3Info(x, S).dep0; } catch (e) { return; }
        if (now - d0 > 30) return;
        gone.push(x);
      });
      gone.sort(function (a, b) { return a.start - b.start; });
      S.v3gone = gone.slice(-2); S.v3prev = out.slice();
      return S.v3gone;
    }
    // ===== TODO 138 etap 2 (30.11, NA RAZIE PROFIL AUTORA): szczegóły jako pionowa oś czasu =====
    // przyklejony nagłówek „odjazd za X min”; dojście (szare tło) → jazda (jaśniejsze tło: linia, kierunek, czas jazdy, wszystkie
    // stacje/przystanki z godzinami i indeksami opóźnień) → przesiadka (szare tło: przejście, zapas na żywo, „(!)” gdy za mało) → cel
    function v3tCss() {
      if (document.getElementById("v3t-css")) return;
      var s = document.createElement("style"); s.id = "v3t-css";
      s.textContent = ".v3t-st{position:sticky;top:58px;z-index:4;background:#0f1a27;border:1px solid #2b3b4f;border-radius:12px;padding:8px 12px;margin:0 0 8px;display:flex;justify-content:space-between;align-items:center;gap:8px;cursor:pointer;box-shadow:0 4px 10px rgba(0,0,0,.35)}" +
        ".v3t-st .v3t-cd{font-size:16px;font-weight:800;color:#fff}.v3t-st .v3t-cd small{display:inline;font-size:12.5px;font-weight:400;color:#9fb0c2}.v3t-st .v3t-cd.now{color:#ffd400}.v3t-st .v3t-tt{text-align:right;font-size:14px;color:#cfe0f5;white-space:nowrap}.v3t-st .v3t-tt b{font-size:16px;color:#fff}" +
        ".v3t-b{border-radius:12px;padding:6px 10px;margin:6px 0}.v3t-walk,.v3t-x{background:#18212c}.v3t-ride{background:#22344a}.v3t-x.bad{background:rgba(255,77,77,.12);border:1px solid rgba(255,77,77,.45)}.v3t-x.tight{border:1px solid rgba(250,204,21,.35)}" +
        ".v3t-r{display:grid;grid-template-columns:68px 16px minmax(0,1fr);gap:6px;align-items:start;padding:2px 0;line-height:1.3}.v3t-r .t{font-weight:800;font-size:15px;white-space:nowrap}.v3t-r .t .v3-pl{display:block;font-size:11px;font-weight:400;color:#94a3b8;line-height:1.1}.v3t-r .t .v3-pl+.v3-rt{display:block}.v3t-r .t .v3-pl .v3-rd{font-size:11px}.v3t-r .t.sm{font-weight:400;font-size:13px;color:#cbd5e1}.v3-io{display:flex;align-items:baseline;gap:3px}.v3-io i{font-style:normal;font-weight:400;font-size:10px;color:#94a3b8;min-width:20px}" +
        ".v3t-r .d{position:relative;align-self:stretch;min-height:20px}.v3t-r .d::before{content:'';position:absolute;left:6px;top:0;bottom:0;border-left:3px solid #60a5fa}.v3t-r .d::after{content:'';position:absolute;left:2px;top:5px;width:11px;height:11px;border-radius:50%;background:#0f1a27;border:2px solid #60a5fa}" +
        ".v3t-r .d.sm::after{left:4px;top:7px;width:7px;height:7px;border-width:0;background:#93c5fd}.v3t-r .d.first::before{top:8px}.v3t-r .d.last::before{bottom:auto;height:8px}" +
        ".v3t-ride.bus .d::before,.v3t-ride.bus .d::after{border-color:#4ade80}.v3t-ride.bus .d.sm::after{background:#86efac}.v3t-ride.tram .d::before,.v3t-ride.tram .d::after{border-color:#c084fc}.v3t-ride.tram .d.sm::after{background:#d8b4fe}" +
        ".v3t-ride.trolley .d::before,.v3t-ride.trolley .d::after{border-color:#2dd4bf}.v3t-ride.trolley .d.sm::after{background:#5eead4}" +
        ".v3t-walk .d::before{border-left:3px dotted #64748b}.v3t-walk .d::after{border-color:#64748b}.v3t-r .n{font-weight:700;font-size:15px;min-width:0;overflow-wrap:break-word}.v3t-r .n.sm{font-weight:400;font-size:13px;color:#cbd5e1}.v3t-r .n small{display:block;font-weight:400;font-size:12px;color:#9fb0c2}" +
        ".v3t-r.past{opacity:.5}.v3t-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;font-weight:800;font-size:15.5px;margin:2px 0 4px}.v3t-h .dir{font-weight:400;color:#9fb0c2;font-size:13.5px}.v3t-h .rt{font-weight:400;color:#9fb0c2;font-size:12.5px}" +
        ".v3t-xl{font-weight:800;font-size:14.5px}.v3t-xl.ok{color:#4ade80}.v3t-xl.tight{color:#facc15}.v3t-xl.bad{color:#ff6b6b}.v3t-xs{font-size:12.5px;color:#9fb0c2;margin-top:2px}.v3t-load{font-size:12.5px;color:#9fb0c2;padding:2px 0 2px 90px}" +
        ".v3t-fold>summary{cursor:pointer;color:#9fb0c2;font-size:12.5px;list-style:none;padding:3px 0 3px 90px}.v3t-fold>summary::-webkit-details-marker{display:none}.v3t-ar::before{content:'▸'}.v3t-fold[open]>summary .v3t-ar::before{content:'▾'}.v3t-r.v3t-out{opacity:.6}.v3t-r.here{background:rgba(255,204,0,.14);border-radius:8px;opacity:1}.v3t-r.next{background:rgba(34,211,238,.10);border-radius:8px}.v3t-pos{font-size:13px;color:#e2e8f0;margin:-2px 0 5px}.v3t-pos.old{color:#94a3b8}.v3t-pos.bad{color:#ff6b6b;font-weight:800}.v3t-pos a{color:#8fb8f5}" +
        ".v3 details>summary,.v2c-open details>summary{min-height:24px}.v3t-r .mark-btns{display:flex;gap:4px;margin-top:3px}.v3t-r .mark-btn{min-height:24px;box-sizing:border-box;align-items:center;border:1.5px solid #8fa6bf;background:rgba(255,255,255,.08);border-radius:7px;padding:2px 6px;font-size:13.5px;line-height:1.2;text-decoration:none;color:inherit;display:inline-flex}.v3t-r .mark-btn.gzm{background:#7a1f2b;border-color:#a33}.v3t-r .mark-btn.on{background:#0b57d0;border-color:#ffd400}";
      document.head.appendChild(s);
    }
    // przystanki kursu GZM (cały kurs) + ib/ia wsiadania i wysiadki + opóźnienie na żywo (null = brak) — albo null (wczytywanie)
    function v3GzStops(q, date) {
      var p = netP[date];
      if (!p || !p._net) { tripHtml(q.trip, date, q.from, q.to, true); return null; }
      var net = p._net, ti = tripIndex(net, q.trip); if (ti < 0) return { rows: [], ib: -1, ia: -1, dl: null };
      var tr = net.j.trips[ti], pat = net.j.pats[tr[0]], seq = pat[1], off = pat[2];
      var rtT = rt && rt.trips && rt.trips[q.trip], dl = rtT && rtT[1] !== "X" ? Math.round((rtT[1] || 0) / 60) : null, cur = rtT ? rtT[0] : null;
      var ib = -1, ia = -1, loop = seq.some(function (sx, i) { return net.name[sx] === q.from && tr[1] + off[2 * i + 1] === q.depPlan; });   // kurs mija przystanek dwa razy (np. 10, Katowice AWF) — ten z godziną odjazdu
      seq.forEach(function (sx, i) { var nm = net.name[sx]; if (ib < 0 && nm === q.from && (!loop || tr[1] + off[2 * i + 1] === q.depPlan)) ib = i; else if (ib >= 0 && ia < 0 && nm === q.to) ia = i; });
      var rows = seq.map(function (sx, i) { return { t: tr[1] + off[2 * i + 1], n: net.name[sx] + stTag(net.j.stops[sx][3]), past: cur != null && i < cur }; });
      // TODO 138 (30.11, uzgodnione): gdzie jest pojazd — najbliższy przystanek do pozycji GPS z ZTM, wiek pozycji, rozkład gdy brak danych
      var nearIdx = -1, ago = null;
      if (rtT && rtT[2] != null) {
        var bd = 1e9; seq.forEach(function (sx, i) { var d2 = Math.pow(net.lat[sx] - rtT[2], 2) + Math.pow((net.lon[sx] - rtT[3]) * 0.64, 2); if (d2 < bd) { bd = d2; nearIdx = i; } });
        ago = rtT[4] ? Math.max(0, Math.round((Date.now() / 1000 - rtT[4]) / 60)) : null;
        if (!isFc(rtT)) { var pb = pastBound(cur, nearIdx, rtT[4]); if (pb !== cur) rows.forEach(function (r, i) { r.past = i < pb; }); }
      }
      var isToday = date === warsawNow().date, nowT = nowOn(date), schedIdx = -1;
      if (isToday) seq.forEach(function (sx, i) { if (tr[1] + off[2 * i + 1] <= nowT) schedIdx = i; });
      var pos = { cx: !!(rtT && rtT[1] === "X"), live: !!rtT && !isFc(rtT), fc: isFc(rtT) ? dl : null, st: isSt(rtT) ? dl : null, near: nearIdx, ago: ago, lat: rtT ? rtT[2] : null, lon: rtT ? rtT[3] : null,
        here: nearIdx >= 0 ? nearIdx : (cur != null ? cur - 1 : -1), sched: schedIdx, start: tr[1], end: tr[1] + off[2 * (seq.length - 1) + 1], today: isToday, nowT: nowT };
      return { rows: rows, ib: ib, ia: ia, dl: dl, pos: pos };
    }
    // cały bieg pociągu z opóźnieniem na każdej stacji (potwierdzone albo prognoza; null = brak) + ib/ia + route (do przycisków 🚏 🏁 🚌)
    function v3TrStops(leg, date) {
      if (!leg || !leg.orderId) return { rows: [], ib: -1, ia: -1 };
      var k = leg.scheduleId + "|" + leg.orderId + "|" + date, c = fTrainCache[k];
      if (!c) { fTrainStops(leg, date); return null; }
      if (c.p) return null;
      // notatka 1.12 269hfh: po nieudanym pobraniu oś czasu też ponawia sama po 30 s (wcześniej tylko przyciskiem)
      if (c.err) { if (Date.now() - c.at > 30000) { delete fTrainCache[k]; fTrainStops(leg, date); return null; } return { err: k }; }
      var isToday = date === warsawNow().date;
      if (isToday && c.d && !c.re && Date.now() - (c.at || 0) > 30000) {   // 2.12: co 30 s (było 60) — „jedzie · ostatnio” najwyżej ok. minuty za PLK; serwer i tak pyta PLK najwyżej raz na minutę
        c.re = true;
        fetch("/api/train-details?" + new URLSearchParams({ scheduleId: leg.scheduleId || "", orderId: leg.orderId || "", operatingDate: date || "", train: (leg.train && leg.train.number) || "", station: leg.board.stationName }).toString(), { cache: "no-store" })
          .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
          .then(function (d) { if (d && Array.isArray(d.route) && d.route.length) fTrainCache[k] = { d: d, at: Date.now() }; else { c.re = false; c.at = Date.now(); } rerender(); });
      }
      var route = c.d && Array.isArray(c.d.route) ? c.d.route : [], nn = function (v) { return String(v || "").trim().toLowerCase(); };
      var ib = route.findIndex(function (x) { return nn(x.stationName) === nn(leg.board.stationName); }), ia = -1;
      for (var i = Math.max(0, ib + 1); i < route.length; i++) if (nn(route[i].stationName) === nn(leg.alight.stationName)) { ia = i; break; }
      var lastIdx = -1; route.forEach(function (x, j) { if (x.status === "confirmed") lastIdx = j; });
      var rl = null; try { if (window.GuardCore && ib >= 0 && ia > ib) rl = GuardCore.readLeg({ board: { stationName: leg.board.stationName, time: leg.board.time }, alight: { stationName: leg.alight.stationName, time: leg.alight.time } }, c.d); } catch (e) {}
      var ls = lastIdx >= 0 ? route[lastIdx] : null;
      var tpos = { lastIdx: lastIdx, cx: !!(rl && !rl.noData && rl.cancelled), cxLikely: !!(rl && rl.cancelLikely), final: lastIdx === route.length - 1,
        stopped: !!(ls && ls.actualArrival && !ls.actualDeparture && lastIdx < route.length - 1),
        dl: ls ? (+ls.departureDelay || +ls.arrivalDelay || 0) : null,
        start: route.length ? C.hm(String(route[0].plannedDeparture || route[0].plannedTime || "").slice(0, 5)) : null, first: route.length ? route[0].stationName : "", fdl: route.length && route[0].forecastDepartureDelay != null && route[0].forecastDepartureDelay !== "" ? +route[0].forecastDepartureDelay : null, today: isToday, nowT: nowOn(date) };
      var num = function (v) { return v == null || v === "" || !isFinite(+v) ? null : +v; };
      var rows = route.map(function (x, j) {
        var arrOnly = j === ia || !x.plannedDeparture, pt = String((arrOnly ? x.plannedArrival : x.plannedDeparture) || x.plannedTime || x.plannedArrival || "").slice(0, 5);
        var dl = x.status === "confirmed" ? num(arrOnly ? x.arrivalDelay : x.departureDelay) : num(arrOnly ? x.forecastArrivalDelay : x.forecastDepartureDelay);
        var pl = x.platform && x.platform !== "-" ? x.platform : "", tk = x.track && x.track !== "-" ? x.track : "";
        var both = !!(x.plannedArrival && x.plannedDeparture);
        return { t: C.hm(pt), ta: both ? C.hm(String(x.plannedArrival).slice(0, 5)) : null, td: both ? C.hm(String(x.plannedDeparture).slice(0, 5)) : null,
          da: num(x.status === "confirmed" ? x.arrivalDelay : x.forecastArrivalDelay), dd: num(x.status === "confirmed" ? x.departureDelay : x.forecastDepartureDelay), n: x.stationName, dl: dl, past: x.status === "confirmed", plat: platBus(pl) ? platBus(pl) : pl ? (tk ? T("gzm.c99PlatTr", { p: pl, t: tk }, "peron {p}, tor {t}").replace("{p}", pl).replace("{t}", tk) : T("gzm.c99Plat", { p: pl }, "peron {p}").replace("{p}", pl)) : "" };
      });
      return { rows: rows, ib: ib, ia: ia, route: route, tpos: tpos, ms: c.ms || 0 };
    }
    // liczba stacji/przystanków przed Tobą: PL z odmianą, inne języki z tłumaczenia (gzm.v3pLeftT / v3pLeftG)
    function v3Left(n, tr) {
      var k = tr ? "gzm.v3pLeftT" : "gzm.v3pLeftG", lg = window.I18n && I18n.getLang ? I18n.getLang() : "pl";
      if (lg !== "pl" && window.I18n) { var v = I18n.t(k, { n: n }); if (v !== k) return v; }
      return n + " " + (tr ? v3Pl(n, "stacja", "stacje", "stacji") : v3Pl(n, "przystanek", "przystanki", "przystanków")) + " " + T("gzm.v3pBefore", null, "przed Tobą");
    }
    function v3Mid(n, tr) {
      var k = tr ? "gzm.v3tMidT" : "gzm.v3tMidG", lg = window.I18n && I18n.getLang ? I18n.getLang() : "pl";
      if (lg !== "pl" && window.I18n) { var v = I18n.t(k, { n: n }); if (v !== k) return v; }
      return n + " " + (tr ? v3Pl(n, "stacja pośrednia", "stacje pośrednie", "stacji pośrednich") : v3Pl(n, "przystanek pośredni", "przystanki pośrednie", "przystanków pośrednich"));
    }
    function v3Pl(n, a, b, c) { var m10 = n % 10, m100 = n % 100; return n === 1 ? a : (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) ? b : c; }
    function v3tAt(v) { var m = /(\d{1,2}):(\d{2})/.exec(String(v || "")); return m ? (m[1].length < 2 ? "0" : "") + m[1] + ":" + m[2] : ""; }
    // stan pojazdu pod nazwą linii/pociągu (uzgodnione 30.11): jedzie / stoi / nie wyjechał / dojechał / odwołany / brak danych
    function v3PosLine(q, data) {
      if (!data || !data.rows) return "";
      // notatka 1.12 269hfh: gdy dane pociągu wczytywały się dłużej niż 2 s — czas wczytania przy stanie (do diagnozy)
      var slow = q.train && data.ms > 2000 ? ' <span style="color:#94a3b8;font-size:11px">⏱ ' + (data.ms / 1000).toFixed(1).replace(".", ",") + " s</span>" : "";
      var L = function (txt, cls) { return '<div class="v3t-pos' + (cls ? " " + cls : "") + '">' + txt + slow + "</div>"; };
      if (q.train) {
        var t = data.tpos; if (!t) return "";
        if (t.cx) return L("⚫ " + esc(t.cxLikely ? T("gzm.v3pCxLikely", null, "prawdopodobnie odwołany") : T("gzm.v3pCx", null, "odwołany (wg PLK)")), "bad");
        var ls = t.lastIdx >= 0 ? data.route[t.lastIdx] : null, at = ls ? v3tAt(ls.actualDeparture || ls.actualArrival || ls.actualTime) : "";
        if (ls && t.final) return L("✅ " + esc(T("gzm.v3pArrived", { s: ls.stationName, t: at }, "dojechał · {s} {t}").replace("{s}", ls.stationName).replace("{t}", at)));
        if (ls && t.stopped) return L("🚉 " + esc(T("gzm.v3pStops", { s: ls.stationName, t: at }, "stoi: {s} (przyjazd {t})").replace("{s}", ls.stationName).replace("{t}", at)));
        if (ls) return L("🟢 " + esc(T("gzm.v3pRuns", { s: ls.stationName, t: at }, "jedzie · ostatnio: {s} {t}").replace("{s}", ls.stationName).replace("{t}", at)) + (t.dl ? " (" + (t.dl > 0 ? "+" : "−") + Math.abs(t.dl) + ")" : ""));
        if (!t.today) return "";
        if (t.fdl > 0) return L("⏳ " + esc(T("gzm.v3pLateStart", { s: t.first, t: C.fmt(t.start), n: t.fdl }, "jeszcze nie wyjechał z: {s} — opóźniony start (plan {t}, prognoza +{n} min)").replace("{s}", t.first).replace("{t}", C.fmt(t.start)).replace("{n}", t.fdl)));
        if (t.start != null && t.nowT < t.start) return L("⏳ " + esc(T("gzm.v3pNotYet", { s: t.first, t: C.fmt(t.start) }, "jeszcze nie wyjechał z: {s} (start {t})").replace("{s}", t.first).replace("{t}", C.fmt(t.start))));
        if (t.fdl === 0) return L("⏳ " + esc(T("gzm.v3pNoDep", { s: t.first, t: C.fmt(t.start) }, "PLK nie potwierdził jeszcze odjazdu z: {s} (plan {t})").replace("{s}", t.first).replace("{t}", C.fmt(t.start))), "old");
        return L("❔ " + esc(T("gzm.v3pNoData", null, "brak danych z PLK o położeniu pociągu")), "old nl312");
      }
      var p = data.pos; if (!p) return "";
      var nm = function (i) { return i >= 0 && data.rows[i] ? data.rows[i].n : ""; };
      if (p.cx) return L("⚫ " + esc(T("gzm.v3pGzCx", null, "kurs odwołany (ZTM)")), "bad");
      if (p.st) return L("⏳ " + esc(stTxt(p.st)));
      if (p.live && p.near >= 0) {
        var old = p.ago != null && p.ago > 5, map = p.lat != null ? ' · <a href="https://www.openstreetmap.org/?mlat=' + p.lat + "&mlon=" + p.lon + "#map=17/" + p.lat + "/" + p.lon + '" target="_blank" rel="noopener">🗺️ ' + esc(T("gzm.tMap", null, "mapa")) + "</a>" : "";
        return L((old ? "🕒 " : "🟢 ") + esc(T("gzm.v3pNear", { s: nm(p.near) }, "jedzie · w pobliżu: {s}").replace("{s}", nm(p.near))) +
          (p.ago != null ? " · " + esc(old ? T("gzm.v3pOld", { n: p.ago }, "pozycja sprzed {n} min").replace("{n}", p.ago) : T("gzm.tAgo", { n: p.ago }, "{n} min temu").replace("{n}", p.ago)) : "") + map, old ? "old" : "");
      }
      if (p.live) return L("🟢 " + esc(T("gzm.v3pLive", null, "jedzie (dane na żywo)")) + (p.here >= 0 ? " · " + esc(T("gzm.v3pLast", { s: nm(p.here) }, "ostatnio: {s}").replace("{s}", nm(p.here))) : ""));
      if (!p.today) return "";
      if (p.fc) return L("⏳ " + esc(T("gzm.v3pGzFc", { s: nm(0), t: C.fmt(p.start), n: p.fc }, "jeszcze nie wyjechał z: {s} — pojazd kończy poprzedni kurs (plan {t}, prognoza +{n} min)").replace("{s}", nm(0)).replace("{t}", C.fmt(p.start)).replace("{n}", p.fc)));
      if (p.nowT < p.start) return L("⏳ " + esc(T("gzm.v3pGzNotYet", { s: nm(0), t: C.fmt(p.start) }, "jeszcze nie wyjechał z: {s} (wg rozkładu start {t})").replace("{s}", nm(0)).replace("{t}", C.fmt(p.start))), "old");
      if (p.nowT < p.end && p.sched >= 0) return L("🕒 " + esc(T("gzm.v3pSched", { a: nm(p.sched), b: nm(p.sched + 1) }, "brak pozycji na żywo, opóźnienie nieznane — wg planu byłby między: {a} → {b}").replace("{a}", nm(p.sched)).replace("{b}", nm(p.sched + 1))), "old nl312");
      // TODO 238 (notatka 15.12): po końcu kursu ZTM nie podaje pozycji — zamiast ogólnego „brak danych” mówimy, że kurs się skończył
      if (p.end != null && p.nowT >= p.end && authorFlag()) return L("✔ " + esc(T("gzm.v3pGzDone", { t: C.fmt(p.end) }, "kurs zakończony (wg rozkładu {t}) — dane na żywo są tylko w czasie jazdy").replace("{t}", C.fmt(p.end))), "old");
      return L("❔ " + esc(T("gzm.v3pGzNoData", null, "brak danych na żywo — nie wiadomo, czy jest opóźniony")), "old nl312");
    }
    function v3tRow(t, sup, name, sub, cls, dcls) {
      var k337 = window.OS337 && OS337.on ? OS337.key(name) : "";   // TODO 337: otwarte przyciski przetrwają odświeżenie
      if (k337 && OS337.isOpen(k337)) cls = (cls ? cls + " " : "") + "o337";
      return '<div class="v3t-r' + (cls ? " " + cls : "") + '"' + (k337 ? ' data-k337="' + esc(k337) + '"' : "") + '><div class="t' + (dcls && dcls.indexOf("sm") >= 0 ? " sm" : "") + '">' + (typeof t === "string" ? t : t != null ? (sup && typeof sup === "object" ? v3Time(t, sup.d, true) : C.fmt(t) + (sup || "")) : "") + '</div><div class="d' + (dcls ? " " + dcls : "") + '"></div><div class="n' + (dcls && dcls.indexOf("sm") >= 0 ? " sm" : "") + '">' + name + (sub ? "<small>" + sub + "</small>" : "") + "</div></div>";
    }
    // ===== TODO 286 (19.12, notatka bgjr8x): trasa kursu autobusu/tramwaju w Pilnowanych jak w planerze („Połączenia”) —
    // oś czasu: „▶ wsiadasz” / „⏹ wysiadasz”, przystanki pośrednie zwinięte, gdzie jest pojazd, opóźnienie przy godzinie.
    // Te same klocki co karta planera (v3GzStops, v3PosLine, v3tRow); null = brak danych → stary widok (tripHtml).
    function v3RideBox(tid, date, board, alight) {
      var net = netP[date] && netP[date]._net; if (!net) return null;
      var ti = tripIndex(net, tid); if (ti < 0) return null;
      var tr = net.j.trips[ti], pat = net.j.pats[tr[0]], seq = pat[1], off = pat[2], ln = net.j.lines[pat[0]] || [], ib0 = -1;
      seq.forEach(function (sx, i) { if (ib0 < 0 && net.name[sx] === board) ib0 = i; });
      if (ib0 < 0) return null;
      var endView = !alight; if (endView) alight = net.name[seq[seq.length - 1]];   // TODO 318: bez celu — do końca linii
      var kind = ln[1] === 0 ? "tram" : ln[1] === 11 ? "trolley" : "bus", icon = { tram: "🚋", trolley: "🚎", bus: "🚌" }[kind];
      var q = { k: "ride", trip: tid, from: board, to: alight, depPlan: tr[1] + off[2 * ib0 + 1], icon: icon, line: ln[0] || "", head: ln[2] || "", train: false };
      var data = v3GzStops(q, date);
      if (!data || !data.rows || data.ib < 0 || data.ia <= data.ib) return null;
      v3tCss();
      var ib = data.ib, ia = data.ia, inLive = date === warsawNow().date && q.depPlan - nowOn(date) <= V3_LIVE_MIN;
      var rideMin = Math.round(data.rows[ia].t - data.rows[ib].t), dDep = inLive && data.dl != null ? data.dl : null;
      var h = '<div class="v3t-h">' + icon + " " + esc(q.line) + (q.head ? ' <span class="dir">→ ' + esc(q.head) + "</span>" : "") + ' <span class="rt">· ' + esc(T("gzm.v3tRide", { n: rideMin }, "jazda {n} min").replace("{n}", rideMin)) + "</span>" + (dDep != null ? v3Tag(dDep) : "") + "</div>";
      h += v3PosLine(q, data);
      var hereIdx = data.pos && data.pos.live ? data.pos.here : -1, finalPos = hereIdx >= data.rows.length - 1;
      var one = function (r, j, seg) {
        var end = j === ib || j === ia, d = inLive ? data.dl : null;
        if (!end && !d) d = null;
        var lab = end ? '<span style="font-size:11.5px;font-weight:800;color:' + (j === ib ? "#93c5fd" : "#fca5a5") + '">' + esc(j === ib ? (endView ? T("gzm.v3tHere", null, "▶ tu stoisz") : T("gzm.v3tOn", null, "▶ wsiadasz")) : (endView ? T("gzm.v3tEnd", null, "🏁 koniec trasy") : T("gzm.v3tOff", null, "⏹ wysiadasz"))) + "</span> " : "";
        var isHere = j === hereIdx, isNext = hereIdx >= 0 && j === hereIdx + 1 && !finalPos;
        var pre = isHere ? icon + " " : isNext && !end ? "▷ " : r.past ? '<span style="color:#86efac">✓</span> ' : "";
        var tag = isHere ? '<span style="color:#ffd400;font-weight:800">' + esc(T("gzm.v3pHereG", null, "pojazd teraz tutaj")) + "</span> " : isNext ? '<span style="color:#67e8f9;font-weight:700">' + esc(T("gzm.v3pNextG", null, "następny")) + "</span> " : "";
        return v3tRow(r.t, { d: d }, pre + lab + esc(r.n), tag, (r.past && !isHere ? "past" : "") + (isHere ? " here" : isNext ? " next" : "") + (seg ? "" : " v3t-out"), (end ? "" : "sm") + (j === ib ? " first" : "") + (j === ia ? " last" : ""));
      };
      var fold = function (a, b, side) {
        if (b < a) return ""; var part = []; for (var j = a; j <= b; j++) part.push(one(data.rows[j], j, side === "m"));
        var key = "v3f|" + side + "|gzg|" + tid, n = b - a + 1, posTxt = "";
        if ((side === "m" || side === "b") && hereIdx >= a && hereIdx <= b) posTxt = " · " + icon + " " + T("gzm.v3pFoldG", { s: data.rows[hereIdx].n }, "pojazd teraz: {s}").replace("{s}", data.rows[hereIdx].n) + (side === "b" ? ", " + v3Left(ib - hereIdx, false) : "");
        var txt = side === "m" ? v3Mid(n, false) : side === "b" ? T("gzm.tBeforeStop", { n: n }, "▸ wcześniejsze przystanki ({n})") : T("gzm.tAfterStop", { n: n }, "▸ dalsze przystanki ({n})");
        return '<details class="v3t-fold" data-mk="' + esc(key) + '"' + (moreOpen[key] ? " open" : "") + '><summary><span class="v3t-ar"></span> ' + esc(String(txt).replace("{n}", n).replace(/^\s*[▸▾]\s*/, "")) + (posTxt ? '<b style="color:#ffd400">' + esc(posTxt) + "</b>" : "") + "</summary>" + part.join("") + "</details>";
      };
      var rows = fold(0, ib - 1, "b") + one(data.rows[ib], ib, true) + fold(ib + 1, ia - 1, "m") + one(data.rows[ia], ia, true) + fold(ia + 1, data.rows.length - 1, "a");
      return '<div class="v3t-b v3t-ride ' + kind + '">' + h + rows + "</div>" + lineLink(net, pat, tr, date, board);
    }
    // TODO 158 etap B: rower zamiast odcinka komunikacją (kolejne autobusy/tramwaje między pociągami liczone razem). Propozycja, gdy:
    // odjazd spóźniony ≥ 10 min i rower szybciej, przesiadka tego odcinka zagrożona, albo (bez dalszego pociągu) rower ≥ 5 min szybciej.
    // Gdy dalej jest pociąg, rower musi zdążyć z 2 min zapasu. Tylko odjazdy w ciągu 90 min (liczba rowerów jest na teraz).
    function bkOffers(info, S, bad) {
      var out = []; if (!window.BikesNear || !BikesNear.modeOn || !BikesNear.modeOn() || S.date !== warsawNow().date) return out;
      var st = info.steps, now = nowOn(S.date), prevT = null, net = S.net || (netP[S.date] && netP[S.date]._net);
      var real = function (q) { return (q.arrPlan != null ? q.arrPlan : q.arr) + (q.dArr || 0); };
      for (var i = 0; i < st.length; i++) {
        var f = st[i]; if (f.k !== "ride") continue;
        if (f.train) { prevT = f; continue; }
        var j = i, last = f, nextT = null, walk = 0, names = [f.icon + " " + f.line], late = f.dDep >= 10;
        for (var k = i + 1; k < st.length; k++) {
          if (st[k].k === "walk") walk += st[k].min;
          if (st[k].k !== "ride") continue;
          if (st[k].train) { nextT = st[k]; break; }
          last = st[k]; j = k; walk = 0; names.push(last.icon + " " + last.line); if (last.dDep >= 10) late = true;
        }
        var lo = prevT ? st.indexOf(prevT) : i, hi = nextT ? st.indexOf(nextT) : j, risk = bad.some(function (b) { return b > lo && b < hi; });
        var pS = function (n) { var p = net && bkPt(n, net); return p ? { lat: p[0], lon: p[1] } : null; };
        var t0 = Math.max(now, prevT ? real(prevT) + 2 : f.depPlan), r = f.depReal >= now - 1 && t0 - now <= 90 ? BikesNear.route(prevT ? { name: prevT.to } : pS(f.from), nextT ? { name: nextT.from } : pS(last.to)) : null;
        if (r) {
          var at = t0 + r.min, gain = Math.round(last.arr + (nextT ? walk : 0) - at), ok = nextT ? at + 2 <= nextT.depReal : true;
          if (ok && Math.abs(gain) < 300 && ((late && gain > 0) || risk || (!nextT && gain >= 5)))
            out.push({ i: i, html: BikesNear.offerHtml({ r: r, line: names.join(" + "), to: nextT ? nextT.from : last.to, at: C.fmt(at), gain: risk ? 0 : gain }) });
        }
        i = j;
      }
      return out;
    }
    // ===== TODO 158 etap C (7.12, profil autora): trasy z rowerem na stację i ze stacji =====
    function bkModeC(date) { return !!(gzm && window.BikesNear && BikesNear.modeOn && BikesNear.ready && BikesNear.modeOn() && date === warsawNow().date); }
    function bkEnd(net, pl, st2, names) { if (pl) return { lat: pl.lat, lon: pl.lon }; if (st2) return { lat: st2.lat, lon: st2.lon }; var p = names && names.length ? bkPt(names[0], net) : null; return p ? { lat: p[0], lon: p[1] } : null; }
    // najwyżej jedna dodatkowa stacja startu i jedna końca (= najwyżej 2 zapytania do PLK więcej), i tylko gdy rower wyraźnie (≥ 3 min)
    // bije stacje już wybrane; miara: czas rowerem + reszta drogi w linii prostej po 1 km/min
    function bkCombos(net, E, accSt, egrSt) {
      var A = bkEnd(net, E.fromPlace, E.fromSt, E.fN), B = bkEnd(net, E.toPlace, E.toSt, E.tN), out = [];
      if (!A || !B || !accSt.length || !egrSt.length || havM(A.lat, A.lon, B.lat, B.lon) < 5000) return out;
      var best = function (P, Q, used, rev) {
        var sc = function (x) { var r = rev ? BikesNear.route(x, P) : BikesNear.route(P, x); return r && (!rev || r.n >= 2) ? r.min + havM(x.lat, x.lon, Q.lat, Q.lon) / 1000 : 1e9; };
        var have = Math.min.apply(null, used.map(function (x) { return Math.min(sc(x), havM(x.lat, x.lon, P.lat, P.lon) * 1.15 / 72 + havM(x.lat, x.lon, Q.lat, Q.lon) / 1000); })), top = null, ts = have - 3;
        (index.stations || []).forEach(function (x) { if (havM(x.lat, x.lon, P.lat, P.lon) > 6000 || used.some(function (y) { return y.id === x.id; })) return; var s = sc(x); if (s < ts) { ts = s; top = x; } });
        return top;
      };
      var a = E.fromSt ? null : best(A, B, accSt, false), e = E.toSt ? null : best(B, A, egrSt, true);
      if (a && a.id !== egrSt[0].id) out.push({ a: { st: a }, e: { st: egrSt[0] }, bk: 1 });
      if (e && e.id !== accSt[0].id) out.push({ a: { st: accSt[0] }, e: { st: e }, bk: 1 });
      return out;
    }
    // rower dla pary stacji p: a = start → stacja, e = stacja → cel (+ 2 min peron ↔ ulica); na drugim końcu co najmniej 2 rowery
    function bkEnds(S, p) {
      if (!bkModeC(S.date)) return {};
      var A = S.fromSt ? null : bkEnd(S.net, S.fromPlace, null, S.fN), B = S.toSt ? null : bkEnd(S.net, S.toPlace, null, S.tN), g = function (x) { return { lat: x.lat, lon: x.lon }; };
      var a = A && BikesNear.route(A, g(p.cb.a.st)), e = B && BikesNear.route(g(p.cb.e.st), B);
      return { a: a || null, e: e && e.n >= 2 ? e : null };
    }
    // najwyżej 2 warianty z rowerem, tylko gdy żadne zwykłe połączenie nie jest podobnie dobre (wyjście i przyjazd w granicach 5 min)
    function bkPick(bk, out, now, bad) {
      var seen = {}, res = [], bf = Math.min.apply(null, out.map(function (y) { return y.final; }));   // out = wszystkie zwykłe połączenia, także te spoza listy
      bk.filter(function (b) { return b.start >= now - 1 && b.start - now <= 90 && !(b.final - bf > 30) && !bad(b) && !out.some(function (y) { return y.start >= b.start - 5 && y.final <= b.final + 5; }); })
        .sort(function (x, y) { return x.final - y.final || y.start - x.start || x.bk - y.bk; })
        .forEach(function (b) {
          if (res.length >= 2 || seen[b.it.arrivalTime + b.it.departureTime] || res.some(function (y) { return y.start >= b.start && y.final <= b.final; })) return;
          seen[b.it.arrivalTime + b.it.departureTime] = 1; res.push(b);
        });
      return res;
    }
    function bkPt(name, net) { bk158(name, false, net); var p = net._bkPt && net._bkPt[name]; return p ? [p[0] / p[2], p[1] / p[2]] : null; }
    // cała trasa rowerem — jedna propozycja nad wynikami, gdy rower dojeżdża najpóźniej 5 min po najszybszym połączeniu
    function bkWhole(S, geo, base, out) {
      if (!geo || !window.BikesNear || !BikesNear.modeOn || !BikesNear.modeOn() || S.date !== warsawNow().date) return "";
      var now = nowOn(S.date), t0 = Math.max(now, base), g = function (p) { return Array.isArray(p) ? { lat: p[0], lon: p[1] } : p; };
      var r = t0 - now <= 90 ? BikesNear.route(g(geo.s), g(geo.e)) : null;
      var fin = Math.min.apply(null, out.map(function (x) { return x.final; }));
      return r && t0 + r.min <= fin + 5 ? BikesNear.offerHtml({ r: r, line: "", to: T("gzm.fThere", null, "Na miejscu"), at: C.fmt(t0 + r.min), gain: isFinite(fin) ? Math.round(fin - t0 - r.min) : 0 }) : "";
    }
    document.addEventListener("bikemode", function () {
      var box = root.querySelector(".gz-modes"); if (box) box.innerHTML = modesHtml();
      if (st.dir === "C" && cState && root.querySelector("#gzCRes .card")) renderC();
    });
    // TODO 158 etap A: 🚲 przy przystanku (środek słupków o tej nazwie) albo stacji kolejowej
    function bk158(name, train, net) {
      if (!window.BikesNear || !BikesNear.chip || !name) return "";
      if (train) return BikesNear.chip({ name: name });
      if (!net) return "";
      if (!net._bkPt) { net._bkPt = {}; for (var i = 0; i < net.n; i++) { var o = net._bkPt[net.name[i]] || (net._bkPt[net.name[i]] = [0, 0, 0]); o[0] += net.lat[i]; o[1] += net.lon[i]; o[2]++; } }
      var p = net._bkPt[name]; return p ? BikesNear.chip({ lat: p[0] / p[2], lon: p[1] / p[2] }) : "";
    }
    function v3Full(x, S) {
      var net158 = S.net || (netP[S.date] && netP[S.date]._net) || null;
      v3Css(); v3tCss();
      var info = v3Info(x, S), now = nowOn(S.date), today = S.date === warsawNow().date, date = S.date;
      var inLive = today && info.dep0 - now <= V3_LIVE_MIN;
      if (!inLive) info.rides.forEach(function (q) { q.dDep = null; q.dArr = null; });
      var bad = v3BadXfers(x, info), live = x.it && S.tLive && S.tLive[itKeyC(x)], lts = (live && live.transfers) || [], kT = 0;
      var anyLive = info.rides.some(function (q) { return q.dDep != null; });
      var mins = Math.ceil(info.dep0 - now - 1e-9), r0 = info.r0;
      var cd = !today ? "📅 " + esc(S.date) : mins > V3_LIVE_MIN ? esc(T("gzm.v3At", { t: C.fmt(info.dep0) }, "o {t}").replace("{t}", C.fmt(info.dep0))) : mins < -1 ? esc(T("gzm.v3Gone", { n: -mins >= 60 ? Math.floor(-mins / 60) + " h " + (-mins % 60) : -mins }, "odjechał {n} min temu").replace("{n}", -mins >= 60 ? Math.floor(-mins / 60) + " h " + (-mins % 60) : -mins)) : mins <= 0 ? esc(T("gzm.v3Now", null, "teraz")) : esc(T("gzm.v3In", { t: mins >= 60 ? Math.floor(mins / 60) + " h " + (mins % 60) + " min" : mins + " min" }, "za {t}").replace("{t}", mins >= 60 ? Math.floor(mins / 60) + " h " + (mins % 60) + " min" : mins + " min"));
      var head = '<div class="v3t-st c-head"><div class="v3t-cd' + (today && mins <= 0 && mins >= -1 ? " now" : "") + '"><small>' + esc(r0 ? T("gzm.v3Dep", null, "odjazd") : T("gzm.v3Leave", null, "wyjście")) + "</small> " + cd + "</div>" +
        '<div class="v3t-tt"><b>' + C.fmt(info.leave) + " → " + C.fmt(x.final) + "</b><br>" + (bad.length ? '<span style="color:#ff6b6b;font-weight:800">(!) ' + esc(v2Total(x.final - info.leave)) + " · " + esc(T("gzm.v3IfMake", null, "jeśli zdążysz")) + "</span>" : esc(v2Total(x.final - info.leave))) +
        (today && inLive && !anyLive ? ' · <span style="color:#94a3b8">' + esc(T("gzm.v3SchedAll", null, "wg rozkładu")) + "</span>" : "") + "</div></div>";
      var out = [], st = info.steps, prevRide = null, pendW = null, bk158B = bkOffers(info, S, bad);
      var walkTxt = function (w) { return esc(T("gzm.fWalkTo", { n: w.min, s: w.to }, "{n} min do: {s}").replace("{n}", w.min).replace("{s}", w.to || "")) + fMk(w) + (w.mb || "") + (w.pw ? myWalkHtml(w.pw) : ""); };
      st.forEach(function (q, i) {
        if (q.k === "walk" && q.bike) {
          out.push('<div class="v3t-b v3t-walk">' + v3tRow(prevRide ? prevRide.arrReal : info.leave, "", "🚲 <b>" + esc(prevRide ? T("bikes.toDest", null, "Rowerem do celu") : T("bikes.toSt", null, "Rowerem na stację")) + "</b> · " + walkTxt(q), esc(BikesNear.partsTxt(q.bike)) + "<br>" + esc(T("bikes.plat", null, "+ 2 min na przejście na peron lub z peronu")), "", "first last") + "</div>");
          return;
        }
        if (q.k === "walk") {
          var nx = st[i + 1];
          if (prevRide && nx && nx.k === "xfer") { pendW = pendW ? { min: pendW.min + q.min, from: pendW.from, to: q.to, mk: q.mk, mb: q.mb, pw: q.pw || pendW.pw } : q; return; }
          if (!prevRide) out.push('<div class="v3t-b v3t-walk">' + v3tRow(info.leave, "", "🚶 <b>" + esc(i === 0 ? T("gzm.fLeave", null, "Wyjdź") : T("gzm.fGo", null, "Przejdź")) + "</b> · " + walkTxt(q), "", "", "first last") + "</div>");
          else out.push('<div class="v3t-b v3t-walk">' + v3tRow(prevRide.arrReal, "", "🚶 <b>" + esc(T("gzm.fOnFoot", null, "Pieszo do celu")) + "</b> · " + walkTxt(q), "", "", "first last") + "</div>");
          return;
        }
        if (q.k === "xfer") {
          var pr = prevRide, nxR = null; for (var j = i + 1; j < st.length; j++) if (st[j].k === "ride") { nxR = st[j]; break; }
          var sl = q.slack, isBad = bad.indexOf(i) >= 0, tight = q.st === "tight";
          if (pr && nxR && pr.train && nxR.train) { var lt = lts[kT++]; if (lt && typeof lt.slack === "number") { sl = lt.slack - (lt.need || 0); tight = lt.status === "risk"; } }
          var cls = isBad ? "bad" : tight ? "tight" : "ok";
          var lbl = sl < 0 ? T("xfer.short", { n: -sl }, "{n} min za mało").replace("{n}", -sl) : isBad ? T("xfer.edge", { n: sl }, "{n} min — na granicy").replace("{n}", sl) : tight ? T("xfer.tight", { n: sl }, "{n} min zapasu — na styk").replace("{n}", sl) : T("xfer.spare", { n: sl }, "{n} min zapasu").replace("{n}", sl);
          out.push('<div class="v3t-b v3t-x ' + cls + '"><div class="v3t-xl ' + cls + '">' + (isBad ? "(!) " : "🔁 ") + esc(T("gzm.v3tX", { s: q.at }, "Przesiadka: {s}").replace("{s}", q.at || "")) + " · " + esc(lbl) + "</div>" +
            (pendW ? '<div class="v3t-xs">🚶 ' + esc(T("xfer.walk", { a: pendW.from, b: pendW.to }, "Przejście: {a} → {b}").replace("{a}", pendW.from || "").replace("{b}", pendW.to || "")) + " · " + pendW.min + " min" + fMk(pendW) + (pendW.mb || "") + (pendW.pw ? myWalkHtml(pendW.pw) : "") + "</div>" : "") +
            (inLive && (anyLive || (pr && pr.live)) ? '<div class="v3t-xs">' + esc(T("gzm.v3tXLive", null, "zapas liczony z opóźnieniami na żywo")) + "</div>" : "") + "</div>");
          if (isBad && pr && pr.train && nxR && !nxR.train) { var altT3 = altFromTrain(x); if (altT3) out.push(altHtml(altT3)); }   // TODO 229 (A)
          pendW = null; return;
        }
        if (q.k !== "ride") return;
        var kind = q.train ? "train" : q.icon === "🚋" ? "tram" : q.icon === "🚎" ? "trolley" : "bus";
        var nm = q.train ? (gTrainName(q.leg) || q.line) : q.line, arrPlan = q.train ? (q.arrPlan != null ? q.arrPlan : q.arr) : q.arr - (q.live ? (q.delay || 0) : 0);
        q.arrReal = arrPlan + (q.dArr || 0);
        var rideMin = Math.round(arrPlan - q.depPlan);
        var dir = q.head || ""; if (q.train && q.leg) { var tc = fTrainCache[q.leg.scheduleId + "|" + q.leg.orderId + "|" + date], trt = tc && tc.d && Array.isArray(tc.d.route) ? tc.d.route : null; if (trt && trt.length) dir = trt[trt.length - 1].stationName; }
        var h = '<div class="v3t-h">' + q.icon + " " + esc(nm) + (dir ? ' <span class="dir">→ ' + esc(dir) + "</span>" : "") + ' <span class="rt">· ' + esc(T("gzm.v3tRide", { n: rideMin }, "jazda {n} min").replace("{n}", rideMin)) + "</span>" + (q.dDep != null ? v3Tag(q.dDep) : "") + "</div>" + (q.train && legBus(q.leg) ? '<div style="color:#fbbf24;font-weight:700;font-size:13.5px;margin:0 0 4px">' + esc(legBus(q.leg)) + "</div>" : "");
        var rows = [], data = q.train ? v3TrStops(q.leg, date) : v3GzStops(q, date);
        h += v3PosLine(q, data);
        var stand = function (n) { return n ? T("gzm.stand", { n: n }, "st. {n}").replace("{n}", n) : ""; };
        var p99 = q.train ? fTrainPlat(q.leg, date) : null;
        if (data && data.rows && data.ib >= 0 && data.ia > data.ib) {
          var hereIdx = q.train ? (data.tpos ? data.tpos.lastIdx : -1) : (data.pos && data.pos.live ? data.pos.here : -1);
          var finalPos = q.train ? !!(data.tpos && data.tpos.final) : hereIdx >= data.rows.length - 1;
          var hereAt = q.train && hereIdx >= 0 ? v3tAt(data.route[hereIdx].actualDeparture || data.route[hereIdx].actualArrival || data.route[hereIdx].actualTime) : "";
          var ib = data.ib, ia = data.ia, mk = q.train ? function (j) { var h = window.StopsView && StopsView.marks ? StopsView.marks(data.route, j, ib, ia, { leg: q.leg, date: date, onReady: rerender }) : "";
            return h && window.PlanerDz ? '<span data-dzk="' + esc(PlanerDz.reg(q.leg, date, data.route, ib, ia)) + '" data-i="' + j + '">' + h + "</span>" : h; } : function () { return ""; };
          var one = function (r, j, seg) {
            var end = j === ib || j === ia;
            var d = !inLive ? null : q.train ? r.dl : data.dl;
            if (q.train && d == null && !r.past && j === ib) d = q.dDep;
            if (!end && !d) d = null;   // poza wsiadaniem i wysiadką znak tylko przy odchyleniu (bez „OK” przy każdej)
            var lab = end ? '<span style="font-size:11.5px;font-weight:800;color:' + (j === ib ? "#93c5fd" : "#fca5a5") + '">' + esc(j === ib ? T("gzm.v3tOn", null, "▶ wsiadasz") : T("gzm.v3tOff", null, "⏹ wysiadasz")) + "</span> " : "";
            var isHere = j === hereIdx, isNext = hereIdx >= 0 && j === hereIdx + 1 && !finalPos;
            var pre = isHere ? (q.train ? "🚆 " : q.icon + " ") : isNext && !end ? "▷ " : r.past ? '<span style="color:#86efac">✓</span> ' : "";
            var tag = isHere ? '<span style="color:#ffd400;font-weight:800">' + esc(q.train ? T("gzm.v3pHereT", { t: hereAt }, "pociąg tu był {t}").replace("{t}", hereAt) : T("gzm.v3pHereG", null, "pojazd teraz tutaj")) + "</span> " :
              isNext ? '<span style="color:#67e8f9;font-weight:700">' + esc(q.train ? T("gzm.v3pNextT", null, "następna") : T("gzm.v3pNextG", null, "następny")) + "</span> " : "";
            var sub = tag + (q.train ? esc(r.plat || "") : "") + mk(j);
            var tm = r.t;
            if (q.train && r.ta != null && r.td != null) {
              var io = function (lbl, t, dv) { return '<div class="v3-io">' + (window.OS337 && OS337.on ? "" : "<i>" + esc(lbl) + "</i>") + "<span>" + v3Time(t, inLive ? dv : null, true) + "</span></div>"; };
              tm = io(T("gzm.v3tArr", null, "prz."), r.ta, r.da) + io(T("gzm.v3tDep", null, "odj."), r.td, r.dd);
            }
            return v3tRow(tm, { d: d }, pre + lab + esc(r.n) + (end ? bk158(q.train ? r.n : String(r.n).split(" · ")[0], q.train, net158) : ""), sub, (r.past && !isHere ? "past" : "") + (isHere ? " here" : isNext ? " next" : "") + (seg ? "" : " v3t-out"), (end ? "" : "sm") + (j === ib ? " first" : "") + (j === ia ? " last" : ""));
          };
          var fk = (q.train ? "tr|" + (q.leg && q.leg.orderId) : "gz|" + q.trip);
          var fold = function (a, b, side) {
            if (b < a) return ""; var part = []; for (var j = a; j <= b; j++) part.push(one(data.rows[j], j, side === "m"));
            var key = "v3f|" + side + "|" + fk, n = b - a + 1, posTxt = "";
            if (side === "m" && hereIdx >= a && hereIdx <= b) posTxt = " · " + (q.train ? "🚆 " + T("gzm.v3pFoldT", { s: data.rows[hereIdx].n }, "pociąg teraz: {s}").replace("{s}", data.rows[hereIdx].n) : q.icon + " " + T("gzm.v3pFoldG", { s: data.rows[hereIdx].n }, "pojazd teraz: {s}").replace("{s}", data.rows[hereIdx].n));
            if (side === "b" && hereIdx >= a && hereIdx <= b) {
              var left = ib - hereIdx;
              posTxt = " · " + (q.train ? "🚆 " + T("gzm.v3pFoldT", { s: data.rows[hereIdx].n }, "pociąg teraz: {s}").replace("{s}", data.rows[hereIdx].n) : q.icon + " " + T("gzm.v3pFoldG", { s: data.rows[hereIdx].n }, "pojazd teraz: {s}").replace("{s}", data.rows[hereIdx].n)) +
                ", " + v3Left(left, q.train);
            }
            var txt = side === "m" ? v3Mid(n, q.train) : q.train ? (side === "b" ? T("gzm.tBefore", { n: n }, "▸ wcześniejsze stacje pociągu ({n})") : T("gzm.tAfter", { n: n }, "▸ dalsze stacje pociągu ({n})")) : (side === "b" ? T("gzm.tBeforeStop", { n: n }, "▸ wcześniejsze przystanki ({n})") : T("gzm.tAfterStop", { n: n }, "▸ dalsze przystanki ({n})"));
            return '<details class="v3t-fold" data-mk="' + esc(key) + '"' + (moreOpen[key] ? " open" : "") + '><summary><span class="v3t-ar"></span> ' + esc(String(txt).replace("{n}", n).replace(/^\s*[▸▾]\s*/, "")) + (posTxt ? '<b style="color:#ffd400">' + esc(posTxt) + "</b>" : "") + "</summary>" + part.join("") + "</details>";
          };
          rows.push(fold(0, ib - 1, "b"));
          // notatka 1.12 j41iup: przegląd połączenia — stacje pośrednie Twojego odcinka zwinięte (stuknięcie rozwija)
          rows.push(one(data.rows[ib], ib, true));
          rows.push(fold(ib + 1, ia - 1, "m"));
          rows.push(one(data.rows[ia], ia, true));
          rows.push(fold(ia + 1, data.rows.length - 1, "a"));
        } else {
          rows.push(v3tRow(q.depPlan, { d: q.dDep }, esc(q.from) + bk158(q.from, q.train, net158), q.train ? esc((p99 && p99.b) || "") : esc(stand(q.fromSt)), "", "first"));
          if (data === null) rows.push('<div class="v3t-load">' + esc(T("gzm.v3tLoad", null, "Wczytuję przystanki…")) + "</div>");
          else if (data && data.err) rows.push('<div class="v3t-load" style="color:#fbbf24">⚠️ ' + esc(T("gzm.tLoadErr", null, "Nie udało się wczytać przystanków pociągu.")) + ' <button type="button" class="btn-sm secondary" data-trretry="' + esc(data.err) + '" style="padding:2px 9px">🔄 ' + esc(T("gzm.tRetry", null, "Spróbuj ponownie")) + "</button></div>");
          rows.push(v3tRow(arrPlan, { d: q.dArr }, esc(q.to) + bk158(q.to, q.train, net158), q.train ? esc((p99 && p99.a) || "") : esc(stand(q.toSt)), "", "last"));
        }
        bk158B.forEach(function (o) { if (o.i === i) out.push(o.html); });
        out.push('<div class="v3t-b v3t-ride ' + kind + '">' + h + rows.join("") + "</div>");
        prevRide = q;
      });
      var lastD = info.rN ? (info.rN.train ? (info.rN.dArr != null ? (x.tDelay || 0) : null) : info.rN.dArr) : null;
      out.push('<div class="v3t-b v3t-walk">' + v3tRow(x.final - (lastD || 0), { d: inLive ? lastD : null }, "🏁 <b>" + esc(T("gzm.fThere", null, "Na miejscu")) + "</b>" + (x.why ? ' <span style="color:var(--muted);font-weight:400">· ' + esc(x.why) + "</span>" : ""), "", "", "first last") + "</div>");
      return head + out.join("") + (window.StopsView && StopsView.xNote && st.some(function (q) { return q.k === "xfer"; }) ? StopsView.xNote() : "");
    }
    function fRow(h, w, sm, cls) { return "<tr" + (cls ? ' class="' + cls + '"' : "") + '><td class="h">' + h + '</td><td class="w">' + w + (sm ? '<span class="f-sm">' + sm + "</span>" : "") + "</td></tr>"; }
    function fMk(q) { return q.mk ? " (" + esc(q.mk) + ")" : ""; }
    // 25.11 (prośba: „tak samo czytelnie w Pociąg + GZM”): pod przejazdem jego przystanki — odcinek widoczny, przed i po zwinięte.
    // GZM: bieg kursu z rozkładu ZTM (tripHtml); pociąg: trasa z PLK (/api/train-details, wczytywana raz, pamiętana).
    var fTrainCache = {};
    root.addEventListener("click", function (e) { var b = e.target.closest("[data-trretry]"); if (!b) return; e.stopPropagation(); delete fTrainCache[b.getAttribute("data-trretry")]; rerender(); }, true);
    // TODO 99 (26.11): perony i tory przy wsiadaniu i wysiadaniu — z biegu pociągu (to samo zapytanie i ta sama pamięć co „Trasa”)
    function fTrainPlat(leg, date) {
      if (!leg || !leg.orderId) return null;
      var k = leg.scheduleId + "|" + leg.orderId + "|" + date; if (!fTrainCache[k]) fTrainStops(leg, date);
      var c = fTrainCache[k], route = c && c.d && Array.isArray(c.d.route) ? c.d.route : null; if (!route) return null;
      var nn = function (v) { return String(v || "").trim().toLowerCase(); }, ib = route.findIndex(function (x) { return nn(x.stationName) === nn(leg.board.stationName); }), ia = -1;
      for (var i = Math.max(0, ib + 1); i < route.length; i++) if (nn(route[i].stationName) === nn(leg.alight.stationName)) { ia = i; break; }
      var pt = function (x) {
        if (!x) return ""; var p = x.platform && x.platform !== "-" ? x.platform : "", t = x.track && x.track !== "-" ? x.track : "";
        return platBus(p) ? platBus(p) : p ? (t ? T("gzm.c99PlatTr", { p: p, t: t }, "peron {p}, tor {t}").replace("{p}", p).replace("{t}", t) : T("gzm.c99Plat", { p: p }, "peron {p}").replace("{p}", p)) : "";
      };
      return { b: pt(ib >= 0 ? route[ib] : null), a: pt(ia >= 0 ? route[ia] : null) };
    }
    function fTrainStops(leg, date) {
      var k = leg.scheduleId + "|" + leg.orderId + "|" + date, c = fTrainCache[k];
      if (!c) {
        fTrainCache[k] = { p: true };
        var t0 = Date.now(), st0 = 0;   // notatka 1.12 269hfh: czas wczytania (autor widzi go przy stanie pociągu, gdy > 2 s)
        fetch("/api/train-details?" + new URLSearchParams({ scheduleId: leg.scheduleId || "", orderId: leg.orderId || "", operatingDate: date || "", train: (leg.train && leg.train.number) || "", station: leg.board.stationName }).toString())
          .then(function (r) { st0 = r.status; return r.ok ? r.json() : null; }).catch(function () { st0 = st0 || "net"; return null; })
          // notatka 30.11 14:00 („trasy się nie rozwijają”): nieudane pobranie NIE zostaje w pamięci na stałe — ponowienie po 30 s albo przyciskiem
          .then(function (d) {
            var ok = d && Array.isArray(d.route) && d.route.length;
            fTrainCache[k] = ok ? { d: d, at: Date.now(), ms: Date.now() - t0 } : { err: true, at: Date.now(), ms: Date.now() - t0 };
            // 2.12: chwilowe „Nie udało się wczytać przystanków” — do dziennika awarii (kod HTTP / net / brak trasy), raz na 10 min
            if (!ok && window.ErrLog) ErrLog.report("gzm-train-stops", st0 === 200 ? "no-route" : String(st0 || "?"));
            rerender();
          });
        c = fTrainCache[k];
      }
      if (c.p) return '<div class="gz-trip-pos" style="color:var(--muted)">' + esc(T("gzm.tLoading", null, "Wczytuję bieg kursu…")) + "</div>";
      if (c.err) {
        if (Date.now() - c.at > 30000) { delete fTrainCache[k]; return fTrainStops(leg, date); }
        return '<div class="gz-trip-pos" style="color:#fbbf24;margin:4px 0">⚠️ ' + esc(T("gzm.tLoadErr", null, "Nie udało się wczytać przystanków pociągu.")) +
          ' <button type="button" class="btn-sm secondary" data-trretry="' + esc(k) + '" style="padding:2px 9px">🔄 ' + esc(T("gzm.tRetry", null, "Spróbuj ponownie")) + "</button></div>";
      }
      var route = c.d && Array.isArray(c.d.route) ? c.d.route : [], nn = function (v) { return String(v || "").trim().toLowerCase(); };
      var ib = route.findIndex(function (x) { return nn(x.stationName) === nn(leg.board.stationName); }), ia = -1;
      for (var i = Math.max(0, ib + 1); i < route.length; i++) if (nn(route[i].stationName) === nn(leg.alight.stationName)) { ia = i; break; }
      if (ib < 0 || ia < 0) return '<div class="gz-trip-pos" style="color:var(--muted);margin:4px 0">' + esc(T("gzm.tNoStops", null, "PLK nie podało przystanków tego odcinka.")) + "</div>";
      // TODO 103: wygląd „Biegu pociągu” (🚏/🏁 → dzienniczek, 🚌 → przesiadki GZM)
      if (window.StopsView) return StopsView.html(route, ib, ia, { leg: leg, date: date, key: "f|" + leg.orderId, onReady: rerender });
      var rows = route.map(function (x, i) {
        var t = String((i === ia ? x.plannedArrival : x.plannedDeparture) || x.plannedTime || "").slice(0, 5);
        var dl = x.status === "confirmed" ? (i === ia ? x.arrivalDelay : x.departureDelay) : (i === ia ? x.forecastArrivalDelay : x.forecastDepartureDelay);
        var tt = dl > 0 ? '<span class="plan-strike">' + esc(t) + "</span> " + C.fmt(C.hm(t) + (+dl)) : esc(t);
        var pl = x.platform && x.platform !== "-" ? ' <span style="opacity:.7">· ' + esc(platBus(x.platform) || T("gzm.platN", { p: x.platform }, "peron {p}")) + "</span>" : "";
        return '<div class="gz-tr' + (x.status === "confirmed" ? " past" : "") + (i === ib || i === ia ? " me" : "") + '"><div>' + tt + "</div><div>" + esc(x.stationName) + pl + "</div></div>";
      });
      return foldRoute(rows, ib, ia, "f|" + leg.orderId, "station");
    }
    // 25.11: „▼ Trasa” = przystanki każdego pojazdu w karcie (pod jego wierszem); rozwinięcie karty samo — bez przystanków.
    function lateAccOn() { return true; }   // dojazd tuż przed pociągiem w zwykłym GZM — dla wszystkich od 8.12 (decyzja autora)
    function rel27() { if (Date.now() >= Date.parse("2026-11-27T16:00:00+01:00")) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }   // wydanie zmian z 26–27.11 (TODO 109)
    function xAuthor() { if (Date.now() >= Date.parse("2026-11-26T16:00:00+01:00")) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }   // TODO 113: nowy wygląd przesiadki — najpierw profil autora
    function fInline() { if (ceOn() && Date.now() >= Date.parse("2026-11-25T17:00:00+01:00")) return true; try { return ceOn() && localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }   // dla wszystkich od 25.11 17:00 (zaplanowane), wcześniej profil autora
    function fStops(q) {
      if (!fInline()) return "";
      var date = (cState && cState.date) || warsawNow().date, h = "";
      if (q.trip) h = tripHtml(q.trip, date, q.from, q.to, true);
      else if (q.leg && q.leg.orderId) h = fTrainStops(q.leg, date);
      if (h && !q.trip && window.StopsView) return '<tr class="f-stops"><td colspan="2" style="padding:0">' + h + "</td></tr>";   // pociąg: cała szerokość karty (notatka 25.11)
      // notatka 25.11: autobus/tramwaj też na całą szerokość karty (w prawej kolumnie było za wąsko)
      return h ? '<tr class="f-stops"><td colspan="2" style="padding:0"><div class="gz-trip" style="margin:2px 0 4px;font-size:14px">' + h + "</div></td></tr>" : "";
    }
    // treść rozwiniętej karty (zamiast nagłówka i listy odcinków); reszta karty — jak dotąd
    function ceFull(x, S) {
      var steps = ceSteps(x, S), leave = ceLeave(x), rows = [], firstRide = -1, lastRide = -1, prevArr = null, showStops = !!tripOpen[detKey(x)];
      steps.forEach(function (q, i) { if (q.k === "ride") { if (firstRide < 0) firstRide = i; lastRide = i; } });
      if (window.StopsView && StopsView.legA && xAuthor()) return ceFullA(x, steps, leave, showStops, firstRide, lastRide);   // 26.11 wariant A
      steps.forEach(function (q, i) {
        if (q.k === "walk") {
          if (i < firstRide || firstRide < 0) { rows.push(fRow(C.fmt(leave), "🚶 " + esc(i === 0 ? T("gzm.fLeave", null, "Wyjdź") : T("gzm.fGo", null, "Przejdź")), esc(T("gzm.fWalkTo", { n: q.min, s: q.to }, "{n} min do: {s}")) + fMk(q) + q.mb)); return; }
          if (i > lastRide) { rows.push(fRow(C.fmt(prevArr), "🚶 " + esc(T("gzm.fOnFoot", null, "Pieszo do celu")), esc(T("gzm.fWalkTo", { n: q.min, s: q.to }, "{n} min do: {s}")) + fMk(q) + q.mb)); return; }
          return;   // między kursami — w wierszu przesiadki
        }
        if (q.k === "xfer") {
          var w = steps[i - 1] && steps[i - 1].k === "walk" ? steps[i - 1] : null, sl = '<span class="' + F_CLS[q.st] + '">' + (q.st === "missed" ? esc(T("gzm.ceMiss", { n: -q.slack }, "brakuje {n} min — możesz nie zdążyć")) : esc(T("gzm.fSlack", { n: q.slack }, "zapas {n} min"))) + "</span>";
          // TODO 113 (26.11, profil autora): przesiadka jako jedna odpowiedź — ten sam wygląd co w Pilnowanych i wyszukiwarce kolejowej
          if (window.StopsView && StopsView.xfer && xAuthor()) {
            var nx = steps[i + 1] || {}, xs = { ok: "ok", tight: "risk", edge: "edge", missed: "broken" }[q.st] || "ok";
            var xn = w ? '<div class="xv-p">🚶 ' + esc(T("xfer.walk", { a: w.from, b: w.to }, "Przejście: {a} → {b}").replace("{a}", w.from).replace("{b}", w.to)) + " · " + w.min + " min" + fMk(w) + (w.mb || "") + "</div>" : "";
            var xd = []; if (w) xd.push(T("xfer.dWalk", { n: w.min }, "Na przejście liczymy {n} min").replace("{n}", w.min));
            rows.push('<tr class="f-x"><td colspan="2" style="padding:0">' + StopsView.xfer({ station: w ? w.to : q.at, status: xs, slack: q.slack,
              arr: prevArr != null ? C.fmt(prevArr) : "", dep: nx.dep != null ? C.fmt(nx.dep) : "", depPlan: nx.depPlan != null ? C.fmt(nx.depPlan) : "", info: xn, details: xd, key: "f|" + (q.at || "") + "|" + (nx.dep || "") }) + "</td></tr>");
            return;
          }
          var what = w ? "🚶 " + esc(w.from) + " → <b>" + esc(w.to) + "</b>" : "⏳ " + esc(T("gzm.ceXfer", { s: "" }, "Przesiadka: {s}")) + "<b>" + esc(q.at) + "</b>";
          rows.push(fRow(prevArr != null ? C.fmt(prevArr) : "", what, (w ? w.min + " min" + fMk(w) + " · " : "") + sl + (w ? w.mb : ""), "x-" + q.st));
          return;
        }
        var live = q.live ? (q.delay ? '<span class="ce-tight">+' + q.delay + " min " + esc(T("gzm.ceLive", null, "na żywo")) + "</span>" : esc(T("gzm.ceOnTime", null, "jedzie punktualnie"))) : q.arrDelay ? '<span class="ce-tight">+' + q.arrDelay + " min " + esc(T("gzm.ceLive", null, "na żywo")) + "</span>" : "";
        var from = esc(q.from) + (q.fromSt ? ", " + esc(T("gzm.stand", { n: q.fromSt }, "st. {n}")) : "");
        var p99 = q.train && xAuthor() ? fTrainPlat(q.leg, (cState && cState.date) || warsawNow().date) : null;   // TODO 99
        if (p99 && p99.b) from += ", <b>" + esc(p99.b) + "</b>";
        var sm = esc(T("gzm.fFrom", { s: "" }, "z: {s}")) + from + " · " + esc(T("gzm.fOff", { t: "" }, "wysiadasz {t}")) + ceTime(q.arrPlan != null ? q.arrPlan : q.arr, q.arrDelay ? q.arr : null) + (q.toSt ? " (" + esc(T("gzm.stand", { n: q.toSt }, "st. {n}")) + ")" : "") + (p99 && p99.a ? ", " + esc(p99.a) : "") + (live ? " · " + live : "");
        rows.push(fRow(ceTime(q.depPlan, q.delay ? q.dep : null), (q.train && xAuthor() ? q.icon + " <b>" + esc(q.line) + "</b>" : fRideName(q)) + " → " + esc(q.to), sm, "f-ride"));   // TODO 99: pełny numer, np. S9 40362
        if (showStops) rows.push(fStops(q));
        prevArr = q.arr;
      });
      rows.push(fRow(C.fmt(x.final), "🏁 <b>" + esc(T("gzm.fThere", null, "Na miejscu")) + "</b>", x.why ? esc(x.why) : ""));
      // TODO 99: czas podróży i liczba przesiadek pod godzinami
      var m99 = ""; if (xAuthor()) { var nx99 = steps.filter(function (q) { return q.k === "xfer"; }).length; m99 = '<div style="font-size:13.5px;color:var(--muted);margin-top:2px">⏱️ ' + esc(v2Total(x.final - leave)) + " · " + esc(nx99 ? T("gzm.c99X", { n: nx99 }, "przesiadki: {n}").replace("{n}", nx99) : T("gzm.c99Direct", null, "bez przesiadek")) + "</div>"; }
      return '<div class="c-head" style="display:block">' + fR1(x, steps, leave) + m99 + '</div><table class="f-tt">' + rows.join("") + "</table>";
    }
    // ===== TODO 229 (autor + testerzy): alternatywy od zagrożonej przesiadki — liczone od nowa do celu,
    // ze startem na przystanku przesiadki ORAZ na każdym dalszym przystanku pojazdu, którym jedziesz (godziny na żywo):
    // „podjedź dalej tym samym i przejdź kawałek” wychodzi samo. Zapas na przesiadkę +1 min (jak przy wysiadaniu).
    function altOn() { return true; }   // 15.12: dla wszystkich
    function altLegsTxt(jn, net) {
      var p = [];
      mergeWalks(jn.legs).forEach(function (l) {
        if (l.type === "walk") { if (l.min) p.push("🚶 " + l.min + " min"); return; }
        p.push((TYPE_ICON[l.kind] || "🚌") + " <b>" + esc(l.line) + "</b> " + C.fmt(l.dep) + " " + esc(l.fromName || net.name[l.from]) + " → " + esc(l.toName || net.name[l.to]));
      });
      return p.join(" · ");
    }
    // wspólne: znajdź pierwszą zagrożoną przesiadkę i policz dojazdy od niej (zapas „pad” min na przesiadkę)
    function altSearch(jn, pad) {
      if (!altOn() || !cState || !cState.netO || !cState.net) return null;
      var net = cState.net, legs = mergeWalks(jn.legs), prev = null, wb = 0, at = -1;
      for (var i = 0; i < legs.length; i++) {
        var l = legs[i];
        if (l.type === "walk") { if (prev) wb += l.min; continue; }
        if (prev) { var st = ceXst(l.dep - prev.arr - wb); if (st === "edge" || st === "missed") { at = i; break; } }
        prev = l; wb = 0;
      }
      if (at < 0 || !prev || !prev.trip) return null;
      var ti = tripIndex(net, prev.trip); if (ti < 0) return null;
      var tr = net.j.trips[ti], pat = net.j.pats[tr[0]], seq = pat[1], off = pat[2], pos = -1;
      for (var k = 0; k < seq.length; k++) if (seq[k] === prev.to) { pos = k; break; }
      if (pos < 0) return null;
      var dl = prev.arr - (tr[1] + off[2 * pos]), from = [];
      for (var k2 = pos; k2 < seq.length; k2++) from.push({ s: seq[k2], t: tr[1] + off[2 * k2] + dl + pad, pos: k2, arr: tr[1] + off[2 * k2] + dl });
      var o = Object.assign({}, cState.netO, { fromStops: from.map(function (f) { return { s: f.s, t: f.t }; }), dep: from[0].t, count: 6, maxDep: from[0].t + 90 });
      delete o.from; delete o.withSlower;
      var sig = function (j) { return j.legs.filter(function (q) { return q.type === "ride"; }).map(function (q) { return q.trip; }).join(">"); };
      var rest = legs.slice(at).filter(function (q) { return q.type === "ride"; }).map(function (q) { return q.trip; }).join(">"), seen = {};
      var alts = GzmRaptor.search(net, o).map(function (j) { return withPlaceWalks(j, null, cState.netTP); })
        .filter(function (j) { var s = sig(j); if (s === rest || seen[s]) return false; seen[s] = 1; return true; })
        .sort(function (a, b) { return a.arr - b.arr; });
      return { prev: prev, from: from, seq: seq, alts: alts, net: net };
    }
    // reguła TODO 229 (decyzja autora 14.12: próg 5 min): bez zysku nie ryzykujemy; strata ≤ 5 min → pewniejszy pierwszy
    var SAFE_MAX_LOSS = 5;
    function fK(x) { return x.final + (x.net && x.net._pen || 0); }   // ryzykowny „na styk” zaraz za pewniejszym
    function startStop(j) { var r0 = j.legs.find(function (q) { return q.type === "ride"; }); return j.legs[0].type === "walk" ? j.legs[0].from : r0 ? r0.from : null; }
    function safeVariant(jn) {
      var a = altSearch(jn, 2); if (!a || !a.alts.length) return null;
      var ix = jn.legs.indexOf(a.prev); if (ix < 0) return null;
      for (var i = 0; i < a.alts.length; i++) {
        var alt = a.alts[i], s0 = startStop(alt), f = a.from.find(function (x) { return x.s === s0; }); if (!f) continue;
        var pv = a.prev;
        if (f.pos !== a.from[0].pos) pv = Object.assign({}, a.prev, { to: f.s, toName: a.net.name[f.s], toCode: String(a.net.j.stops[f.s][3] || ""), arr: f.arr });   // jedź dalej tym samym
        var nj = Object.assign({}, jn, { legs: jn.legs.slice(0, ix).concat([pv], alt.legs), arr: alt.arr });
        var ok = true, prev = null, wb = 0;
        mergeWalks(nj.legs).forEach(function (l) { if (l.type === "walk") { if (prev) wb += l.min; return; } if (prev) { var st = ceXst(l.dep - prev.arr - wb); if (st === "edge" || st === "missed") ok = false; } prev = l; wb = 0; });
        if (ok) return nj;
      }
      return null;
    }
    function saferList(list) {
      if (!altOn()) return list;
      var out = [];
      list.forEach(function (jn) {
        var sv = null; try { sv = safeVariant(jn); } catch (e) { sv = null; }
        if (!sv || sv.arr - jn.arr > SAFE_MAX_LOSS) { out.push(jn); return; }
        sv._why = sv.arr <= jn.arr ? T("gzm.safeSame", null, "pewniejsza przesiadka, ten sam przyjazd") : T("gzm.safeLoss", { n: sv.arr - jn.arr }, "pewniejsza przesiadka (+{n} min)").replace("{n}", sv.arr - jn.arr);
        out.push(sv);
        if (sv.arr > jn.arr) { jn._why = T("gzm.riskyFast", null, "szybciej, ale przesiadka na styk"); jn._pen = sv.arr - jn.arr + 0.5; out.push(jn); }
      });
      return out;
    }
    // TODO 229 (A, 15.12; autor + testerzy): planer Pociąg + komunikacja — przesiadka z pociągu na autobus/tramwaj.
    // Dojazdy od stacji (c.egr) są już policzone ze wszystkich słupków przy stacji; zapas = odjazd − (przyjazd pociągu + dojście).
    function egrSlack(e, poles, arr) {
      var r0 = e.legs.find(function (l) { return l.type === "ride"; }); if (!r0) return 99;
      var wk = 0; e.legs.some(function (l) { if (l.type === "walk") { wk += l.min; return false; } return true; });
      var p0 = e.legs[0].type === "walk" ? e.legs[0].from : r0.from, pw = (poles.find(function (q) { return q.s === p0; }) || {}).walk || 0;
      return r0.dep - arr - wk - pw;
    }
    function egrRisky(e, poles, arr) { var st = ceXst(egrSlack(e, poles, arr)); return st === "edge" || st === "missed"; }
    function saferEgr(list, poles, arr) {
      if (!altOn() || !list.length || !egrRisky(list[0], poles, arr)) return list;
      var safe = list.find(function (e) { return !egrRisky(e, poles, arr); });
      if (!safe || safe.arr - list[0].arr > SAFE_MAX_LOSS) return list;
      var out = [safe].concat(list.filter(function (e) { return e !== safe; }));
      safe._why = safe.arr <= list[0].arr ? T("gzm.safeSame", null, "pewniejsza przesiadka, ten sam przyjazd") : T("gzm.safeLoss", { n: safe.arr - list[0].arr }, "pewniejsza przesiadka (+{n} min)").replace("{n}", safe.arr - list[0].arr);
      return out;
    }
    // blok „🔀 Gdyby przesiadka nie wyszła” pod pociągiem, gdy przesiadka na autobus/tramwaj jest na granicy, a pewniejszej bez dużej straty nie ma
    function altFromTrain(x) {
      if (!altOn() || x.net || !x.c || !x.c.egr || x.c.egr.length < 2 || !x.p || !cState || !cState.net) return null;
      if (x._altT !== undefined) return x._altT;
      x._altT = null;
      try {
        var poles = polesOf(x.p.cb.e.st), e0 = x.c.egr[0];
        if (!egrRisky(e0, poles, x.arr)) return null;
        var seen = {}, sig = function (j) { return j.legs.filter(function (q) { return q.type === "ride"; }).map(function (q) { return q.trip; }).join(">"); };
        seen[sig(e0)] = 1;
        var alts = x.c.egr.slice(1).filter(function (e) { var s = sig(e); if (seen[s] || egrRisky(e, poles, x.arr)) return false; seen[s] = 1; return true; })
          .sort(function (a, b) { return a.arr - b.arr; }).slice(0, 3);
        if (!alts.length) return null;
        x._altT = { at: x.p.cb.e.st.n, line: "", alts: alts.map(function (j) { return { arr: j.arr, diff: j.arr - x.final, stayTo: "", txt: altLegsTxt(j, cState.net) }; }) };
      } catch (e) { x._altT = null; }
      return x._altT;
    }
    function altFrom(x) {
      if (!x.net || !altOn() || !cState || !cState.netO || !cState.net) return null;
      var jn = x.net; if (jn._alt !== undefined) return jn._alt;
      jn._alt = null;
      var net = cState.net, legs = mergeWalks(jn.legs), prev = null, wb = 0, at = -1;
      for (var i = 0; i < legs.length; i++) {
        var l = legs[i];
        if (l.type === "walk") { if (prev) wb += l.min; continue; }
        if (prev) { var st = ceXst(l.dep - prev.arr - wb); if (st === "edge" || st === "missed") { at = i; break; } }
        prev = l; wb = 0;
      }
      if (at < 0 || !prev || !prev.trip) return null;
      try {
        var ti = tripIndex(net, prev.trip); if (ti < 0) return null;
        var tr = net.j.trips[ti], pat = net.j.pats[tr[0]], seq = pat[1], off = pat[2], pos = -1;
        for (var k = 0; k < seq.length; k++) if (seq[k] === prev.to) { pos = k; break; }
        if (pos < 0) return null;
        var dl = prev.arr - (tr[1] + off[2 * pos]), from = [];
        for (var k2 = pos; k2 < seq.length; k2++) from.push({ s: seq[k2], t: tr[1] + off[2 * k2] + dl + 1 });
        var o = Object.assign({}, cState.netO, { fromStops: from, dep: from[0].t, count: 6, maxDep: from[0].t + 90 });
        delete o.from; delete o.withSlower;
        var sig = function (j) { return j.legs.filter(function (q) { return q.type === "ride"; }).map(function (q) { return q.trip; }).join(">"); };
        var rest = legs.slice(at).filter(function (q) { return q.type === "ride"; }).map(function (q) { return q.trip; }).join(">");
        var seen = {}, alts = GzmRaptor.search(net, o).map(function (j) { return withPlaceWalks(j, null, cState.netTP); })
          .filter(function (j) { var s = sig(j); if (s === rest || seen[s]) return false; seen[s] = 1; return true; })
          .sort(function (a, b) { return a.arr - b.arr; }).slice(0, 3);
        if (!alts.length) return null;
        jn._alt = { at: prev.toName || net.name[prev.to], trip: prev.trip, line: prev.line, final: x.final, alts: alts.map(function (j) {
          var r0 = j.legs.find(function (q) { return q.type === "ride"; }), stay = r0 && from.some(function (f, ix) { return ix > 0 && f.s === (j.legs[0].type === "walk" ? j.legs[0].from : r0.from); });
          var o0 = j.legs[0].type === "walk" ? j.legs[0].from : r0 ? r0.from : null;
          return { arr: j.arr, diff: j.arr - x.final, stayTo: stay && o0 != null ? net.name[o0] : "", txt: altLegsTxt(j, net) };
        }) };
      } catch (e) { jn._alt = null; }
      return jn._alt;
    }
    function altHtml(a) {
      var h = '<div class="gz-alt" style="margin:6px 0 10px;padding:9px 11px;border:1px solid #f59e0b;border-radius:11px;background:#2a2416">' +
        '<div style="font-weight:800;margin-bottom:5px">🔀 ' + esc(T("gzm.altHead", { s: a.at }, "Gdyby przesiadka nie wyszła — od: {s}").replace("{s}", a.at)) + "</div>";
      a.alts.forEach(function (x) {
        var d = x.diff, dTxt = d <= 0 ? "✅ " + T("gzm.altSame", null, "bez straty") : "+" + d + " min";
        h += '<div style="padding:5px 0;border-top:1px solid #4a3f22;font-size:14px;line-height:1.4"><b>' + esc(T("gzm.altArr", { t: C.fmt(x.arr) }, "przyjazd {t}").replace("{t}", C.fmt(x.arr))) + "</b> · " + esc(dTxt) +
          (x.stayTo ? '<br><span style="color:#ffd400">' + esc(T("gzm.altStay", { l: a.line, s: x.stayTo }, "jedź dalej {l} do: {s}").replace("{l}", a.line).replace("{s}", x.stayTo)) + "</span>" : "") +
          '<br><span style="color:var(--muted)">' + x.txt + "</span></div>";
      });
      return h + "</div>";
    }
    // ===== 26.11 wariant A (dla wszystkich od 15:00): pojazd nad wszystkim, linia odjazdu i przyjazdu, odpowiedź o przesiadce
    // w linii przyjazdu na stację przesiadki, reszta w „▸ szczegóły” — ten sam układ co w Pilnowanych i wyszukiwarce kolejowej
    function ceFullA(x, steps, leave, showStops, firstRide, lastRide) {
      var date = (cState && cState.date) || warsawNow().date, out = [], prevArr = null, XS = { ok: "ok", tight: "risk", edge: "edge", missed: "broken" };
      var line = function (t, ico, txt) { return '<div class="jl-r" style="padding:6px 0"><div class="jl-t">' + t + '</div><div class="jl-s" style="font-weight:400">' + ico + " " + txt + "</div><div></div></div>"; };
      steps.forEach(function (q, i) {
        if (q.k === "walk") {
          if (i < firstRide || firstRide < 0) out.push(line(C.fmt(leave), "🚶", "<b>" + esc(i === 0 ? T("gzm.fLeave", null, "Wyjdź") : T("gzm.fGo", null, "Przejdź")) + "</b> · " + esc(T("gzm.fWalkTo", { n: q.min, s: q.to }, "{n} min do: {s}")) + fMk(q) + q.mb));
          else if (i > lastRide) out.push(line(C.fmt(prevArr), "🚶", "<b>" + esc(T("gzm.fOnFoot", null, "Pieszo do celu")) + "</b> · " + esc(T("gzm.fWalkTo", { n: q.min, s: q.to }, "{n} min do: {s}")) + fMk(q) + q.mb));
          return;
        }
        if (q.k !== "ride") return;
        var j = i + 1, w = null; if (steps[j] && steps[j].k === "walk" && j < lastRide) { w = steps[j]; j++; }
        var xq = steps[j] && steps[j].k === "xfer" ? steps[j] : null, det = [], warn = false;
        // TODO 138 (30.11, autor): stan na żywo na prawo od „T7 → kierunek” zamiast w „▸ szczegóły” (szczegóły tylko, gdy jest w nich coś więcej)
        var v3t = v3On(), lvTag = "";
        if (v3t) {
          var dl = null;
          if (q.train) { var tlv = v3TrainLive(q.leg); dl = tlv ? (tlv.dep != null ? tlv.dep : tlv.arr) : null; }
          else if (q.live) dl = q.delay || 0;
          lvTag = v3Tag(dl);
        }
        else if (q.live && q.delay) { warn = true; det.push('<span class="ce-tight">+' + q.delay + " min " + esc(T("gzm.ceLive", null, "na żywo")) + "</span>"); }
        else if (q.arrDelay) { warn = true; det.push('<span class="ce-tight">+' + q.arrDelay + " min " + esc(T("gzm.ceLive", null, "na żywo")) + "</span>"); }
        else if (q.live) det.push(esc(T("gzm.ceOnTime", null, "jedzie punktualnie")));
        if (w) det.push("🚶 " + esc(T("xfer.walk", { a: w.from, b: w.to }, "Przejście: {a} → {b}").replace("{a}", w.from).replace("{b}", w.to)) + " · " + w.min + " min" + fMk(w) + (w.mb || "") + (w.pw ? myWalkHtml(w.pw) : ""));
        if (xq && xq.st === "missed") det.unshift('<span style="color:#ff6b6b;font-weight:700">' + esc(T("gzm.ceMiss", { n: -xq.slack }, "brakuje {n} min — możesz nie zdążyć")) + "</span>");
        var p99 = q.train ? fTrainPlat(q.leg, date) : null;
        var stand = function (n) { return n ? T("gzm.stand", { n: n }, "st. {n}").replace("{n}", n) : ""; };
        var after = "";
        if (showStops) { var h = q.trip ? tripHtml(q.trip, date, q.from, q.to, true) : (q.leg && q.leg.orderId ? fTrainStops(q.leg, date) : ""); if (h) after = q.trip ? '<div class="gz-trip" style="margin:2px 0 6px;font-size:14px">' + h + "</div>" : h; }
        var tdir = ""; if (q.train && q.leg) { var tc = fTrainCache[q.leg.scheduleId + "|" + q.leg.orderId + "|" + date], trt = tc && tc.d && Array.isArray(tc.d.route) ? tc.d.route : null; if (trt && trt.length) tdir = trt[trt.length - 1].stationName; }
        out.push(StopsView.legA({ icon: q.icon, label: "<b>" + esc(q.line) + "</b>", dir: q.head || tdir, tag: lvTag,
          dep: { time: C.fmt(q.delay ? q.dep : q.depPlan), plan: C.fmt(q.depPlan), station: q.from, plat: q.train ? (p99 && p99.b) || "" : stand(q.fromSt) },
          arr: { time: C.fmt(q.arrDelay ? q.arr : (q.arrPlan != null ? q.arrPlan : q.arr)), plan: C.fmt(q.arrPlan != null ? q.arrPlan : q.arr), station: q.to, plat: q.train ? (p99 && p99.a) || "" : stand(q.toSt) },
          xfer: xq ? { status: XS[xq.st] || "ok", slack: xq.slack } : null, details: det.join("<br>"), warn: warn, key: "f|" + detKey(x) + "|" + i, after: (q.trip && StopsView.mapLink ? StopsView.mapLink(q.trip, date, q.from) : "") + after }));
        var alt229 = altFrom(x); if (alt229 && q.trip && q.trip === alt229.trip) out.push(altHtml(alt229));
        if (q.train && x.it && x.it.legs && q.leg === x.it.legs[x.it.legs.length - 1]) { var altT = altFromTrain(x); if (altT) out.push(altHtml(altT)); }
        prevArr = q.arr;
      });
      out.push(line(C.fmt(x.final), "🏁", "<b>" + esc(T("gzm.fThere", null, "Na miejscu")) + "</b>" + ((x.why || (x.c && x.c.egr && x.c.egr[0] && x.c.egr[0]._why)) ? ' <span style="color:var(--muted)">· ' + esc(x.why || x.c.egr[0]._why) + "</span>" : "")));
      var nx99 = steps.filter(function (q) { return q.k === "xfer"; }).length;
      var m99 = '<div style="font-size:13.5px;color:var(--muted);margin-top:2px">⏱️ ' + esc(v2Total(x.final - leave)) + " · " + esc(nx99 ? T("gzm.c99X", { n: nx99 }, "przesiadki: {n}").replace("{n}", nx99) : T("gzm.c99Direct", null, "bez przesiadek")) + "</div>";
      return '<div class="c-head" style="display:block">' + fR1(x, steps, leave) + m99 + '</div><div class="f-ja">' + out.join("") + (nx99 && StopsView.xNote ? StopsView.xNote() : "") + "</div>";
    }
    // ===== Logika v3: pieszo, filtry absurdów, pierwszeństwo kolei (TEST — tylko profil autora) =====
    var NODE_M = 300;
    function ptOfStop(i) { return i != null && i >= 0 ? { lat: cState.net.lat[i], lon: cState.net.lon[i] } : null; }
    function ptOfName(nm) {
      var stn = stationByName(nm); if (stn) return { lat: stn.lat, lon: stn.lon };
      var ix = cState.net.byName[nm]; return ix && ix.length ? ptOfStop(ix[0]) : null;
    }
    function endPt(S, side) {
      var pl = side === "s" ? S.fromPlace : S.toPlace, st2 = side === "s" ? S.fromSt : S.toSt, nm = side === "s" ? S.fN : S.tN;
      if (pl) return { lat: pl.lat, lon: pl.lon };
      if (st2) return { lat: st2.lat, lon: st2.lon };
      return nm && nm.length ? ptOfName(nm[0]) : null;
    }
    function dM(a, b) { return a && b ? havM(a.lat, a.lon, b.lat, b.lon) : 1e9; }
    // dojście pieszo start → cel (z czasami na sztywno / zmierzonymi, gdy cel to przystanek przy miejscu)
    function walkGeo(S) {
      var a = endPt(S, "s"), b = endPt(S, "e"); if (!a || !b) return null;
      var d = dM(a, b), w = walkMin(d) + ((S.fromSt || S.toSt) ? 2 : 0);
      var pick = function (pl, names) { var best = null; (pl && pl.stops || []).forEach(function (x) { if ((names || []).indexOf(cState.net.name[x.s]) >= 0 && (best == null || x.walk < best)) best = x.walk; }); return best; };
      var fx = pick(S.fromPlace, S.tN) ; if (fx == null) fx = pick(S.toPlace, S.fN);
      if (fx == null && S.fromPlace && S.toSt && S.fromPlace.walkSt && S.fromPlace.walkSt[S.toSt.id] != null) fx = S.fromPlace.walkSt[S.toSt.id];
      if (fx == null && S.toPlace && S.fromSt && S.toPlace.walkSt && S.toPlace.walkSt[S.fromSt.id] != null) fx = S.toPlace.walkSt[S.fromSt.id];
      return { s: a, e: b, dist: d, walk: fx != null ? fx : w };
    }
    // kolejne punkty trasy (wsiadania i wysiadania) — do filtrów geometrii
    function ridePts(jn, out) { jn.legs.forEach(function (l) { if (l.type === "ride") { out.push(ptOfStop(l.from)); out.push(ptOfStop(l.to)); } }); }
    function routePts(x) {
      var p = [];
      if (x.net) { ridePts(x.net, p); return p; }
      var c = x.c;
      if (c.latest) ridePts(c.latest.jn, p);
      (x.it.legs || []).forEach(function (l) { p.push(ptOfName(l.board.stationName)); p.push(ptOfName(l.alight.stationName)); });
      if (!c.walkE && c.egr && c.egr[0]) ridePts(c.egr[0], p);
      return p;
    }
    // łączne chodzenie w propozycji (do rozstrzygania remisów — np. wysiadka w Bytomiu zamiast Bytomiu Karbie)
    function walkSum(x) {
      var jw = function (jn) { return jn ? jn.legs.reduce(function (a, l) { return a + (l.type === "walk" ? l.min : 0); }, 0) : 0; };
      if (x.net) return jw(x.net);
      var c = x.c || {}, w = (c.walkA ? c.walkA.min : 0) + (c.latest ? jw(c.latest.jn) : 0);
      var e0 = c.egr && c.egr[0]; if (c.walkE) w += c.walkE.min; else if (e0) { w += jw(e0); var p0 = e0.legs[0] && e0.legs[0].type === "walk" ? e0.legs[0].from : (e0.legs.find(function (l) { return l.type === "ride"; }) || {}).from; var pw = (polesOf(x.p.cb.e.st).find(function (q) { return q.s === p0; }) || {}).walk; w += pw || 0; }
      return w;
    }
    function rideCount(x) {
      if (x.net) return x.net.legs.filter(function (l) { return l.type === "ride"; }).length;
      var n = (x.it.legs || []).length, c = x.c;
      if (c.latest) n += c.latest.jn.legs.filter(function (l) { return l.type === "ride"; }).length;
      if (!c.walkE && c.egr && c.egr[0]) n += c.egr[0].legs.filter(function (l) { return l.type === "ride"; }).length;
      return n;
    }
    function absurd(x, g) {
      var p = routePts(x).filter(Boolean); if (!p.length) return false;
      // przejazd przez okolicę celu przed ostatnim odcinkiem (ostatni punkt = wysiadka u celu)
      for (var i = 0; i < p.length - 1; i++) if (dM(p[i], g.e) <= NODE_M) return "dest";
      // powrót w okolicę startu po pierwszym wejściu
      for (var j = 2; j < p.length; j++) if (dM(p[j], g.s) <= NODE_M) return "back";
      // ten sam węzeł dwa razy (nie sąsiednie punkty — przesiadka wysiadka/wsiadanie to jeden węzeł)
      for (var a = 0; a < p.length; a++) for (var b2 = a + 2; b2 < p.length; b2++) if (dM(p[a], p[b2]) <= 150) return "loop";
      var dur = x.final - x.start;
      if (g.walk >= 5 && dur > 2 * g.walk) return "slow";
      if (g.dist >= 800) { var len = dM(g.s, p[0]); for (var k = 1; k < p.length; k++) len += dM(p[k - 1], p[k]); len += dM(p[p.length - 1], g.e); if (len > 2.5 * g.dist) return "detour"; }
      return false;
    }
    root.addEventListener("click", function (ev) {
      if (!ev.target.closest("[data-forcetransit]") || !cState) return;
      cState.forceTransit = true; renderMM();
    });
    function v2WalkCard(g, base) {
      var arr = base + g.walk;
      var sub = esc(T("gzm.v2Sub", { a: C.fmt(base), b: C.fmt(arr), t: v2Total(g.walk) }, "wyjdź {a} · na miejscu {b} · w drodze {t}"));
      return '<div class="card s-ok">' + v2Head("🚶 " + esc(T("gzm.v3Walk", null, "Idź pieszo")), sub, "ok", '<span class="ct">' + C.fmt(arr) + "</span>" + esc(T("gzm.v3WalkChip", { n: g.walk }, "{n} min pieszo"))) +
        '<div class="c-date" style="margin-top:6px">' + esc(T("gzm.v3WalkWhy", { d: kmTxt(g.dist) }, "{d} w linii prostej — pieszo najprościej")) + "</div></div>";
    }
    // TODO 73 (profil autora): położenie z telefonu niedokładne — czasy dojścia z „Mojej lokalizacji” mogą być błędne
    function gpsWarn(S) {
      if (!authorOn()) return "";
      var w = [S.fromPlace, S.toPlace].filter(function (p) { return p && p.key === "gps"; })[0];
      if (!w) return "";
      if (w.nearPlace) return '<div class="gz-sub" style="margin:4px 2px">📍 ' + esc(T("gzm.pGpsNear", { p: PL_TOK[w.nearPlace] }, "Jesteś przy: {p} — dojścia z Twoich zapisanych czasów")) + "</div>";
      if (!(w.acc > 150)) return w.acc != null ? '<div class="gz-sub" style="margin:4px 2px">📍 ' + esc(T("gzm.pGpsAcc", { n: w.acc }, "Lokalizacja z dokładnością ±{n} m")) + "</div>" : "";
      return '<div class="gz-warn" style="margin:4px 2px">⚠️ ' + esc(T("gzm.pGpsBad", { n: w.acc }, "Telefon podał położenie z dokładnością tylko ±{n} m — czasy dojścia pieszo mogą być błędne. Wpisz przystanek albo wybierz 🏠 Dom / 🏢 Pracę.")) + "</div>";
    }
    function renderMM() {
      var res = root.querySelector("#gzCRes"), S = cState, now = nowOn(S.date), base = S.live ? Math.max(S.tmin, now) : S.tmin, out = [], bkOut = [];
      if ((S.fromPlace || S.toPlace) && !S.fromSt && !S.toSt && !S.netFrom) { S.netFrom = S.fN || []; S.netTo = S.tN || []; }
      // jeden formularz: stacja jako punkt z przystankami pod nią (dojście z peronu) — sama komunikacja też od/do stacji
      if (S.uni && !S.netFrom) {
        S.fromNet = S.fromPlace || (S.fromSt ? stationNet(S.net, S.fromSt) : null);
        S.toNet = S.toPlace || (S.toSt ? stationNet(S.net, S.toSt) : null);
        if ((S.fromNet ? S.fromNet.stops.length : (S.fN || []).length) && (S.toNet ? S.toNet.stops.length : (S.tN || []).length)) { S.netFrom = S.fN || []; S.netTo = S.tN || []; }
      }
      // tylko GZM (gdy oba końce to przystanki)
      if (S.netFrom && S.netTo && !S.cross && !S.via) {   // TODO 338: sama komunikacja nie prowadzi przez stację „przez”
        if (S.netRtAt !== rtAt || !S.netRes) {
          S.netRtAt = rtAt;
          var fP = S.fromNet || S.fromPlace, tP = S.toNet || S.toPlace;
          var o = Object.assign(fP ? { fromStops: fP.stops.map(function (x) { return { s: x.s, t: base + x.walk }; }), dep: base } : { from: S.fN, dep: base }, { rt: rt, maxTransfers: 2, count: 5, maxDep: base + 180 });
          if (tP) o.toStops = tP.stops.map(function (x) { return { s: x.s, walk: x.walk }; }); else o.to = S.netTo;
          S.netO = o; S.netTP = tP;   // TODO 229: te same ustawienia dla alternatyw od zagrożonej przesiadki
          if (rel27() && S.by == null) o.withSlower = true;   // TODO 109: także wolniejsze bezpośrednie (z oznaczeniem) — dla wszystkich od 27.11 16:00
          if (S.by != null) delete o.maxDep;
          S.netRes = (S.by != null ? GzmRaptor.searchBy(S.net, o, function (t) { return fP ? { fromStops: fP.stops.map(function (x) { return { s: x.s, t: t + x.walk }; }), dep: t } : { from: S.fN, dep: t }; }, S.by, 0, 60) : GzmRaptor.search(S.net, o));
          S.netFP = fP; S.netRaw = S.netRes.map(function (jn) { return Object.assign({}, jn, { legs: jn.legs.slice() }); });   // TODO 324: kopia sprzed doklejenia dojść z adresu
          S.netRes = S.netRes.map(function (jn) { return withPlaceWalks(jn, fP, tP); });
          if (S.by == null) S.netRes = saferList(S.netRes);   // TODO 229
        }
        S.netRes.concat(walkInstead(S)).forEach(function (jn) { var xo = { net: jn, final: jn.arr, start: jn.leave != null ? jn.leave : jn.dep }; if (jn._why) xo.why = jn._why; out.push(xo); });
      }
      S.parts.forEach(function (p) {
        var aP = polesOf(p.cb.a.st), eP = polesOf(p.cb.e.st), walkA = {};
        aP.forEach(function (x) { walkA[x.s] = x.walk; });
        var bE = bkEnds(S, p);
        // bm: 0 = jak dotąd, 1 = rower na stację, 2 = rower ze stacji, 3 = oba (TODO 158 C)
        var mk1 = function (it, bm) {
          var dep = C.hm(it.departureTime), arr = C.hm(it.arrivalTime);
          if (dep < S.tmin - 60) dep += 1440;
          if (arr < dep % 1440 || it.arrivalNextDay) arr += 1440;
          var key = cKey(p, it), tl = delayOf(S, p, it), tD = tl ? tl.d : 0; arr += tD;
          var ck = key + "|" + rtAt + "|" + base + "|" + tD + "|" + ((S.more && S.more[key]) || 0) + "|" + ((S.more && S.more["a|" + key]) || 0);
          var c0 = S.cache[ck]; if (bm) ck += "|b" + bm;
          var c = S.cache[ck];
          if (!c) {
            c = {};
            var walkFromA = !S.fromSt && !S.fromPlace ? aP.filter(function (x) { return S.fN.indexOf(S.net.name[x.s]) >= 0; }) : [];
            var plWalkA = S.fromPlace && S.fromPlace.walkSt[p.cb.a.st.id];
            if (bm & 1) {
              var bA = bE.a.min + 2; if (base + bA > dep) { S.cache[ck] = { skip: true }; return; }
              c.walkA = { min: bA, bike: bE.a, name: S.fromPlace ? S.fromPlace.label : S.fN[0], leave: dep - bA - C.OK_SLACK };
            } else if (bm && c0 && !c0.skip) { c.walkA = c0.walkA; c.acc = c0.acc; c.latest = c0.latest; if (S.fromSt && dep < base) return; }
            else if (plWalkA != null && plWalkA <= 20) {
              if (base + plWalkA > dep) { S.cache[ck] = { skip: true }; return; }
              c.walkA = { min: plWalkA, name: S.fromPlace.label, leave: dep - plWalkA - C.OK_SLACK };
            } else if (walkFromA.length) {
              var wA = Math.min.apply(null, walkFromA.map(function (x) { return x.walk; }));
              if (base + wA > dep) { S.cache[ck] = { skip: true }; return; }
              c.walkA = { min: wA, name: S.net.name[walkFromA[0].s], leave: dep - wA - C.OK_SLACK };
            } else if (!S.fromSt) {
              if (base > dep) return;
              var nA = 6 + 5 * ((S.more && S.more["a|" + key]) || 0), platW = function (s) { return walkA[s] != null ? walkA[s] : 3; };
              var accO = { dep: base, rt: rt, maxTransfers: 1, count: nA, inTime: function (s, t) { return t + Math.max(platW(s) + C.OK_SLACK, S.minT || 0) <= dep; } };
              // 8.12 (TODO 56, decyzja autora): dojazdy tuż przed odjazdem pociągu, z dojściem przystanek → peron (nie 6 pierwszych od chwili wyjścia)
              var J = (S.cross || S.by != null || lateAccOn()
                ? GzmRaptor.searchBy(S.net, Object.assign(accO, { toStops: aP.map(function (x) { return { s: x.s, walk: x.walk }; }) }), function (t) { return fromOpts(S, t); }, dep, C.OK_SLACK)
                : GzmRaptor.search(S.net, Object.assign(accO, fromOpts(S, base), { toStops: aP.map(function (x) { return x.s; }), maxDep: dep })));
              var accRaw = J.map(rawCopy);   // TODO 324
              J = J.map(function (jn) { return withPlaceWalks(jn, S.fromPlace, null); });
              c.acc = J.map(function (jn) {
                var last = jn.legs[jn.legs.length - 1], stop = last.to, plat = jn.arr + (walkA[stop] != null ? walkA[stop] : 3), sl = dep - plat;
                return { jn: jn, plat: plat, slack: sl, status: sl >= C.OK_SLACK ? "ok" : sl >= 0 ? "tight" : "missed" };
              });
              var okA = c.acc.filter(function (x) { return x.status !== "missed" && (!S.minT || dep - x.jn.arr >= S.minT); });
              if (!okA.length) { S.cache[ck] = { skip: true }; return; }
              var safe = okA.filter(function (x) { return x.status === "ok"; });
              c.latest = (safe.length ? safe : okA)[(safe.length ? safe : okA).length - 1];
              var accStart = {}, fo = fromOpts(S, base);
              if (fo.fromStops) fo.fromStops.forEach(function (x) { accStart[x.s] = x.t; }); else (fo.from || []).forEach(function (nm) { (S.net.byName[nm] || []).forEach(function (s) { accStart[s] = base; }); });
              var accDest = {}; aP.forEach(function (x) { accDest[x.s] = x.walk; });
              c.accW = { raw: accRaw, base: c.acc, startAt: accStart, dep: base, dest: accDest };
            } else if (dep < base) return;
            var walkToE = !S.toSt && !S.toPlace ? eP.filter(function (x) { return S.tN.indexOf(S.net.name[x.s]) >= 0; }) : [];
            var plWalkE = S.toPlace && S.toPlace.walkSt[p.cb.e.st.id];
            if (bm & 2) c.walkE = { min: bE.e.min + 2, bike: bE.e, name: S.toPlace ? S.toPlace.label : S.tN[0] };
            else if (bm && c0 && !c0.skip) { c.walkE = c0.walkE; c.egr = c0.egr; }
            else if (plWalkE != null && plWalkE <= 20) c.walkE = { min: plWalkE, name: S.toPlace.label };
            else if (walkToE.length) c.walkE = { min: Math.min.apply(null, walkToE.map(function (x) { return x.walk; })), name: S.net.name[walkToE[0].s] };
            else if (!S.toSt) {
              var eo = { fromStops: eP.map(function (x) { return { s: x.s, t: arr + Math.max(x.walk, S.minT || 0) }; }), rt: rt, maxTransfers: 1, count: 5 + 5 * ((S.more && S.more[key]) || 0) };
              if (S.toPlace) eo.toStops = S.toPlace.stops.map(function (x) { return { s: x.s, walk: x.walk }; }); else eo.to = S.tN;
              c.eo = eo;
              var egrRaw = GzmRaptor.search(S.net, eo);
              c.egr = egrRaw.map(rawCopy).map(function (jn) { return withPlaceWalks(jn, null, S.toPlace); }).sort(function (a, b) { return a.arr - b.arr; });
              if (!c.egr.length) { S.cache[ck] = { skip: true }; return; }
              var egrStart = {}; eo.fromStops.forEach(function (x) { egrStart[x.s] = x.t; });
              var egrDest = {}; if (eo.toStops) eo.toStops.forEach(function (x) { egrDest[x.s] = x.walk || 0; }); else (eo.to || []).forEach(function (nm) { (S.net.byName[nm] || []).forEach(function (s) { egrDest[s] = 0; }); });
              c.egrW = { raw: egrRaw, base: c.egr, startAt: egrStart, dest: egrDest, poles: eP };   // TODO 324
              c.egr = saferEgr(c.egr, eP, arr);   // TODO 229 (A): wyniki z pociągiem — pewniejsza przesiadka pociąg → autobus/tramwaj
            }
            S.cache[ck] = c;
          }
          if (c.skip) return;
          var wv = (S.roadV || 0) + 1; if (c.walkV !== wv) { c.walkV = wv; walkAcc(S, c, dep); walkEgr(S, c, arr); }   // TODO 324
          var final = c.walkE ? arr + c.walkE.min : c.egr ? c.egr[0].arr : arr;   // 16.12: godzina tej podróży, którą pokazuje karta (od saferEgr pierwsza bywa późniejsza, ale pewniejsza)
          (bm ? bkOut : out).push({ mm: true, bk: bm, why: (c.latest && c.latest.jn.walkInstead) || (!c.walkE && c.egr && c.egr[0] && c.egr[0].walkInstead) ? walkWhy() : undefined, p: p, it: it, dep: dep, arr: arr, tDelay: tD, c: c, final: final, start: c.walkA ? c.walkA.leave : c.latest ? (c.latest.jn.leave != null ? c.latest.jn.leave : c.latest.jn.dep) : dep });
        };
        (S.by != null ? p.its.slice(-10) : p.its.slice(0, 5)).forEach(function (it) { mk1(it, 0); if (bE.a) mk1(it, 1); if (bE.e) mk1(it, 2); if (bE.a && bE.e) mk1(it, 3); });
      });
      if (S.by != null) { var onT = function (x) { return x.final <= S.by; }; out = out.filter(onT); bkOut = bkOut.filter(onT); }
      // TODO 339: „tylko bezpośrednie” = jeden przejazd; najkrótsza przesiadka także w wariantach z pójściem pieszo
      if (S.direct || S.minT) {
        var fits = function (x) { return (!S.direct || rideCount(x) <= 1) && (!S.minT || !x.net || GzmRaptor.minOk(x.net.legs, S.minT)); };
        out = out.filter(fits); bkOut = bkOut.filter(fits);
      }
      out.sort(function (a, b) { return fK(a) - fK(b) || b.start - a.start; });
      var allReg = out.slice(), seen = new Set();
      // Ten sam pociąg (te same numery, ten sam przyjazd) z kilku stacji startowych — zostaje tylko
      // wsiadanie najpóźniej (lista posortowana: przy równym przyjeździe najpóźniejsze wyjście pierwsze).
      // Inaczej np. z Tarnowskich Gór proponowało autobus WSTECZ na Stroszek do pociągu, który i tak jedzie przez TG.
      function trainKey(x) { return "t|" + (x.it.legs || []).map(function (l) { return (l.train && l.train.number) || "?"; }).join(">") + "|" + x.it.arrivalTime + "|" + x.p.cb.e.st.id; }
      var trAlts = {};   // TODO 68: inne dojazdy na ten sam pociąg (inna stacja wsiadania) — pokazujemy jako „albo”
      out = out.filter(function (x) {
        var k = x.net ? "n|" + x.net.legs.map(function (l) { return l.trip || l.min; }).join(">") : cKey(x.p, x.it), k2 = x.net ? null : trainKey(x);
        if (k2 && seen.has(k2) && !seen.has(k)) (trAlts[k2] = trAlts[k2] || []).push(x);
        if (seen.has(k) || (k2 && seen.has(k2))) return false; seen.add(k); if (k2) seen.add(k2); return true;
      });
      // Bez wariantów gorszych pod każdym względem: inny wyrusza nie wcześniej, a dowozi wcześniej
      // (np. tym samym pociągiem dalej przez cel i autobusem z powrotem — wraca się na trasie).
      var geo = walkGeo(S), walkTop = "";
      if (geo) {
        if (!S.forceTransit) out = out.filter(function (x) { return !absurd(x, geo); });
        // dominacja: lepszy = wyrusza nie wcześniej, dociera nie później, nie więcej przesiadek; pociąg chroniony tolerancją
        var tolOf = function (y) { return Math.max(10, Math.round(0.15 * (y.final - y.start))); };
        out = out.filter(function (x) {
          if (x.net && x.net.slower) return true;   // TODO 109: celowo pokazywany wolniejszy kurs
          return !out.some(function (y) {
            if (y === x || y.start < x.start || y.final > x.final || rideCount(y) > rideCount(x)) return false;
            if (!(y.final < x.final || y.start > x.start || rideCount(y) < rideCount(x))) return false;
            if (x.mm && !y.mm && x.final <= y.final + tolOf(y)) return false;
            return true;
          });
        });
        // pierwszeństwo kolei: pociąg na górze, gdy najwyżej ~10 min / 15% później niż najlepsza trasa bez pociągu
        var rails = out.filter(function (x) { return x.mm; }).sort(function (a, b) { return fK(a) - fK(b); });
        var buses = out.filter(function (x) { return x.net; }).sort(function (a, b) { return fK(a) - fK(b); });
        var bR = rails[0], bB = buses[0], railFirst = bR && (!bB || bR.final <= bB.final + tolOf(bB));
        out = (railFirst ? rails.concat(buses) : buses.concat(rails));
        // dociera dużo później niż najlepsza (ponad 30 min albo ponad połowę czasu podróży) — nie pokazujemy
        var bestF = Math.min.apply(null, out.map(function (x) { return x.final; }).concat([Infinity]));
        if (S.by != null) out.sort(function (a, b) { return b.start - a.start; });   // „Przyjazd do”: 6 najpóźniejszych
        else if (bestF < Infinity) out = out.filter(function (x) { return x.final - bestF <= Math.max(30, 0.5 * (bestF - base)); });
        var slowX = out.filter(function (x) { return x.net && x.net.slower; });
        out = out.filter(function (x) { return !(x.net && x.net.slower); }).slice(0, 6).concat(slowX.slice(0, 3));
        // 🚶 najmniej chodzenia (tylko gdy celem jest adres / moje miejsce)
        if (!S.cross && S.by == null && S.toPlace && S.toPlace.stops && S.toPlace.stops.length && out.length) {
          // łączne chodzenie w trasie (wszystkie odcinki pieszo)
          var jWalk = function (jn) { return jn.legs.reduce(function (a, l) { return a + (l.type === "walk" ? l.min : 0); }, 0); };
          var totalWalk = function (x) {
            if (x.net) return jWalk(x.net);
            var c = x.c || {}, w = (c.walkA ? c.walkA.min : 0) + (c.latest ? jWalk(c.latest.jn) : 0);
            if (c.walkE) w += c.walkE.min; else if (c.egr && c.egr[0]) w += jWalk(c.egr[0]);
            return w;
          };
          var minW = Math.min.apply(null, S.toPlace.stops.map(function (x) { return x.walk; }));
          var bestX = out.slice().sort(function (a, b) { return fK(a) - fK(b); })[0], shownW = totalWalk(bestX);
          if (minW + 3 < shownW) {
            if (S.lessAt !== rtAt + "|" + base) {
              S.lessAt = rtAt + "|" + base; S.lessRes = null;
              // wszystkie stanowiska przystanków najbliżej celu (bez chodzenia między stanowiskami)
              var nearNames = {}; S.toPlace.stops.forEach(function (x) { if (x.walk <= minW + 1) nearNames[S.net.name[x.s]] = 1; });
              var nearest = S.toPlace.stops.filter(function (x) { return nearNames[S.net.name[x.s]]; });
              var fP2 = S.fromNet || S.fromPlace;
              var o2 = Object.assign(fP2 ? { fromStops: fP2.stops.map(function (x) { return { s: x.s, t: base + x.walk }; }), dep: base } : { from: S.fN, dep: base }, { rt: rt, maxTransfers: 2, count: 6, maxDep: base + 180 });
              o2.toStops = nearest.map(function (x) { return { s: x.s, walk: x.walk }; });
              // najmniej chodzenia łącznie; przy remisie — wcześniej na miejscu
              var lr = GzmRaptor.search(S.net, o2).map(function (jn) { return withPlaceWalks(jn, fP2, S.toPlace); }).sort(function (a, b) { return jWalk(a) - jWalk(b) || a.arr - b.arr; })[0];
              S.lessRes = lr || null;
            }
            var lj = S.lessRes, bestNow = Math.min.apply(null, out.map(function (x) { return x.final; }));
            if (lj && jWalk(lj) + 3 <= shownW && lj.arr <= bestNow + 15 && !out.some(function (x) { return x.net && jKey(x.net) === jKey(lj); })) {
              var lx = { net: lj, final: lj.arr, start: lj.leave != null ? lj.leave : lj.dep };
              var lwm = jWalk(lj);
              lx.why = T("gzm.v3LessWalk", { n: lwm, d: lj.arr - bestNow }, "🚶 Najmniej chodzenia: łącznie {n} min pieszo (na miejscu {d} min później)");
              out.splice(1, 0, lx); out = out.slice(0, 6);
            }
          }
        }
        // TODO 97 (25.11): „Albo” tylko z realną korzyścią. Reguła ogólna — bez nazw linii i miast, działa na każdej sieci:
        // to ten sam pociąg (trainKey), więc późniejsze wsiadanie = stacja dalej na jego trasie. Takiego wariantu nie pokazujemy,
        // jeśli trzeba wyjść tak samo albo wcześniej (np. Tarnowskie Góry → „wsiądź w Bytomiu Stroszku” do tego samego S8).
        var aWalk = function (z) { var c = z.c || {}, w = c.walkA ? c.walkA.min : 0; if (c.latest) w += c.latest.jn.legs.reduce(function (t, l) { return t + (l.type === "walk" ? l.min : 0); }, 0); return w; };
        var aSlack = function (z) { var c = z.c || {}; return c.latest && c.latest.slack != null ? c.latest.slack : 99; };
        var aBoard = function (z) { var l = z.it && z.it.legs && z.it.legs[0]; return l ? C.hm(l.board.time) : null; };
        out.forEach(function (x) {
          if (!x.mm) return; var al = (trAlts[trainKey(x)] || []).filter(function (y) {
            if (y.p.cb.a.st.id === x.p.cb.a.st.id || y.final > x.final + 2 || absurd(y, geo)) return false;
            var by = aBoard(y), bx = aBoard(x), further = by != null && bx != null && by > bx;
            if (further && y.start <= x.start) return false;                       // goni ten sam pociąg dalej na trasie — bez sensu
            var later = y.start > x.start;                                         // można wyjść później
            var lessWalk = aWalk(y) + 5 <= aWalk(x) && y.start >= x.start - 5;     // wyraźnie mniej chodzenia
            var safer = aSlack(x) < 3 && aSlack(y) >= aSlack(x) + 3 && y.start >= x.start - 10;   // pewniejsza przesiadka zamiast „na styk”
            return later || lessWalk || safer;
          }).sort(function (p, q) { return q.start - p.start; });
          x.alt = al[0] || null;
        });
        if (S.by != null) {
          // TODO 323: przy „Przyjazd do” wcześniejszy przyjazd to nie „szybciej” — etykietę dostaje tylko naprawdę najkrótsza podróż
          var durOf = function (z) { return z.final - z.start; };
          if (bR && bB && out.indexOf(bR) >= 0) {
            var minDur = Math.min.apply(null, out.map(durOf)), fastR = out.filter(function (z) { return z.mm && durOf(z) === minDur; })[0];
            if (fastR) fastR.why = T("gzm.v3WhyRailBest", null, "Pociągiem — najszybciej");
          }
        } else if (bR && bB) {
          var diff = bR.final - bB.final;
          if (railFirst) bR.why = diff > 0 ? T("gzm.v3WhyRailTol", { n: diff }, "Pociągiem — {n} min później niż samą komunikacją, ale koleją") : T("gzm.v3WhyRailBest", null, "Pociągiem — najszybciej");
          else bB.why = T("gzm.v3WhyBus", { n: diff }, "Autobusem/tramwajem — o {n} min szybciej niż pociągiem");
        }
        // wariant pieszy: blisko (ten sam węzeł), do 25 min albo szybciej niż komunikacja
        var bestFinal = out.length ? Math.min.apply(null, out.map(function (x) { return x.final; })) : Infinity;
        var firstStart = out.length ? Math.min.apply(null, out.map(function (x) { return x.start; })) : Infinity;
        // TEST (autor; wszyscy od 3.11 14:30): marsz najwyżej 60 min — bez tego brak wyników (bestFinal = ∞) dawał „Idź pieszo” 4 h
        var walkCap = true;   // dla wszystkich od v5.56
        if (S.by != null) { if (geo.dist <= NODE_M || geo.walk <= 25) walkTop = v2WalkCard(geo, S.by - geo.walk); }
        else if ((geo.dist <= NODE_M || geo.walk <= 25 || base + geo.walk <= bestFinal || firstStart > base + 60) && (!walkCap || geo.dist <= NODE_M || geo.walk <= 60)) {
          walkTop = v2WalkCard(geo, base);
          if (!S.forceTransit) walkTop += '<div style="margin:0 2px 10px"><button type="button" class="gz-btn sec" data-forcetransit="1">🚌 Szukaj mimo to komunikacją</button></div>';
          // noc / długa przerwa: najbliższe połączenie dopiero za ponad godzinę
          if (firstStart > base + 60 && firstStart < Infinity) walkTop += '<div class="gz-sub" style="margin:4px 2px 10px">' + esc(T("gzm.v3FirstLater", { t: C.fmt(firstStart) }, "Najbliższe połączenie komunikacją: wyjście dopiero o {t} (poniżej).")) + "</div>";
        }
        if (geo.dist <= NODE_M && !S.forceTransit) out = [];
      } else out = out.filter(function (x) { return !out.some(function (y) { return y !== x && y.start >= x.start && y.final < x.final; }); }).slice(S.by != null ? -6 : 0).slice(0, 6);
      if (bkOut.length && !(geo && geo.dist <= NODE_M)) out = out.concat(bkPick(bkOut, allReg, now, function (b) { return !!(geo && absurd(b, geo)); }));
      if (!out.length && walkTop) {
        res.innerHTML = walkTop + (geo && geo.dist > NODE_M ? '<div class="gz-sub" style="margin:6px 2px">' + esc(T("gzm.v3NoTransit", null, "Komunikacją nie będzie szybciej albo brak połączeń w najbliższych godzinach — zmień godzinę, żeby zobaczyć późniejsze kursy.")) + "</div>" : "");
        cState.shown = []; return;
      }
      // TODO 193 (11.12): „Przyjazd najpóźniej o” godzinie, która już minęła — mówimy wprost i dajemy dwa wyjścia
      var byPast = S.by != null && S.date === warsawNow().date && S.by <= warsawNow().min;
      if (!out.length && byPast) { res.innerHTML = '<div class="gz-empty">' + esc("⏰ Godzina przyjazdu " + C.fmt(S.by) + " już minęła — dziś nic już tam nie dojedzie na czas.") +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:10px"><button type="button" class="gz-btn" data-bynow="1">🚀 Najbliższy możliwy przyjazd</button><button type="button" class="gz-btn sec" data-bytom="1">📅 Jutro, przyjazd do ' + C.fmt(S.by) + "</button></div></div>"; return; }
      if (!out.length) { res.innerHTML = '<div class="gz-empty">' + esc(S.by != null && Date.now() - plFailAt >= 60000 ? T("gzm.byNone", { t: C.fmt(S.by) }, "Nie znalazłem podróży, która dowiezie Cię najpóźniej o {t}.") : noTripTxt()) + "</div>" + noResModes(); return; }
      // TODO 76 (lista, profil autora): kolejność jak w oficjalnych wyszukiwarkach — wg godziny wyjścia, przy remisie wcześniej na miejscu
      out.sort(function (a, b) { return a.start - b.start || fK(a) - fK(b) || walkSum(a) - walkSum(b); });
      if (S.by != null) out.reverse();   // „Przyjazd do”: najpóźniejsze wyjście na górze
      var guardOk = !!(window.GuardStore && window.GuardCore && GuardStore.enabled && GuardStore.enabled());
      cState.shown = out;   // TODO 136: przed rysowaniem — karty widzą sąsiadów („➡️ Zamiast”)
      var goneH = v3On() && S.date === warsawNow().date ? v3Gone(S, out, now).map(function (x) {
        // TODO 287 (18.12, notatka 1na5ed): wyszarzone (odjechane) połączenie też się rozwija — bez „Pilnuj / Zapisz”
        try { var gk = detKey(x); if (detOpen[gk]) return '<div class="v2c-open" data-detk="' + esc(gk) + '"><button type="button" class="v2c-hide" data-det="' + esc(gk) + '">▴ ' + esc(T("gzm.v2cHide", null, "zwiń do listy")) + "</button>" + (x.net ? v2NetCard(x.net, null, x) : v2TrainCard(x, null, S)) + "</div>"; } catch (e) {}
        try { return v3Card(x, S, detKey(x), true); } catch (e) { return ""; } }).join("") : "";
      setResults(res, memNote() + gpsWarn(S) + aliasNote(S) + walkTop + (!gzm ? "" : bkWhole(S, geo, base, out)) + goneH + (S.date !== warsawNow().date ? '<div class="gz-live off" style="margin:4px 2px">📅 ' + esc(T("gzm.uSched", { d: S.date }, "{d} — godziny wg rozkładu")) + "</div>" : '<div class="gz-live ' + (rtOk ? "on" : "off nl312") + '" style="margin:4px 2px">' + (rtOk ? "● " + esc(T("gzm.liveOn", null, "na żywo")) : "○ " + esc(T("gzm.liveOff", null, "dane na żywo niedostępne — pokazuję rozkład, opóźnienia nieznane"))) + "</div>") +
        out.map(function (x, i) {
          v2Cur[i] = x;
          // TODO 76 (profil autora): lista jak w oficjalnych wyszukiwarkach — 3 linijki, szczegóły po stuknięciu
          { var dk = detKey(x); if (!detOpen[dk]) return cancelWrap(x, v3On() ? v3Card(x, S, dk) : ceOn() ? ceCompact(x, S, dk) : v2Compact(x, S, dk)); }
          v2FootIdx = i;
          var full = x.net ? v2NetCard(x.net, guardOk ? i : null, x) : v2TrainCard(x, guardOk ? i : null, S);
          v2FootIdx = null;
          return cancelWrap(x, '<div class="v2c-open" data-detk="' + esc(detKey(x)) + '"><button type="button" class="v2c-hide" data-det="' + esc(detKey(x)) + '">▴ ' + esc(T("gzm.v2cHide", null, "zwiń do listy")) + "</button>" + full + "</div>");
        }).join("") +
        ('<div style="display:flex;gap:8px;justify-content:space-between;margin:10px 2px">' +
          '<button type="button" class="btn-sm secondary" data-shift="' + (S.by != null ? Math.min.apply(null, out.map(function (x) { return x.final; })) - 1 : base - 60) + '">⏮ ' + esc(T("gzm.v3Earlier", null, "Wcześniejsze")) + "</button>" +
          '<button type="button" class="btn-sm secondary" data-shift="' + (S.by != null ? S.by + 60 : Math.max.apply(null, out.map(function (x) { return x.start; })) + 1) + '">' + esc(T("gzm.v3Later", null, "Późniejsze połączenia")) + " ⏭</button></div>") +
        '<div class="gz-sub" style="margin:6px 2px">' + esc(T("gzm.mmNote", null, "Jedno wyszukiwanie: dojazd i dalsza podróż w całej sieci GZM (do 1 przesiadki), pociągi z planera PLK.")) + "</div>");
      cState.shown = out;
    }
    // 25.12: lista odświeża się co 5 s — przepisujemy ją tylko, gdy coś się zmieniło (inaczej ekran wyników mrugał)
    function setResults(res, html) {
      if (res.__html === html && res.firstChild && res.firstChild === res.__first) return;
      res.innerHTML = html; res.__html = html; res.__first = res.firstChild;
    }
    function searchCOld() {
      var res = root.querySelector("#gzCRes"), fromTxt = root.querySelector("#gzCFrom").value.trim(), toTxt = root.querySelector("#gzCTo").value.trim();
      var tmin = C.hm(root.querySelector("#gzCTime").value) || Math.floor(warsawNow().min);
      st.cFrom = fromTxt; st.cTo = toTxt; save(LS, st);
      if (!fromTxt || !toTxt) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNeed", null, "Wpisz skąd i dokąd.")) + "</div>"; return; }
      res.innerHTML = '<div class="gz-empty">' + esc(T("gzm.cSearching", null, "Układam podróż: dojazd, pociąg, dojazd do celu…")) + "</div>";
      var date = warsawNow().date;
      Promise.all([getFeeders(), getEgress(), getRt()]).then(function (r) {
        var fz = r[0], ez = r[1];
        // Skąd: stacja (dokładna nazwa) albo przystanek GZM
        var fromSt = stationByName(fromTxt), fromNames = fromSt ? null : stopNames(fz, fromTxt);
        var toSt = stationByName(toTxt), toNames = toSt ? null : stopNames(ez, toTxt);
        var netNeeded = !fromSt && !toSt;
        if (netNeeded && (!fromNames.length || !toNames.length)) {
          // przystanek spoza zasięgu stacji — szukamy tylko w całej sieci GZM
          return getNet(date).then(function (net) {
            var fN = netNames(net, fromTxt), tN = netNames(net, toTxt);
            if (!fN.length || !tN.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNoTo", { d: !fN.length ? fromTxt : toTxt }, "Nie znam przystanku „{d}”.")) + "</div>"; return; }
            cState = { hubs: [], parts: [], fromNames: fN, toNames: tN, fromSt: null, toSt: null, tmin: tmin, date: date, more: {}, tDelay: {}, live: tmin >= Math.floor(warsawNow().min) - 5, net: net, netFrom: fN, netTo: tN };
            renderC();
          });
        }
        if (!fromSt && !fromNames.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.bNoFrom", { d: fromTxt }, "Nie znam przystanku „{d}” albo z niego nic nie dojeżdża pod stację kolejową.")) + "</div>"; return; }
        if (!toSt && !toNames.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNoTo", { d: toTxt }, "Nie znam przystanku „{d}” albo spod żadnej stacji nic do niego nie dojeżdża.")) + "</div>"; return; }
        if (!fromSt && !toSt && fromNames.some(function (x) { return toNames.indexOf(x) >= 0; })) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cSame", null, "Start i cel to ten sam przystanek.")) + "</div>"; return; }
        // stacje dostępu i wyjścia: najwyżej 2 + 2, kombinacji najwyżej 3 (= najwyżej 3 zapytania do PLK)
        var acc = fromSt ? [{ st: fromSt, ride: 0 }] : topStations(fz, fromNames, 2);
        var egr = toSt ? [{ st: toSt, ride: 0 }] : topStations(ez, toNames, 2);
        // cel przy samej stacji (jej własny przystanek) → wystarczy dojść pieszo
        if (!toSt) (index.stations || []).forEach(function (x) {
          var own = (x.s || []).filter(function (p) { return toNames.indexOf(p[1]) >= 0; });
          if (own.length && !egr.some(function (e) { return e.st.id === x.id; })) egr.unshift({ st: x, ride: 0, walkOnly: Math.min.apply(null, own.map(function (p) { return p[3]; })), walkName: own[0][1] });
          else if (own.length) egr.forEach(function (e) { if (e.st.id === x.id) { e.ride = 0; e.walkOnly = Math.min.apply(null, own.map(function (p) { return p[3]; })); e.walkName = own[0][1]; } });
        });
        egr.sort(function (a, b) { return a.ride - b.ride; }); egr = egr.slice(0, 2);
        var combos = [];
        acc.forEach(function (a) { egr.forEach(function (e) { if (a.st.id !== e.st.id) combos.push({ a: a, e: e, cost: a.ride + e.ride }); }); });
        combos.sort(function (x, y) { return x.cost - y.cost; }); combos = combos.slice(0, 3);
        var hubs = (!fromSt && !toSt) ? topStations(fz, fromNames, 6).filter(function (a) { return topStations(ez, toNames, 6).some(function (e) { return e.st.id === a.st.id; }); }).slice(0, 2) : [];
        if (!combos.length && !hubs.length) { res.innerHTML = '<div class="gz-warn">' + esc(T("gzm.cNoCombo", null, "Nie znalazłem stacji kolejowych, przez które da się to połączyć.")) + "</div>"; return; }
        var hubP = Promise.all(hubs.map(function (h) {
          return Promise.all([getArr(h.st.id), getDep(h.st.id)]).then(function (fl) { return { st: h.st, arrFile: fl[0], depFile: fl[1] }; }).catch(function () { return null; });
        }));
        return Promise.all(combos.map(function (cb) {
          var accP = fromSt ? Promise.resolve(null) : getArr(cb.a.st.id);
          var egrP = (toSt || cb.e.walkOnly != null) ? Promise.resolve(null) : getDep(cb.e.st.id);
          return Promise.all([accP, egrP]).then(function (files) {
            var rides = files[0] ? C.ridesToStation({ arrFile: files[0], origin: fromNames, date: date, fromMin: tmin, maxMin: 120, rt: rt }) : null;
            if (files[0] && !rides.length) return null;
            var q = new URLSearchParams({ from: cb.a.st.n, to: cb.e.st.n, date: date, time: C.fmt(rides ? rides[0].platform : tmin), transferMinutes: "3" });
            return plannerFetch(q).then(function (pl) {
              return { cb: cb, accFile: files[0], egrFile: files[1], its: (pl && pl.itineraries) || [], query: pl && pl.query };
            });
          }).catch(function () { return null; });
        })).then(function (parts) { return Promise.all([hubP, netNeeded ? getNet(date).catch(function () { return null; }) : null]).then(function (r2) { return [parts, r2[0].filter(Boolean), r2[1]]; }); }).then(function (both) {
          var parts = both[0];
          cState = { netFrom: netNeeded ? fromNames : null, netTo: netNeeded ? toNames : null, hubs: both[1], parts: parts.filter(Boolean), fromNames: fromNames, toNames: toNames, fromSt: fromSt, toSt: toSt, tmin: tmin, date: date, more: {}, tDelay: {}, live: tmin >= Math.floor(warsawNow().min) - 5 };
          if (both[2]) cState.net = both[2];
          renderC(); trainLiveC();
        });
      }).catch(function () { res.innerHTML = '<div class="gz-warn">' + esc(noDataTxt()) + "</div>"; });
    }
    function rideHtml(r, cls) {
      var inMin = Math.round(r.dep - nowOn(cState.date));
      var tTxt = (r.live && r.delay) ? '<span class="plan-strike">' + C.fmt(r.depPlan) + "</span> " + C.fmt(r.dep) : C.fmt(r.dep);
      var stTxt = r.status === "ok" ? "🟢 " + T("gzm.st.ok", null, "zdążysz") : r.status === "tight" ? "🟡 " + T("gzm.st.tight", null, "na styk") : "🔴 " + T("gzm.cTooLate", null, "za późno na ten pociąg");
      var liveTxt = r.live ? (r.delay ? (r.delay > 0 ? "+" : "") + r.delay + " min, " + (isFc(rt && rt.trips && rt.trips[r.trip]) ? T("gzm.fcPrev", null, "prognoza — pojazd kończy poprzedni kurs") : T("gzm.live", null, "na żywo")) : T("gzm.onTimeLive", null, "punktualnie, na żywo")) : T("gzm.sched", null, "wg rozkładu");
      return '<div class="gz-dep ' + (r.status || "missed") + (cls || "") + '">' +
        '<div class="gz-line ' + r.type + '">' + esc(r.line) + "<small>" + TYPE_ICON[r.type] + "</small></div>" +
        '<div class="gz-main"><div class="gz-dir">' + esc(r.from) + " → " + esc(r.stop.n) + "</div>" +
        '<div class="gz-stop">' + C.fmt(r.arrStop) + " · 🚶 " + r.walk + " min · " + esc(liveTxt) + "</div>" +
        (r.slack != null ? '<div class="gz-stop" style="color:#fff">🚉 ' + esc(T("gzm.cOnPlatform", { t: C.fmt(r.platform), n: r.slack }, "na peronie {t} · zapas {n} min")) + "</div>" : "") + "</div>" +
        '<div class="gz-right"><div class="gz-t">' + tTxt + '</div><div class="gz-in">' + (inMin > 180 || inMin < -1 ? "" : inMin <= 0 ? esc(T("gzm.now", null, "teraz")) : esc(T("gzm.inMin", { n: inMin }, "za {n} min"))) + '</div><div class="gz-in gz-st-' + (r.status || "missed") + '">' + esc(stTxt) + "</div></div></div>";
    }
    function netCard(jn, gi, x) {
      var gBtns = gi == null ? "" : '<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="gz-btn sec" data-guard="' + gi + '">🛡️ ' + esc(T("gzm.cGuardAll", null, "Pilnuj całej podróży")) + "</button>" +
        (x ? remBtnHtml(x, gi) : "") + "</div>";
      if (tripExpandOn()) {
        var f0 = jn.legs.find(function (l) { return l.type === "ride"; }), k = jKey(jn), lv = jn.leave != null ? jn.leave : jn.legs[0].type === "walk" ? f0.dep - jn.legs[0].min : jn.dep;
        return '<div class="gz-dep ok" data-tripx="' + esc(k) + '" style="grid-template-columns:minmax(0,1fr) auto">' +
          '<div class="gz-main"><div class="gz-dir" style="white-space:normal">' + esc(T("gzm.cLeave", { t: C.fmt(lv), s: jn.legs[0].fromName }, "wyjdź: {t} z {s}")) + "</div>" +
          '<div class="gz-sub" style="margin:0 0 5px">' + esc(jn.transfers ? T("gzm.nTitle", { n: jn.transfers }, "komunikacja GZM · przesiadki: {n}") : T("gzm.nDirect", null, "komunikacja GZM · bez przesiadek")) + "</div>" +
          legsHtml(jn) + '<div class="gz-tap">' + esc(tripOpen[k] ? T("gzm.tHide", null, "▲ zwiń trasę") : T("gzm.tShow", null, "▼ trasa kursu i gdzie jest teraz")) + "</div>" + gBtns + "</div>" +
          '<div class="gz-right"><div class="gz-t">' + C.fmt(jn.arr) + '</div><div class="gz-in">' + esc(T("gzm.bArrive", null, "na miejscu")) + "</div>" + totalHtml(jn.arr - lv) + "</div></div>" +
          (tripOpen[k] ? tripsOfJourney(jn) : "");
      }
      var steps = jn.legs.map(function (l) {
        if (l.type === "walk") return "🚶 " + esc(T("gzm.cWalk", { n: l.min, s: l.toName }, "{n} min pieszo do: {s}"));
        return TYPE_ICON[l.kind] + " <b>" + esc(l.line) + "</b> → " + esc(l.head) + "<br>" + (l.live && l.delay ? '<span class="plan-strike">' + C.fmt(l.depPlan) + "</span> " : "") + C.fmt(l.dep) + " " + esc(l.fromName) + " → " + esc(l.toName) + " <b>" + C.fmt(l.arr) + "</b>" + (l.live ? (l.delay ? " (+" + l.delay + " min)" : " · " + esc(T("gzm.live", null, "na żywo"))) : "");
      });
      var first = jn.legs.find(function (l) { return l.type === "ride"; });
      return '<div class="gz-dep ok" style="grid-template-columns:minmax(0,1fr) auto">' +
        '<div class="gz-main"><div class="gz-dir" style="white-space:normal">🚌 ' + esc(jn.transfers ? T("gzm.nTitle", { n: jn.transfers }, "komunikacja GZM · przesiadki: {n}") : T("gzm.nDirect", null, "komunikacja GZM · bez przesiadek")) + "</div>" +
        '<div class="gz-dir" style="white-space:normal;font-size:13px">⏰ ' + esc(T("gzm.cLeave", { t: C.fmt(jn.leave != null ? jn.leave : jn.legs[0].type === "walk" ? first.dep - jn.legs[0].min : jn.dep), s: jn.legs[0].fromName }, "wyjdź: {t} z {s}")) + "</div>" +
        steps.map(function (h) { return '<div class="gz-stop" style="white-space:normal;margin-top:4px">' + h + "</div>"; }).join("") + "</div>" +
        '<div class="gz-right"><div class="gz-t">' + C.fmt(jn.arr) + '</div><div class="gz-in">' + esc(T("gzm.bArrive", null, "na miejscu")) + "</div>" + totalHtml(jn.arr - (jn.leave != null ? jn.leave : jn.legs[0].type === "walk" ? first.dep - jn.legs[0].min : jn.dep)) + "</div></div>";
    }
    // ⏱ łączny czas podróży (od wyjścia do celu, z dojściami)
    function totalHtml(min) {
      if (!(min > 0)) return "";
      var h = Math.floor(min / 60), m = min % 60;
      return '<div class="gz-total">⏱ ' + esc(T("gzm.total", { t: (h ? h + " h " : "") + m + " min" }, "w drodze {t}")) + "</div>";
    }
    function hubCard(x) {
      var o = x.o, a = o.a, b = o.b;
      var rideA = TYPE_ICON[a.type] + " <b>" + esc(a.line) + "</b> " + C.fmt(a.dep) + " " + esc(a.from) + " → " + esc(a.stopA.n) + " " + C.fmt(a.ta) + (a.live && a.delay ? " (+" + a.delay + " min)" : "");
      var steps = [rideA];
      if (o.same) steps.push("↪ " + esc(T("gzm.hSame", null, "ten sam kurs jedzie dalej — bez przesiadki")));
      else steps.push("🚶 " + esc(T("gzm.hChange", { n: o.transfer, w: o.wait, s: b.d.stop.n }, "przesiadka: {n} min do {s}, czekasz {w} min")));
      steps.push(TYPE_ICON[b.d.type] + " <b>" + esc(b.d.line) + "</b> " + C.fmt(b.real) + " " + esc(b.d.stop.n) + " → " + esc(b.destName) + " <b>" + C.fmt(o.arrDest) + "</b>" + (b.live && b.delay ? " (+" + b.delay + " min)" : ""));
      var st = o.same || o.wait >= C.OK_SLACK - 1 ? "ok" : "tight";
      return '<div class="gz-dep ' + st + '" style="grid-template-columns:minmax(0,1fr) auto">' +
        '<div class="gz-main"><div class="gz-dir" style="white-space:normal">🚌 ' + esc(T("gzm.hTitle", { s: x.hub.st.n }, "bez pociągu — przez {s}")) + "</div>" +
        '<div class="gz-dir" style="white-space:normal;font-size:13px">⏰ ' + esc(T("gzm.cLeave", { t: C.fmt(a.dep), s: a.from }, "wyjdź: {t} z {s}")) + "</div>" +
        steps.map(function (h) { return '<div class="gz-stop" style="white-space:normal;margin-top:4px">' + h + "</div>"; }).join("") + "</div>" +
        '<div class="gz-right"><div class="gz-t">' + C.fmt(o.arrDest) + '</div><div class="gz-in">' + esc(T("gzm.bArrive", null, "na miejscu")) + "</div></div></div>";
    }
    function cKey(p, it) { return p.cb.a.st.id + "|" + p.cb.e.st.id + "|" + it.departureTime + "|" + it.arrivalTime; }
    // TODO 68: opóźnienie zapisywane też po POCIĄGU (numer + stacja wysiadki) — ten sam pociąg ma to samo opóźnienie
    // we wszystkich wariantach dojazdu (wcześniej wynik „przeskakiwał” między Załężem a Katowicami co minutę)
    function trKey(it) { var l = it && it.legs && it.legs[it.legs.length - 1]; return l && l.train && l.train.number ? "tr|" + l.train.number + "|" + ((l.alight && l.alight.stationName) || "") : null; }
    function delayOf(S, p, it) { var t = S.tDelay || {}, k2 = trKey(it); return t[cKey(p, it)] || (k2 && t[k2]) || null; }
    // Opóźnienie pociągu (ostatni odcinek) na stacji wysiadki — dla 2 pierwszych propozycji, co 60 s.
    // notatka 27.11 12:25: S1 40917 odwołany (PLK: X), a w wynikach „zdążysz” — sprawdzaliśmy tylko OSTATNI pociąg i tylko opóźnienie.
    // Teraz: każdy pociąg 3 pierwszych propozycji raz na wyszukiwanie (cState.tChk), odwołanie → cState.tCancel[numer].
    function trainCancelC() {
      if (!cState || !cState.shown || !window.GuardCore) return Promise.resolve();   // TODO 133: dla wszystkich od razu (27.11, Twoja decyzja)
      cState.tChk = cState.tChk || {}; cState.tCancel = cState.tCancel || {}; cState.tDet = cState.tDet || {}; cState.tLive = cState.tLive || {};
      // TODO 136 etap 5 (27.11): wszystkie pociągi 4 pierwszych propozycji (co najwyżej co 2 min) i ocena przesiadek jak w Pilnowanych
      var au = lvAuthor(), v3 = v3On(), jobs = [], nw = nowOn(cState.date);
      // TODO 138 (autor): wszystkie propozycje z pociągiem, które ruszają w ciągu 3 h (najwyżej 6), co 60 s (serwer trzyma ruch 60 s)
      var xs = v3 ? cState.shown.filter(function (x) { return x.it && x.it.legs && x.start != null && x.start - nw <= V3_LIVE_MIN && (x.final != null ? x.final : x.start + 30) > nw - 10; }).slice(0, 6)   /* 1.12 (zrzut j41iup): podróż w trakcie też na żywo — do 10 min po przyjeździe, nie tylko 30 min po odjeździe */
        : cState.shown.filter(function (x) { return x.it && x.it.legs; }).slice(0, au ? 4 : 3);
      xs.forEach(function (x) {
        x.it.legs.forEach(function (l) {
          var num = l.train && l.train.number; if (!num || !l.orderId) return;
          if (cState.tChk[num] && (!au || Date.now() - cState.tChk[num] < (v3 ? 55000 : 120000))) return;
          cState.tChk[num] = Date.now();
          var q = new URLSearchParams({ scheduleId: l.scheduleId || "", orderId: l.orderId, operatingDate: cState.date, train: num });
          jobs.push(fetch("/api/train-details?" + q, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
            if (!d) return;
            cState.tDet[num] = d;
            var rd = GuardCore.readLeg({ board: { stationName: l.board.stationName, time: l.board.time }, alight: { stationName: l.alight.stationName, time: l.alight.time } }, d);
            if (!rd.noData && rd.cancelled) cState.tCancel[num] = { likely: !!rd.cancelLikely, label: ((l.train.category || "") + " " + num).trim() };
          }).catch(function () {}));
        });
      });
      return jobs.length ? Promise.all(jobs).then(function () {
        xs.forEach(function (x) {
          var rs = x.it.legs.map(function (l) { return (l.train && cState.tDet[l.train.number]) || null; });
          if (rs.some(function (d) { return !d; })) return;
          try { cState.tLive[itKeyC(x)] = GuardCore.evaluate(GuardCore.fromItinerary(x.it, { date: cState.date }), rs, { minTransfer: 3, xfer2: true }); } catch (e) {}
          if (v3) {   // przyjazd ostatniego pociągu z tych samych danych (bez osobnego zapytania z trainLiveC)
            var l = x.it.legs[x.it.legs.length - 1], d = rs[rs.length - 1];
            try { var rd = GuardCore.readLeg({ board: { stationName: l.board.stationName, time: l.board.time }, alight: { stationName: l.alight.stationName, time: l.alight.time } }, d);
              if (!rd.noData) { var dv = { d: Number(rd.delayArr) || 0, src: rd.arrSource, arrived: rd.arrived }, k2 = trKey(x.it); cState.tDelay[cKey(x.p, x.it)] = dv; if (k2) cState.tDelay[k2] = dv; } } catch (e) {}
          }
        });
        renderC();
      }) : Promise.resolve();
    }
    function lvAuthor() { if (Date.now() >= Date.parse("2026-11-27T16:00:00+01:00")) return true; try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }   // etap 5: na razie profil autora
    function itKeyC(x) { return (x && x.it && x.it.legs || []).map(function (l) { return l.orderId || ""; }).join("|"); }
    // 'ok' | 'risk' | 'broken' | 'cancelled' | null — ta sama zasada co w wyszukiwarce kolejowej („cień szansy” = risk)
    function liveStateC(x) {
      if (cancelledOf(x).length) return "cancelled";
      var r = cState && cState.tLive && cState.tLive[itKeyC(x)]; if (!r) return null;
      if (r.status === "cancelled") return "cancelled";
      var ts = r.transfers || [];
      if (ts.some(function (t) { return t.status === "broken" && t.phase !== "held" && t.phase !== "heldTight"; })) return "broken";
      return ts.some(function (t) { return t.status === "risk" || (t.onlyThanksToB && !t.softB) || t.phase === "unconf" || t.phase === "stillRisk"; }) ? "risk" : "ok";
    }
    function altLineC(x) {
      // 27.11: każda propozycja z listy, która jeszcze nie odjechała (także wcześniejsza niż ta karta) — najwcześniej na miejscu
      var list = (cState && cState.shown) || [], best = null, fb = null, now = nowOn(cState.date);
      list.forEach(function (y) {
        if (y === x) return;
        var st0 = y.start != null ? y.start : y.dep; if (st0 != null && st0 < now) return;
        var sy = y.it ? liveStateC(y) : "ok";
        if (sy === "ok") { if (!best || y.final < best.final) best = y; }
        else if (sy !== "cancelled" && sy !== "broken") { if (!fb || y.final < fb.final) fb = y; }
      });
      var y2 = best || fb; if (!y2) return "";
      var nm = y2.it && y2.it.legs ? y2.it.legs.map(function (l) { return ((l.train && l.train.category) || "") + " " + ((l.train && l.train.number) || ""); }).join(" + ") : (y2.net ? y2.net.legs.filter(function (l) { return l.type === "ride"; }).map(function (l) { return l.line; }).join(" + ") : "");
      return '<div><button type="button" class="gz-btn sec cxl-go" data-cxlgo="' + esc(detKey(y2)) + '" style="margin:6px 0 2px">' + esc(T("gzm.cxlAlt", null, "➡️ Zamiast:") + " " + C.fmt(y2.start != null ? y2.start : y2.dep) + " → " + C.fmt(y2.final) + (nm ? " · " + nm.trim() : "")) + "</button></div>";
    }
    // 🟡/🔴 przesiadka między pociągami wątpliwa — ramka, opis z zapasem i opóźnieniem, „➡️ Zamiast”
    function riskWrap(x, html) {
      if (!lvAuthor()) return html;
      var st = liveStateC(x); if (st !== "risk" && st !== "broken") return html;
      cxlCss();
      var r = cState.tLive[itKeyC(x)], t = (r.transfers || [])[r.worst >= 0 ? r.worst : 0] || {}, sl = typeof t.slack === "number" ? t.slack - (t.need || 0) : null;
      var head = st === "broken" ? T("planer.liveBroken", { st: t.station || "", n: sl != null ? -sl : "?" }, "🔴 Przesiadka w {st} prawdopodobnie zerwana — brakuje {n} min").replace("{st}", t.station || "").replace("{n}", sl != null ? -sl : "?")
        : T("planer.liveRisk", { st: t.station || "", n: sl != null ? Math.max(0, sl) : "?" }, "🟡 Przesiadka w {st} niepewna — zapas {n} min").replace("{st}", t.station || "").replace("{n}", sl != null ? Math.max(0, sl) : "?");
      var why = t.delayA ? " (" + [t.trainA && t.trainA.category, t.trainA && t.trainA.number].filter(Boolean).join(" ") + " +" + t.delayA + " min)" : "";
      var line = '<div class="lv-t lv-' + st + '">' + esc(head + why) + altLineC(x) + "</div>";
      var m = String(html).match(/^s*<div[^>]*>/), cls = st === "broken" ? "x-lbroken" : "x-lrisk";
      if (!m) return '<div class="' + cls + '">' + line + html + "</div>";
      var tag = m[0].indexOf('class="') >= 0 ? m[0].replace(/class="/, 'class="' + cls + " ") : m[0].replace(/^(s*<div)/, '$1 class="' + cls + '"');
      return tag + line + String(html).slice(m[0].length);
    }
    function cancelledOf(x) {
      var t = cState && cState.tCancel; if (!t || !x || !x.it || !x.it.legs) return [];
      return x.it.legs.map(function (l) { return l.train && t[l.train.number]; }).filter(Boolean);
    }
    function cancelWrap(x, html) {
      var cx = cancelledOf(x); if (!cx.length) return riskWrap(x, html);
      var txt = cx.map(function (c) { return "⚫ " + c.label + " " + (c.likely ? T("gzm.cxlLikely", null, "prawdopodobnie odwołany") : T("gzm.cxlYes", null, "odwołany (wg PLK)")); }).join(" · ");
      // 27.11 (Twoja prośba): cała ramka karty czerwona, napis o odwołaniu W KARCIE nad godzinami, bez „🟢 zdążysz”
      cxlCss();
      // TODO 135: alternatywa w karcie — najbliższa propozycja z listy, która jedzie (stuknięcie przewija do niej)
      var alt = altLineC(x), list = [], at = -1;
      for (var j = at + 1; at >= 0 && j < list.length; j++) {
        var y = list[j]; if (cancelledOf(y).length || (y.start != null && x.start != null && y.start < x.start)) continue;
        var nm = y.it && y.it.legs ? y.it.legs.map(function (l) { return ((l.train && l.train.category) || "") + " " + ((l.train && l.train.number) || ""); }).join(" + ") : (y.net ? y.net.legs.filter(function (l) { return l.type === "ride"; }).map(function (l) { return l.line; }).join(" + ") : "");
        alt = '<div><button type="button" class="gz-btn sec cxl-go" data-cxlgo="' + esc(detKey(y)) + '" style="margin:6px 0 2px">' + esc(T("gzm.cxlAlt", null, "➡️ Zamiast:") + " " + C.fmt(y.start != null ? y.start : y.dep) + " → " + C.fmt(y.final) + (nm ? " · " + nm.trim() : "")) + "</button></div>";
        break;
      }
      var line = '<div class="cxl-t">' + esc(txt) + ' <span>— ' + esc(T("gzm.cxlHint", null, "to połączenie nie dojdzie do skutku")) + "</span>" + alt + "</div>";
      var m = String(html).match(/^\s*<div\b[^>]*>/);
      if (!m) return '<div class="x-cxl">' + line + html + "</div>";
      var tag = m[0].replace(/class="/, 'class="x-cxl ');
      if (tag.indexOf('class="') < 0) tag = tag.replace(/^(\s*<div)/, '$1 class="x-cxl"');
      return tag + line + String(html).slice(m[0].length);
    }
    root.addEventListener("click", function (e) {
      var b = e.target.closest(".cxl-go"); if (!b) return;
      e.stopPropagation();
      var k = b.getAttribute("data-cxlgo"), el = root.querySelector('[data-det="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"],[data-detk="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]');
      if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.style.outline = "3px solid #ffd400"; setTimeout(function () { el.style.outline = ""; }, 1800); }
    }, true);
    function cxlCss() {
      if (document.getElementById("cxl-css")) return;
      var s = document.createElement("style"); s.id = "cxl-css";
      s.textContent = ".x-cxl{border:2px solid #ff4d4d!important;border-left-width:6px!important;box-shadow:0 0 0 1px rgba(255,77,77,.35)!important;background-color:rgba(255,77,77,.07)!important}" +
        ".x-lrisk{border:2px solid #facc15!important;border-left-width:6px!important}.x-lbroken{border:2px solid #ff4d4d!important;border-left-width:6px!important;background-color:rgba(255,77,77,.06)!important}" +
        ".lv-t{font-weight:800;font-size:14px;margin:0 0 6px;line-height:1.35}.lv-risk{color:#facc15}.lv-broken{color:#ff6b6b}.x-lrisk .f-st,.x-lbroken .f-st,.x-lrisk .v2c-dur,.x-lbroken .v2c-dur{display:none!important}" +
        ".x-cxl .cxl-t{color:#ff6b6b;font-weight:800;font-size:14.5px;margin:0 0 6px;line-height:1.35}.x-cxl .cxl-t span{font-weight:400;color:#fca5a5}" +
        ".x-cxl>*:not(.cxl-t){opacity:.6}.x-cxl .f-st,.x-cxl .v2c-dur{display:none!important}";
      document.head.appendChild(s);
    }
    function trainLiveC() {
      if (!cState || !cState.shown || !window.GuardCore) return Promise.resolve();
      if (v3On()) return trainCancelC().then(function () { renderC(); });   // TODO 138: jedno źródło (tDet), bez podwójnych zapytań
      trainCancelC();
      return Promise.all(cState.shown.filter(function (x) { return x.it && x.it.legs; }).slice(0, 2).map(function (x) {
        var l = x.it.legs && x.it.legs[x.it.legs.length - 1]; if (!l || !l.orderId) return null;
        var q = new URLSearchParams({ scheduleId: l.scheduleId || "", orderId: l.orderId, operatingDate: cState.date, train: (l.train && l.train.number) || "" });
        return fetch("/api/train-details?" + q, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          if (!d) return;
          var rd = GuardCore.readLeg({ board: { stationName: l.board.stationName, time: l.board.time }, alight: { stationName: l.alight.stationName, time: l.alight.time } }, d);
          if (!rd.noData) { var dv = { d: Number(rd.delayArr) || 0, src: rd.arrSource, arrived: rd.arrived }, k2 = trKey(x.it); cState.tDelay[cKey(x.p, x.it)] = dv; if (k2) cState.tDelay[k2] = dv; }
        }).catch(function () {});
      })).then(function () { renderC(); });
    }
    // ===== TODO 236 (15.12): ostrzeżenie z pomiaru (/api/gzm-watch?mode=hint) — dojazd mierzonym kursem (np. 632 z AWF 14:37)
    // na pociąg: w ilu dniach autobus dowiózł za późno / na styk (opóźnienie przy przystanku przy stacji + dojście).
    var measP = null, meas = null;
    function measLoad() {
      if (measP) return;
      measP = fetch("/api/gzm-watch?mode=hint").then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { meas = (j && j.w) || []; if (meas.length) rerender(); }).catch(function () { meas = []; });
    }
    function measHint(r, trainDep) {
      if (!r || trainDep == null) return "";
      if (!meas) { measLoad(); return ""; }
      for (var k = 0; k < meas.length; k++) {
        var w = meas[k]; if (String(w.line) !== String(r.line)) continue;
        var bi = -1, ai = -1;
        w.stops.forEach(function (st, i) { if (bi < 0 && st[0] === r.from && C.hm(st[1]) === r.depPlan) bi = i; });
        if (bi < 0) continue;
        w.stops.forEach(function (st, i) { if (ai < 0 && i > bi && r.stop && st[0] === r.stop.n) ai = i; });
        if (ai < 0) continue;
        var arrPlan = C.hm(w.stops[ai][1]), n = 0, bad = 0, tight = 0, mx = 0;
        w.days.forEach(function (d) {
          var dl = d.d[ai]; if (dl == null) return;
          n++; if (dl > mx) mx = dl;
          var sl = trainDep - (arrPlan + dl + (r.walk || 0));
          if (sl < 0) bad++; else if (sl <= 1) tight++;
        });
        if (n < 3) return "";
        var txt = bad || tight
          ? T("gzm.measBad", { n: n, bad: bad, tight: tight, max: mx }, "📊 pomiar z {n} dni: {bad}× za późno, {tight}× na styk (autobus spóźniony do {max} min)")
          : T("gzm.measOk", { n: n }, "📊 pomiar z {n} dni: zawsze zdążył");
        txt = txt.replace("{n}", n).replace("{bad}", bad).replace("{tight}", tight).replace("{max}", mx);
        return '<div class="gz-sub" style="margin:2px 2px 4px;color:' + (bad ? "#ff8a80" : tight ? "#ffd400" : "#8fe3b0") + '">' + esc(txt) + "</div>";
      }
      return "";
    }
    // ta sama linijka dla kart v2 (dojazd = {jn, plat}): ostatni kurs dojazdu + dojście do peronu
    function measHintJ(a, trainDep, net) {
      if (!a || !a.jn) return "";
      var rides = a.jn.legs.filter(function (l) { return l.type === "ride"; }), r = rides[rides.length - 1]; if (!r) return "";
      var nm = function (v, n) { return n || (net && net.name && typeof v === "number" ? net.name[v] : v); };
      return measHint({ line: r.line, from: nm(r.from, r.fromName), depPlan: r.depPlan, stop: { n: nm(r.to, r.toName) }, walk: Math.max(0, a.plat - r.arr) }, trainDep);
    }
    function renderC() {
      var res = root.querySelector("#gzCRes"); if (!res || !cState) return;
      if (cState.mm) return renderMM();
      var S = cState, out = [], now = nowOn(S.date);
      S.parts.forEach(function (p) {
        var rides = p.accFile ? C.ridesToStation({ arrFile: p.accFile, origin: S.fromNames, date: S.date, fromMin: S.live ? Math.max(S.tmin, now - 1) : S.tmin, maxMin: S.live ? 120 + Math.max(0, now - S.tmin) : 120, rt: rt }) : null;
        p.its.slice(0, 6).forEach(function (it) {
          var dep = C.hm(it.departureTime), arr = C.hm(it.arrivalTime);
          if (dep < S.tmin - 60) dep += 1440;
          if (arr < dep % 1440 || it.arrivalNextDay) arr += 1440;
          var tl = delayOf(S, p, it), tDelay = tl ? tl.d : 0;
          arr += tDelay;
          if (!rides && dep < S.tmin) return;
          var acc = null;
          if (rides) { var m = C.matchTrains(rides, [{ dep: dep }], 3)[0]; if (!m) return; acc = m; }
          var egr = null, final = arr;
          if (p.cb.e.walkOnly != null) { egr = { walkOnly: true, walk: p.cb.e.walkOnly, name: p.cb.e.walkName }; final = arr + p.cb.e.walkOnly; }
          else if (p.egrFile) {
            var r = C.compute({ file: p.egrFile, date: S.date, arrMin: arr, nowMin: Math.min(now, arr), windowMin: 120, dest: S.toNames, rt: rt });
            egr = r.catchable[0]; if (!egr) return;
            final = egr.arrDest;
          }
          out.push({ rides: rides, p: p, it: it, dep: dep, arr: arr, tDelay: tDelay, tl: tl, acc: acc, egr: egr, egrR: r || null, final: final, start: acc && acc.latest ? acc.latest.dep : dep });
        });
      });
      if (S.net && S.netFrom && S.netTo) {
        if (S.netRtAt !== rtAt || !S.netRes) {
          S.netRtAt = rtAt;
          S.netRes = GzmRaptor.search(S.net, { from: S.netFrom, to: S.netTo, dep: S.live ? Math.max(S.tmin, now) : S.tmin, rt: rt, maxTransfers: 2, count: 5, maxDep: (S.live ? Math.max(S.tmin, now) : S.tmin) + 180 });
        }
        S.netRes.forEach(function (jn) { out.push({ net: jn, final: jn.arr, start: jn.dep, it: { departureTime: C.fmt(jn.dep), arrivalTime: C.fmt(jn.arr) }, p: { cb: { a: { st: { id: "net" } } } } }); });
      }
      if (!S.netRes || !S.netRes.length) (S.hubs || []).forEach(function (h) {
        C.hubTrips({ arrFile: h.arrFile, depFile: h.depFile, origin: S.fromNames, dest: S.toNames, date: S.date, fromMin: S.live ? Math.max(S.tmin, now - 1) : S.tmin, maxMin: 120, rt: rt }).slice(0, 4).forEach(function (o) {
          out.push({ hub: h, o: o, final: o.arrDest, start: o.dep, it: { departureTime: C.fmt(o.dep), arrivalTime: C.fmt(o.arrDest) }, p: { cb: { a: { st: h.st } } } });
        });
      });
      out.sort(function (a, b) { return a.final - b.final || b.start - a.start; });
      var seen = new Set();
      out = out.filter(function (x) { var k = (x.net ? "n|" + x.net.legs.map(function (l) { return l.trip || l.min; }).join(">") + "|" : "") + (x.hub ? "h|" + x.o.a.trip + "|" : "") + x.final + "|" + x.it.departureTime + "|" + x.p.cb.a.st.id; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 5);
      if (!out.length) { res.innerHTML = '<div class="gz-empty">' + esc(noTripTxt()) + "</div>" + noResModes(); return; }
      var guardOk = !!(window.GuardStore && window.GuardCore && GuardStore.enabled && GuardStore.enabled());
      cState.shown = out;   // TODO 136: przed rysowaniem — karty widzą sąsiadów („➡️ Zamiast”)
      setTimeout(function () { try { window.dispatchEvent(new CustomEvent("gzmrendered", { detail: { res: res } })); } catch (e) {} }, 0);   // TODO 230: wspólna lista w planerze
      setResults(res, memNote() + '<div class="gz-live ' + (rtOk ? "on" : "off nl312") + '" style="margin:4px 2px">' + (rtOk ? "● " + esc(T("gzm.liveOn", null, "na żywo")) : "○ " + esc(T("gzm.liveOff", null, "dane na żywo niedostępne — pokazuję rozkład, opóźnienia nieznane"))) + "</div>" +
        out.map(function (x, i) {
          if (x.hub) return hubCard(x);
          if (x.net) return netCard(x.net);
          var it = x.it, L = x.acc && x.acc.latest, E = x.egr;
          var legs = (it.legs || []).map(function (l) { return esc(((l.train && l.train.category) || "") + " " + ((l.train && l.train.number) || "")); }).join(" + ");
          var steps = [];
          if (L) steps.push((L.status === "ok" ? "🟢" : "🟡") + " " + TYPE_ICON[L.type] + " <b>" + esc(L.line) + "</b> " + C.fmt(L.dep) + " " + esc(L.from) + " → " + esc(L.stop.n) + " " + C.fmt(L.arrStop) + " · 🚶 " + L.walk + " min · " + esc(T("gzm.bSlack", { n: L.slack }, "zapas {n} min")) + measHint(L, x.dep));
          steps.push("🚆 <b>" + esc(it.departureTime) + "</b> " + esc((it.legs && it.legs[0] && it.legs[0].board.stationName) || x.p.cb.a.st.n) + " → " + (x.tDelay ? '<span class="plan-strike">' + esc(it.arrivalTime) + "</span> <b>" + C.fmt(x.arr) + "</b> (+" + x.tDelay + " min)" : "<b>" + esc(it.arrivalTime) + "</b>") + " " + esc((it.legs && it.legs[it.legs.length - 1].alight.stationName) || x.p.cb.e.st.n) + " · " + legs);
          if (E && E.walkOnly) steps.push("🚶 " + esc(T("gzm.cWalk", { n: E.walk, s: E.name }, "{n} min pieszo do: {s}")));
          var key = cKey(x.p, it), more = (S.more && S.more[key]) || 0, list = "", accList = "";
          if (x.rides) {
            var moreA = (S.more && S.more["a|" + key]) || 0, nA = 5 + moreA * 5;
            var okR = x.rides.filter(function (r) { return r.platform <= x.dep; }).map(function (r) { var sl = x.dep - r.platform; return Object.assign({}, r, { slack: sl, status: sl >= C.OK_SLACK ? "ok" : "tight" }); });
            var lateR = x.rides.filter(function (r) { return r.platform > x.dep; }).slice(0, 2).map(function (r) { return Object.assign({}, r, { slack: null, status: "missed" }); });
            accList = '<div style="margin:0 0 6px 12px;padding-left:8px;border-left:2px solid var(--line)">' +
              '<div class="gz-sub" style="margin:4px 2px 2px">🚌 ' + esc(T("gzm.cAcc", { t: it.departureTime, s: x.p.cb.a.st.n, n: okR.length }, "Dojazd na pociąg {t} ({s}) — {n} możliwości")) + "</div>" +
              okR.slice(0, nA).map(function (r) { return rideHtml(r) + measHint(r, x.dep); }).join("") +
              (okR.length > nA ? '<button type="button" class="gz-btn sec" data-cmore="a|' + esc(key) + '">' + esc(T("gzm.more", null, "Pokaż kolejne 5")) + "</button>" : "") +
              (lateR.length ? '<div class="gz-sub" style="margin:8px 2px 2px">' + esc(T("gzm.cLate", null, "Za późno na ten pociąg")) + "</div>" + lateR.map(function (r) { return rideHtml(r); }).join("") : "") +
              "</div>";
          }
          if (E && !E.walkOnly && x.egrR) {
            var n5 = 5 + more * 5, cat = x.egrR.catchable;
            list = '<div style="margin:-6px 0 14px 12px;padding-left:8px;border-left:2px solid var(--line)">' +
              '<div class="gz-sub" style="margin:4px 2px 2px">🚌 ' + esc(T("gzm.cNext", { d: (S.toNames || []).join(", ") }, "Dalej do: {d} — po przyjeździe pociągu")) + "</div>" +
              cat.slice(0, n5).map(function (y) { return depHtml(y, "", true); }).join("") +
              (cat.length > n5 ? '<button type="button" class="gz-btn sec" data-cmore="' + esc(key) + '">' + esc(T("gzm.more", null, "Pokaż kolejne 5")) + "</button>" : "") +
              (x.egrR.missed.length ? '<div class="gz-sub" style="margin:8px 2px 2px">' + esc(T("gzm.missed", null, "Uciekły")) + "</div>" + x.egrR.missed.slice(-2).map(function (y) { return depHtml(y, "", true); }).join("") : "") +
              "</div>";
          }
          if (E && !E.walkOnly) steps.push("🏁 " + esc(T("gzm.cBest", { t: C.fmt(E.arrDest), l: E.dep.line, s: C.fmt(E.real) }, "najszybciej do celu: {l} o {s}, na miejscu {t}")));
          var worst = [L && L.status, E && !E.walkOnly && E.status].indexOf("tight") >= 0 ? "tight" : "ok";
          return accList + cancelWrap(x, '<div class="gz-dep ' + worst + '" style="grid-template-columns:minmax(0,1fr) auto">' +
            '<div class="gz-main">' + (L ? '<div class="gz-dir" style="white-space:normal">⏰ ' + esc(T("gzm.cLeave", { t: C.fmt(L.dep), s: L.from }, "wyjdź: {t} z {s}")) + "</div>" : '<div class="gz-dir" style="white-space:normal">🚆 ' + esc(T("gzm.cTrainAt", { t: it.departureTime, s: x.p.cb.a.st.n }, "pociąg {t} z {s}")) + "</div>") +
            steps.map(function (h) { return '<div class="gz-stop" style="white-space:normal;margin-top:4px">' + h + "</div>"; }).join("") +
            (guardOk ? '<div style="margin-top:8px"><button type="button" class="gz-btn sec" data-guard="' + i + '">🛡️ ' + esc(T("gzm.cGuard", null, "Pilnuj pociągów tej podróży")) + "</button></div>" : "") +
            "</div>" +
            '<div class="gz-right"><div class="gz-t">' + C.fmt(x.final) + '</div><div class="gz-in">' + esc(T("gzm.bArrive", null, "na miejscu")) + "</div></div></div>") + list;   // TODO 134: odwołany pociąg — czerwona ramka (zapasowy widok)
        }).join("") +
        '<div class="gz-sub" style="margin:6px 2px">' + esc(T("gzm.cNote", null, "Pociągi z planera PLK, autobusy i tramwaje z rozkładu GZM z opóźnieniami na żywo. Strażnik pilnuje na razie pociągów; części GZM pilnuj w tej zakładce.")) + "</div>");
      cState.shown = out;
    }
    // Odcinki GZM z podróży RAPTOR-a → nogi strażnika (mode: "gzm"); walkBefore = dojście przed odcinkiem.
    var KIND_ICON = { bus: "🚌", tram: "🚋", trolley: "🚎" };
    function gzmLegs(jn, firstWalk) {
      var out = [], walk = firstWalk || 0;
      jn.legs.forEach(function (l) {
        if (l.type === "walk") { walk += l.min; return; }
        out.push({ mode: "gzm", trip: l.trip, kind: l.kind, train: { category: KIND_ICON[l.kind] || "🚌", number: l.line, name: "→ " + l.head },
          board: { stationName: l.fromName, time: C.fmt(l.depPlan), code: cState && cState.net ? String(cState.net.j.stops[l.from][3] || "") : undefined, lat: cState && cState.net ? cState.net.lat[l.from] : undefined, lon: cState && cState.net ? cState.net.lon[l.from] : undefined }, alight: { stationName: l.toName, time: C.fmt(l.arr - (l.delay || 0)), code: cState && cState.net ? String(cState.net.j.stops[l.to][3] || "") : undefined, lat: cState && cState.net ? cState.net.lat[l.to] : undefined, lon: cState && cState.net ? cState.net.lon[l.to] : undefined }, walkBefore: walk || null });
        walk = 0;
      });
      return out;
    }
    // Połączenie do pilnowania z karty wyniku (pociąg z dojazdami albo sama komunikacja GZM).
    function connOf(x) {
      var S = cState;
      if (x.net) {
        var gl = gzmLegs(x.net, 0); if (!gl.length) return null;
        return { id: GuardCore.connectionId(S.date, gl), date: S.date, from: gl[0].board.stationName, to: gl[gl.length - 1].alight.stationName, legs: gl, source: "multimodal", createdAt: new Date().toISOString() };
      }
      if (S.mm && x.c) return wholeConn(x);
      var q = x.p.query || { from: x.p.cb.a.st.n, to: x.p.cb.e.st.n, date: S.date };
      if (!q.date) q.date = S.date;
      return GuardCore.fromItinerary(x.it, q);
    }
    // dojście z domu/miejsca do pierwszego przystanku lub stacji (dla przypomnienia)
    function leaveWalk(x, conn) {
      if (x.c && x.c.walkA) return x.c.walkA.min;
      var w = conn && conn.legs[0] && conn.legs[0].walkBefore;
      return w != null ? w : null;
    }
    // ⏰ Przypomnij o wyjściu: do 🛡️ Pilnowanych z włączonym przypomnieniem (30 i 15 min przed wyjściem)
    // przycisk ⏰ — z godzinami, gdy przypomnienie dla tej podróży już jest
    function remBtnHtml(x, i) {
      var lab = "⏰ " + esc(T("gzm.remBtn", null, "Przypomnij o wyjściu")), dis = "";
      try {
        if (window.GuardStore && GuardStore.reminder) {
          var cn = connOf(x), cfg = cn && GuardStore.reminder(cn.id);
          if (cfg && cfg.on) { var p = GuardCore.remindPlan(cn, cfg, 0); lab = "⏰ " + esc(T("gzm.remSet", { t: p.fires.map(function (q) { return C.fmt(q.at); }).join(", ") }, "Przypomnę: {t}")); dis = " disabled"; }
        }
      } catch (e) {}
      return '<button type="button" class="gz-btn sec" data-remind="' + i + '"' + dis + ">" + lab + "</button>";
    }
    function remindTrip(btn) {
      var x = cState && cState.shown && cState.shown[+btn.dataset.remind];
      if (!x || !window.GuardStore || !window.GuardCore || !GuardStore.setReminder) return;
      var conn = connOf(x); if (!conn) return;
      var w = leaveWalk(x, conn), cfg = { on: true, walk: w != null ? w : GuardCore.REM_DEFAULTS.walk, mins: GuardCore.REM_DEFAULTS.mins.slice(), date: conn.date };
      btn.disabled = true;
      var have = GuardStore.manual().some(function (c) { return c.id === conn.id; });
      (have ? Promise.resolve() : GuardStore.add(conn)).then(function () { return GuardStore.setReminder(conn.id, cfg); }).then(function () {
        var p = GuardCore.remindPlan(conn, cfg, 0);
        btn.textContent = "⏰ " + T("gzm.remSet", { t: p ? p.fires.map(function (f) { return C.fmt(f.at); }).join(", ") : "" }, "Przypomnę: {t}");
      });
    }
    function wholeConn(x) {
      var S = cState, c = x.c, q = x.p.query || { from: x.p.cb.a.st.n, to: x.p.cb.e.st.n, date: S.date };
      if (!q.date) q.date = S.date;
      var legs = [];
      if (c.latest) {
        var acc = gzmLegs(c.latest.jn, 0);
        legs = legs.concat(acc);
        var lastRide = c.latest.jn.legs.filter(function (l) { return l.type === "ride"; }).pop();
        var trainLegs = GuardCore.fromItinerary(x.it, q).legs;
        if (trainLegs.length && lastRide) trainLegs[0].walkBefore = Math.max(1, c.latest.plat - lastRide.arr);
        legs = legs.concat(trainLegs);
      } else legs = legs.concat(GuardCore.fromItinerary(x.it, q).legs);
      if (c.egr && c.egr.length) {
        var e = c.egr[0], firstRide = e.legs.filter(function (l) { return l.type === "ride"; })[0];
        var poleWalk = 3; polesOf(x.p.cb.e.st).forEach(function (p) { if (p.s === firstRide.from || S.net.name[p.s] === firstRide.fromName) poleWalk = p.walk; });
        legs = legs.concat(gzmLegs(e, poleWalk));
      }
      if (c.walkA && legs[0] && legs[0].walkBefore == null) legs[0].walkBefore = c.walkA.min;
      return { id: GuardCore.connectionId(S.date, legs), date: S.date, from: legs[0].board.stationName, to: legs[legs.length - 1].alight.stationName, legs: legs, source: "multimodal", createdAt: new Date().toISOString() };
    }
    function guardWhole(x, btn) {
      var conn = wholeConn(x);
      btn.disabled = true;
      GuardStore.add(conn).then(function () { btn.textContent = "🛡️ " + T("gzm.cGuarded", null, "Pilnowane"); });
    }
    function guardTrip(btn) {
      var x = cState && cState.shown && cState.shown[+btn.dataset.guard];
      if (!x || !window.GuardStore || !window.GuardCore) return;
      if (x.net) { var cn = connOf(x); if (!cn) return; btn.disabled = true; GuardStore.add(cn).then(function () { btn.textContent = "🛡️ " + T("gzm.cGuarded", null, "Pilnowane"); }); return; }
      if (cState.mm && x.c) return guardWhole(x, btn);
      var q = x.p.query || { from: x.p.cb.a.st.n, to: x.p.cb.e.st.n, date: cState.date };
      if (!q.date) q.date = cState.date;
      btn.disabled = true;
      GuardStore.add(GuardCore.fromItinerary(x.it, q)).then(function () { btn.textContent = "🛡️ " + T("gzm.cGuarded", null, "Pilnowane"); });
    }

    // TODO 200 (11.12, profil autora): bez internetu zamiast samego „Dane GZM są chwilowo niedostępne” — jasny komunikat,
    // przycisk „Spróbuj ponownie” i samo ponowne wczytanie, gdy wróci internet (ready czeka, więc wypełnianie pól itp. dzieje się potem).
    function noDataTxt() {   // TODO 200: profil autora bez internetu — powiedz wprost, że to brak internetu
      var au = true;   // TODO 200: 11.12 (v10.11): dla wszystkich
      return au && navigator.onLine === false ? "📵 Brak internetu — te dane potrzebują połączenia. Wrócą po włączeniu internetu." : T("gzm.noIndex", null, "Dane GZM są chwilowo niedostępne.");
    }
    function initView() { return (window.I18n ? I18n.ready : Promise.resolve()).then(getIndex).then(function () { shell(); initModes(); load1(); }); }
    function initFail() {
      var au = true;   // TODO 200: 11.12 (v10.11): dla wszystkich
      if (!au) { root.innerHTML = '<div class="gz-empty">' + esc(noDataTxt()) + "</div>"; return; }
      var off = navigator.onLine === false;
      root.innerHTML = '<div class="gz-empty">' + esc(off ? "📵 Brak internetu — wyszukiwanie z komunikacją miejską potrzebuje połączenia. Wczyta się samo, gdy wróci internet." : "Dane komunikacji miejskiej chwilowo nie dochodzą. Spróbuję jeszcze raz, gdy wróci internet.")
        + '<div style="margin-top:12px"><button type="button" class="gz-btn" data-gz-retry>🔄 Spróbuj ponownie</button></div></div>';
      return new Promise(function (res) {
        var go = function () { window.removeEventListener("online", go); root.innerHTML = '<div class="gz-empty">⏳</div>'; res(initView().catch(initFail)); };
        window.addEventListener("online", go);
        var b = root.querySelector("[data-gz-retry]"); if (b) b.addEventListener("click", go);
      });
    }
    var ready = initView().catch(initFail);

    // ===== TODO 136 etap 2 (27.11): alternatywa „samą komunikacją miejską” dla wyszukiwarki kolejowej.
    // Ze stacji A do stacji B od depMin (min od północy), dane na żywo ZTM (gzm-rt) — jak w Pociąg + GZM. Bez zapytań do PLK.
    function altJourney(fromName, toName, depMin, date) {
      if (!window.GzmRaptor) return Promise.resolve(null);
      return Promise.all([getIndex(), getNet(date), getRt()]).then(function (r) {
        var ix = r[0], net = r[1];
        if (!net._codeIx) { var m = {}; net.j.stops.forEach(function (s, i) { m[s[3]] = i; }); net._codeIx = m; }
        var find = function (n) { return (ix.stations || []).find(function (x) { return normName(x.n) === normName(n); }); };
        var stops = function (stn) {
          var out = [];
          (stn.s || []).forEach(function (p) { var i = net._codeIx[p[0]]; if (i == null) return; out.push({ s: i, walk: poleWalk(p).min }); });
          if (!out.length) farStops(net, stn).list.forEach(function (o) { o.idx.forEach(function (i) { out.push({ s: i, walk: walkMin(havM(stn.lat, stn.lon, net.lat[i], net.lon[i])) + 2 }); }); });
          return out;
        };
        var A = find(fromName), B = find(toName); if (!A || !B) return null;
        var fa = stops(A), fb = stops(B); if (!fa.length || !fb.length) return null;
        net._min = 0; net._direct = false;
        var js = GzmRaptor.search(net, { fromStops: fa.map(function (x) { return { s: x.s, t: depMin + x.walk }; }), toStops: fb.map(function (x) { return { s: x.s, walk: x.walk }; }), dep: depMin, rt: rt, maxTransfers: 2, count: 4 });
        if (!js || !js.length) return null;
        var fin = function (j) { return j.arrTotal != null ? j.arrTotal : j.arr; };
        var best = js.slice().sort(function (a, b) { return fin(a) - fin(b); })[0];
        var rides = best.legs.filter(function (l) { return l.type === "ride"; }); if (!rides.length) return null;
        var w0 = best.legs[0].type === "walk" ? best.legs[0].min : (fa.find(function (x) { return x.s === rides[0].from; }) || {}).walk || 0;
        var live = rides.some(function (l) { return l.live; }), dl = Math.max.apply(null, rides.map(function (l) { return l.live ? (l.delay || 0) : 0; }));
        return { leave: rides[0].dep - w0, dep: rides[0].dep, arr: fin(best), lines: rides.map(function (l) { return l.line; }), live: !!(live && rtOk), delay: dl, transfers: rides.length - 1, from: A.n, to: B.n };
      }).catch(function () { return null; });
    }
    // TODO 136 etap 4: GZM jako pierwszy dostawca „komunikacji miejskiej” (city-transit.js)
    if (!gzm) ready.then(function () {   // te same id pól co w widoku GZM — etykiety podpinamy bez „for”
      root.querySelectorAll("label[for]").forEach(function (l) {
        var i = root.querySelector("#" + l.htmlFor); if (!i) return;
        if (!i.getAttribute("aria-label")) i.setAttribute("aria-label", l.textContent);
        l.removeAttribute("for"); l.addEventListener("click", function () { i.focus(); });
      });
    });
    if (gzm && window.CityTransit) CityTransit.register({ id: "gzm", label: "GZM",
      covers: function (name) { return getIndex().then(function (ix) { var st = (ix.stations || []).find(function (x) { return normName(x.n) === normName(name); }); return !!st; }); },
      altJourney: altJourney });
    function netOf(txt) {   // 10.12: „g” / „k” / null — dla linijki „Szukam w:”
      txt = String(txt || "").trim(); if (!txt) return null;
      var pk = placeKey(txt); if (pk) { var pl = load(PLACES, {})[pk]; return pl && pl.lon != null ? (farK(pl) ? "k" : "g") : null; }
      var n = normName(txt), x = (ddNames || []).find(function (y) { return y.f === n; }); return x && x.net ? x.net : null;
    }
    return {
      netOf: netOf, ddReady: function () { return ddList(); },
      known: function (t) { var n = normName(String(t || "").trim()); return !!n && (ddNames || []).some(function (y) { return y.f === n; }); },   // TODO 230: stacja/przystanek z listy sieci
      stopMatch: function (q) { return ddList().then(function () { return ddMatch(q).filter(function (x) { return x.k === "stop"; }).slice(0, 3).map(function (x) { return { n: x.n, net: x.net || (krk ? "k" : "g") }; }); }); },
      fill: function (q) { ready.then(function () { ["#gzCFrom", "#gzCTo"].forEach(function (id, i) { var e = root.querySelector(id), v = i ? q.to : q.from; if (e && v != null) e.value = v; }); }); }, setField: function (id, v) { var e = root.querySelector("#" + id); if (e) { e.value = v; e.focus(); e.dispatchEvent(new Event("input", { bubbles: true })); } },
      altJourney: altJourney, platMap: platMap, tripBox: tripBox, tripStops: tripStops,
      start: function () { shown = true; ready.then(function () { if (file) getRt().then(function () { render(); }); schedule(); }); },
      stop: function () { shown = false; schedule(); },
      rerun: function (q) {
        ready.then(function () {
          var f = root.querySelector("#gzCFrom"), t = root.querySelector("#gzCTo"), d = root.querySelector("#gzCDate"), tm = root.querySelector("#gzCTime");
          if (!f || !t) return;
          f.value = q.from || ""; t.value = q.to || "";
          viaQ = q.via && q.via.length ? { names: q.via, from: f.value.trim(), to: t.value.trim() } : null;
          if (d) { var v = q.date && q.date >= (d.min || "") ? q.date : warsawNow().date; d.value = v; }
          if (tm && q.time) tm.value = q.time;
          var by = root.querySelector("#gzCBy"); if (by) by.value = q.by ? "1" : "";
          searchC();
        });
      },
      open: function (o) {
        cfg = { stationId: o.stationId, arr: o.arr || null, date: o.date || null, train: o.train || null, alighted: false };
        trainInfo = null; showMore = 0;
        ready.then(function () { var s = root.querySelector("#gzSt"); if (s) s.value = String(cfg.stationId || ""); var a = root.querySelector("#gzArr"); if (a && cfg.arr) a.value = cfg.arr; load1(); });
      }
    };
  }

  // Wybór miasta (GZM | Kraków) nad formularzem — dla wszystkich od 8.12.2026 (v9.12). Widok GZM działa jak dotąd; Kraków powstaje dopiero po
  // wybraniu, więc nikt nie pobiera zbędnych danych. Otwarcia z Zapisanych, Ostatnich i Planu B pokazują miasto tej podróży (city), z biegu pociągu — GZM.
  var CITY = "gzmCityV1";
  function mountCities(root, opts) {
    opts = opts || {};
    var gz = mount(root, Object.assign({ multi: true, toAll: mldOn() ? function (id, q) { toAll(id, q); } : null }, opts)), views = { gzm: { v: gz, el: root } }, shown = false, cur = "gzm";
    var bar = document.createElement("div"); bar.className = "gz"; bar.innerHTML = '<div class="gz-chips" role="group" aria-label="Komunikacja miejska" style="margin:4px 2px 8px"><button type="button" class="gz-chip" data-city="gzm">GZM</button><button type="button" class="gz-chip" data-city="krk">Kraków' + (mldOn() ? " + MLD" : "") + '</button><button type="button" class="gz-chip" data-city="mix">GZM + Kraków</button>' + (window.Miasta ? Miasta.list().map(function (k) { return '<button type="button" class="gz-chip" data-city="' + k + '">GZM + ' + esc(Miasta.get(k).n) + "</button>"; }).join("") : "") + "</div>";
    root.parentNode.insertBefore(bar, root);
    // 10.12 (TODO 114, profil autora; makieta zatwierdzona 10.12): sieć dobiera się sama — widok „GZM + Kraków” zna obie sieci
    // i układa każdą podróż (w GZM, w Krakowie i między nimi); ręczny wybór zostaje pod „zmień ▾”.
    var auto = mldOn(), manual = false, byCity = false, autoBox = null;
    function toAll(id, q) { manual = false; show("mix"); autoLbl(); view("mix").setField(id, q); }
    // TODO 362: „Szukaj” w samym formularzu — przystanek z nazwą miasta z „swoje” (Olkusz) przenosi do jego sieci, a bez niego wraca do „sama dobiorę”
    function ownNet(c, q) {
      if (!window.Miasta || !(c === "mix" ? !manual : byCity && miasto(c) && miasto(c).swoje)) return Promise.resolve(false);
      return Miasta.stopNames().catch(function () { return {}; }).then(function (n) {
        var want = Miasta.own(n, [q.from, q.to]) || "mix"; if (want === c) return false;
        byCity = want !== "mix"; manual = byCity; show(want); view(want).rerun(q); setTimeout(autoLbl, 300); return true;
      });
    }
    function view(c) {
      if (!views[c]) { var el = document.createElement("div"); el.hidden = true; root.after(el); views[c] = { v: mount(el, { city: c, multi: true, toAll: auto ? toAll : null, own: auto ? function (q) { return ownNet(c, q); } : null }), el: el }; if (auto && c === "mix") el.addEventListener("input", autoLater); el.addEventListener("click", autoLater); }
      return views[c].v;
    }
    var NAMES = { gzm: "GZM", krk: "Kraków + MLD", mix: "GZM + Kraków" }, autoT = null;
    if (window.Miasta) Miasta.list().forEach(function (k) { NAMES[k] = "GZM + " + Miasta.get(k).n; });
    function autoLater() { clearTimeout(autoT); autoT = setTimeout(autoLbl, 250); }
    function autoLbl() {
      if (!autoBox) return;
      var txt, b = autoBox.querySelector("b"), sub = autoBox.querySelector("small");
      if (manual) { b.textContent = NAMES[cur]; sub.textContent = T0("gzm.auto.mine", null, "(Twój wybór)"); return; }
      var v = view("mix"), el = views.mix.el, f = (el.querySelector("#gzCFrom") || {}).value, t = (el.querySelector("#gzCTo") || {}).value;
      var a = v.netOf(f), z = v.netOf(t);
      if (a && z && a === z) txt = a === "k" ? NAMES.krk : "GZM"; else txt = NAMES.mix;
      b.textContent = txt; sub.textContent = a && z && a !== z ? T0("gzm.auto.cross", null, "(pociągiem między nimi)") : !(a && z) ? T0("gzm.auto.any", null, "(sieć dobiorę po wpisaniu skąd i dokąd)") : "";
    }
    if (auto) {
      autoBox = document.createElement("div"); autoBox.className = "gz-auto";
      // TODO 199 (notatka e9j429, 11.12, profil autora): bez ramki i „Szukam w:” — dyskretnie „🧭 GZM + Kraków” i mały przycisk „zmień ▾”
      var discreet = true;   // TODO 199: 11.12 (v10.11): dla wszystkich
      if (discreet) autoBox.classList.add("gz-auto-d");
      autoBox.innerHTML = "🧭 " + (discreet ? "" : esc(T0("gzm.auto.lbl", null, "Szukam w:")) + " ") + "<b></b> <small></small><button type=\"button\" aria-expanded=\"false\">" + esc(T0("gzm.auto.change", null, "zmień ▾")) + "</button>";
      bar.querySelector(".gz-chips").insertAdjacentHTML("afterbegin", '<button type="button" class="gz-chip" data-city="auto">🧭 ' + esc(T0("gzm.auto.chip", null, "sama dobiorę")) + "</button>");
      bar.hidden = true; bar.parentNode.insertBefore(autoBox, bar);
      autoBox.querySelector("button").addEventListener("click", function () { bar.hidden = !bar.hidden; this.setAttribute("aria-expanded", bar.hidden ? "false" : "true"); });
    }
    function known(c) { return c === "krk" || c === "mix" || miasto(c) ? c : "gzm"; }
    // Pilnowane: bieg kursu i mapka dojścia także dla odcinków krakowskich
    window.GzmTripHtml = function (tid, d, a, b) { var mc = window.Miasta && Miasta.ofTrip(tid); return (/^krk/.test(tid) ? view("krk") : mc && miasto(mc) ? view(mc) : gz).tripBox(tid, d, a, b); };
    window.GzmTripStops = function (tid, d) { var mc = window.Miasta && Miasta.ofTrip(tid); return (/^krk/.test(tid) ? view("krk") : mc && miasto(mc) ? view(mc) : gz).tripStops(tid, d); };
    window.GzmPlatMap = function (s, n, code, to) { var mc = window.Miasta && Miasta.ofPole(code); (mc && miasto(mc) ? view(mc) : /^([0-9]{1,4}-|L[0-9])/.test(code || "") ? view("krk") : gz).platMap(s, n, code, to); };
    function show(c) {
      view(c); cur = c; Object.keys(views).forEach(function (k) { views[k].el.hidden = k !== c; });
      bar.querySelectorAll("[data-city]").forEach(function (b) { var on = auto && !manual ? b.dataset.city === "auto" : b.dataset.city === c; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
      if (shown) { Object.keys(views).forEach(function (k) { if (k !== c) views[k].v.stop(); }); view(c).start(); }
    }
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-city]"); if (!b) return; byCity = false;
      if (b.dataset.city === "auto") { manual = false; show("mix"); autoLbl(); return; }
      if (auto) { manual = true; show(b.dataset.city); autoLbl(); return; }
      if (b.dataset.city === cur) return; save(CITY, b.dataset.city); show(b.dataset.city);
    });
    var first = opts.stationId ? "gzm" : auto ? "mix" : known(load(CITY, "gzm")), opened = false;
    show("gzm");
    return {
      altJourney: gz.altJourney,
      start: function () { shown = true; if (!opened) { opened = true; show(first); } else show(cur); if (auto) { view("mix").ddReady().then(autoLbl); autoLbl(); } },
      stop: function () { shown = false; Object.keys(views).forEach(function (k) { views[k].v.stop(); }); },
      // 10.12: z zakładki „🚆 Pociąg” — przystanek zamiast stacji: wpisane pola trafiają tu, bez szukania
      stopHint: function (q) { return auto ? view("mix").stopMatch(q) : Promise.resolve([]); },
      // 22.12: jak stopHint, ale też przystanki nowych miast (x.city = kod miasta, x.net = nazwa); dokładna nazwa na początku
      stopHintAll: function (q) {
        if (!auto) return Promise.resolve([]);
        return Promise.all([view("mix").stopMatch(q), window.Miasta ? Miasta.stopNames().catch(function () { return {}; }) : {}]).then(function (r) {
          var c = window.Miasta ? Miasta.stopsIn(r[1], q).slice(0, 3).map(function (x) { return { n: x.n, city: x.city, net: Miasta.get(x.city).n, x: x.x }; }) : [];
          return c.filter(function (x) { return !x.x; }).concat(r[0], c.filter(function (x) { return x.x; }));
        });
      },
      // sides: [{ q, pick, rail }] dla Skąd i Dokąd → { city, from, to } albo null; powtórzona w GZM nazwa dostaje dopisek „(miasto)” jak w mixNet
      cityFor: function (sides) {
        if (!auto || !window.Miasta) return Promise.resolve(null);
        var v = view("mix");
        return Promise.all([Miasta.stopNames(), Promise.all(sides.map(function (s) { return s.rail ? "x" : v.stopMatch(s.q).then(function (m) { return v.known(s.q) ? "x" : m.length ? "m" : ""; }); }))]).then(function (r) {
          var c = Miasta.choose(r[0], sides.map(function (s, i) { return { q: s.q, pick: s.pick, rail: s.rail, mix: r[1][i] }; })); if (!c) return null;
          var cv = view(c.city), nm = Miasta.get(c.city).n;
          return cv.ddReady().then(function () { var o = sides.map(function (s, i) { var n = c.names[i] || s.q, d = n + " (" + nm + ")"; return c.names[i] && cv.known(d) ? d : n; }); return { city: c.city, from: o[0], to: o[1] }; });
        }).catch(function () { return null; });
      },
      // TODO 230: czy nazwa leży w sieci komunikacji (GZM / Kraków) — do wspólnej listy w planerze
      netOf: function (q) { if (!auto) return Promise.resolve(null); var v = view("mix"); return v.ddReady().then(function () { return v.netOf(q) || (v.known(q) ? "s" : null); }); },
      fill: function (q) { opened = true; manual = false; show(auto ? "mix" : cur); view(auto ? "mix" : cur).fill(q); if (auto) setTimeout(autoLbl, 300); },
      rerun: function (q) { var self = this;
        // TODO 362: bez wskazanej sieci (np. Skąd = „Dom”) — przystanek z nazwą miasta (Olkusz) sam wybiera jego sieć
        if (!q.city && !q.own && window.Miasta) return void Miasta.stopNames().catch(function () { return {}; }).then(function (n) { var c = Miasta.own(n, [q.from, q.to]); self.rerun(Object.assign({}, q, { own: 1, city: c || undefined })); });
        opened = true; var mc = miasto(q.city) ? q.city : null; if (!mc && byCity) manual = false; byCity = !!mc && (byCity || !manual);
        var c = mc || (auto && !manual ? "mix" : known(q.city)); if (mc) manual = true; show(c); view(c).rerun(q); if (auto) setTimeout(autoLbl, 300); },
      open: function (o) { opened = true; show("gzm"); gz.open(o); }
    };
  }
  window.GzmView = { mount: mountCities };
})();
