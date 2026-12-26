// 26.12: „bez Intercity” w „Dyżurnym” — filtr przewoźników, nazwa przewoźnika w wyniku, zmyślone godziny. Bez internetu.
//   node scripts/rozmowa-przewoznicy-test.mjs
import assert from "node:assert/strict";
import { solve, excludedIn } from "../functions/api/asystent.js";
import { madeUpTimes, onRequestPost } from "../functions/api/rozmowa.js";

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
// cała rozmowa: stara błędna odpowiedź w historii, model uparcie ją powtarza i nie podaje filtra
const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("ABCDEFGH12345678")))].map(b => b.toString(16).padStart(2, "0")).join("");
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const bad = "TLK 83156 11:13 → 12:49, TLK nie jest Intercity";
async function talk(script) {
  asked.length = 0;
  const env = { USER_PROFILES: { get: async () => JSON.stringify([hash]) }, AI: { run: async () => script.shift() } };
  const body = { token: "ABCDEFGH12345678", messages: [{ role: "user", content: "do Krakowa bez Intercity" }, { role: "assistant", content: bad }, { role: "user", content: "do Krakowa bez Intercity" }] };
  return (await onRequestPost({ request: new Request("https://x/api/rozmowa", { method: "POST", body: JSON.stringify(body) }), env })).json();
}
let o = await talk([{ response: bad }, { response: bad }]);
assert.doesNotMatch(o.text, /TLK 83156/);
o = await talk([{ response: bad }, { response: "", tool_calls: [{ name: "szukaj_polaczenia_kolej", arguments: { skad: "Tarnowskie Góry", dokad: "Kraków Olszanica", data: "2026-12-27", godzina: "09:00" } }] }, { response: bad }]);
assert.deepEqual(asked, ["IC"]);
assert.match(o.text, /Os 40460 \(Koleje Śląskie\)/);
assert.doesNotMatch(o.text, /TLK/);

o = await talk([{ response: "", tool_calls: [{ name: "szukaj_polaczenia_kolej", arguments: { skad: "Kraków Główny", dokad: "Tarnowskie Góry", data: "2026-12-27", godzina: "18:00" } }] },
  { response: "Jest połączenie.\nJeśli chcesz otworzyć planer, kliknij poniżej:\n\n[🔎 Planer – Kraków Główny → Tarnowskie Góry (bez IC)]" }]);
assert.equal(o.text, "Jest połączenie.");
assert.equal(o.planer.skad, "Kraków Główny");
assert.deepEqual(o.planer.bez_przewoznikow, ["IC"]);

console.log("Dyżurny — przewoźnicy i godziny: OK");
