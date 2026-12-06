# Berlin Mitte Public Transport Timetable Reference

Baked into `packages/registry/cities/berlin/transit.json` from OpenStreetMap route relations (`route=light_rail`, `subway`, `tram`, `bus`) clipped to Berlin-Mitte (`areas.geo.json`). Operator timetables come from published VBB / S-Bahn Berlin / BVG weekday schedules.

## Lines in the Mitte extent

| Line | Mode | Operator | Corridor in Mitte | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity | Vehicle model |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | --- |
| S3 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S5 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S7 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S1 | train | S-Bahn Berlin | Nord-Sued tunnel (Oranienburger Str. to Potsdamer Platz) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S2 | train | S-Bahn Berlin | Nord-Sued tunnel (Oranienburger Str. to Potsdamer Platz) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| U2 | subway | BVG | Alexanderplatz to Potsdamer Platz via Stadtmitte | 4 | 5 | 15 | 20 | 04:30-01:00 | 320 | `yellow-tram` |
| U5 | subway | BVG | Hauptbahnhof to Alexanderplatz via Unter den Linden | 5 | 5 | 15 | 20 | 04:30-01:00 | 350 | `yellow-tram` |
| U6 | subway | BVG | Naturkundemuseum to Stadtmitte via Friedrichstraße | 4 | 5 | 15 | 20 | 04:30-01:00 | 320 | `yellow-tram` |
| U8 | subway | BVG | Rosenthaler Platz to Jannowitzbrücke via Alexanderplatz | 5 | 5 | 15 | 20 | 04:30-01:00 | 320 | `yellow-tram` |
| M1 | tram | BVG | Am Kupfergraben to Rosenthaler Platz via Friedrichstraße | 5 | 10 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M4 | tram | BVG | Hackescher Markt to Mollstraße via Alexanderplatz | 5 | 5 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M5 | tram | BVG | Hauptbahnhof to Alexanderplatz via Oranienburger Str. | 10 | 10 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M10 | tram | BVG | Hauptbahnhof to Nordbahnhof via Invalidenstraße | 5 | 5 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| 100 | bus | BVG | Alexanderplatz to Platz der Republik via Unter den Linden | 5 | 7.5 | | 20 | 05:00-00:30 | 90 | `double-decker-bus` |
| 200 | bus | BVG | Alexanderplatz to Potsdamer Platz via Stadtmitte | 7.5 | 10 | | 20 | 05:00-00:30 | 90 | `double-decker-bus` |
| 147 | bus | BVG | Hauptbahnhof to Fischerinsel via Friedrichstraße | 10 | 10 | | 20 | 05:30-00:00 | 75 | `double-decker-bus` |
| 245 | bus | BVG | Friedrichstraße to Hauptbahnhof via Karlplatz | 10 | 10 | | 20 | 05:30-00:30 | 75 | `double-decker-bus` |

## Notes

- S-Bahn Stadtbahn: S75 was shortened to Ostbahnhof in 2020; inside Mitte the active OSM Stadtbahn lines are S3, S5, S7 and S9, giving a combined 3.3 min peak interval on the three baked lines (S3, S5, S7).
- Bus TXL was discontinued when Tegel Airport closed in November 2020; its central corridor between Alexanderplatz, Unter den Linden, Friedrichstraße and Hauptbahnhof is served by buses 100, 147 and 245.
- Major transfer hubs where lines share a station place: Friedrichstraße (S3/S5/S7, S1/S2, U6, M1, Bus 147/245), Hauptbahnhof (S3/S5/S7, U5, M5/M10, Bus 147/245), Alexanderplatz (S3/S5/S7, U2/U5/U8, M4/M5, Bus 100/200), Unter den Linden (U5, U6, Bus 100/147), Stadtmitte (U2, U6, Bus 200), Hackescher Markt (S3/S5/S7, M1/M4/M5).
- Data attribution: Map and route geometry from OpenStreetMap contributors (ODbL).
