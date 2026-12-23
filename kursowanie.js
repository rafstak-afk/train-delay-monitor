// TODO 163: „czy zmiana kursowania dotyczy MOJEGO odcinka” — wspólna logika dla aplikacji i serwera (powiadomienia), bez sieci.
// Dane: plik pociągu t/<numer>.json z tools/kalendarz/build.mjs (warianty z trasą, godzinami i maską dni).
//   periods(file, { from, to, dep, days, names }) → okresy, w które kurs na odcinku from → to jest inny niż zwykle
//   visible(list, today)      → do pokazania w aplikacji (od 14 dni wcześniej)
//   pushStage(p, today, sent) → "week" / "day" / null: co wysłać dziś o 5:00 (sent = już wysłany etap)
//   day(file, o, data)       → jak pociąg jedzie w wybranym dniu: cała trasa z godzinami (kalendarz na karcie)
//   sentencePl(p)             → „Od 18.01 do 2.02 (pn–pt) ten pociąg dojedzie tylko do stacji Chorzów Batory.”
//   bez „to” w opcjach odcinek sięga do stacji końcowej zwykłego kursu (Moje pociągi nie znają celu podróży)
//   textPl(p)                 → „18.01–2.02: kończy bieg na stacji Chorzów Batory”
// Progi (decyzja autora 8.12): inna godzina od 5 min, wcześniejszy odjazd od 1 min. Testy: node scripts/kalendarz-test.mjs
(function (root) {
  "use strict";
  var LATER = 5, EARLIER = 1, SHOW_DAYS = 14, OTHER_TRAIN = 120;   // ponad 2 h różnicy = inny pociąg pod tym samym numerem
  var MIN_DAYS = 5;                                                // zapisana godzina wyznacza „zwykły” kurs, gdy jeździ co najmniej tyle dni

  function norm(s) { return String(s == null ? "" : s).toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function hm(t) { var m = /^(\d{1,2}):(\d{2})/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; }
  function add(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
  function diffDays(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
  function wday(d) { return new Date(d + "T12:00:00Z").getUTCDay() || 7; }
  function delta(a, b) { if (a == null || b == null) return 0; var x = b - a; return x > 720 ? x - 1440 : x < -720 ? x + 1440 : x; }   // także przez północ

  // maska dni: 4 dni na znak szesnastkowy, od pierwszego dnia zakresu
  function packDays(days, start) {
    var bits = []; days.forEach(function (d) { var i = diffDays(start, d); if (i >= 0) bits[i] = 1; });
    var out = ""; for (var i = 0; i < bits.length; i += 4) out += ((bits[i] ? 8 : 0) + (bits[i + 1] ? 4 : 0) + (bits[i + 2] ? 2 : 0) + (bits[i + 3] ? 1 : 0)).toString(16);
    return out;
  }
  function unpackDays(mask, start) {
    var out = []; for (var i = 0; i < (mask || "").length; i++) { var v = parseInt(mask[i], 16); for (var b = 0; b < 4; b++) if (v & (8 >> b)) out.push(add(start, i * 4 + b)); }
    return out;
  }

  function analyse(file, o) {
    if (!file || !file.variants || !file.range) return null;
    var names = o.names || {}, hol = {}, nm = function (id) { return names[id] || String(id); };
    (file.holidays || []).forEach(function (d) { hol[d] = 1; });
    var same = function (id, q) { return String(id) === String(q) || norm(nm(id)) === norm(q); };
    var idx = function (st, q, from) { for (var i = from || 0; i < st.length; i++) if (same(st[i][0], q)) return i; return -1; };
    var V = file.variants.map(function (v) {
      var i = idx(v.st, o.from), j = o.to == null ? (i < 0 ? -1 : v.st.length - 1) : i < 0 ? idx(v.st, o.to) : idx(v.st, o.to, i + 1), days = unpackDays(v.dm, file.range[0]), set = {};
      days.forEach(function (d) { set[d] = 1; });
      return { st: v.st, sid: v.sid, i: i, j: j, days: days, set: set, plain: days.filter(function (d) { return !hol[d]; }),
        dep: i < 0 ? null : v.st[i][2] || v.st[i][1], arr: j < 0 ? null : v.st[j][1] || v.st[j][2] };
    });

    // zwykły kurs: zapisana godzina odjazdu, a gdy jej już nie ma (albo jeździ wyjątkowo) — wariant z największą liczbą dni
    var full = V.filter(function (v) { return v.i >= 0 && v.j > v.i && v.days.length; }).sort(function (a, b) { return b.plain.length - a.plain.length; });
    var usual = full.filter(function (v) { return o.dep && hm(v.dep) === hm(o.dep) && v.plain.length >= MIN_DAYS; })[0];
    if (!usual) usual = full.filter(function (v) { return !o.dep || Math.abs(delta(hm(o.dep), hm(v.dep))) <= OTHER_TRAIN; })[0];
    if (!usual) return null;
    if (o.to == null) return analyse(file, Object.assign({}, o, { to: usual.st[usual.st.length - 1][0] }));
    var seg = usual.st.slice(usual.i, usual.j + 1).map(function (s) { return s[0]; });
    var want = {}; (o.days && o.days.length ? o.days : (usual.plain.length ? usual.plain : usual.days).map(wday)).forEach(function (w) { want[w] = 1; });

    // tylko ten sam rozkład roczny i warianty z odcinka; poza pierwszym i ostatnim kursem brak danych PLK ≠ „nie kursuje”
    var rel = V.filter(function (v) { return v.sid === usual.sid && (v.i >= 0 || v.j >= 0) && (v.i < 0 || Math.abs(delta(hm(usual.dep), hm(v.dep))) <= OTHER_TRAIN) && (v.i >= 0 || Math.abs(delta(hm(usual.arr), hm(v.arr))) <= OTHER_TRAIN); });
    var known = [].concat.apply([], rel.map(function (v) { return v.days; })).sort(), last = known[known.length - 1];

    // autobus zastępczy na odcinku (PLK: peron „BUS”): od której do której stacji
    function busOf(v, i, j) {
      var a = -1, z = -1; for (var k = i; k < j; k++) if ((v.st[k][3] & 2) || (v.st[k + 1][3] & 1)) { if (a < 0) a = k; z = k + 1; }
      return a < 0 ? null : { from: nm(v.st[a][0]), arr: v.st[a][1], dep: v.st[a][2], to: nm(v.st[z][0]), end: v.st[z][1] || v.st[z][2] };
    }
    var usualBus = busOf(usual, usual.i, usual.j);
    function look(v) {
      if (v.i >= 0 && v.j > v.i) {
        var dd = delta(hm(usual.dep), hm(v.dep)), da = delta(hm(usual.arr), hm(v.arr));
        var bus = usualBus ? null : busOf(v, v.i, v.j), same = dd > -EARLIER && dd < LATER && da < LATER;
        return same && !bus ? { rank: 0 } : { rank: bus ? 1.5 : 1, kind: bus ? "bus" : "time", bus: bus, dep: v.dep, arr: v.arr, was: usual.dep, wasArr: usual.arr, dd: dd, da: da };
      }
      var first = v.st[0][0], end = v.st[v.st.length - 1][0];
      if (v.i >= 0) return seg.indexOf(end) > 0 ? { rank: 2, kind: "short", at: nm(end), dep: v.dep, was: usual.dep, dd: delta(hm(usual.dep), hm(v.dep)) } : { rank: 3, kind: "skipTo", at: nm(seg[seg.length - 1]), dep: v.dep };
      return seg.indexOf(first) > 0 ? { rank: 2, kind: "start", at: nm(first), dep: v.st[0][2] } : { rank: 3, kind: "skipFrom", at: nm(seg[0]) };
    }
    function bestOn(d) {
      var best = { rank: 4, kind: "none" };
      rel.forEach(function (v) {
        if (!v.set[d]) return;
        var x = look(v), a = v.st[0], z = v.st[v.st.length - 1];
        if (x.rank < best.rank || (x.rank === best.rank && x.rank < 2 && Math.abs(x.dd) < Math.abs(best.dd))) best = Object.assign(x, { here: v.dep, run: { from: nm(a[0]), dep: a[2] || a[1], to: nm(z[0]), arr: z[1] || z[2], bus: busOf(v, 0, v.st.length - 1) } });
      });
      return best;
    }
    return { want: want, first: known[0], last: last, bestOn: bestOn };
  }

  // jeden dzień: kind „ok” (jak zwykle), „none” (nie kursuje), „nodata” (poza danymi PLK) albo rodzaj zmiany; mine = dzień, w który zwykle jeździsz
  function day(file, o, d) {
    var A = analyse(file, o); if (!A || d < A.first || d > A.last) return { kind: "nodata" };
    var b = A.bestOn(d); return Object.assign({}, b, { kind: b.rank ? b.kind : "ok", mine: !!A.want[wday(d)] });
  }

  function periods(file, o) {
    var A = analyse(file, o); if (!A) return [];
    var want = A.want, last = A.last, out = [], cur = null;
    for (var d = A.first; d <= last; d = add(d, 1)) {
      if (!want[wday(d)]) continue;
      var best = A.bestOn(d);
      if (!best.rank) { cur = null; continue; }
      var sig = [best.kind, best.at, best.dep, best.arr].join("|");
      if (cur && cur.sig === sig) { cur.dates.push(d); cur.to = d; } else { cur = Object.assign({ sig: sig, from: d, to: d, dates: [d] }, best); out.push(cur); }
    }
    // zmiana trwająca do końca danych = „od …”, bez daty końcowej
    if (cur) { var more = false; for (var e = add(cur.to, 1); e <= last; e = add(e, 1)) if (want[wday(e)]) more = true; cur.open = !more && cur.dates.length >= MIN_DAYS; }
    out.forEach(function (p) { delete p.rank; });
    return out;
  }

  function visible(list, today) { return list.filter(function (p) { return (p.open || p.to >= today) && diffDays(today, p.from) <= SHOW_DAYS; }); }
  function pushStage(p, today, sent) {
    var n = diffDays(today, p.from);
    if (n < 0 || sent === "day") return null;          // już trwa — tylko w aplikacji
    if (n <= 1) return "day";
    return n <= 7 && !sent ? "week" : null;            // korekta PLK wykryta później niż 7 dni wcześniej też dochodzi od razu
  }
  function dm(d) { return +d.slice(8) + "." + d.slice(5, 7); }
  function when(p) { return p.open ? "od " + dm(p.from) : p.from === p.to ? dm(p.from) : (p.from.slice(0, 7) === p.to.slice(0, 7) ? +p.from.slice(8) : dm(p.from)) + "–" + dm(p.to); }
  function moved(p) { return p.dd <= -EARLIER || p.dd >= LATER; }
  function textPl(p) {
    var w = when(p) + ": ";
    if (p.kind === "none") return w + "nie kursuje";
    if (p.kind === "bus") return w + "autobus zastępczy " + p.bus.from + " – " + p.bus.to + (p.dd <= -EARLIER || p.dd >= LATER ? ", odjazd " + p.dep + " zamiast " + p.was : "");
    if (p.kind === "short") return w + (moved(p) ? "odjazd " + p.dep + " zamiast " + p.was + ", " : "") + "kończy bieg na stacji " + p.at;
    if (p.kind === "start") return w + "zaczyna bieg dopiero na stacji " + p.at + " (" + p.dep + ")";
    if (p.kind === "skipTo" || p.kind === "skipFrom") return w + "nie zatrzymuje się na stacji " + p.at;
    if (p.dd <= -EARLIER || p.dd >= LATER) return w + "odjazd " + p.dep + " zamiast " + p.was + (p.dd < 0 ? " (wcześniej!)" : "");
    return w + "przyjazd " + p.arr + " zamiast " + p.wasArr;
  }

  // teksty w 6 językach — tu, bo tych samych używa aplikacja i serwer (powiadomienia)
  // on = dni tygodnia „w czwartek”; time/arr/short/start/skip/bus = co się zmienia; {d} data, {n} nowa, {o} zwykła godzina, {s} stacja
  var STR = {
    pl: { on: ["W poniedziałek", "We wtorek", "W środę", "W czwartek", "W piątek", "W sobotę", "W niedzielę"], from: "Od {d}", range: "Od {a} do {b}", work: " (pn–pt)", train: " ten pociąg ", none: "nie kursuje.", bus: "Uwaga: na odcinku {a} – {b} autobus zastępczy.", busTime: "odjedzie o {n}, nie o {o}. ", busOther: "jedzie inaczej. ", time: "odjedzie o {n}, nie o {o}.", timeAnd: "odjedzie o {n}, nie o {o}, i ", arr: "dojedzie o {n}, nie o {o}.", short: "dojedzie tylko do stacji {s}.", start: "pojedzie dopiero od stacji {s}.", skip: "nie zatrzyma się na stacji {s}." },
    cs: { on: ["V pondělí", "V úterý", "Ve středu", "Ve čtvrtek", "V pátek", "V sobotu", "V neděli"], from: "Od {d}", range: "Od {a} do {b}", work: " (po–pá)", train: " tento vlak ", none: "nejede.", bus: "Pozor: v úseku {a} – {b} náhradní autobus.", busTime: "odjede v {n}, ne v {o}. ", busOther: "jede jinak. ", time: "odjede v {n}, ne v {o}.", timeAnd: "odjede v {n}, ne v {o}, a ", arr: "přijede v {n}, ne v {o}.", short: "pojede jen do stanice {s}.", start: "pojede až ze stanice {s}.", skip: "nezastaví ve stanici {s}." },
    de: { on: ["Am Montag", "Am Dienstag", "Am Mittwoch", "Am Donnerstag", "Am Freitag", "Am Samstag", "Am Sonntag"], from: "Ab dem {d}", range: "Vom {a} bis {b}", work: " (Mo–Fr)", train: " gilt für diesen Zug: ", none: "Er fällt aus.", bus: "Achtung: zwischen {a} und {b} Ersatzbus.", busTime: "Abfahrt {n} statt {o}. ", busOther: "Er fährt anders. ", time: "Abfahrt {n} statt {o}.", timeAnd: "Abfahrt {n} statt {o}; ", arr: "Ankunft {n} statt {o}.", short: "Er fährt nur bis {s}.", start: "Er fährt erst ab {s}.", skip: "Er hält nicht in {s}." },
    en: { on: ["On Monday", "On Tuesday", "On Wednesday", "On Thursday", "On Friday", "On Saturday", "On Sunday"], from: "From {d}", range: "From {a} to {b}", work: " (Mon–Fri)", train: " this train ", none: "does not run.", bus: "Note: replacement bus between {a} and {b}.", busTime: "leaves at {n}, not {o}. ", busOther: "runs differently. ", time: "leaves at {n}, not {o}.", timeAnd: "leaves at {n}, not {o}, and ", arr: "arrives at {n}, not {o}.", short: "only goes as far as {s}.", start: "only starts from {s}.", skip: "does not stop at {s}." },
    es: { on: ["El lunes", "El martes", "El miércoles", "El jueves", "El viernes", "El sábado", "El domingo"], from: "Desde el {d}", range: "Del {a} al {b}", work: " (lun–vie)", train: " este tren ", none: "no circula.", bus: "Atención: autobús sustitutivo entre {a} y {b}.", busTime: "sale a las {n}, no a las {o}. ", busOther: "circula de otra forma. ", time: "sale a las {n}, no a las {o}.", timeAnd: "sale a las {n}, no a las {o}, y ", arr: "llega a las {n}, no a las {o}.", short: "solo llega hasta {s}.", start: "sale solo desde {s}.", skip: "no para en {s}." },
    uk: { on: ["У понеділок", "У вівторок", "У середу", "У четвер", "У п’ятницю", "У суботу", "У неділю"], from: "З {d}", range: "З {a} до {b}", work: " (пн–пт)", train: " цей поїзд ", none: "не курсує.", bus: "Увага: на ділянці {a} – {b} замінний автобус.", busTime: "вирушить о {n}, а не о {o}. ", busOther: "курсує інакше. ", time: "вирушить о {n}, а не о {o}.", timeAnd: "вирушить о {n}, а не о {o}, і ", arr: "прибуде о {n}, а не о {o}.", short: "їде лише до станції {s}.", start: "вирушає лише зі станції {s}.", skip: "не зупиняється на станції {s}." }
  };
  function h(t) { return String(t || "").replace(/^0/, ""); }
  function fill(t, o) { return t.replace(/\{(\w)\}/g, function (m, k) { return o[k]; }); }
  function sentence(p, lang) {
    var T = STR[lang] || STR.pl;
    var work = p.dates.every(function (d) { return wday(d) <= 5; }) && diffDays(p.from, p.to) >= 7;
    var w = (p.open ? fill(T.from, { d: dm(p.from) }) : p.from === p.to ? T.on[wday(p.from) - 1] + " " + dm(p.from) : fill(T.range, { a: dm(p.from), b: dm(p.to) }) + (work ? T.work : "")) + T.train;
    var t = { n: h(p.dep), o: h(p.was), s: p.at };
    if (p.kind === "none") return w + T.none;
    if (p.kind === "bus") return w + (moved(p) ? fill(T.busTime, t) : T.busOther) + fill(T.bus, { a: p.bus.from, b: p.bus.to });
    if (p.kind === "short") return w + (moved(p) ? fill(T.timeAnd, t) : "") + fill(T.short, t);
    if (p.kind === "start") return w + fill(T.start, t);
    if (p.kind === "skipTo" || p.kind === "skipFrom") return w + fill(T.skip, t);
    if (moved(p)) return w + fill(T.time, t);
    return w + fill(T.arr, { n: h(p.arr), o: h(p.wasArr) });
  }
  function sentencePl(p) { return sentence(p, "pl"); }

  var api = { sentence: sentence, day: day, sentencePl: sentencePl, packDays: packDays, unpackDays: unpackDays, periods: periods, visible: visible, pushStage: pushStage, when: when, textPl: textPl };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.TrainCalendar = api;
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this));
