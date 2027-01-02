// Przypomnienia o wyjściu z domu (🛡️ Pilnowane → ⏰ Przypomnij) — wywoływane co minutę przez Worker
// push-tick-cron. Czyta tylko profile z indeksu remind:index (bez list() całej bazy). Pociąg sprawdza w PLK
// dopiero, gdy przypomnienie jest „na już” (opóźnienie przesuwa wyjście), więc zapytań jest kilka na podróż.
// Wysłane przypomnienia: KV remindsent:<token> — zapis tylko przy wysyłce.
import { buildPushHTTPRequest } from "../_pushforge/main.js";
import GuardCoreMod from "../../guard-core.js";
const NOTE_WAIT = 240;   // najdłuższe przesunięcie przypomnienia w podróży (jak w guard-core.js)
const G = (GuardCoreMod && GuardCoreMod.remindPlan) ? GuardCoreMod : globalThis.GuardCore;

const ADMIN_CONTACT = "https://czyzdaze.pl";
const INDEX_KEY = "remind:index";
const SENT_PREFIX = "remindsent:";
const NOTE_TTL = 3 * 3600;   // TODO 298: telefon bez zasięgu dostanie przypomnienie w podróży także później (z dopiskiem, o której wysłane)
const LATE_MAX = 15;   // spóźnione o więcej (np. przerwa w cronie) — już nie wysyłamy

function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } }); }
function warsawNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: p.year + "-" + p.month + "-" + p.day, min: (+p.hour % 24) * 60 + (+p.minute) };
}
async function fetchJson(origin, path) {
  try { const r = await fetch(origin + path, { headers: { Accept: "application/json", "X-CZ-Src": "przypomnienia" } }); return r.ok ? await r.json() : null; } catch (e) { return null; }
}
async function sendPush(env, subscription, payload, ttl) {
  if (payload && typeof payload === "object") payload = Object.assign({}, payload, { sent: Date.now() });   // TODO 140
  const { endpoint, headers, body } = await buildPushHTTPRequest({ privateJWK: env.VAPID_PRIVATE_KEY, subscription, message: { payload, adminContact: ADMIN_CONTACT, options: { ttl: ttl || 900 } } });
  const res = await fetch(endpoint, { method: "POST", headers, body });
  return res.status;
}
// Zapisany kurs innego dnia (numery kursów zmieniają się między dniami, zgłoszenie #16): gdy PLK nie podał danych o ruchu,
// kurs na ten dzień po numerze i stacji wsiadania (smart-lookup) i drugie pytanie. Bez zmiany — pierwsza odpowiedź.
async function trainDetailsForDay(origin, leg, date) {
  const num = (leg.train && leg.train.number) || "";
  const st = (leg.board && leg.board.stationName) || "";   // stacja — dla tablicy zapasowej w train-details (TODO 306)
  let d = await fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: leg.scheduleId || "", orderId: leg.orderId, operatingDate: date, train: num, altStation: st }));
  // TODO 185: pociąg wyruszył przed północą (np. wsiadamy 00:30, start 23:10) — dzień kursu wg PLK jest wcześniejszy
  const back = G.nightBack(d, leg);
  if (back > 0) { date = G.addDays(date, -back); const dn = await fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: leg.scheduleId || "", orderId: leg.orderId, operatingDate: date, train: num })); if (dn && !dn.error) d = dn; }
  if (!d || !d.diag || d.diag.opsOk !== false || !num || !st) return d;
  const j = await fetchJson(origin, "/api/v2/smart-lookup?" + new URLSearchParams({ train: num, station: st, date, fresh: "1" }));   // TODO 306: świeży numer zlecenia
  if (!j || !j.ok || !j.orderId || String(j.orderId) === String(leg.orderId)) return d;
  const d2 = await fetchJson(origin, "/api/train-details?" + new URLSearchParams({ scheduleId: j.scheduleId, orderId: j.orderId, operatingDate: date, train: num }));
  return d2 && d2.diag && d2.diag.opsOk ? d2 : d;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.USER_PROFILES || !env.VAPID_PRIVATE_KEY || !env.PUSH_TICK_SECRET) return json({ ok: false, error: "config" }, 500);
  if ((request.headers.get("Authorization") || "") !== "Bearer " + env.PUSH_TICK_SECRET) return json({ ok: false, error: "Nieautoryzowany" }, 401);
  const origin = new URL(request.url).origin;
  const now = warsawNow();
  const sum = { profiles: 0, due: 0, sent: 0, plk: 0, errors: [] };
  let idx = {};
  try { idx = JSON.parse((await env.USER_PROFILES.get(INDEX_KEY)) || "{}") || {}; } catch (e) {}
  const trainCache = new Map();
  let gzmRt = null;
  const krkRt = {};
  let bbRt = null, olkRt = null;
  const reading = async (leg, date) => {
    if (leg.mode === "gzm") {
      if (/^zgL:/.test(leg.trip || "")) return G.readLeg(leg, { gzm: true, t: null });   // TODO 221: CZ/SK — sam rozkład
      const kf = (/^krk([AMTL]):/.exec(leg.trip || "") || [])[1];   // TODO 56: Kraków
      if (kf) { if (!krkRt[kf]) krkRt[kf] = fetchJson(origin, "/api/krk-rt?f=" + kf); const k = await krkRt[kf]; return G.readLeg(leg, { gzm: true, t: k && k.ok && k.trips ? k.trips[leg.trip] || null : null }); }
      if (/^olk\d/.test(leg.trip || "")) { if (!olkRt) olkRt = fetchJson(origin, "/api/olk-rt"); const k = await olkRt; return G.readLeg(leg, { gzm: true, t: k && k.ok && k.trips ? k.trips[leg.trip] || null : null }); }   // TODO 362: Olkusz
      if (/^bie\d/.test(leg.trip || "")) { if (!bbRt) bbRt = fetchJson(origin, "/api/bb-rt"); const k = await bbRt; return G.readLeg(leg, { gzm: true, t: k && k.ok && k.trips ? k.trips[leg.trip] || null : null }); }   // TODO 302: Bielsko-Biała
      if (!gzmRt) gzmRt = fetchJson(origin, "/api/gzm-rt?fc=1");   // TODO 288: z prognozą, gdy pojazd kończy jeszcze poprzedni kurs
      const rt = await gzmRt, ok = rt && rt.ok, f = ok && rt.fc && rt.fc[leg.trip];
      return G.readLeg(leg, { gzm: true, t: (ok && rt.trips && rt.trips[leg.trip]) || (f ? [null, f[0], null, null, null, "fc", f[1], f[2]] : null) });
    }
    if (!leg.orderId) return null;
    const k = leg.scheduleId + "|" + leg.orderId + "|" + date;
    if (!trainCache.has(k)) {
      sum.plk++;
      trainCache.set(k, trainDetailsForDay(origin, leg, date));
    }
    const d = await trainCache.get(k);
    return d ? G.readLeg(leg, d) : null;
  };

  for (const token of Object.keys(idx)) {
    if (idx[token] < now.date) continue;
    let profile = null;
    try { profile = JSON.parse((await env.USER_PROFILES.get(token)) || "null"); } catch (e) {}
    if (!profile) continue;
    const subs = Array.isArray(profile.pushSubscriptions) ? profile.pushSubscriptions : [];
    const rem = profile.guardReminders && typeof profile.guardReminders === "object" ? profile.guardReminders : {};
    const notes = G.notesOf(profile.tripNotes);   // TODO 298
    if (!subs.length) continue;
    sum.profiles++;
    const lang = typeof profile.language === "string" ? profile.language : "pl";
    let sent = null, sentDirty = false;
    // Wysłane dziś; „prev” = wczorajsze, żeby przypomnienie sprzed północy nie poszło drugi raz po niej.
    const loadSent = async () => {
      if (sent) return;
      try { sent = JSON.parse((await env.USER_PROFILES.get(SENT_PREFIX + token)) || "{}") || {}; } catch (e) { sent = {}; }
      if (sent.date !== now.date) sent = { date: now.date, keys: [], prev: sent.date === G.addDays(now.date, -1) ? sent.keys || [] : [] };
    };
    const conns = G.connectionsOf(profile);
    for (const c of conns) {
      const cfg = rem[c.id];
      if (!cfg || !cfg.on || c.date !== now.date) continue;
      const base = G.remindPlan(c, cfg, 0); if (!base) continue;
      for (const f of base.fires) {
        if (now.min < f.at || now.min > f.at + 120) continue;   // jeszcze nie / dawno po czasie (nawet z opóźnieniem)
        await loadSent();
        const key = c.id + "|" + f.m;
        if (sent.keys.includes(key)) continue;
        sum.due++;
        const r = await reading(c.legs[0], c.date);
        const shift = G.remindShift(r);
        const plan = G.remindPlan(c, cfg, shift);
        const at = f.at + shift;
        if (!(r && r.cancelled) && now.min < at) continue;           // pociąg opóźniony — przypomnienie później
        sent.keys.push(key); sentDirty = true;
        if (now.min > at + LATE_MAX) continue;
        const t = G.remindText(lang, { m: f.m, conn: c, reading: r, plan, shift });
        const payload = JSON.stringify({ title: t.title, body: t.body, url: "/planer/?gid=" + encodeURIComponent(c.id) + "#pilnowane", tag: "remind-" + c.id + "-" + f.m, kind: "remind" });
        // nieaktualne subskrypcje (404/410) sprząta push-tick — tu tylko wysyłka
        for (const sub of subs) {
          try { await sendPush(env, sub, payload); sum.sent++; }
          catch (e) { sum.errors.push(token.slice(0, 4) + " push: " + e.message); }
        }
      }
    }
    // TODO 298: przypomnienia w podróży — chwila z przyjazdu na żywo; dane pytamy dopiero od planowej chwili.
    const abs = G.absMin(now.date, now.min);
    for (const o of notes.length ? G.noteOccs(notes, conns) : []) {
      if (o.acked) continue;
      const snoozed = o.snooze != null, base = snoozed ? o.snooze : o.at;
      if (abs < base || abs > base + LATE_MAX + (snoozed || o.note.k === "at" ? 0 : NOTE_WAIT)) continue;
      await loadSent();
      const key = "n:" + o.note.id + "|" + o.key + (snoozed ? "|" + o.snooze : "");
      if (sent.keys.includes(key) || (sent.prev || []).includes(key)) continue;
      sum.due++;
      let trip = null;
      if (!snoozed && o.conn) {
        const rs = await Promise.all(o.conn.legs.map((l, i) => reading(l, G.legDate(o.conn, i))));
        trip = G.noteTrip(o.conn, rs.map(x => x || { noData: true }));
      }
      const at = snoozed ? base : G.noteFire(o, trip);
      if (abs < at) continue;   // pociąg opóźniony — przypomnienie później
      // Podróż zmieniła się dopiero w trakcie czekania → od razu; zwykłe spóźnienie crona ponad LATE_MAX → pomijamy.
      if (abs > at + LATE_MAX && !(trip && trip.changed)) continue;
      sent.keys.push(key); sentDirty = true;
      const t = G.noteText(lang, o, trip, snoozed);
      const url = "/planer/?note=" + encodeURIComponent(o.note.id + "|" + o.key) + "#pilnowane";
      const payload = JSON.stringify({ title: t.title, body: t.body, url, tag: "note-" + o.note.id, kind: "remind", actions: [{ action: "later", title: t.later }], sent: Date.now() });
      for (const sub of subs) {
        try { await sendPush(env, sub, payload, NOTE_TTL); sum.sent++; }
        catch (e) { sum.errors.push(token.slice(0, 4) + " push: " + e.message); }
      }
    }
    if (sentDirty) await env.USER_PROFILES.put(SENT_PREFIX + token, JSON.stringify(sent), { expirationTtl: 60 * 60 * 48 });
  }
  return json({ ok: true, now, ...sum });
}
