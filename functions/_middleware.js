// 1.12 (TODO 144, zgoda autora): pomiar zapytań do API PKP PLK w podziale na funkcje aplikacji — Workers Analytics Engine
// (powiązanie PLK_STATS, zbiór plk_calls; bez powiązania nic się nie zapisuje). Liczymy każde wyjście do pdp-api.plk-sa.pl
// (z pamięci podręcznej nie wychodzi — nie liczy się), z etykietą: kto pytał (funkcja) i który punkt API PLK.
// Etykieta: nagłówek X-CZ-Src od naszych przebiegów serwerowych (push-tick, strażnik co minutę, przypomnienia), inaczej strona,
// z której przyszło zapytanie (Referer), inaczej akcje/skrypty. Uwaga: etykieta jest „najlepsza możliwa” — przy równoczesnych
// zapytaniach w tej samej instancji może trafić do sąsiedniego (bez AsyncLocalStorage); sumy są dokładne.
let CUR = null, patched = false;
const PAGES = [["/planer", "planer"], ["/train", "bieg-pociagu"], ["/moje-pociagi", "moje-pociagi"], ["/dziennik", "dzienniczek"], ["/utrudnienia", "utrudnienia"], ["/lista", "lista"], ["/pomiary", "pomiary"]];
function featureOf(req, path) {
  const src = req.headers.get("X-CZ-Src");
  if (src) return src.slice(0, 40);
  if (path === "/train") return "bieg-pociagu";
  let ref = "";
  try { ref = new URL(req.headers.get("Referer") || "").pathname; } catch (e) {}
  if (ref) { for (const [p, f] of PAGES) if (ref.startsWith(p)) return f; return ref === "/" || ref === "/index.html" ? "glowna" : "strona-inna"; }
  const ua = req.headers.get("User-Agent") || "";
  if (/node|curl|python|GitHub/i.test(ua)) return "akcje-skrypty";
  return "bez-strony";
}
// TODO 155 (4.12): zgrubna kategoria klienta przy zapytaniach „bez-strony” — skąd serie odmów 429 (bez IP i pełnego User-Agent)
function clientKind(req) {
  const ua = req.headers.get("User-Agent") || "";
  if (/googlebot|google-inspectiontool|adsbot/i.test(ua)) return "google-bot";
  if (/bingbot|yandex|baidu|duckduck|applebot|petal|semrush|ahrefs|mj12|gptbot|claudebot|bytespider|bot|crawl|spider|slurp/i.test(ua)) return "inny-bot";
  if (/PowerShell/i.test(ua)) return "powershell";
  if (/Cloudflare-Workers|workers/i.test(ua) || !ua) return "serwer";
  if (/Mozilla/i.test(ua)) return "przegladarka";
  return "inny";
}
function plkEndpoint(url) {
  try { return new URL(url).pathname.replace(/^\/api\/v1/, "").replace(/\/\d[\w-]*/g, "/:id").slice(0, 60); } catch (e) { return "?"; }
}
function patch() {
  if (patched) return; patched = true;
  const orig = globalThis.fetch;
  // 2.12: zapis PO odpowiedzi z polem blob4 = CF-Cache-Status — odpowiedzi z pamięci podręcznej Cloudflare (HIT) nie trafiają do PLK
  // i nie zużywają limitu (pierwsza doba pomiaru liczyła je razem: 30,5 tys. zamiast ok. 12 tys. wg licznika PLK).
  globalThis.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input && input.url, c = CUR;
    const p = orig.apply(this, arguments);
    if (!(url && url.indexOf("pdp-api.plk-sa.pl") >= 0 && c && c.ds)) return p;
    return p.then(function (res) {
      try { c.ds.writeDataPoint({ blobs: [c.feat, c.ep, plkEndpoint(url), String(res.headers.get("cf-cache-status") || "BRAK").toUpperCase(), String(res.status), c.kind || ""], doubles: [1], indexes: [c.feat] }); } catch (e) {}
      return res;
    });
  };
}
export async function onRequest(context) {
  const ds = context.env && context.env.PLK_STATS;
  if (!ds) return context.next();
  const path = new URL(context.request.url).pathname;
  if (!(path.startsWith("/api/") || path === "/train")) return context.next();
  patch();
  const feat = featureOf(context.request, path);
  CUR = { ds, feat, ep: path, kind: feat === "bez-strony" ? clientKind(context.request) : "" };
  return context.next();
}
