import { smooth } from "../../core/index.ts";
import { linenFrame, type LinenState, type PlacedBed } from "../layout/index.ts";
import { sleepingWeight, type Weight } from "./sleep-cover.ts";
import type { SleeperMotion } from "./sleep-poses.ts";
import { bell, binding, lerp, white, type RGB, type Vertex } from "./linen-geometry.ts";

export type { Weight };

export const pillowCount = (berths: readonly PlacedBed[]): number =>
  berths.length === 1 && Math.abs(berths[0]!.cover.offset) > .05 ? 2 : Math.max(1, berths.length);

export function weights(state: LinenState, people: ReadonlyMap<string, SleeperMotion>, roomUnit?: number): Weight[] {
  return state.plan.berths.map(bed => {
    const sleep = people.get(bed.id), exit = sleep?.exit ?? 1, roll = sleep?.roll ?? 0;
    const { unit } = linenFrame(bed), scale = bed.scale / unit, lane = bed.cover.offset / unit;
    const side = Math.sign(lane) || 1;
    const body = sleep?.night && sleepingWeight(sleep.night);
    const metre = (roomUnit ?? unit) / unit;
    const x = body ? lerp(lane, body.x * metre, body.amount) : lane;
    const clear = smooth(.22, .405, exit) - smooth(.72, .96, exit);
    return { x, scale, roll: body ? lerp(roll, Math.sin(body.roll), body.amount) : roll, side, clear, metre, body, head: 1 - smooth(.35, .58, exit), hips: 1 - smooth(.72, .94, exit), fold: sleep?.fold ?? 1 };
  });
}

// The mattress top and its rounded boxing. A fitted cotton sheet makes way for the ticking on wash day.
const cols = 30, rows = 32, rim = 4;
const rounding = Array.from({ length: rim + 1 }, (_, u) =>
  Array.from({ length: rim + 1 }, (_, v) => .035 / Math.max(1, Math.hypot(u, v))));
const tick: RGB = [.84, .83, .78];
export const mattressPatches = [[cols + 2 * rim, rows + 2 * rim]] as const;
export function mattress(point: Vertex, width: number, people: Weight[], bare: number): void {
  // The shoulder and hip impressions are separable. Evaluate their width
  // once per column and their length once per row.
  const acrossBed = (i: number) => (i / cols - .5) * (width - .055);
  const dents = people.map(p => {
    const body = p.body, unit = p.metre ?? 1, w = unit * (body?.size ?? 1);
    const chest = [], pelvis = [];
    for (let i = 0; i <= cols; i++) {
      const x = acrossBed(i);
      if (body) {
        chest.push((.035 + .021 * body.side) * bell((x - body.across * unit) / (.216 * w)));
        pelvis.push((.025 + .014 * body.bend) * bell((x - p.x) / (.192 * w)));
      } else {
        const d = bell((x - p.x) / (.21 * p.scale));
        chest.push(.038 * d);
        pelvis.push(.022 * d);
      }
    }
    return { body, unit, w, hips: p.hips, chest, pelvis, shoulder: 0, hip: 0 };
  });
  for (let j = -rim; j <= rows + rim; j++) {
    const v = Math.max(0, -j, j - rows), z = -.272 + Math.min(rows, Math.max(0, j)) * 2.035 / rows;
    for (const d of dents) {
      const along = d.body ? (z - .064 - d.body.z * d.unit) / d.w : z;
      d.shoulder = d.body ? bell((along - .268) / .204) : bell((z - .48) / .32);
      d.hip = d.body ? bell((along - .713) / .23) : bell((z - .86) / .36);
    }
    for (let i = -rim; i <= cols + rim; i++) {
      const u = Math.max(0, -i, i - cols), column = Math.max(0, Math.min(i, cols)), x = acrossBed(column);
      const edge = Math.max(u, v), drop = [0, .007, .019, .027, .148][edge]!;
      let dent = 0;
      for (const d of dents) {
        dent += d.w * d.hips * (d.chest[column]! * d.shoulder + d.pelvis[column]! * d.hip);
      }
      const tuft = edge || !bare ? 0 : bare * (.5 + .5 * Math.cos(x * 23 + z * 19) * Math.cos(z * 21 - x * 18));
      const shade = 1 - .014 * tuft - dent * 3 - (edge === 2 ? .18 : edge ? .09 : 0);
      const round = rounding[u]![v]!;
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
    edge: .0026 * crease * edge ** 4, wrinkle: .006 * Math.sin(18 * u + 2 * v),
    top: .149 + .011 * Math.sin(u * 5 + v), tint: .975 + .035 * crease * edge };
});
export function pillowPatches(count: number): [number, number][] {
  return Array.from({ length: count * 2 }, () => [across, along]);
}

export function pillows(point: Vertex, people: Weight[], width: number, straight: number): void {
  const slots: Weight[] = people.length === 1 && Math.abs(people[0]!.x) > .05
    ? [people[0]!, { ...people[0]!, x: -people[0]!.x, side: -people[0]!.side, head: 0, hips: 0, roll: 0, fold: 1, body: undefined }]
    : people;
  const pressure = people.flatMap(p => p.body?.supports?.filter(v => v.z < .46 && v.low < .18) ?? []);
  // The front and back of the case use the same pressure and seam.
  const back = new Float64Array(pattern.length * 4);
  for (const p of slots) {
    const side = p.side, metre = p.metre ?? 1;
    const half = Math.min((.38 - .018 * p.head) * metre, width / slots.length * .46);
    const messy = (1 - straight) * (1 - p.head);
    const made = slots.length === 2 ? side * Math.min(.402, width * .238) : p.x;
    const body = p.body;
    const skull = body ? lerp(p.x, body.skull * metre, body.amount) : p.x;
    const centre = body && slots.length === 2 ? side * Math.max(half + .004, Math.abs(skull)) : skull;
    const cx = lerp(made, centre, p.head), cz = .014 + .05 * p.head + .064 * messy + (body?.z ?? 0) * metre;
    const yaw = side * (.015 + .157 * messy - .035 * p.roll), c = Math.cos(yaw), s = Math.sin(yaw);
    // A pressure point outside the case by more than its reach cannot compress it.
    const nearby = pressure.filter(v => {
      const dx = Math.max(0, Math.abs(v.x - cx / metre) - half / metre - .05);
      return v.low + 3.2 * dx * dx < .18;
    });
    const depth = p.head * (body ? .031 - .026 * body.side : .024);
    const headY = body ? .081 + body.side * .073 + body.lean * .12 : 0;
    const neckY = body ? .017 + body.side * .027 + body.lean * .12 : 0;
    // The hollow lies under the skull, which rolls to the side with its sleeper: it rests on the case and sinks two centimetres in.
    for (let i = 0, j = 0; i < pattern.length; i++) {
      const q = pattern[i]!;
      const dx = q.dx * half, dz = q.dz * metre, x = cx + c * dx - s * dz, z = cz + s * dx + c * dz;
      const d = (x - skull) / metre, along = (z - cz) / metre;
      const across = (d - (body ? 0 : p.roll * .065)) / .133;
      const dimple = depth * Math.exp(-across * across - (along / .145) ** 2);
      const caseFold = side < 0 ? q.left : q.right, ruffle = q.edge + q.wrinkle * messy;
      let top = lerp(.059 + ruffle, q.top - dimple + caseFold, q.fullness) + .002 * q.fullness + ruffle * .33;
      let bottom = lerp(.059 + ruffle, -.011, q.fullness) - .002 * q.fullness + ruffle * .33;
      if (body) {
        const head = headY + 4 * (d ** 2 + (along - .032) ** 2);
        const neck = neckY + 4 * (d ** 2 + (along - .177) ** 2);
        const cap = Math.min(head, neck);
        if (top > cap) top = lerp(top, cap, body.amount);
        if (bottom > cap) bottom = lerp(bottom, cap, body.amount);
      }
      const u = x / metre, w = (z - .064) / metre;
      let height = top;
      for (let k = 0; k < nearby.length; k++) {
        const v = nearby[k]!;
        height = Math.min(height, v.low + 3.2 * (u - v.x) ** 2 + 3.2 * (w - v.z) ** 2);
      }
      top = Math.max(.001, height);
      point(x, top * metre, z, q.color, q.tint - dimple * 2 - caseFold * 9);
      back[j++] = x;
      back[j++] = Math.min(top, bottom) * metre;
      back[j++] = z;
      back[j++] = q.tint - dimple * 2 - .13 - caseFold * 9;
    }
    for (let i = 0, j = 0; i < pattern.length; i++, j += 4) {
      point(back[j]!, back[j + 1]!, back[j + 2]!, pattern[i]!.color, back[j + 3]!);
    }
  }
}
