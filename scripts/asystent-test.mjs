// Testy SERWEROWEJ części asystenta 🧠 (functions/api/asystent.js) — uruchamiać przed każdą
// zmianą w asystencie:   node scripts/asystent-test.mjs
//
// Bez internetu i bez kluczy: PLK (słownik stacji, planer, bieg pociągu) i model AI zastępuje
// atrapa poniżej, a „teraz” jest ustawione na sztywno. Sprawdzamy to, co liczy NASZ kod:
// wybór najszybszego połączenia, „muszę być na 8:00”, odwołane pociągi, objazdy „przez”,
// odmianę nazw stacji, angielski, awaryjny parser (gdy model nie odpowie) i dzienne limity.
// Jak dobrze sam MODEL rozumie prośby — to osobny egzamin: scripts/asystent-egzamin.mjs.
import { understand, solve, onRequestPost, excludedIn } from "../functions/api/asystent.js";

let ok = 0, fail = 0;
const failed = [];
async function test(name, fn) {
  try { await fn(); ok++; console.log("  ✔ " + name); }
  catch (e) { fail++; failed.push(name); console.log("  ✘ " + name + "\n      → " + (e && e.message || e)); }
}
function eq(a, b, what) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((what || "wartość") + ": jest " + JSON.stringify(a) + ", miało być " + JSON.stringify(b)); }
function has(text, frag) { if (!String(text).includes(frag)) throw new Error("w odpowiedzi brak „" + frag + "”:\n" + text); }
function hasNot(text, frag) { if (String(text).includes(frag)) throw new Error("w odpowiedzi nie powinno być „" + frag + "”:\n" + text); }

// ---------- atrapa PLK ----------
const STATIONS = ["Katowice", "Gliwice", "Bytom", "Tarnowskie Góry", "Chorzów Batory", "Zawiercie", "Częstochowa", "Lubliniec", "Kraków Główny", "Sosnowiec Główny", "Zabrze"]
  .map((name, i) => ({ id: 1000 + i, name }));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").trim();
const leg = (cat, num, from, dep, to, arr, orderId) => ({ train: { category: cat, number: String(num) }, board: { stationName: from, time: dep }, alight: { stationName: to, time: arr }, orderId, scheduleId: 2026 });
const it = (...legs) => ({ departureTime: legs[0].board.time, arrivalTime: legs[legs.length - 1].alight.time, legs });

let world, calls;
function setWorld(w) {
  world = Object.assign({ planner: () => [], cancelled: [], routes: {}, departures: [] }, w);
  calls = [];
}
globalThis.fetch = async (url) => {
  const u = new URL(String(url)), q = Object.fromEntries(u.searchParams);
  calls.push(u.pathname + u.search);
  let body;
  if (u.pathname === "/api/dictionaries/stations") body = { stations: STATIONS.filter(s => norm(s.name).includes(norm(q.search))) };
  else if (u.pathname === "/api/planner") body = { itineraries: world.planner(q) };
  else if (u.pathname === "/api/train-details") body = { status: world.cancelled.includes(q.orderId) ? "X" : "N", route: world.routes[q.orderId] || [] };
  else if (u.pathname === "/api/departures") body = { departures: world.departures };
  else throw new Error("nieznany adres w teście: " + u.pathname);
  return { ok: true, text: async () => JSON.stringify(body), json: async () => body };
};
// pamięć podręczna Cloudflare (liczniki limitów) — w testach zwykła mapa
const cacheMap = new Map();
globalThis.caches = { default: {
  match: async k => cacheMap.has(k.url) ? new Response(cacheMap.get(k.url)) : undefined,
  put: async (k, r) => { cacheMap.set(k.url, await r.text()); }
} };

const REQ = { url: "https://czyzdaze.pl/api/asystent" };
const NOW = { date: "2026-12-09", time: "15:00", wd: "środa" };
const P = o => Object.assign({ trip: true, from: null, to: null, date: null, time: null, arrive: null, now: false, flexible: false, via: [], meet: false }, o);

// typowy rozkład Tarnowskie Góry → Katowice
const TG_KAT = [
  it(leg("Os", 40450, "Tarnowskie Góry", "15:24", "Katowice", "16:03", "A1")),
  it(leg("Os", 40452, "Tarnowskie Góry", "15:10", "Katowice", "15:55", "A2")),
  it(leg("IC", 3600, "Tarnowskie Góry", "15:40", "Katowice", "16:05", "A3")),
  it(leg("Os", 40454, "Tarnowskie Góry", "16:24", "Katowice", "17:03", "A4")),
  // wolny: odjeżdża NAJWCZEŚNIEJ, a przyjeżdża później — „najszybciej” to nie „najwcześniej w drogę”
  it(leg("Os", 40448, "Tarnowskie Góry", "15:05", "Katowice", "16:10", "A5"))
];

console.log("Asystent — część serwerowa (solve):");

await test("najszybciej na miejscu = najwcześniejszy PRZYJAZD (nie odjazd), reszta w „Inne”", async () => {
  setWorld({ planner: () => TG_KAT });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice" }), NOW, "pl", false);
  eq(r.ok, true, "ok");
  has(r.text, "Tarnowskie Góry → Katowice, dziś od 15:00");
  has(r.text, "🏆 Najszybciej na miejscu: 15:10 → 15:55 (45 min)");
  has(r.text, "Inne:");
  has(r.text, "Rozkład i opóźnienia: PKP PLK.");
  has(r.text, "Do odjazdu najszybszego połączenia: 10 min.");
});

await test("odmiana nazw: „Tarnowskich Gór” → Tarnowskie Góry, „Katowic” → Katowice", async () => {
  setWorld({ planner: () => TG_KAT });
  const r = await solve(REQ, P({ from: "Tarnowskich Gór", to: "Katowic" }), NOW, "pl", false);
  has(r.text, "Tarnowskie Góry → Katowice");
});

await test("nieznana stacja → prośba o pełną nazwę, bez pytania planera", async () => {
  setWorld({ planner: () => { throw new Error("planer nie powinien być pytany"); } });
  const r = await solve(REQ, P({ from: "Hogwart", to: "Katowice" }), NOW, "pl", false);
  eq(r.ok, false, "ok");
  has(r.text, "Nie rozpoznałem stacji „Hogwart”");
  eq(calls.some(c => c.startsWith("/api/planner")), false, "zapytanie do planera");
});

await test("brak połączeń → „Nie znalazłem połączenia … Spróbuj innej godziny”", async () => {
  setWorld({ planner: () => [] });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice", date: "2026-12-10", time: "02:00" }), NOW, "pl", false);
  has(r.text, "Nie znalazłem połączenia Tarnowskie Góry → Katowice od 02:00 (2026-12-10)");
});

await test("data i godzina z prośby trafiają do planera", async () => {
  setWorld({ planner: () => TG_KAT });
  await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice", date: "2026-12-10", time: "07:00" }), NOW, "pl", false);
  const q = calls.find(c => c.startsWith("/api/planner"));
  has(q, "date=2026-12-10"); has(q, "time=07%3A00");
});

await test("„muszę być na 16:00” → ostatnie połączenie, które zdąży, z zapasem", async () => {
  setWorld({ planner: () => TG_KAT });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice", time: "14:00", arrive: "16:00" }), NOW, "pl", false);
  has(r.text, "✅ Na 16:00 zdążysz, wyjeżdżając najpóźniej: 15:10 → 15:55 (zapas 5 min)");
});

await test("„muszę być na 15:30” — nic nie zdąży → ostrzeżenie i najwcześniejszy przyjazd", async () => {
  setWorld({ planner: () => TG_KAT });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice", time: "14:00", arrive: "15:30" }), NOW, "pl", false);
  has(r.text, "⚠️ Nie znalazłem połączenia z przyjazdem do 15:30");
  has(r.text, "🏆 Najszybciej na miejscu: 15:10 → 15:55");
});

await test("odwołany pociąg (status X w PLK) jest pomijany i opisany", async () => {
  setWorld({ planner: () => TG_KAT, cancelled: ["A2"] });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice" }), NOW, "pl", false);
  has(r.text, "⚫ Pominąłem połączenia z odwołanym pociągiem: Os 40452");
  has(r.text, "🏆 Najszybciej na miejscu: 15:24 → 16:03");
  hasNot(r.text, "15:10 → 15:55");
});

await test("wszystkie odwołane → jasny komunikat zamiast pustej listy", async () => {
  setWorld({ planner: () => TG_KAT, cancelled: ["A1", "A2", "A3", "A4", "A5"] });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice" }), NOW, "pl", false);
  has(r.text, "⚫ Wszystkie znalezione połączenia Tarnowskie Góry → Katowice mają odwołany pociąg");
});

await test("objazd „przez Bytom” — osobne szukanie i porównanie z najszybszym", async () => {
  setWorld({ planner: q => q.via === "Bytom"
    ? [it(leg("Os", 40460, "Tarnowskie Góry", "15:20", "Bytom", "15:35", "B1"), leg("Os", 40660, "Bytom", "15:40", "Katowice", "16:05", "B2"))]
    : TG_KAT });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice", via: ["Bytom"] }), NOW, "pl", false);
  has(r.text, "🔀 Przez stację Bytom: 15:20 → 16:05 (na miejscu 10 min później niż najszybciej)");
});

await test("pociąg zaczyna bieg na stacji → „nie da się wyjechać mu naprzeciw”", async () => {
  setWorld({ planner: () => TG_KAT, routes: { A2: [{ stationName: "Tarnowskie Góry", plannedDeparture: "15:10" }, { stationName: "Katowice" }] } });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice", meet: true }), NOW, "pl", false);
  has(r.text, "zaczyna bieg na stacji Tarnowskie Góry o 15:10 — nie da się wyjechać mu naprzeciw");
});

await test("po angielsku (lang=en)", async () => {
  setWorld({ planner: () => TG_KAT });
  const r = await solve(REQ, P({ from: "Tarnowskie Góry", to: "Katowice" }), NOW, "en", false);
  has(r.text, "🏆 Fastest arrival: 15:10 → 15:55 (45 min)");
  has(r.text, "Timetable and delays: PKP PLK.");
});

await test("przez północ: 23:50 → 00:20 to 30 min, nie ujemny czas", async () => {
  setWorld({ planner: () => [it(leg("Os", 40999, "Katowice", "23:50", "Gliwice", "00:20", "N1"))] });
  const r = await solve(REQ, P({ from: "Katowice", to: "Gliwice", time: "23:30" }), NOW, "pl", false);
  has(r.text, "23:50 → 00:20 (30 min)");
});

console.log("\nAsystent — awaryjny parser (gdy model AI nie odpowie):");
const noAI = {};

await test("„z Katowic do Gliwic” → prośba o połączenie", async () => {
  const p = await understand(noAI, "z Katowic do Gliwic", NOW);
  eq([p.trip, p.from, p.to, p.by], [true, "Katowic", "Gliwic", "regex"]);
});
await test("„jutro” i „pojutrze” → data (wcześniej zawsze pusta)", async () => {
  eq((await understand(noAI, "z Katowic do Gliwic jutro", NOW)).date, "2026-12-10", "jutro");
  eq((await understand(noAI, "pojutrze z Katowic do Gliwic", NOW)).date, "2026-12-11", "pojutrze");
  eq((await understand(noAI, "jutro z Katowic do Gliwic", { date: "2026-12-31", time: "10:00", wd: "czwartek" })).date, "2027-01-01", "jutro przez Sylwestra");
});
await test("„mam czas”, „przez”, „naprzeciw”, „teraz”", async () => {
  const p = await understand(noAI, "z Zawiercia do Tarnowskich Gór teraz, mam czas, przez Częstochowę, wyjadę naprzeciw", NOW);
  eq([p.now, p.flexible, p.via, p.meet], [true, true, ["Częstochowę"], true]);
});
await test("pytanie nie o połączenie → trip: false", async () => {
  eq((await understand(noAI, "ile kosztuje bilet miesięczny?", NOW)).trip, false);
});
await test("model zwraca bzdury → spokojnie przechodzimy na awaryjny parser", async () => {
  const p = await understand({ AI: { run: async () => ({ response: "Przepraszam, nie wiem." }) } }, "z Katowic do Gliwic", NOW);
  eq([p.trip, p.by], [true, "regex"]);
});
await test("model odpowiada JSON-em w tekście → bierzemy JSON, „null” jako tekst = brak", async () => {
  const ai = { run: async () => ({ response: 'Oto wynik: {"trip":true,"from":"Bytom","to":"Gliwice","date":"null","time":"8:05","arrive":"7:30","now":false,"flexible":false,"via":["Zabrze",""],"meet":false}' }) };
  const p = await understand({ AI: ai }, "cokolwiek", NOW);
  eq([p.from, p.to, p.date, p.time, p.arrive, p.via, p.by], ["Bytom", "Gliwice", null, "8:05", "07:30", ["Zabrze"], "ai"]);
});

console.log("\nAsystent — wejście /api/asystent (limity, błędy):");
const post = (body, ip = "10.0.0.1", env = {}) => onRequestPost({
  request: new Request("https://czyzdaze.pl/api/asystent", { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip }, body: typeof body === "string" ? body : JSON.stringify(body) }),
  env: Object.assign({ USER_PROFILES: { get: async () => "[]" } }, env)
});

await test("zły JSON → 400, pusta prośba → 400", async () => {
  eq((await post("{nie-json")).status, 400, "zły JSON");
  eq((await post({ text: "   " })).status, 400, "pusta prośba");
});
const aiEnv = o => ({ AI: { run: async () => ({ response: JSON.stringify(o) }) } });
await test("model nie odpowiada (brak, błąd, bzdury) → reason: no_ai, bez zgadywania godziny", async () => {
  const t = { text: "z Katowic do Gliwic jutro o 7" };
  for (const env of [{}, { AI: { run: async () => { throw new Error("awaria"); } } }, { AI: { run: async () => ({ response: "nie wiem" }) } }]) {
    const j = await (await post(t, "10.0.0.4", env)).json();
    eq([j.ok, j.reason, j.error], [false, "no_ai", undefined]);
  }
});
await test("pytanie nie o połączenie → reason: not_trip (czat przejmuje reguły)", async () => {
  const j = await (await post({ text: "jak to działa?" }, "10.0.0.2", aiEnv({ trip: false }))).json();
  eq([j.ok, j.reason], [false, "not_trip"]);
});
await test("pełna rozmowa przez /api/asystent zwraca odpowiedź z połączeniem", async () => {
  setWorld({ planner: () => TG_KAT });
  const j = await (await post({ text: "z Tarnowskich Gór do Katowic" }, "10.0.0.3", aiEnv({ trip: true, from: "Tarnowskie Góry", to: "Katowice" }))).json();
  eq(j.ok, true, "ok"); has(j.text, "🏆 Najszybciej na miejscu");
});
await test("limit: 10 rozmów na osobę dziennie, 11. → 429 z wyjaśnieniem", async () => {
  setWorld({ planner: () => TG_KAT });
  for (let i = 0; i < 10; i++) { const r = await post({ text: "jak to działa?" }, "10.0.0.9"); if (r.status !== 200) throw new Error("rozmowa " + (i + 1) + " odrzucona: " + r.status); }
  const r = await post({ text: "jak to działa?" }, "10.0.0.9");
  eq(r.status, 429, "11. rozmowa"); has((await r.json()).error, "limit asystenta (10 rozmów)");
  eq((await post({ text: "jak to działa?" }, "10.0.0.10")).status, 200, "inna osoba nadal może");
});

console.log(fail ? `\n${fail} błędów, ${ok} OK — nieudane: ${failed.join(" | ")}` : `\n${ok}/${ok} testów asystenta (serwer) OK`);
process.exit(fail ? 1 : 0);
