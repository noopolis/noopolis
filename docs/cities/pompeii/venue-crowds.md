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

## Viewer notes and gaps

- The crowd is a sample: places hold fewer people than they could, and the notes say so.
- Bathers wear a tunic or a cloth. That is a choice of this model, not a finding.
- The Capitolium and the Temple of Venus are drawn whole. Mau has the first in ruins and the second being rebuilt in
  AD 79, so their offerings are marked as a hypothesis.
- The drawn wall round the court of Venus has no door. Visitors come out from under the roof of its north colonnade.
- People inside a bath are drawn only while the building is open to view. People out of sight are not drawn.
