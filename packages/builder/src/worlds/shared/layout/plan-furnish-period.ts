// The rooms of an older town house or flat on a real footprint, by the set a room asks for: a front room with its
// hearth on the party wall, a back room as kitchen-diner or dining room, a souterrain kitchen, a narrow galley
// kitchen, a study, an attic under the roof trusses, and the closets carved off the hall (a WC with its little hand
// basin, a shower room). Same coordinates as plan-furnish.ts: interior metres about the room's centre, the back wall
// at `back`, the door side toward +z. Every piece of furniture that stands on the floor claims its rectangle and is
// only set down where the room holds it clear of the walls, the door's walk and every other piece.
import { sofa } from "./sofa.ts";
import { homeSeat, homeStand, type HomePlace } from "./home-place.ts";
import type { MeshSink } from "./city-solids.ts";
import { plant, rug } from "./city-interiors.ts";
import { books, diningChair, floorLamp, picture, roundTable, table as woodTable, tableLamp } from "./furniture-detail.ts";
import { fridge, kitchenRun, tableThings } from "./kitchen-detail.ts";
import type { InteriorFinish, PlanRoom, Point3 } from "./interior-types.ts";
import { hearthPiece } from "./finish-pieces.ts";
import type { Block, RoomWalk } from "./plan-standing.ts";
import { fitFixture, kitAt, kitTable } from "./kit-furnish.ts";
import { placeFixture } from "./interior-kit.ts";
import { MODEL_PER_METRE as M } from "./vehicle-sizes.ts";

const FLOOR = .14, GAP = .05, WOOD = "#7a5236", DARK = "#4d3426", MARBLE = "#e6e0d4", CLOTH = "#8c3f3a";
const PORCELAIN = "#f1efe6", GLASS = "#b9d3d6", STEEL = "#8d9f9d";

export interface PeriodArea { m: MeshSink; w: number; d: number; back: number; front: number; walk?: RoomWalk | undefined; residents?: number }

/** The floor rectangles of a room's furniture: each piece set down only where it stays inside the room and clear of
 * the others. */
export class Floorplan {
  readonly homePlaces: HomePlace[] = [];
  readonly blocks: Block[] = [];
  private readonly area: PeriodArea;
  constructor(area: PeriodArea) { this.area = area; }
  /** Whether a piece `w` by `d` centred at (x, z) fits; `deep` lets it stand in the clear strip by the door side, as
   * long as it keeps to an end wall away from the door. */
  fits(x: number, z: number, w: number, d: number, deep = false): boolean {
    const { w: rw, d: rd, back, front, walk } = this.area, l = x - w / 2, r = x + w / 2, n = z - d / 2, f = z + d / 2;
    const reach = deep && (!walk || Math.min(Math.abs(l - walk.door[0]), Math.abs(r - walk.door[0])) > 1.3) ? rd / 2 - .15 : front;
    if (l < -rw / 2 + GAP || r > rw / 2 - GAP || n < back + .02 || f > reach) return false;
    return !this.blocks.some(([bl, br, bn, bf]) => l < br + GAP && r > bl - GAP && n < bf + GAP && f > bn - GAP);
  }
  /** Sets a piece down where it fits and draws it; false where it does not. */
  place(x: number, z: number, w: number, d: number, draw: () => void, deep = false): boolean {
    if (!this.fits(x, z, w, d, deep)) return false;
    this.blocks.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]);
    draw();
    return true;
  }
}

export interface PeriodFurnished { label: string; blocks: Block[]; homePlaces: HomePlace[] }

const SETS = new Set(["front", "front-piano", "dining", "diner", "souterrain", "galley", "study", "attic", "attic-studio"]);
/** Whether a room is furnished here: a closet, an attic or a room asking for one of these sets. */
export const isPeriodRoom = (room: PlanRoom): boolean => !!room.closet || room.type === "wc" || room.type === "attic" || SETS.has(room.set ?? "");

/** Furnishes a period room; the caller has checked isPeriodRoom. */
export function furnishPeriod(area: PeriodArea, room: PlanRoom, finish: InteriorFinish | undefined): PeriodFurnished {
  const plan = new Floorplan(area), tiles = finish?.tiles ?? "#e8eef0", beams = finish?.beams ?? "#5a4030";
  // The door's side of the room, so a room's work and its table keep to either end.
  const side = (area.walk?.door[0] ?? 1) < 0 ? -1 : 1;
  if (room.type === "wc" || (room.closet && room.type !== "bath")) wc(area, plan, tiles);
  else if (room.closet) shower(area, plan, tiles, side);
  else switch (room.type === "attic" ? room.set ?? "attic" : room.set) {
    case "front": case "front-piano": front(area, plan, room.set === "front-piano", side, finish); break;
    case "dining": dining(area, plan, side); break;
    case "diner": counter(area, plan, side, tiles, Math.min(3.2, area.w * .4)); table(area, plan, -side, 1.7); break;
    case "souterrain": counter(area, plan, side, tiles, Math.min(2.4, area.w * .4)); table(area, plan, -side, 2.1); break;
    case "galley": counter(area, plan, side, tiles, area.w - 1.1); table(area, plan, -side, 1.1); break;
    case "study": study(area, plan, side); break;
    case "attic-studio": attic(area, plan, beams, true); break;
    default: attic(area, plan, beams, false);
  }
  return { label: room.name, blocks: plan.blocks, homePlaces: plan.homePlaces };
}

// Wall tiles along the back wall from x0 to x1, from the counter up.
const tileWall = (m: MeshSink, x0: number, x1: number, back: number, y: number, h: number, tiles: string): void =>
  m.box((x0 + x1) / 2, y, back + .02, Math.abs(x1 - x0), h, .03, tiles);

// A closet WC: the pan against the back wall, the cistern over it, the little hand basin (fonteintje) on the side
// wall by the door, tiles halfway up.
function wc({ m, w, d, back }: PeriodArea, plan: Floorplan, tiles: string): void {
  m.ground(0, 0, w - .1, d - .1, .148, "#cfd6d2");
  tileWall(m, -w / 2, w / 2, back, FLOOR, .85, tiles);
  for (const x of [-w / 2 + .02, w / 2 - .02]) m.box(x, FLOOR, 0, .03, .85, d - .1, tiles);
  plan.place(0, back + .36, .42, .62, () => pan(m, 0, back));
  const x = w / 2 - .2;
  plan.place(x, back + .95, .26, .32, () => {
    m.box(x, .78, back + .95, .26, .14, .32, PORCELAIN);
    m.box(x + .09, .95, back + .95, .03, .12, .03, STEEL);
  });
}

// A toilet against the back wall: the kit's pan and cistern, or porcelain blocks while the kit is not in.
function pan(m: MeshSink, x: number, back: number): void {
  if (kitAt(m, "toilet", x, back + .35, Math.PI / 2, { id: "kit/toilet", scale: [1, M, 1] })) return;
  m.box(x, FLOOR, back + .4, .38, .38 * M, .52, PORCELAIN);
  m.box(x, FLOOR + .36 * M, back + .1, .44, .42 * M, .16, PORCELAIN);
}

// A shower room: the tray and its glass screen in the far back corner, the pan beside it and the basin by the door.
function shower({ m, w, d, back }: PeriodArea, plan: Floorplan, tiles: string, side: number): void {
  m.ground(0, 0, w - .1, d - .1, .148, "#c9d3d0");
  tileWall(m, -w / 2, w / 2, back, FLOOR, 1.4 * M, tiles);
  const tx = -side * (w / 2 - .5);
  plan.place(tx, back + .5, .9, .9, () => {
    if (kitAt(m, "shower", tx, back + .47, Math.PI / 2, { id: "kit/shower", scale: [1, M, 1] })) return;
    m.box(tx, FLOOR, back + .5, .9, .06 * M, .9, PORCELAIN);
    m.box(tx + side * .45, FLOOR, back + .5, .03, 1.5 * M, .9, GLASS);
    m.box(tx, FLOOR + 1.6 * M, back + .08, .14, .05 * M, .14, STEEL);
  });
  const px = side * (w / 2 - .4);
  plan.place(px, back + .36, .42, .62, () => pan(m, px, back));
  const bx = side * (w / 2 - .27);
  plan.place(bx, back + 1.25, .42, .5, () => {
    plan.homePlaces.push(homeStand(side * (w / 2 - .70), back + 1.25, side > 0 ? 0 : Math.PI, false, { kind: "stand", act: "freshen", top: .85 * M, front: .22 }));
    const at: Point3 = [side * (w / 2 - .2), FLOOR, back + 1.25], heading = side > 0 ? Math.PI : 0;
    if (placeFixture(m, "basin", at, heading, { id: "kit/basin", scale: [.75, M, .8] })) {
      placeFixture(m, "basin-water", at, heading, { figure: "kit/basin/on", scale: [.75, M, .8] });
      return;
    }
    m.box(bx, FLOOR + .65 * M, back + 1.25, .42, .2 * M, .5, PORCELAIN);
    m.box(side * (w / 2 - .03), FLOOR + 1.05 * M, back + 1.25, .03, .6 * M, .45, GLASS);
  });
}

// The hearth on the party wall: a marble mantel with a gilt mirror over it (or the piece the finish stands there: a
// tiled stove, a wall unit), armchairs either side facing each other, a low table on a rug, a bookcase at the far end
// and, in a wide room, a sofa along the far end wall or a grand piano.
function front({ m, w, back, front: limit }: PeriodArea, plan: Floorplan, piano: boolean, side: number, finish?: InteriorFinish): void {
  const piece = hearthPiece(finish, w);
  if (piece) plan.place(0, back + piece.d / 2 + .02, piece.w, piece.d, () => piece.draw(m, 0, back));
  else plan.place(0, back + .21, 1.6, .36, () => {
    m.box(0, FLOOR, back + .19, 1.6, 1.08, .36, MARBLE);
    m.box(0, FLOOR, back + .3, .72, .62, .16, "#2b2522");
    m.box(0, 1.32, back + .05, 1.2, 1.25, .05, "#c9a85c");
    m.box(0, 1.37, back + .08, 1.02, 1.1, .02, "#d7e2e2");
  });
  const deep = limit - back;
  for (const s of [-1, 1]) {
    const x = s * 1.3, z = back + Math.min(1, deep - .4);
    plan.place(x, z, .78, .78, () => {
      plan.homePlaces.push(homeSeat(x, .56, z, s > 0 ? Math.PI : 0, .39, x, { kind: "chair" }));
      if (fitFixture(m, "armchair", x, FLOOR, z, .78, .84 * .42 / .44, .78, s > 0 ? Math.PI : 0, { cushion: CLOTH })) return;
      m.box(x, FLOOR, z, .78, .42, .78, CLOTH);
      m.box(x + s * .32, .56, z, .14, .5, .78, "#6f2f2b");
    });
  }
  if (deep >= 1.6) plan.place(0, back + 1.05, .9, .5, () => {
    rug(m, 0, back + 1.05, Math.min(2.4, w - 1), Math.min(1.5, deep - .5), "#7d4f5a");
    if (!kitTable(m, "coffee-table", 0, back + 1.05, .9, .5, FLOOR + .3, WOOD)) m.box(0, FLOOR, back + 1.05, .9, .3, .5, WOOD);
  });
  const far = -side;
  const bx = far * (w / 2 - .25);
  plan.place(bx, back + .95, .36, 1.5, () => {
    if (fitFixture(m, "bookcase", bx, FLOOR, back + .95, 1.5, 1.9, .36, far > 0 ? Math.PI : 0)) return;
    m.box(bx - far * .16, FLOOR, back + .95, .04, 1.9, 1.5, DARK);
    for (const y of [0, .48, .96, 1.44, 1.86]) m.box(bx, FLOOR + y, back + .95, .36, .04, 1.5, DARK);
    for (const z of [-1, 1]) m.box(bx, FLOOR, back + .95 + z * .73, .36, 1.9, .04, DARK);
    for (const [i, y] of [.04, .52, 1, 1.48].entries()) shelfBooks(m, bx, back + .95, FLOOR + y, far, i);
  });
  plan.place(side * (w / 2 - .4), back + .4, .5, .5, () => plant(m, side * (w / 2 - .4), back + .4, 0, .9));
  const lx = side * 1.95, lz = back + Math.min(1, deep - .4) - .3;
  plan.place(lx, lz, .34, .34, () => floorLamp(m, lx, lz));
  if (piano) {
    // The body with its lid down, the keyboard toward the room and the bench before it.
    const px = far * (w / 2 - 1.35), pz = back + 1, body = pz - .25;
    if (plan.place(px, pz, 1.5, 1.9, () => {
      if (kitAt(m, "piano", px, body)) {
        fitFixture(m, "stool", px, FLOOR, pz + .75, .7, .46, .32);
        return;
      }
      m.box(px, .72, body, 1.45, .3, 1.25, "#1f1b1a");
      for (const dx of [-.55, .55]) m.box(px + dx, FLOOR, body + .45, .08, .6, .08, "#1f1b1a");
      m.box(px, FLOOR, body - .5, .08, .6, .08, "#1f1b1a");
      m.box(px, FLOOR, pz + .75, .7, .46, .32, "#1f1b1a");
    })) return;
  }
  const sx = far * (w / 2 - .5), sz = back + 2.1;
  plan.place(sx, sz, .9, 2, () => {
    plan.homePlaces.unshift(...sofa(m, sx, sz, 2, .54, far > 0 ? Math.PI : 0));
  }, true);
}

// A long table under a lamp, chairs down its sides, a sideboard on the party wall and a tall cupboard (kabinet).
function dining(area: PeriodArea, plan: Floorplan, side: number): void {
  const { m, w, back, front: limit } = area;
  const length = Math.min(2.6, w - 2.2), z = back + Math.max(1.15, (limit - back) / 2);
  const free = plan.place(0, z, length + 1, 2, () => {
    woodTable(m, 0, z, length, .95, .78, WOOD, DARK);
    tableThings(m, 0, z, .78);
    for (const x of chairs(length)) for (const s of [-1, 1]) seat(plan, m, x, z + s * .72, s, s < 0 ? (Math.sign(x) || 1) * (length / 2 + .35) : x);
  });
  if (!free) table(area, plan, -side, 1.8);
  const sx = side * (w / 2 - 1.3);
  plan.place(sx, back + .28, 1.6, .5, () => {
    if (!fitFixture(m, "wardrobe", sx, FLOOR, back + .28, 1.6, .9, .5, Math.PI / 2, { door: WOOD, carcass: DARK })) {
      m.box(sx, FLOOR, back + .28, 1.6, .9, .5, DARK);
      for (const dx of [-.4, .4]) m.box(sx + dx, FLOOR + .45, back + .535, .02, .1, .02, "#a8894f");
    }
    tableLamp(m, sx + .5, FLOOR + .9, back + .28);
    picture(m, sx - .1, 1.75, back, 1, .7, "#6b4a32", 1);
  });
  const cx = -side * (w / 2 - .45);
  plan.place(cx, back + .35, .8, .6, () => {
    if (fitFixture(m, "wardrobe", cx, FLOOR, back + .35, .8, 2.12, .6, Math.PI / 2, { door: DARK, carcass: WOOD, handle: "#a8894f" })) return;
    m.box(cx, FLOOR, back + .35, .8, 2, .6, "#5b3b2a");
    m.box(cx, FLOOR + 2, back + .35, .9, .12, .66, "#4a2f22");
  });
}

const chairs = (length: number): number[] => {
  const count = Math.max(1, Math.floor(length / .7));
  return Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * length / count);
};

// A dining chair whose back is on the side `s` (+1 toward +z).
function seat(plan: Floorplan, m: MeshSink, x: number, z: number, s: number, aisleX = x): void {
  plan.homePlaces.push(homeSeat(x, .52, z, -s * Math.PI / 2, .22, aisleX, { kind: "table", top: .26 }));
  diningChair(m, x, z, -s * Math.PI / 2, "#7a5236", "#b5875b");
}

// A dining chair at the end `dx` (-1 or +1) of a table.
function endSeat(plan: Floorplan, m: MeshSink, x: number, z: number, dx: number, wood: string): void {
  const heading = dx > 0 ? Math.PI : 0;
  plan.homePlaces.push(homeSeat(x, .52, z, heading, .22, x, { kind: "table", top: .26 }));
  diningChair(m, x, z, heading, wood, "#b5875b");
}

// A kitchen counter along the back wall from the door's end, the fridge at that end, the hob and sink on it and tiles
// above it.
function counter({ m, w, back }: PeriodArea, plan: Floorplan, side: number, tiles: string, run: number): void {
  // A hair off the side wall, so the fit test never loses the fridge to rounding.
  const fx = side * (w / 2 - .41);
  plan.place(fx, back + .4, .7, .7, () => fridge(m, fx, back + .05, .7, 1.7, .7));
  const length = Math.max(.9, Math.min(run, w - 1.9)), cx = side * (w / 2 - .85 - length / 2);
  plan.place(cx, back + .35, length, .64, () => {
    kitchenRun(m, { x: cx, back: back + .02, length, carcass: "#3f5a66", worktop: "#c49a66", sink: true, hob: true, side: -side });
    // The cook stands before the hob, the worktop's face a step ahead.
    plan.homePlaces.push(homeStand(cx - side * (length / 2 - .4), back + .9, -Math.PI / 2, true, { kind: "stove", top: .9 * M, front: .26 }));
    tileWall(m, cx - length / 2, cx + length / 2, back, FLOOR + .9 * M, .62 * M, tiles);
    groutLines(m, cx - length / 2, cx + length / 2, back, FLOOR + .9 * M, .62 * M);
  });
}

// A table toward the room's end `s` (-1 or +1) with chairs round it: in the middle of the room where it is deep
// enough, else against the back wall with chairs on its other three sides.
function table(area: PeriodArea, plan: Floorplan, s: number, length: number): void {
  const { m, w, back, front: limit } = area, deep = limit - back, size = Math.min(length, w / 2 - 1.6);
  if (size < .7) { bistro(area, plan, s); return; }
  const x = s * (w / 2 - .1 - (size + 1.1) / 2), z = deep >= 2.5 ? back + deep / 2 + .2 : back + .55, against = deep < 2.5;
  if (!plan.fits(x, against ? z + .25 : z, size + 1.1, against ? 1.5 : 2.1)) { bistro(area, plan, s); return; }
  plan.place(x, against ? z + .25 : z, size + 1.1, against ? 1.5 : 2.1, () => {
    woodTable(m, x, z, size, .85, .78, "#c69d6d", "#8a6a48");
    tableThings(m, x, z, .78, Math.round(size * 10));
    for (const cx of chairs(size)) {
      seat(plan, m, x + cx, z + .7, 1);
      if (!against) seat(plan, m, x + cx, z - .7, -1, x - s * (size / 2 + .6));
    }
    for (const dx of [-1, 1]) endSeat(plan, m, x + dx * (size / 2 + .3), z, dx, "#8a6a48");
  });
}

// A small round table with a chair either side, where a room has no space for a long one: toward its end `s`, else
// in its middle, just short of the door's strip. A household of three has a chair behind it too.
function bistro({ m, w, back, front: limit, residents = 0 }: PeriodArea, plan: Floorplan, s: number): void {
  const z = limit - .5;
  for (const x of [s * (w / 4), 0]) if (plan.place(x, z, 2, .9, () => {
    roundTable(m, x, z, .42, .78, "#c69d6d", "#8a6a48");
    tableThings(m, x, z, .78, 1);
    for (const dx of [-1, 1]) endSeat(plan, m, x + dx * .72, z, dx, WOOD);
  })) {
    // The cook at the counter keeps a step behind that chair.
    const behind = z - .74;
    if (residents > 2 && behind - .23 > back + 1.2) plan.place(x, behind, .5, .45, () => seat(plan, m, x, behind, -1, x - (s || 1) * 1.1));
    return;
  }
}

// A writing desk under the window at the far end, its chair, bookcases along the back wall.
function study({ m, w, back }: PeriodArea, plan: Floorplan, side: number): void {
  const dx = -side * (w / 2 - .75);
  plan.place(dx, back + .45, 1.3, .75, () => {
    fitFixture(m, "curtains", dx, .81, back + .053, 1.3, 1.58, .086);
    if (!fitFixture(m, "desk", dx, FLOOR, back + .45, 1.3, .66, .7)) {
      m.box(dx, .74, back + .45, 1.3, .06, .7, WOOD);
      for (const s of [-1, 1]) m.box(dx + s * .5, FLOOR, back + .45, .22, .6, .62, DARK);
    }
    m.box(dx, .8, back + .3, .4, .04, .3, "#e8e0c8");
    tableLamp(m, dx - .45, .8, back + .2);
  });
  plan.place(dx, back + 1.25, .5, .5, () => seat(plan, m, dx, back + 1.2, 1));
  for (const x of [0, side * 1.1]) plan.place(x, back + .22, 1, .36, () => {
    if (fitFixture(m, "bookcase", x, FLOOR, back + .22, 1, 1.9, .36)) return;
    m.box(x, FLOOR, back + .04, 1, 1.9, .04, DARK);
    for (const y of [0, .5, 1, 1.5, 1.86]) m.box(x, FLOOR + y, back + .2, 1, .04, .34, DARK);
    for (const s of [-1, 1]) m.box(x + s * .48, FLOOR, back + .2, .04, 1.9, .34, DARK);
    for (const [i, y] of [.04, .54, 1.04, 1.54].entries()) books(m, x - .44, x + .44, FLOOR + y, back + .21, .26, .36, i * 3 + Math.round(x * 7));
  });
  plan.place(side * (w / 2 - .4), back + .4, .5, .5, () => plant(m, side * (w / 2 - .4), back + .4, 0, .9));
}

// An attic under its roof trusses: the rafters coming down to the knee wall on its outer side, the posts under their
// purlin, and either sea chests and crates in store or a guest bed and a desk under the skylight.
function attic({ m, w, back }: PeriodArea, plan: Floorplan, beams: string, studio: boolean): void {
  for (let x = -w / 2 + .5; x <= w / 2 - .4; x += 1.2) {
    m.face([[x - .07, .55, back], [x + .07, .55, back], [x + .07, 1.85, back + 1.15], [x - .07, 1.85, back + 1.15]], beams);
    plan.place(x, back + 1.2, .16, .16, () => m.box(x, FLOOR, back + 1.2, .14, 1.71, .14, beams));
  }
  m.box(0, 1.85, back + 1.2, w - .3, .12, .12, beams);
  if (studio) {
    const bx = -w / 2 + 1.35;
    plan.place(bx, back + .52, 2.1, 1, () => {
      if (fitFixture(m, "bed", bx, FLOOR, back + .5, .95, .82, 2, Math.PI, { duvet: "#80a4ad" })) return;
      m.box(bx, FLOOR, back + .5, 2, .3, .95, "#9a7258");
      m.box(bx, .44, back + .5, 1.9, .14, .88, "#e9dcc0");
      m.box(bx + .4, .58, back + .5, 1.1, .05, .9, "#80a4ad");
    });
    const dx = w / 2 - .9;
    plan.place(dx, back + .4, 1.2, .62, () => {
      if (fitFixture(m, "desk", dx, FLOOR, back + .4, 1.2, .63, .6, Math.PI / 2, { top: WOOD })) {
        fitFixture(m, "picture", dx - .3, .77, back + .35, .45, .32, .04);
        return;
      }
      m.box(dx, .72, back + .4, 1.2, .05, .6, WOOD);
      for (const s of [-1, 1]) m.box(dx + s * .5, FLOOR, back + .4, .06, .58, .55, DARK);
      m.box(dx - .3, .77, back + .35, .45, .32, .04, "#d9c9a3");
    });
    return;
  }
  const goods: [number, number, number, number, string][] = [[-w / 2 + .6, .9, .5, .55, "#6b4a32"], [-w / 2 + 1.5, .6, .6, .45, "#b8935f"],
    [w / 2 - .6, .9, .55, .6, "#5a3d2b"], [w / 2 - 1.45, .55, .55, .4, "#c19a66"], [0, .7, .5, .5, "#a9865c"]];
  for (const [x, width, depth, height, color] of goods) plan.place(x, back + .35, width, depth, () => {
    if (fitFixture(m, "trunk", x, FLOOR, back + .35, width, height + .04, depth, Math.PI / 2, { wood: color })) return;
    m.box(x, FLOOR, back + .35, width, height, depth, color);
    m.box(x, FLOOR + height, back + .35, width + .03, .04, depth + .03, "#3e2c20");
  });
}

// Books along a bookcase standing on an end wall (its spines toward the room, across x), on the shelf at y.
function shelfBooks(m: MeshSink, x: number, z: number, y: number, far: number, seed: number): void {
  for (let i = 0, at = z - .68; at < z + .66; i++) {
    const w = .028 + (i * 7 + seed) % 5 * .007, h = .3 + (i * 5 + seed) % 4 * .03;
    if (at + w > z + .68) break;
    m.box(x + far * .01, y, at + w / 2, .26, h, w * .94, ["#8f5f4b", "#6d7d6a", "#b8935f", "#3f5a66", "#a34e3c", "#d8c9a3"][(i * 3 + seed) % 6]!);
    at += w + ((i + seed) % 9 === 4 ? .06 : .002);
  }
}

// The grout between wall tiles over a counter, every 15 cm each way.
function groutLines(m: MeshSink, x0: number, x1: number, back: number, y: number, h: number): void {
  const grout = "#c9c6bc";
  for (let x = x0 + .15; x < x1 - .05; x += .15) m.box(x, y, back + .037, .006, h, .002, grout);
  for (let yy = y + .15; yy < y + h - .05; yy += .15) m.box((x0 + x1) / 2, yy, back + .037, x1 - x0, .006, .002, grout);
}
