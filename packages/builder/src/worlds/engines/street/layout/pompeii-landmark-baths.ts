import { citySolids, toPlan, type CitySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { bathRoom, type BathRoom } from "./ancient-baths.ts";
import { ancientColumnRow } from "./ancient-orders.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { landmarkBaseY, lathe, prism, retainingPlinth, ridgeRoof } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import { POMPEII_LM as C, POMPEII_LOOK } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

// Clear spans inset from the wall lines of urn:p-lod:id:r7-i5-p2-space-{b,c,d,e}uppercase.
export const forumRooms: readonly BathRoom[] = [
  { kind: "apodyterium", centre: forumPoint(-10, -126.85), width: 6.7, length: 11.35, yaw: forumYaw },
  { kind: "frigidarium", centre: forumPoint(-11.65, -117.7), width: 5.7, length: 5.7, yaw: forumYaw },
  { kind: "tepidarium", centre: forumPoint(-17.3, -126), width: 5.22, length: 9.84, yaw: forumYaw },
  { kind: "caldarium", centre: forumPoint(-23.6, -123.3), width: 5.48, length: 15.36, yaw: forumYaw - .037 },
];

export function forumBathFixtures(frame: PlaceFrame): FloorFixtures[] {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  for (const room of forumRooms) {
    const [px, , pz] = toPlan(frame, [room.centre[0], 0, room.centre[1]]);
    const centre: Point2 = [px - frame.x, pz - frame.z];
    bathRoom(m, { ...room, centre, yaw: room.yaw - frame.yaw }, .08, POMPEII_LOOK);
    labels.push({ name: room.kind[0]!.toUpperCase() + room.kind.slice(1), at: [centre[0], 1.22, centre[1]] });
  }
  return [{ faces: m.faces, labels }];
}

export function drawForumBaths(m: CitySolids, map: CityMap, b: MapBuilding) {
  const outer = b.rings[0]!, base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + .12, C.tuff, C.travertine);
  const y = base + .12;
  // Women's suite and street perimeter along Via delle Terme: opus incertum base with golden yellow tuff
  // (opus vittatum mixtum) courses and brick bonding band per forum-district-materials.json.
  const west = [[-45, -138], [-34, -105], [-28.8, -105.3], [-28, -132.4], [-28.2, -139], [-42, -138.4]] as const;
  const ring = west.map(([u, v]) => forumPoint(u, v)).reverse();
  prism(m, ring, y, y + .72, C.tuff);
  prism(m, ring, y + .72, y + 1.48, C.tuffDark);
  prism(m, ring, y + 1.48, y + 1.68, C.brick);
  prism(m, ring, y + 1.68, y + 2.45, C.tuffDark, C.travertine);
  ridgeRoof(m, ring, y + 2.45, .68, C.terracotta, C.tuffDark, C.terracottaDark);
  for (const room of forumRooms) {
    const { at } = ancientFrame(m, room.centre, y, room.yaw);
    const w = room.width / 2, l = room.length / 2;
    const footprint = [at(-w, -l), at(w, -l), at(w, l), at(-w, l)];
    const eave = y + (room.kind === "caldarium" ? 3.25 : 2.7);
    prism(m, footprint, y, y + .5, C.pompeianRed);
    prism(m, footprint, y + .5, eave, C.plaster, C.travertine);
    if (room.kind === "frigidarium") {
      const r = w / M;
      lathe(m, ...room.centre, [[r, eave], [r * .94, eave + .4], [r * .64, eave + .82],
        [r * .22, eave + 1], [r * .22, eave + 1.12]], 14, C.terracotta);
    } else ridgeRoof(m, footprint, eave, .63, C.terracotta, C.plaster, C.terracottaDark);
  }
  // Exercise court G. Keep the centre clear and the long eastern entrance passage open.
  const { box, at } = ancientFrame(m, forumPoint(-17.4, -105.8), y, forumYaw);
  box(0, 0, 0, 14, 11, .05, C.arenaSand);
  for (const side of [-1, 1]) {
    box(side * 10, 0, 0, .35, 15, 4.25, C.ochre);
    box(side * 8.6, 0, 4.25, 3.3, 15, .42, C.terracotta);
    ancientColumnRow(m, at(side * 7.3, -7), at(side * 7.3, 7), 6, y, 4.25 / M, .125, "doric", C.limestone);
  }
  box(0, 7.1, 0, 20, .4, 4.25, C.plaster);
  box(0, 6, 4.25, 15, 3, .42, C.terracotta);
  ancientColumnRow(m, at(-5.4, 4.8), at(5.4, 4.8), 5, y, 4.25 / M, .125, "doric", C.limestone);
  return y + 3.88;
}
