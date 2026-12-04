import { alleyWidth, cornerInset, ringPlotWidths } from "./canal-frontage.ts";
import type { CanalBand, CanalFrontage, CityBlock, CityLayout } from "./city-layout-types.ts";
import { canalHouseDepth, parcelSeed, civicWidth } from "./city-parcels.ts";

export const canalWidth = 10;
export const quayWidth = 5.8;
export const crossStreetHalf = 1.6;
const ringCenters = [0, 37, 77] as const;
const lotWidths = [2.3, 2.7, 3.1] as const;
export const canalBend = 15.5 * Math.PI / 180;
export const bendX = -crossStreetHalf;
export const bendOffset = (x: number) => Math.min(0, x - bendX) * Math.tan(canalBend);

const gardenDepth = 5.8;

// In a straight section of the Grachtengordel, lanes in the cross streets
// reach the quays, and garden plots fill the dry land behind the houses.
export function layOutCanalBelt(blocks: CityBlock[], alleys: boolean): Pick<
  CityLayout, "xs" | "zs" | "width" | "depth" | "gap" | "bounds" | "channelX" | "channelWidth" | "canalBelt"
> {
  const canalBlocks = blocks.filter(block => block.layout === "amsterdam");
  const inlandBlocks = blocks.filter(block => block.layout !== "amsterdam");
  const count = Math.min(3, Math.ceil(canalBlocks.length / 2));
  const cols = Math.max(1, Math.ceil(canalBlocks.length / count));
  const width = Math.max(35 * Number(!!inlandBlocks.length), ...canalBlocks.map(block => {
    const homes = Math.ceil(block.homes.length / 2);
    const occupied = homes * 3.1 + Math.max(0, ...block.civic.map(civicWidth));
    return 2 * cornerInset + occupied + alleyWidth + 5.6;
  }));
  const rows: CityBlock[][] = [];
  for (let i = 0, cursor = 0; i < count; i++) {
    const group = canalBlocks.slice(cursor, cursor + Math.ceil((canalBlocks.length - cursor) / (count - i)));
    cursor += group.length;
    rows.push(group);
  }
  const canals: CanalBand[] = rows.map((_, i) => ({
    name: ["Herengracht", "Keizersgracht", "Prinsengracht"][i]!,
    z: ringCenters[i]!, left: -12, right: cols * width + 10, crossings: Array.from({ length: cols + 1 }, (_, j) => j * width),
  }));
  rows.forEach((row, i) => row.forEach((block, j) => {
    placeCanalBlock(block, j * width, (j + 1) * width, canals[i]!.z,
      j < (rows[i - 1]?.length ?? 0) ? canals[i - 1]!.z : undefined,
      j < (rows[i + 1]?.length ?? 0) ? canals[i + 1]!.z : undefined, ringPlotWidths[i]!);
  }));

  const inlandZ = canals.at(-1)!.z + 33;
  const maxCols = Math.max(cols, Math.min(3, inlandBlocks.length));
  inlandBlocks.forEach((block, i) => {
    const x = (i % maxCols) * width;
    block.x = x + width / 2;
    block.z = inlandZ + Math.floor(i / maxCols) * 22;
    block.canalBlock = { left: x, right: x + width, fronts: [] };
  });
  const zs = [...new Set(blocks.map(block => block.z))];
  return { xs: Array.from({ length: maxCols }, (_, i) => (i + .5) * width), zs, width, depth: 18, gap: 4,
    bounds: [count === 1 ? -18 : -21, maxCols * width + (count === 1 ? 16 : 19), -32, Math.max((canals.at(-1)?.z ?? 0) + 30, (zs.at(-1) ?? 0) + 12)],
    channelX: 0, channelWidth: canalWidth, canalBelt: { canals, alleys, ...(rows.at(-1)!.length < cols && { park: { left: (cols - 1) * width, right: cols * width, z: canals.at(-1)!.z } }) } };
}

function placeCanalBlock(block: CityBlock, left: number, right: number, z: number, northZ: number | undefined, southZ: number | undefined, infillWidth: number): void {
  block.x = (left + right) / 2;
  block.z = z;
  const half = Math.ceil(block.homes.length / 2);
  const alleyX = left + cornerInset + half * 3.1 + infillWidth + alleyWidth / 2;
  const fronts = [-1, 1].map((side, row): CanalFrontage => {
    const facade = z + side * (canalWidth / 2 + quayWidth);
    const quay = facade - side * 1.35;
    const island = side < 0 ? northZ : southZ;
    const gardenZ = island !== undefined ? (z + island) / 2 : facade + side * (5.4 + gardenDepth / 2);
    const inland = island !== undefined ? gardenZ : facade + side * (5.4 + gardenDepth);
    const houses = row ? block.homes.slice(half) : block.homes.slice(0, half);
    const seed = parcelSeed(block.district.id);
    let edge = left + cornerInset;
    let gable = (seed + row * 2) % 4;
    houses.forEach((house, i) => {
      const lotWidth = lotWidths[(seed + row + i) % lotWidths.length]!;
      const facadeVariant = lotWidth === 3.1 ? 4 : gable++ % 4;
      Object.assign(house, { x: edge + lotWidth / 2, z: facade + side * canalHouseDepth(house.id) / 2, side,
        lotWidth, facadeVariant, attachedLeft: i > 0, attachedRight: i < houses.length - 1 });
      edge += lotWidth;
    });
    const civic = block.civic[row];
    if (civic) {
      // Give each civic site its own parcel on the corner, with its threshold on the same quay.
      const depth = civic.kind === "park" ? 4.7 : civic.kind === "school" ? 3.59 : 3.92;
      const civicX = right - cornerInset - civicWidth(civic) / 2;
      Object.assign(civic, { x: civicX, z: facade + side * depth / 2, side });
    }
    block.frontages.push({ side, plots: houses.map(house => house.x), civicX: civic?.x ?? right - cornerInset });
    return { side, facade, quay, gardenZ, inland, alleyX };
  });
  block.canalBlock = { left, right, fronts };
}
