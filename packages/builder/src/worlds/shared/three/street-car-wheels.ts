// The close file supplies the track, axle, rolling radius, rim radius, tyre width and number of pairs of spokes.
// Stamp the same wheel into all smaller bodies, leaving the full tread, bolts and calliper to the close file.
import { BufferAttribute, type BufferGeometry } from "three";
import type { StreetCarId } from "./street-car-catalog.ts";
import { streetCarPart } from "./street-car-paint.ts";

const axles: Record<StreetCarId, readonly [number, number, number, number, number, number, number, number]> = {
  "estate-mid": [0.772, 1.458, 0.774, -1.356, 0.32, 0.203, 0.202, 7],
  "suv-compact-a": [0.788, 1.27, 0.788, -1.373, 0.356, 0.229, 0.225, 5],
  "estate-compact": [0.743, 1.366, 0.742, -1.303, 0.326, 0.194, 0.202, 6],
  "suv-compact-b": [0.8, 1.425, 0.796, -1.319, 0.371, 0.241, 0.231, 8],
  "hatch-compact-a": [0.709, 1.23, 0.712, -1.346, 0.321, 0.194, 0.188, 6],
  "hatch-city": [0.658, 0.94, 0.663, -0.915, 0.279, 0.171, 0.169, 4],
  "van-delivery-a": [0.824, 1.748, 0.824, -1.388, 0.341, 0.217, 0.217, 6],
  "saloon-mid": [0.772, 1.411, 0.774, -1.364, 0.329, 0.206, 0.211, 7],
  "box-city": [0.647, 1.241, 0.647, -1.279, 0.272, 0.168, 0.153, 5],
  "hatch-classic": [0.703, 1.219, 0.702, -1.246, 0.297, 0.173, 0.172, 6],
  "suv-large": [0.867, 1.557, 0.864, -1.383, 0.407, 0.254, 0.262, 8],
  "pickup-crew": [0.861, 1.932, 0.863, -1.751, 0.403, 0.248, 0.262, 6],
  "hatch-compact-b": [0.688, 1.13, 0.68, -1.38, 0.2915, 0.178, 0.165, 5],
};

const tyre = streetCarPart("car_tyre"), alloy = streetCarPart("car_rim"), well = streetCarPart("car_trim");
const inserts = new Set([tyre, alloy, well, streetCarPart("car_chrome"), streetCarPart("car_interior")]);

export function distanceWheels(body: BufferGeometry, id: StreetCarId, level: "near" | "mid" | "far"): void {
  const [front, nose, rear, tail, radius, rim, width, pairs] = axles[id];
  const pos = body.getAttribute("position"), rows = body.getAttribute("carPart"), norm = body.getAttribute("normal");
  const faces = body.getIndex()!, keep: number[] = [];
  const inWheel = (i: number) => {
    const z = pos.getZ(i), x = Math.abs(pos.getX(i)), y = pos.getY(i) - radius;
    const dz = z - (z > 0 ? nose : tail);
    return x > .34 && y * y + dz * dz < (radius + .019) ** 2;
  };
  // The wheel inserts share materials with window trim and sills. Keep all triangles outside the four wheel wells.
  for (let i = 0; i < faces.count; i += 3) {
    const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2);
    if (rows.getX(a) === tyre) continue;
    if (!inserts.has(rows.getX(a)) || !inWheel(a) || !inWheel(b) || !inWheel(c)) keep.push(a, b, c);
  }
  // Compact the referenced corners before adding the new faces. The old inserts can occupy half a file.
  const remap = new Int32Array(pos.count).fill(-1);
  let count = 0;
  for (let k = 0; k < keep.length; k++) {
    const source = keep[k]!;
    if (remap[source] === -1) remap[source] = count++;
    keep[k] = remap[source]!;
  }
  const segments = level === "near" ? 24 : level === "mid" ? 16 : 8;
  const points: number[] = [], normals: number[] = [], parts: number[] = [];
  const half = width * .5, edge = half * .86;
  for (const [hub, z] of [[front, nose], [rear, tail]] as const) for (const sign of [-1, 1]) {
    const vertex = (row: number, x: number, r: number, angle: number, across = 0, slope = 0): number => {
      const co = Math.cos(angle), si = Math.sin(angle), nx = Math.cos(slope), ny = Math.sin(slope);
      points.push(sign * (hub + x), Math.max(.002, radius - r * co + across * si), z + r * si + across * co);
      normals.push(sign * nx, -ny * co, ny * si);
      parts.push(row);
      return count + parts.length - 1;
    };
    const face = (a: number, b: number, c: number) => { if (sign > 0) keep.push(a, b, c); else keep.push(c, b, a); };
    const ring = (row: number, x: number, r: number, slope: number, inner?: number[]): number[] => {
      const loop = Array.from({ length: segments }, (_, i) => vertex(row, x, r, 2 * Math.PI * i / segments, 0, slope));
      if (inner) for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        face(inner[i]!, inner[j]!, loop[i]!);
        face(inner[j]!, loop[j]!, loop[i]!);
      }
      return loop;
    };
    if (level === "far") {
      // Below ten pixels the sidewall and the dark brake recess share one octagonal face.
      const edgeLoop = ring(tyre, half * .65, radius, .25);
      for (let k = 1; k < segments - 1; k++) face(edgeLoop[0]!, edgeLoop[k + 1]!, edgeLoop[k]!);
      ring(tyre, -half, radius, 1.57, edgeLoop);
    } else {
      const wall = ring(tyre, edge, rim, .05);
      const shoulder = ring(tyre, half, radius - .031, .37, wall);
      const tread = ring(tyre, half * .78, radius, 1.57, shoulder);
      ring(tyre, -half, radius, 1.57, tread);
      for (const [row, x, r] of [[well, -.017, rim], [alloy, edge - .009, .052]] as const) {
        const centre = vertex(row, x, 0, 0), loop = ring(row, x, r, 0);
        for (let k = 0; k < segments; k++) face(centre, loop[(k + 1) % segments]!, loop[k]!);
      }
    }
    const opening = ring(alloy, edge, rim - .013, 0);
    ring(alloy, edge, rim, .24, opening);
    for (let k = 0; k < pairs; k++) for (const side of [-1, 1]) {
      const axis = Math.PI * (.5 + 2 * k / pairs), delta = side * 8.5 * Math.PI / 180;
      const at = (out: boolean, d: number) => vertex(alloy, edge - (out ? .003 : .012), out ? rim - .009 : level === "far" ? .012 : .038, axis + delta * (out ? 1 : 1.35), d * .012);
      const a = at(false, -1), b = at(false, 1), c = at(true, 1), d = at(true, -1);
      face(a, b, c); face(a, c, d);
    }
  }
  const p = new Float32Array(count * 3 + points.length), n = new Int8Array(count * 4 + parts.length * 4), part = new Uint8Array(count + parts.length);
  for (let i = 0; i < remap.length; i++) {
    const out = remap[i]!;
    if (out < 0) continue;
    part[out] = rows.getX(i);
    for (let j = 0; j < 3; j++) {
      p[out * 3 + j] = pos.array[i * 3 + j]!;
      n[out * 4 + j] = norm.array[i * 4 + j]!;
    }
  }
  p.set(points, count * 3); part.set(parts, count);
  for (let i = 0; i < normals.length; i++) n[4 * (count + Math.floor(i / 3)) + i % 3] = Math.round(normals[i]! * 127);
  body.setAttribute("position", new BufferAttribute(p, 3));
  body.setAttribute("normal", new BufferAttribute(n, 4, true));
  body.setAttribute("carPart", new BufferAttribute(part, 1));
  body.setIndex(new BufferAttribute(part.length <= 65535 ? Uint16Array.from(keep) : Uint32Array.from(keep), 1));
}
