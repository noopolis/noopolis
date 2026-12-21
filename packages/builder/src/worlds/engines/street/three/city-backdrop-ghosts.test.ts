// An open storey of many rooms asks of every building in reach once per room whether it stands in front; a building's
// screen hull does not depend on the room, so it is worked out once for all of them, not once for each.
import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "../../../shared/layout/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityBackdrop } from "./city-backdrop.ts";

test("backdrop ghosts work a building's hull out once however many rooms the open floor has", () => {
  const map = cityMap("berlin");
  const dom = map.buildings.find((b) => b.name === "Berliner Dom" && b.partOf === undefined)!;
  const backdrop = cityBackdrop(map, new Set());
  while (backdrop.tiles.prepare?.() === false);
  const ring = dom.rings[0]!, xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const rooms = (columns: number, rows: number): { ring: [number, number][]; floor: number }[] => Array.from({ length: columns * rows }, (_, k) => {
    const i = k % columns, j = Math.floor(k / columns);
    const a = x0 + (x1 - x0) * i / columns, b = x0 + (x1 - x0) * (i + 1) / columns, c = z0 + (z1 - z0) * j / rows, d = z0 + (z1 - z0) * (j + 1) / rows;
    return { ring: [[a, c], [b, c], [b, d], [a, d]], floor: GROUND_Y + 0.5 };
  });
  const camera = sceneCamera(map.bounds, 40, { yaw: 0.78, tilt: 0.95, zoom: 6, orbitPan: { x: 0, y: 0 } }, 1280, 800, false, [dom.centre[0], 1, dom.centre[1]]);
  // Each hull reads the camera's axes once: the reads count the hulls worked out.
  const counted = (): { view: AxisView; hulls: () => number } => {
    let reads = 0;
    const view: AxisView = { ...camera, get right() { reads++; return camera.right; } };
    return { view, hulls: () => reads };
  };
  const hullsFor = (regions: ReturnType<typeof rooms>): number => {
    const { view, hulls } = counted();
    backdrop.ghosts!({ ring: ring as [number, number][], floor: GROUND_Y + 0.5, regions }, view, [dom.index, ...dom.parts ?? []]);
    return hulls();
  };
  const few = hullsFor(rooms(2, 2)), many = hullsFor(rooms(8, 5));
  assert.ok(few > 4, `buildings in reach have their hulls worked out (${few})`);
  assert.ok(many < few * 1.5, `ten times the rooms cost far less than ten times the hulls (${few} then ${many})`);
});

test("a followed body clears the street tree whose crown stands between it and the camera, and only that one", () => {
  const map = cityMap("amsterdam");
  const backdrop = cityBackdrop(map, new Set());
  while (backdrop.tiles.prepare?.() === false);
  const i = Math.floor(map.trees.length / 2), [x, z] = map.trees[i]!;
  const agent: [number, number, number] = [x, GROUND_Y + 0.5, z];
  const camera = sceneCamera(map.bounds, 40, { yaw: 0.78, tilt: 0.95, zoom: 6, orbitPan: { x: 0, y: 0 } }, 1280, 800, false, agent);
  const ghosts = backdrop.ghosts!({ ring: [], floor: GROUND_Y, agent }, camera, []);
  assert.ok(ghosts.includes(-(i + 1)), "the tree over a tram it follows is drawn faint");
  const far = map.trees.findIndex(([tx, tz]) => Math.hypot(tx - x, tz - z) > 40);
  assert.ok(far >= 0 && !ghosts.includes(-(far + 1)), "a tree away from it stays as it is");
  assert.equal(backdrop.ghosts!({ ring: [], floor: GROUND_Y }, camera, []).some(g => g < 0), false, "with nothing followed no tree clears");
});
