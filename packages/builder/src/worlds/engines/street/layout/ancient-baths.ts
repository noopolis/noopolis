// Detailed fixtures only for an open bath floor. Dimensions in metres, origin at each room centre.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { lathe, polygon, prism } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ancientFrame } from "./ancient-temple.ts";
import type { AncientLook } from "./ancient-orders.ts";
import type { Point2 } from "./street-path-types.ts";

export interface BathRoom {
  kind: "apodyterium" | "frigidarium" | "tepidarium" | "caldarium";
  centre: Point2;
  width: number;
  length: number;
  yaw: number;
}

export function bathRoom(m: CitySolids, room: BathRoom, y: number, look: AncientLook) {
  const { centre, yaw, width, length, kind } = room;
  const { box, at } = ancientFrame(m, centre, y, yaw);
  const w = width / 2, l = length / 2;
  if (kind === "frigidarium") {
    const [x, z] = centre, radius = Math.min(w, l) / M;
    prism(m, polygon(x, z, radius * .85, 24), y, y + .09, look.stone, look.marble);
    prism(m, polygon(x, z, radius * .77, 24), y + .09, y + .18, look.trim, look.water);
    lathe(m, x, z, [[radius * .76, y + .18], [radius * .76, y + .23], [radius * .8, y + .23],
      [radius * .8, y + .09]], 24, look.marble);
    for (let i = 0; i < 16; i++) {
      if (i === 0 || i === 8) continue;
      const a = i * Math.PI / 8;
      m.box(x + Math.sin(a) * radius, y, z + Math.cos(a) * radius, .4 * radius, .6, .1, look.wall, -a);
    }
    return;
  }
  for (const side of [-1, 1]) {
    const edge = side * (w - .12);
    // Open passages at the ends. Half-height walls keep the equipment visible in cutaway.
    box(edge, 0, 0, .24, length - 2, 1.4, look.wall);
    box(0, side * (l - .12), 0, width - 1.5, .24, 1.4, look.wall);
    if (kind === "caldarium") continue;
    box(side * (w - .5), 0, 0, .54, length - 2.2, .45, look.stone);
    box(side * (w - .5), 0, .45, .6, length - 2.2, .09, look.marble);
    if (kind === "tepidarium") {
      // Telamones between clothes niches, supporting the upper ledge with both arms.
      const count = Math.floor(length - 2);
      box(edge, 0, 1.38, .32, length - 2, 1.06, look.brick);
      box(side * (w - .32), 0, 2.44, .64, length - 2, .16, look.trim);
      for (let i = 0; i < count; i++) {
        const v = (i - (count - 1) / 2) * (length - 2.4) / (count - 1), u = side * (w - .42);
        box(u, v, 1.11, .26, .34, .18, look.trim);
        box(u, v, 1.78, .2, .35, .36, look.stone);
        box(u, v, 2.14, .22, .21, .24, look.marble);
        for (const sign of [-1, 1]) {
          box(u, v + sign * .085, 1.29, .15, .12, .5, look.stone);
          box(u, v + sign * .22, 2.02, .13, .1, .42, look.marble);
        }
      }
    }
  }
  if (kind === "caldarium") {
    box(0, -l + 1.65, 0, width - .65, 2.65, .64, look.marble);
    box(0, -l + 1.65, .64, width - 1.1, 2.2, .03, look.water);
    box(0, -l + 3.25, 0, width - .9, .55, .28, look.trim);
    const [x, z] = at(0, l - 2.45);
    lathe(m, x, z, [[.38, y], [.18, y + .25], [.55, y + .39], [.56, y + .46],
      [.5, y + .46], [.47, y + .415]], 20, look.marble);
    m.oval(x, y + .42, z, .48, .48, look.water, 20);
  }
}
