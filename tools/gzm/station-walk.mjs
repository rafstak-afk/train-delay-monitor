// Dojścia peron → przystanki jednej stacji (wspólne dla GZM — build.mjs, i Krakowa — krk-walk.mjs); wynik w cache.stations / cache.entries.
// cands: [{ s: { code, lat, lon }, straight }]; getOsm() → odpowiedź w układzie Overpass; CFG: suspiciousRatio, fallbackFactor
import * as W from "./walk.mjs";

// opt (Kraków): platform(p) — odrzuca perony niekolejowe, reach — inny sposób dojścia do słupka
export async function stationWalks(st, cands, cache, getOsm, CFG, log, opt = {}) {
  const reach = opt.reach || W.reachPoint;
  let g = null, plats = [], err = null;
  try {
    const osm = await getOsm();
    g = W.buildGraph(osm);
    if (opt.platform) { g.platforms = g.platforms.filter(opt.platform); g.loose = g.loose.filter(opt.platform); }
    plats = g.platforms.filter(p => p.center && W.haversine(p.center, st) < 450);
    // szerzej: railway=platform tuż przy stacji albo oznaczony numerem stacji PLK (gtfs:stop_id), nawet bez train=yes
    const extra = (g.loose || []).filter(p => p.center && (W.haversine(p.center, st) <= W.LOOSE_PLATFORM_M || (p.tags && String(p.tags["gtfs:stop_id"] || "") === String(st.id) && W.haversine(p.center, st) < 450)));
    // luźne perony tylko gdy ścisłych nie ma albo gdy noszą numer stacji PLK (bez dokładania przypadkowych obok działających)
    const extraOk = extra.filter(p => !plats.some(q => q.id === p.id) && (!plats.length || (p.tags && String(p.tags["gtfs:stop_id"] || "") === String(st.id))));
    plats = plats.concat(extraOk);
    // perony-wyspy dociągnięte do najbliższej drogi pieszej (≤ 50 m, odcinek przybliżony)
    // dociągamy tylko, gdy WSZYSTKIE perony są wyspami (mapa nie zna żadnego wejścia) — inaczej liczymy od połączonych
    // peronów, bez zgadywania skrótów (wyspa między torami mogłaby „przeskoczyć” tory)
    let snaps = 0; if (plats.length && plats.every(p => W.isIsland(g, p))) for (const p of plats) snaps += W.snapIsland(g, p);
    if (snaps) log(`  ${st.name}: dociągnięte perony-wyspy (${snaps} odc.)`);
    // Mała stacja bez peronów w OSM: start z sieci pieszej w promieniu 120 m od punktu stacji.
    if (!plats.length) {
      const near = [...g.adj.keys()].filter(id => W.haversine(g.nodes.get(id), st) <= 120);
      if (near.length) plats = [{ ref: "", startIds: near, center: { lat: st.lat, lon: st.lon }, approx: true }];
    }
  } catch (e) { err = String(e.message || e); }
  // 8.12: awaria serwera map nie nadpisuje dobrych czasów szacunkiem — stacja wraca przy następnym uruchomieniu
  if (err) {
    const n = cands.length; cands = cands.filter(c => { const e = cache.entries[st.id + "|" + c.s.code]; return !e || e.src === "fallback"; });
    log(`  ${st.name}: ${err} — bez zmian ${n - cands.length}, szacunek ${cands.length}`);
  }
  const per = plats.map(p => W.dijkstra(g, p.startIds, 1500));
  const perNS = g ? plats.map(p => W.dijkstra(g, p.startIds, 1800, { noSteps: true })) : [];
  if (!err || !cache.stations[st.id]) cache.stations[st.id] = { at: new Date().toISOString(), platforms: plats.map(p => ({ ref: p.ref, c: p.center && [+p.center.lat.toFixed(6), +p.center.lon.toFixed(6)] })), error: err };
  for (const c of cands) {
    const res = per.map((b, i) => { const r = reach(g, b, c.s, 60); return r && Object.assign(r, { plat: plats[i].ref, i }); }).filter(Boolean);
    const e = { straight: c.straight, at: new Date().toISOString().slice(0, 10), pv: 3 };   // pv 3: + perony-wyspy dociągane, luźne perony przy stacji
    if (res.length) {
      const mins = res.map(r => Math.max(2, Math.ceil(r.s / 60)));
      const best = res.reduce((a, b) => a.s < b.s ? a : b);
      const p = W.pathTo(g, per[best.i], best.id);
      Object.assign(e, { src: plats[0] && plats[0].approx ? "osm-stacja" : "osm", m: Math.round(best.m), min: Math.min(...mins), max: Math.max(...mins), byPlat: Object.fromEntries(res.map((r, k) => [r.plat || String(k + 1), mins[k]])), obst: p.obstacles, cx: p.cx, sig: p.sig, rx: p.rail, apx: p.approxM || undefined, pts: simplify(p.pts.concat([[+c.s.lat.toFixed(6), +c.s.lon.toFixed(6)]])) });
      if (best.m > CFG.suspiciousRatio * Math.max(c.straight, 40)) e.check = "trasa ponad " + CFG.suspiciousRatio + "× dłuższa niż prosto";
      // bez schodów: [min, max] minut albo null (nie da się / mapa nie zna takiej drogi)
      const resNS = perNS.map(b => reach(g, b, c.s, 60)).filter(Boolean);
      const minsNS = resNS.map(r => Math.max(2, Math.ceil(r.s / 60)));
      e.ns = resNS.length ? [Math.min(...minsNS), Math.max(...minsNS)] : null;
      if (resNS.length && resNS.length < res.length) e.nsPart = 1;   // z części peronów tylko po schodach
    } else {
      const fm = Math.max(2, Math.ceil(c.straight * CFG.fallbackFactor / W.WALK_SPEED / 60));
      Object.assign(e, { src: "fallback", m: Math.round(c.straight * CFG.fallbackFactor), min: fm, max: fm, obst: [], check: err ? "błąd OSM: " + err : (plats.length ? "brak trasy pieszej z peronu" : "brak peronów w OSM") });
    }
    cache.entries[st.id + "|" + c.s.code] = e;
  }
}
// Uproszczenie łamanej (co ~8 m) — mniejszy raport.
function simplify(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const a = out[out.length - 1], b = pts[i]; if (W.haversine({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }) >= 8) out.push(b); }
  if (pts.length > 1) out.push(pts[pts.length - 1]);
  return out;
}
