// /api/train-calendar — TODO 163: kalendarz kursowania jednego pociągu z oficjalnych danych PKP PLK.
//   GET /api/train-calendar?train=40452&station=Tarnowskie Góry
//       → { ok, file: { n, range, holidays, variants: [{ sid, st: [[nazwa, przyjazd, odjazd, bus?]], dm }] } }  (format dla kursowanie.js)
// PLK /schedules z filtrem stacji podaje dni kursowania, ale tylko tę jedną stację — trasę każdego zamówienia
// dobieramy z /schedules/route. Pamięć podręczna: rozkład stacji 12 h, trasa 24 h.
// Dzień, w którym pociąg omija Twoją stację: dobieramy zamówienia ze stacji początkowej i końcowej.
//   POST { token, action: "get" | "set" | "del", train, station, dep, when } — przypomnienie użytkownika (każdy zapisany profil)
import TC from "../../kursowanie.js";
import { holidays } from "../../tools/kalendarz/core.mjs";
import STATIONS from "../../data/stations-pl.json";
import { readReminders, writeReminders } from "../calendar-push.js";

const PLK = "https://pdp-api.plk-sa.pl/api/v1";
const DAYS = 60, MAX_ORDERS = 12;
const json = (d, s, maxAge) => new Response(JSON.stringify(d), { status: s || 200, headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=" + (maxAge || 0) } });
const norm = s => String(s || "").toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const hm = t => (t ? String(t).slice(0, 5) : null);
const add = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

async function cached(key, maxAge, make) {
  const req = new Request("https://cache.local/train-calendar/" + key), hit = await caches.default.match(req);
  if (hit) return hit.json();
  const data = await make();
  await caches.default.put(req, new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + maxAge } }));
  return data;
}
async function plk(path, env) {
  const r = await fetch(PLK + path, { headers: { "X-API-Key": env.PLK_API_KEY, Accept: "application/json" } });
  if (!r.ok) throw new Error("PLK HTTP " + r.status);
  return r.json();
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const train = (url.searchParams.get("train") || "").trim(), name = norm(url.searchParams.get("station"));
  if (!/^\d{3,6}$/.test(train) || !name) return json({ ok: false, error: "parametry: train (numer), station (nazwa)" }, 400);
  const station = STATIONS.stations.find(s => norm(s[1]) === name);
  if (!station) return json({ ok: false, error: "nieznana stacja" }, 404);
  if (!env.PLK_API_KEY) return json({ ok: false, error: "brak PLK_API_KEY" }, 500);

  const from = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()), to = add(from, DAYS - 1);
  try {
    // skrót rozkładu stacji: numer → zamówienia (jedno zapytanie PLK dla wszystkich pociągów ze stacji)
    const stationIndex = id => cached(id + "/" + from, 12 * 3600, async () => {
      const data = await plk("/schedules?dateFrom=" + from + "&dateTo=" + to + "&stations=" + id, env), out = {};
      for (const r of data.routes || []) {
        const no = String(r.nationalNumber || "").trim(); if (!no) continue;
        (out[no] = out[no] || []).push({ sid: r.scheduleId, oid: r.orderId, carrier: r.carrierCode || "", days: (r.operatingDates || []).map(d => String(d).slice(0, 10)).sort() });
      }
      return out;
    });
    const top = list => (list || []).filter(o => o.days.length).sort((a, b) => b.days.length - a.days.length).slice(0, MAX_ORDERS);
    const route = o => cached("route/" + o.sid + "/" + o.oid, 24 * 3600, async () => {
      const data = await plk("/schedules/route/" + encodeURIComponent(o.sid) + "/" + encodeURIComponent(o.oid), env), r = data.route || data;
      return (r.stations || []).slice().sort((a, b) => a.orderNumber - b.orderNumber).map(s => {
        const x = [s.stationId, hm(s.arrivalTime), hm(s.departureTime)], bus = (/BUS/i.test(s.arrivalPlatform || "") ? 1 : 0) + (/BUS/i.test(s.departurePlatform || "") ? 2 : 0);
        if (bus) x.push(bus);
        return x;
      });
    });
    const orders = top((await stationIndex(station[0]))[train]);
    if (!orders.length) return json({ ok: false, error: "pociąg nie kursuje z tej stacji w najbliższych " + DAYS + " dniach" }, 404);
    // dni bez kursu na Twojej stacji: czy pociąg wtedy ją omija? Sprawdzamy stację początkową i końcową zwykłego kursu.
    const have = new Set(orders.map(o => o.sid + "/" + o.oid)), covered = new Set(orders.flatMap(o => o.days));
    if (covered.size < DAYS) {
      const main = await route(orders[0]);
      for (const end of main.length ? [main[0][0], main[main.length - 1][0]] : []) {
        if (end === station[0]) continue;
        try {
          for (const o of top((await stationIndex(end))[train]))
            if (!have.has(o.sid + "/" + o.oid) && o.days.some(d => !covered.has(d))) { have.add(o.sid + "/" + o.oid); orders.push(o); }
        } catch (e) {}
      }
    }

    const names = new Map(STATIONS.stations.map(s => [s[0], s[1]]));
    const variants = await Promise.all(orders.map(async o => ({ sid: o.sid, carrier: o.carrier, st: (await route(o)).map(s => [names.get(s[0]) || String(s[0])].concat(s.slice(1))), dm: TC.packDays(o.days, from) })));
    const hol = [...new Set([from, to].flatMap(d => [...holidays(+d.slice(0, 4))]))].filter(d => d >= from && d <= to && ![0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay())).sort();
    return json({ ok: true, file: { n: train, range: [from, to], holidays: hol, variants: variants.filter(v => v.st.length) } }, 200, 3600);
  } catch (e) {
    return json({ ok: false, error: String(e && e.message || e) }, 502);
  }
}

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "nie JSON" }, 400); }
  const token = String(b.token || "");
  if (!env.USER_PROFILES || !/^[A-Z0-9]{16}$/.test(token) || !(await env.USER_PROFILES.get(token))) return json({ ok: false, error: "brak dostępu" }, 403);
  let list = await readReminders(env);
  if (b.action === "set" || b.action === "del") {
    const r = { token, train: String(b.train || "").replace(/\D/g, "").slice(0, 6), station: String(b.station || "").slice(0, 60), dep: String(b.dep || "").slice(0, 5) };
    list = list.filter(x => !(x.token === token && x.train === r.train && x.station === r.station && x.dep === r.dep));   // jedno przypomnienie na pociąg
    if (b.action === "set") {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.when || "") || !r.train || !r.station) return json({ ok: false, error: "parametry" }, 400);
      list = list.concat(Object.assign(r, { when: b.when })).slice(-200);
    }
    await writeReminders(env, list);
  }
  return json({ ok: true, reminders: list.filter(x => x.token === token).map(({ train, station, dep, when }) => ({ train, station, dep, when })) });
}
