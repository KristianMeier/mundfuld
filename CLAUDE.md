# CLAUDE.md – Mundfuld

Dansk kalorieapp: log mad med billede, tale eller begge dele. AI genkender mad og mængder; næringsværdier kommer altid fra FCDB (DTU) og Open Food Facts.

**Læs `SPEC.md` før du gør noget.** Den er den fulde specifikation.
**`data/info-about-FCDB-and-OFF.md` går forud for SPEC.md** for alt om FCDB (tidligere "Frida") og Open Food Facts.
Læs også `C:\Users\kmia\Documents\Kristian\DEV-SETUP.md` (værktøjer, logins, Windows-faldgruber).

## Stack
Angular 22 (apps/web) · Express 5 + TypeScript (apps/api) · Neon Postgres (Frankfurt) + Drizzle · Claude API · ElevenLabs Scribe v2 · **ét** Vercel-projekt (`api/index.ts` = Express-funktion, region `fra1`) · npm workspaces · Zod-schemas (`zod/mini`) i packages/shared · Expo SDK 58 / React Native i apps/mobile (M11, ikke en workspace).

## Regler
- Byg hurtigt: fortsæt fra milepæl til milepæl uden at vente på godkendelse. Stop kun ved beslutninger om datamodel, privatliv eller omkostninger. Uafhængige opgaver køres parallelt (subagenter eller egne sessioner i worktrees).
- Claude-kald må aldrig returnere eller opfinde næringsværdier – kun navne og mængder.
- Verificér eksterne API'er mod aktuel dokumentation; gæt ikke parameternavne.
- Svar til Kristian på dansk. UI-tekster og fejlbeskeder til brugeren på dansk (samlet i `apps/web/src/app/shared/i18n/da.ts`). Kode, kommentarer, commits, README og fejlkoder på engelsk.
- TypeScript strict. Tests skrives sammen med koden.
- `@mundfuld/shared` peger på TS-kilden i dev (`--conditions=@mundfuld/source`), tests (vitest-alias) og web (tsconfig paths). På Vercel bygges den til `dist/` i `installCommand`, fordi Vercel-funktionen ikke kan importere `.ts` fra en pakke.
- Deploy: Vercel-projektet `mundfuld` er koblet til GitHub; push til `main` = produktion. Live: https://www.mundfuld.app (`mundfuld.app` → 308 → www).
- Automatiske tests må aldrig kalde OFF, Claude eller ElevenLabs – brug mocks/fixtures.
- Shared-koden importerer `import * as z from 'zod/mini'` – aldrig `zod` (bundle-størrelse; ESLint håndhæver det).
- Vercel Functions: maks 4,5 MB request body → komprimér billeder/lyd i browseren.
- Ingen hemmeligheder i git. Hold `.env.example` opdateret. Lokale hemmeligheder i `.env` i roden.
- Spørg, hvis noget påvirker datamodel, privatliv eller omkostninger.
- OFF User-Agent-kontakt: Kristians Gmail (står kun i env, ikke i git).

## Kommandoer
- `npm run dev` – start api (localhost:3000) + web (localhost:4200, proxier `/api`)
- `npm test` – alle tests (shared, api, web)
- `npm run lint` · `npm run typecheck` · `npm run format`
- `npm run build` – byg web (det Vercel kører)
- `npm run db:generate` – lav migration ud fra `apps/api/src/db/schema.ts` (navngiv filen bagefter + `meta/_journal.json`)
- `npm run db:migrate` – kør migrationer mod Neon (`DATABASE_URL_UNPOOLED` i `.env`)
- `npm run import:fcdb` – importér FCDB + `data/synonyms.da.csv` + `data/portion-units.da.csv` (idempotent, ~1 min)
- `npx tsx scripts/inspect-fcdb.ts` – vis arkene i FCDB-filen
- `npm run evals -- --mode=text` – kør tekst-evals (68 cases) mod den rigtige model + Neon; skriver `evals/results/<dato>.md` (lokal dato) med tokens inkl. cache og pris (27. nov.: $0,17 for 68 cases). Uden `--mode` køres også billede-cases (koster mere, kræver Scribe). `npm run evals -- palaeg-01 varm-03` kører kun de cases og skriver intet.

## AI-logning (M4)
- `POST /api/log/parse` (JSON `{ text, meal?, localTime }`) → `ParseResult`. Pipeline i `services/log-parse.ts`: reservér plads (`pending`-række) → `FoodParser` (Claude) → Zod → `matchParsedItems` (`services/food-match.ts`) → opdatér rækken (`ok`/`no_items`/`error` + tokens). Alle fejl efter reservationen sætter rækken til `error`. Varer med gram uden for 1–2000 kommer i `ParseResult.skipped` og vises som besked på review.
- Claude: `services/claude.ts`. **Structured outputs** (`output_config.format`, schemaet = `report_food_items`) + `effort: low` – claude-sonnet-5-5 afviser tvunget `tool_choice` og `temperature` (400). Timeout 30 s i alt inkl. ét genforsøg ved ugyldigt output. Systemprompten er en TS-streng i `prompts/parse-food.da.ts` (ikke .md – Vercel-file-tracing). `buildParseMessage` dækker alle fire inputtyper (tekst/tale/billede/billede+tale).
- Claude injiceres (`AppDeps.parser`); tests bruger falske klienter. `MOCK_AI=true` → deterministisk fake (`mockParse`).
- Matching: `searchFoodHits` på `name_da` + `search_terms`; egen match-score straffer sammensatte ord/fraser og urelaterede search_terms-hits (FCDB har ingen almindelige frikadeller/brun sovs → "Er det rigtigt?"). Ufuldstændige varer foreslås aldrig. `selectCandidates`: svag (< 0,4), urelateret eller begrænset search_terms-kandidat → `match: null` (står først i alternativerne); alternativer < 0,3 og search_terms-hits uden fælles ord med navnet droppes. Generisk kop/glas bruges kun, hvis Claudes gram er inden for ±40 % (SPEC 9.4).
- Rate limit `AI_DAILY_LIMIT` (60) pr. bruger pr. rullende døgn, talt i `ai_requests` (ikke i hukommelsen). Reserveres atomisk *før* Claude via Postgres-funktionen `reserve_ai_request()` (migration `0006_ai_request_reservation`, håndskrevet SQL efter drizzle-kits constraint-ændring; per-bruger advisory lock, ét statement → virker med neon-http). Plus `express-rate-limit` 10/min pr. bruger på `/api/log` (hukommelse, kun bursts; tests sætter `aiPerMinuteLimit` højt).
- Tokens: `input_tokens` i `ai_requests` og evals = input + cache_creation + cache_read (`inputTokensOf` i `claude.ts`). Evals 2026-11-26 underrapporterede input-tokens/omkostning.
- Gem fra review = `POST /api/diary/entries` med `logSource: 'text'` og `aiRequestId` (skal tilhøre brugeren, ellers 404; allerede gemt → 409 `ALREADY_SAVED`). Rækker uden match gemmes ikke – review viser "1 vare uden match bliver ikke gemt …".
- Valideringsfejl på parse siger, hvilket felt der fejler (tekst/tidspunkt/måltid).
- `ai_requests.transcript` indeholder brugerens tekst. Vercel Cron (`/api/cron/transcript-cleanup`, M9) sætter transcript til NULL efter 30 dage. Billeder/lyd gemmes aldrig.
- Web: `/log` (faner Tal/Billede/Billede + tale/Skriv – alle virker fra M6; roving tabindex) og review-skærmen i `features/log/`. "Log mad" i dagbogen åbner `/log`.
- Pick mode: "Søg selv"/"Tilføj vare manuelt" gemmer review i `ReviewDraftService` (root, kun i hukommelsen) og åbner `/search?pick=<rækkenøgle|new>&dato=&maaltid=`. Søgesiden viser "Vælg" og sender varen + mængden tilbage; `/log` genskaber review og erstatter/tilføjer rækken. Draft ryddes ved gem, "Prøv igen", log ud og når `/log` åbnes på ny. Uden draft (fx efter reload) gemmer søgesiden som normalt.
- Synonymer tilføjet i `data/synonyms.da.csv`: æble, tomat, kakaomælk, chokolademælk (importeret).

## Tale-logning (M5, backend)
- Scribe: `services/scribe.ts` (`createScribeTranscriber({ apiKey, fetch?, timeoutMs?, model?, languageCode?, keyterms? })`, injiceres som `AppDeps.transcriber`; `MOCK_AI=true` → `createMockTranscriber`). Verificeret mod https://elevenlabs.io/docs/api-reference/speech-to-text/convert: `POST /v1/speech-to-text`, `xi-api-key`, `model_id=scribe_v2`, `language_code=dan`, `keyterms` ét felt pr. term, svar `text`/`words`/`audio_duration_secs`. Timeout 20 s → `AI_TIMEOUT`. < 2 ord → `EMPTY_TRANSCRIPT` (422).
- Keyterms i `prompts/keyterms.da.ts` (TS-array). **Højst 100** (test håndhæver): over 100 = 20 s minimumsafregning pr. kald.
- Lyd: multer memoryStorage (`single('audio')`, 4 MB), magic bytes i `services/audio.ts` (webm/ogg/mp4/wav/mp3; MIME ignoreres), varighed fra mp4-`mvhd`/wav-header før Scribe, ellers fra `audio_duration_secs` efter (maks 60 s + 2 s). Lyd gemmes/logges aldrig.
- `POST /api/log/transcribe` → `{ transcript, aiRequestId }`: reserverer rækken via `reserve_ai_request()` og sætter status `transcribed` (ny status, migration `0007_ai_request_transcribed`) + transcript + `scribe_seconds`.
- `POST /api/log/parse`: JSON `{ text, aiRequestId?, meal?, localTime }` – med `aiRequestId` overtages /transcribe-rækken (ét UPDATE: egen bruger, status `transcribed`, < 30 min) → én tale-logning tæller som ét AI-kald. Fejl: 404 `NOT_FOUND`, 409 `ALREADY_PARSED`, 409 `TRANSCRIPT_EXPIRED`. Multipart (`audio?`, `text?`, `meal?`, `localTime`) laver transskription + parse i én række (tekst lægges efter transskriptionen). `ParseResult.transcript` sættes for tale. `model` i rækken = Claude-modellen efter parse (Scribe ses på `scribe_seconds`); `latency_ms` = transskription + parse.
- Gem fra review efter tale skal bruge `logSource: 'voice'`.
- Testklip: `pictures-and-voice/voice-notes/*.m4a` (iPhone, mp4/`ftyp`); `audio.test.ts` læser klip 2.

## Billede og billede + tale (M6)
- Beslutninger: `docs/decisions/M6.md`. Ingen migration.
- `POST /api/log/parse` multipart: `image?`, `audio?`, `text?`, `meal?`, `localTime` (multer `.fields`, memoryStorage, 4 MB pr. fil). Billede → `{photo}`; billede + lyd → Scribe + ét Claude-kald med billede + transskription i én række `{photo,voice}`; billede + skrevet tekst → `{photo,text}` (Claude-type `photo_voice`). `inputKind()` i `log-parse.ts`.
- Filtype via magic bytes i `services/image.ts` (JPEG/PNG/WebP, ellers 415 `UNSUPPORTED_IMAGE`); > 8000 px eller > 4 MB → 413. Billede + lyd tilsammen ≤ `LOG_UPLOAD_MAX_BYTES` (4,3 MB) pga. Vercels 4,5 MB. Billeder gemmes/logges aldrig.
- Web: faner "Billede"/"Billede + tale" i `features/log/photo-log.ts`. `image-compress.ts`: `createImageBitmap(..., { imageOrientation: 'from-image' })` (fallback `<img>`) → canvas ≤ 1568 px → JPEG 0,8 (fjerner EXIF/GPS). Billede + tale: billede først, så kommentar med `Recorder`, sendes i ét kald ved stop; "Find maden uden kommentar" sender kun billedet. Gemmes med `logSource 'photo'`/`'photo_voice'`.
- Specs bruger `fake-image.testing.ts` (falsk createImageBitmap/canvas/object-URL).
- Evals: `npm run evals -- --mode=photo,photo_voice` → `evals/results/<dato>-photo.md` (rigtig Claude + rigtig Scribe; billeder fra `pictures-and-voice/`, 210259 beskåret med `evals/png-crop.ts`). Kørt 26. nov.: photo_voice recall 100 %, photo 96–100 % (se filen).
- **Skal testes af Kristian:** kamera (`capture`) og galleri på iPhone/Safari og Android/Chrome, HEIC → JPEG, orientering af portrætbilleder.

## Stregkode og Open Food Facts (M7)
- Beslutninger: `docs/decisions/M7.md`.
- `services/off.ts`: `createOffClient({ baseUrl, userAgent, fetch?, searchUrl?, timeoutMs?, lookupsPerMin?, searchesPerMin? })`, injiceres som `AppDeps.off` (valgfri; default `offClientFromEnv()`). v2 `GET /api/v2/product/{kode}.json?fields=…`; ikke fundet = 404 eller `status: 0`. Basic auth `off:off` kun for `*.openfoodfacts.net`. 429/503 → `OFF_BUSY` + 60 s pause pr. instans; timeout 8 s → `OFF_UNAVAILABLE`. Token bucket i hukommelsen pr. instans (bevidst, se beslutning 3).
- `services/off-cache.ts`: cache i `foods` (`source='off'`, `source_id`=kode, `fetched_at`, `extra.quantity`), opdateres efter 30 dage, gammel cache vises hvis OFF fejler. OFF-portion/-pakke i gram → varespecifikke `portion_units` (`portion`, `pakke`); ml giver ingen enhed.
- `GET /api/foods/barcode/:ean` → `BarcodeProduct` (`{ barcode, quantity, complete, food: FoodDetail }`), 400 `INVALID_BARCODE`, 404 "Produktet findes ikke i Open Food Facts.", 503 `OFF_BUSY`, 502 `OFF_UNAVAILABLE`. `normalizeBarcode()` i shared (EAN-13/EAN-8/UPC-A/UPC-E + tjekciffer; UPC → 13 cifre).
- `GET /api/foods/search/off?q=` = "Søg også i Open Food Facts" (kun knaptryk): Search-a-licious med `countries:"en:denmark"`; hits caches i `foods`. Search-a-licious har ingen staging (`OFF_SEARCH_URL`, default search.openfoodfacts.org).
- Web: `/barcode?dato=&maaltid=` (`features/barcode/`), "Stregkode"-knap i dagbogen, knap i søgningen. `BarcodeDetector`, ellers lazy `@zxing/browser` (egen chunk). Kamera først ved tryk; afvist → vejledning + manuel indtastning. Gem med `logSource: 'barcode'`.
- Tests: `test/off.ts` (`fixtureOffClient`, `fixtureFetch`) svarer fra `test/fixtures/off/*.json` – aldrig netværk. `createTestApp({ off })` for egen fake.
- Fixtures: `scripts/read-barcodes.ts` afkoder `pictures-and-voice/pictures-of-barcodes/*.JPG` (jpeg-js + @zxing/library) og slår op på staging (≤ 10/min; produktion kun for dem staging ikke kender). `lookups.json` husker opslag, så en ny kørsel ikke kalder OFF igen. Se `INDEX.md`.

## Auth og profil (M2)
- Better Auth i `apps/api/src/auth.ts` (email + kodeord, min. 10 tegn, cookie `better-auth.session_token`, httpOnly, SameSite=Lax). Mountet på `/api/auth/*splat` før `express.json()`.
- Sign-up kræver `healthDataConsent: true` og `isAdult: true` i body (hook) → tidsstempler på `users`.
- Alle andre `/api`-ruter (undtagen `/health`) bag `requireAuth`; bruger-id altid fra `res.locals`, aldrig fra body.
- Frontend kalder Better Auths REST-endpoints med HttpClient (biblioteket er ikke i browser-bundlen).
- Angular-guards: alle `inject()` før første `await` (ellers NG0203 – testet i `guards.spec.ts`).
- **Kun tracking:** appen spørger aldrig om vægt/højde/alder og beregner ikke mål. Valgfrit kaloriemål (1.200–6.000) og proteinmål (20–400) i `profiles`. Ingen vægtdata (F9 fjernet).
- `AUTH_SECRET` er sat i `.env` og i Vercel (production + preview, forskellige værdier). `APP_URL` i Vercel production = https://www.mundfuld.app.

## Google og Apple login
- Opsætning (nøgler, Vercel, EAS): `docs/social-login-setup.md`. **Sovende** indtil env-variablerne findes: `socialProvidersFromEnv()` (`apps/api/src/services/social-auth.ts`) registrerer kun en udbyder med alle dens variabler (Google: `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, valgfrit `GOOGLE_IOS_CLIENT_ID`/`GOOGLE_ANDROID_CLIENT_ID` som ekstra audiences; Apple: `APPLE_SERVICE_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`). Apples client secret er en ES256-JWT, der laves ved opstart med `node:crypto` (180 dage). `https://appleid.apple.com` er kun i `trustedOrigins`, når Apple er slået til.
- `GET /api/auth-providers` (offentlig) → `{ google, apple }`; web skjuler knapper derefter. Web: `SocialButtons` på /login og /signup → `POST /api/auth/sign-in/social` (HttpClient, `callbackURL '/'`, `errorCallbackURL '/login'`) → browseren følger `url`. Fejl → `/login?error=<kode>` (`socialErrorMessage`).
- **Samtykke:** kun `/sign-up/email` stempler `healthDataConsentAt`/`adultConfirmedAt` (databaseHook tjekker `ctx.path`; demo går også den vej). Google/Apple-brugere oprettes med null → `requireAuth` svarer 403 `CONSENT_REQUIRED` på alle /api-ruter undtagen `/api/me/*` (mountet med `allowWithoutConsent`; `/me/sources` har selv `requireConsent`), `/api/auth/*`, `/health`, `/demo`, `/cron`, `/auth-providers`. `POST /api/me/consent { healthDataConsent: true, isAdult: true }` sætter tidsstemplerne (coalesce). Web: `authGuard` → `/samtykke` (`Consent`), app: `Stack.Protected` → `consent`-skærmen. `needsConsent()` i shared.
- Manglende navn (Apple sender kun navnet første gang) → `fallbackName` (emailens lokale del, ellers "Mundfuld-bruger").
- Kontokobling: `accountLinking.disableImplicitLinking: true` – en Google/Apple-login med en email, der allerede har en konto, afvises (`account_not_linked` → dansk besked), fordi vi aldrig verificerer emails (ellers kontoovertagelse). Demo-brugere afvises i `user.validateUserInfo` (403 `DEMO_NOT_LINKABLE`).
- App: `src/components/social-buttons.tsx` (Apple kun på iOS med `AppleAuthenticationButton`; Google på iOS kun sammen med Apple, guideline 4.8), `src/lib/native-social.ts` (Google-modulet `require`s først ved tryk – det crasher i Expo Go), ID-token → `authClient.signIn.social({ provider, idToken })`. Env: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_APPLE_SIGN_IN=true`. `app.config.ts` tilføjer Google-pluginnet (URL-scheme fra iOS-client-id) og `ios.usesAppleSignIn` kun når de er sat → nyt EAS-build bagefter.
- Tests kalder aldrig Google/Apple: falske udbydere med `verifyIdToken: async () => true` og usignerede JWT'er (`apps/api/src/social-auth.test.ts`); `createTestApp({ socialProviders })` (default `{}`, så env aldrig lækker ind).

## Dagbog (M3)
- `/api/diary` (dag, entries, PATCH/DELETE, copy), `/api/foods/recent`, `/api/foods/:id` (med portionsenheder), `/api/favorites`.
- Næring beregnes altid på serveren ud fra `foods` og gemmes som snapshot i `diary_entries`; klientens tal ignoreres. Varer uden kcal/protein/kulhydrat/fedt afvises (`INCOMPLETE_NUTRITION`).
- Datoer er brugerens lokale dato (`?dato=YYYY-MM-DD`). Måltid vælges ud fra klokken (`mealForTime` i shared).
- Gemte måltider (resten af F8): se M9.
- `ELEVENLABS_API_KEY` er sat i `.env` og i Vercel (production + preview).

## Historik og indstillinger (M8)
- Beslutninger: `docs/decisions/M8.md`. Ingen migration.
- `GET /api/history?from=&to=` (inklusive, maks 92 dage, `HistoryQuery` i shared) → én række pr. dato (tomme dage `entryCount: 0`) + mål. Summer i SQL over snapshots. Datoaritmetik (`addIsoDays`, `dateRange`, `mondayOf`) på `YYYY-MM-DD`-strenge i UTC – aldrig lokal tidszone.
- Web `/historik?uge=` (mandag–søndag): søjler `aria-hidden` + synlig tabel; målstreg stiplet; ingen skamfarver ("over målet" som dæmpet tekst). Gennemsnit (`historyAverages`) kun over dage med registreringer.
- `/indstillinger`: mål (link til `/goals`, som nu går tilbage til `/indstillinger` i redigeringstilstand), "Send automatisk" (`PATCH /api/profile { autoSendTranscript }`), tema, eksport, slet konto, log ud, kilder/licenser (FCDB-tekst ordret fra `data/README.md`), ansvarlighedstekst, link til `/privatliv` (offentlig pladsholder til M9). Dagbogens header har kun "Historik" og "Indstillinger".
- `GET /api/me/export?dato=` → `UserExport` (shared), `Content-Disposition: attachment; filename=mundfuld-data-YYYY-MM-DD.json`, `no-store`. Kolonner vælges eksplicit – aldrig `accounts.password`/tokens eller `sessions.token`.
- `DELETE /api/me` med `{ "confirm": "SLET" }`: ét `DELETE FROM users` (alle brugertabeller har `ON DELETE CASCADE`), derefter `auth.api.signOut({ returnHeaders: true })` for at udløbe cookien. Better Auths `deleteUser` bruges ikke (kræver kodeord/frisk session og et ekstra endpoint).
- **Ny tabel med `user_id`?** Giv den `ON DELETE CASCADE`, tilføj den i `exportUserData` og i listen i `me.test.ts` (testen læser `information_schema` og fejler ellers).
- Web efter sletning: `AuthService.forgetSession()`, `ProfileService.clear()`, `ReviewDraftService.clear()` (temaet bliver) → `/login?slettet=1` med dansk bekræftelse.

## Demo, cron, gemte måltider, privatliv og polish (M9)
- Beslutninger: `docs/decisions/M9.md`. Migration `0008_saved_meals` (kun nye tabeller, kørt mod Neon).
- **Demo (F12):** `POST /api/demo/start` (offentlig, `{ localDate? }`) → ny demo-bruger via Better Auths `auth.api.signUpEmail` (email `demo-<hex>@demo.mundfuld.invalid`, tilfældigt kodeord; intet anonymous-plugin, ingen ændring i `auth.ts`) → `is_demo`, `demo_expires_at` = +24 t, sessionens udløb samme tid, mål 2.000 kcal/90 g, 14 dages dagbog i én bulk-insert. Plan i `services/demo-plan.ts` (47 rigtige FCDB-FoodIDs med præcise navne; næring via `nutritionForGrams` fra `foods`). Ændrer du planen: kør `npx tsx --conditions=@mundfuld/source --env-file=.env scripts/export-demo-foods.ts` (fejler ved manglende/omdøbte varer og skriver `test/fixtures/demo-foods.json`).
- Grænser: 5 starter/IP/time (`express-rate-limit`) + højst 200 demo-brugere/time globalt (DB, 503 `DEMO_BUSY`). Demo-brugere har `DEMO_AI_LIMIT` (10) i stedet for `AI_DAILY_LIMIT`. `requireAuth` afviser udløbne demo-brugere (401 `DEMO_EXPIRED`) og sætter `res.locals.isDemo`.
- Web: "Prøv uden at oprette konto" på login; `DemoBanner` i `App` ("Opret rigtig konto" = `DELETE /api/me` + `/signup`). `SessionUser.isDemo` kommer fra get-session.
- **Cron:** `GET /api/cron/demo-cleanup` (03 UTC) og `/api/cron/transcript-cleanup` (03:30 UTC) i `vercel.json`; `Authorization: Bearer $CRON_SECRET` (uden secret: altid 401). Hobby = én gang i døgnet. `CRON_SECRET` er i Vercel (production + preview, Sensitive).
- **Gemte måltider:** `GET/POST /api/saved-meals` (POST `{ name, date, meal }` kopierer dagbogens måltid), `POST /api/saved-meals/:id/log` `{ date, meal }` (via `addEntries`, `logSource 'repeat'`, næring fra de aktuelle fødevarer), `DELETE /api/saved-meals/:id`. Ingen næring gemmes i tabellerne. Maks 50 pr. bruger. Med i eksporten (`savedMeals`).
- `/privatliv` er en rigtig side (tekst i `da.privacy`); samtykketeksten nævner Anthropic og ElevenLabs og linker dertil. Kontakt-email på privatlivssiden (`da.privacy`, afsnit "Kontakt") er Kristians, efter hans ønske 28. nov.
- PWA-manifest `apps/web/public/manifest.webmanifest` (ingen service worker). Global `:focus-visible`. `src/app/a11y.spec.ts` kører axe-core på hovedskærmene (fejler på serious/critical).
- `addEntries`/`copyMeal` spreder `created_at` med 1 ms pr. række, så rækkefølgen bevares.

## Deploy og README (M10)
- Beslutninger: `docs/decisions/M10.md`. Ingen migration.
- README (engelsk, porteføljeversion) med skærmbilleder i `docs/screenshots/` (375 px, `<skærm>-light|dark.png`, hver < 200 KB; ingen GIF). Ret README, når eval-tal, grænser eller stack ændres – hver påstand skal være sand i repoet.
- Evals 27. nov. (tekst, 68 cases): recall 100 %, precision 99 %, gram 98 %, FCDB-match 96 %, $0,17. Billede-evals: `evals/results/2026-11-26-photo.md`. `ParseCallResult.inputDetail` giver cache-opdelingen; prisen står i `PRICES` i `evals/run-evals.ts` (opdatér ved modelskift).
- `vercel.json` "headers": nosniff, Referrer-Policy, X-Frame-Options DENY og Permissions-Policy (kamera/mikrofon kun self) på de statiske sider; hashede bundles caches 1 år (`immutable`). Ingen CSP på den statiske side endnu (inline-scripts) – API'et har helmets CSP.
- Deploy-tjek: `vercel.cmd env ls production` (kun navne), `vercel.cmd crons ls`, og manuelt cron-kald med `CRON_SECRET` læst fra `.env` ind i en variabel (aldrig echo): `curl -H "Authorization: Bearer $CS" https://www.mundfuld.app/api/cron/demo-cleanup` → 200 + JSON.
- Skærmbilleder tages mod produktion med demo-knappen; slet demo-brugeren bagefter med "Opret rigtig konto".

## Beta-features og Garmin (SPEC 15.1)
- Beslutninger: `docs/decisions/beta-garmin.md`. Migration `0009_beta_features_activities` (`profiles.beta_features text[]` + tabellen `activities`) (kørt mod Neon 28. nov.).
- Beta-features: nøgler i `BETA_FEATURES` (`packages/shared/src/beta.ts`, første: `garmin`). `PATCH /api/profile { betaFeatures }` erstatter listen (valideret; ukendte nøgler i databasen droppes ved læsning). Indstillinger har sektionen "Beta-features" (én kontakt pr. feature, tekster i `da.beta`). En features UI vises kun med kontakten slået til. Ny feature: nøgle + `da.beta.features.<nøgle>` (web og app) + ikon i `betaIcons`/`BETA_ICONS`.
- .FIT parses **på enheden** med vores egen minimale FIT-dekoder (`packages/shared/src/fit-decoder.ts`, kun session/activity-felterne; records springes over) i `@mundfuld/shared/fit` (subpath, ikke i index; web lazy chunk). `parseActivityFile` tager .fit eller Garmin Connects .zip ("Eksportér original", fflate). Kun `{ date, startedAt, sport, durationS, kcal }` sendes – aldrig GPS/puls. kcal = `session.total_calories` (kan indeholde hvileforbrænding; mærkes "ifølge uret"), `null` hvis feltet mangler. Lokal dato fra `activity.local_timestamp`.
- API: `GET /api/activities?date=` → `{ activities, burnedKcal }`, `POST /api/activities { activities }` (kræver `garmin`, ellers 403; dubletter på `(user_id, started_at)` springes over og tælles), `DELETE /api/activities/:id`. Med i eksporten og i `me.test.ts`.
- Dagbogen (web + app) med `garmin`: sektionen "Aktivitet" + pladen viser mål + forbrændt ("2.000 + 450 forbrændt", `kcalBudget` i shared). Uden mål kun "x kcal forbrændt".
- Demo-brugere får `garmin` og `DEMO_ACTIVITIES` (10 stk., `source 'demo'`) i `services/demo-plan.ts`.
- Fixtures: `npx tsx scripts/make-fit-fixtures.ts` skriver rigtige .FIT-filer med SDK'ets encoder til `packages/shared/test/fixtures/fit/`. `fit.sdk-crosscheck.test.ts` kræver samme resumé fra SDK'et og vores dekoder. Web/app-specs bruger `@mundfuld/shared/testing/fit` (`packages/shared/test/fit-writer.ts`).
- App: `expo-document-picker` (nyt native modul → **ny EAS-build**) + `File.arrayBuffer()`. Ikke testet på en rigtig telefon endnu.
- **`@garmin/fitsdk` må aldrig blive en runtime-afhængighed:** FIT-licensen tillader brug af protokollen i egen software, men forbyder at distribuere SDK'et (pkt. 2c). Det er kun devDependency i `packages/shared` (fixtures + krydstest).
- "Indsæt din egen Garmin-nøgle" er **ikke bygget** – Garmins Personal API er kun til egne data, ikke til en app med flere brugere (se beslutningsfilen).

## Beta-features fra TODO 8 (sources, refine, multiMeal, whatsMissing, dietGuidelines, offline)
- Beslutninger og Kostråd-research (8.4, godkendt 28. nov.): `docs/decisions/beta-features.md`. Ingen migration. Serverflag læses med `userHasBeta` (`services/beta.ts`).
- **Appen:** `APP_EXTRA_FEATURES` i `apps/mobile/src/lib/extra-features.ts` er de beta-features, appen har UI til (i appen hedder de "Ekstra funktioner"; nøgler uden app-UI vises kun på web). Appen hedder "Mundfuld" (ikke "Mundfuld.app").
- **Appens logning-betaer (28. nov.):** `sources` (`components/source-info.tsx`, ⓘ → ark), `refine` (`log/refine-panel.tsx` + `applyRefine` i `lib/review.ts`), `multiMeal` (`groupRows`/`moveGroup`, grupper flyttes via action sheet, gem med dato/måltid pr. vare), `canteen` (`log/canteen-controls.tsx`, aktivt sted i `lib/place-store.ts` kun i hukommelsen, `components/place-recent.tsx` i søgningen) og `offline` (`lib/offline-queue.ts`: JSON-indeks + JPEG'er i `<documents>/offline-queue/` via expo-file-system, net via expo-network; "Logget uden net" i dagbogen, `/log?ko=<id>`; slettes i `SessionProvider.signOut`). Kontakterne læses med `useBetaFlags()` (`lib/beta-flags.ts`, GET /api/profile ved fokus).
- `sources` (8.1): `GET /api/foods/:id/source` → `FoodSourceInfo` (FCDB FoodID/gruppe/version/DOI eller OFF stregkode/produktside/`fetchedAt`; null = "Ikke oplyst i kilden"). Web: `<app-source-info>` (ⓘ-disclosure) i review, dagbogsdialog, søgning og stregkode.
- `refine` (8.2): `POST /api/log/refine { items, correction, localTime, meal?, aiRequestId? }` → `RefineResult` (ændringsliste: `update_quantity`/`replace_item`/`remove_item`/`add_item`; `index` = placering i `items`). Structured outputs med `REPORT_REFINEMENTS_SCHEMA` + `prompts/refine-food.da.ts`; replace/add matches med `matchItem`. Tæller i AI-grænsen (`input_modes {refine,text}`; tale: `/transcribe` først, rækken overtages → `{refine,voice}`). 403 uden kontakten. `FoodParser.refine` er valgfri (fakes uden den → 502). Web: `RefinePanel` + `applyRefine`, markering 6 s, "Fortryd". Evals: `ret-*` i `cases.jsonl`, kode i `evals/refine.ts` (13/13, $0,032 den 28. nov.).
- `multiMeal` (8.5): kun med kontakten sender parse `multiMeal` → `REPORT_FOOD_ITEMS_MULTI_SCHEMA` + `MULTI_MEAL_INSTRUCTION` i brugerbeskeden (systemprompten og det normale schema er uændrede). `itemWhen` renser offset (0…−7; længere tilbage → i dag + note). `ParseItem.dateOffset?/meal?`; `NewEntriesInput.items[].date?/meal?`. Offset regnes fra i dag; offset 0 = valgt dato. Web: review grupperes (`groupRows`), grupper kan flyttes. Evals: `tid-*` med `multiMeal: true` (17/17 dag/måltid, $0,045).
- `whatsMissing` (8.10): `GET /api/suggestions/protein?date=` → `ProteinSuggestions` (status + tal; tekst fra `da.whatsMissing`, intet Claude-kald). Kandidater = `PROTEIN_FOODS` (FCDB FoodIDs + portion) og favoritter med ≥ 0,1 g protein/kcal; portioner krympes til resterende kcal (≥ halv portion). Ingen kcal tilbage → `no_room`, ingen forslag. Testdata `test/fixtures/protein-foods.json` (rigtige FCDB-rækker).
- `dietGuidelines` (8.4): kostrådenes mængder/citater/URL'er/hentedato i `packages/shared/src/diet-guidelines.ts` (kun de godkendte tal – opfind ingen). Mapping FCDB-gruppe (`foods.category` = "FødevareGruppe") → kostråd + FoodID-undtagelser i `apps/api/src/services/diet-guidelines.ts` (kommentarer med FCDB-navne). `GET /api/diet-guidelines?week=` → `DietGuidelinesWeek` (mandag–søndag; dagsråd = g pr. logget dag, ugeråd = g pr. logget dag × 7; juice højst 100 g/dag; `enough` først fra 4 loggede dage; OFF-varer tælles i `excluded`). 403 uden kontakten. Fuldkorn kan ikke beregnes (kun tekst). Web: `<app-diet-guidelines>` i Historik, neutrale bjælker.

## "Sådan virker AI'en" (TODO 8.11)
- Offentlig side `/saadan-virker-det` (`features/how-it-works/`, ingen guard), linket fra login-footeren og README. Tekster i `da.howItWorks` (funktioner til tal, klar til engelsk i 8.3). axe i `a11y.spec.ts`.
- Alle eval-tal og eksempler kommer fra `eval-summary.json`, som `npm run evals:summary` (`scripts/eval-summary.ts`) laver ud fra nyeste `evals/results/YYYY-MM-DD.md` (tekst) og `YYYY-MM-DD-photo.md`. **Efter en ny eval-kørsel: kør `npm run evals:summary` og commit JSON'en** – `npm test` (`test:scripts`) fejler ellers. Eksempel-cases vælges i `EXAMPLES` i scriptet (note pr. `kind` i `da.howItWorks.examples.notes`); fejl-listen er id'erne på "**Real misses:**"-linjen i resultatfilens noter. Skriv aldrig et eval-tal ind i `da.ts`.
- `offline` (8.12; web og app – appen se "Appens logning-betaer"): uden net (`navigator.onLine` false eller HTTP-status 0) lægges tekst og komprimerede billeder i en IndexedDB-kø (`core/offline/`, `OfflineQueueService`, pr. bruger) med "Gemt – sendes, når du er online". Ved `online`-eventet/åbning af dagbogen sendes køen én ad gangen via det normale `POST /api/log/parse` (oprindelig `localTime`); resultatet venter i køen, til brugeren åbner "Tjek og gem" i dagbogen (`/log?ko=<id>`) og gemmer. `RATE_LIMITED` → bliver i køen med besked. Tale køes aldrig ("Tale kræver net"). **Hele køen slettes** ved log ud, kontosletning og demo → rigtig konto. Ingen service worker, ingen serverændring. Specs: `fake-indexeddb` (devDependency i web) + `core/offline/fake-network.testing.ts`.

## Beta "canteen" (TODO 8.8 Kantine-tilstand)
- Beslutninger: `docs/decisions/beta-canteen.md`. Migration `0010_canteen_places` (tabellen `places` + `diary_entries.place_id` ON DELETE SET NULL) – **ikke kørt mod Neon endnu**.
- Foto-fanerne: kontakten "Kantine/buffet" → multipart `canteen=true` → `CANTEEN_INSTRUCTION` i brugerbeskeden (kun med billede + beta-kontakten; systemprompten er uændret).
- `GET/POST /api/places`, `DELETE /api/places/:id` (POST/DELETE 403 uden kontakten; maks. `PLACES_MAX` 20). `POST /api/diary/entries { placeId? }` (eget sted, ellers 404; sætter `last_used_at`). `GET /api/foods/recent?placeId=` → `{ items, fromPlace }` med stedets varer først. Med i eksporten (`places`, `diaryEntries[].placeId`) og `me.test.ts`.
- Web: `PlaceService` (aktivt sted kun i hukommelsen; det senest brugte vælges, når kontakten slås til), `photo-log.ts` (kontakt, stedvalg, "Gem nyt sted", slet), søgesiden "Seneste fra <sted>" + "Vis seneste fra". Evals: `kantine-*`.

## Fælles aftensmad (beta `household`, TODO 8.6)
- Beslutninger: `docs/decisions/beta-household.md`. Migration `0011_household` (kun nye tabeller) – **ikke kørt mod Neon endnu** (kan blive omnummereret ved merge).
- Tabeller: `households`, `household_members` (PK `user_id` → én husstand pr. bruger), `household_invitations` (kun `token_hash`), `shared_meals` (+ `shared_meal_items`). Alle med `ON DELETE CASCADE`, med i eksporten og i `me.test.ts`.
- `/api/household` (`routes/household.ts`, `services/household.ts`): invitér (beta, maks 3 aktive links, 7 dage, engangs), forhåndsvis/accept med `{ token }` i body (link = `/husstand#<token>`), forlad (virker uden beta), del (`{ date, meal, toUserIds }` – serveren kopierer afsenderens egen dagbog til medlemmer af samme husstand), indgående forslag, accept med egne gram (via `addEntries`, `logSource 'repeat'`), slet (kun afsender/modtager). Forslag udløber efter 3 dage. Maks 6 medlemmer. Demo-brugere: 403.
- Kun fornavn til andre (`householdFirstName` i shared; navn = emailens lokale del → "Mundfuld-bruger"). Aldrig email.
- Rate limits (`AppDeps.household`; tests sætter dem højt): 10 links/time, 30 token-tjek/time, 30 delinger/time pr. bruger.
- Cron `transcript-cleanup` sletter også udløbne links/forslag og husstande med < 2 medlemmer.
- Web: `features/household/` (Indstillinger-sektion, `/husstand`, "Del"-dialog og forslag i dagbogen). App: Indstillinger → Husstand (`settings/household.tsx`, share sheet), forslag + "Del" i dagbogen, invitation via `mundfuld://husstand?t=<token>` eller indsat link (`src/app/husstand.tsx`). Det sendte link er stadig web-linket; universal links kræver Associated Domains + AASA på web (ikke lavet).

## App Store-krav (R1, 28. nov.)
- Beslutninger og kilder: `docs/decisions/r1-compliance.md`; tjekliste, App Privacy-svar, aldersgrænse, review-noter: `docs/app-store.md`.
- Privacy manifest i `app.json` → `ios.privacyManifests` (UserDefaults CA92.1/1C8F.1, FileTimestamp C617.1/3B52.1, SystemBootTime 35F9.1, DiskSpace E174.1/85F4.1; aldrig 0A2A.1 – kun til SDK'er). Ny indsamlet datatype eller nyt required-reason-API → ret både `app.json` og App Privacy-listen.
- Purpose strings siger, at billede/lyd sendes til analyse og ikke gemmes af Mundfuld. Privatlivsteksten (`da.privacy`) skal nævne alt, appen gemmer på enheden (offline-kø, widget).
- Demo hedder "prøveadgang" i appens UI ("Prøv uden konto", Apple 2.2); koden og demo/demo er uændrede. Appen afslutter en demo ét sted: `confirmEndDemo` (`src/lib/demo.ts`) fra dagbogens række og "Log ud". Under iOS 26 (ingen `NativeTabs.BottomAccessory`) har Historik og Indstillinger "Log mad" i navigationsbjælken (`src/lib/log-button.ts`). Log ud rydder app-ikonets quick actions.
- Demo: klienterne viser `da.auth.demoConsent` (også ved demo/demo på web) og sender `consent: true` til `/api/demo/start` (valgfrit på serveren pga. gamle app-builds). demo/demo er ikke App Review-login – review bruger to rigtige konti.
- Beta-featuren `garmin` hedder "Træning fra .FIT-fil" i UI (varemærke, 5.2); nøglen er uændret.

## Database og data
- Én Neon-database (`mundfuld-db`, Frankfurt) deles af lokal udvikling og produktion.
- FCDB-felter = deklarationskolonnerne (kcal 359, protein 317, kulhydrat 318, fedt 141, fibre 168, sukker 245, salt 327); resten i `foods.extra`. Godkendt af Kristian.
- Søgning: `f_unaccent(lower(...))` + pg_trgm (`apps/api/src/services/food-search.ts`). Håndskrevne synonymer vælger standardvaren for et ord og fjerner automatiske synonymer for samme ord.
- Tests bruger PGlite med de rigtige migrationer og `apps/api/test/fixtures/fcdb-sample.json` (rigtige FCDB-rækker – opfind ikke værdier).
- FCDB mangler almindelige frikadeller (svin/kalv) og brun sovs – relevant for AI-matching i M4.
- `data/portion-units.da.csv` har kolonnen `source` (SPEC.md 9.2 eller en OFF-stregkode med pakningsstørrelse). FCDB har selv ingen portionsvægte – tilføj kun enheder med en rigtig kilde.
- "pålæg til 2 skiver ≈ 35 g": `isToppingSlice` (`packages/shared/src/units.ts`, FCDB-grupper i `TOPPING_CATEGORIES`) – kun ordlyd, grammene er de samme. `category` følger med på `FoodCandidate` og `DiaryEntry`. Web: `unitCountText` i `shared/format/units.ts`.
- Næringsværdier under 1 g vises med 2 decimaler (`formatNutrientGrams`/`nutrientGrams`-pipe), fx salt 0,15 g.
- Test søgning med dansk tegn fra Git Bash: brug `%C3%A6` (æ), `%C3%B8` (ø), `%C3%A5` (å) i URL'en; Windows-curl ødelægger æøå i argumenter.

## Mobilapp (M11, trin 11.1–11.4 bygget)
- Beslutninger: `docs/decisions/M11.md`. Plan og resterende trin: SPEC.md 14.1 ("Status").
- `apps/mobile`: Expo SDK 58, Expo Router (`src/app/`), TypeScript strict. **Ikke en npm-workspace** (egen `package-lock.json`); roden ignorerer den i lint/typecheck/test/build. Installér med `npm --prefix apps/mobile ci`.
- `@mundfuld/shared` læses som TS-kilde af Metro (`metro.config.js`: `watchFolders`, alias, `./x.js` → `./x.ts`, `zod/mini` fra appens egen `node_modules`), TypeScript (`paths`) og Jest (`moduleNameMapper` + `jest/resolver.js`). Ingen `file:`-afhængighed. `zod` køres `jitless` i Hermes (`src/lib/zod-setup.ts`).
- Login: `@better-auth/expo` + `expo-secure-store` (`src/lib/auth-client.ts`). API-kald sender cookien selv (`Cookie`-header, `credentials: 'omit'`) i `src/lib/api.ts`; 401 → logget ud lokalt. Serveren: `expo()`-plugin + `mundfuld://` i `trustedOrigins` (`apps/api/src/auth.ts`). `exp://` (Expo Go) er kun betroet med `NODE_ENV=development` → i Expo Go mod produktion afviser serveren "Log ud" (403), men appen sletter cookien lokalt.
- API: `https://www.mundfuld.app`; `EXPO_PUBLIC_API_URL` i `apps/mobile/.env.local` overstyrer (PC'ens LAN-IP, ikke localhost).
- Danske tekster: `apps/mobile/src/i18n/da.ts` (kopi af web-teksterne) – flyttes til `packages/shared` efter M9. Ret begge, hvis en fælles tekst ændres. Farver: `src/theme/tokens.ts` = `apps/web/src/styles.css`.
- **Design (28. nov.):** appen følger `DESIGN-APP.md` (web følger `DESIGN.md`; fælles er kun accent, tallerken og makrofarver). Native tabs (`expo-router/native-tabs`) i `src/app/(tabs)/`: `(diary)`, `history`, `search`, `settings` – hver med egen native stack og stor titel. "Log mad" = fanebjælkens bottom accessory (iOS 26) + plus i dagbogens navigationsbjælke. Ark i rodstakken: `log`, `pick` (Vælg vare), `add` (Tilføj til måltid), `goals` (onboarding/tallerken) som page sheets, `entry` (Ret mængde) som form sheet med detents, `barcode` som full-screen modal; Mål og Kilder skubbes i Indstillinger-stakken (`settings/goals`, `settings/sources`). Søgeskærmen er `src/screens/search-screen.tsx` (`mode` tab/add/pick). Titler og knapper i bjælken via `<Header>` (= `Stack.Title`) og `Stack.Toolbar` med SF Symbols (`sf()` i `components/icon.tsx`); aldrig tekstlinks eller "← Tilbage". Systemskrift med Dynamic Type (`TEXT` i `src/theme/type.ts`), SF Pro Rounded på tallerkenen, `PlatformColor`-farver i `src/theme/tokens.ts`; temavalget sætter `Appearance.setColorScheme`. Inset-grouped lister (`ListGroup`/`ListRow`), native segmented control, swipe + kontekstmenu (`Link.Menu`) på dagbogsrækker, action sheets (`lib/action-menu.ts`), haptik (`lib/haptics.ts`). App-ikonets quick actions i `lib/quick-actions.ts` + `expo-quick-actions`-pluginnet i `app.json`. Jest: `jest/native-mocks.js` erstatter `Stack.Title/Toolbar/SearchBar` (titel = testID `screen-title`, søgefelt = `search-input`), symboler, segmented control og gesture handler. Nye native moduler → nyt EAS-build. `src/lib/secure-store.ts` falder tilbage til localStorage på web, så `npx.cmd expo start --web` kan bruges til skærmbilleder. Butikstekster og tjekliste: `docs/app-store.md`. Web: `app-nav` (top-bar ≥ 768 px, tab-bar på telefon), `<app-icon>`, `<app-back-button>`.
- **Widget (DESIGN-APP.md "Native-only features" 1):** `expo-widgets` + `@expo/ui` (SwiftUI). Widget "I dag" = `MundfuldToday` i `src/widgets/today-widget.tsx` (small: ring + "kcal tilbage"/"kcal spist" + protein; medium: + `Link` "Log mad" → `mundfuld://log?mode=voice`; Lock Screen circular/rectangular/inline; resten åbner appen med `widgetURL`). Funktionen med `'widget'`-direktivet serialiseres og kører i extension'en: ingen hooks, imports eller ydre værdier – alle tekster/tal kommer som props fra `src/lib/widget-data.ts` (kun dagens totaler og mål, **aldrig varenavne**). Filen må kun have relative imports (`initialLayout`-registret bundler den med en resolver, der gør pakke-/alias-imports tomme; tjek med `node node_modules/expo-widgets/scripts/build-layout-registry.mjs <projekt> ios <out.json> <config.json>`). `src/lib/widget-sync.ts` wrapper API-klienten (i `_layout.tsx` → `SessionProvider widget=`): `getDiary(i dag)` skriver widgetten; save/patch/delete/copy/logSavedMeal/saveGoals planlægger et `getDiary(i dag)` efter 1,5 s, som droppes, hvis skærmen selv genindlæser. Tidslinjen nulstiller ved næste lokale midnat. `signOut` (log ud, kontosletning, 401/demo-udløb) og ingen session → logget-ud-widget. Extension `app.mundfuld.widget`, App Group `group.app.mundfuld` – Apple-opsætningen er lavet (interaktivt EAS-build 28. nov., build 7 indsendt), se `docs/app-store.md` "Widget". VoiceOver-sætningen med tal (`summary`) sidder kun på `privacySensitive()`-views, aldrig på hele widgetten. Ikke testet på en telefon endnu.
- Skærme: `index` (dagbog), `search` (inkl. pick-tilstand via `src/lib/pick-store.ts` til review'ets "Søg selv"), `goals`, `log` (+ `src/log/*`: tale, billede, review), `barcode`, `history`, `settings`. Tema-valg i `ThemeProvider` (`src/theme/use-theme.ts`, SecureStore-nøgle `mundfuld.theme`). Beslutninger: `docs/decisions/M11-2.md`, `M11-3.md`, `M11-4.md`.
- Mål gemmes med `PUT /api/profile` (PATCH tager kun `autoSendTranscript`).
- **Kun iOS** (28. nov.): ingen `android`-blok i `app.json`, ingen Android-profil i `eas.json`, ingen `Platform.OS === 'android'`-grene; `export:check` bundler kun iOS. `platforms` er `ios` + `web` (web kun til skærmbilleder).
- Bundle id `app.mundfuld` – permanent efter første butiksbuild; Kristian godkender før trin 11.5.
- EAS-projekt `@kristianmeier/mundfuld` (27. nov.). iOS → TestFlight uden login: `npx.cmd eas-cli@latest workflow:run .eas/workflows/testflight.yml` (credentials og ASC API-nøgle ligger på EAS; `ascAppId` 6840032327 i `eas.json`). `.easignore` i roden holder uploaden lille.
- **Ingen** `eas init`/`eas build`/`eas submit` uden Kristians accept (kræver Apple/Google-konto og opretter projekter eksternt). `eas.json` er kun konfiguration.

### Kommandoer (i `apps/mobile`, eller med `npm --prefix apps/mobile run …` fra roden)
- `npx.cmd expo start` – start Metro; scan QR-koden med iPhone-kameraet. Telefon og PC på samme Wi-Fi (Windows-firewall: tillad Node på private netværk). Ellers `npx.cmd expo start --tunnel`.
- `npm run typecheck` · `npm test` (jest-expo) · `npm run export:check` (bundler iOS med `expo export`) · `npm run check` (alle tre) · `npm run doctor` (expo-doctor).
- Nye native pakker: `npx.cmd expo install <pakke>` (vælger SDK-kompatibel version).

### Prøv appen i Expo Go
1. Første gang: `npm --prefix apps/mobile ci`, og `npx.cmd expo login` (Expo-kontoen `kristianmeier`).
2. Installér **Expo Go** fra App Store, åbn den, tryk på avataren øverst til højre og log ind med samme Expo-konto (påkrævet siden SDK 57).
3. `cd apps/mobile` og `npx.cmd expo start`. Scan QR-koden med Kamera-appen.
4. Opret en konto (eller log ind med din web-konto) → dagbogen → "Log mad" → skriv fx "to rugbrød med leverpostej" → "Find maden" → "Gem i dagbogen". Det er produktionsdata (samme konto som på www.mundfuld.app) og tæller med i AI-grænsen.
5. Siger Expo Go "incompatible SDK version", har butikken endnu ikke Expo Go til SDK 58 – vent på opdateringen. En dev build kræver Apple-kontoen (trin 11.5).

## App Store-build: features.json (28. nov.)
- `apps/mobile/src/config/features.json` styrer, hvilke ekstra funktioner iOS-buildet har: `"off"` (ingen kontakt, ingen UI – også selvom brugeren har slået den til på web), `"optional"` (kontakt under Indstillinger → Ekstra funktioner), `"always"` (altid til, ingen kontakt). App Store v1: kun `sources` = `"always"`, resten `"off"`. Rækken "Ekstra funktioner" skjules, når intet er `"optional"`.
- Filtreringen sker i API-klienten (`src/lib/build-features.ts`, `profileForApp`); PATCH bevarer de web-valgte, skjulte funktioner (`betaFeaturesToSave`). Jest mocker filen med alt `"optional"` (`jest/native-mocks.js`); `build-features.test.ts` tjekker den rigtige fil. Ændr en værdi → nyt EAS-build.
