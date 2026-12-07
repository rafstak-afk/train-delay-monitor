// /api/bikes — Metrorower (rower miejski GZM) w pobliżu stacji: TODO 72 etap 1 (2.12.2026, profil autora).
// Dane: otwarty kanał GBFS 2.3 Nextbike „nextbike_zz” (METROROWER), licencja CC0-1.0, bez klucza, odświeżany co 60 s.
// Zero zapytań do PLK, bez zapisów KV. Stacje rowerowe nie mają nazw (tylko numery) — podajemy odległość od stacji kolejowej.
//   GET /api/bikes?station=Katowice        → najbliższe stacje rowerowe (do 800 m) przy stacji PLK (współrzędne z /data/stations-geo.json)
//   GET /api/bikes?lat=50.25&lon=19.01     → to samo dla dowolnego punktu
//   GET /api/bikes?all=1                   → TODO 158 etap A: wszystkie stacje naraz (jedno zapytanie na całą trasę):
//                                            st: [[lat, lon, wolne rowery, id do linku]], pl: { "nazwa stacji PLK": [lat, lon] } (tylko obszar GZM)
// Odpowiedź: { ok, at: "HH:MM" (stan z GBFS), near: [{ id, m, bikes, docks, renting, lat, lon, url }] }
const GBFS = "https://gbfs.nextbike.net/maps/gbfs/v2/nextbike_zz/en/";
const MAX_M = 800, MAX_N = 3;

function json(d, s = 200, ttl = 60) {
  return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=" + ttl } });
}
async function getJson(url, ttl) {
  const r = await fetch(url, { cf: { cacheTtl: ttl, cacheEverything: true } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
function meters(a, b, c, d) {
  const R = 6371000, r = Math.PI / 180, x = Math.pow(Math.sin((c - a) * r / 2), 2) + Math.cos(a * r) * Math.cos(c * r) * Math.pow(Math.sin((d - b) * r / 2), 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(x)));
}
const norm = (s) => String(s || "").trim().toLowerCase();

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const cache = caches.default, key = new Request(url.toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;

  if (url.searchParams.get("all") === "1") {
    try {
      const [geo, inf, sta] = await Promise.all([getJson(new URL("/data/stations-geo.json", request.url).toString(), 86400), getJson(GBFS + "station_information.json", 3600), getJson(GBFS + "station_status.json", 60)]);
      const z = new Map((sta.data && sta.data.stations || []).map((x) => [x.station_id, x])), pl = {}, r5 = (v) => Math.round(v * 1e5) / 1e5;
      for (const x of geo.stations || []) if (x[2] >= 49.9 && x[2] <= 50.75 && x[3] >= 18.4 && x[3] <= 19.6) pl[norm(x[1])] = [x[2], x[3]];
      const st = (inf.data && inf.data.stations || []).map((s) => {
        const q = z.get(s.station_id) || {}, m = /[?&]id=([0-9]+)/.exec((s.rental_uris && s.rental_uris.android) || "");
        return [r5(s.lat), r5(s.lon), q.is_renting === false || q.is_installed === false ? 0 : q.num_bikes_available || 0, m ? m[1] : ""];
      });
      const at = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).format(new Date(sta.last_updated ? sta.last_updated * 1000 : Date.now()));
      const res = json({ ok: true, at, st, pl });
      context.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) { return json({ ok: false, error: "Metrorower: brak danych" }, 503, 30); }
  }

  let lat = parseFloat(url.searchParams.get("lat")), lon = parseFloat(url.searchParams.get("lon"));
  const station = url.searchParams.get("station");
  if (station && !(isFinite(lat) && isFinite(lon))) {
    try {
      const geo = await getJson(new URL("/data/stations-geo.json", request.url).toString(), 86400);
      const s = (geo.stations || []).find((x) => norm(x[1]) === norm(station));
      if (s) { lat = s[2]; lon = s[3]; }
    } catch (e) {}
  }
  if (!(isFinite(lat) && isFinite(lon))) return json({ ok: false, error: "brak miejsca (station albo lat/lon)" }, 400, 300);
  // poza obszarem GZM (z zapasem) — bez pobierania danych
  if (lat < 49.9 || lat > 50.75 || lon < 18.4 || lon > 19.6) return json({ ok: true, near: [] }, 200, 3600);

  let info, status;
  try {
    [info, status] = await Promise.all([getJson(GBFS + "station_information.json", 3600), getJson(GBFS + "station_status.json", 60)]);
  } catch (e) {
    return json({ ok: false, error: "Metrorower: brak danych" }, 503, 30);
  }
  const st = new Map((status.data && status.data.stations || []).map((x) => [x.station_id, x]));
  const near = (info.data && info.data.stations || [])
    .map((s) => ({ s, m: meters(lat, lon, s.lat, s.lon) }))
    .filter((x) => x.m <= MAX_M)
    .sort((a, b) => a.m - b.m)
    .slice(0, MAX_N)
    .map(({ s, m }) => {
      const z = st.get(s.station_id) || {};
      return { id: s.short_name || s.name, m, bikes: z.num_bikes_available ?? null, docks: z.num_docks_available ?? null,
        renting: z.is_renting !== false && z.is_installed !== false, lat: s.lat, lon: s.lon,
        url: (s.rental_uris && s.rental_uris.web) || null,
        // TODO 72 (notatka uw8rsw): link aplikacji — z zainstalowaną aplikacją nextbike/Metrorower otwiera ją na tej stacji, bez niej stronę
        app: (s.rental_uris && (s.rental_uris.android || s.rental_uris.ios)) || null };
    });
  const ts = status.last_updated ? status.last_updated * 1000 : Date.now();
  const at = new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).format(new Date(ts));
  const res = json({ ok: true, at, near, src: "Metrorower (Nextbike, GBFS, CC0)" });
  context.waitUntil(cache.put(key, res.clone()));
  return res;
}
