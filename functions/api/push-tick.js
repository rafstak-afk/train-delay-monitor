// Cykliczne sprawdzanie opóźnień/odwołań dla każdego profilu — dwa niezależne
// źródła: pociągi z "Moich pociągów" (profile.trains, gdy profile.alarmEnabled)
// i osobno "obserwowane stacje" (profile.watchedStations, z index.html) —
// i wysyłka prawdziwego Web Push (dociera NAWET gdy aplikacja/karta jest
// zamknięta — w odróżnieniu od lokalnego alarmu w index.html/moje-pociagi,
// który wymaga otwartej karty).
//
// Cloudflare Pages nie ma natywnych Cron Triggers (to funkcja samych
// Workerów) — ten endpoint jest więc odpytywany z zewnątrz, cyklicznie,
// przez zaplanowany workflow GitHub Actions (.github/workflows/push-tick.yml),
// chroniony współdzielonym sekretem w nagłówku Authorization.
//
// Dane o kursach pochodzą z TYCH SAMYCH endpointów co klient
// (moje-pociagi/index.html: smart-lookup + train-details) — żadnej
// osobnej logiki dopasowania pociągu do kursu PLK.

import { isDeleted } from "../profile-tomb.js";
import { dueReminders, weekAhead } from "../calendar-push.js";
import { buildPushHTTPRequest } from "../_pushforge/main.js";
// Strażnik przesiadek — ta sama logika statusów co w aplikacji (/pilnowane/).
import GuardCoreMod from "../../guard-core.js";
const GuardCore = (GuardCoreMod && GuardCoreMod.evaluate) ? GuardCoreMod : globalThis.GuardCore;

const TOKEN_RE = /^[A-Z0-9]{16}$/;

// Indeks profili z subskrypcją push (TODO 8, etap 4): posortowana lista tokenów w kluczu "push:index".
// push-tick co 5 min czyta tylko te profile zamiast listować całe KV; raz na godzinę pełne listowanie odbudowuje indeks.
const PUSH_INDEX_KEY = "push:index";

// Pkt 78 (20.11.2026): autor rozpoznawany po stronie serwera — skrót SHA-256 tokenu musi być na liście
// w KV „author:hashes”. Samo pole showVersion w profilu (?wersja=1) może ustawić każdy, więc już nie wystarcza.
let authorHashes = null, authorHashesAt = 0;
async function isAuthor(env, token) {
  if (!token) return false;
  if (!authorHashes || Date.now() - authorHashesAt > 300000) {
    try { authorHashes = JSON.parse((await env.USER_PROFILES.get("author:hashes")) || "[]"); } catch (e) { authorHashes = []; }
    authorHashesAt = Date.now();
  }
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const h = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
  return Array.isArray(authorHashes) && authorHashes.includes(h);
}

async function setPushIndex(env, token, has) {
  let idx = null;
  try { idx = JSON.parse((await env.USER_PROFILES.get(PUSH_INDEX_KEY)) || "null"); } catch (e) {}
  if (!Array.isArray(idx)) return; // brak indeksu — odbuduje go najbliższe pełne przejście push-tick
  const on = idx.includes(token);
  if (on === !!has) return;
  const next = has ? [...idx, token].sort() : idx.filter(t => t !== token);
  await env.USER_PROFILES.put(PUSH_INDEX_KEY, JSON.stringify(next));
}

const ADMIN_CONTACT = "https://czyzdaze.pl";
const PROFILE_TTL_SECONDS = 60 * 60 * 24 * 180;
const MAX_WATCHED_STATIONS = 5;

// Worker działa w UTC — bez tego "teraz" wypadałoby o 1-2h obok polskiego
// czasu ściennego (CET/CEST), co przy stacjach (inaczej niż przy pociągach
// z "Moich pociągów", gdzie czas bierzemy z zapisanego planTime) przesuwałoby
// całe okno "nadchodzące odjazdy" na tablicy stacyjnej.
function warsawNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Warsaw",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(new Date()).map(p => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

function isCancelledStatus(status) {
  const s = String(status || "").trim().toUpperCase();
  return s === "X" || s.includes("ODWO") || s.includes("CANCEL");
}

// 23.11 (S8 40474): PLK odwołał pociąg NA ODCINKU — status kursu pusty, jest tylko
// utrudnienie „na odcinku … odwołany” (znika po ok. godzinie), potem pociąg znika z danych
// o ruchu (404). Ta sama logika co w pilnowaniu (guard-core.js), dla stacji użytkownika.
function cancelInfo(data, userStation) {
  if (isCancelledStatus(data.status)) return { cancelled: true };
  const route = Array.isArray(data.route) ? data.route : [];
  if (!GuardCore || !GuardCore.partialCancel) return { cancelled: false };
  const si = route.findIndex(s => GuardCore.norm(s.stationName) === GuardCore.norm(userStation));
  if (si < 0) return { cancelled: false };
  const sec = GuardCore.partialCancel(data, si, si + 1);
  if (sec) return { cancelled: true, section: sec };
  if (GuardCore.likelyCancelled(data, route[si])) return { cancelled: true, likely: true };
  return { cancelled: false };
}
// Tablica stacji: utrudnienie „odwołany” przypięte do tej stacji (poza stacją, na której odwołany odcinek się kończy).
const CANCEL_RE = /odwoła|odwoł|nie kursuje|komunikacj\S* zastępcz/i;
function boardRowCancelled(d, stationName) {
  const r = String(d.disruptionReason || "");
  if (!CANCEL_RE.test(r)) return false;
  const m = r.match(/do stacji ([^.(]+?)(?:\s+pociąg|\.|\(|$)/i);
  return !(m && normalizeStationText(m[1]) === normalizeStationText(stationName));
}

// TODO 144: etykieta w pomiarze zapytań PLK (functions/_middleware.js) — pełny przebieg co 5 min albo strażnik co minutę
let CZ_SRC = "push-tick";
async function fetchJson(origin, path) {
  try {
    const res = await fetch(origin + path, { headers: { Accept: "application/json", "X-CZ-Src": CZ_SRC }, cf: { cacheTtl: 0 } });
    if (!res.ok) return null;
    return await res.json();
  } catch (e) {
    return null;
  }
}

function normalizeStationText(value) {
  return String(value || "").trim().toLowerCase();
}

function minutesOf(hhmm) {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Etap kursu względem stacji użytkownika:
//  - "done": kurs zakończony (ostatnia stacja potwierdzona) albo stacja
//    użytkownika już potwierdzona (pociąg ją minął),
//  - "notStarted": brak jakiejkolwiek potwierdzonej stacji,
//  - "active": w trasie, przed stacją użytkownika.
function trainPhase(data, userStation) {
  const route = Array.isArray(data.route) ? data.route : [];
  if (!route.length) return "active"; // brak trasy — nie mamy podstaw, by filtrować

  const lastStop = route[route.length - 1];
  if (data.isFinished || lastStop.status === "confirmed") return "done";

  const target = route.find(s => normalizeStationText(s.stationName) === normalizeStationText(userStation));
  if (target && target.status === "confirmed") return "done";

  return route.some(s => s.status === "confirmed") ? "active" : "notStarted";
}

// Alarm ma sens tylko dla pociągu, który JEST w trasie i jeszcze NIE minął
// stacji użytkownika. Bez tego filtra train-details zwracał przez resztę
// dnia końcowe opóźnienie zakończonego kursu (journeyDone → lastStop.delay),
// a każda zmiana w innym pociągu wysyłała je ponownie w zbiorczym pushu.
// Przed startem kursu przechodzi tylko odwołanie (to jedyny moment, w którym
// jest jeszcze użyteczne); opóźnienia przed startem to prognozy PLK.
function isRelevantForUser(data, userStation) {
  const phase = trainPhase(data, userStation);
  return phase === "active" || (phase === "notStarted" && cancelInfo(data, userStation).cancelled);
}

// Prognoza PLK (min) na stacji użytkownika dla kursu, który nie ma jeszcze żadnej potwierdzonej stacji; 0 = brak prognozy.
function forecastDelay(data, userStation) {
  if (!GuardCore || !GuardCore.stopDelay || !Array.isArray(data.route) || trainPhase(data, userStation) !== "notStarted" || cancelInfo(data, userStation).cancelled) return 0;
  const stop = data.route.find(s => normalizeStationText(s.stationName) === normalizeStationText(userStation));
  for (const kind of ["dep", "arr"]) { const r = GuardCore.stopDelay(stop, data, kind); if (r.source === "forecast") return Number(r.delay) || 0; }
  return 0;
}

// Okno czasowe wokół planowego czasu na stacji użytkownika (item.planTime),
// poza którym w ogóle nie pytamy PLK — każdy pociąg to ~5 zapytań na tick,
// a tick jest co 5 min, więc sprawdzanie przez całą dobę zjadało ~1440
// zapytań dziennie na KAŻDY pociąg z "Moich pociągów".
const TRAIN_LOOKAHEAD_MIN = 180; // wcześniej i tak tylko ewentualne odwołanie
const TRAIN_MAX_AFTER_MIN = 240; // twardy limit, gdyby "done" nigdy nie przyszło (luki w danych PLK)

function trainKey(item) {
  return `${item.trainNum}|${normalizeStationText(item.station)}|${item.planTime || ""}`;
}

function isInCheckWindow(item, nowMinutes) {
  const plan = minutesOf(item.planTime);
  if (plan === null || nowMinutes === null) return true;
  const diff = nowMinutes - plan;
  return diff >= -TRAIN_LOOKAHEAD_MIN && diff <= TRAIN_MAX_AFTER_MIN;
}

// Dzienny stan pociągów profilu: `done` — klucze pociągów, które dziś już
// minęły stację użytkownika albo skończyły bieg; `lookups` — wynik
// smart-lookup (scheduleId/orderId), wolnozmienny, więc szukany raz na dzień
// (nowa data = nowe wyszukanie, także w weekend/święto z innym rozkładem).
// Osobny klucz KV (nie pole profilu), żeby zapis z push-tick nie nadpisywał
// równoległych zmian profilu robionych przez klienta. Inne listy kluczy
// (push-tick, stats) i tak pomijają wszystko, co nie jest samym tokenem.
const STATE_PREFIX = "pushstate:";
const STATE_TTL_SECONDS = 60 * 60 * 48;

async function readTrainState(env, token, today) {
  try {
    const raw = await env.USER_PROFILES.get(STATE_PREFIX + token);
    const state = raw ? JSON.parse(raw) : null;
    if (state && state.date === today) {
      return {
        done: new Set(Array.isArray(state.done) ? state.done : []),
        lookups: state.lookups && typeof state.lookups === "object" ? state.lookups : {}
      };
    }
  } catch (e) {}
  return { done: new Set(), lookups: {} };
}

async function writeTrainState(env, token, today, state) {
  await env.USER_PROFILES.put(STATE_PREFIX + token, JSON.stringify({ date: today, done: [...state.done], lookups: state.lookups }), {
    expirationTtl: STATE_TTL_SECONDS
  });
}

// Dokładnie te same dwa kroki co fetchTrainByNumber w moje-pociagi/index.html
// (bez warstwy cache w localStorage — ta ma sens tylko po stronie klienta).
// `cachedLookup` — wynik smart-lookup zapamiętany wcześniej tego dnia.
// Zwraca { lookup, done, alert }: `lookup` — świeży wynik smart-lookup do
// zapisania (null, gdy użyto zapamiętanego), `done` — pociąg minął stację
// użytkownika / skończył bieg, `alert` — pozycja do powiadomienia albo null.
// TODO 308: nocny pociąg — bez operatingDate PLK daje kurs z datą dzisiejszą, czyli często nie ten (jak previousDayRun w Moich).
// Zwraca dane właściwego kursu (bez ruchu, gdy PLK ich nie ma — nigdy z innej nocy) i jego identyfikatory do zapamiętania.
async function nightRun(origin, item, lookup, data) {
  const date = GuardCore && GuardCore.nightRunDate ? GuardCore.nightRunDate(data, item.station) : null;
  if (!date || date === data.operatingDate) return { data, lookup: null };
  const details = c => {
    const q = new URLSearchParams({ train: item.trainNum, station: item.station, scheduleId: String(c.scheduleId), orderId: String(c.orderId), operatingDate: date });
    if (c.trainOrderId) q.set("trainOrderId", String(c.trainOrderId));
    return fetchJson(origin, "/api/train-details?" + q.toString()).then(d => d && !d.error ? d : null);
  };
  const found = (d, c) => ({ data: d, lookup: { scheduleId: c.scheduleId, orderId: c.orderId, trainOrderId: c.trainOrderId || "", date } });
  const same = await details(lookup);
  if (same && same.diag && same.diag.opsOk) return found(same, lookup);
  // numer zlecenia bywa inny w każdym dniu (TODO 306)
  const j = await fetchJson(origin, "/api/v2/smart-lookup?" + new URLSearchParams({ train: item.trainNum, station: item.station, date, fresh: "1" }));
  if (j && j.ok && j.orderId && String(j.orderId) !== String(lookup.orderId)) {
    const other = await details(j);
    if (other && other.diag && other.diag.opsOk) return found(other, j);
  }
  return { data: same, lookup: null };
}

export async function checkTrain(origin, item, cachedLookup, author, lang, fcPush) {
  let lookup = cachedLookup;
  let freshLookup = null;
  if (!lookup) {
    const res = await fetchJson(
      origin,
      `/api/v2/smart-lookup?train=${encodeURIComponent(item.trainNum)}&station=${encodeURIComponent(item.station)}${item.planTime ? `&time=${encodeURIComponent(item.planTime)}` : ""}`
    );
    if (!res || !res.ok || !res.scheduleId || !res.orderId) return { lookup: null, done: false, alert: null, missing: !!(res && res.ok === false && /Nie znaleziono pociągu/.test(String(res.error || "")) && res.stationTrains > 0) };
    lookup = freshLookup = { scheduleId: res.scheduleId, orderId: res.orderId, trainOrderId: res.trainOrderId || "" };
  }
  const outcome = (done, alert) => ({ lookup: freshLookup, done, alert });

  const params = new URLSearchParams({
    train: item.trainNum,
    station: item.station,
    scheduleId: String(lookup.scheduleId),
    orderId: String(lookup.orderId)
  });
  if (lookup.trainOrderId) params.set("trainOrderId", String(lookup.trainOrderId));

  if (lookup.date) params.set("operatingDate", lookup.date);

  let data = await fetchJson(origin, `/api/train-details?${params.toString()}`);
  if (!data || data.error) return outcome(false, null);
  const night = await nightRun(origin, item, lookup, data);
  data = night.data;
  if (night.lookup) freshLookup = night.lookup;
  if (!data) return outcome(false, null);
  if (trainPhase(data, item.station) === "done") return outcome(true, null);
  // 24.11 (autor): obieg składu dla pociągu z „Moich pociągów”, który jeszcze nie wyruszył — gdy skład przyjeżdża
  // odwołanym albo za bardzo spóźnionym kursem, alarm wcześniej niż PLK (ta sama logika co w pilnowanych).
  if (author && GuardCore && GuardCore.rotationResolve && trainPhase(data, item.station) === "notStarted" && !cancelInfo(data, item.station).cancelled) {
    const date = data.operatingDate || warsawNow().date, cache = new Map();
    // TODO 155/156 (4.12): tablica do obiegu w trybie lite — bez dociągania pełnych tras (do 20 zapytań PLK na tablicę) i przyczyn;
    // obieg potrzebuje tylko numerów, godzin przyjazdu, statusu, „kończy bieg” i identyfikatorów kursu (są w lite)
    const getBoard = q => { const qq = Object.assign({}, q, { lite: "1" }), k = "b|" + new URLSearchParams(qq); if (!cache.has(k)) cache.set(k, fetchJson(origin, "/api/departures?" + new URLSearchParams(qq).toString())); return cache.get(k); };
    const getTrain = (r, dt) => fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: r.scheduleId, orderId: r.orderId, operatingDate: dt, train: r.train }).toString());
    const rot = await rotResolve(origin, data, item.trainNum, date, getBoard, getTrain);
    if (rot && (rot.cancelled || rot.expDelay >= 5 || (rot.prev && rot.prev.cancelled))) {
      const label = [data.category, item.trainNum, data.name].filter(Boolean).join(" ");
      const up = new URLSearchParams({ train: item.trainNum, station: item.station });
      if (data.scheduleId) { up.set("scheduleId", data.scheduleId); up.set("scheduledId", data.scheduleId); }
      if (data.orderId) up.set("orderId", data.orderId);
      return outcome(false, { label, time: item.planTime || "--:--", delay: rot.cancelled ? 0 : rot.expDelay, cancelled: false, rotation: true,
        rotText: rot.cancelled || (rot.prev && rot.prev.cancelled) ? GuardCore.gx(lang, "mtRotCan", { tr: rot.label }) : GuardCore.gx(lang, "mtRotLate", { tr: rot.label, d: rot.delay, e: rot.expDelay }),
        reason: "🔁 " + GuardCore.rotationLine(rot, data.route[0].stationName, lang, { hedge: true }), url: "/train?" + up.toString(),
        key: item.trainNum + "|" + normalizeStationText(item.station) + "|" + (item.planTime || "") + "|rot" });
    }
  }
  // TODO 269 (17.12, zgoda autora): kurs bez potwierdzonej stacji, ale PLK prognozuje opóźnienie na stacji użytkownika → push z dopiskiem „prognoza”
  const fcDelay = fcPush ? forecastDelay(data, item.station) : 0;
  if (!(fcDelay >= 5) && !isRelevantForUser(data, item.station)) return outcome(false, null);

  const ci = cancelInfo(data, item.station), cancelled = ci.cancelled;
  const delay = fcDelay >= 5 ? fcDelay : Number(data.delay || 0);
  const label = [data.category, item.trainNum, data.name].filter(Boolean).join(" ");
  // 26.11: pociąg nie jest odwołany — zapamiętaj, że żyje (do „jednak jedzie” po wcześniejszym alarmie o odwołaniu)
  if (!cancelled && !(delay >= 5)) return Object.assign(outcome(false, null), { alive: { key: `${item.trainNum}|${normalizeStationText(item.station)}|${item.planTime || ""}`, label, last: data.lastConfirmedStation || "", lastTime: data.lastConfirmedTime || "", delay } });
  let reason = Array.isArray(data.disruptions) && data.disruptions.length
    ? data.disruptions.map(d => d.message).filter(Boolean).join(" / ")
    : "";
  if (!reason && ci.likely) reason = GuardCore.gx(lang, "likelyReason");

  const urlParams = new URLSearchParams({ train: item.trainNum, station: item.station });
  if (data.category) urlParams.set("category", data.category);
  if (data.name) urlParams.set("name", data.name);
  if (data.operatingDate && data.operatingDate !== warsawNow().date) urlParams.set("date", data.operatingDate);   // TODO 185/308
  if (data.scheduleId) { urlParams.set("scheduleId", data.scheduleId); urlParams.set("scheduledId", data.scheduleId); }
  if (data.orderId) { urlParams.set("orderId", data.orderId); urlParams.set("trainOrderId", data.orderId); }

  return outcome(false, {
    label,
    time: item.planTime || "--:--",
    delay,
    cancelled,
    likely: !!(cancelled && ci.likely),
    forecast: fcDelay >= 5 && !cancelled,
    reason,
    url: `/train?${urlParams.toString()}`,
    key: `${item.trainNum}|${normalizeStationText(item.station)}|${item.planTime || ""}`
  });
}

// Jedno zapytanie o tablicę stacji (/api/departures) zamiast dwóch
// (smart-lookup+train-details) jak przy pojedynczym pociągu z "Moich
// pociągów" — ten endpoint sam dołącza już delay/status/disruptionReason
// dla każdego wiersza, dokładnie to, co renderuje index.html.
// Pociąg, o którego opóźnieniu już powiadomiliśmy, śledzimy jeszcze przez
// tyle minut po jego (opóźnionej) godzinie odjazdu — PLK potrafi ogłosić
// odwołanie dopiero PO tej godzinie (np. IC 4206/4207 26.10: +44 min, a
// odwołanie ~17:40-17:57), a zwykłe okno tablicy już go wtedy nie zawiera.
const STATION_FOLLOW_UP_MIN = 60;

// Klucze stacyjne (bez prefiksu daty) dzisiejszych pociągów zgłoszonych jako
// opóźnione, wciąż w oknie śledzenia: klucz -> { planned, level }.
function stationFollowUps(subs, date, nowMinutes) {
  const out = new Map();
  if (nowMinutes === null) return out;
  const prefix = `${date}|`;
  for (const sub of subs) {
    const state = sub && typeof sub.notifiedStation === "object" ? sub.notifiedStation : {};
    for (const [datedKey, level] of Object.entries(state || {})) {
      if (!datedKey.startsWith(prefix) || level === "X") continue;
      const key = datedKey.slice(prefix.length);
      const planned = minutesOf(key.split("|")[3]);
      if (planned === null || planned > nowMinutes) continue;
      if (planned + Number(level || 0) + STATION_FOLLOW_UP_MIN < nowMinutes) continue;
      out.set(key, { planned, level });
    }
  }
  return out;
}

async function checkStation(origin, stationName, followUps = new Map()) {
  const { date, time } = warsawNow();
  const nowMinutes = minutesOf(time);
  const stationPrefix = `ST|${normalizeStationText(stationName)}|`;
  const followed = [...followUps.entries()].filter(([key]) => key.startsWith(stationPrefix));

  // Bez śledzonych pociągów — zwykłe okno "od teraz". Ze śledzonymi —
  // tablica od najwcześniejszej planowej godziny śledzonego pociągu
  // (odwołany może mieć opóźnienie 0, więc liczy się godzina planowa),
  // a nadmiarowe przeszłe wiersze odsiewamy niżej.
  let fromTime = time;
  if (followed.length) {
    const earliest = Math.min(...followed.map(([, f]) => f.planned));
    fromTime = `${String(Math.floor(earliest / 60)).padStart(2, "0")}:${String(earliest % 60).padStart(2, "0")}`;
  }
  const params = new URLSearchParams({ station: stationName, limit: followed.length ? "60" : "20", date, time: fromTime, routes: "0" });   // TODO 155/156: bez pełnych tras
  const data = await fetchJson(origin, `/api/departures?${params.toString()}`);
  if (!data || !Array.isArray(data.departures)) return [];

  const followedKeys = new Set(followed.map(([key]) => key));
  const items = [];
  for (const d of data.departures) {
    // departures.js pobiera operacje tylko dla TEJ stacji, więc niepusty
    // lastConfirmedStation oznacza, że pociąg już tu był — alarm spóźniony.
    if (d.lastConfirmedStation) continue;

    const cancelled = isCancelledStatus(d.status) || boardRowCancelled(d, stationName);
    const delay = Number(d.delay || 0);
    if (!cancelled && !(delay >= 5)) continue;

    const trainNum = String(d.train || d.trainNumber || "").trim();
    const key = `${stationPrefix}${trainNum}|${d.plannedTime || d.time || ""}`;
    // Wiersz sprzed zwykłego okna (now-5) przepuszczamy tylko dla
    // śledzonego pociągu.
    const planned = minutesOf(d.plannedTime || d.time);
    if (fromTime !== time && !followedKeys.has(key) && planned !== null && nowMinutes !== null &&
        planned + Math.max(delay, 0) < nowMinutes - 5) continue;
    const label = [d.category, trainNum, d.name || d.carrier].filter(Boolean).join(" ");
    const reason = d.disruptionReason || "";

    const urlParams = new URLSearchParams({ train: trainNum, station: stationName });
    if (d.category) urlParams.set("category", d.category);
    if (d.name) urlParams.set("name", d.name);
    if (d.scheduleId) { urlParams.set("scheduleId", d.scheduleId); urlParams.set("scheduledId", d.scheduleId); }
    if (d.orderId) { urlParams.set("orderId", d.orderId); urlParams.set("trainOrderId", d.orderId); }
    // TODO 185 (12.12): link z powiadomienia na dzień kursu wg PLK — po północy pociąg wczorajszy ma operatingDate = wczoraj
    if (d.operatingDate && d.operatingDate !== date) urlParams.set("date", d.operatingDate);

    items.push({
      label,
      time: d.time || d.plannedTime || "--:--",
      delay,
      cancelled,
      reason,
      url: `/train?${urlParams.toString()}`,
      station: stationName,
      // planowa (nie bieżąca) godzina — d.time przesuwa się razem z opóźnieniem
      key
    });
  }
  return items;
}

// Krótka forma etykiety do treści push — samo "IC 34015", bez nazwy
// własnej pociągu (CARPATIA/HUTNIK/...) i bez stacji/czasu, żeby zmieścić
// się w jednej linijce powiadomienia systemowego.
function shortLabel(x) {
  return x.label.split(" ").slice(0, 2).join(" ");
}

// Teksty powiadomień w języku z profilu (profile.language, ustawiany
// przełącznikiem 🌐) — push budujemy na serwerze, więc słownik jest tutaj,
// nie w i18n/*.json. Liczba mnoga wg reguł danego języka (Intl.PluralRules).
function pushText(lang) {
  const T = {
    pl: { station: "Alarm: stacja w tle", train: "Alarm: Moje pociągi", cancelled: "ODWOŁANY", forecast: "prognoza opóźnienia", likely: "prawdopodobnie odwołany (brak danych PLK)", revived: "jednak jedzie", lastAt: "ostatnio {s}", tap: "dotknij, by zobaczyć", more: "i {n} więcej",
      delays: { one: "opóźnienie", few: "opóźnienia", many: "opóźnień", other: "opóźnienia" } },
    en: { station: "Alarm: watched station", train: "Alarm: My trains", cancelled: "CANCELLED", forecast: "forecast delay", likely: "probably cancelled (no PLK data)", revived: "is running after all", lastAt: "last seen {s}", tap: "tap to see", more: "and {n} more",
      delays: { one: "delay", other: "delays" } },
    de: { station: "Alarm: beobachteter Bahnhof", train: "Alarm: Meine Züge", cancelled: "AUSGEFALLEN", forecast: "prognostizierte Verspätung", likely: "wahrscheinlich ausgefallen (keine PLK-Daten)", revived: "fährt doch", lastAt: "zuletzt {s}", tap: "tippen zum Ansehen", more: "und {n} weitere",
      delays: { one: "Verspätung", other: "Verspätungen" } },
    cs: { station: "Alarm: stanice na pozadí", train: "Alarm: Moje vlaky", cancelled: "ZRUŠEN", forecast: "předpokládané zpoždění", likely: "pravděpodobně zrušen (bez dat PLK)", revived: "přece jede", lastAt: "naposledy {s}", tap: "klepněte pro zobrazení", more: "a {n} další",
      delays: { one: "zpoždění", few: "zpoždění", many: "zpoždění", other: "zpoždění" } },
    es: { station: "Alarma: estación vigilada", train: "Alarma: Mis trenes", cancelled: "CANCELADO", forecast: "retraso previsto", likely: "probablemente cancelado (sin datos de PLK)", revived: "sí circula", lastAt: "visto por última vez en {s}", tap: "toca para ver", more: "y {n} más",
      delays: { one: "retraso", other: "retrasos" } },
    uk: { station: "Тривога: станція у фоні", train: "Тривога: Мої поїзди", cancelled: "СКАСОВАНО", forecast: "прогнозована затримка", likely: "ймовірно скасовано (немає даних PLK)", revived: "все ж їде", lastAt: "востаннє {s}", tap: "натисніть, щоб переглянути", more: "і ще {n}",
      delays: { one: "затримка", few: "затримки", many: "затримок", other: "затримки" } }
  };
  const code = T[lang] ? lang : "pl";
  return Object.assign({ lang: code }, T[code]);
}

function pluralWord(forms, n, lang) {
  let cat = "other";
  try { cat = new Intl.PluralRules(lang).select(n); } catch (e) {}
  return forms[cat] || forms.other || forms.many || forms.one;
}

function plainText(x, t) {
  t = t || pushText("pl");
  if (x.revived) return `${shortLabel(x)} ${t.revived}${x.last ? " (" + t.lastAt.replace("{s}", x.last + (x.lastTime ? " " + String(x.lastTime).slice(0, 5) : "")) + ")" : ""}${x.delay >= 5 ? " +" + x.delay + " min" : ""}`;
  if (x.rotation) return `${shortLabel(x)} 🔁 ${x.rotText}`;
  if (x.cancelled && x.likely) return `${shortLabel(x)} ${t.likely}`;
  if (x.forecast) return `${shortLabel(x)} – ${t.forecast}: +${x.delay} min`;
  return x.cancelled ? `${shortLabel(x)} ${t.cancelled}` : `${shortLabel(x)} +${x.delay} min`;
}

async function sendPush(env, subscription, payload, ttl) {   // ttl (s): jak długo czekać na telefon bez internetu
  if (payload && typeof payload === "object") payload = Object.assign({}, payload, { sent: Date.now() });   // TODO 140: czas wysłania — telefon oznaczy spóźnione
  const { endpoint, headers, body } = await buildPushHTTPRequest({
    privateJWK: env.VAPID_PRIVATE_KEY,
    subscription,
    message: {
      payload,
      adminContact: ADMIN_CONTACT,
      options: { ttl: ttl || 600 }
    }
  });
  const res = await fetch(endpoint, { method: "POST", headers, body });
  return res.status;
}

// Nagłówek powiadomienia różni się w zależności od ŹRÓDŁA alarmu — pociąg
// z "Moich pociągów" czy obserwowana w tle stacja — żeby użytkownik od razu,
// bez otwierania aplikacji, wiedział którego z dwóch alarmów to dotyczy.
function buildPayload(items, kind, lang) {
  const t = pushText(lang);
  const extra = items.length - 1;
  const title = kind === "station" ? t.station : t.train;
  const body = extra > 0
    ? `${items.length} ${pluralWord(t.delays, items.length, t.lang)}: ${plainText(items[0], t)} ${t.more.replace("{n}", extra)} — ${t.tap}`
    : `${plainText(items[0], t)} — ${t.tap}`;
  // Alarm ze stacji otwiera TABLICĘ tej stacji (tablica wczytuje ?station=
  // przy starcie); przy kilku stacjach naraz — stację pierwszego pociągu.
  // Alarm z „Moich pociągów” otwiera bieg pociągu (jeden) albo listę.
  const url = kind === "station" && items[0].station
    ? "/?station=" + encodeURIComponent(items[0].station)
    : items.length === 1 ? items[0].url : (kind === "station" ? "/" : "/moje-pociagi/");
  return { title, body, url, tag: kind === "station" ? "alarm-station" : "alarm-trains" };
}

// Ponowny push o tym samym pociągu dopiero, gdy opóźnienie wzrosło o co
// najmniej tyle minut od OSTATNIEGO powiadomienia — bez tego każda zmiana
// +6 → +7 → +8 min wysyłała osobny alarm.
const RENOTIFY_DELAY_STEP = 5;

const NOTIFIED_STATE_MAX = 60;

function sameState(a, b) {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => k in b && b[k] === a[k]);
}

function alertLevel(x) {
  return x.cancelled ? "X" : x.delay;
}

// Czy pozycja to NOWOŚĆ względem tego, o czym subskrypcja już wie:
// nowy pociąg, odwołanie albo wzrost opóźnienia o RENOTIFY_DELAY_STEP+.
function isNews(x, notifiedLevel) {
  if (notifiedLevel === undefined) return true;
  if (notifiedLevel === "X") return false;
  if (x.cancelled) return true;
  return x.delay >= Number(notifiedLevel) + RENOTIFY_DELAY_STEP;
}

// Wysyłka dla JEDNEGO źródła (pociągi ALBO stacje) — stan per subskrypcja
// i per ŹRÓDŁO (`stateField`: { klucz pociągu: zgłoszony poziom }), żeby
// zmiana w jednym źródle nie "połykała" jeszcze niewysłanego powiadomienia
// z drugiego. Push idzie tylko, gdy jest choć jedna NOWOŚĆ (isNews); samo
// zniknięcie pozycji z listy (np. pociąg minął stację użytkownika) tylko
// czyści stan. Zwraca TĘ SAMĄ referencję `subs`, gdy nic się nie zmieniło
// (sygnał dla wywołującego, że nie trzeba zapisywać profilu).
//
// `legacyField` — pole sygnatury z poprzedniej wersji: subskrypcja, która ma
// tylko je, dostaje stan "po cichu" (bez pushu), żeby wdrożenie nie wysłało
// wszystkim jeszcze raz wszystkich trwających opóźnień. To samo dla stanu
// sprzed dodania daty do kluczy (v4.23).
//
// Klucze stanu mają z przodu DZISIEJSZĄ datę (`today`): ten sam pociąg
// jeździ codziennie o tej samej godzinie, więc bez daty wczorajsze "+37"
// blokowało dzisiejszy alarm "+20" (20 < 37 + 5). Wpisy z innych dni
// są przy okazji usuwane.
async function notifyForSource(env, token, subs, items, stateField, legacyField, kind, summary, today, lang, alive) {
  const dayPrefix = `${today}|`;
  const dayKey = x => dayPrefix + x.key;
  const items0 = items;
  const kept = [];
  let changed = false;
  let notified = false;
  for (const sub of subs) {
    const hasState = sub[stateField] && typeof sub[stateField] === "object";
    const prev = hasState ? sub[stateField] : {};
    const undated = hasState && Object.keys(prev).length > 0 && !Object.keys(prev).some(k => /^\d{4}-\d{2}-\d{2}\|/.test(k));
    const migrating = (!hasState && typeof sub[legacyField] === "string") || undated;
    // 26.11: „jednak jedzie” — po alarmie „odwołany” (poziom X) pociąg jest na liście bez odwołania albo zniknął z niej, bo jedzie
    items = items0.map(x => !migrating && prev[dayKey(x)] === "X" && !x.cancelled ? Object.assign({}, x, { revived: true }) : x);
    if (!migrating && alive) for (const [k, v] of Object.entries(prev)) {
      if (v !== "X" || !k.startsWith(dayPrefix)) continue;
      const a = alive[k.slice(dayPrefix.length)];
      if (a && !items.some(x => dayKey(x) === k)) items = items.concat([{ key: a.key, label: a.label, revived: true, last: a.last, lastTime: a.lastTime, delay: a.delay || 0, cancelled: false, time: "", url: "/moje-pociagi/" }]);
    }
    const news = migrating ? [] : items.filter(x => x.revived || isNews(x, prev[dayKey(x)]));

    // Pozycje, które chwilowo zniknęły (np. opóźnienie spadło z 5 na 4 min),
    // zostają w stanie — inaczej powrót do 5 min liczyłby się jako nowość.
    // Tylko z dzisiaj, z limitem, żeby stan w profilu nie rósł bez końca.
    const next = {};
    for (const x of items) next[dayKey(x)] = news.length || migrating ? alertLevel(x) : prev[dayKey(x)];
    for (const [k, v] of Object.entries(prev)) {
      if (Object.keys(next).length >= NOTIFIED_STATE_MAX) break;
      if (k.startsWith(dayPrefix) && !(k in next)) next[k] = v;
    }
    const { [legacyField]: _legacy, ...rest } = sub;
    const updated = { ...rest, [stateField]: next };

    if (!news.length) {
      if (migrating || !sameState(next, prev)) { kept.push(updated); changed = true; }
      else kept.push(sub);
      continue;
    }

    // Nowości na początek listy — to je widać w jednej linijce powiadomienia.
    const ordered = [...news, ...items.filter(x => !news.includes(x))];
    changed = true;
    notified = true;
    try {
      const status = await sendPush(env, sub, buildPayload(ordered, kind, lang));
      if (status === 404 || status === 410) {
        summary.pushPruned++;
      } else {
        kept.push(updated);
        if (status >= 200 && status < 300) summary.pushSent++;
      }
    } catch (e) {
      kept.push(sub); // błąd sieci/przejściowy — nie kasujemy subskrypcji, spróbuje ponownie przy następnym ticku
      summary.errors.push(`${token} push (${kind}): ${e.message}`);
    }
  }
  if (notified) summary.profilesNotified++;
  return changed ? kept : subs;
}

// Raz w miesiącu (dane wolnozmienne): czy PLK nie dodało/zmieniło typów utrudnień (kod utr_NN →
// tekst). Nowy typ = brak tłumaczenia w i18n/*.json, więc autor dostaje
// push (profile z flagą showVersion — patrz profile-sync.js ?wersja=1).
// Pierwsze uruchomienie tylko zapisuje stan wyjściowy, bez powiadomienia.
const DT_KNOWN_KEY = "disruptionTypes:known";
const DT_CHECKED_PREFIX = "disruptionTypes:checked:";
async function checkDisruptionTypes(env, origin, today, summary) {
  const month = String(today).slice(0, 7); // YYYY-MM — jedno sprawdzenie na miesiąc
  if (await env.USER_PROFILES.get(DT_CHECKED_PREFIX + month)) return null;
  const data = await fetchJson(origin, "/api/disruption-types");
  await env.USER_PROFILES.put(DT_CHECKED_PREFIX + month, "1", { expirationTtl: 60 * 60 * 24 * 40 });
  if (!data || !data.ok || !data.count) { summary.errors.push("disruption-types: brak danych"); return null; }
  const current = data.types;
  const knownRaw = await env.USER_PROFILES.get(DT_KNOWN_KEY);
  await env.USER_PROFILES.put(DT_KNOWN_KEY, JSON.stringify(current));
  if (!knownRaw) return null;
  let known = {};
  try { known = JSON.parse(knownRaw) || {}; } catch (e) {}
  const changes = Object.keys(current).filter(k => known[k] !== current[k]).map(k => `${k}: ${current[k]}`);
  if (!changes.length) return null;
  summary.disruptionTypeChanges = changes;
  return changes;
}

// Zmiana rocznego rozkładu: jedno powiadomienie 12.12.2026 o 18:00 (TODO 39 p. 2). Wyzwala je sam moment —
// push-tick chodzi co 5 min, więc jeden przebieg; bez zapisów KV i bez zapytań do PLK.
const TT_NOTICE = {
  pl: ["🗓️ Jutro nowy rozkład jazdy", "Część pociągów zmienia godziny albo numery. Sprawdź „Moje pociągi”."],
  en: ["🗓️ New timetable tomorrow", "Some trains change times or numbers. Check “My trains”."],
  de: ["🗓️ Morgen neuer Fahrplan", "Manche Züge ändern Zeiten oder Nummern. Prüfe „Meine Züge“."],
  cs: ["🗓️ Zítra nový jízdní řád", "Některé vlaky mění časy nebo čísla. Zkontroluj „Moje vlaky“."],
  es: ["🗓️ Mañana nuevo horario", "Algunos trenes cambian de hora o de número. Revisa «Mis trenes»."],
  uk: ["🗓️ Завтра новий розклад", "Деякі поїзди змінюють час або номери. Перевір «Мої поїзди»."]
};
// TODO 39 (2): po zmianie rozkładu pociąg z „Moich pociągów” może nie istnieć pod tym numerem — dotąd alarmy po prostu
// przestawały przychodzić. Od 13.12 do końca stycznia: jedno powiadomienie na pociąg (lista w KV „ttmiss:<token>”, zapis tylko przy nowym).
const TT_MISS_FROM = "2026-12-13", TT_MISS_TO = "2027-01-31", TT_MISS_PREFIX = "ttmiss:";
const TT_MISS = {
  pl: ["🗓️ Pociąg nie jeździ w nowym rozkładzie", "Nie ma już: {list}. Alarmy dla niego nie działają — wybierz nowy pociąg w „Moich pociągach”."],
  en: ["🗓️ Train not in the new timetable", "No longer found: {list}. Its alerts stopped — pick a new train in “My trains”."],
  de: ["🗓️ Zug nicht im neuen Fahrplan", "Nicht mehr gefunden: {list}. Keine Alarme mehr — wähle einen neuen Zug in „Meine Züge“."],
  cs: ["🗓️ Vlak není v novém jízdním řádu", "Už nenalezen: {list}. Upozornění nefungují — vyber nový vlak v „Moje vlaky“."],
  es: ["🗓️ Tren fuera del nuevo horario", "Ya no aparece: {list}. Sus alertas se detuvieron: elige otro tren en «Mis trenes»."],
  uk: ["🗓️ Поїзда немає в новому розкладі", "Більше не знайдено: {list}. Сповіщення не працюють — обери новий поїзд у «Мої поїзди»."]
};
// 1.12: osobiste powiadomienie przed zmianą rozkładu (pełny przebieg co 5 min — jedno okno 18:00–18:04 dnia 8.12)
const TT_ADV = {
  pl: ["🗓️ Od 13.12 nowy rozkład — Twoje pociągi", "Znika: {miss} ({list}), zmienia godzinę: {moved}. Sprawdź „Moje pociągi” — są podpowiedzi zastępstw."],
  en: ["🗓️ New timetable from 13 Dec — your trains", "Gone: {miss} ({list}), new time: {moved}. Check “My trains” for suggested replacements."],
  de: ["🗓️ Ab 13.12 neuer Fahrplan — deine Züge", "Entfällt: {miss} ({list}), neue Zeit: {moved}. Prüfe „Meine Züge“ — mit Ersatzvorschlägen."],
  cs: ["🗓️ Od 13.12 nový jízdní řád — tvoje vlaky", "Mizí: {miss} ({list}), mění čas: {moved}. Zkontroluj „Moje vlaky“ — jsou tam návrhy náhrad."],
  es: ["🗓️ Nuevo horario desde el 13.12 — tus trenes", "Desaparecen: {miss} ({list}), cambian de hora: {moved}. Revisa «Mis trenes»: hay sugerencias."],
  uk: ["🗓️ З 13.12 новий розклад — твої поїзди", "Зникає: {miss} ({list}), змінює час: {moved}. Перевір «Мої поїзди» — там є підказки заміни."]
};
function ttAdvanceDue(now, nowMinutes) { return now.date === "2026-12-08" && nowMinutes >= 1080 && nowMinutes < 1085; }
function ttNoticeDue(now, nowMinutes) { return now.date === "2026-12-12" && nowMinutes >= 1080 && nowMinutes < 1085; }
function ttNoticePayload(lang) { const m = TT_NOTICE[lang] || TT_NOTICE.pl; return { title: m[0], body: m[1], url: "/moje-pociagi/" }; }

function disruptionTypesPayload(changes) {
  return {
    title: "🆕 Nowe typy utrudnień PLK",
    body: `${changes.length} do przetłumaczenia: ${changes.slice(0, 3).join(" · ")}${changes.length > 3 ? " …" : ""}`,
    url: "/"
  };
}

// ============ Strażnik przesiadek („🛡️ Pilnuj połączenia”) ============
// Pilnowane połączenia profilu (ręczne + z planu dzienniczka) liczymy tą samą
// logiką co aplikacja (guard-core.js). Push TYLKO przy zmianie statusu albo
// zmianie opóźnienia o ≥ 5 min (GuardCore.shouldNotify). Stan poprzednich
// odczytów: klucz KV guardstate:<token> — zapisywany wyłącznie przy zmianie.
const GUARD_STATE_PREFIX = "guardstate:";
const GUARD_STATE_TTL = 60 * 60 * 24 * 3;

function guardSettingsOf(profile) {
  const s = profile.guardSettings && typeof profile.guardSettings === "object" ? profile.guardSettings : {};
  const d = GuardCore.DEFAULTS;
  return { leadMin: s.leadMin || d.leadMin, minTransfer: s.minTransfer != null ? s.minTransfer : d.minTransfer, autoPlan: s.autoPlan !== false };
}
function dayDiff(a, b) { return Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 86400000); }
// Połączenia w oknie pilnowania (teraz), najwyżej MAX_ACTIVE — oraz te,
// którym właśnie mija godzina od planowego przyjazdu (_remind: jedno
// przypomnienie „Dojechałeś? Zapisz w dzienniczku”).
// ===== TODO 8 cz. 2 (26.11): strażnik co minutę dla przesiadek w ciągu najbliższej godziny.
// Pełny przebieg (co 5 min) zapisuje listę „gorących” profili (klucz guard:hot — zapis tylko przy zmianie, kilka razy dziennie),
// a w pozostałych minutach Worker woła /api/push-tick?guard=1: tylko te profile i tylko połączenia z przesiadką
// za -10…+60 min. Rozkład trasy z pamięci (6 h), na żywo tylko dane o ruchu pociągu.
const GUARD_HOT_KEY = "guard:hot";
function guardHot(c, now, nowMinutes) {
  if (!c || c._remind || !Array.isArray(c.legs) || c.legs.length < 2) return false;
  const rel = nowMinutes + dayDiff(now.date, c.date) * 1440;
  return c.legs.slice(0, -1).some(l => { const t = GuardCore.hm(l.alight.time); return t != null && t >= rel - 10 && t <= rel + 60; });
}
// 30.11 (zgoda autora): hamulec — gdy w ostatniej godzinie poszło do PLK ponad PLK_HOUR_BRAKE zapytań (limit 2000/h),
// przebiegi co minutę wstrzymane (zostaje pełny co 5 min). Licznik klucza PLK (/api/limit?mode=counter) nie zużywa limitu;
// odczyt najwyżej co 5 min i tylko gdy są „gorące” połączenia; próbki z ostatniej godziny w pamięci brzegowej (bez zapisów KV).
const PLK_HOUR_BRAKE = 1500;
async function plkHourUsage(origin) {
  const key = new Request(origin + "/__cache/plk-hour");
  let samples = [];
  try { const hit = await caches.default.match(key); if (hit) samples = (await hit.json()).s || []; } catch (e) {}
  const t = Date.now();
  samples = samples.filter(x => t - x[0] <= 75 * 60000);
  const last = samples[samples.length - 1];
  if (!last || t - last[0] >= 5 * 60000) {
    const j = await fetchJson(origin, "/api/limit?mode=counter");
    const tot = j && Number(j.totalRequests);
    if (tot > 0) {
      samples.push([t, tot]);
      try { await caches.default.put(key, new Response(JSON.stringify({ s: samples }), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=5400" } })); } catch (e) {}
    }
  }
  if (samples.length < 2) return null;
  const a = samples[0], b = samples[samples.length - 1], min = (b[0] - a[0]) / 60000;
  if (min < 4) return null;
  return Math.round((b[1] - a[1]) * Math.max(1, 60 / min));   // zużycie w ostatniej godzinie (krótsza historia — przeliczone na godzinę)
}
async function guardMinute(env, origin, now, nowMinutes, fetchGuardTrain, summary) {
  let hot = [];
  try { hot = JSON.parse((await env.USER_PROFILES.get(GUARD_HOT_KEY)) || "[]") || []; } catch (e) {}
  summary.source = "guard-hot"; summary.hot = hot.length;
  if (!hot.length) return summary;
  const used = await plkHourUsage(origin).catch(() => null);
  summary.plkHour = used;
  if (used != null && used > PLK_HOUR_BRAKE) { summary.brake = true; return summary; }
  for (const token of hot) {
    let profile = null;
    try { profile = JSON.parse((await env.USER_PROFILES.get(token)) || "null"); } catch (e) {}
    if (!profile) continue;
    const subs = Array.isArray(profile.pushSubscriptions) ? profile.pushSubscriptions : [];
    if (!subs.length) continue;
    const conns = activeGuardConnections(profile, now, nowMinutes).filter(c => guardHot(c, now, nowMinutes));
    if (!conns.length) continue;
    summary.profilesChecked++;
    try { await runGuard(env, origin, token, profile, subs, conns, fetchGuardTrain, summary, typeof profile.language === "string" ? profile.language : "pl", true); }
    catch (e) { summary.errors.push(token + " guard (minuta): " + e.message); }
  }
  return summary;
}
// ===== TODO 152 (4.12, pomysł autora: „dwa okna pilnowania”): okno obiegu — od 15 min przed planowym przyjazdem
// pociągu, który DOWOZI skład na stację początkową naszego kursu, do startu zwykłego okna. Powiadomienie tylko przy ryzyku
// (skład ≥ 5 min spóźniony, odwołany albo jego poprzedni kurs odwołany), raz na poziom; stan w guardstate (pole pre).
// Kandydaci: dzisiejsze pilnowane połączenia, jeszcze nie w oknie, pierwszy odjazd za ≤ 3 h. Tylko pełny przebieg (co 5 min).
const PRE_LEAD_MAX = 180, PRE_BEFORE_ARR = 15;
// TODO 108: pary obiegu z komunikatów KŚ (data/obiegi.json) — wczytywane raz na godzinę na instancję, tylko gdy liczymy obieg
let rotPairsAt = 0;
async function rotResolve(origin, ...args) {
  if (GuardCore.setRotPairs && Date.now() >= Date.parse("2026-12-07T17:00:00+01:00") && Date.now() - rotPairsAt > 3600000) {
    rotPairsAt = Date.now();
    const j = await fetchJson(origin, "/data/obiegi.json"); if (j && j.pary) GuardCore.setRotPairs(j);
  }
  return GuardCore.rotationResolve(...args);
}
function preRotationConnections(profile, now, nowMinutes, activeIds) {
  if (!GuardCore || !GuardCore.rotationResolve) return [];
  const set = guardSettingsOf(profile);
  const manual = Array.isArray(profile.guardedConnections) ? profile.guardedConnections.filter(c => c && c.id && Array.isArray(c.legs) && c.legs.length) : [];
  const list = manual.slice();
  if (set.autoPlan) {
    const off = Array.isArray(profile.guardPlanOff) ? profile.guardPlanOff : [];
    const have = new Set(manual.map(c => c.id));
    for (const c of GuardCore.fromPlannedTrips(profile.plannedTrips)) if (!off.includes(c.id) && !have.has(c.id) && !have.has(c.id.replace(/^plan:/, ""))) list.push(c);
  }
  return list.filter(c => {
    if (c.date !== now.date || activeIds.has(c.id)) return false;
    const dep = GuardCore.hm(c.legs[0].board.time);
    return dep != null && nowMinutes >= dep - PRE_LEAD_MAX && nowMinutes < dep - set.leadMin;
  }).slice(0, GuardCore.MAX_ACTIVE);
}
async function runRotationPre(env, origin, token, profile, subs, conns, fetchTrain, summary, lang) {
  const rotBoards = new Map(), nw = warsawNow(), rel = GuardCore.hm(nw.time);
  let state = null;
  for (const conn of conns) {
    for (let i = 0; i < conn.legs.length; i++) {
      const l = conn.legs[i];
      if (l.mode === "gzm") continue;
      const rd = await fetchTrain(l, GuardCore.legDate(conn, i));
      if (!rd || !GuardCore.rotationQuery(rd, conn.date)) continue;
      const getBoard = q => { const qq = Object.assign({}, q, { lite: "1" }), k = "rot|" + new URLSearchParams(qq).toString(); if (!rotBoards.has(k)) rotBoards.set(k, fetchJson(origin, "/api/departures?" + new URLSearchParams(qq).toString())); return rotBoards.get(k); };
      const getTrain = (r, date) => { const k = "rt|" + r.scheduleId + "|" + r.orderId + "|" + date; if (!rotBoards.has(k)) rotBoards.set(k, fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: r.scheduleId, orderId: r.orderId, operatingDate: date, train: r.train }).toString())); return rotBoards.get(k); };
      const rot = await rotResolve(origin, rd, (l.train && l.train.number) || rd.train, conn.date, getBoard, getTrain);
      summary.rotPreChecked = (summary.rotPreChecked || 0) + 1;
      if (!rot) continue;
      const pa = GuardCore.hm(rot.plannedArr);
      if (pa == null || rel < pa - PRE_BEFORE_ARR) continue;   // okno obiegu jeszcze się nie zaczęło
      if (!GuardCore.rotationRisk({ rotation: rot, started: false, noData: false })) continue;
      const level = rot.cancelled || (rot.prev && rot.prev.cancelled) ? "X" : rot.expDelay;
      if (state === null) { try { state = JSON.parse((await env.USER_PROFILES.get(GUARD_STATE_PREFIX + token)) || "{}") || {}; } catch (e) { state = {}; } }
      const k = conn.id, prevPre = state[k] && state[k].pre && state[k].pre[i];
      if (prevPre === "X" || (prevPre != null && level !== "X" && level < Number(prevPre) + 5)) continue;   // już powiadomione (ponownie: +5 min albo odwołanie)
      const origin0 = rd.route && rd.route[0] ? rd.route[0].stationName : "";
      const tr = GuardCore.trainLabel(l.train || {}) + " " + (l.board.time || "");
      const body = tr + ": 🔁 " + GuardCore.rotationLine(rot, origin0, lang, { hedge: true });
      const title = "🛡️ " + (conn.legs[0].board.stationName || "") + " → " + (conn.legs[conn.legs.length - 1].alight.stationName || "") + " " + (conn.legs[0].board.time || "");
      let sent = false;
      for (const sub of subs) {
        try { const st = await sendPush(env, sub, { title, body, url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane", kind: "guard", tag: "rotpre-" + conn.id + "-" + i }); if (st >= 200 && st < 300) { summary.pushSent++; summary.rotPrePushes = (summary.rotPrePushes || 0) + 1; sent = true; } }
        catch (e) { summary.errors.push(token + " push (rot pre): " + e.message); }
      }
      if (sent) {
        state[k] = Object.assign({}, state[k], { pre: Object.assign({}, state[k] && state[k].pre, { [i]: level }) });
        await env.USER_PROFILES.put(GUARD_STATE_PREFIX + token, JSON.stringify(state), { expirationTtl: GUARD_STATE_TTL });
      }
    }
  }
}
function activeGuardConnections(profile, now, nowMinutes) {
  if (!GuardCore) return [];
  const set = guardSettingsOf(profile);
  const manual = Array.isArray(profile.guardedConnections) ? profile.guardedConnections.filter(c => c && c.id && Array.isArray(c.legs) && c.legs.length) : [];
  const list = manual.slice();
  if (set.autoPlan) {
    const off = Array.isArray(profile.guardPlanOff) ? profile.guardPlanOff : [];
    const have = new Set(manual.map(c => c.id));
    for (const c of GuardCore.fromPlannedTrips(profile.plannedTrips)) {
      if (!off.includes(c.id) && !have.has(c.id) && !have.has(c.id.replace(/^plan:/, ""))) list.push(c);
    }
  }
  const remind = [];
  for (const c of list) {
    const arr = GuardCore.lastArrMin(c), rel = nowMinutes + dayDiff(now.date, c.date) * 1440;
    if (arr != null && rel > arr + 60 && rel <= arr + 95) remind.push(Object.assign({}, c, { _remind: true }));
  }
  return list
    .filter(c => GuardCore.isActive(c, nowMinutes + dayDiff(now.date, c.date) * 1440, set.leadMin))
    .sort((a, b) => (a.date + a.legs[0].board.time).localeCompare(b.date + b.legs[0].board.time))
    .slice(0, GuardCore.MAX_ACTIVE)
    .concat(remind.slice(0, GuardCore.MAX_ACTIVE));
}
// Ten sam pociąg (kurs + dzień) odpytujemy raz na przebieg, nawet jeśli jest
// w kilku połączeniach albo profilach.
// Zapisany kurs innego dnia (numery kursów zmieniają się między dniami, zgłoszenie #16): gdy PLK nie podał danych o ruchu,
// kurs na ten dzień po numerze i stacji wsiadania (smart-lookup) i drugie pytanie. Bez zmiany — pierwsza odpowiedź.
async function trainDetailsForDay(origin, leg, date) {
  const num = (leg.train && leg.train.number) || "";
  const st = (leg.board && leg.board.stationName) || "";   // stacja — dla tablicy zapasowej w train-details (TODO 306)
  let d = await fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: leg.scheduleId || "", orderId: leg.orderId, operatingDate: date, train: num, altStation: st }));
  // TODO 185: pociąg wyruszył przed północą (np. wsiadamy 00:30, start 23:10) — dzień kursu wg PLK jest wcześniejszy
  const back = GuardCore.nightBack(d, leg);
  if (back > 0) { date = GuardCore.addDays(date, -back); const dn = await fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: leg.scheduleId || "", orderId: leg.orderId, operatingDate: date, train: num })); if (dn && !dn.error) d = dn; }
  if (!d || !d.diag || d.diag.opsOk !== false || !num || !st) return d;
  const j = await fetchJson(origin, "/api/v2/smart-lookup?" + new URLSearchParams({ train: num, station: st, date, fresh: "1" }));   // TODO 306: świeży numer zlecenia
  if (!j || !j.ok || !j.orderId || String(j.orderId) === String(leg.orderId)) return d;
  const d2 = await fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: j.scheduleId, orderId: j.orderId, operatingDate: date, train: num }));
  return d2 && d2.diag && d2.diag.opsOk ? d2 : d;
}
function guardTrainFetcher(origin) {
  const cache = new Map();
  let gzmRt = null;   // dane na żywo GZM — raz na przebieg (i tak z pamięci podręcznej 20 s)
  const krkRt = {};   // TODO 56: Kraków — jw., osobno A / M / T
  let bbRt = null, olkRt = null;    // TODO 302: Bielsko-Biała; TODO 362: Olkusz
  return (leg, date) => {
    if (leg.mode === "gzm") {
      if (/^zgL:/.test(leg.trip || "")) return Promise.resolve({ gzm: true, ok: false, t: null, f: null });   // TODO 221: CZ/SK — sam rozkład
      const kf = (/^krk([AMTL]):/.exec(leg.trip || "") || [])[1];
      if (kf) {
        if (!krkRt[kf]) krkRt[kf] = fetchJson(origin, "/api/krk-rt?f=" + kf);
        return krkRt[kf].then(rt => ({ gzm: true, ok: !!(rt && rt.ok), t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null, f: null }));
      }
      if (/^olk\d/.test(leg.trip || "")) {
        if (!olkRt) olkRt = fetchJson(origin, "/api/olk-rt");
        return olkRt.then(rt => ({ gzm: true, ok: !!(rt && rt.ok), t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null, f: null }));
      }
      if (/^bie\d/.test(leg.trip || "")) {
        if (!bbRt) bbRt = fetchJson(origin, "/api/bb-rt");
        return bbRt.then(rt => ({ gzm: true, ok: !!(rt && rt.ok), t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null, f: null }));
      }
      if (!gzmRt) gzmRt = fetchJson(origin, "/api/gzm-rt?fc=1");
      return gzmRt.then(rt => ({ gzm: true, ok: !!(rt && rt.ok), t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null, f: rt && rt.ok && rt.fc ? rt.fc[leg.trip] || null : null }));
    }
    const k = leg.scheduleId + "|" + leg.orderId + "|" + date;
    if (!cache.has(k)) {
      cache.set(k, trainDetailsForDay(origin, leg, date));
    }
    return cache.get(k);
  };
}
// TODO 93: komunikaty przewoźnika i ZTM dla pilnowanych połączeń (autor).
// Koleje Śląskie: lista „Utrudnienia bieżące” (zwykły HTML, robots.txt jej nie blokuje; pamięć brzegowa 4 min),
// wpisy z dzisiejszą datą, dopasowanie po numerze pociągu. ZTM GZM: komunikaty z GTFS-RT (/api/gzm-rt → alerts),
// dopasowanie po kursie albo linii.
const KS_URL = "https://www.kolejeslaskie.pl/utrudnienia/utrudnienia-biezace/";
const PL_MONTHS = { stycznia: 1, lutego: 2, marca: 3, kwietnia: 4, maja: 5, czerwca: 6, lipca: 7, sierpnia: 8, września: 9, października: 10, listopada: 11, grudnia: 12 };
function decodeHtml(s) { return String(s || "").replace(/<[^>]+>/g, " ").replace(/&#8211;|&ndash;/g, "–").replace(/&#8212;|&mdash;/g, "—").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&quot;|&#8220;|&#8221;|&#8222;/g, "\"").replace(/&#039;|&#8217;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim(); }
async function ksNotices(today) {
  try {
    const r = await fetch(KS_URL, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: 240, cacheEverything: true } });
    if (!r.ok) return [];
    const html = await r.text(), out = new Map();
    const re = /<a[^>]+href="(https:\/\/www\.kolejeslaskie\.pl\/utrudnienie\/[^"#?]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m;
    while ((m = re.exec(html))) {
      const title = decodeHtml(m[2]); if (title.length < 25 || out.has(m[1])) continue;
      const back = html.slice(Math.max(0, m.index - 1500), m.index);
      const dates = [...back.matchAll(/(\d{1,2})\s+(stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|września|października|listopada|grudnia)\s+(\d{4})/g)];
      const dm = dates[dates.length - 1];
      const date = dm ? dm[3] + "-" + String(PL_MONTHS[dm[2]]).padStart(2, "0") + "-" + String(dm[1]).padStart(2, "0") : "";
      if (date !== today) continue;
      const nums = [...title.matchAll(/(?:nr\.?\s*|Pociąg\s+)(\d{4,6})/gi)].map(x => x[1]);
      // id z adresu i długości tytułu — „Aktualizacja: …” pod tym samym adresem to nowe powiadomienie
      out.set(m[1], { id: "ks:" + m[1].split("/utrudnienie/")[1].replace(/\/$/, "").slice(0, 50) + ":" + title.length, src: "Koleje Śląskie", title, url: m[1], nums });
    }
    return [...out.values()];
  } catch (e) { return []; }
}
async function carrierNotices(origin, conns, today) {
  const nums = new Set(), lines = new Set(), trips = new Set();
  for (const c of conns) for (const l of c.legs || []) {
    if (/^(krk|ryb|cze|wro|opo|bie|chr|olk)/.test(l.trip || "")) continue;   // komunikaty ZTM nie dotyczą linii krakowskich
    if (l.mode === "gzm") { if (l.trip) trips.add(String(l.trip)); if (l.train && l.train.number) lines.add(String(l.train.number)); }
    else if (l.train && l.train.number) nums.add(String(l.train.number));
  }
  const found = [];
  if (nums.size) for (const n of await ksNotices(today)) if (n.nums.some(x => nums.has(x))) found.push(n);
  if (lines.size || trips.size) {
    const rt = await fetchJson(origin, "/api/gzm-rt");
    for (const a of (rt && Array.isArray(rt.alerts) ? rt.alerts : [])) {
      if (!(a.t || []).some(t => trips.has(String(t))) && !(a.r || []).some(r => lines.has(String(r)))) continue;
      found.push({ id: "ztm:" + a.id, src: "ZTM", title: (a.h || "") + (a.d ? " — " + a.d.slice(0, 160) : ""), url: "/planer/#pilnowane" });
    }
  }
  return found;
}
// czy pociąg z zagranicy już ruszył ze stacji początkowej (wg rozkładu); nowM — minuty względem dnia odjazdu
function abroadRunning(ab, boardTime, nowM) {
  let o = GuardCore.hm(ab.originDep); const b = GuardCore.hm(boardTime);
  if (o == null || b == null) return false;
  if (o > b) o -= 1440;
  return nowM != null ? nowM >= o : o <= b - 25;
}
// TODO 91: treść skrótu przed wyjściem (6 języków — GuardCore.gx).
export function briefText(conn, res, readings, lang, nowM) {
  const g = (k, p) => GuardCore.gx(lang, k, p), tx = GuardCore.tx(lang);
  const EM = { ok: "🟢", risk: "🟡", broken: "🔴", missed: "🔴", cancelled: "⚫", nodata: "❔", done: "🏁" };
  const parts = [];
  conn.legs.forEach((l, i) => {
    const x = res.legs[i] || {};
    const lab = GuardCore.trainLabel(l.train) + " " + l.board.time;
    if (x.noData) parts.push(lab + ": " + g("bNoData"));
    else if (x.cancelled) parts.push(lab + ": ⚫ " + g(x.cancelLikely ? "bLikely" : "bCan") + (x.cancelSection && tx.sec ? tx.sec.replace("{a}", x.cancelSection.from).replace("{b}", x.cancelSection.to).replace("{z}", x.cancelSection.zka ? tx.zka : "") : ""));
    else if (x.gzm) parts.push(lab + (x.delayDep ? " +" + x.delayDep + " min" : g(x.depSource === "sched" ? "bSched" : "bOnTime")));   // TODO 288: bez danych na żywo nie piszemy „planowo”
    else {
      const rd = readings && readings[i], o = rd && Array.isArray(rd.route) ? rd.route[0] : null;
      // 19.12 (notatka: Ex 43016 Olomouc → TG): pociąg rusza za granicą — PLK nie zna tam ani pozycji, ani opóźnienia,
      // więc nie piszemy „planowo, jeszcze nie wyruszył”, tylko „wg rozkładu, jedzie za granicą, dane PLK od …”.
      const ab = x.abroad && !x.started ? x.abroad : null, abRun = ab && abroadRunning(ab, l.board.time, nowM);
      const state = x.started ? (rd && rd.lastConfirmedStation ? g("bRunLast", { w: rd.lastConfirmedStation }) : g("bRun"))
        : abRun ? g("bAbroad", { st: ab.origin, t: ab.originDep, p: ab.plkFrom, pt: ab.plkTime })
        : (o ? g("bNotYet", { st: o.stationName, t: o.plannedDeparture || o.plannedTime || "" }) : "");
      parts.push(lab + (x.delayDep > 0 ? " +" + x.delayDep + " min" : g(ab && x.depSource !== "forecast" ? "bSched" : "bOnTime")) + (state ? ", " + state : "") + (x.platformDep && !GuardCore.isBus(x.platformDep) ? g("bPlat", { p: x.platformDep }) : "") + (x.bus ? ", " + GuardCore.busText(x.bus, lang) : ""));
    }
    // decyzja 26.11: obieg składu w briefie tylko, gdy zagraża pociągowi (opóźniony / odwołany skład)
    if (x.rotation && !x.started && GuardCore.rotationRisk(x)) parts.push("🔁 " + GuardCore.rotationLine(x.rotation, x.originName, lang));
  });
  res.transfers.forEach(t => { if (t.status !== "nodata" && t.status !== "cancelled") parts.push(g("bXfer", { st: t.station, n: t.slack })); });
  const msgs = new Set();
  (readings || []).forEach(d => (d && Array.isArray(d.disruptions) ? d.disruptions : []).forEach(m => { if (m && m.message) msgs.add(m.message.length > 90 ? m.message.slice(0, 88) + "…" : m.message); }));
  [...msgs].slice(0, 2).forEach(m => parts.push("⚠️ " + m));
  // wsiadasz za granicą i nic nie wiadomo na żywo — nie 🟢, tylko ❔ (jak „brak danych zza granicy” w Pilnowanych)
  const st = res.status === "ok" && res.legs.some(x => x && x.abroad && x.abroad.board && !x.started) ? "nodata" : res.status;
  return { title: "📋 " + (EM[st] || "") + " " + conn.from + " → " + conn.to + " " + conn.legs[0].board.time, body: parts.join(" · ") };
}
// 7.12 (TODO 161, dalszy ciąg): prognoza „autobus kończy poprzedni kurs” także w powiadomieniach. Autor od razu, wszyscy od 7.12 17:00.
// Po ruszeniu z pętli ZTM podaje na pierwszym przystanku fałszywe 0, a między kursami autobus na chwilę znika z danych — wtedy
// trzymamy ostatnią prognozę (do 15 min przy pierwszym przystanku, do 8 min przy braku danych), żeby nie wysłać błędnego „znów bezpiecznie”.
// store: { kurs: [s, minuta zapisu] } w stanie strażnika; minuta odświeżana najwyżej co 4 min (zapisy KV).
function gzmForecast(rd, trip, held, store, nowM) {
  const h = held && held[trip], t = rd.t;
  if (!t && rd.f) {
    store[trip] = h && Math.abs(h[0] - rd.f[0]) < 60 && nowM - h[1] < 4 ? h : [rd.f[0], nowM];
    return { gzm: true, t: [null, rd.f[0], null, null, null, "fc", rd.f[1], rd.f[2]] };
  }
  const firstZero = t && t[1] !== "X" && (t[0] == null || t[0] <= 1) && Math.abs(Number(t[1]) || 0) < 60;
  if (h && ((firstZero && nowM - h[1] <= 15) || (!t && nowM - h[1] <= 8))) { store[trip] = h; return { gzm: true, t: [null, h[0], null, null, null, "fc"] }; }
  return rd;
}
const FC_LATE_MIN = 5, FC_TXT = {
  pl: ["{l} z {p}: ok. +{n} min", "{s}: odjazd ok. {t} zamiast {p}. Pojazd kończy jeszcze poprzedni kurs (prognoza)."],
  en: ["{l} at {p}: about +{n} min", "{s}: departure at about {t} instead of {p}. The vehicle is still finishing its previous trip (forecast)."],
  de: ["{l} um {p}: ca. +{n} Min.", "{s}: Abfahrt ca. {t} statt {p}. Das Fahrzeug beendet noch die vorherige Fahrt (Prognose)."],
  cs: ["{l} v {p}: asi +{n} min", "{s}: odjezd asi {t} místo {p}. Vozidlo ještě dokončuje předchozí spoj (prognóza)."],
  es: ["{l} de las {p}: unos +{n} min", "{s}: salida hacia las {t} en vez de las {p}. El vehículo aún termina su viaje anterior (previsión)."],
  uk: ["{l} о {p}: близько +{n} хв", "{s}: відправлення близько {t} замість {p}. Транспорт ще завершує попередній рейс (прогноз)."] };
// TODO 308: osobne powiadomienie, gdy spóźniony skład opóźni odjazd pilnowanego pociągu, który jeszcze nie wyruszył.
// Status przesiadki może się przy tym nie zmienić (już była „na styk”), więc zwykłe powiadomienie strażnika tego nie łapie.
const ROT_PUSH_TX = {
  pl: { late: ["🔁 {tr}: prawdopodobnie ok. +{n} min", "{st}: odjazd ok. {t} zamiast {p}. {why}"], less: ["🔁 {tr}: opóźnienie maleje", "{st}: odjazd ok. {t} (rozkład {p}). Nie zwlekaj. {why}"], can: ["⚠️ {tr}: skład może nie przyjechać", "{st} {p}: pociąg może zostać odwołany albo opóźniony. {why}"], set: "Skład jedzie jeszcze jako {in}.", xfer: " Na przesiadkę masz ok. {s} min." },
  en: { late: ["🔁 {tr}: probably about +{n} min", "{st}: departure about {t} instead of {p}. {why}"], less: ["🔁 {tr}: the delay is shrinking", "{st}: departure about {t} (timetable {p}). Don't linger. {why}"], can: ["⚠️ {tr}: the train set may not arrive", "{st} {p}: the train may be cancelled or delayed. {why}"], set: "The train set is still running as {in}.", xfer: " About {s} min to change." },
  de: { late: ["🔁 {tr}: wahrscheinlich ca. +{n} Min.", "{st}: Abfahrt ca. {t} statt {p}. {why}"], less: ["🔁 {tr}: die Verspätung sinkt", "{st}: Abfahrt ca. {t} (Fahrplan {p}). Nicht trödeln. {why}"], can: ["⚠️ {tr}: die Garnitur kommt evtl. nicht", "{st} {p}: der Zug kann ausfallen oder sich verspäten. {why}"], set: "Die Garnitur fährt noch als {in}.", xfer: " Zum Umsteigen ca. {s} Min." },
  cs: { late: ["🔁 {tr}: nejspíš asi +{n} min", "{st}: odjezd asi {t} místo {p}. {why}"], less: ["🔁 {tr}: zpoždění klesá", "{st}: odjezd asi {t} (jízdní řád {p}). Neotálej. {why}"], can: ["⚠️ {tr}: souprava možná nepřijede", "{st} {p}: vlak může být zrušen nebo zpožděn. {why}"], set: "Souprava ještě jede jako {in}.", xfer: " Na přestup asi {s} min." },
  es: { late: ["🔁 {tr}: probablemente unos +{n} min", "{st}: salida hacia las {t} en vez de las {p}. {why}"], less: ["🔁 {tr}: el retraso disminuye", "{st}: salida hacia las {t} (horario {p}). No te demores. {why}"], can: ["⚠️ {tr}: puede que la composición no llegue", "{st} {p}: el tren puede cancelarse o retrasarse. {why}"], set: "La composición aún circula como {in}.", xfer: " Unos {s} min para el transbordo." },
  uk: { late: ["🔁 {tr}: імовірно бл. +{n} хв", "{st}: відправлення близько {t} замість {p}. {why}"], less: ["🔁 {tr}: затримка зменшується", "{st}: відправлення близько {t} (за розкладом {p}). Не зволікай. {why}"], can: ["⚠️ {tr}: состав може не прибути", "{st} {p}: поїзд можуть скасувати або затримати. {why}"], set: "Состав ще їде як {in}.", xfer: " На пересадку бл. {s} хв." } };
export const ROT_MIN = 5;
// Co wysłać dla odcinka i: prev = opóźnienie z ostatniego powiadomienia (liczba, „X” albo null). Zwraca { level, kind } albo null.
export function rotPush(x, prev) {
  const ro = x && x.rotation;
  if (!ro || x.noData || x.started || x.cancelled) return null;
  if (ro.cancelled || (ro.prev && ro.prev.cancelled)) return prev === "X" ? null : { level: "X", kind: "can" };
  const n = Math.max(0, x.delayDep || 0, ro.expDelay || 0), was = typeof prev === "number" ? prev : null;
  if (was == null) return GuardCore.rotationRisk(x) ? { level: n, kind: "late" } : null;
  if (n >= was + ROT_MIN) return { level: n, kind: "late" };
  return n <= was - ROT_MIN ? { level: n, kind: "less" } : null;
}
export function rotPushMessage(conn, res, i, hit, lang) {
  const T = ROT_PUSH_TX[lang] || ROT_PUSH_TX.pl, l = conn.legs[i], x = res.legs[i], ro = x.rotation, tr = i > 0 ? res.transfers[i - 1] : null;
  const n = hit.level === "X" ? 0 : hit.level, ref = ro.cancelled || !ro.prev || !ro.prev.cancelled ? ro : ro.prev;
  const p = { tr: GuardCore.trainLabel(l.train), st: l.board.stationName, p: l.board.time, t: GuardCore.fmt(GuardCore.hm(l.board.time) + n), n };
  const fill = s => s.replace(/\{([a-z]+)\}/g, (m, k) => p[k]);
  p.why = T.set.replace("{in}", ref.label + (ref.delay ? " +" + ref.delay + " min" : ""));
  let [title, body] = T[hit.kind].map(fill);
  const slack = tr && typeof tr.slack === "number" ? tr.slack + n - Math.max(0, x.delayDep || 0) : null;
  if (hit.kind !== "can" && slack != null && slack >= 0) body += T.xfer.replace("{s}", slack);
  return { title, body };
}
// TODO 168: „⚡ szybciej dojedziesz innym pociągiem” — tytuł, treść, dopisek gdy pociąg jeszcze nie wyruszył
const FAST_TXT = {
  pl: ["⚡ Szybciej: {tr} o {dep}", "{st} {dep} → {to} {arr}, {n} min wcześniej niż {old} (+{d} min).", " Ten pociąg jeszcze nie wyruszył."],
  en: ["⚡ Faster: {tr} at {dep}", "{st} {dep} → {to} {arr}, {n} min earlier than {old} (+{d} min).", " This train has not set off yet."],
  de: ["⚡ Schneller: {tr} um {dep}", "{st} {dep} → {to} {arr}, {n} Min. früher als {old} (+{d} Min.).", " Dieser Zug ist noch nicht losgefahren."],
  cs: ["⚡ Rychleji: {tr} v {dep}", "{st} {dep} → {to} {arr}, o {n} min dříve než {old} (+{d} min).", " Tento vlak ještě nevyjel."],
  es: ["⚡ Más rápido: {tr} a las {dep}", "{st} {dep} → {to} {arr}, {n} min antes que {old} (+{d} min).", " Este tren aún no ha salido."],
  uk: ["⚡ Швидше: {tr} о {dep}", "{st} {dep} → {to} {arr}, на {n} хв раніше, ніж {old} (+{d} хв).", " Цей поїзд ще не вирушив."] };
async function runGuard(env, origin, token, profile, subs, conns, fetchTrain, summary, lang, light) {
  let prevState = {};
  try { prevState = JSON.parse((await env.USER_PROFILES.get(GUARD_STATE_PREFIX + token)) || "{}") || {}; } catch (e) {}
  const set = guardSettingsOf(profile);
  const next = {};
  // 24.11 (v6.84): obieg składu, „czy poczeka”, skrót przed wyjściem, plan B i komunikaty KŚ/ZTM — dla wszystkich
  const author = true, rotBoards = new Map();
  // TODO 342 / 371 (profil autora)
  const n342 = true;   // dla wszystkich od 31.12 (decyzja autora)
  let startAlt;
  let waitStats;
  for (const conn of conns) {
    if (conn._remind) {
      const prevR = prevState[conn.id] || {};
      next[conn.id] = Object.assign({}, prevR, { reminded: true });
      if (prevR.reminded) continue;
      const rm = GuardCore.remindMessage(conn, lang);
      for (const sub of subs) {
        try { const st = await sendPush(env, sub, { title: rm.title, body: rm.body, url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane" }); if (st >= 200 && st < 300) { summary.pushSent++; summary.guardReminders = (summary.guardReminders || 0) + 1; } }
        catch (e) { summary.errors.push(token + " push (guard remind): " + e.message); }
      }
      continue;
    }
    summary.guardChecked = (summary.guardChecked || 0) + 1;
    const readings = await Promise.all(conn.legs.map((l, i) => fetchTrain(l, GuardCore.legDate(conn, i))));   // TODO 185: odcinek po północy — następny dzień
    const fcStore = {}, fcPrev = prevState[conn.id] || {};
    if (Date.now() >= Date.parse("2026-12-07T17:00:00+01:00") || profile.showVersion === true)
      conn.legs.forEach((l, i) => { if (l.mode === "gzm" && l.trip && readings[i] && readings[i].gzm) readings[i] = gzmForecast(readings[i], l.trip, fcPrev.fc, fcStore, Math.floor(Date.now() / 60000)); });
    // TODO 88 (autor): obieg składu — tablica stacji początkowej z przyjazdami, gdy kurs jeszcze nie wyruszył.
    if (author && GuardCore.rotationQuery) {
      for (let i = 0; i < conn.legs.length; i++) {
        const l = conn.legs[i], rd = readings[i];
        if (l.mode === "gzm" || !rd) continue;
        if (!GuardCore.rotationQuery(rd, conn.date)) continue;
        // 24.11: cały obieg na żywo (bieg poprzedniego kursu + ogniwo wcześniej, gdy jeszcze nie wyruszył)
        const getBoard = q => { const qq = Object.assign({}, q, { lite: "1" }), k = "rot|" + new URLSearchParams(qq).toString(); if (!rotBoards.has(k)) rotBoards.set(k, fetchJson(origin, "/api/departures?" + new URLSearchParams(qq).toString())); return rotBoards.get(k); };   // TODO 155/156: lite
        const getTrain = (r, date) => { const k = "rt|" + r.scheduleId + "|" + r.orderId + "|" + date; if (!rotBoards.has(k)) rotBoards.set(k, fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: r.scheduleId, orderId: r.orderId, operatingDate: date, train: r.train }).toString())); return rotBoards.get(k); };
        rd._rot = await rotResolve(origin, rd, (l.train && l.train.number) || rd.train, conn.date, getBoard, getTrain);
        summary.guardRotation = (summary.guardRotation || 0) + 1;
      }
    }
    // TODO 75 (autor): czy pociąg zwykle czeka na spóźniony dowożący — statystyka z tablic
    if (author && waitStats === undefined) waitStats = await fetchJson(origin, "/data/czekanie.json");
    const res = GuardCore.evaluate(conn, readings, { minTransfer: set.minTransfer, waitStats: author ? waitStats : null, n342, xfer2: !!author || Date.now() >= Date.parse("2026-11-27T16:00:00+01:00") });   // TODO 129: etapy przesiadki (autor)
    const t = res.transfers[res.worst];
    const prev = prevState[conn.id] || null;
    const cur = { status: res.asPlanned ? "ok" : res.status, delayA: t && typeof t.delayA === "number" ? t.delayA : null };
    const hist = (prev && Array.isArray(prev.hist) ? prev.hist : []).slice(-5);
    if (typeof cur.delayA === "number" && hist[hist.length - 1] !== cur.delayA) hist.push(cur.delayA);
    // „brak danych” nie nadpisuje ostatniego znanego statusu (bez fałszywych „poprawa/pogorszenie”).
    const base = cur.status === "nodata" && prev ? prev : cur;
    // „+5 min” liczymy względem opóźnienia z OSTATNIEGO POWIADOMIENIA, nie z
    // poprzedniego odczytu — inaczej narastanie po minucie nigdy by nie dało ostrzeżenia.
    const prevForNotify = prev ? { status: prev.status, delayA: typeof prev.notifiedDelay === "number" ? prev.notifiedDelay : prev.delayA } : null;
    const kind = GuardCore.shouldNotify(prevForNotify, cur);
    next[conn.id] = { status: base.status, delayA: base.delayA, hist: hist.slice(-5), notifiedDelay: prev ? prev.notifiedDelay : undefined, alt: prev ? prev.alt : undefined, brief: prev ? prev.brief : undefined,
      fc: Object.keys(fcStore).length ? fcStore : undefined, fcLate: prev ? prev.fcLate : undefined, fast: prev ? prev.fast : undefined, rot: prev ? prev.rot : undefined };
    let briefNow = false;
    // pilnowany autobus/tramwaj ruszy z pętli później o ≥ 5 min: powiadomienie raz, kolejne dopiero przy +5 min więcej; odjazd w ciągu 60 min
    const nwF = warsawNow(), relF = GuardCore.hm(nwF.time) + dayDiff(nwF.date, conn.date) * 1440;
    const lateF = conn.legs.map((l, i) => ({ l, x: res.legs[i] || {} })).filter(o => o.l.mode === "gzm" && o.x.depSource === "fcBlock" && o.x.delayDep >= FC_LATE_MIN && GuardCore.hm(o.l.board.time) - relF <= 60 && GuardCore.hm(o.l.board.time) + o.x.delayDep >= relF
      && o.x.delayDep >= ((prev && prev.fcLate && prev.fcLate[o.l.trip]) || 0) + FC_LATE_MIN);
    // przy równoczesnym powiadomieniu o przesiadce osobnego nie wysyłamy
    if (lateF.length) {
      let okF = !!kind || !subs.length;
      if (!kind) for (const o of lateF) {
        const p = { l: GuardCore.trainLabel(o.l.train), p: o.l.board.time, n: o.x.delayDep, s: o.l.board.stationName, t: GuardCore.fmt(GuardCore.hm(o.l.board.time) + o.x.delayDep) };
        const [ti, bo] = (FC_TXT[lang] || FC_TXT.pl).map(s => s.replace(/[{]([a-z])[}]/g, (m, k) => p[k]));
        for (const sub of subs) {
          try { const st = await sendPush(env, sub, { title: ti, body: bo, url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane", kind: "guard", tag: "fclate-" + conn.id }); if (st >= 200 && st < 300) { okF = true; summary.pushSent++; summary.guardFcLate = (summary.guardFcLate || 0) + 1; } }
          catch (e) { summary.errors.push(token + " push (gzm fc): " + e.message); }
        }
      }
      if (okF) next[conn.id].fcLate = Object.assign({}, prev && prev.fcLate, Object.fromEntries(lateF.map(o => [o.l.trip, o.x.delayDep])));
    }
    // TODO 168 (profil autora): przesiadka OK, ale pociąg ≥ 10 min spóźniony, a inny dowiezie ≥ 10 min wcześniej. Szukamy przy odjeździe
    // w ciągu 60 min, ponownie po zmianie opóźnienia o ≥ 10 min albo po 15 min; ta sama propozycja — jedno powiadomienie.
    if (!kind && subs.length) {   // 15.12: dla wszystkich
      const o = GuardCore.fasterOrigin(conn, res, relF), pf = prev && prev.fast;
      if (o && GuardCore.hm(conn.legs[o.keep].board.time) - relF <= 60 && GuardCore.fasterAgain(pf, o, relF, 15)) {
        const api = (p, q) => fetchJson(origin, "/api/" + p + "?" + new URLSearchParams(q).toString());
        const best = (await GuardCore.fasterFind(conn, o, relF, q => api("planner", Object.assign({ live: "0" }, q)), q => api("departures", q), fetchTrain))[0];
        summary.guardFastSearches = (summary.guardFastSearches || 0) + 1;
        const st = next[conn.id].fast = { st: o.station, d: o.delay, at: relF, p: pf ? pf.p : undefined };
        const key = best ? best.it.legs.map(l => l.train && l.train.number).join("+") : "";
        if (best && key !== st.p) {
          const [ti, bo, ns] = FAST_TXT[lang] || FAST_TXT.pl;
          const p = { tr: best.it.legs.map(l => GuardCore.trainLabel(l.train)).join(" + "), dep: best.dep, arr: best.arr, n: best.gain, st: o.station, to: conn.to, old: GuardCore.trainLabel(conn.legs[o.late].train), d: o.delay };
          const f = s => s.replace(/[{]([a-z]+)[}]/g, (m, k) => p[k]);
          for (const sub of subs) {
            try { const c = await sendPush(env, sub, { title: f(ti), body: f(bo) + (best.ticket.length ? " " + GuardCore.ticketText(best.ticket, lang) : "") + (best.started ? "" : ns), url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane", kind: "guard", tag: "fast-" + conn.id }); if (c >= 200 && c < 300) { st.p = key; summary.pushSent++; summary.guardFast = (summary.guardFast || 0) + 1; } }
            catch (e) { summary.errors.push(token + " push (szybciej): " + e.message); }
          }
        }
      }
    }
    // TODO 91 (autor): skrót przed wyjściem — raz, 20–35 min przed wyjściem z domu (odjazd − dojście):
    // stan pociągów, przesiadki, obieg składu i komunikaty PLK dla tych kursów. Bez dodatkowych zapytań do PLK.
    if (author && !(prev && prev.brief) && !kind) {
      const rcfg = profile.guardReminders && profile.guardReminders[conn.id];
      const walk = rcfg && rcfg.walk != null && rcfg.walk !== "" && Number.isFinite(Number(rcfg.walk)) ? Number(rcfg.walk) : GuardCore.REM_DEFAULTS.walk;
      const nw = warsawNow(), rel = GuardCore.hm(nw.time) + dayDiff(nw.date, conn.date) * 1440;
      const leave = GuardCore.hm(conn.legs[0].board.time) - walk;
      // TODO 110 (27.11, Twoja decyzja): skrót ok. 20 min przed odjazdem ze stacji, na której WSIADASZ (nie ze stacji
      // początkowej pociągu). Pełny przebieg idzie co 5 min, więc okno 24…12 min przed odjazdem — pierwszy przebieg w nim
      // wypada ok. 20 min przed (np. odjazd 5:21 → skrót ok. 5:00).
      const dep0 = GuardCore.hm(conn.legs[0].board.time);
      const bFrom = dep0 - 24, bTo = dep0 - 12;
      if (dep0 != null && rel >= bFrom && rel <= bTo) {
        const b = briefText(conn, res, readings, lang, rel);
        let sent = false;
        for (const sub of subs) {
          try { const st = await sendPush(env, sub, { title: b.title, body: b.body, url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane", kind: "guard", tag: "brief-" + conn.id }); if (st >= 200 && st < 300) { sent = true; summary.pushSent++; summary.guardBriefs = (summary.guardBriefs || 0) + 1; } }
          catch (e) { summary.errors.push(token + " push (brief): " + e.message); }
        }
        if (sent || !subs.length) next[conn.id].brief = conn.date;
        briefNow = sent;
      }
    }
    // TODO 308: spóźniony skład → opóźniony odjazd. Gdy ten sam przebieg wysyła już skrót albo powiadomienie o obiegu, nie dublujemy.
    const rotHits = res.legs.map((x, i) => ({ i, hit: rotPush(x, prev && prev.rot && prev.rot[i] != null ? prev.rot[i] : prev && prev.pre ? prev.pre[i] : null) })).filter(o => o.hit);
    if (rotHits.length && subs.length) {
      const inMain = !!kind && GuardCore.message(conn, res, kind, lang, null).body.startsWith("🔁");
      for (const { i, hit } of rotHits) {
        let sent = (briefNow && GuardCore.rotationRisk(res.legs[i])) || (inMain && i === res.legs.findIndex(x => GuardCore.rotationRisk(x)));
        if (!sent) {
          const m = rotPushMessage(conn, res, i, hit, lang);
          for (const sub of subs) {
            try { const st = await sendPush(env, sub, { title: m.title, body: m.body, url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane", kind: "guard", tag: "rot-" + conn.id + "-" + i }); if (st >= 200 && st < 300) { sent = true; summary.pushSent++; summary.guardRotPushes = (summary.guardRotPushes || 0) + 1; } }
            catch (e) { summary.errors.push(token + " push (skład): " + e.message); }
          }
        }
        if (sent) next[conn.id].rot = Object.assign({}, next[conn.id].rot, { [i]: hit.level });
      }
    }
    if (!kind) continue;
    // Etap 3: przy 🔴/⚫ najlepsza alternatywa do treści powiadomienia. Wyszukiwarka
    // jest ciężka, więc szukamy TYLKO przy wysyłce ostrzeżenia, a wynik dla tego
    // samego miejsca i godziny startu bierzemy z pamięci (stan w KV).
    let altText = null;
    if ((res.status === "broken" || res.status === "cancelled" || res.status === "risk") && kind !== "better") {   // notatka 25.11: plan B już przy 🟡 — dla wszystkich
      if (startAlt === undefined) startAlt = Date.now() >= Date.parse('2026-12-07T17:00:00+01:00') || (profile.showVersion === true && await isAuthor(env, token));   // TODO 153: dla wszystkich od 7.12 17:00
      const o = GuardCore.altOrigin(conn, res, { startAlt });
      if (o && !(o.mixed && !o.plkTo)) {
        const key = o.station + "|" + o.time;
        if (prev && prev.alt && prev.alt.key === key) altText = prev.alt.text || null;
        else {
          const d = await fetchJson(origin, "/api/planner?" + new URLSearchParams(GuardCore.altQuery(conn, o)).toString() + (Date.now() >= Date.parse('2026-12-07T17:00:00+01:00') ? "&live=0" : ""));
          // TODO 135: bez odwołanych pociągów
          const raw = d && Array.isArray(d.itineraries) ? GuardCore.pickAlternatives(d.itineraries, 5, conn, o) : [];
          const flt = raw.length && GuardCore.filterCancelledAlts ? await GuardCore.filterCancelledAlts(raw, conn.date, fetchTrain, 5) : { ok: raw };
          const picks = flt.ok.slice(0, author ? 2 : 1);
          // TODO 92 (autor): dwie alternatywy, a gdy plan B startuje z pierwszej stacji — „wyjdź o” (odjazd − dojście z przypomnień)
          const walk = (() => { const r = profile.guardReminders && profile.guardReminders[conn.id]; const w = r && r.walk != null && r.walk !== "" ? Number(r.walk) : GuardCore.REM_DEFAULTS.walk; return Number.isFinite(w) ? w : GuardCore.REM_DEFAULTS.walk; })();
          altText = picks.length ? picks.map(it => {
            let s = GuardCore.altText(it, lang);
            if (author && o.keep === 0) { const dep = GuardCore.hm(it.departureTime || it.legs[0].board.time); if (dep != null) s += GuardCore.gx(lang, "leave", { t: GuardCore.fmt(dep - walk) }); }
            return s;
          }).join(author ? GuardCore.gx(lang, "or") : "") : null;
          next[conn.id].alt = { key, text: altText };
          summary.guardAltSearches = (summary.guardAltSearches || 0) + 1;
        }
      }
    }
    const msg = GuardCore.message(conn, res, kind, lang, altText);
    // TODO 126 (27.11, autor): kiedy PLK pokazało zmianę, a kiedy ją wykryliśmy — do oceny opóźnienia powiadomień
    if (author) {
      const wi = res.worst >= 0 ? res.worst : 0, rdA = readings[wi], nwd = warsawNow();
      const plk = rdA && rdA.lastConfirmedStation ? (rdA.lastConfirmedStation + " " + (rdA.lastConfirmedTime || "")).trim() : "";
      const tA = conn.legs[wi] && conn.legs[wi].train ? GuardCore.trainLabel(conn.legs[wi].train) : "";
      msg.body += " ⏱️ " + (plk ? "PLK: " + tA + " ostatnio " + plk + " · " : "") + "wykryte " + nwd.time;
      next[conn.id].det = { at: nwd.time, plk: plk, kind: kind };
    }
    const payload = { title: msg.title, body: msg.body, url: "/planer/?gid=" + encodeURIComponent(conn.id) + "#pilnowane", kind: "guard", tag: "guard-" + conn.id };
    let sent = false;
    for (const sub of subs) {
      try {
        const st = await sendPush(env, sub, payload);
        if (st >= 200 && st < 300) { summary.pushSent++; summary.guardPushes = (summary.guardPushes || 0) + 1; sent = true; }
      } catch (e) { summary.errors.push(token + " push (guard): " + e.message); }
    }
    if (sent) next[conn.id].notifiedDelay = cur.delayA;
    // TODO 342: nieudana wysyłka — nie zapisujemy nowego statusu, następny przebieg spróbuje ponownie (do 3 razy)
    else if (n342 && subs.length && ((prev && prev.fail) || 0) < 3) Object.assign(next[conn.id], { status: prev ? prev.status : undefined, delayA: prev ? prev.delayA : null, det: undefined, fail: ((prev && prev.fail) || 0) + 1 });
  }
  // TODO 93 (autor): komunikaty przewoźnika / ZTM dla pilnowanych kursów — każdy raz (lista „_seen” w stanie).
  if (author) {
    const seen = Array.isArray(prevState._seen) ? prevState._seen : [];
    next._seen = seen;
    const live = conns.filter(c => !c._remind);
    if (live.length) {
      const nw = warsawNow();
      // TODO 131 (27.11): aktualizacje komunikatu o tym samym pociągu ZASTĘPUJĄ poprzednie (wspólny tag), a w jednym
      // przebiegu wysyłamy tylko ostatnią — mniej serii powiadomień (Chrome odebrał zgodę „za spam”).
      const fresh = (await carrierNotices(origin, live, nw.date)).filter(n => !seen.includes(n.id));
      const byTag = new Map();
      for (const n of fresh) { n.tag = (n.nums && n.nums.length ? "ks-" + n.nums[0] : n.id).slice(0, 60); byTag.set(n.tag, n); }
      for (const n of fresh) {
        if (byTag.get(n.tag) !== n) { next._seen = next._seen.concat(n.id).slice(-80); continue; }
        for (const sub of subs) {
          try { const st = await sendPush(env, sub, { title: "📢 " + n.src, body: n.title, url: n.url, kind: "guard", tag: n.tag }); if (st >= 200 && st < 300) { summary.pushSent++; summary.guardNotices = (summary.guardNotices || 0) + 1; } }
          catch (e) { summary.errors.push(token + " push (notice): " + e.message); }
        }
        next._seen = next._seen.concat(n.id).slice(-80);
      }
    }
  }
  // TODO 152: stan okna obiegu (pre) połączeń spoza bieżącego przebiegu — nie gubimy go przy zapisie
  for (const k of Object.keys(prevState)) if (k !== "_seen" && !next[k] && prevState[k] && prevState[k].pre) next[k] = { pre: prevState[k].pre };
  for (const k of Object.keys(next)) if (k !== "_seen" && prevState[k] && prevState[k].pre && next[k] && !next[k].pre) next[k].pre = prevState[k].pre;
  // Zapis tylko przy zmianie (limit zapisów KV).
  // 28.11 (ostrzeżenie Cloudflare: 50% dziennego limitu KV): w przebiegu CO MINUTĘ nie zapisujemy samych zmian opóźnienia
  // i jego historii (delayA, hist) — zmieniały się prawie co minutę przy dużych opóźnieniach; zapisze je pełny przebieg (co 5 min).
  // Status, wysłane powiadomienia, alternatywy, skrót itd. — zapisywane od razu, jak dotąd.
  const strip = o => JSON.stringify(o, (k, v) => (k === "delayA" || k === "hist" || k === "fc") ? undefined : v);
  const changed = light ? strip(next) !== strip(prevState) : JSON.stringify(next) !== JSON.stringify(prevState);
  if (light && !changed && JSON.stringify(next) !== JSON.stringify(prevState)) summary.guardWriteSkipped = (summary.guardWriteSkipped || 0) + 1;
  if (changed) {
    await env.USER_PROFILES.put(GUARD_STATE_PREFIX + token, JSON.stringify(next), { expirationTtl: GUARD_STATE_TTL });
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.USER_PROFILES) return json({ ok: false, error: "Brak magazynu profili (KV USER_PROFILES)" }, 500);
  if (!env.VAPID_PRIVATE_KEY) return json({ ok: false, error: "Brak VAPID_PRIVATE_KEY" }, 500);
  if (!env.PUSH_TICK_SECRET) return json({ ok: false, error: "Brak PUSH_TICK_SECRET" }, 500);

  const auth = request.headers.get("Authorization") || "";
  if (auth !== `Bearer ${env.PUSH_TICK_SECRET}`) {
    return json({ ok: false, error: "Nieautoryzowany" }, 401);
  }

  const origin = new URL(request.url).origin;
  const summary = { profilesChecked: 0, profilesNotified: 0, trainsChecked: 0, trainsSkipped: 0, stationsChecked: 0, pushSent: 0, pushPruned: 0, errors: [] };
  const now = warsawNow();
  const nowMinutes = minutesOf(now.time);
  const fetchGuardTrain = guardTrainFetcher(origin);
  CZ_SRC = new URL(request.url).searchParams.get("guard") === "1" ? "pilnowane-co-minute" : "push-tick";
  if (new URL(request.url).searchParams.get("guard") === "1") return json({ ok: true, ...(await guardMinute(env, origin, now, nowMinutes, fetchGuardTrain, summary)) });
  const hotTokens = [];
  try { await dueReminders({ env, origin, now, fetchJson, send: sendPush, summary }); }
  catch (e) { summary.errors.push("kalendarz: " + e.message); }

  let dtChanges = null;
  try { dtChanges = await checkDisruptionTypes(env, origin, warsawNow().date, summary); }
  catch (e) { summary.errors.push(`disruption-types: ${e.message}`); }

  // Lista profili: z indeksu (co 5 min) albo pełne listowanie KV (minuta 0 każdej godziny lub brak indeksu).
  let idxNow = null;
  try { idxNow = JSON.parse((await env.USER_PROFILES.get(PUSH_INDEX_KEY)) || "null"); } catch (e) {}
  const fullPass = !Array.isArray(idxNow) || new Date().getUTCMinutes() < 5 || new URL(request.url).searchParams.get("full") === "1";
  let tokens = [];
  if (fullPass) {
    let cur;
    do {
      const page = await env.USER_PROFILES.list({ cursor: cur });
      for (const k of page.keys) if (TOKEN_RE.test(k.name)) tokens.push(k.name); // pomija klucze limitu, stanu itp.
      cur = page.list_complete ? null : page.cursor;
    } while (cur);
  } else tokens = idxNow;
  summary.source = fullPass ? "list" : "index";
  const withSubs = [];

  {
    for (const token of tokens) {

      let profile;
      try {
        const raw = await env.USER_PROFILES.get(token);
        profile = raw ? JSON.parse(raw) : null;
      } catch (e) {
        continue;
      }
      if (!profile) continue;

      const subs = Array.isArray(profile.pushSubscriptions) ? profile.pushSubscriptions : [];
      if (subs.length) withSubs.push(token);
      if (dtChanges && profile.showVersion === true && await isAuthor(env, token)) {
        for (const sub of subs) {
          try { await sendPush(env, sub, disruptionTypesPayload(dtChanges)); summary.pushSent++; }
          catch (e) { summary.errors.push(`${token} push (disruption-types): ${e.message}`); }
        }
      }
      const trains = Array.isArray(profile.trains) ? profile.trains : [];
      // 1.12 (prośba autora; dla wszystkich od 2.12 22:00): osobiste powiadomienie z wyprzedzeniem — 8.12 o 18:00 policz, ile pociągów
      // z „Moich pociągów” znika albo zmienia godzinę od 13.12 (smart-lookup na 14.12, gdy brak — 19.12 i 20.12).
      if (ttAdvanceDue(now, nowMinutes) && trains.length && (Date.now() >= Date.parse("2026-12-02T22:00:00+01:00") || (profile.showVersion === true && await isAuthor(env, token)))) {   // dla wszystkich od 2.12 22:00
        try {
          const miss = [], moved = [];
          for (const it of trains.slice(0, 30)) {
            let found = null;
            for (const d of ["2026-12-14", "2026-12-19", "2026-12-20"]) {
              const j = await fetchJson(origin, "/api/v2/smart-lookup?" + new URLSearchParams({ train: it.trainNum, station: it.station, date: d }));
              if (j && j.ok && j.orderId) { found = j; break; }
            }
            if (!found) { miss.push(it.trainNum); continue; }
            const a = GuardCore.hm(it.planTime || ""), b = GuardCore.hm(String(found.stationTime || "").slice(0, 5));
            if (a != null && b != null && a !== b) moved.push(it.trainNum);
          }
          if (miss.length || moved.length) {
            const lang = typeof profile.language === "string" ? profile.language : "pl", m = TT_ADV[lang] || TT_ADV.pl;
            const body = m[1].replace("{miss}", miss.length).replace("{moved}", moved.length).replace("{list}", miss.slice(0, 6).join(", ") || "—");
            for (const sub of subs) {
              try { const st = await sendPush(env, sub, { title: m[0], body, url: "/moje-pociagi/", tag: "tt-advance" }); if (st >= 200 && st < 300) summary.pushSent++; }
              catch (e) { summary.errors.push(`${token} push (tt advance): ${e.message}`); }
            }
          }
        } catch (e) { summary.errors.push(`${token} tt advance: ${e.message}`); }
      }
      if (ttNoticeDue(now, nowMinutes) && profile.alarmEnabled && trains.length) {
        for (const sub of subs) {
          try { await sendPush(env, sub, ttNoticePayload(typeof profile.language === "string" ? profile.language : "pl")); summary.pushSent++; }
          catch (e) { summary.errors.push(`${token} push (nowy rozkład): ${e.message}`); }
        }
      }
      // TODO 163: między 5:00 a 6:00 — tydzień przed zmianą kursowania; profile rozłożone na 12 przebiegów, żeby nie zalać PLK
      const calSlot = 300 + 5 * ([...token].reduce((a, c) => a + c.charCodeAt(0), 0) % 12);
      if (subs.length && trains.length && nowMinutes >= calSlot && nowMinutes < calSlot + 5) {
        try { await weekAhead({ env, origin, token, profile, subs, now, fetchJson, send: sendPush, summary }); }
        catch (e) { summary.errors.push(token + " kalendarz: " + e.message); }
      }
      const watchedStations = (Array.isArray(profile.watchedStations) ? profile.watchedStations : [])
        .filter(Boolean).slice(0, MAX_WATCHED_STATIONS);

      const useTrains = !!profile.alarmEnabled && trains.length > 0;
      const useStations = watchedStations.length > 0;
      const guardConns = subs.length ? activeGuardConnections(profile, now, nowMinutes) : [];
      if (guardConns.some(c => guardHot(c, now, nowMinutes))) hotTokens.push(token);
      // TODO 152 (4.12): okno obiegu przed zwykłym pilnowaniem — dla wszystkich od 7.12 17:00
      const rel152 = Date.now() >= Date.parse('2026-12-07T17:00:00+01:00');
      if (subs.length && (rel152 || profile.showVersion === true)) {
        const pre = preRotationConnections(profile, now, nowMinutes, new Set(guardConns.map(c => c.id)));
        if (pre.length && (rel152 || await isAuthor(env, token))) {
          try { await runRotationPre(env, origin, token, profile, subs, pre, fetchGuardTrain, summary, typeof profile.language === "string" ? profile.language : "pl"); }
          catch (e) { summary.errors.push(token + " rot pre: " + e.message); }
        }
      }
      if (!subs.length || (!useTrains && !useStations && !guardConns.length)) continue;

      summary.profilesChecked++;

      // Strażnik przesiadek — przed zwykłymi alarmami, żeby wiedzieć, które
      // pociągi pilnuje (dla nich alarm „Moje pociągi” milczy — mówi strażnik).
      const guardedTrainNums = new Set();
      if (guardConns.length) {
        for (const c of guardConns) if (!c._remind) for (const l of c.legs) if (l.train && l.train.number) guardedTrainNums.add(String(l.train.number));
        try {
          await runGuard(env, origin, token, profile, subs, guardConns, fetchGuardTrain, summary, typeof profile.language === "string" ? profile.language : "pl");
        } catch (e) { summary.errors.push(token + " guard: " + e.message); }
      }

      // Dwa NIEZALEŻNE źródła alarmu — pociągi z "Moich pociągów" i
      // obserwowane stacje w tle — trzymane osobno (nie w jednej wspólnej
      // liście `items` jak poprzednio), żeby można było wysłać dwa różne,
      // rozpoznawalne nagłówki powiadomienia zamiast jednego uniwersalnego
      // "Alarm pociągów" dla obu przypadków naraz.
      const trainItems = [], trainAlive = {};
      const authorTok = true;   // obieg składu w Moich pociągach — dla wszystkich od 24.11 (v6.84)
      const ttMissing = [];
      if (useTrains) {
        const state = await readTrainState(env, token, now.date);
        let stateChanged = false;
        const fcPush = true;   // TODO 269: push z samej prognozy — 18.12: dla wszystkich (decyzja autora)
        for (const item of trains) {
          if (!item || !item.station || !item.trainNum) continue;
          if (guardedTrainNums.has(String(item.trainNum))) { summary.trainsSkipped++; continue; } // mówi strażnik
          const key = trainKey(item);
          if (state.done.has(key) || !isInCheckWindow(item, nowMinutes)) {
            summary.trainsSkipped++;
            continue;
          }
          summary.trainsChecked++;
          try {
            const { lookup, done, alert, missing, alive } = await checkTrain(origin, item, state.lookups[key], authorTok, typeof profile.language === "string" ? profile.language : "pl", fcPush);
            if (missing && now.date >= TT_MISS_FROM && now.date <= TT_MISS_TO) ttMissing.push(item);
            if (lookup) { state.lookups[key] = lookup; stateChanged = true; }
            if (done) { state.done.add(key); stateChanged = true; }
            if (alert) trainItems.push(alert);
            if (alive) trainAlive[alive.key] = alive;
          } catch (e) {
            summary.errors.push(`${token}:${item.trainNum}: ${e.message}`);
          }
        }
        if (stateChanged) await writeTrainState(env, token, now.date, state);
        if (ttMissing.length) {
          let known = [];
          try { known = JSON.parse((await env.USER_PROFILES.get(TT_MISS_PREFIX + token)) || "[]") || []; } catch (e) {}
          const fresh = ttMissing.filter(x => !known.includes(trainKey(x)));
          if (fresh.length) {
            const m = TT_MISS[typeof profile.language === "string" ? profile.language : "pl"] || TT_MISS.pl;
            const list = fresh.map(x => x.trainNum + " (" + x.station + (x.planTime ? " " + x.planTime : "") + ")").join(", ");
            for (const sub of subs) {
              try { const st = await sendPush(env, sub, { title: m[0], body: m[1].replace("{list}", list), url: "/moje-pociagi/", tag: "tt-missing" }); if (st >= 200 && st < 300) summary.pushSent++; }
              catch (e) { summary.errors.push(token + " push (tt missing): " + e.message); }
            }
            await env.USER_PROFILES.put(TT_MISS_PREFIX + token, JSON.stringify(known.concat(fresh.map(trainKey)).slice(-100)), { expirationTtl: 90 * 86400 });
            summary.ttMissing = (summary.ttMissing || 0) + fresh.length;
          }
        }
      }
      const stationItems = [];
      if (useStations) {
        const followUps = stationFollowUps(subs, now.date, nowMinutes);
        for (const station of watchedStations) {
          summary.stationsChecked++;
          try {
            stationItems.push(...await checkStation(origin, station, followUps));
          } catch (e) {
            summary.errors.push(`${token}:stacja ${station}: ${e.message}`);
          }
        }
      }

      let subsNow = subs;
      const lang = typeof profile.language === "string" ? profile.language : "pl";
      subsNow = await notifyForSource(env, token, subsNow, trainItems, "notifiedTrain", "lastSignatureTrain", "train", summary, now.date, lang, trainAlive);
      subsNow = await notifyForSource(env, token, subsNow, stationItems, "notifiedStation", "lastSignatureStation", "station", summary, now.date, lang);

      if (subsNow !== subs && !(await isDeleted(env, token))) {   // profil usunięty w trakcie: nie zapisuj go z powrotem
        profile.pushSubscriptions = subsNow;
        delete profile.pushLastSignature; // pole z poprzedniej, wadliwej logiki — już nieużywane

        await env.USER_PROFILES.put(token, JSON.stringify(profile), {
          expirationTtl: PROFILE_TTL_SECONDS,
          metadata: { createdAt: profile.createdAt, updatedAt: profile.updatedAt }
        });
        if (!subsNow.length) { const i = withSubs.indexOf(token); if (i >= 0) withSubs.splice(i, 1); if (!fullPass) { try { await setPushIndex(env, token, false); } catch (e) {} } }
      }
    }
  }

  // Pełne przejście: zapis indeksu tylko gdy się zmienił (najwyżej 1 zapis KV na godzinę).
  if (fullPass) {
    const next = [...new Set(withSubs)].sort();
    if (JSON.stringify(next) !== JSON.stringify(idxNow)) { await env.USER_PROFILES.put(PUSH_INDEX_KEY, JSON.stringify(next)); summary.indexWritten = next.length; }
  }
  summary.profilesTotal = tokens.length;
  // lista „gorących” profili dla strażnika co minutę — zapis tylko przy zmianie
  try {
    const hotNext = [...new Set(hotTokens)].sort(), hotPrev = JSON.parse((await env.USER_PROFILES.get(GUARD_HOT_KEY)) || "[]");
    if (JSON.stringify(hotNext) !== JSON.stringify(hotPrev)) { await env.USER_PROFILES.put(GUARD_HOT_KEY, JSON.stringify(hotNext), { expirationTtl: 3 * 3600 }); summary.hotWritten = hotNext.length; }
  } catch (e) { summary.errors.push("guard:hot: " + e.message); }

  return json({ ok: true, ...summary });
}
