# Pompeii AD 79 Sources Dataset

Machine-readable source datasets and licence records for 3D makers building the Pompeii Forum pilot district (`lon 14.4822..14.4884`, `lat 40.7479..40.7512`) and the whole city of Pompeii.

## Coordinate Frames

OpenStreetMap sits roughly 4 m north of P-LOD / PBMP in the Forum district (median OSM minus P-LOD = `+0.26 m E`, `+4.05 m N`, measured in the baseline audit). Every coordinate record declares `coord_frame` (`"P-LOD"`, `"OSM"`, or `"Wikidata/OSM"`). Consumers must transform into a single frame before mixing P-LOD room/parcel coordinates with OSM street coordinates.

## Files and Fields

| File | Contents | Key Fields |
|---|---|---|
| `named-places-district.json` | Every named P-LOD/PBMP place plus key Forum monuments inside the pilot bbox | `address`, `name`, `aliases`, `type`, `plod_id`, `footprint_id`, `area_sqm`, `lon`, `lat`, `coord_frame`, `district`, `source`, `licence`, `status` |
| `named-places-city-1.json`, `named-places-city-2.json` | All remaining named P-LOD/PBMP places and key monuments citywide | Same schema as `named-places-district.json` |
| `street-furniture-fountains.json` | Public street fountains (*lacus*), Forum district complete + citywide | `id`, `name`, `address`, `lon`, `lat`, `coord_frame`, `district`, `material`, `dimensions_m`, `notes`, `source`, `licence`, `status` |
| `street-furniture-stepping-stones.json` | Stepping-stone crossings (*pondera*) with stone counts and cart-wheel gaps | `id`, `street`, `address`, `lon`, `lat`, `coord_frame`, `district`, `stone_count`, `wheel_gap_count`, `cart_gauge_m`, `gap_width_m`, `stone_height_m`, `material`, `source`, `licence`, `status` |
| `street-furniture-water-towers-drains-kerbs.json` | Castellum Aquae, all 14 secondary water towers (*castella*), drain openings, and 69 OSM kerb ways | `id`, `kind`, `subtype`, `name`, `address`, `lon`, `lat`, `coord_frame`, `district`, `height_m`, `material`, `source`, `licence`, `status` |
| `inscriptions-forum-district.json` | Non-erotic painted election notices (*programmata*), signs, and graffiti in the Forum district | `cil_iv`, `kind`, `latin_text`, `translation`, `address`, `plod_id`, `lon`, `lat`, `wall_face`, `paint_colour`, `source`, `licence`, `status` |
| `inscriptions-citywide.json` | Key non-erotic *programmata*, signs, and graffiti citywide | Same schema as `inscriptions-forum-district.json` |
| `shops-thermopolia.json` | Thermopolia, cauponae, and popinae with counter shape, *dolia* count, and facade notes | `address`, `plod_id`, `name`, `shop_kind`, `lon`, `lat`, `district`, `counter_shape`, `dolia_count`, `painted_front_notes`, `source`, `licence`, `status` |
| `shops-bakeries.json` | Commercial bakeries (*pistrina*) with millstone counts and brick oven notes | `address`, `plod_id`, `name`, `shop_kind`, `lon`, `lat`, `district`, `millstone_count`, `brick_oven`, `notes`, `source`, `licence`, `status` |
| `house-tragic-poet.json` | Complete 20-space plan of the House of the Tragic Poet (`VI.8.3-5`, `r6-i8-p5`) | `room_code`, `plod_space_id`, `function`, `lon`, `lat`, `area_sqm`, `width_m`, `depth_m`, `floor`, `wall_decoration`, `artworks`, `source`, `licence`, `status` |
| `house-lupanar.json` | Complete 9-space ground floor (`VII.12.18`) + reconstructed upper storey (`VII.12.20`) | Same room schema; erotic panels and explicit graffiti excluded |
| `houses-named-citywide.json` | Room plans and non-erotic artworks for House of the Faun, Vettii, Menander, and Villa of the Mysteries | House header + `key_rooms` array with P-LOD space metrics and artwork bindings |
| `forum-district-materials.json` | Attested per-surface materials for 25 Forum-district monuments and typologies | `address`, `plod_id`, `name`, `walls`, `cladding`, `plaster_colours`, `floors`, `roofs`, `source`, `licence`, `status` |
| `artworks-images.json` | 23 verified PD/CC0/CC BY/CC BY-SA artwork and Four Pompeian Style images + rejected log | `id`, `kind`, `subject`, `target`, `location`, `local_file`, `url`, `author`, `licence`, `licence_page_checked`, `status`; plus `rejected` |
| `material-references.json` | 17 verified PD/CC0/CC BY/CC BY-SA material and street-furniture reference photos + rejected log | Same schema as `artworks-images.json` |
| `verify-pompeii-sources.ts` | Standalone validation script checking schema, licences, exclusions, line limits, and em dashes | Run via `node packages/builder/scripts/pompeii-sources/verify-pompeii-sources.ts` |

## Credits and Licences

- **P-LOD / PBMP RDF (`property.ttl`, `space.ttl`, `style.ttl`)**: Creative Commons Attribution (CC BY), with use of `urn:p-lod:id:*` URNs counting as attribution (`http://p-lod.org/`).
- **P-LOD CSV (`p-lod/p-lod-csv`)**: CC0 1.0 Universal (`LICENSE` verified on GitHub).
- **OpenStreetMap**: Map data (c) OpenStreetMap contributors, Open Database License (ODbL 1.0).
- **Wikidata**: CC0 1.0 Universal.
- **CIL IV (Zangemeister 1871; Mau and Zangemeister 1898-1909)**: Public domain primary Latin texts and findspot facts; English translations authored fresh.
- **Wikimedia Commons Images (40 clean local files under `.local-evidence/cities/pilot/sources/images/`)**: Public Domain, CC0 1.0, CC BY 2.0/3.0/4.0, or CC BY-SA 3.0/4.0 with full credits (author, original Commons URL, licence link, changes, and ShareAlike licence on derived assets). Full per-file attribution in `.local-evidence/cities/pilot/sources/images/credits.csv`.
- **Restricted / Facts-Only Consulted Sources**: Ancient Graffiti Project (CC BY-NC-SA 4.0 texts; photos copyright Italian state), EDR (CC BY-NC-SA 4.0), EDCS (copyright University of Zurich), PBMP web GIS (copyright PBMP), Pompeii in Pictures (copyright Bob Dunn / Parco permission), MANN official catalogue (Italian Cultural Heritage Code), scholarly monographs (Mau 1899 PD text; Ohlig 2001; Jansen 2002; Ellis 2004; Ling 2005; Dobbins and Foss 2007; Poehler 2017). Only uncopyrightable archaeological facts were extracted; zero images, plans, or editorial prose were copied.
- **Rejected**: Google Earth, Google Maps, Google 3D Tiles, NC (NonCommercial), ND (NoDerivatives), restricted museum/site photos (including Pompeii in Pictures uploads), erotic/Priapus/Lupanar paintings, and explicit graffiti.
