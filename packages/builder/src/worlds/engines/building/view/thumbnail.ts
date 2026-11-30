// Building engine thumbnails: the top floor of an office or mind, or the summit hall, painted on the
// shared offscreen surface and copied onto the thumbnail canvas at once.
import { cityHome, type SkinDefinition, type Society } from "@noopolis/model";
import { buildingLayout, type BuildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingMesh } from "../../../shared/canvas2d/building-mesh.js";
import { paintThumbnail, thumbnailCanvas, type ThumbnailPose } from "../../../shared/view/thumbnail-surface.ts";
import type { FloorScene } from "./scene-types.ts";
import { summitScene } from "./summit-scene.ts";

const floorScene: (b: BuildingLayout, floor: number, yaw: number) => FloorScene = buildingMesh;

export function buildingThumbnail(project: Society, skin: SkinDefinition | undefined, kind: string): HTMLCanvasElement {
  const pose: ThumbnailPose = { ...(skin ? skin.camera(project) : cityHome), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  const building = buildingLayout(project);
  const scene = kind === "summit" ? summitScene(building, pose.yaw, false, false) : floorScene(building, building.floors.length - 1, pose.yaw);
  const canvas = thumbnailCanvas(), { width, height } = canvas;
  canvas.getContext("2d")?.drawImage(paintThumbnail(scene, pose), 0, 0, width, height);
  return canvas;
}
