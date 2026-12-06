# Paris Central Public Transport Timetable Reference

Baked into `packages/registry/cities/paris/transit.json` from OpenStreetMap route relations (`route=subway`, `train`, `bus`) and `railway=subway_entrance` portals clipped to central Paris (`areas.geo.json`). Operator timetables come from published RATP, SNCF Transilien and Ile-de-France Mobilites (IDFM) weekday schedules.

## Lines in the Paris extent

| Line | Mode | Operator | Corridor in central Paris | Peak (min) | Off-peak (min) | Night (min) | Dwell (s) | Hours | Capacity | Vehicle model |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | --- |
| M1 | subway | RATP | Gare de Lyon to Argentine via Bastille, Chatelet, Louvre, Concorde, Champs-Elysees and Etoile | 2.5 | 4 | 7 | 20 | 05:30-01:15 | 700 | `ratp-metro` |
| M3 | subway | RATP | Sentier to Temple via Reaumur - Sebastopol and Arts et Metiers | 3 | 5 | 10 | 20 | 05:30-01:15 | 500 | `ratp-metro` |
| M4 | subway | RATP | Reaumur - Sebastopol to Saint-Sulpice via Les Halles, Chatelet, Cite, Saint-Michel and Odeon | 2.5 | 4 | 8 | 20 | 05:30-01:15 | 600 | `ratp-metro` |
| M5 | subway | RATP | Oberkampf to Gare d'Austerlitz via Bastille and Quai de la Rapee (Viaduc d'Austerlitz over the Seine) | 3 | 5 | 10 | 20 | 05:30-01:15 | 550 | `ratp-metro` |
| M6 | subway | RATP | Dupleix to Charles de Gaulle - Etoile via Bir-Hakeim viaduct, Passy and Trocadero | 3 | 5 | 10 | 20 | 05:30-01:15 | 550 | `ratp-metro` |
| M7 | subway | RATP | Pyramides to Place Monge via Palais Royal, Chatelet, Sully - Morland and Jussieu | 3 | 5 | 10 | 20 | 05:30-01:15 | 570 | `ratp-metro` |
| M8 | subway | RATP | Concorde to La Motte-Picquet - Grenelle via Invalides and Ecole Militaire | 3.5 | 5 | 10 | 20 | 05:30-01:15 | 570 | `ratp-metro` |
| M9 | subway | RATP | Trocadero to Saint-Philippe du Roule via Iena, Alma-Marceau and Franklin D. Roosevelt | 3 | 5 | 10 | 20 | 05:30-01:15 | 570 | `ratp-metro` |
| M10 | subway | RATP | Sevres-Babylone to Gare d'Austerlitz via Odeon, Cluny-La Sorbonne and Jussieu | 4 | 6 | 12 | 20 | 05:30-01:15 | 500 | `ratp-metro` |
| M11 | subway | RATP | Chatelet to Arts et Metiers via Hotel de Ville and Rambuteau | 3 | 5 | 10 | 20 | 05:30-01:15 | 500 | `ratp-metro` |
| M12 | subway | RATP | Concorde to Sevres-Babylone via Assemblee Nationale, Solferino and Rue du Bac | 3.5 | 5 | 10 | 20 | 05:30-01:15 | 500 | `ratp-metro` |
| M13 | subway | RATP | Miromesnil to Saint-Francois-Xavier via Champs-Elysees - Clemenceau and Invalides | 3 | 5 | 10 | 20 | 05:30-01:15 | 570 | `ratp-metro` |
| M14 | subway | RATP | Pyramides to Bercy via Chatelet and Gare de Lyon | 2 | 3.5 | 7 | 20 | 05:30-01:15 | 900 | `ratp-metro` |
| RER A | train | RATP/SNCF | Charles de Gaulle - Etoile to Gare de Lyon via Chatelet - Les Halles | 2.5 | 5 | 12 | 30 | 05:15-00:45 | 1000 | `train` |
| RER B | train | RATP/SNCF | Luxembourg to Chatelet - Les Halles via Saint-Michel Notre-Dame | 3 | 6 | 15 | 30 | 05:15-00:45 | 850 | `train` |
| RER C | train | SNCF | Champ de Mars - Tour Eiffel to Gare d'Austerlitz via Pont de l'Alma, Invalides, Musee d'Orsay and Saint-Michel Notre-Dame | 5 | 7.5 | 15 | 25 | 05:30-00:30 | 800 | `train` |
| Bus 38 | bus | RATP | Reaumur - Arts et Metiers to Luxembourg via Pompidou, Chatelet, Cite and Saint-Michel | 5 | 8 | | 20 | 06:00-00:30 | 95 | `ratp-bus` |
| Bus 42 | bus | RATP | Concorde to Dupleix via Champs-Elysees, Alma-Marceau and Tour Eiffel | 7 | 10 | | 20 | 06:00-00:30 | 80 | `ratp-bus` |
| Bus 63 | bus | RATP | Trocadero to Gare de Lyon via Alma, Invalides, Saint-Germain, Quartier Latin and Austerlitz | 7 | 10 | | 20 | 06:00-00:30 | 80 | `ratp-bus` |
| Bus 69 | bus | RATP | Popincourt to Champ de Mars via Bastille, Saint-Paul, Hotel de Ville, Chatelet, Louvre, Orsay and Invalides | 6 | 8 | | 20 | 06:00-00:30 | 80 | `ratp-bus` |
| Bus 72 | bus | RATP | Gare de Lyon to Pont de Bir-Hakeim along the Right Bank quays via Hotel de Ville, Chatelet, Louvre and Concorde | 6 | 8 | | 20 | 06:00-00:30 | 80 | `ratp-bus` |
| Bus 96 | bus | RATP | Rennes - d'Assas to Filles du Calvaire via Saint-Germain, Saint-Michel, Chatelet, Hotel de Ville and Le Marais | 7 | 10 | | 20 | 06:00-00:30 | 80 | `ratp-bus` |

## Notes

- Underground lines stay hidden underground in tunnels while their real OSM `railway=subway_entrance` portals appear on sidewalks at station hubs.
- Metro 6 transitions from tunnel (`layer=-2`, Charles de Gaulle - Etoile to Passy) onto its elevated steel viaduct (`bridge=viaduct`, `layer=2`) over Pont de Bir-Hakeim through Bir-Hakeim and Dupleix.
- Metro 5 transitions from tunnel at Bastille onto the Viaduc d'Austerlitz (`bridge=yes`, `layer=1..2`) across the Seine to Gare d'Austerlitz.
- Major transfer hubs: Chatelet / Chatelet - Les Halles (M1/M4/M7/M11/M14, RER A/B, Bus 38/69/72/96), Gare de Lyon (M1/M14, RER A, Bus 63/72), Charles de Gaulle - Etoile (M1/M6, RER A), Concorde (M1/M8/M12, Bus 42/72), Invalides (M8/M13, RER C, Bus 63/69), Saint-Michel (M4, RER B/C, Bus 38/96), Bastille (M1/M5, Bus 69), Hotel de Ville (M1/M11, Bus 69/72/96), Trocadero (M6/M9, Bus 63).
- Data attribution: Map, route geometry and station entrance locations from OpenStreetMap contributors (ODbL).
