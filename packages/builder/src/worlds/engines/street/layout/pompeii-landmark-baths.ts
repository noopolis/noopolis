import { citySolids, inFootprint, toPlan, type CitySolids, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/index.ts";
import { bathRoom, type BathRoom } from "./ancient-baths.ts";
import { ancientColumnRow } from "./ancient-orders.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { landmarkBaseY, lathe, prism, retainingPlinth, ridgeRoof } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import { POMPEII_LM as C, POMPEII_LOOK } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

// Measured P-LOD axes for Stabian Baths (urn:p-lod:id:r7-i1-p8): east bath halls run ENE-WSW (-32 deg),
// while the west natatio wing aligns with Vicolo del Lupanare (-107.2 deg).
export const STABIAN_BATH_YAW = -32.0 * Math.PI / 180;
const STABIAN_ROOM_YAW = STABIAN_BATH_YAW + Math.PI / 2; // +v points WSW toward palaestra (caldarium apse)
const STABIAN_WEST_YAW = -107.2 * Math.PI / 180;

// Clear spans inset from the wall lines of urn:p-lod:id:r7-i5-p2-space-{b,c,d,e}uppercase.
export const forumRooms: readonly BathRoom[] = [
  { kind: "apodyterium", centre: forumPoint(-10, -126.85), width: 6.7, length: 11.35, yaw: forumYaw },
  { kind: "frigidarium", centre: forumPoint(-11.65, -117.7), width: 5.7, length: 5.7, yaw: forumYaw },
  { kind: "tepidarium", centre: forumPoint(-17.3, -126), width: 5.22, length: 9.84, yaw: forumYaw },
  { kind: "caldarium", centre: forumPoint(-23.6, -123.3), width: 5.48, length: 15.36, yaw: forumYaw - .037 },
];

// Measured P-LOD bath suite rooms of Stabian Baths (urn:p-lod:id:r7-i1-p8-space-{2,3,4,5,6,9,10,11}).
export const stabianRooms: readonly BathRoom[] = [
  { kind: "apodyterium", centre: [-26.75, 47.08], width: 6.0, length: 10.6, yaw: STABIAN_ROOM_YAW },
  { kind: "frigidarium", centre: [-31.86, 46.56], width: 6.2, length: 6.2, yaw: STABIAN_ROOM_YAW },
  { kind: "tepidarium", centre: [-28.39, 44.26], width: 6.4, length: 11.4, yaw: STABIAN_ROOM_YAW },
  { kind: "caldarium", centre: [-31.39, 42.14], width: 6.2, length: 14.8, yaw: STABIAN_ROOM_YAW },
  { kind: "caldarium", centre: [-31.10, 37.85], width: 4.8, length: 8.8, yaw: STABIAN_ROOM_YAW },
  { kind: "tepidarium", centre: [-33.90, 37.50], width: 4.8, length: 9.8, yaw: STABIAN_ROOM_YAW },
  { kind: "apodyterium", centre: [-40.49, 36.09], width: 4.8, length: 13.4, yaw: STABIAN_ROOM_YAW },
];

function bathFixtures(frame: PlaceFrame, rooms: readonly BathRoom[]): { m: CitySolids; labels: FloorFixtures["labels"] } {
  const m = citySolids(), labels: FloorFixtures["labels"] = [];
  for (const room of rooms) {
    const [px, , pz] = toPlan(frame, [room.centre[0], 0, room.centre[1]]);
    const centre: Point2 = [px - frame.x, pz - frame.z];
    bathRoom(m, { ...room, centre, yaw: room.yaw - frame.yaw }, .08, POMPEII_LOOK);
    labels.push({ name: room.kind[0]!.toUpperCase() + room.kind.slice(1), at: [centre[0], 1.22, centre[1]] });
  }
  return { m, labels };
}

export function forumBathFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { m, labels } = bathFixtures(frame, forumRooms);
  return [{ faces: m.faces, labels }];
}

export function stabianBathFixtures(frame: PlaceFrame): FloorFixtures[] {
  const { m, labels } = bathFixtures(frame, stabianRooms);
  // Open-air swimming pool (Natatio, space-d) and sandy palaestra court (space-c).
  const [nx, , nz] = toPlan(frame, [-45.60, 0, 49.54]);
  const natAt: Point2 = [nx - frame.x, nz - frame.z];
  const nat = ancientFrame(m, natAt, .08, STABIAN_WEST_YAW - frame.yaw);
  nat.box(0, 0, 0, 13.4, 6.8, .42, C.marble);
  nat.box(0, 0, .38, 12.0, 5.4, .12, C.water);
  labels.push({ name: "Natatio", at: [natAt[0], 1.15, natAt[1]] });
  const [px, , pz] = toPlan(frame, [-40.4, 0, 47.6]);
  labels.push({ name: "Palaestra", at: [px - frame.x, 1.15, pz - frame.z] });
  return [{ faces: m.faces, labels }];
}

// Simplified interior polygons strictly inside urn:p-lod:id:r7-i1-p8 (CC BY, p-lod.org).
const STABIAN_COURT: readonly Point2[] = [
  [-45.8, 44.1], [-39.9, 39.4], [-33.0, 50.8], [-41.3, 56.1], [-43.1, 51.7],
];

function drawBandWalls(m: CitySolids, ring: readonly Point2[], y: number, eave: number, wall: string): void {
  prism(m, ring, y, y + .55, C.tuff);
  prism(m, ring, y + .55, y + .85, C.brick);
  prism(m, ring, y + .85, y + eave, wall, C.travertine);
}

function framedRect(m: CitySolids, centre: Point2, y: number, yaw: number, wM: number, lM: number): Point2[] {
  const { at } = ancientFrame(m, centre, y, yaw);
  const hw = wM / 2, hl = lM / 2;
  return [at(-hw, -hl), at(hw, -hl), at(hw, hl), at(-hw, hl)];
}

/** Stabian Baths (VII.1.8, urn:p-lod:id:r7-i1-p8): P-LOD footprint, 3-sided Doric palaestra, west natatio & east bath wing. */
export function drawStabianBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + .12, C.tuff, C.travertine);
  const y = base + .12;

  // Open sandy palaestra court (space c) and angled open-air swimming pool (Natatio, space d).
  prism(m, STABIAN_COURT, y, y + .04, C.travertine, C.arenaSand);
  const nat = ancientFrame(m, [-45.60, 49.54], y, STABIAN_WEST_YAW);
  nat.box(0, 0, 0, 13.4, 6.8, .44, C.marble);
  nat.box(0, 0, .42, 12.0, 5.4, .12, C.water);

  // Three-sided Doric portico (space b) framing the palaestra on the east, south and north sides.
  const portH = 2.05;
  const porticoRuns: readonly { cols: [Point2, Point2, number]; roof: readonly Point2[]; wall?: readonly Point2[] }[] = [
    {
      cols: [[-39.8, 39.4], [-32.9, 50.6], 12],
      roof: [[-39.9, 39.2], [-38.7, 38.5], [-31.7, 49.9], [-32.9, 50.7]],
    },
    {
      cols: [[-41.2, 56.1], [-32.9, 50.8], 9],
      roof: [[-41.3, 56.2], [-40.6, 57.3], [-32.2, 52.0], [-32.9, 50.9]],
      wall: [[-40.7, 57.1], [-40.5, 57.4], [-34.0, 53.3], [-34.2, 53.0]],
    },
    {
      cols: [[-43.5, 41.3], [-39.9, 39.2], 5],
      roof: [[-43.6, 41.3], [-44.2, 40.3], [-40.5, 38.1], [-39.9, 39.1]],
    },
  ];
  for (const run of porticoRuns) {
    const [a, c, count] = run.cols;
    ancientColumnRow(m, a, c, count, y, portH, .13, "doric", C.limestone, C.marbleShade);
    prism(m, run.roof, y + portH, y + portH + .18, C.terracottaDark, C.terracotta);
    if (run.wall) prism(m, run.wall, y, y + portH, C.plaster, C.travertine);
  }

  // West swimming-wing halls (spaces e/f south, g north along Vicolo del Lupanare) & NW hip-bath range (n5/j/k).
  const westBoxes: readonly { centre: Point2; yaw: number; w: number; l: number; eave: number; wall: string }[] = [
    { centre: [-43.6, 55.6], yaw: STABIAN_WEST_YAW, w: 12.6, l: 7.4, eave: 2.35, wall: C.plaster },
    { centre: [-47.0, 45.65], yaw: STABIAN_WEST_YAW, w: 4.8, l: 6.2, eave: 2.3, wall: C.plaster },
    { centre: [-47.6, 38.4], yaw: STABIAN_BATH_YAW, w: 15.2, l: 5.4, eave: 2.25, wall: C.ochre },
  ];
  for (const wb of westBoxes) {
    const ring = framedRect(m, wb.centre, y, wb.yaw, wb.w, wb.l);
    drawBandWalls(m, ring, y, wb.eave, wb.wall);
    ridgeRoof(m, ring, y + wb.eave, .48, C.terracotta, wb.wall, C.terracottaDark);
  }

  // East vaulted men's and women's bath halls built directly from P-LOD room axes (-32.0 deg).
  for (const room of stabianRooms) {
    if (room.kind === "frigidarium") {
      const [fx, fz] = room.centre;
      if (!inFootprint([fx, fz], [outer])) continue;
      const r = room.width / (2 * M), domeBase = y + 2.75;
      lathe(m, fx, fz, [[r, y], [r, y + .55]], 16, C.tuff);
      lathe(m, fx, fz, [[r, y + .55], [r, domeBase]], 16, C.plaster);
      lathe(m, fx, fz, [
        [r * 1.04, domeBase], [r * .92, domeBase + .42], [r * .62, domeBase + .86],
        [r * .22, domeBase + 1.1], [r * .22, domeBase + 1.2],
      ], 16, C.terracottaDark);
      continue;
    }
    const ring = framedRect(m, room.centre, y, room.yaw, room.width, room.length);
    const eave = room.kind === "caldarium" ? 3.25 : room.kind === "tepidarium" ? 2.85 : 2.65;
    const wall = room.kind === "tepidarium" ? C.plaster : C.ochre;
    drawBandWalls(m, ring, y, eave, wall);
    ridgeRoof(m, ring, y + eave, .62, C.terracotta, wall, C.terracottaDark);
  }

  // Via Stabiana street facade vestibule (space 2a/2b) and Via dell'Abbondanza entrance piers (space a, VII.1.8).
  const piers: readonly { ring: readonly Point2[]; eave: number; wall: string }[] = [
    { ring: [[-24.7, 44.1], [-24.0, 43.6], [-22.4, 45.5], [-23.4, 46.4]], eave: 2.35, wall: C.tuffDark },
    { ring: [[-29.2, 39.4], [-28.25, 38.85], [-27.2, 40.35], [-28.15, 41.1]], eave: 2.35, wall: C.brick },
    { ring: [[-34.1, 53.9], [-33.6, 54.7], [-33.1, 54.4], [-33.6, 53.6]], eave: 2.25, wall: C.tuffDark },
    { ring: [[-32.7, 52.95], [-32.2, 53.7], [-31.95, 53.55], [-32.45, 52.8]], eave: 2.25, wall: C.tuffDark },
  ];
  for (const p of piers) {
    drawBandWalls(m, p.ring, y, p.eave, p.wall);
    ridgeRoof(m, p.ring, y + p.eave, .36, C.terracotta, p.wall, C.terracottaDark);
  }

  return y + 4.05;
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
