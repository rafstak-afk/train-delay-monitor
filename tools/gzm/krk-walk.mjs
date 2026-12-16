// TODO 56: przejścia piesze w Krakowie po drogach z pliku mapy OSM (© OpenStreetMap contributors, ODbL): peron ↔ przystanek
// (jak w GZM — station-walk.mjs) i przystanek ↔ przystanek (stop-walk.mjs). Wynik: krk-walk-cache.json, używany przez build-krk.mjs.
//   node tools/gzm/krk-walk.mjs --need [katalog krk]      → kod wyjścia 0, gdy jest co liczyć (nowe przystanki albo ALL=1)
//   node tools/gzm/krk-walk.mjs mapa.osm.pbf [katalog krk] → liczy brakujące (ALL=1: wszystko od nowa)
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as W from "./walk.mjs";
import * as SW from "./stop-walk.mjs";
import { stationWalks } from "./station-walk.mjs";
import { readPbf } from "./osm-pbf.mjs";
const DIR = path.dirname(fileURLToPath(import.meta.url)), all = process.env.ALL === "1";
const KRK = path.resolve(process.argv[3] || path.join(DIR, "out/krk")), F = process.env.WALK_CACHE ? path.resolve(process.env.WALK_CACHE) : path.join(DIR, "krk-walk-cache.json");   // WALK_CACHE: inne miasta (tools/miasta)
const json = f => JSON.parse(fs.readFileSync(f, "utf8"));
const CFG = json(path.join(DIR, "config.json")), R_GRAPH = CFG.overpassRadiusM;
const cache = fs.existsSync(F) && !all ? json(F) : { v: 1, stations: {}, entries: {}, pairs: {} };

// przystanki ze wszystkich opublikowanych dni (weekend ma inne linie)
const byCode = new Map(); for (const f of fs.readdirSync(path.join(KRK, "network"))) for (const s of json(path.join(KRK, "network", f)).stops) byCode.set(s[3], { code: s[3], lat: s[1], lon: s[2] });
const stops = [...byCode.values()];
const sts = json(path.join(KRK, "index.json")).stations.map(st => ({ id: st.id, name: st.n, lat: st.lat, lon: st.lon }));
for (const st of sts) st.cands = stops.map(s => ({ s, straight: Math.round(W.haversine(st, s)) })).filter(c => c.straight <= CFG.candidateRadiusM && !cache.entries[st.id + "|" + c.s.code]);
const todo = sts.filter(st => st.cands.length), sw = { entries: cache.pairs }, pairs = SW.pairsOf(stops), keys = pairs.map(([a, b]) => SW.keyOf(stops[a].code, stops[b].code));
const miss = keys.filter(k => !cache.pairs[k]).length;
console.log(`${process.env.WALK_CACHE ? path.basename(KRK) : "Kraków"}, przejścia: stacje do policzenia ${todo.length}, pary przystanków ${miss} z ${pairs.length}`);
if (process.argv[2] === "--need") process.exit(todo.length || miss ? 0 : 1);

const m = 0.012, la = stops.concat(sts).map(s => s.lat), lo = stops.concat(sts).map(s => s.lon);
const osm = readPbf(process.argv[2], { s: Math.min(...la) - m, n: Math.max(...la) + m, w: Math.min(...lo) - 1.6 * m, e: Math.max(...lo) + 1.6 * m });
const node = new Map(); osm.elements.forEach(e => { if (e.type === "node") node.set(e.id, e); });
if (node.size < (process.env.WALK_CACHE ? 40000 : 200000)) throw new Error("plik mapy niepełny: węzłów " + node.size);
// wycinek wokół stacji — jak zapytanie Overpass w walk.mjs: cała droga, gdy choć jeden jej węzeł leży w promieniu
function around(st) {
  const dLa = R_GRAPH / 111000, dLo = dLa * 1.56, near = new Set(), keep = new Set(), out = [];
  for (const n of node.values()) if (Math.abs(n.lat - st.lat) < dLa && Math.abs(n.lon - st.lon) < dLo && W.haversine(n, st) <= R_GRAPH) near.add(n.id);
  for (const e of osm.elements) if (e.type === "way" && e.nodes.some(id => near.has(id))) { out.push(e); e.nodes.forEach(id => keep.add(id)); }
  for (const id of keep) if (node.has(id)) out.push(node.get(id));
  return { elements: out.concat(osm.elements.filter(e => e.type === "relation")) };
}
// Mapa jest płaska, a w Krakowie przystanki bywają nad peronami (estakada w Płaszowie) i pod nimi (tunel przy Dworcu Głównym). Dlatego do
// słupka dochodzimy tylko od najbliższych mu węzłów (+5 m), nigdy prosto z obrysu peronu — inaczej wychodziło „8 m” przez strop.
function reach(g, best, p) {
  if (!g._end) { g._end = new Set(g.adj.keys()); for (const q of g.platforms.concat(g.loose)) if (q.center) q.startIds.forEach(id => g._end.delete(id)); }
  const l = []; let d0 = 60;
  for (const id of g._end) { const n = g.nodes.get(id); if (Math.abs(n.lat - p.lat) > 0.0007 || Math.abs(n.lon - p.lon) > 0.0011 || !best.has(id)) continue; const d = W.haversine(n, p); if (d <= 60) { l.push([id, d]); d0 = Math.min(d0, d); } }
  let r = null; for (const [id, d] of l) { const b = best.get(id), s = b.s + d / W.WALK_SPEED; if (d <= d0 + 5 && (!r || s < r.s)) r = { id, s, m: b.m + d, snap: d }; }
  return r;
}
// perony tramwajowe bez oznaczenia tram=yes mają numer słupka ZTP, np. „489-1t”
const platform = p => !/^[0-9]+-[0-9]+t?$/.test(p.ref || "");
for (const st of todo) await stationWalks(st, st.cands, cache, async () => around(st), CFG, console.log, { reach, platform });
console.log("stacje policzone");
// jak w GZM: między przystankami tylko drogi (bez obrysów peronów — przy całym mieście liczyłyby się bardzo długo)
const opt = { log: () => {} }, hw = { elements: osm.elements.filter(e => e.type === "node" || (e.type === "way" && e.tags.highway && e.tags.railway !== "platform" && e.tags.public_transport !== "platform")) };
if (miss) {
  await SW.computeStopWalks(stops, sw, { ...opt, graph: SW.gridIndex(W.buildGraph(hw, { walkable: SW.stopWalkable })) });
  // drugi raz tam, gdzie mapa nie ma chodników przy jezdni — wolno iść wzdłuż jezdni (oznaczenie „r”)
  const onlyKeys = new Set(keys.filter(k => cache.pairs[k] && cache.pairs[k][2] < 0 && !cache.pairs[k][6]));
  if (onlyKeys.size) await SW.computeStopWalks(stops, sw, { ...opt, graph: SW.gridIndex(W.buildGraph(hw)), onlyKeys, relaxed: true });
}
cache.at = new Date().toISOString();
fs.writeFileSync(F, JSON.stringify(cache));
const c = (o, f) => Object.values(o).reduce((r, v) => { const k = f(v); r[k] = (r[k] || 0) + 1; return r; }, {});
console.log("gotowe — peron ↔ przystanek:", c(cache.entries, v => v.src), "| pary przystanków:", c(cache.pairs, v => v[2] < 0 ? "linia prosta" : v[6] === "r" ? "wzdłuż jezdni" : "chodnikiem"));
