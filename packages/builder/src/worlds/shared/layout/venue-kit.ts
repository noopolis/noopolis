// The parts every place visitors come to is furnished from: where its staff stand and where its guests stand or sit.
// A room is laid out in interior metres: x across it about `x`, its back wall at `back` and its door side toward +z,
// clear beyond `front`; the door opens at `door` across x, and a lane before it stays free of furniture.
import type { Person } from "@noopolis/model";
import type { MeshSink } from "./city-solids.ts";
import { chair, chairTop, deskHeading, FLOOR, stool } from "./furniture.ts";
import { along } from "./hall-interiors.ts";
import { fitFixture, kitTable } from "./kit-furnish.ts";
import type { GuestPlace } from "./indoor-walk.ts";
import type { InteriorSeat } from "./interior-types.ts";
import type { RoomWalk } from "./plan-standing.ts";

export type { GuestPlace };
import { robotSeatHeight } from "./robot-measures.ts";

// A room to furnish, in its own metres: `owner` is whose furniture it is (the place), when someone's desk is theirs.
// `walk` is the way out to the room's door, where it is known.
export interface VenueArea {
  m: MeshSink; x: number; w: number; back: number; front: number; door: number; owner?: string | undefined; walk?: RoomWalk | undefined;
}
export interface VenueFurnished { seats: InteriorSeat[]; guests: GuestPlace[] }

export const FACE_DOOR = deskHeading, FACE_BACK = -deskHeading, FACE_RIGHT = 0, FACE_LEFT = Math.PI;
// Half the width of the lane kept clear before the door, and a body's radius.
export const LANE = .75, BODY = .3;

export const standAt = (x: number, z: number, heading: number): GuestPlace => ({ at: [x, 0, z], heading });
export const sitAt = (x: number, z: number, heading: number, top = chairTop): GuestPlace =>
  ({ at: [x, top - robotSeatHeight, z], heading, seated: true });

/** A sink that draws everything `dx` along x: a set laid out about the room's centre, placed where the room is. */
export function offset(m: MeshSink, dx: number): MeshSink {
  return {
    get faces() { return m.faces; },
    face: (points, color, light) => { m.face(points.map(([x = 0, y = 0, z = 0]) => [x + dx, y, z]), color, light); },
    ground: (x, z, w, d, y, color) => { m.ground(x + dx, z, w, d, y, color); },
    box: (x, ...rest) => { m.box(x + dx, ...rest); },
    oval: (x, ...rest) => { m.oval(x + dx, ...rest); },
    crown: (x, ...rest) => { m.crown(x + dx, ...rest); },
    tag: (id) => { m.tag(id); },
    figure: (id) => { m.figure(id); },
    fixture: (placed) => m.fixture?.({ ...placed, at: [(placed.at[0] ?? 0) + dx, placed.at[1]!, placed.at[2]!] }),
  };
}

// Where pieces `half` wide go across the room, `step` apart, packed out from either side of the door's lane to the
// walls, left to right; in a narrow room, one by the far wall, narrowing the lane.
export function beside(a: Pick<VenueArea, "x" | "w" | "door">, half: number, step: number): number[] {
  const left = a.x - a.w / 2 + half + .1, right = a.x + a.w / 2 - half - .1, xs: number[] = [];
  for (let x = a.door - LANE - half; x >= left - 1e-9; x -= step) xs.unshift(x);
  for (let x = a.door + LANE + half; x <= right + 1e-9; x += step) xs.push(x);
  // A room too narrow for any beside the lane takes one against the wall farther from the door.
  if (!xs.length && left <= right + 1e-9) xs.push(a.door <= a.x ? right : left);
  return xs;
}

// `count` standing places filling the room's width from `from` toward `to`, closer together as more must fit, so
// a crowd never spills past the walls.
export function crowd(a: VenueArea, count: number, from: number, to: number): [number, number][] {
  const left = a.x - a.w / 2 + .35, right = Math.max(left, a.x + a.w / 2 - .35), end = Math.max(from, to);
  const across = Math.floor((right - left) / .7) + 1, rows = Math.ceil(count / across);
  const dx = across > 1 ? (right - left) / (across - 1) : 0, dz = rows > 1 ? Math.min(.8, (end - from) / (rows - 1)) : 0;
  return Array.from({ length: count }, (_, k) => [across > 1 ? left + (k % across) * dx : a.x, from + Math.floor(k / across) * dz]);
}

// Staff standing at their spots in order, facing `heading`, kept off the walls; those beyond the spots wait beside
// the last one, a step apart, then in rows toward the door, so a crowd never leaves the room. Each walks out along
// `aisleX` (the way round the counter), or straight to the door side.
export function staffAt(a: Pick<VenueArea, "x" | "w" | "front">, people: readonly Person[], spots: readonly [number, number][],
  heading: number, station: string, aisleX?: number): InteriorSeat[] {
  const left = a.x - a.w / 2 + .3, right = Math.max(left, a.x + a.w / 2 - .3), inside = (x: number): number => Math.min(right, Math.max(left, x));
  const [lx, lz] = spots.at(-1) ?? [a.x, a.front - .5], line: number[] = [];
  const free = (x: number): boolean => !spots.some(([sx, sz]) => Math.abs(sz - lz) < .4 && Math.abs(inside(sx) - x) < .6);
  for (let x = inside(lx) - .8; x >= left; x -= .8) if (free(x)) line.push(x);
  for (let x = inside(lx) + .8; x <= right; x += .8) if (free(x)) line.push(x);
  const beyond = line.length ? 0 : 1;
  if (!line.length) line.push(inside(lx));
  return people.map((p, k) => {
    const j = k - spots.length, spot = spots[k];
    const x = spot ? inside(spot[0]) : line[j % line.length]!, z = spot ? spot[1] : lz + (Math.floor(j / line.length) + beyond) * .7;
    return { p, x, z, at: [x, 0, z], aisleX: aisleX ?? x, station, ...(heading !== FACE_DOOR && { heading }) };
  });
}

// Staff seated at work (a desk, a till), facing `heading`.
export function seatedStaff(p: Person, x: number, z: number, heading: number, aisleX: number): InteriorSeat {
  return { p, x, z, at: [x, 0, z], aisleX, seated: true, seatTop: chairTop, ...(heading !== FACE_DOOR && { heading }) };
}

// A round table with a chair either side (or four round it), and the guests seated at them facing it.
export function tableFor(m: MeshSink, x: number, z: number, four: boolean, top: string, seat: string): GuestPlace[] {
  const diameter = four ? 1.24 : .96;
  if (!fitFixture(m, "cafe-table", x, FLOOR, z, diameter, .78 - FLOOR, diameter, FACE_DOOR, { marble: top })) {
    m.box(x, FLOOR, z, .2, .62, .2, "#6a584a");
    m.oval(x, .78, z, diameter / 2, diameter / 2, top, 14);
    m.oval(x, .782, z, .12, .12, "#f2e5cb", 8);
  }
  const around: [number, number, number][] = four
    ? [[-.85, 0, FACE_RIGHT], [.85, 0, FACE_LEFT], [0, -.85, FACE_DOOR], [0, .85, FACE_BACK]]
    : [[-.8, 0, FACE_RIGHT], [.8, 0, FACE_LEFT]];
  return around.map(([dx, dz, heading]) => {
    chair(m, x + dx, z + dz, seat, heading);
    return sitAt(x + dx, z + dz, heading);
  });
}

// A long table with chairs down both sides, the guests facing across it.
export function longTable(m: MeshSink, x: number, z: number, length: number, top: string, seat: string): GuestPlace[] {
  if (!kitTable(m, "dining-table", x, z, length, .9, .84, top)) {
    for (const side of [-1, 1]) m.box(x + side * (length / 2 - .2), FLOOR, z, .14, .62, .7, "#6a584a");
    m.box(x, .76, z, length, .08, .9, top);
  }
  const guests: GuestPlace[] = [];
  for (const dx of along(-length / 2 + .45, length / 2 - .45, .85)) for (const side of [-1, 1]) {
    const heading = side < 0 ? FACE_DOOR : FACE_BACK;
    chair(m, x + dx, z + side * .78, seat, heading);
    guests.push(sitAt(x + dx, z + side * .78, heading));
  }
  return guests;
}

// Stools along the front of a bar or counter at `z`, the guests on them facing the back wall.
export function stoolsAlong(m: MeshSink, xs: readonly number[], z: number, top: number, seat: string): GuestPlace[] {
  return xs.map((x) => {
    stool(m, x, z, top, seat);
    return sitAt(x, z, FACE_BACK, top);
  });
}

// A counter `w` long at (x, z), its body, its top and a darker plinth on the guests' side.
export function counter(m: MeshSink, x: number, z: number, w: number, body: string, top: string, height = .98): void {
  if (fitFixture(m, "counter", x, FLOOR, z, w + .08, height + .07 - FLOOR, .82, FACE_DOOR, { wood: body, marble: top })) return;
  m.box(x, FLOOR, z, w, height - FLOOR, .74, body);
  m.box(x, height, z, w + .08, .07, .82, top);
  m.box(x, FLOOR, z + .38, w - .06, .14, .04, "#5b4a3d");
}

// Shelves `w` wide against the back wall at `z`, with goods in `colors` on three boards.
export function wallShelves(m: MeshSink, x: number, z: number, w: number, colors: readonly string[], frame = "#9c8466"): void {
  if (stockShelf(m, x, z, w, 1.75, .42, colors, frame, FACE_DOOR)) return;
  m.box(x, FLOOR, z, w, 1.75, .42, frame);
  [.62, 1.08, 1.52].forEach((y, row) => {
    for (const [i, gx] of along(x - w / 2 + .3, x + w / 2 - .3, .42).entries())
      m.box(gx, y, z + .05, .3, .3, .3, colors[(i + row) % colors.length]!);
  });
}

// A free-standing shelf unit `length` long running along x (or z), goods on both faces.
export function shelfUnit(m: MeshSink, x: number, z: number, length: number, colors: readonly string[], alongZ = false): void {
  if (stockShelf(m, x, z, length, 1.3, .64, colors, "#c8b38c", alongZ ? FACE_RIGHT : FACE_DOOR)) return;
  const [w, d] = alongZ ? [.6, length] : [length, .6];
  m.box(x, FLOOR, z, w, 1.3, d, "#c8b38c");
  for (const [i, t] of along(-length / 2 + .3, length / 2 - .3, .45).entries()) for (const [row, y] of [.45, .9].entries()) {
    const gx = alongZ ? x : x + t, gz = alongZ ? z + t : z;
    m.box(gx, FLOOR + y, gz, alongZ ? .64 : .32, .28, alongZ ? .32 : .64, colors[(i + row * 2) % colors.length]!);
  }
}

function stockShelf(m: MeshSink, x: number, z: number, width: number, height: number, depth: number, colors: readonly string[],
  wood: string, heading: number): boolean {
  const paints = Object.fromEntries(["a", "b", "c", "d"].map((key, index) => ["book-" + key, colors[index % colors.length]!]));
  return fitFixture(m, "stock-shelves", x, FLOOR, z, width, height, depth, heading, { wood, ...paints });
}
