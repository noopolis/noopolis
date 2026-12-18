# Pompeii Sources Data Folder

Machine-readable archaeological, epigraphic, architectural, material, and image-credit datasets for the Pompeii AD 79 pilot in `@noopolis/builder`.

## Rules

- Keep every file at 399 lines or fewer; split large datasets into numbered or regional JSON files.
- Every record must carry coordinates (`lon`, `lat`, `coord_frame`) or a Fiorelli/P-LOD address, plus `source`, `licence`, and `status` (`excavated`, `reconstructed`, or `guessed`).
- Never include Google Earth, Google Maps, or Google 3D Tiles data.
- Never include sexual or erotic frescoes, erotic graffiti, or Lupanar wall paintings (the Lupanar building plan, rooms, and masonry stay; erotic panels and graffiti are excluded).
- Images may be Public Domain, CC0, CC BY, or CC BY-SA with full credits (author, original URL, licence link, changes, and ShareAlike marking on derived assets). NC, ND, restricted museum/site photos, and Google data stay rejected. Binary image files stay out of git under `.local-evidence/cities/pilot/sources/images/`.
- No em dashes in any file or commit.
- Run `node packages/builder/scripts/pompeii-sources/verify-pompeii-sources.ts` after any edit.
