// AD 320 Esquiline Part A (Colosseum valley, Velia, Oppian and Subura) bespoke landmark registry: wires all 16
// new/replaced Esquiline Part A landmarks to their AD 320 exteriors and cutaway interiors, reusing the Rome kits.
import { drawAncientInsula } from "./ancient-insula-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { makeAventineLandmark } from "./rome-aventine-landmark-builders.ts";
import {
  drawHorreaPiperataria, drawLudusMagnus, drawLudusMinor,
  drawMetaSudans, drawMonetaCaesaris, drawPorticusLiviae, drawRotundaRomulus, drawSetteSale, drawTempleTellus,
  drawTemplumPacis, drawThermaeTiti, HORREA_PIPERATARIA_TOP, LUDUS_MAGNUS_TOP, LUDUS_MINOR_TOP, META_SUDANS_TOP,
  MONETA_TOP, PORTICUS_LIVIAE_TOP, ROTUNDA_ROMULUS_TOP, SETTE_SALE_TOP, TEMPLE_TELLUS_TOP, TEMPLUM_PACIS_TOP,
  THERMAE_TITI_TOP,
} from "./rome-esquiline-monuments.ts";
import { porticusLiviaeFixtures, rotundaRomulusFixtures, templeTellusFixtures, templumPacisFixtures } from "./rome-esquiline-interiors.ts";
import {
  fullonicaSuburaFixtures, horreaPiperatariaFixtures, insulaSuburanaFixtures, ludusMagnusFixtures, ludusMinorFixtures,
  monetaFixtures, pistrinumArgiletiFixtures, setteSaleFixtures, thermaeTitiFixtures,
} from "./rome-esquiline-workshops.ts";
import { ARCH_CONSTANTINE_TOP, drawArchOfConstantine } from "./rome-triumphal-arches.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const m2u = (metres: number): number => metres / M;

/** The 16 new/replaced AD 320 Esquiline Part A landmark builders keyed by city.json id (rome/<id>). */
export const romeEsquilineLandmarks: Readonly<Record<string, MapLandmark>> = {
  "rome/ludus-magnus": makeAventineLandmark({
    draw: drawLudusMagnus, top: LUDUS_MAGNUS_TOP, eave: 11, hallFrac: 0.76, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "works", finish: ROME_BRICK_LOOK.finish,
    what: "Ludus Magnus (Domitianic/Trajanic): the great gladiatorial training school east of the Colosseum, two storeys of brick contubernia around a Tuscan portico and miniature oval practice arena",
    rooms: [["works", "Practice Arena"], ["works", "Gladiator Barracks"], ["storage", "Armoury Tunnel"]], fixtures: ludusMagnusFixtures,
  }),
  "rome/ludus-matutinus": makeAventineLandmark({
    draw: drawLudusMinor, top: LUDUS_MINOR_TOP, eave: 9, hallFrac: 0.72, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "works", finish: ROME_BRICK_LOOK.finish,
    what: "Ludus Matutinus (Notitia Regio III, Severan FUR fr. 6): morning beast-fighter (venatio) training school south-east of the Colosseum",
    rooms: [["works", "Venatio Court"], ["works", "Trainer Cells"]], fixtures: ludusMinorFixtures("matutinus"),
  }),
  "rome/ludus-dacicus": makeAventineLandmark({
    draw: drawLudusMinor, top: LUDUS_MINOR_TOP, eave: 9, hallFrac: 0.72, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "works", finish: ROME_BRICK_LOOK.finish,
    what: "Ludus Dacicus (Notitia Regio III, Severan FUR fr. 6): Domitianic gladiatorial training school north-east of the Colosseum",
    rooms: [["works", "Drill Yard"], ["works", "Barrack Cells"]], fixtures: ludusMinorFixtures("dacicus"),
  }),
  "rome/thermae-titi": makeAventineLandmark({
    draw: drawThermaeTiti, top: THERMAE_TITI_TOP, eave: 12, hallFrac: 0.76, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "bath", finish: ROME_BRICK_LOOK.finish,
    what: "Thermae Titianae (Baths of Titus, AD 80): symmetrical Flavian imperial bath block on its Oppian terrace overlooking the Colosseum",
    rooms: [["bath", "Frigidarium"], ["bath", "Twin Caldaria"], ["reception", "Apodyterium"]], fixtures: thermaeTitiFixtures,
  }),
  "rome/sette-sale": makeAventineLandmark({
    draw: drawSetteSale, top: SETTE_SALE_TOP, eave: 10, hallFrac: 0.76, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "works", finish: ROME_BRICK_LOOK.finish,
    what: "Sette Sale (AD 104-109): two-storey nine-chamber brick concrete cistern on the Oppian holding 8 million litres for the Baths of Trajan",
    rooms: [["works", "Nine Vaulted Cistern Chambers"]], fixtures: setteSaleFixtures,
  }),
  "rome/porticus-liviae": makeAventineLandmark({
    draw: drawPorticusLiviae, top: PORTICUS_LIVIAE_TOP, eave: 10, hallFrac: 0.78, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_MARBLE_LOOK.finish,
    what: "Porticus Liviae (7 BC, Severan FUR fr. 10-11): double marble colonnaded promenade with vine pergolas and the central Shrine of Concordia",
    rooms: [["chapel", "Shrine of Concordia"], ["reception", "Double Marble Peristyle"]], fixtures: porticusLiviaeFixtures,
  }),
  "rome/moneta-caesaris": makeAventineLandmark({
    draw: drawMonetaCaesaris, top: MONETA_TOP, eave: 11, hallFrac: 0.74, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "works", finish: ROME_TUFF_LOOK.finish,
    what: "Moneta Caesaris (Imperial Mint under San Clemente, Notitia Regio III): rusticated peperino tuff courtyard mint with coin-striking officinae and adjacent vaulted Mithraeum",
    rooms: [["works", "Mint Officinae"], ["chapel", "San Clemente Mithraeum"]], fixtures: monetaFixtures,
  }),
  "rome/templum-pacis": makeAventineLandmark({
    draw: drawTemplumPacis, top: TEMPLUM_PACIS_TOP, eave: 12, hallFrac: 0.8, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_MARBLE_LOOK.finish,
    what: "Templum Pacis (Forum of Peace, AD 75, restored Severus): rose-granite porticoed garden with six water channels, axial Cult Hall of Pax, and the Severan Marble Plan wall",
    rooms: [["chapel", "Cult Hall of Pax"], ["archive", "Forma Urbis Hall"], ["reception", "Water-Channel Garden"]], fixtures: templumPacisFixtures,
  }),
  "rome/meta-sudans": makeAventineLandmark({
    draw: drawMetaSudans, top: META_SUDANS_TOP, eave: 6, noDoor: true, finish: ROME_MARBLE_LOOK.finish,
    what: "Meta Sudans (Flavian, restored by Constantine AD 315): 16 m circular marble basin and 17 m tall conical sweating fountain beside the Colosseum",
    rooms: [["reception", "Conical Fountain Basin"]],
  }),
  "rome/arch-constantine": makeAventineLandmark({
    draw: drawArchOfConstantine, top: ARCH_CONSTANTINE_TOP, eave: 12, noDoor: true, finish: ROME_MARBLE_LOOK.finish,
    what: "Arch of Constantine (dedicated AD 315): gleaming new triple-bay white marble triumphal arch with giallo antico columns, Hadrianic porphyry tondi and Trajanic Dacian captives",
    rooms: [["reception", "Triumphal Arch Passages"]],
  }),
  "rome/rotunda-divus-romulus": makeAventineLandmark({
    draw: drawRotundaRomulus, top: ROTUNDA_ROMULUS_TOP, eave: 11, hallFrac: 0.76, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_BRICK_LOOK.finish,
    what: "Rotunda of Divus Romulus (built AD 309 by Maxentius): domed circular brick temple on the Via Sacra with red porphyry columns and original bronze doors",
    rooms: [["chapel", "Domed Cella of Divus Romulus"]], fixtures: rotundaRomulusFixtures,
  }),
  "rome/horrea-piperataria": makeAventineLandmark({
    draw: drawHorreaPiperataria, top: HORREA_PIPERATARIA_TOP, eave: 9, hallFrac: 0.3, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "storage", finish: ROME_BRICK_LOOK.finish,
    what: "Horrea Piperataria (surviving AD 320 spice-trade wing south of Basilica Nova, Notitia Regio IV): vaulted brick tabernae storing pepper, cinnamon and eastern spices",
    rooms: [["storage", "Spice Vaults"], ["shop-floor", "Spice Merchants"]], fixtures: horreaPiperatariaFixtures,
  }),
  "rome/insula-suburana": makeAventineLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 5, flatRoof: false, portico: true, leanUpper: true }),
    top: m2u(19.5), eave: 14, storeys: 2, hallFrac: 0.68, openFloors: [0, 1], noHallCheck: true, ownRoomType: "shop-floor", finish: ROME_BRICK_LOOK.finish,
    what: "Insula Suburana (Subura, Clivus Suburanus): five-storey brick tenement with a ground-floor thermopolium and sandaliarius shoemaker shop below upper cenaculum flats",
    rooms: [["shop-floor", "Thermopolium and Shoemaker Shop"], ["living", "Upper Cenaculum Flats"]], fixtures: insulaSuburanaFixtures,
  }),
  "rome/temple-tellus": makeAventineLandmark({
    draw: drawTempleTellus, top: TEMPLE_TELLUS_TOP, eave: 11, hallFrac: 0.72, openFloors: [0], noHallCheck: true, noDoor: true, ownRoomType: "chapel", finish: ROME_MARBLE_LOOK.finish,
    what: "Temple of Tellus (Carinae, Notitia Regio IV): Corinthian marble podium temple housing the seated Earth goddess and the painted Map of Italy (Varro RR 1.2.1)",
    rooms: [["chapel", "Cella of Tellus"]], fixtures: templeTellusFixtures,
  }),
  "rome/fullonica-subura": makeAventineLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 3, flatRoof: false, portico: true, leanUpper: true }),
    top: m2u(13.5), eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "shop-floor", finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Fullonica Clivi Suburani (Subura): neighbourhood brick fullery with stepped rinsing vats, treading stalls and cloth drying rails",
    rooms: [["shop-floor", "Fulling Vats and Drying Court"]], fixtures: fullonicaSuburaFixtures,
  }),
  "rome/pistrinum-argileti": makeAventineLandmark({
    draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 3, flatRoof: false, portico: true, leanUpper: true }),
    top: m2u(13.5), eave: 10, hallFrac: 0.7, openFloors: [0], noHallCheck: true, ownRoomType: "shop-floor", finish: ROME_BRICK_LOOK.finish,
    what: "Pistrinum Argileti (Subura / Argiletum, Notitia Regio IV): brick commercial bakery with basalt rotary mills, kneading tables and domed bread oven",
    rooms: [["shop-floor", "Bakery Mills and Oven"]], fixtures: pistrinumArgiletiFixtures,
  }),
};
