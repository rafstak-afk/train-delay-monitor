// /api/gzm-rt — pośrednik do danych na żywo ZTM GZM (GTFS-Realtime, CC BY).
// Przeglądarka nie pobierze ich sama (CORS, port 5443), więc robimy to tu:
// pobieramy cały feed, trzymamy go 20 s w pamięci podręcznej Cloudflare
// (żeby wielu użytkowników nie obciążało serwera GZM) i oddajemy odchudzony
// JSON: dla każdego kursu numer przystanku w kursie (stop_sequence), do
// którego odnosi się opóźnienie, opóźnienie w sekundach i pozycję pojazdu.
//   GET /api/gzm-rt            → { ok, ts, age, trips: { tripId: [seq, delayS, lat, lon, posTs] } }
//   GET /api/gzm-rt?diag=1     → diagnostyka połączenia (status, bajty, czas)
//   GET /api/gzm-rt?fc=1       → to samo + fc: { tripId: [opóźnienie s, kurs, którym autobus jedzie teraz, ile kursów wstecz] }
//                                — TODO 161: prognoza startu kursu, gdy autobus (ta sama brygada) jeszcze kończy poprzedni
//                                kurs; w trips: [5] = "st" — stoi na pierwszym przystanku po planowej godzinie; brygady z plików blocks/<dzień>/<h>.json (gałąź gzm-data, build GZM)
import GzmRtCoreMod from "../../gzm-rt-core.js";
import { shared, jsonCached, warsawParts } from "../_rt-memo.js";
const GzmRtCore = (GzmRtCoreMod && GzmRtCoreMod.decodeFeed) ? GzmRtCoreMod : globalThis.GzmRtCore;

const FEED_URL = "https://gtfsrt.transportgzm.pl:5443/gtfsrt/gzm/all";
const CACHE_S = 20;
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" };

function json(data, status, maxAge) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ "Cache-Control": "public, max-age=" + (maxAge || 0) }, HEADERS) });
}

async function fetchFeed() {
  const started = Date.now();
  const res = await fetch(FEED_URL, { headers: { Accept: "application/x-protobuf" }, cf: { cacheTtl: CACHE_S, cacheEverything: true } });
  const buf = new Uint8Array(await res.arrayBuffer());
  return { status: res.status, bytes: buf.length, ms: Date.now() - started, buf };
}

// TODO 161: brygady na dziś (Warszawa), pliki wg godziny planowego końca kursu: od 2 h wstecz (spóźnione kursy)
// do 2 h naprzód (długie trasy). Pliki z GitHuba w pamięci Cloudflare 10 min, jak /api/gzm-data.
const RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/gzm-data/";
function warsawNow() {
  const p = warsawParts(Date.now());
  return { date: p.date, min: p.hour * 60 + p.minute + p.second / 60 };
}
// TODO 194: pliki brygad parsowane i scalane raz na 10 min w instancji (wcześniej przy każdym chybieniu pamięci 20 s)
async function forecast(trips) {
  const now = warsawNow(), h0 = Math.floor(now.min / 60);
  const blocks = await shared("gzm-blocks|" + now.date + "|" + h0, 600, async () => {
    const hours = []; for (let h = Math.max(0, h0 - 2); h <= h0 + 2; h++) hours.push(h);
    const files = await Promise.all(hours.map(h => jsonCached(RAW + "blocks/" + now.date + "/" + h + ".json", 600)));
    const all = {}; for (const f of files) if (f && f.t) Object.assign(all, f.t);
    return all;
  });
  // najpierw „stoi na pierwszym przystanku po czasie”, potem prognoza — spóźniony start przechodzi też na następny kurs
  const st = GzmRtCore.standing(trips, blocks, now.min, Date.now() / 1000);
  return { trips: st, fc: GzmRtCore.blockForecast(st, blocks, now.min) };
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  if (url.searchParams.get("diag") === "1") {
    try {
      const r = await fetchFeed();
      let entities = null, ts = null;
      try { const f = GzmRtCore.decodeFeed(r.buf); entities = f.entities.length; ts = f.timestamp; } catch (e) { entities = "błąd dekodowania: " + e.message; }
      return json({ ok: r.status === 200, http: r.status, bytes: r.bytes, ms: r.ms, entities, feedTs: ts, age: ts ? Math.round(Date.now() / 1000 - ts) : null });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) }, 502);
    }
  }

  // Odpowiedź gotowa (JSON) w pamięci podręcznej krawędzi — 20 s.
  const withFc = url.searchParams.get("fc") === "1";
  const cache = caches.default;
  const withVeh = url.searchParams.get("veh") === "1";   // TODO 196: numery pojazdów — tylko dla mapy
  const key = new Request(url.origin + "/api/gzm-rt?v=1" + (withFc ? "&fc=1" : "") + (withVeh ? "&veh=1" : ""));
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    // TODO 194: jedno dekodowanie feedu na 20 s w instancji — wspólne dla ?fc=1 i bez; gotowy JSON też raz
    const text = await shared("gzm-body|" + (withFc ? 1 : 0) + (withVeh ? 1 : 0), 10, async () => {
      const base = await shared("gzm-base", 10, decodeBase);
      const body = Object.assign({}, base, { age: base.ts ? Math.round(Date.now() / 1000 - base.ts) : null });
      if (withFc) {
        try { Object.assign(body, await forecast(base.trips)); } catch (e) { body.fc = {}; body.fcError = String(e && e.message || e); }
      }
      if (!withVeh) delete body.veh;
      // TODO 375: „ZTM nic nie przysyła” tylko przy świeżej odpowiedzi ZTM — nieświeża to nie dowód
      body.feedEmpty = !!base.empty && body.age != null && body.age < 180;
      return JSON.stringify(body);
    });
    const out = new Response(text, { status: 200, headers: Object.assign({ "Cache-Control": "public, max-age=" + CACHE_S }, HEADERS) });
    context.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch (e) {
    return json({ ok: false, error: String(e && e.message || e) }, 502);
  }
}

async function decodeBase() {
    const r = await fetchFeed();
    if (r.status !== 200) throw new Error("feed HTTP " + r.status);
    const feed = GzmRtCore.decodeFeed(r.buf);
    const trips = {}, alerts = [], veh = {};
    for (const e of feed.entities) {
      // TODO 93: komunikaty ZTM (GTFS-RT Alert) — linie/kursy, nagłówek, opis, okres
      if (e.alert && alerts.length < 60) {
        const a = e.alert, txt = arr => { const l = (arr || []).find(x => !x.lang || x.lang === "pl") || (arr || [])[0]; return l ? String(l.text || "") : ""; };
        alerts.push({ id: e.id, r: [...new Set(a.entities.map(x => x.routeId).filter(Boolean))].slice(0, 30), t: [...new Set(a.entities.map(x => x.trip && x.trip.tripId).filter(Boolean))].slice(0, 30),
          h: txt(a.header).slice(0, 200), d: txt(a.description).slice(0, 500), p: (a.periods || []).slice(0, 3), eff: a.effect || null });
      }
      if (e.tripUpdate && e.tripUpdate.trip && e.tripUpdate.trip.tripId) {
        const u = e.tripUpdate, s = u.stu[0] || {}, ev = s.arr || s.dep || {};
        const t = trips[u.trip.tripId] || (trips[u.trip.tripId] = [null, null, null, null, null]);
        t[0] = s.seq != null ? s.seq : null;
        t[1] = ev.delay != null ? ev.delay : (u.delay != null ? u.delay : null);
        if (u.trip.rel === 3) t[1] = "X";              // odwołany (dziś GZM tego nie podaje, ale obsłużone)
      }
      if (e.vehicle && e.vehicle.trip && e.vehicle.trip.tripId) {
        const v = e.vehicle;
        // numer taborowy z identyfikatora, np. „104_104003105_trip_…” → 3105 (przed numerem powtórzony kod operatora)
        const id = /^(\d+)_(\d+)_trip_/.exec(v.vehicle && v.vehicle.id || "");
        if (id && id[2].startsWith(id[1]) && +id[2].slice(id[1].length)) veh[v.trip.tripId] = +id[2].slice(id[1].length);
        const t = trips[v.trip.tripId] || (trips[v.trip.tripId] = [null, null, null, null, null]);
        t[2] = v.lat != null ? Math.round(v.lat * 1e5) / 1e5 : null;
        t[3] = v.lon != null ? Math.round(v.lon * 1e5) / 1e5 : null;
        t[4] = v.timestamp || null;
      }
    }
    // TODO 375: dowód pustego źródła — HTTP 200, poprawny nagłówek GTFS-RT i nic poza nim (30.12: 15 bajtów).
    // Większy plik bez wpisów mógłby oznaczać błąd naszego dekodera, więc wtedy nie twierdzimy, że to ZTM.
    const empty = r.bytes <= 64 && !!feed.version && !!feed.timestamp && feed.entities.length === 0;
    return { ok: true, ts: feed.timestamp, trips, alerts, veh, empty };
}
