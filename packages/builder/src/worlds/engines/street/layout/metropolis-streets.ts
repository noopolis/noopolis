import { layOutPark } from "./city-parks.ts";
import { paintStreetPaths } from "./street-paths-paint.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { pavingBox, pavingGround } from "./street-paving.ts";
import { metropolisPaths, metropolisRail } from "./street-path-city.ts";
import { installTransitHub } from "./street-transit-hub.ts";
import { transitHubMesh } from "./street-transit-hub-mesh.ts";
import { transitSize } from "./street-transit-fleet.ts";
import type { MetropolisLayout } from "./street-scene.ts";
import { metropolisBuilding } from "./metropolis-buildings.ts";
import { networkSurface, type StreetDressing } from "./street-dressing.ts";
import { roadPaint } from "./street-surfaces.ts";
import { metropolisBlockTrees } from "./street-trees.ts";
import type { StreetTree } from "./street-trees.ts";

function tree(m: CitySolids, { x, z, variant, crown }: StreetTree, roman: boolean): void {
  const foliage = ["#769a74", "#739783", "#a2af74", "#588371"];
  m.oval(x + .24, .292, z + .19, .78, .49, roman ? "#bda582" : "#a0aa91", 7);
  m.box(x, .31, z, .14, .76, .14, "#8e7455");
  m.crown(x, .78, z, crown, roman ? 2.43 : 1.33, foliage[variant % foliage.length] ?? "");
}

function plaza(m: CitySolids, x: number, z: number, roman: boolean): void {
  m.ground(x, z, 10.9, 8.9, .278, roman ? "#d3b893" : "#a8be93");
  m.ground(x, z, 1.25, 8.9, .287, "#d1c7a6");
  m.ground(x, z, 10.9, 1.31, .289, "#d1c7a6");
  m.oval(x, .302, z, 1.84, 1.23, "#e6d7b9", 12);
  m.oval(x, .318, z, 1.55, .99, "#75a9a3", 12);
  m.box(x, .32, z, .41, .61, .38, "#d0b68b");
  m.oval(x, .94, z, .49, .41, "#eddbb4");
}

function flankBlock(mesh: CitySolids, x: number, z: number, w: number, d: number, roman: boolean): void {
  pavingBox(mesh, x, .043, z, w, .23, d, roman ? "#e3c89e" : "#c9c7ad");
  mesh.ground(x, z, w - 1.55, d - 1.55, .277, roman ? "#dfbc91" : "#a8be93");
  mesh.ground(x, z, w - .16, 1.15, .281, roman ? "#d0ac85" : "#dad2b6");
  mesh.ground(x, z, 1.2, d - .15, .282, roman ? "#d0ac85" : "#dad2b6");
  mesh.oval(x, .302, z, Math.min(2.1, w * .15), Math.min(1.5, d * .1), "#e6d7b9", 12);
  mesh.oval(x, .318, z, Math.min(1.7, w * .12), Math.min(1.15, d * .08), "#75a9a3", 12);
  mesh.box(x, .32, z, .41, .61, .38, "#d0b68b");
  mesh.oval(x, .94, z, .49, .41, "#eddbb4");
}

function canalMesh(m: CitySolids, city: MetropolisLayout, roman: boolean, roadDeck: string,
  railBridge?: { street: number; railZ: number }): void {
  const { canalX: x, canalWidth: width, blocks, streetWidth, bounds: [,, near, far] } = city;
  if (x === null) return;
  const z = (near + far) / 2;
  m.ground(x, z, width, far - near, .061, roman ? "#6ea5a0" : "#579ea5");
  for (let i = 0; i < (far - near) * 2; i++) {
    m.ground(x + ((((i * 29) % 43) / 42) - .5) * (width - 1.4),
      near + .37 + ((i * 1.43) % (far - near - .74)), .18 + i % 4 * .21, .048, .072, "#8cbab2");
  }
  for (const side of [-1, 1])
    m.box(x + side * (width / 2 + .09), .04, z, .47, .28, far - near, "#d7c6a9");
  const span = width + 1.1;
  const railSpan = span - 0.18;
  const posts = Math.max(4, Math.round(railSpan / 1.5));
  for (const zz of new Set(blocks.flatMap(b => [-1, 1].map(side => b.z + side * (b.depth + streetWidth) / 2)))) {
    const deckW = streetWidth * (zz === near || zz === far ? .47 : .9);
    const isRail = !!railBridge && Math.abs(zz - railBridge.street) < .01;
    const northEdge = isRail ? Math.min(zz - deckW / 2, railBridge.railZ - .8) : zz - deckW / 2;
    const southEdge = zz + deckW / 2;
    pavingBox(m, x, .084, (northEdge + southEdge) / 2, span, .2, southEdge - northEdge, "#c1b59a");
    if (zz !== near && zz !== far) pavingGround(m, x, zz, span + .04, 3.2, .292, roadDeck);
    for (const edge of [northEdge + .07, southEdge - .07]) {
      if (edge <= near || edge >= far) continue;
      m.box(x, .284, edge, railSpan, .075, .11, "#d7c6a9");
      m.box(x, .88, edge, railSpan, .048, .052, "#526268");
      m.box(x, .61, edge, railSpan, .03, .032, "#6a7b82");
      for (let i = 0; i <= posts; i++) {
        const px = x - railSpan / 2 + (i * railSpan) / posts, end = i === 0 || i === posts;
        m.box(px, end ? .284 : .35, edge, end ? .1 : .05, end ? .66 : .55, end ? .1 : .05, end ? "#ebd9b6" : "#526268");
      }
    }
  }
  const boatZ = near + (far - near) * .18;
  m.box(x + 1.1, .084, boatZ, 1.14, .33, 3.94, roman ? "#9b7657" : "#506a71");
  m.box(x + 1.1, .37, boatZ - .16, .98, .57, 2.46, roman ? "#cc9d68" : "#ce8a65");
  m.box(x + 1.1, .93, boatZ - .16, 1.13, .08, 2.57, "#e7d7aa");
}

// `romanLayout` sets the paths and stops; a dressing's architecture may paint them in another art set.
export function metropolisMesh(city: MetropolisLayout, romanLayout: boolean, dressing?: StreetDressing): CitySolids {
  const mesh = citySolids(), roman = dressing?.architecture ? dressing.architecture === "roman" : romanLayout;
  installTransitHub(city, true, romanLayout);
  const [l, r, b, t] = city.bounds;
  const x = (l + r) / 2, z = (b + t) / 2, width = r - l, depth = t - b;
  mesh.box(x, -1.12, z, width, 1.05, depth, roman ? "#b59573" : "#a69985");
  const road = roadPaint[networkSurface(dressing, "road", roman)];
  pavingBox(mesh, x, -.07, z, width, .12, depth, road.deck);
  const firstRow = Math.min(...city.blocks.map(b => b.z)), blockDepth = city.blocks[0]?.depth ?? 0;
  const railStreet = firstRow + (blockDepth + city.streetWidth) / 2;
  const railWay = metropolisRail(city, [...new Set(city.blocks.map(b => b.x))], city.blocks[0]?.width ?? 0, railStreet);
  const rail = railWay.dedicated;
  for (const block of city.blocks) for (const place of block.sites) {
    if (place.kind === "park") {
      layOutPark(place, true);
      continue;
    }
    // Reserve the outer rail corridor before fixing the lot's door.
    if (rail && block.z === firstRow && place.side === 1) {
      place.shell.depth = Math.min(place.shell.depth, block.depth * .306);
      place.z = block.z + place.shell.depth / 2 + .67;
    }
    const front = place.z + place.side * (place.shell.depth / 2 + .06);
    place.entrance = [place.x, .5, front + place.side * (romanLayout ? 1.14 : .05)];
  }
  city.streetPaths = metropolisPaths(city, romanLayout);
  canalMesh(mesh, city, roman, road.deck, rail ? { street: railStreet, railZ: railWay.z } : undefined);
  for (const block of city.blocks) {
    const { x, z, width: w, depth: d } = block;
    pavingBox(mesh, x, .043, z, w, .23, d, roman ? "#e3c89e" : "#c9c7ad");
    mesh.ground(x, z, w - 1.55, d - 1.55, .277, roman ? "#dfbc91" : "#b7b9a7");
    mesh.ground(x, z, w - .16, 1.15, .281, roman ? "#d0ac85" : "#dad2b6");
    mesh.ground(x, z, 1.2, d - .15, .282, roman ? "#d0ac85" : "#dad2b6");
    if (rail && z === firstRow) {
      mesh.ground(x, z + d / 2 - 1.91, w - .42, 3.62, .292, roman ? "#d3b893" : "#d8d1b9");
      if (!roman) mesh.ground(x, z + d / 2 - .18, w - .63, .09, .297, "#dbab60");
    }
    for (let lot = 0; lot < 4; lot++) {
      const side = lot < 2 ? 1 : -1;
      if (!block.sites[lot]) plaza(mesh, x + (lot % 2 ? 1 : -1) * w / 4, z + side * d / 4, roman);
    }
    for (const side of [-1, 1]) {
      const street = z + side * (d / 2 + city.streetWidth / 2);
      if (street <= b || street >= t) continue;
      for (let mark = -2; mark <= 2; mark++) {
        if (road.marks === "joints") {
          mesh.ground(x + mark * 4.5, street, .047, city.streetWidth - .17, .055, "#cdb498");
          mesh.ground(x + mark * 4.5 + 2.1, street + .8, 4.15, .05, .055, "#aa977b");
        } else {
          pavingGround(mesh, x + mark * 4.5, street, 1.5, .081, .064, "#cabd9c");
        }
      }
    }
  }
  // Each shell occupies one contiguous mesh span for the shared cutaway renderer.
  for (const p of city.buildings.values()) metropolisBuilding(mesh, p, roman, dressing);
  for (const placed of metropolisBlockTrees(city, roman, rail)) tree(mesh, placed, roman);
  if (city.hub) {
    for (const flank of city.hub.flanks) flankBlock(mesh, flank.x, flank.z, flank.width, flank.depth, roman);
    transitHubMesh(mesh, city.hub, transitSize("bus", 1));
  }
  paintStreetPaths(mesh, city.streetPaths, city, true, roman, dressing);
  return mesh;
}
