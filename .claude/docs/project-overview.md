# Weather App — opis projektu

Stan na 2026-12-15. Analiza z czytania kodu; aplikacja nie była uruchamiana ani budowana w tej sesji.

## Co robi

- Zalogowany użytkownik (Firebase Auth, e-mail + hasło) dodaje miasta i widzi dla nich aktualną pogodę:
  temperatura, wilgotność, opady. Dane odświeżają się co 30 minut.
- Strona miasta (`/:cityName`) pokazuje prognozę z OpenWeatherMap `/data/2.5/forecast`: 5 dni co 3 h
  (40 wierszy w tabeli). README mówi o „tygodniu”, a strona „O aplikacji” o „16 dniach”; oba opisy są nieprawdziwe.
- Niezalogowany widzi tylko komunikat „Zaloguj się”.
- Wersja live: https://weather-app.lukaszla.vot.pl/ . Wgrywana ręcznie (potwierdzone 2026-12-15); w repo nie ma CI ani skryptu deploy, więc nic nie buduje `main` automatycznie.
- Historia: 35 commitów od 2023-09-27 do 2023-11-07, od tamtej pory nic się nie zmieniało.

## Stack: wersje w repo i najnowsze (npm, 2026-12-15)

| Paczka | W repo | Najnowsza | Uwagi |
|---|---|---|---|
| vue | ^3.3.4 | 3.5.47 | |
| vite | ^4.4.9 | 8.4.4 | |
| @vitejs/plugin-vue | ^4.3.4 | 6.1.1 | |
| vue-router | ^4.2.4 | 5.7.1 | major: przed upgradem sprawdzić breaking changes |
| pinia | ^2.1.6 | 4.1.0 | dwa majory do przodu |
| firebase | ^8.10.1 | 13.5.1 | v8 to stare API namespaced; od v9 jest API modularne |
| tailwindcss | ^3.3.3 | 4.3.5 | v4: konfiguracja w CSS, plugin `@tailwindcss/vite` |
| vee-validate | ^4.11.7 | 4.15.1 | |
| typescript | ~5.2.0 | 7.0.2 | TS 7 to natywny port; zgodność z vue-tsc do sprawdzenia |
| vue-tsc | ^1.8.11 | 3.4.1 | |
| eslint | ^8.49.0 | 10.17.0 | w repo stary `.eslintrc.cjs`, nowe wersje używają flat config |
| axios | ^1.5.1 | 1.22.0 | |
| sass | ^1.69.5 | 1.109.0 | w repo `@import`, które Sass oznaczył jako przestarzałe |

Lokalnie: Node 24.15, npm 11.12. W `tsconfig.node.json` jest `@tsconfig/node18`. Brak `engines` i `.nvmrc`.

## Struktura

```
src/
  main.ts                 # createApp, Pinia, router, VeeValidate, global <base-card>, userStore.initialize()
  App.vue                 # AppHeader + router-view
  router/index.ts         # /, /about, /:cityName; guard na meta.requiresAuth (nigdzie nieustawione)
  includes/firebase.ts    # Firebase v8: auth + firestore (firestore nieużywany)
  includes/validation.ts  # plugin VeeValidate: globalne VeeForm/VeeField/ErrorMessage, reguły, PL komunikaty
  stores/user             # userLoggedIn, initialize (onAuthStateChanged), authenticate, signOut
  stores/modal            # isOpen, toggle, hiddenClass
  stores/weather          # userCities (localStorage), cityWeatherData, fetch + interwały
  pages/                  # HomeView, AboutView (statyczny tekst), ChartView (strona miasta, bez wykresu)
  components/layout       # AppHeader (hamburger), AuthModal, LoginForm, RegisterForm (pusty)
  components/weather      # SearchWeather, CityList
  components/ui           # BaseCard
  components/icons        # 5 ikon ze scaffoldu Vue: nieużywane
  assets/                 # base.css (scaffold Vue + @tailwind), styles/*.scss (BEM, zmienne, mixiny), img/*.svg (nieużywane)
```

## Przepływ danych

1. `main.ts` montuje Pinia i router, rejestruje plugin walidacji i wywołuje `userStore.initialize()`,
   które ustawia `userLoggedIn` na podstawie `onAuthStateChanged`.
2. `HomeView`: po zalogowaniu pokazuje `SearchWeather` i `CityList`.
3. `SearchWeather` sam woła `axios` → OWM `/weather` (bez `units`), żeby sprawdzić, czy miasto istnieje,
   po czym `weatherStore.addUserCity(response.data.name)`.
4. `weatherStore.addUserCity` zapisuje listę w `localStorage` (globalnie dla przeglądarki, nie per
   użytkownik) i pobiera ponownie wszystkie miasta, po kolei, w pętli `for … await`.
5. `CityList` w `mounted` uruchamia `startDataRefreshInterval()`: fetch i `setInterval` co 30 min, bez czyszczenia.
6. `ChartView` czyta `cityName` z parametru trasy (jednorazowo w `data()`), pobiera `/forecast` i ustawia
   własny interwał, który czyści w `beforeUnmount`.
7. Logowanie: `LoginForm` → `userStore.authenticate` → `window.location.reload()`.

## Zmienne środowiskowe

`.env` jest w `.gitignore`, a w repo nie ma `.env.example`. Lista zmiennych jest w README:
`VITE_APP_OPENWEATHER_API_KEY` i 7 zmiennych Firebase `VITE_APP_*`. `env.d.ts` typuje tylko klucz OWM.
Klucz OWM i konfiguracja Firebase trafiają do bundla: w SPA nie są sekretem.

## Skrypty

`dev`, `build` (type-check + vite build równolegle), `preview`, `type-check`,
`lint` (**z `--fix`, czyli zmienia pliki**), `format` (prettier `--write src/`). Nie ma testów ani CI.

## Znane błędy (z czytania kodu)

1. **Escape otwiera modal logowania.** `AuthModal` jest zawsze zamontowany (teleport w `AppHeader`), globalny
   `keydown` woła `toggle()` także wtedy, gdy modal jest zamknięty (`src/components/layout/AuthModal.vue:64-71`).
2. **Wyciek interwałów.** Każde wejście na Home montuje `CityList` i dokłada nowy `setInterval`, którego nikt
   nie czyści (`src/stores/weather/index.ts:44-48`, `src/components/weather/CityList.vue:65`).
3. **ChartView:** forecast pobierany 2× przy wejściu (`ChartView.vue:75-76`, bo `startSingleCityDataRefresh`
   też od razu fetchuje). `v-if="weatherData.temperature"` ukrywa 0 °C i 0% (`ChartView.vue:9,14`). Przy
   wejściu bezpośrednio na URL (lub F5) brak aktualnej pogody: store wstawia `temperature: 0, country: ''`.
   `cityName` nie reaguje na zmianę parametru trasy.
4. **Routing:** `/:cityName` łapie każdy nieznany URL (brak 404). Guard `requiresAuth` jest martwy, bo żadna
   trasa nie ma `meta`, więc strona miasta jest dostępna bez logowania.
5. **Rejestracja:** zakładka istnieje, ale `RegisterForm` jest pusty i nie jest zarejestrowany w `AuthModal`
   (`AuthModal.vue:29,41`), więc Vue zgłasza ostrzeżenie „Failed to resolve component”.
6. **SearchWeather:** puste pole i tak wysyła zapytanie. Sprawdzanie duplikatów porównuje wpisany tekst z nazwą
   zwróconą przez API („warszawa” vs „Warsaw”). Miasta identyfikowane są po nazwie (Paris FR/US niejednoznaczne).
   Brak stanu ładowania.
7. **Logowanie przeładowuje stronę** (`LoginForm.vue:83`). W kodzie zostały `console.log`.
8. **Style:** literówka `&---position` sprawia, że tło modala nie jest przyciemnione (`AuthModal.vue:91`). Selektor
   focusu `.header__hamburger-container` nie pasuje do klasy `header__hamburger--container` (`AppHeader.vue:145`).
   Zamknięcie modala to `div` (brak klawiatury, `role="dialog"`, focus trap). Menu mobilne nie zamyka się po nawigacji.
9. **Martwy kod:** `define` z `VUE_APP_*` w `vite.config.ts:20` (pozostałość po vue-cli), nieużywane: Firestore,
   Font Awesome z CDN, ikony scaffoldu, svg pogody, `app.provide('auth')`, większość reguł VeeValidate,
   zmienne z `base.css`.
10. **Typy i mieszanie stylów pisania:** Options API (`defineComponent` i gołe `export default {}` bez typów),
    `any` w store, `userCities` bez typu, opady raz liczbą, raz stringiem `'Brak'`.
11. **Kosmetyka:** `<title>Vite App</title>`, literówki („Wetaher”, „Jestes”, „sledzić”, „wartośc”), data prognozy
    pokazywana surowo (`2023-10-10 12:00:00`), `main.scss` wstrzykiwany do każdego komponentu przez `additionalData`.
12. **README publikował testowy login** (`test@test.pl`). Celowe, publiczne konto demo dla odwiedzających v1 (potwierdzone 2026-12-15); zostaje do wyłączenia v1 po etapie 3.
