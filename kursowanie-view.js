// TODO 163: ostrzeżenie o zmianie kursowania na karcie pociągu (Moje pociągi). Logika: kursowanie.js,
// dane PKP PLK: /api/train-calendar. Na razie tylko profil autora; podgląd na przykładzie: /moje-pociagi/?podglad163=1
// Przed wydaniem dla wszystkich: tłumaczenia i powiadomienia (przypomnienie jest tylko w podglądzie).
(function () {
  "use strict";
  var TC = window.TrainCalendar;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function add(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
  function wday(d) { return new Date(d + "T12:00:00Z").getUTCDay() || 7; }
  function remindDay(p) { var d = add(p.from, -1); while (wday(d) > 5) d = add(d, -1); return d; }   // ostatni dzień roboczy przed zmianą
  function dm(d) { return +d.slice(8) + "." + d.slice(5, 7); }
  function h(t) { return String(t || "").replace(/^0/, ""); }
  var DAYS = ["poniedziałek", "wtorek", "środa", "czwartek", "piątek", "sobota", "niedziela"], MONTHS = ["styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec", "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień"];
  function dayName(d) { return DAYS[wday(d) - 1] + " " + dm(d); }
  function runTxt(r) {
    var b = r && r.bus, e = function (n, t) { return esc(n) + " <b>" + h(t) + "</b>"; };
    if (b) return (b.from === r.from ? "" : "🚆 " + e(r.from, r.dep) + " → " + e(b.from, b.arr || b.dep) + "<br>") + "🚌 autobus zastępczy: " + e(b.from, b.dep || b.arr) + " → " + e(b.to, b.end) + (b.to === r.to ? "" : "<br>🚆 dalej do: " + e(r.to, r.arr));
    return r ? esc(r.from) + " <b>" + h(r.dep) + "</b> → " + esc(r.to) + " <b>" + h(r.arr) + "</b>" : "";
  }

  var CSS = ".tcv{grid-column:1/-1;margin-top:8px;color:#fff;font-size:15px;line-height:1.4;cursor:default}.tcv-warn{border:1px solid #f59e0b;border-radius:10px;background:#2b2310;padding:10px;margin-bottom:8px}" +
    ".tcv-say{font-weight:700}.tcv-run{margin-top:4px}.tcv-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}.tcv-bell{color:#86efac;margin:0 0 8px}" +
    ".tcv button,.tcv input{font:inherit;min-height:44px;border-radius:8px;border:1px solid #53657d;background:#111a2b;color:#fff;padding:6px 12px;max-width:100%}.tcv button{cursor:pointer;font-weight:700}" +
    ".tcv-cal{border:1px solid #53657d;border-radius:10px;padding:10px;margin-top:8px}.tcv-nav{display:flex;justify-content:space-between;align-items:center}.tcv-nav button:disabled{opacity:.35}" +
    ".tcv-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;margin:8px 0;text-align:center}.tcv-grid small{color:#b8c4d6}.tcv .tcv-grid button{padding:0;min-width:0;border-color:transparent;font-weight:400;line-height:1.1}" +
    ".tcv .tcv-grid button.ch{background:#4a3710;border-color:#f59e0b;font-weight:700}.tcv .tcv-grid button.no{background:#4a1d24;border-color:#fb7185}.tcv .tcv-grid button[aria-pressed=true]{outline:3px solid #5dade2}.tcv-grid button:disabled{opacity:.35}" +
    ".tcv-grid i{display:block;font-style:normal;font-size:11px}.tcv-out{background:#111a2b;border-radius:8px;padding:10px}.tcv-demo{border:1px dashed #5dade2;border-radius:12px;padding:10px;margin-bottom:12px;font-size:14px;line-height:1.4}";

  // o: { file, item: { station, planTime }, today, demo }
  // Jedna najbliższa zmiana, jedno przypomnienie naraz (po jego terminie można ustawić następne), kalendarz kursowania.
  function mount(el, o) {
    var q = { from: o.item.station, dep: o.item.planTime }, p = TC.visible(TC.periods(o.file, q), o.today)[0];
    var known = !!(p && o.isKnown && o.isKnown(TC.sentencePl(p))), form = false, remind = null, fired = false, cal = false, sel = p ? p.from : o.today, month = sel.slice(0, 7);
    function remindHtml() {
      if (form) return '<div class="tcv-row"><label>Kiedy przypomnieć?<br><input type="datetime-local" data-when value="' + (remind || remindDay(p) + "T20:00") + '" min="' + o.today + 'T00:00"></label><button type="button" data-a="save">Zapisz</button></div>';
      return "";
    }
    function calHtml() {
      var first = month + "-01", cells = "", x = TC.day(o.file, q, sel);
      ["pn", "wt", "śr", "cz", "pt", "sb", "nd"].forEach(function (n) { cells += "<small>" + n + "</small>"; });
      for (var i = 1; i < wday(first); i++) cells += "<span></span>";
      for (var d = first; d.slice(0, 7) === month; d = add(d, 1)) {
        var c = TC.day(o.file, q, d), no = c.kind === "none", ch = !no && c.kind !== "nodata" && c.kind !== "ok" && c.mine;
        cells += '<button type="button" data-d="' + d + '" aria-pressed="' + (d === sel) + '" aria-label="' + dayName(d) + (no ? ", nie kursuje" : ch ? ", kursuje inaczej" : "") + '" class="' + (no ? "no" : ch ? "ch" : "") + '"' + (c.kind === "nodata" ? " disabled" : "") + ">" + +d.slice(8) + (no ? "<i>✕</i>" : ch ? "<i>⚠</i>" : "") + "</button>";
      }
      var what = x.kind === "ok" ? "✅ kursuje jak zwykle" : x.kind === "none" ? "❌ nie kursuje" : x.kind === "nodata" ? "brak danych" : x.mine ? "⚠️ kursuje inaczej niż zwykle" : "kursuje";
      return '<div class="tcv-cal"><div class="tcv-nav"><button type="button" data-a="prev" aria-label="Poprzedni miesiąc"' + (month <= o.file.range[0].slice(0, 7) ? " disabled" : "") + ">‹</button><b>" + MONTHS[+month.slice(5) - 1] + " " + month.slice(0, 4) +
        '</b><button type="button" data-a="next" aria-label="Następny miesiąc"' + (month >= o.file.range[1].slice(0, 7) ? " disabled" : "") + '>›</button></div><div class="tcv-grid">' + cells + '</div><div class="tcv-out" role="status"><b>' + dayName(sel) + ":</b> " + what +
        (x.run ? '<div class="tcv-run">' + runTxt(x.run) + "</div>" + (x.here && x.run.from !== o.item.station ? "<div>" + esc(o.item.station) + ": odjazd <b>" + h(x.here) + "</b></div>" : "") : "") + '</div><div style="margin-top:6px"><small>⚠ kursuje inaczej · ✕ nie kursuje</small></div></div>';
    }
    function draw(focus) {
      var btnR = !o.demo || form || remind ? "" : '<button type="button" data-a="form">🔔 Przypomnij ponownie</button>';
      el.className = "tcv";
      el.innerHTML = (p && !known ? '<div class="tcv-warn"><div class="tcv-say">⚠️ ' + esc(TC.sentencePl(p)) + '</div><div class="tcv-run">' + runTxt(p.run) + '</div><div class="tcv-row"><button type="button" data-a="ok">OK, wiem</button>' + btnR + "</div>" + remindHtml() + "</div>" : "") +
        (remind && !form ? '<div class="tcv-bell" role="status">🔔 Przypomnę: ' + dayName(remind.slice(0, 10)) + ", godz. " + h(remind.slice(11, 16)) + '<div class="tcv-row">' + (known ? "" : '<button type="button" data-a="form">Zmień</button>') + '<button type="button" data-a="del">Usuń</button>' + (o.demo ? '<button type="button" data-a="fire">🧪 Pokaż, co potem</button>' : "") + "</div></div>" : "") +
        (fired ? '<div class="tcv-bell" role="status">🧪 O tej godzinie przyszłoby powiadomienie: „' + esc(TC.sentencePl(p)) + "” Teraz możesz ustawić następne.</div>" : "") +
        '<button type="button" data-a="cal" aria-expanded="' + cal + '">📅 Kalendarz kursowania ' + (cal ? "▴" : "▾") + "</button>" + (cal ? calHtml() : "");
      var f = focus && el.querySelector(focus); if (f) f.focus({ preventScroll: true });
    }
    el.onclick = function (ev) {
      ev.stopPropagation();   // karta pod spodem otwiera bieg pociągu
      var b = ev.target.closest("button"); if (!b) return;
      var a = b.getAttribute("data-a"), d = b.getAttribute("data-d"), focus = '[data-a="' + a + '"]';
      if (d) { sel = d; focus = '[data-d="' + d + '"]'; }
      else if (a === "ok") { known = true; form = false; focus = '[data-a="cal"]'; if (o.onOk) o.onOk(TC.sentencePl(p)); }
      else if (a === "form") { form = true; fired = false; focus = "[data-when]"; }
      else if (a === "save") { var v = el.querySelector("[data-when]").value; if (!v) return; remind = v; form = false; focus = '[data-a="del"]'; }
      else if (a === "del") { remind = null; focus = '[data-a="form"]'; }
      else if (a === "fire") { remind = null; fired = true; known = false; focus = '[data-a="form"]'; }
      else if (a === "cal") cal = !cal;
      else if (a === "prev" || a === "next") month = add(month + "-15", a === "prev" ? -30 : 30).slice(0, 7);
      draw(focus);
    };
    draw();
  }

  // ---------- podgląd ----------
  function demo() {
    var on = false; try { on = localStorage.getItem("showVersionBadge") === "1"; } catch (e) {}
    var main = document.getElementById("list");
    if (!main || !/[?&]podglad163=1/.test(location.search)) return;
    if (!on) { main.insertAdjacentHTML("beforebegin", "<p>🧪 Podgląd działa tylko na profilu autora (w tej przeglądarce nie jest wczytany).</p>"); return; }
    var START = "2026-12-14", END = "2027-04-12", HOL = ["2026-12-24", "2026-12-25", "2027-01-01", "2027-01-06", "2027-03-29"];
    var days = function (a, b, f) { var r = []; for (var d = a; d <= b; d = add(d, 1)) if (f(d)) r.push(d); return r; };
    var work = function (d) { return wday(d) <= 5 && HOL.indexOf(d) < 0; };
    var mv = function (n) { return FULL.map(function (s) { return s.map(function (x, i) { if (!i || !x) return x; var m = +x.slice(0, 2) * 60 + +x.slice(3) + n; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }); }); };
    var FULL = [["Lubliniec", null, "05:38"], ["Tarnowskie Góry", "06:07", "06:09"], ["Bytom", "06:27", "06:28"], ["Chorzów Batory", "06:40", "06:41"], ["Katowice", "06:48", null]];
    var variant = function (st, list) { return { sid: 2027, st: st, dm: TC.packDays(list, START) }; };
    var file = { range: [START, END], holidays: HOL, variants: [
      variant(FULL, days(START, "2027-01-15", work).concat(days("2027-02-03", "2027-03-12", work))),
      variant(FULL.slice(0, 3).concat([["Chorzów Batory", "06:40", null]]), days("2027-01-18", "2027-02-02", work)),
      variant(mv(15), days(START, "2027-03-13", function (d) { return !work(d); })), variant(mv(16).slice(0, 3).concat([["Chorzów Batory", "06:55", "07:00", 2], ["Katowice", "07:09", null, 1]]), days("2027-03-14", END, function () { return true; }))] };
    var item = { station: "Tarnowskie Góry", trainNum: "40452", planTime: "06:09" };
    style();
    var box = document.createElement("section"); box.className = "tcv-demo"; box.setAttribute("aria-label", "Podgląd ostrzeżenia"); main.parentNode.insertBefore(box, main);
    box.innerHTML = "<b>🧪 Podgląd</b>: tak karta wyglądałaby w poniedziałek 11.01. Dane przykładowe, nic się nie zapisuje.<div style='height:8px'></div>" +
      window.renderCard(item, "demo163", { category: "Os", name: "S8", destination: "Katowice", platform: "2", plannedArrivalTime: "06:07", arrivalTime: "06:07", arrivalDelay: 0 });
    var card = box.querySelector("#card-demo163"), star = card.querySelector(".mt-star"), el = document.createElement("div");
    card.removeAttribute("onclick"); if (star) star.remove();
    card.querySelector(".mobile-layout").appendChild(el);
    mount(el, { file: file, item: item, today: "2027-01-11", demo: true });
    box.style.scrollMarginTop = "70px"; box.scrollIntoView();
  }
  function style() { if (document.getElementById("tcvCss")) return; var st = document.createElement("style"); st.id = "tcvCss"; st.textContent = CSS; document.head.appendChild(st); }

  // ---------- prawdziwe dane PKP PLK na kartach „Moich” (na razie profil autora) ----------
  var boxes = {};   // „stacja|numer|godzina” → element z kalendarzem (przeżywa przerysowanie listy)
  function today() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()); }
  function known() { try { return JSON.parse(localStorage.getItem("tcvOk") || "[]"); } catch (e) { return []; } }
  function load(item, el) {
    var id = item.station + "|" + item.trainNum + "|" + item.planTime;
    fetch("/api/train-calendar?" + new URLSearchParams({ train: String(item.trainNum).replace(/\D/g, ""), station: item.station }))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) return;
        mount(el, { file: d.file, item: item, today: today(),
          isKnown: function (t) { return known().indexOf(id + "|" + t) >= 0; },
          onOk: function (t) { try { localStorage.setItem("tcvOk", JSON.stringify(known().concat(id + "|" + t).slice(-100))); } catch (e) {} } });
      })
      .catch(function () {});
  }
  function attach() {
    (typeof currentTrains === "undefined" ? [] : currentTrains).forEach(function (item, i) {
      var card = document.getElementById("card-" + i);
      if (!card || !item.station || !/^\d{1,2}:\d{2}$/.test(item.planTime || "")) return;
      var key = [item.station, item.trainNum, item.planTime].join("|"), el = boxes[key];
      if (!el) { el = boxes[key] = document.createElement("div"); load(item, el); }
      var host = card.querySelector(".mobile-layout") || card;
      if (el.parentNode !== host) host.appendChild(el);
    });
  }
  function live() {
    var on = false; try { on = localStorage.getItem("showVersionBadge") === "1"; } catch (e) {}
    var main = document.getElementById("list");
    if (!on || !main || /[?&]podglad163=1/.test(location.search)) return;
    style();
    new MutationObserver(attach).observe(main, { childList: true });
    attach();
  }

  window.TrainCalendarView = { mount: mount };
  window.addEventListener("load", async function () { if (window.I18n) await window.I18n.ready; demo(); live(); });
})();
