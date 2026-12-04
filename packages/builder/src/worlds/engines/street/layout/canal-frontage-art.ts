import { frontageLots, type FacadeRow } from "../../../shared/layout/canal-frontage.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point3 } from "./street-path-types.ts";
import { amsterdamBrick } from "./skin-amsterdam.ts";

// Half profiles, from shoulder to crown. Vertical pairs form a step or neck.
const profiles = [
  [[1, 0], [1, .2], [.74, .2], [.74, .43], [.49, .43], [.49, .68], [.24, .68], [.24, 1], [0, 1]],
  [[1, 0], [.96, .14], [.68, .22], [.48, .42], [.37, .72], [.29, .89], [.17, .98], [0, 1]],
  [[1, 0], [1, .15], [.65, .24], [.43, .47], [.43, .84], [.53, .84], [.53, .93], [0, 1]],
  [[1, 0], [.22, .81], [.22, 1], [0, 1]],
  [[1, 0], [1, .39], [0, .39]],
] as const;

// The origin is a corner on the facade line. The signed depth runs inland.
export function drawFacadeRow(mesh: CitySolids, row: FacadeRow, dutch: boolean): void {
  const { x, z, yaw, side, depth, seed } = row;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const point = (u: number, y: number, v: number): Point3 =>
    [x + cos * u - sin * side * v, y, z + sin * u + cos * side * v];
  const rect = (u: number, y: number, w: number, h: number, v: number, color: string) =>
    mesh.face([point(u, y, v), point(u + w, y, v), point(u + w, y + h, v), point(u, y + h, v)], color);
  for (const [i, [a, b]] of frontageLots(row.length, row.pitch, seed).entries()) {
    const k = seed + i, w = b - a, mid = (a + b) / 2;
    const top = row.height + [0, .38, -.16, .22, .07][k % 5]!;
    const wall = dutch ? amsterdamBrick(k * 3) : "#aba598";
    const p = point(mid, .275, depth / 2);
    mesh.box(p[0], p[1], p[2], w, top - .275, depth, wall, yaw);
    const rise = .74 + (k % 3) * .14;
    if (dutch) {
      const roof = ["#483e3b", "#774737", "#3a4143"][k % 3]!;
      const ridge = top + (k % 5 === 4 ? .33 : rise * .85);
      for (const end of [a, b]) mesh.face([point(end, top, 0), point(mid, ridge, 0),
      point(mid, ridge, depth), point(end, top, depth)], roof, end === a ? .86 : 1);
      const profile = profiles[k % profiles.length]!;
      for (const flank of [-1, 1]) for (let j = 1; j < profile.length; j++) {
        const [u, h] = profile[j - 1]!, [v, g] = profile[j]!;
        const l = mid + flank * u * w / 2, r = mid + flank * v * w / 2;
        const low = top + h * rise, high = top + g * rise;
        for (const face of [-.012, depth + .012]) {
          if (u !== v) mesh.face([point(l, top, face), point(r, top, face), point(r, high, face), point(l, low, face)], wall);
          mesh.face([point(l, low, face), point(r, high, face), point(r, high + .065, face), point(l, low + .065, face)], "#d8cab4");
        }
      }
      const beam = point(mid, top + rise * .6, -.18);
      mesh.box(beam[0], beam[1], beam[2], .085, .09, .43, "#302b28", yaw);
    }
    // Courtyard elevations also face the camera when it orbits the block.
    for (let floor = 0; floor < 3; floor++) for (const fraction of [.24, .73]) {
      const along = a + w * fraction - .22, y = .62 + floor * (top - .7) / 3;
      rect(along, y, .44, .62, depth + .012, dutch ? "#d8d0bc" : "#bdbbb2");
      rect(along + .045, y + .055, .35, .5, depth + .025, "#53676b");
      rect(along + .04, y + .36, .36, .04, depth + .035, "#d8d0bc");
    }
    if (dutch) {
      const stack = point(mid + w * .24, top + .25, depth * .72);
      mesh.box(stack[0], stack[1], stack[2], .24, .58, .31, "#725045", yaw);
    }
    const bays = w > 2.45 ? 3 : 2;
    const sash = Math.min(.51, w / bays * .6);
    for (let floor = 0; floor < 3; floor++) for (let col = 0; col < bays; col++) {
      const u = a + (col + .5) * w / bays - sash / 2;
      const y = .56 + floor * (top - .7) / 3;
      if (floor === 0 && col === bays - 1) {
        rect(u, .29, sash, 1.05, -.015, "#d4c8b1");
        rect(u + .05, .29, sash - .1, .94, -.023, "#253d35");
      } else {
        rect(u, y, sash, .68, -.015, dutch ? "#f6f2e8" : "#c2c4bf");
        rect(u + .044, y + .055, sash - .088, .56, -.025, "#48616a");
        if (dutch) {
          rect(u, y + .39, sash, .034, -.03, "#f6f2e8");
          rect(u + sash / 2 - .016, y + .05, .032, .57, -.03, "#f6f2e8");
        }
      }
    }
  }
}
