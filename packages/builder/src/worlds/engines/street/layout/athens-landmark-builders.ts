// All bespoke Classical Athens (c. 400 BC) landmark builders, pairing historical 3D exteriors
// with walkable interior programs and fixtures. Registered in city-landmark-builders.ts.
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { groundYAt } from "./athens-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import {
  ACROPOLIS_ROCK_TOP, drawAcropolisRock, drawErechtheion, drawParthenon, drawPropylaia,
  ERECHTHEION_TOP, PARTHENON_TOP, PROPYLAIA_TOP,
} from "./athens-landmark-acropolis.ts";
import {
  ALTAR_TWELVE_TOP, BOULEUTERION_TOP, drawAltarTwelveGods, drawBouleuterion, drawFountainHouse,
  drawHeliaia, drawHephaisteion, drawStoa, drawTholos, FOUNTAIN_TOP, HELIAIA_TOP, HEPHAISTEION_TOP,
  STOA_TOP, THOLOS_TOP,
} from "./athens-landmark-agora.ts";
import {
  AREOPAGUS_TOP, drawAreopagus, drawAtticHill, drawDipylonGate, drawOdeion, drawPeristyleHall,
  drawPnyx, drawSacredGate, drawTheatreDionysos, GATE_TOP, HILL_TOP, ODEION_TOP, PALAISTRA_TOP,
  PNYX_TOP, THEATRE_TOP,
} from "./athens-landmark-civic.ts";
import { assemblyFixtures, parthenonFixtures, stoaFixtures, tholosFixtures } from "./athens-landmark-interiors.ts";
import { CIVIC_FINISH, OUTDOOR_STONE_FINISH, STOA_FINISH, TEMPLE_FINISH } from "./skin-athens-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const renamed = (rooms: readonly (readonly StreetRoom[])[], names: Readonly<Record<string, string>>): StreetRoom[] =>
  rooms.flat().map((r) => names[r.type ?? ""] && !r.name.startsWith(names[r.type ?? ""]!) ? { ...r, name: names[r.type ?? ""]! } : r);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

/** Acropolis western ramp entry on the Panathenaic Way so visitors enter cleanly without clipping the cliff. */
function acropolisEntry(map: CityMap): Point2 | undefined {
  const ramp = map.ways.find((w) => w.name === "Propylaia Ramp");
  return ramp?.points[0];
}

const ACROPOLIS_ROCK: MapLandmark = {
  draw: drawAcropolisRock,
  top: ACROPOLIS_ROCK_TOP,
  noRoofName: true,
  entry: acropolisEntry,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { reception: "Sanctuary Terrace" })],
      spare: cycle([["chapel", "Sanctuary of Artemis Brauronia"], ["chapel", "Temple of Athena Nike"], ["passage", "Panathenaic Sacred Way"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(12, width * 0.4), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what: "The Acropolis limestone citadel, Kimonian walls and Athena Nike bastion",
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
};

const PARTHENON: MapLandmark = {
  draw: drawParthenon,
  top: PARTHENON_TOP,
  noRoofName: true,
  entry: acropolisEntry,
  plan(map, b, own) {
    const { axis, width } = axisOf(b);
    const y = groundYAt(map, b.centre[0], b.centre[1]) + b.base + 0.65;
    return {
      floors: [renamed(own, { office: "Opisthodomos Treasury", meeting: "Hekatompedos Naos", reception: "East Pronaos" })],
      spare: cycle([["chapel", "Hekatompedos Naos"], ["storage", "Parthenon Treasury Chamber"], ["passage", "East Pronaos"], ["storage", "Opisthodomos"]]),
      storeys: 1, eave: 6, levels: [y, y + 4.5], axis, hall: { width: Math.min(10, width * 0.48), through: b.centre },
      finish: TEMPLE_FINISH, what: "The Parthenon (447-432 BC), Doric temple of Athena Parthenos",
      fixtures: (frame) => parthenonFixtures(frame),
    };
  },
};

const ERECHTHEION: MapLandmark = {
  draw: drawErechtheion,
  top: ERECHTHEION_TOP,
  noRoofName: true,
  entry: acropolisEntry,
  plan(map, b, own) {
    const { axis, width } = axisOf(b);
    const y = groundYAt(map, b.centre[0], b.centre[1]) + b.base + 0.45;
    return {
      floors: [renamed(own, { office: "Sanctuary of Athena Polias", meeting: "Shrine of Poseidon-Erechtheus", reception: "Caryatid Porch" })],
      spare: cycle([["chapel", "Sanctuary of Athena Polias"], ["chapel", "Altar of Poseidon-Erechtheus"], ["passage", "Porch of the Caryatids"]]),
      storeys: 1, eave: 4.5, levels: [y, y + 3.2], axis, hall: { width: Math.min(6, width * 0.45), through: b.centre },
      finish: TEMPLE_FINISH, what: "The Erechtheion (421-406 BC), Ionic sanctuary of Athena Polias and Poseidon-Erechtheus",
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
};

const PROPYLAIA: MapLandmark = {
  draw: drawPropylaia,
  top: PROPYLAIA_TOP,
  noRoofName: true,
  entry: acropolisEntry,
  plan(map, b, own) {
    const { axis, width } = axisOf(b);
    const y = groundYAt(map, b.centre[0], b.centre[1]) + b.base + 0.5;
    return {
      floors: [renamed(own, { office: "Pinakotheke", reception: "West Doric Portico", meeting: "Central Ionic Hall" })],
      spare: cycle([["passage", "Central Processional Hall"], ["meeting", "Pinakotheke (Picture Gallery)"], ["passage", "East Portico"]]),
      storeys: 1, eave: 5, levels: [y, y + 3.8], axis, hall: { width: Math.min(7, width * 0.4), through: b.centre },
      finish: TEMPLE_FINISH, what: "The Propylaia (437-432 BC), monumental gateway of the Acropolis",
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
};

const HEPHAISTEION: MapLandmark = {
  draw: drawHephaisteion,
  top: HEPHAISTEION_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Sanctuary of Hephaistos and Athena", reception: "East Pronaos" })],
      spare: cycle([["chapel", "Cella of Hephaistos and Athena"], ["passage", "Peristyle Colonnade"], ["storage", "Opisthodomos"]]),
      storeys: 1, eave: 5, axis, hall: { width: Math.min(6, width * 0.48), through: b.centre },
      finish: TEMPLE_FINISH, what: "Temple of Hephaistos (Hephaisteion) crowning Kolonos Agoraios",
      fixtures: (frame) => parthenonFixtures(frame),
    };
  },
};

const THOLOS: MapLandmark = {
  draw: drawTholos,
  top: THOLOS_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Prytaneis Dining Rotunda", meeting: "Public Hearth of Hestia", breakroom: "North Kitchen Annex" })],
      spare: cycle([["meeting", "Prytaneis Dining Hall"], ["storage", "Weights and Measures Store"], ["kitchen", "Kitchen Annex"]]),
      storeys: 1, eave: 4.2, axis, hall: { width: Math.min(5, width * 0.45), through: b.centre },
      finish: CIVIC_FINISH, what: "The Tholos, circular dining hall and headquarters of the fifty prytaneis",
      fixtures: (frame) => tholosFixtures(frame),
    };
  },
};

const BOULEUTERION: MapLandmark = {
  draw: drawBouleuterion,
  top: BOULEUTERION_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Council of 500 Chamber", meeting: "Speaker's Bema", reception: "Ionic Entrance Porch", archive: "Metroon Archives" })],
      spare: cycle([["meeting", "Council Seating Tiers"], ["archive", "State Decrees Archive"], ["passage", "South Porch"]]),
      storeys: 1, eave: 4.5, axis, hall: { width: Math.min(7, width * 0.45), through: b.centre },
      finish: CIVIC_FINISH, what: "New Bouleuterion (c. 415-406 BC), meeting hall of the Athenian Council of 500",
      fixtures: (frame) => assemblyFixtures(frame),
    };
  },
};

const stoaLandmark = (variant: "poikile" | "zeus" | "royal" | "south", what: string): MapLandmark => ({
  draw: (m, map, b) => drawStoa(m, map, b, variant),
  top: STOA_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Magistrates' Chamber", meeting: "Colonnaded Portico", "shop-floor": "Agora Portico" })],
      spare: cycle([["passage", "Doric Colonnade"], ["meeting", "Portico Walk"], ["storage", "Rear Chamber"]]),
      storeys: 1, eave: 3.6, axis, hall: { width: Math.min(4.5, width * 0.48), through: b.centre },
      finish: STOA_FINISH, what,
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
});

const FOUNTAIN_HOUSE: MapLandmark = {
  draw: drawFountainHouse,
  top: FOUNTAIN_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { reception: "Doric Water Porch", meeting: "Drawing Basin Terrace" })],
      spare: cycle([["passage", "Hydria Drawing Ledge"], ["storage", "Spring Conduit Basin"]]),
      storeys: 1, eave: 3.2, axis, hall: { width: Math.min(3.6, width * 0.45), through: b.centre },
      finish: STOA_FINISH, what: "Southeast Fountain House (Enneakrounos), civic spring house of the Agora",
      fixtures: (frame) => stoaFixtures(frame, true),
    };
  },
};

const ALTAR_TWELVE_GODS: MapLandmark = {
  draw: drawAltarTwelveGods,
  top: ALTAR_TWELVE_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { reception: "Sanctuary Peribolos" })],
      spare: cycle([["chapel", "Altar of the Twelve Gods"], ["passage", "Panathenaic Milestone"]]),
      storeys: 1, eave: 3, axis, hall: { width: Math.min(4, width * 0.45), through: b.centre },
      finish: TEMPLE_FINISH, what: "Altar of the Twelve Gods (c. 522 BC), sacred sanctuary and zero milestone of Athens beside the Panathenaic Way",
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
};

const HELIAIA: MapLandmark = {
  draw: drawHeliaia,
  top: HELIAIA_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Magistrates' Dais", meeting: "Dikastai Benches", reception: "North Entrance Porch" })],
      spare: cycle([["meeting", "Jurors' Court"], ["passage", "Allotment Porch"], ["storage", "Ballot & Klepsydra Store"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(8, width * 0.45), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what: "The Heliaia, open-air walled people's lawcourt at the southwest corner of the Agora",
      fixtures: (frame) => assemblyFixtures(frame),
    };
  },
};

const PNYX: MapLandmark = {
  draw: drawPnyx,
  top: PNYX_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Speaker's Bema", meeting: "Ekklesia Auditorium", reception: "Retaining Wall Stairs" })],
      spare: cycle([["meeting", "Ekklesia Seating Slope"], ["chapel", "Altar of Zeus Agoraios"], ["passage", "North Assembly Stairs"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(12, width * 0.45), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what: "The Pnyx (Period II, c. 404/403 BC), open-air meeting place of the Athenian Assembly",
      fixtures: (frame) => assemblyFixtures(frame),
    };
  },
};

const AREOPAGUS: MapLandmark = {
  draw: drawAreopagus,
  top: AREOPAGUS_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Council of the Areopagus", meeting: "Stone Benches of Judgment" })],
      spare: cycle([["meeting", "Areopagus Council Rock"], ["chapel", "Altar of Athena Areia"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what: "Areopagus Hill, limestone seat of Athens' ancient homicide and aristocratic council",
      fixtures: (frame) => assemblyFixtures(frame),
    };
  },
};

const gateLandmark = (draw: MapLandmark["draw"], what: string): MapLandmark => ({
  draw,
  top: GATE_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Gatehouse Watch", reception: "Defensive Courtyard" })],
      spare: cycle([["passage", "Gate Courtyard"], ["storage", "Watchtower Guardroom"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(5, width * 0.4), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what,
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
});

const peristyleLandmark = (sandCourt: boolean, top: number, what: string): MapLandmark => ({
  draw: (m, map, b) => drawPeristyleHall(m, map, b, sandCourt),
  top,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: sandCourt ? "Apodyterion" : "Procession Hall", meeting: sandCourt ? "Sand Wrestling Court" : "Peristyle Courtyard" })],
      spare: cycle(sandCourt
        ? [["living", "Exedra Lecture Bench"], ["storage", "Loutron Washroom"], ["passage", "Doric Peristyle"]]
        : [["meeting", "Banquet Hall (Andron)"], ["storage", "Panathenaic Vessel Store"], ["passage", "Peristyle Court"]]),
      storeys: 1, eave: 3.4, axis, hall: { width: Math.min(8, width * 0.45), through: b.centre },
      finish: STOA_FINISH, what,
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
});

const THEATRE: MapLandmark = {
  draw: drawTheatreDionysos,
  top: THEATRE_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Skene Stage House", meeting: "Orchestra and Koilon" })],
      spare: cycle([["meeting", "Timber Seating Tiers"], ["passage", "Parodos"], ["storage", "Skene Mask Room"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what: "Theatre of Dionysos on the Acropolis south slope (Classical timber-benched phase)",
      fixtures: (frame) => assemblyFixtures(frame),
    };
  },
};

const ODEION: MapLandmark = {
  draw: drawOdeion,
  top: ODEION_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { office: "Hypostyle Music Hall", meeting: "Choral Rehearsal Floor" })],
      spare: cycle([["meeting", "Columned Auditorium"], ["storage", "Instrument Store"]]),
      storeys: 1, eave: 4.5, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
      finish: CIVIC_FINISH, what: "Odeion of Pericles, hypostyle music and rehearsal hall beside the Theatre of Dionysos",
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
};

const ATTIC_HILL: MapLandmark = {
  draw: drawAtticHill,
  top: HILL_TOP,
  noRoofName: true,
  plan(_map, b, own) {
    const { axis, width } = axisOf(b);
    return {
      floors: [renamed(own, { reception: "Hilltop Outcrop" })],
      spare: cycle([["passage", "Rocky Slope"], ["chapel", "Hilltop Shrine"]]),
      storeys: 1, eave: 4, axis, hall: { width: Math.min(8, width * 0.4), through: b.centre },
      finish: OUTDOOR_STONE_FINISH, what: "Attic limestone hill overlooking Classical Athens",
      fixtures: (frame) => stoaFixtures(frame),
    };
  },
};

/** Classical Athens' bespoke landmark builders, by the name city.json gives them (athens/<name>). */
export const athensLandmarks: Readonly<Record<string, MapLandmark>> = {
  "athens/acropolis-rock": ACROPOLIS_ROCK,
  "athens/parthenon": PARTHENON,
  "athens/erechtheion": ERECHTHEION,
  "athens/propylaia": PROPYLAIA,
  "athens/hephaisteion": HEPHAISTEION,
  "athens/tholos": THOLOS,
  "athens/bouleuterion": BOULEUTERION,
  "athens/stoa-poikile": stoaLandmark("poikile", "Stoa Poikile (Painted Stoa) on the north edge of the Agora"),
  "athens/stoa-zeus": stoaLandmark("zeus", "Stoa of Zeus Eleutherios, Pi-shaped colonnade frequented by philosophers"),
  "athens/royal-stoa": stoaLandmark("royal", "Royal Stoa (Stoa Basileios), seat of the Archon Basileus"),
  "athens/south-stoa": stoaLandmark("south", "South Stoa I, long Doric colonnade with fifteen civic dining rooms"),
  "athens/fountain-house": FOUNTAIN_HOUSE,
  "athens/altar-twelve-gods": ALTAR_TWELVE_GODS,
  "athens/heliaia": HELIAIA,
  "athens/pnyx": PNYX,
  "athens/areopagus": AREOPAGUS,
  "athens/dipylon-gate": gateLandmark(drawDipylonGate, "Dipylon Gate, double-courtyard main fortress gate of Athens in the Kerameikos"),
  "athens/sacred-gate": gateLandmark(drawSacredGate, "Sacred Gate straddling the Sacred Way and Eridanos stream"),
  "athens/pompeion": peristyleLandmark(false, STOA_TOP, "The Pompeion (c. 400 BC), peristyle hall for assembling the Panathenaic procession"),
  "athens/palaistra": peristyleLandmark(true, PALAISTRA_TOP, "City Palaistra, colonnaded wrestling court and gymnasium"),
  "athens/theatre-dionysos": THEATRE,
  "athens/odeion": ODEION,
  "athens/hill": ATTIC_HILL,
};
