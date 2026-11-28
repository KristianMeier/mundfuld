# App: beta whatsMissing, dietGuidelines, household, recipes – beslutninger

Bygget 28. nov. 2026 på grenen `app-diary`. Kun `apps/mobile` er ændret – ingen server-, web- eller datamodelændring, ingen nye pakker (bruger `expo-web-browser`, React Natives `Share` og `Alert`, som allerede er med). Ingen nye native moduler → intet nyt EAS-build nødvendigt for selve koden.

| Hvad | Hvorfor | Hvor |
| --- | --- | --- |
| `APP_BETA_FEATURES` = `garmin`, `whatsMissing`, `recipes`, `dietGuidelines`, `household` (SF Symbols `figure.run`, `target`, `list.bullet.clipboard`, `leaf`, `person.2`) | Kun features med app-UI får en kontakt | `src/app/(tabs)/settings/index.tsx`, `components/icon.tsx` |
| Tekster kopieret ordret fra web-`da.ts` (`whatsMissing`, `dietGuidelines`, `household`, `recipes`, `beta.features.*`); nye app-tekster kun for "Indsæt link" (`household.paste*`), `whatsMissing.added`, `household.revokeLabel`, `recipes.ingredients` | Samme ordlyd i begge apps | `src/i18n/da.ts` |
| Rene hjælpere (`suggestionsText`, `invitationTokenFrom`, `scaledUnit`, `recipeTotals` …) i én fil med tests | Samme regler som web-komponenterne | `src/lib/beta-ui.ts` |
| `useBetaFeature()` læser profilen ved fokus | Historik og Søg har ellers ingen profil; en slået-til kontakt ses, når man kommer tilbage | `src/lib/use-beta.ts` |
| Dagbogen læser `betaFeatures` fra den profil, den allerede henter til Garmin | Intet ekstra kald | `(diary)/index.tsx` |
| whatsMissing: sammenklappet sektion, vises kun med proteinmål (som web); "Tilføj" = `POST /api/diary/entries` (`logSource 'search'`, måltid efter klokken, ellers snack) | – | `components/beta/whats-missing.tsx` |
| dietGuidelines: kort i Historik under tabellen, neutrale bjælker i accentfarven, fuldkorn kun som tekst, "For få dage …" under 4 dage; "Læs kostrådet" åbner i in-app-browseren | DESIGN-APP.md: aldrig understregede links | `components/beta/diet-guidelines.tsx` |
| household: Indstillinger → "Husstand" (skubbes i stakken): medlemmer, "Lav invitationslink" → systemets share sheet, ubrugte links med "Træk tilbage", "Forlad husstanden" med native bekræftelse | – | `settings/household.tsx` |
| Dagbog: "Forslag fra din husstand" øverst (½/1/1½/2× som segmented control, gram pr. vare, flueben, måltid, gem/"Nej tak"); "Del" i måltidets ⋯-menu → ark med medlemmer | – | `components/beta/household-suggestions.tsx`, `share-meal-sheet.tsx` |
| **Invitationslinks:** linket, man sender, er stadig web-linket `https://www.mundfuld.app/husstand#<token>` (virker for alle i enhver browser, samme konto). Appen åbner `mundfuld://husstand?t=<token>` og et link, der indsættes under Indstillinger → Husstand ("Har du fået et link?") → skærmen `/husstand` (også uden login: "Log ind … og åbn linket igen"). Tokenet sendes kun i request-body | Universal links kræver Associated Domains (Apple-portal/EAS-capability + `apple-app-site-association` på www.mundfuld.app = webændring) – ikke lavet | `src/app/husstand.tsx`, `_layout.tsx` |
| recipes: "Tilføj opskrift" i Søg-fanens "Gemte måltider" → `recipe`-ark (tekst → review: navn, portioner ±, andre forslag, mængde, slet → "Gem som måltid") | Samme flow som web `/opskrift`; "Søg selv" findes heller ikke på web | `src/app/recipe.tsx` |

## Ikke bygget / kræver mere

- **Universal links** (åbne `https://www.mundfuld.app/husstand#…` direkte i appen): kræver `ios.associatedDomains: ["applinks:www.mundfuld.app"]` i `app.json`, Associated Domains på App ID'et (EAS kan synkronisere den ved næste build) og `/.well-known/apple-app-site-association` på web. Om Expo Router giver `#`-fragmentet videre til skærmen, er ikke undersøgt – ellers skal web-linket også have `?t=`.
- Testet med jest og falske API-svar – **ikke på en rigtig iPhone** (share sheet, in-app-browser, `mundfuld://`-link fra Beskeder).
