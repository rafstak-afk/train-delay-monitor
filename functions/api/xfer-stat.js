// /api/xfer-stat — TODO 144 etap 2 (3.12.2026): na których stacjach użytkownicy przesiadają się z pociągu do pociągu.
// Z tej listy akcja „skomunikowania” (repozytorium notatek) wybiera stacje, z których codziennie zbiera tablice
// z rzeczywistymi godzinami — do statystyk „czy poczeka”.
//   POST {st: ["Chorzów Batory", …], src: "guard" | "search"}  → zapis do Analytics Engine (zbiór plk_calls, blob1 = "xfer")
//   GET  ?days=14&n=40                                         → [{ st, n }] najczęstsze stacje przesiadkowe
// Bez danych osobowych: tylko nazwa stacji PLK (sprawdzana ze słownikiem) i źródło. Bez zapisów KV, bez zapytań PLK.
// Wiersze mają pusty blob4, więc zestawienia zapytań PLK w /api/limit?mode=feat ich nie liczą.
function json(d, s = 200, ttl = 0) {
  return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? "public, max-age=" + ttl : "no-store" } });
}

let namesP = null;
function stationNames(request) {
  if (!namesP) namesP = fetch(new URL("/data/stations-pl.json", request.url).toString(), { cf: { cacheTtl: 86400, cacheEverything: true } })
    .then((r) => r.json()).then((d) => new Set((d.stations || []).map((x) => x[1]))).catch(() => { namesP = null; return null; });
  return namesP;
}

export async function onRequestPost(context) {
  const ds = context.env && context.env.PLK_STATS;
  if (!ds) return json({ ok: false, error: "brak powiązania PLK_STATS" }, 200);
  let body = null;
  try { body = await context.request.json(); } catch (e) { return json({ ok: false }, 400); }
  const src = body && (body.src === "guard" || body.src === "search") ? body.src : "inne";
  const list = Array.isArray(body && body.st) ? body.st.slice(0, 4).map((s) => String(s || "").trim()).filter((s) => s && s.length <= 60) : [];
  if (!list.length) return json({ ok: true, n: 0 });
  const names = await stationNames(context.request);
  let n = 0;
  for (const st of new Set(list)) {
    if (names && !names.has(st)) continue;
    try { ds.writeDataPoint({ blobs: ["xfer", st, src, ""], doubles: [1], indexes: ["xfer"] }); n++; } catch (e) {}
  }
  return json({ ok: true, n });
}

export async function onRequestGet(context) {
  const env = context.env || {};
  if (!env.CF_ACCOUNT_ID || !env.CF_AE_TOKEN) return json({ ok: false, error: "brak CF_ACCOUNT_ID / CF_AE_TOKEN" }, 500);
  const u = new URL(context.request.url);
  const days = Math.max(1, Math.min(60, parseInt(u.searchParams.get("days") || "14", 10) || 14));
  const n = Math.max(1, Math.min(100, parseInt(u.searchParams.get("n") || "40", 10) || 40));
  const sql = `SELECT blob2 AS st, SUM(_sample_interval) AS n FROM plk_calls WHERE blob1 = 'xfer' AND timestamp > NOW() - INTERVAL '${days}' DAY GROUP BY st ORDER BY n DESC LIMIT ${n}`;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, { method: "POST", headers: { Authorization: `Bearer ${env.CF_AE_TOKEN}` }, body: sql });
  const t = await r.text();
  let data;
  try { data = JSON.parse(t).data; } catch (e) { return json({ ok: false, error: r.status + " " + t.slice(0, 200) }, 502); }
  return json({ ok: true, days, stations: (data || []).map((x) => ({ st: x.st, n: Number(x.n) || 0 })) }, 200, 3600);
}
