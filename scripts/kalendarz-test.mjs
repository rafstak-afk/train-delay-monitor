// Testy kalendarza kursowania (TODO 163): node scripts/kalendarz-test.mjs
// Dane: 40452 S8 Lubliniec → Katowice z PLK (sprawdzone 5.12.2026), 4 zamówienia.
import * as K from "../tools/kalendarz/core.mjs";
import TC from "../kursowanie.js";

let ok = 0, fail = 0;
function t(name, cond, info) { if (cond) ok++; else { fail++; console.log("  ✘ " + name + (info ? "  → " + info : "")); } }

const R = (a, b, pred) => K.dateRange(a, b).filter(pred);
const W = d => K.wday(d) <= 5, WE = d => K.wday(d) >= 6;
const not = list => d => list.indexOf(d) < 0;
// trasa: [stacja, przyjazd, odjazd]
const FULL = [["Lubliniec", null, "05:38"], ["Tarnowskie Góry", "06:07", "06:09"], ["Bytom", "06:27", "06:28"], ["Chorzów Batory", "06:40", "06:41"], ["Katowice Załęże", "06:44", "06:44"], ["Katowice", "06:48", null]];
const SHORT = [["Lubliniec", null, "05:38"], ["Tarnowskie Góry", "06:07", "06:09"], ["Bytom", "06:27", "06:28"], ["Chorzów Batory", "06:40", null]];
const WEEKEND = FULL.map(s => [s[0], s[1] && K.ymdAdd("2026-01-01", 0) && shift(s[1], 15), s[2] && shift(s[2], 15)]);
const SPRING = FULL.map(s => [s[0], s[1] && shift(s[1], 16), s[2] && shift(s[2], 16)]);
function shift(hm, n) { const [h, m] = hm.split(":").map(Number), x = h * 60 + m + n; return String(Math.floor(x / 60)).padStart(2, "0") + ":" + String(x % 60).padStart(2, "0"); }

const HOL = ["2026-12-24", "2026-12-25", "2027-01-01", "2027-01-06"];
const A = { orderId: 339021089, carrier: "KS", cat: "Os", name: "S8", stations: FULL,
  dates: R("2026-12-14", "2027-01-15", W).filter(not(HOL)).concat(R("2027-02-03", "2027-03-12", W)) };
const B = { orderId: 990651805, carrier: "KS", cat: "Os", name: "S8", stations: SHORT, dates: R("2027-01-18", "2027-02-02", W) };
const C = { orderId: 349008832, carrier: "KS", cat: "Os", name: "S8", stations: WEEKEND, dates: R("2026-12-19", "2027-03-13", WE).concat(HOL).filter(d => d <= "2027-03-13") };
const D = { orderId: 190911490, carrier: "KS", cat: "Os", name: "S8", stations: SPRING, dates: K.dateRange("2027-03-14", "2027-04-12") };

// ---------- święta ----------
t("święta 2027: Wielkanoc 28.03, Boże Ciało 27.05, Wigilia 24.12", K.isHoliday("2027-03-28") && K.isHoliday("2027-03-29") && K.isHoliday("2027-05-27") && K.isHoliday("2026-12-24") && !K.isHoliday("2027-01-18"));
t("typ dnia: pn 18.01 = W, sb 16.01 = H, śr 6.01 = H", K.dayType("2027-01-18") === "W" && K.dayType("2027-01-16") === "H" && K.dayType("2027-01-06") === "H");

// ---------- legenda ----------
t("legenda PLK jak w rozkładzie (wariant A)", K.legendPlk(A.dates) === "14 XII–15 I 1–5 / 24–25 XII, 1 I, 6 I; 3 II–12 III 1–5", K.legendPlk(A.dates));
t("legenda po polsku (wariant A)", K.legendPl(A.dates) === "pn–pt 14.12–15.01 i 3.02–12.03, bez 24–25.12, 1.01, 6.01", K.legendPl(A.dates));
t("legenda: ferie (wariant B)", K.legendPl(B.dates) === "pn–pt 18.01–2.02", K.legendPl(B.dates));
t("legenda: weekendy + święta w środku tygodnia osobno (wariant C)", K.legendPl(C.dates) === "sb, nd 19.12–13.03 oraz 24–25.12, 1.01, 6.01", K.legendPl(C.dates));
t("legenda PLK: weekendy + święta (wariant C)", K.legendPlk(C.dates) === "19 XII–13 III 6,7 oraz 24–25 XII, 1 I, 6 I", K.legendPlk(C.dates));
t("legenda: codziennie (wariant D)", K.legendPl(D.dates) === "codziennie 14.03–12.04", K.legendPl(D.dates));

// ---------- warianty ----------
const V = K.variantsOf([A, B, C, D]);
t("4 warianty, podstawowy = A (najwięcej dni)", V.length === 4 && V[0].orders[0] === 339021089, V.map(v => v.orders + ":" + v.days.length).join(" "));
t("to samo zamówienie w 2 zapytaniach (różne dni) → 1 wariant", K.variantsOf([A, Object.assign({}, A, { dates: ["2027-04-01"] })]).length === 1);

// ---------- porównanie ----------
const cB = K.compare(V[0], V.find(v => v.orders[0] === 990651805));
t("B wobec A: skrócony, kończy w Chorzowie Batorym, bez fałszywej zmiany godziny", cB.kinds.join() === "short" && cB.info.endsAt === "Chorzów Batory", JSON.stringify(cB));
const cD = K.compare(V[0], V.find(v => v.orders[0] === 190911490));
t("D wobec A: inna godzina +16 min", cD.kinds.join() === "time" && cD.info.shift === 16, JSON.stringify(cD));

// ---------- odchylenia ----------
const dev = K.deviations(V);
const short = dev.find(x => x.kinds.indexOf("short") >= 0);
t("odchylenie: 18.01–2.02 skrócony do Chorzowa Batorego (dni robocze)", short && short.from === "2027-01-18" && short.to === "2027-02-02" && short.info.endsAt === "Chorzów Batory" && short.type === "W", JSON.stringify(short));
const spring = dev.find(x => x.type === "W" && x.kinds.indexOf("time") >= 0);
t("odchylenie: od 15.03 w dni robocze inna godzina (+16 min, wariant D)", spring && spring.from === "2027-03-15" && spring.info.shift === 16, JSON.stringify(spring));
t("święta (24–25.12, 1.01, 6.01) to dni typu H — nie są „nie kursuje” w dni robocze", !dev.some(x => x.type === "W" && x.kinds[0] === "none"), JSON.stringify(dev.filter(x => x.kinds[0] === "none")));
const gap = K.deviations(K.variantsOf([{ orderId: 1, carrier: "KS", stations: FULL, dates: R("2027-01-04", "2027-01-29", W).filter(not(["2027-01-20", "2027-01-21"])) }]));
t("luka w dni robocze bez zastępstwa → „nie kursuje” 20–21.01", gap.length === 1 && gap[0].kinds[0] === "none" && gap[0].legend === "20–21.01", JSON.stringify(gap));
t("koniec danych PLK to nie odchylenie", !dev.some(x => x.from > "2027-04-12"));

// ---------- Twój odcinek (kursowanie.js) ----------
const START = "2026-12-14", END = "2027-04-12";
const mk = orders => ({ range: [START, END], holidays: K.dateRange(START, END).filter(d => K.isHoliday(d) && K.wday(d) <= 5), variants: K.variantsOf(orders).map(v => ({ id: v.id, sid: v.sid || 2027, st: v.stations, dm: TC.packDays(v.days, START) })) });
const F = mk([A, B, C, D]), seg = (f, from, to, dep, x) => TC.periods(f, Object.assign({ from, to, dep }, x)), txt = l => l.map(TC.textPl).join(" | ");
t("maska dni tam i z powrotem", TC.unpackDays(TC.packDays(A.dates, START), START).join() === A.dates.join());
const kat = seg(F, "Tarnowskie Góry", "Katowice", "06:09"), bat = seg(F, "tarnowskie gory", "Chorzów Batory", "6:09");
t("TG → Katowice 6:09: święta 6:24, ferie do Chorzowa Batorego, od 15.03 6:25", txt(kat) === "24–25.12: odjazd 06:24 zamiast 06:09 | 1.01: odjazd 06:24 zamiast 06:09 | 6.01: odjazd 06:24 zamiast 06:09 | 18.01–2.02: kończy bieg na stacji Chorzów Batory | od 15.03: odjazd 06:25 zamiast 06:09", txt(kat));
t("TG → Chorzów Batory: ferie bez ostrzeżenia, reszta tak", bat.length === 4 && !bat.some(p => p.kind === "short"), txt(bat));
t("weekendowy 6:24: ferie ani święta w tygodniu nie dotyczą; od 14.03 +1 min = bez ostrzeżenia", seg(F, "Tarnowskie Góry", "Katowice", "06:24").length === 0, txt(seg(F, "Tarnowskie Góry", "Katowice", "06:24")));
t("tylko wtorki pasażera: w święta zostaje samo „od 16.03” i ferie", txt(seg(F, "Tarnowskie Góry", "Katowice", "06:09", { days: [2] })) === "19.01–2.02: kończy bieg na stacji Chorzów Batory | 16.03–6.04: odjazd 06:25 zamiast 06:09", txt(seg(F, "Tarnowskie Góry", "Katowice", "06:09", { days: [2] })));
const work = R("2027-01-04", "2027-02-26", W), hole = ["2027-01-20", "2027-01-21"], mv = n => FULL.map(s => [s[0], s[1] && shift(s[1], n), s[2] && shift(s[2], n)]);
const two = st => mk([{ orderId: 1, carrier: "KS", stations: FULL, dates: work.filter(not(hole)) }].concat(st ? [{ orderId: 2, carrier: "KS", stations: st, dates: hole }] : []));
const one = st => txt(seg(two(st), "Bytom", "Katowice", "06:28"));
t("brak kursu 20–21.01", one(null) === "20–21.01: nie kursuje", one(null));
t("+4 min bez ostrzeżenia, +5 z ostrzeżeniem", one(mv(4)) === "" && one(mv(5)) === "20–21.01: odjazd 06:33 zamiast 06:28", one(mv(4)) + one(mv(5)));
t("1 min wcześniej = ostrzeżenie", one(mv(-1)) === "20–21.01: odjazd 06:27 zamiast 06:28 (wcześniej!)", one(mv(-1)));
t("zmiana tylko przed Twoją stacją nie dotyczy", one([["Lubliniec", null, "05:20"]].concat(FULL.slice(1))) === "", one([["Lubliniec", null, "05:20"]].concat(FULL.slice(1))));
t("ten sam odjazd, przyjazd później o 10 min", one(FULL.slice(0, 5).concat([["Katowice", "06:58", null]])) === "20–21.01: przyjazd 06:58 zamiast 06:48");
t("zaczyna bieg za Twoją stacją", one(FULL.slice(3)) === "20–21.01: zaczyna bieg dopiero na stacji Chorzów Batory (06:41)", one(FULL.slice(3)));
t("omija Twoją stację", one(FULL.filter(s => s[0] !== "Bytom")) === "20–21.01: nie zatrzymuje się na stacji Bytom", one(FULL.filter(s => s[0] !== "Bytom")));
t("kurs 3 h później pod tym samym numerem to inny pociąg → nie kursuje", one(mv(180)) === "20–21.01: nie kursuje", one(mv(180)));
t("kierunek odwrotny → bez ostrzeżeń", seg(F, "Katowice", "Bytom", "06:48").length === 0);
t("zapisana godzina wyjątkowa → porównanie ze zwykłym kursem", txt(seg(two(mv(6)), "Bytom", "Katowice", "06:34")) === "20–21.01: odjazd 06:34 zamiast 06:28");
const fer = kat.find(p => p.kind === "short");
t("w aplikacji od 14 dni wcześniej do końca okresu", !TC.visible([fer], "2027-01-03").length && TC.visible([fer], "2027-01-04").length === 1 && TC.visible([fer], "2027-02-02").length === 1 && !TC.visible([fer], "2027-02-03").length);
t("powiadomienia: 7 dni i 1 dzień wcześniej, bez powtórek", TC.pushStage(fer, "2027-01-10") === null && TC.pushStage(fer, "2027-01-11") === "week" && TC.pushStage(fer, "2027-01-12", "week") === null && TC.pushStage(fer, "2027-01-17", "week") === "day" && TC.pushStage(fer, "2027-01-18", "day") === null);
t("późna korekta PLK: od razu; już trwająca: tylko w aplikacji", TC.pushStage(fer, "2027-01-15") === "week" && TC.pushStage(fer, "2027-01-18") === "day" && TC.pushStage(fer, "2027-01-19") === null);

const me = { from: "Tarnowskie Góry", dep: "06:09" }, dd = d => { const x = TC.day(F, me, d); return [x.kind, x.here, x.run && x.run.from + " " + x.run.dep + " → " + x.run.to + " " + x.run.arr, x.mine].join("|"); };
t("bez celu = do stacji końcowej, te same zmiany", txt(TC.periods(F, me)) === txt(kat), txt(TC.periods(F, me)));
t("zdania na karcie", TC.sentencePl(fer) === "Od 18.01 do 2.02 (pn–pt) ten pociąg dojedzie tylko do stacji Chorzów Batory." && TC.sentencePl(kat[2]) === "W środę 6.01 ten pociąg odjedzie o 6:24, nie o 6:09." && TC.sentencePl(kat[0]) === "Od 24.12 do 25.12 ten pociąg odjedzie o 6:24, nie o 6:09.", TC.sentencePl(fer) + TC.sentencePl(kat[2]));
t("okres ma całą trasę z godzinami", fer.run.from === "Lubliniec" && fer.run.dep === "05:38" && fer.run.to === "Chorzów Batory" && fer.run.arr === "06:40");
t("kalendarz: zwykły dzień, ferie, sobota, poza danymi", dd("2027-01-11") === "ok|06:09|Lubliniec 05:38 → Katowice 06:48|true" && dd("2027-01-18") === "short|06:09|Lubliniec 05:38 → Chorzów Batory 06:40|true" && dd("2027-01-23") === "time|06:24|Lubliniec 05:53 → Katowice 07:03|false" && TC.day(F, me, "2027-06-01").kind === "nodata", dd("2027-01-18") + dd("2027-01-23"));
t("kalendarz: dzień bez kursu", TC.day(two(null), { from: "Bytom", dep: "06:28" }, "2027-01-20").kind === "none");

const BUS = FULL.map(s => s.slice()); BUS[3][3] = 2; BUS[4][3] = 3; BUS[5][3] = 1;   // PLK 15.03.2027: od Chorzowa Batorego peron „BUS”
t("autobus zastępczy na odcinku = ostrzeżenie, choć godziny te same", one(BUS) === "20–21.01: autobus zastępczy Chorzów Batory – Katowice", one(BUS));
t("autobus za Twoją stacją docelową nie dotyczy", txt(seg(two(BUS), "Bytom", "Chorzów Batory", "06:28")) === "");
t("warianty z autobusem i bez to nie to samo", K.variantsOf([A, Object.assign({}, A, { orderId: 5, stations: BUS })]).length === 2);
const late = BUS.map(s => [s[0], s[1] && shift(s[1], 16), s[2] && shift(s[2], 16), s[3]]), pb = seg(mk([A, Object.assign({}, D, { stations: late })]), "Tarnowskie Góry", "Katowice", "06:09").pop();
t("od 15.03: inna godzina i autobus w jednym zdaniu", TC.sentencePl(pb) === "Od 15.03 ten pociąg odjedzie o 6:25, nie o 6:09. Uwaga: na odcinku Chorzów Batory – Katowice autobus zastępczy." && pb.run.bus.from === "Chorzów Batory", TC.sentencePl(pb));

console.log(fail ? `\n${fail} błędów, ${ok} OK` : `\n${ok}/${ok} testów OK`);
process.exit(fail ? 1 : 0);
