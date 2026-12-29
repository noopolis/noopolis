// AD 320 Quirinal, Viminal, Pincian and Via Lata (Regiones VI and VII) bespoke landmark registry: wires every site of the
// district to its exterior and its cutaway interior. The fixtures furnish every room, so the rooms are "custom" (no
// standard desks); each hallFrac puts the staff on open floor at full size (rome-quirinal.test.ts).
import type { InteriorFinish } from "../../../shared/layout/index.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { aventineGateFixtures } from "./rome-aventine-interiors.ts";
import { makeAventineLandmark, type AventineLandmarkSpec } from "./rome-aventine-landmark-builders.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import * as baths from "./rome-quirinal-baths.ts";
import * as bathRooms from "./rome-quirinal-baths-rooms.ts";
import * as camps from "./rome-quirinal-camps.ts";
import * as campRooms from "./rome-quirinal-camps-rooms.ts";
import * as houses from "./rome-quirinal-houses.ts";
import { quirinalDomusFixtures } from "./rome-quirinal-houses-rooms.ts";
import * as temples from "./rome-quirinal-temples.ts";
import * as templeRooms from "./rome-quirinal-temples-rooms.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const FINISH: Readonly<Record<"brick" | "marble" | "trav" | "tuff", InteriorFinish>> = { brick: ROME_BRICK_LOOK.finish, marble: ROME_MARBLE_LOOK.finish, trav: ROME_TRAVERTINE_LOOK.finish, tuff: ROME_TUFF_LOOK.finish };
type Door = (halfU: number, halfV: number) => readonly [u: number, v: number];
interface Site extends Pick<AventineLandmarkSpec, "draw" | "top" | "what" | "fixtures"> {
  finish: keyof typeof FINISH; eave?: number; rooms: readonly string[];
  /** Share of the plan's width that the walkway takes, and how far it runs beside the middle line, in units. */
  hall?: number; aside?: number;
  /** The foot of the drawn door, in metres along the axes of the plan. */
  door?: Door;
}
/** A site of the hill: entered at its drawn door, up the steps before it. */
function site(o: Site): MapLandmark {
  const base = makeAventineLandmark({ draw: o.draw, top: o.top, what: o.what, eave: o.eave ?? 9, hallFrac: o.hall ?? 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: FINISH[o.finish], rooms: o.rooms.map((name) => ["custom", name] as const), ...(o.fixtures && { fixtures: o.fixtures }) });
  const { aside, door } = o;
  return {
    ...base,
    ...(aside !== undefined && { plan: (map, b, own) => { const plan = base.plan(map, b, own), [ax, az] = plan.axis, [x, z] = b.centre; return { ...plan, hall: { width: 0.2, through: [x - az * aside, z + ax * aside] } }; } }),
    ...(door && { raisedDoor: true, entry: (_map, b) => { const f = eastFrame(b.rings[0] ?? []), [u, v] = door(f.halfU * M, f.halfV * M); return f.at(u / M, v / M); } }),
  };
}

const front: Door = (u) => [u, 0], back: Door = (u) => [-u, 0], north: Door = (_u, v) => [0, -v], bay: Door = (_u, v) => [2.35, -v];
/** The side of a plan turned north to south that looks west to the Via Lata. */
const westSide: NonNullable<MapLandmark["entry"]> = (_map, b) => { const f = eastFrame(b.rings[0] ?? []); return f.at(0, f.v[0] < 0 ? f.halfV : -f.halfV); };
const toWest = (landmark: MapLandmark): MapLandmark => ({ ...landmark, raisedDoor: true, entry: westSide });
const isWestSouth = (frame: Parameters<typeof campRooms.castraVigilumIFixtures>[0]): boolean => { const ring = (frame.rings[0] ?? []).map(([x, z]): [number, number] => [frame.x + Math.cos(frame.yaw) * x - Math.sin(frame.yaw) * z, frame.z + Math.sin(frame.yaw) * x + Math.cos(frame.yaw) * z]); return eastFrame(ring).v[0] < 0; };
const temple = (kind: Parameters<typeof temples.drawQuirinalTemple>[3]): MapLandmark["draw"] => (s, map, b) => temples.drawQuirinalTemple(s, map, b, kind);
const domus = (kind: houses.QuirinalDomus, what: string, aside?: number): MapLandmark => site({
  draw: (s, map, b) => houses.drawQuirinalDomus(s, map, b, kind), top: houses.QUIRINAL_DOMUS_TOP, eave: 5, finish: kind === "vectii" ? "tuff" : "brick", what, door: back,
  rooms: ["Great Hall", "Garden Court", "Culina", "Cubiculum"], fixtures: quirinalDomusFixtures(kind), ...(aside !== undefined && { aside }),
});
const gate = (what: string, old: boolean, arches: 1 | 2 = 1): MapLandmark => makeAventineLandmark({
  draw: old ? camps.drawOldGate : (s, map, b) => camps.drawWallGate(s, map, b, arches), top: old ? camps.OLD_GATE_TOP : camps.WALL_GATE_TOP, eave: 8, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
  finish: old ? ROME_TUFF_LOOK.finish : ROME_BRICK_LOOK.finish, what, rooms: [["reception", "Gate Passage"]], fixtures: aventineGateFixtures,
});

const enclosure = (draw: MapLandmark["draw"], what: string): MapLandmark => makeAventineLandmark({ draw, top: camps.ENCLOSURE_TOP, eave: 5, noDoor: true, finish: ROME_BRICK_LOOK.finish, rooms: [["reception", "Wall Walk"]], what });

/** The AD 320 Quirinal landmark builders keyed by city.json id (rome/<id>). */
export const romeQuirinalLandmarks: Readonly<Record<string, MapLandmark>> = {
  "rome/thermae-diocletiani": site({ draw: baths.drawThermaeDiocletiani, top: baths.DIOCLETIANI_TOP, finish: "marble", rooms: ["Cold Hall", "Hot Hall", "Exercise Court", "Changing Rooms"], fixtures: bathRooms.thermaeDiocletianiFixtures, door: (_u, v) => [84, -v],
    what: "Baths of Diocletian (AD 298 to 306): the largest baths of Rome, a block of 244 by 137 m for three thousand bathers, with a cold hall under three vaults, an open pool and a hot hall of three apses" }),
  "rome/exedra-diocletiani": makeAventineLandmark({ draw: baths.drawExedraDiocletiani, top: baths.EXEDRA_DIOCLETIANI_TOP, eave: 9, noDoor: true, finish: ROME_BRICK_LOOK.finish, rooms: [["reception", "Curved Seats"]],
    what: "Great exedra of the Baths of Diocletian: a theatre-like curve 174 m wide that closes the gardens before the hot hall" }),
  "rome/bibliotheca-diocletiani-west": site({ draw: baths.drawBibliothecaDiocletiani, top: baths.BIBLIOTHECA_DIOCLETIANI_TOP, finish: "marble", rooms: ["Reading Hall", "Copyists"], fixtures: bathRooms.bibliothecaFixtures, door: north,
    what: "Greek library of the Baths of Diocletian: the books of the Ulpian library were moved here from the Forum of Trajan" }),
  "rome/bibliotheca-diocletiani-east": site({ draw: baths.drawBibliothecaDiocletiani, top: baths.BIBLIOTHECA_DIOCLETIANI_TOP, finish: "marble", rooms: ["Reading Hall", "Copyists"], fixtures: bathRooms.bibliothecaFixtures, door: north,
    what: "Latin library of the Baths of Diocletian: reading hall with book cases in niches and rooms for copyists" }),
  "rome/rotunda-diocletiani-west": site({ draw: baths.drawRotundaDiocletiani, top: baths.ROTUNDA_DIOCLETIANI_TOP, finish: "brick", rooms: ["Round Hall"], fixtures: bathRooms.rotundaFixtures, aside: -2.4,
    what: "Round hall at the west corner of the Baths of Diocletian: a coffered dome 22 m wide (a church today)" }),
  "rome/rotunda-diocletiani-east": site({ draw: baths.drawRotundaDiocletiani, top: baths.ROTUNDA_DIOCLETIANI_TOP, finish: "brick", rooms: ["Round Hall"], fixtures: bathRooms.rotundaFixtures, aside: -2.4,
    what: "Round hall at the south corner of the Baths of Diocletian, the twin of the western one" }),
  "rome/botte-termini": makeAventineLandmark({ draw: baths.drawBotteTermini, top: baths.BOTTE_TOP, eave: 7, noDoor: true, finish: ROME_BRICK_LOOK.finish, rooms: [["storage", "Pillared Tanks"]],
    what: "Cistern of the Baths of Diocletian (Botte di Termini): a pillared tank 91 m long fed by a branch of the Aqua Marcia" }),
  "rome/thermae-constantinianae": site({ draw: baths.drawThermaeConstantinianae, top: baths.CONSTANTINIANAE_TOP, finish: "marble", rooms: ["Cold Hall", "Round Hot Hall", "Exercise Court"], fixtures: bathRooms.thermaeConstantinianaeFixtures, door: north,
    what: "Baths of Constantine (about AD 315): the last imperial baths of Rome, fitted between the older streets of the hill, with the marble river gods and horse tamers of the Quirinal" }),
  "rome/thermae-novati": site({ draw: baths.drawThermaeNovati, top: baths.NOVATI_TOP, finish: "brick", rooms: ["Apsed Hall", "Heated Rooms"], fixtures: bathRooms.thermaeNovatiFixtures, aside: 0, door: (u, v) => [-u, 1 - v / 2],
    what: "Baths of Novatus on the Viminal (2nd c. AD): a brick bath hall with an apse, later the church of Santa Pudenziana" }),
  "rome/balneum-naeratii": site({ draw: baths.drawBalneumNaeratii, top: baths.NAERATII_TOP, eave: 7, finish: "brick", rooms: ["Fountain Court", "Cold Pool"], fixtures: bathRooms.balneumNaeratiiFixtures, door: (_u, v) => [12, v],
    what: "Baths of the Naeratii on the Cispian: a private suite with a round sweat room and a fountain court" }),
  "rome/piscinae-tepulae": site({ draw: baths.drawPiscinaeTepulae, top: baths.PISCINAE_TEPULAE_TOP, eave: 5, finish: "brick", rooms: ["Settling Tanks"], fixtures: bathRooms.piscinaeTepulaeFixtures, aside: -2.4, door: front,
    what: "Settling tanks of the Aqua Marcia, Tepula and Iulia inside the Colline Gate: fourteen low vaults of waterproof mortar" }),

  "rome/templum-serapidis": site({ draw: temples.drawTemplumSerapidis, top: temples.SERAPIS_TOP, finish: "marble", rooms: ["Cella of Serapis"], fixtures: templeRooms.serapisFixtures, aside: -1.2, door: front,
    what: "Temple of Serapis (AD 212 to 217, Caracalla): the largest temple of Rome, with twelve columns 20 m tall across its front, on the brow of the Quirinal" }),
  "rome/porticus-serapidis": makeAventineLandmark({ draw: temples.drawPorticusSerapidis, top: temples.COURT_TOP, eave: 7, noDoor: true, finish: ROME_MARBLE_LOOK.finish, rooms: [["reception", "Court Porticoes"]], fixtures: templeRooms.porticusFixtures("serapis"),
    what: "Court of the Temple of Serapis: granite porticoes round the giant temple" }),
  "rome/scalae-serapidis": makeAventineLandmark({ draw: temples.drawScalaeSerapidis, top: temples.SCALAE_TOP, eave: 12, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish, rooms: [["reception", "Double Stair"]],
    what: "Stairs of Serapis: twin flights in brick towers that climb 20 m from the Via Lata to the temple" }),
  "rome/templum-quirini": site({ draw: temple("quirinus"), top: temples.QUIRINUS_TOP, finish: "marble", rooms: ["Cella of Quirinus"], fixtures: templeRooms.quirinusFixtures, aside: -1.6, door: front,
    what: "Temple of Quirinus (rebuilt by Augustus in 16 BC): a Doric temple with a double row of columns and seventy-six in all, for the god Romulus" }),
  "rome/porticus-quirini": makeAventineLandmark({ draw: (s, map, b) => temples.drawQuirinalPorticus(s, map, b, "quirinus"), top: temples.COURT_TOP, eave: 7, noDoor: true, finish: ROME_MARBLE_LOOK.finish, rooms: [["reception", "Court Porticoes"]], fixtures: templeRooms.porticusFixtures("quirinus"),
    what: "Portico of Quirinus: marble walks round the temple, where Martial's readers met" }),
  "rome/templum-salutis": site({ draw: temple("salus"), top: temples.SMALL_TEMPLE_TOP, finish: "marble", rooms: ["Cella of Salus"], fixtures: templeRooms.quirinalTempleFixtures("salus"), hall: 0.36, door: front,
    what: "Temple of Salus (302 BC, restored): the temple of the public health, with the oldest signed wall paintings of Rome" }),
  "rome/templum-florae": site({ draw: temple("flora"), top: temples.SMALL_TEMPLE_TOP, finish: "marble", rooms: ["Cella of Flora"], fixtures: templeRooms.quirinalTempleFixtures("flora"), aside: 1.2, door: front,
    what: "Temple of Flora on the Quirinal slope: a small Ionic temple beside the workshops of the cinnabar makers" }),
  "rome/capitolium-vetus": site({ draw: temple("capitolium"), top: temples.SMALL_TEMPLE_TOP, finish: "trav", rooms: ["Three Cellae"], fixtures: templeRooms.quirinalTempleFixtures("capitolium"), hall: 0.2, door: front,
    what: "Old Capitol: the shrine of Jupiter, Juno and Minerva that is older than the one on the Capitoline" }),
  "rome/templum-sanci": site({ draw: temple("sancus"), top: temples.SMALL_TEMPLE_TOP, finish: "tuff", rooms: ["Open Cella"], fixtures: templeRooms.quirinalTempleFixtures("sancus"), aside: 1.2, door: front,
    what: "Temple of Semo Sancus Dius Fidius (466 BC): the god of oaths, sworn under a hole in the roof" }),
  "rome/templum-fortunae": site({ draw: temple("fortuna"), top: temples.SMALL_TEMPLE_TOP, finish: "marble", rooms: ["Cella of Fortuna"], fixtures: templeRooms.quirinalTempleFixtures("fortuna"), aside: -2.4, door: front,
    what: "Temple of Fortuna Primigenia at the Colline Gate (194 BC, rebuilt): one of the Three Fortunes" }),
  "rome/templum-gentis-flaviae": site({ draw: temples.drawGensFlavia, top: temples.GENS_FLAVIA_TOP, finish: "marble", rooms: ["Flavian Tomb"], fixtures: templeRooms.gensFlaviaFixtures, aside: -1.6, door: front,
    what: "Temple of the Flavian Family (about AD 95): the round tomb temple that Domitian built over the house he was born in" }),
  "rome/porticus-gentis-flaviae": makeAventineLandmark({ draw: (s, map, b) => temples.drawQuirinalPorticus(s, map, b, "flavia"), top: temples.COURT_TOP, eave: 7, noDoor: true, finish: ROME_MARBLE_LOOK.finish, rooms: [["reception", "Court Porticoes"]], fixtures: templeRooms.porticusFixtures("flavia"),
    what: "Court of the Temple of the Flavian Family: porticoes of yellow marble" }),
  "rome/ara-incendii": makeAventineLandmark({ draw: temples.drawAraIncendii, top: temples.ARA_TOP, eave: 2, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish, rooms: [["reception", "Altar Step"]],
    what: "Altar of the great fire of Nero, set up by Domitian on the Alta Semita: a travertine altar for the yearly offering to Vulcan" }),
  "rome/templum-solis": site({ draw: temples.drawTemplumSolis, top: temples.SOL_TOP, finish: "marble", rooms: ["Round Temple of the Sun", "Wine Stores"], fixtures: templeRooms.templumSolisFixtures, door: back, aside: 10,
    what: "Temple of the Sun of Aurelian (AD 274): a round temple in a porticoed court, with the spoils of Palmyra; the state sold cheap wine in its porticoes" }),
  "rome/venus-erycina": site({ draw: temples.drawVenusErycina, top: temples.ERYCINA_TOP, finish: "marble", rooms: ["Round Shrine"], fixtures: templeRooms.venusErycinaFixtures, aside: -1.2, door: front,
    what: "Temple of Venus Erycina in the gardens of Sallust: a round marble temple for the goddess of Eryx" }),
  "rome/mithraeum-barberini": site({ draw: temples.drawMithraeumBarberini, top: temples.MITHRAEUM_BARBERINI_TOP, eave: 4, finish: "brick", rooms: ["Cave of Mithras"], fixtures: templeRooms.mithraeumBarberiniFixtures, aside: 2.4, door: front,
    what: "Mithraeum in the grounds of the later Palazzo Barberini (3rd c. AD): two benches before a painted bull killing with ten side scenes" }),

  "rome/castra-praetoria": site({ draw: (s, map, b) => camps.drawCenturiae(s, map, b, "barracks"), top: camps.PRAETORIA_TOP, eave: 6, finish: "brick", rooms: ["Emptied Rooms"], fixtures: campRooms.centuriaeFixtures, door: bay, aside: 2.4,
    what: "Praetorian Camp (AD 21 to 23): barrack block of the guard that Constantine sent away in AD 312; he had its inner wall broken down" }),
  "rome/castra-praetoria-south": site({ draw: (s, map, b) => camps.drawCenturiae(s, map, b, "barracks"), top: camps.PRAETORIA_TOP, eave: 6, finish: "brick", rooms: ["Emptied Rooms"], fixtures: campRooms.centuriaeFixtures, door: bay,
    what: "Second barrack block of the Praetorian Camp, rooms back to back on two floors" }),
  "rome/castra-praetoria-stores": site({ draw: (s, map, b) => camps.drawCenturiae(s, map, b, "stores"), top: camps.PRAETORIA_TOP, eave: 6, finish: "brick", rooms: ["Grain Bins"], fixtures: campRooms.campStoresFixtures, door: bay, aside: -2.4,
    what: "Stores of the Praetorian Camp: one long hall with grain bins and oil jars" }),
  "rome/arcus-gordiani": makeAventineLandmark({ draw: camps.drawArcusGordiani, top: camps.GORDIANI_TOP, eave: 9, noDoor: true, finish: ROME_MARBLE_LOOK.finish, rooms: [["reception", "Triple Arch"]],
    what: "Arch of Gordian III (AD 241 to 243) on the road to the Praetorian Camp: three bays under a four-horse chariot" }),
  "rome/castra-urbana": site({ draw: camps.drawCastraUrbana, top: camps.CASTRA_URBANA_TOP, finish: "brick", rooms: ["Armoury", "Sleeping Rooms"], fixtures: campRooms.castraUrbanaFixtures, door: front,
    what: "Castra Urbana of Aurelian: barracks of the city cohorts, the police of the city prefect" }),
  "rome/forum-suarium": site({ draw: camps.drawForumSuarium, top: temples.COURT_TOP, eave: 5, finish: "tuff", rooms: ["Butchers' Shops", "Pig Pens"], fixtures: campRooms.forumSuariumFixtures, door: back,
    what: "Forum Suarium: the pig market of the free pork ration, watched by the city cohorts" }),
  "rome/porticus-vipsania": toWest(site({ draw: camps.drawPorticusVipsania, top: camps.VIPSANIA_TOP, eave: 8, finish: "marble", rooms: ["Hall of the World Map", "Book Stalls"], fixtures: (frame) => campRooms.porticusVipsaniaFixtures(frame, isWestSouth(frame)),
    what: "Porticus Vipsania (7 BC) on the Via Lata: a portico 176 m long with the map of the world that Agrippa ordered" })),
  "rome/castra-vigilum-i": toWest(site({ draw: camps.drawCastraVigilumI, top: camps.VIGILUM_I_TOP, finish: "brick", rooms: ["Pump Store", "Sleeping Rooms"], fixtures: (frame) => campRooms.castraVigilumIFixtures(frame, isWestSouth(frame)),
    what: "Station of the first cohort of the vigiles for Regiones VII and IX: the largest of the seven fire barracks" })),
  "rome/porticus-miliariensis": site({ draw: camps.drawPorticusMiliariensis, top: camps.MILIARIENSIS_TOP, eave: 5, finish: "marble", rooms: ["Covered Walk"], fixtures: campRooms.porticusMiliariensisFixtures, door: back, aside: 1.1,
    what: "Porticus Miliariensis (Aurelian, about AD 273): a covered walk of a thousand paces in the gardens of Sallust" }),
  "rome/porta-collina": gate("Porta Collina: the north gate of the old Republican wall, where the Alta Semita ends", true),
  "rome/porta-viminalis": gate("Porta Viminalis: the gate of the old Republican wall in the great rampart", true),
  "rome/porta-pinciana": gate("Porta Pinciana (AD 320, before Honorius): a small gate of the Aurelian Wall on the road over the Pincian", false),
  "rome/porta-salaria": gate("Porta Salaria (AD 275): the gate of the Via Salaria, with one arch between two half-round towers", false),
  "rome/porta-nomentana": gate("Porta Nomentana (AD 275): the gate of the Via Nomentana beside the Praetorian Camp", false),

  "rome/peribolus-diocletiani": enclosure(camps.drawPeribolus, "Outer garden wall of the Baths of Diocletian"),
  "rome/cellae-castrorum": enclosure(camps.drawCellaeCastrorum, "Vaulted rooms on the inside of the wall of the Praetorian Camp, with the wall walk on their roof"),

  "rome/horti-sallustiani": site({ draw: houses.drawHortiSallustiani, top: houses.SALLUSTIANI_TOP, finish: "marble", rooms: ["Round Summer Hall", "Fountain Hall"], fixtures: campRooms.hortiSallustianiFixtures, door: front, aside: -2.4,
    what: "Summer hall of the gardens of Sallust (Hadrian, about AD 126): a round hall under a ribbed dome with a fountain hall behind it, deep in the valley" }),
  "rome/obeliscus-sallustianus": makeAventineLandmark({ draw: houses.drawObeliscusSallustianus, top: houses.OBELISCUS_SALLUSTIANUS_TOP, eave: 3, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish, rooms: [["reception", "Obelisk Base"]],
    what: "Obelisk of the gardens of Sallust: a Roman copy, 13.9 m tall, of the obelisk in the Circus Maximus" }),
  "rome/horti-lucullani": site({ draw: houses.drawHortiLucullani, top: houses.LUCULLANI_TOP, eave: 6, finish: "marble", rooms: ["Curved Terrace"], fixtures: campRooms.hortiLucullaniFixtures,
    what: "Terrace of the gardens of Lucullus on the Pincian: a half circle of columns 117 m wide over the Campus" }),
  "rome/octagon-pincius": site({ draw: houses.drawOctagonPincius, top: houses.OCTAGON_PINCIUS_TOP, finish: "brick", rooms: ["Summer House"], fixtures: campRooms.octagonPinciusFixtures, aside: -1.4, door: front,
    what: "Octagon in the gardens of the Acilii on the Pincian: a brick summer house with four niches" }),
  "rome/domus-valentini": domus("valentini", "Domus by the Forum of Trajan (4th c. AD): a city house with a hall floored in coloured marble, under the later Palazzo Valentini", -1.6),
  "rome/domus-betitii": domus("betitii", "House of Betitius Perpetuus, governor of Sicily (4th c. AD): an apsed hall, garden court and bronze tablets", -2.4),
  "rome/domus-lucinae": domus("lucinae", "House of Lucina on the Via Lata: a town house whose hall the Christians of the quarter use (later San Marcello)"),
  "rome/domus-fulvii": domus("fulvii", "House of Fulvius Maximus near the Colline Gate (3rd c. AD): an Ionic court and a hall of ancestors"),
  "rome/domus-nummiorum": domus("nummiorum", "House of the Nummii Albini (3rd to 4th c. AD): the feast hall of a family of consuls", -2.4),
  "rome/domus-vectii": domus("vectii", "House of the Valerii Vegeti from Baetica (2nd c. AD on): a house of reticulate that lives from olive oil"),
};
