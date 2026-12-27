// TODO 163: powiadomienia o zmianie kursowania (dla wszystkich od 27.12). Wywoływane z push-tick co 5 min:
//   • przypomnienia ustawione przez pasażera na wybraną godzinę (KV calrem:v1),
//   • jedno automatyczne tydzień wcześniej między 5:00 a 6:00 (albo gdy korektę PLK widać później) — wysłane: KV calsent:<token>.
import TC from "../kursowanie.js";

const KEY = "calrem:v1", SENT = "calsent:";
const TTL = 86400;   // 24.12: telefon bez internetu o 5:00 ma dostać wiadomość później (domyślne 10 min ją gubiło)
const ok = status => status >= 200 && status < 300;
const TITLE = { pl: "📅 Zmiana kursowania", cs: "📅 Změna jízdy vlaku", de: "📅 Fahrplanänderung", en: "📅 Timetable change", es: "📅 Cambio de horario", uk: "📅 Зміна розкладу" };
const SAME = { pl: "kursuje jak zwykle.", cs: "jede jako obvykle.", de: "fährt wie gewohnt.", en: "runs as usual.", es: "circula como siempre.", uk: "курсує як зазвичай." };

export async function isAuthor(env, token) {
  let list = []; try { list = JSON.parse((await env.USER_PROFILES.get("author:hashes")) || "[]"); } catch (e) {}
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return list.includes([...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join(""));
}
export async function readReminders(env) { try { return JSON.parse((await env.USER_PROFILES.get(KEY)) || "[]") || []; } catch (e) { return []; } }
export async function writeReminders(env, list) { await env.USER_PROFILES.put(KEY, JSON.stringify(list)); }

async function periodsFor(fetchJson, origin, train, station, dep, today) {
  const d = await fetchJson(origin, "/api/train-calendar?" + new URLSearchParams({ train: String(train).replace(/\D/g, ""), station }));
  return d && d.ok ? TC.visible(TC.periods(d.file, { from: station, dep }), today) : null;
}
const message = (lang, train, text) => ({ title: (TITLE[lang] || TITLE.pl) + " · " + train, body: text, url: "/moje-pociagi/", tag: "cal-" + train });

// przypomnienia pasażera, którym minął termin — tekst z aktualnych danych PLK
export async function dueReminders({ env, origin, now, fetchJson, send, summary }) {
  const list = await readReminders(env), stamp = now.date + "T" + now.time.slice(0, 5);
  const due = list.filter(r => r.when <= stamp);
  if (!due.length) return;
  const done = new Set();
  for (const r of due) {
    try {
      const profile = JSON.parse((await env.USER_PROFILES.get(r.token)) || "null");
      const subs = (profile && profile.pushSubscriptions) || [], lang = (profile && profile.language) || "pl";
      const ps = subs.length ? await periodsFor(fetchJson, origin, r.train, r.station, r.dep, now.date) : [];
      if (!ps) continue;   // PLK chwilowo bez danych — spróbujemy za 5 min
      for (const sub of subs) { if (ok(await send(env, sub, message(lang, r.train, ps[0] ? TC.sentence(ps[0], lang) : r.dep + " " + r.station + ": " + (SAME[lang] || SAME.pl)), TTL))) summary.pushSent++; }
      done.add(r);
    } catch (e) { summary.errors.push("kalendarz przypomnienie: " + e.message); }
  }
  if (done.size) await writeReminders(env, (await readReminders(env)).filter(x => ![...done].some(r => r.token === x.token && r.train === x.train && r.station === x.station && r.dep === x.dep && r.when === x.when)));
}

// automatyczne: raz dla każdej zmiany, tydzień (lub mniej) przed nią, o 5:00
export async function weekAhead({ env, origin, token, profile, subs, now, fetchJson, send, summary }) {
  let sent = []; try { sent = JSON.parse((await env.USER_PROFILES.get(SENT + token)) || "[]") || []; } catch (e) {}
  const lang = profile.language || "pl", fresh = [];
  for (const it of (profile.trains || []).slice(0, 20)) {
    if (!it || !it.station || !/^\d{1,2}:\d{2}$/.test(it.planTime || "")) continue;
    const ps = await periodsFor(fetchJson, origin, it.trainNum, it.station, it.planTime, now.date);
    for (const x of ps || []) x.id = it.trainNum + "|" + it.station + "|" + x.kind + "|" + x.from + "|" + x.dep;
    const q = (ps || []).filter(x => TC.pushStage(x, now.date) && !sent.includes(x.id));   // wszystkie zmiany z najbliższego tygodnia w jednej wiadomości
    if (!q.length) continue;
    let delivered = false;
    for (const sub of subs) { try { if (ok(await send(env, sub, message(lang, it.trainNum, q.map(x => TC.sentence(x, lang)).join("\n")), TTL))) { delivered = true; summary.pushSent++; } } catch (e) { summary.errors.push("kalendarz push: " + e.message); } }
    if (delivered) fresh.push(...q.map(x => x.id));
  }
  if (fresh.length) await env.USER_PROFILES.put(SENT + token, JSON.stringify(sent.concat(fresh).slice(-100)), { expirationTtl: 120 * 86400 });
}
