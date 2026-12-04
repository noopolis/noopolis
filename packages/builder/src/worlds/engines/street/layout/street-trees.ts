import { bendOffset, canalWidth, crossStreetHalf } from "../../../shared/layout/amsterdam-layout.ts";
import { dockSites } from "./amsterdam-water.ts";
import type { MetropolisLayout, NeighborhoodLayout } from "./street-scene.ts";

export interface StreetTree {
  x: number;
  z: number;
  base: number;
  size: number;
  radius: number;
  crown: number;
  variant: number;
  tag?: string;
}

const neighborhoodTree = (x: number, z: number, variant: number, base = 0.28, size = 1, tag?: string): StreetTree => ({
  x,
  z,
  base,
  size,
  radius: 0.15 * size,
  crown: 0.97 * size,
  variant,
  ...(tag ? { tag } : {}),
});

const metropolisTree = (x: number, z: number, variant: number, roman: boolean): StreetTree => ({
  x,
  z,
  base: 0.31,
  size: 1,
  radius: 0.1,
  crown: roman ? 0.43 : 0.79,
  variant,
});

function parkBlockTrees(x: number, z: number, w: number, d: number): StreetTree[] {
  const trees: StreetTree[] = [];
  for (const side of [-1, 1]) {
    trees.push(neighborhoodTree(x + side * w * 0.28, z - d * 0.23, side + 2, 0.3, 1.45));
    trees.push(neighborhoodTree(x + side * w * 0.31, z + d * 0.23, side + 3, 0.3, 1.17));
  }
  const cols = [-0.36, -0.15, 0.15, 0.36];
  for (let i = 0; i < 8; i++) {
    const xx = x + (cols[i % 4] ?? 0) * w;
    const zz = z + (i < 4 ? -1 : 1) * d * 0.36;
    trees.push(neighborhoodTree(xx, zz, i + 3, 0.3, 1.12 + (i % 3) * 0.17));
  }
  return trees;
}

function canalBeltTrees(city: NeighborhoodLayout): StreetTree[] {
  const belt = city.canalBelt!, trees: StreetTree[] = [];
  for (const canal of belt.canals) {
    const { z, left, right, crossings } = canal;
    const docks = dockSites(canal);
    for (const [a,b] of [[left+1.9, crossings[0]!-crossStreetHalf],
      [crossings.at(-1)!+crossStreetHalf,right-1.9]] as const) {
      for (let x = a+1; x < b-.6; x += 3.6) for (const side of [-1,1]) {
        if (docks.some(d => d.side === side && Math.abs(d.x-x) < 1)) continue;
        trees.push(neighborhoodTree(x,z+bendOffset(x)+side*(canalWidth/2+.5), Math.round(x-a), .275));
      }
    }
    for (const side of [-1, 1]) crossings.slice(1).forEach((right, i) => {
      const lo = crossings[i]! + crossStreetHalf + .18, hi = right - crossStreetHalf - .18;
      for (let x = lo + 1.25, j = 0; x < hi - 1; x += 3.6, j++) {
        if (docks.some(d => d.side === side && Math.abs(d.x-x) < 1)) continue;
        trees.push(neighborhoodTree(x, z + side * (canalWidth / 2 + .5), i + j, .275));
      }
    });
  }
  for (const block of city.blocks) {
    const { left, fronts } = block.canalBlock!;
    for (const { side, facade, gardenZ, alleyX } of fronts) {
      const z = facade + side * (4.5 + .94);
      if (Math.abs(z - gardenZ) < .8) continue;
      for (let x = left + 3.56, i = 0; x < alleyX - 1.45; x += 4.9, i++) {
        trees.push(neighborhoodTree(x, z, i, .275, .72, block.district.id));
      }
    }
  }
  return trees;
}

/** Places neighborhood block, park-block, and greenway trees inset clear of sidewalks and crossings. */
export function neighborhoodBlockTrees(city: NeighborhoodLayout): StreetTree[] {
  if (city.canalBelt) return canalBeltTrees(city);
  const trees: StreetTree[] = [];
  const [, , b, t] = city.bounds;
  const crossZ = [b + 1.65, ...city.zs.map((z) => z + city.depth / 2 + city.gap / 2)];
  if (!city.canal) {
    for (let z = b + 3; z < t - 2; z += 4) {
      if (crossZ.some((bz) => Math.abs(z - bz) < 2.8)) continue;
      trees.push(neighborhoodTree(city.channelX + 1.9, z, Math.floor(z - b) % 4, 0.07, 1.13));
    }
  }
  const w = city.width;
  const d = city.depth;
  const edgeInset = w / 2 - 2.2;
  for (let row = 0; row < city.zs.length; row++) {
    for (let col = 0; col < city.xs.length; col++) {
      const index = row * city.xs.length + col;
      const block = city.blocks[index];
      const x = city.xs[col] ?? 0;
      const z = city.zs[row] ?? 0;
      if (!block) {
        trees.push(...parkBlockTrees(x, z, w, d));
        continue;
      }
      const tag = block.district.id;
      for (const { side, plots, civicX } of block.frontages) {
        const backDir = civicX + 3.55 > x + edgeInset ? -1 : 1;
        const frontDir = civicX - 3.61 < x - edgeInset ? 1 : -1;
        trees.push(neighborhoodTree(civicX + backDir * 3.55, z + side * 6.9, index + 5, 0.31, 0.98, tag));
        trees.push(neighborhoodTree(civicX + frontDir * 3.61, z + side * 2.75, index + 2, 0.31, 0.86, tag));
        for (const [i, xx] of plots.entries()) {
          if (i % 2 !== index % 2) continue;
          const dx = xx + 1.19 > x + edgeInset ? -1.19 : 1.19;
          trees.push(neighborhoodTree(xx + dx, z + side * 6.9, i + index, 0.31, 0.82, tag));
        }
      }
    }
  }
  for (const flank of city.hub?.flanks ?? []) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        trees.push(neighborhoodTree(flank.x + sx * flank.width * 0.27, flank.z + sz * flank.depth * 0.28, (sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0), 0.3, 1.15));
      }
    }
  }
  return trees;
}

/** Places metropolis plaza and lot-yard trees inset clear of perimeter sidewalks, cross walks, and buildings. */
export function metropolisBlockTrees(city: MetropolisLayout, roman: boolean, dedicatedRail: boolean): StreetTree[] {
  const trees: StreetTree[] = [];
  const firstRow = Math.min(...city.blocks.map((b) => b.z));
  for (const [i, block] of city.blocks.entries()) {
    const { x, z, width: w, depth: d } = block;
    for (let lot = 0; lot < 4; lot++) {
      const sx = lot % 2 ? 1 : -1;
      const side = lot < 2 ? 1 : -1;
      const site = block.sites[lot];
      if (!site) {
        const px = x + sx * (w / 4);
        const pz = z + side * (d / 4);
        for (const dx of [-4.3, 4.3]) {
          for (const dz of [-3.4, 3.4]) trees.push(metropolisTree(px + dx, pz + dz, lot, roman));
        }
        continue;
      }
      if (site.kind === "park") continue;
      if (dedicatedRail && z === firstRow && side === 1) {
        trees.push(metropolisTree(x + sx * (w / 2 - 2.4), z + d / 2 - 2.4, i + lot, roman));
        continue;
      }
      const innerZ = Math.abs(site.z - z) - (site.shell.depth / 2 + 0.18);
      const tz = z + side * (innerZ >= 2.1 ? 1.4 : 1.15);
      trees.push(metropolisTree(x + sx * (w / 2 - 1.9), tz, i + lot, roman));
    }
  }
  for (const [k, flank] of (city.hub?.flanks ?? []).entries()) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        trees.push(metropolisTree(flank.x + sx * flank.width * 0.28, flank.z + sz * flank.depth * 0.28, k + (sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0), roman));
      }
    }
  }
  return trees;
}
