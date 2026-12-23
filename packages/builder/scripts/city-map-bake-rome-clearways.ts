// Keeps the trees of AD 320 Rome clear of everything that stands: no crown passes through a wall or a roof.
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { plantTree } from "../src/worlds/engines/street/layout/city-tree-plan.ts";
import { MAP_QUANTUM } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { metres, type RawBuilding } from "./city-map-bake-rome-monuments.ts";
import { inWater, nearWays } from "./city-map-bake-rome-fabric.ts";
import type { RawCover, RawWay } from "./city-map-bake-rome-streets.ts";

const centreOf = (ring: readonly P[]): P => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
const toSegment = (p: P, a: P, b: P): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
};


/** How far the crown of the tree the city draws at a point reaches from its trunk (a tree's size follows from its place), with a hand's breadth to spare. */
function crownReach(at: P): number {
  const tree = plantTree({ city: "rome", trees: [at] } as unknown as CityMap, 0);
  return tree.height * (tree.width / 2 + Math.hypot(...tree.lean)) + metres(0.3);
}

/** Moves every tree whose crown would pass through a wall or a roof to the nearest free ground of its own garden; one that finds none is left out. */
export function clearCrowns(trees: readonly P[], buildings: readonly RawBuilding[], covers: readonly RawCover[], ways: readonly RawWay[], water: readonly P[][][]): P[] {
  const quantised = ([x, z]: P): P => [Math.round(x * MAP_QUANTUM) / MAP_QUANTUM, Math.round(z * MAP_QUANTUM) / MAP_QUANTUM];
  const standing = buildings.filter((b) => !b.superseded).map((b) => {
    const ring = b.rings[0]!, [x, z] = centreOf(ring);
    return { ring, x, z, reach: Math.max(...ring.map((p) => Math.hypot(p[0] - x, p[1] - z))) };
  });
  const clear = (at: P): boolean => {
    const reach = crownReach(at);
    return !standing.some((b) => Math.hypot(at[0] - b.x, at[1] - b.z) < b.reach + reach &&
      (pointInPolygon(at, b.ring) || b.ring.some((p, i) => toSegment(at, p, b.ring[(i + 1) % b.ring.length]!) < reach)));
  };
  const gardens = covers.filter((c) => !c.ghost && (c.kind === "garden" || c.kind === "trees")).map((c) => c.rings[0]!);
  const out = trees.map((at): P | undefined => (clear(quantised(at)) ? at : undefined));
  trees.forEach((from, i) => {
    if (out[i]) return;
    const garden = gardens.filter((ring) => pointInPolygon(from, ring));
    for (let radius = 0.8; radius <= 8 && !out[i]; radius += 0.8) {
      for (let k = 0; k < 16 && !out[i]; k++) {
        const at = quantised([from[0] + radius * Math.cos((k * Math.PI) / 8), from[1] + radius * Math.sin((k * Math.PI) / 8)]);
        if (garden.some((ring) => pointInPolygon(at, ring)) && clear(at) && !inWater([at], water) && !nearWays([at], ways, 1.4) &&
          !out.some((t) => t && Math.hypot(t[0] - at[0], t[1] - at[1]) < 2.5)) out[i] = at;
      }
    }
  });
  return out.filter((t) => t !== undefined);
}
