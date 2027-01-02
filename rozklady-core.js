// TODO 196 (28.12.2026): wspólna część Rozkładów (/rozklady/) i Mapy (/mapa/) — przeniesiona z rozklady/index.html bez zmian
// w działaniu: obszary i pliki sieci, dane na żywo, odjazdy z przystanku, ulubione. Rysowanie zostaje na stronach.
// Wymaga: /miasta.js i /stop-match.js; ulubione w profilu — /profile-sync.js.
(function (root) {
  "use strict";
  var AREA = { gzm: { k: "areaGzm", name: "GZM", dirs: ["", "mlp/"], c: [50.26, 19.02] }, krk: { k: "areaKrk", name: "Kraków i Małopolska", dirs: ["mlp/", "krk/"], c: [50.06, 19.94] } };
  // TODO 267 (16.12, profil autora): kolejne miasta ze spisu miasta.js — sam rozkład, bez danych na żywo
  var MIA = root.Miasta ? Miasta.list() : [];
  MIA.forEach(function (k) { var m = Miasta.get(k); AREA[k] = { k: "areaM_" + k, name: m.n, dirs: [k + "/"], c: m.c, lic: m.lic }; });

  function warsaw(dayAdd) {
    var p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(Date.now() + (dayAdd || 0) * 864e5)).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + "-" + p.month + "-" + p.day, min: +p.hour * 60 + +p.minute };
  }
  function hm(m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }

  // --- pliki sieci ---
  var nets = {};
  // TODO 270 (17.12, notatka bni902): limit czasu i jedno ponowienie — „Wczytuję rozkład…” nie może wisieć bez końca
  function getNet(url) {
    function once(ms) {
      var c = root.AbortController ? new AbortController() : null, t = c && setTimeout(function () { c.abort(); }, ms);
      return fetch(url, c ? { signal: c.signal } : undefined).then(function (r) { if (!r.ok) { var e = new Error(r.status); e.st = r.status; throw e; } return r.json(); })
        .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
    }
    return once(12000).catch(function (e) { if (e.st && e.st < 500) throw e; return once(20000); });
  }
  function load(area, day) {
    var date = warsaw(day).date, key = area + date;
    if (nets[key]) return nets[key];
    var dirs = area === "gzm" ? [""] : AREA[area].dirs;
    function tryDir(i) {
      return getNet("/api/gzm-data/" + dirs[i] + "network/" + date + ".json")
        .catch(function (e) { if (i + 1 < dirs.length) return tryDir(i + 1); throw e; });
    }
    nets[key] = tryDir(0).then(prep, function (e) { delete nets[key]; throw e; });
    return nets[key];
  }
  function prep(n) {
    StopMatch.merge(n);   // TODO 330: „R. Reagana” i „R.Reagana” to jeden przystanek
    var byLabel = {}, patsOf = {}, tripsOf = {};
    n.lines.forEach(function (l, i) { (byLabel[l[0]] = byLabel[l[0]] || []).push(i); });
    n.pats.forEach(function (p, i) { (patsOf[p[0]] = patsOf[p[0]] || []).push(i); });
    var tidOf = {};
    n.trips.forEach(function (t) { (tripsOf[t[0]] = tripsOf[t[0]] || []).push(t[1]); var kk = t[0] + "|" + t[1]; if (!(kk in tidOf)) tidOf[kk] = t[2]; });
    n.tidOf = tidOf;   // notatka 15.12 l08tk6: kurs → id GTFS (dane na żywo)
    Object.keys(tripsOf).forEach(function (k) { tripsOf[k].sort(function (a, b) { return a - b; }); });
    n.byLabel = byLabel; n.patsOf = patsOf; n.tripsOf = tripsOf;
    n.labels = Object.keys(byLabel).sort(function (a, b) { var x = parseInt(a.replace(/^\D+/, ""), 10), y = parseInt(b.replace(/^\D+/, ""), 10); return (isNaN(x) ? 1e6 : x) - (isNaN(y) ? 1e6 : y) || a.localeCompare(b); });
    return n;
  }
  // TODO 252: numer stanowiska z identyfikatora przystanku (GZM „2469011-00601t” → 1t, Kraków „802-06” → 6)
  function postOf(n, s) { if (root.Miasta && Miasta.ofPole((n.stops[s] || [])[3])) return "";   // nowe miasta: z kodu nie da się pewnie odczytać numeru stanowiska
    // 19.12 (autor): litera na końcu kodu zostaje — „t” = przystanek tramwajowy, A/B = słupki („00601t” → 1t, „01202B” → 2B)
    var c = String((n.stops[s] || [])[3] || ""), m = /(\d{2})([a-z]*)$/i.exec(c); return m ? String(+m[1]) + m[2] : ""; }
  function kmTo(a, b, c, d) { var r = Math.PI / 180, x = Math.pow(Math.sin((c - a) * r / 2), 2) + Math.cos(a * r) * Math.cos(c * r) * Math.pow(Math.sin((d - b) * r / 2), 2); return 12742 * Math.asin(Math.sqrt(x)); }
  function stopDeps(n, name) {
    var ni = n.names.indexOf(StopMatch.find(n, name)), deps = []; if (ni < 0) return null;
    n.pats.forEach(function (p, pi) {
      var st = p[1];
      for (var k = 0; k < st.length - 1; k++) if (n.stops[st[k]][0] === ni) {
        var ln = n.lines[p[0]], off = p[2][2 * k + 1];
        (n.tripsOf[pi] || []).forEach(function (t0) { deps.push({ m: t0 + off, l: ln[0], ty: ln[1], h: ln[2], s: st[k], t0: t0, pi: pi, k: k }); });
      }
    });
    return deps.sort(function (a, b) { return a.m - b.m; });
  }

  // --- dane na żywo ---
  var RT = { gzm: null, krk: null }, rtBusy = {};
  // TODO 304 (22.12): prognoza z obiegu (TODO 161) — autobus tej brygady kończy jeszcze poprzedni kurs. Wpis [null, s, null, null, null, "fc", …] jak w gzm-view.js.
  function fcMerge(j) { if (j.fc && j.trips) Object.keys(j.fc).forEach(function (k) { if (!j.trips[k]) j.trips[k] = [null, j.fc[k][0], null, null, null, "fc", j.fc[k][1], j.fc[k][2]]; }); }
  function isFc(t) { return !!(t && t[5] === "fc"); }
  function isSt(t) { return !!(t && t[5] === "st"); }   // stoi na pierwszym przystanku po planowej godzinie
  function rtKind(tid, area) { return /^krk/.test(tid) ? "krk" : /^bie\d/.test(tid) ? "bie" : /^olk\d/.test(tid) ? "olk" : area === "gzm" ? "gzm" : null; }
  // done() — wywoływane, gdy przyjdą świeże dane (strona rysuje się od nowa)
  function liveOf(tid, area, done) {
    var kind = rtKind(tid, area); if (!kind) return null;
    var c = RT[kind];
    if ((!c || Date.now() - c.at > 30000) && !rtBusy[kind]) {
      rtBusy[kind] = true;
      var urls = kind === "gzm" ? ["/api/gzm-rt?fc=1"] : kind === "bie" ? ["/api/bb-rt"] : kind === "olk" ? ["/api/olk-rt"] : ["/api/krk-rt?f=A", "/api/krk-rt?f=M", "/api/krk-rt?f=T", "/api/krk-rt?f=L"];
      Promise.all(urls.map(function (u) { return fetch(u, { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return null; }); })).then(function (l) {
        var ok = l.filter(function (j) { return j && j.ok && j.age != null && j.age < 180; });
        ok.forEach(fcMerge);
        RT[kind] = { at: Date.now(), ok: ok.length > 0, trips: Object.assign.apply(null, [{}].concat(ok.map(function (j) { return j.trips || {}; }))) };
      }).then(function () { rtBusy[kind] = false; if (done) done(); }, function () { rtBusy[kind] = false; });
    }
    if (!c) return { loading: true };
    return { ok: c.ok, t: c.trips[tid] || null, at: c.at };
  }
  // odjazdy {m, k, t0, pi} + dane na żywo (dziś, do +2 h): d.x odwołany, d.dl opóźnienie min, d.e godzina z opóźnieniem,
  // d.fc prognoza, d.st stoi na początku, d.gone już odjechał. st: any / load / ok / off — do dopisku pod listą.
  function applyLive(n, list, real, area, done, st) {
    list.forEach(function (d) {
      if (d.m > real + 120) return;
      var tid = n.tidOf[d.pi + "|" + d.t0]; if (!tid) return;
      var lv = liveOf(tid, area, done); if (!lv) return; st.any = 1; if (lv.loading) { st.load = 1; return; }
      if (!lv.ok) { st.off = 1; return; } st.ok = 1;
      var t = lv.t; if (!t) return;
      if (t[1] === "X") { d.x = 1; return; }
      d.dl = Math.round((t[1] || 0) / 60); d.e = d.m + d.dl; d.fc = isFc(t); d.st = isSt(t);
      // TODO 281 (19.12): numer przystanku z ZTM ma luki (jest o 0–7 większy niż kolejność w rozkładzie), więc sam nie wystarcza —
      // kurs znikał kilka przystanków przed nami. Odjechał dopiero, gdy minęła też godzina z opóźnieniem.
      if (t[0] > d.k && d.e < real) { d.gone = 1; d.dl = d.e = null; }
    });
    return st;
  }

  // --- ulubione (TODO 234, 290) ---
  var FKEY = "mojeKomunikacja";
  function favs() { try { var a = JSON.parse(localStorage.getItem(FKEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function favIdx(k, v, a) { return favs().findIndex(function (f) { return f.k === k && f.a === a && (f.v === v || (k === "stop" && StopMatch.key(f.v) === StopMatch.key(v))); }); }
  // Zapis do profilu tylko przy zmianie (☆/★) — jeden zapis KV na stuknięcie; serwer nie zapisuje, gdy lista się nie zmieniła.
  function favSave(list, noSync) {
    list = list.slice(0, 30);
    try { localStorage.setItem(FKEY, JSON.stringify(list)); } catch (e) {}
    if (!noSync && root.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()) ProfileSync.push({ mojeKomunikacja: list });
  }
  function favToggle(k, v, a) {
    var list = favs(), i = favIdx(k, v, a);
    if (i >= 0) list.splice(i, 1); else list.push({ k: k, v: v, a: a, at: new Date().toISOString() });
    favSave(list);
    return i < 0;
  }
  // po wczytaniu strony: lista z profilu + dodane na tym urządzeniu po ostatnim zapisie profilu (jak przypięte trasy w planerze);
  // profil bez listy (pierwszy raz) dostaje listę z tego urządzenia
  function favPull(done) {
    if (!(root.ProfileSync && ProfileSync.getToken && ProfileSync.getToken())) return;
    ProfileSync.pull().then(function (pr) {
      if (!pr) return;
      var local = favs(), was = JSON.stringify(local);
      if (!Array.isArray(pr.mojeKomunikacja)) { if (local.length) favSave(local); try { localStorage.setItem(FKEY + "Sync", "1"); } catch (e) {} return; }
      var at = Date.parse(pr.updatedAt || "") || 0, key = function (f) { return f.k + "|" + f.a + "|" + f.v; }, rk = {};
      var remote = pr.mojeKomunikacja.filter(function (f) { return f && typeof f.k === "string" && typeof f.v === "string" && typeof f.a === "string"; });
      remote.forEach(function (f) { rk[key(f)] = 1; });
      // pierwsza synchronizacja na tym urządzeniu: dokładamy CAŁĄ dotychczasową listę (pozycje sprzed TODO 290 nie mają daty);
      // potem już tylko dodane tu po ostatnim zapisie profilu (usunięte na innym urządzeniu nie wracają)
      var first = true; try { first = localStorage.getItem(FKEY + "Sync") !== "1"; } catch (e) {}
      var extra = local.filter(function (f) { return !rk[key(f)] && (first || (Date.parse(f.at || "") || 0) > at); }), merged = remote.concat(extra);
      favSave(merged, !extra.length);
      try { localStorage.setItem(FKEY + "Sync", "1"); } catch (e) {}
      if (JSON.stringify(merged.slice(0, 30)) !== was && done) done();
    }, function () {});
  }

  root.RozkladyCore = { AREA: AREA, MIA: MIA, warsaw: warsaw, hm: hm, getNet: getNet, load: load, postOf: postOf, kmTo: kmTo, stopDeps: stopDeps,
    rtKind: rtKind, rtSeen: function (k) { return !!RT[k]; }, liveOf: liveOf, applyLive: applyLive, isFc: isFc, isSt: isSt, favs: favs, favIdx: favIdx, favSave: favSave, favToggle: favToggle, favPull: favPull };
})(window);
