import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { clockFace } from "./civic-parts.ts";
import type { StreetBuilding } from "./street-scene.ts";

const stone = "#dacdb5", slate = "#39464a";

export function fanlight(m: CitySolids, x: number, y: number, z: number, front: number, width: number): void {
  for (const [radius, offset, ink] of [[width / 2, .045, stone], [width / 2 - .055, .053, "#60777b"]] as const) {
    const arc = Array.from({ length: 11 }, (_, i) => {
      const t = Math.PI * i / 10;
      return [x + radius * Math.cos(t), y + radius * Math.sin(t), z + front * offset];
    });
    m.face(arc, ink);
  }
  m.box(x, y, z + front * .06, .035, width / 2 - .05, .02, stone);
}

export function warehouseShutter(m: CitySolids, x: number, y: number, z: number, front: number): void {
  m.box(x, y, z + front * .035, .82, .95, .08, stone);
  for (const side of [-1, 1]) {
    const sx = x + side * .189;
    m.box(sx, y + .055, z + front * .084, .36, .83, .035, "#304d40");
    for (const h of [.21, .73]) m.box(sx + side * .02, y + h, z + front * .109, .27, .037, .026, "#232b28");
  }
}

export function shopAwning(m: CitySolids, p: StreetBuilding, z: number, front: number): void {
  const width = p.shell.width - .34, y = p.entrance[1] + 1.33;
  const count = 15, lip = z + front * .73;
  for (let i = 0; i < count; i++) {
    const a = p.x - width / 2 + i * width / count, b = a + width / count;
    const ink = i % 2 ? "#eee4cc" : "#7f413c";
    m.face([[a, y, z], [b, y, z], [b, y - .22, lip], [a, y - .22, lip]], ink);
    m.face([[a, y - .22, lip], [b, y - .22, lip], [b, y - .34, lip], [a, y - .34, lip]], ink);
  }
}

export function academicRoof(m: CitySolids, p: StreetBuilding, eave: number, front: number): void {
  const { x, z, shell: { width: w, depth: d } } = p;
  m.roof(x, eave, z, w, 1.04, d, slate, "#864b39", .37);
  for (const side of [-1, 1]) {
    const dx = x + side * w * .3;
    for (const flank of [-1, 1]) {
      const dz = z + flank * d * .28;
      m.box(dx, eave + .32, dz, .63, .53, .49, stone);
      m.box(dx, eave + .39, dz + flank * .25, .41, .35, .04, "#40545b");
      m.roof(dx, eave + .84, dz, .74, .3, .64, slate, stone);
    }
    for (let y = p.shell.base + .12; y < eave - .15; y += .45)
      m.box(x + side * (w / 2 - .13), y, z + front * (d / 2 - .1), .29, .17, .27, stone);
  }
  m.box(x, eave + .85, z, .9, .93, .87, stone);
  clockFace(m, x, eave + 1.35, z + front * .45, front, .25);
  m.roof(x, eave + 1.76, z, 1.02, .58, 1.02, "#4d645c", stone, .5);
}
