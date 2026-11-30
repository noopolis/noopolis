// One offscreen surface the street and building engines paint their thumbnails on.
import { sceneCamera, type Bounds, type Point, type SceneCamera } from "../layout/scene-camera.ts";
import { cityPainter } from "./city-painter.js";

export const thumbnailSize = { width: 720, height: 330 } as const;

export function thumbnailCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = thumbnailSize.width;
  canvas.height = thumbnailSize.height;
  return canvas;
}

export interface ThumbnailPose { yaw: number; tilt: number; zoom: number; orbitPan: { x: number; y: number }; [field: string]: unknown }
// A drawn scene: its mesh and the box the camera frames.
export interface ThumbnailScene {
  mesh: { faces: { points: Point[] }[] };
  bounds: Bounds;
  height: number;
  center?: Point;
  points?: readonly Point[];
}

// The camera that frames every face of a scene in a w by h picture; it updates the pose's zoom and pan.
export function framedCamera(scene: ThumbnailScene, pose: ThumbnailPose, w: number, h: number): SceneCamera {
  const camera = (): SceneCamera => sceneCamera(scene.bounds, scene.height, pose, w, h, false, scene.center, scene.points);
  const first = camera();
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const face of scene.mesh.faces) for (const point of face.points) {
    const { x, y } = first.project(point);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  if (right <= left || bottom <= top) return first;
  const fit = Math.min(w * .92 / (right - left), h * .89 / (bottom - top));
  pose.zoom *= fit;
  pose.orbitPan = { x: (w - left - right) * fit / 2, y: (h - top - bottom) * fit / 2 };
  return camera();
}

interface Painter { replace(mesh: unknown): void; draw(camera: unknown, scale: number): void }
let surface: HTMLCanvasElement | undefined, painter: Painter | undefined;

// Paints a scene framed to fill the surface and returns the surface. Callers copy it at once.
export function paintThumbnail(scene: ThumbnailScene, pose: ThumbnailPose): HTMLCanvasElement {
  surface ??= thumbnailCanvas();
  if (painter) painter.replace(scene.mesh);
  else painter = cityPainter(surface, scene.mesh) as Painter;
  painter.draw(framedCamera(scene, pose, surface.width, surface.height), 1);
  return surface;
}
