// TODO 267 (16.12.2026): dane komunikacji miejskiej kolejnych miast w TYM SAMYM układzie plików co GZM i Kraków — miasto = wpis w miasta.json.
//   node tools/miasta/build.mjs --miasto=ryb --out=KATALOG [--prev=KATALOG] [--zip=PLIK] [--date=RRRR-MM-DD]
// Kraków i GZM mają własne programy (tools/gzm) i ten plik ich nie dotyka. Gdy budowanie się nie uda, zostają poprzednie dane (--prev).
// Numery kursów: „ryb0:<trip_id>~<dzień>” (źródło „lista”: numer wydania, „wro181:…”), słupki: „ryb_<kod>”. Przejścia piesze: walk-<kod>.json (tools/gzm/krk-walk.mjs, © OpenStreetMap
// contributors, ODbL); przystanek, którego tam nie ma: szacunek (linia prosta × 1,4 przy 1,2 m/s + 2 min) z oznaczeniem „do sprawdzenia”.
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import * as G from "../gzm/gtfs.mjs";
import { addFar } from "../gzm/far.mjs";
import { simplify } from "../gzm/stop-walk.mjs";
import { readTxc } from "./txc.mjs";
import { pickReleases } from "./lista.mjs";
import { shapeCollector } from "../gzm/shapes.mjs";
const SHAPES = shapeCollector();   // TODO 196: przebiegi tras do mapy (źródła bez shapes.txt — np. TransXChange w Opolu — zostają bez nich)

const DIR = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(DIR, "../..");
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] == null ? true : m[2]] : [a, true]; }));
const KOD = String(args.miasto || ""), M = JSON.parse(fs.readFileSync(path.join(DIR, "miasta.json"), "utf8"))[KOD];
if (!M || !M.zrodlo) throw new Error("nieznane miasto: " + KOD);
const OUT = path.resolve(args.out || path.join(DIR, "out", KOD)), RADIUS = 800, MAX_WALK = 10, DOWN_MAX = 120, UP_MAX = 90;
const WF = path.join(DIR, "walk-" + KOD + ".json"), WALK = fs.existsSync(WF) ? JSON.parse(fs.readFileSync(WF, "utf8")) : { at: null, entries: {}, pairs: {} };
const pl = d => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(d);
const hav = (a, b, c, d) => { const t = Math.PI / 180, x = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
const put = (f, o) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); };

// --- pobieranie: [{ zip, from }] — od którego dnia obowiązuje plik (chmura z katalogami RRRR.MM.DD; null = zawsze)
async function get(url, opt = {}) {
  let last; for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { ...opt, headers: { "User-Agent": "czy-zdaze-gtfs/1.0", ...(opt.headers || {}) }, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error("HTTP " + r.status); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { last = e; await new Promise(r => setTimeout(r, 3000 * (i + 1))); }
  }
  throw new Error(new URL(url).host + ": " + (last.message || last));
}
async function sources(days, all) {   // all = days z dniem poprzednim na początku (kursy po północy)
  if (args.zip) return [{ zip: path.resolve(args.zip), from: null }];
  const Z = M.zrodlo, dir = fs.mkdtempSync(path.join(os.tmpdir(), KOD + "-")), save = (n, b) => { if (b.readUInt32BE(0) !== 0x504b0304) throw new Error("to nie jest plik ZIP"); const p = path.join(dir, n + ".zip"); fs.writeFileSync(p, b); return p; };
  if (Z.typ === "plik") return [{ zip: save("0", await get(Z.url)), from: null }];
  if (Z.typ === "strona") {
    const m = new RegExp(Z.wzor).exec((await get(Z.url)).toString("utf8")); if (!m) throw new Error("brak linku do pliku na stronie");
    return [{ zip: save("0", await get(m[0].replace(/&amp;/g, "&"))), from: null }];
  }
  if (Z.typ === "wydania") {   // strona z listą plików RRRR.MM.DD.zip (Opole, TransXChange): obowiązujące wydanie i te, które wejdą w życie w zakresie dni
    const all = new Map([...(await get(Z.url)).toString("utf8").matchAll(new RegExp(Z.wzor, "g"))].map(m => [m.slice(1, 4).join("-"), new URL(m[0], Z.url).href])), ds = [...all.keys()].sort();
    const use = [...ds.filter(d => d <= days[0]).slice(-1), ...ds.filter(d => d > days[0] && d <= days[days.length - 1])]; if (!use.length) throw new Error("brak wydania na dziś: " + ds.join(" "));
    const out = []; for (const d of use) out.push({ zip: save(d, await get(all.get(d))), from: d }); return out;
  }
  if (Z.typ === "lista") return pickReleases((await get(Z.url)).toString("utf8"), Z, all, M.min, async (nr, href) => save(nr, await get(new URL(href, Z.url).href)));   // Wrocław: wydania nachodzą na siebie
  if (Z.typ === "haslo") {   // TODO 362 (Olkusz): imienny dostęp — adres, login i hasło tylko z sekretów akcji (nazwy zmiennych w miasta.json)
    const env = k => { const v = process.env[Z[k]]; if (!v) throw new Error("brak sekretu " + Z[k]); return v.trim(); };
    let b; try { const r = await fetch(env("url"), { headers: { Authorization: "Basic " + Buffer.from(env("login") + ":" + env("haslo")).toString("base64"), "User-Agent": "czy-zdaze-gtfs/1.0" }, signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error("HTTP " + r.status); b = Buffer.from(await r.arrayBuffer()); }
    catch (e) { throw new Error("źródło z hasłem: " + (e.cause && e.cause.code || e.message || e)); }
    return [{ zip: save("0", b), from: null }];
  }
  const auth = { Authorization: "Basic " + Buffer.from(Z.token + ":").toString("base64") }, base = Z.url + encodeURIComponent(Z.katalog) + "/";   // publiczne udostępnienie, bez hasła
  const list = async (u, depth) => [...(await get(u, { method: "PROPFIND", headers: { ...auth, Depth: depth } })).toString("utf8").matchAll(/<d:href>([^<]+)/g)].map(x => decodeURIComponent(x[1]));
  const dirs = [...new Set((await list(base, "1")).map(h => (/\/(\d{4})\.(\d\d)\.(\d\d)\/$/.exec(h) || []).slice(1).join("-")).filter(Boolean))].sort();
  const cur = dirs.filter(d => d <= days[0]).slice(-1), use = [...cur, ...dirs.filter(d => d > days[0] && d <= days[days.length - 1])];
  if (!use.length) throw new Error("brak katalogu na dziś: " + dirs.join(" "));
  const out = [];
  for (const d of use) {
    const n = d.replace(/-/g, "."), f = (await list(base + n + "/", "1")).map(h => h.split("/").pop()).find(x => /^GTFS.*\.zip$/i.test(x)); if (!f) throw new Error("brak GTFS w " + n);
    out.push({ zip: save(n, await get(base + n + "/" + encodeURIComponent(f), { headers: auth })), from: d });
  }
  return out;
}

// „ALEJA JANA PAWŁA II - UNIWERSYTET” → „Aleja Jana Pawła II - Uniwersytet”, „KAMIEŃSKIEGO (Pętla)” → „Kamieńskiego (Pętla)” (skróty i liczby rzymskie
// bez zmian; „I” na końcu członu to liczba, w środku spójnik). bezNumeru: numer słupka w nazwie („GALERIA DOMINIKAŃSKA 03”) — jeden przystanek.
const KEEP = new Set(["PKP", "PKS", "MPK", "ZUS", "KSSE", "AGH", "UJD", "NMP", "AK", "SA", "MOSIR", "OSP", "TRW", "ZF", "CGR", "WORD", "CKS", "ROD", "DSW", "WOŚ", "FAT", "ZOO", "AWF", "USK", "SOR", "RCZ", "CH"]), LOW = new Set(["i", "w", "we", "z", "ze", "na", "nad", "pod", "przy", "od", "do"]);
const NR = M.bezNumeru ? new RegExp(M.bezNumeru) : null;
const tidy = s => {
  s = s.trim().replace(/\s+/g, " "); if (M.utnij) s = s.replace(new RegExp(M.utnij), "");   // TODO 362: dopisek przewoźnika w nazwie (ten sam przystanek pod kilkoma nazwami)
  if (!M.wersaliki) return s; if (NR) s = s.replace(NR, "$1");
  const all = s === s.toUpperCase();
  return s.replace(/[\p{L}\d]+/gu, (w, at) => {
    if (KEEP.has(w) || /\d/.test(w) || w !== w.toUpperCase() || (!all && w.length < 3 && !/^(PL|AL|UL|OS|ŚW)$/.test(w))) return w;
    if (w === "I" ? !at || !/^ \p{L}/u.test(s.slice(at + 1)) : /^[IVX]+$/.test(w)) return w;
    const l = w.toLowerCase(); return at && LOW.has(l) ? l : w[0] + l.slice(1);
  });
};

async function readFeed(f, src, next, days) {
  if (M.format === "txc") {
    const { stops, trips, made } = await readTxc(src.zip, days, days.map((d, i) => !(src.from && i > 0 && d < src.from) && !(next && d >= next.from)));
    if (made && !(MADE > made)) MADE = made;
    for (const t of trips.values()) t.head = tidy(t.head || stops.get(t.rows[t.rows.length - 1][1]).stop_name);
    return { f, stops, trips };
  }
  const cal = G.readTable(src.zip, "calendar.txt"), cd = G.readTable(src.zip, "calendar_dates.txt"), byD = new Map(); for (const r of cd) (byD.get(r.date) || byD.set(r.date, []).get(r.date)).push(r);
  const on = days.map((d, i) => (src.days && !src.days.has(d)) || (src.from && i > 0 && d < src.from) || (next && d >= next.from) ? new Set() : G.activeServices(cal, byD.get(G.ymd(d)) || [], d));
  const routes = new Map(G.readTable(src.zip, "routes.txt").map(r => { const t = +r.route_type; return [r.route_id, [r.route_short_name.trim(), t === 900 || t === 0 ? 0 : t === 800 || t === 11 ? 11 : 3]]; }));
  const stops = new Map(G.readTable(src.zip, "stops.txt").map(s => [s.stop_id, s])), trips = new Map();
  for (const t of G.readTable(src.zip, "trips.txt")) { const d = on.map(s => s.has(t.service_id)); if (d.some(Boolean)) trips.set(t.trip_id, { on: d, rt: routes.get(t.route_id) || ["?", 3], head: (t.trip_headsign || "").trim(), shape: t.shape_id, rows: [] }); }
  await G.streamTable(src.zip, "stop_times.txt", r => {
    const t = trips.get(r.trip_id), a = G.hmsMin(r.arrival_time), d = G.hmsMin(r.departure_time);
    if (t && a != null && d != null && stops.has(r.stop_id)) t.rows.push([+r.stop_sequence, r.stop_id, a, d, (r.pickup_type === "1" ? 1 : 0) + (r.drop_off_type === "1" ? 2 : 0)]);
  });
  for (const t of trips.values()) { t.rows.sort((a, b) => a[0] - b[0]); if (t.rows.length) t.head = t.head ? tidy(t.head) : tidy(stops.get(t.rows[t.rows.length - 1][1]).stop_name); }   // bez napisu na wozie — ostatni przystanek
  return { f, stops, trips, zip: src.zip };
}

const poles = new Map(); let MADE = null;   // dzień wytworzenia danych u źródła (Opole wymaga podania)
function poleKey(f, s) {
  if (s._k) return s._k;
  const lat = +s.stop_lat, lon = +s.stop_lon; let k = KOD + "_" + (s.stop_code || s.stop_id).trim().replace(/[|\s]/g, "-");
  for (let p; (p = poles.get(k)) && hav(p.lat, p.lon, lat, lon) > 120;) k += "x";   // ten sam kod w innym miejscu
  if (!poles.has(k)) poles.set(k, { name: tidy(s.stop_name), lat, lon });
  return (s._k = k);
}

function network(feeds, i, dates) {   // i = indeks dnia w dates (dates[0] = dzień przed pierwszym — kursy po północy)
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
    out.trips.push([idx(pi, l + "|" + seq + "|" + off + "|" + fl, out.pats, () => [l, seq, off, fl]), t0, KOD + F.f + ":" + tid + "~" + dates[di].slice(8)]);
  }
  out.trips.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out;
}

function walkOf(id, c, d) {
  const e = WALK.entries[id + "|" + c];
  if (!e || e.src === "fallback") { const m = Math.ceil(d * 1.4 / 1.2 / 60) + 2; return { near: m, w: [m, m], chk: 1, src: "fallback" }; }
  return { near: e.min, w: [e.min, e.max], p: e.byPlat, ns: e.ns, nsPart: e.nsPart, stairs: e.obst.includes("schody") || undefined, cx: e.cx || undefined, sig: e.sig || undefined, rx: e.rx || undefined, chk: e.src !== "osm" || e.apx || e.check ? 1 : 0, src: e.src, pts: e.pts };
}

async function fresh() {
  const today = args.date || pl(new Date()), dow = new Date(today + "T12:00:00Z").getUTCDay();
  const n = Math.max(3, (dow === 0 ? 7 : 7 - dow) + 1), days = Array.from({ length: n + 1 }, (_, i) => G.addDays(today, i - 1)), dates = days.slice(1), src = await sources(dates, days), feeds = [];
  for (let i = 0; i < src.length; i++) feeds.push(await readFeed(src[i].nr || i, src[i], src[i + 1], days));
  let nets = dates.map((d, i) => network(feeds, i + 1, days));
  const thin = nets.findIndex(x => x.trips.length < M.min);
  if (thin >= 0 && thin < 2) throw new Error("za mało kursów " + dates[thin] + ": " + nets[thin].trips.length);
  if (thin >= 2) { console.log(M.nazwa + ": za mało kursów " + dates[thin] + " (" + nets[thin].trips.length + ") — zakres do " + dates[thin - 1]); nets = nets.slice(0, thin); dates.length = thin; }
  build(nets, dates, new Date().toISOString());
  await SHAPES.write(path.join(OUT, "shapes"));
}

function build(nets, dates, gen) {
  const range = [dates[0], dates[dates.length - 1]];
  const geo = JSON.parse(fs.readFileSync(path.join(ROOT, "data/stations-geo.json"), "utf8")).stations, pass = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, "data/stations-pl.json"), "utf8")).stations.map(s => s[0]));
  const index = { v: 1, city: KOD, name: M.nazwa, generated: gen, range, missingDays: [], sources: [KOD], license: M.licencja, dataset: M.strona, made: MADE || undefined, maxWalkMin: MAX_WALK, walks: WALK.at, stations: [] };
  const feeders = new Map(), egress = new Map(), note = (m, nm, id, off) => { const e = m.get(nm) || m.set(nm, new Map()).get(nm); if (!(e.get(id) <= off)) e.set(id, off); };
  const used = new Set(); nets.forEach(x => x.stops.forEach(s => used.add(s[3])));
  for (const [id, name, lat, lon] of geo) {
    if (!pass.has(id)) continue;
    const raw = [...used].map(c => { const p = poles.get(c); return { c, p, d: hav(lat, lon, p.lat, p.lon) }; }).filter(x => x.d <= 2500); if (!raw.length) continue;
    const near = raw.filter(x => x.d <= RADIUS).map(x => Object.assign(x, { w: walkOf(id, x.c, x.d) })).filter(x => x.w.near <= MAX_WALK).sort((a, b) => a.w.w[0] - b.w.w[0] || a.d - b.d);
    index.stations.push({ id, n: name, lat, lon, s: near.map(x => [x.c, x.p.name, ...x.w.w, x.w.ns === undefined ? -2 : x.w.ns === null ? -1 : x.w.ns[1], x.w.nsPart ? 1 : 0, x.w.chk]) });
    if (!near.length) continue;
    const at = new Map(near.map((x, i) => [x.c, i])), B = () => ({ lines: [], li: new Map(), ds: [], di: new Map(), pt: [], pi: new Map(), days: {} }), D = B(), A = B();
    const add = (B, date, min, line, si, tid, k, list) => {
      const lk = line.join("|"); if (!B.li.has(lk)) { B.li.set(lk, B.lines.length); B.lines.push(line); }
      const flat = []; for (const [nm, o] of list) { if (!B.di.has(nm)) { B.di.set(nm, B.ds.length); B.ds.push(nm); } flat.push(B.di.get(nm), o); }
      const pk = flat.join(","); if (flat.length && !B.pi.has(pk)) { B.pi.set(pk, B.pt.length); B.pt.push(flat); }
      B.days[date].push([min, B.li.get(lk), si, tid, k, flat.length ? B.pi.get(pk) : -1]);
    };
    nets.forEach((net, i) => {
      const date = dates[i], ix = net.stops.map(s => at.get(s[3])), nm = s => net.names[net.stops[s][0]], cache = new Map(), seen = new Set(); D.days[date] = []; A.days[date] = [];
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
  const way = Object.entries(WALK.pairs).filter(e => e[1][2] >= 0);
  for (const net of nets) {
    const ix = new Map(net.stops.map((s, i) => [s[3], i])); net.fw = []; net.fwr = [];
    for (const [k, v] of way) { const [a, b] = k.split("|").map(c => ix.get(c)); if (a != null && b != null) { net.fw.push(a, b, v[0]); if (v[6] === "r") net.fwr.push(a, b); } }
  }
  put("stopwalk/" + KOD + ".json", { v: 1, src: "© OpenStreetMap contributors (ODbL)", w: Object.fromEntries(way.map(([k, v]) => [k, v[5]])) });
  index.stations = index.stations.filter(s => s.s.length || s.far).sort((a, b) => a.n.localeCompare(b.n, "pl"));
  if (!index.stations.some(s => s.s.length)) throw new Error("brak stacji z przystankami");
  const top = m => Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort((a, b) => a[1] - b[1]).slice(0, 6)]));
  put("feeders.json", { v: 1, generated: gen, stops: top(feeders) });
  put("egress.json", { v: 1, generated: gen, stops: top(egress) });
  put("stop-names.json", { v: 1, date: dates[0], names: [...new Set(nets[0].names)].sort((x, y) => x.localeCompare(y, "pl")) });
  nets.forEach((x, i) => put("network/" + dates[i] + ".json", { ...x, v: 1, date: dates[i], generated: gen, made: MADE || undefined }));
  put("index.json", index);
  console.log(M.nazwa + ":", range.join(" – "), "kursów:", nets.map(x => x.trips.length).join(" "), "stacje:", index.stations.map(s => s.n + " " + s.s.length).join(", "));
}

const prev = args.prev && fs.existsSync(path.join(args.prev, "index.json")) ? args.prev : null;
// M.razNaDobe (ZKKM Chrzanów, e-mail z 28.12.2026: odpytywać najwyżej raz na dobę): dzisiejsze dane z --prev wystarczą, źródła nie ruszamy
const doneToday = M.razNaDobe && prev && !args.zip && pl(new Date(JSON.parse(fs.readFileSync(path.join(prev, "index.json"), "utf8")).generated)) === (args.date || pl(new Date()));
try { if (doneToday) { fs.mkdirSync(OUT, { recursive: true }); fs.cpSync(prev, OUT, { recursive: true, force: true }); console.log(M.nazwa + ": dane z dzisiaj już są — bez pobierania (najwyżej raz na dobę)"); } else await fresh(); }
catch (e) { if (!prev) throw e; fs.mkdirSync(OUT, { recursive: true }); fs.cpSync(prev, OUT, { recursive: true, force: true }); console.log("::warning::" + M.nazwa + ": poprzednie dane (" + (e.message || e) + ")"); }
