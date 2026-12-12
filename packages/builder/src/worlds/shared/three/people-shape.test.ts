import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { trafficPoint, type Point } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { loadedBodyModels, preloadBodyModels } from "./body-models.ts";
import { restingPose } from "./body-rest-acting.ts";
import type { CityMesh } from "./city-mesh.ts";

const levels = ["people-mid", "people-near"] as const;
beforeAll(async () => preloadBodyModels(levels));

test("each leg joins both torso cuts along a closed seam, including the inner thigh", () => {
  for (const level of levels) for (const cut of ["figure", "figure-full"]) {
    const models = loadedBodyModels(level)!.meshes, edges = new Map<string, number>();
    for (const name of [cut, "legs-heels"]) {
      const { indices, positions, fields } = models.get(name)!;
      // Weld only corners that still coincide when the bones move.
      const key = (i: number): string => positions.slice(i * 3, i * 3 + 3).join() + "/" + fields.slice(i * 4 + 1, i * 4 + 4).join();
      for (let i = 0; i < indices.length; i++) {
        const a = indices[i]!, b = indices[i % 3 === 2 ? i - 2 : i + 1]!;
        const y = positions[a * 3 + 1]!, next = positions[b * 3 + 1]!;
        if (Math.max(y, next) > .6) continue;
        const edge = [key(a), key(b)].sort().join("|");
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
    }
    assert.ok(edges.size > 200);
    for (const [edge, count] of edges) assert.equal(count, 2, level + " " + edge);
    const triangles = [cut, "arms-bare", "legs-heels"].reduce((n, name) => n + models.get(name)!.indices.length / 3, 0);
    assert.ok(triangles <= (level === "people-mid" ? 1260 : 9888));
  }
});

test("a seated phone user's arms clear both thighs throughout the idle motion", () => {
  for (const id of ["win.12953.2.1", "win.11584.2.0", "win.11174.5.0"]) {
    const outfit = { set: "#17151a", glow: false, shoes: "#141215", lips: "#a8283a", full: true };
    const model = lookModel("person", id, "seated", false, { top: "bra", legs: "briefs", outfit },
      { presents: "woman", years: 31, picks: {}, key: "window;" + id })!;
    for (const [body, arms, legs] of [model.near, model.close]) for (const time of [0, 3, 6, 12]) {
      const { pose } = restingPose(body!.skin, id, { kind: "chair", act: "scroll" }, time, undefined, () => false, false)!;
      const heights = (mesh: CityMesh): number[] => [...new Set(mesh.faces.flatMap(face => face.points))].map((point: Point) =>
        trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh, pose })[1]!);
      const gap = Math.min(...heights(arms!)) - Math.max(...heights(legs!));
      assert.ok(gap > 0, id + " arm clearance " + gap);
    }
  }
});
