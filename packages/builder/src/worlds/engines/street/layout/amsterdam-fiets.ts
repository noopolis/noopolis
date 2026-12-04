import type { CitySolids } from "../../../shared/layout/city-solids.ts";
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
