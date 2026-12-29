// TODO 56: dane komunikacji miejskiej w Krakowie (ZTP: A = MPK autobusy, M = Mobilis, T = tramwaje) w TYM SAMYM układzie plików
// co GZM, w podkatalogu krk/ (gzm-view.js czyta /api/gzm-data/krk/…). Uruchamiane po build.mjs w akcji gzm-data.
//   node tools/gzm/build-krk.mjs --out=tools/gzm/out/krk [--prev=KATALOG] [--zips=KATALOG] [--date=RRRR-MM-DD]
// Warunki ZTP (pismo TZ.49.23.2026): CC BY 4.0, podpis „ZTP w Krakowie – www.ztp.krakow.pl”, pobieranie najwyżej raz na dobę —
// gdy poprzednie dane (--prev) powstały dziś, używamy ich ponownie, a gdy pobranie się nie uda, też zostają poprzednie.
// Przejścia piesze (peron ↔ przystanek, między przystankami): po drogach z OSM — krk-walk-cache.json (krk-walk.mjs). Przystanek, którego tam
// jeszcze nie ma: szacunek (linia prosta × 1,4 przy 1,2 m/s + 2 min na wyjście z peronu), oznaczony „do sprawdzenia”.
// TODO 178: --mld=KATALOG_KRK → osobny zestaw „Kraków + MLD” (katalog mlp/): gotowa sieć Krakowa z tego samego przebiegu (bez pobierania z ZTP)
// i autobusy Małopolskich Linii Dowozowych (GTFS Kolei Małopolskich, CC BY 4.0 — dane.gov.pl, zbiór 3083). Kursy MLD: „krkL:…”, słupki „L…”.
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import * as G from "./gtfs.mjs";
import { addFar } from "./far.mjs";
import { simplify } from "./stop-walk.mjs";
import StopMatch from "../../stop-match.js";
import { shapeCollector } from "./shapes.mjs";
let SHAPES = shapeCollector();   // TODO 196: przebiegi tras do mapy

const DIR = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] == null ? true : m[2]] : [a, true]; }));
const OUT = path.resolve(args.out || path.join(DIR, "out/krk"));
const MLD = args.mld ? path.resolve(args.mld) : null, MLD_URL = "https://gtfs.kolejemalopolskie.com.pl/?download=L2hvbWUvcmdfdXNlci9yZ191c2VyL0dURlMtU1QvR1RGUy56aXA%3D";   // TODO 212: ten sam rozkład co ald-gtfs.zip, ale numery kursów zgodne z danymi na żywo (GTFS-RT)
const FEEDS = ["A", "M", "T"], BASE = "https://gtfs.ztp.krakow.pl/GTFS_KRK_";
const RADIUS = 800, MAX_WALK = 10, DOWN_MAX = 120, UP_MAX = 90;
const WF = path.join(DIR, "krk-walk-cache.json"), WALK = fs.existsSync(WF) ? JSON.parse(fs.readFileSync(WF, "utf8")) : { at: null, entries: {}, pairs: {} };
// Kraków Główny: +2 min do drogi z mapy (długie perony, tłok); przystanek tramwajowy w tunelu leży pod peronami, a mapa jest płaska — czas ostrożny
const FIX = { "Kraków Główny": { plus: 2, walk: { "901-01": [5, 6], "901-02": [5, 6] } } };
function walkOf(id, name, c, d) {
  const e = WALK.entries[id + "|" + c], fx = FIX[name] || {}, f = (fx.walk || {})[c], plus = fx.plus || 0;
  if (f) return { near: f[0], w: f, chk: 1, src: "override" };
  if (!e || e.src === "fallback") { const m = Math.ceil(d * 1.4 / 1.2 / 60) + 2 + plus; return { near: m - plus, w: [m, m], chk: 1, src: "fallback" }; }
  return { near: e.min, w: [e.min + plus, e.max + plus], p: plus ? Object.fromEntries(Object.entries(e.byPlat).map(([k, v]) => [k, v + plus])) : e.byPlat, ns: e.ns && e.ns.map(x => x + plus), nsPart: e.nsPart,
    stairs: e.obst.includes("schody") || undefined, cx: e.cx || undefined, sig: e.sig || undefined, rx: e.rx || undefined, chk: e.src !== "osm" || e.apx || e.check ? 1 : 0, src: e.src, pts: e.pts };
}
const pl = d => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(d);
const hav = (a, b, c, d) => { const t = Math.PI / 180, x = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
const put = (f, o) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); };

async function zips() {
  if (args.zips) return Object.fromEntries(FEEDS.map(f => [f, path.join(args.zips, f + ".zip")]));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "krk-")), out = {};
  for (const f of FEEDS) {
    const r = await fetch(BASE + f + ".zip", { headers: { "User-Agent": "czy-zdaze-gtfs/1.0" } });
    if (!r.ok) throw new Error("ZTP " + f + ": HTTP " + r.status);
    out[f] = path.join(dir, f + ".zip"); fs.writeFileSync(out[f], Buffer.from(await r.arrayBuffer()));
  }
  return out;
}

async function readFeed(f, zip, days) {
  const cal = G.readTable(zip, "calendar.txt"), cd = G.readTable(zip, "calendar_dates.txt");
  const on = days.map(d => G.activeServices(cal, cd, d));
  const routes = new Map(G.readTable(zip, "routes.txt").map(r => [r.route_id, [r.route_short_name, +r.route_type === 900 ? 0 : +r.route_type]]));
  const stops = new Map(G.readTable(zip, "stops.txt").map(s => [s.stop_id, s]));
  const trips = new Map();
  for (const t of G.readTable(zip, "trips.txt")) { const d = on.map(s => s.has(t.service_id)); if (d.some(Boolean)) trips.set(t.trip_id, { on: d, rt: routes.get(t.route_id) || ["?", 3], head: t.trip_headsign, shape: t.shape_id, rows: [] }); }
  await G.streamTable(zip, "stop_times.txt", r => {
    const t = trips.get(r.trip_id), a = G.hmsMin(r.arrival_time), d = G.hmsMin(r.departure_time);
    if (t && a != null && d != null && stops.has(r.stop_id)) t.rows.push([+r.stop_sequence, r.stop_id, a, d, (r.pickup_type === "1" ? 1 : 0) + (r.drop_off_type === "1" ? 2 : 0)]);
  });
  for (const t of trips.values()) t.rows.sort((a, b) => a[0] - b[0]);
  return { f, stops, trips, zip };
}

// ten sam kod słupka w dwóch plikach = jeden przystanek, o ile leżą blisko siebie
const poles = new Map();
function poleKey(feed, s) {
  if (s._k) return s._k;
  const lat = +s.stop_lat, lon = +s.stop_lon; let k = s.stop_code || feed + s.stop_id;
  const p = poles.get(k);
  if (p && hav(p.lat, p.lon, lat, lon) > 120) k += feed.toLowerCase();
  if (!poles.has(k)) poles.set(k, { name: s.stop_name.trim(), lat, lon });
  return (s._k = k);
}

// plan dla /api/krk-rt: kursy wg pliku i godziny startu, z numerami przystanków ZTP (dane na żywo podają godzinę na przystanku)
function plan(feeds, i, dates, put) {
  for (const F of feeds) {
    const by = new Map();
    for (const [di, shift] of [[i - 1, -1440], [i, 0]]) for (const [tid, t] of F.trips) {
      const rows = t.rows; if (!t.on[di] || rows.length < 2) continue;
      const s0 = rows[0][3], t0 = s0 + shift; if (t0 + rows[rows.length - 1][2] - s0 < -120 || t0 >= 1440) continue;
      const h = Math.max(0, Math.floor(t0 / 60)), o = by.get(h) || by.set(h, { s: [], p: [], t: {}, si: new Map(), pi: new Map() }).get(h);
      const ss = rows.map(r => { if (!o.si.has(r[1])) { o.si.set(r[1], o.s.length); o.s.push(r[1]); } return o.si.get(r[1]); }), off = rows.map(r => r[3] - s0), k = ss + "|" + off;
      if (!o.pi.has(k)) { o.pi.set(k, o.p.length); o.p.push([ss, off]); }
      (o.t[tid] = o.t[tid] || []).push([t0, o.pi.get(k), dates[di].slice(8)]);
    }
    for (const [h, o] of by) put("plan/" + dates[i] + "/" + F.f + "-" + h + ".json", { s: o.s, p: o.p, t: o.t });
  }
}

function network(feeds, i, dates) {   // i = indeks dnia w days (days[0] = dzień przed pierwszym)
  const out = { names: [], stops: [], lines: [], pats: [], trips: [] }, ni = new Map(), si = new Map(), li = new Map(), pi = new Map();
  const idx = (m, k, list, v) => { if (!m.has(k)) { m.set(k, list.length); list.push(v()); } return m.get(k); };
  for (const F of feeds) for (const [di, shift] of [[i - 1, -1440], [i, 0]]) for (const [tid, t] of F.trips) {
    const rows = t.rows; if (!t.on[di] || rows.length < 2) continue;
    const s0 = rows[0][3], t0 = s0 + shift; if (t0 + rows[rows.length - 1][2] - s0 < 0) continue;
    const l = idx(li, t.rt.join("|") + "|" + t.head, out.lines, () => [...t.rt, t.head]);
    const seq = rows.map(r => { const k = poleKey(F.f, F.stops.get(r[1])); return idx(si, k, out.stops, () => { const p = poles.get(k); return [idx(ni, p.name, out.names, () => p.name), +p.lat.toFixed(5), +p.lon.toFixed(5), k]; }); });
    const off = []; rows.forEach(r => off.push(r[2] - s0, r[3] - s0));
    const fl = rows.map(r => r[4]).join("");
    SHAPES.add(F.zip, t.shape, t.rt[0], seq.map(x => out.stops[x][3]));
    out.trips.push([idx(pi, l + "|" + seq + "|" + off + "|" + fl, out.pats, () => [l, seq, off, fl]), t0, "krk" + F.f + ":" + tid + "~" + dates[di].slice(8)]);   // plik + dzień rozkładowy — te same numery kursów wracają każdego dnia
  }
  out.trips.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out;
}

async function fresh() {
  const today = args.date || pl(new Date()), dow = new Date(today + "T12:00:00Z").getUTCDay();
  const n = Math.max(3, (dow === 0 ? 7 : 7 - dow) + 1), days = Array.from({ length: n + 1 }, (_, i) => G.addDays(today, i - 1)), dates = days.slice(1);
  const z = await zips(), feeds = [];
  for (const f of FEEDS) feeds.push(await readFeed(f, z[f], days));
  let nets = dates.map((d, i) => network(feeds, i + 1, days));
  // TODO 232 (15.12): po zmianie rozkładu ZTP miało 19.12 tylko 2577 kursów i cały świeży rozkład był odrzucany (od 14.12 zostawał stary z 13.12,
  // a dane na żywo tramwajów nie pasowały do kursów). Teraz: odrzucamy tylko, gdy za mało kursów dziś albo jutro; dalsze dni od pierwszego
  // „chudego” odcinamy (następne pobranie jutro uzupełni zakres).
  const thin = nets.findIndex(x => x.trips.length < 3000);
  if (thin >= 0 && thin < 2) throw new Error("za mało kursów " + dates[thin] + ": " + nets[thin].trips.length);
  if (thin >= 2) { console.log("Kraków: za mało kursów " + dates[thin] + " (" + nets[thin].trips.length + ") — zakres do " + dates[thin - 1]); nets = nets.slice(0, thin); dates.length = thin; }
  build(nets, dates, new Date().toISOString());
  dates.slice(0, 3).forEach((d, i) => plan(feeds, i + 1, days, put));
  await SHAPES.write(path.join(OUT, "shapes"));
}
// te same rozkłady (bez ponownego pobierania z ZTP), nowe przejścia piesze
function rebuild(dir, gen) {
  const files = fs.readdirSync(path.join(dir, "network")).sort(), nets = files.map(f => JSON.parse(fs.readFileSync(path.join(dir, "network", f), "utf8")));
  nets.forEach(n => n.stops.forEach(s => poles.set(s[3], { name: n.names[s[0]], lat: s[1], lon: s[2] })));
  build(nets, files.map(f => f.slice(0, 10)), gen);
  for (const d of ["plan", "shapes"]) if (fs.existsSync(path.join(dir, d))) fs.cpSync(path.join(dir, d), path.join(OUT, d), { recursive: true });
}

function build(nets, dates, gen) {
  const n = dates.length;
  const range = [dates[0], dates[n - 1]];
  const geo = JSON.parse(fs.readFileSync(path.join(DIR, "../../data/stations-geo.json"), "utf8")).stations;
  const pass = new Set(JSON.parse(fs.readFileSync(path.join(DIR, "../../data/stations-pl.json"), "utf8")).stations.map(s => s[0]));
  const index = { v: 1, city: "krk", generated: gen, range, missingDays: [], sources: FEEDS, license: "ZTP w Krakowie – www.ztp.krakow.pl (CC BY 4.0)", dataset: "https://www.ztp.krakow.pl", maxWalkMin: MAX_WALK, walks: WALK.at, stations: [] };
  if (MLD) Object.assign(index, { sources: [...FEEDS, "L"], mld: new Date().toISOString(), license: "ZTP w Krakowie – www.ztp.krakow.pl i Koleje Małopolskie / Województwo Małopolskie (CC BY 4.0)" });
  const feeders = new Map(), egress = new Map();
  const note = (m, nm, id, off) => { const e = m.get(nm) || m.set(nm, new Map()).get(nm); if (!(e.get(id) <= off)) e.set(id, off); };
  const used = new Map(); nets.forEach(x => x.stops.forEach(s => used.set(s[3], s)));
  for (const [id, name, lat, lon] of geo) {
    const city = lat >= 49.8 && lat <= 50.35 && lon >= 19.5 && lon <= 20.5;
    if (!pass.has(id) || !(city || (MLD && lat > 49.1 && lat < 50.6 && lon > 18.9 && lon < 21.5))) continue;
    const near = [...used.keys()].map(c => { const p = poles.get(c), d = hav(lat, lon, p.lat, p.lon); return { c, p, d }; }).filter(x => x.d <= RADIUS).map(x => Object.assign(x, { w: walkOf(id, name, x.c, x.d) })).filter(x => x.w.near <= MAX_WALK).sort((a, b) => a.w.w[0] - b.w.w[0] || a.d - b.d);
    if (!near.length && !city) continue;
    index.stations.push({ id, n: name, lat, lon, s: near.map(x => [x.c, x.p.name, ...x.w.w, x.w.ns === undefined ? -2 : x.w.ns === null ? -1 : x.w.ns[1], x.w.nsPart ? 1 : 0, x.w.chk]) });
    if (!near.length) continue;
    const at = new Map(near.map((x, i) => [x.c, i]));
    const D = { lines: [], li: new Map(), ds: [], di: new Map(), pt: [], pi: new Map(), days: {} }, A = { lines: [], li: new Map(), ds: [], di: new Map(), pt: [], pi: new Map(), days: {} };
    const add = (B, date, min, line, si, tid, k, list) => {
      const lk = line.join("|"); if (!B.li.has(lk)) { B.li.set(lk, B.lines.length); B.lines.push(line); }
      const flat = []; for (const [nm, o] of list) { if (!B.di.has(nm)) { B.di.set(nm, B.ds.length); B.ds.push(nm); } flat.push(B.di.get(nm), o); }
      const pk = flat.join(","); if (flat.length && !B.pi.has(pk)) { B.pi.set(pk, B.pt.length); B.pt.push(flat); }
      B.days[date].push([min, B.li.get(lk), si, tid, k, flat.length ? B.pi.get(pk) : -1]);
    };
    nets.forEach((net, i) => {
      const date = dates[i], ix = net.stops.map(s => at.get(s[3])); D.days[date] = []; A.days[date] = [];
      const nm = s => net.names[net.stops[s][0]], cache = new Map(), seen = new Set();
      for (const [p, t0, tid] of net.trips) {
        const [l, seq, off, fl] = net.pats[p];
        if (!cache.has(p)) cache.set(p, seq.map((s, k) => {
          if (ix[s] == null) return null;
          const down = [], up = [], s1 = new Set(), s2 = new Set();
          for (let q = k + 1; q < seq.length; q++) { const o = off[2 * q] - off[2 * k + 1], x = nm(seq[q]); if (o > DOWN_MAX) break; if (!(fl[q] & 2) && !s1.has(x)) { s1.add(x); down.push([x, o]); } }
          for (let q = k - 1; q >= 0; q--) { const o = off[2 * k] - off[2 * q + 1], x = nm(seq[q]); if (o > UP_MAX) break; if (!(fl[q] & 1) && !s2.has(x)) { s2.add(x); up.push([x, o]); } }
          if (!(fl[k] & 1)) down.forEach(e => note(egress, e[0], id, e[1]));
          if (!(fl[k] & 2)) up.forEach(e => note(feeders, e[0], id, e[1]));
          return { k, si: ix[s], down, up };
        }).filter(Boolean));
        for (const c of cache.get(p)) {
          const md = t0 + off[2 * c.k + 1], ma = t0 + off[2 * c.k], kd = "d" + c.si + "|" + md + "|" + l, ka = "a" + c.si + "|" + ma + "|" + l;
          if (c.down.length && !(fl[c.k] & 1) && md >= 0 && md < 1440 && !seen.has(kd)) { seen.add(kd); add(D, date, md, net.lines[l], c.si, tid, c.k + 1, c.down); }
          if (c.up.length && !(fl[c.k] & 2) && ma >= 0 && ma < 1440 && !seen.has(ka)) { seen.add(ka); add(A, date, ma, net.lines[l], c.si, tid, c.k + 1, c.up); }
        }
      }
      D.days[date].sort((a, b) => a[0] - b[0]); A.days[date].sort((a, b) => a[0] - b[0]);
    });
    const pts = near.filter(x => x.w.pts && x.w.pts.length > 1).map(x => [x.c, simplify(x.w.pts, 3).map(q => [+q[0].toFixed(5), +q[1].toFixed(5)])]);
    if (pts.length) put("stations/" + id + "-walk.json", { v: 1, id, src: "© OpenStreetMap contributors (ODbL)", stops: Object.fromEntries(pts) });
    const head = { v: 1, id, name, generated: gen, range };
    put("stations/" + id + ".json", { ...head, stops: near.map(x => ({ c: x.c, n: x.p.name, lat: x.p.lat, lon: x.p.lon, w: x.w.w, p: x.w.p, stairs: x.w.stairs, ns: x.w.ns, nsPart: x.w.nsPart, cx: x.w.cx, sig: x.w.sig, rx: x.w.rx, src: x.w.src })), lines: D.lines, days: D.days, ds: D.ds, pt: D.pt });
    put("stations/" + id + "-arr.json", { ...head, stops: near.map(x => ({ c: x.c, n: x.p.name, w: x.w.w, p: x.w.p, ns: x.w.ns, nsPart: x.w.nsPart })), lines: A.lines, us: A.ds, up: A.pt, days: A.days });
  }
  addFar(index, nets[0]);
  // czasy przejść między przystankami (fw; fwr = wzdłuż jezdni, przybliżone) i ich przebiegi do mapki
  const OSM = "© OpenStreetMap contributors (ODbL)", way = Object.entries(WALK.pairs).filter(e => e[1][2] >= 0);
  for (const net of nets) {
    const ix = new Map(net.stops.map((s, i) => [s[3], i])); net.fw = []; net.fwr = [];
    for (const [k, v] of way) { const [a, b] = k.split("|").map(c => ix.get(c)); if (a != null && b != null) { net.fw.push(a, b, v[0]); if (v[6] === "r") net.fwr.push(a, b); } }
  }
  put("stopwalk/krk.json", { v: 1, src: OSM, w: Object.fromEntries(way.map(([k, v]) => [k, v[5]])) });
  index.stations = index.stations.filter(s => s.s.length || s.far).sort((a, b) => a.n.localeCompare(b.n, "pl"));
  if (index.stations.filter(s => s.s.length).length < 10) throw new Error("za mało stacji");
  const top = m => Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort((a, b) => a[1] - b[1]).slice(0, 6)]));
  put("feeders.json", { v: 1, generated: gen, stops: top(feeders) });
  put("egress.json", { v: 1, generated: gen, stops: top(egress) });
  put("stop-names.json", { v: 1, date: dates[0], names: [...new Set(nets[0].names)].sort((x, y) => x.localeCompare(y, "pl")) });
  nets.forEach((x, i) => put("network/" + dates[i] + ".json", { ...x, v: 1, date: dates[i], generated: gen }));
  put("index.json", index);
  console.log("Kraków:", dates[0], "–", dates[n - 1], "kursów:", nets.map(x => x.trips.length).join(" "), "stacje:", index.stations.map(s => s.n + " " + s.s.length).join(", "));
}

// sieć MLD dopisana do gotowej sieci Krakowa na te same dni
async function withMld() {
  const ix = JSON.parse(fs.readFileSync(path.join(MLD, "index.json"), "utf8")), files = fs.readdirSync(path.join(MLD, "network")).sort(), dates = files.map(f => f.slice(0, 10)), today = pl(new Date());
  const nets = files.map(f => JSON.parse(fs.readFileSync(path.join(MLD, "network", f), "utf8")));
  nets.forEach(n => n.stops.forEach(s => poles.set(s[3], { name: n.names[s[0]], lat: s[1], lon: s[2] })));
  let zip = args.zip;
  if (!zip) {
    const r = await fetch(MLD_URL, { headers: { "User-Agent": "czy-zdaze-gtfs/1.0" } }); if (!r.ok) throw new Error("MLD: HTTP " + r.status);
    zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mld-")), "mld.zip"); fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  }
  const days = [G.addDays(dates[0], -1), ...dates], F = await readFeed("L", zip, days), first = new Map();
  const byKey = new Map();   // TODO 330: MLD pisze „R.Reagana”, ZTP „R. Reagana” — ten sam przystanek
  for (const n of nets) for (const s of n.stops) { const x = n.names[s[0]]; if (!first.has(x)) first.set(x, s); if (!byKey.has(StopMatch.key(x))) byKey.set(StopMatch.key(x), x); }
  for (const s of F.stops.values()) {   // ta sama nazwa w innym miejscu (> 1 km) → dopisek, żeby nie skleić dwóch przystanków
    s._k = "L" + (s.stop_code || s.stop_id); const lat = +s.stop_lat, lon = +s.stop_lon; let name = s.stop_name.trim();
    const z = byKey.get(StopMatch.key(name)); if (z && z !== name) { const q = first.get(z); if (hav(q[1], q[2], lat, lon) <= 1000) name = z; }
    const o = first.get(name); if (o && hav(o[1], o[2], lat, lon) > 1000) name += " (MLD)";
    const p = poles.get(s._k); if (p && hav(p.lat, p.lon, lat, lon) > 120) s._k = "L" + s.stop_id;
    poles.set(s._k, { name, lat, lon });
  }
  const cnt = nets.map((n, i) => {
    if (dates[i] >= "2026-12-13" && today < "2026-12-13") return 0;   // plik ma tylko bieżący rozkład, a od 13.12.2026 część linii jedzie inaczej
    const m = network([F], i + 1, days), ni = new Map(n.names.map((x, k) => [x, k])), N = m.names.map(x => { if (!ni.has(x)) { ni.set(x, n.names.length); n.names.push(x); } return ni.get(x); });
    const so = n.stops.length, lo = n.lines.length, po = n.pats.length;
    m.stops.forEach(s => n.stops.push([N[s[0]], s[1], s[2], s[3]])); m.lines.forEach(l => n.lines.push(l));
    m.pats.forEach(p => n.pats.push([p[0] + lo, p[1].map(s => s + so), p[2], p[3]])); m.trips.forEach(t => n.trips.push([t[0] + po, t[1], t[2]]));
    return m.trips.length;
  });
  if (!cnt.some(x => x > 300) && today !== "2026-12-13") throw new Error("MLD: za mało kursów " + cnt);
  console.log("MLD kursów:", cnt.join(" ")); build(nets, dates, ix.generated);
  await SHAPES.write(path.join(OUT, "shapes"));
}

const prev = args.prev && fs.existsSync(path.join(args.prev, "index.json")) ? args.prev : null;
const usePrev = why => {
  const ix = JSON.parse(fs.readFileSync(path.join(prev, "index.json"), "utf8")), newer = WALK.at && ix.walks !== WALK.at;
  fs.rmSync(OUT, { recursive: true, force: true });
  if (newer) try { rebuild(prev, ix.generated); return console.log("Kraków: poprzednie rozkłady, nowe przejścia piesze (" + why + ")"); } catch (e) { console.log("Kraków: przejścia —", e.message || e); fs.rmSync(OUT, { recursive: true, force: true }); }
  fs.cpSync(prev, OUT, { recursive: true }); console.log("Kraków: poprzednie dane (" + why + ")");
};
if (MLD) { fs.rmSync(OUT, { recursive: true, force: true }); try { await withMld(); } catch (e) { fs.rmSync(OUT, { recursive: true, force: true }); if (!prev) throw e; fs.cpSync(prev, OUT, { recursive: true }); console.log("MLD: poprzednie dane (" + (e.message || e) + ")"); } }
else if (prev && pl(new Date(JSON.parse(fs.readFileSync(path.join(prev, "index.json"), "utf8")).generated)) === pl(new Date())) usePrev("pobrane już dziś");
else try { await fresh(); } catch (e) { if (!prev) { fs.rmSync(OUT, { recursive: true, force: true }); throw e; } usePrev(e.message || e); }
