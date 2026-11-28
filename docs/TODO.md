# TODO.md – Mundfuld.app

Sidst opdateret: 28. november 2026, efter en gennemgang af mundfuld.app (logget ind, desktop-browser). Nye features tilføjet i afsnit 8.

Prioritet: **P1** = før appen vises til nogen · **P2** = før porteføljen er færdig · **P3** = senere / fase 2

---

## 0. Ryd op efter testen

- [ ] Slet testindgangene fra lørdag 28. nov., frokost (rugbrød, leverpostej, kaffe, letmælk – 273 kcal). De blev oprettet under gennemgangen.

---

## 1. Beslutninger du skal tage (afvigelser fra SPEC.md)

Claude Code har bygget nogle ting anderledes end SPEC.md. Det kan være fine valg, men de skal besluttes bevidst.

- [ ] **P1 – Onboarding og beregnede mål (F2) mangler.** Appen spørger ikke om køn, alder, højde, vægt eller aktivitetsniveau – man skriver selv kcal og protein. Privatlivssiden siger det med vilje ("Vi spørger ikke om din vægt …").
  - Mulighed A: Behold (simplere og mere privat) → opdatér SPEC.md, så den passer.
  - Mulighed B: Byg onboarding som i SPEC (BMR/TDEE, makroer, sikkerhedsgrænser) → opdatér privatlivssiden.
- [x] **P1 – Sikkerhedsgrænse på kaloriemål.** Uanset valget ovenfor: tjek hvad der sker, hvis man skriver fx 600 kcal under "Dine mål". SPEC kræver, at appen aldrig foreslår under 1.200/1.500 kcal og viser en venlig tekst.
  - _28. nov.:_ Var allerede på plads: web viser "Vi tillader ikke et mål under 1.200 kcal …" ved feltet og gemmer intet; API svarer 400 med dansk besked; databasen har et check (1.200–6.000). Nu med tests for 600 kcal, og fejlteksten er koblet til feltet (`aria-describedby`).
- [ ] **P2 – Mål for kulhydrat og fedt.** Dagbogen viser kun mål for protein (`9,8 / 128 g`). Kulhydrat og fedt vises uden mål. SPEC F3 ønsker tre bjælker med spist/mål. Beslut: tilføj mål eller drop det bevidst.
- [ ] **P2 – Vægt (F9) mangler helt.** Ingen side til at logge vægt og ingen graf. Hænger sammen med beslutningen om onboarding. Uden vægt kan adaptivt kalorieforbrug (fase 2) ikke bygges.

---

## 2. Fejl og forbedringer fundet i testen

- [x] **P1 – Salt afrundes forkert.** Thise Bio-Skyr har `salt_100g: 0.15` i Open Food Facts, men appen viser "Salt 0,2 g". Vis salt med 2 decimaler (eller afrund ikke værdier under 1 g til 1 decimal).
  - _28. nov. (web):_ Næringstabellerne (stregkode, kildekort) viser værdier under 1 g med 2 decimaler (`formatNutrientGrams`). Appen mangler endnu.
- [x] **P2 – Enhed på pålæg.** Leverpostej vises som "2 skiver ≈ 35 g". "Skiver" passer til brød, ikke pålæg. Fx "pålæg til 2 skiver ≈ 35 g" eller "2 portioner".
  - _28. nov. (web):_ "pålæg til 2 skiver ≈ 35 g" for FCDB-grupperne i `TOPPING_CATEGORIES` (`packages/shared/src/units.ts`); API'et sender `category` på kandidater og dagbogsindgange. Ost og fisk beholder "skiver". Appen mangler endnu.
- [x] **P2 – Portionsenheder for almindelige FCDB-varer.** Skyr fra FCDB har kun generiske enheder (gram, spsk, tsk, kop, glas). Tilføj fx "bæger (450 g)" for skyr, "stk" for æg osv. i `portion_units`. (OFF-varer får allerede "pakke (400 g)" – godt.)
  - _28. nov.:_ "bæger (450 g)" for "Skyr, 0.2 % fedt" (kilde: Arla Skyr Natur 450 g i OFF). "stk" (60 g) for de fire rå hønseæg fandtes allerede. CSV'en har nu en `source`-kolonne; flere enheder kun med en rigtig kilde (FCDB selv har ingen portionsvægte).
- [x] **P2 – Tilgængelighed i Indstillinger.** Flere knapper og links ser ud til at mangle tilgængelige navne (fx linket til "Ret mål", knapperne under "Dine data" og linket til Privatliv), og kontakten "Send automatisk" læses som "on". Tjek med en skærmlæser eller axe DevTools.
  - _28. nov. (web):_ Eksplicitte navne (`aria-labelledby`) og beskrivelser (`aria-describedby`) på links og knapper; kontakterne har `for`/`id`, navn og `aria-checked`. Testet i `a11y.spec.ts` – ikke prøvet med en rigtig skærmlæser.
- [ ] **P2 – Kontakt i privatlivspolitikken.** Der står "skriv via supportlinket, når det er klar". Tilføj en kontakt-e-mail (fx projekt-mailen) før appen deles.

---

## 3. Ikke testet endnu (kræver dig eller en telefon)

- [ ] **P1 – Test på mobil** (Chrome på Android og Safari på iPhone): hele flowet, især tale, foto og foto + tale. Gennemgangen er kun lavet på desktop.
- [ ] **P1 – Tale:** optag "to rugbrød med leverpostej", tjek transskription og at "Send automatisk" virker.
- [ ] **P1 – Foto og foto + tale:** tag et billede af en tallerken; tjek at billedet komprimeres (under 4,5 MB) og at "jeg spiste kun halvdelen" påvirker grammene.
- [ ] **P1 – Kamera-scanning af stregkode** (manuel indtastning virker).
- [ ] **P1 – Demo-tilstand (F12):** log ud (eller brug et privat vindue) og tryk "Prøv uden at oprette konto". Tjek seed-data, AI-grænse på 10 og banneret om 24 timer.
- [ ] **P2 – Opret konto fra bunden:** samtykke, 18+-bekræftelse, første besøg.
- [ ] **P2 – Eksportér mine data:** åbn JSON-filen og tjek at alt er med.
- [ ] **P2 – Slet konto:** test med en testkonto (ikke din egen).
- [ ] **P2 – Lys tema:** gennemgået i mørkt tema; tjek kontrast i lyst.
- [ ] **P2 – Rate limits:** hvad sker der, når AI-grænsen (60/døgn) eller Open Food Facts-grænsen nås?

---

## 4. Det der virker (testet 28. nov.)

Bare til orientering – ingen handling.

- Dagbog med dato-navigation, kcal tilbage, protein/kulhydrat/fedt og fire måltider
- "Log mad" med fire faner: Tal, Foto, Foto + tale, Skriv
- Tekst-logning: "2 rugbrød med leverpostej og en kop kaffe med mælk" → 4 korrekte FCDB-varer, note om antagelser, 273 kcal
- Review-skærm: skift vare (5 alternativer + "Søg selv"), ret mængde i enheder, slet, tilføj manuelt, vælg måltid
- Ikke-mad ("jeg gik en lang tur i skoven") → "Vi fandt ikke noget mad" + Prøv igen / Søg manuelt
- Redigér indgang i dagbogen (mængde, måltid, slet)
- "Samme som i går" og "Gem som måltid"
- Søgning: lokal søgning i FCDB + cachede OFF-varer, knap til "Søg også i Open Food Facts", Seneste, Favoritter (☆), Gemte måltider
- Stregkode: manuel indtastning → OFF-opslag med fuld næringstabel, advarsel om frivilligt indtastede data, enheden "pakke"
- Historik: ugegraf mod målet, gennemsnit og dagstabel
- Indstillinger: mål, Send automatisk, tema (system/lys/mørk), eksport, log ud, slet konto, kildeangivelse for FCDB 6.1 og OFF
- Privatlivspolitik på dansk (databehandlere, EU-hosting, sletning efter 30 dage, demo slettes efter 24 timer)

---

## 5. Positionering (efter konkurrentgennemgang)

AI-logning med foto og tale er ikke længere unikt – MyFitnessPal, Lifesum, Lose It!, Cronometer, MacroFactor, FatSecret og MyNetDiary har det alle. Mundfuld skal derfor sælges på det, de andre ikke gør:

- [ ] **P2 – Skriv positioneringen ind i README og på en forside/landing page:** (README: ✅ 28. nov., afsnittet "Why Mundfuld". Forside/landing page mangler.)
  1. **AI'en gætter ikke på tal.** Den finder varer og mængder; næringsværdierne kommer altid fra DTU's officielle database eller Open Food Facts – og du ser kilden på hver vare.
  2. **Bygget til dansk mad og dansk sprog** (FCDB, danske portioner som "skive rugbrød").
  3. **Du godkender alt, før det gemmes** (review-skærmen). Flere anmeldelser af Lifesums AI-skift klager over netop manglende kontrol og præcision.
  4. **Privatliv:** EU-hosting, ingen reklamer, ingen sporing, billeder og lyd gemmes aldrig.
  5. **Gratis** – AI-funktionerne er bag betalingsmur hos de fleste konkurrenter.
- [ ] **P3 – Overvej en "før/efter"-sammenligning** i README: samme måltid logget i Mundfuld vs. MyFitnessPal (tid og nøjagtighed).

---

## 6. Portefølje (SPEC afsnit 16)

- [ ] **P2 – README** med: én sætning + GIF af "foto + tale → review → gemt", link til demoen, problem/løsning, arkitekturdiagram (Mermaid), "Hvorfor AI'en ikke opfinder tal", eval-resultater, tech stack, privatliv, kom-i-gang, kilder, og hvordan projektet blev til (research med AI → spec → Claude Code).
- [ ] **P2 – Kør AI-evals** (`npm run evals`) og læg resultattabellen i README. Tjek at testsættet har mindst 40 danske cases.
- [ ] **P2 – Skærmbilleder** fra mobil i både lyst og mørkt tema.
- [ ] **P3 – Kort case-side eller LinkedIn-opslag** om projektet.

---

## 7. Data og konfiguration

- [ ] **P1 – Beslut om `FCDB_6.1_Dataset.xlsx` skal committes** (tilladt under CC BY 4.0 med kildeangivelse i `data/README.md`) eller gitignores.
- [ ] **P1 – Tjek at `OFF_BASE_URL` peger på produktion** (`https://world.openfoodfacts.org`) på Vercel, og staging (`.net`) lokalt.
  - _28. nov.:_ Lokalt er det `.net` ✓. På Vercel findes `OFF_BASE_URL` kun i Production og er hemmelig, så værdien kan ikke læses – tjek den selv i Vercel-dashboardet (eller sæt den igen). Preview har ingen `OFF_BASE_URL`, så stregkode virker ikke på preview-deploys.
- [ ] **P2 – Opdatér SPEC.md,** så den passer til beslutningerne i afsnit 1 (ellers bygger Claude Code videre efter den gamle plan).
- [ ] **P3 – Ny FCDB-version:** DTU opdaterer ca. to gange om året (v6.2 er annonceret). Kør importen igen, når den kommer.

---

## 8. Nye features

Rækkefølgen er den anbefalede byggerækkefølge. Hver feature er færdig, når alle acceptkriterier er opfyldt og testet. Grundregel fra SPEC.md gælder stadig: **AI'en må aldrig opfinde næringsværdier.**

### 8.1 "Hvor kommer tallet fra?" – P2 · indsats S

Gør grounding-princippet synligt for brugeren.

- [ ] Et lille ⓘ-ikon ved næringsværdier (review-skærm, dagbogsdialog, søgeresultat, stregkodevisning) åbner et kildekort.
- [ ] FCDB-vare: viser "Den Danske Fødevaredatabase v6.1 (DTU)", FoodID, fødevaregruppe og link til https://doi.org/10.11583/DTU.32312844.
- [ ] Open Food Facts-vare: viser stregkode, link til produktsiden på openfoodfacts.org, tidspunkt for seneste opslag (`fetched_at`) og teksten "Data er indtastet af frivillige – tjek gerne pakken".
- [ ] Manglende værdier vises som "Ikke oplyst i kilden" – aldrig 0.
- [ ] AI-vare på review-skærmen viser desuden: "AI'en fandt varen og mængden – tallene kommer fra kilden ovenfor."
- [ ] Tilgængeligt: kortet kan åbnes og lukkes med tastatur og har et beskrivende navn til skærmlæsere.

### 8.2 Ret med stemmen eller tekst på review-skærmen – P2 · indsats M

- [ ] Knap "Ret med stemme" (+ tekstfelt) på review-skærmen. Eksempler: "nej, det var sødmælk", "kun én skive", "fjern kaffen", "tilføj en banan".
- [ ] Backend: nyt endpoint `POST /api/log/refine` med den nuværende liste + rettelsen. Claude returnerer en **ændringsliste** via tool use (`update_quantity`, `replace_item`, `remove_item`, `add_item`) – ikke en ny liste fra bunden.
- [ ] `replace_item`/`add_item` matches mod FCDB/OFF med samme matching som `/api/log/parse`. Claude vælger aldrig næringsværdier.
- [ ] Ændrede rækker fremhæves kort, så brugeren kan se, hvad der skete. "Fortryd" gendanner listen før rettelsen.
- [ ] Rettelser tæller med i AI-grænsen (60/døgn, demo 10).
- [ ] Mindst 10 nye eval-cases for rettelser i `evals/cases.jsonl`.

### 8.3 Engelsk sprog – P2 · indsats S–M

Så udenlandske rekrutterer kan prøve appen.

- [ ] Sprogvælger (Dansk/English) i Indstillinger **og** på login/demo-siden. Valget gemmes i profilen (og localStorage for ikke-loggede brugere).
- [ ] Runtime-oversættelse (fx Transloco) – ikke en separat build pr. sprog. Alle tekster flyttes fra `da.ts` til oversættelsesfiler.
- [ ] Fødevarenavne: brug FCDB's engelske navn (`name_en`), når sproget er engelsk; fallback til dansk.
- [ ] Talformat og datoer følger sproget (`en-GB`: punktum som decimal).
- [ ] Tale: ElevenLabs Scribe får sprogkode efter valget (`da`/`en`). Claude-noten (`note`) skrives på brugerens sprog. Prompten skal stadig forstå danske madord.
- [ ] Privatlivspolitik og kildeangivelser findes på begge sprog.
- [ ] Demo-tilstanden kan startes direkte på engelsk (fx `/demo?lang=en`).

### 8.4 Sammenligning med De officielle Kostråd – P2 · indsats M

Bygget som beta `dietGuidelines` (`docs/decisions/beta-features.md`). Fuldkorn kan ikke beregnes ud fra FCDB og vises kun som tekst.
Den stærkeste danske vinkel – ingen udenlandsk konkurrent har det.

- [x] **Hent kostrådene fra den officielle kilde** (Fødevarestyrelsen, altomkost.dk) og gem de anbefalede mængder i en config-fil med kilde og dato. **Opfind ingen grænseværdier** – vis udvikleren tallene, før de bruges.
- [x] Afgræns til de kostråd, der kan beregnes ud fra FCDB's fødevaregrupper (fx fuldkorn, fisk, grøntsager og frugt). Dokumentér mapping fra FCDB-fødevaregrupper til kostråd i koden.
- [x] Ny visning under Historik: "Ugen og kostrådene" med neutrale bjælker (ingen rød farve, ingen "du har fejlet").
- [x] Tekst ved hver bjælke forklarer kostrådet kort og linker til kilden.
- [x] Kan slås fra i Indstillinger.
- [x] Vises kun, når der er logget mindst 4 dage i ugen (ellers "For få dage til at sige noget").

### 8.5 Flere måltider og tidspunkter i én besked – P3 · indsats S

- [ ] Claude returnerer pr. vare et valgfrit `date_offset` (0 = i dag, −1 = i går) og `meal`, udledt af ord som "i går aftes", "til morgenmad", "i frokost".
- [ ] Review-skærmen grupperer varerne efter dag/måltid, og hver gruppe kan flyttes.
- [ ] Uden tidsangivelse bruges den valgte dato og måltid som i dag.
- [ ] Maks 7 dage tilbage; længere tilbage → note "Jeg har lagt det på i dag – ret datoen, hvis det er forkert".
- [ ] Eval-cases med tidsangivelser.

### 8.6 Fælles aftensmad – P3 · indsats M

- [x] Brugere kan forbinde sig som "husstand" via et invitationslink (begge skal acceptere). Beta `household`, se `docs/decisions/beta-household.md` (web; appen mangler).
- [x] Ved gem af et måltid: "Del med [navn]". Modtageren får måltidet som forslag i sin dagbog og retter sin egen portion, før det gemmes. Intet gemmes i en andens dagbog uden accept.
- [x] Forbindelsen kan fjernes når som helst. Privatlivspolitikken opdateres.

### 8.7 Opskrift → portion – P3 · indsats M

(Var tidligere i fase 2.)

- [x] Indsæt opskrift som tekst (link er valgfrit og kun hvis siden kan hentes lovligt). Kun tekst – link er ikke bygget (beta `recipes`, `docs/decisions/beta-recipes.md`).
- [x] Claude udtrækker ingredienser + mængder + antal portioner; hver ingrediens matches mod FCDB/OFF og vises i en review-liste som ved logning.
- [x] Næring pr. portion = summen af ingredienser ÷ portioner. Gemmes som gemt måltid.

### 8.8 Kantine-tilstand – P3 · indsats S

- [x] Valgfri knap "Kantine/buffet" på Foto-fanen, der tilføjer kontekst til prompten (typiske danske kantineretter, buffet-portioner).
- [x] Brugeren kan gemme en kantine som sted; varer logget fra stedet vises først under "Seneste" næste gang.

### 8.9 Del til Mundfuld (Web Share Target) – P3 · indsats M

- [ ] PWA-manifestet registrerer Mundfuld som delingsmål for billeder, så man kan dele et madbillede fra galleriet direkte til Foto-fanen.
- [ ] **Verificér browserunderstøttelse før bygning** (forventet: Android/Chrome med installeret PWA; iOS Safari understøtter det formentlig ikke). Skjul funktionen, hvor den ikke virker.

### 8.10 "Hvad mangler jeg i dag?" – P3 · indsats S

- [ ] Når proteinmålet ikke er nået: 3 forslag fra FCDB (og brugerens egne favoritter) med høj protein pr. kcal, der passer inden for de resterende kalorier.
- [ ] Tallene beregnes i backenden fra FCDB. Claude må kun formulere teksten.
- [ ] Ingen forslag, hvis der ikke er kalorier tilbage – aldrig opfordring til at spise mindre.

### 8.11 Offentlig side "Sådan virker AI'en" – P3 · indsats S

- [x] Side på `/saadan-virker-det` (linket fra login og README) med: flowdiagram, grounding-princippet, seneste eval-resultater (indlæses fra `evals/results`), eksempler på svære cases og kendte begrænsninger. (28. nov.: `features/how-it-works/`, tal fra `eval-summary.json` via `npm run evals:summary`.)
- [ ] Findes på dansk og engelsk (afhænger af 8.3).

### 8.12 Log uden net – P3 · indsats M

- [x] Når der ikke er net: tekst og komprimerede billeder lægges i en kø (IndexedDB) med besked "Gemt – sendes, når du er online". (Beta `offline`, web; appen mangler.)
- [x] Køen sendes automatisk, når nettet er tilbage, og brugeren får review-skærmen som normalt. (Fra dagbogens "Logget uden net" → "Tjek og gem".)
- [x] Tale kræver net (Scribe) – vis det tydeligt.

---

## 9. Fase 2 (SPEC afsnit 15)

- [ ] **P3 – Garmin:** upload af .FIT-fil (hovedvej), "indsæt egen nøgle" (beta, krypteret), demo-data.
- [ ] **P3 – Adaptivt kalorieforbrug** (som MacroFactor) – kræver vægtlogning (afsnit 1).
- [ ] **P3 – Ugentlig AI-opsummering** baseret på egne tal.
- [ ] **P3 – Import af danske OFF-produkter** fra OFF's dataeksport, så stregkoder ikke kræver API-kald.
