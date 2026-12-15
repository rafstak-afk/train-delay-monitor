/* TODO 235 (15.12.2026, profil autora): 💡 „skąd ta nazwa?” przy nazwie pociągu.
   Dane: /data/nazwy-pociagow.json { names: { NAZWA: { d: opis z odnośnikami [tekst](https://pl.wikipedia.org/…), p: sure|prob|multi } } }.
   Użycie: element z atrybutem data-tn="MATEJKO" → NazwyPociagow.scan(root) dopisuje przycisk 💡, gdy znamy nazwę. */
(function () {
  function on() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  var dataP = null;
  function load() {
    if (!dataP) dataP = fetch("/data/nazwy-pociagow.json").then(function (r) { return r.ok ? r.json() : { names: {} }; }).catch(function () { dataP = null; return { names: {} }; });
    return dataP;
  }
  function key(n) { return String(n || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim().toUpperCase(); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  // opis → HTML: tylko odnośniki do Wikipedii stają się linkami, reszta to zwykły tekst
  function descHtml(d) {
    var out = "", re = /\[([^\]\n]{1,120})\]\((https:\/\/(?:pl|en)\.wikipedia\.org\/wiki\/[^)\s]+)\)/g, last = 0, m;
    while ((m = re.exec(d))) { out += esc(d.slice(last, m.index)) + '<a href="' + esc(m[2]) + '" target="_blank" rel="noopener">' + esc(m[1]) + "</a>"; last = re.lastIndex; }
    return out + esc(d.slice(last));
  }
  var CSS = ".tn-btn{background:none;border:1px solid #3b5068;border-radius:8px;padding:1px 6px;margin-left:6px;font-size:15px;cursor:pointer;vertical-align:middle;color:inherit}" +
    ".tn-pop{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);width:min(520px,calc(100% - 24px));background:#1b2a3a;color:#e8eef5;border:1px solid #3b5068;border-radius:14px;padding:14px 16px 12px;z-index:9999;box-shadow:0 10px 30px rgba(0,0,0,.5);font:15px/1.45 Arial,sans-serif}" +
    ".tn-pop h3{margin:0 0 6px;font-size:17px}.tn-pop a{color:#7cc4ff}.tn-pop .tn-m{color:#9fb1c4;font-size:12.5px;margin-top:8px}.tn-pop .tn-x{position:absolute;right:8px;top:6px;background:none;border:0;color:#cfd8e3;font-size:20px;cursor:pointer}";
  function css() { if (document.getElementById("tnCss")) return; var s = document.createElement("style"); s.id = "tnCss"; s.textContent = CSS; document.head.appendChild(s); }
  function show(name, it) {
    css();
    var old = document.getElementById("tnPop"); if (old) old.remove();
    var p = document.createElement("div"); p.id = "tnPop"; p.className = "tn-pop"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Skąd nazwa pociągu " + name);
    var note = it.p === "multi" ? "Nazwa ma kilka możliwych znaczeń — przewoźnik nie podaje, o które chodzi." : it.p === "prob" ? "Najbardziej prawdopodobne wyjaśnienie — przewoźnik go nie podaje." : "";
    p.innerHTML = '<button type="button" class="tn-x" aria-label="Zamknij">×</button><h3><span aria-hidden="true">💡</span> Skąd nazwa „' + esc(name) + '”?</h3><div>' + descHtml(it.d) + "</div>" +
      (note ? '<div class="tn-m">' + esc(note) + "</div>" : "") + '<div class="tn-m">Opis: Czy zdążę? · odnośniki: Wikipedia</div>';
    p.querySelector(".tn-x").onclick = function () { p.remove(); };
    document.body.appendChild(p);
    p.querySelector(".tn-x").focus();
  }
  function scan(root) {
    if (!on()) return;
    var els = (root || document).querySelectorAll("[data-tn]:not([data-tn-done])");
    if (!els.length) return;
    load().then(function (j) {
      css();
      Array.prototype.forEach.call(els, function (el) {
        el.setAttribute("data-tn-done", "1");
        var n = key(el.getAttribute("data-tn")), it = j.names && j.names[n];
        if (!it) return;
        var b = document.createElement("button"); b.type = "button"; b.className = "tn-btn"; b.textContent = "💡";
        b.setAttribute("aria-label", "Skąd nazwa „" + n + "”?"); b.title = "Skąd ta nazwa?";
        b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); show(n, it); };
        el.insertAdjacentElement("afterend", b);
      });
    });
  }
  window.NazwyPociagow = { scan: scan, on: on };
  // skrypt ładuje się z defer — strona mogła się już narysować
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { scan(document); }); else scan(document);
  window.addEventListener("load", function () { setTimeout(function () { scan(document); }, 300); });
})();
