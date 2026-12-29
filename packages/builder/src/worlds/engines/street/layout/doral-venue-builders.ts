// Trump National Doral Miami bespoke landmark builders registered under doral-detailed/<name> (the detailed look; the plain city keeps doral-landmark-builders.ts).
import { orientedBox } from "../../../shared/layout/index.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import { DORAL_CLUBHOUSE_HEIGHTS, drawDoralMainClubhouse } from "./doral-venue-clubhouse.ts";
import { drawDoralPorteCochere, drawDoralSpaCanopy } from "./doral-venue-entrance.ts";
import { doralClubhouseFixtures, doralMainClubhouseFixtures } from "./doral-venue-interiors.ts";
import { doralBallroomFixtures } from "./doral-venue-plenary.ts";
import {
  DORAL_RESORT_LOOK, drawDoralBallroom, drawDoralClubhouse, drawDoralSpa, drawDoralVillaLodge,
} from "./doral-venue-resort.ts";
import type { StreetRoom } from "./street-scene.ts";

// Unique non-repeating room names so interior cutaways never stack duplicate labels.
const uniqueNames = (names: readonly (readonly [string, string])[], fallbackKind: string, fallbackPrefix: string) =>
  (_floor: number, slot: number): StreetRoom => {
    const named = names[slot];
    return named ? room(...named) : room(fallbackKind, `${fallbackPrefix} ${slot + 1}`);
  };

const BALLROOM_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [
    ["meeting", "Bilateral Salon A"],
    ["meeting", "Bilateral Salon B"],
    ["meeting", "Bilateral Salon C"],
    ["meeting", "Bilateral Salon D"],
    ["reception", "G20 Protocol & Credentials"],
    ["office", "Delegation Liaison Office"],
    ["meeting", "Sherpa Briefing Room"],
    ["office", "Summit Media Desk"],
    ["breakroom", "Pre-Function Lounge"],
    ["office", "AV Control Suite"],
  ],
  [
    ["meeting", "Finance Ministers' Salon"],
    ["meeting", "Foreign Ministers' Salon"],
    ["office", "G20 Press Filing Room"],
    ["meeting", "Sherpa Drafting Suite"],
    ["breakroom", "Delegation Hospitality Lounge"],
  ],
];

const DORAL_CLUBHOUSE: MapLandmark = {
  draw: drawDoralClubhouse,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("reception", "Resort Lobby")], own[1] ? [...own[1]] : []],
      spare: uniqueNames([
        ["meeting", "Blue Monster Bilateral Room"],
        ["breakroom", "Leaders' Reception Salon"],
        ["meeting", "Diplomatic Lounge"],
        ["office", "Host Protocol Office"],
      ], "meeting", "Delegation Suite"),
      storeys: 3,
      eave: 4.0,
      axis: u,
      hall: { width: 5.2, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Resort hotel block among the Trump National Doral villa lodges",
      fixtures: doralClubhouseFixtures,
    };
  },
};

const DORAL_MAIN_CLUBHOUSE: MapLandmark = {
  draw: drawDoralMainClubhouse,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("reception", "Clubhouse Lobby")], own[1] ? [...own[1]] : []],
      spare: uniqueNames([
        ["breakroom", "BLT Prime"],
        ["meeting", "Clubhouse Salon"],
        ["breakroom", "Bossa Nova Lounge"],
        ["office", "Golf Pro Shop"],
      ], "meeting", "Clubhouse Suite"),
      storeys: 2,
      eave: DORAL_CLUBHOUSE_HEIGHTS.eave,
      axis: u,
      hall: { width: 7.0, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Trump National Doral main clubhouse with the circular Crystal Ballroom, terrace and grand staircase",
      fixtures: doralMainClubhouseFixtures,
    };
  },
};

const DORAL_BALLROOM: MapLandmark = {
  draw: drawDoralBallroom,
  // Pin the curb before the threshold so the queue approaches the north doors in one direction.
  entry: () => [-171.5, 92.8],
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("meeting", "G20 Plenary Hall")], own[1] ? [...own[1]] : []],
      spare: (floor, slot) => uniqueNames(BALLROOM_ROOMS[Math.min(floor, 1)]!, "meeting", "Breakout Room")(floor, slot),
      storeys: 2,
      eave: 5.6,
      axis: u,
      // Use the aisle behind the seating oval for through traffic.
      hall: { width: 16.2, through: [-156.6, 107] },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Legends Ballroom conference building holding the 24,079 sq ft Donald J. Trump Grand Ballroom",
      fixtures: (frame) => doralBallroomFixtures(frame),
    };
  },
};

const DORAL_SPA: MapLandmark = {
  draw: drawDoralSpa,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("meeting", "Bilateral Retreat Salon")]],
      spare: uniqueNames([
        ["meeting", "Quiet Bilateral Suite"],
        ["breakroom", "Courtyard Terrace Lounge"],
        ["office", "Delegation Briefing Room"],
      ], "meeting", "Retreat Room"),
      storeys: 2,
      eave: 4.5,
      axis: u,
      hall: { width: 5.0, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "The Trump Spa at Doral hosting quiet G20 bilateral consultations",
      fixtures: () => [{ faces: [], labels: [{ name: "Bilateral Retreat Pavilion", at: [0, 0.7, 0] }] }],
    };
  },
};

const DORAL_VILLA_LODGE: MapLandmark = {
  draw: drawDoralVillaLodge,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("reception", "Villa Lodge Foyer")]],
      spare: uniqueNames([
        ["meeting", "Delegation Suite A"],
        ["meeting", "Delegation Suite B"],
        ["office", "Sherpa Workroom"],
      ], "meeting", "Suite"),
      storeys: 3,
      eave: 4.0,
      axis: u,
      hall: { width: 4.4, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Three-storey Mediterranean resort villa lodge housing G20 delegation suites",
      fixtures: () => [{ faces: [], labels: [] }],
    };
  },
};

const DORAL_PORTE_COCHERE: MapLandmark = {
  draw: drawDoralPorteCochere,
  noRoofName: true,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("reception", "Main Entrance Porte-Cochere")]],
      spare: () => room("reception", "Arrival Bay"),
      storeys: 1,
      eave: 2.4,
      axis: u,
      hall: { width: 4.0, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Trump National Doral grand main entrance porte-cochere for G20 motorcade arrivals",
      fixtures: () => [{ faces: [], labels: [] }],
    };
  },
};

const DORAL_SPA_CANOPY: MapLandmark = {
  draw: drawDoralSpaCanopy,
  noRoofName: true,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("reception", "Spa Arrival Canopy")]],
      spare: () => room("reception", "Arrival Bay"),
      storeys: 1,
      eave: 2.2,
      axis: u,
      hall: { width: 3.6, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Colonnaded arrival canopy of The Trump Spa at Doral",
      fixtures: () => [{ faces: [], labels: [] }],
    };
  },
};

export const doralLandmarks: Readonly<Record<string, MapLandmark>> = {
  "doral-detailed/clubhouse": DORAL_CLUBHOUSE,
  "doral-detailed/main-clubhouse": DORAL_MAIN_CLUBHOUSE,
  "doral-detailed/ballroom": DORAL_BALLROOM,
  "doral-detailed/spa": DORAL_SPA,
  "doral-detailed/villa-lodge": DORAL_VILLA_LODGE,
  "doral-detailed/porte-cochere": DORAL_PORTE_COCHERE,
  "doral-detailed/spa-canopy": DORAL_SPA_CANOPY,
};
