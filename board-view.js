// ===== TODO 204 (29.12.2026): wygląd ekranów — Pełny / Lite / Własny. Na razie TYLKO PROFIL AUTORA.
// Pełny/Lite działa na wszystkich ekranach (viewModeTel/Komp), „Własny” ustawia się osobno na każdym; obowiązuje nowszy zapis.
// Nie chowamy: opóźnień, odwołań, alarmów, komunikatów przewoźnika, głównych pól i przycisków, dolnego paska.
// Makiety: notatki/raporty/204/. Osobny wybór dla wąskiego (telefon) i szerokiego ekranu: boardViewTel / boardViewKomp
// w telefonie i w profilu (jeden klucz na zapis, nowszy wygrywa). Domyślnie „Pełny” — nic nie znika bez wyboru.
// Nie da się ukryć: wyszukiwarki, alarmu o opóźnieniach, dolnego paska.
(function () {
  "use strict";
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  if (ls("showVersionBadge") !== "1") return;   // wydanie dla wszystkich: usunąć tę linię
  var H = document.documentElement;

  // [id, selektor, opis (klucz index.bv.item_<id>), czy ukryte w Lite]
  var TOUR = ["tour", ".tutorial-demo-btn", "🎓 Samouczek", 1], LANG = ["lang", "#langSwitchBtn", "🌐 Język", 1], CHAT = ["chat", "#chatAssistantFab", "💬 Asystent", 1];
  var SCREENS = {
    board: { box: ".container", items: [
      ["date", ".v4-now", "Data i godzina w nagłówku", 1], TOUR, LANG,
      ["bell", "#v4Bell", "🔔 Włączanie alarmu", 1], ["when", ".v2-cal", "📅 Inna data i godzina", 1], ["more", "#v3MoreBtn", "⋯ Więcej opcji", 1],
      ["favs", "#v2Stations", "★ Ulubione stacje", 0], ["near", ".v4-near", "📍 Najbliższa stacja", 0], ["favStar", "#favStar", "☆ Przycisk „Ulubiona”", 0],
      ["watch", "#watchStationBtn", "👁 Obserwuj w tle", 0], ["bikes", "#bikesNear", "🚲 Metrorower w pobliżu", 1],
      ["name", "#apiDeparturesBody .train-name", "Linia i nazwa pociągu", 0], ["via", "#apiDeparturesBody .direction-via", "„przez …” (stacje po drodze)", 0],
      ["track", "#apiDeparturesBody .mobile-track", "Numer toru (telefon)", 0], ["cal", "#apiDeparturesBody .btn-cal:not(.mt-star)", "📅 Przy pociągu", 1],
      ["star", "#apiDeparturesBody .mt-star", "☆ Przy pociągu", 1], CHAT,
      ["tile", "#apiDeparturesBody tr.row-clickable", "Prosty kafelek (szczegóły po stuknięciu)", 1, "tile"]] },
    planner: { box: ".wrap", items: [
      ["sub", ".uni-sub", "Podtytuł", 1], ["tabs", "#pv2Seg", "Zakładki Rozkłady i Mapa", 0], ["loc", ".field-loc", "◎ Moje położenie", 0],
      ["adv", "#adv339, #pv2Adv", "⚙️ Czas na przesiadkę", 1], ["prefs", ".gz-prefs", "🎛️ Moje preferencje", 1], ["chips", ".uni-chips", "Filtry wyników", 0],
      ["actions", ".itin-actions", "Zapisz / Do dziennika / Pilnuj", 0], ["more", ".uni-more", "Szczegóły i trasa", 0], ["badge", ".itin-badge", "Etykieta „bez przesiadki”", 0],
      ["name", ".uni-leg small, .leg-train-name", "Numer pociągu w wynikach", 1], TOUR, LANG, CHAT,
      ["tile", ".uni-list .card.v2c, #resultsList .entry", "Prosty kafelek (szczegóły po stuknięciu)", 1, "tile"]] },
    moje: { box: ".wrap", items: [
      ["sub", "#mojeSub", "Podtytuł", 1], ["fav", "#tpCard", "⭐ Ulubione", 0], ["jade", "#tpJade", "🚏 Jadę tym", 0], ["info", "#pv2GInfo", "ⓘ Objaśnienie", 1],
      ["push", ".gv-push", "🔔 Zachęta do powiadomień", 1], TOUR, LANG, CHAT] },
    trains: { box: ".app", items: [
      ["sub", "#mojeSub", "Podtytuł", 1], ["fav", "#tpCard", "⭐ Ulubione", 0], ["jade", "#tpJade", "🚏 Jadę tym", 0], ["time", "#mp2Time", "Godzina odświeżenia", 1], TOUR, LANG, CHAT] },
    train: { box: ".wrap", items: [
      ["diag", "#trainHealth", "Czas danych i diagnostyka", 1], ["why", ".h114 .tn-btn", "💡 Skąd ta nazwa", 1], ["star", "#mtStarBtn", "☆ Do Moich pociągów", 0],
      ["legend", "#content details.legend", "ⓘ Szczegóły z PLK", 1], ["rot", ".rot-note", "🔁 Skąd przyjeżdża skład", 0], ["savetrip", "#save176", "📓 Zapisz przejazd", 1], TOUR, LANG, CHAT] },
    lines: { box: ".wrap", items: [
      ["tabs", ".rz-seg", "Zakładki Połączenia i Mapa", 0], ["areas", "#areas", "Wybór miasta", 0], ["days", "#days", "Dzień i godzina", 0],
      ["note", "#app .note", "Opis źródeł rozkładu", 1], TOUR, LANG, CHAT] },
    map: { box: "#body", noFoot: true, items: [
      ["bus", "#bus", "🚌 Pojazdy na mapie", 0], ["rail", "#rail", "🚆 Stacje na mapie", 0], ["center", "#center", "⌖ Wyśrodkuj", 1], ["note", "#body .note", "Opis źródeł", 1]] },
    journal: { box: ".wrap", items: [
      ["sub", ".h114s", "Podtytuł", 1], ["info", ".info-dot", "ⓘ Objaśnienie", 1], ["routes", "#tripsPanel", "🛤️ Ulubione trasy", 0], TOUR, LANG, CHAT] },
    profile: { box: ".wrap", items: [
      ["sub", ".h114s", "Podtytuł", 1], ["hint", ".panel .hint", "Podpowiedzi w ramkach", 1], ["how", ".wrap details", "ⓘ Jak to działa", 1], TOUR, LANG, CHAT] }
  };
  function screenId() {
    var p = location.pathname;
    if (p === "/" || p === "/index.html") return "board";
    if (p.indexOf("/planer") === 0) return /^#(polaczenia|pilnowane|zapisane)/.test(location.hash) ? "moje" : "planner";
    var m = { "/moje-pociagi": "trains", "/train": "train", "/rozklady": "lines", "/mapa": "map", "/dziennik": "journal", "/profil": "profile" };
    for (var k in m) if (p.indexOf(k) === 0) return m[k];
    return "";
  }
  var SC = "", ITEMS = [], BY = {};
  function setScreen() {
    SC = screenId(); var sc = SCREENS[SC]; ITEMS = sc ? sc.items.filter(function (i) { return !(SC === "board" && i[4] === "tile" && window.innerWidth > 760); }) : []; BY = {}; ITEMS.forEach(function (i) { BY[i[0]] = i; });
  }

  function T(k, def, p) {
    var v = null; try { v = window.I18n && I18n.t("index.bv." + k, p); } catch (e) {}
    if (!v || v === "index.bv." + k) v = def;
    return p ? v.replace("{n}", p.n) : v;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function label(id) { return T("item_" + (SC === "board" || id === "tour" || id === "lang" || id === "chat" ? id : SC + "_" + id), BY[id][2]); }

  // ---------- stan ----------
  function dev() { return window.matchMedia && matchMedia("(max-width: 700px)").matches ? "Tel" : "Komp"; }
  function gKey() { return "viewMode" + dev(); }
  function sKey() { return (SC === "board" ? "boardView" : "view_" + SC) + dev(); }
  function read(k) {
    var o = null; try { o = JSON.parse(ls(k) || "null"); } catch (e) {}
    var m = o && (o.m === "lite" || o.m === "own") ? o.m : "full";
    return { m: m, h: (o && Array.isArray(o.h) ? o.h : []).map(String), t: (o && o.t) || 0, c: !!(o && o.c) };
  }
  function state() { var g = read(gKey()), s = read(sKey()), r = s.t > g.t ? s : g; r.c = g.c || s.c; return r; }
  function hiddenIds(s) { return s.m === "lite" ? ITEMS.filter(function (i) { return i[3]; }).map(function (i) { return i[0]; }) : s.m === "own" ? s.h.filter(function (id) { return !!BY[id]; }) : []; }
  function save(k, s) {
    s.t = Date.now(); s.c = true;   // c = właściciel już wybierał (karta „Nowość” nie wraca)
    lset(k, JSON.stringify(s));
    try { if (window.ProfileSync && ProfileSync.getToken()) { var p = {}; p[k] = s; ProfileSync.push(p); } } catch (e) {}
  }
  var pulledAt = 0;
  function pull() {
    if (edit || !window.ProfileSync || !ProfileSync.getToken() || Date.now() - pulledAt < 60000) return;
    pulledAt = Date.now();
    ProfileSync.pull().then(function (d) {
      var ch = false;
      if (d && !edit) [gKey(), sKey()].forEach(function (k) { if (d[k] && (d[k].t || 0) > read(k).t) { lset(k, JSON.stringify(d[k])); ch = true; } });
      if (ch) apply();
    }).catch(function () {});
  }

  // ---------- style ----------
  function itemCss() { return ITEMS.map(function (i) {
    var sel = i[1];
    if (i[4] === "tile") return "html.bv-edit " + i[1].split(",").join(",html.bv-edit ") + "{outline:2px dashed #ffd400!important;outline-offset:2px}";
    return "html.bv-h-" + i[0] + ":not(.bv-peek) " + sel + "{display:none!important}" +
      "html.bv-edit " + sel + "{outline:2px dashed #ffd400!important;outline-offset:2px}" +
      "html.bv-edit.bv-x-" + i[0] + " " + sel + "{outline-color:#8494a8!important;opacity:.3!important}";
  }).join("") + (SC === "board" ? TILE_B : SC === "planner" ? TILE_P : ""); }

  // ---------- prosty kafelek (makieta 3): godzina, opóźnienie, odwołanie, kierunek, linia, peron; reszta po stuknięciu ----------
  var B = "html.bv-h-tile:not(.bv-peek) #apiDeparturesBody tr.row-clickable:not(.bv-open) ";
  var BO = "html.bv-h-tile #apiDeparturesBody tr.row-clickable.bv-open.bv-open ";
  var TILE_B = ".bv-lb,.bv-go{display:none}@media(max-width:760px){" +
    B + ".mobile-layout{grid-template-columns:70px 30px minmax(0,1fr) 40px!important}" +
    B + ".mobile-train," + B + ".direction-via," + B + ".mobile-track," + B + ".b208act," + B + ".mobile-side .btn-cal{display:none!important}" +
    B + ".bv-lb{display:inline-block;font-size:12px;color:#b8c6d6;margin-top:2px}" +
    B + ".mobile-platform::after{content:attr(data-bvpl);display:block;font-size:10px;font-weight:400;color:#b8c6d6}" +
    BO + ".btn-cal.btn-cal{display:inline-flex!important}" +
    BO + ".bv-go{display:inline-block;margin-top:6px;border:1px solid #46617d;border-radius:8px;padding:8px 12px;font-size:13px;color:#fff;text-decoration:none}" +
    "html.bv-h-tile #apiDeparturesBody tr.row-clickable.bv-open{outline:2px solid #0b7ad8}}";
  var P = "html.bv-h-tile:not(.bv-peek) .uni-list .entry:not(.bv-open) ", C = "html.bv-h-tile:not(.bv-peek) .uni-list .card.v2c.s-ok:not(.bv-open) ";
  var TILE_P = P + ".uni-kind," + P + ".itin-actions," + P + ".itin-legs," + P + ".uni-more," + P + ".uni-leg:not(.uni-x){display:none!important}" +
    C + ".uni-kind," + C + ".v3-cd," + C + ".v3-ends," + C + ".v3-chain," + C + ".f-meta+div{display:none!important}" +
    "html.bv-h-tile .uni-list .entry,html.bv-h-tile .uni-list .card.v2c{cursor:pointer}" +
    "html.bv-h-tile .uni-list .bv-open{outline:2px solid #0b7ad8}";

  var openKeys = {};
  function tileOn() { return H.classList.contains("bv-h-tile") && !H.classList.contains("bv-peek"); }
  function cardKey(el) {
    var a = el.querySelector("a.train-main"); if (a) return a.getAttribute("href");
    var t = el.querySelector(".itin-head,.v3-top,h3"); return t ? t.textContent + "|" + ((el.querySelector(".itin-legs,.v3-chain") || {}).textContent || "") : "";
  }
  function decorate() {
    if (SC === "board") [].forEach.call(document.querySelectorAll("#apiDeparturesBody tr.row-clickable"), function (tr) {
      var dir = tr.querySelector(".mobile-direction"), main = tr.querySelector(".mobile-train .train-main"); if (!dir || !main) return;
      if (!dir.querySelector(".bv-lb")) {
        var name = ((tr.querySelector(".mobile-train .train-name") || {}).textContent || "").trim(), cat = main.textContent.trim().split(" ")[0];
        // linia (S1, S5 GÓRAL…) tak jak na peronie; dla dalekobieżnych kategoria, żeby nikt nie wsiadł do IC z biletem na Os
        var lb = /^(S|R|K|KD)\s?\d/.test(name) ? name : /^(Os|OsP)$/.test(cat) ? "" : cat;
        var sp = document.createElement("div"); sp.className = "bv-lb"; sp.textContent = lb;
        dir.insertBefore(sp, dir.querySelector(".direction-via"));
        var go = document.createElement("a"); go.className = "bv-go"; go.href = main.getAttribute("href"); go.textContent = T("go", "Bieg pociągu ›"); dir.appendChild(go);
      }
      var pl = tr.querySelector(".mobile-platform"), lbl = pl && pl.textContent.trim() ? T("plat", "peron") : "";
      if (pl && pl.getAttribute("data-bvpl") !== lbl) pl.setAttribute("data-bvpl", lbl);
      tr.classList.toggle("bv-open", !!openKeys[cardKey(tr)]);
    });
    if (SC === "planner") [].forEach.call(document.querySelectorAll(".uni-list .entry,.uni-list .card.v2c"), function (el) {
      // opóźnienia i ostrzeżenia siedzą w szczegółach — taki kafelek zostaje rozwinięty
      var warn = el.classList.contains("entry") && [].some.call(el.querySelectorAll(".itin-legs .tl-d,.itin-legs .status-note,.itin-legs .plan-strike"), function (x) { return /[1-9]|odwo/i.test(x.textContent); });
      var want = warn || !!openKeys[cardKey(el)];
      if (el.classList.contains("bv-open") !== want) el.classList.toggle("bv-open", want);
    });
  }
  // stuknięcie w kafelek rozwija go zamiast od razu otwierać bieg pociągu (przyciski i odnośniki działają jak zwykle)
  document.addEventListener("click", function (e) {
    if (edit || !tileOn() || !e.target.closest) return;
    if (e.target.closest("button,a,input,label,select,summary,[role=link],[role=button],.train-name")) return;
    var el = e.target.closest(SC === "board" ? "#apiDeparturesBody tr.row-clickable" : SC === "planner" ? ".uni-list .entry,.uni-list .card.v2c" : "#bvNone");
    if (!el || (SC === "board" && window.innerWidth > 760)) return;
    e.preventDefault(); e.stopPropagation();
    var k = cardKey(el), on = !el.classList.contains("bv-open");
    openKeys[k] = on; el.classList.toggle("bv-open", on);
  }, true);

  var css = "html.bv-edit body{padding-top:64px!important}" +   // miejsce na 🎓 🌐 🔔 nad paskiem edycji
    "#bvCard,#bvBar{box-sizing:border-box;background:#16273b;border:1px solid #34495e;border-radius:12px;color:#fff;text-align:left;font:14px/1.4 system-ui,Arial,sans-serif}" +
    "#bvCard{margin:8px auto;padding:12px;max-width:520px}#bvCard h3{margin:0 0 8px;font-size:15px}#bvCard p{margin:8px 0 0;font-size:12.5px;color:#b8c6d6}" +
    ".bv-row{display:flex;gap:8px}.bv-row button{flex:1}" +
    "#bvCard button,#bvBar button,#bvFoot button{min-height:44px;border-radius:10px;border:1px solid #46617d;background:#1f3247;color:#fff;font:700 13px system-ui,Arial,sans-serif;padding:6px 10px;cursor:pointer;width:auto;margin:0}" +
    "#bvCard button[aria-pressed=true]{background:#ffd400;border-color:#ffd400;color:#111827}" +
    "#bvBar{position:sticky;top:6px;z-index:9999;padding:10px 12px;margin:0 auto 10px;max-width:620px;box-shadow:0 8px 24px rgba(0,0,0,.45)}" +
    "#bvBar .bv-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-weight:800}#bvBar .bv-done{background:#ffd400;border-color:#ffd400;color:#111827}" +
    "#bvBar p{margin:4px 0 8px;font-size:12.5px;color:#b8c6d6}#bvList{max-height:40vh;overflow:auto;margin-top:8px}" +
    "#bvList label{display:flex;gap:10px;align-items:center;min-height:40px;border-bottom:1px solid #2a3d52;cursor:pointer}#bvList input{width:20px;height:20px;margin:0;flex:0 0 auto}" +
    "#bvFoot{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:10px 0 4px}#bvFoot button{background:none;font-weight:600;font-size:12.5px;color:#9cc2f7;border-color:transparent;min-height:40px}" +
    "#bvEyes button{position:fixed;z-index:9999;width:30px;height:30px;padding:0;margin:0;min-width:0;border-radius:15px;border:2px solid #101820;background:#ffd400;color:#111;font-size:14px;line-height:1;cursor:pointer}" +
    "#bvEyes button[aria-pressed=true]{background:#8494a8}";
  var st = document.createElement("style"); st.id = "board-view-css"; document.head.appendChild(st);
  var st2 = document.createElement("style"); st2.textContent = css + "#bvCard.bv-float{position:fixed;left:8px;right:8px;bottom:80px;z-index:10000}"; document.head.appendChild(st2);
  function screenCss() { st.textContent = itemCss(); }

  // ---------- zastosowanie ----------
  var edit = false, draft = null, eyes = null, raf = 0;
  function apply() {
    var s = edit ? { m: "own", h: draft } : state(), h = hiddenIds(s);
    ITEMS.forEach(function (i) {
      var on = h.indexOf(i[0]) >= 0;
      H.classList.toggle("bv-h-" + i[0], !edit && on);
      H.classList.toggle("bv-x-" + i[0], edit && on);
    });
    if (!h.length) H.classList.remove("bv-peek");
    decorate(); foot(); card();
    if (edit) paintEyes();
  }

  function foot() {
    var sc = SCREENS[SC]; if (!sc) return;
    var f = document.getElementById("bvFoot");
    if (sc.noFoot) { if (f) f.remove(); return; }
    var panel = SC === "board" && document.getElementById("apiPanel"), box = panel ? panel.parentNode : document.querySelector(sc.box); if (!box) return;
    if (!f) { f = document.createElement("div"); f.id = "bvFoot"; if (panel) box.insertBefore(f, panel.nextSibling); else box.appendChild(f); }
    f.style.display = edit ? "none" : "";
    var n = hiddenIds(state()).length, peek = H.classList.contains("bv-peek");
    var html = '<button type="button" data-bv="edit">✏️ ' + esc(T("edit", "Dostosuj widok")) + "</button>" +
      (n ? '<button type="button" data-bv="peek" aria-pressed="' + peek + '">' + esc(peek ? T("unpeek", "Ukryj z powrotem") : T("peek", "Ukryte: {n} · pokaż", { n: n })) + "</button>" : "");
    if (f.innerHTML !== html) f.innerHTML = html;
  }

  function choices(sel) {
    return [["full", T("full", "Pełny")], ["lite", "Lite"], ["own", T("own", "Własny") + " ✏️"]].map(function (c) {
      return '<button type="button" data-bv="' + c[0] + '" aria-pressed="' + (sel === c[0]) + '">' + esc(c[1]) + "</button>";
    }).join("");
  }
  // Karta: jednorazowo (od drugiej wizyty albo z profilem) i na życzenie z Menu
  var asked = false;
  function card() {
    var sc = SCREENS[SC]; if (!sc) return;
    var panel = SC === "board" && document.getElementById("apiPanel"), box = document.querySelector(sc.box);
    var c = document.getElementById("bvCard"), s = state();
    var auto = SC === "board" && !s.c && ls("bvCardClosed") !== "1" && (Number(ls("bvVisits")) >= 2 || !!ls("profileToken"));
    if (edit || !(asked || auto)) { if (c) c.remove(); return; }
    if (!c) { c = document.createElement("div"); c.id = "bvCard"; c.setAttribute("role", "region");
      var tw = panel && panel.querySelector(".table-wrap"); if (tw) tw.parentNode.insertBefore(c, tw); else if (box && !sc.noFoot) box.insertBefore(c, box.firstChild); else { c.className = "bv-float"; document.body.appendChild(c); } }   // nad listą: na telefonie widać ją po przewinięciu do odjazdów
    var html = "<h3>" + esc(s.c || asked ? "🎨 " + T("title", "Wygląd aplikacji") : "✨ " + T("news", "Nowość: wybierz wygląd tablicy")) + "</h3>" +
      '<div class="bv-row">' + choices(s.m) + "</div><p>" + esc(T("where", "Pełny i Lite działają na wszystkich ekranach. Zmienisz to w Menu ☰ → Wygląd.")) + "</p>" +
      '<div class="bv-row" style="margin-top:8px"><button type="button" data-bv="close">✕ ' + esc(T("close", "Zamknij")) + "</button></div>";
    if (c.innerHTML !== html) c.innerHTML = html;
  }

  // ---------- edycja ----------
  function startEdit() {
    var s = state();
    edit = true; draft = hiddenIds(s).slice(); asked = false; H.classList.remove("bv-peek"); H.classList.add("bv-edit");
    var bar = document.createElement("div"); bar.id = "bvBar";
    bar.innerHTML = '<div class="bv-top"><span>✏️ ' + esc(T("edit", "Dostosuj widok")) + '</span><span><button type="button" data-bv="cancel">' + esc(T("cancel", "Anuluj")) + '</button> <button type="button" class="bv-done" data-bv="done">' + esc(T("done", "Gotowe")) + " ✓</button></span></div>" +
      "<p>" + esc(T("hint", "Stuknij 👁, żeby schować. Wyszukiwarka, alarm i dolny pasek zostają zawsze.")) + "</p>" +
      '<div class="bv-row"><button type="button" data-bv="list" aria-expanded="false">☰ ' + esc(T("list", "Lista elementów")) + '</button><button type="button" data-bv="reset">' + esc(T("reset", "Przywróć wszystko")) + "</button></div><div id=\"bvList\" hidden></div>";
    var box = SC === "map" ? document.body : document.querySelector(SCREENS[SC].box) || document.body;
    box.insertBefore(bar, box.firstChild);
    eyes = document.createElement("div"); eyes.id = "bvEyes"; document.body.appendChild(eyes);
    window.scrollTo(0, 0);
    apply(); fillList();
  }
  function endEdit(keep) {
    var h = draft; edit = false; H.classList.remove("bv-edit");
    ["bvBar", "bvEyes"].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); });
    eyes = null;
    if (keep) { save(sKey(), { m: h.length ? "own" : "full", h: h }); hit("bv_saveOwn"); }
    apply();
  }
  function fillList() {
    var l = document.getElementById("bvList"); if (!l) return;
    l.innerHTML = ITEMS.map(function (i) {
      return '<label><input type="checkbox" data-bvi="' + i[0] + '"' + (draft.indexOf(i[0]) < 0 ? " checked" : "") + "> " + esc(label(i[0])) + "</label>";
    }).join("");
  }
  function toggle(id) {
    var at = draft.indexOf(id);
    if (at < 0) draft.push(id); else draft.splice(at, 1);
    apply(); fillList();
  }
  // 👁 przy pierwszym widocznym wystąpieniu elementu (w odjazdach: przy pierwszym pociągu — działa na całą listę)
  function paintEyes() {
    if (!eyes) return;
    var placed = [];
    ITEMS.forEach(function (i) {
      var el = [].filter.call(document.querySelectorAll(i[1]), function (e) { return e.getClientRects().length && e.getBoundingClientRect().width > 0 && (e.textContent.trim() || e.tagName !== "DIV"); })[0];
      var b = eyes.querySelector('[data-bve="' + i[0] + '"]');
      var r = el && (i[0] === "favs" && el.lastElementChild ? el.lastElementChild : el).getBoundingClientRect(), bar = document.getElementById("bvBar").getBoundingClientRect();
      if (!r || r.bottom < 0 || r.top > innerHeight || (r.top < bar.bottom - 8 && r.bottom > bar.top && r.left < bar.right && r.right > bar.left)) { if (b) b.style.display = "none"; return; }
      if (!b) { b = document.createElement("button"); b.type = "button"; b.setAttribute("data-bve", i[0]); eyes.appendChild(b); }
      if (i[4] === "tile") r = { right: r.left + 34, top: r.top, bottom: r.bottom };   // lewy górny róg kafelka, żeby nie zasłaniać innych 👁
      var x = Math.max(2, Math.min(innerWidth - 32, r.right - 18)), y = Math.max(2, i[0] === "cal" || i[0] === "star" ? r.bottom - 12 : r.top - 14);
      placed.forEach(function (p) { if (Math.abs(p[0] - x) < 30 && Math.abs(p[1] - y) < 30) x = Math.max(2, p[0] - 32); });
      placed.push([x, y]);
      var off = draft.indexOf(i[0]) >= 0;
      b.style.display = ""; b.style.left = x + "px"; b.style.top = y + "px";
      b.setAttribute("aria-pressed", String(off)); b.setAttribute("aria-label", label(i[0])); b.title = label(i[0]);
      var ic = off ? "🚫" : "👁"; if (b.textContent !== ic) b.textContent = ic;
    });
  }

  function hit(n) { try { if (window.Usage) Usage.hit("act." + n); } catch (e) {} }
  function choose(m) {
    var s = state();
    if (m === "own") { asked = false; if (!s.c) { var g = read(gKey()); g.c = true; lset(gKey(), JSON.stringify(g)); } hit("bv_own"); startEdit(); return; }
    asked = false; H.classList.remove("bv-peek"); save(gKey(), { m: m, h: [] }); hit("bv_" + m); apply();
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-bv],[data-bve]") : null;
    if (t && t.hasAttribute("data-bve")) { e.preventDefault(); e.stopPropagation(); toggle(t.getAttribute("data-bve")); return; }
    if (!t) {
      // w trakcie edycji stuknięcie w element przełącza go zamiast uruchamiać; reszta tablicy nie reaguje
      if (!edit || e.target.closest("#bvBar,.cz-nav,.burger-wrap")) return;
      e.preventDefault(); e.stopPropagation();
      for (var i = 0; i < ITEMS.length; i++) if (e.target.closest(ITEMS[i][1])) { toggle(ITEMS[i][0]); return; }
      return;
    }
    var a = t.getAttribute("data-bv");
    e.preventDefault(); e.stopPropagation();
    if (a === "full" || a === "lite" || a === "own") choose(a);
    else if (a === "close") { asked = false; lset("bvCardClosed", "1"); apply(); }
    else if (a === "edit") startEdit();
    else if (a === "peek") { H.classList.toggle("bv-peek"); apply(); }
    else if (a === "done") endEdit(true);
    else if (a === "cancel") endEdit(false);
    else if (a === "reset") { draft = []; apply(); fillList(); }
    else if (a === "list") { var l = document.getElementById("bvList"); l.hidden = !l.hidden; t.setAttribute("aria-expanded", String(!l.hidden)); }
  }, true);
  document.addEventListener("change", function (e) { var id = e.target.getAttribute && e.target.getAttribute("data-bvi"); if (id && edit) toggle(id); });
  document.addEventListener("keydown", function (e) { if (edit && e.key === "Escape") endEdit(false); });

  function later() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (edit) paintEyes(); else { decorate(); foot(); card(); } }); }
  window.BoardView = { open: function () { if (edit || !SCREENS[SC]) return; asked = true; apply(); var c = document.getElementById("bvCard"); if (c) c.scrollIntoView({ block: "center" }); } };

  function start() {
    try { if (!sessionStorage.getItem("bvVisit")) { sessionStorage.setItem("bvVisit", "1"); lset("bvVisits", String((Number(ls("bvVisits")) || 0) + 1)); } } catch (e) {}
    setScreen(); screenCss(); apply();
    window.addEventListener("hashchange", function () {
      if (screenId() === SC) return;
      if (edit) endEdit(false);
      ITEMS.forEach(function (i) { H.classList.remove("bv-h-" + i[0]); }); H.classList.remove("bv-peek"); asked = false;
      ["bvFoot", "bvCard"].forEach(function (id) { var e = document.getElementById(id); if (e) e.remove(); });
      setScreen(); screenCss(); apply();
    });
    if (/[?&]widok=1\b/.test(location.search)) window.BoardView.open();
    new MutationObserver(later).observe(SC === "map" ? document.getElementById("sheet") || document.body : document.body, { childList: true, subtree: true });
    window.addEventListener("scroll", later, { passive: true }); window.addEventListener("resize", function () { apply(); });
    if (window.I18n && I18n.ready) I18n.ready.then(apply);
    window.addEventListener("langchange", apply);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") pull(); });
    setTimeout(pull, 1500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
