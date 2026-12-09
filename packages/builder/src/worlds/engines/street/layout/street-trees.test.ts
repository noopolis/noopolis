import assert from "node:assert/strict";
import { test } from "vitest";
import { authoredPublicServices, sceneArchitecture } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { presets, projectFromTemplate } from "../../../../simulation/catalog/index.ts";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { metropolisLayout } from "../../../shared/layout/metropolis-layout.ts";
import { streetMesh } from "./city-blocks.ts";
import { metropolisMesh } from "./metropolis-streets.ts";
import { metropolisRail } from "./street-path-city.ts";
import type { Point3, RoadSection } from "./street-path-types.ts";
import { drawn, drawnMetropolis } from "./street-scene.ts";
import type { NeighborhoodLayout, StreetBuilding } from "./street-scene.ts";
import { metropolisBlockTrees, neighborhoodBlockTrees } from "./street-trees.ts";
import type { StreetTree } from "./street-trees.ts";

const MIN_WALKWAY_CLEARANCE = 0.45;

function pointToSegmentDistance(px: number, pz: number, a: Point3, b: Point3): number {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return Math.hypot(px - a[0], pz - a[2]);
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[2]) * dz) / lenSq));
  return Math.hypot(px - (a[0] + t * dx), pz - (a[2] + t * dz));
}

function minWalkwayMargin(tree: StreetTree, walkways: RoadSection[]): { margin: number; surface: string; label: string } {
  let worst = { margin: Infinity, surface: "", label: "" };
  for (const walk of walkways) {
    for (let i = 1; i < walk.points.length; i++) {
      const dist = pointToSegmentDistance(tree.x, tree.z, walk.points[i - 1]!, walk.points[i]!);
      const margin = dist - (walk.halfWidth + tree.radius);
      if (margin < worst.margin) worst = { margin, surface: walk.surface ?? "", label: walk.label };
    }
  }
  return worst;
}

function overlapsBuilding(tree: StreetTree, building: StreetBuilding): boolean {
  const halfW = building.shell.width / 2 + tree.radius;
  const halfD = building.shell.depth / 2 + tree.radius;
  return Math.abs(tree.x - building.x) < halfW && Math.abs(tree.z - building.z) < halfD;
}

function assertTreesClear(label: string, trees: StreetTree[], walkways: RoadSection[], buildings: Iterable<StreetBuilding>): number {
  assert.ok(trees.length > 0, `${label}: expected at least one placed tree`);
  let globalMin = Infinity;
  const list = [...buildings];
  for (const tree of trees) {
    const worst = minWalkwayMargin(tree, walkways);
    globalMin = Math.min(globalMin, worst.margin);
    assert.ok(
      worst.margin >= MIN_WALKWAY_CLEARANCE,
      `${label}: tree at (${tree.x.toFixed(2)}, ${tree.z.toFixed(2)}) is too close to ${worst.surface} "${worst.label}" (margin ${worst.margin.toFixed(3)}m < ${MIN_WALKWAY_CLEARANCE}m)`,
    );
    for (const b of list) {
      assert.ok(
        !overlapsBuilding(tree, b),
        `${label}: tree at (${tree.x.toFixed(2)}, ${tree.z.toFixed(2)}) overlaps building "${b.name}" at (${b.x.toFixed(2)}, ${b.z.toFixed(2)}) [${b.shell.width.toFixed(2)}x${b.shell.depth.toFixed(2)}]`,
      );
    }
  }
  return globalMin;
}

function checkNeighborhood(label: string, project: Society): number {
  const layout: NeighborhoodLayout = cityLayout(project);
  layout.publicTransport = project.liveSession?.publicTransport;
  layout.authoredServices = authoredPublicServices(project);
  streetMesh(layout);
  const walkways = layout.streetPaths?.walkways ?? [];
  const buildings = [...layout.places.values()].map(drawn);
  const trees = neighborhoodBlockTrees(layout);
  return assertTreesClear(label, trees, walkways, buildings);
}

function checkMetropolis(label: string, project: Society, roman = false): number {
  const architecture = roman ? "roman" : sceneArchitecture(project);
  const layout = drawnMetropolis(metropolisLayout(project, architecture));
  layout.publicTransport = project.liveSession?.publicTransport;
  layout.authoredServices = authoredPublicServices(project);
  metropolisMesh(layout, roman);
  const firstRow = Math.min(...layout.blocks.map((b) => b.z));
  const blockDepth = layout.blocks[0]?.depth ?? 0;
  const rail = metropolisRail(
    layout,
    [...new Set(layout.blocks.map((b) => b.x))],
    layout.blocks[0]?.width ?? 0,
    firstRow + (blockDepth + layout.streetWidth) / 2,
  ).dedicated;
  const walkways = layout.streetPaths?.walkways ?? [];
  const trees = metropolisBlockTrees(layout, roman, rail);
  return assertTreesClear(label, trees, walkways, layout.buildings.values());
}

test("neighborhood block and park trees stay clear of all sidewalks, crossings, and buildings", () => {
  const city = gridSociety(20);
  const parkCity: Society = { ...gridSociety(12), cityLandscape: "park" };
  const newsroom = presets.find((p) => p.id === "preset-local-newsroom");
  assert.ok(newsroom, "preset-local-newsroom exists");
  checkNeighborhood("Amsterdam grid (canal)", city);
  checkNeighborhood("Amsterdam grid (greenway)", parkCity);
  checkNeighborhood("Local newsroom", projectFromTemplate(newsroom, "Local newsroom"));
});

test("metropolis block and plaza trees stay clear of all sidewalks, crossings, and buildings", () => {
  const metro = gridSociety(20, { layout: "metropolis" });
  const romanMetro: Society = { ...gridSociety(20, { layout: "metropolis" }), layoutFamily: "roman" };
  checkMetropolis("Metropolis (modern)", metro, false);
  checkMetropolis("Metropolis (roman)", romanMetro, true);
});
