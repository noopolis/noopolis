import { upperGround } from "./street-light-surfaces.ts";
import type { LampSurface, Point2, Point3, StreetLamp } from "./street-path-types.ts";

export interface LampStream {
  data: Float32Array;
  count: number;
  revision: number;
}
export interface Daylight {
  light?: number;
}
export interface LampCity {
  streetPaths?: { lamps?: StreetLamp[] };
}
export type LampSampler = (daylight?: Daylight | null) => LampStream;

interface Patch {
  l: number;
  r: number;
  n: number;
  f: number;
  surface: LampSurface;
}
type Vertex = [number, number, number];

const dark: LampStream = { data: new Float32Array(), count: 0, revision: 0 };
const mounted = new WeakMap<LampCity, LampSampler>();

function axisCuts(surfaces: LampSurface[], center: number, radius: number, low: "l" | "n", high: "r" | "f") {
  const cuts = new Set([center - radius, center + radius]);
  for (const s of surfaces) for (const edge of [s[low], s[high]])
    if (edge > center - radius && edge < center + radius) cuts.add(edge);
  const sorted = [...cuts].sort((a, b) => a - b);
  return sorted.filter((v, i) => !i || v - sorted[i - 1]! > .008);
}

// Adjacent pieces often belong to the same asphalt sheet. Keep real steps in
// elevation and material, then tessellate the beam independently of mesh detail.
function pavementPatches(surfaces: LampSurface[], xs: number[], zs: number[]) {
  const patches: Patch[] = [];
  let previous = new Map<string, Patch>();
  for (let iz = 1; iz < zs.length; iz++) {
    const row: Patch[] = [], active = new Map<string, Patch>(), z = (zs[iz - 1]! + zs[iz]!) / 2;
    for (let ix = 1; ix < xs.length; ix++) {
      const left = xs[ix - 1]!, right = xs[ix]!;
      const s = upperGround(surfaces, (left + right) / 2, z);
      if (!s?.pavement) continue;
      const last = row.at(-1);
      if (last?.surface.finish === s.finish && last.r === left) last.r = right;
      else row.push({ l: left, r: right, n: zs[iz - 1]!, f: zs[iz]!, surface: s });
    }
    for (const p of row) {
      const id = p.l + "/" + p.r + "/" + p.surface.finish, taller = previous.get(id);
      if (taller) taller.f = p.f;
      else patches.push(p);
      active.set(id, taller || p);
    }
    previous = active;
  }
  return patches;
}

function samples(from: number, to: number, center: number, radius: number) {
  const values: number[] = [from];
  for (let i = -1; i <= 1; i++) {
    const v = center + i * radius / 2;
    if (v > from + .02 && v < to - .02) values.push(v);
  }
  values.push(to);
  return values;
}

const boundary = Array.from({ length: 12 }, (_, i): Point2 => [Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6)]);
function withinRadius(triangle: Point2[], cx: number, cz: number, radius: number): Point2[] {
  if (triangle.every(([x, z]) => Math.hypot(x - cx, z - cz) <= radius)) return triangle;
  let polygon = triangle;
  const limit = radius * Math.cos(Math.PI / 12);
  for (const [dx, dz] of boundary) {
    const rest: Point2[] = [], side = ([x, z]: Point2) => limit - dx * (x - cx) - dz * (z - cz);
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!, fa = side(a), fb = side(b);
      if (fa >= 0) rest.push(a);
      if ((fa < 0) !== (fb < 0)) {
        const t = fa / (fa - fb);
        rest.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    polygon = rest;
    if (!polygon.length) break;
  }
  return polygon;
}

// Subdivide at the actual kerb, road and marking boundaries. The uppermost
// face at each patch chooses its elevation and reflected colour. Water, lawn,
// scenery and rooftops receive no projected geometry.
function addPool(lamp: StreetLamp, vertices: number[], opacity: number[]) {
  const { center: [cx, , cz], radius, surfaces = [], era, falloff = 1 } = lamp.local || lamp;
  const xs = axisCuts(surfaces, cx, radius, "l", "r"), zs = axisCuts(surfaces, cz, radius, "n", "f");
  function strength(x: number, z: number) {
    const v = Math.max(0, 1 - ((x - cx) ** 2 + (z - cz) ** 2) / (radius * radius));
    return v ** falloff;
  }
  function vertex(s: LampSurface, x: number, z: number, alpha: number, rgb: number[]) {
    const p: Point3 = [x, s.y + s.dx * x + s.dz * z + .003, z], world = lamp.toWorld ? lamp.toWorld(p) : p;
    vertices.push(...world, ...rgb, alpha);
    opacity.push(alpha);
  }
  const warm = era === "roman" ? [1, .68, .36] : [1, .82, .52];
  for (const patch of pavementPatches(surfaces, xs, zs)) {
    const surface = patch.surface;
    const x = samples(patch.l, patch.r, cx, radius), z = samples(patch.n, patch.f, cz, radius);
    const rgb = warm.map((v, i) => v * (.67 + .33 * surface.rgb[i]!));
    for (let ix = 1; ix < x.length; ix++) for (let iz = 1; iz < z.length; iz++) {
      const l = x[ix - 1]!, r = x[ix]!, n = z[iz - 1]!, f = z[iz]!;
      const a = strength(l, n), b = strength(r, n), c = strength(r, f), d = strength(l, f);
      if (!(a || b || c || d)) continue;
      for (const triangle of [[[l, n, a], [r, n, b], [r, f, c]], [[l, n, a], [r, f, c], [l, f, d]]] as [Vertex, Vertex, Vertex][]) {
        const midX = (triangle[0][0] + triangle[1][0] + triangle[2][0]) / 3;
        const midZ = (triangle[0][1] + triangle[1][1] + triangle[2][1]) / 3;
        if (upperGround(surfaces, midX, midZ)?.finish !== surface.finish) continue;
        const clipped = withinRadius(triangle.map(([x, z]): Point2 => [x, z]), cx, cz, radius);
        for (let i = 1; i < clipped.length - 1; i++)
          for (const [xx, zz] of [clipped[0]!, clipped[i]!, clipped[i + 1]!])
            vertex(surface, xx, zz, strength(xx, zz) * .49, rgb);
      }
    }
  }
}

// A mounted city owns one vertex stream. A changed observation updates alpha;
// a paused or steady night reuses the original typed storage and its revision.
export function streetLampPools(city: LampCity): LampSampler {
  const cached = mounted.get(city);
  if (cached) return cached;
  let stream: LampStream | undefined, strength: Float32Array | undefined, previous: number | undefined;
  const sample: LampSampler = daylight => {
    const light = daylight?.light;
    if (light === undefined || !Number.isFinite(light) || light >= .72 || !city.streetPaths?.lamps?.length) return dark;
    const t = Math.min(1, (.72 - light) / .66);
    const gain = Math.round(t * t * (3 - 2 * t) * 255) / 255;
    if (!gain) return dark;
    if (!stream) {
      const values: number[] = [], alpha: number[] = [];
      for (const lamp of city.streetPaths.lamps) addPool(lamp, values, alpha);
      stream = { data: Float32Array.from(values), count: alpha.length, revision: 0 };
      strength = Float32Array.from(alpha);
    }
    if (gain !== previous) {
      for (let i = 0; i < strength!.length; i++) stream.data[i * 7 + 6] = gain * strength![i]!;
      previous = gain;
      stream.revision++;
    }
    return stream;
  };
  mounted.set(city, sample);
  return sample;
}
