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
- `npm run db:migrate` – kør migrationer (M1)
- `npm run import:fcdb` – importér FCDB fra `data/` (M1)
- `npm run evals` – kør AI-evals (koster API-kald) (M4)
