// The map buildings a street view opens for a look inside: the one under a pixel, and the one open now. A visit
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
  // The building an id opens, opening it (and closing the last one) if it is a map building not yet open.
  get(id: string | null | undefined): StreetBuilding | undefined;
  // The scene's solids, with the open building's shell among them.
  owners(scene: CutawayOwners): CutawayOwners;
  // Closes the open building unless one of `ids` still names it.
  keep(...ids: (string | null | undefined)[]): void;
}

export function streetMapVisits(city: DrawnStreetScene, closed: (id: string) => void): StreetMapVisits {
  const source = city.visits;
  let open: { building: StreetBuilding; owner: MeshOwner | undefined } | undefined;
  const close = (): void => {
    if (!open) return;
    const { id } = open.building;
    open = undefined;
    closed(id);
  };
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
      if (open?.building.id === id) return open.building;
      const made = source.open(id);
      if (!made) return undefined;
      close();
      open = { building: made.building, owner: made.shell.owners.get(made.building.id) };
      return made.building;
    },
    owners: (scene) => ({ owners: { get: (id) => scene.owners.get(id) ?? (open?.building.id === id ? open.owner : undefined) } }),
    keep(...ids) {
      if (open && !ids.includes(open.building.id)) close();
    },
  };
}
