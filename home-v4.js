// ===== TODO 188 (notatka 9.12.2026 klfm5i): nowy wygląd Tablicy — żółty akcent, karta „Twój najbliższy pociąg”, tablica LED.
// NAKŁADKA na home-v3, na razie TYLKO profil autora. Pobieranie danych, API, powiadomienia i menu wiersza — bez zmian (te same funkcje strony).
// Czcionki Inter i VT323 (Google Fonts, licencja OFL) leżą u nas w /fonts — telefon nie łączy się z Google.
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

  // ---------- style ----------
  var EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+20A0-20AB,U+20AD-20C4,U+2C60-2C7F,U+A720-A7FF";
  var LAT = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
  var face = function (n, f, w) { return [["latin-ext", EXT], ["latin", LAT]].map(function (x) { return "@font-face{font-family:'" + n + "';font-weight:" + w + ";font-display:swap;src:url(/fonts/" + f + "-" + x[0] + ".woff2) format('woff2');unicode-range:" + x[1] + "}"; }).join(""); };
  var R = "html.home-v4 ", B = R + "#apiDeparturesBody ";
  var css = face("Inter", "inter", "400 800") + face("VT323", "vt323", "400") +
    "html.home-v4{--accent:#FFD21F;--accent-ink:#14110a;--bg:#0B0F17;--card:#141A26;--line:#2A3345;--ink:#F2F4F8;--ink2:#9AA4B5;--good:#4ADE80;--late:#FF6A3D;--led:#FFB81F;--led2:#C08F35;" +
    "--c-action:var(--accent);--c-on:var(--accent);--c-on-ink:var(--accent-ink);--c-off:#5b6880;--c-off-ink:var(--ink);--c-field:var(--card);background:var(--bg)}" +
    R + "body{background:var(--bg)!important;color:var(--ink)}" + R + "body," + R + "button," + R + "input{font-family:Inter,system-ui,Arial,sans-serif}" +
    // nagłówek
    R + "h1{display:grid;grid-template-columns:40px minmax(0,1fr);grid-template-rows:22px 18px;column-gap:10px;align-items:center;height:44px!important;line-height:1.1!important;margin:2px 0 12px!important;padding:0 152px 0 0!important}" +
    R + "h1 .v4-logo{grid-row:1/3;width:40px;height:40px;border-radius:11px;background:var(--accent);color:var(--accent-ink);display:flex;align-items:center;justify-content:center}" + R + "h1 .v4-logo svg{width:26px;height:26px}" +
    R + "h1>[data-i18n]{font-size:18px;font-weight:800;overflow:hidden;text-overflow:ellipsis}" + R + "h1 .v4-now{font-size:12px;font-weight:500;color:var(--ink2);overflow:hidden;text-overflow:ellipsis}" +
    R + ".lang-switch-btn," + R + ".tutorial-demo-btn," + R + "#v4Bell{position:absolute!important;box-sizing:border-box;top:8px!important;width:44px!important;height:44px!important;border-radius:50%!important;border:1px solid var(--line)!important;background:var(--card)!important;color:var(--ink);box-shadow:none!important;padding:0}" +
    R + "#v4Bell{right:8px;z-index:9996;cursor:pointer;display:flex;align-items:center;justify-content:center}" + R + ".lang-switch-btn{right:56px!important}" + R + ".tutorial-demo-btn{right:104px!important}" +
    R + "#v4Bell svg{width:20px;height:20px}" + R + "#v4Bell[aria-pressed=true]::after{content:'';position:absolute;top:8px;right:9px;width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid var(--card)}" + R + "#v4Bell[aria-pressed=false] svg{opacity:.6}" +
    // wyszukiwarka i szybkie stacje
    R + "#stationInput{background:var(--card) url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239AA4B5' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M16.5 16.5L21 21'/%3E%3C/svg%3E\") 12px 50%/20px no-repeat!important;color:var(--ink)!important;border:1px solid var(--c-off)!important;border-radius:12px!important;padding-left:40px!important;height:48px;box-sizing:border-box}" + R + "#stationInput::placeholder{color:var(--ink2)}" +
    R + ".station-toggle{width:44px!important;height:44px!important;right:2px!important;background:none!important;color:var(--ink2)!important}" + R + "#v2When .v2-cal," + R + "#v3MoreBtn{width:48px!important;height:48px!important;border-radius:12px!important}" +
    R + "#dateInput," + R + "#timeInput{background:var(--card)!important;color:var(--ink)!important;border:1px solid var(--c-off)!important;border-radius:12px!important;min-height:44px;color-scheme:dark}" +
    R + "#v3More{border-color:var(--line)}" + R + "#v3More .btn-api{color:var(--accent-ink)!important}" +
    R + ".v2-c .n{min-height:44px;padding:0 16px!important;font-size:14px!important}" + R + ".v2-c.on{background:var(--accent);border-color:var(--accent)}" + R + ".v2-c.on .n{color:var(--accent-ink)!important;font-weight:800}" + R + ".v2-add{min-height:44px}" +
    // karta „Twój najbliższy pociąg”
    "#v4Next{box-sizing:border-box;max-width:900px;margin:0 auto 12px;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:16px;text-align:left}#v4Next[hidden]{display:none}" +
    "#v4Next .k{font-size:12px;font-weight:700;color:var(--ink2);display:flex;justify-content:space-between;gap:8px}#v4Next a.b{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:14px;align-items:center;color:inherit;text-decoration:none;margin:6px 0 10px}" +
    "#v4Next .h{font-size:38px;font-weight:800;line-height:1.1;letter-spacing:-1px;white-space:nowrap}#v4Next .h i{font-style:normal;font-size:20px;color:#FF9F43;letter-spacing:0;margin-left:5px;vertical-align:10px}#v4Next .h.x{text-decoration:line-through;opacity:.7}" +
    "#v4Next .d{font-size:17px;font-weight:700;line-height:1.2}#v4Next .m{font-size:13px;color:var(--ink2);margin-top:2px}#v4Next .c{grid-column:1/3;color:var(--accent);font-weight:700;font-size:15px;margin-top:4px}" +
    "#v4Next .v{border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.35}#v4Next .v b{font-size:16px;margin-right:6px}#v4Next .v.g{background:#10301F;color:var(--good)}#v4Next .v.y{background:#332B0B;color:var(--accent)}#v4Next .v.r{background:#3A1518;color:#FF9C9C}" +
    "#v4Next .w{display:flex;align-items:center;gap:6px;margin:4px 0 -8px;font-size:13px;color:var(--ink2);min-height:44px}#v4Next .w button{min-width:44px;min-height:44px;background:none;border:0;color:var(--ink2);font:inherit;cursor:pointer;padding:0;text-align:left}#v4Next .w u{text-underline-offset:3px}#v4Next .w .st{border:1px solid var(--c-off);border-radius:12px;color:var(--ink);font-size:20px;text-align:center}#v4Next .w b{color:var(--ink);min-width:54px;text-align:center}" +
    // tablica
    R + ".api-panel{background:none!important;border:0!important;box-shadow:none!important;padding:0!important}" + R + ".fav-star-btn{min-height:44px}" +
    R + "#delayAlertBox," + R + "#healthBox{background:var(--card)!important;border-color:var(--line)!important}" +
    R + ".table-wrap{background:#050505;border:1px solid var(--line);border-radius:14px;padding:10px 12px;overflow:hidden;font-family:VT323,ui-monospace,Consolas,monospace;color:var(--led);text-shadow:0 0 6px rgba(255,190,40,.55)}" +
    R + ".table-wrap thead{display:none!important}" + R + ".table-wrap table," + R + ".table-wrap tbody{display:block!important;width:100%}" +
    "#v4Led{display:flex;justify-content:space-between;gap:8px;font-size:22px;line-height:1.1;padding:0 0 8px;border-bottom:2px dashed #6b5019;white-space:nowrap}" +
    B + "tr," + B + "td{display:block!important;width:auto!important;box-sizing:border-box;background:none!important;border:0!important;border-radius:0!important;box-shadow:none!important;margin:0!important;padding:0!important;min-height:0!important;text-align:left;opacity:1}" +
    B + "tr+tr{border-top:1px solid #2b2108!important}" + B + "tr:hover{background:#120e04!important}" +
    B + "td.muted{font-size:22px;line-height:1.15;text-align:center;padding:22px 4px!important;color:var(--led)!important;opacity:1}" + B + "td.muted strong{font-weight:400}" + B + "td.muted button{font-family:Inter,system-ui,sans-serif;min-height:44px;padding:0 16px!important;text-shadow:none;background:none!important;border:1px solid var(--led2)!important;color:var(--led)!important;border-radius:12px!important;font-size:14px}" +
    B + "tr.board-day td{font-size:20px;color:var(--led)!important;padding:10px 0 4px!important;text-transform:uppercase;font-weight:400}" +
    B + ".l1{display:grid;grid-template-columns:58px minmax(0,1fr) auto 46px;column-gap:8px;font-size:27px;line-height:25px;padding-top:9px;align-items:start}" +
    B + ".l1 .p{color:var(--led2);text-shadow:none}" + B + ".l1 .s{text-align:right}" + B + ".late{color:var(--late);text-shadow:0 0 6px rgba(255,106,61,.5)}" + B + ".odw{color:#FF5252;text-shadow:0 0 6px rgba(255,82,82,.5);animation:v4b 1.6s steps(1) infinite}" + B + ".lx .l1 .t," + B + ".lx .l1 .d{text-decoration:line-through;color:var(--led2)}" +
    "@keyframes v4b{0%,65%{opacity:1}66%,100%{opacity:.25}}@media(prefers-reduced-motion:reduce){html.home-v4 #apiDeparturesBody .odw{animation:none}}" +
    B + ".l2{display:flex;align-items:center;gap:0;font:500 12.5px/1.35 Inter,system-ui,sans-serif;color:#C9A868;text-shadow:none;min-height:44px;padding-bottom:6px}" + B + ".l2 .i{flex:1 1 0;min-width:0}" + B + ".l2 .late{text-shadow:none}" + B + ".l2 .train-link{color:#F0D9A8;font-size:12.5px;font-weight:700}" +
    B + ".l2 .via{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}" +
    B + ".l2 .btn-cal{flex:0 0 44px;width:44px!important;height:44px!important;min-width:0!important;margin:0!important;padding:0!important;background:none!important;border:0!important;color:var(--led2)!important;font-size:19px!important;display:flex;align-items:center;justify-content:center}" + B + ".l2 .mt-star{margin-right:-10px!important}" + B + ".l2 .star-filled{color:var(--accent)!important}" +
    // czat w kolorze akcentu
    R + ".ca-fab{background:var(--accent)!important;color:var(--accent-ink)!important}" + R + ".ca-fab .ca-fab-ico svg{width:26px;height:26px;display:block;margin:0 auto}" + R + ".ca-fab:not(.cta){padding:0!important}" + R + ".ca-fab:not(.cta) .ca-fab-ico{display:block}";
  var sty = document.createElement("style"); sty.id = "home-v4-css"; sty.textContent = css; document.head.appendChild(sty);
  var svg = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };

  // ---------- czas ----------
  var hm = function (t) { return toMinutesHM(t); }, nowM = function () { return warsawNowMin(); };
  var fmt = function (m) { m = ((m % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ":" + pad2(m % 60); };
  var ahead = function (t) { var m = hm(t); if (m == null) return null; var d = m - nowM(); return d < -720 ? d + 1440 : d >= 720 ? d - 1440 : d; };
  var lang = function () { try { return I18n.getLang() || "pl"; } catch (e) { return "pl"; } };

  // ---------- tablica LED: te same dane, przyciski i menu wiersza, inny wygląd ----------
  window.renderDepartures = function (deps, ctx) {
    ctx = ctx || {};
    var body = $("apiDeparturesBody");
    if (!deps.length) {
      body.innerHTML = emptyBoardHtml(ctx);
      var n = nowM(), s = body.querySelector("strong");
      if (s && ctx.date === warsawTodayStr() && (n >= 1260 || n < 240)) s.textContent = T("lastGone", null, "OSTATNI POCIĄG JUŻ ODJECHAŁ");
      card(); return;
    }
    var day0 = ctx.date || "", st = (ctx.station && ctx.station.name) || stationInput.value || "";
    body.innerHTML = deps.map(function (d, i) {
      var x = isCancelledTrain(d), bus = isBusRow(d), dl = Number(d.delay || 0), url = esc(buildTrainUrl(d, ctx)), plan = shortTime(d.plannedTime || d.time), num = String(d.train || d.trainNumber || "").trim(), fav = isInMyTrains(st, num);
      var head = d.date && d.date !== day0 && (!i || deps[i - 1].date !== d.date) ? '<tr class="board-day"><td colspan="7">' + esc(boardDay(d.date)) + "</td></tr>" : "";
      var info = [], arr = d.plannedArrivalTime ? shortTime(d.plannedArrivalTime) : "", ad = Number(d.arrivalDelay || 0);
      if (!x && dl > 0) info.push('<b class="late">' + esc(T("real", { t: shortTime(d.time) }, "odj. ok. {t}")) + "</b>");
      info.push('<a class="train-link" target="_blank" rel="noopener" href="' + url + '" onclick="event.stopPropagation()">' + esc([d.category, d.train].filter(Boolean).join(" ")) + "</a>" + (d.name || d.carrier ? " " + esc(d.name || d.carrier) : ""));
      if (d.track && !bus) info.push(esc(I18n.t("index.table.trackWithPrefix", { track: d.track })));
      if (bus) info.push("<b>" + esc(I18n.t("index.badge.bus")) + "</b>");
      if (arr) info.push(esc(T("arr", { t: arr }, "przyj. {t}")) + (!x && ad > 0 ? ' <b class="late">+' + ad + "</b>" : ""));
      if (x) info.push(esc(I18n.t("index.status.cancelledNoteShort")));
      var calT = esc(I18n.t("index.calendar.addTitle")), favT = esc(I18n.t(fav ? "index.myTrains.removeTitle" : "index.myTrains.addTitle"));
      return head + '<tr class="row-clickable' + (x ? " lx" : "") + '" data-dep-idx="' + i + '" onclick="location.href=\'' + url + '\'"><td colspan="7"><div class="l1"><span class="t">' + esc(plan) + '</span><span class="d">' + esc(displayDestination(d, ctx).toLocaleUpperCase("pl")) + '</span><span class="p">' + (bus ? "BUS" : d.platform ? '<span title="' + esc(T("plat", { p: d.platform }, "peron {p}")) + '">' + esc(T("platS", { p: d.platform }, "p.{p}")) + "</span>" : "") +
        '</span><span class="s' + (x ? " odw" : dl > 0 ? " late" : "") + '"' + (x ? ' title="' + esc(I18n.t("index.badge.cancelled")) + '"' : "") + ">" + (x ? esc(T("odw", null, "ODW.")) : dl > 0 ? "+" + dl : "OK") + "</span></div>" +
        '<div class="l2"><div class="i">' + info.join(" · ") + (d.via ? '<span class="via">' + esc(d.via) + "</span>" : "") + "</div>" +
        (x ? "" : '<button type="button" class="btn-cal" title="' + calT + '" aria-label="' + calT + '" onclick="event.stopPropagation();addToCalendarByIndex(' + i + ')">' + CAL_SVG + "</button>") +
        '<button type="button" class="btn-cal mt-star' + (fav ? " star-filled" : "") + '" data-mt-idx="' + i + '" title="' + favT + '" onclick="event.stopPropagation();addToMyTrainsByIndex(' + i + ',this)">' + (fav ? "★" : "☆") + "</button></div></td></tr>";
    }).join("");
    attachRowContextMenu(); card();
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
      '<a class="b" href="' + esc(buildTrainUrl(d, c.ctx)) + '"><div class="h' + (x ? " x" : "") + '">' + esc(shortTime(d.plannedTime || d.time)) + (!x && dl > 0 ? "<i>+" + dl + "</i>" : "") + '</div><div><div class="d">' + esc(dest) + '</div><div class="m">' + esc(meta) + "</div></div>" + (x ? "" : '<div class="c">' + esc(cd) + "</div>") + "</a>" +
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
    var h1 = document.querySelector("h1"), panel = $("apiPanel"), wrap = document.querySelector("#apiPanel .table-wrap"), al = $("alertButton"), body = $("apiDeparturesBody");
    if (!h1 || !panel || !wrap || !al) return;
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
    var led = document.createElement("div"); led.id = "v4Led"; led.innerHTML = "<span></span><span></span>"; wrap.insertBefore(led, wrap.firstChild);
    var row = $("v2Stations");
    function paint() {
      bell.setAttribute("aria-pressed", delayAlertsEnabled ? "true" : "false"); bell.setAttribute("aria-label", al.textContent); bell.title = al.textContent;
      if (row) row.querySelectorAll(".v2-c").forEach(function (el, i) { var s = row._list && row._list[i], on = !!(s && lastLoadedStation && isSameStation(s.name, lastLoadedStation)); el.classList.toggle("on", on); if (el.firstChild) el.firstChild.setAttribute("aria-pressed", on ? "true" : "false"); });
      var ic = document.querySelector("#chatAssistantFab .ca-fab-ico"); if (ic && !ic.querySelector("svg")) ic.innerHTML = svg('<path d="M4 5h16v11H11l-5 4v-4H4z"/>');
      var nd = body.querySelector('td[data-i18n="index.table.noData"]'); if (nd) { nd.removeAttribute("data-i18n"); nd.setAttribute("data-v4", "1"); }
      nd = body.querySelector("td[data-v4]"); if (nd) nd.textContent = T("pick", null, "WYBIERZ STACJĘ");
    }
    function tick() {
      var tm = fmt(nowM());
      now.textContent = new Date().toLocaleDateString(lang(), { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "short" }) + " · " + tm;
      led.firstChild.textContent = T("led", null, "ODJAZDY · DEPARTURES"); led.lastChild.textContent = tm;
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
