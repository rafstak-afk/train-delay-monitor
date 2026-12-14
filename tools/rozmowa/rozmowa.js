// 💬 TODO 233 (14.12.2026, decyzja autora): „rozmówca” — czat, z którym rozmawia się jak z Claude. Tylko autor i testerzy.
// Model Claude (Anthropic) prowadzi rozmowę i dopytuje, a godziny, opóźnienia i połączenia biorą się WYŁĄCZNIE z naszych
// narzędzi (planer PLK, bieg pociągu, tablica odjazdów; linie miejskie i przyciski liczy telefon). Klucz API: sekret
// ANTHROPIC_API_KEY w ustawieniach projektu Cloudflare Pages — bez niego odpowiada { reason: "no_key" } i czat wraca do starego asystenta.
// Limit kosztów: najwyżej ROZM_MAX wywołań modelu na dobę (autor + testerzy razem).
import Anthropic from "@anthropic-ai/sdk";
// ⏸ 14.12: odłożone poza functions/ — budowanie w Cloudflare padło po dodaniu @anthropic-ai/sdk do package.json.
// Wraca do functions/api/ razem z biblioteką dołączoną do kodu (functions/_lib/anthropic-sdk.mjs).
import { isAuthor, isTester, KNOW, solve, nowWarsaw, api, station } from "../../functions/api/asystent.js";

const MODEL = "claude-opus-5-5";
const ROZM_MAX = 200;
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
- Pasażer może pisać chaotycznie, z literówkami, skrótami myślowymi, dyktować głosem (błędy rozpoznawania mowy). Najpierw zrozum intencję. Jeśli czegoś naprawdę nie wiesz (skąd, dokąd, kiedy, która stacja z kilku podobnych, który pociąg), DOPYTAJ jednym konkretnym pytaniem, najlepiej z propozycją („Chodzi o Gliwice czy Gliwice Łabędy?”). Nie dopytuj o rzeczy, które da się rozsądnie założyć (brak daty = dziś, brak godziny = teraz) — wtedy powiedz, co założyłeś.
- Pamiętasz wcześniejszą część rozmowy („a powrót?”, „a o 16?”, „a tramwajem?”).
- Godziny odjazdów, opóźnienia, perony, połączenia i stan pociągów podajesz WYŁĄCZNIE z wyników narzędzi. Nigdy nie zgaduj ani nie wymyślaj godzin czy numerów. Gdy narzędzie nie zwróci danych — powiedz to uczciwie.
- Wyniki narzędzi streszczaj po ludzku: najważniejsze najpierw (np. „Najszybciej: 7:12 z peronu… będziesz 7:58”), potem 1–2 alternatywy. Ostrzegaj o krótkich przesiadkach i odwołaniach.
- Ceny biletów, ulgi, zasady przewozu: nie znasz — odsyłasz do przewoźnika albo do Menu ☰ → 🎫 Dobierz bilet.
- O aplikacji mówisz tylko to, co jest w ściądze. Gdy pasażer pyta, gdzie coś jest, możesz dać przycisk (narzędzie pokaz_przycisk).
- Tematy niezwiązane z podróżą i aplikacją: grzecznie, jednym zdaniem, wróć do podróży. Nie proś o dane osobowe.

Narzędzia:
- szukaj_polaczenia_kolej — pociągi w Polsce (planer PKP PLK), z dojściami bez autobusów.
- planer_komunikacja — połączenie autobusem/tramwajem albo pociąg + komunikacja (GZM / Kraków): liczy się w aplikacji, dajesz pasażerowi przycisk do gotowego wyszukiwania.
- sprawdz_pociag — gdzie jest i ile ma opóźnienia konkretny pociąg (numer).
- odjazdy_ze_stacji — najbliższe odjazdy pociągów ze stacji (tablica).
- opoznienia_linii_kolejowej — opóźnienia kursów linii kolejowej (S1, S34, SKA1, K3, RE…) widziane ze stacji.
- opoznienia_linii_miejskiej — opóźnienia linii autobusu/tramwaju na żywo (GZM albo Kraków).
- pokaz_przycisk — przycisk do strony aplikacji.
Koleje za granicą (Czechy, Słowacja, Niemcy): mamy tylko rozkład, bez opóźnień na żywo — powiedz to wprost; połączenia tam liczy planer w aplikacji.

Ściąga o aplikacji:
` + KNOW;

const TOOLS = [
  { name: "szukaj_polaczenia_kolej", description: "Szuka połączeń kolejowych w Polsce (planer PKP PLK, z opóźnieniami i odwołaniami). Zwraca gotowy tekst z najszybszym połączeniem i alternatywami.", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["skad", "dokad", "data", "godzina", "przyjazd_na", "przez", "elastycznie"], properties: {
      skad: { type: "string", description: "Stacja początkowa, mianownik, z polskimi znakami" }, dokad: { type: "string", description: "Stacja docelowa, mianownik" },
      data: { type: ["string", "null"], description: "RRRR-MM-DD albo null = dziś" }, godzina: { type: ["string", "null"], description: "GG:MM odjazdu albo null = teraz" },
      przyjazd_na: { type: ["string", "null"], description: "GG:MM, na którą trzeba być na miejscu, albo null" },
      przez: { type: "array", items: { type: "string" }, description: "Stacje pośrednie, najwyżej 2" }, elastycznie: { type: "boolean", description: "Pasażer ma czas, objazdy dozwolone" } } } },
  { name: "planer_komunikacja", description: "Przygotowuje w aplikacji wyszukiwanie autobusem/tramwajem albo pociąg + komunikacja (Śląsk GZM albo Kraków i Małopolska) i pokazuje pasażerowi przycisk. Nie zwraca godzin.", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["skad", "dokad", "obszar"], properties: {
      skad: { type: "string", description: "Przystanek, stacja albo adres startu" }, dokad: { type: "string", description: "Cel" }, obszar: { type: "string", enum: ["gzm", "krk"] } } } },
  { name: "sprawdz_pociag", description: "Stan konkretnego pociągu dziś: gdzie jest, opóźnienie, odjazd ze wskazanej stacji, utrudnienia.", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["numer", "stacja"], properties: { numer: { type: "string", description: "Numer pociągu, np. 40450" }, stacja: { type: "string", description: "Stacja na trasie pociągu (np. wsiadania)" } } } },
  { name: "odjazdy_ze_stacji", description: "Najbliższe odjazdy pociągów ze stacji (z opóźnieniami).", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["stacja", "godzina"], properties: { stacja: { type: "string" }, godzina: { type: ["string", "null"], description: "GG:MM albo null = teraz" } } } },
  { name: "opoznienia_linii_kolejowej", description: "Najbliższe kursy linii kolejowej (S1, S34, SKA1, K3, RE1…) ze stacji, opcjonalnie w jednym kierunku, z opóźnieniami.", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["linia", "stacja", "kierunek"], properties: { linia: { type: "string" }, stacja: { type: "string" }, kierunek: { type: ["string", "null"], description: "Stacja w kierunku jazdy albo null" } } } },
  { name: "opoznienia_linii_miejskiej", description: "Opóźnienia linii autobusu, tramwaju lub trolejbusu na żywo: kursy teraz na trasie wg kierunku. GZM: tramwaje mają literę T (T6).", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["linia", "obszar", "rodzaj", "kierunek"], properties: { linia: { type: "string" }, obszar: { type: "string", enum: ["gzm", "krk"] },
      rodzaj: { type: ["string", "null"], enum: ["tramwaj", "autobus", "trolejbus", null] }, kierunek: { type: ["string", "null"] } } } },
  { name: "pokaz_przycisk", description: "Pokazuje pasażerowi przycisk do strony aplikacji.", strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["etykieta", "adres"], properties: { etykieta: { type: "string" },
      adres: { type: "string", enum: ["/", "/moje-pociagi/", "/planer/", "/planer/#pilnowane", "/dziennik/", "/profil/", "/rozklady/", "/bilety/", "/jak-dziala/", "/kontakt/", "/kontakt/#rodo"] } } } }
];
const CLIENT_TOOLS = new Set(["planer_komunikacja", "opoznienia_linii_miejskiej", "pokaz_przycisk"]);

const hmS = s => /^\d{1,2}:\d{2}$/.test(String(s || "")) ? String(s).padStart(5, "0") : null;
async function runServerTool(request, name, inp, now) {
  try {
    if (name === "szukaj_polaczenia_kolej") {
      const p = { from: inp.skad, to: inp.dokad, date: /^\d{4}-\d{2}-\d{2}$/.test(inp.data || "") ? inp.data : null, time: hmS(inp.godzina), arrive: hmS(inp.przyjazd_na), now: !inp.godzina, flexible: !!inp.elastycznie, via: (inp.przez || []).slice(0, 2), meet: false };
      const r = await solve(request, p, now, "pl", false);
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

export async function onRequestPost({ request, env }) {
  let b = null; try { b = await request.json(); } catch (e) { return json({ ok: false, error: "Zły format" }, 400); }
  const token = String((b && b.token) || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!TOKEN_RE.test(token) || !((await isAuthor(env, token)) || (await isTester(env, token)))) return json({ ok: false, reason: "not_beta" }, 403);
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, reason: "no_key" });
  let messages = Array.isArray(b.messages) ? b.messages : [];
  if (!messages.length || messages.length > 120 || JSON.stringify(messages).length > 300000) return json({ ok: false, error: "Rozmowa za długa — wyczyść czat (🗑️)." }, 400);
  const now = nowWarsaw();
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  for (let round = 0; round < 5; round++) {
    if (!(await rateOk(request, "rozm:" + now.date, ROZM_MAX, 86400))) return json({ ok: false, error: "Dzienny limit rozmów wyczerpany — jutro znowu." }, 429);
    let r;
    try {
      r = await client.beta.messages.create({
        model: MODEL, max_tokens: 16000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "medium" }, cache_control: { type: "ephemeral" },
        system: SYSTEM, tools: TOOLS,
        messages: messages.concat([{ role: "system", content: `Teraz: ${now.wd}, ${now.date}, godz. ${now.time} (czas polski).` }])
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return json({ ok: false, error: "Klucz API jest nieprawidłowy." }, 500);
      if (e instanceof Anthropic.RateLimitError) return json({ ok: false, error: "Model jest chwilowo przeciążony — spróbuj za chwilę." }, 429);
      if (e instanceof Anthropic.APIError) return json({ ok: false, error: "Błąd modelu (" + (e.status || "?") + ")." }, 502);
      return json({ ok: false, error: "Brak połączenia z modelem." }, 502);
    }
    messages = messages.concat([{ role: "assistant", content: r.content }]);
    if (r.stop_reason === "refusal") return json({ ok: true, messages, text: "Na to nie odpowiem — zapytaj proszę o podróż albo aplikację." });
    const uses = r.content.filter(c => c.type === "tool_use");
    if (r.stop_reason !== "tool_use" || !uses.length) {
      const text = r.content.filter(c => c.type === "text").map(c => c.text).join("\n").trim();
      return json({ ok: true, messages, text: text || "…" });
    }
    const results = [];
    for (const u of uses) if (!CLIENT_TOOLS.has(u.name)) results.push({ type: "tool_result", tool_use_id: u.id, content: await runServerTool(request, u.name, u.input || {}, now) });
    const pending = uses.filter(u => CLIENT_TOOLS.has(u.name)).map(u => ({ id: u.id, name: u.name, input: u.input }));
    if (pending.length) return json({ ok: true, messages, pending, partial: results });
    messages = messages.concat([{ role: "user", content: results }]);
  }
  return json({ ok: true, messages, text: "Za dużo kroków naraz — zapytaj proszę prościej." });
}
