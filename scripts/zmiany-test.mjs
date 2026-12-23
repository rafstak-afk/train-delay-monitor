// TODO 276: wykrywanie linii ze zmienionym rozkładem — node scripts/zmiany-test.mjs
import assert from "node:assert/strict";
import { fingerprints, update } from "../tools/gzm/zmiany.mjs";
const net = (t, extra = []) => ({ stops: [[0, 0, 0, "A"], [1, 0, 0, "B"]], lines: [["64", 3], ["3", 3]], pats: [[0, [0, 1], [0, 0, 5, 5]], [1, [0, 1], [0, 0, 7, 7]]], trips: [[0, t], [1, 600], ...extra] });
const a = fingerprints(net(500)), b = fingerprints(net(501));
assert.deepEqual(fingerprints(net(500, [[0, -30]])), a, "kurs z poprzedniego dnia się nie liczy");
let s = update(null, { "2027-02-08": a }, "2027-02-08"); assert.deepEqual(s.lines, [], "pierwszy raz — nic do porównania");
s = update(s, { "2027-02-08": b }, "2027-02-09"); assert.deepEqual(s.lines, ["64"], "podmieniony rozkład tego samego dnia");
s = update(s, { "2027-02-15": b }, "2027-02-16"); assert.deepEqual(s.lines, [], "po tygodniu znika, a tydzień do tygodnia bez zmian");
s = update(s, { "2027-02-22": a }, "2027-02-18"); assert.deepEqual(s.lines, ["64"], "nowy dzień inny niż tydzień wcześniej");
assert.deepEqual(update(update(null, { "2027-01-11": a }, "2027-01-11"), { "2027-01-18": b }, "2027-01-16").lines, [], "ferie pomijamy");
console.log("OK: linie ze zmienionym rozkładem");
