// 🧠 Asystent podróży (TODO 82, wariant B) — dla wszystkich od 24.11 (v6.88), z limitami (niżej, w onRequestPost).
// Darmowy model Cloudflare Workers AI (powiązanie „AI” w ustawieniach projektu) zamienia swobodną prośbę
// („Zawiercie → Tarnowskie Góry, mam czas, mogę jechać przez Częstochowę”) na parametry. Liczą NASZE algorytmy
// (planer PLK, tablice odjazdów, bieg pociągu) — model niczego nie zmyśla. Bez powiązania AI działa prosty parser.
// Limity: 40 rozmów dziennie (licznik w pamięci podręcznej), najwyżej ok. 10 zapytań do planera na rozmowę.
const TOKEN_RE = /^[A-Z0-9]{16}$/;
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
function json(d, s = 200) { return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }); }
function normalizeToken(raw) { return String(raw || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase(); }

let authorHashes = null, authorHashesAt = 0;
export async function isAuthor(env, token) {
  if (!token) return false;
  if (!authorHashes || Date.now() - authorHashesAt > 300000) {
    try { authorHashes = JSON.parse((await env.USER_PROFILES.get("author:hashes")) || "[]"); } catch (e) { authorHashes = []; }
    authorHashesAt = Date.now();
  }
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const h = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
  return Array.isArray(authorHashes) && authorHashes.includes(h);
}
async function rateOk(request, name, max, ttlSec) {
  try {
    const key = new Request(new URL("/__rl/" + encodeURIComponent(name), request.url).toString());
    const hit = await caches.default.match(key);
    const n = hit ? (parseInt(await hit.text(), 10) || 0) : 0;
    if (n >= max) return false;
    await caches.default.put(key, new Response(String(n + 1), { headers: { "Cache-Control": "max-age=" + ttlSec } }));
  } catch (e) {}
  return true;
}

export const nowWarsaw = () => {
  const d = new Date(), date = d.toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
  const time = d.toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" });
  const wd = d.toLocaleDateString("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long" });
  return { date, time, wd };
};
const hm = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? +m[1] * 60 + +m[2] : null; };
const fmt = m => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, "0") + ":" + String(((m % 60) + 60) % 60).padStart(2, "0");
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").trim();

// „jutro” / „pojutrze” w awaryjnym parserze (9.12: wcześniej data zawsze null)
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ---------- 1. zrozumienie prośby ----------
const SYSTEM = `Jesteś parserem próśb o połączenia kolejowe w Polsce (głównie województwo śląskie). Zamieniasz prośbę pasażera na JEDEN obiekt JSON w jednej linii — bez komentarzy, bez znaczników kodu, bez dodatkowych pól:
{"trip":true|false,"from":"stacja startowa albo null","to":"stacja docelowa albo null","date":"RRRR-MM-DD albo null","time":"GG:MM albo null","arrive":"GG:MM albo null","now":true|false,"flexible":true|false,"via":[],"meet":true|false}

Pola:
- trip: true, gdy pasażer pyta o połączenie, dojazd, trasę albo pociąg między miejscami. Pytania o coś innego (bilety, opóźnienie konkretnego pociągu, pogoda, rozmowa) → false i reszta pól null / false / [].
- Prośba może być po polsku albo po angielsku (TODO 125) — nazwy stacji ZAWSZE po polsku, w mianowniku, z polskimi znakami (Katowice, Tarnowskie Góry, Chorzów Batory).
- from, to: nazwy stacji w MIANOWNIKU, z polskimi znakami, bez słów „stacja”, „dworzec”, „PKP”. Odmiana: z Zawiercia → Zawiercie; do Tarnowskich Gór → Tarnowskie Góry; z Katowic → Katowice; do Gliwic → Gliwice; z Bytomia → Bytom; do Chorzowa Batorego → Chorzów Batory; z Sosnowca Głównego → Sosnowiec Główny; do Lublińca → Lubliniec; z Częstochowy → Częstochowa; do Zabrza → Zabrze; z Rudy Śląskiej → Ruda Śląska; do Dąbrowy Górniczej → Dąbrowa Górnicza; z Krakowa Głównego → Kraków Główny; z Opola Głównego → Opole Główne. Nie dopisuj „Główny/Główna”, jeśli pasażer tego nie napisał. „Z domu”, „z pracy”, „stąd”, „z miejsca, gdzie jestem” → null (nie zgaduj stacji).
- date: dzień podróży. „dziś/dzisiaj” → dzisiejsza data; „jutro” → +1 dzień; „pojutrze” → +2 dni; nazwa dnia tygodnia („w piątek”) → najbliższy taki dzień od dziś (dziś, jeśli to ten dzień, a pora jeszcze nie minęła); brak wzmianki → null.
- time: godzina odjazdu GG:MM. „o 8” / „o ósmej” → 08:00; „po siedemnastej” / „po 17” → 17:00; „około wpół do siódmej” → 06:30; „rano” → 06:00; „przed południem” → 09:00; „w południe” → 12:00; „po południu” → 14:00; „wieczorem” → 18:00; „w nocy” → 22:00; „za godzinę” → teraz + 60 min; „za pół godziny” → teraz + 30 min. Gdy pasażer podaje godzinę PRZYJAZDU („muszę być o 8:00”, „na 7:30 do pracy”) → arrive = ta godzina, a time = ta godzina minus 2 godziny. Brak wzmianki → null.
- arrive: godzina, na którą pasażer musi BYĆ na miejscu (GG:MM), albo null.
- now: true, gdy jedzie teraz, zaraz, „najbliższy”, „najszybciej jak się da”, „już wychodzę”.
- flexible: true, gdy ma czas, nie spieszy się, nie chce czekać na peronie, może się wozić, objazdy mu nie przeszkadzają, „może być dłużej”.
- via: stacje, przez które pasażer chce albo może jechać („nawet przez Częstochowę” → ["Częstochowa"]); w mianowniku; bez stacji z from/to; najwyżej 2; brak → [].
- meet: true, gdy chce wyjechać pociągowi naprzeciw, złapać go wcześniej na trasie, wsiąść na wcześniejszej stacji, żeby mieć miejsce.

Przykłady (teraz: poniedziałek, 2026-11-23, godz. 15:00):
Prośba: z Zawiercia do Tarnowskich Gór, mam czas, mogę jechać przez Częstochowę
{"trip":true,"from":"Zawiercie","to":"Tarnowskie Góry","date":null,"time":null,"arrive":null,"now":false,"flexible":true,"via":["Częstochowa"],"meet":false}
Prośba: jutro po siedemnastej z Katowic do Lublińca
{"trip":true,"from":"Katowice","to":"Lubliniec","date":"2026-11-24","time":"17:00","arrive":null,"now":false,"flexible":false,"via":[],"meet":false}
Prośba: muszę być w Gliwicach na 8:00 w piątek, jadę z Bytomia
{"trip":true,"from":"Bytom","to":"Gliwice","date":"2026-11-27","time":"06:00","arrive":"08:00","now":false,"flexible":false,"via":[],"meet":false}
Prośba: chcę wyjechać pociągowi naprzeciw, jadę z Chorzowa Batorego do Bytomia, najbliższy
{"trip":true,"from":"Chorzów Batory","to":"Bytom","date":null,"time":null,"arrive":null,"now":true,"flexible":false,"via":[],"meet":true}
Prośba: z domu do Katowic wieczorem
{"trip":true,"from":null,"to":"Katowice","date":null,"time":"18:00","arrive":null,"now":false,"flexible":false,"via":[],"meet":false}
Prośba: from Katowice to Gliwice tomorrow at 8 am
{"trip":true,"from":"Katowice","to":"Gliwice","date":"2026-11-24","time":"08:00","arrive":null,"now":false,"flexible":false,"via":[],"meet":false}
Prośba: ile kosztuje bilet miesięczny?
{"trip":false,"from":null,"to":null,"date":null,"time":null,"arrive":null,"now":false,"flexible":false,"via":[],"meet":false}`;

export async function understand(env, text, now) {
  if (env.AI) {
    try {
      const r = await env.AI.run(MODEL, {
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `Teraz jest ${now.wd}, ${now.date}, godz. ${now.time}.\nProśba: ${text}` }],
        max_tokens: 300, temperature: 0
      });
      const out = typeof r === "string" ? r : (r && (r.response ?? r.result?.response)) ?? "";
      const o = typeof out === "object" ? out : JSON.parse((String(out).match(/\{[\s\S]*\}/) || ["null"])[0]);
      if (o && typeof o === "object") {
        const nul = v => (v == null || v === "" || String(v).toLowerCase() === "null") ? null : String(v).trim();
        return { trip: !!o.trip, from: nul(o.from), to: nul(o.to), date: nul(o.date), time: nul(o.time), arrive: /^\d{1,2}:\d{2}$/.test(String(o.arrive || "")) ? String(o.arrive).padStart(5, "0") : null, now: !!o.now, flexible: !!o.flexible,
          via: (Array.isArray(o.via) ? o.via : []).map(nul).filter(Boolean).slice(0, 2), meet: !!o.meet, by: "ai" };
      }
    } catch (e) { /* awaryjnie prosty parser */ }
  }
  // prosty parser (bez AI): „z X do Y”, „X → Y”, „X Y” przy znanych słowach
  const t = " " + text.replace(/[,.!?]/g, " ") + " ";
  let m = /\bz(?:e)?\s+(.+?)\s+do\s+(.+?)(?=\s+(?:teraz|jutro|dzi[sś]|o\s+\d|mam|mog[eę]|nie|przez|i\s|a\s|$))/i.exec(t) || /(?:po[lł][aą]czeni\w*|jak\s+dojad\w*)\s+(.+?)\s+(?:do|→|-)\s+(.+?)(?=\s+(?:teraz|jutro|mam|mog|nie|przez|$))/i.exec(t);
  const via = [...t.matchAll(/przez\s+([A-ZŁŚŻŹĆ][\wąćęłńóśźż]+(?:\s+[A-ZŁŚŻŹĆ][\wąćęłńóśźż]+)?)/g)].map(x => x[1]);
  return { trip: !!m, from: m ? m[1].trim() : null, to: m ? m[2].trim() : null, date: /pojutrze/i.test(t) ? addDays(now.date, 2) : /jutro/i.test(t) ? addDays(now.date, 1) : /dzi[sś]/i.test(t) ? now.date : null, time: null, now: /teraz|zaraz/i.test(t), flexible: /mam\s+(?:du[zż]o\s+|pe[lł]no\s+)?(?:wolnego\s+)?czas|nie\s+chc[eę]\s+(?:siedzie|czeka)|wozi[cć]|nie\s+ma\s+(?:dla\s+mnie\s+)?problemu/i.test(t), via, meet: /naprzeciw/i.test(t), by: "regex" };
}

// ---------- 2. narzędzia: nasze API ----------
export async function api(request, path) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(new URL(path, request.url)); const tx = await r.text(); if (tx.startsWith("{")) return JSON.parse(tx); } catch (e) {}
    await new Promise(r => setTimeout(r, 1200 * (i + 1)));
  }
  return null;
}
export async function station(request, name) {
  if (!name) return null;
  // nazwa może przyjść odmieniona („z Zawiercia”, „do Tarnowskich Gór”) — szukamy po rdzeniu i wybieramy najlepiej pasującą
  const words = norm(name).split(/\s+/).filter(Boolean), stem = w => w.slice(0, Math.max(4, w.length - 3));
  const score = n => { const ws = norm(n).split(/[\s-]+/); let sc = 0; words.forEach((w, i) => { if (ws[i] && ws[i].startsWith(stem(w))) sc += 2; else if (ws.some(x => x.startsWith(stem(w)))) sc += 1; }); return sc - Math.abs(ws.length - words.length) * 0.5; };
  // zapytania z polskimi znakami (słownik PLK ich wymaga), rdzeń bez końcówki
  const ow = String(name).trim().split(/\s+/), ostem = w => w.slice(0, Math.max(4, w.length - 3));
  const tries = [name, ow.map(ostem).join(" "), ostem(ow[0])];
  for (const q of tries) {
    const j = await api(request, "/api/dictionaries/stations?search=" + encodeURIComponent(q) + "&pageSize=20");
    const list = (j && j.stations) || [];
    const exact = list.find(s => norm(s.name) === norm(name)); if (exact) return exact;
    const best = list.map(s => ({ s, sc: score(s.name) })).sort((x, y) => y.sc - x.sc)[0];
    if (best && best.sc >= words.length * 1.5) return best.s;
  }
  return null;
}
const planner = (request, q) => api(request, "/api/planner?" + new URLSearchParams(Object.assign({ transferMinutes: "3", maxResults: "6" }, q)).toString() + (Date.now() >= Date.parse('2026-12-07T17:00:00+01:00') ? "&live=0" : ""));
const itsOf = j => (j && Array.isArray(j.itineraries) ? j.itineraries : []);
const legTxt = l => { const t = l.train || {}; return ((t.category || "") + " " + (t.number || "") + (t.name ? " " + t.name : "")).trim(); };
const carrierTxt = l => { const c = String((l.train && l.train.carrier) || ""); return c ? " (" + (CARRIERS[c] || c) + ")" : ""; };
const itTxt = it => (it.legs || []).map(l => legTxt(l) + carrierTxt(l) + " " + l.board.stationName + " " + l.board.time + " → " + l.alight.stationName + " " + l.alight.time).join("  ›  ");
const durMin = it => { let d = hm(it.arrivalTime) - hm(it.departureTime); return d < 0 ? d + 1440 : d; };

// ---------- 3. rozumowanie ----------
// 26.12 (zgłoszenie autora: „bez Intercity” → TLK z dopiskiem „nie jest Intercity”): przewoźnik w wynikach i filtr przewoźników
export const CARRIERS = { IC: "PKP Intercity", PR: "Polregio", KS: "Koleje Śląskie", "KMŁ": "Koleje Małopolskie", KM: "Koleje Mazowieckie", KD: "Koleje Dolnośląskie", KW: "Koleje Wielkopolskie", "ŁKA": "Łódzka Kolej Aglomeracyjna", AR: "Arriva RP", SKMT: "SKM Trójmiasto", LEO: "Leo Express" };
export function excludedIn(text) {
  const t = norm(text), out = [], no = "(?:bez|oprocz|poza|omijajac|without)\\s+(?:(?:poc\\w*|przewoznik\\w*)\\s+)?";
  if (new RegExp("\\b" + no + "(?:pkp\\s+)?(?:intercity|inter\\s+city|ic|tlk)\\b").test(t)) out.push("IC");
  if (new RegExp("\\b" + no + "(?:polregio|pol\\s+regio)").test(t)) out.push("PR");
  return out;
}
const weekday = (iso, lang) => new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "pl-PL", { weekday: "long", timeZone: "UTC" }).format(new Date(iso + "T12:00:00Z"));
// TODO 125 (b): teksty odpowiedzi po polsku / angielsku
const TX = {
  pl: { noSt: (a, b) => `Nie rozpoznałem stacji ${a}${a && b ? " ani " : ""}${b}. Napisz pełne nazwy, np. „z Zawiercia do Tarnowskich Gór”.`, none: (A, B, t, d) => `Nie znalazłem połączenia ${A} → ${B} od ${t} (${d}). Spróbuj innej godziny.`,
    arrOk: (a, d, r, z) => `✅ Na ${a} zdążysz, wyjeżdżając najpóźniej: ${d} → ${r} (zapas ${z} min)`, arrNo: (a, t) => `⚠️ Nie znalazłem połączenia z przyjazdem do ${a} (szukam od ${t}). Najwcześniej na miejscu:`,
    best: (d, r, m) => `🏆 Najszybciej na miejscu: ${d} → ${r} (${m} min)`, other: "Inne:", viaNo: v => `Przez stację ${v}: nie znalazłem połączenia.`,
    via: (v, d, r, x) => `🔀 Przez stację ${v}: ${d} → ${r}${x > 0 ? ` (na miejscu ${x} min później niż najszybciej)` : x < 0 ? ` (o ${-x} min wcześniej!)` : " (tak samo)"}`,
    wait: w => `Do odjazdu najszybszego połączenia: ${w} min.`, today: "dziś", from: "od", src: "Rozkład i opóźnienia: PKP PLK.",
    cxl: t => `⚫ Pominąłem połączenia z odwołanym pociągiem: ${t} (wg PLK).`, cxlAll: (A, B, t) => `⚫ Wszystkie znalezione połączenia ${A} → ${B} mają odwołany pociąg (${t}, wg PLK). Spróbuj późniejszej godziny albo 🚆🚌 Pociąg + GZM.` },
  en: { noSt: (a, b) => `I didn't recognise the station ${a}${a && b ? " or " : ""}${b}. Please write full names, e.g. „from Zawiercie to Tarnowskie Góry”.`, none: (A, B, t, d) => `I found no connection ${A} → ${B} from ${t} (${d}). Try another time.`,
    arrOk: (a, d, r, z) => `✅ You'll be there by ${a} if you leave at the latest: ${d} → ${r} (${z} min to spare)`, arrNo: (a, t) => `⚠️ I found no connection arriving by ${a} (searching from ${t}). Earliest arrival:`,
    best: (d, r, m) => `🏆 Fastest arrival: ${d} → ${r} (${m} min)`, other: "Other options:", viaNo: v => `Via ${v}: no connection found.`,
    via: (v, d, r, x) => `🔀 Via ${v}: ${d} → ${r}${x > 0 ? ` (${x} min later than the fastest)` : x < 0 ? ` (${-x} min earlier!)` : " (same time)"}`,
    wait: w => `Until the fastest connection leaves: ${w} min.`, today: "today", from: "from", src: "Timetable and delays: PKP PLK.",
    cxl: t => `⚫ I skipped connections with a cancelled train: ${t} (per PLK).`, cxlAll: (A, B, t) => `⚫ All connections found ${A} → ${B} have a cancelled train (${t}, per PLK). Try a later time or 🚆🚌 Train + GZM.` }
};
export async function solve(request, p, now, lang, author) {
  const X = TX[lang === "en" ? "en" : "pl"];
  const [A, B] = await Promise.all([station(request, p.from), station(request, p.to)]);
  if (!A || !B) return { ok: false, text: X.noSt(!A ? "„" + (p.from || "?") + "”" : "", !B ? "„" + (p.to || "?") + "”" : "") };
  const date = p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : now.date;
  const time = p.time && /^\d{1,2}:\d{2}$/.test(p.time) ? p.time.padStart(5, "0") : now.time;
  const out = [], notes = [];
  const ex = (p.exclude || []).filter(c => CARRIERS[c]);
  const plan = q => planner(request, ex.length ? Object.assign({ excludeCarriers: ex.join(",") }, q) : q);
  const exNote = ex.length ? (lang === "en" ? "Excluded carriers: " : "Bez przewoźników: ") + ex.map(c => CARRIERS[c]).join(", ") + "." : "";
  // TODO 184: „na 12:00” — planer sam szuka ostatnich połączeń, które zdążą (dla wszystkich od 12.12.2026, v10.22)
  let by = !!(p.arrive && hm(p.arrive) != null), base = by ? await plan({ from: A.name, to: B.name, date, time: date === now.date ? now.time : "00:00", arrive: p.arrive }) : null;
  if (by && !itsOf(base).length) by = false;
  if (!by) base = await plan({ from: A.name, to: B.name, date, time });
  // TODO 134 (27.11): odwołane pociągi — sprawdzamy kursy pierwszych 6 połączeń (raz każdy) i pomijamy połączenia z odwołanym pociągiem
  const cand = itsOf(base).slice(0, 6), seenO = new Map();
  for (const it of cand) for (const l of (it.legs || [])) if (l.orderId && !seenO.has(l.orderId)) seenO.set(l.orderId, l);
  const cxO = new Map();
  await Promise.all([...seenO.values()].map(async l => {
    const td = await api(request, "/api/train-details?" + new URLSearchParams({ scheduleId: l.scheduleId || "", orderId: l.orderId, operatingDate: date, train: (l.train && l.train.number) || "" }).toString());
    if (td && String(td.status || "").toUpperCase() === "X") cxO.set(l.orderId, legTxt(l));
  }));
  const isCx = it => (it.legs || []).some(l => cxO.has(l.orderId));
  const cxNote = cxO.size ? X.cxl([...new Set(cxO.values())].join(", ")) : "";
  // 12.12 (notatka txn5um): trasa wraca do czatu, żeby „a teraz powrót” wiedział, skąd i dokąd
  const q = { from: { id: A.id, name: A.name }, to: { id: B.id, name: B.name }, date, time: time || null, arrive: p.arrive || null };
  if (ex.length) q.exclude = ex;   // 16.12: + godzina → przyciski planera w czacie
  if (itsOf(base).length && itsOf(base).every(isCx)) return { ok: true, q, text: X.cxlAll(A.name, B.name, [...new Set(cxO.values())].join(", ")) };
  if (base && Array.isArray(base.itineraries)) base.itineraries = base.itineraries.filter(x => !isCx(x));
  const its = itsOf(base).sort((a, b) => hm(a.arrivalTime) - hm(b.arrivalTime) || hm(b.departureTime) - hm(a.departureTime));
  if (!its.length) return { ok: true, q, text: X.none(A.name, B.name, time, date) + (exNote ? " " + exNote : "") };
  let best = its[0];
  let arrPick = null;
  // 24.11: „muszę być na 8:00” — najpierw ostatnie połączenie, które zdąży (najdłużej w domu), potem najszybsze
  if (p.arrive && hm(p.arrive) != null) {
    const ok = itsOf(base).filter(x => hm(x.arrivalTime) <= hm(p.arrive)).sort((a, b) => hm(b.departureTime) - hm(a.departureTime));
    arrPick = ok[0] || null;
    if (ok.length) out.push(X.arrOk(p.arrive, ok[0].departureTime, ok[0].arrivalTime, hm(p.arrive) - hm(ok[0].arrivalTime)) + `\n   ${itTxt(ok[0])}`);
    else out.push(X.arrNo(p.arrive, time));
  }
  if (by && arrPick) best = arrPick;
  else out.push(X.best(best.departureTime, best.arrivalTime, durMin(best)) + `\n   ${itTxt(best)}`);
  // 16.12 (czat autora): „Inne” bez połączeń sprzed szukanej godziny (pokazywało 09:27 i 12:26 przy „od 14:30”)
  const others = itsOf(base).filter(x => x !== best && x !== arrPick && (!time || hm(x.departureTime) == null || hm(x.departureTime) >= hm(time))).slice(0, 3);
  if (others.length) out.push(X.other + "\n" + others.map(x => `   ${x.departureTime} → ${x.arrivalTime} · ${itTxt(x)}`).join("\n"));
  // objazdy przez wskazane stacje
  for (const v of (p.via || []).slice(0, 2)) {
    const V = await station(request, v); if (!V) continue;
    const vi = itsOf(await plan({ from: A.name, to: B.name, via: V.name, date, time, maxResults: "3" })).sort((a, b) => hm(a.arrivalTime) - hm(b.arrivalTime));
    if (!vi.length) { notes.push(X.viaNo(V.name)); continue; }
    const d = hm(vi[0].arrivalTime) - hm(best.arrivalTime);
    out.push(X.via(V.name, vi[0].departureTime, vi[0].arrivalTime, d) + `\n   ${itTxt(vi[0])}`);
  }
  // pociąg naprzeciw / skąd rusza pierwszy pociąg
  const wait = hm(best.departureTime) - hm(time);
  const L0 = (best.legs || [])[0];
  if ((p.meet || p.flexible) && L0 && L0.orderId) {
    const td = await api(request, "/api/train-details?" + new URLSearchParams({ scheduleId: L0.scheduleId || "", orderId: L0.orderId, operatingDate: date, train: (L0.train && L0.train.number) || "" }).toString());
    const route = (td && td.route) || [], i0 = route.findIndex(s => norm(s.stationName) === norm(L0.board.stationName));
    if (i0 === 0) notes.push(`↔️ ${legTxt(L0)} zaczyna bieg na stacji ${L0.board.stationName} o ${L0.board.time} — nie da się wyjechać mu naprzeciw.`);
    else if (i0 > 0) notes.push(`↔️ ${legTxt(L0)} jedzie z ${route[0].stationName}; wcześniejsze stacje: ${route.slice(Math.max(0, i0 - 3), i0).map(s => s.stationName + " " + (s.plannedDeparture || s.plannedTime)).join(", ")}. Wyjazd naprzeciw nie przyspieszy przyjazdu — to ten sam pociąg.`);
  }
  // przejażdżka zamiast czekania: tam i z powrotem przed odjazdem najszybszego
  if (p.flexible && wait >= 20) {
    const dj = await api(request, "/api/departures?" + new URLSearchParams({ station: A.name, date, time, limit: "20" }).toString());
    const deps = ((dj && dj.departures) || []).filter(d => hm(d.time || d.plannedTime) >= hm(time) && hm(d.time || d.plannedTime) <= hm(best.departureTime) - 15);
    const cands = []; const seen = new Set();
    for (const d of deps) { const x = String(d.via || "").split(",").map(s => s.trim()).filter(Boolean)[0]; if (x && !seen.has(x)) { seen.add(x); cands.push({ x, dep: d }); } if (cands.length >= 3) break; }
    const loops = [];
    for (const c of cands) {
      const there = itsOf(await plan({ from: A.name, to: c.x, date, time: c.dep.plannedTime || c.dep.time, maxResults: "1", maxTransfers: "0" }))[0];
      if (!there) continue;
      const back = itsOf(await plan({ from: c.x, to: A.name, date, time: fmt(hm(there.arrivalTime) + 2), maxResults: "3", maxTransfers: "0" })).filter(b => hm(b.arrivalTime) <= hm(best.departureTime) - 3).pop();
      if (!back) continue;
      const slack = hm(best.departureTime) - hm(back.arrivalTime);
      loops.push(`   ${there.departureTime} ${legTxt(there.legs[0])} → ${c.x} ${there.arrivalTime}, powrót ${back.departureTime} ${legTxt(back.legs[0])} → ${A.name} ${back.arrivalTime} (zapas ${slack} min do ${best.departureTime}${slack < 6 ? " ⚠️ krótki — przy opóźnieniu stracisz pociąg" : ""})`);
    }
    if (loops.length) out.push(`⏳ Zamiast czekać ${wait} min na peronie — przejażdżka tam i z powrotem:\n` + loops.join("\n"));
    else notes.push(`⏳ Do odjazdu ${wait} min — nie znalazłem przejażdżki tam i z powrotem, która zdąży wrócić.`);
  }
  if (wait > 0 && date === now.date && time === now.time && !(p.flexible && wait >= 20)) notes.push(X.wait(wait));
  if (cxNote) notes.unshift(cxNote);
  return { ok: true, q, text: `${A.name} → ${B.name}, ${date === now.date ? X.today : date + " (" + weekday(date, lang) + ")"} ${X.from} ${time}${exNote ? "\n" + exNote : ""}\n\n` + out.join("\n\n") + (notes.length ? "\n\n" + notes.join("\n") : "") + "\n\n" + X.src };
}

// ---------- 4. TODO 231 (a): rozmowa — autor i testerzy ----------
// Gdy to NIE prośba o połączenie, model odpowiada pełnym zdaniem na pytania o aplikację i podróżowanie,
// wyłącznie na podstawie poniższej ściągi. Godzin, opóźnień, peronów i cen NIE podaje — od tego są nasze algorytmy.
export const KNOW = `Aplikacja „Czy zdążę?” (czyzdaze.pl, zapasowy adres train-delay-monitor1.pages.dev) — darmowa, działa w przeglądarce, można ją zainstalować jak aplikację (Android Chrome: menu ⋮ → Zainstaluj aplikację; iPhone Safari: Udostępnij → Do ekranu początkowego).
Nawigacja: dolny pasek: 🚉 Tablica (odjazdy i przyjazdy pociągów ze stacji), 🚆 Moje (ulubione stacje i pociągi), 🧭 Planer (wyszukiwanie połączeń; zakładki Szukaj / 🛡️ Pilnowane / Ostatnie), 📓 Dziennik (dziennik podróży), Menu ☰ (prawy dolny róg).
Menu ☰: 👤 Profil, 🚋 TGZM (opóźnienia tramwajów), 🎫 Dobierz bilet, 🛡️ Pilnowane połączenia, 📖 Jak działa aplikacja, 💬 Uwagi i kontakt, 🔒 RODO i prywatność. Testerzy mają też 🕒 Odjazdy i rozkłady (jedno pole: stacja, przystanek albo numer linii). Język: przycisk 🌐 w prawym górnym rogu (polski, angielski, niemiecki, czeski, hiszpański, ukraiński).
Profil: anonimowy token (bez imienia i e-maila); z profilem ulubione, miejsca, pilnowane połączenia i ustawienia są na każdym urządzeniu. Bez profilu wszystko zostaje w tej przeglądarce. W profilu można wybrać ekran startowy.
Planer: pociągi (PKP PLK) oraz autobusy, tramwaje i trolejbusy (ZTM GZM na Śląsku, Kraków z MPK i Mobilis, Małopolska), także Czechy i Słowacja. Tryb Pociąg + komunikacja łączy pociąg z autobusem/tramwajem i dojściem pieszo. Moje preferencje: 🏠 Dom i 🏢 Praca, tempo chodzenia, „Unikaj schodów”, wyłączanie środków transportu, ulubione linie (☆).
Pilnowanie (🛡️ Pilnuj przy wyniku): aplikacja śledzi opóźnienia, ostrzega o zagrożonej przesiadce (🟢 zdążysz, 🟡 na styk, 🔴 nie zdążysz), proponuje plan B, przypomina o wyjściu z domu (⏰ 30 i 15 min przed wyjściem). Powiadomienia włącza się przyciskiem nad listą w Pilnowanych; na iPhonie tylko po dodaniu do ekranu początkowego.
Przesiadka: 3 min (+2 przy zmianie peronu); z autobusem/tramwajem liczy się czas dojścia po chodnikach z OpenStreetMap (1,2 m/s, +1 min za schody, +30 s za światła).
Dane: pociągi — PKP PLK (rozkład i prognozy opóźnień); komunikacja — otwarte dane ZTM GZM i innych organizatorów, pozycje pojazdów na żywo; mapa — OpenStreetMap. „● na żywo” = dane z pojazdu; „wg rozkładu” = brak danych na żywo.
Asystent (ten czat): rozumie prośby typu „z Tarnowskich Gór do Katowic jutro o 7”, „muszę być w Gliwicach na 8:00”, „gdzie jest 40450”, „powrót o 16”; mikrofon 🎤 do dyktowania, 🔊 czytanie odpowiedzi na głos.
Bilety: aplikacja ich nie sprzedaje; ceny, ulgi, zasady przewozu roweru, zwierząt i bagażu oraz rzeczy zgubione — u przewoźnika (Koleje Śląskie, Polregio, PKP Intercity, Koleje Małopolskie itd.).
Uwagi, błędy, pomysły: Menu ☰ → 💬 Uwagi i kontakt.`;
const CHAT_SYS = l => `Jesteś uprzejmym, rzeczowym dyżurnym ruchu — asystentem aplikacji „Czy zdążę?”. Odpowiadasz ${l === "en" ? "po angielsku" : "po polsku"}, naturalnie i płynnie, 1–5 zdań, zwykłym tekstem (bez nagłówków, tabel i znaczników), możesz użyć emoji z nazw przycisków.
Zasady:
- O aplikacji mówisz WYŁĄCZNIE to, co jest w ściądze niżej. Nie wymyślaj funkcji, przycisków ani miejsc w menu. Gdy czegoś nie ma w ściądze, powiedz uczciwie, że nie wiesz, i zaproponuj Menu ☰ → 💬 Uwagi i kontakt.
- NIGDY nie podawaj godzin odjazdów, opóźnień, peronów, numerów pociągów, cen ani połączeń — tego nie wiesz. Zamiast tego powiedz, jak o to zapytać (np. „napisz: z Bytomia do Gliwic jutro o 7”) albo gdzie to sprawdzić w aplikacji.
- Pytania niezwiązane z podróżowaniem i aplikacją: grzecznie, jednym zdaniem, wróć do tematu podróży.
- Bez porad prawnych, medycznych i finansowych. Nie proś o dane osobowe.
Ściąga:
${KNOW}`;
export async function isTester(env, token) {
  if (!TOKEN_RE.test(token)) return false;
  try { const raw = await env.USER_PROFILES.get(token); return !!(raw && JSON.parse(raw).tester === true); } catch (e) { return false; }
}
async function chatReply(env, text, now, lang, hist) {
  if (!env.AI) return null;
  const msgs = [{ role: "system", content: CHAT_SYS(lang) + `\nTeraz: ${now.wd}, ${now.date}, godz. ${now.time}.` }];
  (Array.isArray(hist) ? hist : []).slice(-6).forEach(m => { if (m && m.t) msgs.push({ role: m.w === "u" ? "user" : "assistant", content: String(m.t).slice(0, 300) }); });
  msgs.push({ role: "user", content: text });
  try {
    const r = await env.AI.run(MODEL, { messages: msgs, max_tokens: 350, temperature: 0.3 });
    const out = String(typeof r === "string" ? r : (r && (r.response ?? r.result?.response)) ?? "").trim();
    return out ? out.slice(0, 1500) : null;
  } catch (e) { return null; }
}

export async function onRequestPost({ request, env }) {
  let b = null; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "Zły format" }, 400); }
  const token = normalizeToken(b && b.token);
  const text = String((b && b.text) || "").slice(0, 600).trim();
  if (!text) return json({ ok: false, error: "Pusta prośba" }, 400);
  const now = nowWarsaw();
  // 24.11 (v6.88): dla wszystkich. Limity: autor 60/dobę; pozostali 10/dobę na osobę (profil albo skrót adresu IP — tylko
  // w pamięci podręcznej na dobę, bez zapisu) i 150/dobę łącznie (TODO 96, 26.11: było 300 — darmowe 10 tys. neuronów Workers AI starcza na ok. 175 rozmów Llamą 3.3 70B, więc z zapasem zawsze odpowiada pełny model; ok. 1,5 tys. zapytań do PLK).
  const author = TOKEN_RE.test(token) && await isAuthor(env, token);
  const sha = async x => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x)))].slice(0, 8).map(v => v.toString(16).padStart(2, "0")).join("");
  if (author) {
    if (!(await rateOk(request, "asyst-a:" + now.date, 60, 86400))) return json({ ok: false, error: "Dzienny limit asystenta wyczerpany — jutro znowu." }, 429);
  } else {
    const who = TOKEN_RE.test(token) ? "t" + await sha(token) : "i" + await sha("czyzdaze|" + (request.headers.get("CF-Connecting-IP") || "?"));
    if (!(await rateOk(request, "asyst-u:" + now.date + ":" + who, 10, 86400))) return json({ ok: false, error: "Twój dzienny limit asystenta (10 rozmów) jest wyczerpany — jutro znowu. Zwykły czat i planer działają bez limitu." }, 429);
    if (!(await rateOk(request, "asyst:" + now.date, 150, 86400))) return json({ ok: false, error: "Asystent ma dziś bardzo dużo pytań — dzienny limit wyczerpany, jutro znowu. Planer działa normalnie." }, 429);
  }
  const p = await understand(env, text, now);
  // 9.12: model nie odpowiedział → pytanie przejmuje zwykły czat w telefonie (parser awaryjny gubił godzinę; egzamin 4/31)
  if (!p || p.by !== "ai") return json({ ok: false, reason: "no_ai", ai: !!env.AI });
  if (p && !p.trip && b.chat && (author || await isTester(env, token))) {   // TODO 231 (a)
    const t = await chatReply(env, text, now, b.lang === "en" ? "en" : "pl", b.hist);
    if (t) return json({ ok: true, chat: true, text: t, ai: true });
  }
  if (!p || !p.trip || !p.from || !p.to) return json({ ok: false, reason: "not_trip", parsed: p, ai: !!env.AI });
  p.exclude = excludedIn(text);
  const r = await solve(request, p, now, b.lang === "en" ? "en" : "pl", author);   // TODO 125 (b): angielski — dla wszystkich od 2.12
  return json(Object.assign({ parsed: p, ai: !!env.AI }, r));
}

// 24.11: stan bez tokenu — tylko czy powiązanie z modelem Workers AI jest podłączone (bez wywołania modelu).
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  if (u.searchParams.get("status") !== "1") return json({ ok: false, error: "Użyj POST" }, 405);
  return json({ ok: true, ai: !!env.AI, model: env.AI ? MODEL : null });
}
