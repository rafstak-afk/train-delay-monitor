// TODO 202 / 203 krok 2 (20.12, najpierw profil autora): „⭐ Twoje połączenie” na górze zakładek Moje.
// Połączenie, którym jeździsz najczęściej — rano „tam”, po południu „z powrotem” — z najbliższymi odjazdami
// (wg rozkładu, /api/planner?live=0), przyciskami 🛡️ Pilnuj, ⇄ Powrót i „Więcej odjazdów” (na miejscu, bez planera — TODO 300).
// Niczego nie trzeba wpisywać: dane z tego, co już jest w telefonie (i w profilu):
//   dziennikPodrozy (przejazdy, odcinki tego samego dnia sklejane w jedną podróż), planerCzesteTrasy (×N wyszukań),
//   planerMojeTrasy (☆ zapisane trasy), guardedConnectionsV1 (pilnowane).
// Montowane przez MojeTabs.mount (burger-menu.js) — karta stoi pod zakładkami Pociągi · Połączenia · Komunikacja miejska.
(function () {
  "use strict";
  var DAY = 1440, EVENING = 18 * 60 /* od tej godziny kierunek „na jutro rano” pokazuje jutrzejsze odjazdy */, JOURNAL_DAYS = 90, MIN_SCORE = 3;
  var W = { journal: 2, journalOld: 1, search: 1, pinned: 4, guard: 2 };

  function on() { return true; }   // 22.12: dla wszystkich (decyzja autora)
  // TODO 348 (29.12, v10.268 dla wszystkich): dane kolei na żywo dopiero po stuknięciu w połączenie (mniej zapytań do PLK)
  function onTap() { return true; }
  function read(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function norm(s) { return String(s || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/\s+/g, " "); }
  function hm(s) { var m = /(\d{1,2}):(\d{2})/.exec(String(s || "")); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function fmt(min) { min = ((min % DAY) + DAY) % DAY; return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); }
  function today() { return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" }); }
  function nowMin() { return hm(new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" })); }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]; }); }
  function T(k, fb) { try { var v = window.I18n && I18n.t ? I18n.t("moje.tp." + k) : null; if (v && v !== "moje.tp." + k) return v; } catch (e) {} return fb; }

  // ===== Zbieranie tras =====
  // data: { journal, freq, pinned, guards }, opts: { today:'YYYY-MM-DD' } → mapa tras kierunkowych
  function collect(data, opts) {
    var routes = {}, t0 = Date.parse((opts.today || today()) + "T12:00:00Z");
    function add(from, to, w, time, src, extra) {
      if (!from || !to || norm(from) === norm(to)) return;
      var k = norm(from) + ">" + norm(to), r = routes[k];
      if (!r) r = routes[k] = { k: k, from: from, to: to, score: 0, times: [], src: {}, fromId: "", toId: "", gzm: false };
      r.score += w; r.src[src] = (r.src[src] || 0) + 1;
      if (time != null) r.times.push(time);
      if (extra) { if (extra.fromId) r.fromId = extra.fromId; if (extra.toId) r.toId = extra.toId; if (extra.gzm) r.gzm = true; }
    }
    // 1. Dzienniczek — przejazdy z ostatnich 90 dni; odcinki tego samego dnia z przesiadką (do 90 min) = jedna podróż
    var byDay = {};
    (data.journal || []).forEach(function (e) {
      if (!e || !e.date || !e.boardStation || !e.alightStation) return;
      var age = (t0 - Date.parse(e.date + "T12:00:00Z")) / 864e5;
      if (!(age >= 0 && age <= JOURNAL_DAYS)) return;
      var dep = hm(e.actualDeparture && !e.plannedDeparture ? e.actualDeparture : e.plannedDeparture), arr = hm(e.plannedArrival || e.actualArrival);
      (byDay[e.date] = byDay[e.date] || []).push({ b: e.boardStation, a: e.alightStation, dep: dep, arr: arr, age: age });
    });
    Object.keys(byDay).forEach(function (d) {
      var legs = byDay[d].sort(function (x, y) { return (x.dep == null ? 9999 : x.dep) - (y.dep == null ? 9999 : y.dep); }), trip = null;
      function flush() { if (trip) add(trip.b, trip.a, trip.age > 30 ? W.journalOld : W.journal, trip.dep, "journal"); trip = null; }
      legs.forEach(function (l) {
        var gap = trip && trip.arr != null && l.dep != null ? l.dep - trip.arr : null;
        if (trip && norm(trip.a) === norm(l.b) && gap != null && gap >= 0 && gap <= 90 && norm(l.a) !== norm(trip.b)) { trip.a = l.a; trip.arr = l.arr; }
        else { flush(); trip = { b: l.b, a: l.a, dep: l.dep, arr: l.arr, age: l.age }; }
      });
      flush();
    });
    // 2. Planer — ile razy szukana trasa (godziny, o których szukałeś)
    (data.freq || []).forEach(function (e) {
      var q = e && e.q; if (!q || !q.from || !q.to || (q.via && q.via.length)) return;
      var times = (e.times || []).map(hm).filter(function (x) { return x != null; });
      for (var i = 0; i < (e.n || 1); i++) add(q.from, q.to, W.search, i < times.length ? times[i] : null, "search", { fromId: e.fromId, toId: e.toId, gzm: q.gzm });
    });
    // 3. ☆ zapisane trasy planera
    (data.pinned || []).forEach(function (e) {
      var q = e && e.q; if (!q || !q.from || !q.to || (q.via && q.via.length)) return;
      add(q.from, q.to, W.pinned, q.arrive ? null : hm(q.time), "pinned", { fromId: e.fromId, toId: e.toId, gzm: q.gzm });
    });
    // 4. Pilnowane
    (data.guards || []).forEach(function (c) {
      if (!c || !c.legs || !c.legs.length || /^plan:/.test(c.id || "")) return;
      var l0 = c.legs[0], ln = c.legs[c.legs.length - 1];
      add(l0.board && l0.board.stationName, ln.alight && ln.alight.stationName, W.guard, hm(l0.board && l0.board.time), "guard",
        { fromId: l0.board && l0.board.stationId, toId: ln.alight && ln.alight.stationId });
    });
    return routes;
  }

  // ile minut do najbliższej „zwykłej” godziny tego kierunku (do 30 min po niej jeszcze liczy się jako teraz)
  function nextDelta(times, now) {
    var best = Infinity;
    times.forEach(function (t) { var d = t - now; if (d < -30) d += DAY; if (d < best) best = d; });
    return best;
  }
  // typowa godzina: mediana godzin w promieniu 90 min od najbliższej
  function typical(times, now) {
    if (!times.length) return null;
    var d = nextDelta(times, now); if (d === Infinity) return null;
    var c = now + d, near = times.filter(function (t) { var x = Math.abs(t - (c % DAY)); return Math.min(x, DAY - x) <= 90; }).sort(function (a, b) { return a - b; });
    return near.length ? near[Math.floor((near.length - 1) / 2)] : null;
  }

  // Pary stacji (w obie strony razem), najczęstsze pierwsze.
  function pairsOf(routes) {
    var pairs = {};
    Object.keys(routes).forEach(function (k) {
      var r = routes[k], p = pairKey(r.from, r.to);
      (pairs[p] = pairs[p] || { k: p, score: 0, dirs: [] }).score += r.score; pairs[p].dirs.push(r);
    });
    return Object.keys(pairs).map(function (p) { return pairs[p]; }).sort(function (a, b) { return b.score - a.score; });
  }
  function pairKey(a, b) { return [norm(a), norm(b)].sort().join("|"); }
  // Kierunek, który pasuje do tej pory dnia (rano tam, po południu z powrotem).
  function orient(best, now) {
    var dirs = best.dirs.slice().sort(function (a, b) {
      var da = nextDelta(a.times, now), db = nextDelta(b.times, now);
      if (da !== db) return da - db;
      return b.score - a.score;
    });
    var r = dirs[0], back = dirs[1] || null;
    return {
      k: best.k, from: r.from, to: r.to, fromId: r.fromId, toId: r.toId, gzm: r.gzm && !(back && !back.gzm) ? r.gzm : false,
      typical: typical(r.times, now), delta: nextDelta(r.times, now), score: best.score, src: r.src,
      back: back ? { from: back.from, to: back.to, fromId: back.fromId, toId: back.toId, typical: typical(back.times, now), delta: nextDelta(back.times, now), src: back.src }
                 : { from: r.to, to: r.from, fromId: r.toId, toId: r.fromId, typical: null, delta: Infinity, src: {} }
    };
  }
  // TODO 390 (31.12): podpowiedzi usunięte przez pasażera (profil: tpHidden) — nie ma ich na liście ani w automatycznej karcie
  var HID_KEY = "tpHidden";
  function shown(pairs, data) { var h = data.hidden || []; return pairs.filter(function (p) { return h.indexOf(p.k) < 0; }); }
  // opts.pair — konkretna para (ulubiona), bez progu „dość danych”
  function pick(data, opts) {
    opts = opts || {};
    var now = opts.now != null ? opts.now : nowMin(), pairs = pairsOf(collect(data, opts));
    if (opts.pair) { var f = pairs.filter(function (p) { return p.k === opts.pair; })[0]; return f ? orient(f, now) : null; }
    var best = shown(pairs, data)[0];
    if (!best || best.score < MIN_SCORE) return null;
    return orient(best, now);
  }
  // Podpowiedzi do wyboru ulubionych: najczęstsze pary (od 1 punktu)
  function candidates(data, opts) {
    var now = (opts && opts.now != null) ? opts.now : nowMin();
    return shown(pairsOf(collect(data, opts || {})), data).slice(0, 8).map(function (p) { return orient(p, now); });
  }

  // ===== Ulubione = ☆ zapisane trasy planera (planerMojeTrasy, synchronizowane z profilem jako plannerRoutes) =====
  var PIN_KEY = "planerMojeTrasy";
  function favs(pinned) {
    var seen = {}, out = [];
    (pinned || read(PIN_KEY, [])).forEach(function (e) {
      var q = e && e.q; if (!q || !q.from || !q.to || (q.via && q.via.length)) return;
      var k = pairKey(q.from, q.to); if (seen[k]) return; seen[k] = 1;
      out.push({ k: k, from: q.from, to: q.to, fromId: e.fromId || "", toId: e.toId || "", gzm: !!q.gzm });
    });
    return out;
  }
  function setFav(r, want) {
    var list = read(PIN_KEY, []), k = pairKey(r.from, r.to);
    if (!Array.isArray(list)) list = [];
    var isPair = function (e) { return e && e.q && !(e.q.via && e.q.via.length) && pairKey(e.q.from, e.q.to) === k; };
    if (want) { if (!list.some(isPair)) list.push({ k: (r.gzm ? "g|" : "p|") + [r.from, r.to, ""].join("|").toLowerCase(), q: { from: r.from, to: r.to, via: [] }, fromId: r.fromId || "", toId: r.toId || "", at: new Date().toISOString() }); }
    else list = list.filter(function (e) { return !isPair(e); });
    try { localStorage.setItem(PIN_KEY, JSON.stringify(list)); } catch (e) {}
    try { if (window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()) ProfileSync.push({ plannerRoutes: list }); } catch (e) {}
    return list;
  }
  // zmiana JEDNEJ pozycji na świeżej liście z profilu (inne urządzenie mogło coś ukryć); want=null → przywróć wszystkie
  function setHidden(k, want) {
    var token = window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken();
    function apply(base) {
      var list = want === null ? [] : (Array.isArray(base) ? base : []).filter(function (x) { return x !== k; });
      if (want) list.push(k);
      list = list.slice(-100);
      try { localStorage.setItem(HID_KEY, JSON.stringify(list)); } catch (e) {}
      return list;
    }
    var before = read(HID_KEY, []); apply(before);
    if (!token) return;
    ProfileSync.pull().catch(function () { return null; }).then(function (p) {
      ProfileSync.push({ tpHidden: apply(p && Array.isArray(p.tpHidden) ? p.tpHidden : before) });
    });
  }
  // Co pokazać: wybrana ręcznie (chip) → ulubiona, której godzina wypada najbliżej → automatycznie najczęstsza
  function choose(data, sel, opts) {
    opts = opts || {};
    var fv = favs(data.pinned), list = fv.map(function (f) {
      return pick(data, { pair: f.k, now: opts.now, today: opts.today }) || orient({ k: f.k, score: 0, dirs: [{ from: f.from, to: f.to, fromId: f.fromId, toId: f.toId, gzm: f.gzm, times: [], src: { pinned: 1 }, score: 0 }] }, opts.now != null ? opts.now : nowMin());
    });
    var auto = pick(data, opts), cur = null;
    if (sel) cur = list.filter(function (r) { return r.k === sel; })[0] || (auto && auto.k === sel ? auto : null);
    if (!cur && list.length) cur = list.slice().sort(function (a, b) { return a.delta - b.delta; })[0];
    if (!cur) cur = auto;
    return { cur: cur, favs: list, auto: auto };
  }

  function gather() {
    return { journal: read("dziennikPodrozy", []), freq: read("planerCzesteTrasy", []), pinned: read("planerMojeTrasy", []), guards: read("guardedConnectionsV1", []), hidden: read(HID_KEY, []) };
  }

  // ===== Karta =====
  var CSS = ".tp-jade{display:flex;align-items:center;gap:8px;min-height:40px;box-sizing:border-box;border-radius:20px;border:1px solid #2b6cb0;background:#0b57d0;color:#fff;font:14px Arial,sans-serif;padding:0 14px;margin:0 0 12px;text-decoration:none}.tp-jade span{margin-left:auto;font-size:12.5px;color:#dbeafe}" +
    ".tp-card{background:linear-gradient(180deg,#1f2d3d,#1b2633);border:1px solid #3b5573;border-radius:14px;padding:11px 12px 10px;margin:0 0 12px;color:#fff;font-family:Arial,sans-serif}" +
    ".tp-hd{display:flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:#ffcc00;text-transform:uppercase;letter-spacing:.04em}.tp-hd span{flex:1}" +
    ".tp-hd button{background:none;border:0;color:#8fc3ff;font:600 12px Arial,sans-serif;cursor:pointer;padding:4px 5px;text-transform:none;letter-spacing:0}" +
    ".tp-why{font-size:12.5px;color:#b8c6d6;margin:6px 0 2px;line-height:1.35}" +
    ".tp-chips{display:flex;gap:6px;overflow-x:auto;margin:8px 0 2px;padding-bottom:2px;scrollbar-width:none}.tp-chips::-webkit-scrollbar{display:none}" +
    ".tp-chips button{flex:none;max-width:72%;min-height:32px;border-radius:16px;border:1px solid #34495e;background:#22313f;color:#d8e2ee;font:700 12.5px Arial,sans-serif;padding:0 11px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".tp-chips button[aria-pressed=true]{background:#ffcc00;border-color:#ffcc00;color:#101820}" +
    "@media (hover:hover) and (pointer:fine){.tp-chips{flex-wrap:wrap;overflow:visible}.tp-chips button{max-width:100%}}" +   /* 22.12 notatka g7j4r4: na komputerze pigułek nie dało się przesunąć — zawijamy */
    ".tp-rt{font-size:17px;font-weight:800;margin:6px 0 1px;line-height:1.25}.tp-us{font-size:12.5px;color:#b8c6d6}" +
    ".tp-list{margin:8px 0 4px}.tp-st{font-size:13px;color:#b8c6d6;padding:6px 0}" +
    ".tp-it{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid #2c3e52}.tp-it:first-child{border-top:0}" +
    ".tp-it .t{flex:1;min-width:0}.tp-it b{font-size:16px}.tp-it .s{display:block;font-size:12.5px;color:#b8c6d6;line-height:1.3}" +
    ".tp-it .t[role=button]{cursor:pointer}.tp-it .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.tp-det{margin:5px 0 2px;padding-left:9px;border-left:2px solid #3b5573;font-size:13px;line-height:1.4}.tp-det div+div{margin-top:5px}.tp-det small{display:block;color:#b8c6d6;font-size:12.5px}" +
    ".tp-it .ld{font-style:normal;font-size:13px;font-weight:800;margin-left:3px}.tp-it .lv{display:block;font-size:12.5px;font-weight:700;line-height:1.3}" +
    ".tp-tag{color:#4ade80}.tp-tag.sched{color:#b8c6d6}.tp-tag.warn{color:#fbbf24}.tp-tag.bad{color:#f87171}" +
    ".tp-g{min-height:36px;border-radius:18px;border:1px solid #2b6cb0;background:#0b57d0;color:#fff;font:800 13px Arial,sans-serif;padding:0 11px;cursor:pointer;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center}" +
    ".tp-g.done{background:#12352b;border-color:#1f6b4f;color:#34d399}" +
    ".tp-act{display:flex;gap:8px;margin-top:6px}.tp-act a,.tp-act button{flex:1;min-height:38px;border-radius:19px;border:1px solid #34495e;background:#22313f;color:#d8e2ee;font:700 13px Arial,sans-serif;cursor:pointer;text-decoration:none;display:flex;align-items:center;justify-content:center}" +
    ".tp-ed h3{font-size:12px;color:#b8c6d6;text-transform:uppercase;letter-spacing:.04em;margin:12px 0 4px}" +
    ".tp-row{display:flex;align-items:center;gap:8px;width:100%;min-height:42px;background:none;border:0;border-top:1px solid #2c3e52;color:#fff;font:600 14px Arial,sans-serif;text-align:left;cursor:pointer;padding:4px 0}" +
    ".tp-row i{font-style:normal;font-size:19px;width:26px;text-align:center;color:#ffcc00}.tp-row span{flex:1;min-width:0}.tp-row small{display:block;color:#b8c6d6;font-weight:400;font-size:12px;margin-top:1px}.tp-row em{font-style:normal;color:#8fc3ff;font-size:12.5px;font-weight:600}" +
    ".tp-add{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px}.tp-add input{min-height:42px;border-radius:10px;border:1px solid #34495e;background:#101820;color:#fff;font-size:16px;padding:0 10px;min-width:0}" +
    ".tp-add button{grid-column:1/3;min-height:40px;border-radius:20px;border:1px solid #2b6cb0;background:#0b57d0;color:#fff;font:800 13.5px Arial,sans-serif;cursor:pointer}" +
    ".tp-x{background:none;border:0;color:#8fc3ff;font:600 12.5px Arial,sans-serif;cursor:pointer;min-height:40px;padding:0 4px;flex:none}" +
    ".tp-note{font-size:12px;color:#b8c6d6;margin-top:6px;line-height:1.35}";

  var state = { pick: null, sel: null, rev: false, why: false, edit: false, more: false, next: false, open: {} };
  try { state.sel = sessionStorage.getItem("tpSel") || null; } catch (e) {}

  function refresh() { state.pick = choose(gather(), state.sel); state.rev = false; reset(); }
  function reset() { state.more = false; state.next = false; state.open = {}; }
  function cur() { var r = state.pick && state.pick.cur; if (!r) return null; return state.rev ? r.back : r; }
  function plannerUrl(c, w) {
    var p = new URLSearchParams({ from: c.from, to: c.to, date: w && w.next ? w.date : today(), auto: "1" });
    if (c.fromId) p.set("fromId", c.fromId); if (c.toId) p.set("toId", c.toId); if (w && w.next) p.set("time", w.time);
    return "/planer/?" + p.toString();
  }
  function srcText(src) {
    var parts = [];
    if (src.journal) parts.push(T("srcJournal", "przejazdy w Dzienniczku") + " ×" + src.journal);
    if (src.search) parts.push(T("srcSearch", "wyszukania w planerze") + " ×" + src.search);
    if (src.pinned) parts.push(T("srcPinned", "★ ulubione"));
    if (src.guard) parts.push(T("srcGuard", "pilnowane") + " ×" + src.guard);
    return parts.join(" · ");
  }
  function pairLabel(r) { return r.from + " ⇄ " + r.to; }

  function render(card) {
    stopLive();
    if (state.edit) return renderEdit(card);
    var c = cur(), P = state.pick;
    if (!c) { renderEmpty(card); return; }
    var fav = P.favs.some(function (f) { return f.k === P.cur.k; });
    var h = '<div class="tp-hd"><span>⭐ ' + esc(T("title", "Twoje połączenie")) + '</span><button type="button" data-tp="why">' + esc(T("whyBtn", "skąd to wiem?")) + '</button><button type="button" data-tp="edit">✏️ ' + esc(T("choose", "wybierz")) + "</button></div>";
    if (state.why) h += '<div class="tp-why">' + esc(fav ? T("whyFav", "To jedno z Twoich ulubionych połączeń (✏️ wybierz). Rano pokazuję kierunek „tam”, później „z powrotem”, wg godzin, o których zwykle jedziesz.")
      : T("why", "Liczę to z tego, czym jeździsz i co szukasz — nic nie trzeba wpisywać. Rano pokazuję kierunek „tam”, później „z powrotem”, wg godzin, o których zwykle jedziesz. W ✏️ wybierz ustawisz swoje ulubione.")) +
      (srcText(c.src) ? "<br>" + esc(srcText(c.src)) : "") + "</div>";
    var chips = P.favs.slice();
    if (P.auto && !chips.some(function (f) { return f.k === P.auto.k; }) && chips.length) chips.push(P.auto);
    if (chips.length > 1) h += '<div class="tp-chips" role="group">' + chips.map(function (r) {
      return '<button type="button" data-tp="sel" data-k="' + esc(r.k) + '" aria-pressed="' + (r.k === P.cur.k) + '">' + (P.favs.indexOf(r) >= 0 ? "★ " : "") + esc(pairLabel(r)) + "</button>";
    }).join("") + "</div>";
    h += '<div class="tp-rt">' + esc(c.from) + " → " + esc(c.to) + "</div>";
    var wn = when(c);
    h += '<div class="tp-us">' + (wn.next ? "<b style=\"color:#ffcc00\">" + esc(T("tomorrow", "jutro")) + "</b> · " : "") + (c.typical != null ? esc(T("usually", "zwykle ok. {t}").replace("{t}", fmt(c.typical))) + " · " : "") + '<span id="tpMode">' + esc(wn.next ? T("bySchedule2", "wg rozkładu") : T("bySchedule", "najbliższe odjazdy wg rozkładu")) + "</span></div>";
    h += '<div class="tp-list" id="tpList"><div class="tp-st">' + esc(T("loading", "Szukam najbliższych odjazdów…")) + "</div></div>";
    h += '<div class="tp-act"><button type="button" data-tp="rev">⇄ ' + esc(state.rev ? T("there", "Tam") : T("back", "Powrót")) + '</button><button type="button" data-tp="more" aria-expanded="' + state.more + '">' + esc(state.more ? T("less", "▴ Mniej odjazdów") : T("moreHere", "▾ Więcej odjazdów")) + "</button></div>";
    card.innerHTML = h;
    load(card, c);
  }
  function renderEmpty(card) {
    if (window.N329 && N329()) {   // TODO 329 (profil autora)
      var none = window.I18n && I18n.t("common.moje.favNone"); if (!none || none === "common.moje.favNone") none = "Ulubione: nie wybrane";
      card.innerHTML = '<div class="tp-hd"><span>⭐ ' + esc(none) + '</span><button type="button" data-tp="edit">✏️ ' + esc(T("choose", "wybierz")) + "</button></div>";
      return;
    }
    card.innerHTML = '<div class="tp-hd"><span>⭐ ' + esc(T("title", "Twoje połączenie")) + '</span><button type="button" data-tp="edit">✏️ ' + esc(T("choose", "wybierz")) + "</button></div>" +
      '<div class="tp-note">' + esc(T("empty", "Wybierz swoje ulubione połączenie — pokażę tu najbliższe odjazdy z opóźnieniami na żywo.")) + "</div>";
  }
  function stationNames() {
    var seen = {}, out = [];
    function add(n) { if (n && !seen[norm(n)]) { seen[norm(n)] = 1; out.push(n); } }
    read("plkFavoriteStations", []).forEach(function (x) { add(typeof x === "string" ? x : x && (x.name || x.stationName)); });
    var d = gather();
    (d.journal || []).forEach(function (e) { add(e.boardStation); add(e.alightStation); });
    (d.freq || []).concat(d.pinned || []).forEach(function (e) { if (e && e.q) { add(e.q.from); add(e.q.to); } });
    read("plkStationHistory", []).forEach(function (x) { add(typeof x === "string" ? x : x && (x.name || x.stationName)); });
    return out.slice(0, 60);
  }
  function renderEdit(card) {
    var d = gather(), fv = favs(d.pinned), cand = candidates(d).filter(function (c) { return !fv.some(function (f) { return f.k === c.k; }); });
    var h = '<div class="tp-hd"><span>⭐ ' + esc(T("favTitle", "Ulubione połączenia")) + '</span><button type="button" data-tp="done">' + esc(T("done", "Gotowe")) + "</button></div><div class=\"tp-ed\">";
    h += "<h3>" + esc(T("yourFavs", "Twoje ulubione")) + "</h3>";
    h += fv.length ? fv.map(function (f) { return '<button type="button" class="tp-row" data-tp="unfav" data-k="' + esc(f.k) + '"><i>★</i><span>' + esc(pairLabel(f)) + "</span><em>" + esc(T("remove", "usuń")) + "</em></button>"; }).join("")
      : '<div class="tp-note">' + esc(T("noFavs", "Jeszcze żadnych — stuknij ☆ niżej albo dodaj własne.")) + "</div>";
    if (cand.length) {
      h += "<h3>" + esc(T("suggest", "Podpowiedzi — czym jeździsz")) + "</h3>";
      h += cand.map(function (c, i) { return '<div style="display:flex;align-items:center;gap:6px"><button type="button" class="tp-row" data-tp="fav" data-i="' + i + '"><i style="color:#7f93a8">☆</i><span>' + esc(pairLabel(c)) + "<small>" + esc(srcText(c.src)) + '</small></span></button><button type="button" class="tp-x" data-tp="hide" data-i="' + i + '" aria-label="' + esc(T("remove", "usuń") + " " + pairLabel(c)) + '">' + esc(T("remove", "usuń")) + "</button></div>"; }).join("");
    }
    if ((d.hidden || []).length) h += '<button type="button" class="tp-x" data-tp="unhide">↩ ' + esc(T("restoreHidden", "Przywróć usunięte podpowiedzi")) + " (" + d.hidden.length + ")</button>";
    h += "<h3>" + esc(T("addOwn", "Dodaj inne połączenie")) + '</h3><datalist id="tpSt">' + stationNames().map(function (n) { return '<option value="' + esc(n) + '">'; }).join("") + "</datalist>" +
      '<form class="tp-add" data-tp-form="1"><input id="tpFrom" list="tpSt" placeholder="' + esc(T("from", "Skąd")) + '" autocomplete="off" required><input id="tpTo" list="tpSt" placeholder="' + esc(T("to", "Dokąd")) + '" autocomplete="off" required><button type="submit">☆ ' + esc(T("addBtn", "Dodaj do ulubionych")) + "</button></form>" +
      '<div class="tp-note">' + esc(T("editNote", "Ulubione to te same trasy co „☆ zapisz trasę” w planerze — z profilem są na wszystkich Twoich urządzeniach. Kierunek (tam / z powrotem) dobieram sam wg pory dnia.")) + "</div></div>";
    card.innerHTML = h;
    card._cand = cand;
  }

  // Kiedy szukać: zwykle od teraz; gdy Twoja zwykła godzina tego kierunku wypada dopiero jutro (np. wieczorem kierunek „tam” na rano)
  // — jutro od ok. 30 min przed nią (wtedy wg rozkładu, bez danych na żywo).
  function tomorrow() { var d = new Date(today() + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
  // ⇄ przełączone ręcznie = chcesz jechać teraz → zawsze od teraz
  function when(c, now, manual) {
    if (manual === undefined) manual = state.rev;
    now = now != null ? now : nowMin();
    if (state.next) return { date: tomorrow(), time: fmt(c.typical != null ? Math.max(0, c.typical - 30) : 1), next: true };   // dziś już nic nie jedzie
    if (!manual && now >= EVENING && c.typical != null && isFinite(c.delta) && now + c.delta >= DAY) return { date: tomorrow(), time: fmt(Math.max(0, c.typical - 30)), next: true };
    return { date: today(), time: fmt(Math.max(0, now - 2)), next: false };
  }
  var memo = {};
  function fetchPlan(c) {
    var now = nowMin(), w = when(c, now), date = w.date, time = w.time;
    var key = norm(c.from) + ">" + norm(c.to) + "|" + date + "|" + (w.next ? time : Math.floor(now / 5)) + (state.more ? "|m" : "");
    if (memo[key]) return memo[key];
    try { var ss = JSON.parse(sessionStorage.getItem("tpPlan") || "null"); if (ss && ss.key === key) return (memo[key] = Promise.resolve(ss.res)); } catch (e) {}   // przełączanie zakładek Moje bez nowego zapytania
    var p = new URLSearchParams({ from: c.from, to: c.to, date: date, time: time, live: "0", maxResults: state.more ? "8" : "4" }), max = state.more ? 8 : 3;
    if (c.fromId) p.set("fromId", c.fromId); if (c.toId) p.set("toId", c.toId);
    return (memo[key] = fetch("/api/planner?" + p.toString()).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (d) { var res = { date: date, list: (d && d.itineraries || []).slice(0, max) }; try { sessionStorage.setItem("tpPlan", JSON.stringify({ key: key, res: res })); } catch (e) {} return res; })
      .catch(function (e) { delete memo[key]; throw e; }));
  }

  function schedOn() { return true; }   // 374: dla wszystkich od 31.12
  function itLine(it) {
    var trains = (it.legs || []).map(function (l) { return [l.train && l.train.category, l.train && l.train.number].filter(Boolean).join(" ") || (l.bus ? "🚌" : ""); }).filter(Boolean).join(" → ");
    var tr = it.transfers || [], via = "", tag = "";
    if (tr.length) {
      via = " · " + T("via", "przez {st}").replace("{st}", tr.map(function (t) { return t.stationName; }).join(", "));
      var n = tr[0].bufferMinutes;
      if (tr.length === 1 && n != null) {
        var sch = schedOn();   // TODO 374: zapas z rozkładu ma wyglądać inaczej niż sprawdzony na żywo
        tag = '<span class="sp"> · <span class="tp-tag' + (n < 3 ? " bad" : n < 5 ? " warn" : sch ? " sched" : "") + '">' + esc((sch ? T("spareSched", "{n} min zapasu wg rozkładu") : T("spare", "{n} min zapasu")).replace("{n}", n)) + "</span></span>";
      }
    } else via = " · " + T("direct", "bez przesiadek");
    return esc(trains + via) + tag;
  }

  function load(card, c) {
    var box = card.querySelector("#tpList"); if (!box) return;
    kindOf(c).then(function (kind) { return kind === "rail" ? fetchPlan(c) : kind === "bus" ? busPlan(c) : null; }).then(function (res) {
      if (cur() !== c || !box.isConnected) return;
      if (!res || res.noDirect) {   // adres albo trasa z przesiadką między autobusami — to umie tylko planer
        box.innerHTML = '<div class="tp-st">' + esc(res ? T("noDirect", "Nie ma bezpośredniej linii — potrzebna przesiadka.") : T("gzm2", "Trasę od adresu albo z przesiadkami w komunikacji miejskiej liczy planer.")) + ' <a href="' + esc(plannerUrl(c, when(c))) + '" style="color:#8fc3ff">🔍 ' + esc(T("inPlanner", "Szukaj w planerze")) + "</a></div>";
        var mb = card.querySelector('[data-tp="more"]'); if (mb) mb.hidden = true;
        return;
      }
      if (!res.list.length && res.date === today()) { state.next = true; render(card); return; }   // od razu jutrzejsze, bez odsyłania do planera
      if (!res.list.length) { box.innerHTML = '<div class="tp-st">' + esc(T("noneT", "Nie znalazłem połączeń.")) + "</div>"; return; }
      box.innerHTML = res.list.map(function (it, i) {
        return '<div class="tp-it" data-i="' + i + '"><div class="t" role="button" tabindex="0" data-tp="det" aria-expanded="false"><b><span data-l="dep">' + esc(it.departureTime) + '</span> → <span data-l="arr">' + esc(it.arrivalTime) + '</span></b><span class="s">' + (it.busT ? busLine(it) : itLine(it)) + '</span><span class="lv"></span><div class="tp-det" hidden></div></div><button type="button" class="tp-g" data-tp="guard" data-i="' + i + '">🛡️ ' + esc(T("guard", "Pilnuj")) + "</button></div>";
      }).join("");
      box._res = res; box._ev = {};
      if (onTap() && !res.bus && res.date === today()) { var tm = card.querySelector("#tpMode"); if (tm) tm.textContent = T("tapLive", "stuknij połączenie — sprawdzę opóźnienia"); }
      res.list.forEach(function (it, i) { detail(box, i); });
      markGuarded(box);
      live(box, c);
    }).catch(function () {
      if (!box.isConnected) return;
      box.innerHTML = '<div class="tp-st">' + esc(T("fail", "Nie udało się pobrać odjazdów.")) + ' <button type="button" class="tp-g" data-tp="retry">↻ ' + esc(T("retry", "Spróbuj ponownie")) + "</button></div>";
    });
  }

  // ===== TODO 300: autobusy i tramwaje na miejscu — bezpośrednie kursy między przystankami z rozkładu ZTM GZM
  // (/api/gzm-data/network/<data>.json, ten sam plik co Rozkłady) + /api/gzm-rt. Bez zapytań do PLK.
  function getJson(u, o) { return fetch(u, o).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }); }
  var nets = {}, railP = null;
  function busNet(date) { return nets[date] || (nets[date] = getJson("/api/gzm-data/network/" + date + ".json").catch(function (e) { delete nets[date]; throw e; })); }
  function rails() { return railP || (railP = getJson("/data/stations-geo.json").then(function (j) { var m = {}; j.stations.forEach(function (s) { m[norm(s[1])] = 1; }); return m; }).catch(function (e) { railP = null; throw e; })); }
  // stacje kolejowe → pociągi (także gdy kiedyś szukane z komunikacją miejską); przystanki → autobusy; reszta (adres) → planer
  function kindOf(c) {
    if (c.fromId && c.toId) return Promise.resolve("rail");
    return rails().catch(function () { return {}; }).then(function (m) {
      if (m[norm(c.from)] && m[norm(c.to)]) return "rail";
      return busNet(when(c).date).then(function (n) { var a = norm(c.from), b = norm(c.to), f = 0, g = 0; n.names.forEach(function (x) { x = norm(x); if (x === a) f = 1; if (x === b) g = 1; }); return f && g ? "bus" : c.gzm ? "none" : "rail"; });
    });
  }
  function busRt() { var k = "rt|" + Math.floor(Date.now() / 25000); return memo[k] || (memo[k] = getJson("/api/gzm-rt?fc=1", { cache: "no-store" }).then(function (j) { var t = j && j.ok && j.trips || {}, f = j && j.fc || {}; Object.keys(f).forEach(function (k) { if (!t[k]) t[k] = [null, f[k][0], null, null, null, "fc"]; }); return t; }).catch(function () { return {}; })); }
  function busDeps(n, from, to) {   // wszystkie bezpośrednie kursy dnia: [{ m, a, pi, i, j, t0, tid }]
    var A = norm(from), B = norm(to), is = n.names.map(norm), out = [], pats = {};
    n.pats.forEach(function (p, pi) {
      var st = p[1], i = -1, j = -1, k;
      for (k = 0; k < st.length; k++) { var nm = is[n.stops[st[k]][0]]; if (nm === A && j < 0) i = k; else if (nm === B && i >= 0 && j < 0) j = k; }
      if (i >= 0 && j > i) pats[pi] = [i, j];
    });
    n.trips.forEach(function (x) { var q = pats[x[0]]; if (!q) return; var off = n.pats[x[0]][2]; out.push({ m: x[1] + off[2 * q[0] + 1], a: x[1] + off[2 * q[1]], pi: x[0], i: q[0], j: q[1], t0: x[1], tid: x[2] }); });
    return out.sort(function (x, y) { return x.m - y.m || x.a - y.a; });
  }
  function busPlan(c) {
    var w = when(c), from = hm(w.time);
    return Promise.all([busNet(w.date), w.next ? {} : busRt()]).then(function (r) {
      var n = r[0], rt = r[1], all = busDeps(n, c.from, c.to), now = nowMin();
      if (!all.length) return { noDirect: true };
      var list = all.filter(function (x) { var l = rt[x.tid], d = l && l[1] !== "X" ? Math.round((l[1] || 0) / 60) : 0; return w.next ? x.m >= from : x.m + Math.max(0, d) >= now; }).slice(0, state.more ? 8 : 3);
      return { date: w.date, bus: true, net: n, list: list.map(function (x) {
        var p = n.pats[x.pi], ln = n.lines[p[0]], kind = ln[1] === 0 ? "tram" : ln[1] === 11 ? "trolley" : "bus", ic = { bus: "🚌", tram: "🚋", trolley: "🚎" }[kind];
        var pt = function (k, m) { var s = n.stops[p[1][k]]; return { stationName: n.names[s[0]], time: fmt(m), code: String(s[3] || ""), lat: s[1], lon: s[2] }; };
        var leg = { mode: "gzm", trip: x.tid, kind: kind, train: { category: ic, number: ln[0], name: "→ " + ln[2] }, board: pt(x.i, x.m), alight: pt(x.j, x.a), walkBefore: null };
        return { departureTime: fmt(x.m), arrivalTime: fmt(x.a), busT: x, legs: [], conn: { date: w.date, from: leg.board.stationName, to: leg.alight.stationName, legs: [leg], source: "multimodal" } };
      }) };
    });
  }
  function stand(code) { var c = String(code || ""), m = /^[a-z]{3}_/.test(c) ? null : /(\d{2})([a-z]*)$/i.exec(c); var v = m && +m[1] ? (+m[1]) + m[2] : "", s = "st. {n}"; try { var q = window.I18n && I18n.t ? I18n.t("gzm.stand") : ""; if (q && q !== "gzm.stand") s = q; } catch (e) {} return v ? " · " + s.replace("{n}", v) : ""; }   // jak standTxt w guard-view.js
  function busLine(it) { var l = it.conn.legs[0]; return "<b style=\"font-size:13.5px;color:#fff\">" + esc(l.train.category + " " + l.train.number) + "</b> " + esc(l.train.name + stand(l.board.code)); }
  function connOf(it, date) { return it.conn ? Object.assign({ id: GuardCore.connectionId(date, it.conn.legs), createdAt: new Date().toISOString() }, it.conn) : GuardCore.fromItinerary(it, { date: date }); }
  function fcTxt() { try { var v = window.I18n && I18n.t ? I18n.t("gzm.fcShort") : null; if (v && v !== "gzm.fcShort") return v; } catch (e) {} return "prognoza — autobus kończy poprzedni kurs"; }
  function liveBus(box, c) {
    busRt().then(function (rt) {
      if (!box.isConnected || cur() !== c) return;
      var n = box._res.net, any = false, gone = false, now = nowMin();
      box._res.list.forEach(function (it, i) {
        var x = it.busT, l = rt[x.tid], row = box.querySelector('.tp-it[data-i="' + i + '"]'), ev = null; if (!row) return;
        if (l) {
          any = true; ev = { x: l[1] === "X", d: l[1] === "X" ? null : Math.round((l[1] || 0) / 60), near: "", fc: l[5] === "fc" ? fcTxt() : "" };   // TODO 304: autobus kończy jeszcze poprzedni kurs
          if (l[2] != null) { var bd = 1e9, nm = ""; n.pats[x.pi][1].forEach(function (s) { var q = n.stops[s], d2 = Math.pow(q[1] - l[2], 2) + Math.pow((q[2] - l[3]) * 0.64, 2); if (d2 < bd) { bd = d2; nm = n.names[q[0]]; } }); ev.near = T("near", "w pobliżu: {st}").replace("{st}", nm) + (l[4] ? " · " + T("ago", "{n} min temu").replace("{n}", Math.max(0, Math.round((Date.now() / 1000 - l[4]) / 60))) : ""); }
        }
        if (x.m + Math.max(0, ev && ev.d || 0) < now) gone = true;
        box._ev[i] = ev;
        row.querySelector('[data-l="dep"]').innerHTML = timeHtml(it.departureTime, ev && ev.d); row.querySelector('[data-l="arr"]').innerHTML = timeHtml(it.arrivalTime, ev && ev.d);
        var lv = row.querySelector(".lv"); lv.textContent = ev ? ev.x ? "⚫ " + T("cancelled", "odwołany") : ev.fc ? "⏳ " + ev.fc : ev.near ? "📍 " + ev.near : "" : ""; lv.style.color = ev && ev.x ? "#f87171" : "#b8c6d6";
        detail(box, i);
      });
      var m = document.getElementById("tpMode"); if (m) m.textContent = any ? T("live", "na żywo · {t}").replace("{t}", fmt(now)) : T("bySchedule", "najbliższe odjazdy wg rozkładu");
      stopLive();
      liveTimer = setTimeout(function tick() {
        if (!box.isConnected || cur() !== c) return;
        if (document.hidden) { liveTimer = setTimeout(tick, 30000); return; }
        if (gone) { var cd = box.closest(".tp-card"); if (cd) load(cd, c); return; }   // odjechał → dochodzi następny kurs
        live(box, c);
      }, 30000);
    });
  }

  // ===== Opóźnienia na żywo — jak w planerze i Pilnowanych: bieg pociągu (/api/train-details, pamięć brzegowa ~1 min)
  // + GuardCore.evaluate. Tylko połączenia z odjazdem do 3 h naprzód; odświeżanie co 60 s, gdy karta widoczna.
  var liveTimer = null, LIVE_AHEAD = 180;
  function stopLive() { if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; } }
  // slow: dalsze odjazdy z „Więcej odjazdów” — nowe dane co 3 min zamiast co minutę (limit zapytań PLK)
  function details(l, date, slow) {
    var k = l.scheduleId + "|" + l.orderId + "|" + date + "|" + (slow ? "s" + Math.floor(Date.now() / 180000) : Math.floor(Date.now() / 60000));
    if (memo[k]) return memo[k];
    var p = new URLSearchParams({ scheduleId: l.scheduleId || "", orderId: l.orderId || "", operatingDate: date, train: (l.train && l.train.number) || "", station: (l.board && l.board.stationName) || "" });
    return (memo[k] = fetch("/api/train-details?" + p.toString()).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }));
  }
  // TODO 300: kolor godziny = punktualność (zielony / żółty od 3 min / czerwony od 10), spóźnienie tylko jako (+N); bez danych na żywo — biały
  function timeHtml(t, d) {
    if (d == null) return esc(t);
    return '<span style="color:' + (d >= 10 ? "#f87171" : d >= 3 ? "#fbbf24" : "#4ade80") + '">' + esc(t) + (d > 0 ? '<i class="ld">(+' + d + ")</i>" : '<i class="sr"> ' + esc(T("onTime", "planowo")) + "</i>") + "</span>";
  }
  // pociąg, który jeszcze nie wyjechał: prognoza „0 min” to nie potwierdzona punktualność → biała godzina; prognozowane spóźnienie pokazujemy
  function sure(x, d) { return x.started || d > 0 ? d : null; }
  function dDep(x) { return x && !x.noData && !x.cancelled && known(x.depSource) ? sure(x, x.delayDep || 0) : null; }
  function dArr(x) { return x && !x.noData && !x.cancelled && known(x.arrSource) ? sure(x, x.delayArr || 0) : null; }
  // Stuknięcie w połączenie: sytuacja każdego pociągu na miejscu — skąd, dokąd, peron, gdzie teraz jest
  function detail(box, i) {
    var row = box.querySelector('.tp-it[data-i="' + i + '"]'), it = box._res.list[i], el = row && row.querySelector(".tp-det"); if (!el) return;
    var key = it.departureTime + "|" + it.arrivalTime, open = !!state.open[key], ev = box._ev[i];
    el.hidden = !open; row.querySelector(".t").setAttribute("aria-expanded", open);
    if (!open) return;
    if (it.busT) {
      var L = it.conn.legs[0], bd = ev && ev.d;
      el.innerHTML = "<div>" + timeHtml(it.departureTime, bd) + " " + esc(L.board.stationName + stand(L.board.code)) + "<br>" + timeHtml(it.arrivalTime, bd) + " " + esc(L.alight.stationName + stand(L.alight.code)) +
        "<small" + (ev && (ev.x || ev.fc || ev.near) ? "" : ' class="nl312"') + ">" + esc(ev && ev.x ? "⚫ " + T("cancelled", "odwołany") : ev && ev.fc ? "⏳ " + ev.fc : ev && ev.near ? "📍 " + ev.near : T("noLive", "brak danych na żywo — nie wiadomo, czy jest opóźniony")) + "</small></div>";
      return;
    }
    el.innerHTML = (it.legs || []).map(function (l, k) {
      var x = ev && ev.legs[k], pl = function (p) { return p && p !== "-" ? " · " + T("plat", "peron {p}").replace("{p}", p) : ""; };
      var d0 = hm(it.departureTime), wait = !ev && onTap() && box._res.date === today() && d0 != null && d0 - nowMin() <= LIVE_AHEAD;
      var pos = wait ? T("liveWait", "⏳ sprawdzam na żywo…") : !x || x.noData ? T("noLive", "brak danych na żywo — nie wiadomo, czy jest opóźniony") : x.cancelled ? "⚫ " + T("cancelled", "odwołany") : x.posName ? "📍 " + T("pos", "ostatnio: {st}").replace("{st}", x.posName + (x.posTime ? " " + x.posTime : "")) : T("notYet", "jeszcze nie wyjechał");
      return "<div><b style=\"font-size:13px\">" + esc([l.train && l.train.category, l.train && l.train.number].filter(Boolean).join(" ") || "🚌") + "</b><br>" +
        timeHtml(l.board.time, dDep(x)) + " " + esc(l.board.stationName + pl(x && x.platformDep || l.board.platform)) + "<br>" + timeHtml(l.alight.time, dArr(x)) + " " + esc(l.alight.stationName + pl(x && x.platformArr)) + "<small" + (!x || x.noData ? ' class="nl312"' : "") + ">" + esc(pos) + "</small></div>";
    }).join("");
  }
  // po zwinięciu wracamy do godzin z rozkładu — nieodświeżane opóźnienie mogłoby wprowadzać w błąd
  function unlive(box, i) {
    var row = box.querySelector('.tp-it[data-i="' + i + '"]'), it = box._res.list[i]; if (!row) return;
    delete box._ev[i];
    row.querySelector('[data-l="dep"]').textContent = it.departureTime; row.querySelector('[data-l="arr"]').textContent = it.arrivalTime;
    row.querySelector(".lv").textContent = ""; var sp = row.querySelector(".sp"); if (sp) sp.hidden = false;
  }
  function known(src) { return src && src !== "notStarted" && src !== "none"; }
  function patchRow(row, ev, it) {
    if (!row || !ev) return;
    var l0 = ev.legs[0] || {}, ln = ev.legs[ev.legs.length - 1] || {};
    var dep = row.querySelector('[data-l="dep"]'), arr = row.querySelector('[data-l="arr"]'), lv = row.querySelector(".lv");
    if (dep) dep.innerHTML = timeHtml(it.departureTime, dDep(l0));
    if (arr) arr.innerHTML = timeHtml(it.arrivalTime, dArr(ln));
    var msg = "", col = "#b8c6d6";
    if (ev.legs.some(function (x) { return x && !x.noData && x.cancelled; })) { msg = "⚫ " + T("cancelled", "odwołany"); col = "#f87171"; }
    else {
      var t = ev.transfers && ev.transfers[ev.worst >= 0 ? ev.worst : 0];
      if (t && typeof t.slack === "number" && t.status !== "nodata") {
        var n = t.slack - (t.need || 0);
        if (t.status === "broken") { msg = "🔴 " + T("xBroken", "{st}: przesiadka zagrożona — brakuje {n} min").replace("{st}", t.station || "").replace("{n}", Math.max(1, -n)); col = "#f87171"; }
        else if (t.status === "risk") { msg = "🟡 " + T("xRisk", "{st}: przesiadka na styk ({n} min)").replace("{st}", t.station || "").replace("{n}", Math.max(0, n)); col = "#fbbf24"; }
        else { msg = "🟢 " + T("xOk", "{st}: przesiadka, {n} min zapasu").replace("{st}", t.station || "").replace("{n}", n); col = "#4ade80"; }
      } else if (l0 && !l0.noData && l0.started && l0.posName) msg = "📍 " + T("pos", "ostatnio: {st}").replace("{st}", l0.posName);
    }
    if (lv) { lv.textContent = msg; lv.style.color = col; }
    var sp = row.querySelector(".sp"); if (sp) sp.hidden = /^[🟢🟡🔴]/u.test(msg);   // zapas na żywo zastępuje zapas z rozkładu
  }
  function live(box, c) {
    var res = box._res; if (!res || !res.list.length || res.date !== today()) return;
    if (res.bus) return liveBus(box, c);
    var now = nowMin(), rows = [];
    res.list.forEach(function (it, i) {
      var d = hm(it.departureTime), a = hm(it.arrivalTime);
      if (d == null || d - now > LIVE_AHEAD || (a != null && !it.arrivalNextDay && a < now - 5)) return;
      if (!(it.legs || []).some(function (l) { return l.scheduleId && l.orderId; })) return;
      if (onTap() && !state.open[it.departureTime + "|" + it.arrivalTime]) return;
      rows.push(i);
    });
    if (!rows.length) return;
    guardLibs().then(function () {
      return Promise.all(rows.map(function (i) {
        var it = res.list[i];
        return Promise.all(it.legs.map(function (l) { return l.scheduleId && l.orderId ? details(l, res.date, i > 2) : Promise.resolve(null); })).then(function (rs) {
          return GuardCore.evaluate(GuardCore.fromItinerary(it, { date: res.date }), rs, { minTransfer: 3, xfer2: true });
        }).catch(function () { return null; });
      }));
    }).then(function (evs) {
      if (!box.isConnected || cur() !== c) return;
      var any = false;
      evs.forEach(function (ev, j) { if (ev) { any = true; box._ev[rows[j]] = ev; patchRow(box.querySelector('.tp-it[data-i="' + rows[j] + '"]'), ev, res.list[rows[j]]); detail(box, rows[j]); } });
      var m = document.getElementById("tpMode");
      if (m && any) m.textContent = T("live", "na żywo · {t}").replace("{t}", fmt(nowMin()));
      stopLive();
      liveTimer = setTimeout(function tick() {
        if (!box.isConnected || cur() !== c) return;
        if (document.hidden) { liveTimer = setTimeout(tick, 60000); return; }
        live(box, c);
      }, 60000);
    }).catch(function () {});
  }

  var gLoad = null;
  function guardLibs() {
    if (window.GuardCore && window.GuardStore) return Promise.resolve();
    return gLoad || (gLoad = ["/guard-core.js", "/guard-store.js"].filter(function (u) { return !(u === "/guard-core.js" && window.GuardCore); }).reduce(function (p, u) {
      return p.then(function () { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); });
    }, Promise.resolve()).catch(function (e) { gLoad = null; throw e; }));
  }
  function guardedLink(btn, id) {
    var a = document.createElement("a"); a.className = "tp-g done"; a.href = "/planer/?gid=" + encodeURIComponent(id) + "#pilnowane"; a.textContent = "🛡️ " + T("guarded", "Pilnowane ›");
    btn.replaceWith(a);
  }
  function markGuarded(box) {
    if (!box._res || !(window.GuardCore && window.GuardStore && GuardStore.all)) return;
    var have = {}; GuardStore.all().forEach(function (g) { have[g.id] = true; });
    box.querySelectorAll('[data-tp="guard"]').forEach(function (b) {
      var it = box._res.list[+b.dataset.i]; if (!it) return;
      var id = connOf(it, box._res.date).id; if (have[id]) guardedLink(b, id);
    });
  }
  function guard(btn) {
    var box = btn.closest("#tpList"), res = box && box._res, it = res && res.list[+btn.dataset.i]; if (!it) return;
    btn.disabled = true;
    guardLibs().then(function () {
      var conn = connOf(it, res.date);
      return GuardStore.add(conn).then(function () { guardedLink(btn, conn.id); });
    }).catch(function () { btn.disabled = false; });
  }

  function setSel(k) { state.sel = k; try { if (k) sessionStorage.setItem("tpSel", k); else sessionStorage.removeItem("tpSel"); } catch (e) {} }
  function onClick(card, e) {
    var b = e.target.closest("[data-tp]"); if (!b) return;
    var a = b.dataset.tp;
    if (a === "why") state.why = !state.why;
    else if (a === "rev") { state.rev = !state.rev; reset(); }
    else if (a === "more") { state.more = !state.more; }
    else if (a === "retry") { /* samo ponowne narysowanie */ }
    else if (a === "det") { var bx = b.closest("#tpList"), di = +b.closest(".tp-it").dataset.i, dit = bx._res.list[di], dk = dit.departureTime + "|" + dit.arrivalTime; state.open[dk] = !state.open[dk]; detail(bx, di); if (onTap() && !bx._res.bus) { if (state.open[dk]) live(bx, cur()); else unlive(bx, di); } return; }
    else if (a === "guard") return guard(b);
    else if (a === "sel") { setSel(b.dataset.k); refresh(); }
    else if (a === "edit") state.edit = true;
    else if (a === "done") { state.edit = false; refresh(); }
    else if (a === "fav") { var c = card._cand && card._cand[+b.dataset.i]; if (c) { setFav(c, true); setSel(c.k); } }
    else if (a === "hide") { var hc = card._cand && card._cand[+b.dataset.i]; if (hc) { setHidden(hc.k, true); if (state.sel === hc.k) setSel(null); } }
    else if (a === "unhide") setHidden(null, null);
    else if (a === "unfav") { var f = favs().filter(function (x) { return x.k === b.dataset.k; })[0]; if (f) setFav(f, false); if (state.sel === b.dataset.k) setSel(null); }
    render(card);
  }
  function onSubmit(card, e) {
    if (!e.target.closest("[data-tp-form]")) return;
    e.preventDefault();
    var f = card.querySelector("#tpFrom"), t = card.querySelector("#tpTo"), a = f && f.value.trim(), z = t && t.value.trim();
    if (!a || !z || norm(a) === norm(z)) return;
    var r = { from: a, to: z, fromId: "", toId: "" };
    setFav(r, true); setSel(pairKey(a, z));
    render(card);
  }

  // TODO 406: noCard — zakładki Pociągi i Przystanki mają tylko „Jadę tym”, bez karty połączenia
  function mount(after, noCard) {
    if (!on() || !after || !after.parentNode) return null;
    if (noCard) {
      unmount();
      if (!document.getElementById("tpCss")) { var cs = document.createElement("style"); cs.id = "tpCss"; cs.textContent = CSS; document.head.appendChild(cs); }
      var only = document.createElement("a"); only.id = "tpJade"; only.className = "tp-jade"; only.href = "/rozklady/?jade=1"; only.innerHTML = jadeHtml();
      after.parentNode.insertBefore(only, after.nextSibling);
      if (!langOn) { langOn = true; window.addEventListener("langchange", relang); if (window.I18n && I18n.ready) Promise.resolve(I18n.ready).then(relang, function () {}); }
      return only;
    }
    var card = document.getElementById("tpCard");
    if (!state.pick) refresh();
    if (!document.getElementById("tpCss")) { var s = document.createElement("style"); s.id = "tpCss"; s.textContent = CSS; document.head.appendChild(s); }
    if (!card) {
      card = document.createElement("section"); card.id = "tpCard"; card.className = "tp-card"; card.setAttribute("aria-label", T("title", "Twoje połączenie"));
      card.addEventListener("click", function (e) { onClick(card, e); });
      card.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && e.target.matches('[data-tp="det"]')) { e.preventDefault(); onClick(card, e); } });
      card.addEventListener("submit", function (e) { onSubmit(card, e); });
      render(card);
      // słownik wczytuje się w tle, język można też zmienić na stronie → rysujemy jeszcze raz (odjazdy z pamięci, bez nowych zapytań)
      if (!langOn) { langOn = true; window.addEventListener("langchange", relang); if (window.I18n && I18n.ready) Promise.resolve(I18n.ready).then(relang, function () {}); }
    }
    if (after.nextElementSibling !== card) after.parentNode.insertBefore(card, after.nextSibling);
    // TODO 195 / 203 krok 3: wejście do „Jadę tym” (przystanki obok i odjazdy na żywo)
    var j = document.getElementById("tpJade");
    if (!j) { j = document.createElement("a"); j.id = "tpJade"; j.className = "tp-jade"; j.href = "/rozklady/?jade=1"; j.innerHTML = jadeHtml(); }
    if (card.nextElementSibling !== j) card.parentNode.insertBefore(j, card.nextSibling);
    if (window.GuardCore && window.GuardStore) markGuarded(card.querySelector("#tpList") || card);
    return card;
  }
  var langOn = false;
  function jadeHtml() { return "🚏 <b>" + esc(T("jade", "Jadę tym")) + "</b><span>" + esc(T("jadeSub", "jestem na przystanku")) + " ›</span>"; }
  function relang() {
    var c = document.getElementById("tpCard"), j = document.getElementById("tpJade"); if (j) j.innerHTML = jadeHtml();
    if (!c) return;
    c.setAttribute("aria-label", T("title", "Twoje połączenie")); render(c);
  }
  function unmount() { stopLive(); var c = document.getElementById("tpCard"); if (c) c.remove(); var j = document.getElementById("tpJade"); if (j) j.remove(); }

  window.TwojePolaczenie = { _when: when, on: on, mount: mount, unmount: unmount, _pick: pick, _collect: collect, _choose: choose, _candidates: candidates, _busDeps: busDeps };
  if (typeof module !== "undefined" && module.exports) module.exports = window.TwojePolaczenie;
})();
