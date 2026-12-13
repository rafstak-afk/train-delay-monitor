// 13.12.2026 (prośba autora): pociągi w Czechach i na Słowacji — rozkłady w TYM SAMYM układzie sieci co GZM/Kraków
// (network/<data>.json dla GzmRaptor), w podkatalogu zg/ na gałęzi gzm-data. Aplikacja czyta je przez /api/gzm-data/zg/…
//   node tools/zagranica/build.mjs --out=tools/gzm/out/zg [--prev=KATALOG] [--cz=JR2027.ZIP] [--sk=GTFS.zip] [--date=RRRR-MM-DD] [--days=8]
// Źródła (oba otwarte, wolno używać także komercyjnie):
//  • Czechy — CIS JŘ (Ministerstvo dopravy / Správa železnic): portal.cisjr.cz/pub/draha/celostatni/szdc/<rok>/ — roczny JR<rok>.ZIP
//    (pliki XML CZPTTCISMessage, po jednym na pociąg) + miesięczne katalogi zmian (nowe wersje i odwołania CZCanceledPTTMessage, gzip).
//  • Słowacja — GTFS ŽSR (Národný katalóg otvorených dát, zbiór ebeeedf1-…): ZSSK, RegioJet, Leo Express.
// Współrzędne stacji czeskich: OpenStreetMap (geo-cz.json, ODbL) — CIS JŘ ich nie podaje.
// Bez danych na żywo (sam rozkład). Gdy pobranie się nie uda, zostają poprzednie dane (--prev).
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import * as G from "../gzm/gtfs.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] == null ? true : m[2]] : [a, true]; }));
const OUT = path.resolve(args.out || path.join(DIR, "../gzm/out/zg"));
const CIS = "https://portal.cisjr.cz/pub/draha/celostatni/szdc/";
const SK_URL = "https://data.slovensko.sk/download?id=9f1751af-dd3d-4720-b558-12f15248ca3d";
const UA = { "User-Agent": "czy-zdaze-gtfs/1.0" };
const UIC = { CZ: "54", SK: "56", PL: "51", AT: "81", DE: "80", HU: "55", UA: "22" };
const CAT = { 50: "EC", 63: "IC", 69: "Ex", 70: "EN", 84: "Os", 94: "SC", 122: "Sp", 157: "R", 209: "rj", 9000: "Rx", 9001: "TLX", 9002: "TL", 9003: "LE", 9004: "RJ", 9005: "AEx", 9006: "NJ", 9007: "LET", 9010: "ES" };
// przewoźnik z kodu firmy (CIS JŘ, identyfikator TR) — tylko pewne; reszta z rodzaju pociągu (RJ → RegioJet itd.)
const RU = { 1154: "České dráhy" }, RU_BY_CAT = { RJ: "RegioJet", LE: "Leo Express", LET: "Leo Express", AEx: "Arriva", TL: "Trilex", TLX: "Trilex", NJ: "ÖBB Nightjet", ES: "European Sleeper" };
const pl = d => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(d);
const put = (f, o) => { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o)); };
const dayDiff = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
const tag = (x, t) => { const m = new RegExp("<" + t + "[^>]*>([^<]*)</" + t + ">").exec(x); return m ? m[1] : null; };
const dec = s => s && s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

async function get(url, tries = 3) {
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error("HTTP " + r.status + " " + url); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (i + 1 >= tries) throw e; await new Promise(r => setTimeout(r, 2000 * (i + 1))); }
  }
}

// ---------- Czechy: CIS JŘ ----------
function parseCz(x) {
  if (x.includes("<CZCanceledPTTMessage")) {
    const id = /<ObjectType>PA<\/ObjectType>\s*<Company>(\d+)<\/Company>\s*<Core>([^<]+)<\/Core>\s*<Variant>(\d+)/.exec(x);
    const cal = /<BitmapDays>([01]+)<\/BitmapDays>[\s\S]*?<StartDateTime>(\d{4}-\d\d-\d\d)/.exec(x);
    return id && cal ? { cancel: true, key: id[2] + "/" + id[3], bits: cal[1], start: cal[2], at: tag(x, "CZPTTCancelation") || "" } : null;
  }
  const id = /<ObjectType>PA<\/ObjectType>\s*<Company>(\d+)<\/Company>\s*<Core>([^<]+)<\/Core>\s*<Variant>(\d+)/.exec(x);
  const tr = /<ObjectType>TR<\/ObjectType>\s*<Company>(\d+)/.exec(x);
  const cal = /<PlannedCalendar>\s*<BitmapDays>([01]+)<\/BitmapDays>[\s\S]*?<StartDateTime>(\d{4}-\d\d-\d\d)/.exec(x);
  if (!id || !cal) return null;
  const stops = [];
  let num = null, cat = null, name = null;
  for (const m of x.matchAll(/<CZPTTLocation>([\s\S]*?)<\/CZPTTLocation>/g)) {
    const L = m[1], acts = [...L.matchAll(/<TrainActivityType>(\d+)/g)].map(a => a[1]);
    const n = tag(L, "OperationalTrainNumber"), c = tag(L, "CommercialTrafficType"), tn = /<Name>CZTrainName<\/Name>\s*<Value>([^<]*)/.exec(L);
    if (!acts.includes("0001")) continue;   // bez wymiany podróżnych (przejazd, postój służbowy)
    if (num == null && n) num = n; if (cat == null && c) cat = c; if (name == null && tn) name = dec(tn[1]);
    const tm = {};
    for (const t of L.matchAll(/<Timing TimingQualifierCode="(AL[AD])">\s*<Time>(\d\d):(\d\d)[^<]*<\/Time>\s*<Offset>(-?\d+)<\/Offset>/g)) tm[t[1]] = +t[2] * 60 + +t[3] + 1440 * +t[4];
    const a = tm.ALA ?? tm.ALD, d = tm.ALD ?? tm.ALA; if (a == null) continue;
    const cc = tag(L, "CountryCodeISO") || "CZ", code = tag(L, "LocationPrimaryCode");
    // 0028 — tylko wsiadanie, 0029 — tylko wysiadanie (CIS JŘ, číselník TrainActivityType)
    stops.push({ id: (UIC[cc] || cc) + code, cc, name: dec(tag(L, "PrimaryLocationName")), a, d, fl: (acts.includes("0029") ? 1 : 0) + (acts.includes("0028") ? 2 : 0) });
  }
  if (stops.length < 2) return null;
  const ct = CAT[cat] || "Os";
  return { key: id[2] + "/" + id[3], at: tag(x, "CZPTTCreation") || "", bits: cal[1], start: cal[2], num: num || "", cat: ct, name: name || "", carrier: RU[tr && tr[1]] || RU_BY_CAT[ct] || "", stops };
}

function splitXml(buf, onDoc) {
  const s = buf.toString("utf8"); let i = s.indexOf("<?xml");
  while (i >= 0) { const j = s.indexOf("<?xml", i + 5); onDoc(s.slice(i, j < 0 ? s.length : j)); i = j; }
}
async function streamZipXml(zip, onDoc) {
  // cały ZIP jednym strumieniem (`unzip -p`), dzielony na dokumenty po „<?xml”
  return new Promise((resolve, reject) => {
    const p = spawn("unzip", ["-p", zip]); let rest = "";
    p.stdout.setEncoding("utf8");
    p.stdout.on("data", ch => { rest += ch; let j; while ((j = rest.indexOf("<?xml", 5)) > 0) { onDoc(rest.slice(rest.indexOf("<?xml"), j)); rest = rest.slice(j); } });
    p.on("close", c => { if (rest.includes("<?xml")) onDoc(rest.slice(rest.indexOf("<?xml"))); c === 0 ? resolve() : reject(new Error("unzip " + c)); });
    p.on("error", reject);
  });
}
async function listDir(url) {
  const h = (await get(url)).toString("utf8");
  return [...h.matchAll(/HREF="([^"]+)"/gi)].map(m => decodeURI(m[1])).filter(u => u.startsWith("/pub/")).map(u => u.split("/").filter(Boolean).pop());
}
async function czTrains(year) {
  const trains = new Map(), cancels = [];
  const take = o => { if (!o) return; if (o.cancel) { cancels.push(o); return; } const p = trains.get(o.key); if (!p || o.at >= p.at) trains.set(o.key, o); };
  let zip = args.cz;
  if (!zip) { zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cz-")), "JR.zip"); fs.writeFileSync(zip, await get(CIS + year + "/JR" + year + ".ZIP")); }
  await streamZipXml(zip, x => take(parseCz(x)));
  const base = trains.size;
  // miesięczne zmiany (gzip mimo rozszerzenia .zip)
  let files = 0;
  if (!args["no-updates"]) {
    const dirs = (await listDir(CIS + year + "/")).filter(d => /^\d{4}-\d\d$/.test(d)).sort();
    for (const d of dirs) {
      const list = (await listDir(CIS + year + "/" + d + "/")).filter(f => /\.zip$/i.test(f)).sort();
      for (let i = 0; i < list.length; i += 12) {
        await Promise.all(list.slice(i, i + 12).map(async f => {
          try { const b = await get(CIS + year + "/" + d + "/" + encodeURIComponent(f)); let x; try { x = zlib.gunzipSync(b); } catch (e) { x = b; } splitXml(x, s => take(parseCz(s))); files++; }
          catch (e) { console.log("CZ zmiana pominięta:", f, e.message || e); }
        }));
      }
    }
  }
  // odwołania: wyzeruj dni w kalendarzu pociągu
  for (const c of cancels) {
    const t = trains.get(c.key); if (!t || c.at < t.at) continue;
    const off = dayDiff(t.start, c.start), b = t.bits.split("");
    for (let i = 0; i < c.bits.length; i++) if (c.bits[i] === "1" && b[off + i] != null) b[off + i] = "0";
    t.bits = b.join("");
  }
  console.log("CZ: pociągów", base, "zmian", files, "po zmianach", trains.size, "odwołań", cancels.length);
  return [...trains.values()];
}
const czOn = (t, date) => t.bits[dayDiff(t.start, date)] === "1";

// ---------- Słowacja: GTFS ŽSR ----------
async function skFeed(days) {
  let zip = args.sk;
  if (!zip) { zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sk-")), "sk.zip"); fs.writeFileSync(zip, await get(SK_URL)); }
  const cal = G.readTable(zip, "calendar.txt"), cd = G.readTable(zip, "calendar_dates.txt"), on = days.map(d => G.activeServices(cal, cd, d));
  const ag = new Map(G.readTable(zip, "agency.txt").map(a => [a.agency_id, a.agency_name]));
  const routes = new Map(G.readTable(zip, "routes.txt").map(r => [r.route_id, r]));
  const stops = new Map(G.readTable(zip, "stops.txt").map(s => [s.stop_id, s]));
  const trips = new Map();
  for (const t of G.readTable(zip, "trips.txt")) {
    const d = on.map(s => s.has(t.service_id)); if (!d.some(Boolean)) continue;
    const r = routes.get(t.route_id) || {}, sn = String(r.route_short_name || "").trim(), m = /^(\S+)\s+(\S+)$/.exec(sn);
    const carrier = String(ag.get(r.agency_id) || "").replace(/,?\s*a\.\s*s\.|\s*s\.r\.o\.|,a\.s\./g, "").replace("Železničná spoločnosť Slovensko", "ZSSK").trim();
    trips.set(t.trip_id, { on: d, cat: m ? m[1] : "Os", num: m ? m[2] : (t.trip_short_name || sn), name: (r.route_long_name || "").trim(), carrier, rows: [] });
  }
  await G.streamTable(zip, "stop_times.txt", r => {
    const t = trips.get(r.trip_id), a = G.hmsMin(r.arrival_time), d = G.hmsMin(r.departure_time); if (!t || a == null || d == null) return;
    t.rows.push([+r.stop_sequence, r.stop_id, a, d, (r.pickup_type === "1" ? 1 : 0) + (r.drop_off_type === "1" ? 2 : 0)]);
  });
  for (const t of trips.values()) t.rows.sort((a, b) => a[0] - b[0]);
  console.log("SK: kursów w okresie", trips.size, "stacji", stops.size);
  return { trips, stops };
}

// ---------- wspólna sieć ----------
function norm(s) { return String(s || "").replace(/\s*\((PL|CZ|SK)\)\s*$/i, "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/\bhl\.\s*n\./g, "hlavni nadrazi").replace(/\bhl\.\s*st\./g, "hlavna stanica").replace(/[^a-z0-9]+/g, " ").trim(); }

async function fresh() {
  const today = args.date || pl(new Date()), N = +(args.days || 8);
  const days = Array.from({ length: N + 1 }, (_, i) => G.addDays(today, i - 1)), dates = days.slice(1);
  const year = +today.slice(0, 4) + (today.slice(5) >= "12-13" ? 1 : 0);   // rozkład roczny od 2. soboty grudnia
  const [cz, sk] = await Promise.all([czTrains(year), skFeed(days)]);
  const geo = JSON.parse(fs.readFileSync(path.join(DIR, "geo-cz.json"), "utf8")).st, geoByName = new Map();
  for (const [k, v] of Object.entries(geo)) geoByName.set(norm(v[2]), v);
  // stacje PLK o tej samej nazwie (Bohumín = „Bohumin”, Ostrava hl. n. = „Ostrava Hlavni Nadrazi”, Zwardoń, Muszyna) — miejsca przesiadki na pociąg PLK
  const plk = JSON.parse(fs.readFileSync(path.join(DIR, "../../data/stations-pl.json"), "utf8")).stations, pg = JSON.parse(fs.readFileSync(path.join(DIR, "../../data/stations-geo.json"), "utf8")).stations;
  const plkGeo = new Map(pg.map(s => [s[0], s])), plkBy = new Map(), plkName = new Map(plk);
  for (const [id, n] of plk) { const k = norm(n); if (!plkBy.has(k) || plkGeo.has(id)) plkBy.set(k, id); }
  const hav = (a, b, c, d) => { const t = Math.PI / 180, x = Math.sin((c - a) * t / 2) ** 2 + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
  // ta sama nazwa i (gdy PLK zna położenie) najwyżej 5 km — bez tego czeska „Lípa” trafiała na polską Lipę
  const plkOf = (n, lat, lon) => { const id = plkBy.get(norm(n)); if (!id) return 0; const g = plkGeo.get(id); return !g || !lat || hav(lat, lon, g[2], g[3]) <= 5000 ? id : 0; };
  // stacje: klucz = numer UIC (kraj + 5 cyfr); SK GTFS ma już numery UIC i współrzędne. Stacje w Polsce — jeden klucz „PL<id PLK>”
  // (CIS JŘ i ŽSR numerują je różnie: Zebrzydowice 5107550 / 5100264), nazwa i położenie z PLK.
  const st = new Map(), alias = new Map();
  const addSt = (id, n, lat, lon, cc) => {
    if (cc === "PL") { const p = plkOf(n, lat, lon); if (p) { const k = "PL" + p, g = plkGeo.get(p); alias.set(id, k); if (!st.has(k)) st.set(k, { n: plkName.get(p), lat: g ? g[2] : lat, lon: g ? g[3] : lon, cc: "PL", plk: p }); return; } }
    alias.set(id, id); const e = st.get(id);
    if (!e) st.set(id, { n, lat, lon, cc });
    else { if (cc === "CZ" && n) e.n = n; if (!e.lat && lat) { e.lat = lat; e.lon = lon; } }   // czeska nazwa z CIS JŘ (SK skraca: „Albrechtice u Č.Těš.”)
  };
  for (const s of sk.stops.values()) addSt(s.stop_id, s.stop_name.trim(), +s.stop_lat, +s.stop_lon, { 54: "CZ", 56: "SK", 51: "PL", 55: "HU", 81: "AT", 80: "DE" }[s.stop_id.slice(0, 2)] || "");
  for (const t of cz) for (const s of t.stops) {
    if (alias.has(s.id)) { if (s.cc === "CZ") st.get(alias.get(s.id)).n = s.name; continue; }
    const g = s.cc === "CZ" ? geo[s.id.slice(2)] || geoByName.get(norm(s.name)) : null;
    addSt(s.id, s.name, g ? g[0] : 0, g ? g[1] : 0, s.cc);
  }
  for (const t of cz) for (const s of t.stops) s.id = alias.get(s.id);
  for (const s of st.values()) if (!s.plk) { s.plk = plkOf(s.n, s.lat, s.lon); const g = s.plk && plkGeo.get(s.plk); if (g && !s.lat) { s.lat = g[2]; s.lon = g[3]; } }
  const nets = dates.map((date, i) => {
    const out = { names: [], stops: [], lines: [], pats: [], trips: [] }, ni = new Map(), si = new Map(), li = new Map(), pi = new Map();
    const idx = (m, k, list, v) => { if (!m.has(k)) { m.set(k, list.length); list.push(v()); } return m.get(k); };
    const sIdx = id => idx(si, id, out.stops, () => { const s = st.get(id); return [idx(ni, s.n, out.names, () => s.n), +(+s.lat).toFixed(5), +(+s.lon).toFixed(5), id]; });
    const seen = new Map();   // numer pociągu + dzień → [liczba przystanków, indeks kursu] (pociąg w obu źródłach — zostaje dłuższy)
    const add = (src, tid, day, shift, t, rows) => {
      const s0 = rows[0].d, t0 = s0 + shift; if (t0 + rows[rows.length - 1].a - s0 < 0) return;
      const k = t.num + "|" + day, ids = new Set(rows.map(r => r.id));
      let p = seen.get(k);
      if (p && [...p[2]].filter(x => ids.has(x)).length < 2) p = null;   // ten sam numer, inna trasa (Os 1234 w CZ i w SK) — dwa różne pociągi
      if (p && p[0] >= rows.length) return;
      const l = idx(li, [t.cat, t.num, t.name, t.carrier].join("|") + "|" + rows[rows.length - 1].id, out.lines, () => [t.cat + " " + t.num, 2, st.get(rows[rows.length - 1].id).n, 1, t.carrier, t.name]);
      const seq = rows.map(r => sIdx(r.id)), off = []; rows.forEach(r => off.push(r.a - s0, r.d - s0));
      const fl = rows.map((r, q) => q === rows.length - 1 ? 1 | r.fl : q === 0 ? 2 | r.fl : r.fl).join("");
      const trip = [idx(pi, l + "|" + seq + "|" + off + "|" + fl, out.pats, () => [l, seq, off, fl]), t0, src + ":" + tid + "~" + day.slice(5).replace("-", "")];
      if (p) { out.trips[p[1]] = trip; p[0] = rows.length; p[2] = ids; } else { seen.set(k, [rows.length, out.trips.length, ids]); out.trips.push(trip); }
    };
    for (const [di, shift] of [[i, -1440], [i + 1, 0]]) {   // days[i] = dzień wcześniej (kursy po północy)
      const day = days[di];
      for (const t of cz) if (czOn(t, day)) add("cz", t.key, day, shift, t, t.stops);
      for (const [tid, t] of sk.trips) if (t.on[di] && t.rows.length >= 2) add("sk", tid, day, shift, t, t.rows.filter(r => alias.has(r[1])).map(r => ({ id: alias.get(r[1]), a: r[2], d: r[3], fl: r[4] })));
    }
    out.trips.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return out;
  });
  nets.forEach((x, i) => { if (x.trips.length < 3000) throw new Error("za mało kursów " + dates[i] + ": " + x.trips.length); });
  const gen = new Date().toISOString();
  // indeks: stacje z kursami [id, nazwa, kraj, lat, lon, id PLK (0 = brak), nazwa w PLK] — z id PLK to miejsca przesiadki na pociąg PLK
  const used = new Set(); nets.forEach(n => n.stops.forEach(s => used.add(s[3])));
  const stations = [...used].map(id => { const s = st.get(id), p = s.plk; return [id, s.n, s.cc, +(+s.lat).toFixed(5), +(+s.lon).toFixed(5), p || 0, p ? plkName.get(p) : ""]; }).sort((a, b) => a[1].localeCompare(b[1], "cs"));
  put("index.json", { v: 1, generated: gen, range: [dates[0], dates[dates.length - 1]], year,
    license: "Czechy: CIS JŘ – Ministerstvo dopravy ČR / Správa železnic; Słowacja: ŽSR – Národný katalóg otvorených dát (GTFS); współrzędne: © OpenStreetMap contributors (ODbL)",
    stations });
  nets.forEach((x, i) => put("network/" + dates[i] + ".json", { ...x, v: 1, date: dates[i], generated: gen }));
  console.log("CZ+SK:", dates[0], "–", dates[dates.length - 1], "kursów:", nets.map(x => x.trips.length).join(" "), "stacji:", stations.length,
    "bez współrzędnych:", stations.filter(s => !s[3]).length, "z odpowiednikiem PLK:", stations.filter(s => s[5]).length);
}

const prev = args.prev && fs.existsSync(path.join(args.prev, "index.json")) ? args.prev : null;
try { fs.rmSync(OUT, { recursive: true, force: true }); await fresh(); }
catch (e) {
  console.log("CZ+SK: błąd —", e.stack || e);
  fs.rmSync(OUT, { recursive: true, force: true });
  if (!prev) process.exit(1);
  fs.cpSync(prev, OUT, { recursive: true }); console.log("CZ+SK: poprzednie dane");
}
