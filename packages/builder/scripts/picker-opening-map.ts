import { cityHome, type Society } from "@noopolis/model";
import type { OpeningMap } from "../src/app/index.ts";
import { cityOpeningGeometry, loadStreetData, onRealMap, sceneCamera } from "../src/worlds/contract/index.ts";
import { simplifyLine } from "./city-map-overview-shapes.ts";

export async function buildOpeningMap(project: Society): Promise<OpeningMap | undefined> {
  if (!onRealMap(project)) return;
  await loadStreetData(project);
  const { frame, height, land, water, roofs } = cityOpeningGeometry(project);
  const pose = { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const narrow = sceneCamera(frame, height, pose, 360, 10_000);
  const wide = sceneCamera(frame, height, pose, 1000, 10_000);
  const tall = sceneCamera(frame, height, pose, 10_000, 600);
  // Keep the projection in world-scale units so the same opening camera can fit any viewport.
  const polygon = (ring: typeof land, y: number): number[] => simplifyLine(ring, .65, true).flatMap(([x, z]) => {
    const point = narrow.project([x ?? 0, y, z ?? 0]);
    return [point.x - narrow.w / 2, point.y - narrow.h / 2].map((p) => Math.round(p / narrow.scale * 2) / 2);
  });
  const depth = ({ centre, top }: (typeof roofs)[number]): number =>
    narrow.project([centre[0], top, centre[1]]).depth;
  return {
    narrow: narrow.fit / narrow.w,
    wide: wide.fit / wide.w,
    vertical: tall.fit / tall.h,
    origin: [(narrow.ox - narrow.w / 2) / narrow.scale, (narrow.oy - narrow.h / 2) / narrow.scale],
    land: polygon(land, 0),
    water: water.map((ring) => polygon(ring, 0)),
    roofs: roofs.sort((a, b) => depth(b) - depth(a)).map((roof) => polygon(roof.rings[0] ?? [], roof.top)),
  };
}
