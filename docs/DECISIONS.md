# Beslutninger (Mundfuld.app)

Hver beslutning: **hvad**, **hvorfor**, **sådan ændres den**. Nyeste milepæl nederst.
Fra M6 og frem har Kristian bedt om, at beslutninger træffes uden at spørge (sikreste og billigste løsning, der følger SPEC.md).

## M0 – Skelet

| Hvad                                                                                                                              | Hvorfor                                                                                                    | Sådan ændres den                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Ét Vercel-projekt (`mundfuld`) i stedet for to: Angular som statisk side, Express som én funktion i `api/index.ts`, region `fra1` | Samme domæne (ingen CORS), ét sæt miljøvariabler, færre ting at vedligeholde                               | Opret et andet Vercel-projekt til API'et og ret `vercel.json`-rewrites            |
| `zod/mini` med `import * as z` i delt kode                                                                                        | Almindelig `zod` lagde ~400 kB til browserens bundle (679 → 241 kB). ESLint forbyder `zod` i web og shared | Fjern ESLint-reglen og importér `zod`                                             |
| `@mundfuld/shared` bygges til `dist/` på Vercel; i udvikling bruges TS-kilden                                                     | Vercel-funktionen kan ikke importere `.ts` fra en pakke                                                    | Se `packages/shared/package.json` (`exports`) og `vercel.json` (`installCommand`) |
| Tests uden Docker: PGlite (Postgres i Node) med de rigtige migrationer                                                            | Docker findes ikke på udviklerens PC; CI skal ikke bruge Neon                                              | Skift `apps/api/test/test-db.ts` til en Neon-testgren                             |

## M1 – Database og FCDB

| Hvad                                                                                                                                                                  | Hvorfor                                                         | Sådan ændres den                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Neon Postgres i Frankfurt (gratis plan) via Vercel Marketplace; én database til både udvikling og produktion                                                          | EU-region til helbredsdata; gratis; ingen rigtige brugere endnu | Opret en Neon-gren til udvikling og sæt `DATABASE_URL` lokalt           |
| FCDB-felter = deklarationskolonnerne (kcal 359, protein 317, kulhydrat 318, fedt 141, fibre 168, sukker 245, salt 327); resten i `foods.extra` (godkendt af Kristian) | Samme beregning som på emballagen og i Open Food Facts          | `FCDB_PARAM` i `apps/api/src/fcdb/parse.ts` + kør `npm run import:fcdb` |
| FCDB-filen (CC BY 4.0) ligger i git; DTU's PDF'er gør ikke                                                                                                            | Licensen tillader det; PDF'erne er ophavsretligt beskyttede     | `.gitignore` under `data/`                                              |
| Søgning med `f_unaccent(lower(...))` + pg_trgm; håndskrevne synonymer vælger standardvaren for et ord                                                                 | Tåler stavefejl og æøå; "mælk" skal give letmælk                | `data/synonyms.da.csv` + import                                         |

## M2 – Konto

| Hvad                                                                                       | Hvorfor                                              | Sådan ændres den                             |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------- | -------------------------------------------- |
| Better Auth (email + kodeord ≥ 10 tegn, httpOnly-cookie)                                   | Færdigt, sikkert bibliotek; har Expo-plugin til M11  | `apps/api/src/auth.ts`                       |
| Samtykke og 18+ gemmes som tidsstempler på `users` (ikke `profiles`), godkendt af Kristian | Samtykket gives ved oprettelsen, før profilen findes | Migration + `auth.ts`                        |
| Browseren kalder Better Auths REST-endpoints med HttpClient                                | Holder login-biblioteket ude af browserens bundle    | `apps/web/src/app/core/auth/auth.service.ts` |

## M3 – Dagbog og "kun tracking"

| Hvad                                                                                 | Hvorfor                                                           | Sådan ændres den                              |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------- |
| Kun tracking: ingen vægt/højde/alder/køn, ingen beregnede mål (Kristians beslutning) | Appen er til at holde styr på mad, ikke til at beregne kure       | Ville kræve nye kolonner + onboarding         |
| Valgfrit kaloriemål 1.200–6.000 og proteinmål 20–400; under 1.200 afvises            | Ansvarlig app (SPEC 11)                                           | `packages/shared/src/nutrition.ts` + DB-check |
| Vægt (F9) fjernet helt, tabellen slettet (Kristians beslutning)                      | Færre helbredsoplysninger                                         | Ny tabel og nye skærme                        |
| Næring gemmes som snapshot i `diary_entries` og beregnes altid på serveren           | Historik ændres ikke, når FCDB opdateres; klienten kan ikke snyde | `apps/api/src/services/diary.ts`              |
| Navn "Mundfuld.app", grøn accentfarve fra ikonet                                     | Kristians ønske                                                   | `da.ts`, `styles.css`                         |

## M4 – AI med tekst

| Hvad                                                                                                                  | Hvorfor                                                  | Sådan ændres den                                  |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------- |
| Claude `claude-sonnet-5-5` med structured outputs (ikke tvunget `tool_choice`/temperatur)                             | Modellen afviser tvunget tool_choice og temperatur       | `CLAUDE_MODEL`, `apps/api/src/services/claude.ts` |
| Svage matches (score < 0,45 og ikke beslægtet) forhåndsvælges ikke; brugeren vælger selv                              | "Flæskesteg" blev ellers til flæskesvær med 3× kalorier  | `selectCandidates` i `food-match.ts`              |
| Generiske kop/glas bruges kun, når Claudes gram ligger inden for ±40 %                                                | "En kop havregryn" blev ellers 250 g                     | `resolveGrams` i `food-match.ts`                  |
| Dagsgrænse 60 AI-kald pr. bruger (rullende 24 t) reserveres atomisk i databasen (`reserve_ai_request`) + 10 pr. minut | Parallelle kald kunne ellers omgå grænsen og koste penge | `AI_DAILY_LIMIT`, migration 0006                  |
| Samme AI-resultat kan kun gemmes én gang (409)                                                                        | Undgår dobbelte måltider                                 | `services/diary.ts`                               |

## M5 – Tale

| Hvad                                                                                            | Hvorfor                                                                     | Sådan ændres den                               |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------- |
| ElevenLabs Scribe v2, sprog `dan`, præcis 100 madord som keyterms                               | Over 100 keyterms giver en minimumspris på 20 sek. pr. kald                 | `apps/api/src/prompts/keyterms.da.ts`          |
| Transskribering + fortolkning tæller som ét AI-kald (samme `ai_requests`-række, 30 min. gyldig) | Talelogning skal ikke halvere dagsgrænsen                                   | `log-parse.ts`, migration 0007                 |
| Lyd gemmes aldrig; filtype tjekkes med magic bytes                                              | Privatliv og sikkerhed (SPEC 11)                                            | `services/audio.ts`                            |
| Klip 15–18 var optaget i omvendt rækkefølge; manuskriptet er rettet, lydfilerne er urørte       | Filerne er Kristians originaler                                             | `pictures-and-voice/voice-notes/MANUSKRIPT.md` |
| Logo efter tema med `<picture>` + System/Lys/Mørk (husket i localStorage)                       | Logoet skal skifte sammen med farverne, også når telefonen skifter tilstand | `shared/ui/logo.ts`, `core/theme/`             |

## M6–M11 (truffet uden at spørge, efter Kristians instruks 26. nov.)

Hver milepæl har en fil med alle detaljer (hvad, hvorfor, sådan ændres den): [M6](decisions/M6.md) · [M7](decisions/M7.md) · [M8](decisions/M8.md) · [M9](decisions/M9.md) · [M10](decisions/M10.md) · [M11](decisions/M11.md). De vigtigste:

### M6 – Billede og billede + tale

| Hvad                                                                                 | Hvorfor                                                           | Sådan ændres den                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------- |
| Billeder gemmes aldrig (kun i hukommelsen under AI-kaldet), heller ikke en miniature | Privatliv (SPEC 11), billigst                                     | Kræver lagring + samtykke + sletning              |
| EXIF/GPS fjernes i browseren (canvas → JPEG 0,8), maks 1568 px                       | Placering er persondata; 1568 px halverer billedprisen hos Claude | `IMAGE_MAX_EDGE` i `packages/shared/src/parse.ts` |
| Billede + lyd sammen maks 4,3 MB                                                     | Vercels grænse er 4,5 MB pr. request                              | `LOG_UPLOAD_MAX_BYTES`                            |
| Billede + tale sendes i ét kald uden redigering af transskriptionen                  | Ét AI-kald i dagsgrænsen                                          | `features/log/photo-log.ts`                       |
| Kun JPEG/PNG/WebP (magic bytes); HEIC konverteres i browseren                        | Sikkerhed                                                         | `services/image.ts`                               |

### M7 – Stregkode og Open Food Facts

| Hvad                                                                                             | Hvorfor                                                        | Sådan ændres den                    |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------- |
| Produktopslag med OFF v2; tekstsøgning med Search-a-licious (kun danske varer, kun ved knaptryk) | v2 har ingen fritekstsøgning; OFF fraråder søg-mens-du-skriver | `services/off.ts`, `OFF_SEARCH_URL` |
| Token bucket i hukommelsen pr. serverinstans (ingen migration)                                   | Billigst; cache i `foods` fanger de fleste opslag              | SQL til en DB-tæller står i M7.md   |
| OFF-varer caches i `foods` i 30 dage; gammel cache vises, hvis OFF er nede                       | Respekterer OFF's grænser                                      | `services/off-cache.ts`             |
| Varer uden kcal/protein/kulhydrat/fedt kan ikke logges                                           | Ingen opfundne tal                                             | `complete`-feltet                   |
| OFF-portion og -pakke bliver enheder (kun gram, ingen ml-gæt)                                    | Ingen gæt på massefylde                                        | `off-cache.ts`                      |

### M8 – Historik og indstillinger

| Hvad                                                                                              | Hvorfor                                       | Sådan ændres den             |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| Uge-historik med gennemsnit kun over dage med registreringer; ingen rød farve                     | Ansvarlig app, ingen "skam"                   | `features/history/`          |
| Eksport med en eksplicit liste over kolonner (aldrig kodeord, tokens eller andres data)           | Kan ikke lække hemmeligheder ved en fejl      | `services/account.ts`        |
| Egen `DELETE /api/me` med "SLET"-bekræftelse; alle brugertabeller sletter med cascade (testet)    | Better Auths egen sletning kræver frisk login | `routes/me.ts`, `me.test.ts` |
| Dagbogens top: logo + "Historik" + "Indstillinger"; tema, mål og log ud flyttet til Indstillinger | Plads på 375 px                               | `features/diary/diary.ts`    |

### M9 – Demo, privatliv og polish

| Hvad                                                                                                                   | Hvorfor                                           | Sådan ændres den                   |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------- |
| Demo: ny bruger pr. besøg via Better Auth, 14 dages måltider med 47 rigtige FCDB-varer, 10 AI-kald, slettes efter 24 t | SPEC F12; ingen opfundne tal                      | `services/demo.ts`, `demo-plan.ts` |
| Misbrugsgrænse: 5 demoer pr. IP pr. time og højst 200 pr. time i alt                                                   | Beskytter AI-budgettet                            | `routes/demo.ts`                   |
| Cron-jobs dagligt kl. 03 og 03:30 UTC: slet udløbne demoer og transskriptioner over 30 dage                            | SPEC 11; Vercel Hobby tillader én kørsel om dagen | `vercel.json`, `CRON_SECRET`       |
| Gemte måltider gemmer kun varer og mængder; næring beregnes ved logning                                                | Altid aktuelle FCDB-tal                           | migration `0008_saved_meals`       |
| Privatlivsside `/privatliv` nævner Anthropic, ElevenLabs, OFF, Vercel og Neon; ingen kontakt-email endnu               | Krav fra GDPR og App Store                        | `features/privacy/`                |
| PWA-manifest uden service worker                                                                                       | Offline er ikke et krav (SPEC 13)                 | `manifest.webmanifest`             |

### M10 – Deploy og README

| Hvad                                                                                                        | Hvorfor                                                               | Sådan ændres den            |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------- |
| Skærmbilleder i stedet for GIF                                                                              | Kamera og mikrofon kan ikke styres automatisk; en GIF fylder flere MB | Optag en video på telefonen |
| Sikkerhedsheaders også på de statiske sider (nosniff, X-Frame-Options, Permissions-Policy); ingen CSP endnu | Inline-scripts ville gå i stykker med en streng CSP                   | `vercel.json`               |
| Hashede filer caches i et år                                                                                | Hurtigere app                                                         | `vercel.json`               |

### M11 – Mobilapp (skelet)

| Hvad                                                                | Hvorfor                                                                             | Sådan ændres den             |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------- |
| Expo SDK 58 + Expo Router i `apps/mobile`, uden for npm-workspaces  | React Native og Angular i samme `node_modules` giver versionskonflikter             | `package.json` `workspaces`  |
| Bundle id / package `app.mundfuld` (kun iPhone, ikke iPad)          | Omvendt af domænet; **permanent efter første butiksbuild – Kristian skal godkende** | `apps/mobile/app.json`       |
| Login med `@better-auth/expo`; serveren stoler kun på `mundfuld://` | Sikkert; Expo Go's `exp://` kun i udvikling                                         | `apps/api/src/auth.ts`       |
| Danske tekster kopieret til appen for nu                            | Undgik konflikt med M9; flyttes til `packages/shared` senere                        | `apps/mobile/src/i18n/da.ts` |
| Intet med Apple, Google, betaling eller indsendelse                 | Kristians instruks                                                                  | SPEC 14.1                    |

### M11 – Mobilappens skærme (11.2–11.4, til Android og iPhone)

Detaljer: [M11-2.md](decisions/M11-2.md), [M11-3.md](decisions/M11-3.md), [M11-4.md](decisions/M11-4.md).

| Hvad                                                                           | Hvorfor                                                                   | Sådan ændres den              |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------------- |
| Samme skærme og flows som web; tre agenter byggede dem samtidig                | Kristian bad om appen til Android                                         | `apps/mobile/src/app/*`       |
| Fanerne på log-skærmen starter på "Skriv"                                      | Som på web                                                                | `apps/mobile/src/app/log.tsx` |
| Billeder skaleres til ≤ 1568 px JPEG 0,8 på telefonen (EXIF/GPS fjernes)       | Samme som web; under Vercels 4,5 MB                                       | `src/log/media.ts`            |
| Mikrofontekst sat på `expo-image-picker` og `expo-camera` i stedet for `false` | `false` fjernede `RECORD_AUDIO` på Android, så tale ikke virkede i en APK | `apps/mobile/app.json`        |
| Temavalg gemmes på telefonen (SecureStore)                                     | Ingen serverændring                                                       | `src/theme/use-theme.ts`      |
| Eksport deles via systemets del-menu (`expo-sharing` + `expo-file-system`)     | Virker ens på Android og iOS                                              | `src/lib/export-data.ts`      |
| "Søg selv" går via søgeskærmen i pick-tilstand (kun i hukommelsen)             | Samme mønster som web                                                     | `src/lib/pick-store.ts`       |
| Ingen EAS-build endnu                                                          | `eas init` opretter et projekt på expo.dev – kræver Kristians accept      | `eas.json` profil `preview`   |

### 28. nov. – Kun iOS

| Beslutning | Hvorfor | Hvor |
|---|---|---|
| Appen laves kun til iOS; Android-build, -konfiguration og -dokumentation er fjernet | Kristians beslutning | `apps/mobile`, `docs/` |
| Hjemmesiden virker stadig i alle browsere (også Chrome på Android-telefoner); browser-kommentarer i `apps/web` om Chrome/Android er bevaret | Det er websitet, ikke appen | `apps/web` |
| Ældre beslutningsposter ovenfor (M9, M11) er historik og står uændrede | De beskriver, hvad der skete dengang | – |
