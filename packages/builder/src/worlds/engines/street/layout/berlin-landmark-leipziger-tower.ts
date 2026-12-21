// The high-rise on Leipziger Straße at Jerusalemer Straße (1970s, one of the four towers along the street, raised
// across from the Axel-Springer-Hochhaus), home of the Clank & Slop newsroom. Pale panel walls carry a dark window band
// a storey over a glazed ground floor. The paper's masthead stands on the roof, reading up and down Leipziger Straße,
// and a big board hangs on the north front over the newsroom's floor. The newsroom takes one floor over the lobby:
// walled rooms off the hall, each sized and furnished for the people in it.
import {
  citySolids, illuminated, orientedBox, type CitySolids, type FloorFixtures, type PlaceFrame, type Point3,
} from "../../../shared/layout/index.ts";
import { billboard, masthead, mastheadPixel } from "./clank-and-slop-board.ts";
import { band, cap, edgesOf, opening, walls } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { spareProgram } from "./landmark-program.ts";
import { LEIPZIGER_TOWER_FINISH } from "./skin-berlin-landmarks.ts";
import type { StreetRoom } from "./street-scene.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
const PANEL = "#e4e0d6", PANEL_SHADE = "#cfcabd", WINDOW = "#2b3238", GLASS = "#34444c", ROOF = "#6f6a60";
const PODIUM = metres(4.2), STOREY = metres(2.9);
// The newsroom's floor is the first over the lobby; the board on the north front starts over it.
// The tower is far taller than the two floors it opens, so the floors carry their own heights: the camera and the
// cutaway find the newsroom where it is, not part way up the whole tower.
const EAVE = metres(8.7), BOARD_Y = metres(10.2), LEVELS = [0.34, metres(5.2), EAVE];
// The rooftop masthead stands on posts over the roof and overhangs the tower's width, so its name reads from far down
// the street.
const ROOF_BOARD = metres(1.2), ROOF_SPAN = 1.3;
export const LEIPZIGER_TOWER_TOP = metres(88);

// Where the tower's north front stands (the end toward Leipziger Straße), the way it faces, how wide and deep the
// tower is, and its middle.
interface Front { at: Point2; n: Point2; width: number; depth: number; centre: Point2 }
function northFront(ring: readonly Point2[]): Front {
  const { u, v, lo, hi } = orientedBox(ring), north = -u[1] > 0;
  const along = north ? hi[0] : lo[0], across = (lo[1] + hi[1]) / 2, mid = (lo[0] + hi[0]) / 2;
  const world = (a: number, b: number): Point2 => [u[0] * a + v[0] * b, u[1] * a + v[1] * b];
  return { at: world(along, across), n: north ? u : [-u[0], -u[1]], width: hi[1] - lo[1], depth: hi[0] - lo[0], centre: world(mid, across) };
}

export function drawLeipzigerTower(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const top = b.top, storeys = Math.max(1, Math.round((top - PODIUM) / STOREY)), step = (top - PODIUM) / storeys;
  // 1. A glazed ground floor, then pale panels with a dark window band a storey and a slab edge over each.
  walls(m, outer, 0, PODIUM, GLASS);
  walls(m, outer, PODIUM, top, PANEL);
  cap(m, outer, top, ROOF, 0.9);
  for (const e of edgesOf(outer, 0.7)) {
    band(m, e, PODIUM - 0.12, 0.2, 0.14, PANEL_SHADE);
    for (let s = 0; s < storeys; s++)
      band(m, e, PODIUM + s * step + step * 0.32, step * 0.48, 0.03, illuminated(WINDOW, (s * 7 + Math.round(e.length * 3)) % 5 < 2));
    band(m, e, top - 0.3, 0.3, 0.12, PANEL_SHADE);
    if (e.length > 3) {
      const doors = Math.max(1, Math.round(e.length / 3.6));
      for (let i = 0; i < doors; i++)
        opening(m, e, { at: ((i + 0.5) * e.length) / doors, y: 0.12, width: Math.min(2.4, (e.length / doors) * 0.7), height: PODIUM - 0.5,
          head: "square", glass: illuminated(GLASS, i % 2 === 0), frame: PANEL_SHADE, mullions: 1 });
    }
  }
  // 2. The lift machine room on the roof, and the paper's masthead at the roof's south end, reading both ways along the
  // street and clear of the tower's name over the middle of the roof.
  const front = northFront(outer), { n, centre, depth, width } = front;
  m.box(centre[0], top, centre[1], depth * 0.3, 0.9, width * 0.4, PANEL_SHADE, Math.atan2(n[1], n[0]));
  const south: Point2 = [centre[0] - n[0] * depth * 0.36, centre[1] - n[1] * depth * 0.36];
  const roofTop = billboard(m, south, top + ROOF_BOARD, n, width * ROOF_SPAN, true, top);
  // 3. The big board on the north front, over the newsroom's floor.
  const boardTop = masthead(m, front.at, BOARD_Y, front.n, mastheadPixel(front.width * 0.88), true);
  return Math.max(roofTop, boardTop, top);
}

// The board on the north front again on the opened newsroom floor, back to back on posts down to its slab, so it reads
// from the street and from inside alike while the walls above are cut away.
function towerFixtures(ring: readonly Point2[]) {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
    const turn = ([x, z]: Point2): Point2 => [c * x + s * z, -s * x + c * z];
    const front = northFront(ring), at = turn([front.at[0] - frame.x, front.at[1] - frame.z]);
    const base = frame.levels[1] ?? 0, board = citySolids();
    billboard(board, at, BOARD_Y - base, turn(front.n), front.width * 0.88, true, 0.1);
    // The street the board faces, named on both floors so the opened plan reads the right way round.
    const street = { name: "Leipziger Straße", at: [at[0], 0.6, at[1]] satisfies Point3 };
    return [{ faces: [], labels: [street] }, { faces: board.faces, labels: [street] }];
  };
}

// Each desk's room on the newsroom floor, by what its people do, in the order the rooms take the floor from the lift
// lobby: an office for each editor, the conference room in the middle where everyone meets, then the research desk,
// the reporters' desk pods and the production room at its board wall.
const desks: readonly (readonly [RegExp, string, string])[] = [
  [/research|archiv|wire/i, "research", "Research desk"],
  [/report|beat/i, "pods", "Newsroom"],
  [/production|layout|compos|press/i, "board", "Production · board wall"],
];
const rank = (r: StreetRoom): number => desks.findIndex(([, set]) => set === r.set);
/** The newsroom floor's rooms for the teams that work in the tower: walled rooms sized and furnished for their people. */
export function newsroomFloor(own: readonly (readonly StreetRoom[])[]): StreetRoom[] {
  const rooms = own.flat().filter((r) => r.people.length);
  const offices = rooms.filter((r) => /editor/i.test(r.name))
    .flatMap((r) => r.people.map((p): StreetRoom => ({ type: "office", set: "private", name: p.name + "'s office", people: [p] })));
  const shared = rooms.filter((r) => !/editor/i.test(r.name)).map((r): StreetRoom => {
    const [, set, name] = desks.find(([pattern]) => pattern.test(r.name)) ?? ["", "pods", r.name];
    return { ...r, type: "office", set, name };
  }).sort((a, b) => rank(a) - rank(b));
  const conference: StreetRoom = { ...room("meeting", "Conference room"), set: "table" };
  return [...offices, conference, ...(shared.length ? shared : [{ ...room("office", "Newsroom"), set: "pods" }])];
}

export const LEIPZIGER_TOWER: MapLandmark = {
  top: LEIPZIGER_TOWER_TOP,
  noRoofName: true,
  draw: drawLeipzigerTower,
  plan(_map, b, own) {
    const ring = b.rings[0] ?? [];
    return {
      floors: [[room("reception", "Lobby"), room("breakroom", "Coffee corner")], newsroomFloor(own)],
      spare: spareProgram([[["storage", "Post room"], ["archive", "Back issues"], ["storage", "Paper store"], ["office", "Security desk"]], [["breakroom", "Kitchen"], ["storage", "Supply room"]]]),
      storeys: 2,
      eave: EAVE,
      levels: LEVELS,
      axis: orientedBox(ring).u,
      hall: { width: 1.05, through: b.centre },
      finish: LEIPZIGER_TOWER_FINISH,
      what: "The high-rise on Leipziger Straße at Jerusalemer Straße, the Clank & Slop newsroom on its first floor",
      fixtures: towerFixtures(ring),
    };
  },
};
