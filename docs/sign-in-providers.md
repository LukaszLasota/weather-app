# Sign-in providers

How to get the credentials for signing in with Google and GitHub. Back to the [README](../README.md); how signing in works is in [API](api.md#accounts).

Each provider is switched on by its own pair of variables, next to `APP_ORIGIN` and `AUTH_SECRET` (see `apps/api/.env.example`). The secrets go straight into the server's `shared/.env`: never into the repository, a pull request, a chat or a log. The API reads them when it starts, so restart it afterwards; `GET /api/account/options` then says `true` for the provider, and `/api/status` shows `accounts: "on"`.

Below, `<origin>` is the value of `APP_ORIGIN`, for example `https://example.com`, without a slash at the end. The callback addresses must match to the letter.

## Google

In the [Google Cloud console](https://console.cloud.google.com/), with a project made for this:

1. Open **Google Auth Platform** and fill in the first form: the app's name, a support e-mail, audience **External**, a contact e-mail.
2. **Branding:** the home page `<origin>/en/` and, once it exists, the privacy policy. Leave the logo out: it would need verification.
3. **Data access:** add `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`, nothing more. All three are non-sensitive, so Google does not have to verify the app.
4. **Clients → Create client → Web application.** Authorized redirect URI: `<origin>/api/auth/callback/google`. No JavaScript origins. If Google asks for the domain first, add it under **Branding → Authorized domains**.
5. Copy the client ID and the secret now: Google shows the whole secret only once. They are `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. **Audience → Publish app**, so that anyone can sign in.

Google shows the app's name on its sign-in page only after verifying the brand, which needs a domain of one's own. Without that people see the domain instead; signing in works the same.

## GitHub

In [Settings → Developer settings → OAuth Apps](https://github.com/settings/developers) → **New OAuth App** (not a GitHub App):

1. Homepage URL: `<origin>/`.
2. Authorization callback URL: `<origin>/api/auth/callback/github`.
3. Leave **Enable Device Flow** off.
4. **Register application**, then **Generate a new client secret**. They are `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

## Changing or losing a secret

Make a new secret at the provider, put it into `shared/.env`, restart the API, then delete the old one. Nobody is signed out: sessions depend on `AUTH_SECRET` only.

## Locally

Make separate clients for `http://127.0.0.1:3100` or the DDEV address, never the ones of the live site. The tests need none: they answer in place of Google and GitHub.
