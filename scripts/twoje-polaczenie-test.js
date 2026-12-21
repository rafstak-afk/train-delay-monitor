// Testy wyboru „⭐ Twoje połączenie” (TODO 202): node scripts/twoje-polaczenie-test.js
global.window = {};
const TP = require("../twoje-polaczenie.js");
let ok = 0, bad = 0;
function eq(name, a, b) { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { bad++; console.log("✗ " + name + ": " + JSON.stringify(a) + " ≠ " + JSON.stringify(b)); } }
const today = "2026-12-20";
const J = (date, b, a, dep, arr) => ({ date, boardStation: b, alightStation: a, plannedDeparture: date + "T" + dep + ":00", plannedArrival: date + "T" + arr + ":00" });
// dojazdy: rano TG → Chorzów Batory → Katowice (2 odcinki), po południu Katowice → TG
const journal = [];
["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"].forEach(d => {
  journal.push(J(d, "Tarnowskie Góry", "Chorzów Batory", "06:09", "06:30"), J(d, "Chorzów Batory", "Katowice", "06:38", "06:48"));
  journal.push(J(d, "Katowice", "Tarnowskie Góry", "15:20", "16:05"));
});
journal.push(J("2026-12-19", "Katowice", "Kraków Główny", "10:00", "11:00"));
journal.push(J("2026-08-01", "Gliwice", "Zabrze", "10:00", "10:10"), J("2026-08-02", "Gliwice", "Zabrze", "10:00", "10:10"), J("2026-08-03", "Gliwice", "Zabrze", "10:00", "10:10"));  // > 90 dni — pomijane
const data = { journal, freq: [], pinned: [], guards: [] };

let r = TP._pick(data, { today, now: 5 * 60 + 40 });
eq("rano: tam", [r.from, r.to], ["Tarnowskie Góry", "Katowice"]);
eq("rano: zwykle", r.typical, 6 * 60 + 9);
eq("rano: powrót", [r.back.from, r.back.to, r.back.typical], ["Katowice", "Tarnowskie Góry", 15 * 60 + 20]);
eq("przesiadka sklejona (nie ma TG → Chorzów)", Object.keys(TP._collect(data, { today })).filter(k => k.indexOf("chorzow") >= 0), []);

r = TP._pick(data, { today, now: 14 * 60 });
eq("po południu: z powrotem", [r.from, r.to], ["Katowice", "Tarnowskie Góry"]);
r = TP._pick(data, { today, now: 15 * 60 + 40 });
eq("20 min po zwykłej godzinie dalej powrót", [r.from, r.to], ["Katowice", "Tarnowskie Góry"]);
r = TP._pick(data, { today, now: 22 * 60 });
eq("wieczorem: jutro rano tam", [r.from, r.to], ["Tarnowskie Góry", "Katowice"]);

eq("za mało danych → brak karty", TP._pick({ journal: [J("2026-12-19", "Katowice", "Kraków Główny", "10:00", "11:00")] }, { today, now: 600 }), null);

// sam planer: ×N wyszukań + ☆ zapisana trasa, id stacji przechodzą dalej
const p = TP._pick({ freq: [{ n: 3, q: { from: "Bytom", to: "Gliwice" }, times: ["07:10", "07:05", "07:15"], fromId: "11", toId: "22" }],
  pinned: [{ q: { from: "Gliwice", to: "Bytom", time: "16:00" }, fromId: "22", toId: "11" }] }, { today, now: 6 * 60 });
eq("planer: kierunek rano", [p.from, p.to, p.fromId, p.toId, p.typical], ["Bytom", "Gliwice", "11", "22", 7 * 60 + 10]);
eq("planer: powrót z ☆", [p.back.from, p.back.typical], ["Gliwice", 16 * 60]);

// znane tylko „tam” → powrót = odwrotność bez godziny
const one = TP._pick({ pinned: [{ q: { from: "Zabrze", to: "Katowice", time: "08:00" } }] }, { today, now: 20 * 60 });
eq("tylko tam: powrót odwrotny", [one.from, one.back.from, one.back.to, one.back.typical], ["Zabrze", "Katowice", "Zabrze", null]);

// ===== Ulubione (☆ zapisane trasy planera) =====
const pinTG = { q: { from: "Katowice", to: "Tarnowskie Góry", via: [] } }, pinBG = { q: { from: "Bytom", to: "Gliwice", via: [] } };
let ch = TP._choose({ journal, pinned: [pinBG] }, null, { today, now: 5 * 60 + 40 });
eq("ulubiona bez danych wygrywa z automatem", [ch.cur.from, ch.cur.to], ["Bytom", "Gliwice"]);
eq("automat dalej znany (chip)", [ch.auto.from, ch.auto.to], ["Tarnowskie Góry", "Katowice"]);
ch = TP._choose({ journal, pinned: [pinBG, pinTG] }, null, { today, now: 5 * 60 + 40 });
eq("z kilku ulubionych — ta, której godzina najbliżej, w dobrym kierunku", [ch.cur.from, ch.cur.to, ch.favs.length], ["Tarnowskie Góry", "Katowice", 2]);
ch = TP._choose({ journal, pinned: [pinBG, pinTG] }, "bytom|gliwice", { today, now: 5 * 60 + 40 });
eq("wybrana ręcznie (chip)", ch.cur.from, "Bytom");
ch = TP._choose({ journal, pinned: [pinTG, { q: { from: "Tarnowskie Góry", to: "Katowice" } }] }, null, { today, now: 14 * 60 });
eq("ta sama para w obie strony = jedna ulubiona", [ch.favs.length, ch.cur.from], [1, "Katowice"]);
eq("trasa „przez” nie jest ulubioną parą", TP._choose({ pinned: [{ q: { from: "A", to: "B", via: ["C"] } }] }, null, { today, now: 600 }).favs.length, 0);
eq("brak danych i ulubionych → nic", TP._choose({}, null, { today, now: 600 }).cur, null);
eq("podpowiedzi: najczęstsza pierwsza", TP._candidates({ journal }, { today, now: 600 }).map(c => c.k)[0], "katowice|tarnowskie gory");

// ===== Wieczorem: kierunek na jutro rano → jutrzejsze odjazdy =====
r = TP._pick(data, { today, now: 22 * 60 + 5 });
let w = TP._when(r, 22 * 60 + 5, false);
eq("22:05: tam (jutro rano), szukamy jutro od 05:39", [r.from, w.next, w.time], ["Tarnowskie Góry", true, "05:39"]);
w = TP._when(r.back, 22 * 60 + 5, true);
eq("22:05: ⇄ powrót — od teraz, dziś", [w.next, w.time], [false, "22:03"]);
r = TP._pick(data, { today, now: 5 * 60 + 40 });
eq("05:40: dziś od teraz", TP._when(r, 5 * 60 + 40, false).next, false);
r = TP._pick(data, { today, now: 14 * 60 });
eq("14:00: powrót dziś", TP._when(r, 14 * 60, false).next, false);
eq("bez zwykłej godziny — od teraz", TP._when({ typical: null, delta: Infinity }, 23 * 60, false).next, false);

eq("rano po zwykłej godzinie — dziś, nie jutro", TP._when({ typical: 377, delta: 1440 + 377 - 604 }, 604, false).next, false);
// TODO 300: bezpośrednie autobusy na karcie
const N = { names: ["A", "B", "C"], stops: [[0], [1], [2], [0]], lines: [["48", 3, "C"]], pats: [[0, [0, 1, 2], [0, 0, 5, 6, 12, 12]], [0, [2, 1, 0], [0, 0, 6, 6, 12, 12]], [0, [0, 1, 3, 2], [0, 0, 5, 5, 9, 9, 14, 14]]], trips: [[0, 700, "t2"], [0, 600, "t1"], [1, 610, "back"], [2, 650, "loop"]] };
eq("autobusy: kierunek i kolejność", TP._busDeps(N, "a", "C").map(x => x.tid), ["t1", "loop", "t2"]);
eq("autobusy: godziny z rozkładu", TP._busDeps(N, "A", "B").filter(x => x.tid === "t1").map(x => [x.m, x.a]), [[600, 605]]);
eq("autobusy: pętla — ostatnie wsiadanie przed celem", TP._busDeps(N, "A", "C").filter(x => x.tid === "loop").map(x => x.m), [659]);
eq("autobusy: brak linii", TP._busDeps(N, "A", "Z"), []);

console.log((bad ? "BŁĘDY: " + bad + ", " : "") + "OK: " + ok + " testów „Twoje połączenie”");
process.exit(bad ? 1 : 0);
