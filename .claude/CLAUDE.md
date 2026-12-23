# Weather App — instrukcje projektu

WeatherHub: przebudowa aplikacji pogodowej Vue 3 (SPA, 2023, tag `v1`) na Nuxt + NestJS; repo na prywatnym koncie GitHub `LukaszLasota/weather-app`.
Wspólne instrukcje z katalogu nadrzędnego (hosting Kinsta, WordPress) tu nie obowiązują.
Lokalnie DDEV w WSL, ale to projekt Node (Nuxt + NestJS + MySQL/MariaDB), nie WordPress: uwagi o WP-CLI i docroot nie dotyczą.
Produkcja: istniejące konto Łukasza na hostingu współdzielonym cyber_Folks, wspólne z jego dwiema stronami WordPress. Plików, baz i ustawień WordPressa nie ruszamy; WeatherHub ma osobne katalogi, osobną bazę i osobnego użytkownika bazy.

## Zasady pracy (nadrzędne)

- Pytaj przed każdą akcją, która coś zmienia: edycja plików, `npm install`, branch, push, PR, tag. Commity lokalne bez pytania, ale zawsze z informacją, jaki commit i po co.
- Odpowiadaj krótko i konkretnie.
- Czegoś nie wiesz, to pytaj. Nie zgaduj i nie przyjmuj sam domyślnych decyzji (biblioteki, wersje, API, zakres).
- Nowy branch zawsze z `main`. Commit i PR dopiero po lokalnym `lint` + `type-check` + `build` (i testach, gdy będą).
- Komunikacja po polsku; kod, komentarze, commity i opisy PR po angielsku.

## Decyzje projektu mają pierwszeństwo przed skillami

- Nuxt 4 budowany statycznie (`nuxt generate`), bez SSR na produkcji; bez Nuxt UI i shadcn-vue: własny design system na Reka UI + Tailwind 4.
- API: NestJS + Drizzle + MySQL/MariaDB (`drizzle-orm/mysql-core`, bez `.returning()`: używać `$returningId()`); bez TypeORM, bez Prisma.
- Kolejka: tabela w bazie + systemowy cron; bez Redisa i BullMQ.
- Sesje w ciasteczkach na tym samym adresie co front (`/api` za proxy); bez JWT, bez CORS.
- Zewnętrzne API tylko bez klucza, z maksymalnym cache na backendzie.
- Testy: Vitest w całym repo (także API).
- Dostępność: cel WCAG 2.1 AA; skill `accessibility` opisuje 2.2 AA, więc jego wskazówki spełniają też 2.1.
- Instrukcje użytkownika wygrywają ze skillami: przed pushem, tagiem i PR-em zawsze pytaj (commity lokalne bez pytania, z informacją). Nadpisuje to regułę „Autonomous run — no user in the loop” ze skilli `om-*`.
- Code review robi `om-code-review`, commit po walidacji `om-check-and-commit`, PR `om-open-pr`.
- Review w PR (od 2026-12-23, dla oszczędności): stałym recenzentem jest CodeRabbit (aplikacja GitHub, darmowa dla publicznych repo; gdy nie ruszy sam, komentarz `@coderabbitai review`). DeepSeek nie rusza sam: tylko ręcznie, raz na jakiś czas, przy dużych lub ryzykownych zmianach (API, baza, deploy), jeden przebieg (`gh workflow run ai-review.yml -f pr=<nr>`). Po każdym pushu sprawdź CI, a po każdym przeglądzie odpowiedz w PR na każdą uwagę; uwagi sprawdzaj krytycznie. Po „approve” poprawiaj tylko realne błędy i luki; kosmetykę i powtórki kwituj jedną odpowiedzią, bez pusha tylko dla nich.
- Niezależne review agentem Fable przy każdej zmianie, także pracy na serwerze, po lokalnej walidacji i przed pushem (od 2026-12-16), z `effort: xhigh` (od 2026-12-23, wcześniej `medium`). Jego uwagi sprawdzaj krytycznie, jak uwagi CodeRabbita i DeepSeeka.
- `grilling` (przepytanie z planu): wolno go użyć z własnej inicjatywy, żeby sprawdzić koncepcję przed większym etapem albo decyzją (np. przed zadaniem 9, deployem; zgoda z 2026-12-16), ale nie w trakcie drobnych zadań. `grill-me` tylko na wyraźną prośbę. W rundach wolno zadać kilka pytań naraz (wyjątek od „jedno pytanie na końcu”); pytania po polsku. Sub-agenci, których `grilling` wysyła po fakty, tylko czytają (pliki, komendy bez skutków): bez edycji, instalacji, commitów i pushy.

## Gdzie co jest

- [docs/project-overview.md](docs/project-overview.md): opis obecnego kodu (v1), architektura, przepływ danych, znane błędy
- [docs/master-plan.md](docs/master-plan.md): główny plan Weather App 2.0 (cel, decyzje, etapy)
- [docs/open-questions.md](docs/open-questions.md): otwarte pytania, omawiane po kolei
- [skills/weather-app/SKILL.md](skills/weather-app/SKILL.md): skill do pracy nad tym repo (komendy, pułapki, workflow)
- [skills/THIRD_PARTY.md](skills/THIRD_PARTY.md): skille zewnętrzne (źródło, commit, licencja, zmiany lokalne)
- `.ai/`: konfiguracja skilli `om-*` (walidacja, tracker GitHub, rozszerzenie `om-open-pr`)
- `scripts/ai-review/`: review PR-a przez DeepSeek w GitHub Actions, uruchamiane ręcznie (tylko komentarz, nie blokuje merge'a)
- `.github/workflows/ci.yml`: sprawdzenia przed merge'em (lint, testy z pokryciem, build, audit); wymagane, gdy włączysz ochronę `main` (A4)
