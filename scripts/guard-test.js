// Testy logiki strażnika przesiadek (guard-core.js):  node scripts/guard-test.js
// Uruchamiać przy KAŻDEJ zmianie w guard-core.js.
"use strict";
const G = require("../guard-core.js");

// Połączenie Katowice 14:00 → Chorzów Batory 14:10 (A), Chorzów Batory 14:20 → Tarnowskie Góry 14:50 (B)
const conn = {
  id: "t1", date: "2026-10-29", from: "Katowice", to: "Tarnowskie Góry",
  legs: [
    { train: { category: "KŚ", number: "40500" }, scheduleId: "2026", orderId: "1", board: { stationName: "Katowice", time: "14:00" }, alight: { stationName: "Chorzów Batory", time: "14:10" } },
    { train: { category: "KŚ", number: "40600" }, scheduleId: "2026", orderId: "2", board: { stationName: "Chorzów Batory", time: "14:20" }, alight: { stationName: "Tarnowskie Góry", time: "14:50" } }
  ]
};
// Dane /api/train-details: opcje opóźnień i statusów
function trainA(o) {
  o = o || {};
  return { status: o.cancelled ? "X" : "", delay: o.cur || 0, lastConfirmedStation: o.started ? "Katowice" : "",
    route: [
      { stationName: "Katowice", status: o.started ? "confirmed" : "upcoming", plannedDeparture: "14:00", departureDelay: o.depDelay != null ? o.depDelay : (o.cur || 0), delay: o.cur || 0, platform: "2" },
      { stationName: "Chorzów Batory", status: o.arrived ? "confirmed" : "upcoming", plannedArrival: "14:10", arrivalDelay: o.arrDelay, forecastArrivalDelay: o.forecast, delay: 0, platform: o.platformA || "1" }
    ] };
}
function trainB(o) {
  o = o || {};
  return { status: o.cancelled ? "X" : "", delay: o.cur || 0, lastConfirmedStation: o.started ? "Gliwice" : "",
    route: [
      { stationName: "Gliwice", status: o.started ? "confirmed" : "upcoming", plannedDeparture: "14:00", delay: o.cur || 0 },
      { stationName: "Chorzów Batory", status: o.departed ? "confirmed" : "upcoming", plannedDeparture: "14:20", departureDelay: o.depDelay, forecastDepartureDelay: o.forecast, delay: 0, platform: o.platformB || "1" },
      { stationName: "Tarnowskie Góry", status: o.arrived ? "confirmed" : "upcoming", plannedArrival: "14:50", forecastArrivalDelay: o.forecastArr, delay: 0 }
    ] };
}

const T = [];
const test = (name, fn) => T.push({ name, fn });
const eq = (a, b, msg) => { if (a !== b) throw new Error((msg || "") + " oczekiwano " + JSON.stringify(b) + ", jest " + JSON.stringify(a)); };
const ev = (a, b, opts) => G.evaluate(conn, [a, b], opts || { minTransfer: 3 });

test("planowo: 10 min zapasu → 🟢", () => {
  const r = ev(trainA(), trainB());
  eq(r.status, "ok"); eq(r.transfers[0].plannedSlack, 10); eq(r.transfers[0].slack, 10);
});
// TODO 108: para z komunikatu KŚ ma pierwszeństwo, gdy tamten pociąg naprawdę kończy bieg na stacji
test("obieg z komunikatów KŚ: 40680 zamiast późniejszego pociągu tej samej linii; bez 40680 na tablicy — zwykła reguła", () => {
  const own = { train: "40631", carrier: "KS", name: "S1" }, x = { train: "40680", carrier: "KS", name: "S1", terminates: true, plannedArrivalTime: "16:57" }, y = { train: "40682", carrier: "KS", name: "S1", terminates: true, plannedArrivalTime: "17:20" };
  const f = rows => (G.rotationFrom(rows, "40631", "17:34", null) || {}).train;
  eq(f([own, x, y]), "40682");
  G.setRotPairs({ pary: { 40631: { 40680: 2 } } });
  try { eq(f([own, x, y]), "40680"); eq(f([own, y]), "40682"); eq(f([own, Object.assign({}, x, { terminates: false }), y]), "40682"); } finally { G.setRotPairs(null); }
});
// 7.12: minimalny czas na przesiadkę z ustawień (> 3 min) — od 17:00
const after17 = fn => () => { const n = Date.now; Date.now = () => Math.max(n(), Date.parse("2026-12-07T17:00:00+01:00")); try { fn(); } finally { Date.now = n; } };
test("minimum 10: A +2 → 8 min < 10 → 🟡, w powiadomieniu „potrzebne 10”", after17(() => {
  const r = ev(trainA({ forecast: 2 }), trainB(), { minTransfer: 10 });
  eq(r.status, "risk"); eq(r.transfers[0].userMin, 10);
  if (!/potrzebne 10/.test(G.message(conn, r, "worse", "pl").body)) throw new Error(G.message(conn, r, "worse", "pl").body);
}));
test("minimum 15, rozkład daje 10: punktualnie → 🟢, A +1 → 🟡, A +15 → 🔴", after17(() => {
  eq(ev(trainA(), trainB(), { minTransfer: 15 }).status, "ok"); eq(ev(trainA({ forecast: 1 }), trainB(), { minTransfer: 15 }).status, "risk"); eq(ev(trainA({ forecast: 15 }), trainB(), { minTransfer: 15 }).status, "broken");
}));
test("minimum 7: A +3 → 7 min → 🟢, A +4 → 6 min → 🟡; domyślne 3: A +4 → 🟢", after17(() => {
  eq(ev(trainA({ forecast: 3 }), trainB(), { minTransfer: 7 }).status, "ok"); eq(ev(trainA({ forecast: 4 }), trainB(), { minTransfer: 7 }).status, "risk"); eq(ev(trainA({ forecast: 4 }), trainB()).status, "ok");
}));
// 2.12: model zapasu od 26.11 (unifyOn) — ten sam peron: potrzeba 0 min, zmiana peronu +2, inna stacja +5; 🟢 od potrzeby + 5
test("A +4 (prognoza) → zapas 6 ≥ 0 + 5 → 🟢 (ten sam peron, bez minimum)", () => {
  const r = ev(trainA({ started: true, cur: 4, forecast: 4 }), trainB());
  eq(r.transfers[0].slack, 6); eq(r.transfers[0].need, 0); eq(r.status, "ok");
});
test("A +2 → zapas 8 = minimum + 5 → 🟢", () => {
  eq(ev(trainA({ started: true, cur: 2, forecast: 2 }), trainB()).status, "ok");
});
test("A +8 → zapas 2 (≥ 0, < 5) → 🟡", () => {
  const r = ev(trainA({ started: true, cur: 8, forecast: 8 }), trainB());
  eq(r.transfers[0].slack, 2); eq(r.status, "risk");
});
test("ujemny zapas: A +15 → −5 → 🔴", () => {
  const r = ev(trainA({ started: true, cur: 15, forecast: 15 }), trainB());
  eq(r.transfers[0].slack, -5); eq(r.status, "broken");
});
test("odwołany A → ⚫", () => { eq(ev(trainA({ cancelled: true }), trainB()).status, "cancelled"); });
test("odwołany B → ⚫", () => { eq(ev(trainA(), trainB({ cancelled: true })).status, "cancelled"); });
test("oba opóźnione: A +12, B +10 → zapas 8, ale TYLKO dzięki B → najwyżej 🟡", () => {
  const r = ev(trainA({ started: true, cur: 12, forecast: 12 }), trainB({ started: true, cur: 10, forecast: 10 }));
  eq(r.transfers[0].slack, 8); eq(r.transfers[0].onlyThanksToB, true); eq(r.status, "risk");
});
test("oba opóźnione: A +12, B +5 → zapas 3 = minimum → 🟡", () => {
  const r = ev(trainA({ started: true, cur: 12, forecast: 12 }), trainB({ started: true, cur: 5, forecast: 5 }));
  eq(r.transfers[0].slack, 3); eq(r.status, "risk");
});
test("oba opóźnione: A +12, B +2 → zapas 0, tylko dzięki B → 🟡", () => {
  const r = ev(trainA({ started: true, cur: 12, forecast: 12 }), trainB({ started: true, cur: 2, forecast: 2 }));
  eq(r.transfers[0].slack, 0); eq(r.transfers[0].onlyThanksToB, true); eq(r.status, "risk");
});
test("inny peron (1 → 4): potrzeba 0 + 2 = 2; zapas 6 < 2 + 5 → 🟡", () => {
  const r = ev(trainA({ started: true, cur: 4, forecast: 4, platformA: "1" }), trainB({ platformB: "4" }));
  eq(r.transfers[0].platformChange, true); eq(r.transfers[0].need, 2); eq(r.status, "risk");
});
test("inny peron, A +6 → zapas 4 (≥ 2, < 7) → 🟡", () => {
  eq(ev(trainA({ started: true, cur: 6, forecast: 6, platformA: "1" }), trainB({ platformB: "4" })).status, "risk");
});
test("inny peron, A +9 → zapas 1 < 2 → 🔴", () => {
  eq(ev(trainA({ started: true, cur: 9, forecast: 9, platformA: "1" }), trainB({ platformB: "4" })).status, "broken");
});
test("brak danych o B → ❔ (nie udajemy, że OK)", () => {
  const r = ev(trainA(), null);
  eq(r.status, "nodata"); eq(r.transfers[0].status, "nodata");
});
test("prognoza ma pierwszeństwo przed bieżącym opóźnieniem", () => {
  const r = ev(trainA({ started: true, cur: 9, forecast: 3 }), trainB());
  eq(r.transfers[0].delayA, 3); eq(r.transfers[0].delaySourceA, "forecast");
});
test("bez prognozy: bieżące opóźnienie jadącego pociągu (+11 → zapas −1 → 🔴)", () => {
  const r = ev(trainA({ started: true, cur: 11 }), trainB());
  eq(r.transfers[0].delayA, 11); eq(r.status, "broken");
});
test("przyjazd A potwierdzony z +5 → zapas 5 = 0 + 5 → 🟢", () => {
  const r = ev(trainA({ started: true, arrived: true, arrDelay: 5 }), trainB());
  eq(r.transfers[0].delayA, 5); eq(r.transfers[0].delaySourceA, "confirmed"); eq(r.status, "ok");
});
test("B odjechał, A jeszcze nie dojechał (z opóźnieniem) → 🔴", () => {
  const r = ev(trainA({ started: true, cur: 9, forecast: 9 }), trainB({ started: true, departed: true, depDelay: 0 }));
  eq(r.status, "broken");
});
test("dojechał na cel → done", () => {
  eq(ev(trainA({ started: true, arrived: true, arrDelay: 0 }), trainB({ started: true, departed: true, depDelay: 0, arrived: true })).status, "done");
});
test("połączenie bezpośrednie (1 noga): ok / odwołany / brak danych", () => {
  const one = { id: "d", date: "2026-10-29", from: "Katowice", to: "Chorzów Batory", legs: [conn.legs[0]] };
  eq(G.evaluate(one, [trainA()]).status, "ok");
  eq(G.evaluate(one, [trainA({ cancelled: true })]).status, "cancelled");
  eq(G.evaluate(one, [null]).status, "nodata");
});
test("przesiadka przez północ (23:55 → 00:10)", () => {
  const c = { date: "2026-10-29", legs: [
    { train: {}, board: { stationName: "A", time: "23:30" }, alight: { stationName: "X", time: "23:55" } },
    { train: {}, board: { stationName: "X", time: "00:10" }, alight: { stationName: "B", time: "00:40" } }] };
  const t = G.evalTransfer(c.legs[0], c.legs[1], null, null, 3);
  eq(t.status, "nodata");
  const r = G.evalTransfer(c.legs[0], c.legs[1], { noData: false, plannedArr: "23:55", delayArr: 0 }, { noData: false, plannedDep: "00:10", delayDep: 0 }, 3);
  eq(r.plannedSlack, 15); eq(r.status, "ok");
});
test("opóźnienie rośnie: 3 kolejne odczyty w górę", () => {
  eq(G.rising([2, 4, 7]), true); eq(G.rising([2, 4, 4]), false); eq(G.rising([5, 4, 7]), false); eq(G.rising([4, 7]), false);
});
test("powiadomienia tylko przy zmianie statusu (bez spamu)", () => {
  eq(G.shouldNotify(null, { status: "ok" }), null, "pierwszy 🟢:");
  eq(G.shouldNotify({ status: "ok" }, { status: "ok" }), null, "🟢→🟢:");
  eq(G.shouldNotify({ status: "ok" }, { status: "risk", delayA: 5 }), "worse", "🟢→🟡:");
  eq(G.shouldNotify({ status: "risk", delayA: 5 }, { status: "broken", delayA: 9 }), "worse", "🟡→🔴:");
  eq(G.shouldNotify({ status: "risk", delayA: 5 }, { status: "risk", delayA: 7 }), null, "🟡 +2 min:");
  eq(G.shouldNotify({ status: "risk", delayA: 5 }, { status: "risk", delayA: 10 }), "delay", "🟡 +5 min:");
  eq(G.shouldNotify({ status: "broken", delayA: 9 }, { status: "ok", delayA: 1 }), "better", "🔴→🟢:");
  eq(G.shouldNotify({ status: "ok" }, { status: "nodata" }), null, "→ brak danych:");
  eq(G.shouldNotify({ status: "nodata" }, { status: "ok" }), null, "brak danych → 🟢:");
  eq(G.shouldNotify({ status: "nodata" }, { status: "broken", delayA: 9 }), "worse", "brak danych → 🔴:");
  eq(G.shouldNotify({ status: "ok" }, { status: "cancelled" }), "worse", "🟢→⚫:");
});
test("treść powiadomienia jak w przykładzie", () => {
  const r = ev(trainA({ started: true, cur: 9, forecast: 9 }), trainB());
  const m = G.message(conn, r, "worse", "pl", "KŚ 40602 o 14:50");
  eq(m.title, "🛡️ Pilnowane połączenie");
  if (!/Chorzów Batory/.test(m.body) || !/KŚ 40500 ma \+9 min/.test(m.body) || !/alternatywa: KŚ 40602 o 14:50/.test(m.body)) throw new Error(m.body);
  const ok = G.message(conn, ev(trainA(), trainB()), "better", "pl");
  if (!/znów bezpieczna/.test(ok.body)) throw new Error(ok.body);
  const y = G.message(conn, ev(trainA({ started: true, cur: 4, forecast: 4 }), trainB()), "worse", "pl");
  if (!/na styk: KŚ 40500 ma \+4 min, na przesiadkę na KŚ 40600 zostanie 6 min \(potrzebne 0\)/.test(y.body)) throw new Error(y.body);
});
test("TODO 289: na styk już w rozkładzie i punktualnie → bez powiadomienia; opóźnienie → powiadomienie", () => {
  const c5 = JSON.parse(JSON.stringify(conn)); c5.legs[0].alight.time = "14:17";
  const a = o => { const x = trainA(o); x.route[1].plannedArrival = "14:17"; return x; };
  const r0 = G.evaluate(c5, [a(), trainB()], { minTransfer: 3 });
  eq(r0.status, "risk"); eq(r0.asPlanned, true); eq(r0.tight, true);
  const r1 = G.evaluate(c5, [a({ started: true, cur: 2, forecast: 2 }), trainB()], { minTransfer: 3 });
  eq(r1.status, "risk"); eq(r1.asPlanned, false);
  eq(ev(trainA(), trainB()).asPlanned, false);
});
test("okno pilnowania: od 2 h przed odjazdem do przyjazdu + 60 min", () => {
  eq(G.isActive(conn, 14 * 60 - 121, 120), false); eq(G.isActive(conn, 14 * 60 - 120, 120), true);
  eq(G.isActive(conn, 14 * 60 + 50 + 60, 120), true); eq(G.isActive(conn, 14 * 60 + 50 + 61, 120), false);
});
test("plan z dzienniczka → połączenia (ciąg odcinków)", () => {
  const trips = [
    { _key: "a", date: "2026-10-29", scheduleId: "2026", orderId: "1", trainNumber: "40500", category: "KŚ", boardStation: "Katowice", alightStation: "Chorzów Batory", plannedDeparture: "14:00", plannedArrival: "14:10" },
    { _key: "b", date: "2026-10-29", scheduleId: "2026", orderId: "2", trainNumber: "40600", category: "KŚ", boardStation: "Chorzów Batory", alightStation: "Tarnowskie Góry", plannedDeparture: "14:20", plannedArrival: "14:50" },
    { _key: "c", date: "2026-10-29", scheduleId: "2026", orderId: "3", trainNumber: "3815", category: "IC", boardStation: "Tarnowskie Góry", alightStation: "Opole Główne", plannedDeparture: "20:00", plannedArrival: "21:00" }
  ];
  const cs = G.fromPlannedTrips(trips);
  eq(cs.length, 2); eq(cs[0].legs.length, 2); eq(cs[1].legs.length, 1); eq(cs[0].to, "Tarnowskie Góry");
});
test("z wyniku planera: to samo połączenie → to samo id", () => {
  const it = { legs: [{ train: { number: "1" }, scheduleId: "2026", orderId: "9", board: { stationName: "A", time: "10:00" }, alight: { stationName: "B", time: "11:00" } }] };
  eq(G.fromItinerary(it, { date: "2026-10-29" }).id, G.fromItinerary(it, { date: "2026-10-29" }).id);
});

test("alternatywy: zerwana przesiadka → szukamy od stacji przesiadki od przewidywanego przyjazdu", () => {
  const r = ev(trainA({ started: true, cur: 9, forecast: 9 }), trainB());
  const o = G.altOrigin(conn, r);
  eq(o.station, "Chorzów Batory"); eq(o.time, "14:19"); eq(o.keep, 1);
  const q = G.altQuery(conn, o);
  eq(q.from, "Chorzów Batory"); eq(q.to, "Tarnowskie Góry"); eq(q.date, "2026-10-29"); eq(q.time, "14:19");
});
test("alternatywy: odwołany pierwszy pociąg → szukamy od stacji startowej od jego odjazdu", () => {
  const o = G.altOrigin(conn, ev(trainA({ cancelled: true }), trainB()));
  eq(o.station, "Katowice"); eq(o.time, "14:00"); eq(o.keep, 0);
});
test("alternatywy: odwołany drugi pociąg → od stacji przesiadki", () => {
  const o = G.altOrigin(conn, ev(trainA(), trainB({ cancelled: true })));
  eq(o.station, "Chorzów Batory"); eq(o.keep, 1);
});
test("alternatywy: najwcześniejszy przyjazd pierwszy; tekst w powiadomieniu", () => {
  const its = [
    { departureTime: "14:30", arrivalTime: "15:20", legs: [{ train: { category: "KŚ", number: "40602" }, board: { time: "14:30" }, alight: { time: "15:20" } }] },
    { departureTime: "14:25", arrivalTime: "15:05", legs: [{ train: { category: "KŚ", number: "40610" }, board: { time: "14:25" }, alight: { time: "14:45" } }, { train: { category: "IC", number: "3815" }, board: { time: "14:50" }, alight: { time: "15:05" } }] },
    { departureTime: "23:50", arrivalTime: "00:30", arrivalNextDay: true, legs: [{ train: { category: "R", number: "1" }, board: { time: "23:50" }, alight: { time: "00:30" } }] }
  ];
  const best = G.pickAlternatives(its, 3);
  eq(best[0].arrivalTime, "15:05"); eq(best[2].arrivalTime, "00:30");
  eq(G.altText(best[0], "pl"), "KŚ 40610 + IC 3815 o 14:25 (przyj. 15:05)");
  eq(G.altText(best[0], "en"), "KŚ 40610 + IC 3815 at 14:25 (arr. 15:05)");
  const m = G.message(conn, ev(trainA({ started: true, cur: 9, forecast: 9 }), trainB()), "worse", "pl", G.altText(best[0], "pl"));
  if (!/Najbliższa alternatywa: KŚ 40610 \+ IC 3815 o 14:25 \(przyj\. 15:05\)\./.test(m.body)) throw new Error(m.body);
});

test("dzienniczek: wpisy tylko dla potwierdzonych odcinków, z rzeczywistymi godzinami", () => {
  const rs = [trainA({ started: true, arrived: true, arrDelay: 7, depDelay: 5 }), trainB({ started: true, departed: true, depDelay: 0, arrived: true })];
  const all = G.buildJournalEntries(conn, rs, null, "2026-10-29T15:00:00Z");
  eq(all.length, 2);
  eq(all[0].actualDeparture, "14:05"); eq(all[0].actualArrival, "14:17"); eq(all[0].delayMinutes, 7);
  eq(all[0].plannedDurationMin, 10); eq(all[0].actualDurationMin, 12);
  eq(all[0].tripLabel, "Katowice → Tarnowskie Góry"); eq(all[0].legNumber, 1); eq(all[1].legNumber, 2);
  eq(all[0]._key, "2026-10-29|2026|1|katowice|chorzów batory");
  const onlySecond = G.buildJournalEntries(conn, rs, [false, true]);
  eq(onlySecond.length, 1); eq(onlySecond[0].boardStation, "Chorzów Batory");
  const noData = G.buildJournalEntries(conn, [null, null], null);
  eq(noData[0].actualDeparture, "14:00"); eq(noData[0].delayMinutes, 0);
});
test("przypomnienie po przyjeździe i planowy przyjazd na cel", () => {
  eq(G.lastArrMin(conn), 14 * 60 + 50);
  const m = G.remindMessage(conn, "pl");
  if (!/Dojechałeś\? Zapisz przejazd Katowice → Tarnowskie Góry/.test(m.body)) throw new Error(m.body);
});

// ---------- podróż z odcinkami GZM (autobus → pociąg → tramwaj) ----------
// 46: AWF 14:30 → Katowice Dworzec 14:37 (na peron 2 min); pociąg Katowice 14:45 → TG 15:30;
// tramwaj z TG Dworzec 15:40 (z peronu 5 min) → Plac 15:50
const mm = { id: "m1", date: "2026-10-29", from: "Katowice AWF", to: "Plac", legs: [
  { mode: "gzm", trip: "b46", train: { category: "🚌", number: "46" }, board: { stationName: "Katowice AWF", time: "14:30" }, alight: { stationName: "Katowice Dworzec", time: "14:37" } },
  { train: { category: "KŚ", number: "40500" }, scheduleId: "2026", orderId: "1", walkBefore: 2, board: { stationName: "Katowice", time: "14:45" }, alight: { stationName: "Tarnowskie Góry", time: "15:30" } },
  { mode: "gzm", trip: "t9", walkBefore: 5, train: { category: "🚋", number: "9" }, board: { stationName: "TG Dworzec", time: "15:40" }, alight: { stationName: "Plac", time: "15:50" } }
] };
function trainM(arrDelay) { return { status: "", delay: 0, lastConfirmedStation: "", route: [
  { stationName: "Katowice", status: "upcoming", plannedDeparture: "14:45", forecastDepartureDelay: 0 },
  { stationName: "Tarnowskie Góry", status: "upcoming", plannedArrival: "15:30", forecastArrivalDelay: arrDelay } ] }; }
test("GZM: autobus i tramwaj planowo, pociąg punktualnie → 🟢 (zapas 6 i 5 min)", () => {
  const r = G.evaluate(mm, [{ gzm: true, t: null }, trainM(0), { gzm: true, t: null }], { minTransfer: 3 });
  if (r.status !== "ok") throw new Error(r.status + " " + JSON.stringify(r.transfers.map(t => [t.status, t.slack, t.need])));
  if (r.transfers[0].need !== 2 || r.transfers[1].need !== 5) throw new Error("need " + r.transfers.map(t => t.need));
});
test("GZM: autobus +5 min (na żywo) → przesiadka na pociąg na styk 🟡", () => {
  const r = G.evaluate(mm, [{ gzm: true, t: [3, 300] }, trainM(0), { gzm: true, t: null }], { minTransfer: 3 });
  if (r.transfers[0].status !== "risk" || r.transfers[0].slack !== 3) throw new Error(JSON.stringify(r.transfers[0]));
});
test("GZM: pociąg +6 min → tramwaj ucieka 🔴", () => {
  const r = G.evaluate(mm, [{ gzm: true, t: null }, trainM(6), { gzm: true, t: null }], { minTransfer: 3 });
  if (r.transfers[1].status !== "broken") throw new Error(JSON.stringify(r.transfers[1]));
});
test("GZM: tramwaj odwołany → ⚫", () => {
  const r = G.evaluate(mm, [{ gzm: true, t: null }, trainM(0), { gzm: true, t: [1, "X"] }], { minTransfer: 3 });
  if (r.status !== "cancelled") throw new Error(r.status);
});
test("GZM: bez alternatyw z planera PLK, w dzienniczku tylko pociąg, id z numerem kursu GZM", () => {
  if (G.altOrigin(mm, { legs: [{ cancelled: true }] }) !== null) throw new Error("alt");
  const e = G.buildJournalEntries(mm, [null, trainM(0), null], null, "2026-10-29T16:00:00Z");
  if (e.length !== 1 || e[0].trainNumber !== "40500") throw new Error(JSON.stringify(e));
  if (!/gb46@katowice awf/.test(G.connectionId("2026-10-29", mm.legs))) throw new Error(G.connectionId("2026-10-29", mm.legs));
});

test("GZM: z opcją gzm w dzienniczku cała podróż (autobus, pociąg, tramwaj), osobne klucze", () => {
  const e = G.buildJournalEntries(mm, [{ gzm: true, t: [3, 120] }, trainM(0), null], null, "2026-10-29T16:00:00Z", { gzm: true });
  if (e.length !== 3) throw new Error(JSON.stringify(e));
  if (e[0].mode !== "gzm" || !e[0].trainNumber || e[0].delayMinutes !== 2 || e[0].orderId !== "") throw new Error(JSON.stringify(e[0]));
  if (e[1].trainNumber !== "40500" || e[1].mode) throw new Error(JSON.stringify(e[1]));
  if (new Set(e.map(x => x._key)).size !== 3) throw new Error("klucze");
});

test("Przypomnienia: wyjście = odjazd − dojście, domyślnie 30 i 15 min, porządek i limity", () => {
  const c = { id: "x", date: "2026-11-02", from: "Tarnowskie Góry", to: "Katowice", legs: [{ train: { category: "KŚ", number: "40500" }, board: { stationName: "Tarnowskie Góry", time: "14:52" }, alight: { stationName: "Katowice", time: "15:30" } }] };
  const p = G.remindPlan(c, { walk: 12 });
  if (p.leave !== 14 * 60 + 40 || p.fires.map(f => f.m).join() !== "30,15" || p.fires[0].at !== 14 * 60 + 10) throw new Error(JSON.stringify(p));
  if (G.remindMins({ mins: [5, 30, 30, 0, 400, "15"] }).join() !== "30,15,5") throw new Error(G.remindMins({ mins: [5, 30, 30, 0, 400, "15"] }).join());
  if (G.remindShift({ delayDep: 2 }) !== 0 || G.remindShift({ delayDep: 8 }) !== 8 || G.remindShift({ delayDep: 8, cancelled: true }) !== 0) throw new Error("shift");
  const t = G.remindText("pl", { m: 15, conn: c, reading: { platformDep: "2", delayDep: 0 }, plan: p, shift: 0 });
  if (t.title !== "⏰ Za 15 min wyjście" || !/pociąg KŚ 40500 14:52 Tarnowskie Góry → Katowice, peron 2/.test(t.body)) throw new Error(JSON.stringify(t));
  const p2 = G.remindPlan(c, { walk: 12 }, 8), t2 = G.remindText("pl", { m: 15, conn: c, reading: { delayDep: 8 }, plan: p2, shift: 8 });
  if (!/opóźnienie \+8 min — wyjdź o 14:48/.test(t2.body)) throw new Error(t2.body);
  const t3 = G.remindText("pl", { m: 15, conn: c, reading: { cancelled: true }, plan: p, shift: 0 });
  if (!/odwołany/.test(t3.body)) throw new Error(t3.body);
  const ics = G.remindIcs(c, { walk: 12, mins: [30, 15] }, "Wyjście");
  if (!/DTSTART;TZID=Europe\/Warsaw:20261102T144000/.test(ics) || (ics.match(/BEGIN:VALARM/g) || []).length !== 3 || !/TRIGGER:-PT30M/.test(ics)) throw new Error(ics);
});

// ===== TODO 129: etapy przesiadki (opcja xfer2 — profil autora). Plan: A przyj. 14:10, B odj. 14:20 (ten sam peron).
const x2 = (now, ws) => ({ minTransfer: 3, xfer2: true, now: now, waitStats: ws || null });
test("129 (4) dochowana: A przyj. +12 (14:22), B odj. potwierdzony +4 (14:24) → ✅", () => {
  const r = ev(trainA({ started: true, arrived: true, arrDelay: 12 }), trainB({ started: true, departed: true, depDelay: 4 }), x2(870));
  const t = r.transfers[0];
  eq(t.phase, "held"); eq(t.status, "ok"); eq(t.realSlack, 2); eq(r.status, "ok");
  if (!/dochowana/.test(G.phaseText(t, "pl"))) throw new Error(G.phaseText(t, "pl"));
  eq(G.phaseBadge(t, "pl"), "✅ dochowana");
});
test("129 (4) zerwana: A przyj. +15 (14:25), B odjechał planowo 14:20 → ❌", () => {
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 15 }), trainB({ started: true, departed: true, depDelay: 0 }), x2(870)).transfers[0];
  eq(t.phase, "gone"); eq(t.status, "broken");
});
test("129 (3) jeszcze stoi: A przyj. +12, B nie potwierdzony, prognoza +3 → 🟢 „jeszcze stoi”", () => {
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 12 }), trainB({ started: true, forecast: 3 }), x2(861)).transfers[0];
  eq(t.phase, "still"); eq(t.status, "ok");
  if (!/jeszcze nie odjechał/.test(G.phaseText(t, "pl"))) throw new Error(G.phaseText(t, "pl"));
});
test("129 (3) nieaktualne: 15 min po przyjeździe A bez potwierdzenia B → bez „jeszcze stoi”", () => {
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 12 }), trainB({ started: true, forecast: 3 }), x2(880)).transfers[0];
  eq(t.phase, undefined);
});
test("129 (1) poczeka: A +14 (14:24), PLK przesuwa odjazd B na 14:26 → 🟡 „poczeka”", () => {
  const t = ev(trainA({ started: true, cur: 14, forecast: 14 }), trainB({ started: true, cur: 6, forecast: 6 }), x2(850)).transfers[0];
  eq(t.phase, "bWaits"); eq(t.status, "risk");
  if (!/14:26/.test(G.phaseText(t, "pl"))) throw new Error(G.phaseText(t, "pl"));
});
test("129 (2) bywa, że czeka: A +14, B bez prognozy, czekał 5 z 31 (najdłużej 6) → 🟠 zamiast 🔴", () => {
  const ws = { paryOd: "2026-12-14", pary: { "Chorzów Batory|40600|40500": [31, 5, 6] } };   // od 13.12 tylko statystyki z nowego rozkładu
  const t = ev(trainA({ started: true, cur: 14, forecast: 14 }), trainB(), x2(850, ws)).transfers[0];
  eq(t.status, "risk"); eq(t.mayWait, "maybe"); eq(G.phaseBadge(t, "pl"), "🟠 40600 bywa, że czeka");
  if (!/5 z 31/.test(G.phaseText(t, "pl"))) throw new Error(G.phaseText(t, "pl"));
});
test("129 (2) brakuje więcej niż najdłuższe czekanie → zostaje 🔴", () => {
  const ws = { paryOd: "2026-12-14", pary: { "Chorzów Batory|40600|40500": [31, 5, 3] } };
  eq(ev(trainA({ started: true, cur: 14, forecast: 14 }), trainB(), x2(850, ws)).transfers[0].status, "broken");
});
test("129 bez opcji xfer2 — zachowanie jak dotąd", () => {
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 12 }), trainB({ started: true, departed: true, depDelay: 4 })).transfers[0];
  eq(t.phase, undefined);
});
test("129 (5) powiadomienie: 🔴 → dochowana = „better” z tekstem etapu", () => {
  const res = ev(trainA({ started: true, arrived: true, arrDelay: 12 }), trainB({ started: true, departed: true, depDelay: 4 }), x2(870));
  eq(G.shouldNotify({ status: "broken", delayA: 12 }, { status: res.status, delayA: 12 }), "better");
  const m = G.message(conn, res, "better", "pl", null);
  if (!/dochowana/.test(m.body)) throw new Error(m.body);
});

test("27.11 łagodniej: zapas tylko dzięki opóźnieniu B, ale duży (B +30 → zapas 34) → 🟢 z dopiskiem", () => {
  const t = ev(trainA({ started: true, cur: 6, forecast: 6 }), trainB({ started: true, cur: 30, forecast: 30 }), x2(840)).transfers[0];
  eq(t.softB, true); eq(t.status, "ok");
});
test("27.11 łagodniej: mały zapas dzięki B (B +6 → zapas 2) → zostaje 🟡", () => {
  const t = ev(trainA({ started: true, cur: 14, forecast: 14 }), trainB({ started: true, cur: 6, forecast: 6 }), x2(850)).transfers[0];
  eq(t.softB, undefined); eq(t.status, "risk");
});

test("27.11 przypadek z notatki: A już dojechał, B +88 (jeszcze nie wyruszył) → 🟢 łagodnie, bez „jeszcze stoi”", () => {
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 6 }), trainB({ forecast: 88 }), x2(14 * 60 + 40)).transfers[0];
  eq(t.softB, true); eq(t.status, "ok"); eq(t.phase, undefined);
});

test("27.11 „jeszcze stoi”: PLK potwierdziło stację ZA przesiadką, a samej przesiadki nie → B już odjechał (✅/❌, nie „nie odjechał”)", () => {
  const b = trainB({ started: true, arrived: true });   // Tarnowskie Góry potwierdzone, Chorzów Batory nie
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 2 }), b, x2(862)).transfers[0];
  eq(t.phase === "held" || t.phase === "heldTight" || t.phase === "gone", true, "faza " + t.phase + ":");
});
test("27.11 „jeszcze nie odjechał”: B ostatnio przed stacją przesiadki → tekst z miejscem", () => {
  const b = trainB({ started: true, forecast: 1 }); b.route[0].actualTime = "14:05";
  const t = ev(trainA({ started: true, arrived: true, arrDelay: 2 }), b, x2(860)).transfers[0];
  eq(t.phase, "still"); eq(G.phaseBadge(t, "pl"), "🟢 40600 jeszcze nie odjechał");
  if (!/ostatnio: Gliwice 14:05/.test(G.phaseText(t, "pl"))) throw new Error(G.phaseText(t, "pl"));
});

test("31.12 plakietka: oba pociągi tej samej linii → numer pociągu przesiadkowego, różne → linia", () => {
  const t = { phase: "still", status: "ok", lineA: "S9", lineB: "S9", trainB: { category: "OsP", number: "40363" } };
  eq(G.phaseBadge(t, "pl"), "🟢 40363 jeszcze nie odjechał");
  eq(G.phaseBadge({ ...t, lineA: "S8" }, "pl"), "🟢 S9 jeszcze nie odjechał");
});

// ===== TODO 168 (notatka 39gf62, 7.12): przesiadka OK, B +50, a 40429 dowozi 20 min wcześniej
const leg168 = (n, a, at, b, bt) => ({ train: { category: "Os", number: n }, scheduleId: "2026", orderId: n, board: { stationName: a, time: at }, alight: { stationName: b, time: bt } });
const run168 = (a, at, b, bt, dd, da, o) => Object.assign({ status: "", delay: dd, lastConfirmedStation: "", route: [
  { stationName: a, status: o && o.dep ? "confirmed" : "upcoming", plannedDeparture: at, forecastDepartureDelay: dd, departureDelay: o && o.dep ? dd : undefined, delay: dd, platform: "2" },
  { stationName: b, status: o && o.arr ? "confirmed" : "upcoming", plannedArrival: bt, forecastArrivalDelay: da, arrivalDelay: o && o.arr ? da : undefined, delay: da, platform: "2" }] }, o && o.x);
const CB = "Chorzów Batory", TG = "Tarnowskie Góry";
const c168 = { date: "2026-12-07", from: "Katowice", to: TG, legs: [leg168("40627", "Katowice", "17:19", CB, "17:26"), leg168("40213", CB, "17:39", TG, "18:11")] };
const r168 = (db, a) => G.evaluate(c168, [run168("Katowice", "17:19", CB, "17:26", 23, 24, a || { dep: 1, arr: 1, x: { lastConfirmedStation: CB } }), run168(CB, "17:39", TG, "18:11", db, db > 4 ? db - 4 : db)], x2(1074));
const it168 = (...l) => ({ departureTime: l[0].board.time, arrivalTime: l[l.length - 1].alight.time, legs: l });
const IT = [it168(leg168("40429", CB, "18:06", TG, "18:37"))], NOW = 17 * 60 + 54;
const pick168 = (data, now, its) => { const r = r168(50), o = G.fasterOrigin(c168, r, NOW); return G.fasterPick(its || IT, c168, o, now || NOW, () => Promise.resolve(data)); };
test("168: B +50 przy 🟢 → szukanie od Chorzowa Batorego od teraz", () => {
  const r = r168(50), o = G.fasterOrigin(c168, r, NOW);
  eq(r.status, "ok"); eq(o.station, CB); eq(o.keep, 1); eq(o.time, "17:54"); eq(G.fmt(o.eta), "18:57");
});
test("168: B +9 → nic; już w B → nic; dalej autobus → nic", () => {
  eq(G.fasterOrigin(c168, r168(9), 1040), null);
  const r = r168(50); r.legs[1].boarded = true; eq(G.fasterOrigin(c168, r, NOW), null);
  const g = { date: c168.date, legs: c168.legs.concat({ mode: "gzm", train: { number: "1" }, board: { stationName: TG, time: "18:30" }, alight: { stationName: "X", time: "18:40" } }) };
  eq(G.fasterOrigin(g, { status: "ok", legs: r168(50).legs.concat({ noData: false, delayArr: 46 }), transfers: r168(50).transfers }, NOW), null);
});
test("168: 40429 punktualny → 18:06–18:37, 20 min wcześniej", async () => {
  const l = await pick168(run168(CB, "18:06", TG, "18:37", 0, 0));
  eq(l.length, 1); eq(l[0].dep, "18:06"); eq(l[0].arr, "18:37"); eq(l[0].gain, 20); eq(l[0].started, false);
});
test("168: 40429 sam +15, odwołany, bez danych, za 1 min albo ten sam 40213 → bez propozycji", async () => {
  eq((await pick168(run168(CB, "18:06", TG, "18:37", 15, 15))).length, 0, "+15");
  eq((await pick168(run168(CB, "18:06", TG, "18:37", 0, 0, { x: { status: "X" } }))).length, 0, "odwołany");
  eq((await pick168(null)).length, 0, "brak danych");
  eq((await pick168(run168(CB, "18:06", TG, "18:37", 0, 0), 18 * 60 + 5)).length, 0, "za 1 min");
  eq((await pick168(run168(CB, "17:39", TG, "18:11", 50, 46), 0, [it168(leg168("40213", CB, "17:39", TG, "18:11"))])).length, 0, "ten sam");
});
const L9 = (category, name, carrier, a, b) => ({ train: { category, name, carrier }, board: { stationName: a }, alight: { stationName: b } });
const tk = (n, old, why, stops, date) => G.ticketInfo({ legs: [n] }, old, date || "2026-12-07", why, () => stops || null);
const ks = L9("Os", "S1"), KT = "Katowice", SZT = [KT, "Chorzów Miasto", "Bytom", TG];
test("168 bilety: KŚ → IC do Gliwic honorowany, do Tarnowskich Gór tylko Katowice – Bytom; przy > 40 min dopisek awaryjny", () => {
  eq(tk(L9("IC", "", "IC", KT, "Gliwice"), [ks], { delay: 34 }, [KT, CB, "Zabrze", "Gliwice"])[0].k, "ok");
  let r = tk(L9("IC", "", "IC", KT, TG), [ks, ks], { delay: 34 }, SZT)[0]; eq(r.k, "part"); eq(r.s, "Katowice – Bytom"); eq(r.n, undefined);
  r = tk(L9("IC", "", "IC", KT, TG), [ks, ks], { delay: 50 }, SZT)[0]; eq(r.n, 40);
  r = tk(L9("IC", "", "IC", TG, KT), [ks], { delay: 5 }, SZT.slice().reverse())[0]; eq(r.s, "Bytom – Katowice");
});
test("168 bilety: EIP, po 12.12, inny IC, KŚ zamiast KŚ, IC → KŚ, Polregio", () => {
  eq(tk(L9("EIP", "", "IC", KT, "Gliwice"), [ks], { delay: 90 })[0].k, "other"); eq(tk(L9("EIP", "", "IC", KT, "Gliwice"), [ks], { delay: 90 })[0].n, undefined);
  eq(tk(L9("IC", "", "IC", KT, "Gliwice"), [ks], {}, null, "2027-12-12")[0].k, "other");   // po końcu rozkładu 2026/27
  eq(tk(L9("IC", "", "IC", KT, "Gliwice"), [ks], {}, null, "2026-12-15")[0].k, "ok");   // 14.12: zasady przedłużone
  eq(tk(L9("IC", "", "IC", KT, "Dąbrowa Górnicza Ząbkowice"), [ks], {}, null, "2026-12-15")[0].k, "ok");   // nowy odcinek
  eq(tk(L9("IC", "", "IC", KT, "Gliwice"), [L9("IC", "X")], {})[0].k, "other"); eq(tk(L9("OsP", "S1 WARTA", "KS", KT, "Gliwice"), [ks], {}).length, 0);
  eq(tk(L9("Os", "S1", "KS", KT, "Gliwice"), [L9("TLK", "X")], {})[0].k, "ok"); eq(tk(L9("Os", "", "PR", KT, "Gliwice"), [ks], { delay: 50 })[0].n, undefined); eq(tk(L9("Os", "", "PR", KT, "Gliwice"), [ks], { lost: true })[0].n, 60);
  eq(tk(L9("Os", "", "PR", KT, "Gliwice"), [L9("Os", "")], {}).length, 0);
});
test("386 bilety: EC nie jest honorowany, miejscówka i „jeśli zarządzą” tylko z nową treścią", () => {
  const ec = tk(L9("EC", "", "IC", KT, "Gliwice"), [ks], { delay: 50 }, [KT, "Gliwice"]);
  eq(G.ticketKind(ec[0], false), "ok"); eq(G.ticketKind(ec[0], true), "other"); eq(/miejscówk|zarządzą|honorowany/.test(G.ticketText(ec, "pl", true)), false);
  const part = tk(L9("IC", "", "IC", KT, TG), [ks], { delay: 50 }, SZT);
  eq(/miejscówk.*zarządzą/.test(G.ticketText(part, "pl", true)), true); eq(/miejscówk|zarządzą/.test(G.ticketText(part, "pl")), false);
  eq(tk(L9("Os", "S1", "KS", KT, "Gliwice"), [L9("TLK", "X")], {})[0].seat, undefined);
});
test("168 (e): SZTYGAR — plan 16:21, +88; pasażer jeszcze w Katowicach o 17:30 → 17:49 → 18:17", async () => {
  const r = r168(50, { x: { lastConfirmedStation: "Sosnowiec" } }), now = 17 * 60 + 30, o = G.fasterOrigin(c168, r, now), calls = [];
  eq(r.status, "ok"); eq(o.station, KT); eq(o.keep, 0);
  const szt = it168(Object.assign(leg168("4207", KT, "16:21", TG, "16:48"), { train: { category: "IC", number: "4207", carrier: "IC" } }));
  const bd = d => ({ departures: [{ train: "4207", plannedTime: "16:21", delay: d }, { train: "40627", plannedTime: "17:19", delay: 23 }] });
  const go = d => G.fasterFind(c168, o, now, q => { calls.push(q.time); return Promise.resolve({ itineraries: q.time === "17:30" ? [] : [it168(leg168("40623", KT, "15:51", TG, "16:37")), szt] }); }, () => Promise.resolve(bd(d)), () => Promise.resolve(run168(KT, "16:21", TG, "16:48", 88, 89)));
  const l = await go(88); eq(l.length, 1); eq(l[0].dep, "17:49"); eq(l[0].arr, "18:17"); eq(l[0].gain, 40); eq(l[0].planned, "16:21"); eq(calls.join(), "17:30,15:30");
  calls.length = 0; eq((await go(3)).length, 0); eq(calls.length, 1, "bez drugiego szukania:");
});
test("168: ponowne szukanie tylko po zmianie stacji, opóźnienia o ≥ 10 albo po czasie", () => {
  const p = { st: CB, d: 50, at: 100 }, o = d => ({ station: CB, delay: d });
  eq(G.fasterAgain(p, o(55), 105, 15), false); eq(G.fasterAgain(p, o(60), 105, 15), true); eq(G.fasterAgain(p, o(50), 115, 15), true); eq(G.fasterAgain(null, o(50), 1, 15), true);
});

// ===== TODO 171: autobus zastępczy z rozkładu (peron „BUS”) =====
const BR = [["Tarnowskie Góry", 0], ["Chorzów Batory", 2], ["Katowice Załęże", 3], ["Katowice", 1]].map(x => ({ stationName: x[0], bus: x[1] || undefined }));
test("171: odcinek autobusu na trasie pasażera, cały autobusem i bez autobusu", () => {
  const b = G.busOf(BR, 0, 3); eq(b.from + "|" + b.to + "|" + b.all, "Chorzów Batory|Katowice|false");
  eq(G.busText(b, "pl"), "🚌 autobus zastępczy Chorzów Batory – Katowice"); eq(G.busBadge(b, "pl"), "🚌 POCIĄG + AUTOBUS");
  eq(G.busOf(BR, 1, 3).all, true); eq(G.busBadge(G.busOf(BR, 2, 3), "pl"), "🚌 AUTOBUS ZASTĘPCZY"); eq(G.busOf(BR, 0, 1), null);
});
test("171: komunikacja zastępcza zapisana w rozkładzie to nie odwołanie; bez BUS albo „odwołany” — nadal tak", () => {
  const ds = m => [{ message: m, stations: ["Chorzów Batory", "Katowice Załęże", "Katowice"] }], Z = "Na odcinku od stacji Chorzów Batory do stacji Katowice obowiązuje komunikacja zastępcza.";
  eq(G.partialCancel({ route: BR, disruptions: ds(Z) }, 0, 3), null);
  eq(G.partialCancel({ route: BR, disruptions: ds(Z) }, 0, 3, true).zka, true);
  eq(G.partialCancel({ route: BR.map(x => ({ stationName: x.stationName })), disruptions: ds(Z) }, 0, 3).zka, true);
  eq(!!G.partialCancel({ route: BR, disruptions: ds("pociąg został odwołany. " + Z) }, 0, 3), true);
});
test("174: „zwykle czeka” dopiero od 5 przypadków, wcześniej „mało danych”", () => {
  const t = k => ({ station: CB, mayWait: k, wait: { n: 2, w: 2, max: 6 }, trainA: { category: "Os", number: "40921" }, trainB: { category: "Os", number: "40423" }, lineB: "S8" });
  eq(G.phaseText(t("few"), "pl"), "🟡 Os 40423 czekał na Os 40921 na stacji Chorzów Batory 2 z 2 razy (najdłużej 6 min) — mało danych, to nie jest pewne.");
  eq(G.phaseBadge(t("few"), "pl"), "🟡 S8 czekał, mało danych"); for (const l of ["en", "de", "cs", "es", "uk"]) eq(/2/.test(G.phaseText(t("few"), l)), true);
});
test("171: serwer — oba formaty PLK i peron zależny od dnia", async () => {
  const B = await import("../functions/_bus.js"), nm = s => s.n;
  const st = [{ n: "TG", dpl: "2" }, { n: "CB", apl: "1", pv: [{ od: ["2027-03-15"], dpl: "BUS" }] }, { n: "K", arrivalPlatform: "BUS" }];
  eq(JSON.stringify(B.busSection(st, 0, 2, "2027-03-15", nm)), '{"from":"CB","to":"K","all":false}');
  eq(B.busSection(st, 0, 1, "2027-03-15", nm), null); eq(B.busFlag(st[1], "2027-03-16"), 0); eq(B.platformOn(st[0], true, ""), "2");
});

test("185: nocne pociągi — dzień wsiadania na odcinek i dzień kursu wg PLK", () => {
  const night = { date: "2026-12-19", legs: [
    { board: { stationName: "Katowice", time: "23:30" }, alight: { stationName: "Kraków Główny", time: "00:40", nextDay: true } },
    { board: { stationName: "Kraków Główny", time: "00:55" }, alight: { stationName: "Tarnów", time: "01:50" } }] };
  eq(G.legDate(night, 0), "2026-12-19"); eq(G.legDate(night, 1), "2026-12-20", "odcinek po północy");
  eq(G.legDate(conn, 1), "2026-10-29", "zwykłe połączenie bez zmian");
  eq(G.addDays("2026-12-31", 1), "2027-01-01"); eq(G.addDays("2026-03-01", -1), "2026-02-28");
  // wsiadamy 00:30 do pociągu, który ruszył 23:10 → dzień kursu dzień wcześniej
  const rd = { route: [{ stationName: "Przemyśl", plannedDeparture: "23:10" }, { stationName: "Rzeszów", plannedArrival: "23:59", plannedDeparture: "00:02" }, { stationName: "Tarnów", plannedArrival: "00:30", plannedDeparture: "00:31" }, { stationName: "Kraków Główny", plannedArrival: "01:30" }] };
  eq(G.nightBack(rd, { board: { stationName: "Tarnów" } }), 1);
  eq(G.nightBack(rd, { board: { stationName: "Przemyśl" } }), 0, "wsiadamy przed północą");
  eq(G.nightBack(trainB(), conn.legs[1]), 0, "pociąg dzienny");
  eq(G.nightBack(null, conn.legs[0]), 0);
  // TODO 308: dzień kursu dla „Moich pociągów” zależnie od pory (Tarnów 00:31)
  eq(G.nightRunDate(rd, "Tarnów", "2026-12-24", 45), "2026-12-23", "tuż po północy: kurs z wczoraj");
  eq(G.nightRunDate(rd, "Tarnów", "2026-12-24", 21 * 60), "2026-12-24", "wieczorem: pociąg z dzisiejszej nocy");
  eq(G.nightRunDate(rd, "Tarnów", "2026-12-23", 23 * 60 + 50), "2026-12-23", "przed północą: kurs z dziś");
  eq(G.nightRunDate(rd, "Przemyśl", "2026-12-24", 45), null, "pociąg dzienny bez zmian");
});

// ===== TODO 342 / 371 (profil autora): brak potwierdzenia odjazdu dowożącego, początek alertu, dłuższe „brak potwierdzenia”
const n342 = now => ({ minTransfer: 3, xfer2: true, n342: true, now: now });
test("342: 15 min po planowym odjeździe A bez potwierdzenia → 🟡 z ostrzeżeniem", () => {
  const r = ev(trainA(), trainB(), n342(14 * 60 + 15));
  eq(r.status, "risk"); eq(r.asPlanned, false); eq(r.transfers[0].noDep.n, 13);
});
test("342: 3 min po planie — jeszcze cisza", () => { eq(ev(trainA(), trainB(), n342(14 * 60 + 3)).status, "ok"); });
test("342: opóźnienie za małe, by zerwać przesiadkę — cisza", () => { eq(ev(trainA(), trainB(), n342(14 * 60 + 8)).status, "ok"); });
test("342: odjazd potwierdzony — cisza", () => { eq(ev(trainA({ started: true }), trainB(), n342(14 * 60 + 14)).status, "ok"); });
test("342: bez flagi n342 — jak dotąd", () => { eq(ev(trainA(), trainB(), { minTransfer: 3, xfer2: true, now: 14 * 60 + 14 }).status, "ok"); });
test("342: treść powiadomienia mówi o braku potwierdzenia", () => {
  const r = ev(trainA(), trainB(), n342(14 * 60 + 15));
  const m = G.message(conn, r, "worse", "pl", null).body;
  if (!m.startsWith("⚠️ KŚ 40500 miał odjechać ze stacji Katowice o 14:00")) throw new Error(m);
});
test("371: 4 min po odjeździe B bez potwierdzenia nadal „brak potwierdzenia”", () => {
  eq(ev(trainA({ started: true, arrived: true, arrDelay: 6 }), trainB(), n342(14 * 60 + 24)).transfers[0].phase, "unconf");
});

(async () => {
test("19.12: pociąg z zagranicy (Ex 43016 Praha → Kraków) — PLK ma dane od granicy", () => {
  const st = (n, t, x) => Object.assign({ stationName: n, plannedArrival: t, plannedDeparture: t, plannedTime: t, status: "upcoming", platform: "-" }, x || {});
  const d = { delay: 0, lastConfirmedStation: "", route: [st("Praha Hlavni Nadrazi", "17:23", { noOps: true }), st("Olomouc Hlavni Nadrazi", "19:50", { noOps: true }),
    st("Chałupki", "21:31", { forecastArrivalDelay: 0, forecastDepartureDelay: 0 }), st("Tarnowskie Góry", "23:08", { forecastArrivalDelay: 0 })] };
  const r = G.readLeg({ board: { stationName: "Olomouc Hlavni Nadrazi", time: "19:50" }, alight: { stationName: "Tarnowskie Góry", time: "23:08" } }, d);
  eq(r.abroad && r.abroad.origin, "Praha Hlavni Nadrazi"); eq(r.abroad.originDep, "17:23"); eq(r.abroad.board, true, "wsiadanie za granicą");
  eq(r.abroad.plkFrom, "Chałupki"); eq(r.abroad.plkTime, "21:31");
  const r2 = G.readLeg({ board: { stationName: "Chałupki", time: "21:32" }, alight: { stationName: "Tarnowskie Góry", time: "23:08" } }, d);
  eq(r2.abroad.board, false, "wsiadanie w Polsce");
  d.route[2].status = "confirmed"; d.lastConfirmedStation = "Chałupki";
  eq(G.readLeg({ board: { stationName: "Chałupki", time: "21:32" }, alight: { stationName: "Tarnowskie Góry", time: "23:08" } }, d).abroad, null, "po granicy normalnie");
  d.route.forEach(x => { delete x.noOps; x.status = "upcoming"; }); d.lastConfirmedStation = "";
  eq(G.readLeg({ board: { stationName: "Chałupki", time: "21:32" }, alight: { stationName: "Tarnowskie Góry", time: "23:08" } }, d).abroad, null, "pociąg krajowy");
});

test("19.12: start za granicą — „prawdopodobnie odwołany” od pierwszej stacji PLK, bez obiegu z Pragi", () => {
  const now = new Date(), wd = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
  const nm = +now.toLocaleTimeString("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit", hour12: false }).split(":").reduce((h, m) => h * 60 + +m);
  const hhmm = m => { m = (m + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
  // Praha ruszyła 30 min temu, granica (Chałupki, pierwszy peron PLK) za 2 h; PLK: 404 na dane ruchu
  const st = (n, m, pl) => ({ stationName: n, plannedDeparture: hhmm(m), plannedTime: hhmm(m), status: "upcoming", platform: pl || "-" });
  const d = { category: "Ex", operatingDate: wd, diag: { opsOk: false, opsError: "HTTP 404" }, lastConfirmedStation: "",
    route: [st("Praha Hlavni Nadrazi", nm - 30), st("Ostrava Hlavni Nadrazi", nm + 100), st("Chałupki", nm + 120, "1"), st("Tarnowskie Góry", nm + 200, "3")] };
  if (nm >= 60 && nm <= 1440 - 240) {   // poza okolicą północy (test liczy na jednym dniu)
    eq(G.plkStart(d.route), 2, "pierwszy peron PLK");
    eq(G.likelyCancelled(d, d.route[3]), false, "nie „odwołany” — pociąg jedzie po Czechach");
    const dom = JSON.parse(JSON.stringify(d)); dom.route.forEach(x => { x.platform = "2"; });
    eq(G.likelyCancelled(dom, dom.route[3]), true, "krajowy: 404 po starcie → prawdopodobnie odwołany (bez zmian)");
  }
  eq(G.plkStart([{ noOps: true }, { noOps: true }, { platform: "-" }]), 2, "z danymi ruchu — noOps");
  eq(G.plkStart([{ platform: "-" }, { platform: "-" }]), 0, "nigdzie peronu → od początku");
  const r = { route: [{ stationName: "Praha Hlavni Nadrazi", plannedDeparture: hhmm(nm + 30), noOps: true }], lastConfirmedStation: "" };
  eq(G.rotationQuery(r, wd), null, "obiegu ze stacji za granicą nie szukamy");
  delete r.route[0].noOps; eq(!!G.rotationQuery(r, wd), true, "krajowy — obieg jak dotąd");
});

test("TODO 229 (B): jedź dalej — stacje za stacją wysiadania z godziną na żywo", () => {
  const leg = { train: { number: "1" }, board: { stationName: "A", time: "23:20" }, alight: { stationName: "B", time: "23:40" } };
  const mk = (o) => ({ status: "", delay: 6, lastConfirmedStation: "A", disruptions: o.dis || [], route: [
    { stationName: "A", status: "confirmed", plannedDeparture: "23:20", departureDelay: 6 },
    Object.assign({ stationName: "B", status: "upcoming", plannedArrival: "23:40", plannedDeparture: "23:41", forecastArrivalDelay: 6 }, o.b),
    Object.assign({ stationName: "C", status: "upcoming", plannedArrival: "23:50", forecastArrivalDelay: 5 }, o.c),
    { stationName: "D", status: "upcoming", plannedArrival: "00:10" }, { stationName: "E", status: "upcoming", plannedArrival: "00:40" }] });
  const s = (o) => G.stayStops(leg, mk(o || {})).map((x) => x.name + x.t).join();
  eq(s(), "C1435,D1456", "prognoza, bieżące opóźnienie, po północy, najwyżej 45 min");
  eq(s({ b: { status: "confirmed", actualArrival: "23:46" } }), "C1435,D1456", "stoi na stacji wysiadania — jeszcze można zostać");
  eq(s({ b: { status: "confirmed", actualArrival: "23:46", actualDeparture: "23:47" } }), "", "już odjechał");
  eq(s({ c: { status: "confirmed" } }), "", "minął dalszą stację");
  eq(s({ c: { platform: "BUS" } }), "", "dalej autobus zastępczy");
  eq(G.stayStops(leg, { status: "X", route: mk({}).route }).length, 0, "odwołany");
  eq(G.stayStops(leg, null).length, 0, "brak danych");
});
test("TODO 229 (B): tylko szybsze niż wysiadka wg planu, ten sam autobus → bliższa stacja", () => {
  const L = [{ station: "C", arr: 900, key: "x" }, { station: "D", arr: 900, key: "x" }, { station: "E", arr: 895, key: "y" }, { station: "F", arr: 910, key: "z" }];
  eq(G.stayBest(L, 910).map((x) => x.station).join(), "E,C", "");
  eq(G.stayBest(L, 895).length, 0, "bez zysku nic");
  eq(G.stayBest(L, null, 9).length, 3, "brak dojazdu ze stacji przesiadki → wszystkie");
});

// ===== TODO 298: przypomnienia w podróży =====
const n298 = (id, date, d, a, d2, a2) => ({ id, date, from: "A", to: "C", legs: [{ train: { number: "1" }, orderId: "1", board: { stationName: "A", time: d }, alight: { stationName: "B", time: a } }].concat(d2 ? [{ train: { number: "2" }, orderId: "2", board: { stationName: "B", time: d2 }, alight: { stationName: "C", time: a2 } }] : []) });
const at298 = (o, day) => o.at - G.absMin(day);
test("TODO 298: chwila — 5/10 min przed, przy przyjeździe, o godzinie, przez północ", () => {
  const c = n298("x", "2026-12-22", "17:00", "17:40"), f = (o, cc) => at298(G.noteOccs([G.noteBind(Object.assign({ id: "n", text: "paczka" }, o), cc || c)], [cc || c])[0], "2026-12-22");
  eq(f({ k: "before", m: 5 }), 1055, "5 przed"); eq(f({ k: "before", m: 10 }), 1050, "10 przed"); eq(f({ k: "arr" }), 1060, "przyjazd"); eq(f({ k: "at", t: "18:30" }), 1110, "o 18:30");
  const night = n298("y", "2026-12-22", "23:30", "00:03");
  eq(f({ k: "before", m: 5 }, night), 1438, "23:58"); eq(f({ k: "arr" }, night), 1443, "00:03"); eq(f({ k: "at", t: "00:30" }, night), 1470, "00:30 następnego dnia");
});
test("TODO 298: opóźnienie przesuwa, odwołanie i zerwana przesiadka → planowa godzina", () => {
  const c = n298("x", "2026-12-22", "17:00", "17:20", "17:30", "18:00"), o = G.noteOccs([G.noteBind({ id: "n", text: "t", k: "before", m: 5 }, c)], [c])[0], oAt = G.noteOccs([G.noteBind({ id: "n", text: "t", k: "at", t: "19:00" }, c)], [c])[0];
  const r = (da, db, x) => [{ plannedArr: "17:20", plannedDep: "17:00", delayDep: da, delayArr: da, cancelled: x === 1 }, { plannedDep: "17:30", plannedArr: "18:00", delayDep: db, delayArr: db, arrSource: "forecast", cancelled: x === 2 }];
  const sh = (rr, oo) => G.noteFire(oo || o, G.noteTrip(c, rr)) - (oo || o).at;
  eq(sh(r(0, 12)), 12, "+12"); eq(sh(r(0, 12), oAt), 0, "godzina stała"); eq(sh(r(0, 12, 2)), 0, "odwołany"); eq(sh(r(40, 0)), 0, "zerwana przesiadka"); eq(G.noteTrip(c, r(40, 0)).changed, true, "zmieniona");
  eq(G.noteTrip(c, [{ noData: true }, { noData: true }]).changed, false, "brak danych to nie zmiana");
  eq(/⚠️/.test(G.noteText("pl", o, G.noteTrip(c, r(0, 0, 2))).body), true, "dopisek"); eq(/18:12/.test(G.noteText("pl", o, G.noteTrip(c, r(0, 12))).body), true, "przyjazd 18:12");
});
test("TODO 298: „później” — ręczna godzina dziś/jutro, „zrobione”, co podróż", () => {
  const c = n298("x", "2026-12-22", "17:00", "17:40"), D = G.absMin("2026-12-22"), one = G.noteBind({ id: "n", text: "t", k: "arr" }, c), key = "2026-12-22|x";
  const s1 = G.noteSnooze(one, key, "19:15", D + 1070), s2 = G.noteSnooze(one, key, "08:00", D + 1070), oc = (n) => G.noteOccs([n], [c])[0];
  eq(s1.snoozes[key], "2026-12-22T19:15", "dziś"); eq(s2.snoozes[key], "2026-12-23T08:00", "jutro"); eq(G.noteSnooze(one, key, "", D), null, "pusta godzina");
  eq(G.noteState(oc(one), D + 1000, null), "wait", ""); eq(G.noteState(oc(one), D + 1060, null), "due", ""); eq(G.noteState(oc(s1), D + 1070, null), "snoozed", ""); eq(G.noteState(oc(s1), D + 1155, null), "due", "");
  eq(G.noteAck(one, key), null, "jednorazowe znika");
  const rep = Object.assign({}, one, { rep: true, since: D + 900 }), c2 = n298("z", "2026-12-23", "17:00", "17:40"), other = Object.assign(n298("q", "2026-12-23", "17:00", "17:40"), { to: "Z" });
  eq(G.noteOccs([rep], [c, c2, other]).map((o) => o.key).join(), "2026-12-22|x,2026-12-23|z", "tylko ta trasa"); eq(G.noteOccs([rep], [n298("w", "2026-12-22", "06:00", "06:40")]).filter((o) => o.conn).length, 0, "podróż sprzed dodania");
  const ak = G.noteAck(rep, key); eq(G.noteOccs([ak], [c, c2]).map((o) => o.acked).join(), "true,false", "zrobione tylko dziś");
});
test("TODO 298: usunięcie, zmiana połączenia, zapis do dzienniczka, porządki, indeks", () => {
  const c = n298("x", "2026-12-22", "17:00", "17:40"), c2 = n298("z", "2026-12-22", "18:00", "18:40"), one = G.noteBind({ id: "n", text: "t", k: "arr" }, c), rep = Object.assign({}, one, { id: "r", rep: true });
  eq(G.notesDrop([one, rep], "x").map((n) => n.id).join(), "r", "usunięte z połączeniem"); eq(G.noteOccs(G.notesDrop([one, rep], "x"), []).length, 0, "co podróż nie odzywa się po usuniętej");
  const sn = G.noteSnooze(one, "2026-12-22|x", "20:00", G.absMin("2026-12-22", 1070)); eq(G.notesDrop([sn], "x").length, 1, "odłożone zostaje");
  const mv = G.notesMove([sn], "x", c2)[0]; eq(mv.conn + mv.arr + Object.keys(mv.snoozes)[0], "z11202026-12-22|z", "przeniesione");
  const eve = Object.assign({}, one, { k: "at", t: "21:00" }); eq(at298(G.noteOccs([eve], [])[0], "2026-12-22"), 1260, "po zapisie do dzienniczka „o 21:00” zostaje");
  eq(G.noteOccs(G.notesFinish([Object.assign({}, rep, { conn: "", date: "" })], c), []).length, 1, "co podróż pamięta zakończoną");
  eq(G.notePrune([one, rep, sn], "2026-12-25").map((n) => n.id).join(), "r", "porządki"); eq(G.notePrune([G.noteSnooze(one, "2026-12-22|x", "08:00", G.absMin("2026-12-24", 600))], "2026-12-25").length, 1, "odłożone na jutro zostaje");
  eq(G.noteLast([one], [c]), "2026-12-22", "indeks"); eq(G.noteLast([rep], [c, Object.assign({}, c, { id: "k", date: "2026-12-24" })]), "2026-12-24", "indeks co podróż"); eq(G.noteLast([], [c]), "", "");
});

// TODO 369: skład, który przyjechał po odjeździe naszego pociągu, nie jest jego składem
test("obieg: nasz już odjechał 11:28, „skład” przyjechał 11:48 → brak komunikatu; przed odjazdem zostaje", async () => {
  const rows = [{ train: "38114", carrier: "IC", name: "MATEJKO" }, { train: "33006", carrier: "IC", name: "MATEJKO", terminates: true, plannedArrivalTime: "11:20", arrivalTime: "11:48" }];
  const rd = (st) => ({ train: "38114", name: "MATEJKO", route: [{ stationName: "Przemyśl Główny", plannedDeparture: "11:28", actualDeparture: st ? "11:28" : "", status: st || "" }, { stationName: "Rzeszów Główny", plannedArrival: "12:30" }] });
  const board = () => Promise.resolve({ departures: rows }), train = () => Promise.resolve(null);
  const Real = Date, at = (iso) => { global.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(iso); } static now() { return Real.parse(iso); } }; };
  try {
    at("2026-12-29T12:00:00+01:00");
    eq(await G.rotationResolve(rd("confirmed"), "38114", "2026-12-29", board, train, true), null);
    at("2026-12-29T11:00:00+01:00");
    eq((await G.rotationResolve(rd(""), "38114", "2026-12-29", board, train)).train, "33006");
  } finally { global.Date = Real; }
});

let fail = 0;
for (const t of T) { try { await t.fn(); console.log("  ✔ " + t.name); } catch (e) { fail++; console.log("  ✘ " + t.name + "\n      " + e.message); } }
console.log("\n" + (T.length - fail) + "/" + T.length + " testów OK");
process.exit(fail ? 1 : 0);
})();
