// „💡 Zaproponuj funkcję” (TODO 389) — anonimowe zgłoszenie z /zaproponuj/. Nic nie jest publikowane: wpis leży w KV
// pod kluczem suggest:<czas>:<los> przez 90 dni i czyta go autor. Bez tokenu, IP i danych o telefonie.
// Limit przeciw spamowi: MAX_DAY zgłoszeń na dobę dla wszystkich (KV ma 1000 zapisów dziennie, wspólnych z profilami).
const MAX_IMG = 3, MAX_IMG_CHARS = 600000, MAX_BODY = 2000000;   // do 3 zrzutów, zmniejszonych w telefonie (JPEG)
const MAX_TEXT = 700, MIN_TEXT = 10, MAX_DAY = 20, TTL = 90 * 86400;
function json(d, s = 200) { return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }); }

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "origin" }, 403);
  let body = null;
  try { const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ ok: false, error: "big" }, 413);
    body = JSON.parse(raw); } catch (e) { return json({ ok: false, error: "format" }, 400); }
  if (body && body.www) return json({ ok: true });   // pole-pułapka: wypełniają je tylko automaty
  const text = String((body && body.text) || "").trim().slice(0, MAX_TEXT);
  if (text.length < MIN_TEXT) return json({ ok: false, error: "short" }, 400);
  const images = Array.isArray(body.images) ? body.images : [];
  if (images.length > MAX_IMG || !images.every(x => typeof x === "string" && x.length <= MAX_IMG_CHARS && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x))) return json({ ok: false, error: "big" }, 413);
  const at = new Date().toISOString(), countKey = "suggestcount:" + at.slice(0, 10);
  const n = Number(await env.USER_PROFILES.get(countKey)) || 0;
  if (n >= MAX_DAY) return json({ ok: false, error: "limit" }, 429);
  await env.USER_PROFILES.put(countKey, String(n + 1), { expirationTtl: 2 * 86400 });
  await env.USER_PROFILES.put("suggest:" + at + ":" + Math.random().toString(36).slice(2, 8), JSON.stringify({ at, text, images }), { expirationTtl: TTL });
  return json({ ok: true });
}
