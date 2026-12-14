// 14.12.2026 (TODO 222, prośba autora): pociągi w Niemczech — CAŁE Niemcy, wszystkie pociągi (ICE/IC/EC/RE/RB/S-Bahn, prywatni;
// bez autobusów i tramwajów). Ten sam układ sieci co zg/ (Czechy + Słowacja), w osobnym katalogu de/ na gałęzi `de-data`.
//   node tools/zagranica/build-de.mjs --out=KATALOG [--gtfs=PLIK.zip|KATALOG] [--date=RRRR-MM-DD] [--days=15]
// Źródło: DELFI e.V. — GTFS „Fahrpläne Gesamtdeutschland” (opendata-oepnv.de, licencja CC BY 4.0, podpis „DELFI”),
// nowy plik w każdy poniedziałek: <RRRRMMDD>_fahrplaene_gesamtdeutschland_gtfs.zip (~650 MB, stop_times ~4,8 GB po rozpakowaniu).
// Plik jest duży, więc budowa idzie RAZ W TYGODNIU (.github/workflows/de-data.yml) i robi sieci na 15 dni naprzód.
// Bez danych na żywo (sam rozkład) — opóźnienia DB dopiero po zgodzie DB InfraGO (OpenBoards).
//
// Różnica wobec zg/: przy 44 tys. pociągów na dobę numer pociągu jest w KURSIE (trips[i][3]), a nie w linii —
// dzięki temu kursy co godzinę tej samej linii dzielą jeden wzorzec (pats), a plik jest kilka razy mniejszy.
//   lines[i] = [kategoria/linia („ICE”, „RE1”, „S85”), 2, kierunek, 1, przewoźnik, nazwa]
//   trips[i] = [wzorzec, odjazd z 1. stacji (min), id „de:<trip_id>~MMDD”, numer pociągu]
import fs from "fs";
import os from "os";
import path from "path";
import readline from "readline";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import * as G from "../gzm/gtfs.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] == null ? true : m[2]] : [a, true]; }));
const OUT = path.resolve(args.out || path.join(DIR, "../gzm/out/de"));
const DELFI = "https://www.opendata-oepnv.de/fileadmin/datasets/delfi/";
const UA = { "User-Agent": "czy-zdaze-gtfs/1.0" };
// kolej: 2 (Rail), 100–117 (Railway Service: dalekobieżne, regionalne, nocne, S-Bahn…); bez 0/1/3/700+ (tramwaj, metro, autobus)
const RAIL = new Set(["2", "100", "101", "102", "103", "104", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114", "116", "117"]);
const LONG = new Set(["ICE", "IC", "EC", "ECE", "ECM", "EN", "NJ", "FLX", "RJ", "RJX", "THA", "TGV", "ES", "EST", "D", "IR", "IRE"]);
const pl = d => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(d);
const put = (f, o) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); return fs.statSync(p).size; };

// ---------- pobranie najnowszego pliku (poniedziałkowego) ----------
async function download(today) {
  for (let back = 0; back <= 21; back++) {
    const d = G.addDays(today, -back); if (new Date(d + "T12:00:00Z").getUTCDay() !== 1) continue;
    const url = DELFI + G.ymd(d) + "_fahrplaene_gesamtdeutschland_gtfs.zip";
    const h = await fetch(url, { method: "HEAD", headers: UA }).catch(() => null);
    if (!h || !h.ok) { console.log("DE: brak", url, h ? h.status : "błąd sieci"); continue; }
    const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "de-")), "de.zip");
    console.log("DE: pobieram", url, Math.round(+h.headers.get("content-length") / 1e6), "MB");
    // zapis strumieniowo (plik ~650 MB — nie trzymamy go w pamięci)
    const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
    const f = fs.createWriteStream(zip);
    for await (const ch of r.body) if (!f.write(ch)) await new Promise(res => f.once("drain", res));
    await new Promise((res, rej) => f.end(e => e ? rej(e) : res()));
    return { zip, feedDate: d };
  }
  throw new Error("nie znaleziono pliku DELFI z ostatnich 3 tygodni");
}

// ---------- czytanie GTFS (ZIP przez `unzip -p` albo rozpakowany katalog) ----------
function lines(src, name, onLine) {
  return new Promise((resolve, reject) => {
    let input, p = null;
    if (fs.statSync(src).isDirectory()) input = fs.createReadStream(path.join(src, name));
    else { p = spawn("unzip", ["-p", src, name]); input = p.stdout; p.on("error", reject); }
    input.on("error", reject);
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    let head = null;
    rl.on("line", l => { if (!l) return; if (!head) { head = Object.fromEntries(G.csvLine(l.replace(/^﻿/, "")).map((k, i) => [k.trim(), i])); return; } onLine(l, head); });
    rl.on("close", resolve);
  });
}
const first = l => l[0] === '"' ? l.slice(1, l.indexOf('"', 1)) : l.slice(0, l.indexOf(","));   // pierwsza kolumna bez pełnego parsowania

function norm(s) { return String(s || "").toLowerCase().replace(/ö/g, "o").replace(/ü/g, "u").replace(/ä/g, "a").replace(/oe/g, "o").replace(/ue/g, "u").replace(/ae/g, "a").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/ß/g, "ss").replace(/\bhauptbahnhof\b/g, "hbf").replace(/[^a-z0-9]+/g, " ").trim(); }
// „Görlitz Bahnhof” → „Görlitz”; „Berlin Hbf” zostaje
// DELFI: „Adorf, Bahnhof”, „Cottbus, Hauptbahnhof”, „Dresden Bahnhof Neustadt”, „Görlitz Bahnhof” → „Adorf”, „Cottbus Hbf”, „Dresden Neustadt”, „Görlitz”
// VBB: „S+U Pankow (Berlin)” → „Berlin Pankow”, „Cottbus, Sandow” → „Cottbus-Sandow” (jak u DB i PLK)
const cleanName = s => {
  let n = String(s || "").replace(/,?\s*Hauptbahnhof\b/i, " Hbf").replace(/(^|[\s,/])(Bahnhof|Bf\.|Bhf\.?)(?=\s|$)/gi, "$1").replace(/\b(S-Bahnhof|S-Bf\.|Hp)\s+/g, "").replace(/\s+/g, " ").replace(/[,\s]+$/, "").trim();
  n = n.replace(/^(S\+U|S|U)\s+/, "").replace(/\/$/, "");
  const b = /^(.*\S)\s+\(Berlin\)$/.exec(n); if (b) n = /^Berlin\b/.test(b[1]) ? b[1] : "Berlin " + b[1];
  return n.replace(/,\s+/g, "-");
};
// kraj: IFOPT „de:…”, „pl:…”, albo sam numer UIC „000005100009” (51 = Polska)
const UIC_CC = { 51: "PL", 80: "DE", 54: "CZ", 56: "SK", 81: "AT", 85: "CH", 84: "NL", 88: "BE", 87: "FR", 82: "LU", 83: "IT", 86: "DK", 74: "SE", 79: "SI", 55: "HU", 78: "HR" };
const ccOf = id => { const m = /^([a-z]{2}):/i.exec(id); if (m) return m[1].toUpperCase(); const u = /^0*(\d{7})$/.exec(id); return u ? UIC_CC[u[1].slice(0, 2)] || "" : "DE"; };
// stacja z identyfikatora peronu: „de:14523:553:1:7” → „de:14523:553”, „de:05570:14679_G” → „de:05570:14679”
const ifoptStation = id => /^[a-z]{2}:/i.test(id) ? id.split(":").slice(0, 3).join(":").replace(/_G.*$/, "") : id;

async function fresh() {
  const today = args.date || pl(new Date()), N = +(args.days || 15);
  const days = Array.from({ length: N + 1 }, (_, i) => G.addDays(today, i - 1)), dates = days.slice(1);
  let src = args.gtfs, feedDate = "";
  if (!src) ({ zip: src, feedDate } = await download(today));
  const t0 = Date.now(), lap = m => console.log("DE:", m, Math.round((Date.now() - t0) / 1000) + " s");

  // kalendarz: dla każdego dnia zbiór service_id
  const cal = [], cd = [];
  await lines(src, "calendar.txt", (l, h) => { const c = G.csvLine(l); cal.push(Object.fromEntries(Object.entries(h).map(([k, i]) => [k, c[i]]))); });
  await lines(src, "calendar_dates.txt", (l, h) => { const c = G.csvLine(l), d = c[h.date]; if (d >= G.ymd(days[0]) && d <= G.ymd(days[N])) cd.push({ service_id: c[h.service_id], date: d, exception_type: c[h.exception_type] }); });
  const on = days.map(d => G.activeServices(cal, cd, d));
  const ag = new Map(); await lines(src, "agency.txt", (l, h) => { const c = G.csvLine(l); ag.set(c[h.agency_id], c[h.agency_name]); });
  const routes = new Map();
  await lines(src, "routes.txt", (l, h) => { const c = G.csvLine(l); if (RAIL.has(c[h.route_type])) routes.set(c[h.route_id], { s: (c[h.route_short_name] || "").trim(), l: (c[h.route_long_name] || "").trim(), a: c[h.agency_id], t: c[h.route_type] }); });
  lap("kolejowych linii " + routes.size);

  // kursy kolejowe jeżdżące w którymkolwiek dniu okresu
  const trips = new Map();
  await lines(src, "trips.txt", (l, h) => {
    const r = routes.get(first(l)); if (!r) return;
    const c = G.csvLine(l), d = on.map(s => s.has(c[h.service_id])); if (!d.some(Boolean)) return;
    trips.set(c[h.trip_id], { r, on: d, num: (c[h.trip_short_name] || "").trim().replace(/^0+(?=\d)/, ""), head: cleanName(c[h.trip_headsign]), rows: [] });
  });
  lap("kursów w okresie " + trips.size);

  // stop_times — 4,8 GB: najpierw tylko pierwsza kolumna (trip_id), parsowanie wyłącznie wierszy pociągów
  let rows = 0;
  await lines(src, "stop_times.txt", (l, h) => {
    const t = trips.get(first(l)); if (!t) return;
    const c = G.csvLine(l), a = G.hmsMin(c[h.arrival_time]), d = G.hmsMin(c[h.departure_time]);
    if (a == null && d == null) return;
    t.rows.push([+c[h.stop_sequence], c[h.stop_id], a ?? d, d ?? a, (c[h.pickup_type] === "1" ? 1 : 0) + (c[h.drop_off_type] === "1" ? 2 : 0)]); rows++;
  });
  lap("zatrzymań " + rows);

  // przystanki: peron → stacja (parent_station); tylko używane
  const used = new Set(); for (const t of trips.values()) for (const r of t.rows) used.add(r[1]);
  const parentOf = new Map(), info = new Map(), needInfo = new Set([...used].map(ifoptStation));
  await lines(src, "stops.txt", (l, h) => {
    const id = first(l), c0 = used.has(id);
    if (!c0 && !needInfo.has(id)) return;
    const c = G.csvLine(l), par = c[h.parent_station] || "";
    if (c0) parentOf.set(id, par || ifoptStation(id));
    info.set(id, { n: c[h.stop_name], lat: +c[h.stop_lat], lon: +c[h.stop_lon], pc: c[h.platform_code] || "" });
  });
  lap("peronów " + used.size + ", stacji " + new Set(parentOf.values()).size);

  // stacje: klucz = id stacji DELFI („de:12053:900360000”); w Polsce — „PL<id PLK>” jak w zg/
  const plk = JSON.parse(fs.readFileSync(path.join(DIR, "../../data/stations-pl.json"), "utf8")).stations, pg = JSON.parse(fs.readFileSync(path.join(DIR, "../../data/stations-geo.json"), "utf8")).stations;
  const plkGeo = new Map(pg.map(s => [s[0], s])), plkName = new Map(plk);
  const hav = (a, b, c, d) => { const t = Math.PI / 180, x = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
  // odpowiednik PLK (PLK pisze „Frankfurt/Oder”, „Angermuende”, „Forst Lausitz”): ta sama nazwa ≤ 1,5 km
  // albo to samo pierwsze słowo ≤ 300 m (bez tego „Leipzig Markt” stawało się „Leipzig Hbf”)
  const plkOf = (n, lat, lon) => {
    const a = norm(n), w = a.split(" ")[0]; let best = 0, bd = Infinity;
    for (const g of pg) {
      if (Math.abs(g[2] - lat) > 0.02 || Math.abs(g[3] - lon) > 0.03) continue;
      const b = norm(plkName.get(g[0]) || g[1]), dd = hav(lat, lon, g[2], g[3]);
      if (dd < bd && ((a === b && dd <= 1500) || (b.split(" ")[0] === w && dd <= 300))) { bd = dd; best = g[0]; }
    }
    return best;
  };
  // peron → stacja; perony bez stacji-rodzica (częste w DELFI) łączone po nazwie, gdy ≤ 500 m od siebie
  const st = new Map(), key = new Map(), byName = new Map();
  for (const [pid, sid] of parentOf) {
    const s = info.get(sid) || info.get(pid), n = cleanName(s.n);
    if (/\(Gr\)$/.test(n)) continue;   // punkt graniczny („Kostrzyn(Gr)”) — nie stacja
    const nk = norm(n), near = (byName.get(nk) || []).find(k => { const o = st.get(k); return hav(o.lat, o.lon, s.lat, s.lon) <= 500; });
    if (near) { key.set(pid, near); continue; }
    const cc = ccOf(sid), p = plkOf(n, s.lat, s.lon);
    // za granicą (CZ, AT, NL…) DELFI ma tę samą stację pod dwiema nazwami: „Praha hl.n.” i „Praha-hlavni nadrazi” (140 m) — jedna stacja ≤ 400 m
    if (cc !== "DE" && cc !== "PL") { let f = null; for (const [k2, o] of st) if (o.cc === cc && hav(o.lat, o.lon, s.lat, s.lon) <= 400) { f = k2; break; } if (f) { key.set(pid, f); continue; } }
    const k = cc === "PL" && p ? "PL" + p : sid; key.set(pid, k);
    if (!st.has(k)) { const g = cc === "PL" && p ? plkGeo.get(p) : null; st.set(k, { n: cc === "PL" && p ? plkName.get(p) : n, lat: g ? g[2] : s.lat, lon: g ? g[3] : s.lon, cc, plk: p }); }
    if (!byName.has(nk)) byName.set(nk, []); byName.get(nk).push(k);
  }

  // kategoria i oznaczenie linii: „RE1”, „S85”, „ICE”, „IC”, „FLX30”… (DB Fernverkehr ma w route_short_name sam numer linii — wtedy z route_type)
  const label = r => {
    const s = r.s.replace(/\s+/g, ""), m = /^([A-Za-zÄÖÜäöü]+)(\d.*)?$/.exec(s);
    if (m && LONG.has(m[1].toUpperCase())) return m[1].toUpperCase();
    if (m) return s;
    return r.t === "101" ? "ICE" : r.t === "102" ? "IC" : r.t === "105" ? "NJ" : r.t === "109" ? "S" + s : r.t === "106" ? "RB" + s : "Zug";
  };

  const nets = dates.map((date, i) => {
    const out = { names: [], stops: [], lines: [], pats: [], trips: [] }, ni = new Map(), si = new Map(), li = new Map(), pi = new Map();
    const idx = (m, k, list, v) => { if (!m.has(k)) { m.set(k, list.length); list.push(v()); } return m.get(k); };
    const sIdx = id => idx(si, id, out.stops, () => { const s = st.get(id); return [idx(ni, s.n, out.names, () => s.n), +(+s.lat).toFixed(5), +(+s.lon).toFixed(5), id]; });
    const seen = new Map();   // numer + dzień → ten sam pociąg z dwóch zestawów danych (zostaje dłuższy)
    for (const [di, shift] of [[i, -1440], [i + 1, 0]]) {   // days[i] = dzień wcześniej (kursy po północy)
      const day = days[di];
      for (const [tid, t] of trips) {
        if (!t.on[di] || t.rows.length < 2) continue;
        if (!t.sorted) { t.rows.sort((a, b) => a[0] - b[0]); t.sorted = true; }
        // kolejne perony tej samej stacji (zmiana toru) — jedno zatrzymanie
        const rs = []; for (const r of t.rows) { const k = key.get(r[1]); if (!k) continue; const L = rs[rs.length - 1]; if (L && L.id === k) { L.d = r[3]; L.fl &= r[4]; } else rs.push({ id: k, a: r[2], d: r[3], fl: r[4] }); }
        if (rs.length < 2) continue;
        const s0 = rs[0].d, st0 = s0 + shift; if (st0 + rs[rs.length - 1].a - s0 < 0) continue;
        const lab = label(t.r), k = lab + "|" + t.num + "|" + day, ids = new Set(rs.map(r => r.id));
        let p = t.num ? seen.get(k) : null;
        if (p && [...p[2]].filter(x => ids.has(x)).length < 2) p = null;
        if (p && p[0] >= rs.length) continue;
        const last = rs[rs.length - 1].id, carrier = String(ag.get(t.r.a) || "").replace(/\s*\d+$/, "").trim();
        const l = idx(li, [lab, carrier, t.r.l, last].join("|"), out.lines, () => [lab, 2, t.head || st.get(last).n, 1, carrier, t.r.l]);
        const seq = rs.map(r => sIdx(r.id)), off = []; rs.forEach(r => off.push(r.a - s0, r.d - s0));
        const fl = rs.map((r, q) => q === rs.length - 1 ? 1 | r.fl : q === 0 ? 2 | r.fl : r.fl).join("");
        const trip = [idx(pi, l + "|" + seq + "|" + off + "|" + fl, out.pats, () => [l, seq, off, fl]), st0, "de:" + tid + "~" + day.slice(5).replace("-", ""), t.num];
        if (p) { out.trips[p[1]] = trip; p[0] = rs.length; p[2] = ids; } else { if (t.num) seen.set(k, [rs.length, out.trips.length, ids]); out.trips.push(trip); }
      }
    }
    out.trips.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return out;
  });
  nets.forEach((x, i) => { if (x.trips.length < 20000) throw new Error("za mało kursów " + dates[i] + ": " + x.trips.length); });
  lap("sieci gotowe");

  const gen = new Date().toISOString(), usedSt = new Set(); nets.forEach(n => n.stops.forEach(s => usedSt.add(s[3])));
  const stations = [...usedSt].map(id => { const s = st.get(id), p = s.plk; return [id, s.n, s.cc, +(+s.lat).toFixed(5), +(+s.lon).toFixed(5), p || 0, p ? plkName.get(p) : ""]; }).sort((a, b) => a[1].localeCompare(b[1], "de"));
  put("index.json", { v: 2, generated: gen, feed: feedDate || null, range: [dates[0], dates[dates.length - 1]],
    license: "Niemcy: DELFI e.V. – Fahrpläne Gesamtdeutschland (GTFS), CC BY 4.0", stations });
  const sizes = nets.map((x, i) => put("network/" + dates[i] + ".json", { ...x, v: 2, date: dates[i], generated: gen }));
  console.log("DE:", dates[0], "–", dates[dates.length - 1], "kursów:", nets.map(x => x.trips.length).join(" "),
    "wzorców:", nets[1].pats.length, "linii:", nets[1].lines.length, "stacji:", stations.length, "w tym PL:", stations.filter(s => s[2] === "PL").length,
    "z odpowiednikiem PLK:", stations.filter(s => s[5]).length, "MB/dzień:", sizes.map(b => (b / 1e6).toFixed(1)).join(" "));
}

const prev = args.prev && fs.existsSync(path.join(args.prev, "index.json")) ? args.prev : null;
try { fs.rmSync(OUT, { recursive: true, force: true }); await fresh(); }
catch (e) {
  console.log("DE: błąd —", e.stack || e);
  fs.rmSync(OUT, { recursive: true, force: true });
  if (!prev) process.exit(1);
  fs.cpSync(prev, OUT, { recursive: true }); console.log("DE: poprzednie dane");
}
