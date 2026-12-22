// Testy mapki dojścia (TODO 277): node scripts/dojscie-test.js
const D = require("../dojscie.js"); let ok = 0, bad = 0;
const t = (n, c) => { if (c) ok++; else { bad++; console.log("  ✘ " + n); } }, near = (a, b, e) => Math.abs(a - b) <= e;
const L = [[50.3, 18.95], [50.301, 18.95], [50.301, 18.952]], all = D.dist(L[0], L[1]) + D.dist(L[1], L[2]);
t("odległość: 0,001° szerokości = 111 m", near(D.dist(L[0], L[1]), 111.2, 0.5));
t("start: zostaje cała droga", near(D.along(L, L[0]).left, all, 1) && D.along(L, L[0]).off < 0.1);
t("połowa pierwszego odcinka", near(D.along(L, [50.3005, 18.95]).left, all - 55.6, 1));
t("obok drogi: odległość od drogi", near(D.along(L, [50.3005, 18.9493]).off, 49.8, 1));
t("meta: 0 m", D.along(L, L[2]).left < 0.5);
t("jeden punkt", D.along([L[0]], L[0]).off === 0);
const r = D.parseRoute({ code: "Ok", routes: [{ distance: 250, geometry: { coordinates: [[18.95, 50.3], [18.952, 50.301]] } }] });
t("odpowiedź serwera: lon,lat → lat,lon", r.m === 250 && r.pts[0][0] === 50.3 && r.pts[1][1] === 18.952);
t("brak drogi / zła odpowiedź → null", D.parseRoute({ code: "NoRoute" }) === null && D.parseRoute(null) === null && D.parseRoute({ code: "Ok", routes: [] }) === null);
t("minuty w górę, najmniej 1", D.minutes(5) === 1 && D.minutes(73) === 2);
const g = D.googleUrl({ lat: 50.25, lon: 19 }, true), w = D.googleUrl({ lat: 50.25, lon: 19 }, false);
t("Mapy Google, Android: nawigacja piesza + zwykły link w zapasie", g.startsWith("intent:q=50.250000,19.000000&mode=w#Intent;scheme=google.navigation;package=com.google.android.apps.maps;") && g.includes(encodeURIComponent(w)) && g.endsWith(";end"));
t("Mapy Google, inne: link pieszy", w.includes("travelmode=walking") && w.endsWith("50.250000,19.000000"));
console.log((bad ? "✘ " : "OK: ") + ok + " testów mapki dojścia" + (bad ? ", błędów " + bad : "")); process.exit(bad ? 1 : 0);
