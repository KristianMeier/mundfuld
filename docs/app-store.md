# App Store – submission checklist

What the App Store needs for Mundfuld.app (the app is iOS-only), and what is already in the
app. The listing text is Danish (the app is Danish only); the rest of this file is English like the other docs.

## Already in the app

| Requirement | Where |
|---|---|
| In-app account deletion (Apple 5.1.1(v)) | Indstillinger → "Slet konto" (`DELETE /api/me`) |
| Privacy policy reachable in the app and before sign-up | Indstillinger → "Privatliv"; sign-up links to https://www.mundfuld.app/privatliv |
| Health disclaimer (Apple 1.4.1) | Indstillinger: "Mundfuld er ikke medicinsk rådgivning …" |
| Purpose strings for camera, microphone, photos | `apps/mobile/app.json` (Danish, say that nothing is stored) |
| No tracking, no ads, no third-party analytics | – (App Tracking Transparency not needed) |
| Export of own data | Indstillinger → "Eksportér mine data" |
| App icon 1024 × 1024 without transparency, adaptive icon, splash | `apps/mobile/assets/` (from `docs/brand/mark.svg`) |
| `ITSAppUsesNonExemptEncryption = false` | `app.json` → `ios.config.usesNonExemptEncryption` |
| Native-only features (guideline 4.2) | App icon quick actions (`expo-quick-actions`), Home Screen + Lock Screen widget "I dag" (`expo-widgets`) |

## Kristian has to do (accounts and store forms)

1. **Review account.** App Review must be able to sign in. Create a normal account on
   www.mundfuld.app (e.g. `appreview@…` – an address you control), log a few meals so the diary
   is not empty, and put the email + password in App Store Connect → App Review Information.
   Do not use the demo (it expires after 24 h).
2. **App Privacy:**
   - Collected and linked to the user: email address, name (first name), health & fitness
     (food diary), user content (text you type).
   - Processed but not stored: audio and photos (sent to ElevenLabs / Anthropic for recognition,
     deleted after the request).
   - Not used for tracking; no data sold; data encrypted in transit; user can request deletion.
3. **Age rating:** 17+ is not needed; answer "no" to all content questions → 4+. The app itself asks users to confirm they are 18+.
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
6. **Support URL:** https://www.mundfuld.app · **Privacy URL:** https://www.mundfuld.app/privatliv
7. **Google/Apple login (when turned on, `docs/social-login-setup.md`):**
   - Guideline 4.8: the iOS app offers Google only together with Sign in with Apple (enforced in
     `apps/mobile/src/lib/social.ts`). Apple's button is the system `AppleAuthenticationButton`.
   - App Privacy: the email (and name, if the user shares it) now also comes from
     Google or Apple; Apple's private relay address counts as the email address.
   - Sign in with Apple needs the capability on the App ID `app.mundfuld` (EAS sets it during the
     build when `EXPO_PUBLIC_APPLE_SIGN_IN=true`).
   - The review account (point 1) stays email + password; no Google/Apple account is needed.

## Widget: App ID, App Group and EAS credentials

The widget (`apps/mobile/src/widgets/today-widget.tsx`, plugin `expo-widgets` in `app.json`)
is a second iOS target, `ExpoWidgetsTarget`, with its own bundle id **`app.mundfuld.widget`**.
The app and the widget share the App Group **`group.app.mundfuld`** (entitlement
`com.apple.security.application-groups` on both targets). The plugin also writes the target
into `extra.eas.build.experimental.ios.appExtensions`, so EAS knows that it has to sign two
targets (check with `npx.cmd expo config --type introspect`).

What EAS does and does not do (checked 28 Nov 2026):

- EAS Build syncs capabilities on the App IDs and *can* register App Groups – but "these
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

**Kristian has to do this once** (before the next TestFlight build), either:

A. **One interactive build** (simplest – EAS does the portal work): in `apps/mobile` run
   `npx.cmd eas-cli@latest build -p ios --profile production`, log in with the Apple ID
   (+ 2FA) when asked, and answer yes when EAS offers to create/update the credentials. EAS then
   registers `group.app.mundfuld`, enables App Groups on `app.mundfuld`, creates the App ID
   `app.mundfuld.widget` and new distribution provisioning profiles for both targets, and stores
   them on EAS. After that the TestFlight workflow works non-interactively again. (The build can be
   submitted, or just cancelled once the credentials step has finished.)

B. **Or by hand in the [Apple Developer portal](https://developer.apple.com/account/resources/identifiers/list)**,
   then let EAS make the profiles:
   1. Identifiers → **+** → App Groups → description "Mundfuld", identifier `group.app.mundfuld`.
   2. Identifiers → `app.mundfuld` → enable **App Groups** → Configure → tick
      `group.app.mundfuld` → Save (Apple invalidates the old profile; that is expected).
   3. Identifiers → **+** → App IDs → App → description "Mundfuld widget", explicit bundle id
      `app.mundfuld.widget` → enable **App Groups** → Configure → tick `group.app.mundfuld` → Save.
   4. In `apps/mobile`: `npx.cmd eas-cli@latest credentials -p ios` → production → let it create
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

**Søgeord (Apple, maks. 100 tegn):** kalorier,kaloritæller,madlog,kostdagbog,protein,næring,madplan,fødevarer,stregkode,dansk
