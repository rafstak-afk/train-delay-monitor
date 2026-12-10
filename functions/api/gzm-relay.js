// /api/gzm-relay — zapasowa droga do portalu Otwarte Dane GZM dla akcji GitHuba „gzm-data”.
// 10.12.2026: portal ZTM przestał odpowiadać serwerom GitHuba (połączenie bez odpowiedzi),
// a z innych sieci działa. Akcja pyta wtedy portal przez ten adres (Cloudflare).
// Tylko dla naszej akcji: wymaga tokenu OIDC wydanego przez GitHub dla repozytorium
// rafstak-afk/train-delay-monitor (bez haseł do przechowywania), i tylko pod adresy
// portalu z rozkładami (API pakietu i pliki .zip).
//   GET /api/gzm-relay?u=<adres na otwartedane.metropoliagzm.pl>   (nagłówek Authorization: Bearer <token OIDC>)
const ISS = "https://token.actions.githubusercontent.com";
const AUD = "czyzdaze-gzm-relay";
const REPO = "rafstak-afk/train-delay-monitor";
const ALLOWED = /^https:\/\/otwartedane\.metropoliagzm\.pl\/(api\/3\/action\/package_show\?id=[0-9a-f-]{36}|dataset\/[0-9a-f-]{36}\/resource\/[0-9a-f-]{36}\/download\/[A-Za-z0-9._-]+\.zip)$/;
const UA = "czy-zdaze-gtfs/1.0 (+https://czyzdaze.pl)";

function b64u(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
function txt(msg, status) { return new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } }); }

let jwksCache = null, jwksAt = 0;
async function jwks() {
  if (jwksCache && Date.now() - jwksAt < 3600e3) return jwksCache;
  const r = await fetch(ISS + "/.well-known/jwks", { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error("jwks " + r.status);
  jwksCache = (await r.json()).keys || []; jwksAt = Date.now();
  return jwksCache;
}
async function verify(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return "zły token";
  let head, claims;
  try { head = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); claims = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch (e) { return "zły token"; }
  if (head.alg !== "RS256") return "zły algorytm";
  const jwk = (await jwks()).find(k => k.kid === head.kid);
  if (!jwk) return "nieznany klucz";
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return "zły podpis";
  const now = Date.now() / 1000;
  if (claims.iss !== ISS) return "zły wystawca";
  if (claims.aud !== AUD && !(Array.isArray(claims.aud) && claims.aud.includes(AUD))) return "zły odbiorca";
  if (claims.repository !== REPO) return "inne repozytorium";
  if (!(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return "token wygasł";
  return "";
}

export async function onRequestGet({ request }) {
  const u = new URL(request.url).searchParams.get("u") || "";
  if (!ALLOWED.test(u)) return txt("Niedozwolony adres", 400);
  const auth = request.headers.get("Authorization") || "";
  let why;
  try { why = await verify(auth.replace(/^Bearer\s+/i, "")); } catch (e) { return txt("Weryfikacja niedostępna: " + (e.message || e), 503); }
  if (why) return txt("Brak dostępu: " + why, 403);
  const r = await fetch(u, { headers: { "User-Agent": UA } });
  const h = new Headers({ "Cache-Control": "no-store" });
  ["Content-Type", "Content-Length", "Last-Modified", "ETag"].forEach(n => { const v = r.headers.get(n); if (v) h.set(n, v); });
  return new Response(r.body, { status: r.status, headers: h });
}
