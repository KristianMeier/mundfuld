# App Store and Google Play – submission checklist

What the stores need for Mundfuld.app, and what is already in the app. The listing text is
Danish (the app is Danish only); the rest of this file is English like the other docs.

## Already in the app

| Requirement | Where |
|---|---|
| In-app account deletion (Apple 5.1.1(v), Google Play) | Indstillinger → "Slet konto" (`DELETE /api/me`) |
| Privacy policy reachable in the app and before sign-up | Indstillinger → "Privatliv"; sign-up links to https://www.mundfuld.app/privatliv |
| Health disclaimer (Apple 1.4.1) | Indstillinger: "Mundfuld er ikke medicinsk rådgivning …" |
| Purpose strings for camera, microphone, photos | `apps/mobile/app.json` (Danish, say that nothing is stored) |
| No tracking, no ads, no third-party analytics | – (App Tracking Transparency not needed) |
| Export of own data | Indstillinger → "Eksportér mine data" |
| App icon 1024 × 1024 without transparency, adaptive icon, splash | `apps/mobile/assets/` (from `docs/brand/mark.svg`) |
| `ITSAppUsesNonExemptEncryption = false` | `app.json` → `ios.config.usesNonExemptEncryption` |

## Kristian has to do (accounts and store forms)

1. **Review account.** App Review must be able to sign in. Create a normal account on
   www.mundfuld.app (e.g. `appreview@…` – an address you control), log a few meals so the diary
   is not empty, and put the email + password in App Store Connect → App Review Information
   and Google Play → App access. Do not use the demo (it expires after 24 h).
2. **App Privacy (Apple) / Data safety (Google):**
   - Collected and linked to the user: email address, name (first name), health & fitness
     (food diary), user content (text you type).
   - Processed but not stored: audio and photos (sent to ElevenLabs / Anthropic for recognition,
     deleted after the request).
   - Not used for tracking; no data sold; data encrypted in transit; user can request deletion.
3. **Age rating:** 17+ is not needed; answer "no" to all content questions → 4+ (Apple) /
   "Everyone" (Google). The app itself asks users to confirm they are 18+.
4. **Category:** Health & Fitness (primary), Food & Drink (secondary).
5. **Screenshots:** 6.9" iPhone (1320 × 2868) and Android phone. Take them from a TestFlight /
   APK build with the review account (light mode), screens: diary, log (Tal), review, history,
   barcode.
6. **Support URL:** https://www.mundfuld.app · **Privacy URL:** https://www.mundfuld.app/privatliv
7. **Google/Apple login (when turned on, `docs/social-login-setup.md`):**
   - Guideline 4.8: the iOS app offers Google only together with Sign in with Apple (enforced in
     `apps/mobile/src/lib/social.ts`). Apple's button is the system `AppleAuthenticationButton`.
   - App Privacy / Data safety: the email (and name, if the user shares it) now also comes from
     Google or Apple; Apple's private relay address counts as the email address.
   - Sign in with Apple needs the capability on the App ID `app.mundfuld` (EAS sets it during the
     build when `EXPO_PUBLIC_APPLE_SIGN_IN=true`).
   - The review account (point 1) stays email + password; no Google/Apple account is needed.

## Listing text (Danish)

**Navn:** Mundfuld – kalorier på dansk
**Undertitel (Apple, maks. 30 tegn):** Sig, hvad du spiste
**Kort beskrivelse (Google, maks. 80 tegn):** Log maden med tale, foto eller tekst – næringsværdier fra DTU.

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
