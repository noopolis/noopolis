# Midtown Manhattan Public Transport Timetable Reference

Baked into `packages/registry/cities/new-york/transit.json` from OpenStreetMap route relations (`route=subway`,
`route=bus`) clipped to the Midtown extent (`areas.geo.json`, 28th to 54th Street, Tenth to First Avenue). Headways
come from the published MTA weekday subway and bus schedules.

| Line | Mode | Operator | Stops in extent | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: |
| 1 | subway | MTA | 28 St, 34 St-Penn Station, Times Sq-42 St, 50 St | 4 | 6 | 15 | 20 | 24 h | 420 |
| A | subway | MTA | 34 St-Penn Station, 42 St-Port Authority, 50 St | 5 | 8 | 15 | 20 | 24 h | 450 |
| E | subway | MTA | 34 St-Penn Station, 42 St-Port Authority, 50 St, 5 Av/53 St, Lexington Av/53 St | 5 | 8 | 15 | 20 | 24 h | 420 |
| F | subway | MTA | 34 St-Herald Sq, 42 St-Bryant Park, 47-50 Sts-Rockefeller Ctr, 5 Av/53 St, Lexington Av/53 St | 5 | 8 | 15 | 20 | 24 h | 420 |
| Q | subway | MTA | 28 St, 34 St-Herald Sq, Times Sq-42 St, 49 St | 5 | 8 | 15 | 20 | 24 h | 420 |
| 6 | subway | MTA | 33 St, Grand Central-42 St, 51 St | 4 | 6 | 15 | 20 | 24 h | 420 |
| 7 | subway | MTA | Times Sq-42 St, 5 Av, Grand Central-42 St | 3 | 5 | 12 | 20 | 24 h | 420 |
| M42 | bus | MTA | 42nd Street crosstown, Tenth to First Avenue (13 stops) | 5 | 8 | 20 | 20 | 24 h | 80 |
| M15 | bus | MTA | Second Avenue, 54th to 36th Street (6 stops) | 6 | 8 | 20 | 20 | 24 h | 85 |

## Notes

- Every subway line runs underground (`underground: true`); its stops surface at the mapped entrances.
- OSM names platforms with their services ("(B,D,F,M)") and files the A, C and E platforms under the Times Square
  complex; the bake's stop-name rules fold them into one stop per station, and the A and E stop at 42 St-Port
  Authority under the New York Times Building's block. One M42 stop mapped as "East 24th Street & Park Avenue" sits
  on 42nd Street and is named so.
- M7 and M104 have fewer than two stops inside the extent and are left out.
- Yellow cabs are road traffic (`traffic.taxiCount`), not a timetabled line.
- Data attribution: map, route geometry and stops from OpenStreetMap contributors (ODbL).
