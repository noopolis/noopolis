// Regression guard for toga tunic and sash clearance over the GLB robot torso (defect 7c).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { readGlb } from "./body-glb.ts";
import { cityMesh } from "./city-mesh.ts";
import { drawGarment } from "./robot-garments.ts";
import { machineBody } from "./robot-model.ts";

// 2D convex hull of tunic vertices at a given torso band (excludes detached sleeve rings at |z| > 0.235 * trim).
function tunicHull(faces: readonly { points: readonly (readonly number[])[] }[], y: number, trim: number): [number, number][] {
  const pts: [number, number][] = [];
  for (const f of faces) {
    for (const p of f.points) {
      if (Math.abs((p[1] ?? 0) - y) > 0.065 || Math.abs(p[2] ?? 0) > 0.235 * trim) continue;
      pts.push([p[0] ?? 0, p[2] ?? 0]);
    }
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [], upper: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function insideConvex(px: number, pz: number, poly: readonly [number, number][]): boolean {
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i]!, [bx, bz] = poly[(i + 1) % poly.length]!;
    if ((bx - ax) * (pz - az) - (bz - az) * (px - ax) < -1e-4) return false;
  }
  return true;
}

test("toga tunic and sash clear the GLB robot torso including corners across all chassis trims", () => {
  const glbPath = path.resolve(import.meta.dirname, "bodies/robot.glb");
  const parsed = readGlb(new Uint8Array(readFileSync(glbPath)));
  for (const [kind, trim] of [["scout", 0.84], ["standard", 1], ["armoured", 1.13]] as const) {
    const body = cityMesh();
    machineBody(body, parsed, kind, "standing");
    const cloth = cityMesh();
    drawGarment(cloth, "toga", "standing", trim);
    let bodyMinX = Infinity, bodyMaxX = -Infinity, protruding = 0;
    const hullCache = new Map<number, [number, number][]>();
    for (const f of body.faces) {
      for (const [x = 0, y = 0, z = 0] of f.points) {
        if (y >= 0.44 && y <= 0.76 && Math.abs(z) <= 0.22 * trim) {
          if (x < bodyMinX) bodyMinX = x;
          if (x > bodyMaxX) bodyMaxX = x;
        }
        if (y >= 0.46 && y <= 0.72 && Math.abs(z) <= 0.20 * trim) {
          const band = Math.round(y * 20) / 20;
          let poly = hullCache.get(band);
          if (!poly) { poly = tunicHull(cloth.faces, band, trim); hullCache.set(band, poly); }
          if (poly.length >= 6 && !insideConvex(x, z, poly)) protruding++;
        }
      }
    }
    let sashFront = -Infinity, sashBack = Infinity;
    for (const f of cloth.faces) {
      for (const [x = 0, y = 0, z = 0] of f.points) {
        if (y >= 0.44 && y <= 0.76 && Math.abs(z) <= 0.16 * trim) {
          if (x > sashFront) sashFront = x;
          if (x < sashBack) sashBack = x;
        }
      }
    }
    assert.equal(protruding, 0, `${kind} torso corners must not poke outside toga tunic (${protruding} vertices)`);
    assert.ok(sashFront >= bodyMaxX + 0.015, `${kind} front toga (${sashFront.toFixed(3)}) clears chassis (${bodyMaxX.toFixed(3)})`);
    assert.ok(sashBack <= bodyMinX - 0.015, `${kind} back toga (${sashBack.toFixed(3)}) clears chassis (${bodyMinX.toFixed(3)})`);
  }
});
