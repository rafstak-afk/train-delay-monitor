# Licencje danych w tym katalogu i na gałęzi `gzm-data`

## Dane z OpenStreetMap — Open Database License (ODbL) 1.0

Pliki z czasami dojść pieszych i położeniem peronów (`walk-cache.json`, `stations-osm.json` oraz pliki stacji na gałęzi `gzm-data`) są **bazą danych pochodną** wyliczoną z danych OpenStreetMap.

- Źródło: © OpenStreetMap contributors — https://www.openstreetmap.org/copyright
- Licencja: Open Database License (ODbL) 1.0 — https://opendatacommons.org/licenses/odbl/1-0/
- Na tych samych warunkach udostępniamy tę bazę pochodną: każdy może ją pobrać, używać i przetwarzać, pod warunkiem podania źródła (OpenStreetMap contributors) i udostępniania swoich baz pochodnych również na licencji ODbL.

## Rozkłady jazdy ZTM GZM — CC BY 4.0

Rozkłady jazdy, przystanki i linie (pliki sieci i stacji na gałęzi `gzm-data`) pochodzą z otwartych danych Zarządu Transportu Metropolitalnego (Metropolia GZM).

- Źródło: ZTM GZM — https://otwartedane.metropoliagzm.pl/
- Licencja: Creative Commons Uznanie autorstwa 4.0 (CC BY 4.0) — https://creativecommons.org/licenses/by/4.0/deed.pl

## Pomiary w terenie

Czasy w `station-overrides.json` to pomiary w terenie autora aplikacji i zgłoszenia użytkowników. Są **powszechnie dostępne**: każdy może z nich korzystać bez pytania o zgodę. Ponieważ łączymy je z bazą dojść z OpenStreetMap, udostępniamy je razem z nią na licencji ODbL 1.0. Użytkownik przed wysłaniem pomiaru widzi informację, że zostanie on udostępniony publicznie (bez danych osobowych — tylko stacja, przystanek, czas i opis drogi).

## Rozkłady jazdy w Krakowie — CC BY 4.0

Pliki w katalogu `krk/` na gałęzi `gzm-data`. Źródło: ZTP w Krakowie – www.ztp.krakow.pl. Licencja: CC BY 4.0. Dane przetworzone (złączone trzy pliki GTFS). Przejścia piesze w `krk/` i w `krk-walk-cache.json` są wyliczone z OpenStreetMap — ODbL 1.0, jak wyżej.

## Pociągi w Czechach i na Słowacji (od 13.12.2026)

Pliki w katalogu `zg/` na gałęzi `gzm-data` (skrypt `tools/zagranica/build.mjs`). Dane przetworzone: oba źródła złączone w jedną sieć, bez zmian w samych rozkładach.
- Czechy: celostátní jízdní řády CIS JŘ – Ministerstvo dopravy ČR / Správa železnic (portal.cisjr.cz), dane otwarte.
- Słowacja: Grafikon vlakovej dopravy vo formáte GTFS – Železnice Slovenskej republiky, Národný katalóg otvorených dát (data.slovensko.sk).
- Współrzędne stacji czeskich (`tools/zagranica/geo-cz.json`): © OpenStreetMap contributors — ODbL 1.0.
