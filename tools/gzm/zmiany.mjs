// TODO 276 (23.12): numery linii ZTM, którym zmienił się rozkład → zmiany.json (bez szczegółów — decyzja autora).
// Porównujemy odciski odjazdów: (a) ten sam dzień z poprzednim budowaniem (ZTM podmienił rozkład),
// (b) nowy dzień w oknie z tym samym dniem tygodnia tydzień wcześniej — poza świętami, feriami i wakacjami.
import crypto from "node:crypto";

const HOLIDAYS = new Set(["2027-01-01", "2027-01-06", "2027-03-28", "2027-03-29", "2027-05-01", "2027-05-03", "2027-05-16", "2027-05-27", "2027-08-15", "2027-11-01", "2027-11-11", "2027-12-24", "2027-12-25", "2027-12-26"]);
const PERIODS = [["2026-12-23", "2027-01-06"], ["2027-01-18", "2027-01-31"], ["2027-03-25", "2027-03-30"], ["2027-06-26", "2027-08-31"], ["2027-12-23", "2028-01-06"]];
export const special = d => HOLIDAYS.has(d) || PERIODS.some(([a, b]) => d >= a && d <= b);
export const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

// sieć dnia (build.mjs) → { "64": odcisk, … }; kursy z rozkładu poprzedniego dnia pomijamy — także te po północy:
// dla „dziś” pliki ZTM nie obejmują już wczoraj, więc nocnych brakowało i linia wyglądała na zmienioną (TODO 412)
const FPV = 2;   // zmiana sposobu liczenia odcisków: stare odciski i lista zmian idą do kosza
export function fingerprints(net) {
  const by = {};
  for (const trip of net.trips) {
    const [pi, t0] = trip;
    if (trip.prev || t0 < 0) continue;
    const [li, seq, offs] = net.pats[pi], label = net.lines[li][0];
    (by[label] = by[label] || []).push(t0 + ":" + seq.map((s, k) => net.stops[s][3] + "@" + offs[2 * k + 1]).join(","));
  }
  return Object.fromEntries(Object.entries(by).map(([l, a]) => [l, crypto.createHash("sha1").update(a.sort().join(";")).digest("hex").slice(0, 10)]));
}

const diff = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(l => a[l] !== b[l]);

export function update(prev, byDate, today) {
  if (prev && prev.fpv !== FPV) prev = null;
  const old = (prev && prev.fp) || {}, changed = Object.assign({}, prev && prev.changed);
  for (const [d, fp] of Object.entries(byDate)) {
    let ref = old[d];
    if (!ref) { const w = addDays(d, -7); if (!special(d) && !special(w)) ref = old[w] || byDate[w]; }
    if (ref) for (const l of diff(ref, fp)) changed[l] = today;
  }
  for (const l of Object.keys(changed)) if (changed[l] < addDays(today, -6)) delete changed[l];   // tydzień na liście
  const fp = {};
  for (const [d, v] of Object.entries(Object.assign({}, old, byDate))) if (d >= addDays(today, -14)) fp[d] = v;
  const lines = Object.keys(changed).sort((a, b) => a.localeCompare(b, "pl", { numeric: true }));
  return { v: 1, fpv: FPV, date: today, lines, changed, fp };
}
