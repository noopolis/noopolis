import type { Bounds, Point } from "../layout/scene-camera.ts";
import { citySurfaceIndex } from "../layout/city-surfaces.ts";
import type { MeshFace } from "./city-mesh.ts";

// The ground and roofs the weather falls on, in city coordinates.
export interface WeatherSurface {
  bounds: Bounds;
  ground: number;
  height: number;
  inside(x: number, z: number): boolean;
  groundAt(x: number, z: number): number;
  roofAt(x: number, z: number): number;
}
// A city as far as weather needs: its bounds, mesh and the base of each building.
export interface WeatherCity {
  bounds: Bounds;
  mesh: { faces: readonly MeshFace[] };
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
  const base = city.buildings.values().next().value?.shell?.base ?? 0;
  const { height, sample } = citySurfaceIndex(city.bounds, city.mesh.faces, (face: MeshFace, top: number) =>
    face.pavement || top <= ((face.owner === null ? undefined : city.buildings.get(face.owner))?.shell?.base ?? base) + .65);
  function at(x: number, z: number, groundOnly: boolean): number {
    const y = sample(x, z, groundOnly);
    return Number.isFinite(y) ? y : base;
  }
  return {
    bounds: city.bounds, ground: base, height,
    inside: (x, z) => Number.isFinite(sample(x, z, true)),
    groundAt: (x, z) => at(x, z, true),
    roofAt: (x, z) => at(x, z, false),
  };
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
