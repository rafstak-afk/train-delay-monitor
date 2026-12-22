import { isDeleted, deleteProfile } from "../profile-tomb.js";
import GuardCoreMod from "../../guard-core.js";   // TODO 298: do którego dnia serwer ma pilnować przypomnień w podróży
const G = (GuardCoreMod && GuardCoreMod.noteLast) ? GuardCoreMod : globalThis.GuardCore;

const CORS_JSON = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
};

const MAX_PATCH_BYTES = 200000;
const TOKEN_RE = /^[A-Z0-9]{16}$/;

// Profil wygasa sam (Cloudflare KV usuwa klucz po TTL) po tylu sekundach
// BEZ żadnego zapisu. Każdy PUT — czyli każda realna czynność w aplikacji
// (wyszukanie stacji, dodanie pociągu, alarm, obejrzenie biegu) — odświeża
// ten licznik od nowa, więc aktywnie używany profil nigdy nie wygasa.
// Ma to czyścić tokeny porzucone/zapomniane, nie karać rzadkiego użycia.
const PROFILE_TTL_SECONDS = 60 * 60 * 24 * 180; // 180 dni

// Nowy rekord powstaje TYLKO na wyraźne żądanie ("create": true), które
// wysyła przycisk "Utwórz nowy profil" (albo urządzenie odtwarzające profil,
// który wygasł). Zwykły zapis do nieistniejącego tokenu jest odrzucany —
// inaczej literówka w tokenie zakładała po cichu "profil-widmo". Liczbę
// utworzeń z jednego adresu na dobę ograniczamy, żeby nie dało się
// zaśmiecać bazy pustymi rekordami.
const MAX_CREATES_PER_IP_PER_DAY = 5;

// Skrót adresu IP tylko do tego limitu (klucz żyje w KV maks. 2 doby).
async function ipHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const data = new TextEncoder().encode(ip + "|profile-create");
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .slice(0, 12)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

// Porównanie treści profilu niezależne od kolejności kluczy (bez updatedAt).
function stableStringify(v) {
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  if (v && typeof v === "object") {
    return "{" + Object.keys(v).filter(k => k !== "updatedAt" && v[k] !== undefined).sort()
      .map(k => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}
// Co najmniej raz na tydzień zapisujemy mimo braku zmian — każdy zapis
// odnawia 180-dniowy termin ważności profilu (expirationTtl).
const UNCHANGED_REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: CORS_JSON });
}

function normalizeToken(raw) {
  return String(raw || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function isValidToken(token) {
  return TOKEN_RE.test(token);
}


// Pkt 78 (20.11.2026): prosty licznik w pamięci podręcznej Cloudflare (bez zapisów do KV, limit 1000/dobę) —
// chroni przed zalaniem zapisami. Liczy osobno w każdym centrum danych, więc to „hamulec”, nie dokładny licznik.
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
// Autor = token, którego skrót SHA-256 jest w KV „author:hashes” (jak w author-note.js) — samo pole showVersion nie wystarcza.
async function isAuthor(env, token) {
  if (!token) return false;
  let hs = [];
  try { hs = JSON.parse((await env.USER_PROFILES.get("author:hashes")) || "[]"); } catch (e) { hs = []; }
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const h = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
  return Array.isArray(hs) && hs.includes(h);
}
function rlDay() { return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" }); }

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_JSON });
  }

  if (!env.USER_PROFILES) {
    return json({
      ok: false,
      error: "Brak skonfigurowanego magazynu profili (KV binding USER_PROFILES)."
    }, 500);
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const token = normalizeToken(url.searchParams.get("token"));

    if (!isValidToken(token)) {
      return json({ ok: false, error: "Nieprawidłowy token" }, 400);
    }

    const raw = await env.USER_PROFILES.get(token);

    return json({
      ok: true,
      data: raw ? JSON.parse(raw) : null
    });
  }

  if (request.method === "PUT" || request.method === "POST") {
    // POST obsługujemy tak samo jak PUT — potrzebny dla navigator.sendBeacon()
    // (profile-sync.js: pushBeacon), który zawsze wysyła POST i nie umie PUT.
    // sendBeacon dostarcza zapis nawet gdy strona w międzyczasie się zamyka —
    // zwykły fetch() w takiej chwili bywa po cichu przerywany przez przeglądarkę.
    let body;

    try {
      body = await request.json();
    } catch (e) {
      return json({ ok: false, error: "Nieprawidłowe dane JSON" }, 400);
    }

    const token = normalizeToken(body?.token);

    if (!isValidToken(token)) {
      return json({ ok: false, error: "Nieprawidłowy token" }, 400);
    }
    // pkt 78 (20.11): odczyt POST-em {action:"get"} — token w treści zamiast w adresie (GET ?token= zostaje dla starszych kart)
    if (body?.action === "get") {
      const raw = await env.USER_PROFILES.get(token);
      // usunięty na innym urządzeniu → telefon odpina się sam (profile-sync.js)
      if (!raw && await isDeleted(env, token)) return json({ ok: true, data: null, deleted: true });
      return json({ ok: true, data: raw ? JSON.parse(raw) : null });
    }
    // Wcześni testerzy (14.12): flagę „tester” nadaje/zdejmuje tylko profil autora (showVersion ustawione ręcznie w KV).
    if (body?.action === "setTester") {
      if (!(await isAuthor(env, token))) return json({ ok: false, error: "Tylko profil autora" }, 403);
      const target = normalizeToken(body?.target);
      if (!isValidToken(target)) return json({ ok: false, error: "Nieprawidłowy token testera" }, 400);
      const raw = await env.USER_PROFILES.get(target);
      if (!raw) return json({ ok: false, code: "no_profile", error: "Nie ma takiego profilu." }, 404);
      const prof = JSON.parse(raw), on = body?.on !== false;
      if (on) prof.tester = true; else delete prof.tester;
      prof.updatedAt = new Date().toISOString();
      await env.USER_PROFILES.put(target, JSON.stringify(prof));
      return json({ ok: true, tester: on });
    }
    if (!(await rateOk(request, "p:" + token + ":" + rlDay(), 300, 86400))) {
      return json({ ok: false, code: "rate", error: "Za dużo zapisów profilu dziś — spróbuj jutro." }, 429);
    }

    // 🗑️ Usunięcie całego profilu (profil/): wymaga confirm, żeby nie wywołała go pomyłka w zapytaniu.
    if (body?.action === "delete") {
      if (body?.confirm !== true) return json({ ok: false, error: "Brak potwierdzenia" }, 400);
      if (await isAuthor(env, token)) return json({ ok: false, code: "author", error: "Profil autora usuwa się ręcznie w KV." }, 403);
      try { return json({ ok: true, ...(await deleteProfile(env, token, rlDay())) }); }
      catch (e) { return json({ ok: false, code: "delete_failed", error: "Nie udało się usunąć profilu — spróbuj ponownie." }, 500); }
    }

    const patch = body?.patch;
    // Flag uprawnień nie da się ustawić zwykłym zapisem profilu: showVersion (tryb autora) tylko ręcznie w KV,
    // tester tylko przez setTester z profilu autora. (14.12: zamknięty ukryty adres ?wersja=1.)
    if (patch && typeof patch === "object") { delete patch.showVersion; delete patch.tester; }

    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      return json({ ok: false, error: "Brak danych do zapisania (patch)" }, 400);
    }

    const patchJson = JSON.stringify(patch);

    if (patchJson.length > MAX_PATCH_BYTES) {
      return json({ ok: false, error: "Za duże dane (limit 200KB)" }, 413);
    }

    const existingRaw = await env.USER_PROFILES.get(token);

    if (await isDeleted(env, token)) {
      if (existingRaw) await env.USER_PROFILES.delete(token);   // zdążył wrócić z równoległego zapisu
      return json({ ok: false, code: "deleted", error: "Ten profil został usunięty." }, 410);
    }

    if (!existingRaw) {
      if (body?.create !== true) {
        return json({
          ok: false,
          code: "no_profile",
          error: "Nie ma takiego profilu."
        }, 404);
      }

      const day = new Date().toISOString().slice(0, 10);
      const limitKey = "profilecreate:" + (await ipHash(request)) + ":" + day;
      const used = parseInt((await env.USER_PROFILES.get(limitKey)) || "0", 10) || 0;

      if (used >= MAX_CREATES_PER_IP_PER_DAY) {
        return json({
          ok: false,
          code: "create_limit",
          error: "Dziś utworzono już zbyt wiele profili z tego adresu."
        }, 429);
      }

      await env.USER_PROFILES.put(limitKey, String(used + 1), { expirationTtl: 172800 });
    }

    const existing = existingRaw ? JSON.parse(existingRaw) : {};
    const nowIso = new Date().toISOString();

    const merged = {
      ...existing,
      ...patch,
      // createdAt ustawiamy raz, przy pierwszym zapisie, i już nie ruszamy —
      // pozwala to policzyć "ile nowych profili" bez osobnego licznika.
      // Profile założone PRZED tą zmianą go nie mają (nie znamy ich daty).
      createdAt: existing.createdAt || nowIso,
      updatedAt: nowIso
    };

    // Nic się nie zmieniło (ta sama lista wysłana ponownie po synchronizacji,
    // to samo ustawienie) — nie zużywamy zapisu KV (darmowy limit: 1000/dobę).
    if (existingRaw && stableStringify(existing) === stableStringify(merged) &&
        Date.now() - (Date.parse(existing.updatedAt || "") || 0) < UNCHANGED_REFRESH_MS) {
      return json({ ok: true, data: existing, unchanged: true });
    }

    await env.USER_PROFILES.put(token, JSON.stringify(merged), {
      expirationTtl: PROFILE_TTL_SECONDS,
      // Metadane KV pozwalają policzyć statystyki (functions/api/stats.js)
      // samym listowaniem kluczy, bez odczytywania zawartości każdego profilu.
      metadata: { createdAt: merged.createdAt, updatedAt: merged.updatedAt }
    });

    // Przypomnienia o wyjściu: indeks profili, które je mają (remind-tick co minutę czyta tylko te profile).
    // Zapis indeksu wyłącznie gdy zmienia się data ostatniego przypomnienia profilu.
    // TODO 298: także przypomnienia w podróży; „co podróż” zależy od listy pilnowanych i planu, więc liczymy też przy ich zmianie.
    const hasNotes = Array.isArray(merged.tripNotes) && merged.tripNotes.length;
    if (patch.guardReminders !== undefined || patch.tripNotes !== undefined ||
        (hasNotes && ["guardedConnections", "plannedTrips", "guardSettings", "guardPlanOff"].some(k => patch[k] !== undefined))) {
      try { await updateRemindIndex(env, token, merged.guardReminders, hasNotes ? G.noteLast(merged.tripNotes, G.connectionsOf(merged)) : ""); } catch (e) {}
    }

    return json({ ok: true, data: merged });
  }

  return json({ ok: false, error: "Niedozwolona metoda" }, 405);
}

const REMIND_INDEX_KEY = "remind:index";
async function updateRemindIndex(env, token, rem, noteLast) {
  let last = noteLast || "";
  if (rem && typeof rem === "object") for (const k of Object.keys(rem)) { const r = rem[k]; if (r && r.on && typeof r.date === "string" && r.date > last) last = r.date; }
  let idx = {};
  try { idx = JSON.parse((await env.USER_PROFILES.get(REMIND_INDEX_KEY)) || "{}") || {}; } catch (e) { idx = {}; }
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
  const next = {};
  for (const k of Object.keys(idx)) if (k !== token && idx[k] >= today) next[k] = idx[k];
  if (last && last >= today) next[token] = last;
  if (JSON.stringify(next) !== JSON.stringify(idx)) await env.USER_PROFILES.put(REMIND_INDEX_KEY, JSON.stringify(next));
}
