// Prostyle temples. A local metre frame runs from the foot of the stairs to the back of the cella.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, type AncientLook, type AncientOrder } from "./ancient-orders.ts";
import { prism } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

export function ancientFrame(m: CitySolids, centre: Point2, base: number, yaw: number) {
  const c = Math.cos(yaw) / M, s = Math.sin(yaw) / M;
  const at = (u: number, v: number): Point2 => [centre[0] + c * u - s * v, centre[1] + s * u + c * v];
  function box(u: number, v: number, h: number, length: number, width: number, height: number, color: string) {
    const [x, z] = at(u, v);
    m.box(x, base + h / M, z, length / M, height / M, width / M, color, yaw);
  }
  return { m, at, box, base, yaw };
}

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
  box(stair + rear / 2, 0, 0, rear, width - .22, podium, look.stone);
  box(stair + rear / 2, 0, podium - .23, rear, width, .23, look.trim);
  const steps = Math.ceil(podium / .18);
  for (let i = 0; i < steps; i++) {
    const u = (i + .5) * stair / steps, h = podium * (i + 1) / steps;
    if (t.splitStair && i < steps / 2) {
      for (const side of [-1, 1]) box(u, side * width * .31, 0, stair / steps, width * .28, h, look.marble);
    } else box(u, 0, 0, stair / steps, width * .9, h, look.marble);
  }
  if (t.splitStair) {
    box(stair / 4, 0, 0, stair / 2, width * .34, podium / 2, look.stone);
    ancientAltar(f, stair / 4, 0, podium / 2, look);
  }

  const door = stair + porch, radius = height / 15;
  for (const sign of [-1, 1]) {
    box((door + length) / 2, sign * (w - .65), podium, length - door, .46, height, look.wall);
    box(door, sign * width * .3, podium, .54, width * .29, height, look.marble);
    box(door - .32, sign * width * .15, podium, .22, .22, height * .74, look.trim);
    box(stair + porch * .6, sign * (w - .63), podium, .32, .32, .1, look.trim);
    ancientColumnRow(m, at(stair + .6, sign * (w - .63)), at(door - .65, sign * (w - .63)),
      3, base + podium / M, height / M, radius / M, order, look.marble, look.trim, yaw);
  }
  const pitch = (width - 1.26) / (columns - 1);
  // Corner columns already belong to the returns.
  ancientColumnRow(m, at(stair + .6, -w + .63 + pitch), at(stair + .6, w - .63 - pitch),
    columns - 2, base + podium / M, height / M, radius / M, order, look.marble, look.trim, yaw);
  box(length - .34, 0, podium, .48, width - .9, height, look.wall);
  box(door, 0, podium + height * .72, .6, width * .35, height * .28, look.marble);
  box(door - .32, 0, podium + height * .72, .32, width * .37, .28, look.trim);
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
