// ===== TODO 187 (9.12.2026, plan zaakceptowany przez autora): nowy układ i kolory tablicy — NAKŁADKA na home-v2, na razie profil autora.
// Kolejność: nagłówek → pole stacji + data + ⋯ → szybkie stacje → tablica. Nic nie znika: alarm, dźwięk, odświeżanie, wyświetlacz PLK
// i ostatnio oglądany pociąg są pod ⋯; „Moje pociągi” i „Planer” — w dolnym pasku. Elementy są przenoszone, więc ich kod działa bez zmian.
(function () {
  "use strict";
  var H = document.documentElement;
  if (!H.classList.contains("show-version") || !H.classList.contains("home-v2")) return;
  H.classList.add("home-v3");
  var $ = function (id) { return document.getElementById(id); };
  function T(k, def) { try { var v = window.I18n && I18n.t("index.v3." + k); if (v && v !== "index.v3." + k) return v; } catch (e) {} return def; }

  var R = "html.home-v3 ";
  // kolory w jednym miejscu: akcja / włączone / wyłączone
  var css = "html.home-v3{--c-action:#0b57d0;--c-on:#ffcc00;--c-on-ink:#101820;--c-off:#7d90a5;--c-off-ink:#dbe6f2;--c-field:#1c2833}" +
    R + "h1{font-size:16px!important;line-height:38px!important;height:38px;margin:2px 0 8px!important;padding:0 96px 0 4px!important;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    R + ".secondary-row{display:none!important}" +
    // pole stacji, data, ⋯
    R + ".search-box{display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;gap:6px!important;margin:0 auto 8px!important;align-items:center}" +
    R + ".search-box .station-field{flex:1 1 0!important;width:auto!important;min-width:0!important;order:1}" + R + "#stationInput{padding:12px!important;font-size:16px!important;min-width:0!important}" +
    R + "#v2When{order:2;margin:0;display:inline-flex;align-items:center;font-size:12px;color:var(--c-off-ink)}" + R + "#v3MoreBtn{order:3}" +
    R + "#v2When .v2-cal," + R + "#v3MoreBtn{box-sizing:border-box;width:44px!important;height:44px!important;min-width:0!important;padding:0!important;margin:0;border:1px solid var(--c-off)!important;border-radius:10px!important;background:var(--c-field)!important;color:#fff!important;font-size:20px!important;line-height:1;position:relative;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}" +
    R + "#v2When b{margin-left:5px;white-space:nowrap}" +
    "html.home-v3.v2-dt .search-box::after{content:'';order:4;flex:0 0 100%;height:0}" + R + ".station-toggle{padding:0!important;display:flex;align-items:center;justify-content:center;font-size:13px!important}" +
    R + "#dateInput," + R + "#timeInput{order:5;flex:1 1 40%!important;width:auto!important}" +
    R + "#v3MoreBtn.al::after{content:'🔔';position:absolute;top:-8px;right:-6px;font-size:13px;background:var(--c-on);border-radius:50%;width:20px;height:20px;line-height:20px;text-align:center}" +
    // ⋯
    "#v3More{display:none;max-width:900px;margin:0 auto 10px;padding:10px;border:1px solid #34495e;border-radius:12px;background:var(--c-field)}#v3More.open{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center}" +
    R + "#v3More .search-actions{display:contents!important}" +
    R + "#v3More button," + R + "#v3More .last-train-chip{box-sizing:border-box;min-height:44px!important;min-width:44px!important;width:auto!important;padding:8px 14px!important;margin:0!important;border:1px solid var(--c-off)!important;border-radius:10px!important;background:none!important;color:var(--c-off-ink)!important;font-size:14px!important;font-weight:700!important;text-decoration:none!important;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}" +
    R + "#v3More .btn-api{background:var(--c-action)!important;border-color:var(--c-action)!important;color:#fff!important}" +
    R + "#v3More button[aria-pressed=true]{background:var(--c-on)!important;border-color:var(--c-on)!important;color:var(--c-on-ink)!important}" +
    R + "#v3More #lastTrainLink{flex:1 1 100%;text-align:center}" + R + "#v3More .v2-plk[style*=none]{display:none!important}" + "html.home-v3.v3-loaded #v3More .btn-official{display:none!important}" +
    // szybkie stacje: spokojne pigułki
    R + ".v2-st{margin:0 0 8px!important}" + R + ".v2-c{background:none;border:1px solid var(--c-off);border-radius:999px}" + R + ".v2-c .n{background:none!important;color:var(--c-off-ink);font-size:13px;padding:9px 13px;font-weight:600}" + R + ".v2-c .x{display:none}" +
    // tablica
    R + ".api-panel{margin-top:0!important;padding-top:8px!important}" +
    R + ".api-panel-header{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 0 8px!important;justify-content:flex-start}" + R + "#apiPanelTitle{flex:1 1 130px;min-width:0;margin:0!important;text-align:left;font-size:17px!important;line-height:1.15}" +
    R + ".fav-star-btn{position:relative;box-sizing:border-box;min-height:36px;padding:0 11px!important;gap:0;border-color:var(--c-off)!important;color:var(--c-off-ink)!important;background:none;font-size:0!important}" +
    R + ".fav-star-btn::after{content:attr(data-s);font-size:12.5px}" + R + ".fav-star-btn.active{background:var(--c-on)!important;border-color:var(--c-on)!important;color:var(--c-on-ink)!important}" +
    // Metrorower: jedna linia, rozwijana
    R + "#bikesNear{padding:8px 10px!important;margin:0 0 8px!important}" + R + "#bikesNear .bh{cursor:pointer;margin:0!important;font-size:13px}" + R + "#bikesNear .bh::after{content:' ▾'}" + R + "#bikesNear.open .bh::after{content:' ▴'}" + R + "#bikesNear:not(.open)>:not(.bh){display:none!important}" +
    // dwie godziny: „przyj.” i „odj.” (w kolumnie opóźnień ten sam odstęp, niewidoczny)
    R + ".time-rows:has(.trow+.trow) .trow::before{content:var(--v3-dep);display:block;font-size:11px;line-height:12px;color:#b8c6d6;font-weight:600}" + R + ".time-rows:has(.trow+.trow) .trow:first-child::before{content:var(--v3-arr)}" + R + ".time-rows.dcol .trow::before{visibility:hidden}";
  var st = document.createElement("style"); st.id = "home-v3-css"; st.textContent = css; document.head.appendChild(st);

  function init() {
    var box = document.querySelector(".search-box"), act = document.querySelector(".search-actions"), when = $("v2When"), stn = $("v2Stations"), al = $("alertButton");
    if (!box || !act || !al) return;
    var btn = document.createElement("button"); btn.type = "button"; btn.id = "v3MoreBtn"; btn.textContent = "⋯"; btn.setAttribute("aria-controls", "v3More"); btn.setAttribute("aria-expanded", "false");
    var pan = document.createElement("div"); pan.id = "v3More";
    if (when) box.appendChild(when);
    box.appendChild(btn);
    box.parentNode.insertBefore(pan, box.nextSibling);
    pan.appendChild(act);
    var plk = document.querySelector(".v2-plk"); if (plk) pan.appendChild(plk);
    if ($("lastTrainLink")) pan.appendChild($("lastTrainLink"));
    if (stn) pan.parentNode.insertBefore(stn, pan.nextSibling);
    btn.addEventListener("click", function () { var o = pan.classList.toggle("open"); btn.setAttribute("aria-expanded", o ? "true" : "false"); });

    // zmiana daty albo godziny od razu wczytuje tablicę (gdy stacja jest wybrana)
    var tm = null;
    [$("dateInput"), $("timeInput")].forEach(function (el) { if (el) el.addEventListener("change", function (e) { if (!e.isTrusted) return; clearTimeout(tm); tm = setTimeout(function () { if (lastLoadedStation && el.value) loadApiDepartures(lastLoadedStation); }, 900); }); });

    var set = function (el, k, v) { if (el && el.getAttribute(k) !== v) el.setAttribute(k, v); };
    function paint() {
      var on = !!delayAlertsEnabled, ra = act.querySelector(".btn-api");
      set(al, "aria-pressed", on ? "true" : "false"); btn.classList.toggle("al", on);
      set(btn, "aria-label", T("more", "Więcej opcji") + (on ? " · " + al.textContent : "")); set(btn, "title", T("more", "Więcej opcji"));
      if (ra) { set(ra, "data-i18n", "index.v3.refresh"); var rt = T("refresh", "Odśwież"); if (ra.textContent !== rt) ra.textContent = rt; }
      H.classList.toggle("v3-loaded", !!lastLoadedStation);
      [["favStar", "☆ ", "★ ", T("fav", "Ulubiona")], ["watchStationBtn", "", "👁 ", T("watch", "Obserwuj")]].forEach(function (x) {
        var el = $(x[0]); if (!el) return; var a = el.classList.contains("active");
        set(el, "data-s", (a ? x[2] : x[1]) + x[3]); set(el, "aria-label", x[3]); set(el, "aria-pressed", a ? "true" : "false");
      });
      H.style.setProperty("--v3-arr", JSON.stringify(T("arr", "przyj."))); H.style.setProperty("--v3-dep", JSON.stringify(T("dep", "odj.")));
      var bh = document.querySelector("#bikesNear .bh"); if (bh) { set(bh, "role", "button"); set(bh, "tabindex", "0"); set(bh, "aria-expanded", $("bikesNear").classList.contains("open") ? "true" : "false"); }
    }
    var mo = new MutationObserver(paint), opt = { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] };
    [al, $("apiPanel")].forEach(function (el) { if (el) mo.observe(el, opt); });
    var bk = function (e) { var h = e.target.closest && e.target.closest("#bikesNear .bh"); if (!h || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return; e.preventDefault(); $("bikesNear").classList.toggle("open"); paint(); };
    document.addEventListener("click", bk); document.addEventListener("keydown", bk);
    paint();
    if (window.I18n && I18n.ready && I18n.ready.then) I18n.ready.then(function () { setTimeout(paint, 0); });
    window.addEventListener("langchange", function () { setTimeout(paint, 0); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
