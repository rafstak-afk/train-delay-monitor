// TODO 357 (profil autora): rejestr ruchów mapy — co przesunęło widok i co było stuknięte. Zostaje w telefonie (localStorage „mapaRejestr”,
// ostatnie 150 wpisów); strona /notatka/ dołącza go do notatki dla Claude. Położenie zaokrąglone do 3 miejsc (~100 m).
(function () {
  var KEY = "mapaRejestr", MAX = 150, FRESH = 3 * 3600000;
  function on() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  function read() { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } }
  var log = null, last = "";
  function add(text) {
    if (!log) return;
    // powtórki pod rząd (kółko myszy, odświeżanie) — jeden wpis z licznikiem
    var e = log[log.length - 1];
    if (e && last === text) { e.n = (e.n || 1) + 1; e.at = Date.now(); }
    else { log.push({ at: Date.now(), t: text }); last = text; if (log.length > MAX) log.splice(0, log.length - MAX); }
    try { localStorage.setItem(KEY, JSON.stringify(log)); } catch (x) {}
  }
  function at(ll, z) { ll = L.latLng(ll); return ll.lat.toFixed(3) + "," + ll.lng.toFixed(3) + (z != null ? " z" + z : ""); }
  // skąd wywołano: „funkcja:linia” z trzech najbliższych miejsc poza tym plikiem i biblioteką mapy
  function from() {
    return String(new Error().stack || "").split("\n").slice(1).filter(function (l) { return !/mapa-rejestr|leaflet/.test(l); }).slice(0, 3).map(function (l) {
      var m = /(?:at\s+)?([^\s(@]*)[\s(@]*[^\s()]*?:(\d+):\d+\)?\s*$/.exec(l.trim()); return m ? (m[1] && m[1].indexOf("/") < 0 ? m[1] : "?") + ":" + m[2] : "";
    }).filter(Boolean).join(" < ");
  }
  function what(el) {
    if (!el || !el.closest) return "";
    var x = el.closest("button,a,.leaflet-marker-icon,#q,#sheet,#map") || el;
    return x.id ? "#" + x.id : (x.getAttribute("title") ? "„" + x.getAttribute("title").slice(0, 40) + "”" : x.tagName.toLowerCase() + "." + String(x.className && x.className.baseVal == null ? x.className : "").split(" ").slice(0, 2).join(".") + (x.textContent ? " „" + x.textContent.trim().slice(0, 30) + "”" : ""));
  }
  window.MapaRejestr = {
    attach: function (map) {
      if (!on()) return;
      log = read();
      var v = document.querySelector(".version-badge");
      add("— otwarcie mapy " + location.search + (v ? " " + v.textContent : "") + " okno " + innerWidth + "×" + innerHeight);
      var deep = 0;
      ["setView", "panBy", "panTo", "fitBounds", "setZoom", "setZoomAround", "flyTo", "flyToBounds", "panInside", "invalidateSize"].forEach(function (name) {
        var f = map[name]; if (!f) return;
        map[name] = function (a, b) {
          if (!deep) {
            var arg = "";
            try { arg = name === "setView" || name === "flyTo" || name === "panTo" ? at(a, b) : name === "fitBounds" || name === "flyToBounds" ? at(L.latLngBounds(a).getCenter()) : name === "panBy" ? String(L.point(a)) : ""; } catch (e) {}
            add("kod " + name + " " + arg + " · " + from());
          }
          deep++; try { return f.apply(this, arguments); } finally { deep--; }
        };
      });
      map.on("moveend", function () { add("widok " + at(map.getCenter(), map.getZoom())); });
      map.on("dragstart", function () { add("ręka: przeciąganie"); });
      document.addEventListener("pointerdown", function (e) { add("ręka: stuknięcie " + what(e.target)); }, { capture: true, passive: true });
      document.addEventListener("wheel", function () { add("ręka: kółko"); }, { capture: true, passive: true });
      document.addEventListener("keydown", function (e) { add("ręka: klawisz " + (e.key.length > 1 ? e.key : "znak")); }, { capture: true, passive: true });
      window.addEventListener("resize", function () { add("okno " + innerWidth + "×" + innerHeight); });
      window.addEventListener("popstate", function () { add("wstecz"); });
      document.addEventListener("visibilitychange", function () { add(document.hidden ? "karta ukryta" : "karta wróciła"); });
    },
    note: add,
    // tekst do notatki: ostatnie wpisy, tyle ile się zmieści; pusto, gdy mapa nie była otwierana od 3 godzin
    text: function (room) {
      var l = read(); if (!on() || !l.length || Date.now() - l[l.length - 1].at > FRESH) return "";
      var out = [], n = 0;
      for (var i = l.length - 1; i >= 0; i--) {
        var s = new Date(l[i].at).toLocaleTimeString("pl-PL") + " " + l[i].t + (l[i].n ? " ×" + l[i].n : "");
        if (n + s.length + 1 > room) break;
        out.unshift(s); n += s.length + 1;
      }
      return out.join("\n");
    }
  };
})();
