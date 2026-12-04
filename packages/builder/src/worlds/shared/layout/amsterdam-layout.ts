import type { CanalBand, CanalFrontage, CityBlock, CityLayout } from "./city-layout-types.ts";
import { civicWidth } from "./city-parcels.ts";

export const canalWidth = 10;
export const quayWidth = 5.8;
export const crossStreetHalf = 1.6;
const canalPitch = 34.6;
const lotWidth = 2.8;
const alleyWidth = 1.35;
const gardenDepth = 5.8;

// In a straight section of the Grachtengordel, lanes in the cross streets
// reach the quays, and garden plots fill the dry land behind the houses.
export function layOutCanalBelt(blocks: CityBlock[], alleys: boolean): Pick<
  CityLayout, "xs" | "zs" | "width" | "depth" | "gap" | "bounds" | "channelX" | "channelWidth" | "canalBelt"
> {
  const canalBlocks = blocks.filter(block => block.layout === "amsterdam");
  const inlandBlocks = blocks.filter(block => block.layout !== "amsterdam");
  const count = Math.min(3, Math.ceil(canalBlocks.length / 3));
  const cols = Math.max(1, Math.ceil(canalBlocks.length / count));
  const width = Math.max(35 * Number(!!inlandBlocks.length), ...canalBlocks.map(block => {
    const homes = Math.ceil(block.homes.length / 2);
    return 2 * crossStreetHalf + homes * lotWidth + alleyWidth + Math.max(0, ...block.civic.map(civicWidth)) + .7;
  }));
  const rows: CityBlock[][] = [];
  for (let i = 0, cursor = 0; i < count; i++) {
    const group = canalBlocks.slice(cursor, cursor + Math.ceil((canalBlocks.length - cursor) / (count - i)));
    cursor += group.length;
    rows.push(group);
  }
  const canals: CanalBand[] = rows.map((row, i) => ({
    z: i * canalPitch, left: -3, right: row.length * width + 3, crossings: Array.from({ length: row.length + 1 }, (_, j) => j * width),
  }));
  rows.forEach((row, i) => row.forEach((block, j) => {
    placeCanalBlock(block, j * width, (j + 1) * width, canals[i]!.z,
      j < (rows[i - 1]?.length ?? 0), j < (rows[i + 1]?.length ?? 0));
  }));

  const inlandZ = (count - 1) * canalPitch + 33;
  const maxCols = Math.max(cols, Math.min(3, inlandBlocks.length));
  inlandBlocks.forEach((block, i) => {
    const x = (i % maxCols) * width;
    block.x = x + width / 2;
    block.z = inlandZ + Math.floor(i / maxCols) * 22;
    block.canalBlock = { left: x, right: x + width, fronts: [] };
  });
  const zs = [...new Set(blocks.map(block => block.z))];
  return { xs: Array.from({ length: maxCols }, (_, i) => (i + .5) * width), zs, width, depth: 18, gap: 4,
    bounds: [-3, maxCols * width + 3, -25, Math.max((canals.at(-1)?.z ?? 0) + 22, (zs.at(-1) ?? 0) + 12)],
    channelX: 0, channelWidth: canalWidth, canalBelt: { canals, alleys } };
}

function placeCanalBlock(block: CityBlock, left: number, right: number, z: number, northIsland: boolean, southIsland: boolean): void {
  block.x = (left + right) / 2;
  block.z = z;
  const half = Math.ceil(block.homes.length / 2);
  const crossInset = crossStreetHalf + .35;
  const alleyX = left + crossInset + half * lotWidth + alleyWidth / 2;
  const fronts = [-1, 1].map((side, row): CanalFrontage => {
    const facade = z + side * (canalWidth / 2 + quayWidth);
    const quay = facade - side * 1.35;
    const island = side < 0 ? northIsland : southIsland;
    const gardenZ = island ? z + side * canalPitch / 2 : facade + side * (4.5 + gardenDepth / 2);
    const inland = island ? gardenZ : facade + side * (4.5 + gardenDepth);
    const houses = row ? block.homes.slice(half) : block.homes.slice(0, half);
    houses.forEach((house, i) => {
      Object.assign(house, { x: left + crossInset + (i + .5) * lotWidth, z: facade + side * 2.25, side,
        lotWidth, attachedLeft: i > 0, attachedRight: i < houses.length - 1 });
    });
    const civic = block.civic[row];
    if (civic) {
      // Give each civic site its own parcel on the corner, with its threshold on the same quay.
      const depth = civic.kind === "park" ? 4.7 : civic.kind === "school" ? 3.59 : 3.92;
      const civicX = right - crossInset - civicWidth(civic) / 2;
      Object.assign(civic, { x: civicX, z: facade + side * depth / 2, side });
    }
    block.frontages.push({ side, plots: houses.map(house => house.x), civicX: civic?.x ?? right - crossInset });
    return { side, facade, quay, gardenZ, inland, alleyX };
  });
  block.canalBlock = { left, right, fronts };
}
