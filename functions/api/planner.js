// ============ Planer podróży ============
// Szuka połączeń bezpośrednich, z przesiadką(ami) i z wymuszonymi stacjami
// "przez" między dwiema dowolnymi stacjami w kraju, bez żadnej
// predefiniowanej listy węzłów przesiadkowych.
//
// Silnik bez "przez" (searchWithCSA): Connection Scan Algorithm. Zamiast
// zgadywać i rankingować kandydatów na przesiadkę (dawna heurystyka —
// porzucona po serii błędów: ranking zaniżał prawdziwe węzły jak Katowice czy
// Kraków Główny, sufity na listę kandydatów ucinały właściwe kursy), CSA
// przetwarza w jednym przebiegu WSZYSTKIE pobrane dotąd połączenia (każdy
// przystanek→przystanek skok każdej trasy), licząc dla każdej stacji
// najwcześniejszy przyjazd przy 0..maxTransfers przesiadkach. Stacje do
// dociągnięcia nie są wybierane przez ranking — to te, które CSA uznało za
// osiągalne, a których jeszcze nie znamy (CSA_ROUTE_VOLUME_CEILING /
// CSA_DISCOVERY_MAX_ROUNDS to jedyne, czysto zasobowe ograniczenie). Kilka
// różnych, sensownych odjazdów w ciągu dnia dostajemy przez wielokrotne
// uruchomienie CSA z progiem przesuwanym tuż za poprzednio znaleziony odjazd
// (findMultipleItineraries).
//
// "Przez" wskazane stacje: wciąż dawny mechanizm (searchSegment + stitchViaChain)
// — bezpośrednio+1 przesiadka per segment, sklejone ograniczonym DFS. Nie
// przepisane na CSA w tej turze (mniejszy, rzadziej zgłaszany przypadek).
//
// Wzbogacenie o czas rzeczywisty (operations/train/...) dla dzisiejszej
// daty, tylko dla wyników faktycznie zwracanych — bez zmian.

import { busSection, joinBus, busFlag } from "../_bus.js";

const PLK_BASE = "https://pdp-api.plk-sa.pl/api/v1";

const CACHE_TTL = {
  STATION_SEARCH: 86400,
  STATIONS_DICTIONARY: 86400,
  SCHEDULES_FUTURE: 21600,
  SCHEDULES_TODAY: 1800
};
const COMPOSED_CACHE_TTL = 1800;
// "Brak połączenia" bywa prawdziwy, ale bywa też skutkiem przejściowej
// awarii jednego z wielu równoległych zapytań do PLK (duże stacje, rzadkie
// przeciążenia) — bez krótszego TTL taki pusty wynik "zamrażał się" w
// cache'u na całe 30 minut, więc to samo wyszukiwanie dawało ten sam zły
// wynik, mimo że kolejna, świeża próba już by się udała. 90s okazało się
// WCIĄŻ za długo — użytkownik klikający "Szukaj" jeszcze raz po minucie
// (naturalna reakcja na "nie znaleziono") wciąż trafiał w ten sam,
// zbuforowany błąd. 10s to wciąż ochrona przed przypadkowym podwójnym
// kliknięciem, ale każda świadoma, kolejna próba liczy się od nowa.
const COMPOSED_CACHE_TTL_EMPTY = 10;
const UPSTREAM_TIMEOUT_MS = 12000;
const DEFAULT_TRANSFER_MINUTES = 3;
const TRANSFER_MINUTES_MIN = 0;
const TRANSFER_MINUTES_MAX = 120;
const DEFAULT_MAX_RESULTS = 20;
// Bez górnego limitu ten sam pierwszy kurs łączył się z KAŻDYM późniejszym
// kursem na drugiej nodze — technicznie ważna przesiadka, praktycznie
// wielogodzinne czekanie na peronie.
const MAX_TRANSFER_WAIT_MINUTES = 120;
const MAX_VIA_STATIONS = 3;
// Backtracking przy "przez": ile najwcześniejszych kandydatów na segment
// bierzemy pod uwagę na każdym kroku DFS — bez nowych zapytań, to tylko
// porównania w pamięci, więc nawet pełne przeszukanie jest trywialne.
const VIA_SCAN_WINDOW = 8;
const DIRECT_SCAN_WINDOW = 40;

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const fromName = (url.searchParams.get("from") || "").trim();
  const toName = (url.searchParams.get("to") || "").trim();
  const fromIdParam = (url.searchParams.get("fromId") || "").trim();
  const toIdParam = (url.searchParams.get("toId") || "").trim();
  const viaNamesRaw = (url.searchParams.get("via") || "").trim();
  const viaIdsRaw = (url.searchParams.get("viaIds") || "").trim();
  const viaNames = viaNamesRaw ? viaNamesRaw.split(",").map((s) => s.trim()).filter(Boolean) : [];
  const viaIds = viaIdsRaw ? viaIdsRaw.split(",").map((s) => s.trim()) : [];
  // Nadpisania per stacja "przez" — pozycyjnie jak via/viaIds. Dotyczą
  // odcinka ODJEŻDŻAJĄCEGO z danej stacji (ku kolejnej stacji/celowi), nie
  // tego, który do niej dojeżdża — spójne z sensem "czas na przesiadkę
  // tutaj". Pierwszy odcinek (Skąd → pierwsza stacja "przez") nie ma własnej
  // kontrolki, bo nie ma przed nim żadnej nazwanej stacji "przez".
  const viaTransferMinutesRaw = (url.searchParams.get("viaTransferMinutes") || "").split(",");
  const viaExcludeCarriersRaw = (url.searchParams.get("viaExcludeCarriers") || "").split(";");
  const viaOverrides = viaNames.map((_, i) => {
    const tmRaw = (viaTransferMinutesRaw[i] || "").trim();
    const tm = tmRaw === "" ? null : clamp(Number(tmRaw), TRANSFER_MINUTES_MIN, TRANSFER_MINUTES_MAX);
    return {
      transferMinutes: Number.isFinite(tm) ? tm : null,
      excludeCarrierSet: parseCarrierSet(viaExcludeCarriersRaw[i] || "")
    };
  });
  const date = url.searchParams.get("date") || localDateYYYYMMDD();
  const isToday = date === localDateYYYYMMDD();
  // TODO 184: arrive=GG:MM — ostatnie połączenia, które dowiozą na tę godzinę (tego samego dnia); szukamy od „time”, najwyżej 8 h wstecz
  const arrive = /^[0-9]{2}:[0-9]{2}$/.test(url.searchParams.get("arrive") || "") ? url.searchParams.get("arrive") : "";
  let time = url.searchParams.get("time") || (isToday ? currentTimeHHMM() : "00:00");
  if (arrive) time = hhmmFromMinutes(Math.max(minutesFromTime(time) || 0, minutesFromTime(arrive) - 480));
  const inTime = (list) => (arrive ? list.filter((it) => !it.arrivalNextDay && it.arrivalTime <= arrive && it.departureTime <= it.arrivalTime) : list);
  const cut = (list) => (arrive ? list.slice(-maxResults) : list.slice(0, maxResults));
  const transferMinutes = clamp(
    Number(url.searchParams.get("transferMinutes") ?? DEFAULT_TRANSFER_MINUTES),
    TRANSFER_MINUTES_MIN,
    TRANSFER_MINUTES_MAX
  );
  const maxResults = clamp(Number(url.searchParams.get("maxResults") || DEFAULT_MAX_RESULTS), 1, 50);
  // Maksymalna liczba przesiadek przekazywana wprost do CSA (etykiety
  // 0..maxTransfers). Domyślnie "tyle ile trzeba" aż do 4; 0 = tylko
  // połączenia bezpośrednie (opcja "Tylko bezpośrednie" w Zaawansowanych).
  const maxTransfers = clamp(Number(url.searchParams.get("maxTransfers") ?? 4), 0, 4);
  const excludeCarrierSet = parseCarrierSet(url.searchParams.get("excludeCarriers"));

  if (!fromName || !toName) {
    return json({ ok: false, code: "missing_params", error: "Brak parametru from/to" }, 400);
  }
  if (viaNames.length > MAX_VIA_STATIONS) {
    return json({ ok: false, code: "too_many_via", params: { max: MAX_VIA_STATIONS }, error: `Maksymalnie ${MAX_VIA_STATIONS} stacje „przez”` }, 400);
  }

  // TODO 155 (7.12): mniej zapytań do PLK. Ruch na żywo służy tylko do zapasu przesiadek w zakładce „Pociąg”, więc:
  // live=0 (Pociąg + GZM, Pilnowane, asystent, powiadomienia) — bez niego; eco — tylko połączenia z przesiadką, po odmowie 429
  // krótka przerwa przed ponowieniem, a wynik niepełny przez błąd PLK nie zostaje w pamięci na 30 min.
  // Dla wszystkich od 7.12 17:00, wcześniej z eco=1.
  const eco = Date.now() >= Date.parse("2026-12-07T17:00:00+01:00") || url.searchParams.get("eco") === "1";
  const wantLive = url.searchParams.get("live") !== "0";

  const apiKey = env.PLK_API_KEY || env.PDP_API_KEY || "";
  if (!apiKey) {
    return json({ ok: false, code: "no_key", error: "Brak klucza PLK_API_KEY/PDP_API_KEY" }, 500);
  }

  const headers = { "X-API-Key": apiKey, Accept: "application/json" };
  const scheduleTtl = isToday ? CACHE_TTL.SCHEDULES_TODAY : CACHE_TTL.SCHEDULES_FUTURE;
  const hasVia = viaNames.length > 0;

  const composedKey = composedCacheKey({
    fmt: "bus2", // TODO 171: nowe pole leg.bus — nie mieszać ze starą pamięcią
    from: fromIdParam || normalize(fromName),
    to: toIdParam || normalize(toName),
    via: viaNames.map(normalize).join(">"),
    viaIds: viaIds.join(","),
    date,
    time,
    ...(wantLive ? {} : { live: 0 }),
    ...(arrive ? { arrive } : {}),
    ...(maxResults === DEFAULT_MAX_RESULTS ? {} : { maxResults }),
    transferMinutes,
    maxTransfers: hasVia ? 1 : maxTransfers,
    excludeCarriers: [...excludeCarrierSet].sort().join(","),
    viaTransferMinutes: viaOverrides.map((v) => (v.transferMinutes == null ? "" : v.transferMinutes)).join(","),
    viaExcludeCarriers: viaOverrides.map((v) => [...v.excludeCarrierSet].sort().join(",")).join(";")
  });
  const cachedComposed = await caches.default.match(composedKey);
  if (cachedComposed) {
    const payload = await cachedComposed.json();
    payload.cache = { ...payload.cache, composed: "HIT" };
    return json(payload);
  }

  try {
    const waypointDefs = [
      { name: fromName, id: fromIdParam },
      ...viaNames.map((name, i) => ({ name, id: viaIds[i] || "" })),
      { name: toName, id: toIdParam }
    ];

    const resolvedWaypoints = await Promise.all(
      waypointDefs.map((w) =>
        w.id
          ? Promise.resolve({ id: w.id, name: w.name, ambiguous: false, alternateIds: [], cache: "SKIPPED" })
          : resolveStation(w.name, headers)
      )
    );

    for (let i = 0; i < resolvedWaypoints.length; i++) {
      if (!resolvedWaypoints[i].id) {
        return json({ ok: false, code: "station_not_found", params: { name: waypointDefs[i].name }, error: `Nie znaleziono stacji „${waypointDefs[i].name}”` }, 404);
      }
    }
    for (let i = 0; i < resolvedWaypoints.length - 1; i++) {
      if (String(resolvedWaypoints[i].id) === String(resolvedWaypoints[i + 1].id)) {
        return json({ ok: false, code: "same_stations", error: "Dwie sąsiednie stacje trasy są takie same" }, 400);
      }
    }

    const stationsDictionaryUrl = `${PLK_BASE}/dictionaries/stations?pageSize=20000`;
    const stationsDictionaryResult = await getStationNames(stationsDictionaryUrl, headers);
    const stationNames = stationsDictionaryResult.map;

    const apiLimitsList = [stationsDictionaryResult.apiLimits];
    let requestBudgetUsed = 3; // słownik stacji, ~1 getJsonCached

    let itineraries = [];
    let noConnectionFound = false;
    let partial = false;
    let plkError = false;
    let viaFailedAt = null;
    let lastDepartureToday = null;
    let cacheInfo = { stationsDictionary: stationsDictionaryResult.cache };

    if (hasVia) {
      const segmentPromises = [];
      for (let i = 0; i < resolvedWaypoints.length - 1; i++) {
        // Odcinek i odjeżdża ze stacji resolvedWaypoints[i] — jeśli to jedna
        // z nazwanych stacji "przez" (i>=1, bo resolvedWaypoints[0] to Skąd),
        // jej dodatkowe wykluczenia przewoźników DOCHODZĄ do globalnych
        // (nie zastępują ich).
        const viaIdx = i - 1;
        const override = viaIdx >= 0 ? viaOverrides[viaIdx] : null;
        const segmentExcludeSet =
          override && override.excludeCarrierSet.size
            ? new Set([...excludeCarrierSet, ...override.excludeCarrierSet])
            : excludeCarrierSet;
        segmentPromises.push(
          searchSegment({
            from: resolvedWaypoints[i],
            to: resolvedWaypoints[i + 1],
            date,
            transferMinutes,
            excludeCarrierSet: segmentExcludeSet,
            headers,
            scheduleTtl,
            stationNames
          })
        );
      }
      const segmentResults = await Promise.all(segmentPromises);
      segmentResults.forEach((s) => apiLimitsList.push(...s.apiLimitsList));
      requestBudgetUsed += segmentResults.length * 9;
      // 13.12 (TODO 219, notatka vfgmmb): odcinek z małą liczbą połączeń z ≤ 1 przesiadką (Gliwice → Cieszyn: z jedną tylko 11:23 → 15:42,
      // a z dwiema 8:55 → 11:19) — dokładamy pełne wyszukiwanie (CSA, jak bez „przez”). Gęste odcinki (≥ 8 różnych godzin przyjazdu) bez zmian.
      for (let i = 0; i < segmentResults.length; i++) {
        // liczymy różne godziny przyjazdu — kilka wariantów tego samego dojazdu (inny pociąg do Katowic, ten sam przyjazd) to nadal rzadki odcinek
        if (new Set(segmentResults[i].itineraries.map((it) => it.arrivalTime)).size >= 8) continue;
        const viaIdx = i - 1;
        const override = viaIdx >= 0 ? viaOverrides[viaIdx] : null;
        const csaSeg = await searchWithCSA({
          from: resolvedWaypoints[i],
          to: resolvedWaypoints[i + 1],
          date,
          time,
          transferMinutes,
          maxTransfers,
          excludeCarrierSet: override && override.excludeCarrierSet.size ? new Set([...excludeCarrierSet, ...override.excludeCarrierSet]) : excludeCarrierSet,
          headers,
          scheduleTtl,
          stationNames,
          maxResults: 30,
          budgetUsedSoFar: requestBudgetUsed
        });
        apiLimitsList.push(...csaSeg.apiLimitsList);
        requestBudgetUsed += csaSeg.fetchedCount * 3;
        if (csaSeg.failedFetches > 0) plkError = true;
        segmentResults[i] = { ...segmentResults[i], itineraries: pruneDominated(dedupItineraries([...segmentResults[i].itineraries, ...csaSeg.itineraries])).sort((a, b) => a.departureTime.localeCompare(b.departureTime)) };
      }
      cacheInfo = { ...cacheInfo, segments: segmentResults.map((s) => s.cache) };

      const timeFloor = minutesFromTime(time) ?? 0;
      const transferMinutesByGap = viaOverrides.map((v) => v.transferMinutes);
      const stitched = stitchViaChain(segmentResults, resolvedWaypoints, transferMinutes, timeFloor, transferMinutesByGap);
      const prunedCombos = pruneDominated(stitched.combos);
      itineraries = cut(inTime(prunedCombos).sort((a, b) => a.departureTime.localeCompare(b.departureTime)));
      if (!itineraries.length) {
        noConnectionFound = true;
        viaFailedAt = stitched.failedAt;
      }
    } else {
      const csa = await searchWithCSA({
        from: resolvedWaypoints[0],
        to: resolvedWaypoints[1],
        date,
        time,
        transferMinutes,
        maxTransfers,
        excludeCarrierSet,
        headers,
        scheduleTtl,
        stationNames,
        maxResults,
        arriveMin: arrive ? minutesFromTime(arrive) : null,
        eco,
        budgetUsedSoFar: requestBudgetUsed
      });
      apiLimitsList.push(...csa.apiLimitsList);
      requestBudgetUsed += csa.fetchedCount * 3;
      partial = !!csa.budgetExhausted;
      plkError = csa.failedFetches > 0;

      const combined = pruneDominated(dedupItineraries(csa.itineraries));
      itineraries = cut(inTime(combined).sort((a, b) => a.departureTime.localeCompare(b.departureTime)));
      noConnectionFound = itineraries.length === 0;

      // Rozróżnienie "dziś w ogóle nic nie ma" od "było, ale już odjechało" —
      // bez tego pusty wynik wygląda jak awaria, a bywa po prostu uczciwą
      // informacją "ostatni kurs dziś już minął". Sprawdzane osobnym
      // przebiegiem od początku dnia TYLKO gdy pierwszy (z progiem godziny)
      // nic nie znalazł — nie płacimy za to w normalnym przypadku.
      if (noConnectionFound && !arrive && !plkError && minutesFromTime(time) > 0) {
        const fullDay = await searchWithCSA({
          from: resolvedWaypoints[0],
          to: resolvedWaypoints[1],
          date,
          time: "00:00",
          transferMinutes,
          maxTransfers,
          excludeCarrierSet,
          headers,
          scheduleTtl,
          stationNames,
          maxResults: 50,
          budgetUsedSoFar: requestBudgetUsed
        });
        apiLimitsList.push(...fullDay.apiLimitsList);
        requestBudgetUsed += fullDay.fetchedCount * 3;
        if (fullDay.itineraries.length) {
          const latestMin = fullDay.itineraries.reduce((max, it) => {
            const d = minutesFromTime(it.departureTime);
            return d != null && d > max ? d : max;
          }, -1);
          if (latestMin >= 0) lastDepartureToday = hhmmFromMinutes(latestMin);
        }
      }
    }

    itineraries.forEach((it) => {
      it.transfer = (it.transfers && it.transfers[0]) || null;
    });

    const liveBudget = Math.max(5, 45 - requestBudgetUsed);
    const liveDelay = await enrichWithLiveDelay(eco ? itineraries.filter((it) => (it.transfers || []).length) : itineraries, date, headers, isToday && wantLive, liveBudget, transferMinutes);

    const apiLimits = mergeApiLimits(apiLimitsList);

    const counts = {
      // pociąg + autobus zastępczy to jedna przesiadka, nie „bezpośrednio” (TODO 171)
      direct: itineraries.filter((it) => it.type === "direct" && !it.legs[0].bus).length,
      transfer: itineraries.filter((it) => it.type === "transfer" || (it.type === "direct" && it.legs[0].bus)).length,
      multiTransfer: itineraries.filter((it) => it.type === "multi-transfer").length,
      via: itineraries.filter((it) => it.type === "via").length
    };

    const responsePayload = {
      ok: true,
      query: {
        from: fromName,
        to: toName,
        via: viaNames,
        date,
        time,
        ...(arrive ? { arrive } : {}),
        transferMinutes,
        maxTransfers,
        excludeCarriers: [...excludeCarrierSet],
        viaTransferMinutes: viaOverrides.map((v) => v.transferMinutes),
        viaExcludeCarriers: viaOverrides.map((v) => [...v.excludeCarrierSet])
      },
      resolvedFrom: resolvedWaypoints[0],
      resolvedTo: resolvedWaypoints[resolvedWaypoints.length - 1],
      resolvedVia: hasVia ? resolvedWaypoints.slice(1, -1) : [],
      generatedAt: new Date().toISOString(),
      counts,
      noConnectionFound,
      partial,
      plkError,
      viaFailedAt,
      lastDepartureToday,
      itineraries,
      liveDelay,
      apiLimits,
      cache: { ...cacheInfo, composed: "MISS" }
    };

    // Niepełny wynik nie może na 30 min zostać "tym" wynikiem dla tych
    // parametrów — krótki cache, kolejne zapytanie policzy go od nowa już na
    // rozgrzanym cache rozkładów.
    const composedTtl = (noConnectionFound || partial || (eco && plkError)) ? COMPOSED_CACHE_TTL_EMPTY : COMPOSED_CACHE_TTL;
    if (!(plkError && noConnectionFound)) context.waitUntil(
      caches.default.put(
        composedKey,
        new Response(JSON.stringify(responsePayload), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${composedTtl}`
          }
        })
      )
    );

    return json(responsePayload);
  } catch (error) {
    return json({ ok: false, code: "plk_error", error: "Błąd API PLK", details: error.message }, 502);
  }
}

// ============ Jeden segment (bezpośrednio + 1 przesiadka między dwiema konkretnymi, już rozwiązanymi stacjami) ============
async function searchSegment({ from, to, date, transferMinutes, excludeCarrierSet, headers, scheduleTtl, stationNames }) {
  const directUrl =
    `${PLK_BASE}/schedules?from=${encodeURIComponent(from.name)}&to=${encodeURIComponent(to.name)}` +
    `&dateFrom=${date}&dateTo=${date}`;
  const fromFullUrl =
    `${PLK_BASE}/schedules/shortened?stations=${from.id}&fullRoute=true&dateFrom=${date}&dateTo=${date}`;
  const toFullUrl =
    `${PLK_BASE}/schedules/shortened?stations=${to.id}&fullRoute=true&dateFrom=${date}&dateTo=${date}`;

  const [directResult, fromFullResult, toFullResult] = await Promise.all([
    getJsonCached(directUrl, headers, scheduleTtl),
    getJsonCached(fromFullUrl, headers, scheduleTtl),
    getJsonCached(toFullUrl, headers, scheduleTtl)
  ]);

  const directRoutes = directResult.data?.routes || [];
  const directItins = buildDirectItineraries(directRoutes, from, to, date, excludeCarrierSet, stationNames);

  const fromRoutes = fromFullResult.data?.rt || [];
  const toRoutes = toFullResult.data?.rt || [];
  const { itineraries: transferItins, reachableAfterA, reachableBeforeB } = buildTransferItineraries(
    fromRoutes,
    toRoutes,
    from,
    to,
    transferMinutes,
    stationNames,
    excludeCarrierSet,
    date
  );

  const itineraries = [...directItins, ...transferItins].sort((a, b) =>
    a.departureTime.localeCompare(b.departureTime)
  );

  return {
    itineraries,
    reachableAfterA,
    reachableBeforeB,
    fromRoutes,
    apiLimitsList: [directResult.apiLimits, fromFullResult.apiLimits, toFullResult.apiLimits],
    cache: { direct: directResult.cache, fromFullRoute: fromFullResult.cache, toFullRoute: toFullResult.cache }
  };
}

// ============ Rozwiązywanie nazwy stacji → ID ============
// PLK potrafi mieć dla jednej nazwy dwa różne ID (np. "Bohumin" — stacja po
// obu stronach granicy w jednym słowniku) — zwracamy pierwsze trafienie, ale
// oznaczamy ambiguous+alternateIds, żeby UI mogło pokazać obie opcje.
async function resolveStation(name, headers) {
  const url = `${PLK_BASE}/dictionaries/stations?search=${encodeURIComponent(name)}&pageSize=20`;
  const result = await getJsonCached(url, headers, CACHE_TTL.STATION_SEARCH);
  const stations = extractArray(result.data);
  const wanted = normalize(name);
  const exact = stations.filter((s) => normalize(s.name || s.stationName) === wanted);
  const list = exact.length ? exact : stations[0] ? [stations[0]] : [];

  if (!list.length) {
    return { id: null, name, ambiguous: false, alternateIds: [], cache: result.cache };
  }

  return {
    id: String(list[0].id ?? list[0].stationId),
    name: list[0].name || list[0].stationName,
    ambiguous: list.length > 1,
    alternateIds: list.slice(1).map((s) => String(s.id ?? s.stationId)),
    cache: result.cache
  };
}

function parseCarrierSet(csv) {
  return new Set(
    String(csv || "")
      .split(",")
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean)
  );
}

function carrierCodeOf(value) {
  return String(value || "").trim().toUpperCase();
}

// ============ Połączenia bezpośrednie ============
// PLK już filtruje `from`/`to` po swojej stronie — każda zwrócona trasa ma
// stację A przed stacją B. Wystarczy znaleźć oba indeksy i przeczytać
// godziny na nich.
function buildDirectItineraries(routes, from, to, date, excludeCarrierSet, stationNames) {
  const results = [];

  for (const r of routes) {
    if (excludeCarrierSet && excludeCarrierSet.has(carrierCodeOf(r.carrierCode))) continue;

    const stations = r.stations || [];
    const fi = stations.findIndex((s) => String(s.stationId) === String(from.id));
    if (fi < 0) continue;
    const ti = stations.findIndex((s, idx) => idx > fi && String(s.stationId) === String(to.id));
    if (ti < 0) continue;

    const boardStop = stations[fi];
    const alightStop = stations[ti];
    const depTime = shortTime(boardStop.departureTime);
    const arrTime = shortTime(alightStop.arrivalTime);
    if (!depTime || !arrTime) continue;

    const depMin = minutesFromTime(depTime);
    let arrMin = minutesFromTime(arrTime);
    let nextDay = false;
    if (arrMin < depMin) {
      arrMin += 1440;
      nextDay = true;
    }

    const train = {
      number: r.nationalNumber || "",
      category: r.commercialCategorySymbol || "",
      name: r.name || "",
      carrier: r.carrierCode || ""
    };

    const leg = {
      train,
      scheduleId: String(r.scheduleId || ""),
      orderId: String(r.orderId || ""),
      trainOrderId: String(r.trainOrderId || ""),
      board: {
        stationId: String(from.id),
        stationName: from.name,
        time: depTime,
        platform: boardStop.departurePlatform || "",
        track: boardStop.departureTrack || ""
      },
      alight: { stationId: String(to.id), stationName: to.name, time: arrTime, nextDay }
    };
    const bus = busSection(stations, fi, ti, date, (s) => stationNames.get(Number(s.stationId)) || "");
    if (bus) leg.bus = bus;
    leg.trainUrl = buildTrainUrl(leg, to.name, date);
    const af = afterStops(stations, ti, (s) => s.stationId, (s) => s.arrivalTime || s.departureTime, stationNames);
    if (af) leg.after = af;

    results.push({
      type: "direct",
      departureTime: depTime,
      arrivalTime: arrTime,
      arrivalNextDay: nextDay,
      durationMinutes: arrMin - depMin,
      legs: [leg],
      transfers: []
    });
  }

  return results;
}

// ============ Połączenia z jedną przesiadką (meet in the middle) ============
// Uwaga o granicy doby: jeśli pierwsza noga sama w sobie przekracza północ
// (jej czas przyjazdu, liczbowo, jest wcześniejszy niż czas odjazdu), taki
// przystanek świadomie NIE trafia do kandydatów na przesiadkę — dane dla
// drugiej nogi są pobierane tylko dla jednego dnia, więc nie da się
// bezpiecznie rozstrzygnąć, czy jej odjazd przypada przed czy po takim
// przejściu przez północ. To samo ograniczenie dotyczy automatycznych 2
// przesiadek i łańcucha "przez" — żadne z rozszerzeń tego nie naprawia.

// TODO 171: odcinek autobusu zastępczego w nodze (peron „BUS” w rozkładzie PLK) — leg.bus = { from, to, all } albo brak pola
// 19.12 (zgłoszenie Štramberk → Pniowiec): dalsze stacje pociągu po wysiadce (do 6, do 45 min) — Planer z komunikacją
// widzi wtedy, że ten sam pociąg jedzie do innej stacji przesiadkowej (S9 dalej z Miasteczka Śląskiego do Tarnowskich Gór).
const AFTER_MAX = 6, AFTER_MIN = 45;
function afterStops(list, ti, idOf, arrOf, stationNames) {
  const out = [], t0 = minutesFromTime(shortTime(arrOf(list[ti]) || ""));
  if (t0 == null || !isFinite(t0)) return null;
  for (let k = ti + 1; k < list.length && out.length < AFTER_MAX; k++) {
    const t = shortTime(arrOf(list[k]) || ""); if (!t) continue;
    let m = minutesFromTime(t); if (m < t0) m += 1440; if (m - t0 > AFTER_MIN) break;
    const n = stationNames.get(Number(idOf(list[k]))); if (n) out.push([String(idOf(list[k])), n, t]);
  }
  return out.length ? out : null;
}
function afterOfShort(route, alightId, boardId, stationNames) {
  const st = route.st || [], i = st.findIndex((s) => String(s.id) === String(boardId));
  const j = st.findIndex((s, k) => k > i && String(s.id) === String(alightId));
  return j < 0 ? null : afterStops(st, j, (s) => s.id, (s) => s.atm || s.dtm, stationNames);
}
function busOfShort(route, boardId, alightId, date, stationNames) {
  const st = route.st || [];
  const i = st.findIndex((s) => String(s.id) === String(boardId));
  const j = st.findIndex((s, k) => k > i && String(s.id) === String(alightId));
  return i < 0 || j < 0 ? null : busSection(st, i, j, date, (s) => stationNames.get(Number(s.id)) || "");
}

function routeKeyOf(r) {
  return `${r.sid}|${r.oid}`;
}

function trainInfoFromShort(r) {
  return {
    number: r.nn || "",
    category: r.ccs || "",
    name: r.nm || "",
    carrier: r.cc || ""
  };
}

// Mapa: ID stacji osiągalnej PO stacji `stationId` → lista kandydujących
// pierwszych nóg (kurs, godzina wejścia na pokład w `stationId`, godzina
// przyjazdu na stację-kandydata).
function buildReachableAfter(routes, stationId, excludeCarrierSet) {
  const map = new Map();

  for (const r of routes) {
    if (excludeCarrierSet && excludeCarrierSet.has(carrierCodeOf(r.cc))) continue;

    const stops = r.st || [];
    const idx = stops.findIndex((s) => String(s.id) === String(stationId));
    if (idx < 0) continue;

    const originStop = stops[idx];
    const boardTime = shortTime(originStop.dtm);
    if (!boardTime) continue; // to jest ostatni przystanek tego kursu — nie da się tu wsiąść dalej
    const boardMin = minutesFromTime(boardTime);

    for (let j = idx + 1; j < stops.length; j++) {
      const stop = stops[j];
      const arrTime = shortTime(stop.atm);
      if (!arrTime) continue;
      if (minutesFromTime(arrTime) < boardMin) continue; // przejście przez północ — pomijamy

      const key = String(stop.id);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ routeKey: routeKeyOf(r), route: r, boardTime, arrTime });
    }
  }

  return map;
}

// Mapa: ID stacji, z której da się dojechać DO stacji `stationId` → lista
// kandydujących drugich nóg (kurs, godzina odjazdu ze stacji-kandydata,
// godzina przyjazdu do `stationId`).
function buildReachableBefore(routes, stationId, excludeCarrierSet) {
  const map = new Map();

  for (const r of routes) {
    if (excludeCarrierSet && excludeCarrierSet.has(carrierCodeOf(r.cc))) continue;

    const stops = r.st || [];
    const idx = stops.findIndex((s) => String(s.id) === String(stationId));
    if (idx < 0) continue;

    const destStop = stops[idx];
    const arrAtDest = shortTime(destStop.atm);
    if (!arrAtDest) continue; // to jest pierwszy przystanek tego kursu — nikt tu nie przyjeżdża

    for (let j = 0; j < idx; j++) {
      const stop = stops[j];
      const depTime = shortTime(stop.dtm);
      if (!depTime) continue;

      const key = String(stop.id);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ routeKey: routeKeyOf(r), route: r, boardTime: depTime, arrTime: arrAtDest });
    }
  }

  return map;
}

function buildTransferItineraries(fromRoutes, toRoutes, from, to, transferMinutes, stationNames, excludeCarrierSet, date) {
  const reachableAfterA = buildReachableAfter(fromRoutes, from.id, excludeCarrierSet);
  const reachableBeforeB = buildReachableBefore(toRoutes, to.id, excludeCarrierSet);
  const results = [];

  for (const [transferStationId, leg1List] of reachableAfterA) {
    const leg2List = reachableBeforeB.get(transferStationId);
    if (!leg2List) continue;

    for (const leg1 of leg1List) {
      const arr1 = minutesFromTime(leg1.arrTime);

      for (const leg2 of leg2List) {
        if (leg1.routeKey === leg2.routeKey) continue; // ten sam kurs — to już jest "bezpośrednio"

        const dep2 = minutesFromTime(leg2.boardTime);
        const bufferMinutes = dep2 - arr1;
        if (bufferMinutes < transferMinutes || bufferMinutes > MAX_TRANSFER_WAIT_MINUTES) continue;

        let arr2 = minutesFromTime(leg2.arrTime);
        let nextDay = false;
        if (arr2 < dep2) {
          arr2 += 1440;
          nextDay = true;
        }

        const transferStationName =
          stationNames.get(Number(transferStationId)) || `Stacja ${transferStationId}`;

        const leg1Info = {
          train: trainInfoFromShort(leg1.route),
          scheduleId: String(leg1.route.sid || ""),
          orderId: String(leg1.route.oid || ""),
          trainOrderId: String(leg1.route.toid || ""),
          board: { stationId: String(from.id), stationName: from.name, time: leg1.boardTime },
          alight: {
            stationId: transferStationId,
            stationName: transferStationName,
            time: leg1.arrTime,
            nextDay: false
          }
        };
        const bus1 = busOfShort(leg1.route, from.id, transferStationId, date, stationNames);
        if (bus1) leg1Info.bus = bus1;
        leg1Info.trainUrl = buildTrainUrl(leg1Info, transferStationName, null);

        const leg2Info = {
          train: trainInfoFromShort(leg2.route),
          scheduleId: String(leg2.route.sid || ""),
          orderId: String(leg2.route.oid || ""),
          trainOrderId: String(leg2.route.toid || ""),
          board: { stationId: transferStationId, stationName: transferStationName, time: leg2.boardTime },
          alight: { stationId: String(to.id), stationName: to.name, time: leg2.arrTime, nextDay }
        };
        const bus2 = busOfShort(leg2.route, transferStationId, to.id, date, stationNames);
        if (bus2) leg2Info.bus = bus2;
        leg2Info.trainUrl = buildTrainUrl(leg2Info, to.name, null);
        const af2 = afterOfShort(leg2.route, to.id, transferStationId, stationNames);
        if (af2) leg2Info.after = af2;

        results.push({
          type: "transfer",
          departureTime: leg1.boardTime,
          arrivalTime: leg2.arrTime,
          arrivalNextDay: nextDay,
          durationMinutes: arr2 - minutesFromTime(leg1.boardTime),
          legs: [leg1Info, leg2Info],
          transfers: [{ stationId: transferStationId, stationName: transferStationName, bufferMinutes, ok: true }]
        });
      }
    }
  }

  return { itineraries: dedupItineraries(results), reachableAfterA, reachableBeforeB };
}

// ============ Przesiadki "przez" wskazane stacje — sklejanie segmentów ============
// Każdy segment (from→via1, via1→via2, ..., viaN→to) to już policzone
// bezpośrednio+1 przesiadka. Sklejamy z ograniczonym DFS: bez segmentu 0
// bierzemy kandydatów od zadanej godziny w górę; dla kolejnych segmentów
// okno [poprzedni przyjazd + bufor, poprzedni przyjazd + max. oczekiwanie].
// Żadnych nowych zapytań — to czyste porównania w pamięci na już pobranych
// listach, więc nawet pełne przeszukanie (max VIA_SCAN_WINDOW^segmenty) jest
// trywialne obliczeniowo.
function stitchViaChain(segmentResults, waypoints, transferMinutes, timeFloor, transferMinutesByGap) {
  const n = segmentResults.length;
  const combos = [];
  // Brama segIdx odpowiada stacji "przez" waypoints[segIdx+1] (dokładnie ta,
  // z której odjeżdża KOLEJNY odcinek) — jej nadpisanie (jeśli podane)
  // zastępuje globalny czas na przesiadkę WYŁĄCZNIE na tym złączeniu.
  function gapTransferMinutes(segIdx) {
    const override = transferMinutesByGap && transferMinutesByGap[segIdx];
    return override != null ? override : transferMinutes;
  }

  // Samo okienko "pierwsze VIA_SCAN_WINDOW wg godziny odjazdu" potrafi
  // całkowicie wyciąć bezpośrednie połączenie: meet-in-the-middle dla
  // jednego wczesnego pierwszego skoku generuje OSOBNĄ pozycję na każdą
  // pasującą drugą nogę (ten sam odjazd, różne przesiadki) — kilkadziesiąt
  // takich wariantów potrafi zapchać okno, zanim dojdzie do jednego,
  // dużo lepszego bezpośredniego kursu odjeżdżającego kilkadziesiąt minut
  // później. Złapane na żywo: Katowice→Gliwice, gdzie bezpośredni kurs o
  // 15:35 (0 przesiadek) nie mieścił się w oknie zdominowanym przez
  // kilkadziesiąt wariantów przesiadkowych odjeżdżających 14:40-15:28.
  // Bezpośrednie trafienia są rzadkie i tanie do zachowania w całości — nie
  // powinny w ogóle podlegać temu sufitowi. Osobny, dużo luźniejszy sufit
  // (DIRECT_SCAN_WINDOW) tylko jako zabezpieczenie przed naprawdę skrajnym
  // przypadkiem (korytarz z dziesiątkami bezpośrednich kursów dziennie),
  // żeby DFS nie eksplodował — w praktyce prawie nigdy nie powinien zadziałać.
  function candidatesAt(segIdx, floor, ceil) {
    const inWindow = segmentResults[segIdx].itineraries.filter((it) => {
      const d = minutesFromTime(it.departureTime);
      return d != null && d >= floor && d <= ceil;
    });
    const direct = inWindow.filter((it) => it.type === "direct").slice(0, DIRECT_SCAN_WINDOW);
    const rest = inWindow.filter((it) => it.type !== "direct").slice(0, VIA_SCAN_WINDOW);
    return [...direct, ...rest].sort((a, b) => a.departureTime.localeCompare(b.departureTime));
  }

  function dfs(segIdx, floor, ceil, chosen) {
    if (segIdx === n) {
      combos.push([...chosen]);
      return;
    }
    const cands = candidatesAt(segIdx, floor, segIdx === 0 ? Infinity : ceil);
    for (const cand of cands) {
      const dep = minutesFromTime(cand.departureTime);
      const arr = dep + cand.durationMinutes;
      chosen.push(cand);
      dfs(segIdx + 1, arr + gapTransferMinutes(segIdx), arr + MAX_TRANSFER_WAIT_MINUTES, chosen);
      chosen.pop();
    }
  }

  // 13.12 (TODO 219, notatka vfgmmb): rzadki dalszy odcinek (Gliwice → Cieszyn, pierwszy kurs 8:55) przy wyszukiwaniu „od 00:00” —
  // okno VIA_SCAN_WINDOW najwcześniejszych kursów pierwszego odcinka kończyło się przed nim (czekanie > MAX_TRANSFER_WAIT_MINUTES).
  // Gdy nic się nie złożyło, przesuwamy okno pierwszego odcinka na kolejne kursy (najwyżej 8 razy).
  // Po znalezieniu czegoś szukamy dalej, dopóki późniejszy odjazd może jeszcze dać wcześniejszy przyjazd
  // (bez tego wychodziło 06:12 → 15:42 przez Częstochowę zamiast późniejszego, krótszego wyjazdu).
  const comboArr = (chosen) => { let t = -Infinity; for (const c of chosen) { let d = minutesFromTime(c.departureTime); while (d < t) d += 1440; t = d + c.durationMinutes; } return t; };
  let floor0 = timeFloor;
  for (let tries = 0; tries < 8; tries++) {
    const had = combos.length;
    dfs(0, floor0, Infinity, []);
    const c = candidatesAt(0, floor0, Infinity);
    if (!c.length) break;
    floor0 = minutesFromTime(c[c.length - 1].departureTime) + 1;
    if (combos.length) {
      const best = Math.min(...combos.map(comboArr));
      if (floor0 >= best || (had && combos.length === had)) break;
    }
  }

  let failedAt = null;
  if (!combos.length) {
    let floor = timeFloor;
    let ceil = Infinity;
    for (let i = 0; i < n; i++) {
      const cands = candidatesAt(i, floor, i === 0 ? Infinity : ceil);
      if (!cands.length) {
        failedAt = waypoints[i].name;
        break;
      }
      const best = cands[0];
      const dep = minutesFromTime(best.departureTime);
      const arr = dep + best.durationMinutes;
      floor = arr + gapTransferMinutes(i);
      ceil = arr + MAX_TRANSFER_WAIT_MINUTES;
    }
  }

  return { combos: dedupItineraries(combos.map((chosen) => combineViaChain(chosen, waypoints))), failedAt };
}

function combineViaChain(chosen, waypoints) {
  const legs = [...chosen[0].legs];
  // gaps[k] opisuje przerwę między legs[k] i legs[k+1] — albo prawdziwe
  // złączenie segmentów (stacja "przez"), albo przesiadka WEWNĄTRZ
  // pojedynczego segmentu (gdy ten segment sam w sobie był typu "transfer").
  const gaps = [...(chosen[0].transfers || [])];
  let runningArr = minutesFromTime(chosen[0].departureTime) + chosen[0].durationMinutes;

  for (let i = 1; i < chosen.length; i++) {
    let dep = minutesFromTime(chosen[i].departureTime);
    while (dep < runningArr) dep += 1440;
    const bufferMinutes = dep - runningArr;
    const viaStation = waypoints[i];
    gaps.push({ stationId: String(viaStation.id), stationName: viaStation.name, bufferMinutes, ok: true });
    legs.push(...chosen[i].legs);
    gaps.push(...(chosen[i].transfers || []));
    runningArr = dep + chosen[i].durationMinutes;
  }

  const totalDuration = runningArr - minutesFromTime(chosen[0].departureTime);
  const arrivalNextDay = runningArr >= 1440;

  // Ten sam fizyczny kurs bywa jednocześnie "ostatnią nogą" jednego segmentu
  // i "pierwszą nogą" następnego — jedzie dalej przez wymuszoną stację
  // "przez", pasażer wcale nie wysiada. Scalamy sąsiednie nogi tego samego
  // kursu w jedną, usuwając sztuczną przesiadkę między nimi.
  let k = 0;
  while (k < legs.length - 1) {
    if (legs[k].scheduleId === legs[k + 1].scheduleId && legs[k].orderId === legs[k + 1].orderId) {
      const bus = joinBus(legs[k].bus, legs[k + 1].bus);
      legs[k] = { ...legs[k], alight: legs[k + 1].alight, ...(bus ? { bus } : {}) };
      legs.splice(k + 1, 1);
      gaps.splice(k, 1);
    } else {
      k++;
    }
  }

  return {
    type: "via",
    departureTime: chosen[0].departureTime,
    arrivalTime: hhmmFromMinutes(runningArr),
    arrivalNextDay,
    durationMinutes: totalDuration,
    legs,
    transfers: gaps
  };
}

// ============ Connection Scan Algorithm (bez „przez”) ============
// Zamiast heurystyki "zgadnij, które stacje pośrednie są ważne i ogranicz
// się do garstki kandydatów rankingowanych po jakiejś metryce" (źródło
// całej serii błędów w tej sesji: ranking zaniżał prawdziwe węzły, sufity
// na granicę/listę wariantów ucinały właściwy kurs) — CSA przetwarza
// WSZYSTKIE pobrane dotąd połączenia w jednym przejściu, bez żadnego
// sztywnego limitu kandydatów. Jedyne ograniczenie to to, ILE stacji w ogóle
// zdążyliśmy pobrać z PLK (realny koszt sieciowy/CPU Workera) — nie które z
// nich "wyglądają" na ważne.
//
// Etykieta wielokryterialna: labels[stacja][k] = najwcześniejszy przyjazd
// przy DOKŁADNIE k wsiadaniach na pokład (k=0 to sama stacja źródłowa,
// k=1 to bezpośrednio, k=2 to 1 przesiadka, itd. — więc "do N przesiadek"
// odpowiada k=1..N+1). Ten sam fizyczny kurs, raz "wsiadany", jedzie dalej
// za darmo (bez buforu) aż do wysiadki — klasyczna właściwość CSA.
// railDate (TODO 171): „tylko bezpośrednie” — odcinki autobusu zastępczego w tym dniu pomijamy, zostają prawdziwe pociągi
// ix (TODO 194, 16.12): numery zamiast napisów — stacje (ix.st) i kursy (ix.tr) w obrębie jednego wyszukiwania
function stopNo(ix, id) {
  const key = String(id);
  let n = ix.st.get(key);
  if (n === undefined) { n = ix.ids.length; ix.st.set(key, n); ix.ids.push(key); }
  return n;
}
// minuty z „GG:MM…” albo „RRRR-MM-DDTGG:MM…”, -1 = brak; nietypowe zapisy jak dawniej przez shortTime
function fastMin(v) {
  if (!v) return -1;
  if (typeof v === "string") {
    const p = v.charCodeAt(2) === 58 ? 0 : v.charCodeAt(10) === 84 && v.charCodeAt(13) === 58 ? 11 : -1;
    if (p >= 0) {
      const a = v.charCodeAt(p) - 48, b = v.charCodeAt(p + 1) - 48, c = v.charCodeAt(p + 3) - 48, d = v.charCodeAt(p + 4) - 48;
      if (a >= 0 && a < 10 && b >= 0 && b < 10 && c >= 0 && c < 10 && d >= 0 && d < 10) return (a * 10 + b) * 60 + c * 10 + d;
    }
  }
  const t = shortTime(v);
  return t ? minutesFromTime(t) : -1;
}
// stabilne sortowanie po minucie odjazdu (kubełki 0…1439) — ten sam wynik co sort((a, b) => a.depMin - b.depMin)
function sortByDep(conns) {
  let max = 0;
  for (const c of conns) if (c.depMin > max) max = c.depMin;
  const at = new Int32Array(max + 2), out = new Array(conns.length);
  for (const c of conns) at[c.depMin + 1]++;
  for (let i = 1; i < at.length; i++) at[i] += at[i - 1];
  for (const c of conns) out[at[c.depMin]++] = c;
  return out;
}

function flattenConnections(routes, excludeCarrierSet, railDate, ix) {
  const conns = [];
  for (const r of routes) {
    if (excludeCarrierSet && excludeCarrierSet.has(carrierCodeOf(r.cc))) continue;
    const stops = r.st || [];
    // UWAGA: ten sam obiekt trasy (sid/oid) bywa w środku PRZENUMEROWANY
    // (np. 46541 staje się 46540 bez zmiany sid/oid) — Portal Pasażera
    // liczy to jako przesiadkę. Świadomie NIE traktujemy zmiany numeru jako
    // granicy kursu: sprawdzone na żywo na dwóch przykładach (Katowice
    // 43052→43053: 30 sekund przerwy; Lubliniec 46541→46540: ~2,5 min) —
    // oba to ewidentnie ten sam fizyczny pociąg, nie realna przesiadka.
    // Próba rozdzielenia po numerze (v2.0, cofnięta) naprawiała zgłoszony
    // przykład, ale psuła inny (Katowice→Kraków Główny), bo nie potrafimy
    // z tych danych odróżnić "kosmetyczne przenumerowanie" od prawdziwej
    // zmiany składu — a krótkie odstępy w OBU zbadanych przypadkach
    // wskazują, że to pierwsze jest normą, nie wyjątkiem.
    const tripId = r.sid + "|" + r.oid;
    const tn = ix.tr++;
    let depMin = -1, depNo = -1;
    // Niektóre przystanki w środku trasy mają puste `dtm` (brak odjazdu) —
    // najpewniej punkty "tylko wysiadanie" (por. /dictionaries/stop-types),
    // gdzie PLK nie publikuje czasu odjazdu, bo nikt stamtąd nie wsiada.
    // Złapane na żywo: Nałęczów→Lublin Główny (IC 6202/BOLKO) ma taki
    // przystanek pośrodku (262848, tylko atm) — łączenie WYŁĄCZNIE sąsiednich
    // przystanków i-i+1 gubiło tam całą dalszą część trasy, bo stops[i].dtm
    // było puste: CSA przestawało "widzieć" kontynuację fizycznego kursu i
    // wymyślało zbędną przesiadkę zamiast zostawić pasażera w tym samym
    // pociągu. Dlatego łączymy OSTATNI przystanek z sensownym odjazdem z
    // KAŻDYM kolejnym przystankiem mającym sensowny przyjazd — przystanki bez
    // własnego odjazdu są przezroczyste (nie przerywają łańcucha), ale wciąż
    // tworzą normalny "cel" skoku, gdyby ktoś akurat tam wysiadał.
    let depIdx = -1;
    for (let i = 0; i < stops.length; i++) {
      const dtm = fastMin(stops[i].dtm);
      const no = stopNo(ix, stops[i].id);
      if (depIdx !== -1) {
        const arrMin = fastMin(stops[i].atm);
        if (arrMin >= depMin) { // przejście przez północ na JEDNYM skoku — pomijamy, jak dotąd
          const byBus = railDate && ((busFlag(stops[depIdx], railDate) & 2) || (busFlag(stops[i], railDate) & 1));
          if (!byBus) conns.push({ depStop: ix.ids[depNo], depMin, arrStop: ix.ids[no], arrMin, tripId, route: r, dn: depNo, an: no, tn });
        }
      }
      if (dtm >= 0) { depIdx = i; depMin = dtm; depNo = no; }
    }
  }
  return conns;
}

// TODO 194 (16.12): ten sam algorytm co wcześniej, ale na tablicach liczb zamiast map z napisami, od pierwszego odjazdu po
// sourceMin (wyszukiwanie połówkowe), a gdy znamy stację docelową (destId) — tylko do chwili, gdy późniejsze odjazdy nie mogą już
// poprawić przyjazdu. Wynik identyczny, sprawdzony na pełnym rozkładzie krajowym ze starą wersją.
const CSA_INF = 1e9;
function runMultiLabelCSA(sortedConnections, sourceId, sourceMin, maxTransfers, transferMinutes, ix, destId) {
  const SIZE = maxTransfers + 2, N = ix.ids.length;
  const labels = new Int32Array(N * SIZE).fill(CSA_INF);
  const parent = new Array(N * SIZE);
  const tOut = new Int8Array(ix.tr), tLevel = new Int8Array(ix.tr), tMin = new Int16Array(ix.tr), tStop = new Int32Array(ix.tr);
  const src = stopNo(ix, sourceId), dest = destId == null ? -1 : stopNo(ix, destId);
  const seen = new Uint8Array(N + 2), order = [src];
  if (src >= N || dest >= N) return { labels: new Int32Array(ix.ids.length * SIZE).fill(CSA_INF), parent, order, SIZE };
  seen[src] = 1;
  for (let k = 0; k < SIZE; k++) labels[src * SIZE + k] = sourceMin;
  let bestDest = CSA_INF;
  let lo = 0, hi = sortedConnections.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedConnections[mid].depMin < sourceMin) lo = mid + 1; else hi = mid; }

  for (let ci = lo; ci < sortedConnections.length; ci++) {
    const c = sortedConnections[ci];
    if (c.depMin > bestDest) break;
    // Na KAŻDYM przystanku kursu (nie tylko pierwszym napotkanym w tej
    // pętli) sprawdzamy, czy wsiadanie WŁAŚNIE TU dałoby MNIEJ przesiadek
    // niż poziom, na którym kurs został już "złapany" wcześniej — bez tego
    // silnik gubił możliwość wsiadania PÓŹNIEJ, ale BLIŻEJ POCZĄTKU trasy
    // (złapany na żywo przykład: kurs odjeżdżający z Chorzowa Miasto o
    // 12:34 wraca też przez stację źródłową o 12:53 — tam wsiadałoby się
    // z zerem przesiadek zamiast jechać tam najpierw innym pociągiem i
    // dopiero w Chorzowie Mieście łapać ten sam kurs z 1 przesiadką,
    // czyli dosłownie jechać ten sam odcinek dwa razy).
    const base = c.dn * SIZE, limit = c.dn === src ? c.depMin : c.depMin - transferMinutes;
    let fresh = -1;
    if (seen[c.dn]) for (let k = 0; k < SIZE - 1; k++) if (labels[base + k] <= limit) { fresh = k; break; }
    let out = tOut[c.tn];
    if (!out || (fresh >= 0 && tLevel[c.tn] > fresh)) {
      if (fresh < 0) continue;
      out = tOut[c.tn] = fresh + 1; tLevel[c.tn] = fresh; tMin[c.tn] = c.depMin; tStop[c.tn] = c.dn;
    }
    if (!seen[c.an]) { seen[c.an] = 1; order.push(c.an); }
    const at = c.an * SIZE + out;
    if (c.arrMin < labels[at]) {
      labels[at] = c.arrMin;
      parent[at] = { tripId: c.tripId, route: c.route, boardStop: ix.ids[tStop[c.tn]], boardMin: tMin[c.tn], boardLevel: tLevel[c.tn], alightStop: c.arrStop, alightMin: c.arrMin };
      if (c.an === dest && c.arrMin < bestDest) bestDest = c.arrMin;
    }
  }
  return { labels, parent, order, SIZE };
}

function reconstructPath(run, destId, ix) {
  const { labels, parent, SIZE } = run;
  let cur = stopNo(ix, destId), bestK = 0, bestArr = CSA_INF;
  for (let k = 1; k < SIZE; k++) {
    const v = labels[cur * SIZE + k];
    if (v < bestArr) { bestArr = v; bestK = k; }
  }
  if (!bestK) return null;
  const legs = [];
  let curK = bestK;
  while (curK > 0) {
    const p = parent[cur * SIZE + curK];
    if (!p) return null;
    legs.unshift(p);
    cur = stopNo(ix, p.boardStop);
    curK = p.boardLevel;
  }
  return legs;
}

// Jedno uruchomienie CSA daje TYLKO najlepszy (najwcześniejszy) przyjazd od
// zadanej godziny w górę. Żeby dostać kilka różnych, sensownych odjazdów w
// ciągu dnia (czego oczekuje użytkownik — i co pokazuje sam portal PLK),
// uruchamiamy ponownie z progiem tuż po odjeździe poprzednio znalezionego
// wariantu — klasyczna technika "profile search przez powtórzenia".
const CSA_FLOOR_ADVANCE_MAX_ITERATIONS = 40;

function findMultipleItineraries(sortedConnections, sourceId, destId, floorMin, maxTransfers, transferMinutes, maxResults, ix) {
  const results = [];
  let curFloor = floorMin;
  let iterations = 0;
  while (results.length < maxResults && iterations < CSA_FLOOR_ADVANCE_MAX_ITERATIONS && curFloor <= 1439) {
    iterations++;
    const legs = reconstructPath(runMultiLabelCSA(sortedConnections, sourceId, curFloor, maxTransfers, transferMinutes, ix, destId), destId, ix);
    if (!legs || !legs.length) break;
    results.push(legs);
    curFloor = legs[0].boardMin + 1;
  }
  return results;
}

function csaLegsToItinerary(legs, from, to, stationNames, date) {
  const legInfos = legs.map((l, i) => {
    const boardId = l.boardStop;
    const alightId = l.alightStop;
    const boardName = boardId === String(from.id) ? from.name : stationNames.get(Number(boardId)) || `Stacja ${boardId}`;
    const alightName = alightId === String(to.id) ? to.name : stationNames.get(Number(alightId)) || `Stacja ${alightId}`;
    const info = {
      train: trainInfoFromShort(l.route),
      scheduleId: String(l.route.sid || ""),
      orderId: String(l.route.oid || ""),
      trainOrderId: String(l.route.toid || ""),
      board: { stationId: String(boardId), stationName: boardName, time: hhmmFromMinutes(l.boardMin), nextDay: false },
      alight: { stationId: String(alightId), stationName: alightName, time: hhmmFromMinutes(l.alightMin), nextDay: false }
    };
    const bus = busOfShort(l.route, boardId, alightId, date, stationNames);
    if (bus) info.bus = bus;
    info.trainUrl = buildTrainUrl(info, alightName, null);
    if (i === legs.length - 1) { const af = afterOfShort(l.route, alightId, boardId, stationNames); if (af) info.after = af; }
    return info;
  });

  const transfers = [];
  for (let i = 0; i < legInfos.length - 1; i++) {
    transfers.push({
      stationId: legInfos[i].alight.stationId,
      stationName: legInfos[i].alight.stationName,
      bufferMinutes: legs[i + 1].boardMin - legs[i].alightMin,
      ok: true
    });
  }

  const depMin = legs[0].boardMin;
  const arrMin = legs[legs.length - 1].alightMin;

  return {
    type: legs.length === 1 ? "direct" : legs.length === 2 ? "transfer" : "multi-transfer",
    departureTime: hhmmFromMinutes(depMin),
    arrivalTime: hhmmFromMinutes(arrMin),
    arrivalNextDay: false,
    durationMinutes: arrMin - depMin,
    legs: legInfos,
    transfers
  };
}

// Odkrywanie: zamiast rankingu kandydatów WEDŁUG WAŻNOŚCI (to był błąd
// poprzedniej heurystyki), po każdym przebiegu CSA pytamy PLK o stacje,
// które CSA uznało za osiągalne (w limicie przesiadek), a których jeszcze
// nie znamy. Jedyne ograniczenie to realny koszt — a znaleziony na żywo
// (2026-10-13) prawdziwy komunikat błędu PLK-owych fetchy to dosłownie
// "Too many subrequests by single Worker invocation": twardy, PLATFORMOWY
// limit Cloudflare na liczbę pod-zapytań w jednym wywołaniu Workera (ten sam
// limit, który dawno temu udokumentowano w departures.js jako 50). Jeden
// getJsonCached kosztuje do 3 subrequestów (cache.match+fetch+cache.put) przy
// "cache miss" — a odkrywanie CSA bez sztywnego sufitu potrafiło wygenerować
// 235 prób pobrania w JEDNYM żądaniu (do 705 subrequestów!). To nie ranking
// ani zawodność sieci — to fizyczna ściana. Śledzimy więc RZECZYWISTE zużycie
// (hit=1/miss=3, jak w budżecie subrequestów gdzie indziej w tym pliku) i
// przycinamy liczbę kandydatów na rundę do tego, na co realnie starcza —
// a gdy trzeba wybierać, pierwszeństwo mają stacje z NAJWCZEŚNIEJSZYM
// możliwym przyjazdem (blisko w czasie od źródła), nie "ile tras tamtędy
// przechodzi" (to właśnie ten ranking systematycznie zaniżał prawdziwe
// węzły w poprzedniej heurystyce).
const CSA_ROUTE_VOLUME_CEILING = 6000;
const CSA_DISCOVERY_MAX_ROUNDS = 6;
// Bezpieczny sufit NA CAŁE żądanie: słownik stacji (~3) + A+B (~6) już
// zużywają część z 50 — zostawiamy margines na ewentualne wzbogacenie o czas
// rzeczywisty po zakończeniu wyszukiwania.
const CSA_SUBREQUEST_CEILING = 46;
// PLK API przyjmuje WIELE stacji naraz w jednym `stations=id1,id2,...`
// (zweryfikowane na żywo: 35 stacji w jednym zapytaniu, ~1,5 MB, ~1,1 s,
// zero błędów) — kosztuje to TYLE SAMO co jedna stacja (1-3 subrequesty),
// bo limit Cloudflare liczy WYWOŁANIA, nie stacje w parametrze. Wcześniej
// każdy kandydat kosztował osobne wywołanie, więc budżet 46 subrequestów
// wystarczał na raptem ~12-14 stacji łącznie w całym wyszukiwaniu — za mało
// dla relacji wymagających dalszych węzłów (np. Katowice dla tras
// przechodzących przez Śląsk). Łączenie całej tury w jedno zapytanie
// zostawia budżet na kilkukrotnie więcej odkrytych stacji.
const CSA_CANDIDATES_PER_ROUND = 30;

async function searchWithCSA({
  from,
  to,
  date,
  time,
  transferMinutes,
  maxTransfers,
  excludeCarrierSet,
  headers,
  scheduleTtl,
  stationNames,
  maxResults,
  arriveMin = null,
  eco = false,
  budgetUsedSoFar = 9
}) {
  const apiLimitsList = [];
  const fetchedIds = new Set();
  const seenRouteKeys = new Set();
  let allConnections = [];
  const ix = { st: new Map(), ids: [], tr: 0 };
  let totalRoutesVolume = 0;
  let fetchedCount = 0;
  let subrequestsUsed = budgetUsedSoFar;
  // Odkrywanie przerwane limitem subrequestów (a nie dlatego, że nie było już
  // czego szukać) — przy zimnym cache (pudło = 3 subrequesty zamiast 1) dzieje
  // się to wcześniej, więc to samo zapytanie potrafiło dać różne wyniki
  // zależnie od tego, co akurat było w cache. Wynik oznaczamy jako niepełny.
  let budgetExhausted = false;
  let failedFetches = 0;

  async function fetchAndAdd(ids) {
    const toFetch = ids.filter((id) => !fetchedIds.has(id));
    if (!toFetch.length) return 0;
    toFetch.forEach((id) => fetchedIds.add(id));
    fetchedCount += toFetch.length;
    const url = `${PLK_BASE}/schedules/shortened?stations=${toFetch.join(",")}&fullRoute=true&dateFrom=${date}&dateTo=${date}`;
    let result = null, busy = false;
    try {
      result = await getJsonCached(url, headers, scheduleTtl);
    } catch (e) {
      result = null;
      busy = /HTTP 429/.test(String(e && e.message));
    }
    subrequestsUsed += result ? (result.cache === "HIT" ? 1 : 3) : 3;
    // notatka 25.11: chwilowy błąd PLK dawał po cichu „Nie znaleziono połączenia” — jedna ponowna próba, potem flaga dla użytkownika
    if (!result && CSA_SUBREQUEST_CEILING - subrequestsUsed >= 3) {
      if (eco && busy) await new Promise((r) => setTimeout(r, 2000));
      try { result = await getJsonCached(url, headers, scheduleTtl); } catch (e) { result = null; }
      subrequestsUsed += 3;
    }
    if (!result) { failedFetches++; return 0; }
    apiLimitsList.push(result.apiLimits);
    const routes = (result.data?.rt || []).filter((r) => {
      const key = r.sid + "|" + r.oid;
      if (seenRouteKeys.has(key)) return false;
      seenRouteKeys.add(key);
      return true;
    });
    totalRoutesVolume += routes.length;
    allConnections = mergeByDep(allConnections, sortByDep(flattenConnections(routes, excludeCarrierSet, maxTransfers === 0 ? date : "", ix)));
    return toFetch.length;
  }

  await fetchAndAdd([String(from.id), String(to.id)]);

  // Stacje z bezpośrednim skokiem DO B (już wiemy z pełnodniowego rozkładu B,
  // pobranego wyżej za darmo) to zwykle krytyczne, "wąskie gardło" węzły —
  // dla niektórych relacji (np. Tarnowskie Góry→Wisła Głębce) WSZYSTKIE
  // sensowne trasy przechodzą przez JEDEN taki węzeł (tam: Katowice), bez
  // żadnej równoległej alternatywy. Jeśli zabraknie budżetu i TEN węzeł nie
  // zdąży się pobrać, wynik spada do zera zamiast tylko się zubożyć — złapane
  // na żywym przykładzie. Dajemy im pierwszeństwo przed zwykłym sortowaniem
  // "najwcześniejszy przyjazd", żeby budżet subrequestów trafiał w nie, zanim
  // się wyczerpie na mniej krytycznych stacjach.
  const directPredecessorsOfB = new Set(
    allConnections.filter((c) => c.arrStop === String(to.id)).map((c) => c.depStop)
  );

  const floorMin = minutesFromTime(time) ?? 0;
  let round = 0;
  while (round < CSA_DISCOVERY_MAX_ROUNDS && totalRoutesVolume < CSA_ROUTE_VOLUME_CEILING) {
    // Prawdziwy, twardy limit Cloudflare na subrequesty (patrz komentarz przy
    // stałych) — cała tura to TERAZ jedno połączone zapytanie (do
    // CSA_CANDIDATES_PER_ROUND stacji naraz), więc koszt tury jest stały
    // (3 przy pudle cache'a, 1 przy trafieniu), niezależny od tego, ile
    // stacji się w niej mieści.
    if (CSA_SUBREQUEST_CEILING - subrequestsUsed < 3) { budgetExhausted = true; break; }

    round++;
    const sorted = allConnections;   // już posortowane (mergeByDep)
    const { labels, order, SIZE } = runMultiLabelCSA(sorted, String(from.id), floorMin, maxTransfers, transferMinutes, ix);
    const frontier = [];
    for (const no of order) {
      const stationId = ix.ids[no];
      if (fetchedIds.has(stationId)) continue;
      let earliest = CSA_INF;
      for (let k = 0; k < SIZE; k++) if (labels[no * SIZE + k] < earliest) earliest = labels[no * SIZE + k];
      if (earliest !== CSA_INF) frontier.push([stationId, earliest]);
    }
    if (!frontier.length) break;
    // Gdy trzeba przyciąć do budżetu: najpierw stacje bezpośrednio łączące
    // się z B (patrz komentarz przy directPredecessorsOfB — to one bywają
    // jedynym, krytycznym węzłem bez żadnej alternatywy), potem reszta wg
    // najwcześniejszego osiągalnego przyjazdu — nie "najwięcej tras przez
    // nie przechodzi" (to właśnie ten ranking zaniżał prawdziwe węzły w
    // poprzedniej heurystyce).
    frontier.sort((a, b) => {
      const aCrit = directPredecessorsOfB.has(a[0]) ? 0 : 1;
      const bCrit = directPredecessorsOfB.has(b[0]) ? 0 : 1;
      if (aCrit !== bCrit) return aCrit - bCrit;
      return a[1] - b[1];
    });
    const roundIds = frontier.slice(0, CSA_CANDIDATES_PER_ROUND).map(([id]) => id);
    if (!roundIds.length) break;
    const added = await fetchAndAdd(roundIds);
    if (!added) break;
  }

  const sortedFinal = allConnections;   // już posortowane (mergeByDep)
  const findFrom = (floor) => findMultipleItineraries(
    sortedFinal,
    String(from.id),
    String(to.id),
    floor,
    maxTransfers,
    transferMinutes,
    maxResults,
    ix
  );
  // arrive (TODO 184): najpierw ostatnie 2,5 h przed godziną przyjazdu, a gdy mało wyników — całe okno; te same pobrane rozkłady
  const near = arriveMin == null ? floorMin : Math.max(floorMin, arriveMin - 150);
  let rawLegs = findFrom(near);
  if (near > floorMin && rawLegs.filter((l) => l[l.length - 1].alightMin <= arriveMin).length < 3) rawLegs = findFrom(floorMin).concat(rawLegs);
  // CSA zwraca dla każdego progu godzinowego tylko NAJWCZEŚNIEJSZY przyjazd,
  // więc wolniejszy pociąg bezpośredni, który wyprzedza szybszy (albo
  // wariant z przesiadką), w ogóle nie trafiał do wyników — zgłoszone na
  // żywo: Os 40678 Katowice 15:01 → Częstochowa 16:57 (Portal Pasażera go
  // pokazuje). Wszystkie bezpośrednie kursy A→B od zadanej godziny
  // dokładamy osobno; dedupItineraries usuwa te, które CSA już znalazło.
  const directLegs = findAllDirectLegs(sortedFinal, String(from.id), String(to.id), floorMin);
  const itineraries = rawLegs.concat(directLegs).map((legs) => csaLegsToItinerary(legs, from, to, stationNames, date));

  return { itineraries, apiLimitsList, fetchedCount, budgetExhausted, failedFetches };
}

// scalenie dwóch list posortowanych po depMin (stabilne: przy remisie najpierw starsze — jak dawniej concat + sort)
function mergeByDep(a, b) {
  if (!a.length) return b;
  if (!b.length) return a;
  const out = new Array(a.length + b.length);
  let i = 0, j = 0, k = 0;
  while (i < a.length && j < b.length) out[k++] = b[j].depMin < a[i].depMin ? b[j++] : a[i++];
  while (i < a.length) out[k++] = a[i++];
  while (j < b.length) out[k++] = b[j++];
  return out;
}

function findAllDirectLegs(sortedConnections, sourceId, destId, floorMin) {
  const boards = new Map();
  for (const c of sortedConnections) {
    if (c.depStop === sourceId && c.depMin >= floorMin && !boards.has(c.tripId)) boards.set(c.tripId, c);
  }
  const results = [];
  const done = new Set();
  for (const c of sortedConnections) {
    if (c.arrStop !== destId || done.has(c.tripId)) continue;
    const b = boards.get(c.tripId);
    if (!b || c.arrMin < b.depMin) continue;
    done.add(c.tripId);
    results.push([{ tripId: c.tripId, route: c.route, boardStop: sourceId, boardMin: b.depMin, boardLevel: 0, alightStop: destId, alightMin: c.arrMin }]);
  }
  return results;
}

// ============ Deduplikacja ============
// Ta sama para/trójka kursów potrafi mieć kilka wspólnych przystanków z
// rzędu (pociągi jadą równolegle przez kilka stacji, zanim się rozjadą) —
// bez tego ta sama, w istocie jedna, przesiadka powielałaby się kilkanaście
// razy, tylko z inną stacją zmiany. Zostaje jeden reprezentant na zestaw
// kursów: ten z najmniejszą sumą buforów (najmniej czasu traconego na
// peronach łącznie).
function dedupItineraries(results) {
  const best = new Map();
  for (const it of results) {
    const key = it.legs.map((l) => l.scheduleId + "|" + l.orderId).join(">");
    const score = (it.transfers || []).reduce((s, t) => s + t.bufferMinutes, 0);
    const existing = best.get(key);
    const existingScore = existing ? (existing.transfers || []).reduce((s, t) => s + t.bufferMinutes, 0) : Infinity;
    if (!existing || score < existingScore) best.set(key, it);
  }
  return [...best.values()];
}

// ============ Odrzucanie zdominowanych wariantów ============
// Różne kandydaci na pierwszą nogę (np. 3 kolejne odjazdy z A) łatwo tworzą
// kilka itinerarzy do TEJ SAMEJ drugiej nogi — każdy "technicznie ważny"
// (bufor w oknie), ale po co jechać wcześniej i czekać na peronie 90 minut,
// skoro późniejszy odjazd dowozi na miejsce równie szybko albo szybciej?
// Wariant A jest zdominowany przez B, gdy B odjeżdża nie wcześniej, przyjeżdża
// nie później I ma nie więcej przesiadek niż A (a przynajmniej jedno jest
// ostro lepsze) — zostaje tylko "granica efektywności" odjazd/przyjazd/liczba
// przesiadek, reszta znika. Liczba przesiadek w porównaniu jest konieczna od
// czasu adaptacyjnego poszerzania (do 4 przesiadek) — bez niej identyczny
// odjazd/przyjazd z dodatkową, zbędną przesiadką "w drodze" (ten sam pierwszy
// i ostatni kurs, z jakimś pociągiem wstawionym pośrodku) NIE był odrzucany,
// bo ani odjazd, ani przyjazd nie były ostro gorsze — złapane na żywym
// przykładzie (Krynica-Zdrój→Świnoujście: 7 wariantów z dokładnie tym samym
// 05:04→18:52, różniących się tylko zbędnym dodatkowym przesiadaniem).
function pruneDominated(itineraries) {
  const dep = (it) => minutesFromTime(it.departureTime);
  const arr = (it) => minutesFromTime(it.arrivalTime) + (it.arrivalNextDay ? 1440 : 0);
  const transferCount = (it) => (it.transfers || []).length;

  return itineraries.filter((it) => {
    // Połączenie bezpośrednie zostaje zawsze, nawet "zdominowane" przez
    // szybszy, późniejszy pociąg — wsiadasz w to, co odjeżdża, bez
    // przesiadek (tak samo pokazuje je Portal Pasażera).
    if (it.type === "direct") return true;
    const itDep = dep(it);
    const itArr = arr(it);
    const itTransfers = transferCount(it);
    return !itineraries.some((other) => {
      if (other === it) return false;
      const oDep = dep(other);
      const oArr = arr(other);
      const oTransfers = transferCount(other);
      return (
        oDep >= itDep &&
        oArr <= itArr &&
        oTransfers <= itTransfers &&
        (oDep > itDep || oArr < itArr || oTransfers < itTransfers)
      );
    });
  });
}

// ============ Wzbogacenie o czas rzeczywisty (opóźnienia na żywo) ============
// Tylko dla dzisiejszej daty, tylko dla wyników faktycznie zwracanych (nigdy
// dla odrzuconych kandydatów) — i z dynamicznym limitem liczby zapytań, żeby
// nie przekroczyć budżetu subrequestów razem z ewentualnym via-chainingiem.
async function enrichWithLiveDelay(itineraries, date, headers, isToday, budget, transferMinutes) {
  const meta = { applied: false, reason: isToday ? "ok" : "future-date", enrichedPairs: 0, cappedAt: budget };
  if (!isToday || !itineraries.length) return meta;

  const uniquePairs = new Map();
  for (const it of itineraries) {
    for (const leg of it.legs) {
      if (!leg.scheduleId || !leg.orderId) continue;
      const key = leg.scheduleId + "|" + leg.orderId;
      if (!uniquePairs.has(key)) uniquePairs.set(key, { scheduleId: leg.scheduleId, orderId: leg.orderId });
    }
  }

  const pairsToFetch = [...uniquePairs.values()].slice(0, budget);
  const opMaps = new Map();

  await Promise.all(
    pairsToFetch.map(async (p) => {
      try {
        const opUrl = `${PLK_BASE}/operations/train/${encodeURIComponent(p.scheduleId)}/${encodeURIComponent(
          p.orderId
        )}/${encodeURIComponent(date)}`;
        const result = await getJsonWithMeta(opUrl, headers);
        const operation = result.data?.operation || result.data || {};
        const stops = Array.isArray(operation.stations) ? operation.stations : [];
        const stopMap = new Map();
        for (const s of stops) {
          const key = String(s.stationId ?? s.stopId ?? s.id ?? "");
          if (key) stopMap.set(key, s);
        }
        opMaps.set(p.scheduleId + "|" + p.orderId, stopMap);
      } catch (e) {
        // Brak danych na żywo dla tego kursu — pomijamy go, nie wywracamy reszty.
      }
    })
  );

  meta.applied = true;
  meta.enrichedPairs = opMaps.size;

  for (const it of itineraries) {
    if (!it.transfers || !it.transfers.length) continue;

    for (let i = 0; i < it.transfers.length; i++) {
      const legBefore = it.legs[i];
      const legAfter = it.legs[i + 1];
      const t = it.transfers[i];
      const beforeMap = opMaps.get(legBefore.scheduleId + "|" + legBefore.orderId);
      const afterMap = opMaps.get(legAfter.scheduleId + "|" + legAfter.orderId);

      if (!beforeMap || !afterMap) {
        t.liveDataAvailable = false;
        t.liveRisk = null;
        continue;
      }

      const arrLive = liveTimeForStop(beforeMap, legBefore.alight.stationId, true);
      const depLive = liveTimeForStop(afterMap, legAfter.board.stationId, false);

      if (!arrLive.known || !depLive.known) {
        t.liveDataAvailable = false;
        t.liveRisk = null;
        continue;
      }

      const arrMin = minutesFromTime(arrLive.time);
      let depMin = minutesFromTime(depLive.time);
      // przez północ tylko przy dużej różnicy — spóźniony przyjazd po odjeździe to zerwana przesiadka (ujemny zapas), nie +24 h
      if (depMin - arrMin < -720) depMin += 1440;
      else if (depMin - arrMin > 720) depMin -= 1440;
      const realBufferMinutes = depMin - arrMin;

      t.realBufferMinutes = realBufferMinutes;
      t.liveDataAvailable = true;
      t.liveRisk =
        realBufferMinutes >= transferMinutes ? "safe" : realBufferMinutes >= 0 ? "tight" : "missed";
    }
  }

  return meta;
}

// Najlepszy znany czas (rzeczywisty > prognoza > nic) dla jednego przystanku
// jednego kursu, z odpowiedzi /operations/train/... — ufamy "actual" tylko
// gdy isConfirmed===true (tak samo jak train-details.js), inaczej bierzemy
// prognozę PLK, jeśli ją podał; brak jednego i drugiego = nieznany.
function liveTimeForStop(stopMap, stationId, isArrival) {
  const op = stopMap.get(String(stationId));
  if (!op) return { time: null, known: false };

  const isConfirmed = op.isConfirmed === true;
  if (isConfirmed) {
    const raw = isArrival ? op.actualArrival || op.estimatedArrival : op.actualDeparture || op.estimatedDeparture;
    const t = shortTime(raw);
    return t ? { time: t, known: true } : { time: null, known: false };
  }

  const estimatedRaw = isArrival ? op.estimatedArrival : op.estimatedDeparture;
  const t = shortTime(estimatedRaw);
  return t ? { time: t, known: true } : { time: null, known: false };
}

// ============ Słownik ID stacji → nazwa (ten sam wzorzec co departures.js) ============
function buildStationNameMap(dictionaryRaw) {
  if (dictionaryRaw && typeof dictionaryRaw === "object" && NAME_MAPS.has(dictionaryRaw)) return NAME_MAPS.get(dictionaryRaw);
  const map = buildStationNameMapRaw(dictionaryRaw);
  if (dictionaryRaw && typeof dictionaryRaw === "object") NAME_MAPS.set(dictionaryRaw, map);
  return map;
}
function buildStationNameMapRaw(dictionaryRaw) {
  const map = new Map();
  const possibleLists = [
    dictionaryRaw?.stations,
    dictionaryRaw?.items,
    dictionaryRaw?.results,
    dictionaryRaw?.data,
    dictionaryRaw
  ];

  for (const list of possibleLists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = item.id || item.stationId || item.stopPointId;
      const name = item.name || item.stationName || item.stopPointName;
      if (id && name) map.set(Number(id), name);
    }
  }

  return map;
}

// ============ Budowa linku do /train (te same parametry co buildTrainUrl w index.html) ============
function buildTrainUrl(leg, destinationName, date) {
  const p = new URLSearchParams();
  p.set("train", leg.train.number || "");
  if (leg.train.category) p.set("category", leg.train.category);
  if (leg.train.name) p.set("name", leg.train.name);
  if (destinationName) p.set("destination", destinationName);
  if (date) p.set("date", date);
  if (leg.scheduleId) {
    p.set("scheduleId", leg.scheduleId);
    p.set("scheduledId", leg.scheduleId);
  }
  if (leg.orderId) p.set("orderId", leg.orderId);
  if (leg.trainOrderId) p.set("trainOrderId", leg.trainOrderId);
  if (leg.board.stationId) p.set("stationId", leg.board.stationId);
  if (leg.board.stationName) p.set("station", leg.board.stationName);
  return "/train?" + p.toString();
}

// ============ Cache (caches.default, ten sam wzorzec co departures.js/stations.js) ============
function composedCacheKey(parts) {
  const raw = JSON.stringify(parts);
  return new Request("https://cache.local/composed-planner/" + btoa(encodeURIComponent(raw)), {
    method: "GET"
  });
}

// 30.11 (notatki 15:04/15:31, błąd 1102 exceededCpu przy Katowicach): przetworzone dane trzymamy w pamięci instancji
// (do czasu ważności cache, najwyżej MEMO_MAX wpisów) — kolejne zapytanie nie parsuje znów ~1,2 MB rozkładu i słownika stacji.
// Dane są tylko czytane (flattenConnections/buildStationNameMap nie zmieniają obiektów), więc współdzielenie jest bezpieczne.
const MEMO = new Map();
const MEMO_MAX = 16;
function memoGet(url) {
  const m = MEMO.get(url);
  if (!m) return null;
  if (Date.now() > m.until) { MEMO.delete(url); return null; }
  MEMO.delete(url); MEMO.set(url, m);   // najświeższe na końcu (LRU)
  return m.data;
}
function memoPut(url, data, ttlSeconds) {
  MEMO.set(url, { data, until: Date.now() + Math.min(ttlSeconds, 1800) * 1000 });
  while (MEMO.size > MEMO_MAX) MEMO.delete(MEMO.keys().next().value);
}
const NAME_MAPS = new WeakMap();

// TODO 194 (14.12): słownik stacji PLK (20 tys. pozycji z wieloma polami) parsowany na każdej „zimnej” instancji zjadał
// sporą część limitu 10 ms procesora. Raz na dobę odkładamy w pamięci Cloudflare zwięzłą wersję [[id, nazwa], …]
// i nowe instancje czytają już ją. Wynik planera identyczny (ta sama mapa id → nazwa).
const NAMES_KEY = new Request("https://cache.local/planner-station-names-v1", { method: "GET" });
async function getStationNames(dictUrl, headers) {
  const noLimits = { available: false, limit: null, remaining: null, reset: null };
  const mem = memoGet("names:" + dictUrl);
  if (mem) return { map: mem, apiLimits: noLimits, cache: "HIT" };
  try {
    const hit = await caches.default.match(NAMES_KEY);
    if (hit) {
      const map = new Map(await hit.json());
      if (map.size > 1000) { memoPut("names:" + dictUrl, map, CACHE_TTL.STATIONS_DICTIONARY); return { map, apiLimits: noLimits, cache: "HIT-compact" }; }
    }
  } catch (e) {}
  const full = await getJsonCached(dictUrl, headers, CACHE_TTL.STATIONS_DICTIONARY);
  const map = buildStationNameMap(full.data);
  if (map.size > 1000) {
    memoPut("names:" + dictUrl, map, CACHE_TTL.STATIONS_DICTIONARY);
    MEMO.delete(dictUrl);   // pełny słownik nie jest już potrzebny w pamięci instancji
    try { await caches.default.put(NAMES_KEY, new Response(JSON.stringify([...map]), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + CACHE_TTL.STATIONS_DICTIONARY } })); } catch (e) {}
  }
  return { map, apiLimits: full.apiLimits, cache: full.cache };
}

// TODO 194 (19.12): rozkład skrócony z PLK (Katowice ~1,2 MB na dobę) w pamięci Cloudflare trzymamy w zwięzłej postaci — tylko pola,
// których planer używa. Dotąd leżał tam surowy tekst, więc ponowienie po ucięciu (limit 10 ms procesora) znów parsowało całość
// i znów było ucinane. Wynik planera bez zmian (scripts/planner-slim-test.mjs).
// kurs: [sid, oid, toid, cc, nn, ccs, nm, [id, przyjazd, odjazd, …], [[nr przystanku, pola „BUS”], …] albo 0]; godziny w minutach, -1 = brak
const HHMM = Array.from({ length: 1440 }, (_, m) => hhmmFromMinutes(m));
const slimTime = (v) => { const m = fastMin(v); return m >= 0 && m < 1440 ? m : shortTime(v) || -1; };
const fatTime = (m) => (typeof m === "string" ? m : m < 0 ? "" : HHMM[m]);
const BUS_RE = /^\s*BUS\b/i;
const BUS_FIELDS = ["apl", "dpl", "pv", "arrivalPlatform", "departurePlatform", "platformVariants"];
function busFields(s) {
  const variants = s.platformVariants || s.pv;
  if (!variants && !s.apl && !s.dpl && !s.arrivalPlatform && !s.departurePlatform) return null;
  const any = (o) => BUS_RE.test(o.apl || "") || BUS_RE.test(o.dpl || "") || BUS_RE.test(o.arrivalPlatform || "") || BUS_RE.test(o.departurePlatform || "");
  if (!any(s) && !(variants && variants.some(any))) return null;
  const o = {};
  for (const k of BUS_FIELDS) if (s[k] != null) o[k] = s[k];
  return o;
}
export function slimSchedule(data) {
  return ((data && data.rt) || []).map((r) => {
    const st = [], bus = [];
    (r.st || []).forEach((s, i) => {
      st.push(s.id, slimTime(s.atm), slimTime(s.dtm));
      const b = busFields(s);
      if (b) bus.push([i, b]);
    });
    return [r.sid, r.oid, r.toid, r.cc, r.nn, r.ccs, r.nm, st, bus.length ? bus : 0];
  });
}
export function fatSchedule(list) {
  return { rt: list.map(([sid, oid, toid, cc, nn, ccs, nm, f, bus]) => {
    const st = new Array(f.length / 3);
    for (let i = 0, k = 0; i < f.length; i += 3) st[k++] = { id: f[i], atm: fatTime(f[i + 1]), dtm: fatTime(f[i + 2]) };
    if (bus) for (const [i, b] of bus) Object.assign(st[i], b);
    return { sid, oid, toid, cc, nn, ccs, nm, st };
  }) };
}

async function getJsonCached(url, headers, ttlSeconds) {
  const mem = memoGet(url);
  if (mem) return { data: mem, apiLimits: { available: false, limit: null, remaining: null, reset: null }, cache: "HIT" };
  const cache = caches.default;
  const slim = url.includes("/schedules/shortened?");
  const cacheKey = new Request("https://cache.local/" + (slim ? "slim1/" : "") + btoa(url), { method: "GET" });
  const cachedResponse = await cache.match(cacheKey);

  if (cachedResponse) {
    const stored = await cachedResponse.json();
    const cachedData = slim ? fatSchedule(stored) : stored;
    memoPut(url, cachedData, ttlSeconds);
    return {
      data: cachedData,
      apiLimits: { available: false, limit: null, remaining: null, reset: null },
      cache: "HIT"
    };
  }

  const result = await getJsonWithMeta(url, headers);
  if (slim && Array.isArray(result.data?.rt)) {
    const list = slimSchedule(result.data);
    result.text = JSON.stringify(list);
    result.data = fatSchedule(list);
  } else if (slim) {
    return { data: result.data, apiLimits: result.apiLimits, cache: "MISS" };   // nietypowa odpowiedź — nie zapisujemy
  }

  // Zapis do cache'a NIE MOŻE wywrócić udanego pobrania — duże odpowiedzi
  // (np. Katowice, ~1,2MB) potrafiły sprawić, że cache.put rzucał wyjątkiem
  // (limit Cache API), a ponieważ nie był osłonięty, CAŁE zapytanie lądowało
  // w .catch() wywołującego i stacja wyglądała na "niedostępną", mimo że dane
  // już mieliśmy w ręku — złapane na żywo: Katowice konsekwentnie "zawodziło"
  // w odkrywaniu CSA (nawet przy mniejszych paczkach równoległych zapytań,
  // co wykluczyło rywalizację o zasoby jako przyczynę), choć pobrane w
  // izolacji (bez cache'owania) działało bez problemu w 1,2s.
  try {
    // surowy tekst z PLK zamiast ponownego JSON.stringify dużego rozkładu — oszczędza czas procesora (limit Cloudflare, błąd 1102)
    const responseForCache = new Response(result.text != null ? result.text : JSON.stringify(result.data), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttlSeconds}`
      }
    });
    await cache.put(cacheKey, responseForCache);
  } catch (e) {
    // Nie udało się zacache'ować — trudno, kolejne zapytanie o tę samą
    // stację po prostu znów pójdzie do PLK. Dane, które już mamy, i tak
    // zwracamy.
  }

  memoPut(url, result.data, ttlSeconds);
  return { data: result.data, apiLimits: result.apiLimits, cache: "MISS" };
}

async function getJsonWithMeta(url, headers) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const text = await res.text();

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`);
    }

    return { data: JSON.parse(text), text, apiLimits: readApiLimits(res.headers) };
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Upstream timeout po ${UPSTREAM_TIMEOUT_MS}ms: ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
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
  const availableItems = items.filter((item) => item && item.available);
  if (!availableItems.length) {
    return { available: false, limit: null, remaining: null, reset: null };
  }

  const remainingValues = availableItems.map((item) => Number(item.remaining)).filter(Number.isFinite);
  const limitValues = availableItems.map((item) => Number(item.limit)).filter(Number.isFinite);

  return {
    available: true,
    limit: limitValues.length ? String(Math.max(...limitValues)) : availableItems[0].limit,
    remaining: remainingValues.length ? String(Math.min(...remainingValues)) : availableItems[0].remaining,
    reset: availableItems.find((item) => item.reset)?.reset ?? null
  };
}

// ============ Małe pomocniki ============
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

function shortTime(value) {
  if (!value) return "";
  const match = String(value).match(/(\d{2}:\d{2})/);
  return match ? match[1] : "";
}

function hhmmFromMinutes(m) {
  const mm = ((m % 1440) + 1440) % 1440;
  return String(Math.floor(mm / 60)).padStart(2, "0") + ":" + String(mm % 60).padStart(2, "0");
}

function minutesFromTime(time) {
  const match = String(time || "").match(/(\d{2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function extractArray(data) {
  if (Array.isArray(data)) return data;
  return data?.stations || data?.items || data?.results || data?.data || [];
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
    headers: { "Content-Type": "application/json; charset=utf-8", "Access-Control-Allow-Origin": "*" }
  });
}
