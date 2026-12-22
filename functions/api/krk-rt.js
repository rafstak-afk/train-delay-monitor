// /api/krk-rt?f=A|M|T — dane na żywo ZTP Kraków (A = MPK autobusy, M = Mobilis, T = tramwaje), wynik w formacie /api/gzm-rt:
//   { ok, ts, age, trips: { "krkA:<kurs>~<dzień>": [indeks następnego przystanku, opóźnienie s, lat, lon, czas pozycji, "fc"?] } }
// ZTP podaje godziny, nie opóźnienia, więc porównujemy je z rozkładem (krk/plan/<dzień>/<plik>-<godzina startu>.json, build-krk.mjs).
// Kurs, który jeszcze nie ruszył, trafia tu tylko z prognozą co najmniej +1 min („fc” — pojazd kończy poprzedni kurs).
// Każdy plik osobno (limit czasu procesora Cloudflare); czytamy tylko potrzebne pola protobuf. Pamięć podręczna 20 s.
import { shared, jsonCached, warsawParts } from "../_rt-memo.js";
const BASE = "https://gtfs.ztp.krakow.pl/", RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/gzm-data/krk/plan/", CACHE_S = 20;
const json = (d, s, ttl) => new Response(JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? "public, max-age=" + ttl : "no-store" } });

let B, P;   // bufor i pozycja czytania
function vi() { let r = 0, m = 1, b; do { b = B[P++]; r += (b & 127) * m; m *= 128; } while (b > 127); return r; }
function skip(w) { if (w === 0) { while (B[P++] > 127); } else if (w === 2) { const l = vi(); P += l; } else if (w === 5) P += 4; else if (w === 1) P += 8; else throw new Error("protobuf " + w); }
function str(l) { let s = ""; const e = P + l; while (P < e) s += String.fromCharCode(B[P++]); return s; }
function each(end, fn) { while (P < end) { const k = vi(), w = k & 7, no = k >>> 3; if (w === 2) { const l = vi(), e = P + l; fn(no, e, l); P = e; } else if (!fn(no, 0, 0, w)) skip(w); } }
const f32 = () => new DataView(B.buffer, B.byteOffset + P, 4).getFloat32(0, true);

// onEntity(koniec komunikatu) dla każdego TripUpdate (pole 3) / VehiclePosition (pole 4); zwraca czas pliku
function feed(buf, field, onEntity) {
  B = buf; P = 0; let ts = 0, n0 = 0;
  const header = e => each(e, (n, e2, l, w) => { if (n === 3 && w === 0) { ts = vi(); return true; } });
  const entity = (e, lim) => each(Math.min(e, lim), (n, e2) => { if (n === field && e2) onEntity(Math.min(e2, lim)); });
  try {
    each(buf.length, (no, e) => {
      if (no === 1 && e) header(e);
      else if (no === 2 && e) { entity(e, buf.length); n0++; }
    });
    return ts;
  } catch (x) {}
  // 22.12 (notatka i61iey: tramwaje w Krakowie bez danych na żywo): ZTP od 21.12 podaje w części wpisów TripUpdates_T złą długość
  // (np. 552 zamiast 1324 bajtów), a jeden zły wpis psuł cały plik („protobuf 7”). Wtedy czytamy wpis po wpisie: koniec wpisu =
  // początek następnego (pole 2, a w nim najpierw id), a zły wpis pomijamy.
  const starts = [];
  for (let i = 0; i < buf.length - 4; i++) {
    if (buf[i] !== 0x12) continue;
    P = i + 1; let l; try { l = vi(); } catch (x) { continue; }
    const c = P, il = buf[c + 1];
    if (buf[c] !== 0x0a || !il || il > 60 || c + 2 + il > buf.length) continue;
    let ok = true; for (let j = c + 2; j < c + 2 + il; j++) if (buf[j] < 0x20 || buf[j] > 0x7e) { ok = false; break; }
    if (ok) starts.push([i, c]);
  }
  ts = 0;
  try { P = 0; const k = vi(); if (k >>> 3 === 1 && (k & 7) === 2) { const l = vi(); header(P + l); } } catch (x) {}
  starts.forEach(([i, c], k) => {
    const lim = k + 1 < starts.length ? starts[k + 1][0] : buf.length;
    try { P = c; entity(lim, lim); } catch (x) {}
  });
  return ts;
}
export function decodeUpdates(buf, now) {
  const out = []; let ts = 0;
  ts = feed(buf, 3, end => {
    let trip = "", rel = 0, stop = "", at = 0, done = false;
    each(end, (no, e) => {
      if (no === 1 && e) each(e, (n, e2, l, w) => { if (n === 1 && e2) trip = str(l); else if (n === 4 && w === 0) { rel = vi(); return true; } });
      else if (no === 2 && e && !done) {   // pierwszy przystanek, który jest jeszcze przed pojazdem
        let s = "", a = 0, d = 0;
        each(e, (n, e2, l) => {
          if (n === 4 && e2) s = str(l);
          else if ((n === 2 || n === 3) && e2) { let t = 0; each(e2, (q, e3, l3, w3) => { if (q === 2 && w3 === 0) { t = vi(); return true; } }); if (n === 2) a = t; else d = t; }
        });
        if (d || a) { stop = s; at = d || a; done = at >= now - 30; }
      }
    });
    if (trip) out.push([trip, stop, at, rel]);
  });
  return { ts, list: out };
}
export function decodeVehicles(buf) {
  const out = {};
  feed(buf, 4, end => {
    let trip = "", lat = null, lon = null, t = null;
    each(end, (no, e, l, w) => {
      if (no === 1 && e) each(e, (n, e2, l2) => { if (n === 1 && e2) trip = str(l2); });
      else if (no === 2 && e) each(e, (n, e2, l2, w2) => { if (w2 === 5 && n === 1) lat = f32(); else if (w2 === 5 && n === 2) lon = f32(); });
      else if (no === 5 && w === 0) { t = vi(); return true; }
    });
    if (trip && lat) out[trip] = [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, t];
  });
  return out;
}
// plans: pliki { s: [stop_id], p: [[indeksy s], [odjazdy od startu, min]], t: { kurs: [[start min, wzór, dzień], …] } }; mid = północ (Warszawa) w sekundach
// TODO 194: indeks przystanek → numer w pliku planu, raz na plik (porównujemy liczby zamiast napisów)
const STOP_IX = new WeakMap();
function stopIx(pl) { let m = STOP_IX.get(pl); if (!m) { m = new Map(); pl.s.forEach((id, i) => m.set(id, i)); STOP_IX.set(pl, m); } return m; }
export function buildTrips(f, upd, veh, plans, now, mid) {
  const trips = {};
  for (const [id, stop, at, rel] of upd) {
    let best = null;
    for (const pl of plans) for (const [t0, pi, day] of (pl.t[id] || [])) {
      const [ss, off] = pl.p[pi], si = stopIx(pl).get(stop);
      if (si === undefined) continue;
      for (let i = 0; i < ss.length; i++) {
        if (ss[i] !== si) continue;
        const d = at - mid - (t0 + off[i]) * 60;
        if (!best || Math.abs(d) < Math.abs(best.d)) best = { d, i, t0, day, last: i === ss.length - 1 };
      }
    }
    if (!best || Math.abs(best.d) > 7200) continue;
    // 16.12 (czat autora: tramwaje rano „+52/+64/+80 min”): po dojeździe na pętlę ZTP dalej podaje kurs z samym ostatnim
    // przystankiem i godziną „teraz” — rosnące, fałszywe opóźnienie postoju. Ostatni przystanek z godziną ≤ teraz + 90 s → kurs skończony.
    if (best.last && at <= now + 90 && best.d >= 180) continue;
    // ponad 8 min przed rozkładem to w Krakowie zawsze złe przypisanie wozu do kursu (np. 16.12: autobus „−27 min” na całej trasie)
    if (best.d < -480) continue;
    const key = "krk" + f + ":" + id + "~" + best.day, v = veh[id];
    if (rel === 3) trips[key] = [null, "X", null, null, null];
    else if (v) trips[key] = [best.i, best.d, v[0], v[1], v[2]];
    else if (best.d >= 60) trips[key] = [null, best.d, null, null, null, "fc"];
  }
  return trips;
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url), f = url.searchParams.get("f");
  if (!/^[AMT]$/.test(f || "")) return json({ ok: false, error: "f = A, M albo T" }, 400);
  const cache = caches.default, key = new Request(url.origin + "/api/krk-rt?v=1&f=" + f), hit = await cache.match(key);
  if (hit) return hit;
  try {
    // TODO 194: liczone najwyżej raz na 10 s w instancji (równoległe zapytania czekają na ten sam wynik); plany z pamięci instancji (10 min)
    const text = await shared("krk|" + f, 10, async () => {
      const now = Math.floor(Date.now() / 1000), p = warsawParts(now * 1000);
      const h0 = p.hour, date = p.date, mid = now - h0 * 3600 - p.minute * 60 - p.second;
      const get = n => fetch(BASE + n + "_" + f + ".pb", { cf: { cacheTtl: CACHE_S, cacheEverything: true } }).then(async r => { if (!r.ok) throw new Error("ZTP HTTP " + r.status); return new Uint8Array(await r.arrayBuffer()); });
      const hours = []; for (let h = Math.max(0, h0 - 3); h <= h0 + 1; h++) hours.push(h);
      const [u, v, ...plans] = await Promise.all([get("TripUpdates"), get("VehiclePositions"), ...hours.map(h => jsonCached(RAW + date + "/" + f + "-" + h + ".json", 600))]);
      const pl = plans.filter(Boolean); if (!pl.length) throw new Error("brak planu " + date);
      const up = decodeUpdates(u, now);
      return JSON.stringify({ ok: true, ts: up.ts, age: up.ts ? now - up.ts : null, trips: buildTrips(f, up.list, decodeVehicles(v), pl, now, mid) });
    });
    const out = new Response(text, { status: 200, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=" + CACHE_S } });
    context.waitUntil(cache.put(key, out.clone()));
    return out;
  } catch (e) { return json({ ok: false, error: String(e && e.message || e) }, 502); }
}
