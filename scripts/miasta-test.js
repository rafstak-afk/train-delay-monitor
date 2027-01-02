// Wspólny formularz planera: przystanki nowych miast (miasta.js — stopsIn, choose). Uruchomienie: node scripts/miasta-test.js
global.window = {}; global.localStorage = { getItem: () => null }; require("../miasta.js");
const M = window.Miasta, N = { olk: ["Olkusz Supersam"], bie: ["Wapienica Zapora", "Wapienica ARR", "Dworzec", "Hotel Prezydent"], ryb: ["Plac Wolności", "Dworzec"], opo: ["Rynek"] };
const S = (q, mix, o) => Object.assign({ q, mix: mix || "" }, o), R = { rail: true, mix: "x" }; let bad = 0;
const t = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log((ok ? "✓ " : "✗ ") + n + (ok ? "" : " → " + JSON.stringify(a))); if (!ok) bad++; };
t("stacja → „wapienica zapora” (małe litery)", M.choose(N, [S("Tarnowskie Góry", "x", R), S("wapienica zapora")]), { city: "bie", names: [null, "Wapienica Zapora"] });
t("nazwa z miastem: Rybnik Plac Wolności", M.choose(N, [S("Katowice", "x", R), S("Rybnik Plac Wolności")]), { city: "ryb", names: [null, "Plac Wolności"] });
t("wybór z listy ma pierwszeństwo", M.choose(N, [S("Katowice", "x", R), S("Dworzec", "x", { pick: "ryb" })]), { city: "ryb", names: [null, "Dworzec"] });
t("ta sama nazwa w GZM, bez wyboru → GZM", M.choose(N, [S("Katowice", "x", R), S("Dworzec", "x")]), null);
t("dwa przystanki Bielska, jeden także w GZM", M.choose(N, [S("Dworzec", "x"), S("Wapienica Zapora")]), { city: "bie", names: ["Dworzec", "Wapienica Zapora"] });
t("adres z nazwą miasta", M.choose(N, [S("Katowice", "x", R), S("Długa 5, Rybnik")]), { city: "ryb", names: [null, null] });
t("dwie stacje kolejowe → bez zmian", M.choose(N, [S("Katowice", "x", R), S("Opole Główne", "x", R)]), null);
t("nieznana nazwa → bez zmian", M.choose(N, [S("Katowice", "x", R), S("Xyz")]), null);
t("Olkusz: ta sama nazwa w MLD, Skąd = adres", M.own(N, ["Dom", "Olkusz Supersam"]), "olk");
t("Olkusz: nazwa z MLD nie odbiera go", M.choose(N, [S("Katowice Dworzec", "x"), S("Olkusz Supersam", "x")]), { city: "olk", names: [null, "Olkusz Supersam"] });
t("bez nazwy Olkusza → nic", M.own(N, ["Dom", "Rynek"]), null);
process.exit(bad ? 1 : 0);
