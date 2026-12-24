// Testy powiadomień o zmianie kursowania (TODO 163): node scripts/calendar-push-test.mjs
import TC from "../kursowanie.js";
import { dueReminders, weekAhead } from "../functions/calendar-push.js";

let ok = 0, fail = 0;
const t = (n, c, i) => { if (c) ok++; else { fail++; console.log("  ✘ " + n + (i ? "  → " + i : "")); } };
const add = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const START = "2027-01-11", days = [...Array(40)].map((_, i) => add(START, i)).filter(d => ![0, 6].includes(new Date(d + "T12:00:00Z").getUTCDay()));
const FULL = [["Tarnowskie Góry", null, "06:09"], ["Katowice", "06:48", null]], LATER = [["Tarnowskie Góry", null, "06:24"], ["Katowice", "07:03", null]];
const v = (st, list) => ({ sid: 2027, st, dm: TC.packDays(list, START) });
const file = { range: [START, days.at(-1)], holidays: [], variants: [v(FULL, days.filter(d => d < "2027-01-18" || d > "2027-01-22")), v(LATER, days.filter(d => d >= "2027-01-18" && d <= "2027-01-22"))] };
const TOKEN = "AAAAAAAAAAAAAAAA", kv = new Map();
const env = { USER_PROFILES: { get: async k => kv.get(k) ?? null, put: async (k, x) => { kv.set(k, x); } } };
const profile = { language: "pl", pushSubscriptions: [{}], trains: [{ trainNum: "40452", station: "Tarnowskie Góry", planTime: "06:09" }] };
const sent = [], send = async (e, s, m) => { sent.push(m); return 201; }, fetchJson = async () => ({ ok: true, file });
const summary = { pushSent: 0, errors: [] };
const base = { env, origin: "", fetchJson, send, summary };
const week = date => weekAhead({ ...base, token: TOKEN, profile, subs: profile.pushSubscriptions, now: { date, time: "05:00" } });

await week("2027-01-08"); t("10 dni wcześniej — cisza", sent.length === 0, sent.length);
await week("2027-01-11"); t("tydzień wcześniej — jedno", sent.length === 1 && /6:24, nie o 6:09/.test(sent[0].body), JSON.stringify(sent));
await week("2027-01-12"); await week("2027-01-17"); t("ta sama zmiana drugi raz — cisza", sent.length === 1, sent.length);

kv.set(TOKEN, JSON.stringify(profile));
kv.set("calrem:v1", JSON.stringify([{ token: TOKEN, train: "40452", station: "Tarnowskie Góry", dep: "06:09", when: "2027-01-15T20:00" }]));
await dueReminders({ ...base, now: { date: "2027-01-15", time: "19:55" } }); t("przed terminem — cisza", sent.length === 1);
await dueReminders({ ...base, now: { date: "2027-01-15", time: "20:00" } }); t("o terminie — wysłane", sent.length === 2 && /6:24/.test(sent[1].body), JSON.stringify(sent[1]));
t("i usunięte z listy", kv.get("calrem:v1") === "[]", kv.get("calrem:v1"));
// dwie zmiany w jednym tygodniu → jedna wiadomość; nieudana wysyłka nie liczy się jako wysłana
kv.clear(); sent.length = 0;
const two = { ...file, variants: [v(FULL, days.filter(d => d !== "2027-01-18" && d !== "2027-01-20")), v(LATER, ["2027-01-18", "2027-01-20"])] };
const run = (status) => weekAhead({ ...base, fetchJson: async () => ({ ok: true, file: two }), send: async (e, s, m, ttl) => { sent.push({ ...m, ttl }); return status; }, token: TOKEN, profile, subs: [{}], now: { date: "2027-01-14", time: "05:00" } });
await run(500); await run(201); await run(201);
t("po błędzie ponawia, po sukcesie już nie", sent.length === 2, sent.length);
t("obie zmiany w jednej wiadomości, czeka 24 h", /18\.01/.test(sent[1].body) && /20\.01/.test(sent[1].body) && sent[1].ttl === 86400, JSON.stringify(sent[1]));
t("bez błędów", !summary.errors.length, summary.errors.join());

console.log(fail ? fail + " testów NIE przeszło" : ok + "/" + ok + " testów OK");
process.exit(fail ? 1 : 0);
