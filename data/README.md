# Data sources

## The Danish Food Composition Database (FCDB), version 6.1

File: `FCDB_6.1_Dataset.xlsx` (unmodified, as downloaded from DTU's data archive).

> Marija Langwagen, Jette Jakobsen and Anders Poulsen: The Danish Food Composition Database, version 6.1, May 2026, National Food Institute, Technical University of Denmark. https://doi.org/10.11583/DTU.32312844 – licensed under CC BY 4.0.

License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Mundfuld imports this file into its database
(`npm run import:fcdb`); nutrition values shown in the app come from it unchanged.

The PDF documentation that accompanies the dataset is © DTU and is intentionally not included in this repository.
Download it from the DOI above.

## Open Food Facts

Barcode products are looked up live from [Open Food Facts](https://world.openfoodfacts.org) and cached.
Open Food Facts data is available under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).

## Details

See [info-about-FCDB-and-OFF.md](info-about-FCDB-and-OFF.md) for file structure, API usage and rate limits.
