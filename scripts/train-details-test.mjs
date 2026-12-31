// TODO 306 (22.12): fałszywe „prawdopodobnie odwołany” — PLK 21.12 puściło 40623 pod nowym numerem zlecenia, a zapisany dawał 404.
// Sprawdza train-details na podstawionych odpowiedziach PLK (bez sieci). Uruchomienie: node scripts/train-details-test.mjs
import { createRequire } from "node:module";
const G = createRequire(import.meta.url)("../guard-core.js");
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const wd = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
const [h, m] = new Date().toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
const now = h * 60 + m, hm = x => { x = Math.max(0, Math.min(1439, x)); return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0") + ":00"; };
const OLD = 111, NEW = 222;
const stations = [[1, "Częstochowa", -40], [2, "Katowice", 20], [3, "Gliwice", 50]].map(([id, n, d], i) => ({ stationId: id, stationName: n, orderNumber: i + 1, departureTime: hm(now + d), arrivalTime: hm(now + d), departureTrainNumber: "40623", departurePlatform: "1", arrivalPlatform: "1" }));
const course = o => ({ scheduleId: 2027, orderId: o, trainOrderId: 9, nationalNumber: "40623", commercialCategorySymbol: "Os", stations });
const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });
let calls = [];
// opts: sched = odpowiedź na rozkład stacji, ops = kod dla nowego zlecenia, board = wiersze tablicy
function plk(o) {
  calls = [];
  globalThis.fetch = async u => {
    u = String(u && u.url || u); calls.push(u);
    if (u.includes("/api/departures")) return J({ departures: o.board || [] });
    if (u.includes("/schedules/route/")) return J({ route: course(u.includes("/" + NEW) ? NEW : OLD) });
    if (u.includes("/schedules?")) return o.sched === 429 ? J({}, 429) : J({ routes: o.sched || [] });
    if (u.includes("/operations/train/")) return u.includes("/" + NEW + "/") && o.ops === 200 ? J({ trainStatus: "P", stations: [{ stationId: 1, actualDeparture: wd + "T" + hm(now - 40), isConfirmed: true }] }) : J({}, u.includes("/" + NEW + "/") ? o.ops || 404 : 404);
    if (u.includes("/dictionaries/stations")) return J({ stations: stations.map(s => ({ id: s.stationId, name: s.stationName })) });
    return J({});
  };
}
const { onRequestGet } = await import("../functions/api/train-details.js");
async function ask(station) {
  const q = new URLSearchParams({ scheduleId: "2027", orderId: String(OLD), operatingDate: wd, train: "40623", altStation: station || "" });
  const r = await onRequestGet({ request: new Request("https://x.test/api/train-details?" + q), env: { PLK_API_KEY: "test" }, waitUntil() {} });
  const d = await r.json(); return { d, lk: G.likelyCancelled(d, (d.route || [])[1] || {}) };
}
let bad = 0; const ok = (c, t, x) => { console.log((c ? "✓ " : "✗ ") + t); if (!c) { bad++; console.log(JSON.stringify(x).slice(0, 700)); } };
if (now < 60 || now > 1360) { console.log("pominięte — okolice północy"); process.exit(0); }
let r;
plk({ sched: [course(NEW)], ops: 200 }); r = await ask("Katowice");
ok(r.d.diag.opsOk && String(r.d.orderId) === String(NEW) && !r.lk, "nowy numer zlecenia z rozkładu dnia → dane o ruchu, nie „odwołany”", r.d);
plk({ sched: [], ops: 200, board: [{ train: "40623", orderId: NEW, scheduleId: 2027, trainOrderId: 9, status: "P" }] }); r = await ask("Katowice");
ok(r.d.diag.opsOk && !r.lk, "rozkład bez pociągu, ale jest na tablicy (po numerze) → dane o ruchu", r.d);
plk({ sched: [], ops: 404, board: [{ train: "40623", orderId: NEW, scheduleId: 2027, trainOrderId: 9, status: "P" }] }); r = await ask("Katowice");
ok(!r.d.diag.opsOk && r.d.diag.altUnsure && !r.lk, "tablica: „w ruchu”, bez szczegółów biegu → nie zgadujemy odwołania", r.d);
plk({ sched: [course(NEW)], ops: 429 }); r = await ask("Katowice");
ok(r.d.diag.altUnsure && !r.lk, "PLK odmawia (429) przy nowym zleceniu → nie zgadujemy odwołania", r.d);
plk({ sched: 429 }); r = await ask("Katowice");
ok(r.d.diag.altUnsure && !r.lk, "PLK odmawia (429) przy rozkładzie dnia → nie zgadujemy odwołania", r.d);
plk({ sched: [course(OLD)] }); r = await ask("Katowice");
ok(!r.d.diag.altUnsure && r.lk, "sprawdzone wszystko, ruchu brak → dalej „prawdopodobnie odwołany”", r.d);
// TODO 399: dobra odpowiedź, a po niej brak ruchu — z keep=1 potwierdzenia zostają
const mem = new Map();
globalThis.caches = { default: { match: async k => mem.get(k.url)?.clone(), put: async (k, v) => { mem.set(k.url, v); } } };
async function ask2(keep) {
  const q = new URLSearchParams({ scheduleId: "2027", orderId: String(NEW), operatingDate: wd, train: "40623", noalt: "1", ...(keep ? { keep: "1" } : {}) });
  return (await onRequestGet({ request: new Request("https://x.test/api/train-details?" + q), env: { PLK_API_KEY: "test" }, waitUntil() {} })).json();
}
const age = async () => { for (const [k, v] of mem) if (k.includes("/__cache/ops/")) { const w = await v.clone().json(); w.at -= 120000; mem.set(k, J(w)); } };
plk({ ops: 200 }); let d = await ask2(true); await age();
ok(d.diag.confirmed === 1, "399: pierwsza odpowiedź z potwierdzeniem", d);
plk({ ops: 404 }); d = await ask2(true);
ok(d.diag.confirmed === 1 && d.diag.fallback === "kept", "399: potem 404 → zostają ostatnie potwierdzenia", d);
d = await ask2(false);
ok(d.diag.confirmed === 0 && !d.diag.fallback, "399: bez keep=1 po staremu", d);
process.exit(bad ? 1 : 0);
