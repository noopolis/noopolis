// Guards Doral entrance placement contract, Meshopt+KTX2 manifest budgets (<12 MB first view,
// <60 MB total), and exact clip-space parity between syncPbrCamera and AxisCamera.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Camera, Vector3 } from "three";
import { describe, test } from "vitest";
import { eyeCamera, sceneCamera } from "../layout/index.ts";
import { AxisCamera } from "./axis-camera.ts";
import { syncPbrCamera } from "./doral-entrance-lighting.ts";
import { DORAL_CONTACT_SHADOWS, DORAL_PLACEMENTS } from "./doral-entrance-placements.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const doralSceneDir = path.resolve(here, "../../../../public/doral-scene");
const manifestPath = path.join(doralSceneDir, "manifest.json");

describe("Doral entrance scene contract", () => {
  test("manifest stays under 12 MB first view and 60 MB total and covers all placements", () => {
    assert.ok(existsSync(manifestPath), "missing public/doral-scene/manifest.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      firstViewBytes: number;
      totalBytes: number;
      parts: Record<string, { lods: Record<string, { file: string; bytes: number }> }>;
    };
    assert.ok(manifest.firstViewBytes > 0 && manifest.firstViewBytes < 12 * 1024 * 1024,
      `firstViewBytes ${(manifest.firstViewBytes / 1048576).toFixed(2)} MB exceeds 12 MB`);
    assert.ok(manifest.totalBytes > 0 && manifest.totalBytes < 60 * 1024 * 1024,
      `totalBytes ${(manifest.totalBytes / 1048576).toFixed(2)} MB exceeds 60 MB`);

    for (const p of DORAL_PLACEMENTS) {
      const entry = manifest.parts[p.part];
      assert.ok(entry, `placement ${p.key} references missing manifest part ${p.part}`);
      const lods = Object.values(entry.lods);
      assert.ok(lods.length >= 1, `part ${p.part} has no LODs`);
      for (const lod of lods) {
        const glbPath = path.join(doralSceneDir, lod.file);
        assert.ok(existsSync(glbPath), `missing packed GLB ${lod.file}`);
      }
    }
    assert.ok(DORAL_CONTACT_SHADOWS.length >= 15, "expected grounded contact shadows under vehicles, fountain, canopy, and hedges");
  });

  test("packed GLBs use Meshopt geometry and KTX2 textures when textured", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      parts: Record<string, { lods: Record<string, { file: string }> }>;
    };
    for (const [partId, entry] of Object.entries(manifest.parts)) {
      const sample = entry.lods["near"] ?? entry.lods["mid"] ?? entry.lods["far"];
      assert.ok(sample, `no LOD for ${partId}`);
      const buf = readFileSync(path.join(doralSceneDir, sample.file));
      const doc = JSON.parse(buf.toString("utf8", 20, 20 + buf.readUInt32LE(12))) as {
        extensionsUsed?: string[];
        images?: { mimeType: string }[];
      };
      const exts = doc.extensionsUsed ?? [];
      assert.ok(exts.includes("EXT_meshopt_compression"), `${sample.file} missing EXT_meshopt_compression`);
      if ((doc.images?.length ?? 0) > 0) {
        assert.ok(exts.includes("KHR_texture_basisu"), `${sample.file} missing KHR_texture_basisu`);
        for (const img of doc.images!) assert.equal(img.mimeType, "image/ktx2", `${sample.file} non-KTX2 image`);
      }
    }
  });

  test("syncPbrCamera matches AxisCamera clip coordinates for perspective and orthographic views", () => {
    const axis = new AxisCamera();
    const pbr = new Camera();
    const eyeOut = new Vector3();

    const persp = eyeCamera([-140.875, 1.0512, -12.75], 1.49626, -0.06506, 43.8, 1280, 800, 240, 0.08);
    axis.set(persp, 300);
    syncPbrCamera(pbr, persp, 300, eyeOut);

    const testPts = [
      new Vector3(-151.5, 0.322, -13.5),
      new Vector3(-162.0, 2.5, -12.0),
      new Vector3(-145.0, 1.0, -10.0),
    ];
    for (const pt of testPts) {
      const a = pt.clone().applyMatrix4(axis.projectionMatrix);
      const b = pt.clone().applyMatrix4(pbr.matrixWorldInverse).applyMatrix4(pbr.projectionMatrix);
      assert.ok(a.distanceTo(b) < 1e-4, `perspective clip mismatch: ${a.toArray()} vs ${b.toArray()}`);
    }

    const ortho = sceneCamera([-220, -100, -80, 40], 18, { yaw: 0.7, tilt: 0.55, zoom: 2.2, orbitPan: { x: 15, y: -10 } }, 1280, 800);
    axis.set(ortho, 300);
    syncPbrCamera(pbr, ortho, 300, eyeOut);
    for (const pt of testPts) {
      const a = pt.clone().applyMatrix4(axis.projectionMatrix);
      const b = pt.clone().applyMatrix4(pbr.matrixWorldInverse).applyMatrix4(pbr.projectionMatrix);
      assert.ok(a.distanceTo(b) < 1e-4, `ortho clip mismatch: ${a.toArray()} vs ${b.toArray()}`);
    }
  });
});
