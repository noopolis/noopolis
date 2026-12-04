import { canalFabric } from "../../../shared/layout/canal-fabric.ts";
import { drawFacadeRow } from "./canal-frontage-art.ts";
import { moorBoats, parkedFiets } from "./amsterdam-canal-life.ts";
import { amsterdamTreePit } from "./amsterdam-streetscape.ts";
import { bendOffset, bendX, canalWidth, crossStreetHalf } from "../../../shared/layout/amsterdam-layout.ts";
import type { CanalBand, CanalBelt, CanalFrontage } from "../../../shared/layout/city-layout-types.ts";
import type { CityBlock } from "../../../shared/layout/city-layout.ts";
import { citySolids, illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { cycleOffset } from "./amsterdam-lanes.ts";
import { canalTerrain, plantagePark } from "./amsterdam-landscape.ts";
import { archSoffit, archTrim, bridgeClass, crossCanalHalf, dockSites, waterLevel } from "./amsterdam-water.ts";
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
const water = waterLevel;
const brick = "#844738";
const blueStone = "#8c9193";
const iron = "#282c2d";
const cycleRed = "#b45141";
const trees = ["#6e9667", "#81a472", "#608877"];

function drawTree(m: CitySolids, { x, z, base, size, variant, tag }: StreetTree, architecture?: string): void {
  const palette = architecture === "berlin" ? BERLIN_LINDEN_FOLIAGE : architecture === "tokyo" ? TOKYO_FOLIAGE : trees;
  const color = architecture === "amsterdam" ? amsterdamElmColor(variant) : palette[variant % palette.length]!;
  m.tag(tag ?? null);
  if (architecture === "amsterdam" && !tag) amsterdamTreePit(m, x, base, z, size);
  m.box(x, base, z, .13 * size, 1.55 * size, .13 * size, "#695449");
  m.crown(x, base + 1.24 * size, z, .9 * size, 1.67 * size, color);
}

function plotGarden(m: CitySolids, block: CityBlock, front: CanalFrontage, dutch: boolean): void {
  const { left, right } = block.canalBlock!;
  const { side, facade, gardenZ, inland, alleyX } = front;
  const back = facade + side * 5.4;
  const long = Math.abs(inland - back);
  const mid = (back + inland) / 2;
  const lo = left + 1.76, hi = right - 1.76;
  m.tag(block.district.id);
  m.ground((lo + alleyX - .58) / 2, mid, alleyX - .58 - lo, long, land + .008, "#819661");
  // Private garden walls flank the public alley and the separate hofje.
  for (const x of [lo, alleyX - .58])
    m.box(x, land, mid, .12, .64, long, dutch ? brick : "#8a8b7b");
  m.box((lo + alleyX - .58) / 2, land, inland, alleyX - .58 - lo, .62, .14, dutch ? brick : "#8a8b7b");
  m.ground((alleyX + hi)/2, gardenZ, hi-alleyX, 1.35, land+.015, "#ac9e88");
  // Each attached home has its own hedge and fruit tree behind the rear wall.
  for (const house of block.homes.filter(h => h.side === side)) {
    const x = house.x - house.lotWidth! / 2;
    m.box(x, land, mid, .12, .49, long, "#4e7045");
    m.box(house.x, land, mid, .11, .83, .11, "#745a48");
    m.crown(house.x, land + .73, mid, .53, .69, "#63814f");
  }
  for (let x = lo + 1.8; x < alleyX - 1.45; x += 2.45) {
    const z = back + side * .94;
    if (Math.abs(z - gardenZ) < .8) continue;
    m.box(x, land, z, 1.75, .21, .5, "#4e7045");
  }
  if (dutch) {
    const shedX = lo + .85, shedZ = inland - side * .72;
    m.box(shedX, land, shedZ, 1.28, .76, .94, "#704c3f");
    m.roof(shedX, land+.76, shedZ, 1.39, .32, 1.04, "#464946", brick);
    m.box(shedX, land, shedZ-side*.48, .42, .65, .04, "#294438");
  }
  m.tag(null);
}

// Span the water with an open vault, using the very same deck stations as the route graph.
function drawBridge(m: CitySolids, x: number, z: number, road: string, dutch: boolean, kind: string): void {
  const triple = kind === "access-bridge";
  const parapet = dutch ? .22 : .095;
  const stones = dutch ? "#683e34" : "#8e9997";
  const arch = (at: number) => {
    const offset = Math.abs(at-z);
    if (offset >= 1.35) return archSoffit(offset,triple);
    // Keep the crown chord identical to the boat clearance calculation.
    return archSoffit(0,triple) + (archSoffit(1.35,triple)-archSoffit(0,triple)) * offset/1.35;
  };
  function surface(lo: number, hi: number, a: number, b: number, low: number, high: number, color: string) {
    m.face([[x + lo, low, a], [x + lo, high, b], [x + hi, high, b], [x + hi, low, a]], color);
  }
  const joints = dutch ? Array.from({ length: 41 }, (_, i) => z + (i-20)*.25) : [];
  const zs = [...new Set([...bridgeStations(z), ...joints, ...(triple ? [-3.9,-2.65,2.65,3.9].map(v=>z+v) : [])])].sort((a,b)=>a-b);
  if (triple) for (const side of [-1,1]) m.box(x,-.45,z+side*2.65,2*crossStreetHalf,.67,.23,stones);
  for (const side of [-1, 1]) {
    m.box(x, -.48, z + side * (half + .08), 2 * crossStreetHalf, .76, .9, stones);
  }
  for (let i = 1; i < zs.length; i++) {
    const a = zs[i - 1]!, b = zs[i]!, ya = bridgeGrade(a, z), yb = bridgeGrade(b, z);
    surface(-crossStreetHalf, crossStreetHalf, a, b, ya + .004, yb + .004, dutch ? "#554c47" : road);
    surface(-crossStreetHalf, crossStreetHalf, a, b, arch(a), arch(b), dutch ? "#402d29" : stones);
    for (const side of [-1, 1]) {
      const fx = x + side * crossStreetHalf;
      const panel = (bottomA: number, bottomB: number, topA: number, topB: number, color: string, relief = 0) => {
        const px = fx+side*relief;
        m.face([[px, bottomA, a], [px, bottomB, b], [px, topB, b], [px, topA, a]], color, side < 0 ? .9 : 1);
      };
      panel(arch(a), arch(b), ya + parapet, yb + parapet, stones);
      panel(arch(a) - archTrim, arch(b) - archTrim, arch(a) + .075, arch(b) + .075, dutch ? i % 2 ? "#cebea6" : "#bba992" : "#b3b9b6", .018);
      panel(ya + parapet+.27, yb + parapet+.27, ya + parapet+.305, yb + parapet+.305, dutch ? iron : "#485858");
      if (!dutch || i % 3 === 0) m.box(fx, yb + parapet, b, .059, .3, .077, dutch ? iron : "#485858");
      if (dutch) {
        panel(ya+parapet-.03,yb+parapet-.03,ya+parapet+.021,yb+parapet+.021,"#aea598", .021);
        panel(ya+parapet+.13,yb+parapet+.13,ya+parapet+.155,yb+parapet+.155,iron);
        if (Math.abs(b-z) < .001 || triple && Math.abs(Math.abs(b-z)-3.9) < .001)
          m.box(fx,arch(b)-archTrim,b,.092,.22,.16,"#dfd2b9");
        const edge = side * .86;
        surface(Math.min(edge, edge - side * .21), Math.max(edge, edge - side * .21), a, b, ya + .009, yb + .009, "#864d40");
      }
    }
  }
  if (dutch) for (const side of [-1,1]) {
    const fx = x + side * crossStreetHalf;
    for (const dz of [-4.7,4.7]) {
      const y = bridgeGrade(z+dz,z);
      m.box(fx,y,z+dz,.17,.44,.17,iron);
      m.box(fx,y+.42,z+dz,.078,.49,.078,iron);
      m.crown(fx,y+.9,z+dz,.164,.29,illuminated("#f8e2ad"));
      m.box(fx,y+1.17,z+dz,.13,.057,.13,iron);
    }
    for (const dz of [-.95,.36]) parkedFiets(m,fx-side*.14,bridgeGrade(z+dz,z)+.019,z+dz,Math.PI/2);
  }
}

function drawCanal(m: CitySolids, canal: CanalBand, road: string, waterColor: string, dutch: boolean) {
  const { z, crossings, left, right } = canal;
  const width = right - left;

  for (let i = 0; i < Math.floor(width * 3); i++) {
    const rx = left + (i * 3.71) % width;
    const rz = z + bendOffset(rx) + ((i * 73) % 97) / 97 * (canalWidth - .52) - half + .26;
    m.ground(rx, rz, .34 + (i % 5) * .22, .029, water + .006,
      dutch ? i % 3 === 0 ? AMSTERDAM_WATER_LIGHT : AMSTERDAM_WATER_DEEP : waterColor);
  }
  for (const side of [-1, 1]) {
    const bank = z + side * half;
    for (const [a,b] of [[left+crossCanalHalf,bendX],[bendX,right-crossCanalHalf]] as const) {
      const za=bank+bendOffset(a), zb=bank+bendOffset(b);
      if (dutch) {
        for (const [inner,outer,color] of [[0,.22,"#1d3836"],[.22,.52,"#244441"]] as const)
          m.face([[a,water+.004,za-side*inner],[b,water+.004,zb-side*inner],
            [b,water+.004,zb-side*outer],[a,water+.004,za-side*outer]],color);
      }
      m.face([[a,-.45,za],[a,land,za],[b,land,zb],[b,-.45,zb]], dutch ? brick : "#778785");
      m.face([[a,land+.012,za],[a,land+.012,za+side*.22],[b,land+.012,zb+side*.22],[b,land+.012,zb]], dutch ? blueStone : "#a5aaa3");
    }
    crossings.slice(1).forEach((rightCross, i) => {
      const leftCross = crossings[i]!;
      const lo = leftCross + crossStreetHalf + .18, hi = rightCross - crossStreetHalf - .18;
      if (dutch) {
        for (let x = lo + 2.1; x < hi; x += 3.6) {
          m.box(x, land, bank + side * .21, .095, .43, .095, iron);
          m.oval(x, land + .43, bank + side * .21, .055, .055, iron, 8);
        }
        const bikeZ = z + side * (quayRoadOffset - cycleOffset);
        pavingGround(m, (lo + hi) / 2, bikeZ, hi - lo, .39, .293, cycleRed);
        moorBoats(m,lo,hi,bank,side,dockSites(canal),i + (side+1)/2);
      }
    });
  }
  for (const x of crossings) drawBridge(m, x, z, road, dutch, bridgeClass(canal, x));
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

export function canalBeltMesh(city: NeighborhoodLayout, belt: CanalBelt, paths: StreetNetwork, dressing?: StreetDressing): CitySolids {
  const m = citySolids(), architecture = dressing?.architecture;
  const dutch = architecture === "amsterdam", roman = architecture === "roman";
  const road = dutch ? AMSTERDAM_ROAD : architecture === "berlin" ? BERLIN_ROAD : architecture === "tokyo" ? TOKYO_ROAD : "#818a88";
  const waterColor = dutch ? AMSTERDAM_WATER : architecture === "berlin" ? BERLIN_SPREE_WATER : "#6ba9a8";
  canalTerrain(m, belt, city.bounds, waterColor, dutch);
  for (const row of canalFabric(city,belt)) drawFacadeRow(m,row,dutch);
  if (belt.park) plantagePark(m, belt.park, dutch);
  for (const block of city.blocks) {
    for (const front of block.canalBlock!.fronts) plotGarden(m,block,front,dutch);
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
