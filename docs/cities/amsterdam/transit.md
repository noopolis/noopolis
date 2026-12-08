# Amsterdam Centre Public Transport Timetable Reference

Baked into `packages/registry/cities/amsterdam/transit.json` from OpenStreetMap route relations (`route=tram`, `subway`, `bus`) clipped to the old centre inside the Singelgracht (`areas.geo.json`). Operator timetables come from published GVB weekday schedules; NS intercity and sprinter services pass through Amsterdam Centraal on the main-line tracks.

## Lines in the Singelgracht extent

| Line | Mode | Operator | Corridor in Centre | Peak (min) | Off-peak (min) | Dwell (s) | Hours | Capacity | Vehicle model |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| Tram 2 | tram | GVB | Centraal Station to Leidseplein via Dam and Koningsplein | 8 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Tram 4 | tram | GVB | Centraal Station to Frederiksplein via Dam and Rembrandtplein | 8 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Tram 5 | tram | GVB | Leidseplein to Nassaukade via Rozengracht and Marnixplein | 8 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Tram 12 | tram | GVB | Marnixplein to Haarlemmerplein via Jordaan edge | 8 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Tram 14 | tram | GVB | Centraal Station to Plantage Lepellaan via Dam, Waterlooplein and Artis | 8 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Tram 17 | tram | GVB | Centraal Station to Leidseplein via Dam and Koningsplein | 7.5 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Tram 19 | tram | GVB | Elandsgracht to Mauritskade via Leidseplein, Vijzelgracht and Weesperplein | 10 | 10 | 20 | 06:00-00:30 | 160 | `tram` |
| Metro 52 | subway | GVB | Centraal Station to Vijzelgracht via Rokin (Noord/Zuidlijn) | 6 | 6 | 20 | 06:00-00:30 | 320 | `train` |
| Metro 53 | subway | GVB | Centraal Station to Weesperplein via Nieuwmarkt and Waterlooplein | 7.5 | 10 | 20 | 06:00-00:30 | 320 | `train` |
| Metro 54 | subway | GVB | Centraal Station to Weesperplein via Nieuwmarkt and Waterlooplein | 7.5 | 10 | 20 | 06:00-00:30 | 320 | `train` |
| Bus 18 | bus | GVB | Centraal Station to Marnixplein via Haarlemmerplein | 8 | 10 | 20 | 06:00-00:30 | 75 | `bus` |
| Bus 22 | bus | GVB | Centraal Station to Nassauplein via Haarlemmerplein | 10 | 10 | 20 | 06:00-00:30 | 75 | `bus` |
| Bus 42 | bus | GVB | Centraal Station to Oostenburgergracht via Prins Hendrikkade | 10 | 10 | 20 | 06:00-00:30 | 75 | `bus` |
| IC Direct | train | NS | West corridor through Amsterdam Centraal toward Schiphol and Rotterdam | 15 | 20 | 45 | 05:00-01:00 | 500 | `icng` |
| Sprinter 4800 | train | NS | Zaandam corridor through Amsterdam Centraal | 15 | 20 | 30 | 05:00-01:00 | 400 | `sprinter-sng` |
| IC Schiphol | train | NS | West corridor Amsterdam Centraal – Schiphol Airport | 10 | 15 | 40 | 05:00-01:00 | 450 | `intercity` |

## Notes

- NS heavy rail (Intercity VIRM/ICNG, Sprinter SNG, ICE, Eurostar) has one station inside the Singelgracht extent (Amsterdam Centraal) and runs through-station services on the main-line tracks.
- Major transfer hubs where lines share a station place: Centraal Station (Tram 2/4/14/17, Metro 52/53/54, Bus 18/22/42), Dam (Tram 2/4/14/17), Rokin (Tram 4/14, Metro 52), Waterlooplein (Tram 14, Metro 53/54), Leidseplein (Tram 2/5/17/19), Marnixplein (Tram 5/12, Bus 18), Haarlemmerplein (Tram 12, Bus 18/22).
- Data attribution: Map and route geometry from OpenStreetMap contributors (ODbL).
