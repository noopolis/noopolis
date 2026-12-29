# Berlin

Map data © OpenStreetMap contributors (ODbL); Trees: Baumbestand Berlin, Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt (dl-de/zero-2.0)

The city register supplies tree kinds and heights where available. Unidentified trees use a seeded garden mix.

## Streets

`street.json` and `street/` hold the surveyed streets of the detailed look: carriageways, kerbs, pavements, tram beds
and what stands on the pavement, from Straßenbefahrung Berlin 2014 and the lamp register Öffentliche Beleuchtung (both
Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt Berlin, dl-de/zero-2.0). Road markings, the coloured
coats of cycle lanes and the rows of parked cars outside the surveyed parking areas are traced from Digitale farbige
TrueOrthophotos 2024 (Geoportal Berlin, dl-de/zero-2.0). Arrows, bicycles, BUS and the fields of cycle streets are
found there by their shape and drawn as clean standard ones; what is neither a sign nor a line is left out. Which car
or bicycle stands at a place is filled in. Signs show the pictures of their number in the traffic code. Every crossing
has a post with the names of two of its streets, where the survey measured one, else on a lamp or by the kerb. Bicycle
stands the survey does not hold and glass containers are OpenStreetMap's. Where the survey leaves a hole (streets
rebuilt since, building sites), the map's own carriageways and pavements lie under it, paved as OpenStreetMap says.
Streets the survey saw as asphalt have setts where OpenStreetMap has them today, and so have its squares; the few
pieces that photos show as asphalt are listed in `city-map-bake-survey-surfaces.ts`. The slabs of the Bebelplatz and
the ground round the opera are read off the orthophoto. Trees of the map that would stand in a real lane move to the
pavement beside it. Unter den Linden between Friedrichstraße and Charlottenstraße was rebuilt after the survey: its
kerbs are read off the orthophoto too (`city-map-traced.json` beside the scripts).

The lawns, beds, paths and trees of churchyards, parks and courtyards are traced from the same orthophoto with the
height models of the ground and of the surface, the green areas and the register of buildings (ALKIS), all from the
Geoportal Berlin (dl-de/zero-2.0), and OpenStreetMap's paths. `street/far_*.json` hold the same ground for the map
views from farther away.

Write the files again from the repository's root:

1. `node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey-fetch.ts berlin`
2. `python packages/builder/scripts/city-map-trace-photo.py berlin`
3. `python packages/builder/scripts/city-map-trace-marks.py berlin`
4. `python packages/builder/scripts/city-map-trace-yards.py berlin`
5. `node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey.ts berlin`

## Shops

`shops.json` holds where the shops of the open map (OpenStreetMap contributors, ODbL) have their windows: the kind of the
shop, a number that tells two of a kind apart, the word on its board, and the two ends of its front in tenths of a unit.
The word is the trade, such as Bäckerei. Names are never kept. A shop takes the nearest wall of its house that looks at a
street with no house between; churches, civic buildings and stations get none. The Detailed look draws the windows.

Cafés, restaurants and bars also get awnings, menu boards and, where the open map says they have seats outside, tables with
chairs. They are objects of the street's tiles (`street/`), so the script runs again after the street survey's own. A
table stands before a window, never before a door, and only where 1.5 m of pavement stay free for walkers. Its detail keeps
when the place closes: from then on it is put away on evenings from November to March.

`node --conditions=noopolis-source packages/builder/scripts/city-map-bake-shops.ts berlin`
