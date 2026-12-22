// Wybór wydania rozkładu Wrocławia (tools/miasta/lista.mjs) na sztucznych plikach GTFS — bez sieci.
import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";
import { parseList, pickReleases } from "../tools/miasta/lista.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lista-")), W = "/hdb/download/(\\d+)/";
function zip(nr, made, start, end, trips) {
  const d = path.join(dir, nr); fs.mkdirSync(d);
  const f = { "calendar.txt": "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n1,1,1,1,1,1,1,1," + start + "," + end + "\n", "trips.txt": "route_id,service_id,trip_id\n" + Array.from({ length: trips }, (_, i) => "A,1," + i + "\n").join(""), "calendar_dates.txt": "service_id,date,exception_type\n", "stop_times.txt": "trip_id\n" };
  for (const [n, t] of Object.entries(f)) { fs.writeFileSync(path.join(d, n), t); fs.utimesSync(path.join(d, n), new Date(made), new Date(made)); }
  execFileSync("zip", ["-q", "-j", d + ".zip", ...Object.keys(f).map(n => path.join(d, n))]); return d + ".zip";
}
const tr = (name, at, nr) => `<tr>\n<td>${name}</td>\n<td>${at}</td>\n<td>zip</td><td>9 MB</td><td>\n<a href="/hdb/download/${nr}/" class="btn">Pobierz</a></td></tr>`;
const G = "OtwartyWroclaw_rozklad_jazdy_GTFS_";
const html = "<tr><th>Nazwa pliku</th></tr>" + [tr(G + "22122026", "2026-12-22 14:44:15", 181), tr("20261228_20270110", "2026-12-21 11:40:11", 178), tr(G + "23122026", "2026-12-21 10:16:13", 176), tr(G + "21122026", "2026-12-21 10:16:13", 175), tr(G + "14122026", "2026-12-21 10:16:13", 172)].join("");
const files = { 181: zip("181", "2026-12-21T12:09:00", "20261222", "20270110", 5), 176: zip("176", "2026-12-17T11:08:00", "20261223", "20270103", 5), 175: zip("175", "2026-12-17T10:59:00", "20261221", "20261222", 5), 172: zip("172", "2026-12-09T12:30:00", "20261214", "20261220", 5) };
let got = []; const load = async nr => { got.push(nr); if (!files[nr]) throw new Error("niepotrzebne pobranie " + nr); return files[nr]; };
const run = async (days, min = 3, h = html) => { got = []; return Object.fromEntries((await pickReleases(h, { wzor: W }, days, min, load)).flatMap(o => [...o.days].map(d => [d, o.nr]))); };

const L = parseList(html, W); assert.equal(L.length, 5);
assert.deepEqual([L[0].nr, L[0].start, L[1].start], ["181", "2026-12-22", "2026-12-28"]);
assert.equal(parseList(tr(G + "od 17.01", "2026-01-19 13:10:40", 44), W)[0].start, null);
// nowsze wydanie wygrywa z tym, które ma późniejszą datę startu; dzień poprzedni z poprzedniego wydania
assert.deepEqual(await run(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]), { "2026-12-21": "175", "2026-12-22": "181", "2026-12-23": "181", "2026-12-24": "181" });
// wszystko w najnowszym — jedno pobranie
assert.deepEqual(await run(["2026-12-23", "2026-12-24"]), { "2026-12-23": "181", "2026-12-24": "181" }); assert.deepEqual(got, ["181"]);
// wydanie z garstką kursów i uszkodzony plik nie przesłaniają dobrego
files[190] = zip("190", "2026-12-22T15:00:00", "20261222", "20261231", 1); files[191] = path.join(dir, "zly.zip"); fs.writeFileSync(files[191], "nie zip");
assert.deepEqual(await run(["2026-12-23"], 3, html + tr(G + "22122026", "2026-12-22 16:00:00", 190) + tr(G + "22122026", "2026-12-22 16:30:00", 191)), { "2026-12-23": "181" });
await assert.rejects(run(["2027-03-01"]), /brak wydań/);
fs.rmSync(dir, { recursive: true });
console.log("OK: wybór wydania rozkładu Wrocławia");
