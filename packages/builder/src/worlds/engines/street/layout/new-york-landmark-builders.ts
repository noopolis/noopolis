// New York's bespoke Midtown Manhattan landmarks mapped by the names in packages/registry/cities/new-york/city.json:
// Empire State Building, Chrysler Building, 30 Rockefeller Plaza, The New York Times Building, One Times Square,
// Grand Central Terminal and the TKTS steps.
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { drawGrandCentral, drawNytBuilding, drawOneTimesSquare, drawTkts, tktsSeats } from "./new-york-landmark-times.ts";
import { drawChryslerBuilding, drawEmpireState, drawRockefellerCenter, nyMetres } from "./new-york-landmark-towers.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const ART_DECO_FINISH: InteriorFinish = {
  floors: { lobby: "#d8ceb8", reception: "#d8ceb8", office: "#c6b79c", meeting: "#cbbca2", gallery: "#dcd4c4", cafe: "#c8b294" },
  planks: "#8b7254", hall: ["#e4dccb", "#9b7e4c"], tiles: "#e8e2d4", beams: "#685c4e",
};

const NEWSROOM_FINISH: InteriorFinish = {
  floors: { lobby: "#d4d8dc", reception: "#d4d8dc", office: "#c8ccd0", meeting: "#d0d4d8", archive: "#c2c6ca", cafe: "#cbc2b4" },
  planks: "#8c9298", hall: ["#e2e6ea", "#3a424a"], tiles: "#eceff2", beams: "#4a525a",
};

const GRAND_CENTRAL_FINISH: InteriorFinish = {
  floors: { lobby: "#dfd6c4", reception: "#dfd6c4", passage: "#d4cab6", cafe: "#cdbca4", gallery: "#e2dac8" },
  planks: "#a69880", hall: ["#e8e0ce", "#c4b494"], tiles: "#ebe4d6", beams: "#6c7b72",
};

function concourseFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids();
  // Iconic octagonal brass Information Booth & four-faced clock at the centre of the Main Concourse.
  m.box(0, 0.1, 0, 2.2, 1.1, 2.2, "#4a4338");
  m.box(0, 1.2, 0, 2.4, 0.15, 2.4, "#d6b05c");
  m.box(0, 1.35, 0, 0.45, 1.5, 0.45, "#b89348");
  m.box(0, 2.85, 0, 0.72, 0.72, 0.72, "#f7e7b4");
  const labels = [{ name: "Main Concourse", at: [0, 3.8, 0] as [number, number, number] }];
  void frame;
  return [{ faces: m.faces, labels }, { faces: [], labels: [] }];
}

function emptyFixtures(): FloorFixtures[] {
  return [{ faces: [], labels: [] }, { faces: [], labels: [] }];
}

const EMPIRE_STATE: MapLandmark = {
  top: 443.2 / CITY_UNIT,
  noRoofName: true,
  draw: drawEmpireState,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Fifth Avenue Lobby", 3), room("gallery", "Art Deco Concourse", 2)],
        [room("office", "Midtown Offices", 2), room("gallery", "86th Floor Observatory", 2)],
      ],
      spare: cycle([["office", "Tower Suite"], ["meeting", "Conference Room"], ["gallery", "Observatory Deck"]]),
      storeys: 2, eave: nyMetres(24), axis: u, hall: { width: 5, through: b.centre },
      finish: ART_DECO_FINISH, what: "102-storey Art Deco skyscraper at 34th Street and Fifth Avenue",
      fixtures: emptyFixtures,
    };
  },
};

const CHRYSLER_BUILDING: MapLandmark = {
  top: 319 / CITY_UNIT,
  noRoofName: true,
  draw: drawChryslerBuilding,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Lexington Avenue Lobby", 3), room("office", "Tower Offices", 2)],
        [room("meeting", "Cloud Club Lounge", 2), room("office", "Crown Studio", 2)],
      ],
      spare: cycle([["office", "Tower Suite"], ["meeting", "Boardroom"], ["gallery", "Sunburst Gallery"]]),
      storeys: 2, eave: nyMetres(26), axis: u, hall: { width: 4.5, through: b.centre },
      finish: ART_DECO_FINISH, what: "Art Deco steel-crowned skyscraper at 42nd Street and Lexington Avenue",
      fixtures: emptyFixtures,
    };
  },
};

const ROCKEFELLER_CENTER: MapLandmark = {
  top: 260 / CITY_UNIT,
  noRoofName: true,
  draw: drawRockefellerCenter,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "30 Rock Concourse", 3), room("gallery", "Broadcast Studio", 2)],
        [room("office", "Executive Floor", 2), room("meeting", "Rainbow Room", 2)],
      ],
      spare: cycle([["office", "Broadcast Suite"], ["meeting", "Edit Bay"], ["gallery", "Observation Terrace"]]),
      storeys: 2, eave: nyMetres(28), axis: u, hall: { width: 5, through: b.centre },
      finish: ART_DECO_FINISH, what: "Art Deco limestone centerpiece of Rockefeller Center on 49th Street",
      fixtures: emptyFixtures,
    };
  },
};

const NYT_BUILDING: MapLandmark = {
  top: 319 / CITY_UNIT,
  noRoofName: true,
  draw: drawNytBuilding,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Eighth Avenue Lobby", 2), room("office", "News Desk", 3), room("office", "Metro Desk", 2)],
        [room("meeting", "Editorial Board", 2), room("office", "Field Reporting", 2), room("archive", "Photo & Morgue", 2)],
      ],
      spare: cycle([["office", "Reporting Bay"], ["meeting", "Copy Desk"], ["archive", "Reference Library"]]),
      storeys: 2, eave: nyMetres(22), axis: u, hall: { width: 5, through: b.centre },
      finish: NEWSROOM_FINISH, what: "Renzo Piano's ceramic-screened tower housing the newsroom at 620 Eighth Avenue",
      fixtures: emptyFixtures,
    };
  },
};

const ONE_TIMES_SQUARE: MapLandmark = {
  top: 133.6 / CITY_UNIT,
  noRoofName: true,
  draw: drawOneTimesSquare,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("lobby", "Times Square Concourse", 2), room("gallery", "Viewing Deck", 2)]],
      spare: cycle([["gallery", "Broadcast Deck"], ["office", "Control Room"]]),
      storeys: 1, eave: nyMetres(24), axis: u, hall: { width: 3.5, through: b.centre },
      finish: NEWSROOM_FINISH, what: "Billboard tower at the southern apex of Times Square",
      fixtures: emptyFixtures,
    };
  },
};

const GRAND_CENTRAL: MapLandmark = {
  top: 46 / CITY_UNIT,
  noRoofName: true,
  draw: drawGrandCentral,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Main Concourse", 3), room("gallery", "Vanderbilt Hall", 2), room("cafe", "Grand Central Market", 2)],
        [room("passage", "Track Gates", 2), room("cafe", "Dining Concourse", 2)],
      ],
      spare: cycle([["passage", "Track Concourse"], ["cafe", "Commuter Hall"], ["gallery", "Balcony"]]),
      storeys: 2, eave: nyMetres(32), axis: u, hall: { width: 9, through: b.centre },
      finish: GRAND_CENTRAL_FINISH, what: "Beaux-Arts commuter rail terminal at 42nd Street and Park Avenue",
      fixtures: concourseFixtures,
    };
  },
};

const TKTS: MapLandmark = {
  noRoofName: true,
  draw: drawTkts,
  seats: tktsSeats,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("lobby", "TKTS Ticket Booth", 1)]],
      spare: cycle([["office", "Box Office"]]),
      storeys: 1, eave: nyMetres(3), axis: u, hall: { width: 2, through: b.centre },
      finish: NEWSROOM_FINISH, what: "Red glass bleacher steps over the half-price theatre ticket booth on Duffy Square",
      fixtures: emptyFixtures,
    };
  },
};

/** New York's bespoke landmark builders, keyed by city.json landmark id (`new-york/<name>`). */
export const newYorkLandmarks: Readonly<Record<string, MapLandmark>> = {
  "new-york/empire-state": EMPIRE_STATE,
  "new-york/chrysler": CHRYSLER_BUILDING,
  "new-york/rockefeller": ROCKEFELLER_CENTER,
  "new-york/nyt-building": NYT_BUILDING,
  "new-york/one-times-square": ONE_TIMES_SQUARE,
  "new-york/grand-central": GRAND_CENTRAL,
  "new-york/tkts": TKTS,
};
