# Berlin-Zehlendorf Public Transport Timetable Reference

Baked into `packages/registry/cities/berlin-zehlendorf/transit.json` from OpenStreetMap route relations
(`route=light_rail`, `route=bus`) clipped to the extent around Mexikoplatz, Waldsee and Schlachtensee
(`areas.geo.json`). Headways come from the published S-Bahn Berlin and BVG weekday timetables.

| Line | Mode | Operator | Stops in extent | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: |
| S1 | train | S-Bahn Berlin | Mexikoplatz, Schlachtensee | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 |
| 118 | bus | BVG | U Krumme Lanke, Forststraße, S Mexikoplatz, Niklasstraße, Potsdamer Chaussee/Lindenthaler Allee | 10 | 10 | - | 20 | 05:00-00:30 | 80 |
| 622 | bus | BVG | the same corridor in the other direction | 15 | 20 | - | 20 | 05:30-23:30 | 75 |

## Notes

- The S1 (Wannseebahn) runs in its cutting on the real alignment through S Mexikoplatz and S Schlachtensee in BR 481
  sets; the extent reaches west to Schlachtensee so the line has two stops to ride between.
- Stop names drop the "Berlin" prefix and keep the BVG "S" and "U" prefixes; hub keys ignore them.
- Data attribution: map, route geometry and stops from OpenStreetMap contributors (ODbL).
