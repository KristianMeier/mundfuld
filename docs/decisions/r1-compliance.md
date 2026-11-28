# R1 – App Store review fixes (privacy manifest, widget, consent, copy): beslutninger

Fund fra en App Store-gennemgang 28. nov. 2026. Ingen migration, ingen serverændring ud over et
valgfrit felt. Hver beslutning: **hvad**, **hvorfor**, **sådan ændres den**.

## Privacy manifest (`PrivacyInfo.xcprivacy`)

- **Hvad:** `ios.privacyManifests` i `apps/mobile/app.json`: `NSPrivacyTracking: false`, ingen
  tracking-domæner, indsamlede datatyper = App Privacy-listen i `docs/app-store.md` (alle linked,
  ikke tracking, kun App Functionality), og required-reason-API'erne:
  - UserDefaults `CA92.1` (kun appen selv) + `1C8F.1` (App Group `group.app.mundfuld`, som
    expo-widgets bruger til widgettens data).
  - FileTimestamp `C617.1` (filer i appens container/App Group) + `3B52.1` (filer brugeren selv
    har valgt – .FIT-filen via document picker).
  - SystemBootTime `35F9.1` (måle tid mellem hændelser i appen; React Native).
  - DiskSpace `E174.1` (tjek plads før skrivning; expo-file-system/offline-køen) + `85F4.1`
    (vise diskplads – erklæret af expo-file-system; Expo anbefaler at samle SDK'ernes grunde i
    appens manifest, fordi Apple ikke altid læser manifester fra statiske pods).
- **Bevidst udeladt:** FileTimestamp `0A2A.1`. Apple: "This reason may only be declared by
  third-party SDKs" (wrapper-funktioner). Appen erklærer `C617.1`/`3B52.1` i stedet.
- **Kilder (tjekket 28. nov. 2026):** Apples "Describing use of required reason API" /
  `NSPrivacyAccessedAPITypeReasons` (læst via developer.apple.com's JSON-data) og
  https://docs.expo.dev/guides/apple-privacy/ (nøglerne under `expo.ios.privacyManifests`).
- **Sådan ændres den:** ret `app.json`. Kommer ITMS-91053 ved upload, tilføj den nævnte kategori.

## Widget-extension

- **Hvad:** extension'en `ExpoWidgetsTarget` (bundle `app.mundfuld.widget`) får sin egen
  `PrivacyInfo.xcprivacy`: ingen tracking, ingen indsamlede data, UserDefaults CA92.1/1C8F.1,
  FileTimestamp C617.1, SystemBootTime 35F9.1 (appens liste uden 3B52.1 og DiskSpace).
  `withWidgetCompliance` i `apps/mobile/app.config.ts` skriver filen efter expo-widgets'
  egen dangerous mod (som sletter og genskaber mappen) og lægger den i extension'ens **egen**
  Resources-fase (`addWidgetPrivacyManifest`; xcode-bibliotekets `addResourceFile` faldt
  tilbage til app-targetets fase, da extension'en ingen har – det ville give to
  `PrivacyInfo.xcprivacy` i app-bundlen).
- **Hvorfor:** hver bundle med kode, der bruger required-reason-API'er, bør have sit eget
  manifest; widgetten læser App Groupens UserDefaults. expo-widgets 58.0.30 laver intet.
- **Verificeret:** `expo prebuild --platform ios --no-install` i en kopi af `apps/mobile`
  (Windows: `process.platform` sat til `darwin` med en preload, ellers springer Expo CLI iOS
  over) → begge filer findes, widgettens ligger i dens egen Resources-fase, og en ny prebuild
  tilføjer den ikke to gange. Ikke bygget i Xcode (kræver Mac/EAS).

## Live Activities

- **Hvad:** `withWidgetCompliance` fjerner `NSSupportsLiveActivities` og
  `NSSupportsLiveActivitiesFrequentUpdates` fra appens Info.plist.
- **Hvorfor:** expo-widgets' `withAppInfoPlist` sætter altid `NSSupportsLiveActivities = true`
  (kun i appens Info.plist, ikke i extension'ens), men vi har ingen Live Activities – en
  reviewer kan spørge efter dem. Ingen native kode i expo-widgets læser nøglen; den styrer kun,
  om appen må starte en Live Activity. (Widget-bundlen registrerer stadig expo-widgets'
  `WidgetLiveActivity()`, men uden nøglen kan ingen startes.)
- **Verificeret:** prebuild uden pluginnet → nøglerne findes; med → væk.
  `expo config --type introspect` viser ikke Info.plist-mods fra plugins her (heller ikke før
  ændringen), så prebuild er tjekket.
- **Sådan ændres den:** får appen Live Activities, så fjern sletningen i `app.config.ts`.

## Lock Screen-widget

- **Hvad:** alle kcal-/proteintal og gauges i `src/widgets/today-widget.tsx` får
  `privacySensitive()` (`@expo/ui` 58.0.30 har modifieren; den mapper til SwiftUI's
  `privacySensitive(_:)` og er en global i widget-runtimen via `bundle/ui-globals.ts`).
  WidgetKit anvender selv redaction-grunden `privacy`, når telefonen er låst (Lock Screen, og
  Home Screen når "Tillad adgang, når låst" er slået fra), så tallene erstattes af pladsholdere.
  Etiketter og "Log mad" forbliver synlige. Home Screen (small og medium) viser tallet én gang:
  ringen viser kun fremskridt, linjen under har tallet.
- **Hvorfor:** kalorier er helbredsdata og stod ellers læsbart på en låst telefon.
- **Ikke verificeret:** selve redaktionen kan kun ses på en rigtig iPhone (TestFlight). Rodens
  `accessibilityLabel(props.summary)` indeholder også tallene; om VoiceOver læser den op på en
  låst telefon, er ikke testet.

## Purpose strings

- **Hvad:** "Mundfuld bruger kameraet/mikrofonen/dine billeder … Billedet/Optagelsen sendes til
  analyse for at finde maden og gemmes ikke af Mundfuld." (navnet "Mundfuld", ikke "Mundfuld.app").
- **Hvorfor:** 5.1.1 – teksten skal sige præcis, hvad data bruges til; før stod der bare "gemmes
  ikke", men billedet og lyden sendes videre til Anthropic/ElevenLabs.

## Privatlivspolitik

- **Hvad:** nye punkter: offline-køen ("Log uden net": gemt på enheden, til den er sendt, så
  slettet; ryddes ved log ud/kontosletning), widgettens data (bliver på telefonen, ryddes ved log
  ud, skjules på låst skærm), aktiviteter som resumé af .FIT-filer; AI-linjen er gjort ærlig.
  Databasen hedder overalt "Fødevaredatabanken (DTU)" i løbende tekst (det officielle navn
  "Den Danske Fødevaredatabase" bruges kun i kildeangivelsen `fcdbName`).
- **AI-opbevaring (tjekket 28. nov. 2026):**
  - Anthropic (API, kommercielle vilkår): input og output slettes automatisk "within 30 days of
    receipt or generation", medmindre andet er aftalt (fx zero data retention), eller kaldet er
    markeret for brud på Usage Policy (op til 2 år for input/output). Kilde:
    https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
    (opdateret 1. juli 2026).
  - ElevenLabs: privatlivspolitikken (opdateret 24. nov. 2026, https://elevenlabs.io/privacy-policy)
    giver ingen fast periode for API-indhold; data fra en erhvervskundes brugere styres af
    kundens kontrakt. Zero Retention Mode (`enable_logging=false`) findes kun for udvalgte
    enterprise-kunder (https://elevenlabs.io/docs/developers/resources/zero-retention-mode).
    Derfor siger teksten kun, at ElevenLabs "kan opbevare lyd og tekst efter deres egne vilkår".
  - **Kristian bør tjekke:** ElevenLabs-dashboardet → "Data use" (fravalg af træning på vores
    data) – det kan ikke ses fra repoet.
- **Sådan ændres den:** `da.privacy` i `apps/web/src/app/shared/i18n/da.ts` (appen linker til
  web-siden og har ingen egen kopi).

## Demo-samtykke

- **Hvad:** `da.auth.demoConsent` (web + app) nævner Anthropic (Claude) og ElevenLabs, 14 dages
  eksempeldata, sletning efter 24 timer og 18+-bekræftelse. Web: demo/demo i loginformularen
  viser nu samme tekst i et bekræft-trin, før demoen starter (før sprang den teksten over).
- **Server:** `POST /api/demo/start` stemplede samtykke for demo-brugere uden noget signal fra
  klienten. Nyt **valgfrit** felt `consent: true` i `DemoStartInput`; web og appens
  `auth.ts` sender det. Det er ikke påkrævet, fordi app-builds på telefoner/TestFlight ikke
  sender det. **Sådan ændres den:** når der ikke længere er gamle builds i brug, gør feltet
  påkrævet (`z.literal(true)`) og svar 400 uden det.

## docs/app-store.md

- Review-login = to rigtige konti i én husstand; demo/demo kun som backup (guideline 2.1: demo
  mode kræver forudgående godkendelse). Aldersgrænse: ærlige svar (Health or Wellness Topics: ja)
  - Override til 18+. Søgeord uden "madplan". Beta-featuren "Garmin-aktivitet" hedder nu
    "Træning fra .FIT-fil" (guideline 5.2 – varemærker; Garmin nævnes kun som "fx fra Garmin
    Connect"). Nøglen `garmin` er uændret (ingen datamodelændring).
