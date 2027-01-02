// /api/gzm-data/<plik> — dane „Przesiadki GZM” z gałęzi `gzm-data` (budowane
// codziennie przez GitHub Action, patrz .github/workflows/gzm-data.yml).
// Repozytorium jest publiczne, więc czytamy surowe pliki z GitHuba i trzymamy
// je w pamięci podręcznej Cloudflare (10 min), żeby nie pytać GitHuba przy
// każdym otwarciu zakładki. Dozwolone tylko konkretne pliki.
const RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/gzm-data/";
// 14.12 (TODO 222): Niemcy — de/ na osobnej gałęzi de-data (budowana raz w tygodniu, .github/workflows/de-data.yml)
const RAW_DE = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/de-data/";
// 16.12 (TODO 267): kolejne miasta — ryb/ cze/ wro/ opo/ bie/ chr/ olk/ na osobnej gałęzi miasta-data (.github/workflows/miasta-data.yml)
const RAW_M = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/miasta-data/", MIASTO = /^(ryb|cze|wro|opo|bie|chr|olk)\//;
const ALLOWED = /^((ryb|cze|wro|opo|bie|chr|olk)\/((index|feeders|egress|stop-names)\.json|stations\/\d{1,7}(-arr|-walk)?\.json|stopwalk\/\2\.json|network\/\d{4}-\d{2}-\d{2}\.json|shapes\/[A-Za-z0-9_-]{1,16}\.json)|(?:krk|mlp)\/shapes\/[A-Za-z0-9_-]{1,16}\.json|de\/index\.json|de\/network\/\d{4}-\d{2}-\d{2}\.json|zg\/index\.json|zg\/network\/\d{4}-\d{2}-\d{2}\.json|(?:krk|mlp)\/(index|feeders|egress|stop-names)\.json|(?:krk|mlp)\/stations\/\d{1,7}(-arr|-walk)?\.json|(?:krk|mlp)\/stopwalk\/krk\.json|(?:krk|mlp)\/network\/\d{4}-\d{2}-\d{2}\.json|index\.json|feeders\.json|egress\.json|raport\.json|zmiany\.json|raport.html|stop-names.json|stations\/\d{1,7}(-arr|-walk)?\.json|stopwalk\/\d{7}\.json|network\/\d{4}-\d{2}-\d{2}\.json|watch\/\d{4}-\d{2}-\d{2}\.json|km\/[A-Z0-9-]{1,12}\.json|shapes\/[A-Za-z0-9_-]{1,16}\.json)$/;   // -walk / stopwalk: mapki 🗺️ (TODO 20) — wcześniej odrzucane (przegląd 20.11)
const TYPES = { json: "application/json; charset=utf-8", html: "text/html; charset=utf-8" };

export async function onRequestGet(context) {
  const parts = context.params.path;
  const file = Array.isArray(parts) ? parts.join("/") : String(parts || "");
  if (!ALLOWED.test(file)) return new Response(JSON.stringify({ ok: false, error: "nieznany plik" }), { status: 404, headers: { "Content-Type": TYPES.json } });
  try {
    const res = await fetch((file.startsWith("de/") ? RAW_DE : MIASTO.test(file) ? RAW_M : RAW) + file, { cf: { cacheTtl: 600, cacheEverything: true } });
    if (res.status === 404) return new Response(JSON.stringify({ ok: false, error: "brak danych", file }), { status: 404, headers: { "Content-Type": TYPES.json, "Cache-Control": "public, max-age=60" } });
    if (!res.ok) return new Response(JSON.stringify({ ok: false, error: "GitHub HTTP " + res.status }), { status: 502, headers: { "Content-Type": TYPES.json } });
    const ext = file.split(".").pop();
    return new Response(res.body, { status: 200, headers: { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": "public, max-age=300", "X-Robots-Tag": "noindex" } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e && e.message || e) }), { status: 502, headers: { "Content-Type": TYPES.json } });
  }
}
