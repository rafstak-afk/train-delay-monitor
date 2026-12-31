import { platformOn, busFlag } from "../_bus.js";

const PLK_BASE = "https://pdp-api.plk-sa.pl/api/v1";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function todayWarsaw() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
}

// Dane wolnozmienne (trasa, utrudnienia) cache'ujemy na brzegu Cloudflare
// (cf.cacheTtl, jak trasy w departures.js) — push-tick pyta o każdy pociąg
// co 5 min, a na żywo zmienia się tylko /operations.
const ROUTE_CACHE_TTL = 21600;
const DISRUPTIONS_CACHE_TTL = 600;

async function plkGet(path, apiKey, cacheTtl = 0) {
  // PLK potrafi nie odpowiadać wcale — bez limitu strona „czekała na dane” bez końca
  let res;
  try {
    res = await fetch(PLK_BASE + path, {
      headers: {
        "X-API-Key": apiKey,
        "Accept": "application/json"
      },
      signal: AbortSignal.timeout(12000),
      ...(cacheTtl ? { cf: { cacheTtlByStatus: { "200-299": cacheTtl, "300-599": -1 }, cacheEverything: true } } : {})
    });
  } catch (e) {
    const err = new Error(e && e.name === "TimeoutError" ? "PLK nie odpowiada (12 s)" : "PLK niedostępny");
    err.plkDown = true; throw err;
  }

  if (!res.ok) {
    const err = new Error(`PLK HTTP ${res.status}`);
    if (res.status >= 500 || res.status === 429) err.plkDown = true;
    throw err;
  }

  return res.json();
}

const STATIONS_DICTIONARY_CACHE_TTL = 86400;

// Trasa z /schedules/route/... niesie tylko stationId dla wielu stacji
// (bez nazwy) — bez słownika "ostatnio zaliczona stacja" pokazywałaby
// nieczytelne "Stacja 273" zamiast prawdziwej nazwy.
async function getStationNameMap(apiKey) {
  const url = `${PLK_BASE}/dictionaries/stations?pageSize=20000`;
  const cache = caches.default;
  const cacheKey = new Request("https://cache.local/" + btoa(url), { method: "GET" });

  try {
    const cached = await cache.match(cacheKey);
    const data = cached ? await cached.json() : await plkGet("/dictionaries/stations?pageSize=20000", apiKey);

    if (!cached) {
      await cache.put(cacheKey, new Response(JSON.stringify(data), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${STATIONS_DICTIONARY_CACHE_TTL}`
        }
      }));
    }

    const list = Array.isArray(data) ? data : (data?.stations || data?.items || data?.results || data?.data || []);
    const map = new Map();

    for (const item of list) {
      const id = item.id || item.stationId || item.stopPointId;
      const name = item.name || item.stationName || item.stopPointName;
      if (id && name) map.set(String(id), name);
    }

    return map;
  } catch (_) {
    // Brak nazw stacji nie powinien wywracać całej odpowiedzi.
    return new Map();
  }
}

function stationKey(station) {
  const id = station?.stationId ?? station?.stopId ?? station?.id;
  return id == null ? "" : String(id);
}

function stationDisplayName(station, stationNames) {
  const key = stationKey(station);

  return (
    station?.stationName ||
    station?.name ||
    station?.station ||
    (key && stationNames?.get(key)) ||
    (key ? `Stacja ${key}` : "")
  );
}

function shortTime(value) {
  if (!value) return "";
  const match = String(value).match(/(\d{2}:\d{2})/);
  return match ? match[1] : "";
}

function minutesFromTime(time) {
  const match = String(time || "").match(/(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function buildStops(routeStations, opStations, stationNames, date) {
  const opByStation = new Map();
  for (const op of opStations) {
    const key = stationKey(op);
    if (key) opByStation.set(key, op);
  }

  return routeStations.map(station => {
    const op = opByStation.get(stationKey(station)) || null;

    // op może istnieć w odpowiedzi PLK nawet dla stacji, przez którą
    // pociąg jeszcze nie przejechał (czysto planowy wpis, czasem nawet
    // z "actual"/"estimated" polami zawierającymi prognozę dla stacji
    // odległych o wiele godzin) — jedynym wiarygodnym sygnałem
    // faktycznego przejazdu jest isConfirmed===true.
    const isConfirmed = op?.isConfirmed === true;

    // Stacja pośrednia z postojem ma OSOBNO planowy przyjazd i odjazd
    // (np. kilkuminutowy postój) — liczymy je niezależnie zamiast
    // zlewać w jedno pole, jak wcześniej.
    const plannedArrivalRaw = station.plannedArrival || station.arrivalTime || "";
    const plannedDepartureRaw = station.plannedDeparture || station.departureTime || "";
    const actualArrivalRaw = op?.actualArrival || op?.estimatedArrival || "";
    const actualDepartureRaw = op?.actualDeparture || op?.estimatedDeparture || "";

    // Opóźnienie liczymy tylko dla potwierdzonych stacji — inaczej
    // prognoza PLK dla nieodwiedzonej jeszcze stacji (np. stacji
    // końcowej całej trasy) potrafi pokazać nieprawdziwe opóźnienie na
    // stacji, której pociąg jeszcze nawet nie dotknął.
    function stopDelay(plannedRaw, actualRaw, explicitDelay) {
      if (!isConfirmed || !plannedRaw) return null;
      if (typeof explicitDelay === "number") return explicitDelay;
      const p = minutesFromTime(plannedRaw);
      const a = minutesFromTime(actualRaw);
      return p !== null && a !== null ? Math.max(0, a - p) : 0;
    }

    const arrivalDelay = stopDelay(plannedArrivalRaw, actualArrivalRaw, op?.arrivalDelayMinutes);
    const departureDelay = stopDelay(plannedDepartureRaw, actualDepartureRaw, op?.departureDelayMinutes);

    // Prognoza PLK dla stacji, przez którą pociąg jeszcze nie przejechał.
    // Osobne pola (forecast*), żeby nigdy nie mieszały się z danymi
    // potwierdzonymi — to one liczą opóźnienie całego pociągu. Prognoza
    // istnieje tylko, gdy PLK faktycznie podał czas lub opóźnienie.
    function forecast(plannedRaw, actualRaw, explicitDelay) {
      if (isConfirmed || !op || !plannedRaw) return { time: "", delay: null };
      const hasExplicit = typeof explicitDelay === "number";
      if (!hasExplicit && !actualRaw) return { time: "", delay: null };
      let delay;
      if (hasExplicit) {
        delay = explicitDelay;
      } else {
        const p = minutesFromTime(plannedRaw);
        const a = minutesFromTime(actualRaw);
        delay = p !== null && a !== null ? Math.max(0, a - p) : 0;
      }
      let time = shortTime(actualRaw);
      if (!time) {
        const p = minutesFromTime(plannedRaw);
        if (p !== null) {
          const t = (p + delay) % 1440;
          time = String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
        }
      }
      return { time, delay };
    }
    const fArr = forecast(plannedArrivalRaw, actualArrivalRaw, op?.arrivalDelayMinutes);
    const fDep = forecast(plannedDepartureRaw, actualDepartureRaw, op?.departureDelayMinutes);

    // Zachowane dla wstecznej zgodności z istniejącymi widokami: jedno
    // pole "czasu" stacji, priorytet dla odjazdu, z fallbackiem na
    // przyjazd dla stacji końcowej (brak odjazdu).
    const plannedTime = plannedDepartureRaw || plannedArrivalRaw;
    const actualTime = isConfirmed ? (actualDepartureRaw || actualArrivalRaw) : "";
    const delay = departureDelay ?? arrivalDelay ?? 0;

    return {
      stationName: stationDisplayName(station, stationNames),
      plannedTime: shortTime(plannedTime) || "--:--",
      scheduledTime: shortTime(plannedTime) || "--:--",
      actualTime: isConfirmed ? shortTime(actualTime) : "",
      status: isConfirmed ? "confirmed" : "upcoming",
      delay,
      plannedArrival: plannedArrivalRaw ? shortTime(plannedArrivalRaw) : "",
      actualArrival: (isConfirmed && plannedArrivalRaw) ? shortTime(actualArrivalRaw || plannedArrivalRaw) : "",
      arrivalDelay,
      plannedDeparture: plannedDepartureRaw ? shortTime(plannedDepartureRaw) : "",
      actualDeparture: (isConfirmed && plannedDepartureRaw) ? shortTime(actualDepartureRaw || plannedDepartureRaw) : "",
      departureDelay,
      depReal: !!(isConfirmed && op?.actualDeparture),   // TODO 141: PLK podał rzeczywisty odjazd (nie szacunek)
      forecastArrival: fArr.time,
      forecastArrivalDelay: fArr.delay,
      forecastDeparture: fDep.time,
      forecastDepartureDelay: fDep.delay,
      platform: platformOn(station, true, date) || platformOn(station, false, date) || "-",
      ...(busFlag(station, date) ? { bus: busFlag(station, date) } : {}),   // TODO 171: 1 = przyjazd, 2 = odjazd autobusem zastępczym
      track: station.departureTrack || station.arrivalTrack || "-",
      ...(op ? {} : { _noOp: true })
    };
  });
}
// 19.12 (Ex 43016 Praha → Kraków): PLK ma dane ruchu tylko od granicy. Stacje na początku/końcu trasy bez żadnego wpisu
// w operacjach = poza siecią PLK (za granicą) → noOps: true. Front pisze wtedy „za granicą”, a nie „BRAK INFO Z API” / „jeszcze nie wyjechał”.
function markNoOps(stops, opCount) {
  let a = 0, b = stops.length - 1;
  if (opCount > 0) { while (a < stops.length && stops[a]._noOp) stops[a++].noOps = true; while (b > a && stops[b]._noOp) stops[b--].noOps = true; }
  for (const s of stops) delete s._noOp;
  return stops;
}

// TODO 141 (1.12, zgoda autora; notatka a1imjw): postój „zjada” opóźnienie. PLK w API przenosi bieżące opóźnienie na odjazd
// i dalsze stacje bez uwzględnienia dłuższego postoju (S8 40450: Bytom przyjazd +2, postój 5 min, odjazd punktualnie 5:44 —
// u nas „(05:46) +2” aż do Katowic, Portal Pasażera pokazywał 0). Od ostatniej potwierdzonej stacji: odjazd ze stacji z postojem
// = max(plan, przyjazd + 1 min).
// 1.12 POPRAWKA (notatka 23b36m): pierwsza wersja obcinała prognozy PLK do opóźnienia z ostatniej potwierdzonej stacji —
// Os 40613 utknął za Sosnowcem, PLK prognozował +27, a my pokazywaliśmy +4. Teraz zmieniamy TYLKO to, co PLK przeniósł bez
// uwzględnienia postoju: na stacji z postojem > 1 min, gdy prognoza odjazdu = prognoza przyjazdu (czyste przeniesienie), odjazd
// = max(plan, przyjazd + 1 min), a o „zjedzone” minuty pomniejszamy dalsze prognozy PLK. Wzrost opóźnienia w prognozie PLK
// zostaje w całości. Nigdy nie dokładamy opóźnienia i nie tworzymy prognozy, gdy PLK jej nie ma.
function absorbDwell(stops) {
  let li = -1;
  for (let i = stops.length - 1; i >= 0; i--) if (stops[i].status === "confirmed") { li = i; break; }
  if (li < 0) return;
  const mm = (t) => minutesFromTime(t);
  const fmt = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
  const dwellOf = (s) => { const a = mm(s.plannedArrival), d = mm(s.plannedDeparture); return a == null || d == null ? 0 : ((d - a) + 1440) % 1440; };
  const absorb = (arrD, s) => Math.max(0, arrD - Math.max(0, dwellOf(s) - 1));
  const L = stops[li];
  let cut = 0;
  if (L.plannedDeparture && !L.depReal && typeof L.departureDelay === "number" && typeof L.arrivalDelay === "number" && L.departureDelay === L.arrivalDelay && dwellOf(L) > 1) {
    const dep = absorb(L.arrivalDelay, L);
    if (dep < L.departureDelay) { cut = L.departureDelay - dep; L.departureDelay = dep; L.actualDeparture = fmt(mm(L.plannedDeparture) + dep); L.depAbsorbed = true; }
  }
  for (let k = li + 1; k < stops.length; k++) {
    const s = stops[k];
    if (cut > 0 && typeof s.forecastArrivalDelay === "number" && s.plannedArrival) { s.forecastArrivalDelay = Math.max(0, s.forecastArrivalDelay - cut); s.forecastArrival = fmt(mm(s.plannedArrival) + s.forecastArrivalDelay); s.absorbed = true; }
    if (cut > 0 && typeof s.forecastDepartureDelay === "number" && s.plannedDeparture) { s.forecastDepartureDelay = Math.max(0, s.forecastDepartureDelay - cut); s.forecastDeparture = fmt(mm(s.plannedDeparture) + s.forecastDepartureDelay); s.absorbed = true; }
    if (typeof s.forecastArrivalDelay === "number" && typeof s.forecastDepartureDelay === "number" && s.forecastDepartureDelay === s.forecastArrivalDelay && dwellOf(s) > 1 && s.plannedDeparture) {
      const d2 = absorb(s.forecastArrivalDelay, s);
      if (d2 < s.forecastDepartureDelay) { cut += s.forecastDepartureDelay - d2; s.forecastDepartureDelay = d2; s.forecastDeparture = fmt(mm(s.plannedDeparture) + d2); s.absorbed = true; }
    }
  }
}

function lastConfirmed(stops) {
  for (let i = stops.length - 1; i >= 0; i--) {
    if (stops[i].status === "confirmed" && stops[i].actualTime) {
      return { station: stops[i].stationName, time: stops[i].actualTime, delay: stops[i].delay || 0 };
    }
  }
  return null;
}

function normalizeStationText(value) {
  return String(value || "").trim().toLowerCase();
}

const SCHEDULES_CACHE_TTL = 21600;
function normTrainNo(v) { const s = String(v ?? "").trim(); return s ? s.replace(/^0+(?=\d)/, "") : ""; }
function routeHasTrain(r, want) {
  return [r.nationalNumber, r.trainNumber, r.commercialTrainNumber, ...(Array.isArray(r.stations) ? r.stations.flatMap(s => [s.arrivalTrainNumber, s.departureTrainNumber]) : [])]
    .some(v => normTrainNo(v) === want);
}
// Inny kurs tego samego pociągu z danymi o ruchu (najwyżej 2 stacje × 1 rozkład + 2 próby ruchu).
// unsure.v = true: nie dało się sprawdzić (odmowa albo błąd PLK inny niż 404) — wtedy brak ruchu nie znaczy „odwołany” (TODO 306).
async function findAltCourse(route, { trainNum, trainOrderId, scheduleId, orderId, operatingDate, boardId, toOut, unsure = {} }, apiKey, dbg = []) {
  const sts = Array.isArray(route.stations) ? route.stations : [];
  // najpierw stacja, z której otwarto pociąg (tam tablica pokazuje oba kursy — 37100 SPODEK, Tarnowskie Góry), potem krańcowe
  const ids = [...new Set([boardId, sts[0] && sts[0].stationId, sts[sts.length - 1] && sts[sts.length - 1].stationId].filter(Boolean).map(String))].slice(0, 2);
  const want = normTrainNo(trainNum), seen = new Set([String(orderId)]);
  let tries = 0;
  for (const sid of ids) {
    let data = null;
    try { data = await plkGet(`/schedules?dateFrom=${operatingDate}&dateTo=${operatingDate}&stations=${encodeURIComponent(sid)}`, apiKey, 300); /* świeży rozkład (5 min): PLK dodaje kursy w ciągu dnia (37100 SPODEK 13.11) */ } catch (e) { unsure.v = true; dbg.push(sid + ":err " + String(e && e.message || e).slice(0, 30)); continue; }
    const routes = Array.isArray(data && data.routes) ? data.routes : [];
    // trainOrderId z linku bywa błędny (= orderId); prawdziwy bierzemy z tego samego rozkładu stacji (wpis z naszym orderId)
    const toIds = new Set([trainOrderId, ...routes.filter(r => String(r.orderId) === String(orderId)).map(r => r.trainOrderId)].filter(Boolean).map(String));
    if (toOut) for (const t of toIds) toOut.add(t);
    const cands = routes.filter(r => r.orderId && !seen.has(String(r.orderId)) && ((r.trainOrderId && toIds.has(String(r.trainOrderId))) || (want && routeHasTrain(r, want))));
    dbg.push(sid + ":routes " + routes.length + " self " + routes.some(r => String(r.orderId) === String(orderId)) + " to " + [...toIds].join("/") + " cands " + cands.map(r => r.orderId).join("/"));
    for (const r of cands) {
      seen.add(String(r.orderId));
      if (++tries > 2) return null;
      const sch = r.scheduleId || scheduleId;
      try {
        const ops = await plkGet(`/operations/train/${encodeURIComponent(sch)}/${encodeURIComponent(r.orderId)}/${encodeURIComponent(operatingDate)}`, apiKey);
        if (ops) return { scheduleId: String(sch), orderId: String(r.orderId), operationData: ops };
      } catch (e) { if (!/404/.test(String(e && e.message || e))) unsure.v = true; dbg.push(r.orderId + ":" + String(e && e.message || e).slice(0, 30)); }
    }
  }
  return null;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const trainNum = url.searchParams.get("train") || "";
  let scheduleId = url.searchParams.get("scheduleId") || "";
  let orderId = url.searchParams.get("orderId") || "";
  let altFrom = null;
  const trainOrderId = url.searchParams.get("trainOrderId") || "";

  const operatingDate =
    url.searchParams.get("operatingDate") ||
    url.searchParams.get("date") ||
    todayWarsaw();

  const apiKey = env.PLK_API_KEY || env.PDP_API_KEY || "";

  if (!scheduleId || !orderId) {
    return json({
      error: "Brak parametru scheduleId/orderId. Wymagany jest kurs wybrany z tablicy odjazdów.",
      route: []
    }, 400);
  }

  if (!apiKey) {
    return json({ error: "Brak klucza PLK_API_KEY/PDP_API_KEY", route: [] }, 500);
  }

  let opsError = null;
  const altDbg = [], unsure = {};
  const startedAt = Date.now();
  // 30.11 (TODO 138 etap 0): ruch pociągu (/operations) z pamięci brzegowej, gdy młodszy niż 60 s — wspólnie dla wszystkich
  // (planer odświeżający listę co minutę, Moje pociągi, push-tick). PLK najwyżej 1 zapytanie na kurs na minutę w danym centrum
  // Cloudflare. Ten sam klucz co zapas na wypadek 429 niżej (opsCacheKey); dane z pamięci nie odnawiają znacznika czasu.
  const FRESH_OPS_MS = 60000;
  let opsFromCache = false;
  const opsKey0 = new Request(new URL(`/__cache/ops/${encodeURIComponent(scheduleId)}/${encodeURIComponent(orderId)}/${encodeURIComponent(operatingDate)}`, request.url).toString());
  async function opsFetch() {
    if (operatingDate === todayWarsaw()) {
      try {
        const hit = await caches.default.match(opsKey0);
        if (hit) { const w = await hit.json(); if (w && w.d && Date.now() - w.at < FRESH_OPS_MS) { opsFromCache = true; return w.d; } }
      } catch (e) {}
    }
    return plkGet(`/operations/train/${encodeURIComponent(scheduleId)}/${encodeURIComponent(orderId)}/${encodeURIComponent(operatingDate)}`, apiKey);
  }
  try {
    let [routeData, operationData, stationNames] = await Promise.all([
      plkGet(
        `/schedules/route/${encodeURIComponent(scheduleId)}/${encodeURIComponent(orderId)}`,
        apiKey,
        ROUTE_CACHE_TTL
      ),
      opsFetch().catch((e) => { opsError = String((e && e.message) || e); return null; }),
      getStationNameMap(apiKey)
    ]);

    let route = routeData?.route || routeData || {};
    // TODO 155 (8.12): tablice zapasowe zawsze lite — bez dociągania do 30 tras, których tu nie używamy (8.12 6:47: 171 odmów PLK); noalt=1 — pociąg odjeżdża dopiero za > 90 min, brak ruchu jest normalny
    if (!operationData && /404/.test(String(opsError || "")) && operatingDate === todayWarsaw() && url.searchParams.get("noalt") !== "1") {
      const stP = url.searchParams.get("station") || url.searchParams.get("altStation") || "", stIdP = url.searchParams.get("stationId") || "";
      let boardId = stIdP;
      if (!boardId && stP && stationNames) { const low = stP.toLowerCase(); for (const s of (Array.isArray(route.stations) ? route.stations : [])) { const nm = stationNames.get(String(s.stationId)) || stationNames.get(Number(s.stationId)) || ""; if (String(nm).toLowerCase() === low) { boardId = s.stationId; break; } } }
      const toOut = new Set();
      let alt = await findAltCourse(route, { trainNum, trainOrderId, scheduleId, orderId, operatingDate, boardId, toOut, unsure }, apiKey, altDbg).catch(e => { altDbg.push("x " + String(e && e.message || e).slice(0, 40)); return null; });
      // Ostatnia próba: tablica stacji (ta sama, którą widzi użytkownik; PLK potrafi trzymać kurs pod innym ID stacji —
      // 37100/37101 SPODEK w Tarnowskich Górach 13.11). Dopasowanie po trainOrderId; tablica jest w pamięci podręcznej.
      // TODO 306: także po numerze pociągu — zapisany numer zlecenia bywa spoza dzisiejszego rozkładu i wtedy toOut jest puste.
      // Dopiero od 60 min przed startem z początku trasy (wcześniej brak ruchu jest normalny) — oszczędza zapytania PLK.
      const dep0 = /^(\d{1,2}):(\d{2})/.exec(String((route.stations || []).map(s => s.departureTime).find(Boolean) || "").replace(/^.*T/, ""));
      const nowHM = new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).split(":");
      const due = !dep0 || (+nowHM[0]) * 60 + (+nowHM[1]) >= (+dep0[1]) * 60 + (+dep0[2]) - 60;
      if (!alt && due && stP && (toOut.size || trainNum)) {
        try {
          const dq = new URLSearchParams({ station: stP, date: operatingDate, time: "00:00", limit: "300", lite: "1" });
          const dj = await (await fetch(new URL("/api/departures?" + dq.toString(), request.url))).json();
          const row = (Array.isArray(dj.departures) ? dj.departures : []).find(d => d.orderId && String(d.orderId) !== String(orderId) && (toOut.has(String(d.trainOrderId)) || (trainNum && normTrainNo(d.train || d.trainNumber) === normTrainNo(trainNum))));
          altDbg.push("board " + (row ? row.orderId : "-"));
          if (row) {
            const sch = String(row.scheduleId || scheduleId);
            const ops = await plkGet(`/operations/train/${encodeURIComponent(sch)}/${encodeURIComponent(row.orderId)}/${encodeURIComponent(operatingDate)}`, apiKey).catch(e => { if (!/404/.test(String(e && e.message || e))) unsure.v = true; altDbg.push("board ops " + String(e && e.message || e).slice(0, 30)); return null; });
            if (ops) alt = { scheduleId: sch, orderId: String(row.orderId), operationData: ops };
            else if (/^[PC]$/i.test(String(row.status || ""))) unsure.v = true;   // tablica: pociąg w ruchu albo dojechał
          }
        } catch (e) { altDbg.push("board x " + String(e && e.message || e).slice(0, 30)); }
      }
      if (alt) {
        altFrom = orderId; scheduleId = alt.scheduleId; orderId = alt.orderId; operationData = alt.operationData; opsError = null;
        try { const rd = await plkGet(`/schedules/route/${encodeURIComponent(scheduleId)}/${encodeURIComponent(orderId)}`, apiKey, ROUTE_CACHE_TTL); route = rd?.route || rd || route; } catch (e) {}
      }
    }
    // TODO 59 (20.11): PLK odpowiada 429 przy małym ruchu — (1) ostatnie dobre dane tego kursu z pamięci podręcznej (do 1 h),
    // (2) gdy ich brak — wiersz z tablicy stacji, z której otwarto stronę (tablica bywa w pamięci podręcznej i działa)
    let fallback = null, opsStale = null, boardStation = null;
    const opsCacheKey = new Request(new URL(`/__cache/ops/${encodeURIComponent(scheduleId)}/${encodeURIComponent(orderId)}/${encodeURIComponent(operatingDate)}`, request.url).toString());
    const plkTrouble = !operationData && /429|nie odpowiada|niedostępny|HTTP 5\d\d/.test(String(opsError || ""));
    // TODO 399 (31.12, OsP 40309: 13:13 „jedzie”, 13:14 wszystko „bez potwierdzenia”): PLK potrafi w kolejnej odpowiedzi nie podać
    // żadnego potwierdzenia (404 albo pusta lista). Potwierdzony przejazd się nie cofa — bierzemy ostatnie dane z pamięci (do 1 h).
    const confirmedCount = d => { const st = ((d && d.operation) || d || {}).stations; return Array.isArray(st) ? st.filter(s => s && s.isConfirmed === true).length : 0; };
    let kept = null;   // zapamiętane dane z potwierdzeniami, gdy świeża odpowiedź nie ma żadnego
    try {
      if (operatingDate === todayWarsaw() && !opsFromCache && !plkTrouble && !confirmedCount(operationData)) {
        const hit = await caches.default.match(opsCacheKey);
        const w = hit ? await hit.json() : null;
        if (w && w.d && confirmedCount(w.d)) kept = w;
      }
      if (kept && url.searchParams.get("keep") === "1") {   // na razie profil autora
        operationData = kept.d; opsStale = Math.round((Date.now() - kept.at) / 1000); fallback = "kept";
      } else if (operationData && operatingDate === todayWarsaw() && !opsFromCache) {
        if (!kept) {   // pustą odpowiedzią nie nadpisujemy dobrej
          const put = caches.default.put(opsCacheKey, new Response(JSON.stringify({ at: Date.now(), d: operationData }), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=3600" } }));
          if (context.waitUntil) context.waitUntil(put); else await put;
        }
      } else if (plkTrouble) {
        const hit = await caches.default.match(opsCacheKey);
        if (hit) { const w = await hit.json(); if (w && w.d) { operationData = w.d; opsStale = Math.round((Date.now() - w.at) / 1000); fallback = "stale"; } }
      }
    } catch (e) {}
    const operation = operationData?.operation || operationData || {};

    // Przyczyna opóźnienia/odwołania z PLK (np. "Awaria taboru"), dociągana
    // po stacjach CAŁEJ trasy — w odróżnieniu od tablicy (jedna stacja) tu
    // znamy pełną trasę, więc łapiemy też przyczynę powstałą wcześniej,
    // zanim pociąg dotarł do oglądanej właśnie stacji.
    const routeStationIds = [...new Set(
      (Array.isArray(route.stations) ? route.stations : [])
        .map(s => s.stationId)
        .filter(Boolean)
    )];

    let disruptionsRaw = null;
    if (routeStationIds.length) {
      try {
        disruptionsRaw = await plkGet(
          `/disruptions?dateFrom=${encodeURIComponent(operatingDate)}&dateTo=${encodeURIComponent(operatingDate)}&stations=${routeStationIds.join(",")}`,
          apiKey,
          DISRUPTIONS_CACHE_TTL
        );
      } catch (e) {
        disruptionsRaw = null;
      }
    }

    const routeStations = Array.isArray(route.stations) ? route.stations : [];
    const opStations = Array.isArray(operation.stations) ? operation.stations : [];

    const stops = markNoOps(buildStops(routeStations, opStations, stationNames, operatingDate), opStations.length);
    // TODO 244 (15.12, decyzja autora „C”): wyłączone — surowa prognoza PLK. S82 40213: 9 min postoju w Bytomiu „zjadło” +5,
    // a pociąg odjechał z +5 (mijanka, nie zapas). Funkcja zostaje; włączenie z powrotem = odkomentować linię niżej.
    // try { absorbDwell(stops); } catch (e) {}   // TODO 141
    // (2) tablica stacji: potwierdzenie albo prognoza tylko dla stacji, z której otwarto stronę
    let boardDelay = null;
    const stBoard = url.searchParams.get("station") || "";
    if (plkTrouble && !fallback && stBoard && operatingDate === todayWarsaw()) {
      try {
        const nowW = new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
        const [hh, mm] = nowW.split(":").map(Number), t0 = Math.max(0, Math.floor((hh * 60 + mm - 120) / 10) * 10);   // co 10 min — wspólna pamięć podręczna tablicy
        const dq = new URLSearchParams({ station: stBoard, date: operatingDate, time: String(Math.floor(t0 / 60)).padStart(2, "0") + ":" + String(t0 % 60).padStart(2, "0"), limit: "80", lite: "1" });
        const dr = await fetch(new URL("/api/departures?" + dq.toString(), request.url));
        const dj = dr.ok ? await dr.json() : null;
        const row = (dj && Array.isArray(dj.departures) ? dj.departures : []).find(d => String(d.orderId) === String(orderId) || (trainOrderId && String(d.trainOrderId) === String(trainOrderId)) || (trainNum && String(d.train) === String(trainNum)));
        const si = row ? stops.findIndex(s => normalizeStationText(s.stationName) === normalizeStationText(stBoard)) : -1;
        if (row && si >= 0) {
          const s = stops[si], dl = Number(row.delay) || 0;
          if (row.lastConfirmedStation && normalizeStationText(row.lastConfirmedStation) === normalizeStationText(stBoard)) {
            Object.assign(s, { status: "confirmed", actualTime: row.time || s.plannedTime, actualDeparture: row.time || "", actualArrival: row.arrivalTime || "", delay: dl, departureDelay: dl, arrivalDelay: row.arrivalDelay ?? null });
          } else if (dl > 0) {
            Object.assign(s, { forecastDeparture: row.time || "", forecastDepartureDelay: dl, forecastArrival: row.arrivalTime || "", forecastArrivalDelay: row.arrivalDelay ?? dl });
          }
          boardDelay = dl; fallback = "board"; boardStation = s.stationName;
        }
      } catch (e) {}
    }
    const confirmed = lastConfirmed(stops);

    // Opóźnienie liczymy WYŁĄCZNIE z potwierdzonych danych, nigdy z
    // nieodwiedzonych jeszcze stacji. PLK potrafi dla stacji z dalekiej
    // przyszłości (np. stacji końcowej całej trasy) wstawić "actual"
    // różniące się od planu mimo status:"upcoming" — to prognoza, nie
    // fakt. Wcześniej liczyliśmy max(delay) po WSZYSTKICH stacjach, co
    // pokazywało np. "+8 min w Katowicach" mimo że pociąg był jeszcze
    // przed Krakowem i Katowic w ogóle nie dotknął — ten "+8" pochodził
    // z prognozy dla stacji końcowej (Szczecin), 7 godzin później.
    const stationParam = url.searchParams.get("station") || "";

    const targetStop = stationParam
      ? stops.find(s => normalizeStationText(s.stationName) === normalizeStationText(stationParam))
      : null;

    const lastStop = stops[stops.length - 1];
    const journeyDone = !!lastStop && lastStop.status === "confirmed";

    // Gdy pociąg już DOJECHAŁ do stacji końcowej całej trasy, liczy się
    // wynik końcowy — nie stan sprzed kilkudziesięciu minut na stacji
    // pośredniej, którą monitorujemy. Bez tego rozróżnienia zakończony
    // kurs z opóźnieniem 2 min na stacji pośredniej, ale 0 min na mecie,
    // pokazywał "+2 min" mimo że PLK na stacji końcowej pokazuje 0.
    const currentDelay = journeyDone
      ? lastStop.delay
      : (targetStop && targetStop.status === "confirmed" ? targetStop.delay : (confirmed?.delay || (boardDelay != null ? boardDelay : 0)));

    // Kody statusu PLK: C = zrealizowany/zakończony, Z = zakończony.
    // Bez tego pola front-end (moje-pociagi) domyślał się "true" dla
    // KAŻDEGO pociągu, dla którego to pole nie istniało w odpowiedzi —
    // czyli pokazywał "pociąg skończył bieg" nawet dla kursów, które
    // jeszcze się nie zaczęły. Dodatkowo wymagamy potwierdzenia OSTATNIEJ
    // stacji trasy — sam trainStatus C/Z bywał niespójny między
    // endpointami PLK (widziany dla pociągów jeszcze w trasie).
    const isFinished =
      (operation.trainStatus === "C" || operation.trainStatus === "Z") && journeyDone;

    const disruptionDict = disruptionsRaw?.disruptionTypes || {};
    const isDisruptionCode = v => /^utr_\d+$/.test(String(v || ""));
    const resolveDisruptionMessage = d => {
      if (d.message && !isDisruptionCode(d.message)) return d.message;
      const code = isDisruptionCode(d.message) ? d.message : d.disruptionTypeCode;
      return (code && disruptionDict[code]) || d.message || "";
    };

    // Ten sam powód (np. "Ograniczenie prędkości pociągu") potrafi być
    // zgłoszony osobno dla kilku stacji na długiej trasie tego samego
    // pociągu — grupujemy po treści, zamiast powtarzać tę samą linijkę
    // kilka razy z inną tylko stacją.
    const disruptionGroups = new Map();

    for (const d of (disruptionsRaw?.disruptions || [])) {
      for (const ar of (d.affectedRoutes || [])) {
        if (Number(ar.orderId) !== Number(orderId)) continue;
        if (ar.operatingDate && String(ar.operatingDate).slice(0, 10) !== operatingDate) continue;

        const text = resolveDisruptionMessage(d);
        if (!text) continue;

        const stName = stationNames.get(String(ar.stationId)) || "";
        if (!disruptionGroups.has(text)) disruptionGroups.set(text, new Set());
        if (stName) disruptionGroups.get(text).add(stName);
      }
    }

    const disruptions = [...disruptionGroups.entries()].map(([message, stations]) => ({
      message,
      stations: [...stations]
    }));

    return json({
      train: trainNum,
      scheduleId,
      orderId,
      trainOrderId,
      operatingDate,
      category: route.commercialCategorySymbol || "",
      name: route.name || "",
      trainName: route.name || "",
      trainNumber: route.nationalNumber || trainNum,
      carrier: route.carrierCode || "",
      delay: currentDelay,
      totalDelay: currentDelay,
      // diagnostyka: czy przyszła część „ruch pociągu” z PLK, ile stacji potwierdził, kiedy PLK wygenerował dane
      diag: {
        operatingDate,
        opsOk: !!operationData,
        opsError,
        fallback: fallback || undefined, opsStale: opsStale ?? undefined, boardStation: boardStation || undefined,
        opsCached: opsFromCache || undefined,   // TODO 138 etap 0: ruch z pamięci (< 60 s), bez zapytania do PLK
        altUnsure: (!operationData && unsure.v) || undefined,   // TODO 306: nie zgadujemy odwołania (guard-core likelyCancelled)
        altFrom, altDbg: altDbg.length ? altDbg : undefined,
        opsStations: opStations.length,
        opsGeneratedAt: (operationData && operationData.generatedAt) || null,
        routeStations: routeStations.length,
        confirmed: stops.filter(x => x.status === "confirmed").length,
        ms: Date.now() - startedAt,
        at: new Date().toISOString()
      },
      status: operation.trainStatus || "",
      isFinished,
      lastConfirmedStation: confirmed?.station || "",
      lastConfirmedTime: confirmed?.time || "",
      route: stops,
      connections: Array.isArray(route.connections) ? route.connections : [],
      disruptions,
      // Pełny słownik typów utrudnień PLK (kod → polski tekst) — tylko na
      // żądanie (?withDisruptionTypes=1), do budowy tłumaczeń w i18n/*.json.
      ...(url.searchParams.get("withDisruptionTypes") === "1" ? { disruptionTypes: disruptionDict } : {})
    });
  } catch (err) {
    return json({ error: err.message, plkDown: !!err.plkDown, route: [] }, 502);
  }
}
