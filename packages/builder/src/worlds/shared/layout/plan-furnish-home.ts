// The rooms of a home on a real footprint: a living room, kitchen, bedroom and bathroom at their usual size where the
// room holds them, a smaller set where it does not, and shelves and plants in a large one. Same coordinates as
// plan-furnish.ts: interior metres about the room's centre, back wall at `back`, the door side clear beyond `front`.
import { sofa } from "./sofa.ts";
import { homeSeat, homeStand, type HomePlace } from "./home-place.ts";
import type { MeshSink } from "./city-solids.ts";
import { bedEdges, bedPillows, bedQuilt, modernBedding } from "./city-beds.ts";
import { furnishRoom, kitchen, living, plant, rug } from "./city-interiors.ts";
import type { Bed, InteriorPlace, InteriorSeat, PlanRoom, Point3 } from "./interior-types.ts";
import type { GuestPlace } from "./indoor-walk.ts";
import { furnishPeriod, isPeriodRoom } from "./plan-furnish-period.ts";
import { books, diningChair, floorLamp, legs, table, tableLamp } from "./furniture-detail.ts";
import { fridge, kitchenRun, tableThings } from "./kitchen-detail.ts";
import { standingSpots } from "./plan-standing.ts";
import { fitFixture, kitAt, kitBathroom, kitBed, kitchenWork } from "./kit-furnish.ts";
import { mountedScreen, screenInset, wallScreen } from "./home-screen.ts";
import type { Block, RoomWalk, Spot } from "./plan-standing.ts";
import { MODEL_PER_METRE as M } from "./vehicle-sizes.ts";

export const FLOOR = .14;
// `walk`: the room's door and the walk in from it, in the room's own metres (plan-standing.ts).
export interface PlanSlot { balcony?: boolean; index: number; i: number; width: number; depth: number; front: number; walk?: RoomWalk }
export interface PlanFurnished { apron?: number; label: string; seats: InteriorSeat[]; beds: Bed[]; guests?: GuestPlace[] | undefined; homePlaces?: HomePlace[] | undefined }
export interface Area { m: MeshSink; w: number; d: number; back: number; front: number }

const HOME = new Set(["living", "apartment", "kitchen", "bath", "bedroom", "wc", "attic"]);
const ROMAN_HOME = new Set(["living", "apartment", "kitchen", "bath", "bedroom", "storage"]);
// A room furnished as a home: the kit whose light is baked (room-light.ts).
export const isHomeRoom = (place: InteriorPlace, room: PlanRoom): boolean => place.cityArchitecture !== "roman" && HOME.has(room.type ?? "");

/** A home room's furniture, or undefined for any other room. */
export function furnishHome(area: Area, place: InteriorPlace, room: PlanRoom, slot: PlanSlot): PlanFurnished | undefined {
  const roman = place.cityArchitecture === "roman";
  if (!roman && !HOME.has(room.type ?? "")) return undefined;
  const romanShopRoom = roman && room.type === "storage" && /^(taberna|thermopolium|horreum)\b/i.test(room.name ?? "");
  if (roman && (place.kind !== "house" || !ROMAN_HOME.has(room.type ?? "") || romanShopRoom)) return undefined;
  const { m, w, back, front } = area, deep = front - back;
  if (roman) return furnishRoom(m, place, room, { index: slot.index, i: slot.i, x: 0, z: back + deep / 2, rw: w, far: back, outerRight: w / 2, roman });
  // Size the dining table for the residents of this flat, independent of other homes in the same building.
  const familyTable = () => (place.plan.floors[slot.index] ?? []).reduce(
    (n, r) => n + (r.type === "bedroom" ? (r.sleepers ?? r.people).length : 0), 0) >= 3;
  if (slot.balcony && room.set === "galley") {
    const homePlaces = kitchenWork(m, sink => {
      const length = Math.min(3, w - 1.8), left = -w / 2 + .75;
      fridge(sink, left + .35, back + .06, .7, 1.7, .7);
      kitchenRun(sink, { x: left + .8 + length / 2, back: back + .06, length, sink: true, hob: true, carcass: "#85a39a", worktop: "#eddfc5" });
      const z = area.d / 2 - .72;
      sink.figure("galley/table");
      table(sink, 0, z, .84, .85, .77, "#bc936c");
      sink.figure("galley/setting");
      tableThings(sink, 0, z, .77, slot.index);
      sink.figure(null);
      const chairs = [-1, 1].map(side => {
        const seat = side * .72, facing = side > 0 ? Math.PI : 0;
        sink.figure("galley/chairs");
        diningChair(sink, seat, z, facing, "#7a5236", "#b5875b");
        sink.figure(null);
        return homeSeat(seat, .52, z, facing, .22, seat, { kind: "table", top: .25 });
      });
      // Add a third chair on the aisle side of the table for three-person family meals.
      if (familyTable() && z - .68 > back + .95) {
        sink.figure("galley/chairs");
        diningChair(sink, 0, z - .68, Math.PI / 2, "#7a5236", "#b5875b");
        sink.figure(null);
        chairs.push(homeSeat(0, .52, z - .68, Math.PI / 2, .22, 0, { kind: "table", top: .25 }));
      }
      return chairs;
    // Step straight into the clear centre aisle between the counter and the dining table.
    }).map(p => ({ ...p, approach: [[p.at[0], FLOOR, 0] as Point3] }));
    return { label: room.name, seats: [], beds: [], homePlaces };
  }
  if (slot.balcony && room.type === "living" && w >= 6) {
    const x = -.5, z = -.16, aisleX = x + .8;
    m.figure("lounge/sofa");
    const homePlaces = sofa(m, x, z, 1.95, .54, 0).map(p => ({
      ...p, aisleX, approach: [[aisleX, FLOOR, p.at[2]] as Point3],
    }));
    m.figure(null);
    rug(m, x + 1, z, 1.85, 2.15, "#91aaa0");
    table(m, x + 1.65, z, .54, .98, .44, "#aa855f");
    books(m, x + 1.5, x + 1.72, .44, z - .18, .2, .05, 2);
    mountedScreen(m, w / 2 - .075, 0, Math.PI);
    pingPong(m, -w / 2 + 1.35, z);
    // The path to the side windows runs between the sofa arm and the hall wall.
    return { apron: .34, label: room.name, seats: [], beds: [], homePlaces };
  }
  if (slot.balcony && room.type === "bath" && room.closet && w >= 1.9) {
    // Line up shower, basin and toilet along the solid back plumbing wall so the side window stays completely open.
    m.ground(0, 0, w - .1, area.d - .1, .148, "#c9d3d0");
    m.box(0, FLOOR, back + .006, w - .08, 1.4 * M, .012, "#dfe6e0");
    const sx = -w / 2 + .48, bx = .16, tx = w / 2 - .34;
    if (!kitAt(m, "shower", sx, back + .47, Math.PI / 2, { id: "kit/shower", scale: [1, M, 1] }))
      m.box(sx, FLOOR, back + .5, .9, .06 * M, .9, "#f1ebd2");
    if (kitAt(m, "basin", bx, back + .22, Math.PI / 2, { id: "kit/basin", scale: [.75, M, .8] }))
      kitAt(m, "basin-water", bx, back + .22, Math.PI / 2, { figure: "kit/basin/on", scale: [.75, M, .8] });
    else m.box(bx, FLOOR + .65 * M, back + .22, .46, .2 * M, .38, "#f1ebd2");
    if (!kitAt(m, "toilet", tx, back + .35, Math.PI / 2, { id: "kit/toilet", scale: [1, M, 1] }))
      m.box(tx, FLOOR, back + .36, .4, .4 * M, .62, "#f1ebd2");
    return { label: room.name, seats: [], beds: [], homePlaces: [homeStand(bx, back + .48, -Math.PI / 2, false, { kind: "stand", act: "freshen", top: .8 * M, front: .24 })] };
  }
  if (isPeriodRoom(room)) {
    // A closet has no strip to keep clear: its door opens straight onto the hall.
    const closet = !!room.closet || room.type === "wc";
    let label = room.name;
    const homePlaces = kitchenWork(m, (sink) => {
      const period = furnishPeriod({ ...area, m: sink, front: closet ? area.d / 2 - .15 : front, walk: slot.walk }, room, place.finish);
      label = period.label;
      return period.homePlaces;
    });
    return { label, seats: [], beds: [], homePlaces };
  }
  if (room.type === "bedroom") return bedroom(area, room, slot.index + slot.i, slot.walk, slot.balcony);
  let homePlaces: HomePlace[];
  switch (room.type) {
    case "living": case "apartment":
      homePlaces = w >= 4.7 && deep >= 3.3 ? living(m, -.22, back + 1.5) : sitting(area, !!place.finish?.stove);
      if (room.type === "apartment" && w >= 8.5) counter(m, w / 2 - .5, back + .2, Math.min(deep - .6, 3.2), true);
      break;
    case "kitchen":
      homePlaces = kitchenWork(m, (sink) => w >= 4.5 && deep >= 3.3 ? kitchen(sink, .12, back + 2.02) : cooking({ ...area, m: sink }, familyTable()));
      // A gas water heater on the side wall away from the door, where the city has them.
      if (place.finish?.calefon && w >= 3) {
        const s = (slot.walk?.door[0] ?? 0) > 0 ? -1 : 1;
        kitAt(m, "calefon", s * (w / 2 - .15), back + 1.05, s > 0 ? Math.PI : 0);
      }
      break;
    default: homePlaces = [bathroom(area, slot.walk?.door[0] ?? 0, !!place.finish?.bidet)];
  }
  if (w >= 7) for (const z of [back + .4]) shelf(m, -w / 2 + 1.1, z, 1.6);
  if (w >= 6.5 && deep >= 4) plant(m, w / 2 - .45, front - .25, 0, 1.1);
  return { label: room.name, seats: [], beds: [], homePlaces };
}

const TEXTILES = ["#cc846f", "#80a4ad", "#b5aa72", "#82ad93", "#bf91a0", "#c69769"];

// The bed against the back wall, on the side away from the door where there is room for a night stand, a wardrobe and
// a rug where they fit; its people stand at its foot, or where the room lets each of them walk out past the others.
function bedroom({ m, w, back, front }: Area, room: PlanRoom, n: number, walk?: RoomWalk, balcony = false): PlanFurnished {
  const s = walk && walk.door[0] < 0 ? -1 : 1, z = back + (balcony ? 1.16 : 1.27), quilt = TEXTILES[n % TEXTILES.length]!;
  // Keep even the headboard (frame + 0.04m) inside very narrow bedrooms (e.g. w = 2.20m).
  let bw = room.people.length > 1 ? Math.min(1.86, Math.max(1.2, w - .18)) : 1.35, frame = bw + .13;
  let x = w >= frame + 2 ? s * (-w / 2 + frame / 2 + .6) : 0;
  if (balcony) x = 0;
  const bedBlocks = (bx: number, bf: number): Block[] => {
    const blocks: Block[] = [[bx - bf / 2, bx + bf / 2, z - 1.145, z + 1.145]];
    const open = s * bx + bf / 2;
    if (!balcony && w / 2 - open >= .8) blocks.push([s * (open + .4) - .3, s * (open + .4) + .3, back + .17, back + .73]);
    if (!balcony && w / 2 - open >= 1.9) blocks.push([s * (w / 2 - .45) - .34, s * (w / 2 - .45) + .34, back + .16, back + 1.34]);
    return blocks;
  };
  const idealAt = (bx: number, width: number): Spot[] => room.people.map((_, k): Spot =>
    [Math.max(-w / 2 + .35, Math.min(w / 2 - .35, bx - width / 2 + .45 + k * Math.min(1.04, width - .9))), z + 1.4 - k * .2]);
  let ideal = idealAt(x, bw);
  let spots = walk && room.people.length > 1 ? standingSpots(ideal, w, back, walk, bedBlocks(x, frame)) : undefined;
  // A narrow bedroom cannot hold a wide double bed and let both sleepers walk out past each other: fit a narrower
  // double against the wall away from the door so the door side stays passable.
  if (walk && room.people.length > 1 && !spots && w - .9 < bw) {
    const narrow = Math.max(1.2, Math.min(bw, w - .9)), narrowFrame = narrow + .13;
    const narrowX = s * (-w / 2 + narrowFrame / 2 + .06);
    const narrowIdeal = idealAt(narrowX, narrow);
    const narrowSpots = standingSpots(narrowIdeal, w, back, walk, bedBlocks(narrowX, narrowFrame));
    if (narrowSpots) {
      bw = narrow; frame = narrowFrame; x = narrowX; ideal = narrowIdeal; spots = narrowSpots;
    }
  }
  // The kit's bed carries its own bedding; the pillows' places still come from the bedding's measures.
  const kitted = kitBed(m, x, z, frame, 2.29, modernBedding.mattress, quilt, (room.sleepers ?? room.people)[0]?.id);
  if (!balcony) kitAt(m, "curtains", x, back + .055, Math.PI / 2, { scale: [Math.min(1, frame / 1.6), .84, 1] }, 1.07);
  if (!kitted) {
    legs(m, x, z, frame, 2.29, .14, .09, .07, "#7d5a44", .02);
    m.box(x, .23, z, frame, .09, 2.29, "#9a7258");
    m.box(x, .32, z, bw, modernBedding.mattress - .32, modernBedding.depth, "#f1dfbc");
    bedQuilt(m, x, z, bw, modernBedding, -.355, quilt);
  }
  const beds = bedPillows(m, room, x, z, bw, modernBedding, kitted, true);
  for (const { cover } of beds) if ((w - frame) / 2 - x * cover.edge < .31) cover.edge = 0;
  if (!kitted) {
    for (const sx of [-1, 1]) m.box(x + sx * (frame / 2 - .02), .14, z - 1.13, .08, .9, .14, "#8f6a4c");
    m.box(x, .29, z - 1.13, frame - .1, .62, .1, "#ac835e");
    m.box(x, .91, z - 1.13, frame + .04, .06, .16, "#8f6a4c");
  }
  // Toward the door: the bed's open side.
  const open = s * x + frame / 2;
  if (!balcony && w / 2 - open >= .8) {
    if (!kitAt(m, "nightstand", s * (open + .4), back + .38, Math.PI / 2, { scale: [1.2, .94, 1.2] })) {
      m.box(s * (open + .4), .14, back + .45, .6, .49, .55, "#b98f64");
      m.box(s * (open + .4), .4, back + .725, .5, .008, .004, "#8a6a48");
      m.box(s * (open + .4), .48, back + .73, .1, .02, .02, "#a8894f");
    }
    tableLamp(m, s * (open + .4) + .1, .63, back + .4);
    books(m, s * (open + .4) - .25, s * (open + .4) - .08, .63, back + .5, .2, .22, n);
  }
  if (!balcony && w / 2 - open >= 1.9)
  {
    const wx = s * (w / 2 - .45);
    if (!kitAt(m, "wardrobe", wx, back + .75, s > 0 ? Math.PI : 0, { scale: [1.18 / 1.04, 1, .67 / .61] })) {
      m.box(wx, .14, back + .75, .67, 1.97, 1.18, "#b18c68");
      m.box(wx - s * .336, .2, back + .75, .004, 1.85, .012, "#8a6a48");
      for (const dz of [-.06, .06]) m.box(wx - s * .345, 1.1, back + .75 + dz, .02, .22, .02, "#a8894f");
    }
  }
  if (front - (z + 1.15) > 1.2) rug(m, x, z + 1.75, Math.min(frame, w - .6), 1, TEXTILES[(n + 2) % TEXTILES.length]!);
  const chosen = spots || ideal;
  const seats = room.people.map((p, k): InteriorSeat => {
    const [sx, sz] = chosen[k]!;
    return { p, x: sx, z: sz, at: [sx, 0, sz], child: room.child, aisleX: sx };
  });
  if (w >= 6) plant(m, s * (w / 2 - .45), front - .2, 0, 1);
  const homePlaces = balcony ? bedEdges(beds).map(p => ({ ...p, approach: [[p.at[0], FLOOR, p.at[2] + .72] as Point3] })) : bedEdges(beds);
  return { label: room.name, seats, beds, homePlaces };
}

// A sofa against the back wall, a low table and rug before it, an armchair and a plant where they fit.
function sitting({ m, w, back, front }: Area, stove: boolean): HomePlace[] {
  const length = Math.max(1.2, Math.min(2.6, w - 1.4)), z = back + .55;
  const places = sofa(m, -.2, z, length, .52, Math.PI / 2);
  if (front - z > 2.2) {
    rug(m, -.2, z + 1.35, Math.min(2.6, w - .8), 1.6, "#91aaa0");
    table(m, -.2, z + 1.3, .9, .55, .44, "#aa855f");
    books(m, -.42, -.12, .44, z + 1.3, .2, .05, 2);
  }
  // The armchair takes the right wall only where the TV still fits on the left, past the sofa's end.
  const armchair = w >= 3.6 && front - z >= 2.1;
  if (armchair) {
    places.push(homeSeat(w / 2 - .6, .56, z + 1.1, Math.PI, .4));
    if (!kitAt(m, "armchair", w / 2 - .5, z + 1.1, Math.PI, { scale: [.9, (.56 - FLOOR) / .44, 1] })) {
      m.box(w / 2 - .6, FLOOR, z + 1.1, .8, .42, .8, "#c7876b");
      m.box(w / 2 - .3, .56, z + 1.1, .2, .45, .8, "#a26c59");
    }
  }
  // A TV on its stand against a side wall past the sofa's end, turned to it: the right wall unless the armchair stands
  // there, else the left, clear of the sofa's corner. On the right it takes the corner's plant's place.
  const side = armchair ? -1 : 1, tvZ = Math.min(z + 1.3, front - .8);
  const tv = w - length >= 1.2 && (side > 0 ? tvZ - .75 >= back + (stove ? .7 : .05) : tvZ - z >= 1.3);
  // A tiled stove stands in the corner where the city heats with them, else a plant.
  if (stove && w - length >= 1.6) kitAt(m, "kachelofen", w / 2 - .5, back + .33, Math.PI / 2);
  else if (w - length >= 1.6 && !(tv && side > 0)) plant(m, w / 2 - .4, back + .4, 0, .9);
  if (w - length >= 1.2) floorLamp(m, Math.max(-w / 2 + .25, -.2 - length / 2 - .35), back + .35);
  if (tv) {
    const heading = Math.atan2(z + .3 - tvZ, -.2 - side * (w / 2 - .25));
    wallScreen(m, side * (w / 2 - screenInset(heading)), tvZ, heading);
  }
  return places;
}

// A counter along the back wall with the fridge at its end, and a small table with two chairs where there is room.
function cooking({ m, w, back, front }: Area, family: boolean): HomePlace[] {
  // A sink and a hob need two modules: a narrow kitchen trims its margins and takes a slimmer fridge.
  const roomy = w - 1.6 >= 1.2, fw = roomy ? .8 : .6, run = roomy ? w - 1.6 : Math.max(1.2, w - fw - .4), left = roomy ? -w / 2 + .3 : -w / 2 + .12;
  kitchenRun(m, { x: left + run / 2, back: back + .04, length: run, depth: .8, carcass: "#85a39a", worktop: "#eddfc5", sink: true, hob: true });
  fridge(m, left + run + fw / 2 + .15, back + .05, fw, 1.5, fw, "#c4cec0");
  // The cook stands before the hob, the worktop's face a step ahead; the kit's cooker moves the spot to it (kitchenWork).
  const cook = homeStand(left + run - .4, back + 1.1, -Math.PI / 2, true, { kind: "stove", top: .9 * M, front: .26 });
  if (front - back < 3) return [cook];
  const z = Math.min(back + 2.1, front - .8);
  table(m, 0, z, 1.4, .9, .78, "#d7b47f", "#9a7c5c");
  tableThings(m, 0, z, .78);
  const reach = Math.min(.95, w / 2 - .3);
  const chairs = [-1, 1].map(side => {
    const facing = side > 0 ? Math.PI : 0;
    diningChair(m, side * reach, z, facing, "#9a7c5c", "#cf9c6e");
    return homeSeat(side * reach, .65, z, facing, .31, side * reach, { kind: "table", top: .13 });
  });
  if (family && front - z >= .58) {
    diningChair(m, 0, z + .52, -Math.PI / 2, "#9a7c5c", "#cf9c6e");
    chairs.push(homeSeat(0, .65, z + .52, -Math.PI / 2, .31, 0, { kind: "table", top: .13 }));
  }
  return chairs.concat(cook);
}

// Tiles, a bath along the left wall, a basin on the back wall and the toilet beside it; where it washes.
function bathroom({ m, w, d, back, front }: Area, doorX: number, bidet: boolean): HomePlace {
  m.ground(0, 0, w - .1, d - .1, .148, "#b3c6b7");
  for (const x of [-w / 4, 0, w / 4]) m.ground(x, 0, .027, d - .12, .151, "#d4d8bf");
  const stand = kitBathroom(m, { x: 0, w, back, front, doorX, bidet });
  if (stand) return homeStand(stand[0], stand[2], -Math.PI / 2, false, { kind: "stand", act: "freshen", top: .8 * M, front: .38 });
  const tub = Math.min(2.2, front - back - .4);
  m.box(-w / 2 + .7, .16, back + .2 + tub / 2, 1.1, .52, tub, "#f1ebd2");
  m.ground(-w / 2 + .7, back + .2 + tub / 2, .8, tub - .3, .693, "#9dbfba");
  m.box(w / 2 - .7, .16, back + .4, .9, .7, .6, "#84a99e");
  m.box(w / 2 - .7, .86, back + .4, 1, .12, .7, "#eee9cc");
  if (w >= 3) {
    m.box(w / 2 - .4, .16, back + 1.45, .55, .38, .7, "#eae9d3");
    m.box(w / 2 - .18, .16, back + 1.45, .3, .75, .55, "#e5e6cc");
  }
  return homeStand(w / 2 - .7, back + 1.03, -Math.PI / 2, false, { kind: "stand", act: "freshen", top: .8 * M, front: .38 });
}

function counter(m: MeshSink, x: number, z: number, length: number, fridge: boolean): void {
  const count = Math.max(1, Math.round(length / .6));
  for (let i = 0; i < count; i++) {
    if (fitFixture(m, "base-60", x, FLOOR, z + (i + .5) * length / count, length / count, .9 * M, .9, Math.PI,
      { carcass: "#85a39a", door: "#85a39a", worktop: "#eddfc5" })) continue;
    m.box(x, FLOOR, z + length / 2, .82, .8 * M, length, "#85a39a");
    m.box(x, FLOOR + .8 * M, z + length / 2, .9, .1 * M, length + .08, "#eddfc5");
    for (let j = 1; j < count; j++) m.box(x - .412, FLOOR + .08 * M, z + j * length / count, .004, .66 * M, .012, "#6d8a82");
    break;
  }
  if (fridge && !kitAt(m, "fridge", x, z + length + .5, Math.PI, { id: "kit/fridge", scale: [1, M, 1] })) m.box(x, FLOOR, z + length + .5, .8, 1.7 * M, .8, "#c4cec0");
}

function shelf(m: MeshSink, x: number, z: number, length: number): void {
  const cases = Math.max(1, Math.round(length / .8));
  if (Array.from({ length: cases }, (_, i) => kitAt(m, "bookcase", x - length / 2 + (i + .5) * length / cases, z - .03, Math.PI / 2,
    { scale: [length / cases / .8, .8, 1.2] })).every(Boolean)) return;
  m.box(x, FLOOR, z - .17, length, 1.4, .04, "#8d6e52");
  for (const y of [0, .45, .9, 1.36]) m.box(x, FLOOR + y, z, length, .04, .4, "#8d6e52");
  for (const sx of [-1, 1]) m.box(x + sx * (length / 2 - .02), FLOOR, z, .04, 1.4, .4, "#8d6e52");
  for (const [i, y] of [.04, .49, .94].entries()) books(m, x - length / 2 + .05, x + length / 2 - .05, FLOOR + y, z + .02, .3, .36, i * 4);
}

// A compact table behind the sofa. Keep the centre line and net visible from above.
function pingPong(m: MeshSink, x: number, z: number): void {
  table(m, x, z, .95, 1.8, .9, "#286c70");
  for (const side of [-1, 1]) {
    m.box(x + side * .46, .901, z, .02, .005, 1.79, "#faf5de");
    m.box(x, .901, z + side * .88, .93, .005, .02, "#faf5de");
    m.box(x + side * .49, .9, z, .022, .16, .022, "#232931");
  }
  m.box(x, .901, z, .01, .005, 1.79, "#faf5de");
  m.box(x, .91, z, .98, .14, .012, "#24363b");
  m.box(x, 1.05, z, .99, .012, .014, "#faf5de");
}
