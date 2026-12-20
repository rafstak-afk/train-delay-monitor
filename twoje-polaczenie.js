// TODO 202 / 203 krok 2 (20.12, najpierw profil autora): „⭐ Twoje połączenie” na górze zakładek Moje.
// Połączenie, którym jeździsz najczęściej — rano „tam”, po południu „z powrotem” — z najbliższymi odjazdami
// (wg rozkładu, /api/planner?live=0), przyciskami 🛡️ Pilnuj, ⇄ Powrót i „Więcej w planerze”.
// Niczego nie trzeba wpisywać: dane z tego, co już jest w telefonie (i w profilu):
//   dziennikPodrozy (przejazdy, odcinki tego samego dnia sklejane w jedną podróż), planerCzesteTrasy (×N wyszukań),
//   planerMojeTrasy (☆ zapisane trasy), guardedConnectionsV1 (pilnowane).
// Montowane przez MojeTabs.mount (burger-menu.js) — karta stoi pod zakładkami Pociągi · Połączenia · Komunikacja miejska.
(function () {
  "use strict";
  var DAY = 1440, JOURNAL_DAYS = 90, MIN_SCORE = 3;
  var W = { journal: 2, journalOld: 1, search: 1, pinned: 4, guard: 2 };

  function on() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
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

  // Najczęstsza para stacji (w obie strony razem) i kierunek, który pasuje do tej pory dnia.
  function pick(data, opts) {
    opts = opts || {};
    var routes = collect(data, opts), now = opts.now != null ? opts.now : nowMin(), pairs = {};
    Object.keys(routes).forEach(function (k) {
      var r = routes[k], p = [norm(r.from), norm(r.to)].sort().join("|");
      (pairs[p] = pairs[p] || { score: 0, dirs: [] }).score += r.score; pairs[p].dirs.push(r);
    });
    var best = null;
    Object.keys(pairs).forEach(function (p) { if (!best || pairs[p].score > best.score) best = pairs[p]; });
    if (!best || best.score < MIN_SCORE) return null;
    var dirs = best.dirs.slice().sort(function (a, b) {
      var da = nextDelta(a.times, now), db = nextDelta(b.times, now);
      if (da !== db) return da - db;
      return b.score - a.score;
    });
    var r = dirs[0], back = dirs[1] || null;
    return {
      from: r.from, to: r.to, fromId: r.fromId, toId: r.toId, gzm: r.gzm && !(back && !back.gzm) ? r.gzm : false,
      typical: typical(r.times, now), score: best.score, src: r.src,
      back: back ? { from: back.from, to: back.to, fromId: back.fromId, toId: back.toId, typical: typical(back.times, now), src: back.src }
                 : { from: r.to, to: r.from, fromId: r.toId, toId: r.fromId, typical: null, src: {} }
    };
  }

  function gather() {
    return { journal: read("dziennikPodrozy", []), freq: read("planerCzesteTrasy", []), pinned: read("planerMojeTrasy", []), guards: read("guardedConnectionsV1", []) };
  }

  // ===== Karta =====
  var CSS = ".tp-card{background:linear-gradient(180deg,#1f2d3d,#1b2633);border:1px solid #3b5573;border-radius:14px;padding:11px 12px 10px;margin:0 0 12px;color:#fff;font-family:Arial,sans-serif}" +
    ".tp-hd{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:#ffcc00;text-transform:uppercase;letter-spacing:.04em}.tp-hd span{flex:1}" +
    ".tp-hd button{background:none;border:0;color:#8fc3ff;font:600 12px Arial,sans-serif;cursor:pointer;padding:4px;text-transform:none;letter-spacing:0}" +
    ".tp-why{font-size:12.5px;color:#b8c6d6;margin:6px 0 2px;line-height:1.35}" +
    ".tp-rt{font-size:17px;font-weight:800;margin:6px 0 1px;line-height:1.25}.tp-us{font-size:12.5px;color:#b8c6d6}" +
    ".tp-list{margin:8px 0 4px}.tp-st{font-size:13px;color:#b8c6d6;padding:6px 0}" +
    ".tp-it{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid #2c3e52}.tp-it:first-child{border-top:0}" +
    ".tp-it .t{flex:1;min-width:0}.tp-it b{font-size:16px}.tp-it .s{display:block;font-size:12.5px;color:#b8c6d6;line-height:1.3}" +
    ".tp-tag{color:#4ade80}.tp-tag.warn{color:#fbbf24}.tp-tag.bad{color:#f87171}" +
    ".tp-g{min-height:36px;border-radius:18px;border:1px solid #2b6cb0;background:#0b57d0;color:#fff;font:800 13px Arial,sans-serif;padding:0 11px;cursor:pointer;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center}" +
    ".tp-g.done{background:#12352b;border-color:#1f6b4f;color:#34d399}" +
    ".tp-act{display:flex;gap:8px;margin-top:6px}.tp-act a,.tp-act button{flex:1;min-height:38px;border-radius:19px;border:1px solid #34495e;background:#22313f;color:#d8e2ee;font:700 13px Arial,sans-serif;cursor:pointer;text-decoration:none;display:flex;align-items:center;justify-content:center}";

  var state = { route: null, rev: false, why: false };

  function cur() { var r = state.route; if (!r) return null; return state.rev ? r.back : r; }
  function plannerUrl(c, time) {
    var p = new URLSearchParams({ from: c.from, to: c.to, date: today(), auto: "1" });
    if (c.fromId) p.set("fromId", c.fromId); if (c.toId) p.set("toId", c.toId); if (time) p.set("time", time);
    return "/planer/?" + p.toString();
  }
  function srcText(src) {
    var parts = [];
    if (src.journal) parts.push(T("srcJournal", "przejazdy w Dzienniczku") + " ×" + src.journal);
    if (src.search) parts.push(T("srcSearch", "wyszukania w planerze") + " ×" + src.search);
    if (src.pinned) parts.push(T("srcPinned", "☆ zapisana trasa"));
    if (src.guard) parts.push(T("srcGuard", "pilnowane") + " ×" + src.guard);
    return parts.join(" · ");
  }

  function render(card) {
    var c = cur();
    if (!c) { card.remove(); return; }
    var h = '<div class="tp-hd"><span>⭐ ' + esc(T("title", "Twoje połączenie")) + '</span><button type="button" data-tp="why">' + esc(T("whyBtn", "skąd to wiem?")) + "</button></div>";
    if (state.why) h += '<div class="tp-why">' + esc(T("why", "Liczę to z tego, czym jeździsz i co szukasz — nic nie trzeba wpisywać. Rano pokazuję kierunek „tam”, później „z powrotem”, wg godzin, o których zwykle jedziesz.")) +
      (srcText(c.src) ? "<br>" + esc(srcText(c.src)) : "") + "</div>";
    h += '<div class="tp-rt">' + esc(c.from) + " → " + esc(c.to) + "</div>";
    h += '<div class="tp-us">' + (c.typical != null ? esc(T("usually", "zwykle ok. {t}").replace("{t}", fmt(c.typical))) + " · " : "") + esc(T("bySchedule", "najbliższe odjazdy wg rozkładu")) + "</div>";
    h += '<div class="tp-list" id="tpList"><div class="tp-st">' + esc(T("loading", "Szukam najbliższych odjazdów…")) + "</div></div>";
    h += '<div class="tp-act"><button type="button" data-tp="rev">⇄ ' + esc(state.rev ? T("there", "Tam") : T("back", "Powrót")) + '</button><a href="' + esc(plannerUrl(c, "")) + '">🔍 ' + esc(T("more", "Więcej w planerze")) + "</a></div>";
    card.innerHTML = h;
    load(card, c);
  }

  var memo = {};
  function fetchPlan(c) {
    var date = today(), now = nowMin(), time = fmt(Math.max(0, now - 2));
    var key = norm(c.from) + ">" + norm(c.to) + "|" + date + "|" + Math.floor(now / 5);
    if (memo[key]) return memo[key];
    try { var ss = JSON.parse(sessionStorage.getItem("tpPlan") || "null"); if (ss && ss.key === key) return (memo[key] = Promise.resolve(ss.res)); } catch (e) {}   // przełączanie zakładek Moje bez nowego zapytania
    var p = new URLSearchParams({ from: c.from, to: c.to, date: date, time: time, live: "0", maxResults: "4" });
    if (c.fromId) p.set("fromId", c.fromId); if (c.toId) p.set("toId", c.toId);
    return (memo[key] = fetch("/api/planner?" + p.toString()).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (d) { var res = { date: date, list: (d && d.itineraries || []).slice(0, 3) }; try { sessionStorage.setItem("tpPlan", JSON.stringify({ key: key, res: res })); } catch (e) {} return res; })
      .catch(function (e) { delete memo[key]; throw e; }));
  }

  function itLine(it) {
    var trains = (it.legs || []).map(function (l) { return [l.train && l.train.category, l.train && l.train.number].filter(Boolean).join(" ") || (l.bus ? "🚌" : ""); }).filter(Boolean).join(" → ");
    var tr = it.transfers || [], via = "", tag = "";
    if (tr.length) {
      via = " · " + T("via", "przez {st}").replace("{st}", tr.map(function (t) { return t.stationName; }).join(", "));
      var n = tr[0].bufferMinutes;
      if (tr.length === 1 && n != null) tag = ' · <span class="tp-tag' + (n < 3 ? " bad" : n < 5 ? " warn" : "") + '">' + esc(T("spare", "{n} min zapasu").replace("{n}", n)) + "</span>";
    } else via = " · " + T("direct", "bez przesiadek");
    return esc(trains + via) + tag;
  }

  function load(card, c) {
    var box = card.querySelector("#tpList"); if (!box) return;
    if (c.gzm) { box.innerHTML = '<div class="tp-st">' + esc(T("gzm", "Trasa z komunikacją miejską — odjazdy pokaże planer.")) + "</div>"; return; }
    fetchPlan(c).then(function (res) {
      if (cur() !== c || !box.isConnected) return;
      if (!res.list.length) { box.innerHTML = '<div class="tp-st">' + esc(T("none", "Dziś już nie ma połączeń — sprawdź jutro w planerze.")) + "</div>"; return; }
      box.innerHTML = res.list.map(function (it, i) {
        return '<div class="tp-it"><div class="t"><b>' + esc(it.departureTime) + " → " + esc(it.arrivalTime) + "</b><span class=\"s\">" + itLine(it) + '</span></div><button type="button" class="tp-g" data-tp="guard" data-i="' + i + '">🛡️ ' + esc(T("guard", "Pilnuj")) + "</button></div>";
      }).join("");
      box._res = res;
      markGuarded(box);
    }).catch(function () {
      if (!box.isConnected) return;
      box.innerHTML = '<div class="tp-st">' + esc(T("fail", "Nie udało się pobrać odjazdów.")) + ' <a href="' + esc(plannerUrl(c, "")) + '" style="color:#8fc3ff">' + esc(T("more", "Więcej w planerze")) + "</a></div>";
    });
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
      var id = GuardCore.fromItinerary(it, { date: box._res.date }).id; if (have[id]) guardedLink(b, id);
    });
  }
  function guard(btn) {
    var box = btn.closest("#tpList"), res = box && box._res, it = res && res.list[+btn.dataset.i]; if (!it) return;
    btn.disabled = true;
    guardLibs().then(function () {
      var conn = GuardCore.fromItinerary(it, { date: res.date });
      return GuardStore.add(conn).then(function () { guardedLink(btn, conn.id); });
    }).catch(function () { btn.disabled = false; });
  }

  function mount(after) {
    if (!on() || !after || !after.parentNode) return null;
    var card = document.getElementById("tpCard");
    if (!state.route) state.route = pick(gather());
    if (!state.route) { if (card) card.remove(); return null; }
    if (!document.getElementById("tpCss")) { var s = document.createElement("style"); s.id = "tpCss"; s.textContent = CSS; document.head.appendChild(s); }
    if (!card) {
      card = document.createElement("section"); card.id = "tpCard"; card.className = "tp-card"; card.setAttribute("aria-label", T("title", "Twoje połączenie"));
      card.addEventListener("click", function (e) {
        var b = e.target.closest("[data-tp]"); if (!b) return;
        if (b.dataset.tp === "why") { state.why = !state.why; render(card); }
        else if (b.dataset.tp === "rev") { state.rev = !state.rev; render(card); }
        else if (b.dataset.tp === "guard") guard(b);
      });
      render(card);
    }
    if (after.nextElementSibling !== card) after.parentNode.insertBefore(card, after.nextSibling);
    if (window.GuardCore && window.GuardStore) markGuarded(card.querySelector("#tpList") || card);
    return card;
  }
  function unmount() { var c = document.getElementById("tpCard"); if (c) c.remove(); }

  window.TwojePolaczenie = { on: on, mount: mount, unmount: unmount, _pick: pick, _collect: collect };
  if (typeof module !== "undefined" && module.exports) module.exports = window.TwojePolaczenie;
})();
