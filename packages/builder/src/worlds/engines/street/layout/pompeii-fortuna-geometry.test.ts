// Regression guards for Temple of Fortuna Augusta and Forum Holitorium geometry (defects 4a, 4b, 4c):
// no spurious modern doors on Pompeii landmarks, and zero coplanar overlapping faces on the podium, stairs and altar.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, type Point } from "../../../shared/layout/index.ts";
import { pompeiiSociety } from "../../../../simulation/cities/pompeii-society.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { fortuna } from "./pompeii-landmark-courts.ts";

type Vec2 = readonly [number, number];

function polygonArea(poly: readonly Vec2[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function clipConvex(subject: readonly Vec2[], clip: readonly Vec2[]): Vec2[] {
  let out: Vec2[] = [...subject];
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!, b = clip[(i + 1) % clip.length]!;
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const inside = (p: Vec2): boolean => ex * (p[1] - a[1]) - ey * (p[0] - a[0]) >= -1e-7;
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const s = input[(j + input.length - 1) % input.length]!, e = input[j]!;
      const si = inside(s), ei = inside(e);
      const intersect = (): Vec2 => {
        const dx = e[0] - s[0], dy = e[1] - s[1];
        const denom = ex * dy - ey * dx;
        if (Math.abs(denom) < 1e-12) return s;
        const t = ((a[0] - s[0]) * ey - (a[1] - s[1]) * ex) / -denom;
        return [s[0] + t * dx, s[1] + t * dy];
      };
      if (ei) {
        if (!si) out.push(intersect());
        out.push(e);
      } else if (si) {
        out.push(intersect());
      }
    }
  }
  return out;
}

interface FacePlane {
  nx: number;
  ny: number;
  nz: number;
  d: number;
  maxY: number;
  poly: Vec2[];
}

function facePlane(pts: readonly Point[]): FacePlane | null {
  if (pts.length < 3) return null;
  const a = pts[0]!, b = pts[1]!, c = pts[2]!;
  const ux = b[0]! - a[0]!, uy = b[1]! - a[1]!, uz = b[2]! - a[2]!;
  const vx = c[0]! - a[0]!, vy = c[1]! - a[1]!, vz = c[2]! - a[2]!;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return null;
  nx /= len; ny /= len; nz /= len;
  if (nx < -1e-5 || (Math.abs(nx) <= 1e-5 && (ny < -1e-5 || (Math.abs(ny) <= 1e-5 && nz < 0)))) {
    nx = -nx; ny = -ny; nz = -nz;
  }
  const d = nx * a[0]! + ny * a[1]! + nz * a[2]!;
  const rx = Math.abs(ny) < 0.9 ? 0 : 1, ry = Math.abs(ny) < 0.9 ? 1 : 0, rz = 0;
  let t1x = ny * rz - nz * ry, t1y = nz * rx - nx * rz, t1z = nx * ry - ny * rx;
  const l1 = Math.hypot(t1x, t1y, t1z);
  t1x /= l1; t1y /= l1; t1z /= l1;
  const t2x = ny * t1z - nz * t1y, t2y = nz * t1x - nx * t1z, t2z = nx * t1y - ny * t1x;
  const projected: Vec2[] = pts.map((p) => [p[0]! * t1x + p[1]! * t1y + p[2]! * t1z, p[0]! * t2x + p[1]! * t2y + p[2]! * t2z]);
  const poly = polygonArea(projected) < 0 ? [...projected].reverse() : projected;
  const maxY = Math.max(...pts.map((p) => p[1]!));
  return { nx, ny, nz, d, maxY, poly };
}

test("Pompeii landmarks such as Fortuna Augusta and Forum Holitorium emit no modern drawDoor slab", () => {
  const scene = cityMapScene(pompeiiSociety(), false);
  for (const id of ["vii-4-1-fortuna-augusta", "vii-7-29-forum-holitorium"]) {
    const owner = scene.mesh.owners.get(id);
    assert.ok(owner && owner.faces.length > 50, id + " landmark faces present");
    const doorGreen = owner.faces.filter((f) => f.paint.css === "rgb(42,58,48)");
    assert.equal(doorGreen.length, 0, id + " must not emit a modern dark-green door slab");
  }
});

test("Temple of Fortuna Augusta podium, split stairs, altar and cella have zero coplanar overlapping faces", () => {
  const map = cityMap("pompeii");
  const building = map.buildings.find((b) => b.name === "Temple of Fortuna Augusta");
  assert.ok(building, "Fortuna Augusta building found");
  const m = citySolids();
  fortuna(m, map, building);
  // Check all podium, stair, altar and cella faces (below the entablature/pediment).
  const eaveCutoff = building.base + 0.3 + 0.11 + (2.68 + 6.9) / 2.4 - 0.05;
  const planes = m.faces.map((f) => facePlane(f.points)).filter((p): p is FacePlane => !!p && p.maxY < eaveCutoff);
  let overlaps = 0;
  for (let i = 0; i < planes.length; i++) {
    const a = planes[i]!;
    for (let j = i + 1; j < planes.length; j++) {
      const b = planes[j]!;
      if (Math.abs(a.nx - b.nx) > 1e-3 || Math.abs(a.ny - b.ny) > 1e-3 || Math.abs(a.nz - b.nz) > 1e-3) continue;
      if (Math.abs(a.d - b.d) > 2e-3) continue;
      const inter = clipConvex(a.poly, b.poly);
      if (Math.abs(polygonArea(inter)) > 1e-4) overlaps++;
    }
  }
  assert.equal(overlaps, 0, "no coplanar z-fighting faces on podium, stairs, altar or cella");
});
