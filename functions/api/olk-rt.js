// /api/olk-rt — dane na żywo ZKG „KM” w Olkuszu (TODO 362). Dostęp imienny (e-mail z 29.12.2026): adres, login i hasło
// tylko z sekretów Cloudflare Pages (OLKUSZ_GTFSRT_URL, OLKUSZ_GTFS_LOGIN, OLKUSZ_GTFS_HASLO) — nigdy w kodzie, odpowiedzi ani logach.
// Wynik w formacie /api/gzm-rt: { ok, ts, age, trips: { "olk0:<kurs>~<dzień>": [numer następnego przystanku, opóźnienie s, lat, lon, czas pozycji] } }
// Źródło podaje przewidywane GODZINY (bez opóźnienia) — opóźnienie = prognoza − rozkład z danych miasta (gałąź miasta-data).
// Numer przystanku w danych na żywo = kolejność w rozkładzie, liczona od 0.
import GzmRtCoreMod from "../../gzm-rt-core.js";
import { shared, jsonCached, warsawParts } from "../_rt-memo.js";
const GzmRtCore = (GzmRtCoreMod && GzmRtCoreMod.decodeFeed) ? GzmRtCoreMod : globalThis.GzmRtCore;
const CACHE_S = 20, NET = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/miasta-data/olk/network/";
const json = (d, s, ttl) => new Response(typeof d === "string" ? d : JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": ttl ? "public, max-age=" + ttl : "no-store" } });

// sekunda (epoch) północy czasu polskiego w dniu "RRRR-MM-DD"
export function midnight(date) {
  const utc = Date.parse(date + "T00:00:00Z"), p = warsawParts(utc);
  return utc / 1000 - (p.hour * 3600 + p.minute * 60);
}

export function buildTrips(feed, net, date) {
  const byId = new Map(), base = midnight(date), trips = {};
  for (const [pi, t0, tid] of net.trips) { const id = tid.slice(5, tid.lastIndexOf("~")); (byId.get(id) || byId.set(id, []).get(id)).push({ tid, t0, off: net.pats[pi][2] }); }
  for (const e of feed.entities) {
    const u = e.tripUpdate, t = u && u.trip, list = t && byId.get(t.tripId); if (!list) continue;
    if (t.rel === 3) { list.forEach(c => { trips[c.tid] = [null, "X", null, null, null]; }); continue; }
    const s = u.stu[0]; if (!s || s.seq == null) continue;
    const dep = s.dep && s.dep.time, when = dep || (s.arr && s.arr.time); if (!when) continue;
    // ten sam kurs może być w rozkładzie dwa razy (wczoraj po północy i dziś) — bierzemy bliższy prognozie
    let best = null;
    for (const c of list) { const o = c.off[2 * s.seq + (dep ? 1 : 0)]; if (o == null) continue; const d = when - (base + (c.t0 + o) * 60); if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, tid: c.tid }; }
    if (!best || Math.abs(best.d) > 3 * 3600) continue;
    // kurs, który jeszcze nie ruszył i nie ma spóźnienia — nic nie wiadomo
    if (s.seq === 0 && best.d < 60) continue;
    trips[best.tid] = [s.seq, Math.round(best.d), null, null, null];
  }
  for (const e of feed.entities) {
    const v = e.vehicle, t = v && v.trip; if (!t || v.lat == null) continue;
    for (const c of byId.get(t.tripId) || []) if (trips[c.tid] && trips[c.tid][1] !== "X") { trips[c.tid][2] = +v.lat.toFixed(5); trips[c.tid][3] = +v.lon.toFixed(5); trips[c.tid][4] = v.timestamp || feed.timestamp; }
  }
  return trips;
}

export async function onRequestGet(context) {
  const env = context.env, diag = new URL(context.request.url).searchParams.get("diag") === "1";
  const cache = caches.default, key = new Request(new URL("/api/olk-rt?v=1", context.request.url).toString());
  if (!diag) { const hit = await cache.match(key); if (hit) return hit; }
  const url = (env.OLKUSZ_GTFSRT_URL || "").trim(), login = (env.OLKUSZ_GTFS_LOGIN || "").trim(), haslo = (env.OLKUSZ_GTFS_HASLO || "").trim();
  if (!url || !login || !haslo) return json({ ok: false, error: "brak konfiguracji" }, 503);
  let stage = "pobranie";
  try {
    const text = await shared(diag ? "olk-diag" : "olk", diag ? 1 : 10, async () => {
      const r = await fetch(url, { headers: { Authorization: "Basic " + btoa(login + ":" + haslo), Accept: "application/x-protobuf" } });
      if (!r.ok) { stage = "HTTP " + r.status; throw new Error(); }
      stage = "rozkład";
      const date = warsawParts(Date.now()).date, net = await jsonCached(NET + date + ".json", 600);
      if (!net) throw new Error();
      stage = "odczyt";
      const feed = GzmRtCore.decodeFeed(new Uint8Array(await r.arrayBuffer()));
      const out = { ok: true, ts: feed.timestamp, age: feed.timestamp ? Math.round(Date.now() / 1000 - feed.timestamp) : null, trips: buildTrips(feed, net, date) };
      if (diag) out.diag = { entities: feed.entities.length, tripUpdates: feed.entities.filter(e => e.tripUpdate).length, vehicles: feed.entities.filter(e => e.vehicle).length };
      return JSON.stringify(out);
    });
    const out = json(text, 200, diag ? 0 : CACHE_S);
    if (!diag) context.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch (e) { return json({ ok: false, error: stage }, 502); }   // bez treści wyjątku — mogłaby zawierać adres
}
