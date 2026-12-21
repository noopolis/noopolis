// AD 320 Caelian, Lateran and Porta Capena (Regiones I and II) bespoke landmark registry: wires every Caelian site to its
// AD 320 exterior and its cutaway interior, reusing the Rome kits for gates, baths, domus and castra and the Aventine
// plan wrapper for the interior program. Shared by city.json ids (rome/<id>); the wall and the arcades reuse the base builders.
import { drawAncientCityGate } from "./ancient-fortification-kit.ts";
import { drawAncientInsula } from "./ancient-insula-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import { aventineCivicFixtures, aventineGateFixtures } from "./rome-aventine-interiors.ts";
import { makeAventineLandmark } from "./rome-aventine-landmark-builders.ts";
import { CASTRA_IV_TOP, DOMUS_AV_TOP, drawAventineBaths, drawAventineDomus, drawCastraVigilumIV, drawVignaGuidiRuin, SURA_TOP } from "./rome-aventine-monuments.ts";
import { ARCH_TOP, drawAventineArch } from "./rome-aventine-port.ts";
import {
  BAPTISTERY_TOP, CASTRA_NOVA_TOP, drawCastraNovaRuin, drawLateranBaptistery, drawLateranBasilica, drawLateranWorks, LATERAN_TOP, WORKS_TOP,
} from "./rome-caelian-lateran.ts";
import {
  CAELIAN_ARCH_TOP, CASTRA_COURT_TOP, CLAUDIUM_TOP, drawCaelianArch, drawCaelianCastra, drawCaelianTomb, drawClaudium, drawHilariana, drawHonosVirtus,
  drawMacellum, HILARIANA_TOP, HONOS_TOP, HYLAS_TOP, MACELLUM_TOP, SCIPIOS_TOP,
} from "./rome-caelian-monuments.ts";
import {
  baptisteryFixtures, claudiumFixtures, honosVirtusFixtures, hilarianaFixtures, lateranFixtures, macellumFixtures, tombFixtures,
} from "./rome-caelian-interiors.ts";
import {
  bathSuiteFixtures, caputAfricaeFixtures, caseRomaneFixtures, castraNovaFixtures, castraPeregrinaFixtures, lateranWorksFixtures, vigilesFixtures,
} from "./rome-caelian-workshops.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;
/** +1 when the gate's cross axis points away from the city centre (the Aurelian Wall's outside), else -1. */
const outward = (b: MapBuilding): 1 | -1 => {
  const f = landmarkFrame(b.rings[0] ?? []);
  return f.v[0] * f.cx + f.v[1] * f.cz >= 0 ? 1 : -1;
};
const gate = (arches: 1 | 2, heightM: number, towerM: number) => (m: Parameters<typeof drawAncientCityGate>[0], map: Parameters<typeof drawAncientCityGate>[1], b: MapBuilding): number =>
  drawAncientCityGate(m, map, b, ROME_BRICK_LOOK, { arches, heightM, towerRadiusM: towerM, outwardSign: outward(b), clampGallery: true });

/** The AD 320 Caelian, Lateran and Porta Capena landmark builders keyed by city.json id (rome/<id>). */
export const romeCaelianLandmarks: Readonly<Record<string, MapLandmark>> = {
  // --- Regio II: the Caelian, Claudium, Macellum, castra and the Lateran ---
  "rome/claudium": makeAventineLandmark({
    draw: drawClaudium, top: CLAUDIUM_TOP, eave: 12, hallFrac: 0.8, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_MARBLE_LOOK.finish,
    what: "Claudium: the 180 x 200 m terrace of the temple of Divus Claudius on the Caelian, arcaded substructures, a Corinthian portico round a garden and the colossal enthroned emperor (Suetonius, Vespasian 9)",
    rooms: [["chapel", "Cella of Divus Claudius"], ["reception", "Terrace Portico and Garden"]], fixtures: claudiumFixtures,
  }),
  "rome/macellum-magnum": makeAventineLandmark({
    draw: drawMacellum, top: MACELLUM_TOP, eave: 9, hallFrac: 0.8, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "shop-floor",
    what: "Macellum Magnum (Nero, AD 59, on the Caelian): a walled colonnaded market court with a tholos, fish pond and rings of shops for fish, fruit and wine",
    rooms: [["shop-floor", "Fish and Fruit Stalls"], ["reception", "Colonnaded Market Court"]], fixtures: macellumFixtures,
  }),
  "rome/case-romane-celio": makeAventineLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 3, flatRoof: false, portico: true, leanUpper: true }),
    top: m2u(15.5), eave: 12, storeys: 3, hallFrac: 0.5,
    what: "Case Romane del Celio: a three-storey brick insula of tabernae over an older domus, with a bakery and a tavern counter on the Clivus Scauri",
    rooms: [["shop-floor", "Pistrinum Bakery"], ["shop-floor", "Taberna"], ["reception", "Brick Stairwell"]], fixtures: caseRomaneFixtures,
  }),
  "rome/castra-peregrina": makeAventineLandmark({
    draw: (m, map, b) => drawCaelianCastra(m, map, b, "peregrina"), top: CASTRA_COURT_TOP, eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    what: "Castra Peregrina: the barracks of the soldiers from the provinces on the Caelian, two storeys of contubernia round a drill yard, an armoury, a forge and the shrine of Jupiter Redux",
    rooms: [["works", "Barrack Contubernia"], ["chapel", "Shrine of Jupiter Redux"], ["works", "Armoury and Forge"]], fixtures: castraPeregrinaFixtures,
  }),
  "rome/statio-vigilum-v": makeAventineLandmark({
    draw: drawCastraVigilumIV, top: CASTRA_IV_TOP, eave: 9, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    what: "Statio of Cohort V of the Vigiles (Caelimontium and Esquiline): the fire-watch barracks with its pump yard, siphons and the lararium of the Genius",
    rooms: [["works", "Cohort V Watch Yard"], ["chapel", "Vigiles Lararium"]], fixtures: vigilesFixtures,
  }),
  "rome/basilica-hilariana": makeAventineLandmark({
    draw: drawHilariana, top: HILARIANA_TOP, eave: 9, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Basilica Hilariana: the hall of the Great Mother's priests on the Caelian, a brick hall with a tetrastyle porch, Cybele on her lion throne and the tympana of Attis",
    rooms: [["chapel", "Hall of the Great Mother"], ["chapel", "Priests' Vestibule"]], fixtures: hilarianaFixtures,
  }),
  "rome/arcus-dolabellae": makeAventineLandmark({
    draw: (m, map, b) => drawCaelianArch(m, map, b, "dolabella"), top: CAELIAN_ARCH_TOP, eave: 7, noDoor: true,
    what: "Fornix Dolabellae et Silani (AD 10): the single travertine arch over the ridge road of the Caelian, later carrying a branch of the Aqua Claudia (the Arcus Caelemontani)",
    rooms: [["reception", "Travertine Arch of Dolabella and Silanus"]],
  }),
  "rome/caput-africae": makeAventineLandmark({
    draw: (m, map, b) => drawCaelianCastra(m, map, b, "caput"), top: CASTRA_COURT_TOP, eave: 9, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "storage",
    what: "Caput Africae: an imperial depot on the Caelian known by name (Regionary catalogue); its form is a guess, a courtyard of stores and workshops",
    rooms: [["storage", "Household Stores"], ["works", "Court Workshops"]], fixtures: caputAfricaeFixtures,
  }),
  "rome/lateran-basilica": makeAventineLandmark({
    draw: drawLateranBasilica, top: LATERAN_TOP, eave: 20, hallFrac: 0.8, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_BRICK_LOOK.finish,
    what: "Basilica Constantiniana (Lateran), AD 320: the five-aisled brick basilica in its last building season, apse and nave walls up, the west half roofed, the east end in trusses and scaffold, the altar and cathedra",
    rooms: [["chapel", "Nave of the Basilica Constantiniana"], ["chapel", "Apse and Cathedra"]], fixtures: lateranFixtures,
  }),
  "rome/lateran-baptistery": makeAventineLandmark({
    draw: drawLateranBaptistery, top: BAPTISTERY_TOP, eave: 9, hallFrac: 0.8, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_BRICK_LOOK.finish,
    what: "Lateran Baptistery (AD 320): a round brick drum under a timber cone, eight porphyry columns round the sunk font (the lamb and stags of the Liber Pontificalis are later gifts and are not drawn)",
    rooms: [["chapel", "Font and Porphyry Columns"]], fixtures: baptisteryFixtures,
  }),
  "rome/lateran-works": makeAventineLandmark({
    draw: drawLateranWorks, top: WORKS_TOP, eave: 8, hallFrac: 0.8, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "works",
    what: "Lateran building yard AD 320: lime kilns, brick and timber stacks, column drums, a crane and the sheds of the stonecutters, carpenters and smiths building the basilica",
    rooms: [["works", "Stonecutters' Shed"], ["works", "Carpenters' Shed"], ["works", "Lime Kilns and Smithy"]], fixtures: lateranWorksFixtures,
  }),
  "rome/castra-nova-ruin": makeAventineLandmark({
    draw: drawCastraNovaRuin, top: CASTRA_NOVA_TOP, eave: 2, noDoor: true,
    what: "Castra Nova Equitum Singularium AD 320: the barracks of Maxentius' horse guard pulled down by Constantine after AD 312, the walls cut to their first courses",
    rooms: [["reception", "Robbed Barrack Foundations"]], fixtures: castraNovaFixtures,
  }),
  "rome/domus-faustae": makeAventineLandmark({
    draw: (m, map, b) => drawAventineDomus(m, map, b, true), top: DOMUS_AV_TOP, eave: 9, hallFrac: 0.68, openFloors: [0], noHallCheck: true, finish: ROME_MARBLE_LOOK.finish,
    what: "Domus Faustae: the Lateran palace of Constantine's wife Fausta, on the site of the Laterani domus, a courtyard house with a basilical hall of audience",
    rooms: [["living", "Atrium"], ["living", "Triclinium"], ["meeting", "Hall of Audience"]], fixtures: aventineCivicFixtures("domus-cilonis"),
  }),
  "rome/amba-aradam-barracks": makeAventineLandmark({
    draw: drawVignaGuidiRuin, top: m2u(1.4), eave: 2, noDoor: true,
    what: "Hadrianic barracks at Amba Aradam (excavated for Metro C 2010 to 2015): partly dismantled for the Aurelian Wall AD 271 to 275, the surviving cells cut down to about 3 m, black-and-white mosaic floors; not the Lateran Castra Priora",
    rooms: [["reception", "Barrack Cells with Mosaic Floors"]],
  }),
  "rome/domus-symmachorum": makeAventineLandmark({
    draw: (m, map, b) => drawAventineDomus(m, map, b, false), top: DOMUS_AV_TOP, eave: 9,
    what: "Domus Symmachorum: a senatorial courtyard house on the Caelian known from the lead pipes of the family, a peristyle with a garden basin",
    rooms: [["living", "Atrium"], ["living", "Tablinum"], ["living", "Triclinium"]], fixtures: aventineCivicFixtures("domus-cilonis"),
  }),

  // --- Regio I: Porta Capena, the Via Appia and the gates of the Aurelian Wall on this side ---
  "rome/porta-capena": makeAventineLandmark({
    draw: (m, map, b) => drawAventineArch(m, map, b, "naevia"), top: ARCH_TOP, eave: 7, noDoor: true, finish: ROME_TUFF_LOOK.finish,
    what: "Porta Capena: the Servian Wall gate over the Via Appia, dripping with the water of the Aqua Appia (Juvenal 3.11), in AD 320 still a tufa arch",
    rooms: [["reception", "Via Appia Gate Arch"]],
  }),
  "rome/temple-honos-virtus": makeAventineLandmark({
    draw: drawHonosVirtus, top: HONOS_TOP, eave: 12, hallFrac: 0.7, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Honos and Virtus outside the Porta Capena: twin cellae on one podium, Honos and Virtus in bronze and the spoils of Syracuse (Livy 25.40)",
    rooms: [["chapel", "Cella of Honos"], ["chapel", "Cella of Virtus"]], fixtures: honosVirtusFixtures,
  }),
  "rome/thermae-severianae": makeAventineLandmark({
    draw: (m, map, b) => drawAventineBaths(m, map, b, "sura"), top: SURA_TOP, eave: 11, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "bath", finish: ROME_MARBLE_LOOK.finish,
    what: "Thermae Severianae: a bath suite named in the Regionary catalogue; the site is not known, so the plan is a guess on the Via Appia reach of Regio I",
    rooms: [["bath", "Frigidarium Pool"], ["bath", "Domed Caldarium"], ["meeting", "Palaestra"]], fixtures: bathSuiteFixtures,
  }),
  "rome/arch-drusus": makeAventineLandmark({
    draw: (m, map, b) => drawCaelianArch(m, map, b, "drusus"), top: CAELIAN_ARCH_TOP, eave: 7, noDoor: true,
    what: "Arch of Drusus: the travertine arch over the Via Appia carrying the branch of the Aqua Antoniniana to the baths of Caracalla (rebuilt on the Via Appia in Aurelian's wall)",
    rooms: [["reception", "Travertine Arch over the Via Appia"]],
  }),
  "rome/sepulcrum-scipionum": makeAventineLandmark({
    draw: (m, map, b) => drawCaelianTomb(m, map, b, "scipios"), top: SCIPIOS_TOP, eave: 5, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_TUFF_LOOK.finish,
    what: "Tomb of the Scipios (Via Appia): the rock-cut tufa hypogeum under a Doric facade, with the peperino sarcophagus of L. Cornelius Scipio Barbatus",
    rooms: [["chapel", "Tufa Burial Chamber"]], fixtures: tombFixtures("scipios"),
  }),
  "rome/columbarium-hylas": makeAventineLandmark({
    draw: (m, map, b) => drawCaelianTomb(m, map, b, "hylas"), top: HYLAS_TOP, eave: 4, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel",
    what: "Columbarium of Pomponius Hylas (Via Latina): a brick chamber with rows of urn niches and a painted vault, for the freed household of Pomponius",
    rooms: [["chapel", "Columbarium Niches"]], fixtures: tombFixtures("hylas"),
  }),
  "rome/porta-appia": makeAventineLandmark({
    draw: gate(2, 11.5, 4.2), top: m2u(16), eave: 8, hallFrac: 0.64, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Appia (AD 320, pre-Honorian): the twin-arch gate of the Aurelian Wall over the Via Appia between two semicircular brick towers",
    rooms: [["reception", "Twin Via Appia Carriageway"]], fixtures: aventineGateFixtures,
  }),
  "rome/porta-latina": makeAventineLandmark({
    draw: gate(1, 10.6, 3.6), top: m2u(14.6), eave: 8, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Latina (AD 320, pre-Honorian): the single-arch gate of the Aurelian Wall over the Via Latina, travertine jambs under a brick attic",
    rooms: [["reception", "Via Latina Gate Vault"]], fixtures: aventineGateFixtures,
  }),
  "rome/porta-metronia": makeAventineLandmark({
    draw: gate(1, 9.4, 3.2), top: m2u(13), eave: 7, hallFrac: 0.6, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Metronia (AD 320): the small single-arch gate of the Aurelian Wall for the Via Metronia, with the water of the Marrana passing under it",
    rooms: [["reception", "Single Brick Gate Vault"]], fixtures: aventineGateFixtures,
  }),
  "rome/porta-asinaria": makeAventineLandmark({
    draw: gate(2, 11.2, 4.0), top: m2u(15.6), eave: 8, hallFrac: 0.64, openFloors: [0], noHallCheck: true, noDoor: true,
    what: "Porta Asinaria (AD 320, pre-Honorian): the twin-arch gate of the Aurelian Wall for the Via Asinaria and the Via Tusculana, between two round brick towers",
    rooms: [["reception", "Twin Gate Carriageway"]], fixtures: aventineGateFixtures,
  }),
};
