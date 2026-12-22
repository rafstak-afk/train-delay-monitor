// /api/ustawienia — przełączniki działające bez wydawania wersji (TODO 277, 22.12.2026).
// Plik dojscie.json na gałęzi `ustawienia` tego repozytorium: {"mapa": true} = mapka dojścia działa, {"mapa": false} = wyłączona.
// Wymaga tego rozsądek i regulamin serwera tras (może cofnąć zgodę bez uprzedzenia). Zmiana dociera zwykle w kilka minut.
// Gdy pliku nie da się odczytać — mapka działa (awaria GitHuba nie może jej gasić).
const RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/ustawienia/dojscie.json";

export async function onRequestGet() {
  let mapa = true, zrodlo = "domyślne";
  try {
    const r = await fetch(RAW, { cf: { cacheTtl: 60, cacheEverything: true } });
    if (r.ok) { const j = await r.json(); mapa = !(j && j.mapa === false); zrodlo = "plik"; }
  } catch (e) {}
  return new Response(JSON.stringify({ ok: true, mapa, zrodlo }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=60", "X-Robots-Tag": "noindex" } });
}
