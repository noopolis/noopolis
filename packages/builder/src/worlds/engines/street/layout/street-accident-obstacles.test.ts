import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { roadsideObstacles } from "./street-accident-obstacles.ts";
import { buildRoadRoutes } from "./street-traffic-routes.ts";
import { streetAccidents } from "./street-accidents.ts";

test("the incident planner keeps the full drive clear of trunks, poles and ground floors", () => {
  const town = cityMap("berlin");
  const points = Array.from({ length: 60 }, (_, i) => [i * 50, i % 2]);
  const links = points.slice(1).flatMap((_, i) => [i, i + 1]);
  const road = { nodes: points.flat().join(","), links: links.join(",") };
  const { routes } = buildRoadRoutes(road);
  const house = { ...town.buildings[0]!, base: 0,
    rings: [[[86, -2], [92, -2], [92, 3], [86, 3]]] as [number, number][][] };
  delete house.hidden; delete house.outline;
  const blocked = roadsideObstacles(routes, { ...town, ways: [], water: [], rails: [], cover: [],
    trees: [[10, .8], [14, 8]], furniture: [{ at: [35, 1.3], kind: "lamp" }], buildingsNear: () => [house] });
  assert.ok(blocked[0]?.includes(10));
  assert.ok(blocked[0]?.includes(35));
  assert.ok(blocked[0]?.includes(88));
  assert.ok(!blocked[0]?.includes(14));
  const obstacles = { 0: Array.from({ length: 60 }, (_, i) => i * 50) };
  const streets = { city: "paris", sections: points.map(() => "river"), names: { river: "River Street" } };
  const flow = { from: 2760, every: 60, counts: { car: Array(16).fill(320), taxi: Array(16).fill(80) } };
  const run = (withObstacles: boolean) => streetAccidents({ road }, { ...streets, ...(withObstacles && { obstacles }) }, "town", 0, 15)!(flow, {});
  assert.equal(run(false).length, 1);
  assert.equal(run(true).length, 0);
});
