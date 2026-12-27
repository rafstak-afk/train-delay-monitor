// TODO 330: wyszukiwanie przystanków po nazwie i scalanie pisowni ZTP/MLD (stop-match.js)
const assert = require("assert"), M = require("../stop-match.js");
["Plac Centralny im. R.Reagana", "Plac Centralny im. R. Reagana", "Os. Oświecenia", "bp. Prandoty", "AGH / UR", "Pyrzowice Port Lotniczy (Katowice Airport)", "Rudziniec UG - PKP", "Tychy E.LECLERC"]
  .forEach((n) => assert.ok(M.match(n, n), "nazwa nie znajduje samej siebie: " + n));
assert.ok(M.match("Plac Centralny im. R. Reagana", "Plac Centralny im. R.Reagana"));
assert.ok(M.match("Chorzów Rynek", "chorzow ry"));
assert.ok(!M.match("Chorzów Batory", "chorzów ry"));
assert.ok(!M.match("Chorzów Rynek", " . "), "sama interpunkcja nie pasuje do wszystkiego");
const n = M.merge({ names: ["Plac R.Reagana", "Plac R. Reagana", "Ks. X", "ks. X", "Łąka", "Laka"],
  stops: [[0, 50, 20, "L1"], [1, 50.0001, 20, "802-06"], [2, 50, 20, "1-01"], [3, 51, 21, "2-01"], [4, 50, 20, "3"], [5, 50, 20, "4"]] });
assert.deepStrictEqual(n.stops.map((s) => s[0]), [1, 1, 2, 3, 4, 5], "scalamy tylko bliskie; ZTP przed MLD; polskie znaki zostają");
assert.strictEqual(M.find(n, "Plac R.Reagana"), "Plac R. Reagana");
assert.strictEqual(M.find(n, "plac r reagana"), "Plac R. Reagana");
assert.strictEqual(M.find(n, "nie ma"), null);
console.log("OK: dopasowanie nazw przystanków");
