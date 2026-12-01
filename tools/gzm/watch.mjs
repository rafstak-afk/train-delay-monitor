// Obserwowane kursy GZM (tools/gzm/watch.json): dla każdego dnia z plików sieci (out/network/<data>.json) szuka kursu
// po linii, przystanku i godzinie odjazdu i zapisuje mały plik out/watch/<data>.json z numerem kursu (trip_id zmienia się
// codziennie) i przystankami od początku kursu do przystanku „to” — z niego korzysta /api/gzm-watch (zapis co minutę).
// Uruchamiane w akcji gzm-data po budowaniu: node tools/gzm/watch.mjs
import fs from "fs";
import path from "path";
const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const cfg = JSON.parse(fs.readFileSync(path.join(DIR, "watch.json"), "utf8")).watch || [];
const netDir = path.join(DIR, "out", "network"), outDir = path.join(DIR, "out", "watch");
const hm = (s) => { const m = String(s).match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const fmt = (m) => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
if (!fs.existsSync(netDir)) { console.log("watch: brak out/network"); process.exit(0); }
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(netDir).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x))) {
  const date = f.slice(0, 10), wd = new Date(date + "T12:00:00Z").getUTCDay() || 7;
  const j = JSON.parse(fs.readFileSync(path.join(netDir, f), "utf8"));
  const nm = (i) => j.names[j.stops[i][0]];
  const out = [];
  for (const w of cfg) {
    if (Array.isArray(w.weekdays) && !w.weekdays.includes(wd)) continue;
    const lines = new Set(j.lines.map((l, i) => (l[0] === w.line ? i : -1)).filter((i) => i >= 0));
    const want = hm(w.time);
    let hit = null;
    for (const t of j.trips) {
      const p = j.pats[t[0]];
      if (!lines.has(p[0])) continue;
      const k = p[1].findIndex((s) => nm(s) === w.stop);
      if (k < 0 || t[1] + p[2][k * 2 + 1] !== want) continue;
      const end = p[1].findIndex((s, i) => i > k && nm(s) === w.to);
      if (end < 0) continue;
      hit = { id: w.id, line: w.line, tripId: t[2], head: j.lines[p[0]][2],
        stops: p[1].slice(0, end + 1).map((s, i) => ({ i, n: nm(s), c: j.stops[s][3], lat: j.stops[s][1], lon: j.stops[s][2], arr: fmt(t[1] + p[2][i * 2]), dep: fmt(t[1] + p[2][i * 2 + 1]) })) };
      break;
    }
    if (hit) out.push(hit); else console.log("watch: " + date + " brak kursu " + w.id);
  }
  fs.writeFileSync(path.join(outDir, date + ".json"), JSON.stringify({ v: 1, date, watch: out }));
  console.log("watch: " + date + " → " + out.map((x) => x.id + " " + x.tripId).join(", "));
}
