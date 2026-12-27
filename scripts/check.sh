#!/bin/bash

echo "=== TRAIN DELAY MONITOR CHECK ==="

echo ""
echo "Sprawdzam strukturę plików..."

test -f functions/train.js && echo "OK: functions/train.js" || echo "BRAK: functions/train.js"
test -f functions/api.js && echo "OK: functions/api.js" || echo "BRAK: functions/api.js"
test -f moje-pociagi/index.html && echo "OK: moje-pociagi/index.html" || echo "BRAK: moje-pociagi/index.html"

echo ""
echo "Sprawdzam tłumaczenia..."
node scripts/i18n-check.js

echo ""
echo "Testy rozmów asystenta 💬..."
node scripts/chat-assistant-test.js

echo ""
echo "Testy asystenta — serwer 🧠 (functions/api/asystent.js)..."
node --no-warnings scripts/asystent-test.mjs | tail -1

echo ""
echo "Testy kart Pociąg + GZM i opóźnień w Pociąg (TODO 138)..."
node scripts/v3-cards-test.js

echo ""
echo "Testy Pilnowanych (strażnik przesiadek)..."
node scripts/guard-test.js | tail -1
node scripts/dojscie-test.js | tail -1

echo ""
echo "Testy strażnika w tle (push-tick na atrapie KV i API; po 22:00 pomija się)..."
node --no-warnings scripts/guard-tick-test.mjs | tail -1

echo ""
echo "Testy powiadomień nocnego pociągu (TODO 308)..."
node --no-warnings scripts/night-push-test.mjs

echo ""
echo "Testy zmian rozkładu linii (TODO 276)..."
node scripts/zmiany-test.mjs

echo ""
echo "Testy danych na żywo MLD (TODO 212)..."
node --no-warnings scripts/mld-rt-test.mjs

echo ""
echo "Testy GZM (sieć, dojazdy na pociąg, dane na żywo)..."
node scripts/gzm-test.mjs | tail -1

echo ""
echo "Testy planera na zwięzłym rozkładzie (TODO 194)..."
node --no-warnings scripts/planner-slim-test.mjs | tail -1

echo ""
echo "Testy biegu pociągu — nowy numer zlecenia w dniu (TODO 306)..."
node --no-warnings scripts/train-details-test.mjs

echo ""
echo "Testy wyboru miasta w planerze..."
node scripts/miasta-test.js
node --no-warnings scripts/miasta-lista-test.mjs

echo ""
echo "Testy danych na żywo Bielsko-Biała (TODO 302)..."
node --no-warnings scripts/bb-rt-test.mjs

echo ""
echo "Testy nazw przystanków (TODO 330)..."
node scripts/stop-match-test.js

echo ""
echo "Testy kalendarza kursowania (TODO 163)..."
node scripts/kalendarz-test.mjs | tail -1
node scripts/calendar-push-test.mjs | tail -1

echo ""
echo "Sprawdzam status Git..."

git status --short

echo ""
echo "Testy „⭐ Twoje połączenie” (TODO 202)..."
node scripts/twoje-polaczenie-test.js

echo "Gotowe."
