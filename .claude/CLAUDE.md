# Weather App — instrukcje projektu

Aplikacja pogodowa Vue 3 (SPA, 2023), repo na prywatnym koncie GitHub `LukaszLasota/weather-app`.
To nie jest strona Paradise Media: sekcja o Kinście z `~/projects/CLAUDE.md` tu nie obowiązuje.
Lokalnie DDEV w WSL, ale to projekt Node (Nuxt + NestJS + MySQL/MariaDB), nie WordPress: uwagi o WP-CLI i docroot nie dotyczą.
Produkcja: hosting współdzielony cyber_Folks.

## Zasady pracy (nadrzędne)

- Pytaj przed każdą akcją, która coś zmienia: edycja plików, `npm install`, branch, commit, push.
- Odpowiadaj krótko i konkretnie.
- Czegoś nie wiesz, to pytaj. Nie zgaduj i nie przyjmuj sam domyślnych decyzji (biblioteki, wersje, API, zakres).
- Nowy branch zawsze z `main`. Commit i PR dopiero po lokalnym `lint` + `type-check` + `build` (i testach, gdy będą).
- Komunikacja po polsku; kod, komentarze, commity i opisy PR po angielsku.

## Gdzie co jest

- [docs/project-overview.md](docs/project-overview.md): opis obecnego kodu (v1), architektura, przepływ danych, znane błędy
- [docs/master-plan.md](docs/master-plan.md): główny plan Weather App 2.0 (cel, decyzje, etapy)
- [docs/open-questions.md](docs/open-questions.md): otwarte pytania, omawiane po kolei
- [skills/weather-app/SKILL.md](skills/weather-app/SKILL.md): skill do pracy nad tym repo (komendy, pułapki, workflow)
