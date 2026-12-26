// 26.12: „bez Intercity” w „Dyżurnym” — filtr przewoźników, nazwa przewoźnika w wyniku, zmyślone godziny. Bez internetu.
//   node scripts/rozmowa-przewoznicy-test.mjs
import assert from "node:assert/strict";
import { solve, excludedIn } from "../functions/api/asystent.js";
import { madeUpTimes } from "../functions/api/rozmowa.js";

assert.deepEqual(excludedIn("Z Tarnowskie Góry do Kraków Olszanica bez Intercity"), ["IC"]);
assert.deepEqual(excludedIn("jutro bez pociągów TLK i bez Polregio"), ["IC", "PR"]);
assert.deepEqual(excludedIn("czy to nie jest Intercity?"), []);

const asked = [];
const leg = (category, number, carrier, a, at, b, bt) => ({ train: { category, number, carrier }, board: { stationName: a, time: at }, alight: { stationName: b, time: bt } });
globalThis.fetch = async u => {
  const url = new URL(u), p = url.searchParams;
  const j = url.pathname === "/api/dictionaries/stations" ? { stations: [{ id: p.get("search"), name: p.get("search") }] }
    : url.pathname === "/api/planner" ? (asked.push(p.get("excludeCarriers")), { itineraries: [{ departureTime: "10:32", arrivalTime: "13:19", legs: [leg("Os", "40460", "KS", "Tarnowskie Góry", "10:32", "Kraków Olszanica", "13:19")] }] })
    : {};
  return new Response(JSON.stringify(j));
};
const r = await solve(new Request("https://x/api/rozmowa"), { from: "Tarnowskie Góry", to: "Kraków Olszanica", date: "2026-12-27", time: "09:00", exclude: ["IC"] }, { date: "2026-12-26", time: "15:38" }, "pl", false);
assert.deepEqual(asked, ["IC"]);
assert.deepEqual(r.q.exclude, ["IC"]);
assert.match(r.text, /2026-12-27 \(niedziela\)/);
assert.match(r.text, /Bez przewoźników: PKP Intercity/);
assert.match(r.text, /Os 40460 \(Koleje Śląskie\)/);

const msgs = [{ role: "user", content: "po 9:00" }, { role: "tool", content: "TLK 83156 11:13 → 12:49 › SKA1 13:06 → 13:19" }];
assert.deepEqual(madeUpTimes("Odjazd 11:13, potem SKA1 12:49 → 13:19", msgs), []);
assert.deepEqual(madeUpTimes("SKA1 12:52 → 13:19", msgs), ["12:52"]);
console.log("Dyżurny — przewoźnicy i godziny: OK");
