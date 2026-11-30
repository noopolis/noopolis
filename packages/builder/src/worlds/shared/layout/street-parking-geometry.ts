import type { Point3 } from "./street-turns.ts";

// Ground-plane rectangles with an enclosing grid cell range for fast nearby checks.
export interface Rectangle {
  x: number;
  z: number;
  ux: number;
  uz: number;
  half: number;
  side: number;
  bounds: [number, number, number, number];
}

export interface ParkingObstacles { add(rect: Rectangle): void; touches(rect: Rectangle): boolean }
export interface ParkingClearance {
  clear(body: Rectangle, turn: Rectangle): boolean;
  reserve(body: Rectangle, turn: Rectangle): void;
}

export function rectangle(x: number, z: number, ux: number, uz: number, half: number, side: number): Rectangle {
  const dx = Math.abs(ux) * half + Math.abs(uz) * side, dz = Math.abs(uz) * half + Math.abs(ux) * side;
  return { x, z, ux, uz, half, side, bounds: [x - dx, x + dx, z - dz, z + dz] };
}

export function corridor(a: Point3, b: Point3, radius: number): Rectangle {
  const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
  return rectangle((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, length ? dx / length : 1,
    length ? dz / length : 0, length / 2 + radius, radius);
}

export function overlaps(a: Rectangle, b: Rectangle): boolean {
  const dx = b.x - a.x, dz = b.z - a.z;
  const parallel = Math.abs(a.ux * b.ux + a.uz * b.uz);
  const normal = Math.abs(a.ux * b.uz - a.uz * b.ux);
  return Math.abs(dx * a.ux + dz * a.uz) < a.half + b.half * parallel + b.side * normal &&
    Math.abs(dz * a.ux - dx * a.uz) < a.side + b.half * normal + b.side * parallel &&
    Math.abs(dx * b.ux + dz * b.uz) < b.half + a.half * parallel + a.side * normal &&
    Math.abs(dz * b.ux - dx * b.uz) < b.side + a.half * normal + a.side * parallel;
}

export function parkingObstacles(): ParkingObstacles {
  const cells = new Map<string, Rectangle[]>();
  function keys({ bounds: [l, r, n, f] }: Rectangle): string[] {
    const ids: string[] = [];
    for (let x = Math.floor(l / 7); x <= Math.floor(r / 7); x++)
      for (let z = Math.floor(n / 7); z <= Math.floor(f / 7); z++) ids.push(x + "/" + z);
    return ids;
  }
  return {
    add(rect) {
      for (const key of keys(rect)) {
        const cell = cells.get(key) ?? [];
        cell.push(rect);
        cells.set(key, cell);
      }
    },
    touches(rect) { return keys(rect).some(key => cells.get(key)?.some(other => overlaps(rect, other))); },
  };
}

// Reserve a parked body and enough space to turn into the lane with other cars still parked.
export function parkingClearance(): ParkingClearance {
  const parked = parkingObstacles(), maneuvers = parkingObstacles();
  return {
    clear: (body, turn) => !maneuvers.touches(body) && !parked.touches(turn),
    reserve(body, turn) { parked.add(body); maneuvers.add(turn); },
  };
}

export function clearanceArea(at: Point3, heading: number, length: number, width: number, lane: Point3): [Rectangle, Rectangle] {
  const ux = Math.cos(heading), uz = Math.sin(heading), half = length / 2, side = width / 2;
  const dx = lane[0] - at[0], dz = lane[2] - at[2];
  const pull = Math.abs(dx * ux + dz * uz), cross = dz * ux - dx * uz;
  const radius = Math.hypot(half, side);
  return [rectangle(at[0], at[2], ux, uz, half, side),
    rectangle(at[0] - uz * cross / 2, at[2] + ux * cross / 2, ux, uz, pull + radius, Math.abs(cross / 2) + radius)];
}
