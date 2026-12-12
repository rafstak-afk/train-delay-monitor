// TODO 194 (12.12.2026): odchudzenie /api/gzm-rt i /api/krk-rt pod limit 10 ms procesora darmowego planu Cloudflare.
// Statystyki (tools/cf-bledy.mjs, 8 dni do 12.12): ucinane 13–15% zapytań tych adresów. Przyczyny:
//  • każde chybienie 20-s pamięci krawędzi od nowa parsowało pliki rozkładu/brygad z GitHuba (Kraków A: ~4,5 ms na ciepło),
//  • kilka jednoczesnych zapytań w tej samej instancji liczyło to samo równolegle,
//  • gzm-rt bez ?fc=1 i z ?fc=1 dekodowały ten sam feed dwa razy.
// Dlatego: (1) gotowa odpowiedź w pamięci instancji przez czas ważności, (2) jedno liczenie na raz — reszta czeka na wynik,
// (3) sparsowane pliki JSON w pamięci instancji (do 10 min, najwyżej MAX_JSON plików).

const RESULTS = new Map();   // klucz → { until, value } albo { pending: Promise }
const JSONS = new Map();     // adres → { until, data }
const MAX_JSON = 40;

// Wynik liczony najwyżej raz na ttlS sekund w tej instancji; równoległe zapytania dostają ten sam Promise.
// Błąd nie zostaje w pamięci (następne zapytanie spróbuje od nowa).
export function shared(key, ttlS, compute) {
  const now = Date.now(), m = RESULTS.get(key);
  if (m && m.value !== undefined && now < m.until) return Promise.resolve(m.value);
  if (m && m.pending) return m.pending;
  const pending = Promise.resolve().then(compute).then(
    value => { RESULTS.set(key, { until: Date.now() + ttlS * 1000, value }); return value; },
    err => { RESULTS.delete(key); throw err; });
  RESULTS.set(key, { pending });
  return pending;
}

// JSON z adresu (pliki z gałęzi gzm-data — zmieniają się raz na dobę), sparsowany raz na ttlS w tej instancji.
// Brak pliku (404) też zapamiętujemy, ale krócej (60 s). Dane tylko do odczytu — nie wolno ich zmieniać.
export function jsonCached(url, ttlS) {
  const now = Date.now(), m = JSONS.get(url);
  if (m && now < m.until) return m.data;
  const data = fetch(url, { cf: { cacheTtl: ttlS, cacheEverything: true } })
    .then(r => r.ok ? r.json() : null)
    .catch(() => null)
    .then(j => { if (j === null) JSONS.set(url, { until: Date.now() + 60000, data: Promise.resolve(null) }); return j; });
  JSONS.set(url, { until: now + ttlS * 1000, data });
  while (JSONS.size > MAX_JSON) JSONS.delete(JSONS.keys().next().value);
  return data;
}

// Jeden obiekt formatowania czasu na instancję (tworzenie Intl.DateTimeFormat kosztuje ~1 ms przy zimnym starcie).
const WARSAW = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
export function warsawParts(ms) {
  const p = {};
  for (const x of WARSAW.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { date: p.year + "-" + p.month + "-" + p.day, hour: +p.hour % 24, minute: +p.minute, second: +p.second };
}
