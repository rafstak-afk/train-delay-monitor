// ===== TODO 189 (notatka 9.12.2026 4jwck2): instalacja „Czy zdążę?” jako aplikacji (PWA) na Androidzie i iPhonie.
// Android/Chrome/Edge: przechwycone beforeinstallprompt → przycisk „Zainstaluj aplikację” (prompt()), chowany po appinstalled.
// iPhone/iPad: brak przycisku w systemie → baner z instrukcją (Safari: Udostępnij → Do ekranu początkowego; inna przeglądarka: otwórz w Safari).
// Nic nie pokazujemy, gdy aplikacja już działa jako zainstalowana. „Nie teraz” chowa baner na 30 dni (localStorage, w try/catch).
// window.PWA: help() — okno „Jak zainstalować” (menu), iosPushGate() — na iPhonie poza ekranem początkowym zamiast prośby o zgodę na
// powiadomienia pokazuje instrukcję i zwraca true. Od 9.12 dla wszystkich.
(function () {
  "use strict";
  if (window.PWA) return;
  var DISMISS_KEY = "pwaInstallDismissedAt", DAYS30 = 30 * 24 * 3600 * 1000;
  var deferred = null, banner = null, dialog = null;

  function author() { return true; }   // 9.12: dla wszystkich (decyzja autora po teście v9.33–9.34); wcześniej tylko profil autora
  function standalone() {
    try { return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true; } catch (e) { return false; }
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function isAndroid() { return /Android/i.test(navigator.userAgent || ""); }
  // Chrome na Androidzie: czy ta aplikacja jest już zainstalowana (manifest: related_applications, platform webapp).
  function installedAlready() {
    try { if (!navigator.getInstalledRelatedApps) return Promise.resolve(false); return navigator.getInstalledRelatedApps().then(function (l) { return !!(l && l.length); }).catch(function () { return false; }); }
    catch (e) { return Promise.resolve(false); }
  }
  function isIOSSafari() {
    var ua = navigator.userAgent || "";
    return isIOS() && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo|GSA\/|FBAN|FBAV|Instagram|Line\/|Messenger/.test(ua);
  }
  function dismissedRecently() {
    try { var t = +localStorage.getItem(DISMISS_KEY) || 0; return t && Date.now() - t < DAYS30; } catch (e) { return false; }
  }
  function dismiss() { try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) {} hideBanner(); }
  function T(k, def) {
    try { var v = window.I18n && I18n.t("pwa." + k); if (v && v !== "pwa." + k) return v; } catch (e) {}
    return def;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // ---------- wygląd ----------
  var css =
    ".pwa-bar{position:fixed;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:9990;max-width:520px;margin:0 auto;" +
    "background:#1c2833;color:#fff;border:1px solid #34495e;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.45);padding:14px 14px 12px;font-size:15px;line-height:1.45}" +
    "html.cz-nav-on .pwa-bar{bottom:calc(96px + env(safe-area-inset-bottom))}" +
    ".pwa-bar p{margin:0 0 10px;padding-right:26px}.pwa-bar strong{font-weight:800}" +
    ".pwa-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}" +
    ".pwa-btn{min-height:44px;padding:0 18px;border-radius:12px;border:1px solid #34495e;background:transparent;color:#fff;font:inherit;font-weight:700;cursor:pointer}" +
    ".pwa-btn.main{background:#0b57d0;border-color:#0b57d0}" +
    ".pwa-btn:focus-visible{outline:3px solid #ffcc00;outline-offset:2px}" +
    ".pwa-x{position:absolute;top:6px;right:6px;width:36px;height:36px;border:0;background:transparent;color:#b8c6d6;font-size:20px;cursor:pointer;border-radius:50%}" +
    ".pwa-dlg{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:16px}" +
    ".pwa-dlg>div{position:relative;background:#1c2833;color:#fff;border:1px solid #34495e;border-radius:16px;max-width:460px;width:100%;max-height:90vh;overflow:auto;padding:18px 18px 14px;font-size:15px;line-height:1.5}" +
    ".pwa-dlg h2{font-size:19px;margin:0 36px 10px 0}.pwa-dlg h3{font-size:16px;margin:14px 0 4px}.pwa-dlg ol{margin:0;padding-left:22px}.pwa-dlg li{margin:2px 0}" +
    ".pwa-dlg .pwa-note{color:#b8c6d6;font-size:14px;margin:12px 0 0}";
  function style() {
    if (document.getElementById("pwa-install-css")) return;
    var s = document.createElement("style"); s.id = "pwa-install-css"; s.textContent = css; document.head.appendChild(s);
  }

  // ---------- baner ----------
  function hideBanner() { if (banner) { banner.remove(); banner = null; } }
  function showBanner(force) {
    if (!author() || standalone() || banner) return;
    if (!force && dismissedRecently()) return;
    var html;
    if (deferred) {
      html = "<p>📲 " + esc(T("barAndroid", "Zainstaluj „Czy zdążę?” — otworzysz ją jednym dotknięciem, bez paska przeglądarki.")) + "</p>" +
        '<div class="pwa-row"><button type="button" class="pwa-btn" data-pwa="later">' + esc(T("later", "Nie teraz")) + "</button>" +
        '<button type="button" class="pwa-btn main" data-pwa="install">' + esc(T("install", "Zainstaluj aplikację")) + "</button></div>";
    } else if (isAndroid()) {
      // Chrome nie dał sygnału beforeinstallprompt (np. jeszcze za mało odwiedzin) — instrukcja ręczna z menu ⋮.
      html = "<p>📲 " + T("barAndroidMenu", "Aby zainstalować: w Chrome stuknij menu <strong>⋮</strong>, potem <strong>»Zainstaluj aplikację«</strong> albo <strong>»Dodaj do ekranu głównego«</strong>. Masz już ikonę „Czy zdążę?”? Otwieraj aplikację z niej.") + "</p>" +
        '<div class="pwa-row"><button type="button" class="pwa-btn" data-pwa="later">' + esc(T("later", "Nie teraz")) + "</button></div>";
    } else if (isIOS()) {
      html = "<p>📲 " + (isIOSSafari()
        ? T("barIos", "Aby zainstalować: stuknij <strong>Udostępnij ⬆️</strong>, potem <strong>»Do ekranu początkowego«</strong>. Tylko tak działają powiadomienia o opóźnieniach (iOS 16.4+).")
        : T("barIosOther", "Aby zainstalować aplikację i dostawać powiadomienia o opóźnieniach, otwórz tę stronę w <strong>Safari</strong>, potem Udostępnij ⬆️ → »Do ekranu początkowego«.")) + "</p>" +
        '<div class="pwa-row"><button type="button" class="pwa-btn" data-pwa="later">' + esc(T("later", "Nie teraz")) + "</button></div>";
    } else return;
    style();
    banner = document.createElement("div");
    banner.className = "pwa-bar"; banner.setAttribute("role", "region"); banner.setAttribute("aria-label", T("title", "Jak zainstalować"));
    banner.innerHTML = '<button type="button" class="pwa-x" data-pwa="later" aria-label="' + esc(T("close", "Zamknij")) + '">×</button>' + html;
    banner.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pwa]"); if (!b) return;
      if (b.getAttribute("data-pwa") === "install") install(); else dismiss();
    });
    document.body.appendChild(banner);
  }
  // Nie wchodzimy w drogę samouczkowi (dymek .spot-tooltip): baner pojawia się po nim.
  // TODO 243 (8), 15.12 — uwaga PZN: okienka nie naraz i rzadziej. Najpierw profil autora:
  // ankieta i zachęta do instalacji nie wyskakują razem ani obok prośby o profil; najwyżej jedno takie okienko na wizytę.
  function a11yPop() { try { return localStorage.getItem("showVersionBadge") === "1"; } catch (e) { return false; } }
  function popTaken(me) { try { var v = sessionStorage.getItem("czPopup"); return !!(a11yPop() && v && v !== me); } catch (e) { return false; } }
  function popTake(me) { try { if (a11yPop()) sessionStorage.setItem("czPopup", me); } catch (e) {} }
  function showWhenFree(tries) {
    if (popTaken("pwa")) return;
    if (document.querySelector(".spot-tooltip") || (a11yPop() && document.querySelector("#surveyCard,#profilePromptCard"))) { if ((tries || 0) < 120) setTimeout(function () { showWhenFree((tries || 0) + 1); }, 5000); return; }
    if (!banner) { showBanner(false); if (banner) popTake("pwa"); }
  }

  function install() {
    if (!deferred) { help(); return; }
    var p = deferred; deferred = null;
    try {
      p.prompt();
      Promise.resolve(p.userChoice).then(function (c) { if (c && c.outcome === "dismissed") dismiss(); else hideBanner(); }).catch(hideBanner);
    } catch (e) { hideBanner(); }
  }

  // ---------- okno „Jak zainstalować” ----------
  function closeHelp() { if (dialog) { dialog.remove(); dialog = null; } }
  function help() {
    style(); closeHelp();
    var inst = standalone();
    dialog = document.createElement("div"); dialog.className = "pwa-dlg";
    dialog.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="pwaDlgT">' +
      '<button type="button" class="pwa-x" data-pwa="close" aria-label="' + esc(T("close", "Zamknij")) + '">×</button>' +
      '<h2 id="pwaDlgT">📲 ' + esc(T("title", "Jak zainstalować")) + "</h2>" +
      (inst ? "<p>✅ " + esc(T("already", "Aplikacja jest już zainstalowana na tym urządzeniu.")) + "</p>" : "") +
      "<h3>🤖 Android</h3><ol>" +
        "<li>" + T("a1", "Otwórz czyzdaze.pl w <strong>Chrome</strong>.") + "</li>" +
        "<li>" + T("a2", "Stuknij <strong>Zainstaluj aplikację</strong> na dole ekranu albo menu <strong>⋮</strong> → <strong>Zainstaluj aplikację</strong> / <strong>Dodaj do ekranu głównego</strong>.") + "</li>" +
        "<li>" + T("a3", "Potwierdź. Ikona „Czy zdążę?” pojawi się na ekranie telefonu.") + "</li></ol>" +
      "<h3>🍎 iPhone / iPad</h3><ol>" +
        "<li>" + T("i1", "Otwórz czyzdaze.pl w <strong>Safari</strong> (w innej przeglądarce instalacja nie działa).") + "</li>" +
        "<li>" + T("i2", "Stuknij <strong>Udostępnij ⬆️</strong> (na dole lub u góry ekranu).") + "</li>" +
        "<li>" + T("i3", "Wybierz <strong>»Do ekranu początkowego«</strong> i stuknij <strong>Dodaj</strong>.") + "</li>" +
        "<li>" + T("i4", "Otwieraj aplikację z ikony — tylko wtedy działają powiadomienia o opóźnieniach (iOS 16.4 lub nowszy).") + "</li></ol>" +
      '<p class="pwa-note">💻 ' + T("pc", "Komputer (Chrome / Edge): ikona instalacji ⊕ w pasku adresu albo menu ⋮ → „Zainstaluj Czy zdążę?”.") + "</p>" +
      '<div class="pwa-row" style="margin-top:14px">' +
        (deferred && !inst ? '<button type="button" class="pwa-btn main" data-pwa="install">' + esc(T("install", "Zainstaluj aplikację")) + "</button>" : "") +
        '<button type="button" class="pwa-btn" data-pwa="close">' + esc(T("ok", "OK")) + "</button></div></div>";
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog) return closeHelp();
      var b = e.target.closest("[data-pwa]"); if (!b) return;
      if (b.getAttribute("data-pwa") === "install") { closeHelp(); install(); } else closeHelp();
    });
    dialog.addEventListener("keydown", function (e) { if (e.key === "Escape") closeHelp(); });
    document.body.appendChild(dialog);
    var f = dialog.querySelector(".pwa-btn.main") || dialog.querySelector(".pwa-btn"); if (f) f.focus();
  }

  // iPhone poza ekranem początkowym nie dostanie powiadomień — zamiast prośby o zgodę pokaż instrukcję.
  function iosPushGate() {
    if (!author() || !isIOS() || standalone()) return false;
    hideBanner(); showBanner(true);
    return true;
  }

  // ---------- zdarzenia ----------
  window.addEventListener("beforeinstallprompt", function (e) {
    if (!author()) return;          // poza profilem autora — zachowanie przeglądarki bez zmian
    e.preventDefault(); deferred = e;
    hideBanner(); showWhenFree(0);
  });
  window.addEventListener("appinstalled", function () { deferred = null; hideBanner(); closeHelp(); });
  try { matchMedia("(display-mode: standalone)").addEventListener("change", function (m) { if (m.matches) hideBanner(); }); } catch (e) {}
  window.addEventListener("langchange", function () { if (banner) { hideBanner(); showBanner(true); } });

  function start() {
    if (isIOS()) setTimeout(function () { showWhenFree(0); }, 1500);
    else if (isAndroid() && author() && !standalone())
      setTimeout(function () { if (deferred || banner) return; installedAlready().then(function (yes) { if (!yes && !deferred) showWhenFree(0); }); }, 8000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  window.PWA = { help: help, iosPushGate: iosPushGate, isStandalone: standalone, canInstall: function () { return !!deferred; } };
})();
