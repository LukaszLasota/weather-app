# API

How the NestJS API answers, caches and protects the free sources it relies on. Back to the [README](../README.md).

## Routes and errors

The front end only talks to our API, at `/api` on the same address. Every request and response is described by a Zod schema in `packages/shared`, which the API validates against and the front end reuses for its types. The same schemas build the OpenAPI document: Swagger UI at `/api/docs`, the JSON at `/api/docs-json`.

| Route | What it returns |
| --- | --- |
| `GET /api/forecast?lat=&lon=` | current conditions, the next 48 hours and 16 days for a point (metric units) |
| `GET /api/places/search?q=&lang=pl\|en` | up to 10 places matching a name, best first (`lang` defaults to `en`) |
| `GET /api/places/:id?lang=pl\|en` | one place by its GeoNames id, e.g. for a page address that holds the id |
| `GET /api/places/nearest?lat=&lon=&lang=pl\|en` | the town or village nearest to a point, within 5 km (404 `place_not_found` beyond), answered like `/api/places/:id`; the front end names "my location" and a point picked on the map after it; on a 404 it shows "My location" for the visitor's own position and the coordinates for any other |
| `GET /api/climate?lat=&lon=` | the last 30 days, today and the next 7 at a point, each with the 1991–2020 normal of its calendar day (see [Climate normals](#climate-normals)) |
| `GET /api/climate/archive` | the map's cities, and whether the climate archive of each is ready (see [Climate normals](#climate-normals)) |
| `GET /api/climate/archive/:id` | one of those cities year by year since 1940, with the trend and the records |
| `GET /api/map/cities?lang=pl\|en` | temperature, precipitation and weather code by the hour (48 hours) at the map's 21 Polish cities (the 18 voivodeship capitals, Mielec, Dębica and Radomyśl Wielki), for the map (see [Map cities](#map-cities)) |
| `GET /api/warnings` | the IMGW warnings for Poland, in force and announced: weather by county, rivers by catchment (see [Warnings](#warnings)) |
| `GET /api/counties?lat=&lon=` | the Polish county (powiat) a point is in, or `null` more than 500 m from Poland; up to 20 points in one request, as two lists separated by commas |
| `GET /api/rivers` | the IMGW river gauges with their warning and alarm levels, the latest level and its change in a day (see [River levels](#river-levels)) |
| `GET /api/rivers/nearest?lat=&lon=` | the gauge nearest to a point, or `null` when there is none within 20 km |
| `GET /api/air?lat=&lon=` | the air quality model for this hour, anywhere in the world, and the nearest GIOŚ station in Poland (see [Air quality](#air-quality)) |
| `GET /api/air/stations` | every GIOŚ station with its index |
| `GET /api/account` | the person who is signed in, or 401 (see [Accounts](#accounts)) |
| `GET /api/account/options` | the ways to sign in that work now |
| `GET /api/account/data` | the saved places, settings and dashboard of the account, with their version |
| `PUT /api/account/data` | saves them over the version named in the body, or 409 |
| `GET /api/account/export` | the account's data as a file |
| `DELETE /api/account?accountId=` | deletes the account, after a sign-in from the last 10 minutes |
| `GET /api/account/avatar` | the account's photo, our own copy |
| `GET /api/account/sessions` | where the account is signed in: at most 50 sessions, this one first |
| `POST /api/account/sessions/end` | ends one of them, named by its id in the body |
| `GET /api/account/push` | whether this device gets notifications, and the key to subscribe with |
| `PUT /api/account/push` | turns them on for this device |
| `POST /api/account/push/off` | turns them off |
| `POST /api/account/push/test` | sends this device a test, after 10 seconds |
| `GET /api/account/sign-in-methods` | the ways to sign in to the account |
| `POST /api/account/sign-in-methods/:provider` | starts adding Google or GitHub to the account, after a sign-in from the last 10 minutes |
| `DELETE /api/account/sign-in-methods/:provider?accountId=` | removes one of them, never the last way to sign in |
| `POST /api/auth/password/sign-up` | opens an account that waits for its address to be confirmed |
| `POST /api/auth/password/confirm` | confirms the address with the token from the mail and the password, and signs in |
| `POST /api/auth/password/sign-in` | signs in with a password |
| `POST /api/auth/password/forgot` | sends a link for a new password |
| `POST /api/auth/password/reset` | sets the new password with the token from the mail, and signs out every device |
| `POST /api/auth/sign-in/:provider` | starts a sign-in with `google` or `github`: answers with the page to open |
| `GET /api/auth/callback/:provider` | where Google and GitHub send people back to; opens a page of the site |
| `POST /api/auth/sign-out` | ends the session on this device |
| `POST /api/auth/sign-out-everywhere` | ends every session of the account |
| `GET /api/health` | `ok` or `degraded` (database down, 503), for the watchdog and the deploy check |
| `GET /api/status` | counters of the running process (see [Operations](operations.md#observability)) |

```sh
curl 'https://weatherhub.ddev.site/api/forecast?lat=50.06&lon=19.94'
# {"location":{"latitude":50.1,"longitude":19.9,"timezone":"Europe/Warsaw",...},
#  "current":{"time":"2026-12-18T14:00","temperature":1.4,"weatherCode":3,"windGusts":18.4,...},
#  "hourly":[...48 hours...],"daily":[...16 days...],
#  "meta":{"currentFetchedAt":"2026-12-18T13:04:12.000Z","forecastFetchedAt":"...","stale":false}}

curl 'https://weatherhub.ddev.site/api/places/search?q=Krak%C3%B3w&lang=pl'
# {"results":[{"id":3094802,"name":"Kraków","latitude":50.06143,"longitude":19.93658,"country":"Polska",...}]}

curl 'https://weatherhub.ddev.site/api/places/3094802?lang=pl'
# {"id":3094802,"name":"Kraków","admin1":"Województwo małopolskie","timezone":"Europe/Warsaw",...}
```

Every error has the shape `{ statusCode, error, message }` (except the health check's 503, which keeps its usual body). Our own conditions carry a code in `error`:
- `source_unavailable` (503): Open-Meteo, IMGW, GIOŚ or the database does not answer;
- `budget_exhausted` (503, with `Retry-After`);
- `source_error` (502): Open-Meteo or IMGW sent something unusable;
- `too_many_new_places` (429, with `Retry-After`): the new-places or the search quota is used up;
- `place_not_found` (404): no place has this id;
- `not_signed_in` (401): the session was checked, and there is none;
- `accounts_unavailable` (503): accounts are switched off, or the session could not be checked;
- `cross_site_request` (403): a request that changes something did not come from the site itself;
- `wrong_credentials` (403): the address or the password is wrong, or the address is not confirmed yet; which one is never said;
- `weak_password` (400): the new password is among the first a stranger would try;
- `leaked_password` (400): the new password has leaked from another site;
- `invalid_token` (400): the link from a mail is too old, was used, or a newer one replaced it;
- `too_many_attempts` (429, with `Retry-After`): too many passwords tried or checked for leaks, accounts opened, links asked for or test notifications sent;
- `mail_limited` (503, with `Retry-After`): all mail of the day has been sent, or the share of it for sign-ups, while a link for a new password may still go out;
- `session_not_fresh` (403): deleting the account and changing the ways to sign in need a sign-in from the last 10 minutes;
- `last_sign_in_method` (409): the account has no other way to sign in that works now;
- `account_mismatch` (409): the page shows another account than the one signed in;
- `version_conflict` (409, with `current`): another device saved first;
- `push_unavailable` (503): the site sends no notifications;
- `push_off` (409): this device gets no notifications, or its browser has given the address up;
- `push_failed` (502): the push service of the browser did not take the message.

The per-address request limit answers 429 with `error: "Too Many Requests"` and `Retry-After`.

Invalid queries get 400, never a guess: `lat=`, `lat=abc`, a repeated `lat` and `lat=91` are all rejected, and so is a place id that is not a whole number from 1 to 2³¹ − 1.

## Caching and call budget

Open-Meteo's free tier allows 600 calls a minute, 5,000 an hour, 10,000 a day and 300,000 a month per IP address, and the hosting IP is shared with other accounts. The API therefore answers from a cache in the database and calls the source only when the cache cannot help.

- **Keys.** A forecast is two entries, `current:v2:<lat>:<lon>` and `forecast:v1:<lat>:<lon>`, with the coordinates rounded to a 0.1° grid (the model's resolution), so nearby points share them. A search is `search:v1:<lang>:<query>`, with invisible characters stripped, whitespace trimmed and collapsed, and the query lowercased and NFC-normalised. A place lookup is `place:v1:<lang>:<id>`. The version changes when the stored shape changes, so old entries simply stop matching (`current` went to `v2` when wind gusts replaced cloud cover). In the table the key is its SHA-256, because the column's collation ignores accents (`żary` would match `zary`).
- **Lifetimes.** Current conditions stay fresh for 15 minutes, the forecast for an hour, and a search or a place for 30 days. An unknown place id is not cached; the new-places limit below bounds what such lookups cost.
- **Stale-while-revalidate.** After that, an entry is still served for 48 hours (30 days for a search or a place) while one background request refreshes it. A forecast waits up to 2 seconds for that request and is then served new, as mostly happens; when it does not come in time, fails or may not be sent (a limit below, or the 60 seconds after a failure), the old one goes out, with `meta.stale: true`. A response with an old entry has `Cache-Control: no-cache`. A key whose refresh (or cache write) failed is not refreshed in the background for 60 s. Concurrent requests for the same missing key wait for one load.
- **Reading back.** Each entry is checked against its schema when read. One that does not match, for example after a rollback, counts as missing.
- **HTTP caching.** Fresh responses get `Cache-Control: public, max-age=<seconds left>` (at most a day for a search or a place) and a weak `ETag`.
- **Budget.** Every call is counted in the minute, hour, day and month windows (UTC), using the cost Open-Meteo reports in `X-RateLimit-Cost`. Calls stop at half of each limit: 300, 2,500, 5,000 and 150,000. A 429 from Open-Meteo stops all calls for its `Retry-After`, else until the window its message names ends, else for a minute when it says too many requests came at once, else for an hour (at least a minute, at most 31 days).
- **Calls at once.** Open-Meteo [answers one request at a time per address](https://github.com/open-meteo/open-meteo/blob/main/docs/api-rate-limiting.md#concurrent-http-requests-and-queuing) and lets four more wait; the next one gets a 429. The API sends each of its servers at most 3 calls at a time, and the others wait their turn, first come, first served. A call whose turn does not come in 3 s is not sent and costs nothing: the answer is `source_unavailable`, or the stale entry.
- **Database down.** If the database is down, the budget cannot be checked, so the API does not call the source and answers 503 (fail closed). Cached data is unreachable then too.
- **Per-client limits.** Each address gets 60 requests a minute, counted together across all routes but `/api/health` (docs files are not counted either). It also gets at most 10 places new to the cache a minute, 100 an hour and 300 a day (forecasts and place lookups), and 60 new searches a minute (in practice the request limit), 300 an hour and 600 a day (a search box asks as the user types), so one client cannot spend the budget. Fresh hits do not count against the new-places limit; a stale hit's background refresh does, and when the limit is used up the stale data is served without a refresh. The address is the last `X-Forwarded-For` value when the request comes from the local proxy. It is used for limits only, never for access.

## Map cities

`/api/map/cities` reads the same `forecast:v1` entries as the pages of those cities, so either one fills the cache for the other. A forecast costs about 1.6 calls, so the 21 cities cost about 34 an hour, and only while someone uses the map.

- **A city without a forecast** has `forecast: null`, and the answer may then be cached for a minute at most. With nothing cached and a slow source (over about half a second a call) the last cities wait too long for their turn and come a minute later. When no city has one, the answer is the error of a single forecast.
- **Limit.** Loads for the map do not count against the visitor's new-places limit. They have one of their own, shared by all visitors: one round of the list a minute, 3 an hour and 40 a day (21, 63 and 840 loads). A failed call costs budget too, so without it an outage of the source would let the map spend the whole day's budget. Past the limit stale data is served without a refresh, and a city new to the cache counts as one without a forecast (`budget_exhausted` when that is all of them).
- **Hours.** A list holds 48 hours from the one the forecast was fetched in, not from now: stale data has fewer hours left. Cities are cached separately, so their lists can start at different hours: match them by `time`. The times are local, with their offset in each city's `utcOffsetSeconds` (around a clock change it can differ between cities).

## Warnings

`/api/warnings` carries the two lists [IMGW publishes](https://danepubliczne.imgw.pl/pl/apiinfo) without a key, both in one answer for the whole country. The front end picks the ones for a place by its county.

- **Missing is not empty.** A list that cannot be fetched is `null`, and the page must say so: it never means there are no warnings. When neither can be had, the answer is an error. An answer from IMGW that is neither a list nor its "no warnings" message counts as a failure. A list with no readable entry is a failure too.
- **Complete or not.** An entry in a shape we do not know is left out, with a line in the log, and the list then has `complete: false`; so does one with a river warning for an area whose voivodeship we do not recognise. An empty list means "no warnings" only when it is complete: the pages say otherwise that one may be missing.
- **Times.** IMGW writes Polish local time; the API answers in UTC, also around the clock changes. A drought has no level (`null`) and holds until further notice (`to: null`).
- **Lifetimes.** A list is fresh for 10 minutes. After that a visitor waits for a new one (6 seconds at most), longer than for a forecast: an old list could miss a new warning. Only while IMGW does not answer is the old one served, with `stale: true`, for 3 hours more. After a failed fetch IMGW is left alone for a minute. The lists are kept in the API's memory, so they do not depend on the database. Warnings past their end are left out when the answer is built.
- **Counties.** IMGW issues weather warnings for counties by their TERYT code. `/api/counties` finds a point's county in the borders from the State Register of Borders (PRG, GUGiK), simplified to 2% of their points (`packages/shared/data/counties.topo.json`, 75 kB gzipped, written by `scripts/geodata/counties.mjs`). Of 6,000 random Polish places, 99.1% get the county GeoNames gives them, and most of the others have none in GeoNames. A point up to 500 m outside every county gets the nearest one, as the simplified borders cut off bits of the coast and of the mountains; so does a town right across the border, such as Český Těšín.
- **Texts** are IMGW's own, in Polish. IMGW requires two sentences wherever its data are used: „Źródłem pochodzenia danych jest Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy” and „Dane Instytutu Meteorologii i Gospodarki Wodnej – Państwowego Instytutu Badawczego zostały przetworzone”.

## River levels

`/api/rivers` carries the IMGW river gauges that have both a warning and an alarm level (600 of 913), `/api/rivers/nearest` the one nearest to a point, 20 km away at most. A gauge with a current measurement goes before a nearer one without.

- **A level is not a depth.** It is read in centimetres on the gauge's own scale, so it means something only next to the gauge's own two levels: `state` is `normal`, `warning` or `alarm`, each from its level up. `river` is `null` for the two gauges by the sea where IMGW names none.
- **Current or nothing.** The gauges measure every 10 minutes, but some fall silent for months and IMGW keeps sending their last value. A measurement older than 3 hours is `reading: null`. Unlike the warnings, these times are in UTC at the source. A level under −10 m or over 30 m is taken for no measurement.
- **A bad list does not replace a good one.** An answer with fewer than 300 such gauges (there are some 600), or with many entries that cannot be read, counts as a failure: the last list stays, marked `stale`.
- **The change in a day.** IMGW gives only the latest measurement, so the API stores what the gauges show about once an hour (`HourlyCollector`, inside the API process; the `gauge_readings` table, 3 days). `change24h` compares a measurement with the stored one closest to 24 hours before it, 20 to 28 hours; without one, as on the first day after a release, it is `null`. When the database does not answer, only the changes are missing.
- **Lifetimes** are those of the warnings: 10 minutes in memory, then a visitor waits for new data, and old data only while IMGW does not answer, for 3 hours.

## Air quality

`/api/air` puts two different things side by side: `model`, the CAMS forecast for the 0.1° cell of the point, with the European index, and `station`, a measurement of the nearest GIOŚ station with the Polish index. The two indexes have different scales, so neither is turned into the other.

- **The model** comes from Open-Meteo's air quality API and counts in the same call budget (one call for a new cell, with a per-client quota of its own). An entry holds 48 hours and the answer is the current one, so an entry can be old and still right: it is fresh for 6 hours and served for 36 more while it refreshes. A response may be cached until the next full hour.
- **The stations** need a call each, 289 in all, about 25 seconds. No visitor waits for that: `HourlyCollector` collects them once an hour, 6 at a time, and the routes read the last collection, from memory or, after a restart, from `cache_entries`. A station that does not answer keeps its last index while that holds. When more than 20 calls and a third of all fail, the collection is dropped and tried again in 5 minutes. With an index of the last 4 hours in fewer than a quarter of the answers it is tried again just as soon: the few are shown at once, marked `stale`, and the other stations keep their last index while it holds; with none at all the last collection stays as it is. The last collection is served for 70 minutes, then marked `stale` for 6 hours more; after that `/api/air/stations` answers 503.
- **Current or nothing.** About a quarter of the stations have no index at a given time, and an index older than 4 hours counts as none: `reading: null`. `/api/air` looks for the nearest station **with** an index, 10 km away at most.
- **A part that failed** is `null` and the answer is then cached for a minute, or not at all when the client's own limit is the reason. No station within 10 km is `null` too, but that is an answer, cached like any other. Without the model and without a station it is an error. A copy of an answer never outlives an index in it.

## Climate normals

`/api/climate` compares the recent days with 1991–2020, the current WMO reference period. The days (highest, lowest and mean temperature, precipitation, snowfall) come from the forecast API with `past_days=30`, cached for an hour like the forecast, on the 0.1° grid. The normals come from the ERA5 reanalysis in Open-Meteo's archive, on its own 0.25° grid, and are kept for good in the `climate_normals` table: one row per cell and calendar day (366, with 29 February), its statistics as JSON.

- **The normal of a day.** For each year of the period, the day and a week on each side (15 days, 450 values): mean, 10th and 90th percentile of the three temperatures, mean and 90th percentile of precipitation, the share of days with at least 1 mm, and mean snowfall. Records (highest maximum, lowest minimum, most precipitation, most snow) and their years come from the calendar day itself. In a common year, 29 February is 28 February in the sample; its records come from leap years only.
- **Days.** `forecast` marks the days from the one the data was fetched on. A response with normals may be cached until the recent days expire, but never past midnight at the place, when every date moves.
- **Preparing a cell.** A cell asked for the first time has no normals: the answer says `preparing`, carries the days without normals and is not cached (`no-store`), while a queue in the API downloads 30 years of days in six calls of five years (about 65 each, 392 together, weighted by Open-Meteo as days / 14 × variables / 10) and writes the 366 rows at once. One cell at a time, about three minutes each. A failed call or write is tried once more; a cell that still fails is not tried again for 10 minutes. The queue holds at most 20 cells. It lives in memory: a restart drops it, and the next request starts the cell again.
- **Budget.** An archive call is refused once the window's total, forecasts included, would pass 150 a minute, 1,500 an hour or 4,000 a day, so forecasts always keep at least 150 a minute and 1,000 an hour and a day. That is 3 new cells an hour and up to 10 a day, less what the night took (below): about 5, or 3 in the week when the archive fills. Others get the stand-in from NASA POWER. A cell is started only when the hour and the day still hold all of it, and it waits for a full minute (5 minutes at most in all). A longer wait (a full hour or day, a block after a 429) drops the queue: new cells get `unavailable` with `retryAt`. These waits are not counted as budget rejections on `/api/status`.
- **Per-client limit.** Each address may start 2 new cells a minute, 3 an hour and 10 a day (asking again for a cell already in the queue does not count). Past the limit the days come with `unavailable` and `retryAt`, not with an error.
- **Stand-in from NASA POWER.** While a cell's ERA5 normals are missing, the answer carries normals from [NASA POWER](https://power.larc.nasa.gov/) (keyless, MERRA-2 reanalysis): `source: "power"`, a coarser ½° × ⅝° cell, and `pending: true` while the ERA5 cell is being prepared (the answer is then not cached). All 30 years of a cell come in one request of about 2 seconds, fetched once and stored for good in the same table. NASA asks for one request per cell, so at most 60 new cells an hour are fetched, two at a time, and each takes one from the client's new-places limit; a cell whose data lacks too much is not asked for again for a day. POWER gives snowfall as water, converted at 7 cm of snow per 10 mm (an estimate); its snowfall is land-only, so over the sea a day's precipitation counts as snow when the mean temperature is below freezing. If POWER fails, the answer says `preparing` or `unavailable` as above. Data: NASA Langley Research Center (LaRC) POWER Project, funded through the NASA Earth Science Division.
- **Archive.** For the cells of the map's 21 cities the table `climate_years` keeps a summary of every full year from 1940: the mean temperature, the warmest, the coldest and the wettest day with their dates, and the precipitation of the year. `dist/climate-fill.js` adds the missing years at night, five years a call (about 52 each, four variables) and 2,800 calls a night at most, about three cities; each call is saved at once, so a run that ends early goes on from there. A past year counts from 10 January, when ERA5 has its last days, and a year with more than five days without a value, or without its last day, is not summed up but asked for again the next night.
- **Archive routes.** `/api/climate/archive` lists the map's cities and whether each has every year, `/api/climate/archive/:id` has one: its years, the trend and the records, or `pending` with how many years are there. Both only read the table, so nobody waits for the source, and they need no quota. The trend is the least-squares slope of the yearly means, in °C a decade, next to the mean of the last ten years and that of 1961–1990, WMO's reference period for the change of the climate. In January a city keeps its archive up to the year before until the night adds the new one.
- **Nightly fill.** With what the archive leaves of those 2,800 calls, `dist/climate-fill.js` prepares the ERA5 cells of places in Poland, the cell of the most populous place first (populations from GeoNames, in `geo_places`), skipping cells already done. A run takes 5 cells, half of a day's 4,000, and waits out a full hour instead of stopping. Cron runs it once a night with `ensure-api.sh climate-fill`, which writes its one line (`climate-fill: archive 21 of 21 cells, 0 years added; prepared 5 cells, 723 left`) to the API log. Without populations (a failed import) it skips the night; a second failed cell ends the run. Poland has about 730 cells: the largest cities are done within a month, the whole country in about five. By hand, locally: `ddev exec "cd apps/api && node dist/climate-fill.js --archive-calls 0 --cells 1"`. On the server a second run on the same day would take most of what the night left to visitors: give it `--archive-calls 0`.

## Accounts

An account is optional: it keeps the places, units, theme and dashboard of someone who wants them on several devices. [Better Auth](https://better-auth.com) handles sessions, on our own tables.

- **Off without settings.** Accounts need `APP_ORIGIN` and `AUTH_SECRET` (see `apps/api/.env.example`). Without them, or with a wrong value, the weather works as before, `GET /api/account` and signing out answer 503, `GET /api/account/options` answers 200 with every way to sign in `false`, and `/api/status` shows `accounts: "off"` or `"misconfigured"`; the log names the variable, never its value.
- **401 and 503 differ on purpose.** Only `not_signed_in` tells the front end that no one is signed in. When the database is down the answer is `accounts_unavailable`, so an outage never signs anyone out. Signing out answers 204 only once the row is gone; otherwise it is a 503 too, and the cookie stays.
- **Session.** A random token in a cookie, 30 days, renewed at most once a day; the row in the database is what counts, so signing out works at once. The cookie is `HttpOnly`, `Secure`, `SameSite=Lax` and named `__Host-…`: the parent domain is shared with strangers, and browsers refuse such a cookie from any other host. The API hands Better Auth only cookies with exactly such a name (`ownCookies`): Better Auth trims names, so one with a no-break space in front, which browsers do take from other hosts, would count as ours.
- **Requests from other sites.** Anything that changes something needs `Sec-Fetch-Site: same-origin`, or our own `Origin` in browsers without that header. `same-site` is refused, for the same reason.
- **Devices.** A session keeps the name of its browser and system, like "Chrome, Windows", made in `http/device.ts` from a fixed list of names: no version, model or address. The `User-Agent` itself is neither stored nor passed to Better Auth. A session from before 2.6.0 gets the name when it is next renewed, and until then `device` is `null`. `lastUsedAt` is the last renewal, so it can be a day behind. The answers hold ids of sessions, never their tokens.
- **Google and GitHub.** Each needs its own credentials ([how to get them](sign-in-providers.md)); without them `GET /api/account/options` says `false` and starting a sign-in is a 503. The start is a `POST` from our own page and answers with the address to open; an encrypted cookie, valid for 10 minutes, ties the way back to the same browser, and PKCE ties the code to the request. The first visit opens an account.
- **The way back ends on a page of ours**, not on JSON (but for the request limit, and while accounts or that provider are off): `/{lang}/account/`, or, when something went wrong, the page the person started from with one of our own codes in `?error=` (`SIGN_IN_ERRORS` in `packages/shared`). After 15 seconds it is always the sign-in page with `failed`, for a link too, and nothing is written any more. What the provider or the address says is never shown.
- **Only confirmed addresses.** Without an address, or with one the provider has not confirmed, nothing is written. A registration with a password that still waits for that address to be confirmed is removed when its owner signs in or links a provider with it, so nobody can prepare a password for someone else's account.
- **No joining by itself.** An address that already has an account is `email_taken`: the person signs in the way they did before and links the other provider in the settings. Linking needs a fresh sign-in, a live session until the end and the same address there. The last way to sign in that works now cannot be removed, also by two requests at once.
- **Password.** At least 10 characters and not one that is easy to guess, stored as a scrypt hash ([which ones, and how](security.md#passwords)). Each hash takes 16 MB and about a quarter of a second, so at most two run at once, 24 wait, and past that the answer is a 503. Signing in with a password needs mail (`MAIL_URL` and `MAIL_FROM`); without it `GET /api/account/options` says `password: false`.
- **An unconfirmed account is only a sign-up that waits.** It never gets a session, it is deleted after 7 days, and a newer sign-up with the same address replaces it, with the link of the older one. Confirming takes the link and the password: whoever signs up with someone else's address does not get the link, and the owner of the address, who does, does not know that password. The way out is a link for a new password, which confirms the address too, and replaces the name with the part of the address before `@`: a stranger may have typed it.
- **No answer tells whether an address has an account.** Signing up and asking for a new password answer 204 either way, no sooner than after 800 ms, which is more than either takes (an error, like a limit that is used up, may come sooner, whatever the address); the mail says the rest (for a taken address: “you already have an account”). A wrong password, an unknown address and an address that still waits to be confirmed give the same 403, no sooner than after 800 ms too: a hash from before release 2.4.1 takes another time to check. No new link goes out by itself then: every limit it counted in would tell others something. Signing up once more brings one, and so does asking for a new password.
- **One way to change a password.** A link by mail, valid for an hour and once, also for the first password of an account opened with Google or GitHub. It ends every session and every other link, and a mail tells the owner. The table keeps a hash of the token, so a copy of the database opens nothing.
- **Limits on guessing.** From one client 5 passwords a minute and 30 an hour, new passwords checked for leaks 10 a minute and 30 an hour, 5 sign-ups and 5 links an hour, 10 of each a day; for one address 100 wrong passwords an hour from everyone together. A stranger can use up the last one to lock someone out until the hour ends; a new password unlocks it at once. They can also use up the day’s links for a new password, but every one of these goes to the owner and works for an hour.
- **Limits on mail.** To one address 3 an hour and 5 a day, separately for sign-ups and for new passwords; to everyone 100 a day, 40 of them only for new passwords. They are counted in the database, under an HMAC of the address, for 24 hours; `name+tag@…` counts as `name@…`, and dots in a Gmail address do not count. An address that got its share changes no answer; the limit of everyone is a 503 `mail_limited` for any address, and `mail` in `GET /api/account/options` says `limited`, which can mean sign-ups only. Someone who keeps the mail of the day right at its limit could tell from the next answer whether a mail was counted; that takes several clients and stops sign-ups for everyone, so it is accepted. After a sign-up whose mail could not be sent it says `failing` for an hour; other mails go only to accounts, so a change would tell that there is one.
- **Photo.** Copied once per sign-in, 96 pixels wide, from the image hosts of Google and GitHub only: no redirects, 3 seconds, 100 KB at most, and the type read from the first bytes. Pages load it from us, so neither provider learns who opens them. The first provider with a photo keeps the place; removing it removes the photo. A photo that cannot be copied never stops a sign-in.
- **Places, settings and dashboard.** `GET /api/account/data` answers with `{ accountId, version, places, settings, dashboard, saves }`: at most 20 places, and at most 12 tiles (`{ kind, size, place }`) in their order, `null` before there is a dashboard. `PUT` takes the first five and a new `saveId`; without `dashboard` the saved one stays, because a page opened before release 2.5.0 does not send it. A save names the version it changes and goes through only over that one; the check and the write are one statement. The second of two devices gets a 409 `version_conflict` with what the first one saved in `current`, joins the two (for places and settings with `mergePlaces` and `mergeSettings` in `packages/shared`) and sends again. When an answer gets lost, `saves` tells the device whether its save went through: it holds the ids of the last 20, whoever saved since. A save for another account than the one signed in is a 409 `account_mismatch`: a tab left open by someone else writes nothing.
- **Whose account.** Every request that changes the account itself (deleting it, adding or removing a way to sign in, signing out one device or all, notifications) names the account its page shows; when someone else has signed in to the same browser meanwhile, it is a 409 `account_mismatch` too.
- **Export and deletion.** `GET /api/account/export` is a JSON file with the profile, the photo, the ways to sign in, the sessions, the devices with notifications, the places, the settings and the dashboard; never the password hash, a session token, or the address and keys for notifications. `DELETE /api/account?accountId=…` needs a sign-in from the last 10 minutes (else a 403 `session_not_fresh`) and removes every row of the person at once; a test searches all tables for what is left.
- **Notifications.** A trial for now: a device can turn them on and send itself a test. They are [Web Push](https://www.rfc-editor.org/rfc/rfc8030), encrypted for one browser ([RFC 8291](https://www.rfc-editor.org/rfc/rfc8291)) and signed with our keys ([RFC 8292](https://www.rfc-editor.org/rfc/rfc8292)) by `web-push`; without `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` they are off and the page does not offer them. The address belongs to a session and goes with it, however the session ends. We send only to the push services of Google, Mozilla, Apple and Microsoft (`push-services.ts`): the address comes from the browser, so without that list anyone could have our server call any other. The message is [declarative](https://www.w3.org/TR/push-api/#declarative-push-message), so Safari can show it without the service worker. The test waits 10 seconds before it goes, so that there is time to close the app, and goes out also when the page is gone; 5 a minute and 30 an hour for an account, and at most 10 waiting at once for everyone.
- **Only written-out routes.** Better Auth brings about thirty routes. None is mounted; our controllers call the library, and a test checks that no route of its own answers. Its router would also check where a request comes from, so a second test sends every changing route of ours a request without `Origin` and expects a 403.
- **What is stored.** Name, e-mail, the photo, the id at Google or GitHub, a password hash (scrypt), the sessions, and an HMAC of each address a mail went to, which counts for 24 hours and goes with the next hourly clean-up. With a session goes the name of its device (see above) and, when notifications are on, the address and keys of its browser, the language and the date. The tables have no columns for the client's address, the `User-Agent` or the tokens of Google and GitHub, so these cannot be kept even by mistake.
