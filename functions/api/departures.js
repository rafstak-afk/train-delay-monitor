const PLK_BASE = "https://pdp-api.plk-sa.pl/api/v1";

const CACHE_TTL = {
  STATION_SEARCH: 86400,
  STATIONS_DICTIONARY: 86400,
  FULL_SCHEDULES: 21600,
  STATION_SCHEDULES: 300,
  OPERATIONS: 30
};

// Cache całej złożonej odpowiedzi (nie tylko pojedynczych zapytań do PLK).
// Krótki TTL — nie dłuższy niż świeżość operations (30s) — żeby nie
// pogorszyć aktualności danych, ale wystarczający, by bliskie w czasie
// zapytania o tę samą stację (kilku użytkowników na popularnej stacji,
// albo auto-odświeżanie kilku otwartych zakładek) dostawały gotową
// odpowiedź od razu, bez ponownego składania jej z 3 źródeł PLK + do
// 30 osobnych zapytań o pełne trasy pociągów.
const COMPOSED_CACHE_TTL = 25;

function composedCacheKey(stationName, date, time, limit, arrivals, lite) {
  // encodeURIComponent PRZED btoa — nazwy stacji z polskimi znakami spoza
  // Latin-1 (ą, ć, ę, ł, ń, ś, ź, ż, np. "Oświęcim") powodowały, że surowe
  // btoa() rzucało wyjątkiem SYNCHRONICZNIE, poza blokiem try/catch niżej
  // — cały request kończył się nieobsłużonym wyjątkiem Workera (Cloudflare
  // "error code: 1101") zamiast zwykłej odpowiedzi JSON z błędem.
  const raw = `${encodeURIComponent(stationName.trim().toLowerCase())}|${date}|${time}|${limit}` + (arrivals ? "|arr" : "") + (lite ? "|" + (lite === true ? "lite" : lite) : "");
  return new Request("https://cache.local/composed-departures/" + btoa(raw), { method: "GET" });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const stationName = (url.searchParams.get("station") || "").trim();
  const date = url.searchParams.get("date") || localDateYYYYMMDD();
  const time = url.searchParams.get("time") || currentTimeHHMM();
  // TODO 144 etap 2 (3.12): ?lite=1 — tablica do zbierania statystyk „czy poczeka”: bez dociągania pełnych tras i przyczyn
  // (to one kosztowały ok. 100 zapytań PLK na stację i dobę), cała doba w jednej odpowiedzi (limit do 2000): ok. 2–3 zapytania PLK.
  const lite = url.searchParams.get("lite") === "1";
  // TODO 155/156 (4.12): ?routes=0 — bez dociągania pełnych tras (do 20 zapytań PLK), ale z przyczynami opóźnień (alarmy stacji w push-tick)
  const noRoutes = !lite && url.searchParams.get("routes") === "0";
  const limit = clamp(Number(url.searchParams.get("limit") || 20), 1, lite ? 2000 : 80);
  // 23.11: ?arrivals=1 — także pociągi KOŃCZĄCE bieg na tej stacji (tylko przyjazd, terminates: true).
  // Do raportu skomunikowań (przesiadka z pociągu, który tu kończy, np. S8 w Chorzowie Batorym).
  // Domyślnie bez nich — tablica w aplikacji i alarmy to odjazdy.
  const arrivals = url.searchParams.get("arrivals") === "1";

  // TODO 185 (9.12): ?cal=1 (tablica) — odjazdy wg prawdziwej daty. PLK przypisuje kurs do dnia, w którym WYRUSZYŁ, więc nocny pociąg
  // o 00:03 jest na liście dnia poprzedniego (z opóźnieniem), a pod bieżącą datą wisi kurs z następnej nocy („o czasie”).
  // Rano dokładamy kursy z wczoraj, które są tu dziś; wieczorem, gdy zostało mało odjazdów — pierwsze odjazdy po północy.
  const cal = !lite && !noRoutes && !arrivals && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) && url.searchParams.get("cal") === "1";

  if (!stationName) {
    return json({ error: "Brak parametru station" }, 400);
  }

  if (!env.PLK_API_KEY) {
    return json({ error: "Brak zmiennej PLK_API_KEY" }, 500);
  }

  const cacheKey = composedCacheKey(stationName, date, time, limit, arrivals, lite || (noRoutes ? "nr" : cal ? "cal" : ""));
  const cachedComposed = await caches.default.match(cacheKey);

  if (cachedComposed) {
    const payload = await cachedComposed.json();
    payload.cache = { ...payload.cache, composed: "HIT" };
    return json(payload);
  }

  const headers = {
    "X-API-Key": env.PLK_API_KEY,
    "Accept": "application/json"
  };

  try {
    const candidates = await findStationCandidates(stationName, headers);

    if (!candidates.length) {
      return json({ error: "Nie znaleziono stacji", stationName }, 404);
    }

    let station = candidates[0];
    let stationSchedulesResult;

    // Filtrujemy operations po stacji (tak jak health.js i train.js) —
    // bez tego endpoint ściągał i parsował operacje WSZYSTKICH pociągów
    // w Polsce (pageSize=10000) tylko po to, żeby policzyć odjazdy z
    // jednej stacji, co regularnie przekraczało limit czasu CPU workera
    // Cloudflare (błąd 1102) niezależnie od jakichkolwiek timeoutów.
    //
    // UWAGA: celowo BEZ fullRoutes=true. Z tym parametrem odpowiedź dla
    // jednej stacji potrafi ważyć ~8,4 MB (pełna trasa każdego pociągu)
    // i samo to przekracza limit CPU. Bez niego to ~0,5 MB, kosztem tego,
    // że getLastConfirmedStation widzi tylko tę jedną stację (nie całą
    // trasę pociągu) — "ostatnia potwierdzona stacja" pokazuje więc co
    // najwyżej status na TEJ stacji, a nie postęp pociągu w drodze.
    const stationsDictionaryUrl =
      `${PLK_BASE}/dictionaries/stations?pageSize=20000`;

    // stationSchedules i operations są niezbędne do zbudowania tablicy
    // odjazdów — ich błąd/timeout ma przerwać cały request (obsłużone
    // przez zewnętrzny try/catch). stationsDictionary służy tylko do
    // uzupełniania nazw stacji — jeśli PLK odpowiada na nie wolno,
    // wolimy zwrócić odjazdy z gorszymi nazwami niż wywrócić cały
    // endpoint.
    const emptyResult = (data) => ({
      data,
      apiLimits: { available: false, limit: null, remaining: null, reset: null },
      cache: "SKIPPED"
    });

    let operationsResult, stationsDictionaryResult;

    if (candidates.length === 1) {
      // Jedyny kandydat — jak dotąd, wszystkie 3 zapytania równolegle.
      const stationSchedulesUrl =
        `${PLK_BASE}/schedules?dateFrom=${date}&dateTo=${date}&stations=${station.id}`;
      const operationsUrl =
        `${PLK_BASE}/operations?withPlanned=true&pageSize=1500&stations=${station.id}`;

      [stationSchedulesResult, operationsResult, stationsDictionaryResult] = await Promise.all([
        getJsonCached(stationSchedulesUrl, headers, CACHE_TTL.STATION_SCHEDULES),
        getJsonCached(operationsUrl, headers, CACHE_TTL.OPERATIONS),
        getJsonCached(stationsDictionaryUrl, headers, CACHE_TTL.STATIONS_DICTIONARY)
          .catch(() => emptyResult({ stations: [] }))
      ]);
    } else {
      // Kilka ID w słowniku dla tej samej nazwy — sprawdzamy po kolei
      // (max. 3 kandydatów), który faktycznie ma dziś jakiekolwiek
      // rozkłady, zanim odpalimy dla niego resztę zapytań. Rzadka ścieżka
      // (większość nazw ma jednego kandydata), więc dodatkowe opóźnienie
      // nie dotyczy typowego zapytania.
      for (const candidate of candidates.slice(0, 3)) {
        const result = await getJsonCached(
          `${PLK_BASE}/schedules?dateFrom=${date}&dateTo=${date}&stations=${candidate.id}`,
          headers,
          CACHE_TTL.STATION_SCHEDULES
        );
        station = candidate;
        stationSchedulesResult = result;
        if ((result.data?.routes || []).length) break;
      }

      const operationsUrl =
        `${PLK_BASE}/operations?withPlanned=true&pageSize=1500&stations=${station.id}`;

      [operationsResult, stationsDictionaryResult] = await Promise.all([
        getJsonCached(operationsUrl, headers, CACHE_TTL.OPERATIONS),
        getJsonCached(stationsDictionaryUrl, headers, CACHE_TTL.STATIONS_DICTIONARY)
          .catch(() => emptyResult({ stations: [] }))
      ]);
    }

    const stationSchedulesRaw = stationSchedulesResult.data;
    const operationsRaw = operationsResult.data;
    const stationsDictionaryRaw = stationsDictionaryResult.data;

    const apiLimits = mergeApiLimits([
      stationSchedulesResult.apiLimits,
      operationsResult.apiLimits,
      stationsDictionaryResult.apiLimits
    ]);

    const cache = {
      stationSchedules: stationSchedulesResult.cache,
      operations: operationsResult.cache,
      stationsDictionary: stationsDictionaryResult.cache
    };

    const stationNames = buildStationNameMap(stationsDictionaryRaw);

    const allDepartures = buildDepartures({
      stationSchedulesRaw,
      operationsRaw,
      stationId: station.id,
      stationNames,
      date,
      includeArrivals: arrivals
    });

    const departures = cal
      ? await calendarDepartures({ allDepartures, stationSchedulesRaw, operationsRaw, station, stationNames, date, time, limit, headers })
      : getDeparturesFromTime(allDepartures, time, limit);
    departures.forEach(r => { if (r.terminates) r.destination = station.name || stationName; });

    // Kierunek/stacje pośrednie wymagają PEŁNEJ trasy pociągu (nie tylko
    // naszej stacji). Zamiast ściągać rozkład całej Polski na cały dzień
    // (potrafiło to ważyć ~35 MB i konsekwentnie wywalało limit czasu CPU
    // workera Cloudflare — błąd 1102/503), dociągamy pełną trasę osobno,
    // pojedynczo dla każdego już wybranego do wyświetlenia odjazdu.
    const enrichment = cal ? calEnrichment(departures) : lite ? { lite: true, failed: 0 } : noRoutes ? { noRoutes: true, failed: 0 } : await enrichWithFullRoutes(departures, headers, stationNames, station.id);

    // Przyczyna opóźnienia/odwołania z PLK (np. "Awaria taboru") — tylko dla
    // odjazdów, które już i tak pokazujemy w alarmie (opóźnienie >=5 min albo
    // odwołany), żeby nie odpytywać PLK dla reszty tablicy. Filtrujemy po
    // stacji tablicy — nie łapie przyczyny powstałej wcześniej na trasie
    // pociągu na INNEJ stacji, tylko tę zarejestrowaną na/dla tej stacji.
    if (!lite) await enrichWithDisruptions(departures, headers, station.id, date);

    departures.forEach(r => { delete r._dayOffset; delete r._opDate; });

    const responsePayload = {
      station,
      generatedAt: new Date().toISOString(),
      date,
      timeFrom: time,
      limit,
      apiLimits,
      cache: { ...cache, composed: "MISS" },
      enrichment,
      departures
    };

    // Niepełnej odpowiedzi (część tras się nie pobrała) nie cache'ujemy —
    // następne zapytanie dociągnie brakujące trasy zamiast przez 25s
    // serwować odjazdy bez kierunku.
    if (enrichment.failed === 0) {
      context.waitUntil(
        caches.default.put(cacheKey, new Response(JSON.stringify(responsePayload), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${COMPOSED_CACHE_TTL}`
          }
        }))
      );
    }

    return json(responsePayload);

  } catch (error) {
    return json({
      error: "Błąd API PLK",
      details: error.message
    }, 500);
  }
}

// Zwraca WSZYSTKICH kandydatów o dokładnie tej nazwie, nie tylko
// pierwszego. PLK potrafi mieć dla jednej nazwy stacji dwa różne ID w
// słowniku (np. "Poraj" — jeden wpis bez żadnych rozkładów, drugi z
// realnymi pociągami) — wybór na chybił trafił dawał czasem stację, dla
// której PLK nigdy nie zwraca odjazdów, mimo że pociągi tam realnie jeżdżą.
async function findStationCandidates(name, headers) {
  const url =
    `${PLK_BASE}/dictionaries/stations?search=${encodeURIComponent(name)}&pageSize=20`;

  const response = await getJsonCached(url, headers, CACHE_TTL.STATION_SEARCH);

  const data = response.data;
  const stations = extractArray(data);
  const wanted = normalize(name);

  const exact = stations.filter(s => normalize(s.name || s.stationName) === wanted);
  const list = exact.length ? exact : (stations[0] ? [stations[0]] : []);

  return list.map(found => ({
    id: found.id || found.stationId,
    name: found.name || found.stationName
  }));
}

async function getJsonCached(url, headers, ttlSeconds) {
  const cache = caches.default;
  const cacheKey = new Request("https://cache.local/" + btoa(url), {
    method: "GET"
  });

  const cachedResponse = await cache.match(cacheKey);

  if (cachedResponse) {
    const cachedData = await cachedResponse.json();

    return {
      data: cachedData,
      apiLimits: {
        available: false,
        limit: null,
        remaining: null,
        reset: null
      },
      cache: "HIT"
    };
  }

  const result = await getJsonWithMeta(url, headers);

  const responseForCache = new Response(JSON.stringify(result.data), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${ttlSeconds}`
    }
  });

  await cache.put(cacheKey, responseForCache);

  return {
    ...result,
    cache: "MISS"
  };
}

const UPSTREAM_TIMEOUT_MS = 9000;

async function getJsonWithMeta(url, headers) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`);
    }

    return {
      data: JSON.parse(text),
      apiLimits: readApiLimits(res.headers)
    };
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Upstream timeout po ${UPSTREAM_TIMEOUT_MS}ms: ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

function getLastConfirmedStation(train, stationNames) {
  const stations = Array.isArray(train?.stations)
    ? train.stations
    : [];

  let last = null;

  for (const station of stations) {
    if (station.isConfirmed !== true) continue;

    const actual =
      station.actualArrival ||
      station.actualDeparture ||
      station.actualArrivalTime ||
      station.actualDepartureTime ||
      "";

    if (!actual) continue;

    const name = stationName(station, stationNames);

    if (!name) continue;

    last = {
      station: name,
      time: shortTime(actual)
    };
  }

  return last;
}

function buildDepartures({
  stationSchedulesRaw,
  operationsRaw,
  stationId,
  stationNames,
  date,
  includeArrivals
}) {
  const stationRoutes = stationSchedulesRaw.routes || [];
  const trains = operationsRaw.trains || [];

  const operationsMap = new Map();

  for (const train of trains) {
    if (train.operatingDate && train.operatingDate !== date) {
      continue;
    }

    const key = makeKey(train);

    const stationOp = (train.stations || []).find(
      s => Number(s.stationId) === Number(stationId)
    );

    if (key && stationOp) {
      operationsMap.set(key, { train, station: stationOp });
    }
  }

  const rows = [];

  for (const stationRoute of stationRoutes) {
    const key = makeKey(stationRoute);

    const stationPlan = (stationRoute.stations || []).find(
      s => Number(s.stationId) === Number(stationId)
    );

    if (!stationPlan) continue;
    const terminates = !stationPlan.departureTime;
    if (terminates && !(includeArrivals && stationPlan.arrivalTime)) continue;

    const operation = operationsMap.get(key);
    const opStation = operation?.station;
    const lastConfirmed = getLastConfirmedStation(
      operation?.train,
      stationNames
    );

    const plannedTime = terminates ? stationPlan.arrivalTime :
      stationPlan.departureTime ||
      opStation?.plannedDepartureTime ||
      "";

    const actualTime = terminates
      ? (timeOnly(opStation?.actualArrival) || timeOnly(opStation?.estimatedArrival) || opStation?.plannedArrivalTime || plannedTime)
      : timeOnly(opStation?.actualDeparture) ||
      timeOnly(opStation?.estimatedDeparture) ||
      opStation?.plannedDepartureTime ||
      plannedTime;

    const delay = terminates
      ? (typeof opStation?.arrivalDelayMinutes === "number" ? opStation.arrivalDelayMinutes : calculateDelay(plannedTime, actualTime))
      : typeof opStation?.departureDelayMinutes === "number"
        ? opStation.departureDelayMinutes
        : calculateDelay(plannedTime, actualTime);

    // Stacja może mieć też planowy przyjazd (postój przed odjazdem, np.
    // dłuższy postój w trasie) — jeśli PLK go podaje, prezentujemy obok
    // odjazdu. Brak arrivalTime oznacza zwykle stację początkową, gdzie
    // przyjazd nie istnieje.
    const plannedArrival = stationPlan.arrivalTime || opStation?.plannedArrivalTime || "";

    const actualArrival = plannedArrival
      ? (timeOnly(opStation?.actualArrival) ||
         timeOnly(opStation?.estimatedArrival) ||
         opStation?.plannedArrivalTime ||
         plannedArrival)
      : "";

    const arrivalDelay = plannedArrival
      ? (typeof opStation?.arrivalDelayMinutes === "number"
          ? opStation.arrivalDelayMinutes
          : calculateDelay(plannedArrival, actualArrival))
      : null;

    rows.push({
      time: shortTime(actualTime || plannedTime),
      plannedTime: shortTime(plannedTime),
      arrivalTime: plannedArrival ? shortTime(actualArrival || plannedArrival) : "",
      plannedArrivalTime: plannedArrival ? shortTime(plannedArrival) : "",
      arrivalDelay,
      // 24.11: skąd godzina — "actual" potwierdzona, "forecast" prognoza PLK, "plan" tylko rozkład (obieg składu: czy przyjazd jest pewny)
      arrivalSource: plannedArrival ? (timeOnly(opStation?.actualArrival) ? "actual" : timeOnly(opStation?.estimatedArrival) ? "forecast" : "plan") : undefined,
      departureSource: terminates ? undefined : (timeOnly(opStation?.actualDeparture) ? "actual" : timeOnly(opStation?.estimatedDeparture) ? "forecast" : "plan"),
      train: stationPlan.departureTrainNumber || stationPlan.arrivalTrainNumber || stationRoute.nationalNumber || "",
      category: stationPlan.departureCommercialCategory || stationPlan.arrivalCommercialCategory || stationRoute.commercialCategorySymbol || "",
      name: stationRoute.name || "",
      carrier: stationRoute.carrierCode || "",
      // Uzupełniane później przez enrichWithFullRoutes() — stationRoute
      // z /schedules?stations=X niesie tylko NASZĄ stację, nie całą trasę.
      destination: "",
      via: "",
      lastConfirmedStation: lastConfirmed?.station || "",
      lastConfirmedTime: lastConfirmed?.time || "",
      platform: stationPlan.departurePlatform || stationPlan.arrivalPlatform || "",
      track: stationPlan.departureTrack || stationPlan.arrivalTrack || "",
      ...(terminates ? { terminates: true } : {}),
      _opDate: isoDate(opStation?.actualDeparture) || isoDate(opStation?.estimatedDeparture) || isoDate(opStation?.actualArrival) || undefined,
      delay,
      status: operation?.train?.trainStatus || "",
      scheduleId: stationRoute.scheduleId,
      orderId: stationRoute.orderId,
      trainOrderId: stationRoute.trainOrderId
    });
  }

  return rows
    .filter(r => r.time)
    .sort((a, b) => {
      const am = effectiveMinutes(a);
      const bm = effectiveMinutes(b);

      if (am === null && bm === null) return 0;
      if (am === null) return 1;
      if (bm === null) return -1;

      return am - bm;
    });
}

// Dociąga pełną trasę (destination/via) tylko dla odjazdów, które faktycznie
// trafiają do odpowiedzi — pojedynczo, po scheduleId/orderId, zamiast
// ściągać rozkład całej Polski na cały dzień (patrz komentarz w
// onRequestGet). Limitujemy liczbę równoległych zapytań do PLK, żeby nie
// trafić w limit liczby subrequestów Cloudflare Workera.
const MAX_ROUTE_ENRICHMENTS = 30;
const ROUTE_CACHE_TTL = 21600;

const ENRICH_CONCURRENCY = 5;

// Limit Cloudflare: 50 podzapytań na jedno wywołanie Workera. getJsonCached
// kosztuje 3 z nich na trasę (cache.match + fetch + cache.put), więc 20
// tras samo przekraczało limit ("Too many subrequests") i część odjazdów
// zostawała bez kierunku. Tu trasa = dokładnie 1 podzapytanie: zwykły
// fetch, a cache trzyma za nas brzeg Cloudflare (cf.cacheTtl).
async function getRouteJson(url, headers) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
      cf: { cacheTtlByStatus: { "200-299": ROUTE_CACHE_TTL, "300-599": -1 }, cacheEverything: true }
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} dla trasy`);
    }

    return { data: await res.json() };
  } finally {
    clearTimeout(timer);
  }
}

// Uruchamia zadania z ograniczoną równoległością i jednym ponowieniem —
// pełna salwa ~20 równoległych zapytań do PLK potrafiła po cichu zawodzić
// dla części pociągów (błędy były połykane), co objawiało się tym, że
// część odjazdów nie miała kierunku ani stacji pośrednich.
// Odmowa PLK (429): bez ponowienia i bez reszty listy — ponawianie tylko dokładało zapytań ponad limit (TODO 155, 8.12).
async function runLimited(items, worker, limit) {
  const failures = [];
  let next = 0;
  const refused = e => { if (!/HTTP 429/.test(String(e && e.message || e))) return false; failures.push("HTTP 429"); next = items.length; return true; };

  async function lane() {
    while (next < items.length) {
      const item = items[next++];
      try {
        await worker(item);
      } catch (firstErr) {
        if (refused(firstErr)) continue;
        try {
          await new Promise(r => setTimeout(r, 250));
          await worker(item);
        } catch (err) {
          if (!refused(err)) failures.push(String(err && err.message || err));
        }
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return failures;
}

async function enrichWithFullRoutes(departures, headers, stationNames, stationId) {
  const targets = departures
    .filter(row => row.scheduleId && row.orderId && !row.terminates)
    .slice(0, MAX_ROUTE_ENRICHMENTS);

  const failures = await runLimited(
    targets,
    async row => {
      const routeUrl =
        `${PLK_BASE}/schedules/route/${encodeURIComponent(row.scheduleId)}/${encodeURIComponent(row.orderId)}`;

      const result = await getRouteJson(routeUrl, headers);
      const route = result.data?.route || result.data || {};
      const routeStations = Array.isArray(route.stations) ? route.stations : [];

      if (!routeStations.length) return;

      const currentIndex = routeStations.findIndex(
        s => Number(s.stationId) === Number(stationId)
      );

      const destinationStation = routeStations[routeStations.length - 1];

      const destination =
        stationName(destinationStation, stationNames) ||
        route.destinationStationName ||
        route.destination ||
        "";

      // Planowa godzina przyjazdu na stację docelową — potrzebna np. do
      // wyznaczenia zakresu wydarzenia w kalendarzu (cały przejazd, nie
      // tylko odjazd). Stacja końcowa ma zwykle tylko arrivalTime.
      const destinationArrivalRaw =
        destinationStation?.arrivalTime || destinationStation?.departureTime || "";
      row.destinationArrivalTime = destinationArrivalRaw ? shortTime(destinationArrivalRaw) : "";

      const via = currentIndex >= 0
        ? routeStations
            .slice(currentIndex + 1, currentIndex + 6)
            .map(s => stationName(s, stationNames))
            .filter(Boolean)
            .filter(name => normalize(name) !== normalize(destination))
            .join(", ")
        : "";

      row.destination = destination;
      row.via = via;
      // ile razy do naszej stacji minęła północ (0 = dzień wyruszenia)
      let last = null, off = 0;
      for (const s of routeStations.slice(0, currentIndex + 1)) for (const t of [s.arrivalTime, s.departureTime]) {
        const m = minutesFromTime(t);
        if (m === null) continue;
        if (last !== null && m < last - 120) off++;
        last = m;
      }
      row._dayOffset = off;
      // Tymczasowe, do dopasowania utrudnień po całej trasie (patrz
      // enrichWithDisruptions) — usuwane przed wysłaniem odpowiedzi.
      row._routeStationIds = [...new Set(routeStations.map(s => s.stationId).filter(Boolean))];
    },
    ENRICH_CONCURRENCY
  );

  return { requested: targets.length, failed: failures.length, errors: failures.slice(0, 3) };
}

function isAlarmRow(row) {
  return row.status === "X" || Number(row.delay || 0) >= 5;
}

// "message" bywa gotowym, przetłumaczonym zdaniem (np. "Na odcinku od stacji
// X do Y obowiązuje komunikacja zastępcza"), ale czasem PLK zostawia tam sam
// kod (np. "utr_40") i dopiero słownik disruptionTypes tłumaczy go na tekst
// ("Awaria taboru").
function resolveDisruptionMessage(d, dict) {
  const isCode = v => /^utr_\d+$/.test(String(v || ""));
  if (d.message && !isCode(d.message)) return d.message;
  const code = isCode(d.message) ? d.message : d.disruptionTypeCode;
  return (code && dict && dict[code]) || d.message || "";
}

// Kod PLK przyczyny (np. "utr_40") — niezależnie od tego, czy d.message był
// już gotowym zdaniem, czy samym kodem. Przekazywany do klienta OBOK
// gotowego polskiego tekstu, żeby i18n.js mógł podmienić znane kody na
// tłumaczenie (i18n/*.json, namespace disruption.codes.*), z polskim
// oryginałem jako fallback dla kodów spoza naszego (celowo niepełnego)
// słownika — patrz plan "Wersje językowe serwisu".
function resolveDisruptionCode(d) {
  const isCode = v => /^utr_\d+$/.test(String(v || ""));
  if (isCode(d.message)) return d.message;
  if (isCode(d.disruptionTypeCode)) return d.disruptionTypeCode;
  return null;
}

async function enrichWithDisruptions(departures, headers, stationId, date) {
  // _routeStationIds (ustawione przez enrichWithFullRoutes na WSZYSTKICH
  // wzbogaconych odjazdach, nie tylko alarmowanych) jest tylko wewnętrzną
  // pomocą do zapytania niżej — zawsze sprzątamy je przed odpowiedzią,
  // niezależnie od tego, czy jest cokolwiek do dopasowania.
  const cleanup = () => { for (const row of departures) delete row._routeStationIds; };

  const alarmRows = departures.filter(isAlarmRow);
  if (!alarmRows.length) { cleanup(); return; }

  // Nie ograniczamy się do stacji tablicy — przyczyna często jest zgłoszona
  // na INNEJ stacji na trasie pociągu (np. wcześniejszej, gdzie faktycznie
  // powstała). enrichWithFullRoutes już dociągnęła pełną trasę każdego
  // odjazdu (_routeStationIds) — używamy sumy tych stacji, żeby złapać
  // przyczynę niezależnie od tego, z której stacji akurat oglądamy tablicę.
  const stationIdSet = new Set([stationId]);
  for (const row of alarmRows) {
    for (const id of (row._routeStationIds || [])) stationIdSet.add(id);
  }
  const stationsParam = [...stationIdSet].join(",");

  const url = `${PLK_BASE}/disruptions?dateFrom=${date}&dateTo=${date}&stations=${stationsParam}`;

  let data;
  try {
    const result = await getJsonCached(url, headers, CACHE_TTL.OPERATIONS);
    data = result.data;
  } catch (e) {
    cleanup();
    return;
  }

  const dict = data?.disruptionTypes || {};
  const byOrderId = new Map();

  for (const d of (data?.disruptions || [])) {
    const text = resolveDisruptionMessage(d, dict);
    if (!text) continue;
    const code = resolveDisruptionCode(d);

    for (const ar of (d.affectedRoutes || [])) {
      if (ar.operatingDate && String(ar.operatingDate).slice(0, 10) !== date) continue;
      const oid = Number(ar.orderId);
      if (!byOrderId.has(oid)) byOrderId.set(oid, []);
      const list = byOrderId.get(oid);
      if (!list.some(item => item.text === text)) list.push({ text, code });
    }
  }

  for (const row of alarmRows) {
    const items = byOrderId.get(Number(row.orderId));
    if (items && items.length) {
      row.disruptionReason = items.map(item => item.text).join(" / ");
      row.disruptionReasonItems = items;
    }
  }

  cleanup();
}

function buildStationNameMap(stationsDictionaryRaw) {
  const map = new Map();

  addStationNamesFromDictionary(map, stationsDictionaryRaw);

  return map;
}

function addStationNamesFromDictionary(map, dictionaryRaw) {
  const possibleLists = [
    dictionaryRaw?.stations,
    dictionaryRaw?.items,
    dictionaryRaw?.results,
    dictionaryRaw?.data,
    dictionaryRaw
  ];

  for (const list of possibleLists) {
    addStationListToMap(map, list);
  }
}

function addStationListToMap(map, list) {
  if (!Array.isArray(list)) return;

  for (const item of list) {
    const id =
      item.id ||
      item.stationId ||
      item.stopPointId;

    const name =
      item.name ||
      item.stationName ||
      item.stopPointName;

    if (id && name) {
      map.set(Number(id), name);
    }
  }
}

function stationName(station, stationNames) {
  if (!station) return "";

  return (
    station.name ||
    station.stationName ||
    station.station ||
    stationNames.get(Number(station.stationId)) ||
    stationNames.get(Number(station.id)) ||
    ""
  );
}

// ---------- TODO 185: tablica wg prawdziwej daty (cal=1) ----------
const NIGHT_FROM = 18 * 60, NIGHT_MIN_ROWS = 8, NIGHT_UNTIL = 5 * 60, MORNING_UNTIL = 11 * 60;

function shiftDate(date, days) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isoDate(value) {
  const m = String(value || "").match(/^([0-9]{4}-[0-9]{2}-[0-9]{2})T/);
  return m ? m[1] : "";
}

function calEnrichment(departures) {
  const e = departures._enrichment || { requested: 0, failed: 0 };
  delete departures._enrichment;
  return e;
}

async function calendarDepartures({ allDepartures, operationsRaw, station, stationNames, date, time, limit, headers }) {
  const from = minutesFromTime(time) ?? 0, today = localDateYYYYMMDD();
  const plan = r => minutesFromTime(r.plannedTime || r.time) ?? 0;
  const same = (a, b) => String(a.train) === String(b.train) && a.plannedTime === b.plannedTime;
  const board = async d => buildDepartures({
    stationSchedulesRaw: (await getJsonCached(`${PLK_BASE}/schedules?dateFrom=${d}&dateTo=${d}&stations=${station.id}`, headers, CACHE_TTL.STATION_SCHEDULES)).data,
    operationsRaw, stationId: station.id, stationNames, date: d
  });
  let rows = allDepartures.map(r => ({ ...r, date, operatingDate: date }));

  // rano: kursy, które wyruszyły wczoraj, a na tej stacji są dziś (data z danych o ruchu)
  if (date === today && from < MORNING_UNTIL) {
    const prev = shiftDate(date, -1);
    try {
      const old = (await board(prev)).filter(r => r._opDate === date).map(r => ({ ...r, date, operatingDate: prev, _shift: plan(r) > 720 ? -1440 : 0 }));   // _shift: wieczorny pociąg opóźniony za północ
      rows = rows.filter(r => !old.some(o => same(o, r))).concat(old);
    } catch (e) { /* bez wczorajszej listy tablica działa jak dotąd */ }
  }
  let list = getDeparturesFromTime(rows, time, limit);
  let failed = (await enrichWithFullRoutes(list, headers, stationNames, station.id)).failed;
  // kurs z dzisiejszą datą, który tu będzie dopiero jutro (wyrusza wieczorem) — to nie jest dzisiejszy odjazd
  if (date === today) list = list.filter(r => r.operatingDate !== date || !r._dayOffset);

  if (from >= NIGHT_FROM && list.length < Math.min(NIGHT_MIN_ROWS, limit)) {
    const next = shiftDate(date, 1), need = Math.min(NIGHT_MIN_ROWS, limit) - list.length;
    try {
      const tonight = allDepartures.filter(r => plan(r) < NIGHT_UNTIL).slice(0, 8).map(r => ({ ...r, date: next, operatingDate: date }));
      const morning = getDeparturesFromTime((await board(next)).map(r => ({ ...r, date: next, operatingDate: next })), "00:00", need + 4);
      const add = tonight.concat(morning);
      failed += (await enrichWithFullRoutes(add, headers, stationNames, station.id)).failed;
      const ok = add.filter(r => r.operatingDate === date ? r._dayOffset === 1 : !r._dayOffset);
      list = list.concat(ok.sort((a, b) => (effectiveMinutes(a) ?? 0) - (effectiveMinutes(b) ?? 0)).slice(0, need));
    } catch (e) { /* zostają same dzisiejsze odjazdy */ }
  }
  list.forEach(r => { delete r._dayOffset; delete r._opDate; delete r._shift; });
  list._enrichment = { requested: list.length, failed };
  return list;
}

function getDeparturesFromTime(rows, time, limit) {
  const fromMinutes = minutesFromTime(time);

  if (fromMinutes === null) {
    return rows.slice(0, limit);
  }

  return rows
    .map(row => ({ ...row, _effectiveMinutes: effectiveMinutes(row) }))
    .filter(row => {
      if (row._effectiveMinutes === null) return false;
      return row._effectiveMinutes >= fromMinutes - 5;
    })
    .sort((a, b) => a._effectiveMinutes - b._effectiveMinutes)
    .slice(0, limit)
    .map(({ _effectiveMinutes, ...row }) => row);
}

function effectiveMinutes(row) {
  const plannedMinutes = minutesFromTime(row.plannedTime || row.time);
  const displayedMinutes = minutesFromTime(row.time);
  const delay = Number(row.delay || 0);

  if (plannedMinutes !== null) {
    return plannedMinutes + Math.max(delay, 0) + (row._shift || 0);
  }

  return displayedMinutes === null ? null : displayedMinutes + (row._shift || 0);
}

function readApiLimits(headers) {
  const limit =
    headers.get("x-ratelimit-limit") ||
    headers.get("ratelimit-limit") ||
    headers.get("x-rate-limit-limit") ||
    headers.get("x-ratelimit-hourly-limit") ||
    headers.get("x-ratelimit-daily-limit");

  const remaining =
    headers.get("x-ratelimit-remaining") ||
    headers.get("ratelimit-remaining") ||
    headers.get("x-rate-limit-remaining") ||
    headers.get("x-ratelimit-hourly-remaining") ||
    headers.get("x-ratelimit-daily-remaining");

  const reset =
    headers.get("x-ratelimit-reset") ||
    headers.get("ratelimit-reset") ||
    headers.get("x-rate-limit-reset");

  return {
    available: Boolean(limit || remaining || reset),
    limit: limit ?? null,
    remaining: remaining ?? null,
    reset: reset ?? null
  };
}

function mergeApiLimits(items) {
  const availableItems = items.filter(item => item && item.available);

  if (!availableItems.length) {
    return {
      available: false,
      limit: null,
      remaining: null,
      reset: null
    };
  }

  const remainingValues = availableItems
    .map(item => Number(item.remaining))
    .filter(Number.isFinite);

  const limitValues = availableItems
    .map(item => Number(item.limit))
    .filter(Number.isFinite);

  return {
    available: true,
    limit: limitValues.length ? String(Math.max(...limitValues)) : availableItems[0].limit,
    remaining: remainingValues.length ? String(Math.min(...remainingValues)) : availableItems[0].remaining,
    reset: availableItems.find(item => item.reset)?.reset ?? null
  };
}

function makeKey(x) {
  return [
    x.scheduleId || "",
    x.orderId || "",
    x.trainOrderId || ""
  ].join("|");
}

// Worker działa w UTC — "teraz" liczymy w polskim czasie ściennym
// (CET/CEST), inaczej domyślna tablica/wyszukiwanie przesuwa się o 1-2h,
// a między 00:00 a 02:00 nawet na wczorajszą datę.
function warsawParts() {
  return Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Warsaw",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date()).map(p => [p.type, p.value])
  );
}

function localDateYYYYMMDD() {
  const p = warsawParts();
  return `${p.year}-${p.month}-${p.day}`;
}

function currentTimeHHMM() {
  const p = warsawParts();
  return `${p.hour}:${p.minute}`;
}

function timeOnly(value) {
  if (!value) return "";

  const str = String(value);
  const match = str.match(/T(\d{2}:\d{2})/);
  if (match) return match[1];

  const short = str.match(/^(\d{2}:\d{2})/);
  return short ? short[1] : "";
}

function shortTime(value) {
  if (!value) return "";

  const match = String(value).match(/(\d{2}:\d{2})/);
  return match ? match[1] : "";
}

function calculateDelay(planned, actual) {
  const p = minutesFromTime(planned);
  const a = minutesFromTime(actual);

  if (p === null || a === null) return 0;

  return a - p;
}

function minutesFromTime(time) {
  const match = String(time || "").match(/(\d{2}):(\d{2})/);

  if (!match) return null;

  return Number(match[1]) * 60 + Number(match[2]);
}

function extractArray(data) {
  if (Array.isArray(data)) return data;

  return (
    data?.stations ||
    data?.items ||
    data?.results ||
    data?.data ||
    []
  );
}

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}
