// 🛡️ Widok pilnowanych połączeń (zakładka „Pilnowane” w planerze; dawniej
// osobna strona /pilnowane/, która teraz tu przekierowuje). Wymaga
// guard-core.js, guard-store.js (i opcjonalnie alarm-sound.js, i18n.js).
//   var v = GuardView.mount(element, { focusId, onCount(n) });
//   v.start()  — pokazany: odświeża i odpytuje PLK (co 1–5 min)
//   v.stop()   — ukryty: bez odpytywania
(function () {
  'use strict';
  // notatka 0uu1zy (2.12): obieg z „prawdopodobnie” i przyczyną PLK — na razie profil autora
  function rotOpt() { return { hedge: true }; }   // dla wszystkich od 2.12 ok. 21:40 (decyzja autora po testach)
  var STYLE =
    '.gv .notice{background:rgba(255,204,0,.08);border:1px solid rgba(255,204,0,.5);color:#ffe27a;border-radius:12px;padding:10px 12px;font-size:13.5px;line-height:1.45;margin:10px 0}' +
    '.gv .notice a{color:#ffe27a}' +
    '.gv .btn-sm{border:0;border-radius:10px;background:var(--blue);color:#fff;font-weight:800;cursor:pointer;font-family:inherit;padding:7px 11px;font-size:12.5px}' +
    '.gv .btn-sm.secondary{background:var(--grey)}.gv .btn-sm.danger{background:#7f1d1d}' +
    '.gv .gv-settings{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;margin:12px 0}' +
    '.gv .gv-settings summary{cursor:pointer;font-weight:800;font-size:14px}' +
    '.gv .set-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 0;font-size:13.5px;flex-wrap:wrap}' +
    '.gv .set-row select{width:auto;background:var(--card);color:#fff;border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:13.5px}' +
    '.gv .set-row input{width:auto;margin:0}' +
    '.gv .card{background:var(--panel);border:1px solid var(--line);border-left:6px solid var(--grey);border-radius:14px;padding:12px 14px;margin:12px 0}' +
    '.gv .card.s-ok{border-left-color:var(--green)}.gv .card.s-risk{border-left-color:var(--yellow)}.gv .card.s-broken{border-left-color:var(--red)}.gv .card.s-cancelled{border-left-color:#000;background:#151a20}' +
    '.gv .card.hl{box-shadow:0 0 0 2px var(--cyan)}' +
    '.gv .c-head.gv-fold{cursor:pointer}.gv .gv-sum{color:var(--muted);font-size:12.5px;margin-top:6px}.gv .gv-fbtn{border:0;background:none;color:var(--muted);cursor:pointer;font-size:12.5px;padding:4px 0 0}' +
    '.gv .c-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}' +
    '.gv .c-route{font-weight:800;font-size:15.5px;line-height:1.3}' +
    '.gv .c-date{color:var(--muted);font-size:12.5px;margin-top:2px}' +
    '.gv .chip{flex:0 1 auto;max-width:48%;border-radius:12px;padding:5px 10px;font-size:12.5px;font-weight:800;background:var(--grey);text-align:center;line-height:1.3}' +
    '.gv .chip.s-ok{background:rgba(93,211,158,.18);color:var(--green)}.gv .chip.s-risk{background:rgba(255,204,0,.16);color:var(--yellow)}' +
    '.gv .chip.s-broken{background:rgba(255,77,77,.18);color:var(--red)}.gv .chip.s-cancelled{background:#000;color:#fff}.gv .chip.s-missed{background:rgba(255,77,77,.18);color:var(--red)}.gv .chip.s-done{background:rgba(34,211,238,.15);color:var(--cyan)}' +
    '.gv .leg{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;padding:8px 0;border-top:1px solid #2a3a4c;font-size:13.5px}' +
    '.gv .leg:first-of-type{border-top:0}' +
    '.gv .gv-gzm{cursor:pointer;position:relative;padding-right:18px;border-radius:8px}.gv .gv-gzm:hover{background:rgba(255,255,255,.04)}.gv .gv-gzm::after{content:"▾";position:absolute;right:4px;top:50%;transform:translateY(-50%);color:var(--muted)}' +
    '.gv a.leg{color:inherit;text-decoration:none;border-radius:8px;position:relative;padding-right:18px}' +
    '.gv .gv-rail{cursor:pointer;position:relative;padding-right:18px;border-radius:8px}.gv .gv-rail:hover{background:rgba(255,255,255,.04)}.gv .gv-rail::after{content:"▾";position:absolute;right:4px;top:50%;transform:translateY(-50%);color:var(--muted);font-size:14px}' +
    '.gv .gv-trn{display:inline-block;min-height:24px;color:#8fb8f5;text-decoration:underline;text-underline-offset:3px}.gv .gv-rtrip{margin:2px 0 6px 0;font-size:13px}.gv .gv-rtrip .r{display:grid;grid-template-columns:52px 1fr;gap:6px;padding:2px 0;opacity:.85}.gv .gv-rtrip .r.me{font-weight:800;opacity:1}.gv .gv-rtrip summary{cursor:pointer;color:var(--muted)}' +
    '.gv a.leg:hover{background:rgba(255,255,255,.04)}' +
    '.gv a.leg::after{content:"›";position:absolute;right:4px;top:50%;transform:translateY(-50%);color:var(--muted);font-size:20px}' +
    '.gv .leg-t{font-weight:800}.gv .leg-t small{display:block;color:var(--muted);font-weight:400}' +
    '.gv .leg-train{font-weight:800}.gv .leg-st{color:var(--muted);overflow-wrap:anywhere}' +
    '.gv .dl{font-weight:800}.gv .dl.late{color:var(--yellow)}.gv .dl.vlate{color:var(--red)}.gv .dl.ontime{color:var(--green)}' +
    '.gv .src{color:var(--muted);font-size:11.5px}' +
    '.gv .xfer{margin:4px 0 4px 72px;padding:8px 10px;border-radius:10px;background:var(--card);font-size:13px;line-height:1.45}' +
    '.gv .xfer.s-ok{border:1px solid rgba(93,211,158,.4)}.gv .xfer.s-risk{border:1px solid rgba(255,204,0,.55)}.gv .xfer.s-broken,.gv .xfer.s-cancelled{border:1px solid rgba(255,77,77,.6)}' +
    '.gv .xfer .warn{color:var(--yellow)}' +
    '.gv .rem{margin-top:10px;padding:9px 10px;border:1px solid #6b5d1a;border-radius:10px;background:rgba(255,212,0,.06);font-size:13.5px}' +
    '.gv .rem label.rem-t{display:flex;gap:8px;align-items:center;font-weight:800;cursor:pointer}' +
    '.gv .rem-row{margin-top:7px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}' +
    '.gv .rem input[type=number]{width:62px;padding:5px;border-radius:7px;border:1px solid #48627c;background:#223244;color:#fff;font-size:14px}' +
    '.gv .rem-chip{display:inline-flex;gap:6px;align-items:center;border:1px solid #6b5d1a;border-radius:14px;padding:4px 9px;background:#2a2410}' +
    '.gv .rem-chip button{border:0;background:transparent;color:#ff8a8a;cursor:pointer;font-size:13px;padding:0}' +
    '.gv .tn summary{cursor:pointer;font-weight:800;font-size:14px}.gv .tn-f input[type=text]{width:100%;box-sizing:border-box;margin-top:9px;font-size:16px}.gv .tn-f select{max-width:100%}' +
    '.gv .tn-f input,.gv .tn-f select,.gv .tn-due input{padding:7px 9px;border-radius:7px;border:1px solid #48627c;background:#223244;color:#fff;font-size:15px}' +
    '.gv .tn-it{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:8px;overflow-wrap:anywhere}.gv .tn-it button{border:0;background:transparent;color:#ff8a8a;font-size:16px;min-width:36px;min-height:36px;cursor:pointer}' +
    '.gv .tn-due{border:2px solid #ffd400;border-radius:12px;background:rgba(255,212,0,.1);padding:10px 12px;margin:10px 0;overflow-wrap:anywhere}.gv .tn-due.tn-sn{border-width:1px;background:transparent}.gv .tn-due.tn-hl{box-shadow:0 0 0 3px rgba(255,212,0,.35)}.gv .tn-due label{font-size:13.5px}' +
    '.gv .rem-note{color:#b8c3cf;font-size:12px;line-height:1.4}' +
    '.gv .c-foot{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:space-between;margin-top:10px}' +
    '.gv .c-meta{color:var(--muted);font-size:11.5px}' +
    '.gv .c-actions{display:flex;gap:6px;flex-wrap:wrap}' +
    '.gv .badge{display:inline-block;font-size:11px;border-radius:999px;padding:2px 7px;background:#2b3e52;color:var(--muted);margin-left:6px;vertical-align:middle}' +
    '.gv .alts{margin-top:10px;border-top:1px dashed var(--line);padding-top:10px}' +
    '.gv .alts h4{margin:0 0 6px;font-size:13.5px}' +
    '.gv .alt{display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--card);border-radius:10px;padding:8px 10px;margin:6px 0;font-size:13px}' +
    '.gv .alt b{font-size:14px}' +
    '.gv .alt>.btn-sm{flex:none;white-space:nowrap;padding:7px 10px;font-size:13px}.gv .alt>div:first-child{min-width:0}' +
    '.gv .ask{margin-top:10px;border-top:1px dashed var(--line);padding-top:10px}' +
    '.gv .ask h4{margin:0 0 6px;font-size:14px}' +
    '.gv .ask label{display:flex;gap:8px;align-items:flex-start;font-size:13px;margin:6px 0;color:var(--muted)}' +
    '.gv .ask label input{width:auto;margin:2px 0 0}' +
    '.gv .ask label b{color:#fff}' +
    '.gv .ask .btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}' +
    '.gv .ask .btn-sm.ok{background:#15803d}' +
    '.gv .saved-msg{background:rgba(93,211,158,.12);border:1px solid rgba(93,211,158,.5);color:#bff3d8;border-radius:12px;padding:10px 12px;font-size:13.5px;margin:10px 0}' +
    '.gv .plan-strike{text-decoration:line-through;color:var(--muted);font-weight:400}' +
    '.gv .t-ok{color:var(--green)}.gv .t-late{color:var(--yellow)}.gv .t-vlate{color:var(--red)}' +
    '.gv .leg-t small .plan-strike{display:inline}' +
    '.gv .xtimes{font-size:12.5px;color:var(--muted);margin-top:2px}' +
    '.gv .empty{text-align:center;color:var(--muted);padding:24px 10px;font-size:14px;line-height:1.5}' +
    '.gv .empty a{color:var(--cyan)}' +
    '.gv .waiting{color:var(--muted);font-size:13px;margin-top:6px}' +
    '@media(max-width:480px){.gv .xfer{margin-left:0}.gv .leg{grid-template-columns:82px minmax(0,1fr)}}';

  // TODO 252 (19.12): numer stanowiska przy przystanku jak w Rozkładach (GZM „2469011-00601t” → 1t, Kraków „802-06” → 6);
  // nowe miasta („wro_11206”) bez numeru — z ich kodów nie da się go pewnie odczytać
  function standTxt(code) {
    var c = String(code || ""); if (!c || /^[a-z]{3}_/.test(c)) return "";
    var m = /(\d{2})([a-z]*)$/i.exec(c); if (!m || !+m[1]) return "";
    var n = String(+m[1]) + m[2];   // litera zostaje: „t” = przystanek tramwajowy, A/B = słupki
    return T('linie.postS', { n: n }, 'st. ' + n).replace('{n}', n);
  }
  function standTag(code) { var t = standTxt(code); return t ? ' <span class="src" title="' + esc(T('linie.postT', null, 'stanowisko')) + '">' + esc(t) + '</span>' : ''; }
  function T(k, p, fb) { if (window.I18n) { var v = I18n.t(k, p); if (v !== k) return v; } return fb != null ? fb : k; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var EMO = { ok: '🟢', risk: '🟡', broken: '🔴', missed: '🔴', cancelled: '⚫', nodata: '❔', done: '🏁', waiting: '⏳' };

  function nowWarsawMin(dateStr) {
    var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    var g = function (t) { return (p.find(function (x) { return x.type === t; }) || {}).value; };
    var today = g('year') + '-' + g('month') + '-' + g('day');
    var m = (+g('hour') % 24) * 60 + (+g('minute'));
    var dd = Math.round((Date.parse(today) - Date.parse(dateStr)) / 86400000);
    return m + dd * 1440;
  }

  function remOn() { return true; }   // ⏰ przypomnienia — dla wszystkich od v5.25

  function mount(root, opts) {
    opts = opts || {};
    var G = window.GuardCore, S = window.GuardStore;
    try { if (G && G.setSoftMargin) G.setSoftMargin(true); } catch (e) {}   /* 10.12.2026: dla wszystkich (decyzja autora „wypychamy wszystko”) */ 
    if (!document.getElementById('guard-view-css')) {
      var st = document.createElement('style'); st.id = 'guard-view-css'; st.textContent = STYLE; document.head.appendChild(st);
    }
    root.classList.add('gv');
    root.innerHTML =
      '<div class="gv-push"></div>' +
      '<details class="gv-settings">' +
      '<summary data-i18n="guard.settings">' + esc(T('guard.settings', null, '⚙️ Ustawienia pilnowania')) + '</summary>' +
      '<div class="set-row"><label for="gvLead" data-i18n="guard.leadLabel">' + esc(T('guard.leadLabel', null, 'Zacznij pilnować przed odjazdem')) + '</label>' +
      '<select id="gvLead"><option value="60">1 h</option><option value="120">2 h</option><option value="180">3 h</option><option value="240">4 h</option></select></div>' +
      '<div class="set-row"><label for="gvMin" data-i18n="guard.minLabel">' + esc(T('guard.minLabel', null, 'Minimalny czas na przesiadkę')) + '</label>' +
      '<select id="gvMin"><option value="2">2 min</option><option value="3">3 min</option><option value="5">5 min</option><option value="7">7 min</option><option value="10">10 min</option><option value="15">15 min</option></select></div>' +
      '<div class="set-row"><label for="gvAuto" data-i18n="guard.autoPlanLabel">' + esc(T('guard.autoPlanLabel', null, 'Pilnuj automatycznie przejazdów z planu w dzienniczku')) + '</label><input type="checkbox" id="gvAuto" /></div>' +
      '<div class="set-row"><label for="gvSound" data-i18n="guard.soundLabel">' + esc(T('guard.soundLabel', null, '🔊 Dźwięk Rp1 przy pogorszeniu (gdy aplikacja jest otwarta)')) + '</label><input type="checkbox" id="gvSound" /></div>' +
      (remOn() ? '<div class="set-row"><label for="gvVol">' + esc(T('guard.rem.vol', null, '🔊 Głośność alarmu Rp1 (aplikacja otwarta)')) + '</label><span style="display:flex;gap:8px;align-items:center"><input type="range" id="gvVol" min="0" max="100" step="5" style="width:120px">' +
        '<button type="button" class="btn-sm secondary" id="gvTest">▶ ' + esc(T('guard.rem.test', null, 'Odsłuchaj')) + '</button></span></div>' : '') +
      '</details>' +
      '<div class="gv-list"></div>';
    var q = function (sel) { return root.querySelector(sel); };
    var list = q('.gv-list');

    var cache = {};          // scheduleId|orderId|date → {at, data}
    var trend = {};          // id → [delayA…] (trend „opóźnienie rośnie”)
    var results = {};        // id → wynik evaluate
    var alts = {};           // id → {loading|list|error}
    var lastAt = 0, timer = null, shown = false, started = false;
    var focusId = opts.focusId || null;
    var savedMsg = '';

    function count() { if (opts.onCount) opts.onCount(S.all().length); }
    function statusText(s) { return T('guard.status.' + s, null, { ok: 'OK', risk: 'przesiadka zagrożona', broken: 'przesiadka prawdopodobnie zerwana', cancelled: 'pociąg odwołany', nodata: 'brak danych', done: 'dojechano', missed: 'przesiadka nieudana', waiting: 'czeka na start' }[s] || s); }
    function delayHtml(d, src) {
      if (d == null) return '';
      var cls = d >= 10 ? 'vlate' : (d >= 3 ? 'late' : 'ontime');
      var srcT = src === 'live' ? T('gzm.live', null, 'na żywo') : src === 'sched' ? T('gzm.sched', null, 'wg rozkładu') : src === 'forecast' ? T('guard.src.forecast', null, 'prognoza PLK') : src === 'fcBlock' ? T('guard.src.fcBlock', null, 'prognoza — autobus kończy poprzedni kurs') : (src === 'confirmed' ? T('guard.src.confirmed', null, 'potwierdzone') : (src === 'notStarted' ? T('guard.src.notStarted', null, 'jeszcze nie wyjechał') : ''));
      return ' <span class="dl ' + cls + '">' + (d > 0 ? '+' + d : d === 0 ? '0' : d) + ' min</span>' + (srcT ? ' <span class="src">(' + esc(srcT) + ')</span>' : '');
    }

    function curLang() { return window.I18n && I18n.getLang ? I18n.getLang() : "pl"; }
    // TODO 75 (autor): statystyka czekania na spóźnione dowożące — raz na sesję
    // TODO 108: pary obiegu z komunikatów KŚ — profil autora od razu, dla wszystkich od 7.12 17:00
    var rotPairsPr = null;
    function rotPairsP() {
      if (!rotPairsPr) {
        var on = Date.now() >= Date.parse('2026-12-07T17:00:00+01:00'); try { on = on || localStorage.getItem('showVersionBadge') === '1'; } catch (e) {}
        rotPairsPr = !on || !G.setRotPairs ? Promise.resolve() : fetch('/data/obiegi.json').then(function (r) { return r.ok ? r.json() : null; }).then(G.setRotPairs).catch(function () {});
      }
      return rotPairsPr;
    }
    var waitStatsPr = null;
    function waitStatsP() { if (!waitStatsPr) waitStatsPr = fetch('/data/czekanie.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); return waitStatsPr; }
    var rlegOpen = {};   // TODO 101: rozwinięte odcinki pociągów „idPołączenia|nr”
    var gzmRtP = null, gzmRtAt = 0;
    var krkRt = {};   // TODO 56: odcinki krakowskie („krkA:…”) — /api/krk-rt, osobno autobusy MPK, Mobilis i tramwaje
    function fetchTrain(leg, date) {
      if (leg.mode === "gzm") {
        if (/^(krkL|zgL):/.test(leg.trip || "")) return Promise.resolve({ gzm: true, t: null });   // TODO 178: MLD, TODO 221: Czechy/Słowacja — sam rozkład
        var kf = (/^krk([AMT]):/.exec(leg.trip || "") || [])[1];
        if (kf) {
          if (!krkRt[kf] || Date.now() - krkRt[kf].at > 20000) krkRt[kf] = { at: Date.now(), p: fetch('/api/krk-rt?f=' + kf).then(function (r) { return r.json(); }).catch(function () { return null; }) };
          return krkRt[kf].p.then(function (rt) { return { gzm: true, t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null }; });
        }
        if (/^bie\d/.test(leg.trip || '')) {   // TODO 302: Bielsko-Biała
          if (!krkRt.bie || Date.now() - krkRt.bie.at > 20000) krkRt.bie = { at: Date.now(), p: fetch('/api/bb-rt').then(function (r) { return r.json(); }).catch(function () { return null; }) };
          return krkRt.bie.p.then(function (rt) { return { gzm: true, t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null }; });
        }
        // TODO 161 (dla wszystkich od 5.12.2026, v8.59): ?fc=1 — prognoza startu, gdy autobus tej brygady jeszcze kończy poprzedni kurs
        if (!gzmRtP || Date.now() - gzmRtAt > 20000) { gzmRtAt = Date.now();
          gzmRtP = fetch('/api/gzm-rt?fc=1', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
            if (j && j.fc && j.trips) Object.keys(j.fc).forEach(function (k) { if (!j.trips[k]) j.trips[k] = [null, j.fc[k][0], null, null, null, 'fc', j.fc[k][1], j.fc[k][2]]; });
            if (j && j.ok && j.age != null && j.age < 120) window.GzmRtLast = { at: Date.now(), j: j };   // TODO 307: trasa kursu (gzm-view.js) bierze te same dane, bez drugiego pobrania
            return j; }).catch(function () { return null; }); }
        return gzmRtP.then(function (rt) { return { gzm: true, t: rt && rt.ok && rt.trips ? rt.trips[leg.trip] || null : null }; });
      }
      var k = leg.scheduleId + '|' + leg.orderId + '|' + date;
      var c = cache[k];
      if (c && Date.now() - c.at < 50000) return Promise.resolve(c.data);
      var qs = new URLSearchParams({ scheduleId: leg.scheduleId, orderId: leg.orderId, operatingDate: date, train: (leg.train && leg.train.number) || '', altStation: (leg.board && leg.board.stationName) || '' });   // stacja — dla tablicy zapasowej (TODO 306)
      var get = function (q) { return fetch('/api/train-details?' + q.toString(), { headers: { Accept: 'application/json' }, cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
      return get(qs).then(function (d) {
        // TODO 185: pociąg wyruszył przed północą — jego dzień kursu wg PLK jest o tyle dni wcześniejszy
        var back = G.nightBack ? G.nightBack(d, leg) : 0;
        if (back > 0) { date = G.addDays(date, -back); qs.set('operatingDate', date); return get(qs).then(function (dn) { return dn && !dn.error ? dn : d; }); }
        return d;
      }).then(function (d) {
        // zapisany kurs innego dnia (numery kursów zmieniają się między dniami) — kurs na ten dzień po numerze i stacji
        var num = leg.train && leg.train.number, st = leg.board && leg.board.stationName;
        if (!d || !d.diag || d.diag.opsOk !== false || !num || !st) return d;
        return fetch('/api/v2/smart-lookup?' + new URLSearchParams({ train: num, station: st, date: date, fresh: '1' }).toString(), { cache: 'no-store' })
          .then(function (r) { return r.json(); }).then(function (j) {
            if (!j || !j.ok || !j.orderId || String(j.orderId) === String(leg.orderId)) return d;
            return get(new URLSearchParams({ scheduleId: j.scheduleId, orderId: j.orderId, operatingDate: date, train: num })).then(function (d2) { return d2 && d2.diag && d2.diag.opsOk ? d2 : d; });
          }).catch(function () { return d; });
      }).then(function (d) { cache[k] = { at: Date.now(), data: d }; return d; });
    }

    // ===== TODO 285 (19.12, notatka 4elvg6): czym przyjeżdża skład — także zanim zacznie się pilnowanie.
    // Jak serwer (push-tick, TODO 152): od 3 h przed odjazdem; samo wyliczenie obiegu (guard-core rotationQuery) działa od 2 h
    // przed startem pociągu ze stacji początkowej — wcześniej piszemy, od kiedy sprawdzimy. Koszt: zapytania PLK tylko wtedy,
    // gdy ekran jest otwarty (odświeżanie co 5 min), z tą samą pamięcią co w zwykłym oknie.
    var PRE_LEAD = 180;
    function rotGetters() {
      var cached = function (k, url) {
        var hit = cache[k];
        if (hit && Date.now() - hit.at < 90000) return Promise.resolve(hit.data);
        return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) { cache[k] = { at: Date.now(), data: d }; return d; }).catch(function () { return null; });
      };
      return {
        board: function (q) { var s = new URLSearchParams(q).toString(); return cached('rot|' + s, '/api/departures?' + s); },
        train: function (r, date) { var s = new URLSearchParams({ scheduleId: r.scheduleId, orderId: r.orderId, operatingDate: date, train: r.train }).toString(); return cached('rt|' + s, '/api/train-details?' + s); }
      };
    }
    function preRotation(c, nm, wr) {
      var dep = G.hm(c.legs[0].board.time);
      if (!G.rotationQuery || !G.rotationResolve || dep == null || nm >= dep) return Promise.resolve();
      if (nm < dep - PRE_LEAD) { if (nm > dep - 1440) wr.preAt = dep - PRE_LEAD; return Promise.resolve(); }   // dziś, ale jeszcze za wcześnie
      var g = rotGetters();
      return Promise.all(c.legs.map(function (l, i) {
        if (l.mode === 'gzm' || !l.orderId) return null;
        return fetchTrain(l, G.legDate(c, i)).then(function (rd) {
          if (!rd || !Array.isArray(rd.route) || !rd.route.length) return null;
          var o0 = rd.route[0], od = G.hm(o0.plannedDeparture || o0.plannedTime), num = (l.train && l.train.number) || rd.train;
          if (!G.rotationQuery(rd, c.date)) return od != null && nowWarsawMin(c.date) < od - 120 ? { i: i, at: od - 120, origin: o0.stationName } : null;
          return rotPairsP().then(function () { return G.rotationResolve(rd, num, c.date, g.board, g.train); })
            .then(function (rot) { if (rot) rotHistSave(c.date, num, rot, o0.stationName); return { i: i, rot: rot, origin: o0.stationName, tried: true }; });
        }).catch(function () { return null; });
      })).then(function (list) { wr.pre = list.filter(Boolean); });
    }
    function preRotationHtml(c, r) {
      var lines = [];
      (r.pre || []).forEach(function (x) {
        var tr = esc(G.trainLabel(c.legs[x.i].train || {}));
        if (x.rot) lines.push('<b>' + tr + '</b>: 🔁 ' + esc(G.rotationLine(x.rot, x.origin, curLang(), rotOpt())));
        else if (x.tried) { if (G.gx) lines.push('<b>' + tr + '</b>: ' + esc(G.gx(curLang(), 'rotNone', { st: x.origin || '' }))); }
        else if (x.at != null) lines.push('<b>' + tr + '</b>: 🔁 ' + esc(T('guard.rotLater', { t: G.fmt(x.at), st: x.origin || '' }, 'czym przyjeżdża skład, sprawdzę od ok. {t} (2 h przed startem pociągu ze stacji {st})').replace('{t}', G.fmt(x.at)).replace('{st}', x.origin || '')));
      });
      if (!lines.length && r.preAt != null) lines.push('🔁 ' + esc(T('guard.rotLaterAll', { t: G.fmt(r.preAt) }, 'czym przyjeżdżają składy pociągów, sprawdzę od ok. {t}').replace('{t}', G.fmt(r.preAt))));
      return lines.length ? '<div class="waiting">' + lines.join('<br>') + '</div>' : '';
    }
    function refresh() {
      clearTimeout(timer);
      var set = S.settings();
      var conns = S.all();
      var jobs = conns.map(function (c) {
        var nm = nowWarsawMin(c.date);
        var w = G.timeWindow(c, set.leadMin);
        // poza oknem pilnowania nie odpytujemy PLK — pokazujemy plan
        if (!w || nm < w.startMin) { var wr = results[c.id] = { status: 'waiting', startMin: w && w.startMin }; return preRotation(c, nm, wr); }
        return Promise.all(c.legs.map(function (l, li) { return fetchTrain(l, G.legDate(c, li)); })).then(function (rs) {   // TODO 185: odcinek po północy — następny dzień
          // TODO 88 (autor): obieg składu — tablica stacji początkowej z przyjazdami, póki kurs nie wyruszył
          if (!G.rotationQuery) return rs;   // obieg składu — dla wszystkich od 24.11 (v6.84)
          // TODO 124 (26.11, profil autora): obieg w tle — karta od razu, w „szczegółach” „🔁 Sprawdzam…”, potem wynik
          var early = rotEarly(), pend = {};
          c.legs.forEach(function (l, i) { var rd = rs[i]; if (l.mode !== 'gzm' && rd && G.rotationQuery(rd, c.date)) pend[i] = 1; });
          var rotP = Promise.all(c.legs.map(function (l, i) {
            var rd = rs[i]; if (l.mode === 'gzm' || !rd) return null;
            if (!G.rotationQuery(rd, c.date)) return null;
            // 24.11: cały obieg na żywo — tablica stacji początkowej, bieg poprzedniego kursu, ogniwo wcześniej
            var cached = function (k, url) {
              var hit = cache[k];
              if (hit && Date.now() - hit.at < 90000) return Promise.resolve(hit.data);
              return fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) { cache[k] = { at: Date.now(), data: d }; return d; }).catch(function () { return null; });
            };
            var getBoard = function (q) { var s = new URLSearchParams(q).toString(); return cached('rot|' + s, '/api/departures?' + s); };
            var getTrain = function (r, date) { var s = new URLSearchParams({ scheduleId: r.scheduleId, orderId: r.orderId, operatingDate: date, train: r.train }).toString(); return cached('rt|' + s, '/api/train-details?' + s); };
            return rotPairsP().then(function () { return G.rotationResolve(rd, (l.train && l.train.number) || rd.train, c.date, getBoard, getTrain); }).then(function (rot) { rd._rot = rot; rd._rotTried = true; if (rot) rotHistSave(c.date, (l.train && l.train.number) || rd.train, rot, rd.route[0] && rd.route[0].stationName); });
          }));
          if (!early || !Object.keys(pend).length) return rotP.then(function () { return rs; });
          rotPend[c.id] = pend;
          rotP.then(function () { return waitStatsP(); }).then(function (ws) {
            delete rotPend[c.id];
            rs = keepGzm(c, rs);
            var prevR = results[c.id], res2 = G.evaluate(c, rs, { minTransfer: set.minTransfer, waitStats: ws, xfer2: xfer2On() });
            res2.raw = rs; if (prevR && prevR.rising) res2.rising = prevR.rising;
            results[c.id] = res2; render();
          }).catch(function () { delete rotPend[c.id]; render(); });
          return rs;
        }).then(function (rs) {
          return waitStatsP().then(function (ws) { return { rs: rs, ws: ws }; });   // „czy poczeka” — dla wszystkich od 24.11
        }).then(function (o) {
          var rs = keepGzm(c, o.rs);
          var res = G.evaluate(c, rs, { minTransfer: set.minTransfer, waitStats: o.ws, xfer2: xfer2On() });
          res.raw = rs;
          var t = res.transfers[res.worst];
          if (t && typeof t.delayA === 'number') { var h = trend[c.id] = (trend[c.id] || []); if (h[h.length - 1] !== t.delayA || h.length < 1) h.push(t.delayA); if (h.length > 6) h.shift(); res.rising = G.rising(h); }
          var before = results[c.id] && results[c.id].status;
          if (before && before !== 'waiting' && before !== 'nodata' && (G.RANK[res.status] || 0) > (G.RANK[before] || 0) && (G.RANK[res.status] || 0) >= G.RANK.risk && window.AlarmSound) AlarmSound.playOnce();
          results[c.id] = res;
          findFaster(c, res);
          // Alternatywy przy 🟡/🔴/⚫ — od stacji zagrożonej przesiadki; ponowne
          // wyszukanie, gdy zmieni się stacja albo godzina startu o ≥ 5 min.
          if (res.status === 'risk' || res.status === 'broken' || res.status === 'cancelled' || res.status === 'missed') {
            var o = G.altOrigin(c, res, { startAlt: t153On() }), prev = alts[c.id];
            if (o && (!prev || !prev.origin || prev.origin.station !== o.station || Math.abs(G.hm(prev.origin.time) - G.hm(o.time)) >= 5)) findAlternatives(c, res);
          }
        });
      });
      return Promise.all(jobs).then(function () {
        lastAt = Date.now(); render(); preNet();
        // co 1 min, gdy któraś przesiadka jest w ciągu 60 min; inaczej co 5 min —
        // tylko gdy widok jest pokazany
        var soon = conns.some(function (c) { var r = results[c.id]; if (!r || r.status === 'waiting' || r.status === 'done' || r.status === 'missed') return false; var nm = nowWarsawMin(c.date); return c.legs.some(function (l) { var t = G.hm(l.alight.time); return t != null && t - nm <= 60 && t - nm >= -30; }); });
        if (shown && document.visibilityState === 'visible') timer = setTimeout(refresh, soon ? 60000 : 300000);
      });
    }

    // TODO 168 (notatka 39gf62, profil autora): przesiadka OK, ale pociąg mocno spóźniony — szukamy szybszego (guard-core: fasterOrigin/fasterPick)
    var fast = {};   // id → { st, d, at, o, list }
    // 12.12 (notatka fmdizv): autobus/tramwaj po dojeździe znika z danych na żywo GZM — bez tego dzienniczek
    // i karta wracały do rozkładu (+27 min → 0). Pamiętamy ostatni odczyt na żywo odcinka (też po odświeżeniu strony).
    function keepGzm(c, rs) {
      if (!Array.isArray(rs) || !c || !c.legs) return rs;
      var K = 'guardGzmLastV1', m = {}; try { m = JSON.parse(localStorage.getItem(K)) || {}; } catch (e) {}
      var mine = m[c.id] || {}, dirty = false;
      c.legs.forEach(function (l, i) {
        if (l.mode !== 'gzm') return;
        var d = rs[i];
        if (d && d.t && d.t[5] !== 'fc') { if (JSON.stringify(mine[i]) !== JSON.stringify(d.t)) { mine[i] = d.t; dirty = true; } }
        else if (mine[i] && !(d && d.t)) rs[i] = Object.assign({}, d || {}, { gzm: true, t: mine[i], kept: true });
      });
      if (dirty) {
        m[c.id] = mine; m[c.id]._at = Date.now();
        Object.keys(m).forEach(function (k) { if (!(Date.now() - (m[k]._at || 0) < 2 * 864e5)) delete m[k]; });
        try { localStorage.setItem(K, JSON.stringify(m)); } catch (e) {}
      }
      return rs;
    }
    function t168On() { return true; }   // 15.12: dla wszystkich
    function findFaster(c, res) {
      if (!t168On()) return;
      var nm = nowWarsawMin(c.date), o = G.fasterOrigin(c, res, nm), p = fast[c.id];
      if (!o) { delete fast[c.id]; return; }
      if (!G.fasterAgain(p, o, nm, 10)) { p.o.eta = o.eta; return; }
      var f = fast[c.id] = { st: o.station, d: o.delay, at: nm, o: o, list: p && p.st === o.station ? p.list : [] };
      var api = function (p, q) { return fetch('/api/' + p + '?' + new URLSearchParams(q).toString(), { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }); };
      G.fasterFind(c, o, nm, function (q) { return api('planner', Object.assign({ live: '0' }, q)); }, function (q) { return api('departures', q); }, fetchTrain)
        .then(function (l) { f.list = l; render(); }).catch(function () { f.list = []; render(); });
    }
    // tylko propozycje, które jeszcze da się złapać i nadal dają ≥ 10 min
    function fastList(c, s) {
      var f = fast[c.id]; if (!f || s !== 'ok' || !t168On()) return [];
      var nm = nowWarsawMin(c.date);
      return f.list.filter(function (x) { return G.hm(x.dep) >= nm && f.o.eta - x.arrMin >= 10; });
    }
    // honorowanie biletów KŚ ↔ PKP IC (guard-core: ticketInfo) + źródło
    function tickHtml(l) {
      if (!l || !l.length) return '';
      var col = { ok: 'var(--green)', part: 'var(--yellow)', other: '#ff9d66' };
      return '<div style="font-size:13px;line-height:1.4;margin-top:3px">' + l.map(function (r) { return '<div style="color:' + col[r.k] + '">' + esc(G.ticketText([r], curLang())) + '</div>'; }).join('') + '<a href="' + G.honUrl + '" target="_blank" rel="noopener" style="color:#9fdcff">' + esc(T('guard.tickRules', null, 'zasady')) + ' ↗</a></div>';
    }
    function altTick(c, a, it) {
      if (!t168On()) return '';
      var r = results[c.id], x = r && r.legs && r.legs[a.origin.keep];
      return tickHtml(G.ticketInfo(it, c.legs.slice(a.origin.keep), c.date, { lost: r && (r.status === 'broken' || r.status === 'cancelled' || r.status === 'missed'), delay: x && x.delayDep || 0 },
        function (l) { var h = cache[l.scheduleId + '|' + l.orderId + '|' + c.date]; return h ? G.legStops(l, h.data) : null; }));
    }
    function fastHtml(c, s) {
      var l = fastList(c, s); if (!l.length) return '';
      var f = fast[c.id], old = G.trainLabel(c.legs[f.o.late].train);
      return '<div class="alts"><h4>⚡ ' + esc(T('guard.fastTitle', { st: f.o.station }, 'Szybciej dojedziesz ze stacji {st}').replace('{st}', f.o.station)) + '</h4>' + l.map(function (x) {
        var n = f.o.eta - x.arrMin, det = [];
        if (x.platform) det.push(G.isBus(x.platform) ? G.busName(curLang()) : T('guard.fastPlat', { p: x.platform }, 'peron {p}').replace('{p}', x.platform));
        if (x.delay > 0) det.push(T('guard.fastPlan', { t: x.planned, n: x.delay }, 'plan {t}, +{n} min').replace('{t}', x.planned).replace('{n}', x.delay));
        if (!x.started) det.push(T('guard.liveNotYet', null, 'jeszcze nie wyjechał'));
        det.push(x.it.legs.length > 1 ? T('guard.altChanges', { n: x.it.legs.length - 1 }, 'przesiadki: ' + (x.it.legs.length - 1)) : T('guard.altDirect', null, 'bezpośrednio'));
        return '<div class="alt"><div><b>' + esc(x.dep) + ' → ' + esc(x.arr) + '</b> · ' + esc(x.it.legs.map(function (q) { return G.trainLabel(q.train); }).join(' + ')) +
          '<div style="color:var(--green);font-weight:700">' + esc(T('guard.fastGain', { n: n, t: old }, '{n} min wcześniej niż {t}').replace('{n}', n).replace('{t}', old)) + '</div><div class="src">' + esc(det.join(' · ')) + '</div>' + tickHtml(x.ticket) + '</div>' +
          '<button type="button" class="btn-sm" data-act="fastSwitch" data-id="' + esc(c.id) + '" data-k="' + f.list.indexOf(x) + '">' + esc(T('guard.switch', null, '🛡️ Pilnuj tej')) + '</button></div>';
      }).join('') + '</div>';
    }
    // przesiadka OK, a na miejscu duże spóźnienie — mówimy to wprost zamiast samego „OK”
    function chipText(c, r, s) {
      var z = r.legs && r.legs[r.legs.length - 1], n = z && !z.noData ? z.delayArr : 0;
      // 19.12: wsiadasz za granicą, PLK nie ma danych → nie piszemy „OK”, tylko że danych brak
      if (s === 'ok' && (r.legs || []).some(function (x) { return x && !x.noData && x.abroad && x.abroad.board; })) return EMO.nodata + ' ' + esc(T('guard.abroadChip', null, 'brak danych zza granicy'));
      if (s !== 'ok' || !(n >= 10) || !t168On()) return EMO[s] + ' ' + esc(s === 'risk' && r && r.tight ? T('guard.status.tight', null, 'przesiadka na styk') : statusText(s));
      return (c.legs.length > 1 ? EMO.ok + ' ' + esc(T('guard.xferOk', null, 'przesiadka OK')) + '<br>' : '') + '<span style="color:#ff6b6b">' + esc(T('guard.lateAtDest', { n: n }, 'na miejscu +{n} min').replace('{n}', n)) + '</span>';
    }

    // Alternatywy — ta sama logika co w powiadomieniu (guard-core.js: altOrigin,
    // altQuery, pickAlternatives), więc strona i push proponują to samo.
    function findAlternatives(c, res) {
      var o = G.altOrigin(c, res, { startAlt: t153On() }); if (!o) return;
      if (o.mixed && !o.plkTo) {   // dalej od razu autobus — PLK nie pomoże
        if (betaOn() && window.GzmRaptor) { alts[c.id] = { loading: true, origin: o }; render(); cityPlanB(c, o).then(function (cl) { alts[c.id] = { list: [], city: cl, origin: o }; render(); }, function () { alts[c.id] = { list: [], origin: o }; render(); }).then(function () { addStay(c, o, res); }); return; }
        alts[c.id] = { list: [], origin: o }; render(); return;
      }
      alts[c.id] = { loading: true, origin: o };
      var qs = new URLSearchParams(G.altQuery(c, o));
      fetch('/api/planner?' + qs.toString() + (Date.now() >= Date.parse('2026-12-07T17:00:00+01:00') ? '&live=0' : ''), { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (d) {
        // TODO 135: bez odwołanych pociągów (27.11: pierwszą alternatywą był odwołany Os 40617)
        var raw = G.pickAlternatives(d && d.itineraries, 6, c, o);
        return (G.filterCancelledAlts ? G.filterCancelledAlts(raw, c.date, fetchTrain, 6) : Promise.resolve({ ok: raw, skipped: [] })).then(function (f) {
          alts[c.id] = { list: f.ok.slice(0, 3), origin: o, skipped: f.skipped }; render();
        });
      }).catch(function () { alts[c.id] = { error: true, origin: o }; render(); });
    }
    // ===== TODO 229 + notatka 14.12 xe88yz (autor + testerzy): plan B z autobusami/tramwajami policzony od razu w aplikacji —
    // od stacji przesiadki (przystanki w pobliżu, z dojściem) o przewidywanej godzinie dotarcia, do przystanku końcowego podróży.
    function betaOn() { return true; }   // 15.12: dla wszystkich
    var cityNets = {};
    function cityNet(dir, date) {
      var k = dir + date; if (cityNets[k]) return cityNets[k];
      cityNets[k] = fetch('/api/gzm-data/' + dir + 'network/' + date + '.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) { return GzmRaptor.prepare(j); });
      cityNets[k].catch(function () { delete cityNets[k]; });
      return cityNets[k];
    }
    function distM(a, b, c, d) { var R = 6371000, t = Math.PI / 180, x = Math.pow(Math.sin((c - a) * t / 2), 2) + Math.cos(a * t) * Math.cos(c * t) * Math.pow(Math.sin((d - b) * t / 2), 2); return 2 * R * Math.asin(Math.sqrt(x)); }
    // ===== TODO 229 (B), 22.12 — PROFIL AUTORA: „jedź dalej tym samym pociągiem”. Dalsze stacje z trasy, którą Pilnowane już mają (bez zapytań do PLK),
    // z każdej dojazd do celu z najbliższych przystanków; pokazujemy tylko, gdy na miejscu jest się wcześniej niż przy wysiadce wg planu.
    function stayOn229() { try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }
    var stIdx = {};
    function stationIdx(dir) {
      if (!stIdx[dir]) { stIdx[dir] = fetch('/api/gzm-data/' + dir + 'index.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); stIdx[dir].catch(function () { delete stIdx[dir]; }); }
      return stIdx[dir];
    }
    function stayStopsOf(c, o, res) { var i = o.keep - 1, l = c.legs[i]; return i >= 0 && l && l.mode !== 'gzm' && c.legs[o.keep].mode === 'gzm' && res && res.raw && res.raw[i] ? G.stayStops(l, res.raw[i]) : []; }
    function addStay(c, o, res) {
      var a = alts[c.id]; if (!stayOn229() || !a || a.origin !== o) return;
      var next = stayStopsOf(c, o, res), last = c.legs[c.legs.length - 1]; if (!next.length || last.mode !== 'gzm') return;
      var dir = String(last.trip || '').indexOf('krk') === 0 ? 'mlp/' : '', base = a.city && a.city.length ? Math.min.apply(null, a.city.map(function (x) { return x.arr; })) : null;
      return Promise.all([cityNet(dir, c.date), stationIdx(dir), !dir && gzmRtP ? gzmRtP.catch(function () { return null; }) : null]).then(function (v) {
        var net = v[0], rt = v[2] && v[2].ok ? v[2] : null, code = {}, st = {}, to = [], toW = {}, now = nowWarsawMin(c.date);
        net.j.stops.forEach(function (s, ix) {
          code[s[3]] = ix;
          var dn = last.alight.lat != null ? distM(last.alight.lat, last.alight.lon, net.lat[ix], net.lon[ix]) : 1e9, same = net.name[ix] === last.alight.stationName;
          if (same || dn <= 250) { toW[ix] = same ? 0 : Math.ceil(dn * 1.15 / 72); to.push({ s: ix, walk: toW[ix] }); }
        });
        v[1].stations.forEach(function (x) { st[G.norm(x.n)] = x; });
        if (!to.length) return;
        var found = [];
        next.forEach(function (n) {
          var s = st[G.norm(n.name)]; if (!s || n.t < now) return;
          var from = [], foot = null;
          (s.s || []).forEach(function (p) {
            var ix = code[p[0]]; if (ix == null) return;
            var w = window.GzmWalkAdj ? window.GzmWalkAdj(p[3], p[4] == null || p[4] === -2 ? undefined : p[4], p[5]).min : p[3], t = n.t + 1 + w;   // +1 min zapasu na przesiadkę
            from.push({ s: ix, t: t });
            if (toW[ix] != null && (foot == null || t + toW[ix] < foot)) foot = t + toW[ix];
          });
          if (foot != null) found.push({ station: n.name, at: n.t, arr: foot, key: 'pieszo', txt: '🚶 ' + (foot - n.t) + ' min' });
          if (!from.length) return;
          var r = GzmRaptor.search(net, { fromStops: from, toStops: to, dep: n.t, rt: rt, maxTransfers: 2, count: 6, maxDep: n.t + 90 }).sort(function (x, y) { return x.arr - y.arr; })[0];
          if (r) found.push({ station: n.name, at: n.t, arr: r.arrTotal, key: r.legs.filter(function (q) { return q.type === 'ride'; }).map(function (q) { return q.trip; }).join('>'), txt: cityTxt(net, r) });
        });
        var best = G.stayBest(found, base, 2);
        if (best.length && alts[c.id] === a) { a.stay = best; a.stayBase = base; render(); }
      }).catch(function () {});
    }
    function stayHtml(c, a, r) {
      if (!a.stay || !stayOn229() || !stayStopsOf(c, a.origin, r).length) return '';   // pociąg już odjechał ze stacji wysiadania → propozycja znika
      var tr = G.trainLabel(c.legs[a.origin.keep - 1].train), plan = G.hm(c.legs[c.legs.length - 1].alight.time);
      return a.stay.map(function (x) {
        var d = plan != null ? x.arr - plan : null, n = a.stayBase != null ? a.stayBase - x.arr : 0;
        return '<div class="alt gv-stay"><div><div style="color:#ffd400;font-weight:700">🚆 ' + esc(T('gzm.altStay', { l: tr, s: x.station }, 'jedź dalej {l} do: {s}').replace('{l}', tr).replace('{s}', x.station)) + ' (' + esc(G.fmt(x.at)) + ')</div>' +
          '<b>' + esc(T('gzm.altArr', { t: G.fmt(x.arr) }, 'przyjazd {t}').replace('{t}', G.fmt(x.arr))) + '</b>' + (d == null ? '' : ' · ' + esc(d <= 0 ? '✅ ' + T('gzm.altSame', null, 'bez straty') : '+' + d + ' min')) +
          (n > 0 ? ' · <span style="color:var(--green)">' + esc(T('guard.fastGain', { n: n, t: G.fmt(a.stayBase) }, '{n} min wcześniej niż {t}').replace('{n}', n).replace('{t}', G.fmt(a.stayBase))) + '</span>' : '') +
          '<div class="src">' + x.txt + '</div><div class="src">🎫 ' + esc(T('guard.stayTicket', null, 'Sprawdź, czy bilet na pociąg obejmuje dalszy odcinek.')) + '</div></div></div>';
      }).join('');
    }
    function cityTxt(net, r) {
      return r.legs.map(function (q) {
        if (q.type === 'walk') return q.min ? '🚶 ' + q.min + ' min' : '';
        return ({ bus: '🚌', tram: '🚋', trolley: '🚎' }[q.kind] || '🚌') + ' <b>' + esc(q.line) + '</b> ' + G.fmt(q.dep) + ' ' + esc(q.fromName || net.name[q.from]) + ' → ' + esc(q.toName || net.name[q.to]);
      }).filter(Boolean).join(' · ');
    }
    function cityPlanB(c, o) {
      var legs = c.legs, j = -1; for (var i = o.keep; i < legs.length; i++) if (legs[i].mode === 'gzm') { j = i; break; }
      var L = legs[j], last = legs[legs.length - 1];
      if (!L || last.mode !== 'gzm' || L.board.lat == null) return Promise.reject(new Error('no'));
      var dir = String(L.trip || '').indexOf('krk') === 0 ? 'mlp/' : '';
      var rtP = !dir && gzmRtP ? gzmRtP.catch(function () { return null; }) : Promise.resolve(null);   // opóźnienia GZM na żywo (już pobrane przez Pilnowane)
      return Promise.all([cityNet(dir, c.date), rtP]).then(function (v) {
        var net = v[0], rt = v[1] && v[1].ok ? v[1] : null;
        var nj = net.j, t0 = G.hm(o.time), exitMin = o.keep > 0 && legs[o.keep - 1] && legs[o.keep - 1].mode !== 'gzm' ? 2 : 0, from = [], to = [];
        nj.stops.forEach(function (s, ix) {
          var d = distM(L.board.lat, L.board.lon, net.lat[ix], net.lon[ix]);
          if (d <= 600) from.push({ s: ix, t: t0 + exitMin + Math.max(1, Math.ceil(d * 1.15 / 72)) });
          var dn = last.alight.lat != null ? distM(last.alight.lat, last.alight.lon, net.lat[ix], net.lon[ix]) : 1e9;
          if (net.name[ix] === last.alight.stationName || dn <= 250) to.push({ s: ix, walk: net.name[ix] === last.alight.stationName ? 0 : Math.ceil(dn * 1.15 / 72) });
        });
        if (!from.length || !to.length) return null;
        var res = GzmRaptor.search(net, { fromStops: from, toStops: to, dep: t0, rt: rt, maxTransfers: 2, count: 6, maxDep: t0 + 120 });
        var plan = G.hm(last.alight.time), seen = {};
        var list = res.sort(function (a, b) { return a.arr - b.arr; }).filter(function (r) { var k = r.legs.filter(function (q) { return q.type === 'ride'; }).map(function (q) { return q.trip; }).join('>'); if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 3).map(function (r) {
          var parts = [], first = null;
          r.legs.forEach(function (q) {
            if (q.type === 'walk') { if (q.min) parts.push('🚶 ' + q.min + ' min'); return; }
            if (!first) first = q;
            parts.push(({ bus: '🚌', tram: '🚋', trolley: '🚎' }[q.kind] || '🚌') + ' <b>' + esc(q.line) + '</b> ' + G.fmt(q.dep) + ' ' + esc(q.fromName || net.name[q.from]) + ' → ' + esc(q.toName || net.name[q.to]));
          });
          return { arr: r.arr, diff: plan != null ? r.arr - plan : null, same: !!(first && first.trip === L.trip), txt: parts.join(' · ') };
        });
        return list.length ? list : null;
      });
    }
    function switchTo(c, idx, fa) {
      var a = fa ? { list: fa.list.map(function (x) { return x.it; }), origin: fa.o } : alts[c.id]; if (!a || !a.list || !a.list[idx]) return;
      var it = a.list[idx];
      var head = c.legs.slice(0, a.origin.keep);
      var altConn = G.fromItinerary({ legs: it.legs }, { date: c.date });
      if (fa && altConn.legs[0] && c.legs[a.origin.keep].walkBefore != null) altConn.legs[0].walkBefore = c.legs[a.origin.keep].walkBefore;   // dojście z autobusu na peron
      var legs = head.concat(altConn.legs);
      var conn = { id: G.connectionId(c.date, legs), date: c.date, from: legs[0].board.stationName, to: legs[legs.length - 1].alight.stationName, legs: legs, source: 'switched', createdAt: new Date().toISOString() };
      S.replace(c.id, conn).then(function () { delete alts[c.id]; delete fast[c.id]; focusId = conn.id; refresh(); });
    }

    // „14:58” → przy opóźnieniu: <s>14:58</s> 15:00 (kolor wg opóźnienia), jak na tablicy.
    function timeHtml(planned, delay) {
      if (!planned) return '';
      var d = Number(delay || 0);
      if (!(d > 0)) return esc(planned);
      var real = G.fmt(G.hm(planned) + d);
      var cls = d >= 10 ? 't-vlate' : (d >= 3 ? 't-late' : 't-ok');
      return '<span class="plan-strike">' + esc(planned) + '</span> <span class="' + cls + '">' + esc(real) + '</span>';
    }
    // Pełny bieg pociągu — ten sam adres co z planera (functions/api/planner.js: buildTrainUrl).
    function trainUrl(l, date) {
      var p = new URLSearchParams();
      p.set('train', (l.train && l.train.number) || '');
      if (l.train && l.train.category) p.set('category', l.train.category);
      if (l.train && l.train.name) p.set('name', l.train.name);
      p.set('destination', l.alight.stationName);
      if (date) p.set('date', date);
      if (l.scheduleId) { p.set('scheduleId', l.scheduleId); p.set('scheduledId', l.scheduleId); }
      if (l.orderId) p.set('orderId', l.orderId);
      if (l.trainOrderId) p.set('trainOrderId', l.trainOrderId);
      if (l.board.stationId) p.set('stationId', l.board.stationId);
      p.set('station', l.board.stationName);
      return '/train?' + p.toString();
    }
    // TODO 101 (25.11, profil autora): odcinek pociągu rozwija w karcie przystanki (odcinek pasażera widoczny, przed i po zwinięte);
    // do strony biegu pociągu prowadzi stuknięcie w numer pociągu. Trasa z danych, które pilnowanie już pobrało (bez nowych zapytań).
    // TODO 169: klawiatura i czytnik — odcinek otwiera ukryty przycisk (widoczny dopiero przy fokusie), bo w odcinku są też linki
    function legKb() { return '<button type="button" class="cz-sr cz-kb" data-legkb="1">' + esc(T('guard.legStops', null, 'Stuknij — przystanki tego odcinka')) + '</button>'; }
    function rlegOn() { if (Date.now() >= Date.parse("2026-11-25T17:00:00+01:00")) return true; try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }   // TODO 101: dla wszystkich od 25.11 17:00 (zaplanowane)
    function railStops(cid, i) {
      var res = results[cid], d = res && res.raw && res.raw[i], c = S.all().find(function (x) { return x.id === cid; }), l = c && c.legs[i];
      var route = d && Array.isArray(d.route) ? d.route : [];
      if (!l || !route.length) return '<div class="src">' + esc(T('guard.noRoute', null, 'Brak trasy pociągu z PLK.')) + '</div>';
      var nn = function (v) { return String(v || '').trim().toLowerCase(); };
      var bi = route.findIndex(function (x) { return nn(x.stationName) === nn(l.board.stationName); }), ai = -1;
      for (var k = Math.max(0, bi + 1); k < route.length; k++) if (nn(route[k].stationName) === nn(l.alight.stationName)) { ai = k; break; }
      var row = function (x, k) {
        var t = String((k === ai ? x.plannedArrival : x.plannedDeparture) || x.plannedTime || '').slice(0, 5);
        var dl = x.status === 'confirmed' ? (k === ai ? x.arrivalDelay : x.departureDelay) : (k === ai ? x.forecastArrivalDelay : x.forecastDepartureDelay);
        var pl = x.platform && x.platform !== '-' ? ' · ' + (G.isBus(x.platform) ? G.busName(curLang()) : T('guard.platN', { p: x.platform }, 'peron ' + x.platform)) : '';
        return '<div class="r' + (k >= bi && k <= ai ? ' me' : '') + '"><span>' + (dl > 0 ? '<span class="plan-strike">' + esc(t) + '</span> ' + esc(G.fmt(G.hm(t) + (+dl))) : esc(t)) + '</span><span>' + (x.status === 'confirmed' ? '✓ ' : '') + esc(x.stationName + pl) + '</span></div>';
      };
      // TODO 103: wygląd „Biegu pociągu” (🚏/🏁 → dzienniczek, 🚌 → przesiadki GZM)
      if (window.StopsView) return StopsView.html(route, bi, ai, { leg: l, date: c.date, key: 'g|' + cid + '|' + i, onReady: render });
      if (bi < 0 || ai < 0) return route.map(row).join('');
      var before = route.slice(0, bi).map(function (x, k) { return row(x, k); }).join(''), after = route.slice(ai + 1).map(function (x, k) { return row(x, ai + 1 + k); }).join('');
      return (before ? '<details><summary>' + esc(T('guard.before', { n: bi }, 'wcześniejsze stacje (' + bi + ')')) + '</summary>' + before + '</details>' : '') +
        route.slice(bi, ai + 1).map(function (x, k) { return row(x, bi + k); }).join('') +
        (after ? '<details><summary>' + esc(T('guard.after', { n: route.length - 1 - ai }, 'dalsze stacje (' + (route.length - 1 - ai) + ')')) + '</summary>' + after + '</details>' : '');
    }
    function legHtml(l, r, date, cid, li) {
      var tr = G.trainLabel(l.train) + (l.train && l.train.name ? ' ' + l.train.name : '');
      var d = r && !r.noData;
      var info = !r ? '' : (r.noData ? ' <span class="src">(' + esc(T('guard.status.nodata', null, 'brak danych')) + ')</span>' : (r.cancelled ? ' <b style="color:#fff;background:#000;padding:1px 6px;border-radius:6px">⚫ ' + esc(r.cancelLikely ? T('guard.likelyCancel', null, 'prawdopodobnie odwołany') : T('guard.status.cancelled', null, 'pociąg odwołany')) + '</b>' + (r.cancelLikely ? ' <span class="src">' + esc(T('guard.likelyCancelWhy', null, 'PLK nie ma danych o ruchu tego pociągu')) + '</span>' : '') + (r.cancelSection ? ' <span class="src">' + esc(T('guard.cancelSection', { a: r.cancelSection.from, b: r.cancelSection.to }, 'na odcinku ' + r.cancelSection.from + ' – ' + r.cancelSection.to)) + (r.cancelSection.zka ? ' · 🚌 ' + esc(T('guard.zka', null, 'komunikacja zastępcza')) : '') + '</span>' : '') : ''));
      if (d && r.rotation && !r.started) {
        var ro = r.rotation, bad = G.rotationRisk(r);
        // prośba 26.11 (profil autora): obieg składu w „▸ szczegóły” — na wierzchu tylko, gdy zagraża pociągowi
        var rk2 = 'rot|' + cid + '|' + li;
        if (!bad && (Date.now() >= Date.parse("2026-11-26T16:00:00+01:00") || localStorage.getItem('showVersionBadge') === '1')) info += '<details class="gv-rot" data-svk="' + esc(rk2) + '"' + (window.StopsView && StopsView.isOpen && StopsView.isOpen(rk2) ? ' open' : '') + ' style="margin-top:2px"><summary style="cursor:pointer;color:var(--muted);font-size:12.5px;list-style:none">▸ ' + esc(T('xfer.details', null, 'szczegóły')) + '</summary><div class="src">🔁 ' + esc(G.rotationLine(ro, r.originName, curLang(), rotOpt())) + '</div></details>';
        else info += '<div class="src" style="margin-top:2px' + (bad ? ';color:var(--yellow);font-weight:700' : '') + '">🔁 ' + esc(G.rotationLine(ro, r.originName, curLang(), rotOpt())) + '</div>';
      }
      if (l.mode === "gzm") return '<div class="leg gv-gzm" data-gtrip="' + esc(l.trip) + '" data-gdate="' + esc(date) + '" data-gb="' + esc(l.board.stationName) + '" data-ga="' + esc(l.alight.stationName) + '" role="button" tabindex="0" title="' + esc(T('guard.gzmTrip', null, 'Stuknij — trasa kursu i gdzie jest teraz')) + '"><div class="leg-t">' + timeHtml(l.board.time, d ? r.delayDep : 0) + '<small>' + timeHtml(l.alight.time, d ? r.delayArr : 0) + '</small></div>' +
        '<div><div class="leg-train">' + esc(tr) + info + '</div><div class="leg-st">' + esc(l.board.stationName) + standTag(l.board.code) + (d ? delayHtml(r.delayDep, r.depSource) : '') + ' → ' + esc(l.alight.stationName) + standTag(l.alight.code) + '</div></div></div>';
      if (rlegOn() && cid != null) return '<div class="leg gv-rail" data-rleg="' + esc(cid + '|' + li) + '" title="' + esc(T('guard.legStops', null, 'Stuknij — przystanki tego odcinka')) + '"><div class="leg-t">' + timeHtml(d && r.plannedDep || l.board.time, d ? r.delayDep : 0) + '<small>' + timeHtml(d && r.plannedArr || l.alight.time, d ? r.delayArr : 0) + (l.alight.nextDay ? ' +1' : '') + '</small></div>' +
        '<div><div class="leg-train"><a class="gv-trn" href="' + esc(trainUrl(l, date)) + '" title="' + esc(T('guard.openTrain', null, 'Pokaż cały bieg pociągu')) + '">' + esc(tr) + '</a>' + legKb() + info + '</div><div class="leg-st">' + esc(l.board.stationName) + (d ? delayHtml(r.delayDep, r.depSource) : '') + ' → ' + esc(l.alight.stationName) + (d ? delayHtml(r.delayArr, r.arrSource) : '') + '</div></div></div>' +
        (rlegOpen[cid + '|' + li] ? '<div class="gv-rtrip">' + railStops(cid, li) + '</div>' : '');
      return '<a class="leg" href="' + esc(trainUrl(l, date)) + '" title="' + esc(T('guard.openTrain', null, 'Pokaż cały bieg pociągu')) + '"><div class="leg-t">' + timeHtml(d && r.plannedDep || l.board.time, d ? r.delayDep : 0) + '<small>' + timeHtml(d && r.plannedArr || l.alight.time, d ? r.delayArr : 0) + (l.alight.nextDay ? ' +1' : '') + '</small></div>' +
        '<div><div class="leg-train">' + esc(tr) + info + '</div><div class="leg-st">' + esc(l.board.stationName) + (d ? delayHtml(r.delayDep, r.depSource) : '') + ' → ' + esc(l.alight.stationName) + (d ? delayHtml(r.delayArr, r.arrSource) : '') + '</div></div></a>';
    }
    // ===== 26.11 wariant A (dla wszystkich od 15:00, wcześniej profil autora): numer pociągu nad wszystkim, linia odjazdu i przyjazdu,
    // odpowiedź o przesiadce w linii przyjazdu; reszta w „▸ szczegóły”
    var rotPend = {};   // TODO 124: odcinki, dla których obieg składu jeszcze się wczytuje
    // TODO 197 (15.12, decyzja autora): obieg sprawdzony przed odjazdem zostaje w „▸ szczegóły” jako historia, gdy pociąg
    // już wyruszył/dojechał — z pamięci telefonu, bez dodatkowych zapytań do PLK. Najpierw profil autora.
    var ROT_HIST_KEY = 'guardRotHist';
    function t197On() { return true; }   // 15.12: dla wszystkich
    function rotHistAll() { try { var v = JSON.parse(localStorage.getItem(ROT_HIST_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
    function rotHistSave(date, num, rot, st) {
      if (!date || !num || !rot || !rot.label) return;
      try {
        var all = rotHistAll(), lim = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
        Object.keys(all).forEach(function (k) { if (k.slice(0, 10) < lim) delete all[k]; });
        all[date + '|' + num] = { st: st || '', tr: rot.label, d: rot.delay || 0, cx: !!rot.cancelled };
        localStorage.setItem(ROT_HIST_KEY, JSON.stringify(all));
      } catch (e) {}
    }
    function rotHistLine(date, num) {
      var h = num && rotHistAll()[date + '|' + num]; if (!h || !G.gx) return '';
      return '🔁 ' + G.gx(curLang(), 'rotHist', { st: h.st, tr: h.tr, d: h.cx ? G.gx(curLang(), 'rotCan') : h.d ? ' (+' + h.d + ' min)' : '' });
    }
    function rotEarly() { if (Date.now() >= Date.parse("2026-11-27T16:00:00+01:00")) return true; try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }   // TODO 124, 132: dla wszystkich od 27.11 16:00
    function layoutA() { if (!window.StopsView || !StopsView.legA) return false; if (Date.now() >= Date.parse("2026-11-26T16:00:00+01:00")) return true; try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }
    function srcTxt(src) { return src === 'live' || src === 'confirmed' ? T('guard.srcLive', null, 'na żywo') : src === 'forecast' ? T('guard.srcForecast', null, 'prognoza PLK') : src === 'fcBlock' ? T('guard.src.fcBlock', null, 'prognoza — autobus kończy poprzedni kurs') : ''; }
    // TODO 132: stan odcinka — nie wyruszył / w drodze / dojechał, „punktualnie wg PLK”, tory (z biegu pociągu)
    function legState(r, rr, l, i) {
      var raw = r.raw && r.raw[i], out = [], route = raw && Array.isArray(raw.route) ? raw.route : [];
      var nm = function (x) { return G.norm(x || ''); }, o0 = route[0];
      if (rr.arrived) out.push(esc(T('guard.legDone', { s: l.alight.stationName, t: G.fmt(G.hm(rr.plannedArr) + (rr.delayArr || 0)) }, 'Dojechał: {s} {t}').replace('{s}', l.alight.stationName).replace('{t}', G.fmt(G.hm(rr.plannedArr) + (rr.delayArr || 0)))));
      else if (!rr.started && o0) { var st = o0.plannedDeparture || o0.plannedTime || ''; out.push(esc(T('guard.legNotStarted', { s: o0.stationName, t: st }, 'Jeszcze nie wyruszył (start: {s} {t})').replace('{s}', o0.stationName || '').replace('{t}', st))); }
      else if (rr.started && raw && raw.lastConfirmedStation) out.push(esc(T('guard.legNow', { s: raw.lastConfirmedStation, t: raw.lastConfirmedTime || '' }, 'W drodze — ostatnio: {s} {t}').replace('{s}', raw.lastConfirmedStation).replace('{t}', raw.lastConfirmedTime || '')));
      if (!rr.delayDep && !rr.delayArr && !rr.cancelled) out.push(esc(T('guard.legOnTime', null, 'Punktualnie wg PLK')));
      var sb = route.find(function (s) { return nm(s.stationName) === nm(l.board.stationName); }), sa = route.find(function (s) { return nm(s.stationName) === nm(l.alight.stationName); });
      var ta = sb && sb.track && sb.track !== '-' ? sb.track : '', tb = sa && sa.track && sa.track !== '-' ? sa.track : '';
      if (ta || tb) out.push(esc(T('guard.legTracks', { a: ta || '–', b: tb || '–' }, 'Tor: odjazd {a}, przyjazd {b}').replace('{a}', ta || '–').replace('{b}', tb || '–')));
      return out;
    }
    // TODO 139 (notatka 30.11 15:38 „brak statusu dla S8”): przy każdym pociągu widoczna linijka stanu — także gdy jedzie punktualnie
    // i nie ma przesiadki (ostatni pociąg). Tylko profil autora (showVersionBadge) do czasu wydania.
    function liveOn() { return true; }   // TODO 139: dla wszystkich od 30.11 (v7.97)
    // TODO 147/148 (3.12): tylko profil autora do czasu wydania
    var bikeC = {};
    function bikeLine(st) {
      var b = bikeC[st];
      if (!b || Date.now() - b.at > 120000) { bikeC[st] = { at: Date.now(), h: b ? b.h : '' }; BikesNear.get(st).then(function (d) { var h = BikesNear.lineHtml(d, st); var was = bikeC[st].h; bikeC[st].h = h; if (h !== was) render(); }); }
      return bikeC[st].h;
    }
    function t147On() { return true; }   // TODO 147/148: dla wszystkich od 3.12 ok. 22:15 (decyzja autora)
    function t153On() { if (Date.now() >= Date.parse('2026-12-07T17:00:00+01:00')) return true; try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }   // TODO 153: dla wszystkich od 7.12 17:00
    function t141On() { return true; }   // TODO 141: 11.12 (v10.11): dla wszystkich
    function hhmm(v) { var m = String(v || '').match(/(\d\d:\d\d)/); return m ? m[1] : ''; }
    // TODO 141 (3.12, profil autora): „⏱️ zwykle odrabia X min” z naszych tablic (data/odrabianie.json) — pociąg dziś
    // odjechał z A (stacja wsiadania albo ostatnio zaliczona) z opóźnieniem ≥ 2, a z A do stacji wysiadania zwykle nadrabia.
    var odrab = null, odrabPr = null;
    function recoveryLine(l, rr) {
      if (!t141On()) return '';
      if (!odrabPr) odrabPr = fetch('/data/odrabianie.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) { odrab = d || { pary: {} }; if (d) render(); });
      if (!odrab || !odrab.pary || !l.train || !l.train.number) return '';
      var n = new Date(), today = n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2);
      if (today >= '2026-12-13' && String(odrab.do || '') < '2026-12-13') return '';
      var B = l.alight.stationName, cands = [];
      if (rr.posName && rr.posDelay != null) cands.push([rr.posName, rr.posDelay]);
      cands.push([l.board.stationName, rr.delayDep || 0]);
      for (var i = 0; i < cands.length; i++) {
        var p = odrab.pary[l.train.number + '|' + cands[i][0] + '|' + B], dA = cands[i][1];
        if (!p || !(dA >= 2)) continue;
        var e = Math.max(0, dA - p[1]);
        if (!((rr.delayArr || 0) > e)) return '';
        var t = G.fmt(G.hm(rr.plannedArr) + e), prm = { a: cands[i][0], b: B, x: p[1], k: p[2], n: p[0], t: t, e: e };
        var txt = T('guard.recovery', prm, '⏱️ zwykle odrabia na odcinku {a} → {b} ok. {x} min ({k} z {n} dni) — możliwy przyjazd ok. {t}');
        Object.keys(prm).forEach(function (k) { txt = txt.split('{' + k + '}').join(String(prm[k])); });
        return '<br><span style="color:#9fdcff">' + esc(txt) + '</span> <span style="color:#9fb0c2">(' + esc(T('guard.ourEstimate', null, 'nasza ocena z tablic')) + ')</span>';
      }
      return '';
    }
    // 19.12: czy wg rozkładu pociąg już ruszył ze stacji początkowej za granicą (bez danych PLK)
    function abroadRun(c, rr) {
      var ab = rr.abroad, o = G.hm(ab.originDep), b = G.hm(rr.plannedDep), n = nowWarsawMin(c.date); if (o == null || n == null) return false;
      if (b != null && o > b) o -= 1440;   // start przed północą, wsiadanie po
      return n >= o;
    }
    function liveLine(c, rr, l) {
      if (!liveOn()) return '';
      var n = new Date(), today = n.getFullYear() + '-' + ('0' + (n.getMonth() + 1)).slice(-2) + '-' + ('0' + n.getDate()).slice(-2);
      if (c.date && c.date !== today) return '';
      var dl = function (x) { return x > 0 ? '<b style="color:' + (x >= 10 ? '#ff6b6b' : '#ffcc00') + '">+' + x + ' min</b>' : '<span style="color:#4ade80">' + esc(T('guard.liveOnTime', null, 'punktualnie')) + '</span>'; };
      var s;
      if (rr.arrived) s = '✅ ' + esc(T('guard.liveArr', null, 'dojechał')) + ': ' + esc(l.alight.stationName) + ' ' + esc(G.fmt(G.hm(rr.plannedArr) + (rr.delayArr || 0))) + ' · ' + dl(rr.delayArr || 0);
      else if (rr.started && t147On()) {
        // TODO 147 (notatka m1bx3d): przy „ostatnio: X” opóźnienie NA stacji X; przyjazd na stację wysiadania osobno, z podpisem źródła
        var pd = rr.posName && rr.posDelay != null ? rr.posDelay : (rr.delayDep || 0), aT = G.fmt(G.hm(rr.plannedArr) + (rr.delayArr || 0));
        s = '🟢 ' + esc(T('guard.liveRun', null, 'jedzie')) + (rr.posName ? ' · ' + esc(T('guard.liveLast', null, 'ostatnio')) + ': ' + esc(rr.posName) + (hhmm(rr.posTime) ? ' ' + esc(hhmm(rr.posTime)) : '') : '') + ' · ' + dl(pd) +
          '<br>' + esc(T('guard.liveArrFc', { s: l.alight.stationName, t: aT }, 'przyjazd do: {s} ok. {t}').replace('{s}', l.alight.stationName).replace('{t}', aT)) + (rr.arrSource === 'forecast' ? ' <span style="color:#9fb0c2">(' + esc(T('guard.srcForecast', null, 'prognoza PLK')) + ')</span>' : '') + recoveryLine(l, rr);
      }
      else if (rr.started) s = '🟢 ' + esc(T('guard.liveRun', null, 'jedzie')) + (rr.posName ? ' · ' + esc(T('guard.liveLast', null, 'ostatnio')) + ': ' + esc(rr.posName) + (hhmm(rr.posTime) ? ' ' + esc(hhmm(rr.posTime)) : '') : '') + ' · ' + dl(rr.delayArr || rr.delayDep || 0);
      else if (rr.abroad && abroadRun(c, rr)) s = '🌍 ' + esc(T('guard.liveAbroad', { o: rr.abroad.origin, t: rr.abroad.originDep }, 'jedzie za granicą wg rozkładu (z: {o} {t}) — PLK nie podaje tam pozycji ani opóźnień').replace('{o}', rr.abroad.origin).replace('{t}', rr.abroad.originDep)) +
        (rr.abroad.plkFrom ? '<br>' + esc(T('guard.liveAbroadFrom', { s: rr.abroad.plkFrom, t: rr.abroad.plkTime }, 'pierwsze dane PLK: {s} (plan {t})').replace('{s}', rr.abroad.plkFrom).replace('{t}', rr.abroad.plkTime)) : '');
      else s = '⏳ ' + esc(T('guard.liveNotYet', null, 'jeszcze nie wyjechał')) + (rr.delayDep > 0 ? ' · ' + esc(T('guard.liveFc', null, 'prognoza')) + ' ' + dl(rr.delayDep) : '') +
        (rr.depSource === 'fcBlock' ? ' · ' + esc(T('guard.liveFcBlock', null, 'autobus kończy poprzedni kurs')) : '');
      return '<div style="flex-basis:100%;font-size:13px;color:#cfe0f5;font-weight:400;margin-top:2px">' + s + '</div>';
    }
    // TODO 158 etap B (profil autora): pilnowany autobus/tramwaj odwołany, spóźniony ≥ 10 min albo zerwana przesiadka → rower zamiast niego
    function bikeGz(c, r, l, i) {
      var B = window.BikesNear, rr = r.legs && r.legs[i]; if (!B || !B.modeOn || !B.modeOn() || !rr || rr.noData) return '';
      var P = c.legs[i - 1], N = c.legs[i + 1], rp = P && r.legs[i - 1], rn = N && r.legs[i + 1], tx = r.transfers || [], now = nowWarsawMin(c.date);
      var brk = (P && tx[i - 1] && tx[i - 1].status === 'broken') || (N && tx[i] && tx[i].status === 'broken');
      if (!rr.cancelled && !(rr.delayDep >= 10) && !brk) return '';
      var real = function (rx, lx, k) { return G.hm(rx && rx['planned' + k] || (k === 'Dep' ? lx.board : lx.alight).time) + (rx && rx['delay' + k] || 0); };
      var own = G.hm(l.board.time), dep = real(rr, l, 'Dep');
      if (!rr.cancelled && !brk && dep < now - 1) return '';
      var t0 = Math.max(now, P ? real(rp, P, 'Arr') + 2 : own);
      if (t0 - now > 90 || now > own + 60 || (brk && !rr.cancelled && rr.arrived)) return '';
      var end = function (x, o) { return o && o.mode !== 'gzm' ? { name: x.stationName } : x.lat != null ? x : null; };
      var b = B.route(P && P.mode !== 'gzm' ? end(P.alight, P) : end(l.board), N && N.mode !== 'gzm' ? end(N.board, N) : end(l.alight));
      if (!b) return '';
      var at = t0 + b.min, gain = rr.cancelled || brk ? 0 : real(rr, l, 'Arr') - at;
      if (N && !(rn && rn.cancelled) && at + 2 > real(rn, N, 'Dep')) return '';
      if (!rr.cancelled && !brk && gain <= 0) return '';
      return B.offerHtml({ r: b, line: G.trainLabel(l.train), to: N ? N.board.stationName : l.alight.stationName, at: G.fmt(at), gain: gain });
    }
    document.addEventListener('bikemode', function () { render(); });
    function legAHtml(c, r, l, i) {
      var rr = r.legs ? r.legs[i] : null, d = rr && !rr.noData, nx = r.legs ? r.legs[i + 1] : null, t = i < c.legs.length - 1 && r.transfers ? r.transfers[i] : null;
      var tr = G.trainLabel(l.train) + (l.train && l.train.name ? ' ' + l.train.name : ''), gz = l.mode === 'gzm';
      var dP = d && rr.plannedDep || l.board.time, aP = d && rr.plannedArr || l.alight.time;
      var dR = d && rr.delayDep ? G.fmt(G.hm(dP) + rr.delayDep) : dP, aR = d && rr.delayArr ? G.fmt(G.hm(aP) + rr.delayArr) : aP;
      var tag = '', det = [], warn = false;
      if (rr && rr.noData) { tag = ' <span class="src">(' + esc(T('guard.status.nodata', null, 'brak danych')) + ')</span>'; }
      else if (rr && rr.cancelled) { warn = true; tag = ' <b style="color:#fff;background:#000;padding:1px 6px;border-radius:6px;font-size:13px">⚫ ' + esc(rr.cancelLikely ? T('guard.likelyCancel', null, 'prawdopodobnie odwołany') : T('guard.status.cancelled', null, 'pociąg odwołany')) + '</b>'; if (rr.cancelSection) det.push(esc(rr.cancelSection.from + ' → ' + rr.cancelSection.to)); }
      var rotWait = !!(rotPend[c.id] && rotPend[c.id][i] && d && !rr.rotation);
      if (rotWait) det.push('<span style="color:#9fb0c2">🔁 ' + esc(T('guard.rotLoading', null, 'Sprawdzam, skąd przyjeżdża skład')) + '<span class="jl-dots"></span></span>');
      if (d && rr.started && t197On()) { var rh = rotHistLine(c.date, (l.train && l.train.number) || ''); if (rh) det.push('<span style="color:#9fb0c2">' + esc(rh) + '</span>'); }
      if (d && rr.rotation && !rr.started) {
        var bad = G.rotationRisk(rr), rl = '🔁 ' + esc(G.rotationLine(rr.rotation, rr.originName, curLang(), rotOpt()));
        if (bad) { warn = true; tag += '<div style="flex-basis:100%;font-size:13px;color:var(--yellow);font-weight:700">' + rl + '</div>'; } else det.push(rl);
      }
      if (d && rr.setReason && !rr.cancelled && rotOpt().hedge && G.gx) det.push('<span style="color:#9fb0c2">' + esc(G.gx(curLang(), rr.rotation ? "rotWhy" : "rotWhyNo", { r: rr.setReason })) + '</span>');   // notatka 0uu1zy (2.12, profil autora)
      if (d && !rr.rotation && rr.rotTried && !rr.started && !rotWait && G.gx) det.push('<span style="color:#9fb0c2">' + esc(G.gx(curLang(), "rotNone", { st: rr.originName || "" })) + '</span>');   // 2.12 (notatka wrio24): brak obiegu — wprost, nie cisza
      if (!gz && (d ? rr.bus : l.bus)) tag += '<div class="gv-busx" style="flex-basis:100%;font-size:13.5px;color:#fbbf24;font-weight:700;margin-top:2px">' + esc(G.busText(d ? rr.bus : l.bus, curLang())) + '</div>';   // TODO 171
      if (d && !gz && !rr.cancelled) tag += liveLine(c, rr, l);
      // TODO 161 (dla wszystkich od v8.59): kurs GZM, którego autobus jeszcze kończy poprzedni kurs — stan na wierzchu karty
      if (d && gz && !rr.cancelled && rr.depSource === 'fcBlock') tag += '<div style="flex-basis:100%;font-size:13px;color:#cfe0f5;font-weight:400;margin-top:2px">⏳ ' + esc(T('guard.liveNotYet', null, 'jeszcze nie wyjechał')) + ' · ' + esc(T('guard.liveFcBlock', null, 'autobus kończy poprzedni kurs')) + ' · ' + esc(T('guard.liveFc', null, 'prognoza')) + ' <b style="color:' + (rr.delayDep >= 10 ? '#ff6b6b' : '#ffcc00') + '">+' + rr.delayDep + ' min</b></div>';   // TODO 139 (30.11, profil autora): stan pociągu na wierzchu karty
      if (d && !gz && rotEarly()) det.push.apply(det, legState(r, rr, l, i));   // TODO 132 (27.11, profil autora): szczegóły przy każdym pociągu — także punktualnym
      if (d && (rr.delayDep || rr.delayArr)) det.push(esc(T('xfer.dDelay', { a: rr.delayDep || 0, b: rr.delayArr || 0 }, 'Opóźnienie: odjazd +{a} min, przyjazd +{b} min').replace('{a}', rr.delayDep || 0).replace('{b}', rr.delayArr || 0)) + (srcTxt(rr.arrSource || rr.depSource) ? ' (' + esc(srcTxt(rr.arrSource || rr.depSource)) + ')' : ''));
      if (t) {
        var ph = G.phaseText ? G.phaseText(t, curLang()) : '';   // TODO 129: etap przesiadki (dochowana / jeszcze stoi / poczeka / bywa, że czeka)
        var hint = G.xferHint && !(t.phase && t.phase !== 'bWaits') ? G.xferHint(t, curLang()) : '';
        if (hint) { if (!t.softB) warn = true; det.unshift('<span style="color:' + (t.softB ? '#cfe0f5' : '#ffcc00') + ';font-weight:700">' + esc(hint) + '</span>'); }
        if (ph) { if (t.status !== 'ok') warn = true; det.unshift('<span style="color:' + (t.status === 'ok' ? '#4ade80' : t.status === 'broken' ? '#ff6b6b' : t.mayWait === 'maybe' ? '#fb923c' : '#ffcc00') + ';font-weight:700">' + esc(ph) + '</span>'); }
        if (t.wait) det.push(esc(G.waitText(t, curLang())));
        if (r.rising && r.worst === i) { warn = true; det.push('📈 ' + esc(T('guard.rising', null, 'Opóźnienie rośnie'))); }
        if (t.stationChange) det.push('🚶 ' + esc(T('xfer.walk', { a: t.station, b: t.toStation }, 'Przejście: {a} → {b}').replace('{a}', t.station).replace('{b}', t.toStation)));
        if (G.unifyOn && G.unifyOn()) {
          var mv = [];
          if (t.platformChange) mv.push(T('xfer.mvPlat', { a: t.platformArr, b: t.platformDep }, 'zmiana peronu {a} → {b} +2 min').replace('{a}', t.platformArr).replace('{b}', t.platformDep));
          if (t.stationChange) mv.push(T('xfer.mvStation', null, 'przejście między stacjami +5 min'));
          if (!t.platformChange && !t.stationChange && t.need) mv.push(T('xfer.mvWalk', { n: t.need }, 'dojście pieszo {n} min').replace('{n}', t.need));
          if (mv.length) det.push(esc(T('xfer.dMove', { s: mv.join(', ') }, 'Liczymy przejście: {s}').replace('{s}', mv.join(', '))));
          else if (t.platformArr && t.platformArr === t.platformDep && !G.isBus(t.platformArr)) det.push(esc(T('xfer.mvSame', { p: t.platformArr }, 'Ten sam peron {p} — bez przechodzenia').replace('{p}', t.platformArr)));
          if (typeof t.plannedSlack === 'number') det.push(esc(T('xfer.dPlanOnly', { n: t.plannedSlack }, 'Wg rozkładu {n} min na przesiadkę').replace('{n}', t.plannedSlack)));
        } else {
        if (typeof t.plannedSlack === 'number') det.push(esc(T('xfer.dPlan', { n: t.plannedSlack, m: t.need }, 'Wg rozkładu {n} min na przesiadkę, potrzeba {m} min').replace('{n}', t.plannedSlack).replace('{m}', t.need)));
        if (t.platformChange) det.push(esc(T('xfer.dPlat', null, 'W tym +2 min na zmianę peronu')));
        if (t.stationChange) det.push(esc(T('xfer.dStation', null, 'W tym +5 min na przejście między stacjami')));
        }
        var lb = c.legs[i + 1];
        if (lb && window.GzmPlatMap && (l.mode === 'gzm') !== (lb.mode === 'gzm')) {
          var toSt = l.mode === 'gzm', stN = toSt ? lb.board.stationName : l.alight.stationName, stopN = toSt ? l.alight.stationName : lb.board.stationName, code = (toSt ? l.alight.code : lb.board.code) || '';
          det.push('<button type="button" data-gpmap="' + esc(stN + '|' + stopN + '|' + code + '|' + (toSt ? 1 : 0)) + '" style="border:0;background:none;color:#8fb8f5;cursor:pointer;padding:0;font-size:12.5px">🗺️ ' + esc(T('gzm.wmapTitle2', null, 'Droga na mapie')) + '</button>');
        }
      }
      if (gz) tag += bikeGz(c, r, l, i);
      var label = gz ? esc(tr) : '<a class="gv-trn" href="' + esc(trainUrl(l, c.date)) + '" title="' + esc(T('guard.openTrain', null, 'Pokaż cały bieg pociągu')) + '">' + esc(tr) + '</a>';
      if (gz || rlegOn()) label += legKb();
      var attrs = gz ? ' data-gtrip="' + esc(l.trip) + '" data-gdate="' + esc(c.date) + '" data-gb="' + esc(l.board.stationName) + '" data-ga="' + esc(l.alight.stationName) + '" style="cursor:pointer"'
        : (rlegOn() ? ' data-rleg="' + esc(c.id + '|' + i) + '" style="cursor:pointer" title="' + esc(T('guard.legStops', null, 'Stuknij — przystanki tego odcinka')) + '"' : '');
      return StopsView.legA({ icon: gz ? '' : '🚆', label: label, dir: (function () { var rw = r.raw && r.raw[i]; return rw && Array.isArray(rw.route) && rw.route.length ? rw.route[rw.route.length - 1].stationName : (gz && l.head) || ''; })(), tag: tag, attrs: attrs,
        dep: { time: dR, plan: dP, station: l.board.stationName, plat: gz ? standTxt(l.board.code) : d ? rr.platformDep : '' },   // TODO 252: autobus/tramwaj — numer stanowiska w miejscu peronu
        arr: { time: aR, plan: aP + (l.alight.nextDay ? '' : ''), station: l.alight.stationName, plat: gz ? standTxt(l.alight.code) : d ? rr.platformArr : '', platNext: t && nx && !nx.noData ? nx.platformDep : '' },
        pending: rotWait, xfer: t && (t.phase || t.mayWait) && G.phaseBadge ? { status: t.status === 'ok' ? 'ok' : t.status === 'broken' ? 'broken' : 'risk', slack: 0, label: G.phaseBadge(t, curLang()) } : t ? (G.unifyOn && G.unifyOn() && typeof t.slack === 'number' && t.status !== 'cancelled' && t.status !== 'nodata' ? { status: (t.userMin || t.onlyThanksToB && !t.softB) && G.xferClass(t.slack - t.need) === 'ok' ? 'risk' : G.xferClass(t.slack - t.need), slack: t.slack - t.need } : { status: t.status, slack: t.slack }) : null, details: det.join('<br>'), warn: warn, key: 'g|' + c.id + '|' + i,
        after: !gz && rlegOpen[c.id + '|' + i] ? '<div class="gv-rtrip">' + railStops(c.id, i) + '</div>' : '' });
    }
    function xferHtml(t, rising, la, lb) {
      var s = t.status;
      var main;
      if (s === 'nodata') main = T('guard.xferNoData', { st: t.station }, 'Przesiadka w ' + t.station + ': brak danych o jednym z pociągów.');
      else if (s === 'cancelled') main = T('guard.xferCancelled', { st: t.station }, 'Przesiadka w ' + t.station + ': pociąg odwołany.');
      else main = T('guard.xferLine', { st: t.station, slack: t.slack, plan: t.plannedSlack, need: t.need }, 'Przesiadka w ' + t.station + ': zapas ' + t.slack + ' min (wg planu ' + t.plannedSlack + ', potrzebne ' + t.need + ')');
      var extra = '';
      if (t.wait) extra += '<div class="src" style="color:#cfe0f5">' + esc(G.waitText(t, curLang())) + '</div>';
      if (t.platformChange) extra += '<div class="src">' + esc(T('guard.platformChange', { a: t.platformArr, b: t.platformDep }, 'Zmiana peronu: ' + t.platformArr + ' → ' + t.platformDep + ' (+2 min)')) + '</div>';
      if (t.stationChange) extra += '<div class="src">' + esc(T('guard.stationChange', { a: t.station, b: t.toStation }, 'Przejście między stacjami: ' + t.station + ' → ' + t.toStation + ' (+5 min)')) + '</div>';
      if (t.onlyThanksToB) extra += '<div class="warn">' + esc(T('guard.onlyThanksToB', { b: G.trainLabel(t.trainB) }, 'Zdążysz tylko, jeśli ' + G.trainLabel(t.trainB) + ' nie nadrobi opóźnienia.')) + '</div>';
      if (rising) extra += '<div class="warn">📈 ' + esc(T('guard.rising', null, 'Opóźnienie rośnie')) + '</div>';
      var times = '';
      if (t.plannedArrA && t.plannedDepB && s !== 'nodata') times = '<div class="xtimes">' + esc(T('guard.arrShort', null, 'przyjazd')) + ' ' + timeHtml(t.plannedArrA, t.delayA) + ' → ' + esc(T('guard.depShort', null, 'odjazd')) + ' ' + timeHtml(t.plannedDepB, t.delayB) + '</div>';
      // notatka 21.11: 🗺️ droga peron ↔ przystanek (pociąg → autobus/tramwaj albo odwrotnie)
      var mb = '';
      if (authorOnG() && la && lb && window.GzmPlatMap && (la.mode === 'gzm') !== (lb.mode === 'gzm')) {
        var toSt = la.mode === 'gzm', stN = toSt ? lb.board.stationName : la.alight.stationName, stopN = toSt ? la.alight.stationName : lb.board.stationName, code = (toSt ? la.alight.code : lb.board.code) || '';
        mb = ' <button type="button" data-gpmap="' + esc(stN + '|' + stopN + '|' + code + '|' + (toSt ? 1 : 0)) + '" title="' + esc(T('gzm.wmapTitle2', null, 'Droga na mapie')) + '" style="border:0;background:none;cursor:pointer;font-size:1em;padding:0 2px">🗺️</button>';
      }
      // TODO 113 (26.11, profil autora): jedna odpowiedź — „Katowice · 46 min zapasu”; wyliczenia w „szczegóły”
      if (window.StopsView && StopsView.xfer && (Date.now() >= Date.parse("2026-11-26T16:00:00+01:00") || localStorage.getItem('showVersionBadge') === '1')) {   // dla wszystkich od 26.11 15:00
        var notes = '';
        if (t.wait) notes += '<div class="src" style="color:#cfe0f5;margin-top:4px">' + esc(G.waitText(t, curLang())) + '</div>';
        var hint = G.xferHint ? G.xferHint(t, curLang()) : '';   // 26.11: „Zdążysz tylko, jeśli … zmniejszy opóźnienie…” — wszystkie przypadki
        if (hint) notes += '<div class="warn">' + esc(hint) + '</div>';
        if (rising) notes += '<div class="warn">📈 ' + esc(T('guard.rising', null, 'Opóźnienie rośnie')) + '</div>';
        var det = [];
        if (typeof t.plannedSlack === 'number') det.push(T('xfer.dPlan', { n: t.plannedSlack, m: t.need }, 'Wg rozkładu {n} min na przesiadkę, potrzeba {m} min').replace('{n}', t.plannedSlack).replace('{m}', t.need));
        if (t.platformChange) det.push(T('xfer.dPlat', null, 'W tym +2 min na zmianę peronu'));
        if (t.stationChange) det.push(T('xfer.dStation', null, 'W tym +5 min na przejście między stacjami'));
        if (t.plannedArrA && t.plannedDepB) det.push(T('xfer.dTimes', { a: t.plannedArrA, b: t.plannedDepB }, 'Rozkład: przyjazd {a}, odjazd {b}').replace('{a}', t.plannedArrA).replace('{b}', t.plannedDepB));
        if (typeof t.delayA === 'number' || typeof t.delayB === 'number') det.push(T('xfer.dDelay', { a: t.delayA || 0, b: t.delayB || 0 }, 'Opóźnienie: przyjazd +{a} min, odjazd +{b} min').replace('{a}', t.delayA || 0).replace('{b}', t.delayB || 0));
        return StopsView.xfer({ station: t.station, status: s, slack: t.slack, need: t.need,
          arr: t.plannedArrA ? G.fmt(G.hm(t.plannedArrA) + (t.delayA || 0)) : '', arrPlan: t.plannedArrA, dep: t.plannedDepB ? G.fmt(G.hm(t.plannedDepB) + (t.delayB || 0)) : '', depPlan: t.plannedDepB,
          platA: t.platformArr, platB: t.platformDep, walkTo: t.stationChange ? t.toStation : '', icon: mb, notes: notes, details: det, key: 'g|' + t.station + '|' + (t.plannedDepB || '') });
      }
      return '<div class="xfer s-' + s + '">' + EMO[s] + ' ' + esc(main) + mb + times + extra + '</div>';
    }
    // ===== ⏰ Przypomnienia o wyjściu z domu (TEST — tylko profil autora) =====
    function lang() { try { return (window.I18n && I18n.getLang && I18n.getLang()) || 'pl'; } catch (e) { return 'pl'; } }
    function defWalk(c) {
      // czas „na sztywno” z 🏠 Dom (planer → Moje miejsca), gdy jest dla tej stacji/przystanku
      try { var d = (JSON.parse(localStorage.getItem('gzmPlacesV1')) || {}).dom, w = d && d.walks, nm = c.legs[0].board.stationName; if (w) { if (w.st && w.st[nm] != null) return +w.st[nm]; if (w.stop && w.stop[nm] != null) return +w.stop[nm]; } } catch (e) {}
      return G.REM_DEFAULTS.walk;
    }
    function remCfg(c) { return S.reminder(c.id) || { on: false, walk: defWalk(c), mins: G.REM_DEFAULTS.mins.slice(), date: c.date }; }
    function remShift(c) { var r = results[c.id]; return G.remindShift(r && r.legs && r.legs[0]); }
    function isIOS() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
    function standalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
    // notatka 14.12 xe88yz (autor + testerzy): po wyjeździe przypomnienie o wyjściu z domu znika; przed — zwinięte do jednej linii
    var remOpen = {};
    function remStarted(c) { var b = G.hm(c.legs[0].board.time); return b != null && nowWarsawMin(c.date) >= b; }   // minuty względem dnia podróży
    function remHtml(c) {
      if (betaOn()) {
        if (remStarted(c)) return '';
        var full = remHtml0(c), cfg0 = remCfg(c);
        if (!cfg0.on) return full;
        var p0 = G.remindPlan(c, cfg0, remShift(c));
        return '<details class="rem-d" data-id="' + esc(c.id) + '"' + (remOpen[c.id] ? ' open' : '') + ' style="margin-top:8px"><summary style="cursor:pointer;font-size:14px">⏰ ' +
          esc(T('guard.rem.short', { t: G.fmt(p0.leave) }, 'Wyjście z domu {t}').replace('{t}', G.fmt(p0.leave))) + (p0.fires.length ? ' · 🔔 ' + p0.fires.map(function (f) { return G.fmt(f.at); }).join(', ') : '') + '</summary>' + full + '</details>';
      }
      return remHtml0(c);
    }
    function remHtml0(c) {
      var cfg = remCfg(c), on = !!cfg.on;
      var html = '<div class="rem"><label class="rem-t"><input type="checkbox" class="rem-on" data-id="' + esc(c.id) + '"' + (on ? ' checked' : '') + '> ⏰ ' + esc(T('guard.rem.title', null, 'Przypomnij o wyjściu z domu')) + '</label>';
      if (!on) return html + '</div>';
      var sh = remShift(c), p = G.remindPlan(c, cfg, sh);
      html += '<div class="rem-row">' + esc(T('guard.rem.walk', null, 'Dojście na stację / przystanek:')) + ' <input type="number" class="rem-walk" data-id="' + esc(c.id) + '" min="0" max="120" value="' + esc(p.walk) + '"> min</div>' +
        '<div class="rem-row">' + esc(T('guard.rem.leave', { t: G.fmt(p.leave), d: c.legs[0].board.time, w: p.walk }, 'Wyjście: {t} (odjazd {d} − {w} min dojścia)')).replace(G.fmt(p.leave), '<b>' + G.fmt(p.leave) + '</b>') +
        (sh ? ' · <b style="color:#ffd400">' + esc(T('guard.rem.shift', { n: sh }, 'przesunięte o +{n} min (opóźnienie)')) + '</b>' : '') + '</div>' +
        '<div class="rem-row">' + esc(T('guard.rem.list', null, 'Przypomnienia:')) + ' ' + p.fires.map(function (f) {
          return '<span class="rem-chip">' + esc(T('guard.rem.chip', { m: f.m, t: G.fmt(f.at) }, '{m} min przed → {t}')) + ' <button type="button" data-act="remDel" data-id="' + esc(c.id) + '" data-m="' + f.m + '" title="✕">✕</button></span>';
        }).join('') +
        (p.fires.length < 5 ? ' <input type="number" class="rem-add" data-id="' + esc(c.id) + '" min="1" max="180" placeholder="min"> <button type="button" class="btn-sm secondary" data-act="remAdd" data-id="' + esc(c.id) + '">+ ' + esc(T('guard.rem.add', null, 'dodaj')) + '</button>' : '') + '</div>' +
        '<div class="rem-row"><button type="button" class="btn-sm secondary" data-act="remIcs" data-id="' + esc(c.id) + '">📅 ' + esc(T('guard.rem.ics', null, 'Dodaj do kalendarza (z alarmami)')) + '</button>' +
        '</div>';
      var notes = [];
      if (!('Notification' in window) || Notification.permission !== 'granted') notes.push(T('guard.rem.noPush', null, 'Żeby przypomnienie przyszło przy zamkniętej aplikacji, włącz powiadomienia (przycisk nad listą).'));
      if (isIOS() && !standalone()) notes.push(T('guard.rem.ios', null, 'iPhone: przypomnienie przy zamkniętej aplikacji przyjdzie tylko, gdy dodasz ją do ekranu początkowego: Udostępnij ⬆️ → „Do ekranu początkowego”, otwórz z ikony i zezwól na powiadomienia.'));
      notes.push(T('guard.rem.sound', null, 'Przy zamkniętej aplikacji gra zwykły dźwięk powiadomienia telefonu. Android: dźwięk możesz zmienić w ustawieniach powiadomień tej aplikacji.'));
      return html + notes.map(function (n) { return '<div class="rem-note" style="margin-top:6px">' + esc(n) + '</div>'; }).join('') + '</div>';
    }
    function saveRem(c, patch) {
      var cfg = Object.assign({}, remCfg(c), patch, { date: c.date });
      return S.setReminder(c.id, cfg.on ? cfg : null).then(function () { render(); });
    }
    function downloadIcs(c) {
      var cfg = remCfg(c), title = '🚆 ' + T('guard.rem.icsTitle', { d: c.legs[0].board.time, from: c.from, to: c.to }, 'Wyjście: {d} {from} → {to}');
      var blob = new Blob([G.remindIcs(c, cfg, title)], { type: 'text/calendar;charset=utf-8' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'przypomnienie-' + c.date + '.ics';
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    // Alarm na otwartej stronie (bez czekania na push): co 20 s, każde przypomnienie raz.
    function remLocalTick() {
      if (!remOn()) return;
      var fired; try { fired = JSON.parse(localStorage.getItem('remindFiredV1')) || {}; } catch (e) { fired = {}; }
      var changed = false;
      S.all().forEach(function (c) {
        var cfg = S.reminder(c.id); if (!cfg || !cfg.on) return;
        var nm = nowWarsawMin(c.date), sh = remShift(c), p = G.remindPlan(c, cfg, sh); if (!p) return;
        p.fires.forEach(function (f) {
          var k = c.date + '|' + c.id + '|' + f.m;
          if (fired[k] || nm < f.at || nm > f.at + 10) return;
          fired[k] = Date.now(); changed = true;
          var r = results[c.id], t = G.remindText(lang(), { m: f.m, conn: c, reading: r && r.legs && r.legs[0], plan: p, shift: sh });
          if (window.AlarmSound && AlarmSound.banner) AlarmSound.banner(t.title, t.body, null);
        });
      });
      if (changed) { var lim = Date.now() - 2 * 86400000; Object.keys(fired).forEach(function (k) { if (fired[k] < lim) delete fired[k]; }); try { localStorage.setItem('remindFiredV1', JSON.stringify(fired)); } catch (e) {} }
    }
    setInterval(remLocalTick, 20000); setTimeout(remLocalTick, 3000);

    // ===== TODO 298 (22.12, profil autora): 📝 przypomnienia w podróży — własna treść, chwila z przyjazdu na żywo =====
    function noteOn() { try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }
    var noteDraft = {}, noteOpen = {}, noteErr = {}, noteLater = {}, noteFocus = opts.noteKey || null, noteShown = false;
    function absNow() { var d = S.today(); return G.absMin(d, nowWarsawMin(d)); }
    function noteTripOf(o) { var r = o.conn && results[o.conn.id]; return r && r.legs ? G.noteTrip(o.conn, r.legs) : null; }
    function noteId(o) { return o.note.id + '|' + o.key; }
    function noteStateOf(o) {
      var now = absNow(), tr = noteTripOf(o), s = G.noteState(o, now, tr);
      // Podróż trwa, a danych na żywo jeszcze nie pobraliśmy: nie ogłaszaj za wcześnie (chyba że to z tego powiadomienia tu weszliśmy).
      if (s === 'due' && o.snooze == null && o.note.k !== 'at' && o.conn && !tr && !lastAt && now < o.at + 240) s = 'wait';
      if (s === 'wait' && noteFocus === noteId(o) && now >= o.at) s = 'due';
      // „Co podróż”: niepotwierdzone znika samo po 12 h, żeby stare przejazdy nie zalegały na liście
      if (s === 'due' && o.note.rep && now > (o.snooze != null ? o.snooze : o.at) + 720) s = 'done';
      return s;
    }
    function dayTxt(abs) { var d = G.absDate(abs), t = S.today(); return (d === t ? '' : d === G.addDays(t, 1) ? T('guard.note.tomorrow', null, 'jutro') + ' ' : d.slice(8, 10) + '.' + d.slice(5, 7) + ' ') + G.fmt(abs - G.absMin(d)); }
    function noteWhen(n) {
      return n.k === 'at' ? T('guard.note.wAt', { t: n.t }, 'o {t}').replace('{t}', n.t) : n.k === 'arr' ? T('guard.note.wArr', null, 'przy przyjeździe') : T('guard.note.wBefore', { m: n.m }, '{m} min przed przyjazdem').replace('{m}', n.m);
    }
    function noteLaterForm(o) {
      var id = noteId(o), v = noteLater[id] != null ? noteLater[id] : G.fmt(Math.ceil((absNow() + 30) / 5) * 5 % 1440);
      return '<label>' + esc(T('guard.note.laterAt', null, 'Przypomnij później o:')) + ' <input type="time" class="tn-later" data-nid="' + esc(id) + '" value="' + esc(v) + '"></label> ' +
        '<button type="button" class="btn-sm secondary" data-act="tnLater" data-nid="' + esc(id) + '">⏰ ' + esc(T('guard.note.later', null, 'Przypomnij później')) + '</button>';
    }
    // Nad listą: to, co już przyszło (✓ Zrobione / ⏰ Przypomnij później), i to, co odłożone. Niezależnie od karty połączenia.
    function notePanel(conns) {
      if (!noteOn()) return '';
      return G.noteOccs(S.notes(), conns).map(function (o) {
        var s = noteStateOf(o), id = noteId(o); if (s !== 'due' && s !== 'snoozed') return '';
        return '<div class="tn-due' + (s === 'due' ? '' : ' tn-sn') + (noteFocus === id ? ' tn-hl' : '') + '" data-tn="' + esc(id) + '"' + (s === 'due' ? ' role="status"' : '') + '><b>📝 ' + esc(o.note.text) + '</b><div class="src">' +
          (s === 'snoozed' ? '⏰ ' + esc(T('guard.note.willAt', { t: dayTxt(o.snooze) }, 'przypomnę: {t}').replace('{t}', dayTxt(o.snooze))) + ' · ' : '') + esc(o.from + ' → ' + o.to) + '</div>' +
          '<div class="rem-row"><button type="button" class="btn-sm" data-act="tnDone" data-nid="' + esc(id) + '">✓ ' + esc(T('guard.note.done', null, 'Zrobione')) + '</button> ' + noteLaterForm(o) + '</div></div>';
      }).join('');
    }
    function noteCard(c) {
      if (!noteOn()) return '';
      var occs = G.noteOccs(S.notes(), [c]).filter(function (o) { return o.conn; }), wait = occs.filter(function (o) { return noteStateOf(o) === 'wait'; });
      var past = absNow() > G.absMin(c.date, G.lastArrMin(c)) + 60; if (past && !wait.length) return '';
      var d = noteDraft[c.id] || (noteDraft[c.id] = { text: '', k: 'before5', t: '', rep: '' }), id = esc(c.id);
      var opt = function (v, cur, lab) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + esc(lab) + '</option>'; };
      var bf = function (m) { return T('guard.note.wBefore', { m: m }, '{m} min przed przyjazdem').replace('{m}', m); };
      var chips = wait.map(function (o) {
        return '<div class="tn-it"><span><b>' + esc(o.note.text) + '</b> · ' + esc(noteWhen(o.note)) + (o.note.k === 'at' ? '' : ' → ' + esc(dayTxt(G.noteFire(o, noteTripOf(o))))) + (o.note.rep ? ' · 🔁 ' + esc(T('guard.note.repOn', null, 'co podróż')) : '') +
          '</span><button type="button" data-act="tnDel" data-nid="' + esc(noteId(o)) + '" aria-label="' + esc(T('guard.note.del', { x: o.note.text }, 'Usuń przypomnienie: {x}').replace('{x}', o.note.text)) + '">✕</button></div>';
      }).join('');
      var form = past ? '' : '<div class="tn-f"><input type="text" class="tn-in" data-f="text" data-id="' + id + '" maxlength="' + G.NOTE_LEN + '" value="' + esc(d.text) + '" placeholder="' + esc(T('guard.note.ph', null, 'np. odebrać paczkę z InPost')) + '" aria-label="' + esc(T('guard.note.phA', null, 'Treść przypomnienia')) + '">' +
        '<div class="rem-row"><label>' + esc(T('guard.note.when', null, 'Kiedy:')) + ' <select class="tn-in" data-f="k" data-id="' + id + '">' + opt('before5', d.k, bf(5)) + opt('before10', d.k, bf(10)) + opt('arr', d.k, T('guard.note.wArr', null, 'przy przyjeździe')) + opt('at', d.k, T('guard.note.wAtSel', null, 'o wybranej godzinie')) + '</select></label>' +
        (d.k === 'at' ? ' <input type="time" class="tn-in" data-f="t" data-id="' + id + '" value="' + esc(d.t) + '" aria-label="' + esc(T('guard.note.time', null, 'Godzina')) + '">' : '') + '</div>' +
        '<div class="rem-row"><label>' + esc(T('guard.note.rep', null, 'Jak często:')) + ' <select class="tn-in" data-f="rep" data-id="' + id + '">' + opt('', d.rep, T('guard.note.repOff', null, 'tylko ta podróż')) + opt('1', d.rep, T('guard.note.repAll', { from: c.from, to: c.to }, 'każda pilnowana podróż {from} → {to}').replace('{from}', c.from).replace('{to}', c.to)) + '</select></label>' +
        ' <button type="button" class="btn-sm" data-act="tnAdd" data-id="' + id + '">+ ' + esc(T('guard.note.add', null, 'Dodaj przypomnienie')) + '</button></div>' +
        (noteErr[c.id] ? '<div class="rem-note" role="alert" style="margin-top:6px;color:#ff8a8a">' + esc(noteErr[c.id]) + '</div>' : '') +
        '<div class="rem-note" style="margin-top:6px">' + esc(T('guard.note.info', null, 'Liczę od przyjazdu na żywo: gdy podróż się opóźni, przypomnienie też. Gdy pociąg odwołają albo przesiadka się zerwie — przyjdzie o planowej godzinie. Treść jest w Twoim profilu i może być widoczna na zablokowanym ekranie.')) +
        (!('Notification' in window) || Notification.permission !== 'granted' ? ' ' + esc(T('guard.rem.noPush', null, 'Żeby przypomnienie przyszło przy zamkniętej aplikacji, włącz powiadomienia (przycisk nad listą).')) : '') + '</div></div>';
      return '<details class="rem tn" data-id="' + id + '"' + (noteOpen[c.id] ? ' open' : '') + '><summary>📝 ' + esc(T('guard.note.title', null, 'Przypomnij mi w podróży')) + (wait.length ? ' (' + wait.length + ')' : '') + '</summary>' + chips + form + '</details>';
    }
    function noteSum(c) {
      if (!noteOn()) return '';
      var w = G.noteOccs(S.notes(), [c]).filter(function (o) { return o.conn && noteStateOf(o) === 'wait'; });
      return w.length ? '<div class="gv-sum2">📝 ' + w.map(function (o) { return esc(o.note.text) + ' <b>' + esc(dayTxt(G.noteFire(o, noteTripOf(o)))) + '</b>'; }).join(' · ') + '</div>' : '';
    }
    function noteSave(fn) { var p = S.setNotes(fn); render(); return p.then(function () { render(); }); }
    function noteAdd(c) {
      var d = noteDraft[c.id] || {}, text = String(d.text || '').trim(), err = '';
      var n = G.noteBind({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: text.slice(0, G.NOTE_LEN), k: d.k === 'at' || d.k === 'arr' ? d.k : 'before', rep: !!d.rep, acks: [], snoozes: {}, since: absNow() }, c);
      if (n.k === 'before') n.m = d.k === 'before10' ? 10 : 5;
      if (n.k === 'at') n.t = d.t;
      if (!text) err = T('guard.note.eText', null, 'Wpisz, o czym przypomnieć.');
      else if (n.k === 'at' && G.hm(d.t) == null) err = T('guard.note.eTime', null, 'Wybierz godzinę.');
      else if (S.notes().length >= G.NOTE_MAX) err = T('guard.note.eMax', { n: G.NOTE_MAX }, 'Najwyżej {n} przypomnień — usuń któreś.').replace('{n}', G.NOTE_MAX);
      else {
        var o = G.noteOccs([Object.assign({}, n, { since: 0 })], [c])[0];
        if (!n.rep && o && G.noteFire(o, noteTripOf(o)) <= absNow()) err = T('guard.note.ePast', null, 'Ta chwila już minęła — wybierz późniejszą.');
      }
      noteErr[c.id] = err; noteOpen[c.id] = true;
      if (err) { render(); return; }
      delete noteDraft[c.id];
      noteSave(function (l) { return l.concat([n]); });
    }
    function noteAct(act, nid) {
      var i = nid.indexOf('|'), id = nid.slice(0, i), key = nid.slice(i + 1), val = null;
      if (act === 'tnLater') { var el = Array.prototype.find.call(list.querySelectorAll('.tn-later'), function (x) { return x.dataset.nid === nid; }); val = el && el.value; if (G.hm(val) == null) return; }
      if (noteFocus === nid) noteFocus = null;
      delete noteLater[nid];
      noteSave(function (l) {
        return l.map(function (n) {
          if (n.id !== id) return n;
          return act === 'tnDel' ? null : act === 'tnDone' ? G.noteAck(n, key) : G.noteSnooze(n, key, val, absNow());
        }).filter(Boolean);
      });
    }
    // Aplikacja otwarta: baner i dźwięk bez czekania na push. Przyjazd na żywo tylko ze świeżych danych — inaczej zrobi to serwer.
    function noteLocalTick() {
      if (!noteOn() || !S.notes().length) return;
      var fired; try { fired = JSON.parse(localStorage.getItem('noteFiredV1')) || {}; } catch (e) { fired = {}; }
      var now = absNow(), ch = false;
      G.noteOccs(S.notes(), S.all()).forEach(function (o) {
        var sn = o.snooze != null; if (o.acked || (!sn && o.note.k !== 'at' && o.conn && Date.now() - lastAt > 180000)) return;
        var tr = noteTripOf(o), at = sn ? o.snooze : G.noteFire(o, tr), k = noteId(o) + (sn ? '|' + o.snooze : '');
        if (fired[k] || now < at || now > at + 10) return;
        fired[k] = Date.now(); ch = true;
        var t = G.noteText(lang(), o, tr, sn); if (window.AlarmSound && AlarmSound.banner) AlarmSound.banner(t.title, t.body, null);
      });
      if (!ch) return;
      Object.keys(fired).forEach(function (k) { if (fired[k] < Date.now() - 3 * 86400000) delete fired[k]; });
      try { localStorage.setItem('noteFiredV1', JSON.stringify(fired)); } catch (e) {}
      render();
    }
    setInterval(noteLocalTick, 20000);

    // Nowy roczny rozkład od 13.12.2026 (numer rozkładu PLK 2027): kurs zapisany wcześniej (rozkład 2026) na dzień po zmianie
    // może już nie jechać — ostrzeżenie i „Znajdź nowe połączenie” (planer z tą samą trasą, dniem i godziną).
    var TT_NEW = { date: "2026-12-13", sched: 2027 };
    function oldTimetable(c) {
      return String(c.date || "") >= TT_NEW.date && (c.legs || []).some(function (l) { return l.mode !== "gzm" && l.scheduleId && +l.scheduleId < TT_NEW.sched; });
    }
    function findNewUrl(c) {
      var l0 = c.legs[0], ln = c.legs[c.legs.length - 1];
      return "/planer/?" + new URLSearchParams({ from: l0.board.stationName, to: ln.alight.stationName, date: c.date, time: String(l0.board.time || "").slice(0, 5), replaceGuard: c.id }).toString();   // 30.11 (TODO 40): „Pilnuj zamiast starego”
    }
    // 24.11 (v6.85): zwijanie kart i mapka przejścia pociąg ↔ GZM — dla wszystkich. Nowe testy: wrócić do warunku showVersionBadge.
    function authorOnG() { return true; }
    // TODO 129 (26.11): etapy przesiadki — na razie profil autora
    function xfer2On() { if (Date.now() >= Date.parse("2026-11-27T16:00:00+01:00")) return true; try { return localStorage.getItem('showVersionBadge') === '1'; } catch (e) { return false; } }   // TODO 129: dla wszystkich od 27.11 16:00
    var folded = (function () { try { return JSON.parse(localStorage.getItem('guardFoldV1')) || {}; } catch (e) { return {}; } })();
    // TODO 114 (10.12, profil autora — html.planer-v2): karta zwinięta do 3 linijek (trasa + stan, przesiadki, przyciski);
    // sama rozwija się, gdy podróż trwa (od 15 min przed odjazdem) albo przesiadka jest zagrożona; „Przestań pilnować” pod ⋯.
    function v2() { return document.documentElement.classList.contains('planer-v2'); }
    var fold2 = (function () { try { return JSON.parse(localStorage.getItem('guardFoldV2')) || {}; } catch (e) { return {}; } })();
    var lastFold2 = {}, menu2 = {};
    function isFolded2(c, s) {
      if (fold2[c.id] === 'o') return false; if (fold2[c.id] === 'f') return true;
      if (s === 'risk' || s === 'broken' || s === 'cancelled' || s === 'done' || s === 'missed' || fastList(c, s).length) return false;
      var dep = G.hm(c.legs[0].board.time), now = nowWarsawMin(c.date);
      return !(dep != null && now >= dep - 15);
    }
    function sum2(c, r) {
      var tr = r.transfers || [], live = !!(r.transfers && r.transfers.length), parts = [];
      for (var i = 0; i < c.legs.length - 1; i++) {
        var t = tr[i], st = t && t.station || c.legs[i].alight.stationName;
        var n = t && t.slack != null ? t.slack : G.hm(c.legs[i + 1].board.time) - G.hm(c.legs[i].alight.time);
        var col = t && (t.status === 'broken' || t.status === 'cancelled') ? '#ff6b6b' : t && t.status === 'risk' ? '#facc15' : live ? '#4ade80' : '#e5e7eb';
        parts.push(esc(st) + ' <b style="color:' + col + '">' + esc(n) + ' min</b>');
      }
      var h = parts.length ? '🔁 ' + parts.join(' · ') + (live ? '' : ' <span style="color:var(--muted)">(' + esc(T('planer.pv2.bySchedule', null, 'wg rozkładu')) + ')</span>') : '🚆 ' + esc(c.legs.map(function (l) { return G.trainLabel(l.train); }).join(' → '));
      var bus = c.legs.filter(function (l) { return l.bus; }).map(function (l) { return '<div style="color:#fbbf24;font-weight:700">' + esc(G.busText ? G.busText(l.bus, curLang()) : '') + '</div>'; }).join('');
      return '<div class="gv-sum2">' + h + bus + '</div>';
    }
    function foot2(c, folded2) {
      var rem = remOn() && remCfg(c).on, tm = lastAt ? new Date(lastAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      return '<div class="gv-row2"><button type="button" class="btn-sm secondary" data-fold2="' + esc(c.id) + '">' + esc(T(folded2 ? 'planer.det.open' : 'planer.det.close', null, folded2 ? '▾ szczegóły' : '▴ zwiń')) + '</button>' +
        (folded2 && remOn() ? '<button type="button" class="btn-sm ' + (rem ? '' : 'secondary') + '" data-fold2="' + esc(c.id) + '">⏰ ' + esc(T('planer.pv2.remind', null, 'Przypomnij')) + (rem ? ' ✓' : '') + '</button>' : '') +
        (folded2 ? '' : '<button type="button" class="btn-sm secondary" data-menu2="' + esc(c.id) + '" aria-expanded="' + (menu2[c.id] ? 'true' : 'false') + '" title="' + esc(T('planer.pv2.more', null, 'Więcej')) + '">⋯</button>') +
        '<span class="gv-tm2">' + (tm ? esc(tm) + ' ' : '') + '<button type="button" class="gv-rf2" data-act="refresh" title="' + esc(T('guard.refresh', null, 'Odśwież')) + '">↻</button></span></div>' +
        (!folded2 && menu2[c.id] ? '<div class="gv-menu2"><button type="button" class="btn-sm secondary" data-act="refresh">↻ ' + esc(T('guard.refresh', null, 'Odśwież')) + '</button>' +
          '<button type="button" class="btn-sm danger" data-act="remove" data-id="' + esc(c.id) + '">' + esc(T('guard.stop', null, 'Przestań pilnować')) + '</button></div>' : '');
    }
    // TODO 301 (notatka 23mho4; autor i testerzy): odcinek autobusu/tramwaju — „gdzie wysiadasz?” w trakcie i poprawka przed zapisem do dzienniczka
    var seg301 = {};   // id|nr odcinka → { stops, err, b, a, open }
    function on301() { return true; }   // 22.12: dla wszystkich (decyzja autora)
    function can301(l) { return on301() && l && l.mode === 'gzm' && l.trip && !/^(krkL|zgL):/.test(l.trip) && !!window.GzmTripStops; }
    function open301(c, i) {
      var k = c.id + '|' + i, l = c.legs[i], g = seg301[k];
      if (g && g.open) { g.open = false; render(); return; }
      if (g && g.stops) { g.open = true; render(); return; }
      seg301[k] = g = { open: true }; render();
      window.GzmTripStops(l.trip, c.date).then(function (st) {
        var b = -1, a = -1;
        st.forEach(function (s, x) { if (b < 0 && s.name === l.board.stationName && (s.dep === l.board.time || !st.some(function (y) { return y.name === s.name && y.dep === l.board.time; }))) b = x; });
        st.forEach(function (s, x) { if (x > b && s.name === l.alight.stationName && (a < 0 || s.arr === l.alight.time)) a = x; });
        if (b < 0 || a < 0) g.err = 1; else { g.stops = st; g.b = b; g.a = a; }
        render();
      }).catch(function () { g.err = 1; render(); });
    }
    function sel301(c, i, end, g) {
      var from = end === 'b' ? 0 : g.b + 1, to = end === 'b' ? g.a - 1 : g.stops.length - 1, o = '';
      for (var x = from; x <= to; x++) o += '<option value="' + x + '"' + (x === g[end] ? ' selected' : '') + '>' + esc((end === 'b' ? g.stops[x].dep : g.stops[x].arr) + '  ' + g.stops[x].name) + '</option>';
      return '<label style="display:flex;align-items:center;gap:8px;margin-top:6px"><span style="flex:none;min-width:84px">' + esc(end === 'b' ? T('guard.seg.on', null, '▶ wsiadasz') : T('guard.seg.off', null, '⏹ wysiadasz')) + '</span><select class="seg301" data-id="' + esc(c.id) + '" data-i="' + i + '" data-e="' + end + '" style="flex:1;min-width:0;min-height:40px;border-radius:10px;border:1px solid #34495e;background:#101820;color:#fff;font-size:16px;padding:0 8px">' + o + '</select></label>';
    }
    function seg301Html(c, i, ask) {
      var l = c.legs[i]; if (!can301(l)) return '';
      var g = seg301[c.id + '|' + i];
      return '<div class="src" style="margin:8px 0"><button type="button" class="btn-sm secondary" data-act="seg301" data-i="' + i + '" data-id="' + esc(c.id) + '" aria-expanded="' + !!(g && g.open) + '">✏️ ' + esc(ask ? T('guard.seg.fix', null, 'Zmień odcinek') : T('guard.seg.off2', null, 'Wysiadam gdzie indziej')) + '</button>' +
        (!g || !g.open ? '' : g.err ? '<div style="margin-top:6px">' + esc(T('guard.seg.err', null, 'Nie udało się wczytać przystanków tego kursu.')) + '</div>' : !g.stops ? '<div style="margin-top:6px">…</div>' : (ask ? sel301(c, i, 'b', g) : '') + sel301(c, i, 'a', g)) + '</div>';
    }
    // odcinek z poprawionymi przystankami (albo bez zmian)
    function leg301(c, i) {
      var l = c.legs[i], g = seg301[c.id + '|' + i]; if (!g || !g.stops) return l;
      var pt = function (s, t) { return { stationName: s.name, time: t, code: s.code, lat: s.lat, lon: s.lon }; };
      var b = g.stops[g.b], a = g.stops[g.a];
      return Object.assign({}, l, { board: b.name === l.board.stationName && b.dep === l.board.time ? l.board : pt(b, b.dep), alight: a.name === l.alight.stationName && a.arr === l.alight.time ? l.alight : pt(a, a.arr) });
    }
    function cardHtml(c) {
      var r = results[c.id] || { status: 'nodata' };
      var s = r.status;
      // TODO 135: odwołane połączenie — czerwona ramka, wyszarzone odcinki (alternatywy pod spodem zostają wyraźne)
      if (s === 'cancelled' && !document.getElementById('gcx-css')) { var gs = document.createElement('style'); gs.id = 'gcx-css'; gs.textContent = '.card.gcx{border:2px solid #ff4d4d!important;border-left-width:6px!important;background-color:rgba(255,77,77,.07)!important}.card.gcx .gv-ja,.card.gcx .leg,.card.gcx .xfer{opacity:.55}'; document.head.appendChild(gs); }
      var html = '<div class="card s-' + s + (s === 'cancelled' ? ' gcx' : '') + (c.id === focusId ? ' hl' : '') + '" id="g-' + esc(c.id) + '">' +
        '<div class="c-head' + (authorOnG() ? ' gv-fold' : '') + '" data-fold="' + esc(c.id) + '"><div><div class="c-route">' + esc(c.from) + ' → ' + esc(c.to) + (c.source === 'plan' ? '<span class="badge">' + esc(T('guard.fromPlan', null, 'z dzienniczka')) + '</span>' : '') + '</div>' +
        '<div class="c-date">' + esc(c.date) + ' · ' + (function () {
          var l0 = r.legs && r.legs[0], ln = r.legs && r.legs[r.legs.length - 1], ok0 = l0 && !l0.noData, okn = ln && !ln.noData;
          return timeHtml(ok0 && l0.plannedDep || c.legs[0].board.time, ok0 ? l0.delayDep : 0) + ' → ' + timeHtml(okn && ln.plannedArr || c.legs[c.legs.length - 1].alight.time, okn ? ln.delayArr : 0);
        })() + '</div></div>' +
        '<span class="chip s-' + s + '">' + chipText(c, r, s) + '</span></div>';
      if (v2()) { var f2 = lastFold2[c.id] = isFolded2(c, s); if (f2) return html + sum2(c, r) + noteSum(c) + foot2(c, true) + '</div>'; }
      // notatka 21.11: zwijanie szczegółów (profil autora) — zostaje nagłówek, skrót odcinków i alarmy
      if (!v2() && authorOnG() && folded[c.id] && s !== 'risk' && s !== 'broken' && s !== 'cancelled' && !fastList(c, s).length) {
        html += '<div class="gv-sum">' + c.legs.map(function (l) { return esc(G.trainLabel(l.train)) + ' ' + esc(l.board.time); }).join(' → ') + '</div>' +
          '<button type="button" class="gv-fbtn" data-fold="' + esc(c.id) + '">▾ ' + esc(T('guard.unfold', null, 'pokaż szczegóły')) + '</button></div>';
        return html;
      }
      if (oldTimetable(c)) html += '<div class="waiting">🗓️ ' + esc(T('guard.oldTt', null, 'Zapisane według starego rozkładu (przed 13.12). Ten pociąg może jechać o innej godzinie albo wcale.')) +
        ' <a class="btn-sm secondary" href="' + esc(findNewUrl(c)) + '">' + esc(T('guard.findNew', null, '🔎 Znajdź nowe połączenie')) + '</a></div>';
      if (layoutA()) { html += '<div class="gv-ja">' + c.legs.map(function (l, i) { return legAHtml(c, r, l, i); }).join('') + (c.legs.length > 1 && StopsView.xNote && !v2() ? StopsView.xNote() : '') + '</div>'; }
      else c.legs.forEach(function (l, i) {
        html += legHtml(l, r.legs ? r.legs[i] : null, c.date, c.id, i);
        if (i < c.legs.length - 1 && r.transfers && r.transfers[i]) html += xferHtml(r.transfers[i], r.rising && r.worst === i, l, c.legs[i + 1]);
      });
      if (s === 'waiting') {
        var st = r.startMin; html += '<div class="waiting">⏳ ' + esc(T('guard.waitingInfo', { time: G.fmt(st) }, 'Pilnowanie zacznie się ok. ' + G.fmt(st) + ' tego dnia.')) + '</div>' + preRotationHtml(c, r);
      }
      html += fastHtml(c, s);
      var a = alts[c.id];
      if (a && (s === 'risk' || s === 'broken' || s === 'cancelled' || s === 'missed')) {
        html += '<div class="alts"><h4>🔀 ' + (s === 'risk' ? esc(T('guard.planB', null, 'Plan B')) + ': ' : '') + esc(T('guard.altTitle', { st: a.origin.station, time: a.origin.time }, 'Alternatywy z ' + a.origin.station + ' od ' + a.origin.time)) + '</h4>';
        html += stayHtml(c, a, r);
        if (a.loading) html += '<div class="src">' + esc(T('guard.altLoading', null, 'Szukam połączeń…')) + '</div>';
        else if (a.city) a.city.forEach(function (x) {   // TODO 229: plan B z autobusami policzony od razu
          var d = x.diff, dTxt = d == null ? '' : d <= 0 ? '✅ ' + T('gzm.altSame', null, 'bez straty') : '+' + d + ' min';
          html += '<div class="alt"><div><b>' + esc(T('gzm.altArr', { t: G.fmt(x.arr) }, 'przyjazd {t}').replace('{t}', G.fmt(x.arr))) + '</b>' + (dTxt ? ' · ' + esc(dTxt) : '') +
            (x.same ? ' · <span style="color:var(--green)">' + esc(T('guard.altYourBus', null, 'Twój autobus nadal osiągalny')) + '</span>' : '') +
            '<div class="src">' + x.txt + '</div></div></div>';
        });
        else if (a.error || !a.list || !a.list.length) html += '<div class="src">' + esc(T('guard.altNone', null, 'Nie znalazłem alternatyw.')) + '</div> <button type="button" class="btn-sm secondary" data-act="altRetry" data-id="' + esc(c.id) + '">' + esc(T('guard.altRetry', null, 'Szukaj ponownie')) + '</button>';
        else {
          if (a.skipped && a.skipped.length) html += '<div class="src" style="margin:0 0 6px;color:#ff8a8a">⚫ ' + esc(T('guard.altSkipped', { t: a.skipped.join(', ') }, 'Pominąłem odwołane: {t}').replace('{t}', a.skipped.join(', '))) + '</div>';
          var gap = G.hm(a.list[0].departureTime) - G.hm(a.origin.time);
          if (gap > 20) html += '<div class="src" style="margin:0 0 6px;line-height:1.45">ℹ️ ' + esc(T('guard.altNote', { dest: c.to, arr: a.list[0].arrivalTime, dep: a.list[0].departureTime, from: a.origin.station }, 'Wcześniej do stacji ' + c.to + ' się nie da: najbliższe połączenie dojedzie o ' + a.list[0].arrivalTime + '. Odjazd ' + a.list[0].departureTime + ' to najpóźniejszy, który zdąży — wcześniejsze pociągi ze stacji ' + a.origin.station + ' też zdążą, ale poczekasz dłużej na przesiadkę.')) + '</div>';
        }
        if (a.list && a.list.length) a.list.forEach(function (it, k) {
          var trs = it.legs.map(function (l) { return G.trainLabel(l.train); }).join(' + ');
          // TODO 92 (autor): plan B od pierwszej stacji — o której wyjść z domu (dojście z ⏰ przypomnień)
          var lv = '';
          /* „wyjdź o” — dla wszystkich od 24.11 */ if (a.origin.keep === 0) { var dpm = G.hm(it.departureTime); if (dpm != null) lv = ' · <b style="color:var(--green)">🚶 ' + esc(T('guard.altLeave', { t: G.fmt(dpm - (Number(remCfg(c).walk) || 0)) }, 'wyjdź ' + G.fmt(dpm - (Number(remCfg(c).walk) || 0)))) + '</b>'; }
          html += '<div class="alt"><div><b>' + esc(it.departureTime) + ' → ' + esc(it.arrivalTime) + '</b> · ' + esc(trs) + '<div class="src">' + esc(it.legs.length > 1 ? T('guard.altChanges', { n: it.legs.length - 1 }, 'przesiadki: ' + (it.legs.length - 1)) : T('guard.altDirect', null, 'bezpośrednio')) + lv + '</div>' + altTick(c, a, it) + '</div>' +
            (a.origin.mixed ? '' : '<button type="button" class="btn-sm" data-act="switch" data-id="' + esc(c.id) + '" data-k="' + k + '">' + esc(T('guard.switch', null, '🛡️ Pilnuj tej')) + '</button>') + '</div>';
        });
        // TODO 136 etap 3: „🚆🚌 Plan B z autobusami” także dla podróży samymi pociągami (Pociąg + GZM liczy pociągi + komunikację)
        if (!a.origin.mixed && xfer2On() && window.GzmView) html += '<div style="margin-top:8px"><button type="button" class="btn-sm" data-act="planbGzm" data-id="' + esc(c.id) + '">🚆🚌 ' + esc(T('guard.planBGzm', null, 'Plan B z autobusami')) + '</button></div>';
        if (a.origin.mixed) html += '<div style="margin-top:8px"><button type="button" class="btn-sm" data-act="planbGzm" data-id="' + esc(c.id) + '">🚆🚌 ' + esc(T('guard.planBGzm', null, 'Plan B z autobusami')) + '</button> <span class="src">' + esc(T('guard.planBGzmInfo', { st: a.origin.station, to: a.origin.finalTo }, 'cała dalsza droga z {st} do {to}').replace('{st}', a.origin.station).replace('{to}', a.origin.finalTo)) + '</span></div>';
        html += '</div>';
      }
      // TODO 72 etap 2 (notatka uw8rsw, profil autora): Metrorower przy stacji docelowej
      if (s !== 'waiting' && window.BikesNear && BikesNear.on()) { var bkl = bikeLine(c.to); if (bkl) html += '<div class="src" style="margin-top:8px;color:#dcfce7">' + bkl + '</div>'; }
      var arrMin = G.lastArrMin(c), askNow = s !== 'waiting' && (s === 'done' || s === 'missed' || (arrMin != null && nowWarsawMin(c.date) >= arrMin));
      if (askNow && t147On() && s !== 'done' && s !== 'missed') {
        // TODO 148 (notatka j63hzz): pytaj dopiero po przyjeździe na cel — potwierdzonym przez PLK, a bez potwierdzenia
        // po planowym przyjeździe + opóźnienie + 15 min (GZM nie ma potwierdzeń: plan + opóźnienie)
        var li = c.legs.length - 1, lr = r.legs ? r.legs[li] : null, gz = c.legs[li].mode === 'gzm';
        var eta = arrMin + (lr && !lr.noData ? (lr.delayArr || 0) : 0);
        askNow = !!(lr && lr.arrived) || nowWarsawMin(c.date) >= eta + (gz ? 0 : 15);
        if (!askNow) html += '<div class="src" style="margin-top:8px">📓 ' + esc(T('guard.ask.later', { s: c.to, t: G.fmt(eta) }, 'Zapytam o dzienniczek po przyjeździe do: {s} (ok. {t}).').replace('{s}', c.to).replace('{t}', G.fmt(eta))) + '</div>';
      }
      if (!askNow && !/^plan:/.test(c.id)) html += seg301Html(c, c.legs.length - 1, false);
      if (askNow) {
        html += '<div class="ask"><h4>📓 ' + esc(T('guard.ask.title', null, 'Jechałeś tym połączeniem?')) + '</h4>' +
          (c.legs.length > 1 ? '<div class="src">' + esc(T('guard.ask.legsHint', null, 'Odznacz odcinki, którymi nie jechałeś.')) + '</div>' : '') +
          c.legs.map(function (l, i) { l = leg301(c, i); return '<label><input type="checkbox" class="ask-leg" data-id="' + esc(c.id) + '" data-i="' + i + '" checked> <span><b>' + esc(G.trainLabel(l.train)) + '</b> ' + esc(l.board.stationName) + ' ' + esc(l.board.time) + ' → ' + esc(l.alight.stationName) + ' ' + esc(l.alight.time) + '</span></label>' + seg301Html(c, i, true); }).join('') +
          '<div class="btns"><button type="button" class="btn-sm ok" data-act="record" data-id="' + esc(c.id) + '">✅ ' + esc(T('guard.ask.yes', null, 'Tak — zapisz w dzienniczku')) + '</button>' +
          '<button type="button" class="btn-sm secondary" data-act="dismiss" data-id="' + esc(c.id) + '">❌ ' + esc(T('guard.ask.no', null, 'Nie jechałem')) + '</button></div></div>';
      }
      if (remOn() && s !== 'done' && s !== 'missed') html += remHtml(c);
      html += noteCard(c);
      if (v2()) return html + foot2(c, false) + '</div>';
      html += '<div class="c-foot"><span class="c-meta">' + (lastAt && s !== 'waiting' ? esc(T('guard.updated', { time: new Date(lastAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }, 'Aktualizacja: ' + new Date(lastAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))) : '') + '</span>' +
        '<span class="c-actions"><button type="button" class="btn-sm secondary" data-act="refresh">↻ ' + esc(T('guard.refresh', null, 'Odśwież')) + '</button>' +
        '<button type="button" class="btn-sm danger" data-act="remove" data-id="' + esc(c.id) + '">' + esc(T('guard.stop', null, 'Przestań pilnować')) + '</button></span></div></div>';
      return html;
    }
    // TODO 307 (notatka vi34oh): rozwinięta trasa autobusu/tramwaju zostaje po odświeżeniu karty — ten sam blok wraca na miejsce,
    // a nowe dane podmieniają treść dopiero, gdy przyjdą (rozwinięte przystanki pośrednie też zostają rozwinięte).
    var gzBox = {};   // karta|dzień|kurs|skąd|dokąd → otwarty blok
    function gzKey(gl) { var card = gl.closest('[id^="g-"]'), d = gl.dataset; return [card ? card.id : '', d.gdate, d.gtrip, d.gb, d.ga].join('|'); }
    function gzFill(box, d) {
      if (box._busy) return;
      box._busy = true; box._at = lastAt; box._lang = curLang();
      window.GzmTripHtml(d.gtrip, d.gdate, d.gb, d.ga).then(function (h) {
        var mk = function (x, i) { return x.dataset.mk || '#' + i; }, open = {};
        [].forEach.call(box.querySelectorAll('details'), function (x, i) { if (x.open) open[mk(x, i)] = 1; });
        box.innerHTML = h; box._ok = true;
        [].forEach.call(box.querySelectorAll('details'), function (x, i) { if (open[mk(x, i)]) x.open = true; });
      }).catch(function () { if (!box._ok) { box.remove(); Object.keys(gzBox).forEach(function (k) { if (gzBox[k] === box) delete gzBox[k]; }); } })
        .then(function () { box._busy = false; });
    }
    function gzRestore() {
      [].forEach.call(list.querySelectorAll('[data-gtrip]'), function (gl) {
        var box = gzBox[gzKey(gl)]; if (!box) return;
        gl.insertAdjacentElement('afterend', box);
        if (box._at !== lastAt || box._lang !== curLang()) gzFill(box, gl.dataset);
      });
    }
    // TODO 307: rozkład sieci (ok. 0,5 MB) do trasy kursu pobieramy w tle, zanim ktoś ją rozwinie — tylko dla połączeń w oknie pilnowania,
    // raz na dzień rozkładu i nie przy włączonym oszczędzaniu danych
    var netPre = {};
    function preNet() {
      if (!shown || !window.GzmTripStops || (navigator.connection && navigator.connection.saveData)) return;
      var lead = S.settings().leadMin;
      S.all().forEach(function (c) {
        if (!G.isActive(c, nowWarsawMin(c.date), lead)) return;
        c.legs.forEach(function (l) {
          var k = c.date + '|' + (/^[a-z]{3}/.exec(l.trip || '') || ['gzm'])[0];
          if (l.mode !== 'gzm' || !l.trip || /^(krkL|zgL):/.test(l.trip) || netPre[k]) return;
          netPre[k] = 1; window.GzmTripStops(l.trip, c.date).catch(function () { delete netPre[k]; });
        });
      });
    }
    var pendingRender = false;
    function render() {
      var ae = document.activeElement;
      if (ae && list.contains(ae) && (ae.classList.contains('seg301') || ae.closest('.tn-f,.tn-due') || ae.tagName === 'INPUT' && ae.type === 'number')) { pendingRender = true; return; }
      pendingRender = false;
      var conns = S.all();
      var msg = savedMsg ? '<div class="saved-msg">' + esc(savedMsg) + ' <a href="/dziennik/" style="color:#bff3d8">' + esc(T('guard.ask.openJournal', null, 'Otwórz dzienniczek →')) + '</a></div>' : '';
      var np = notePanel(conns); msg = np + msg;
      if (!conns.length) list.innerHTML = opts.hideWhenEmpty ? msg : msg + '<div class="empty">' + T('guard.empty', null, 'Nie pilnujesz jeszcze żadnego połączenia.<br>W <a href="/planer/">planerze</a> kliknij „🛡️ Pilnuj” przy wyniku — albo dodaj przejazd do planu w dzienniczku.') + '</div>';
      else list.innerHTML = msg + conns.map(cardHtml).join('') + (v2() && window.StopsView && StopsView.xNote && conns.some(function (c) { return c.legs.length > 1; }) ? '<details class="gv-how2"><summary>' + esc(T('planer.pv2.howXfer', null, 'ⓘ jak liczymy zapas')) + '</summary>' + StopsView.xNote() + '</details>' : '');
      gzRestore();
      // W „Moje” (planer) bez pilnowanych połączeń cała sekcja znika.
      if (opts.hideWhenEmpty) root.hidden = !conns.length && !savedMsg && !np;
      count();
      if (np && noteFocus && shown) { var nf = list.querySelector('.tn-hl'); if (nf && !noteShown) { noteShown = true; nf.scrollIntoView({ block: 'center' }); } }
      if (focusId && shown) { var el = document.getElementById('g-' + focusId); if (el) { el.scrollIntoView({ block: 'center' }); focusId = null; } }
    }
    list.addEventListener('click', function (e) {
      var gm = e.target.closest('[data-gpmap]');
      if (gm) { var q = gm.dataset.gpmap.split('|'); window.GzmPlatMap(q[0], q[1], q[2], q[3] === '1'); return; }
      var f2b = e.target.closest('[data-fold2]') || (v2() && !e.target.closest('a,input,label,button') && e.target.closest('[data-fold]'));
      if (f2b && v2()) {
        var f2id = f2b.dataset.fold2 || f2b.dataset.fold; fold2[f2id] = lastFold2[f2id] ? 'o' : 'f'; if (fold2[f2id] === 'f') delete menu2[f2id];
        try { localStorage.setItem('guardFoldV2', JSON.stringify(fold2)); } catch (er) {}
        render(); return;
      }
      var m2 = e.target.closest('[data-menu2]'); if (m2) { var mid = m2.dataset.menu2; if (menu2[mid]) delete menu2[mid]; else menu2[mid] = 1; render(); return; }
      var fd = e.target.closest('[data-fold]');
      if (fd && authorOnG() && !v2() && !e.target.closest('a,input,label') && (!e.target.closest('button') || e.target.closest('.gv-fbtn'))) {
        var fid = fd.dataset.fold; if (folded[fid]) delete folded[fid]; else folded[fid] = 1;
        try { localStorage.setItem('guardFoldV1', JSON.stringify(folded)); } catch (er) {}
        render(); return;
      }
      // TODO 101: odcinek pociągu — rozwiń/zwiń przystanki (numer pociągu to link do biegu)
      var rl = e.target.closest('[data-rleg]');
      if (rl && !e.target.closest('a,button:not([data-legkb]),summary,details')) { var rk = rl.dataset.rleg; if (rlegOpen[rk]) delete rlegOpen[rk]; else rlegOpen[rk] = 1; render(); if (rlegOpen[rk] && window.StopsView) setTimeout(function () { var el = [].slice.call(document.querySelectorAll("[data-rleg]")).filter(function (x) { return x.dataset.rleg === rk; })[0]; StopsView.scrollTo(el && (el.closest(".card") || el)); }, 60); return; }
      // odcinek autobusu/tramwaju: rozwiń trasę kursu (z zakładki 🚆🚌 — gzm-view.js)
      var gl = e.target.closest('[data-gtrip]');
      if (gl && !e.target.closest('button:not([data-legkb]),a,summary,details')) {
        var gk = gzKey(gl);
        if (gzBox[gk]) { gzBox[gk].remove(); delete gzBox[gk]; return; }
        // 13.12 (TODO 221): pociąg CZ/SK — bieg z rozkładu na /zagranica/
        var zc = /^zgL:/.test(gl.dataset.gtrip || "") ? S.all().reduce(function (f, c) { return f || (c.legs || []).filter(function (l) { return l.trip === gl.dataset.gtrip && l.zg; })[0]; }, null) : null;
        if (zc) { location.href = "/zagranica/?" + new URLSearchParams({ trip: zc.zg.trip, date: zc.zg.date, b: zc.zg.b, a: zc.zg.a }).toString(); return; }
        if (!window.GzmTripHtml) return;
        var box = document.createElement('div'); box.className = 'gv-gztrip'; box.textContent = '…'; gl.insertAdjacentElement('afterend', box);
        gzBox[gk] = box; gzFill(box, gl.dataset);
        return;
      }
      var b = e.target.closest('button[data-act]'); if (!b) return;
      var act = b.dataset.act, id = b.dataset.id;
      var c = S.all().find(function (x) { return x.id === id; });
      if (/^tn(Del|Done|Later)$/.test(act)) { if (document.activeElement) document.activeElement.blur(); noteAct(act, b.dataset.nid); return; }
      if (act === 'tnAdd' && c) { if (document.activeElement) document.activeElement.blur(); noteAdd(c); return; }
      if (act === 'refresh') { cache = {}; refresh(); return; }
      if (act === 'seg301' && c) { open301(c, Number(b.dataset.i)); return; }
      if (act === 'remDel' && c) { var cf = remCfg(c); saveRem(c, { mins: G.remindMins(cf).filter(function (m) { return m !== Number(b.dataset.m); }) }); return; }
      if (act === 'remAdd' && c) { var inp = list.querySelector('.rem-add[data-id="' + CSS.escape(id) + '"]'), v = Math.round(Number(inp && inp.value)); if (v >= 1 && v <= 180) saveRem(c, { mins: G.remindMins(remCfg(c)).concat([v]) }); return; }
      if (act === 'remIcs' && c) { downloadIcs(c); return; }
      if (act === 'remove' && c) { if (!confirm(T('guard.confirmStop', null, 'Przestać pilnować tego połączenia?'))) return; S.remove(id).then(function () { delete results[id]; render(); }); return; }
      if (act === 'switch' && c) { switchTo(c, Number(b.dataset.k)); return; }
      if (act === 'record' && c) {
        var checked = c.legs.map(function (l, i) { var cb = root.querySelector('.ask-leg[data-id="' + CSS.escape(id) + '"][data-i="' + i + '"]'); return !cb || cb.checked; });
        if (!checked.some(Boolean)) { alert(T('guard.ask.noneChecked', null, 'Zaznacz co najmniej jeden odcinek albo wybierz „Nie jechałem”.')); return; }
        b.disabled = true;
        S.recordTrip(Object.assign({}, c, { legs: c.legs.map(function (l, i) { return leg301(c, i); }) }), (results[id] && results[id].raw) || [], checked).then(function (n) {
          delete results[id]; savedMsg = T('guard.ask.saved', { n: n }, '✅ Zapisano w dzienniczku: ' + n + ' odc.'); render();
        });
        return;
      }
      if (act === 'dismiss' && c) { b.disabled = true; S.dismissTrip(c).then(function () { delete results[id]; render(); }); return; }
      if (act === 'fastSwitch' && c && fast[id]) { b.disabled = true; switchTo(c, Number(b.dataset.k), fast[id]); return; }
      if (act === 'planbGzm' && c) { var ao = alts[id] && alts[id].origin; if (ao) { var tm = ao.time, nw = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }), td = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' }); if (c.date === td && tm < nw) tm = nw; window.dispatchEvent(new CustomEvent('gzmplanb', { detail: { city: c.legs.some(function (l) { return /^krk/.test(l.trip || ''); }) ? (c.legs.some(function (l) { return l.mode === 'gzm' && !/^krk/.test(l.trip || ''); }) ? 'mix' : 'krk') : undefined, from: ao.station, to: ao.finalTo || c.to, date: c.date, time: tm } })); } return; }
      if (act === 'altRetry' && c) { delete alts[id]; findAlternatives(c, results[id]); render(); }
    });

    list.addEventListener('input', function (e) {
      var el = e.target; if (!el.classList) return;
      if (el.classList.contains('tn-later')) noteLater[el.dataset.nid] = el.value;
      if (el.classList.contains('tn-in') && noteDraft[el.dataset.id]) noteDraft[el.dataset.id][el.dataset.f] = el.value;
    });
    list.addEventListener('change', function (e) {
      if (e.target.classList.contains('tn-in')) { var ti = e.target; if (noteDraft[ti.dataset.id]) noteDraft[ti.dataset.id][ti.dataset.f] = ti.value; if (ti.dataset.f === 'k') { if (document.activeElement) document.activeElement.blur(); render(); } return; }
      var el = e.target, id = el.dataset && el.dataset.id; if (!id) return;
      var c = S.all().find(function (x) { return x.id === id; }); if (!c) return;
      if (el.classList.contains('seg301')) {
        var gk = id + '|' + el.dataset.i, g3 = seg301[gk], ask3 = !!el.closest('.ask'); if (!g3 || !g3.stops) return;
        g3[el.dataset.e] = Number(el.value); el.blur();
        if (ask3) { render(); return; }
        var li = c.legs.length - 1, legs3 = c.legs.slice(); legs3[li] = leg301(c, li); g3.open = false;
        S.replace(c.id, Object.assign({}, c, { legs: legs3, to: legs3[li].alight.stationName })).then(function () { delete seg301[gk]; cache = {}; render(); refresh(); });
        return;
      }
      if (el.classList.contains('rem-on')) { saveRem(c, { on: el.checked }); if (el.checked && window.AlarmSound) AlarmSound.play(); }
      else if (el.classList.contains('rem-walk')) { var w = Math.round(Number(el.value)); if (w >= 0 && w <= 120) saveRem(c, { walk: w }); }
    });
    list.addEventListener('toggle', function (e) { var d = e.target; if (d && d.classList && d.classList.contains('rem-d')) remOpen[d.dataset.id] = d.open; if (d && d.classList && d.classList.contains('tn')) noteOpen[d.dataset.id] = d.open; }, true);
    list.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f === 'text') { e.preventDefault(); var ac = S.all().find(function (x) { return x.id === e.target.dataset.id; }); e.target.blur(); if (ac) noteAdd(ac); return; } if (e.key === 'Enter' && e.target.classList.contains('rem-add')) { e.preventDefault(); var bt = e.target.parentNode.querySelector('[data-act="remAdd"]'); if (bt) bt.click(); } });
    list.addEventListener('focusout', function (e) { setTimeout(function () { if (pendingRender) render(); }, e.target.closest && e.target.closest('.tn-f,.tn-due') ? 400 : 50); });   // formularz przypomnienia: przycisk nie może zniknąć spod palca
    // Ustawienia
    function fillSettings() { var s = S.settings(); q('#gvLead').value = String(s.leadMin); q('#gvMin').value = String(s.minTransfer); q('#gvAuto').checked = s.autoPlan; q('#gvSound').checked = !window.AlarmSound || AlarmSound.isEnabled(); }
    if (q('#gvVol')) {
      q('#gvVol').value = String(Math.round((window.AlarmSound && AlarmSound.volume ? AlarmSound.volume() : 1) * 100));
      q('#gvVol').addEventListener('input', function () { if (window.AlarmSound && AlarmSound.setVolume) AlarmSound.setVolume(this.value / 100, false); });
      q('#gvVol').addEventListener('change', function () { if (window.AlarmSound && AlarmSound.setVolume) { AlarmSound.setVolume(this.value / 100, true); AlarmSound.play(); } });
      q('#gvTest').addEventListener('click', function () { if (window.AlarmSound) AlarmSound.play(); });
    }
    q('#gvSound').addEventListener('change', function () { if (window.AlarmSound) { AlarmSound.setEnabled(this.checked); if (this.checked) AlarmSound.play(); } });
    q('#gvLead').addEventListener('change', function () { S.saveSettings({ leadMin: Number(this.value) }); refresh(); });
    q('#gvMin').addEventListener('change', function () { S.saveSettings({ minTransfer: Number(this.value) }); refresh(); });
    q('#gvAuto').addEventListener('change', function () { S.saveSettings({ autoPlan: this.checked }); refresh(); });

    // Powiadomienia na tym urządzeniu
    function renderPush() {
      S.pushState().then(function (st) {
        var box = q('.gv-push');
        if (st === 'on') { box.innerHTML = ''; return; }
        var msg = {
          'no-profile': T('guard.push.noProfile', null, 'Powiadomienia w tle wymagają profilu. <a href="/profil/">Załóż profil</a> — bez hasła, kilkanaście sekund.'),
          'denied': T('guard.push.denied', null, 'Powiadomienia są zablokowane w przeglądarce. Odblokuj je w ustawieniach strony, żeby dostawać ostrzeżenia.'),
          'unsupported': T('guard.push.unsupported', null, 'Ta przeglądarka nie obsługuje powiadomień push. Na iPhonie dodaj aplikację do ekranu głównego.'),
          'off': T('guard.push.off', null, 'Włącz powiadomienia na tym urządzeniu, żeby dostawać ostrzeżenia także przy zamkniętej aplikacji.')
        }[st] || '';
        box.innerHTML = '<div class="notice">' + msg + (st === 'off' ? ' <button type="button" class="btn-sm gv-push-on">🔔 ' + esc(T('guard.push.enable', null, 'Włącz powiadomienia')) + '</button>' : '') + '</div>';
        var on = q('.gv-push-on'); if (on) on.addEventListener('click', function () { on.disabled = true; S.enablePush().then(renderPush); });
      });
    }

    document.addEventListener('visibilitychange', function () { if (shown && document.visibilityState === 'visible' && Date.now() - lastAt > 45000) refresh(); });
    window.addEventListener('langchange', function () { if (started) { render(); renderPush(); } });
    // Lista z pamięci od razu (licznik zakładki), bez odpytywania PLK.
    render();

    return {
      start: function () {
        shown = true;
        if (!started) {
          started = true;
          (window.I18n ? I18n.ready : Promise.resolve()).then(function () {
            fillSettings(); render(); renderPush();
            return S.refreshFromProfile();
          }).then(function () { fillSettings(); return refresh(); });
        } else if (Date.now() - lastAt > 45000) refresh();
        else render();
      },
      stop: function () { shown = false; clearTimeout(timer); },
      // Podświetl i przewiń do połączenia (np. z „🛡️ Pilnowane” przy wyniku).
      // Nowe połączenie (bez wyniku) — przelicz od razu, żeby nie wisiało „brak danych”.
      focus: function (id) { focusId = id; if (S.all().some(function (c) { return !results[c.id]; })) refresh(); else render(); },
      // Czy któreś połączenie jest teraz w oknie pilnowania (planer otwiera wtedy tę zakładkę).
      anyActive: function () {
        var lead = S.settings().leadMin;
        return S.all().some(function (c) { return G.isActive(c, nowWarsawMin(c.date), lead); });
      }
    };
  }

  window.GuardView = { mount: mount };
})();
