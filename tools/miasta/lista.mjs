// Źródło „lista” (Wrocław, 22.12.2026): tabela wydań GTFS — nazwa, data pobrania, link z numerem. Każde wydanie ma nowy numer, a wydania nachodzą
// na siebie (22.12–10.01, 23.12–3.01, 26–27.12), więc data startu nie rozstrzyga: plik „od 23.12” powstał wcześniej niż „od 22.12” i miał w Wigilię
// o 1591 kursów mniej. Dla każdego dnia bierzemy NAJPÓŹNIEJ WYTWORZONE wydanie (czas plików w ZIP-ie), które ma na ten dzień co najmniej min kursów.
import { execFileSync } from "child_process";
import * as G from "../gzm/gtfs.mjs";

const MAX = 10, BACK = 45;   // najwyżej tyle pobrań; starszych startów nie sprawdzamy

// wiersze tabeli, od ostatnio pobranych: { nr, href, name, at: "RRRR-MM-DD GG:MM:SS", start: "RRRR-MM-DD" | null }
export function parseList(html, wzor) {
  const out = [];
  for (const [, row] of html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const m = new RegExp(wzor).exec(row), td = [...row.matchAll(/<td>([^<]*)<\/td>/g)].map(x => x[1].trim()), at = td.find(x => /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(x)); if (!m || !at) continue;
    const name = td[0], a = /^(20\d\d)(\d\d)(\d\d)_20\d{6}/.exec(name), b = /_(\d\d)(\d\d)(20\d\d)(?!\d)/.exec(name);
    out.push({ nr: m[1], href: m[0], name, at, start: a ? a.slice(1).join("-") : b ? [b[3], b[2], b[1]].join("-") : null });
  }
  return out.sort((x, y) => (x.at < y.at) - (x.at > y.at) || y.nr - x.nr);
}

function inspect(zip, days, min) {
  const t = /(\d{4})(\d\d)(\d\d)\.(\d\d)(\d\d)(\d\d) stop_times\.txt/.exec(execFileSync("unzip", ["-Z", "-T", zip]).toString("utf8")); if (!t) throw new Error("brak stop_times.txt");
  const cal = G.readTable(zip, "calendar.txt"), cd = G.readTable(zip, "calendar_dates.txt"), n = new Map(); for (const r of G.readTable(zip, "trips.txt")) n.set(r.service_id, (n.get(r.service_id) || 0) + 1);
  const ok = days.filter(d => [...G.activeServices(cal, cd.filter(r => r.date === G.ymd(d)), d)].reduce((s, x) => s + (n.get(x) || 0), 0) >= min);
  return { made: t[1] + "-" + t[2] + "-" + t[3] + " " + t[4] + ":" + t[5] + ":" + t[6], ok };
}

// load(nr, href) → ścieżka pliku ZIP; wynik: [{ zip, from: null, nr, days: Set }]
export async function pickReleases(html, Z, days, min, load) {
  const last = days[days.length - 1], old = G.addDays(days[0], -BACK), best = new Map(); let got = 0;
  const rows = parseList(html, Z.wzor).filter(r => (!r.start || (r.start <= last && r.start >= old)) && r.at.slice(0, 10) >= old); if (!rows.length) throw new Error("brak wydań na liście");
  for (const r of rows) {
    // plik pobrany przez miasto w chwili t nie mógł powstać po t — gdy wszystkie dni mają już coś nowszego, dalej nie ma czego szukać
    if (got >= MAX || (best.size === days.length && [...best.values()].every(b => b.made > r.at))) break;
    got++; const zip = await load(r.nr, r.href); let x;
    try { x = inspect(zip, days, min); } catch (e) { console.log("wydanie " + r.nr + " pominięte: " + (e.message || e)); continue; }
    for (const d of x.ok) if (!best.has(d) || x.made > best.get(d).made) best.set(d, { nr: r.nr, zip, made: x.made });
  }
  const out = new Map(); for (const d of days) { const b = best.get(d); if (b) (out.get(b.nr) || out.set(b.nr, { zip: b.zip, from: null, nr: b.nr, days: new Set() }).get(b.nr)).days.add(d); }
  if (!out.size) throw new Error("brak wydania na dziś");
  console.log("wydania: " + [...out.values()].map(o => o.nr + " (" + [...o.days].map(d => d.slice(5)).join(" ") + ")").join(", ") + ", pobrane: " + got);
  return [...out.values()];
}
