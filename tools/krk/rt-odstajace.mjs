// Diagnoza „odstających” opóźnień Krakowa (16.12.2026, czat autora: rano tramwaje +52/+64/+80 min).
// Użycie: node tools/krk/rt-odstajace.mjs [T|A|M] [próg_min=30] [plik_wyjścia.md]
// Pobiera to samo co /api/krk-rt (ZTP TripUpdates + VehiclePositions, nasz plan z gałęzi gzm-data) i dla kursów
// z |opóźnieniem| ≥ progu sprawdza: czy godziny ZTP pasują lepiej do INNEGO kursu tego samego wzoru trasy,
// czy tamten kurs jest w danych na żywo, jak stary jest odczyt pozycji pojazdu. Nic nie zapisuje w KV ani w PLK.
import fs from "fs";
import { decodeUpdates, decodeVehicles, buildTrips } from "../../functions/api/krk-rt.js";
import { warsawParts } from "../../functions/_rt-memo.js";

const f = (process.argv[2] || "T").toUpperCase(), THR = +(process.argv[3] || 30), OUT = process.argv[4] || null;
const BASE = "https://gtfs.ztp.krakow.pl/", RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/gzm-data/krk/plan/";
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u + " HTTP " + r.status); return r; };

// pełne godziny ZTP dla kursu: [[stop_id, czas], …] (decodeUpdates bierze tylko pierwszy przystanek przed pojazdem)
function allStops(buf) {
  let P = 0; const B = buf;
  const vi = () => { let r = 0, m = 1, b; do { b = B[P++]; r += (b & 127) * m; m *= 128; } while (b > 127); return r; };
  const skip = w => { if (w === 0) vi(); else if (w === 2) P += vi(); else if (w === 5) P += 4; else if (w === 1) P += 8; };
  const str = l => { const s = Buffer.from(B.slice(P, P + l)).toString("latin1"); P += l; return s; };
  function each(end, fn) { while (P < end) { const k = vi(), w = k & 7, no = k >>> 3; if (w === 2) { const l = vi(), e = P + l; fn(no, e, l); P = e; } else if (!fn(no, 0, 0, w)) skip(w); } }
  const out = {};
  each(B.length, (no, e) => {
    if (no !== 2 || !e) return;
    each(e, (n, e2) => {
      if (n !== 3 || !e2) return;
      let trip = ""; const st = [];
      each(e2, (q, e3, l3) => {
        if (q === 1 && e3) each(e3, (z, e4, l4) => { if (z === 1 && e4) trip = str(l4); });
        else if (q === 2 && e3) {
          let s = "", t = 0;
          each(e3, (z, e4, l4) => {
            if (z === 4 && e4) s = str(l4);
            else if ((z === 2 || z === 3) && e4) each(e4, (y, e5, l5, w5) => { if (y === 2 && w5 === 0) { const x = vi(); t = t || x; return true; } });
          });
          if (s && t) st.push([s, t]);
        }
      });
      if (trip) out[trip] = st;
    });
  });
  return out;
}

const now = Math.floor(Date.now() / 1000), p = warsawParts(now * 1000), mid = now - p.hour * 3600 - p.minute * 60 - p.second;
const hours = []; for (let h = Math.max(0, p.hour - 3); h <= p.hour + 1; h++) hours.push(h);
const [ub, vb, ...pls] = await Promise.all([
  get(BASE + "TripUpdates_" + f + ".pb").then(r => r.arrayBuffer()).then(b => new Uint8Array(b)),
  get(BASE + "VehiclePositions_" + f + ".pb").then(r => r.arrayBuffer()).then(b => new Uint8Array(b)),
  ...hours.map(h => fetch(RAW + p.date + "/" + f + "-" + h + ".json").then(r => r.ok ? r.json() : null).catch(() => null))]);
const plans = pls.filter(Boolean);
const up = decodeUpdates(ub, now), veh = decodeVehicles(vb), trips = buildTrips(f, up.list, veh, plans, now, mid), full = allStops(ub);
const live = new Set(up.list.map(x => x[0]));
const hm = s => { s = ((s % 86400) + 86400) % 86400; return String(Math.floor(s / 3600)).padStart(2, "0") + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0"); };

// indeks: wzór trasy → kursy [id, start]
const byPat = new Map();
for (const pl of plans) for (const [id, arr] of Object.entries(pl.t)) for (const [t0, pi] of arr) {
  const k = JSON.stringify(pl.p[pi][0].map(i => pl.s[i])); if (!byPat.has(k)) byPat.set(k, { pl, pi, list: [] }); byPat.get(k).list.push([id, t0]);
}
function planOf(id) { for (const pl of plans) for (const [t0, pi, day] of (pl.t[id] || [])) return { pl, t0, pi, day, stops: pl.p[pi][0].map(i => pl.s[i]), off: pl.p[pi][1] }; return null; }

const lines = [], stamp = new Date(now * 1000).toISOString();
let n = 0;
for (const [key, v] of Object.entries(trips)) {
  if (typeof v[1] !== "number" || Math.abs(v[1]) < THR * 60) continue;
  n++;
  const id = key.slice(key.indexOf(":") + 1, key.lastIndexOf("~")), pp = planOf(id), zt = full[id] || [];
  lines.push(`### ${key} — nasze opóźnienie ${Math.round(v[1] / 60)} min`);
  if (!pp) { lines.push("- brak w planie"); continue; }
  const vx = veh[id];
  lines.push(`- plan: start ${hm(pp.t0 * 60)}, ${pp.stops.length} przyst., następny wg nas: nr ${v[0] == null ? "—" : v[0] + 1}${v[0] === pp.stops.length - 1 ? " (OSTATNI)" : ""}, ZTP za ${Math.round(((full[id] || [[0, now]])[0][1] - now) / 60)} min; pojazd: ${vx ? vx[0] + "," + vx[1] + " odczyt " + (now - vx[2]) + " s temu" : "BRAK pozycji"}`);
  // opóźnienie na każdym przystanku z ZTP
  const per = zt.map(([s, t]) => { const ix = pp.stops.indexOf(s); return ix < 0 ? null : Math.round((t - mid - (pp.t0 + pp.off[2 * ix + 1 < pp.off.length ? 2 * ix + 1 : ix]) * 60) / 60); }).filter(x => x != null);
  lines.push(`- ZTP: ${zt.length} przyst. (${zt.length ? hm(zt[0][1] - mid) + "…" + hm(zt[zt.length - 1][1] - mid) : "—"}), opóźnienia wg planu: ${per.slice(0, 6).join(", ")}${per.length > 6 ? " … " + per[per.length - 1] : ""}`);
  // inny kurs tego samego wzoru, do którego godziny ZTP pasują lepiej
  const pat = byPat.get(JSON.stringify(pp.stops));
  if (pat && zt.length) {
    const [s0, t0z] = zt[0], ix = pp.stops.indexOf(s0), offIx = pp.off[2 * ix + 1 < pp.off.length ? 2 * ix + 1 : ix];
    const cands = pat.list.filter(([oid]) => oid !== id).map(([oid, st]) => [oid, Math.round((t0z - mid - (st + offIx) * 60) / 60)]).sort((a, b) => Math.abs(a[1]) - Math.abs(b[1])).slice(0, 2);
    for (const [oid, d] of cands) lines.push(`- pasuje do ${oid}: ${d >= 0 ? "+" : ""}${d} min; ten kurs ${live.has(oid) ? "JEST" : "NIE MA go"} w danych na żywo`);
  }
}
const head = `## ${stamp} — ${f}: ${Object.keys(trips).length} kursów, ${n} z |opóźnieniem| ≥ ${THR} min (plik ZTP sprzed ${up.ts ? now - up.ts : "?"} s)`;
const txt = head + "\n" + lines.join("\n") + "\n";
if (OUT) fs.appendFileSync(OUT, n ? txt + "\n" : head + "\n"); else console.log(txt);
