// Zmiana rocznego rozkładu jazdy 13.12.2026 — pasek dla WSZYSTKICH na Tablicy i w Planerze (11.12–20.12).
// Przed 13.12: zapowiedź; od 13.12: „obowiązuje nowy rozkład”. ✕ chowa pasek (osobno dla każdej z dwóch wersji).
(function () {
  "use strict";
  var CHANGE = "2026-12-13", UNTIL = "2026-12-20";
  var today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date());
  if (today > UNTIL) return;
  var phase = today < CHANGE ? "pre" : "post", KEY = "ttBanner2027-" + phase;
  try { if (localStorage.getItem(KEY) === "1") return; } catch (e) {}
  var lang = String((document.documentElement && document.documentElement.lang) || "pl").slice(0, 2);
  var TX = {
    pl: { pre: "<b>Od niedzieli 13.12 nowy rozkład jazdy.</b> Część pociągów zmienia godziny i numery — przed wyjazdem sprawdź swoje połączenia.", post: "<b>Od 13.12 obowiązuje nowy rozkład jazdy.</b> Połączenia zapisane wcześniej mogą być nieaktualne — wyszukaj je ponownie.", mine: "Moje pociągi ›", plan: "Szukaj połączeń ›", close: "Zamknij" },
    en: { pre: "<b>New timetable from Sunday 13 Dec.</b> Some trains change times and numbers — check your connections before you travel.", post: "<b>The new timetable applies from 13 Dec.</b> Connections saved earlier may be out of date — search again.", mine: "My trains ›", plan: "Search connections ›", close: "Close" },
    de: { pre: "<b>Ab Sonntag, 13.12., neuer Fahrplan.</b> Manche Züge ändern Zeiten und Nummern — prüfe deine Verbindungen vor der Fahrt.", post: "<b>Seit 13.12. gilt der neue Fahrplan.</b> Früher gespeicherte Verbindungen können veraltet sein — such sie neu.", mine: "Meine Züge ›", plan: "Verbindungen suchen ›", close: "Schließen" },
    cs: { pre: "<b>Od neděle 13. 12. nový jízdní řád.</b> Některé vlaky mění časy a čísla — před cestou si ověř svá spojení.", post: "<b>Od 13. 12. platí nový jízdní řád.</b> Dříve uložená spojení mohou být neplatná — vyhledej je znovu.", mine: "Moje vlaky ›", plan: "Hledat spojení ›", close: "Zavřít" },
    es: { pre: "<b>Nuevo horario desde el domingo 13/12.</b> Algunos trenes cambian de hora y de número: revisa tus conexiones antes de viajar.", post: "<b>Desde el 13/12 rige el nuevo horario.</b> Las conexiones guardadas antes pueden estar desactualizadas: búscalas de nuevo.", mine: "Mis trenes ›", plan: "Buscar conexiones ›", close: "Cerrar" },
    uk: { pre: "<b>З неділі 13.12 новий розклад руху.</b> Частина поїздів змінює час і номери — перед поїздкою перевір свої з'єднання.", post: "<b>З 13.12 діє новий розклад руху.</b> Збережені раніше з'єднання можуть бути неактуальні — знайди їх знову.", mine: "Мої поїзди ›", plan: "Шукати з'єднання ›", close: "Закрити" }
  };
  var L = TX[lang] || TX.pl;
  var onPlaner = /^\/planer\//.test(location.pathname);
  var css = ".tt27{display:flex;gap:10px;align-items:flex-start;margin:10px auto 12px;max-width:720px;padding:11px 12px 11px 14px;border-radius:12px;"
    + "background:#1f2a44;border:1px solid #ffd400;color:#fff7d6;font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:left;box-sizing:border-box}"
    + ".tt27 .tt27-i{font-size:20px;line-height:1.1}.tt27 .tt27-t{flex:1}.tt27 a{display:inline-block;margin-top:6px;color:#ffd400;font-weight:800;text-decoration:none}"
    + ".tt27 button{flex:none;border:0;background:transparent;color:#cbd5e1;font-size:18px;line-height:1;padding:2px 4px;cursor:pointer;min-width:32px;min-height:32px}";
  // 11.12: anonimowe liczniki (usage.js — ładuje go menu, więc bywa gotowy chwilę później; autor jest w statystykach osobno)
  function hit(n, tries) { if (window.Usage) return window.Usage.hit(n); if ((tries || 0) < 20) setTimeout(function () { hit(n, (tries || 0) + 1); }, 500); }
  function mount() {
    var host = document.querySelector(onPlaner ? ".wrap" : ".container") || document.body;
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    var b = document.createElement("div"); b.className = "tt27"; b.setAttribute("role", "note");
    b.innerHTML = '<span class="tt27-i" aria-hidden="true">🗓️</span><div class="tt27-t">' + L[phase] + '<br><a href="' + (onPlaner ? "#" : "/moje-pociagi/") + '">' + (onPlaner ? L.plan : L.mine) + '</a></div><button type="button" aria-label="' + L.close + '">✕</button>';
    hit("act.tt27Shown");
    b.querySelector("a").addEventListener("click", function () { hit("act.tt27Link"); });
    b.querySelector("button").addEventListener("click", function () { hit("act.tt27Close"); b.remove(); try { localStorage.setItem(KEY, "1"); } catch (e) {} });
    if (onPlaner) b.querySelector("a").addEventListener("click", function (ev) { ev.preventDefault(); var f = document.getElementById("fromInput");
      if (f && !f.offsetParent && window.showPlannerTab) window.showPlannerTab("search");   // 17.12 (notatka 01uibg): na Moje › Połączenia formularz jest ukryty — najpierw przejdź do szukania
      var ed = document.getElementById("pv2Edit"); if (f && !f.offsetParent && ed) ed.click();   // formularz zwinięty po wyszukaniu — rozwiń
      if (f) { f.scrollIntoView({ block: "center" }); f.focus(); } });
    var h1 = host.querySelector("h1");
    if (h1 && h1.parentNode === host) h1.insertAdjacentElement("afterend", b); else host.insertBefore(b, host.firstChild);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
})();
