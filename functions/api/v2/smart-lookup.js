const BASE = "https://pdp-api.plk-sa.pl/api/v1";

const CORS_JSON = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: CORS_JSON });
}

function getApiKey(context) {
  return context.env.PLK_API_KEY || context.env.PDP_API_KEY || "";
}

function todayIso() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
}

// Wyszukanie stacji i rozkład stacji na dany dzień to dane wolnozmienne —
// cache na brzegu Cloudflare. Data jest w URL rozkładu, więc każdy dzień
// (także weekend/święto z innym rozkładem) ma osobny wpis.
const STATION_SEARCH_CACHE_TTL = 86400;
const SCHEDULES_CACHE_TTL = 21600;
// TODO 306 (22.12): fresh=1 — rozkład najwyżej sprzed 5 min. PLK potrafi w ciągu dnia dać pociągowi nowy numer zlecenia
// (40623 21.12: 887099925 → 932554478), a kopia sprzed kilku godzin dalej podawała stary.
const FRESH_CACHE_TTL = 300;

async function plkFetch(path, key, cacheTtl = 0) {
  try {
    const res = await fetch(BASE + path, {
      headers: { "X-API-Key": key, "Accept": "application/json, text/plain, */*" },
      ...(cacheTtl ? { cf: { cacheTtlByStatus: { "200-299": cacheTtl, "300-599": -1 }, cacheEverything: true } } : {})
    });
    if (!res.ok) return { _error: true, status: res.status };
    return await res.json();
  } catch (err) {
    return { _error: true, message: err.message };
  }
}

function normalizeTrainNumber(value) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  return s.replace(/^0+(?=\d)/, "");
}

function routeMatchesTrain(route, wantedNormalized) {
  const candidates = [
    route.nationalNumber,
    route.trainNumber,
    route.commercialTrainNumber,
    ...(Array.isArray(route.stations)
      ? route.stations.flatMap(s => [s.arrivalTrainNumber, s.departureTrainNumber])
      : [])
  ];

  return candidates.some(v => normalizeTrainNumber(v) === wantedNormalized);
}

async function resolveStationId(stationName, key) {
  resolveStationId.lastErr = null;
  const path = "/dictionaries/stations?search=" + encodeURIComponent(stationName) + "&pageSize=20";
  const data = await plkFetch(path, key, STATION_SEARCH_CACHE_TTL);
  if (!data || data._error) { resolveStationId.lastErr = data && (data.status || data.message); return null; }

  const list = Array.isArray(data) ? data : (data.stations || data.items || data.results || data.data || []);
  const wanted = stationName.trim().toLowerCase();

  const found =
    list.find(s => String(s.name || s.stationName || "").trim().toLowerCase() === wanted) ||
    list[0];

  if (!found) return null;
  return found.id || found.stationId || null;
}

export async function onRequest(context) {
  if (context.request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_JSON });
  }

  const url = new URL(context.request.url);
  const trainNum = (url.searchParams.get("train") || "").trim();
  const stationName = (url.searchParams.get("station") || "").trim();
  const planTime = (url.searchParams.get("time") || "").trim();
  const date = url.searchParams.get("date") || todayIso();
  const key = getApiKey(context), fresh = url.searchParams.get("fresh") === "1";

  if (!key) {
    return json({ ok: false, error: "Brak klucza PLK_API_KEY" }, 401);
  }

  if (!trainNum) {
    return json({ ok: false, error: "Brak numeru pociągu" }, 400);
  }

  try {
    // UWAGA: PLK API nie ma endpointu /departures (to nasz własny,
    // złożony z /schedules + /operations w functions/api/departures.js)
    // i nie filtruje /schedules po trainNumber= — ten parametr jest po
    // cichu ignorowany, więc poprzednia wersja tego pliku zwracała
    // pierwszy z brzegu, zupełnie niepowiązany kurs dla każdego pociągu
    // spoza aktualnego okna tablicy odjazdów. Zamiast tego: znajdź
    // stację i przefiltruj /schedules po stationId (sprawdzony wzorzec
    // z departures.js / [[path]].ts), a numer pociągu dopasuj sami.
    if (!stationName) {
      return json({
        ok: false,
        error: "Brak stacji — nie da się jednoznacznie znaleźć kursu bez filtra po stacji."
      }, 200);
    }

    const stationId = await resolveStationId(stationName, key);

    if (!stationId) {
      return json({ ok: false, error: "Nie znaleziono stacji " + stationName, plk: resolveStationId.lastErr || null }, 200);
    }

    const schedulesPath =
      "/schedules?stations=" + encodeURIComponent(stationId) +
      "&dateFrom=" + date + "&dateTo=" + date;   // bez pageSize — jak tablica odjazdów; pageSize=500 ucinał duże stacje (Katowice ~700 kursów)

    // osobny adres (nieznany parametr PLK pomija), żeby nie trafić w 6-godzinną kopię
    const schedData = await plkFetch(schedulesPath + (fresh ? "&fresh=1" : ""), key, fresh ? FRESH_CACHE_TTL : SCHEDULES_CACHE_TTL);

    if (!schedData || schedData._error) {
      return json({
        ok: false,
        error: "Nie udało się pobrać rozkładu dla stacji " + stationName,
        plk: schedData ? (schedData.status || schedData.message || null) : null   // 28.11: diagnoza (status PLK)
      }, 200);
    }

    const routes = Array.isArray(schedData.routes) ? schedData.routes : [];
    const wanted = normalizeTrainNumber(trainNum);
    const matches = routes.filter(r => routeMatchesTrain(r, wanted));

    if (!matches.length) {
      return json({
        ok: false,
        error: "Nie znaleziono pociągu " + trainNum + " dla stacji " + stationName + " w podanym dniu.",
        stationTrains: routes.length   // 24.11: >0 = stacja ma kursy, a tego pociągu brak (nie pusta odpowiedź PLK)
      }, 200);
    }

    // Kilka kursów o tym numerze (np. IC MATEJKO w Katowicach: dwa zlecenia, tylko jedno ma dane o ruchu) —
    // najpierw ten z ODJAZDEM z tej stacji (tak jak tablica odjazdów), potem zgodny z godziną. Pozostałe
    // zwracamy jako alternatywy, żeby klient mógł spróbować kolejnego, gdy PLK nie ma dla wybranego ruchu.
    const rank = r => {
      const st = (r.stations || []).find(s => Number(s.stationId) === Number(stationId));
      let p = 0;
      if (st && st.departureTime) p += 2;
      if (planTime && JSON.stringify(r).includes(planTime)) p += 4;
      return p;
    };
    const ranked = matches.map((r, i) => ({ r, i, p: rank(r) })).sort((a, b) => b.p - a.p || a.i - b.i).map(x => x.r);
    const bestCourse = ranked[0];
    const alternatives = ranked.slice(1).filter(r => r.orderId && r.orderId !== bestCourse.orderId)
      .map(r => ({ scheduleId: r.scheduleId || "", orderId: r.orderId, trainOrderId: r.trainOrderId || "" }));

    return json({
      ok: true,
      source: "schedules-by-station",
      train: trainNum,
      scheduleId: bestCourse.scheduleId || "",
      orderId: bestCourse.orderId || "",
      trainOrderId: bestCourse.trainOrderId || "",
      alternatives,
      stationTime: (() => { const st = (bestCourse.stations || []).find(s => Number(s.stationId) === Number(stationId)); return st ? (st.departureTime || st.arrivalTime || "") : ""; })(),
      station: stationName,
      stationId,
      date: date
    });

  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
