const BASE = 'https://pdp-api.plk-sa.pl/api/v1';

const CORS_JSON = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), { status, headers: CORS_JSON });
}

function htmlResponse(body) {
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

function getApiKey(context) {
  return context.env.PLK_API_KEY || context.env.PDP_API_KEY || '';
}

async function plkFetch(path, key) {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  let res;
  try {
    res = await fetch(BASE + path, {
      headers: { 'X-API-Key': key, 'Accept': 'application/json, text/plain, */*' },
      signal: controller.signal
    });
  } catch (err) {
    return {
      ok: false,
      status: 0,
      contentType: '',
      responseMs: Date.now() - started,
      body: null,
      text: '',
      preview: err.name === 'AbortError' ? 'Upstream timeout po 9000ms' : String(err.message || err)
    };
  } finally {
    clearTimeout(timeout);
  }

  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  let body = null;
  if (contentType.includes('application/json')) {
    try { body = JSON.parse(text); } catch (_) { body = null; }
  }
  return {
    ok: res.ok,
    status: res.status,
    contentType,
    responseMs: Date.now() - started,
    body,
    text,
    preview: text.slice(0, 900)
  };
}

function pickName(v) {
  if (!v) return '';
  if (typeof v === 'string') return v;
  return v.name || v.stationName || v.stopName || v.shortName || v.displayName || '';
}

function collectStationNamesFromAny(obj, map = {}) {
  if (!obj || typeof obj !== 'object') return map;

  // Słownik PLK może być zwrócony bezpośrednio jako tablica.
  if (Array.isArray(obj)) {
    for (const item of obj) {
      if (!item || typeof item !== 'object') continue;
      const id = item.id || item.stationId || item.stopPointId || item.stopId;
      const name = pickName(item);
      if (id && name) map[String(id)] = name;
    }
    return map;
  }

  const dictSources = [
    obj.stationNames,
    obj.stations,
    obj.dictionaries && obj.dictionaries.stations,
    obj.route && obj.route.stationNames,
    obj.operation && obj.operation.stationNames,
    obj.data && obj.data.stationNames,
    obj.data && obj.data.stations,
    obj.data && obj.data.dictionaries && obj.data.dictionaries.stations
  ];

  for (const src of dictSources) {
    if (!src || typeof src !== 'object') continue;
    for (const [k, v] of Object.entries(src)) {
      const name = pickName(v);
      if (name) map[String(k)] = name;
    }
  }

  const arrSources = [
    Array.isArray(obj.data) ? obj.data : null,
    Array.isArray(obj.items) ? obj.items : null,
    Array.isArray(obj.results) ? obj.results : null,
    obj.route && obj.route.stations,
    obj.operation && obj.operation.stations,
    obj.trains,
    obj.routes,
    obj.data && obj.data.route && obj.data.route.stations,
    obj.data && obj.data.operation && obj.data.operation.stations,
    obj.data && obj.data.trains,
    obj.data && obj.data.routes
  ];

  for (const src of arrSources) {
    if (!Array.isArray(src)) continue;
    for (const item of src) {
      if (!item || typeof item !== 'object') continue;
      const id = item.stationId || item.stopId || item.id;
      const name = pickName(item);
      if (id && name) map[String(id)] = name;
      if (Array.isArray(item.stations)) {
        for (const st of item.stations) {
          const sid = st.stationId || st.stopId || st.id;
          const sname = pickName(st);
          if (sid && sname) map[String(sid)] = sname;
        }
      }
    }
  }
  return map;
}

async function resolveStationNames(ids, key) {
  const wanted = [...new Set(ids.map(String).filter(Boolean))];
  const names = {};
  const diagnostics = [];
  if (!wanted.length) return { ok: true, requested: [], names, missing: [], diagnostics };

  const stationParam = encodeURIComponent(wanted.join(','));
  const probes = [
    {
      source: 'stations-dictionary',
      path: '/dictionaries/stations?pageSize=20000'
    },
    { source: 'operations', path: '/operations?stations=' + stationParam + '&withPlanned=true&fullRoutes=true&pageSize=500' },
    { source: 'schedules', path: '/schedules?stations=' + stationParam + '&dateFrom=' + new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }) + '&dateTo=' + new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }) + '&pageSize=500' }
  ];

  for (const probe of probes) {
    try {
      const r = await plkFetch(probe.path, key);
      const foundBefore = Object.keys(names).length;
      if (r.body) {
        const tmp = collectStationNamesFromAny(r.body, {});
        for (const id of wanted) if (!names[id] && tmp[id]) names[id] = tmp[id];
      }
      diagnostics.push({
        source: probe.source,
        status: r.status,
        responseMs: r.responseMs,
        found: Object.keys(names).length - foundBefore,
        error: r.ok ? undefined : ('PLK HTTP ' + r.status),
        contentType: r.contentType,
        preview: r.ok ? undefined : r.preview
      });
    } catch (e) {
      diagnostics.push({ source: probe.source, status: 0, error: e.message, responseMs: 0, found: 0 });
    }
  }

  const missing = wanted.filter(id => !names[id]);
  return { ok: true, requested: wanted, names, missing, diagnostics };
}

const HTML = String.raw`<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title data-i18n="train.pageTitle">Bieg pociągu</title>
<!-- app-version: 2026-06-01.1 status-human-confirmed-only -->
<style>
:root{--bg:#101820;--panel:#1c2833;--card:#223244;--line:#34495e;--text:#fff;--muted:#b8c3cf;--blue:#0b57d0;--green:#5dd39e;--yellow:#ffcc00;--red:#ff4d4d;--violet:#c084fc;--grey:#4b5563;--cyan:#22d3ee}
*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;background:var(--bg);color:var(--text);padding:18px}.wrap{max-width:760px;margin:0 auto}.btn{border:0;border-radius:10px;padding:12px 16px;background:var(--blue);color:#fff;font-weight:900;cursor:pointer;text-decoration:none;display:inline-block}.btn.secondary{background:var(--grey)}.btn.green{background:#198754}.btn.small{padding:8px 10px;font-size:12px;background:#374151}.status{text-align:center;color:var(--muted);min-height:28px;margin:12px 0}.panel{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px;margin:12px 0}.summary{display:grid;grid-template-columns:1fr 1fr;gap:8px}.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 11px}.label{color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.03em}.big{font-size:19px;font-weight:900;line-height:1.2}.hint{font-size:13px;color:#d8e2ee;line-height:1.35}.hint-cancelled{font-size:19px;font-weight:900;color:var(--red)}.hint-cancelled .station-meta{color:var(--red);opacity:.85;font-weight:700}.disruption-note{border-color:var(--red);background:#2a1414}.disruption-title{font-weight:900;color:var(--red);margin-bottom:6px}.disruption-row{font-size:14px;color:#ffd6d6;line-height:1.4}.disruption-station{opacity:.8;font-weight:700}.route-title{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}h2{margin:0 0 8px;font-size:22px}.route-table{display:block}
.rrow{display:grid;grid-template-columns:92px 60px 1fr 76px;gap:10px;align-items:center;padding:8px 8px;border-bottom:1px solid rgba(255,255,255,.10)}
.rrow-head{display:grid;grid-template-columns:92px 60px 1fr 76px;gap:10px;padding:2px 8px 8px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.03em;color:var(--muted);border-bottom:1px solid rgba(255,255,255,.18)}
.rrow-head div:last-child,.rrow-head div:nth-child(2){text-align:center}
/* Nagłówki kolumn w dłuższych językach nie mogą nachodzić na sąsiednią kolumnę */
.rrow-head div{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rrow:last-child{border-bottom:0}
/* Kolumna stacji dopasowuje się do najdłuższej nazwy (a nie rozciąga na całą szerokość),
   więc Per./Tor stoi tuż za nazwą. Wiersze są subgridami jednej siatki, żeby kolumny
   były wyrównane między wierszami; ostatnia kolumna 1fr tylko domyka tło wiersza. */
@supports (grid-template-columns:subgrid){
.route-table{display:grid;grid-template-columns:92px 60px minmax(0,max-content) 76px minmax(0,1fr);column-gap:10px}
.route-table>.rrow,.route-table>.rrow-head{grid-column:1/-1;grid-template-columns:subgrid;column-gap:10px}
}
.rrow.current{background:rgba(255,204,0,.13);outline:1px solid rgba(255,204,0,.35);border-radius:8px}
.rrow.next{background:rgba(34,211,238,.10);border-radius:8px}
.rrow.info{background:rgba(255,204,0,.055);border-radius:8px}
.rrow.future{opacity:.82}.rrow.folded{display:none}.rrow-fold{grid-column:1/-1;padding:4px 2px}.rrow-fold button{background:none;border:0;color:#9fb0c2;font-size:13px;cursor:pointer;padding:6px 4px;text-align:left;font-family:inherit}.rrow-fold button:hover{color:#cfe0f5}
.time{font-size:18px;font-weight:900}
.time-rows{display:flex;flex-direction:column;gap:6px}
.plan-small{font-size:12px;color:#8b95a1;line-height:1.1}
.plan-strike{text-decoration:line-through}
.time.future{color:#cbd5e1}
.time.ok{color:var(--green)}
.time.delay-low{color:var(--yellow)}
.time.delay-mid{color:var(--red)}
.time.delay-high{color:var(--violet)}
.station-cell{display:flex;flex-direction:column;gap:3px;min-width:0}
.station-name{font-size:16px;font-weight:900;line-height:1.2}
.station-meta{font-size:12px;color:var(--muted);margin-top:2px}
.badge{display:inline-block;width:fit-content;border-radius:999px;padding:2px 8px;font-size:11px;font-weight:800;text-align:center;white-space:nowrap}
.badge.passed{background:#14532d;color:#bbf7d0}
.badge.current{background:var(--yellow);color:#102027}
.badge.next{background:#0ea5e9;color:#fff}
.badge.future{background:#334155;color:#e5e7eb}
.badge.info{background:#5b4b1f;color:#ffe8a3}
.delay-cell{text-align:center}
.platform-cell{text-align:center}
a.btn-small{color:#8fb8f5;font-weight:700}#save176{margin:10px 0}#save176 select{width:100%;padding:10px;border-radius:9px;font-size:16px;margin:4px 0 8px}.slim176 .rrow{cursor:pointer}.slim176 .mark-btns{display:none}.slim176 .rrow.open176 .mark-btns,.slim176 .mark-btns:has(.board.active),.slim176 .mark-btns:has(.alight.active){display:flex}.slim176 #journalBar .journal-note.hint{display:none}.mark-btns{display:flex;gap:4px;margin-top:4px}
.u294 .mark-btns{flex-wrap:wrap;max-width:180px;gap:6px}.u294 .mark-btn.board,.u294 .mark-btn.alight{display:flex;align-items:center;gap:6px;flex:1 1 100%;min-height:38px;text-align:left}.mark-btn .l294{display:none}.u294 .mark-btn .l294{display:inline;font-size:13px;font-weight:700;color:#fff}.u294 .rrow:not(.open176) .mark-btn:not(.active){display:none!important}.u294 .mark-btn.active{transform:none}
#bar294{position:fixed;left:8px;right:8px;bottom:76px;max-width:560px;margin:0 auto;z-index:9997;background:#16304f;border:1px solid #4a7fc4;border-radius:14px;padding:10px 12px;box-shadow:0 10px 28px rgba(0,0,0,.5);font-size:14px;line-height:1.35}#bar294[hidden]{display:none}#bar294 .r294{display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;margin-top:8px}#bar294 .need{color:#ffd86b;font-weight:700}
.mark-btn.gzm{text-decoration:none;display:inline-flex;align-items:center;justify-content:center;background:#7a1f2b;border-color:#a33}
.toast{position:fixed;left:50%;top:14px;transform:translate(-50%,-20px);background:#1c2833;color:#fff;border:1px solid #0b57d0;border-radius:999px;padding:13px 22px;font-size:17px;font-weight:700;box-shadow:0 10px 30px rgba(0,0,0,.45);z-index:10000;opacity:0;pointer-events:none;transition:opacity .2s ease;max-width:calc(100vw - 24px);text-align:center}
.toast.show{opacity:1}
.mt-star{font-size:18px}
.mt-star.star-filled{color:#ffd400;text-shadow:0 0 6px rgba(255,212,0,.5)}
button.mt-star{background:transparent;border:0;color:#8fa6bf;cursor:pointer;padding:0 0 0 4px;vertical-align:middle;line-height:1}
.mark-btn{border:1.5px solid #8fa6bf;background:rgba(255,255,255,.08);border-radius:7px;padding:5px 8px;font-size:16px;cursor:pointer;opacity:1;line-height:1.2}
.mark-btn:hover{background:rgba(255,255,255,.16);border-color:#c3d3e5}
.mark-btn.active{border-color:#fff;background:var(--blue);box-shadow:0 0 0 2px rgba(11,87,208,.55),0 2px 10px rgba(11,87,208,.7);transform:scale(1.1)}
.last-station{margin-top:8px;padding-top:7px;border-top:1px solid var(--line)}
.last-line{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.journal-bar{margin:6px 0 4px}
.route-table{margin-bottom:150px}
.legend{margin:8px 0 0;font-size:12px;color:var(--muted)}
.legend summary{display:inline-block;cursor:pointer;list-style:none;padding:2px 9px;border:1px solid var(--line);border-radius:999px;user-select:none}
.legend summary::-webkit-details-marker{display:none}
.legend[open] summary{border-color:var(--cyan);color:var(--cyan)}
.legend .hint{margin-top:6px;font-size:12px}
.journal-note.hint{display:block;background:transparent;border:0;padding:2px 2px;font-size:12px;color:var(--muted)}
.journal-note{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:13px;color:#d8e2ee;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.journal-note a{color:var(--cyan)}
.journal-note.ok{border-color:rgba(93,211,158,.4);color:var(--green)}
.journal-note.warn{border-color:rgba(255,77,77,.4);color:var(--red)}
.journal-note .hint{color:var(--muted);font-size:12px}
.link-btn{background:transparent;border:0;color:var(--cyan);text-decoration:underline;cursor:pointer;font-size:12px;padding:0}
.float-save-btn{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9997;border:0;border-radius:999px;padding:13px 22px;background:var(--blue);color:#fff;font-weight:900;font-size:14.5px;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.45)}
.float-save-btn:hover{background:#084298}
.float-save-btn.done{background:var(--green);color:#0a2016}
.manual-save-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:100000;display:none;align-items:center;justify-content:center;padding:16px}
.manual-save-overlay.open{display:flex}
.manual-save-box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px;max-width:340px;width:100%;box-shadow:0 20px 50px rgba(0,0,0,.5);text-align:left}
.manual-save-box h3{margin:0 0 12px;font-size:16px;text-align:center}
.manual-save-box label{display:block;font-size:12px;color:var(--muted);margin:0 0 4px}
.manual-save-box input{width:100%;padding:10px 12px;border-radius:9px;border:1px solid var(--line);background:#1c2833;color:#fff;font-size:14px;margin-bottom:12px}
.manual-save-actions{display:flex;gap:10px}
.manual-save-actions button{flex:1}
.plat-num{font-size:20px;font-weight:800;line-height:1}
.plat-track{font-size:11px;color:var(--muted);margin-top:2px}
.err{background:#3b1d1d;border:1px solid #dc3545;color:#ffd6d6;border-radius:10px;padding:12px}.loader{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px auto;color:#d8e2ee}.train-loader{position:relative;width:120px;height:22px;overflow:hidden}.train-dot{position:absolute;left:-35px;top:1px;font-size:20px;animation:ride 1.35s linear infinite}.track{position:absolute;left:0;right:0;bottom:0;border-bottom:2px dashed #5c6b7a}@keyframes ride{0%{left:-35px}100%{left:125px}}.copy-note{font-size:12px;color:var(--muted);text-align:center;margin-top:6px}
@media(max-width:720px){body{padding:8px}.summary{grid-template-columns:1fr 1fr;gap:6px}.card{padding:7px 9px}.panel{padding:9px}
.rrow{grid-template-columns:70px 40px 1fr 56px;gap:6px;padding:9px 6px}
.rrow-head{grid-template-columns:70px 40px 1fr 56px;gap:6px;padding:0 6px 6px;font-size:10px}
@supports (grid-template-columns:subgrid){
.route-table{grid-template-columns:70px 40px minmax(0,max-content) 56px minmax(0,1fr);column-gap:6px}
.route-table>.rrow,.route-table>.rrow-head{grid-template-columns:subgrid;column-gap:6px}
}
.time{font-size:20px}
.delay-cell .time{font-size:16px}
.station-name{font-size:15px}
.badge{font-size:10px;padding:2px 6px}
.plat-num{font-size:17px}
.plat-track{font-size:10px}
.big{font-size:16px}.hint-cancelled{font-size:15px}}
</style>
<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "a3663c820f4e414ab15c7a64a8aa36ec"}'></script><!-- End Cloudflare Web Analytics -->
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon-180.png"><meta name="application-name" content="Czy zdążę?"><meta name="apple-mobile-web-app-title" content="Czy zdążę?"><script src="/pwa-install.js" defer></script>
</head>
<body>
<div class="wrap">
  <div id="status" class="status" data-i18n="train.statusIdle">Kliknij numer pociągu na tablicy albo na liście Moje pociągi.</div>
  <div id="content"></div>
</div>
<div id="bar294" role="status" hidden></div>
<button type="button" id="floatSaveBtn" class="float-save-btn" style="display:none"></button>
<div class="manual-save-overlay" id="manualSaveOverlay">
  <div class="manual-save-box">
    <h3 data-i18n="train.saveTitle">Zapisz przejazd</h3>
    <label for="manualTripName" data-i18n="train.tripNameLabel">Nazwa trasy (opcjonalnie)</label>
    <input type="text" id="manualTripName" placeholder="np. Wycieczka do Krakowa" data-i18n-attr="placeholder:train.tripNamePh">
    <label for="manualTripKm" data-i18n="train.kmLabel">Kilometraż (opcjonalnie)</label>
    <input type="text" inputmode="decimal" id="manualTripKm" placeholder="np. 45" data-i18n-attr="placeholder:train.kmPh">
    <div class="manual-save-actions">
      <button type="button" class="btn small secondary" onclick="closeManualSaveForm()" data-i18n="train.cancel">Anuluj</button>
      <button type="button" class="btn small" onclick="confirmManualSave()" data-i18n="train.save">Zapisz</button>
    </div>
  </div>
</div>
<script src="/i18n.js"></script>
<script src="/dostepnosc.js"></script>
<script src="/os337.js"></script><script src="/przewoznicy.js"></script>
<script src="/nazwy-pociagow.js?v=3" defer></script>
<script src="/burger-menu.js"></script>
<script src="/profile-sync.js"></script>
<script src="/tutorial.js"></script>
<script src="/survey.js"></script>
<script src="/bikes-near.js"></script>
<script>
// Tłumaczenia (i18n.js). Wartości ZAPISYWANE (nazwa trasy, tripType, etykieta
// ostatniego pociągu) zostają po polsku — T() tylko w tym, co na ekranie.
function T(k,p){return window.I18n?I18n.t(k,p):k}
function qs(name){return new URLSearchParams(location.search).get(name)||''}
function esc(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;')}
function shortTime(v){if(!v)return'';const m=String(v).match(/(\d{2}:\d{2})/);return m?m[1]:String(v)}
function setStatus(t){document.getElementById('status').textContent=t}
// Krótki dymek na środku ekranu — linijka statusu bywa latwa do przeoczenia.
let toastTimer=null;
function showToastNear(anchorEl,t){
  let el=document.getElementById('toast');
  if(!el){el=document.createElement('div');el.id='toast';el.className='toast';document.body.appendChild(el)}
  el.textContent=t;
  el.classList.remove('show');
  void el.offsetWidth;
  const vw=window.innerWidth;
  if(anchorEl&&anchorEl.getBoundingClientRect){
    const r=anchorEl.getBoundingClientRect();
    const left=Math.max(90,Math.min(vw-90,Math.round(r.left+r.width/2)));
    el.style.left=left+'px';
    if(r.top>70){el.style.top=Math.round(r.top-10)+'px';el.style.transform='translate(-50%,-100%)'}
    else{el.style.top=Math.round(r.bottom+10)+'px';el.style.transform='translate(-50%,0)'}
  }else{
    el.style.left='50%';el.style.top='14px';el.style.transform='translate(-50%,-20px)';
  }
  el.classList.add('show');
  if(toastTimer)clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{el.classList.remove('show')},2600);
}
function todayIso(){return new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Warsaw'})}
function nowMin(){const p=new Date().toLocaleTimeString('pl-PL',{timeZone:'Europe/Warsaw',hour:'2-digit',minute:'2-digit',hour12:false}).split(':').map(Number);return p[0]*60+p[1]}
function warsawToday(){return new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Warsaw'})}
function dayDiff(a,b){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(b||'')))return 0;const d=Math.round((Date.parse(a)-Date.parse(b))/86400000);return Math.abs(d)<=2?d:0}
// minuty od północy dnia kursu: północ na trasie (godzina planowa cofa się o > 60 min) → +1440
function absMins(stations){let off=0,last=null;return stations.map(s=>{const p=toMin(s.plannedTime);if(p!=null){if(last!=null&&p<last-60)off++;last=p}let t=toMin(s.actualTime||s.plannedTime);if(t==null)return null;if(p!=null&&t<p-720)t+=1440;else if(p!=null&&t>p+720)t-=1440;return t+off*1440})}
function toMin(t){const s=shortTime(t);const m=s.match(/^(\d{2}):(\d{2})$/);return m?Number(m[1])*60+Number(m[2]):null}
function delayClass(d){if(d>=20)return'high';if(d>10)return'mid';if(d>0)return'low';return'zero'}
function partialCancelSection(data,route){
  const re=/odwoła|odwoł|nie kursuje|komunikacj\S* zastępcz/i;
  for(const d of (Array.isArray(data.disruptions)?data.disruptions:[])){
    if(!d||!re.test(String(d.message||''))||!Array.isArray(d.stations)||!d.stations.length)continue;
    const set=new Set(d.stations.map(normStation));let lo=-1,hi=-1;
    route.forEach((s,k)=>{if(set.has(normStation(s.stationName))){if(lo<0)lo=k;hi=k;}});
    // TODO 171: autobus zastępczy zapisany w rozkładzie na całym odcinku — to nie odwołanie
    if(lo>=0&&hi>lo&&!/odwoł|nie kursuje/i.test(d.message)){let all=true;for(let k=lo;k<hi;k++)if(!((route[k].bus&2)||(route[k+1].bus&1)))all=false;if(all)continue}
    if(lo>=0&&hi>lo)return {from:route[lo].stationName,to:route[hi].stationName,zka:/zastępcz/i.test(d.message)};
  }
  return null;
}
function likelyCancelledTrain(data,route){
  const dg=data.diag||{};
  if(dg.opsOk!==false||!/404/.test(String(dg.opsError||''))||dg.altUnsure||data.lastConfirmedStation||route.some(s=>s.status==='confirmed')||!route.length)return false;
  const day=String(data.operatingDate||''),t=toMin(route[0].plannedDeparture||route[0].plannedTime);
  if(!day||t==null)return false;
  return day===todayIso()&&nowMin()>=t-60; // tylko dziś (starsze dane wygasają); PLK ma dane ok. 2–3 h przed startem
}
function statusHuman(code){
  const c=String(code||'').trim().toUpperCase();
  if(!c) return [T('train.stNone'),''];
  if('PSCXORZ'.indexOf(c)>=0&&c.length===1) return [T('train.st'+c),T('train.stCode',{code:c})];
  return [T('train.stUnknown'),T('train.stCode',{code:c})];
}
function detailsParams(){const p=new URLSearchParams();['date','scheduleId','scheduledId','orderId','trainOrderId','stationId','station','category','name','destination'].forEach(k=>{const v=qs(k);if(v)p.set(k,v)});return p}
function portalUrl(train){return 'https://portalpasazera.pl/ZnajdzPociag'}
// Opóźnienie/status stacji liczymy WYŁĄCZNIE na podstawie s.status/s.delay
// zwróconych przez /api/train-details — ten sam, jeden serwerowy punkt
// prawdy używany przez moje-pociagi i tę stronę. Wcześniej ta
// strona liczyła to sama, osobno, bezpośrednio z surowych danych PLK
// (bez sprawdzania isConfirmed, bez uwzględnienia oficjalnego pola
// departureDelayMinutes/arrivalDelayMinutes z PLK) — stąd rozjazdy typu
// "PLK pokazuje punktualnie, u nas +1 min" dla tego samego pociągu.
// Stacja z postojem (np. Zawiercie) ma OSOBNY planowy przyjazd i
// odjazd — pokazujemy oba, jeden pod drugim, każdy z własnym,
// niezależnie przeliczonym opóźnieniem i przekreślonym planem, gdy
// różni się od faktycznego czasu. Stacja początkowa/końcowa ma tylko
// jedno z nich (druga wartość jest wtedy pusta).
// Układ jak w Portalu Pasażera, bez etykiet: dla każdej stacji dwa wiersze —
// przybycie wyżej, odjazd niżej. Bez opóźnienia tylko godzina planowa; z
// opóźnieniem: mała, szara, przekreślona godzina planowa, a pod nią
// godzina aktualna/prognozowana w nawiasie, w kolorze wg gradientu opóźnień.
// Stacja początkowa/końcowa ma tylko jeden wiersz.
function timeRow(real,planned,delay,state){
  if(!planned)return '';
  const d=Math.max(0,Number(delay)||0);
  if(!(real&&real!==planned&&d>0)){
    return '<div class="time '+(state==='future'?'future':'ok')+'">'+esc(planned)+'</div>';
  }
  return '<div class="plan-small plan-strike">'+esc(planned)+'</div><div class="time delay-'+delayClass(d)+'">('+esc(real)+')</div>';
}
// ===== TODO 128 (27.11, profil autora; dla wszystkich od 27.11 16:00): PLK podaje przyczynę opóźnienia, ale gdy pociąg
// stał dłużej na stacji, bo czekał na spóźniony pociąg przesiadkowy (26.11: S8 40423 czekał na S1 40921, a PLK pisało
// „Awaria urządzeń sterowania ruchem”), dopisujemy naszą uwagę. Stacja: tam, gdzie pociąg zyskał ≥ 2 min postoju.
// Kandydaci: tablica przyjazdów tej stacji (/api/departures, 1 zapytanie z pamięci podręcznej) — pociąg, który przyjechał
// spóźniony 0–6 min przed faktycznym odjazdem, a planowo 3–15 min przed planowym. Statystyka czekania tylko wzmacnia pewność.
function waitCauseOn(){if(Date.now()>=Date.parse("2026-11-27T16:00:00+01:00"))return true;try{return localStorage.getItem('showVersionBadge')==='1'}catch(e){return false}}
async function waitCause(data,stations){
  try{
    if(!waitCauseOn()||!data||!Array.isArray(stations))return;
    // stacje, na których postój wydłużył się o ≥ 2 min — po kolei wzdłuż trasy, najwyżej 3 (po 1 zapytaniu o tablicę)
    // (poprawka 27.11: wcześniej tylko stacja z największym wydłużeniem — 40423 stał dłużej w Kaletach, Chorzów pomijany)
    const picks=[];
    stations.forEach(function(st,i){
      if(st.status!=='confirmed'||!st.plannedDeparture)return;
      const dd=Number(st.departureDelay||0),ad=i>0?Number(st.arrivalDelay||0):0,gain=dd-ad;
      if(gain>=2&&dd>=2)picks.push({st:st,gain:gain,dd:dd});
    });
    if(!picks.length)return;
    const ws=await fetch('/data/czekanie.json').then(r=>r.ok?r.json():null).catch(()=>null);
    // 30.11 (TODO 39): od 13.12 nowy rozkład — pary pociągów sprzed zmiany pomijamy (numery zmieniają właściciela, np. 40126)
    const wsToday=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date()),wsPairsOk=!(ws&&wsToday>='2026-12-13'&&String(ws.paryOd||ws.od||'')<'2026-12-13');
    const me=String(data.trainNumber||'').trim(),rows=[];
    for(const pick of picks.slice(0,3)){
      const S=pick.st.stationName,pd=toMin(pick.st.plannedDeparture);if(pd==null)continue;
      const ad=pd+pick.dd,t0=(pd-20+1440)%1440;
      const q=new URLSearchParams({station:S,date:String(data.operatingDate||''),time:String(Math.floor(t0/60)).padStart(2,'0')+':'+String(t0%60).padStart(2,'0'),limit:'40',arrivals:'1'});
      const bd=await fetch('/api/departures?'+q.toString()).then(r=>r.ok?r.json():null).catch(()=>null);
      const deps=bd&&Array.isArray(bd.departures)?bd.departures:[];
      let best=null;
      deps.forEach(function(F){
        if(!F.plannedArrivalTime||!F.arrivalTime||String(F.train)===me||F.status==='X')return;
        const fp=toMin(F.plannedArrivalTime),fr=toMin(F.arrivalTime);if(fp==null||fr==null)return;
        const plan=pd-fp,late=fr-fp,gap=ad-fr;
        if(plan<3||plan>15||late<2||gap<0||gap>6||fr<=pd)return;
        const pair=ws&&wsPairsOk&&ws.pary&&ws.pary[S+'|'+me+'|'+F.train];
        const sc=(pair&&pair[1]>0?10:0)-gap;
        if(!best||sc>best.sc)best={F:F,late:late,sc:sc};
      });
      if(!best)continue;
      const F=best.F,lbl=((F.category||'')+' '+F.train+(F.name?' '+F.name:'')).trim();
      let txt=T('train.waitCause',{s:S,f:lbl,t:shortTime(F.arrivalTime),d:best.late,w:pick.gain});
      if(txt==='train.waitCause')txt='ℹ️ Prawdopodobnie czekał na stacji '+S+' na opóźniony '+lbl+' (przyjazd '+shortTime(F.arrivalTime)+', +'+best.late+' min) — postój dłuższy o '+pick.gain+' min. Nasza ocena z tablicy przyjazdów, nie informacja PLK.';
      rows.push('<div class="disruption-row" style="color:#cfe0f5;margin-top:6px">'+esc(txt)+'</div>');
    }
    if(!rows.length)return;
    const box=document.querySelector('.disruption-note');
    if(box)box.insertAdjacentHTML('beforeend',rows.join(''));
    else{const c=document.getElementById('content'),p=c&&c.querySelector('.panel');if(p)p.insertAdjacentHTML('afterend','<div class="panel disruption-note">'+rows.join('')+'</div>');}
  }catch(e){}
}
// ===== TODO 141 (3.12, profil autora): „zwykle odrabia X min” — z naszych tablic (data/odrabianie.json, skrypt
// notatki/skrypty/odrabianie.mjs): pociąg odjechał dziś z A z opóźnieniem ≥ 2, a z A do B (jeszcze przed nim) zwykle nadrabia
// ≥ 2 min (≥ 5 dni z opóźnieniem). Prognozy PLK nie przewidują odrabiania (notatka rg3066) — dopisek tylko, gdy PLK prognozuje więcej.
function recoveryOn(){/* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ return true}
async function recoveryNote(data,stations){
  try{
    if(!recoveryOn()||!data||!Array.isArray(stations))return;
    let L=-1;stations.forEach(function(s,i){if(s.status==='confirmed')L=i});
    if(L<0||L>=stations.length-1)return;
    const od=await fetch('/data/odrabianie.json').then(r=>r.ok?r.json():null).catch(()=>null);
    if(!od||!od.pary)return;
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date());
    if(today>='2026-12-13'&&String(od.do||'')<'2026-12-13')return;   // nowy rozkład — statystyki sprzed zmiany nie pasują
    const me=String(data.trainNumber||'').trim();let best=null;
    for(let a=L;a>=0;a--){
      const A=stations[a],dA=Number(A.departureDelay);if(!A.plannedDeparture||!(dA>=2))continue;
      for(let b=L+1;b<stations.length;b++){
        const p=od.pary[me+'|'+A.stationName+'|'+stations[b].stationName];
        if(p){best={a:a,b:b,p:p,dA:dA};break;}
      }
      if(best)break;
    }
    if(!best)return;
    const A=stations[best.a],B=stations[best.b],x=best.p[1],e=Math.max(0,best.dA-x);
    const plk=Number(B.forecastArrivalDelay!=null?B.forecastArrivalDelay:best.dA);
    if(!(plk>e))return;
    const pa=toMin(B.plannedArrival);if(pa==null)return;
    const t=(pa+e)%1440,tt=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
    const prm={a:A.stationName,b:B.stationName,x:x,k:best.p[2],n:best.p[0],d:od.dni||'',t:tt,e:e,p:plk};
    let txt=T('train.recovery',prm);
    if(txt==='train.recovery')txt='⏱️ Zwykle odrabia na odcinku '+prm.a+' → '+prm.b+' ok. '+x+' min (tak było w '+prm.k+' z '+prm.n+' dni z opóźnieniem; nasze tablice z '+prm.d+' dni). Możliwy przyjazd: '+prm.b+' ok. '+tt+(e>0?' (+'+e+')':'')+' — PLK prognozuje +'+plk+'. Nasza ocena, nie informacja PLK.';
    // dobra wiadomość — osobna, neutralna ramka (nie czerwona ramka utrudnień)
    const html='<div class="panel recovery-note" style="border:1px solid #2b6cb0;background:rgba(56,189,248,.08);color:#cfe0f5;font-size:14px;line-height:1.45">'+esc(txt)+'</div>';
    const c=document.getElementById('content'),anchor=(c&&c.querySelector('.disruption-note'))||(c&&c.querySelector('.panel'));
    if(anchor&&!c.querySelector('.recovery-note'))anchor.insertAdjacentHTML('afterend',html);
  }catch(e){}
}
function renderTime(s,state){
  const conf=s.status==='confirmed';
  // Stacja zaliczona: fakt. Niezaliczona: prognoza PLK (jeśli jest).
  const arr=conf?timeRow(s.actualArrival||'',s.plannedArrival,s.arrivalDelay,state):timeRow(s.forecastArrival||'',s.plannedArrival,s.forecastArrivalDelay,state);
  const dep=conf?timeRow(s.actualDeparture||'',s.plannedDeparture,s.departureDelay,state):timeRow(s.forecastDeparture||'',s.plannedDeparture,s.forecastDepartureDelay,state);
  if(sameTimes(s))return '<div class="time-rows"><div class="trow">'+dep+'</div></div>';
  if(arr||dep){
    return '<div class="time-rows">'+(arr?'<div class="trow">'+arr+'</div>':'')+(dep?'<div class="trow">'+dep+'</div>':'')+'</div>';
  }
  return '<div class="time-rows"><div class="trow">'+timeRow(conf?(s.actualTime||''):'',s.plannedTime,s.delay,state)+'</div></div>';
}
// Kolumna opóźnień w tym samym układzie dwóch wierszy co kolumna godzin
// (przyjazd nad odjazdem) — dokładnie jak na tablicy głównej, żeby wartość
// stała w linii z godziną, której dotyczy. Puste miejsce zamiast "0" jest
// niewidoczne (nie zajmuje 0px), tylko po to, by wiersze się nie rozjechały.
function delayCell(d){
  const n=Math.max(0,Number(d)||0);
  if(!(n>0))return '<div class="trow"><div class="time" style="visibility:hidden">0</div></div>';
  return '<div class="trow"><div class="plan-small plan-strike" style="visibility:hidden">00:00</div><div class="time delay-'+delayClass(n)+'">+'+n+'</div></div>';
}
// TODO 114 (profil autora)
function n114(){return !!(window.N114&&N114())}
// B4: przyjazd i odjazd o tej samej godzinie (i z tym samym opóźnieniem) → jedna godzina
function sameTimes(s){
  if(!n114())return false;
  const c=s.status==='confirmed';
  const a=c?timeRow(s.actualArrival||'',s.plannedArrival,s.arrivalDelay,'ok'):timeRow(s.forecastArrival||'',s.plannedArrival,s.forecastArrivalDelay,'ok');
  const d=c?timeRow(s.actualDeparture||'',s.plannedDeparture,s.departureDelay,'ok'):timeRow(s.forecastDeparture||'',s.plannedDeparture,s.forecastDepartureDelay,'ok');
  return !!a&&a===d;
}
function renderDelayCol(s){
  const conf=s.status==='confirmed';
  if(sameTimes(s))return '<div class="time-rows">'+delayCell(conf?s.departureDelay:s.forecastDepartureDelay)+'</div>';
  const ad=conf?s.arrivalDelay:s.forecastArrivalDelay;
  const dd=conf?s.departureDelay:s.forecastDepartureDelay;
  if(s.plannedArrival||s.plannedDeparture){
    return '<div class="time-rows">'+(s.plannedArrival?delayCell(ad):'')+(s.plannedDeparture?delayCell(dd):'')+'</div>';
  }
  return '<div class="time-rows">'+delayCell(conf?s.delay:0)+'</div>';
}
function loading(train){document.getElementById('content').innerHTML='<div class="panel"><div class="loader"><div class="train-loader"><div class="track"></div><div class="train-dot">🚆</div></div><strong>'+esc(T('train.loading',{train:train}))+'</strong></div><div class="copy-note">'+esc(T('train.loadingNote'))+'</div></div>'}

// Link bez identyfikatorów kursu (np. karta w „Moich pociągach” stuknięta w trakcie ładowania): sami szukamy kursu
// po numerze i stacji, tak jak robi to lista. Przy błędzie wracamy do przeszukania tablicy stacji.
async function lookupCourseByNumber(train,idp){
  const station=idp.get('station')||'';
  if(!station)return null;
  const date=idp.get('date')||todayIso();
  try{
    setStatus(T('train.searchingCourse',{train:train,date:date}));
    const r=await fetch('/api/v2/smart-lookup?'+new URLSearchParams({train:train,station:station,date:date}).toString(),{headers:{Accept:'application/json'}});
    const j=await r.json();
    if(!j||!j.ok||!j.scheduleId||!j.orderId)return null;
    return {schedule:j.scheduleId,order:j.orderId,trainOrderId:j.trainOrderId||'',station:station,stationId:idp.get('stationId')||j.stationId||'',date:date};
  }catch(e){return null}
}
async function findCourseFromOpenedContext(train,idp){
  const station=idp.get('station')||qs('station')||'';
  const stationId=idp.get('stationId')||qs('stationId')||'';
  const date=idp.get('date')||qs('date')||todayIso();
  if(!station&&!stationId)return null;
  const params=new URLSearchParams({station:station||stationId,date:date,time:'00:00',limit:'300'});
  if(plkEco())params.set('lite','1');
  setStatus(T('train.searchingCourse',{train:train,date:date}));
  const r=await fetch('/api/departures?'+params.toString(),{headers:{Accept:'application/json'}});
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||data.details||'HTTP '+r.status);
  const deps=Array.isArray(data.departures)?data.departures:[];
  const hit=deps.find(d=>String(d.train||d.trainNumber||d.number||'')===String(train));
  if(!hit)return null;
  const schedule=hit.scheduleId||hit.scheduledId||hit.scheduleID||hit.routeId||'';
  const order=hit.orderId||hit.orderID||'';
  if(!schedule||!order)return null;
  return {dep:hit,schedule,order,trainOrderId:hit.trainOrderId||hit.trainOrderID||'',station:station||data.station?.name||'',stationId:stationId||data.station?.id||'',date};
}
const AUTO_REFRESH_MS=5*60*1000,RUNNING_REFRESH_MS=2*60*1000,RETURN_REFRESH_MS=60*1000;
let autoRefreshTimer=null;
let lastTrainFetchAt=0;
let lastTrainArgs=null;

// ============ Dzienniczek podróży ============
// Wpis = konkretny przejazd (data + kurs + stacja wsiadania/wysiadania).
// Trzymany lokalnie, synchronizowany przez profil (token) jak reszta
// danych w tej aplikacji — ten sam wzorzec co listy pociągów w v2.
const JOURNAL_KEY='dziennikPodrozy';
const PLAN_KEY='dziennikPlanPodrozy';
const TYPICAL_TRIPS_KEY='dziennikTrasyTypowe';
// Ten sam klucz co w /dziennik/ (localStorage jest wspólny dla całej
// domeny) — jeśli usuniemy wpis planu TUTAJ, a chwilę potem użytkownik
// przełączy się na kartę z dzienniczkiem, jego refreshFromProfile() musi
// wiedzieć, że ten wpis został właśnie usunięty, a nie przywracać go ze
// starego stanu profilu, który jeszcze nie dogonił tego usunięcia.
const PLAN_REMOVED_KEY='dziennikPlanUsunieteOstatnio';
const PLAN_REMOVED_GRACE_MS=2*60*1000;
function getRecentlyRemovedPlanKeys(){
  let v;
  try{v=JSON.parse(localStorage.getItem(PLAN_REMOVED_KEY))}catch(e){v=null}
  if(!Array.isArray(v))return[];
  const now=Date.now();
  const fresh=v.filter(e=>now-e.at<PLAN_REMOVED_GRACE_MS);
  if(fresh.length!==v.length){try{localStorage.setItem(PLAN_REMOVED_KEY,JSON.stringify(fresh))}catch(e){}}
  return fresh;
}
function markPlanEntryRemoved(key){
  const list=getRecentlyRemovedPlanKeys().filter(e=>e.key!==key);
  list.push({key:key,at:Date.now()});
  try{localStorage.setItem(PLAN_REMOVED_KEY,JSON.stringify(list))}catch(e){}
}
let currentTrainData=null,currentStations=[];
let markBoardIdx=null,markAlightIdx=null,markMode=null;

function getJournalEntries(){try{const v=JSON.parse(localStorage.getItem(JOURNAL_KEY));return Array.isArray(v)?v:[]}catch{return[]}}
// Zwraca true/false zamiast po cichu wywalać się w localStorage.setItem
// (pełny magazyn, tryb prywatny w niektórych przeglądarkach) — bez tego
// przycisk "Dodaj do dzienniczka" po prostu nic nie robił i wpis ginął,
// a użytkownik nie miał jak się o tym dowiedzieć.
function saveJournalEntries(list){
  try{
    const n0=getJournalEntries().length;   // TODO 159: licznik dodanych wpisów (bieg pociągu)
    localStorage.setItem(JOURNAL_KEY,JSON.stringify(list));
    if(list.length>n0&&window.Usage)Usage.hit('act.journalAdd_train');
  }catch(e){
    return false;
  }
  // pushBeacon (nie zwykły push) — użytkownik często zaraz po zapisie
  // przechodzi na tablicę sprawdzić wynik; sendBeacon dostarcza zapis do
  // profilu nawet wtedy, gdy zwykłe zapytanie zostałoby przerwane nawigacją.
  if(window.ProfileSync){
    if(ProfileSync.pushBeacon)ProfileSync.pushBeacon({journalEntries:list});
    else ProfileSync.push({journalEntries:list});
    // sendBeacon NIE daje żadnego potwierdzenia dostarczenia — tylko "udało
    // się zakolejkować", nie "serwer to dostał". Niektóre przeglądarki (np.
    // Firefox z ochroną przed śledzeniem) potrafią go po cichu zablokować,
    // więc "✓ Zapisano" widoczne od razu po zapisie lokalnym może się mijać
    // z prawdą. Kilka sekund później sprawdzamy naprawdę i w razie potrzeby
    // próbujemy ponownie zwykłym zapytaniem (to jedyny sposób na realne
    // potwierdzenie — sendBeacon go nie daje).
    scheduleJournalSyncVerification(list);
  }
  return true;
}
let journalVerifyTimer=null;
function scheduleJournalSyncVerification(expectedList){
  if(!(window.ProfileSync&&ProfileSync.getToken()))return;
  if(journalVerifyTimer)clearTimeout(journalVerifyTimer);
  journalVerifyTimer=setTimeout(async function(){
    journalVerifyTimer=null;
    try{
      const profile=await ProfileSync.pull();
      const remoteKeys=new Set(((profile&&profile.journalEntries)||[]).map(function(e){return e._key}));
      const missing=expectedList.filter(function(e){return !remoteKeys.has(e._key)});
      if(!missing.length)return;
      const ok=await ProfileSync.push({journalEntries:getJournalEntries()});
      if(!ok){
        showJournalSaveError(T('train.syncFailed'));
      }
    }catch(e){}
  },4000);
}
function showJournalSaveError(msg){
  const el=document.getElementById('journalSaveError');
  if(!el)return;
  if(msg){el.textContent='⚠️ '+msg;el.style.display='block'}else{el.style.display='none';el.textContent=''}
}
function getTypicalTrips(){
  let v;
  try{v=JSON.parse(localStorage.getItem(TYPICAL_TRIPS_KEY))}catch(e){v=null}
  if(Array.isArray(v))return v;
  if(v&&typeof v==='object')return['domPraca','pracaDom'].filter(id=>v[id]).map(id=>Object.assign({id},v[id]));
  return[];
}
function normStation(s){return String(s||'').trim().toLowerCase()}
function toMinutesJ(t){const m=String(t||'').match(/(\d{1,2}):(\d{2})/);return m?Number(m[1])*60+Number(m[2]):null}
function durationMinJ(fromT,toT){const a=toMinutesJ(fromT),b=toMinutesJ(toT);if(a==null||b==null)return null;let d=b-a;if(d<0)d+=1440;return d}
function journeyKey(date,scheduleId,orderId,boardStation,alightStation){return[date,scheduleId||'',orderId||'',normStation(boardStation),normStation(alightStation)].join('|')}
// Ten sam przejazd = ten sam _key ALBO ta sama data, numer pociągu i para
// stacji — klucze z różnych dróg dodawania (bieg pociągu, planer) bywały
// różne i ten sam przejazd lądował w dzienniczku dwa razy. Przy powtórce
// podmieniamy istniejący wpis (zachowując jego _key) zamiast dokładać nowy.
function sameJourney(a,b){
  return a._key===b._key||(a.date===b.date&&String(a.trainNumber||'')===String(b.trainNumber||'')&&
    normStation(a.boardStation)===normStation(b.boardStation)&&normStation(a.alightStation)===normStation(b.alightStation));
}
function upsertJournalEntry(list,entry){
  const i=list.findIndex(e=>sameJourney(e,entry));
  if(i>=0){entry._key=list[i]._key;list[i]=entry}else list.push(entry);
  return list;
}
function findExistingEntry(date,scheduleId,orderId,boardStation,alightStation){
  const key=journeyKey(date,scheduleId,orderId,boardStation,alightStation);
  return getJournalEntries().find(e=>e._key===key)||null;
}
// Plan podróży = przejazdy zaznaczone (🚏/🏁) na kursie, który jeszcze nie
// dotarł do stacji wysiadania — dzienniczek wymaga potwierdzonych danych, więc
// taki przejazd trzymamy osobno, dopóki ktoś go ręcznie nie potwierdzi (albo
// odrzuci) na /dziennik/. Pozwala to ocenić z wyprzedzeniem, czy planowana
// trasa (z przesiadkami) w ogóle się spina.
// Starsze zapisy (sprzed poprawki w savePlannedTrip, która nie sprawdzała
// _key przed dołożeniem wpisu) mogły zduplikować ten sam przejazd —
// pokazujemy tylko ostatni wpis na klucz, bez zmiany kolejności pierwszego
// wystąpienia. Samo się naprawia przy najbliższym zapisie listy.
function getPlannedTrips(){
  let v;
  try{v=JSON.parse(localStorage.getItem(PLAN_KEY))}catch(e){v=null}
  if(!Array.isArray(v))return[];
  const seen=new Map();
  v.forEach(function(e){if(e&&e._key)seen.set(e._key,e)});
  return[...seen.values()];
}
function savePlannedTrips(list){
  try{localStorage.setItem(PLAN_KEY,JSON.stringify(list))}catch(e){return false}
  if(window.ProfileSync){
    if(ProfileSync.pushBeacon)ProfileSync.pushBeacon({plannedTrips:list});
    else ProfileSync.push({plannedTrips:list});
  }
  return true;
}
function findExistingPlan(date,scheduleId,orderId,boardStation,alightStation){
  const key=journeyKey(date,scheduleId,orderId,boardStation,alightStation);
  return getPlannedTrips().find(e=>e._key===key)||null;
}
function buildPlannedEntry(data,stations,boardIdx,alightIdx,tripMeta){
  const b=stations[boardIdx],a=stations[alightIdx];
  return{
    date:data.operatingDate,
    trainNumber:data.trainNumber||data.train||'',
    category:data.category||'',
    boardStation:b.stationName,
    alightStation:a.stationName,
    plannedDeparture:b.plannedDeparture||b.plannedTime,
    plannedArrival:a.plannedArrival||a.plannedTime,
    tripLabel:tripMeta?tripMetaName(tripMeta):'',
    legNumber:tripMeta?tripMeta.legNumber:null,
    distanceKm:tripMeta?tripMetaKm(tripMeta):kmAlongRoute(stations,boardIdx,alightIdx),
    scheduleId:data.scheduleId,
    orderId:data.orderId,
    _key:journeyKey(data.operatingDate,data.scheduleId,data.orderId,b.stationName,a.stationName),
    createdAt:new Date().toISOString()
  };
}
function savePlannedTrip(){
  if(!currentTrainData||markBoardIdx==null||markAlightIdx==null||markAlightIdx<=markBoardIdx)return;
  const meta=typicalMetaForMarks();
  const entry=buildPlannedEntry(currentTrainData,currentStations,markBoardIdx,markAlightIdx,meta);
  const list=getPlannedTrips();
  // Ten sam przejazd dodany dwa razy (np. kliknięcie "Dodaj" po powrocie z
  // przypomnienia na tablicy, powtórzone przez pomyłkę) ma TEN SAM _key —
  // nadpisujemy istniejący wpis zamiast dokładać duplikat.
  const idx=list.findIndex(function(e){return e._key===entry._key});
  if(idx>=0)list[idx]=entry;else list.push(entry);
  savePlannedTrips(list);
  renderJournalBar();
}
function removePlannedTrip(key){
  markPlanEntryRemoved(key);
  savePlannedTrips(getPlannedTrips().filter(e=>e._key!==key));
  renderJournalBar();
}
// Wcześniejsze wersje zapisywały płaskie board/alight (jeden odcinek) —
// czytamy taki stary zapis jako sam odcinek 1, żeby nic nie zniknęło.
function normalizeTrip(trip){
  if(!trip)return null;
  if(trip.leg1)return trip;
  if(trip.board&&trip.alight)return Object.assign({},trip,{leg1:{board:trip.board,alight:trip.alight},leg2:null});
  return trip;
}
function matchTypicalTrip(stations){
  const trips=getTypicalTrips();
  for(const raw of trips){
    const trip=normalizeTrip(raw);
    if(!trip)continue;
    for(const legNumber of[1,2]){
      const leg=legNumber===1?trip.leg1:trip.leg2;
      if(!leg||!leg.board||!leg.alight)continue;
      const bi=stations.findIndex(s=>normStation(s.stationName)===normStation(leg.board));
      const ai=stations.findIndex(s=>normStation(s.stationName)===normStation(leg.alight));
      if(bi>=0&&ai>bi)return{id:trip.id,trip,leg,legNumber,boardIdx:bi,alightIdx:ai};
    }
  }
  return null;
}
function canSaveJourney(stations,alightIdx){return alightIdx!=null&&stations[alightIdx]&&stations[alightIdx].status==='confirmed'}
// Nazwa i kilometraż wpisu z trasy typowej — każdy odcinek przesiadki ma
// własne km (leg.distanceKm), a nazwa (np. "do pracy") jest wspólna dla
// odcinków. Starsze trasy miały jeden kilometraż całości, który ma sens
// tylko bez przesiadki — przy przesiadce lepiej zostawić pusto niż wpisać
// pełną trasę przy każdym odcinku.
function tripMetaName(tripMeta){
  return tripMeta.trip.name||'trasa';
}
function tripMetaKm(tripMeta){
  const leg=tripMeta.leg;
  if(leg&&leg.distanceKm!=null&&leg.distanceKm!=='')return Number(leg.distanceKm);
  if(!tripMeta.trip.leg2&&tripMeta.trip.distanceKm)return Number(tripMeta.trip.distanceKm);
  return null;
}
// Km „zapamiętane raz”: bez trasy typowej bierzemy km z ostatniego wpisu dzienniczka z tą samą parą stacji
// (w obie strony). Dla wszystkich od v5.68.
function kmFromJournal(board,alight){
  const b=normStation(board),a=normStation(alight);let best=null;
  getJournalEntries().forEach(function(e){
    if(!e||e.distanceKm==null||e.distanceKm===''||e.mode==='gzm')return;
    const eb=normStation(e.boardStation),ea=normStation(e.alightStation);
    if(!((eb===b&&ea===a)||(eb===a&&ea===b)))return;
    const at=String(e.date||'')+String(e.createdAt||'');
    if(!best||at>best.at)best={at:at,km:Number(e.distanceKm)};
  });
  return best&&isFinite(best.km)?best.km:null;
}
// TODO 237 (notatka 15.12): km pary stacji z ulubionych tras (w obie strony) albo z dzienniczka.
function kmPairJ(board,alight){
  const b=normStation(board),a=normStation(alight);
  for(const raw of getTypicalTrips()){
    const t=normalizeTrip(raw);if(!t)continue;
    for(const l of[t.leg1,t.leg2]){
      if(!l||!l.board||!l.alight)continue;
      const lb=normStation(l.board),la=normStation(l.alight);
      if(!((lb===b&&la===a)||(lb===a&&la===b)))continue;
      const km=l.distanceKm!=null&&l.distanceKm!==''?Number(l.distanceKm):(!t.leg2&&t.distanceKm?Number(t.distanceKm):null);
      if(km!=null&&isFinite(km))return km;
    }
  }
  return kmFromJournal(board,alight);
}
// TODO 237: przejazd bez przesiadki przez stację, na której zwykle się przesiadasz (TG → Chorzów Batory → Katowice) —
// gdy całej pary nie znamy, sumujemy znane odcinki między stacjami na trasie TEGO pociągu (najmniej kawałków).
function kmAlongRoute(stations,bi,ai){
  if(!Array.isArray(stations)||bi==null||ai==null||!(ai>bi)||!stations[bi]||!stations[ai])return null;
  const direct=kmFromJournal(stations[bi].stationName,stations[ai].stationName);
  if(direct!=null)return direct;
  const best={};best[bi]={km:0,n:0};
  for(let i=bi+1;i<=ai;i++)for(let j=bi;j<i;j++){
    if(!best[j]||!stations[j]||!stations[i])continue;
    const k=kmPairJ(stations[j].stationName,stations[i].stationName);
    if(k==null)continue;
    const c={km:best[j].km+k,n:best[j].n+1};
    if(!best[i]||c.n<best[i].n)best[i]=c;
  }
  return best[ai]&&best[ai].n>=1?Math.round(best[ai].km*1000)/1000:null;
}
function buildJournalEntry(data,stations,boardIdx,alightIdx,tripMeta){
  const b=stations[boardIdx],a=stations[alightIdx];
  const plannedDep=b.plannedDeparture||b.plannedTime;
  const actualDep=(b.status==='confirmed'?(b.actualDeparture||b.actualTime):'')||plannedDep;
  const plannedArr=a.plannedArrival||a.plannedTime;
  const actualArr=(a.status==='confirmed'?(a.actualArrival||a.actualTime):'')||plannedArr;
  const delay=a.status==='confirmed'?(typeof a.arrivalDelay==='number'?a.arrivalDelay:(a.delay||0)):0;
  return{
    date:data.operatingDate,
    trainNumber:data.trainNumber||data.train||'',
    category:data.category||'',
    boardStation:b.stationName,
    alightStation:a.stationName,
    plannedDeparture:plannedDep,
    actualDeparture:actualDep,
    plannedArrival:plannedArr,
    actualArrival:actualArr,
    delayMinutes:delay,
    plannedDurationMin:durationMinJ(plannedDep,plannedArr),
    actualDurationMin:durationMinJ(actualDep,actualArr),
    tripType:tripMeta?tripMeta.id:'inna',
    tripLabel:tripMeta?tripMetaName(tripMeta):'',
    legNumber:tripMeta?tripMeta.legNumber:null,
    distanceKm:tripMeta?tripMetaKm(tripMeta):kmAlongRoute(stations,boardIdx,alightIdx),
    scheduleId:data.scheduleId,
    orderId:data.orderId,
    _key:journeyKey(data.operatingDate,data.scheduleId,data.orderId,b.stationName,a.stationName),
    createdAt:new Date().toISOString()
  };
}
function updateMarkButtons(){
  document.querySelectorAll('.mark-btn.board').forEach(function(b){b.classList.toggle('active',s176.kb&&Number(b.dataset.idx)===markBoardIdx)});
  document.querySelectorAll('.mark-btn.alight').forEach(function(b){b.classList.toggle('active',s176.ka&&Number(b.dataset.idx)===markAlightIdx)});
}
// Zaznaczenie wsiadania/wysiadania dla pociągu, który jeszcze nie jedzie,
// trzymamy per kurs w localStorage — PLK po prostu nie ma jeszcze danych
// rzeczywistych (bo nic się jeszcze nie wydarzyło), więc zapis do
// dzienniczka i tak czeka na dotarcie do stacji wysiadania. Bez tego
// zamknięcie karty przed zakończeniem kursu gubiło zaznaczenie — trzeba
// było zaznaczać od nowa, wracając wieczorem sprawdzić, czy już można
// zapisać.
function courseMarkKey(data){return 'dziennikZaznaczenie_'+data.scheduleId+'_'+data.orderId+'_'+data.operatingDate}
function saveMarksToStorage(){
  if(!currentTrainData)return;
  try{
    const markKey=courseMarkKey(currentTrainData);
    if(markBoardIdx==null||markAlightIdx==null){
      if(window.JournalMarks)JournalMarks.remove(markKey);else localStorage.removeItem(markKey);
      return;
    }
    // TODO 294: jedna ze stacji jest tylko domysłem (początek/koniec trasy) — nie utrwalamy jej,
    // inaczej tablica przypomina o przejeździe, którego nikt nie zaznaczył.
    if(!(s176.kb&&s176.ka)){if(localStorage.getItem(markKey)){if(window.JournalMarks)JournalMarks.remove(markKey);else localStorage.removeItem(markKey)}return}
    s176.pre=false;
    const alight=currentStations[markAlightIdx];
    const markObj={
      board:currentStations[markBoardIdx].stationName,
      alight:alight.stationName,
      plannedArrival:alight.plannedArrival||alight.plannedTime||'',
      date:currentTrainData.operatingDate,
      scheduleId:currentTrainData.scheduleId,
      orderId:currentTrainData.orderId,
      trainLabel:[currentTrainData.category,currentTrainData.trainNumber||currentTrainData.train].filter(Boolean).join(' '),
      // Zapisujemy dokładny adres do tego kursu — przypomnienie na tablicy
      // głównej (patrz index.html) prowadzi jednym klikiem z powrotem tutaj.
      url:location.pathname+location.search,
      mode:markMode||''
    };
    // JournalMarks (profile-sync.js) zapisuje lokalnie i, gdy jest profil,
    // synchronizuje zaznaczenie z innymi urządzeniami.
    if(window.JournalMarks)JournalMarks.set(markKey,markObj);else localStorage.setItem(markKey,JSON.stringify(markObj));
  }catch(e){}
}
// Zaznaczenia zrobione na innym urządzeniu dociągamy z profilu i, jeśli
// jest otwarty kurs, którego dotyczą, odtwarzamy je na ekranie. Niepełnego
// (tylko wsiadanie) zaznaczenia w pamięci nie ruszamy — nie trafia do
// localStorage, więc synchronizacja skasowałaby je użytkownikowi sprzed nosa.
async function syncMarksFromProfile(){
  if(!(window.JournalMarks&&window.ProfileSync&&ProfileSync.getToken()))return;
  try{
    await JournalMarks.sync();
    if(!currentTrainData)return;
    if((markBoardIdx==null)!==(markAlightIdx==null))return;
    if(markBoardIdx!=null&&(s176.pre||!(s176.kb&&s176.ka)))return;   // wybór w toku, jeszcze nieutrwalony
    markBoardIdx=null;markAlightIdx=null;markMode=null;
    restoreMarksFromStorage(currentTrainData,currentStations);
    updateMarkButtons();
    renderJournalBar();
  }catch(e){}
}
// TODO 74: zakres widocznej trasy — wsiadanie: 🚏 albo stacja z linku (station), wysiadka: 🏁 albo alight/destination z linku
var foldOpen={b:false,a:false},foldCourse=null;
function foldRange(stations){
  const ck=currentTrainData?String(currentTrainData.scheduleId)+'|'+String(currentTrainData.orderId):'';
  if(ck!==foldCourse){foldCourse=ck;foldOpen={b:false,a:false}}
  const find=(nm,from)=>{if(!nm)return -1;const n=normStation(nm);for(let i=from||0;i<stations.length;i++)if(normStation(stations[i].stationName)===n)return i;return -1};
  let b=markBoardIdx!=null&&s176.kb?markBoardIdx:find(qs('station'));
  let a=markAlightIdx!=null&&s176.ka?markAlightIdx:find(qs('alight')||qs('destination'),b>=0?b+1:0);
  if(b<0)b=0;
  if(a>=0&&a<=b)a=-1;
  return {b:b,a:a};
}
function toggleFold(side){foldOpen[side]=!foldOpen[side];if(currentTrainData)renderTrain(qs('train'),currentTrainData)}
function restoreMarksFromStorage(data,stations){
  s176.kb=s176.ka=s176.pre=false;
  try{
    const raw=localStorage.getItem(courseMarkKey(data));
    if(!raw)return;
    const saved=JSON.parse(raw);
    const bi=stations.findIndex(function(s){return s.stationName===saved.board});
    const ai=stations.findIndex(function(s){return s.stationName===saved.alight});
    if(bi>=0){markBoardIdx=bi;s176.kb=true}
    if(ai>=0){markAlightIdx=ai;s176.ka=true}
    markMode=saved.mode||null;
  }catch(e){}
}
// TODO 176 (8.12, dla wszystkich od v9.07, decyzja autora): stacje bez przycisków, stuknięcie w stację
// pokazuje 🚏 🏁 🚌 🚲; jeden przycisk „Zapisz przejazd” z podpowiedzianymi stacjami. Zapis tą samą drogą co dotąd (zaznaczenia + dzienniczek/plan).
// kb/ka (TODO 294): czy stacja wsiadania/wysiadania jest ZNANA (wskazana, z linku, z trasy typowej), a nie domyślna; pre: z linku mb/ma, jeszcze nieutrwalona
const s176={open:false,row:-1,b:null,a:null,kb:false,ka:false,pre:false};
function apply176(){
  const root=document.getElementById('content'),bar=document.getElementById('journalBar');if(!root||!bar)return;
  root.classList.add('slim176');root.classList.toggle('u294',U294);
  const el=document.createElement('div');el.id='save176';bar.parentNode.insertBefore(el,bar);watch294(el);
  root.querySelectorAll('.rrow').forEach(function(r){const i=Number((r.id||'').replace('station-',''));const nm=r.querySelector('.station-name');r.classList.toggle('open176',i===s176.row);if(nm){nm.tabIndex=0;nm.setAttribute('role','button');nm.setAttribute('aria-expanded',i===s176.row)}
    const go=function(e){if(e.target.closest('button,a'))return;s176.row=s176.row===i?-1:i;root.querySelectorAll('.rrow').forEach(function(x){const o=x.id==='station-'+s176.row,n=x.querySelector('.station-name');x.classList.toggle('open176',o);if(n)n.setAttribute('aria-expanded',o)})};
    r.onclick=go;r.onkeydown=function(e){if((e.key==='Enter'||e.key===' ')&&e.target===nm){e.preventDefault();go(e)}}});
  draw176();
}
// TODO 180 (9.12, profil autora): jedna ramka i jeden przycisk — 🚏/🏁 na trasie i listy w ramce to te same dwie stacje; po zapisie ramka zwija się do „✅”.
function one180(){/* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ return true}
function init180(){const st=currentStations,n=st.length-1,f=foldRange(st);s176.b=markBoardIdx!=null?Math.min(markBoardIdx,n-1):markAlightIdx!=null&&f.b>=markAlightIdx?0:Math.min(f.b,n-1);s176.a=markAlightIdx!=null&&markAlightIdx>s176.b?markAlightIdx:f.a>s176.b?f.a:n}
function sync180(b,a){const n=currentStations.length-1;b=Math.max(0,Math.min(b,n-1));s176.b=b;s176.a=a>b?a:n;s176.open=true;markBoardIdx=s176.b;markAlightIdx=s176.a;saveMarksToStorage();updateMarkButtons();renderJournalBar()}
function saved180(){if(markBoardIdx==null||markAlightIdx==null||markAlightIdx<=markBoardIdx)return null;const d=currentTrainData,x=currentStations[markBoardIdx].stationName,y=currentStations[markAlightIdx].stationName;const j=findExistingEntry(d.operatingDate,d.scheduleId,d.orderId,x,y);if(j)return{k:j._key,j:true,x,y};const p=findExistingPlan(d.operatingDate,d.scheduleId,d.orderId,x,y);return p&&!canSaveJourney(currentStations,markAlightIdx)?{k:p._key,x,y}:null}
function del180(){const s=saved180();if(!s)return;if(s.j)removeJournalEntry(s.k);else removePlannedTrip(s.k);cancel180()}
function edit180(){init180();s176.open=true;s176.edit=true;draw176()}
function cancel180(){s176.open=false;s176.edit=false;if(!saved180()){s176.kb=s176.ka=s176.pre=false;markBoardIdx=null;markAlightIdx=null;markMode=null;saveMarksToStorage();updateMarkButtons()}renderJournalBar()}
// true = ramkę narysowaliśmy tu (zapisane); wcześniej uzgadnia pola z zaznaczeniami na trasie
function box180(el){
  const s=saved180();
  if(s&&!s176.edit){s176.open=false;el.innerHTML='<div class="panel">✅ <strong>'+esc(T(s.j?'train.box180Journal':'train.box180Plan'))+'</strong><br>'+esc(s.x)+' → '+esc(s.y)+'<div style="margin-top:8px;display:flex;gap:14px"><button type="button" class="link-btn" onclick="edit180()">'+esc(T('train.modify'))+'</button><button type="button" class="link-btn" onclick="del180()">'+esc(T('train.removeEntry'))+'</button></div></div>';return true}
  if(!s176.open&&(markBoardIdx!=null||markAlightIdx!=null)){init180();s176.open=true}
  return false;
}
// TODO 294 (18.12): przyciski 🚏/🏁 z podpisami i pasek na dole z wybraną parą, gdy ramka zapisu jest poza ekranem
const U294=true;   // dla wszystkich od v10.166 (decyzja autora po teście)
let seen294=true,obs294=null,flash294=0;
function watch294(el){if(!U294||!window.IntersectionObserver)return;if(obs294)obs294.disconnect();obs294=new IntersectionObserver(function(x){seen294=x[x.length-1].isIntersecting;bar294()},{threshold:.6});obs294.observe(el)}
function bar294(){
  const el=document.getElementById('bar294');if(!el||!U294||flash294)return;
  const st=currentStations,on=s176.open&&!seen294&&markBoardIdx!=null&&markAlightIdx!=null&&!(saved180()&&!s176.edit);
  el.hidden=!on;if(!on)return;
  const both=s176.kb&&s176.ka;
  el.innerHTML='🚏 <strong>'+(s176.kb?esc(st[markBoardIdx].stationName):'…')+'</strong> → 🏁 <strong>'+(s176.ka?esc(st[markAlightIdx].stationName):'…')+'</strong><div class="r294">'
    +(both?'<button type="button" class="btn" onclick="save294()">'+esc(T(canSaveJourney(st,markAlightIdx)?'train.saveToJournal':'train.addToPlan'))+'</button>':'<span class="need">'+esc(T(s176.kb?'train.needAlight':'train.needBoard'))+'</span>')
    +'<button type="button" class="link-btn" onclick="cancel180()">'+esc(T('train.cancel'))+'</button></div>';
}
function save294(){const d=currentTrainData,x=currentStations[markBoardIdx].stationName,y=currentStations[markAlightIdx].stationName;s176.b=markBoardIdx;s176.a=markAlightIdx;save176();done294(d,x,y)}
// potwierdzenie na dole ekranu — tylko gdy wpis naprawdę jest w dzienniczku albo w planie
function done294(d,x,y){
  const el=document.getElementById('bar294');if(!el||!U294)return;
  const j=findExistingEntry(d.operatingDate,d.scheduleId,d.orderId,x,y);
  if(!j&&!findExistingPlan(d.operatingDate,d.scheduleId,d.orderId,x,y))return;
  clearTimeout(flash294);el.innerHTML='✅ <strong>'+esc(T(j?'train.box180Journal':'train.box180Plan'))+'</strong><br>'+esc(x)+' → '+esc(y);el.hidden=false;
  flash294=setTimeout(function(){flash294=0;el.hidden=true;bar294()},3000);
}
function draw176(){drawBox176();bar294()}
function drawBox176(){
  const el=document.getElementById('save176'),st=currentStations;if(!el||!st||st.length<2)return;
  if(one180()&&box180(el))return;
  if(!s176.open){el.innerHTML=n114()?'<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="btn secondary" onclick="open176()" style="flex:0 0 auto">'+esc(T('train.saveTrip'))+'</button><div class="hint" style="flex:1 1 150px">'+esc(T('train.tapStation'))+'</div></div>':'<button type="button" class="btn" onclick="open176()">'+esc(T('train.saveTrip'))+'</button><div class="hint" style="margin-top:6px">'+esc(T('train.tapStation'))+'</div>';return}
  const opt=function(sel,from,to){let h='';for(let i=from;i<=to;i++)h+='<option value="'+i+'"'+(i===sel?' selected':'')+'>'+esc(st[i].stationName)+' '+esc(shortTime((i===to&&to===st.length-1?st[i].plannedArrival:st[i].plannedDeparture)||st[i].plannedTime||''))+'</option>';return h};
  el.innerHTML='<div class="panel"><label for="b176">'+esc(T('train.boardHere'))+'</label><select id="b176" onchange="pick176()">'+opt(s176.b,0,st.length-2)+'</select><label for="a176">'+esc(T('train.alightHere'))+'</label><select id="a176" onchange="pick176()">'+opt(s176.a,s176.b+1,st.length-1)+'</select><div style="margin-top:10px;display:flex;gap:8px"><button type="button" class="btn" onclick="save176()">'+esc(T(canSaveJourney(st,s176.a)?'train.saveToJournal':'train.addToPlan'))+'</button><button type="button" class="link-btn" onclick="if(one180())cancel180();else{s176.open=false;draw176()}">'+esc(T('train.cancel'))+'</button></div></div>';
}
function open176(){const st=currentStations,f=foldRange(st);s176.b=Math.min(f.b,st.length-2);s176.a=f.a>s176.b?f.a:st.length-1;s176.open=true;draw176()}
function pick176(){s176.b=Number(document.getElementById('b176').value);s176.a=Math.max(s176.b+1,Number(document.getElementById('a176').value));s176.kb=s176.ka=true;if(one180())sync180(s176.b,s176.a);else draw176()}
function save176(){markBoardIdx=s176.b;markAlightIdx=s176.a;s176.kb=s176.ka=true;if(!one180())markMode=null;saveMarksToStorage();updateMarkButtons();s176.open=false;s176.edit=false;draw176();
  const st=currentStations,d=currentTrainData,x=st[s176.b].stationName,y=st[s176.a].stationName;
  if(!findExistingEntry(d.operatingDate,d.scheduleId,d.orderId,x,y)){if(canSaveJourney(st,s176.a))saveManualJourney();else if(!findExistingPlan(d.operatingDate,d.scheduleId,d.orderId,x,y))savePlannedTrip()}
  renderJournalBar()}
// Druga stacja (TODO 294): zostaje wskazana wcześniej, potem ta z linku, potem z trasy typowej; inaczej tylko domysł (koniec/początek trasy), którego nie utrwalamy.
function linkIdx294(nm,from,to){if(!nm)return -1;const n=normStation(nm);for(let i=from;i<to;i++)if(normStation(currentStations[i].stationName)===n)return i;return -1}
function tapBoard294(i){
  const n=currentStations.length-1;if(i>=n)return;
  let a=s176.ka&&markAlightIdx!=null&&markAlightIdx>i?markAlightIdx:-1;
  if(a<0)a=linkIdx294(qs('alight')||qs('destination'),i+1,n+1);
  if(a<0){const m=matchTypicalTrip(currentStations);if(m&&m.boardIdx===i)a=m.alightIdx}
  s176.kb=true;s176.ka=a>0;sync180(i,a>0?a:n);
}
function tapAlight294(i){
  if(i<1)return;
  let b=s176.kb&&markBoardIdx!=null&&markBoardIdx<i?markBoardIdx:-1;
  if(b<0)b=linkIdx294(qs('station'),0,i);
  if(b<0){const m=matchTypicalTrip(currentStations);if(m&&m.alightIdx===i)b=m.boardIdx}
  s176.ka=true;s176.kb=b>=0;sync180(b>=0?b:0,i);
}
function markBoard(i){if(one180()){tapBoard294(i);return}markBoardIdx=(markBoardIdx===i?null:i);if(markBoardIdx==null)markMode=null;saveMarksToStorage();updateMarkButtons();renderJournalBar()}
function markAlight(i){if(one180()){tapAlight294(i);return}markAlightIdx=(markAlightIdx===i?null:i);if(markAlightIdx==null)markMode=null;saveMarksToStorage();updateMarkButtons();renderJournalBar()}
// Trasa typowa a godzina: godzina odjazdu ze stacji wsiadania mieści się
// w oknie "Odjazd od–do" trasy (z zapasem 20 min). Bez ustawionych godzin
// nie umiemy ocenić, więc uznajemy ją za typową.
function isTypicalTime(trip,depTime){
  const from=toMinutesJ(trip.timeFrom),to=toMinutesJ(trip.timeTo),d=toMinutesJ(depTime);
  if(from==null||to==null||d==null)return true;
  return d>=from-20&&d<=to+20;
}
// Czy ręcznie zaznaczone stacje są dokładnie jednym z odcinków trasy typowej
// — wtedy zapis podstawia jej nazwę i km, bez pytania o nie za każdym razem.
function typicalMetaForMarks(){
  if(markBoardIdx==null||markAlightIdx==null||!currentStations[markBoardIdx]||!currentStations[markAlightIdx])return null;
  const b=normStation(currentStations[markBoardIdx].stationName),a=normStation(currentStations[markAlightIdx].stationName);
  const trips=getTypicalTrips();
  for(const raw of trips){
    const trip=normalizeTrip(raw);
    if(!trip)continue;
    for(const legNumber of[1,2]){
      const leg=legNumber===1?trip.leg1:trip.leg2;
      if(leg&&normStation(leg.board)===b&&normStation(leg.alight)===a)return{id:trip.id,trip,leg,legNumber};
    }
  }
  return null;
}
function promptDismissKey(){return currentTrainData?('dziennikPytanieNie_'+currentTrainData.scheduleId+'_'+currentTrainData.orderId+'_'+currentTrainData.operatingDate):null}
function isPromptDismissed(){try{const k=promptDismissKey();return !!k&&localStorage.getItem(k)==='1'}catch(e){return false}}
function dismissTypicalPrompt(){try{const k=promptDismissKey();if(k)localStorage.setItem(k,'1')}catch(e){}renderJournalBar()}
// Zaznacza 🚏/🏁 na stacjach odcinka trasy typowej, do którego pasuje kurs.
// mode 'edit' = przy zapisie pokaż formularz (nazwa, km) zamiast zapisu od razu.
function markTypical(mode){
  const m=matchTypicalTrip(currentStations);
  if(!m)return;
  markBoardIdx=m.boardIdx;markAlightIdx=m.alightIdx;markMode=mode||null;s176.kb=s176.ka=true;
  saveMarksToStorage();updateMarkButtons();renderJournalBar();
}
function markTypicalNormal(){markTypical('typical')}
function saveTypicalNow(){
  const m=matchTypicalTrip(currentStations);
  if(!m)return;
  if(canSaveJourney(currentStations,m.alightIdx))saveTypicalJourney();else markTypical('typical');
}
function editTypicalNow(){
  markTypical('edit');
  if(markAlightIdx!=null&&canSaveJourney(currentStations,markAlightIdx))openManualSaveForm();
}
function renderJournalBar(){
  const bar=document.getElementById('journalBar');
  if(!bar||!currentTrainData)return;
  const data=currentTrainData,stations=currentStations;
  const tripMatch=matchTypicalTrip(stations);
  // Ręczne zaznaczenie ma pierwszeństwo przed automatycznym dopasowaniem
  // trasy typowej — inaczej kurs pasujący JEDNOCZEŚNIE do trasy typowej
  // (np. krótszy jej odcinek) i do dalszego ręcznego zaznaczenia zapisywał
  // po cichu ten krótszy, typowy wariant, a ręczne zaznaczenie zostawało
  // osierocone (i wiecznie "niezapisane" w przypomnieniu na tablicy).
  const hasManualMark=markBoardIdx!=null&&markAlightIdx!=null;
  let html='';
  if(one180()){draw176();if(s176.open||markBoardIdx!=null||markAlightIdx!=null||!tripMatch||isPromptDismissed()){bar.innerHTML='';const fb=document.getElementById('floatSaveBtn');if(fb)fb.style.display='none';return}}
  if(hasManualMark&&markAlightIdx>markBoardIdx){
    const bS=stations[markBoardIdx].stationName,aS=stations[markAlightIdx].stationName;
    const existing=findExistingEntry(data.operatingDate,data.scheduleId,data.orderId,bS,aS);
    if(existing){
      html='<div class="journal-note ok">'+esc(T('train.alreadyInJournal'))+' <button type="button" class="link-btn" onclick="removeJournalEntry(\''+existing._key+'\')">'+esc(T('train.removeEntry'))+'</button></div>';
    }else{
      const canSave=canSaveJourney(stations,markAlightIdx);
      const meta=typicalMetaForMarks();
      const direct=!!meta&&markMode!=='edit';
      const metaTxt=meta?(esc(T('train.metaTrip',{name:tripMetaName(meta)}))+(meta.trip.leg2?esc(T('train.metaLeg',{n:meta.legNumber})):'')+(markMode==='edit'?esc(T('train.metaEdit')):'')):'';
      let actionHtml;
      if(canSave){
        actionHtml='<button type="button" class="btn small" onclick="saveManualJourney()">'+esc(direct?T('train.addToJournal'):T('train.saveToJournal'))+'</button>';
      }else{
        const existingPlan=findExistingPlan(data.operatingDate,data.scheduleId,data.orderId,bS,aS);
        actionHtml=existingPlan
          ?'<span class="hint">'+T('train.inPlan')+'</span> <button type="button" class="link-btn" onclick="removePlannedTrip(\''+existingPlan._key+'\')">'+esc(T('train.removeFromPlan'))+'</button>'
          :'<span class="hint">'+esc(T('train.notArrived'))+'</span> <button type="button" class="btn small" onclick="savePlannedTrip()">'+esc(T('train.addToPlan'))+'</button>';
      }
      html='<div class="journal-note">🚏 '+esc(bS)+' → 🏁 '+esc(aS)+metaTxt+'. '+actionHtml+'</div>';
    }
  }else if(hasManualMark){
    html='<div class="journal-note warn">'+esc(T('train.alightAfterBoard'))+'</div>';
  }else if(tripMatch){
    const bS=stations[tripMatch.boardIdx].stationName,aS=stations[tripMatch.alightIdx].stationName;
    const existing=findExistingEntry(data.operatingDate,data.scheduleId,data.orderId,bS,aS);
    const legTxt=tripMatch.trip.leg2?T('train.metaLeg',{n:tripMatch.legNumber}):'';
    const name=tripMetaName(tripMatch);
    const depT=stations[tripMatch.boardIdx].plannedDeparture||stations[tripMatch.boardIdx].plannedTime||'';
    const typicalTime=isTypicalTime(tripMatch.trip,depT);
    const canSave=canSaveJourney(stations,tripMatch.alightIdx);
    if(existing){
      html='<div class="journal-note ok">'+esc(T('train.savedAs',{name:name+legTxt}))+' <button type="button" class="link-btn" onclick="removeJournalEntry(\''+existing._key+'\')">'+esc(T('train.removeEntry'))+'</button></div>';
    }else if(isPromptDismissed()){
      html='<div class="journal-note hint">'+T('train.markHint')+'</div>';
    }else if(typicalTime){
      if(canSave){
        html='<div class="journal-note">'+esc(T('train.matchesTrip',{name:name+legTxt,from:bS,to:aS}))+' <button type="button" class="btn small" onclick="saveTypicalJourney()">'+esc(T('train.addToJournal'))+'</button></div>';
      }else{
        html='<div class="journal-note">'+esc(T('train.matchesTripTypical',{name:name+legTxt,from:bS,to:aS}))+' <button type="button" class="btn small" onclick="markTypicalNormal()">'+esc(T('train.markBtn'))+'</button><button type="button" class="link-btn" onclick="dismissTypicalPrompt()">'+esc(T('train.no'))+'</button></div>';
      }
    }else{
      html='<div class="journal-note warn">'+esc(T('train.outsideTypical',{name:name+legTxt,from:bS,to:aS,time:depT||'?',tFrom:tripMatch.trip.timeFrom||'?',tTo:tripMatch.trip.timeTo||'?'}))+' <button type="button" class="btn small" onclick="saveTypicalNow()">'+esc(T('train.saveTypical'))+'</button><button type="button" class="btn small" onclick="editTypicalNow()">'+esc(T('train.modify'))+'</button><button type="button" class="link-btn" onclick="dismissTypicalPrompt()">'+esc(T('train.skip'))+'</button></div>';
    }
  }else{
    html='<div class="journal-note hint">'+T('train.markHint')+'</div>';
  }
  bar.innerHTML=html;
  if(one180()){const fb=document.getElementById('floatSaveBtn');if(fb)fb.style.display='none';return}
  updateFloatSaveBtn(tripMatch);
}
// Pływający przycisk zapisu — widoczny, gdy jest coś gotowego do zapisania
// (oba przystanki zaznaczone albo pasuje trasa typowa w typowych godzinach),
// niezależnie od tego, gdzie akurat przewinięta jest strona.
function updateFloatSaveBtn(tripMatch){
  const btn=document.getElementById('floatSaveBtn');
  if(!btn||!currentTrainData)return;
  const stations=currentStations,data=currentTrainData;
  let show=false,label='',handler=null,immediate=true;
  if(markBoardIdx!=null&&markAlightIdx!=null&&markAlightIdx>markBoardIdx){
    const bS=stations[markBoardIdx].stationName,aS=stations[markAlightIdx].stationName;
    const existing=findExistingEntry(data.operatingDate,data.scheduleId,data.orderId,bS,aS);
    // Trasa nietypowa (albo oznaczona do modyfikacji) otwiera formularz
    // (nazwa trasy + km) zamiast zapisywać od razu, więc przycisk pływający
    // po kliknięciu tylko się chowa — stan "✓ Zapisano" pokazujemy dopiero
    // po realnym zapisie w formularzu.
    if(!existing&&canSaveJourney(stations,markAlightIdx)){
      const direct=!!typicalMetaForMarks()&&markMode!=='edit';
      show=true;label=direct?T('train.addToJournal'):T('train.saveToJournal');handler=saveManualJourney;immediate=direct;
    }else if(!existing&&!findExistingPlan(data.operatingDate,data.scheduleId,data.orderId,bS,aS)){
      show=true;label=T('train.addToPlan');handler=savePlannedTrip;immediate=true;
    }
  }else if(tripMatch&&!isPromptDismissed()){
    const bS=stations[tripMatch.boardIdx].stationName,aS=stations[tripMatch.alightIdx].stationName;
    const existing=findExistingEntry(data.operatingDate,data.scheduleId,data.orderId,bS,aS);
    const b=stations[tripMatch.boardIdx];
    const typicalTime=isTypicalTime(tripMatch.trip,b.plannedDeparture||b.plannedTime||'');
    if(!existing&&typicalTime&&canSaveJourney(stations,tripMatch.alightIdx)){show=true;label=T('train.addToJournal');handler=saveTypicalJourney;immediate=true}
  }
  if(!show){btn.style.display='none';return}
  btn.style.display='block';
  btn.textContent=label;
  btn.classList.remove('done');
  btn.onclick=function(){
    handler();
    if(immediate){
      btn.textContent=T('train.saved');
      btn.classList.add('done');
      setTimeout(function(){btn.style.display='none'},1400);
    }else{
      btn.style.display='none';
    }
  };
}
function saveTypicalJourney(){
  if(!currentTrainData)return;
  const tripMatch=matchTypicalTrip(currentStations);
  if(!tripMatch)return;
  showJournalSaveError(null);
  try{
    const entry=buildJournalEntry(currentTrainData,currentStations,tripMatch.boardIdx,tripMatch.alightIdx,tripMatch);
    const list=upsertJournalEntry(getJournalEntries(),entry);
    const ok=saveJournalEntries(list)&&getJournalEntries().some(e=>e._key===entry._key);
    if(!ok)throw new Error('not persisted');
  }catch(e){
    const msg=T('train.saveFailed');
    showJournalSaveError(msg);
    // Mały czerwony tekst pod paskiem łatwo przeoczyć — alert() jest
    // niemożliwy do pominięcia, a to jedyny sygnał, że coś nie wyszło.
    alert('⚠️ '+msg);
  }
  renderJournalBar();
}
function clearMarksAfterSave(){
  s176.kb=s176.ka=s176.pre=false;
  markBoardIdx=null;markAlightIdx=null;markMode=null;
  saveMarksToStorage();
  updateMarkButtons();
  renderJournalBar();
}
function saveManualJourney(){
  if(!currentTrainData||markBoardIdx==null||markAlightIdx==null||markAlightIdx<=markBoardIdx)return;
  // Zaznaczone stacje = odcinek trasy typowej (i nie prosiłeś o modyfikację)
  // — zapisujemy od razu z jej nazwą i km.
  const meta=typicalMetaForMarks();
  if(meta&&markMode!=='edit'){
    const entry=buildJournalEntry(currentTrainData,currentStations,markBoardIdx,markAlightIdx,meta);
    const list=upsertJournalEntry(getJournalEntries(),entry);
    saveJournalEntries(list);
    clearMarksAfterSave();
    return;
  }
  openManualSaveForm();
}
function parseKmJ(v){
  const s=String(v==null?'':v).trim().replace(',','.');
  if(!s)return null;
  const n=Number(s);
  return isFinite(n)&&n>=0?n:null;
}
function openManualSaveForm(){
  const overlay=document.getElementById('manualSaveOverlay');
  if(!overlay)return;
  // Odcinek trasy typowej podstawia swoją nazwę i km jako punkt wyjścia do zmian.
  const meta=typicalMetaForMarks();
  const km=meta?tripMetaKm(meta):(markBoardIdx!=null&&markAlightIdx!=null&&currentStations[markBoardIdx]&&currentStations[markAlightIdx]?kmAlongRoute(currentStations,markBoardIdx,markAlightIdx):null);
  document.getElementById('manualTripName').value=meta?tripMetaName(meta):'';
  document.getElementById('manualTripKm').value=km!=null?String(km).replace('.',','):'';
  overlay.classList.add('open');
  setTimeout(function(){document.getElementById('manualTripName').focus()},50);
}
function closeManualSaveForm(){
  const overlay=document.getElementById('manualSaveOverlay');
  if(overlay)overlay.classList.remove('open');
  renderJournalBar();
}
function confirmManualSave(){
  if(!currentTrainData||markBoardIdx==null||markAlightIdx==null){closeManualSaveForm();return}
  const name=(document.getElementById('manualTripName').value||'').trim();
  const km=parseKmJ(document.getElementById('manualTripKm').value);
  const meta=typicalMetaForMarks();
  closeManualSaveForm();
  showJournalSaveError(null);
  try{
    const entry=buildJournalEntry(currentTrainData,currentStations,markBoardIdx,markAlightIdx,meta);
    entry.distanceKm=km;
    if(name)entry.tripLabel=name;
    const list=upsertJournalEntry(getJournalEntries(),entry);
    const ok=saveJournalEntries(list)&&getJournalEntries().some(e=>e._key===entry._key);
    if(!ok)throw new Error('not persisted');
    done294(currentTrainData,entry.boardStation,entry.alightStation);
    // Zaznaczenie czyścimy TYLKO po potwierdzonym sukcesie — przy błędzie
    // zostaje, żeby dało się kliknąć "Zapisz" jeszcze raz bez ponownego
    // szukania i zaznaczania tych samych dwóch stacji.
    clearMarksAfterSave();
  }catch(e){
    const msg=T('train.saveFailed');
    showJournalSaveError(msg);
    alert('⚠️ '+msg);
    renderJournalBar();
  }
}
function removeJournalEntry(key){
  saveJournalEntries(getJournalEntries().filter(function(e){return e._key!==key}));
  renderJournalBar();
}
// /train nigdy dotąd nie pobierało profilu (tylko wysyłało lastTrain) — bez
// tego trasy typowe zdefiniowane na innym urządzeniu (np. na /dziennik/ na
// telefonie) nie byłyby tu widoczne, dopóki ktoś nie odwiedziłby /dziennik/
// też na tym urządzeniu. Dociągamy je w tle i odświeżamy pasek, jeśli akurat
// już renderujemy jakiś kurs.
async function syncTypicalTripsFromProfile(){
  if(!(window.ProfileSync&&ProfileSync.getToken()))return;
  try{
    const profile=await ProfileSync.pull();
    if(profile&&profile.typicalTrips&&typeof profile.typicalTrips==='object'&&(Date.parse(profile.updatedAt||'')||0)>=Number(localStorage.getItem('dziennikTrasyTypoweLocalAt')||0)){
      localStorage.setItem(TYPICAL_TRIPS_KEY,JSON.stringify(profile.typicalTrips));
      renderJournalBar();
    }
  }catch(e){}
}

// Dopóki użytkownik stoi na biegu konkretnego pociągu, dociągamy świeże
// dane co 5 minut — bez tego opóźnienie/ostatnia potwierdzona stacja
// zamrażały się na moment otwarcia strony, mimo że pociąg jechał dalej.
function scheduleAutoRefresh(train,opts){
  if(autoRefreshTimer)clearInterval(autoRefreshTimer);
  autoRefreshTimer=setInterval(()=>{
    if(document.visibilityState==='hidden'||!autoRefreshDue(currentTrainData,Date.now()-lastTrainFetchAt))return;
    fetchAndRenderTrain(train,opts).then(function(){setStatus('')}).catch(function(e){
      // dane już są na ekranie — mówimy, z której są godziny; kolejna próba przy następnym odświeżeniu
      if(isPlkDownErr(e)&&lastTrainFetchAt){const d=new Date(lastTrainFetchAt);setStatus(T('train.plkStale',{t:String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'),now:clockNow()}))}
    });
  },30000);
}
// Jadący pociąg (jest potwierdzona stacja, nie dojechał) co 2 min, pociąg przed odjazdem co 5 min, po dojeździe wcale.
function autoRefreshDue(data,age){
  if(data&&data.isFinished)return false;
  const running=!!(data&&Array.isArray(data.route)&&data.route.some(s=>s.status==='confirmed'));
  return age>=(running?RUNNING_REFRESH_MS:AUTO_REFRESH_MS);
}
// Powrót do otwartej karty: telefon usypia zegary, więc dane starsze niż minuta dociągamy od razu.
function refreshOnReturn(){
  if(!lastTrainArgs||(currentTrainData&&currentTrainData.isFinished)||Date.now()-lastTrainFetchAt<RETURN_REFRESH_MS)return;
  fetchAndRenderTrain(...lastTrainArgs).then(function(){setStatus('')}).catch(function(){});
}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')refreshOnReturn()});

// PLK nie odpowiada: czytelny komunikat + automatyczne ponawianie co minutę (tylko gdy strona jest widoczna),
// z godziną ostatniej próby. Najwyżej 20 prób, potem prośba o spróbowanie później.
let plkRetryTimer=null,plkRetryN=0;
// TODO 155 (7.12, na razie profil autora): po odmowie 429 dłuższe odstępy między próbami i prawdziwa przyczyna w tekście
function plkEco(){if(Date.now()>=Date.parse('2026-12-07T17:00:00+01:00'))return true;try{return localStorage.getItem('showVersionBadge')==='1'}catch(e){return false}}
function clockNow(){const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')+':'+String(d.getSeconds()).padStart(2,'0')}
function isPlkDownErr(e){return !!(e&&(e.plkDown||e.name==='AbortError'||e.name==='TimeoutError'||/Failed to fetch|NetworkError|Load failed/i.test(String(e.message||''))))}
function showPlkDown(train,opts,err){
  if(plkRetryTimer)clearTimeout(plkRetryTimer);
  const is429=!!(err&&/429/.test(String(err.message||''))),soon=is429&&plkRetryN===0,give=plkRetryN>=20,downKey=soon?'train.plk429Soon':is429?'train.plk429':'train.plkDown';
  // TODO 200 (11.12): brak internetu w telefonie ≠ awaria PLK
  const netOff=!(err&&err.plkDown)&&(navigator.onLine===false||(window.OfflineBar&&OfflineBar.isOffline())||/Failed to fetch|NetworkError|Load failed/i.test(String(err&&err.message||'')));
  document.getElementById('content').innerHTML='<div class="panel"><div class="loader"><div class="train-loader"><div class="track"></div><div class="train-dot">🚆</div></div><strong>'+esc(netOff?'📵 '+T('index.offline'):T(give?'train.plkGiveUp':downKey))+'</strong></div><div class="copy-note">'+(netOff?'':esc(T(is429&&plkEco()?'train.plkLastTry429':'train.plkLastTry',{t:clockNow()})))+'</div><div style="margin-top:8px"><button type="button" class="btn-small" id="plkRetryNow">'+esc(T('train.plkRetryNow'))+'</button></div></div>';
  setStatus(T(give?'train.plkGiveUp':downKey));
  const again=function(){
    if(plkRetryTimer)clearTimeout(plkRetryTimer);plkRetryTimer=null;plkRetryN++;loading(train);
    fetchAndRenderTrain(train,opts).then(function(){plkRetryN=0;setStatus('')}).catch(function(e){
      if(isPlkDownErr(e))showPlkDown(train,opts,e);
      else document.getElementById('content').innerHTML='<div class="panel err">'+esc(T('train.fetchFailed',{msg:e.message}))+'</div>';
    });
  };
  document.getElementById('plkRetryNow').onclick=function(){plkRetryN=0;again()};
  if(give)return;
  plkRetryTimer=setTimeout(function(){
    if(document.visibilityState==='hidden'){document.addEventListener('visibilitychange',function v(){if(document.visibilityState!=='hidden'){document.removeEventListener('visibilitychange',v);again()}});return}
    again();
  },soon?15000:60000);
}
// Stan danych biegu: kurs z innego dnia / PLK nie podał ruchu / PLK przestał aktualizować — komunikat nad trasą,
// „Zapytaj PLK ponownie”, „Kopiuj diagnostykę”; przy braku ruchu ponawianie co minutę (najwyżej 10 razy).
let opsRetryTimer=null,opsRetryN=0,lastDiag=null;
function hmToMin(t){const m=String(t||'').match(/(\d{1,2}):(\d{2})/);return m?Number(m[1])*60+Number(m[2]):null}
// Automatyczna diagnostyka (TODO 31): przy „brak danych o ruchu”, „PLK nie aktualizuje” albo ≥ 2 stacjach „BRAK INFO”
// telefon raz na pociąg i dzień wysyła krótki raport bez danych osobowych; serwer sprawdza i zapisuje (najwyżej 40 na dobę).
function autoDiag(train,opts,kind,route,last,nowMin,date,today,d){
  if(date!==today)return;
  const lastIdx=last?route.indexOf(last):-1,dl=last&&typeof last.delay==='number'?last.delay:0;
  const noInfo=route.slice(lastIdx+1).filter(s=>{if(s.noOps)return false;const p=hmToMin(s.plannedArrival||s.plannedTime||s.plannedDeparture);return p!=null&&p+dl+3<nowMin&&nowMin-p<720}).length;
  const k=kind==='ops'?'ops':kind==='stale'?'stale':(noInfo>=2?'noinfo':null);
  if(!k)return;
  const key='diagSent:'+today+':'+train;
  try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch(e){return}
  fetch('/api/diag-report',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({train:train,kind:k,station:opts.station||'',scheduleId:opts.schedule||'',orderId:opts.order||'',date:date,noInfo:noInfo,lastConfirmed:last?last.stationName+' '+(last.actualTime||''):'',diag:d,v:'6.04'})}).catch(function(){});
}
function trainHealth(train,opts,data){
  if(opsRetryTimer){clearTimeout(opsRetryTimer);opsRetryTimer=null}
  const d=data.diag||{},today=todayIso(),date=opts.date||today,route=Array.isArray(data.route)?data.route:[];
  const conf=route.filter(s=>s.status==='confirmed'),last=conf[conf.length-1];
  const now=new Date(),nowMin=now.getHours()*60+now.getMinutes();
  let kind=null,msg='',ops429=false;
  if(date!==today){kind='date';msg=T('train.hDate',{d:date})}
  else if(d.fallback==='kept'){kind='ops';msg=T('train.hOpsKept',{n:Math.max(1,Math.round((d.opsStale||0)/60)),t:clockNow()})}
  else if(d.fallback){kind='ops';ops429=true;msg=T(d.fallback==='stale'?'train.hOpsStale':'train.hOpsBoard',{n:Math.max(1,Math.round((d.opsStale||0)/60)),s:d.boardStation||'',t:clockNow()})}
  else if(d.opsOk===false){kind='ops';ops429=/429/.test(String(d.opsError||''));msg=T(ops429?(opsRetryN===0?'train.hOps429Soon':'train.hOps429'):'train.hOps',{t:clockNow()})}
  else if(!data.isFinished){
    // pierwsza niepotwierdzona stacja, której planowy czas minął o > 10 min (z doliczonym ostatnim opóźnieniem)
    const dl=last&&typeof last.delay==='number'?last.delay:0;
    const lastIdx=last?route.indexOf(last):-1;
    const late=route.slice(lastIdx+1).find(s=>{const p=hmToMin(s.plannedArrival||s.plannedTime||s.plannedDeparture);return p!=null&&p+dl+10<nowMin&&nowMin-p<720});
    if(late)kind='stale',msg=last?T('train.hStale',{s:last.stationName,t:(last.actualTime||last.plannedTime||'')}):T('train.hStaleNone',{s:late.stationName});
  }
  lastDiag={url:location.pathname+location.search,train:train,scheduleId:opts.schedule,orderId:opts.order,date:date,today:today,kind:kind,diag:d,confirmed:conf.length,stations:route.length,lastConfirmed:last?last.stationName+' '+(last.actualTime||''):null,status:data.status||'',checkedAt:new Date().toISOString()};
  try{autoDiag(train,opts,kind,route,last,nowMin,date,today,d)}catch(e){}
  const box=document.createElement('div');
  box.className='panel';box.id='trainHealth';
  box.style.cssText='border:1px solid '+(kind?'#f59e0b':'rgba(255,255,255,.12)')+';margin-bottom:10px;font-size:14px';
  let h='';
  if(kind){
    h+='<div style="font-weight:700;margin-bottom:6px">'+(kind==='date'?'ℹ️ ':'⚠️ ')+esc(msg)+'</div>';
    if(kind==='date'){const u=new URLSearchParams(location.search);u.set('date',today);h+='<a class="btn-small" href="?'+esc(u.toString())+'">'+esc(T('train.hToday'))+'</a> '}
    else h+='<button type="button" class="btn-small" id="hRetry">'+esc(T('train.hRetry'))+'</button> ';
  }
  h+='<span style="font-size:12px;opacity:.7;margin-right:8px">'+esc(T('train.dataFrom',{t:clockNow().slice(0,5)}))+'</span>';
  // M7 (audyt 2.12): „Kopiuj diagnostykę” to narzędzie techniczne — tylko profil autora
  let diagOn=false;try{diagOn=localStorage.getItem('showVersionBadge')==='1'}catch(e){}
  if(diagOn)h+='<button type="button" class="btn-small" id="hDiag">'+esc(T('train.hDiagBtn'))+'</button>';
  if(!kind)h='<div style="display:flex;justify-content:flex-end;align-items:center">'+h+'</div>';
  box.innerHTML=h;
  const c=document.getElementById('content');if(!c)return;
  const old=document.getElementById('trainHealth');if(old)old.remove();
  c.insertBefore(box,c.firstChild);
  if(!kind)box.style.border='0',box.style.background='transparent',box.style.padding='0';
  const again=function(){opsRetryN++;fetchAndRenderTrain(train,opts).catch(function(e){if(isPlkDownErr(e))showPlkDown(train,opts,e)})};
  const rb=document.getElementById('hRetry');if(rb)rb.onclick=function(){rb.disabled=true;rb.textContent=T('train.hRetrying');opsRetryN=0;again()};
  const hd=document.getElementById('hDiag');if(hd)hd.onclick=function(){
    const txt=JSON.stringify(lastDiag,null,1);
    const done=function(){const b=document.getElementById('hDiag');if(b)b.textContent=T('train.hDiagCopied')};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(txt).then(done,function(){prompt('',txt)});else prompt('',txt);
  };
  if(kind==='ops'&&opsRetryN<10)opsRetryTimer=setTimeout(function(){if(document.visibilityState!=='hidden')again()},ops429&&opsRetryN===0?15000:60000);
  if(!kind)opsRetryN=0;
}
// TODO 317: nocny pociąg otwarty z dzisiejszą datą to kurs z NASTĘPNEJ nocy (PLK 404, wszystko „przed”).
// Gdy kurs z wczoraj powinien jeszcze jechać (do 3 h po planowym końcu trasy) i ma dane o ruchu — pokazujemy jego.
async function nightPrevRun(train,opts,q,data){
  const dg=data.diag||{},route=data.route||[];
  if(dg.opsOk!==false||String(dg.opsError||'').indexOf('404')<0||q.get('operatingDate')!==todayIso()||route.length<2)return null;
  let nights=0,last=null;
  route.forEach(function(s){[s.plannedArrival,s.plannedDeparture||s.plannedTime].forEach(function(x){const m=toMin(x);if(m==null)return;if(last!=null&&m<last-60)nights++;last=m})});
  if(nights!==1||nowMin()>last+180)return null;
  const prev=new Date(Date.parse(todayIso()+'T12:00:00Z')-86400000).toISOString().slice(0,10);
  const get=async function(c){
    const p=new URLSearchParams(q);p.set('scheduleId',c.schedule);p.set('orderId',c.order);p.set('operatingDate',prev);
    const r=await fetch('/api/train-details?'+p.toString(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
    const d=r.ok?await r.json():null;
    return d&&!d.error&&d.diag&&d.diag.opsOk?{d:d,c:c}:null;
  };
  let hit=await get({schedule:opts.schedule,order:opts.order});
  if(!hit){
    // numer zlecenia bywa inny w każdym dniu (TODO 306)
    const st=opts.station||route[0].stationName;
    const r=await fetch('/api/v2/smart-lookup?'+new URLSearchParams({train:train,station:st,date:prev}),{cache:'no-store',signal:AbortSignal.timeout(20000)});
    const j=r.ok?await r.json():null;
    if(j&&j.ok&&j.orderId&&String(j.orderId)!==String(opts.order))hit=await get({schedule:j.scheduleId||opts.schedule,order:j.orderId});
  }
  if(!hit)return null;
  opts.schedule=hit.c.schedule;opts.order=hit.c.order;opts.date=prev;   // kolejne odświeżenia prosto do tego kursu
  return hit.d;
}
// TODO 399 (profil autora): potwierdzeń już pokazanych na ekranie nie kasujemy, gdy kolejna odpowiedź PLK nie ma żadnego (do 1 h)
function authorOn(){try{return localStorage.getItem('showVersionBadge')==='1'}catch(e){return false}}
let goodOps=null;
function keepConfirmed(data){
  const key=[data.scheduleId,data.orderId,data.operatingDate].join('|'),has=(Array.isArray(data.route)?data.route:[]).some(s=>s.status==='confirmed');
  if(has){if(!(data.diag&&data.diag.fallback))goodOps={key:key,at:Date.now(),data:data};return data}
  if(!goodOps||goodOps.key!==key||Date.now()-goodOps.at>3600000)return data;
  const g=goodOps.data;
  return Object.assign({},data,{route:g.route,delay:g.delay,totalDelay:g.totalDelay,status:data.status||g.status,isFinished:g.isFinished,lastConfirmedStation:g.lastConfirmedStation,lastConfirmedTime:g.lastConfirmedTime,
    diag:Object.assign({},data.diag,{fallback:'kept',opsStale:Math.round((Date.now()-goodOps.at)/1000)})});
}
// TODO 398 (profil autora): ten kurs na mapie. Tylko dla kursu, który może jeszcze jechać (dziś albo z wczoraj przez noc).
function mapLink(data,stations,station,train,cancelled){
  if(!authorOn()||cancelled||data.isFinished||!data.scheduleId||!data.orderId||!stations.length)return '';
  const d=data.operatingDate||todayIso(),days=dayDiff(warsawToday(),d);
  if(days<0||days>1)return '';
  const q=new URLSearchParams({pociag:data.trainNumber||train,s:data.scheduleId,o:data.orderId,to:data.trainOrderId||'',d:d,stacja:station||'',kat:data.category||'',cel:stations[stations.length-1].stationName||'',op:data.delay||0,nazwa:data.name||'',g:(function(){const x=stations.find(s=>s.stationName===station)||stations[0];return shortTime(x.plannedDeparture||x.plannedTime||x.plannedArrival||'')})()});
  return '<div style="margin:0 0 10px"><a class="btn-small" id="onMapBtn" style="display:inline-block;text-decoration:none" href="/mapa/?'+esc(q.toString())+'">🗺️ '+esc(T('train.onMap'))+'</a><div style="font-size:12px;opacity:.75;margin-top:4px">'+esc(T('train.onMapNote'))+'</div></div>';
}
async function fetchAndRenderTrain(train,opts){
  const q=new URLSearchParams();
  q.set('scheduleId',opts.schedule);
  q.set('orderId',opts.order);
  q.set('train',train);
  q.set('operatingDate',opts.date||todayIso());

  if(opts.trainOrderId)q.set('trainOrderId',opts.trainOrderId);
  if(opts.station)q.set('station',opts.station);

  const delays=[0,700,1600],eco=plkEco();
  let was429=false;
  if(eco)q.set('eco','1');
  if(authorOn())q.set('keep','1');

  for(let attempt=0;attempt<delays.length;attempt++){
    if(delays[attempt]){
      setStatus(T('train.retrying'));
      await new Promise(resolve=>setTimeout(resolve,was429?attempt*3000:delays[attempt]));
    }

    try{
      const url='/api/train-details?'+q.toString()+'&_retry='+attempt;
      // po 15 s bez odpowiedzi — informacja, że PLK odpowiada wolno; po 40 s rezygnujemy z tej próby
      const slowT=setTimeout(function(){const n=document.querySelector('#content .copy-note');if(n)n.textContent=T('train.plkSlow')},15000);
      let r;
      try{
        r=await fetch(url,{
          headers:{Accept:'application/json'},
          cache:'no-store',
          signal:AbortSignal.timeout?AbortSignal.timeout(40000):undefined
        });
      }finally{clearTimeout(slowT)}

      const text=await r.text();
      let data=null;

      try{
        data=JSON.parse(text);
      }catch(_){
        data=null;
      }

      if(r.ok && data && !data.error){
        try{data=await nightPrevRun(train,opts,q,data)||data}catch(e){}
        if(authorOn())data=keepConfirmed(data);
        renderTrain(train,data);
        try{trainHealth(train,opts,data)}catch(e){}
        try{if(window.Survey)Survey.action()}catch(e){}
        scheduleAutoRefresh(train,opts);
        saveLastTrainContext(train,data);
        lastTrainFetchAt=Date.now();
        lastTrainArgs=[train,opts];
        return;
      }

      const message=
        data?.error ||
        data?.details ||
        ('HTTP '+r.status);
      was429=eco&&/429/.test(String(message));

      if(attempt===delays.length-1){
        const err=new Error(message);
        if((data&&data.plkDown)||r.status>=500)err.plkDown=true;
        throw err;
      }
    }catch(e){
      if(attempt===delays.length-1)throw e;
    }
  }
}

async function loadTrain(){const train=qs('train');if(!train){setStatus(T('train.openHint'));return}setStatus(T('train.fetching'));loading(train);const idp=detailsParams();let schedule=idp.get('scheduleId')||idp.get('scheduledId');let order=idp.get('orderId');try{if(!schedule||!order){const found=await lookupCourseByNumber(train,idp)||await findCourseFromOpenedContext(train,idp);if(found){try{await fetchAndRenderTrain(train,found)}catch(e2){if(isPlkDownErr(e2)){showPlkDown(train,found,e2);return}throw e2}return}renderFallback(train,T('train.needLink'));return}const o1={schedule,order,trainOrderId:idp.get('trainOrderId'),station:idp.get('station'),date:idp.get('date')||todayIso()};try{await fetchAndRenderTrain(train,o1)}catch(e1){if(isPlkDownErr(e1)){showPlkDown(train,o1,e1);return}throw e1}}catch(e){document.getElementById('content').innerHTML='<div class="panel err">'+esc(T('train.fetchFailed',{msg:e.message}))+'</div>';setStatus(T('train.fetchFailedStatus'))}}
function renderTrain(train,data){
  const stations=Array.isArray(data.route)?data.route:[];
  // Zaznaczenia wsiadania/wysiadania resetujemy tylko przy faktycznie
  // NOWYM kursie — auto-odświeżenie co 5 min ładuje ten sam kurs od nowa
  // i nie powinno kasować tego, co użytkownik już zaznaczył.
  const isSameCourse=currentTrainData&&String(currentTrainData.scheduleId)===String(data.scheduleId)&&String(currentTrainData.orderId)===String(data.orderId);
  if(!isSameCourse){markBoardIdx=null;markAlightIdx=null;markMode=null;restoreMarksFromStorage(data,stations)}
  currentTrainData=data;currentStations=stations;
  // TODO 103: 🚏/🏁 z rozwinięcia trasy (wyszukiwarka, Pociąg + GZM, Pilnowane) — link niesie mb/ma; zaznaczamy raz i zdejmujemy je z adresu
  if(qs('mb')&&qs('ma')){
    const nmb=normStation(qs('mb')),nma=normStation(qs('ma'));
    const bi=stations.findIndex(s=>normStation(s.stationName)===nmb);let ai=-1;
    for(let k=Math.max(0,bi+1);k<stations.length;k++)if(normStation(stations[k].stationName)===nma){ai=k;break}
    try{const u=new URL(location.href);u.searchParams.delete('mb');u.searchParams.delete('ma');history.replaceState(history.state,'',u.pathname+u.search+u.hash)}catch(e){}
    // notatka 10.12 22:29: link tylko WYPEŁNIA formularz — bez zapisu zaznaczenia; zapis dopiero po „Dodaj do planu”
    // (wcześniej zapisywał od razu, więc każde późniejsze otwarcie kursu pokazywało stare stacje i skróconą trasę)
    if(bi>=0&&ai>bi){markBoardIdx=bi;markAlightIdx=ai;markMode=null;s176.kb=s176.ka=true;if(one180()){s176.pre=true;s176.b=bi;s176.a=ai;s176.open=true}else saveMarksToStorage()}
  }
  // 19.12 (Ex 43016 o 18:53: Jaworzno 00:15 i Kraków 00:42 jako „BRAK INFO Z API”): minuty liczone od północy dnia kursu
  // (operatingDate = dzień odjazdu ze stacji początkowej), więc stacje po północy są „jutro”, a nie „dawno minęły”
  const nm=nowMin()+1440*dayDiff(warsawToday(),data.operatingDate||qs('date')),absT=absMins(stations);
  let passedIdx=-1;
  stations.forEach((s,i)=>{if(s.status==='confirmed')passedIdx=i});
  let focusIdx=passedIdx>=0?passedIdx:stations.findIndex((s,i)=>{const t=absT[i];return t!=null&&t>=nm});
  if(focusIdx<0)focusIdx=0;
  const title=[data.category||qs('category')||'',data.trainNumber||train,data.name||qs('name')||''].filter(Boolean).join(' ');
  let st=statusHuman(data.status);
  let isCancelledTrain=String(data.status||'').trim().toUpperCase()==='X';
  // 23.11 (S8 40474): odwołanie NA ODCINKU — status pusty, jest tylko utrudnienie „…odwołany…”;
  // po jego zniknięciu PLK nie ma danych o ruchu (404), a minął już planowy odjazd.
  if(!isCancelledTrain){
    const pc=partialCancelSection(data,stations);
    if(pc){isCancelledTrain=true;st=[T('train.cancelSection',{a:pc.from,b:pc.to}),pc.zka?T('train.zka'):''];}
    else if(likelyCancelledTrain(data,stations)){isCancelledTrain=true;st=[T('train.likelyCancel'),T('train.likelyCancelWhy')];}
  }
  setStatus('');
  const lastStationText=data.lastConfirmedStation||T('train.noLastStation');
  const lastTimeText=data.lastConfirmedStation?(data.lastConfirmedTime||''):T('train.noHardConfirm');

  const mtCtxStation=qs('station');
  let mtIdx=mtCtxStation?stations.findIndex(s=>normStation(s.stationName)===normStation(mtCtxStation)):-1;
  if(mtIdx<0)mtIdx=0;
  const mtStation=stations[mtIdx].stationName;
  const mtTrainNum=String(data.trainNumber||train||'').trim();
  const mtFilled=isInMyTrains(mtStation,mtTrainNum);
  mtCtx={station:mtStation,trainNum:mtTrainNum};
  // B1/B2: nagłówek „pociąg → cel”, stan zwykłymi słowami, szczegóły PLK pod ⓘ
  let head114='';
  if(n114()&&stations.length){
    const f=stations[0],z=stations[stations.length-1],dep=shortTime(f.plannedDeparture||f.plannedTime||''),arr=shortTime(z.plannedArrival||z.plannedTime||'');
    const lt=data.lastConfirmedTime||'',ls=data.lastConfirmedStation||'',w=(k,d,p)=>{let v=window.I18n?I18n.t('common.n114.'+k,p):'';if(!v||v==='common.n114.'+k){v=d;for(const n in (p||{}))v=v.replace('{'+n+'}',p[n])}return v};
    const startT=absT[0];
    let line;
    if(isCancelledTrain)line='⛔ '+st[0]+(st[1]?' — '+st[1]:'');
    else if(ls&&data.isFinished)line='🏁 '+w('done','Dojechał: {s} {t}',{s:ls,t:lt});
    else if(ls)line='🟢 '+w('going','Jedzie · ostatnio: {s} {t}',{s:ls,t:lt});
    else if(startT!=null&&startT>nm)line='⏳ '+w('notYet','Jeszcze nie wyruszył · start {t}',{t:dep});
    else line='⚪ '+w('noConf','Brak potwierdzenia z PLK');
    head114='<div class="h114"><h1><span>🚆 '+esc(title||T('train.trainN',{train:train}))+' → '+esc(z.stationName)+'</span>'+((data.name||qs('name'))?'<span data-tn="'+esc(data.name||qs('name'))+'" hidden></span>':'')+' <button type="button" id="mtStarBtn" class="mt-star'+(mtFilled?' star-filled':'')+'" title="'+esc(mtFilled?T('index.myTrains.removeTitle'):T('index.myTrains.addTitle'))+'" onclick="addToMyTrains(this)">'+(mtFilled?'★':'☆')+'</button></h1><div class="h114s">'+esc(f.stationName+' '+dep+' → '+arr)+'</div></div>'+
      '<div class="panel"><div class="card"><div class="'+(isCancelledTrain?'hint hint-cancelled':'big')+'" style="font-size:16px">'+esc(line)+'</div><details class="legend"><summary>ⓘ '+esc(w('plk','szczegóły z PLK'))+'</summary><div class="hint">'+esc(T('train.statusLabel'))+': '+esc(st[0])+(st[1]?' ('+esc(st[1])+')':'')+'<br>'+esc(T('train.lastConfirmed'))+': '+esc(lastStationText)+(lastTimeText?' · '+esc(lastTimeText):'')+'</div></details></div>';
  }
  let html=head114||'<div class="panel"><div class="card"><div class="label">'+esc(T('train.trainLabel'))+'</div><div class="big"><span role="heading" aria-level="1">'+esc(title||T('train.trainN',{train:train}))+'</span>'+((data.name||qs('name'))?'<span data-tn="'+esc(data.name||qs('name'))+'" hidden></span>':'')+' <button type="button" id="mtStarBtn" class="mt-star'+(mtFilled?' star-filled':'')+'" title="'+esc(mtFilled?T('index.myTrains.removeTitle'):T('index.myTrains.addTitle'))+'" onclick="addToMyTrains(this)">'+(mtFilled?'★':'☆')+'</button></div><div class="hint'+(isCancelledTrain?' hint-cancelled':'')+'">'+esc(T('train.statusLabel'))+': '+esc(st[0])+(st[1]?' <span class="station-meta">('+esc(st[1])+')</span>':'')+'</div><div class="last-station"><div class="label">'+esc(T('train.lastConfirmed'))+'</div><div class="last-line"><span class="big">'+esc(lastStationText)+'</span><span class="hint">'+esc(lastTimeText)+'</span></div></div></div>';
  if(Array.isArray(data.disruptions)&&data.disruptions.length){
    html+='<div class="panel disruption-note"><div class="disruption-title">'+esc(T('train.disruptionTitle'))+'</div>'+data.disruptions.map(function(d){
      const stTxt=(d.stations&&d.stations.length)?d.stations.join(', '):'';
      return '<div class="disruption-row">'+esc(window.I18n?I18n.translateDisruption(d.message,d.code||null):d.message)+(stTxt?' <span class="disruption-station">('+esc(stTxt)+')</span>':'')+'</div>';
    }).join('')+'</div>';
  }
  html+=carrierLink(data);
  html+=mapLink(data,stations,mtStation,train,isCancelledTrain);
  // TODO 171: odcinek autobusu zastępczego z rozkładu PLK (pole bus: 1 = przyjazd, 2 = odjazd autobusem)
  {let a=-1,b=-1;for(let k=0;k<stations.length-1;k++)if((stations[k].bus&2)||(stations[k+1].bus&1)){if(a<0)a=k;b=k+1}
  if(a>=0)html+='<div class="panel" id="busNote" style="border-color:#b7791f;color:#fbbf24;font-weight:800">'+esc(T('train.busSec',{a:stations[a].stationName,b:stations[b].stationName}))+'</div>'}
  // 19.12 (Ex 43016 Praha → Kraków): część trasy poza siecią PLK — mówimy, od której stacji będą dane
  {const ab=stations.filter(x=>x.noOps).length,pf=stations.find(x=>!x.noOps);
  if(ab&&pf&&!stations.some(x=>x.status==='confirmed'))html+='<div class="panel" id="abroadNote" style="color:#cfe0f5">🌍 '+esc(T('train.abroadNote',{s:pf.stationName,t:pf.plannedArrival||pf.plannedTime||''},'Część trasy jest za granicą — PLK nie podaje tam pozycji ani opóźnień, więc nie wiadomo, czy pociąg jest punktualny. Pokazane godziny to tylko plan. Pierwsze dane PLK: {s} (plan {t}).').replace('{s}',pf.stationName).replace('{t}',pf.plannedArrival||pf.plannedTime||''))+'</div>'}
  const t114=(k,d)=>{const v=window.I18n?I18n.t('common.n114.'+k):'';return v&&v!=='common.n114.'+k?v:d};
  html+='<details class="legend"><summary>'+esc(n114()?t114('how','ⓘ Jak czytać'):T('train.legendSummary'))+'</summary><div class="hint">'+esc(n114()?t114('legend','✓ — PLK potwierdził przejazd przez stację. „Bez potwierdzenia PLK” — godzina minęła, a PLK nic nie podał. „Przejechał · bez potwierdzenia” — pociąg jest już dalej, ale PLK tej stacji nie potwierdził.'):T('train.legendText'))+'</div></details><div id="journalBar" class="journal-bar"></div><div id="journalSaveError" class="journal-note warn" style="display:none"></div><div class="route-table"><div class="rrow-head"><div>'+esc(T('train.colTime'))+'</div><div>'+esc(n114()?'+min':T('train.colDelay'))+'</div><div>'+esc(T('train.colStation'))+'</div><div>'+esc(T('train.colPlatform'))+'</div></div>';

  // TODO 74: tylko odcinek od wsiadania do wysiadki; reszta trasy pod „▸ wcześniejsze / dalsze stacje” (zaznaczenia 🚏/🏁 albo stacja z linku)
  const fr=foldRange(stations),here=passedIdx>=0&&stations[passedIdx]?stations[passedIdx].stationName:'';
  const foldBtn=(side,n)=>'<div class="rrow-fold"><button type="button" onclick="toggleFold(\''+side+'\')">'+esc(foldOpen[side]?T('train.foldHide'):T(side==='b'?'train.foldBefore':'train.foldAfter',{n:n}))+''+'</button></div>';
  // 📍 gdzie jest pociąg — zawsze nad trasą (notatka 20.11: brakowało przy kursie już za stacją wsiadania)
  if(passedIdx>=0&&here){const ht=stations[passedIdx].actualTime||stations[passedIdx].plannedTime||'';html+='<div class="rrow-fold" style="color:#cfe0f5;font-size:14px;padding:6px 6px 2px">'+(data.isFinished?'🏁 '+esc(T('train.foldDone',{s:here,t:ht})):'📍 '+esc(T('train.foldHereT',{s:here,t:ht})))+'</div>'}
  if(fr.b>0)html+=foldBtn('b',fr.b);
  stations.forEach((s,i)=>{
    let state='future',txt=T('train.bBefore'),badge='future';
    if(s.status==='confirmed'){
      state=(i===passedIdx?'current':'passed');txt=(i===passedIdx?T('train.bLast'):T('train.bPassed'));badge=state;
    }else if(passedIdx>=0&&i<passedIdx){
      // pociąg jest już na dalszej stacji, a PLK tej nie potwierdził (TODO 44) — „minięta”, nie „brak info”
      state='passed';const me=true;txt=T(me?'train.bPassedSeen':'train.bPassedNoConf');badge='info';   // TODO 332: czytelniejszy napis, na razie profil autora
    }else{
      const t=absT[i];
      if(t!=null&&t>=nm){
        if(i===passedIdx+1||(passedIdx<0&&i===focusIdx)){state='next';txt=T('train.bNext');badge='next'}
      }else if(s.noOps){
        state='info';txt=T('train.bAbroad',null,'za granicą · brak danych');badge='info';   // 19.12: PLK nie ma danych zza granicy
      }else{
        state='info';txt=T('train.bNoInfo');badge='info';
      }
    }
    const hasPlatform=s.platform&&s.platform!=='-';
    const hasTrack=s.track&&s.track!=='-';
    if(fr.a>=0&&i===fr.a+1&&fr.a<stations.length-1&&!foldOpen.a)html+=foldBtn('a',stations.length-1-fr.a);
    const folded=(fr.b>0&&i<fr.b&&!foldOpen.b)||(fr.a>=0&&i>fr.a&&!foldOpen.a);
    html+='<div id="station-'+i+'" class="rrow '+state+(folded?' folded':'')+'">'
      +'<div class="time-cell">'+(window.OS337&&OS337.on?OS337.time(s,state==='future'||state==='next'?'future':state):renderTime(s,state==='future'||state==='next'?'future':state))+'</div>'
      +'<div class="delay-cell">'+renderDelayCol(s)+'</div>'
      +'<div class="station-cell">'+(!n114()?'<span class="badge '+badge+'">'+esc(txt)+'</span>':s.status==='confirmed'&&i!==passedIdx?'<span class="badge '+badge+'"><span aria-hidden="true">✓</span><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">'+esc(txt)+'</span></span>':badge==='future'?'':'<span class="badge '+badge+'">'+esc(txt===T('train.bNoInfo')?t114('noPlk','bez potwierdzenia PLK'):txt)+'</span>')+'<div class="station-name">'+esc(s.stationName)+'</div><div class="mark-btns">'+(i<stations.length-1?'<button type="button" class="mark-btn board" data-idx="'+i+'" aria-label="'+esc(T('train.boardHere')+': '+s.stationName)+'" title="'+esc(T('train.boardHere'))+'" onclick="markBoard('+i+')">🚏<span class="l294">'+esc(T('train.boardHere'))+'</span></button>':'')+(i>0?'<button type="button" class="mark-btn alight" data-idx="'+i+'" aria-label="'+esc(T('train.alightHere')+': '+s.stationName)+'" title="'+esc(T('train.alightHere'))+'" onclick="markAlight('+i+')">🏁<span class="l294">'+esc(T('train.alightHere'))+'</span></button>':'')+'</div></div>'
      +'<div class="platform-cell">'+(window.OS337&&OS337.on?OS337.plat(s):'<div class="plat-num">'+(hasPlatform?esc(s.platform):'—')+'</div>'+(hasTrack?'<div class="plat-track">'+esc(T('train.track',{track:s.track}))+'</div>':''))+'</div>'
    +'</div>';
  });

  if(fr.a>=0&&fr.a<stations.length-1&&foldOpen.a)html+=foldBtn('a',stations.length-1-fr.a);
  html+='</div></div>';document.getElementById('content').innerHTML=html;try{window.NazwyPociagow&&NazwyPociagow.scan(document.getElementById('content'))}catch(e){}updateMarkButtons();waitCause(data,stations);recoveryNote(data,stations);ksCause(train,data);rotNote(train,data);addGzmButtons();renderJournalBar();apply176();setTimeout(()=>{let el=document.getElementById('station-'+focusIdx);if(el&&el.classList.contains('folded'))el=document.getElementById('station-'+fr.b);if(el)el.scrollIntoView({behavior:'smooth',block:'center'})},150);
}
// TODO 341 (profil autora): obieg składu także tutaj — ten sam rachunek co w Pilnowanych (guard-core.js, pobierany tylko gdy potrzebny)
const rotMemo={};let rotCoreP=null;
function rotCore(){
  if(window.GuardCore)return Promise.resolve(window.GuardCore);
  if(!rotCoreP)rotCoreP=new Promise(function(ok){const s=document.createElement('script');s.src='/guard-core.js';s.onload=function(){const G=window.GuardCore;fetch('/data/obiegi.json').then(function(r){return r.ok?r.json():null}).then(function(j){G.setRotPairs(j)}).catch(function(){}).then(function(){ok(G)})};s.onerror=function(){rotCoreP=null;ok(null)};document.head.appendChild(s)});
  return rotCoreP;
}
function rotNote(train,data){
  const r=data&&data.route,date=data&&data.operatingDate;
  if(!r||!r.length||!date||date!==todayIso())return;
  const num=String(data.trainNumber||train),started=!!data.lastConfirmedStation,k=date+'|'+num+'|'+started;
  rotCore().then(function(G){
    if(!G||!G.rotationQuery(data,date,started))return;
    let hit=rotMemo[k];
    if(!hit||(!started&&Date.now()-hit.at>300000)){
      const get=function(u){return fetch(u,{cache:'no-store'}).then(function(x){return x.json()}).catch(function(){return null})};
      hit=rotMemo[k]={at:Date.now(),p:G.rotationResolve(data,num,date,function(q){return get('/api/departures?'+new URLSearchParams(q))},function(x,d){return get('/api/train-details?'+new URLSearchParams({scheduleId:x.scheduleId,orderId:x.orderId,operatingDate:d,train:x.train}))},started).catch(function(){return null})};
    }
    return hit.p.then(function(rot){
      const box=document.getElementById('content');
      if(currentTrainData!==data||box.querySelector('.rot-note'))return;
      const lang=window.I18n&&I18n.getLang?I18n.getLang():'pl',st=r[0].stationName;
      const el=document.createElement('div');el.className='panel rot-note';el.style.color='#cfe0f5';
      el.textContent='🔁 '+(rot?G.rotationLine(rot,st,lang,{hedge:true}):G.gx(lang,'rotNone',{st:st}));
      const after=box.querySelector('.carrier-link')||box.querySelector('.panel');
      if(after)after.after(el);else box.prepend(el);
    });
  });
}
// TODO 272: pod przyczyną PLK — przyczyna z komunikatu Kolei Śląskich (tylko gdy KŚ ją podają).
const ksMemo={};
// TODO 336: odnośnik do komunikatów przewoźnika; adresy w /przewoznicy.js, niczego nie pobieramy
function carrierLink(data){
  const c=window.PRZEWOZNICY&&PRZEWOZNICY[data.carrier];if(!c)return '';
  return '<div class="panel carrier-link"><a href="'+esc(c[1])+'" target="_blank" rel="noopener" style="color:#ffcc00;font-weight:700">🚧 '+esc(T('train.carrierNews',{c:c[0]},'Komunikaty: {c}'))+' ↗</a></div>';
}
function ksCause(train,data){
  const no=(String(train||'').match(/[0-9]{4,6}/)||[])[0];
  if(!no||data.isFinished||data.operatingDate!==todayIso())return;
  const hit=ksMemo[no];
  if(!hit||Date.now()-hit.at>300000)ksMemo[no]={at:Date.now(),p:fetch('/api/ks-cause?train='+no).then(function(r){return r.ok?r.json():null}).catch(function(){return null})};
  ksMemo[no].p.then(function(j){
    const box=document.getElementById('content');
    if(!j||!j.cause||currentTrainData!==data||box.querySelector('.ks-cause'))return;
    const el=document.createElement('div');el.className='panel disruption-note ks-cause';
    el.innerHTML='<div class="disruption-title">Koleje Śląskie</div><div>'+esc(T('train.ksFrom',{c:j.cause},'z powodu {c}'))+'</div><a href="'+esc(j.url)+'" target="_blank" rel="noopener">'+esc(T('train.ksLink',null,'komunikat KŚ'))+' ↗</a>';
    const plk=box.querySelector('.disruption-note');
    if(plk)plk.after(el);else box.prepend(el);
  });
}
// "Moje pociągi" trzyma prostą listę {station,trainNum,planTime} pod tym
// samym kluczem co moje-pociagi/index.html. Stacją jest ta, z której ktoś
// przyszedł na ten bieg (qs('station') — z tablicy albo z listy Moich
// pociągów), a w braku takiego kontekstu pierwsza stacja trasy.
// 🚌 Przesiadki GZM (TEST — tylko profil autora albo podgląd gałęzi gzm):
// przy stacjach z przystankami GZM przycisk otwierający zakładkę „GZM” w
// planerze z tym pociągiem (przyjazd + opóźnienie liczone jak w strażniku).
var gzmIndexP=null;
function gzmEnabled(){return true}
function addGzmButtons(){
  if(!gzmEnabled()||!currentTrainData)return;
  if(!gzmIndexP)gzmIndexP=fetch('/api/gzm-data/index.json').then(function(r){return r.ok?r.json():null}).catch(function(){return null});
  gzmIndexP.then(function(ix){
    if(!ix||!ix.stations)return;
    var byName={},farBy={};ix.stations.forEach(function(x){if(x.s&&x.s.length)byName[normStation(x.n)]=x.id;else if(x.far&&x.far.length)farBy[normStation(x.n)]=x});
    // stacje bez przystanku w zwykłym zasięgu: 🚌 z fioletowym „D” (najbliższy przystanek dalej niż zwykle) — TEST: tylko profil autora
    var farOn=true;   // dla wszystkich od v5.25
    var d=currentTrainData,first=(currentStations[0]||{}).stationName||'';
    currentStations.forEach(function(st,i){
      var id=byName[normStation(st.stationName)],far=null;
      if(!id&&farOn){far=farBy[normStation(st.stationName)];if(far)id=far.id}
      if(!id||i===0)return;
      var row=document.getElementById('station-'+i),box=row&&row.querySelector('.mark-btns');
      if(!box||box.querySelector('.gzm'))return;
      var m=/(\d{1,2}):(\d{2})/.exec(String(st.plannedArrival||st.plannedTime||st.plannedDeparture||''));
      var p=new URLSearchParams({gzm:String(id),arr:m?(m[1].length<2?'0':'')+m[1]+':'+m[2]:'',date:d.operatingDate||'',orderId:d.orderId||'',scheduleId:d.scheduleId||'',train:d.trainNumber||'',from:first});
      var a=document.createElement('a');a.className='mark-btn gzm';a.href='/planer/?'+p.toString();a.title=T('train.gzmTitle');a.textContent='🚌';
      if(far){
        var dm=far.far[0][1],dTxt=dm<950?(Math.round(dm/10)*10)+' m':(Math.round(dm/100)/10).toString().replace('.',',')+' km';
        a.title=T('train.gzmFarTitle',{s:far.far[0][0],d:dTxt});a.setAttribute('aria-label',a.title);
        a.style.position='relative';
        var bd=document.createElement('span');bd.textContent=T('gzm.farLetter');
        bd.style.cssText='position:absolute;top:-6px;right:-6px;width:16px;height:16px;border-radius:50%;background:#a855f7;color:#fff;font-size:10px;font-weight:900;display:flex;align-items:center;justify-content:center;line-height:1';
        a.appendChild(bd);
      }
      box.appendChild(a);
      // TODO 72 etap 2 (notatka uw8rsw, profil autora): 🚲 przy stacjach w zasięgu GZM — stuknięcie pokazuje najbliższy Metrorower
      if(window.BikesNear&&BikesNear.on()&&!box.querySelector('.bike')){
        var bb=document.createElement('button');bb.type='button';bb.className='mark-btn bike';bb.textContent='🚲';bb.title=T('bikes.title');bb.setAttribute('aria-label',bb.title);
        bb.onclick=function(ev){ev.preventDefault();ev.stopPropagation();
          var pn=row.nextElementSibling;if(pn&&pn.classList.contains('bike-panel')){pn.remove();return}
          pn=document.createElement('div');pn.className='bike-panel';pn.style.cssText='grid-column:1/-1;flex:0 0 100%;width:100%;box-sizing:border-box;margin:-2px 0 8px;padding:6px 9px;border:1px solid #2b4a3a;border-radius:9px;background:rgba(22,101,52,.12);color:#dcfce7;font-size:13px;line-height:1.45';
          pn.textContent='🚲 …';row.parentNode.insertBefore(pn,row.nextSibling);
          BikesNear.get(st.stationName).then(function(dd){var h=BikesNear.lineHtml(dd,st.stationName);pn.innerHTML=h||('🚲 '+esc(T('bikes.noneAt',{s:st.stationName})));});
        };
        box.appendChild(bb);
      }
    });
  });
}
const MY_TRAINS_KEY='rafstakMojePociagiV4';
// Kontekst gwiazdki z ostatniego renderu — do poprawienia jej stanu po
// świeżym odczycie listy z profilu (ProfileSync.refreshMyTrains).
var mtCtx=null;
function refreshMyTrainsStar(){
  if(!(window.ProfileSync&&ProfileSync.getToken()&&ProfileSync.refreshMyTrains))return;
  ProfileSync.refreshMyTrains().then(function(){if(mtCtx)markStarState(isInMyTrains(mtCtx.station,mtCtx.trainNum))}).catch(function(){});
}
refreshMyTrainsStar();
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')refreshMyTrainsStar()});
function isInMyTrains(station,trainNum){
  let list=[];
  try{list=JSON.parse(localStorage.getItem(MY_TRAINS_KEY));if(!Array.isArray(list))list=[]}catch(e){list=[]}
  const norm=s=>String(s).replace(/\D/g,'');
  return list.some(x=>x.station===station&&norm(x.trainNum)===norm(trainNum));
}
function markStarState(filled){
  const btn=document.getElementById('mtStarBtn');
  if(!btn)return;
  if(filled){btn.classList.add('star-filled');btn.textContent='★';btn.title=T('index.myTrains.removeTitle')}
  else{btn.classList.remove('star-filled');btn.textContent='☆';btn.title=T('index.myTrains.addTitle')}
}
function addToMyTrains(btnEl){
  if(!currentTrainData||!currentStations.length)return;
  const data=currentTrainData,stations=currentStations;
  const ctxStation=qs('station');
  let idx=ctxStation?stations.findIndex(s=>normStation(s.stationName)===normStation(ctxStation)):-1;
  if(idx<0)idx=0;
  const anchor=stations[idx];
  const station=anchor.stationName;
  const trainNum=String(data.trainNumber||qs('train')||'').trim();
  const planTime=(String(anchor.plannedDeparture||anchor.plannedTime||'').match(/\d{1,2}:\d{2}/)||[])[0]||'';
  if(!station||!trainNum){setStatus(T('index.myTrains.missingData'));showToastNear(btnEl,T('index.myTrains.missingDataToast'));return}
  let list=[];
  try{list=JSON.parse(localStorage.getItem(MY_TRAINS_KEY));if(!Array.isArray(list))list=[]}catch(e){list=[]}
  const norm=s=>String(s).replace(/\D/g,'');
  const existingIdx=list.findIndex(x=>x.station===station&&norm(x.trainNum)===norm(trainNum));
  if(existingIdx>=0){
    list.splice(existingIdx,1);
    try{localStorage.setItem(MY_TRAINS_KEY,JSON.stringify(list))}catch(e){}
    if(window.ProfileSync){
      if(ProfileSync.pushBeacon)ProfileSync.pushBeacon({trains:list});
      else ProfileSync.push({trains:list});
    }
    setStatus(T('index.myTrains.removedStatus',{train:trainNum,station:station}));
    markStarState(false);
    showToastNear(btnEl,T('index.myTrains.removed',{train:trainNum}));
    return;
  }
  list.push({station,trainNum,planTime:planTime||'--:--'});
  try{localStorage.setItem(MY_TRAINS_KEY,JSON.stringify(list))}catch(e){}
  if(window.ProfileSync){
    if(ProfileSync.pushBeacon)ProfileSync.pushBeacon({trains:list});
    else ProfileSync.push({trains:list});
  }
  setStatus(T('index.myTrains.addedStatus',{train:trainNum,station:station}));
  markStarState(true);
  showToastNear(btnEl,T('index.myTrains.added',{train:trainNum}));
}
function saveLastTrainContext(train,data){
  try{
    const label=[data.category||qs('category')||'',data.trainNumber||train,data.name||qs('name')||''].filter(Boolean).join(' ');
    const ctx={
      url:location.pathname+location.search,
      label:label||('Pociąg '+train),
      savedAt:Date.now()
    };
    // Do profilu (KV — dzienny limit zapisów) tylko przy ZMIANIE pociągu:
    // ta funkcja leci też przy każdym auto-odświeżeniu co 5 min, a otwarta
    // cały dzień karta dawała 12 zapisów na godzinę z tym samym pociągiem.
    let prevUrl='';
    try{prevUrl=(JSON.parse(localStorage.getItem('plkLastTrain')||'null')||{}).url||''}catch(e){}
    localStorage.setItem('plkLastTrain',JSON.stringify(ctx));
    if(prevUrl!==ctx.url&&window.ProfileSync&&ProfileSync.getToken())ProfileSync.push({lastTrain:ctx});
  }catch(e){}
}
function renderFallback(train,msg){setStatus(T('train.noIds'));document.getElementById('content').innerHTML='<div class="panel"><h2>'+esc(T('train.trainN',{train:train}))+'</h2><div class="err">'+esc(msg||T('train.noIdsErr'))+'</div><p class="hint">'+esc(T('train.noIdsHint'))+'</p><a class="btn green" target="_blank" rel="noopener" href="'+esc(portalUrl(train))+'">'+esc(T('train.portalBtn'))+'</a></div>'}
document.addEventListener('DOMContentLoaded',function(){
  syncTypicalTripsFromProfile();
  syncMarksFromProfile();
  // Start po wczytaniu słownika — inaczej pierwszy render byłby po polsku.
  (window.I18n?I18n.ready:Promise.resolve()).then(function(){if(qs('train'))loadTrain()});
  const overlay=document.getElementById('manualSaveOverlay');
  if(overlay){
    overlay.addEventListener('click',function(e){if(e.target===overlay)closeManualSaveForm()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&overlay.classList.contains('open'))closeManualSaveForm()});
  }
});
// Timery (scheduleAutoRefresh) bywają wstrzymywane, gdy strona trafia do
// bfcache — po powrocie wznawiają się, ale mogły przespać kawałek 5-minutowego
// okna. Gdy dane są starsze niż AUTO_REFRESH_MS, dociągamy je od razu.
// Zmiana języka: przerysowujemy bieg z już pobranych danych (bez zapytania do PLK).
window.addEventListener('langchange',function(){if(currentTrainData&&lastTrainArgs){renderTrain(lastTrainArgs[0],currentTrainData)}});
window.addEventListener('pageshow',function(e){if(e.persisted)refreshOnReturn()});
</script>
</body>
</html>`;

export async function onRequest(context) {
  const request = context.request;
  const url = new URL(request.url);
  const action = url.searchParams.get('action') || '';
  const key = getApiKey(context);

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_JSON });

  if (action === 'station-names') {
    if (!key) return json({ ok: false, status: 'AUTH', human: 'Problem autoryzacji API', error: 'Brak PLK_API_KEY/PDP_API_KEY' }, 500);
    const ids = (url.searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean);
    return json(await resolveStationNames(ids, key));
  }

  if (action === 'debug') {
    return json({ ok: true, path: url.pathname, query: Object.fromEntries(url.searchParams.entries()), message: 'Debug /train działa. HTML jest zwracany tylko bez action.' });
  }

  return htmlResponse(HTML);
}
