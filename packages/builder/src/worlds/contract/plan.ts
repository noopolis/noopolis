// A plan of the world's layout from above, for pins on a map: the ground's bounds, the buildings as small boxes
// and the chosen places at their real position in that layout. The same scene the layout preview projects, so the
// pins stand where the street view draws the places. Null until a real-map world's layout has arrived.
import { sceneLayout, type Society } from "@noopolis/model";
import { cityOfProject, drawScale, lensVector, loadStreetData, projectMap, streetDataReady, streetLayoutHeavy, streetSceneModel } from "../engines/street/layout/index.ts";

export interface PlanBox { x0: number; z0: number; x1: number; z1: number }
export interface WorldPlan {
  /** Ground bounds: left, right, bottom, top. */
  bounds: readonly [number, number, number, number];
  boxes: PlanBox[];
  /** Where each requested place stands in the layout; places the layout does not hold are left out. */
  marks: { id: string; x: number; z: number; /** The plan direction a camera there looks along, from the building's entrance side; absent when the footprint does not say. */ facing?: readonly [number, number] }[];
  /** The real city's named districts as outlines in the same plane; empty off a real map. */
  districts: { id: string; name: string; ring: readonly (readonly [number, number])[]; at: readonly [number, number] }[];
  /** The window a map of the places should show: the places with room around them, inside the bounds. */
  view: readonly [number, number, number, number];
  /** The real buildings' outlines inside `view`, in the same plane; empty off a real map. */
  footprints: (readonly (readonly [number, number])[])[];
}

const MAX_BOXES = 2500;
const MAX_FOOTPRINTS = 2500;
// An outline with fewer than 4 points, or smaller than this many metres on a side, is not worth a stroke.
const MIN_SIDE = 2;

function footprintsIn(project: Society, [l, r, b, t]: readonly [number, number, number, number]): WorldPlan["footprints"] {
  try {
    const { map } = projectMap(project);
    const found = map.buildingsNear((l + r) / 2, (b + t) / 2, Math.max(r - l, t - b) / 2);
    const kept: { area: number; ring: (readonly [number, number])[] }[] = [];
    for (const building of found) {
      const [left, right, near, far] = building.box;
      if (building.hidden || building.outline || right < l || left > r || far < b || near > t) continue;
      if (right - left < MIN_SIDE && far - near < MIN_SIDE) continue;
      const ring = building.rings[0];
      if (!ring || ring.length < 3) continue;
      kept.push({ area: (right - left) * (far - near), ring: ring.map(([x = 0, z = 0]) => [x, z] as const) });
    }
    // Over the cap the largest stay, so the cut falls evenly over the window, not on one corner of it.
    const rings: WorldPlan["footprints"] = kept.sort((x, y) => y.area - x.area).slice(0, MAX_FOOTPRINTS).map((entry) => entry.ring);
    return rings;
  } catch { return []; }
}

/** The map of the world with a mark at each of `ids`; `views` names the lens a place's camera takes (overhead when absent), so a cone points where the feed really looks. */
export function worldPlan(project: Society, ids: readonly string[], views: Readonly<Record<string, "overhead" | "desk">> = {}): WorldPlan | null {
  const build = streetSceneModel(sceneLayout(project));
  if (!build) return null;
  if (!streetDataReady(project) || streetLayoutHeavy(project)) {
    void loadStreetData(project).catch(() => {});
    return null;
  }
  const scene = build(project, false, false);
  const [l = 0, r = 0, b = 0, t = 0] = scene.bounds;
  const area = (r - l) * (t - b);
  const boxes: PlanBox[] = [];
  const marks: WorldPlan["marks"] = [];
  const wanted = new Set(ids);
  for (const [id, { min, max }] of scene.mesh.owners) {
    const [x0 = 0, , z0 = 0] = min, [x1 = 0, , z1 = 0] = max;
    if (!Number.isFinite(x0 + x1 + z0 + z1)) continue;
    if (wanted.has(id)) {
      const building = scene.buildings.get(id), facing = building && lensVector(building, views[id] ?? "overhead", drawScale(scene));
      marks.push({ id, x: (x0 + x1) / 2, z: (z0 + z1) / 2, ...(facing && { facing }) });
    }
    else if ((x1 - x0) * (z1 - z0) <= area * 0.01 && boxes.length < MAX_BOXES) boxes.push({ x0, z0, x1, z1 });
  }
  const districts = (cityOfProject(project)?.areas ?? []).filter((area) => area.role === "district" && area.ring.length >= 3)
    .map((area) => ({ id: area.id, name: area.name, ring: area.ring, at: area.at }));
  // Frame the places with room around them, not the whole city.
  const xs = marks.map((mark) => mark.x), zs = marks.map((mark) => mark.z);
  const pad = Math.max(60, Math.max(Math.max(...xs, 0) - Math.min(...xs, 0), Math.max(...zs, 0) - Math.min(...zs, 0)) * 0.3);
  const view: WorldPlan["view"] = [
    Math.max(l, (xs.length ? Math.min(...xs) : l) - pad), Math.min(r, (xs.length ? Math.max(...xs) : r) + pad),
    Math.max(b, (zs.length ? Math.min(...zs) : b) - pad), Math.min(t, (zs.length ? Math.max(...zs) : t) + pad),
  ];
  return { bounds: [l, r, b, t], boxes, marks, districts, view, footprints: footprintsIn(project, view) };
}
