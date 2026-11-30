const PLK_BASE = 'https://pdp-api.plk-sa.pl/api/v1';

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    }
  });
}

function classifyStatus(http, text) {
  const preview = String(text || '').replace(/\s+/g, ' ').slice(0, 700);
  if (http === 401 || http === 403) return { status: 'AUTH', human: 'Problem autoryzacji API', preview };
  if (http === 429) return { status: 'LIMIT', human: 'Limit zapytań przekroczony', preview };
  if (http >= 500) return { status: 'DOWN', human: 'Serwer PLK niedostępny', preview };
  if (http >= 400) return { status: 'ERROR', human: 'Błąd zapytania API', preview };
  return { status: 'OK', human: 'API działa poprawnie', preview };
}

async function probe(path, key) {
  const started = Date.now();
  const url = PLK_BASE + path;
  try {
    const res = await fetch(url, {
      headers: {
        'X-API-Key': key,
        'Accept': 'application/json'
      }
    });

    const contentType = res.headers.get('content-type') || '';
    // prywatność: dane właściciela klucza (nazwa, organizacja, e-mail) nie wychodzą w publicznej odpowiedzi
    const text = (await res.text()).replace(/"(contactEmail|organization|name)"\s*:\s*"[^"]*"/g, '"$1":"—"');
    const base = classifyStatus(res.status, text);

    let body = null;
    if (contentType.includes('application/json')) {
      try { body = JSON.parse(text); } catch (_) { body = null; }
    }

    return {
      source: path.replace(/^\//, ''),
      url: path,
      http: res.status,
      ok: res.ok,
      status: base.status,
      human: base.human,
      responseMs: Date.now() - started,
      contentType,
      body,
      preview: base.preview
    };
  } catch (e) {
    return {
      source: path.replace(/^\//, ''),
      url: path,
      http: null,
      ok: false,
      status: 'DOWN',
      human: 'Serwer PLK niedostępny',
      responseMs: Date.now() - started,
      error: e.message
    };
  }
}

function pickOverall(checks) {
  if (checks.some(c => c.status === 'AUTH')) return { ok: false, status: 'AUTH', human: 'Problem autoryzacji API' };
  if (checks.some(c => c.status === 'LIMIT')) return { ok: false, status: 'LIMIT', human: 'Limit zapytań przekroczony' };
  if (checks.every(c => c.ok)) return { ok: true, status: 'OK', human: 'Limit API dostępny' };
  if (checks.some(c => c.ok)) return { ok: false, status: 'PARTIAL', human: 'API działa częściowo' };
  return { ok: false, status: 'DOWN', human: 'Serwer PLK niedostępny' };
}

export async function onRequest(context) {
  const key = context.env.PLK_API_KEY || context.env.PDP_API_KEY || '';
  if (!key) {
    return json({
      ok: false,
      status: 'AUTH',
      human: 'Brak klucza API',
      details: 'Brak zmiennej środowiskowej PLK_API_KEY albo PDP_API_KEY w Cloudflare Pages.'
    }, 500);
  }

  // 30.11 (TODO 32): dziennik licznika co godzinę. Worker push-tick-cron woła POST ?mode=record o :01 (z PUSH_TICK_SECRET):
  // odczyt licznika → klucz KV plk:counter-log (ostatnie 96 odczytów, 24 zapisy na dobę). Akcja limity-plk raz na dobę
  // pobiera GET ?mode=log i dopisuje wiersze do raporty/limity-plk.csv (zegar GitHuba co godzinę ruszał ok. 3 razy na dobę).
  const mode0 = new URL(context.request.url).searchParams.get('mode');
  if (mode0 === 'record') {
    const env = context.env || {};
    if (context.request.method !== 'POST' || !env.PUSH_TICK_SECRET || context.request.headers.get('Authorization') !== `Bearer ${env.PUSH_TICK_SECRET}`) return json({ ok: false, error: 'unauthorized' }, 401);
    if (!env.USER_PROFILES) return json({ ok: false, error: 'brak KV' }, 500);
    const c = await probe('/apikey/info', key);
    const tot = c.body && c.body.data && c.body.data.totalRequests;
    let log = [];
    try { log = JSON.parse((await env.USER_PROFILES.get('plk:counter-log')) || '[]') || []; } catch (e) {}
    log.push([new Date().toISOString().slice(0, 16) + 'Z', tot == null ? null : Number(tot)]);
    log = log.slice(-96);
    await env.USER_PROFILES.put('plk:counter-log', JSON.stringify(log));
    return json({ ok: true, last: log[log.length - 1], n: log.length });
  }
  if (mode0 === 'log') {
    const env = context.env || {};
    let log = [];
    try { log = JSON.parse((env.USER_PROFILES && await env.USER_PROFILES.get('plk:counter-log')) || '[]') || []; } catch (e) {}
    return json({ ok: true, log });
  }

  // pkt 78 (20.11): 60 s w pamięci podręcznej — inaczej każde wywołanie tej publicznej strony pytało PLK
  const cacheKey = new Request(new URL('/__cache/limit/' + (new URL(context.request.url).searchParams.get('mode') || 'full'), context.request.url).toString());
  try { const hit = await caches.default.match(cacheKey); if (hit) return new Response(hit.body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Cache': 'HIT' } }); } catch (e) {}
  const keep = async (resp) => { try { const t = await resp.clone().text(); await caches.default.put(cacheKey, new Response(t, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'max-age=60' } })); } catch (e) {} return resp; };
  // ?mode=counter — lekki odczyt licznika zapytań (1 zapytanie, bez ciężkiego /apikey/usage) dla monitoringu co godzinę (TODO 32)
  if (new URL(context.request.url).searchParams.get('mode') === 'counter') {
    const c = await probe('/apikey/info', key);
    const d = c.body && c.body.data || {};
    return keep(json({ ok: !!c.ok, http: c.http, at: new Date().toISOString(), totalRequests: d.totalRequests ?? null, lastUsedAt: d.lastUsedAt || null, hourlyRateLimit: d.hourlyRateLimit ?? null, dailyRateLimit: d.dailyRateLimit ?? null }));
  }

  const checks = await Promise.all([
    probe('/apikey/info', key),
    probe('/apikey/usage', key)
  ]);

  const overall = pickOverall(checks);

  return keep(json({
    ...overall,
    testedAt: new Date().toISOString(),
    explanation: {
      OK: 'Limit API dostępny',
      PARTIAL: 'API działa częściowo',
      DOWN: 'Serwer PLK niedostępny',
      LIMIT: 'Limit zapytań przekroczony',
      AUTH: 'Problem autoryzacji API'
    }[overall.status] || overall.human,
    checks
  }));
}
