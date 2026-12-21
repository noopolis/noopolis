import { describe, expect, it } from "vitest";
import { preloadBodyModels } from "../../../shared/three/index.ts";
import { gullMesh, pigeonMesh } from "./bird-models.ts";

const extent = (mesh: ReturnType<typeof pigeonMesh>): [number, number, number] => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const face of mesh.faces) for (const p of face.points) for (let k = 0; k < 3; k++) {
    lo[k] = Math.min(lo[k]!, p[k]!);
    hi[k] = Math.max(hi[k]!, p[k]!);
  }
  return [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
};

describe("bird models", () => {
  it("keeps all six flock poses instanced, detailed near and inexpensive far", async () => {
    await preloadBodyModels(["birds", "birds-far"]);
    const models = (near: boolean) => [
      ...(["stand", "peck", "up", "down"] as const).map((pose) => pigeonMesh(pose, near)),
      gullMesh("glide", near), gullMesh("flap", near),
    ];
    const far = models(false), close = models(true);
    expect(new Set(close).size).toBe(6);
    for (const [index, mesh] of close.entries()) {
      expect(mesh).toBe(models(true)[index]);
      expect(mesh.vertexCount / 3).toBeGreaterThan(800);
      expect(mesh.normals).toBeDefined();
      expect(far[index]!.vertexCount / 3).toBeLessThan(200);
      expect(Math.abs(extent(mesh)[2] - extent(far[index]!)[2])).toBeLessThan(.04);
    }
  });

  it("are a pigeon's size: some 33 cm long, standing 25 cm, about 65 cm across its open wings", () => {
    const [length, height] = extent(pigeonMesh("stand"));
    expect(length).toBeGreaterThan(.28);
    expect(length).toBeLessThan(.4);
    expect(height).toBeGreaterThan(.2);
    expect(height).toBeLessThan(.3);
    expect(extent(pigeonMesh("up"))[2]).toBeGreaterThan(.55);
    expect(extent(pigeonMesh("up"))[2]).toBeLessThan(.75);
  });

  it("bow the head to peck", () => {
    const top = (mesh: ReturnType<typeof pigeonMesh>): number => Math.max(...mesh.faces.flatMap((f) => f.points.map((p) => p[1]!)));
    expect(top(pigeonMesh("peck"))).toBeLessThan(top(pigeonMesh("stand")) - .06);
  });

  it("give a herring gull its 1.3 to 1.5 m span", () => {
    const span = extent(gullMesh("glide"))[2];
    expect(span).toBeGreaterThan(1.25);
    expect(span).toBeLessThan(1.5);
  });

  it("stay a few dozen triangles each, so a flock costs nothing", () => {
    for (const mesh of [pigeonMesh("stand"), pigeonMesh("peck"), pigeonMesh("up"), pigeonMesh("down"), gullMesh("glide"), gullMesh("flap")]) {
      expect(mesh.vertexCount / 3).toBeLessThan(200);
    }
  });
});
