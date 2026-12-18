// Plan coordinates in Forum metres. Sources and alignment in docs/cities/pompeii/architecture.md.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumn } from "./ancient-orders.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { barrelVault } from "./ancient-vault.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { forumPoint, forumYaw, marinaDepth, marinaWidth } from "./pompeii-forum-frame.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const grade = (map: CityMap, p: Point2) => GROUND_Y + map.groundOffset(...p);

function arch(m: CitySolids, map: CityMap, u: number, v: number, width: number, depth: number, span: number, spring: number) {
  const centre = forumPoint(u, v), base = grade(map, centre);
  const { box } = ancientFrame(m, centre, base, forumYaw);
  const pier = (width - span) / 2, crown = spring + span / 2 + .48;
  for (const sign of [-1, 1]) {
    const x = sign * (span + pier) / 2;
    box(x, 0, -.55, pier, depth, crown + .55, C.travertine);
    box(x, 0, -.3, pier + .2, depth + .35, .89, C.marbleShade);
    box(x, 0, spring - .22, pier + .16, depth + .22, .22, C.marble);
    for (const side of [-1, 1]) {
      box(x, side * depth / 2, .65, pier * .64, .1, spring - 1, C.marble);
      box(x, side * depth / 2, .85, pier * .45, .13, spring - 1.4, C.ochre);
    }
  }
  barrelVault(m, centre, forumYaw, base + spring / M, span, depth, base + crown / M, C.travertine, C.marbleShade);
  box(0, 0, crown, width + .32, depth + .4, .29, C.marble);
  box(0, 0, crown + .29, width, depth, 1.25, C.travertine);
  box(0, 0, crown + 1.54, width + .43, depth + .45, .28, C.marble);
}

export function capitolArches(m: CitySolids, map: CityMap) {
  arch(m, map, -15.95, -47.25, 5.7, 2.45, 3.2, 4);
  arch(m, map, 6.9, -78.65, 10.1, 2.4, 3.8, 4.65);
  arch(m, map, -17.2, -75.5, 6.6, 2.3, 3.6, 4);
  // A dismantled east counterpart. Do not close the sightline to the northeast arch.
  const { box } = ancientFrame(m, forumPoint(6.6, -47.25), grade(map, forumPoint(6.6, -47.25)), forumYaw);
  for (const side of [-1, 1]) box(side * 2.25, 0, -.08, 1.22, 2.3, .32, C.limestone);
}

export function mercuryArch(m: CitySolids, map: CityMap) {
  arch(m, map, 5.9, -154.7, 6.25, 2.4, 3.86, 4.2);
}

function portico(m: CitySolids, map: CityMap, x: number, z: number, length: number, bays: number, depth: number, turn: number) {
  const centre = forumPoint(x, z), base = grade(map, centre), yaw = forumYaw + turn;
  const { box, at } = ancientFrame(m, centre, base, yaw);
  const stone = turn < 0 ? C.travertine : C.limestone;
  box(0, depth / 2, -.15, length, depth + .85, .36, stone);
  // Doric lower order, Ionic gallery and the continuous tiled eaves above it.
  for (let i = 0; i <= bays; i++) {
    const u = (i / bays - .5) * length, [cx, cz] = at(u, 0);
    ancientColumn(m, cx, base + .21 / M, cz, .39 / M, 3.9 / M, "doric", stone, C.marbleShade, yaw);
    ancientColumn(m, cx, base + 4.88 / M, cz, .245 / M, 3.12 / M, "ionic", C.marbleShade, C.marble, yaw);
    if (i % 2 === 0) box(u, depth - .3, .21, .5, .5, 7.79, C.tuff);
  }
  for (const y of [4.11, 8]) {
    box(0, 0, y, length + .65, .82, .48, stone);
    box(0, -.1, y + .44, length + .8, 1, .14, C.marble);
    box(0, depth / 2, y + .58, length + .8, depth + 1.2, .19, y === 8 ? C.terracotta : C.travertine);
    const corners = [[-length / 2, 0], [length / 2, 0], [length / 2, depth], [-length / 2, depth]] as const;
    m.face(corners.map(([u, v]) => {
      const [px, pz] = at(u, v);
      return [px, base + (y + .58) / M, pz];
    }), C.timber, .68);
  }
  box(0, 0, 4.88, length, .22, .73, C.tuff);
  box(0, 0, 5.61, length, .32, .12, C.marbleShade);
  box(0, -.55, 8.67, length + .85, .24, .24, C.terracottaDark);
}

export function southPortico(m: CitySolids, map: CityMap) {
  portico(m, map, -2.7, 71, 34.2, 12, 6.2, 0);
  arch(m, map, -2.05, 64.35, 4.2, 4.4, 2.65, 2.4);
  for (const [x, z, width, depth] of [[-10.85, 63.55, 6, 5], [7.2, 63.45, 3.8, 3.4]] as const) {
    const centre = forumPoint(x, z);
    const { box } = ancientFrame(m, centre, grade(map, centre), forumYaw);
    box(0, 0, -.12, width, depth, .54, C.limestone);
    box(0, 0, .42, width - .42, depth - .42, 1.4, C.travertine);
    box(0, 0, 1.82, width, depth, .21, C.marble);
  }
}

export function sidePortico(m: CitySolids, map: CityMap, west: boolean) {
  // Runs meet the returns of the south range. The east walk narrows past the Lares.
  if (west) portico(m, map, -19.8, 5.2, 143.6, 48, 5.2, Math.PI / 2);
  else {
    portico(m, map, 14.4, 36.1, 81.8, 28, 4.7, -Math.PI / 2);
    portico(m, map, 14.4, -22.4, 34, 12, 1.38, -Math.PI / 2);
    portico(m, map, 14.4, -54.4, 29, 10, 4.2, -Math.PI / 2);
  }
}

export function mensa(m: CitySolids, map: CityMap) {
  const centre = forumPoint(-25.5, -11.2);
  const { box, at, base } = ancientFrame(m, centre, grade(map, centre), forumYaw + Math.PI / 2);
  for (const side of [-1, 1]) {
    box(side * 1.33, .24, -.1, .21, 1.3, 2.25, C.tuff);
    box(side * .91, -.32, 0, .22, .48, .82, C.limestone);
    box(side * .91, .12, .8, .2, .3, .65, C.marble);
  }
  box(0, .24, 2.15, 2.88, 1.3, .29, C.travertine);
  for (const [n, z, h] of [[9, -.32, .82], [3, .12, 1.45]] as const) {
    box(0, z, h, 2.48, .55, .19, C.limestone);
    for (let i = 0; i < n; i++) {
      const [x, y] = at((i - (n - 1) / 2) * 2.22 / n, z);
      const r = (n === 3 ? .19 : .115 - .006 * i) / M;
      m.oval(x, base + (h + .195) / M, y, r, r, C.shade, 8);
    }
  }
}

export function drawMarina(m: CitySolids, map: CityMap, b: MapBuilding) {
  const frame = landmarkFrame(b.rings[0]!);
  const yaw = frame.yaw + (frame.u[0] < 0 ? Math.PI : 0) - Math.PI / 2;
  const centre: Point2 = [frame.cx, frame.cz], ground = grade(map, centre);
  const { at, box } = ancientFrame(m, centre, ground, yaw);
  // Left on the ascent is north. The two portals feed a common uphill barrel.
  const depth = marinaDepth, half = marinaWidth / 2, throat = 4;
  for (const side of [-1, 1]) box(side * (half + 3.95) / 2, 0, -2, half - 3.95, depth, 10.3, C.tuff);
  const portal = (u: number, v: number, width: number, d: number, spring: number) => {
    barrelVault(m, at(u, v), yaw, ground + spring / M, width, d, ground + 8.3 / M, C.tuff, C.limestone);
  };
  // Separate the uphill vault by 2 cm from the front double portals so spandrel planes never z-fight.
  portal(0, throat / 2 + .01, 7.9, depth - throat - .02, 3.9);
  const front = (throat - depth) / 2;
  for (const [x, width] of [[-3.1, 1.7], [1.5, .9], [3.825, .25]] as const)
    box(x, front, -2, width, throat, 10.3, C.tuff);
  portal(-.6, front, 3.3, throat, 3.75);
  portal(2.825, front, 1.75, throat, 2.6);
  box(0, 0, 8.3, half * 2, depth, .6, C.limestone);
  for (const side of [-1, 1]) box(side * (half - .28), 0, 8.9, .56, depth, 1, C.tuff);
  for (let i = 0; i < 7; i++) {
    const v = -depth / 2 - 1 + .39 * i;
    box(2.825, v, -1.6, 1.7, .39, 1.6 + (grade(map, at(2.825, v)) - ground) * M + .13 * (i + 1), C.basalt);
  }
  return ground + 9.9 / M;
}
