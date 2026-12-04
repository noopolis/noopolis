import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point3 } from "./street-path-types.ts";

// Thin wheels and a step-through frame in a plane leaning against the stoop.
export function parkedFiets(m: CitySolids, x: number, y: number, z: number, yaw: number): void {
  const point = (u: number, h: number): Point3 => [
    x + Math.cos(yaw) * u - Math.sin(yaw) * h * .15, y + h, z + Math.sin(yaw) * u + Math.cos(yaw) * h * .15];
  const tube = (a: number, b: number, c: number, d: number, width: number, ink: string) => {
    const length = Math.hypot(d - b, c - a), du = (d - b) / length * width / 2, dh = (a - c) / length * width / 2;
    m.face([point(a - du, b - dh), point(c - du, d - dh), point(c + du, d + dh), point(a + du, b + dh)], ink);
  };
  for (const hub of [-.29, .29]) {
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5, b = (i + 1) * Math.PI / 5;
      const rim = (angle: number, r: number) => point(hub + r * Math.cos(angle), .19 + r * Math.sin(angle));
      m.face([rim(a, .19), rim(b, .19), rim(b, .163), rim(a, .163)], "#272b2c");
    }
    tube(hub - .15, .19, hub + .15, .19, .012, "#a5a69c");
    tube(hub, .04, hub, .34, .012, "#a5a69c");
  }
  for (const [a, b, c, d] of [[-.29, .19, -.12, .41], [-.12, .41, -.04, .16], [-.29, .19, -.04, .16],
  [-.04, .16, .17, .34], [.17, .34, .21, .51], [.17, .34, .29, .19]]) tube(a!, b!, c!, d!, .033, "#334a42");
  tube(-.21, .43, -.056, .43, .045, "#503f30");
  tube(.13, .51, .25, .51, .033, "#a6a7a0");
}

function houseboat(m: CitySolids, x: number, z: number, side: number, variant: number): void {
  m.box(x, -.16, z, 3.92, .27, 1.26, "#2b2a29");
  m.box(x, .11, z, 3.79, .08, 1.2, "#987750");
  m.box(x, .19, z, 2.88, .6, 1.05, variant % 2 ? "#526158" : "#495451");
  m.box(x, .79, z, 3.08, .08, 1.16, "#4a4b46");
  for (const flank of [-1, 1]) for (const dx of [-.9, -.3, .3, .9]) {
    m.box(x + dx, .37, z + flank * .534, .47, .29, .025, "#e2dac7");
    m.box(x + dx, .405, z + flank * .551, .39, .22, .02, illuminated("#edc68d"));
  }
  for (const dx of [-1.12, -.78]) {
    m.box(x + dx, .87, z, .26, .16, .26, "#926449");
    m.crown(x + dx, 1.01, z, .18, .23, "#627b4e");
  }
  m.box(x + 1.57, .235, z + side * .86, .31, .06, .65, "#a3835a");
}

function sloep(m: CitySolids, x: number, z: number): void {
  const rim = [[-1.42, 0], [-1.02, -.42], [.73, -.42], [1.26, -.29], [1.26, .29], [.73, .42], [-1.02, .42]];
  const ring = (scale: number, height: number) => rim.map(([u, v]): Point3 => [x + u! * scale, height, z + v! * scale]);
  const top = ring(1, .31), inner = ring(.88, .31), floor = ring(.71, .096), keel = ring(.72, -.09);
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    m.face([keel[i]!, keel[j]!, top[j]!, top[i]!], "#513a2f");
    m.face([top[i]!, top[j]!, inner[j]!, inner[i]!], "#c09a63");
    m.face([inner[i]!, inner[j]!, floor[j]!, floor[i]!], "#916b4e");
  }
  m.face(floor, "#74523b");
  for (const dx of [-.55, .47]) m.box(x + dx, .22, z, .23, .06, .68, "#c49d68");
}

export function moorBoats(m: CitySolids, lo: number, hi: number, bank: number, side: number,
  docks: readonly { x: number; side: number }[], seed: number): void {
  let index = 0;
  for (let x = lo + 2.25; x < hi - 2.1; x += 2.35) {
    if (docks.some(d => d.side === side && Math.abs(d.x - x) < 3)) continue;
    const z = bank - side * 1.05;
    for (let j = 0; j < 5; j++) {
      const rz = z - side * (.7 + j * .13);
      m.ground(x + Math.sin(j) * .34, rz, 1.9 - j * .19, .067, .053, j % 2 ? "#36544e" : "#254340");
    }
    if ((seed + index++) % 2) sloep(m, x, z);
    else houseboat(m, x, z, side, seed);
    x += 2.7;
  }
}
