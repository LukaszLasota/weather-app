# Etap 7: powiadomienia na telefon i komputer

Cel: WeatherHub sam daje znać o ostrzeżeniu IMGW albo o jutrzejszym mrozie, także gdy aplikacja jest zamknięta.

Zgody z 2026-12-29: najpierw próba (PR 1), a gdy próbne powiadomienie doszło na telefon i makieta została przyjęta, także reszta aż do wydania 2.8.0, bez pytania o każdy PR, scalenie i wdrożenie. Nowe paczki i inne zmiany na serwerze wymagają osobnej zgody.

## PR 1: próba (`feat/push-trial`)

- Karta „Powiadomienia” na stronie konta: włączenie na tym urządzeniu, „Wyślij próbne powiadomienie”, wyłączenie. Próbne wychodzi po 10 sekundach, także gdy aplikacja jest już zamknięta.
- Pakiet `web-push`, tabela `push_targets` (migracja `0012`), cztery adresy pod `/api/account/push`, `notifications` w `/api/status` i w pliku z danymi konta, polityka prywatności.
- Dwa wpisy w `shared/.env`: `VAPID_PUBLIC_KEY` i `VAPID_PRIVATE_KEY`. Bez nich karty nie ma, więc to także wyłącznik. Adresem kontaktowym dla serwisów powiadomień jest adres strony, nie prywatny e-mail.
- Wiersz należy do sesji i znika razem z nią, więc każde wylogowanie wyłącza powiadomienia na tym urządzeniu.

## Decyzje z przyjętej makiety

- Tylko dla osób z kontem. Wybór miejsc i rodzajów jest wspólny dla całego konta, włączenie osobne dla każdego urządzenia. Każda zmiana zapisuje się od razu.
- Przy pierwszym włączeniu: wszystkie ostrzeżenia IMGW dla wszystkich miejsc z „Moich miejsc”, bez jutrzejszej pogody. Miejsce dodane później trzeba zaznaczyć.
- Ostrzeżenia IMGW dla powiatu miejsca: wszystkie, od 2. stopnia, tylko 3. stopień albo żadne. Jedno ostrzeżenie to jedno powiadomienie na urządzenie, kolejne dopiero po podniesieniu stopnia.
- Jutrzejsza pogoda najwyżej raz dziennie, około 18:00, jednym powiadomieniem dla wszystkich miejsc: mróz (poniżej 0 °C), upał (od 30 °C), porywy od 70 km/h, opad od 20 mm. Progi stałe.
- Cisza od 22:00 do 7:00 czasu polskiego; w nocy tylko ostrzeżenia 3. stopnia, reszta rano, jeśli nadal ważna.
- Stuknięcie otwiera stronę miejsca, a gdy miejsc jest więcej, „Moje miejsca”.

## PR 2: ostrzeżenia IMGW (`feat/push-warnings`)

- Bez nowej tabeli: kolumny `account_data.notifications` (wybór) i `push_targets.told` (o czym urządzenie już wie), migracja `0013`; nowy adres `PUT /api/account/push/settings`.
- `WarningNotifier` sprawdza listę co 5 minut. „To samo ostrzeżenie” to to samo zjawisko w tym samym powiecie i czasie, nie ten sam numer IMGW, bo ostrzeżenie wydane ponownie może mieć nowy.
- Zapis „już powiedziane” powstaje przed wysłaniem, pod blokadą wiersza, więc dwa procesy podczas wdrożenia nie wyślą tego samego.
- Jeden podpis (JWT) na serwis powiadomień używany najwyżej przez godzinę, bo tak zaleca Apple.

## PR 3: jutrzejsza pogoda (`feat/push-tomorrow`)

- Rodzaje w ustawieniach (`weather`, domyślnie puste), kolumna `push_targets.weather_for` (dzień ostatniego sprawdzenia), migracja `0014`, porywy wiatru w prognozie dziennej.
- `TomorrowNotifier` od 18:00: jedno sprawdzenie na miejsce, własny udział w limicie zapytań (500 prognoz dziennie), próg po zaokrągleniu, jednostki z konta, ważność do północy.
- Do 19:00 czeka na prognozy wszystkich miejsc, potem wysyła bez brakujących; po 22:00 rezygnuje.

## PR 4: powiadomienia po długiej nieobecności i wydanie 2.8.0 (`feat/push-absence`)

- Sesja, która wygasła po 30 dniach bez wizyty, zostaje w bazie, dopóki urządzenie dostaje powiadomienia. Nikt nie jest nią zalogowany, a lista urządzeń pokazuje ją z przyciskiem „Wyłącz powiadomienia”.
- Po ponownym zalogowaniu strona mówi API, co przeglądarka ma włączone (`POST /api/account/push/resume`): powiadomienia tej samej osoby idą dalej, cudze się kończą.
- Przeglądarka, która sama zmieni adres (`pushsubscriptionchange`), podaje stary i nowy (`PUT /api/push/address`, bez logowania).
- Pod ostrzeżeniami na stronie miejsca: zachęta dla gościa albo „Ustaw powiadomienia”.

## Ograniczenia

- iPhone i iPad: tylko w zainstalowanej aplikacji, iOS 16.4 lub nowszy, z osobnym logowaniem.
- Android z mocnym oszczędzaniem baterii może powiadomienia opóźniać albo wstrzymywać.
- Powiadomienie może się spóźnić albo nie dojść: to pomoc, a nie system alarmowy.
