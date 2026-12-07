# Berlin Mitte Public Transport Timetable Reference

Baked into `packages/registry/cities/berlin/transit.json` from OpenStreetMap route relations (`route=light_rail`, `subway`, `tram`, `bus`) clipped to Berlin-Mitte (`areas.geo.json`). Operator timetables come from published VBB / S-Bahn Berlin / BVG weekday schedules.

## Lines in the Mitte extent

| Line | Mode | Operator | Corridor in Mitte | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity | Vehicle model |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | --- |
| S3 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S5 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S7 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S9 | train | S-Bahn Berlin | Stadtbahn viaduct (Jannowitzbrücke to Hauptbahnhof) | 20 | 20 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S1 | train | S-Bahn Berlin | Nord-Sued tunnel (Nordbahnhof to Potsdamer Platz) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| S2 | train | S-Bahn Berlin | Nord-Sued tunnel (Nordbahnhof to Potsdamer Platz) | 10 | 10 | 20 | 25 | 04:30-01:30 | 400 | `sbahn-br481` |
| U2 | subway | BVG | Alexanderplatz to Potsdamer Platz via Stadtmitte | 4 | 5 | 15 | 20 | 04:30-01:00 | 320 | `yellow-tram` |
| U5 | subway | BVG | Hauptbahnhof to Alexanderplatz via Unter den Linden | 5 | 5 | 15 | 20 | 04:30-01:00 | 350 | `yellow-tram` |
| U6 | subway | BVG | Naturkundemuseum to Stadtmitte via Friedrichstraße | 4 | 5 | 15 | 20 | 04:30-01:00 | 320 | `yellow-tram` |
| U8 | subway | BVG | Rosenthaler Platz to Jannowitzbrücke via Alexanderplatz | 5 | 5 | 15 | 20 | 04:30-01:00 | 320 | `yellow-tram` |
| M1 | tram | BVG | Am Kupfergraben to Rosenthaler Platz via Friedrichstraße | 5 | 10 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M4 | tram | BVG | Hackescher Markt to Mollstraße via Alexanderplatz | 5 | 5 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M5 | tram | BVG | Lüneburger Str. to Mollstraße via Hauptbahnhof and Alexanderplatz | 10 | 10 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M8 | tram | BVG | Lüneburger Str. to Mollstraße via Hauptbahnhof and Nordbahnhof | 10 | 10 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| M10 | tram | BVG | Alt-Moabit to Nordbahnhof via Hauptbahnhof and Invalidenstraße | 5 | 5 | 30 | 20 | 00:00-23:59 | 180 | `yellow-tram` |
| 100 | bus | BVG | Alexanderplatz to Haus der Kulturen der Welt via Unter den Linden | 5 | 7.5 | | 20 | 05:00-00:30 | 90 | `double-decker-bus` |
| 120 | bus | BVG | Hauptbahnhof to Bundeswehrkrankenhaus via Invalidenpark | 10 | 10 | | 20 | 05:00-00:30 | 75 | `double-decker-bus` |
| 123 | bus | BVG | Hauptbahnhof to Quitzowstraße via Lehrter Straße | 10 | 10 | | 20 | 05:00-00:30 | 75 | `double-decker-bus` |
| 200 | bus | BVG | Alexanderplatz to Potsdamer Platz via Stadtmitte | 7.5 | 10 | | 20 | 05:00-00:30 | 90 | `double-decker-bus` |
| 147 | bus | BVG | Hauptbahnhof to Fischerinsel via Friedrichstraße | 10 | 10 | | 20 | 05:30-00:00 | 75 | `double-decker-bus` |
| 245 | bus | BVG | Friedrichstraße to Hauptbahnhof via Karlplatz | 10 | 10 | | 20 | 05:30-00:30 | 75 | `double-decker-bus` |

## Notes

- S-Bahn Stadtbahn: S75 was shortened to Ostbahnhof in 2020; inside Mitte the active OSM Stadtbahn lines are S3, S5, S7 and S9, running on the +10 m elevated deck through Berlin Hauptbahnhof and along the viaduct to Jannowitzbrücke.
- Bus TXL was discontinued when Tegel Airport closed in November 2020; Hauptbahnhof forecourts and the central corridor are served by buses 100, 120, 123, 147 and 245.
- Major transfer hubs where lines share a station place: Hauptbahnhof (S3/S5/S7/S9, U5, M5/M8/M10, Bus 120/123/147/245), Friedrichstraße (S3/S5/S7/S9, S1/S2, U6, M1, Bus 147/245), Alexanderplatz (S3/S5/S7/S9, U2/U5/U8, M4/M5, Bus 100/200), Unter den Linden (U5, U6, Bus 100/147), Stadtmitte (U2, U6, Bus 200), Hackescher Markt (S3/S5/S7/S9, M1/M4/M5).
- Data attribution: Map and route geometry from OpenStreetMap contributors (ODbL).

## Underground station pilot: U Alexanderplatz

Baked into `packages/registry/cities/berlin/transit.json` (`stations[]`) by `scripts/city-transit-bake.ts` (`scripts/city-transit-bake-underground.ts`) as the busiest U-Bahn interchange inside Berlin-Mitte (~150,000 U-Bahn passengers/day, serving both Kleinprofil and Großprofil lines):

| Level | Hall | Profile | Car width | Depth | Platform length | OSM source |
| --- | --- | --- | ---: | ---: | ---: | --- |
| -1 | Verteilerebene (ticket hall, proof-of-payment, no turnstiles) | Mezzanine | | 4.0 m | | 9 `railway=subway_entrance` nodes (H, J, K, L, M, N, O, P, Q) |
| -2 | U2 (1913, Alfred Grenander) | Kleinprofil | 2.30 m | 5.5 m | 103.0 m | OSM `way/272795471`, `way/272795474` |
| -3 | U8 (1930, Alfred Grenander) | Großprofil | 2.65 m | 8.5 m | 121.1 m | OSM `way/48012113`, `way/272760865`, `way/438860779` |
| -5 | U5 (1930, Alfred Grenander, twin island platforms) | Großprofil | 2.65 m | 12.5 m | 121.4 m / 121.5 m | OSM `way/194973329`, `way/199425786`, `way/807043967`, `way/199425808` |

- Sources: OpenStreetMap contributors (ODbL) for entrance coordinates, platform polygons, level tags and tunnel alignments; BVG / Berliner Verkehrsbetriebe technical standards (Kleinprofil 2.30 m car width, Großprofil 2.65 m car width, 1,435 mm standard gauge, third-rail power) and Berlin U-Bahn Alexanderplatz architectural plans (Alfred Grenander 1913/1930).
