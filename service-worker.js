// TODO 189 (9.12.2026): PWA — pliki aplikacji w pamięci podręcznej + strona offline.
// Zasada bez zmian: najpierw SIEĆ (no-cache = sprawdzenie zmian na serwerze), pamięć tylko gdy sieci brak.
// Dane o pociągach (/api/, /train, /resolve-link, /data/ i wszystko spoza naszej domeny) — ZAWSZE z sieci, nigdy z pamięci.
const CACHE_NAME = "czy-zdaze-v3";
const OFFLINE_URL = "/offline.html";

const STATIC_FILES = [
  "/",
  "/manifest.webmanifest",
  OFFLINE_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

// TODO 200 (11.12.2026): główne ekrany i ich skrypty trafiają do pamięci od razu (nie dopiero po wejściu na każdy z internetem),
// a przy pracy z internetem odświeżamy je w tle najwyżej raz na godzinę — bez internetu każdy ekran otwiera się w aktualnej wersji.
// Nadal tylko pliki aplikacji; dane o pociągach i rozkłady (/api/, /data/…) — zawsze z sieci.
const APP_PAGES = ["/planer/", "/moje-pociagi/", "/notatka/", "/dziennik/", "/profil/"];
const APP_SCRIPTS = ["/offline-bar.js", "/board-view.js", "/tt-banner.js", "/i18n.js", "/i18n/pl.json", "/profile-sync.js", "/burger-menu.js", "/dostepnosc.js", "/pwa-install.js",
  "/tutorial.js", "/profile-prompt.js", "/chat-assistant.js", "/alarm-sound.js", "/guard-core.js", "/guard-store.js", "/note-view.js", "/guard-view.js",
  "/gzm-core.js", "/gzm-raptor.js", "/miasta.js", "/stop-match.js", "/rozklady-core.js", "/gzm-view.js", "/city-transit.js", "/stops-view.js", "/os337.js", "/bikes-near.js", "/nearest-stations.js", "/picks.js",
  "/walk-measure.js", "/kursowanie.js", "/kursowanie-view.js", "/przenosiny.js", "/home-v2.js", "/home-v3.js", "/home-v4.js",
  "/survey.js", "/timetable-change.js", "/twoje-polaczenie.js", "/sounds/alarm-rp1.mp3"];
// pojedynczo (jeden brakujący plik nie psuje reszty), ze sprawdzeniem zmian na serwerze
function refreshApp() {
  return caches.open(CACHE_NAME).then(cache => Promise.all(STATIC_FILES.concat(APP_PAGES, APP_SCRIPTS).map(u =>
    fetch(new Request(u, { cache: "no-cache" })).then(r => { if (r && r.ok && r.type === "basic") return cache.put(u, r); }).catch(() => {})
  )));
}
let lastRefresh = 0;
self.addEventListener("install", event => {
  event.waitUntil(refreshApp().then(() => { lastRefresh = Date.now(); }).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME && key !== DATA_CACHE)
          .map(key => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Czy odpowiedź wolno zapisać w pamięci: tylko nasza domena i tylko pliki aplikacji / strony.
function isAppFile(url, request) {
  if (url.origin !== self.location.origin) return false;
  const p = url.pathname;
  if (/^\/(api|train|resolve-link|data|push-tick-cron)(\/|$)/.test(p)) return false;
  if (url.search && request.mode !== "navigate") return false;
  if (request.mode === "navigate") return !url.search;
  return /\.(js|css|png|svg|ico|webmanifest|woff2?|mp3|ogg|wav)$/.test(p) || /^\/i18n\/[a-z]{2}\.json$/.test(p);
}

// TODO 200 etap 2 (11.12): rozkłady komunikacji (/api/gzm-data/…) w pamięci telefonu — tylko gdy strona o to prosi (nagłówek X-Cz-Keep),
// tylko to, co telefon i tak pobrał, sieć „na dziś i jutro”, razem najwyżej ok. 10 MB; najpierw zawsze sieć, pamięć tylko bez sieci.
const DATA_CACHE = "czy-zdaze-dane-v1", DATA_MAX = 10 * 1048576, DATA_IX = "/__cz-dane-ix";
function warsawDay(off) { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date(Date.now() + (off || 0) * 864e5)); }
function dataAllowed(p) {
  const m = /\/network\/(\d{4}-\d{2}-\d{2})\.json$/.exec(p);
  if (m) return m[1] === warsawDay(0) || m[1] === warsawDay(1);
  return /^\/api\/gzm-data\/(krk\/|mlp\/)?(index|feeders|egress|stop-names)\.json$|^\/api\/gzm-data\/(krk\/|mlp\/)?(stations|stopwalk)\/[^/]+\.json$/.test(p);
}
async function dataPut(req, res) {
  const c = await caches.open(DATA_CACHE), body = await res.arrayBuffer(), at = new Date().toISOString();
  const key = new URL(req.url).pathname;
  await c.put(key, new Response(body, { headers: { "Content-Type": "application/json", "X-Cz-Saved": at } }));
  let ix = {}; try { const r = await c.match(DATA_IX); ix = r ? await r.json() : {}; } catch (e) {}
  ix[key] = { n: body.byteLength, at: at };
  // stare dni sieci precz; potem najstarsze pliki, aż zmieści się w limicie (sieć na dziś/jutro usuwamy na końcu)
  const keep = [warsawDay(0), warsawDay(1)];
  for (const k of Object.keys(ix)) { const m = /\/network\/(\d{4}-\d{2}-\d{2})\.json$/.exec(k); if (m && keep.indexOf(m[1]) < 0) { await c.delete(k); delete ix[k]; } }
  let total = Object.keys(ix).reduce((a, k) => a + ix[k].n, 0);
  const order = Object.keys(ix).filter(k => k !== key).sort((a, b) => (/\/network\//.test(a) - /\/network\//.test(b)) || ix[a].at.localeCompare(ix[b].at));
  while (total > DATA_MAX && order.length) { const k = order.shift(); total -= ix[k].n; await c.delete(k); delete ix[k]; }
  await c.put(DATA_IX, new Response(JSON.stringify(ix), { headers: { "Content-Type": "application/json" } }));
}
async function dataFromCache(req) {
  const c = await caches.open(DATA_CACHE), hit = await c.match(new URL(req.url).pathname);
  if (!hit) return Response.error();
  const h = new Headers(hit.headers); h.set("X-Cz-From-Cache", hit.headers.get("X-Cz-Saved") || "1");
  return new Response(await hit.arrayBuffer(), { status: 200, headers: h });
}

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname.indexOf("/api/gzm-data/") === 0 && event.request.headers.get("X-Cz-Keep") === "1") {
    const ok = dataAllowed(url.pathname);
    event.respondWith(fetch(event.request).then(res => {
      if (ok && res && res.ok) { const copy = res.clone(); event.waitUntil(dataPut(event.request, copy).catch(() => {})); }
      return res;
    }).catch(() => ok ? dataFromCache(event.request) : Response.error()));
    return;
  }

  // 24.11: własne pliki (.js, .json, strony) zawsze ze sprawdzeniem na serwerze („no-cache” = pytanie o zmianę,
  // przy braku zmian szybkie 304). Na czyzdaze.pl strefa Cloudflare dawała skryptom max-age 4 h, więc po aktualizacji
  // telefon łączył nową stronę ze starym gzm-view.js (TODO 62 „nie ma przystanków”, mimo v6.80).
  const sameOrigin = url.origin === self.location.origin;
  const req = sameOrigin && event.request.mode !== "navigate" ? new Request(event.request, { cache: "no-cache" }) : event.request;
  const keep = isAppFile(url, event.request);
  event.respondWith(
    fetch(req).then(res => {
      if (keep && res && res.ok && res.type === "basic") {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(c => c.put(event.request, copy)).catch(() => {});
      }
      if (event.request.mode === "navigate" && res && res.ok && Date.now() - lastRefresh > 3600000) {
        lastRefresh = Date.now();
        event.waitUntil(refreshApp().catch(() => {}));
      }
      return res;
    }).catch(() =>
      // strona z parametrami w adresie (link, skrót PWA) — bez internetu ta sama strona z pamięci, bez parametrów
      (keep ? caches.match(event.request, { ignoreSearch: false }) : event.request.mode === "navigate" && sameOrigin ? caches.match(url.origin + url.pathname) : Promise.resolve(null)).then(hit => {
        if (hit) return hit;
        if (event.request.mode === "navigate") return caches.match(OFFLINE_URL).then(o => o || Response.error());
        return Response.error();
      })
    )
  );
});

// Prawdziwy Web Push (push-tick.js na serwerze) — dochodzi NAWET gdy karta
// z aplikacją jest zamknięta, bo to zdarzenie budzi sam Service Worker.
// Bez event.waitUntil(showNotification(...)) przeglądarka uznałaby to za
// "cichy push" i pokazałaby własne, generyczne powiadomienie zamiast
// naszego — dlatego ZAWSZE wołamy showNotification, nawet przy błędzie
// parsowania danych.
self.addEventListener("push", event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {}
  // Zapas na wypadek pustej treści — service worker nie widzi ustawień
  // strony, więc język bierzemy z przeglądarki.
  const fb = {
    pl: ["Alarm pociągów", "Sprawdź aktualny status na Moich pociągach."],
    en: ["Train alarm", "Check the current status in My trains."],
    de: ["Zugalarm", "Prüfe den aktuellen Status in Meine Züge."],
    cs: ["Vlakový alarm", "Zkontrolujte aktuální stav v Mých vlacích."],
    es: ["Alarma de trenes", "Consulta el estado actual en Mis trenes."],
    uk: ["Тривога про поїзди", "Перевірте поточний стан у Моїх поїздах."]
  }[String((self.navigator && self.navigator.language) || "pl").slice(0, 2)] || ["Alarm pociągów", "Sprawdź aktualny status na Moich pociągach."];
  const title = data.title || fb[0];
  let body = data.body || fb[1];
  // TODO 140 (1.12): powiadomienie dostarczone ponad 15 min po wysłaniu (np. telefon uśpił Chrome) — dopisek z czasem wysłania, bez wibracji
  const late = typeof data.sent === "number" && Date.now() - data.sent > 15 * 60000;
  if (late) {
    const lg = String((self.navigator && self.navigator.language) || "pl").slice(0, 2), d = new Date(data.sent);
    const at = d.toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw", day: "numeric", month: "numeric" }) + " " + d.toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
    const lt = { pl: "⌛ Spóźnione — wysłane {t}", en: "⌛ Delayed — sent {t}", de: "⌛ Verspätet — gesendet {t}", cs: "⌛ Opožděné — odesláno {t}", es: "⌛ Con retraso — enviado {t}", uk: "⌛ Із запізненням — надіслано {t}" }[lg] || "⌛ Spóźnione — wysłane {t}";
    body = lt.replace("{t}", at) + "\n" + body;
  }
  const url = data.url || "/moje-pociagi/";
  event.waitUntil(
    // Wibracja w rytmie "ta-dam ta-dam" (stukot kół) — dźwięku powiadomienia
    // przeglądarka nie pozwala zmienić, wibrację na Androidzie tak.
    // tag: nowe powiadomienie tego samego rodzaju ZASTĘPUJE poprzednie (renotify = znowu dzwoni),
    // zamiast układać się w paczkę — w zgrupowaną paczkę Androida nie zawsze da się „wejść”.
    // Przypomnienie o wyjściu: jak budzik — dłuższa wibracja, nie znika samo (requireInteraction; Android i tak je trzyma na liście).
    self.registration.showNotification(title, late
      ? { body, silent: true, data: { url }, tag: data.tag || data.kind || "alarm", renotify: false }
      : data.kind === "remind"
      ? { body, vibrate: [500, 200, 500, 200, 500, 600, 900], requireInteraction: true, data: { url }, tag: data.tag || "remind", renotify: true, actions: Array.isArray(data.actions) ? data.actions.slice(0, 2) : [] }
      : { body, vibrate: [120,80,120,400,120,80,120], data: { url }, tag: data.tag || data.kind || "alarm", renotify: true })
      // Alarmy (opóźnienia ze stacji i Moich pociągów, strażnik, przypomnienia): otwarta i widoczna aplikacja zagra Rp1
      // (alarm-sound.js), przypomnienie pokaże też duży baner. TODO 207: wcześniej tylko strażnik i przypomnienia.
      // Komunikaty informacyjne (zmiana rozkładu, poranny skrót, nowe typy utrudnień) — bez Rp1.
      .then(() => !late && (data.kind === "guard" || data.kind === "remind" || /^alarm-/.test(data.tag || "")) ? self.clients.matchAll({ type: "window", includeUncontrolled: true }) : [])
      .then(list => { (list || []).forEach(c => { try { c.postMessage(data.kind === "remind" ? { type: "remindBanner", title, body, url } : { type: "playAlarm" }); } catch (e) {} }); })
  );
});

// Bez tego kliknięcie powiadomienia o alarmie (showAlarmNotification w
// index.html) nic nie robiło — przeglądarka samo z siebie nie wie, dokąd
// ma zaprowadzić, trzeba to obsłużyć jawnie. Jeśli karta z aplikacją jest
// już otwarta, tylko ją aktywujemy i przenawigowujemy (bez otwierania
// drugiej); w przeciwnym razie otwieramy nową.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  const targetUrl = new URL(url, self.location.origin).href;

  // Otwarta karta naszej strony: przełącz ją na cel i pokaż. Gdy się nie da
  // (karta niekontrolowana, navigate() zwróci null albo odrzuci) — nowe okno.
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      const own = list.find(c => c.url && c.url.indexOf(self.location.origin) === 0);
      if (!own) return clients.openWindow(targetUrl);
      const nav = "navigate" in own ? own.navigate(targetUrl).catch(() => null) : Promise.resolve(null);
      return nav.then(c => c ? c.focus() : clients.openWindow(targetUrl)).catch(() => clients.openWindow(targetUrl));
    })
  );
});
