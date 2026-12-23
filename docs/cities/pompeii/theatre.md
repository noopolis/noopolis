# Large Theatre (VIII.7.20) and venue schedule: sources

The Large Theatre (Teatro Grande) is drawn open to the sky, with a velarium that follows the weather and the hour, real
vaulted passages, and a seated audience by zone. The Odeon (VIII.7.19) stays roofed. Code lives in
`packages/builder/src/worlds/engines/street/layout/pompeii-theatre-*.ts` and `pompeii-venue-schedule.ts`.
Each feature has a record (object, context, date, location, scale, material, surviving parts, later repairs, source,
uncertainty, status) in `pompeii-theatre-records.ts`. The viewer marks reconstructed items and hypotheses.

## Sources read

| Source | Used for | Terms |
|---|---|---|
| Mau, *Pompeii: Its Life and Art* (1899), ch. XXI (pp.141-152) and XXII (pp.153-156), Project Gutenberg 42715 | Seat counts (ima 4 ledges, media 20 rows, summa at most 4), 6 doors into the media cavea, 4 corridor doors, 5 cunei, basalt mast blocks, parodoi under the tribunals, stage size, Holconii, architect | Public domain |
| Board of Cultural Heritage of Pompeii, *A Guide to the Pompeii Excavations* (2015), pp.113-115 | Built mid 2nd c. BC, Augustan works (velarium, stage cover), plays, Odeon roofed (theatrum tectum), barracks after AD 62 | Not openly licensed. Facts only. Nothing traced or copied. |
| Vitruvius, *De architectura* book 5 | Theatre type (Greek plan) | Public domain |
| Sear, *Roman Theatres* (2006), via a secondary summary only | Repair phase AD 63 to 79, brick-faced work | Not checked in the book itself |

The guide p.116 to 117 (Aesculapius, Isis) belongs to lane `pompeii-sacred-archaeology` and was not used.

## Cross-check, guide against Mau

- Agree: velarium on warm days (guide p.113, Mau p.144 basalt mast holes); architect M. Artorius Primus (guide, Mau p.150); five sectors (cunei, Mau p.144).
- Mau doubts the ancient date of the basalt mast blocks (upper wall rebuilt in modern times). Existence is attested, the count is not.
- Mau gives no AD 62 repair. A secondary summary of Sear lists repairs in AD 63 to 79. The model shows the theatre repaired and in use, marked as a hypothesis.

## Schedule (inferred)

No source read states a show hour. All theatre times are `inferred` in the data and in every label: doors 08:30 to 09:30,
performance 09:30 to 12:30, dispersal 12:30 to 13:15. The simulation has no calendar, so the day is shown as a festival
day (inferred). The velarium goes up only in an event hour and only when the weather is warm, dry and calm (inferred
thresholds). The Odeon recital (16:00 to 18:00) is inferred too; its roof is attested and stays at every hour.

## Viewer notes and gaps

The open cutaway prints one note for each record that is a hypothesis, an inference or a gap (the AD 79 repaired state, the
audience sample of about 480 figures for about 5000 places, the summa outside passage) and one `Venue hours` line for each
schedule entry, with its attested or inferred basis. Not modelled: the summa gallery outside passage (Mau p.144: vaulted,
door count uncertain). Venues are data: `VENUES` and `VENUE_SCHEDULE` give each venue its fill rules, its actor events and its
awning, and each venue's drawing (people, awning, notes) is looked up by its venue id: a new venue adds a row, a crowd entry
(`VENUE_CROWDS`) and an awning kit (`VENUE_AWNINGS`) and the loops draw it. Its seat tables are its own. The notes stand on open
ground behind the stage (`placeNotes`), so none runs under a neighbour's roof.

The audience sits on the rows with the feet on the row below, the decurions on chairs in the orchestra and the guests of
honour on the bisellia of the tribunals. Dress follows the place: togas in front, tunics above, households and women in the
gallery, costumes on the stage. Dress by place is inferred from the seating by rank.

## Rejected sources

- Google Earth and Google 3D Tiles: not allowed.
- Wikipedia and travel pages: used only to find leads, no measurement taken from them.
- Any plan or photo in the park guide: restricted, facts only.
