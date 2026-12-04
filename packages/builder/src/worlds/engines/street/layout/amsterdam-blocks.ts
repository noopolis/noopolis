import { canalWidth, crossStreetHalf } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBand, CanalBelt, CanalFrontage } from "../../../shared/layout/city-layout-types.ts";
import type { CityBlock } from "../../../shared/layout/city-layout.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { bridgeGrade, bridgeHalfSpan, bridgeStations, quayRoadOffset } from "./amsterdam-paths.ts";
import { drawCanalParcel } from "./canal-parcel-art.ts";
import { house, workplace } from "./city-buildings.ts";
import { drawCityPark } from "./city-parks.ts";
import { AMSTERDAM_ROAD, AMSTERDAM_WATER, AMSTERDAM_WATER_DEEP, AMSTERDAM_WATER_LIGHT, amsterdamElmColor } from "./skin-amsterdam.ts";
import { BERLIN_LINDEN_FOLIAGE, BERLIN_ROAD, BERLIN_SPREE_WATER } from "./skin-berlin.ts";
import { TOKYO_FOLIAGE, TOKYO_ROAD } from "./skin-tokyo.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { furnitureStyle } from "./street-dressing.ts";
import { drawStreetLamp } from "./street-light-placement.ts";
import { paintStreetPaths } from "./street-paths-paint.ts";
import type { Point3, RoadSection, StreetLamp, StreetNetwork } from "./street-path-types.ts";
import { lampSurfaces, pavingGround } from "./street-paving.ts";
import { drawn } from "./street-scene.ts";
import { neighborhoodBlockTrees } from "./street-trees.ts";
import type { StreetTree } from "./street-trees.ts";
import type { NeighborhoodLayout } from "./street-scene.ts";

const half = canalWidth / 2;
const land = .275;
const water = .043;
const brick = "#844738";
const blueStone = "#8c9193";
const iron = "#282c2d";
const cycleRed = "#b45141";
const trees = ["#6e9667", "#81a472", "#608877"];

function drawTree(m: CitySolids, { x, z, base, size, variant, tag }: StreetTree, architecture?: string): void {
  const palette = architecture === "berlin" ? BERLIN_LINDEN_FOLIAGE : architecture === "tokyo" ? TOKYO_FOLIAGE : trees;
  const color = architecture === "amsterdam" ? amsterdamElmColor(variant) : palette[variant % palette.length]!;
  m.tag(tag ?? null);
  m.box(x, base, z, .13 * size, 1.55 * size, .13 * size, "#695449");
  m.crown(x, base + 1.24 * size, z, .9 * size, 1.67 * size, color);
}

function plotGarden(m: CitySolids, block: CityBlock, front: CanalFrontage, dutch: boolean): void {
  const { left, right } = block.canalBlock!;
  const { side, facade, gardenZ, inland, alleyX } = front;
  const back = facade + side * 4.5;
  const long = Math.abs(inland - back);
  const mid = (back + inland) / 2;
  const lo = left + 1.76, hi = right - 1.76;
  m.tag(block.district.id);
  m.ground((lo + hi) / 2, mid, hi - lo, long, land + .008, "#819661");
  for (const x of [lo, hi]) {
    const wall = dutch ? brick : "#8a8b7b";
    const lowZ = Math.min(back, inland), highZ = Math.max(back, inland);
    for (const [a, b] of [[lowZ, gardenZ - .6], [gardenZ + .6, highZ]] as const) {
      if (b > a) m.box(x, land, (a + b) / 2, .14, .55, b - a, wall);
    }
  }
  if (inland !== gardenZ) {
    m.box((lo + hi) / 2, land, inland, hi - lo, .63, .15, dutch ? brick : "#8a8b7b");
    m.box((lo + hi) / 2, land + .63, inland, hi - lo + .04, .045, .18, dutch ? blueStone : "#a2a192");
  }
  for (let x = lo + 1.8; x < hi - 1.3; x += 2.45) {
    if (Math.abs(x - alleyX) < 1.45) continue;
    const z = back + side * .94;
    if (Math.abs(z - gardenZ) < .8) continue;
    m.box(x, land, z, 1.75, .21, .5, "#4e7045");
  }
  m.tag(null);
}

// Span the water with an open vault, using the very same deck stations as the route graph.
function drawBridge(m: CitySolids, x: number, z: number, road: string, dutch: boolean): void {
  const stones = dutch ? brick : "#8e9997";
  const arch = (at: number) => .07 + .46 * Math.sqrt(Math.max(0, 1 - ((at - z) / 4.62) ** 2));
  function surface(lo: number, hi: number, a: number, b: number, low: number, high: number, color: string) {
    m.face([[x + lo, low, a], [x + lo, high, b], [x + hi, high, b], [x + hi, low, a]], color);
  }
  const zs = bridgeStations(z);
  for (const side of [-1, 1]) {
    m.box(x, -.48, z + side * (half + .08), 2 * crossStreetHalf, .76, .9, stones);
  }
  for (let i = 1; i < zs.length; i++) {
    const a = zs[i - 1]!, b = zs[i]!, ya = bridgeGrade(a, z), yb = bridgeGrade(b, z);
    surface(-crossStreetHalf, crossStreetHalf, a, b, ya + .004, yb + .004, road);
    surface(-crossStreetHalf, crossStreetHalf, a, b, arch(a), arch(b), stones);
    for (const side of [-1, 1]) {
      const fx = x + side * crossStreetHalf;
      const panel = (bottomA: number, bottomB: number, topA: number, topB: number, color: string) => {
        m.face([[fx, bottomA, a], [fx, bottomB, b], [fx, topB, b], [fx, topA, a]], color, side < 0 ? .9 : 1);
      };
      panel(arch(a), arch(b), ya + .09, yb + .09, stones);
      panel(arch(a) - .08, arch(b) - .08, arch(a) + .075, arch(b) + .075, dutch ? "#a96649" : "#b3b9b6");
      panel(ya + .29, yb + .29, ya + .325, yb + .325, dutch ? iron : "#485858");
      m.box(fx, yb + .045, b, .077, .29, .077, dutch ? iron : "#485858");
      if (dutch) {
        const edge = side * .86;
        surface(Math.min(edge, edge - side * .21), Math.max(edge, edge - side * .21), a, b, ya + .009, yb + .009, cycleRed);
      }
    }
  }
}

function mooredHouseboat(m: CitySolids, x: number, z: number, side: number, variant: number): void {
  m.box(x, -.16, z, 3.92, .27, 1.26, "#2b2a29");
  m.box(x, .12, z, 2.88, .61, 1.08, variant % 2 === 0 ? "#42635b" : "#534e4a");
  m.box(x, .73, z, 3.08, .08, 1.16, "#545550");
  for (const dx of [-.88, 0, .88]) {
    m.box(x + dx, .36, z - side * .54, .52, .26, .028, "#f6f2e8");
    m.box(x + dx, .39, z - side * .56, .44, .2, .018, "#7ca3a4");
  }
  m.box(x + .74, .235, z + side * .74, .34, .05, .6, "#9c7c56");
}

function drawCanal(m: CitySolids, canal: CanalBand, road: string, waterColor: string, dutch: boolean) {
  const { z, crossings, left, right } = canal;
  const width = right - left, cx = (left + right) / 2;
  m.ground(cx, z, width, canalWidth, water, waterColor);
  for (let i = 0; i < Math.floor(width * 3); i++) {
    const rx = left + (i * 3.71) % width;
    const rz = z + ((i * 73) % 97) / 97 * (canalWidth - .52) - half + .26;
    m.ground(rx, rz, .18 + (i % 4) * .14, .025, water + .006,
      dutch ? i % 3 === 0 ? AMSTERDAM_WATER_LIGHT : AMSTERDAM_WATER_DEEP : "#84b3ac");
  }
  for (const side of [-1, 1]) {
    const bank = z + side * half;
    m.box(cx, -.45, bank + side * .075, width, .72, .15, dutch ? brick : "#778785");
    m.box(cx, land, bank + side * .105, width, .047, .22, dutch ? blueStone : "#a5aaa3");
    crossings.slice(1).forEach((rightCross, i) => {
      const leftCross = crossings[i]!;
      const lo = leftCross + crossStreetHalf + .18, hi = rightCross - crossStreetHalf - .18;
      if (dutch) {
        for (let x = lo + 2.1; x < hi; x += 3.6) {
          m.box(x, land, bank + side * .21, .095, .43, .095, iron);
          m.oval(x, land + .43, bank + side * .21, .055, .055, iron, 8);
        }
        const bikeZ = z + side * (quayRoadOffset - .9);
        pavingGround(m, (lo + hi) / 2, bikeZ, hi - lo, .39, .293, cycleRed);
        const boatX = leftCross + (rightCross - leftCross) * (side < 0 ? .35 : .68);
        if (Math.min(boatX - leftCross, rightCross - boatX) > crossStreetHalf + 2.15)
          mooredHouseboat(m, boatX, bank - side * 1.05, side, i);
      }
    });
  }
  for (const x of crossings) drawBridge(m, x, z, road, dutch);
}

function paintRoad(m: CitySolids, section: RoadSection, color: string, canals: CanalBand[]): void {
  const { points, halfWidth, surface } = section;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    if (surface === "bridge" && canals.some(c => Math.abs((a[2] + b[2]) / 2 - c.z) < bridgeHalfSpan)) continue;
    const dx = Math.abs(b[0] - a[0]), dz = Math.abs(b[2] - a[2]);
    pavingGround(m, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, dx || 2 * halfWidth, dz || 2 * halfWidth, .286, color);
  }
}

function drawGround(m: CitySolids, belt: CanalBelt, bounds: [number, number, number, number]) {
  const [left, right, near, far] = bounds, width = right - left, x = (left + right) / 2;
  const soil = "#ada894";
  m.box(x, -1.42, (near + far) / 2, width, 1.28, far - near, soil);
  let from = near;
  for (const canal of belt.canals) {
    pavingGround(m, x, (from + canal.z - half) / 2, width, canal.z - half - from, land, soil);
    const end = canal.right;
    if (end < right) pavingGround(m, (end + right) / 2, canal.z, right - end, canalWidth, land, soil);
    from = canal.z + half;
  }
  pavingGround(m, x, (from + far) / 2, width, far - from, land, soil);
}

export function canalBeltMesh(city: NeighborhoodLayout, belt: CanalBelt, paths: StreetNetwork, dressing?: StreetDressing): CitySolids {
  const m = citySolids(), architecture = dressing?.architecture;
  const dutch = architecture === "amsterdam", roman = architecture === "roman";
  const road = dutch ? AMSTERDAM_ROAD : architecture === "berlin" ? BERLIN_ROAD : architecture === "tokyo" ? TOKYO_ROAD : "#818a88";
  const waterColor = dutch ? AMSTERDAM_WATER : architecture === "berlin" ? BERLIN_SPREE_WATER : "#6ba9a8";
  drawGround(m, belt, city.bounds);
  for (const block of city.blocks) {
    for (const front of block.canalBlock!.fronts) plotGarden(m, block, front, dutch);
    for (const place of [...block.homes, ...block.civic]) {
      const art = dressing?.forPlace?.(place.id, place.district) ?? dressing;
      const building = drawn(place);
      if (place.kind === "park") drawCityPark(m, building, false, art);
      else if (block.layout === "amsterdam") drawCanalParcel(m, building, art);
      else (place.kind === "house" ? house : workplace)(m, building, art);
    }
  }
  m.tag(null);
  for (const section of paths.roads) paintRoad(m, section, road, belt.canals);
  for (const canal of belt.canals) drawCanal(m, canal, road, waterColor, dutch);
  for (const tree of neighborhoodBlockTrees(city)) drawTree(m, tree, architecture);
  m.tag(null);
  paintStreetPaths(m, paths, undefined, false, roman, dressing);
  const scale = .7, style = furnitureStyle(dressing, "lamp", roman);
  const surfaces = lampSurfaces(m);
  for (const { z, crossings } of belt.canals) {
    for (const left of crossings.slice(0, -1)) for (const side of [-1, 1]) {
      const x = left + 4.8, verge = z + side * (half + .42);
      const base: Point3 = [x, land, verge], center: Point3 = [x, land, verge + side * .74];
      const lamp: StreetLamp = {
        id: "lamp/" + paths.lamps.length, era: "modern", base, center, ground: land, radius: 2.7,
        emission: [x, land + 1.65, center[2]], surfaces: surfaces(x, verge, 3.5), falloff: 2,
      };
      paths.lamps.push(lamp);
      drawStreetLamp(m, lamp, scale, 0, side, style, architecture);
    }
  }
  return m;
}
