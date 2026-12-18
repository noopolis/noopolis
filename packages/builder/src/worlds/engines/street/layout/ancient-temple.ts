// Prostyle temples. A local metre frame runs from the foot of the stairs to the back of the cella.
import type { ancientFrame } from "./ancient-frame.ts";
import { ancientColumnRow, ancientPedimentRoof, type AncientLook, type AncientOrder } from "./ancient-orders.ts";
import { prism } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";

type Frame = ReturnType<typeof ancientFrame>;

export function ancientAltar({ box }: Frame, u: number, v: number, h: number, look: AncientLook) {
  box(u, v, h, 1.3, 1.85, .2, look.trim);
  box(u, v, h + .2, 1.05, 1.55, .91, look.marble);
  box(u, v, h + 1.11, 1.25, 1.78, .16, look.trim);
  for (const sign of [-1, 1]) box(u, v + sign * .76, h + 1.27, 1.2, .22, .15, look.marble);
}

interface Temple {
  stair: number;
  length: number;
  width: number;
  podium: number;
  porch: number;
  height: number;
  order: AncientOrder;
  columns: number;
  splitStair?: boolean;
}

export function ancientTemple(f: Frame, t: Temple, look: AncientLook): number {
  const { at, m, base, box, yaw } = f;
  const { stair, length, width, podium, porch, height, order, columns } = t;
  const rear = length - stair, w = width / 2;
  const point = (u: number, v: number, z: number): [number, number, number] => {
    const [x, dz] = at(u, v);
    return [x, base + z / M, dz];
  };
  // Open-back slab (+u face omitted) so steps, altar terrace and door mouldings meet flush without coplanar faces.
  const slab = (u0: number, u1: number, v0: number, v1: number, z0: number, z1: number, color: string, front = true) => {
    const b0 = point(u0, v0, z0), b1 = point(u1, v0, z0), b2 = point(u1, v1, z0), b3 = point(u0, v1, z0);
    const t0 = point(u0, v0, z1), t1 = point(u1, v0, z1), t2 = point(u1, v1, z1), t3 = point(u0, v1, z1);
    m.face([t0, t1, t2, t3], color);
    m.face([b3, b2, t2, t3], color, .85);
    m.face([b0, b1, t1, t0], color, .68);
    if (front) m.face([b0, b3, t3, t0], color, .73);
  };
  box(stair + rear / 2, 0, 0, rear, width - .22, podium - .23, look.stone);
  box(stair + rear / 2, 0, podium - .23, rear, width, .23, look.trim);
  const steps = Math.ceil(podium / .18), stepD = stair / steps, riser = podium / (steps + 1);
  const stairHalf = width * .45;
  if (t.splitStair) {
    const split = Math.floor(steps / 2), splitU = split * stepD, splitH = split * riser;
    const pedHalf = width * .165, cheekGap = .04;
    for (let i = 0; i < split; i++) {
      for (const side of [-1, 1]) {
        const v0 = side < 0 ? -stairHalf : pedHalf + cheekGap;
        const v1 = side < 0 ? -(pedHalf + cheekGap) : stairHalf;
        slab(i * stepD, splitU, v0, v1, i * riser, (i + 1) * riser, look.marble);
      }
    }
    slab(splitU, stair, -stairHalf, stairHalf, 0, splitH, look.stone);
    slab(0, splitU, -pedHalf, pedHalf, 0, splitH, look.stone);
    ancientAltar(f, splitU / 2, 0, splitH, look);
    for (let i = split; i < steps; i++) {
      slab(i * stepD, stair, -stairHalf, stairHalf, i * riser, (i + 1) * riser, look.marble);
    }
  } else {
    for (let i = 0; i < steps; i++) {
      slab(i * stepD, stair, -stairHalf, stairHalf, i * riser, (i + 1) * riser, look.marble);
    }
  }

  const door = stair + porch, radius = height / 15;
  const jambIn = width * .155, cellaOut = w - .42, pierW = cellaOut - jambIn;
  for (const sign of [-1, 1]) {
    const sideV0 = sign < 0 ? -cellaOut : w - .88, sideV1 = sign < 0 ? -(w - .88) : cellaOut;
    slab(door + .27, length - .58, sideV0, sideV1, podium, podium + height, look.wall, false);
    box(door, sign * (jambIn + pierW / 2), podium, .54, pierW, height, look.marble);
    const jv0 = sign < 0 ? -(jambIn + .18) : jambIn - .02, jv1 = sign < 0 ? -(jambIn - .02) : jambIn + .18;
    slab(door - .44, door - .27, jv0, jv1, podium, podium + height * .72, look.trim);
    ancientColumnRow(m, at(stair + .6, sign * (w - .63)), at(door - .65, sign * (w - .63)),
      3, base + podium / M, height / M, radius / M, order, look.marble, look.trim, yaw);
  }
  const pitch = (width - 1.26) / (columns - 1);
  // Corner columns already belong to the returns.
  ancientColumnRow(m, at(stair + .6, -w + .63 + pitch), at(stair + .6, w - .63 - pitch),
    columns - 2, base + podium / M, height / M, radius / M, order, look.marble, look.trim, yaw);
  box(length - .34, 0, podium, .48, cellaOut * 2, height, look.wall);
  box(door, 0, podium + height * .72, .54, jambIn * 2 - .03, height * .28, look.marble);
  slab(door - .46, door - .27, -(jambIn + .2), jambIn + .2, podium + height * .72, podium + height * .96, look.trim);
  box(length - 1.7, 0, podium, 1.45, 2, 1.1, look.marble);
  box(stair + rear / 2, 0, podium + height, rear, width, .72, look.marble);
  box(stair + rear / 2, 0, podium + height + .33, rear + .06, width + .06, .13, look.trim);
  const roof = [at(stair, -w), at(length, -w), at(length, w), at(stair, w)];
  const eave = base + (podium + height + .72) / M;
  prism(m, roof, eave, eave + .06, look.trim);
  return ancientPedimentRoof(m, roof, eave + .06, width * .18 / M, {
    roof: look.roof, rib: look.roofRib, gable: look.marble, tympanum: look.trim, eaveOverhang: .08, gableOverhang: .08,
  });
}
