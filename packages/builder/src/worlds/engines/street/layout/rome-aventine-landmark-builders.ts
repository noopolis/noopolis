// AD 320 Aventine, Emporium, Testaccio and Piscina Publica (Regiones XII-XIII) bespoke landmark registry:
// wires all 33 Aventine landmark builders to their AD 320 exteriors and authentic cutaway interiors.
import { orientedBox, type FloorFixtures, type InteriorFinish, type PlaceFrame } from "../../../shared/layout/index.ts";
import { drawAncientCityGate } from "./ancient-fortification-kit.ts";
import { drawAncientInsula } from "./ancient-insula-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import {
  aventineCivicFixtures, aventineGateFixtures, aventineInsulaFixtures, aventineTempleFixtures,
  horreaFixtures, mithraeumFixtures,
} from "./rome-aventine-interiors.ts";
import { caracallaFixtures } from "./rome-aventine-caracalla.ts";
import { dianaFixtures } from "./rome-aventine-diana.ts";
import { emporiumQuayFixtures } from "./rome-aventine-emporium.ts";
import {
  CARACALLA_CISTERN_TOP, CARACALLA_TOP, CASTRA_IV_TOP, DECIUS_TOP, DIANA_TOP, DOLOCENUM_TOP, DOMUS_AV_TOP,
  drawAventineBaths, drawAventineDomus, drawAventineMithraeum, drawAventineTemple, drawBathsOfCaracalla,
  drawCaracallaCistern, drawCastraVigilumIV, drawVignaGuidiRuin, MITHRAEUM_TOP, SURA_TOP, TEMPLE_AV_TOP,
  VIGNA_GUIDI_TOP,
} from "./rome-aventine-monuments.ts";
import {
  ARCH_TOP, drawAventineArch, drawEmporiumPort, drawHorreaCourtyard, drawMonteTestaccio, drawPorticusAemilia,
  drawPyramidCestius, drawServianWall, EMPORIUM_TOP, HORREA_GALBANA_TOP, HORREA_LOLLIANA_TOP,
  PORTICUS_AEMILIA_TOP, PYRAMID_TOP, SERVIAN_WALL_TOP, TESTACCIO_TOP,
} from "./rome-aventine-port.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const m2u = (metres: number): number => metres / M;
const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(.2, hi[1] - lo[1]) };
}

export interface AventineLandmarkSpec {
  draw: MapLandmark["draw"];
  top: number;
  what: string;
  rooms: readonly (readonly [string, string])[];
  storeys?: number;
  eave?: number;
  hallFrac?: number;
  openFloors?: readonly number[];
  noHallCheck?: boolean;
  noDoor?: boolean;
  ownRoomType?: string;
  finish?: InteriorFinish;
  fixtures?: (frame: PlaceFrame) => FloorFixtures[];
}

const GENERIC_OWN = /^(Office|Records room|Grain store|Textile workshop|Workshop|Studio|Market hall|Bank hall|Temple hall|Bath hall) [0-9]+$/;

export function makeAventineLandmark(spec: AventineLandmarkSpec): MapLandmark {
  const storeys = spec.storeys ?? 1;
  return {
    draw: spec.draw,
    top: spec.top,
    noRoofName: true,
    ...(spec.noDoor && { noDoor: true }),
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      const staffLabel = spec.rooms[0]?.[1] ?? "Attendants";
      const renamedOwn = own.flat().map((r) => ({
        ...r,
        ...(spec.ownRoomType && { type: spec.ownRoomType }),
        name: GENERIC_OWN.test(r.name) ? staffLabel : r.name,
      }));
      const baseRooms = [...renamedOwn, ...spec.rooms.slice(renamedOwn.length ? 1 : 0).map(([t, n]) => room(t, n))];
      const floors: StreetRoom[][] = [baseRooms];
      for (let f = 1; f < storeys; f++) {
        floors.push([
          room("living", f === 1 ? "Triclinium" : `Cenaculum Flat ${f}`),
          room("bedroom", f === 1 ? "Master Cubiculum" : `Upper Cubiculum ${f}`),
          room("reception", `Floor ${f + 1} Corridor`),
        ]);
      }
      const baseFinish = spec.finish ?? ROME_BRICK_LOOK.finish;
      const finish = spec.noHallCheck ? { ...baseFinish, hall: undefined } : baseFinish;
      return {
        floors,
        spare: cycle(spec.rooms),
        storeys,
        fill: false,
        eave: spec.eave ?? 9,
        axis,
        hall: { width: Math.min(16, Math.max(Math.min(2, width * 0.5), width * (spec.hallFrac ?? 0.5))), through: b.centre },
        ...(spec.openFloors && { openFloors: spec.openFloors }),
        finish,
        what: spec.what,
        fixtures: spec.fixtures ?? (() => []),
      };
    },
  };
}

/** All AD 320 Aventine, Emporium & Piscina Publica landmark builders keyed by city.json id (rome/<id>). */
export const romeAventineLandmarks: Readonly<Record<string, MapLandmark>> = {
  // --- Regio XII: Baths of Caracalla, Cistern, Mithraeum, Buried Vigna Guidi & Lesser Aventine ---
  "rome/baths-of-caracalla": makeAventineLandmark({
    draw: drawBathsOfCaracalla, top: CARACALLA_TOP, eave: 14, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "bath",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Thermae Antoninianae (Baths of Caracalla): Severan imperial baths with 3-bay frigidarium, natatio, twin palaestrae, 35 m circular domed caldarium, and Farnese Hercules, Bull and Flora",
    rooms: [["bath", "Frigidarium Great Hall"], ["bath", "Circular Domed Caldarium"], ["meeting", "East Palaestra"]],
    fixtures: caracallaFixtures,
  }),
  "rome/baths-of-caracalla-cistern": makeAventineLandmark({
    draw: drawCaracallaCistern, top: CARACALLA_CISTERN_TOP, eave: 10, noDoor: true,
    what: "Piscina Thermarum Antoninianarum: 64-chamber vaulted aqueduct cistern and curved stadium seating terrace of the Baths of Caracalla",
    rooms: [["storage", "Aqua Antoniniana Cistern"], ["meeting", "Stadium Hemicycle"]],
  }),
  "rome/mithraeum-caracalla": makeAventineLandmark({
    draw: drawAventineMithraeum, top: MITHRAEUM_TOP, eave: 6, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Mithraeum of the Baths of Caracalla: Rome's largest vaulted mithraeum with reclining banquet podia, fossa sanguinis pit and tauroctony relief",
    rooms: [["chapel", "Vaulted Speleum"], ["chapel", "Initiates Vestibule"]],
    fixtures: mithraeumFixtures(true),
  }),
  "rome/domus-vigna-guidi": makeAventineLandmark({
    draw: drawVignaGuidiRuin, top: VIGNA_GUIDI_TOP, eave: 2, noDoor: true,
    what: "Domus di Vigna Guidi (AD 320 buried trace): Hadrianic house demolished and buried under the Baths of Caracalla terrace in AD 212",
    rooms: [["reception", "Buried Hadrianic Footings"]],
  }),
  "rome/domus-cilonis": makeAventineLandmark({
    draw: (m, map, b) => drawAventineDomus(m, map, b, true), top: DOMUS_AV_TOP, eave: 9, hallFrac: 0.68, openFloors: [0], noHallCheck: true,
    finish: ROME_MARBLE_LOOK.finish,
    what: "Domus L. Fabii Cilonis: Severan Urban Prefect's Lesser Aventine palace with monumental 34 x 18 m apsed basilical reception aula and peristyle",
    rooms: [["living", "Atrium"], ["living", "Tablinum"], ["living", "Triclinium"], ["meeting", "Severan Apsed Aula"]],
    fixtures: aventineCivicFixtures("domus-cilonis"),
  }),
  "rome/temple-bona-dea": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "bona-dea"), top: TEMPLE_AV_TOP, eave: 9, noDoor: true, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Temple of Bona Dea Subsaxana: walled women's healing sanctuary beneath the northeast rock cliff of the Lesser Aventine",
    rooms: [["chapel", "Cella of Bona Dea"], ["chapel", "Herb Garden Court"]],
    fixtures: aventineTempleFixtures("standard"),
  }),
  "rome/castra-vigilum-iv": makeAventineLandmark({
    draw: drawCastraVigilumIV, top: CASTRA_IV_TOP, eave: 9, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    what: "Castra Cohortis IV Vigilum (San Saba): two-storey brick fire-watch barracks with lookout tower, cistern fountain, lararium and bronze siphones",
    rooms: [["works", "Cohort IV Watch Yard"], ["chapel", "Vigiles Lararium"]],
    fixtures: aventineCivicFixtures("castra-iv"),
  }),
  "rome/porta-naevia": makeAventineLandmark({
    draw: (m, map, b) => drawAventineArch(m, map, b, "naevia"), top: ARCH_TOP, eave: 7, noDoor: true,
    what: "Porta Naevia: Republican Servian Wall tufa gate on the Lesser Aventine ridge carrying Via Ardeatina south",
    rooms: [["reception", "Via Ardeatina Gate Arch"]],
  }),
  "rome/servian-wall": makeAventineLandmark({
    draw: (m, map, b) => drawServianWall(m, map, b, b.name === "Servian Wall Piazza Albania"), top: SERVIAN_WALL_TOP, eave: 6, noDoor: true,
    what: "Servian Wall Aventine remnant: 4th-century BC Grotta Oscura tufa opus quadratum curtain (with 87 BC Piazza Albania catapult arch)",
    rooms: [["reception", "Republican Tufa Curtain"]],
  }),

  // --- Regio XIII: Emporium, Porticus Aemilia, Horrea, Monte Testaccio, Pyramid & Insula Emporii ---
  "rome/emporium-river-port": makeAventineLandmark({
    draw: drawEmporiumPort, top: EMPORIUM_TOP, eave: 7, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Emporium Marmorata River Port: stepped travertine Tiber quays, mooring rings, imported marble quarry blocks and timber polyspaston cranes",
    rooms: [["works", "Marmorata Unloading Quay"], ["storage", "Marble Stacking Yard"]],
    fixtures: emporiumQuayFixtures,
  }),
  "rome/porticus-aemilia": makeAventineLandmark({
    draw: drawPorticusAemilia, top: PORTICUS_AEMILIA_TOP, eave: 12, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "storage",
    what: "Porticus Aemilia (Navalia / Horrea): 410 x 58 m four-tier stepped opus incertum vaulted river warehouse for grain, oil and timber",
    rooms: [["storage", "Vaulted Riverfront Aisles"], ["works", "Annona Weighing Bay"]],
    fixtures: horreaFixtures,
  }),
  "rome/horrea-galbana": makeAventineLandmark({
    draw: (m, map, b) => drawHorreaCourtyard(m, map, b, 3), top: HORREA_GALBANA_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "storage",
    what: "Horrea Galbana: triple-courtyard imperial brick grain and oil warehouse with raised suspensurae bays, bronze modius and Genius Horreorum shrine",
    rooms: [["storage", "Imperial Grain Bays"], ["chapel", "Genius Horreorum Shrine"]],
    fixtures: horreaFixtures,
  }),
  "rome/horrea-lolliana": makeAventineLandmark({
    draw: (m, map, b) => drawHorreaCourtyard(m, map, b, 2), top: HORREA_LOLLIANA_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "storage",
    what: "Horrea Lolliana (Severan FUR fr. 25): twin-courtyard Emporium brick granary behind Porticus Aemilia",
    rooms: [["storage", "Twin Courtyard Granaries"]],
    fixtures: horreaFixtures,
  }),
  "rome/monte-testaccio": makeAventineLandmark({
    draw: drawMonteTestaccio, top: TESTACCIO_TOP, eave: 8, noDoor: true,
    what: "Mons Testaceus (Monte Testaccio): stratified mound of ~53 million broken Baetican Dressel 20 olive-oil amphorae rising 35 m above the Emporium",
    rooms: [["reception", "Amphora Sherd Terraces"]],
  }),
  "rome/pyramid-cestius": makeAventineLandmark({
    draw: drawPyramidCestius, top: PYRAMID_TOP, eave: 12, hallFrac: 0.48, openFloors: [0], noHallCheck: true, noDoor: true,
    finish: ROME_MARBLE_LOOK.finish,
    what: "Pyramid of Gaius Cestius (12 BC): 29.6 x 29.6 m, 36.4 m white Luna marble pyramidal tomb embedded in the Aurelian Wall with frescoed burial vault",
    rooms: [["chapel", "Frescoed Burial Chamber"]],
    fixtures: aventineCivicFixtures("pyramid"),
  }),
  "rome/arco-san-lazzaro": makeAventineLandmark({
    draw: (m, map, b) => drawAventineArch(m, map, b, "san-lazzaro"), top: ARCH_TOP, eave: 7, noDoor: true,
    what: "Arco di San Lazzaro: brick-and-tufa street archway spanning the Via Ostiensis entry to the Emporium warehouse quarter",
    rooms: [["reception", "Emporium Vaulted Arch"]],
  }),
  "rome/insula-emporii": makeAventineLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: true, portico: true, leanUpper: true }),
    top: m2u(18.5), eave: 14, storeys: 4,
    what: "Insula Emporii: four-storey Regio XIII brick commercial tenement on Via Ostiensis with street tabernae, wine counter and upper cenacula flats",
    rooms: [["shop-floor", "Taberna"], ["reception", "Brick Stairwell"], ["storage", "Amphora Loft"]],
    fixtures: aventineInsulaFixtures(4),
  }),

  // --- Regio XIII: Greater Aventine Temples, Baths, Mithraeum & Senatorial Domus ---
  "rome/temple-diana-aventina": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "diana"), top: DIANA_TOP, eave: 12, hallFrac: 0.7, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Diana Aventina (FUR fr. 22): dipteral octastyle marble federal sanctuary with Ephesian wooden xoanon and bronze Lex Icilia stele",
    rooms: [["chapel", "Cella of Diana Aventina"], ["chapel", "Dipteral Marble Pronaos"]],
    fixtures: dianaFixtures,
  }),
  "rome/temple-minerva-aventina": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "minerva"), top: TEMPLE_AV_TOP, eave: 10, noDoor: true, finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Minerva Aventina (FUR fr. 22): marble sanctuary of the writers' and actors' guild beside Diana Aventina",
    rooms: [["chapel", "Cella of Minerva Aventina"]],
    fixtures: aventineTempleFixtures("standard"),
  }),
  "rome/temple-juno-regina-aventine": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "juno"), top: TEMPLE_AV_TOP, eave: 10, noDoor: true, finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Juno Regina Aventina: Camillus's 392 BC Aventine brow sanctuary housing the gilded wooden xoanon brought from Veii",
    rooms: [["chapel", "Cella of Juno Regina"]],
    fixtures: aventineTempleFixtures("standard"),
  }),
  "rome/temple-ceres-aventine": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "ceres"), top: TEMPLE_AV_TOP, eave: 11, hallFrac: 0.7, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel",
    finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Ceres, Liber and Libera: triple-cella Aventine plebeian archive sanctuary housing Rome's oldest cast-bronze triad",
    rooms: [["chapel", "Triple Cellae of the Aventine Triad"], ["archive", "Plebeian Aediles Archive"]],
    fixtures: aventineTempleFixtures("ceres"),
  }),
  "rome/temple-mercury-aventine": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "mercury"), top: TEMPLE_AV_TOP, eave: 10, noDoor: true, finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Mercury: merchants' guild temple on the Aventine slope overlooking the Circus Maximus",
    rooms: [["chapel", "Cella of Mercury"]],
    fixtures: aventineTempleFixtures("standard"),
  }),
  "rome/dolocenum": makeAventineLandmark({
    draw: (m, map, b) => drawAventineTemple(m, map, b, "dolocenum"), top: DOLOCENUM_TOP, eave: 7, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Dolocenum (excavated 1935): brick Aventine sanctuary of Jupiter Optimus Maximus Dolichenus on a bull and Juno Dolichena with triple cult shrines",
    rooms: [["chapel", "Triple Shrine of Jupiter Dolichenus"], ["chapel", "Sacrificial Forecourt"]],
    fixtures: aventineTempleFixtures("dolocenum"),
  }),
  "rome/mithraeum-santa-prisca": makeAventineLandmark({
    draw: drawAventineMithraeum, top: MITHRAEUM_TOP, eave: 6, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Mithraeum beneath Santa Prisca: excavated vaulted cult nave with painted initiatory processions, banquet podia and stucco tauroctony niche",
    rooms: [["chapel", "Santa Prisca Mithraeum Nave"], ["chapel", "Mithraic Cryptoporticus"]],
    fixtures: mithraeumFixtures(false),
  }),
  "rome/baths-of-decius": makeAventineLandmark({
    draw: (m, map, b) => drawAventineBaths(m, map, b, "decius"), top: DECIUS_TOP, eave: 11, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "bath",
    what: "Thermae Decianae (Baths of Decius, AD 252): aristocratic Aventine imperial baths with cross-vaulted frigidarium and circular domed caldarium",
    rooms: [["bath", "Decian Frigidarium"], ["bath", "Domed Caldarium"]],
  }),
  "rome/baths-of-sura": makeAventineLandmark({
    draw: (m, map, b) => drawAventineBaths(m, map, b, "sura"), top: SURA_TOP, eave: 11, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "bath",
    what: "Thermae Suranae (Baths of Licinius Sura, FUR fr. 21): Trajanic imperial bath complex on the Aventine brow facing the Circus Maximus",
    rooms: [["bath", "Suranae Bath Hall"], ["meeting", "Porticoed Palaestra"]],
  }),
  "rome/privata-traiani": makeAventineLandmark({
    draw: (m, map, b) => drawAventineDomus(m, map, b, false), top: DOMUS_AV_TOP, eave: 9,
    what: "Privata Traiani: private imperial Aventine residence of Trajan and Hadrian with polychrome mosaic rooms and peristyle garden",
    rooms: [["living", "Atrium"], ["living", "Tablinum"], ["living", "Triclinium"]],
    fixtures: aventineCivicFixtures("domus-cilonis"),
  }),
  "rome/domus-aventino": makeAventineLandmark({
    draw: (m, map, b) => drawAventineDomus(m, map, b, false), top: DOMUS_AV_TOP, eave: 9,
    what: "Domus Aventino: excavated multi-phase aristocratic courtyard domus with Hadrianic-Severan black-and-white geometric mosaics",
    rooms: [["living", "Atrium"], ["living", "Tablinum"], ["living", "Triclinium"]],
    fixtures: aventineCivicFixtures("domus-cilonis"),
  }),
  "rome/casa-bellezza": makeAventineLandmark({
    draw: (m, map, b) => drawAventineDomus(m, map, b, false), top: DOMUS_AV_TOP, eave: 8,
    what: "Casa Bellezza: excavated Aventine aristocratic townhouse preserving painted vaults and geometric black-and-white mosaic pavements",
    rooms: [["living", "Painted Vault Triclinium"], ["bedroom", "Aventine Cubiculum"]],
  }),
  "rome/porta-trigemina": makeAventineLandmark({
    draw: (m, map, b) => drawAventineArch(m, map, b, "trigemina"), top: ARCH_TOP, eave: 8, noDoor: true,
    what: "Porta Trigemina: triple-arched Republican Servian travertine gate linking the Forum Boarium to Via Ostiensis and the Emporium",
    rooms: [["reception", "Triple Via Ostiensis Archways"]],
  }),

  // --- Southern Aurelian Wall Gates (AD 275-320 pre-Honorian phase, clamped attic gallery windows) ---
  "rome/porta-ostiensis": makeAventineLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 2, heightM: 10.8, towerRadiusM: 3.8, outwardSign: 1, clampGallery: true }),
    top: m2u(15.2), eave: 8, hallFrac: 0.64, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Ostiensis (AD 320 pre-Honorian phase): twin-arch Aurelian Wall highway gate beside the Pyramid of Cestius guarding Via Ostiensis",
    rooms: [["reception", "Twin Via Ostiensis Carriageway"]],
    fixtures: aventineGateFixtures,
  }),
  "rome/porta-ardeatina": makeAventineLandmark({
    draw: (m, map, b) => drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches: 1, heightM: 10.2, towerRadiusM: 3.5, outwardSign: 1, clampGallery: true }),
    top: m2u(14.5), eave: 8, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Ardeatina (AD 320 pre-1538 phase): travertine-faced Aurelian Wall gate spanning Via Ardeatina before the 1538 Sangallo bastion",
    rooms: [["reception", "Via Ardeatina Gate Vault"]],
    fixtures: aventineGateFixtures,
  }),
};
