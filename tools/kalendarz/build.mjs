// TODO 163 krok 2: kalendarz kursowania CAŁEJ sieci PKP z PLK /schedules (bez filtra stacji).
//   node --max-old-space-size=6144 tools/kalendarz/build.mjs [--days=120] [--chunk=28] [--from=RRRR-MM-DD]
// Potrzebny PLK_API_KEY w zmiennych środowiska (GitHub: sekret repozytorium). Wynik w tools/kalendarz/out/:
//   index.json            — kiedy zbudowane, zakres, liczby, zapytania PLK
//   t/<numer>.json        — warianty (trasa, godziny, dni, legenda) i odchylenia od wariantu podstawowego
//   zmiany/<dzień>.json   — pociągi, które tego dnia kursują inaczej niż zwykle (do porannych ostrzeżeń)
//   stacje.json           — nazwy stacji z wyniku
// Dane PLK: jedno zapytanie na ok. 4 tygodnie (ok. 100 MB); przerywamy, gdy dzienny limit PLK < 1000.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as K from "./core.mjs";
import TC from "../../kursowanie.js";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, "out"), TMP = path.join(DIR, "out.tmp");
const PLK = "https://pdp-api.plk-sa.pl/api/v1";
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const KEY = process.env.PLK_API_KEY;
if (!KEY) { console.error("Brak PLK_API_KEY"); process.exit(1); }

function warsawToday() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()); }
const hm = t => (t ? String(t).slice(0, 5) : null);

async function fetchChunk(from, to, stats) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const t0 = Date.now();
    try {
      const res = await fetch(`${PLK}/schedules?dateFrom=${from}&dateTo=${to}`, { headers: { "X-API-Key": KEY, Accept: "application/json" } });
      stats.requests++;
      const left = +res.headers.get("x-ratelimit-daily-remaining");
      if (!isNaN(left)) stats.dailyLeft = left;
      if (res.status === 429) throw new Error("PLK 429 (limit)");
      if (!res.ok) throw new Error("PLK HTTP " + res.status);
      const text = await res.text();
      stats.bytes += text.length;
      log(`PLK ${from}..${to}: ${(text.length / 1e6).toFixed(1)} MB w ${((Date.now() - t0) / 1000).toFixed(1)} s, limit dzienny zostało ${stats.dailyLeft}`);
      return JSON.parse(text);
    } catch (e) {
      log(`PLK ${from}..${to}: próba ${attempt} nieudana — ${e.message}`);
      if (attempt === 4) throw e;
      await new Promise(r => setTimeout(r, attempt * 30000));
    }
  }
}

async function main() {
  const T0 = Date.now();
  const days = +(args.days || 120), chunk = +(args.chunk || 28), start = args.from || warsawToday();
  const end = K.ymdAdd(start, days - 1);
  const stats = { requests: 0, bytes: 0, dailyLeft: null };
  const orders = new Map(), names = {};
  for (let a = start; a <= end; a = K.ymdAdd(a, chunk)) {
    if (stats.dailyLeft != null && stats.dailyLeft < 1000) { log("limit PLK < 1000 — przerywam (dane do " + K.ymdAdd(a, -1) + ")"); break; }
    let b = K.ymdAdd(a, chunk - 1); if (b > end) b = end;
    const data = await fetchChunk(a, b, stats);
    for (const [id, s] of Object.entries((data.dictionaries || {}).stations || {})) names[id] = s.name;
    for (const r of data.routes || []) {
      const no = String(r.nationalNumber || "").trim(); if (!no) continue;
      let o = orders.get(r.orderId);
      if (!o) {
        const st = (r.stations || []).slice().sort((x, y) => x.orderNumber - y.orderNumber).map(s => { const x = [s.stationId, hm(s.arrivalTime), hm(s.departureTime)], bus = (/BUS/i.test(s.arrivalPlatform || "") ? 1 : 0) + (/BUS/i.test(s.departurePlatform || "") ? 2 : 0); if (bus) x.push(bus); return x; });   // 4. pole: autobus zastępczy, 1 = przyjazd, 2 = odjazd
        orders.set(r.orderId, o = { orderId: r.orderId, no, sid: r.scheduleId, carrier: r.carrierCode || "", cat: r.commercialCategorySymbol || "", name: r.name || "", stations: st, dates: new Set() });
      }
      for (const d of r.operatingDates || []) o.dates.add(String(d).slice(0, 10));
    }
    log(`zamówień łącznie: ${orders.size}`);
  }

  // numer (+ przewoźnik) → zamówienia
  const byNo = new Map();
  for (const o of orders.values()) { o.dates = [...o.dates].sort(); const k = o.no; (byNo.get(k) || byNo.set(k, []).get(k)).push(o); }

  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(path.join(TMP, "t"), { recursive: true });
  fs.mkdirSync(path.join(TMP, "zmiany"), { recursive: true });
  const HOL = K.dateRange(start, end).filter(d => K.isHoliday(d) && K.wday(d) <= 5);   // święta w dni robocze
  const changes = {}, kinds = {}, usedSt = new Set();
  let nDev = 0, bytesT = 0;
  const nm = id => names[id] || String(id);
  for (const [no, list] of byNo) {
    // osobno dla każdego rozkładu rocznego (scheduleId) — stary i nowy rozkład to nie „odchylenia”
    const V = [], dev = [];
    const bySid = new Map(); list.forEach(o => (bySid.get(o.sid) || bySid.set(o.sid, []).get(o.sid)).push(o));
    for (const [sid, part] of [...bySid].sort((a, b) => a[0] - b[0])) {
      const vs = K.variantsOf(part), off = V.length;
      vs.forEach(v => { v.id += off; v.sid = sid; });
      V.push(...vs); dev.push(...K.deviations(vs));
    }
    const byId = new Map(V.map(v => [v.id, v]));
    V.forEach(v => v.stations.forEach(s => usedSt.add(s[0])));
    const file = {
      v: 1, n: no, gen: new Date().toISOString(), range: [start, end], holidays: HOL,
      variants: V.map(v => ({ id: v.id, sid: v.sid, carrier: v.carrier, cat: v.cat, name: v.name, orders: v.orders, from: nm(v.stations[0][0]), to: nm(v.stations[v.stations.length - 1][0]),
        st: v.stations, dm: TC.packDays(v.days, start), days: v.days.length, first: v.days[0], last: v.days[v.days.length - 1], legend: K.legendPl(v.days), legendPlk: K.legendPlk(v.days) })),
      dev: dev.map(x => ({ type: x.type, kinds: x.kinds, base: x.base, variant: x.variant ?? null, from: x.from, to: x.to, legend: x.legend, dates: x.dates,
        info: Object.assign({}, x.info, x.info.endsAt != null ? { endsAtName: nm(x.info.endsAt) } : {}, x.info.startsAt != null ? { startsAtName: nm(x.info.startsAt) } : {}) }))
    };
    const txt = JSON.stringify(file); bytesT += txt.length;
    fs.writeFileSync(path.join(TMP, "t", no + ".json"), txt);
    for (const x of file.dev) {
      nDev++; kinds[x.kinds.join("+")] = (kinds[x.kinds.join("+")] || 0) + 1;
      const base = byId.get(x.base), aff = base.stations.map(s => s[0]);
      for (const d of x.dates) (changes[d] = changes[d] || []).push([no, x.kinds.join("+"), x.info.endsAt ?? null, x.info.startsAt ?? null, x.info.shift ?? null, aff[0], aff[aff.length - 1], hm(base.stations[0][2])]);
    }
  }
  for (const [d, list] of Object.entries(changes)) fs.writeFileSync(path.join(TMP, "zmiany", d + ".json"), JSON.stringify({ v: 1, date: d, cols: ["numer", "rodzaj", "kończy", "zaczyna", "przesunięcie", "start zwykle", "koniec zwykle", "odjazd zwykle"], list }));
  fs.writeFileSync(path.join(TMP, "stacje.json"), JSON.stringify(Object.fromEntries([...usedSt].map(id => [id, names[id] || null]))));
  const index = { v: 1, generated: new Date().toISOString(), range: [start, end], orders: orders.size, numbers: byNo.size, deviations: nDev, kinds, plk: stats, mbFiles: +(bytesT / 1e6).toFixed(1) };

  // walidacja — przy błędzie out/ zostaje bez zmian
  const errs = [];
  if (orders.size < 5000) errs.push("za mało zamówień: " + orders.size);
  if (byNo.size < 3000) errs.push("za mało numerów: " + byNo.size);
  if (start <= "2027-01-18" && end >= "2027-02-02") {
    const f = JSON.parse(fs.readFileSync(path.join(TMP, "t", "40452.json"), "utf8"));
    const s = f.dev.find(x => x.kinds.includes("short") && x.from <= "2027-01-18" && x.to >= "2027-02-02");
    if (!s || s.info.endsAtName !== "Chorzów Batory") errs.push("40452: brak skrócenia do Chorzowa Batorego 18.01–2.02");
    index.check40452 = s ? `${s.legend}: kończy w ${s.info.endsAtName}` : null;
  }
  fs.writeFileSync(path.join(TMP, "index.json"), JSON.stringify(index, null, 1));
  if (errs.length) { console.error("WALIDACJA:", errs.join("; ")); process.exit(2); }
  fs.rmSync(OUT, { recursive: true, force: true }); fs.renameSync(TMP, OUT);

  // podsumowanie (log + GitHub step summary)
  const sample = JSON.parse(fs.readFileSync(path.join(OUT, "t", "40452.json"), "utf8"));
  const lines = [
    `## Kalendarz kursowania PKP — ${index.range.join(" … ")}`,
    `- zamówień: ${index.orders}, numerów: ${index.numbers}, odchyleń: ${index.deviations}, pliki: ${index.mbFiles} MB`,
    `- PLK: ${stats.requests} zapytań, ${(stats.bytes / 1e6).toFixed(0)} MB, limit dzienny zostało: ${stats.dailyLeft}`,
    `- rodzaje odchyleń: ${Object.entries(kinds).map(([k, v]) => k + " " + v).join(", ")}`,
    `- dni z listą zmian: ${Object.keys(changes).length}`,
    "", "### 40452 (przykład)",
    ...sample.variants.map(v => `- wariant ${v.id}: ${v.from} → ${v.to}, odjazd ${v.st[0][2]} — ${v.legend} (${v.legendPlk})`),
    ...sample.dev.map(x => `- odchylenie ${x.kinds.join("+")} (${x.type}): ${x.legend}` + (x.info.endsAtName ? `, kończy w ${x.info.endsAtName}` : "") + (x.info.shift ? `, przesunięcie ${x.info.shift > 0 ? "+" : ""}${x.info.shift} min` : "")),
    "", `Czas: ${((Date.now() - T0) / 1000).toFixed(0)} s`
  ];
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

main().catch(e => { console.error("BŁĄD:", e && e.stack || e); process.exit(1); });
