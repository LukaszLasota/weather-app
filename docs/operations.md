# Operations

Logs, live counters and how the setup would grow. Back to the [README](../README.md).

## Observability

- **Logs.** The API logs one JSON object per line to `logs/api.log` on the server. Each request adds a line once it ends:

  ```json
  {"level":"log","pid":13849,"timestamp":1797540111937,"context":"Request",
   "message":{"requestId":"79157413-…","method":"GET","route":"/api/forecast","status":200,"durationMs":28.2,"cache":"stale"}}
  ```

  - `route` is the matched route pattern, never the URL: query strings can hold a typed city.
  - The client's address is never logged.
  - `cache` is the worst outcome of the cache entries the response used.
  - `aborted: true` with `status: null` means the client left before the answer.
  - Other lines logged while a request is served, such as a warning that Open-Meteo did not answer, carry the same `requestId` at the top level.
  - The watchdog writes its own plain-text `[ensure-api]` lines to the same file, so filter before piping to `jq`, for example with `grep '^{' logs/api.log | jq …`.
- **`X-Request-Id`.** Every response carries this header with that `requestId`.
- **`GET /api/status`.** It shows counters kept in memory since the process started:
  - `version`, `uptimeSeconds` and `memoryRssMb`;
  - `accounts` and `notifications`: `on`, `off` or `misconfigured` (the log says which variable);
  - per kind of cache entry (`current`, `forecast`, `search`, `place`, `warnings`, `rivers`, `air`, `airStations`), how many requests were served `hit`, `stale` or `miss` (loaded from the source, an unknown place included), `refused` (by the budget, a 429, the new-places limit or the map's limit) or `error` (the source or the database failed); one request for the map cities counts as 21 of `forecast`, and one for the warnings as two;
  - `upstream`: calls to Open-Meteo, the ones that failed, and the ones the budget stopped before they went out;
  - the budget `used` and its `limit` in each window, and `blockedUntil` after a 429.

  `budget` and `blockedUntil` are `null` when the database does not answer.

## Notifications

They are on with a pair of keys in `shared/.env`, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, and accounts switched on. To switch them off, remove both and restart the API. The account page then hides its card; what people turned on stays in the database until they sign out there or turn it off (the API also still takes `POST /api/account/push/off`). New keys end what was turned on with the old ones: the account page then offers to turn them on again. Run `DELETE FROM push_targets;` together with the change, or the push services refuse each message to an old address and it is tried again every 5 minutes.

An address that a push service no longer knows (404 or 410) is deleted without a line in the log, and the page offers to turn notifications on again. When a message is not taken for another reason, the log names the service, the HTTP status and, from Apple, one word like `BadJwtToken`. It never holds the address of a browser.

The warnings of IMGW are looked at every 5 minutes. When some did not go out, one line says how many and why (`Could not send 3 notification(s), will try again: …`), and they are tried again 5 minutes later, as long as the warning lasts. The weather of tomorrow is looked at from 18:00 to 22:00 in Poland, with the same line; `Tomorrow without 1 of 12 forecast(s): …` names what the source or the budget did not give; those places are asked for again 5 minutes later, for whoever has not had the evening's message.

## Restoring a backup of the database

Only `users`, `user_avatars`, `auth_accounts`, `sessions` and `account_data` hold something that cannot be fetched again. After a restore, end every session before the API starts:

```sql
DELETE FROM sessions;
```

Otherwise sessions that people have ended since the backup would work again, and a browser would join its newer list with an older one as if the difference were deletions. The devices with notifications go with their sessions. With the sessions gone, everyone signs in again and starts from what the account holds. Accounts deleted since the backup come back, too, and so do removed ways to sign in. If the old database can still be read, compare the two first: rows of `users` and `auth_accounts` that only the backup has were removed by their owners, unless the damage took them, so delete them after the restore. If it cannot be read, ask people to check the ways to sign in on their account page.

## Scaling

The setup fits one process on shared hosting. The next steps, roughly in order, and when each one pays off:

1. **A CDN in front of the API.** Fresh responses already say how long they stay fresh (`public, max-age`, `ETag`), so a CDN could serve repeated forecasts without reaching Node. Stale responses (`no-cache`) and errors (`no-store`) would still reach it. Three things have to change with it:
   - The grid rounding happens inside the API, while a CDN keys on the URL. The front end should send coordinates already rounded to 0.1°, or the CDN should normalise the key.
   - Behind a CDN the last `X-Forwarded-For` value is the CDN's edge, so the per-client limits need the CDN's client-address header instead.
   - CDN hits never reach the logs or `/api/status`.

   Worth it as soon as traffic grows past what one process answers comfortably; the load test below handled about 770 cached forecasts a second.
2. **Several instances, and Redis.** The cache and the budget counters already live in the database, so several instances share them. Redis, as a second implementation of the `CacheStore` interface (`get`, `set`, `deleteExpired`), would only make the cache faster. What each process keeps in memory is the real work:
   - single-flight loads and the 60 s refresh backoff;
   - the throttler, the new-places, search and map quotas, and the limit of calls to Open-Meteo at once, whose limits multiply by the number of instances;
   - the call costs and 429 blocks the client could not write to the database yet;
   - the `/api/status` counters;
   - the hourly collection of river levels and air quality stations, which every instance would do: more calls to the sources, and of the stations each would serve its own last collection, while the one stored last wins after a restart.

   The gap between checking and spending the budget also grows with instances. Moving these to Redis, or to the database with locks, pays off at the second instance, not before.
3. **Refreshing from a queue.** Today a forecast refreshes only when someone asks for it. A cron-driven queue (a database table) can refresh popular places before they expire, so users never see stale data. Worth it once a few hundred places make up most of the traffic.
4. **Fetching the models ourselves.** Open-Meteo is built on open model data (for example ICON and GFS in GRIB format). Downloading and serving that data ourselves removes the call limits, but needs storage, CPU and upkeep far beyond shared hosting. It makes sense only if the free tier or its terms stop being enough.

Memory on one process, measured locally with the production flags (`--max-old-space-size=128 --max-semi-space-size=2`) and autocannon: 20 connections for 60 s on a cached forecast, a new `X-Forwarded-For` on every request (about 46,000 requests at 770 a second, p99 50 ms). RSS peaked at 187 MB, and at 190 MB in a second minute. After both it stayed near 187 MB: a plateau, not a leak. The watchdog restarts the API above 256 MB. The relay in front of it (see [Deployment](deployment.md#overview)) takes another 55 MB or so.
