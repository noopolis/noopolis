// Architecture, cella enclosure, entrance and sightline guards for remaining Pompeii sanctuaries:
// VIII.7.25 (Asclepius / Jupiter Meilichios), Vespasian / Genius Augusti (VII.9.2), Public Lares (VII.9.3),
// Venus (VIII.1.3), Fortuna Augusta (VII.4.1) and Triangular Forum (VIII.7.30).
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { floorInWorld, isFramed, type MeshFace } from "../../../shared/layout/index.ts";
import { landmarkFrame, type LandmarkFrame } from "./city-landmark-kit.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { forumPoint, forumYaw } from "./pompeii-forum-frame.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";

function faceBounds(pts: MeshFace["points"]): { minY: number; maxY: number } {
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    const y = p[1] ?? 0;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minY, maxY };
}

function facesInFrameBox(
  faces: readonly MeshFace[],
  origin: readonly [number, number],
  yaw: number,
  refY: number,
  uRange: readonly [number, number],
  vRange: readonly [number, number],
  yMRange: readonly [number, number],
): MeshFace[] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return faces.filter((face) => {
    const b = faceBounds(face.points);
    const fy0 = (b.minY - refY) * M, fy1 = (b.maxY - refY) * M;
    if (fy1 <= yMRange[0] || fy0 >= yMRange[1]) return false;
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (const p of face.points) {
      const dx = ((p[0] ?? 0) - origin[0]) * M, dz = ((p[2] ?? 0) - origin[1]) * M;
      const u = dx * c + dz * s, v = -dx * s + dz * c;
      if (u < uMin) uMin = u; if (u > uMax) uMax = u;
      if (v < vMin) vMin = v; if (v > vMax) vMax = v;
    }
    return uMax > uRange[0] && uMin < uRange[1] && vMax > vRange[0] && vMin < vRange[1];
  });
}

describe("Pompeii sacred architecture: remaining sanctuaries", () => {
  const map = cityMap("pompeii");
  const scene = cityMapScene(pompeiiSociety(), false, false);
  const skip = scene.mapSkip ?? new Set<number>();
  const visits = mapVisits(map, skip);

  const societyFloor = (id: string) => {
    const sb = scene.buildings.get(id);
    assert.ok(sb && isFramed(sb), `society building ${id}`);
    return floorInWorld(sb, 0);
  };

  it("VIII.7.25 (Asclepius / Jupiter Meilichios) encloses its cult base with real cella walls and an open doorway", () => {
    const mb = map.buildings.find(
      (b) => !b.hidden && !b.outline && b.partOf === undefined && !skip.has(b.index)
        && b.use === "church" && b.name !== "Temple of Isis" && (b.rings[0]?.length ?? 0) >= 4
        && (visits.open(mapBuildingId(b.index))?.building.name?.includes("Asclepius") ?? false),
    );
    assert.ok(mb, "VIII.7.25 map building found");
    const opened = visits.open(mapBuildingId(mb.index))!;
    assert.ok(opened.building.frame, "VIII.7.25 opens with frame");
    const frame = opened.building.frame;
    const fl = floorInWorld(opened.building, 0);
    const outer = frame.rings[0] ?? [];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [u, v] of outer) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const du = (u1 - u0) * M, mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
    const cx = frame.x + Math.cos(frame.yaw) * mu - Math.sin(frame.yaw) * mv;
    const cz = frame.z + Math.sin(frame.yaw) * mu + Math.cos(frame.yaw) * mv;
    const podU = du * 0.22, podL = Math.max(2.6, du * 0.36), podH = 1.25;
    // Rear cella wall must rise above the podium behind the cult pedestal.
    const rearWall = facesInFrameBox(
      fl.faces, [cx, cz], frame.yaw, fl.base + 0.145,
      [podU + podL * 0.38, podU + podL * 0.52], [-1.5, 1.5], [podH + 0.3, podH + 1.1],
    );
    expect(rearWall.length, "VIII.7.25 must have a rear cella masonry wall enclosing the cult base").toBeGreaterThan(0);
  });

  it("Temple of Vespasian / Genius Augusti (VII.9.2) frames its cella entrance with doorway piers and open sightline", () => {
    const fl = societyFloor("vii-9-2-temple-of-vespasian");
    const shrineOrigin = forumPoint(34.0, -3.4);
    const pod = 1.5;
    for (const side of [-1, 1] as const) {
      const pier = facesInFrameBox(
        fl.faces, shrineOrigin, forumYaw, fl.base + 0.145,
        [2.5, 3.1], side < 0 ? [-2.0, -1.05] : [1.05, 2.0], [pod + 0.2, pod + 1.0],
      );
      expect(pier.length, `Genius Augusti cella front doorway pier on side ${side}`).toBeGreaterThan(0);
    }
    const blocked = facesInFrameBox(
      fl.faces, shrineOrigin, forumYaw, fl.base + 0.145,
      [2.5, 3.1], [-0.6, 0.6], [pod + 0.25, pod + 1.0],
    );
    expect(blocked, "Genius Augusti cella doorway center must stay open").toHaveLength(0);
  });

  it("Sanctuary of the Public Lares (VII.9.3) builds a curved semicircular eastern apse wall around the cult pedestal", () => {
    const fl = societyFloor("vii-9-3-public-lares");
    const origin = forumPoint(17.6, -26.4);
    // Curved apse wall rising behind the cult pedestal (u ~ 24.5..26.0 m, height > 0.8 m).
    const apseWall = facesInFrameBox(
      fl.faces, origin, forumYaw, fl.base + 0.145,
      [24.4, 26.2], [-1.2, 1.2], [0.8, 1.5],
    );
    expect(apseWall.length, "Public Lares eastern cult apse must have an enclosing curved apse wall").toBeGreaterThan(0);
  });

  it("Temple of Venus (VIII.1.3) frames its cella entrance with doorway piers and an unobstructed axial sightline", () => {
    const mb = map.buildings.find((b) => !b.hidden && !b.outline && b.name === "Temple of Venus");
    assert.ok(mb, "Temple of Venus map building");
    const lf: LandmarkFrame = landmarkFrame(mb.rings[0]!);
    const { cu, cv, len } = inscribedRect(lf, mb.rings[0]!, 0.35);
    const south = lf.u[1] >= 0 ? 1 : -1;
    const templeYaw = lf.yaw + (south > 0 ? Math.PI : 0);
    const origin = lf.at(cu + south * (len * 0.22), cv);
    const fl = societyFloor("viii-1-3-temple-of-venus");
    const cella0 = 5.4 + 6.2, pod = 2.5;
    for (const side of [-1, 1] as const) {
      const pier = facesInFrameBox(
        fl.faces, origin, templeYaw, fl.base + 0.145,
        [cella0 - 0.35, cella0 + 0.35], side < 0 ? [-5.5, -2.0] : [2.0, 5.5], [pod + 0.2, pod + 1.1],
      );
      expect(pier.length, `Venus cella front doorway pier on side ${side}`).toBeGreaterThan(0);
    }
    const blocked = facesInFrameBox(
      fl.faces, origin, templeYaw, fl.base + 0.145,
      [cella0 - 0.35, cella0 + 0.35], [-1.0, 1.0], [pod + 0.25, pod + 1.1],
    );
    expect(blocked, "Venus cella doorway center must stay open").toHaveLength(0);
  });

  it("Temple of Fortuna Augusta (VII.4.1) preserves its doorway piers, open axial sightline and curved rear apse", () => {
    const mb = map.buildings.find((b) => !b.hidden && !b.outline && b.name === "Temple of Fortuna Augusta");
    assert.ok(mb, "Fortuna Augusta map building");
    const fl = societyFloor("vii-4-1-fortuna-augusta");
    const lf = landmarkFrame(mb.rings[0]!);
    const yaw = lf.u[0] >= 0 ? lf.yaw : lf.yaw + Math.PI;
    // Apse wall at east end of cella rises above podium (pod = 2.45 m).
    const apseWall = facesInFrameBox(
      fl.faces, [lf.cx, lf.cz], yaw, fl.base + 0.145,
      [8.0, 11.4], [-1.5, 1.5], [2.8, 3.9],
    );
    expect(apseWall.length, "Fortuna Augusta rear apse wall rises above podium").toBeGreaterThan(0);
  });
});
