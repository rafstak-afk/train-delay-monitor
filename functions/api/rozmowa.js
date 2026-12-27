// 💬 TODO 233 (14.12.2026, decyzje autora): „rozmówca” — czat, z którym się rozmawia i który dopytuje. Tylko autor i testerzy.
// „Nie chcę wydawać pieniędzy” → DARMOWY model z Workers AI (powiązanie AI, ta sama pula co asystent), wybrany egzaminem.
// Model prowadzi rozmowę; godziny, opóźnienia i połączenia biorą się WYŁĄCZNIE z naszych narzędzi (serwer: planer PLK, pociąg,
// tablica; telefon: linie miejskie, przycisk do planera, przycisk do strony).
// Limit, żeby nie zjadać darmowej puli zwykłemu asystentowi: ROZM_MSGS wiadomości pasażera na dobę (autor + testerzy razem)
// i najwyżej ROZM_CALLS wywołań modelu na dobę. (Wersja na płatnym Claude usunięta 14.12 — decyzja autora: bez wydatków.)
import { isAuthor, isTester, KNOW, CARRIERS, excludedIn, solve, nowWarsaw, api, station } from "./asystent.js";

export const MODELS = { gptoss: "@cf/openai/gpt-oss-120b", deepseek: "@cf/deepseek-ai/deepseek-v4.1-flash-1214", llama: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" };
const MODEL = MODELS.gptoss;   // ✋ po egzaminie 14.12
const ROZM_MSGS = 20, ROZM_CALLS = 60;
const TOKEN_RE = /^[A-Z0-9]{16}$/;
const json = (d, s = 200) => new Response(JSON.stringify(Object.assign({ rz: true }, d)), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").trim();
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
const SYSTEM = `Jesteś „dyżurnym” — asystentem aplikacji „Czy zdążę?” (czyzdaze.pl). Rozmawiasz z pasażerem jak życzliwy, kompetentny człowiek: naturalnie, płynnie, po polsku (albo w języku pasażera), zwykłym tekstem bez nagłówków i tabel, krótko — zwykle 1–6 zdań; listy tylko przy kilku połączeniach.

Jak prowadzić rozmowę:
- Piszesz ZWYKŁYM tekstem: bez gwiazdek, podkreśleń, nagłówków i innego formatowania Markdown (aplikacja ich nie pokazuje). Listy tylko z „• ” na początku wiersza.
- Pytanie o linię (tramwaj, autobus, kolej) bez kierunku: od razu użyj narzędzia bez kierunku — pokaże wszystkie kierunki. Nie dopytuj o kierunek.
- Rodzaju pojazdu NIE zgaduj: gdy pasażer nie napisał „tramwaj”, „autobus” ani „trolejbus” (np. samo „linia 6”), podaj rodzaj „nieznany” — narzędzie powie, czy numer jest niejednoznaczny; wtedy dopytaj. W GZM tramwaje mają literę T (T6 = tramwaj).
- Pasażer może pisać chaotycznie, z literówkami, skrótami myślowymi, dyktować głosem (błędy rozpoznawania mowy). Najpierw zrozum intencję. Jeśli czegoś naprawdę nie wiesz (skąd, dokąd, kiedy, która stacja z kilku podobnych, który pociąg), DOPYTAJ jednym konkretnym pytaniem, najlepiej z propozycją („Chodzi o Gliwice czy Gliwice Łabędy?”). Nie dopytuj o rzeczy, które da się rozsądnie założyć (brak daty = dziś, brak godziny = teraz) — wtedy powiedz, co założyłeś.
- Pamiętasz wcześniejszą część rozmowy („a powrót?”, „a o 16?”, „a tramwajem?”).
- Godziny odjazdów, opóźnienia, perony, połączenia i stan pociągów podajesz WYŁĄCZNIE z wyników narzędzi. Nigdy nie zgaduj ani nie wymyślaj godzin czy numerów. Gdy narzędzie nie zwróci danych — powiedz to uczciwie.
- Przewoźnicy: TLK, IC, EIC i EIP to PKP Intercity (TLK też — bilet innego przewoźnika tam nie obowiązuje). Przewoźnika podajesz tylko z wyniku narzędzia (nazwa w nawiasie przy pociągu). Gdy pasażer pisze „bez Intercity”, „bez Polregio” albo ma bilet tylko jednego przewoźnika, wpisz wykluczonych w bez_przewoznikow i zachowaj to przy kolejnych pytaniach w tej rozmowie.
- Połączenie przepisujesz z jednego wyniku narzędzia w całości: nie zmieniasz godzin przesiadek, nie dokładasz ani nie sklejasz odcinków.
- Komunikacja miejska (autobus, tramwaj, trolejbus): NIE znasz numerów linii, przystanków, tras ani częstotliwości — nie podawaj ich z pamięci. Przejazd autobusem/tramwajem albo pociąg + komunikacja zawsze przez narzędzie policz_trase. Numer linii możesz napisać tylko, gdy padł w wiadomości pasażera albo w wyniku narzędzia.
- Linków w tekście nie piszesz (żadnego [tekst](adres)) — do stron aplikacji służy narzędzie pokaz_przycisk.
- Wyniki narzędzi streszczaj po ludzku: najważniejsze najpierw (np. „Najszybciej: 7:12 z peronu… będziesz 7:58”), potem 1–2 alternatywy. Ostrzegaj o krótkich przesiadkach i odwołaniach.
- Ceny biletów, ulgi, zasady przewozu: nie znasz — odsyłasz do przewoźnika albo do Menu ☰ → 🎫 Dobierz bilet.
- O aplikacji mówisz tylko to, co jest w ściądze. Gdy pasażer pyta, gdzie coś jest, możesz dać przycisk (narzędzie pokaz_przycisk).
- Tematy niezwiązane z podróżą i aplikacją: grzecznie, jednym zdaniem, wróć do podróży. Nie proś o dane osobowe.

Narzędzia:
- szukaj_polaczenia_kolej — pociągi w Polsce (planer PKP PLK), z dojściami bez autobusów.
- policz_trase — połączenie autobusem/tramwajem (GZM / Kraków i okolice) z godzinami, przesiadkami i dojściami; pasażer dostaje też przycisk do planera. Liczy sam autobus/tramwaj/trolejbus, bez pociągów (pociąg: szukaj_polaczenia_kolej, a dojazd do stacji i ze stacji policz osobno).
  Miejsce podaj słowami pasażera: nazwa przystanku z miejscowością, adres albo nazwa obiektu z miejscowością. Gdy wynik mówi NIEJEDNOZNACZNE, zapytaj, który przystanek.
  Nie zakładaj, że miejscowość ma stację: dla Siemianowic Śląskich, Piekar Śląskich i adresów czy przystanków w GZM licz od razu policz_trase. Pociągów szukaj, gdy oba końce to stacje albo pasażer pyta o pociąg.

Plan dnia (gdy pasażer ma kilka przejazdów, np. „na 12 na obiad w Piekarach, potem do Siemianowic”):
- Zapamiętaj etapy i licz je po kolei, każdy osobnym wywołaniem; następny etap zaczyna się tam, gdzie skończył się poprzedni.
- Gdy brakuje godziny albo miejsca, zadaj jedno pytanie i nie zgaduj.
- Dla każdego etapu poleć JEDNĄ opcję i powiedz dlaczego, dodaj plan B; ostrzeż o przesiadce NA STYK.
- Na końcu podaj cały plan w punktach (• godzina wyjścia, linie, przesiadka, na miejscu) i zapytaj o powrót, jeśli go jeszcze nie ma. Plan dnia może być dłuższy niż 6 zdań.
- sprawdz_pociag — gdzie jest i ile ma opóźnienia konkretny pociąg (numer).
- odjazdy_ze_stacji — najbliższe odjazdy pociągów ze stacji (tablica).
- opoznienia_linii_kolejowej — opóźnienia kursów linii kolejowej (S1, S34, SKA1, K3, RE…) widziane ze stacji.
- opoznienia_linii_miejskiej — opóźnienia linii autobusu/tramwaju na żywo (GZM albo Kraków).
- pokaz_przycisk — przycisk do strony aplikacji.
Koleje za granicą (Czechy, Słowacja, Niemcy): mamy tylko rozkład, bez opóźnień na żywo — powiedz to wprost; połączenia tam liczy planer w aplikacji.

Ściąga o aplikacji:
` + KNOW;

const TOOLS = [
  { name: "szukaj_polaczenia_kolej", description: "Szuka połączeń kolejowych w Polsce (planer PKP PLK, z opóźnieniami i odwołaniami). Zwraca gotowy tekst z najszybszym połączeniem i alternatywami.",
    input_schema: { type: "object", additionalProperties: false, required: ["skad", "dokad", "data", "godzina", "przyjazd_na", "przez", "elastycznie", "bez_przewoznikow"], properties: {
      skad: { type: "string", description: "Stacja początkowa, mianownik, z polskimi znakami" }, dokad: { type: "string", description: "Stacja docelowa, mianownik" },
      data: { type: ["string", "null"], description: "RRRR-MM-DD albo null = dziś" }, godzina: { type: ["string", "null"], description: "GG:MM odjazdu albo null = teraz" },
      przyjazd_na: { type: ["string", "null"], description: "GG:MM, na którą trzeba być na miejscu, albo null" },
      przez: { type: "array", items: { type: "string" }, description: "Stacje pośrednie, najwyżej 2" }, elastycznie: { type: "boolean", description: "Pasażer ma czas, objazdy dozwolone" },
      bez_przewoznikow: { type: "array", items: { type: "string", enum: Object.keys(CARRIERS) }, description: "Przewoźnicy do pominięcia, np. [\"IC\"] gdy „bez Intercity”; brak = []" } } } },
  { name: "policz_trase", description: "Liczy w telefonie pasażera połączenie autobusem/tramwajem/trolejbusem (Śląsk GZM albo Kraków i Małopolska): do 3 opcji z godzinami, przesiadkami, zapasem i dojściami. Bez pociągów. Rozkład tylko na kilka najbliższych dni.",
    input_schema: { type: "object", additionalProperties: false, required: ["skad", "dokad", "obszar", "data", "odjazd", "przyjazd_na"], properties: {
      skad: { type: "string", description: "Przystanek (z miejscowością), adres albo obiekt — start" }, dokad: { type: "string", description: "Cel, tak samo" }, obszar: { type: "string", enum: ["gzm", "krk"] },
      data: { type: ["string", "null"], description: "RRRR-MM-DD albo null = dziś" }, odjazd: { type: ["string", "null"], description: "GG:MM, od której można wyjść, albo null = teraz" },
      przyjazd_na: { type: ["string", "null"], description: "GG:MM, na którą trzeba być na miejscu, albo null" } } } },
  { name: "sprawdz_pociag", description: "Stan konkretnego pociągu dziś: gdzie jest, opóźnienie, odjazd ze wskazanej stacji, utrudnienia.",
    input_schema: { type: "object", additionalProperties: false, required: ["numer", "stacja"], properties: { numer: { type: "string", description: "Numer pociągu, np. 40450" }, stacja: { type: "string", description: "Stacja na trasie pociągu (np. wsiadania)" } } } },
  { name: "odjazdy_ze_stacji", description: "Najbliższe odjazdy pociągów ze stacji (z opóźnieniami).",
    input_schema: { type: "object", additionalProperties: false, required: ["stacja", "godzina"], properties: { stacja: { type: "string" }, godzina: { type: ["string", "null"], description: "GG:MM albo null = teraz" } } } },
  { name: "opoznienia_linii_kolejowej", description: "Najbliższe kursy linii kolejowej (S1, S34, SKA1, K3, RE1…) ze stacji, opcjonalnie w jednym kierunku, z opóźnieniami.",
    input_schema: { type: "object", additionalProperties: false, required: ["linia", "stacja", "kierunek"], properties: { linia: { type: "string" }, stacja: { type: "string" }, kierunek: { type: ["string", "null"], description: "Stacja w kierunku jazdy albo null" } } } },
  { name: "opoznienia_linii_miejskiej", description: "Opóźnienia linii autobusu, tramwaju lub trolejbusu na żywo: kursy teraz na trasie wg kierunku. GZM: tramwaje mają literę T (T6).",
    input_schema: { type: "object", additionalProperties: false, required: ["linia", "obszar", "rodzaj", "kierunek"], properties: { linia: { type: "string" }, obszar: { type: "string", enum: ["gzm", "krk"] },
      rodzaj: { type: "string", enum: ["tramwaj", "autobus", "trolejbus", "nieznany"], description: "„nieznany”, gdy pasażer nie powiedział, czy to tramwaj, autobus czy trolejbus — nie zgaduj" }, kierunek: { type: ["string", "null"] } } } },
  { name: "pokaz_przycisk", description: "Pokazuje pasażerowi przycisk do strony aplikacji. Dla /rozklady/ podaj linię ALBO przystanek (tylko z wyników narzędzi lub słów pasażera), obszar i dzień — przycisk otworzy od razu ten rozkład.",
    input_schema: { type: "object", additionalProperties: false, required: ["etykieta", "adres"], properties: { etykieta: { type: "string" },
      adres: { type: "string", enum: ["/", "/moje-pociagi/", "/planer/", "/planer/#pilnowane", "/dziennik/", "/profil/", "/rozklady/", "/bilety/", "/jak-dziala/", "/kontakt/", "/kontakt/#rodo"] },
      linia: { type: ["string", "null"], description: "tylko dla /rozklady/: numer linii, np. 6, T6, 632" },
      przystanek: { type: ["string", "null"], description: "tylko dla /rozklady/: nazwa przystanku" },
      obszar: { type: ["string", "null"], enum: ["gzm", "krk", null] },
      dzien: { type: ["string", "null"], enum: ["dzis", "jutro", null] },
      skad: { type: ["string", "null"], description: "tylko dla /planer/: stacja startu — przycisk otworzy planer z gotowym wyszukiwaniem" },
      dokad: { type: ["string", "null"], description: "tylko dla /planer/: stacja celu" },
      data: { type: ["string", "null"], description: "tylko dla /planer/: RRRR-MM-DD albo null" },
      godzina: { type: ["string", "null"], description: "tylko dla /planer/: GG:MM odjazdu albo null" },
      przyjazd_na: { type: ["string", "null"], description: "tylko dla /planer/: GG:MM, na którą być na miejscu, albo null" } } } }
];
const CLIENT_TOOLS = new Set(["policz_trase", "opoznienia_linii_miejskiej", "pokaz_przycisk"]);

const hmS = s => /^\d{1,2}:\d{2}$/.test(String(s || "")) ? String(s).padStart(5, "0") : null;
async function runServerTool(request, name, inp, now, forced = []) {
  try {
    if (name === "szukaj_polaczenia_kolej") {
      const p = { from: inp.skad, to: inp.dokad, date: /^\d{4}-\d{2}-\d{2}$/.test(inp.data || "") ? inp.data : null, time: hmS(inp.godzina), arrive: hmS(inp.przyjazd_na), now: !inp.godzina, flexible: !!inp.elastycznie, via: (inp.przez || []).slice(0, 2), meet: false, exclude: [...new Set(forced.concat(Array.isArray(inp.bez_przewoznikow) ? inp.bez_przewoznikow : []))] };
      const r = await solve(request, p, now, "pl", false);
      // 26.12 (TODO 328): „Siemianowice” nie mają stacji — model dopytywał o stację zamiast policzyć autobusy
      if (/^Nie rozpoznałem stacji/.test(r.text || "")) return r.text + " [Dla modelu: to pewnie miejsce bez stacji kolejowej. NIE pytaj pasażera o stację — od razu użyj policz_trase z tymi samymi miejscami, datą i godziną (w razie powrotu osobno dla powrotu).]";
      return r.text || "Brak wyniku.";
    }
    const date = now.date;
    if (name === "sprawdz_pociag") {
      const num = String(inp.numer || "").replace(/\D/g, ""), st = await station(request, inp.stacja);
      if (!num || !st) return "Nie rozpoznałem numeru pociągu albo stacji.";
      const L = await api(request, "/api/v2/smart-lookup?" + new URLSearchParams({ train: num, station: st.name, date }).toString());
      if (!L || !L.ok) return `Nie znalazłem dziś pociągu ${num} na stacji ${st.name}.`;
      const d = await api(request, "/api/train-details?" + new URLSearchParams({ scheduleId: L.scheduleId || "", orderId: L.orderId, operatingDate: date, train: num }).toString());
      if (!d || !d.route) return "PLK nie ma teraz danych o tym kursie.";
      const me = d.route.find(x => norm(x.stationName) === norm(st.name));
      return JSON.stringify({ pociag: ((d.category || "") + " " + num + (d.name ? " " + d.name : "")).trim(), trasa: d.route[0].stationName + " → " + d.route[d.route.length - 1].stationName,
        odwolany: String(d.status || "").toUpperCase() === "X", zakonczyl: !!d.isFinished, ostatnio: d.lastConfirmedStation ? d.lastConfirmedStation + " " + (d.lastConfirmedTime || "") : null, opoznienie_min: d.delay || 0,
        na_stacji: me ? { stacja: st.name, planowo: me.plannedDeparture || me.plannedTime, potwierdzony: me.status === "confirmed", opoznienie_min: me.status === "confirmed" ? (me.departureDelay || 0) : (me.forecastDepartureDelay ?? d.delay ?? 0), peron: me.platform || null } : null,
        utrudnienia: (d.disruptions || []).slice(0, 2).map(x => x.message), zrodlo: "PKP PLK" });
    }
    if (name === "odjazdy_ze_stacji" || name === "opoznienia_linii_kolejowej") {
      const st = await station(request, inp.stacja); if (!st) return "Nie rozpoznałem stacji „" + inp.stacja + "”.";
      const t = hmS(inp.godzina) || (() => { const m = Math.max(0, +now.time.slice(0, 2) * 60 + +now.time.slice(3) - (name === "opoznienia_linii_kolejowej" ? 20 : 0)); return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); })();
      const j = await api(request, "/api/departures?" + new URLSearchParams({ station: st.name, date, time: t, limit: name === "odjazdy_ze_stacji" ? "12" : "40" }).toString());
      let deps = ((j && j.departures) || []).filter(x => !x.terminates);
      if (name === "opoznienia_linii_kolejowej") {
        const L = String(inp.linia || "").toUpperCase().replace(/\s/g, "");
        const lineOf = x => { const c = String(x.category || "").toUpperCase(), n = String(x.name || "").toUpperCase().split(/\s+/)[0]; return /^(SKA\d|K\d{1,2}P?|S\d{1,2}|RE\d{1,3}|KS\d{1,3})$/.test(n) ? n : /^(SKA\d|K\d{1,2}P?)$/.test(c) ? c : n; };
        deps = deps.filter(x => lineOf(x) === L);
        if (inp.kierunek) { const K0 = norm(inp.kierunek).split(" ")[0] || "", K = K0.length > 5 ? K0.slice(0, Math.max(4, K0.length - 3)) : K0.slice(0, Math.max(4, K0.length - 1)); const f = deps.filter(x => norm((x.destination || "") + " " + (x.via || "")).includes(K)); if (f.length) deps = f; else if (deps.length) return `Kursy ${L} ze stacji ${st.name} nie jadą w stronę: ${inp.kierunek} (są w inne strony: ${[...new Set(deps.map(x => x.destination))].join(", ")}).`; }
        if (!deps.length) return `Nie widzę kursów ${L} ze stacji ${st.name} od ${t}.`;
        deps = deps.slice(0, 5);
      }
      return JSON.stringify({ stacja: st.name, od: t, zrodlo: "PKP PLK", odjazdy: deps.slice(0, 12).map(x => ({ godzina: x.plannedTime, kierunek: x.destination, pociag: ((x.category || "") + " " + (x.train || "")).trim(), linia: x.name || null, opoznienie_min: +x.delay || 0, prognoza: x.departureSource === "forecast", odwolany: String(x.status || "").toUpperCase() === "X", peron: x.platform || null })) });
    }
  } catch (e) { return "Błąd narzędzia — spróbuj ponownie."; }
  return "Nieznane narzędzie.";
}


// narzędzia w formacie „function” (OpenAI / Workers AI); typy ["string","null"] → "string" (puste = brak)
const flat = s => { if (!s || typeof s !== "object") return s; const o = Array.isArray(s) ? s.map(flat) : {}; if (!Array.isArray(s)) for (const k in s) { if (k === "type" && Array.isArray(s[k])) o[k] = s[k][0]; else if (k === "enum") o[k] = s[k].filter(v => v !== null); else o[k] = flat(s[k]); } return o; };
const AI_TOOLS = TOOLS.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: flat(t.input_schema) } }));

// odpowiedź modelu w dwóch możliwych kształtach → { text, calls:[{id,name,args}] }
function parseOut(r) {
  const parse = a => { if (a && typeof a === "object") return a; try { return JSON.parse(a || "{}"); } catch (e) { return {}; } };
  if (r && Array.isArray(r.choices)) {
    const m = (r.choices[0] || {}).message || {};
    return { text: String(m.content || "").trim(), calls: (m.tool_calls || []).map((c, i) => ({ id: c.id || "c" + Date.now() + i, name: c.function && c.function.name, args: parse(c.function && c.function.arguments) })) };
  }
  if (r && r.output && Array.isArray(r.output)) {   // format „Responses”
    let text = "", calls = [];
    r.output.forEach((o, i) => { if (o.type === "message") (o.content || []).forEach(c => { if (c.text) text += c.text; }); if (o.type === "function_call") calls.push({ id: o.call_id || "c" + i, name: o.name, args: parse(o.arguments) }); });
    return { text: text.trim(), calls };
  }
  return { text: String((r && r.response) || "").trim(), calls: ((r && r.tool_calls) || []).map((c, i) => ({ id: c.id || "c" + Date.now() + i, name: c.name, args: parse(c.arguments) })) };
}
async function runModel(env, model, messages) {
  const r = await env.AI.run(model, { messages, tools: AI_TOOLS, max_tokens: 3500, temperature: 0.3 });
  return parseOut(r);
}
// 15.12 (zgłoszenie autora: „po kliknięciu w przycisk w asystencie pokazał się pusty formularz planera”):
// przycisk /planer/ bez trasy → bierzemy trasę z ostatniego szukaj_polaczenia_kolej w tej rozmowie
function planerFill(c, messages) {
  const a = Object.assign({}, c.args || {});
  if (c.name !== "pokaz_przycisk" || a.adres !== "/planer/" || (a.skad && a.dokad)) return a;
  for (let k = messages.length - 1; k >= 0; k--) {
    const tc = (messages[k].tool_calls || []).filter(t => t.function && t.function.name === "szukaj_polaczenia_kolej").pop();
    if (!tc) continue;
    let p = {}; try { p = JSON.parse(tc.function.arguments || "{}"); } catch (e) {}
    if (p.skad && p.dokad) return Object.assign(a, { skad: p.skad, dokad: p.dokad, data: a.data || p.data || null, godzina: a.godzina || p.godzina || null, przyjazd_na: a.przyjazd_na || p.przyjazd_na || null, bez_przewoznikow: p.bez_przewoznikow || [] });
  }
  return a;
}
const asstMsg = out => ({ role: "assistant", content: out.text || "", tool_calls: out.calls.length ? out.calls.map(c => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args || {}) } })) : undefined });

// numery linii miejskich w odpowiedzi modelu, których nie podał pasażer ani narzędzie (np. „linie 31 i 32”, „tramwaj T6”, „autobus 820”)
function madeUpLines(text, messages) {
  const t = String(text || ""), seen = new Set(), out = [];
  const re = /\b(?:lini[aeiy]|liniami|liniach|autobus(?:em|y|ów|u)?|tramwaj(?:em|e|ów|u)?|trolejbus(?:em|y|u)?|busem|bus)\s+(?:nr\.?\s*)?((?:[TMA]?\d{1,3}[A-Z]?)(?:\s*(?:i|oraz|,|lub|albo)\s*[TMA]?\d{1,3}[A-Z]?)*)/gi;
  let m; while ((m = re.exec(t))) m[1].split(/\s*(?:i|oraz|,|lub|albo)\s*/i).forEach(x => { x = x.trim().toUpperCase(); if (x && !seen.has(x)) { seen.add(x); out.push(x); } });
  if (!out.length) return [];
  const known = messages.filter(x => x.role === "user" || x.role === "tool").map(x => typeof x.content === "string" ? x.content : JSON.stringify(x.content || "")).join(" ").toUpperCase();
  return out.filter(x => !new RegExp("(^|[^0-9A-Z])" + x + "([^0-9A-Z]|$)").test(known));
}

// 26.12: model dopasował przesiadkę „12:49 → 12:49”, której nie było w wyniku — godziny spoza wiadomości i narzędzi → jedna poprawka
export function madeUpTimes(text, messages) {
  const times = s => (String(s || "").match(/\b([01]?\d|2[0-3]):[0-5]\d\b/g) || []).map(t => t.padStart(5, "0"));
  if (!messages.some(m => m.role === "tool")) return [];
  const known = new Set(times(messages.filter(m => m.role === "user" || m.role === "tool").map(m => typeof m.content === "string" ? m.content : JSON.stringify(m.content || "")).join(" ")));
  return [...new Set(times(text))].filter(t => !known.has(t) && !t.endsWith(":00"));
}

// 26.12 (drugie zgłoszenie): model i tak podał TLK przy „bez Intercity” — o wykluczeniu decyduje kod, nie model.
// Liczy się ostatnia wiadomość pasażera, w której pada przewoźnik („a może być Intercity?” zdejmuje filtr).
export function excludedNow(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i], c = typeof m.content === "string" ? m.content : "";
    if (m.role === "user" && !/^\[Uwaga systemu/.test(c) && /intercity|inter city|\btlk\b|\bic\b|pol ?regio/i.test(c)) return excludedIn(c);
  }
  return [];
}
const BANNED = { IC: /\b(TLK|IC|EIC|EIP)\s*\d{3,6}\b/, PR: /\bpol ?regio\b[^.\n]{0,20}\d{4,6}|\(Polregio\)/i };
export const breaksExclusion = (text, ex) => ex.some(c => BANNED[c] && BANNED[c].test(String(text || "")));

// 26.12 (trzecie zgłoszenie): „kliknij poniżej: [🔎 Planer – …]” jako zwykły tekst, bez przycisku — model nie wywołał narzędzia
const FAKE_BUTTON = /^[^\n[]*\[[^\]\n]*(?:🔎|planer)[^\]\n]*\](?!\()[^\n]*$/gim;
export function fixFakeButton(text, messages, ex) {
  const t = String(text || "");
  if (!t.match(FAKE_BUTTON)) return { text: t };
  const clean = t.replace(FAKE_BUTTON, "").replace(/^.*klik\w+ (?:poniżej|przycisk).*:\s*$/gim, "").replace(/\n{3,}/g, "\n\n").trim();
  const a = planerFill({ name: "pokaz_przycisk", args: { adres: "/planer/", etykieta: "🔎 Pokaż w planerze" } }, messages);
  if (!a.skad || !a.dokad) return { text: clean };
  if (ex.length) a.bez_przewoznikow = ex;
  return { text: clean, planer: a };
}

export async function onRequestPost({ request, env }) {
  let b = null; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "Zły format" }, 400); }
  const token = String((b && b.token) || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const author = TOKEN_RE.test(token) && await isAuthor(env, token);
  if (!author && !(TOKEN_RE.test(token) && await isTester(env, token))) return json({ ok: false, reason: "not_beta" }, 403);
  if (!env.AI) return json({ ok: false, reason: "no_key" });
  let messages = Array.isArray(b.messages) ? b.messages.filter(m => m && /^(user|assistant|tool)$/.test(m.role)) : [];
  if (!messages.length || messages.length > 80 || JSON.stringify(messages).length > 120000) return json({ ok: false, error: "Rozmowa za długa — wyczyść czat (🗑️)." }, 400);
  const now = nowWarsaw();
  // 🎓 egzamin (tylko autor): wybrany model, jedna odpowiedź, BEZ wykonywania narzędzi (zero zapytań do PLK)
  const exam = author && b.exam && MODELS[b.exam] ? MODELS[b.exam] : null;
  const model = exam || MODEL;
  const last = messages[messages.length - 1];
  if (!exam && last.role === "user" && !(await rateOk(request, "rozm-m:" + now.date, ROZM_MSGS, 86400))) return json({ ok: false, reason: "limit", error: "Dzienny limit rozmówcy (" + ROZM_MSGS + " wiadomości) wyczerpany." }, 429);
  const next = new Date(now.date + "T12:00:00Z"); next.setUTCDate(next.getUTCDate() + 1);
  const ex = excludedNow(messages), dropped = new Set();
  const sys = { role: "system", content: SYSTEM + `\n\nTeraz: ${now.wd}, ${now.date}, godz. ${now.time} (czas polski). Jutro: ${new Intl.DateTimeFormat("pl-PL", { weekday: "long", timeZone: "UTC" }).format(next)}, ${next.toISOString().slice(0, 10)}.` +
    (ex.length ? `\nPasażer wykluczył: ${ex.map(c => CARRIERS[c]).join(", ")}. Wywołaj narzędzie od nowa; wcześniejsze odpowiedzi z tym przewoźnikiem były błędne.` : "") };
  let fixed = false;
  for (let round = 0; round < 10; round++) {
    if (!exam && !(await rateOk(request, "rozm-c:" + now.date, ROZM_CALLS, 86400))) return json({ ok: false, reason: "limit", error: "Dzienny limit rozmówcy wyczerpany." }, 429);
    let out;
    const t0 = Date.now();
    try { out = await runModel(env, model, [sys].concat(messages)).catch(() => runModel(env, model, [sys].concat(messages))); }   // jedno ponowienie
    // status 200: przy 502 pasażer widział tylko „błąd serwera 502”, bez przyczyny
    catch (e) {
      // 26.12: wyczerpana darmowa pula Workers AI (błąd 4006) → telefon przełącza się na zwykłego asystenta, który nie potrzebuje modelu
      if (/\b4006\b|neurons/i.test(String(e && e.message || e))) return json({ ok: false, reason: "no_quota", detail: author ? String(e && e.message || e).slice(0, 300) : undefined });
      return json({ ok: false, error: "Model chwilowo nie odpowiada (" + String(e && e.message || e).slice(0, 80) + "). Spróbuj ponownie." });
    }
    if (exam) return json({ ok: true, exam: true, model, ms: Date.now() - t0, text: out.text, calls: out.calls });
    // notatka 15.12 r79ip6: model zmyślił „linie 31 i 32 Katowice – Tarnowskie Góry” i „tramwaj T6 do Tarnowskich Gór” —
    // numery linii miejskich, których nie ma w wiadomościach pasażera ani w wynikach narzędzi → jedna poprawka
    if (!exam && !out.calls.length && breaksExclusion(out.text, ex)) {
      if (!dropped.size) {
        const wrong = asstMsg(out), note = { role: "user", content: "[Uwaga systemu, nie od pasażera] Odpowiedź zawiera pociąg wykluczonego przewoźnika (TLK, IC, EIC i EIP to PKP Intercity). Wywołaj szukaj_polaczenia_kolej z bez_przewoznikow=" + JSON.stringify(ex) + " i odpowiedz tylko na podstawie wyniku." };
        dropped.add(wrong); dropped.add(note); messages = messages.concat([wrong, note]); continue;
      }
      // drugi raz to samo → pokazujemy wprost wynik planera, bez modelu
      const found = messages.filter(m => m.role === "tool" && /Bez przewoźników:/.test(m.content || "")).pop();
      const text = found ? found.content : "Nie udało mi się ułożyć trasy bez wykluczonego przewoźnika. Otwórz Planer i odznacz go w opcjach zaawansowanych.";
      return json({ ok: true, messages: messages.filter(m => !dropped.has(m)).concat([{ role: "assistant", content: text }]), text });
    }
    if (!out.calls.length && !fixed) {
      const bad = madeUpLines(out.text, messages);
      const badT = bad.length ? [] : madeUpTimes(out.text, messages);
      if (badT.length) { fixed = true; messages = messages.concat([asstMsg(out), { role: "user", content: "[Uwaga systemu, nie od pasażera] W odpowiedzi są godziny, których nie ma w wynikach narzędzi (" + badT.join(", ") + "). Odpowiedz jeszcze raz, przepisując godziny dokładnie z jednego wyniku." }]); continue; }
      if (bad.length) { fixed = true; messages = messages.concat([asstMsg(out), { role: "user", content: "[Uwaga systemu, nie od pasażera] W odpowiedzi podałeś numery linii komunikacji miejskiej (" + bad.join(", ") + "), których nie ma w wynikach narzędzi — to może być nieprawda. Odpowiedz jeszcze raz bez nich: do przejazdu autobusem/tramwajem użyj narzędzia policz_trase." }]); continue; }
    }
    messages = messages.concat([asstMsg(out)]);
    if (!out.calls.length) {
      const fix = fixFakeButton(out.text, messages, ex);
      return json({ ok: true, messages: messages.filter(m => !dropped.has(m) && !(m.role === "user" && /^\[Uwaga systemu/.test(m.content || ""))), text: fix.text || "…", planer: fix.planer });
    }
    const results = [];
    for (const c of out.calls) if (!CLIENT_TOOLS.has(c.name)) results.push({ role: "tool", tool_call_id: c.id, name: c.name, content: await runServerTool(request, c.name, c.args || {}, now, ex) });
    const pending = out.calls.filter(c => CLIENT_TOOLS.has(c.name)).map(c => ({ id: c.id, name: c.name, input: planerFill(c, messages) }));
    if (pending.length) return json({ ok: true, messages, pending, partial: results });
    messages = messages.concat(results);
  }
  return json({ ok: true, messages, text: "Za dużo kroków naraz — zapytaj proszę prościej." });
}
