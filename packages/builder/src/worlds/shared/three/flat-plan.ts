import { fixtureSheet, type FixtureName, MODEL_PER_METRE, toPlan, wallEdges, windowWalls, type OpenFlat, type PlaceFrame } from "../layout/index.ts";

export type Pair = readonly [number, number];
export interface Wall {
  start: Pair;
  along: Pair;
  length: number;
  base: number;
  outer: boolean;
  windows: number[];
}
export interface Zone { box: number[]; wet: boolean; kitchen: boolean }
export interface Plan {
  frame: PlaceFrame;
  unit: number;
  floor: number;
  height: number;
  walls: Wall[];
  zones: Zone[];
  shade: { x: number; z: number; cos: number; sin: number; w: number; d: number; alpha: number; round?: boolean }[];
}

export function local(plan: Pick<Plan, "frame" | "unit">, point: readonly number[]): Pair {
  const { frame, unit } = plan, [x, , z] = toPlan(frame, point);
  return [(x - frame.x) / unit, (z - frame.z) / unit];
}

export function contains(zone: Zone, [x, z]: Pair, pad = 0): boolean {
  const b = zone.box;
  return x >= b[0]! - pad && x <= b[1]! + pad && z >= b[2]! - pad && z <= b[3]! + pad;
}

export function wallAt(w: Wall, t: number, inset = 0): Pair {
  const [x, z] = w.along;
  return [w.start[0] + t * x - inset * z, w.start[1] + t * z + inset * x];
}

// The plan's passages are unturned. Fixtures and partitions have already turned into world space.
export function roomPlan(flat: OpenFlat): Plan | undefined {
  const { frame, ceiling, passages, partitions } = flat.floor ?? {};
  const bed = flat.beds[0]?.plan.keeper;
  if (!frame?.rings[0] || !bed || !ceiling || !passages || !partitions || frame.underground) return;
  const unit = flat.fixtures.find(f => f.name === "cooker-60")?.scale[1] ?? bed.scale * MODEL_PER_METRE, floor = bed.at[1] - bed.cover.height, height = (ceiling - floor) / unit;
  if (height < 1.95 || height > 6) return;
  const walls: Wall[] = [], zones: Zone[] = [];
  const plan: Plan = { frame, unit, floor, height, walls, zones, shade: [] };
  for (const f of flat.fixtures) {
    if (f.name === "rug" || Math.abs(f.at[1]! - floor) > unit * .12) continue;
    const sheet = fixtureSheet(f.name as FixtureName);
    if (!sheet) continue;
    const [x, z] = local(plan, f.at), a = f.heading - frame.yaw;
    const w = sheet.size[0]! * f.scale[0]! / (2 * unit), d = sheet.size[2]! * f.scale[2]! / (2 * unit);
    const cos = Math.cos(a), sin = Math.sin(a);
    const raised = f.name.includes("table") || f.name.includes("chair");
    const round = f.name === "toilet";
    plan.shade.push({ x, z, cos, sin, w, d, round, alpha: round ? .32 : raised ? .17 : .46 });
    if (f.name === "dining-chair" || f.name === "dining-table") {
      const chair = f.name === "dining-chair";
      const r = (chair ? .17 : .62) * f.scale[0]! / unit;
      const front = (chair ? .17 : .345) * f.scale[2]! / unit;
      for (const l of [-r, r]) for (const b of [-front, front]) {
        plan.shade.push({ x: x + sin * l + cos * b, z: z - cos * l + sin * b, cos, sin, w: .047, d: .047, alpha: .58, round: true });
      }
    }
  }
  for (const { bounds } of passages) {
    const box = bounds.map((n, i) => (n - (i < 2 ? frame.x : frame.z)) / unit);
    const zone = { box, wet: false, kitchen: false };
    for (const f of flat.fixtures) {
      if (!contains(zone, local(plan, f.at))) continue;
      if (f.name === "sink-60" || f.name === "cooker-60") zone.kitchen = true;
      if (f.name === "shower" || f.name === "toilet" || f.name === "basin") zone.wet = true;
    }
    zones.push(zone);
  }
  function line(a: Pair, b: Pair, base: number, outer: boolean, glass: boolean) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < .08) return;
    const x = dx / length, z = dz / length;
    const windows: number[] = [];
    if (glass && length > 1.7) {
      for (const [px, pz] of frame!.windows ?? []) {
        const u = px / unit - a[0], v = pz / unit - a[1], t = x * u + z * v;
        if (Math.abs(u * z - v * x) < .24 && t > .82 && t < length - .82 && windows.every(w => Math.abs(w - t) > 1.6)) windows.push(t);
      }
      if (!frame!.windows?.length && length > 2.4) {
        const n = Math.ceil(length / 4.5);
        for (let i = 0; i < n; i++) windows.push((i + .5) * length / n);
      }
    }
    walls.push({ start: a, along: [x, z], length, base, outer, windows: windows.sort((a, b) => a - b) });
  }
  const edges = wallEdges(frame.rings[0]), glass = windowWalls(edges, frame.party);
  for (const edge of edges) {
    const [a, b] = edge;
    line([a[0] / unit, a[1] / unit], [b[0] / unit, b[1] / unit], -.01, true, glass.includes(edge));
  }
  for (const [a, b] of partitions) line(local(plan, a), local(plan, b), (a[1]! - floor) / unit, false, false);
  return plan;
}

// Only an eye within the actual footprint and below the ceiling sees a closed shell.
// A bounding box would also cover the neighbours in the recesses of this floor.
export function insideRoom(plan: Plan, at: Pair | undefined, y: number): boolean {
  if (!at || y < 0 || y >= plan.height) return false;
  const x = at[0] * plan.unit, z = at[1] * plan.unit;
  let inside = false;
  for (const ring of plan.frame.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[j]!, [c, d] = ring[i]!;
      if ((b > z) !== (d > z) && x < a + (z - b) * (c - a) / (d - b)) inside = !inside;
    }
  }
  return inside;
}

// The part of the sight line that crosses a wall, in metres along it, or -1 outside the segment.
export function crossing(w: Wall, a: Pair, b: Pair): number {
  const [x, z] = w.along, u = a[0] - w.start[0], v = a[1] - w.start[1];
  const dx = b[0] - a[0], dz = b[1] - a[1], det = dx * z - dz * x;
  if (Math.abs(det) < 1e-6) return -1;
  const t = (v * x - u * z) / det;
  if (t <= 0 || t >= 1) return -1;
  const d = (v * dx - u * dz) / det;
  return d >= 0 && d <= w.length ? d : -1;
}

// Opening a wall for somebody in another room only makes sense if the eye is looking at them.
// Test the centre ray against a standing or seated body's vertical extent, allowing for its reach.
export function inSight({ eye, front }: OpenFlat, at: readonly number[], unit: number): boolean {
  if (!eye || !front) return false;
  const dx = (eye[0]! - at[0]!) / unit, dz = (eye[2]! - at[2]!) / unit;
  const [x = 0, y = 0, z = 0] = front, length = Math.hypot(x, z);
  if (length < .01) return false;
  const along = (dx * x + dz * z) / length;
  const level = (eye[1]! - at[1]!) / unit - along * y / length;
  return along > 0 && Math.abs(dx * z - dz * x) < .85 * length && level > -.15 && level < 2;
}
