// Regression guard for toga sash clearance over the GLB robot torso (defect 7c).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { readGlb } from "./body-glb.ts";
import { cityMesh } from "./city-mesh.ts";
import { drawGarment } from "./robot-garments.ts";
import { machineBody } from "./robot-model.ts";

test("toga sash clears the GLB robot torso on both chest and back across all chassis trims", () => {
  const glbPath = path.resolve(import.meta.dirname, "bodies/robot.glb");
  const parsed = readGlb(new Uint8Array(readFileSync(glbPath)));
  for (const [kind, trim] of [["scout", 0.84], ["standard", 1], ["armoured", 1.13]] as const) {
    const body = cityMesh();
    machineBody(body, parsed, kind, "standing");
    let bodyMinX = Infinity, bodyMaxX = -Infinity;
    for (const f of body.faces) {
      for (const [x, y, z] of f.points) {
        if (y! >= 0.44 && y! <= 0.76 && Math.abs(z!) <= 0.22 * trim) {
          if (x! < bodyMinX) bodyMinX = x!;
          if (x! > bodyMaxX) bodyMaxX = x!;
        }
      }
    }
    const cloth = cityMesh();
    drawGarment(cloth, "toga", "standing", trim);
    let sashFront = -Infinity, sashBack = Infinity;
    for (const f of cloth.faces) {
      for (const [x, y, z] of f.points) {
        if (y! >= 0.44 && y! <= 0.76 && Math.abs(z!) <= 0.16 * trim) {
          if (x! > sashFront) sashFront = x!;
          if (x! < sashBack) sashBack = x!;
        }
      }
    }
    assert.ok(sashFront >= bodyMaxX + 0.015, `${kind} front toga (${sashFront.toFixed(3)}) clears chassis (${bodyMaxX.toFixed(3)})`);
    assert.ok(sashBack <= bodyMinX - 0.015, `${kind} back toga (${sashBack.toFixed(3)}) clears chassis (${bodyMinX.toFixed(3)})`);
  }
});
