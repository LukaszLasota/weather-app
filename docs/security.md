# Security

What protects the site and its accounts, checked against [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/) (chapters 3, 6 and 7) on 2026-12-25. How accounts work is in [API](api.md#accounts), the way from the web server to the API in [Deployment](deployment.md#overview).

## Headers

`scripts/deploy/htaccess` sends them with every page, `htaccess-api` and `htaccess-storybook` put their own policy in place of the first one. After each deploy `smoke.sh` checks the policies, and not every other header.

- **`Content-Security-Policy`.** A page runs only scripts from our own address and the few written into it, which are named by their hashes. Those change with every build, so `pack.sh` computes them from the finished pages (`inline-scripts.mjs`). The map's background (`tiles.openfreemap.org`) is the only other site a page can reach, and no site can frame ours. The end-to-end tests run under the same policy and fail when a page breaks it (`e2e/tests/test.ts`).
- **The API** allows nothing but what Swagger UI at `/api/docs` needs. **Storybook** needs inline and compiled scripts (`unsafe-inline`, `unsafe-eval`), so its policy only keeps other sites out. It is on the same address as the accounts, takes no data from anyone and has no way to send a form.
- **The service worker** (`/sw.js`) is our own file under the same policy. It keeps the files of the site and the answers about places that anyone may ask for, by a list of addresses (`utils/kept.ts`); nothing about an account is on it, and signing in goes past it. The answers tell which places someone looks at, so signing out, or finding out that the session has ended, deletes them.
- **The rest:** `Strict-Transport-Security` for a year, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (only the location, for "My location"), `Cross-Origin-Opener-Policy`, and `X-Frame-Options` for browsers without `frame-ancestors`.

## Passwords

- **10 to 128 characters of any kind.** The first ones a stranger would try are refused (`weak-passwords.ts`): the 10,000 most common of that length ([where they come from](../apps/api/data/README.md)), fewer than 4 different characters, and those with fewer than 8 characters left without `weatherhub`, `weather`, `pogoda`, the person's own name and address, and the words of these.
- **Leaked ones are refused too** (`leaked-passwords.ts`). Our server asks [Have I Been Pwned](https://haveibeenpwned.com/API/v3#PwnedPasswords) for every hash that begins with the same 5 of 40 characters and looks for the right one itself, so neither the password nor its whole hash leaves the server. When there is no good answer within 2 seconds, the password passes and the log says so: a sign-up must not depend on another service. One client can make us ask 10 times a minute and 30 an hour.
- **Stored as scrypt** with settings of the OWASP Password Storage Cheat Sheet (N=2^14, r=8, p=5) and salt of its own. The settings are kept with each hash: one made with others still works, and is made anew at the next sign-in. Releases before 2.4.1 cannot read these hashes: after going back to one, people who sign in with a password need a new one.
- **Limits on guessing**, on mails and on requests are in [API](api.md#accounts). They are kept in memory, so a restart clears them; those on mails are in the database.
- **A new password** needs the link from a mail, signs out every device, and a mail tells the owner that it was set. That mail is sent once: when it fails, the log says so and the new password stays.

## Sessions

- A session ends 30 days after the last visit (it is extended once a day at most), on signing out, on "sign out everywhere", with a new password and with the account. Any number can be open at once. One that ran out while its device gets notifications stays in the database for them alone; nobody is signed in with it.
- The account page lists the devices that are signed in, by the general name of the browser and system, and signs out any of them at once. We keep no more of a device than that name: no version, model or IP address.
- Deleting the account and changing the ways to sign in need a sign-in from the last 10 minutes.
- To end every session at once: `DELETE FROM sessions;`.

## Notifications

- **Only to push services we know** (`push-services.ts`): the browser says where to send, so the address is checked against a list of hosts when it is saved and again before each message; redirects are not followed.
- **Encrypted for one browser.** Google, Mozilla, Apple or Microsoft pass a message on and see when it was sent and to which device, but not what it says.
- **They end with a sign-out**, on the device or from another one, with a new password and with the account, and are sent only to the device that turned them on. A long absence alone does not end them; the list of devices shows such a device, with a button to turn them off. When someone else signs in to that browser, they end there: the page tells the API, tries three times when it does not answer, and again at each visit.
- **A new address for the old one.** A browser that changes its address by itself tells us without a sign-in, naming the one before. Who does not know that address, which only the browser, its push service and we do, changes nothing and learns nothing. Who can open that browser's profile can read it, and so take the notifications over: on a shared computer, sign out.
- **What they are about** is saved like everything else of an account: only for the signed-in person, checked against a schema, and refused when the page was opened for someone else.
- The private key is only in `shared/.env`. With it alone nobody can send: it takes the address and keys of a browser too, and these are in the database.

## Programs and floods

- **No captcha.** Limits, a mail to confirm and a trap do the work; a captcha would keep people out as well ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Bot_Management_and_Anti-Automation_Cheat_Sheet.html) calls it a last resort).
- **The trap** is a field in the forms for a new account and a new password that people neither see nor reach (`TrapField.vue`). A form that has anything in it gets the usual answer, and nothing else happens; the log says that a program was here.
- **Someone else's inbox** cannot be flooded through our forms: an address gets at most 3 mails an hour and 5 a day of each kind, and all addresses together 100 a day.
- **Requests** are limited to 60 a minute for each address. The pages are files, so they open also when the API is down or busy.
- **A flood of the whole server** is beyond this application: only the hosting company can stop it.

## Packages and the repository

- A new version of a package waits for a week, packages run no scripts when installed, and none comes from outside the npm registry (`pnpm-workspace.yaml`). CI installs exactly what the lockfile says and fails on a known serious hole (`pnpm audit`).
- GitHub Actions are pinned to commits. GitHub looks for keys in what is pushed, for known holes in the packages and for mistakes in the code (CodeQL), and takes [private reports](../.github/SECURITY.md).

## Known gaps

Chosen for a site that keeps a name, an address and a list of places, and nothing worth money:

- No second factor and no passkeys. Whoever wants one signs in with Google or GitHub, which have them.
- No longest time a session in use can last, and no mail about a sign-in on a new device. The list of devices is there to check.
- Ending the session on another device, or on all of them, needs no new sign-in, though ASVS asks for one (7.5.2): whoever sees a stranger's device should be able to act at once, and the most a thief of a session gains by it is signing the owner out.
- The minimum is 10 characters; ASVS strongly recommends 15.
- `Strict-Transport-Security` has no `includeSubDomains` or preload: the parent domain is not ours.
- Violations of the policy are not reported anywhere.
