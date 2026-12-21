import type { Bounds, Point } from "../layout/index.ts";
import { citySurfaceIndex, citySurfaceIndexInSteps, shareWaitingSurface } from "../layout/index.ts";
import type { MeshFace } from "./city-mesh.ts";

// The ground and roofs the weather falls on, in city coordinates.
export interface WeatherSurface {
  bounds: Bounds;
  ground: number;
  height: number;
  inside(x: number, z: number): boolean;
  groundAt(x: number, z: number): number;
  roofAt(x: number, z: number): number;
  // Where the world has ground at all, when it reaches past the scene's own mesh (a real map's backdrop).
  land?: ((x: number, z: number) => boolean) | undefined;
}
// A city as far as weather needs: its bounds, mesh and the base of each building.
export interface WeatherCity {
  bounds: Bounds;
  // The box the weather is laid over, when a district was added past the bounds the sky was first fitted to.
  weatherBounds?: Bounds | undefined;
  mesh: { faces: readonly MeshFace[]; backdrop?: { land: Float32Array } | undefined };
  buildings: ReadonlyMap<string, { shell?: { base: number } | undefined }>;
}
// One displayed floor: its walls as outlines and corner lists.
export interface WeatherFloor {
  walls: { perimeter: readonly Point[]; contours: readonly { corners: readonly Point[] }[] };
}
// A drawn floor (with its walls and index), or the summit hall (with a level per deck).
export interface WeatherScene extends Partial<WeatherFloor> {
  bounds: Bounds;
  floor?: number | undefined;
  levels?: readonly WeatherFloor[] | undefined;
  mesh: { faces: readonly MeshFace[] };
}

function sceneFloor(scene: WeatherScene): WeatherFloor {
  if (!scene.walls) throw Error("A drawn floor without walls has no roof for the weather");
  return { walls: scene.walls };
}
export interface WeatherBuilding { summit?: boolean | undefined; floors: readonly unknown[]; story: number }

interface Roof { left: number; right: number; back: number; front: number; height: number }

export function streetWeatherSurface(city: WeatherCity): WeatherSurface {
  const steps = streetWeatherSurfaceInSteps(city);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** Stepped weather surface builder so indexing real-city meshes with transit stops yields between face batches. */
export function* streetWeatherSurfaceInSteps(city: WeatherCity): Generator<void, WeatherSurface, void> {
  const base = city.buildings.values().next().value?.shell?.base ?? 0, bounds = city.weatherBounds ?? city.bounds;
  const indexed = yield* citySurfaceIndexInSteps(bounds, city.mesh.faces, (face: MeshFace, top: number) =>
    face.pavement || top <= ((face.owner === null ? undefined : city.buildings.get(face.owner))?.shell?.base ?? base) + .65);
  shareWaitingSurface(city, indexed);
  const { height, sample } = indexed;
  function at(x: number, z: number, groundOnly: boolean): number {
    const y = sample(x, z, groundOnly);
    return Number.isFinite(y) ? y : base;
  }
  const flats = city.mesh.backdrop?.land;
  let land: ((x: number, z: number) => boolean) | undefined;
  let surfaceHeight = height;
  if (flats?.length) {
    yield;
    land = landOf(bounds, flats);
    let maxLandY = base;
    for (let i = 1; i < flats.length; i += 6) {
      const y = flats[i] ?? base;
      if (y > maxLandY) maxLandY = y;
    }
    if (maxLandY > base + 4) surfaceHeight = Math.max(surfaceHeight, maxLandY + 24);
  }
  return {
    bounds, ground: base, height: surfaceHeight,
    inside: (x, z) => Number.isFinite(sample(x, z, true)),
    groundAt: (x, z) => at(x, z, true),
    roofAt: (x, z) => at(x, z, false),
    land,
  };
}

// The cells of a coarse grid over the bounds that a backdrop's flat triangles (six floats a vertex) touch, grown by one.
function landOf(bounds: Bounds, flats: Float32Array, size = 128): (x: number, z: number) => boolean {
  const [left = 0, right = 0, back = 0, front = 0] = bounds;
  const sx = size / Math.max(1e-6, right - left), sz = size / Math.max(1e-6, front - back);
  const cells = new Uint8Array(size * size), grown = new Uint8Array(size * size);
  const cell = (v: number, scale: number, origin: number): number => Math.max(0, Math.min(size - 1, Math.floor((v - origin) * scale)));
  for (let t = 0; t + 17 < flats.length; t += 18) {
    const ax = flats[t] ?? 0, az = flats[t + 2] ?? 0, bx = flats[t + 6] ?? 0, bz = flats[t + 8] ?? 0, cx = flats[t + 12] ?? 0, cz = flats[t + 14] ?? 0;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const i0 = cell(Math.min(ax, bx, cx), sx, left), i1 = cell(Math.max(ax, bx, cx), sx, left);
    const j0 = cell(Math.min(az, bz, cz), sz, back), j1 = cell(Math.max(az, bz, cz), sz, back);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (i0 === i1 || j0 === j1 || Math.abs(det) < 1e-9) { cells[j * size + i] = 1; continue; }
      const x = left + (i + .5) / sx, z = back + (j + .5) / sz;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
      if (u >= -.5 && v >= -.5 && u + v <= 1.5) cells[j * size + i] = 1;
    }
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let any = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(size - 1, j + 1) && !any; b++)
      for (let a = Math.max(0, i - 1); a <= Math.min(size - 1, i + 1) && !any; a++) any = cells[b * size + a] ?? 0;
    grown[j * size + i] = any;
  }
  return (x, z) => x >= left && x <= right && z >= back && z <= front && grown[cell(z, sz, back) * size + cell(x, sx, left)] === 1;
}

export function buildingWeatherSurface(building: WeatherBuilding, scene: WeatherScene): WeatherSurface {
  const floors = building.summit && scene.levels ? scene.levels : [sceneFloor(scene)];
  const roofs = floors.map(({ walls }): Roof => {
    const x = walls.perimeter.map(p => p[0] ?? 0), z = walls.perimeter.map(p => p[2] ?? 0);
    const top = Math.max(...walls.contours.flatMap(c => c.corners.map(p => p[1] ?? 0)));
    const above = building.summit ? 0 : building.floors.length - 1 - (scene.floor ?? 0);
    return { left: Math.min(...x), right: Math.max(...x), back: Math.min(...z), front: Math.max(...z),
      height: top + above * building.story };
  });
  // The footprint and forecourt come directly from the displayed model. Keep a
  // lid at full building height even when only the ground floor is furnished.
  const groundFaces = scene.mesh.faces.filter(f => f.points.every(p => (p[1] ?? 0) <= .52));
  const { sample } = citySurfaceIndex(scene.bounds, groundFaces, () => true);
  const covers = (r: Roof, x: number, z: number): boolean => x >= r.left && x <= r.right && z >= r.back && z <= r.front;
  const groundAt = (x: number, z: number): number => Math.max(0, sample(x, z, true));
  return {
    bounds: scene.bounds, ground: 0, height: Math.max(...roofs.map(r => r.height)), groundAt,
    inside: (x, z) => Number.isFinite(sample(x, z, true)) || roofs.some(r => covers(r, x, z)),
    roofAt(x: number, z: number): number {
      let height = groundAt(x, z);
      for (const roof of roofs) if (covers(roof, x, z)) height = Math.max(height, roof.height);
      return height;
    },
  };
}
