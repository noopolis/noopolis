// The rooms of a working office furnished for the people in them, by the set a room asks for: a newsroom's desk pods
// with one desk to each reporter, a private office with its own desk and visitors' chairs, a production room at its
// board wall, a research desk before the archive shelves, and a conference room round one long table where everyone
// who comes sits down. No set lays out a desk nobody sits at. Same coordinates as plan-furnish.ts: interior metres
// about the room's centre, the back wall at `back`, the door side toward +z and clear beyond `front`.
import type { Person } from "@noopolis/model";
import type { MeshSink } from "./city-solids.ts";
import { chair, chairTop, desk, deskHeading, deskSpec, FLOOR, plant, rug } from "./furniture.ts";
import { rollingChair } from "./chair-roll.ts";
import type { RestTag } from "./home-place.ts";
import type { GuestPlace } from "./indoor-walk.ts";
import type { InteriorSeat, PlanRoom } from "./interior-types.ts";
import { robotSeatHeight } from "./robot-measures.ts";
import { fitFixture, kitTable } from "./kit-furnish.ts";

export interface OfficeArea { m: MeshSink; w: number; back: number; front: number; owner: string }
export interface OfficeFurnished { seats: InteriorSeat[]; guests: GuestPlace[] }

const OFFICE_SETS: Readonly<Record<string, string>> = { pods: "office", private: "office", board: "office", research: "office", table: "meeting" };
/** Whether a room asks for one of the office sets, which seat exactly the people they are given. */
export const isOfficeSet = (room: PlanRoom): boolean => !!room.set && OFFICE_SETS[room.set] === room.type;

// A desk's seat: a robot behind the desk, facing the door side (toward 1) or the back wall (toward -1).
const STRIDE = 1.75, POD = .42, FACE_BACK = -deskHeading;
const SCREEN = "#2f3a3d", LIT = { hex: "#9ec6bd", emissive: true } as const, PAPER = "#f4eee0", INK = "#2a2520", GOLD = "#d9a441";

function deskFor(a: OfficeArea, p: Person, x: number, z: number, toward: 1 | -1, aisleX: number, station: string, index: number): InteriorSeat {
  const chairId = `kit/office/desk-${index}`, spec = deskSpec(false, false);
  a.m.tag(p.id);
  desk(a.m, x, z, false, false, toward, chairId);
  a.m.tag(a.owner);
  const sz = z - toward * spec.seatOffset, heading = toward * deskHeading, s = Math.sin(heading);
  const side = Math.abs(s) > .3 ? Math.sign((aisleX - x) * -s) || 1 : 1;
  const rolling = rollingChair("office-chair", [x, FLOOR, z - toward * spec.chairOffset], heading, spec.chairScale, side, chairId);
  const seatTop = FLOOR + rolling.cushion;
  const rest: RestTag = { kind: "desk", floor: rolling.cushion, top: spec.deskTop - seatTop, front: spec.front };
  return { p, x, z: sz, at: [x, 0, sz], aisleX, seated: true, seatTop, station, doing: station, ...(toward < 0 && { heading: FACE_BACK }), chair: rolling, rest };
}

// `count` places `step` apart centred on 0.
const row = (count: number, step: number): number[] => Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * step);
// How many desks a row across the room holds, clear of the walls.
const across = (w: number): number => Math.max(1, Math.floor((w - 1.2) / STRIDE));

// Screens along the back wall, lit, with the day's front pages pinned between them.
function wireWall(m: MeshSink, w: number, back: number): void {
  for (const [i, x] of row(Math.max(1, Math.min(4, Math.floor((w - 1) / 1.6))), 1.6).entries()) {
    if (i % 2) {
      if (fitFixture(m, "proof", x, 1.1, back + .04, .9, 1.15, .04)) continue;
      m.box(x, 1.1, back + .04, .9, 1.15, .03, PAPER);
      m.box(x, 1.55, back + .06, .7, .12, .02, INK);
      continue;
    }
    if (fitFixture(m, "wire-screen", x, 1.05, back + .06, 1.25, .78, .08)) continue;
    m.box(x, 1.05, back + .05, 1.25, .78, .06, SCREEN);
    m.box(x, 1.1, back + .09, 1.12, .66, .02, LIT);
  }
}

/** A newsroom: desks two by two, face to face in pods, one to each person, the wire screens on the back wall. */
function pods(a: OfficeArea, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = a, seats: InteriorSeat[] = [];
  wireWall(m, w, back);
  const deep = front - back >= 3.6, perRow = across(w), perPod = deep ? perRow * 2 : perRow;
  const pods = Math.max(1, Math.ceil(people.length / perPod)), first = back + (deep ? 1.95 : 1.4), step = deep ? 3.1 : 2.2;
  for (let k = 0; k < pods; k++) {
    const own = people.slice(k * perPod, (k + 1) * perPod), zc = Math.min(first + k * step, front - (deep ? 1.25 : .2));
    const rows = deep ? [own.slice(0, Math.ceil(own.length / 2)), own.slice(Math.ceil(own.length / 2))] : [own];
    const wide = Math.max(...rows.map((r) => r.length)), half = wide * STRIDE / 2, end = (x: number): number =>
      x < 0 ? Math.max(-w / 2 + .35, -half - .5) : Math.min(w / 2 - .35, half + .5);
    rug(m, 0, zc, wide * STRIDE + .6, deep ? 3.2 : 2, "#8fa3a7");
    rows.forEach((members, r) => {
      const xs = row(members.length, STRIDE), toward = deep && r ? -1 : 1, z = deep ? zc + (r ? POD : -POD) : zc;
      // The far side walks round the pod's end; the near side straight out.
      members.forEach((p, i) => seats.push(deskFor(a, p, xs[i]!, z, toward, toward > 0 && deep ? end(xs[i]!) : xs[i]!, "writing", seats.length)));
    });
  }
  if (w > perRow * STRIDE + 2.2) plant(m, w / 2 - .45, back + .45);
  return seats;
}

/** A private office: its own desk facing the door, two visitors' chairs before it, a bookcase and a plant. */
function privateOffice(a: OfficeArea, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back } = a, xs = row(Math.max(1, people.length), 2.6), z = back + 1.55;
  if (!fitFixture(m, "bookcase", -w / 2 + .3, FLOOR, back + 1.4, 1.8, 1.9, .4, 0)) {
    m.box(-w / 2 + .3, FLOOR, back + 1.4, .4, 1.9, 1.8, "#7a5236");
    for (const y of [.55, 1, 1.45]) m.box(-w / 2 + .32, FLOOR + y, back + 1.4, .34, .26, 1.6, y > 1 ? "#a8432f" : "#c7a35a");
  }
  plant(m, w / 2 - .45, back + .45);
  return people.map((p, i) => {
    const x = xs[i]!;
    rug(m, x, z + .7, 2.4, 2.2, "#9c4a3e");
    for (const side of [-.45, .45]) chair(m, x + side, z + 1.05, "#6d8c88", FACE_BACK);
    return deskFor(a, p, x, z, 1, x + (x > -w / 2 + 2 ? -1.1 : 1.1), "editing", i);
  });
}

/** A production room: the board wall across the back, the edition's pages pinned on it and its screens over them, and
 *  the desks facing it. */
function board(a: OfficeArea, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = a, span = w - .9;
  m.box(0, .6, back + .05, span, 1.75, .06, INK);
  const pages = Math.max(2, Math.floor(span / .75));
  for (const [i, x] of row(pages, span / pages).entries())
    for (const y of [.75, 1.45]) {
      const paper = (i + Math.round(y)) % 5 === 3 ? GOLD : PAPER;
      if (!fitFixture(m, "proof", x, y, back + .093, span / pages - .16, .55, .02, deskHeading, { paper }))
        m.box(x, y, back + .09, span / pages - .16, .55, .02, paper);
    }
  m.box(-span / 2 + .3, 1.95, back + .1, .3, .3, .02, { hex: "#a91d1d", emissive: true });
  const z = Math.min(back + 2.35, front - .9), xs = row(people.length, STRIDE);
  return people.map((p, i) => deskFor(a, p, xs[i]!, z, -1, xs[i]!, "laying out", i));
}

/** A research desk: archive shelves of boxed packets along the back wall, the lead board on the side wall, and the
 *  desks facing the shelves. */
function research(a: OfficeArea, people: readonly Person[]): InteriorSeat[] {
  const { m, w, back, front } = a;
  for (const x of row(Math.max(1, Math.floor((w - .8) / 1.5)), 1.5)) {
    if (fitFixture(m, "stock-shelves", x, FLOOR, back + .3, 1.4, 1.8, .45)) continue;
    m.box(x, FLOOR, back + .3, 1.4, 1.8, .45, "#9c8466");
    for (const y of [.5, 1, 1.5]) m.box(x, FLOOR + y, back + .36, 1.2, .3, .34, y === 1 ? "#cdb27a" : "#b5735a");
  }
  if (!fitFixture(m, "proof", w / 2 - .06, 1.05, (back + front) / 2, 1.8, 1, .06, Math.PI)) {
    m.box(w / 2 - .06, 1.05, (back + front) / 2, .04, 1, 1.8, "#c49a6c");
    for (const dz of [-.6, 0, .6]) m.box(w / 2 - .09, 1.15 + (dz ? .15 : -.1), (back + front) / 2 + dz, .02, .3, .4, PAPER);
  }
  const z = Math.min(back + 2.2, front - .9), xs = row(people.length, STRIDE);
  return people.map((p, i) => deskFor(a, p, xs[i]!, z, -1, xs[i]!, "researching", i));
}

/** A conference room: one long table with a chair for everyone the room holds round it and a screen on the back wall;
 *  its own people take the first chairs, and whoever comes for a meeting sits at the rest. The table stands against
 *  one end wall with a chair at its head, so a walkway round its other end reaches the chairs along its far side. */
function table(a: OfficeArea, people: readonly Person[]): OfficeFurnished {
  const { m, w, back, front } = a, side = Math.max(2, Math.floor((w - 2.4) / .8)), length = side * .8 + .2;
  const zc = Math.max(back + 2, Math.min(front - 1.35, (back + front) / 2 + .2)), cx = -w / 2 + HEAD + length / 2;
  if (!fitFixture(m, "wire-screen", 0, .96, back + .2, Math.min(2.95, w - .8), .94, .11)) {
    m.box(0, .96, back + .2, Math.min(2.95, w - .8), .94, .09, "#546266");
    m.box(0, 1.01, back + .26, Math.min(2.72, w - 1), .78, .04, { hex: "#edf0e4", emissive: true });
  }
  if (!kitTable(m, "dining-table", cx, zc, length, 1.25, .93, "#c69d6d")) {
    m.ground(cx, zc, length + 1.6, 3.1, .146, "#8fa89d");
    for (const x of [cx - length / 2 + .3, cx + length / 2 - .3]) m.box(x, FLOOR, zc, .3, .69, .7, "#765d48");
    m.box(cx, .83, zc, length, .1, 1.25, "#c69d6d");
  } else rug(m, cx, zc, length + 1.6, 3.1, "#8fa89d");
  const places: [number, number, number][] = [
    ...row(side, .8).flatMap((x): [number, number, number][] => [[cx + x, zc - 1, deskHeading], [cx + x, zc + 1, FACE_BACK]]),
    [cx - length / 2 - .5, zc, 0],
  ];
  for (const [x, z, heading] of places) chair(m, x, z, "#6d8c88", heading);
  const sit = ([x, z, heading]: [number, number, number]): GuestPlace => ({ at: [x, chairTop - robotSeatHeight, z], heading, seated: true });
  const seats = people.slice(0, places.length).map((p, i): InteriorSeat => {
    const [x, z, heading] = places[i]!;
    return { p, x, z, at: [x, 0, z], aisleX: x, seated: true, station: "meeting", heading };
  });
  return { seats, guests: places.slice(seats.length).map(sit) };
}
// Room from the end wall to the table: the head chair and a hand's breadth behind it.
const HEAD = 1;

/** Furnishes a room that asks for an office set; undefined for any other room. */
export function furnishOfficeSet(a: OfficeArea, room: PlanRoom): OfficeFurnished | undefined {
  if (!isOfficeSet(room)) return undefined;
  switch (room.set) {
    case "pods": return { seats: pods(a, room.people), guests: [] };
    case "private": return { seats: privateOffice(a, room.people), guests: [] };
    case "board": return { seats: board(a, room.people), guests: [] };
    case "research": return { seats: research(a, room.people), guests: [] };
    default: return table(a, room.people);
  }
}
