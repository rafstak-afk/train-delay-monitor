// Test usuwania profilu z serwera na atrapie KV:  node scripts/profile-delete-test.mjs
const P = await import(new URL("../functions/api/profile.js", import.meta.url));
const S = await import(new URL("../functions/api/push-subscribe.js", import.meta.url));
const U = await import(new URL("../functions/api/usage.js", import.meta.url));
const { DEL_STATS_KEY } = await import(new URL("../functions/profile-tomb.js", import.meta.url));
let bad = 0; const ok = (c, l, x) => { console.log((c ? "OK  " : "BŁĄD ") + l, c ? "" : JSON.stringify(x)); if (!c) bad++; };
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
globalThis.fetch = async () => new Response('{"data":[]}');
const A = "AAAABBBBCCCCDDDD", B = "EEEEFFFFGGGGHHHH", AU = "AUTHORAUTHOR1234";
const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(AU)))].map(b => b.toString(16).padStart(2, "0")).join("");
const kv = new Map(); let failDel = "";
const env = { CF_ACCOUNT_ID: "x", CF_AE_TOKEN: "x", USER_PROFILES: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async k => { if (k === failDel) throw new Error("kv"); kv.delete(k); } } };
const call = async (body, mod = P, method = "POST") => { const r = await mod.onRequest({ env, request: new Request("https://x/api/profile", { method, body: JSON.stringify(body) }) }); return { s: r.status, ...(await r.json()) }; };
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
for (const t of [A, B, AU]) kv.set(t, JSON.stringify({ trains: [1], createdAt: "2026-01-01", updatedAt: "2026-01-01" }));
for (const p of ["pushstate:", "guardstate:", "ttmiss:", "remindsent:"]) { kv.set(p + A, "{}"); kv.set(p + B, "{}"); }
kv.set("push:index", JSON.stringify([A, B])); kv.set("guard:hot", JSON.stringify([A])); kv.set("remind:index", JSON.stringify({ [A]: today, [B]: today }));
kv.set("author:hashes", JSON.stringify([hash]));

let r = await call({ action: "delete", token: A }); ok(r.s === 400 && kv.has(A), "bez potwierdzenia nic nie usuwa", r);
r = await call({ action: "delete", token: AU, confirm: true }); ok(r.s === 403 && kv.has(AU), "profil autora chroniony", r);
failDel = A; r = await call({ action: "delete", token: A, confirm: true }); ok(r.s === 500, "awaria bazy = błąd, nie „usunięto”", r); failDel = "";
r = await call({ action: "delete", token: A, confirm: true }); ok(r.s === 200 && r.existed, "ponowna próba kończy usuwanie (i liczy je raz)", r);
ok(![...kv].some(([k, v]) => k.includes(A) || String(v).includes(A)), "w bazie nie ma śladu tokenu", [...kv]);
ok(kv.has(B) && kv.has("pushstate:" + B) && kv.get("push:index").includes(B) && kv.get("remind:index").includes(B), "inny profil nietknięty");
r = await call({ action: "get", token: A }); ok(r.data === null && r.deleted === true, "odczyt: usunięty", r);
r = await call({ action: "get", token: "ZZZZZZZZZZZZZZZZ" }); ok(r.data === null && !r.deleted, "nieznany token to nie „usunięty”", r);
r = await call({ token: A, patch: { trains: [2] }, create: true }, P, "PUT"); ok(r.s === 410 && r.code === "deleted" && !kv.has(A), "drugie urządzenie nie odtworzy profilu", r);
kv.set(A, "{}"); r = await call({ token: A, patch: { x: 1 } }, P, "PUT"); ok(r.s === 410 && !kv.has(A), "profil przywrócony równoległym zapisem znika", r);
r = await call({ token: A, subscription: { endpoint: "https://p.example/1", keys: { p256dh: "a", auth: "b" } } }, S); ok(r.s === 404 && !kv.has(A), "powiadomień nie da się podpiąć", r);
r = await call({ action: "delete", token: A, confirm: true }); ok(r.s === 200 && !r.existed, "powtórka nieszkodliwa", r);
r = await call({ token: B, patch: { trains: [3] } }, P, "PUT"); ok(r.s === 200, "zwykły zapis działa", r);
await call({ action: "delete", token: B, confirm: true });
const st = JSON.parse(kv.get(DEL_STATS_KEY));
const rep = async q => (await (await U.onRequestGet({ env, request: new Request("https://x/api/usage?" + q) })).json()).usunieteProfile;
let u = await rep("dzien=dzis"); ok(u.okres === st.total && u.odPoczatku === st.total && st.days[today] === st.total && st.total === 2, "raport: 2 usunięcia, powtórka nie liczona", { u, st });
u = await rep("dzien=wczoraj"); ok(u.okres === 0 && u.odPoczatku === 2, "raport: wczoraj 0", u);
console.log(bad ? bad + " błędów" : "wszystko OK"); process.exit(bad ? 1 : 0);
