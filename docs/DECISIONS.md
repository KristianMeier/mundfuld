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
