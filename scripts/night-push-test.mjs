// Powiadomienia „Moich pociągów” dla nocnego pociągu (TODO 308): node scripts/night-push-test.mjs
import assert from "node:assert/strict";
// sztywne „teraz”: 24.12.2026 04:40 w Polsce
const RealDate = Date, NOW = RealDate.parse("2026-12-24T04:40:00+01:00");
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const { checkTrain } = await import(new URL("../functions/api/push-tick.js", import.meta.url));
const today = "2026-12-24", yesterday = "2026-12-23";
const item = { trainNum: "83174", station: "Tarnowskie Góry", planTime: "04:53" };
const run = (date, orderId, live) => ({ operatingDate: date, orderId, scheduleId: "2026", delay: live ? 47 : 0, diag: { opsOk: live },
  route: [{ stationName: "Szczecin Główny", plannedDeparture: "20:45", status: live ? "confirmed" : "upcoming" }, { stationName: "Tarnowskie Góry", plannedArrival: "04:53", status: "upcoming" }] });
let calls = [], liveOrder;
globalThis.fetch = async url => {
  const u = new URL(url), q = u.searchParams; calls.push(u.pathname + u.search);
  const body = u.pathname.endsWith("smart-lookup") ? { ok: true, scheduleId: "2026", orderId: q.get("date") ? liveOrder : "1" }
    : run(q.get("operatingDate") || today, q.get("orderId"), q.get("operatingDate") === yesterday && q.get("orderId") === liveOrder && liveOrder !== "brak");
  return { ok: true, json: async () => body };
};
const go = cached => { calls = []; return checkTrain("https://x", item, cached, false, "pl", true); };
for (const order of ["1", "2"]) {   // ten sam numer zlecenia i inny w każdym dniu
  liveOrder = order;
  const r = await go(undefined);
  assert.equal(r.alert.delay, 47); assert.equal(r.lookup.date, yesterday); assert.equal(r.lookup.orderId, order);
  assert.match(r.alert.url, new RegExp("date=" + yesterday));
  const again = await go(r.lookup);
  assert.equal(again.alert.delay, 47); assert.equal(calls.length, 1, "kolejny przebieg: jedno zapytanie");
}
liveOrder = "brak";   // PLK bez ruchu dla wczorajszego kursu → cisza, nie dane z następnej nocy
assert.equal((await go(undefined)).alert, null);
console.log("OK: nocny pociąg w powiadomieniach");
