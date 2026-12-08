// TODO 171 (8.12): autobus zastępczy zapisany w rozkładzie PLK — peron „BUS” przy przyjeździe albo odjeździe.
// Działa na obu formatach PLK (pełny: departurePlatform…, skrócony: dpl…), także gdy peron zależy od dnia (warianty).
export function platformOn(st, dep, date) {
  const direct = dep ? (st.departurePlatform ?? st.dpl) : (st.arrivalPlatform ?? st.apl);
  if (direct) return String(direct);
  const v = (st.platformVariants || st.pv || []).find((x) => (x.operatingDates || x.od || []).some((d) => String(d).slice(0, 10) === date));
  return v ? String((dep ? (v.departurePlatform ?? v.dpl) : (v.arrivalPlatform ?? v.apl)) || "") : "";
}
const isBus = (p) => /^BUS\b/i.test(String(p || "").trim());
// 0 = pociąg, 1 = przyjazd autobusem, 2 = odjazd autobusem, 3 = oba
export function busFlag(st, date) {
  return (isBus(platformOn(st, false, date)) ? 1 : 0) + (isBus(platformOn(st, true, date)) ? 2 : 0);
}
// Odcinek autobusu między indeksami i…j (wsiadanie…wysiadanie) albo null; all = cała jazda autobusem
export function busSection(stops, i, j, date, nameOf) {
  let a = -1, b = -1, n = 0;
  for (let k = i; k < j; k++) {
    if (!((busFlag(stops[k], date) & 2) || (busFlag(stops[k + 1], date) & 1))) continue;
    if (a < 0) a = k;
    b = k + 1; n++;
  }
  return a < 0 ? null : { from: nameOf(stops[a]), to: nameOf(stops[b]), all: n === j - i };
}
export function joinBus(x, y) {
  if (!x || !y) { const z = x || y; return z ? { ...z, all: false } : null; }
  return { from: x.from, to: y.to, all: !!(x.all && y.all) };
}
