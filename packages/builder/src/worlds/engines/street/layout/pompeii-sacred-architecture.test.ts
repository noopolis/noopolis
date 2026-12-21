// Geometry, entrance, sightline, raising and masonry-attachment guards for Pompeii sanctuaries
// in both exterior (street) and cutaway (interior) modes. Every guard fails on the unfixed model.
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { citySolids, floorInWorld, isFramed, type MeshFace } from "../../../shared/layout/index.ts";
import type { PaintingQuad } from "./ancient-paintings-types.ts";
import { landmarkBaseY, landmarkFrame, type LandmarkFrame } from "./city-landmark-kit.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { resolvePompeiiPaintings } from "./pompeii-paintings-placements.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import { ISIS_YAW, isisPoint } from "./pompeii-landmark-isis-plan.ts";
import { ISIS_CELLA_BASE_M, ISIS_PLACEMENTS } from "./pompeii-landmark-isis-statues.ts";
import { ISIS_ROOM_DAYLIGHT } from "./pompeii-sacred-lighting.ts";
import { statueModels } from "./pompeii-statues.ts";

interface WallQuadCheck {
  id: string;
  heightOk: boolean;
  backedOk: boolean;
  quadTopM: number;
  wallTopM: number;
  distM: number;
}

function namedBuilding(map: ReturnType<typeof cityMap>, name: string): MapBuilding {
  const b = map.buildings.find((x) => !x.hidden && !x.outline && x.name === name);
  assert.ok(b, `map building ${name}`);
  return b;
}

function exteriorFaces(map: ReturnType<typeof cityMap>, b: MapBuilding): readonly MeshFace[] {
  const lm = mapLandmark(map, b);
  assert.ok(lm, `landmark builder for ${b.name}`);
  const solids = citySolids();
  lm.draw(solids, map, b);
  return solids.faces;
}

function cutawayFaces(scene: ReturnType<typeof cityMapScene>, name: string): readonly MeshFace[] {
  const hit = [...scene.buildings.values()].find((b) => b.name === name);
  assert.ok(hit && isFramed(hit), `framed cutaway building ${name}`);
  return floorInWorld(hit, 0).faces;
}

function faceBounds(pts: MeshFace["points"]): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    const x = p[0] ?? 0, y = p[1] ?? 0, z = p[2] ?? 0;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

/** Projects a world point into a landmark frame's local (u, v) in metres. */
function toFrameMetres(f: LandmarkFrame, x: number, z: number): readonly [number, number] {
  const dx = x - f.cx, dz = z - f.cz;
  return [(dx * f.u[0] + dz * f.u[1]) * M, (dx * f.v[0] + dz * f.v[1]) * M];
}

/** Checks whether a vertical masonry face backs `quad` behind its `-normal` face and covers its height. */
function checkQuadMasonryBacking(quad: PaintingQuad, faces: readonly MeshFace[], refY: number): WallQuadCheck {
  const [bl, br, tr, tl] = quad.corners;
  const cx = (bl[0] + br[0] + tr[0] + tl[0]) * 0.25;
  const cz = (bl[2] + br[2] + tr[2] + tl[2]) * 0.25;
  const qMinY = Math.min(bl[1], br[1], tr[1], tl[1]);
  const qMaxY = Math.max(bl[1], br[1], tr[1], tl[1]);
  const [nx, , nz] = quad.normal;
  const qLen = Math.hypot(br[0] - bl[0], br[2] - bl[2]) || 1;
  const tx = (br[0] - bl[0]) / qLen, tz = (br[2] - bl[2]) / qLen;

  let bestDistM = Infinity;
  let bestWallTopY = -Infinity;

  for (const face of faces) {
    const b = faceBounds(face.points);
    if (b.maxY - b.minY < 0.12) continue; // skip flat floor faces
    // Check overlap with quad's vertical span
    if (b.maxY < qMinY + 0.05 || b.minY > qMaxY - 0.05) continue;
    // Project face vertices onto quad's tangent & normal axes
    let tMin = Infinity, tMax = -Infinity, nMin = Infinity, nMax = -Infinity;
    for (const p of face.points) {
      const rx = (p[0] ?? 0) - cx, rz = (p[2] ?? 0) - cz;
      const tp = rx * tx + rz * tz;
      const np = rx * nx + rz * nz;
      if (tp < tMin) tMin = tp; if (tp > tMax) tMax = tp;
      if (np < nMin) nMin = np; if (np > nMax) nMax = np;
    }
    // Must overlap the quad's horizontal span near its midpoint
    if (tMax < -qLen * 0.15 || tMin > qLen * 0.15) continue;
    // Backing wall lies behind the quad (negative normal direction, within 0.65 m wall thickness)
    if (nMin > 0.08 / M || nMax < -0.75 / M) continue;
    // Distance from quad front to nearest point of backing face along -normal
    const distM = Math.max(0, Math.min(Math.abs(nMin), Math.abs(nMax))) * M;
    if (distM < bestDistM) bestDistM = distM;
    if (distM <= 0.35 && b.maxY > bestWallTopY) bestWallTopY = b.maxY;
  }

  return {
    id: quad.recordId,
    backedOk: bestDistM <= 0.35,
    heightOk: bestWallTopY >= qMaxY - 0.03,
    quadTopM: (qMaxY - refY) * M,
    wallTopM: Number.isFinite(bestWallTopY) ? (bestWallTopY - refY) * M : -999,
    distM: bestDistM,
  };
}

/** Returns faces that intersect a horizontal probe box in landmark-local metres (u, v) and world-relative height yM. */
function facesInLocalBox(
  faces: readonly MeshFace[],
  f: LandmarkFrame,
  baseY: number,
  uRange: readonly [number, number],
  vRange: readonly [number, number],
  yMRange: readonly [number, number],
): MeshFace[] {
  return faces.filter((face) => {
    const b = faceBounds(face.points);
    const fy0 = (b.minY - baseY) * M, fy1 = (b.maxY - baseY) * M;
    if (fy1 <= yMRange[0] || fy0 >= yMRange[1]) return false;
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (const p of face.points) {
      const [u, v] = toFrameMetres(f, p[0] ?? 0, p[2] ?? 0);
      if (u < uMin) uMin = u; if (u > uMax) uMax = u;
      if (v < vMin) vMin = v; if (v > vMax) vMax = v;
    }
    return uMax > uRange[0] && uMin < uRange[1] && vMax > vRange[0] && vMin < vRange[1];
  });
}

describe("Pompeii sacred architecture: pilot Temple of Jupiter (Capitolium, VII.8.1)", () => {
  const map = cityMap("pompeii");
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const jup = namedBuilding(map, "Temple of Jupiter");
  const f = landmarkFrame(jup.rings[0]!);
  const baseY = landmarkBaseY(map, jup);
  const south = f.u[1] >= 0 ? 1 : -1;
  const lenM = f.halfU * 1.96 * M;
  const widM = f.halfV * 1.96 * M;
  const podiumM = 1.28 * M;
  const cellaU = lenM * 0.50;
  const cellaC = -south * lenM * 0.19;
  const frontWallU = cellaC + south * cellaU * 0.48;
  const quads = resolvePompeiiPaintings(map).quads.filter((q) => q.buildingIndex === jup.index && q.layer >= 0);
  const wallQuads = quads.filter((q) => Math.abs(q.normal[1]) < 0.2);
  const floorQuads = quads.filter((q) => Math.abs(q.normal[1]) > 0.9);
  const ext = exteriorFaces(map, jup);
  const cut = cutawayFaces(scene, "Temple of Jupiter");

  it("places no freestanding painted divider across the Jupiter cella front opening", () => {
    const blockingFront = wallQuads.filter((q) => {
      const [u0, v0] = toFrameMetres(f, q.corners[0][0], q.corners[0][2]);
      const [u1, v1] = toFrameMetres(f, q.corners[1][0], q.corners[1][2]);
      const nearFront = Math.abs((u0 + u1) * 0.5 - frontWallU) < 1.5;
      const crossesCenter = Math.min(v0, v1) < 1.2 && Math.max(v0, v1) > -1.2;
      return nearFront && crossesCenter;
    });
    expect(blockingFront.map((q) => q.recordId), "Jupiter front quad crossing doorway opening").toHaveLength(0);
  });

  it("places no painted opus-sectile floor quad on the Jupiter pronaos", () => {
    expect(floorQuads.map((q) => q.recordId), "Jupiter pronaos floor quad belongs inside the cella interior").toHaveLength(0);
  });

  it("attaches every Jupiter wall painting quad flush to masonry in both exterior and cutaway without overhang", () => {
    expect(wallQuads.length, "Jupiter retains interior Second Style cella frescoes").toBeGreaterThanOrEqual(2);
    for (const q of wallQuads) {
      const extChk = checkQuadMasonryBacking(q, ext, baseY);
      expect(extChk.backedOk, `${q.recordId} exterior backing dist=${extChk.distM.toFixed(2)}m`).toBe(true);
      expect(extChk.heightOk, `${q.recordId} exterior top ${extChk.quadTopM.toFixed(2)}m > wall ${extChk.wallTopM.toFixed(2)}m`).toBe(true);

      const cutChk = checkQuadMasonryBacking(q, cut, baseY);
      expect(cutChk.backedOk, `${q.recordId} cutaway backing dist=${cutChk.distM.toFixed(2)}m`).toBe(true);
      expect(cutChk.heightOk, `${q.recordId} cutaway top ${cutChk.quadTopM.toFixed(2)}m > wall ${cutChk.wallTopM.toFixed(2)}m`).toBe(true);
    }
  });

  it("opens a monumental doorway in the Jupiter exterior cella with flanking piers and clear axial sightline", () => {
    const centerBlocking = facesInLocalBox(
      ext, f, baseY,
      [frontWallU - 0.6, frontWallU + 0.6],
      [-1.0, 1.0],
      [podiumM + 0.3, podiumM + 2.4],
    );
    expect(centerBlocking, "exterior cella front must not be a solid closed box across the doorway").toHaveLength(0);

    for (const side of [-1, 1] as const) {
      const pier = facesInLocalBox(
        ext, f, baseY,
        [frontWallU - 0.6, frontWallU + 0.6],
        side < 0 ? [-widM * 0.39, -widM * 0.22] : [widM * 0.22, widM * 0.39],
        [podiumM + 0.3, podiumM + 2.4],
      );
      expect(pier.length, `exterior Jupiter cella front pier on side ${side}`).toBeGreaterThan(0);
    }
  });

  it("frames the Jupiter cutaway cella doorway with flanking masonry piers and an unobstructed axial sightline", () => {
    for (const side of [-1, 1] as const) {
      const pier = facesInLocalBox(
        cut, f, baseY,
        [frontWallU - 0.6, frontWallU + 0.6],
        side < 0 ? [-widM * 0.30, -widM * 0.18] : [widM * 0.18, widM * 0.30],
        [podiumM + 0.2, podiumM + 1.1],
      );
      expect(pier.length, `cutaway Jupiter cella front pier on side ${side}`).toBeGreaterThan(0);
    }
    const centerBlocking = facesInLocalBox(
      cut, f, baseY,
      [frontWallU - 0.6, frontWallU + 0.6],
      [-1.0, 1.0],
      [podiumM + 0.25, podiumM + 1.1],
    );
    expect(centerBlocking, "cutaway Jupiter cella doorway center must stay open").toHaveLength(0);
  });
});

describe("Pompeii sacred architecture: Temple of Apollo (VII.7.32)", () => {
  const map = cityMap("pompeii");
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const apollo = namedBuilding(map, "Temple of Apollo");
  const f = landmarkFrame(apollo.rings[0]!);
  const baseY = landmarkBaseY(map, apollo) + 0.14;
  const south = f.u[1] >= 0 ? 1 : -1;
  const { cu, cv, len, wid } = inscribedRect(f, apollo.rings[0]!, 0.12);
  const tLen = Math.min(len * 0.44, 9.6), tWid = Math.min(wid * 0.44, 6.4);
  const podH = 1.05;
  const cellaC = (cu - south * len * 0.09) * M;
  const cellaL = tLen * 0.52 * M;
  const cellaW = tWid * 0.62 * M;
  const frontWallU = cellaC + south * cellaL * 0.48;
  const frontColU = (cu - south * len * 0.05 + south * tLen * 0.44) * M;
  const quads = resolvePompeiiPaintings(map).quads.filter((q) => q.buildingIndex === apollo.index && q.layer >= 0);
  const wallQuads = quads.filter((q) => Math.abs(q.normal[1]) < 0.2);
  const ext = exteriorFaces(map, apollo);
  const cut = cutawayFaces(scene, "Temple of Apollo");

  it("attaches every Apollo portico wall painting quad flush to masonry in both exterior and cutaway without overhang", () => {
    expect(wallQuads.length, "Apollo retains Fourth Style portico frescoes").toBeGreaterThanOrEqual(2);
    for (const q of wallQuads) {
      const extChk = checkQuadMasonryBacking(q, ext, baseY);
      expect(extChk.backedOk, `${q.recordId} exterior backing dist=${extChk.distM.toFixed(2)}m`).toBe(true);
      expect(extChk.heightOk, `${q.recordId} exterior top ${extChk.quadTopM.toFixed(2)}m > wall ${extChk.wallTopM.toFixed(2)}m`).toBe(true);

      const cutChk = checkQuadMasonryBacking(q, cut, baseY);
      expect(cutChk.backedOk, `${q.recordId} cutaway backing dist=${cutChk.distM.toFixed(2)}m`).toBe(true);
      expect(cutChk.heightOk, `${q.recordId} cutaway top ${cutChk.quadTopM.toFixed(2)}m > wall ${cutChk.wallTopM.toFixed(2)}m`).toBe(true);
    }
  });

  it("keeps the Apollo exterior hexastyle front axis open (no center column) and opens a cella doorway", () => {
    const centerColumn = facesInLocalBox(
      ext, f, baseY,
      [frontColU - 0.4, frontColU + 0.4],
      [cv * M - 0.35, cv * M + 0.35],
      [podH * M + 0.3, podH * M + 2.2],
    );
    expect(centerColumn, "exterior Apollo front colonnade must be hexastyle (6 columns), leaving axis clear").toHaveLength(0);

    const centerDoorBlock = facesInLocalBox(
      ext, f, baseY,
      [frontWallU - 0.4, frontWallU + 0.4],
      [cv * M - 0.7, cv * M + 0.7],
      [podH * M + 0.25, podH * M + 1.8],
    );
    expect(centerDoorBlock, "exterior Apollo cella must not be a solid closed box across its doorway").toHaveLength(0);

    for (const side of [-1, 1] as const) {
      const pier = facesInLocalBox(
        ext, f, baseY,
        [frontWallU - 0.45, frontWallU + 0.45],
        side < 0 ? [cv * M - cellaW * 0.48, cv * M - cellaW * 0.22] : [cv * M + cellaW * 0.22, cv * M + cellaW * 0.48],
        [podH * M + 0.25, podH * M + 1.8],
      );
      expect(pier.length, `exterior Apollo cella doorway pier on side ${side}`).toBeGreaterThan(0);
    }
  });

  it("draws south frontal podium stairs on the Apollo exterior temple", () => {
    const stairStartU = (cu - south * len * 0.05 + south * (tLen * 0.5 + 0.1)) * M;
    const stairEndU = (cu - south * len * 0.05 + south * (tLen * 0.5 + 0.8)) * M;
    const stairs = facesInLocalBox(
      ext, f, baseY,
      [Math.min(stairStartU, stairEndU), Math.max(stairStartU, stairEndU)],
      [cv * M - 1.5, cv * M + 1.5],
      [podH * M * 0.65, podH * M * 0.98],
    );
    expect(stairs.length, "exterior Apollo podium must have upper frontal steps").toBeGreaterThan(0);
  });
});

describe("Pompeii sacred architecture: Temple of Isis (VIII.7.28)", () => {
  const map = cityMap("pompeii");
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const isis = namedBuilding(map, "Temple of Isis");
  const baseY = landmarkBaseY(map, isis) + 0.08;
  const quads = resolvePompeiiPaintings(map).quads.filter((q) => q.buildingIndex === isis.index && q.layer >= 0);
  const wallQuads = quads.filter((q) => Math.abs(q.normal[1]) < 0.2);
  const ext = exteriorFaces(map, isis);
  const cut = cutawayFaces(scene, "Temple of Isis");

  it("attaches every Isis portico, Ekklesiasterion and Sacrarium wall painting flush to masonry in both exterior and cutaway", () => {
    expect(wallQuads.length, "Isis retains portico and room frescoes").toBeGreaterThanOrEqual(8);
    for (const q of wallQuads) {
      const extChk = checkQuadMasonryBacking(q, ext, baseY);
      expect(extChk.backedOk, `${q.recordId} exterior backing dist=${extChk.distM.toFixed(2)}m`).toBe(true);
      expect(extChk.heightOk, `${q.recordId} exterior top ${extChk.quadTopM.toFixed(2)}m > wall ${extChk.wallTopM.toFixed(2)}m`).toBe(true);

      const cutChk = checkQuadMasonryBacking(q, cut, baseY);
      expect(cutChk.backedOk, `${q.recordId} cutaway backing dist=${cutChk.distM.toFixed(2)}m`).toBe(true);
      expect(cutChk.heightOk, `${q.recordId} cutaway top ${cutChk.quadTopM.toFixed(2)}m > wall ${cutChk.wallTopM.toFixed(2)}m`).toBe(true);
    }
  });

  it("keeps the Isis cella doorway open with an unobstructed axial sightline to the rear cult base", () => {
    const [cx, cz] = isisPoint(0, 0);
    const uVec: [number, number] = [Math.cos(ISIS_YAW), Math.sin(ISIS_YAW)];
    const vVec: [number, number] = [-Math.sin(ISIS_YAW), Math.cos(ISIS_YAW)];
    const isisFrame: LandmarkFrame = {
      cx, cz, yaw: ISIS_YAW, u: uVec, v: vVec, halfU: 20 / M, halfV: 12 / M,
      at: (su, sv) => [cx + uVec[0] * su + vVec[0] * sv, cz + uVec[1] * su + vVec[1] * sv],
    };
    const isisHit = [...scene.buildings.values()].find((b) => b.name === "Temple of Isis");
    assert.ok(isisHit && isFramed(isisHit));
    const cutBaseY = floorInWorld(isisHit, 0).base + 0.14;
    for (const [label, faces, refY] of [["exterior", ext, baseY], ["cutaway", cut, cutBaseY]] as const) {
      const blocked = facesInLocalBox(faces, isisFrame, refY, [-2.5, -1.9], [-0.8, 0.8], [2.35, 3.1]);
      expect(blocked, `Isis ${label} cella doorway must remain open`).toHaveLength(0);
    }
  });

  it("fits the Isis cella cult statue under the cella eave and lights both Isis and Jupiter with daylight shade and evening lamps", () => {
    const cultModel = statueModels["isis-cella-isis-reconstructed"]!;
    const cultPlace = ISIS_PLACEMENTS.find((p) => p.id === "isis-cella-isis-reconstructed")!;
    const crownAboveCellaFloorM = ISIS_CELLA_BASE_M + (cultPlace.baseM ?? 0.35) + cultModel.heightM;
    expect(crownAboveCellaFloorM, "Isis cella cult statue crown must stay below the 3.55 m cella eave").toBeLessThan(3.55);
    expect(Math.abs(cultPlace.v), "Isis cella pedestal sits inside the 2.20 m doorway sightline band").toBeLessThan(1.10);
    expect(ISIS_ROOM_DAYLIGHT["space-12"]!).toBeGreaterThan(ISIS_ROOM_DAYLIGHT["space-1"]!);
    expect(ISIS_ROOM_DAYLIGHT["space-1"]!).toBeGreaterThan(ISIS_ROOM_DAYLIGHT["space-3"]!);
    expect(cut.some((f) => f.paint.emissive), "Temple of Isis cutaway emits localized evening lamp light").toBe(true);
    const jupCut = cutawayFaces(scene, "Temple of Jupiter");
    expect(jupCut.some((f) => f.paint.emissive), "Temple of Jupiter cutaway emits localized evening brazier and lamp light").toBe(true);
  });
});
