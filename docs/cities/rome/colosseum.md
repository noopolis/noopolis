# The Colosseum in AD 320

The Detailed look draws the Flavian Amphitheatre after its measured drawings. The other looks keep the plain body. Code: `layout/colosseum-*.ts`, `three/colosseum-body.ts` and `view/colosseum*.ts` in the street engine.

## Sizes

| Part | Size | Source |
|---|---|---|
| Outside | 188 x 155.6 m, 48.5 m high | Golvin 1988, plan and section; Wilson Jones 1993 |
| Arena | 83 x 48 m, 1.3 m below the floor of the ground arcade | Golvin 1988 |
| Storeys | cornices at 10.9, 22.7 and 34.5 m | Duc's elevation, checked on a photo of the standing north side |
| Mast stones | 240, tops at 43.2 m | Duc's elevation, same photo |
| Seats | podium 3 rows, then 20, 19, 7 rows of stone and 11 of timber | read off Golvin's section, with Bomgardner; Platner gives about twenty rows for the first rank |
| Paving | 17.5 m wide, with a ring of boundary stones | excavated on the east side, where five stones stand |

The inside lies within 0.3 m of Golvin's section. The cornices outside follow the elevation and the photo; the small section draws them 1.6 to 2.7 m lower. The test `colosseum.test.ts` holds this.

## Gates and doors

- Eighty arches. The four on the axes have no number; the other 76 are numbered (numbers XXIII to LIIII survive).
- **South: the emperor. North: the giver of the games.** Reason: a tunnel of its own leads from the south box out of the building, and the numbers over the arches begin beside the south gate.
- **Doubt:** Platner and Ashby (1929) put the emperor in the north. The question is open. Change `GATE` in `colosseum-plan.ts` to swap them.
- West: the gate of the parade. East: the gate through which the dead left.
- 124 doors lead to the seats: in cuttings through the rows, in the walls behind the walkways, and at the top. Which arch leads to which door is inferred.
- 14 small doors open on the arena, two of them under the boxes (Golvin's plan).

## Opened view

The inspector opens the building on two floors: the ground floor with the rooms under the arena, and the seats. The other looks keep the plain rooms.

| Part | Count and size | Source |
|---|---|---|
| Great stairs | 36: 20 from the street in two flights, 16 from the inner corridor in one | Golvin's plan |
| Rings of pillars | 1.4, 9 and 15.1 m in from the outside | Golvin's plan |
| Walls of the stairs | end 30.5 m in; the inner ring runs from 35.6 to 43.8 m | Golvin's plan |
| Rooms under the arena | 76 x 44 m, 15 corridors, walls 6 m high | Golvin's plan, Beste's survey |
| Lifts at the edge | 32 niches | Golvin's plan; older texts speak of 28 |
| Ramps for scenery | 20 in rows | Golvin's plan, Beste |
| Tunnels | from the hall under the east gate to the gladiators' school; from beside the south box out to the south-east | plan and excavation |

- The plan's print is stretched by 4.5 percent in one direction. Along the ring a wall can therefore differ from it by up to 1.7 m; depths agree within 0.5 m.
- Inferred: how high each flight climbs, which stair leads to which door, and all wood, ropes and cages.
- The view cuts the walls low near the arena and leaves the sand on its boards in the west half.

## Awning

- 240 masts, ropes to an oval ring, and strips of cloth between the ropes. Sailors of the fleet worked it (Historia Augusta, Commodus 15). The middle stays open.
- Inferred: how far each strip goes. A strip goes in as far as its shadow still falls on seats, so the awning follows the sun.
- It is in at night, in rain and in strong wind (Martial 11.21, 14.29). A visitor can order it out or in from the place's sheet.

## Marble

- The outside is travertine. Marble was inside: the seats (the building's museum: white marble for the cavea), the linings of the gates and their passages, and the carved parts.
- Capitals of the top colonnade: Corinthian, 1.35 m high (the museum's pieces measure 0.9 to 1.5 m). One in eight carries a head, after the piece with a Medusa.
- Balustrades at the 44 doors of the cuttings, with griffins, winged sphinxes or horns of plenty at their ends, after the museum's pieces. Which stood at which door is not known.
- The smooth wall round the arena: no source found proves marble on its face. It is painted plaster between a marble foot and a marble coping. Inferred.

## Figures, people and stone

- 156 figures stand in the arches of the second and third storey, the number the museum gives for the 160 arches. Inferred: the four empty ones are those of the second storey over the gates. Which gods and heroes the figures were is not known.
- A bronze four-horse chariot stands over the porch of the south and of the north gate. Coins of Titus show one over the gate they picture; that both gates had one is inferred.
- Round shields hang in every second bay of the top storey (Chronographer of 354 and the coins).
- Rank decides the place: senators at the arena, women under the colonnade (Suetonius, Augustus 44). About one place in six is drawn.
- The building was in use and in repair in 320: warm travertine with joints, streaks under the cornices and a darker foot.
