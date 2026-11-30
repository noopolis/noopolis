import { test } from "vitest";
import assert from "node:assert/strict";
import { sceneLayout, setSkin } from "./scene-kind.ts";
import type { Society } from "./schema.ts";

const world = (sceneRenderer: string): Society =>
  ({ id: "w", name: "W", description: "", teams: [], people: [], relations: [], projectType: "society", sceneRenderer });

test("another skin on the same engine keeps the layout; another engine or a template lays the world out afresh", () => {
  const s = world("city");
  setSkin(s, s, "roman-empire");
  assert.equal(s.sceneRenderer, "roman-empire");
  assert.equal(sceneLayout(s), "city");
  setSkin(s, s, "metropolis");
  assert.equal(sceneLayout(s), "city", "a second costume keeps the first layout");
  setSkin(s, s, "city");
  assert.equal(s.worldLayout, undefined, "back in the skin that laid it out, no pin is kept");
  setSkin(s, s, "roman-empire");
  setSkin(s, s, "building");
  assert.equal(s.worldLayout, undefined);
  assert.equal(sceneLayout(s), "building");
  const fresh = world("city");
  setSkin(fresh, fresh, "metropolis", { keepLayout: false });
  assert.equal(sceneLayout(fresh), "metropolis");
});
