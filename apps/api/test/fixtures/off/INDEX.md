# OFF-fixtures

Rigtige svar fra Open Food Facts (API v2, `/api/v2/product/{kode}.json?fields=code,product_name,product_name_da,brands,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,serving_quantity_unit,countries,nutriments`), gemt som `<stregkode>.json`.
Kun de felter vi beder om; `nutriments` er skåret ned til de nøgler vi læser (energy-kcal_100g, energy-kj_100g, proteins_100g, carbohydrates_100g, fat_100g, fiber_100g, sugars_100g, salt_100g).
Automatiske tests bruger kun disse filer – de kalder aldrig OFF.

## Fra data/info-about-FCDB-and-OFF.md, afsnit 3

Lavet i hånden ud fra tabellen i afsnit 3 (kørsel mod produktion 26. nov. 2026) – ingen andre værdier.

| Stregkode       | Resultat                                         |
| --------------- | ------------------------------------------------ |
| `4016241030603` | Skyr Natur – Arla – 450 g                        |
| `5701975303701` | Bio-Skyr natur – Bio Skyr Thise von Senns – 400g |
| `0000000000000` | Ikke fundet (`status: 0`)                        |

## Fra Kristians billeder (pictures-and-voice/pictures-of-barcodes/)

Genereret af `scripts/read-barcodes.ts` den 2026-11-26. Aflæst: 25 af 32 billeder; fundet i OFF: 22.
Opslag først på staging (world.openfoodfacts.net); kun koder staging ikke kendte, er prøvet én gang på produktion (world.openfoodfacts.org). Kolonnen "Server" viser, hvor fixturen kommer fra.

| Billede      | Stregkode       | OFF         | Produktnavn                 | Server                  |
| ------------ | --------------- | ----------- | --------------------------- | ----------------------- |
| IMG_5667.JPG | `5705830000170` | fundet      | Ice Tea med ferskensmag     | world.openfoodfacts.net |
| IMG_5668.JPG | `7310070001689` | fundet      | Dansk vand med citrus       | world.openfoodfacts.net |
| IMG_5669.JPG | `5705830020666` | fundet      | Honning Og Sennepsdressing  | world.openfoodfacts.net |
| IMG_5670.JPG | `5705830012937` | fundet      | –                           | world.openfoodfacts.net |
| IMG_5671.JPG | `5705830607003` | ikke fundet | –                           | staging + produktion    |
| IMG_5672.JPG | `5704062370846` | fundet      | Matilde kakao               | world.openfoodfacts.net |
| IMG_5673.JPG | `5704062370846` | fundet      | Matilde kakao               | world.openfoodfacts.net |
| IMG_5674.JPG | `57095936`      | fundet      | Coca-Cola Zero              | world.openfoodfacts.net |
| IMG_5675.JPG | `5705830018663` | fundet      | Remoulade                   | world.openfoodfacts.net |
| IMG_5676.JPG | `5705830020086` | fundet      | Økologisk Jordbær Marmelade | world.openfoodfacts.net |
| IMG_5678.JPG | `7311041075920` | ikke fundet | –                           | staging + produktion    |
| IMG_5679.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5680.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5681.JPG | `5705830606747` | fundet      | Leverpostej øko             | world.openfoodfacts.net |
| IMG_5682.JPG | `5707196205213` | fundet      | Veggiepålæg med peberfrugt  | world.openfoodfacts.net |
| IMG_5683.JPG | `8437007225839` | ikke fundet | –                           | staging + produktion    |
| IMG_5684.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5685.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5686.JPG | `5705830003522` | fundet      | Mayonnaise Light            | world.openfoodfacts.net |
| IMG_5687.JPG | `5705830614728` | fundet      | Lagret Smale Skiver         | world.openfoodfacts.net |
| IMG_5688.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5689.JPG | `7311041077153` | fundet      | Ristede Løg                 | world.openfoodfacts.net |
| IMG_5690.JPG | `5705830616371` | fundet      | Mild Skiveost               | world.openfoodfacts.org |
| IMG_5691.JPG | `5760466904919` | fundet      | Kærgården                   | world.openfoodfacts.net |
| IMG_5692.JPG | `5760466904919` | fundet      | Kærgården                   | world.openfoodfacts.net |
| IMG_5693.JPG | `5707446145016` | fundet      | Hindbærmarmelade            | world.openfoodfacts.org |
| IMG_5694.JPG | `5707446145009` | fundet      | jordbær marmelade           | world.openfoodfacts.org |
| IMG_5695.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5696.JPG | `5712877579729` | fundet      | Økologisk Jordbær Marmelade | world.openfoodfacts.net |
| IMG_5697.JPG | ikke aflæst     | –           | –                           | –                       |
| IMG_5698.JPG | `5766632527906` | fundet      | Rønbjerg Is                 | world.openfoodfacts.net |
| IMG_5699.JPG | `5705830614247` | fundet      | Peanut Karamel Isbar        | world.openfoodfacts.net |
