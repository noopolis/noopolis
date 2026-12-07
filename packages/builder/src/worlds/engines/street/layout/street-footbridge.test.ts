import assert from "node:assert/strict";
import { test } from "vitest";
import { parseWorldSource } from "@noopolis/model";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { citySurfaceIndex } from "../../../shared/layout/city-surfaces.ts";
import { sessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { steppedBridge } from "./street-footbridge.ts";
import type { PathEdge } from "./street-path-types.ts";
import type { MeshFace } from "../../../shared/three/city-mesh.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";

test("the painted steps at each canal bank are two-way walks the Simfile does not narrow", () => {
  const skins: [string, typeof neighborhoodScene][] = [["city", neighborhoodScene], ["metropolis", metropolisScene]];
  for (const [skin, scene] of skins) {
    const project = amsterdamGrid(8, { layout: "metropolis" });
    project.sceneRenderer = skin;
    const city = scene(project), bridge = city.streetPaths.walk.edges.filter((e: PathEdge) => e.surface === "bridge");
    const approaches = bridge.filter((e: PathEdge) => steppedBridge(e.from, e.to));
    assert.ok(approaches.length >= 2);
    const input = sessionInput(projectFiles(project));
    const navigation = parseWorldSource(input.world, input.worldFiles).navigation as { single_file?: string[] } | undefined;
    const top = citySurfaceIndex(city.bounds, city.mesh.faces, (face: MeshFace) => !!face.pavement);
    for (const edge of approaches) {
      const [a, b] = edge.from[1] < edge.to[1] ? [edge.from, edge.to] : [edge.to, edge.from];
      const levels = new Set(), count = Math.ceil((b[1] - a[1]) / .16);
      for (let i = 0; i < 17; i++) {
        const t = (i + .5) / 17;
        const y = a[1] + Math.round(count * t) / count * (b[1] - a[1]) + .008;
        const surface = top.sample(a[0] + t * (b[0] - a[0]), a[2] + t * (b[2] - a[2]), true, y + .001);
        assert.ok(Math.abs(surface - y) < .001, "feet cross individual treads");
        levels.add(y);
      }
      assert.equal(levels.size, count + 1);
      assert.ok(!edge.section || !(navigation?.single_file || []).includes(edge.section), "people pass each other on bridge steps");
    }
  }
});
