// TODO 298: 📝 przypomnienia w podróży — wspólny formularz i lista dla Pilnowanych (guard-view.js) i „🚏 Jadę tym” (rozklady/).
// Logika chwil i treści: guard-core.js, zapis: guard-store.js. Od 22.12 dla wszystkich (NoteView.on).
// NoteView.create(root, { trip(conn), fresh(), conns(), render(), noteKey }) → { panel, card, sum, tick, focusKey }
(function () {
  "use strict";
  function on() { return true; }   // 22.12: dla wszystkich (decyzja autora)
  function noteOn() { return on() && !!(window.GuardCore && GuardCore.noteOccs && window.GuardStore && GuardStore.setNotes); }
  function T(k, p, fb) { if (window.I18n) { var v = I18n.t(k, p); if (v !== k) return v; } return fb != null ? fb : k; }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function noteLang() { try { return (window.I18n && I18n.getLang && I18n.getLang()) || 'pl'; } catch (e) { return 'pl'; } }
  // :where = najsłabsze reguły: w Pilnowanych wygrywa ich własny wygląd, w Rozkładach przyciski mają ten
  var STYLE = ":where(.tnb){border:0;border-radius:10px;padding:10px 13px;min-height:40px;background:#0b57d0;color:#fff;font-weight:800;font-size:14px;cursor:pointer}:where(.tnb2){background:#4b5563}" +
    ":where(.tn){margin-top:10px;padding:9px 10px;border:1px solid #6b5d1a;border-radius:10px;background:rgba(255,212,0,.06);font-size:14px}:where(.tn-src,.tn .rem-note){color:#b8c3cf;font-size:12.5px;line-height:1.45}" +
    ":where(.tn,.tn-due) :where(.rem-row){margin-top:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}" +
    '.tn summary{cursor:pointer;font-weight:800;font-size:14px}.tn-f input[type=text]{width:100%;box-sizing:border-box;margin-top:9px;font-size:16px}.tn-f label,.tn-due label{max-width:100%;min-width:0;box-sizing:border-box}.tn-f select{max-width:100%;box-sizing:border-box}' +
    '.tn-f input,.tn-f select,.tn-due input{padding:7px 9px;border-radius:7px;border:1px solid #48627c;background:#223244;color:#fff;font-size:15px}' +
    '.tn-it{display:flex;justify-content:space-between;gap:8px;align-items:center;margin-top:8px;overflow-wrap:anywhere}.tn-it button{border:0;background:transparent;color:#ff8a8a;font-size:16px;min-width:36px;min-height:36px;cursor:pointer}' +
    '.tn-due{border:2px solid #ffd400;border-radius:12px;background:rgba(255,212,0,.1);padding:10px 12px;margin:10px 0;overflow-wrap:anywhere}.tn-due.tn-sn{border-width:1px;background:transparent}.tn-due.tn-hl{box-shadow:0 0 0 3px rgba(255,212,0,.35)}.tn-due label{font-size:13.5px}';

  function create(root, opts) {
    var G = window.GuardCore, S = window.GuardStore;
    if (!document.getElementById('note-view-css')) { var st = document.createElement('style'); st.id = 'note-view-css'; st.textContent = STYLE; document.head.appendChild(st); }
    // ===== TODO 298 (22.12, profil autora): 📝 przypomnienia w podróży — własna treść, chwila z przyjazdu na żywo =====
    var noteDraft = {}, noteOpen = {}, noteErr = {}, noteLater = {}, noteFocus = opts.noteKey || null;
    function absNow() { var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':'); return G.absMin(S.today(), (+p[0] % 24) * 60 + +p[1]); }
    // opts.trip(conn): co wiemy na żywo (G.noteTrip) | null = tylko rozkład | undefined = danych jeszcze nie pobrano
    function noteTripOf(o) { return o.conn ? opts.trip(o.conn) : null; }
    function noteId(o) { return o.note.id + '|' + o.key; }
    function noteStateOf(o) {
      var now = absNow(), tr = noteTripOf(o), s = G.noteState(o, now, tr);
      // Podróż trwa, a danych na żywo jeszcze nie pobraliśmy: nie ogłaszaj za wcześnie (chyba że to z tego powiadomienia tu weszliśmy).
      if (s === 'due' && o.snooze == null && o.note.k !== 'at' && o.conn && tr === undefined && now < o.at + 240) s = 'wait';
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
        '<button type="button" class="btn-sm secondary tnb tnb2" data-act="tnLater" data-nid="' + esc(id) + '">⏰ ' + esc(T('guard.note.later', null, 'Przypomnij później')) + '</button>';
    }
    // Nad listą: to, co już przyszło (✓ Zrobione / ⏰ Przypomnij później), i to, co odłożone. Niezależnie od karty połączenia.
    function notePanel(conns) {
      if (!noteOn()) return '';
      return G.noteOccs(S.notes(), conns).map(function (o) {
        var s = noteStateOf(o), id = noteId(o); if (s !== 'due' && s !== 'snoozed') return '';
        return '<div class="tn-due' + (s === 'due' ? '' : ' tn-sn') + (noteFocus === id ? ' tn-hl' : '') + '" data-tn="' + esc(id) + '"' + (s === 'due' ? ' role="status"' : '') + '><b>📝 ' + esc(o.note.text) + '</b><div class="src tn-src">' +
          (s === 'snoozed' ? '⏰ ' + esc(T('guard.note.willAt', { t: dayTxt(o.snooze) }, 'przypomnę: {t}').replace('{t}', dayTxt(o.snooze))) + ' · ' : '') + esc(o.from + ' → ' + o.to) + '</div>' +
          '<div class="rem-row"><button type="button" class="btn-sm tnb" data-act="tnDone" data-nid="' + esc(id) + '">✓ ' + esc(T('guard.note.done', null, 'Zrobione')) + '</button> ' + noteLaterForm(o) + '</div></div>';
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
        ' <button type="button" class="btn-sm tnb" data-act="tnAdd" data-id="' + id + '">+ ' + esc(T('guard.note.add', null, 'Dodaj przypomnienie')) + '</button></div>' +
        (noteErr[c.id] ? '<div class="rem-note" role="alert" style="margin-top:6px;color:#ff8a8a">' + esc(noteErr[c.id]) + '</div>' : '') +
        '<div class="rem-note" style="margin-top:6px">' + esc(T('guard.note.info', null, 'Liczę od przyjazdu na żywo: gdy podróż się opóźni, przypomnienie też. Gdy pociąg odwołają albo przesiadka się zerwie — przyjdzie o planowej godzinie. Treść jest w Twoim profilu i może być widoczna na zablokowanym ekranie.')) +
        ' <a href="/kontakt/#rodo" style="color:#8ab4ff">' + esc(T('guard.note.priv', null, 'Prywatność ›')) + '</a>' +
        (!('Notification' in window) || Notification.permission !== 'granted' ? '<br>🔔 ' + (opts.pushFar ? '<a href="/planer/#pilnowane" style="color:#8ab4ff">' + esc(T('guard.note.pushAt', null, 'Włącz powiadomienia w Pilnowanych, żeby przypomnienie przyszło przy zamkniętej aplikacji ›')) + '</a>' : esc(T('guard.rem.noPush', null, 'Żeby przypomnienie przyszło przy zamkniętej aplikacji, włącz powiadomienia (przycisk nad listą).'))) : '') + '</div></div>';
      return '<details class="rem tn" data-id="' + id + '"' + (noteOpen[c.id] ? ' open' : '') + '><summary>📝 ' + esc(T('guard.note.title', null, 'Przypomnij mi w podróży')) + (wait.length ? ' (' + wait.length + ')' : '') + '</summary>' + chips + form + '</details>';
    }
    function noteSum(c) {
      if (!noteOn()) return '';
      var w = G.noteOccs(S.notes(), [c]).filter(function (o) { return o.conn && noteStateOf(o) === 'wait'; });
      return w.length ? '<div class="gv-sum2">📝 ' + w.map(function (o) { return esc(o.note.text) + ' <b>' + esc(dayTxt(G.noteFire(o, noteTripOf(o)))) + '</b>'; }).join(' · ') + '</div>' : '';
    }
    function noteSave(fn) { var p = S.setNotes(fn); opts.render(); return p.then(function () { opts.render(); }); }
    function noteAdd(c) {
      var d = noteDraft[c.id] || {}, text = String(d.text || '').trim(), err = '';
      var n = G.noteBind({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: text.slice(0, G.NOTE_LEN), k: d.k === 'at' || d.k === 'arr' ? d.k : 'before', rep: !!d.rep, acks: [], snoozes: {}, since: absNow() }, c);
      if (n.k === 'before') n.m = d.k === 'before10' ? 10 : 5;
      if (n.k === 'at') n.t = d.t;
      if (!text) err = T('guard.note.eText', null, 'Wpisz, o czym przypomnieć.');
      else if (n.k === 'at' && G.hm(d.t) == null) err = T('guard.note.eTime', null, 'Wybierz godzinę.');
      // Godzina sprzed odjazdu oznaczałaby następny dzień; to ma sens tylko przy przejeździe przez północ (do 3 h po przyjeździe).
      else if (n.k === 'at' && G.hm(d.t) < G.hm(c.legs[0].board.time) && G.hm(d.t) + 1440 > G.lastArrMin(c) + 180) err = T('guard.note.eBefore', { t: c.legs[0].board.time }, 'To przed odjazdem ({t}) — wybierz godzinę w czasie podróży albo po niej.').replace('{t}', c.legs[0].board.time);
      else if (S.notes().length >= G.NOTE_MAX) err = T('guard.note.eMax', { n: G.NOTE_MAX }, 'Najwyżej {n} przypomnień — usuń któreś.').replace('{n}', G.NOTE_MAX);
      else {
        var o = G.noteOccs([Object.assign({}, n, { since: 0 })], [c])[0];
        if (!n.rep && o && G.noteFire(o, noteTripOf(o)) <= absNow()) err = T('guard.note.ePast', null, 'Ta chwila już minęła — wybierz późniejszą.');
      }
      noteErr[c.id] = err; noteOpen[c.id] = true;
      if (err) { opts.render(); return; }
      delete noteDraft[c.id];
      noteSave(function (l) { return l.concat([n]); });
    }
    function noteAct(act, nid) {
      var i = nid.indexOf('|'), id = nid.slice(0, i), key = nid.slice(i + 1), val = null;
      if (act === 'tnLater') { var el = Array.prototype.find.call(root.querySelectorAll('.tn-later'), function (x) { return x.dataset.nid === nid; }); val = el && el.value; if (G.hm(val) == null) return; }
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
      G.noteOccs(S.notes(), opts.conns()).forEach(function (o) {
        var sn = o.snooze != null; if (o.acked || (!sn && o.note.k !== 'at' && o.conn && !opts.fresh())) return;
        var tr = noteTripOf(o), at = sn ? o.snooze : G.noteFire(o, tr), k = noteId(o) + (sn ? '|' + o.snooze : '');
        if (fired[k] || now < at || now > at + 10) return;
        fired[k] = Date.now(); ch = true;
        var t = G.noteText(noteLang(), o, tr, sn); if (window.AlarmSound && AlarmSound.banner) AlarmSound.banner(t.title, t.body, null);
      });
      if (!ch) return;
      Object.keys(fired).forEach(function (k) { if (fired[k] < Date.now() - 3 * 86400000) delete fired[k]; });
      try { localStorage.setItem('noteFiredV1', JSON.stringify(fired)); } catch (e) {}
      opts.render();
    }
    function blur() { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act^="tn"]'); if (!b) return;
      blur();
      if (b.dataset.act !== 'tnAdd') { noteAct(b.dataset.act, b.dataset.nid); return; }
      var c = byId(b.dataset.id); if (c) noteAdd(c);
    });
    function byId(id) { return opts.conns().filter(function (x) { return x.id === id; })[0]; }
    function draft(el) { if (el.classList.contains('tn-in') && noteDraft[el.dataset.id]) noteDraft[el.dataset.id][el.dataset.f] = el.value; }
    root.addEventListener('input', function (e) { var el = e.target; if (!el.classList) return; if (el.classList.contains('tn-later')) noteLater[el.dataset.nid] = el.value; draft(el); });
    root.addEventListener('change', function (e) { var el = e.target; if (!el.classList || !el.classList.contains('tn-in')) return; draft(el); if (el.dataset.f === 'k') { blur(); opts.render(); } });
    root.addEventListener('toggle', function (e) { var d = e.target; if (d && d.classList && d.classList.contains('tn')) noteOpen[d.dataset.id] = d.open; }, true);
    root.addEventListener('keydown', function (e) { if (e.key !== 'Enter' || !e.target.dataset || e.target.dataset.f !== 'text') return; e.preventDefault(); var c = byId(e.target.dataset.id); blur(); if (c) noteAdd(c); });
    return { panel: notePanel, card: noteCard, sum: noteSum, tick: noteLocalTick, focusKey: function () { return noteFocus; } };
  }
  window.NoteView = { on: on, create: create };
})();
