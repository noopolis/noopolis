# Tokyo (Chiyoda and Chuo) Public Transport Timetable Reference

Baked into `packages/registry/cities/tokyo/transit.json` from OpenStreetMap route relations (`route=train`, `route=subway`) and `railway=subway_entrance` nodes clipped to the Chiyoda and Chuo map extent (`areas.geo.json`). Operator timetables come from published JR East, Tokyo Metro and Toei Subway weekday schedules.

## Lines in the Chiyoda and Chuo extent

| Line | Mode | Operator | Corridor in extent | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity | Vehicle model |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | --- |
| JY | train | JR East | Elevated viaduct: Akihabara, Kanda, Tokyo, Yurakucho | 3 | 4 | 8 | 25 | 04:30-01:00 | 450 | `jr-e235` |
| JK | train | JR East | Elevated viaduct: Akihabara, Kanda, Tokyo, Yurakucho | 3 | 5 | 10 | 25 | 04:30-01:00 | 450 | `jr-e233-kt` |
| JC | train | JR East | Elevated viaduct: Tokyo, Kanda, Ochanomizu | 3 | 5 | 10 | 25 | 04:30-00:45 | 450 | `jr-e233` |
| JB | train | JR East | Elevated cross-viaduct: Akihabara, Ochanomizu | 3 | 5 | 10 | 25 | 04:30-00:45 | 450 | `jr-e231-sobu` |
| JO | train | JR East | Underground tunnel: Shin-Nihombashi, Tokyo | 5 | 8 | 15 | 30 | 04:45-00:30 | 450 | `train` |
| G | subway | Tokyo Metro | Underground: Kanda, Mitsukoshimae, Nihombashi, Kyobashi, Ginza | 3 | 5 | 8 | 20 | 05:00-00:30 | 360 | `train` |
| M | subway | Tokyo Metro | Underground: Kasumigaseki, Ginza, Tokyo, Otemachi, Awajicho | 3 | 4 | 8 | 20 | 05:00-00:30 | 360 | `train` |
| H | subway | Tokyo Metro | Underground: Kasumigaseki, Hibiya, Ginza, Higashi-Ginza, Hatchobori, Kayabacho, Kodemmacho | 3 | 5 | 10 | 20 | 05:00-00:30 | 380 | `train` |
| T | subway | Tokyo Metro | Underground: Kudanshita, Takebashi, Otemachi, Nihombashi, Kayabacho | 3 | 5 | 10 | 20 | 05:00-00:30 | 420 | `train` |
| C | subway | Tokyo Metro | Underground: Kasumigaseki, Hibiya, Nijubashimae, Otemachi, Shin-ochanomizu | 3 | 5 | 10 | 20 | 05:00-00:30 | 420 | `train` |
| Y | subway | Tokyo Metro | Underground: Sakuradamon, Yurakucho, Ginza-itchome, Shintomicho | 3 | 5 | 10 | 20 | 05:00-00:30 | 420 | `train` |
| Z | subway | Tokyo Metro | Underground: Kudanshita, Jimbocho, Otemachi, Mitsukoshimae | 3 | 5 | 10 | 20 | 05:00-00:30 | 420 | `train` |
| A | subway | Toei | Underground: Higashi-Ginza, Takaracho, Nihombashi | 4 | 6 | 10 | 20 | 05:00-00:30 | 380 | `train` |
| I | subway | Toei | Underground: Hibiya, Otemachi, Jimbocho | 4 | 6 | 10 | 20 | 05:00-00:30 | 360 | `train` |
| S | subway | Toei | Underground: Iwamotocho, Ogawamachi, Jimbocho, Kudanshita | 4 | 6 | 10 | 20 | 05:00-00:30 | 400 | `train` |

## Notes

- JR East elevated lines (JY, JK, JC, JB) run on the real brick and concrete viaduct tracks through Tokyo Station, Yurakucho, Kanda, Akihabara and Ochanomizu, with viaduct elevation derived strictly from OSM `bridge` segments and viaduct structures.
- JR Sobu Rapid / Yokosuka (JO) and all 10 Tokyo Metro and Toei lines inside the extent run underground (`underground: true`), with street-level entrances baked from OSM `railway=subway_entrance` nodes and placed clear of roads, rails, crossings and buildings.
- Tokyo Metro Namboku Line (N) and Toei Oedo Line (E) pass outside the Chiyoda and Chuo extent polygon and have zero stops inside it, so they are omitted by the bake.
- Major transfer hubs where lines share a station place: Tokyo (JY, JK, JC, JO, M), Kanda (JY, JK, JC, G), Akihabara (JY, JK, JB), Ochanomizu (JC, JB), Yurakucho (JY, JK, Y), Otemachi (M, T, C, Z, I), Ginza (G, M, H), Hibiya (H, C, I), Nihombashi (G, T, A), Mitsukoshimae (G, Z), Jimbocho (Z, I, S), Kudanshita (T, Z, S), Kasumigaseki (M, H, C), Higashi-Ginza (H, A), Kayabacho (H, T).
- Data attribution: Map, route geometry and subway entrances from OpenStreetMap contributors (ODbL).
