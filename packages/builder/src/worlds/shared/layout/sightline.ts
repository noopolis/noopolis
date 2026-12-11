import { dot, type SceneCamera, type ScreenPoint, type Vec3 } from "./scene-camera.ts";

// A round section through the scenery towards the camera. The radius follows the
// size of the resident until the opening covers 60% of the shorter viewport edge.
export interface Sightline {
  center: Vec3;
  front: Vec3;
  radius: number;
  screen: ScreenPoint;
}

export function followSightline(camera: SceneCamera, center: Vec3, bodyScale: number): Sightline {
  const screen = camera.project(center);
  let front = camera.front, scale = camera.scale;
  if (camera.perspective && Number.isFinite(screen.depth)) {
    const { eye, focal } = camera.perspective;
    const dx = (eye[0] ?? 0) - center[0], dy = (eye[1] ?? 0) - center[1], dz = (eye[2] ?? 0) - center[2];
    const distance = Math.hypot(dx, dy, dz);
    front = [dx / distance, dy / distance, dz / distance];
    scale = focal / -screen.depth;
  }
  const radius = Math.min(3.2 * bodyScale, .30 * Math.min(camera.w, camera.h) / scale);
  return { center, front, radius, screen };
}

// Mirrors cutScenery in sightline-shader.ts for picking and software rasterization.
export function cutAt(cut: Sightline, camera: SceneCamera, x: number, y: number, depth: number): boolean {
  const radius = cut.radius;
  let ahead = depth - cut.screen.depth;
  let dx = (x - cut.screen.x) / camera.scale, dy = (y - cut.screen.y) / camera.scale;
  let lateral2 = dx * dx + dy * dy, height = dy * camera.down[1] + ahead * camera.front[1];
  if (camera.perspective) {
    const { eye, focal } = camera.perspective;
    dx = (x - camera.w / 2) * -depth / focal;
    dy = (y - camera.h / 2) * -depth / focal;
    const delta = cut.center.map((v, i) =>
      (eye[i] ?? 0) + dx * camera.right[i]! + dy * camera.down[i]! + depth * camera.front[i]! - v);
    ahead = dot(delta, cut.front);
    lateral2 = delta.reduce((sum, v, i) => sum + (v - ahead * cut.front[i]!) ** 2, 0);
    height = delta[1]!;
  }
  const width2 = Math.min(radius * radius, 8 * radius * (height + .15 * radius));
  return lateral2 < width2 && ahead * 4 * radius > lateral2;
}
