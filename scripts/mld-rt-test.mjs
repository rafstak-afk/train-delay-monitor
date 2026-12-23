// TODO 212: autobusy MLD na żywo — node scripts/mld-rt-test.mjs
import assert from "node:assert/strict";
import { buildMld } from "../functions/api/krk-rt.js";
const at = s => Date.parse(s) / 1000;
const u = (id, time, delay, rel = "SCHEDULED") => ({ trip_update: { trip: { trip_id: id, schedule_relationship: rel }, stop_time_update: [{ stop_sequence: 5, arrival: { time, delay } }] } });
const veh = { entity: [{ vehicle: { trip: { trip_id: "a" }, position: { latitude: 50.1, longitude: 19.5 }, timestamp: 1 } }] };
const day = at("2026-12-28T12:00:00+01:00");
const r = buildMld({ entity: [u("a", day, 120), u("b", day, 300), u("c", day, 10), u("d", day, 0, "CANCELED"), u("e", day, 99999)] }, veh, day);
assert.deepEqual(r["krkL:a~28"].slice(0, 2), [4, 120]);
assert.equal(r["krkL:b~28"][5], "fc"); assert.equal(r["krkL:c~28"], undefined); assert.equal(r["krkL:d~28"][1], "X"); assert.equal(r["krkL:e~28"], undefined);
const night = buildMld({ entity: [u("b", at("2026-12-28T00:20:00+01:00"), 300)] }, null, day);
assert.deepEqual(Object.keys(night).sort(), ["krkL:b~27", "krkL:b~28"]);
console.log("OK: MLD na żywo");
