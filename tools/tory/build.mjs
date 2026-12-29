// TODO 349: przebieg torów do mapy. Tory w Polsce z OpenStreetMap (Overpass) → data/tory.json.
//   node tools/tory/build.mjs            pobiera i buduje
//   node tools/tory/build.mjs plik.json  buduje z zapisanej odpowiedzi Overpass
// Wynik: { e: [łamana zakodowana jak w Google, 1e-5] } — odcinki między rozjazdami, uproszczone do ok. 20 m.
// Dane: © autorzy OpenStreetMap (ODbL).
import fs from "node:fs";

// także tory w przebudowie (np. Katowice–Ligota–Tychy): pociągi i tak nimi jeżdżą
const QUERY = '[out:json][timeout:600][maxsize:1073741824];area["ISO3166-1"="PL"][admin_level=2]->.a;(way["railway"="rail"][!"service"](area.a);way["railway"="construction"]["construction"="rail"](area.a););out skel geom qt;';

async function download() {
  const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", headers: { "User-Agent": "tory-build/1.0", "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(QUERY) });
  if (!r.ok) throw new Error("Overpass " + r.status);
  return r.json();
}

// Douglas–Peucker, tolerancja w metrach
function simplify(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const stack = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), kx = 111320 * Math.cos(p[a][0] * Math.PI / 180), ky = 110540;
    const dx = (p[b][1] - p[a][1]) * kx, dy = (p[b][0] - p[a][0]) * ky, l2 = dx * dx + dy * dy;
    let best = tol * tol, at = -1;
    for (let i = a + 1; i < b; i++) {
      const x = (p[i][1] - p[a][1]) * kx, y = (p[i][0] - p[a][0]) * ky;
      const t = l2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / l2)) : 0, d = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (d > best) { best = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}

function encode(pts) {
  let la = 0, lo = 0, s = "";
  const num = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } s += String.fromCharCode(v + 63); };
  for (const p of pts) { const a = Math.round(p[0] * 1e5), b = Math.round(p[1] * 1e5); num(a - la); num(b - lo); la = a; lo = b; }
  return s;
}

const raw = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], "utf8")) : await download();
const ways = raw.elements.filter(w => w.type === "way" && w.geometry && w.nodes);
if (ways.length < 10000) throw new Error("Za mało torów: " + ways.length + (raw.remark ? " — " + raw.remark : ""));

// węzeł wspólny dla kilku odcinków (albo koniec drogi) = podział; reszta skleja się w długie łamane
const nb = new Map(), pos = new Map();
for (const w of ways) w.nodes.forEach((id, i) => {
  pos.set(id, [w.geometry[i].lat, w.geometry[i].lon]);
  if (!i) return;
  const a = w.nodes[i - 1];
  (nb.get(a) || nb.set(a, new Set()).get(a)).add(id);
  (nb.get(id) || nb.set(id, new Set()).get(id)).add(a);
});
const used = new Set(), key = (a, b) => a < b ? a + ":" + b : b + ":" + a, edges = [];
function walk(a, b) {
  const chain = [a, b]; used.add(key(a, b));
  while (nb.get(b).size === 2) {
    const next = [...nb.get(b)].find(x => x !== a);
    if (next === undefined || used.has(key(b, next))) break;
    used.add(key(b, next)); chain.push(next); a = b; b = next;
  }
  edges.push(chain);
}
for (const [id, set] of nb) if (set.size !== 2) for (const n of set) if (!used.has(key(id, n))) walk(id, n);
for (const [id, set] of nb) for (const n of set) if (!used.has(key(id, n))) walk(id, n);   // zamknięte pętle

const e = edges.map(c => encode(simplify(c.map(id => pos.get(id)), 20)));
fs.writeFileSync("data/tory.json", JSON.stringify({ src: "OpenStreetMap (ODbL)", at: new Date().toISOString().slice(0, 10), e }));
console.log("drogi", ways.length, "odcinki", e.length, "bajty", fs.statSync("data/tory.json").size);
