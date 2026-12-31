// TODO 400 (31.12.2026): „Ostatnio wybierane” w polach z wpisywaniem — najpierw 📍 najbliższa stacja, potem najczęściej wybierane.
// Dla wszystkich od v10.321. Liczniki tylko w tym urządzeniu (bez zapisów w KV). Rodzaje: "r" stacja kolejowa, "s" przystanek.
// Położenie tylko wtedy, gdy zgoda już jest — sam dotyk pola nigdy o nią nie pyta.
(function () {
  "use strict";
  var KEY = "czPicksV1", MAX = 60;
  function on() { return true; }
  function tx(k, d) { try { var v = window.I18n && I18n.t("picks." + k); return v && v !== "picks." + k ? v : d; } catch (e) { return d; } }
  function read() { try { var v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function add(kind, name) {
    name = String(name || "").trim(); if (!on() || name.length < 2) return;
    var d = read(), m = d[kind] || (d[kind] = {}), x = m[name] || [0, 0];
    m[name] = [x[0] + 1, Date.now()];
    var keys = Object.keys(m);
    if (keys.length > MAX) keys.sort(function (a, b) { return m[a][1] - m[b][1]; }).slice(0, keys.length - MAX).forEach(function (k) { delete m[k]; });
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {}
  }
  function count(kind, name) { var x = (read()[kind] || {})[name]; return x ? x[0] : 0; }
  function top(kind, n) {
    var m = read()[kind] || {};
    return Object.keys(m).sort(function (a, b) { return m[b][0] - m[a][0] || m[b][1] - m[a][1]; }).slice(0, n || 6);
  }
  // Najbliższa stacja — położenie pobieramy dopiero po kliknięciu w tę pozycję (nigdy z góry)
  function nearest() {
    if (!window.NearestStations) return Promise.reject(new Error("brak"));
    return NearestStations.locate().then(function (g) {
      if (g.acc > 2000) throw new Error("przybliżone");   // położenie z adresu IP — nie zgadujemy
      return NearestStations.near(g.lat, g.lon, 1, 60).then(function (l) { if (!l.length) throw new Error("daleko"); return l[0].name; });
    });
  }
  function why(e) {
    return e && e.code === 1 ? tx("denied", "Brak zgody na lokalizację") : e && e.message === "przybliżone" ? tx("approx", "Położenie zbyt przybliżone — wpisz stację") : e && e.message === "daleko" ? tx("far", "Brak stacji w promieniu 60 km") : tx("fail", "Nie udało się ustalić położenia");
  }
  // as: atrybut, którym strona rozpoznaje zwykłą pozycję listy — po ustaleniu stacji dostaje ją i „klika się” sama
  function nearHtml(cls, as, style) {
    return '<button type="button" class="' + (cls || "") + '" data-pick-near="' + (as || "data-n") + '"' + (style ? ' style="' + style + '"' : "") + ">📍 " + esc(tx("near", "Najbliższa stacja")) + "</button>";
  }
  // najczęściej wybierane: [{ name, k, ico }]
  function items(kinds, o) {
    if (!on()) return [];
    o = o || {};
    var skip = String(o.exclude || "").trim().toLowerCase(), all = [], seen = {};
    kinds.split("").forEach(function (k) { top(k, 12).forEach(function (name) { if (!o.only || o.only(name, k)) all.push({ name: name, k: k, ico: "◷", c: count(k, name) }); }); });
    return all.sort(function (a, b) { return b.c - a.c; }).filter(function (x) { var key = x.name.toLowerCase(); if (seen[key] || key === skip) return false; seen[key] = 1; return true; }).slice(0, o.n || 6);
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // Pola bez własnej listy podpowiedzi: rząd przycisków pod pustym polem
  var PLAIN = [["#addStation", "r"], ["[id^=trip_][id$=board]", "r"], ["[id^=trip_][id$=alight]", "r"], ["#tpFrom", "r"], ["#tpTo", "r"],
    ["#gzDest", "s"], ["#gzFrom", "s"], ["#gzTo", "r"], ["#gzCFrom", "s"], ["#gzCTo", "s"]];
  function kindOf(el) { if (!el || !el.matches) return ""; for (var i = 0; i < PLAIN.length; i++) if (el.matches(PLAIN[i][0])) return PLAIN[i][1]; return ""; }
  function drop(el) { var r = el._picksRow; if (r) { r.remove(); el._picksRow = null; } }
  function show(el) {
    var k = kindOf(el); drop(el); if (!k || el.value.trim()) return;
    var list = items(k); if (!list.length && k !== "r") return;
    var row = document.createElement("div");
    row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;flex-basis:100%;width:100%;margin:6px 0";
    row.innerHTML = '<div style="flex-basis:100%;font-size:12px;opacity:.7">' + esc(tx("recent", "Ostatnio wybierane")) + '</div>' + (k === "r" ? nearHtml("", "data-v", "padding:6px 10px;border-radius:999px;border:1px solid #34495e;background:#1c2833;color:#fff;font-size:13px;cursor:pointer") : "") + list.map(function (x) {
      return '<button type="button" data-v="' + esc(x.name) + '" style="padding:6px 10px;border-radius:999px;border:1px solid #34495e;background:#1c2833;color:#fff;font-size:13px;cursor:pointer">' + x.ico + " " + esc(x.name) + "</button>";
    }).join("");
    row.addEventListener("mousedown", function (e) { e.preventDefault(); });
    row.addEventListener("click", function (e) {
      var b = e.target.closest("[data-v]"); if (!b) return;
      e.preventDefault();
      el.value = b.getAttribute("data-v"); drop(el);
      el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    el.insertAdjacentElement("afterend", row); el._picksRow = row;
  }
  // pole nie traci fokusu (lista nie znika), gdy dotykamy „Najbliższa stacja”
  document.addEventListener("mousedown", function (e) { if (e.target.closest && e.target.closest("[data-pick-near]")) e.preventDefault(); }, true);
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-pick-near]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.disabled) return;
    var as = b.getAttribute("data-pick-near"); b.disabled = true; b.textContent = "📍 " + tx("locating", "Ustalam położenie…");
    nearest().then(function (name) {
      b.disabled = false; b.removeAttribute("data-pick-near"); b.setAttribute("data-picked", name); b.setAttribute(as, name); b.click();
    }, function (err) { b.disabled = false; b.textContent = "⚠️ " + why(err); });
  }, true);
  document.addEventListener("focusin", function (e) { if (!on()) return; if (kindOf(e.target)) show(e.target); });
  document.addEventListener("focusout", function (e) { var el = e.target; if (el && el._picksRow) setTimeout(function () { if (document.activeElement !== el) drop(el); }, 200); });
  document.addEventListener("input", function (e) { var el = e.target; if (el && el._picksRow && el.value.trim()) drop(el); });
  document.addEventListener("change", function (e) { var k = kindOf(e.target); if (k) add(k, e.target.value); });

  window.Picks = { on: on, add: add, top: top, count: count, items: items, nearest: nearest, nearHtml: nearHtml, why: why, t: tx };
})();
