/* TODO 235 (15.12.2026, profil autora): 💡 „skąd ta nazwa?” przy nazwie pociągu.
   Dane: /data/nazwy-pociagow.json { names: { NAZWA: { d: opis z odnośnikami [tekst](https://pl.wikipedia.org/…), p: sure|prob|multi } } }.
   Użycie: element z atrybutem data-tn="MATEJKO" → NazwyPociagow.scan(root) dopisuje przycisk 💡, gdy znamy nazwę. */
(function () {
  function on() { return true; }   // 15.12: dla wszystkich
  var dataP = null;
  function load() {
    if (!dataP) dataP = fetch("/data/nazwy-pociagow.json").then(function (r) { return r.ok ? r.json() : { names: {} }; }).catch(function () { dataP = null; return { names: {} }; });
    return dataP;
  }
  function key(n) { return String(n || "").replace(/\(.*?\)/g, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim().toUpperCase(); }
  // 16.12 (partie 2–3): też „S1 BRYNICA”, „KD SPRINTER ŚNIEŻKA”; „ZKA 601 WETLINA”, „440 UZNAM”, „BIESZCZADY BIS”, „WIT STWOSZ SĄDECKI” → nazwa podstawowa
  function find(names, n) {
    if (!names || !n) return null;
    if (names[n]) return { k: n, it: names[n] };
    var b = n.replace(/^(ZKA\s+)?(S\d+(\/S\d+)?\s+)?((KD\s+)?(SUPER\s+)?SPRINTER\s+|KW\s+)?\d*\s*/, "").replace(/\s+BIS$/, "");
    if (names[b]) return { k: b, it: names[b] };
    var w = b.split(" "); if (w.length > 1 && names[w.slice(0, -1).join(" ")]) return { k: w.slice(0, -1).join(" "), it: names[w.slice(0, -1).join(" ")] };
    return null;
  }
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
    var note = it.p === "prob" ? "Najbardziej prawdopodobne wyjaśnienie — przewoźnik go nie podaje." : "";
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
        var n0 = key(el.getAttribute("data-tn")), hit = find(j.names, n0);
        if (!hit) return;
        var n = n0, it = hit.it;
        var b = document.createElement("button"); b.type = "button"; b.className = "tn-btn"; b.textContent = "💡";
        b.setAttribute("aria-label", "Skąd nazwa „" + n + "”?"); b.title = "Skąd ta nazwa?";
        b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); show(n, it); };
        el.insertAdjacentElement("afterend", b);
      });
    });
  }
  // 16.12 (TODO 235): na tablicy i w Moich pociągach nazwa pociągu (.train-name) sama jest przyciskiem 💡 — bez dodatkowego
  // miejsca w wąskiej kolumnie; kropkowane podkreślenie, stuknięcie nie otwiera wiersza
  var TN_CSS = ".train-name.tn-tap{text-decoration:underline dotted;text-underline-offset:3px;cursor:help}";
  function scanNames(root) {
    if (!on()) return;
    var els = (root || document).querySelectorAll(".train-name:not([data-tn-done])");
    if (!els.length) return;
    load().then(function (j) {
      if (!document.getElementById("tnCss2")) { var st = document.createElement("style"); st.id = "tnCss2"; st.textContent = TN_CSS; document.head.appendChild(st); }
      Array.prototype.forEach.call(els, function (el) {
        el.setAttribute("data-tn-done", "1");
        var n0 = key(el.textContent), hit = n0.length > 2 && find(j.names, n0);
        if (!hit) return;
        el.classList.add("tn-tap"); el.setAttribute("role", "button"); el.tabIndex = 0;
        el.setAttribute("aria-label", n0 + " — skąd ta nazwa?"); el.title = "💡 Skąd ta nazwa?";
        var go = function (e) { e.preventDefault(); e.stopPropagation(); show(n0, hit.it); };
        el.addEventListener("click", go);
        el.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") go(e); });
      });
    });
  }
  var raf = 0;
  function watch() {
    scanNames(document);
    new MutationObserver(function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; scanNames(document); }); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
  window.NazwyPociagow = { scan: scan, on: on };
  // skrypt ładuje się z defer — strona mogła się już narysować
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { scan(document); }); else scan(document);
  window.addEventListener("load", function () { setTimeout(function () { scan(document); }, 300); });
})();
