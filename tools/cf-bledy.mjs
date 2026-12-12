// TODO 194 (12.12.2026): które adresy Cloudflare ucina (503 = limit 10 ms procesora darmowego planu) — do wyboru, co odchudzić.
// Darmowe statystyki strefy czyzdaze.pl (httpRequestsAdaptiveGroups; ruch przez train-delay-monitor1.pages.dev tu nie wpada).
// Uruchomienie lokalne (token z logowania wranglera): node tools/cf-bledy.mjs [dni=7]
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ZONE = "42008fc79a775b34208de68e22281132";
const cfg = readFileSync(join(process.env.APPDATA || join(process.env.HOME, ".config"), "xdg.config", ".wrangler", "config", "default.toml"), "utf8");
const TOKEN = /oauth_token\s*=\s*"([^"]+)"/.exec(cfg)?.[1];
if (!TOKEN) { console.error("Brak tokenu — uruchom najpierw: npx wrangler login"); process.exit(1); }
const days = Math.min(+process.argv[2] || 7, 8);

async function q(from, to, statusFilter, limit) {
  const query = `query{viewer{zones(filter:{zoneTag:"${ZONE}"}){httpRequestsAdaptiveGroups(limit:${limit},filter:{datetime_geq:"${from}",datetime_lt:"${to}",requestSource:"eyeball"${statusFilter}},orderBy:[count_DESC]){count dimensions{clientRequestPath}}}}}`;
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", { method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ query }) });
  const j = await r.json();
  if (j.errors) throw new Error(j.errors[0].message);
  return j.data.viewer.zones[0].httpRequestsAdaptiveGroups.map(g => [g.dimensions.clientRequestPath, g.count]);
}

const total = new Map(), cut = new Map();
for (let d = days - 1; d >= 0; d--) {
  const from = new Date(Date.now() - (d + 1) * 86400000), to = new Date(Date.now() - d * 86400000);
  const [all, bad] = await Promise.all([
    q(from.toISOString(), to.toISOString(), `,clientRequestPath_like:"/api/%"`, 40),
    q(from.toISOString(), to.toISOString(), `,edgeResponseStatus:503`, 15)
  ]);
  all.forEach(([p, n]) => total.set(p, (total.get(p) || 0) + n));
  bad.forEach(([p, n]) => cut.set(p, (cut.get(p) || 0) + n));
  console.log(to.toISOString().slice(0, 10), "503:", bad.map(([p, n]) => p + " " + n).join(" · ") || "brak");
}
console.log(`\nRazem ${days} dni — ucięte (503) / wszystkie zapytania:`);
[...new Set([...cut.keys(), ...[...total.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0])])]
  .map(p => [p, cut.get(p) || 0, total.get(p) || 0])
  .sort((a, b) => b[1] - a[1] || b[2] - a[2])
  .forEach(([p, c, t]) => console.log(p.padEnd(28), String(c).padStart(5), "/", String(t).padStart(6), t ? "  " + (100 * c / t).toFixed(1) + "%" : ""));
