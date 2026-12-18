// Testy formatowania nowych kart „🚆🚌 Pociąg + GZM” (TODO 138) i opóźnień w zakładce „🚆 Pociąg”:
//   node scripts/v3-cards-test.js
// Funkcje są wycinane z PRAWDZIWEGO kodu (gzm-view.js, planer/index.html) i uruchamiane z prostymi zastępnikami
// (tłumaczenia = tekst polski z kodu, godzina „teraz” ustalona), więc test sprawdza dokładnie to, co widzi użytkownik.
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const GV = fs.readFileSync(path.join(root, "gzm-view.js"), "utf8").replace(/\r\n/g, "\n");
const PL = fs.readFileSync(path.join(root, "planer/index.html"), "utf8").replace(/\r\n/g, "\n");

// wycięcie „function nazwa(...) { ... }” po nawiasach klamrowych (pomija napisy i komentarze)
function cut(src, name) {
  const i = src.indexOf("function " + name + "(");
  if (i < 0) throw new Error("brak funkcji " + name);
  let k = src.indexOf("{", i), depth = 0, q = null;
  for (; k < src.length; k++) {
    const c = src[k];
    if (q) { if (c === "\\") { k++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "/" && src[k + 1] === "/") { k = src.indexOf("\n", k); continue; }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return src.slice(i, k + 1);
  }
  throw new Error("niedomknięta funkcja " + name);
}

let ok = 0, fail = 0;
function t(name, cond, info) { if (cond) ok++; else { fail++; console.log("  ✘ " + name + (info !== undefined ? "  → " + String(info).slice(0, 400) : "")); } }
const strip = (h) => String(h).replace(/<[^>]+>/g, "").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");

// ---------- środowisko kart (gzm-view.js) ----------
const pad = (n) => String(n).padStart(2, "0");
const NOW = 5 * 60 + 11;   // 05:11, 1.12.2026
const ctx = {
  NOW,
  esc: (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
  T: (k, p, fb) => (fb == null ? k : fb.replace(/\{(\w+)\}/g, (_, n) => (p && p[n] != null ? p[n] : ""))),
  C: { fmt: (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad(Math.floor(m / 60)) + ":" + pad(m % 60); } },
  V3_LIVE_MIN: 180,
  v3Css() {}, fInline: () => false,
  nowOn: () => ctx.NOW, warsawNow: () => ({ date: "2026-12-01" }),
  ceSteps: (x) => x.steps, ceLeave: (x) => x.leave,
  v3TrainLive: (leg) => (ctx.LIVE && ctx.LIVE[leg.train.number]) || null,
  ceWorst: (steps) => (steps.some((q) => q.st === "missed") ? "missed" : steps.some((q) => q.st === "edge") ? "edge" : "ok"),
  liveStateC: () => null, itKeyC: () => "k", cState: { tLive: {} },
  v2Total: (m) => m + " min", F_CLS: { ok: "", edge: "ce-edge", missed: "ce-missed", tight: "ce-tight" },
  CE_ST: { ok: "ce-ok", edge: "ce-edge", missed: "ce-missed", tight: "ce-tight" }, fStTxt: (s) => s,
  detKey: (x) => x.id,
  window: {}
};
ctx.RT = false; ctx.realTimes = () => ctx.RT;   // TODO 142: tryb „godzina z opóźnieniem”
vm.createContext(ctx);
["platBus", "legBus", "v3Sup", "v3Tag", "v3Time", "v3Mid", "v3Info", "v3BadXfers", "v3Chain", "v3Cd", "saferOn", "v3Safer", "v3Card", "v3Gone", "v3Pl", "v3Left"].forEach((n) => vm.runInContext(cut(GV, n), ctx));

// ---------- TODO 142: przełącznik wyglądu godzin ----------
t("tryb domyślny: 09:59 z indeksem +3", strip(ctx.v3Time(599, 3)) === "09:59+3");
ctx.RT = true;
t("tryb rzeczywisty: +3 → przekreślona 09:59 i 10:02 żółta", /<s class="v3-pl">09:59<\/s> <span class="v3-rt" style="color:#fbbf24"[^>]*>10:02</.test(ctx.v3Time(599, 3)), ctx.v3Time(599, 3));
t("tryb rzeczywisty: +12 czerwona", /color:#ff8080[^>]*>10:11</.test(ctx.v3Time(599, 12)));
t("tryb rzeczywisty: 0 → sama godzina na zielono", /^<span class="v3-rt" style="color:#4ade80"[^>]*>09:59<\/span>$/.test(ctx.v3Time(599, 0)), ctx.v3Time(599, 0));
t("tryb rzeczywisty: −2 → niebieska 09:57", /color:#7cc4ff[^>]*>09:57</.test(ctx.v3Time(599, -2)));
t("tryb rzeczywisty: brak danych → sama planowa", ctx.v3Time(599, null) === "09:59");
t("tryb rzeczywisty (karta): „09:59 10:02 +3” — wartość opóźnienia widoczna", strip(ctx.v3Time(599, 3)) === "09:59 10:02 +3", strip(ctx.v3Time(599, 3)));
t("tryb rzeczywisty (karta): przed czasem „−2”", strip(ctx.v3Time(599, -2)) === "09:59 09:57 −2");
t("tryb rzeczywisty (oś): planowa i +3 w linii nad godziną", /^<span class="v3-pl"><s>09:59<\/s> <b class="v3-rd"[^>]*>\+3<\/b><\/span><span class="v3-rt"[^>]*>10:02<\/span>$/.test(ctx.v3Time(599, 3, true)), ctx.v3Time(599, 3, true));
ctx.RT = false;

// ---------- indeksy przy godzinie ----------
t("indeks: brak danych → nic (bez „rozkł.” przy każdej godzinie)", ctx.v3Sup(null) === "");
t("indeks: +5 czerwony ze znakiem", /v3-late/.test(ctx.v3Sup(5)) && strip(ctx.v3Sup(5)) === "+5");
t("indeks: −2 niebieski ze znakiem minus", /v3-early/.test(ctx.v3Sup(-2)) && strip(ctx.v3Sup(-2)) === "−2");
t("indeks: 0 → zielone OK", /v3-ok/.test(ctx.v3Sup(0)) && strip(ctx.v3Sup(0)) === "OK");
t("indeks ma opis w dymku (nie tylko kolor)", /title="opóźnienie 5 min"/.test(ctx.v3Sup(5)));
t("nagłówek odcinka: +3 min", strip(ctx.v3Tag(3)) === "+3 min");
t("nagłówek odcinka: OK punktualnie", strip(ctx.v3Tag(0)) === "OK punktualnie");
t("nagłówek odcinka: brak danych → nic", ctx.v3Tag(null) === "");

// ---------- odliczanie ----------
t("odliczanie: za 10 min", strip(ctx.v3Cd(10, "odjazd ", false, 0)) === "odjazd za 10 min");
t("odliczanie: za 1 h 15 min", strip(ctx.v3Cd(75, "odjazd ", false, 0)) === "odjazd za 1 h 15 min");
t("odliczanie: teraz", strip(ctx.v3Cd(0, "odjazd ", false, 0)) === "odjazd teraz");
t("odliczanie: odjazd 3 h temu → „odjechał 3 h 2 min temu”, nie „teraz” (zrzut 1.12 j41iup)", strip(ctx.v3Cd(-182, "odjazd ", false, 0)) === "odjechał 3 h 2 min temu", strip(ctx.v3Cd(-182, "odjazd ", false, 0)));
t("odliczanie: minuta po odjeździe nadal „teraz”", strip(ctx.v3Cd(-1, "odjazd ", false, 0)) === "odjazd teraz");
t("odliczanie: daleko → godzina", strip(ctx.v3Cd(400, "odjazd ", true, 9 * 60 + 59)) === "odjazd o 09:59");

// ---------- odmiana „przed Tobą” ----------
const L = (n, tr) => ctx.v3Left(n, tr);
t("1 stacja", L(1, true) === "1 stacja przed Tobą");
t("3 stacje", L(3, true) === "3 stacje przed Tobą");
t("5 stacji", L(5, true) === "5 stacji przed Tobą");
t("12 stacji (nie „stacje”)", L(12, true) === "12 stacji przed Tobą");
t("22 stacje", L(22, true) === "22 stacje przed Tobą");
t("4 przystanki", L(4, false) === "4 przystanki przed Tobą");
t("zwinięte pośrednie: 1 stacja pośrednia / 3 stacje pośrednie / 14 stacji pośrednich", ctx.v3Mid(1, true) === "1 stacja pośrednia" && ctx.v3Mid(3, true) === "3 stacje pośrednie" && ctx.v3Mid(14, true) === "14 stacji pośrednich");
t("inny język → tłumaczenie", (() => { ctx.window.I18n = ctx.I18n = { getLang: () => "en", t: (k, p) => (k === "gzm.v3pLeftT" ? p.n + " stations ahead of you" : k) }; const r = L(7, true); delete ctx.I18n; ctx.window = {}; return r === "7 stations ahead of you"; })());

// ---------- karta ----------
// dojazd do pracy: S8 40450 5:21 → Katowice, 3 min pieszo, autobus 51 6:19 → Katowice AWF
const S = { date: "2026-12-01" };
function trip(o) {
  o = o || {};
  const s8 = { k: "ride", train: true, icon: "🚆", leg: { train: { name: "S8", category: "Os", number: "40450" }, board: { stationName: "Tarnowskie Góry" }, alight: { stationName: "Katowice" } }, depPlan: 321, dep: 321, from: "Tarnowskie Góry", to: "Katowice" };
  const bus = { k: "ride", train: false, icon: "🚌", line: "51", depPlan: 379, dep: 379 + (o.busDelay || 0), live: o.busDelay != null, delay: o.busDelay || 0, from: "Katowice Kopernika Dworzec", to: "Katowice AWF" };
  const steps = [{ k: "walk", min: 4, from: "Dom", to: "Tarnowskie Góry" }, s8, { k: "walk", min: 3, from: "peron", to: "Kopernika" }, { k: "xfer", at: "Katowice", st: o.xfer || "ok" }, bus];
  return { id: o.id || "a", steps, leave: 317, final: 400 + (o.finalShift || 0), start: 317, tDelay: o.tDelay || 0 };
}
function card(x, gone) { return ctx.v3Card(x, S, "dk", gone); }

ctx.NOW = 5 * 60 + 11; ctx.LIVE = { "40450": { dep: 0, arr: 0 } };
let h = card(trip({ busDelay: 0 }));
t("karta: odliczanie „odjazd za 10 min”", /odjazd\s*za 10 min/.test(strip(h)), strip(h));
t("karta: łańcuch z „S8 40450” i linią 51", /S8 40450/.test(strip(h)) && /🚌 51/.test(strip(h)), strip(h));
t("karta: pieszo zsumowane w jednym segmencie (4 min)", /🚶 4 min/.test(strip(h)));
t("karta: przy godzinie odjazdu zielone OK", /05:21<sup class="v3-d v3-ok"/.test(h), h);
t("karta: czas podróży bez „---”", !/v3-dur v3-bad/.test(h) && /83 min/.test(strip(h)), strip(h));
t("karta: „wyjdź o 05:17 — za 6 min”", /wyjdź o 05:17 — za 6 min/.test(strip(h)), strip(h));
t("karta: da się stuknąć (data-det)", /data-det="dk"/.test(h));
t("karta: przy danych na żywo nie ma „wg rozkładu”", !/wg rozkładu/.test(strip(h)));

ctx.LIVE = { "40450": { dep: 5, arr: 4 } };
h = card(trip({ busDelay: 2, tDelay: 2 }));
t("opóźnienie: indeks +5 przy 05:21", /05:21<sup class="v3-d v3-late"[^>]*>\+5/.test(h), h);
t("opóźnienie: odliczanie liczone z opóźnieniem (za 15 min)", /za 15 min/.test(strip(h)), strip(h));
t("opóźnienie: autobus +2 w łańcuchu", /06:19<sup class="v3-d v3-late"[^>]*>\+2/.test(h), h);

ctx.LIVE = { "40450": { dep: 0, arr: 0 } };
h = card(trip({ xfer: "missed", busDelay: 0 }));
t("zagrożona przesiadka: „(!)” w łańcuchu", /v3-x v3-bad[^>]*>\(!\)/.test(h), h);
t("zagrożona przesiadka: czas podróży z dopiskiem „jeśli zdążysz” (TODO 173)", /v3-dur v3-bad[^>]*>\d+ min<small[^>]*>jeśli zdążysz/.test(h), h);
t("zagrożona przesiadka: opis tekstem", /\(!\) przesiadka zagrożona — czas podróży niepewny/.test(strip(h)));
t("zagrożona przesiadka: bez podwójnego „›” przy „(!)”", !/›<\/span><span class="v3-x v3-bad"/.test(h) && !/\(!\)<\/span><span class="v3-x">›/.test(h), h);
t("zagrożona przesiadka: połączenie dalej na liście (karta jest)", /class="card v2c v3/.test(h));

ctx.NOW = 5 * 60 + 24;
h = card(trip({ busDelay: 0 }), true);
t("odjechane: wyszarzone", /v3-gone/.test(h));
t("odjechane: „odjechał 3 min temu”", /odjechał 3 min temu/.test(strip(h)), strip(h));
t("odjechane: daje się rozwinąć (TODO 287)", /data-det=/.test(h));

ctx.NOW = 1 * 60; ctx.LIVE = { "40450": { dep: 0, arr: 0 } };
h = card(trip({ busDelay: 0 }));
t("ponad 3 h: godzina zamiast odliczania", /odjazd\s*o 05:21/.test(strip(h)), strip(h));
t("ponad 3 h: bez indeksów (rozkładowo)", !/<sup class="v3-d/.test(h), h);
t("ponad 3 h: jeden dopisek o rozkładzie", (strip(h).match(/wg rozkładu \(na żywo od 3 h przed odjazdem\)/g) || []).length === 1, strip(h));

ctx.NOW = 5 * 60 + 11; ctx.LIVE = {};
h = card(trip({}));
t("w oknie 3 h bez danych: jeden „wg rozkładu” na kartę", (strip(h).match(/wg rozkładu/g) || []).length === 1, strip(h));
t("w oknie 3 h bez danych: żadnych indeksów", !/<sup class="v3-d/.test(h));

const S2 = { date: "2026-12-02" };
h = ctx.v3Card(trip({}), S2, "dk", false);
t("inny dzień: data zamiast odliczania", /📅 02\.12/.test(strip(h)), strip(h));

// ---------- odjechane u góry listy ----------
ctx.LIVE = {};
const G = { date: "2026-12-01" };
const mk = (id, dep) => { const x = trip({ id }); x.start = dep - 4; x.steps[1] = Object.assign({}, x.steps[1], { depPlan: dep, dep }); return x; };
ctx.v3Gone(G, [mk("a", 300), mk("b", 310), mk("c", 320), mk("d", 330), mk("e", 340)], 290);
let g = ctx.v3Gone(G, [mk("d", 330), mk("e", 340)], 325);
t("odjechane: najwyżej 2, najpóźniejsze", g.map((x) => x.id).join() === "b,c", g.map((x) => x.id).join());
g = ctx.v3Gone(G, [mk("e", 340)], 345);
t("odjechane: starsze niż 30 min znikają", !g.some((x) => x.id === "b") && g.some((x) => x.id === "d"), g.map((x) => x.id).join());
g = ctx.v3Gone(G, [mk("e", 340)], 346);
t("odjechane: nie dubluje karty, która jest jeszcze na liście", !g.some((x) => x.id === "e"));

// ---------- zakładka „🚆 Pociąg”: opóźnienie przy godzinach (planer, etap 3) ----------
const pctx = { escapeHtml: ctx.esc, T: (k) => ({ "guard.srcForecast": "prognoza PLK", "guard.srcLive": "na żywo" })[k] || k };
vm.createContext(pctx);
vm.runInContext(cut(PL, "tlDl"), pctx);
const D = (o, k) => strip(pctx.tlDl(o, k || "dep")).trim();
t("Pociąg: prognoza +4 → „+4” żółte", D({ delayDep: 4, depSource: "forecast" }) === "+4" && /#fbbf24/.test(pctx.tlDl({ delayDep: 4, depSource: "forecast" }, "dep")));
t("Pociąg: +12 → czerwone", /#f87171/.test(pctx.tlDl({ delayArr: 12, arrSource: "confirmed" }, "arr")));
t("Pociąg: 0 potwierdzone → zielone „0”", D({ delayDep: 0, depSource: "confirmed" }) === "0" && /#4ade80/.test(pctx.tlDl({ delayDep: 0, depSource: "confirmed" }, "dep")));
t("Pociąg: jeszcze nie ruszył, bez prognozy → nic", D({ delayDep: 0, depSource: "notStarted" }) === "");
t("Pociąg: brak danych → nic", D({ noData: true }) === "" && D(null) === "");
t("Pociąg: odwołany → nic (jest czarna plakietka)", D({ cancelled: true, delayDep: 0, depSource: "confirmed" }) === "");
t("Pociąg: dymek mówi, czy to prognoza", /title="prognoza PLK"/.test(pctx.tlDl({ delayDep: 4, depSource: "forecast" }, "dep")));
t("Pociąg: godzina i opóźnienie w jednej linii (CSS nowrap)", /\.leg-time>span\{white-space:nowrap\}/.test(PL));

// ---------- TODO 158 etap B: rower zamiast autobusu ----------
const GU = fs.readFileSync(path.join(root, "guard-view.js"), "utf8").split(String.fromCharCode(13)).join("");
const bx = { ON: true, MIN: 15, OFF: [], netP: {}, Math, Array, isFinite, NOW: 600, warsawNow: () => ({ date: "D" }), nowOn: () => bx.NOW, bk158: () => "", bkPt: () => [50, 19], C: ctx.C, T: ctx.T, nowWarsawMin: () => bx.NOW,
  G: { hm: (s) => +s.slice(0, 2) * 60 + +s.slice(3), fmt: ctx.C.fmt, trainLabel: (x) => x.number } };
bx.window = bx; bx.BikesNear = { modeOn: () => bx.ON, route: () => ({ min: bx.MIN, wa: 1, ride: 9, wb: 2, n: 3 }), offerHtml: (o) => o.line + "|" + o.to + "|" + o.at + "|" + o.gain };
vm.createContext(bx); ["bkOffers", "bkWhole"].forEach((n) => vm.runInContext(cut(GV, n), bx)); vm.runInContext(cut(GU, "bikeGz"), bx);
const bus = (dep, arr, d) => ({ k: "ride", icon: "B", line: "1", from: "a", to: "b", depPlan: dep, depReal: dep + d, dDep: d, dArr: d, arr: arr + d }), tr = (dep, arr) => ({ k: "ride", train: true, from: "S", to: "Z", depPlan: dep, depReal: dep, arrPlan: arr, arr });
const off = (steps, bad) => bx.bkOffers({ steps }, { date: "D", net: {} }, bad || []).map((o) => o.html).join();
t("rower: punktualny autobus, podobny czas → nic", off([bus(605, 620, 0)]) === "");
t("rower: autobus +12 → propozycja, 12 min wcześniej", off([bus(605, 620, 12)]) === "B 1|b|10:20|12", off([bus(605, 620, 12)]));
t("rower: zagrożona przesiadka na pociąg, rower zdąży → propozycja", off([bus(605, 620, 5), { k: "xfer" }, tr(624, 650)], [1]) === "B 1|S|10:20|0");
t("rower: rower też nie zdąży na pociąg → nic", off([bus(605, 620, 5), { k: "xfer" }, tr(621, 650)], [1]) === "");
t("rower: po pociągu ostatni autobus dużo później → propozycja", off([tr(601, 610), { k: "xfer" }, bus(630, 640, 0)]) === "B 1|b|10:27|13");
t("rower: odjazd za ponad 90 min → nic", off([bus(700, 720, 12)]) === "");
bx.ON = false; t("rower odznaczony → nic", off([bus(605, 620, 12)]) === ""); bx.ON = true;
const wh = (f) => bx.bkWhole({ date: "D" }, { s: {}, e: {} }, 600, [{ final: f }]);
t("rower: cała trasa tylko, gdy nie dużo wolniej", wh(612) !== "" && wh(605) === "", wh(612));
vm.runInContext(cut(GV, "bkPick"), bx);
const bv = (start, final, n) => ({ start, final, bk: 1, it: { departureTime: n, arrivalTime: n } }), pk = (b, o) => bx.bkPick(b, o, 600, () => false).length;
t("trasa z rowerem: 10 min szybciej → jest", pk([bv(610, 650, "a")], [{ start: 610, final: 660 }]) === 1);
t("trasa z rowerem: ten sam pociąg osiągalny autobusem → nie ma", pk([bv(610, 650, "a")], [{ start: 608, final: 650 }]) === 0);
t("trasa z rowerem: bez żadnego zwykłego połączenia → jest", pk([bv(610, 650, "a")], []) === 1);
t("trasa z rowerem: najwyżej 2, wyjście do 90 min", pk([bv(610, 650, "a"), bv(620, 660, "b"), bv(630, 670, "c")], []) === 2 && pk([bv(700, 750, "a")], []) === 0);
const lg = (a, b) => ({ mode: "gzm", train: { number: "1" }, board: { stationName: "a", time: a, lat: 50, lon: 19 }, alight: { stationName: "b", time: b, lat: 50, lon: 19 } });
const gz = (rr, N, rn, tx) => { const l = lg("10:05", "10:20"); return bx.bikeGz({ date: "D", legs: N ? [l, N] : [l] }, { legs: [rr, rn], transfers: tx || [] }, l, 0); };
t("rower w Pilnowanych: odwołany autobus → propozycja", gz({ cancelled: true }) === "1|b|10:20|0", gz({ cancelled: true }));
t("rower w Pilnowanych: +12 → propozycja, punktualny → nic", gz({ delayDep: 12, delayArr: 12 }) === "1|b|10:20|12" && gz({ delayDep: 0 }) === "");
const N1 = (x) => ({ board: { stationName: "S", time: x }, alight: { stationName: "Z", time: "11:00" } });
t("rower w Pilnowanych: odwołany, dalej pociąg — tylko gdy zdąży", gz({ cancelled: true }, N1("10:25"), {}) === "1|S|10:20|0" && gz({ cancelled: true }, N1("10:21"), {}) === "");

console.log((fail ? "✘ " : "✔ ") + ok + " ok, " + fail + " błędów");
process.exit(fail ? 1 : 0);
