// /api/gzm-watch — punktualność obserwowanych kursów GZM (prośba autora 1.12.2026: 632 z Katowic przez AWF 14:37
// do Chorzów Batory Dworzec PKP). Lista kursów: tools/gzm/watch.json → codziennie plik watch/<data>.json na gałęzi gzm-data
// (numer kursu na ten dzień i przystanki z godzinami).
//   POST ?mode=record  (Worker push-tick-cron co minutę, PUSH_TICK_SECRET) — w oknie kursu (start − 10 min … koniec + 20 min)
//        pobiera dane na żywo ZTM (/api/gzm-rt, 20 s w pamięci) i dopisuje próbkę [czas, stop_sequence, opóźnienie s, lat, lon]
//        do KV „gzmwatch:<id>:<data>” — tylko gdy coś się zmieniło (kilkanaście–kilkadziesiąt zapisów na dzień).
//   GET  ?mode=report&days=30 — dla każdego dnia: opóźnienie przy każdym przystanku (próbka najbliżej przystanku) i podsumowanie.
const RAW = "https://raw.githubusercontent.com/rafstak-afk/train-delay-monitor/gzm-data/watch/";
const PREFIX = "gzmwatch:";
const TTL = 120 * 86400;

function json(d, s = 200) { return new Response(JSON.stringify(d, null, 1), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } }); }
function warsaw(ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  return { date: p.year + "-" + p.month + "-" + p.day, min: +p.hour * 60 + +p.minute, hm: p.hour + ":" + p.minute };
}
const hm = (s) => { const m = String(s || "").match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
async function watchFile(date) {
  try { const r = await fetch(RAW + date + ".json", { cf: { cacheTtl: 600, cacheEverything: true } }); return r.ok ? await r.json() : null; } catch (e) { return null; }
}
// najbliższy przystanek do pozycji pojazdu (metry, przybliżenie płaskie)
function nearest(stops, lat, lon) {
  let best = -1, bd = 1e18;
  stops.forEach((s, i) => { const dy = (s.lat - lat) * 111320, dx = (s.lon - lon) * 71500, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } });
  return { i: best, m: Math.round(Math.sqrt(bd)) };
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url), mode = url.searchParams.get("mode") || "report";
  if (!env.USER_PROFILES) return json({ ok: false, error: "brak KV" }, 500);
  const now = warsaw(Date.now());

  if (mode === "record") {
    if (request.method !== "POST" || !env.PUSH_TICK_SECRET || request.headers.get("Authorization") !== `Bearer ${env.PUSH_TICK_SECRET}`) return json({ ok: false, error: "unauthorized" }, 401);
    const wf = await watchFile(now.date);
    const items = ((wf && wf.watch) || []).filter(w => { const a = hm(w.stops[0].dep), b = hm(w.stops[w.stops.length - 1].arr); return a != null && b != null && now.min >= a - 10 && now.min <= b + 20; });
    if (!items.length) return json({ ok: true, active: 0 });
    let rt = null;
    try { const r = await fetch(new URL("/api/gzm-rt", request.url)); rt = r.ok ? await r.json() : null; } catch (e) {}
    const out = [];
    for (const w of items) {
      const t = rt && rt.trips && rt.trips[w.tripId];
      const key = PREFIX + w.id + ":" + now.date;
      let rec = null;
      try { rec = JSON.parse((await env.USER_PROFILES.get(key)) || "null"); } catch (e) {}
      if (!rec) rec = { id: w.id, date: now.date, tripId: w.tripId, line: w.line, stops: w.stops.map(s => ({ n: s.n, arr: s.arr, dep: s.dep, lat: s.lat, lon: s.lon })), s: [] };
      // 2.12: lista przystanków wydłużona (np. do Chorzowa Miasta) — rekord dnia przejmuje dłuższą listę
      if (w.stops.length > rec.stops.length) { rec.stops = w.stops.map(s => ({ n: s.n, arr: s.arr, dep: s.dep, lat: s.lat, lon: s.lon })); }
      const smp = t ? [now.hm, t[0], t[1] === "X" ? "X" : t[1], t[2], t[3]] : [now.hm, null, null, null, null];
      const last = rec.s[rec.s.length - 1];
      const same = last && last[1] === smp[1] && last[2] === smp[2] && last[3] === smp[3] && last[4] === smp[4];
      if (!same) { rec.s.push(smp); await env.USER_PROFILES.put(key, JSON.stringify(rec), { expirationTtl: TTL }); }
      out.push({ id: w.id, trip: w.tripId, live: !!t, sample: smp, saved: !same });
    }
    return json({ ok: true, active: items.length, out });
  }

  if (mode === "report") {
    const days = Math.max(1, Math.min(90, parseInt(url.searchParams.get("days") || "30", 10) || 30));
    const list = await env.USER_PROFILES.list({ prefix: PREFIX });
    const keys = list.keys.map(k => k.name).sort().slice(-days * 3);
    const res = [];
    for (const k of keys) {
      let rec = null;
      try { rec = JSON.parse((await env.USER_PROFILES.get(k)) || "null"); } catch (e) {}
      if (!rec) continue;
      // przy każdym przystanku: opóźnienie z próbki, gdy pojazd był najbliżej tego przystanku (do 250 m)
      // 2.12: tylko próbki w kolejności jazdy — pojazd nie cofa się po trasie (przed startem kursu stał koło Czempiela,
      // a ta próbka z 14:20 trafiała do przystanku z 14:52); przystanek przypisany raz → wcześniejsze już nie łapią próbek
      const best = rec.stops.map(() => null), t0 = hm(rec.stops[0] && rec.stops[0].dep);
      let reached = 0;
      rec.s.forEach(x => {
        if (x[3] == null || x[2] === "X") return;
        if (t0 != null && hm(x[0]) < t0 - 2) return;   // przed startem kursu pojazd bywa gdzie indziej (np. na poprzednim kursie)
        const n = nearest(rec.stops, x[3], x[4]);
        if (n.m > 250 || n.i < reached) return;
        reached = n.i;
        if (!best[n.i] || n.m < best[n.i].m) best[n.i] = { m: n.m, d: x[2], at: x[0] };
      });
      const per = rec.stops.map((s, i) => ({ n: s.n, plan: s.dep, delayMin: best[i] ? Math.round(best[i].d / 60) : null, seenAt: best[i] ? best[i].at : null }));
      const first = per[0], last = per[per.length - 1], awf = per.find(p => /AWF/.test(p.n)), batory = per.find(p => /Batory Dworzec/.test(p.n));
      res.push({ date: rec.date, id: rec.id, tripId: rec.tripId, samples: rec.s.length, cancelled: rec.s.some(x => x[2] === "X"),
        start: first && first.delayMin, awf: awf && awf.delayMin, chorzowBatory: batory && batory.delayMin, end: last && last.delayMin, endStop: last && last.n, stops: per });
    }
    return json({ ok: true, note: "opóźnienie w minutach; null = brak danych na żywo przy tym przystanku", days: res });
  }
  return json({ ok: false, error: "mode: record | report" }, 400);
}
