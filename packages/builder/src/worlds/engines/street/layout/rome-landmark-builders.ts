// Imperial Rome's eighteen bespoke AD 320 landmark builders, pairing each exterior with its interior room program.
import { orientedBox } from "../../../shared/layout/index.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import {
  CIRCUS_TOP, COLOSSEUM_TOP, colosseumSeats, drawCircusMaximus, drawColosseum, drawTheatreMarcellus, THEATRE_MARCELLUS_TOP,
} from "./rome-landmark-arena.ts";
import {
  BASILICA_AEMILIA_TOP, BASILICA_JULIA_TOP, BASILICA_MAXENTIUS_TOP, CURIA_TOP, drawBasilicaAemilia,
  drawBasilicaJulia, drawBasilicaMaxentius, drawCuriaJulia, drawTabularium, TABULARIUM_TOP,
} from "./rome-landmark-forum.ts";
import {
  AQUEDUCT_TOP, BATHS_TRAJAN_TOP, COLOSSUS_TOP, drawArcusNeroniani, drawBathsOfTrajan, drawColossus, drawPalatinePalace,
  drawSeptizodium, PALATINE_TOP, SEPTIZODIUM_TOP,
} from "./rome-landmark-imperial.ts";
import { arenaFixtures, basilicaFixtures, curiaFixtures, templeFixtures, thermaeFixtures } from "./rome-landmark-interiors.ts";
import {
  BASILICA_ULPIA_TOP, drawBasilicaUlpia, drawTempleJupiter, drawTempleMarsUltor, drawTempleSaturn,
  drawTempleVenusRoma, TEMPLE_JUPITER_TOP, TEMPLE_MARS_TOP, TEMPLE_SATURN_TOP, TEMPLE_VENUS_ROMA_TOP,
} from "./rome-landmark-temples.ts";
import { romeCampusLandmarks } from "./rome-campus-landmark-builders.ts";
import { romeTranstiberimLandmarks } from "./rome-transtiberim-landmark-builders.ts";
import { romeAventineLandmarks } from "./rome-aventine-landmark-builders.ts";
import { romeCaelianLandmarks } from "./rome-caelian-landmark-builders.ts";
import { romeEsquilineBLandmarks } from "./rome-esquiline-b-landmark-builders.ts";
import { romeEsquilineLandmarks } from "./rome-esquiline-landmark-builders.ts";
import { romeQuirinalLandmarks } from "./rome-quirinal-landmark-builders.ts";
import {
  basilicaMaxentiusFixtures, colosseumEsquilineFixtures, templeVenusRomaFixtures, thermaeTraianiFixtures,
} from "./rome-esquiline-interiors.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom => room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

const COLOSSEUM: MapLandmark = {
  draw: drawColosseum, top: COLOSSEUM_TOP, noRoofName: true, seats: colosseumSeats,
  plan(map, b, own) {
    const { axis, width } = axisOf(b);
    if (map.districts?.includes("esquiline")) {
      return {
        floors: [
          renamed(own, { office: "Hypogeum Machinery", meeting: "Hypogeum Corridors", reception: "Porta Triumphalis" }),
          [room("meeting", "Imperial Pulvinar"), room("meeting", "Media Cavea"), room("passage", "Summa Cavea Porticus")],
        ],
        spare: cycle([["meeting", "Cavea Gallery"], ["passage", "Vaulted Ambulatory"], ["storage", "Hypogeum Machinery"]]),
        storeys: 2, fill: false, eave: 12, axis, hall: { width: Math.min(28, width * 0.72), through: b.centre },
        finish: ROME_TRAVERTINE_LOOK.finish, what: "Amphitheatrum Flavium (Colosseum), four-storey travertine amphitheatre with walkable cavea and hypogeum",
        fixtures: colosseumEsquilineFixtures, openFloors: [0, 1], noHallCheck: true, noDoor: true,
      };
    }
    return {
      floors: [renamed(own, { office: "Editor's Office", meeting: "Imperial Pulvinar", reception: "Porta Triumphalis" })],
      spare: cycle([["meeting", "Cavea Gallery"], ["passage", "Vaulted Ambulatory"], ["storage", "Hypogeum Machinery"],
        ["reception", "Vomitorium Entry"], ["meeting", "Equites Seating"]]),
      storeys: 1, fill: false, eave: 12, axis, hall: { width: Math.min(22, width * 0.45), through: b.centre },
      finish: ROME_TRAVERTINE_LOOK.finish, what: "Amphitheatrum Flavium (Colosseum), four-storey travertine amphitheatre",
      fixtures: arenaFixtures,
    };
  },
};

const CIRCUS_MAXIMUS: MapLandmark = {
  draw: drawCircusMaximus, top: CIRCUS_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Faction Stewards", meeting: "Imperial Pulvinar", reception: "Carceres Gates" })],
      spare: cycle([["storage", "Chariot Carceres"], ["meeting", "Spina Shrine"], ["shop-floor", "Arcade Tabernae"],
        ["passage", "Cavea Promenade"]]),
      storeys: 1, fill: false, eave: 9, axis, hall: { width: Math.min(24, width * 0.5), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Circus Maximus, grand chariot-racing stadium between the Palatine and Aventine",
      fixtures: arenaFixtures,
    };
  },
};

const CURIA_JULIA: MapLandmark = {
  draw: drawCuriaJulia, top: CURIA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[
        ...renamed(own, { office: "Senate Chamber", "spare-office": "Secretarium Senatus", meeting: "Consul's Tribune",
          reception: "Chalcidicum Portico", council: "Senate Chamber" }),
        room("archive", "Acta Senatus Rolls"),
      ]],
      spare: cycle([["archive", "Acta Senatus Rolls"], ["passage", "Chalcidicum Portico"], ["storage", "Curia Treasury"]]),
      storeys: 1, fill: false, eave: 9, axis, hall: { width: Math.min(8, width * 0.55), through: b.centre },
      finish: ROME_BRICK_LOOK.finish, what: "Curia Julia, Diocletianic brick hall of the Roman Senate",
      fixtures: curiaFixtures,
    };
  },
};

const BASILICA_JULIA: MapLandmark = {
  draw: drawBasilicaJulia, top: BASILICA_JULIA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[
        ...renamed(own, { office: "Centumviri Court", meeting: "Tribunal Hall", reception: "Forum Portico" }),
        room("passage", "North Aisle"), room("passage", "South Aisle"), room("tribunal", "Centumviri Tribunal"),
      ]],
      spare: cycle([["tribunal", "Court of the Centumviri"], ["archive", "Legal Tablets"], ["passage", "Marble Ambulatory"],
        ["shop-floor", "Scribes' Portico"]]),
      storeys: 1, fill: false, eave: 9, axis, hall: { width: Math.min(14, width * 0.46), through: b.centre },
      finish: ROME_TRAVERTINE_LOOK.finish, what: "Basilica Julia, imperial law courts lining the south side of the Forum Romanum",
      fixtures: basilicaFixtures,
    };
  },
};

const BASILICA_AEMILIA: MapLandmark = {
  draw: drawBasilicaAemilia, top: BASILICA_AEMILIA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[
        ...renamed(own, { office: "Argentaria Counter", meeting: "Polychrome Nave", reception: "Tabernae Novae Portico" }),
        room("passage", "North Aisle"), room("passage", "South Aisle"), room("shop-floor", "Tabernae Novae"),
      ]],
      spare: cycle([["shop-floor", "Tabernae Novae"], ["office", "Moneychangers' Desk"], ["passage", "Portico of Gaius & Lucius"]]),
      storeys: 1, fill: false, eave: 8.5, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Basilica Aemilia, marble basilica and moneychangers' portico on the Via Sacra",
      fixtures: basilicaFixtures,
    };
  },
};

const BASILICA_MAXENTIUS: MapLandmark = {
  draw: drawBasilicaMaxentius, top: BASILICA_MAXENTIUS_TOP, noRoofName: true,
  plan(map, b, own) {
    const { axis, width } = axisOf(b), eq = map.districts?.includes("esquiline");
    return {
      floors: [[
        ...renamed(own, { office: "Urban Prefect's Court", meeting: "Vaulted Great Hall", reception: "Constantinian Porch" }),
        room("passage", "North Vaulted Aisle"), room("passage", "South Vaulted Aisle"), room("tribunal", "West Apse of Constantine"),
      ]],
      spare: cycle([["tribunal", "West Apse of Constantine"], ["meeting", "North Vaulted Bay"], ["archive", "Prefectural Chancery"],
        ["passage", "Clerestory Nave"]]),
      storeys: 1, fill: false, eave: 14, axis, hall: { width: Math.min(eq ? 24 : 16, width * (eq ? 0.72 : 0.45)), through: b.centre },
      finish: ROME_BRICK_LOOK.finish, what: "Basilica of Maxentius and Constantine, colossal triple-vaulted imperial hall",
      fixtures: eq ? basilicaMaxentiusFixtures : basilicaFixtures, ...(eq && { openFloors: [0], noHallCheck: true, noDoor: true }),
    };
  },
};

const TABULARIUM: MapLandmark = {
  draw: drawTabularium, top: TABULARIUM_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [
        [room("storage", "Peperino Substructure Vault"), room("archive", "Bronze Law Tablets")],
        renamed(own, { office: "State Archive Desk", "spare-office": "Surveyors' Hall", reception: "Doric Arcade Gallery" }),
      ],
      spare: cycle([["archive", "Public Records Vault"], ["office", "Scribes' Gallery"], ["passage", "Capitoline Arcade"]]),
      storeys: 2, fill: false, eave: 10, axis, hall: { width: Math.min(10, width * 0.38), through: b.centre },
      finish: ROME_TUFF_LOOK.finish, what: "Tabularium, state records archive overlooking the Forum from the Capitoline",
      fixtures: basilicaFixtures,
    };
  },
};

const TEMPLE_SATURN: MapLandmark = {
  draw: drawTempleSaturn, top: TEMPLE_SATURN_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Aerarium Treasury", meeting: "Cella of Saturn", reception: "Ionic Pronaos" })],
      spare: cycle([["archive", "Aerarium Bullion Vault"], ["chapel", "Sanctuary of Saturn"], ["storage", "Treasury Chests"]]),
      storeys: 1, fill: false, eave: 8, axis, hall: { width: Math.min(8, width * 0.48), through: b.centre },
      finish: ROME_TRAVERTINE_LOOK.finish, what: "Temple of Saturn and Aerarium state treasury on the Clivus Capitolinus",
      fixtures: templeFixtures,
    };
  },
};

const TEMPLE_JUPITER: MapLandmark = {
  draw: drawTempleJupiter, top: TEMPLE_JUPITER_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Pontifical College", meeting: "Cella of Jupiter", reception: "Hexastyle Pronaos" })],
      spare: cycle([["chapel", "Cella of Juno"], ["chapel", "Cella of Minerva"], ["archive", "Sibylline Vault"]]),
      storeys: 1, fill: false, eave: 10, axis, hall: { width: Math.min(14, width * 0.45), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Temple of Jupiter Optimus Maximus, supreme temple on the Capitoline Hill",
      fixtures: templeFixtures,
    };
  },
};

const TEMPLE_MARS_ULTOR: MapLandmark = {
  draw: drawTempleMarsUltor, top: TEMPLE_MARS_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Temple Wardens", meeting: "Sanctuary of Mars Ultor", reception: "Octastyle Pronaos" })],
      spare: cycle([["chapel", "Apsidal Sanctuary"], ["storage", "Standards Vault"], ["passage", "Augustan Colonnade"]]),
      storeys: 1, fill: false, eave: 9.5, axis, hall: { width: Math.min(10, width * 0.46), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Temple of Mars Ultor and the Subura peperino firewall in the Forum of Augustus",
      fixtures: templeFixtures,
    };
  },
};

const TEMPLE_VENUS_ROMA: MapLandmark = {
  draw: drawTempleVenusRoma, top: TEMPLE_VENUS_ROMA_TOP, noRoofName: true,
  plan(map, b, own) {
    const { axis, width } = axisOf(b), eq = map.districts?.includes("esquiline");
    return {
      floors: [renamed(own, { office: "Sacristy of Roma", meeting: "Cella of Roma Aeterna", reception: "Velian Peristyle" })],
      spare: cycle([["chapel", "Cella of Venus Felix"], ["chapel", "Cella of Roma Aeterna"], ["passage", "Granite Colonnade"]]),
      storeys: 1, fill: false, eave: 10, axis, hall: { width: Math.min(eq ? 24 : 16, width * (eq ? 0.72 : 0.42)), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Temple of Venus and Roma, Rome's largest double-apsed temple on the Velia",
      fixtures: eq ? templeVenusRomaFixtures : templeFixtures, ...(eq && { openFloors: [0], noHallCheck: true, noDoor: true }),
    };
  },
};

const BASILICA_ULPIA: MapLandmark = {
  draw: drawBasilicaUlpia, top: BASILICA_ULPIA_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [[
        ...renamed(own, { office: "Praetor's Chancery", meeting: "Apse of Liberty", reception: "Trajanic Portico" }),
        room("passage", "North Aisle"), room("passage", "South Aisle"), room("archive", "Bibliotheca Ulpia"),
      ]],
      spare: cycle([["tribunal", "West Apse Court"], ["tribunal", "East Apse Court"], ["archive", "Bibliotheca Ulpia"],
        ["passage", "Five-Aisled Marble Nave"]]),
      storeys: 1, fill: false, eave: 11, axis, hall: { width: Math.min(16, width * 0.45), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Basilica Ulpia and Trajan's Column in the Forum of Trajan",
      fixtures: basilicaFixtures,
    };
  },
};

const PALATINE_PALACE: MapLandmark = {
  draw: drawPalatinePalace, top: PALATINE_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [
        renamed(own, { office: "Imperial Secretariat", meeting: "Aula Regia", reception: "Palatine Peristyle" }),
        [room("meeting", "Cenatio Iovis"), room("living", "Domus Augustana Suites"), room("passage", "Circus Loggia")],
      ],
      spare: cycle([["meeting", "Domus Flavia Basilica"], ["living", "Imperial Peristyle"], ["archive", "Palatine Library"],
        ["passage", "Stadium of Domitian Gallery"]]),
      storeys: 2, fill: false, eave: 11, axis, hall: { width: Math.min(18, width * 0.36), through: b.centre },
      finish: ROME_BRICK_LOOK.finish, what: "Domus Flavia, Domus Augustana and Stadium of Domitian on the Palatine Hill",
      fixtures: thermaeFixtures,
    };
  },
};

const BATHS_OF_TRAJAN: MapLandmark = {
  draw: drawBathsOfTrajan, top: BATHS_TRAJAN_TOP, noRoofName: true,
  plan(map, b, own) {
    const { axis, width } = axisOf(b), eq = map.districts?.includes("esquiline");
    return {
      floors: [[
        ...renamed(own, { office: "Balneator's Desk", meeting: "Frigidarium", reception: "Apodyterium" }),
        room("reception", "Apodyterium"),
        room("meeting", "Palaestra"),
        room("bath", "Natatio"),
        room("bath", "Frigidarium"),
        room("bath", "Tepidarium"),
        room("bath", "Caldarium"),
      ]],
      spare: cycle([["bath", "Caldarium"], ["bath", "Tepidarium"], ["bath", "Natatio"],
        ["meeting", "Palaestra"], ["archive", "Reading Exedra"]]),
      storeys: 1, fill: false, eave: 11, axis, hall: { width: Math.min(eq ? 26 : 18, width * (eq ? 0.72 : 0.42)), through: b.centre },
      finish: ROME_BRICK_LOOK.finish, what: "Thermae Traiani (Baths of Trajan), monumental imperial bath complex on the Oppian Hill",
      fixtures: eq ? thermaeTraianiFixtures : thermaeFixtures, ...(eq && { openFloors: [0], noHallCheck: true, noDoor: true }),
    };
  },
};

const THEATRE_MARCELLUS: MapLandmark = {
  draw: drawTheatreMarcellus, top: THEATRE_MARCELLUS_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Stage Master's Room", meeting: "Orchestra & Scaenae Frons", reception: "Travertine Arcade" })],
      spare: cycle([["meeting", "Cavea Seating"], ["passage", "Radial Ambulatory"], ["storage", "Props & Masks Store"]]),
      storeys: 1, fill: false, eave: 10, axis, hall: { width: Math.min(14, width * 0.44), through: b.centre },
      finish: ROME_TRAVERTINE_LOOK.finish, what: "Theatre of Marcellus, semicircular travertine theatre beside the Tiber",
      fixtures: arenaFixtures,
    };
  },
};

const ARCUS_NERONIANI: MapLandmark = {
  draw: drawArcusNeroniani, top: AQUEDUCT_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Aquarius Inspection Post", reception: "Castellum Aquae" })],
      spare: cycle([["passage", "Aqueduct Pier Gallery"], ["storage", "Lead Fistulae Store"]]),
      storeys: 1, fill: false, eave: 7, axis, hall: { width: Math.max(1.5, width * 0.5), through: b.centre },
      finish: ROME_BRICK_LOOK.finish, what: "Arcus Neroniani, Neronian brick aqueduct arcade carrying Aqua Claudia across the Caelian",
      fixtures: thermaeFixtures,
    };
  },
};

const COLOSSUS: MapLandmark = {
  draw: drawColossus, top: COLOSSUS_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Curator's Niche", reception: "Pedestal Steps" })],
      spare: cycle([["storage", "Pedestal Vault"], ["passage", "Pedestal Steps"]]),
      storeys: 1, fill: false, eave: 5, axis, hall: { width: Math.max(1.5, width * 0.4), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Colossus of Sol, the bronze sun god on his pedestal beside the amphitheatre",
      fixtures: () => [],
    };
  },
};

const SEPTIZODIUM: MapLandmark = {
  draw: drawSeptizodium, top: SEPTIZODIUM_TOP, noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Nymphaeum Custodian", reception: "Severan Exedra Gallery" })],
      spare: cycle([["passage", "Severan Colonnade"], ["storage", "Hydraulic Cistern"]]),
      storeys: 1, fill: false, eave: 9, axis, hall: { width: Math.max(2, width * 0.4), through: b.centre },
      finish: ROME_MARBLE_LOOK.finish, what: "Septizodium of Septimius Severus, three-storey marble nymphaeum facade at the Palatine foot",
      fixtures: () => [],
    };
  },
};

/** Imperial Rome's AD 320 landmark builders (18 core + 59 Campus Martius + 20 Transtiberim + 33 Aventine), keyed by city.json id. */
export const romeLandmarks: Readonly<Record<string, MapLandmark>> = {
  "rome/colosseum": COLOSSEUM,
  "rome/circus-maximus": CIRCUS_MAXIMUS,
  "rome/curia-julia": CURIA_JULIA,
  "rome/basilica-julia": BASILICA_JULIA,
  "rome/basilica-aemilia": BASILICA_AEMILIA,
  "rome/basilica-maxentius": BASILICA_MAXENTIUS,
  "rome/tabularium": TABULARIUM,
  "rome/temple-saturn": TEMPLE_SATURN,
  "rome/temple-jupiter": TEMPLE_JUPITER,
  "rome/temple-mars-ultor": TEMPLE_MARS_ULTOR,
  "rome/temple-venus-roma": TEMPLE_VENUS_ROMA,
  "rome/basilica-ulpia": BASILICA_ULPIA,
  "rome/palatine-palace": PALATINE_PALACE,
  "rome/baths-of-trajan": BATHS_OF_TRAJAN,
  "rome/theatre-marcellus": THEATRE_MARCELLUS,
  "rome/arcus-neroniani": ARCUS_NERONIANI,
  "rome/colossus": COLOSSUS,
  "rome/septizodium": SEPTIZODIUM,
  ...romeCampusLandmarks,
  ...romeTranstiberimLandmarks,
  ...romeAventineLandmarks,
  ...romeCaelianLandmarks,
  ...romeEsquilineLandmarks,
  ...romeEsquilineBLandmarks,
  ...romeQuirinalLandmarks,
};
