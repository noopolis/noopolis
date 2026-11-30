// @ts-nocheck
import { citySurfaceIndex } from "../layout/city-surfaces.ts";

export function streetWeatherSurface(city) {
  const base = city.buildings.values().next().value?.shell?.base ?? 0;
  const { height, sample } = citySurfaceIndex(city.bounds, city.mesh.faces, (face, top) =>
    face.pavement || top <= (city.buildings.get(face.owner)?.shell?.base ?? base) + .65);
  function at(x, z, groundOnly) {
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

export function buildingWeatherSurface(building, scene) {
  const floors = building.summit ? scene.levels : [scene];
  const roofs = floors.map(({ walls }) => {
    const x = walls.perimeter.map(p => p[0]), z = walls.perimeter.map(p => p[2]);
    const top = Math.max(...walls.contours.flatMap(c => c.corners.map(p => p[1])));
    const above = building.summit ? 0 : building.floors.length - 1 - scene.floor;
    return { left: Math.min(...x), right: Math.max(...x), back: Math.min(...z), front: Math.max(...z),
      height: top + above * building.story };
  });
  // The footprint and forecourt come directly from the displayed model. Keep a
  // lid at full building height even when only the ground floor is furnished.
  const groundFaces = scene.mesh.faces.filter(f => f.points.every(p => p[1] <= .52));
  const { sample } = citySurfaceIndex(scene.bounds, groundFaces, () => true);
  const covers = (r, x, z) => x >= r.left && x <= r.right && z >= r.back && z <= r.front;
  const groundAt = (x, z) => Math.max(0, sample(x, z, true));
  return {
    bounds: scene.bounds, ground: 0, height: Math.max(...roofs.map(r => r.height)), groundAt,
    inside: (x, z) => Number.isFinite(sample(x, z, true)) || roofs.some(r => covers(r, x, z)),
    roofAt(x, z) {
      let height = groundAt(x, z);
      for (const roof of roofs) if (covers(roof, x, z)) height = Math.max(height, roof.height);
      return height;
    },
  };
}
