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
- **North: the emperor. South: the giver of the games.** See "Which side was the emperor's" below.
- West: the gate of the parade. East: the gate through which the dead left.
- 124 doors lead to the seats: in cuttings through the rows, in the walls behind the walkways, and at the top. Which arch leads to which door is inferred.
- Between the doors of the high wall every bay has one window with a marble frame, let 40 cm into the wall. Their size is inferred.
- 14 small doors open on the arena, two of them under the boxes (Golvin's plan).

## The two boxes

- Found: a vault carried a platform of about 10.5 x 4.1 m, higher than the senators, with marble on all its walls (Beste and Rea 2022). Fea saw in 1813 a porch of three bays with two small columns, marble beams and a finely carved gable, and the same in the opposite box.
- After the study's drawing: a parapet, a hipped or gabled roof, and in the arena wall below a door between two grated openings.
- Attested elsewhere: curtains, for Nero (Suetonius, Nero 12).
- Inferred: all colours, the folds and borders of the cloth, the high seat and the folding chairs, the plants in the gable, and the height of the platform, 4.1 m over the arcade floor. The study's section draws it about 0.5 m lower.

## Which side was the emperor's

The sources disagree. The model follows the first view. `EMPEROR` in `colosseum-plan.ts` moves the box, the gate, the seats and the signs together.

| View | Who | Reason |
|---|---|---|
| North | Beste and Rea 2022 (the excavators), Elkins 2004, 2014 and 2019, Platner and Ashby 1929 | Only at the north end of the short axis does the inner wall of the podium stop, for about 11 m. Something other than the steps of the senators stood there |
| South | Colagrossi 1913, Golvin 1988, Richardson 1992, Jacopi 2001 | The covered passage ends beside the south box |

- **The covered passage** is a vaulted corridor under the ground floor. It runs from beside the south box out to the south-east. It was added under Domitian, after the building had opened. It is called after Commodus, because a man attacked him in a dark entrance of the amphitheatre (Cassius Dio 73.4).
- It was an entrance of the emperor. It does not decide the question: it opens on the gallery of the staff behind the arena wall, and that gallery runs round the whole arena. From there both boxes can be reached.
- The numbers over the arches begin beside the south gate. That says where the count began, not who sat there.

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
| Tunnels | from the hall under the east gate to the gladiators' school; the covered passage from beside the south box out to the south-east | plan and excavation |

- The plan's print is stretched by 4.5 percent in one direction. Along the ring a wall can therefore differ from it by up to 1.7 m; depths agree within 0.5 m.
- Inferred: how high each flight climbs, which stair leads to which door, and all wood, ropes and cages.
- The view cuts the walls low near the arena and leaves the sand on its boards in the west half.

## Awning

- 240 masts, ropes to an oval ring, and strips of cloth between the ropes. Sailors of the fleet worked it (Historia Augusta, Commodus 15). The middle stays open.
- Inferred: how far each strip goes. A strip goes in as far as its shadow still falls on seats, so the awning follows the sun.
- It is in at night, in rain and in strong wind (Martial 11.21, 14.29). A visitor can order it out or in from the place's sheet.

## Marble

- The outside is travertine. Marble was inside: the seats (the building's museum: white marble for the cavea), the linings of the gates and their passages, and the carved parts.
- The top colonnade: 80 Corinthian columns. Capitals are 1.2 m high (the museum's pieces measure 0.9 to 1.5 m). The shafts are of one piece, round, of grey granite or cipollino, as the shafts that lie in the building. Each stands on an Attic base.
- Balustrades at the 44 doors of the cuttings. Their slabs carry tendrils, and a griffin, a dolphin or a scroll stands at the foot, after pieces found here and in other Roman theatres. They are 75 to 90 cm high and stand free on the lowest seat. Which stood at which door is not known.
- Doors: a frame of three bands with a cornice, a worn sill, and a vaulted passage with steps. A cutting runs straight and square to its door, and its slabs lie along the rows with staggered joints. The 24 doors at the top are drawn shut, two leaves of oak in a niche, for the outer wall stands 60 cm behind them. Inferred.
- Two versions. Within 120 m, or inside, each stone is drawn as it was carved, in four levels of detail (`shared/three/carved-stone*.ts`). Beyond, the building's own model carries plain ones (`layout/colosseum-plain.ts`). `layout/colosseum-stones.ts` says where each stone stands.
- What is cut to rule (shafts, bases, frames, slabs, steps) is made in the page. What was carved comes from one file, `three/stones/colosseum.bin`, which `blender/build_colosseum_stones.py` and `scripts/pack-stones.mjs` write.

## The wall round the arena

- **Proven: marble.** A groove about 30 cm wide for the slabs runs along two blocks of the wall in the south-west, clamp holes sit in the walls behind it, and pieces of its cornice lie in the stores (Beste and Rea 2022). The wall was 3.2 to 3.6 m high. Half-columns or pilasters on it cannot be excluded.
- **Inferred from a text: rollers and nets.** Calpurnius Siculus (Eclogue 7, 48 to 56) saw a marble wall beside the sand, rollers of ivory on a smooth axle that shake off climbing beasts, and nets of gold wire on whole tusks of equal length that lean out over the arena. He describes Nero's amphitheatre of timber (AD 57), not this one. The pieces of cornice found here show no fixing for a fence.
- Inferred: the coloured frames, how wide the slabs are, and the shape of the nets.
- The sand reflects about 40 percent of the light, like dry quarry sand.

## Figures, people and stone

- 156 figures stand in the arches of the second and third storey, the number the museum gives for the 160 arches. Inferred: the four empty ones are those of the second storey over the gates. Which gods and heroes the figures were is not known.
- A bronze four-horse chariot stands over the porch of the south and of the north gate. Coins of Titus and the relief of the Haterii show one over the gate they picture; that both gates had one is inferred.
- Round shields hang in every second bay of the top storey (Chronographer of 354 and the coins).
- Rank decides the place: senators at the arena, women under the colonnade (Suetonius, Augustus 44). About one place in six is drawn. From afar a full house is one model, in which nobody stands up.
- The building was in use and in repair in 320: warm travertine with joints, streaks under the cornices and a darker foot.

## The show with ships, AD 80

A visitor starts it from the place's sheet, beside the awning, while the house is full. It runs for about three and a half minutes, ends by itself and leaves the arena as it was. For an eye in the sky the view flies over the arena and the awning goes in until the end. It shows the opening year: the rooms under the arena came later and left no place for water. Code: `layout/colosseum-ships-*.ts`, `three/colosseum-ships-*.ts` and `view/colosseum-ships.ts`, fetched when the show first starts.

What the sources say:

| Source | Says |
|---|---|
| Cassius Dio 66.25 | Titus "suddenly filled this same theatre with water", brought in horses and bulls that had been taught to move in it, and people on ships who fought as Corcyreans and Corinthians. A second fight, with three thousand men, was outside the city in the basin of Augustus |
| Suetonius, Titus 7 | Knows only a sea fight "in the old naumachia". **He and Dio disagree** |
| Suetonius, Domitian 4 | Domitian gave a naval battle in the amphitheatre |
| Martial, Spectacles 24 to 28 | "Here was land a moment ago. Wait a little: here was sea a moment ago." A swimmer as Leander, a chorus of Nereids, chariots in the water. He does not name the building |

What the building says:

- **Proven:** drains under the four main passages, and galleries that converge at both ends of the long axis. The excavators read those galleries as docks for the ships (Parco archeologico del Colosseo). The first floor of the arena stood on timber uprights that could be taken away; the masonry rooms are Domitian's and later.
- **Not found:** any pipe or channel that brings so much water in. Crapper (2007) works out that four pipes of 30 cm from the Caelian hill could bring 1.03 cubic metres a second, and assumes water 1.5 m deep.
- **Inferred:** the water stands 1.5 m deep and 0.5 m under the edge of the arena, about 4,700 cubic metres, so the pipes need some 76 minutes. The show takes 24 seconds.

The ships follow from the arena (83 x 48 m) and the depth:

| | Ours | After |
|---|---|---|
| Hull | 13.3 x 2.68 m, draught 0.45 m | the ship San Rossore C at Pisa ("Alkedo", first century), built like a small warship. The study of its reconstruction has 13.3 m over all, 2.68 m wide and 1.58 m high amidships; the museum says about 12 m. The draught is worked out from the weight |
| Oars | 12, each 3.55 m long with one man | its benches and the reconstruction |
| Ram | sheathed in bronze | Pisa ends in a pointed forefoot of oak, and the museum calls it a ship without a ram; the small warship of Phanagoria (first century BC, about 19 x 2.8 m) had a bronze casing |
| Paint | white with a broad red band; a blue-green band for the other fleet | red and white traces at Pisa; the second colour is inferred |
| Timber | strakes edge to edge on ribs, two wales, a cap on the side, decks and benches of boards, a port with a leather sleeve, a thole and a loop for each oar | the finds at Pisa and the rebuilt ships |
| Eye, curled stem, fan at the stern | drawn | ships on Trajan's column and on Pompeian wall paintings |
| Crew | 18: twelve rowers, helmsman, trumpeter, four fighters | twelve places at Pisa; Martial's "naval trumpet"; the rest is inferred |
| Speed | up to 3.5 m/s, 7 knots | the rebuilt trireme Olympias passed 9 knots in her trials and turned within two and a half lengths |

- Ships of the line were far too large: a trireme like Olympias is 36.9 m long, 5.5 m wide and draws 1.25 m. The lake ships of Nemi were over 70 m long. Neither could turn here.
- Inferred: four ships a side, the course of the fight, the boards that go from the middle to both ends, and the lining of the basin. No source says who won in the theatre, so nobody wins. That ships in the show carried rams is inferred too.
- Inferred: how wide the strakes are (about 16 cm), where the paint has worn off, and that the oars have leather sleeves here as on larger ships.
- The water stands in a closed basin without wind or current. So it is dark and calm and mirrors the wall, the seats and the ships; only bows and oars move it. The mirror is worked out in the shader from the shape of the house and of the hulls, the house is not drawn a second time.
- For near eyes the ships and the water have their own shaders (`three/colosseum-boat.ts`, `three/colosseum-fleet.ts`, `shared/three/carved-boat-shader.ts`, `shared/three/basin-water.ts`). Until those are ready, and where the browser cannot draw them, the plain ship and the plain water stand in.
- Eighteen men sail in each ship. Those who jump swim to an open door in the arena wall and climb out. Nobody is hurt.
