// The cut through the building at a floor position: which models draw at which opacity, the wall
// outlines and the stair landings. Between two floors the upper floor's cover fades in over the lower.
// Floors are built once per camera side and plan mode; the summit hall shows every deck at once.
import type { BuildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingMesh } from "../../../shared/canvas2d/building-mesh.js";
import { floorCoverOpacity, floorFacing, floorSection } from "../../../shared/canvas2d/floor-architecture.js";
import { summitScene } from "./summit-scene.ts";
import type { BuildingScene, FloorScene, MeshLayer, Stairs, Walls } from "./scene-types.ts";

// A floor as the cut reads it: its scene, walls and the layers it draws as the lower or the upper floor.
interface CutFloor extends FloorScene, Walls { outlineOpacity: number; layers: MeshLayer[]; coverLayers: MeshLayer[] }
export interface WallOutline extends Walls { outlineOpacity: number }
export interface Section {
  scene: BuildingScene;
  // The model every layer belongs to; it sizes the depth range and is the software painter's base.
  reference: BuildingScene;
  walls: WallOutline[];
  layers: MeshLayer[];
  landings: (Stairs | null | undefined)[];
}
export interface SectionPose { yaw: number; cityPlan?: unknown }

const floorScene: (b: BuildingLayout, floor: number, yaw: number, plan?: boolean) => FloorScene = buildingMesh;
const facing: (yaw: number, plan: boolean) => { frontX: number; frontZ: number } = floorFacing;
const coverOpacity: (position: number, index: number) => number = floorCoverOpacity;
const cut: (position: number, read: (index: number) => CutFloor) => { stairs?: Stairs | null; layers: MeshLayer[]; walls: WallOutline[] } =
  floorSection;

export function floorSections(building: BuildingLayout): { prepare(pose: SectionPose, narrow: boolean, position: number): Section } {
  const cache = new Map<number, CutFloor>(), top = building.floors.length - 1;
  let key: string | undefined, reference: BuildingScene | undefined;
  return {
    prepare({ yaw, cityPlan }, narrow, position) {
      const plan = !!cityPlan, { frontX, frontZ } = facing(yaw, plan);
      function read(i: number): CutFloor {
        let floor = cache.get(i);
        if (!floor) {
          const section = floorScene(building, i, yaw, plan), layer: MeshLayer = { mesh: section.mesh, alpha: 1 };
          floor = {
            ...section, ...section.walls, outlineOpacity: 1, layers: [layer],
            coverLayers: [{ ...layer, first: section.coverFirst, faceStart: section.coverFace }],
          };
          cache.set(i, floor);
        }
        return floor;
      }
      const next = [plan, frontX, frontZ, building.summit && narrow].join("/");
      if (key !== next || !reference) {
        key = next;
        cache.clear();
        reference = building.summit ? summitScene(building, yaw, plan, narrow) : read(top);
      }
      if ("levels" in reference) {
        const walls: WallOutline[] = [], layers: MeshLayer[] = [];
        for (const [i, deck] of reference.levels.entries()) {
          const alpha = 0.24 + 0.76 * coverOpacity(position, i);
          walls.push({ ...deck.walls, outlineOpacity: alpha });
          layers.push({ ...deck.layer, alpha });
        }
        return { scene: reference, reference, walls, layers, landings: reference.levels.map((deck) => deck.stairs) };
      }
      const section = cut(position, read);
      return { scene: read(Math.round(position)), reference, walls: section.walls, layers: section.layers, landings: [section.stairs] };
    },
  };
}
