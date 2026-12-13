// Orbiting and zooming a floor high up a landmark (Berlin's Sphere café, 207 m up the Fernsehturm) keeps it in view.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { placeBounds, type Point } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { placeZoomFloor, pivotForOrbit } from "./street-pivot.ts";
import { floorCamera } from "./street-view-adapters.ts";
import type { StreetUi } from "./street-view-types.ts";

const tower = cityMapScene(validateSociety(berlinSociety()), false, false).buildings.get("fernsehturm")!;
const floor = tower.frame!.guestFloor!, floorY = tower.frame!.levels[floor]!;
const W = 1200, H = 800;
const camera = (ui: StreetUi) => floorCamera(tower, floor, placeBounds(tower), tower.shell.base + tower.shell.height, ui, W, H, ui.cityAnchor);
const near = (a: { x: number; y: number }, b: { x: number; y: number }): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 1;
const ui = (selected: string | null): StreetUi =>
  ({ focus: "fernsehturm", selected, yaw: .6, tilt: .5, zoom: 2.4, orbitPan: { x: 140, y: -60 }, cityAnchor: null });

test("orbiting after selecting an agent up in the Sphere turns about that agent where it stands", () => {
  const [x, , z] = tower.anchor, agent: Point = [x + 2.2, floorY + .6, z - 1.4];
  const sources = { agentAt: (id: string) => id === "guest" ? agent : undefined, placeAt: () => undefined };
  for (const [selected, pivots] of [["guest", true], [null, false]] as const) {
    const state = ui(selected), before = camera(state).project(agent);
    pivotForOrbit(camera(state), state, floorY, sources);
    assert.ok(near(camera(state).project(agent), before), "pivoting does not move the view");
    state.yaw += .9;
    assert.equal(near(camera(state).project(agent), before), pivots,
      selected ? "the selected agent stays put as the view turns" : "with nothing selected the view turns about its centre");
  }
});

test("zooming out of a floor high up stops at the whole building; the ground floor keeps the city's limit", () => {
  const state = ui(null), view = camera(state), least = placeZoomFloor(tower, floor, view, state)!;
  assert.ok(least > 0 && least < 1, "zoom out to " + least.toFixed(3));
  const out = camera({ ...state, zoom: least, orbitPan: { x: 0, y: 0 } });
  for (const y of [tower.shell.base, tower.shell.base + tower.shell.height]) {
    const p = out.project([tower.anchor[0], y, tower.anchor[2]]);
    assert.ok(p.x > 0 && p.x < W && p.y > 0 && p.y < H, "the whole tower in view at its least zoom (" + p.x.toFixed(0) + ", " + p.y.toFixed(0) + ")");
  }
  assert.equal(placeZoomFloor(tower, 0, view, state), undefined);
});

test("the selected floor stays under the screen centre after panning, even when its label is elsewhere", () => {
  const state = ui(tower.id);
  const building = { ...tower, x: 0, z: 0, shell: { ...tower.shell, width: 10, depth: 8 } };
  delete building.frame;
  const view = () => floorCamera(building, 1, [-6, 6, -5, 5], 10, state, W, H, state.cityAnchor);
  const sources = { agentAt: () => undefined, placeAt: () => [0, 3, 0], selectedFloor: building };
  state.cityAnchor = [0, 3, 0];
  const point = pivotForOrbit(view(), state, 3, sources);
  assert.ok(near(view().project(point), { x: W / 2, y: H / 2 }));
  state.yaw += 1;
  state.tilt += .2;
  assert.ok(near(view().project(point), { x: W / 2, y: H / 2 }));
  state.orbitPan.x = 2000;
  const edge = pivotForOrbit(view(), state, 3, sources);
  assert.equal(edge[1], 3);
  assert.ok(Math.abs(Math.max(Math.abs(edge[0]!) / 5, Math.abs(edge[2]!) / 4) - 1) < 1e-6);
});
