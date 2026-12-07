// Trump National Doral Miami bespoke landmark builders registered under doral/<name>.
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { room } from "./city-map-rooms.ts";
import { doralBallroomFixtures, doralClubhouseFixtures } from "./doral-landmark-interiors.ts";
import { DORAL_RESORT_LOOK, drawDoralBallroom, drawDoralClubhouse, drawDoralSpa } from "./doral-landmark-resort.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const BALLROOM_ROOMS: readonly (readonly (readonly [string, string])[])[] = [
  [
    ["meeting", "Bilateral Salon A"],
    ["meeting", "Bilateral Salon B"],
    ["meeting", "Bilateral Salon C"],
    ["meeting", "Bilateral Salon D"],
    ["reception", "G20 Protocol & Credentials"],
    ["spare-office", "Secret Service Command"],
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
      spare: cycle([
        ["meeting", "Blue Monster Bilateral Room"],
        ["breakroom", "BLT Prime Leaders' Salon"],
        ["meeting", "Diplomatic Lounge"],
        ["spare-office", "Host Protocol Office"],
      ]),
      storeys: 2,
      eave: 5.8,
      axis: u,
      hall: { width: 5.2, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Trump National Doral Miami main clubhouse overlooking the Blue Monster 18th hole",
      fixtures: doralClubhouseFixtures,
    };
  },
};

const DORAL_BALLROOM: MapLandmark = {
  draw: drawDoralBallroom,
  noRoofName: true,
  plan(_map, b, own) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [own[0] ? [...own[0]] : [room("meeting", "G20 Plenary Hall")], own[1] ? [...own[1]] : []],
      spare: (floor, slot) => cycle(BALLROOM_ROOMS[Math.min(floor, 1)]!)(floor, slot),
      storeys: 2,
      eave: 5.6,
      axis: u,
      hall: { width: 11.0, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Legends Ballroom and conference pavilion hosting the 2026 G20 Leaders' Summit",
      fixtures: doralBallroomFixtures,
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
      spare: cycle([
        ["meeting", "Quiet Bilateral Suite"],
        ["breakroom", "Courtyard Terrace Lounge"],
        ["spare-office", "Delegation Briefing Room"],
      ]),
      storeys: 1,
      eave: 4.8,
      axis: u,
      hall: { width: 5.0, through: b.centre },
      finish: DORAL_RESORT_LOOK.interior,
      what: "Resort spa pavilion hosting quiet G20 bilateral retreats",
      fixtures: () => [{ faces: [], labels: [{ name: "Bilateral Retreat Pavilion", at: [0, 0.7, 0] }] }],
    };
  },
};

export const doralLandmarks: Readonly<Record<string, MapLandmark>> = {
  "doral/clubhouse": DORAL_CLUBHOUSE,
  "doral/ballroom": DORAL_BALLROOM,
  "doral/spa": DORAL_SPA,
};
