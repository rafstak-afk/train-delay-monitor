// TODO 272: przyczyna opóźnienia wg Kolei Śląskich (obok przyczyny PLK). GET /api/ks-cause?train=40603
// Zwykły HTML strony „Utrudnienia bieżące” i jednego komunikatu (pamięć brzegowa 5 min), bez zapytań do PLK.
const KS_URL = "https://www.kolejeslaskie.pl/utrudnienia/utrudnienia-biezace/";
const get = async (url) => {
  const r = await fetch(url, { headers: { Accept: "text/html" }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: 300, cacheEverything: true } });
  if (!r.ok) throw new Error("KS HTTP " + r.status);
  return r.text();
};
const text = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&#8211;|&ndash;/g, "–").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();

export function findNotice(html, train) {
  const re = /<a[^>]+href="(https:\/\/www\.kolejeslaskie\.pl\/utrudnienie\/[^"#?]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const want = new RegExp("(?:nr\\.?|Pociąg)\\s*" + train + "(?!\\d)", "i");
  let m;
  while ((m = re.exec(html))) if (want.test(text(m[2]))) return m[1];
  return null;
}
export function findCause(html) {
  const i = html.indexOf("<h1");
  const m = /\bz powodu\s+([^.<]{3,160})/i.exec(text(i >= 0 ? html.slice(i, i + 6000) : html));
  return m ? m[1].trim() : null;
}

export async function onRequestGet({ request }) {
  const train = new URL(request.url).searchParams.get("train") || "";
  const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=120" } });
  if (!/^\d{4,6}$/.test(train)) return json({ ok: false }, 400);
  try {
    const url = findNotice(await get(KS_URL), train);
    if (!url) return json({ ok: true, cause: null });
    return json({ ok: true, cause: findCause(await get(url)), url });
  } catch (e) { return json({ ok: false }, 502); }
}
