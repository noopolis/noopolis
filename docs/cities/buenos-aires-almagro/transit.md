# Almagro Public Transport Timetable Reference

Baked into `packages/registry/cities/buenos-aires-almagro/transit.json` from OpenStreetMap route relations
(`route=subway`, `route=bus`) clipped to the Almagro extent (`areas.geo.json`). Headways are the operators' typical
weekday frequencies before the 2020 isolation, rounded to whole minutes; they are estimates from the operators'
published service levels, not a copied timetable.

| Line | Mode | Operator | Stops in extent | Peak (min) | Off-peak (min) | Night (min) | Hours | Capacity |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | ---: |
| A | subway | Metrovías | Loria, Castro Barros, Río de Janeiro | 3 | 5 | none | 05:30 to 23:30 | 900 |
| 2 | bus | Transportes Veintidós de Septiembre | 3 | 6 | 10 | 20 | 24 h | 70 |
| 26 | bus | Nuevos Rumbos | 11 | 5 | 8 | 20 | 24 h | 70 |
| 86 (route 3) | bus | Vecinal Ideal | 5, along Rivadavia | 5 | 8 | 15 | 24 h | 70 |
| 132 (Flores) | bus | Nuevos Rumbos | 5, along Hipólito Yrigoyen | 4 | 7 | 15 | 24 h | 70 |
| 146 | bus | Rocaraza | 5 | 5 | 8 | 20 | 24 h | 70 |
| 168 | bus | Expreso San Isidro | 7 | 5 | 8 | 20 | 24 h | 70 |
| 24 (ramal 1) | bus | Transporte Automotor de Pasajeros | 6 | 6 | 10 | 25 | 24 h | 70 |
| 19 | bus | ERSA | 9 | 6 | 10 | 25 | 24 h | 70 |

## Notes

- Line A runs underground (`underground: true`); its stops surface at the mapped entrances.
- Line B has one station inside the extent (Medrano, mapped twice as "Medrano" and "Medrano - Almagro") and the
  Sarmiento railway none, so neither is a ridable line here; their tracks stay in the map.
- Colectivo colours are each line's livery colour as OpenStreetMap tags it.
- Data attribution: route geometry and stops from OpenStreetMap contributors (ODbL).
