// /api/usage — TODO 107 (3.12): anonimowe, zbiorcze liczniki użycia (paczki z telefonu przy wyjściu ze strony, najwyżej co 10 min, usage.js).
//   POST {d:"RRRR-MM-DD", m:{lang,pwa,prof,notif,a}, c:{"view.board":3,…}, dev:true} → Analytics Engine (zbiór plk_calls,
//        blob1 = "use", blob2 = licznik, blob3 = dzień, blob4 = "" — żeby zestawienia zapytań PLK ich nie liczyły)
//   GET  ?days=7[&autor=1] albo ?dzien=dzis|wczoraj[&autor=1] → zestawienie: telefony na dzień, liczniki razem, język/PWA/profil/powiadomienia (z wierszy "_dev")
// 7.12 (v8.70): jeden zapis na paczkę (blob2 = "_pkg", blob10 = liczniki jako JSON, double1 = 1, gdy telefon liczony pierwszy raz
// tego dnia) z losowym kluczem indeksu. Wcześniej każdy licznik był osobnym zapisem pod wspólnym kluczem „use” i Cloudflare je
// próbkował (z 15 próbnych zostało 5, pomnożone przez 3) — wyniki sprzed 7.12 są więc tylko orientacyjne.
// Bez danych osobowych: żadnego tokenu, IP ani godziny z telefonu; nazwy liczników sprawdzane wzorcem. Bez zapisów KV.
import { DEL_STATS_KEY } from "../profile-tomb.js";
function json(d, s = 200, ttl = 0) {
  return new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": ttl ? "public, max-age=" + ttl : "no-store" } });
}
const KEY_RE = /^(view|tab|act)\.[A-Za-z0-9_]{1,30}$/;
const pick = (v, ok, def) => (ok.includes(v) ? v : def);
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw" }).format(new Date());

export async function onRequestPost(context) {
  const ds = context.env && context.env.PLK_STATS;
  if (!ds) return json({ ok: false, error: "brak powiązania PLK_STATS" }, 200);
  let b = null;
  try { b = JSON.parse(await context.request.text()); } catch (e) { return json({ ok: false }, 400); }
  const d = String((b && b.d) || "");
  const t = today(), min = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > t || d < min) return json({ ok: true, n: 0 });
  const m = (b && b.m) || {};
  const meta = [pick(String(m.lang || ""), ["pl", "en", "de", "cs", "uk", "es"], "inny"), pick(m.pwa, ["tak", "nie"], "?"), pick(m.prof, ["tak", "nie"], "?"), pick(m.notif, ["tak", "nie", "na"], "?"), m.a === "1" ? "autor" : ""];
  let n = 0;
  const out = {};
  const c = (b && b.c) || {};
  for (const k of Object.keys(c).slice(0, 20)) {
    const v = Math.floor(Number(c[k]));
    if (KEY_RE.test(k) && v > 0) { out[k] = Math.min(v, 500); n++; }
  }
  // losowy klucz tej jednej paczki — nie jest numerem telefonu ani osoby
  if (n || b.dev) try { ds.writeDataPoint({ blobs: ["use", "_pkg", d, ""].concat(meta, JSON.stringify(out)), doubles: [b.dev ? 1 : 0], indexes: ["u" + crypto.randomUUID().slice(0, 20)] }); } catch (e) { n = 0; }
  return json({ ok: true, n });
}

export async function onRequestGet(context) {
  const env = context.env || {};
  if (!env.CF_ACCOUNT_ID || !env.CF_AE_TOKEN) return json({ ok: false, error: "brak CF_ACCOUNT_ID / CF_AE_TOKEN" }, 500);
  const u = new URL(context.request.url);
  const days = Math.max(1, Math.min(60, parseInt(u.searchParams.get("days") || "7", 10) || 7));
  const who = u.searchParams.get("autor") === "1" ? "" : " AND blob9 != 'autor'";
  // jeden dzień: wg dnia użycia; paczki z wczoraj mogą dojść dopiero dziś
  const dz = u.searchParams.get("dzien"), one = dz === "dzis" ? today() : dz === "wczoraj" ? new Date(Date.parse(today() + "T12:00:00Z") - 864e5).toISOString().slice(0, 10) : "";
  const W = `WHERE blob1 = 'use' AND timestamp > NOW() - INTERVAL '${one ? 3 : days + 1}' DAY${one ? ` AND blob3 = '${one}'` : ""}${who}`;
  const q = async (sql) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, { method: "POST", headers: { Authorization: `Bearer ${env.CF_AE_TOKEN}` }, body: sql });
    const t = await r.text();
    try { return (JSON.parse(t).data || []).map((x) => { for (const k in x) if (k === "n") x[k] = Number(x[k]) || 0; return x; }); } catch (e) { return { error: r.status + " " + t.slice(0, 200) }; }
  };
  const S = "SUM(_sample_interval * double1) AS n";
  const [perDay, keys, lang, pwa, prof, notif, pkgs] = await Promise.all([
    q(`SELECT blob3 AS dzien, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY dzien ORDER BY dzien`),
    q(`SELECT blob2 AS licznik, ${S} FROM plk_calls ${W} AND blob2 != '_dev' AND blob2 != '_pkg' GROUP BY licznik ORDER BY n DESC LIMIT 100`),
    q(`SELECT blob5 AS jezyk, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY jezyk ORDER BY n DESC`),
    q(`SELECT blob6 AS pwa, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY pwa ORDER BY n DESC`),
    q(`SELECT blob7 AS profil, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY profil ORDER BY n DESC`),
    q(`SELECT blob8 AS powiadomienia, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY powiadomienia ORDER BY n DESC`),
    q(`SELECT blob3 AS dzien, blob5 AS jezyk, blob6 AS pwa, blob7 AS profil, blob8 AS powiadomienia, blob10 AS c, double1 AS dev, _sample_interval AS w FROM plk_calls ${W} AND blob2 = '_pkg' LIMIT 10000`)
  ]);
  // paczki od 7.12 dodane do starszych zestawień
  const TEST = /^(act[.](test108b?|t[0-9]|q[0-9]+)|(view|tab)[.]q[0-9]+)$/;   // próby z 7.12
  const add = (list, f, v, n) => { if (!Array.isArray(list) || !(n > 0)) return; const x = list.find((r) => r[f] === v); if (x) x.n += n; else list.push({ [f]: v, n }); };
  for (const p of Array.isArray(pkgs) ? pkgs : []) {
    const w = Number(p.w) || 1, dv = (Number(p.dev) || 0) * w;
    add(perDay, "dzien", p.dzien, dv); add(lang, "jezyk", p.jezyk, dv); add(pwa, "pwa", p.pwa, dv); add(prof, "profil", p.profil, dv); add(notif, "powiadomienia", p.powiadomienia, dv);
    let c = {}; try { c = JSON.parse(p.c) || {}; } catch (e) {}
    for (const k of Object.keys(c)) add(keys, "licznik", k, Number(c[k]) * w);
  }
  if (Array.isArray(keys)) { for (let i = keys.length - 1; i >= 0; i--) if (TEST.test(keys[i].licznik)) keys.splice(i, 1); keys.sort((a, b) => b.n - a.n); }
  if (Array.isArray(perDay)) perDay.sort((a, b) => (a.dzien < b.dzien ? -1 : 1));
  for (const l of [lang, pwa, prof, notif]) if (Array.isArray(l)) l.sort((a, b) => b.n - a.n);
  // 🗑️ usunięte profile — dokładna liczba z serwera (KV), niezależna od wyłączonych statystyk w telefonie
  let del = null;
  try {
    const s = JSON.parse((await env.USER_PROFILES.get(DEL_STATS_KEY)) || "{}") || {}, from = new Date(Date.parse(today() + "T12:00:00Z") - (days - 1) * 864e5).toISOString().slice(0, 10);
    const list = Object.entries(s.days || {}).filter(([d]) => (one ? d === one : d >= from)).sort().map(([dzien, n]) => ({ dzien, n }));
    del = { odPoczatku: s.total || 0, okres: list.reduce((a, x) => a + x.n, 0), dni: list };
  } catch (e) {}
  return json({ ok: true, usunieteProfile: del, dni: one ? 1 : days, dzien: one || undefined, bezAutora: !!who, uwaga: "telefony = paczki dzienne (1 telefon = 1 na dzień); liczniki = suma z tych dni; dzień = dzień użycia; od 7.12 paczki przychodzą tego samego dnia (telefon liczony raz dziennie)", paczekOd7grudnia: Array.isArray(pkgs) ? pkgs.length : pkgs, telefonyNaDzien: perDay, liczniki: keys, jezyk: lang, pwa, profil: prof, powiadomienia: notif }, 200, one ? 120 : 600);
}
