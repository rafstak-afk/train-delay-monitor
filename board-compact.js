// ===== TODO 208 (15.12.2026): kompaktowa tablica — PROFIL AUTORA (decyzja: „zrób na moim profilu”).
// Makieta: notatki/raporty/tablica-kompakt/makieta-208.png. Kolory (granat) i czcionka BEZ ZMIAN (zasada TODO 188).
// Tylko rozmiary i układ: mniejsze pigułki (dotyk ≥ 44 px), nagłówek = sama nazwa stacji, duża tylko godzina odjazdu
// (przyjazd małym pod nią), „przez” w jednej linii: 2 ważne stacje + „+N” (pełna lista dla czytnika ekranu i w podpowiedzi).
(function () {
  "use strict";
  // 16.12 notatka w3szlh — DLA WSZYSTKICH (autor: „wygląda lepiej, można zamykać”, TODO 246) (pusta tablica „nie jest ładna, nie zachęca”; 15.12: „ta nicość jest taka nachalna”):
  // bez szarej ramki w ramce i bez nagłówka — pytanie, „Ostatnio” i „Najbliższa stacja” leżą wprost na tle aplikacji
  var E = "html.v4-is-empty ";
  var ecss = E + "#apiPanel{background:transparent!important;box-shadow:none!important;padding:0!important}" +
    E + "#apiPanelTitle," + E + "#apiMeta," + E + ".v4-e-ic{display:none!important}" +
    E + "#apiDeparturesBody tr{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important}" +
    E + ".v4-empty{padding:6px 0 4px!important}" + E + ".v4-empty h3{font-size:17px!important;margin:0 0 2px!important}" +
    E + ".v4-e-sub{font-size:13px!important;margin:0 0 12px!important}";
  var es = document.createElement("style"); es.id = "board-empty-css"; es.textContent = ecss; document.head.appendChild(es);
  // 16.12: TODO 208 DLA WSZYSTKICH (autor: „208 mi pasuje wydaj dla wszystkich”)
  var H = document.documentElement;
  H.classList.add("b208");
  function T(k, def) { var v = null; try { v = window.I18n && I18n.t("index.b208." + k); } catch (e) {} return v && v !== "index.b208." + k ? v : def; }

  var R = "html.b208 ";
  var css =
    // pigułki ulubionych stacji: mniejsze litery, dotyk nadal 44 px
    R + ".v2-c .n{font-size:13px!important;padding:0 12px!important}" +
    R + ".station-buttons .btn{font-size:12px}" +
    // nagłówek tablicy
    R + "#apiPanelTitle{font-size:18px!important;line-height:1.2}" +
    "@media(max-width:760px){" +
    // godzina: odjazd duży na górze, przyjazd mały pod nim
    R + ".mobile-time .time-rows," + R + ".mobile-dcol .time-rows{display:flex;flex-direction:column-reverse}" +
    R + "td:not(.b280) .mobile-time .trow:first-child:not(:last-child) .time-real{font-size:12px!important;font-weight:400;color:var(--ink2,#b8c6d6)}" +
    R + ".mobile-time .trow:first-child:not(:last-child) .time-real:empty{display:none}" +
    // etykiety „odj./przyj.” są z home-v3 (::before na .trow): „odj.” zbędne przy dużej godzinie, „przyj.” w jednej linii z godziną
    R + ".mobile-time .trow:last-child::before{display:none!important}" +
    R + ".mobile-time .trow:first-child:not(:last-child){display:flex;gap:3px;align-items:baseline}" + R + ".mobile-time .trow:first-child:not(:last-child)::before{display:inline!important;font-weight:400!important}" +
    // kalendarz i gwiazdka: obok siebie pod kierunkiem (zamiast w kolumnie peronu — tam wydłużały wiersz)
    R + ".b208act{display:flex;gap:8px;margin-top:4px}" + R + ".b208act .btn-cal-mobile{margin:0!important}" +
    R + ".mobile-dcol .trow:first-child:not(:last-child) .time-real{font-size:11px!important;font-weight:400}" +
    // 17.12 TODO 268 (notatka tjd4ra): przy opóźnionym odjeździe znów widać małą przekreśloną godzinę planową (przy przyjeździe dalej ukryta)
    R + ".mobile-time .trow:first-child:not(:last-child) .muted{display:none}" +
    // i długie „przez …” nie rozpycha karty poza ekran na telefonach od 412 px (węższe miały to już z TODO 169)
    R + ".mobile-direction," + R + ".mobile-train{min-width:0}" +
    R + ".mobile-train .train-main{font-size:15px!important}" +
    R + ".mobile-direction .direction-main{font-size:16px!important}" +
    R + ".mobile-direction .direction-via.b208v{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px!important}" +
    R + ".b208n{color:var(--c-on,#ffd400);font-weight:700}" +
    R + "#apiDeparturesBody td.mobile-only{padding-top:6px!important;padding-bottom:6px!important}" +
    // 15.12 notatka bzkubk: (1) tekst dla czytnika uciekał poza ekran → strona przewijała się w bok (pusty ciemny pas);
    // (2) drugie „+14” (opóźnienie przyjazdu) pod spodem wydłużało kartę pustym miejscem; (3) mniejsze odstępy między kartami i przed datą
    R + ".mobile-direction .direction-via.b208v{position:relative}" +
    R + ".mobile-dcol .trow:first-child:not(:last-child){display:none}" +
    R + "#apiDeparturesBody tr.row-clickable{margin-bottom:8px!important;padding-top:8px!important;padding-bottom:8px!important}" +
    R + "#apiDeparturesBody tr.board-day{margin:0 0 4px!important;padding:0!important}" + R + "#apiDeparturesBody tr.board-day td{padding:6px 8px 2px!important}" +
    "}";
  // TODO 280 (18.12, notatka nven8b; autor i testerzy): spóźniony pociąg — godziny jak w „Biegu pociągu”: przyjazd i odjazd osobno,
  // nad każdą przekreślony plan, obok „+N”. Pociągi o czasie zostają w układzie kompaktowym.
  var B280 = false; try { B280 = localStorage.getItem("showVersionBadge") === "1" || localStorage.getItem("earlyTester") === "1"; } catch (e) {}
  var D = R + "td.b280 ";
  if (B280) css += "@media(max-width:760px){" +
    D + ".mobile-time .time-rows," + D + ".mobile-dcol .time-rows{flex-direction:column!important}" +
    D + ".mobile-time .trow:first-child:not(:last-child){display:block!important}" +
    D + ".mobile-time .trow:first-child:not(:last-child)::before," + D + ".mobile-time .trow::before," + D + ".mobile-dcol .trow::before{display:none!important}" +
    D + ".mobile-time .trow:first-child:not(:last-child) .time-real{font-size:22px!important;font-weight:800}" +
    D + ".mobile-time .trow:first-child:not(:last-child) .muted{display:block!important}" +
    D + ".mobile-dcol .trow:first-child:not(:last-child){display:block!important}" +
    D + ".mobile-dcol .trow:first-child:not(:last-child) .time-real{font-size:16px!important;font-weight:800}" +
    "}@media(max-width:411px){" + D + ".mobile-time .trow:first-child:not(:last-child) .time-real{font-size:19px!important}" + D + ".mobile-dcol .trow:first-child:not(:last-child) .time-real{font-size:13px!important}}";
  var st = document.createElement("style"); st.id = "board-compact-css"; st.textContent = css; document.head.appendChild(st);

  // ważne stacje na „przez”: główne, węzły (kolejność trasy zachowana)
  var HUB = /Główn|Centraln|Katowice$|Gliwice$|Bytom$|Chorzów Batory|Zabrze$|Sosnowiec|Tychy$|Rybnik$|Opole Gł|Częstochowa$|Kraków|Wrocław|Łódź|Warszawa|Poznań|Kielce$|Lubliniec$|Tarnowskie Góry$|Zawiercie$|Kędzierzyn|Racibórz$|Bielsko-Biała Gł|Oświęcim$|Pszczyna$|Czechowice/;
  function pick(list) {
    var hubs = list.filter(function (s) { return HUB.test(s); }).slice(0, 2), out = hubs.slice();
    for (var i = 0; out.length < 2 && i < list.length; i++) if (out.indexOf(list[i]) < 0) out.push(list[i]);
    return list.filter(function (s) { return out.indexOf(s) >= 0; });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function apply() {
    var t = document.getElementById("apiPanelTitle");
    if (t && / · /.test(t.textContent)) t.textContent = t.textContent.split(" · ").slice(1).join(" · ");
    var body = document.getElementById("apiDeparturesBody"); if (!body) return;
    var lVia = T("via", "przez");
    body.querySelectorAll("td.mobile-only").forEach(function (td) {
      if (B280) td.classList.toggle("b280", !!td.querySelector(".mobile-time .plan-strike"));
      var dir = td.querySelector(".mobile-direction"), bs = td.querySelectorAll(".mobile-side .btn-cal-mobile");
      if (dir && bs.length) { var a = dir.querySelector(".b208act"); if (!a) { a = document.createElement("div"); a.className = "b208act"; dir.appendChild(a); } [].forEach.call(bs, function (b) { a.appendChild(b); }); }
      var v = td.querySelector(".mobile-direction .direction-via");
      if (!v || v.classList.contains("b208v")) return;
      var full = v.textContent.trim(); if (!full) return;
      var list = full.split(/\s*,\s*/).filter(Boolean), sh = pick(list), more = list.length - sh.length;
      v.classList.add("b208v"); v.title = full;
      v.innerHTML = '<span aria-hidden="true">' + esc(lVia + " " + sh.join(", ")) + (more > 0 ? ' <span class="b208n">+' + more + "</span>" : "") +
        '</span><span class="cz-sr">' + esc(lVia + " " + full) + "</span>";
    });
  }
  var raf = 0;
  function later() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; apply(); }); }
  function start() {
    apply();
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
