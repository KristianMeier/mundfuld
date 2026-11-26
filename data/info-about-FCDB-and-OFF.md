# info-about-FCDB-and-OFF.md

> Supplement til `SPEC.md` (første version). Indeholder alt, hvad vi har fundet ud af om de to datakilder **efter** at SPEC.md blev skrevet.
> **Hvor dette dokument og SPEC.md er uenige, gælder dette dokument.** Se afsnit 4 for de konkrete ændringer.

Sidst opdateret: 26. november 2026.

---

## 1. FCDB – Den Danske Fødevaredatabase (tidligere "Frida")

### 1.1 Hvad er det
- DTU Fødevareinstituttets officielle database over næringsindhold i fødevarer på det danske marked.
- Over 1.400 fødevarer. Opdateres ca. to gange om året.
- Fra og med version 6.1 hedder den **"The Danish Food Composition Database" (FCDB)**. "Frida" er det gamle navn (op til v5.5).
- Navngivning i koden: brug `fcdb` (fx `source = 'fcdb'`, `import-fcdb.ts`). Hvis der allerede er kode med `frida`, må det gerne omdøbes – spørg først, hvis det kræver en migration.

### 1.2 Hvor data kommer fra
- Brugerflade: https://fcdb.fooddata.dk (frida.fooddata.dk viderestiller hertil).
- Download: menu **"Om fødevaredatabasen" → "Download datasæt"** → DTU's dataarkiv (Figshare):
  **https://doi.org/10.11583/DTU.32312844**
- Version: **6.1, maj 2026** (publiceret 9. juni 2026).
- Filer i arkivet:
  | Fil | Licens | Bruges |
  |---|---|---|
  | `FCDB_6.1_Dataset.xlsx` | CC BY 4.0 | **Ja – det er denne, vi importerer** |
  | `FCDB_6.1_Dataset.ods` | CC BY 4.0 | Nej (samme indhold) |
  | `FCDB_6.1_Dokumentation_Dansk.pdf` | © DTU 2026 | Nej – må ikke ligge i repoet |
  | `FCDB_6.1_Documentation_English.pdf` | © DTU 2026 | Nej – må ikke ligge i repoet |
- **Filen er downloadet af udvikleren og ligger i repoet** (under `data/`). Tjek den præcise sti og filnavn.
- Bemærk: Der findes et ældre datasæt i DTU's arkiv (Frida "version 4_1", DOI 10.11583/DTU.29500682). **Brug det ikke.**

### 1.3 Licens og kildeangivelse
- Datasættet er **CC BY 4.0**: må bruges, ændres og videredistribueres – også i en app – **med kildeangivelse**.
- Kildeangivelse, der skal vises i appen (Indstillinger → Kilder), i README og i en `data/README.md`:

  > Marija Langwagen, Jette Jakobsen and Anders Poulsen: The Danish Food Composition Database, version 6.1, May 2026, National Food Institute, Technical University of Denmark. https://doi.org/10.11583/DTU.32312844 – licensed under CC BY 4.0.

- Ved FCDB-varer i UI: lille kilde-badge "FCDB (DTU)".

### 1.4 Git og filen
- SPEC.md sagde, at `data/` er gitignored. Da licensen er CC BY 4.0, **må** `.xlsx`-filen gerne committes (med kildeangivelse i `data/README.md`), hvilket gør projektet nemmere at køre for andre.
- **Spørg udvikleren**, om filen skal committes eller gitignores, før du ændrer `.gitignore`. Hvis den committes: tjek filstørrelsen (over ~50 MB → brug Git LFS eller gitignore).

### 1.5 Filens indhold (ark)
| Ark | Indhold |
|---|---|
| `Readme` | Ophavsret og citation |
| `Data_Table` | Hovedtabel med alle publicerede næringsdata for alle fødevarer |
| `Data_Normalised` | Samme data, normaliseret med kilde/reference pr. værdi |
| `Food` | Beskrivelse af fødevarer inkl. FoodEx2-, LanguaL- og andre koder |
| `FoodGroup` | Fødevaregrupper og hierarki |
| `Parameter` | Næringsstoffer/parametre inkl. EuroFIR- og EFSA-koder |
| `Source` | Referencer inkl. URL |

### 1.6 Import (`scripts/import-fcdb.ts`)
1. **Inspicér først** arkene `Data_Table`, `Food`, `FoodGroup` og `Parameter`: kolonnenavne, datatyper, enheder, hvordan manglende værdier er angivet, og om der er kolonner for både kJ og kcal. **Vis en kort oversigt til udvikleren, før importen skrives færdig.**
2. Læs med `exceljs` eller `xlsx` (SheetJS).
3. Importér pr. fødevare: FoodID, dansk navn, engelsk navn, fødevaregruppe, og pr. 100 g: energi (kcal), protein, kulhydrat, fedt, kostfibre, sukkerarter, salt. Øvrige næringsstoffer i `extra` (jsonb).
4. Find energi i kcal i data. Hvis kun kJ findes: `kcal = kJ / 4,184`. Opfind aldrig værdier.
5. Hvis salt mangler men natrium findes: `salt_g = natrium_mg × 2,5 / 1000`. Ellers `null`.
6. **Idempotent:** upsert på `(source='fcdb', source_id=FoodID)`, så version 6.2 kan importeres oven på 6.1.
7. Gem datasættets version (`6.1`) og DOI i en tabel/config (fx `data_sources`), så appen kan vise "Data fra FCDB v6.1".
8. Synonymer: første led før komma ("Rugbrød, fuldkorn" → "rugbrød") + håndskrevet `data/synonyms.da.csv`.
9. Udskriv en opsummering: antal fødevarer, antal med manglende kcal/protein/kulhydrat/fedt.

---

## 2. OFF – Open Food Facts

### 2.1 Hvad er det
- Gratis, åben database over færdigvarer med stregkode. Drives af en fransk nonprofitorganisation og bygges af frivillige (som Wikipedia).
- Bruges i appen til **stregkodescanning** (F7) og som supplement til søgning (F6).
- Data er under **ODbL**: vis "Data fra Open Food Facts" ved OFF-varer og under Kilder.

### 2.2 Adgang
- **Ingen API-nøgle og ingen konto.** Konto kræves kun for at skrive data til OFF, hvilket vi ikke gør.
- **User-Agent er påkrævet** på alle kald, i formatet `AppName/Version (ContactEmail)`:
  ```
  User-Agent: Mundfuld/0.1 (kontakt@eksempel.dk)
  ```
  Værdien ligger i env `OFF_USER_AGENT`. Den er kun synlig for OFF, ikke for brugerne. Må aldrig hardcodes.

### 2.3 Endpoints
- **Produktopslag på stregkode:**
  ```
  GET {OFF_BASE_URL}/api/v2/product/{stregkode}.json?fields=code,product_name,product_name_da,brands,quantity,countries,nutriments
  ```
  (Testet og virker – se afsnit 3. v3 findes også, men v2 er brugt i test.)
- **Søgning:** `GET {OFF_BASE_URL}/api/v2/search` (strukturerede filtre). Fritekstsøgning findes ikke i v2. OFF henviser til Search-a-licious (search.openfoodfacts.org) til søgning. Verificér i OFF's docs før implementering.

### 2.4 Svarets struktur (relevante felter)
```json
{
  "status": 1,
  "code": "4016241030603",
  "product": {
    "product_name": "Skyr Natur",
    "product_name_da": "…",
    "brands": "Arla",
    "quantity": "450 g",
    "countries": "Germany",
    "nutriments": {
      "energy-kcal_100g": 60,
      "proteins_100g": 10,
      "carbohydrates_100g": 4,
      "sugars_100g": 4,
      "fat_100g": 0.2,
      "salt_100g": 0.14
    }
  }
}
```
- Navn: brug `product_name_da`, ellers `product_name`.
- Næring pr. 100 g ligger i `nutriments` med nøglerne: `energy-kcal_100g`, `proteins_100g`, `carbohydrates_100g`, `sugars_100g`, `fat_100g`, `fiber_100g`, `salt_100g`.
- Tal er JSON-tal med punktum som decimal. Gem som `numeric`; formatér først til dansk (komma) i frontend.
- **Ikke fundet:** HTTP 404 og/eller `status: 0`. Håndtér begge.

### 2.5 Rate limits (pr. IP-adresse)
| Type | Grænse |
|---|---|
| Produktopslag | **15 pr. minut** |
| Søgning | **10 pr. minut** – OFF fraråder brug til "søg mens du skriver" |

- Overskridelse kan give **IP-ban**. Globale grænser kan også give HTTP 503.
- Alle kald går fra vores backend på Vercel → **alle brugere deler kvoten**.
- Krav til implementering:
  1. **Cache** alle opslag i `foods` (`source='off'`, `source_id=stregkode`, `fetched_at`). Slå altid op i cachen først. Opdatér, hvis ældre end 30 dage.
  2. **Token bucket** i backenden: maks 12 produktopslag/min og 8 søgninger/min (under OFF's grænser). Ved overskridelse: fejl `OFF_BUSY` med dansk besked "Prøv igen om et øjeblik".
  3. Håndtér 429 og 503 fra OFF pænt (samme besked, ingen retry-storm).
  4. **Ingen live-søgning i OFF.** Søgefeltet (F6) søger kun i vores egen database (FCDB + cachede OFF-varer). OFF-søgning kun ved klik på "Søg også i Open Food Facts".

### 2.6 Testserver (staging)
- Under udvikling og i tests: `https://world.openfoodfacts.net` i stedet for `https://world.openfoodfacts.org`.
- Kræver **HTTP basic auth: brugernavn `off`, kodeord `off`**.
- Styres med env `OFF_BASE_URL`. Basic auth sendes kun, når `OFF_BASE_URL` indeholder `openfoodfacts.net`.
- Automatiske tests må ikke kalde OFF overhovedet – brug mocks/fixtures (se afsnit 3).

### 2.7 Valgfrit (fase 2)
- OFF anbefaler at downloade data (CSV/JSONL fra world.openfoodfacts.org/data), hvis man skal bruge mere end et par hundrede produkter. Mulighed: importér danske produkter, så stregkodeopslag ikke kræver API-kald. Hold øje med Neons 1 GB-grænse. **Ikke i MVP.**

---

## 3. Testresultater fra en rigtig kørsel (26. nov. 2026)

Kørt med PowerShell mod produktion (`world.openfoodfacts.org`, API v2):

| Stregkode | Resultat | kcal | Protein | Kulhydrat | Sukker | Fedt | Fibre | Salt |
|---|---|---|---|---|---|---|---|---|
| `4016241030603` | Skyr Natur – Arla – 450 g | 60 | 10 | 4 | 4 | 0.2 | **mangler** | 0.14 |
| `5701975303701` | Bio-Skyr natur – Bio Skyr Thise von Senns – 400g | 60 | 11 | 3.5 | 3.5 | 0.2 | **mangler** | 0.15 |
| `0000000000000` | Ikke fundet | – | – | – | – | – | – | – |

**Læring, der skal bygges ind:**
1. **Data kan være forkerte:** Thise er en dansk vare, men står med `countries: "Germany"`. OFF-data er brugerindtastede → review-skærmen (F5) skal altid lade brugeren rette.
2. **Felter mangler ofte** (fx `fiber_100g`). Manglende *sekundære* felter (fibre, sukker, salt) → gem `null`, vis "–", varen kan stadig bruges. Mangler *kcal, protein, kulhydrat eller fedt* → vis "Ufuldstændige næringsdata" og foreslå en anden vare.
3. **Mængdeformat varierer** (`"450 g"` vs `"400g"`). Parse fleksibelt, hvis det skal bruges.
4. Brug disse tre stregkoder som **fixtures** i tests (gem svarene som JSON i `apps/api/test/fixtures/off/`). Lav fixture-svarene ud fra tabellen ovenfor – opfind ikke andre værdier.

---

## 4. Ændringer i forhold til SPEC.md (første version)

Opdatér koden/planen efter disse punkter:

| Sted i SPEC.md | Ændring |
|---|---|
| Overalt "Frida" | Databasen hedder nu FCDB (Den Danske Fødevaredatabase) v6.1. `source`-værdi `'fcdb'` i stedet for `'frida'`. |
| Afsnit 4 (repo) | `scripts/import-frida.ts` → `scripts/import-fcdb.ts`. Tilføj `data/README.md` med kildeangivelse. |
| Afsnit 7 (datamodel) | `foods.source` check: `('fcdb','off','custom')`. Tilføj `data_sources` (navn, version, doi, imported_at). |
| Afsnit 10.1 | Erstattes af afsnit 1 i dette dokument. |
| Afsnit 10.2 | Erstattes af afsnit 2 i dette dokument. |
| F6 (søgning) | Live-søgning **kun** i egen database. OFF-søgning kun på knaptryk. |
| F7 (stregkode) | Cache først, token bucket, håndtér 404/`status: 0`/429/503. |
| Afsnit 11 (sikkerhed) | `OFF_USER_AGENT` må aldrig hardcodes eller logges sammen med brugerdata. |
| Afsnit 12 (test) | OFF-fixtures fra afsnit 3. Ingen OFF-kald i automatiske tests. |
| Afsnit 16 (README) | Kilder: FCDB v6.1 (CC BY 4.0, fuld kildeangivelse) og Open Food Facts (ODbL). |
| Afsnit 17 (env) | Tilføj `OFF_BASE_URL` (se nedenfor). |

### 4.1 Miljøvariabler (nye/ændrede)
```
OFF_USER_AGENT="Mundfuld/0.1 (kontakt@eksempel.dk)"   # udviklerens projekt-e-mail
OFF_BASE_URL=https://world.openfoodfacts.net          # udvikling: staging (basic auth off/off)
# Produktion (Vercel): OFF_BASE_URL=https://world.openfoodfacts.org
OFF_LOOKUPS_PER_MIN=12
OFF_SEARCHES_PER_MIN=8
```
Opdatér `.env.example`.

### 4.2 Hvis noget allerede er bygget
- Er M1 (database + import) allerede i gang med Frida-navngivning eller et andet filformat: stop, vis udvikleren hvad der skal ændres, og foreslå en migration.
- Skriv ikke import-koden færdig, før arkene i `FCDB_6.1_Dataset.xlsx` er inspiceret og vist for udvikleren (afsnit 1.6, punkt 1).
