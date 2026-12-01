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
function plkEndpoint(url) {
  try { return new URL(url).pathname.replace(/^\/api\/v1/, "").replace(/\/\d[\w-]*/g, "/:id").slice(0, 60); } catch (e) { return "?"; }
}
function patch() {
  if (patched) return; patched = true;
  const orig = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    try {
      const url = typeof input === "string" ? input : input && input.url;
      if (url && url.indexOf("pdp-api.plk-sa.pl") >= 0 && CUR && CUR.ds) CUR.ds.writeDataPoint({ blobs: [CUR.feat, CUR.ep, plkEndpoint(url)], doubles: [1], indexes: [CUR.feat] });
    } catch (e) {}
    return orig.apply(this, arguments);
  };
}
export async function onRequest(context) {
  const ds = context.env && context.env.PLK_STATS;
  if (!ds) return context.next();
  const path = new URL(context.request.url).pathname;
  if (!(path.startsWith("/api/") || path === "/train")) return context.next();
  patch();
  CUR = { ds, feat: featureOf(context.request, path), ep: path };
  return context.next();
}
