// TODO 336: strony przewoźników z komunikatami o utrudnieniach — tylko odnośniki, niczego z nich nie pobieramy.
// Klucz = kod przewoźnika z danych PLK. Używane przez /komunikaty/ i stronę biegu pociągu.
window.PRZEWOZNICY = {
  IC: ["PKP Intercity", "https://www.intercity.pl/pl/site/o-nas/dzial-prasowy/komunikaty/"],
  PR: ["POLREGIO", "https://polregio.pl/pl/rozklad-jazdy-i-mapa-polaczen/odwolania-i-opoznienia-pociagow/"],
  KS: ["Koleje Śląskie", "https://www.kolejeslaskie.pl/utrudnienia/status/wszystkie/"],
  "KMŁ": ["Koleje Małopolskie", "https://kolejemalopolskie.com.pl/pl/komunikaty"],
  LEO: ["Leo Express", "https://www.leoexpress.com/pl/aktualny-stan-polaczen"],
  RJ: ["RegioJet", "https://regiojet.pl/aktualnosci-z-ruchu"]
};
