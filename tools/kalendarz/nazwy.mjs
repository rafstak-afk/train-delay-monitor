// TODO 235 krok 1: lista nazw pociągów z kalendarza PKP (wynik build.mjs w tools/kalendarz/out/t/*.json).
//   node tools/kalendarz/nazwy.mjs [katalog_out] [plik_wyniku]
// Wynik: JSON { v, built, count, byCarrier, names: [{ name, carriers, trains: [{ no, cat, carrier, from, to }] }] }
// oraz podsumowanie Markdown na stdout (w akcji trafia do GITHUB_STEP_SUMMARY).
// Pomijamy „nazwy” będące oznaczeniami linii (S1, S82, KD1, RE…) i same cyfry.
import fs from "node:fs";
import path from "node:path";

const outDir = process.argv[2] || "tools/kalendarz/out";
const dest = process.argv[3] || "tools/kalendarz/nazwy-pociagow.json";
const isLineCode = n => /^[A-ZŁŚŻ]{0,4}\s?\d{1,4}[A-Z]?$/.test(n) || /^\d+$/.test(n);

const byName = new Map();
const dir = path.join(outDir, "t");
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith(".json")) continue;
  let t; try { t = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); } catch { continue; }
  const no = f.replace(/\.json$/, "");
  for (const v of t.variants || []) {
    const name = String(v.name || "").trim().replace(/\s+/g, " ");
    if (!name || isLineCode(name)) continue;
    const key = name.toLocaleUpperCase("pl");
    let e = byName.get(key);
    if (!e) byName.set(key, e = { name, carriers: new Set(), trains: new Map() });
    e.carriers.add(v.carrier || "?");
    if (!e.trains.has(no)) e.trains.set(no, { no, cat: v.cat || "", carrier: v.carrier || "", from: v.from || "", to: v.to || "" });
  }
}

const names = [...byName.values()]
  .map(e => ({ name: e.name, carriers: [...e.carriers].sort(), trains: [...e.trains.values()].sort((a, b) => a.no.localeCompare(b.no, "pl", { numeric: true })) }))
  .sort((a, b) => a.name.localeCompare(b.name, "pl"));
const byCarrier = {};
for (const n of names) for (const c of n.carriers) byCarrier[c] = (byCarrier[c] || 0) + 1;
let built = null; try { built = JSON.parse(fs.readFileSync(path.join(outDir, "index.json"), "utf8")).built || null; } catch {}
fs.writeFileSync(dest, JSON.stringify({ v: 1, built, count: names.length, byCarrier, names }, null, 1));

const md = [];
md.push("## Nazwy pociągów (TODO 235)", "", `Nazw: **${names.length}** · plik: \`${dest}\` (artefakt akcji „nazwy-pociagow”)`, "", "| Przewoźnik | Nazw |", "|---|---|");
for (const [c, n] of Object.entries(byCarrier).sort((a, b) => b[1] - a[1])) md.push(`| ${c} | ${n} |`);
md.push("", "<details><summary>Wszystkie nazwy</summary>", "");
for (const n of names) {
  const tr = n.trains.slice(0, 4).map(t => `${t.cat} ${t.no} ${t.from} → ${t.to}`).join("; ") + (n.trains.length > 4 ? `; … (+${n.trains.length - 4})` : "");
  md.push(`- **${n.name}** — ${tr}`);
}
md.push("", "</details>");
console.log(md.join("\n"));
