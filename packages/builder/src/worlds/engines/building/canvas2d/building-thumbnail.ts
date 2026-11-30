// Building engine thumbnails: the top floor of an office or mind, or the summit hall.
import { cityHome, type SkinDefinition, type Society } from "@noopolis/model";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingMesh } from "../../../shared/canvas2d/building-mesh.js";
import { paintThumbnail, type ThumbnailPose, type ThumbnailScene } from "../../../shared/canvas2d/thumbnail-surface.ts";
import { summitScene } from "./summit-scene.js";

export function buildingThumbnail(project: Society, skin: SkinDefinition | undefined, kind: string): HTMLCanvasElement {
  const pose: ThumbnailPose = { ...(skin ? skin.camera(project) : cityHome), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  const building: { floors: unknown[] } = buildingLayout(project);
  const scene: ThumbnailScene = kind === "summit" ? summitScene(building, pose.yaw, false, false)
    : buildingMesh(building, building.floors.length - 1, pose.yaw);
  return paintThumbnail(scene, pose);
}
