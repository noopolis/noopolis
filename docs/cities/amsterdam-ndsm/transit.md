# Amsterdam NDSM Wharf Public Transport Timetable Reference

Baked into `packages/registry/cities/amsterdam-ndsm/transit.json` from OpenStreetMap route relations (`route=ferry`)
clipped to the extent from Amsterdam Centraal across the IJ to the NDSM wharf (`areas.geo.json`). Headways come
from the published GVB weekday ferry timetables; the ferries are free.

| Line | Mode | Operator | Piers in extent | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: |
| F4 | ferry | GVB | Centraal Station, NDSM | 15 | 15 | 30 | 30 | 06:30-01:30 | 250 |
| F7 | ferry | GVB | NDSM, Pontsteiger | 20 | 20 | - | 30 | 06:30-23:30 | 200 |
| F3 | ferry | GVB | Centraal Station, Buiksloterweg | 4 | 6 | 12 | 25 | 24 h | 250 |

## Notes

- Ferry piers are mapped quays with no street shelters, so the stop clearance audit has nothing to check.
- The Noord buses (35, 36 and 391) have fewer than two stops inside the extent and are left out.
- Data attribution: map, route geometry and piers from OpenStreetMap contributors (ODbL).
