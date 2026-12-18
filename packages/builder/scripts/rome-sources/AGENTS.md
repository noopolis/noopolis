# Rome Sources Data Folder

Machine-readable archaeological, spatial, sculptural, interior, workshop, material, and licence datasets for growing Imperial Rome (AD 320) inside the Aurelian Walls in `@noopolis/builder`.

## Rules

- Keep every file at 399 lines or fewer; split datasets by district and kind.
- Every spatial record must carry coordinates (`lon`, `lat`, `coord_frame`), `regio` or `district`, `source`, `licence`, and `status` (`excavated`, `attested_fur`, `reconstructed`, or `guessed`).
- Real places only, true scale. Label reconstructed or guessed geometry and dimensions plainly.
- Never include Google Earth, Google Maps, Google Street View, or Google 3D Tiles data.
- Restricted sources (Stanford Digital Forma Urbis, Digital Augustan Rome, DARMC CC BY-NC-SA, museum portals) are facts-only: never copy their plans, vectors, images, or prose.
- SITAR open geoservices are CC BY-SA 4.0: record metadata and layer inventory only here; do not mix SITAR geometry into non-SA map bakes without owner sign-off.
- Nothing sexual: no explicit artworks referenced or downloaded.
- Images must be strictly Public Domain, CC0, or CC BY (never CC BY-SA, CC BY-NC, or restricted museum photos). Binary images stay out of git under `.local-evidence/cities/rome/sources/images/` with `credits.csv`.
- No em dashes anywhere in any file or commit.
- Run `node packages/builder/scripts/rome-sources/verify-rome-sources.ts` after any edit.
