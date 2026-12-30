import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Mesh, Triangle, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { test } from "vitest";
import { STREET_CAR_IDS } from "./street-car-catalog.ts";

const carsDir = fileURLToPath(new URL("./street-cars/", import.meta.url));
const neutralNodeRe = /^(car_mesh(\.\d+)?|street_car|root|Scene)?$/;
const validMats = new Set([
  "car_paint", "car_glass", "car_tyre", "car_rim", "car_chrome", "car_trim",
  "car_interior", "car_headlight", "car_taillight", "car_plate_yellow", "car_plate_blue",
]);
const requiredNearMats = [
  "car_paint", "car_glass", "car_tyre", "car_rim", "car_headlight", "car_taillight", "car_plate_yellow",
];

function minDistToBodySurface(platePts: readonly Vector3[], bodyTris: readonly Triangle[]): number {
  const center = new Vector3();
  for (const p of platePts) center.add(p);
  center.multiplyScalar(1 / platePts.length);
  const probes = [center, ...platePts.slice(0, 8)];
  const closest = new Vector3();
  let best = Infinity;
  for (const p of probes) {
    for (const tri of bodyTris) {
      tri.closestPointToPoint(p, closest);
      const d2 = p.distanceToSquared(closest);
      if (d2 < best) best = d2;
    }
  }
  return Math.sqrt(best);
}

test("all 13 shared street car GLBs have named materials (0 default white), neutral names, and every plate <= 3 cm from car body", async () => {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let totalBytes = 0;

  for (const id of STREET_CAR_IDS) {
    const [nearBytes, midBytes, farBytes] = (["near", "mid", "far"] as const)
      .map((lod) => statSync(`${carsDir}${id}-${lod}.glb`).size) as [number, number, number];
    assert.ok(nearBytes <= 400 * 1024, `${id}-near.glb (${Math.round(nearBytes / 1024)} KB) <= 400 KB`);
    assert.ok(midBytes < nearBytes && farBytes < midBytes, `${id} LOD sizes shrink strictly`);
    totalBytes += nearBytes + midBytes + farBytes;

    for (const lod of ["near", "mid", "far"] as const) {
      const buf = readFileSync(`${carsDir}${id}-${lod}.glb`);
      const doc = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8")) as {
        nodes?: { name?: string }[];
        meshes?: { name?: string; primitives?: { material?: number }[] }[];
        materials?: { name?: string }[];
      };
      for (const n of [...(doc.nodes ?? []), ...(doc.meshes ?? [])]) {
        assert.ok(neutralNodeRe.test(n.name ?? ""), `${id}-${lod}.glb neutral node/mesh name, got "${n.name}"`);
      }
      const mats = doc.materials ?? [];
      const usedNames = new Set<string>();
      for (const prim of (doc.meshes ?? []).flatMap((m) => m.primitives ?? [])) {
        assert.equal(typeof prim.material, "number", `${id}-${lod}.glb primitive must have a named material (0 default white)`);
        const mName = mats[prim.material!]?.name ?? "";
        assert.ok(validMats.has(mName), `${id}-${lod}.glb uses named semantic material, got "${mName}"`);
        usedNames.add(mName);
      }
      if (lod === "near") {
        for (const req of requiredNearMats) assert.ok(usedNames.has(req), `${id}-near.glb includes ${req}`);
      }
    }

    // Parse decoded -near.glb geometry to assert BOTH front and rear plates sit <= 3 cm from the car body surface.
    const nearBuf = readFileSync(`${carsDir}${id}-near.glb`);
    const copy = new Uint8Array(nearBuf.byteLength);
    copy.set(nearBuf);
    const gltf = await loader.parseAsync(copy.buffer, "");
    gltf.scene.updateMatrixWorld(true);
    const frontPlate: Vector3[] = [], rearPlate: Vector3[] = [], bodyTris: Triangle[] = [];
    gltf.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const matName = Array.isArray(o.material) ? (o.material[0]?.name ?? "") : (o.material?.name ?? "");
      const pos = o.geometry.getAttribute("position");
      if (!pos) return;
      const vAt = (i: number) => new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld);
      if (matName === "car_plate_yellow") {
        for (let i = 0; i < pos.count; i++) {
          const v = vAt(i);
          (v.z >= 0 ? frontPlate : rearPlate).push(v);
        }
      } else if (matName !== "car_plate_blue") {
        const idx = o.geometry.getIndex();
        const count = idx ? idx.count : pos.count;
        for (let i = 0; i + 2 < count; i += 3) {
          const a = vAt(idx ? idx.getX(i) : i), b = vAt(idx ? idx.getX(i + 1) : i + 1), c = vAt(idx ? idx.getX(i + 2) : i + 2);
          if (Math.abs(a.z) > 0.8 || Math.abs(b.z) > 0.8 || Math.abs(c.z) > 0.8) bodyTris.push(new Triangle(a, b, c));
        }
      }
    });
    assert.ok(frontPlate.length > 0 && rearPlate.length > 0, `${id} has both front and rear yellow plates`);
    const frontGapM = minDistToBodySurface(frontPlate, bodyTris);
    const rearGapM = minDistToBodySurface(rearPlate, bodyTris);
    assert.ok(frontGapM <= 0.03, `${id} front plate gap ${(frontGapM * 100).toFixed(1)} cm <= 3.0 cm`);
    assert.ok(rearGapM <= 0.03, `${id} rear plate gap ${(rearGapM * 100).toFixed(1)} cm <= 3.0 cm`);
  }

  assert.ok(totalBytes <= 5 * 1024 * 1024, `total 8-car fleet ${(totalBytes / 1024 / 1024).toFixed(2)} MB <= 5 MB`);
});
