# App Store – submission checklist

What the App Store needs for Mundfuld (the app is iOS-only), and what is already in the
app. The listing text is Danish (the app is Danish only); the rest of this file is English like the other docs.

## Already in the app

| Requirement                                                      | Where                                                                                                                   |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| In-app account deletion (Apple 5.1.1(v))                         | Indstillinger → "Slet konto" (`DELETE /api/me`)                                                                         |
| Privacy policy reachable in the app and before sign-up           | Indstillinger → "Privatliv"; sign-up links to https://www.mundfuld.app/privatliv                                        |
| Health disclaimer (Apple 1.4.1)                                  | Indstillinger: "Mundfuld er ikke medicinsk rådgivning …"                                                                |
| Purpose strings for camera, microphone, photos (5.1.1)           | `apps/mobile/app.json` (Danish: what it is used for, that it is sent for analysis, and that Mundfuld does not store it) |
| Privacy manifest (`PrivacyInfo.xcprivacy`, ITMS-91053)           | `app.json` → `ios.privacyManifests` (see "Privacy manifest" below)                                                      |
| Lock Screen widget hides numbers while locked                    | `privacySensitive()` on the kcal/protein texts in `src/widgets/today-widget.tsx`                                        |
| No tracking, no ads, no third-party analytics                    | – (App Tracking Transparency not needed)                                                                                |
| Export of own data                                               | Indstillinger → "Eksportér mine data"                                                                                   |
| App icon 1024 × 1024 without transparency, adaptive icon, splash | `apps/mobile/assets/` (from `docs/brand/mark.svg`)                                                                      |
| `ITSAppUsesNonExemptEncryption = false`                          | `app.json` → `ios.config.usesNonExemptEncryption`                                                                       |
| Native-only features (guideline 4.2)                             | App icon quick actions (`expo-quick-actions`), Home Screen + Lock Screen widget "I dag" (`expo-widgets`)                |

## Kristian has to do (accounts and store forms)

1. **Review accounts (the only review login).** App Review must be able to sign in with a real,
   permanent account. Create **two** normal accounts on www.mundfuld.app with addresses you
   control (e.g. `appreview1@…` and `appreview2@…`), log a few meals in both so the diary is not
   empty, turn on "Fælles aftensmad" (Indstillinger → Ekstra funktioner) in both and put them in **one household** (invite
   from account 1, accept from account 2), so the reviewer can try sharing a meal. Put account 1's
   email + password in App Store Connect → App Review Information, and account 2's in the notes.
   - **demo / demo is only a backup**, mentioned in the notes – never the main login. It creates a
     throw-away demo user that is deleted after 24 h, and Apple's guideline 2.1 says a demo mode
     instead of a real account needs prior approval from Apple. Demo users cannot join a
     household. In the app the demo is called "prøveadgang" ("Prøv uden konto") – guideline
     2.2 says demos do not belong on the App Store, so the UI never says "demo".
2. **App Privacy (App Store Connect → App Privacy), as reviewed 28 Nov 2026.** Everything below:
   _linked to the user_, _not used for tracking_, purpose **App Functionality** only. No data is
   sold, no ads, no analytics SDKs. Keep this in step with `ios.privacyManifests` in `app.json`.
   - **Contact Info:** Email Address; Name (first name).
   - **Health & Fitness:** Health (the food diary, calorie/protein targets); Fitness (activity
     summaries from .FIT files – date, sport, duration, kcal).
   - **User Content:** Photos or Videos, Audio Data (sent through our server to Anthropic /
     ElevenLabs for recognition; Mundfuld does not store them, but Apple counts data that leaves
     the device for a server as "collected", so declare them to be safe); Other User Content (the
     text you type or say, kept 30 days; saved meals, household shares).
   - **Identifiers:** User ID (the account id).
   - **Not collected:** location, contacts, browsing/search history (food searches are not
     stored), purchases, diagnostics, device ID, advertising data. **Tracking: none** – no ATT
     prompt.
3. **Age rating (new questionnaire, App Information → Age Ratings).** Answer truthfully: no
   violence, mature themes, gambling, user-generated content visible to strangers, web access
   etc. → "None". **Medical or Wellness → Health or Wellness Topics: Yes** (Apple's own examples
   include calorie tracking); Medical or Treatment Information: No. Then, because the app
   requires users to be 18+ (sign-up and the prøveadgang ask for it), set **Age Categories and Override →
   Override to Higher Age Rating → 18+**. The App Store then shows 18+ while the content
   descriptions still reflect the answers
   ([App Store Connect Help – Age ratings](https://developer.apple.com/help/app-store-connect/reference/age-ratings)).
4. **Category:** Health & Fitness (primary), Food & Drink (secondary).
5. **Screenshots:** 6.9" iPhone (1320 × 2868), light mode, from a TestFlight build with the
   review account. After the native redesign (DESIGN-APP.md) take, in this order:
   1. I dag – large title, the plate, meals as an inset-grouped list, the "Log mad" accessory
      above the Liquid Glass tab bar.
   2. Log mad sheet on "Tal" (segmented control at the top) while recording.
   3. Review ("Er det rigtigt?") with one "Er det rigtigt?" row and "Gem i dagbogen".
   4. A diary row's context menu (long press: Ret mængde, Flyt til…, Føj til favoritter, Slet).
   5. Historik – week chart with the dashed goal line.
   6. Stregkode – the full-screen scanner with a product found.
   7. Indstillinger – grouped list with switches (optional, or dark mode of screen 1).
6. **Support URL:** https://www.mundfuld.app/privatliv#kontakt (the "Kontakt" section with the
   contact email; the section has `id="kontakt"` and the router scrolls to it) ·
   **Privacy URL:** https://www.mundfuld.app/privatliv
7. **Google/Apple login (when turned on, `docs/social-login-setup.md`):**
   - Guideline 4.8: the iOS app offers Google only together with Sign in with Apple (enforced in
     `apps/mobile/src/lib/social.ts`). Apple's button is the system `AppleAuthenticationButton`.
   - App Privacy: the email (and name, if the user shares it) now also comes from
     Google or Apple; Apple's private relay address counts as the email address.
   - Sign in with Apple needs the capability on the App ID `app.mundfuld` (EAS sets it during the
     build when `EXPO_PUBLIC_APPLE_SIGN_IN=true`).
   - The review account (point 1) stays email + password; no Google/Apple account is needed.
   - **TODO before turning Apple login on: token revocation.** An app that offers Sign in with
     Apple must revoke the user's Apple tokens when the account is deleted
     ([Revoke tokens](https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens),
     required since 30 June 2022, guideline 5.1.1(v)). `DELETE /api/me` does not do that yet:
     it needs the Apple refresh token (from the authorization code at sign-in) stored per
     account and a `POST https://appleid.apple.com/auth/revoke` with the client secret before
     the user row is deleted. Server work – not built.
8. **App Review notes** (App Review Information → Notes, English). Fill in the two accounts:

   ```text
   Mundfuld is a Danish food diary. Sign in with the review account above
   (a second account in the same household: <appreview2 email> / <password>).

   How to test the main flow: tap "Log mad" (bottom of the screen) → "Skriv" →
   type "to rugbrød med leverpostej og en kop kaffe" → "Find maden". The app
   shows the recognised foods and amounts for review; tap "Gem i dagbogen".
   Voice ("Tal"), photo ("Foto") and barcode scanning work the same way.

   AI: the typed text, the photo and the voice recording are sent to our server
   and from there to Anthropic (Claude, food names and amounts) and ElevenLabs
   (speech-to-text). Mundfuld does not store photos or audio. Nutrition values
   never come from the AI – they come from the Danish food composition database
   (DTU) and Open Food Facts.

   Account deletion: Indstillinger → "Slet konto". Data export: Indstillinger →
   "Eksportér mine data". The app requires users to be 18+ and to consent to
   processing of health data at sign-up (Google/Apple users see the same
   consent screen before the app opens).

   Optional features (Indstillinger → Ekstra funktioner) can be switched on and
   off; "Fælles aftensmad" (household meal sharing) is already set up between
   the two review accounts. Widgets: long-press the Home Screen → add the
   "I dag" widget. App icon: long-press for quick actions.

   Backup only: "Prøv uden at oprette konto" on the login screen (or "demo" /
   "demo" in the login form) starts a temporary account with sample data
   (deleted after 24 h, after a consent dialog). Please use the review
   accounts above.
   ```

9. **ITMS-91053 (missing API declaration) check:** after the first TestFlight upload, look in
   the email from App Store Connect and in App Store Connect → TestFlight → the build. If Apple
   names a category or reason that is missing, add it to `ios.privacyManifests` in `app.json`
   (the widget's own manifest is derived from it in `widgetPrivacyManifest()` in
   `apps/mobile/app.config.ts`) and build again. Local check: `expo prebuild --platform ios
--no-install` in a scratch copy of `apps/mobile` (never in the repo) and look at
   `ios/Mundfuldapp/PrivacyInfo.xcprivacy` and `ios/ExpoWidgetsTarget/PrivacyInfo.xcprivacy`.
   Expo CLI skips iOS on Windows; on Windows it only runs with `process.platform` faked to
   `darwin` (a one-line `--require` preload), which is how it was checked on 28 Nov 2026.

## Widget: App ID, App Group and EAS credentials

The widget (`apps/mobile/src/widgets/today-widget.tsx`, plugin `expo-widgets` in `app.json`)
is a second iOS target, `ExpoWidgetsTarget`, with its own bundle id **`app.mundfuld.widget`**.
The app and the widget share the App Group **`group.app.mundfuld`** (entitlement
`com.apple.security.application-groups` on both targets). The plugin also writes the target
into `extra.eas.build.experimental.ios.appExtensions`, so EAS knows that it has to sign two
targets (check with `npx.cmd expo config --type introspect`).

What EAS does and does not do (checked 28 Nov 2026):

- EAS Build syncs capabilities on the App IDs and _can_ register App Groups – but "these
  assignments require Apple cookies authentication (running locally)", because the App Store
  Connect API does not support them
  ([iOS capabilities](https://docs.expo.dev/build-reference/ios-capabilities/)).
- With `appExtensions` in the config, EAS CLI generates and validates the credentials for the
  extension target ([App extensions](https://docs.expo.dev/build-reference/app-extensions/)) –
  in an interactive run, where it can log in to Apple.
- The TestFlight workflow (`apps/mobile/.eas/workflows/testflight.yml`) runs non-interactively
  with the stored ASC API key and stored credentials. It cannot register the App Group, and
  it has no provisioning profile for `app.mundfuld.widget` yet. **So a manual step is needed
  once** – the workflow will fail on signing until it is done.

**Status: DONE (28 Nov 2026).** Kristian ran the interactive build (option A); EAS registered
the App Group and the widget App ID and stored the profiles, and build 7 was submitted to
TestFlight. The TestFlight workflow runs non-interactively again. The steps below are kept for
reference (a new extension target or a new App Group needs the same once more).

What had to be done once, either:

A. **One interactive build** (simplest – EAS does the portal work): in `apps/mobile` run
`npx.cmd eas-cli@latest build -p ios --profile production`, log in with the Apple ID
(+ 2FA) when asked, and answer yes when EAS offers to create/update the credentials. EAS then
registers `group.app.mundfuld`, enables App Groups on `app.mundfuld`, creates the App ID
`app.mundfuld.widget` and new distribution provisioning profiles for both targets, and stores
them on EAS. After that the TestFlight workflow works non-interactively again. (The build can be
submitted, or just cancelled once the credentials step has finished.)

B. **Or by hand in the [Apple Developer portal](https://developer.apple.com/account/resources/identifiers/list)**,
then let EAS make the profiles:

1.  Identifiers → **+** → App Groups → description "Mundfuld", identifier `group.app.mundfuld`.
2.  Identifiers → `app.mundfuld` → enable **App Groups** → Configure → tick
    `group.app.mundfuld` → Save (Apple invalidates the old profile; that is expected).
3.  Identifiers → **+** → App IDs → App → description "Mundfuld widget", explicit bundle id
    `app.mundfuld.widget` → enable **App Groups** → Configure → tick `group.app.mundfuld` → Save.
4.  In `apps/mobile`: `npx.cmd eas-cli@latest credentials -p ios` → production → let it create
    new distribution provisioning profiles for `app.mundfuld` and `app.mundfuld.widget`
    (this also needs the Apple login once).

Nothing changes in App Store Connect: the widget ships inside the same app record (6840032327).
App Privacy does not change either – the widget only shows today's kcal/protein totals and
targets, which the app writes to the App Group on the phone; no food names, nothing leaves the
device. If the build ever fails on capability sync, `EXPO_NO_CAPABILITY_SYNC=1` turns it off.

**Test on a device** (TestFlight build): add the small and medium widget and the Lock Screen
widgets; log something → the ring updates; "Log mad" opens the voice tab; log out → "Log ind i
Mundfuld"; after midnight the numbers start from 0 without opening the app.

## Listing text (Danish)

**Navn:** Mundfuld – kalorier på dansk
**Undertitel (Apple, maks. 30 tegn):** Sig, hvad du spiste

**Beskrivelse:**

Mundfuld er en dansk madlog, hvor du bare fortæller, hvad du har spist.

• Tal: "to stykker rugbrød med leverpostej og en kop kaffe" – Mundfuld finder varerne og mængderne.
• Foto: tag et billede af tallerkenen, eventuelt med en kort kommentar.
• Stregkode: scan varer fra butikken (Open Food Facts).
• Skriv eller søg selv, når du vil være helt præcis.

Du ser altid varerne, før noget bliver gemt, og kan rette mængder og vælge en anden vare.
Næringsværdierne kommer fra Fødevaredatabanken (DTU Fødevareinstituttet) og Open Food Facts –
aldrig fra AI'en.

Sæt et valgfrit dagligt mål for kalorier og protein, se ugen i historikken, og gem måltider,
du spiser tit. Ingen reklamer, ingen sporing. Billeder og lyd gemmes ikke, og du kan eksportere
eller slette dine data når som helst.

Mundfuld er ikke medicinsk rådgivning.

**Søgeord (Apple, maks. 100 tegn):** kalorier,kaloritæller,madlog,kostdagbog,protein,næring,fødevarer,stregkode,dansk,kaloriedagbog,tale

("madplan" er fjernet: appen laver ingen madplaner, og søgeord skal beskrive appen, guideline 2.3.7.)
