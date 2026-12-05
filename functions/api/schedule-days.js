// /api/schedule-days — TODO 163: w które dni kursują pociągi ze stacji (pociągi „szkolne”, ferie, wyłączenia).
// PLK /schedules przyjmuje zakres dat (dateFrom–dateTo) i zwraca osobny wpis na każdy dzień kursowania,
// więc JEDNO zapytanie na stację daje kalendarz kursowania wszystkich pociągów — bez importu legendy.
//   GET /api/schedule-days?station=71001&from=2026-12-14&to=2027-01-03
//       → { ok, station, from, to, trains: { "40452": { name, time, dest, days: ["2026-12-14", …] } } }
//   GET /api/schedule-days?station=71001&from=…&to=…&diag=1 → budowa odpowiedzi PLK (pola, liczby, rozmiar, czas)
// Odpowiedź w pamięci podręcznej Cloudflare 6 h (rozkład roczny zmienia się rzadko) — mało zapytań do PLK.
const PLK_BASE = "https://pdp-api.plk-sa.pl/api/v1";
const MAX_DAYS = 120;
const CACHE_S = 6 * 3600;
const HEADERS = { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" };
const json = (d, s, maxAge) => new Response(JSON.stringify(d), { status: s || 200, headers: Object.assign({ "Cache-Control": "public, max-age=" + (maxAge || 0) }, HEADERS) });
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "");

// PLK: jeden wpis na zamówienie pociągu, dni kursowania w tablicy operatingDates, numer w nationalNumber
function trainNo(r) { return String(r.nationalNumber || r.trainNumber || r.number || "").trim(); }
function opDates(r) { return (Array.isArray(r.operatingDates) ? r.operatingDates : [r.operatingDate]).map(d => String(d || "").slice(0, 10)).filter(Boolean); }

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const station = url.searchParams.get("station") || "", from = url.searchParams.get("from") || "", to = url.searchParams.get("to") || "";
  const diag = url.searchParams.get("diag") === "1";
  if (!/^\d{1,7}$/.test(station) || !isDate(from) || !isDate(to)) return json({ ok: false, error: "parametry: station (numer PLK), from, to (RRRR-MM-DD)" }, 400);
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  if (!(days >= 1 && days <= MAX_DAYS)) return json({ ok: false, error: "zakres 1–" + MAX_DAYS + " dni" }, 400);
  if (!env.PLK_API_KEY) return json({ ok: false, error: "brak PLK_API_KEY" }, 500);

  const cache = caches.default;
  const key = new Request(url.origin + "/api/schedule-days?v=2&station=" + station + "&from=" + from + "&to=" + to + (diag ? "&diag=1" : ""));
  const hit = await cache.match(key);
  if (hit) return hit;

  const started = Date.now();
  const res = await fetch(PLK_BASE + "/schedules?dateFrom=" + from + "&dateTo=" + to + "&stations=" + station, { headers: { "X-API-Key": env.PLK_API_KEY, Accept: "application/json" } });
  const text = await res.text();
  const ms = Date.now() - started;
  if (!res.ok) return json({ ok: false, http: res.status, ms, body: text.slice(0, 300) }, 502);
  let data; try { data = JSON.parse(text); } catch (e) { return json({ ok: false, error: "nie JSON", ms, body: text.slice(0, 300) }, 502); }
  const routes = Array.isArray(data.routes) ? data.routes : Array.isArray(data) ? data : [];

  if (diag && url.searchParams.get("train")) {
    // diagnostyka jednego numeru: każde zamówienie osobno, z pełnym wpisem PLK (bez słownika)
    const no = url.searchParams.get("train");
    const list = routes.filter(r => trainNo(r) === no).map(r => Object.assign({}, r, { operatingDates: opDates(r) }));
    return json({ ok: true, ms, train: no, orders: list, dictKeys: Object.keys(data.dictionaries || {}) }, 200, 300);
  }
  if (diag) {
    const perDate = {};
    routes.forEach(r => opDates(r).forEach(d => { perDate[d] = (perDate[d] || 0) + 1; }));
    const sample = routes[0] ? Object.fromEntries(Object.entries(routes[0]).map(([k, v]) => [k, Array.isArray(v) ? "[" + v.length + "] " + JSON.stringify(v[0]).slice(0, 300) : v])) : null;
    const out = json({ ok: true, ms, bytes: text.length, topKeys: Object.keys(data), routes: routes.length, perDate, sample, period: data.period, generatedAt: data.generatedAt }, 200, 300);
    return out;
  }

  const trains = {};
  for (const r of routes) {
    const no = trainNo(r), ds = opDates(r);
    if (!no || !ds.length) continue;
    const st = (r.stations || []).find(s => Number(s.stationId) === Number(station)) || {};
    // pod jednym numerem bywa kilka zamówień (inne godziny/dni, np. wariant „szkolny”) — osobno, wg godziny na stacji
    const time = String(st.departureTime || st.arrivalTime || "").slice(0, 5);
    const t = trains[no] || (trains[no] = { cat: r.commercialCategorySymbol || "", carrier: r.carrierCode || "", variants: {} });
    const v = t.variants[time] || (t.variants[time] = { orders: [], dep: !!st.departureTime, days: [] });
    v.orders.push(r.orderId);
    ds.forEach(d => { if (v.days.indexOf(d) < 0) v.days.push(d); });
  }
  Object.values(trains).forEach(t => Object.values(t.variants).forEach(v => v.days.sort()));
  const out = json({ ok: true, station: +station, from, to, days, ms, trains }, 200, CACHE_S);
  await cache.put(key, out.clone());
  return out;
}
