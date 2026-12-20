// A plan of the world's layout from above, for pins on a map: the ground's bounds, the buildings as small boxes
// and the chosen places at their real position in that layout. The same scene the layout preview projects, so the
// pins stand where the street view draws the places. Null until a real-map world's layout has arrived.
import { sceneLayout, type Society } from "@noopolis/model";
import { cityOfProject, loadStreetData, streetDataReady, streetLayoutHeavy, streetSceneModel } from "../engines/street/layout/index.ts";

export interface PlanBox { x0: number; z0: number; x1: number; z1: number }
export interface WorldPlan {
  /** Ground bounds: left, right, bottom, top. */
  bounds: readonly [number, number, number, number];
  boxes: PlanBox[];
  /** Where each requested place stands in the layout; places the layout does not hold are left out. */
  marks: { id: string; x: number; z: number }[];
  /** The real city's named districts as outlines in the same plane; empty off a real map. */
  districts: { id: string; name: string; ring: readonly (readonly [number, number])[]; at: readonly [number, number] }[];
}

const MAX_BOXES = 2500;

export function worldPlan(project: Society, ids: readonly string[]): WorldPlan | null {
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
    if (wanted.has(id)) marks.push({ id, x: (x0 + x1) / 2, z: (z0 + z1) / 2 });
    else if ((x1 - x0) * (z1 - z0) <= area * 0.01 && boxes.length < MAX_BOXES) boxes.push({ x0, z0, x1, z1 });
  }
  const districts = (cityOfProject(project)?.areas ?? []).filter((area) => area.role === "district" && area.ring.length >= 3)
    .map((area) => ({ id: area.id, name: area.name, ring: area.ring, at: area.at }));
  return { bounds: [l, r, b, t], boxes, marks, districts };
}
