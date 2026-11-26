# CLAUDE.md – Mundfuld

Dansk kalorieapp: log mad med billede, tale eller begge dele. AI genkender mad og mængder; næringsværdier kommer altid fra FCDB (DTU) og Open Food Facts.

**Læs `SPEC.md` før du gør noget.** Den er den fulde specifikation.
**`data/info-about-FCDB-and-OFF.md` går forud for SPEC.md** for alt om FCDB (tidligere "Frida") og Open Food Facts.
Læs også `C:\Users\kmia\Documents\Kristian\DEV-SETUP.md` (værktøjer, logins, Windows-faldgruber).

## Stack
Angular 22 (apps/web) · Express 5 + TypeScript (apps/api) · Neon Postgres (Frankfurt) + Drizzle · Claude API · ElevenLabs Scribe v2 · **ét** Vercel-projekt (`api/index.ts` = Express-funktion, region `fra1`) · npm workspaces · Zod-schemas (`zod/mini`) i packages/shared.

## Regler
- Byg én milepæl ad gangen (SPEC.md afsnit 14) og stop for godkendelse mellem dem.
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
- `npm run evals` – kør AI-evals (koster API-kald) (M4)

## Database og data
- Én Neon-database (`mundfuld-db`, Frankfurt) deles af lokal udvikling og produktion.
- FCDB-felter = deklarationskolonnerne (kcal 359, protein 317, kulhydrat 318, fedt 141, fibre 168, sukker 245, salt 327); resten i `foods.extra`. Godkendt af Kristian.
- Søgning: `f_unaccent(lower(...))` + pg_trgm (`apps/api/src/services/food-search.ts`). Håndskrevne synonymer vælger standardvaren for et ord og fjerner automatiske synonymer for samme ord.
- Tests bruger PGlite med de rigtige migrationer og `apps/api/test/fixtures/fcdb-sample.json` (rigtige FCDB-rækker – opfind ikke værdier).
- FCDB mangler almindelige frikadeller (svin/kalv) og brun sovs – relevant for AI-matching i M4.
- Test søgning med dansk tegn fra Git Bash: brug `%C3%A6` (æ), `%C3%B8` (ø), `%C3%A5` (å) i URL'en; Windows-curl ødelægger æøå i argumenter.
