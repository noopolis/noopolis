# Ancient street furniture

## Reuse

The street engine shares the models in `three/ancient-street-kit.ts`. The detail pass
places each crossing, basin, tower and drain in one tile. It splits the exposed portions
of raised sidewalk edges into fitted kerb blocks after trimming junctions.
On pedestrian streets without those edges, supply the observed kerb lines.
Via del Foro and Via del Tempio d'Iside use OSM ways 1193903553 and 1193903600.
The near and far meshes share instance buffers with other street props. Each block
gets its length, height and terrain gradient once. The renderer drops even the far forms
below four pixels per metre. Water surfaces stay level. The paving material belongs to the ground.

To add a city, register its data in `layout/ancient-street-survey.ts`. Supply a gauge
in metres, a kerb source lookup and records like those in `layout/pompeii-street-sites.ts`.
Use a named junction and arm or a survey point on a named street. Positive transverse
offsets go right when facing along the arm. Unmatched sites stay absent. A city with
no survey keeps its former renderer. Provide a complete survey for the intended area
before switching off its old crossing and fountain rules.

## Pompeii

The source IDs refer to the three street furniture catalogues under
`packages/builder/scripts/pompeii-sources`. Each instance keeps the placement source
and confidence. The catalogue's assessment of the archaeological feature stays separate.
A junction node alone fixes neither the arm nor the ancient position of the stones.

The pilot covers 24 catalogue crossings, 10 fountains, five secondary water towers
and four street outlets. Seven more rows and one drain have published evidence.
The 44 crossing markers from the older bake include generated midpoints and are
excluded. Kerb joints, masks, water, pipes and weathering are reconstructions.
OSM-frame point anchors are registered with the baked OSM-to-P-LOD affine before
attaching to the P-LOD streets. Four catalogue coordinates were corrected from
hand-estimated or building-interior pins to their attested P-LOD positions:
`fountain-abbondanza-stabiana` and `wt-09-stabiana-abbondanza` to SE corner I.4.1
(east of Via Stabiana, opposite the Arch of Holconius; Rocchio 2020 D, Ohlig 2001),
`wt-08-stabiana-augustali` to NW corner VII.2.1 (Rocchio 2020 C, Ohlig 2001), and
`drain-forum-baths-outlet` from an interior bath centroid to the reconstructed Via
delle Terme south-kerb outlet fronting VII.5.2. The Forum
approach row has an inferred position and count. Subsurface sewers, the Forum
colonnade gutter and a street acting as a channel do not become kerb openings.

Three 0.93 m basalt treads on 1.35 m centres leave 0.42 m wheel slots.
On a four-stone row the centre splits. Single and paired rows leave the outside
open. Tread height is 0.30 to 0.35 m. The existing cart has a 1.492 m track and
0.13 m tyres. The draw pass centres its trailing axle over the crossing while
keeping route progress. Walkers rise across a row and pass water fixtures on the
street side. No obstacles or reservations enter the simulation.

## Evidence and limits

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.
  Pilot extract of 17 December 2026. Street lines, junctions, kerb ways and fountain
  nodes. Attach to the baked ways so the grid can be registered to the parcels.
- [P-LOD](https://p-lod.org/), PBMP and PALP RDF, CC BY. Use the URNs
  `urn:p-lod:id:pompeii`, `urn:p-lod:id:via-dell-abbondanza` and
  `urn:p-lod:id:r7-i5-p2` for the city, street and Forum Baths.
- [Rocchio (2020)](https://escholarship.org/uc/item/0dg2c4ww), intersections B, C
  and D and chapter 4. The Holconius junction has east and north rows of three and
  a south row of four. Its west arm stays open. Use the two measured basin sizes
  at C and D, 1.20 by 0.94 and 1.50 by 1.20 m respectively, both 0.76 m high.
- [Poehler and Crowther (2018), p. 591](https://gwern.net/doc/history/2018-poehlher.pdf#page=13)
  for worn treads near the Forum. [Via Stabiana captions](https://www.pompeiiinpictures.com/pompeiiinpictures/Streets/Via_Stabiana_p3.htm),
  J59f0343 and J59f0344, for the southwest drain. Restricted works supply facts
  only. No plans, photographs, GIS tiles or third-party models were copied.
