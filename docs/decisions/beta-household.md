# Beta "household" – Fælles aftensmad (TODO 8.6): beslutninger

Bygget 28. nov. 2026 på grenen `household`. Kristian har godkendt featuren inkl. den nye datamodel. Migration `0011_household` (kun nye tabeller) – **ikke kørt mod Neon endnu**. Appen (`apps/mobile`) er ikke rørt; den viser kun de beta-kontakter, den har UI til.

## Datamodel

| Hvad                                                                                                                                                | Hvorfor                                                                                      | Sådan ændres den                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `households` (id, created_at) – ingen persondata                                                                                                    | Gruppen; alt personligt ligger i tabeller med `user_id`                                      | `schema.ts`                                               |
| `household_members` med `user_id` som primærnøgle                                                                                                   | En bruger er i højst én husstand                                                             | –                                                         |
| `household_invitations` (inviter_id, `token_hash`, expires_at)                                                                                      | Kun SHA-256 af tokenet gemmes – et databaselæk kan ikke bruges til at komme ind              | `services/household.ts`                                   |
| `shared_meals` (from_user_id, to_user_id, date, meal, claimed_at, expires_at) + `shared_meal_items` (food_id, grams, unit, unit_count)              | Forslaget er en kopi af afsenderens varer og mængder; ingen næring gemmes (beregnes ved gem) | –                                                         |
| Alle `user_id`-kolonner `ON DELETE CASCADE`; med i eksporten (`household`, `householdInvitations`, `sharedMeals` med `direction`) og i `me.test.ts` | CLAUDE.md-reglen for nye brugertabeller                                                      | `services/account.ts`                                     |
| Eksporten indeholder aldrig den anden parts id eller navn                                                                                           | Det er ikke mine data                                                                        | –                                                         |
| Gemt forslag bruger `logSource 'repeat'`                                                                                                            | Undgår at ændre `diary_entries`-constrainten; "logget fra et eksisterende måltid" passer     | Ny log-kilde = migration på `diary_entries_log_source_ck` |

## Regler

| Hvad                                                                                                                                                                                          | Hvorfor                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Invitation: 32 tilfældige bytes (base64url, 43 tegn), engangs, udløber efter 7 dage. Linket er `/husstand#<token>` – tokenet står i fragmentet og sendes kun i request-body                   | Fragmentet når aldrig server-logs eller Referer; web fjerner det fra adresselinjen, når det er læst |
| "Begge skal acceptere": inviteren laver linket, den inviterede ser fornavnet og trykker "Ja, deltag". Forhåndsvisning alene ændrer intet                                                      | TODO 8.6                                                                                            |
| Accept tænder `household`-kontakten for den inviterede                                                                                                                                        | Ellers ville UI'et være skjult lige efter, man har sagt ja                                          |
| Maks 6 medlemmer (`HOUSEHOLD_MAX_MEMBERS`), maks 3 aktive links pr. bruger, maks 20 ventende forslag pr. modtager                                                                             | Små grupper; ingen spam                                                                             |
| Rate limits (hukommelse, pr. bruger): 10 nye links/time, 30 forhåndsvisninger+accept/time (tokengætning), 30 delinger/time                                                                    | SPEC 11: rate limiting; DB-grænserne ovenfor gælder på tværs af instanser                           |
| Kun fornavn vises: første ord af `users.name`; et navn, der er emailens lokale del (Google/Apple uden navn) eller indeholder `@`, vises som "Mundfuld-bruger" (`householdFirstName` i shared) | Aldrig email til andre                                                                              |
| Deling: serveren kopierer afsenderens **egen** dagbog for dato+måltid til de valgte medlemmer af **samme** husstand. Klienten sender kun dato, måltid og modtagere                            | Ingen kan sende noget, de ikke selv har spist, eller læse andres dagbog                             |
| Modtageren accepterer med sine egne gram pr. vare (varen tages fra forslaget, ukendte `itemId` → 400) via `addEntries` → næring fra `foods` på serveren                                       | Intet skrives i en andens dagbog uden accept                                                        |
| Accept "claimer" rækken først (`claimed_at`, 60 s) og sletter den efter gem; ved fejl frigives den                                                                                            | Dobbelttryk logger ikke to gange (neon-http har ingen transaktioner)                                |
| Forslag udløber efter 3 dage; afsender (træk tilbage) og modtager ("Nej tak") kan slette. Andre får 404                                                                                       | –                                                                                                   |
| Forlad husstand (`DELETE /api/household/membership`) virker uden beta-kontakten; sletter ventende forslag til/fra brugeren og brugerens links; en husstand med ≤ 1 tilbage opløses            | "Kan fjernes når som helst af begge parter". Man kan ikke smide andre ud – man kan selv gå          |
| Demo-brugere: 403 på invitér, forhåndsvis, accept og del                                                                                                                                      | Anonyme 24-timers konti skal ikke forbindes med rigtige personer                                    |
| Daglig cron (`/api/cron/transcript-cleanup`) sletter udløbne links/forslag og husstande med < 2 medlemmer (fx efter kontosletning)                                                            | Ingen ny cron (Hobby)                                                                               |

## API (`/api/household`, bag `requireAuth`, `no-store`)

`GET /` · `POST /invitations` (beta) · `POST /invitations/preview` `{ token }` · `POST /invitations/accept` `{ token }` · `DELETE /invitations/:id` · `DELETE /membership` · `GET /shares` (indgående) · `POST /shares` `{ date, meal, toUserIds }` (beta) · `POST /shares/:id/accept` `{ date, meal, items: [{ itemId, grams, unit?, unitCount? }] }` · `DELETE /shares/:id`.

Nye fejlkoder: `ALREADY_IN_HOUSEHOLD`, `HOUSEHOLD_FULL`, `INVITATION_INVALID` (ukendt, brugt og udløbet giver samme svar).

## Web

- Indstillinger → "Husstand" (kun med kontakten): medlemmer (fornavne), "Lav invitationslink" (kopiér/del), ubrugte links med "Træk tilbage", "Forlad husstanden" (bekræftes).
- `/husstand#<token>` (ingen guard): logget ud → "Log ind … og åbn linket igen".
- Dagbogen: "Forslag fra din husstand" øverst (portion ½/1/1½/2×, gram pr. vare, fravælg varer, vælg måltid, "Gem i min dagbog"/"Nej tak") og "Del" under hvert måltid med varer.
- Privatlivsteksten (`da.privacy`) har en ny sektion "Fælles aftensmad (husstand)" + linjer under "Hvad vi gemmer" og "Hvor længe".

## Ikke bygget

- Appen (`apps/mobile`).
- At komme tilbage til invitationen automatisk efter login (login har ingen return-URL endnu).
- At fjerne et andet medlem.
