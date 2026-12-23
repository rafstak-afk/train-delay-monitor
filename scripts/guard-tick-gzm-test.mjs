// Test strażnika w cronie z odcinkiem GZM (autobus → pociąg) na atrapie KV i API:
//   node scripts/guard-tick-gzm-test.mjs
// Autobus spóźnia się na żywo (/api/gzm-rt) → przesiadka na pociąg robi się
// zagrożona/zerwana → powiadomienie; bez danych na żywo → rozkład (nie „brak danych”).
import { webcrypto } from "node:crypto";
const mod = await import(new URL("../functions/api/push-tick.js", import.meta.url));

const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).map(p => [p.type, p.value]));
const today = `${parts.year}-${parts.month}-${parts.day}`;
const nowMin = (+parts.hour % 24) * 60 + +parts.minute;
const hm = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, "0") + ":" + String(((m % 60) + 60) % 60).padStart(2, "0");
if (nowMin > 1440 - 120 || nowMin < 60) { console.log("Uruchom w dzień (między 1:00 a 22:00)."); process.exit(0); }
// autobus 46: AWF za 20 min → Dworzec za 27 min; dojście na peron 2 min; pociąg za 37 min (zapas planowy 8)
const B = { dep: nowMin + 20, arr: nowMin + 27 }, P = { dep: nowMin + 37, arr: nowMin + 80 };
const conn = { id: today + "|gzmtest", date: today, from: "Katowice AWF", to: "Tarnowskie Góry", source: "multimodal", legs: [
  { mode: "gzm", trip: "1_777", kind: "bus", train: { category: "🚌", number: "46", name: "→ Katowice Dworzec" }, board: { stationName: "Katowice AWF", time: hm(B.dep) }, alight: { stationName: "Katowice Dworzec", time: hm(B.arr) } },
  { train: { category: "Os", number: "40921" }, scheduleId: "2026", orderId: "P1", walkBefore: 2, board: { stationName: "Katowice", time: hm(P.dep) }, alight: { stationName: "Tarnowskie Góry", time: hm(P.arr) } }
] };
const vapid = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const jwk = await webcrypto.subtle.exportKey("jwk", vapid.privateKey);
const ua = await webcrypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const rawPub = Buffer.from(await webcrypto.subtle.exportKey("raw", ua.publicKey)).toString("base64url");
const sub = { endpoint: "https://push.example/sub1", keys: { p256dh: rawPub, auth: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString("base64url") } };
const TOKEN = "GZMTEST123456789";
const store = new Map();
const profileJson = () => JSON.stringify({ showVersion: true, language: "pl", pushSubscriptions: [sub], guardedConnections: [conn], guardSettings: { leadMin: 120, minTransfer: 3 } });
store.set(TOKEN, profileJson());
store.set("disruptionTypes:checked:" + today.slice(0, 7), "1");
const env = { PUSH_TICK_SECRET: "s", VAPID_PRIVATE_KEY: JSON.stringify(jwk), USER_PROFILES: {
  get: async k => store.get(k) ?? null, put: async (k, v) => { store.set(k, v); },
  list: async () => ({ keys: [...store.keys()].map(name => ({ name })), list_complete: true }) } };
let busDelay = null, busSeq = 2, fcDelay = null, pushes = [], bodies = [], rtCalls = 0;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith("https://push.example/")) { pushes.push(u); return new Response("", { status: 201 }); }
  if (u.includes("/api/gzm-rt")) { rtCalls++; return new Response(JSON.stringify({ ok: true, age: 5, trips: busDelay == null ? {} : { "1_777": [busSeq, busDelay * 60, 50.2, 19.0, 0] }, fc: fcDelay == null ? {} : { "1_777": [fcDelay * 60, "1_776", 1] } }), { status: 200 }); }
  if (u.includes("/api/train-details")) {
    return new Response(JSON.stringify({ status: "", delay: 0, lastConfirmedStation: "", route: [
      { stationName: "Katowice", status: "upcoming", plannedDeparture: hm(P.dep), forecastDepartureDelay: 0, platform: "4" },
      { stationName: "Tarnowskie Góry", status: "upcoming", plannedArrival: hm(P.arr), forecastArrivalDelay: 0 }] }), { status: 200 });
  }
  return new Response("{}", { status: 404 });
};
async function tick(d, f, seq) {
  busDelay = d; fcDelay = f == null ? null : f; busSeq = seq || 2; pushes = []; rtCalls = 0;
  const res = await mod.onRequestPost({ request: new Request("https://app.test/api/push-tick", { method: "POST", headers: { Authorization: "Bearer s" } }), env });
  const body = await res.json();
  const st = JSON.parse(store.get("guardstate:" + TOKEN) || "{}")[conn.id] || {};
  return { pushes: pushes.length, status: st.status, errors: body.errors, rtCalls };
}
const steps = [
  [null, 1, "ok", "brak danych na żywo → rozkład, 🟢, tylko skrót przed wyjściem"],
  [0, 0, "ok", "autobus punktualnie (na żywo) — cisza"],
  [4, 1, "risk", "autobus +4 → na peronie 2 min przed pociągiem → 🟡 powiadomienie"],
  [9, 1, "broken", "autobus +9 → pod dworcem 1 min przed pociągiem, dojście 2 min → 🔴 powiadomienie"],
  [1, 1, "ok", "autobus +1 → znów 🟢 — „znów bezpieczna”"],
  // prognoza z brygady (autobus kończy poprzedni kurs); profil z showVersion = autor, więc działa też przed 7.12 17:00
  [null, 1, "broken", "prognoza +9 → 🔴 jedno powiadomienie (bez osobnego o spóźnieniu)", 9],
  [null, 0, "broken", "autobus na chwilę znika z danych → prognoza trzymana, cisza"],
  [0, 0, "broken", "pierwszy przystanek z fałszywym 0 → prognoza trzymana, cisza", null, 1],
  [1, 1, "ok", "drugi przystanek +1 (na żywo) → „znów bezpieczna”"],
  ["solo", 1, null, "sam autobus, prognoza +7 → powiadomienie o późniejszym starcie", 7],
  ["solo", 0, null, "ta sama prognoza +8 → cisza", 8],
  ["solo", 1, null, "prognoza urosła do +12 → drugie powiadomienie", 12]
];
let fail = 0;
for (const [d, wantPush, wantStatus, label, f, seq] of steps) {
  if (d === "solo" && conn.legs.length > 1) {   // sam autobus, bez pociągu; skrót przed wyjściem już był
    conn.legs.pop(); store.set(TOKEN, profileJson()); store.set("guardstate:" + TOKEN, JSON.stringify({ [conn.id]: { status: "ok", delayA: null, hist: [], brief: today } }));
  }
  const r = await tick(d === "solo" ? null : d, f, seq);
  const ok = r.pushes === wantPush && (wantStatus == null || r.status === wantStatus) && !r.errors.length && r.rtCalls <= 2;   // odczyt odcinków + komunikaty ZTM
  if (!ok) fail++;
  console.log((ok ? "  ✔ " : "  ✘ ") + label + `  [push: ${r.pushes}, status: ${r.status}, zapytań gzm-rt: ${r.rtCalls}${r.errors.length ? ", błędy: " + r.errors.join("; ") : ""}]`);
}
// TODO 288: skrót przed wyjściem — „planowo” tylko z danych na żywo
{
  const conn = { from: "A", to: "B", legs: [{ mode: "gzm", train: { category: "BUS", number: "900" }, board: { stationName: "A", time: "15:15" }, alight: { stationName: "B", time: "15:19" } }] };
  const body = (d, s) => mod.briefText(conn, { status: "ok", transfers: [], legs: [{ gzm: true, delayDep: d, depSource: s }] }, [], "pl").body;
  for (const [d, s, re, l] of [[0, "sched", /— opóźnienie nieznane/, "brak danych → „opóźnienie nieznane”"], [0, "live", /15:15 planowo/, "na żywo 0 → „planowo”"], [20, "live", /\+20 min/, "na żywo +20"]]) {
    const b = body(d, s), ok = re.test(b); if (!ok) fail++; console.log((ok ? "  ✔ " : "  ✘ ") + "288 skrót: " + l + (ok ? "" : " — " + b));
  }
}
// 19.12: skrót dla pociągu z zagranicy (Ex 43016 Praha 17:23 → Olomouc 19:50 → TG) — bez „planowo”, bez „jeszcze nie wyruszył”
{
  const conn = { from: "Olomouc", to: "Tarnowskie Góry", legs: [{ train: { category: "Ex", number: "43016" }, board: { stationName: "Olomouc", time: "19:50" }, alight: { stationName: "Tarnowskie Góry", time: "23:40" } }] };
  const ab = { origin: "Praha Hlavni Nadrazi", originDep: "17:23", board: true, plkFrom: "Chałupki", plkTime: "21:05" };
  const rd = [{ route: [{ stationName: "Praha Hlavni Nadrazi", plannedDeparture: "17:23" }], disruptions: [] }];
  const cases = [
    [19 * 60 + 30, /opóźnienie nieznane, za granicą, pozycja nieznana \(wyjazd: Praha Hlavni Nadrazi 17:23\), dane PLK dopiero od: Chałupki \(plan 21:05\)/, /^📋 ❔/, "jedzie za granicą"],
    [17 * 60, /opóźnienie nieznane, jeszcze nie wyruszył \(start Praha/, /^📋 ❔/, "jeszcze przed startem w Pradze"]];
  for (const [nowM, re, reT, l] of cases) {
    const b = mod.briefText(conn, { status: "ok", transfers: [], legs: [{ abroad: ab, started: false, delayDep: 0, depSource: "notStarted" }] }, rd, "pl", nowM);
    const ok = re.test(b.body) && reT.test(b.title) && !/planowo/.test(b.body); if (!ok) fail++;
    console.log((ok ? "  ✔ " : "  ✘ ") + "skrót z zagranicy: " + l + (ok ? "" : " — " + b.title + " | " + b.body));
  }
}
console.log(fail ? `\n${fail} błędów` : "\nwszystko OK");
process.exit(fail ? 1 : 0);
