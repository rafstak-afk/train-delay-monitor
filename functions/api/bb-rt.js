// /api/bb-rt — opóźnienia na żywo MZK Bielsko-Biała (TODO 302, 22.12.2026). Dane: Miejski Zarząd Dróg w Bielsku-Białej,
// dane.its.bielsko.pl, GTFS-Realtime z systemu CeSIP, CC BY 4.0. Wynik w formacie /api/gzm-rt (bez pozycji pojazdów — MZD ich nie podaje):
//   { ok, ts, age, trips: { "bie0:<kurs>~<dzień>": [numer następnego przystanku, opóźnienie s, null, null, null] } }
// Numer kursu = trip_id z tego samego rozkładu GTFS co tools/miasta (dzień z start_date: kursy po północy należą do poprzedniego dnia).
import GzmRtCoreMod from "../../gzm-rt-core.js";
import { shared } from "../_rt-memo.js";
const GzmRtCore = (GzmRtCoreMod && GzmRtCoreMod.decodeFeed) ? GzmRtCoreMod : globalThis.GzmRtCore;
const FEED = "https://dane.its.bielsko.pl/dataset/6c69190f-93d6-4733-8ef5-57060809b709/resource/43cf61c0-732a-4b15-9e12-281318f38041/download/gtfs-rt.pb", CACHE_S = 20;
const json = (d, s, ttl) => new Response(typeof d === "string" ? d : JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": ttl ? "public, max-age=" + ttl : "no-store" } });

export function buildTrips(feed) {
  const trips = {};
  for (const e of feed.entities) {
    const u = e.tripUpdate, t = u && u.trip; if (!t || !t.tripId || !/^\d{8}$/.test(t.startDate || "")) continue;
    const key = "bie0:" + t.tripId + "~" + t.startDate.slice(6);
    if (t.rel === 3) { trips[key] = [null, "X", null, null, null]; continue; }
    const s = u.stu[0]; if (!s) continue;
    const ev = s.dep && s.dep.delay != null ? s.dep : s.arr || {}, d = ev.delay != null ? ev.delay : u.delay;
    if (d == null || s.seq == null) continue;
    // kurs, który jeszcze stoi na pierwszym przystanku, ma w danych sztuczne „−1 min” — bez realnego spóźnienia nic nie podajemy
    if (s.seq === 1 && d < 60) continue;
    trips[key] = [s.seq, d, null, null, null];
  }
  return trips;
}

export async function onRequestGet(context) {
  const cache = caches.default, key = new Request(new URL("/api/bb-rt?v=1", context.request.url).toString()), hit = await cache.match(key);
  if (hit) return hit;
  try {
    const text = await shared("bie", 10, async () => {
      const r = await fetch(FEED, { headers: { Accept: "application/x-protobuf" }, cf: { cacheTtl: CACHE_S, cacheEverything: true } });
      if (!r.ok) throw new Error("feed HTTP " + r.status);
      const feed = GzmRtCore.decodeFeed(new Uint8Array(await r.arrayBuffer()));
      return JSON.stringify({ ok: true, ts: feed.timestamp, age: feed.timestamp ? Math.round(Date.now() / 1000 - feed.timestamp) : null, trips: buildTrips(feed) });
    });
    const out = json(text, 200, CACHE_S);
    context.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch (e) { return json({ ok: false, error: String(e && e.message || e) }, 502); }
}
