import { smooth } from "../../core/index.ts";
import { linenFrame, type BedMotion, type LinenState, type PlacedBed } from "../layout/index.ts";
import { bell, binding, lerp, white, type RGB, type Vertex } from "./linen-geometry.ts";

export interface Weight { x: number; scale: number; roll: number; head: number; hips: number; fold: number; side: number; clear?: number; metre?: number }

export const pillowCount = (berths: readonly PlacedBed[]): number =>
  berths.length === 1 && Math.abs(berths[0]!.cover.offset) > .05 ? 2 : Math.max(1, berths.length);

export function weights(state: LinenState, people: ReadonlyMap<string, BedMotion>, roomUnit?: number): Weight[] {
  return state.plan.berths.map(bed => {
    const sleep = people.get(bed.id), exit = sleep?.exit ?? 1, roll = sleep?.roll ?? 0;
    const { unit } = linenFrame(bed), scale = bed.scale / unit, lane = bed.cover.offset / unit;
    const side = Math.sign(lane) || 1;
    const x = lane;
    const clear = smooth(.22, .405, exit) - smooth(.72, .96, exit);
    return { x, scale, roll, side, clear, metre: (roomUnit ?? unit) / unit, head: 1 - smooth(.35, .58, exit), hips: 1 - smooth(.72, .94, exit), fold: sleep?.fold ?? 1 };
  });
}

// The mattress top and its rounded boxing. A fitted cotton sheet makes way for the ticking on wash day.
const cols = 30, rows = 32, rim = 4;
const tick: RGB = [.84, .83, .78];
export const mattressPatches = [[cols + 2 * rim, rows + 2 * rim]] as const;
export function mattress(point: Vertex, width: number, people: Weight[], bare: number): void {
  for (let j = -rim; j <= rows + rim; j++) {
    const v = Math.max(0, -j, j - rows), z = -.272 + Math.min(rows, Math.max(0, j)) * 2.035 / rows;
    for (let i = -rim; i <= cols + rim; i++) {
      const u = Math.max(0, -i, i - cols), x = (Math.max(0, Math.min(i, cols)) / cols - .5) * (width - .055);
      const edge = Math.max(u, v), drop = [0, .007, .019, .027, .148][edge]!;
      let dent = 0;
      for (const p of people) {
        const dx = (x - p.x) / (.21 * p.scale);
        dent += p.hips * bell(dx) * (.038 * bell((z - .48) / .32) + .022 * bell((z - .86) / .36));
      }
      const tuft = edge ? 0 : bare * (.5 + .5 * Math.cos(x * 23 + z * 19) * Math.cos(z * 21 - x * 18));
      const shade = 1 - .014 * tuft - dent * 3 - (edge === 2 ? .18 : edge ? .09 : 0);
      const round = .035 / Math.max(1, Math.hypot(u, v));
      point(x + Math.sign(x) * u * round, -.006 - drop - dent - bare * .013 - .0025 * tuft,
        z + Math.sign(z - .7) * v * round, bare > .45 ? tick : white, shade);
    }
  }
}

const across = 28, along = 18;
// Case seams and wrinkles are cut once. Only compression and orientation change with a sleeper.
const pattern = Array.from({ length: (across + 1) * (along + 1) }, (_, index) => {
  const u = 2 * (index % (across + 1)) / across - 1, v = 2 * Math.floor(index / (across + 1)) / along - 1;
  const edge = Math.max(Math.abs(u), Math.abs(v));
  const crease = Math.sin(u * 23 + v * 3) * Math.sin(v * 12 - u * 7) + .6 * Math.sin(v * 28 + u * 12);
  return { dx: u * (1 - .04 * v ** 4), dz: v * .207 * (1 - .048 * u ** 4),
    fullness: Math.pow(Math.max(0, (1 - u ** 4) * (1 - v ** 4)), .52), color: edge > .995 ? binding : white,
    left: .006 * bell((u + .77) / .04), right: .006 * bell((u - .77) / .04),
    edge: .009 * crease * edge ** 4, wrinkle: .006 * Math.sin(18 * u + 2 * v),
    top: .149 + .011 * Math.sin(u * 5 + v), tint: .975 + .035 * crease * edge };
});
export function pillowPatches(count: number): [number, number][] {
  return Array.from({ length: count * 2 }, () => [across, along]);
}

export function pillows(point: Vertex, people: Weight[], width: number, straight: number): void {
  const slots: Weight[] = people.length === 1 && Math.abs(people[0]!.x) > .05
    ? [people[0]!, { ...people[0]!, x: -people[0]!.x, side: -people[0]!.side, head: 0, hips: 0, roll: 0, fold: 1 }]
    : people;
  for (const p of slots) {
    const side = p.side, metre = p.metre ?? 1;
    const half = Math.min((.38 - .018 * p.head) * metre, width / slots.length * .46);
    const messy = (1 - straight) * (1 - p.head);
    const made = slots.length === 2 ? side * Math.min(.402, width * .238) : p.x;
    const cx = lerp(made, p.x, p.head), cz = .014 + .05 * p.head + .064 * messy;
    const yaw = side * (.015 + .157 * messy - .035 * p.roll), c = Math.cos(yaw), s = Math.sin(yaw);
    // The hollow lies under the skull, which rolls to the side with its sleeper: it rests on the case and sinks two centimetres in.
    for (const top of [1, -1]) for (const q of pattern) {
      const dx = q.dx * half, dz = q.dz * metre, x = cx + c * dx - s * dz, z = cz + s * dx + c * dz;
      const dimple = p.head * .024 * bell(((x - p.x) / metre - p.roll * .065) / .133) * bell((z - cz) / (.145 * metre));
      const caseFold = side < 0 ? q.left : q.right, ruffle = q.edge + q.wrinkle * messy;
      const y = top > 0 ? q.top - dimple + caseFold : -.005;
      point(x, (lerp(.059 + ruffle, y, q.fullness) + top * .002 + ruffle * .33) * metre,
        z, q.color, q.tint - dimple * 2 - (top < 0 ? .13 : 0) - caseFold * 9);
    }
  }
}
