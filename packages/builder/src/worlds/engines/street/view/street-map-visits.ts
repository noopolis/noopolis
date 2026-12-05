// The map buildings a street view opens for a look inside: the one under a pixel, and those open now. A visit
// lives only while the view points at it; once the camera leaves, its building, shell and cutaway floors go.
import { screenToPlane, type AxisView } from "../../../shared/layout/scene-camera.ts";
import type { CutawayOwners } from "../../../shared/three/city-cutaway.ts";
import type { MeshOwner } from "../../../shared/three/city-mesh.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";

export interface StreetMapVisits {
  // The map building under a canvas pixel, by id.
  pick(camera: AxisView, x: number, y: number): string | null;
  // What the building under a pixel is, for the tooltip.
  title(camera: AxisView, x: number, y: number): string | undefined;
  // The building an id opens, opening it if it is a map building not yet open.
  get(id: string | null | undefined): StreetBuilding | undefined;
  // The scene's solids, with the open building's shell among them.
  owners(scene: CutawayOwners): CutawayOwners;
  // Closes every open building that none of `ids` names.
  keep(...ids: (string | null | undefined)[]): void;
}

export function streetMapVisits(city: DrawnStreetScene, closed: (id: string) => void): StreetMapVisits {
  const source = city.visits;
  // Every building the view still points at stays open: one closing while another opens must not evict the
  // other, or each frame would rebuild both and lose the shell the closing cutaway still draws.
  const open = new Map<string, { building: StreetBuilding; owner: MeshOwner | undefined }>();
  const pick = (camera: AxisView, x: number, y: number): string | null =>
    source?.pick(screenToPlane(camera, x, y, 0), camera.front) ?? null;
  return {
    pick,
    title(camera, x, y) {
      const id = pick(camera, x, y), name = id && source?.title(id);
      return name ? name + " · Click to look inside" : undefined;
    },
    get(id) {
      if (!id || !source) return undefined;
      const known = open.get(id);
      if (known) return known.building;
      const made = source.open(id);
      if (!made) return undefined;
      open.set(id, { building: made.building, owner: made.shell.owners.get(made.building.id) });
      return made.building;
    },
    owners: (scene) => ({ owners: { get: (id) => scene.owners.get(id) ?? open.get(id)?.owner } }),
    keep(...ids) {
      for (const id of [...open.keys()]) if (!ids.includes(id)) {
        open.delete(id);
        closed(id);
      }
    },
  };
}
