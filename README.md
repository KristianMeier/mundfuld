# Mundfuld

**A Danish calorie and nutrition tracker where you log a meal by typing it, saying it, photographing it – or a photo plus a spoken comment – and the AI never makes up a single nutrition number.**

<p>
  <img src="docs/screenshots/diary-light.png" width="200" alt="Diary with today's meals, kcal left and protein progress">
  <img src="docs/screenshots/log-text-light.png" width="200" alt="Log food screen with the tabs Tal, Billede, Billede + tale and Skriv">
  <img src="docs/screenshots/review-light.png" width="200" alt="Review screen: two slices of rye bread, liver pâté and coffee matched to FCDB foods">
  <img src="docs/screenshots/diary-dark.png" width="200" alt="Diary in dark mode">
</p>

**[Try the demo →](https://www.mundfuld.app/login)** – press **"Prøv uden at oprette konto"**. You get a throwaway account with 14 days of realistic data (real FCDB foods), 10 AI logs, and everything is deleted after 24 hours. The app is in Danish.

**[How the AI works →](https://www.mundfuld.app/saadan-virker-det)** – a public page (Danish) with the flow, the grounding rule, the latest eval results and the known limitations.

## Why Mundfuld

Logging food by photo or voice is no longer unique – MyFitnessPal, Lifesum, Lose It!, Cronometer, MacroFactor, FatSecret and MyNetDiary all have some form of it. Mundfuld is built around five things they don't do together:

1. **The AI never guesses numbers.** Claude only answers _what_ you ate and _how much_ (names and grams). Every calorie and macro is computed on the server from DTU's official Danish food composition database (FCDB) or Open Food Facts, and every row on the review screen is a named food from those sources. The beta "Hvor kommer tallet fra?" card shows the source values per 100 g.
2. **Built for Danish food and Danish language.** FCDB 6.1 with hand-written Danish synonyms, Danish portion units ("skive rugbrød", "kop", "spsk"), Danish speech-to-text (Scribe with Danish keyterms) and an eval set of everyday Danish sentences.
3. **You approve everything before it is saved.** AI results land on an editable review screen: change amounts, pick another food or remove a row. Weak or missing matches are flagged "Er det rigtigt?" instead of guessed, and nothing reaches the diary until you press "Gem i dagbogen".
4. **Privacy.** Data is stored in the EU (Neon Frankfurt, Vercel `fra1`); no ads, no analytics, no tracking cookies; photos and audio are never stored – they are only passed to Anthropic and ElevenLabs (US companies) for processing.
5. **Free.** No paywall and no subscription: text, voice, photo and photo + voice logging are included for every account, with a fair-use limit of 60 AI logs per user per rolling 24 hours (10 in the demo).

## The problem and the solution

The big calorie apps (MyFitnessPal, Lifesum, Yazio, Lose It!) are built around English and international food. Logging "to skiver rugbrød med leverpostej og rødbeder" means searching for each item, guessing grams and choosing between dozens of user-created entries with wrong numbers. Logging takes too long, so people stop.

In Mundfuld you describe the meal the way you would say it. Claude turns the words (or the photo) into a list of foods and amounts, the backend matches each food against **FCDB** – the official Danish food composition database from DTU – or **Open Food Facts** for barcodes, and you get an editable review list before anything is saved. Danish language, Danish portion units ("skive", "kop", "spsk") and a Danish database throughout.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    W["Angular 22 PWA<br/>image compression ≤ 1568 px<br/>audio recording ≤ 60 s"]
  end
  subgraph Vercel["Vercel – one project, region fra1"]
    S["Static Angular build"]
    F["Express 5 function<br/>api/index.ts → /api/*"]
    C["Vercel Cron<br/>demo-cleanup 03:00 UTC<br/>transcript-cleanup 03:30 UTC"]
  end
  N[("Neon Postgres<br/>Frankfurt<br/>FCDB foods, diary, ai_requests")]
  CL["Claude API<br/>claude-sonnet-5-5<br/>structured outputs"]
  EL["ElevenLabs<br/>Scribe v2 (Danish)"]
  OFF["Open Food Facts<br/>barcodes"]

  W -->|"pages"| S
  W -->|"/api (same origin, cookie)"| F
  F --> N
  F -->|"photo + text → names and grams"| CL
  F -->|"audio → transcript"| EL
  F -->|"barcode lookup (cached 30 days)"| OFF
  C -->|"Bearer CRON_SECRET"| F
```

The main flow (photo + voice): the browser compresses the photo and records the comment → one multipart `POST /api/log/parse` → Scribe transcribes the audio → **one** Claude call with the image and the transcript returns food names and grams → each item is matched against FCDB/OFF → the review screen shows matches, alternatives and "Er det rigtigt?" flags → the user corrects and saves with `POST /api/diary/entries`.

## Why the AI never invents numbers

The model is only allowed to answer _what_ was eaten and _how much_. Everything with a number on it comes from source data.

1. **Grounding rule in the prompt.** The system prompt (`apps/api/src/prompts/parse-food.da.ts`) forbids calories and nutrients outright. User text always goes inside a `<brugerinput>` tag, and instructions inside a photo or text that are not about food are ignored.
2. **Structured output, validated twice.** Claude answers through structured outputs with a fixed JSON schema (`report_food_items`: `name_da`, `search_terms`, `brand`, `unit`, `unit_count`, `grams`, `confidence`). The schema has no field for nutrition, and the answer is validated again with Zod (`ParseToolInput` in `packages/shared`). Invalid output gets one retry, then `AI_BAD_OUTPUT`. Grams outside 1–2000 are not matched but shown as skipped.
3. **Nutrition is computed on the server.** Each item is matched against FCDB (pg_trgm + unaccent search with Danish synonyms) or the Open Food Facts cache. Weak, unrelated or compound-word matches get `match: null` and an "Er det rigtigt?" flag instead of a confident wrong answer, and foods without kcal/protein/carbohydrate/fat are never suggested. Nutrition = `grams / 100 × per-100 g value`, in one shared function (`nutritionForGrams`). Numbers the client sends are ignored.
4. **Snapshot on save.** Diary entries store a copy of the computed nutrition, so history does not change when the food data is updated.

## Evaluation

`npm run evals` runs every case in [`evals/cases.jsonl`](evals/cases.jsonl) through the real model and the same parse → Zod → FCDB matching code as the API. Ranges in the cases are portion sizes, never nutrition values. Scoring: recall = expected foods found; precision = returned foods that were expected (or allowed, like butter on an "ostemad"); grams = amount inside the expected range; FCDB match = matched to an acceptable FCDB food (or correctly flagged where FCDB has none).

**Text** – [2026-11-27](evals/results/2026-11-27.md), `claude-sonnet-5-5`, 68 Danish sentences (food on bread, hot dishes, drinks, brands, snacks, "halvdelen", spoken language, 20 everyday meals, non-food, prompt injection):

| Metric                    | Result                                                                |
| ------------------------- | --------------------------------------------------------------------- |
| Foods found (recall)      | 100 % (114/114)                                                       |
| Correct foods (precision) | 99 % (124/125) ¹                                                      |
| Grams within range        | 98 % (112/114) ¹                                                      |
| Correct FCDB match        | 96 % (78/81)                                                          |
| Non-food → no items       | 100 % (4/4)                                                           |
| Errors                    | 0                                                                     |
| Latency (Claude + match)  | median 2.1 s, max 4.0 s                                               |
| Claude cost               | $0.17 for 68 cases (≈ $0.0025 per log, cached system prompt included) |

¹ One of the misses is a scoring artefact ("te" was paired with "smør, saltet"); without it precision is 100 % and grams 99 %. The scorer has been fixed since. Real misses: "spaghetti med kødsovs" got no confident spaghetti match, "en øl" matched a strong 7–8 % lager, and "æblemand" has no FCDB food.

**Photo and photo + voice** – [2026-11-26](evals/results/2026-11-26-photo.md), 22 cases with the developer's own images of Danish dinners and real voice clips (recorded on an iPhone) sent through Scribe:

| Mode          | Cases | Recall        | Precision    | Grams         | FCDB match    |
| ------------- | ----- | ------------- | ------------ | ------------- | ------------- |
| photo + voice | 13    | 100 % (36/36) | 98 % (48/49) | 92 % (33/36)  | 100 % (16/16) |
| photo only    | 9     | 96 % (22/23)  | 92 % (36/39) | 100 % (22/22) | 100 % (1/1)   |

Honest caveats: 22 photo cases is a small set, and the images are PNG screenshots (≤ 1412 px), not fresh phone-camera photos. 52 % of photo items are flagged "Er det rigtigt?", mostly because FCDB has no ready-made Danish dishes (frikadeller, brown sauce, "boller i karry"), so the user must pick the food – which is the intended behaviour, not a confident guess. Photo amounts are estimates; the review screen is where they get corrected. The evals are run by hand (they cost money) and never in CI.

The public page [/saadan-virker-det](https://www.mundfuld.app/saadan-virker-det) shows the latest text and photo runs. Its numbers and examples are not typed by hand: `npm run evals:summary` derives `apps/web/src/app/features/how-it-works/eval-summary.json` from the committed `evals/results/*.md`, and `npm test` fails if the JSON is out of date.

## Tech stack and key choices

| Layer       | Choice                                                                                                                                                                                                                                  |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend    | Angular 22 (standalone components, signals), Tailwind CSS 4, PWA manifest, light/dark                                                                                                                                                   |
| Backend     | Express 5 + TypeScript as **one** Vercel Function (`api/index.ts`), region `fra1`                                                                                                                                                       |
| Database    | Neon Postgres (Frankfurt) + Drizzle ORM; `pg_trgm` + `unaccent` for Danish search                                                                                                                                                       |
| Auth        | Better Auth, email + password, httpOnly SameSite=Lax session cookie                                                                                                                                                                     |
| AI          | Claude API (`claude-sonnet-5-5`, structured outputs, `effort: low`, prompt caching), ElevenLabs Scribe v2 with Danish keyterms                                                                                                          |
| Shared code | `packages/shared`: Zod schemas (`zod/mini`), nutrition maths, error codes – used by web, API and the mobile app                                                                                                                         |
| Tests       | Vitest for shared, API and web; API tests run against PGlite (Postgres in Node) with the real migrations; axe-core accessibility checks of the main screens; GitHub Actions runs lint, format, typecheck, tests and build on every push |
| Mobile      | Expo SDK 58 / React Native app in `apps/mobile` (work in progress, see below)                                                                                                                                                           |

Choices worth mentioning:

- **4.5 MB request limit → compress in the browser.** Vercel Functions accept at most 4.5 MB per request. Photos are resized to ≤ 1568 px JPEG (which also strips EXIF/GPS) before upload; photo + audio together must stay under 4.3 MB. File types are checked by magic bytes, not MIME type. Photos and audio are never stored.
- **`zod/mini` instead of `zod`.** Classic Zod added ~400 kB to the browser bundle; ESLint forbids importing `zod` in shared and web code.
- **One Vercel project.** The Angular build is the static site and `/api/*` is rewritten to the Express function: same origin, no CORS, one set of environment variables.
- **PGlite instead of Docker** for integration tests, with real FCDB rows as fixtures. Tests never call Claude, ElevenLabs or Open Food Facts.
- **Rate limits with reservation.** 60 AI logs per user per rolling 24 h (10 for demo users), counted in the `ai_requests` table, not in memory. A slot is reserved atomically by a Postgres function (`reserve_ai_request()`, per-user advisory lock) _before_ Claude is called, so parallel requests cannot exceed the limit. A voice log (transcribe, then parse) counts as one. On top: 10 requests per minute per user against bursts, and 5 demo starts per IP per hour plus at most 200 new demo users per hour globally.
- **Cost controls.** Claude runs with `effort: low`, `max_tokens: 2048`, a cached system prompt and a 30 s timeout; Scribe gets at most 100 keyterms (more triggers a 20 s minimum charge) and clips of at most 60 s; Open Food Facts lookups go through a 30-day cache and a token bucket below OFF's limits. Input tokens (including cached prompt tokens) and Scribe seconds are logged per request.

## Privacy and security

Diet data can be health data, so even as a portfolio project Mundfuld asks for explicit consent and 18+ at sign-up, stores data in the EU (Neon Frankfurt, Vercel `fra1`), and never stores photos or audio – they are sent to Anthropic (Claude) and ElevenLabs for processing only. Transcripts are cleared after 30 days by a cron job, and the user can export all their data as JSON or delete the account (cascading delete of everything). The app only tracks: it never asks for weight, height or age. The beta "Garmin activity" reads a .FIT file on the device (browser or phone) and sends only date, sport, duration and the watch's calories to the server – GPS tracks and heart rate never leave the device. Read the full (Danish) privacy page: **[mundfuld.app/privatliv](https://www.mundfuld.app/privatliv)**.

On the technical side: API keys exist only in server environment variables; `helmet` (CSP, HSTS, nosniff, frame options) on the API; every query filters on the user id from the session, never from the request body; all input is validated with Zod; cron endpoints require a bearer secret compared in constant time.

## Run locally

Requires Node 24 and a Postgres database (the project uses Neon); the first migration enables the `pg_trgm` and `unaccent` extensions.

```sh
npm install
cp .env.example .env      # fill in DATABASE_URL, DATABASE_URL_UNPOOLED, AUTH_SECRET, ANTHROPIC_API_KEY,
                          # ELEVENLABS_API_KEY and OFF_USER_AGENT (MOCK_AI=true works without AI keys)
npm run db:migrate        # run the Drizzle migrations
npm run import:fcdb       # import FCDB 6.1 + Danish synonyms and portion units (~1 min, idempotent)
npm run dev               # API on http://localhost:3000, web on http://localhost:4200 (proxies /api)
```

Other commands: `npm test`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`, `npm run evals` (calls the real model – costs money) and `npm run evals:summary` (refreshes the numbers on the public "how it works" page after a new eval run).

**Mobile app:** `apps/mobile` is an Expo / React Native app against the same API with all the web screens (diary, search, text/voice/photo logging with review, barcode, history, settings); store builds are not out yet. It is not an npm workspace: `npm --prefix apps/mobile ci`, then `cd apps/mobile && npx expo start` and open it in Expo Go. Plan and status: [SPEC.md section 14.1](SPEC.md).

## Sources and licences

- **FCDB** – Marija Langwagen, Jette Jakobsen and Anders Poulsen: The Danish Food Composition Database, version 6.1, May 2026, National Food Institute, Technical University of Denmark. https://doi.org/10.11583/DTU.32312844 – licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Nutrition values come from it unchanged; see [data/README.md](data/README.md).
- **Open Food Facts** – barcode products, data under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/). Shown as "Data fra Open Food Facts" in the app.
- **FIT protocol** (Garmin) – .FIT activity files are decoded on the device (beta) by a small decoder of our own; Garmin's FIT SDK is used only in development to generate test files and cross-check the decoder (its licence does not allow redistributing it).

## How this was built

1. **Research with AI.** Existing calorie apps and their pain points for Danish users were researched with an AI assistant; the findings became the problem statement and personas in [SPEC.md](SPEC.md).
2. **Spec first.** [SPEC.md](SPEC.md) describes the product, data model, API, AI pipeline, privacy rules and twelve milestones (M0–M11). It was the starting point for all code.
3. **Built with Claude Code.** Each milestone was implemented by Claude Code, with independent tasks run by parallel agents in separate git worktrees, followed by code reviews, tests written alongside the code, and CI on every push. Decisions made along the way are logged with the reason and how to change them in [docs/DECISIONS.md](docs/DECISIONS.md) and [docs/decisions/](docs/decisions/). Working rules for the agent are in [CLAUDE.md](CLAUDE.md).

<details>
<summary>More screenshots (light and dark)</summary>

| Screen       | Light                                                                            | Dark                                                                                  |
| ------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Login + demo | <img src="docs/screenshots/login-light.png" width="180" alt="Login">             | <img src="docs/screenshots/login-dark.png" width="180" alt="Login, dark">             |
| Log: speak   | <img src="docs/screenshots/log-voice-light.png" width="180" alt="Log by voice">  | <img src="docs/screenshots/log-voice-dark.png" width="180" alt="Log by voice, dark">  |
| Log: photo   | <img src="docs/screenshots/log-photo-light.png" width="180" alt="Log by photo">  | <img src="docs/screenshots/log-photo-dark.png" width="180" alt="Log by photo, dark">  |
| Review       | <img src="docs/screenshots/review-light.png" width="180" alt="Review">           | <img src="docs/screenshots/review-dark.png" width="180" alt="Review, dark">           |
| History      | <img src="docs/screenshots/history-light.png" width="180" alt="Weekly history">  | <img src="docs/screenshots/history-dark.png" width="180" alt="Weekly history, dark">  |
| Settings     | <img src="docs/screenshots/settings-light.png" width="180" alt="Settings">       | <img src="docs/screenshots/settings-dark.png" width="180" alt="Settings, dark">       |
| Barcode      | <img src="docs/screenshots/barcode-light.png" width="180" alt="Barcode scanner"> | <img src="docs/screenshots/barcode-dark.png" width="180" alt="Barcode scanner, dark"> |

</details>
