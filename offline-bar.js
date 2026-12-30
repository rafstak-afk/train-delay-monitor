// TODO 200 (11.12.2026): obsługa braku internetu na wszystkich ekranach — etap 1, profil autora.
// • spokojny pasek „📵 Brak internetu” u góry strony (zdarzenia online/offline + nieudane zapytania do naszego serwera),
// • po powrocie sieci: strona wczytana bez internetu odświeża się sama (chyba że coś właśnie piszesz — wtedy przycisk „Odśwież”),
// • kolejka notatek dla Claude (authorNotesQueue) — wysyła się sama, gdy wróci internet, z dowolnego ekranu.
(function () {
  if (window.__offlineBar) return; window.__offlineBar = true;
  // 11.12 (v10.11): dla wszystkich (wcześniej tylko profil autora)

  var lang = String((document.documentElement && document.documentElement.lang) || "pl").slice(0, 2);
  var TX = {
    pl: { off: "📵 Brak internetu — pokazuję to, co już było wczytane. Wyszukiwanie i dane na żywo wrócą po włączeniu internetu.", srv: "📵 Brak połączenia z serwerem — sprawdź internet. Pokazuję to, co już było wczytane.", back: "✅ Internet wrócił.", reload: "Odśwież", queued: "📝 Notatki czekające na wysłanie: {n}", sentQ: "✅ Wysłano zaległe notatki: {n}" },
    en: { off: "📵 No internet — showing what was already loaded. Search and live data return once you're online.", srv: "📵 Can't reach the server — check your connection. Showing what was already loaded.", back: "✅ You're back online.", reload: "Refresh", queued: "📝 Notes waiting to be sent: {n}", sentQ: "✅ Pending notes sent: {n}" },
    de: { off: "📵 Kein Internet — ich zeige, was schon geladen war. Suche und Live-Daten kommen zurück, sobald du online bist.", srv: "📵 Keine Verbindung zum Server — prüfe dein Internet.", back: "✅ Wieder online.", reload: "Aktualisieren", queued: "📝 Wartende Notizen: {n}", sentQ: "✅ Wartende Notizen gesendet: {n}" },
    cs: { off: "📵 Bez internetu — zobrazuji to, co už bylo načteno. Vyhledávání a živá data se vrátí po připojení.", srv: "📵 Server není dostupný — zkontrolujte internet.", back: "✅ Internet je zpět.", reload: "Obnovit", queued: "📝 Poznámky čekající na odeslání: {n}", sentQ: "✅ Odeslané čekající poznámky: {n}" },
    es: { off: "📵 Sin internet — muestro lo que ya estaba cargado. La búsqueda y los datos en vivo volverán al conectarte.", srv: "📵 No se puede conectar con el servidor — revisa tu conexión.", back: "✅ Vuelves a estar en línea.", reload: "Actualizar", queued: "📝 Notas pendientes de envío: {n}", sentQ: "✅ Notas pendientes enviadas: {n}" },
    uk: { off: "📵 Немає інтернету — показую те, що вже було завантажено. Пошук і живі дані повернуться після підключення.", srv: "📵 Немає зв'язку з сервером — перевірте інтернет.", back: "✅ Інтернет повернувся.", reload: "Оновити", queued: "📝 Нотатки в черзі: {n}", sentQ: "✅ Надіслано нотатки з черги: {n}" }
  };
  var P = TX.pl, L = TX[lang] || P;
  function t(k, n) { return String(L[k] || P[k]).replace("{n}", n); }

  // —— pasek ——
  var css = ".ob-bar{position:sticky;top:0;z-index:2147483000;display:none;align-items:center;gap:10px;padding:9px 14px;font:600 14px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff7d6;background:#1f2a44;border-bottom:2px solid #ffd400;box-shadow:0 2px 8px rgba(0,0,0,.35)}"
    + ".ob-bar.on{display:flex}.ob-bar.ok{border-bottom-color:#22c55e;color:#dcfce7}.ob-bar span{flex:1}"
    + ".ob-bar button{flex:none;border:0;border-radius:999px;padding:6px 14px;font:700 13px system-ui,sans-serif;background:#ffd400;color:#111827;cursor:pointer}"
    + ".ob-bar .ob-x{background:transparent;color:inherit;padding:4px 8px;font-size:16px}"
    + ".ob-bar.ob-map{position:fixed;top:74px;left:10px;right:74px;border-radius:12px;border:2px solid #ffd400;padding:8px 10px;font-size:13px}";   // mapa: pod wyszukiwarką, obok przycisków
  var bar = null, txt = null, btn = null, hideT = 0;
  function ensureBar() {
    if (bar) return bar;
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    bar = document.createElement("div"); bar.className = "ob-bar"; bar.setAttribute("role", "status"); bar.setAttribute("aria-live", "polite");
    txt = document.createElement("span"); btn = document.createElement("button"); btn.type = "button"; btn.style.display = "none";
    btn.addEventListener("click", function () { location.reload(); });
    var x = document.createElement("button"); x.type = "button"; x.className = "ob-x"; x.textContent = "×"; x.setAttribute("aria-label", "Zamknij");
    x.addEventListener("click", function () { bar.classList.remove("on"); });
    bar.appendChild(txt); bar.appendChild(btn); bar.appendChild(x);
    document.body.insertBefore(bar, document.body.firstChild);
    return bar;
  }
  function show(msg, ok, withReload) {
    if (!document.body) { document.addEventListener("DOMContentLoaded", function () { if (offline || ok) show(msg, ok, withReload); }); return; }   // skrypt w <head>: pasek, gdy będzie <body>
    ensureBar(); clearTimeout(hideT);
    txt.textContent = msg; bar.classList.toggle("ok", !!ok); bar.classList.add("on");
    btn.textContent = t("reload"); btn.style.display = withReload ? "" : "none";
  }
  function hide(after) { clearTimeout(hideT); hideT = setTimeout(function () { if (bar) bar.classList.remove("on"); }, after || 0); }

  // —— stan sieci ——
  var offline = false, missed = false, anyOk = false;   // missed: strona wczytała się bez internetu (nic jeszcze nie doszło) → po powrocie odświeżyć sama
  function goOffline(kind) {
    if (offline) return; offline = true; if (!anyOk) missed = true;
    show(t(kind === "srv" ? "srv" : "off"));
  }
  function typing() {
    var a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !/^(button|submit|checkbox|radio|range)$/i.test(a.type)) || a.isContentEditable)) return true;
    var ta = document.querySelectorAll("textarea");
    for (var i = 0; i < ta.length; i++) if (ta[i].value.trim()) return true;
    return false;
  }
  function goOnline() {
    if (!offline) return; offline = false;
    var fl = flushNotes();
    // najpierw zaległe notatki, dopiero potem przeładowanie (inaczej wysyłka mogłaby się urwać i pójść drugi raz)
    if (missed && !typing()) { show(t("back"), true); Promise.all([fl, new Promise(function (r) { setTimeout(r, 1200); })]).then(function () { location.reload(); }); return; }
    // w trakcie pracy internet zniknął i wrócił — nie przeładowujemy sami (wyniki, wpisany tekst), tylko proponujemy
    show(t("back"), true, true); hide(15000);
  }
  window.addEventListener("offline", function () { goOffline("off"); });
  window.addEventListener("online", function () { goOnline(); });

  // Nieudane zapytania do NASZEGO serwera (telefon bywa „w sieci”, a internetu brak) — pasek; pierwsze udane chowa go.
  var of = window.fetch;
  if (of) window.fetch = function (input, init) {
    var u = ""; try { u = typeof input === "string" ? input : (input && input.url) || ""; } catch (e) {}
    var own = !/^https?:/i.test(u) || u.indexOf(location.origin) === 0;
    return of.apply(this, arguments).then(function (r) {
      // tylko odpowiedź serwera (/api/) dowodzi, że sieć jest — pliki mogą przyjść z pamięci telefonu (Service Worker)
      // rozkład z pamięci telefonu (Service Worker, nagłówek X-Cz-From-Cache) to NIE dowód, że sieć wróciła — inaczej pętla przeładowań bez internetu
      var mem = false; try { mem = !!(r && r.headers && r.headers.get("X-Cz-From-Cache")); } catch (e) {}
      if (mem) goOffline(navigator.onLine === false ? "off" : "srv");
      else if (own && /\/api\//.test(u)) { if (offline && navigator.onLine !== false) goOnline(); anyOk = true; }
      if (own && /\/api\/gzm-rt(\?|$)/.test(u) && u.indexOf("diag=") < 0) { zOther = false; zRead(r); }
      else if (own && /\/api\/(krk|bb)-rt/.test(u)) { zOther = true; if (zbar) zbar.classList.remove("on"); }
      return r;
    }, function (e) {
      if (own && !(e && e.name === "AbortError")) goOffline(navigator.onLine === false ? "off" : "srv");
      throw e;
    });
  };

  // —— TODO 375 (30.12, dla wszystkich od v10.291): „ZTM nie przesyła danych” ——
  // Pokazujemy TYLKO, gdy nasz serwer dostał od ZTM świeżą, poprawną i pustą odpowiedź (feedEmpty), dwa razy w odstępie ≥ 1 min.
  // Błąd po naszej stronie, brak sieci, odpowiedź z pamięci telefonu — pasek znika (nie wiemy, czyja to wina).
  var ZK = "gzmFeedEmpty", zbar = null, zTimer = 0, zClosed = false, zOther = false;
  var ZTX = { pl: "📡 Plik z danymi na żywo jest teraz pusty. Godziny autobusów, tramwajów i trolejbusów są z rozkładu.",
    en: "📡 The live data file is empty right now. Bus, tram and trolleybus times are from the timetable.",
    de: "📡 Die Datei mit den Live-Daten ist gerade leer. Die Zeiten für Busse, Straßenbahnen und O-Busse stammen aus dem Fahrplan.",
    cs: "📡 Soubor s živými daty je teď prázdný. Časy autobusů, tramvají a trolejbusů jsou z jízdního řádu.",
    es: "📡 El archivo de datos en vivo está vacío ahora. Los horarios de autobuses, tranvías y trolebuses son los programados.",
    uk: "📡 Файл із живими даними зараз порожній. Час автобусів, трамваїв і тролейбусів — за розкладом." };
  function zState() { try { return JSON.parse(sessionStorage.getItem(ZK) || "null"); } catch (e) { return null; } }
  function zClear() {
    try { sessionStorage.removeItem(ZK); } catch (e) {}
    clearInterval(zTimer); zTimer = 0; zClosed = false; if (zbar) zbar.classList.remove("on");
  }
  function zShow() {
    if (zClosed || zOther || !document.body) return;
    if (!zbar) {
      ensureBar();   // style .ob-bar
      zbar = document.createElement("div"); zbar.className = "ob-bar ob-ztm" + (/^\/mapa\//.test(location.pathname) ? " ob-map" : ""); zbar.setAttribute("role", "status");
      var s = document.createElement("span"); s.textContent = ZTX[String(document.documentElement.lang || lang).slice(0, 2)] || ZTX.en;
      var x = document.createElement("button"); x.type = "button"; x.className = "ob-x"; x.textContent = "×"; x.setAttribute("aria-label", "Zamknij");
      x.addEventListener("click", function () { zClosed = true; zbar.classList.remove("on"); });
      zbar.appendChild(s); zbar.appendChild(x); document.body.insertBefore(zbar, document.body.firstChild);
    }
    zbar.classList.add("on");
  }
  function zSeen(j) {
    if (!j || !j.ok || j.feedEmpty !== true) { zClear(); return; }
    var now = Date.now(), st = zState();
    if (!st || now - st.last > 600000) st = { first: now };
    st.last = now;
    try { sessionStorage.setItem(ZK, JSON.stringify(st)); } catch (e) {}
    if (now - st.first >= 60000) zShow();
    // sami sprawdzamy dalej: potwierdzenie po minucie i zniknięcie paska, gdy dane wrócą
    if (!zTimer) zTimer = setInterval(function () {
      if (document.hidden || navigator.onLine === false) return;
      of.call(window, "/api/gzm-rt", { cache: "no-store" }).then(zRead, zClear);
    }, 65000);
  }
  function zRead(r) {
    if (!r || !r.ok || (r.headers && r.headers.get("X-Cz-From-Cache"))) { zClear(); return; }
    r.clone().json().then(zSeen, zClear);
  }

  // —— kolejka notatek dla Claude ——
  var QK = "authorNotesQueue", flushing = false, flushP = null;
  function queue() { try { return JSON.parse(localStorage.getItem(QK) || "[]"); } catch (e) { return []; } }
  function saveQueue(q) { try { if (q.length) localStorage.setItem(QK, JSON.stringify(q)); else localStorage.removeItem(QK); return true; } catch (e) { return false; } }
  window.OfflineBar = {
    // zwraca true, gdy notatka trafiła do kolejki (przy braku miejsca próbuje bez zdjęć → { noImages: true })
    queueNote: function (note) {
      var q = queue(); q.push(note);
      if (saveQueue(q)) return { ok: true };
      q[q.length - 1] = Object.assign({}, note, { images: [], droppedImages: (note.images || []).length });
      return saveQueue(q) ? { ok: true, noImages: true } : { ok: false };
    },
    queued: function () { return queue(); },
    flush: function () { return flushNotes(); },
    isOffline: function () { return offline || navigator.onLine === false; }
  };
  function flushNotes() {
    if (flushing) return flushP;
    var q = queue(); if (!q.length || navigator.onLine === false) return Promise.resolve(0);
    var token = ""; try { token = (window.ProfileSync && ProfileSync.getToken && ProfileSync.getToken()) || ""; } catch (e) {}
    if (!token) return Promise.resolve(0);
    flushing = true; var sent = 0;
    var next = function () {
      var cur = queue(); if (!cur.length) return Promise.resolve();
      var n = cur[0];
      return of.call(window, "/api/author-note", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: token, text: (n.text || "") + (n.droppedImages ? "\n[bez " + n.droppedImages + " zdjęć — nie zmieściły się w pamięci telefonu]" : "") + "\n[wysłane z kolejki, napisane " + new Date(n.at).toLocaleString("pl-PL") + "]", images: n.images || [] }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j || !j.ok) throw new Error((j && j.error) || "err");
          var l; try { l = JSON.parse(localStorage.getItem("authorNotesSent") || "[]"); } catch (e) { l = []; }
          l.push({ at: j.at, text: n.text || "", images: (n.images || []).length });
          try { localStorage.setItem("authorNotesSent", JSON.stringify(l.slice(-30))); } catch (e) {}
          var rest = queue(); rest.shift(); saveQueue(rest); sent++;
          return next();
        });
    };
    return flushP = next().then(function () { return sent; }, function () { return sent; }).then(function (s) {
      flushing = false;
      if (s) { show(t("sentQ", s), true); hide(8000); try { sessionStorage.setItem("obFlushed", String(s)); } catch (e) {} /* strona zaraz się odświeży — potwierdzenie pokażemy jeszcze raz */ try { window.dispatchEvent(new CustomEvent("authornotes-flushed", { detail: { sent: s } })); } catch (e) {} }
      return s;
    });
  }

  function start() {
    var fl = null; try { fl = sessionStorage.getItem("obFlushed"); sessionStorage.removeItem("obFlushed"); } catch (e) {}
    if (fl && navigator.onLine !== false) { show(t("sentQ", fl), true); hide(8000); }
    if (navigator.onLine === false) goOffline("off");
    else if (queue().length) setTimeout(flushNotes, 1500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
