// TODO 302: /api/bb-rt — zamiana danych na żywo MZK Bielsko-Biała na format aplikacji. Uruchomienie: node scripts/bb-rt-test.mjs
import assert from "node:assert/strict";
import { buildTrips } from "../functions/api/bb-rt.js";
const e = (tripId, seq, delay, o = {}) => ({ tripUpdate: { trip: { tripId, startDate: "20261222", rel: 0, ...o }, stu: seq ? [{ seq, dep: { delay } }, { seq: seq + 1, dep: { delay: 999 } }] : [], delay } });
const t = buildTrips({ entities: [e("a", 5, 130), e("b", 1, -60), e("c", 1, 180), e("d", 0, 0, { rel: 3 }), e("e", 3, 60, { startDate: "20261221" }), e("f", 2, 0, { startDate: "" }), {}] });
assert.deepEqual(t, { "bie0:a~22": [5, 130, null, null, null], "bie0:c~22": [1, 180, null, null, null], "bie0:d~22": [null, "X", null, null, null], "bie0:e~21": [3, 60, null, null, null] });
console.log("Bielsko-Biała na żywo: 4 kursy z 7 wpisów — OK");
