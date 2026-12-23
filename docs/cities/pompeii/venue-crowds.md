# People in the amphitheatre, the baths and the temples: sources

These places use the venue schedule of the Large Theatre ([theatre.md](theatre.md)): a row in `VENUES`, entries in
`VENUE_SCHEDULE`, a crowd in `VENUE_CROWDS`. Code lives in `packages/builder/src/worlds/engines/street/layout/` as
`pompeii-amphitheatre-*.ts`, `pompeii-bath-*.ts` and `pompeii-temple-*.ts`. Every schedule entry is `attested` with its
source or `inferred` with its reasoning, in the data and in the notes printed over the opened building.

## Sources read

| Source | Used for |
|---|---|
| Mau, *Pompeii: Its Life and Art* (1899), ch. XXX | Seat ranges of the amphitheatre, who came in where, procession, pairs of gladiators |
| Mau, ch. XXVII, XXVIII, XXIX | Rooms, benches, basins and separate women's rooms of the Stabian and Forum Baths; Central Baths unfinished in AD 79 |
| Mau, ch. II, VII, VIII, X, XXV and pp. 124 to 129 | Priests, the feast of Apollo with its games, the state of each temple in AD 79, the two daily services of Isis |
| Suetonius, *Claudius* 34; Seneca, *Letters* 7 | Order of a day of games |
| CIL II 5181 (Vipasca); Vitruvius V.10 | Bathing hours of women and men |
| Apuleius, *Metamorphoses* XI.20, through Mau pp. 176 to 177 | Morning service of Isis |

## Hours

| Place | Hours shown | Basis |
|---|---|---|
| Amphitheatre | gates 13:15, procession 14:25, games 14:30 to 17:00, empty by 18:00 | inferred |
| Stabian and Forum Baths | women 07:00 to 12:30, men 13:00 to 19:00 | inferred |
| Central Baths | builders 07:00 to 12:00 and 13:00 to 17:00, no bathers | unfinished state attested, hours inferred |
| Isis | services at daybreak and at 14:00 | attested, their length inferred |
| Apollo, Capitolium, Venus | one feast offering in the morning | inferred |

The simulation has no calendar, so the day is shown as a festival day, as for the theatre.

## The crowd of a day of games

- About 8,900 of some 12,000 drawn places are taken (`pompeii-amphitheatre-seats.ts`), by rank: the first range for the
  town's first men, the middle for citizens, the highest for the poor and, in the boxes, women.
- Everyone has a turn of their own at one of the openings, so nobody walks through anybody
  (`pompeii-amphitheatre-stands.ts`). About half the places are taken half an hour before the show, and some 300 to 400
  people walk in the first minutes after it.
- 36 sellers with baskets walk the aisles. Some spectators stand, and many stand up when a fight ends.
- The awning hangs over the sunny south side during the show (`pompeii-amphitheatre-velarium.ts`). That there was one is
  attested by painted notices and by the painting of the riot of AD 59. Its form is inferred.
- Outside there are 13 stands, four carts with mules and five soldiers in the hours of the show
  (`pompeii-amphitheatre-outside.ts`). Stands are in the same painting. Their number and places are inferred.
- The stands sell from amphorae, jugs, loaves and baskets (`pompeii-amphitheatre-goods.ts`), forms found in the town. The
  mule is the horse model in a mule's coat, with collar, girth, bridle and reins between the shafts of a two-wheeled cart
  (`three/pompeii-mule-cart.ts`). The form of the harness is inferred.
- The crowd comes from the houses round the building and goes home to them (`pompeii-amphitheatre-homes.ts`): each way
  runs along the real streets, 190 to 440 m, and through one of 91 street doors. Each file has a lane of its own, so
  none crosses another, and no way touches a wall. That they lived in these houses, and who in which, is inferred.
- Thousands of places are worked out once a moment, block by block, and not at all where the eye cannot see them
  (`SeatBlock` in `pompeii-amphitheatre-stands.ts`).
- Skin is weathered olive to brown and hair black to brown or grey, for everyone in period dress
  (`look-person-period.ts`). That is a choice of this model for a southern port town.
- Near the camera people are full bodies, further off one joined model each, and in the far ranges instanced figures of a
  few faces (`three/pompeii-stands.ts`). People off the canvas are not drawn.

## Altars and the building yard

- While a rite runs, bread, a jug and a basket of fruit lie on the altar (`three/pompeii-temple-offerings.ts`). Gifts of
  food are general Roman practice. The pieces and their places are inferred.
- Priests wear the toga, priestesses the stola and the priests of Isis white linen. Nobody wears the dress of the other
  sex (`dressedId` in `pompeii-venue-crowd.ts`).
- The yard of the Central Baths has the same dug tank, rubble, brick, drums and scaffolds from outside as in the opened
  building (`drawYard` in `pompeii-central-baths.ts`), and its builders stand by them.

## Viewer notes and gaps

- The crowd of the baths, the temples and the theatre is a sample: they hold fewer people than they could, and the
  notes say so.
- Bathers wear a tunic or a cloth. That is a choice of this model, not a finding.
- The Capitolium and the Temple of Venus are drawn whole. Mau has the first in ruins and the second being rebuilt in
  AD 79, so their offerings are marked as a hypothesis.
- The drawn wall round the court of Venus has no door. Visitors come out from under the roof of its north colonnade.
- People inside a bath are drawn only while the building is open to view. People out of sight are not drawn.
- Every look shows the same people, stalls and fights. The brown tuff of the arcade, the field soil and pebbles, the
  vines on their stakes and the dry grass at the wall belong to the detailed look only (`pompeiiDetailed` in
  `three/ancient-ground-chunks.ts`).
