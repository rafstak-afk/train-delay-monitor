// TODO 189 (9.12.2026): PWA — pliki aplikacji w pamięci podręcznej + strona offline.
// Zasada bez zmian: najpierw SIEĆ (no-cache = sprawdzenie zmian na serwerze), pamięć tylko gdy sieci brak.
// Dane o pociągach (/api/, /train, /resolve-link, /data/ i wszystko spoza naszej domeny) — ZAWSZE z sieci, nigdy z pamięci.
const CACHE_NAME = "czy-zdaze-v2";
const OFFLINE_URL = "/offline.html";

const STATIC_FILES = [
  "/",
  "/manifest.webmanifest",
  OFFLINE_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_FILES)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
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

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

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
      return res;
    }).catch(() =>
      (keep ? caches.match(event.request, { ignoreSearch: false }) : Promise.resolve(null)).then(hit => {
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
      ? { body, vibrate: [500, 200, 500, 200, 500, 600, 900], requireInteraction: true, data: { url }, tag: data.tag || "remind", renotify: true }
      : { body, vibrate: [120,80,120,400,120,80,120], data: { url }, tag: data.tag || data.kind || "alarm", renotify: true })
      // Strażnik i przypomnienia: otwarta aplikacja zagra Rp1 (alarm-sound.js), przypomnienie pokaże też duży baner.
      .then(() => !late && (data.kind === "guard" || data.kind === "remind") ? self.clients.matchAll({ type: "window", includeUncontrolled: true }) : [])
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
