# Doral (G20 2026): Sources and Design Choices

The map behind the G20 Summit, Trump National Doral preset (`packages/registry/cities/doral/`). The summit's venue and dates were checked against public sources on 7 December 2026.

## Summit facts

- 21st G20 Leaders' Summit, United States presidency, at Trump National Doral Miami, Doral, Florida.
- Dates: 14 to 15 December 2026. The venue and dates are unchanged from the earlier reports. The preset uses them.
- Sources: City of Doral, "Doral at the Center of G20" (cityofdoral.com: 14 to 15 December 2026 at Trump National Doral Miami; security and traffic effects from 10 December, Doral Central Park closed 11 to 16 December); CBS News and NBC News on the venue announcement (September 2025); Chicago Council on Global Affairs (globalaffairs.org), "G20 Leaders Are Headed to Miami".

## Map

- OpenStreetMap, ODbL, baked once by `city-map-fetch.ts` and `city-map-bake.ts`. The credit stays shown over the view.
- Covers the resort (clubhouse, Legends Ballroom, spa, villa lodges), the golf courses, NW 36th St, NW 87th Ave, the Palmetto Expressway and Downtown Doral.
- Landmarks drawn as themselves: Trump National Doral Miami clubhouse, Legends Ballroom, The Trump Spa. Interiors are designed, not surveyed.
- Roads: cars drive the streets between every place's door (`transport.drive`), so delegations' motorcades run on the real roads.

## Preset on this map

- G20 Summit, Trump National Doral (`g20-world`). Officeholders are unchanged from `summit-worlds.ts` (20 October 2026); no change by the summit date was found.
