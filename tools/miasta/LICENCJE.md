# Licencje danych na gałęzi `miasta-data` (TODO 267)

Wszystkie rozkłady są przetworzone (inny układ plików), bez zmian w samych godzinach.

- `ryb/` — Źródło danych: Komunikacja Miejska Rybnik Sp. z o.o., licencja CC BY 4.0 (https://km.rybnik.pl/538/rozklad-jazdy-gtfs.html). Dane przetworzone.
- `cze/` — MPK w Częstochowie / Urząd Miasta Częstochowy, plik GTFS wskazany w Krajowym Punkcie Dostępowym (https://mpk.czest.pl). Dane przetworzone; nazwy przystanków zapisane zwykłymi literami.
- `wro/` — Urząd Miejski Wrocławia, Otwarte Dane Wrocław, CC0 1.0 (https://open-data.cui.wroclaw.pl/hdb/metadane/13/).
- `opo/` — Źródłem pochodzenia danych jest Miejski Zakład Komunikacyjny sp. z o.o. w Opolu (https://www.mzkopole.pl/o-firmie/otwarte-dane/, Regulamin Udostępniania Danych). Dzień wytworzenia: pole `made`, dzień pobrania: pole `generated` w plikach. Dane przetworzone z formatu TransXChange. MZK nie odpowiada za szkody wynikłe z korzystania z danych (§ 5 regulaminu).
- `bie/` — Źródło danych: Miejski Zarząd Dróg w Bielsku-Białej, licencja CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/deed.pl), https://dane.its.bielsko.pl/dataset/its-bielsko-gtfs. Dane przetworzone.
- `chr/` — Źródło danych: Związek Komunalny „Komunikacja Międzygminna” w Chrzanowie (https://zkkm.pl/rozklady-jazdy-format-gtfs/). Zgoda ZKKM na pobieranie pliku z tej strony: e-mail z 22.12.2026 (bez wskazania licencji otwartej). Dane przetworzone.
- Przejścia piesze (pliki stacji, `stopwalk/`, `tools/miasta/walk-*.json`): wyliczone z danych © OpenStreetMap contributors, Open Database License (ODbL) 1.0 — baza pochodna udostępniana na tej samej licencji.
- `olk/` — Źródło danych: ZKG „KM” w Olkuszu. Zgoda zarządu na pobieranie GTFS i GTFS-RT (imienny dostęp, otwarta licencja): e-mail z 29.12.2026. Dane przetworzone.
