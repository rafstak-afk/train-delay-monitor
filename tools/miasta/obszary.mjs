// Czy „kwadraty dostępu do adresów” z miasta.js obejmują wszystkie przystanki sieci?   node tools/miasta/obszary.mjs
// Czyta dzisiejsze rozkłady z gałęzi gzm-data i miasta-data; wypisuje zasięg przystanków i kończy błędem, gdy coś wystaje.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = { window: {}, localStorage: { getItem: () => "1" } };
vm.runInNewContext(readFileSync(new URL("../../miasta.js", import.meta.url), "utf8"), ctx);
ctx.window.Miasta = ctx.window.Miasta || ctx.Miasta;
const areas = ctx.window.Miasta.areas();
const RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/";
const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
const nets = [["gzm", "gzm-data", ""], ["krk", "gzm-data", "krk/"], ["krk", "gzm-data", "mlp/"],
  ...Object.keys(areas).filter(k => k !== "gzm" && k !== "krk").map(k => [k, "miasta-data", k + "/"])];
let bad = 0;
for (const [k, branch, dir] of nets) {
  const r = await fetch(RAW + branch + "/" + dir + "network/" + day + ".json");
  if (!r.ok) { console.log(k, dir, "brak danych: HTTP " + r.status); bad++; continue; }
  const stops = (await r.json()).stops.filter(s => s[1] && s[2]);
  const [w, s, e, n] = areas[k];
  const out = stops.filter(p => p[2] < w || p[2] > e || p[1] < s || p[1] > n).length;
  const lon = stops.map(p => p[2]), lat = stops.map(p => p[1]);
  console.log(k, dir || "gzm/", `przystanki ${Math.min(...lon)}..${Math.max(...lon)} E, ${Math.min(...lat)}..${Math.max(...lat)} N — poza kwadratem: ${out}`);
  if (out) bad++;
}
process.exit(bad ? 1 : 0);
