# Berlin

Map data © OpenStreetMap contributors (ODbL); Trees: Baumbestand Berlin, Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt (dl-de/zero-2.0)

The city register supplies tree kinds and heights where available. Unidentified trees use a seeded garden mix.

## Streets

`street.json` and `street/` hold the surveyed streets of the detailed look: carriageways, kerbs, pavements, tram beds
and what stands on the pavement, from Straßenbefahrung Berlin 2014 and the lamp register Öffentliche Beleuchtung (both
Senatsverwaltung für Mobilität, Verkehr, Klimaschutz und Umwelt Berlin, dl-de/zero-2.0). Road markings, the coloured
coats of cycle lanes and the rows of parked cars outside the surveyed parking areas are traced from Digitale farbige
TrueOrthophotos 2024 (Geoportal Berlin, dl-de/zero-2.0). Which car or bicycle stands at a place is filled in.
Where the survey leaves a hole (streets rebuilt since, building sites), the map's own carriageways and pavements lie
under it with the same paving. Trees of the map that would stand in a real lane move to the pavement beside it.

Write the files again from the repository's root:

1. `node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey-fetch.ts berlin`
2. `python packages/builder/scripts/city-map-trace-photo.py berlin`
3. `node --conditions=noopolis-source packages/builder/scripts/city-map-bake-survey.ts berlin`
