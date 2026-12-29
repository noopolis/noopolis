// AD 320 Campus Martius bespoke landmark registry: wires all 58 Campus Martius monuments, temples, imperial baths,
// theatres, stadium, porticoes, arches, columns, mausolea, workshops, horrea and multi-storey flagship insulae
// to their exterior geometry builders and cutaway interior room programs.
import { orientedBox, type FloorFixtures, type InteriorFinish, type PlaceFrame } from "../../../shared/layout/index.ts";
import { drawAncientInsula } from "./ancient-insula-kit.ts";
import {
  drawChariotStables, drawFullonicaWorkshop, drawHorreaWarehouse, drawMarbleYard,
} from "./ancient-workshop-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import {
  BATHS_AGRIPPA_TOP, BATHS_NERO_TOP, CAMPUS_TEMPLE_TOP, drawBathsAgrippa, drawBathsNero,
  drawForumHolitoriumTemples, drawLargoArgentinaTempleA, drawLargoArgentinaTempleB,
  drawLargoArgentinaTempleC, drawLargoArgentinaTempleD, drawPorticusOctaviae, drawPorticusPhilippi,
  drawStagnumAgrippae, drawTempleApolloSosianus, drawTempleBellona, drawTempleJunoRegina,
  drawTempleJupiterStator, PORTICUS_OCTAVIAE_TOP, STAGNUM_TOP,
} from "./rome-campus-baths-temples.ts";
import {
  campusBasilicaFixtures, campusInsulaFixtures, campusThermaeFixtures,
  campusWorkshopFixtures, pantheonFixtures, saeptaBazaarFixtures,
} from "./rome-campus-interiors.ts";
import {
  ARA_PACIS_TOP, COLUMN_ANTONINUS_TOP, COLUMN_MARCUS_TOP, drawAraPacis, drawAthenaeum,
  drawColumnAntoninusPius, drawColumnMarcusAurelius, drawDivorum, drawHadrianeum,
  drawHorologiumAugusti, drawMausoleumAugusti, drawMausoleumHadriani, drawMonumentEnclosure,
  drawPonsNeronianusPiers, drawPorticusMinucia, drawPorticusSmall, drawTempleMatidia,
  drawTempleNymphs, HADRIANEUM_TOP, HOROLOGIUM_TOP, MAUSOLEUM_AUGUSTI_TOP,
  MAUSOLEUM_HADRIANI_TOP,
} from "./rome-campus-north.ts";
import {
  BASILICA_NEPTUNI_TOP, drawBasilicaNeptuni, drawIseumCampense, drawIseumObelisks,
  drawPantheon, drawPantheonForecourt, drawSaeptaJulia, drawTempleMinervaChalcidica, ISEUM_TOP, MINERVA_TOP,
  PANTHEON_FORECOURT_TOP, PANTHEON_TOP, SAEPTA_TOP,
} from "./rome-campus-pantheon.ts";
import {
  CRYPTA_BALBI_TOP, drawCryptaBalbi, drawCuriaPompei, drawDiribitorium, drawOdeumDomitiani,
  drawPorticusPompei, drawStadiumDomitiani, drawTheatreBalbi, drawTheatrePompei,
  ODEUM_DOMITIANI_TOP, PORTICUS_POMPEI_TOP, STADIUM_DOMITIANI_TOP, THEATRE_BALBI_TOP,
  THEATRE_POMPEI_TOP,
} from "./rome-campus-spectacle.ts";
import { arenaFixtures, templeFixtures } from "./rome-landmark-interiors.ts";
import { drawViaLataArch, VIA_LATA_ARCH_TOP } from "./rome-triumphal-arches.ts";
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

interface LandmarkSpec {
  draw: MapLandmark["draw"];
  top: number;
  what: string;
  rooms: readonly (readonly [string, string])[];
  spare?: readonly (readonly [string, string])[];
  storeys?: number;
  eave?: number;
  hallFrac?: number;
  openFloors?: readonly number[];
  noHallCheck?: boolean;
  ownRoomType?: string;
  finish?: InteriorFinish;
  fixtures?: (frame: PlaceFrame) => FloorFixtures[];
}

const GENERIC_OWN_ROOM = /^(Office|Records room|Grain store|Textile workshop|Workshop|Studio|Market hall|Bank hall|Temple hall|Bath hall) [0-9]+$/;

function makeLandmark(spec: LandmarkSpec): MapLandmark {
  const spareList = spec.spare ?? (spec.rooms.length ? spec.rooms : [["passage", "Portico Gallery"]]);
  const storeys = spec.storeys ?? 1;
  return {
    draw: spec.draw,
    top: spec.top,
    noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      const staffLabel = spec.rooms[0]?.[1] ?? "Attendants";
      const renamedOwn = own.flat().map((r) => ({
        ...r,
        ...(spec.ownRoomType && { type: spec.ownRoomType }),
        name: GENERIC_OWN_ROOM.test(r.name) ? staffLabel : r.name,
      }));
      const baseRooms = [...renamedOwn, ...spec.rooms.slice(renamedOwn.length ? 1 : 0).map(([t, n]) => room(t, n))];
      const floors: StreetRoom[][] = [baseRooms];
      for (let f = 1; f < storeys; f++) {
        floors.push([
          room("living", f === 1 ? "Triclinium" : `Cenaculum Flat ${f}`),
          room("bedroom", f === 1 ? "Master Cubiculum" : `Upper Cubiculum ${f}`),
          room("passage", `Floor ${f + 1} Corridor`),
        ]);
      }
      const baseFinish = spec.finish ?? ROME_MARBLE_LOOK.finish;
      const finish = spec.noHallCheck ? { ...baseFinish, hall: undefined } : baseFinish;
      return {
        floors,
        spare: cycle(spareList),
        storeys,
        fill: false,
        eave: spec.eave ?? 10,
        axis,
        hall: { width: Math.min(18, Math.max(Math.min(2, width * 0.44), width * (spec.hallFrac ?? 0.44))), through: b.centre },
        ...(spec.openFloors && { openFloors: spec.openFloors }),
        finish,
        what: spec.what,
        fixtures: spec.fixtures ?? (() => []),
      };
    },
  };
}

/** All 59 bespoke AD 320 Campus Martius landmarks keyed by city.json id (rome/<id>). */
export const romeCampusLandmarks: Readonly<Record<string, MapLandmark>> = {
  // --- Central Monumental Core ---
  "rome/pantheon": makeLandmark({
    draw: drawPantheon, top: PANTHEON_TOP, eave: 14, hallFrac: 0.72, openFloors: [0], noHallCheck: true, ownRoomType: "chapel",
    what: "Pantheon of Hadrian: 43.3 m coffered concrete dome, oculus, opus sectile rotunda and octastyle granite pronaos",
    rooms: [["chapel", "Rotunda of All Gods"]],
    fixtures: pantheonFixtures,
  }),
  "rome/pantheon-forecourt": makeLandmark({
    draw: drawPantheonForecourt, top: PANTHEON_FORECOURT_TOP, eave: 10, openFloors: [0],
    what: "Pantheon Forecourt: 110 x 60 m colonnaded marble piazza and north entrance arch facing Via Recta",
    rooms: [["passage", "West Granite Colonnade"], ["passage", "East Granite Colonnade"]],
  }),
  "rome/basilica-neptuni": makeLandmark({
    draw: drawBasilicaNeptuni, top: BASILICA_NEPTUNI_TOP, eave: 12, openFloors: [0], noHallCheck: true, ownRoomType: "tribunal",
    what: "Basilica of Neptune: three-bay groin-vaulted Hadrianic marble hall behind the Pantheon",
    rooms: [["tribunal", "Triple-Vaulted Nave of Neptune"]],
    fixtures: campusBasilicaFixtures,
  }),
  "rome/thermae-agrippae": makeLandmark({
    draw: drawBathsAgrippa, top: BATHS_AGRIPPA_TOP, eave: 11, finish: ROME_BRICK_LOOK.finish,
    what: "Baths of Agrippa: 25 m domed circular Arco della Ciambella hall, vaulted caldaria and Apoxyomenos forecourt",
    rooms: [["bath", "Arco della Ciambella Rotunda"], ["bath", "Frigidarium"], ["bath", "Tepidarium"], ["bath", "Caldarium"], ["reception", "Apoxyomenos Forecourt"]],
    fixtures: campusThermaeFixtures,
  }),
  "rome/stagnum-agrippae": makeLandmark({
    draw: drawStagnumAgrippae, top: STAGNUM_TOP, eave: 4,
    what: "Stagnum Agrippae: marble-rimmed ornamental reflecting pool and Euripus garden basin fed by Aqua Virgo",
    rooms: [["meeting", "Marble Pool Promenade"], ["passage", "Euripus Channel"]],
  }),
  "rome/thermae-alexandrinae": makeLandmark({
    draw: drawBathsNero, top: BATHS_NERO_TOP, eave: 12, finish: ROME_BRICK_LOOK.finish,
    what: "Baths of Nero and Severus Alexander (Thermae Alexandrinae): symmetrical imperial thermae with granite natatio",
    rooms: [["bath", "Granite Natatio"], ["bath", "Clerestory Frigidarium"], ["bath", "Tepidarium"], ["bath", "Domed Caldarium"], ["meeting", "East & West Palaestrae"]],
    fixtures: campusThermaeFixtures,
  }),
  "rome/saepta-julia": makeLandmark({
    draw: drawSaeptaJulia, top: SAEPTA_TOP, eave: 10,
    what: "Saepta Julia: Porticus Argonautarum and Porticus Meleagri luxury marble colonnade and artisan bazaar",
    rooms: [["shop-floor", "Porticus Argonautarum Stalls"], ["shop-floor", "Porticus Meleagri Bankers"], ["meeting", "Central Marble Esplanade"]],
    fixtures: saeptaBazaarFixtures,
  }),
  "rome/iseum-campense": makeLandmark({
    draw: drawIseumCampense, top: ISEUM_TOP, eave: 10,
    what: "Iseum and Serapeum Campense: Egyptian sanctuary of Isis and Serapis with dromos sphinxes, Nile and Tiber statues",
    rooms: [["chapel", "Temple of Isis"], ["meeting", "Dromos of Sphinxes"], ["chapel", "Serapeum Exedra"]],
    fixtures: templeFixtures,
  }),
  "rome/iseum-obelisks": makeLandmark({
    draw: drawIseumObelisks, top: m2u(11), eave: 5,
    what: "Obelisks of the Iseum: Ramses II red Aswan granite obelisk standing in the Isiac sanctuary court",
    rooms: [["passage", "Obelisk Pedestal Court"]],
  }),
  "rome/temple-minerva-chalcidica": makeLandmark({
    draw: drawTempleMinervaChalcidica, top: MINERVA_TOP, eave: 9,
    what: "Temple of Minerva Chalcidica: Domitianic round tholos sanctuary flanking the Saepta Julia",
    rooms: [["chapel", "Cella of Minerva Chalcidica"]],
    fixtures: templeFixtures,
  }),

  // --- Spectacle Core & Porticoes ---
  "rome/stadium-domitiani": makeLandmark({
    draw: drawStadiumDomitiani, top: STADIUM_DOMITIANI_TOP, eave: 12, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Stadium of Domitian (Piazza Navona): 275 m U-shaped travertine athletic stadium for the Capitoline Games",
    rooms: [["meeting", "Footrace Sand Track"], ["reception", "Travertine Arcade Gallery"], ["meeting", "North Sphendone Seating"]],
    fixtures: arenaFixtures,
  }),
  "rome/odeum-domitiani": makeLandmark({
    draw: drawOdeumDomitiani, top: ODEUM_DOMITIANI_TOP, eave: 11, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Odeum of Domitian: roofed semicircular concert and poetry hall with monolithic cipollino marble stage",
    rooms: [["meeting", "Acoustic Auditorium"], ["reception", "Cipollino Stage Portico"]],
    fixtures: arenaFixtures,
  }),
  "rome/theatre-pompei": makeLandmark({
    draw: drawTheatrePompei, top: THEATRE_POMPEI_TOP, eave: 13, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Theatre of Pompey: Rome's first stone theatre crowned by the marble Temple of Venus Victrix",
    rooms: [["meeting", "Marble Cavea & Orchestra"], ["chapel", "Temple of Venus Victrix"], ["reception", "Polychrome Scaenae Frons"]],
    fixtures: arenaFixtures,
  }),
  "rome/porticus-pompei": makeLandmark({
    draw: drawPorticusPompei, top: PORTICUS_POMPEI_TOP, eave: 10,
    what: "Porticus of Pompey (Hecatostylum): plane-tree garden quadriporticus lined with the 14 Conquered Nations",
    rooms: [["passage", "Hecatostylum Granite Colonnade"], ["meeting", "Plane-Tree Fountain Garden"]],
  }),
  "rome/curia-pompei": makeLandmark({
    draw: drawCuriaPompei, top: m2u(15), eave: 9,
    what: "Curia of Pompey: walled historical exedra behind the Porticus of Pompey",
    rooms: [["meeting", "Walled Exedra Chamber"]],
  }),
  "rome/diribitorium": makeLandmark({
    draw: drawDiribitorium, top: m2u(15), eave: 10,
    what: "Diribitorium: monumental unroofed vote-counting enclosure beside the Saepta Julia",
    rooms: [["meeting", "Open-Air Counting Court"]],
  }),
  "rome/porticus-boni-eventus": makeLandmark({
    draw: (m, map, b) => drawPorticusSmall(m, map, b, true), top: m2u(13), eave: 9,
    what: "Porticus of Bonus Eventus: colonnaded precinct and temple west of the Baths of Agrippa",
    rooms: [["chapel", "Shrine of Bonus Eventus"], ["passage", "West Portico"]],
    fixtures: templeFixtures,
  }),
  "rome/theatre-balbi": makeLandmark({
    draw: drawTheatreBalbi, top: THEATRE_BALBI_TOP, eave: 10, finish: ROME_TRAVERTINE_LOOK.finish,
    what: "Theatre of Balbus: Augustan stone theatre with alabaster and giallo antico stage columns",
    rooms: [["meeting", "Cavea Seating"], ["reception", "Alabaster Scaenae Frons"]],
    fixtures: arenaFixtures,
  }),
  "rome/crypta-balbi": makeLandmark({
    draw: drawCryptaBalbi, top: CRYPTA_BALBI_TOP, eave: 10, finish: ROME_BRICK_LOOK.finish,
    what: "Crypta Balbi: vaulted brick-and-travertine quadriporticus behind the Theatre of Balbus with eastern exedra",
    rooms: [["passage", "Vaulted Ambulatory"], ["meeting", "Eastern Marble Exedra"], ["shop-floor", "Portico Tabernae"]],
  }),

  // --- Sacred Area of Largo Argentina, Minucia, Divorum & Circus Flaminius ---
  "rome/argentina-temple-a": makeLandmark({ draw: drawLargoArgentinaTempleA, top: CAMPUS_TEMPLE_TOP, eave: 9, what: "Largo Argentina Temple A (Juturna): hexastyle Corinthian temple", rooms: [["chapel", "Cella of Juturna"]], fixtures: templeFixtures }),
  "rome/argentina-temple-b": makeLandmark({ draw: drawLargoArgentinaTempleB, top: CAMPUS_TEMPLE_TOP, eave: 9, what: "Largo Argentina Temple B (Fortuna Huiusce Diei): 18-column round tholos with colossal 8 m acrolithic Fortuna", rooms: [["chapel", "Tholos of Fortuna Huiusce Diei"]], fixtures: templeFixtures }),
  "rome/argentina-temple-c": makeLandmark({ draw: drawLargoArgentinaTempleC, top: CAMPUS_TEMPLE_TOP, eave: 9, what: "Largo Argentina Temple C (Feronia): Republican high tuff podium temple", rooms: [["chapel", "Cella of Feronia"]], fixtures: templeFixtures }),
  "rome/argentina-temple-d": makeLandmark({ draw: drawLargoArgentinaTempleD, top: CAMPUS_TEMPLE_TOP, eave: 9, what: "Largo Argentina Temple D (Lares Permarini): travertine hexastyle temple", rooms: [["chapel", "Cella of the Lares Permarini"]], fixtures: templeFixtures }),
  "rome/porticus-minucia": makeLandmark({ draw: drawPorticusMinucia, top: m2u(14), eave: 9, finish: ROME_TRAVERTINE_LOOK.finish, what: "Porticus Minucia Frumentaria: Rome's state grain-dole hall with 45 numbered ostia", rooms: [["office", "Prefect of the Annona Desk"], ["shop-floor", "45 Grain-Dole Ostia Counters"], ["archive", "Tesserae Frumentariae Registry"]], fixtures: saeptaBazaarFixtures }),
  "rome/temple-nymphs": makeLandmark({ draw: drawTempleNymphs, top: CAMPUS_TEMPLE_TOP, eave: 9, what: "Temple of the Nymphs: octastyle white marble temple inside Porticus Minucia", rooms: [["chapel", "Cella of the Nymphs"], ["archive", "Censors' Water Records"]], fixtures: templeFixtures }),
  "rome/divorum": makeLandmark({ draw: drawDivorum, top: m2u(15), eave: 10, what: "Divorum (Porticus Divorum): marble grove enclosing twin temples of Vespasian and Titus", rooms: [["chapel", "Temple of Divus Vespasianus"], ["chapel", "Temple of Divus Titus"], ["passage", "Sacred Grove Portico"]], fixtures: templeFixtures }),
  "rome/porticus-octaviae": makeLandmark({ draw: drawPorticusOctaviae, top: PORTICUS_OCTAVIAE_TOP, eave: 10, what: "Porticus Octaviae: double marble quadriporticus, Severan propylaeum, libraries and Turma Alexandri", rooms: [["reception", "Severan Pedimented Propylaeum"], ["archive", "Greek & Latin Libraries"], ["meeting", "Curia Octaviae"]], fixtures: campusBasilicaFixtures }),
  "rome/temple-jupiter-stator": makeLandmark({ draw: drawTempleJupiterStator, top: CAMPUS_TEMPLE_TOP, eave: 10, what: "Temple of Jupiter Stator: all-marble peripteral temple inside Porticus Octaviae", rooms: [["chapel", "Cella of Jupiter Stator"]], fixtures: templeFixtures }),
  "rome/temple-juno-regina": makeLandmark({ draw: drawTempleJunoRegina, top: CAMPUS_TEMPLE_TOP, eave: 10, what: "Temple of Juno Regina: marble companion sanctuary inside Porticus Octaviae", rooms: [["chapel", "Cella of Juno Regina"]], fixtures: templeFixtures }),
  "rome/porticus-philippi": makeLandmark({ draw: drawPorticusPhilippi, top: m2u(16), eave: 9, what: "Porticus Philippi & Temple of Hercules Musarum: porticoed court housing Hercules with his lyre", rooms: [["chapel", "Temple of Hercules Musarum"], ["passage", "Picture Gallery Portico"]], fixtures: templeFixtures }),
  "rome/temple-apollo-sosianus": makeLandmark({ draw: drawTempleApolloSosianus, top: m2u(23), eave: 10, what: "Temple of Apollo Sosianus: 14 m fluted Luna marble temple with Amazonomachy pediment", rooms: [["chapel", "Giallo Antico Cella of Apollo"]], fixtures: templeFixtures }),
  "rome/temple-bellona": makeLandmark({ draw: drawTempleBellona, top: m2u(22), eave: 10, what: "Temple of Bellona and Columna Bellica war-spear pillar beside the Circus Flaminius", rooms: [["chapel", "Cella of Bellona"], ["meeting", "Senate War-Declaration Porch"]], fixtures: templeFixtures }),
  "rome/forum-holitorium": makeLandmark({ draw: drawForumHolitoriumTemples, top: m2u(16), eave: 9, finish: ROME_TRAVERTINE_LOOK.finish, what: "Forum Holitorium Triple Temples: Republican sanctuaries of Janus, Juno Sospita and Spes", rooms: [["chapel", "Temple of Janus"], ["chapel", "Temple of Juno Sospita"], ["chapel", "Temple of Spes"]], fixtures: templeFixtures }),

  // --- Northern & Western Campus Martius ---
  "rome/hadrianeum": makeLandmark({ draw: drawHadrianeum, top: HADRIANEUM_TOP, eave: 11, what: "Hadrianeum (Temple of Divus Hadrianus): 15 m Proconnesian octastyle marble temple", rooms: [["chapel", "Cella of Divus Hadrianus"], ["passage", "Provinces Relief Portico"]], fixtures: templeFixtures }),
  "rome/temple-matidia": makeLandmark({ draw: drawTempleMatidia, top: m2u(20), eave: 10, what: "Temple of Diva Matidia and twin Basilicas of Matidia and Marciana", rooms: [["chapel", "Cella of Diva Matidia"], ["meeting", "Basilica Matidiae"]], fixtures: templeFixtures }),
  "rome/column-marcus-aurelius": makeLandmark({ draw: drawColumnMarcusAurelius, top: COLUMN_MARCUS_TOP, eave: 8, what: "Column of Marcus Aurelius: 29.6 m spiral-relief Luna marble column crowned by gilt-bronze emperor", rooms: [["passage", "Internal Spiral Staircase"]] }),
  "rome/column-antoninus-pius": makeLandmark({ draw: drawColumnAntoninusPius, top: COLUMN_ANTONINUS_TOP, eave: 7, what: "Column of Antoninus Pius: 14.75 m monolithic red Aswan granite shaft in Ustrinum court", rooms: [["passage", "Ustrinum Antoninorum Court"]] }),
  "rome/porticus-europae": makeLandmark({ draw: (m, map, b) => drawPorticusSmall(m, map, b, false), top: m2u(13), eave: 9, what: "Porticus Europae: boxwood-planted northern Campus Martius promenade portico", rooms: [["passage", "Boxwood Promenade"], ["meeting", "Europa Shrine"]] }),
  "rome/horologium-augusti": makeLandmark({ draw: drawHorologiumAugusti, top: HOROLOGIUM_TOP, eave: 6, what: "Horologium Augusti: 21.8 m red-granite obelisk gnomon and inlaid bronze meridian plaza", rooms: [["passage", "Bronze Meridian Pavement"]] }),
  "rome/ara-pacis": makeLandmark({ draw: drawAraPacis, top: ARA_PACIS_TOP, eave: 6, what: "Ara Pacis Augustae: carved Luna marble Altar of Augustan Peace in its flood-wall enclosure", rooms: [["chapel", "Altar of Augustan Peace"]] }),
  "rome/mausoleum-augusti": makeLandmark({ draw: drawMausoleumAugusti, top: MAUSOLEUM_AUGUSTI_TOP, eave: 12, what: "Mausoleum of Augustus: 87 m travertine drum, cypress tumulus, gilt-bronze Augustus and twin obelisks", rooms: [["chapel", "Julio-Claudian Burial Chamber"], ["passage", "Res Gestae Bronze Entry"]] }),
  "rome/ustrinum-augusti": makeLandmark({ draw: (m, map, b) => drawMonumentEnclosure(m, map, b, "ustrinum"), top: m2u(6), eave: 5, what: "Ustrinum Domus Augustae: travertine imperial funerary pyre enclosure", rooms: [["chapel", "Imperial Pyre Platform"]] }),
  "rome/mausoleum-hadriani": makeLandmark({ draw: drawMausoleumHadriani, top: MAUSOLEUM_HADRIANI_TOP, eave: 14, what: "Mausoleum of Hadrian: marble podium, 64 m drum and bronze quadriga across Pons Aelius", rooms: [["chapel", "Antonine Burial Hall"], ["passage", "Helical Ramp"]] }),
  "rome/stabula-factionum": makeLandmark({ draw: (m, map, b) => drawChariotStables(m, map, b, ROME_BRICK_LOOK), top: m2u(12), eave: 9, finish: ROME_BRICK_LOOK.finish, what: "Stabula Quattuor Factionum: four-colour chariot racing faction stables and tack yards", rooms: [["works", "Greens & Blues Stables"], ["works", "Reds & Whites Stables"], ["storage", "Chariot Shed & Tack Room"]], fixtures: campusWorkshopFixtures("stables") }),
  "rome/tomb-hirtius": makeLandmark({ draw: (m, map, b) => drawMonumentEnclosure(m, map, b, "tomb"), top: m2u(9), eave: 6, what: "Tomb of Consul Aulus Hirtius: travertine Republican monument on Via Recta", rooms: [["chapel", "Funerary Chamber"]] }),
  "rome/tarentum-altar": makeLandmark({ draw: (m, map, b) => drawMonumentEnclosure(m, map, b, "tarentum"), top: m2u(6), eave: 5, what: "Tarentum Altar: sacred riverside enclosure of Dis Pater and Proserpina", rooms: [["chapel", "Altar of Dis & Proserpina"]] }),
  "rome/pons-neronianus": makeLandmark({ draw: drawPonsNeronianusPiers, top: m2u(8), eave: 5, what: "Pons Neronianus Piers: ruined travertine bridge piers standing in the Tiber bend", rooms: [["passage", "Ruined River Piers"]] }),
  "rome/arcus-novus": makeLandmark({ draw: (m, map, b) => drawViaLataArch(m, map, b, false), top: VIA_LATA_ARCH_TOP, eave: 10, what: "Arcus Novus of Diocletian (AD 293): marble triumphal arch spanning Via Lata", rooms: [["passage", "Via Lata Triumphal Bay"]] }),
  "rome/arch-claudius": makeLandmark({ draw: (m, map, b) => drawViaLataArch(m, map, b, true), top: VIA_LATA_ARCH_TOP, eave: 10, what: "Arch of Claudius: travertine and marble arch carrying the Aqua Virgo over Via Lata", rooms: [["passage", "Aqua Virgo Aqueduct Arch"]] }),
  "rome/athenaeum-hadriani": makeLandmark({ draw: drawAthenaeum, top: m2u(19), eave: 11, finish: ROME_BRICK_LOOK.finish, what: "Athenaeum of Hadrian: three vaulted brick-and-marble imperial auditorium halls", rooms: [["meeting", "Central Rhetoric Auditorium"], ["meeting", "North Lecture Hall"], ["meeting", "South Poetry Hall"]], fixtures: campusBasilicaFixtures }),
  "rome/tomb-bibulus": makeLandmark({ draw: (m, map, b) => drawMonumentEnclosure(m, map, b, "tomb"), top: m2u(9.5), eave: 6, what: "Tomb of Gaius Publicius Bibulus: travertine and peperino Republican monument", rooms: [["chapel", "Sepulcrum Bibuli"]] }),

  // --- Workshops, Commercial Horrea & Flagship Multi-Storey Insulae ---
  "rome/marble-yards-tor-di-nona": makeLandmark({
    draw: (m, map, b) => drawMarbleYard(m, map, b, ROME_BRICK_LOOK), top: m2u(11), eave: 8, hallFrac: 0.68, openFloors: [0], noHallCheck: true, ownRoomType: "works",
    finish: ROME_BRICK_LOOK.finish,
    what: "Tor di Nona Imperial Marble Yards: Tiber quay, treadwheel crane and polychrome marble blocks",
    rooms: [["works", "Treadwheel Crane Quay"], ["works", "Marmorarii Carving Shed"]],
    fixtures: campusWorkshopFixtures("marble-yard"),
  }),
  "rome/fullonica-teatro-marcello": makeLandmark({ draw: (m, map, b) => drawFullonicaWorkshop(m, map, b, ROME_BRICK_LOOK), top: m2u(9), eave: 7, finish: ROME_BRICK_LOOK.finish, what: "Fullonica Teatro di Marcello: brick wool-finishing fullery with rinsing vats, treading stalls and screw press", rooms: [["shop-floor", "Street Reception Counter"], ["works", "Rinsing Courtyard"], ["works", "Treading Stalls & Screw Press"]], fixtures: campusWorkshopFixtures("fullonica") }),
  "rome/horrea-san-paolo": makeLandmark({ draw: (m, map, b) => drawHorreaWarehouse(m, map, b, ROME_BRICK_LOOK, true), top: m2u(17.5), eave: 10, storeys: 3, finish: ROME_BRICK_LOOK.finish, what: "Horrea San Paolo alla Regola: three-storey vaulted brick riverside granary with suspensurae floors", rooms: [["storage", "Vaulted Grain Bays"], ["office", "Horrearius Weighmaster"], ["passage", "Tiber Cart Court"]], fixtures: campusWorkshopFixtures("horrea") }),
  "rome/horrea-santa-maria": makeLandmark({ draw: (m, map, b) => drawHorreaWarehouse(m, map, b, ROME_BRICK_LOOK, false), top: m2u(14), eave: 9, storeys: 2, finish: ROME_BRICK_LOOK.finish, what: "Horrea Santa Maria in Via Lata: vaulted brick commercial depot serving Via Lata and Saepta shops", rooms: [["storage", "Amphora & Oil Vaults"], ["shop-floor", "Via Lata Portico Stalls"]], fixtures: campusWorkshopFixtures("horrea") }),
  "rome/insula-aracoeli": makeLandmark({ draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 5, flatRoof: true, portico: true }), top: m2u(20), eave: 16, storeys: 5, finish: ROME_BRICK_LOOK.finish, what: "Insula dell'Ara Coeli: five-storey brick tenement with open street tabernae, piano nobile and cenacula", rooms: [["shop-floor", "Taberna"], ["passage", "Brick Stairwell"], ["storage", "Pergula Mezzanine"]], fixtures: campusInsulaFixtures(5) }),
  "rome/insula-giulio-romano": makeLandmark({ draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 5, flatRoof: false, portico: true }), top: m2u(19.5), eave: 15, storeys: 5, finish: ROME_BRICK_LOOK.finish, what: "Insula Via Giulio Romano: five-storey commercial-residential brick tenement beside Capitoline slope", rooms: [["shop-floor", "Taberna"], ["passage", "Entrance Fauces"], ["storage", "Mezzanine Loft"]], fixtures: campusInsulaFixtures(5) }),
  "rome/insula-via-lata": makeLandmark({ draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: false, portico: true, courtyard: true }), top: m2u(18), eave: 14, storeys: 4, finish: ROME_BRICK_LOOK.finish, what: "Via Lata Courtyard Insula: four-storey brick apartment block built around an internal cistern lightwell", rooms: [["shop-floor", "Taberna"], ["passage", "Cistern Lightwell Court"], ["living", "Steward's Suite"]], fixtures: campusInsulaFixtures(4) }),
  "rome/vicus-caprarius": makeLandmark({ draw: (m, map, b) => drawAncientInsula(m, map, b, ROME_BRICK_LOOK, { storeys: 4, flatRoof: false, portico: false }), top: m2u(17), eave: 13, storeys: 4, finish: ROME_BRICK_LOOK.finish, what: "Vicus Caprarius Insula: brick apartment block and aristocratic domus over an Aqua Virgo water cistern", rooms: [["storage", "Aqua Virgo Brick Cistern"], ["shop-floor", "Taberna"], ["living", "Opus Sectile Reception Hall"]], fixtures: campusInsulaFixtures(4) }),
};
