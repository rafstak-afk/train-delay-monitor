// TODO 163: kalendarz kursowania pociągów PKP — czysta logika (bez sieci), testy: node scripts/kalendarz-test.mjs
//   variantsOf(orders)        → warianty numeru: zamówienia o tej samej trasie i godzinach, z dniami kursowania
//   deviations(variants, rg)  → odchylenia od wariantu podstawowego: nie kursuje / skrócony / wydłużony / inna godzina / inna trasa
//   legendPlk(dates)          → „14 XII–15 I 1–5 / 24–25 XII, 1 I, 6 I; 3 II–12 III 1–5” (jak w rozkładzie PLK)
//   legendPl(dates)           → „pn–pt 14.12–15.01 i 3.02–12.03, bez 24–25.12, 1.01, 6.01”
// Daty: "RRRR-MM-DD". Zamówienie: { orderId, carrier, cat, name, dates: [...], stations: [[stationId, przyjazd, odjazd], …] }.

const DAY = 86400000;
export const ymdAdd = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const wday = d => { const w = new Date(d + "T12:00:00Z").getUTCDay(); return w === 0 ? 7 : w; };   // 1 = pn … 7 = nd (jak PLK)
export function dateRange(a, b) { const out = []; for (let d = a; d <= b; d = ymdAdd(d, 1)) out.push(d); return out; }

// Święta w Polsce (dni wolne; od 2025 także Wigilia). Wielkanoc liczona.
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return y + "-" + String(mo).padStart(2, "0") + "-" + String(da).padStart(2, "0");
}
const holCache = {};
export function holidays(y) {
  if (holCache[y]) return holCache[y];
  const e = easter(y), fixed = ["01-01", "01-06", "05-01", "05-03", "08-15", "11-01", "11-11", "12-24", "12-25", "12-26"].map(x => y + "-" + x);
  return (holCache[y] = new Set(fixed.concat([e, ymdAdd(e, 1), ymdAdd(e, 49), ymdAdd(e, 60)])));   // Wielkanoc, Poniedziałek Wielkanocny, Zielone Świątki, Boże Ciało
}
export const isHoliday = d => holidays(+d.slice(0, 4)).has(d);
export const dayType = d => (wday(d) <= 5 && !isHoliday(d) ? "W" : "H");   // W = dzień roboczy, H = sobota, niedziela, święto

// ---------- warianty ----------
const routeKey = st => st.map(s => s[0] + "@" + (s[1] || "") + "-" + (s[2] || "") + (s[3] ? "b" + s[3] : "")).join(",");
export function variantsOf(orders) {
  const by = new Map();
  for (const o of orders) {
    const k = (o.carrier || "") + "|" + routeKey(o.stations);
    let v = by.get(k);
    if (!v) by.set(k, v = { carrier: o.carrier || "", cat: o.cat || "", name: o.name || "", orders: [], stations: o.stations, days: new Set() });
    v.orders.push(o.orderId);
    for (const d of o.dates) v.days.add(d);
  }
  const list = [...by.values()].map(v => Object.assign(v, { days: [...v.days].sort() }));
  list.sort((a, b) => b.days.length - a.days.length || (a.days[0] < b.days[0] ? -1 : 1));
  list.forEach((v, i) => { v.id = i; });
  return list;
}

// ---------- porównanie wariantu z podstawowym ----------
const hm = t => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; };
const stTime = s => hm(s[2]) ?? hm(s[1]);
export function compare(base, v) {
  const bIds = base.stations.map(s => s[0]), vIds = v.stations.map(s => s[0]);
  const bSet = new Set(bIds), vSet = new Set(vIds);
  const missing = bIds.filter(id => !vSet.has(id)), added = vIds.filter(id => !bSet.has(id));
  const kinds = [], info = {};
  if (missing.length && !added.length) {
    const i0 = bIds.indexOf(vIds[0]), i1 = bIds.indexOf(vIds[vIds.length - 1]);
    const contiguous = i0 >= 0 && i1 >= i0 && bIds.slice(i0, i1 + 1).every(id => vSet.has(id));
    if (contiguous) {
      kinds.push("short");
      if (i1 < bIds.length - 1) info.endsAt = vIds[vIds.length - 1];
      if (i0 > 0) info.startsAt = vIds[0];
    } else { kinds.push("route"); info.skips = missing; }
  } else if (added.length && !missing.length) {
    kinds.push("long"); info.extra = added;
    if (vIds[vIds.length - 1] !== bIds[bIds.length - 1]) info.endsAt = vIds[vIds.length - 1];
    if (vIds[0] !== bIds[0]) info.startsAt = vIds[0];
  } else if (added.length || missing.length) { kinds.push("route"); info.skips = missing; info.extra = added; }
  // godziny na wspólnych stacjach
  let maxShift = 0, firstShift = null;
  const vMap = new Map(v.stations.map(s => [s[0], s]));
  for (const s of base.stations) {
    const w = vMap.get(s[0]); if (!w) continue;
    // odjazd z odjazdem; gdy któryś to stacja końcowa (sam przyjazd) — przyjazd z przyjazdem
    const both = hm(s[2]) != null && hm(w[2]) != null, a = both ? hm(s[2]) : hm(s[1]) ?? stTime(s), b = both ? hm(w[2]) : hm(w[1]) ?? stTime(w);
    if (a == null || b == null) continue;
    const dlt = b - a; if (firstShift == null) firstShift = dlt;
    if (Math.abs(dlt) > Math.abs(maxShift)) maxShift = dlt;
  }
  if (maxShift !== 0) { kinds.push("time"); info.shift = maxShift; info.firstShift = firstShift; }
  if (v.stations.some(s => s[3]) && !base.stations.some(s => s[3])) kinds.push("bus");   // część trasy autobusem zastępczym
  return { kinds, info };
}

// ---------- odchylenia ----------
// Dla każdego typu dnia (W / H) wariant podstawowy = najwięcej dni tego typu. Dzień typu T w zakresie,
// w którym numer zwykle kursuje (między pierwszym a ostatnim kursem typu T), bez wariantu podstawowego:
//   — żaden wariant → „nie kursuje”; inny wariant → porównanie z podstawowym. Kolejne dni o tym samym
//   odchyleniu łączone w okresy. Poza ostatnim kursem (koniec danych PLK) nie zgłaszamy nic.
export function deviations(variants) {
  const out = [];
  for (const T of ["W", "H"]) {
    const cnt = v => v.days.filter(d => dayType(d) === T).length;
    const base = variants.slice().sort((a, b) => cnt(b) - cnt(a))[0];
    if (!base || !cnt(base)) continue;
    const all = [...new Set(variants.flatMap(v => v.days.filter(d => dayType(d) === T)))].sort();
    if (!all.length) continue;
    const runs = new Map(); variants.forEach(v => v.days.forEach(d => { if (dayType(d) === T) (runs.get(d) || runs.set(d, []).get(d)).push(v); }));
    let cur = null;
    const flush = () => { if (cur) { out.push(cur); cur = null; } };
    for (const d of dateRange(all[0], all[all.length - 1])) {
      if (dayType(d) !== T) continue;
      // tylko warianty „spokrewnione” z podstawowym (≥ 2 wspólne stacje) — pod jednym numerem bywają różne pociągi
      const bSet = new Set(base.stations.map(s => s[0]));
      const vs = (runs.get(d) || []).filter(v => v === base || v.stations.filter(s => bSet.has(s[0])).length >= 2);
      if (vs.indexOf(base) >= 0) { flush(); continue; }
      let sig, dev;
      if (!vs.length) { sig = "none"; dev = { kinds: ["none"], info: {} }; }
      else { const v = vs[0]; dev = compare(base, v); sig = "v" + v.id; dev.variant = v.id; if (!dev.kinds.length) { flush(); continue; } }   // taki sam przebieg pod innym zamówieniem
      if (cur && cur.sig === sig) cur.dates.push(d);
      else { flush(); cur = Object.assign({ sig, type: T, base: base.id, dates: [d] }, dev); }
    }
    flush();
  }
  for (const x of out) { x.from = x.dates[0]; x.to = x.dates[x.dates.length - 1]; x.legend = legendPl(x.dates); delete x.sig; }
  return out.sort((a, b) => (a.from < b.from ? -1 : 1));
}

// ---------- legenda ----------
const ROM = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const plkDay = d => +d.slice(8) + " " + ROM[+d.slice(5, 7) - 1];
const plDay = d => +d.slice(8) + "." + d.slice(5, 7);
function maskOf(dates) { const s = new Set(dates.map(wday)); return [1, 2, 3, 4, 5, 6, 7].filter(w => s.has(w)); }
function maskTxt(m, pl) {
  const PL = ["", "pn", "wt", "śr", "cz", "pt", "sb", "nd"];
  const runs = []; for (const w of m) { const r = runs[runs.length - 1]; if (r && r[1] === w - 1) r[1] = w; else runs.push([w, w]); }
  return runs.map(([a, b]) => pl ? (a === b ? PL[a] : (b - a === 1 ? PL[a] + ", " + PL[b] : PL[a] + "–" + PL[b])) : (a === b ? "" + a : (b - a === 1 ? a + "," + b : a + "–" + b))).join(pl ? ", " : ",");
}
// odcinki: dni z maski między pierwszym a ostatnim; przerwa ≥ 3 dni z maski → nowy odcinek, krótsza → wyjątek
// święta poza zwykłym wzorem dni (np. środa 6.01 dla pociągu weekendowego) → osobno jako „oraz …”
function segments(dates0) {
  if (!dates0.length) return { mask: [], segs: [], extra: [] };
  const normal = dates0.filter(d => !isHoliday(d)), mask = maskOf(normal.length ? normal : dates0);
  const extra = dates0.filter(d => isHoliday(d) && mask.indexOf(wday(d)) < 0), dates = dates0.filter(d => extra.indexOf(d) < 0);
  if (!dates.length) return { mask: maskOf(dates0), segs: [], extra: dates0 };
  const set = new Set(dates), segs = [];
  let seg = null, gap = [];
  for (const d of dateRange(dates[0], dates[dates.length - 1])) {
    if (mask.indexOf(wday(d)) < 0) continue;
    if (set.has(d)) {
      if (seg && gap.length >= 3) { segs.push(seg); seg = null; }
      if (seg) seg.exc.push(...gap);
      if (!seg) seg = { a: d, b: d, exc: [] };
      seg.b = d; gap = [];
    } else if (seg) gap.push(d);
  }
  if (seg) segs.push(seg);
  return { mask, segs, extra };
}
function groupDays(list, fmt, sep, monthSep) {   // kolejne dni → „24–25 XII”, osobne → „1 I”
  const out = [];
  for (let i = 0; i < list.length;) {
    let j = i; while (j + 1 < list.length && list[j + 1] === ymdAdd(list[j], 1)) j++;
    out.push(i === j ? fmt(list[i]) : (list[i].slice(0, 7) === list[j].slice(0, 7) && monthSep ? +list[i].slice(8) : fmt(list[i])) + "–" + fmt(list[j]));
    i = j + 1;
  }
  return out.join(sep);
}
export function legendPlk(dates) {
  const { mask, segs, extra } = segments(dates.slice().sort());
  const m = maskTxt(mask, false);
  return segs.map(s => (s.a === s.b ? plkDay(s.a) : plkDay(s.a) + "–" + plkDay(s.b)) + " " + m + (s.exc.length ? " / " + groupDays(s.exc, plkDay, ", ", true) : "")).join("; ") +
    (extra.length ? (segs.length ? " oraz " : "") + groupDays(extra, plkDay, ", ", true) : "");
}
export function legendPl(dates) {
  const { mask, segs, extra } = segments(dates.slice().sort());
  if (!segs.length) return extra.length ? groupDays(extra, plDay, ", ", true) : "";
  const plus = extra.length ? " oraz " + groupDays(extra, plDay, ", ", true) : "";
  const exc = segs.flatMap(s => s.exc);
  const daily = mask.length === 7, single = segs.every(s => s.a === s.b);
  const per = segs.map(s => (s.a === s.b ? plDay(s.a) : plDay(s.a) + "–" + plDay(s.b))).join(", ").replace(/, ([^,]*)$/, " i $1");
  const all = dates.slice().sort();
  if (single || Date.parse(all[all.length - 1]) - Date.parse(all[0]) < 7 * DAY) return groupDays(all, plDay, ", ", true);   // krótki okres: same daty
  return (daily ? "codziennie" : maskTxt(mask, true)) + " " + per + (exc.length ? ", bez " + groupDays(exc, plDay, ", ", true) : "") + plus;
}
