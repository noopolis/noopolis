import type { CanalFrontage, CityBlock } from "./city-layout-types.ts";
import { civicWidth } from "./city-parcels.ts";

export const cornerInset = 1.95;
export const alleyWidth = 1.35;
export interface FacadeRow {
  x: number; z: number; yaw: number; length: number; depth: number;
  side: number; pitch: number; height: number; seed: number;
}

type Interval = [number, number];

// The quay belongs to the layout. Occupied lots and the public alley are
// reserved first. The remaining parcels have no place, entrance or route.
export function infillIntervals(block: CityBlock, front: CanalFrontage): Interval[] {
  const { left, right } = block.canalBlock!;
  const occupied: Interval[] = [[front.alleyX - alleyWidth / 2, front.alleyX + alleyWidth / 2]];
  for (const p of [...block.homes, ...block.civic]) {
    if (p.side !== front.side) continue;
    const half = (p.lotWidth ?? civicWidth(p)) / 2;
    occupied.push([p.x - half, p.x + half]);
  }
  let edge = left + cornerInset;
  const gaps: Interval[] = [];
  for (const [a, b] of occupied.sort((a, b) => a[0] - b[0])) {
    if (a > edge + 1e-6) gaps.push([edge, a]);
    edge = Math.max(edge, b);
  }
  if (edge < right - cornerInset - 1e-6) gaps.push([edge, right - cornerInset]);
  return gaps;
}

// Vary plot widths while fitting both party walls exactly to the street.
export function frontageLots(length: number, typicalWidth: number, seed: number): Interval[] {
  const count = Math.max(1, Math.round(length / typicalWidth));
  const weights = Array.from({ length: count }, (_, i) => [1, .87, 1.14, .94, 1.06][(seed + i) % 5]!);
  const unit = length / weights.reduce((sum, w) => sum + w, 0);
  let edge = 0;
  return weights.map((weight, i) => {
    const start = edge;
    edge = i === count - 1 ? length : edge + weight * unit;
    return [start, edge];
  });
}
