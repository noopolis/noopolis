import type { LampSurface, Point3, StreetLamp, Transform } from "./street-path-types.ts";

export interface LampFace {
  points: Point3[];
  pavement?: boolean;
  paint: { rgb: number[]; css: string };
}
export interface LampMesh {
  faces: LampFace[];
  [method: string]: unknown;
}

// Mark the actual top face as it is drawn. Lawn, water and furniture can cover
// these faces; only the uppermost surface beneath a light receives its colour.
export function streetPavement(mesh: LampMesh, shape: string, ...args: unknown[]): void {
  const first = mesh.faces.length;
  (mesh[shape] as (...values: unknown[]) => void)(...args);
  const face = mesh.faces[first];
  if (face) face.pavement = true;
}

const bounds = (points: Point3[], axis: number, f: (...values: number[]) => number) => f(...points.map(p => p[axis]!));
export function lampGround(mesh: LampMesh): (x: number, z: number, radius: number) => LampSurface[] {
  const tiles = new Map<string, LampSurface[]>(), broad: LampSurface[] = [], size = 8;
  const key = (x: number, z: number) => x + "/" + z;
  for (const face of mesh.faces) {
    const p = face.points;
    if (bounds(p, 1, Math.min) < .015 || bounds(p, 1, Math.max) > .72) continue;
    const a = p[0]!, b = p[1]!, c = p[2]!;
    const area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
    if (Math.abs(area) < .00001) continue;
    const l = bounds(p, 0, Math.min), r = bounds(p, 0, Math.max), n = bounds(p, 2, Math.min), f = bounds(p, 2, Math.max);
    const dx = ((b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])) / area;
    const dz = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / area;
    const surface: LampSurface = {
      p, l, r, n, f, dx, dz, y: a[1] - a[0] * dx - a[2] * dz, pavement: !!face.pavement,
      rgb: face.paint.rgb, winding: Math.sign(area),
      finish: [face.paint.css, Math.round(dx * 10000), Math.round(dz * 10000), Math.round((a[1] - a[0] * dx - a[2] * dz) * 10000)].join("/")
    };
    const x0 = Math.floor(l / size), x1 = Math.floor(r / size), z0 = Math.floor(n / size), z1 = Math.floor(f / size);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 20) { broad.push(surface); continue; }
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const id = key(i, j);
      if (!tiles.has(id)) tiles.set(id, []);
      tiles.get(id)!.push(surface);
    }
  }
  return (x, z, radius) => {
    const found = new Set(broad);
    for (let i = Math.floor((x - radius) / size); i <= Math.floor((x + radius) / size); i++)
      for (let j = Math.floor((z - radius) / size); j <= Math.floor((z + radius) / size); j++)
        for (const s of tiles.get(key(i, j)) || []) found.add(s);
    return [...found].filter(s => s.l < x + radius && s.r > x - radius && s.n < z + radius && s.f > z - radius);
  };
}

export function upperGround(surfaces: LampSurface[], x: number, z: number): LampSurface | undefined {
  let highest = -Infinity, found: LampSurface | undefined;
  for (const s of surfaces) {
    if (x < s.l || x > s.r || z < s.n || z > s.f) continue;
    const y = s.y + s.dx * x + s.dz * z;
    if (y < highest) continue;
    if (!s.p.every((a, i) => {
      const b = s.p[(i + 1) % s.p.length]!;
      return s.winding * ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) >= -.00001;
    })) continue;
    highest = y; found = s;
  }
  return found;
}

export function placeLamp(lamp: StreetLamp, scope: string, transform: Transform): StreetLamp {
  const base = transform(lamp.base), center = transform(lamp.center), emission = transform(lamp.emission);
  const edge = transform([lamp.center[0] + lamp.radius, lamp.center[1], lamp.center[2]]);
  const toWorld: Transform = lamp.toWorld ? (p) => transform(lamp.toWorld!(p)) : transform;
  return {
    ...lamp, id: scope + "/" + lamp.id, base, center, emission, ground: base[1],
    radius: Math.hypot(...edge.map((v, i) => v - center[i]!)), local: lamp.local || lamp, toWorld
  };
}
