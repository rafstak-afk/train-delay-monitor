// /api/olk-rt — dane na żywo ZKG „KM” w Olkuszu (TODO 362). Dostęp imienny (e-mail z 29.12.2026): adres, login i hasło
// tylko z sekretów Cloudflare Pages (OLKUSZ_GTFSRT_URL, OLKUSZ_GTFS_LOGIN, OLKUSZ_GTFS_HASLO) — nigdy w kodzie, odpowiedzi ani logach.
// Wynik w formacie /api/gzm-rt: { ok, ts, age, trips: { "olk0:<kurs>~<dzień>": [numer następnego przystanku, opóźnienie s, null, null, null] } }
import GzmRtCoreMod from "../../gzm-rt-core.js";
import { shared } from "../_rt-memo.js";
const GzmRtCore = (GzmRtCoreMod && GzmRtCoreMod.decodeFeed) ? GzmRtCoreMod : globalThis.GzmRtCore;
const CACHE_S = 20;
const json = (d, s, ttl) => new Response(typeof d === "string" ? d : JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": ttl ? "public, max-age=" + ttl : "no-store" } });
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date()).replace(/-/g, "");

export function buildTrips(feed, day) {
  const trips = {};
  for (const e of feed.entities) {
    const u = e.tripUpdate, t = u && u.trip; if (!t || !t.tripId) continue;
    const key = "olk0:" + t.tripId + "~" + (/^\d{8}$/.test(t.startDate || "") ? t.startDate : day).slice(6);
    if (t.rel === 3) { trips[key] = [null, "X", null, null, null]; continue; }
    const s = u.stu[0]; if (!s) continue;
    const ev = s.dep && s.dep.delay != null ? s.dep : s.arr || {}, d = ev.delay != null ? ev.delay : u.delay;
    if (d == null || s.seq == null) continue;
    trips[key] = [s.seq, d, null, null, null];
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
      stage = "odczyt";
      const feed = GzmRtCore.decodeFeed(new Uint8Array(await r.arrayBuffer()));
      const out = { ok: true, ts: feed.timestamp, age: feed.timestamp ? Math.round(Date.now() / 1000 - feed.timestamp) : null, trips: buildTrips(feed, today()) };
      if (diag) out.diag = { entities: feed.entities.length, tripUpdates: feed.entities.filter(e => e.tripUpdate).length, vehicles: feed.entities.filter(e => e.vehicle).length,
        sample: feed.entities.filter(e => e.tripUpdate).slice(0, 4).map(e => ({ trip: (e.tripUpdate || e.vehicle || {}).trip, stu: e.tripUpdate && e.tripUpdate.stu.slice(0, 2), delay: e.tripUpdate && e.tripUpdate.delay, pos: e.vehicle && [e.vehicle.lat, e.vehicle.lon, e.vehicle.stopSeq] })) };
      return JSON.stringify(out);
    });
    const out = json(text, 200, diag ? 0 : CACHE_S);
    if (!diag) context.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch (e) { return json({ ok: false, error: stage }, 502); }   // bez treści wyjątku — mogłaby zawierać adres
}
