// TODO 337 (28.12, profil autora): jeden wygląd listy stacji pociągu — oś — w Planerze i na stronie „Bieg pociągu”.
// Klasa html.ax337 włącza styl; znaczniki wierszy (.rrow / .v3t-r) zostają te same, więc reszta funkcji działa bez zmian.
(function () {
  "use strict";
  var on = false; try { on = localStorage.getItem("showVersionBadge") === "1"; } catch (e) {}
  var open = {};
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function sh(t) { var m = /(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? (m[1].length < 2 ? "0" : "") + m[1] + ":" + m[2] : ""; }
  function T(k, p, d) { try { var v = window.I18n && I18n.t(k, p); if (v && v !== k) return v; } catch (e) {} return d; }
  // jedna godzina: planowa, a przy opóźnieniu nad rzeczywistą przekreślona planowa i „+N”
  function one(real, plan, delay, state) {
    plan = sh(plan); real = sh(real); if (!plan) return "";
    var d = Math.max(0, Number(delay) || 0);
    if (!(real && real !== plan && d > 0)) return '<div><div class="time ' + (state === "future" ? "future" : "ok") + '">' + esc(plan) + "</div></div>";
    var c = d >= 20 ? "high" : d > 10 ? "mid" : "low";
    return '<div><div class="plan-small"><span class="plan-strike">' + esc(plan) + '</span> <b class="d337 delay-' + c + '">+' + d + '</b></div><div class="time delay-' + c + '">' + esc(real) + "</div></div>";
  }
  // s = stacja z /api/train-details; góra = przyjazd, dół = odjazd (identyczne pokazujemy raz)
  function time(s, state) {
    var c = s.status === "confirmed";
    var a = one(c ? s.actualArrival : s.forecastArrival, s.plannedArrival, c ? s.arrivalDelay : s.forecastArrivalDelay, state);
    var d = one(c ? s.actualDeparture : s.forecastDeparture, s.plannedDeparture, c ? s.departureDelay : s.forecastDepartureDelay, state);
    if (!a && !d) d = one(c ? s.actualTime : "", s.plannedTime, s.delay, state);
    return '<div class="time-rows">' + (a === d ? d : a + d) + "</div>";
  }
  function plat(s) {
    var p = s.platform && s.platform !== "-" ? String(s.platform) : "", t = s.track && s.track !== "-" ? String(s.track) : "";
    var a = p ? (/^\D/.test(p) ? p : T("gzm.c99Plat", { p: p }, "peron {p}").replace("{p}", p)) : "";
    var b = t ? T("train.track", { track: t }, "tor " + t).replace("{track}", t) : "";
    return esc([a, b].filter(Boolean).join(", "));
  }
  function key(name) { return String(name || "").replace(/<[^>]*>/g, "").trim(); }
  window.OS337 = { on: on, time: time, plat: plat, key: key, isOpen: function (k) { return !!open[k]; } };
  if (!on) return;
  document.documentElement.classList.add("ax337");
  var R = "html.ax337 ";
  var css = R + ".rrow-head{display:none!important}" + R + ".route-table{display:block!important}" +
    R + ".rrow{grid-template-columns:56px 14px minmax(0,1fr)!important;column-gap:8px!important;row-gap:0;grid-template-rows:auto 1fr;align-items:stretch!important;padding:0 6px!important;border-bottom:0!important}" +
    R + ".rrow::before{content:'';grid-column:2;grid-row:1/span 2;background:linear-gradient(#3b82f6,#3b82f6) center/2px 100% no-repeat}" +
    R + ".rrow::after{content:'';grid-column:2;grid-row:1;justify-self:center;align-self:start;margin-top:11px;width:10px;height:10px;box-sizing:border-box;border-radius:50%;border:2px solid #3b82f6;background:#101820;z-index:1}" +
    R + ".rrow .time-cell{grid-column:1;grid-row:1/span 2;text-align:right;padding:6px 0}" + R + ".rrow .time-rows{gap:3px}" + R + ".rrow .time{font-size:15px}" + R + ".rrow .plan-small{font-size:10.5px;white-space:nowrap}" +
    R + ".rrow .delay-cell{display:none!important}" +
    R + ".rrow .station-cell{grid-column:3;grid-row:1;padding-top:6px}" +
    R + ".rrow .platform-cell{grid-column:3;grid-row:2;text-align:left;font-size:11.5px;color:#9fb0c2;padding:2px 0 8px;border-bottom:1px solid rgba(255,255,255,.10)}" +
    R + ".v3t-r{grid-template-columns:56px 16px minmax(0,1fr)}" + R + ".v3t-load," + R + ".v3t-fold>summary{padding-left:78px}" +
    R + ".v3t-r .mark-btns{display:none}" + R + ".v3t-r.o337 .mark-btns," + R + ".v3t-r .mark-btns:has(.on){display:flex}" +
    R + ".v3t-r:has(.mark-btns a){cursor:pointer}" + R + ".v3t-r:has(.mark-btns a):not(.o337) .n small::after{content:' ⋯';color:#8fb8f5;font-weight:900}";
  // „+7” większą czcionką (28.12): przy godzinie na osi i w nagłówku odcinka
  css += R + ".d337{font-size:15px;font-weight:900}" + R + ".d337.delay-low{color:#ffcc00}" + R + ".d337.delay-mid{color:#ff4d4d}" + R + ".d337.delay-high{color:#c084fc}" +
    R + ".v3t-r .t .v3-pl .v3-rd{font-size:15px!important;font-weight:900}" +
    R + ".v3t-r .t sup.v3-late," + R + ".v3t-r .t sup.v3-early{display:block;font-size:15px;font-weight:900;vertical-align:baseline;line-height:1.15;margin:0}" +
    R + ".v3-tag{font-size:16px!important;font-weight:900!important}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  // Planer: przyciski 🚏 🏁 🚌 w wierszu osi dopiero po stuknięciu (na stronie pociągu i w wynikach kolejowych robi to już istniejący kod)
  document.addEventListener("click", function (e) {
    var r = e.target.closest && e.target.closest(".v3t-r[data-k337]");
    if (!r || e.target.closest("a,button,summary") || !r.querySelector(".mark-btns a")) return;
    var k = r.getAttribute("data-k337"); open[k] = !open[k]; r.classList.toggle("o337", !!open[k]);
  });
})();
