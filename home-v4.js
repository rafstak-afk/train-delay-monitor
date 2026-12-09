// ===== TODO 188 (notatki 9.12.2026 klfm5i i 4jutxw): nowy UKŁAD Tablicy — nagłówek z datą i dzwonkiem. TODO 192 (c62pb2): start bez samoczynnego wczytania — przycisk „Ostatnio”.
// Karta „Twój najbliższy pociąg” (v9.28–9.29) usunięta 9.12 na prośbę autora — zbędna.
// Kolory (granat), czcionka i wiersze tablicy — ORYGINALNE (4jutxw: wersja LED z bursztynem i VT323 odrzucona przez autora, nie wracać do niej).
// NAKŁADKA na home-v3, od 9.12 dla wszystkich. Pobieranie danych, API, powiadomienia i menu wiersza — bez zmian.
(function () {
  "use strict";
  var H = document.documentElement;
  if (!H.classList.contains("home-v3")) return;   // 9.12: dla wszystkich (decyzja autora po teście v9.37)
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
    R + "h1{display:grid;grid-template-columns:40px auto;grid-template-rows:22px 18px;column-gap:10px;align-items:center;justify-content:center;text-align:left;height:44px!important;line-height:1.1!important;margin:2px 0 12px!important;padding:0 152px 0 0!important}" +
    "@media(min-width:560px){html.home-v4 h1{padding-left:152px!important}}" + R + "h1 .v4-logo{grid-row:1/3;width:40px;height:40px;border-radius:11px;background:var(--c-action);color:#fff;display:flex;align-items:center;justify-content:center}" + R + "h1 .v4-logo svg{width:26px;height:26px}" +
    R + "h1>[data-i18n]{font-size:18px;overflow:hidden;text-overflow:ellipsis}" + R + "h1 .v4-now{font-size:12px;font-weight:400;color:var(--ink2);overflow:hidden;text-overflow:ellipsis}" +
    R + ".lang-switch-btn," + R + ".tutorial-demo-btn," + R + "#v4Bell{position:absolute!important;box-sizing:border-box;top:8px!important;width:44px!important;height:44px!important;border-radius:50%;border:1px solid var(--line);background:var(--c-field);color:#fff;padding:0}" +
    R + "#v4Bell{right:8px;z-index:9996;cursor:pointer;display:flex;align-items:center;justify-content:center}" + R + ".lang-switch-btn{right:56px!important}" + R + ".tutorial-demo-btn{right:104px!important}" +
    R + "#v4Bell svg{width:20px;height:20px}" + R + "#v4Bell[aria-pressed=true]::after{content:'';position:absolute;top:8px;right:9px;width:10px;height:10px;border-radius:50%;background:var(--c-on);border:2px solid var(--c-field)}" + R + "#v4Bell[aria-pressed=false] svg{opacity:.65}" +
    // wyszukiwarka i szybkie stacje
    R + "#stationInput{background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23556' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M16.5 16.5L21 21'/%3E%3C/svg%3E\")!important;background-repeat:no-repeat!important;background-position:12px 50%!important;background-size:20px!important;padding-left:40px!important;height:44px;box-sizing:border-box}" +
    R + ".v4-empty{padding:20px 10px 16px}" + R + ".v4-e-ic{width:48px;height:48px;border-radius:14px;background:var(--c-action);color:#fff;display:inline-flex;align-items:center;justify-content:center;margin-bottom:10px}" + R + ".v4-e-ic svg{width:28px;height:28px}" +
    R + ".v4-empty h3{margin:0 0 4px;font-size:19px;color:#fff}" + R + ".v4-e-sub{margin:0 0 16px;font-size:14px;color:var(--ink2)}" +
    R + ".v4-last{display:flex;width:100%;max-width:420px;margin:0 auto 12px;box-sizing:border-box;align-items:center;gap:12px;padding:14px 16px;border-radius:14px;border:1px solid var(--line);background:var(--c-field);color:#fff;font:inherit;text-align:left;cursor:pointer}" +
    R + ".v4-last-t{display:flex;flex-direction:column;min-width:0}" + R + ".v4-last-k{font-size:13px;color:var(--ink2)}" + R + ".v4-last-n{font-size:18px;font-weight:800;overflow:hidden;text-overflow:ellipsis}" + R + ".v4-last-a{margin-left:auto;color:var(--c-on);font-weight:800;white-space:nowrap}" +
    R + ".v4-near{min-height:44px;padding:0 18px;border-radius:22px;border:1px solid var(--c-action);background:rgba(11,87,208,.18);color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer}" +
    R + ".v4-last:focus-visible," + R + ".v4-near:focus-visible{outline:3px solid var(--c-on);outline-offset:2px}" +
    "html.home-v4.v4-is-empty #apiPanel thead{display:none}" +
    R + ".v2-c .n{min-height:44px;padding:0 16px!important;font-size:14px!important}" + R + ".v2-c.on{background:var(--c-on);border-color:var(--c-on)}" + R + ".v2-c.on .n{color:var(--c-on-ink)!important;font-weight:800}" + R + ".v2-add{min-height:44px}" + R + ".fav-star-btn{min-height:44px}";
  var sty = document.createElement("style"); sty.id = "home-v4-css"; sty.textContent = css; document.head.appendChild(sty);
  var svg = function (d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };

  // ---------- czas ----------
  var hm = function (t) { return toMinutesHM(t); }, nowM = function () { return warsawNowMin(); };
  var fmt = function (m) { m = ((m % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ":" + pad2(m % 60); };
  var ahead = function (t) { var m = hm(t); if (m == null) return null; var d = m - nowM(); return d < -720 ? d + 1440 : d >= 720 ? d - 1440 : d; };
  var lang = function () { try { return I18n.getLang() || "pl"; } catch (e) { return "pl"; } };

  // ---------- tablica: oryginalne wiersze; nocą pusta tablica mówi, że ostatni pociąg odjechał ----------
  var render0 = window.renderDepartures;
  window.renderDepartures = function (deps, ctx) {
    render0(deps, ctx || {});
    var n = nowM(), s = !deps.length && ctx && ctx.date === warsawTodayStr() && (n >= 1260 || n < 240) && $("apiDeparturesBody").querySelector("strong");
    if (s) s.textContent = T("lastGone", null, "Ostatni pociąg już odjechał");
  };

  // ---------- start ----------
  function init() {
    var h1 = document.querySelector("h1"), panel = $("apiPanel"), al = $("alertButton"), body = $("apiDeparturesBody");
    if (!h1 || !panel || !al) return;
    if (h1.firstChild.nodeType === 3) h1.firstChild.nodeValue = "";
    var logo = document.createElement("span"); logo.className = "v4-logo"; logo.innerHTML = svg('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4"/>'); h1.insertBefore(logo, h1.firstChild);
    var now = document.createElement("span"); now.className = "v4-now"; h1.appendChild(now);
    var bell = document.createElement("button"); bell.type = "button"; bell.id = "v4Bell"; bell.innerHTML = svg('<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20a2 2 0 0 0 4 0"/>'); document.body.appendChild(bell);
    bell.addEventListener("click", function () { toggleDelayAlerts(); paint(); showToastNear(bell, al.textContent); });
    var row = $("v2Stations");
    function paint() {
      bell.setAttribute("aria-pressed", delayAlertsEnabled ? "true" : "false"); bell.setAttribute("aria-label", al.textContent); bell.title = al.textContent;
      if (row) row.querySelectorAll(".v2-c").forEach(function (el, i) { var s = row._list && row._list[i], on = !!(s && lastLoadedStation && isSameStation(s.name, lastLoadedStation)); el.classList.toggle("on", on); if (el.firstChild) el.firstChild.setAttribute("aria-pressed", on ? "true" : "false"); });
      var nd = body.querySelector('td[data-i18n="index.table.noData"]'); if (nd) { nd.removeAttribute("data-i18n"); nd.setAttribute("data-v4", "1"); }
      H.classList.toggle("v4-is-empty", !!body.querySelector(".v4-empty"));
      nd = body.querySelector("td[data-v4]"); if (nd && !nd.querySelector(".v4-empty")) { nd.textContent = T("pick", null, "Wybierz stację"); nd.classList.add("muted"); nd.style.textAlign = ""; offer(); }
    }
    function tick() {
      var tm = fmt(nowM());
      now.textContent = new Date().toLocaleDateString(lang(), { timeZone: "Europe/Warsaw", weekday: "short", day: "numeric", month: "short" }) + " · " + tm;
      paint();
    }
    new MutationObserver(paint).observe(al, { childList: true, characterData: true, subtree: true });
    if (row) new MutationObserver(paint).observe(row, { childList: true });
    new MutationObserver(paint).observe($("apiPanelTitle"), { childList: true, characterData: true, subtree: true });
    setInterval(function () { if (document.visibilityState !== "hidden") tick(); }, 10000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") tick(); });
    window.addEventListener("langchange", function () { setTimeout(function () { var o = body.querySelector(".v4-empty"); if (o) o.parentNode.textContent = ""; tick(); if (lastDepartures.length) renderDepartures(lastDepartures, lastCtx || {}); }, 0); });
    tick(); setTimeout(paint, 1500);

    // Start (TODO 192, notatka 9.12 c62pb2): BEZ samoczynnego wczytywania. Na pustej tablicy duży przycisk
    // „🕘 Ostatnio: <stacja> — pokaż odjazdy”; ulubione i „📍 Najbliższa” zostają w rzędzie szybkich stacji.
    // Jedno stuknięcie = jedno zapytanie do PLK, tylko gdy użytkownik chce.
    function offer() {
      if (lastLoadedStation || lastDepartures.length || new URLSearchParams(location.search).get("station")) return;
      var td = body.querySelector("td[data-v4]"), s = ""; try { s = getStationHistory()[0] || ""; } catch (e) {}
      if (!td || td.querySelector(".v4-empty")) return;
      td.textContent = ""; td.classList.remove("muted"); td.style.textAlign = "center";
      var box = document.createElement("div"); box.className = "v4-empty";
      box.innerHTML = '<div class="v4-e-ic">' + svg('<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 14h.01M15 14h.01M8 17l-2 4M16 17l2 4"/>') + "</div>" +
        "<h3>" + esc(T("emptyTitle", null, "Którą tablicę pokazać?")) + "</h3>" +
        '<p class="v4-e-sub">' + esc(T("emptySub", null, "Odjazdy wczytam dopiero, gdy wybierzesz stację.")) + "</p>";
      if (s) {
        var b = document.createElement("button"); b.type = "button"; b.className = "v4-last";
        b.innerHTML = '<span aria-hidden="true">🕘</span><span class="v4-last-t"><span class="v4-last-k">' + esc(T("lastLabel", null, "Ostatnio")) + '</span><span class="v4-last-n">' + esc(s) + '</span></span><span class="v4-last-a">' + esc(T("lastShow", null, "pokaż odjazdy")) + " →</span>";
        b.addEventListener("click", function () { setDefaultDateTime(); stationInput.value = s; loadApiDepartures(s); });
        box.appendChild(b);
      }
      var dd = document.getElementById("stationDropdown");
      if (window.NearestStations && dd) {
        var nb = document.createElement("button"); nb.type = "button"; nb.className = "v4-near";
        nb.textContent = "📍 " + T("near", null, "Najbliższa stacja");
        nb.addEventListener("click", function (e) {
          e.stopPropagation(); hideMobileKeyboard(); dd.classList.add("open");
          NearestStations.openIn(dd, function (st) { chooseStation(st.name); });
          try { stationInput.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) {}
        });
        box.appendChild(nb);
      }
      td.appendChild(box);
    }
    new MutationObserver(function () { setTimeout(paint, 0); }).observe(body, { childList: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
