# Almagro, Buenos Aires: Sources and Design Choices

The map behind the Covid 2020 couple scene (`packages/registry/cities/buenos-aires-almagro/`), checked on
10 December 2026.

## Map

- OpenStreetMap, ODbL, baked once by `city-map-fetch.ts` and `city-map-bake.ts`. The credit stays shown over the view.
- Extent: Almagro between Avenida Corrientes (Subte B, Medrano) and Avenida Rivadavia (Subte A, Castro Barros and
  Loria), from the Abasto edge in the east to Avenida La Plata, plus the Caballito edge along Rivadavia to Parque
  Rivadavia and its pond. The Almagro boundary is OpenStreetMap relation 2222269.
- OpenStreetMap maps few building footprints in Almagro (about 265 in the extent) and 24 trees. The rest come from the
  city's own surveys, imported by `city-map-import.ts` (`map.imports` in `city.json`) and credited over the view:
  - Buildings: Tejido urbano, Secretaría de Desarrollo Urbano, Buenos Aires Ciudad (CC BY 2.5 AR), a photogrammetric
    survey of every building volume with its height in metres and its lot (`smp`). Each lot's touching volumes of one
    storey band (1, 2, 3 to 4, 5 to 7, 8 to 11, 12 and up) are joined into one outline at the tallest height; volumes
    under 8 m² are left out, and so is any volume whose centre lies in a building OpenStreetMap maps. About 18,000
    buildings result, with their real heights: the narrow deep lots, one-storey back rooms, PH blocks and towers.
  - Street trees: Arbolado público lineal 2017-2018, Buenos Aires Ciudad (CC BY 2.5 AR), every tree with its species
    (mostly ash, plane, tipa and paraíso). Trees within 1.5 m of a mapped one are left out.
- Ground floors holding a mapped shop, café, bar, restaurant or pharmacy draw as shopfronts (`city-map-shops.ts`).
- Palette (`palette` in `city.json`): plaster fronts in cream, ochre, grey and white, a fifth in bare brick (the
  1960s and 1970s blocks), red-tile and grey-membrane flat roofs, grey vereda slabs, brick-dust park paths.
- Night: the ground floors along Corrientes, Rivadavia, Medrano and Díaz Vélez are lit after dusk.
- Housing typologies: the casa chorizo (a long one-storey house on a deep, narrow lot, rooms along a side patio) and
  the propiedad horizontal block of flats. Interiors are designed, not surveyed.
- Transport: Subte A and eight colectivo lines baked from OpenStreetMap routes ([transit.md](transit.md)); road
  traffic with black-and-yellow taxis (`traffic` in `city.json`).

## Places of the scene

- The couple's flat: Palacio Raggio, Avenida Rivadavia 4498 (OpenStreetMap way 549052673, building=apartments,
  7 levels).
- Dia Market, Avenida Rivadavia (way 476443982, shop=supermarket) and FarmaPlus, Avenida Rivadavia by Avenida La Plata
  (way 476445274, amenity=pharmacy). Both are taken from today's map; that each traded in March 2020 is not verified.

## Climate (`buenos-aires`)

- Monthly mean temperature, mean daily high and low (the range is their difference), relative humidity, precipitation
  and precipitation days: Servicio Meteorológico Nacional normals 1991 to 2020, Buenos Aires Observatorio Central, as
  tabulated in Wikipedia, "Climate of Buenos Aires" (read 10 December 2026).
- Prevailing wind from the northeast (the South Atlantic High), with the Pampero from the south behind cold fronts:
  same article and SMN pages it cites.
- Mean wind speed and the model's front, shower cell, drizzle and fog rates are estimates, not normals: set to give the
  cited annual rainfall (1,258 mm over about 98 days) with summer convective storms and winter frontal rain.

## Scene context (from SCENES_DESIGN.md)

- Decree 297/2020: mandatory isolation from 20 March 2020; 23 March bridge holiday, 24 March national holiday; outings
  for food and medicine; balcony applause for health workers at 21:00; extension to 12 April announced on Sunday
  29 March (decree 325/2020, 31 March).

## City society

- `society/buenos-aires-almagro`: 20 invented households; every workplace, school and plaza is a real mapped place,
  anchored by its OpenStreetMap name in `city.json` (`anchors`).
- Its crowd (`population/buenos-aires-almagro`) stands for Almagro's 131,699 residents in the 2010 census (INDEC) at one
  in ten. Outing hours follow porteño habit (lunch at 13:00, dinner at 21:00) as estimates, not published figures.
