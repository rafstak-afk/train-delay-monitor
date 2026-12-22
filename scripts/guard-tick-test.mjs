// Test strażnika w cronie (functions/api/push-tick.js) na atrapie KV i API:
//   node scripts/guard-tick-test.mjs
// Kolejne przebiegi crona ze zmieniającym się opóźnieniem pociągu A — sprawdza,
// KIEDY idzie powiadomienie (tylko przy zmianie statusu / ≥5 min), stan w KV,
// liczbę zapisów i że alarm „Moje pociągi” milczy dla pilnowanego pociągu.
import { webcrypto } from "node:crypto";
// 7.12: test w stanie „po wydaniu 7.12 17:00” (TODO 152, 153) — przesunięte tylko bramki Date.now(), godziny przebiegu zostają prawdziwe
const realNow = Date.now.bind(Date), GATE = Date.parse("2026-12-07T17:00:00+01:00");
Date.now = () => Math.max(realNow(), GATE);
const mod = await import(new URL("../functions/api/push-tick.js", import.meta.url));

// czas „teraz” w Polsce
const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).map(p => [p.type, p.value]));
const today = `${parts.year}-${parts.month}-${parts.day}`;
const nowMin = (+parts.hour % 24) * 60 + +parts.minute;
const hm = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, "0") + ":" + String(((m % 60) + 60) % 60).padStart(2, "0");
if (nowMin > 1440 - 120) { console.log("Za późno w dobie na ten test (po 22:00) — uruchom w dzień."); process.exit(0); }
// A: odjazd za 30 min, przyjazd za 50 min; B: odjazd za 60 min (zapas planowy 10)
const A = { dep: nowMin + 30, arr: nowMin + 50 }, B = { dep: nowMin + 60, arr: nowMin + 90 };
const conn = {
  id: today + "|test", date: today, from: "Katowice", to: "Tarnowskie Góry", source: "planner",
  legs: [
    { train: { category: "KŚ", number: "40500" }, scheduleId: "2026", orderId: "A1", board: { stationName: "Katowice", time: hm(A.dep) }, alight: { stationName: "Chorzów Batory", time: hm(A.arr) } },
    { train: { category: "KŚ", number: "40600" }, scheduleId: "2026", orderId: "B1", board: { stationName: "Chorzów Batory", time: hm(B.dep) }, alight: { stationName: "Tarnowskie Góry", time: hm(B.arr) } }
  ]
};

// klucze push (prawdziwe, żeby sendPush zbudował zapytanie)
const vapid = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const jwk = await webcrypto.subtle.exportKey("jwk", vapid.privateKey);
const ua = await webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const rawPub = Buffer.from(await webcrypto.subtle.exportKey("raw", ua.publicKey)).toString("base64url");
const sub = { endpoint: "https://push.example/sub1", keys: { p256dh: rawPub, auth: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString("base64url") } };

const TOKEN = "ABCDEFGH12345678";
const store = new Map();
let puts = [];
store.set(TOKEN, JSON.stringify({ showVersion: true, language: "pl", pushSubscriptions: [sub], alarmEnabled: true,
  trains: [{ station: "Katowice", trainNum: "40500", planTime: hm(A.dep) }], guardedConnections: [conn], guardSettings: { leadMin: 120, minTransfer: 3 } }));
store.set("disruptionTypes:checked:" + today.slice(0, 7), "1");
const env = {
  PUSH_TICK_SECRET: "s", VAPID_PRIVATE_KEY: JSON.stringify(jwk),
  USER_PROFILES: {
    get: async k => store.get(k) ?? null,
    put: async (k, v) => { puts.push(k); store.set(k, v); },
    list: async () => ({ keys: [...store.keys()].map(name => ({ name })), list_complete: true })
  }
};

let fast168 = null, delayIn = 40, delayA = 0, pushes = [], smartLookups = 0, plannerCalls = [];
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith("https://push.example/")) { pushes.push(u); return new Response("", { status: 201 }); }
  const q = new URL(u).searchParams;
  if (u.includes("/api/planner") && fast168) { plannerCalls.push(q.get("from")); const l = { train: { category: "Os", number: fast168.n }, scheduleId: "2026", orderId: "F1", board: { stationName: "Katowice", time: hm(nowMin + 35) }, alight: { stationName: "Chorzów Batory", time: hm(nowMin + 55) } };
    return new Response(JSON.stringify({ itineraries: [{ departureTime: l.board.time, arrivalTime: l.alight.time, legs: [l] }] }), { status: 200 }); }
  if (u.includes("/api/train-details") && fast168) { const F = q.get("orderId") === "F1", b = F ? nowMin + 35 : nowMin + 20, d = F ? 0 : fast168.d;
    return new Response(JSON.stringify({ status: "", delay: d, lastConfirmedStation: "", route: [{ stationName: "Katowice", status: "upcoming", plannedDeparture: hm(b), forecastDepartureDelay: d }, { stationName: "Chorzów Batory", status: "upcoming", plannedArrival: hm(b + 20), forecastArrivalDelay: d }] }), { status: 200 }); }
  if (u.includes("/api/planner")) {
    plannerCalls.push(q.get("from") + " " + q.get("time"));
    return new Response(JSON.stringify({ ok: true, itineraries: [
      { departureTime: hm(B.dep + 20), arrivalTime: hm(B.arr + 25), legs: [{ train: { category: "KŚ", number: "40699" }, board: { time: hm(B.dep + 20) }, alight: { time: hm(B.arr + 25) } }] },
      { departureTime: hm(B.dep + 10), arrivalTime: hm(B.arr + 15), legs: [{ train: { category: "KŚ", number: "40602" }, board: { time: hm(B.dep + 10) }, alight: { time: hm(B.arr + 15) } }] }] }), { status: 200 });
  }
  if (u.includes("/api/v2/smart-lookup")) { smartLookups++; return new Response(JSON.stringify({ ok: false }), { status: 200 }); }
  // TODO 152: skład na A dowozi 40499 (kończy w Katowicach o IN), spóźniony o delayIn
  if (u.includes("/api/departures") && rot152) return new Response(JSON.stringify({ departures: [
    { train: "40500", carrier: "KS", name: "S8", plannedTime: hm(A2.dep) },
    { train: "40499", carrier: "KS", name: "S8", terminates: true, plannedArrivalTime: hm(IN), arrivalTime: hm(IN + delayIn), scheduleId: "2026", orderId: "IN" }] }), { status: 200 });
  if (u.includes("/api/train-details") && q.get("orderId") === "IN") return new Response(JSON.stringify({ delay: delayIn, lastConfirmedStation: "Tychy", route: [
    { stationName: "Tychy", status: "confirmed", plannedDeparture: hm(IN - 30) }, { stationName: "Katowice", status: "upcoming", plannedArrival: hm(IN), forecastArrivalDelay: delayIn }] }), { status: 200 });
  if (u.includes("/api/train-details") && q.get("orderId") === "A2") return new Response(JSON.stringify({ name: "S8", delay: 0, lastConfirmedStation: "", route: [
    { stationName: "Katowice", status: "upcoming", plannedDeparture: hm(A2.dep) }, { stationName: "Chorzów Batory", status: "upcoming", plannedArrival: hm(A2.dep + 20) }] }), { status: 200 });
  if (u.includes("/api/train-details")) {
    const isA = q.get("orderId") === "A1";
    const d = isA ? delayA : 0;
    const data = { status: "", delay: d, lastConfirmedStation: d ? "Wcześniej" : "", route: isA
      ? [{ stationName: "Katowice", status: "upcoming", plannedDeparture: hm(A.dep), forecastDepartureDelay: d, platform: "2" },
         { stationName: "Chorzów Batory", status: "upcoming", plannedArrival: hm(A.arr), forecastArrivalDelay: d, platform: "1" }]
      : [{ stationName: "Chorzów Batory", status: "upcoming", plannedDeparture: hm(B.dep), forecastDepartureDelay: 0, platform: "1" },
         { stationName: "Tarnowskie Góry", status: "upcoming", plannedArrival: hm(B.arr), forecastArrivalDelay: 0 }] };
    return new Response(JSON.stringify(data), { status: 200 });
  }
  return new Response("{}", { status: 404 });
};

// odjazd za 40 min, zwykłe pilnowanie dopiero od 30 min → okno obiegu (TODO 152); dowożący ma przyjechać za 12 min
let rot152 = false; const A2 = { dep: nowMin + 40 }, IN = nowMin + 12;
async function tick(d) {
  delayA = d; pushes = []; puts = [];
  const res = await mod.onRequestPost({ request: new Request("https://app.test/api/push-tick", { method: "POST", headers: { Authorization: "Bearer s" } }), env });
  const body = await res.json();
  const st = JSON.parse(store.get("guardstate:" + TOKEN) || "{}")[conn.id] || {};
  return { pushes: pushes.length, status: st.status, delayA: st.delayA, guardPuts: puts.filter(k => k.startsWith("guardstate:")).length, errors: body.errors, guardPushes: body.guardPushes || 0 };
}

const steps = [
  [0, 0, "ok", "planowo — 🟢, bez powiadomienia"],
  [0, 0, "ok", "znów 🟢 — cisza, bez zapisu"],
  // zasady od 26.11: ten sam peron — 🟢 od 5 min zapasu, 🟡 0–4, 🔴 poniżej 0
  [4, 0, "ok", "A +4 → zapas 6 → 🟢 — cisza"],
  [6, 1, "risk", "A +6 → zapas 4 → 🟡 — powiadomienie"],
  [7, 0, "risk", "A +7 — ten sam status, zmiana < 5 min — cisza"],
  [11, 1, "broken", "A +11 → zapas −1 → 🔴 — powiadomienie"],
  [13, 0, "broken", "A +13 — 🔴, +2 od ostatniego powiadomienia — cisza"],
  [15, 0, "broken", "A +15 — 🔴, +4 od ostatniego powiadomienia — cisza"],
  [16, 1, "broken", "A +16 — 🔴, +5 od ostatniego powiadomienia (narastało po trochu) — powiadomienie"],
  [1, 1, "ok", "A +1 → 🟢 — „znów bezpieczna”"]
];
let fail = 0;
for (const [d, wantPush, wantStatus, label] of steps) {
  const r = await tick(d);
  const ok = r.pushes === wantPush && r.status === wantStatus && !r.errors.length;
  if (!ok) fail++;
  console.log((ok ? "  ✔ " : "  ✘ ") + label + `  [push: ${r.pushes}, status: ${r.status}, zapisy stanu: ${r.guardPuts}${r.errors.length ? ", błędy: " + r.errors.join("; ") : ""}]`);
}
// TODO 153: pociąg A jeszcze nie odjechał → alternatywy od stacji wsiadania (Katowice); jedno wyszukiwanie, dalej z pamięci
const alt = (JSON.parse(store.get("guardstate:" + TOKEN) || "{}")[conn.id] || {}).alt;
const altOk = plannerCalls.length === 1 && alt && /KŚ 40602 o /.test(alt.text) && plannerCalls[0] === "Katowice " + hm(A.dep);
console.log((altOk ? "  ✔ " : "  ✘ ") + "alternatywa w powiadomieniu: " + (alt && alt.text) + " (wyszukiwań: " + plannerCalls.length + ": " + plannerCalls.join(", ") + ")");
if (!altOk) fail++;
// alarm Moje pociągi dla pilnowanego 40500 nie powinien odpytywać smart-lookup
console.log((smartLookups === 0 ? "  ✔ " : "  ✘ ") + "alarm „Moje pociągi” milczy dla pociągu z pilnowanego połączenia (smart-lookup: " + smartLookups + ")");
if (smartLookups) fail++;
// przypomnienie „Dojechałeś? Zapisz w dzienniczku” — godzina po planowym przyjeździe, tylko raz
if (nowMin >= 200) {
  const past = { id: today + "|past", date: today, from: "Gliwice", to: "Bytom", source: "planner",
    legs: [{ train: { category: "KŚ", number: "40777" }, scheduleId: "2026", orderId: "P1", board: { stationName: "Gliwice", time: hm(nowMin - 120) }, alight: { stationName: "Bytom", time: hm(nowMin - 70) } }] };
  const prof = JSON.parse(store.get(TOKEN)); prof.guardedConnections = [past]; store.set(TOKEN, JSON.stringify(prof));
  const r1 = await tick(0);
  const st1 = JSON.parse(store.get("guardstate:" + TOKEN) || "{}")[past.id] || {};
  const r2 = await tick(0);
  const okR = r1.pushes === 1 && st1.reminded === true && r2.pushes === 0;
  console.log((okR ? "  ✔ " : "  ✘ ") + `przypomnienie po przyjeździe: 1. przebieg ${r1.pushes} push, 2. przebieg ${r2.pushes} (tylko raz)`);
  if (!okR) fail++;
}
// strażnik dla wszystkich: profil bez showVersion też jest pilnowany
const p = JSON.parse(store.get(TOKEN)); p.showVersion = false; p.trains = []; p.guardedConnections = [conn]; store.set(TOKEN, JSON.stringify(p)); store.delete("guardstate:" + TOKEN);
const r = await tick(11);
const works = r.pushes === 1 && r.status === "broken";
console.log((works ? "  ✔ " : "  ✘ ") + "profil bez ?wersja=1 — strażnik działa (push: " + r.pushes + ", status: " + r.status + ")");
if (!works) fail++;
// TODO 152: wczesne ostrzeżenie o spóźnionym składzie — profil zwykłego użytkownika, raz na poziom
{
  rot152 = true; store.delete("guardstate:" + TOKEN);
  const c2 = { id: today + "|rot", date: today, from: "Katowice", to: "Chorzów Batory", source: "planner", legs: [{ train: { category: "KŚ", number: "40500" }, scheduleId: "2026", orderId: "A2", board: { stationName: "Katowice", time: hm(A2.dep) }, alight: { stationName: "Chorzów Batory", time: hm(A2.dep + 20) } }] };
  const p2 = JSON.parse(store.get(TOKEN)); p2.guardedConnections = [c2]; p2.guardSettings = { leadMin: 30, minTransfer: 3 }; store.set(TOKEN, JSON.stringify(p2));
  for (const [late, want, label] of [[0, 0, "skład punktualny — cisza"], [40, 1, "skład +40 — powiadomienie"], [42, 0, "skład +42 — cisza"], [46, 1, "skład +46 (o 6 więcej) — powiadomienie"]]) {
    delayIn = late; const x = await tick(0), ok = x.pushes === want && !x.errors.length; if (!ok) fail++;
    console.log((ok ? "  ✔ " : "  ✘ ") + "TODO 152: " + label + "  [push: " + x.pushes + (x.errors.length ? ", błędy: " + x.errors.join("; ") : "") + "]");
  }
}
// TODO 308: przesiadka już „na styk” (status się nie zmienia), a skład drugiego pociągu się spóźnia — osobne powiadomienie
{
  const C = { dep: nowMin + 45, arr: nowMin + 70 }, ch = { delay: 0, board: null };
  const x = (delayDep, expDelay, extra) => ({ delayDep, started: false, rotation: Object.assign({ label: "S9 40360", delay: expDelay, expDelay }, extra || {}) });
  for (const [got, want, label] of [
    [mod.rotPush(x(10, 6), null), "late 10", "prognoza PLK +10, obieg +6 — powiadomienie z +10"],
    [mod.rotPush(x(0, 4), null), "-", "+4 — cisza"],
    [mod.rotPush(x(12, 6), 10), "-", "+2 od ostatniego — cisza"],
    [mod.rotPush(x(15, 6), 10), "late 15", "+5 od ostatniego — powiadomienie"],
    [mod.rotPush(x(0, 0), 10), "less 0", "skład nadrobił — „opóźnienie maleje”"],
    [mod.rotPush(x(0, 0, { cancelled: true }), 10), "can X", "skład odwołany"],
    [mod.rotPush(x(0, 0, { cancelled: true }), "X"), "-", "odwołanie tylko raz"],
    [mod.rotPush(Object.assign(x(10, 6), { started: true }), null), "-", "pociąg już wyruszył — cisza"]]) {
    const g = got ? got.kind + " " + got.level : "-", ok = g === want; if (!ok) fail++;
    console.log((ok ? "  ✔ " : "  ✘ ") + "TODO 308: " + label + (ok ? "" : " (jest: " + g + ")"));
  }
  const m = mod.rotPushMessage({ legs: [{}, { train: { category: "Os", number: "40213" }, board: { stationName: "Chorzów Batory", time: "15:39" } }] },
    { legs: [{}, x(10, 6, { delay: 12 })], transfers: [{ slack: 15 }] }, 1, { level: 10, kind: "late" }, "pl");
  const okM = m.title === "🔁 Os 40213: prawdopodobnie ok. +10 min" && m.body === "Chorzów Batory: odjazd ok. 15:49 zamiast 15:39. Skład jedzie jeszcze jako S9 40360 +12 min. Na przesiadkę masz ok. 15 min.";
  if (!okM) fail++;
  console.log((okM ? "  ✔ " : "  ✘ ") + "TODO 308: treść — " + m.title + " | " + m.body);
}
// TODO 168: pociąg bez przesiadki spóźniony, inny dowiezie ≥ 10 min wcześniej — jedno powiadomienie na propozycję, tylko autor
{
  rot152 = false; store.delete("guardstate:" + TOKEN);
  const h = Buffer.from(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(TOKEN))).toString("hex");
  const realGet = env.USER_PROFILES.get; env.USER_PROFILES.get = async k => k === "author:hashes" ? JSON.stringify([h]) : realGet(k);
  Date.now = () => Math.max(realNow(), GATE) + 600000;   // świeża lista autorów (pamięć 5 min)
  const c3 = { id: today + "|fast", date: today, from: "Katowice", to: "Chorzów Batory", source: "planner", legs: [{ train: { category: "Os", number: "40500" }, scheduleId: "2026", orderId: "S1", board: { stationName: "Katowice", time: hm(nowMin + 20) }, alight: { stationName: "Chorzów Batory", time: hm(nowMin + 40) } }] };
  const set = sv => { const p3 = JSON.parse(store.get(TOKEN)); p3.showVersion = sv; p3.guardedConnections = [c3]; p3.guardSettings = { leadMin: 120, minTransfer: 3 }; store.set(TOKEN, JSON.stringify(p3)); };
  // brief (skrót przed wyjściem) już wysłany — liczymy tylko „szybciej”
  store.set("guardstate:" + TOKEN, JSON.stringify({ [c3.id]: { status: "ok", delayA: null, hist: [], brief: today } }));
  for (const [sv, d, n, want, calls, label] of [[false, 40, "F", 1, 1, "zwykły profil — powiadomienie (od 15.12 dla wszystkich)"], [true, 8, "F", 0, 0, "+8 — cisza, bez szukania"], [true, 40, "F", 1, 1, "+40 — powiadomienie"], [true, 43, "F", 0, 0, "+43 — cisza, bez szukania"], [true, 52, "F", 0, 1, "+52, ta sama propozycja — cisza"], [true, 63, "G", 1, 1, "+63, inny pociąg — powiadomienie"]]) {
    set(sv); fast168 = { d, n }; plannerCalls = [];
    if (sv && d === 8) store.set("guardstate:" + TOKEN, JSON.stringify({ [c3.id]: { status: "ok", delayA: null, hist: [], brief: today } }));   // po zwykłym profilu — od nowa
    const x = await tick(0), ok = x.pushes === want && plannerCalls.length === calls && !x.errors.length; if (!ok) fail++;
    console.log((ok ? "  ✔ " : "  ✘ ") + "TODO 168: " + label + "  [push: " + x.pushes + ", szukań: " + plannerCalls.length + (x.errors.length ? ", błędy: " + x.errors.join("; ") : "") + "]");
  }
}
// TODO 308 w przebiegu strażnika: status już „zagrożona”, więc zwykłe powiadomienie nie wyjdzie — wychodzi to o składzie
{
  fast168 = null; rot152 = true;
  const c4 = { id: today + "|rot308", date: today, from: "Katowice", to: "Chorzów Batory", source: "planner", legs: [{ train: { category: "KŚ", number: "40500" }, scheduleId: "2026", orderId: "A2", board: { stationName: "Katowice", time: hm(A2.dep) }, alight: { stationName: "Chorzów Batory", time: hm(A2.dep + 20) } }] };
  const run = async (sv, late, reset) => {
    const p4 = JSON.parse(store.get(TOKEN)); p4.showVersion = sv; p4.guardedConnections = [c4]; p4.guardSettings = { leadMin: 120, minTransfer: 3 }; store.set(TOKEN, JSON.stringify(p4));
    if (reset) store.set("guardstate:" + TOKEN, JSON.stringify({ [c4.id]: { status: "risk", delayA: null, hist: [], brief: today } }));
    delayIn = late; return tick(0);
  };
  for (const [sv, late, reset, want, label] of [[false, 40, true, 1, "zwykły profil — powiadomienie (od 22.12 dla wszystkich)"], [true, 40, true, 1, "autor, skład +40 — powiadomienie"], [true, 42, false, 0, "+42 — cisza"], [true, 48, false, 1, "+48 — powiadomienie"], [true, 0, false, 2, "skład nadrobił — „opóźnienie maleje” i dotychczasowe „znów bezpiecznie”"]]) {
    const x = await run(sv, late, reset), ok = x.pushes === want && !x.errors.length; if (!ok) fail++;
    console.log((ok ? "  ✔ " : "  ✘ ") + "TODO 308 (przebieg): " + label + "  [push: " + x.pushes + (x.errors.length ? ", błędy: " + x.errors.join("; ") : "") + "]");
  }
}
console.log(fail ? `\n${fail} błędów` : "\nwszystko OK");
process.exit(fail ? 1 : 0);
