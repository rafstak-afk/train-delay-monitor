// 🎓 Egzamin rozumienia asystenta 🧠 — jak dobrze „silnik” AI zamienia swobodną prośbę pasażera
// na parametry (skąd, dokąd, kiedy, „muszę być na…”, „mam czas”, „przez…”). Ten sam zestaw pytań
// dla każdego silnika, więc wynik mówi wprost, który rozumie lepiej.
//
//   node scripts/asystent-egzamin.mjs                 → awaryjny parser (bez AI, bez kluczy)
//   node scripts/asystent-egzamin.mjs workers         → obecny model: Cloudflare Workers AI (Llama 3.3 70B)
//   node scripts/asystent-egzamin.mjs claude          → Claude (Anthropic API)
//   node scripts/asystent-egzamin.mjs regex workers claude   → wszystkie po kolei + tabela porównawcza
//
// Klucze (zmienne środowiskowe; w GitHubie: Settings → Secrets and variables → Actions):
//   workers: CF_ACCOUNT_ID, CF_AI_TOKEN (token Cloudflare z uprawnieniem „Workers AI: Read”);
//            WORKERS_MODEL — inny model Workers AI do porównania (domyślnie ten z asystent.js)
//   claude:  ANTHROPIC_API_KEY; CLAUDE_MODEL (domyślnie claude-haiku-5-5)
//
// Egzamin woła DOKŁADNIE tę samą funkcję understand() co strona — z tą samą instrukcją dla modelu —
// tylko „powiązanie AI” jest podstawione. Koszt: ok. 30 krótkich zapytań na silnik.
import { understand } from "../functions/api/asystent.js";
import { appendFileSync } from "node:fs";

// „teraz” na sztywno — środa 9.12.2026, 15:00 — żeby „jutro”, „w piątek” miały jedną dobrą odpowiedź
const NOW = { date: "2026-12-09", time: "15:00", wd: "środa" };

// Każde pytanie: prośba + pola, które MUSZĄ się zgadzać (pozostałych nie oceniamy).
// via: [...] = dokładnie te stacje; viaHas: "X" = wśród nich jest X.
const CASES = [
  // — podstawy i odmiana nazw —
  { q: "z Tarnowskich Gór do Katowic jutro o 7", e: { trip: true, from: "Tarnowskie Góry", to: "Katowice", date: "2026-12-10", time: "07:00" } },
  { q: "jak dojadę z Sosnowca Głównego do Krakowa Głównego po siedemnastej", e: { from: "Sosnowiec Główny", to: "Kraków Główny", time: "17:00" } },
  { q: "z Lublińca do Częstochowy w sobotę rano", e: { from: "Lubliniec", to: "Częstochowa", date: "2026-12-12", time: "06:00" } },
  { q: "pojutrze z Rudy Śląskiej do Zabrza o wpół do siódmej", e: { from: "Ruda Śląska", to: "Zabrze", date: "2026-12-11", time: "06:30" } },
  { q: "do Gliwic z Katowic w południe", e: { from: "Katowice", to: "Gliwice", time: "12:00" } },
  { q: "dzisiaj o 21:15 z Katowic do Tarnowskich Gór", e: { from: "Katowice", to: "Tarnowskie Góry", date: "2026-12-09", time: "21:15" } },
  { q: "z Częstochowy do Katowic w poniedziałek o 5:40", e: { from: "Częstochowa", to: "Katowice", date: "2026-12-14", time: "05:40" } },
  { q: "z Mikołowa do Rybnika w piątek przed południem", e: { from: "Mikołów", to: "Rybnik", date: "2026-12-11", time: "09:00" } },
  { q: "z Gliwic do Wrocławia Głównego w niedzielę po południu", e: { from: "Gliwice", to: "Wrocław Główny", date: "2026-12-13", time: "14:00" } },
  { q: "z Raciborza do Kędzierzyna-Koźla za pół godziny", e: { from: "Racibórz", to: "Kędzierzyn-Koźle", time: "15:30" } },
  { q: "Katowice → Bielsko-Biała, za godzinę", e: { from: "Katowice", to: "Bielsko-Biała", time: "16:00" } },
  // — pisownia „z telefonu” —
  { q: "Z KATOWIC DO GLIWIC O 8", e: { from: "Katowice", to: "Gliwice", time: "08:00" } },
  { q: "z katowic do tarnowskich gor jutro o 6", e: { from: "Katowice", to: "Tarnowskie Góry", date: "2026-12-10", time: "06:00" } },
  { q: "jade z bytomia do katowic przez chorzow batory", e: { from: "Bytom", to: "Katowice", via: ["Chorzów Batory"] } },
  { q: "Pszczyna Katowice wieczorem", e: { from: "Pszczyna", to: "Katowice", time: "18:00" } },
  // — „muszę być na…” —
  { q: "muszę być w Gliwicach na 8:00 w piątek, jadę z Bytomia", e: { from: "Bytom", to: "Gliwice", date: "2026-12-11", arrive: "08:00" } },
  { q: "na 7:30 do pracy w Katowicach, jadę z Tychów", e: { from: "Tychy", to: "Katowice", arrive: "07:30" } },
  { q: "jutro mam rozmowę o pracę w Zabrzu o 9, będę jechać z Sosnowca", e: { from: "Sosnowiec", to: "Zabrze", date: "2026-12-10", arrive: "09:00" } },
  // — teraz / mam czas / przez / naprzeciw —
  { q: "najbliższy z Chorzowa Batorego do Katowic", e: { from: "Chorzów Batory", to: "Katowice", now: true } },
  { q: "z Tarnowskich Gór do Katowic, jak najszybciej", e: { from: "Tarnowskie Góry", to: "Katowice", now: true } },
  { q: "z Zawiercia do Tarnowskich Gór, mam czas, mogę jechać przez Częstochowę", e: { from: "Zawiercie", to: "Tarnowskie Góry", flexible: true, via: ["Częstochowa"] } },
  { q: "z Dąbrowy Górniczej do Opola Głównego, nie chcę siedzieć na peronie", e: { from: "Dąbrowa Górnicza", to: "Opole Główne", flexible: true } },
  { q: "chcę wyjechać pociągowi naprzeciw, jadę z Bytomia do Tarnowskich Gór teraz", e: { from: "Bytom", to: "Tarnowskie Góry", meet: true, now: true } },
  { q: "z Sosnowca Głównego do Katowic, mogę nawet przez Mysłowice", e: { from: "Sosnowiec Główny", to: "Katowice", viaHas: "Mysłowice" } },
  // — nie zgadywać —
  { q: "z domu do Katowic wieczorem", e: { from: null, to: "Katowice", time: "18:00" } },
  // — po angielsku —
  { q: "from Katowice to Gliwice tomorrow at 8 am", e: { from: "Katowice", to: "Gliwice", date: "2026-12-10", time: "08:00" } },
  { q: "I need to be in Katowice by 10 tomorrow, coming from Kraków Główny", e: { from: "Kraków Główny", to: "Katowice", date: "2026-12-10", arrive: "10:00" } },
  // — to NIE są prośby o połączenie (czat ma je przekazać regułom) —
  { q: "ile kosztuje bilet miesięczny?", e: { trip: false } },
  { q: "czy pociąg 40658 jest dziś opóźniony?", e: { trip: false } },
  { q: "jaka jutro pogoda w Katowicach", e: { trip: false } },
  { q: "dzień dobry", e: { trip: false } },
];

// ---------- silniki (podstawiane jako env.AI) ----------
function workersEngine() {
  const acc = process.env.CF_ACCOUNT_ID, tok = process.env.CF_AI_TOKEN;
  if (!acc || !tok) return { skip: "brak CF_ACCOUNT_ID / CF_AI_TOKEN" };
  const over = process.env.WORKERS_MODEL;
  return { label: "Workers AI " + (over || "(model z asystent.js)"), AI: { run: async (model, input) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/${over || model}`, { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(input) });
    const j = await r.json(); if (!j.success) throw new Error("Workers AI: " + JSON.stringify(j.errors || j).slice(0, 200));
    return j.result;
  } } };
}
function claudeEngine() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { skip: "brak ANTHROPIC_API_KEY" };
  const model = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
  return { label: "Claude " + model, AI: { run: async (_m, input) => {
    const system = input.messages.filter(m => m.role === "system").map(m => m.content).join("\n");
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: input.max_tokens || 300, thinking: { type: "disabled" }, /* bez temperature: modele 5.x ją odrzucają */ system, messages: input.messages.filter(m => m.role !== "system") }) });
    const j = await r.json(); if (!r.ok) throw new Error("Claude: " + JSON.stringify(j.error || j).slice(0, 200));
    return { response: (j.content || []).map(c => c.text || "").join("") };
  } } };
}
const ENGINES = { regex: () => ({ label: "awaryjny parser (bez AI)", AI: null }), workers: workersEngine, claude: claudeEngine };

// ---------- ocena ----------
const norm = v => v == null ? null : String(v).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/\s+/g, " ").trim();
const hhmm = v => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || "")); return m ? m[1].padStart(2, "0") + ":" + m[2] : v; };
function grade(p, e) {
  const bad = [];
  for (const [k, want] of Object.entries(e)) {
    if (k === "viaHas") { if (!(p.via || []).some(v => norm(v) === norm(want))) bad.push(`via ma zawierać ${want}, jest ${JSON.stringify(p.via)}`); continue; }
    let got = p[k];
    if (k === "via") { const g = (got || []).map(norm).sort(), w = want.map(norm).sort(); if (JSON.stringify(g) !== JSON.stringify(w)) bad.push(`via: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`); continue; }
    if (k === "time" || k === "arrive") got = hhmm(got);
    const ok = typeof want === "boolean" ? !!got === want : norm(got) === norm(want);
    if (!ok) bad.push(`${k}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
  }
  return bad;
}

async function runEngine(name) {
  const eng = (ENGINES[name] || (() => ({ skip: "nieznany silnik (regex | workers | claude)" })))();
  if (eng.skip) { console.log(`\n⏭️  ${name}: pominięty — ${eng.skip}`); return null; }
  console.log(`\n🎓 ${eng.label} — ${CASES.length} pytań (teraz: ${NOW.wd} ${NOW.date} ${NOW.time})`);
  let pass = 0, aiFail = 0, ms = 0; const rows = [];
  for (const c of CASES) {
    const t0 = Date.now();
    const p = await understand(eng.AI ? { AI: eng.AI } : {}, c.q, NOW);
    const dt = Date.now() - t0; ms += dt;
    const bad = grade(p, c.e);
    if (eng.AI && p.by !== "ai") { aiFail++; bad.unshift("model nie odpowiedział poprawnym JSON-em (zadziałał parser awaryjny)"); }
    if (!bad.length) pass++;
    rows.push({ q: c.q, ok: !bad.length, bad });
    console.log(`  ${bad.length ? "✘" : "✔"} ${c.q}${bad.length ? "\n      → " + bad.join("; ") : ""}`);
  }
  const res = { name, label: eng.label, pass, total: CASES.length, aiFail, avgMs: Math.round(ms / CASES.length), rows };
  console.log(`  Wynik: ${pass}/${CASES.length} (${Math.round(100 * pass / CASES.length)}%), średnio ${res.avgMs} ms na pytanie${aiFail ? `, ${aiFail}× brak odpowiedzi modelu` : ""}`);
  return res;
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : ["regex"];
const results = [];
for (const n of names) { const r = await runEngine(n); if (r) results.push(r); }

if (results.length > 1) {
  console.log("\n📊 Porównanie:");
  for (const r of results) console.log(`  ${(r.label + " ").padEnd(42, ".")} ${String(r.pass).padStart(2)}/${r.total}  (${Math.round(100 * r.pass / r.total)}%)  ${r.avgMs} ms`);
}
// raport na stronie przebiegu w GitHub Actions
if (process.env.GITHUB_STEP_SUMMARY && results.length) {
  let md = "## 🎓 Egzamin asystenta\n\n| Silnik | Wynik | Średni czas |\n|---|---|---|\n";
  for (const r of results) md += `| ${r.label} | ${r.pass}/${r.total} (${Math.round(100 * r.pass / r.total)}%) | ${r.avgMs} ms |\n`;
  for (const r of results) { const f = r.rows.filter(x => !x.ok); if (f.length) md += `\n### ✘ ${r.label}\n` + f.map(x => `- „${x.q}” — ${x.bad.join("; ")}`).join("\n") + "\n"; }
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
}
// Egzamin to miara, nie bramka: kończy się sukcesem, chyba że WSZYSTKIE silniki zostały pominięte.
process.exit(results.length ? 0 : 1);
