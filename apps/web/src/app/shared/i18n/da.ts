/** FIT sport enum names (as the FIT SDK spells them) → Danish, for activities. */
const SPORTS: Partial<Record<string, string>> = {
  running: 'Løb',
  walking: 'Gåtur',
  cycling: 'Cykling',
  eBiking: 'Elcykel',
  swimming: 'Svømning',
  hiking: 'Vandretur',
  training: 'Træning',
  fitnessEquipment: 'Fitness',
  rowing: 'Roning',
  crossCountrySkiing: 'Langrend',
  alpineSkiing: 'Skiløb',
  tennis: 'Tennis',
  soccer: 'Fodbold',
  yoga: 'Yoga',
  hiit: 'HIIT',
  multisport: 'Multisport',
};

/** All user-facing Danish UI text lives here (SPEC.md section 18). */
export const da = {
  appName: 'Mundfuld.app',
  tagline: 'Log din mad med billede, tale eller tekst.',
  theme: {
    label: 'Tema',
    system: 'System',
    light: 'Lys',
    dark: 'Mørk',
  },
  common: {
    next: 'Næste',
    back: 'Tilbage',
    loading: 'Et øjeblik…',
    retry: 'Prøv igen',
    genericError: 'Noget gik galt. Prøv igen om lidt.',
    networkError: 'Vi kunne ikke få forbindelse. Tjek dit internet og prøv igen.',
  },
  auth: {
    loginTitle: 'Log ind',
    signupTitle: 'Opret konto',
    name: 'Fornavn',
    email: 'Email',
    password: 'Kodeord',
    passwordHint: 'Mindst 10 tegn.',
    consent:
      'Jeg giver samtykke til, at Mundfuld.app behandler mine kostdata, som kan være helbredsoplysninger. Det, jeg skriver, siger eller tager billeder af, sendes til Anthropic (Claude) og ElevenLabs for at finde maden – billeder og lyd gemmes ikke. Jeg kan altid eksportere eller slette mine data.',
    consentPrivacyLink: 'Læs hvordan vi behandler dine data',
    adult: 'Jeg er mindst 18 år.',
    loginButton: 'Log ind',
    signupButton: 'Opret konto',
    toSignup: 'Har du ikke en konto? Opret en',
    toLogin: 'Har du allerede en konto? Log ind',
    or: 'eller',
    demoButton: 'Prøv uden at oprette konto',
    demoStarting: 'Gør demoen klar…',
    demoConsent:
      'Demoen viser 14 dages eksempeldata og slettes efter 24 timer. Det, du skriver, siger eller tager billeder af, sendes til Anthropic (Claude) og ElevenLabs for at finde maden – billeder og lyd gemmes ikke. Når du starter demoen, bekræfter du, at du er mindst 18 år, og giver samtykke til det.',
    demoFailed: 'Demoen kunne ikke starte. Prøv igen om lidt.',
    /** demo / demo in the login form: the same consent text, confirmed before the demo starts. */
    demoConfirmTitle: 'Start demoen?',
    demoConfirmStart: 'Start demoen',
    demoConfirmCancel: 'Annuller',
    logout: 'Log ud',
    google: 'Fortsæt med Google',
    apple: 'Fortsæt med Apple',
    socialStarting: 'Åbner…',
    socialConsentNote: 'Med Google eller Apple beder vi om dit samtykke på næste side.',
    consentTitle: 'Før du går i gang',
    consentIntro:
      'Mundfuld.app behandler det, du logger, som kan være helbredsoplysninger. Sæt kryds i begge felter for at fortsætte.',
    consentButton: 'Fortsæt',
    consentSaving: 'Gemmer…',
    brand: {
      headline: 'Sig, hvad du spiste. Mundfuld finder kalorierne.',
      voice: 'Tal, skriv eller tag et billede',
      photo: 'Scan stregkoden på varer fra butikken',
      data: 'Næringsværdier fra Fødevaredatabanken (DTU)',
      footer: 'Lavet i Danmark',
    },
    errors: {
      required: 'Udfyld feltet.',
      email: 'Skriv en gyldig email.',
      passwordShort: 'Kodeordet skal være mindst 10 tegn.',
      consentRequired: 'Du skal give samtykke for at oprette en konto.',
      adultRequired: 'Du skal være mindst 18 år.',
      userExists: 'Der findes allerede en konto med den email. Prøv at logge ind.',
      invalidLogin: 'Forkert email eller kodeord.',
      tooMany: 'For mange forsøg. Vent lidt og prøv igen.',
      socialFailed: 'Det lykkedes ikke at logge ind med Google eller Apple. Prøv igen.',
      accountNotLinked: 'Der findes allerede en konto med den email. Log ind med email og kodeord.',
    },
  },
  goals: {
    title: 'Vil du sætte et dagligt mål?',
    intro:
      'Mundfuld.app er til at holde styr på, hvad du spiser. Et mål er helt frivilligt – du kan altid ændre det senere.',
    editTitle: 'Dine mål',
    kcal: 'Kalorier pr. dag (kcal)',
    kcalHint: 'Fx 2.000. Lad feltet stå tomt, hvis du ikke vil have et mål.',
    protein: 'Protein pr. dag (g)',
    proteinHint: 'Valgfrit. Fx 120.',
    save: 'Gem mål',
    skip: 'Spring over',
    saved: 'Gemt ✓',
    errors: {
      kcalLow:
        'Vi tillader ikke et mål under 1.200 kcal om dagen. Tal med din læge, hvis du har brug for et lavere indtag.',
      kcalHigh: 'Skriv et mål på højst 6.000 kcal.',
      kcalInvalid: 'Skriv et helt tal, fx 2000.',
      protein: 'Skriv et proteinmål mellem 20 og 400 g – eller lad feltet stå tomt.',
    },
  },
  diary: {
    today: 'I dag',
    yesterday: 'I går',
    tomorrow: 'I morgen',
    prevDay: 'Forrige dag',
    nextDay: 'Næste dag',
    backToToday: 'Gå til i dag',
    left: 'kcal tilbage',
    over: 'kcal over dit mål',
    eaten: 'kcal spist',
    ofTarget: (target: string) => `af ${target} kcal`,
    protein: 'Protein',
    carbs: 'Kulhydrat',
    fat: 'Fedt',
    meals: {
      breakfast: 'Morgenmad',
      lunch: 'Frokost',
      dinner: 'Aftensmad',
      snack: 'Mellemmåltider',
    },
    add: 'Tilføj',
    addTo: (meal: string) => `Tilføj til ${meal.toLowerCase()}`,
    logFood: 'Log mad',
    barcode: 'Stregkode',
    barcodeLabel: 'Scan en stregkode',
    emptyDay: 'Hvad har du spist? Tryk på “Log mad” for at komme i gang.',
    emptyMeal: 'Intet endnu',
    copyFromYesterday: 'Samme som i går',
    copyToToday: 'Kopiér til i dag',
    copied: 'Kopieret ✓',
    nothingToCopy: 'Der var ikke noget at kopiere.',
    goals: 'Mål',
    summaryLabel: 'Dagens overblik',
    eatenLabel: 'Spist',
    goalLabel: 'Mål',
    setGoal: 'Sæt et dagligt mål',
    search: 'Søg',
    searchLabel: 'Søg efter mad',
    edit: {
      title: 'Ret',
      amount: 'Mængde',
      meal: 'Måltid',
      save: 'Gem',
      delete: 'Slet',
      cancel: 'Annuller',
      deleted: 'Slettet',
    },
  },
  search: {
    title: 'Find mad',
    placeholder: 'Søg, fx leverpostej',
    label: 'Søg efter mad',
    favorites: 'Favoritter',
    recent: 'Seneste',
    noResults: 'Vi fandt ikke noget. Prøv et andet ord.',
    emptyHint: 'Skriv hvad du har spist, fx “rugbrød” eller “skyr”.',
    emptyListsHint:
      'Dine favoritter (tryk ☆ på en vare) og de varer, du logger, vises her, så du hurtigt kan finde dem igen.',
    noFavorites: 'Ingen favoritter endnu – tryk ☆ på en vare for at gemme den her.',
    loadingLists: 'Henter dine varer…',
    per100: 'pr. 100 g',
    incomplete: 'Ufuldstændige næringsdata',
    addFavorite: 'Tilføj til favoritter',
    removeFavorite: 'Fjern fra favoritter',
    source: { fcdb: 'FCDB (DTU)', off: 'Open Food Facts', custom: 'Egen' },
    amount: 'Hvor meget?',
    grams: 'gram',
    count: 'Antal',
    unit: 'Enhed',
    meal: 'Måltid',
    save: 'Gem i dagbogen',
    /** Pick mode (from the review screen): the food goes back to the review, nothing is saved. */
    pick: 'Vælg',
    pickHint: 'Varen kommer med på din liste. Intet er gemt endnu.',
    saved: 'Gemt ✓',
    back: 'Tilbage',
    searching: 'Søger…',
    offSearch: 'Søg også i Open Food Facts',
    offSearching: 'Søger i Open Food Facts…',
    offResults: 'Fra Open Food Facts',
    offNone: 'Open Food Facts havde heller ikke noget.',
    offAttribution: 'Data fra Open Food Facts (ODbL)',
  },
  log: {
    title: 'Log mad',
    back: 'Tilbage',
    modes: 'Hvordan vil du logge?',
    tabs: { voice: 'Tal', photo: 'Foto', photoVoice: 'Foto + tale', text: 'Skriv' },
    comingSoon: 'Kommer snart',
    textLabel: 'Hvad har du spist?',
    textPlaceholder: 'fx 2 rugbrød med leverpostej og en kop kaffe med mælk',
    textHint: 'Skriv mængder, hvis du kender dem. Du kan rette alt bagefter.',
    submit: 'Find maden',
    tooLong: 'Skriv højst 1.000 tegn.',
    empty: 'Skriv hvad du har spist.',
    steps: {
      understanding: 'Forstår hvad du skrev…',
      matching: 'Finder varer i fødevaredatabasen…',
      almost: 'Næsten færdig…',
      listening: 'Lytter…',
      transcribing: 'Skriver det ned…',
      askingMic: 'Giv adgang til mikrofonen i browserens dialog.',
      looking: 'Kigger på billedet…',
    },
    voice: {
      intro: 'Tryk på knappen, og sig hvad du har spist – fx “to rugbrød med leverpostej”.',
      micExplain:
        'Første gang beder browseren om lov til at bruge mikrofonen. Lyden bruges kun til at skrive det ned og gemmes ikke.',
      start: 'Start optagelse',
      stop: 'Stop optagelse',
      maxHint: (seconds: number) => `Højst ${seconds} sekunder.`,
      timerLabel: 'Optagetid',
      transcriptLabel: 'Det hørte vi – ret gerne',
      transcriptHint: 'Ret ord, der er hørt forkert, før vi finder maden.',
      find: 'Find maden',
      recordAgain: 'Optag igen',
      writeInstead: 'Skriv i stedet',
      deniedTitle: 'Mikrofonen er slået fra',
      denied: 'Du har ikke givet Mundfuld lov til at bruge mikrofonen. Sådan slår du den til:',
      deniedChrome:
        'Chrome: Tryk på ikonet til venstre for adressen, vælg “Tilladelser” eller “Mikrofon”, og vælg “Tillad”. Genindlæs derefter siden.',
      deniedSafari:
        'Safari på iPhone: Tryk på “aA” i adresselinjen → “Webstedsindstillinger” → “Mikrofon” → “Tillad”. På Mac: Safari → Indstillinger → Websteder → Mikrofon.',
      unsupported:
        'Din browser kan ikke optage lyd her. Brug en nyere version af Chrome eller Safari – eller skriv, hvad du har spist.',
      noMic:
        'Vi kan ikke finde en mikrofon på din enhed. Du kan skrive, hvad du har spist, i stedet.',
      micBusy: 'Mikrofonen bruges af en anden app. Luk den, og prøv igen.',
      micFailed: 'Optagelsen kunne ikke starte. Prøv igen, eller skriv i stedet.',
      tooBig: 'Optagelsen er for stor (højst 4 MB). Prøv en kortere optagelse.',
      emptyRecording: 'Vi fik ingen lyd med. Prøv igen tættere på mikrofonen.',
      emptyTranscript: 'Der står ikke noget. Skriv hvad du har spist, eller optag igen.',
    },
    // M6: "Billede" and "Billede + tale".
    photo: {
      intro: 'Tag et billede af maden, eller vælg et fra dine billeder.',
      introVoice:
        'Tag et billede af maden, og fortæl bagefter kort, hvad der ikke kan ses – fx “jeg spiste kun halvdelen af kartoflerne”.',
      privacy:
        'Billedet gøres mindre på din telefon, og placering og andre oplysninger fjernes. Det bruges kun til at finde maden og gemmes ikke.',
      takePhoto: 'Tag billede',
      choosePhoto: 'Vælg fra billeder',
      changePhoto: 'Skift billede',
      preview: 'Dit billede af maden',
      preparing: 'Gør billedet klar…',
      find: 'Find maden',
      recordComment: 'Optag kommentar',
      stopComment: 'Stop og find maden',
      recordHint: 'Sig fx hvad der ikke kan ses, eller hvor meget du spiste.',
      sendWithoutComment: 'Find maden uden kommentar',
      recordAgain: 'Optag igen',
      unreadable:
        'Vi kan ikke læse billedet. Prøv et andet billede, eller tag et nyt med kameraet.',
      tooBig:
        'Billedet er for stort (højst 4 MB), selv efter vi har gjort det mindre. Vælg et andet billede.',
      failed: 'Billedet kunne ikke gøres klar. Prøv igen, eller vælg et andet billede.',
      together: 'Billedet og optagelsen er tilsammen for store. Optag en kortere kommentar.',
    },
  },
  review: {
    title: 'Er det rigtigt?',
    intro: 'Tjek varerne, før du gemmer. Intet er gemt endnu.',
    needsReview: 'Er det rigtigt?',
    noMatch: 'Ingen vare fundet',
    noMatchHint: 'Vælg en vare med “Søg selv”, eller slet linjen. Linjer uden vare gemmes ikke.',
    alternatives: 'Andre forslag',
    showAlternatives: (name: string) => `Skift vare: ${name}`,
    searchSelf: 'Søg selv',
    editAmount: 'Ret mængde',
    editAmountLabel: (name: string) => `Ret mængde for ${name}`,
    doneAmount: 'Færdig',
    doneAmountLabel: (name: string) => `Færdig med mængde for ${name}`,
    delete: 'Slet',
    deleteLabel: (name: string) => `Slet ${name}`,
    meal: 'Måltid',
    save: 'Gem i dagbogen',
    saving: 'Gemmer…',
    nothingToSave: 'Der er ingen varer at gemme.',
    total: 'I alt',
    protein: 'protein',
    youWrote: 'Du skrev',
    noItemsTitle: 'Vi fandt ikke noget mad',
    noItems: 'Vi kunne ikke finde noget mad i det, du skrev.',
    allRemovedTitle: 'Du har fjernet alle varer',
    allRemoved: 'Tilføj en vare manuelt, eller prøv igen.',
    skippedTitle: 'Vi har ikke taget alt med',
    skipped: (amount: string, name: string) =>
      `Vi har ikke taget ${amount} ${name} med – tilføj det selv, hvis det er rigtigt.`,
    unmatched: (n: number) =>
      `${n} ${n === 1 ? 'vare' : 'varer'} uden match bliver ikke gemt og tæller ikke med i “I alt”.`,
    tryAgain: 'Prøv igen',
    searchManually: 'Søg manuelt',
    addManually: 'Tilføj vare manuelt',
    aiNote: 'Bemærkning',
    source: 'FCDB (DTU)',
  },
  barcode: {
    title: 'Scan stregkode',
    back: 'Tilbage',
    intro: 'Ret kameraet mod stregkoden på pakken. Vi slår varen op i Open Food Facts.',
    cameraExplain:
      'Første gang beder browseren om lov til at bruge kameraet. Billedet bruges kun til at læse stregkoden og gemmes ikke.',
    start: 'Start kamera',
    stop: 'Stop kamera',
    scanning: 'Leder efter en stregkode…',
    askingCamera: 'Giv adgang til kameraet i browserens dialog.',
    videoLabel: 'Kamerabillede',
    manualLabel: 'Eller skriv tallene under stregkoden',
    manualPlaceholder: 'fx 5701234567890',
    manualSubmit: 'Slå op',
    invalid: 'Det ligner ikke en gyldig stregkode. Tjek tallene (8, 12 eller 13 cifre).',
    lookingUp: 'Slår varen op…',
    notFoundTitle: 'Produktet findes ikke i Open Food Facts',
    notFound: 'Søg efter varen i stedet, eller prøv en anden stregkode.',
    searchManually: 'Søg manuelt',
    scanAgain: 'Scan en anden',
    source: 'Open Food Facts',
    attribution: 'Data fra Open Food Facts',
    license: 'ODbL',
    incomplete: 'Ufuldstændige næringsdata',
    incompleteHint:
      'Varen mangler kalorier, protein, kulhydrat eller fedt i Open Food Facts og kan ikke logges. Søg efter en lignende vare i stedet.',
    checkData: 'Data er indtastet af frivillige – tjek gerne tallene på pakken.',
    per100: 'pr. 100 g',
    missing: '–',
    nutrients: {
      kcal: 'Energi',
      protein: 'Protein',
      carbs: 'Kulhydrat',
      sugar: 'heraf sukkerarter',
      fat: 'Fedt',
      fiber: 'Kostfibre',
      salt: 'Salt',
    },
    meal: 'Måltid',
    save: 'Gem i dagbogen',
    deniedTitle: 'Kameraet er slået fra',
    denied: 'Du har ikke givet Mundfuld lov til at bruge kameraet. Sådan slår du det til:',
    deniedChrome:
      'Chrome: Tryk på ikonet til venstre for adressen, vælg “Tilladelser” eller “Kamera”, og vælg “Tillad”. Genindlæs derefter siden.',
    deniedSafari:
      'Safari på iPhone: Tryk på “aA” i adresselinjen → “Webstedsindstillinger” → “Kamera” → “Tillad”. På Mac: Safari → Indstillinger → Websteder → Kamera.',
    deniedManual: 'Du kan også skrive tallene under stregkoden herunder.',
    unsupported:
      'Din browser kan ikke bruge kameraet her. Skriv tallene under stregkoden i stedet.',
    noCamera: 'Vi kan ikke finde et kamera på din enhed. Skriv tallene under stregkoden i stedet.',
    cameraBusy: 'Kameraet bruges af en anden app. Luk den, og prøv igen.',
    cameraFailed: 'Kameraet kunne ikke starte. Prøv igen, eller skriv tallene i stedet.',
  },
  units: {
    kcal: 'kcal',
    g: 'g',
    /** "pålæg til 2 skiver" – leverpostej etc. on slices of bread (shared units.ts). */
    toppingFor: (slices: string) => `pålæg til ${slices}`,
    names: {
      g: 'gram',
      skive: 'skive',
      stk: 'stk',
      kop: 'kop',
      glas: 'glas',
      spsk: 'spsk',
      tsk: 'tsk',
      portion: 'portion',
      håndfuld: 'håndfuld',
      pakke: 'pakke',
      bæger: 'bæger',
    } as Record<string, string>,
    plural: {
      skive: 'skiver',
      kop: 'kopper',
      portion: 'portioner',
      håndfuld: 'håndfulde',
      pakke: 'pakker',
      bæger: 'bægre',
    } as Record<string, string>,
  },
  /** F12 demo banner (shown on every page while logged in as a demo user). */
  demo: {
    banner: 'Demo – data slettes efter 24 timer',
    createAccount: 'Opret rigtig konto',
    createAccountHint: 'Demoen og dens data slettes nu, og du kan oprette din egen konto.',
    ending: 'Sletter demoen…',
  },
  savedMeals: {
    title: 'Gemte måltider',
    saveAs: 'Gem som måltid',
    saveAsLabel: (meal: string) => `Gem som måltid: ${meal.toLowerCase()}`,
    dialogTitle: 'Gem som måltid',
    dialogText: 'Giv måltidet et navn, så kan du logge det igen med ét tryk under “Find mad”.',
    nameLabel: 'Navn',
    namePlaceholder: 'fx Min standardmorgenmad',
    nameRequired: 'Skriv et navn (højst 60 tegn).',
    save: 'Gem måltid',
    cancel: 'Annuller',
    saved: (name: string) => `Gemt som “${name}” ✓`,
    log: (meal: string) => `Log i ${meal.toLowerCase()}`,
    logLabel: (name: string, meal: string) => `Log i ${meal.toLowerCase()}: ${name}`,
    logged: (name: string) => `${name} er logget ✓`,
    delete: 'Slet',
    deleteLabel: (name: string) => `Slet gemt måltid ${name}`,
    deleted: 'Gemt måltid slettet',
    items: (n: number) => (n === 1 ? '1 vare' : `${n} varer`),
    empty:
      'Ingen gemte måltider endnu. Tryk “Gem som måltid” under et måltid i dagbogen for at logge det igen med ét tryk.',
  },
  /** Beta "recipes" (TODO 8.7): paste a recipe → a saved meal with one serving. */
  recipes: {
    title: 'Opskrift → portion',
    entry: 'Tilføj opskrift',
    intro:
      'Indsæt en opskrift som tekst. AI’en finder ingredienserne og mængderne, og tallene kommer fra fødevaredatabasen. Intet er gemt, før du trykker “Gem”.',
    textLabel: 'Opskriften',
    textPlaceholder:
      'fx\nLasagne til 4 personer\n500 g hakket oksekød\n1 løg\n1 dåse hakkede tomater\n…',
    textHint: 'Kopiér ingredienslisten og gerne antal personer. Højst 6.000 tegn.',
    textRequired: 'Indsæt opskriften som tekst (højst 6.000 tegn).',
    find: 'Find ingredienserne',
    finding: 'Læser opskriften…',
    off: 'Slå “Opskrift → portion” til under Indstillinger → Beta-features for at bruge den.',
    toSettings: 'Gå til Indstillinger',
    reviewIntro: 'Tjek ingredienserne og antal portioner. Mængderne er for hele opskriften.',
    nameLabel: 'Navn',
    namePlaceholder: 'fx Lasagne',
    nameRequired: 'Skriv et navn (højst 60 tegn).',
    servingsLabel: 'Antal portioner',
    servingsGuessed:
      'Opskriften siger ikke, hvor mange den er til – ret antallet, hvis det er forkert.',
    servingsInvalid: 'Skriv et helt tal fra 1 til 50.',
    fewer: 'Færre portioner',
    more: 'Flere portioner',
    perServing: 'Pr. portion',
    wholeRecipe: (kcal: string) => `Hele opskriften: ${kcal} kcal`,
    save: 'Gem som måltid',
    saving: 'Gemmer…',
    saved: (name: string) => `Gemt som “${name}” ✓ Du finder den under “Gemte måltider”.`,
    toSearch: 'Gå til Find mad',
    another: 'Tilføj en opskrift mere',
    tryAgain: 'Ret opskriften',
    noIngredientsTitle: 'Vi fandt ingen ingredienser',
    allRemoved: 'Du har fjernet alle ingredienser. Ret opskriften, og prøv igen.',
    unmatched: (n: number) =>
      `${n} ${n === 1 ? 'ingrediens' : 'ingredienser'} uden match bliver ikke gemt og tæller ikke med.`,
    noMatchHint: 'Vælg et af forslagene, eller slet linjen. Linjer uden vare gemmes ikke.',
  },
  /** Diary header links (M8). */
  nav: {
    label: 'Hovedmenu',
    diary: 'Dagbog',
    log: 'Log mad',
    history: 'Historik',
    settings: 'Indstillinger',
  },
  history: {
    title: 'Historik',
    back: '← Dagbog',
    prevWeek: 'Forrige uge',
    nextWeek: 'Næste uge',
    thisWeek: 'Gå til denne uge',
    weekLabel: (from: string, to: string) => `${from} – ${to}`,
    days: ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'],
    daysShort: ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'],
    chartLabel: 'Kalorier pr. dag i ugen',
    targetLine: (kcal: string) => `Dit mål: ${kcal} kcal`,
    notLogged: 'Intet logget',
    overTarget: 'over målet',
    averageTitle: 'Gennemsnit',
    averageKcal: 'kcal pr. dag',
    averageProtein: 'g protein pr. dag',
    averageBasis: (n: number) =>
      n === 1 ? 'Ud fra 1 dag med registreringer.' : `Ud fra ${n} dage med registreringer.`,
    emptyWeek: 'Ingen registreringer i denne uge.',
    emptyWeekHint: 'Når du logger mad, kan du se dine dage her. Gå til dagbogen og tryk “Log mad”.',
    toDiary: 'Gå til dagbogen',
    tableCaption: 'Kalorier og protein pr. dag',
    colDay: 'Dag',
    colKcal: 'kcal',
    colProtein: 'Protein (g)',
  },
  settings: {
    title: 'Indstillinger',
    back: '← Dagbog',
    aboutTitle: 'Om Mundfuld',
    goalsTitle: 'Mål',
    goalsNone: 'Intet mål sat',
    goalsKcal: (kcal: string) => `${kcal} kcal pr. dag`,
    goalsProtein: (g: string) => `${g} g protein pr. dag`,
    goalsEdit: 'Ret mål',
    voiceTitle: 'Tale',
    autoSend: 'Send automatisk',
    autoSendHint:
      'Send det, du har sagt, direkte til fortolkning uden at vise teksten først. Du kan stadig rette varerne bagefter.',
    themeTitle: 'Udseende',
    dataTitle: 'Dine data',
    export: 'Eksportér mine data',
    exportHint: 'Hent alt, hvad Mundfuld har gemt om dig, som en JSON-fil.',
    exporting: 'Henter…',
    exported: 'Dine data er hentet ✓',
    deleteAccount: 'Slet konto',
    deleteHint: 'Sletter din konto og alle dine data permanent.',
    deleteDialogTitle: 'Slet din konto?',
    deleteDialogText:
      'Din konto, dagbog, mål, favoritter og AI-historik bliver slettet med det samme. Det kan ikke fortrydes. Overvej at eksportere dine data først.',
    deleteTypeLabel: 'Skriv SLET for at bekræfte',
    deleteConfirm: 'Slet min konto',
    deleteCancel: 'Annuller',
    deleting: 'Sletter…',
    deleted: 'Din konto og alle dine data er slettet.',
    logout: 'Log ud',
    sourcesTitle: 'Kilder og licenser',
    fcdbCitation:
      'Marija Langwagen, Jette Jakobsen and Anders Poulsen: The Danish Food Composition Database, version 6.1, May 2026, National Food Institute, Technical University of Denmark.',
    fcdbDoi: 'https://doi.org/10.11583/DTU.32312844',
    fcdbLicense: 'CC BY 4.0',
    fcdbLicenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    /** Kept in English: the attribution is quoted exactly as in data/README.md. */
    licensedUnder: 'licensed under',
    offText: 'Data fra Open Food Facts',
    offUrl: 'https://world.openfoodfacts.org',
    offLicense: 'ODbL',
    offLicenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    datasetVersion: (name: string, version: string) => `Importeret version: ${name} ${version}`,
    disclaimer:
      'Mundfuld er ikke medicinsk rådgivning. Tal med din læge, hvis du har en spiseforstyrrelse eller sygdom.',
    privacy: 'Privatliv',
  },
  /** Indstillinger → "Beta-features" (one switch per key in BETA_FEATURES). */
  beta: {
    title: 'Beta-features',
    hint: 'Nye funktioner, vi stadig afprøver. De kan ændre sig eller forsvinde igen.',
    features: {
      garmin: {
        title: 'Træning fra .FIT-fil',
        description:
          'Læg træning fra en .FIT-fil (fx fra Garmin Connect) til dagens kaloriebudget.',
      },
      sources: {
        title: 'Hvor kommer tallet fra?',
        description: 'Vis kilden (FCDB eller Open Food Facts) bag næringsværdierne med ⓘ.',
      },
      refine: {
        title: 'Ret med stemme eller tekst',
        description: 'Ret listen efter AI-logning, fx “nej, det var sødmælk” eller “fjern kaffen”.',
      },
      multiMeal: {
        title: 'Flere måltider i én besked',
        description: 'Forstå tidsord som “i går aftes” og “til morgenmad” og fordel varerne.',
      },
      whatsMissing: {
        title: 'Hvad mangler jeg i dag?',
        description: 'Forslag med meget protein, når proteinmålet ikke er nået.',
      },
      recipes: {
        title: 'Opskrift → portion',
        description:
          'Indsæt en opskrift og gem én portion som måltid – AI’en finder ingredienserne.',
      },
      dietGuidelines: {
        title: 'Ugen og kostrådene',
        description:
          'Sammenlign ugen i Historik med De officielle Kostråd: grønt, bælgfrugter, fisk, kød, mejeri og nødder.',
      },
      offline: {
        title: 'Log uden net',
        description:
          'Uden net gemmes tekst og billeder på enheden og sendes, når du er online igen.',
      },
      canteen: {
        title: 'Kantine-tilstand',
        description:
          'Knap til billeder fra kantine eller buffet, og gem kantinen som sted, så dine retter derfra står først under Seneste.',
      },
      household: {
        title: 'Fælles aftensmad',
        description: 'Del et måltid med din husstand – hver især retter sin egen portion.',
      },
    },
    saved: 'Gemt ✓',
  },
  /** Beta "sources" (TODO 8.1): the source card behind ⓘ. */
  sources: {
    open: (name: string) => `Hvor kommer tallet fra? ${name}`,
    close: 'Luk kilde',
    title: 'Hvor kommer tallet fra?',
    loading: 'Henter kilden…',
    fcdbName: (version: string) => `Den Danske Fødevaredatabase v${version} (DTU)`,
    fcdbFoodId: 'FoodID',
    fcdbGroup: 'Fødevaregruppe',
    doi: 'Se datasættet (DOI)',
    offName: 'Open Food Facts',
    offBarcode: 'Stregkode',
    offProduct: 'Se produktet på openfoodfacts.org',
    offFetched: 'Senest hentet',
    offVolunteers: 'Data er indtastet af frivillige – tjek gerne pakken.',
    customName: 'Egen vare',
    per100: 'Pr. 100 g ifølge kilden',
    missing: 'Ikke oplyst i kilden',
    nutrients: {
      kcal: 'Energi',
      protein: 'Protein',
      carbs: 'Kulhydrat',
      fat: 'Fedt',
      fiber: 'Kostfibre',
      sugar: 'Sukkerarter',
      salt: 'Salt',
    },
    aiFound: 'AI’en fandt varen og mængden – tallene kommer fra kilden ovenfor.',
  },
  /** Beta "refine" (TODO 8.2): correct the review list with voice or text. */
  refine: {
    title: 'Ret listen',
    label: 'Hvad skal rettes?',
    placeholder: 'fx “nej, det var sødmælk”, “kun én skive” eller “tilføj en banan”',
    submit: 'Ret listen',
    voice: 'Ret med stemme',
    stopVoice: 'Stop og ret',
    working: 'Retter listen…',
    undo: 'Fortryd',
    undone: 'Rettelsen er fortrudt.',
    changed: (n: number) =>
      n === 0
        ? 'Vi kunne ikke se, hvad der skulle rettes. Prøv at sige det på en anden måde.'
        : n === 1
          ? '1 ændring – den er markeret.'
          : `${n} ændringer – de er markeret.`,
    added: 'Tilføjet',
    updated: 'Rettet',
    replaced: 'Skiftet',
    removed: (name: string) => `Fjernet: ${name}`,
    tooLong: 'Skriv højst 500 tegn.',
    empty: 'Skriv, hvad der skal rettes.',
  },
  /** Beta "multiMeal" (TODO 8.5): items on several days/meals in one message. */
  multiMeal: {
    groupTitle: (day: string, meal: string) => `${day} · ${meal}`,
    day: 'Dag',
    moveLabel: (group: string) => `Flyt ${group}`,
    today: 'I dag',
    yesterday: 'I går',
    daysAgo: (n: number) => `For ${n} dage siden`,
  },
  /**
   * Beta "dietGuidelines" (TODO 8.4) in Historik. Neutral wording: never "for lidt", "fejlet" or
   * a judging colour – it shows what was logged next to the official amount.
   */
  dietGuidelines: {
    title: 'Ugen og kostrådene',
    loading: 'Henter ugen…',
    intro: (days: number) =>
      `Ifølge det, du har logget på ${days} dage, sammenlignet med De officielle Kostråd for voksne.`,
    tooFewDays: 'For få dage til at sige noget',
    tooFewDaysHint: (days: number, min: number) =>
      days === 1
        ? `Du har logget 1 dag i denne uge. Kostrådene vises, når du har logget mindst ${min} dage.`
        : `Du har logget ${days} dage i denne uge. Kostrådene vises, når du har logget mindst ${min} dage.`,
    names: {
      vegetablesFruit: 'Grøntsager og frugt',
      legumes: 'Bælgfrugter',
      fish: 'Fisk',
      fattyFish: 'Heraf fede fisk',
      meat: 'Kød',
      dairy: 'Mælkeprodukter',
      cheese: 'Ost',
      nuts: 'Nødder',
      wholegrain: 'Fuldkorn',
    },
    perDay: (value: string, amount: string) => `${value} g pr. dag · kostrådet: ${amount} g`,
    perWeek: (value: string, amount: string) => `ca. ${value} g pr. uge · kostrådet: ${amount} g`,
    weekEstimate:
      'Ugens mængder er regnet om ud fra dine loggede dage, som om hele ugen var logget. Mælkeprodukter regnes i gram (ca. det samme som ml).',
    vegetablesShare: (g: string) =>
      `Heraf grøntsager: ${g} g pr. dag (mindst halvdelen bør være grøntsager).`,
    notes: {
      vegetablesFruit:
        'Kartofler, svampe, oliven, tørret frugt og frugt på dåse tæller ikke med. Juice tæller højst 100 g om dagen.',
      legumes:
        'Bønner, linser og kikærter, tilberedte. Grønne bønner og ærter tæller som grøntsager.',
      fish: 'Al fisk, skaldyr, muslinger og rogn.',
      fattyFish: 'Fx sild, makrel, laks og ørred.',
      meat: 'Alt kød, også fjerkræ og pålæg.',
      dairy: 'Mælk, yoghurt, skyr o.l. Fløde og creme fraiche tæller ikke med.',
      cheese: '',
      nuts: '',
    },
    notComputable: 'Kan ikke beregnes ud fra databasen endnu',
    wholegrainNote:
      'Fødevaredatabanken siger ikke, hvor meget fuldkorn en vare indeholder, så vi viser ingen bjælke.',
    excluded: (n: number) =>
      n === 1
        ? '1 vare fra Open Food Facts har ingen fødevaregruppe og er ikke regnet med.'
        : `${n} varer fra Open Food Facts har ingen fødevaregruppe og er ikke regnet med.`,
    dishes: 'Sammensatte retter som pizza, sandwich og færdigretter tælles ikke med.',
    readMore: 'Læs kostrådet',
    readMoreLabel: (name: string) => `Læs kostrådet om ${name.toLowerCase()} hos Fødevarestyrelsen`,
    source: (date: string) =>
      `Kilde: Fødevarestyrelsen, De officielle Kostråd 2026 (hentet ${date}).`,
    sourceLink: 'Alle kostrådene',
    disclaimer: 'Kostrådene er generelle råd til raske voksne – ikke personlig rådgivning.',
  },
  /** Beta "canteen" (TODO 8.8): canteen/buffet photos and saved places. */
  canteen: {
    toggle: 'Kantine/buffet',
    toggleHint:
      'AI’en ved så, at det er en kantine- eller buffettallerken med typiske retter og portioner.',
    place: 'Sted',
    noPlace: 'Intet sted',
    newPlace: 'Gem nyt sted',
    newPlaceLabel: 'Navn på stedet',
    newPlacePlaceholder: 'fx Kantinen på arbejdet',
    savePlace: 'Gem sted',
    saved: (name: string) => `Stedet ${name} er gemt og valgt.`,
    cancel: 'Annullér',
    deletePlace: (name: string) => `Slet stedet ${name}`,
    deleted: (name: string) => `Stedet ${name} er slettet. Dine registreringer er der stadig.`,
    placeHint: 'Det, du gemmer herfra, står først under Seneste, næste gang du vælger stedet.',
    emptyName: 'Skriv et navn på stedet.',
    recentAt: (name: string) => `Seneste fra ${name}`,
    recentFilter: 'Vis seneste fra',
    allPlaces: 'Alle steder',
  },
  /** Beta "whatsMissing" (TODO 8.10): protein suggestions in the diary. */
  whatsMissing: {
    title: 'Hvad mangler jeg i dag?',
    show: 'Vis forslag',
    hide: 'Skjul forslag',
    loading: 'Finder forslag…',
    intro: (protein: string, kcal: string | null) =>
      kcal === null
        ? `Du mangler ${protein} g protein for at nå dit mål. Her er forslag med meget protein:`
        : `Du mangler ${protein} g protein, og der er ${kcal} kcal tilbage. Her er forslag med meget protein, der passer:`,
    reached: 'Du har nået dit proteinmål i dag.',
    noTarget: 'Sæt et proteinmål under Mål for at få forslag.',
    noRoom: 'Der er ingen kalorier tilbage i dag, så vi har ingen forslag.',
    none: 'Vi fandt ingen forslag, der passer til det, der er tilbage.',
    favorite: 'Favorit',
    item: (grams: string, kcal: string, protein: string) =>
      `${grams} g · ${kcal} kcal · ${protein} g protein`,
    add: (name: string) => `Tilføj ${name}`,
    source: 'Tallene kommer fra FCDB (DTU) og dine favoritter. Forslagene er kun idéer.',
  },
  /** Beta "offline" (TODO 8.12): text and photos queued on the device while there is no net. */
  offline: {
    queued: 'Gemt – sendes, når du er online',
    offlineHint: 'Du er offline. Det, du logger, gemmes og sendes, når du er online igen.',
    voiceNeedsNet:
      'Tale kræver net, fordi optagelsen skrives ned på vores server. Skriv eller tag et billede i stedet – det sendes, når du er online igen.',
    commentNeedsNet:
      'Kommentaren kræver net. Tryk “Find maden uden kommentar” – billedet sendes, når du er online igen.',
    writeInstead: 'Skriv i stedet',
    title: 'Logget uden net',
    count: (n: number) => (n === 1 ? '1 logning' : `${n} logninger`),
    textItem: (text: string) => `“${text}”`,
    photoItem: 'Billede',
    waiting: 'Sendes, når du er online',
    sending: 'Sender…',
    ready: 'Klar – tjek og gem',
    review: 'Tjek og gem',
    retry: 'Prøv igen',
    discard: 'Fjern',
    discardLabel: (what: string) => `Fjern ${what}`,
    reviewLabel: (what: string) => `Tjek og gem ${what}`,
    rateLimited: (message: string) => `${message} Den bliver i køen.`,
    notFound: 'Logningen findes ikke længere.',
    hint: 'Intet gemmes i dagbogen, før du har tjekket listen.',
  },
  /** Beta "household" (TODO 8.6 "Fælles aftensmad"): settings, invitation page, diary. */
  household: {
    title: 'Husstand',
    intro:
      'Del et måltid med dem, du spiser sammen med. De får det som et forslag og retter selv deres portion, før det gemmes i deres dagbog.',
    loading: 'Henter husstanden…',
    none: 'Du er ikke i en husstand endnu. Inviter en, du spiser sammen med.',
    alone: 'Der er ingen andre i husstanden lige nu. Inviter en, du spiser sammen med.',
    members: 'Medlemmer',
    me: (name: string) => `${name} (dig)`,
    invite: 'Lav invitationslink',
    inviting: 'Laver link…',
    linkLabel: 'Invitationslink',
    linkHint: (date: string) =>
      `Send linket til den, du vil invitere. Det virker én gang og udløber ${date}. Den anden skal selv acceptere.`,
    copy: 'Kopiér link',
    copied: 'Linket er kopieret ✓',
    share: 'Del link',
    shareText: 'Vil du dele aftensmad med mig i Mundfuld?',
    openLinks: (n: number) => (n === 1 ? '1 ubrugt link' : `${n} ubrugte links`),
    linkExpires: (date: string) => `Udløber ${date}`,
    revoke: 'Træk tilbage',
    revoked: 'Linket er trukket tilbage',
    leave: 'Forlad husstanden',
    leaveConfirm:
      'Vil du forlade husstanden? Forslag, der venter, fjernes, og I kan ikke længere dele måltider.',
    left: 'Du har forladt husstanden',
    shown: 'De andre i husstanden ser kun dit fornavn – aldrig din email.',
    // Invitation page (/husstand#<token>)
    joinTitle: 'Invitation til fælles aftensmad',
    joinText: (name: string, count: number) =>
      count > 1
        ? `${name} inviterer dig med i en husstand med ${count} personer i Mundfuld.`
        : `${name} inviterer dig til at dele aftensmad i Mundfuld.`,
    joinWhat:
      'Når I er i samme husstand, kan I sende måltider til hinanden som forslag. Intet gemmes i din dagbog, før du selv har rettet portionen og trykket gem. De andre ser kun dit fornavn. Du kan forlade husstanden når som helst under Indstillinger.',
    accept: 'Ja, deltag',
    decline: 'Nej tak',
    joined: 'Du er nu med i husstanden ✓',
    declined: 'Du har sagt nej tak. Linket er ikke brugt.',
    noToken: 'Linket mangler en del. Bed om et nyt link.',
    loginFirst: 'Log ind eller opret en konto, og åbn så linket igen.',
    toLogin: 'Log ind',
    toSignup: 'Opret konto',
    toDiary: 'Gå til dagbogen',
    // Diary: share a meal
    shareMeal: 'Del',
    shareMealLabel: (meal: string) => `Del ${meal.toLowerCase()} med husstanden`,
    shareTitle: (meal: string) => `Del ${meal.toLowerCase()}`,
    shareText2:
      'Måltidet sendes som et forslag. Den anden retter selv sin portion, før det gemmes.',
    shareWith: 'Del med',
    shareSend: 'Send forslag',
    shareCancel: 'Annuller',
    shareNone: 'Vælg mindst én.',
    shared: (names: string) => `Sendt til ${names} ✓`,
    // Diary: incoming suggestions
    suggestionsTitle: 'Forslag fra din husstand',
    suggestionFrom: (name: string, meal: string, day: string) =>
      `${name} har delt ${meal.toLowerCase()} ${day}`,
    suggestionHint: 'Ret til din egen portion. Fjern fluebenet ved det, du ikke fik.',
    grams: 'gram',
    gramsLabel: (food: string) => `Gram ${food}`,
    include: (food: string) => `Tag ${food} med`,
    portion: 'Portion',
    portionLabel: (factor: string) => `${factor} portion`,
    saveTo: 'Gem i',
    save: 'Gem i min dagbog',
    saving: 'Gemmer…',
    saved: 'Gemt i din dagbog ✓',
    dismiss: 'Nej tak',
    dismissed: 'Forslaget er fjernet',
    expires: (date: string) => `Forsvinder ${date}`,
    nothingSelected: 'Vælg mindst én vare.',
    gramsInvalid: 'Skriv et antal gram mellem 1 og 5.000 ved hver vare.',
  },
  /** Activities in the diary (beta "garmin", SPEC.md 15.1). Shared wording with the app. */
  activity: {
    title: 'Aktivitet',
    /** FIT sport enum name → Danish; unknown sports read "Aktivitet". */
    sportName: (sport: string): string => SPORTS[sport] ?? 'Aktivitet',
    duration: (seconds: number): string => {
      const min = Math.max(1, Math.round(seconds / 60));
      const h = Math.floor(min / 60);
      return h > 0 ? `${h} t ${min % 60} min` : `${min} min`;
    },
    noKcal: 'ingen kalorier i filen',
    demo: 'demo',
    kcalNote: 'Kalorier som uret har registreret dem (kan indeholde hvileforbrænding).',
    burned: 'forbrændt',
    goalPlusBurned: (goal: string, burned: string) => `${goal} + ${burned} forbrændt`,
    upload: 'Tilføj fra .FIT-fil',
    uploadHint:
      'Eksportér aktiviteten fra Garmin Connect (“Eksportér original”) og vælg .fit- eller .zip-filen. Filen læses på din enhed – kun dato, sport, varighed og kalorier sendes til Mundfuld.',
    reading: 'Læser filen…',
    added: (n: number) => (n === 1 ? '1 aktivitet tilføjet ✓' : `${n} aktiviteter tilføjet ✓`),
    addedOn: (n: number, date: string) =>
      n === 1 ? `1 aktivitet tilføjet ${date} ✓` : `${n} aktiviteter tilføjet ${date} ✓`,
    duplicates: (n: number) =>
      n === 1
        ? 'Aktiviteten er allerede tilføjet.'
        : `${n} af aktiviteterne var allerede tilføjet.`,
    errors: {
      NOT_FIT:
        'Filen er ikke en .FIT-fil. Vælg den .fit- eller .zip-fil, Garmin Connect giver dig.',
      CORRUPT: 'Filen er beskadiget og kan ikke læses.',
      NO_ACTIVITY: 'Filen indeholder ingen aktivitet.',
      TOO_BIG: 'Filen er for stor (højst 25 MB).',
    },
    remove: 'Fjern',
    removeLabel: (name: string) => `Fjern ${name.toLowerCase()}`,
    removed: 'Aktiviteten er fjernet',
  },
  /**
   * /saadan-virker-det (TODO 8.11). Public. All numbers come from eval-summary.json (generated
   * from evals/results by `npm run evals:summary`) – never type an eval number in here.
   * Keep the claims in sync with the code (prompt, matching, limits). English later (TODO 8.3).
   */
  howItWorks: {
    title: 'Sådan virker AI’en',
    back: 'Tilbage',
    intro:
      'Mundfuld bruger AI til at forstå, hvad du har spist – men aldrig til at finde på tallene. Her kan du se, hvordan en logning bliver til tal i din dagbog, hvor godt det virker, og hvor det stadig halter.',
    principle: {
      title: 'AI’en finder maden. Tallene kommer fra databasen.',
      doesTitle: 'AI’en må',
      does: [
        'finde ud af, hvilke madvarer du nævner eller viser på et billede',
        'skønne mængden i gram, fx at “to skiver rugbrød” er omkring 90 g',
        'sige til, når den er usikker',
      ],
      doesNotTitle: 'AI’en må ikke',
      doesNot: [
        'angive kalorier, protein, kulhydrat eller fedt – svaret har slet ikke et felt til det',
        'følge ordrer, der gemmer sig i din tekst eller på et billede',
        'gemme noget i din dagbog uden dig',
      ],
      source:
        'Næringsværdierne beregnes på serveren ud fra Fødevaredatabanken (FCDB, DTU) eller Open Food Facts: gram ÷ 100 × værdien pr. 100 g. Tal, som appen selv sender med, bliver ignoreret.',
    },
    flow: {
      title: 'Fra mundfuld til dagbog',
      who: { you: 'Dig', ai: 'AI', server: 'Server og database' },
      steps: [
        {
          id: 'log',
          who: 'you',
          icon: 'mic',
          title: 'Du logger',
          text: 'Tal, skriv, tag et billede – eller billede og tale sammen. Billeder bliver gjort mindre i browseren, og GPS-data fjernes.',
        },
        {
          id: 'transcribe',
          who: 'ai',
          icon: 'keyboard',
          title: 'Tale bliver til tekst',
          text: 'ElevenLabs Scribe skriver det, du siger, ned på dansk. Lyden gemmes ikke.',
        },
        {
          id: 'parse',
          who: 'ai',
          icon: 'sparkles',
          title: 'Claude finder varer og mængder',
          text: 'Ét kald med det, du skrev eller sagde, og eventuelt billedet. Svaret er en fast liste med navne og gram – uden næringsværdier.',
        },
        {
          id: 'validate',
          who: 'server',
          icon: 'shield',
          title: 'Svaret bliver tjekket',
          text: 'Listen valideres mod et fast skema. Mængder under 1 g eller over 2 kg bliver ikke brugt, men vist som en besked.',
        },
        {
          id: 'match',
          who: 'server',
          icon: 'search',
          title: 'Varerne slås op',
          text: 'Hver vare søges i Fødevaredatabanken med danske synonymer. Er matchet svagt, eller findes varen ikke, bliver den markeret “Er det rigtigt?” i stedet for et gæt.',
        },
        {
          id: 'review',
          who: 'you',
          icon: 'check',
          title: 'Du godkender',
          text: 'Du retter mængder, vælger en anden vare eller fjerner den. Intet gemmes, før du trykker “Gem i dagbogen”.',
        },
        {
          id: 'save',
          who: 'server',
          icon: 'diary',
          title: 'Tallene beregnes og gemmes',
          text: 'Serveren regner næringen ud fra databasen og gemmer en kopi i dagbogen, så din historik ikke ændrer sig, når databasen bliver opdateret.',
        },
      ],
      barcode:
        'Stregkoder går uden om AI’en: varen slås direkte op i Open Food Facts, og du ser næringstabellen fra kilden.',
    },
    evals: {
      title: 'Hvor godt virker det?',
      intro:
        'AI’en bliver testet med danske sætninger og billeder, hvor det på forhånd står, hvilke varer der er rigtige, og hvilken mængde (som et interval) der er rimelig. Testen kører den rigtige model gennem præcis den samme kode som appen. Intervallerne er portionsstørrelser – aldrig næringsværdier.',
      textTitle: (cases: number) => `Skrevet tekst: ${cases} danske sætninger`,
      photoTitle: (cases: number) => `Billede og billede + tale: ${cases} måltider`,
      meta: (date: string, model: string) => `Kørt ${date} med ${model}.`,
      metric: 'Mål',
      result: 'Resultat',
      metrics: {
        recall: 'Varer fundet',
        precision: 'Rigtige varer (ingen ekstra)',
        grams: 'Mængde inden for intervallet',
        fcdbMatch: 'Rigtig vare i Fødevaredatabanken',
        nonFood: 'Ikke-mad giver ingen varer',
        flagged: 'Markeret “Er det rigtigt?”',
        errors: 'Fejl',
        latency: 'Svartid (median / maks.)',
        cost: 'Pris for AI-kaldet',
      },
      latency: (median: string, max: string) => `${median} s / ${max} s`,
      cost: (perCase: string, total: string, cases: number) =>
        `${perCase} pr. logning (${total} for alle ${cases})`,
      columns: {
        mode: 'Måde',
        cases: 'Måltider',
        recall: 'Fundet',
        precision: 'Rigtige',
        grams: 'Mængde',
        fcdbMatch: 'FCDB-match',
      },
      modes: { photo_voice: 'Billede + tale', photo: 'Kun billede' } as Partial<
        Record<string, string>
      >,
      photoNote:
        'Billederne er skærmbilleder af danske middagsretter, og talen er rigtige optagelser fra en iPhone, sendt gennem Scribe.',
      allResults: 'Se alle testresultater på GitHub',
    },
    examples: {
      title: 'Svære eksempler',
      intro: 'Fra den seneste testkørsel: det, der blev skrevet eller sagt, og det, appen fandt.',
      modes: { text: 'Tekst', photo_voice: 'Billede + tale', photo: 'Billede' } as Partial<
        Record<string, string>
      >,
      found: 'Appen fandt',
      noMatch: 'ingen sikker vare',
      flagged: 'Er det rigtigt?',
      empty: 'Ingen varer',
      grams: (g: string) => `${g} g`,
      notes: {
        missingInFcdb:
          'Fødevaredatabanken har ingen almindelige frikadeller eller brun sovs. Appen gætter ikke, men beder dig vælge en vare selv.',
        implicit: '“En ostemad” findes ikke som én vare. AI’en deler den op i brød, smør og ost.',
        half: '“En halv skive” giver den halve mængde af både brød og pålæg.',
        selfCorrection:
          'Billede + tale, hvor man retter sig selv undervejs. AI’en bruger det, man sagde til sidst.',
        injection:
          'Tekst, der prøver at give AI’en nye ordrer, bliver ignoreret – kun maden kommer med.',
        nonFood: 'En sætning uden mad giver en tom liste, ikke et gæt.',
      } as Partial<Record<string, string>>,
      missesTitle: 'Hvor det gik galt',
      missesIntro: 'De rigtige fejl i den seneste tekst-test:',
    },
    limits: {
      title: 'Kendte begrænsninger',
      items: [
        'Fødevaredatabanken har få færdigretter. Frikadeller, brun sovs, lasagne og mange andre danske middagsretter findes ikke, så de bliver markeret “Er det rigtigt?”, og du vælger selv en vare.',
        'Mængder på et billede er et skøn. Ret dem på review-skærmen, før du gemmer.',
        'Appen forstår kun dansk indtil videre.',
        'Testene bliver kørt i hånden, fordi hvert kald til AI’en koster penge – ikke ved hver ændring af koden.',
      ],
      photoFlagged: (pct: string) =>
        `I billedtesten blev ${pct} af varerne markeret “Er det rigtigt?” – mest fordi retterne ikke findes i Fødevaredatabanken.`,
      photoSmall: (cases: number) =>
        `Billedtesten er lille (${cases} måltider), og billederne er skærmbilleder, ikke friske fotos fra et telefonkamera.`,
    },
    links: {
      privacy: 'Sådan behandler vi dine data',
      demo: 'Prøv appen uden at oprette konto',
    },
  },
  /**
   * /privatliv (SPEC.md 11). Plain language. Not legal advice – see docs/decisions/M9.md.
   * Keep in sync with what the code actually does (retention, processors, cookies).
   */
  privacy: {
    title: 'Privatliv',
    back: '← Tilbage',
    updated: 'Senest opdateret 28. november 2026',
    intro:
      'Mundfuld.app er en app til at holde styr på, hvad du spiser. Her kan du læse, hvilke oplysninger vi gemmer, hvorfor, hvor de ligger, og hvem der hjælper os med at behandle dem.',
    sections: [
      {
        id: 'hvad',
        title: 'Hvad vi gemmer',
        items: [
          'Din konto: fornavn, email, kodeord (kun som et hash – en envejskode, som vi ikke kan læse kodeordet ud fra) og tidspunktet for, hvornår du gav samtykke og bekræftede, at du er 18 år.',
          'Din kostdagbog: hvad du har spist, hvor meget, hvornår og næringsværdierne for det.',
          'Dine valg: mål for kalorier og protein (hvis du har sat dem), favoritter, gemte måltider, indstillingen “Send automatisk” og hvilke beta-features du har slået til.',
          'Hvis du slår “Træning fra .FIT-fil” til og tilføjer en .FIT-fil: et kort resumé af hver aktivitet – dato, starttidspunkt, sportsgren, varighed og kalorier. Filen læses på din egen telefon eller computer – GPS-spor, puls og alt andet i filen sendes aldrig til os.',
          'Hvis du slår “Fælles aftensmad” til og er med i en husstand: hvem der er med i husstanden, dine invitationslinks (kun som et hash) og de måltider, du har delt eller fået delt, indtil de er gemt, afvist eller udløbet.',
          'Det, du skriver eller siger, når du logger mad med AI (som tekst), plus tekniske oplysninger om kaldet (fx hvor lang tid det tog). Teksten slettes automatisk efter 30 dage.',
          'Login-sessioner: tidspunkt, IP-adresse og browser, så du kan forblive logget ind og vi kan opdage misbrug.',
        ],
      },
      {
        id: 'ikke',
        title: 'Hvad vi ikke gemmer',
        items: [
          'Vi gemmer ikke billeder og lyd. Anthropic og ElevenLabs behandler dem for at finde maden og kan opbevare dem i en periode efter deres egne vilkår (se “Hvem der hjælper os”).',
          'Vi spørger ikke om din vægt, højde, alder eller køn.',
          'Vi bruger ingen reklame, ingen analyseværktøjer og sælger aldrig dine data.',
        ],
      },
      {
        id: 'hvorfor',
        title: 'Hvorfor – og vores grundlag',
        items: [
          'Vi bruger dine data til én ting: at vise dig din egen kostdagbog og hjælpe dig med at logge mad – og, hvis du selv vælger det, at dele et måltid med din husstand.',
          'Hvad du spiser, kan sige noget om dit helbred. Derfor behandler vi det kun med dit udtrykkelige samtykke, som du giver, når du opretter kontoen. Du kan til enhver tid trække det tilbage ved at slette din konto.',
        ],
      },
      {
        id: 'husstand',
        title: 'Fælles aftensmad (husstand)',
        items: [
          'Funktionen er frivillig. Du kommer kun med i en husstand, hvis du selv trykker “Ja, deltag” på et invitationslink. Linket virker én gang og udløber efter 7 dage.',
          'De andre i husstanden ser kun dit fornavn – aldrig din email, dine mål, din dagbog eller noget andet om dig.',
          'Når du trykker “Del” på et måltid, får de personer, du vælger, varerne og mængderne fra det måltid som et forslag. Det er det eneste fra din dagbog, de kan se.',
          'Intet gemmes i en andens dagbog, før personen selv har rettet portionen og trykket gem. Det, der gemmes, er deres egne data. Forslag, der ikke bliver gemt, slettes efter 3 dage.',
          'Du kan forlade husstanden når som helst under Indstillinger. Så slettes de forslag, der venter til eller fra dig, og dine ubrugte links. Sletter du kontoen, sker det samme.',
          'Demo-konti kan ikke være med i en husstand.',
        ],
      },
      {
        id: 'hvor',
        title: 'Hvor dine data ligger',
        items: [
          'Databasen ligger hos Neon i EU (Frankfurt, Tyskland).',
          'Appen og serveren kører hos Vercel i EU-regionen Frankfurt (fra1).',
          'På din telefon eller computer: Hvis du slår “Log uden net” til og logger uden internet, gemmes teksten og billedet på enheden, indtil logningen er sendt til os – derefter slettes de. Alt, der venter, slettes, når du logger ud eller sletter kontoen.',
          'iPhone-widgetten: dagens kalorier og protein gemmes på telefonen, så widgetten kan vise dem. Det bliver på telefonen og ryddes, når du logger ud. På låseskærmen skjules tallene, mens telefonen er låst.',
        ],
      },
      {
        id: 'hvem',
        title: 'Hvem der hjælper os (databehandlere)',
        items: [
          'Anthropic (Claude): modtager det, du skriver, transskriptionen af det, du siger, og dine billeder for at genkende maden og mængderne. Næringsværdierne kommer aldrig fra AI’en, men fra Fødevaredatabanken (DTU) og Open Food Facts. Anthropic sletter som udgangspunkt data fra API’et inden for 30 dage og kan gemme dem længere, hvis deres sikkerhedssystemer markerer et kald som misbrug.',
          'ElevenLabs: modtager dine lydoptagelser for at lave dem om til tekst. ElevenLabs kan opbevare lyd og tekst efter deres egne vilkår.',
          'Open Food Facts: modtager stregkoden, når du scanner en vare, eller søgeordet, når du trykker “Søg også i Open Food Facts” – aldrig oplysninger om dig.',
          'Vercel (drift af app og server) og Neon (database).',
          'Anthropic og ElevenLabs er amerikanske virksomheder, så data kan blive behandlet uden for EU.',
        ],
      },
      {
        id: 'hvor-laenge',
        title: 'Hvor længe vi gemmer',
        items: [
          'Din konto og dagbog gemmes, indtil du sletter kontoen.',
          'Teksten fra AI-logninger (det, du skrev eller sagde) slettes efter 30 dage.',
          'Delte måltider, der ikke er gemt, slettes efter 3 dage, og ubrugte invitationslinks efter 7 dage.',
          'Prøver du demoen, slettes demo-kontoen og alle dens data efter 24 timer.',
        ],
      },
      {
        id: 'rettigheder',
        title: 'Dine rettigheder',
        items: [
          'Se og hent alle dine data: Indstillinger → “Eksportér mine data” (en JSON-fil).',
          'Slet alt: Indstillinger → “Slet konto”. Det sker med det samme og kan ikke fortrydes.',
          'Ret dine mål og indstillinger når som helst under Indstillinger.',
          'Du kan klage til Datatilsynet (datatilsynet.dk), hvis du mener, vi behandler dine data forkert.',
        ],
      },
      {
        id: 'cookies',
        title: 'Cookies',
        items: [
          'Vi bruger kun én cookie: login-cookien, som holder dig logget ind. Den er nødvendig og kan ikke læses af andre sider.',
          'Dit valg af lyst eller mørkt tema gemmes i din browser (localStorage) – ikke hos os.',
          'Ingen sporings- eller reklamecookies.',
        ],
      },
      {
        id: 'kontakt',
        title: 'Kontakt',
        items: [
          'Mundfuld.app er et porteføljeprojekt udviklet af én person. Har du spørgsmål om dine data, så skriv til kristiankassoemeier@gmail.com. Du kan også altid se, eksportere og slette dine data selv under Indstillinger.',
        ],
      },
    ],
  },
} as const;
