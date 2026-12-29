# Etap 7: powiadomienia na telefon i komputer

Cel: WeatherHub sam daje znać o ostrzeżeniu IMGW albo o jutrzejszym mrozie, także gdy aplikacja jest zamknięta.

Zgoda z 2026-12-29 obejmuje tylko próbę (PR 1), bez pytania o PR, scalenie i wdrożenie. Reszta dopiero, gdy próbne powiadomienie dojdzie na telefon, i po osobnej zgodzie.

## PR 1: próba (`feat/push-trial`)

- Karta „Powiadomienia” na stronie konta: włączenie na tym urządzeniu, „Wyślij próbne powiadomienie”, wyłączenie. Próbne wychodzi po 10 sekundach, także gdy aplikacja jest już zamknięta.
- Pakiet `web-push`, tabela `push_targets` (migracja `0012`), cztery adresy pod `/api/account/push`, `notifications` w `/api/status` i w pliku z danymi konta, polityka prywatności.
- Dwa wpisy w `shared/.env`: `VAPID_PUBLIC_KEY` i `VAPID_PRIVATE_KEY`. Bez nich karty nie ma, więc to także wyłącznik. Adresem kontaktowym dla serwisów powiadomień jest adres strony, nie prywatny e-mail.
- Wiersz należy do sesji i znika razem z nią, więc każde wylogowanie wyłącza powiadomienia na tym urządzeniu.

## Zaproponowane na później (bez zgody)

- Wybór miejsc z „Moich miejsc” i rodzajów powiadomień; tylko dla osób z kontem.
- Ostrzeżenia IMGW dla powiatu miejsca, od wybranego stopnia; jedno ostrzeżenie to jedno powiadomienie na urządzenie, kolejne dopiero po podniesieniu stopnia.
- Jutrzejsza pogoda raz dziennie około 18:00: mróz (poniżej 0 °C), upał (od 30 °C), porywy od 70 km/h, opad od 20 mm. Progi stałe.
- Cisza od 22:00 do 7:00; w nocy tylko ostrzeżenia 3. stopnia.
- Do rozstrzygnięcia: wygasła sesja (30 dni bez wizyty) kasuje dziś także powiadomienia, a sama długa nieobecność nie ma ich wyłączać.
- Do zrobienia przy wysyłce na większą skalę: ten sam podpis (JWT) używany najwyżej przez godzinę, bo tak zaleca Apple, i obsługa `pushsubscriptionchange`, gdy przeglądarka sama zmieni adres.

## Ograniczenia

- iPhone i iPad: tylko w zainstalowanej aplikacji, iOS 16.4 lub nowszy, z osobnym logowaniem.
- Android z mocnym oszczędzaniem baterii może powiadomienia opóźniać albo wstrzymywać.
- Powiadomienie może się spóźnić albo nie dojść: to pomoc, a nie system alarmowy.
