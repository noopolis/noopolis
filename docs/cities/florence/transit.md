# Florence Centro Public Transport Timetable Reference

Baked into `packages/registry/cities/florence/transit.json` from OpenStreetMap route relations (`route=tram`, `bus`) clipped to Florence's historic centre (`areas.geo.json`). Operator timetables come from published GEST Tramvia and Autolinee Toscane weekday schedules; Trenitalia (Frecciarossa, Intercity, Regionale) and Italo heavy-rail services terminate at Firenze Santa Maria Novella on the main-line tracks.

## Lines in the Centro extent

| Line | Mode | Operator | Corridor in Centro | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity | Vehicle model |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | --- |
| T1 | tram | GEST | Fortezza to Alamanni via Valfonda (Firenze SMN) | 4 | 6 | 15 | 20 | 05:00-00:30 | 200 | `sirio-tram` |
| T2 | tram | GEST | Lavagnini Poliziano to Belfiore via Fortezza, Valfonda and Alamanni (Firenze SMN) | 4.5 | 6 | 15 | 20 | 05:00-00:30 | 200 | `sirio-tram` |
| C1 | bus | Autolinee Toscane | Cavour Guelfa to Serragli Campuccio via San Lorenzo, Duomo, Uffizi and Borgo San Jacopo | 10 | 12 | | 18 | 06:30-20:30 | 50 | `at-minibus` |
| C2 | bus | Autolinee Toscane | Piazza Beccaria to Solferino via Sant'Ambrogio, Duomo, Repubblica, SMN and Ognissanti | 10 | 12 | | 18 | 06:30-20:30 | 50 | `at-minibus` |
| C3 | bus | Autolinee Toscane | Il Prato to Piazza Beccaria via Ognissanti, Santo Spirito, Pitti, Bardi and Santa Croce | 12 | 15 | | 18 | 06:45-20:30 | 50 | `at-minibus` |
| C4 | bus | Autolinee Toscane | Santa Maria Maggiore to Serristori Piazza Poggi via SMN, San Frediano, Santo Spirito and Pitti | 12 | 15 | | 18 | 06:45-20:30 | 50 | `at-minibus` |
| 6 | bus | Autolinee Toscane | Porta San Frediano to Leopardi Gramsci via Ognissanti, SMN, Indipendenza and San Marco | 8 | 10 | | 20 | 05:30-00:30 | 75 | `at-bus` |
| 11 | bus | Autolinee Toscane | Romana Boboli to Lorenzo il Magnifico via Frescobaldi, Vigna Nuova and SMN | 10 | 12 | | 20 | 05:30-00:30 | 75 | `at-bus` |
| 14 | bus | Autolinee Toscane | Duca degli Abruzzi to Stazione Nazionale via Sant'Ambrogio, Duomo, Cavour and Indipendenza | 8 | 10 | | 20 | 05:30-00:30 | 75 | `at-bus` |
| 23 | bus | Autolinee Toscane | Stazione T1 to Serristori Piazza Poggi via SMN, San Marco, Colonna, Giovine Italia and Corso dei Tintori | 7 | 10 | | 20 | 05:30-00:30 | 85 | `at-bus` |

## Notes

- Heavy rail: Firenze Santa Maria Novella is the sole heavy-rail station inside the historic centre extent, operating as a dead-end terminus for Trenitalia Frecciarossa 1000, FS Rock, FS Pop and Italo EVO trains (`transport.trains` with `terminus: true` in `city.json`).
- Pedestrian ZTL core: most of the historic centre remains pedestrian-only; bus lines follow only the real streets where OpenStreetMap routes them, with compact electric minibuses (`at-minibus`, Rampini Ale EL class) on C1, C2, C3 and C4.
- Major transfer hubs where lines share a station place: Fortezza / Valfonda SMN / Alamanni SMN (T1, T2), Stazione Piazza Adua (6, 11, 23), Stazione Scalette (C2, C4), Panzani Unita (C2, C4, 6, 11), Piazza Sauro (C1, C3), Frescobaldi (C1, 11), Santo Spirito / Pitti / Bardi / Torrigiani (C3, C4), Salvemini (C2, 14), Proconsolo (C1, C2), San Marco Piazza (6, 23).
- Data attribution: Map and route geometry from OpenStreetMap contributors (ODbL).

## Corridor demand

The map ends at the edge of the centre, so the tram corridors reach it through three portals in `city.json`
(`transport.portals`): Firenze Santa Maria Novella station, Careggi (T1 beyond Fortezza) and Novoli (T2 beyond
Belfiore). Population groups that start or end at a portal are sized from published figures, and each group
carries its citations in `sources`. Their mode inside the map is the planner's choice, as for everyone else.

- Students: 56,724 enrolled; 564 of 2,006 surveyed study at Morgagni-Careggi and 491 at Novoli; 0.688 of them are
  there on a weekday; 17.9% come by train (UniFI, Piano degli Spostamenti Casa-Universita 2025, section 1.1,
  Tabella 11, Tabella 13, Grafico 30). That gives 1,964 Careggi and 1,710 Novoli students arriving at SMN.
- University staff: 1,336 at Careggi and 579 at Novoli; 5.1% and 3.3% come by train (same plan, Tabelle 1 and 8):
  68 and 19 people.
- One choice is not a published figure: every train arrival comes through SMN, the map's only railway station
  (some Careggi riders use Firenze Rifredi in reality).
- Not yet modelled, for lack of a published split of who crosses the centre: Peretola airport (3,516,925
  passengers in 2024), the Novoli courthouse, Fortezza fair visitors and Scandicci commuters.
- Check: published weekday ridership is 66,398 (T1) and 33,671 (T2) passengers on 13 February 2024 (GEST, Report
  primo trimestre 2024). The simulated day boards about 2,900 (T1) and 1,500 (T2) at the map's own stops: 3 of
  T1's 26 stops and 7 stops of T2.

Source: https://www.unifisostenibile.unifi.it/upload/sub/cosa_facciamo/mobilita/piano_spostamenti_casa_lavoro_2025.pdf
and https://mobilita.comune.fi.it/export/sites/mobilita/materiali/tramvia/12_04_59_Report_Primo_Trimestre_2024.pdf
