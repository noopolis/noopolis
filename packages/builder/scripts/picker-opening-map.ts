import { cityHome, sceneLayout, type Society } from "@noopolis/model";
import type { OpeningMap } from "../src/app/picker-opening-map.ts";
import { boxOf, ringArea } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { cityMapFor } from "../src/worlds/engines/street/layout/city-map-crop.ts";
import { loadStreetData, streetSceneModel } from "../src/worlds/engines/street/layout/index.ts";
import { sceneCamera } from "../src/worlds/shared/layout/index.ts";
import { simplifyLine } from "./city-map-overview-shapes.ts";

export async function buildOpeningMap(project: Society): Promise<OpeningMap | undefined> {
  const build = streetSceneModel(sceneLayout(project));
  if (!build) return;
  await loadStreetData(project);
  const scene = build(project, false, false);
  if (!scene.mapCity) return;
  const map = cityMapFor(scene.mapCity, project.mapArea);
  const frame = scene.frame ?? scene.bounds;
  const pose = { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const narrow = sceneCamera(frame, scene.height, pose, 360, 10_000);
  const wide = sceneCamera(frame, scene.height, pose, 1000, 10_000);
  const tall = sceneCamera(frame, scene.height, pose, 10_000, 600);
  // Keep the projection in world-scale units so the same opening camera can fit any viewport.
  const polygon = (ring: typeof map.outline, y: number): number[] => simplifyLine(ring, .65, true).flatMap(([x, z]) => {
    const point = narrow.project([x ?? 0, y, z ?? 0]);
    return [point.x - narrow.w / 2, point.y - narrow.h / 2].map((p) => Math.round(p / narrow.scale * 2) / 2);
  });
  const [left, right, near, far] = frame;
  const pad = Math.max(right - left, far - near) * 0.36;
  const nearFrame = ([l, r, n, f]: typeof frame): boolean =>
    l <= right + pad && r >= left - pad && n <= far + pad && f >= near - pad;
  const roofs = map.buildings.filter((b) => !b.hidden && !b.outline && nearFrame(b.box))
    .map((b) => ({ roof: b, area: (b.box[1] - b.box[0]) * (b.box[3] - b.box[2]) }))
    .sort((a, b) => b.area - a.area).slice(0, 900)
    .sort((a, b) => narrow.project([b.roof.centre[0], b.roof.top, b.roof.centre[1]]).depth -
      narrow.project([a.roof.centre[0], a.roof.top, a.roof.centre[1]]).depth);
  return {
    narrow: narrow.fit / narrow.w,
    wide: wide.fit / wide.w,
    vertical: tall.fit / tall.h,
    origin: [(narrow.ox - narrow.w / 2) / narrow.scale, (narrow.oy - narrow.h / 2) / narrow.scale],
    land: polygon(map.outline, 0),
    water: map.water.flatMap(([ring]) => ring && ringArea(ring) > 8 && nearFrame(boxOf(ring)) ? [polygon(ring, 0)] : []),
    roofs: roofs.map(({ roof }) => polygon(roof.rings[0] ?? [], roof.top)),
  };
}
