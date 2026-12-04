import { bendOffset, bendX, canalBend, canalWidth, crossStreetHalf, quayWidth } from "./amsterdam-layout.ts";
import { infillIntervals, ringPlotWidths, type FacadeRow } from "./canal-frontage.ts";
import type { CanalBelt, CityLayout } from "./city-layout-types.ts";

export const collectorZ = -23.7;
export const crossCanalHalf = 1.65;

function perimeterRows([left, right, near, far]: CityLayout["bounds"], rows: FacadeRow[]): void {
  const depth = 2.55;
  const row = { depth, pitch: 2.75, height: 3.05, seed: 1 };
  for (const side of [-1, 1]) {
    const z = side < 0 ? near + depth : far - depth;
    rows.push({ ...row, x: left, z, length: right - left, yaw: 0, side });
  }
  for (const side of [-1, 1]) {
    const x = side < 0 ? left + depth : right - depth;
    // The eastern collector and gate exit through this opening.
    const stretches = side < 0 ? [[near + depth, far - depth]] :
      [[near + depth, collectorZ - 2.1], [collectorZ + 1.6, far - depth]];
    for (const [a, b] of stretches) rows.push({
      ...row, x, z: a!, length: b! - a!,
      yaw: Math.PI / 2, side: -side, seed: 3
    });
  }
}

function quayEnds(belt: CanalBelt, rows: FacadeRow[]): void {
  for (const [ring, canal] of belt.canals.entries()) {
    const east = canal.crossings.at(-1)!;
    for (const [left, right, yaw] of [[canal.left + crossCanalHalf, bendX, canalBend],
    [east + crossStreetHalf, canal.right - crossCanalHalf, 0]] as const) {
      for (const side of [-1, 1]) {
        // The rear corners of the bent lots must also clear the cross street and water.
        const lateral = -side * Math.sin(yaw) * 3.4;
        const start = left - Math.min(0, lateral), end = right - Math.max(0, lateral);
        const z = canal.z + bendOffset(start) + side * (canalWidth / 2 + quayWidth);
        rows.push({
          x: start, z, yaw, length: (end - start) / Math.cos(yaw), side,
          depth: 3.4, pitch: 2.55, height: 3.75, seed: ring * 3 + (side + 1)
        });
      }
    }
  }
}

export function canalFabric(city: CityLayout, belt: CanalBelt): FacadeRow[] {
  const rows: FacadeRow[] = [];
  perimeterRows(city.bounds, rows);
  quayEnds(belt, rows);
  for (const block of city.blocks) {
    for (const front of block.canalBlock!.fronts) {
      const ring = belt.canals.findIndex(c => c.z === block.z);
      for (const [a, b] of infillIntervals(block, front)) rows.push({
        x: a, z: front.facade, length: b - a, side: front.side, yaw: 0,
        pitch: ringPlotWidths[ring]!, depth: 4.7, height: [3.8, 4.35, 3.5][ring]!, seed: Math.round(a) + ring,
      });
    }
  }
  // Turn the end houses down the radial streets, clear of the canal mouths.
  for (const side of [-1, 1]) {
    const end = side < 0 ? 0 : belt.canals[0]!.crossings.at(-1)!;
    const x = end + side * (crossStreetHalf + .5);
    const canalEdge = canalWidth / 2 + quayWidth + 3.4;
    let start = collectorZ + 1.6;
    for (const canal of belt.canals) {
      const near = canal.z + bendOffset(x) - canalEdge - .9;
      if (near - start > 1) rows.push({
        x, z: start, yaw: Math.PI / 2, side: -side, length: near - start,
        pitch: 2.6, height: 3.65, depth: 2.7, seed: 2
      });
      start = canal.z + bendOffset(x) + canalEdge + .9;
    }
    const far = belt.canals.at(-1)!.z + 21.6;
    if (far > start) rows.push({
      x, z: start, yaw: Math.PI / 2, side: -side, length: far - start,
      pitch: 2.55, height: 3.5, depth: 2.7, seed: 4
    });
  }
  return rows;
}

// An enclosing rectangle for curbside clearance, including the angled reach.
export function frontageFootprint({ x, z, length, depth, side, yaw }: FacadeRow) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    x: x + (c * length - s * side * depth) / 2, z: z + (s * length + c * side * depth) / 2,
    shell: { width: Math.abs(c) * length + Math.abs(s) * depth, depth: Math.abs(s) * length + Math.abs(c) * depth }
  };
}
