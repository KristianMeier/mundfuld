# AI-evals 2026-11-28 – multiMeal (beta, 8 cases with time words)

Model: `claude-sonnet-5-5` · 8 cases (mode: text) · pipeline: parse → Zod → FCDB matching (same code as `POST /api/log/parse`).

| Metric | Result |
|---|---|
| Items found (recall) | 100 % (17/17) |
| Correct items (precision) | 100 % (18/18) |
| Grams within range | 100 % (17/17) |
| Correct FCDB match | – (0/0) |
| Non-food → no items | – (0/0) |
| Items marked "Er det rigtigt?" | 22 % (4/18) |
| Day/meal right (beta multiMeal) | 100 % (17/17) |
| Errors | 0 |
| Latency (Claude + matching) | median 3783 ms, max 4337 ms |
| Tokens | 19047 in (incl. 8096 cache write + 8096 cache read) / 1852 out |
| Claude cost (list prices) | $0.045 total · $0.0057 per case |

## Per category

| Category | Recall | Precision | Grams | FCDB match |
|---|---|---|---|---|
| tidsord | 100 % | 100 % | 100 % | – |

## Cases

| Case | Input | Result | Problems |
|---|---|---|---|
| tid-01 | “i går aftes fik jeg lasagne, og i dag til morgenmad havregryn med mælk” (i går aftes + i dag til morgenmad) | lasagne → (ingen) 350 g ⚠ [-1/dinner]; havregryn → Havregryn, uspec. 40 g [0/breakfast]; mælk, let → Letmælk, konventionel (ikke-økologisk) 150 g [0/breakfast] | ✓ |
| tid-02 | “to rugbrød med leverpostej til frokost” (måltid uden dag) | rugbrød → Rugbrød, fuldkorn, industrifremstillet 90 g [0/lunch]; leverpostej → Leverpostej 35 g [0/lunch] | ✓ |
| tid-03 | “en banan” (ingen tidsord = valgt dag og måltid) | banan → Banan, rå 120 g | ✓ |
| tid-04 | “i forgårs til aftensmad spiste jeg frikadeller og kartofler” (i forgårs, gælder flere varer) | frikadelle → (ingen) 150 g ⚠ [-2/dinner]; kartoffel, kogt → Kartoffel, kogt 250 g [-2/dinner] | ✓ |
| tid-05 | “i går til frokost en rugbrød med ost, og nu en kop kaffe” (i går til frokost + nu) | rugbrød → Rugbrød, fuldkorn, industrifremstillet 45 g [-1/lunch]; smør → Smør, saltet 5 g [-1/lunch]; ost → Ost, fast, 45+, alle typer 18 g [-1/lunch]; kaffe, sort → Kaffe, drikkeklar 250 g | ✓ |
| tid-06 | “for to uger siden spiste jeg en pizza” (mere end 7 dage tilbage → i dag) | pizza → Pizza, dybfrost, uspec. 450 g ⚠ | ✓ |
| tid-07 | “i aftes en øl” (i aftes om morgenen = i går) | øl → Pilsner, almindelig, 4-5 % vol. 330 g [-1/dinner] | ✓ |
| tid-08 | “i går: morgenmad skyr, frokost en sandwich, aftensmad laks med ris” (en hel dag i én besked) | skyr → Skyr, 0.2 % fedt 150 g [-1/breakfast]; sandwich → Sandwich med skinke og ost, salat og dressing, fastfood 180 g ⚠ [-1/lunch]; laks, ovnbagt → Laks, atlantisk, vild, rå 130 g [-1/dinner]; ris, kogt → Ris, kogte 150 g [-1/dinner] | ✓ |

⚠ = needsReview ("Er det rigtigt?") · ranges in `evals/cases.jsonl` are portion estimates, never nutrition values.

