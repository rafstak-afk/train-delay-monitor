// TODO 163 krok 3b: ostrzeżenie o zmianie kursowania na karcie pociągu (Moje pociągi). Logika: kursowanie.js.
// Na razie PODGLĄD na przykładowych danych 40452, tylko profil autora: /moje-pociagi/?podglad163=1
// Nic nie zapisuje i nie pyta PLK. Po akceptacji wyglądu: prawdziwe dane z serwera, zapis w profilu, tłumaczenia.
(function () {
  "use strict";
  var TC = window.TrainCalendar;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function add(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
  function wday(d) { return new Date(d + "T12:00:00Z").getUTCDay() || 7; }
  function pl(d) { return ["pn", "wt", "śr", "cz", "pt", "sb", "nd"][wday(d) - 1] + " " + +d.slice(8) + "." + d.slice(5, 7); }
  function remindDay(p) { var d = add(p.from, -1); while (wday(d) > 5) d = add(d, -1); return d; }   // ostatni dzień roboczy przed zmianą

  var CSS = ".tcv{grid-column:1/-1;margin-top:8px;border:1px solid #f59e0b;border-radius:10px;background:#2b2310;color:#fff;font-size:14px;line-height:1.4;cursor:default}" +
    ".tcv-none{border-color:#2e7d55;background:#10261c}.tcv button,.tcv select,.tcv input{font:inherit;min-height:44px;border-radius:8px;border:1px solid #8a6d2f;background:#111a2b;color:#fff;padding:6px 10px;max-width:100%}" +
    ".tcv button{cursor:pointer;font-weight:700}.tcv .tcv-head{display:flex;gap:8px;align-items:center;width:100%;text-align:left;border:0;background:transparent;padding:8px 10px}" +
    ".tcv-head span{flex:1}.tcv-body{padding:0 10px 10px}.tcv-p{border-top:1px solid #5c4a20;padding:8px 0}.tcv-alt{color:#d6deea;margin-top:2px}.tcv-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}" +
    ".tcv-ok{color:#86efac;margin-top:6px}.tcv-demo{border:1px dashed #5dade2;border-radius:12px;padding:10px;margin-bottom:12px;font-size:14px;line-height:1.4}.tcv-demo>.tcv-row{margin:8px 0}" +
    ".tcv-demo>.tcv-row button{font:inherit;min-height:44px;padding:6px 12px;border-radius:8px;border:1px solid #34495e;background:#1c2833;color:#fff;cursor:pointer}.tcv-demo>.tcv-row button[aria-pressed=true]{border-color:#5dade2;background:#1a3a5c;font-weight:700}";

  // o: { file, item, dests, to, today, alt(p, to), onDest(to) }
  function mount(el, o) {
    var list = TC.visible(TC.periods(o.file, { from: o.item.station, to: o.to, dep: o.item.planTime }), o.today), open = !!o.open, form = -1, saved = {};
    function draw() {
      var first = list[0];
      el.className = first ? "tcv" : "tcv tcv-none"; el.hidden = !first && !open;
      var head = first ? "⚠️ <b>" + esc(TC.textPl(first)) + "</b>" + (list.length > 1 ? " <small>+ jeszcze " + (list.length - 1) + "</small>" : "") : "✅ Na odcinku do stacji " + esc(o.to) + " bez zmian w najbliższych 14 dniach";
      var body = list.map(function (p, i) {
        var alt = o.alt && o.alt(p, o.to), d = remindDay(p);
        return '<div class="tcv-p">' + (i ? "⚠️ <b>" + esc(TC.textPl(p)) + "</b>" : "") + (alt ? '<div class="tcv-alt">➡️ ' + esc(alt) + "</div>" : "") +
          (saved[i] ? '<div class="tcv-ok" role="status">🔔 Przypomnę: ' + esc(saved[i]) + "</div>" : p.from <= o.today ? "" : form === i ?
            '<div class="tcv-row"><label>Kiedy przypomnieć? <input type="datetime-local" data-when value="' + d + 'T20:00" min="' + o.today + 'T00:00" max="' + p.from + 'T23:59"></label><button type="button" data-save="' + i + '">Zapisz</button></div>' :
            '<div class="tcv-row"><button type="button" data-form="' + i + '">🔔 Przypomnij ponownie…</button></div>') + "</div>";
      }).join("");
      el.innerHTML = '<button type="button" class="tcv-head" data-open aria-expanded="' + open + '"><span>' + head + '</span><b aria-hidden="true">' + (open ? "▴" : "▾") + "</b></button>" +
        (open ? '<div class="tcv-body">' + body + '<div class="tcv-row"><label>Dokąd jeździsz tym pociągiem? <select data-dest>' +
          o.dests.map(function (s) { return "<option" + (s === o.to ? " selected" : "") + ">" + esc(s) + "</option>"; }).join("") + "</select></label></div></div>" : "");
    }
    el.onclick = function (ev) {
      ev.stopPropagation();   // karta pod spodem otwiera bieg pociągu
      var b = ev.target.closest("button"); if (!b) return;
      var sel = "[data-open]";
      if (b.hasAttribute("data-open")) open = !open;
      else if (b.hasAttribute("data-form")) { form = +b.getAttribute("data-form"); sel = "[data-when]"; }
      else if (b.hasAttribute("data-save")) { var v = el.querySelector("[data-when]").value; if (!v) return; saved[b.getAttribute("data-save")] = pl(v.slice(0, 10)) + ", " + v.slice(11, 16); form = -1; }
      draw(); var f = el.querySelector(sel); if (f) f.focus();
    };
    el.onchange = function (ev) { if (ev.target.hasAttribute("data-dest")) o.onDest(ev.target.value); };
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
      variant(mv(15), days(START, "2027-03-13", function (d) { return !work(d); })), variant(mv(16), days("2027-03-14", END, function () { return true; }))] };
    var item = { station: "Tarnowskie Góry", trainNum: "40452", planTime: "06:09" }, to = "Katowice", today = "2027-01-04", open = false;
    var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
    var box = document.createElement("section"); box.className = "tcv-demo"; box.setAttribute("aria-label", "Podgląd ostrzeżenia"); main.parentNode.insertBefore(box, main);
    function draw() {
      box.innerHTML = "<b>🧪 Podgląd (TODO 163)</b>: przykładowe dane 40452, nic się nie zapisuje. Tak karta wyglądałaby w dniu:" +
        '<div class="tcv-row">' + ["2026-12-18", "2027-01-04", "2027-01-18", "2027-03-08"].map(function (d) { return '<button type="button" data-day="' + d + '" aria-pressed="' + (d === today) + '">' + pl(d) + "</button>"; }).join("") + "</div>" +
        window.renderCard(item, "demo163", { category: "Os", name: "S8", destination: "Katowice", platform: "2", plannedArrivalTime: "06:07", arrivalTime: "06:07", arrivalDelay: 0 });
      var card = box.querySelector("#card-demo163"), star = card.querySelector(".mt-star"), el = document.createElement("div");
      card.removeAttribute("onclick"); if (star) star.remove();
      card.querySelector(".mobile-layout").appendChild(el);
      mount(el, { file: file, item: item, dests: ["Bytom", "Chorzów Batory", "Katowice"], to: to, today: today, open: open,
        alt: function (p, dest) { return p.kind === "short" && dest === "Katowice" ? "Dalej do Katowic: IC 41108 6:56 → 7:02 (bilet PKP Intercity) albo S1 40118 7:15 → 7:22" : ""; },
        onDest: function (v) { to = v; open = true; draw(); var s = box.querySelector("[data-dest]"); if (s) s.focus(); } });
    }
    box.addEventListener("click", function (ev) { var b = ev.target.closest("[data-day]"); if (b) { today = b.getAttribute("data-day"); to = "Katowice"; open = false; draw(); box.querySelector('[data-day="' + today + '"]').focus(); } });
    draw();
    box.style.scrollMarginTop = "70px"; box.scrollIntoView();
  }
  window.TrainCalendarView = { mount: mount };
  window.addEventListener("load", async function () { if (window.I18n) await window.I18n.ready; demo(); });
})();
