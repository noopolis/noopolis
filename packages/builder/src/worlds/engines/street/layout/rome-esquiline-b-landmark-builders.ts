// AD 320 Esquiline Part B (Esquiline plateau and Sessorium) bespoke landmark registry: wires every Part B site to its
// AD 320 exterior and its cutaway interior, reusing the Rome kits for gates; walls and arcades reuse the base builders.
// The fixtures furnish every room, so the rooms are "custom" (no standard desks); each hallFrac puts the staff on open
// floor at full size, clear of walls and furniture (rome-esquiline-b.test.ts).
import { drawAncientCityGate } from "./ancient-fortification-kit.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { aventineGateFixtures } from "./rome-aventine-interiors.ts";
import { makeAventineLandmark } from "./rome-aventine-landmark-builders.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { auditoriumMaecenatisFixtures, macellumLiviaeFixtures, minervaMedicaFixtures, nymphaeumAlexandriFixtures } from "./rome-esquiline-b-interiors.ts";
import { drawMinervaMedica, drawPortaPraenestina, MINERVA_MEDICA_TOP, PORTA_PRAENESTINA_TOP } from "./rome-esquiline-b-monuments.ts";
import {
  ARCH_GALLIENUS_TOP, AUDITORIUM_TOP, drawArchGallienus, drawAuditoriumMaecenatis, drawMacellumLiviae, drawNymphaeumAlexandri, MACELLUM_LIVIAE_TOP, NYMPHAEUM_ALEXANDRI_TOP,
} from "./rome-esquiline-b-plateau.ts";
import {
  CASTRA_VIGILUM_II_TOP, DOMUS_GRAZIOSA_TOP, drawCastraVigilumII, drawDomusGraziosa, drawHortiLamiani, drawIseumRegioIII, HORTI_LAMIANI_TOP, ISEUM_TOP, LAMIANI_DOOR_U,
} from "./rome-esquiline-b-gardens.ts";
import { castraVigilumIIFixtures, domusGraziosaFixtures, hortiLamianiFixtures, iseumRegioIIIFixtures } from "./rome-esquiline-b-gardens-rooms.ts";
import {
  castrenseGate, CASTRENSE_TOP, DOMUS_AUFIDIA_TOP, drawAmphitheatrumCastrense, drawDomusAufidia, drawHelenaCistern, drawSessorianAula, drawSessorianHall, drawThermaeHelenianae,
  drawTombEurysaces, EURYSACES_TOP, HELENA_CISTERN_TOP, SESSORIAN_AULA_TOP, SESSORIAN_HALL_TOP, THERMAE_DOOR_U, THERMAE_HELENIANAE_TOP,
} from "./rome-esquiline-b-sessorium.ts";
import {
  castrenseFixtures, domusAufidiaFixtures, helenaCisternFixtures, sessorianAulaFixtures, sessorianHallFixtures, thermaeHelenianaeFixtures, tombEurysacesFixtures,
} from "./rome-esquiline-b-sessorium-rooms.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TUFF_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

/** A place too narrow for a hall down its middle: its walkway runs `aside` units off the axis, so its one room stays full size. */
const oneRoom = (landmark: MapLandmark, aside: number): MapLandmark => ({
  ...landmark,
  plan(map, b, own) {
    const plan = landmark.plan(map, b, own), [ax, az] = plan.axis, [x, z] = b.centre;
    return { ...plan, hall: { width: 0.2, through: [x - az * aside, z + ax * aside] } };
  },
});

/** A place entered at its drawn door, up the steps before it: `door` is the foot of that door in metres along the axes of its plan. */
const doorAt = (landmark: MapLandmark, door: (halfU: number, halfV: number) => readonly [u: number, v: number]): MapLandmark => ({
  ...landmark, raisedDoor: true,
  entry(_map, b) {
    const f = eastFrame(b.rings[0] ?? []), [u, v] = door(f.halfU * M, f.halfV * M);
    return f.at(u / M, v / M);
  },
});

/** The fountain of Alexander is reached at its taps, on the side of the Via Labicana. */
const tapSide: NonNullable<MapLandmark["entry"]> = (_map, b) => { const f = eastFrame(b.rings[0] ?? []); return f.at(f.halfU, 0); };

/** The AD 320 Esquiline Part B landmark builders keyed by city.json id (rome/<id>). */
export const romeEsquilineBLandmarks: Readonly<Record<string, MapLandmark>> = {
  "rome/minerva-medica": doorAt(makeAventineLandmark({
    draw: drawMinervaMedica, top: MINERVA_MEDICA_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Nymphaeum of the Horti Liciniani (c. AD 300-320, the so-called Temple of Minerva Medica): decagonal garden banquet hall 25 m wide under a ribbed concrete dome 32 m high, with nine niches of statues",
    rooms: [["custom", "Domed Decagon"], ["custom", "Dining Exedrae"]], fixtures: minervaMedicaFixtures,
  }), (_u, v) => [0, v]),
  "rome/porta-praenestina": makeAventineLandmark({
    draw: drawPortaPraenestina, top: PORTA_PRAENESTINA_TOP, eave: 12, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Porta Praenestina (AD 52, a gate of the Aurelian Wall since AD 275): the travertine double arch that carries the Aqua Claudia and the Anio Novus over the Via Praenestina and the Via Labicana",
    rooms: [["reception", "Via Praenestina and Via Labicana Arches"]],
  }),
  "rome/porta-tiburtina": makeAventineLandmark({
    draw: (m, map, b) => {
      const f = landmarkFrame(b.rings[0] ?? []);
      return drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 1, heightM: 11, towerRadiusM: 3.8, outwardSign: f.v[0] * f.cx + f.v[1] * f.cz >= 0 ? 1 : -1, clampGallery: true });
    },
    top: m2u(15.4), eave: 8, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Tiburtina (AD 320, pre-Honorian): the Augustan travertine arch of the Aqua Marcia, Tepula and Iulia over the Via Tiburtina, taken into the Aurelian Wall as its gate",
    rooms: [["reception", "Via Tiburtina Gate Vault"]], fixtures: aventineGateFixtures,
  }),
  "rome/arch-gallienus": makeAventineLandmark({
    draw: drawArchGallienus, top: ARCH_GALLIENUS_TOP, eave: 9, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Arch of Gallienus (AD 262): the Augustan Porta Esquilina of the Republican wall, a travertine bay 7.3 m wide and 8.8 m high between two side passages, rededicated to Gallienus and Salonina",
    rooms: [["reception", "Porta Esquilina Passage"]],
  }),
  "rome/macellum-liviae": doorAt(makeAventineLandmark({
    draw: drawMacellumLiviae, top: MACELLUM_LIVIAE_TOP, eave: 6, hallFrac: 0.3, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_TUFF_LOOK.finish,
    what: "Macellum Liviae (7 BC, Notitia Regio V): the Esquiline provision market, a porticoed court 80 by 25 m with shops down both sides and a fountain house in the middle",
    rooms: [["custom", "Market Court"], ["custom", "Provision Shops"]], fixtures: macellumLiviaeFixtures,
  }), (u) => [-u, 0]),
  "rome/nymphaeum-alexandri": { ...oneRoom(makeAventineLandmark({
    draw: drawNymphaeumAlexandri, top: NYMPHAEUM_ALEXANDRI_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_MARBLE_LOOK.finish,
    what: "Nymphaeum of Severus Alexander (AD 226): the monumental fountain at the end of the Aqua Iulia, 25 m wide and 18 m high, with the two Domitianic marble trophies in its upper arches",
    rooms: [["custom", "Settling Tanks"], ["custom", "Tap Gallery"]], fixtures: nymphaeumAlexandriFixtures,
  }), -5), entry: tapSide },
  "rome/auditorium-maecenatis": doorAt(oneRoom(makeAventineLandmark({
    draw: drawAuditoriumMaecenatis, top: AUDITORIUM_TOP, eave: 6, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_TUFF_LOOK.finish,
    what: "Auditorium of Maecenas (c. 30 BC): the half-sunk apsed hall of his Esquiline gardens, 24.4 by 10.6 m, with seven curved marble steps, a water cascade and painted gardens in the niches",
    rooms: [["custom", "Apsed Garden Hall"]], fixtures: auditoriumMaecenatisFixtures,
  }), -1.6), (u) => [u, 0]),
  "rome/palatium-sessorianum": doorAt(makeAventineLandmark({
    draw: drawSessorianHall, top: SESSORIAN_HALL_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Palatium Sessorianum (early 3rd c. AD, residence of Helena): the apsed audience hall, 36.5 by 21.8 m, tall buttressed walls with great windows and an apse to the east-south-east",
    rooms: [["custom", "Audience Hall"], ["custom", "Apse of the Throne"]], fixtures: sessorianHallFixtures,
  }), (u) => [-u, 0]),
  "rome/aula-sessoriana": doorAt(makeAventineLandmark({
    draw: drawSessorianAula, top: SESSORIAN_AULA_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Great aula of the Sessorian Palace (early 3rd c. AD, before it became the church of the Holy Cross): a brick hall 68 by 27 m and 22 m high lit by twenty arched windows",
    rooms: [["custom", "Great Aula"], ["custom", "Palace Wardrobe"]], fixtures: sessorianAulaFixtures,
  }), (u) => [-u, 0]),
  "rome/amphitheatrum-castrense": { ...makeAventineLandmark({
    draw: drawAmphitheatrumCastrense, top: CASTRENSE_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Amphitheatrum Castrense (c. AD 218-222): the brick court amphitheatre of the Sessorian Palace, 88 by 75.8 m, three storeys with Corinthian half columns, taken into the Aurelian Wall",
    rooms: [["custom", "Arena"], ["custom", "Beast Pens"]], fixtures: castrenseFixtures,
  }), raisedDoor: true, entry: (_map, b) => {
    const { a, u, length } = castrenseGate(b.rings[0] ?? []);
    return [a[0] + (u[0] * length) / 2, a[1] + (u[1] * length) / 2];
  } },
  "rome/thermae-helenianae": doorAt(makeAventineLandmark({
    draw: drawThermaeHelenianae, top: THERMAE_HELENIANAE_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Baths of Helena (3rd c. AD, restored by the empress Helena in the 320s): cold hall, warm range, round hot room and exercise court of the Sessorian quarter",
    rooms: [["custom", "Cold Hall"], ["custom", "Hot Room"], ["custom", "Changing Room"]], fixtures: thermaeHelenianaeFixtures,
  }), (_u, v) => [THERMAE_DOOR_U, v]),
  "rome/cisterna-helenae": makeAventineLandmark({
    draw: drawHelenaCistern, top: HELENA_CISTERN_TOP, eave: 6, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Cistern of the Baths of Helena (3rd c. AD): two rows of six vaulted tanks in waterproof mortar beside the aqueducts at Spes Vetus",
    rooms: [["custom", "Vaulted Tanks"]], fixtures: helenaCisternFixtures,
  }),
  "rome/tomb-eurysaces": doorAt(oneRoom(makeAventineLandmark({
    draw: drawTombEurysaces, top: EURYSACES_TOP, eave: 6, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Tomb of the baker Marcus Vergilius Eurysaces (c. 30 BC): travertine kneading measures and a frieze of bread making, 10 m high, in the fork before Porta Praenestina",
    rooms: [["custom", "Grave Chamber"]], fixtures: tombEurysacesFixtures,
  }), 2.3), (_u, v) => [0, v]),
  "rome/domus-aufidiae": doorAt(makeAventineLandmark({
    draw: drawDomusAufidia, top: DOMUS_AUFIDIA_TOP, eave: 5, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Domus of Aufidia Cornelia Valentinilla (3rd-4th c. AD): a painted town house of the Sessorian quarter round a small fountain court",
    rooms: [["custom", "Painted Reception Room"], ["custom", "Cubiculum"], ["custom", "Culina"]], fixtures: domusAufidiaFixtures,
  }), (_u, v) => [0, v]),
  "rome/iseum-metellinum": doorAt(makeAventineLandmark({
    draw: drawIseumRegioIII, top: ISEUM_TOP, eave: 6, hallFrac: 0.3, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_MARBLE_LOOK.finish,
    what: "Sanctuary of Isis and Serapis that names Regio III (1st c. BC, rebuilt in the Empire): a porticoed court with a long basin, sphinxes and twin temples on the Oppian slope",
    rooms: [["custom", "Sanctuary Court"], ["custom", "Temples of Isis and Serapis"]], fixtures: iseumRegioIIIFixtures,
  }), (u) => [-u, 0]),
  "rome/horti-lamiani": doorAt(makeAventineLandmark({
    draw: drawHortiLamiani, top: HORTI_LAMIANI_TOP, eave: 6, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_MARBLE_LOOK.finish,
    what: "Garden palace of the Horti Lamiani (1st-3rd c. AD): a two-aisled portico 100 m long with rounded ends and alabaster floors, a long basin, a marble hall and a round bath",
    rooms: [["custom", "Portico of the Statues"], ["custom", "Marble Hall"], ["custom", "Round Bath"]], fixtures: hortiLamianiFixtures,
  }), (_u, v) => [LAMIANI_DOOR_U, -v]),
  "rome/cisterna-lamiana": makeAventineLandmark({
    draw: drawHelenaCistern, top: HELENA_CISTERN_TOP, eave: 6, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Cistern of the Horti Lamiani: vaulted tanks that feed the basins and the round bath of the garden palace",
    rooms: [["custom", "Garden Cistern"]], fixtures: helenaCisternFixtures,
  }),
  "rome/castra-vigilum-ii": doorAt(makeAventineLandmark({
    draw: drawCastraVigilumII, top: CASTRA_VIGILUM_II_TOP, eave: 9, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_BRICK_LOOK.finish,
    what: "Castra of the second cohort of the vigiles, for Regiones III and V: a two-storey brick barracks round an arcaded court with a fountain and a four-column porch behind the gate",
    rooms: [["custom", "Pump and Hook Store"], ["custom", "Sleeping Rooms"]], fixtures: castraVigilumIIFixtures,
  }), (_u, v) => [0, -v]),
  "rome/domus-graziosa": doorAt(makeAventineLandmark({
    draw: drawDomusGraziosa, top: DOMUS_GRAZIOSA_TOP, eave: 5, hallFrac: 0.1, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "custom", finish: ROME_TUFF_LOOK.finish,
    what: "Domus on the Cispian slope with the Odyssey landscapes (1st c. BC, lived in through the Empire): street rooms, a long painted room and a garden portico",
    rooms: [["custom", "Room of the Odyssey Landscapes"], ["custom", "Cubiculum"], ["custom", "Culina"]], fixtures: domusGraziosaFixtures,
  }), (u) => [-u, 0]),
};
