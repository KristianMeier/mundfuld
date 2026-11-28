# Google and Apple login – setup

"Fortsæt med Google" and "Fortsæt med Apple" are built but dormant: the server registers a
provider only when all its environment variables are set, and the web and the app hide a button
until its keys exist. This file is the checklist for turning them on.

> **Never paste a secret into a chat, an issue, a commit or a screenshot** – not the Google
> client secret, not the Apple `.p8` key. Type them straight into Vercel / EAS. Client IDs,
> the Key ID and the Team ID are not secret, but there is no reason to post them either.

How it works (for reference):

- **Web:** the button posts to `POST /api/auth/sign-in/social` (Better Auth), the browser goes to
  Google/Apple, and they send the user back to `https://www.mundfuld.app/api/auth/callback/<provider>`.
  The server sets the session cookie and redirects to `/` (errors: `/login?error=…`).
- **App:** the native sheet (Google Sign-In / Sign in with Apple) returns an ID token, which the
  app sends to the same endpoint (`idToken`). No browser, no redirect URL.
- **Consent:** a user created through Google/Apple has not seen the sign-up form, so the web
  (`/samtykke`) and the app show the consent + 18+ screen first. Until they accept, the API answers
  `403 CONSENT_REQUIRED`.
- **Existing accounts:** a Google/Apple login with the same email as an email + password account
  is NOT linked: the login fails with "Der findes allerede en konto med den email" (Mundfuld never verifies emails, so automatic linking would allow account takeover). Demo users are never linked either.

## 1. Google Cloud Console

Use one Google Cloud project for everything (e.g. "Mundfuld").

1. https://console.cloud.google.com → create/select the project.
2. **Google Auth Platform → Branding** (the OAuth consent screen):
   - App name `Mundfuld.app`, support email = your Gmail.
   - App domain: home page `https://www.mundfuld.app`, privacy policy
     `https://www.mundfuld.app/privatliv`.
   - Authorized domains: `mundfuld.app`.
   - **Audience:** External → **Publish app** ("In production"). The scopes we use (`openid`,
     `email`, `profile`) need no Google verification.
3. **Clients → Create client → Web application** ("Mundfuld web"):
   - Authorized JavaScript origins: `https://www.mundfuld.app`
   - Authorized redirect URIs: `https://www.mundfuld.app/api/auth/callback/google`
   - (Optional, for local testing: origin `http://localhost:4200` and redirect
     `http://localhost:4200/api/auth/callback/google` – only if `APP_URL` in your `.env` is
     `http://localhost:4200`.)
   - Save. Copy the **Client ID** (→ `GOOGLE_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`)
     and the **Client secret** (→ `GOOGLE_CLIENT_SECRET`, server only).
4. **Create client → iOS** ("Mundfuld iOS"): Bundle ID `app.mundfuld`, Team ID from Apple (see
   2.1). Copy the **Client ID** (`…apps.googleusercontent.com`) → `GOOGLE_IOS_CLIENT_ID` (server)
   and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (app). The app derives the iOS URL scheme from it.
5. **Create client → Android** ("Mundfuld Android"): package name `app.mundfuld` and the
   **SHA-1 certificate fingerprint** of the key that signs the app:
   - In `apps/mobile` run `npx.cmd eas-cli@latest credentials -p android`, choose the build
     profile (e.g. `production`), then "Keystore: Manage everything needed to build your
     project" → the screen shows the keystore's **SHA1 Fingerprint**. Copy it.
   - When the app is on Google Play with Play App Signing, Google re-signs it with its own key:
     Play Console → the app → Test and release → **App integrity** → App signing key certificate
     → SHA-1. Create a **second Android client** with that SHA-1 (same package name), or Google
     login fails in the Play Store build with error 10 / `DEVELOPER_ERROR`.
   - Copy the Client ID → `GOOGLE_ANDROID_CLIENT_ID` (server; optional, only an extra accepted
     token audience). The app itself never needs the Android client ID – on Android, Google
     issues the ID token for the **web** client ID.

## 2. Apple Developer (Sign in with Apple)

https://developer.apple.com/account → Certificates, Identifiers & Profiles.

1. **Team ID:** top right under your name, or Membership details (10 characters) →
   `APPLE_TEAM_ID`.
2. **App ID `app.mundfuld`:** Identifiers → `app.mundfuld` → Capabilities → tick
   **Sign in with Apple** → "Enable as a primary App ID" → Save. (EAS can also switch the
   capability on during an iOS build once `EXPO_PUBLIC_APPLE_SIGN_IN=true`.)
3. **Services ID (web login):** Identifiers → + → **Services IDs** → description
   "Mundfuld web", identifier e.g. `app.mundfuld.web` → Continue → Register. Open it again →
   tick **Sign in with Apple** → Configure:
   - Primary App ID: `app.mundfuld`
   - Domains and subdomains: `www.mundfuld.app`
   - Return URLs: `https://www.mundfuld.app/api/auth/callback/apple`
   - Next → Done → Continue → Save. The identifier (`app.mundfuld.web`) → `APPLE_SERVICE_ID`.
   - If Apple asks you to verify the domain, do it before testing (it has not been required for
     Sign in with Apple recently).
4. **Key:** Keys → + → name "Mundfuld Sign in with Apple" → tick **Sign in with Apple** →
   Configure → Primary App ID `app.mundfuld` → Save → Continue → Register → **Download** the
   `AuthKey_XXXXXXXXXX.p8` file (only possible once; keep it in your password manager, never in
   the repo). The **Key ID** (10 characters) → `APPLE_KEY_ID`. The whole file content, including
   the `-----BEGIN PRIVATE KEY-----` and `-----END PRIVATE KEY-----` lines → `APPLE_PRIVATE_KEY`.

The server turns the key into Apple's "client secret" (an ES256 JWT, valid 180 days) every time
it starts, so nothing needs renewing as long as the key exists. If you revoke the key, create a
new one and replace `APPLE_KEY_ID` + `APPLE_PRIVATE_KEY`.

Apple's private relay addresses (`…@privaterelay.appleid.com`) work as they are; Mundfuld sends no
email, so no email source needs registering.

## 3. Vercel (server)

Project `mundfuld` → Settings → Environment Variables. Add each for **Production** and
**Preview**, and tick **Sensitive** for the secret ones:

| Name                       | Value                                           | Sensitive     |
| -------------------------- | ----------------------------------------------- | ------------- |
| `GOOGLE_CLIENT_ID`         | web client ID                                   | no (but fine) |
| `GOOGLE_CLIENT_SECRET`     | web client secret                               | **yes**       |
| `GOOGLE_IOS_CLIENT_ID`     | iOS client ID                                   | no            |
| `GOOGLE_ANDROID_CLIENT_ID` | Android client ID (optional)                    | no            |
| `APPLE_SERVICE_ID`         | e.g. `app.mundfuld.web`                         | no            |
| `APPLE_TEAM_ID`            | Team ID                                         | no            |
| `APPLE_KEY_ID`             | Key ID                                          | no            |
| `APPLE_PRIVATE_KEY`        | full `.p8` content (paste with its line breaks) | **yes**       |

Google is on when `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` are set; Apple when all four
`APPLE_*` are set. Redeploy (push to `main`, or "Redeploy" in Vercel) after adding them, then
check:

- `vercel.cmd env ls production` lists the names (never the values).
- https://www.mundfuld.app/api/auth-providers → `{"google":true,"apple":true}`.

Preview deployments run on other hosts, so the **web** redirect flow only works on
www.mundfuld.app (Google/Apple only accept the registered redirect URLs). The app's ID-token
login works against any deployment.

## 4. EAS / the app (`apps/mobile`)

These are public client IDs (they are in every app binary) – the secrets stay in Vercel.

| Name                               | Value                                              |
| ---------------------------------- | -------------------------------------------------- |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | the **web** client ID (same as `GOOGLE_CLIENT_ID`) |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | the iOS client ID                                  |
| `EXPO_PUBLIC_APPLE_SIGN_IN`        | `true`                                             |

- EAS: expo.dev → project `@kristianmeier/mundfuld` → Environment variables → add them for the
  `development`, `preview` and `production` environments with visibility **Plain text** (they
  are public, so "Secret" buys nothing). Or add them to the `env` block
  of each build profile in `eas.json`.
- Local: put them in `apps/mobile/.env.local` (git-ignored).
- They are read at **build** time: `app.config.ts` only adds the Google Sign-In config plugin
  (with the URL scheme from the iOS client ID) and the Sign in with Apple entitlement when they
  are set, so a new EAS build is needed after setting them. Google Sign-In does not work in
  Expo Go (the app shows a Danish message), and in Expo Go Apple issues the token for Expo
  Go's bundle id, which the server rejects – test both in a development or TestFlight build.
- Apple's button is shown only on iOS. On iOS, Google is shown only together with Apple
  (App Store guideline 4.8).

## 5. Test

1. Web: www.mundfuld.app/login → "Fortsæt med Google" → choose an account → `/samtykke` (new
   user) → tick both → the diary/onboarding. Repeat with Apple.
2. Sign in with Google using the same email as an existing email + password account → you land
   in that account (no consent screen).
3. App (TestFlight / APK): login → "Fortsæt med Apple" (iPhone) / "Fortsæt med Google" →
   consent screen → diary.
4. Settings → "Slet konto" works for a Google/Apple user too.
