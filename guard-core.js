// Strażnik przesiadek („🛡️ Pilnuj połączenia”) — WSPÓLNA logika statusów.
// Ten sam plik liczy status w aplikacji (strona /pilnowane/, planer) i na
// serwerze (cron functions/api/push-tick.js), żeby telefon i powiadomienie
// push zawsze mówiły to samo. Bez zależności — czyste obliczenia na danych
// z /api/train-details (bieg pociągu PLK: opóźnienia, prognozy, perony).
//
// Testy: node scripts/guard-test.js — uruchamiać przy KAŻDEJ zmianie tutaj.
(function (root) {
  "use strict";

  var DEFAULTS = { leadMin: 120, minTransfer: 3, autoPlan: true };
  var PLATFORM_EXTRA = 2;  // inny peron przyjazdu i odjazdu na przesiadce
  var STATION_EXTRA = 5;   // przesiadka między różnymi stacjami (dworzec ↔ przystanek)
  var SOFT_B = 10;         // 27.11: od tylu minut zapasu z opóźnienia B — 🟢 z dopiskiem (B rzadko nadrabia tyle)
  var SAFE_MARGIN = 5;     // 🟢 dopiero od minimum + 5 min zapasu
  // Nowa reguła (TEST: profil autora, potem dla wszystkich): bez opóźnienia przesiadka z zapasem ≥ potrzebnego to 🟢;
  // zapas bezpieczeństwa = samo opóźnienie pociągu A (najwyżej SAFE_MARGIN) — bo opóźnienia zwykle rosną.
  var SOFT_MARGIN = true;   // dla wszystkich (także powiadomienia z serwera) od v5.56
  function setSoftMargin(v) { SOFT_MARGIN = !!v; }
  var RANK = { ok: 0, nodata: 1, risk: 2, broken: 3, missed: 3, cancelled: 4 };
  var MAX_ACTIVE = 5;      // tyle połączeń naraz pilnujemy w tle (limity PLK)

  function norm(s) {
    return String(s || "").toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  function hm(t) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t || ""));
    return m ? +m[1] * 60 + +m[2] : null;
  }
  function fmt(min) {
    if (min == null) return "";
    min = ((min % 1440) + 1440) % 1440;
    return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
  }
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function isCancelled(data) {
    var s = String((data && data.status) || "").trim().toUpperCase();
    return s === "X" || s.indexOf("ODWO") >= 0 || s.indexOf("CANCEL") >= 0;
  }
  // Odwołanie NA ODCINKU (23.11, S8 40474): PLK nie zmienia statusu kursu, podaje tylko
  // utrudnienie „Na odcinku od stacji A do stacji B pociąg został odwołany…” z listą stacji.
  // Jeśli ten odcinek zachodzi na naszą nogę (wsiadamy przed jego końcem i wysiadamy po
  // jego początku) — noga odwołana. Zwraca { from, to, zka, msg } albo null.
  var CANCEL_RE = /odwoła|odwoł|nie kursuje|komunikacj\S* zastępcz/i;
  // TODO 171 (8.12): „obowiązuje komunikacja zastępcza”, a autobus jest już w rozkładzie (peron BUS) na całym odcinku — kurs NIE jest
  // odwołany, jedzie pociąg + autobus. railOnly = true (obiegi składów): liczy się tylko tor, więc odcinek autobusu to nadal brak pociągu.
  function plannedBus(route, lo, hi, msg) {
    if (/odwoł|nie kursuje/i.test(msg)) return false;
    for (var k = lo; k < hi; k++) if (!((route[k].bus & 2) || (route[k + 1].bus & 1))) return false;
    return true;
  }
  function partialCancel(data, bi, ai, railOnly) {
    var ds = data && Array.isArray(data.disruptions) ? data.disruptions : [], route = data.route;
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      if (!d || !CANCEL_RE.test(String(d.message || "")) || !Array.isArray(d.stations) || !d.stations.length) continue;
      var set = {}; d.stations.forEach(function (s) { set[norm(s)] = 1; });
      var lo = -1, hi = -1;
      for (var k = 0; k < route.length; k++) if (set[norm(route[k].stationName)]) { if (lo < 0) lo = k; hi = k; }
      if (lo < 0 || hi <= lo) continue;
      if (!railOnly && plannedBus(route, lo, hi, String(d.message))) continue;
      if (bi < hi && ai > lo) return { from: route[lo].stationName, to: route[hi].stationName, zka: /zastępcz/i.test(d.message), msg: String(d.message) };
    }
    return null;
  }
  // 23.11 (S8 40474): komunikat o odwołaniu PLK potrafi zniknąć po godzinie, a pociąg znika
  // z danych o ruchu (404) i z tablic. Jadący pociąg zawsze ma dane o ruchu — więc gdy minęło
  // 10 min od planowego odjazdu z naszej stacji, PLK zwraca 404 i nic nie jest potwierdzone,
  // traktujemy go jako „prawdopodobnie odwołany”.
  function warsawNow() {
    var p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + "-" + p.month + "-" + p.day, min: (+p.hour) * 60 + (+p.minute) };
  }
  // 19.12: indeks pierwszej stacji trasy w sieci PLK. Z danymi ruchu: pierwsza bez noOps (/api/train-details).
  // Bez danych ruchu (404) noOps nie ma — wtedy pierwsza stacja z peronem z rozkładu PLK (za granicą PLK peronów nie podaje).
  function plkStart(route) {
    var k = 0; while (k < route.length && route[k].noOps) k++;
    if (k || !route.length || (route[0].platform && route[0].platform !== "-")) return k < route.length ? k : 0;
    for (var i = 1; i < route.length; i++) if (route[i].platform && route[i].platform !== "-") return i;
    return 0;
  }
  function likelyCancelled(data, stop) {
    var dg = data && data.diag;
    if (!dg || dg.opsOk !== false || !/404/.test(String(dg.opsError || "")) || dg.altUnsure || data.lastConfirmedStation) return false;   // altUnsure (TODO 306): PLK nie pozwoliło sprawdzić, czy pociąg nie jedzie pod nowym numerem zlecenia
    // 26.11 (RJ 14022): PLK podał utrudnienie „Wydłużone przygotowanie wagonów do drogi” — pociąg ruszył później, nie był odwołany.
    // Gdy PLK podaje powód utrudnienia, który NIE jest odwołaniem, nie zgadujemy odwołania.
    var ds = Array.isArray(data.disruptions) ? data.disruptions : [];
    if (ds.length && !ds.some(function (d) { return /odwoł|nie kursuje|cancel/i.test(String(d && d.message || "")); })) return false;
    if ((data.route || []).some(function (s) { return s.status === "confirmed"; })) return false;
    // TODO 89: od odjazdu ze STACJI POCZĄTKOWEJ — jadący pociąg ma dane o ruchu od startu, więc 10 min po planowym
    // wyjeździe z początku trasy brak danych (404) = zniknął; ostrzeżenie zanim dojedzie do stacji wsiadania.
    // 19.12 (Ex 43016 Praha → Kraków): pociąg ruszający za granicą — liczymy od pierwszej stacji w sieci PLK, nie od Pragi
    var o0 = (data.route || [])[plkStart(data.route || [])] || stop, t = hm(o0.plannedDeparture || o0.plannedTime || stop.plannedDeparture || stop.plannedTime), n = warsawNow(), day = String(data.operatingDate || "");
    if (!day || t == null) return false;
    // tylko dziś: dane o ruchu PLK wygasają po ok. 2–3 dniach (20.11 już 404), więc dla starszych dni 404 nic nie znaczy
    // PLK ma dane o ruchu ok. 2–3 h przed startem (23.11: o 19:38 były dla 21:57, nie dla 22:55) — brak na 60 min przed
    // wyjazdem z początku trasy jest już podejrzany (TODO 89: wcześniejsze ostrzeżenie).
    // 30.11 (TODO 137, decyzja a): pociągi dalekobieżne (PKP Intercity, RegioJet, Leo Express…) dostają dane o ruchu
    // później — TLK 73100 SPODEK 28.11 nie miał ich 41 min przed startem z Poznania (dwa fałszywe „prawdopodobnie
    // odwołany” jednego dnia). Dla nich dopiero 10 min po planowym starcie; regionalne bez zmian (60 min przed).
    var longDist = /^(TLK|IC|EIC|EIP|EC|EN|EX|RJ|LE|LEO|ICE|IR|MP|NJ)\b/i.test(String(data.category || "").trim());
    return day === n.date && n.min >= (longDist ? t + 10 : t - 60);
  }

  // ===== 24.11: teksty nowych funkcji (obieg, czekanie, skrót, plan B) w 6 językach =====
  var GX = {"pl":{"rot":"skład przyjeżdża na stację {st} jako {tr}","rotStart":" (start {from} {dep})","rotCan":" — odwołany","rotArrived":" — przyjechał {t}{d}, potwierdzone","rotRun":" — jedzie","rotLast":", ostatnio {w}","rotEta":", przyjazd ok. {t}","rotPlan":" (planowo)","rotNotYet":" — jeszcze nie wyruszył","rotPrev":"; wcześniej ten skład: {tr}","rotFc":" — prognoza {t}","rotSched":" — plan {t}, opóźnienie nieznane","rotTurn":" · postój {n} min","rotYour":" · Twój może odjechać ok. {n} min później","waitPair":"{b} na {a}","waitLine":"{lb} na {la}","waitStat":"{w} z {n} razy","waitNo":"🕒 {st}, {who}: zwykle bez czekania ({stat}).","waitYes":"🕒 {st}, {who}: czekał {stat}, najdłużej {max} min","waitLonger":" — tu trzeba by ok. {n} min, dłużej niż dotąd","waitChance":" — jest szansa, że poczeka","bNoData":"brak danych PLK","bLikely":"prawdopodobnie odwołany","bCan":"odwołany","bOnTime":" planowo","bSched":" — opóźnienie nieznane","bRunLast":"jedzie, ostatnio {w}","bRun":"jedzie","bAbroad":"za granicą, pozycja nieznana (wyjazd: {st} {t}), dane PLK dopiero od: {p} (plan {pt})","bNotYet":"jeszcze nie wyruszył (start {st} {t})","bPlat":", peron {p}","bXfer":"przesiadka {st}: zapas {n} min","leave":", wyjdź {t}","or":" albo ","mtRotCan":"skład ({tr}) odwołany","mtRotLate":"skład ({tr}) +{d}, możliwe +{e} min","likelyReason":"PLK nie ma danych o ruchu tego pociągu — prawdopodobnie odwołany","rotOther":" (inna linia — przypuszczenie)","rotNone":"🔁 Nie ustaliłem, skąd przyjeżdża skład (żaden pociąg nie kończy biegu na stacji {st} w ciągu godziny przed odjazdem)","rotP":"skład prawdopodobnie przyjeżdża na stację {st} jako {tr}","rotOtherP":" (inna linia)","rotWhy":"ℹ️ PLK podaje przyczynę związaną ze składem: {r} — obieg wyżej to nasze przypuszczenie z rozkładu","rotWhyNo":"ℹ️ PLK podaje przyczynę związaną ze składem: {r}","rotHist":"skład prawdopodobnie przyjechał na stację {st} jako {tr}{d} (sprawdzone przed odjazdem)"},"en":{"rot":"the train set arrives at {st} as {tr}","rotStart":" (from {from} {dep})","rotCan":" — cancelled","rotArrived":" — arrived {t}{d}, confirmed","rotRun":" — running","rotLast":", last seen {w}","rotEta":", arrives ~{t}","rotPlan":" (on time)","rotNotYet":" — not departed yet","rotPrev":"; before that this set runs as {tr}","rotFc":" — forecast {t}","rotSched":" — scheduled {t}, delay unknown","rotTurn":" · layover {n} min","rotYour":" · yours may leave about {n} min late","waitPair":"{b} for {a}","waitLine":"{lb} trains for {la}","waitStat":"{w} of {n} times","waitNo":"🕒 {st}, {who}: usually no waiting ({stat}).","waitYes":"🕒 {st}, {who}: waited {stat}, up to {max} min","waitLonger":" — this needs ~{n} min, longer than ever seen","waitChance":" — there is a chance it waits","bNoData":"no PLK data","bLikely":"probably cancelled","bCan":"cancelled","bOnTime":" on time","bSched":" — delay unknown","bRunLast":"running, last seen {w}","bRun":"running","bAbroad":"abroad, position unknown (departs {st} {t}), PLK data only from: {p} (scheduled {pt})","bNotYet":"not departed yet (from {st} {t})","bPlat":", platform {p}","bXfer":"change at {st}: {n} min to spare","leave":", leave {t}","or":" or ","mtRotCan":"train set ({tr}) cancelled","mtRotLate":"train set ({tr}) +{d}, possibly +{e} min","likelyReason":"PLK has no running data for this train — probably cancelled","rotOther":" (different line — a guess)","rotNone":"🔁 Couldn't tell where the train set comes from (no train ends at {st} within an hour before departure)","rotP":"the train set probably arrives at {st} as {tr}","rotOtherP":" (different line)","rotWhy":"ℹ️ PLK gives a train-set reason: {r} — the rotation above is our guess from the timetable","rotWhyNo":"ℹ️ PLK gives a train-set reason: {r}","rotHist":"the train set probably arrived at {st} as {tr}{d} (checked before departure)"},"de":{"rot":"die Garnitur kommt nach {st} als {tr}","rotStart":" (ab {from} {dep})","rotCan":" — fällt aus","rotArrived":" — angekommen {t}{d}, bestätigt","rotRun":" — unterwegs","rotLast":", zuletzt {w}","rotEta":", Ankunft ca. {t}","rotPlan":" (pünktlich)","rotNotYet":" — noch nicht abgefahren","rotPrev":"; davor fährt die Garnitur als {tr}","rotFc":" — Prognose {t}","rotSched":" — Plan {t}, Verspätung unbekannt","rotTurn":" · Wendezeit {n} Min.","rotYour":" · deiner fährt evtl. ca. {n} Min. später","waitPair":"{b} auf {a}","waitLine":"Züge {lb} auf {la}","waitStat":"{w} von {n} Mal","waitNo":"🕒 {st}, {who}: meist kein Warten ({stat}).","waitYes":"🕒 {st}, {who}: gewartet {stat}, max. {max} Min.","waitLonger":" — hier wären ca. {n} Min. nötig, länger als bisher","waitChance":" — er wartet vielleicht","bNoData":"keine PLK-Daten","bLikely":"wahrscheinlich ausgefallen","bCan":"fällt aus","bOnTime":" pünktlich","bSched":" — Verspätung unbekannt","bRunLast":"unterwegs, zuletzt {w}","bRun":"unterwegs","bAbroad":"im Ausland, Position unbekannt (Abfahrt {st} {t}), PLK-Daten erst ab: {p} (Plan {pt})","bNotYet":"noch nicht abgefahren (ab {st} {t})","bPlat":", Bahnsteig {p}","bXfer":"Umstieg {st}: {n} Min. Puffer","leave":", geh um {t} los","or":" oder ","mtRotCan":"Garnitur ({tr}) fällt aus","mtRotLate":"Garnitur ({tr}) +{d}, evtl. +{e} Min.","likelyReason":"PLK hat keine Fahrdaten zu diesem Zug — wahrscheinlich ausgefallen","rotOther":" (andere Linie — Vermutung)","rotNone":"🔁 Herkunft der Garnitur unbekannt (kein Zug endet in der Stunde vor der Abfahrt in {st})","rotP":"die Garnitur kommt wahrscheinlich nach {st} als {tr}","rotOtherP":" (andere Linie)","rotWhy":"ℹ️ PLK nennt einen Grund bei der Garnitur: {r} — der Umlauf oben ist unsere Vermutung aus dem Fahrplan","rotWhyNo":"ℹ️ PLK nennt einen Grund bei der Garnitur: {r}","rotHist":"die Garnitur kam wahrscheinlich nach {st} als {tr}{d} (vor der Abfahrt geprüft)"},"cs":{"rot":"souprava přijíždí do stanice {st} jako {tr}","rotStart":" (výchozí {from} {dep})","rotCan":" — zrušen","rotArrived":" — přijel {t}{d}, potvrzeno","rotRun":" — jede","rotLast":", naposledy {w}","rotEta":", příjezd cca {t}","rotPlan":" (včas)","rotNotYet":" — ještě nevyjel","rotPrev":"; předtím souprava jede jako {tr}","rotFc":" — předpověď {t}","rotSched":" — plán {t}, zpoždění neznámé","rotTurn":" · obrat {n} min","rotYour":" · tvůj může odjet asi o {n} min později","waitPair":"{b} na {a}","waitLine":"{lb} na {la}","waitStat":"{w} z {n} případů","waitNo":"🕒 {st}, {who}: obvykle bez čekání ({stat}).","waitYes":"🕒 {st}, {who}: čekal {stat}, nejdéle {max} min","waitLonger":" — tady by bylo potřeba cca {n} min, déle než dosud","waitChance":" — je šance, že počká","bNoData":"bez dat PLK","bLikely":"pravděpodobně zrušen","bCan":"zrušen","bOnTime":" včas","bSched":" — zpoždění neznámé","bRunLast":"jede, naposledy {w}","bRun":"jede","bAbroad":"v zahraničí, poloha neznámá (odjezd {st} {t}), data PLK až od: {p} (plán {pt})","bNotYet":"ještě nevyjel (výchozí {st} {t})","bPlat":", nástupiště {p}","bXfer":"přestup {st}: rezerva {n} min","leave":", vyraz v {t}","or":" nebo ","mtRotCan":"souprava ({tr}) zrušena","mtRotLate":"souprava ({tr}) +{d}, možná +{e} min","likelyReason":"PLK nemá data o jízdě tohoto vlaku — pravděpodobně zrušen","rotOther":" (jiná linka — odhad)","rotNone":"🔁 Nezjistil jsem, odkud souprava přijíždí (hodinu před odjezdem nekončí ve stanici {st} žádný vlak)","rotP":"souprava pravděpodobně přijíždí do stanice {st} jako {tr}","rotOtherP":" (jiná linka)","rotWhy":"ℹ️ PLK uvádí příčinu u soupravy: {r} — oběh výše je náš odhad z jízdního řádu","rotWhyNo":"ℹ️ PLK uvádí příčinu u soupravy: {r}","rotHist":"souprava pravděpodobně přijela do stanice {st} jako {tr}{d} (ověřeno před odjezdem)"},"es":{"rot":"la composición llega a {st} como {tr}","rotStart":" (sale de {from} {dep})","rotCan":" — cancelado","rotArrived":" — llegó {t}{d}, confirmado","rotRun":" — en camino","rotLast":", último paso {w}","rotEta":", llega hacia {t}","rotPlan":" (puntual)","rotNotYet":" — aún no ha salido","rotPrev":"; antes esta composición es el {tr}","rotFc":" — previsión {t}","rotSched":" — previsto {t}, retraso desconocido","rotTurn":" · parada {n} min","rotYour":" · el tuyo puede salir unos {n} min tarde","waitPair":"{b} a {a}","waitLine":"{lb} a {la}","waitStat":"{w} de {n} veces","waitNo":"🕒 {st}, {who}: normalmente no espera ({stat}).","waitYes":"🕒 {st}, {who}: esperó {stat}, hasta {max} min","waitLonger":" — aquí haría falta ~{n} min, más que hasta ahora","waitChance":" — puede que espere","bNoData":"sin datos de PLK","bLikely":"probablemente cancelado","bCan":"cancelado","bOnTime":" puntual","bSched":" — retraso desconocido","bRunLast":"en camino, último paso {w}","bRun":"en camino","bAbroad":"en el extranjero, posición desconocida (salida {st} {t}), datos de PLK solo desde: {p} (previsto {pt})","bNotYet":"aún no ha salido (sale de {st} {t})","bPlat":", andén {p}","bXfer":"transbordo {st}: margen {n} min","leave":", sal a las {t}","or":" o ","mtRotCan":"composición ({tr}) cancelada","mtRotLate":"composición ({tr}) +{d}, posible +{e} min","likelyReason":"PLK no tiene datos de circulación de este tren: probablemente cancelado","rotOther":" (otra línea — suposición)","rotNone":"🔁 No sé de dónde viene la composición (ningún tren termina en {st} en la hora antes de la salida)","rotP":"la composición probablemente llega a {st} como {tr}","rotOtherP":" (otra línea)","rotWhy":"ℹ️ PLK indica una causa relacionada con la composición: {r} — la rotación de arriba es nuestra suposición según el horario","rotWhyNo":"ℹ️ PLK indica una causa relacionada con la composición: {r}","rotHist":"la composición probablemente llegó a {st} como {tr}{d} (comprobado antes de la salida)"},"uk":{"rot":"состав прибуває на станцію {st} як {tr}","rotStart":" (з {from} {dep})","rotCan":" — скасовано","rotArrived":" — прибув {t}{d}, підтверджено","rotRun":" — їде","rotLast":", востаннє {w}","rotEta":", прибуття бл. {t}","rotPlan":" (вчасно)","rotNotYet":" — ще не вирушив","rotPrev":"; перед тим цей состав — {tr}","rotFc":" — прогноз {t}","rotSched":" — за планом {t}, затримка невідома","rotTurn":" · стоянка {n} хв","rotYour":" · твій може відправитися бл. на {n} хв пізніше","waitPair":"{b} на {a}","waitLine":"{lb} на {la}","waitStat":"{w} з {n} разів","waitNo":"🕒 {st}, {who}: зазвичай не чекає ({stat}).","waitYes":"🕒 {st}, {who}: чекав {stat}, до {max} хв","waitLonger":" — тут треба бл. {n} хв, довше, ніж досі","waitChance":" — є шанс, що зачекає","bNoData":"немає даних PLK","bLikely":"ймовірно, скасовано","bCan":"скасовано","bOnTime":" вчасно","bSched":" — затримка невідома","bRunLast":"їде, востаннє {w}","bRun":"їде","bAbroad":"за кордоном, місце невідоме (відправлення: {st} {t}), дані PLK лише від: {p} (за планом {pt})","bNotYet":"ще не вирушив (з {st} {t})","bPlat":", перон {p}","bXfer":"пересадка {st}: запас {n} хв","leave":", виходь о {t}","or":" або ","mtRotCan":"состав ({tr}) скасовано","mtRotLate":"состав ({tr}) +{d}, можливо +{e} хв","likelyReason":"PLK не має даних про рух цього поїзда — ймовірно, скасовано","rotOther":" (інша лінія — припущення)","rotNone":"🔁 Не вдалося визначити, звідки прибуває состав (жоден поїзд не закінчує рейс на станції {st} за годину до відправлення)","rotP":"состав, імовірно, прибуває на станцію {st} як {tr}","rotOtherP":" (інша лінія)","rotWhy":"ℹ️ PLK вказує причину, пов’язану зі составом: {r} — обіг вище — наше припущення з розкладу","rotWhyNo":"ℹ️ PLK вказує причину, пов’язану зі составом: {r}","rotHist":"состав, імовірно, прибув на станцію {st} як {tr}{d} (перевірено перед відправленням)"}};
  // ===== TODO 171 (8.12): autobus zastępczy z rozkładu PLK (peron „BUS”) — z pól `bus` przy stacjach w /api/train-details =====
  // [nazwa, plakietka w planerze]; odcinek = { from, to, all } jak leg.bus z /api/planner
  var BX = {"pl":["autobus zastępczy","POCIĄG + AUTOBUS"],"en":["replacement bus","TRAIN + BUS"],"de":["Ersatzbus","ZUG + BUS"],"cs":["náhradní autobus","VLAK + AUTOBUS"],"es":["autobús de sustitución","TREN + AUTOBÚS"],"uk":["замінний автобус","ПОТЯГ + АВТОБУС"]};
  function isBus(p) { return /^BUS\b/i.test(String(p || "").trim()); }
  function busOf(route, bi, ai) {
    var a = -1, b = -1, n = 0; route = route || [];
    if (bi < 0 || ai <= bi) return null;
    for (var k = bi; k < ai && route[k + 1]; k++) if ((route[k].bus & 2) || (route[k + 1].bus & 1)) { if (a < 0) a = k; b = k + 1; n++; }
    return a < 0 ? null : { from: route[a].stationName, to: route[b].stationName, all: n === ai - bi };
  }
  function busText(b, lang) { return b ? "🚌 " + (BX[lang] || BX.pl)[0] + (b.from && b.to ? " " + b.from + " – " + b.to : "") : ""; }
  function busBadge(b, lang) { var x = BX[lang] || BX.pl; return b ? "🚌 " + (b.all ? x[0].toUpperCase() : x[1]) : ""; }
  function busName(lang) { return "🚌 " + (BX[lang] || BX.pl)[0]; }
  function gx(lang, k, p) { var d = GX[lang] || GX.pl, s = d[k] != null ? d[k] : GX.pl[k]; return p ? fill(s, p) : s; }

  // ===== TODO 75: czy pociąg poczeka na spóźniony dowożący =====
  // Statystyka z tablic (data/czekanie.json, skrypt notatki/skrypty/czekanie.mjs): pary[stacja|D|F] i linie[stacja|lD|lF]
  // = [przypadków zagrożonej przesiadki, ile razy D czekał, najdłuższe czekanie min]. Najpierw para pociągów (≥ 2 przypadki),
  // potem para linii (≥ 3). „S1 KŁODNICA” → S1.
  function lineOf(n) { var m = String(n || "").match(/^S\d+/); return m ? m[0] : String(n || "").trim(); }
  // 30.11 (TODO 39): od 13.12.2026 nowy rozkład — numery pociągów się zmieniają, a część numerów dostaje INNY pociąg
  // (np. 40126: KŁODNICA 18:01 → kurs o 16:02). Pary pociągów zebrane przed zmianą wtedy pomijamy (paryOd = pierwszy dzień
  // danych par; skrypt czekanie.mjs po zmianie liczy pary tylko z nowego rozkładu). Pary LINII (S1 na S8) zostają.
  var TT_CHANGE = "2026-12-13";
  function pairsValid(stats) {
    var today; try { today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date()); } catch (e) { today = new Date().toISOString().slice(0, 10); }
    return !(today >= TT_CHANGE && String(stats.paryOd || stats.od || "") < TT_CHANGE);
  }
  function waitHint(stats, station, numB, numA, lineB, lineA) {
    if (!stats) return null;
    var p = pairsValid(stats) && stats.pary && stats.pary[station + "|" + numB + "|" + numA];
    if (p && p[0] >= 2) return { n: p[0], w: p[1], max: p[2], level: "pair" };
    var l = lineB && lineA && stats.linie && stats.linie[station + "|" + lineB + "|" + lineA];
    if (l && l[0] >= 3) return { n: l[0], w: l[1], max: l[2], level: "line", lineB: lineB, lineA: lineA };
    return null;
  }
  // Tekst podpowiedzi (needWait = o ile min D musiałby poczekać). Statystyka z obserwacji tablic, nie od PLK.
  function waitText(t, lang) {
    var h = t && t.wait; if (!h) return "";
    var who = h.level === "pair" ? gx(lang, "waitPair", { b: trainLabel(t.trainB), a: trainLabel(t.trainA) }) : gx(lang, "waitLine", { lb: h.lineB, la: h.lineA });
    var stat = gx(lang, "waitStat", { w: h.w, n: h.n });
    if (!h.w) return gx(lang, "waitNo", { st: t.station, who: who, stat: stat });
    var s = gx(lang, "waitYes", { st: t.station, who: who, stat: stat, max: h.max });
    if (t.needWait > 0 && t.needWait > h.max) s += gx(lang, "waitLonger", { n: t.needWait });
    else if (t.needWait > 0 && h.w / h.n >= 0.5) s += gx(lang, "waitChance");
    return s + ".";
  }

  // ===== TODO 88: obieg składu =====
  // Ten sam skład zwykle wraca: pociąg kończy bieg na stacji początkowej naszego kursu, a potem jedzie
  // z powrotem jako nasz (23.11: S8 40423 → Lubliniec, odwołany „Awaria taboru”; potem S8 40474 z Lublińca).
  // Z tablicy stacji początkowej z przyjazdami (/api/departures?arrivals=1) bierzemy OSTATNI pociąg tego samego
  // przewoźnika i linii, który kończy tam bieg 3–60 min przed naszym odjazdem. To przybliżenie (PLK nie podaje
  // obiegów), więc w tekście „prawdopodobnie”.
  // Zapytanie o tablicę — tylko gdy nasz kurs jeszcze nie wyruszył, a do odjazdu z początku trasy jest ≤ 120 min.
  function rotationQuery(data, date, started) {
    if (!data || data.error || !Array.isArray(data.route) || !data.route.length || (!started && data.lastConfirmedStation)) return null;
    if (data.route[0].noOps) return null;   // 19.12: start za granicą — PLK nie ma tablicy tej stacji, obiegu nie ustalimy
    var o0 = data.route[0], dep = hm(o0.plannedDeparture || o0.plannedTime), n = warsawNow();
    if (dep == null || !o0.stationName || date !== n.date || (started ? n.min < dep : n.min < dep - 120 || n.min > dep + 5)) return null;
    return { station: o0.stationName, date: date, time: fmt(Math.max(0, dep - 75)), limit: "40", arrivals: "1" };
  }
  // TODO 108 (7.12): pary obiegu z komunikatów Kolei Śląskich („z powodu wtórności opóźnienia pociągu nr X”), data/obiegi.json
  // (skrypt notatki/skrypty/obiegi.mjs, co noc). Mają pierwszeństwo przed regułą „ta sama linia”, ale tylko, gdy X tego dnia
  // naprawdę kończy bieg na stacji początkowej przed naszym odjazdem.
  var ROT_PAIRS = null;
  function setRotPairs(j) { ROT_PAIRS = j && j.pary ? j.pary : null; }
  function rotKnown(rows, trainNum, dep) {
    var pk = ROT_PAIRS && ROT_PAIRS[String(trainNum)], best = null, bn = 0, bt = 0;
    if (pk) rows.forEach(function (r) {
      var n = r.terminates ? pk[String(r.train)] : 0; if (!n) return;
      var pa = hm(r.plannedArrivalTime || r.plannedTime);
      if (pa == null || pa > dep - 1 || pa < dep - 75) return;
      if (!best || n > bn || (n === bn && pa > bt)) { best = r; bn = n; bt = pa; }
    });
    return best;
  }
  // hint = { name } z danych kursu — gdy nasz pociąg zniknął z tablicy (jak 40474 23.11), dopasowanie po samej linii.
  function rotationFrom(rows, trainNum, depTime, hint) {
    rows = Array.isArray(rows) ? rows : [];
    var dep = hm(depTime); if (dep == null) return null;
    var own = rows.filter(function (r) { return !r.terminates && String(r.train) === String(trainNum); })[0]
      || (hint && hint.name ? { carrier: "", name: hint.name } : null);
    var known = rotKnown(rows, trainNum, dep);
    if (!known && (!own || (!own.carrier && !own.name))) return null;
    var best = known;
    if (!known) rows.forEach(function (r) {
      if (!r.terminates || (own.carrier && r.carrier !== own.carrier) || (own.name && r.name !== own.name)) return;
      var pa = hm(r.plannedArrivalTime || r.plannedTime);
      if (pa == null || pa > dep - 3 || pa < dep - 60) return;
      if (!best || pa > hm(best.plannedArrivalTime || best.plannedTime)) best = r;
    });
    // 2.12 (notatka wrio24, błąd kl. B): Os 40211 S82 z Chorzowa Batorego — przed nim kończyły tylko S8 i S9 (te same składy
    // Kolei Śląskich), więc reguła „ta sama linia” nic nie znajdowała. Gdy brak tej samej linii: najpóźniejszy kurs tego samego
    // przewoźnika, oznaczony jako przypuszczenie.
    var other = false;
    if (!best && own.carrier && own.name) rows.forEach(function (r) {
      if (!r.terminates || r.carrier !== own.carrier) return;
      var pa0 = hm(r.plannedArrivalTime || r.plannedTime);
      if (pa0 == null || pa0 > dep - 3 || pa0 < dep - 60) return;
      if (!best || pa0 > hm(best.plannedArrivalTime || best.plannedTime)) { best = r; other = true; }
    });
    if (!best) return null;
    var pa = hm(best.plannedArrivalTime || best.plannedTime), turn = dep - pa;
    var ra = hm(best.arrivalTime || best.time); if (ra == null) ra = pa;
    var cancelled = String(best.status || "").toUpperCase() === "X";
    var minTurn = Math.min(5, turn), exp = cancelled ? 0 : Math.max(0, ra + minTurn - dep);
    return { train: String(best.train), label: [best.name || best.category || "", best.train].filter(Boolean).join(" "),
      plannedArr: fmt(pa), arr: fmt(ra), delay: Math.max(0, ra - pa), cancelled: cancelled, expDelay: exp, turn: turn, reason: best.disruptionReason || "",
      dep: fmt(dep), other: other, src: best.arrivalSource || "", status: String(best.status || "").toUpperCase(), scheduleId: best.scheduleId || "", orderId: best.orderId || "" };
  }
  // 24.11 (notatka): obieg „na żywo” — bieg poprzedniego kursu (train-details): gdzie jest, opóźnienie na naszej stacji
  // początkowej (potwierdzone / prognoza), czy wyruszył, czy nie odwołany. Uaktualnia rot.
  function rotationLive(rot, d, stationName) {
    if (!rot || !d || d.error || !Array.isArray(d.route) || !d.route.length) return rot;
    var i = findStop(d.route, stationName, 0); if (i < 0) i = d.route.length - 1;
    var st = d.route[i], ad = stopDelay(st, d, "arr"), pa = hm(rot.plannedArr), dep = hm(rot.dep);
    var o0 = d.route[0];
    rot.live = { started: !!d.lastConfirmedStation, where: d.lastConfirmedStation || "", whereTime: d.lastConfirmedTime || "", arrived: st.status === "confirmed",
      src: ad.source, from: o0.stationName || "", fromDep: o0.plannedDeparture || o0.plannedTime || "" };
    if (isCancelled(d) || partialCancel(d, Math.max(0, i - 1), i, true) || likelyCancelled(d, o0)) rot.cancelled = true;
    if (ad.delay != null && pa != null) {
      rot.delay = Math.max(0, ad.delay); rot.arr = fmt(pa + rot.delay);
      rot.expDelay = rot.cancelled ? 0 : Math.max(0, pa + rot.delay + Math.min(5, rot.turn) - dep);
    }
    return rot;
  }
  // Cały łańcuch (do 2 ogniw): tablica stacji początkowej → poprzedni kurs → jego bieg; gdy jeszcze nie wyruszył —
  // ten sam krok dla niego (skład wcześniej). getBoard(q) i getTrain(rot, date) zwracają Promise z JSON-em.
  // TODO 369 (29.12, notatka mcv3k6): nasz pociąg już odjechał, a „ten skład” przyjechał dopiero później → to nie on (IC 38114 vs UA02).
  function rotationImpossible(rot, rd) {
    var r = rd && rd.route;
    if (!rot || !r || !r.length || !r.some(function (s) { return s.status === "confirmed"; })) return false;
    var went = hm(r[0].actualDeparture || r[0].plannedDeparture || r[0].plannedTime), came = hm(rot.arr);
    if (went == null || came == null) return false;
    var d = (came - went + 1440) % 1440;
    return d > 0 && d < 720;
  }
  function rotationResolve(rd, legNum, date, getBoard, getTrain, started) {
    var q = rotationQuery(rd, date, started); if (!q) return Promise.resolve(null);
    return getBoard(q).then(function (b) {
      var rot = rotationFrom(b && b.departures, legNum || rd.train, rd.route[0].plannedDeparture || rd.route[0].plannedTime, { name: rd.name });
      if (!rot || !rot.orderId) return rotationImpossible(rot, rd) ? null : rot;
      return getTrain(rot, date).then(function (d) {
        rotationLive(rot, d, q.station);
        if (rotationImpossible(rot, rd)) return null;
        if (started) { rot.expDelay = 0; return rot; }   // nasz pociąg już jedzie — „Twój pociąg może odjechać później” nie ma sensu
        if (!d || !rot.live || rot.live.started || rot.cancelled) return rot;
        var q2 = rotationQuery(d, date); if (!q2) return rot;
        return getBoard(q2).then(function (b2) {
          var p = rotationFrom(b2 && b2.departures, rot.train, d.route[0].plannedDeparture || d.route[0].plannedTime, { name: d.name });
          if (p) {
            rot.prev = p;
            // poprzednie ogniwo spóźnione → nasz poprzedni kurs ruszy później → szacunek dla nas
            if (!p.cancelled && p.expDelay > 0) { var pa2 = hm(rot.plannedArr), dp2 = hm(rot.dep); rot.expDelay = Math.max(rot.expDelay, pa2 + p.expDelay + Math.min(5, rot.turn) - dp2, 0); }
          }
          return rot;
        });
      });
    }).catch(function () { return null; });
  }
  // notatka 0uu1zy (2.12): przyczyna opóźnienia z PLK związana ze składem (np. „Wydłużone przygotowanie wagonów do drogi”)
  var SET_RX = /wagon|skład|sklad|przygotowan|obieg|tabor|lokomotyw|zestawieni|pojazd/i;
  function setReason(data) {
    var ds = (data && data.disruptions) || [];
    for (var k = 0; k < ds.length; k++) { var m = ds[k] && ds[k].message; if (m && SET_RX.test(m)) return m + (ds[k].stations && ds[k].stations.length ? " (" + ds[k].stations.join(", ") + ")" : ""); }
    return "";
  }
  // Jedna linijka o obiegu. Obieg to wyliczenie z rozkładu (który pociąg kończy na stacji początkowej tuż przed naszym),
  // nie informacja od PLK ani przewoźnika.
  // o.hedge (notatka 0uu1zy, 2.12, profil autora): „prawdopodobnie” wprost w tekście
  function rotationLine(rot, originName, lang, o) {
    if (!rot) return "";
    var hg = !!(o && o.hedge);
    var s = gx(lang, hg ? "rotP" : "rot", { st: originName, tr: rot.label }), lv = rot.live, dl = rot.delay ? " (+" + rot.delay + ")" : "";
    if (lv && lv.from) s += gx(lang, "rotStart", { from: lv.from, dep: lv.fromDep });
    if (rot.cancelled) s += gx(lang, "rotCan");
    else if (lv && lv.arrived) s += gx(lang, "rotArrived", { t: rot.arr, d: dl });
    else if (lv && lv.started) s += gx(lang, "rotRun") + (lv.where ? gx(lang, "rotLast", { w: lv.where + (lv.whereTime ? " " + lv.whereTime : "") }) : "") + gx(lang, "rotEta", { t: rot.arr }) + (rot.delay ? dl : gx(lang, "rotPlan"));
    else if (lv) s += gx(lang, "rotNotYet") + (rot.prev ? gx(lang, "rotPrev", { tr: rot.prev.label + (rot.prev.cancelled ? gx(lang, "rotCan") : rot.prev.delay ? " +" + rot.prev.delay + " min" : "") }) : "");
    else s += rot.src === "actual" ? gx(lang, "rotArrived", { t: rot.arr, d: dl }) : rot.src === "forecast" ? gx(lang, "rotFc", { t: rot.arr }) : gx(lang, "rotSched", { t: rot.plannedArr });
    if (rot.other) s += gx(lang, hg ? "rotOtherP" : "rotOther");
    s += gx(lang, "rotTurn", { n: Math.max(0, rot.turn - (rot.delay || 0)) });
    if (rot.expDelay >= 5 && !rot.cancelled) s += gx(lang, "rotYour", { n: rot.expDelay });
    return s;
  }
  // Czy obieg zagraża kursowi, który jeszcze nie wyruszył.
  function rotationRisk(x) { return !!(x && !x.noData && !x.started && x.rotation && (x.rotation.cancelled || x.rotation.expDelay >= 5 || (x.rotation.prev && x.rotation.prev.cancelled))); }
  var ROT_TX = {
    pl: { can: "🔁 {tr}: skład prawdopodobnie przyjeżdża do stacji {st} jako {in}, który jest odwołany{why}. Twój pociąg może zostać odwołany albo opóźniony.",
      late: "🔁 {tr}: skład prawdopodobnie przyjeżdża do stacji {st} jako {in} z opóźnieniem +{d} min (przyjazd {arr}). Twój pociąg może odjechać ok. {e} min później." },
    en: { can: "🔁 {tr}: the train set probably arrives at {st} as {in}, which is cancelled{why}. Your train may be cancelled or delayed.",
      late: "🔁 {tr}: the train set probably arrives at {st} as {in}, +{d} min late (arr. {arr}). Your train may leave about {e} min late." },
    de: { can: "🔁 {tr}: die Garnitur kommt wahrscheinlich nach {st} als {in}, der ausfällt{why}. Dein Zug kann ausfallen oder sich verspäten.",
      late: "🔁 {tr}: die Garnitur kommt wahrscheinlich nach {st} als {in}, +{d} Min. (Ankunft {arr}). Dein Zug fährt evtl. ca. {e} Min. später." },
    cs: { can: "🔁 {tr}: souprava nejspíš přijíždí do {st} jako {in}, který je zrušen{why}. Tvůj vlak může být zrušen nebo zpožděn.",
      late: "🔁 {tr}: souprava nejspíš přijíždí do {st} jako {in} se zpožděním +{d} min (příjezd {arr}). Tvůj vlak může odjet asi o {e} min později." },
    es: { can: "🔁 {tr}: la composición probablemente llega a {st} como {in}, que está cancelado{why}. Tu tren puede cancelarse o retrasarse.",
      late: "🔁 {tr}: la composición probablemente llega a {st} como {in} con +{d} min (llega {arr}). Tu tren puede salir unos {e} min tarde." },
    uk: { can: "🔁 {tr}: состав, імовірно, прибуває до {st} як {in}, який скасовано{why}. Твій поїзд можуть скасувати або затримати.",
      late: "🔁 {tr}: состав, імовірно, прибуває до {st} як {in} із затримкою +{d} хв (прибуття {arr}). Твій поїзд може відправитися бл. на {e} хв пізніше." }
  };
  function rotationText(conn, res, lang) {
    var i = -1; res.legs.forEach(function (x, k) { if (i < 0 && rotationRisk(x)) i = k; });
    if (i < 0) return "";
    var t = ROT_TX[lang] || ROT_TX.pl, x = res.legs[i], ro = x.rotation, l = conn.legs[i];
    var st = (l && l._originName) || x.originName || "";
    return fill(ro.cancelled ? t.can : t.late, { tr: trainLabel(l.train), st: st, in: ro.label, d: ro.delay, arr: ro.arr, e: ro.expDelay, why: ro.reason ? " (" + ro.reason + ")" : "" });
  }

  // Id połączenia — z daty i kursów, więc ten sam wynik dodany dwa razy
  // (albo z dwóch urządzeń) to ta sama pozycja, nie duplikat.
  function connectionId(date, legs) {
    return date + "|" + legs.map(function (l) { return (l.mode === "gzm" ? "g" + (l.trip || "") : (l.scheduleId || "") + "-" + (l.orderId || "")) + "@" + norm(l.board && l.board.stationName); }).join(">");
  }

  // Z wyniku planera ({legs, …} + zapytanie) — tylko to, co potrzebne do pilnowania.
  function fromItinerary(it, query) {
    var legs = (it.legs || []).map(function (l) {
      // 13.12 (TODO 221): pociąg w Czechach/na Słowacji (zagranica.js) — sam rozkład, jak MLD („zgL:” obok „krkL:”)
      if (l.zg) return { mode: "gzm", trip: "zgL:" + l.zg.trip, kind: "rail", zg: { trip: l.zg.trip, date: l.zg.date, b: l.zg.b, a: l.zg.a },
        train: { category: (l.train && l.train.category) || "", number: (l.train && l.train.number) || "", name: (l.train && l.train.name) || "", carrier: (l.train && l.train.carrier) || undefined },
        board: { stationName: l.board.stationName, time: l.board.time, code: l.zg.b }, alight: { stationName: l.alight.stationName, time: l.alight.time, code: l.zg.a, nextDay: !!l.alight.nextDay } };
      return {
        train: { category: (l.train && l.train.category) || "", number: (l.train && l.train.number) || "", name: (l.train && l.train.name) || "", carrier: (l.train && l.train.carrier) || undefined },
        scheduleId: String(l.scheduleId || ""), orderId: String(l.orderId || ""), trainOrderId: String(l.trainOrderId || ""),
        board: { stationName: l.board.stationName, stationId: l.board.stationId || "", time: l.board.time, platform: l.board.platform || "" },
        alight: { stationName: l.alight.stationName, stationId: l.alight.stationId || "", time: l.alight.time, nextDay: !!l.alight.nextDay },
        bus: l.bus || undefined
      };
    });
    return {
      id: connectionId(query.date, legs),
      date: query.date,
      from: legs.length ? legs[0].board.stationName : (query.from || ""),
      to: legs.length ? legs[legs.length - 1].alight.stationName : (query.to || ""),
      legs: legs,
      source: "planner",
      createdAt: new Date().toISOString()
    };
  }

  // Okno pilnowania: od (pierwszy odjazd − leadMin) do przyjazdu na cel + 60 min
  // (bufor na opóźnienie; wcześniej i tak kończy „dojechał”).
  function timeWindow(conn, leadMin) {
    var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(conn.date || "");
    if (!d || !conn.legs || !conn.legs.length) return null;
    var base = Date.UTC(+d[1], +d[2] - 1, +d[3]);
    var dep = hm(conn.legs[0].board.time);
    var last = conn.legs[conn.legs.length - 1];
    var arr = hm(last.alight.time);
    if (dep == null || arr == null) return null;
    if (arr < dep || last.alight.nextDay) arr += 1440;
    // Czas „ścienny” Polski liczymy jako UTC + przesunięcie podane przez wywołującego.
    return { startMin: dep - (leadMin == null ? DEFAULTS.leadMin : leadMin), endMin: arr + 60, baseUtc: base };
  }
  // nowMin — minuty od północy dnia conn.date (czas lokalny Polski), może być > 1440.
  function isActive(conn, nowMin, leadMin) {
    var w = timeWindow(conn, leadMin);
    return !!w && nowMin >= w.startMin && nowMin <= w.endMin;
  }

  // Odczyt jednej nogi z danych biegu pociągu.
  // ===== TODO 185 (19.12): nocne pociągi. PLK zna kurs po dniu, w którym pociąg WYRUSZYŁ ze stacji początkowej (operatingDate),
  // a połączenie ma datę pierwszego odjazdu. addDays — data ± n dni; legDate — dzień wsiadania na odcinek i (po północy w trakcie
  // podróży: następny); nightBack — ile razy pociąg minął północ przed stacją wsiadania (wg planowych godzin biegu) — o tyle dni
  // wcześniej jest jego dzień kursu.
  function addDays(date, n) {
    var t = Date.parse(String(date || "") + "T12:00:00Z"); if (isNaN(t)) return date;
    return new Date(t + n * 86400000).toISOString().slice(0, 10);
  }
  function legDate(conn, i) {
    var legs = (conn && conn.legs) || [], off = 0, last = null;
    for (var k = 0; k <= i && k < legs.length; k++) {
      var b = hm(legs[k].board && legs[k].board.time);
      if (b != null) { if (last != null && b < last) off++; last = b; }
      if (k < i) { var a = hm(legs[k].alight && legs[k].alight.time); if (a != null) { if (last != null && (a < last || legs[k].alight.nextDay)) off++; last = a; } }
    }
    return addDays(conn.date, off);
  }
  function nightBack(data, leg) {
    var r = data && Array.isArray(data.route) ? data.route : null; if (!r || !r.length) return 0;
    var bi = leg && leg.board ? findStop(r, leg.board.stationName, 0) : -1; if (bi < 0) return 0;
    var n = 0, last = null;
    for (var k = 0; k <= bi; k++) {
      var s = r[k], ts = k === bi ? [s.plannedDeparture || s.plannedTime || s.plannedArrival] : [s.plannedArrival, s.plannedDeparture || s.plannedTime];
      ts.forEach(function (x) { var m = hm(x); if (m == null) return; if (last != null && m < last - 60) n++; last = m; });   // −60: drobne cofnięcia w danych to nie północ
    }
    return n;
  }
  // TODO 308: dzień kursu nocnego pociągu dla stacji użytkownika „teraz” (Moje pociągi i ich powiadomienia).
  // null = pociąg nie przekracza północy przed tą stacją (bierzemy kurs jak dotąd). Kurs, który miał tu być do 4 h temu, jest
  // jeszcze bieżący; później chodzi o następny (wieczorem — pociąg z dzisiejszej nocy, nie ten z rana).
  function nightRunDate(data, station, today, nowMin) {
    var back = nightBack(data, { board: { stationName: station } }); if (back <= 0) return null;
    if (today == null || nowMin == null) { var n = warsawNow(); today = n.date; nowMin = n.min; }
    var s = data.route[findStop(data.route, station, 0)], t = hm(s.plannedDeparture || s.plannedTime || s.plannedArrival); if (t == null) return null;
    var diff = nowMin - t;
    return addDays(today, (diff > 240 ? 1 : diff <= -1200 ? -1 : 0) - back);
  }
  function findStop(route, name, fromIdx) {
    var n = norm(name);
    for (var i = fromIdx || 0; i < (route || []).length; i++) if (norm(route[i].stationName) === n) return i;
    return -1;
  }
  // TODO 229 (B): „jedź dalej tym samym pociągiem” — stacje za stacją wysiadania z godziną wg danych o ruchu (do 45 min, najwyżej 8).
  // Pusto, gdy: brak danych, pociąg odwołany, już odjechał ze stacji wysiadania. Pomijamy zastępczy autobus, odcinek odwołany i część za granicą.
  function stayStops(leg, data) {
    var r = readLeg(leg, data); if (!leg || leg.mode === "gzm" || r.noData || r.cancelled) return [];
    var route = data.route, bi = r.boardIdx, ai = findStop(route, leg.alight.stationName, bi + 1), a = route[ai];
    if (r.posIdx > ai || (a.status === "confirmed" && a.actualDeparture)) return [];
    var out = [], t0 = hm(String(r.plannedArr || "").slice(0, 5)), prev = t0, last = t0 + (r.delayArr || 0); if (t0 == null) return [];
    for (var i = ai + 1; i < route.length && out.length < 8; i++) {
      var s = route[i], p = hm(String(s.plannedArrival || s.plannedTime || s.plannedDeparture || "").slice(0, 5));
      if (p == null) continue;
      while (p < prev - 720) p += 1440;
      if (p < prev || p - t0 > 45 || s.noOps || isBus(s.platform) || partialCancel(data, ai, i)) break;
      prev = p;
      var d = stopDelay(s, data, "arr").delay; last = Math.max(last, p + (d == null ? r.delayArr || 0 : d));
      out.push({ name: s.stationName, t: last });
    }
    return out;
  }
  // Tylko propozycje szybsze niż najlepszy dojazd ze stacji przesiadki; ten sam dalszy przejazd z dwóch stacji → bliższa (krótszy bilet).
  function stayBest(list, baseArr, n) {
    var seen = {};
    return (list || []).filter(function (x) { return x && (baseArr == null || x.arr < baseArr); })
      .filter(function (x) { var k = x.key || x.station; if (seen[k]) return false; seen[k] = 1; return true; })
      .sort(function (x, y) { return x.arr - y.arr; }).slice(0, n || 2);
  }
  // TODO 147: JEDNA zasada opóźnienia na stacji dla Pilnowanych i Moich pociągów (eksport G.stopDelay).
  // Opóźnienie na stacji: potwierdzone → rzeczywiste; dalej → prognoza PLK;
  // bez prognozy → bieżące opóźnienie pociągu (jeśli już jedzie), inaczej 0.
  function stopDelay(stop, data, kind) {
    if (!stop) return { delay: null, source: "none" };
    var started = !!(data && data.lastConfirmedStation);
    if (stop.status === "confirmed") {
      var c = kind === "arr" ? num(stop.arrivalDelay) : num(stop.departureDelay);
      if (c == null) c = num(stop.delay);
      return { delay: c == null ? 0 : c, source: "confirmed" };
    }
    var f = kind === "arr" ? num(stop.forecastArrivalDelay) : num(stop.forecastDepartureDelay);
    if (f != null) return { delay: f, source: "forecast" };
    if (started) return { delay: num(data.delay) || 0, source: "current" };
    return { delay: 0, source: "notStarted" };
  }
  function readLeg(leg, data) {
    // Odcinek GZM (autobus/tramwaj): data = { gzm: true, t: [stop_sequence, opóźnienie s, …] | null }
    // z /api/gzm-rt. Bez danych na żywo — rozkład (to nie „brak danych”).
    if (leg.mode === "gzm") {
      var gt = data && data.t, cx = !!(gt && gt[1] === "X"), gd = gt && !cx ? Math.round((gt[1] || 0) / 60) : 0;
      // TODO 161: gt[5] === "fc" — prognoza z brygady (autobus jeszcze jedzie poprzednim kursem), kurs nie ruszył
      var fcb = !!(gt && gt[5] === "fc"), src = fcb ? "fcBlock" : gt ? "live" : "sched";
      return { noData: false, gzm: true, cancelled: cx, started: !!gt && !fcb && gt[5] !== "st", boarded: false, arrived: false,
        plannedDep: leg.board.time, plannedArr: leg.alight.time, delayDep: gd, delayArr: gd, depSource: src, arrSource: src, platformDep: "", platformArr: "" };
    }
    if (!data || data.error || !Array.isArray(data.route) || !data.route.length) return { noData: true };
    var bi = findStop(data.route, leg.board.stationName, 0);
    var ai = findStop(data.route, leg.alight.stationName, bi < 0 ? 0 : bi + 1);
    if (bi < 0 || ai < 0) return { noData: true };
    var b = data.route[bi], a = data.route[ai];
    var dep = stopDelay(b, data, "dep"), arr = stopDelay(a, data, "arr");
    // 27.11 (notatka „jeszcze stoi”): ostatnia potwierdzona stacja na trasie — gdy jest ZA stacją wsiadania, pociąg już
    // odjechał, nawet jeśli PLK nie potwierdziło samej stacji wsiadania
    var lastIdx = -1; data.route.forEach(function (s, k) { if (s.status === "confirmed") lastIdx = k; });
    var lastSt = lastIdx >= 0 ? data.route[lastIdx] : null;
    var pc = partialCancel(data, bi, ai), lk = !isCancelled(data) && !pc && likelyCancelled(data, b);
    return {
      noData: false,
      cancelled: isCancelled(data) || !!pc || lk,
      cancelSection: pc || null,
      cancelLikely: lk,
      rotation: data._rot || null, rotTried: !!data._rotTried, setReason: setReason(data),
      originName: data.route[0].stationName || "",
      line: lineOf(data.name),
      started: !!data.lastConfirmedStation,
      boarded: b.status === "confirmed" || lastIdx > bi,
      posIdx: lastIdx, boardIdx: bi, posName: lastSt ? lastSt.stationName || "" : "", posTime: lastSt ? lastSt.actualTime || lastSt.actualDeparture || lastSt.actualArrival || "" : "",
      // TODO 147 (notatka 3.12 m1bx3d): opóźnienie NA ostatniej potwierdzonej stacji — do „ostatnio: X · +N”
      posDelay: lastSt ? stopDelay(lastSt, data, "dep").delay : null,
      arrived: a.status === "confirmed",
      plannedDep: b.plannedDeparture || b.plannedTime || leg.board.time,
      plannedArr: a.plannedArrival || a.plannedTime || leg.alight.time,
      delayDep: dep.delay, depSource: dep.source,
      delayArr: arr.delay, arrSource: arr.source,
      boardNoOps: !!b.noOps,
      bus: busOf(data.route, bi, ai),
      platformDep: b.platform && b.platform !== "-" ? String(b.platform) : "",
      platformArr: a.platform && a.platform !== "-" ? String(a.platform) : "",
      // 19.12 (Ex 43016 Praha → Kraków): pociąg rusza za granicą, PLK ma dane dopiero od granicy (noOps z /api/train-details)
      abroad: abroadOf(data.route, bi)
    };
  }
  function abroadOf(route, bi) {
    if (!route[0] || !route[0].noOps || route.some(function (s) { return s.status === "confirmed"; })) return null;
    var k = 0; while (k < route.length && route[k].noOps) k++;
    var pf = route[k];
    return { origin: route[0].stationName || "", originDep: route[0].plannedDeparture || route[0].plannedTime || "", board: !!(route[bi] && route[bi].noOps),
      plkFrom: pf ? pf.stationName || "" : "", plkTime: pf ? pf.plannedArrival || pf.plannedTime || "" : "" };
  }

  // Jedna przesiadka: A przyjeżdża na X, B odjeżdża z X.
  // zapas planowy = plan. odjazd B − plan. przyjazd A
  // zapas rzeczywisty = (plan. odjazd B + opóźn. B) − (plan. przyjazd A + opóźn. A)
  // OSTROŻNIE: opóźnienie B może zostać nadrobione — jeśli przesiadka wychodzi
  // TYLKO dzięki opóźnieniu B, status jest najwyżej 🟡 („zdążysz, jeśli B nie nadrobi”).
  // ===== 26.11 (od 15:00): JEDNA zasada przesiadek wszędzie — zapas = czas między przyjazdem a odjazdem − przejście
  // (zmiana peronu +2, inna stacja +5, dojście pieszo z mapy); <0 za mało, 0–1 na granicy, 2–4 na styk, 5+ zapas.
  var UNIFY_AT = Date.parse("2026-11-26T16:00:00+01:00");
  // 7.12 (decyzja autora, dla wszystkich od 17:00): „Minimalny czas na przesiadkę” z ustawień Pilnowanych, gdy większy niż domyślne
  // 3 min — pociąg → pociąg z krótszym czasem to 🟡 (nie 🔴: 🔴 nadal dopiero, gdy naprawdę nie zdążysz). Gdy już rozkład daje mniej
  // niż minimum, punktualne połączenie zostaje 🟢, a 🟡 pojawia się, gdy opóźnienie skróci przesiadkę. Po przyjeździe pociągu A nie działa.
  var USERMIN_AT = Date.parse("2026-12-07T17:00:00+01:00");
  function unifyOn() { return Date.now() >= UNIFY_AT; }
  function xferClass(r) { return r == null || !isFinite(r) ? "nodata" : r < 0 ? "broken" : r <= 1 ? "edge" : r < 5 ? "risk" : "ok"; }
  function evalTransfer(legA, legB, rA, rB, minTransfer, x2) {
    var station = legA.alight.stationName;
    var stationChange = norm(legA.alight.stationName) !== norm(legB.board.stationName);
    var plannedA = hm((rA && !rA.noData && rA.plannedArr) || legA.alight.time);
    var plannedB = hm((rB && !rB.noData && rB.plannedDep) || legB.board.time);
    if (plannedA == null || plannedB == null) return { station: station, status: "nodata" };
    if (plannedB < plannedA - 720) plannedB += 1440; // przez północ
    var plannedSlack = plannedB - plannedA;
    var platformChange = !!(rA && rB && !rA.noData && !rB.noData && rA.platformArr && rB.platformDep && rA.platformArr !== rB.platformDep);
    var uni = unifyOn();
    var need = (uni ? 0 : minTransfer) + (platformChange ? PLATFORM_EXTRA : 0) + (stationChange ? STATION_EXTRA : 0);
    // przesiadka z udziałem GZM: potrzebny czas = dojście (peron ↔ przystanek, słupek ↔ słupek), zapisane w odcinku B
    if (legA.mode === "gzm" || legB.mode === "gzm" || legB.walkBefore != null) {
      platformChange = false; stationChange = false;
      need = Math.max(1, legB.walkBefore != null ? legB.walkBefore : minTransfer);
    }
    var out = {
      station: station, toStation: legB.board.stationName, stationChange: stationChange, platformChange: platformChange,
      platformArr: rA && rA.platformArr || "", platformDep: rB && rB.platformDep || "",
      plannedSlack: plannedSlack, need: need,
      trainA: legA.train, trainB: legB.train, lineA: (rA && !rA.noData && rA.line) || "", lineB: (rB && !rB.noData && rB.line) || "",
      plannedArrA: fmt(plannedA), plannedDepB: fmt(plannedB)
    };
    if (rA && !rA.noData && rA.cancelled) { out.status = "cancelled"; out.cancelledTrain = "A"; return out; }
    if (rB && !rB.noData && rB.cancelled) { out.status = "cancelled"; out.cancelledTrain = "B"; return out; }
    if (!rA || rA.noData || !rB || rB.noData) { out.status = "nodata"; return out; }
    var dA = rA.delayArr || 0, dB = Math.max(0, rB.delayDep || 0);
    out.delayA = dA; out.delayB = dB; out.delaySourceA = rA.arrSource; out.delaySourceB = rB.depSource;
    out.slack = plannedSlack + dB - dA;
    out.slackWithoutB = plannedSlack - dA;
    var margin = uni ? SAFE_MARGIN : (SOFT_MARGIN ? Math.min(SAFE_MARGIN, Math.max(0, dA)) : SAFE_MARGIN);
    out.onlyThanksToB = dB > 0 && out.slackWithoutB < need + margin && out.slack >= need;
    out.etaA = fmt(plannedA + dA);
    if (out.slack < need) out.status = "broken";
    else if (out.slack < need + margin || out.onlyThanksToB) out.status = "risk";
    else out.status = "ok";
    // B już odjechał, a A jeszcze nie dojechał — po przesiadce.
    if (rB.boarded && !rA.arrived && out.status !== "ok") out.status = "broken";
    out.bGone = !!(rB.boarded && !rA.arrived);
    if (x2) xferPhase(out, rA, rB, plannedA, plannedB, need, x2);
    if (uni && Date.now() >= USERMIN_AT && minTransfer > DEFAULTS.minTransfer && out.status === "ok" && !out.phase && !rA.arrived
      && legA.mode !== "gzm" && legB.mode !== "gzm" && legB.walkBefore == null && out.slack < Math.min(minTransfer, plannedSlack)) { out.status = "risk"; out.userMin = minTransfer; }
    return out;
  }
  // ===== TODO 129 (26.11, profil autora): status przesiadki zmienia się w miarę napływu danych PLK — od najwcześniejszej informacji:
  // (1) bWaits — PLK przesunęło odjazd B (prognoza) i to wystarcza na przejście → 🟡 „poczeka”;
  // (3) still  — A potwierdzony na stacji przesiadki, B jeszcze nie odjechał → 🟢/🟡 „jeszcze stoi”;
  // (4) held / heldTight — odjazd B potwierdzony po przyjeździe A → ✅ „dochowana” (koniec); gone — B odjechał przed A → ❌.
  // (2) mayWait — w evaluate(), ze statystyki czekania. Bez dodatkowych zapytań do PLK.
  function xferPhase(out, rA, rB, plannedA, plannedB, need, x2) {
    var tA = plannedA + (rA.delayArr || 0), bDep = plannedB + Math.max(0, rB.delayDep || 0);
    out.etaB = fmt(bDep);
    if (rA.arrived && rB.boarded) {
      var real = bDep - tA;
      out.realSlack = real;
      if (real >= 0) { out.phase = real >= need ? "held" : "heldTight"; out.status = "ok"; out.waited = Math.max(0, rB.delayDep || 0); }
      else { out.phase = "gone"; out.status = "broken"; }
      return;
    }
    // 27.11 (prośba): zapas wynika z opóźnienia B, ale jest duży (B musiałby nadrobić ≥ 10 min) → 🟢 z dopiskiem zamiast „na styk”
    // (poprawka 27.11 9:xx: liczone PRZED „jeszcze stoi” — wcześniej po przyjeździe A funkcja kończyła się bez złagodzenia)
    if (out.onlyThanksToB && out.slack - need >= SOFT_B) { out.softB = true; if (out.slack >= need + SAFE_MARGIN) out.status = "ok"; }
    if (rA.arrived && !rB.boarded) {
      // „jeszcze nie odjechał” tylko w okolicy odjazdu B (od 3 min przed) i świeżo po przyjeździe A — PLK potwierdza odjazd
      // z 1–2 min opóźnieniem; wcześniej B może jeszcze nawet nie przyjechać (27.11: OsP 40103 +88 min, jeszcze nie wyruszył)
      var nw = x2.now;
      if (typeof nw === "number" && nw >= bDep - 3 && nw <= Math.max(tA, bDep) + (x2.n342 ? 10 : 3)) {
        // po godzinie odjazdu bez potwierdzenia nie twierdzimy „nie odjechał” — PLK potwierdza z opóźnieniem (27.11 9:51: 40305)
        out.phase = nw >= bDep ? "unconf" : "still"; out.status = bDep - tA >= need ? "ok" : "risk";
        if (rB.posName && rB.posIdx >= 0 && rB.posIdx < rB.boardIdx) out.bLast = (rB.posName + " " + (rB.posTime || "")).trim();
      }
      return;
    }
    if (out.softB) return;
    if (rB.depSource === "forecast" && (rB.delayDep || 0) > 0 && out.slack >= need && out.onlyThanksToB) out.phase = "bWaits";
  }

  function worse(a, b) { return (RANK[b] || 0) > (RANK[a] || 0) ? b : a; }

  // TODO 342 / 371 (30.12, profil autora): czytelny początek alertu i ostrzeżenie, gdy PLK nie potwierdza odjazdu pociągu dowożącego
  var N342 = {
    pl: { head: "⚠️ Przesiadka zagrożona: {a} +{d} min — w {st} ok. {e}, {b} odjeżdża {t}.", noDep: "⚠️ {a} miał odjechać ze stacji {s} o {p} — PLK tego nie potwierdza. Jeśli ma już {n} min opóźnienia, przesiadka w {st} na {b} (odj. {t}) jest zagrożona." },
    en: { head: "⚠️ Connection at risk: {a} +{d} min — at {st} about {e}, {b} leaves {t}.", noDep: "⚠️ {a} was due to leave {s} at {p} — PLK has not confirmed it. If it is already {n} min late, the change at {st} to {b} (dep. {t}) is at risk." },
    de: { head: "⚠️ Anschluss gefährdet: {a} +{d} Min. — in {st} ca. {e}, {b} fährt um {t}.", noDep: "⚠️ {a} sollte {s} um {p} verlassen — PLK bestätigt das nicht. Bei schon {n} Min. Verspätung ist der Anschluss in {st} an {b} (ab {t}) gefährdet." },
    cs: { head: "⚠️ Přestup ohrožen: {a} +{d} min — v {st} asi {e}, {b} odjíždí {t}.", noDep: "⚠️ {a} měl odjet ze stanice {s} v {p} — PLK to nepotvrzuje. Pokud už má {n} min zpoždění, přestup v {st} na {b} (odj. {t}) je ohrožen." },
    es: { head: "⚠️ Transbordo en riesgo: {a} +{d} min — en {st} hacia las {e}, {b} sale a las {t}.", noDep: "⚠️ {a} debía salir de {s} a las {p} — PLK no lo confirma. Si ya lleva {n} min de retraso, el transbordo en {st} a {b} (sale {t}) está en riesgo." },
    uk: { head: "⚠️ Пересадка під загрозою: {a} +{d} хв — у {st} близько {e}, {b} відправляється {t}.", noDep: "⚠️ {a} мав відправитися зі станції {s} о {p} — PLK цього не підтверджує. Якщо запізнення вже {n} хв, пересадка в {st} на {b} (відпр. {t}) під загрозою." }
  };
  function noDepText(t, lang) {
    if (!t || !t.noDep) return "";
    return fill((N342[lang] || N342.pl).noDep, { a: trainLabel(t.trainA), s: t.noDep.s, p: t.noDep.p, n: t.noDep.n, st: t.station, b: trainLabel(t.trainB), t: fmt(hm(t.plannedDepB) + (t.delayB || 0)) });
  }
  // Pociąg dowożący po planowym odjeździe (≥ 4 min) bez potwierdzenia: przyjmujemy opóźnienie = minuty od planu − 2 (PLK potwierdza
  // z poślizgiem). Ostrzegamy („risk”) tylko, gdy takie opóźnienie zerwałoby przesiadkę.
  function noDepCheck(tr, legA, legB, rA, rB, minTransfer, now) {
    if (now == null || legA.mode === "gzm" || !rA || rA.noData || rA.cancelled || rA.boarded || rA.arrived || rA.abroad || rA.boardNoOps) return;
    if (tr.phase || (tr.status !== "ok" && tr.status !== "risk")) return;
    var p = hm(rA.plannedDep); if (p == null) return;
    var late = now - p; if (late < -720) late += 1440;
    var n = late - 2;
    if (late < 4 || late > 60 || n <= (rA.delayArr || 0)) return;
    var trial = evalTransfer(legA, legB, Object.assign({}, rA, { delayArr: n }), rB, minTransfer, null);
    if (trial.status !== "broken") return;
    tr.status = "risk"; tr.noDep = { s: legA.board.stationName, p: fmt(p), n: n };
  }

  // readings: tablica danych /api/train-details dla kolejnych nóg (null = brak).
  function evaluate(conn, readings, opts) {
    opts = opts || {};
    var minTransfer = opts.minTransfer != null ? opts.minTransfer : DEFAULTS.minTransfer;
    var legs = conn.legs || [];
    var r = legs.map(function (l, i) { return readLeg(l, readings[i]); });
    var transfers = [];
    var x2 = null;
    if (opts.xfer2) { var wn = warsawNow(); x2 = { now: opts.now != null ? opts.now : (conn.date === wn.date ? wn.min : null), n342: !!opts.n342 }; }
    for (var i = 0; i < legs.length - 1; i++) transfers.push(evalTransfer(legs[i], legs[i + 1], r[i], r[i + 1], minTransfer, x2));
    if (opts.n342 && x2) transfers.forEach(function (t, k) { noDepCheck(t, legs[k], legs[k + 1], r[k], r[k + 1], minTransfer, x2.now); });
    if (opts.waitStats) transfers.forEach(function (t, k) {
      if ((t.status !== "risk" && t.status !== "broken") || legs[k].mode === "gzm" || legs[k + 1].mode === "gzm") return;
      var rb = r[k + 1], ra = r[k];
      if (rb && rb.boarded) return;   // B już odjechał
      t.wait = waitHint(opts.waitStats, t.station, legs[k + 1].train && legs[k + 1].train.number, legs[k].train && legs[k].train.number, rb && rb.line, ra && ra.line);
      if (t.wait) t.needWait = Math.max(0, (t.need || 0) - (typeof t.slack === "number" ? t.slack : 0));
      // TODO 129 (2): pociąg zwykle/bywa, że czeka, a brakuje nie więcej niż jego najdłuższe czekanie → zamiast 🔴 „zagrożona”
      if (x2 && t.wait && t.status === "broken" && !t.phase && !(ra && ra.arrived) && t.wait.w > 0 && t.needWait > 0 && t.needWait <= t.wait.max) {
        t.status = "risk"; t.mayWait = t.wait.w / t.wait.n >= 0.5 ? (t.wait.n >= 5 ? "likely" : "few") : "maybe";   // TODO 174: „zwykle” dopiero od 5 przypadków
      }
    });
    var status = "ok";
    r.forEach(function (x) { if (x.noData) status = worse(status, "nodata"); else if (x.cancelled) status = worse(status, "cancelled"); else if (rotationRisk(x)) status = worse(status, "risk"); });
    transfers.forEach(function (t) { status = worse(status, t.status); });
    var last = r[r.length - 1];
    var done = !!(last && !last.noData && last.arrived);
    var lastLeg = legs[legs.length - 1];
    var eta = last && !last.noData ? fmt(hm(last.plannedArr) + (last.delayArr || 0)) : (lastLeg ? lastLeg.alight.time : "");
    // najgorsza przesiadka — do treści powiadomienia
    var worst = -1;
    transfers.forEach(function (t, k) { if (worst < 0 || (RANK[t.status] || 0) > (RANK[transfers[worst].status] || 0)) worst = k; });
    // notatka 25.11: po dojeździe ostatniego pociągu „dojechano” tylko, gdy żadna przesiadka się nie zerwała (np. S8 odjechał 14 min przed przyjazdem S1)
    var missed = -1; if (done) transfers.forEach(function (t, k) { if (missed < 0 && t.status === "broken") missed = k; });
    if (missed >= 0) worst = missed;
    // TODO 289 (18.12, notatka k1fvqu): „na styk” już w rozkładzie, a pociąg dowożący jedzie punktualnie — nic się nie pogorszyło, więc bez powiadomienia
    var tw = worst >= 0 ? transfers[worst] : null;
    var asPlanned = !done && status === "risk" && !r.some(function (x) { return rotationRisk(x); }) && transfers.every(function (t) {
      return t.status !== "risk" || (!t.phase && !t.mayWait && !t.noDep && !t.bGone && !(t.delayA > 0) && typeof t.plannedSlack === "number" && t.plannedSlack >= (t.need || 0)); });
    var tight = !done && status === "risk" && !!tw && tw.status === "risk" && typeof tw.slack === "number" && tw.slack >= (tw.need || 0);
    return { asPlanned: asPlanned, tight: tight, status: done ? (missed >= 0 ? "missed" : "done") : status, legs: r, transfers: transfers, worst: worst, eta: eta, done: done, missed: missed, n342: !!opts.n342 };
  }

  // Trend: opóźnienie A rośnie w 3 kolejnych odczytach.
  function rising(history) {
    var h = (history || []).filter(function (x) { return typeof x === "number"; });
    if (h.length < 3) return false;
    var a = h[h.length - 3], b = h[h.length - 2], c = h[h.length - 1];
    return b > a && c > b;
  }

  // Czy wysłać powiadomienie? Tylko przy ZMIANIE statusu, a przy tym samym
  // (🟡/🔴) — gdy opóźnienie A zmieniło się o ≥ 5 min. Bez spamu przy „brak
  // danych” (to nie jest zmiana dla pasażera) i przy pierwszym 🟢.
  function shouldNotify(prev, cur) {
    var p = prev && prev.status, c = cur.status;
    if (c === "nodata" || c === "done" || c === "missed") return null;
    if (!p || p === "nodata") return (c === "ok") ? null : "worse";
    if (p !== c) {
      if ((RANK[c] || 0) > (RANK[p] || 0)) return "worse";
      if (c === "ok" && (p === "risk" || p === "broken")) return "better";
      return (RANK[c] || 0) >= RANK.risk ? "changed" : null;
    }
    if ((c === "risk" || c === "broken") && typeof prev.delayA === "number" && typeof cur.delayA === "number" && Math.abs(cur.delayA - prev.delayA) >= 5) return "delay";
    return null;
  }

  // ---------- teksty (powiadomienia i statusy) w 6 językach ----------
  var TXT = {
    pl: { title: "🛡️ Pilnowane połączenie", ok: "OK", risk: "przesiadka zagrożona", broken: "przesiadka prawdopodobnie zerwana", cancelled: "pociąg odwołany", nodata: "brak danych", done: "dojechano", missed: "przesiadka nieudana",
      warn: "⚠️ Przesiadka na stacji {st} na styk: {a} ma +{d} min, na przesiadkę na {b} zostanie {s} min (potrzebne {n}).",
      brk: "🔴 Przesiadka na stacji {st} prawdopodobnie zerwana: {a} ma +{d} min, {b} odjeżdża {t}.",
      can: "⚫ {tr} odwołany — połączenie {from} → {to} nie dojdzie do skutku.", sec: " (odcinek {a} – {b}{z})", zka: ", komunikacja zastępcza", likely: " (prawdopodobnie — PLK nie ma danych o jego ruchu)",
      better: "✅ Przesiadka na stacji {st} znów bezpieczna ({s} min zapasu).",
      onlyB: " Zdążysz tylko, jeśli {b} nie nadrobi opóźnienia.",
      alt: " Najbliższa alternatywa: {alt}.", check: " Sprawdź alternatywy.", mixed: " Więcej możliwości (także autobusem) — stuknij." },
    en: { title: "🛡️ Guarded connection", ok: "OK", risk: "connection at risk", broken: "connection probably missed", cancelled: "train cancelled", nodata: "no data", done: "arrived", missed: "connection missed",
      warn: "⚠️ Tight connection at {st}: {a} is +{d} min, {s} min left to change to {b} (need {n}).",
      brk: "🔴 Connection at {st} probably missed: {a} is +{d} min, {b} leaves at {t}.",
      can: "⚫ {tr} cancelled — the {from} → {to} journey won't work.", sec: " (section {a} – {b}{z})", zka: ", replacement bus", likely: " (probably — PLK has no running data for it)",
      better: "✅ Connection at {st} safe again ({s} min to spare).",
      onlyB: " You'll make it only if {b} doesn't make up its delay.",
      alt: " Next alternative: {alt}.", check: " Check alternatives.", mixed: " More options (also by bus) — tap." },
    de: { title: "🛡️ Überwachte Verbindung", ok: "OK", risk: "Anschluss gefährdet", broken: "Anschluss wahrscheinlich verpasst", cancelled: "Zug fällt aus", nodata: "keine Daten", done: "angekommen", missed: "Anschluss verpasst",
      warn: "⚠️ Knapper Anschluss in {st}: {a} hat +{d} Min., zum Umstieg in {b} bleiben {s} Min. (nötig {n}).",
      brk: "🔴 Anschluss in {st} wahrscheinlich verpasst: {a} hat +{d} Min., {b} fährt um {t}.",
      can: "⚫ {tr} fällt aus — die Fahrt {from} → {to} klappt nicht.", sec: " (Abschnitt {a} – {b}{z})", zka: ", Ersatzverkehr", likely: " (wahrscheinlich — PLK hat keine Fahrdaten)",
      better: "✅ Anschluss in {st} wieder sicher ({s} Min. Puffer).",
      onlyB: " Klappt nur, wenn {b} die Verspätung nicht aufholt.",
      alt: " Nächste Alternative: {alt}.", check: " Prüfe Alternativen.", mixed: " Mehr Möglichkeiten (auch Bus) — tippen." },
    cs: { title: "🛡️ Hlídané spojení", ok: "OK", risk: "přestup ohrožen", broken: "přestup pravděpodobně ujede", cancelled: "vlak zrušen", nodata: "bez dat", done: "dojeto", missed: "přestup nestihnut",
      warn: "⚠️ Těsný přestup ve stanici {st}: {a} má +{d} min, na přestup na {b} zbude {s} min (potřeba {n}).",
      brk: "🔴 Přestup ve stanici {st} pravděpodobně ujede: {a} má +{d} min, {b} odjíždí v {t}.",
      can: "⚫ {tr} zrušen — spojení {from} → {to} nevyjde.", sec: " (úsek {a} – {b}{z})", zka: ", náhradní doprava", likely: " (pravděpodobně — PLK nemá data o jeho jízdě)",
      better: "✅ Přestup ve stanici {st} je znovu bezpečný ({s} min rezervy).",
      onlyB: " Stihneš jen, pokud {b} zpoždění nedožene.",
      alt: " Nejbližší alternativa: {alt}.", check: " Zkontroluj alternativy.", mixed: " Více možností (i autobusem) — klepni." },
    es: { title: "🛡️ Conexión vigilada", ok: "OK", risk: "transbordo en riesgo", broken: "transbordo probablemente perdido", cancelled: "tren cancelado", nodata: "sin datos", done: "llegada", missed: "transbordo perdido",
      warn: "⚠️ Transbordo justo en {st}: {a} va con +{d} min, quedarán {s} min para cambiar a {b} (se necesitan {n}).",
      brk: "🔴 Transbordo en {st} probablemente perdido: {a} va con +{d} min, {b} sale a las {t}.",
      can: "⚫ {tr} cancelado: el viaje {from} → {to} no saldrá.", sec: " (tramo {a} – {b}{z})", zka: ", transporte sustitutivo", likely: " (probablemente: PLK no tiene datos de su circulación)",
      better: "✅ Transbordo en {st} seguro de nuevo ({s} min de margen).",
      onlyB: " Solo llegarás si {b} no recupera el retraso.",
      alt: " Próxima alternativa: {alt}.", check: " Revisa alternativas.", mixed: " Más opciones (también en autobús) — toca." },
    uk: { title: "🛡️ Відстежуване сполучення", ok: "OK", risk: "пересадка під загрозою", broken: "пересадку, ймовірно, втрачено", cancelled: "поїзд скасовано", nodata: "немає даних", done: "прибуття", missed: "пересадку пропущено",
      warn: "⚠️ Пересадка на станції {st} впритул: {a} має +{d} хв, на пересадку на {b} лишиться {s} хв (потрібно {n}).",
      brk: "🔴 Пересадку на станції {st}, ймовірно, втрачено: {a} має +{d} хв, {b} відправляється о {t}.",
      can: "⚫ {tr} скасовано — поїздка {from} → {to} не відбудеться.", sec: " (ділянка {a} – {b}{z})", zka: ", замінний транспорт", likely: " (ймовірно — PLK не має даних про його рух)",
      better: "✅ Пересадка на станції {st} знову безпечна ({s} хв запасу).",
      onlyB: " Встигнеш, лише якщо {b} не наздожене затримку.",
      alt: " Найближча альтернатива: {alt}.", check: " Перевір альтернативи.", mixed: " Більше варіантів (також автобусом) — торкнись." }
  };
  function tx(lang) { return TXT[lang] || TXT.pl; }
  // ===== 26.11: „Zdążysz tylko, jeśli…” — wszystkie przypadki (A = pociąg, którym przyjeżdżasz, B = na który się przesiadasz).
  // Zapas = plan + opóźnienie B − opóźnienie A; R = zapas − potrzebny czas.
  var HX = {
    pl: { shortA: "Zdążysz tylko, jeśli {a} zmniejszy opóźnienie o co najmniej {k} min albo {b} odjedzie co najmniej {k} min później.",
      part: "Nawet jeśli {a} zmniejszy całe opóźnienie, zabraknie {m} min — zdążysz tylko, jeśli {b} odjedzie co najmniej {m} min później.",
      shortB: "Zdążysz tylko, jeśli {b} odjedzie co najmniej {k} min później.", gone: "{b} już odjechał.",
      keepB: "Zdążysz, dopóki {b} nie zmniejszy opóźnienia o więcej niż {r} min.", keepB0: "Zdążysz tylko, jeśli {b} nie zmniejszy opóźnienia.",
      keepA: "Zdążysz, jeśli {a} nie zwiększy opóźnienia o więcej niż {r} min.", keepA0: "Zdążysz, jeśli {a} nie zwiększy opóźnienia." },
    en: { shortA: "You'll make it only if {a} cuts its delay by at least {k} min or {b} leaves at least {k} min later.",
      part: "Even if {a} makes up its whole delay, you'll be {m} min short — you'll make it only if {b} leaves at least {m} min later.",
      shortB: "You'll make it only if {b} leaves at least {k} min later.", gone: "{b} has already left.",
      keepB: "You'll make it as long as {b} doesn't cut its delay by more than {r} min.", keepB0: "You'll make it only if {b} doesn't cut its delay.",
      keepA: "You'll make it if {a} doesn't gain more than {r} min of delay.", keepA0: "You'll make it if {a} doesn't get more delayed." },
    de: { shortA: "Du schaffst es nur, wenn {a} die Verspätung um mindestens {k} Min. verringert oder {b} mindestens {k} Min. später abfährt.",
      part: "Selbst wenn {a} die ganze Verspätung aufholt, fehlen {m} Min. — du schaffst es nur, wenn {b} mindestens {m} Min. später abfährt.",
      shortB: "Du schaffst es nur, wenn {b} mindestens {k} Min. später abfährt.", gone: "{b} ist schon abgefahren.",
      keepB: "Du schaffst es, solange {b} die Verspätung um nicht mehr als {r} Min. verringert.", keepB0: "Du schaffst es nur, wenn {b} die Verspätung nicht verringert.",
      keepA: "Du schaffst es, wenn {a} nicht mehr als {r} Min. Verspätung dazubekommt.", keepA0: "Du schaffst es, wenn {a} nicht mehr Verspätung bekommt." },
    cs: { shortA: "Stihneš to jen tehdy, když {a} sníží zpoždění aspoň o {k} min nebo {b} odjede aspoň o {k} min později.",
      part: "I když {a} dožene celé zpoždění, bude chybět {m} min — stihneš to jen, když {b} odjede aspoň o {m} min později.",
      shortB: "Stihneš to jen, když {b} odjede aspoň o {k} min později.", gone: "{b} už odjel.",
      keepB: "Stihneš to, dokud {b} nesníží zpoždění o víc než {r} min.", keepB0: "Stihneš to jen, když {b} nesníží zpoždění.",
      keepA: "Stihneš to, když {a} nenabere víc než {r} min zpoždění.", keepA0: "Stihneš to, když {a} nenabere další zpoždění." },
    es: { shortA: "Llegarás solo si {a} reduce su retraso al menos {k} min o {b} sale al menos {k} min más tarde.",
      part: "Aunque {a} recupere todo su retraso, faltarán {m} min — llegarás solo si {b} sale al menos {m} min más tarde.",
      shortB: "Llegarás solo si {b} sale al menos {k} min más tarde.", gone: "{b} ya ha salido.",
      keepB: "Llegarás mientras {b} no reduzca su retraso más de {r} min.", keepB0: "Llegarás solo si {b} no reduce su retraso.",
      keepA: "Llegarás si {a} no acumula más de {r} min de retraso.", keepA0: "Llegarás si {a} no se retrasa más." },
    uk: { shortA: "Встигнеш, лише якщо {a} зменшить затримку щонайменше на {k} хв або {b} відправиться щонайменше на {k} хв пізніше.",
      part: "Навіть якщо {a} надолужить усю затримку, забракне {m} хв — встигнеш, лише якщо {b} відправиться щонайменше на {m} хв пізніше.",
      shortB: "Встигнеш, лише якщо {b} відправиться щонайменше на {k} хв пізніше.", gone: "{b} вже відправився.",
      keepB: "Встигнеш, доки {b} не зменшить затримку більш ніж на {r} хв.", keepB0: "Встигнеш, лише якщо {b} не зменшить затримку.",
      keepA: "Встигнеш, якщо {a} не збільшить затримку більш ніж на {r} хв.", keepA0: "Встигнеш, якщо {a} не збільшить затримку." }
  };
  function xferHint(t, lang) {
    if (!t || typeof t.slack !== "number" || t.status === "nodata" || t.status === "cancelled") return "";
    var h = HX[lang] || HX.pl, a = trainLabel(t.trainA), b = trainLabel(t.trainB);
    var dA = Math.max(0, t.delayA || 0), dB = Math.max(0, t.delayB || 0), R = t.slack - (t.need || 0);
    if (t.bGone) return fill(h.gone, { b: b });
    if (R < 0) {
      var K = -R;
      if (dA >= K) return fill(h.shortA, { a: a, b: b, k: K });
      if (dA > 0) return fill(h.part, { a: a, b: b, m: K - dA });
      return fill(h.shortB, { b: b, k: K });
    }
    if (dB > R) return fill(R === 0 ? h.keepB0 : h.keepB, { b: b, r: R });   // zdążysz tylko dzięki opóźnieniu B
    if (t.status === "risk") return fill(R === 0 ? h.keepA0 : h.keepA, { a: a, r: R });   // na styk
    return "";
  }
  // TODO 129: teksty etapów przesiadki (karta i powiadomienie) + krótka plakietka
  var PX = {
    pl: { held: "✅ Przesiadka na stacji {st} dochowana — {b} odjechał {n} min po przyjeździe {a}.", heldTight: "✅ Przesiadka na stacji {st} dochowana na styk — {b} odjechał {n} min po przyjeździe {a}.",
      gone: "❌ {b} odjechał z {st} przed przyjazdem {a} — przesiadka zerwana.", still: "🟢 {a} jest już na stacji {st} — {b} wg PLK jeszcze nie odjechał{p}{l}.", stillRisk: "🟡 {a} jest już na stacji {st} — {b} wg PLK jeszcze nie odjechał{p}{l}. Idź od razu.", last: " (ostatnio: {x})", unconf: "⏳ {b} miał odjechać ze stacji {st} o {t} — PLK jeszcze nie potwierdziło odjazdu{l}. Jeśli stoi na peronie, zdążysz.", bUnconf: "⏳ brak potwierdzenia PLK",
      bWaits: "🟡 {b} wg prognozy PLK odjedzie z {st} o {t}, po przyjeździe {a} — zdążysz, jeśli prognoza się utrzyma.", maybe: "🟠 Przesiadka na stacji {st} zagrożona, ale możliwa: bywa, że {b} czeka na {a} ({w} z {c} razy, najdłużej {m} min).",
      few: "🟡 {b} czekał na {a} na stacji {st} {w} z {c} razy (najdłużej {m} min) — mało danych, to nie jest pewne.", bFew: "🟡 czekał, mało danych",
      likely: "🟡 {b} zwykle czeka na {a} na stacji {st} ({w} z {c} razy, najdłużej {m} min) — przesiadka prawdopodobna.", plat: ", peron {p}",
      bHeld: "✅ dochowana", bHeldTight: "✅ dochowana (na styk)", bGone: "❌ odjechał", bStill: "🟢 jeszcze nie odjechał", bStillRisk: "🟡 nie odjechał — idź", bWaitsB: "🟡 prognoza: zdążysz", bMaybe: "🟠 bywa, że czeka", bLikely: "🟡 zwykle czeka" },
    en: { held: "✅ Connection at {st} made — {b} left {n} min after {a} arrived.", heldTight: "✅ Connection at {st} made, just — {b} left {n} min after {a} arrived.",
      gone: "❌ {b} left {st} before {a} arrived — connection missed.", still: "🟢 {a} is already at {st} — according to PLK {b} hasn't left yet{p}{l}.", stillRisk: "🟡 {a} is already at {st} — according to PLK {b} hasn't left yet{p}{l}. Go now.", last: " (last seen: {x})", unconf: "⏳ {b} was due to leave {st} at {t} — PLK hasn't confirmed the departure yet{l}. If it's still at the platform, you'll make it.", bUnconf: "⏳ not confirmed by PLK",
      bWaits: "🟡 PLK forecasts {b} to leave {st} at {t}, after {a} arrives — you'll make it if the forecast holds.", maybe: "🟠 Connection at {st} at risk but possible: {b} sometimes waits for {a} ({w} of {c} times, up to {m} min).",
      few: "🟡 {b} waited for {a} at {st} {w} of {c} times (up to {m} min) — little data, not certain.", bFew: "🟡 has waited, little data",
      likely: "🟡 {b} usually waits for {a} at {st} ({w} of {c} times, up to {m} min) — connection likely.", plat: ", platform {p}",
      bHeld: "✅ made", bHeldTight: "✅ made (just)", bGone: "❌ left", bStill: "🟢 not left yet", bStillRisk: "🟡 not left — go", bWaitsB: "🟡 forecast: you'll make it", bMaybe: "🟠 sometimes waits", bLikely: "🟡 usually waits" },
    de: { held: "✅ Anschluss in {st} geklappt — {b} fuhr {n} Min. nach Ankunft von {a} ab.", heldTight: "✅ Anschluss in {st} knapp geklappt — {b} fuhr {n} Min. nach Ankunft von {a} ab.",
      gone: "❌ {b} fuhr in {st} vor Ankunft von {a} ab — Anschluss verpasst.", still: "🟢 {a} ist schon in {st} — {b} ist laut PLK noch nicht abgefahren{p}{l}.", stillRisk: "🟡 {a} ist schon in {st} — {b} ist laut PLK noch nicht abgefahren{p}{l}. Geh sofort.", last: " (zuletzt: {x})", unconf: "⏳ {b} sollte um {t} in {st} abfahren — PLK hat die Abfahrt noch nicht bestätigt{l}. Steht er noch am Bahnsteig, schaffst du es.", bUnconf: "⏳ von PLK unbestätigt",
      bWaits: "🟡 Laut PLK-Prognose fährt {b} um {t} in {st} ab, nach Ankunft von {a} — klappt, wenn die Prognose hält.", maybe: "🟠 Anschluss in {st} gefährdet, aber möglich: {b} wartet manchmal auf {a} ({w} von {c} Mal, bis {m} Min.).",
      few: "🟡 {b} wartete in {st} {w} von {c} Mal auf {a} (bis {m} Min.) — wenig Daten, nicht sicher.", bFew: "🟡 hat gewartet, wenig Daten",
      likely: "🟡 {b} wartet in {st} meist auf {a} ({w} von {c} Mal, bis {m} Min.) — Anschluss wahrscheinlich.", plat: ", Gleis {p}",
      bHeld: "✅ geklappt", bHeldTight: "✅ knapp geklappt", bGone: "❌ abgefahren", bStill: "🟢 noch nicht abgefahren", bStillRisk: "🟡 nicht abgefahren — los", bWaitsB: "🟡 Prognose: klappt", bMaybe: "🟠 wartet manchmal", bLikely: "🟡 wartet meist" },
    cs: { held: "✅ Přestup ve stanici {st} se povedl — {b} odjel {n} min po příjezdu {a}.", heldTight: "✅ Přestup ve stanici {st} se těsně povedl — {b} odjel {n} min po příjezdu {a}.",
      gone: "❌ {b} odjel ze stanice {st} před příjezdem {a} — přestup ujel.", still: "🟢 {a} už je ve stanici {st} — {b} podle PLK ještě neodjel{p}{l}.", stillRisk: "🟡 {a} už je ve stanici {st} — {b} podle PLK ještě neodjel{p}{l}. Jdi hned.", last: " (naposledy: {x})", unconf: "⏳ {b} měl odjet ze stanice {st} v {t} — PLK odjezd ještě nepotvrdilo{l}. Pokud stojí u nástupiště, stihneš to.", bUnconf: "⏳ PLK nepotvrdilo",
      bWaits: "🟡 {b} podle předpovědi PLK odjede ze stanice {st} v {t}, po příjezdu {a} — stihneš, pokud předpověď vydrží.", maybe: "🟠 Přestup ve stanici {st} ohrožen, ale možný: {b} někdy čeká na {a} ({w} z {c}, nejdéle {m} min).",
      few: "🟡 {b} ve stanici {st} čekal na {a} {w} z {c} (nejdéle {m} min) — málo dat, není to jisté.", bFew: "🟡 čekal, málo dat",
      likely: "🟡 {b} ve stanici {st} obvykle čeká na {a} ({w} z {c}, nejdéle {m} min) — přestup pravděpodobný.", plat: ", nástupiště {p}",
      bHeld: "✅ povedl se", bHeldTight: "✅ těsně", bGone: "❌ odjel", bStill: "🟢 ještě neodjel", bStillRisk: "🟡 neodjel — jdi", bWaitsB: "🟡 předpověď: stihneš", bMaybe: "🟠 někdy čeká", bLikely: "🟡 obvykle čeká" },
    es: { held: "✅ Transbordo en {st} hecho: {b} salió {n} min después de llegar {a}.", heldTight: "✅ Transbordo en {st} hecho por poco: {b} salió {n} min después de llegar {a}.",
      gone: "❌ {b} salió de {st} antes de llegar {a}: transbordo perdido.", still: "🟢 {a} ya está en {st}; según PLK {b} aún no ha salido{p}{l}.", stillRisk: "🟡 {a} ya está en {st}; según PLK {b} aún no ha salido{p}{l}. Ve ya.", last: " (último paso: {x})", unconf: "⏳ {b} debía salir de {st} a las {t}; PLK aún no ha confirmado la salida{l}. Si sigue en el andén, llegarás.", bUnconf: "⏳ sin confirmar por PLK",
      bWaits: "🟡 Según la previsión de PLK, {b} saldrá de {st} a las {t}, tras llegar {a}: llegarás si la previsión se mantiene.", maybe: "🟠 Transbordo en {st} en riesgo pero posible: {b} a veces espera a {a} ({w} de {c} veces, hasta {m} min).",
      few: "🟡 {b} esperó a {a} en {st} {w} de {c} veces (hasta {m} min): pocos datos, no es seguro.", bFew: "🟡 ha esperado, pocos datos",
      likely: "🟡 {b} suele esperar a {a} en {st} ({w} de {c} veces, hasta {m} min): transbordo probable.", plat: ", andén {p}",
      bHeld: "✅ hecho", bHeldTight: "✅ por poco", bGone: "❌ salió", bStill: "🟢 aún no ha salido", bStillRisk: "🟡 no ha salido: ve", bWaitsB: "🟡 previsión: llegas", bMaybe: "🟠 a veces espera", bLikely: "🟡 suele esperar" },
    uk: { held: "✅ Пересадка на станції {st} відбулася — {b} відправився через {n} хв після прибуття {a}.", heldTight: "✅ Пересадка на станції {st} ледь відбулася — {b} відправився через {n} хв після прибуття {a}.",
      gone: "❌ {b} відправився зі станції {st} до прибуття {a} — пересадку втрачено.", still: "🟢 {a} вже на станції {st} — {b} за даними PLK ще не відправився{p}{l}.", stillRisk: "🟡 {a} вже на станції {st} — {b} за даними PLK ще не відправився{p}{l}. Іди одразу.", last: " (востаннє: {x})", unconf: "⏳ {b} мав відправитися зі станції {st} о {t} — PLK ще не підтвердило відправлення{l}. Якщо він ще на платформі, встигнеш.", bUnconf: "⏳ PLK не підтвердило",
      bWaits: "🟡 За прогнозом PLK {b} відправиться зі станції {st} о {t}, після прибуття {a} — встигнеш, якщо прогноз справдиться.", maybe: "🟠 Пересадка на станції {st} під загрозою, але можлива: {b} іноді чекає на {a} ({w} з {c} разів, до {m} хв).",
      few: "🟡 {b} чекав на {a} на станції {st} {w} з {c} разів (до {m} хв) — мало даних, це не точно.", bFew: "🟡 чекав, мало даних",
      likely: "🟡 {b} зазвичай чекає на {a} на станції {st} ({w} з {c} разів, до {m} хв) — пересадка ймовірна.", plat: ", платформа {p}",
      bHeld: "✅ відбулася", bHeldTight: "✅ ледь", bGone: "❌ відправився", bStill: "🟢 ще не відправився", bStillRisk: "🟡 не відправився — іди", bWaitsB: "🟡 прогноз: встигнеш", bMaybe: "🟠 іноді чекає", bLikely: "🟡 зазвичай чекає" }
  };
  function phaseKey(t) {
    if (!t) return "";
    if (t.phase === "still") return t.status === "ok" ? "still" : "stillRisk";
    if (t.phase === "unconf") return "unconf";
    return t.phase || t.mayWait || "";
  }
  function phaseText(t, lang) {
    var k = phaseKey(t); if (!k) return "";
    var P = PX[lang] || PX.pl, h = t.wait || {};
    return fill(P[k], { st: t.station, a: trainLabel(t.trainA), b: trainLabel(t.trainB), n: t.realSlack, t: t.etaB, w: h.w, c: h.n, m: h.max,
      p: isBus(t.platformDep) ? ", " + busName(lang) : t.platformDep ? fill(P.plat, { p: t.platformDep }) : "", l: t.bLast ? fill(P.last, { x: t.bLast }) : "" });
  }
  var PXB = { unconf: "bUnconf", held: "bHeld", heldTight: "bHeldTight", gone: "bGone", still: "bStill", stillRisk: "bStillRisk", bWaits: "bWaitsB", maybe: "bMaybe", likely: "bLikely", few: "bFew" };
  function phaseBadge(t, lang) {
    var k = phaseKey(t); if (!k) return "";
    var b = (PX[lang] || PX.pl)[PXB[k]] || "";
    // 27.11 (notatka „jeszcze stoi2”): plakietka stoi w wierszu przyjazdu Twojego pociągu, więc gdy mówi o pociągu
    // przesiadkowym — z jego linią/numerem („🟢 S9 jeszcze nie odjechał”), żeby nie wyglądała na Twój pociąg
    // 31.12: oba pociągi tej samej linii (S9 → S9) — linia nic nie mówi, więc numer pociągu przesiadkowego
    var who = (t.lineB !== t.lineA && t.lineB) || (t.trainB && t.trainB.number) || "";
    if (who && k !== "held" && k !== "heldTight") b = b.replace(/^(\S+) /, function (m, e) { return e + " " + who + " "; });
    return b;
  }
  function fill(s, p) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return p[k] != null ? p[k] : m; }); }
  function trainLabel(t) { return [t && t.category, t && t.number].filter(Boolean).join(" ") || "?"; }

  // Treść powiadomienia dla wyniku evaluate() i rodzaju zmiany.
  function message(conn, res, kind, lang, altText) {
    var t = tx(lang);
    var tr = res.transfers[res.worst] || null;
    var body;
    if (res.status === "cancelled") {
      var ci = res.legs.findIndex(function (x) { return !x.noData && x.cancelled; });
      body = fill(t.can, { tr: trainLabel(conn.legs[ci < 0 ? 0 : ci].train), from: conn.from, to: conn.to });
      var cs = ci >= 0 && res.legs[ci].cancelSection;
      if (ci >= 0 && res.legs[ci].cancelLikely && t.likely) body = body.replace(/\.?$/, function () { return t.likely + "."; });
      if (cs && t.sec) body = body.replace(/\.?$/, function () { return fill(t.sec, { a: cs.from, b: cs.to, z: cs.zka ? t.zka : "" }) + "."; });
    } else if (tr && (tr.phase || tr.mayWait) && phaseText(tr, lang)) {
      body = phaseText(tr, lang);
    } else if (res.status === "risk" && kind !== "better" && rotationText(conn, res, lang) && (!tr || (RANK[tr.status] || 0) < RANK.risk)) {
      body = rotationText(conn, res, lang);
    } else if (kind === "better" && tr) {
      body = fill(t.better, { st: tr.station, s: tr.slack });
    } else if (tr && res.status === "broken") {
      body = fill(t.brk, { st: tr.station, a: trainLabel(tr.trainA), d: tr.delayA, b: trainLabel(tr.trainB), t: fmt(hm(tr.plannedDepB) + (tr.delayB || 0)) });
    } else if (tr) {
      body = fill(t.warn, { st: tr.station, a: trainLabel(tr.trainA), d: tr.delayA, b: trainLabel(tr.trainB), s: Math.max(0, tr.slack), n: tr.userMin || tr.need });
      if (tr.onlyThanksToB) { var hx = Date.now() >= Date.parse("2026-11-26T16:00:00+01:00") ? xferHint(tr, lang) : ""; body += hx ? " " + hx : fill(t.onlyB, { b: trainLabel(tr.trainB) }); }   // 26.11 15:00: nowe „Zdążysz, dopóki…”
    } else {
      body = t[res.status] || res.status;
    }
    if (tr && tr.wait && !tr.mayWait && !tr.phase && (res.status === "risk" || res.status === "broken") && kind !== "better") body += " " + waitText(tr, lang);
    if (res.n342 && tr && kind !== "better" && res.status !== "cancelled") {
      if (tr.noDep && res.status === "risk") body = noDepText(tr, lang);
      else if (tr.mayWait && !tr.phase && tr.delayA > 0) body = fill((N342[lang] || N342.pl).head, { a: trainLabel(tr.trainA), d: tr.delayA, st: tr.station, e: tr.etaA, b: trainLabel(tr.trainB), t: fmt(hm(tr.plannedDepB) + (tr.delayB || 0)) }) + " " + body;
    }
    var mixedTrip = (conn.legs || []).some(function (l) { return l.mode === "gzm"; });
    if ((res.status === "broken" || res.status === "cancelled") && kind !== "better") body += (altText ? fill(t.alt, { alt: altText }) : (mixedTrip ? "" : t.check)) + (mixedTrip && t.mixed ? t.mixed : "");
    else if (res.status === "risk" && kind !== "better" && altText) body += fill(t.alt, { alt: altText });   // notatka 25.11: plan B od razu przy zagrożonej przesiadce
    return { title: t.title, body: body };
  }

  // Plan z dzienniczka → połączenia: odcinki z jednego dnia, które łączą się
  // w ciąg (wysiadka = następne wsiadanie, odjazd po przyjeździe, < 3 h przerwy).
  function fromPlannedTrips(trips) {
    var byDate = {};
    (trips || []).forEach(function (e) {
      if (!e || !e.date || !e.scheduleId || !e.orderId || !e.boardStation || !e.alightStation) return;
      (byDate[e.date] = byDate[e.date] || []).push(e);
    });
    var out = [];
    Object.keys(byDate).forEach(function (date) {
      var list = byDate[date].slice().sort(function (a, b) { return (hm(a.plannedDeparture) || 0) - (hm(b.plannedDeparture) || 0); });
      var chain = [];
      var flush = function () {
        if (!chain.length) return;
        var legs = chain.map(function (e) {
          return {
            train: { category: e.category || "", number: e.trainNumber || "", name: "" },
            scheduleId: String(e.scheduleId), orderId: String(e.orderId), trainOrderId: "",
            board: { stationName: e.boardStation, time: e.plannedDeparture || "" },
            alight: { stationName: e.alightStation, time: e.plannedArrival || "", nextDay: false }
          };
        });
        out.push({ id: "plan:" + connectionId(date, legs), date: date, from: legs[0].board.stationName, to: legs[legs.length - 1].alight.stationName, legs: legs, source: "plan", planKeys: chain.map(function (e) { return e._key; }) });
        chain = [];
      };
      list.forEach(function (e) {
        var prev = chain[chain.length - 1];
        if (prev) {
          var gap = (hm(e.plannedDeparture) || 0) - (hm(prev.plannedArrival) || 0);
          if (norm(prev.alightStation) !== norm(e.boardStation) || gap < 0 || gap > 180) flush();
        }
        chain.push(e);
      });
      flush();
    });
    return out;
  }

  // ---------- alternatywy (przy 🔴 / ⚫) ----------
  // Skąd i od kiedy szukać: odwołany pociąg przed najgorszą przesiadką → od
  // stacji, gdzie miałem do niego wsiąść, od jego planowego odjazdu; inaczej
  // od stacji przesiadki, od przewidywanej godziny dotarcia tam (z opóźnieniem).
  // keep = ile pierwszych nóg zostaje przy przełączeniu na alternatywę.
  // opt.startAlt — TODO 153 (4.12, notatka krsjon): gdy zagrożona przesiadka wynika ze spóźnienia PIERWSZEGO pociągu, który
  // jeszcze nie odjechał ze stacji wsiadania — alternatywy od stacji wsiadania (od teraz), nie od stacji przesiadki.
  function altOrigin(conn, res, opt) {
    if (!res || !res.legs) return null;
    var o = altOrigin0(conn, res, opt); if (!o) return null;
    // 26.11: podróż z autobusem/tramwajem — pociągi PLK tylko do stacji, z której jedzie dalszy autobus; pełny plan B
    // (pociągi + autobusy) liczy w aplikacji wyszukiwarka Pociąg + GZM (przycisk na karcie)
    var legs = conn.legs || [];
    if (legs.some(function (l) { return l.mode === "gzm"; })) {
      o.mixed = true; o.finalTo = legs[legs.length - 1].alight.stationName;
      var j = -1; for (var i = o.keep; i < legs.length; i++) if (legs[i].mode === "gzm") { j = i; break; }
      if (j === o.keep || (o.keep < legs.length && legs[o.keep].mode === "gzm")) o.plkTo = null;   // dalej od razu autobus — PLK nie pomoże
      else o.plkTo = j > 0 ? legs[j - 1].alight.stationName : legs[legs.length - 1].alight.stationName;
      o.plkToId = j > 0 ? (legs[j - 1].alight.stationId || "") : (legs[legs.length - 1].alight.stationId || "");
    }
    return o;
  }
  function altOrigin0(conn, res, opt) {
    var ci = -1;
    res.legs.forEach(function (x, i) { if (ci < 0 && x && !x.noData && (x.cancelled || rotationRisk(x))) ci = i; });
    var tIdx = res.worst;
    if (tIdx >= 0 && res.transfers[tIdx] && (RANK[res.transfers[tIdx].status] || 0) < RANK.risk && ci < 0) tIdx = -1;
    if (ci >= 0 && (tIdx < 0 || ci <= tIdx)) {
      var l = conn.legs[ci];
      return { keep: ci, station: l.board.stationName, stationId: l.board.stationId || "", time: l.board.time };
    }
    var t = res.transfers && res.transfers[tIdx];
    if (!t) return null;
    var x0 = res.legs[0];
    if (opt && opt.startAlt && tIdx === 0 && x0 && !x0.noData && !x0.boarded && conn.legs[0] && conn.legs[0].mode !== "gzm") {
      var l0 = conn.legs[0], nw = warsawNow(), b0 = hm(l0.board.time), nm = nw.date === conn.date ? nw.min : -1;
      return { keep: 0, station: l0.board.stationName, stationId: l0.board.stationId || "", time: fmt(Math.max(b0 == null ? 0 : b0, nm)), fromStart: true };
    }
    return { keep: tIdx + 1, station: t.station, stationId: conn.legs[tIdx].alight.stationId || "", time: t.etaA || conn.legs[tIdx].alight.time };
  }
  // Zapytanie do /api/planner dla alternatyw.
  function altQuery(conn, origin) {
    if (origin && origin.mixed) { var qm = { from: origin.station, to: origin.plkTo, date: conn.date, time: origin.time }; if (origin.stationId) qm.fromId = origin.stationId; if (origin.plkToId) qm.toId = origin.plkToId; return qm; }
    var last = conn.legs[conn.legs.length - 1];
    var q = { from: origin.station, to: last.alight.stationName, date: conn.date, time: origin.time };
    if (origin.stationId) q.fromId = origin.stationId;
    if (last.alight.stationId) q.toId = last.alight.stationId;
    return q;
  }
  // 2–3 najlepsze: najwcześniejszy przyjazd na cel.
  // conn + origin (opcjonalnie): bez pociągu, na który właśnie zagrożona jest przesiadka — to nie alternatywa (plan B przy 🟡, 25.11)
  function pickAlternatives(itineraries, n, conn, origin) {
    var skip = conn && origin && conn.legs && conn.legs[origin.keep] && conn.legs[origin.keep].train ? String(conn.legs[origin.keep].train.number || "") : "";
    return (itineraries || []).filter(function (it) { return it && it.legs && it.legs.length && !(skip && it.legs[0].train && String(it.legs[0].train.number || "") === skip); })
      .slice().sort(function (a, b) { return (hm(a.arrivalTime) + (a.arrivalNextDay ? 1440 : 0)) - (hm(b.arrivalTime) + (b.arrivalNextDay ? 1440 : 0)); })
      .slice(0, n || 3);
  }
  // TODO 135 (27.11): alternatywy bez odwołanych pociągów. getTrain(leg, date) → Promise danych biegu (/api/train-details).
  // Sprawdza najwyżej „max” pierwszych połączeń; zwraca { ok: [...], skipped: ["Os 40617", …] }.
  function filterCancelledAlts(itineraries, date, getTrain, max) {
    var its = (itineraries || []).slice(0, max || 5);
    return Promise.all(its.map(function (it) {
      return Promise.all((it.legs || []).map(function (l) {
        if (!l || !l.orderId) return Promise.resolve(null);
        return Promise.resolve(getTrain(l, date)).then(function (d) {
          var r = readLeg({ board: { stationName: l.board.stationName, time: l.board.time }, alight: { stationName: l.alight.stationName, time: l.alight.time } }, d);
          return !r.noData && r.cancelled ? trainLabel(l.train) : null;
        }).catch(function () { return null; });
      }));
    })).then(function (flags) {
      var ok = [], skipped = [];
      its.forEach(function (it, i) { var cx = flags[i].filter(Boolean); if (cx.length) cx.forEach(function (x) { if (skipped.indexOf(x) < 0) skipped.push(x); }); else ok.push(it); });
      return { ok: ok, skipped: skipped };
    });
  }
  // ===== TODO 168 (7.12, notatka 39gf62): „⚡ szybciej dojedziesz” — przesiadka bezpieczna (status ok), ale pociąg, do którego
  // pasażer jeszcze nie wsiadł, ma ≥ 10 min opóźnienia; inny pociąg może dowieźć wcześniej. Dalsza droga tylko pociągami.
  var FAST_MIN = 10;
  function arrMinOf(x, leg, after) { var m = hm(x.plannedArr || leg.alight.time); if (m == null) return null; if (after != null && m < after - 720) m += 1440; return m + (x.delayArr || 0); }
  function fasterOrigin(conn, res, nowMin) {
    if (!conn || !res || res.status !== "ok" || !res.legs) return null;
    // i — pierwszy pociąg, do którego jeszcze nie wsiadł (dalej same pociągi); late — najbardziej spóźniony z dalszych (≥ 10 min)
    var legs = conn.legs || [], n = legs.length, i = -1, late = -1;
    for (var k = n - 1; k >= 0; k--) {
      var x = res.legs[k];
      if (legs[k].mode === "gzm" || !x || x.noData || x.cancelled || x.boarded || x.arrived) break;
      i = k; if (x.delayDep >= FAST_MIN && (late < 0 || x.delayDep > res.legs[late].delayDep)) late = k;
    }
    if (late < 0) return null;
    var b = hm(legs[i].board.time), last = res.legs[n - 1];
    if (b == null || !(last.delayArr >= FAST_MIN)) return null;
    var eta = arrMinOf(last, legs[n - 1], b), ready = b;
    if (i > 0) {
      var t = res.transfers[i - 1], e = t ? hm(t.etaA) : null; if (e == null) return null;
      if (e < b - 720) e += 1440;
      ready = e + Math.max(3, t.need || 0);
    }
    if (nowMin != null && nowMin > ready) ready = nowMin;
    if (eta == null || ready >= 1440 || eta - ready < FAST_MIN) return null;
    return { keep: i, station: legs[i].board.stationName, stationId: legs[i].board.stationId || "", time: fmt(ready), ready: ready, eta: eta, late: late, delay: res.legs[late].delayDep };
  }
  // Przewoźnik odcinka: z planera, a w starszych zapisach z kategorii (IC/EIP/TLK…) albo nazwy linii (S1, S8 → KŚ)
  var CARRIERS = { IC: "PKP Intercity", KS: "KŚ", PR: "POLREGIO", KML: "KMŁ" };
  function carrierOf(t) {
    if (!t) return "";
    if (/^(IC|EIP|EIC|EC|EN|TLK)/.test(t.category || "")) return "IC";
    return t.carrier || (/^S[0-9]/.test(t.name || "") ? "KS" : "");
  }
  // ===== Honorowanie biletów KŚ ↔ PKP IC (7.12.2026, strony KŚ i PKP IC). Przebudowa węzła katowickiego: ważne do 12.12.2026, klasa 2, bez EIP.
  // 14.12.2026: strona KŚ „aktualizacja od 13 grudnia 2026 r.” (honorowanie-biletow-w-zwiazku-z-prowadzona-przebudowa-katowickiego-wezla-kolejowego) —
  // bez daty końca; przyjmujemy do końca rozkładu 11.12.2027 (⏰ sprawdzać co kwartał). Nowy odcinek Katowice – Dąbrowa Górnicza Ząbkowice (od 13.06.2026).
  // Mysłowice pominięte celowo (tylko bilety w kierunku Oświęcimia). Awaryjnie (za zarządzeniem): IC > 40 min, POLREGIO i KMŁ > 60 min,
  // odwołanie albo utrata przesiadki — bez EIP i pociągów międzynarodowych.
  var HON_URL = "https://www.kolejeslaskie.pl/honorowanie-biletow-w-zwiazku-z-prowadzona-przebudowa-katowickiego-wezla-kolejowego/";
  var HON = { from: "2025-12-14", to: "2027-12-11", sections: [
    ["Katowice", "Katowice Załęże", "Chorzów Batory", "Świętochłowice", "Ruda Chebzie", "Ruda Śląska", "Zabrze", "Gliwice"],
    ["Katowice", "Katowice Załęże", "Chorzów Batory", "Chorzów Miasto", "Chorzów Stary", "Bytom"],
    ["Katowice", "Katowice Brynów", "Katowice Ligota", "Katowice Piotrowice", "Katowice Podlesie", "Mąkołowiec", "Tychy"],
    ["Katowice", "Katowice Zawodzie", "Katowice Szopienice Południowe", "Sosnowiec Główny"],
    ["Katowice", "Katowice Zawodzie", "Katowice Szopienice Południowe", "Sosnowiec Południowy"],
    ["Katowice", "Katowice Zawodzie", "Sosnowiec Główny", "Sosnowiec Milowice", "Będzin", "Będzin Miasto", "Będzin Ksawera", "Dąbrowa Górnicza", "Dąbrowa Górnicza Pogoria", "Dąbrowa Górnicza Gołonóg", "Dąbrowa Górnicza Ząbkowice"] ] };
  var EMERG = { IC: 40, PR: 60, KML: 60 };
  // stops — nazwy stacji od wsiadania do wysiadania. Zwraca null albo { full } / { from, to } (najdłuższy honorowany kawałek od początku lub od końca).
  function honoured(stops, date) {
    if (!(date >= HON.from && date <= HON.to) || stops.length < 2) return null;
    var best = null, n = stops.length;
    HON.sections.forEach(function (sec) {
      var S = sec.map(norm), inS = function (x) { return S.indexOf(norm(x)) >= 0; }, a = 0, z = 0;
      while (a < n && inS(stops[a])) a++;
      while (z < n && inS(stops[n - 1 - z])) z++;
      var m = Math.max(a, z);
      if (m >= 2 && (!best || m > best.n)) best = { n: m, full: m === n, from: a >= z ? stops[0] : stops[n - z], to: a >= z ? stops[a - 1] : stops[n - 1] };
    });
    return best;
  }
  // Informacja o bilecie na zastępcze połączenie: lista { k: "ok" | "part" | "other", a: stary przewoźnik, c: nowy, s: odcinek, n: próg awaryjny }.
  // why: { delay, lost } — opóźnienie / odwołanie lub utrata przesiadki; routeOf(leg) → nazwy stacji albo null.
  function ticketInfo(it, oldLegs, date, why, routeOf) {
    var old = (oldLegs || []).filter(function (l) { return l.mode !== "gzm"; }).map(function (l) { return carrierOf(l.train); }), one = old.length && old.every(function (c) { return c && c === old[0]; }) ? old[0] : "", out = [];
    (it.legs || []).forEach(function (l) {
      var c = carrierOf(l.train); if (!c || (c !== "IC" && (!old.every(Boolean) || old.indexOf(c) >= 0))) return;
      var eip = /^EIP/.test(l.train.category || ""), pair = one && one !== c ? [one, c].sort().join("-") : "", r = { k: "other", a: CARRIERS[one] || one, c: CARRIERS[c] || c };
      if (pair === "IC-KS" && !eip) {
        var st = routeOf && routeOf(l), h = honoured(st && st.length > 1 ? st : [l.board.stationName, l.alight.stationName], date);
        if (h) { r.k = h.full ? "ok" : "part"; if (!h.full) r.s = h.from + " – " + h.to; }
      }
      // TODO 386 (pismo KŚ z 30.12.2026): bez pociągów międzynarodowych; miejscówka w IC z obowiązkową rezerwacją
      if (pair === "IC-KS" && c === "IC") { if (/^(EC|EN)/.test(l.train.category || "")) r.intl = true; else if (r.k !== "other") r.seat = true; }
      var lim = /KS/.test(pair) && !eip ? EMERG[one === "KS" ? c : one] : 0;
      if (r.k !== "ok" && lim && why && (why.lost || why.delay > lim)) r.n = lim;
      var key = JSON.stringify(r); if (!out.some(function (o) { return JSON.stringify(o) === key; })) out.push(r);
    });
    return out;
  }
  var TICK = {
    pl: { ok: "✅ Bilet {a} honorowany w {c} (2 klasa). Zgłoś się do konduktora przed wejściem.", part: "🟡 Bilet {a} ważny na części trasy: {s}. Na pozostałą część potrzebny bilet {c}.", other: "🎫 Inny bilet: {c}.", em: " Przy takim utrudnieniu bilet może być honorowany do celu — zapytaj konduktora." },
    en: { ok: "✅ {a} ticket accepted on {c} (2nd class). See the conductor before boarding.", part: "🟡 {a} ticket valid on part of the route: {s}. You need a {c} ticket for the rest.", other: "🎫 Different ticket: {c}.", em: " With this disruption your ticket may be accepted to your destination — ask the conductor." },
    de: { ok: "✅ {a}-Ticket gilt im Zug von {c} (2. Klasse). Vor dem Einsteigen beim Schaffner melden.", part: "🟡 {a}-Ticket gilt auf einem Teil der Strecke: {s}. Für den Rest ist ein Ticket von {c} nötig.", other: "🎫 Anderes Ticket: {c}.", em: " Bei dieser Störung gilt das Ticket evtl. bis zum Ziel — Schaffner fragen." },
    cs: { ok: "✅ Jízdenka {a} platí ve vlaku {c} (2. třída). Před nástupem se ohlas u průvodčího.", part: "🟡 Jízdenka {a} platí na části trasy: {s}. Na zbytek je nutná jízdenka {c}.", other: "🎫 Jiná jízdenka: {c}.", em: " Při takovém omezení může jízdenka platit až do cíle — zeptej se průvodčího." },
    es: { ok: "✅ Billete de {a} válido en {c} (2.ª clase). Habla con el revisor antes de subir.", part: "🟡 Billete de {a} válido en parte del trayecto: {s}. Para el resto necesitas un billete de {c}.", other: "🎫 Otro billete: {c}.", em: " Con esta incidencia el billete puede valer hasta el destino: pregunta al revisor." },
    uk: { ok: "✅ Квиток {a} дійсний у {c} (2 клас). Звернися до провідника перед посадкою.", part: "🟡 Квиток {a} дійсний на частині маршруту: {s}. На решту потрібен квиток {c}.", other: "🎫 Інший квиток: {c}.", em: " За такого збою квиток може діяти до кінцевої станції — запитай провідника." } };
  // TODO 386 (profil autora, nw): dopisek o miejscówce, „jeśli przewoźnicy to zarządzą”, EC/EN bez honorowania
  var TICK386 = {
    pl: { seat: " Jeśli pociąg ma obowiązkową rezerwację, przed wejściem weź bezpłatną miejscówkę (kasa lub konduktor; wydana w pociągu: 20 zł).", em: " Przy takim utrudnieniu bilet może być honorowany do celu, jeśli przewoźnicy to zarządzą — sprawdź komunikaty i zapytaj konduktora." },
    en: { seat: " If the train requires a reservation, get a free seat reservation before boarding (ticket office or conductor; issued on board: 20 zł).", em: " With this disruption your ticket may be accepted to your destination, if the carriers announce it — check the notices and ask the conductor." },
    de: { seat: " Bei Reservierungspflicht vor dem Einsteigen eine kostenlose Platzreservierung holen (Schalter oder Schaffner; im Zug ausgestellt: 20 zł).", em: " Bei dieser Störung gilt das Ticket evtl. bis zum Ziel, wenn die Verkehrsunternehmen das anordnen — Durchsagen prüfen und Schaffner fragen." },
    cs: { seat: " Pokud je ve vlaku povinná rezervace, vezmi si před nástupem bezplatnou místenku (pokladna nebo průvodčí; vystavená ve vlaku: 20 zł).", em: " Při takovém omezení může jízdenka platit až do cíle, pokud to dopravci vyhlásí — sleduj oznámení a zeptej se průvodčího." },
    es: { seat: " Si el tren exige reserva, pide antes de subir la reserva de asiento gratuita (taquilla o revisor; emitida a bordo: 20 zł).", em: " Con esta incidencia el billete puede valer hasta el destino si las compañías lo disponen: mira los avisos y pregunta al revisor." },
    uk: { seat: " Якщо в поїзді обов’язкова резервація, перед посадкою візьми безкоштовне місце (каса або провідник; видане в поїзді: 20 zł).", em: " За такого збою квиток може діяти до кінцевої станції, якщо перевізники це оголосять — перевір повідомлення та запитай провідника." } };
  function ticketKind(r, nw) { return nw && r.intl ? "other" : r.k; }
  function ticketText(list, lang, nw) {
    var t = TICK[lang] || TICK.pl, x = TICK386[lang] || TICK386.pl;
    return (list || []).map(function (r) {
      var k = ticketKind(r, nw);
      return fill(t[k], r) + (nw && r.seat ? x.seat : "") + (r.n && !(nw && r.intl) ? (nw ? x.em : t.em) : "");
    }).join(" ");
  }
  // stacje odcinka z biegu pociągu (train-details)
  function legStops(l, d) {
    var r = d && Array.isArray(d.route) ? d.route : [], b = findStop(r, l.board.stationName, 0), a = b < 0 ? -1 : findStop(r, l.alight.stationName, b + 1);
    return a < 0 ? null : r.slice(b, a + 1).map(function (x) { return x.stationName; });
  }
  // Kandydaci z wyszukiwarki sprawdzeni na żywo (najwyżej 3): nieodwołani, z dostępnymi danymi, bez zerwanej przesiadki,
  // do złapania (odjazd ≥ teraz + 3) i z przyjazdem co najmniej 10 min przed obecną prognozą.
  // lateNums — numery spóźnionych pociągów, które wg rozkładu już odjechały: wtedy liczą się tylko połączenia zaczynające się jednym z nich.
  function fasterPick(itineraries, conn, o, nowMin, getTrain, lateNums) {
    var lim = o.eta - FAST_MIN, abs = function (it) { var m = hm(it.arrivalTime); return m == null ? 1e9 : m + (it.arrivalNextDay ? 1440 : 0); };
    var its = pickAlternatives(itineraries, 99).filter(function (it) { return (!lateNums || lateNums.indexOf(String(it.legs[0].train && it.legs[0].train.number)) >= 0) && abs(it) <= lim && it.legs.every(function (l) { return l && l.orderId; }); }).slice(0, 3);
    return Promise.all(its.map(function (it) {
      return Promise.all(it.legs.map(function (l) { return Promise.resolve(getTrain(l, conn.date)).catch(function () { return null; }); })).then(function (rs) {
        var r = evaluate({ date: conn.date, legs: it.legs }, rs, {}), f = r.legs[0], z = r.legs[r.legs.length - 1];
        if (r.status !== "ok" && r.status !== "risk") return null;
        var d0 = hm(f.plannedDep); if (d0 == null || f.boarded) return null;
        var dep = d0 + (f.delayDep || 0), arr = arrMinOf(z, it.legs[it.legs.length - 1], d0);
        if (dep < o.ready || (nowMin != null && dep < nowMin + 3) || arr == null || arr > lim) return null;
        return { it: it, dep: fmt(dep), arr: fmt(arr), arrMin: arr, gain: o.eta - arr, delay: f.delayDep || 0, started: f.started, platform: f.platformDep || "", risk: r.status === "risk", planned: f.plannedDep,
          ticket: ticketInfo(it, conn.legs.slice(o.keep), conn.date, { delay: o.delay }, function (l) { return legStops(l, rs[it.legs.indexOf(l)]); }) };
      });
    })).then(function (a) { return a.filter(Boolean).sort(function (p, q) { return p.arrMin - q.arrMin; }).slice(0, 2); });
  }
  // Całość: zwykłe wyszukanie od „ready” + (e) pociągi spóźnione, które wg rozkładu odjechały do 2 h wcześniej, a naprawdę dopiero odjadą
  // (7.12: IC 4207 SZTYGAR, plan 16:21, z Katowic 17:49). Drugie wyszukanie tylko, gdy tablica stacji pokazuje taki pociąg.
  // getPlan(q), getBoard(q) → Promise odpowiedzi /api/planner i /api/departures.
  function fasterFind(conn, o, nowMin, getPlan, getBoard, getTrain) {
    var q = altQuery(conn, o), t0 = fmt(Math.max(0, o.ready - 120)), soft = function (p) { return Promise.resolve(p).catch(function () { return null; }); };
    var a = soft(getPlan(q)).then(function (d) { return fasterPick(d && d.itineraries, conn, o, nowMin, getTrain); });
    var own = conn.legs.slice(o.keep).map(function (l) { return String(l.train && l.train.number); });
    var b = soft(getBoard({ station: o.station, date: conn.date, time: t0, lite: "1", limit: "400" })).then(function (d) {
      var nums = (d && Array.isArray(d.departures) ? d.departures : []).filter(function (x) {
        var p = hm(x.plannedTime), m = p + (Number(x.delay) || 0);
        return p != null && !x.terminates && !x.cancelled && p < o.ready && m >= o.ready && m <= o.eta - FAST_MIN && own.indexOf(String(x.train)) < 0;
      }).map(function (x) { return String(x.train); });
      if (!nums.length) return [];
      return soft(getPlan(Object.assign({}, q, { time: t0, maxResults: "12" }))).then(function (d) { return fasterPick(d && d.itineraries, conn, o, nowMin, getTrain, nums); });
    });
    return Promise.all([a, b]).then(function (r) {
      var seen = {};
      return r[0].concat(r[1]).sort(function (p, q) { return p.arrMin - q.arrMin; }).filter(function (x) { var k = x.it.legs.map(function (l) { return l.orderId; }).join("+"); return seen[k] ? false : (seen[k] = true); }).slice(0, 2);
    });
  }
  // Ponowne szukanie: inna stacja, opóźnienie zmienione o ≥ 10 min albo minęło „every” minut.
  function fasterAgain(prev, o, nowMin, every) { return !prev || prev.st !== o.station || Math.abs(prev.d - o.delay) >= FAST_MIN || nowMin - prev.at >= every || nowMin < prev.at; }
  var ALT_FMT = { pl: "{tr} o {dep} (przyj. {arr})", en: "{tr} at {dep} (arr. {arr})", de: "{tr} um {dep} (an {arr})", cs: "{tr} v {dep} (příj. {arr})", es: "{tr} a las {dep} (llega {arr})", uk: "{tr} о {dep} (приб. {arr})" };
  // „KŚ 40602 o 17:42 (przyj. 18:30)” — do treści powiadomienia.
  function altText(it, lang) {
    if (!it || !it.legs || !it.legs.length) return "";
    var tr = it.legs.map(function (l) { return trainLabel(l.train); }).join(" + ");
    return fill(ALT_FMT[lang] || ALT_FMT.pl, { tr: tr, dep: it.departureTime || it.legs[0].board.time, arr: it.arrivalTime || it.legs[it.legs.length - 1].alight.time });
  }

  // ---------- po podróży: dzienniczek tylko z potwierdzenia ----------
  // Planowy przyjazd na cel (minuty od północy dnia conn.date, może być > 1440).
  function lastArrMin(conn) {
    var w = timeWindow(conn, 0);
    return w ? w.endMin - 60 : null;
  }
  // Wpisy dzienniczka dla odcinków, którymi pasażer POTWIERDZIŁ, że jechał
  // (checked[i] === false = pominąć). Godziny rzeczywiste = plan + opóźnienie
  // z danych PLK (potwierdzone albo ostatnia prognoza). Format jak w dzienniczku.
  // opts.gzm — także odcinki GZM (autobus/tramwaj/trolejbus): linia jako numer, ikona jako kategoria, godziny z rozkładu + opóźnienie GZM na żywo.
  // Kilometry odcinka „zapamiętane raz”: najpierw ulubione trasy z dzienniczka (odcinek z tą samą parą stacji,
  // w obie strony), potem ostatni wpis dzienniczka z tą parą stacji i wpisanymi km.
  function kmFor(board, alight, trips, journal) {
    var n = function (s) { return String(s || "").trim().toLowerCase(); }, b = n(board), a = n(alight);
    if (!b || !a) return null;
    var list = Array.isArray(trips) ? trips : trips && typeof trips === "object" ? ["domPraca", "pracaDom"].filter(function (id) { return trips[id]; }).map(function (id) { var t = Object.assign({}, trips[id]); t.id = t.id || id; return t; }) : [];
    for (var pass = 0; pass < 2; pass++) for (var i = 0; i < list.length; i++) {
      var t = list[i]; if (!t) continue;
      var legs = t.leg1 ? [t.leg1, t.leg2] : [{ board: t.board, alight: t.alight }];
      for (var j = 0; j < legs.length; j++) {
        var l = legs[j]; if (!l || !l.board || !l.alight) continue;
        var hit = pass === 0 ? n(l.board) === b && n(l.alight) === a : n(l.board) === a && n(l.alight) === b;
        if (!hit) continue;
        var km = l.distanceKm != null && l.distanceKm !== "" ? Number(l.distanceKm) : !t.leg2 && t.distanceKm ? Number(t.distanceKm) : null;
        if (km != null && isFinite(km)) return { km: km, trip: pass === 0 ? t : null, legNumber: j + 1, src: "trasa" };
      }
    }
    var best = null;
    (Array.isArray(journal) ? journal : []).forEach(function (e) {
      if (!e || e.distanceKm == null || e.distanceKm === "" || e.mode === "gzm") return;
      var eb = n(e.boardStation), ea = n(e.alightStation);
      if (!((eb === b && ea === a) || (eb === a && ea === b))) return;
      var at = String(e.date || "") + String(e.createdAt || "");
      if (!best || at > best.at) best = { at: at, km: Number(e.distanceKm) };
    });
    return best && isFinite(best.km) ? { km: best.km, trip: null, src: "dzienniczek" } : null;
  }
  // TODO 237 (notatka 15.12): przejazd bez przesiadki przez stację, na której zwykle się przesiadasz — gdy całej pary
  // nie znamy, sumujemy znane odcinki między stacjami na trasie TEGO pociągu (route z PLK; najmniej kawałków).
  function kmAlongRoute(route, board, alight, trips, journal) {
    var bi = findStop(route, board, 0), ai = bi < 0 ? -1 : findStop(route, alight, bi + 1);
    if (bi < 0 || ai < 0) return null;
    var best = {}; best[bi] = { km: 0, n: 0 };
    for (var i = bi + 1; i <= ai; i++) for (var j = bi; j < i; j++) {
      if (!best[j]) continue;
      var k = kmFor(route[j].stationName, route[i].stationName, trips, journal);
      if (!k) continue;
      var c = { km: best[j].km + k.km, n: best[j].n + 1 };
      if (!best[i] || c.n < best[i].n) best[i] = c;
    }
    return best[ai] && best[ai].n > 1 ? { km: Math.round(best[ai].km * 10) / 10, trip: null, src: "suma" } : null;
  }
  function buildJournalEntries(conn, readings, checked, nowIso, opts) {
    var legs = conn.legs || [];
    var lc = function (s) { return String(s || "").trim().toLowerCase(); };
    var kmOn = opts && (opts.trips || opts.journal);
    var dur = function (a, b) { var x = hm(a), y = hm(b); if (x == null || y == null) return null; var d = y - x; if (d < 0) d += 1440; return d; };
    var out = [];
    legs.forEach(function (leg, i) {
      if (checked && checked[i] === false) return;
      var isG = leg.mode === "gzm";
      if (isG && !(opts && opts.gzm)) return;   // dzienniczek: domyślnie tylko przejazdy pociągiem
      var data = readings ? readings[i] : null;
      var r = readLeg(leg, data);
      var ok = r && !r.noData;
      var plannedDep = (ok && r.plannedDep) || leg.board.time;
      var plannedArr = (ok && r.plannedArr) || leg.alight.time;
      var dDep = ok ? (r.delayDep || 0) : 0, dArr = ok ? (r.delayArr || 0) : 0;
      var actualDep = fmt(hm(plannedDep) + dDep), actualArr = fmt(hm(plannedArr) + dArr);
      out.push({
        date: conn.date,
        trainNumber: (data && data.trainNumber) || (leg.train && leg.train.number) || "",
        category: (data && data.category) || (leg.train && leg.train.category) || "",
        boardStation: leg.board.stationName, alightStation: leg.alight.stationName,
        plannedDeparture: plannedDep, actualDeparture: actualDep,
        plannedArrival: plannedArr, actualArrival: actualArr,
        delayMinutes: dArr,
        plannedDurationMin: dur(plannedDep, plannedArr), actualDurationMin: dur(actualDep, actualArr),
        tripType: "inna",
        tripLabel: legs.length > 1 ? conn.from + " → " + conn.to : "",
        legNumber: legs.length > 1 ? i + 1 : null,
        distanceKm: null,
        scheduleId: isG ? "" : leg.scheduleId, orderId: isG ? "" : leg.orderId,
        mode: isG ? "gzm" : undefined, gzmTrip: isG ? leg.trip : undefined, gzmKind: isG ? leg.kind : undefined,
        _key: [conn.date, isG ? "gzm" : (leg.scheduleId || ""), isG ? String(leg.trip || "") : (leg.orderId || ""), lc(leg.board.stationName), lc(leg.alight.stationName)].join("|"),
        createdAt: nowIso || new Date().toISOString()
      });
      if (kmOn && !isG) {
        var k = kmFor(leg.board.stationName, leg.alight.stationName, opts.trips, opts.journal), e = out[out.length - 1];
        if (!k && opts.chain && data && Array.isArray(data.route)) k = kmAlongRoute(data.route, leg.board.stationName, leg.alight.stationName, opts.trips, opts.journal);
        if (k) { e.distanceKm = k.km; e._kt = k.trip; e._kl = k.legNumber; }
      }
    });
    // wszystkie odcinki pociągiem to odcinki TEJ SAMEJ ulubionej trasy → jej nazwa i typ (jak przy zapisie z biegu pociągu)
    if (kmOn) {
      var tr = out.filter(function (e) { return e.mode !== "gzm"; }), t0 = tr.length && tr[0]._kt;
      if (t0 && tr.every(function (e) { return e._kt === t0; })) tr.forEach(function (e) { e.tripType = t0.id || "inna"; e.tripLabel = t0.name || "trasa"; e.legNumber = t0.leg2 ? e._kl : null; });
      out.forEach(function (e) { delete e._kt; delete e._kl; });
    }
    return out;
  }
  var REMIND = {
    pl: "📓 Dojechałeś? Zapisz przejazd {from} → {to} w dzienniczku albo oznacz, że nie jechałeś.",
    en: "📓 Arrived? Save the {from} → {to} trip in your journal, or mark that you didn't travel.",
    de: "📓 Angekommen? Speichere die Fahrt {from} → {to} im Reisetagebuch oder markiere, dass du nicht gefahren bist.",
    cs: "📓 Dojel jsi? Ulož jízdu {from} → {to} do deníku, nebo označ, že jsi nejel.",
    es: "📓 ¿Has llegado? Guarda el viaje {from} → {to} en tu diario o marca que no viajaste.",
    uk: "📓 Доїхав? Збережи поїздку {from} → {to} у щоденнику або познач, що не їхав."
  };
  function remindMessage(conn, lang) {
    return { title: tx(lang).title, body: fill(REMIND[lang] || REMIND.pl, { from: conn.from, to: conn.to }) };
  }

  // ===== Przypomnienia o wyjściu z domu =====
  // cfg = { on, walk (min dojścia na stację/przystanek), mins: [30, 15] (przed WYJŚCIEM) }.
  // Wyjście = odjazd pierwszego odcinka − dojście (+ przesunięcie o opóźnienie pociągu).
  var REM_DEFAULTS = { walk: 10, mins: [30, 15] };
  function remindMins(cfg) {
    var m = (cfg && Array.isArray(cfg.mins) ? cfg.mins : REM_DEFAULTS.mins).map(Number).filter(function (x) { return x >= 1 && x <= 180; });
    m = m.filter(function (x, i) { return m.indexOf(x) === i; }).sort(function (a, b) { return b - a; });
    return m.slice(0, 5);
  }
  function remindPlan(conn, cfg, shift) {
    var l0 = conn && conn.legs && conn.legs[0]; if (!l0) return null;
    var dep = hm(l0.board.time); if (dep == null) return null;
    var walk = cfg && cfg.walk != null && cfg.walk !== "" ? Math.max(0, Math.min(120, Number(cfg.walk) || 0)) : REM_DEFAULTS.walk;
    var leave = dep - walk + (shift || 0);
    return { dep: dep, walk: walk, leave: leave, fires: remindMins(cfg).map(function (m) { return { m: m, at: leave - m }; }) };
  }
  // Przesunięcie wyjścia: tylko przy opóźnieniu ≥ 3 min (potwierdzonym, prognozie PLK albo bieżącym).
  function remindShift(reading) {
    if (!reading || reading.noData || reading.cancelled) return 0;
    var d = Number(reading.delayDep) || 0;
    return d >= 3 ? d : 0;
  }
  var REM_TX = {
    pl: { title: "⏰ Za {m} min wyjście", now: "⏰ Czas wychodzić", train: "pociąg", plat: "peron {p}", delay: "opóźnienie +{d} min — wyjdź o {t}", cancel: "⚫ pociąg odwołany wg PLK", may: "pociąg może nadrobić" },
    en: { title: "⏰ Leave in {m} min", now: "⏰ Time to leave", train: "train", plat: "platform {p}", delay: "delay +{d} min — leave at {t}", cancel: "⚫ train cancelled (PLK)", may: "the train may catch up" },
    de: { title: "⏰ In {m} Min. losgehen", now: "⏰ Zeit zu gehen", train: "Zug", plat: "Bahnsteig {p}", delay: "Verspätung +{d} Min. — geh um {t} los", cancel: "⚫ Zug fällt aus (PLK)", may: "der Zug kann aufholen" },
    cs: { title: "⏰ Za {m} min odchod", now: "⏰ Čas vyrazit", train: "vlak", plat: "nástupiště {p}", delay: "zpoždění +{d} min — vyraz v {t}", cancel: "⚫ vlak zrušen (PLK)", may: "vlak může dohnat zpoždění" },
    es: { title: "⏰ Sal en {m} min", now: "⏰ Hora de salir", train: "tren", plat: "andén {p}", delay: "retraso +{d} min: sal a las {t}", cancel: "⚫ tren cancelado (PLK)", may: "el tren puede recuperar tiempo" },
    uk: { title: "⏰ Через {m} хв виходь", now: "⏰ Час виходити", train: "потяг", plat: "перон {p}", delay: "затримка +{d} хв — виходь о {t}", cancel: "⚫ потяг скасовано (PLK)", may: "потяг може надолужити" }
  };
  // o = { m, conn, reading (readLeg pierwszego odcinka) | null, plan (remindPlan z przesunięciem) }
  function remindText(lang, o) {
    var t = REM_TX[lang] || REM_TX.pl, c = o.conn, l0 = c.legs[0], r = o.reading || null;
    var lab = l0.mode === "gzm" ? trainLabel(l0.train) : (t.train + " " + trainLabel(l0.train));
    var parts = [lab + " " + l0.board.time + " " + c.from + " → " + c.to];
    if (r && !r.noData && r.platformDep && r.platformDep !== "-") parts[0] += ", " + (isBus(r.platformDep) ? busName(lang) : fill(t.plat, { p: r.platformDep }));
    if (r && r.bus && !isBus(r.platformDep)) parts.push(busText(r.bus, lang));
    if (r && r.cancelled) parts.push(t.cancel);
    else if (o.shift) parts.push(fill(t.delay, { d: o.shift, t: fmt(o.plan.leave) }) + (l0.mode === "gzm" ? "" : " (" + t.may + ")"));
    return { title: o.m > 0 ? fill(t.title, { m: o.m }) : t.now, body: "→ " + parts.join(" · ") };
  }
  // Plik kalendarza: wydarzenie „wyjście” z alarmem przed nim (VALARM) — dla każdego przypomnienia.
  function remindIcs(conn, cfg, title) {
    var p = remindPlan(conn, cfg, 0); if (!p) return "";
    var d = String(conn.date).replace(/-/g, "");
    var at = function (min) { var day = new Date(Date.parse(conn.date + "T00:00:00Z") + Math.floor(min / 1440) * 86400000).toISOString().slice(0, 10).replace(/-/g, ""); min = ((min % 1440) + 1440) % 1440; return day + "T" + String(Math.floor(min / 60)).padStart(2, "0") + String(min % 60).padStart(2, "0") + "00"; };
    var esc = function (x) { return String(x || "").replace(/[\\;,]/g, function (ch) { return "\\" + ch; }).replace(/\n/g, "\\n"); };
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//czy-zdaze//przypomnienie//PL", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      "UID:" + conn.id.replace(/[^A-Za-z0-9]/g, "") + "-" + d + "@czy-zdaze", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
      "DTSTART;TZID=Europe/Warsaw:" + at(p.leave), "DTEND;TZID=Europe/Warsaw:" + at(p.dep), "SUMMARY:" + esc(title), "DESCRIPTION:" + esc(conn.from + " → " + conn.to + " · " + conn.legs[0].board.time)];
    p.fires.forEach(function (f) { lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(title), "TRIGGER:-PT" + f.m + "M", "END:VALARM"); });
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(title), "TRIGGER:PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR");
    return lines.join("\r\n");
  }

  // ===== TODO 298 (22.12): przypomnienia w podróży — własna treść, chwila liczona z przyjazdu na żywo (bez GPS) =====
  // Profil tripNotes = [{ id, text, k: "before"|"arr"|"at", m (min przed), t ("HH:MM" dla „at”), rep (co podróż na tej trasie),
  //   conn, date, dep, arr (powiązana podróż: minuty planu — zapas, gdy połączenie zniknie z Pilnowanych), from, to,
  //   acks: [klucz podróży], snoozes: { klucz podróży: "RRRR-MM-DDTHH:MM" } }]. Klucz podróży = data|id połączenia.
  // Czas „ścienny” Polski jako liczba minut od 1970 (absMin), więc podróż i drzemka przez północ liczą się zwyczajnie.
  var NOTE_MAX = 30, NOTE_LEN = 120, NOTE_WAIT = 240;
  function absMin(date, min) { return Date.parse(date + "T00:00:00Z") / 60000 + (min || 0); }
  function absOf(at) { var m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(at || ""); return m ? absMin(m[1], +m[2] * 60 + +m[3]) : null; }
  function absDate(abs) { return new Date(abs * 60000).toISOString().slice(0, 10); }
  function notesOf(list) {
    return (Array.isArray(list) ? list : []).filter(function (n) { return n && n.id && typeof n.text === "string" && n.text.trim() && (n.k === "before" || n.k === "arr" || (n.k === "at" && hm(n.t) != null)); }).slice(0, NOTE_MAX);
  }
  function noteBind(note, conn) {
    var a = lastArrMin(conn), d = hm(conn.legs[0].board.time);
    return Object.assign({}, note, { conn: conn.id, date: conn.date, dep: d, arr: a, from: conn.from, to: conn.to });
  }
  function noteRoute(note, conn) { return norm(note.from) === norm(conn.from) && norm(note.to) === norm(conn.to); }
  // Chwila wg planu, w minutach od północy dnia podróży.
  function noteAt(note, dep, arr) {
    if (note.k === "at") { var t = hm(note.t); return dep != null && t < dep ? t + 1440 : t; }
    if (arr == null) return null;
    return note.k === "arr" ? arr : arr - Math.max(1, Math.min(180, Number(note.m) || 5));
  }
  // Podróże, przy których przypomnienie ma się odezwać. Jednorazowe: swoja podróż; „co podróż”: każda pilnowana na tej trasie.
  // Podróż, której nie ma już w Pilnowanych (np. zapisana do dzienniczka), zostaje wg zapisanego planu.
  function noteOccs(notes, conns) {
    var out = [];
    notesOf(notes).forEach(function (n) {
      var seen = {}, put = function (c) {
        var b = c ? noteBind(n, c) : n, at = noteAt(n, b.dep, b.arr); if (!b.date || at == null) return;
        if (n.rep && n.since && absMin(b.date, at) < n.since) return;   // „co podróż” nie dotyczy podróży sprzed dodania
        var key = b.date + "|" + b.conn; seen[key] = 1;
        out.push({ note: n, conn: c, key: key, date: b.date, from: b.from, to: b.to, arr: b.arr, at: absMin(b.date, at),
          acked: (n.acks || []).indexOf(key) >= 0, snooze: absOf(n.snoozes && n.snoozes[key]) });
      };
      (conns || []).forEach(function (c) { if (c && c.legs && c.legs.length && (c.id === n.conn || (n.rep && noteRoute(n, c)))) put(c); });
      if (n.conn && n.date && !seen[n.date + "|" + n.conn]) put(null);
    });
    return out;
  }
  // Co wiemy o podróży: r = odczyty readLeg wszystkich odcinków. changed — odwołany pociąg albo przesiadka, która się nie uda:
  // przypomnienie idzie wtedy o planowej godzinie (decyzja autora 22.12), z dopiskiem.
  function noteTrip(conn, r) {
    var res = { changed: false, delay: 0, live: false };
    if (!conn || !r || !r.length) return res;
    if (r.some(function (x) { return x && x.cancelled; })) res.changed = true;
    for (var i = 0; i < conn.legs.length - 1; i++) {
      if (!r[i] || !r[i + 1] || r[i].noData || r[i + 1].noData) continue;
      var s = evalTransfer(conn.legs[i], conn.legs[i + 1], r[i], r[i + 1], DEFAULTS.minTransfer).status;
      if (s === "broken" || s === "cancelled") res.changed = true;
    }
    var l = r[conn.legs.length - 1];
    if (l && !l.noData) { res.live = l.arrSource !== "sched"; if (!res.changed) res.delay = Math.max(0, Number(l.delayArr) || 0); }
    return res;
  }
  function noteFire(occ, trip) { return occ.at + (occ.note.k === "at" || !trip || trip.changed ? 0 : Math.min(trip.delay, NOTE_WAIT)); }
  // Stan na ekranie: "wait" | "due" (czas minął, czeka na „Zrobione” albo „później”) | "snoozed" | "done".
  function noteState(occ, now, trip) {
    if (occ.acked) return "done";
    if (occ.snooze != null) return now < occ.snooze ? "snoozed" : "due";
    return now >= noteFire(occ, trip) ? "due" : "wait";
  }
  // „Przypomnij później” o ręcznie wpisanej godzinie: dziś, a gdy ta godzina już minęła — jutro.
  function noteSnooze(note, key, time, now) {
    var t = hm(time); if (t == null) return null;
    var day = absMin(absDate(now)), at = day + t <= now ? day + t + 1440 : day + t, sn = Object.assign({}, note.snoozes || {});
    sn[key] = absDate(at) + "T" + fmt(at - absMin(absDate(at)));
    return Object.assign({}, note, { snoozes: sn, acks: (note.acks || []).filter(function (k) { return k !== key; }) });
  }
  // „Zrobione”: jednorazowe znika (null), „co podróż” milknie tylko przy tej podróży.
  function noteAck(note, key) {
    if (!note.rep) return null;
    var sn = Object.assign({}, note.snoozes || {}); delete sn[key];
    return Object.assign({}, note, { snoozes: sn, acks: (note.acks || []).filter(function (k) { return k !== key; }).concat([key]).slice(-20) });
  }
  // Porządki: jednorazowe dwa dni po podróży (albo po ostatnim „później”), stare klucze w „co podróż”.
  function notePrune(list, today) {
    var min = addDays(today, -1);
    return notesOf(list).map(function (n) {
      var sn = {}; Object.keys(n.snoozes || {}).forEach(function (k) { if (String(n.snoozes[k]).slice(0, 10) >= min) sn[k] = n.snoozes[k]; });
      return Object.assign({}, n, { snoozes: sn, acks: (n.acks || []).filter(function (k) { return k.slice(0, 10) >= addDays(today, -3); }) });
    }).filter(function (n) { return n.rep || n.date >= min || Object.keys(n.snoozes).length; });
  }
  // Zmiana połączenia (plan B, inny przystanek): przypomnienia i odłożone przechodzą na nowe. „Co podróż” zachowuje swoją trasę.
  function notesMove(list, oldId, conn) {
    return notesOf(list).map(function (n) {
      if (n.conn !== oldId && !Object.keys(n.snoozes || {}).some(function (k) { return k.slice(11) === oldId; })) return n;
      var m = n.conn === oldId ? noteBind(n, conn) : Object.assign({}, n); if (n.rep) { m.from = n.from; m.to = n.to; }
      m.snoozes = {}; Object.keys(n.snoozes || {}).forEach(function (k) { m.snoozes[k.slice(11) === oldId ? conn.date + "|" + conn.id : k] = n.snoozes[k]; });
      return m;
    });
  }
  // Podróż zakończona (dzienniczek / „nie jechałem”) i znika z Pilnowanych: „co podróż” zapamiętuje ją, żeby np. „o 18:00” jeszcze przyszło.
  function notesFinish(list, conn) {
    return notesOf(list).map(function (n) { return n.rep && noteRoute(n, conn) ? noteBind(n, conn) : n; });
  }
  // Połączenie usunięte ręcznie z Pilnowanych: jego przypomnienia też (odłożone „na później” zostają).
  function notesDrop(list, id) {
    return notesOf(list).filter(function (n) { return n.conn !== id || n.rep || Object.keys(n.snoozes || {}).length; })
      .map(function (n) { return n.conn === id && n.rep ? Object.assign({}, n, { conn: "", date: "" }) : n; });
  }
  // Ostatni dzień, w którym serwer musi zaglądać do profilu ("" = wcale). Późny wieczór: także następny dzień.
  function noteLast(notes, conns) {
    var last = "";
    noteOccs(notes, conns).forEach(function (o) {
      if (o.acked) return;
      var d = absDate(o.snooze != null ? o.snooze + 15 : o.at + NOTE_WAIT); if (d > last) last = d;
    });
    return last;
  }
  var NOTE_TX = {
    pl: { at: "przyjazd {s} {t}", sched: "wg rozkładu", delay: "opóźnienie +{d} min", changed: "⚠️ podróż się zmieniła (odwołany pociąg albo zerwana przesiadka) — godzina wg planu", snoozed: "przełożone przypomnienie", later: "⏰ Przypomnij później" },
    en: { at: "arrival {s} {t}", sched: "scheduled", delay: "delay +{d} min", changed: "⚠️ your trip changed (cancelled train or missed connection) — planned time", snoozed: "snoozed reminder", later: "⏰ Remind me later" },
    de: { at: "Ankunft {s} {t}", sched: "laut Fahrplan", delay: "Verspätung +{d} Min.", changed: "⚠️ deine Fahrt hat sich geändert (Zugausfall oder verpasster Anschluss) — geplante Zeit", snoozed: "verschobene Erinnerung", later: "⏰ Später erinnern" },
    cs: { at: "příjezd {s} {t}", sched: "podle jízdního řádu", delay: "zpoždění +{d} min", changed: "⚠️ cesta se změnila (zrušený vlak nebo ujetý přípoj) — čas podle plánu", snoozed: "odložené připomenutí", later: "⏰ Připomenout později" },
    es: { at: "llegada {s} {t}", sched: "según horario", delay: "retraso +{d} min", changed: "⚠️ el viaje ha cambiado (tren cancelado o transbordo perdido): hora prevista", snoozed: "recordatorio aplazado", later: "⏰ Recordar más tarde" },
    uk: { at: "прибуття {s} {t}", sched: "за розкладом", delay: "затримка +{d} хв", changed: "⚠️ поїздка змінилася (скасований потяг або втрачена пересадка) — час за планом", snoozed: "відкладене нагадування", later: "⏰ Нагадати пізніше" }
  };
  function noteText(lang, occ, trip, snoozed) {
    var t = NOTE_TX[lang] || NOTE_TX.pl, p = [];
    if (snoozed) p.push(t.snoozed, occ.from + " → " + occ.to);
    else {
      p.push(fill(t.at, { s: occ.to, t: fmt(occ.arr + (trip && !trip.changed ? trip.delay : 0)) }) + (trip && trip.live ? "" : " (" + t.sched + ")"));
      if (trip && trip.changed) p.push(t.changed); else if (trip && trip.delay) p.push(fill(t.delay, { d: trip.delay }));
    }
    return { title: "📝 " + String(occ.note.text).trim().slice(0, NOTE_LEN), body: p.join(" · "), later: t.later };
  }
  // Pilnowane połączenia profilu: ręczne + z planu dzienniczka (jak w push-tick) — wspólne dla remind-tick i profile.js.
  function connectionsOf(profile) {
    var manual = Array.isArray(profile.guardedConnections) ? profile.guardedConnections.filter(function (c) { return c && c.id && Array.isArray(c.legs) && c.legs.length; }) : [];
    var list = manual.slice(), s = profile.guardSettings && typeof profile.guardSettings === "object" ? profile.guardSettings : {};
    if (s.autoPlan !== false) {
      var off = Array.isArray(profile.guardPlanOff) ? profile.guardPlanOff : [], have = {};
      manual.forEach(function (c) { have[c.id] = 1; });
      fromPlannedTrips(profile.plannedTrips).forEach(function (c) { if (off.indexOf(c.id) < 0 && !have[c.id] && !have[c.id.replace(/^plan:/, "")]) list.push(c); });
    }
    return list;
  }

  var api = {
    NOTE_LEN: NOTE_LEN, NOTE_MAX: NOTE_MAX, absMin: absMin, absDate: absDate, notesOf: notesOf, noteBind: noteBind, noteRoute: noteRoute, noteOccs: noteOccs, noteTrip: noteTrip, noteFire: noteFire,
    noteState: noteState, noteSnooze: noteSnooze, noteAck: noteAck, notePrune: notePrune, notesDrop: notesDrop, notesMove: notesMove, notesFinish: notesFinish, noteLast: noteLast, noteText: noteText, connectionsOf: connectionsOf,
    REM_DEFAULTS: REM_DEFAULTS, remindMins: remindMins, remindPlan: remindPlan, remindShift: remindShift, remindText: remindText, remindIcs: remindIcs,
    DEFAULTS: DEFAULTS, RANK: RANK, MAX_ACTIVE: MAX_ACTIVE,
    lastArrMin: lastArrMin, stopDelay: stopDelay, stayStops: stayStops, stayBest: stayBest, buildJournalEntries: buildJournalEntries, kmFor: kmFor, remindMessage: remindMessage,
    altOrigin: altOrigin, altQuery: altQuery, pickAlternatives: pickAlternatives, altText: altText, filterCancelledAlts: filterCancelledAlts, fasterOrigin: fasterOrigin, fasterPick: fasterPick, fasterAgain: fasterAgain, fasterFind: fasterFind, ticketInfo: ticketInfo, ticketText: ticketText, ticketKind: ticketKind, legStops: legStops, honUrl: HON_URL,
    norm: norm, hm: hm, fmt: fmt, addDays: addDays, legDate: legDate, nightBack: nightBack, nightRunDate: nightRunDate, connectionId: connectionId, fromItinerary: fromItinerary, fromPlannedTrips: fromPlannedTrips,
    timeWindow: timeWindow, isActive: isActive, readLeg: readLeg, plkStart: plkStart, evalTransfer: evalTransfer, evaluate: evaluate, setSoftMargin: setSoftMargin,
    rising: rising, shouldNotify: shouldNotify, message: message, tx: tx, trainLabel: trainLabel,
    isCancelled: isCancelled, partialCancel: partialCancel, likelyCancelled: likelyCancelled,
    setRotPairs: setRotPairs, rotationQuery: rotationQuery, rotationFrom: rotationFrom, rotationRisk: rotationRisk, rotationText: rotationText,
    rotationLive: rotationLive, rotationResolve: rotationResolve, rotationLine: rotationLine,
    lineOf: lineOf, waitHint: waitHint, waitText: waitText, isBus: isBus, busOf: busOf, busText: busText, busBadge: busBadge, busName: busName, gx: gx, xferHint: xferHint, xferClass: xferClass, unifyOn: unifyOn, phaseText: phaseText, noDepText: noDepText, phaseBadge: phaseBadge
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.GuardCore = api;
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this));
