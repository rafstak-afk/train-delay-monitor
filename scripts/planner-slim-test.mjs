// TODO 194 (19.12.2026): planer na zwięzłym rozkładzie (slimSchedule/fatSchedule) ma dawać to samo co na surowej odpowiedzi PLK.
// Rozkład testowy jest losowy (stałe ziarno), bez zapytań do PLK. Uruchomienie: node --no-warnings scripts/planner-slim-test.mjs
// Porównanie ze starą wersją pliku: node scripts/planner-slim-test.mjs <ścieżka do starego planner.js w functions/api/>
import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { busFlag } from "../functions/_bus.js";
const now = await import("../functions/api/planner.js");
const cold = await import("../functions/api/planner.js?zimna"); // druga „instancja” z pustą pamięcią własną
const old = process.argv[2] ? await import(pathToFileURL(process.argv[2]).href) : null;
const { slimSchedule, fatSchedule } = now;

let seed = 7; const rnd = () => { let t = (seed = (seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, int = (n) => Math.floor(rnd() * n);
const DATE = "2027-01-12", N = 120;
const hms = (m) => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0") + ":00";
const routes = [];
for (let i = 0; i < 1500; i++) {
  let s = int(N), m = 200 + int(1200); const len = 4 + int(22), step = rnd() < 0.5 ? 1 : N - 1, st = [];
  for (let k = 0; k < len; k++) {
    const x = { id: 1000 + s, ord: k + 1, atn: "4" + i, dtn: "4" + i, acc: "Os", dcc: "Os", atr: "1", dtr: "2", apl: String(1 + int(4)), dpl: String(1 + int(4)), atm: k ? hms(m) : null, dtm: null };
    m += 1 + int(3);
    x.dtm = k === len - 1 || rnd() < 0.02 ? null : rnd() < 0.05 ? DATE + "T" + hms(m) : rnd() < 0.02 ? "1." + hms(m) : hms(m);
    if (rnd() < 0.03) x.dpl = "BUS"; if (rnd() < 0.03) x.apl = "bus 1";
    if (rnd() < 0.03) { x.pv = [{ od: [DATE + "T00:00:00"], apl: "BUS", dpl: "BUS" }]; if (rnd() < 0.5) { delete x.apl; delete x.dpl; } }
    st.push(x); m += 2 + int(9); s = (s + step) % N;
  }
  routes.push({ sid: 2027, oid: 5000 + i, toid: 9000 + i, cc: ["KS", "IC", "PR"][int(3)], nn: "4" + i, ccs: "Os", nm: rnd() < 0.2 ? "NAZWA " + i : null, rel: "A-B", od: [DATE], st });
}

let bad = 0, n = 0, netto = 0;
const check = (name, ok) => { n++; if (!ok) { bad++; console.log("BŁĄD", name); } };
const hm = (v) => (String(v || "").match(/\d{2}:\d{2}/) || [""])[0];
const back = fatSchedule(JSON.parse(JSON.stringify(slimSchedule({ rt: routes })))).rt;
check("pola kursów", routes.every((r, i) => ["sid", "oid", "toid", "cc", "nn", "ccs", "nm"].every((k) => r[k] === back[i][k])));
check("godziny", routes.every((r, i) => r.st.every((s, k) => s.id === back[i].st[k].id && hm(s.atm) === back[i].st[k].atm && hm(s.dtm) === back[i].st[k].dtm)));
check("autobus zastępczy", routes.every((r, i) => r.st.every((s, k) => busFlag(s, DATE) === busFlag(back[i].st[k], DATE))));
check("pusta odpowiedź", slimSchedule({}).length === 0 && fatSchedule([]).rt.length === 0);
const raw = JSON.stringify({ rt: routes }), slim = JSON.stringify(slimSchedule({ rt: routes }));
const ms = (f) => { for (let i = 0; i < 20; i++) f(); const a = performance.now(); for (let i = 0; i < 30; i++) f(); return ((performance.now() - a) / 30).toFixed(1); };

// cały planer z podstawioną pamięcią i „PLK”: pudło (z pobraniem), potem druga godzina tych samych stacji z pamięci
async function run(mod, q, store) {
  globalThis.caches = { default: { match: async (r) => { const v = store.get(r.url); return v == null ? undefined : new Response(v); }, put: async (r, x) => void store.set(r.url, await x.text()) } };
  globalThis.fetch = async (u) => {
    u = new URL(String(u)); netto++; let body;
    if (u.pathname.endsWith("/dictionaries/stations")) body = { stations: Array.from({ length: N }, (_, i) => ({ id: 1000 + i, name: "Stacja " + i })) };
    else if (u.pathname.endsWith("/shortened")) { const ids = new Set(u.searchParams.get("stations").split(",")); body = { rt: routes.filter((r) => r.st.some((s) => ids.has(String(s.id)))) }; }
    else body = { routes: [] };
    return new Response(JSON.stringify(body));
  };
  const wait = [];
  const res = await mod.onRequestGet({ request: new Request("https://x/api/planner?" + new URLSearchParams(q)), env: { PLK_API_KEY: "x" }, waitUntil: (p) => wait.push(p) });
  await Promise.all(wait);
  const j = await res.json(); delete j.generatedAt; delete j.cache; delete j.apiLimits; return j;
}
let found = 0; 
const a = new Map(), b = new Map();
for (let i = 0; i < 40; i++) {
  const from = int(N), to = (from + 5 + int(100)) % N, via = i % 4 === 3 ? (from + 2) % N : -1;
  const q = { from: "Stacja " + from, fromId: 1000 + from, to: "Stacja " + to, toId: 1000 + to, date: DATE, time: hms(300 + int(600)).slice(0, 5), maxTransfers: i % 5 ? 4 : 0 };
  if (via >= 0) { q.via = "Stacja " + via; q.viaIds = 1000 + via; }
  const x = await run(now, q, a); found += (x.itineraries || []).length;
  check("planer odpowiada " + i, x.ok === true);
  for (const k of a.keys()) if (k.includes("/composed-planner/")) a.delete(k);
  netto = 0; check("zimna instancja, rozkład z pamięci " + i, JSON.stringify(x) === JSON.stringify(await run(cold, q, a)) && netto === 0);
  if (old) check("jak stara wersja " + i, JSON.stringify(x) === JSON.stringify(await run(old, q, b)));
}
check("są wyniki", found > 100);
console.log(`rozkład w pamięci: ${raw.length} → ${slim.length} B; odczyt ${ms(() => JSON.parse(raw))} → ${ms(() => fatSchedule(JSON.parse(slim)))} ms; zapis zwięzłego ${ms(() => JSON.stringify(slimSchedule({ rt: routes })))} ms`);
console.log(bad ? `${bad} z ${n} testów nie przeszło` : `OK: ${n} testów planera, ${found} połączeń`);
process.exitCode = bad ? 1 : 0;
