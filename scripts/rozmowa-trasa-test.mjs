// TODO 325: scenariusz z rozmowy 25.12 (obiad w Piekarach na 12:00, potem Siemianowice) na prawdziwym rozkładzie GZM, bez PLK.
//   node scripts/rozmowa-trasa-test.mjs [data RRRR-MM-DD] [skąd] [dokąd]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const raptor = require("../gzm-raptor.js"), factory = require("../rozmowa-trasa.js");
const BASE = "https://czyzdaze.pl";
const T = factory({
  raptor: () => raptor,
  fetch: (u, o) => fetch(u.startsWith("http") ? u : BASE + u, { headers: { "User-Agent": "czyzdaze-test" } }),
  warsaw: () => { const [d, t] = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Warsaw" }).split(" "); return { date: d, min: +t.slice(0, 2) * 60 + +t.slice(3, 5) }; }
});
const date = process.argv[2] || new Date(Date.now() + 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
const runs = process.argv[3]
  ? [{ skad: process.argv[3], dokad: process.argv[4], przyjazd: "12:00" }]
  : [
    { skad: "Tarnowskie Góry Dworzec", dokad: "Piekary Śląskie Osiedle Wieczorka", przyjazd: "12:00" },
    { skad: "Osiedle Wieczorka Szkoła", dokad: "Siemianowice Urząd Skarbowy", odjazd: "14:20" },
    { skad: "Siemianowice Śląskie urząd skarbowy", dokad: "Tarnowskie Góry", odjazd: "17:00" }
  ];
for (const r of runs) {
  const t0 = Date.now();
  const out = await T.policz(Object.assign({ obszar: "gzm", data: date }, r));
  console.log(`--- ${r.skad} → ${r.dokad} (${Date.now() - t0} ms, ${out.text.length} zn.)\n${out.text}\n`);
}
