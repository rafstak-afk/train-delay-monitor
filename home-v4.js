// ===== TODO 188 (notatki 9.12.2026 klfm5i i 4jutxw): nowy UKŁAD Tablicy — nagłówek z datą, karta „Twój najbliższy pociąg”, start od ostatniej stacji.
// Kolory (granat), czcionka i wiersze tablicy — ORYGINALNE (4jutxw: wersja LED z bursztynem i VT323 odrzucona przez autora, nie wracać do niej).
// NAKŁADKA na home-v3, na razie TYLKO profil autora. Pobieranie danych, API, powiadomienia i menu wiersza — bez zmian.
(function () {
  "use strict";
  var H = document.documentElement;
  if (!H.classList.contains("home-v3") || !H.classList.contains("show-version")) return;
  H.classList.add("home-v4");
  var $ = function (id) { return document.getElementById(id); };
  function T(k, p, def) {
    var v = null; try { v = window.I18n && I18n.t("index.v4." + k, p); } catch (e) {}
    if (!v || v === "index.v4." + k) v = def || k;
    return String(v).replace(/\{(\w+)\}/g, function (m, x) { return p && p[x] != null ? p[x] : m; });
  }
  var esc = function (v) { return escapeHtml(v); };

  // ---------- style: kolory i czcionka jak w reszcie aplikacji ----------
  var R = "html.home-v4 ";
  var css = "html.home-v4{--line:#34495e;--ink2:#b8c6d6}" +
    // nagłówek
    R + "h1{display:grid;grid-template-columns:40px minmax(0,1fr);grid-template-rows:22px 18px;column-gap:10px;align-items:center;height:44px!important;line-height:1.1!important;margin:2px 0 12px!important;padding:0 152px 0 0!important}" +
    R + "h1 .v4-logo{grid-row:1/3;width:40px;height:40px;border-radius:11px;background:var(--c-action);color:#fff;display:flex;align-items:center;justify-content:center}" + R + "h1 .v4-logo svg{width:26px;height:26px}" +
    R + "h1>[data-i18n]{font-size:18px;overflow:hidden;text-overflow:ellipsis}" + R + "h1 .v4-now{font-size:12px;font-weight:400;color:var(--ink2);overflow:hidden;text-overflow:ellipsis}" +
    R + ".lang-switch-btn," + R + ".tutorial-demo-btn," + R + "#v4Bell{position:absolute!important;box-sizing:border-box;top:8px!important;width:44px!important;height:44px!important;border-radius:50%;border:1px solid var(--line);background:var(--c-field);color:#fff;padding:0}" +
    R + "#v4Bell{right:8px;z-index:9996;cursor:pointer;display:flex;align-items:center;justify-content:center}" + R + ".lang-switch-btn{right:56px!important}" + R + ".tutorial-demo-btn{right:104px!important}" +
    R + "#v4Bell svg{width:20px;height:20px}" + R + "#v4Bell[aria-pressed=true]::after{content:'';position:absolute;top:8px;right:9px;width:10px;height:10px;border-radius:50%;background:var(--c-on);border:2px solid var(--c-field)}" + R + "#v4Bell[aria-pressed=false] svg{opacity:.65}" +
    // wyszukiwarka i szybkie stacje
    R + "#stationInput{background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23556' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M16.5 16.5L21 21'/%3E%3C/svg%3E\")!important;background-repeat:no-repeat!important;background-position:12px 50%!important;background-size:20px!important;padding-left:40px!important;height:44px;box-sizing:border-box}" +
    R + ".v2-c .n{min-height:44px;padding:0 16px!important;font-size:14px!important}" + R + ".v2-c.on{background:var(--c-on);border-color:var(--c-on)}" + R + ".v2-c.on .n{color:var(--c-on-ink)!important;font-weight:800}" + R + ".v2-add{min-height:44px}" + R + ".fav-star-btn{min-height:44px}" +
    // karta „Twój najbliższy pociąg”
    "#v4Next{box-sizing:border-box;max-width:1200px;margin:0 auto 10px;padding:12px 14px;background:#1c2833;border:1px solid var(--line);border-radius:14px;text-align:left}#v4Next[hidden]{display:none}" +
    "#v4Next .k{font-size:12px;font-weight:700;color:var(--ink2);display:flex;justify-content:space-between;gap:8px}#v4Next a.b{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:14px;align-items:center;color:inherit;text-decoration:none;margin:6px 0 10px}" +
    "#v4Next .h{font-size:34px;font-weight:800;line-height:1.1;white-space:nowrap}#v4Next .h i{font-style:normal;font-size:19px;margin-left:5px;vertical-align:9px}#v4Next .h.x{text-decoration:line-through;opacity:.7}" +
    "#v4Next .d{font-size:17px;font-weight:700;line-height:1.2}#v4Next .m{font-size:13px;color:var(--ink2);margin-top:2px}#v4Next .c{grid-column:1/3;color:var(--c-on);font-weight:700;font-size:15px;margin-top:4px}" +
    "#v4Next .v{border-radius:10px;padding:10px 12px;font-size:14px;line-height:1.35}#v4Next .v b{font-size:16px;margin-right:6px}#v4Next .v.g{background:#12382b;color:#7fe3ae}#v4Next .v.y{background:#3a320c;color:#ffd84d}#v4Next .v.r{background:#43202a;color:#ffabab}" +
    "#v4Next .w{display:flex;align-items:center;gap:6px;margin:4px 0 -8px;font-size:13px;color:var(--ink2);min-height:44px}#v4Next .w button{min-width:44px;min-height:44px;background:none;border:0;color:var(--ink2);font:inherit;cursor:pointer;padding:0;text-align:left}#v4Next .w u{text-underline-offset:3px}#v4Next .w .st{border:1px solid var(--c-off);border-radius:10px;color:#fff;font-size:20px;text-align:center}#v4Next .w b{color:#fff;min-width:54px;text-align:center}";
  var sty = document.createElement("style"); sty.id = "home-v4-css"; sty.textContent = css; document.head.appendChild(sty);
  var svg = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };

  // ---------- czas ----------
  var hm = function (t) { return toMinutesHM(t); }, nowM = function () { return warsawNowMin(); };
  var fmt = function (m) { m = ((m % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ":" + pad2(m % 60); };
  var ahead = function (t) { var m = hm(t); if (m == null) return null; var d = m - nowM(); return d < -720 ? d + 1440 : d >= 720 ? d - 1440 : d; };
  var lang = function () { try { return I18n.getLang() || "pl"; } catch (e) { return "pl"; } };

  // ---------- tablica: oryginalne wiersze; po każdym wczytaniu odświeżamy kartę ----------
  var render0 = window.renderDepartures;
  window.renderDepartures = function (deps, ctx) {
    render0(deps, ctx || {});
    var n = nowM(), s = !deps.length && ctx && ctx.date === warsawTodayStr() && (n >= 1260 || n < 240) && $("apiDeparturesBody").querySelector("strong");
    if (s) s.textContent = T("lastGone", null, "Ostatni pociąg już odjechał");
    card();
  };

  // ---------- karta „Twój najbliższy pociąg” ----------
  // Dojście: ustawione na karcie (tylko w telefonie) → 🏠 Dom z „Moich miejsc” → 10 min (jak w przypomnieniach o wyjściu).
  var WK = "homeWalkV1", box = null, editing = false, mine = null, mineAt = 0, mineBusy = false;
  function read(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function walkOf(s) { var w = read(WK)[s]; if (w != null) return +w; var d = read("gzmPlacesV1").dom, m = d && d.walks && d.walks.st; return m && m[s] != null ? +m[s] : 10; }
  // Odjazd do liczenia wyjścia: opóźnienie liczymy od 3 min (pociąg może nadrobić) — ta sama zasada co w Pilnowanych.
  function realIn(d) { return ahead(shortTime(d.time)); }
  function planIn(d) { return ahead(shortTime(d.plannedTime || d.time)); }
  function depIn(d) { var p = planIn(d); return Number(d.delay || 0) >= 3 || p == null || p < 0 ? realIn(d) : p; }
  function alive(d) { return (isCancelledTrain(d) ? planIn(d) : realIn(d)) >= 0; }
  function pick() {
    if (mine && alive(mine.dep)) return mine;
    var ctx = lastCtx || {}, st = (ctx.station && ctx.station.name) || lastLoadedStation;
    if (!st || !lastDepartures.length || ctx.date !== warsawTodayStr()) return null;
    var d = lastDepartures.find(function (x) { return !isCancelledTrain(x) && alive(x); });
    return d ? { dep: d, list: lastDepartures, ctx: ctx, st: st, my: false } : null;
  }
  function card() {
    if (!box) return;
    var c = pick(); box.hidden = !c; if (!c) return;
    var d = c.dep, x = isCancelledTrain(d), dl = Number(d.delay || 0), w = walkOf(c.st), real = realIn(d), slack = depIn(d) - w, dest = displayDestination(d, c.ctx);
    var later = function (y) { return y !== d && !isCancelledTrain(y) && depIn(y) - w >= 0 && depIn(y) >= depIn(d); };
    var nx = c.list.find(function (y) { return later(y) && y.destination && y.destination === d.destination; }) || (c.my ? null : c.list.find(later));
    var next = nx ? T("next", { t: shortTime(nx.time), d: displayDestination(nx, c.ctx) }, "Następny: {t} → {d}") : T("noNext", null, "Sprawdź inne połączenie w Planerze");
    var leave = T("leave", { t: fmt(nowM() + slack) }, "Wyjdź najpóźniej o {t}"), cls, v, sub;
    if (x) { cls = "r"; v = T("canc", null, "Odwołany"); sub = next; }
    else if (slack < 0) { cls = "r"; v = T("no", null, "Nie zdążysz"); sub = next; }
    else if (slack < 3) { cls = "y"; v = T("tight", null, "Będzie ciasno"); sub = leave; }
    else { cls = "g"; v = T("ok", null, "Zdążysz!"); sub = leave; }
    var cd = real <= 0 ? T("dnow", null, "odjazd teraz") : real < 60 ? T("din", { n: real }, "odjazd za {n} min") : T("dinH", { h: Math.floor(real / 60), n: real % 60 }, "odjazd za {h} h {n} min");
    var meta = [[d.category, d.train].filter(Boolean).join(" "), isBusRow(d) ? I18n.t("index.badge.bus") : d.platform ? T("plat", { p: d.platform }, "peron {p}") : "", d.track && !isBusRow(d) ? I18n.t("index.table.trackWithPrefix", { track: d.track }) : ""].filter(Boolean).join(" · ");
    var wl = esc(T("walk", null, "Dojście na stację"));
    var html = '<div class="k"><span>' + esc(c.my ? T("title", null, "Twój najbliższy pociąg") : T("titleSt", null, "Najbliższy odjazd")) + "</span><span>" + esc(c.st) + "</span></div>" +
      '<a class="b" href="' + esc(buildTrainUrl(d, c.ctx)) + '"><div class="h' + (x ? " x" : "") + '">' + esc(shortTime(d.plannedTime || d.time)) + (!x && dl > 0 ? '<i class="' + getTimeDelayClass(dl) + '">+' + dl + "</i>" : "") + '</div><div><div class="d">' + esc(dest) + '</div><div class="m">' + esc(meta) + "</div></div>" + (x ? "" : '<div class="c">' + esc(cd) + "</div>") + "</a>" +
      '<div class="v ' + cls + '"><b>' + esc(v) + "</b>" + esc(sub) + (cls !== "r" && dl >= 3 ? "<br><small>" + esc(T("may", null, "Pociąg może nadrobić opóźnienie")) + "</small>" : "") + "</div>" +
      '<div class="w">' + (editing ? "<span>" + wl + '</span><button type="button" class="st" data-w="-1" aria-label="−1 min">−</button><b>' + w + ' min</b><button type="button" class="st" data-w="1" aria-label="+1 min">+</button><button type="button" class="st" data-w="0" aria-label="OK">✓</button>' : '<button type="button" data-w="e">🚶 ' + wl + ": <u>" + w + " min</u></button>") + "</div>";
    if (box._h !== html) { box._h = html; box.innerHTML = html; }
  }
  // Pierwszy nadchodzący pociąg z „Moich” (najdalej 12 h). Dane: z wczytanej tablicy, a dla innej stacji osobne zapytanie (najwyżej 2 naraz).
  async function loadMine() {
    if (mineBusy || document.visibilityState === "hidden") return;
    mineBusy = true;
    try {
      var list = []; try { list = JSON.parse(localStorage.getItem(MY_TRAINS_KEY)); } catch (e) {}
      var num = function (v) { return String(v || "").replace(/[^0-9]/g, ""); }, asked = 0, boards = {}, found = null, today = warsawTodayStr();
      // pociągi po czasie (do 60 min) sprawdzamy tylko na tablicy już pobranej — mogą być opóźnione
      var cand = (Array.isArray(list) ? list : []).filter(function (t) { return t && t.station && num(t.trainNum); }).map(function (t) { return { t: t, a: ahead(t.planTime) }; }).filter(function (c) { return c.a != null && c.a >= -60; }).sort(function (a, b) { return a.a - b.a; });
      for (var i = 0; i < cand.length && !found; i++) {
        var t = cand[i].t, a = cand[i].a, b = null, hit = (function (n) { return function (d) { return num(d.train || d.trainNumber) === n; }; })(num(t.trainNum));
        if (lastCtx && lastCtx.station && lastCtx.date === today && isSameStation(lastCtx.station.name, t.station) && (a < 0 || lastDepartures.some(hit))) b = { deps: lastDepartures, ctx: lastCtx };
        else {
          var far = a > 30, key = t.station + (far ? t.planTime : "");
          b = boards[key];
          if (!b) {
            if (a < 0) continue;
            if (asked >= 2) break;
            asked++;
            var abs = nowM() + (far ? a : 0), q = new URLSearchParams({ station: t.station, limit: "20", cal: "1", date: abs >= 1440 ? isoPlus(today, 1) : today, time: fmt(abs) });
            var r = await fetch("/api/departures?" + q, { headers: { Accept: "application/json" } });
            if (!r.ok) break;
            var j = await r.json(); b = boards[key] = { deps: j.departures || [], ctx: { station: j.station, date: j.date } };
          }
        }
        var d = b.deps.find(function (x) { return hit(x) && alive(x); });
        if (d) found = { dep: d, list: b.deps, ctx: b.ctx, st: t.station, my: true };
      }
      mine = found; mineAt = Date.now();
    } catch (e) {} finally { mineBusy = false; card(); }
  }

  // ---------- start ----------
  function init() {
    var h1 = document.querySelector("h1"), panel = $("apiPanel"), al = $("alertButton"), body = $("apiDeparturesBody");
    if (!h1 || !panel || !al) return;
    if (h1.firstChild.nodeType === 3) h1.firstChild.nodeValue = "";
    var logo = document.createElement("span"); logo.className = "v4-logo"; logo.innerHTML = svg('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4"/>'); h1.insertBefore(logo, h1.firstChild);
    var now = document.createElement("span"); now.className = "v4-now"; h1.appendChild(now);
    var bell = document.createElement("button"); bell.type = "button"; bell.id = "v4Bell"; bell.innerHTML = svg('<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20a2 2 0 0 0 4 0"/>'); document.body.appendChild(bell);
    bell.addEventListener("click", function () { toggleDelayAlerts(); paint(); showToastNear(bell, al.textContent); });
    box = document.createElement("div"); box.id = "v4Next"; box.hidden = true; panel.parentNode.insertBefore(box, panel);
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-w]"), c = pick(); if (!b || !c) return;
      var v = b.getAttribute("data-w");
      if (v === "e") editing = true; else if (v === "0") editing = false;
      else { var o = read(WK); o[c.st] = Math.max(0, Math.min(120, walkOf(c.st) + Number(v))); try { localStorage.setItem(WK, JSON.stringify(o)); } catch (x) {} }
      card();
      var f = box.querySelector('[data-w="' + (v === "e" ? "1" : v === "0" ? "e" : v) + '"]'); if (f) f.focus();
    });
    var row = $("v2Stations");
    function paint() {
      bell.setAttribute("aria-pressed", delayAlertsEnabled ? "true" : "false"); bell.setAttribute("aria-label", al.textContent); bell.title = al.textContent;
      if (row) row.querySelectorAll(".v2-c").forEach(function (el, i) { var s = row._list && row._list[i], on = !!(s && lastLoadedStation && isSameStation(s.name, lastLoadedStation)); el.classList.toggle("on", on); if (el.firstChild) el.firstChild.setAttribute("aria-pressed", on ? "true" : "false"); });
      var nd = body.querySelector('td[data-i18n="index.table.noData"]'); if (nd) { nd.removeAttribute("data-i18n"); nd.setAttribute("data-v4", "1"); }
      nd = body.querySelector("td[data-v4]"); if (nd) nd.textContent = T("pick", null, "Wybierz stację");
    }
    function tick() {
      var tm = fmt(nowM());
      now.textContent = new Date().toLocaleDateString(lang(), { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "short" }) + " · " + tm;
      paint(); card();
    }
    new MutationObserver(paint).observe(al, { childList: true, characterData: true, subtree: true });
    if (row) new MutationObserver(paint).observe(row, { childList: true });
    new MutationObserver(paint).observe($("apiPanelTitle"), { childList: true, characterData: true, subtree: true });
    setInterval(function () { if (document.visibilityState !== "hidden") tick(); }, 10000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { tick(); if (Date.now() - mineAt > 300000) loadMine(); } });
    setInterval(function () { if (!mine || realIn(mine.dep) < 90) loadMine(); }, 300000);
    window.addEventListener("langchange", function () { setTimeout(function () { tick(); if (lastDepartures.length) renderDepartures(lastDepartures, lastCtx || {}); }, 0); });
    tick(); setTimeout(paint, 1500);

    // Start: od razu ostatnio używana stacja (domyślnie Tarnowskie Góry). Bez zapisu do historii i profilu, bez przewijania, bez liczenia do ankiety.
    var go = function () {
      if (lastLoadedStation || stationInput.value) return;
      var s = getStationHistory()[0] || "Tarnowskie Góry", save = window.saveStationToHistory, sv = window.Survey && Survey.action;
      setDefaultDateTime(); stationInput.value = s;
      window.saveStationToHistory = function () {}; if (sv) Survey.action = function () {};
      var p; try { p = loadApiDepartures(s, true); } finally { window.saveStationToHistory = save; }
      Promise.resolve(p).then(function () { if (sv) Survey.action = sv; tick(); loadMine(); });
    };
    if (new URLSearchParams(location.search).get("station")) setTimeout(loadMine, 4000);
    else (window.I18n && I18n.ready ? I18n.ready : Promise.resolve()).then(go);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
