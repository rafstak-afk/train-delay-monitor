// TODO 267 (16.12.2026): czytnik TransXChange (MZK Opole) — oddaje to samo, co readFeed z plików GTFS: przystanki i kursy z dniami kursowania.
// Tylko kursy dla pasażerów (VehicleJourneyKind 0; 1–5 to wyjazdy z zajezdni, zjazdy i przejazdy techniczne). Godziny z samego kursu: odjazd + RunTime.
import { spawn } from "child_process";

const DAYS = { Sunday: [0], Monday: [1], Tuesday: [2], Wednesday: [3], Thursday: [4], Friday: [5], Saturday: [6], MondayToFriday: [1, 2, 3, 4, 5], MondayToSaturday: [1, 2, 3, 4, 5, 6], MondayToSunday: [0, 1, 2, 3, 4, 5, 6], Weekend: [0, 6] };
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const un = s => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, x, n) => d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : ENT[n] || m).trim();
const one = (b, t) => { const i = b.indexOf("<" + t + ">"); if (i < 0) return null; const j = b.indexOf("</" + t + ">", i); return j < 0 ? null : un(b.slice(i + t.length + 2, j)); };
const part = (b, t) => { const i = b.indexOf("<" + t + ">"), j = i < 0 ? -1 : b.indexOf("</" + t + ">", i); return j < 0 ? "" : b.slice(i, j); };
const all = (b, t) => [...b.matchAll(new RegExp("<" + t + ">([^<]*)</" + t + ">", "g"))].map(m => un(m[1]));
const pt = s => { const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s); if (!m) throw new Error("nieznany czas: " + s); return (+m[1] || 0) * 60 + (+m[2] || 0) + (+m[3] || 0) / 60; };

// Plik ma ponad 150 MB — czytany strumieniem, element po elemencie (w liście nie ma zagnieżdżonych elementów o tej samej nazwie).
async function* elements(zip, names, made) {
  const p = spawn("unzip", ["-p", zip]), re = new RegExp("<(" + names.join("|") + ") [^>]*>", "g"); let buf = "", err = ""; p.stdout.setEncoding("utf8"); p.stderr.on("data", d => err += d);
  const end = new Promise((ok, no) => { p.on("error", no); p.on("close", ok); });
  for await (const ch of p.stdout) {
    if (!made.at) made.at = (/<TransXChange [^>]*CreationDateTime="(\d{4}-\d\d-\d\d)/.exec(ch) || [])[1] || "?";
    buf += ch; let at = 0;
    for (;;) {
      re.lastIndex = at; const m = re.exec(buf); if (!m) { at = Math.max(at, buf.length - 400); break; }
      const e = "</" + m[1] + ">", j = m[0].endsWith("/>") ? m.index + m[0].length - e.length : buf.indexOf(e, m.index); if (j < 0) { at = m.index; break; }
      if (!m[0].endsWith("/>")) yield [m[1], buf.slice(m.index, j + e.length)]; at = j + e.length;
    }
    buf = buf.slice(at);
  }
  const code = await end; if (code) throw new Error("unzip: " + code + " " + err.slice(0, 200));
}

// days: ["RRRR-MM-DD"…]; allowed[i]: czy w tym dniu obowiązuje to wydanie (jak przy GTFS). → { stops, trips, made: dzień wytworzenia pliku }
export async function readTxc(zip, days, allowed) {
  const stops = new Map(), svc = new Map(), lineName = new Map(), heads = new Map(), trips = new Map(); const made = {}; let bad = 0, n = 0;
  for await (const [t, b] of elements(zip, ["StopPoint", "Service", "Route", "VehicleJourney"], made)) {
    if (t === "StopPoint") {
      const id = one(b, "AtcoCode"), lat = one(b, "Latitude"), lon = one(b, "Longitude"); if (!id || !+lat || !+lon) continue;
      stops.set(id, { stop_id: id, stop_code: one(b, "PublicCode") || id.replace(/^0+/, ""), stop_name: one(b, "CommonName") || id, stop_lat: lat, stop_lon: lon });
    } else if (t === "Route") {
      const id = /id="([^"]+)"/.exec(b); if (id) heads.set(id[1], one(b, "DisplayDescription") || "");
    } else if (t === "Service") {
      for (const m of b.matchAll(/<Line id="([^"]+)">([\s\S]*?)<\/Line>/g)) lineName.set(m[1], one(m[2], "LineName"));
      const per = part(b, "OperatingPeriod"), a = one(per, "StartDate"), z = one(per, "EndDate"), prof = part(b, "OperatingProfile"), dow = new Set();
      for (const m of part(prof, "DaysOfWeek").matchAll(/<(\w+) ?\/>/g)) { if (!DAYS[m[1]]) throw new Error("nieznany dzień: " + m[1]); DAYS[m[1]].forEach(d => dow.add(d)); }
      const left = prof.replace(/<\/?(OperatingProfile|RegularDayType|DaysOfWeek|DaysOfNonOperation|DateRange|StartDate|EndDate|SpecialDaysOperation|DaysOfOperation)\b/g, "").match(/<[A-Z]\w+(?! ?\/)>/); if (left) throw new Error("nieznany kalendarz: " + left[0]);
      const rng = k => [...part(prof, k).matchAll(/<StartDate>([^<]+)<\/StartDate>\s*<EndDate>([^<]+)</g)], non = rng("DaysOfNonOperation"), yes = rng("DaysOfOperation"), inR = (l, d) => l.some(r => d >= r[1] && d <= r[2]);
      svc.set(one(b, "ServiceCode"), days.map((d, i) => allowed[i] && d >= a && (!z || d <= z) && (inR(yes, d) || (dow.has(new Date(d + "T12:00:00Z").getUTCDay()) && !inR(non, d)))));
    } else {
      if (one(b, "VehicleJourneyKind") !== "0") continue; n++;
      trips.set(one(b, "VehicleJourneyCode"), b.length < 2e6 ? journey(b) : null);
    }
  }
  function journey(b) {
    const refs = all(part(b, "VehicleJourneyStopPoints"), "StopPointRef"), dep = /^(\d+):(\d\d)/.exec(one(b, "DepartureTime")), end = /^(\d+):(\d\d)/.exec(one(b, "EndTime") || "");
    const links = b.split("<VehicleJourneyTimingLink ").slice(1); if (!dep || links.length !== refs.length - 1) return null;
    let at = +dep[1] * 60 + +dep[2] + 1440 * (+one(b, "DepartureDayShift") || 0); const rows = [[0, refs[0], at, at, 0]];
    links.forEach((l, i) => {
      l = l.split("</VehicleJourneyTimingLink>")[0]; const w = one(l, "WaitTime");   // postój jest już wliczony w czas poprzedniego odcinka — przyjazd wcześniej o tyle minut
      if (w && i && rows[i][2] - pt(w) >= rows[i - 1][3]) rows[i][2] -= pt(w);
      at += pt(one(l, "RunTime") || "PT0M"); rows.push([i + 1, refs[i + 1], at, at, 0]);
    });
    if (end && (Math.round(at) - (+end[1] * 60 + +end[2])) % 1440) return null;   // suma czasów musi dać podany koniec kursu
    return { s: one(b, "ServiceRef"), l: one(b, "LineRef"), p: one(b, "JourneyPatternRef"), rows: rows.map(r => [r[0], r[1], Math.round(r[2]), Math.round(r[3]), 0]) };
  }
  const out = new Map();
  for (const [id, j] of trips) {
    if (!j || !svc.has(j.s) || !lineName.has(j.l)) { bad++; continue; }
    const on = svc.get(j.s); if (!on.some(Boolean)) continue;
    j.rows = j.rows.filter(r => stops.has(r[1])); if (j.rows.length < 2) { bad++; continue; }
    out.set(id, { on, rt: [lineName.get(j.l), 3], head: heads.get(j.p) || "", rows: j.rows });
  }
  if (!n || bad > n * 0.02) throw new Error("TransXChange: nieczytelne kursy " + bad + " z " + n);
  if (bad) console.log("TransXChange: pominięte kursy " + bad + " z " + n);
  return { stops, trips: out, made: /\d/.test(made.at) ? made.at : null };
}
