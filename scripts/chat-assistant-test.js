// Testy rozmów asystenta 💬 (chat-assistant.js) — uruchamiać przed KAŻDĄ
// zmianą w asystencie:   node scripts/chat-assistant-test.js
//
// Każdy scenariusz to prawdziwa rozmowa: wysyłamy zdania, klikamy przyciski
// i sprawdzamy, co asystent ustalił i co odpowiedział. Bez przeglądarki —
// minimalna atrapa DOM poniżej wystarcza, bo asystent buduje okno sam.
// Najważniejsza zasada, której pilnują testy: asystent NIE MOŻE zgadywać ani
// po cichu podstawiać stacji/terminu z poprzedniej rozmowy — ma dopytać.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const SRC = fs.readFileSync(path.join(ROOT, "chat-assistant.js"), "utf8");
const STATIONS = fs.readFileSync(path.join(ROOT, "data", "stations-pl.json"), "utf8");
const PL = JSON.parse(fs.readFileSync(path.join(ROOT, "i18n", "pl.json"), "utf8"));

// ---------- atrapa DOM ----------
class El {
  constructor(tag) {
    this.tagName = String(tag || "div").toUpperCase();
    this.children = []; this.parent = null; this.style = {}; this.attrs = {};
    this.listeners = {}; this.className = ""; this._text = ""; this._q = {};
    this.id = ""; this.type = ""; this.value = ""; this.title = "";
    this.scrollTop = 0; this.scrollHeight = 0;
    const self = this;
    this.classList = {
      add(c) { const s = new Set(self.className.split(/\s+/).filter(Boolean)); s.add(c); self.className = [...s].join(" "); },
      remove(c) { self.className = self.className.split(/\s+/).filter(x => x && x !== c).join(" "); },
      contains(c) { return self.className.split(/\s+/).includes(c); }
    };
  }
  get childNodes() { return this.children; }
  appendChild(c) { if (c.parent) c.remove(); c.parent = this; this.children.push(c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); this.parent = null; }
  contains(x) { for (let n = x; n; n = n.parent) if (n === this) return true; return false; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(""); }
  set innerHTML(v) { this._text = ""; this.children = []; this._q = {}; }
  get innerHTML() { return ""; }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener() {}
  dispatch(t, ev) { (this.listeners[t] || []).slice().forEach(f => f(Object.assign({ type: t, target: this, preventDefault() {} }, ev || {}))); }
  click() { this.dispatch("click"); }
  focus() {}
  closest() { return null; }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  // Elementy z innerHTML okna (nagłówek, log, formularz) tworzymy na żądanie.
  querySelector(sel) {
    const found = this.all().find(n => sel.startsWith(".") && n.classList.contains(sel.slice(1)));
    if (found) return found;
    if (!this._q[sel]) { const e = new El(sel === "form" || sel === "input" ? sel : "div"); this._q[sel] = e; e.parent = this; }
    return this._q[sel];
  }
  querySelectorAll(sel) { return this.all().filter(n => sel.startsWith(".") && n.classList.contains(sel.slice(1))); }
}

function makeEnv(opts) {
  opts = opts || {};
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const body = new El("body"), head = new El("head");
  const document = {
    readyState: "complete", body, head,
    createElement: t => new El(t),
    getElementById: id => body.all().concat(head.all()).find(n => n.id === id) || null,
    querySelector: () => null,
    addEventListener() {}, removeEventListener() {}
  };
  const I18n = {
    t(k, p) { let v = k.split(".").reduce((o, x) => (o && o[x] != null ? o[x] : undefined), PL); if (typeof v !== "string") return k; if (p) v = v.replace(/\{(\w+)\}/g, (m, n) => (p[n] != null ? p[n] : m)); return v; },
    getLang: () => "pl", ready: Promise.resolve()
  };
  const location = { href: "", pathname: "/", search: "" };
  const window = { addEventListener() {}, I18n, location };
  const ctx = {
    window, document, I18n, location, console, URLSearchParams, Promise, Date, Math, JSON, setTimeout, clearTimeout,
    localStorage: store(), sessionStorage: store(),
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(STATIONS)) })
  };
  window.localStorage = ctx.localStorage; window.sessionStorage = ctx.sessionStorage;
  if (opts.author) ctx.localStorage.setItem("showVersionBadge", "1");
  if (opts.fetch) { const base = ctx.fetch; ctx.fetch = (u, o) => opts.fetch(String(u), o) || base(u, o); }
  if (opts.lang) I18n.getLang = () => opts.lang;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "miasta.js"), "utf8"), ctx);
  ctx.Miasta = window.Miasta;
  vm.runInContext(SRC, ctx);
  return ctx;
}

const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };

// ---------- jedna rozmowa ----------

async function session(opts) {
  const env = makeEnv(opts);
  const CA = env.window.ChatAssistant;
  await CA._loadStations();
  CA.open();
  await flush();
  const panel = env.document.body.all().find(n => n.classList.contains("ca-panel"));
  const log = panel.querySelector(".ca-log");
  const input = panel.querySelector("input");
  const form = panel.querySelector("form");
  // Nowe wiadomości = węzły, których jeszcze nie widzieliśmy (usuwane przyciski
  // zmieniają liczbę dzieci, więc nie liczymy po indeksie).
  const seen = new Set(log.children);
  const fresh = () => { const out = log.children.filter(n => !seen.has(n)); out.forEach(n => seen.add(n)); return out; };
  const botText = nodes => nodes.filter(n => n.classList.contains("ca-bot")).map(n => n.textContent).join("\n");
  const options = () => log.querySelectorAll(".ca-opt").map(b => b.textContent);
  const api = {
    env, CA, log,
    state: () => CA._state(),
    async say(text) { input.value = text; form.dispatch("submit"); await flush(); api.last = botText(fresh()); return api.last; },
    async click(label) {
      const b = log.querySelectorAll(".ca-opt").find(x => x.textContent.includes(label));
      if (!b) throw new Error("brak przycisku „" + label + "”; są: " + options().join(" | "));
      b.click(); await flush(); api.last = botText(fresh()); return api.last;
    },
    options,
    // pisanie (bez wysyłania) — zwraca podpowiedzi stacji nad polem
    type(text) { input.value = text; input.dispatch("input"); return panel.querySelector(".ca-suggest").children.map(n => n.textContent); },
    pickSuggestion(name) {
      const b = panel.querySelector(".ca-suggest").children.find(n => n.textContent === name);
      if (!b) throw new Error("brak podpowiedzi „" + name + "”");
      b.dispatch("mousedown"); b.click(); return input.value;
    },
    key(k) { input.dispatch("keydown", { key: k }); return input.value; },
    inputValue: () => input.value,
    clickHeader(cls) { panel.querySelector(cls).click(); return flush().then(() => { api.last = botText(fresh()); return api.last; }); },
    last: ""
  };
  return api;
}

// ---------- asercje ----------
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const TODAY = iso(new Date());
const TOMORROW = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return iso(d); })();
function expect(cond, msg) { if (!cond) throw new Error(msg); }
const name = s => (s ? s.name : null);
function expectStation(st, key, want) {
  expect(name(st[key]) === want, key + ": oczekiwano „" + want + "”, jest „" + name(st[key]) + "”");
}
function expectEmpty(st, key) { expect(!st[key], key + " powinno być puste (dopytać), a jest „" + name(st[key]) + "”"); }
function expectSaid(c, frag) { expect(c.last.includes(frag), "odpowiedź bez „" + frag + "”:\n      " + c.last.replace(/\n/g, "\n      ")); }

// ---------- scenariusze ----------
const T = [];
const test = (title, fn) => T.push({ title, fn });

test("Dyżurny bez darmowej puli AI → zwykły asystent, z „bez Intercity”", async () => {
  const asked = [];
  const reply = j => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(j) });
  const c = await session({ author: true, fetch: u => {
    if (u === "/api/rozmowa") { asked.push(u); return reply({ rz: true, ok: false, reason: "no_quota" }); }
    if (u === "/api/asystent") return reply({ ok: false, reason: "no_ai" });
    return null;
  } });
  await c.say("Wyjazd jutro po 18 Z  Krakowa głównego bez Intercity do Tarnowskie Góry");
  for (let i = 0; i < 5; i++) await flush();
  const st = c.state(), log = c.log.textContent;
  expect(log.includes("Darmowa pula AI na dziś jest wyczerpana"), "brak komunikatu o przełączeniu");
  expectStation(st, "from", "Kraków Główny"); expectStation(st, "to", "Tarnowskie Góry");
  expect(st.date === TOMORROW && st.time === "18:00", "termin " + st.date + " " + st.time);
  expect(st.exclude.length === 1 && st.exclude[0].code === "IC", "brak wykluczenia Intercity");
  await c.say("z Katowic do Gliwic");
  expect(asked.length === 1, "po wyczerpaniu puli nie pytamy już Dyżurnego");
});

test("pełne zdanie bez „z”: Częstochowa do Tarnowskich Gór dziś po 18 bezpośrednio", async () => {
  const c = await session();
  await c.say("częstochowa do tarnowskie góry  dziś po 18:00 bezpośrednio");
  const st = c.state();
  expectStation(st, "from", "Częstochowa"); expectStation(st, "to", "Tarnowskie Góry");
  expect(st.time === "18:00", "godzina " + st.time); expect(st.date === TODAY, "data " + st.date); expect(st.direct, "tylko bezpośrednie");
  expectSaid(c, "Szukać?");
});

test("dwie stacje bez przyimków + „pierwsze połączenie”", async () => {
  const c = await session();
  await c.say("bytom szklarska poręba górna jutro pierwsze połączenie");
  const st = c.state();
  expectStation(st, "from", "Bytom"); expectStation(st, "to", "Szklarska Poręba Górna");
  expect(st.date === TOMORROW, "data " + st.date); expect(st.time === "00:00", "godzina " + st.time);
});

test("nowa trasa NIE dziedziczy stacji z poprzedniej rozmowy", async () => {
  const c = await session();
  await c.say("z Katowic do Gliwic jutro o 7");
  expectStation(c.state(), "from", "Katowice");
  await c.say("częstochowa do tarnowskie góry");
  const st = c.state();
  expectStation(st, "from", "Częstochowa"); expectStation(st, "to", "Tarnowskie Góry");
  expect(!st.time, "godzina z poprzedniej trasy nie powinna zostać: " + st.time);
});

test("nowa trasa NIE dziedziczy wykluczonych przewoźników ani czasu przesiadki", async () => {
  const c = await session();
  await c.say("z Katowic do Gliwic bez Intercity 10 minut na przesiadkę");
  expect(c.state().exclude.length === 1 && c.state().transfer === 10, "pierwsza trasa nie ustawiła IC/10 min");
  await c.say("bytom szklarska poręba górna jutro pierwsze połączenie");
  expect(!c.state().exclude.length, "zostało wykluczenie: " + c.state().exclude.map(x => x.name).join(", "));
  expect(c.state().transfer == null, "został czas przesiadki: " + c.state().transfer);
  expect(!c.last.includes("bez:"), "podsumowanie pokazuje „bez:”");
});

test("brak stacji początkowej → pytanie, poprzednia tylko jako propozycja", async () => {
  const c = await session();
  await c.say("z Katowic do Gliwic");
  await c.say("chcę jechać do Bytomia");
  const st = c.state();
  expectEmpty(st, "from"); expectStation(st, "to", "Bytom");
  expectSaid(c, "Skąd jedziesz?");
  // „📍 Moja lokalizacja” może być pierwsza (decyzja 10.11); poprzednia stacja — pierwsza ze stacji
  const stOpts = c.options().filter(o => !/^📍|^✏️/.test(o));
  expect(stOpts[0] === "Katowice", "pierwsza stacja w propozycjach powinna być poprzednią: " + c.options().join(" | "));
});

test("sama nowa data nie zmienia po cichu trasy z nierozpoznanymi słowami", async () => {
  const c = await session();
  await c.say("z Katowic do Gliwic");
  await c.say("xyz abc jutro");
  expectEmpty(c.state(), "from");
  expectSaid(c, "Nie rozpoznałem stacji");
});

test("odpowiedź na „Dokąd?” z dodatkiem: „Lublin Główny przez Kielce”", async () => {
  const c = await session();
  await c.say("chcę jechać z Tarnowskich Gór");
  expectSaid(c, "Dokąd jedziesz?");
  await c.say("Lublin Główny przez Kielce");
  expectStation(c.state(), "from", "Tarnowskie Góry");
  expectStation(c.state(), "to", "Lublin Główny");
  if (!c.state().via) await c.click("Kielce Główne");
  expectStation(c.state(), "via", "Kielce Główne");
  expectSaid(c, "Szukać?");
});

test("odpowiedź na „Skąd?” z terminem: „Bytom jutro o 7”", async () => {
  const c = await session();
  await c.say("chcę jechać do Gliwic");
  expectSaid(c, "Skąd jedziesz?");
  await c.say("Bytom jutro o 7");
  const st = c.state();
  expectStation(st, "from", "Bytom"); expectStation(st, "to", "Gliwice");
  expect(st.time === "07:00" && st.date === TOMORROW, "termin " + st.date + " " + st.time);
});

test("odpowiedź na „Skąd?” dwiema stacjami: „tarnowskie góry lublin główny”", async () => {
  const c = await session();
  await c.say("chcę jechać do Gliwic");
  expectSaid(c, "Skąd jedziesz?");
  await c.say("tarnowskie góry lublin główny");
  expectStation(c.state(), "from", "Tarnowskie Góry");
  expectStation(c.state(), "to", "Lublin Główny");
});

test("odpowiedź na „Skąd?” samą nazwą w odmianie: „z Bytomia”/„Bytomia”", async () => {
  const c = await session();
  await c.say("chcę jechać do Gliwic");
  await c.say("Bytomia");
  expectStation(c.state(), "from", "Bytom"); expectStation(c.state(), "to", "Gliwice");
});

test("literówka → podpowiedzi do kliknięcia, bez zgadywania", async () => {
  const c = await session();
  await c.say("z Tarnogór do Katowic");
  expectEmpty(c.state(), "from");
  expectSaid(c, "Nie znalazłem stacji");
  expect(c.options().includes("Tarnowskie Góry"), "brak „Tarnowskie Góry” w: " + c.options().join(" | "));
  await c.click("Tarnowskie Góry");
  expectStation(c.state(), "from", "Tarnowskie Góry");
});

test("odmiana nazw: z Lublińca do Bytomia", async () => {
  const c = await session();
  await c.say("z Lublińca do Bytomia");
  expectStation(c.state(), "from", "Lubliniec"); expectStation(c.state(), "to", "Bytom");
});

test("niejednoznaczne miasto → wybór, stacja główna pierwsza", async () => {
  const c = await session();
  await c.say("z Bytomia do Krakowa");
  expectEmpty(c.state(), "to");
  expect(c.options()[0] === "Kraków Główny", "pierwsza opcja: " + c.options()[0]);
  expect(c.options().some(o => o.includes("Żadne z powyższych")), "brak „Żadne z powyższych”");
  await c.click("Kraków Główny");
  expectStation(c.state(), "to", "Kraków Główny");
});

test("jedna stacja bez z/do → pytanie o kierunek", async () => {
  const c = await session();
  await c.say("bytom jutro o 7");
  expectEmpty(c.state(), "from"); expectEmpty(c.state(), "to");
  await c.click("to mój cel podróży");
  expectStation(c.state(), "to", "Bytom");
  expectSaid(c, "Skąd jedziesz?");
  expect(c.state().time === "07:00", "godzina " + c.state().time);
});

test("kreator klikany: Bytom → Tak, stąd jadę → … → podsumowanie", async () => {
  const c = await session();
  await c.say("Bytom");
  expectSaid(c, "czy stąd jedziesz?");
  await c.click("Tak, stąd jadę");
  expectStation(c.state(), "from", "Bytom");
  expectSaid(c, "Dokąd jedziesz?");
  await c.say("Gliwice");
  expectSaid(c, "Kiedy jedziesz?");
  await c.click("Jutro");
  expectSaid(c, "Od której");
  await c.click("07:00");
  expectSaid(c, "przez");
  await c.click("Nie, bez stacji pośredniej");
  expectSaid(c, "przewoźnika");
  await c.click("Nie, wszyscy przewoźnicy");
  expectSaid(c, "bezpośrednie");
  await c.click("Nie, mogą być przesiadki");
  expectSaid(c, "przesiadkę");
  await c.click("10 min");
  expectSaid(c, "Szukać?");
  const st = c.state();
  expectStation(st, "to", "Gliwice");
  expect(st.date === TOMORROW && st.time === "07:00" && st.transfer === 10 && !st.direct && !st.via && !st.exclude.length, "stan: " + JSON.stringify({ d: st.date, t: st.time, tr: st.transfer, dir: st.direct }));
});

test("kreator pisany: tak / jutro / o 8 / nie / nie / tak", async () => {
  const c = await session();
  await c.say("Katowice");
  await c.say("tak");
  expectStation(c.state(), "from", "Katowice");
  await c.say("Gliwice");
  await c.say("jutro");
  await c.say("o 8");
  await c.say("nie");
  await c.say("nie");
  await c.say("tak");
  expectSaid(c, "Szukać?");
  const st = c.state();
  expectStation(st, "to", "Gliwice");
  expect(st.date === TOMORROW && st.time === "08:00" && st.direct, "stan: " + JSON.stringify({ d: st.date, t: st.time, dir: st.direct }));
});

test("kreator: przez stację i wykluczenie przewoźnika", async () => {
  const c = await session();
  await c.say("Tarnowskie Góry");
  await c.click("Tak, stąd jadę");
  await c.say("Katowice");
  await c.click("Dziś");
  await c.click("Teraz");
  await c.click("Tak, wybiorę stację");
  await c.say("Bytom");
  expectStation(c.state(), "via", "Bytom");
  await c.click("Tak, wybiorę");
  await c.click("PKP Intercity");
  expect(c.state().exclude.some(x => x.code === "IC"), "IC nie wykluczony");
  expectSaid(c, "bezpośrednie");
});

test("kreator od przycisku „Krok po kroku” w powitaniu", async () => {
  const c = await session();
  await c.click("Krok po kroku");
  expectSaid(c, "Skąd jedziesz?");
  await c.say("Bytom");
  expectStation(c.state(), "from", "Bytom");
  expectSaid(c, "Dokąd jedziesz?");
});

test("sama stacja → „Pokaż tablicę odjazdów” otwiera tablicę tej stacji", async () => {
  const c = await session();
  await c.say("Katowice");
  await c.click("Pokaż tablicę odjazdów");
  expect(c.env.location.href === "/?station=Katowice", "adres: " + c.env.location.href);
});

test("tablica dla niejednoznacznej stacji → wybór stacji", async () => {
  const c = await session();
  await c.say("Kraków");
  await c.click("Pokaż tablicę odjazdów");
  await c.click("Kraków Główny");
  expect(c.env.location.href === "/?station=" + encodeURIComponent("Kraków Główny"), "adres: " + c.env.location.href);
});

test("stacja dwuczłonowa wpisana sama to JEDNA stacja (nie dwie)", async () => {
  for (const [txt, want] of [["lublin główny", "Lublin Główny"], ["Tarnowskie Góry", "Tarnowskie Góry"], ["katowice zawodzie", "Katowice Zawodzie"], ["gliwice łabędy", "Gliwice Łabędy"], ["kraków główny", "Kraków Główny"]]) {
    const c = await session();
    await c.say(txt);
    expect(c.last.includes("czy stąd jedziesz?"), "„" + txt + "”: zamiast pytania o kierunek: " + c.last);
    await c.click("Tak, stąd jadę");
    expectStation(c.state(), "from", want);
    expectEmpty(c.state(), "to");
  }
});

test("podpowiedzi stacji przy pisaniu (jak w planerze)", async () => {
  const c = await session();
  const cases = [
    ["z Tarnowskich G", "Tarnowskie Góry"],
    ["jutro do Krak", "Kraków Główny"],
    ["Byt", "Bytom"]
  ];
  // większe miasto (więcej stacji) przed małą miejscowością
  const ch = c.type("z Bytomia do Gliwic przez Chorz");
  expect(ch[0].indexOf("Chorzów") === 0 && ch.slice(0, 3).includes("Chorzów Batory"), "Chorz: " + ch.join(" | "));
  for (const [txt, first] of cases) {
    const s = c.type(txt);
    expect(s[0] === first, "„" + txt + "”: pierwsza podpowiedź „" + s[0] + "”, oczekiwano „" + first + "” (" + s.join(" | ") + ")");
    expect(s.length <= 6, "za dużo podpowiedzi: " + s.length);
  }
  // bez ulubionych obie „Tarnowsk…” są na liście; z ulubionymi — Twoja pierwsza
  const tw = c.type("z Tarnowsk");
  expect(tw.includes("Tarnowskie Góry") && tw.includes("Tarnowska Wola"), "z Tarnowsk: " + tw.join(" | "));
  c.env.localStorage.setItem("plkFavoriteStations", JSON.stringify(["Tarnowskie Góry"]));
  expect(c.type("z Tarnowsk")[0] === "Tarnowskie Góry", "ulubiona nie jest pierwsza: " + c.type("z Tarnowsk").join(" | "));
  for (const txt of ["z Bytomia do Gliwic jutro", "jutro o 7", "z Bytomia do Gliwic ", "tak", "a"]) {
    const s = c.type(txt);
    expect(!s.length, "„" + txt + "” nie powinno mieć podpowiedzi: " + s.join(" | "));
  }
});

test("wybór podpowiedzi wstawia pełną nazwę; strzałki + Enter też", async () => {
  const c = await session();
  c.type("z Krak");
  const v = c.pickSuggestion("Kraków Główny");
  expect(v === "z Kraków Główny ", "pole: „" + v + "”");
  c.type("z Kraków Główny do Gliw");
  c.key("ArrowDown");
  const v2 = c.key("Enter");
  expect(v2 === "z Kraków Główny do Gliwice ", "pole po Enter: „" + v2 + "”");
  await c.say(c.inputValue());
  expectStation(c.state(), "from", "Kraków Główny"); expectStation(c.state(), "to", "Gliwice");
});

test("dzielnica bez miasta: Załęże, Ligoty, Płaszowa, Gołonóg", async () => {
  const c = await session();
  const CA = c.CA;
  const opts = r => (r.exact ? [r.exact.name] : (r.options || []).map(s => s.name));
  let r = CA._matchStation("Załęże");
  expect(!r.exact && opts(r).includes("Katowice Załęże") && opts(r).includes("Rzeszów Załęże"), "Załęże: " + opts(r).join(" | "));
  // jeździsz po Katowicach → Katowice Załęże pierwsze
  c.env.localStorage.setItem("plkStationHistory", JSON.stringify(["Katowice"]));
  r = CA._matchStation("Załęże");
  expect(opts(r)[0] === "Katowice Załęże", "Załęże z historią Katowic: " + opts(r).join(" | "));
  r = CA._matchStation("Ligoty");
  expect(opts(r).includes("Katowice Ligota"), "Ligoty: " + opts(r).join(" | "));
  r = CA._matchStation("Płaszowa");
  expect(r.exact && r.exact.name === "Kraków Płaszów", "Płaszowa: " + opts(r).join(" | "));
  r = CA._matchStation("Gołonóg");
  expect(r.exact && r.exact.name === "Dąbrowa Górnicza Gołonóg", "Gołonóg: " + opts(r).join(" | "));
  // pełna nazwa miasta nadal działa jak dawniej
  r = CA._matchStation("Ligota Toszecka");
  expect(r.exact && r.exact.name === "Ligota Toszecka", "Ligota Toszecka: " + opts(r).join(" | "));
});

test("dzielnica w zdaniu: z Płaszowa do Załęża", async () => {
  const c = await session();
  c.env.localStorage.setItem("plkStationHistory", JSON.stringify(["Katowice"]));
  await c.say("z Płaszowa do Załęża jutro o 7");
  expectStation(c.state(), "from", "Kraków Płaszów");
  expect(c.options()[0] === "Katowice Załęże", "pierwsza opcja: " + c.options().join(" | "));
  await c.click("Katowice Załęże");
  expectStation(c.state(), "to", "Katowice Załęże");
});

test("„jadę na Zawodzie” — „na” jako cel podróży", async () => {
  const c = await session();
  await c.say("z Bytomia jadę na Zawodzie jutro o 8");
  expectStation(c.state(), "from", "Bytom"); expectStation(c.state(), "to", "Katowice Zawodzie");
  const c2 = await session();
  await c2.say("z Bytomia do Gliwic 10 minut na przesiadkę");
  expectStation(c2.state(), "to", "Gliwice");
  expect(c2.state().transfer === 10, "przesiadka " + c2.state().transfer);
});

test("podpowiedzi po nazwie dzielnicy", async () => {
  const c = await session();
  c.env.localStorage.setItem("plkFavoriteStations", JSON.stringify(["Katowice"]));
  let s = c.type("do Załę");
  expect(s[0] === "Katowice Załęże", "Załę: " + s.join(" | "));
  s = c.type("z Płasz");
  expect(s.includes("Kraków Płaszów"), "Płasz: " + s.join(" | "));
  s = c.type("Gołon");
  expect(s.includes("Dąbrowa Górnicza Gołonóg"), "Gołon: " + s.join(" | "));
  // miasto z Twoich stacji przed innymi
  c.env.localStorage.setItem("plkStationHistory", JSON.stringify(["Rzeszów Główny"]));
  s = c.type("do Załę");
  expect(s[0] === "Rzeszów Załęże", "z historią Rzeszowa: " + s.join(" | "));
});

test("pola stacji na tablicy i w planerze (StationSuggest): dzielnice i odmiana", async () => {
  const c = await session();
  const SS = c.env.window.StationSuggest;
  await SS.ready();
  const names = q => SS.suggest(q).map(s => s.name);
  expect(names("Załęże").includes("Katowice Załęże"), "Załęże: " + names("Załęże").join(" | "));
  expect(names("Płaszów")[0] === "Kraków Płaszów", "Płaszów: " + names("Płaszów").join(" | "));
  expect(names("Ligota").includes("Katowice Ligota") && names("Ligota").includes("Ligota Toszecka"), "Ligota: " + names("Ligota").join(" | "));
  expect(names("Krak")[0] === "Kraków Główny", "Krak: " + names("Krak").join(" | "));
  expect(names("Nowa Huta").includes("Kraków Nowa Huta"), "Nowa Huta: " + names("Nowa Huta").join(" | "));
  expect(SS.suggest("Krak")[0].id, "brak id stacji");
  // jak na portalu PKP (screeny/płąsz.png): „płąsz” — z literówką ą — daje Kraków Płaszów
  expect(names("płąsz")[0] === "Kraków Płaszów", "płąsz: " + names("płąsz").join(" | "));
  expect(names("plasz")[0] === "Kraków Płaszów", "plasz: " + names("plasz").join(" | "));
});

test("myślnik: Katowice - Gliwice", async () => {
  const c = await session();
  await c.say("Katowice - Gliwice");
  expectStation(c.state(), "from", "Katowice"); expectStation(c.state(), "to", "Gliwice");
});

test("Dąbrowa Górnicza do Katowic (stacja na „d”)", async () => {
  const c = await session();
  await c.say("Dąbrowa Górnicza do Katowic");
  expectStation(c.state(), "from", "Dąbrowa Górnicza"); expectStation(c.state(), "to", "Katowice");
});

test("godzina słowami: Częstochowa Tarnowskie Góry bezpośredni dzisiaj po siedemnastej", async () => {
  const c = await session();
  await c.say("Częstochowa Tarnowskie Góry bezpośredni dzisiaj po siedemnastej");
  const st = c.state();
  expectStation(st, "from", "Częstochowa"); expectStation(st, "to", "Tarnowskie Góry");
  expect(st.time === "17:00", "godzina " + st.time); expect(st.direct, "tylko bezpośrednie"); expect(st.date === TODAY, "data " + st.date);
  expect(!c.last.includes("od teraz"), "nie może być „od teraz”");
});

test("godziny słowami — różne formy", async () => {
  const cases = [
    ["z Bytomia do Gliwic o piątej", "05:00"],
    ["z Bytomia do Gliwic o wpół do ósmej", "07:30"],
    ["z Bytomia do Gliwic około dwudziestej pierwszej trzydzieści", "21:30"],
    ["z Bytomia do Gliwic po dziewiętnastej piętnaście", "19:15"],
    ["z Bytomia do Gliwic o dwunastej", "12:00"],
    ["z Bytomia do Gliwic od szesnastej", "16:00"],
    ["z Bytomia do Gliwic o północy", "00:00"],
    ["z Bytomia do Gliwic o 7 30", "07:30"]
  ];
  for (const [txt, want] of cases) {
    const c = await session();
    await c.say(txt);
    expect(c.state().time === want, "„" + txt + "”: oczekiwano " + want + ", jest " + c.state().time);
  }
});

test("niezrozumiała godzina → pytanie, nie „od teraz”", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic po kolacji");
  expect(!c.state().time, "godzina nie powinna być ustawiona: " + c.state().time);
  expectSaid(c, "O której");
});

test("„rano” → przyciski z godzinami", async () => {
  const c = await session();
  await c.say("z Gliwic do Katowic rano");
  expectSaid(c, "O której");
  await c.click("07:00");
  expect(c.state().time === "07:00", "godzina " + c.state().time);
});

test("pytanie o porę nie gubi stacji: „Opole Groszowice do Tarnowskie Góry jutro ostatnie połączenie”", async () => {
  const c = await session();
  await c.say("Opole Groszowice do Tarnowskie Góry jutro ostatnie poąłczenie");
  expectSaid(c, "O której");
  await c.click("18:00");
  const st = c.state();
  expectStation(st, "from", "Opole Groszowice"); expectStation(st, "to", "Tarnowskie Góry");
  expect(st.date === TOMORROW && st.time === "18:00", "termin " + st.date + " " + st.time);
  expectSaid(c, "Szukać?");
});

test("wybór jednej stacji z listy nie gubi drugiej: „z Krakowa do Gliwic”", async () => {
  const c = await session();
  await c.say("z Krakowa do Gliwic jutro o 7");
  await c.click("Kraków Główny");
  expectStation(c.state(), "from", "Kraków Główny"); expectStation(c.state(), "to", "Gliwice");
  expectSaid(c, "Szukać?");
});

test("nieznany przewoźnik i zły czas przesiadki nie gubią stacji", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic bez kogoś 7 minut na przesiadkę rano");
  await c.click("Koleje Śląskie");
  await c.click("10 min");
  await c.click("07:00");
  const st = c.state();
  expectStation(st, "from", "Bytom"); expectStation(st, "to", "Gliwice");
  expect(st.exclude.some(x => x.code === "KS") && st.transfer === 10 && st.time === "07:00", "stan: " + JSON.stringify({ ex: st.exclude.map(x => x.code), tr: st.transfer, t: st.time }));
});

test("przez stację", async () => {
  const c = await session();
  await c.say("jutro z Tarnowskich Gór do Katowic przez Chorzów Batory");
  expectStation(c.state(), "via", "Chorzów Batory");
});

test("bez Intercity", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic bez Intercity");
  expect(c.state().exclude.some(x => x.code === "IC"), "IC nie wykluczony");
});

test("nieznany przewoźnik → przyciski przewoźników", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic bez kogoś");
  await c.click("Koleje Śląskie");
  expect(c.state().exclude.some(x => x.code === "KS"), "KS nie wykluczony");
});

test("niedozwolony czas przesiadki → przyciski", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic 7 minut na przesiadkę");
  await c.click("10 min");
  expect(c.state().transfer === 10, "przesiadka " + c.state().transfer);
});

test("podróż powrotna", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic jutro o 7");
  await c.say("powrót o 16");
  const st = c.state();
  expectStation(st, "from", "Gliwice"); expectStation(st, "to", "Bytom");
  expect(st.time === "16:00", "godzina " + st.time);
});

test("obcy język → „Nie rozumiem w Twoim języku.”", async () => {
  const c = await session();
  await c.say("from Katowice to Gliwice tomorrow please");
  expectSaid(c, "Nie rozumiem w Twoim języku.");
  expectEmpty(c.state(), "from");
});

test("„Szukaj” otwiera planer z parametrami", async () => {
  const c = await session();
  await c.say("z Tarnowskich Gór do Katowic jutro o 7 bez Intercity");
  await c.click("Szukaj");
  const href = c.env.location.href;
  ["/planer/?", "from=Tarnowskie", "to=Katowice", "time=07%3A00", "date=" + TOMORROW, "exclude=IC", "auto=1"].forEach(p =>
    expect(href.includes(p), "w adresie brak „" + p + "”: " + href));
  // Gdy przejście trwa dłużej niż zwykle (tu: strona się nie przeładowuje), komunikat miga.
  await new Promise(r => setTimeout(r, 1700));
  const msg = c.log.children.find(n => n.classList.contains("ca-bot") && n.textContent.includes("Otwieram planer"));
  expect(msg && msg.classList.contains("ca-wait"), "„Otwieram planer…” nie miga po 1,5 s");
});

test("pamięć rozmowy: do profilu (KV) dopiero przy zamknięciu, nie po każdej wiadomości", async () => {
  const c = await session();
  const pushes = [];
  const PS = { getToken: () => "tok", push: p => { pushes.push(p); return Promise.resolve(); }, pushBeacon: p => { pushes.push(p); return true; }, pull: () => Promise.resolve({}) };
  c.env.window.ProfileSync = PS; c.env.ProfileSync = PS;
  await c.say("z Bytomia do Gliwic");
  await c.say("jutro o 7");
  await c.say("bez Intercity");
  await new Promise(r => setTimeout(r, 900));
  const chatPushes = () => pushes.filter(p => "chatContext" in p).length;
  expect(chatPushes() === 0, "zapisy do profilu w trakcie rozmowy: " + chatPushes());
  await c.clickHeader(".ca-x");
  expect(chatPushes() === 1, "po zamknięciu oczekiwano 1 zapisu, jest " + chatPushes());
  await c.clickHeader(".ca-x");
  expect(chatPushes() === 1, "drugie zamknięcie bez zmian nie powinno zapisywać: " + chatPushes());
});

test("czyść historię pyta o potwierdzenie", async () => {
  const c = await session();
  await c.say("z Bytomia do Gliwic");
  await c.clickHeader(".ca-clear");
  expectSaid(c, "Na pewno");
  expectStation(c.state(), "from", "Bytom");
  await c.click("Tak, wyczyść");
  expectEmpty(c.state(), "from");
});

// ===== TODO 125 (27.11, profil autora): pomysły z „Asystenta KD”
const jsonRes = o => Promise.resolve({ ok: true, json: () => Promise.resolve(o) });
const trainFetch = u => {
  if (u.startsWith("/api/v2/smart-lookup")) return jsonRes({ ok: true, scheduleId: "2026", orderId: "111" });
  if (u.startsWith("/api/train-details")) return jsonRes({ category: "Os", name: "S1", status: "N", delay: 4, lastConfirmedStation: "Katowice", lastConfirmedTime: "06:01",
    route: [{ stationName: "Gliwice", plannedDeparture: "05:20" }, { stationName: "Katowice", status: "confirmed", plannedDeparture: "05:57" }, { stationName: "Chorzów Batory", plannedDeparture: "06:07", forecastDepartureDelay: 4, platform: "1" }, { stationName: "Częstochowa", plannedArrival: "07:40" }] });
  if (u.startsWith("/api/departures")) return jsonRes({ departures: [{ train: "40658", name: "S1", plannedTime: "06:07", scheduleId: "2026", orderId: "111" }] });
  if (u.startsWith("/api/asystent")) return jsonRes({ ok: false, reason: "not_trip" });
  return null;
};
test("125 (d) „gdzie jest 40658?” — pociąg z Moich pociągów: stacja z listy, odpowiedź z pozycją i odjazdem", async () => {
  const c = await session({ author: true, fetch: trainFetch });
  c.env.localStorage.setItem("rafstakMojePociagiV4", JSON.stringify([{ station: "Chorzów Batory", trainNum: "40658" }]));
  await c.say("gdzie jest 40658?"); await flush(); await flush();
  const all = c.log.all().filter(n => n.classList.contains("ca-bot")).map(n => n.textContent).join("\n");
  expect(/Ostatnio: Katowice 06:01/.test(all), "brak pozycji: " + all.slice(-300));
  expect(/Odjazd ze stacji Chorzów Batory: 06:07 → ok\. \+4 min, peron 1/.test(all), "brak odjazdu: " + all.slice(-300));
  expect(c.options().some(o => /Cały bieg pociągu/.test(o)), "brak przycisku biegu");
});
const stopFetch = u => u.startsWith("/api/gzm-data/stop-names") ? jsonRes({ names: ["Tarnowskie Góry Powstańców Śląskich", "Katowice Plac Wolności"] })
  : u.startsWith("/api/gzm-data/mlp/stop-names") ? jsonRes({ names: ["Nowy Wiśnicz Zamek", "Rondo Mogilskie"] })
  : u.startsWith("/api/asystent") ? jsonRes({ ok: true, text: "MODEL" }) : null;
test("184 przystanek GZM → przystanek MLD, „przyjazd na 12:00” — bez modelu, oba miasta, godzina przyjazdu", async () => {
  const c = await session({ author: true, fetch: stopFetch });
  await c.say("z Tarnowskie Góry Powstańców Śląskich do Nowy Wiśnicz Zamek jutro, przyjazd do celu na 12:00"); await flush(); await flush();
  expect(/na miejscu najpóźniej o 12:00/.test(c.log.all().map(n => n.textContent).join(" ")), "brak godziny przyjazdu: " + c.last);
  await c.click("Szukaj");
  const u = c.env.location.href;
  expect(/city=mix/.test(u) && /by=1/.test(u) && /time=12%3A00/.test(u), "zły adres: " + u);
});
test("184 „z Katowic do Kraków Rondo Mogilskie o 8” — stacja → przystanek krakowski, odjazd", async () => {
  const c = await session({ author: true, fetch: stopFetch });
  await c.say("z Katowic do Kraków Rondo Mogilskie o 8"); await flush(); await flush();
  await c.click("Szukaj");
  const u = c.env.location.href;
  expect(/city=krk/.test(u) && !/by=1/.test(u) && /Rondo[+]Mogilskie/.test(u), "zły adres: " + u);
});
test("125 (d) numer bez znanej stacji → pytanie o stację, potem odpowiedź", async () => {
  const c = await session({ author: true, fetch: trainFetch });
  await c.say("czy 40658 jedzie?");
  expectSaid(c, "Z której stacji");
  await c.say("Chorzów Batory"); await flush(); await flush();
  const all = c.log.all().filter(n => n.classList.contains("ca-bot")).map(n => n.textContent).join("\n");
  expect(/Os 40658 S1/.test(all), "brak odpowiedzi o pociągu: " + all.slice(-300));
});
test("125 (d) „czy S1 o 6:07 z Chorzowa Batorego jedzie?” — linia + godzina + stacja", async () => {
  const c = await session({ author: true, fetch: trainFetch });
  await c.say("czy S1 o 6:07 z Chorzowa Batorego jedzie?"); await flush(); await flush();
  const all = c.log.all().filter(n => n.classList.contains("ca-bot")).map(n => n.textContent).join("\n");
  expect(/40658/.test(all), "nie znalazł pociągu: " + all.slice(-300));
});
test("39 (30.11) „czy S1 o 6:05 …” — godzina po zmianie rozkładu przesunięta: ±5 min + dopisek", async () => {
  const c = await session({ author: true, fetch: trainFetch });
  await c.say("czy S1 o 6:05 z Chorzowa Batorego jedzie?"); await flush(); await flush();
  const all = c.log.all().filter(n => n.classList.contains("ca-bot")).map(n => n.textContent).join("\n");
  expect(/40658/.test(all), "nie znalazł pociągu ±5 min: " + all.slice(-300));
  expect(/najbliższy odjeżdża o 06:07/.test(all), "brak dopisku o innej godzinie: " + all.slice(-300));
});
test("125 (a) rower → zasady przewoźnika z linkami", async () => {
  const c = await session({ author: true });
  await c.say("czy mogę wziąć rower do pociągu?");
  expectSaid(c, "PRZEWOŹNIK");
  expect(c.options().some(o => /Koleje Śląskie/.test(o)), "brak linku do przewoźnika: " + c.options().join(" | "));
});
test("125 (e) powitanie ma „Jak pisać do asystenta”", async () => {
  const c = await session({ author: true });
  await c.click("Jak pisać do asystenta");
  expectSaid(c, "gdzie jest 40450");
});
test("125 dla wszystkich od 2.12 — także bez profilu autora (Jak pisać na powitaniu)", async () => {
  const c = await session();
  expect(c.options().some(o => /Jak pisać/.test(o)), "brak przycisku bez profilu autora (wydane dla wszystkich 2.12)");
});

// ===== TODO 98 (27.11, profil autora): miejsca po nazwie
const poiFetch = u => {
  if (u.indexOf("nominatim.openstreetmap.org") >= 0) {
    const q = decodeURIComponent((u.match(/[?&]q=([^&]*)/) || [])[1] || "").replace(/\+/g, " ");
    if (/castorama/i.test(q) && /tych/i.test(q)) return jsonRes([{ name: "Castorama", lat: "50.11", lon: "18.99", address: { road: "Towarowa", house_number: "2", city: "Tychy" } }]);
    return jsonRes([]);
  }
  if (u.startsWith("/api/asystent")) return jsonRes({ ok: false, reason: "not_trip" });
  return null;
};
test("98 „z Katowic do Castorama Tychy” → miejsce z mapy jako przycisk, po wyborze cel = adres", async () => {
  const c = await session({ author: true, fetch: poiFetch });
  await c.say("z Katowic do Castorama Tychy"); await flush(); await flush();
  expect(c.options().some(o => /Castorama — Towarowa 2, Tychy/.test(o)), "brak przycisku miejsca: " + c.options().join(" | "));
  await c.click("Castorama — Towarowa 2, Tychy");
  expect(c.state().to && c.state().to.addr && c.state().to.name === "Towarowa 2, Tychy", "cel: " + JSON.stringify(c.state().to));
});
test("98 nazwa w dopełniaczu: „do Castoramy w Tychach” → wariant „Castorama Tychy”", async () => {
  const c = await session({ author: true, fetch: poiFetch });
  await c.say("z Katowic do Castoramy w Tychach"); await flush(); await flush();
  expect(c.options().some(o => /Towarowa 2, Tychy/.test(o)), "brak przycisku miejsca: " + c.options().join(" | "));
});
test("98 nic na mapie → dotychczasowe pytanie (stacja / adres)", async () => {
  const c = await session({ author: true, fetch: poiFetch });
  await c.say("z Katowic do Xyzzyqw"); await flush(); await flush();
  const all = c.log.all().filter(n => n.classList.contains("ca-bot")).map(n => n.textContent).join("\n");
  expect(/Nie znalazłem stacji, przystanku ani miejsca/.test(all) || /Nie znalazłem stacji/.test(all), "brak dotychczasowego pytania: " + all.slice(-200));
});

// 26.12: miejsca po nazwie u wszystkich organizatorów (spis miasta.js)
const PLACES = {
  krafta: { name: "Weźże Krafta", lat: "50.0510", lon: "19.9498", address: { road: "Dajwór", city: "Kraków" } },
  hala: { name: "Hala Stulecia", lat: "51.1069", lon: "17.0773", address: { road: "Wystawowa", house_number: "1", city: "Wrocław" } }
};
const areaFetch = u => {
  if (u.indexOf("nominatim.openstreetmap.org") >= 0) {
    const p = new URL(u).searchParams, [l, t, r, b] = p.get("viewbox").split(",").map(Number);
    const x = PLACES[/krafta/i.test(p.get("q")) ? "krafta" : /hala/i.test(p.get("q")) ? "hala" : ""];
    return jsonRes(x && +x.lon >= l && +x.lon <= r && +x.lat <= t && +x.lat >= b ? [x] : []);
  }
  return poiFetch(u);
};
for (const [say, label, city] of [["weźże krafta", "Weźże Krafta — Dajwór, Kraków", "krk"], ["Hala Stulecia", "Hala Stulecia — Wystawowa 1, Wrocław", "wro"]]) {
  test("98 „" + say + "” → miejsce spoza Śląska jako przycisk, planer dostaje city=" + city, async () => {
    const c = await session({ author: true, fetch: areaFetch });
    await c.say("z Katowic do " + say); await flush(); await flush();
    expect(c.options().some(o => o.indexOf(label) >= 0), "brak przycisku miejsca: " + c.options().join(" | "));
    await c.click(label);
    await c.click("Szukaj");
    expect(new RegExp("city=" + city).test(c.env.location.href), "adres planera: " + c.env.location.href);
  });
}

test("98 miejsce tam, gdzie komunikacja nie dojeżdża (Legnica) → bez przycisku z tym adresem", async () => {
  const far = u => u.indexOf("nominatim.openstreetmap.org") >= 0 ? jsonRes([{ name: "Rynek", lat: "51.21", lon: "16.16", address: { road: "Rynek", city: "Legnica" } }]) : poiFetch(u);
  const c = await session({ author: true, fetch: far });
  await c.say("z Katowic do Xyzzyqw"); await flush(); await flush();
  expect(!c.options().some(o => /Legnica/.test(o)), "miejsce spoza kwadratów: " + c.options().join(" | "));
});

test("zdanie „z … do … i powrót na …” to podróż tam, nie sam powrót", async () => {
  const c = await session({ author: true });
  const out = await c.say("Jutro wyjazd z Tarnowskich Gór po 15:00 do Katowic i powrót na 19:30");
  expect(out && !/Najpierw napisz, skąd|Podróż powrotna:/.test(out), "uznane za sam powrót: " + out);
  expect(!/19:30, na|najpóźniej o 19:30|📅[^\n]*19:30/.test(out) && /15:00/.test(out), "godzina powrotu w drodze tam: " + out);
  console.log("      " + out.slice(0, 250));
});

test("„z … na spacer … w Bytomiu, o 16 z powrotem” po innej trasie → nowa podróż, nie powrót starej", async () => {
  const c = await session({ author: true });
  await c.say("z Krakowa Głównego do Tarnowskich Gór dziś po 18:00");
  const out = await c.say("Dziś o 12:00 ruszam z Tarnowskich Gór na spacer po Rynku w Bytomiu, o 16:00 chcę być z powrotem w Tarnowskich Górach.");
  console.log("      " + out.slice(0, 300));
  expect(!/Podróż powrotna:|Kraków/.test(out), "wzięta stara trasa: " + out);
  expect(/Dokąd jedziesz/.test(out), "brak pytania o cel: " + out);
  const o2 = await c.say("Bytom");
  expect(/Tarnowskie Góry → Bytom/.test(o2) && /12:00/.test(o2), "brak drogi tam: " + o2);
});

// ---------- uruchomienie ----------
(async () => {
  let fail = 0;
  for (const t of T) {
    try { await t.fn(); console.log("  ✔ " + t.title); }
    catch (e) { fail++; console.log("  ✘ " + t.title + "\n      " + e.message); }
  }
  console.log("\n" + (T.length - fail) + "/" + T.length + " scenariuszy OK");
  process.exit(fail ? 1 : 0);
})();
