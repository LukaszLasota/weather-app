# Security

What protects the site and its accounts, checked against [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/) (chapters 3, 6 and 7) on 2026-12-25. How accounts work is in [API](api.md#accounts), the way from the web server to the API in [Deployment](deployment.md#overview).

## Headers

`scripts/deploy/htaccess` sends them with every page, `htaccess-api` and `htaccess-storybook` put their own policy in place of the first one. After each deploy `smoke.sh` checks the policies, and not every other header.

- **`Content-Security-Policy`.** A page runs only scripts from our own address and the few written into it, which are named by their hashes. Those change with every build, so `pack.sh` computes them from the finished pages (`inline-scripts.mjs`). The map's background (`tiles.openfreemap.org`) is the only other site a page can reach, and no site can frame ours. The end-to-end tests run under the same policy and fail when a page breaks it (`e2e/tests/test.ts`).
- **The API** allows nothing but what Swagger UI at `/api/docs` needs. **Storybook** needs inline and compiled scripts (`unsafe-inline`, `unsafe-eval`), so its policy only keeps other sites out. It is on the same address as the accounts, takes no data from anyone and has no way to send a form.
- **The rest:** `Strict-Transport-Security` for a year, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (only the location, for "My location"), `Cross-Origin-Opener-Policy`, and `X-Frame-Options` for browsers without `frame-ancestors`.

## Passwords

- **10 to 128 characters of any kind.** The first ones a stranger would try are refused (`weak-passwords.ts`): the 10,000 most common of that length ([where they come from](../apps/api/data/README.md)), fewer than 4 different characters, and those with fewer than 8 characters left without `weatherhub`, `weather`, `pogoda`, the person's own name and address, and the words of these.
- **Stored as scrypt** with settings of the OWASP Password Storage Cheat Sheet (N=2^14, r=8, p=5) and salt of its own. The settings are kept with each hash: one made with others still works, and is made anew at the next sign-in. Releases before 2.4.1 cannot read these hashes: after going back to one, people who sign in with a password need a new one.
- **Limits on guessing**, on mails and on requests are in [API](api.md#accounts). They are kept in memory, so a restart clears them; those on mails are in the database.
- **A new password** needs the link from a mail, signs out every device, and a mail tells the owner that it was set. That mail is sent once: when it fails, the log says so and the new password stays.

## Sessions

- A session ends 30 days after the last visit (it is extended once a day at most), on signing out, on "sign out everywhere", with a new password and with the account. Any number can be open at once.
- Deleting the account and changing the ways to sign in need a sign-in from the last 10 minutes.
- To end every session at once: `DELETE FROM sessions;`.

## Known gaps

Chosen for a site that keeps a name, an address and a list of places, and nothing worth money:

- No second factor and no passkeys. Whoever wants one signs in with Google or GitHub, which have them.
- Passwords are not compared with a full list of leaked ones, which would take another service.
- No list of open sessions to end one by one, only "sign out everywhere" (the export of the account has their dates), and no longest time a session in use can last.
- The minimum is 10 characters; ASVS strongly recommends 15.
- `Strict-Transport-Security` has no `includeSubDomains` or preload: the parent domain is not ours.
- Violations of the policy are not reported anywhere.
