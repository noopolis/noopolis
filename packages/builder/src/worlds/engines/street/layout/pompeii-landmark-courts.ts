import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { withBuildingFinishes } from "./ancient-finishes.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { ancientAltar, ancientTemple } from "./ancient-temple.ts";
import { edgesOf, landmarkBaseY, prism, retainingPlinth, ridgeRoof } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { forumMetres, forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import { withColumnStyle } from "./ancient-column-style.ts";
import { forumColonnadeStyle } from "./pompeii-columns.ts";
import { mercuryArch, sidePortico, southPortico } from "./pompeii-landmark-square.ts";
import { POMPEII_LM as C, POMPEII_LOOK as look } from "./skin-pompeii-landmarks.ts";

function foundation(m: CitySolids, map: CityMap, b: MapBuilding, floorTop: Material = C.marbleShade) {
  const ring = b.rings[0]!, base = landmarkBaseY(map, b);
  retainingPlinth(m, map, ring, base, C.tuff);
  prism(m, ring, base, base + .11, C.travertine, floorTop);
  return base + .11;
}

export function municipalHall(m: CitySolids, map: CityMap, b: MapBuilding) {
  const ring = b.rings[0]!, y = foundation(m, map, b);
  const [u] = forumMetres(...b.centre);
  const middle = b.name === "Curia of Pompeii";
  if (middle) withBuildingFinishes(m, map.city, "VII.8.1", () => withColumnStyle(forumColonnadeStyle, () => southPortico(m, map)));
  const front = middle ? 77.55 : 78.45, h = middle ? 8.75 : 8;
  const { box } = ancientFrame(m, forumPoint(u, front), y, forumYaw);
  prism(m, ring, y, y + .58, C.pompeianRed);
  prism(m, ring, y + .58, y + h / M, C.plaster);
  ridgeRoof(m, ring, y + h / M, .87, C.terracotta, C.marble, C.terracottaDark);
  box(0, 0, 0, 3.42, .65, 5.3, C.shade);
  box(0, -.33, .08, 3.1, .08, 4.9, C.timber);
  for (const side of [-1, 1]) {
    box(side * 1.9, -.24, 0, .45, .51, 5.45, C.marble);
    box(side * 3.8, -.04, 5.65, 1.35, .29, 1.42, C.shade);
    for (let i = 0; i < 4; i++) box(side * 3.8 - .45 + i * .3, -.2, 5.65, .07, .1, 1.42, C.bronze);
  }
  box(0, -.24, 5.45, 4.7, .65, .47, C.marble);
  return y + h / M + .87;
}

export function holitorium(m: CitySolids, map: CityMap, b: MapBuilding) {
  const y = foundation(m, map, b);
  withBuildingFinishes(m, map.city, "VII.8.1", () => withColumnStyle(forumColonnadeStyle, () => sidePortico(m, map, true)));
  const { box } = ancientFrame(m, forumPoint(-30.8, -42.7), y, forumYaw);
  box(-4.4, 0, 0, .55, 34, 6.1, C.brick);
  for (const sign of [-1, 1]) {
    box(0, sign * 16.8, 0, 9.2, .55, 5.9, C.tuff);
    box(sign * 3.9, -.5, 0, 1.5, .47, 5.9, C.brick);
  }
  // Scars of the openings and cross wall of VII.7.29 space 1. Leave the rebuilding hall unroofed.
  for (const v of [-59.5, -56.8, -52.1, -48.6, -44, -42.3, -38, -35, -30.8, -26])
    box(4.35, v + 42.7, 0, .68, .69, 5.6, C.brick);
  box(4.35, 0, 5.6, .79, 34.2, .44, C.tuffDark);
  return y + 6.1 / M;
}

export function fortuna(m: CitySolids, map: CityMap, b: MapBuilding) {
  withBuildingFinishes(m, map.city, "VII.8.arch-ne", () => mercuryArch(m, map));
  const y = foundation(m, map, b);
  // West stair, porch C, cella D and rear niche E of VII.4.1.
  const f = ancientFrame(m, forumPoint(12.05, -141.46), y, forumYaw - .151);
  return ancientTemple(f, { stair: 6.8, length: 22.8, width: 8.72, podium: 2.68, porch: 5.4,
    height: 6.9, order: "corinthian", columns: 4, splitStair: true }, look);
}

export function forumCourt(m: CitySolids, map: CityMap, b: MapBuilding) {
  const comitium = b.name === "Comitium", lares = b.name === "Sanctuary of the Public Lares";
  const y = foundation(m, map, b, lares ? ancientPaint("sectile", C.marble) : C.marbleShade);
  const height = comitium ? 4.4 : 7.1;
  for (const { a, b: end, length } of edgesOf(b.rings[0]!)) {
    const [x, z] = a, [dx, dz] = end, [u, v] = forumMetres((x + dx) / 2, (z + dz) / 2);
    if (u < 22 || (comitium && v < 56)) continue;
    const yaw = Math.atan2(dz - z, dx - x);
    const wall = ancientFrame(m, [(x + dx) / 2, (z + dz) / 2], y, yaw);
    if (lares) {
      const spanM = length * M;
      wall.box(0, 0, 0, spanM, .54, .38, C.marble);
      wall.box(0, 0, .38, spanM, .52, 3.22, C.ochre);
      wall.box(0, 0, 3.6, spanM, .58, .24, C.marble);
      wall.box(0, 0, 3.84, spanM, .48, height - 3.84, C.brick);
      const bays = Math.max(1, Math.round(spanM / 3.2));
      for (let i = 1; i < bays; i++) {
        wall.box((i / bays - .5) * spanM, 0, .38, .34, .58, 3.22, C.marble);
      }
    } else {
      wall.box(0, 0, 0, length * M, .48, height, C.plaster);
    }
    wall.box(0, 0, height, length * M, .66, .32, C.travertine);
  }
  const [x, z] = comitium ? [21.5, 63] : lares ? [17.6, -26.4] : [20.4, -3.8];
  const f = ancientFrame(m, forumPoint(x, z), y, forumYaw);
  const span = comitium ? 17 : lares ? 18 : 14;
  ancientColumnRow(m, f.at(0, -span / 2), f.at(0, span / 2), comitium ? 7 : 6,
    y, height / M, lares ? .18 : .16, "corinthian", C.marble, lares ? C.marble : C.marbleShade, forumYaw);
  f.box(0, 0, height, .86, span + .65, .57, C.marble);
  if (comitium) {
    withBuildingFinishes(m, map.city, "VII.8.1", () => withColumnStyle(forumColonnadeStyle, () => sidePortico(m, map, false)));
    for (let i = 0; i < 3; i++) f.box(11, 6.8 + i * .55, 0, 15, .55, (i + 1) * .28, C.tuff);
  } else if (lares) {
    f.box(22.8, 0, 0, 3.8, 5.2, .38, C.marble);
    f.box(22.8, 0, .38, 3.6, 5.0, .82, C.ochre);
    for (const side of [-1, 1]) {
      const [cx, cz] = f.at(19.6, 2.72 * side);
      ancientColumn(m, cx, y, cz, .36 / M, 6.7 / M, "corinthian", C.marble, C.marble, forumYaw);
    }
    f.box(19.6, 0, 6.7, 1.1, 6.4, .57, C.marble);
  } else {
    ancientAltar(f, 9, 0, 0, look);
    const shrine = ancientFrame(m, forumPoint(34, -3.4), y, forumYaw);
    return ancientTemple(shrine, { stair: 2.2, length: 11, width: 6.5, podium: 1.5,
      porch: 2.7, height: 4.8, columns: 4, order: "corinthian" }, look);
  }
  return y + (height + .57) / M;
}
