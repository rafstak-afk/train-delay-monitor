// /api/usage — TODO 107 (3.12): anonimowe, zbiorcze liczniki użycia (paczki z telefonu przy wyjściu ze strony, najwyżej co 10 min, usage.js).
//   POST {d:"RRRR-MM-DD", m:{lang,pwa,prof,notif,a}, c:{"view.board":3,…}, dev:true} → Analytics Engine (zbiór plk_calls,
//        blob1 = "use", blob2 = licznik, blob3 = dzień, blob4 = "" — żeby zestawienia zapytań PLK ich nie liczyły)
//   GET  ?days=7[&autor=1] → zestawienie: telefony na dzień, liczniki razem, język/PWA/profil/powiadomienia (z wierszy "_dev")
// Bez danych osobowych: żadnego tokenu, IP ani godziny z telefonu; nazwy liczników sprawdzane wzorcem. Bez zapisów KV.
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
  const w = (k, v) => { try { ds.writeDataPoint({ blobs: ["use", k, d, ""].concat(meta), doubles: [v], indexes: ["use"] }); n++; } catch (e) {} };
  if (b.dev) w("_dev", 1);
  const c = (b && b.c) || {};
  for (const k of Object.keys(c).slice(0, 20)) {
    const v = Math.floor(Number(c[k]));
    if (KEY_RE.test(k) && v > 0) w(k, Math.min(v, 500));
  }
  return json({ ok: true, n });
}

export async function onRequestGet(context) {
  const env = context.env || {};
  if (!env.CF_ACCOUNT_ID || !env.CF_AE_TOKEN) return json({ ok: false, error: "brak CF_ACCOUNT_ID / CF_AE_TOKEN" }, 500);
  const u = new URL(context.request.url);
  const days = Math.max(1, Math.min(60, parseInt(u.searchParams.get("days") || "7", 10) || 7));
  const who = u.searchParams.get("autor") === "1" ? "" : " AND blob9 != 'autor'";
  const W = `WHERE blob1 = 'use' AND timestamp > NOW() - INTERVAL '${days + 1}' DAY${who}`;
  const q = async (sql) => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, { method: "POST", headers: { Authorization: `Bearer ${env.CF_AE_TOKEN}` }, body: sql });
    const t = await r.text();
    try { return (JSON.parse(t).data || []).map((x) => { for (const k in x) if (k === "n") x[k] = Number(x[k]) || 0; return x; }); } catch (e) { return { error: r.status + " " + t.slice(0, 200) }; }
  };
  const S = "SUM(_sample_interval * double1) AS n";
  const [perDay, keys, lang, pwa, prof, notif] = await Promise.all([
    q(`SELECT blob3 AS dzien, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY dzien ORDER BY dzien`),
    q(`SELECT blob2 AS licznik, ${S} FROM plk_calls ${W} AND blob2 != '_dev' GROUP BY licznik ORDER BY n DESC LIMIT 100`),
    q(`SELECT blob5 AS jezyk, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY jezyk ORDER BY n DESC`),
    q(`SELECT blob6 AS pwa, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY pwa ORDER BY n DESC`),
    q(`SELECT blob7 AS profil, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY profil ORDER BY n DESC`),
    q(`SELECT blob8 AS powiadomienia, ${S} FROM plk_calls ${W} AND blob2 = '_dev' GROUP BY powiadomienia ORDER BY n DESC`)
  ]);
  return json({ ok: true, dni: days, bezAutora: !!who, uwaga: "telefony = paczki dzienne (1 telefon = 1 na dzień); liczniki = suma z tych dni; dzień = dzień użycia; od 7.12 paczki przychodzą tego samego dnia (telefon liczony raz dziennie)", telefonyNaDzien: perDay, liczniki: keys, jezyk: lang, pwa, profil: prof, powiadomienia: notif }, 200, 600);
}
