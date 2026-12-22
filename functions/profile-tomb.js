// Usunięcie profilu z serwera (22.12.2026). „Nagrobek” = klucz deleted:<SHA-256 tokenu>, bez tokenu i bez danych, 180 dni.
// Bez niego drugie urządzenie z tym samym tokenem odtworzyłoby profil przy najbliższym zapisie (ratunek po wygaśnięciu, profile-sync.js),
// a zadanie w tle, które wczytało profil chwilę wcześniej (push-tick), zapisałoby go z powrotem.
const TOMB_TTL = 180 * 86400;
export const DEL_STATS_KEY = "stat:profdel";   // {total, days:{RRRR-MM-DD:n}} — sama liczba usunięć (raport /uzycie/)
export async function tombKey(token) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("czyzdaze-del|" + token));
  return "deleted:" + [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}
export async function isDeleted(env, token) { return !!(await env.USER_PROFILES.get(await tombKey(token))); }

// Najpierw nagrobek, potem dane: przerwane usuwanie nie pozwala już na zapis i można je powtórzyć.
export async function deleteProfile(env, token, today) {
  const kv = env.USER_PROFILES, had = await kv.get(token);
  if (!had) return { existed: false };
  await kv.put(await tombKey(token), today, { expirationTtl: TOMB_TTL });
  // stany zadań w tle zapisane pod tokenem (push-tick, remind-tick); profil na końcu — błąd wcześniej = „spróbuj ponownie”
  for (const p of ["pushstate:", "guardstate:", "ttmiss:", "remindsent:"]) await kv.delete(p + token);
  for (const k of ["push:index", "guard:hot", "remind:index"]) {
    let v = null; try { v = JSON.parse((await kv.get(k)) || "null"); } catch (e) {}
    if (Array.isArray(v) && v.includes(token)) await kv.put(k, JSON.stringify(v.filter(t => t !== token)), k === "guard:hot" ? { expirationTtl: 3 * 3600 } : undefined);
    else if (v && !Array.isArray(v) && token in v) { delete v[token]; await kv.put(k, JSON.stringify(v)); }
  }
  await kv.delete(token);
  try {
    const s = JSON.parse((await kv.get(DEL_STATS_KEY)) || "{}") || {}, days = s.days || {};
    days[today] = (days[today] || 0) + 1;
    await kv.put(DEL_STATS_KEY, JSON.stringify({ total: (s.total || 0) + 1, days: Object.fromEntries(Object.entries(days).sort().slice(-400)) }));
  } catch (e) {}
  return { existed: true };
}
